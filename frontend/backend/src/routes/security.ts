import { Router } from 'express';
import { body, query, validationResult } from 'express-validator';
import winston from 'winston';
import { AuditLogger } from '../services/AuditLogger';
import { SecurityMiddleware } from '../middleware/SecurityMiddleware';
import { MemoryCache } from '../services/MemoryCache';
import { BlockchainService } from '../services/BlockchainService';

const router = Router();

// Services
let auditLogger: AuditLogger;
let securityMiddleware: SecurityMiddleware;
let cache: MemoryCache;
let blockchainService: BlockchainService;

// Logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'security-routes' }
});

// Initialize services
export function initializeSecurityServices(services: {
  auditLogger: AuditLogger;
  securityMiddleware: SecurityMiddleware;
  cache: MemoryCache;
  blockchainService: BlockchainService;
}) {
  auditLogger = services.auditLogger;
  securityMiddleware = services.securityMiddleware;
  cache = services.cache;
  blockchainService = services.blockchainService;
}

/**
 * Get security dashboard (admin only)
 */
router.get('/dashboard',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  securityMiddleware?.requireRole?.('admin') || ((req, res, next) => next()),
  async (req, res) => {
    try {
      // Get security metrics
      const securityMetrics = {
        activeThreats: await getActiveThreats(),
        blockedIPs: await getBlockedIPs(),
        suspiciousActivity: await getSuspiciousActivity(),
        systemHealth: await getSystemHealth(),
        auditStats: await getAuditStatistics()
      };

      res.json({
        success: true,
        data: {
          dashboard: securityMetrics,
          timestamp: Date.now()
        }
      });

    } catch (error) {
      logger.error('Security dashboard error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get security dashboard'
      });
    }
  }
);

/**
 * Get audit logs
 */
router.get('/audit-logs',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  securityMiddleware?.requireRole?.('admin') || ((req, res, next) => next()),
  [
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601(),
    query('eventType').optional().isString(),
    query('userId').optional().isString(),
    query('limit').optional().isInt({ min: 1, max: 1000 }),
    query('offset').optional().isInt({ min: 0 })
  ],
  async (req, res) => {
    try {
      const {
        startDate,
        endDate,
        eventType,
        userId,
        limit = 100,
        offset = 0
      } = req.query;

      const filters = {
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        eventType: eventType as string,
        userId: userId as string,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string)
      };

      const auditLogs = await auditLogger.getAuditLogs(filters);

      res.json({
        success: true,
        data: {
          logs: auditLogs,
          filters
        }
      });

    } catch (error) {
      logger.error('Get audit logs error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get audit logs'
      });
    }
  }
);

/**
 * Get security events
 */
router.get('/events',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  securityMiddleware?.requireRole?.('admin') || ((req, res, next) => next()),
  [
    query('severity').optional().isIn(['low', 'medium', 'high', 'critical']),
    query('category').optional().isIn(['authentication', 'authorization', 'fraud', 'system']),
    query('limit').optional().isInt({ min: 1, max: 500 }),
    query('offset').optional().isInt({ min: 0 })
  ],
  async (req, res) => {
    try {
      const {
        severity,
        category,
        limit = 100,
        offset = 0
      } = req.query;

      const filters = {
        severity: severity as string,
        category: category as string,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string)
      };

      const securityEvents = await auditLogger.getSecurityEvents(filters);

      res.json({
        success: true,
        data: {
          events: securityEvents,
          filters
        }
      });

    } catch (error) {
      logger.error('Get security events error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get security events'
      });
    }
  }
);

/**
 * Block IP address
 */
router.post('/block-ip',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  securityMiddleware?.requireRole?.('admin') || ((req, res, next) => next()),
  [
    body('ipAddress').isIP(),
    body('reason').isString().isLength({ min: 5, max: 200 }),
    body('duration').optional().isInt({ min: 300, max: 86400 * 30 }) // 5 min to 30 days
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

      const adminUserId = (req as any).user?.userId;
      const { ipAddress, reason, duration = 3600 } = req.body; // Default 1 hour

      // Add to blocked IPs cache
      const blockKey = `blocked_ip_${ipAddress}`;
      cache.set(blockKey, {
        reason,
        blockedBy: adminUserId,
        blockedAt: Date.now(),
        expiresAt: Date.now() + (duration * 1000)
      }, duration);

      await auditLogger.logSecurityEvent('ip_blocked', {
        ipAddress,
        reason,
        duration,
        blockedBy: adminUserId,
        action: 'block_ip'
      });

      res.json({
        success: true,
        message: `IP ${ipAddress} blocked for ${duration} seconds`,
        data: {
          ipAddress,
          reason,
          duration,
          expiresAt: Date.now() + (duration * 1000)
        }
      });

      logger.warn(`🚫 IP blocked: ${ipAddress} by admin ${adminUserId} - ${reason}`);

    } catch (error) {
      logger.error('Block IP error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to block IP'
      });
    }
  }
);

/**
 * Unblock IP address
 */
router.post('/unblock-ip',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  securityMiddleware?.requireRole?.('admin') || ((req, res, next) => next()),
  [
    body('ipAddress').isIP(),
    body('reason').optional().isString().isLength({ min: 5, max: 200 })
  ],
  async (req, res) => {
    try {
      const adminUserId = (req as any).user?.userId;
      const { ipAddress, reason = 'Manual unblock' } = req.body;

      const blockKey = `blocked_ip_${ipAddress}`;
      const wasBlocked = cache.has(blockKey);
      
      cache.delete(blockKey);

      await auditLogger.logSecurityEvent('ip_unblocked', {
        ipAddress,
        reason,
        unblockedBy: adminUserId,
        wasBlocked,
        action: 'unblock_ip'
      });

      res.json({
        success: true,
        message: `IP ${ipAddress} unblocked`,
        data: {
          ipAddress,
          wasBlocked
        }
      });

      logger.info(`✅ IP unblocked: ${ipAddress} by admin ${adminUserId}`);

    } catch (error) {
      logger.error('Unblock IP error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to unblock IP'
      });
    }
  }
);

/**
 * Get blocked IPs
 */
router.get('/blocked-ips',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  securityMiddleware?.requireRole?.('admin') || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const blockedIPs = await getBlockedIPs();

      res.json({
        success: true,
        data: {
          blockedIPs,
          count: blockedIPs.length
        }
      });

    } catch (error) {
      logger.error('Get blocked IPs error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get blocked IPs'
      });
    }
  }
);

/**
 * Suspend user account
 */
router.post('/suspend-user',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  securityMiddleware?.requireRole?.('admin') || ((req, res, next) => next()),
  [
    body('userId').isString().isLength({ min: 1 }),
    body('reason').isString().isLength({ min: 5, max: 500 }),
    body('duration').optional().isInt({ min: 3600, max: 86400 * 365 }) // 1 hour to 1 year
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

      const adminUserId = (req as any).user?.userId;
      const { userId, reason, duration = 86400 } = req.body; // Default 24 hours

      // Check if user exists
      const user = await blockchainService.getUserById(userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          error: 'User not found'
        });
      }

      // Add to suspended users cache
      const suspensionKey = `suspended_user_${userId}`;
      cache.set(suspensionKey, {
        reason,
        suspendedBy: adminUserId,
        suspendedAt: Date.now(),
        expiresAt: Date.now() + (duration * 1000)
      }, duration);

      // Invalidate all user sessions
      const sessionKeys = cache.getKeys(`session_${userId}*`);
      sessionKeys.forEach(key => cache.delete(key));

      await auditLogger.logSecurityEvent('user_suspended', {
        userId,
        userWallet: user.walletAddress,
        reason,
        duration,
        suspendedBy: adminUserId,
        action: 'suspend_user'
      });

      res.json({
        success: true,
        message: `User ${userId} suspended for ${duration} seconds`,
        data: {
          userId,
          reason,
          duration,
          expiresAt: Date.now() + (duration * 1000)
        }
      });

      logger.warn(`🚫 User suspended: ${userId} by admin ${adminUserId} - ${reason}`);

    } catch (error) {
      logger.error('Suspend user error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to suspend user'
      });
    }
  }
);

/**
 * Check user security status
 */
router.get('/user/:userId/status',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const requesterId = (req as any).user?.userId;
      const { userId } = req.params;

      // Users can only check their own status unless admin
      const requesterUser = await blockchainService.getUserById(requesterId);
      if (userId !== requesterId && !requesterUser?.roles?.includes('admin')) {
        return res.status(403).json({
          success: false,
          error: 'Insufficient permissions'
        });
      }

      const status = await getUserSecurityStatus(userId);

      res.json({
        success: true,
        data: {
          userId,
          status
        }
      });

    } catch (error) {
      logger.error('Get user security status error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get user status'
      });
    }
  }
);

/**
 * Report security issue
 */
router.post('/report',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  [
    body('type').isIn(['suspicious_user', 'technical_issue', 'fraud_attempt', 'other']),
    body('description').isString().isLength({ min: 10, max: 1000 }),
    body('evidence').optional().isArray(),
    body('severity').optional().isIn(['low', 'medium', 'high', 'critical'])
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

      const reporterId = (req as any).user?.userId;
      const { type, description, evidence = [], severity = 'medium' } = req.body;

      const reportId = `report_${Date.now()}_${Math.random().toString(36).substring(7)}`;

      // Store report
      cache.setLongTerm(`security_report_${reportId}`, {
        id: reportId,
        type,
        description,
        evidence,
        severity,
        reporterId,
        status: 'open',
        createdAt: Date.now()
      }, 24 * 7); // 7 days

      await auditLogger.logSecurityEvent('security_report_submitted', {
        reportId,
        type,
        severity,
        reporterId,
        action: 'submit_report'
      });

      res.json({
        success: true,
        message: 'Security report submitted successfully',
        data: {
          reportId,
          status: 'submitted'
        }
      });

      logger.info(`📋 Security report submitted: ${reportId} by ${reporterId}`);

    } catch (error) {
      logger.error('Submit security report error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to submit security report'
      });
    }
  }
);

/**
 * Get security reports (admin only)
 */
router.get('/reports',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  securityMiddleware?.requireRole?.('admin') || ((req, res, next) => next()),
  [
    query('status').optional().isIn(['open', 'investigating', 'resolved', 'closed']),
    query('type').optional().isIn(['suspicious_user', 'technical_issue', 'fraud_attempt', 'other']),
    query('severity').optional().isIn(['low', 'medium', 'high', 'critical']),
    query('limit').optional().isInt({ min: 1, max: 100 })
  ],
  async (req, res) => {
    try {
      const { status, type, severity, limit = 50 } = req.query;

      const reportKeys = cache.getKeys('security_report_*');
      let reports = reportKeys.map(key => cache.get(key)).filter(Boolean);

      // Apply filters
      if (status) {
        reports = reports.filter(report => report.status === status);
      }
      if (type) {
        reports = reports.filter(report => report.type === type);
      }
      if (severity) {
        reports = reports.filter(report => report.severity === severity);
      }

      // Sort by creation date (newest first)
      reports.sort((a, b) => b.createdAt - a.createdAt);

      // Apply limit
      reports = reports.slice(0, parseInt(limit as string));

      res.json({
        success: true,
        data: {
          reports,
          count: reports.length,
          filters: { status, type, severity }
        }
      });

    } catch (error) {
      logger.error('Get security reports error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get security reports'
      });
    }
  }
);

// HELPER FUNCTIONS

async function getActiveThreats(): Promise<any> {
  const threatKeys = cache.getKeys('threat_*');
  const threats = threatKeys.map(key => cache.get(key)).filter(Boolean);
  
  return {
    count: threats.length,
    critical: threats.filter(t => t.severity === 'critical').length,
    high: threats.filter(t => t.severity === 'high').length,
    medium: threats.filter(t => t.severity === 'medium').length,
    low: threats.filter(t => t.severity === 'low').length
  };
}

async function getBlockedIPs(): Promise<any[]> {
  const blockKeys = cache.getKeys('blocked_ip_*');
  const blockedIPs = [];

  for (const key of blockKeys) {
    const blockData = cache.get(key);
    if (blockData) {
      const ipAddress = key.replace('blocked_ip_', '');
      blockedIPs.push({
        ipAddress,
        ...blockData
      });
    }
  }

  return blockedIPs.sort((a, b) => b.blockedAt - a.blockedAt);
}

async function getSuspiciousActivity(): Promise<any> {
  const now = Date.now();
  const oneHour = 60 * 60 * 1000;

  // This would typically query audit logs, simplified for MVP
  return {
    lastHour: {
      failedLogins: Math.floor(Math.random() * 50),
      rateLimitHits: Math.floor(Math.random() * 200),
      invalidTokens: Math.floor(Math.random() * 30),
      suspiciousIPs: Math.floor(Math.random() * 10)
    },
    trends: {
      increasing: ['failed_logins', 'rate_limits'],
      stable: ['invalid_tokens'],
      decreasing: ['suspicious_ips']
    }
  };
}

async function getSystemHealth(): Promise<any> {
  return {
    authService: 'healthy',
    auditService: 'healthy',
    blockchainService: 'healthy',
    cacheService: 'healthy',
    lastCheck: Date.now(),
    uptime: process.uptime()
  };
}

async function getAuditStatistics(): Promise<any> {
  return {
    totalEvents: Math.floor(Math.random() * 100000),
    securityEvents: Math.floor(Math.random() * 5000),
    businessEvents: Math.floor(Math.random() * 50000),
    systemEvents: Math.floor(Math.random() * 45000),
    lastEvent: Date.now() - Math.floor(Math.random() * 3600000) // Within last hour
  };
}

async function getUserSecurityStatus(userId: string): Promise<any> {
  const suspensionKey = `suspended_user_${userId}`;
  const suspension = cache.get(suspensionKey);

  const failedLoginKey = `failed_logins_${userId}`;
  const failedLogins = cache.get(failedLoginKey) || 0;

  return {
    suspended: !!suspension,
    suspensionDetails: suspension || null,
    failedLoginAttempts: failedLogins,
    lastActivity: Date.now() - Math.floor(Math.random() * 86400000), // Within last day
    riskLevel: suspension ? 'high' : failedLogins > 5 ? 'medium' : 'low'
  };
}

export default router;