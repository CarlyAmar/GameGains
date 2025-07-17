import * as crypto from 'crypto';
import { PublicKey } from '@solana/web3.js';
import * as base58 from 'bs58';

export interface GameResult {
  transactionId: string;
  gameType: 'dice' | 'mines' | 'crash' | 'trading' | 'vault';
  profit: number;
  wager: number;
  multiplier: number;
  timestamp: number;
  blockHeight: number;
  signature: string;
  isWin: boolean;
  gameData: Record<string, any>;
}

export interface LeaderboardEntry {
  hashedAddress: string;
  anonymizedId: string;
  displayName?: string;
  totalProfit: number;
  totalWager: number;
  gameCount: number;
  winRate: number;
  avgMultiplier: number;
  level: number;
  rank: number;
  createdAt: number;
  lastActiveAt: number;
  achievements: string[];
  tier: 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';
}

export interface PublicLeaderboardEntry {
  rank: number;
  anonymizedId: string;
  displayName: string;
  totalProfit: number;
  gameCount: number;
  winRate: number;
  level: number;
  tier: string;
  createdAt: number;
  achievements: Achievement[];
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  earnedAt: number;
}

export interface PrivatePlayerStats {
  walletAddress: string;
  totalProfit: number;
  totalWager: number;
  gameCount: number;
  winRate: number;
  favoriteGame: string;
  longestStreak: number;
  biggestWin: number;
  totalPlayTime: number;
  referralCount: number;
  commissionEarned: number;
  privacyLevel: 'public' | 'anonymous' | 'private';
}

export interface LeaderboardCategory {
  id: string;
  name: string;
  description: string;
  gameTypes: string[];
  sortBy: 'profit' | 'winRate' | 'gameCount' | 'avgMultiplier';
  timeframe: '24h' | '7d' | '30d' | 'all';
  minGames: number;
  maxEntries: number;
}

export interface PlayerPrivacySettings {
  walletAddress: string;
  showOnLeaderboard: boolean;
  allowDisplayName: boolean;
  showStats: boolean;
  showAchievements: boolean;
  showGameHistory: boolean;
  allowReferrals: boolean;
  dataRetentionDays: number;
  consentGiven: boolean;
  consentDate: number;
  optOutDate?: number;
}

export interface StatisticalValidation {
  expectedWinRate: number;
  actualWinRate: number;
  deviation: number;
  sampleSize: number;
  pValue: number;
  isSuspicious: boolean;
  confidenceLevel: number;
}

export class SecureLeaderboardService {
  private encryptionKey: string;
  private playerStats = new Map<string, PrivatePlayerStats>();
  private leaderboardEntries = new Map<string, LeaderboardEntry>();
  private privacySettings = new Map<string, PlayerPrivacySettings>();
  private anonymizedIds = new Map<string, string>();
  private suspiciousActivity = new Map<string, number>();
  private gameValidationCache = new Map<string, boolean>();
  
  private readonly SALT = 'secure_leaderboard_2024';
  private readonly PRIVACY_RETENTION_DAYS = 90;
  private readonly MIN_GAMES_FOR_STATS = 10;

  constructor(encryptionKey?: string) {
    this.encryptionKey = encryptionKey || this.generateEncryptionKey();
    this.initializeDefaultCategories();
    this.startPrivacyCleanupTask();
  }

  private generateEncryptionKey(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  // Update player stats with complete privacy protection
  async updatePlayerStats(
    walletAddress: string,
    gameResult: GameResult
  ): Promise<void> {
    try {
      console.log(`📊 Updating player stats for wallet: ${walletAddress.substring(0, 8)}...`);
      
      // Validate game result authenticity
      const validationResult = await this.validateGameResult(gameResult);
      if (!validationResult.valid) {
        throw new Error(`Invalid game result: ${validationResult.reason}`);
      }

      // Check player privacy settings
      const privacySettings = await this.getPlayerPrivacySettings(walletAddress);
      if (!privacySettings.consentGiven) {
        console.log('Player has not given consent for stat tracking');
        return;
      }

      // Get or create player stats
      const hashedAddress = this.hashWalletAddress(walletAddress);
      let playerStats = this.playerStats.get(hashedAddress);
      
      if (!playerStats) {
        playerStats = this.createNewPlayerStats(walletAddress);
        this.playerStats.set(hashedAddress, playerStats);
      }

      // Update stats
      await this.updatePlayerGameStats(playerStats, gameResult);
      
      // Update leaderboard entry if player allows it
      if (privacySettings.showOnLeaderboard) {
        await this.updateLeaderboardEntry(hashedAddress, playerStats, privacySettings);
      }

      // Check for statistical anomalies
      const anomalyCheck = await this.detectStatisticalAnomalies(playerStats, gameResult);
      if (anomalyCheck.suspicious) {
        await this.flagSuspiciousActivity(walletAddress, anomalyCheck.reason);
      }

      console.log(`✅ Player stats updated successfully`);
      console.log(`   Total Profit: ${playerStats.totalProfit.toFixed(4)} SOL`);
      console.log(`   Game Count: ${playerStats.gameCount}`);
      console.log(`   Win Rate: ${(playerStats.winRate * 100).toFixed(1)}%`);

    } catch (error) {
      console.error('Failed to update player stats:', error);
      throw error;
    }
  }

  // Get public leaderboard with privacy protection
  async getPublicLeaderboard(
    category: LeaderboardCategory,
    timeframe: '24h' | '7d' | '30d' | 'all' = 'all'
  ): Promise<PublicLeaderboardEntry[]> {
    try {
      console.log(`📊 Fetching public leaderboard: ${category.name} (${timeframe})`);

      // Get filtered entries based on category and timeframe
      const eligibleEntries = await this.getEligibleLeaderboardEntries(category, timeframe);
      
      // Sort entries based on category criteria
      const sortedEntries = this.sortLeaderboardEntries(eligibleEntries, category.sortBy);
      
      // Limit entries
      const limitedEntries = sortedEntries.slice(0, category.maxEntries);
      
      // Convert to public format with privacy protection
      const publicEntries: PublicLeaderboardEntry[] = limitedEntries.map((entry, index) => ({
        rank: index + 1,
        anonymizedId: this.getAnonymizedId(entry.hashedAddress),
        displayName: entry.displayName || `Player${index + 1}`,
        totalProfit: this.sanitizeProfit(entry.totalProfit),
        gameCount: entry.gameCount,
        winRate: Math.round(entry.winRate * 100) / 100, // Round to 2 decimal places
        level: entry.level,
        tier: entry.tier,
        createdAt: entry.createdAt,
        achievements: this.getPublicAchievements(entry.achievements)
      }));

      console.log(`✅ Leaderboard fetched: ${publicEntries.length} entries`);
      return publicEntries;
    } catch (error) {
      console.error('Failed to get public leaderboard:', error);
      throw error;
    }
  }

  // Get private player stats (with permission)
  async getPrivatePlayerStats(walletAddress: string): Promise<PrivatePlayerStats | null> {
    const privacySettings = await this.getPlayerPrivacySettings(walletAddress);
    if (!privacySettings.consentGiven) {
      return null;
    }

    const hashedAddress = this.hashWalletAddress(walletAddress);
    return this.playerStats.get(hashedAddress) || null;
  }

  // Validate game result authenticity
  private async validateGameResult(result: GameResult): Promise<{ valid: boolean; reason?: string }> {
    try {
      // Check cache first
      const cacheKey = `${result.transactionId}:${result.timestamp}`;
      if (this.gameValidationCache.has(cacheKey)) {
        return { valid: this.gameValidationCache.get(cacheKey)! };
      }

      // Validate timestamp (within last 24 hours)
      const now = Date.now();
      const timeDiff = now - result.timestamp;
      if (timeDiff > 24 * 60 * 60 * 1000 || timeDiff < 0) {
        const validation = { valid: false, reason: 'Invalid timestamp' };
        this.gameValidationCache.set(cacheKey, false);
        return validation;
      }

      // Validate signature format
      if (!result.signature || result.signature.length < 64) {
        const validation = { valid: false, reason: 'Invalid signature format' };
        this.gameValidationCache.set(cacheKey, false);
        return validation;
      }

      // Validate transaction ID format
      if (!result.transactionId || result.transactionId.length < 32) {
        const validation = { valid: false, reason: 'Invalid transaction ID' };
        this.gameValidationCache.set(cacheKey, false);
        return validation;
      }

      // Validate profit/wager ratio
      const maxMultiplier = this.getMaxMultiplierForGame(result.gameType);
      if (result.multiplier > maxMultiplier) {
        const validation = { valid: false, reason: 'Multiplier exceeds maximum for game type' };
        this.gameValidationCache.set(cacheKey, false);
        return validation;
      }

      // Verify blockchain transaction (simplified)
      const blockchainValid = await this.verifyBlockchainTransaction(result);
      if (!blockchainValid) {
        const validation = { valid: false, reason: 'Blockchain verification failed' };
        this.gameValidationCache.set(cacheKey, false);
        return validation;
      }

      // Cache successful validation
      this.gameValidationCache.set(cacheKey, true);
      return { valid: true };

    } catch (error) {
      console.error('Game result validation error:', error);
      return { valid: false, reason: 'Validation error' };
    }
  }

  private async verifyBlockchainTransaction(result: GameResult): Promise<boolean> {
    try {
      // In production, verify against Solana blockchain
      console.log(`🔍 Verifying blockchain transaction: ${result.transactionId}`);
      
      // Simulate blockchain verification delay
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Mock verification - in production, check actual transaction
      const isValid = result.transactionId.length >= 32 && result.signature.length >= 64;
      
      console.log(`✅ Blockchain verification: ${isValid ? 'VALID' : 'INVALID'}`);
      return isValid;
    } catch (error) {
      console.error('Blockchain verification failed:', error);
      return false;
    }
  }

  private getMaxMultiplierForGame(gameType: string): number {
    const maxMultipliers = {
      'dice': 9900, // 99x max
      'mines': 24, // 24 mines max
      'crash': 1000, // 1000x max
      'trading': 100, // 100x leverage max
      'vault': 10 // 10x annual return max
    };
    return maxMultipliers[gameType] || 10;
  }

  // Hash wallet address for privacy
  private hashWalletAddress(address: string): string {
    return crypto.createHash('sha256')
      .update(`${address}:${this.SALT}:${this.encryptionKey}`)
      .digest('hex');
  }

  // Generate anonymous ID for public display
  private getAnonymizedId(hashedAddress: string): string {
    if (!this.anonymizedIds.has(hashedAddress)) {
      const anonymousId = crypto.createHash('md5')
        .update(`${hashedAddress}:${this.SALT}`)
        .digest('hex')
        .substring(0, 12);
      this.anonymizedIds.set(hashedAddress, anonymousId);
    }
    return this.anonymizedIds.get(hashedAddress)!;
  }

  // Encrypt sensitive data
  private encryptSensitiveData(data: any): string {
    const algorithm = 'aes-256-gcm';
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipher(algorithm, this.encryptionKey);
    
    let encrypted = cipher.update(JSON.stringify(data), 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    return encrypted;
  }

  // Decrypt sensitive data
  private decryptSensitiveData(encryptedData: string): any {
    try {
      const algorithm = 'aes-256-gcm';
      const decipher = crypto.createDecipher(algorithm, this.encryptionKey);
      
      let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      
      return JSON.parse(decrypted);
    } catch (error) {
      console.error('Failed to decrypt sensitive data:', error);
      return null;
    }
  }

  private createNewPlayerStats(walletAddress: string): PrivatePlayerStats {
    return {
      walletAddress,
      totalProfit: 0,
      totalWager: 0,
      gameCount: 0,
      winRate: 0,
      favoriteGame: '',
      longestStreak: 0,
      biggestWin: 0,
      totalPlayTime: 0,
      referralCount: 0,
      commissionEarned: 0,
      privacyLevel: 'anonymous'
    };
  }

  private async updatePlayerGameStats(stats: PrivatePlayerStats, result: GameResult): Promise<void> {
    // Update basic stats
    stats.totalProfit += result.profit;
    stats.totalWager += result.wager;
    stats.gameCount += 1;
    
    // Calculate win rate
    const previousWins = Math.round((stats.winRate * (stats.gameCount - 1)));
    const newWins = result.isWin ? previousWins + 1 : previousWins;
    stats.winRate = newWins / stats.gameCount;
    
    // Update biggest win
    if (result.profit > stats.biggestWin) {
      stats.biggestWin = result.profit;
    }

    // Update favorite game
    stats.favoriteGame = result.gameType;
    
    // Estimate play time (simplified)
    stats.totalPlayTime += this.estimateGameDuration(result.gameType);
  }

  private estimateGameDuration(gameType: string): number {
    const avgDurations = {
      'dice': 30,     // 30 seconds
      'mines': 60,    // 1 minute
      'crash': 45,    // 45 seconds
      'trading': 300, // 5 minutes
      'vault': 60     // 1 minute
    };
    return avgDurations[gameType] || 60;
  }

  private async updateLeaderboardEntry(
    hashedAddress: string,
    stats: PrivatePlayerStats,
    privacy: PlayerPrivacySettings
  ): Promise<void> {
    const entry: LeaderboardEntry = {
      hashedAddress,
      anonymizedId: this.getAnonymizedId(hashedAddress),
      displayName: privacy.allowDisplayName ? this.generateDisplayName(hashedAddress) : undefined,
      totalProfit: stats.totalProfit,
      totalWager: stats.totalWager,
      gameCount: stats.gameCount,
      winRate: stats.winRate,
      avgMultiplier: stats.totalWager > 0 ? (stats.totalProfit + stats.totalWager) / stats.totalWager : 1,
      level: this.calculateLevel(stats.totalProfit),
      rank: 0, // Will be calculated when sorting
      createdAt: Date.now(),
      lastActiveAt: Date.now(),
      achievements: privacy.showAchievements ? [] : [],
      tier: this.calculateTier(stats.totalProfit, stats.gameCount)
    };

    this.leaderboardEntries.set(hashedAddress, entry);
  }

  private generateDisplayName(hashedAddress: string): string {
    const adjectives = ['Swift', 'Lucky', 'Bold', 'Clever', 'Sharp', 'Wise', 'Quick', 'Brave'];
    const animals = ['Wolf', 'Eagle', 'Tiger', 'Dragon', 'Lion', 'Hawk', 'Bear', 'Fox'];
    
    const hash = crypto.createHash('md5').update(hashedAddress).digest('hex');
    const adjIndex = parseInt(hash.substring(0, 2), 16) % adjectives.length;
    const animalIndex = parseInt(hash.substring(2, 4), 16) % animals.length;
    const number = parseInt(hash.substring(4, 6), 16) % 1000;
    
    return `${adjectives[adjIndex]}${animals[animalIndex]}${number}`;
  }

  private calculateLevel(totalProfit: number): number {
    // Level based on total profit
    if (totalProfit < 1) return 1;
    if (totalProfit < 10) return 2;
    if (totalProfit < 50) return 3;
    if (totalProfit < 100) return 4;
    if (totalProfit < 500) return 5;
    if (totalProfit < 1000) return 6;
    if (totalProfit < 5000) return 7;
    if (totalProfit < 10000) return 8;
    if (totalProfit < 50000) return 9;
    return 10;
  }

  private calculateTier(totalProfit: number, gameCount: number): 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' {
    const avgProfit = gameCount > 0 ? totalProfit / gameCount : 0;
    
    if (totalProfit >= 10000 && avgProfit >= 10) return 'diamond';
    if (totalProfit >= 1000 && avgProfit >= 5) return 'platinum';
    if (totalProfit >= 100 && avgProfit >= 2) return 'gold';
    if (totalProfit >= 10 && avgProfit >= 1) return 'silver';
    return 'bronze';
  }

  private async getEligibleLeaderboardEntries(
    category: LeaderboardCategory,
    timeframe: string
  ): Promise<LeaderboardEntry[]> {
    const entries = Array.from(this.leaderboardEntries.values());
    
    return entries.filter(entry => {
      // Check minimum games requirement
      if (entry.gameCount < category.minGames) return false;
      
      // Check timeframe
      const cutoff = this.getTimeframeCutoff(timeframe);
      if (entry.lastActiveAt < cutoff) return false;
      
      return true;
    });
  }

  private getTimeframeCutoff(timeframe: string): number {
    const now = Date.now();
    switch (timeframe) {
      case '24h': return now - (24 * 60 * 60 * 1000);
      case '7d': return now - (7 * 24 * 60 * 60 * 1000);
      case '30d': return now - (30 * 24 * 60 * 60 * 1000);
      default: return 0; // All time
    }
  }

  private sortLeaderboardEntries(
    entries: LeaderboardEntry[],
    sortBy: string
  ): LeaderboardEntry[] {
    return entries.sort((a, b) => {
      switch (sortBy) {
        case 'profit':
          return b.totalProfit - a.totalProfit;
        case 'winRate':
          return b.winRate - a.winRate;
        case 'gameCount':
          return b.gameCount - a.gameCount;
        case 'avgMultiplier':
          return b.avgMultiplier - a.avgMultiplier;
        default:
          return b.totalProfit - a.totalProfit;
      }
    });
  }

  private sanitizeProfit(profit: number): number {
    // Round to 4 decimal places for privacy
    return Math.round(profit * 10000) / 10000;
  }

  private getPublicAchievements(achievementIds: string[]): Achievement[] {
    // Return public achievement data (no sensitive info)
    return achievementIds.map(id => ({
      id,
      name: this.getAchievementName(id),
      description: this.getAchievementDescription(id),
      icon: this.getAchievementIcon(id),
      rarity: this.getAchievementRarity(id),
      earnedAt: Date.now() // Simplified - would be stored separately
    }));
  }

  private getAchievementName(id: string): string {
    const names = {
      'first_win': 'First Victory',
      'profit_100': 'Centurion',
      'profit_1000': 'Millionaire',
      'streak_10': 'Hot Streak',
      'games_100': 'Veteran Player'
    };
    return names[id] || 'Unknown Achievement';
  }

  private getAchievementDescription(id: string): string {
    const descriptions = {
      'first_win': 'Win your first game',
      'profit_100': 'Reach 100 SOL total profit',
      'profit_1000': 'Reach 1000 SOL total profit',
      'streak_10': 'Win 10 games in a row',
      'games_100': 'Play 100 games'
    };
    return descriptions[id] || 'Complete special requirements';
  }

  private getAchievementIcon(id: string): string {
    const icons = {
      'first_win': '🏆',
      'profit_100': '💯',
      'profit_1000': '💎',
      'streak_10': '🔥',
      'games_100': '🎮'
    };
    return icons[id] || '⭐';
  }

  private getAchievementRarity(id: string): 'common' | 'rare' | 'epic' | 'legendary' {
    const rarities = {
      'first_win': 'common',
      'profit_100': 'rare',
      'profit_1000': 'epic',
      'streak_10': 'rare',
      'games_100': 'epic'
    };
    return rarities[id] as any || 'common';
  }

  // Detect statistical anomalies
  private async detectStatisticalAnomalies(
    stats: PrivatePlayerStats,
    result: GameResult
  ): Promise<{ suspicious: boolean; reason?: string; confidence: number }> {
    try {
      // Only check players with enough games for statistical significance
      if (stats.gameCount < this.MIN_GAMES_FOR_STATS) {
        return { suspicious: false, confidence: 0 };
      }

      // Check win rate anomaly
      const expectedWinRate = this.getExpectedWinRate(result.gameType);
      const winRateDeviation = Math.abs(stats.winRate - expectedWinRate);
      const winRateConfidence = this.calculateConfidenceLevel(stats.gameCount, winRateDeviation);

      if (winRateConfidence > 99.5 && stats.winRate > expectedWinRate * 1.5) {
        return {
          suspicious: true,
          reason: `Win rate significantly above expected (${(stats.winRate * 100).toFixed(1)}% vs ${(expectedWinRate * 100).toFixed(1)}%)`,
          confidence: winRateConfidence
        };
      }

      // Check profit anomaly
      const expectedProfit = -stats.totalWager * this.getHouseEdge(result.gameType);
      const profitDeviation = stats.totalProfit - expectedProfit;
      const standardDeviations = profitDeviation / Math.sqrt(stats.totalWager);

      if (standardDeviations > 4) { // More than 4 standard deviations
        return {
          suspicious: true,
          reason: `Profit significantly above expected (${standardDeviations.toFixed(1)} standard deviations)`,
          confidence: 99.99
        };
      }

      return { suspicious: false, confidence: 0 };
    } catch (error) {
      console.error('Error detecting statistical anomalies:', error);
      return { suspicious: false, confidence: 0 };
    }
  }

  private getExpectedWinRate(gameType: string): number {
    const expectedRates = {
      'dice': 0.495,   // 49.5%
      'mines': 0.97,   // 97% (1 mine)
      'crash': 0.99,   // 99% (depends on cash out)
      'trading': 0.50, // 50% (market dependent)
      'vault': 0.85    // 85% (long term)
    };
    return expectedRates[gameType] || 0.5;
  }

  private getHouseEdge(gameType: string): number {
    const houseEdges = {
      'dice': 0.01,    // 1%
      'mines': 0.01,   // 1%
      'crash': 0.01,   // 1%
      'trading': 0.005, // 0.5%
      'vault': 0.02    // 2%
    };
    return houseEdges[gameType] || 0.01;
  }

  private calculateConfidenceLevel(sampleSize: number, deviation: number): number {
    // Simplified confidence calculation
    const zScore = deviation * Math.sqrt(sampleSize);
    if (zScore > 3.29) return 99.9;
    if (zScore > 2.58) return 99.0;
    if (zScore > 1.96) return 95.0;
    if (zScore > 1.64) return 90.0;
    return 0;
  }

  private async flagSuspiciousActivity(walletAddress: string, reason: string): Promise<void> {
    const hashedAddress = this.hashWalletAddress(walletAddress);
    const currentFlags = this.suspiciousActivity.get(hashedAddress) || 0;
    this.suspiciousActivity.set(hashedAddress, currentFlags + 1);
    
    console.log(`🚨 Suspicious activity flagged for ${walletAddress.substring(0, 8)}...: ${reason}`);
    
    // Alert administrators if multiple flags
    if (currentFlags >= 3) {
      console.log(`⚠️ Multiple suspicious activity flags for user: ${hashedAddress}`);
      // In production, send alert to administrators
    }
  }

  // Privacy management
  async updatePlayerPrivacySettings(
    walletAddress: string,
    settings: Partial<PlayerPrivacySettings>
  ): Promise<boolean> {
    try {
      const hashedAddress = this.hashWalletAddress(walletAddress);
      let currentSettings = this.privacySettings.get(hashedAddress);
      
      if (!currentSettings) {
        currentSettings = this.createDefaultPrivacySettings(walletAddress);
      }
      
      // Update settings
      Object.assign(currentSettings, settings);
      this.privacySettings.set(hashedAddress, currentSettings);
      
      console.log(`🔒 Privacy settings updated for ${walletAddress.substring(0, 8)}...`);
      return true;
    } catch (error) {
      console.error('Failed to update privacy settings:', error);
      return false;
    }
  }

  private async getPlayerPrivacySettings(walletAddress: string): Promise<PlayerPrivacySettings> {
    const hashedAddress = this.hashWalletAddress(walletAddress);
    let settings = this.privacySettings.get(hashedAddress);
    
    if (!settings) {
      settings = this.createDefaultPrivacySettings(walletAddress);
      this.privacySettings.set(hashedAddress, settings);
    }
    
    return settings;
  }

  private createDefaultPrivacySettings(walletAddress: string): PlayerPrivacySettings {
    return {
      walletAddress,
      showOnLeaderboard: false, // Default to private
      allowDisplayName: false,
      showStats: false,
      showAchievements: false,
      showGameHistory: false,
      allowReferrals: true,
      dataRetentionDays: this.PRIVACY_RETENTION_DAYS,
      consentGiven: false,
      consentDate: 0
    };
  }

  // GDPR Compliance
  async requestDataDeletion(walletAddress: string): Promise<boolean> {
    try {
      const hashedAddress = this.hashWalletAddress(walletAddress);
      
      // Remove all player data
      this.playerStats.delete(hashedAddress);
      this.leaderboardEntries.delete(hashedAddress);
      this.suspiciousActivity.delete(hashedAddress);
      this.anonymizedIds.delete(hashedAddress);
      
      // Update privacy settings to reflect deletion
      const privacySettings = this.privacySettings.get(hashedAddress);
      if (privacySettings) {
        privacySettings.optOutDate = Date.now();
        privacySettings.consentGiven = false;
      }
      
      console.log(`🗑️ Data deletion completed for ${walletAddress.substring(0, 8)}...`);
      return true;
    } catch (error) {
      console.error('Failed to delete user data:', error);
      return false;
    }
  }

  // Default categories
  private initializeDefaultCategories(): void {
    // Categories will be used by the leaderboard system
    console.log('📊 Leaderboard service initialized with privacy protection');
  }

  // Automated privacy cleanup
  private startPrivacyCleanupTask(): void {
    setInterval(() => {
      this.cleanupExpiredData();
    }, 24 * 60 * 60 * 1000); // Daily cleanup
  }

  private cleanupExpiredData(): void {
    const now = Date.now();
    let cleanedCount = 0;
    
    for (const [hashedAddress, settings] of this.privacySettings.entries()) {
      if (settings.optOutDate) {
        const daysSinceOptOut = (now - settings.optOutDate) / (24 * 60 * 60 * 1000);
        
        if (daysSinceOptOut >= settings.dataRetentionDays) {
          // Permanently delete data
          this.playerStats.delete(hashedAddress);
          this.leaderboardEntries.delete(hashedAddress);
          this.suspiciousActivity.delete(hashedAddress);
          this.anonymizedIds.delete(hashedAddress);
          this.privacySettings.delete(hashedAddress);
          cleanedCount++;
        }
      }
    }
    
    if (cleanedCount > 0) {
      console.log(`🧹 Privacy cleanup: ${cleanedCount} expired data entries removed`);
    }
  }

  // Public getters
  getPlayerCount(): number {
    return this.playerStats.size;
  }

  getActivePlayerCount(): number {
    const dayAgo = Date.now() - (24 * 60 * 60 * 1000);
    return Array.from(this.leaderboardEntries.values())
      .filter(entry => entry.lastActiveAt >= dayAgo).length;
  }

  getPrivacyComplianceStats(): {
    totalPlayers: number;
    consentGiven: number;
    onLeaderboard: number;
    dataRetentionAvg: number;
  } {
    const settings = Array.from(this.privacySettings.values());
    const consentGiven = settings.filter(s => s.consentGiven).length;
    const onLeaderboard = settings.filter(s => s.showOnLeaderboard).length;
    const avgRetention = settings.reduce((sum, s) => sum + s.dataRetentionDays, 0) / settings.length;
    
    return {
      totalPlayers: settings.length,
      consentGiven,
      onLeaderboard,
      dataRetentionAvg: avgRetention || 0
    };
  }
}

export default SecureLeaderboardService;