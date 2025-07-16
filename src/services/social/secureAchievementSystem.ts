import * as crypto from 'crypto';
import { PublicKey } from '@solana/web3.js';

export interface Achievement {
  id: string;
  name: string;
  description: string;
  category: 'profit' | 'games' | 'streak' | 'social' | 'special' | 'milestone';
  rarity: 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
  icon: string;
  requirements: AchievementRequirement[];
  reward: AchievementReward;
  isSecret: boolean;
  expiresAt?: number;
  maxEarners?: number;
  createdAt: number;
  isActive: boolean;
}

export interface AchievementRequirement {
  type: 'games_played' | 'total_profit' | 'win_streak' | 'single_win' | 'referrals' | 'time_played' | 'specific_game' | 'multiplier' | 'loss_streak_recovery';
  gameType?: string;
  value: number;
  operator: '=' | '>' | '>=' | '<' | '<=' | 'between';
  timeframe?: '24h' | '7d' | '30d' | 'all';
  metadata?: Record<string, any>;
}

export interface AchievementReward {
  type: 'tokens' | 'nft' | 'badge' | 'title' | 'multiplier_boost' | 'fee_reduction';
  amount?: number;
  duration?: number; // For temporary rewards
  metadata?: Record<string, any>;
}

export interface PlayerAchievement {
  achievementId: string;
  walletAddress: string;
  earnedAt: number;
  blockHeight?: number;
  transactionId?: string;
  gameData?: Record<string, any>;
  verified: boolean;
  revoked: boolean;
  revokedReason?: string;
  revokedAt?: number;
}

export interface AchievementProgress {
  achievementId: string;
  walletAddress: string;
  currentProgress: Record<string, number>;
  percentage: number;
  lastUpdated: number;
  estimatedCompletion?: number;
}

export interface ManipulationDetection {
  detected: boolean;
  confidence: number; // 0-100
  reason: string;
  patterns: ManipulationPattern[];
  riskScore: number;
  blocked: boolean;
}

export interface ManipulationPattern {
  type: 'rapid_fire' | 'statistical_anomaly' | 'timing_manipulation' | 'multi_account' | 'bot_behavior' | 'impossible_results';
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  evidence: any;
  timestamp: number;
}

export interface GameValidation {
  transactionId: string;
  blockHeight: number;
  timestamp: number;
  gameType: string;
  result: any;
  isValid: boolean;
  validationErrors: string[];
}

export interface PlayerBehaviorProfile {
  walletAddress: string;
  gamePatterns: Map<string, GamePattern>;
  suspiciousActivities: ManipulationPattern[];
  riskScore: number;
  lastAnalyzed: number;
  flagged: boolean;
  verificationLevel: 'unverified' | 'basic' | 'enhanced' | 'trusted';
}

export interface GamePattern {
  gameType: string;
  averageTimeBetweenGames: number;
  averageWager: number;
  winRate: number;
  preferredTimes: number[];
  gameCount: number;
  lastPlayed: number;
  statisticalProfile: StatisticalProfile;
}

export interface StatisticalProfile {
  meanWinAmount: number;
  stdDevWinAmount: number;
  winStreakDistribution: number[];
  lossStreakDistribution: number[];
  wagerProgression: number[];
  timingVariance: number;
  multiplierChoices: Map<number, number>;
}

export class SecureAchievementSystem {
  private achievements = new Map<string, Achievement>();
  private playerAchievements = new Map<string, PlayerAchievement[]>();
  private achievementProgress = new Map<string, AchievementProgress[]>();
  private playerProfiles = new Map<string, PlayerBehaviorProfile>();
  private validationCache = new Map<string, GameValidation>();
  private suspiciousPlayers = new Set<string>();
  private blockedPlayers = new Set<string>();
  
  private readonly RAPID_FIRE_THRESHOLD = 5000; // 5 seconds
  private readonly MAX_RAPID_GAMES = 10;
  private readonly STATISTICAL_CONFIDENCE = 99.5; // 99.5%
  private readonly BOT_DETECTION_THRESHOLD = 85; // 85% confidence

  constructor() {
    this.initializeDefaultAchievements();
    this.startBehaviorAnalysis();
  }

  // Validate achievement with comprehensive fraud protection
  async validateAchievement(
    walletAddress: string,
    achievementId: string,
    gameData: any
  ): Promise<{ valid: boolean; reason?: string; confidence: number }> {
    try {
      console.log(`🏆 Validating achievement ${achievementId} for ${walletAddress.substring(0, 8)}...`);

      // Check if player is blocked
      if (this.blockedPlayers.has(walletAddress)) {
        return { valid: false, reason: 'Player is blocked for suspicious activity', confidence: 100 };
      }

      // Get achievement definition
      const achievement = this.achievements.get(achievementId);
      if (!achievement) {
        return { valid: false, reason: 'Achievement not found', confidence: 100 };
      }

      if (!achievement.isActive) {
        return { valid: false, reason: 'Achievement is inactive', confidence: 100 };
      }

      // Check if already earned
      const alreadyEarned = await this.hasAchievement(walletAddress, achievementId);
      if (alreadyEarned) {
        return { valid: false, reason: 'Achievement already earned', confidence: 100 };
      }

      // Check maximum earners limit
      if (achievement.maxEarners) {
        const currentEarners = await this.getAchievementEarnerCount(achievementId);
        if (currentEarners >= achievement.maxEarners) {
          return { valid: false, reason: 'Maximum earners limit reached', confidence: 100 };
        }
      }

      // Check expiration
      if (achievement.expiresAt && Date.now() > achievement.expiresAt) {
        return { valid: false, reason: 'Achievement has expired', confidence: 100 };
      }

      // Comprehensive manipulation detection
      const manipulationCheck = await this.detectManipulation(walletAddress, gameData, achievement);
      if (manipulationCheck.detected) {
        await this.flagSuspiciousActivity(walletAddress, manipulationCheck);
        return { 
          valid: false, 
          reason: manipulationCheck.reason, 
          confidence: manipulationCheck.confidence 
        };
      }

      // Verify game data authenticity
      const gameValidation = await this.validateGameData(gameData);
      if (!gameValidation.isValid) {
        return { 
          valid: false, 
          reason: `Game validation failed: ${gameValidation.validationErrors.join(', ')}`, 
          confidence: 95 
        };
      }

      // Check achievement requirements
      const requirementsMet = await this.checkAchievementRequirements(
        walletAddress, 
        achievement, 
        gameValidation
      );
      
      if (!requirementsMet.met) {
        return { 
          valid: false, 
          reason: `Requirements not met: ${requirementsMet.reason}`, 
          confidence: 90 
        };
      }

      // Update player behavior profile
      await this.updatePlayerProfile(walletAddress, gameData);

      console.log(`✅ Achievement validation successful: ${achievementId}`);
      return { valid: true, confidence: 100 };

    } catch (error) {
      console.error('Achievement validation error:', error);
      return { valid: false, reason: 'Validation system error', confidence: 0 };
    }
  }

  // Comprehensive manipulation detection
  private async detectManipulation(
    walletAddress: string,
    gameData: any,
    achievement: Achievement
  ): Promise<ManipulationDetection> {
    const patterns: ManipulationPattern[] = [];
    let totalRiskScore = 0;
    let maxConfidence = 0;

    // 1. Rapid-fire detection
    const rapidFireCheck = await this.checkRapidFire(walletAddress, gameData);
    if (rapidFireCheck.detected) {
      patterns.push(rapidFireCheck);
      totalRiskScore += 30;
      maxConfidence = Math.max(maxConfidence, 85);
    }

    // 2. Statistical anomaly detection
    const statisticalCheck = await this.checkStatisticalAnomalies(walletAddress, gameData);
    if (statisticalCheck.detected) {
      patterns.push(statisticalCheck);
      totalRiskScore += 40;
      maxConfidence = Math.max(maxConfidence, 95);
    }

    // 3. Timing manipulation detection
    const timingCheck = await this.checkTimingManipulation(walletAddress, gameData);
    if (timingCheck.detected) {
      patterns.push(timingCheck);
      totalRiskScore += 25;
      maxConfidence = Math.max(maxConfidence, 80);
    }

    // 4. Bot behavior detection
    const botCheck = await this.detectBotBehavior(walletAddress, gameData);
    if (botCheck.detected) {
      patterns.push(botCheck);
      totalRiskScore += 50;
      maxConfidence = Math.max(maxConfidence, 90);
    }

    // 5. Multi-account detection
    const multiAccountCheck = await this.detectMultiAccount(walletAddress, gameData);
    if (multiAccountCheck.detected) {
      patterns.push(multiAccountCheck);
      totalRiskScore += 35;
      maxConfidence = Math.max(maxConfidence, 75);
    }

    // 6. Impossible results detection
    const impossibleCheck = await this.checkImpossibleResults(gameData, achievement);
    if (impossibleCheck.detected) {
      patterns.push(impossibleCheck);
      totalRiskScore += 60;
      maxConfidence = Math.max(maxConfidence, 98);
    }

    const detected = patterns.length > 0;
    const shouldBlock = totalRiskScore >= 70 || maxConfidence >= this.BOT_DETECTION_THRESHOLD;

    if (shouldBlock) {
      this.blockedPlayers.add(walletAddress);
    }

    return {
      detected,
      confidence: maxConfidence,
      reason: detected ? `Manipulation detected: ${patterns.map(p => p.type).join(', ')}` : '',
      patterns,
      riskScore: totalRiskScore,
      blocked: shouldBlock
    };
  }

  private async checkRapidFire(walletAddress: string, gameData: any): Promise<ManipulationPattern> {
    const recentGames = await this.getRecentGames(walletAddress, 50);
    const now = Date.now();
    
    // Count games in rapid succession
    let rapidCount = 0;
    let minInterval = Infinity;
    
    for (let i = 1; i < recentGames.length; i++) {
      const interval = recentGames[i-1].timestamp - recentGames[i].timestamp;
      if (interval < this.RAPID_FIRE_THRESHOLD) {
        rapidCount++;
      }
      minInterval = Math.min(minInterval, interval);
    }

    const detected = rapidCount >= this.MAX_RAPID_GAMES || minInterval < 1000; // Less than 1 second

    return {
      type: 'rapid_fire',
      description: detected ? 
        `${rapidCount} rapid-fire games detected (min interval: ${minInterval}ms)` : 
        'No rapid-fire pattern detected',
      severity: detected ? (minInterval < 500 ? 'critical' : 'high') : 'low',
      evidence: { rapidCount, minInterval, threshold: this.RAPID_FIRE_THRESHOLD },
      timestamp: now,
      detected
    } as ManipulationPattern & { detected: boolean };
  }

  private async checkStatisticalAnomalies(walletAddress: string, gameData: any): Promise<ManipulationPattern> {
    const playerProfile = await this.getPlayerProfile(walletAddress);
    const gamePattern = playerProfile.gamePatterns.get(gameData.gameType);
    
    if (!gamePattern || gamePattern.gameCount < 20) {
      return {
        type: 'statistical_anomaly',
        description: 'Insufficient data for statistical analysis',
        severity: 'low',
        evidence: { gameCount: gamePattern?.gameCount || 0 },
        timestamp: Date.now(),
        detected: false
      } as ManipulationPattern & { detected: boolean };
    }

    const anomalies: string[] = [];
    let anomalyScore = 0;

    // Check win rate anomaly
    const expectedWinRate = this.getExpectedWinRate(gameData.gameType);
    const actualWinRate = gamePattern.winRate;
    const winRateDeviation = Math.abs(actualWinRate - expectedWinRate);
    const winRateZScore = winRateDeviation * Math.sqrt(gamePattern.gameCount);

    if (winRateZScore > 3.29) { // 99.9% confidence
      anomalies.push(`Win rate: ${(actualWinRate * 100).toFixed(1)}% vs expected ${(expectedWinRate * 100).toFixed(1)}%`);
      anomalyScore += 40;
    }

    // Check wager pattern anomaly
    const wagerVariance = this.calculateWagerVariance(playerProfile, gameData);
    if (wagerVariance.suspicious) {
      anomalies.push('Suspicious wager progression pattern');
      anomalyScore += 20;
    }

    // Check timing pattern anomaly
    const timingVariance = gamePattern.timingVariance;
    if (timingVariance < 0.1) { // Too consistent
      anomalies.push('Unrealistically consistent timing');
      anomalyScore += 30;
    }

    const detected = anomalies.length > 0 && anomalyScore >= 30;

    return {
      type: 'statistical_anomaly',
      description: detected ? anomalies.join('; ') : 'No statistical anomalies detected',
      severity: anomalyScore >= 50 ? 'high' : anomalyScore >= 30 ? 'medium' : 'low',
      evidence: { 
        anomalies, 
        anomalyScore, 
        winRateZScore, 
        timingVariance,
        gameCount: gamePattern.gameCount
      },
      timestamp: Date.now(),
      detected
    } as ManipulationPattern & { detected: boolean };
  }

  private async checkTimingManipulation(walletAddress: string, gameData: any): Promise<ManipulationPattern> {
    const recentGames = await this.getRecentGames(walletAddress, 20);
    
    if (recentGames.length < 5) {
      return {
        type: 'timing_manipulation',
        description: 'Insufficient games for timing analysis',
        severity: 'low',
        evidence: { gameCount: recentGames.length },
        timestamp: Date.now(),
        detected: false
      } as ManipulationPattern & { detected: boolean };
    }

    // Check for synchronized timing patterns
    const intervals = [];
    for (let i = 1; i < recentGames.length; i++) {
      intervals.push(recentGames[i-1].timestamp - recentGames[i].timestamp);
    }

    // Check if intervals are suspiciously regular
    const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const variance = intervals.reduce((sum, interval) => sum + Math.pow(interval - mean, 2), 0) / intervals.length;
    const stdDev = Math.sqrt(variance);
    const coefficientOfVariation = stdDev / mean;

    // Check for transaction timing around block times
    const blockAlignmentSuspicious = this.checkBlockAlignment(recentGames);

    const detected = coefficientOfVariation < 0.1 || blockAlignmentSuspicious.suspicious;

    return {
      type: 'timing_manipulation',
      description: detected ? 
        'Suspicious timing patterns detected' : 
        'No timing manipulation detected',
      severity: detected ? 'medium' : 'low',
      evidence: { 
        coefficientOfVariation, 
        blockAlignment: blockAlignmentSuspicious,
        intervalStats: { mean, stdDev }
      },
      timestamp: Date.now(),
      detected
    } as ManipulationPattern & { detected: boolean };
  }

  private async detectBotBehavior(walletAddress: string, gameData: any): Promise<ManipulationPattern> {
    const playerProfile = await this.getPlayerProfile(walletAddress);
    const gamePattern = playerProfile.gamePatterns.get(gameData.gameType);
    
    if (!gamePattern) {
      return {
        type: 'bot_behavior',
        description: 'No game pattern data available',
        severity: 'low',
        evidence: {},
        timestamp: Date.now(),
        detected: false
      } as ManipulationPattern & { detected: boolean };
    }

    const botIndicators: string[] = [];
    let botScore = 0;

    // Check for perfectly predictable patterns
    if (gamePattern.timingVariance < 0.05) {
      botIndicators.push('Extremely consistent timing');
      botScore += 25;
    }

    // Check for mathematical wager progressions
    const wagerProgression = gamePattern.statisticalProfile.wagerProgression;
    if (this.isGeometricProgression(wagerProgression)) {
      botIndicators.push('Mathematical wager progression');
      botScore += 30;
    }

    // Check for inhuman reaction times
    const avgTimeBetweenGames = gamePattern.averageTimeBetweenGames;
    if (avgTimeBetweenGames < 2000 && avgTimeBetweenGames > 1800) { // Too consistent
      botIndicators.push('Inhuman consistency in game timing');
      botScore += 20;
    }

    // Check for lack of variance in multiplier choices (for games like crash)
    const multiplierChoices = gamePattern.statisticalProfile.multiplierChoices;
    if (multiplierChoices.size === 1 && gamePattern.gameCount > 20) {
      botIndicators.push('No variance in multiplier choices');
      botScore += 25;
    }

    const detected = botScore >= this.BOT_DETECTION_THRESHOLD;

    return {
      type: 'bot_behavior',
      description: detected ? 
        `Bot behavior detected: ${botIndicators.join(', ')}` : 
        'No bot behavior detected',
      severity: detected ? 'high' : 'low',
      evidence: { 
        botIndicators, 
        botScore, 
        timingVariance: gamePattern.timingVariance,
        gameCount: gamePattern.gameCount
      },
      timestamp: Date.now(),
      detected
    } as ManipulationPattern & { detected: boolean };
  }

  private async detectMultiAccount(walletAddress: string, gameData: any): Promise<ManipulationPattern> {
    // Simplified multi-account detection
    // In production, this would analyze device fingerprints, IP addresses, etc.
    
    const similarProfiles = this.findSimilarProfiles(walletAddress);
    const detected = similarProfiles.length > 0;

    return {
      type: 'multi_account',
      description: detected ? 
        `Detected ${similarProfiles.length} similar accounts` : 
        'No multi-account activity detected',
      severity: detected ? 'medium' : 'low',
      evidence: { similarAccounts: similarProfiles.length },
      timestamp: Date.now(),
      detected
    } as ManipulationPattern & { detected: boolean };
  }

  private async checkImpossibleResults(gameData: any, achievement: Achievement): Promise<ManipulationPattern> {
    const impossibilities: string[] = [];
    
    // Check if the game result could mathematically achieve the achievement
    for (const requirement of achievement.requirements) {
      if (requirement.type === 'single_win' && gameData.profit) {
        if (gameData.profit > gameData.wager * this.getMaxMultiplier(gameData.gameType)) {
          impossibilities.push('Profit exceeds maximum possible multiplier');
        }
      }
      
      if (requirement.type === 'multiplier' && gameData.multiplier) {
        if (gameData.multiplier > this.getMaxMultiplier(gameData.gameType)) {
          impossibilities.push(`Multiplier ${gameData.multiplier} exceeds maximum for ${gameData.gameType}`);
        }
      }
    }

    const detected = impossibilities.length > 0;

    return {
      type: 'impossible_results',
      description: detected ? impossibilities.join('; ') : 'No impossible results detected',
      severity: detected ? 'critical' : 'low',
      evidence: { impossibilities },
      timestamp: Date.now(),
      detected
    } as ManipulationPattern & { detected: boolean };
  }

  // Game data validation
  private async validateGameData(gameData: any): Promise<GameValidation> {
    const validation: GameValidation = {
      transactionId: gameData.transactionId,
      blockHeight: gameData.blockHeight || 0,
      timestamp: gameData.timestamp || Date.now(),
      gameType: gameData.gameType,
      result: gameData,
      isValid: true,
      validationErrors: []
    };

    // Check required fields
    if (!gameData.transactionId) {
      validation.validationErrors.push('Missing transaction ID');
    }

    if (!gameData.gameType) {
      validation.validationErrors.push('Missing game type');
    }

    if (typeof gameData.profit !== 'number') {
      validation.validationErrors.push('Invalid profit value');
    }

    if (typeof gameData.wager !== 'number' || gameData.wager <= 0) {
      validation.validationErrors.push('Invalid wager value');
    }

    // Validate timestamp (within last 24 hours)
    const timeDiff = Date.now() - validation.timestamp;
    if (timeDiff > 24 * 60 * 60 * 1000 || timeDiff < 0) {
      validation.validationErrors.push('Invalid timestamp');
    }

    // Game-specific validation
    switch (gameData.gameType) {
      case 'dice':
        if (!this.validateDiceGame(gameData)) {
          validation.validationErrors.push('Invalid dice game data');
        }
        break;
      case 'mines':
        if (!this.validateMinesGame(gameData)) {
          validation.validationErrors.push('Invalid mines game data');
        }
        break;
      case 'crash':
        if (!this.validateCrashGame(gameData)) {
          validation.validationErrors.push('Invalid crash game data');
        }
        break;
    }

    // Check blockchain transaction
    const blockchainValid = await this.verifyBlockchainTransaction(gameData.transactionId);
    if (!blockchainValid) {
      validation.validationErrors.push('Blockchain verification failed');
    }

    validation.isValid = validation.validationErrors.length === 0;
    return validation;
  }

  private validateDiceGame(gameData: any): boolean {
    return gameData.targetNumber && 
           gameData.targetNumber >= 1 && 
           gameData.targetNumber <= 100 &&
           gameData.rollResult &&
           gameData.rollResult >= 1 &&
           gameData.rollResult <= 100;
  }

  private validateMinesGame(gameData: any): boolean {
    return gameData.minesCount &&
           gameData.minesCount >= 1 &&
           gameData.minesCount <= 24 &&
           gameData.cellsRevealed &&
           Array.isArray(gameData.cellsRevealed);
  }

  private validateCrashGame(gameData: any): boolean {
    return gameData.crashPoint &&
           gameData.crashPoint >= 1 &&
           gameData.cashOutPoint &&
           gameData.cashOutPoint >= 1 &&
           gameData.cashOutPoint <= gameData.crashPoint;
  }

  // Achievement requirement checking
  private async checkAchievementRequirements(
    walletAddress: string,
    achievement: Achievement,
    gameValidation: GameValidation
  ): Promise<{ met: boolean; reason?: string }> {
    try {
      for (const requirement of achievement.requirements) {
        const requirementMet = await this.checkSingleRequirement(
          walletAddress,
          requirement,
          gameValidation
        );
        
        if (!requirementMet.met) {
          return requirementMet;
        }
      }
      
      return { met: true };
    } catch (error) {
      console.error('Error checking achievement requirements:', error);
      return { met: false, reason: 'Requirement validation error' };
    }
  }

  private async checkSingleRequirement(
    walletAddress: string,
    requirement: AchievementRequirement,
    gameValidation: GameValidation
  ): Promise<{ met: boolean; reason?: string }> {
    const playerStats = await this.getPlayerStats(walletAddress, requirement.timeframe);
    
    switch (requirement.type) {
      case 'games_played':
        const gamesPlayed = requirement.gameType ? 
          playerStats.gamesByType.get(requirement.gameType) || 0 : 
          playerStats.totalGames;
        return this.checkRequirementValue(gamesPlayed, requirement);
        
      case 'total_profit':
        const totalProfit = requirement.gameType ?
          playerStats.profitByType.get(requirement.gameType) || 0 :
          playerStats.totalProfit;
        return this.checkRequirementValue(totalProfit, requirement);
        
      case 'single_win':
        const singleWin = gameValidation.result.profit || 0;
        return this.checkRequirementValue(singleWin, requirement);
        
      case 'win_streak':
        const winStreak = playerStats.currentWinStreak;
        return this.checkRequirementValue(winStreak, requirement);
        
      case 'multiplier':
        const multiplier = gameValidation.result.multiplier || 1;
        return this.checkRequirementValue(multiplier, requirement);
        
      default:
        return { met: false, reason: `Unknown requirement type: ${requirement.type}` };
    }
  }

  private checkRequirementValue(
    value: number,
    requirement: AchievementRequirement
  ): { met: boolean; reason?: string } {
    switch (requirement.operator) {
      case '=':
        return { 
          met: value === requirement.value,
          reason: value !== requirement.value ? `Value ${value} does not equal ${requirement.value}` : undefined
        };
      case '>':
        return { 
          met: value > requirement.value,
          reason: value <= requirement.value ? `Value ${value} not greater than ${requirement.value}` : undefined
        };
      case '>=':
        return { 
          met: value >= requirement.value,
          reason: value < requirement.value ? `Value ${value} not greater than or equal to ${requirement.value}` : undefined
        };
      case '<':
        return { 
          met: value < requirement.value,
          reason: value >= requirement.value ? `Value ${value} not less than ${requirement.value}` : undefined
        };
      case '<=':
        return { 
          met: value <= requirement.value,
          reason: value > requirement.value ? `Value ${value} not less than or equal to ${requirement.value}` : undefined
        };
      default:
        return { met: false, reason: `Unknown operator: ${requirement.operator}` };
    }
  }

  // Award achievement
  async awardAchievement(
    walletAddress: string,
    achievementId: string,
    gameData: any
  ): Promise<boolean> {
    try {
      const playerAchievement: PlayerAchievement = {
        achievementId,
        walletAddress,
        earnedAt: Date.now(),
        blockHeight: gameData.blockHeight,
        transactionId: gameData.transactionId,
        gameData,
        verified: true,
        revoked: false
      };

      const playerAchievements = this.playerAchievements.get(walletAddress) || [];
      playerAchievements.push(playerAchievement);
      this.playerAchievements.set(walletAddress, playerAchievements);

      // Award rewards
      const achievement = this.achievements.get(achievementId);
      if (achievement) {
        await this.awardRewards(walletAddress, achievement.reward);
      }

      console.log(`🏆 Achievement awarded: ${achievementId} to ${walletAddress.substring(0, 8)}...`);
      return true;
    } catch (error) {
      console.error('Failed to award achievement:', error);
      return false;
    }
  }

  // Helper methods
  private async getRecentGames(walletAddress: string, limit: number): Promise<any[]> {
    // In production, query actual game history
    return Array.from({ length: Math.min(limit, 20) }, (_, i) => ({
      timestamp: Date.now() - (i * 10000), // 10 seconds apart
      gameType: 'dice',
      profit: Math.random() * 10 - 5,
      wager: 1
    }));
  }

  private async getPlayerProfile(walletAddress: string): Promise<PlayerBehaviorProfile> {
    let profile = this.playerProfiles.get(walletAddress);
    
    if (!profile) {
      profile = {
        walletAddress,
        gamePatterns: new Map(),
        suspiciousActivities: [],
        riskScore: 0,
        lastAnalyzed: Date.now(),
        flagged: false,
        verificationLevel: 'unverified'
      };
      this.playerProfiles.set(walletAddress, profile);
    }
    
    return profile;
  }

  private async updatePlayerProfile(walletAddress: string, gameData: any): Promise<void> {
    const profile = await this.getPlayerProfile(walletAddress);
    let gamePattern = profile.gamePatterns.get(gameData.gameType);
    
    if (!gamePattern) {
      gamePattern = {
        gameType: gameData.gameType,
        averageTimeBetweenGames: 0,
        averageWager: 0,
        winRate: 0,
        preferredTimes: [],
        gameCount: 0,
        lastPlayed: 0,
        statisticalProfile: {
          meanWinAmount: 0,
          stdDevWinAmount: 0,
          winStreakDistribution: [],
          lossStreakDistribution: [],
          wagerProgression: [],
          timingVariance: 0,
          multiplierChoices: new Map()
        }
      };
    }
    
    // Update pattern
    gamePattern.gameCount++;
    gamePattern.lastPlayed = Date.now();
    gamePattern.averageWager = (gamePattern.averageWager * (gamePattern.gameCount - 1) + gameData.wager) / gamePattern.gameCount;
    
    profile.gamePatterns.set(gameData.gameType, gamePattern);
    profile.lastAnalyzed = Date.now();
  }

  private getExpectedWinRate(gameType: string): number {
    const expectedRates = {
      'dice': 0.495,
      'mines': 0.97,
      'crash': 0.99,
      'trading': 0.50
    };
    return expectedRates[gameType] || 0.5;
  }

  private getMaxMultiplier(gameType: string): number {
    const maxMultipliers = {
      'dice': 99,
      'mines': 24,
      'crash': 1000,
      'trading': 100
    };
    return maxMultipliers[gameType] || 10;
  }

  private calculateWagerVariance(profile: PlayerBehaviorProfile, gameData: any): { suspicious: boolean; reason?: string } {
    // Simplified wager variance check
    return { suspicious: false };
  }

  private checkBlockAlignment(games: any[]): { suspicious: boolean; reason?: string } {
    // Check if transactions are suspiciously aligned with block times
    return { suspicious: false };
  }

  private isGeometricProgression(progression: number[]): boolean {
    if (progression.length < 3) return false;
    
    const ratios = [];
    for (let i = 1; i < progression.length; i++) {
      if (progression[i-1] === 0) return false;
      ratios.push(progression[i] / progression[i-1]);
    }
    
    const firstRatio = ratios[0];
    return ratios.every(ratio => Math.abs(ratio - firstRatio) < 0.01);
  }

  private findSimilarProfiles(walletAddress: string): string[] {
    // Simplified similar profile detection
    return [];
  }

  private async verifyBlockchainTransaction(transactionId: string): Promise<boolean> {
    // Simplified blockchain verification
    return transactionId && transactionId.length >= 32;
  }

  private async getPlayerStats(walletAddress: string, timeframe?: string): Promise<any> {
    // Mock player stats
    return {
      totalGames: 50,
      totalProfit: 25.5,
      currentWinStreak: 5,
      gamesByType: new Map([['dice', 30], ['mines', 20]]),
      profitByType: new Map([['dice', 15.5], ['mines', 10]])
    };
  }

  private async hasAchievement(walletAddress: string, achievementId: string): Promise<boolean> {
    const achievements = this.playerAchievements.get(walletAddress) || [];
    return achievements.some(a => a.achievementId === achievementId && !a.revoked);
  }

  private async getAchievementEarnerCount(achievementId: string): Promise<number> {
    let count = 0;
    for (const achievements of this.playerAchievements.values()) {
      if (achievements.some(a => a.achievementId === achievementId && !a.revoked)) {
        count++;
      }
    }
    return count;
  }

  private async awardRewards(walletAddress: string, reward: AchievementReward): Promise<void> {
    console.log(`🎁 Awarding reward: ${reward.type} to ${walletAddress.substring(0, 8)}...`);
    // In production, implement actual reward distribution
  }

  private async flagSuspiciousActivity(walletAddress: string, detection: ManipulationDetection): Promise<void> {
    this.suspiciousPlayers.add(walletAddress);
    const profile = await this.getPlayerProfile(walletAddress);
    profile.suspiciousActivities.push(...detection.patterns);
    profile.riskScore = Math.min(100, profile.riskScore + detection.riskScore);
    profile.flagged = true;
    
    console.log(`🚨 Suspicious activity flagged for ${walletAddress.substring(0, 8)}...: ${detection.reason}`);
  }

  // Initialize default achievements
  private initializeDefaultAchievements(): void {
    const defaultAchievements: Achievement[] = [
      {
        id: 'first_win',
        name: 'First Victory',
        description: 'Win your first game',
        category: 'milestone',
        rarity: 'common',
        icon: '🏆',
        requirements: [
          { type: 'single_win', value: 0, operator: '>' }
        ],
        reward: { type: 'tokens', amount: 1 },
        isSecret: false,
        createdAt: Date.now(),
        isActive: true
      },
      {
        id: 'profit_100',
        name: 'Centurion',
        description: 'Reach 100 SOL total profit',
        category: 'profit',
        rarity: 'rare',
        icon: '💯',
        requirements: [
          { type: 'total_profit', value: 100, operator: '>=' }
        ],
        reward: { type: 'badge', amount: 1 },
        isSecret: false,
        createdAt: Date.now(),
        isActive: true
      },
      {
        id: 'streak_10',
        name: 'Hot Streak',
        description: 'Win 10 games in a row',
        category: 'streak',
        rarity: 'epic',
        icon: '🔥',
        requirements: [
          { type: 'win_streak', value: 10, operator: '>=' }
        ],
        reward: { type: 'multiplier_boost', amount: 1.1, duration: 3600000 },
        isSecret: false,
        createdAt: Date.now(),
        isActive: true
      }
    ];

    defaultAchievements.forEach(achievement => {
      this.achievements.set(achievement.id, achievement);
    });

    console.log(`🏆 Achievement system initialized with ${defaultAchievements.length} achievements`);
  }

  // Automated behavior analysis
  private startBehaviorAnalysis(): void {
    setInterval(() => {
      this.analyzeBehaviorPatterns();
    }, 60000); // Every minute
  }

  private analyzeBehaviorPatterns(): void {
    // Periodic analysis of player behavior patterns
    for (const [walletAddress, profile] of this.playerProfiles.entries()) {
      if (profile.suspiciousActivities.length >= 3) {
        console.log(`⚠️ Multiple suspicious activities detected for ${walletAddress.substring(0, 8)}...`);
      }
    }
  }

  // Public getters
  getAchievement(id: string): Achievement | null {
    return this.achievements.get(id) || null;
  }

  getPlayerAchievements(walletAddress: string): PlayerAchievement[] {
    return this.playerAchievements.get(walletAddress) || [];
  }

  isPlayerBlocked(walletAddress: string): boolean {
    return this.blockedPlayers.has(walletAddress);
  }

  getPlayerRiskScore(walletAddress: string): number {
    const profile = this.playerProfiles.get(walletAddress);
    return profile?.riskScore || 0;
  }
}

export default SecureAchievementSystem;