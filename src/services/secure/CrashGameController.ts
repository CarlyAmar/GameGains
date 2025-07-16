import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { ChainlinkVRFService } from './ChainlinkVRFService';
import { CrashSmartContract } from '../blockchain/CrashSmartContract';
import { SignatureVerificationService } from './SignatureVerificationService';
import { EncryptedGameStorage } from './EncryptedGameStorage';
import { CrashWebSocketServer } from '../websocket/CrashWebSocketServer';
import * as crypto from 'crypto';

interface CrashBet {
  betId: string;
  playerWallet: string;
  betAmount: number;
  autoCashOut: number | null;
  cashOutAt: number | null;
  profit: number;
  timestamp: number;
  transactionId?: string;
}

interface CrashRound {
  roundId: string;
  serverSeed: string;
  clientSeed?: string;
  vrfRequestId: string;
  commitHash: string;
  status: 'betting' | 'flying' | 'crashed' | 'cancelled';
  bets: CrashBet[];
  crashPoint: number | null;
  currentMultiplier: number;
  startTime: number | null;
  endTime: number | null;
  createdAt: number;
  totalBetAmount: number;
  totalPayout: number;
  houseProfit: number;
  verificationData?: {
    serverSeed: string;
    vrfRandomness: string;
    calculatedCrashPoint: number;
  };
}

interface RoundStatistics {
  totalRounds: number;
  averageCrashPoint: number;
  totalVolume: number;
  totalPayout: number;
  houseEdge: number;
}

export class SecureCrashController {
  private chainlinkVRF: ChainlinkVRFService;
  private crashContract: CrashSmartContract;
  private signatureVerifier: SignatureVerificationService;
  private gameStorage: EncryptedGameStorage;
  private webSocketServer: CrashWebSocketServer;
  private connection: Connection;

  private activeRounds: Map<string, CrashRound> = new Map();
  private currentRoundId: string | null = null;
  private roundHistory: Map<string, CrashRound> = new Map();
  private playerBetLimits: Map<string, number[]> = new Map();

  private readonly HOUSE_EDGE = 0.01; // 1% house edge
  private readonly MIN_BET = 0.001; // 0.001 SOL
  private readonly MAX_BET = 1000; // 1000 SOL
  private readonly MIN_AUTO_CASHOUT = 1.01;
  private readonly MAX_AUTO_CASHOUT = 10000;
  private readonly BETTING_DURATION = 10000; // 10 seconds
  private readonly MAX_BETS_PER_PLAYER = 5;
  private readonly RATE_LIMIT_WINDOW = 60000; // 1 minute
  private readonly MAX_BETS_PER_MINUTE = 20;

  constructor(connection: Connection, webSocketPort: number = 8081) {
    this.connection = connection;
    this.chainlinkVRF = new ChainlinkVRFService();
    this.crashContract = new CrashSmartContract(connection);
    this.signatureVerifier = new SignatureVerificationService();
    this.gameStorage = new EncryptedGameStorage();
    this.webSocketServer = new CrashWebSocketServer(webSocketPort);

    // Start the round management cycle
    this.startRoundCycle();

    console.log('🚀 Secure Crash Game Controller initialized');
  }

  /**
   * Create a new provably fair crash round
   */
  async createProvablyFairRound(clientSeed?: string): Promise<{ roundId: string; commitHash: string }> {
    console.log('🎲 Creating new provably fair crash round...');

    try {
      // 1. Generate cryptographically secure server seed
      const serverSeed = crypto.randomBytes(32).toString('hex');
      
      // 2. Request Chainlink VRF for additional entropy
      const vrfRequest = await this.chainlinkVRF.requestRandomness({
        keyHash: process.env.CHAINLINK_KEY_HASH!,
        fee: process.env.CHAINLINK_FEE!,
        seed: Buffer.from(serverSeed, 'hex'),
        gameType: 'crash',
        playerWallet: 'system'
      });

      // 3. Create commit hash for transparency (before crash point calculation)
      const commitData = `${serverSeed}:${vrfRequest.requestId}:${clientSeed || 'no_client_seed'}`;
      const commitHash = crypto.createHash('sha256').update(commitData).digest('hex');

      // 4. Generate unique round ID
      const roundId = `crash_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;

      // 5. Create round object
      const round: CrashRound = {
        roundId,
        serverSeed,
        clientSeed,
        vrfRequestId: vrfRequest.requestId,
        commitHash,
        status: 'betting',
        bets: [],
        crashPoint: null, // Will be calculated when VRF fulfills
        currentMultiplier: 1.0,
        startTime: null,
        endTime: null,
        createdAt: Date.now(),
        totalBetAmount: 0,
        totalPayout: 0,
        houseProfit: 0
      };

      // 6. Store encrypted round data
      await this.gameStorage.storeGameState(roundId, round);
      this.activeRounds.set(roundId, round);

      // 7. Deploy round to smart contract
      await this.crashContract.createRound(roundId, commitHash, vrfRequest.requestId);

      // 8. Set as current round
      this.currentRoundId = roundId;

      // 9. Broadcast round creation
      this.webSocketServer.broadcastRoundCreated(roundId, commitHash, Date.now() + this.BETTING_DURATION);

      console.log(`✅ Round created: ${roundId} with commit: ${commitHash.slice(0, 16)}...`);

      return { roundId, commitHash };

    } catch (error) {
      console.error('Failed to create crash round:', error);
      throw new Error(`Round creation failed: ${error}`);
    }
  }

  /**
   * Place a bet in the current round
   */
  async placeBet(
    roundId: string,
    playerWallet: string,
    betAmount: number,
    autoCashOut: number | null,
    signature: string
  ): Promise<{ success: boolean; betId: string }> {
    console.log(`💰 Placing bet: ${betAmount} SOL for ${playerWallet} in round ${roundId}`);

    try {
      // 1. Verify signature
      const message = this.createBetMessage(roundId, betAmount, autoCashOut);
      const isValid = await this.signatureVerifier.verifyWalletSignature(
        playerWallet,
        message,
        signature
      );

      if (!isValid) {
        throw new Error('Invalid wallet signature for bet placement');
      }

      // 2. Validate round state
      const round = this.activeRounds.get(roundId);
      if (!round) {
        throw new Error('Round not found');
      }

      if (round.status !== 'betting') {
        throw new Error('Round is not accepting bets');
      }

      // 3. Rate limiting check
      if (!this.checkBetRateLimit(playerWallet)) {
        throw new Error('Betting rate limit exceeded');
      }

      // 4. Validate bet parameters
      this.validateBetParameters(betAmount, autoCashOut);

      // 5. Check player bet limits
      const playerBets = round.bets.filter(bet => bet.playerWallet === playerWallet);
      if (playerBets.length >= this.MAX_BETS_PER_PLAYER) {
        throw new Error('Maximum bets per player exceeded');
      }

      // 6. Verify player balance
      await this.verifyPlayerBalance(playerWallet, betAmount);

      // 7. Create bet
      const betId = `bet_${roundId}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const bet: CrashBet = {
        betId,
        playerWallet,
        betAmount,
        autoCashOut,
        cashOutAt: null,
        profit: 0,
        timestamp: Date.now()
      };

      // 8. Execute bet on smart contract (escrow funds)
      const transactionId = await this.crashContract.placeBet(
        roundId,
        betId,
        new PublicKey(playerWallet),
        betAmount,
        autoCashOut
      );

      bet.transactionId = transactionId;

      // 9. Add bet to round
      round.bets.push(bet);
      round.totalBetAmount += betAmount;

      // 10. Update encrypted storage
      await this.gameStorage.updateGameState(roundId, round);

      // 11. Record bet for rate limiting
      this.recordBetForRateLimit(playerWallet);

      // 12. Broadcast bet placed
      this.webSocketServer.broadcastBetPlaced(roundId, {
        betId,
        playerWallet,
        betAmount,
        autoCashOut,
        timestamp: bet.timestamp
      });

      console.log(`✅ Bet placed successfully: ${betId} for ${betAmount} SOL`);

      return { success: true, betId };

    } catch (error) {
      console.error('Bet placement failed:', error);
      throw new Error(`Bet placement failed: ${error}`);
    }
  }

  /**
   * Start the round (after betting period ends)
   */
  async startRound(roundId: string): Promise<void> {
    console.log(`🚀 Starting round: ${roundId}`);

    try {
      const round = this.activeRounds.get(roundId);
      if (!round) {
        throw new Error('Round not found');
      }

      if (round.status !== 'betting') {
        throw new Error('Round is not in betting state');
      }

      // 1. Get VRF result
      const vrfResult = await this.chainlinkVRF.getResult(round.vrfRequestId);
      if (!vrfResult.fulfilled) {
        console.log('⏳ VRF not yet fulfilled, delaying round start...');
        // Retry after delay
        setTimeout(() => this.startRound(roundId), 2000);
        return;
      }

      // 2. Calculate provably fair crash point
      round.crashPoint = this.calculateProvablyFairCrashPoint(
        round.serverSeed,
        vrfResult.randomness,
        round.roundId,
        round.clientSeed
      );

      // 3. Store verification data
      round.verificationData = {
        serverSeed: round.serverSeed,
        vrfRandomness: vrfResult.randomness,
        calculatedCrashPoint: round.crashPoint
      };

      // 4. Update round state
      round.status = 'flying';
      round.startTime = Date.now();
      round.currentMultiplier = 1.0;

      // 5. Update storage
      await this.gameStorage.updateGameState(roundId, round);

      // 6. Broadcast round start
      this.webSocketServer.broadcastRoundStarted(roundId, round.startTime);

      // 7. Begin multiplier progression
      await this.runMultiplierProgression(roundId);

      console.log(`✅ Round started: ${roundId}, crash point: ${round.crashPoint.toFixed(2)}x`);

    } catch (error) {
      console.error('Round start failed:', error);
      // Cancel round if start fails
      await this.cancelRound(roundId, `Start failed: ${error}`);
    }
  }

  /**
   * Run the authoritative multiplier progression
   */
  private async runMultiplierProgression(roundId: string): Promise<void> {
    const round = this.activeRounds.get(roundId);
    if (!round || !round.crashPoint || !round.startTime) {
      return;
    }

    console.log(`📈 Starting multiplier progression for round ${roundId}`);

    let lastUpdateTime = round.startTime;
    
    const progressionInterval = setInterval(async () => {
      try {
        const currentTime = Date.now();
        const elapsed = currentTime - round.startTime!;

        // Calculate current multiplier based on elapsed time
        round.currentMultiplier = this.calculateCurrentMultiplier(elapsed);

        // Check for auto cash outs
        await this.processAutoCashOuts(roundId, round.currentMultiplier);

        // Broadcast multiplier update (server-authoritative)
        this.webSocketServer.broadcastMultiplierUpdate(roundId, round.currentMultiplier, currentTime);

        // Check if crash point reached
        if (round.currentMultiplier >= round.crashPoint) {
          clearInterval(progressionInterval);
          await this.crashRound(roundId, round.crashPoint);
          return;
        }

        // Update storage periodically (every 500ms)
        if (currentTime - lastUpdateTime > 500) {
          await this.gameStorage.updateGameState(roundId, round);
          lastUpdateTime = currentTime;
        }

      } catch (error) {
        console.error('Multiplier progression error:', error);
        clearInterval(progressionInterval);
        await this.cancelRound(roundId, `Progression error: ${error}`);
      }
    }, 50); // 20fps server updates

    // Safety timeout (max 10 minutes per round)
    setTimeout(() => {
      clearInterval(progressionInterval);
      if (round.status === 'flying') {
        this.crashRound(roundId, round.crashPoint!);
      }
    }, 600000);
  }

  /**
   * Process auto cash outs for current multiplier
   */
  private async processAutoCashOuts(roundId: string, currentMultiplier: number): Promise<void> {
    const round = this.activeRounds.get(roundId);
    if (!round) return;

    const autoCashOuts: CrashBet[] = [];

    for (const bet of round.bets) {
      if (bet.autoCashOut && 
          bet.cashOutAt === null && 
          currentMultiplier >= bet.autoCashOut) {
        
        // Execute auto cash out
        bet.cashOutAt = bet.autoCashOut;
        bet.profit = bet.betAmount * bet.autoCashOut;
        round.totalPayout += bet.profit;
        
        autoCashOuts.push(bet);

        // Execute on smart contract
        try {
          await this.crashContract.cashOut(roundId, bet.betId, bet.autoCashOut);
        } catch (error) {
          console.error(`Auto cash out failed for bet ${bet.betId}:`, error);
        }
      }
    }

    // Broadcast auto cash outs
    if (autoCashOuts.length > 0) {
      this.webSocketServer.broadcastAutoCashOuts(roundId, autoCashOuts);
      console.log(`🎯 Processed ${autoCashOuts.length} auto cash outs at ${currentMultiplier.toFixed(2)}x`);
    }
  }

  /**
   * Manual cash out
   */
  async cashOut(
    roundId: string,
    betId: string,
    playerWallet: string,
    signature: string
  ): Promise<{ success: boolean; multiplier: number; profit: number }> {
    console.log(`💸 Cash out request: ${betId} in round ${roundId}`);

    try {
      // 1. Verify signature
      const message = `Cash out bet ${betId} in round ${roundId} at ${Date.now()}`;
      const isValid = await this.signatureVerifier.verifyWalletSignature(
        playerWallet,
        message,
        signature
      );

      if (!isValid) {
        throw new Error('Invalid signature for cash out');
      }

      // 2. Find round and validate
      const round = this.activeRounds.get(roundId);
      if (!round || round.status !== 'flying') {
        throw new Error('Cannot cash out in current round state');
      }

      // 3. Find bet and validate
      const bet = round.bets.find(b => b.betId === betId && b.playerWallet === playerWallet);
      if (!bet) {
        throw new Error('Bet not found');
      }

      if (bet.cashOutAt !== null) {
        throw new Error('Bet already cashed out');
      }

      // 4. Get current multiplier
      const currentMultiplier = round.currentMultiplier;

      // 5. Validate crash hasn't occurred
      if (currentMultiplier >= round.crashPoint!) {
        throw new Error('Round has already crashed');
      }

      // 6. Execute cash out
      bet.cashOutAt = currentMultiplier;
      bet.profit = bet.betAmount * currentMultiplier;
      round.totalPayout += bet.profit;

      // 7. Execute on smart contract
      await this.crashContract.cashOut(roundId, betId, currentMultiplier);

      // 8. Update storage
      await this.gameStorage.updateGameState(roundId, round);

      // 9. Broadcast cash out
      this.webSocketServer.broadcastManualCashOut(roundId, {
        betId,
        playerWallet,
        multiplier: currentMultiplier,
        profit: bet.profit,
        timestamp: Date.now()
      });

      console.log(`✅ Manual cash out successful: ${bet.profit.toFixed(4)} SOL at ${currentMultiplier.toFixed(2)}x`);

      return {
        success: true,
        multiplier: currentMultiplier,
        profit: bet.profit
      };

    } catch (error) {
      console.error('Cash out failed:', error);
      throw new Error(`Cash out failed: ${error}`);
    }
  }

  /**
   * Crash the round
   */
  private async crashRound(roundId: string, crashPoint: number): Promise<void> {
    console.log(`💥 Round crashed: ${roundId} at ${crashPoint.toFixed(2)}x`);

    try {
      const round = this.activeRounds.get(roundId);
      if (!round) return;

      // 1. Update round state
      round.status = 'crashed';
      round.endTime = Date.now();
      round.currentMultiplier = crashPoint;

      // 2. Calculate house profit
      round.houseProfit = round.totalBetAmount - round.totalPayout;

      // 3. Finalize on smart contract
      await this.crashContract.endRound(roundId, crashPoint);

      // 4. Update storage
      await this.gameStorage.updateGameState(roundId, round);

      // 5. Move to history
      this.roundHistory.set(roundId, round);
      this.activeRounds.delete(roundId);

      // 6. Clear current round
      if (this.currentRoundId === roundId) {
        this.currentRoundId = null;
      }

      // 7. Broadcast crash
      this.webSocketServer.broadcastRoundCrashed(roundId, crashPoint, {
        totalBets: round.bets.length,
        totalVolume: round.totalBetAmount,
        totalPayout: round.totalPayout,
        houseProfit: round.houseProfit,
        verificationData: round.verificationData
      });

      console.log(`✅ Round finalized: ${roundId}, House profit: ${round.houseProfit.toFixed(4)} SOL`);

    } catch (error) {
      console.error('Round crash finalization failed:', error);
    }
  }

  /**
   * Cancel a round (in case of errors)
   */
  private async cancelRound(roundId: string, reason: string): Promise<void> {
    console.log(`❌ Cancelling round: ${roundId}, Reason: ${reason}`);

    try {
      const round = this.activeRounds.get(roundId);
      if (!round) return;

      // 1. Update round state
      round.status = 'cancelled';
      round.endTime = Date.now();

      // 2. Refund all bets via smart contract
      for (const bet of round.bets) {
        try {
          await this.crashContract.refundBet(roundId, bet.betId);
        } catch (error) {
          console.error(`Failed to refund bet ${bet.betId}:`, error);
        }
      }

      // 3. Update storage
      await this.gameStorage.updateGameState(roundId, round);

      // 4. Move to history
      this.roundHistory.set(roundId, round);
      this.activeRounds.delete(roundId);

      // 5. Clear current round
      if (this.currentRoundId === roundId) {
        this.currentRoundId = null;
      }

      // 6. Broadcast cancellation
      this.webSocketServer.broadcastRoundCancelled(roundId, reason);

      console.log(`✅ Round cancelled and refunds processed: ${roundId}`);

    } catch (error) {
      console.error('Round cancellation failed:', error);
    }
  }

  // PRIVATE CALCULATION METHODS

  private calculateProvablyFairCrashPoint(
    serverSeed: string,
    vrfRandomness: string,
    roundId: string,
    clientSeed?: string
  ): number {
    console.log('🧮 Calculating provably fair crash point...');

    // Combine all entropy sources
    const combinedSeed = crypto.createHash('sha256')
      .update(`${serverSeed}:${vrfRandomness}:${roundId}:${clientSeed || 'default'}`)
      .digest('hex');

    // Convert to a uniform random value between 0 and 1
    const hex = combinedSeed.substr(0, 13); // Use 52 bits for precision
    const randomValue = parseInt(hex, 16) / Math.pow(2, 52);

    // Calculate crash point using exponential distribution with house edge
    const houseEdgeAdjustment = 1 - this.HOUSE_EDGE;
    const crashPoint = Math.max(1.0, 1 / (1 - randomValue * houseEdgeAdjustment));

    // Cap at maximum value
    const finalCrashPoint = Math.min(crashPoint, this.MAX_AUTO_CASHOUT);

    console.log(`🎲 Crash point calculated: ${finalCrashPoint.toFixed(2)}x`);
    return Math.round(finalCrashPoint * 100) / 100; // Round to 2 decimal places
  }

  private calculateCurrentMultiplier(elapsedMs: number): number {
    // Exponential growth: 1.00x at start, growing based on time
    // Formula: multiplier = e^(growth_rate * time_seconds)
    const timeSeconds = elapsedMs / 1000;
    const growthRate = 0.1; // Growth rate parameter
    
    const multiplier = Math.exp(growthRate * timeSeconds);
    return Math.round(multiplier * 100) / 100; // Round to 2 decimal places
  }

  // VALIDATION METHODS

  private validateBetParameters(betAmount: number, autoCashOut: number | null): void {
    if (betAmount < this.MIN_BET || betAmount > this.MAX_BET) {
      throw new Error(`Bet amount must be between ${this.MIN_BET} and ${this.MAX_BET} SOL`);
    }

    if (autoCashOut !== null) {
      if (autoCashOut < this.MIN_AUTO_CASHOUT || autoCashOut > this.MAX_AUTO_CASHOUT) {
        throw new Error(`Auto cash out must be between ${this.MIN_AUTO_CASHOUT}x and ${this.MAX_AUTO_CASHOUT}x`);
      }
    }

    if (!Number.isFinite(betAmount) || betAmount <= 0) {
      throw new Error('Invalid bet amount');
    }
  }

  private async verifyPlayerBalance(playerWallet: string, betAmount: number): Promise<void> {
    try {
      const publicKey = new PublicKey(playerWallet);
      const balance = await this.connection.getBalance(publicKey);
      const requiredLamports = betAmount * LAMPORTS_PER_SOL;

      if (balance < requiredLamports) {
        throw new Error('Insufficient balance for bet amount');
      }
    } catch (error) {
      throw new Error(`Balance verification failed: ${error}`);
    }
  }

  private checkBetRateLimit(playerWallet: string): boolean {
    const now = Date.now();
    const playerBets = this.playerBetLimits.get(playerWallet) || [];

    // Remove bets older than rate limit window
    const recentBets = playerBets.filter(timestamp => now - timestamp < this.RATE_LIMIT_WINDOW);

    if (recentBets.length >= this.MAX_BETS_PER_MINUTE) {
      return false;
    }

    return true;
  }

  private recordBetForRateLimit(playerWallet: string): void {
    const now = Date.now();
    const playerBets = this.playerBetLimits.get(playerWallet) || [];
    
    playerBets.push(now);
    
    // Keep only recent bets
    const recentBets = playerBets.filter(timestamp => now - timestamp < this.RATE_LIMIT_WINDOW);
    this.playerBetLimits.set(playerWallet, recentBets);
  }

  private createBetMessage(roundId: string, betAmount: number, autoCashOut: number | null): string {
    return `Place crash bet: ${betAmount} SOL${autoCashOut ? `, auto: ${autoCashOut}x` : ''} in round ${roundId} at ${Date.now()}`;
  }

  // ROUND MANAGEMENT

  private startRoundCycle(): void {
    console.log('🔄 Starting round management cycle...');

    // Create initial round
    this.createProvablyFairRound();

    // Set up round cycle
    setInterval(async () => {
      try {
        if (!this.currentRoundId) {
          await this.createProvablyFairRound();
        }
      } catch (error) {
        console.error('Round cycle error:', error);
      }
    }, this.BETTING_DURATION + 5000); // Create new round 5 seconds after betting ends
  }

  // PUBLIC QUERY METHODS

  getCurrentRound(): CrashRound | null {
    return this.currentRoundId ? this.activeRounds.get(this.currentRoundId) || null : null;
  }

  getRoundHistory(limit: number = 100): CrashRound[] {
    const rounds = Array.from(this.roundHistory.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);

    return rounds.map(round => ({
      ...round,
      // Don't expose sensitive data in history
      serverSeed: '',
      verificationData: round.status === 'crashed' ? round.verificationData : undefined
    }));
  }

  getStatistics(): RoundStatistics {
    const completedRounds = Array.from(this.roundHistory.values())
      .filter(round => round.status === 'crashed');

    if (completedRounds.length === 0) {
      return {
        totalRounds: 0,
        averageCrashPoint: 0,
        totalVolume: 0,
        totalPayout: 0,
        houseEdge: 0
      };
    }

    const totalVolume = completedRounds.reduce((sum, round) => sum + round.totalBetAmount, 0);
    const totalPayout = completedRounds.reduce((sum, round) => sum + round.totalPayout, 0);
    const averageCrashPoint = completedRounds.reduce((sum, round) => sum + (round.crashPoint || 0), 0) / completedRounds.length;
    const actualHouseEdge = totalVolume > 0 ? (totalVolume - totalPayout) / totalVolume : 0;

    return {
      totalRounds: completedRounds.length,
      averageCrashPoint,
      totalVolume,
      totalPayout,
      houseEdge: actualHouseEdge
    };
  }

  /**
   * Verify round fairness
   */
  verifyRoundFairness(roundId: string): {
    isValid: boolean;
    calculatedCrashPoint: number;
    storedCrashPoint: number;
    verificationData: any;
  } {
    const round = this.roundHistory.get(roundId) || this.activeRounds.get(roundId);
    
    if (!round || !round.verificationData) {
      return {
        isValid: false,
        calculatedCrashPoint: 0,
        storedCrashPoint: 0,
        verificationData: null
      };
    }

    // Recalculate crash point with stored data
    const recalculatedCrashPoint = this.calculateProvablyFairCrashPoint(
      round.verificationData.serverSeed,
      round.verificationData.vrfRandomness,
      round.roundId,
      round.clientSeed
    );

    return {
      isValid: Math.abs(recalculatedCrashPoint - round.verificationData.calculatedCrashPoint) < 0.01,
      calculatedCrashPoint: recalculatedCrashPoint,
      storedCrashPoint: round.verificationData.calculatedCrashPoint,
      verificationData: round.verificationData
    };
  }

  /**
   * Shutdown the controller
   */
  shutdown(): void {
    console.log('🛑 Shutting down Crash Game Controller...');
    
    // Cancel any active rounds
    for (const roundId of this.activeRounds.keys()) {
      this.cancelRound(roundId, 'Server shutdown');
    }

    // Shutdown services
    this.webSocketServer.shutdown();
    this.signatureVerifier.shutdown();
    this.gameStorage.shutdown();

    console.log('✅ Crash Game Controller shutdown complete');
  }
}

export default SecureCrashController;