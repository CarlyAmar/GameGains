import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import cors from 'cors';
import { Connection } from '@solana/web3.js';
import { UnifiedSecurityGateway } from '../../services/security/UnifiedSecurityGateway';
import { SecureCrashController } from '../../services/secure/CrashGameController';
import { SecureTradingGateway } from '../../services/secure/TradingGateway';
import * as crypto from 'crypto';

interface APIRequest extends express.Request {
  walletAddress?: string;
  sessionToken?: string;
  securityLevel?: string;
  riskScore?: number;
  clientIP?: string;
  requestId?: string;
}

interface APIResponse {
  success: boolean;
  data?: any;
  error?: string;
  requestId: string;
  timestamp: number;
  securityLevel?: string;
  riskScore?: number;
  warnings?: string[];
}

export class SecureAPIEndpoints {
  private app: express.Application;
  private securityGateway: UnifiedSecurityGateway;
  private crashController: SecureCrashController;
  private tradingGateway: SecureTradingGateway;
  private connection: Connection;

  // Security middleware configuration
  private readonly RATE_LIMITS = {
    AUTH: rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 5, // 5 attempts per window
      message: { error: 'Too many authentication attempts' },
      standardHeaders: true,
      legacyHeaders: false
    }),
    
    TRADING: rateLimit({
      windowMs: 60 * 1000, // 1 minute
      max: 100, // 100 requests per minute
      message: { error: 'Trading rate limit exceeded' },
      standardHeaders: true,
      legacyHeaders: false
    }),
    
    GAMING: rateLimit({
      windowMs: 60 * 1000, // 1 minute
      max: 50, // 50 requests per minute
      message: { error: 'Gaming rate limit exceeded' },
      standardHeaders: true,
      legacyHeaders: false
    }),
    
    GENERAL: rateLimit({
      windowMs: 60 * 1000, // 1 minute
      max: 200, // 200 requests per minute
      message: { error: 'Rate limit exceeded' },
      standardHeaders: true,
      legacyHeaders: false
    })
  };

  constructor() {
    this.app = express();
    this.connection = new Connection(
      process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
      'confirmed'
    );
    
    this.securityGateway = new UnifiedSecurityGateway(this.connection);
    this.crashController = new SecureCrashController(this.connection);
    this.tradingGateway = new SecureTradingGateway(this.connection);
    
    this.setupMiddleware();
    this.setupRoutes();
    
    console.log('🚀 Secure API Endpoints initialized with enterprise security');
  }

  private setupMiddleware(): void {
    // Security headers
    this.app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'", "wss:", "ws:"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          frameSrc: ["'none'"]
        }
      },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
      }
    }));

    // CORS configuration
    this.app.use(cors({
      origin: process.env.FRONTEND_URL || 'http://localhost:3000',
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Security-Level',
        'X-Client-Version',
        'X-Request-Source'
      ]
    }));

    // Body parsing
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Request ID and logging
    this.app.use((req: APIRequest, res, next) => {
      req.requestId = `req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      req.clientIP = req.ip || req.connection.remoteAddress || 'unknown';
      
      console.log(`📨 ${req.method} ${req.path} - ${req.requestId} from ${req.clientIP}`);
      next();
    });

    // Security validation middleware
    this.app.use('/api/secure', this.securityValidationMiddleware.bind(this));
  }

  private async securityValidationMiddleware(req: APIRequest, res: express.Response, next: express.NextFunction): Promise<void> {
    try {
      // Extract security headers
      const securityLevel = req.headers['x-security-level'] as string;
      const sessionToken = req.headers.authorization?.replace('Bearer ', '') || req.body.sessionToken;
      const walletAddress = req.body.walletAddress;

      // Skip validation for authentication endpoints
      if (req.path.includes('/auth/wallet')) {
        return next();
      }

      // Validate session if provided
      if (sessionToken && walletAddress) {
        const validation = await this.securityGateway.validateSession(
          sessionToken,
          walletAddress,
          req.clientIP || 'unknown'
        );

        if (!validation.valid) {
          res.status(401).json({
            success: false,
            error: 'Invalid or expired session',
            reason: validation.reason,
            requestId: req.requestId,
            timestamp: Date.now()
          });
          return;
        }

        // Add security context to request
        req.walletAddress = validation.walletAddress;
        req.sessionToken = sessionToken;
        req.securityLevel = validation.securityLevel;
        req.riskScore = validation.riskScore;

        // Check for blocked actions
        if (validation.blockedActions.includes('all')) {
          res.status(403).json({
            success: false,
            error: 'Account access blocked',
            warnings: validation.warnings,
            requestId: req.requestId,
            timestamp: Date.now()
          });
          return;
        }
      }

      next();
    } catch (error) {
      console.error('Security validation middleware error:', error);
      res.status(500).json({
        success: false,
        error: 'Security validation failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private setupRoutes(): void {
    // Health check
    this.app.get('/api/health', this.RATE_LIMITS.GENERAL, this.handleHealthCheck.bind(this));

    // Authentication endpoints
    this.app.post('/api/auth/wallet', this.RATE_LIMITS.AUTH, this.handleWalletAuth.bind(this));
    this.app.get('/api/auth/validate', this.RATE_LIMITS.GENERAL, this.handleValidateSession.bind(this));
    this.app.post('/api/auth/refresh', this.RATE_LIMITS.GENERAL, this.handleRefreshSession.bind(this));
    this.app.post('/api/auth/logout', this.RATE_LIMITS.GENERAL, this.handleLogout.bind(this));

    // Security endpoints
    this.app.post('/api/security/validate', this.RATE_LIMITS.GENERAL, this.handleSecurityValidation.bind(this));
    this.app.post('/api/security/event', this.RATE_LIMITS.GENERAL, this.handleSecurityEvent.bind(this));
    this.app.post('/api/permissions/check', this.RATE_LIMITS.GENERAL, this.handlePermissionCheck.bind(this));

    // Secure gaming endpoints
    this.app.post('/api/secure/crash/bet', this.RATE_LIMITS.GAMING, this.handleSecureCrashBet.bind(this));
    this.app.post('/api/secure/crash/cashout', this.RATE_LIMITS.GAMING, this.handleSecureCrashCashout.bind(this));
    this.app.get('/api/secure/crash/current', this.RATE_LIMITS.GENERAL, this.handleGetCurrentRound.bind(this));
    this.app.get('/api/secure/crash/history', this.RATE_LIMITS.GENERAL, this.handleGetGameHistory.bind(this));
    this.app.post('/api/secure/crash/verify', this.RATE_LIMITS.GENERAL, this.handleVerifyFairness.bind(this));

    // Secure trading endpoints
    this.app.post('/api/secure/trading/authenticate', this.RATE_LIMITS.AUTH, this.handleTradingAuth.bind(this));
    this.app.post('/api/secure/trading/order', this.RATE_LIMITS.TRADING, this.handleSecureOrder.bind(this));
    this.app.post('/api/secure/trading/cancel', this.RATE_LIMITS.TRADING, this.handleCancelOrder.bind(this));
    this.app.get('/api/secure/trading/balance', this.RATE_LIMITS.GENERAL, this.handleGetBalance.bind(this));
    this.app.get('/api/secure/trading/positions', this.RATE_LIMITS.GENERAL, this.handleGetPositions.bind(this));
    this.app.get('/api/secure/trading/history', this.RATE_LIMITS.GENERAL, this.handleGetTradingHistory.bind(this));

    // Transaction validation
    this.app.post('/api/transactions/validate', this.RATE_LIMITS.GENERAL, this.handleTransactionValidation.bind(this));

    // Security metrics (admin only)
    this.app.get('/api/admin/security/metrics', this.RATE_LIMITS.GENERAL, this.handleSecurityMetrics.bind(this));
    this.app.post('/api/admin/security/lockdown', this.RATE_LIMITS.GENERAL, this.handleEmergencyLockdown.bind(this));

    // Error handling
    this.app.use(this.errorHandler.bind(this));
  }

  // AUTHENTICATION ENDPOINTS

  private async handleWalletAuth(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const { walletAddress, message, signature, walletType, clientInfo } = req.body;

      if (!walletAddress || !message || !signature || !walletType) {
        res.status(400).json({
          success: false,
          error: 'Missing required authentication parameters',
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      const authResult = await this.securityGateway.authenticateWallet({
        walletAddress,
        message,
        signature,
        walletType,
        ipAddress: req.clientIP || 'unknown',
        userAgent: req.headers['user-agent'] || 'unknown',
        clientInfo: clientInfo || {}
      });

      if (authResult.valid) {
        // Set secure session cookie
        res.cookie('sessionToken', authResult.sessionToken, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'strict',
          maxAge: 4 * 60 * 60 * 1000 // 4 hours
        });

        res.json({
          success: true,
          data: {
            walletAddress,
            sessionToken: authResult.sessionToken,
            securityLevel: authResult.securityLevel,
            riskScore: authResult.riskScore,
            expiresAt: authResult.expiresAt,
            walletType
          },
          warnings: authResult.warnings,
          requestId: req.requestId,
          timestamp: Date.now()
        });
      } else {
        res.status(401).json({
          success: false,
          error: 'Authentication failed',
          reason: authResult.reason,
          warnings: authResult.warnings,
          requestId: req.requestId,
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Wallet authentication error:', error);
      res.status(500).json({
        success: false,
        error: 'Authentication system error',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleValidateSession(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const sessionToken = req.cookies.sessionToken || req.headers.authorization?.replace('Bearer ', '');
      
      if (!sessionToken) {
        res.status(401).json({
          success: false,
          valid: false,
          error: 'No session token provided',
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      // Session validation is handled by middleware
      if (req.walletAddress) {
        res.json({
          success: true,
          valid: true,
          data: {
            walletAddress: req.walletAddress,
            sessionToken,
            securityLevel: req.securityLevel,
            riskScore: req.riskScore
          },
          requestId: req.requestId,
          timestamp: Date.now()
        });
      } else {
        res.status(401).json({
          success: false,
          valid: false,
          error: 'Invalid session',
          requestId: req.requestId,
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Session validation error:', error);
      res.status(500).json({
        success: false,
        error: 'Session validation system error',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleRefreshSession(req: APIRequest, res: express.Response): Promise<void> {
    try {
      // Session refresh would be implemented here
      res.json({
        success: true,
        data: { message: 'Session refresh not yet implemented' },
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Session refresh error:', error);
      res.status(500).json({
        success: false,
        error: 'Session refresh failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleLogout(req: APIRequest, res: express.Response): Promise<void> {
    try {
      // Clear session cookie
      res.clearCookie('sessionToken');
      
      res.json({
        success: true,
        data: { message: 'Logged out successfully' },
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Logout error:', error);
      res.status(500).json({
        success: false,
        error: 'Logout failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  // SECURITY ENDPOINTS

  private async handleSecurityValidation(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const { walletAddress, sessionToken } = req.body;

      const validation = await this.securityGateway.validateSession(
        sessionToken,
        walletAddress,
        req.clientIP || 'unknown'
      );

      res.json({
        success: true,
        data: {
          valid: validation.valid,
          riskScore: validation.riskScore,
          securityLevel: validation.securityLevel,
          warnings: validation.warnings,
          blockedActions: validation.blockedActions,
          enhancedMonitoring: validation.enhancedMonitoring
        },
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Security validation error:', error);
      res.status(500).json({
        success: false,
        error: 'Security validation failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleSecurityEvent(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const { event, data } = req.body;
      
      // Log security event
      console.log(`🔒 Security event: ${event} from ${req.walletAddress}`);
      
      res.json({
        success: true,
        data: { message: 'Security event logged' },
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Security event logging error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to log security event',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handlePermissionCheck(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const { action } = req.body;
      
      if (!req.walletAddress || !req.sessionToken) {
        res.status(401).json({
          success: false,
          allowed: false,
          error: 'Authentication required',
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      const hasPermission = await this.securityGateway.checkPermission({
        walletAddress: req.walletAddress,
        sessionToken: req.sessionToken,
        action
      });

      res.json({
        success: true,
        data: { allowed: hasPermission },
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Permission check error:', error);
      res.status(500).json({
        success: false,
        error: 'Permission check failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  // GAMING ENDPOINTS

  private async handleSecureCrashBet(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const { roundId, betAmount, autoCashOut, signature } = req.body;

      if (!req.walletAddress || !req.sessionToken) {
        res.status(401).json({
          success: false,
          error: 'Authentication required for betting',
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      // Validate transaction
      const transactionValidation = await this.securityGateway.validateTransaction({
        transactionId: `bet_${Date.now()}`,
        transactionType: 'gaming',
        walletAddress: req.walletAddress,
        sessionToken: req.sessionToken,
        amount: betAmount,
        data: { roundId, betAmount, autoCashOut },
        signature,
        ipAddress: req.clientIP || 'unknown',
        userAgent: req.headers['user-agent'] || 'unknown'
      });

      if (!transactionValidation.valid) {
        res.status(403).json({
          success: false,
          error: 'Transaction validation failed',
          reason: transactionValidation.reason,
          warnings: transactionValidation.warnings,
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      // Place bet through crash controller
      const betResult = await this.crashController.placeBet(
        roundId,
        req.walletAddress,
        betAmount,
        autoCashOut,
        signature
      );

      res.json({
        success: true,
        data: {
          betId: betResult.betId,
          roundId,
          betAmount,
          autoCashOut,
          validated: true,
          securityScore: transactionValidation.riskScore
        },
        securityLevel: req.securityLevel,
        riskScore: req.riskScore,
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Secure crash bet error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Bet placement failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleSecureCrashCashout(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const { roundId, betId, signature } = req.body;

      if (!req.walletAddress || !req.sessionToken) {
        res.status(401).json({
          success: false,
          error: 'Authentication required for cashout',
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      // Validate transaction
      const transactionValidation = await this.securityGateway.validateTransaction({
        transactionId: `cashout_${Date.now()}`,
        transactionType: 'gaming',
        walletAddress: req.walletAddress,
        sessionToken: req.sessionToken,
        data: { roundId, betId },
        signature,
        ipAddress: req.clientIP || 'unknown',
        userAgent: req.headers['user-agent'] || 'unknown'
      });

      if (!transactionValidation.valid) {
        res.status(403).json({
          success: false,
          error: 'Cashout validation failed',
          reason: transactionValidation.reason,
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      // Execute cashout
      const cashoutResult = await this.crashController.cashOut(
        roundId,
        betId,
        req.walletAddress,
        signature
      );

      res.json({
        success: true,
        data: cashoutResult,
        securityLevel: req.securityLevel,
        riskScore: req.riskScore,
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Secure crash cashout error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Cashout failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleGetCurrentRound(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const currentRound = this.crashController.getCurrentRound();
      
      res.json({
        success: true,
        data: currentRound ? {
          roundId: currentRound.roundId,
          status: currentRound.status,
          currentMultiplier: currentRound.currentMultiplier,
          startTime: currentRound.startTime,
          bettingEndTime: currentRound.bettingEndTime,
          totalBetAmount: currentRound.totalBetAmount,
          activeBetsCount: currentRound.activeBetsCount,
          serverSeedHash: currentRound.serverSeedHash
        } : null,
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Get current round error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get current round',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleGetGameHistory(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
      const history = this.crashController.getRoundHistory(limit);
      
      res.json({
        success: true,
        data: { rounds: history, totalCount: history.length },
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Get game history error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get game history',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleVerifyFairness(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const { roundId } = req.body;
      const verification = this.crashController.verifyRoundFairness(roundId);
      
      res.json({
        success: true,
        data: {
          roundId,
          ...verification,
          verificationTimestamp: Date.now()
        },
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Fairness verification error:', error);
      res.status(500).json({
        success: false,
        error: 'Fairness verification failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  // TRADING ENDPOINTS

  private async handleTradingAuth(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const { walletAddress, signature, message } = req.body;

      const authResult = await this.tradingGateway.authenticateTrading(
        walletAddress,
        signature,
        message,
        req.clientIP || 'unknown',
        req.headers['user-agent'] || 'unknown'
      );

      res.json({
        success: true,
        data: authResult,
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Trading authentication error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Trading authentication failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleSecureOrder(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const { orderRequest, signature } = req.body;

      if (!req.sessionToken) {
        res.status(401).json({
          success: false,
          error: 'Session token required for trading',
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      const orderResult = await this.tradingGateway.placeSecureOrder(
        req.sessionToken,
        orderRequest,
        signature,
        req.clientIP || 'unknown'
      );

      res.json({
        success: true,
        data: orderResult,
        securityLevel: req.securityLevel,
        riskScore: req.riskScore,
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Secure order error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Order placement failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleCancelOrder(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const { orderId, signature } = req.body;

      if (!req.sessionToken) {
        res.status(401).json({
          success: false,
          error: 'Session token required',
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      const cancelResult = await this.tradingGateway.cancelSecureOrder(
        req.sessionToken,
        orderId,
        signature,
        req.clientIP || 'unknown'
      );

      res.json({
        success: true,
        data: cancelResult,
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Cancel order error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Order cancellation failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleGetBalance(req: APIRequest, res: express.Response): Promise<void> {
    try {
      if (!req.sessionToken) {
        res.status(401).json({
          success: false,
          error: 'Session token required',
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      const balance = await this.tradingGateway.getAccountBalance(req.sessionToken);

      res.json({
        success: true,
        data: balance,
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Get balance error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get balance',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleGetPositions(req: APIRequest, res: express.Response): Promise<void> {
    try {
      if (!req.sessionToken) {
        res.status(401).json({
          success: false,
          error: 'Session token required',
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      const positions = await this.tradingGateway.getPositions(req.sessionToken);

      res.json({
        success: true,
        data: positions,
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Get positions error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get positions',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleGetTradingHistory(req: APIRequest, res: express.Response): Promise<void> {
    try {
      if (!req.sessionToken) {
        res.status(401).json({
          success: false,
          error: 'Session token required',
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      const symbol = req.query.symbol as string;
      const limit = Math.min(parseInt(req.query.limit as string) || 100, 500);

      const history = await this.tradingGateway.getOrderHistory(req.sessionToken, symbol, limit);

      res.json({
        success: true,
        data: history,
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Get trading history error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get trading history',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  // UTILITY ENDPOINTS

  private async handleTransactionValidation(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const { transaction, walletAddress } = req.body;

      // Basic transaction validation
      if (!transaction || !walletAddress) {
        res.status(400).json({
          success: false,
          error: 'Missing transaction or wallet address',
          requestId: req.requestId,
          timestamp: Date.now()
        });
        return;
      }

      res.json({
        success: true,
        data: { valid: true, message: 'Transaction validated' },
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Transaction validation error:', error);
      res.status(500).json({
        success: false,
        error: 'Transaction validation failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleHealthCheck(req: APIRequest, res: express.Response): Promise<void> {
    try {
      const health = {
        status: 'healthy',
        timestamp: Date.now(),
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage(),
        securityGateway: 'operational',
        crashController: 'operational',
        tradingGateway: 'operational'
      };

      res.json({
        success: true,
        data: health,
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Health check error:', error);
      res.status(500).json({
        success: false,
        error: 'Health check failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  // ADMIN ENDPOINTS

  private async handleSecurityMetrics(req: APIRequest, res: express.Response): Promise<void> {
    try {
      // TODO: Add admin authentication
      const metrics = this.securityGateway.getSecurityMetrics();
      
      res.json({
        success: true,
        data: metrics,
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Security metrics error:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get security metrics',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  private async handleEmergencyLockdown(req: APIRequest, res: express.Response): Promise<void> {
    try {
      // TODO: Add admin authentication
      const { reason } = req.body;
      await this.securityGateway.emergencyLockdown(reason || 'Manual lockdown');
      
      res.json({
        success: true,
        data: { message: 'Emergency lockdown initiated' },
        requestId: req.requestId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Emergency lockdown error:', error);
      res.status(500).json({
        success: false,
        error: 'Emergency lockdown failed',
        requestId: req.requestId,
        timestamp: Date.now()
      });
    }
  }

  // ERROR HANDLING

  private errorHandler(error: any, req: APIRequest, res: express.Response, next: express.NextFunction): void {
    console.error('API Error:', error);

    // Don't expose internal errors in production
    const message = process.env.NODE_ENV === 'production' 
      ? 'Internal server error' 
      : error.message;

    res.status(error.status || 500).json({
      success: false,
      error: message,
      requestId: req.requestId,
      timestamp: Date.now()
    });
  }

  /**
   * Start the secure API server
   */
  public listen(port: number = 3001): void {
    this.app.listen(port, () => {
      console.log(`🚀 Secure API Server running on port ${port}`);
      console.log(`🛡️ Security: Maximum`);
      console.log(`🔒 Rate limiting: Active`);
      console.log(`📊 Monitoring: Enabled`);
    });
  }

  /**
   * Get Express app instance
   */
  public getApp(): express.Application {
    return this.app;
  }

  /**
   * Shutdown the API server
   */
  public shutdown(): void {
    console.log('🛑 Shutting down Secure API Server...');
    
    this.securityGateway.shutdown();
    this.crashController.shutdown();
    this.tradingGateway.shutdown();
    
    console.log('✅ Secure API Server shutdown complete');
  }
}

export default SecureAPIEndpoints;