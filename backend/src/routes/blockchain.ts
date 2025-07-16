import { Router } from 'express';
import { body, query, validationResult } from 'express-validator';
import winston from 'winston';
import { BlockchainService } from '../services/BlockchainService';
import { AuditLogger } from '../services/AuditLogger';
import { SecurityMiddleware } from '../middleware/SecurityMiddleware';
import { MemoryCache } from '../services/MemoryCache';
import { VRFService } from '../services/VRFService';

const router = Router();

// Services
let blockchainService: BlockchainService;
let auditLogger: AuditLogger;
let securityMiddleware: SecurityMiddleware;
let cache: MemoryCache;
let vrfService: VRFService;

// Logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'blockchain-routes' }
});

// Initialize services
export function initializeBlockchainServices(services: {
  blockchainService: BlockchainService;
  auditLogger: AuditLogger;
  securityMiddleware: SecurityMiddleware;
  cache: MemoryCache;
  vrfService: VRFService;
}) {
  blockchainService = services.blockchainService;
  auditLogger = services.auditLogger;
  securityMiddleware = services.securityMiddleware;
  cache = services.cache;
  vrfService = services.vrfService;
}

/**
 * Get user balance
 */
router.get('/balance',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;
      const walletAddress = (req as any).user?.walletAddress;

      const balance = await blockchainService.getUserBalance(walletAddress);

      res.json({
        success: true,
        data: {
          balance,
          walletAddress,
          timestamp: Date.now()
        }
      });

    } catch (error) {
      logger.error('Get balance error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get balance'
      });
    }
  }
);

/**
 * Deposit funds
 */
router.post('/deposit',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  [
    body('amount').isFloat({ min: 0.001 }),
    body('transactionSignature').isString().isLength({ min: 64, max: 128 }),
    body('mintAddress').optional().isString()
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
      const walletAddress = (req as any).user?.walletAddress;
      const { amount, transactionSignature, mintAddress } = req.body;

      // Check for duplicate transaction
      const duplicateKey = `deposit_tx_${transactionSignature}`;
      if (cache.has(duplicateKey)) {
        return res.status(400).json({
          success: false,
          error: 'Transaction already processed'
        });
      }

      // Process deposit
      const deposit = await blockchainService.processDeposit({
        userId,
        walletAddress,
        amount,
        transactionSignature,
        mintAddress
      });

      // Mark transaction as processed
      cache.setLongTerm(duplicateKey, true, 24); // 24 hours

      await auditLogger.logBusinessEvent('deposit_processed', {
        userId,
        amount,
        transactionSignature,
        walletAddress,
        action: 'process_deposit'
      }, userId);

      res.json({
        success: true,
        data: {
          deposit,
          newBalance: deposit.newBalance
        }
      });

      logger.info(`💰 Deposit processed: ${amount} for user ${userId}`);

    } catch (error) {
      logger.error('Deposit error:', error);

      await auditLogger.logSecurityEvent('deposit_failed', {
        userId: (req as any).user?.userId,
        error: error.message,
        action: 'deposit_failure'
      });

      res.status(400).json({
        success: false,
        error: error.message || 'Deposit failed'
      });
    }
  }
);

/**
 * Withdraw funds
 */
router.post('/withdraw',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  [
    body('amount').isFloat({ min: 0.001 }),
    body('toAddress').isString().isLength({ min: 32, max: 44 }),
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
      const walletAddress = (req as any).user?.walletAddress;
      const { amount, toAddress, signature } = req.body;

      // Rate limiting for withdrawals
      const withdrawKey = `withdrawals_${userId}`;
      const withdrawCount = cache.increment(withdrawKey);
      if (withdrawCount === 1) {
        cache.expire(withdrawKey, 3600); // 1 hour window
      }
      
      if (withdrawCount > 10) { // Max 10 withdrawals per hour
        await auditLogger.logSecurityEvent('withdrawal_rate_limit', {
          userId,
          withdrawCount,
          action: 'rate_limit_exceeded'
        });

        return res.status(429).json({
          success: false,
          error: 'Withdrawal rate limit exceeded'
        });
      }

      // Process withdrawal
      const withdrawal = await blockchainService.processWithdrawal({
        userId,
        fromWallet: walletAddress,
        toWallet: toAddress,
        amount,
        signature
      });

      await auditLogger.logBusinessEvent('withdrawal_processed', {
        userId,
        amount,
        toAddress,
        transactionSignature: withdrawal.transactionSignature,
        action: 'process_withdrawal'
      }, userId);

      res.json({
        success: true,
        data: {
          withdrawal,
          newBalance: withdrawal.newBalance
        }
      });

      logger.info(`💸 Withdrawal processed: ${amount} for user ${userId} to ${toAddress}`);

    } catch (error) {
      logger.error('Withdrawal error:', error);

      await auditLogger.logSecurityEvent('withdrawal_failed', {
        userId: (req as any).user?.userId,
        error: error.message,
        action: 'withdrawal_failure'
      });

      res.status(400).json({
        success: false,
        error: error.message || 'Withdrawal failed'
      });
    }
  }
);

/**
 * Get transaction history
 */
router.get('/transactions',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  [
    query('type').optional().isIn(['deposit', 'withdrawal', 'game_bet', 'game_payout']),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 }),
    query('startDate').optional().isISO8601(),
    query('endDate').optional().isISO8601()
  ],
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;
      const walletAddress = (req as any).user?.walletAddress;
      const {
        type,
        limit = 50,
        offset = 0,
        startDate,
        endDate
      } = req.query;

      const filters = {
        type: type as string,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined
      };

      const transactions = await blockchainService.getTransactionHistory(
        walletAddress,
        filters
      );

      res.json({
        success: true,
        data: {
          transactions,
          pagination: {
            limit: filters.limit,
            offset: filters.offset,
            hasMore: transactions.length === filters.limit
          }
        }
      });

    } catch (error) {
      logger.error('Get transactions error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get transaction history'
      });
    }
  }
);

/**
 * Verify transaction
 */
router.get('/transactions/:signature/verify',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const { signature } = req.params;
      const userId = (req as any).user?.userId;

      const verification = await blockchainService.verifyTransaction(signature);

      await auditLogger.logBusinessEvent('transaction_verified', {
        userId,
        transactionSignature: signature,
        verified: verification.verified,
        action: 'verify_transaction'
      }, userId);

      res.json({
        success: true,
        data: {
          signature,
          verification
        }
      });

    } catch (error) {
      logger.error('Verify transaction error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to verify transaction'
      });
    }
  }
);

/**
 * Request VRF randomness
 */
router.post('/vrf/request',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  [
    body('gameType').isString().isLength({ min: 3, max: 20 }),
    body('seed').isString(),
    body('fee').isString()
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
      const walletAddress = (req as any).user?.walletAddress;
      const { gameType, seed, fee } = req.body;

      // Convert seed to Buffer
      const seedBuffer = Buffer.from(seed, 'hex');

      const vrfRequest = await vrfService.requestRandomness({
        gameType,
        seed: seedBuffer,
        fee,
        playerWallet: walletAddress
      });

      await auditLogger.logBusinessEvent('vrf_requested', {
        userId,
        requestId: vrfRequest.requestId,
        gameType,
        walletAddress,
        action: 'request_vrf'
      }, userId);

      res.json({
        success: true,
        data: {
          requestId: vrfRequest.requestId,
          transactionHash: vrfRequest.transactionHash
        }
      });

      logger.info(`🎲 VRF requested: ${vrfRequest.requestId} for ${gameType} by ${userId}`);

    } catch (error) {
      logger.error('VRF request error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to request VRF'
      });
    }
  }
);

/**
 * Get VRF result
 */
router.get('/vrf/:requestId',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const { requestId } = req.params;
      const userId = (req as any).user?.userId;

      const vrfResult = await vrfService.getResult(requestId);

      res.json({
        success: true,
        data: {
          result: vrfResult
        }
      });

    } catch (error) {
      logger.error('Get VRF result error:', error);

      res.status(404).json({
        success: false,
        error: 'VRF result not found or not yet fulfilled'
      });
    }
  }
);

/**
 * Get network status
 */
router.get('/network/status',
  async (req, res) => {
    try {
      const networkStatus = await blockchainService.getNetworkStatus();

      res.json({
        success: true,
        data: {
          network: networkStatus
        }
      });

    } catch (error) {
      logger.error('Get network status error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get network status'
      });
    }
  }
);

/**
 * Get gas/fee estimates
 */
router.get('/fees',
  async (req, res) => {
    try {
      const feeEstimates = await blockchainService.getFeeEstimates();

      res.json({
        success: true,
        data: {
          fees: feeEstimates
        }
      });

    } catch (error) {
      logger.error('Get fee estimates error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get fee estimates'
      });
    }
  }
);

/**
 * Get user's game state
 */
router.get('/game-state',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;
      const walletAddress = (req as any).user?.walletAddress;

      const gameState = await blockchainService.getUserGameState(walletAddress);

      res.json({
        success: true,
        data: {
          gameState
        }
      });

    } catch (error) {
      logger.error('Get game state error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get game state'
      });
    }
  }
);

/**
 * Submit game round
 */
router.post('/game/round',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  [
    body('gameType').isString().isLength({ min: 3, max: 20 }),
    body('roundId').isString(),
    body('bet').isObject(),
    body('result').isObject(),
    body('vrfRequestId').optional().isString(),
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
      const walletAddress = (req as any).user?.walletAddress;
      const { gameType, roundId, bet, result, vrfRequestId, signature } = req.body;

      // Verify VRF if provided
      if (vrfRequestId) {
        const vrfResult = await vrfService.getResult(vrfRequestId);
        if (!vrfResult.fulfilled) {
          return res.status(400).json({
            success: false,
            error: 'VRF not yet fulfilled'
          });
        }

        // Verify VRF proof
        const isValidProof = await vrfService.verifyVRFProof(
          vrfRequestId,
          vrfResult.randomness,
          vrfResult.proof || ''
        );

        if (!isValidProof) {
          await auditLogger.logSecurityEvent('invalid_vrf_proof', {
            userId,
            vrfRequestId,
            gameType,
            action: 'invalid_vrf'
          });

          return res.status(400).json({
            success: false,
            error: 'Invalid VRF proof'
          });
        }
      }

      // Submit game round to blockchain
      const gameRound = await blockchainService.submitGameRound({
        userId,
        walletAddress,
        gameType,
        roundId,
        bet,
        result,
        vrfRequestId,
        signature
      });

      await auditLogger.logBusinessEvent('game_round_submitted', {
        userId,
        gameType,
        roundId,
        betAmount: bet.amount,
        outcome: result.outcome,
        payout: result.payout,
        vrfRequestId,
        action: 'submit_game_round'
      }, userId);

      res.json({
        success: true,
        data: {
          gameRound
        }
      });

      logger.info(`🎮 Game round submitted: ${roundId} - ${gameType} by ${userId}`);

    } catch (error) {
      logger.error('Submit game round error:', error);

      await auditLogger.logSecurityEvent('game_round_failed', {
        userId: (req as any).user?.userId,
        error: error.message,
        action: 'game_round_failure'
      });

      res.status(400).json({
        success: false,
        error: error.message || 'Failed to submit game round'
      });
    }
  }
);

/**
 * Get blockchain statistics (admin)
 */
router.get('/stats',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  securityMiddleware?.requireRole?.('admin') || ((req, res, next) => next()),
  async (req, res) => {
    try {
      const stats = await blockchainService.getBlockchainStats();

      res.json({
        success: true,
        data: {
          stats
        }
      });

    } catch (error) {
      logger.error('Get blockchain stats error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to get blockchain statistics'
      });
    }
  }
);

/**
 * Emergency pause (admin only)
 */
router.post('/emergency/pause',
  securityMiddleware?.authenticateJWT || ((req, res, next) => next()),
  securityMiddleware?.requireRole?.('admin') || ((req, res, next) => next()),
  [
    body('reason').isString().isLength({ min: 10, max: 500 })
  ],
  async (req, res) => {
    try {
      const adminUserId = (req as any).user?.userId;
      const { reason } = req.body;

      // This would trigger emergency pause in smart contracts
      const pauseResult = await blockchainService.emergencyPause({
        adminUserId,
        reason,
        timestamp: Date.now()
      });

      await auditLogger.logSecurityEvent('emergency_pause_activated', {
        adminUserId,
        reason,
        action: 'emergency_pause'
      });

      res.json({
        success: true,
        data: {
          paused: true,
          reason,
          pausedBy: adminUserId,
          timestamp: Date.now()
        }
      });

      logger.warn(`🚨 Emergency pause activated by admin ${adminUserId}: ${reason}`);

    } catch (error) {
      logger.error('Emergency pause error:', error);

      res.status(500).json({
        success: false,
        error: 'Failed to activate emergency pause'
      });
    }
  }
);

export default router;