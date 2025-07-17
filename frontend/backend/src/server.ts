import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import slowDown from 'express-slow-down';
import ExpressBrute from 'express-brute';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import winston from 'winston';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';

// Load environment variables
dotenv.config();

// Import services and middleware
import { SecurityMiddleware } from './middleware/SecurityMiddleware';
import { AuditLogger } from './services/AuditLogger';
import { BlockchainService } from './services/BlockchainService';
import { ShadowStorageService } from './services/ShadowStorageService';
import { MetaplexService } from './services/MetaplexService';
import { VRFService } from './services/VRFService';
import { GameEngine } from './services/GameEngine';
import { TradingEngine } from './services/TradingEngine';
import { WebSocketManager } from './services/WebSocketManager';
import { MemoryCache } from './services/MemoryCache';

// Import routes
import authRoutes, { initializeAuthServices } from './routes/auth';
import gameRoutes from './routes/game';
import tradingRoutes, { initializeTradingServices } from './routes/trading';
import securityRoutes, { initializeSecurityServices } from './routes/security';
import blockchainRoutes, { initializeBlockchainServices } from './routes/blockchain';

class GameGainsServer {
  private app: express.Application;
  private server: any;
  private io: SocketIOServer;
  private logger: winston.Logger;
  private auditLogger: AuditLogger;
  private blockchainService: BlockchainService;
  private shadowStorage: ShadowStorageService;
  private metaplexService: MetaplexService;
  private vrfService: VRFService;
  private gameEngine: GameEngine;
  private tradingEngine: TradingEngine;
  private wsManager: WebSocketManager;
  private cache: MemoryCache;

  constructor() {
    this.app = express();
    this.server = createServer(this.app);
    this.setupLogger();
  }

  public async initialize(): Promise<void> {
    await this.setupServices();
    this.initializeRouteServices();
    this.setupMiddleware();
    this.setupRoutes();
    this.setupWebSocket();
    this.setupErrorHandling();
  }

  private setupLogger(): void {
    this.logger = winston.createLogger({
      level: process.env.LOG_LEVEL || 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      defaultMeta: { service: 'gamegains-backend' },
      transports: [
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.simple()
          )
        }),
        new winston.transports.File({
          filename: 'logs/error.log',
          level: 'error',
          maxsize: 10485760, // 10MB
          maxFiles: 30
        }),
        new winston.transports.File({
          filename: 'logs/combined.log',
          maxsize: 10485760, // 10MB
          maxFiles: 30
        })
      ]
    });

    this.auditLogger = new AuditLogger(this.logger);
  }

  private async setupServices(): Promise<void> {
    try {
      // Initialize decentralized storage services
      this.blockchainService = new BlockchainService();
      await this.blockchainService.initialize();

      this.shadowStorage = new ShadowStorageService();
      await this.shadowStorage.initialize();

      this.metaplexService = new MetaplexService();
      await this.metaplexService.initialize();

      // Initialize VRF service for randomness
      this.vrfService = new VRFService();
      await this.vrfService.initialize();

      // Initialize game engines
      this.gameEngine = new GameEngine({
        blockchainService: this.blockchainService,
        vrfService: this.vrfService,
        auditLogger: this.auditLogger
      });

      this.tradingEngine = new TradingEngine({
        blockchainService: this.blockchainService,
        auditLogger: this.auditLogger
      });

      // Initialize cache
      this.cache = new MemoryCache({
        ttl: parseInt(process.env.MEMORY_CACHE_TTL || '300000'),
        maxSize: parseInt(process.env.MEMORY_CACHE_MAX_SIZE || '1000')
      });

      this.logger.info('🚀 All services initialized successfully');
    } catch (error) {
      this.logger.error('❌ Service initialization failed:', error);
      process.exit(1);
    }
  }

  private setupMiddleware(): void {
    // Security headers
    this.app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'", "wss:", "https:"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          frameSrc: ["'none'"]
        }
      },
      crossOriginEmbedderPolicy: false
    }));

    // CORS configuration
    const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'];
    this.app.use(cors({
      origin: allowedOrigins,
      credentials: true,
      optionsSuccessStatus: 200
    }));

    // Compression
    this.app.use(compression());

    // Rate limiting
    const limiter = rateLimit({
      windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'),
      max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
      standardHeaders: true,
      legacyHeaders: false,
      handler: (req, res) => {
        this.auditLogger.logSecurityEvent('rate_limit_exceeded', {
          ip: req.ip,
          userAgent: req.get('User-Agent'),
          endpoint: req.path
        });
        res.status(429).json({
          error: 'Too many requests',
          retryAfter: Math.ceil(parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000') / 1000)
        });
      }
    });
    this.app.use(limiter);

    // Slow down repeated requests
    const speedLimiter = slowDown({
      windowMs: 15 * 60 * 1000, // 15 minutes
      delayAfter: 2,
      delayMs: 500
    });
    this.app.use(speedLimiter);

    // Brute force protection
    const bruteforce = new ExpressBrute(new ExpressBrute.MemoryStore(), {
      freeRetries: 2,
      minWait: 5 * 60 * 1000, // 5 minutes
      maxWait: 60 * 60 * 1000, // 1 hour
      failCallback: (req, res, next, nextValidRequestDate) => {
        this.auditLogger.logSecurityEvent('brute_force_attempt', {
          ip: req.ip,
          userAgent: req.get('User-Agent'),
          nextValidRequestDate
        });
        res.status(429).json({
          error: 'Too many failed attempts',
          nextValidRequestDate
        });
      }
    });

    // Body parsing
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Request ID and logging
    this.app.use((req, res, next) => {
      req.id = uuidv4();
      this.logger.info(`${req.method} ${req.path}`, {
        requestId: req.id,
        ip: req.ip,
        userAgent: req.get('User-Agent')
      });
      next();
    });

    // Security middleware
    this.app.use(SecurityMiddleware({
      auditLogger: this.auditLogger,
      cache: this.cache
    }));

    // Brute force protection for auth endpoints
    this.app.use('/api/auth/login', bruteforce.prevent);
    this.app.use('/api/auth/register', bruteforce.prevent);
  }

  private initializeRouteServices(): void {
    // Initialize route services with dependencies
    const securityMiddleware = new SecurityMiddleware(this.auditLogger, this.cache);
    
    initializeAuthServices({
      auditLogger: this.auditLogger,
      blockchainService: this.blockchainService,
      securityMiddleware,
      cache: this.cache
    });

    initializeTradingServices({
      tradingEngine: this.tradingEngine,
      auditLogger: this.auditLogger,
      securityMiddleware,
      cache: this.cache
    });

    initializeSecurityServices({
      auditLogger: this.auditLogger,
      securityMiddleware,
      cache: this.cache,
      blockchainService: this.blockchainService
    });

    initializeBlockchainServices({
      blockchainService: this.blockchainService,
      auditLogger: this.auditLogger,
      securityMiddleware,
      cache: this.cache,
      vrfService: this.vrfService
    });
  }

  private setupRoutes(): void {
    // Health check
    this.app.get('/health', (req, res) => {
      res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        version: process.env.npm_package_version || '1.0.0',
        uptime: process.uptime(),
        services: {
          blockchain: this.blockchainService ? 'ready' : 'not_ready',
          trading: this.tradingEngine ? 'ready' : 'not_ready',
          vrf: this.vrfService ? 'ready' : 'not_ready',
          cache: this.cache ? 'ready' : 'not_ready'
        }
      });
    });

    // API routes
    this.app.use('/api/auth', authRoutes);
    this.app.use('/api/game', gameRoutes);
    this.app.use('/api/trading', tradingRoutes);
    this.app.use('/api/security', securityRoutes);
    this.app.use('/api/blockchain', blockchainRoutes);

    // 404 handler
    this.app.use('*', (req, res) => {
      res.status(404).json({
        error: 'Endpoint not found',
        path: req.originalUrl
      });
    });
  }

  private setupWebSocket(): void {
    this.io = new SocketIOServer(this.server, {
      cors: {
        origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
        credentials: true
      },
      transports: ['websocket', 'polling']
    });

    this.wsManager = new WebSocketManager(this.io, {
      gameEngine: this.gameEngine,
      tradingEngine: this.tradingEngine,
      auditLogger: this.auditLogger,
      cache: this.cache
    });
  }

  private setupErrorHandling(): void {
    // Express error handler
    this.app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
      this.logger.error('Unhandled error:', {
        error: err.message,
        stack: err.stack,
        requestId: req.id,
        path: req.path
      });

      this.auditLogger.logSecurityEvent('application_error', {
        error: err.message,
        requestId: req.id,
        path: req.path,
        ip: req.ip
      });

      res.status(err.status || 500).json({
        error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
        requestId: req.id
      });
    });

    // Global error handlers
    process.on('uncaughtException', (error) => {
      this.logger.error('Uncaught Exception:', error);
      this.auditLogger.logSecurityEvent('uncaught_exception', { error: error.message });
      process.exit(1);
    });

    process.on('unhandledRejection', (reason, promise) => {
      this.logger.error('Unhandled Rejection:', { reason, promise });
      this.auditLogger.logSecurityEvent('unhandled_rejection', { reason });
    });

    // Graceful shutdown
    process.on('SIGTERM', () => this.shutdown());
    process.on('SIGINT', () => this.shutdown());
  }

  private async shutdown(): Promise<void> {
    this.logger.info('🛑 Graceful shutdown initiated');

    try {
      // Close server
      await new Promise<void>((resolve) => {
        this.server.close(() => resolve());
      });

      // Close WebSocket connections
      this.io.close();

      // Cleanup services
      await this.gameEngine.shutdown();
      await this.tradingEngine.shutdown();
      await this.blockchainService.shutdown();
      await this.shadowStorage.shutdown();
      await this.vrfService.shutdown();

      this.logger.info('✅ Graceful shutdown completed');
      process.exit(0);
    } catch (error) {
      this.logger.error('❌ Error during shutdown:', error);
      process.exit(1);
    }
  }

  public async start(): Promise<void> {
    const port = process.env.PORT || 8080;
    const host = process.env.HOST || '0.0.0.0';

    return new Promise((resolve) => {
      this.server.listen(port, host, () => {
        this.logger.info(`🚀 GameGains Backend Server running on ${host}:${port}`);
        this.logger.info(`📊 Environment: ${process.env.NODE_ENV}`);
        this.logger.info(`🔗 Blockchain: Connected to Solana network`);
        this.logger.info(`💾 Cache: Memory cache ready`);
        this.logger.info(`🛡️ Security: Audit logging active`);
        
        this.auditLogger.logSecurityEvent('server_started', {
          port,
          host,
          environment: process.env.NODE_ENV,
          timestamp: new Date().toISOString()
        });

        resolve();
      });
    });
  }
}

// Start the server
async function main() {
  try {
    const server = new GameGainsServer();
    await server.initialize();
    await server.start();
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

// Only start if this file is run directly
if (require.main === module) {
  main();
}

export default GameGainsServer;