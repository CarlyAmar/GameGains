import { Connection, PublicKey } from '@solana/web3.js';
import { SecureMinesGameController } from '../secure/MinesGameController';
import { ChainlinkVRFService } from '../secure/ChainlinkVRFService';
import { MinesSmartContract } from '../blockchain/MinesSmartContract';
import { SignatureVerificationService } from '../secure/SignatureVerificationService';
import { EncryptedGameStorage } from '../secure/EncryptedGameStorage';

interface APIResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp: number;
}

interface CreateGameRequest {
  playerWallet: string;
  betAmount: number;
  mineCount: number;
  signature: string;
  message: string;
}

interface RevealTileRequest {
  gameId: string;
  tileIndex: number;
  playerWallet: string;
  signature: string;
  message: string;
}

interface CashOutRequest {
  gameId: string;
  playerWallet: string;
  signature: string;
  message: string;
}

interface RateLimitInfo {
  requests: number[];
  lastRequest: number;
}

export class MinesGameAPI {
  private gameController: SecureMinesGameController;
  private signatureVerifier: SignatureVerificationService;
  private connection: Connection;
  private rateLimits: Map<string, RateLimitInfo> = new Map();
  
  private readonly RATE_LIMIT_WINDOW = 60000; // 1 minute
  private readonly MAX_REQUESTS_PER_MINUTE = 30;
  private readonly MAX_GAMES_PER_HOUR = 100;

  constructor() {
    // Initialize connection (in production, this would come from environment config)
    this.connection = new Connection(process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com');
    
    // Initialize services
    const chainlinkVRF = new ChainlinkVRFService();
    const smartContract = new MinesSmartContract(this.connection);
    this.signatureVerifier = new SignatureVerificationService();
    
    this.gameController = new SecureMinesGameController();
    
    console.log('🚀 Mines Game API initialized');
  }

  /**
   * Create a new secure mines game
   */
  async createGame(request: CreateGameRequest): Promise<APIResponse> {
    const startTime = Date.now();
    
    try {
      console.log(`🎮 API: Create game request from ${request.playerWallet}`);

      // 1. Rate limiting
      if (!this.checkRateLimit(request.playerWallet, 'create_game')) {
        return {
          success: false,
          error: 'Rate limit exceeded. Please wait before creating another game.',
          timestamp: startTime
        };
      }

      // 2. Input validation
      const validationError = this.validateCreateGameRequest(request);
      if (validationError) {
        return {
          success: false,
          error: validationError,
          timestamp: startTime
        };
      }

      // 3. Verify signature
      const isValidSignature = await this.signatureVerifier.verifyFormattedMessage(
        request.playerWallet,
        request.message,
        request.signature
      );

      if (!isValidSignature.isValid) {
        console.log(`❌ Invalid signature for create game: ${isValidSignature.errorMessage}`);
        return {
          success: false,
          error: `Signature verification failed: ${isValidSignature.errorMessage}`,
          timestamp: startTime
        };
      }

      // 4. Create secure game
      const gameResult = await this.gameController.createSecureGame({
        playerWallet: request.playerWallet,
        betAmount: request.betAmount,
        mineCount: request.mineCount,
        signature: request.signature
      });

      // 5. Record API call
      this.recordAPICall(request.playerWallet, 'create_game', {
        gameId: gameResult.gameId,
        betAmount: request.betAmount,
        mineCount: request.mineCount
      });

      console.log(`✅ API: Game created successfully in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: {
          gameId: gameResult.gameId,
          vrfRequestId: gameResult.vrfRequestId || 'pending',
          status: 'awaiting_vrf'
        },
        timestamp: startTime
      };

    } catch (error) {
      console.error('API: Create game error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime
      };
    }
  }

  /**
   * Reveal a tile in an active game
   */
  async revealTile(request: RevealTileRequest): Promise<APIResponse> {
    const startTime = Date.now();
    
    try {
      console.log(`🎯 API: Reveal tile ${request.tileIndex} in game ${request.gameId}`);

      // 1. Rate limiting
      if (!this.checkRateLimit(request.playerWallet, 'reveal_tile')) {
        return {
          success: false,
          error: 'Rate limit exceeded. Please wait before revealing another tile.',
          timestamp: startTime
        };
      }

      // 2. Input validation
      const validationError = this.validateRevealTileRequest(request);
      if (validationError) {
        return {
          success: false,
          error: validationError,
          timestamp: startTime
        };
      }

      // 3. Verify signature
      const isValidSignature = await this.signatureVerifier.verifyFormattedMessage(
        request.playerWallet,
        request.message,
        request.signature
      );

      if (!isValidSignature.isValid) {
        console.log(`❌ Invalid signature for reveal tile: ${isValidSignature.errorMessage}`);
        return {
          success: false,
          error: `Signature verification failed: ${isValidSignature.errorMessage}`,
          timestamp: startTime
        };
      }

      // 4. Reveal tile
      const revealResult = await this.gameController.revealTile({
        gameId: request.gameId,
        tileIndex: request.tileIndex,
        playerWallet: request.playerWallet,
        signature: request.signature
      });

      // 5. Record API call
      this.recordAPICall(request.playerWallet, 'reveal_tile', {
        gameId: request.gameId,
        tileIndex: request.tileIndex,
        isMine: revealResult.isMine,
        gameEnded: revealResult.gameEnded
      });

      console.log(`✅ API: Tile revealed successfully in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: revealResult,
        timestamp: startTime
      };

    } catch (error) {
      console.error('API: Reveal tile error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime
      };
    }
  }

  /**
   * Cash out from an active game
   */
  async cashOut(request: CashOutRequest): Promise<APIResponse> {
    const startTime = Date.now();
    
    try {
      console.log(`💰 API: Cash out request for game ${request.gameId}`);

      // 1. Rate limiting
      if (!this.checkRateLimit(request.playerWallet, 'cash_out')) {
        return {
          success: false,
          error: 'Rate limit exceeded. Please wait before cashing out.',
          timestamp: startTime
        };
      }

      // 2. Input validation
      const validationError = this.validateCashOutRequest(request);
      if (validationError) {
        return {
          success: false,
          error: validationError,
          timestamp: startTime
        };
      }

      // 3. Verify signature
      const isValidSignature = await this.signatureVerifier.verifyFormattedMessage(
        request.playerWallet,
        request.message,
        request.signature
      );

      if (!isValidSignature.isValid) {
        console.log(`❌ Invalid signature for cash out: ${isValidSignature.errorMessage}`);
        return {
          success: false,
          error: `Signature verification failed: ${isValidSignature.errorMessage}`,
          timestamp: startTime
        };
      }

      // 4. Process cash out
      const cashOutResult = await this.gameController.cashout(
        request.gameId,
        request.playerWallet,
        request.signature
      );

      // 5. Record API call
      this.recordAPICall(request.playerWallet, 'cash_out', {
        gameId: request.gameId,
        winAmount: cashOutResult.winAmount,
        finalMultiplier: cashOutResult.finalMultiplier
      });

      console.log(`✅ API: Cash out processed successfully in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: cashOutResult,
        timestamp: startTime
      };

    } catch (error) {
      console.error('API: Cash out error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime
      };
    }
  }

  /**
   * Get current game state
   */
  async getGameState(gameId: string, playerWallet: string): Promise<APIResponse> {
    const startTime = Date.now();
    
    try {
      console.log(`📊 API: Get game state for ${gameId}`);

      // 1. Input validation
      if (!gameId || !playerWallet) {
        return {
          success: false,
          error: 'Game ID and player wallet are required',
          timestamp: startTime
        };
      }

      if (!this.isValidSolanaAddress(playerWallet)) {
        return {
          success: false,
          error: 'Invalid player wallet address',
          timestamp: startTime
        };
      }

      // 2. Get game state
      const gameState = await this.gameController.getGameState(gameId, playerWallet);

      if (!gameState) {
        return {
          success: false,
          error: 'Game not found or access denied',
          timestamp: startTime
        };
      }

      console.log(`✅ API: Game state retrieved successfully in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: gameState,
        timestamp: startTime
      };

    } catch (error) {
      console.error('API: Get game state error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime
      };
    }
  }

  /**
   * Get player game history
   */
  async getPlayerHistory(playerWallet: string, limit: number = 50): Promise<APIResponse> {
    const startTime = Date.now();
    
    try {
      console.log(`📈 API: Get player history for ${playerWallet}`);

      // 1. Input validation
      if (!this.isValidSolanaAddress(playerWallet)) {
        return {
          success: false,
          error: 'Invalid player wallet address',
          timestamp: startTime
        };
      }

      if (limit < 1 || limit > 100) {
        return {
          success: false,
          error: 'Limit must be between 1 and 100',
          timestamp: startTime
        };
      }

      // 2. Get player history (this would typically come from database)
      // For now, return empty history
      const history = [];

      console.log(`✅ API: Player history retrieved successfully in ${Date.now() - startTime}ms`);

      return {
        success: true,
        data: {
          games: history,
          totalGames: 0,
          totalVolume: 0,
          totalWinnings: 0
        },
        timestamp: startTime
      };

    } catch (error) {
      console.error('API: Get player history error:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        timestamp: startTime
      };
    }
  }

  /**
   * Get API statistics
   */
  getAPIStatistics(): {
    totalRequests: number;
    requestsByEndpoint: { [endpoint: string]: number };
    rateLimitedRequests: number;
    averageResponseTime: number;
  } {
    // This would typically come from metrics/monitoring system
    return {
      totalRequests: 0,
      requestsByEndpoint: {},
      rateLimitedRequests: 0,
      averageResponseTime: 0
    };
  }

  // PRIVATE VALIDATION METHODS

  private validateCreateGameRequest(request: CreateGameRequest): string | null {
    if (!request.playerWallet || !this.isValidSolanaAddress(request.playerWallet)) {
      return 'Invalid player wallet address';
    }

    if (!request.betAmount || request.betAmount < 0.01 || request.betAmount > 100) {
      return 'Bet amount must be between 0.01 and 100 SOL';
    }

    if (!request.mineCount || request.mineCount < 1 || request.mineCount > 24) {
      return 'Mine count must be between 1 and 24';
    }

    if (!Number.isInteger(request.mineCount)) {
      return 'Mine count must be an integer';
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

  private validateRevealTileRequest(request: RevealTileRequest): string | null {
    if (!request.gameId || request.gameId.length !== 64) {
      return 'Invalid game ID';
    }

    if (!request.playerWallet || !this.isValidSolanaAddress(request.playerWallet)) {
      return 'Invalid player wallet address';
    }

    if (request.tileIndex < 0 || request.tileIndex > 24) {
      return 'Tile index must be between 0 and 24';
    }

    if (!Number.isInteger(request.tileIndex)) {
      return 'Tile index must be an integer';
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
    if (!request.gameId || request.gameId.length !== 64) {
      return 'Invalid game ID';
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

  private checkRateLimit(walletAddress: string, endpoint: string): boolean {
    const key = `${walletAddress}:${endpoint}`;
    const now = Date.now();
    
    const rateLimitInfo = this.rateLimits.get(key) || {
      requests: [],
      lastRequest: 0
    };

    // Remove requests older than the rate limit window
    rateLimitInfo.requests = rateLimitInfo.requests.filter(
      timestamp => now - timestamp < this.RATE_LIMIT_WINDOW
    );

    // Check if rate limit exceeded
    if (rateLimitInfo.requests.length >= this.MAX_REQUESTS_PER_MINUTE) {
      console.log(`⚠️ Rate limit exceeded for ${walletAddress} on ${endpoint}`);
      return false;
    }

    // Add current request
    rateLimitInfo.requests.push(now);
    rateLimitInfo.lastRequest = now;
    this.rateLimits.set(key, rateLimitInfo);

    return true;
  }

  private recordAPICall(walletAddress: string, endpoint: string, data: any): void {
    // In production, this would record to analytics/monitoring system
    console.log(`📋 API Call recorded: ${endpoint} for ${walletAddress}`, data);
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
   * Shutdown API service
   */
  shutdown(): void {
    this.rateLimits.clear();
    console.log('🛑 Mines Game API shutdown');
  }
}

// Express.js route handlers (example implementation)
export class MinesGameRoutes {
  private api: MinesGameAPI;

  constructor() {
    this.api = new MinesGameAPI();
  }

  /**
   * POST /api/games/mines/create
   */
  async handleCreateGame(req: any, res: any): Promise<void> {
    try {
      const result = await this.api.createGame(req.body);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now()
      });
    }
  }

  /**
   * POST /api/games/mines/reveal
   */
  async handleRevealTile(req: any, res: any): Promise<void> {
    try {
      const result = await this.api.revealTile(req.body);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now()
      });
    }
  }

  /**
   * POST /api/games/mines/cashout
   */
  async handleCashOut(req: any, res: any): Promise<void> {
    try {
      const result = await this.api.cashOut(req.body);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now()
      });
    }
  }

  /**
   * GET /api/games/mines/state/:gameId
   */
  async handleGetGameState(req: any, res: any): Promise<void> {
    try {
      const { gameId } = req.params;
      const { wallet } = req.query;
      
      const result = await this.api.getGameState(gameId, wallet);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now()
      });
    }
  }

  /**
   * GET /api/games/mines/history/:wallet
   */
  async handleGetPlayerHistory(req: any, res: any): Promise<void> {
    try {
      const { wallet } = req.params;
      const { limit } = req.query;
      
      const result = await this.api.getPlayerHistory(wallet, parseInt(limit) || 50);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        error: 'Internal server error',
        timestamp: Date.now()
      });
    }
  }
}

export default MinesGameAPI;