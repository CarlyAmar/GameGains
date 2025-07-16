import { Router } from 'express';
import { body, query, validationResult } from 'express-validator';
import winston from 'winston';
import { TradingEngine } from '../services/TradingEngine';
import { AuditLogger } from '../services/AuditLogger';
import { SecurityMiddleware } from '../middleware/SecurityMiddleware';
import { MemoryCache } from '../services/MemoryCache';

const router = Router();

// Services
let tradingEngine: TradingEngine;
let auditLogger: AuditLogger;
let securityMiddleware: SecurityMiddleware;
let cache: MemoryCache;

// Logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'trading-routes' }
});

// Initialize services
export function initializeTradingServices(services: {
  tradingEngine: TradingEngine;
  auditLogger: AuditLogger;
  securityMiddleware: SecurityMiddleware;
  cache: MemoryCache;
}) {
  tradingEngine = services.tradingEngine;
  auditLogger = services.auditLogger;
  securityMiddleware = services.securityMiddleware;
  cache = services.cache;
}

/**
 * Get trading account
 */
router.get('/account',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;
      const walletAddress = (req as any).user?.walletAddress;

      const account = await tradingEngine.getTradingAccount(userId, walletAddress);

      res.json({
        success: true,
        data: {
          account
        }
      });

    } catch (error) {
      logger.error('Get trading account error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get trading account'
      });
    }
  }
);

/**
 * Place trading order
 */
router.post('/orders',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  [
    body('symbol').isString().isLength({ min: 3, max: 20 }),
    body('orderType').isIn(['market', 'limit', 'stop', 'stop_limit']),
    body('side').isIn(['buy', 'sell']),
    body('size').isFloat({ min: 0.001 }),
    body('price').optional().isFloat({ min: 0.001 }),
    body('stopPrice').optional().isFloat({ min: 0.001 }),
    body('timeInForce').optional().isIn(['GTC', 'IOC', 'FOK', 'GTT']),
    body('reduceOnly').optional().isBoolean(),
    body('postOnly').optional().isBoolean(),
    body('leverage').optional().isInt({ min: 1, max: 100 }),
    body('signature').isString().isLength({ min: 64 })
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          error: 'Invalid request parameters',
          details: errors.array()
        });
      }

      const userId = (req as any).user?.userId;
      const {
        symbol,
        orderType,
        side,
        size,
        price,
        stopPrice,
        timeInForce,
        reduceOnly,
        postOnly,
        leverage,
        signature
      } = req.body;

      // Rate limiting check
      const rateLimitKey = `trading_orders_${userId}`;
      const orderCount = cache.increment(rateLimitKey);
      if (orderCount === 1) {
        cache.expire(rateLimitKey, 60); // 1 minute window
      }
      
      if (orderCount > 60) { // Max 60 orders per minute
        await auditLogger.logSecurityEvent('trading_rate_limit', {
          userId,
          orderCount,
          timeWindow: '1_minute',
          action: 'rate_limit_exceeded'
        });

        return res.status(429).json({
          success: false,
          error: 'Order rate limit exceeded'
        });
      }

      // Place order
      const order = await tradingEngine.placeOrder({
        userId,
        symbol,
        orderType,
        side,
        size,
        price,
        stopPrice,
        timeInForce,
        reduceOnly,
        postOnly,
        leverage,
        signature
      });

      res.json({
        success: true,
        data: {
          order
        }
      });

      logger.info(`📊 Order placed: ${order.orderId} - ${userId}`);

    } catch (error) {
      logger.error('Place order error:', error);

      await auditLogger.logSecurityEvent('trading_order_error', {
        userId: (req as any).user?.userId,
        error: error.message,
        action: 'order_placement_failed'
      });

      res.status(400).json({
        success: false,
        error: error.message || 'Failed to place order'
      });
    }
  }
);

/**
 * Cancel order
 */
router.delete('/orders/:orderId',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;
      const { orderId } = req.params;

      const success = await tradingEngine.cancelOrder(userId, orderId);

      if (success) {
        res.json({
          success: true,
          message: 'Order cancelled successfully'
        });

        logger.info(`❌ Order cancelled: ${orderId} - ${userId}`);
      } else {
        res.status(400).json({
          success: false,
          error: 'Failed to cancel order'
        });
      }

    } catch (error) {
      logger.error('Cancel order error:', error);

      res.status(400).json({
        success: false,
        error: error.message || 'Failed to cancel order'
      });
    }
  }
);

/**
 * Get user orders
 */
router.get('/orders',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  [
    query('status').optional().isIn(['pending', 'filled', 'cancelled', 'rejected', 'partially_filled']),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 })
  ],
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;
      const { status, limit = 50, offset = 0 } = req.query;

      let orders = await tradingEngine.getUserOrders(userId, status as string);

      // Apply pagination
      const paginatedOrders = orders.slice(
        parseInt(offset as string),
        parseInt(offset as string) + parseInt(limit as string)
      );

      res.json({
        success: true,
        data: {
          orders: paginatedOrders,
          pagination: {
            total: orders.length,
            limit: parseInt(limit as string),
            offset: parseInt(offset as string),
            hasMore: orders.length > parseInt(offset as string) + parseInt(limit as string)
          }
        }
      });

    } catch (error) {
      logger.error('Get orders error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get orders'
      });
    }
  }
);

/**
 * Get user positions
 */
router.get('/positions',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;

      const positions = await tradingEngine.getUserPositions(userId);

      res.json({
        success: true,
        data: {
          positions
        }
      });

    } catch (error) {
      logger.error('Get positions error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get positions'
      });
    }
  }
);

/**
 * Get market data
 */
router.get('/markets',
  [
    query('symbol').optional().isString().isLength({ min: 3, max: 20 })
  ],
  async (req, res) => {
    try {
      const { symbol } = req.query;

      const marketData = tradingEngine.getMarketData(symbol as string);

      res.json({
        success: true,
        data: {
          markets: symbol ? [marketData] : marketData
        }
      });

    } catch (error) {
      logger.error('Get market data error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get market data'
      });
    }
  }
);

/**
 * Get market data for specific symbol
 */
router.get('/markets/:symbol',
  async (req, res) => {
    try {
      const { symbol } = req.params;

      const marketData = tradingEngine.getMarketData(symbol);

      if (!marketData) {
        return res.status(404).json({
          success: false,
          error: 'Market not found'
        });
      }

      res.json({
        success: true,
        data: {
          market: marketData
        }
      });

    } catch (error) {
      logger.error('Get market error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get market data'
      });
    }
  }
);

/**
 * Get trading history
 */
router.get('/history',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  [
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 })
  ],
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;
      const { limit = 50, offset = 0 } = req.query;

      const trades = await tradingEngine.getTradingHistory(
        userId,
        parseInt(limit as string)
      );

      // Apply offset
      const paginatedTrades = trades.slice(parseInt(offset as string));

      res.json({
        success: true,
        data: {
          trades: paginatedTrades,
          pagination: {
            limit: parseInt(limit as string),
            offset: parseInt(offset as string),
            hasMore: trades.length === parseInt(limit as string)
          }
        }
      });

    } catch (error) {
      logger.error('Get trading history error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get trading history'
      });
    }
  }
);

/**
 * Get trading statistics
 */
router.get('/stats',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;

      // Get trading account for user stats
      const account = await tradingEngine.getTradingAccount(userId, '');
      const positions = await tradingEngine.getUserPositions(userId);
      const orders = await tradingEngine.getUserOrders(userId);

      // Calculate PnL
      const totalUnrealizedPnl = positions.reduce((sum, pos) => sum + pos.unrealizedPnl, 0);
      const openOrders = orders.filter(order => order.status === 'pending' || order.status === 'partially_filled');

      const stats = {
        account: {
          balance: account.balance,
          available: account.available,
          reserved: account.reserved,
          marginUsed: account.marginUsed,
          totalVolume: account.totalVolume,
          totalTrades: account.totalTrades,
          riskLevel: account.riskLevel
        },
        positions: {
          total: positions.length,
          totalUnrealizedPnl,
          totalMarginUsed: positions.reduce((sum, pos) => sum + pos.marginUsed, 0)
        },
        orders: {
          total: orders.length,
          pending: openOrders.length,
          filled: orders.filter(o => o.status === 'filled').length,
          cancelled: orders.filter(o => o.status === 'cancelled').length
        }
      };

      res.json({
        success: true,
        data: {
          stats
        }
      });

    } catch (error) {
      logger.error('Get trading stats error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get trading statistics'
      });
    }
  }
);

/**
 * Get system trading statistics (admin)
 */
router.get('/system/stats',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  securityMiddleware?.requireRole?.('admin') || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const systemStats = tradingEngine.getStatistics();

      res.json({
        success: true,
        data: {
          systemStats
        }
      });

    } catch (error) {
      logger.error('Get system stats error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get system statistics'
      });
    }
  }
);

/**
 * Close position
 */
router.post('/positions/:positionId/close',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  [
    body('size').optional().isFloat({ min: 0.001 }),
    body('signature').isString().isLength({ min: 64 })
  ],
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;
      const { positionId } = req.params;
      const { size, signature } = req.body;

      // Get user positions
      const positions = await tradingEngine.getUserPositions(userId);
      const position = positions.find(p => p.positionId === positionId);

      if (!position) {
        return res.status(404).json({
          success: false,
          error: 'Position not found'
        });
      }

      // Create market order to close position
      const closeSize = size || position.size;
      const closeSide = position.side === 'long' ? 'sell' : 'buy';

      const order = await tradingEngine.placeOrder({
        userId,
        symbol: position.symbol,
        orderType: 'market',
        side: closeSide,
        size: closeSize,
        reduceOnly: true,
        signature
      });

      res.json({
        success: true,
        data: {
          order,
          message: 'Position close order placed'
        }
      });

      logger.info(`🔄 Position close order: ${order.orderId} - ${userId}`);

    } catch (error) {
      logger.error('Close position error:', error);

      res.status(400).json({
        success: false,
        error: error.message || 'Failed to close position'
      });
    }
  }
);

/**
 * Get order book (simplified)
 */
router.get('/orderbook/:symbol',
  async (req, res) => {
    try {
      const { symbol } = req.params;

      const marketData = tradingEngine.getMarketData(symbol);
      
      if (!marketData) {
        return res.status(404).json({
          success: false,
          error: 'Market not found'
        });
      }

      // Simplified order book simulation
      const spread = marketData.ask - marketData.bid;
      const depth = 5;
      
      const bids = [];
      const asks = [];

      for (let i = 0; i < depth; i++) {
        bids.push({
          price: marketData.bid - (spread * i * 0.1),
          size: Math.random() * 100 + 10
        });
        
        asks.push({
          price: marketData.ask + (spread * i * 0.1),
          size: Math.random() * 100 + 10
        });
      }

      res.json({
        success: true,
        data: {
          symbol,
          bids: bids.sort((a, b) => b.price - a.price),
          asks: asks.sort((a, b) => a.price - b.price),
          timestamp: Date.now()
        }
      });

    } catch (error) {
      logger.error('Get orderbook error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get order book'
      });
    }
  }
);

export default router;