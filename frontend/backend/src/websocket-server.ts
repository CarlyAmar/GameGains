#!/usr/bin/env node

/**
 * GameGains WebSocket Server
 * Dedicated server for handling real-time WebSocket connections
 */

import { createServer } from 'http';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import winston from 'winston';
import dotenv from 'dotenv';
import { WebSocketManager } from './services/WebSocketManager';
import { MemoryCache } from './services/MemoryCache';
import { AuditLogger } from './services/AuditLogger';
import { ShadowStorageService } from './services/ShadowStorageService';

// Load environment variables
dotenv.config();

// Initialize logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  defaultMeta: { service: 'websocket-server' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    }),
    new winston.transports.File({ 
      filename: 'logs/websocket/error.log', 
      level: 'error' 
    }),
    new winston.transports.File({ 
      filename: 'logs/websocket/combined.log' 
    })
  ]
});

class WebSocketServer {
  private app: express.Application;
  private server: any;
  private cache: MemoryCache;
  private auditLogger: AuditLogger;
  private wsManager: WebSocketManager;
  private shadowStorage: ShadowStorageService;

  constructor() {
    this.app = express();
    this.setupMiddleware();
    this.setupRoutes();
  }

  private setupMiddleware(): void {
    // Security middleware
    this.app.use(helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" }
    }));

    // CORS configuration for WebSocket
    this.app.use(cors({
      origin: process.env.FRONTEND_URL?.split(',') || ['http://localhost:3000'],
      credentials: true,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'x-client-version']
    }));

    // Compression
    this.app.use(compression());

    // JSON parsing
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Request logging
    this.app.use((req, res, next) => {
      logger.debug(`${req.method} ${req.path} - ${req.ip}`);
      next();
    });
  }

  private setupRoutes(): void {
    // Health check endpoint
    this.app.get('/ws-health', (req, res) => {
      const stats = this.wsManager?.getStats() || {};
      
      res.json({
        status: 'healthy',
        service: 'websocket-server',
        timestamp: Date.now(),
        uptime: process.uptime(),
        connections: stats.connections || { total: 0 },
        memory: {
          used: process.memoryUsage().heapUsed,
          total: process.memoryUsage().heapTotal,
          rss: process.memoryUsage().rss
        },
        environment: process.env.NODE_ENV || 'development'
      });
    });

    // WebSocket statistics (admin endpoint)
    this.app.get('/ws-stats', (req, res) => {
      if (!this.wsManager) {
        return res.status(503).json({
          success: false,
          error: 'WebSocket service not ready'
        });
      }

      const stats = this.wsManager.getStats();
      
      res.json({
        success: true,
        data: {
          stats,
          serverInfo: {
            uptime: process.uptime(),
            memory: process.memoryUsage(),
            version: process.version,
            environment: process.env.NODE_ENV
          }
        }
      });
    });

    // 404 handler
    this.app.use('*', (req, res) => {
      res.status(404).json({
        success: false,
        error: 'WebSocket server endpoint not found',
        availableEndpoints: ['/ws-health', '/ws-stats']
      });
    });

    // Error handler
    this.app.use((error: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
      logger.error('WebSocket server error:', error);
      
      res.status(error.status || 500).json({
        success: false,
        error: process.env.NODE_ENV === 'production' 
          ? 'Internal server error' 
          : error.message
      });
    });
  }

  private async initializeServices(): Promise<void> {
    try {
      logger.info('🔧 Initializing WebSocket services...');

      // Initialize memory cache
      this.cache = new MemoryCache({
        stdTTL: 600,
        checkperiod: 120,
        enableLogs: process.env.NODE_ENV === 'development'
      });

      // Initialize Shadow Storage for audit logs
      this.shadowStorage = new ShadowStorageService();
      await this.shadowStorage.initialize();

      // Initialize audit logger
      this.auditLogger = new AuditLogger(this.shadowStorage);
      await this.auditLogger.initialize();

      // Initialize WebSocket manager
      this.wsManager = new WebSocketManager(this.cache, this.auditLogger);
      
      logger.info('✅ WebSocket services initialized successfully');

    } catch (error) {
      logger.error('❌ Failed to initialize WebSocket services:', error);
      throw error;
    }
  }

  public async start(): Promise<void> {
    try {
      // Initialize services first
      await this.initializeServices();

      // Create HTTP server
      this.server = createServer(this.app);

      // Initialize WebSocket server
      this.wsManager.initialize(this.server);

      // Setup WebSocket event handlers
      this.setupWebSocketHandlers();

      // Start server
      const port = parseInt(process.env.WS_PORT || process.env.PORT || '8081');
      const host = process.env.HOST || '0.0.0.0';

      this.server.listen(port, host, () => {
        logger.info(`🚀 WebSocket Server started`);
        logger.info(`   Port: ${port}`);
        logger.info(`   Host: ${host}`);
        logger.info(`   Environment: ${process.env.NODE_ENV || 'development'}`);
        logger.info(`   Max Connections: ${process.env.WS_MAX_CONNECTIONS || '2000'}`);
        logger.info(`   Memory Limit: ${process.env.NODE_OPTIONS || 'default'}`);
      });

      // Graceful shutdown handlers
      this.setupGracefulShutdown();

    } catch (error) {
      logger.error('❌ Failed to start WebSocket server:', error);
      process.exit(1);
    }
  }

  private setupWebSocketHandlers(): void {
    // Handle WebSocket events
    this.wsManager.on('connection', ({ connectionId, ipAddress }) => {
      logger.debug(`📱 New WebSocket connection: ${connectionId} from ${ipAddress}`);
    });

    this.wsManager.on('authenticated', ({ connectionId, userId }) => {
      logger.info(`🔐 WebSocket authenticated: ${connectionId} - User: ${userId}`);
    });

    this.wsManager.on('disconnection', ({ connectionId, userId }) => {
      logger.debug(`❌ WebSocket disconnected: ${connectionId} - User: ${userId || 'anonymous'}`);
    });

    this.wsManager.on('room_joined', ({ connectionId, roomId, userId }) => {
      logger.debug(`🏠 User ${userId} joined room ${roomId}`);
    });

    this.wsManager.on('room_left', ({ connectionId, roomId, userId }) => {
      logger.debug(`🚪 User ${userId} left room ${roomId}`);
    });

    this.wsManager.on('game_action', ({ connectionId, userId, action }) => {
      logger.debug(`🎮 Game action from ${userId}: ${action.type}`);
      // Here you would typically forward the action to the game engine
      // For now, we'll just log it
    });

    this.wsManager.on('connection_error', ({ connectionId, error }) => {
      logger.warn(`⚠️ WebSocket connection error: ${connectionId} - ${error.message}`);
    });

    this.wsManager.on('server_error', (error) => {
      logger.error('🚨 WebSocket server error:', error);
    });
  }

  private setupGracefulShutdown(): void {
    const gracefulShutdown = async (signal: string) => {
      logger.info(`📥 Received ${signal}. Starting graceful shutdown...`);

      try {
        // Stop accepting new connections
        if (this.server) {
          this.server.close(() => {
            logger.info('🔒 HTTP server closed');
          });
        }

        // Shutdown WebSocket manager
        if (this.wsManager) {
          await this.wsManager.shutdown();
          logger.info('🔌 WebSocket manager shutdown complete');
        }

        // Shutdown services
        if (this.auditLogger) {
          await this.auditLogger.shutdown();
          logger.info('📋 Audit logger shutdown complete');
        }

        if (this.cache) {
          await this.cache.shutdown();
          logger.info('💾 Cache shutdown complete');
        }

        if (this.shadowStorage) {
          await this.shadowStorage.shutdown();
          logger.info('☁️ Shadow storage shutdown complete');
        }

        logger.info('✅ Graceful shutdown completed');
        process.exit(0);

      } catch (error) {
        logger.error('❌ Error during graceful shutdown:', error);
        process.exit(1);
      }
    };

    // Handle shutdown signals
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      logger.error('💥 Uncaught exception:', error);
      gracefulShutdown('uncaughtException');
    });

    process.on('unhandledRejection', (reason, promise) => {
      logger.error('💥 Unhandled rejection at:', promise, 'reason:', reason);
      gracefulShutdown('unhandledRejection');
    });
  }

  public getStats(): any {
    return {
      server: {
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        environment: process.env.NODE_ENV
      },
      websocket: this.wsManager?.getStats() || {},
      cache: this.cache?.getStats() || {}
    };
  }
}

// Start the WebSocket server
if (require.main === module) {
  const wsServer = new WebSocketServer();
  wsServer.start().catch((error) => {
    logger.error('💥 Failed to start WebSocket server:', error);
    process.exit(1);
  });
}

export default WebSocketServer;