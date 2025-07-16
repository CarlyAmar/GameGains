import { Connection, PublicKey } from '@solana/web3.js';
import { SecureCrashController } from '../secure/CrashGameController';
import { SignatureVerificationService } from '../secure/SignatureVerificationService';
import { CrashRoundManager } from '../secure/CrashRoundManager';
import { ProvablyFairEngine } from '../secure/ProvablyFairEngine';

interface APIResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp: number;
  requestId: string;
}

interface PlaceBetRequest {
  roundId: string;
  playerWallet: string;
  betAmount: number;
  autoCashOut: number | null;
  signature: string;
  message: string;
}

interface CashOutRequest {
  roundId: string;
  betId: string;
  playerWallet: string;
  signature: string;
  message: string;
}

interface GetRoundStateRequest {
  roundId: string;
  playerWallet?: string;
}

interface VerifyFairnessRequest {
  roundId: string;
  serverSeed?: string;
  clientSeed?: string;
  vrfRandomness?: string;
}

interface RateLimitInfo {
  requests: number[];
  lastRequest: number;
  violations: number;
}

export class CrashGameAPI {
  private crashController: SecureCrashController;
  private signatureVerifier: SignatureVerificationService;
  private roundManager: CrashRoundManager;
  private fairnessEngine: ProvablyFairEngine;
  private connection: Connection;
  private rateLimits: Map<string, RateLimitInfo> = new Map();
  
  private readonly RATE_LIMIT_WINDOW = 60000; // 1 minute
  private readonly MAX_REQUESTS_PER_MINUTE = 50;
  private readonly MAX_BETS_PER_MINUTE = 10;
  private readonly MAX_CASHOUTS_PER_MINUTE = 20;
  private readonly MIN_BET_AMOUNT = 0.001;
  private readonly MAX_BET_AMOUNT = 1000;
  private readonly MIN_AUTO_CASHOUT = 1.01;
  private readonly MAX_AUTO_CASHOUT = 10000;

  constructor(connection: Connection) {
    this.connection = connection;
    this.signatureVerifier = new SignatureVerificationService();
    this.fairnessEngine = new ProvablyFairEngine(new (require('../secure/ChainlinkVRFService').ChainlinkVRFService)());
    
    // Initialize services - in production these would be injected
    console.log('🚀 Crash Game API initialized');
  }

  /**
   * Place a bet in the current round
   */
  async placeBet(request: PlaceBetRequest): Promise<APIResponse> {
    const requestId = this.generateRequestId();
    const startTime = Date.now();
    
    try {
      console.log(`💰 API: Place bet request from ${request.playerWallet}`);

      // 1. Rate limiting
      if (!this.checkRateLimit(request.playerWallet, 'place_bet')) {
        return {
          success: false,
          error: 'Rate limit exceeded for bet placement',
          timestamp: startTime,
          requestId
        };
      }

      // 2. Input validation
      const validationError = this.validatePlaceBetRequest(request);
      if (validationError) {
        return {
          success: false,
          error: validationError,
          timestamp: startTime,
          requestId
        };
      }

      // 3. Verify signature
      const signatureResult = await this.signatureVerifier.verifyFormattedMessage(
        request.playerWallet,
        request.message,
        request.signature
      );

      if (!signatureResult.isValid) {
        console.log(`❌ Invalid signature for bet: ${signatureResult.errorMessage}`);
        return {
          success: false,
          error: `Signature verification failed: ${signatureResult.errorMessage}`,
          timestamp: startTime,
          requestId
        };
      }

      // 4. Verify player balance
      await this.verifyPlayerBalance(request.playerWallet, request.betAmount);

      // 5. Place bet via controller
      const betResult = await this.crashController.placeBet(
        request.roundId,
        request.playerWallet,
        request.betAmount,
        request.autoCashOut,
        request.signature
      );

      // 6. Record API call
      this.recordAPICall(request.playerWallet, 'place_bet', {
        roundId: request.roundId,
        betAmount: request.betAmount,
        autoCashOut: request.autoCashOut,
        success: betResult.success
      });

      console.log(`✅ API: Bet placed successfully in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: {
          betId: betResult.betId,
          roundId: request.roundId,
          betAmount: request.betAmount,
          autoCashOut: request.autoCashOut,
          timestamp: Date.now()
        },
        timestamp: startTime,
        requestId
      };

    } catch (error) {
      console.error('API: Place bet error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime,
        requestId
      };
    }
  }

  /**
   * Cash out from an active bet
   */
  async cashOut(request: CashOutRequest): Promise<APIResponse> {
    const requestId = this.generateRequestId();
    const startTime = Date.now();
    
    try {
      console.log(`💸 API: Cash out request for bet ${request.betId}`);

      // 1. Rate limiting
      if (!this.checkRateLimit(request.playerWallet, 'cash_out')) {
        return {
          success: false,
          error: 'Rate limit exceeded for cash out',
          timestamp: startTime,
          requestId
        };
      }

      // 2. Input validation
      const validationError = this.validateCashOutRequest(request);
      if (validationError) {
        return {
          success: false,
          error: validationError,
          timestamp: startTime,
          requestId
        };
      }

      // 3. Verify signature
      const signatureResult = await this.signatureVerifier.verifyFormattedMessage(
        request.playerWallet,
        request.message,
        request.signature
      );

      if (!signatureResult.isValid) {
        console.log(`❌ Invalid signature for cashout: ${signatureResult.errorMessage}`);
        return {
          success: false,
          error: `Signature verification failed: ${signatureResult.errorMessage}`,
          timestamp: startTime,
          requestId
        };
      }

      // 4. Execute cash out
      const cashOutResult = await this.crashController.cashOut(
        request.roundId,
        request.betId,
        request.playerWallet,
        request.signature
      );

      // 5. Record API call
      this.recordAPICall(request.playerWallet, 'cash_out', {
        roundId: request.roundId,
        betId: request.betId,
        multiplier: cashOutResult.multiplier,
        profit: cashOutResult.profit
      });

      console.log(`✅ API: Cash out successful in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: cashOutResult,
        timestamp: startTime,
        requestId
      };

    } catch (error) {
      console.error('API: Cash out error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime,
        requestId
      };
    }
  }

  /**
   * Get current round state
   */
  async getCurrentRound(): Promise<APIResponse> {
    const requestId = this.generateRequestId();
    const startTime = Date.now();
    
    try {
      console.log('📊 API: Get current round request');

      const currentRound = this.crashController.getCurrentRound();
      
      if (!currentRound) {
        return {
          success: false,
          error: 'No active round found',
          timestamp: startTime,
          requestId
        };
      }

      // Return safe round data (no sensitive information)
      const safeRoundData = {
        roundId: currentRound.roundId,
        status: currentRound.status,
        currentMultiplier: currentRound.currentMultiplier,
        startTime: currentRound.startTime,
        bettingEndTime: currentRound.bettingEndTime,
        totalBetAmount: currentRound.totalBetAmount,
        activeBetsCount: currentRound.activeBetsCount,
        serverSeedHash: currentRound.serverSeedHash, // Commitment hash only
        createdAt: currentRound.createdAt
      };

      console.log(`✅ API: Current round retrieved in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: safeRoundData,
        timestamp: startTime,
        requestId
      };

    } catch (error) {
      console.error('API: Get current round error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime,
        requestId
      };
    }
  }

  /**
   * Get round history
   */
  async getRoundHistory(limit: number = 50, playerWallet?: string): Promise<APIResponse> {
    const requestId = this.generateRequestId();
    const startTime = Date.now();
    
    try {
      console.log(`📚 API: Get round history (limit: ${limit})`);

      // Validate limit
      if (limit < 1 || limit > 100) {
        return {
          success: false,
          error: 'Limit must be between 1 and 100',
          timestamp: startTime,
          requestId
        };
      }

      const history = this.crashController.getRoundHistory(limit);

      // Filter for specific player if requested
      let filteredHistory = history;
      if (playerWallet) {
        // In a real implementation, this would filter based on player participation
        filteredHistory = history; // Placeholder
      }

      console.log(`✅ API: Round history retrieved in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: {
          rounds: filteredHistory,
          totalCount: filteredHistory.length,
          playerWallet
        },
        timestamp: startTime,
        requestId
      };

    } catch (error) {
      console.error('API: Get round history error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime,
        requestId
      };
    }
  }

  /**
   * Get game statistics
   */
  async getGameStatistics(): Promise<APIResponse> {
    const requestId = this.generateRequestId();
    const startTime = Date.now();
    
    try {
      console.log('📈 API: Get game statistics request');

      const stats = this.crashController.getStatistics();
      const fairnessStats = this.fairnessEngine.getFairnessStatistics();

      const combinedStats = {
        ...stats,
        fairness: fairnessStats,
        serverHealth: {
          uptime: process.uptime(),
          memoryUsage: process.memoryUsage(),
          activeConnections: 0 // Would get from WebSocket server
        }
      };

      console.log(`✅ API: Statistics retrieved in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: combinedStats,
        timestamp: startTime,
        requestId
      };

    } catch (error) {
      console.error('API: Get statistics error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime,
        requestId
      };
    }
  }

  /**
   * Verify round fairness
   */
  async verifyRoundFairness(request: VerifyFairnessRequest): Promise<APIResponse> {
    const requestId = this.generateRequestId();
    const startTime = Date.now();
    
    try {
      console.log(`🔍 API: Verify fairness for round ${request.roundId}`);

      const verification = this.crashController.verifyRoundFairness(request.roundId);

      console.log(`✅ API: Fairness verification completed in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: {
          roundId: request.roundId,
          ...verification,
          verificationTimestamp: Date.now()
        },
        timestamp: startTime,
        requestId
      };

    } catch (error) {
      console.error('API: Verify fairness error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime,
        requestId
      };
    }
  }

  /**
   * Get player betting history
   */
  async getPlayerHistory(playerWallet: string, limit: number = 50): Promise<APIResponse> {
    const requestId = this.generateRequestId();
    const startTime = Date.now();
    
    try {
      console.log(`👤 API: Get player history for ${playerWallet}`);

      // Validate player wallet
      if (!this.isValidSolanaAddress(playerWallet)) {
        return {
          success: false,
          error: 'Invalid player wallet address',
          timestamp: startTime,
          requestId
        };
      }

      // Validate limit
      if (limit < 1 || limit > 100) {
        return {
          success: false,
          error: 'Limit must be between 1 and 100',
          timestamp: startTime,
          requestId
        };
      }

      // In a real implementation, this would query the database for player-specific history
      const playerHistory = []; // Placeholder

      const summary = {
        totalGames: playerHistory.length,
        totalVolume: 0,
        totalWinnings: 0,
        averageMultiplier: 0,
        winRate: 0
      };

      console.log(`✅ API: Player history retrieved in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: {
          playerWallet,
          history: playerHistory,
          summary,
          limit
        },
        timestamp: startTime,
        requestId
      };

    } catch (error) {
      console.error('API: Get player history error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime,
        requestId
      };
    }
  }

  /**
   * Get API health status
   */
  async getHealthStatus(): Promise<APIResponse> {
    const requestId = this.generateRequestId();
    const startTime = Date.now();
    
    try {
      const health = {
        status: 'healthy',
        timestamp: Date.now(),
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage(),
        services: {
          crashController: !!this.crashController,
          signatureVerifier: !!this.signatureVerifier,
          roundManager: !!this.roundManager,
          fairnessEngine: !!this.fairnessEngine,
          database: true, // Would check actual database connection
          blockchain: true // Would check blockchain connection
        },
        rateLimits: {
          activeClients: this.rateLimits.size,
          requestsPerMinute: this.MAX_REQUESTS_PER_MINUTE,
          betsPerMinute: this.MAX_BETS_PER_MINUTE
        }
      };

      return {
        success: true,
        data: health,
        timestamp: startTime,
        requestId
      };

    } catch (error) {
      console.error('API: Health check error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime,
        requestId
      };
    }
  }

  // PRIVATE VALIDATION METHODS

  private validatePlaceBetRequest(request: PlaceBetRequest): string | null {
    if (!request.roundId || request.roundId.length === 0) {
      return 'Round ID is required';
    }

    if (!request.playerWallet || !this.isValidSolanaAddress(request.playerWallet)) {
      return 'Invalid player wallet address';
    }

    if (!request.betAmount || request.betAmount < this.MIN_BET_AMOUNT || request.betAmount > this.MAX_BET_AMOUNT) {
      return `Bet amount must be between ${this.MIN_BET_AMOUNT} and ${this.MAX_BET_AMOUNT} SOL`;
    }

    if (request.autoCashOut !== null) {
      if (request.autoCashOut < this.MIN_AUTO_CASHOUT || request.autoCashOut > this.MAX_AUTO_CASHOUT) {
        return `Auto cash out must be between ${this.MIN_AUTO_CASHOUT}x and ${this.MAX_AUTO_CASHOUT}x`;
      }
    }

    if (!request.signature || !request.message) {
      return 'Signature and message are required';
    }

    try {
      JSON.parse(request.message);
    } catch {
      return 'Invalid message format';
    }

    return null;
  }

  private validateCashOutRequest(request: CashOutRequest): string | null {
    if (!request.roundId || request.roundId.length === 0) {
      return 'Round ID is required';
    }

    if (!request.betId || request.betId.length === 0) {
      return 'Bet ID is required';
    }

    if (!request.playerWallet || !this.isValidSolanaAddress(request.playerWallet)) {
      return 'Invalid player wallet address';
    }

    if (!request.signature || !request.message) {
      return 'Signature and message are required';
    }

    try {
      JSON.parse(request.message);
    } catch {
      return 'Invalid message format';
    }

    return null;
  }

  private isValidSolanaAddress(address: string): boolean {
    try {
      const publicKey = new PublicKey(address);
      return PublicKey.isOnCurve(publicKey.toBytes());
    } catch {
      return false;
    }
  }

  private async verifyPlayerBalance(playerWallet: string, betAmount: number): Promise<void> {
    try {
      const publicKey = new PublicKey(playerWallet);
      const balance = await this.connection.getBalance(publicKey);
      const requiredLamports = betAmount * 1e9; // Convert SOL to lamports

      if (balance < requiredLamports) {
        throw new Error('Insufficient balance for bet amount');
      }
    } catch (error) {
      throw new Error(`Balance verification failed: ${error}`);
    }
  }

  private checkRateLimit(playerWallet: string, endpoint: string): boolean {
    const key = `${playerWallet}:${endpoint}`;
    const now = Date.now();
    
    const rateLimitInfo = this.rateLimits.get(key) || {
      requests: [],
      lastRequest: 0,
      violations: 0
    };

    // Remove requests older than the rate limit window
    rateLimitInfo.requests = rateLimitInfo.requests.filter(
      timestamp => now - timestamp < this.RATE_LIMIT_WINDOW
    );

    // Determine rate limit based on endpoint
    let maxRequests: number;
    switch (endpoint) {
      case 'place_bet':
        maxRequests = this.MAX_BETS_PER_MINUTE;
        break;
      case 'cash_out':
        maxRequests = this.MAX_CASHOUTS_PER_MINUTE;
        break;
      default:
        maxRequests = this.MAX_REQUESTS_PER_MINUTE;
    }

    // Check if rate limit exceeded
    if (rateLimitInfo.requests.length >= maxRequests) {
      rateLimitInfo.violations++;
      this.rateLimits.set(key, rateLimitInfo);
      console.log(`⚠️ Rate limit exceeded for ${playerWallet} on ${endpoint}`);
      return false;
    }

    // Add current request
    rateLimitInfo.requests.push(now);
    rateLimitInfo.lastRequest = now;
    this.rateLimits.set(key, rateLimitInfo);

    return true;
  }

  private recordAPICall(playerWallet: string, endpoint: string, data: any): void {
    // In production, this would record to analytics/monitoring system
    console.log(`📋 API Call: ${endpoint} for ${playerWallet}`, {
      endpoint,
      playerWallet,
      data,
      timestamp: Date.now()
    });
  }

  private generateRequestId(): string {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Cleanup expired rate limit data
   */
  cleanup(): void {
    const now = Date.now();
    const expiredKeys: string[] = [];

    for (const [key, rateLimitInfo] of this.rateLimits.entries()) {
      if (now - rateLimitInfo.lastRequest > this.RATE_LIMIT_WINDOW * 2) {
        expiredKeys.push(key);
      }
    }

    expiredKeys.forEach(key => this.rateLimits.delete(key));

    if (expiredKeys.length > 0) {
      console.log(`🧹 API: Cleaned ${expiredKeys.length} expired rate limit entries`);
    }
  }

  /**
   * Get API statistics
   */
  getAPIStatistics(): {
    totalRequests: number;
    requestsByEndpoint: { [endpoint: string]: number };
    rateLimitViolations: number;
    activeRateLimits: number;
    averageResponseTime: number;
  } {
    let totalViolations = 0;
    const endpointCounts: { [endpoint: string]: number } = {};

    for (const [key, rateLimitInfo] of this.rateLimits.entries()) {
      totalViolations += rateLimitInfo.violations;
      
      const endpoint = key.split(':')[1];
      endpointCounts[endpoint] = (endpointCounts[endpoint] || 0) + rateLimitInfo.requests.length;
    }

    return {
      totalRequests: Object.values(endpointCounts).reduce((sum, count) => sum + count, 0),
      requestsByEndpoint: endpointCounts,
      rateLimitViolations: totalViolations,
      activeRateLimits: this.rateLimits.size,
      averageResponseTime: 0 // Would be calculated from actual metrics
    };
  }

  /**
   * Shutdown API service
   */
  shutdown(): void {
    this.rateLimits.clear();
    console.log('🛑 Crash Game API shutdown');
  }
}

// Express.js route handlers
export class CrashGameRoutes {
  private api: CrashGameAPI;

  constructor(connection: Connection) {
    this.api = new CrashGameAPI(connection);
  }

  /**
   * POST /api/crash/bet
   */
  async handlePlaceBet(req: any, res: any): Promise<void> {
    try {
      const result = await this.api.placeBet(req.body);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now(),
        requestId: 'error'
      });
    }
  }

  /**
   * POST /api/crash/cashout
   */
  async handleCashOut(req: any, res: any): Promise<void> {
    try {
      const result = await this.api.cashOut(req.body);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now(),
        requestId: 'error'
      });
    }
  }

  /**
   * GET /api/crash/current
   */
  async handleGetCurrentRound(req: any, res: any): Promise<void> {
    try {
      const result = await this.api.getCurrentRound();
      res.status(result.success ? 200 : 404).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now(),
        requestId: 'error'
      });
    }
  }

  /**
   * GET /api/crash/history
   */
  async handleGetHistory(req: any, res: any): Promise<void> {
    try {
      const { limit, player } = req.query;
      const result = await this.api.getRoundHistory(
        parseInt(limit) || 50,
        player
      );
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now(),
        requestId: 'error'
      });
    }
  }

  /**
   * GET /api/crash/stats
   */
  async handleGetStatistics(req: any, res: any): Promise<void> {
    try {
      const result = await this.api.getGameStatistics();
      res.status(result.success ? 200 : 500).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now(),
        requestId: 'error'
      });
    }
  }

  /**
   * POST /api/crash/verify
   */
  async handleVerifyFairness(req: any, res: any): Promise<void> {
    try {
      const result = await this.api.verifyRoundFairness(req.body);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now(),
        requestId: 'error'
      });
    }
  }

  /**
   * GET /api/crash/player/:wallet
   */
  async handleGetPlayerHistory(req: any, res: any): Promise<void> {
    try {
      const { wallet } = req.params;
      const { limit } = req.query;
      const result = await this.api.getPlayerHistory(
        wallet,
        parseInt(limit) || 50
      );
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now(),
        requestId: 'error'
      });
    }
  }

  /**
   * GET /api/crash/health
   */
  async handleHealthCheck(req: any, res: any): Promise<void> {
    try {
      const result = await this.api.getHealthStatus();
      res.status(200).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Health check failed',
        timestamp: Date.now(),
        requestId: 'error'
      });
    }
  }
}

export default CrashGameAPI;