import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { PublicKey } from '@solana/web3.js';
import nacl from 'tweetnacl';
import bs58 from 'bs58';
import winston from 'winston';
import { AuditLogger } from '../services/AuditLogger';
import { BlockchainService } from '../services/BlockchainService';
import { SecurityMiddleware } from '../middleware/SecurityMiddleware';
import { MemoryCache } from '../services/MemoryCache';

const router = Router();

// Services
let auditLogger: AuditLogger;
let blockchainService: BlockchainService;
let securityMiddleware: SecurityMiddleware;
let cache: MemoryCache;

// Logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'auth-routes' }
});

// Initialize services
export function initializeAuthServices(services: {
  auditLogger: AuditLogger;
  blockchainService: BlockchainService;
  securityMiddleware: SecurityMiddleware;
  cache: MemoryCache;
}) {
  auditLogger = services.auditLogger;
  blockchainService = services.blockchainService;
  securityMiddleware = services.securityMiddleware;
  cache = services.cache;
}

/**
 * Wallet-based authentication (Web3)
 */
router.post('/wallet/connect',
  [
    body('walletAddress').isString().isLength({ min: 32, max: 44 }),
    body('signature').isString().isLength({ min: 64 }),
    body('message').isString().isLength({ min: 10, max: 200 }),
    body('timestamp').isInt({ min: Date.now() - 300000, max: Date.now() + 60000 }) // 5 min window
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

      const { walletAddress, signature, message, timestamp } = req.body;
      const clientIP = req.ip;

      // Verify wallet address format
      let publicKey: PublicKey;
      try {
        publicKey = new PublicKey(walletAddress);
      } catch (error) {
        return res.status(400).json({
          success: false,
          error: 'Invalid wallet address format'
        });
      }

      // Check for replay attacks
      const nonceKey = `auth_nonce_${walletAddress}_${timestamp}`;
      if (cache.has(nonceKey)) {
        await auditLogger.logSecurityEvent('auth_replay_attempt', {
          walletAddress,
          clientIP,
          timestamp,
          action: 'replay_attack'
        });
        
        return res.status(400).json({
          success: false,
          error: 'Message already used'
        });
      }

      // Verify signature
      const messageBytes = new TextEncoder().encode(message);
      const signatureBytes = bs58.decode(signature);
      const publicKeyBytes = publicKey.toBytes();

      const isValidSignature = nacl.sign.detached.verify(
        messageBytes,
        signatureBytes,
        publicKeyBytes
      );

      if (!isValidSignature) {
        await auditLogger.logSecurityEvent('auth_invalid_signature', {
          walletAddress,
          clientIP,
          message,
          action: 'invalid_signature'
        });

        return res.status(401).json({
          success: false,
          error: 'Invalid signature'
        });
      }

      // Mark nonce as used
      cache.set(nonceKey, true, 300); // 5 minute cache

      // Check if user exists in blockchain
      const userExists = await blockchainService.getUserByWallet(walletAddress);
      let userId: string;

      if (!userExists) {
        // Create new user
        userId = await blockchainService.createUser({
          walletAddress,
          username: `user_${walletAddress.slice(0, 8)}`,
          createdAt: Date.now()
        });

        await auditLogger.logBusinessEvent('user_created', {
          userId,
          walletAddress,
          clientIP,
          action: 'create_user'
        }, userId);

        logger.info(`👤 New user created: ${userId} - ${walletAddress}`);
      } else {
        userId = userExists.id;
        
        // Update last login
        await blockchainService.updateUserActivity(userId, {
          lastLogin: Date.now(),
          lastIP: clientIP
        });
      }

      // Generate JWT token
      const token = jwt.sign(
        {
          userId,
          walletAddress,
          type: 'wallet_auth',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + (24 * 60 * 60) // 24 hours
        },
        process.env.JWT_SECRET || 'default-secret'
      );

      // Generate refresh token
      const refreshToken = jwt.sign(
        {
          userId,
          type: 'refresh',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + (7 * 24 * 60 * 60) // 7 days
        },
        process.env.JWT_REFRESH_SECRET || 'default-refresh-secret'
      );

      // Cache session
      cache.setLongTerm(`session_${userId}`, {
        token,
        refreshToken,
        walletAddress,
        loginTime: Date.now(),
        clientIP
      }, 24); // 24 hours

      await auditLogger.logBusinessEvent('user_authenticated', {
        userId,
        walletAddress,
        clientIP,
        authMethod: 'wallet_signature',
        action: 'authenticate'
      }, userId);

      res.json({
        success: true,
        data: {
          token,
          refreshToken,
          user: {
            id: userId,
            walletAddress,
            username: userExists?.username || `user_${walletAddress.slice(0, 8)}`,
            isNewUser: !userExists
          },
          expiresIn: 24 * 60 * 60 * 1000 // 24 hours in ms
        }
      });

      logger.info(`🔐 User authenticated: ${userId} - ${walletAddress}`);

    } catch (error) {
      logger.error('Wallet authentication error:', error);
      
      await auditLogger.logSecurityEvent('auth_system_error', {
        error: error.message,
        clientIP: req.ip,
        action: 'system_error'
      });

      res.status(500).json({
        success: false,
        error: 'Authentication failed'
      });
    }
  }
);

/**
 * Refresh JWT token
 */
router.post('/refresh',
  [
    body('refreshToken').isString().isLength({ min: 10 })
  ],
  async (req, res) => {
    try {
      const { refreshToken } = req.body;
      const clientIP = req.ip;

      // Verify refresh token
      const decoded = jwt.verify(
        refreshToken,
        process.env.JWT_REFRESH_SECRET || 'default-refresh-secret'
      ) as any;

      if (decoded.type !== 'refresh') {
        return res.status(401).json({
          success: false,
          error: 'Invalid token type'
        });
      }

      const userId = decoded.userId;

      // Check if session exists
      const session = cache.get(`session_${userId}`);
      if (!session || session.refreshToken !== refreshToken) {
        await auditLogger.logSecurityEvent('auth_invalid_refresh', {
          userId,
          clientIP,
          action: 'invalid_refresh'
        });

        return res.status(401).json({
          success: false,
          error: 'Invalid refresh token'
        });
      }

      // Get user data
      const user = await blockchainService.getUserById(userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          error: 'User not found'
        });
      }

      // Generate new tokens
      const newToken = jwt.sign(
        {
          userId,
          walletAddress: user.walletAddress,
          type: 'wallet_auth',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + (24 * 60 * 60)
        },
        process.env.JWT_SECRET || 'default-secret'
      );

      const newRefreshToken = jwt.sign(
        {
          userId,
          type: 'refresh',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + (7 * 24 * 60 * 60)
        },
        process.env.JWT_REFRESH_SECRET || 'default-refresh-secret'
      );

      // Update session
      cache.setLongTerm(`session_${userId}`, {
        ...session,
        token: newToken,
        refreshToken: newRefreshToken,
        lastRefresh: Date.now()
      }, 24);

      await auditLogger.logBusinessEvent('token_refreshed', {
        userId,
        clientIP,
        action: 'refresh_token'
      }, userId);

      res.json({
        success: true,
        data: {
          token: newToken,
          refreshToken: newRefreshToken,
          expiresIn: 24 * 60 * 60 * 1000
        }
      });

    } catch (error) {
      logger.error('Token refresh error:', error);

      res.status(401).json({
        success: false,
        error: 'Token refresh failed'
      });
    }
  }
);

/**
 * Logout
 */
router.post('/logout',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;
      const clientIP = req.ip;

      if (userId) {
        // Remove session
        cache.delete(`session_${userId}`);

        await auditLogger.logBusinessEvent('user_logout', {
          userId,
          clientIP,
          action: 'logout'
        }, userId);

        logger.info(`👋 User logged out: ${userId}`);
      }

      res.json({
        success: true,
        message: 'Logged out successfully'
      });

    } catch (error) {
      logger.error('Logout error:', error);
      
      res.status(500).json({
        success: false,
        error: 'Logout failed'
      });
    }
  }
);

/**
 * Verify token (health check)
 */
router.get('/verify',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const user = (req as any).user;

      res.json({
        success: true,
        data: {
          valid: true,
          user: {
            id: user.userId,
            walletAddress: user.walletAddress
          },
          timestamp: Date.now()
        }
      });

    } catch (error) {
      res.status(401).json({
        success: false,
        error: 'Token verification failed'
      });
    }
  }
);

/**
 * Get user profile
 */
router.get('/profile',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;

      const user = await blockchainService.getUserById(userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          error: 'User not found'
        });
      }

      // Get user stats
      const userStats = await blockchainService.getUserStats(userId);

      res.json({
        success: true,
        data: {
          user: {
            id: user.id,
            walletAddress: user.walletAddress,
            username: user.username,
            createdAt: user.createdAt,
            lastLogin: user.lastLogin
          },
          stats: userStats
        }
      });

    } catch (error) {
      logger.error('Get profile error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get profile'
      });
    }
  }
);

/**
 * Update user profile
 */
router.put('/profile',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  [
    body('username').optional().isString().isLength({ min: 3, max: 20 }).matches(/^[a-zA-Z0-9_-]+$/),
    body('displayName').optional().isString().isLength({ min: 1, max: 50 }),
    body('bio').optional().isString().isLength({ max: 200 })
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
      const { username, displayName, bio } = req.body;

      // Check if username is already taken
      if (username) {
        const existingUser = await blockchainService.getUserByUsername(username);
        if (existingUser && existingUser.id !== userId) {
          return res.status(400).json({
            success: false,
            error: 'Username already taken'
          });
        }
      }

      // Update user
      const updatedUser = await blockchainService.updateUser(userId, {
        username,
        displayName,
        bio,
        updatedAt: Date.now()
      });

      await auditLogger.logBusinessEvent('profile_updated', {
        userId,
        changes: { username, displayName, bio },
        action: 'update_profile'
      }, userId);

      res.json({
        success: true,
        data: {
          user: updatedUser
        }
      });

    } catch (error) {
      logger.error('Update profile error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to update profile'
      });
    }
  }
);

/**
 * Get authentication challenge for wallet
 */
router.post('/challenge',
  [
    body('walletAddress').isString().isLength({ min: 32, max: 44 })
  ],
  async (req, res) => {
    try {
      const { walletAddress } = req.body;
      const timestamp = Date.now();
      
      // Verify wallet address format
      try {
        new PublicKey(walletAddress);
      } catch (error) {
        return res.status(400).json({
          success: false,
          error: 'Invalid wallet address format'
        });
      }

      const challenge = `GameGains Login Challenge\nWallet: ${walletAddress}\nTimestamp: ${timestamp}\nNonce: ${Math.random().toString(36).substring(7)}`;

      // Cache challenge for verification
      cache.setShortTerm(`challenge_${walletAddress}`, {
        challenge,
        timestamp
      }, 300); // 5 minutes

      res.json({
        success: true,
        data: {
          message: challenge,
          timestamp
        }
      });

    } catch (error) {
      logger.error('Challenge generation error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to generate challenge'
      });
    }
  }
);

export default router;