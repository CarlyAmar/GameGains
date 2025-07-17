import winston from 'winston';
import { BlockchainService } from './BlockchainService';
import { VRFService } from './VRFService';
import { AuditLogger } from './AuditLogger';
import { ShadowStorageService } from './ShadowStorageService';
import { v4 as uuidv4 } from 'uuid';
import NodeCache from 'node-cache';

interface GameEngineConfig {
  blockchainService: BlockchainService;
  vrfService: VRFService;
  auditLogger: AuditLogger;
  shadowStorage?: ShadowStorageService;
}

interface CrashRoundSettings {
  bettingDuration: number; // seconds
  maxMultiplier: number;
  houseEdge: number;
  minBet: number;
  maxBet: number;
}

interface CrashRound {
  roundId: string;
  status: 'betting' | 'starting' | 'flying' | 'crashed' | 'cancelled';
  settings: CrashRoundSettings;
  vrfRequestId: string;
  vrfResult?: any;
  currentMultiplier: number;
  crashPoint: number | null;
  startTime: number | null;
  endTime: number | null;
  bettingEndTime: number;
  totalBets: number;
  totalPayout: number;
  authority: string;
  blockchainTx: string;
  bets: Map<string, GameBet>;
  serverSeedHash: string;
  fairnessProof?: any;
}

interface GameBet {
  betId: string;
  roundId: string;
  playerId: string;
  playerWallet: string;
  amount: number;
  autoCashOut: number | null;
  cashOutAt: number | null;
  profit: number;
  status: 'active' | 'cashed_out' | 'lost' | 'refunded';
  timestamp: number;
  signature: string;
  blockchainTx: string;
  validated: boolean;
  riskScore: number;
}

interface PlayerStats {
  playerId: string;
  totalBets: number;
  totalWagered: number;
  totalWon: number;
  totalLost: number;
  biggestWin: number;
  winRate: number;
  averageMultiplier: number;
  riskScore: number;
  lastActivity: number;
}

interface RiskLimitCheck {
  allowed: boolean;
  reason?: string;
  limits: {
    dailyLimit: number;
    hourlyLimit: number;
    maxSingleBet: number;
    currentDailyTotal: number;
    currentHourlyTotal: number;
  };
}

export class GameEngine {
  private logger: winston.Logger;
  private blockchainService: BlockchainService;
  private vrfService: VRFService;
  private auditLogger: AuditLogger;
  private shadowStorage?: ShadowStorageService;
  private cache: NodeCache;

  // Game state
  private activeRounds: Map<string, CrashRound> = new Map();
  private playerStats: Map<string, PlayerStats> = new Map();
  private gameHistory: CrashRound[] = [];
  
  // Risk management
  private playerLimits: Map<string, any> = new Map();
  private suspiciousActivities: Map<string, any[]> = new Map();

  constructor(config: GameEngineConfig) {
    this.blockchainService = config.blockchainService;
    this.vrfService = config.vrfService;
    this.auditLogger = config.auditLogger;
    this.shadowStorage = config.shadowStorage;

    this.cache = new NodeCache({
      stdTTL: 300, // 5 minutes
      checkperiod: 60
    });

    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.json(),
      defaultMeta: { service: 'game-engine' }
    });

    // Start game loop
    this.startGameLoop();
    
    this.logger.info('🎮 Game Engine initialized');
  }

  /**
   * Create a new crash game round
   */
  async createCrashRound(params: {
    roundId: string;
    vrfRequestId: string;
    settings: CrashRoundSettings;
    authority: string;
    blockchainTx: string;
  }): Promise<CrashRound> {
    const { roundId, vrfRequestId, settings, authority, blockchainTx } = params;

    try {
      // Validate settings
      if (!this.validateGameSettings('crash', settings)) {
        throw new Error('Invalid game settings');
      }

      // Generate server seed hash for provable fairness
      const serverSeed = this.generateServerSeed(roundId);
      const serverSeedHash = this.hashServerSeed(serverSeed);

      // Create round
      const round: CrashRound = {
        roundId,
        status: 'betting',
        settings: {
          ...settings,
          minBet: parseFloat(process.env.MIN_BET_AMOUNT || '0.001'),
          maxBet: parseFloat(process.env.MAX_BET_AMOUNT || '1000')
        },
        vrfRequestId,
        currentMultiplier: 1.0,
        crashPoint: null,
        startTime: null,
        endTime: null,
        bettingEndTime: Date.now() + (settings.bettingDuration * 1000),
        totalBets: 0,
        totalPayout: 0,
        authority,
        blockchainTx,
        bets: new Map(),
        serverSeedHash,
        fairnessProof: {
          serverSeedHash,
          vrfRequestId,
          roundId
        }
      };

      // Store round
      this.activeRounds.set(roundId, round);

      // Store in Shadow Drive for persistence
      if (this.shadowStorage) {
        await this.shadowStorage.storeGameState(roundId, round);
      }

      this.logger.info(`🎲 Created crash round: ${roundId}`);
      this.logger.info(`   Betting Duration: ${settings.bettingDuration}s`);
      this.logger.info(`   Max Multiplier: ${settings.maxMultiplier}x`);
      this.logger.info(`   House Edge: ${settings.houseEdge}%`);
      this.logger.info(`   VRF Request: ${vrfRequestId}`);

      return round;
    } catch (error) {
      this.logger.error(`Failed to create crash round ${roundId}:`, error);
      throw error;
    }
  }

  /**
   * Place a bet in a game round
   */
  async placeBet(params: {
    betId: string;
    roundId: string;
    playerId: string;
    playerWallet: string;
    amount: number;
    autoCashOut: number | null;
    signature: string;
    blockchainTx: string;
  }): Promise<GameBet> {
    const { betId, roundId, playerId, playerWallet, amount, autoCashOut, signature, blockchainTx } = params;

    try {
      const round = this.activeRounds.get(roundId);
      if (!round) {
        throw new Error('Game round not found');
      }

      if (round.status !== 'betting') {
        throw new Error('Round not accepting bets');
      }

      if (Date.now() > round.bettingEndTime) {
        throw new Error('Betting period has ended');
      }

      // Calculate risk score for this bet
      const riskScore = await this.calculateBetRiskScore(playerId, amount, roundId);

      // Create bet
      const bet: GameBet = {
        betId,
        roundId,
        playerId,
        playerWallet,
        amount,
        autoCashOut,
        cashOutAt: null,
        profit: 0,
        status: 'active',
        timestamp: Date.now(),
        signature,
        blockchainTx,
        validated: true,
        riskScore
      };

      // Add bet to round
      round.bets.set(betId, bet);
      round.totalBets += amount;

      // Update player stats
      await this.updatePlayerStats(playerId, 'bet_placed', { amount, roundId });

      // Store updated round
      if (this.shadowStorage) {
        await this.shadowStorage.storeGameState(roundId, round);
      }

      this.logger.info(`💰 Bet placed: ${betId}`);
      this.logger.info(`   Player: ${playerId}`);
      this.logger.info(`   Amount: ${amount} SOL`);
      this.logger.info(`   Auto Cash Out: ${autoCashOut || 'None'}`);
      this.logger.info(`   Risk Score: ${riskScore}`);

      return bet;
    } catch (error) {
      this.logger.error(`Failed to place bet ${betId}:`, error);
      throw error;
    }
  }

  /**
   * Process cashout
   */
  async processCashout(params: {
    roundId: string;
    betId: string;
    playerId: string;
    multiplier: number;
    signature: string;
    blockchainTx: string;
  }): Promise<{ amount: number; profit: number; multiplier: number }> {
    const { roundId, betId, playerId, multiplier, signature, blockchainTx } = params;

    try {
      const round = this.activeRounds.get(roundId);
      if (!round) {
        throw new Error('Game round not found');
      }

      const bet = round.bets.get(betId);
      if (!bet) {
        throw new Error('Bet not found');
      }

      if (bet.playerId !== playerId) {
        throw new Error('Unauthorized cashout attempt');
      }

      if (bet.status !== 'active') {
        throw new Error('Bet not active');
      }

      if (round.status !== 'flying') {
        throw new Error('Game not in flying state');
      }

      // Calculate payout
      const grossPayout = bet.amount * multiplier;
      const houseFee = grossPayout * (round.settings.houseEdge / 100);
      const netPayout = grossPayout - houseFee;
      const profit = netPayout - bet.amount;

      // Update bet
      bet.cashOutAt = multiplier;
      bet.profit = profit;
      bet.status = 'cashed_out';

      // Update round totals
      round.totalPayout += netPayout;

      // Update player stats
      await this.updatePlayerStats(playerId, 'cashout', { 
        amount: bet.amount,
        payout: netPayout,
        profit,
        multiplier,
        roundId 
      });

      // Store updated round
      if (this.shadowStorage) {
        await this.shadowStorage.storeGameState(roundId, round);
      }

      this.logger.info(`💸 Cashout processed: ${betId}`);
      this.logger.info(`   Multiplier: ${multiplier.toFixed(2)}x`);
      this.logger.info(`   Gross Payout: ${grossPayout.toFixed(4)} SOL`);
      this.logger.info(`   House Fee: ${houseFee.toFixed(4)} SOL`);
      this.logger.info(`   Net Payout: ${netPayout.toFixed(4)} SOL`);
      this.logger.info(`   Profit: ${profit.toFixed(4)} SOL`);

      return {
        amount: netPayout,
        profit,
        multiplier
      };
    } catch (error) {
      this.logger.error(`Failed to process cashout ${betId}:`, error);
      throw error;
    }
  }

  /**
   * Get current multiplier for a round
   */
  async getCurrentMultiplier(roundId: string): Promise<number | null> {
    const round = this.activeRounds.get(roundId);
    if (!round || round.status !== 'flying') {
      return null;
    }

    return round.currentMultiplier;
  }

  /**
   * Validate game settings
   */
  validateGameSettings(gameType: string, settings: any): boolean {
    if (gameType === 'crash') {
      const crashSettings = settings as CrashRoundSettings;
      
      // Validate betting duration
      if (crashSettings.bettingDuration < 10 || crashSettings.bettingDuration > 300) {
        return false;
      }

      // Validate max multiplier
      if (crashSettings.maxMultiplier < 1.01 || crashSettings.maxMultiplier > 1000000) {
        return false;
      }

      // Validate house edge
      if (crashSettings.houseEdge < 0.01 || crashSettings.houseEdge > 10) {
        return false;
      }

      return true;
    }

    return false;
  }

  /**
   * Validate bet parameters
   */
  async validateBet(params: {
    roundId: string;
    playerId: string;
    playerWallet: string;
    amount: number;
    autoCashOut?: number | null;
  }): Promise<{ valid: boolean; reason?: string }> {
    const { roundId, playerId, playerWallet, amount, autoCashOut } = params;

    // Check if round exists and is accepting bets
    const round = this.activeRounds.get(roundId);
    if (!round) {
      return { valid: false, reason: 'Game round not found' };
    }

    if (round.status !== 'betting') {
      return { valid: false, reason: 'Round not accepting bets' };
    }

    if (Date.now() > round.bettingEndTime) {
      return { valid: false, reason: 'Betting period has ended' };
    }

    // Validate bet amount
    if (amount < round.settings.minBet || amount > round.settings.maxBet) {
      return { valid: false, reason: `Bet amount must be between ${round.settings.minBet} and ${round.settings.maxBet} SOL` };
    }

    // Validate auto cashout
    if (autoCashOut !== null && autoCashOut !== undefined) {
      if (autoCashOut < 1.01 || autoCashOut > round.settings.maxMultiplier) {
        return { valid: false, reason: `Auto cashout must be between 1.01x and ${round.settings.maxMultiplier}x` };
      }
    }

    // Check if player already has a bet in this round
    for (const bet of round.bets.values()) {
      if (bet.playerId === playerId && bet.status === 'active') {
        return { valid: false, reason: 'Player already has an active bet in this round' };
      }
    }

    return { valid: true };
  }

  /**
   * Validate cashout attempt
   */
  async validateCashout(params: {
    roundId: string;
    betId: string;
    playerId: string;
  }): Promise<{ valid: boolean; reason?: string }> {
    const { roundId, betId, playerId } = params;

    const round = this.activeRounds.get(roundId);
    if (!round) {
      return { valid: false, reason: 'Game round not found' };
    }

    if (round.status !== 'flying') {
      return { valid: false, reason: 'Game not in flying state' };
    }

    const bet = round.bets.get(betId);
    if (!bet) {
      return { valid: false, reason: 'Bet not found' };
    }

    if (bet.playerId !== playerId) {
      return { valid: false, reason: 'Unauthorized cashout attempt' };
    }

    if (bet.status !== 'active') {
      return { valid: false, reason: 'Bet not active' };
    }

    return { valid: true };
  }

  /**
   * Check player risk limits
   */
  async checkPlayerRiskLimits(playerId: string, betAmount: number): Promise<RiskLimitCheck> {
    const stats = this.playerStats.get(playerId);
    const now = Date.now();
    const oneHour = 60 * 60 * 1000;
    const oneDay = 24 * oneHour;

    // Default limits (can be customized per player)
    const limits = {
      dailyLimit: 100, // SOL
      hourlyLimit: 25, // SOL
      maxSingleBet: 10, // SOL
      currentDailyTotal: 0,
      currentHourlyTotal: 0
    };

    // Calculate current usage
    if (stats) {
      // This would normally query actual bet history
      // For now, using cached stats
      const recentBets = this.cache.get(`recent_bets_${playerId}`) as any[] || [];
      
      limits.currentDailyTotal = recentBets
        .filter(bet => now - bet.timestamp < oneDay)
        .reduce((sum, bet) => sum + bet.amount, 0);
      
      limits.currentHourlyTotal = recentBets
        .filter(bet => now - bet.timestamp < oneHour)
        .reduce((sum, bet) => sum + bet.amount, 0);
    }

    // Check limits
    if (betAmount > limits.maxSingleBet) {
      return {
        allowed: false,
        reason: `Single bet limit exceeded. Maximum: ${limits.maxSingleBet} SOL`,
        limits
      };
    }

    if (limits.currentHourlyTotal + betAmount > limits.hourlyLimit) {
      return {
        allowed: false,
        reason: `Hourly limit exceeded. Remaining: ${limits.hourlyLimit - limits.currentHourlyTotal} SOL`,
        limits
      };
    }

    if (limits.currentDailyTotal + betAmount > limits.dailyLimit) {
      return {
        allowed: false,
        reason: `Daily limit exceeded. Remaining: ${limits.dailyLimit - limits.currentDailyTotal} SOL`,
        limits
      };
    }

    return { allowed: true, limits };
  }

  /**
   * Get game status
   */
  async getGameStatus(): Promise<any> {
    const activeRoundsArray = Array.from(this.activeRounds.values()).map(round => ({
      roundId: round.roundId,
      status: round.status,
      currentMultiplier: round.currentMultiplier,
      totalBets: round.totalBets,
      betCount: round.bets.size,
      timeRemaining: round.status === 'betting' ? Math.max(0, round.bettingEndTime - Date.now()) : null
    }));

    return {
      activeRounds: activeRoundsArray,
      totalActiveRounds: this.activeRounds.size,
      totalPlayers: this.playerStats.size,
      systemStatus: 'operational',
      lastUpdate: Date.now()
    };
  }

  /**
   * Get game round details
   */
  async getGameRound(roundId: string): Promise<CrashRound | null> {
    return this.activeRounds.get(roundId) || null;
  }

  /**
   * Get player bets for a round
   */
  async getPlayerBets(roundId: string, playerId: string): Promise<GameBet[]> {
    const round = this.activeRounds.get(roundId);
    if (!round) {
      return [];
    }

    const playerBets: GameBet[] = [];
    for (const bet of round.bets.values()) {
      if (bet.playerId === playerId) {
        playerBets.push(bet);
      }
    }

    return playerBets.sort((a, b) => b.timestamp - a.timestamp);
  }

  /**
   * Get player game history
   */
  async getPlayerHistory(params: {
    playerId: string;
    limit: number;
    offset: number;
    gameType?: string;
  }): Promise<any[]> {
    // In production, this would query from Shadow Drive
    // For now, return recent rounds where player participated
    const playerHistory: any[] = [];

    for (const round of this.gameHistory) {
      for (const bet of round.bets.values()) {
        if (bet.playerId === params.playerId) {
          playerHistory.push({
            roundId: round.roundId,
            gameType: 'crash',
            bet,
            round: {
              crashPoint: round.crashPoint,
              startTime: round.startTime,
              endTime: round.endTime
            },
            outcome: bet.status,
            profit: bet.profit
          });
        }
      }
    }

    return playerHistory
      .sort((a, b) => b.bet.timestamp - a.bet.timestamp)
      .slice(params.offset, params.offset + params.limit);
  }

  /**
   * Get leaderboard
   */
  async getLeaderboard(params: {
    period: string;
    gameType?: string;
    limit: number;
  }): Promise<any[]> {
    const leaderboard: any[] = [];

    for (const [playerId, stats] of this.playerStats.entries()) {
      leaderboard.push({
        playerId,
        totalWagered: stats.totalWagered,
        totalWon: stats.totalWon,
        profit: stats.totalWon - stats.totalWagered,
        winRate: stats.winRate,
        averageMultiplier: stats.averageMultiplier,
        rank: 0 // Will be calculated after sorting
      });
    }

    // Sort by profit
    leaderboard.sort((a, b) => b.profit - a.profit);

    // Assign ranks
    leaderboard.forEach((entry, index) => {
      entry.rank = index + 1;
    });

    return leaderboard.slice(0, params.limit);
  }

  /**
   * Verify game fairness
   */
  async verifyGameFairness(params: {
    roundId: string;
    vrfRequestId: string;
  }): Promise<any> {
    const { roundId, vrfRequestId } = params;

    try {
      // Get VRF result
      const vrfResult = await this.vrfService.getResult(vrfRequestId);
      
      if (!vrfResult.fulfilled) {
        return {
          verified: false,
          reason: 'VRF not yet fulfilled',
          vrfRequestId
        };
      }

      // Get round data
      const round = this.activeRounds.get(roundId) || 
                   this.gameHistory.find(r => r.roundId === roundId);
      
      if (!round) {
        return {
          verified: false,
          reason: 'Round not found',
          roundId
        };
      }

      // Verify crash point calculation
      const calculatedCrashPoint = this.calculateCrashPointFromVRF(vrfResult.randomness);
      const actualCrashPoint = round.crashPoint;

      const verified = Math.abs(calculatedCrashPoint - actualCrashPoint!) < 0.01;

      return {
        verified,
        roundId,
        vrfRequestId,
        vrfResult: {
          randomness: vrfResult.randomness,
          blockNumber: vrfResult.blockNumber,
          transactionHash: vrfResult.transactionHash
        },
        crashPoint: {
          calculated: calculatedCrashPoint,
          actual: actualCrashPoint,
          difference: Math.abs(calculatedCrashPoint - actualCrashPoint!)
        },
        serverSeedHash: round.serverSeedHash,
        verificationUrl: `https://verify.gamegains.com/${roundId}`,
        timestamp: Date.now()
      };
    } catch (error) {
      this.logger.error(`Fairness verification failed for ${roundId}:`, error);
      return {
        verified: false,
        reason: 'Verification failed',
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  // PRIVATE METHODS

  private startGameLoop(): void {
    setInterval(() => {
      this.processActiveRounds();
    }, 100); // 100ms loop for smooth multiplier updates

    setInterval(() => {
      this.cleanupOldRounds();
    }, 60000); // 1 minute cleanup
  }

  private async processActiveRounds(): Promise<void> {
    const now = Date.now();

    for (const [roundId, round] of this.activeRounds.entries()) {
      try {
        // Start round if betting period ended
        if (round.status === 'betting' && now >= round.bettingEndTime) {
          await this.startCrashRound(round);
        }

        // Update multiplier for flying rounds
        if (round.status === 'flying') {
          await this.updateCrashMultiplier(round);
        }

        // Check for crash
        if (round.status === 'flying' && round.crashPoint && round.currentMultiplier >= round.crashPoint) {
          await this.crashRound(round);
        }
      } catch (error) {
        this.logger.error(`Error processing round ${roundId}:`, error);
      }
    }
  }

  private async startCrashRound(round: CrashRound): Promise<void> {
    try {
      // Wait for VRF result
      const vrfResult = await this.vrfService.getResult(round.vrfRequestId);
      if (!vrfResult.fulfilled) {
        // Wait longer for VRF
        return;
      }

      // Calculate crash point from VRF
      round.crashPoint = this.calculateCrashPointFromVRF(vrfResult.randomness);
      round.vrfResult = vrfResult;
      round.status = 'flying';
      round.startTime = Date.now();

      this.logger.info(`🚀 Crash round started: ${round.roundId}`);
      this.logger.info(`   Crash Point: ${round.crashPoint.toFixed(2)}x`);
      this.logger.info(`   Total Bets: ${round.bets.size}`);
      this.logger.info(`   Total Volume: ${round.totalBets.toFixed(4)} SOL`);

    } catch (error) {
      this.logger.error(`Failed to start crash round ${round.roundId}:`, error);
      round.status = 'cancelled';
    }
  }

  private async updateCrashMultiplier(round: CrashRound): Promise<void> {
    if (!round.startTime) return;

    const elapsed = Date.now() - round.startTime;
    const secondsElapsed = elapsed / 1000;

    // Exponential curve: multiplier = e^(t * growth_rate)
    const growthRate = 0.1; // Adjust for game feel
    round.currentMultiplier = Math.exp(secondsElapsed * growthRate);

    // Process auto-cashouts
    for (const bet of round.bets.values()) {
      if (bet.status === 'active' && bet.autoCashOut && round.currentMultiplier >= bet.autoCashOut) {
        try {
          await this.processCashout({
            roundId: round.roundId,
            betId: bet.betId,
            playerId: bet.playerId,
            multiplier: bet.autoCashOut,
            signature: bet.signature,
            blockchainTx: bet.blockchainTx
          });
        } catch (error) {
          this.logger.error(`Auto-cashout failed for bet ${bet.betId}:`, error);
        }
      }
    }
  }

  private async crashRound(round: CrashRound): Promise<void> {
    try {
      round.status = 'crashed';
      round.endTime = Date.now();

      // Mark all remaining active bets as lost
      for (const bet of round.bets.values()) {
        if (bet.status === 'active') {
          bet.status = 'lost';
          bet.profit = -bet.amount;
          
          // Update player stats
          await this.updatePlayerStats(bet.playerId, 'bet_lost', {
            amount: bet.amount,
            roundId: round.roundId
          });
        }
      }

      // End round on blockchain
      await this.blockchainService.endGameRound(round.roundId, {
        crashPoint: round.crashPoint,
        totalBets: round.totalBets,
        totalPayout: round.totalPayout
      });

      // Move to history
      this.gameHistory.unshift(round);
      if (this.gameHistory.length > 1000) {
        this.gameHistory = this.gameHistory.slice(0, 1000);
      }

      // Remove from active rounds
      this.activeRounds.delete(round.roundId);

      // Store final state in Shadow Drive
      if (this.shadowStorage) {
        await this.shadowStorage.storeGameState(`final_${round.roundId}`, round);
      }

      this.logger.info(`💥 Crash round ended: ${round.roundId}`);
      this.logger.info(`   Final Multiplier: ${round.currentMultiplier.toFixed(2)}x`);
      this.logger.info(`   Crash Point: ${round.crashPoint!.toFixed(2)}x`);
      this.logger.info(`   Total Payout: ${round.totalPayout.toFixed(4)} SOL`);
      this.logger.info(`   House Profit: ${(round.totalBets - round.totalPayout).toFixed(4)} SOL`);

    } catch (error) {
      this.logger.error(`Failed to crash round ${round.roundId}:`, error);
    }
  }

  private calculateCrashPointFromVRF(randomness: string): number {
    // Convert VRF randomness to crash point using provably fair algorithm
    const crypto = require('crypto');
    const hash = crypto.createHash('sha256').update(randomness).digest('hex');
    const hashNumber = parseInt(hash.substring(0, 8), 16);
    const normalized = hashNumber / 0xFFFFFFFF;
    
    // Use exponential distribution to generate crash point
    // This ensures house edge while providing fair distribution
    const houseEdge = parseFloat(process.env.HOUSE_EDGE_PERCENTAGE || '2') / 100;
    const crashPoint = 1 / (1 - normalized * (1 - houseEdge));
    
    // Clamp to reasonable bounds
    return Math.max(1.01, Math.min(crashPoint, 1000000));
  }

  private generateServerSeed(roundId: string): string {
    const crypto = require('crypto');
    return crypto.randomBytes(32).toString('hex');
  }

  private hashServerSeed(seed: string): string {
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(seed).digest('hex');
  }

  private async calculateBetRiskScore(playerId: string, amount: number, roundId: string): Promise<number> {
    let riskScore = 0;

    // Amount-based risk
    if (amount > 10) riskScore += 20;
    if (amount > 50) riskScore += 30;

    // Frequency-based risk
    const recentBets = this.cache.get(`recent_bets_${playerId}`) as any[] || [];
    if (recentBets.length > 10) riskScore += 15;

    // Player history risk
    const stats = this.playerStats.get(playerId);
    if (stats && stats.riskScore > 50) {
      riskScore += 25;
    }

    return Math.min(riskScore, 100);
  }

  private async updatePlayerStats(playerId: string, eventType: string, data: any): Promise<void> {
    let stats = this.playerStats.get(playerId);
    
    if (!stats) {
      stats = {
        playerId,
        totalBets: 0,
        totalWagered: 0,
        totalWon: 0,
        totalLost: 0,
        biggestWin: 0,
        winRate: 0,
        averageMultiplier: 0,
        riskScore: 0,
        lastActivity: Date.now()
      };
    }

    stats.lastActivity = Date.now();

    switch (eventType) {
      case 'bet_placed':
        stats.totalBets++;
        stats.totalWagered += data.amount;
        break;
      
      case 'cashout':
        stats.totalWon += data.payout;
        if (data.profit > stats.biggestWin) {
          stats.biggestWin = data.profit;
        }
        break;
      
      case 'bet_lost':
        stats.totalLost += data.amount;
        break;
    }

    // Recalculate derived stats
    stats.winRate = stats.totalBets > 0 ? (stats.totalWon / stats.totalWagered) * 100 : 0;
    stats.riskScore = this.calculatePlayerRiskScore(stats);

    this.playerStats.set(playerId, stats);

    // Cache recent bets for risk analysis
    const recentBets = this.cache.get(`recent_bets_${playerId}`) as any[] || [];
    if (eventType === 'bet_placed') {
      recentBets.unshift({ amount: data.amount, timestamp: Date.now(), roundId: data.roundId });
      recentBets.splice(20); // Keep last 20 bets
      this.cache.set(`recent_bets_${playerId}`, recentBets, 3600); // 1 hour TTL
    }
  }

  private calculatePlayerRiskScore(stats: PlayerStats): number {
    let riskScore = 0;

    // High frequency betting
    if (stats.totalBets > 100) riskScore += 20;
    if (stats.totalBets > 500) riskScore += 30;

    // High volume
    if (stats.totalWagered > 1000) riskScore += 25;

    // Unusual win rate (too high or too low)
    if (stats.winRate > 90 || stats.winRate < 10) riskScore += 40;

    // Recent activity spike
    const daysSinceLastActivity = (Date.now() - stats.lastActivity) / (24 * 60 * 60 * 1000);
    if (daysSinceLastActivity < 1 && stats.totalBets > 50) riskScore += 15;

    return Math.min(riskScore, 100);
  }

  private cleanupOldRounds(): void {
    const cutoff = Date.now() - (24 * 60 * 60 * 1000); // 24 hours
    
    this.gameHistory = this.gameHistory.filter(round => 
      (round.endTime || round.startTime || 0) > cutoff
    );

    this.logger.info(`🧹 Game history cleanup: ${this.gameHistory.length} rounds retained`);
  }

  /**
   * Shutdown game engine
   */
  async shutdown(): Promise<void> {
    // Save all active rounds to Shadow Drive
    if (this.shadowStorage) {
      for (const [roundId, round] of this.activeRounds.entries()) {
        await this.shadowStorage.storeGameState(`shutdown_${roundId}`, round);
      }
    }

    this.logger.info('🛑 Game Engine shutdown');
  }
}

export default GameEngine;