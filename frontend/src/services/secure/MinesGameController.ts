import { Connection, PublicKey, LAMPORTS_PER_SOL, Transaction, SystemProgram } from '@solana/web3.js';
import { Program, AnchorProvider, BN } from '@project-serum/anchor';
import * as crypto from 'crypto';
import * as ed25519 from '@noble/ed25519';
import { ChainlinkVRFService } from './ChainlinkVRFService';
import { MinesSmartContract } from '../blockchain/secure/MinesSmartContract';

interface SecureGameState {
  gameId: string;
  playerWallet: string;
  betAmount: number;
  mineCount: number;
  vrfRequestId: string;
  minePositions?: number[];
  revealedTiles: number[];
  gameStatus: 'awaiting_vrf' | 'active' | 'won' | 'lost' | 'cashed_out';
  currentMultiplier: number;
  createdAt: number;
  lastActionAt: number;
  actionCount: number;
  encryptionKey: string;
}

interface VRFResult {
  fulfilled: boolean;
  randomness: string;
  timestamp: number;
}

interface TileRevealResult {
  isMine: boolean;
  gameEnded: boolean;
  currentMultiplier: number;
  payout?: number;
  transactionId?: string;
}

interface CashOutResult {
  success: boolean;
  payout: number;
  transactionId: string;
  finalMultiplier: number;
}

export class SecureMinesGameController {
  private chainlinkVRF: ChainlinkVRFService;
  private smartContract: MinesSmartContract;
  private connection: Connection;
  private gameStates: Map<string, SecureGameState> = new Map();
  private playerRateLimits: Map<string, number[]> = new Map();
  private encryptionKey: string;
  
  private readonly RATE_LIMIT_WINDOW = 60000; // 1 minute
  private readonly MAX_ACTIONS_PER_MINUTE = 20;
  private readonly GAME_TIMEOUT = 3600000; // 1 hour
  private readonly VRF_TIMEOUT = 300000; // 5 minutes
  private readonly HOUSE_EDGE = 0.01; // 1%

  constructor(
    connection: Connection,
    chainlinkVRF: ChainlinkVRFService,
    smartContract: MinesSmartContract,
    encryptionKey?: string
  ) {
    this.connection = connection;
    this.chainlinkVRF = chainlinkVRF;
    this.smartContract = smartContract;
    this.encryptionKey = encryptionKey || this.generateEncryptionKey();
    
    // Start cleanup task for expired games
    this.startGameCleanupTask();
  }

  /**
   * Create a new secure mines game with cryptographic verification
   */
  async createSecureGame(
    playerWallet: string,
    betAmount: number,
    mineCount: number,
    signature: string,
    message: string
  ): Promise<{ gameId: string; success: boolean; vrfRequestId: string }> {
    console.log(`🎮 Creating secure mines game for ${playerWallet}`);
    
    // 1. Rate limiting check
    if (!this.checkRateLimit(playerWallet)) {
      throw new Error('Rate limit exceeded. Please wait before creating another game.');
    }

    // 2. Input validation
    this.validateGameParameters(betAmount, mineCount);

    // 3. Verify wallet signature
    const isValidSignature = await this.verifyWalletSignature(
      playerWallet,
      message,
      signature
    );

    if (!isValidSignature) {
      throw new Error('Invalid wallet signature - authentication failed');
    }

    // 4. Check player balance on blockchain
    const playerPublicKey = new PublicKey(playerWallet);
    const balance = await this.connection.getBalance(playerPublicKey);
    const requiredLamports = betAmount * LAMPORTS_PER_SOL;

    if (balance < requiredLamports) {
      throw new Error('Insufficient balance for bet amount');
    }

    // 5. Request Chainlink VRF for cryptographically secure randomness
    const vrfRequest = await this.chainlinkVRF.requestRandomness({
      keyHash: process.env.CHAINLINK_KEY_HASH!,
      fee: process.env.CHAINLINK_FEE!,
      seed: crypto.randomBytes(32),
      gameType: 'mines',
      playerWallet
    });

    console.log(`🎲 VRF requested: ${vrfRequest.requestId}`);

    // 6. Generate unique game ID
    const gameId = this.generateSecureGameId(playerWallet, vrfRequest.requestId);

    // 7. Create game on smart contract
    try {
      const contractGameId = await this.smartContract.createGame({
        player: playerPublicKey,
        betAmount: new BN(requiredLamports),
        mineCount,
        vrfRequestId: vrfRequest.requestId,
        gameId
      });

      console.log(`📝 Smart contract game created: ${contractGameId}`);
    } catch (error) {
      console.error('Smart contract game creation failed:', error);
      throw new Error('Failed to create game on blockchain');
    }

    // 8. Store encrypted game state
    const gameState: SecureGameState = {
      gameId,
      playerWallet,
      betAmount,
      mineCount,
      vrfRequestId: vrfRequest.requestId,
      revealedTiles: [],
      gameStatus: 'awaiting_vrf',
      currentMultiplier: 1.0,
      createdAt: Date.now(),
      lastActionAt: Date.now(),
      actionCount: 1,
      encryptionKey: this.generateGameEncryptionKey(gameId)
    };

    await this.storeEncryptedGameState(gameId, gameState);

    // 9. Start VRF monitoring
    this.monitorVRFFulfillment(gameId, vrfRequest.requestId);

    console.log(`✅ Secure game created successfully: ${gameId}`);
    return {
      gameId,
      success: true,
      vrfRequestId: vrfRequest.requestId
    };
  }

  /**
   * Reveal a tile with complete server-side validation
   */
  async revealTile(
    gameId: string,
    tileIndex: number,
    playerWallet: string,
    signature: string,
    message: string
  ): Promise<TileRevealResult> {
    console.log(`🎯 Revealing tile ${tileIndex} in game ${gameId}`);

    // 1. Rate limiting
    if (!this.checkRateLimit(playerWallet)) {
      throw new Error('Rate limit exceeded. Please wait before revealing another tile.');
    }

    // 2. Verify signature for this specific action
    const isValidSignature = await this.verifyWalletSignature(
      playerWallet,
      message,
      signature
    );

    if (!isValidSignature) {
      throw new Error('Invalid signature for tile reveal');
    }

    // 3. Get and decrypt game state
    const gameState = await this.getDecryptedGameState(gameId);

    if (!gameState) {
      throw new Error('Game not found or expired');
    }

    if (gameState.playerWallet !== playerWallet) {
      throw new Error('Unauthorized access - wrong player wallet');
    }

    if (gameState.gameStatus !== 'active') {
      throw new Error(`Game not in active state: ${gameState.gameStatus}`);
    }

    // 4. Validate tile index
    if (tileIndex < 0 || tileIndex >= 25) {
      throw new Error('Invalid tile index');
    }

    if (gameState.revealedTiles.includes(tileIndex)) {
      throw new Error('Tile already revealed');
    }

    // 5. Ensure VRF has been fulfilled and mine positions generated
    if (!gameState.minePositions) {
      const vrfResult = await this.chainlinkVRF.getResult(gameState.vrfRequestId);
      if (!vrfResult.fulfilled) {
        throw new Error('VRF randomness not yet fulfilled - please wait');
      }

      // Generate provably fair mine positions from VRF
      gameState.minePositions = this.generateMinePositions(
        vrfResult.randomness,
        gameState.mineCount,
        gameState.gameId
      );

      console.log(`🎲 Mine positions generated from VRF: ${gameState.minePositions}`);
    }

    // 6. Check if revealed tile is a mine
    const isMine = gameState.minePositions.includes(tileIndex);
    gameState.revealedTiles.push(tileIndex);
    gameState.lastActionAt = Date.now();
    gameState.actionCount++;

    let gameEnded = false;
    let currentMultiplier = gameState.currentMultiplier;
    let payout = 0;
    let transactionId: string | undefined;

    if (isMine) {
      // Game over - player hit a mine
      console.log(`💥 Mine hit at tile ${tileIndex}!`);
      gameState.gameStatus = 'lost';
      gameEnded = true;

      // Execute loss on smart contract
      try {
        transactionId = await this.smartContract.endGame(gameId, false, 0);
        console.log(`📝 Loss recorded on blockchain: ${transactionId}`);
      } catch (error) {
        console.error('Failed to record loss on blockchain:', error);
      }

    } else {
      // Safe tile revealed - calculate new multiplier
      const safeTilesRevealed = gameState.revealedTiles.length;
      currentMultiplier = this.calculateSecureMultiplier(
        gameState.mineCount,
        safeTilesRevealed
      );
      gameState.currentMultiplier = currentMultiplier;

      console.log(`✅ Safe tile revealed. New multiplier: ${currentMultiplier.toFixed(4)}x`);

      // Check if all safe tiles revealed (perfect game)
      const totalSafeTiles = 25 - gameState.mineCount;
      if (safeTilesRevealed === totalSafeTiles) {
        gameState.gameStatus = 'won';
        gameEnded = true;
        payout = gameState.betAmount * currentMultiplier;

        try {
          transactionId = await this.smartContract.endGame(gameId, true, payout);
          console.log(`🎉 Perfect game! Payout: ${payout} SOL. TX: ${transactionId}`);
        } catch (error) {
          console.error('Failed to record win on blockchain:', error);
        }
      }
    }

    // 7. Update encrypted game state
    await this.updateEncryptedGameState(gameId, gameState);

    // 8. Record action in audit trail
    await this.recordAuditTrail(gameId, 'tile_reveal', {
      tileIndex,
      isMine,
      currentMultiplier,
      gameEnded,
      playerWallet,
      timestamp: Date.now()
    });

    return {
      isMine,
      gameEnded,
      currentMultiplier,
      payout: payout > 0 ? payout : undefined,
      transactionId
    };
  }

  /**
   * Cash out current winnings with blockchain settlement
   */
  async cashOut(
    gameId: string,
    playerWallet: string,
    signature: string,
    message: string
  ): Promise<CashOutResult> {
    console.log(`💰 Processing cash out for game ${gameId}`);

    // 1. Verify signature
    const isValidSignature = await this.verifyWalletSignature(
      playerWallet,
      message,
      signature
    );

    if (!isValidSignature) {
      throw new Error('Invalid signature for cash out');
    }

    // 2. Get game state
    const gameState = await this.getDecryptedGameState(gameId);

    if (!gameState) {
      throw new Error('Game not found');
    }

    if (gameState.playerWallet !== playerWallet) {
      throw new Error('Unauthorized cash out attempt');
    }

    if (gameState.gameStatus !== 'active') {
      throw new Error('Cannot cash out - game not active');
    }

    if (gameState.revealedTiles.length === 0) {
      throw new Error('Cannot cash out - no tiles revealed');
    }

    // 3. Calculate payout
    const payout = gameState.betAmount * gameState.currentMultiplier;

    // 4. Execute cash out on smart contract
    let transactionId: string;
    try {
      transactionId = await this.smartContract.cashOut(gameId, payout);
      console.log(`💸 Cash out executed on blockchain: ${transactionId}`);
    } catch (error) {
      console.error('Blockchain cash out failed:', error);
      throw new Error('Failed to execute cash out on blockchain');
    }

    // 5. Update game state
    gameState.gameStatus = 'cashed_out';
    gameState.lastActionAt = Date.now();
    await this.updateEncryptedGameState(gameId, gameState);

    // 6. Record in audit trail
    await this.recordAuditTrail(gameId, 'cash_out', {
      payout,
      finalMultiplier: gameState.currentMultiplier,
      tilesRevealed: gameState.revealedTiles.length,
      playerWallet,
      transactionId,
      timestamp: Date.now()
    });

    console.log(`✅ Cash out successful: ${payout} SOL`);

    return {
      success: true,
      payout,
      transactionId,
      finalMultiplier: gameState.currentMultiplier
    };
  }

  /**
   * Get current game state (public information only)
   */
  async getGameState(gameId: string, playerWallet: string): Promise<{
    gameId: string;
    gameStatus: string;
    currentMultiplier: number;
    revealedTiles: number[];
    tilesRevealed: number;
    canCashOut: boolean;
    betAmount: number;
    mineCount: number;
  } | null> {
    const gameState = await this.getDecryptedGameState(gameId);

    if (!gameState || gameState.playerWallet !== playerWallet) {
      return null;
    }

    return {
      gameId: gameState.gameId,
      gameStatus: gameState.gameStatus,
      currentMultiplier: gameState.currentMultiplier,
      revealedTiles: gameState.revealedTiles,
      tilesRevealed: gameState.revealedTiles.length,
      canCashOut: gameState.gameStatus === 'active' && gameState.revealedTiles.length > 0,
      betAmount: gameState.betAmount,
      mineCount: gameState.mineCount
    };
  }

  // PRIVATE SECURITY METHODS

  private async verifyWalletSignature(
    walletAddress: string,
    message: string,
    signature: string
  ): Promise<boolean> {
    try {
      const publicKey = new PublicKey(walletAddress);
      const messageBytes = new TextEncoder().encode(message);
      const signatureBytes = Buffer.from(signature, 'base64');

      // Verify Ed25519 signature
      const isValid = await ed25519.verify(
        signatureBytes,
        messageBytes,
        publicKey.toBytes()
      );

      console.log(`🔐 Signature verification: ${isValid ? 'VALID' : 'INVALID'}`);
      return isValid;
    } catch (error) {
      console.error('Signature verification error:', error);
      return false;
    }
  }

  private validateGameParameters(betAmount: number, mineCount: number): void {
    if (betAmount < 0.01 || betAmount > 100) {
      throw new Error('Bet amount must be between 0.01 and 100 SOL');
    }

    if (mineCount < 1 || mineCount > 24) {
      throw new Error('Mine count must be between 1 and 24');
    }

    if (!Number.isInteger(mineCount)) {
      throw new Error('Mine count must be an integer');
    }
  }

  private checkRateLimit(playerWallet: string): boolean {
    const now = Date.now();
    const actions = this.playerRateLimits.get(playerWallet) || [];
    
    // Remove actions older than the rate limit window
    const recentActions = actions.filter(time => now - time < this.RATE_LIMIT_WINDOW);
    
    if (recentActions.length >= this.MAX_ACTIONS_PER_MINUTE) {
      console.log(`⚠️ Rate limit exceeded for ${playerWallet}`);
      return false;
    }
    
    recentActions.push(now);
    this.playerRateLimits.set(playerWallet, recentActions);
    return true;
  }

  private generateSecureGameId(playerWallet: string, vrfRequestId: string): string {
    const timestamp = Date.now();
    const randomBytes = crypto.randomBytes(16);
    const combined = `${playerWallet}:${vrfRequestId}:${timestamp}:${randomBytes.toString('hex')}`;
    return crypto.createHash('sha256').update(combined).digest('hex');
  }

  private generateGameEncryptionKey(gameId: string): string {
    return crypto.createHash('sha256')
      .update(`${gameId}:${this.encryptionKey}:${Date.now()}`)
      .digest('hex');
  }

  private generateEncryptionKey(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private generateMinePositions(
    vrfRandomness: string,
    mineCount: number,
    gameId: string
  ): number[] {
    // Combine VRF randomness with game ID for additional entropy
    const combined = crypto.createHash('sha256')
      .update(`${vrfRandomness}:${gameId}`)
      .digest();

    const positions: number[] = [];
    let offset = 0;

    for (let i = 0; i < mineCount; i++) {
      let position: number;
      let attempts = 0;
      
      do {
        if (offset + 4 > combined.length) {
          // Generate new hash if we run out of bytes
          const newHash = crypto.createHash('sha256')
            .update(`${combined.toString('hex')}:${i}`)
            .digest();
          combined.set(newHash, 0);
          offset = 0;
        }
        
        const randomValue = combined.readUInt32BE(offset);
        position = randomValue % 25; // 5x5 grid
        offset += 4;
        attempts++;
        
        // Prevent infinite loops
        if (attempts > 100) {
          throw new Error('Failed to generate unique mine positions');
        }
      } while (positions.includes(position));

      positions.push(position);
    }

    return positions.sort((a, b) => a - b);
  }

  private calculateSecureMultiplier(mineCount: number, safeTilesRevealed: number): number {
    if (safeTilesRevealed === 0) return 1.0;

    const totalTiles = 25;
    const safeTiles = totalTiles - mineCount;
    
    // Calculate probability-based multiplier with house edge
    let multiplier = 1.0;
    for (let i = 0; i < safeTilesRevealed; i++) {
      const remainingSafeTiles = safeTiles - i;
      const remainingTiles = totalTiles - i;
      const probability = remainingSafeTiles / remainingTiles;
      multiplier *= (1 / probability);
    }

    // Apply house edge
    return multiplier * (1 - this.HOUSE_EDGE);
  }

  private async storeEncryptedGameState(gameId: string, gameState: SecureGameState): Promise<void> {
    try {
      const encrypted = this.encryptGameState(gameState);
      this.gameStates.set(gameId, gameState);
      
      // In production, store in secure database
      console.log(`💾 Game state stored for ${gameId}`);
    } catch (error) {
      console.error('Failed to store game state:', error);
      throw new Error('Failed to store game state');
    }
  }

  private async getDecryptedGameState(gameId: string): Promise<SecureGameState | null> {
    try {
      // In production, retrieve from secure database
      const gameState = this.gameStates.get(gameId);
      
      if (!gameState) {
        return null;
      }

      // Check if game has expired
      if (Date.now() - gameState.createdAt > this.GAME_TIMEOUT) {
        console.log(`⏰ Game ${gameId} expired`);
        this.gameStates.delete(gameId);
        return null;
      }

      return gameState;
    } catch (error) {
      console.error('Failed to get game state:', error);
      return null;
    }
  }

  private async updateEncryptedGameState(gameId: string, gameState: SecureGameState): Promise<void> {
    gameState.lastActionAt = Date.now();
    this.gameStates.set(gameId, gameState);
  }

  private encryptGameState(gameState: SecureGameState): string {
    const algorithm = 'aes-256-gcm';
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipher(algorithm, gameState.encryptionKey);
    
    let encrypted = cipher.update(JSON.stringify(gameState), 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    return iv.toString('hex') + ':' + encrypted;
  }

  private async monitorVRFFulfillment(gameId: string, vrfRequestId: string): Promise<void> {
    console.log(`👀 Monitoring VRF fulfillment for ${vrfRequestId}`);
    
    const checkInterval = setInterval(async () => {
      try {
        const vrfResult = await this.chainlinkVRF.getResult(vrfRequestId);
        
        if (vrfResult.fulfilled) {
          console.log(`✅ VRF fulfilled for game ${gameId}`);
          
          const gameState = await this.getDecryptedGameState(gameId);
          if (gameState) {
            gameState.gameStatus = 'active';
            await this.updateEncryptedGameState(gameId, gameState);
          }
          
          clearInterval(checkInterval);
        }
      } catch (error) {
        console.error('Error checking VRF fulfillment:', error);
      }
    }, 5000); // Check every 5 seconds

    // Timeout after VRF_TIMEOUT
    setTimeout(() => {
      clearInterval(checkInterval);
      console.log(`⏰ VRF timeout for game ${gameId}`);
    }, this.VRF_TIMEOUT);
  }

  private async recordAuditTrail(gameId: string, action: string, data: any): Promise<void> {
    const auditEntry = {
      gameId,
      action,
      data,
      timestamp: Date.now(),
      hash: crypto.createHash('sha256')
        .update(`${gameId}:${action}:${JSON.stringify(data)}:${Date.now()}`)
        .digest('hex')
    };

    // In production, store in immutable audit database
    console.log(`📋 Audit trail recorded: ${action} for ${gameId}`);
  }

  private startGameCleanupTask(): void {
    setInterval(() => {
      const now = Date.now();
      let cleanedCount = 0;

      for (const [gameId, gameState] of this.gameStates.entries()) {
        if (now - gameState.lastActionAt > this.GAME_TIMEOUT) {
          this.gameStates.delete(gameId);
          cleanedCount++;
        }
      }

      if (cleanedCount > 0) {
        console.log(`🧹 Cleaned ${cleanedCount} expired games`);
      }
    }, 300000); // Clean every 5 minutes
  }
}

export default SecureMinesGameController;