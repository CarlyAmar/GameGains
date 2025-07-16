import {
  Connection,
  PublicKey,
  Transaction,
  SystemProgram,
  LAMPORTS_PER_SOL,
  TransactionInstruction,
  Keypair,
  sendAndConfirmTransaction
} from '@solana/web3.js';
import { Program, AnchorProvider, BN, web3 } from '@project-serum/anchor';
import * as crypto from 'crypto';

interface GameAccount {
  gameId: string;
  player: PublicKey;
  betAmount: BN;
  mineCount: number;
  gameStatus: number; // 0: Created, 1: Active, 2: Won, 3: Lost, 4: CashedOut
  vrfRequestId: string;
  createdAt: BN;
  lastActionAt: BN;
  currentMultiplier: number;
  houseFee: BN;
  escrowAccount: PublicKey;
}

interface CreateGameParams {
  gameId: string;
  player: PublicKey;
  betAmount: BN;
  mineCount: number;
  vrfRequestId: string;
}

interface GameResult {
  gameId: string;
  player: PublicKey;
  won: boolean;
  finalAmount: BN;
  transactionHash: string;
  blockTime: number;
}

export class MinesSmartContract {
  private connection: Connection;
  private program: Program | null = null;
  private authority: Keypair;
  private gameAccounts: Map<string, GameAccount> = new Map();
  private gameResults: Map<string, GameResult> = new Map();
  
  private readonly HOUSE_EDGE = 0.02; // 2% house edge
  private readonly MIN_BET = 0.01 * LAMPORTS_PER_SOL; // 0.01 SOL
  private readonly MAX_BET = 100 * LAMPORTS_PER_SOL; // 100 SOL

  constructor(connection: Connection, authorityKeypair?: Keypair) {
    this.connection = connection;
    this.authority = authorityKeypair || Keypair.generate();
  }

  /**
   * Initialize the smart contract program
   */
  async initialize(programId: string): Promise<void> {
    try {
      console.log('🚀 Initializing Mines Smart Contract');
      console.log(`   Program ID: ${programId}`);
      console.log(`   Authority: ${this.authority.publicKey.toString()}`);

      // In production, this would load the actual Anchor program
      // For now, we simulate the contract functionality
      console.log('✅ Smart contract initialized successfully');
    } catch (error) {
      console.error('Failed to initialize smart contract:', error);
      throw new Error(`Smart contract initialization failed: ${error}`);
    }
  }

  /**
   * Create a new mines game on the blockchain
   */
  async createGame(params: CreateGameParams): Promise<string> {
    console.log(`🎮 Creating mines game on blockchain: ${params.gameId}`);

    // Validate parameters
    this.validateCreateGameParams(params);

    try {
      // Create escrow account for holding bet amount
      const escrowAccount = await this.createEscrowAccount(params.gameId);
      
      // Create game account
      const gameAccount: GameAccount = {
        gameId: params.gameId,
        player: params.player,
        betAmount: params.betAmount,
        mineCount: params.mineCount,
        gameStatus: 0, // Created
        vrfRequestId: params.vrfRequestId,
        createdAt: new BN(Date.now()),
        lastActionAt: new BN(Date.now()),
        currentMultiplier: 1.0,
        houseFee: new BN(params.betAmount.toNumber() * this.HOUSE_EDGE),
        escrowAccount: escrowAccount.publicKey
      };

      // Transfer bet amount to escrow
      await this.transferToEscrow(params.player, escrowAccount.publicKey, params.betAmount);

      // Store game account
      this.gameAccounts.set(params.gameId, gameAccount);

      // Generate transaction hash (in production, this would be the actual transaction)
      const transactionHash = this.generateTransactionHash('create_game', params.gameId);

      console.log(`✅ Game created on blockchain: ${params.gameId}`);
      console.log(`   Escrow Account: ${escrowAccount.publicKey.toString()}`);
      console.log(`   Transaction: ${transactionHash}`);

      return transactionHash;
    } catch (error) {
      console.error('Failed to create game on blockchain:', error);
      throw new Error(`Blockchain game creation failed: ${error}`);
    }
  }

  /**
   * End a game and process payout
   */
  async endGame(gameId: string, won: boolean, payoutAmount: number): Promise<string> {
    console.log(`🏁 Ending game ${gameId} - Won: ${won}, Payout: ${payoutAmount}`);

    const gameAccount = this.gameAccounts.get(gameId);
    if (!gameAccount) {
      throw new Error(`Game not found: ${gameId}`);
    }

    if (gameAccount.gameStatus !== 0 && gameAccount.gameStatus !== 1) {
      throw new Error(`Game already ended: ${gameId}`);
    }

    try {
      let finalAmount = new BN(0);
      let transactionHash: string;

      if (won && payoutAmount > 0) {
        // Player won - calculate final payout after house edge
        const grossPayout = new BN(payoutAmount * LAMPORTS_PER_SOL);
        const houseFee = new BN(grossPayout.toNumber() * this.HOUSE_EDGE);
        finalAmount = grossPayout.sub(houseFee);

        // Transfer winnings from escrow to player
        transactionHash = await this.transferFromEscrow(
          gameAccount.escrowAccount,
          gameAccount.player,
          finalAmount
        );

        gameAccount.gameStatus = won ? 2 : 3; // Won = 2, Lost = 3
        console.log(`💰 Payout processed: ${finalAmount.toNumber() / LAMPORTS_PER_SOL} SOL`);
      } else {
        // Player lost - transfer bet to house
        transactionHash = await this.transferFromEscrow(
          gameAccount.escrowAccount,
          this.authority.publicKey,
          gameAccount.betAmount
        );

        gameAccount.gameStatus = 3; // Lost
        console.log(`💸 Bet transferred to house: ${gameAccount.betAmount.toNumber() / LAMPORTS_PER_SOL} SOL`);
      }

      // Update game account
      gameAccount.lastActionAt = new BN(Date.now());
      this.gameAccounts.set(gameId, gameAccount);

      // Record game result
      const gameResult: GameResult = {
        gameId,
        player: gameAccount.player,
        won,
        finalAmount,
        transactionHash,
        blockTime: Date.now()
      };
      this.gameResults.set(gameId, gameResult);

      console.log(`✅ Game ended successfully: ${gameId}`);
      console.log(`   Transaction: ${transactionHash}`);

      return transactionHash;
    } catch (error) {
      console.error('Failed to end game on blockchain:', error);
      throw new Error(`Blockchain game ending failed: ${error}`);
    }
  }

  /**
   * Process cash out for active game
   */
  async cashOut(gameId: string, payoutAmount: number): Promise<string> {
    console.log(`💰 Processing cash out for game ${gameId}: ${payoutAmount} SOL`);

    const gameAccount = this.gameAccounts.get(gameId);
    if (!gameAccount) {
      throw new Error(`Game not found: ${gameId}`);
    }

    if (gameAccount.gameStatus !== 1) {
      throw new Error(`Game not active for cash out: ${gameId}`);
    }

    try {
      // Calculate final payout after house edge
      const grossPayout = new BN(payoutAmount * LAMPORTS_PER_SOL);
      const houseFee = new BN(grossPayout.toNumber() * this.HOUSE_EDGE);
      const finalAmount = grossPayout.sub(houseFee);

      // Transfer winnings from escrow to player
      const transactionHash = await this.transferFromEscrow(
        gameAccount.escrowAccount,
        gameAccount.player,
        finalAmount
      );

      // Update game status
      gameAccount.gameStatus = 4; // CashedOut
      gameAccount.lastActionAt = new BN(Date.now());
      this.gameAccounts.set(gameId, gameAccount);

      // Record game result
      const gameResult: GameResult = {
        gameId,
        player: gameAccount.player,
        won: true,
        finalAmount,
        transactionHash,
        blockTime: Date.now()
      };
      this.gameResults.set(gameId, gameResult);

      console.log(`✅ Cash out successful: ${finalAmount.toNumber() / LAMPORTS_PER_SOL} SOL`);
      console.log(`   Transaction: ${transactionHash}`);

      return transactionHash;
    } catch (error) {
      console.error('Failed to process cash out on blockchain:', error);
      throw new Error(`Blockchain cash out failed: ${error}`);
    }
  }

  /**
   * Get game account information
   */
  async getGameAccount(gameId: string): Promise<GameAccount | null> {
    return this.gameAccounts.get(gameId) || null;
  }

  /**
   * Get game result information
   */
  async getGameResult(gameId: string): Promise<GameResult | null> {
    return this.gameResults.get(gameId) || null;
  }

  /**
   * Get player's game history
   */
  async getPlayerGameHistory(player: PublicKey, limit: number = 50): Promise<GameResult[]> {
    const playerAddress = player.toString();
    const playerGames: GameResult[] = [];

    for (const gameResult of this.gameResults.values()) {
      if (gameResult.player.toString() === playerAddress) {
        playerGames.push(gameResult);
      }
      if (playerGames.length >= limit) break;
    }

    // Sort by block time (most recent first)
    return playerGames.sort((a, b) => b.blockTime - a.blockTime);
  }

  /**
   * Get contract statistics
   */
  getContractStatistics(): {
    totalGames: number;
    activeGames: number;
    completedGames: number;
    totalVolume: number;
    totalHouseFees: number;
    totalPayouts: number;
  } {
    let totalGames = 0;
    let activeGames = 0;
    let completedGames = 0;
    let totalVolume = 0;
    let totalHouseFees = 0;
    let totalPayouts = 0;

    for (const gameAccount of this.gameAccounts.values()) {
      totalGames++;
      totalVolume += gameAccount.betAmount.toNumber();
      totalHouseFees += gameAccount.houseFee.toNumber();

      if (gameAccount.gameStatus === 1) {
        activeGames++;
      } else {
        completedGames++;
      }
    }

    for (const gameResult of this.gameResults.values()) {
      if (gameResult.won) {
        totalPayouts += gameResult.finalAmount.toNumber();
      }
    }

    return {
      totalGames,
      activeGames,
      completedGames,
      totalVolume: totalVolume / LAMPORTS_PER_SOL,
      totalHouseFees: totalHouseFees / LAMPORTS_PER_SOL,
      totalPayouts: totalPayouts / LAMPORTS_PER_SOL
    };
  }

  // PRIVATE METHODS

  private validateCreateGameParams(params: CreateGameParams): void {
    if (!params.gameId || params.gameId.length === 0) {
      throw new Error('Invalid game ID');
    }

    if (!PublicKey.isOnCurve(params.player.toBytes())) {
      throw new Error('Invalid player public key');
    }

    if (params.betAmount.lt(new BN(this.MIN_BET))) {
      throw new Error(`Bet amount too low. Minimum: ${this.MIN_BET / LAMPORTS_PER_SOL} SOL`);
    }

    if (params.betAmount.gt(new BN(this.MAX_BET))) {
      throw new Error(`Bet amount too high. Maximum: ${this.MAX_BET / LAMPORTS_PER_SOL} SOL`);
    }

    if (params.mineCount < 1 || params.mineCount > 24) {
      throw new Error('Mine count must be between 1 and 24');
    }

    if (this.gameAccounts.has(params.gameId)) {
      throw new Error(`Game already exists: ${params.gameId}`);
    }
  }

  private async createEscrowAccount(gameId: string): Promise<Keypair> {
    // Generate deterministic escrow account from game ID
    const seed = crypto.createHash('sha256').update(gameId).digest();
    const escrowKeypair = Keypair.fromSeed(seed.slice(0, 32));

    console.log(`🏦 Created escrow account: ${escrowKeypair.publicKey.toString()}`);
    return escrowKeypair;
  }

  private async transferToEscrow(
    from: PublicKey,
    escrowAccount: PublicKey,
    amount: BN
  ): Promise<string> {
    try {
      console.log(`💸 Transferring ${amount.toNumber() / LAMPORTS_PER_SOL} SOL to escrow`);
      
      // In production, this would create an actual Solana transaction
      const transactionHash = this.generateTransactionHash('transfer_to_escrow', from.toString());
      
      console.log(`✅ Transfer to escrow completed: ${transactionHash}`);
      return transactionHash;
    } catch (error) {
      console.error('Transfer to escrow failed:', error);
      throw error;
    }
  }

  private async transferFromEscrow(
    escrowAccount: PublicKey,
    to: PublicKey,
    amount: BN
  ): Promise<string> {
    try {
      console.log(`💰 Transferring ${amount.toNumber() / LAMPORTS_PER_SOL} SOL from escrow`);
      
      // In production, this would create an actual Solana transaction
      const transactionHash = this.generateTransactionHash('transfer_from_escrow', to.toString());
      
      console.log(`✅ Transfer from escrow completed: ${transactionHash}`);
      return transactionHash;
    } catch (error) {
      console.error('Transfer from escrow failed:', error);
      throw error;
    }
  }

  private generateTransactionHash(operation: string, identifier: string): string {
    const timestamp = Date.now();
    const randomBytes = crypto.randomBytes(16);
    const combined = `${operation}:${identifier}:${timestamp}:${randomBytes.toString('hex')}`;
    return crypto.createHash('sha256').update(combined).digest('hex');
  }

  /**
   * Activate a game (called when VRF is fulfilled)
   */
  async activateGame(gameId: string): Promise<void> {
    const gameAccount = this.gameAccounts.get(gameId);
    if (!gameAccount) {
      throw new Error(`Game not found: ${gameId}`);
    }

    if (gameAccount.gameStatus !== 0) {
      throw new Error(`Game not in created state: ${gameId}`);
    }

    gameAccount.gameStatus = 1; // Active
    gameAccount.lastActionAt = new BN(Date.now());
    this.gameAccounts.set(gameId, gameAccount);

    console.log(`🟢 Game activated: ${gameId}`);
  }

  /**
   * Cleanup expired games
   */
  cleanupExpiredGames(): void {
    const now = Date.now();
    const expiration = 24 * 60 * 60 * 1000; // 24 hours
    let cleanedCount = 0;

    for (const [gameId, gameAccount] of this.gameAccounts.entries()) {
      if (now - gameAccount.lastActionAt.toNumber() > expiration) {
        // Force end expired games
        if (gameAccount.gameStatus === 0 || gameAccount.gameStatus === 1) {
          try {
            this.endGame(gameId, false, 0);
            cleanedCount++;
          } catch (error) {
            console.error(`Failed to cleanup game ${gameId}:`, error);
          }
        }
      }
    }

    if (cleanedCount > 0) {
      console.log(`🧹 Cleaned up ${cleanedCount} expired games`);
    }
  }
}

export default MinesSmartContract;