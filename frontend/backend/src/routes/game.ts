import express from 'express';
import { body, param, query } from 'express-validator';
import { PublicKey } from '@solana/web3.js';
import { SecurityMiddleware } from '../middleware/SecurityMiddleware';
import { GameEngine } from '../services/GameEngine';
import { BlockchainService } from '../services/BlockchainService';
import { VRFService } from '../services/VRFService';
import { AuditLogger } from '../services/AuditLogger';

const router = express.Router();

// Initialize services (would be injected in production)
let gameEngine: GameEngine;
let blockchainService: BlockchainService;
let vrfService: VRFService;
let auditLogger: AuditLogger;
let securityMiddleware: SecurityMiddleware;

// Service injection endpoint for initialization
router.use((req, res, next) => {
  if (!gameEngine && (req as any).app.locals.services) {
    const services = (req as any).app.locals.services;
    gameEngine = services.gameEngine;
    blockchainService = services.blockchainService;
    vrfService = services.vrfService;
    auditLogger = services.auditLogger;
    securityMiddleware = services.securityMiddleware;
  }
  next();
});

/**
 * GET /api/game/status
 * Get current game status and active rounds
 */
router.get('/status',
  securityMiddleware.authenticateToken(),
  async (req, res) => {
    try {
      const status = await gameEngine.getGameStatus();
      
      await auditLogger.logDataAccessEvent('game_status', 'read', {
        userId: req.user?.id,
        ip: req.ip
      }, req.user?.id);

      res.json({
        success: true,
        data: status
      });
    } catch (error) {
      await auditLogger.logSystemEvent('game_status_error', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: req.user?.id,
        ip: req.ip
      });

      res.status(500).json({
        success: false,
        error: 'Failed to get game status'
      });
    }
  }
);

/**
 * POST /api/game/crash/create
 * Create a new crash game round
 */
router.post('/crash/create',
  securityMiddleware.authenticateToken(),
  securityMiddleware.requirePermission('create_game'),
  securityMiddleware.requireSecurityLevel('enhanced'),
  securityMiddleware.validateInput([
    body('gameType').equals('crash'),
    body('settings.bettingDuration').isInt({ min: 10, max: 300 }),
    body('settings.maxMultiplier').isFloat({ min: 1.01, max: 1000000 }),
    body('settings.houseEdge').isFloat({ min: 0.01, max: 10 })
  ]),
  async (req, res) => {
    try {
      const { gameType, settings } = req.body;

      // Server-side validation of game parameters
      if (!gameEngine.validateGameSettings(gameType, settings)) {
        await auditLogger.logSecurityEvent('invalid_game_settings', {
          gameType,
          settings,
          userId: req.user?.id,
          ip: req.ip
        }, req.user?.id);

        return res.status(400).json({
          success: false,
          error: 'Invalid game settings'
        });
      }

      // Create VRF request for randomness
      const vrfRequest = await vrfService.requestRandomness({
        keyHash: process.env.CHAINLINK_VRF_KEY_HASH!,
        fee: '0.1',
        seed: Buffer.from(`crash_${Date.now()}_${req.user?.id}`),
        gameType: 'crash',
        playerWallet: req.user?.wallet || ''
      });

      // Create game round on blockchain
      const roundId = `crash_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const blockchainResult = await blockchainService.createGameRound(
        roundId,
        gameType,
        vrfRequest.requestId
      );

      // Initialize game round in game engine
      const gameRound = await gameEngine.createCrashRound({
        roundId,
        vrfRequestId: vrfRequest.requestId,
        settings,
        authority: req.user?.id!,
        blockchainTx: blockchainResult.signature
      });

      await auditLogger.logBusinessEvent('crash_game_created', {
        roundId,
        gameType,
        settings,
        vrfRequestId: vrfRequest.requestId,
        blockchainTx: blockchainResult.signature,
        action: 'create_round',
        resource: 'crash_game'
      }, req.user?.id);

      res.json({
        success: true,
        data: {
          roundId,
          vrfRequestId: vrfRequest.requestId,
          blockchainTx: blockchainResult.signature,
          game: gameRound,
          estimatedStartTime: Date.now() + (settings.bettingDuration * 1000)
        }
      });

    } catch (error) {
      await auditLogger.logSystemEvent('crash_game_creation_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: req.user?.id,
        ip: req.ip
      });

      res.status(500).json({
        success: false,
        error: 'Failed to create crash game'
      });
    }
  }
);

/**
 * POST /api/game/crash/:roundId/bet
 * Place a bet in a crash game round
 */
router.post('/crash/:roundId/bet',
  securityMiddleware.authenticateToken(),
  securityMiddleware.requireSecurityLevel('basic'),
  securityMiddleware.validateRiskScore(75),
  securityMiddleware.validateInput([
    param('roundId').isString().isLength({ min: 10, max: 100 }),
    body('amount').isFloat({ min: 0.001, max: 1000 }),
    body('autoCashOut').optional().isFloat({ min: 1.01, max: 1000000 }),
    body('signature').isString().isLength({ min: 50, max: 200 }),
    body('message').isString()
  ]),
  securityMiddleware.verifyWalletSignature(),
  async (req, res) => {
    try {
      const { roundId } = req.params;
      const { amount, autoCashOut, signature } = req.body;

      // Server-side bet validation
      const validation = await gameEngine.validateBet({
        roundId,
        playerId: req.user?.id!,
        playerWallet: req.user?.wallet!,
        amount,
        autoCashOut
      });

      if (!validation.valid) {
        await auditLogger.logSecurityEvent('invalid_bet_attempt', {
          roundId,
          amount,
          autoCashOut,
          reason: validation.reason,
          userId: req.user?.id,
          ip: req.ip
        }, req.user?.id);

        return res.status(400).json({
          success: false,
          error: validation.reason
        });
      }

      // Check player balance and risk limits
      const riskCheck = await gameEngine.checkPlayerRiskLimits(req.user?.id!, amount);
      if (!riskCheck.allowed) {
        await auditLogger.logSecurityEvent('bet_risk_limit_exceeded', {
          roundId,
          amount,
          riskReason: riskCheck.reason,
          userId: req.user?.id,
          ip: req.ip
        }, req.user?.id);

        return res.status(403).json({
          success: false,
          error: riskCheck.reason
        });
      }

      // Place bet on blockchain
      const betId = `bet_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const playerPublicKey = new PublicKey(req.user?.wallet!);
      
      const blockchainResult = await blockchainService.placeBet(
        betId,
        roundId,
        playerPublicKey,
        amount
      );

      // Register bet in game engine
      const bet = await gameEngine.placeBet({
        betId,
        roundId,
        playerId: req.user?.id!,
        playerWallet: req.user?.wallet!,
        amount,
        autoCashOut,
        signature,
        blockchainTx: blockchainResult.signature
      });

      await auditLogger.logBusinessEvent('bet_placed', {
        betId,
        roundId,
        amount,
        autoCashOut,
        blockchainTx: blockchainResult.signature,
        action: 'place_bet',
        resource: 'crash_game'
      }, req.user?.id);

      res.json({
        success: true,
        data: {
          betId,
          blockchainTx: blockchainResult.signature,
          bet,
          timestamp: Date.now()
        }
      });

    } catch (error) {
      await auditLogger.logSystemEvent('bet_placement_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        roundId: req.params.roundId,
        userId: req.user?.id,
        ip: req.ip
      });

      res.status(500).json({
        success: false,
        error: 'Failed to place bet'
      });
    }
  }
);

/**
 * POST /api/game/crash/:roundId/cashout
 * Cash out from a crash game
 */
router.post('/crash/:roundId/cashout',
  securityMiddleware.authenticateToken(),
  securityMiddleware.requireSecurityLevel('basic'),
  securityMiddleware.validateInput([
    param('roundId').isString().isLength({ min: 10, max: 100 }),
    body('betId').isString().isLength({ min: 10, max: 100 }),
    body('signature').isString().isLength({ min: 50, max: 200 }),
    body('message').isString()
  ]),
  securityMiddleware.verifyWalletSignature(),
  async (req, res) => {
    try {
      const { roundId } = req.params;
      const { betId, signature } = req.body;

      // Server-side cashout validation
      const validation = await gameEngine.validateCashout({
        roundId,
        betId,
        playerId: req.user?.id!
      });

      if (!validation.valid) {
        await auditLogger.logSecurityEvent('invalid_cashout_attempt', {
          roundId,
          betId,
          reason: validation.reason,
          userId: req.user?.id,
          ip: req.ip
        }, req.user?.id);

        return res.status(400).json({
          success: false,
          error: validation.reason
        });
      }

      // Get current multiplier for cashout
      const currentMultiplier = await gameEngine.getCurrentMultiplier(roundId);
      if (!currentMultiplier || currentMultiplier < 1.01) {
        return res.status(400).json({
          success: false,
          error: 'Game not in active state'
        });
      }

      // Process cashout on blockchain
      const blockchainResult = await blockchainService.processPayout(
        betId,
        currentMultiplier
      );

      // Process cashout in game engine
      const cashout = await gameEngine.processCashout({
        roundId,
        betId,
        playerId: req.user?.id!,
        multiplier: currentMultiplier,
        signature,
        blockchainTx: blockchainResult.signature
      });

      await auditLogger.logBusinessEvent('cashout_processed', {
        roundId,
        betId,
        multiplier: currentMultiplier,
        amount: cashout.amount,
        profit: cashout.profit,
        blockchainTx: blockchainResult.signature,
        action: 'cashout',
        resource: 'crash_game'
      }, req.user?.id);

      res.json({
        success: true,
        data: {
          cashout,
          multiplier: currentMultiplier,
          blockchainTx: blockchainResult.signature,
          timestamp: Date.now()
        }
      });

    } catch (error) {
      await auditLogger.logSystemEvent('cashout_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        roundId: req.params.roundId,
        betId: req.body.betId,
        userId: req.user?.id,
        ip: req.ip
      });

      res.status(500).json({
        success: false,
        error: 'Failed to process cashout'
      });
    }
  }
);

/**
 * GET /api/game/crash/:roundId
 * Get crash game round details
 */
router.get('/crash/:roundId',
  securityMiddleware.authenticateToken(),
  securityMiddleware.validateInput([
    param('roundId').isString().isLength({ min: 10, max: 100 })
  ]),
  async (req, res) => {
    try {
      const { roundId } = req.params;

      const gameRound = await gameEngine.getGameRound(roundId);
      if (!gameRound) {
        return res.status(404).json({
          success: false,
          error: 'Game round not found'
        });
      }

      // Get player's bets in this round
      const playerBets = await gameEngine.getPlayerBets(roundId, req.user?.id!);

      await auditLogger.logDataAccessEvent('crash_game', 'read', {
        roundId,
        userId: req.user?.id,
        ip: req.ip
      }, req.user?.id);

      res.json({
        success: true,
        data: {
          game: gameRound,
          playerBets,
          timestamp: Date.now()
        }
      });

    } catch (error) {
      await auditLogger.logSystemEvent('game_round_fetch_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        roundId: req.params.roundId,
        userId: req.user?.id,
        ip: req.ip
      });

      res.status(500).json({
        success: false,
        error: 'Failed to get game round'
      });
    }
  }
);

/**
 * GET /api/game/history
 * Get player's game history
 */
router.get('/history',
  securityMiddleware.authenticateToken(),
  securityMiddleware.validateInput([
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 }),
    query('gameType').optional().isString()
  ]),
  async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;
      const gameType = req.query.gameType as string;

      const history = await gameEngine.getPlayerHistory({
        playerId: req.user?.id!,
        limit,
        offset,
        gameType
      });

      await auditLogger.logDataAccessEvent('game_history', 'read', {
        playerId: req.user?.id,
        limit,
        offset,
        gameType,
        ip: req.ip
      }, req.user?.id);

      res.json({
        success: true,
        data: {
          history,
          pagination: {
            limit,
            offset,
            total: history.length
          }
        }
      });

    } catch (error) {
      await auditLogger.logSystemEvent('game_history_fetch_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: req.user?.id,
        ip: req.ip
      });

      res.status(500).json({
        success: false,
        error: 'Failed to get game history'
      });
    }
  }
);

/**
 * GET /api/game/leaderboard
 * Get game leaderboard
 */
router.get('/leaderboard',
  securityMiddleware.authenticateToken(),
  securityMiddleware.validateInput([
    query('period').optional().isIn(['daily', 'weekly', 'monthly', 'all']),
    query('gameType').optional().isString(),
    query('limit').optional().isInt({ min: 1, max: 100 })
  ]),
  async (req, res) => {
    try {
      const period = req.query.period as string || 'weekly';
      const gameType = req.query.gameType as string;
      const limit = parseInt(req.query.limit as string) || 20;

      const leaderboard = await gameEngine.getLeaderboard({
        period,
        gameType,
        limit
      });

      await auditLogger.logDataAccessEvent('leaderboard', 'read', {
        period,
        gameType,
        limit,
        userId: req.user?.id,
        ip: req.ip
      }, req.user?.id);

      res.json({
        success: true,
        data: {
          leaderboard,
          period,
          gameType,
          generatedAt: Date.now()
        }
      });

    } catch (error) {
      await auditLogger.logSystemEvent('leaderboard_fetch_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: req.user?.id,
        ip: req.ip
      });

      res.status(500).json({
        success: false,
        error: 'Failed to get leaderboard'
      });
    }
  }
);

/**
 * POST /api/game/verify-fairness
 * Verify game fairness using VRF proof
 */
router.post('/verify-fairness',
  securityMiddleware.authenticateToken(),
  securityMiddleware.validateInput([
    body('roundId').isString().isLength({ min: 10, max: 100 }),
    body('vrfRequestId').isString().isLength({ min: 10, max: 100 })
  ]),
  async (req, res) => {
    try {
      const { roundId, vrfRequestId } = req.body;

      const verification = await gameEngine.verifyGameFairness({
        roundId,
        vrfRequestId
      });

      await auditLogger.logSecurityEvent('fairness_verification', {
        roundId,
        vrfRequestId,
        verified: verification.verified,
        userId: req.user?.id,
        ip: req.ip
      }, req.user?.id);

      res.json({
        success: true,
        data: verification
      });

    } catch (error) {
      await auditLogger.logSystemEvent('fairness_verification_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        roundId: req.body.roundId,
        userId: req.user?.id,
        ip: req.ip
      });

      res.status(500).json({
        success: false,
        error: 'Failed to verify game fairness'
      });
    }
  }
);

export default router;