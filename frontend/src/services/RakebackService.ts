import { Connection, PublicKey } from '@solana/web3.js';
import SecurityMiddleware, { SecurityContext } from './security/SecurityMiddleware';
import SOC2ComplianceManager from './security/SOC2ComplianceManager';
import SecureSessionManager from './secure/SecureSessionManager.browser';

export interface RakebackTier {
  tier: number;
  name: string;
  minVolume: number; // 30-day volume in SOL
  rakebackRate: number; // percentage (0-100)
  bonusMultiplier: number;
  color: string;
  requirements: {
    minBets: number;
    minDays: number;
    vipLevel?: number;
  };
  benefits: string[];
}

export interface UserRakebackData {
  userId: string;
  walletAddress: string;
  currentTier: number;
  currentVolume30d: number;
  totalVolumeAllTime: number;
  pendingRakeback: number;
  claimedRakeback: number;
  nextTierVolume: number;
  rakebackRate: number;
  lastCalculated: Date;
  bettingHistory: BettingPeriod[];
  achievements: RakebackAchievement[];
}

export interface BettingPeriod {
  period: string; // YYYY-MM-DD format
  totalBets: number;
  totalVolume: number;
  totalWagered: number;
  netPnL: number;
  rakebackEarned: number;
  gamesPlayed: string[];
  activeDays: number;
}

export interface RakebackAchievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  unlockedAt: Date;
  bonusAmount: number;
  type: 'volume' | 'consistency' | 'loyalty' | 'milestone';
}

export interface RakebackCalculation {
  periodStart: Date;
  periodEnd: Date;
  totalVolume: number;
  applicableVolume: number; // After any caps/exclusions
  baseRakebackRate: number;
  bonusMultipliers: number;
  finalRakebackRate: number;
  calculatedRakeback: number;
  tierBonus: number;
  achievementBonus: number;
  totalRakeback: number;
  breakdown: {
    gameType: string;
    volume: number;
    rakeback: number;
  }[];
}

class RakebackService {
  private connection: Connection;
  private initialized: boolean = false;
  private userRakebackData: Map<string, UserRakebackData> = new Map();
  private rakebackTiers: RakebackTier[] = [];
  
  // Security components
  private securityMiddleware: SecurityMiddleware;
  private complianceManager: SOC2ComplianceManager;
  private sessionManager: SecureSessionManager;

  constructor() {
    this.initializeRakebackTiers();
    
    // Initialize security components
    this.securityMiddleware = SecurityMiddleware.getInstance();
    this.complianceManager = SOC2ComplianceManager.getInstance();
    this.sessionManager = SecureSessionManager.getInstance();
  }

  async initialize(): Promise<void> {
    try {
      // Initialize Solana connection
      const rpcUrl = import.meta.env.VITE_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
      this.connection = new Connection(rpcUrl, 'confirmed');

      // Test connection
      await this.connection.getSlot();

      this.initialized = true;
      console.log('✅ Rakeback Service initialized');
      console.log(`   Tiers: ${this.rakebackTiers.length}`);
      console.log(`   Max Rate: ${Math.max(...this.rakebackTiers.map(t => t.rakebackRate))}%`);

    } catch (error) {
      console.error('❌ Rakeback Service initialization failed:', error);
      throw error;
    }
  }

  /**
   * Initialize rakeback tier system
   */
  private initializeRakebackTiers(): void {
    this.rakebackTiers = [
      {
        tier: 0,
        name: 'Bronze',
        minVolume: 0,
        rakebackRate: 5,
        bonusMultiplier: 1.0,
        color: '#CD7F32',
        requirements: {
          minBets: 0,
          minDays: 0
        },
        benefits: [
          '5% rakeback on all games',
          'Weekly rakeback payments',
          'Basic support access'
        ]
      },
      {
        tier: 1,
        name: 'Silver',
        minVolume: 1000,
        rakebackRate: 8,
        bonusMultiplier: 1.2,
        color: '#C0C0C0',
        requirements: {
          minBets: 100,
          minDays: 7
        },
        benefits: [
          '8% rakeback on all games',
          'Bi-weekly rakeback payments',
          'Priority support access',
          'Special event invitations'
        ]
      },
      {
        tier: 2,
        name: 'Gold',
        minVolume: 5000,
        rakebackRate: 12,
        bonusMultiplier: 1.5,
        color: '#FFD700',
        requirements: {
          minBets: 500,
          minDays: 15
        },
        benefits: [
          '12% rakeback on all games',
          'Daily rakeback payments',
          'VIP support access',
          'Exclusive tournaments',
          'Custom bet limits'
        ]
      },
      {
        tier: 3,
        name: 'Platinum',
        minVolume: 25000,
        rakebackRate: 18,
        bonusMultiplier: 2.0,
        color: '#E5E4E2',
        requirements: {
          minBets: 2000,
          minDays: 30,
          vipLevel: 1
        },
        benefits: [
          '18% rakeback on all games',
          'Real-time rakeback payments',
          'Dedicated account manager',
          'Private tournaments',
          'Advanced analytics',
          'Custom game features'
        ]
      },
      {
        tier: 4,
        name: 'Diamond',
        minVolume: 100000,
        rakebackRate: 25,
        bonusMultiplier: 2.5,
        color: '#B9F2FF',
        requirements: {
          minBets: 5000,
          minDays: 60,
          vipLevel: 2
        },
        benefits: [
          '25% rakeback on all games',
          'Instant rakeback payments',
          'White-glove service',
          'Exclusive Diamond events',
          'API access',
          'Revenue sharing opportunities',
          'Custom platform features'
        ]
      }
    ];
  }

  /**
   * Calculate user's current rakeback data
   */
  async calculateUserRakeback(userId: string, walletAddress: string): Promise<UserRakebackData> {
    if (!this.initialized) {
      throw new Error('Rakeback Service not initialized');
    }

    try {
      // Get user's betting history (in production, this would come from database)
      const bettingHistory = await this.getUserBettingHistory(userId);
      
      // Calculate 30-day volume
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      
      const volume30d = bettingHistory
        .filter(period => new Date(period.period) >= thirtyDaysAgo)
        .reduce((sum, period) => sum + period.totalVolume, 0);

      // Calculate total all-time volume
      const totalVolumeAllTime = bettingHistory
        .reduce((sum, period) => sum + period.totalVolume, 0);

      // Determine current tier
      const currentTier = this.calculateTier(volume30d, bettingHistory);
      const tierData = this.rakebackTiers[currentTier];

      // Calculate pending rakeback
      const pendingRakeback = await this.calculatePendingRakeback(userId, bettingHistory);

      // Calculate next tier requirements
      const nextTier = Math.min(currentTier + 1, this.rakebackTiers.length - 1);
      const nextTierVolume = nextTier > currentTier ? this.rakebackTiers[nextTier].minVolume : 0;

      // Get achievements
      const achievements = await this.calculateAchievements(userId, bettingHistory, volume30d);

      const rakebackData: UserRakebackData = {
        userId,
        walletAddress,
        currentTier,
        currentVolume30d: volume30d,
        totalVolumeAllTime,
        pendingRakeback,
        claimedRakeback: 0, // Would come from database
        nextTierVolume,
        rakebackRate: tierData.rakebackRate,
        lastCalculated: new Date(),
        bettingHistory,
        achievements
      };

      this.userRakebackData.set(userId, rakebackData);
      return rakebackData;

    } catch (error) {
      console.error('Failed to calculate user rakeback:', error);
      throw error;
    }
  }

  /**
   * Get user's betting history
   */
  private async getUserBettingHistory(userId: string): Promise<BettingPeriod[]> {
    // In production, this would query the database
    // For demo, generate realistic mock data
    const history: BettingPeriod[] = [];
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 90); // 90 days of history

    for (let i = 0; i < 90; i++) {
      const date = new Date(startDate);
      date.setDate(date.getDate() + i);
      
      // Simulate varying betting activity
      const isActiveDay = Math.random() > 0.3; // 70% chance of activity
      const dailyVolume = isActiveDay ? Math.random() * 500 + 50 : 0; // 50-550 SOL
      const dailyBets = isActiveDay ? Math.floor(Math.random() * 50) + 5 : 0; // 5-55 bets
      
      const period: BettingPeriod = {
        period: date.toISOString().split('T')[0],
        totalBets: dailyBets,
        totalVolume: dailyVolume,
        totalWagered: dailyVolume,
        netPnL: (Math.random() - 0.5) * dailyVolume * 0.2, // ±10% of volume
        rakebackEarned: dailyVolume * 0.05, // 5% base rate
        gamesPlayed: isActiveDay ? ['crash', 'dice', 'blackjack'].slice(0, Math.floor(Math.random() * 3) + 1) : [],
        activeDays: isActiveDay ? 1 : 0
      };

      history.push(period);
    }

    return history;
  }

  /**
   * Calculate user's tier based on volume and activity
   */
  private calculateTier(volume30d: number, bettingHistory: BettingPeriod[]): number {
    // Calculate activity metrics
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    
    const recent30Days = bettingHistory.filter(period => new Date(period.period) >= thirtyDaysAgo);
    const totalBets = recent30Days.reduce((sum, period) => sum + period.totalBets, 0);
    const activeDays = recent30Days.filter(period => period.totalBets > 0).length;

    // Find highest tier user qualifies for
    for (let i = this.rakebackTiers.length - 1; i >= 0; i--) {
      const tier = this.rakebackTiers[i];
      
      if (volume30d >= tier.minVolume &&
          totalBets >= tier.requirements.minBets &&
          activeDays >= tier.requirements.minDays) {
        return i;
      }
    }

    return 0; // Default to Bronze tier
  }

  /**
   * Calculate pending rakeback for user
   */
  private async calculatePendingRakeback(userId: string, bettingHistory: BettingPeriod[]): Promise<number> {
    // Get last 7 days of activity
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    
    const recentPeriods = bettingHistory.filter(period => new Date(period.period) >= sevenDaysAgo);
    
    return recentPeriods.reduce((sum, period) => sum + period.rakebackEarned, 0);
  }

  /**
   * Calculate user achievements
   */
  private async calculateAchievements(
    userId: string, 
    bettingHistory: BettingPeriod[], 
    volume30d: number
  ): Promise<RakebackAchievement[]> {
    const achievements: RakebackAchievement[] = [];

    // Volume milestones
    const volumeMilestones = [1000, 5000, 10000, 25000, 50000, 100000];
    volumeMilestones.forEach(milestone => {
      if (volume30d >= milestone) {
        achievements.push({
          id: `volume_${milestone}`,
          name: `${milestone.toLocaleString()} SOL Volume`,
          description: `Reached ${milestone.toLocaleString()} SOL in 30-day volume`,
          icon: '💎',
          unlockedAt: new Date(),
          bonusAmount: milestone * 0.001, // 0.1% bonus
          type: 'volume'
        });
      }
    });

    // Consistency achievements
    const activeDays = bettingHistory.filter(period => period.totalBets > 0).length;
    if (activeDays >= 7) {
      achievements.push({
        id: 'consistent_player',
        name: 'Consistent Player',
        description: 'Active for 7+ days',
        icon: '⭐',
        unlockedAt: new Date(),
        bonusAmount: 10,
        type: 'consistency'
      });
    }

    if (activeDays >= 30) {
      achievements.push({
        id: 'dedicated_player',
        name: 'Dedicated Player',
        description: 'Active for 30+ days',
        icon: '🏆',
        unlockedAt: new Date(),
        bonusAmount: 50,
        type: 'loyalty'
      });
    }

    return achievements;
  }

  /**
   * Perform detailed rakeback calculation for a period
   */
  async performDetailedCalculation(
    userId: string,
    periodStart: Date,
    periodEnd: Date
  ): Promise<RakebackCalculation> {
    const userData = this.userRakebackData.get(userId);
    if (!userData) {
      throw new Error('User rakeback data not found');
    }

    const tierData = this.rakebackTiers[userData.currentTier];
    
    // Filter betting history for the period
    const periodHistory = userData.bettingHistory.filter(period => {
      const periodDate = new Date(period.period);
      return periodDate >= periodStart && periodDate <= periodEnd;
    });

    const totalVolume = periodHistory.reduce((sum, period) => sum + period.totalVolume, 0);
    
    // Calculate game-specific breakdown
    const gameBreakdown: { [gameType: string]: { volume: number; rakeback: number } } = {};
    
    periodHistory.forEach(period => {
      period.gamesPlayed.forEach(game => {
        if (!gameBreakdown[game]) {
          gameBreakdown[game] = { volume: 0, rakeback: 0 };
        }
        const gameVolume = period.totalVolume / period.gamesPlayed.length;
        gameBreakdown[game].volume += gameVolume;
        gameBreakdown[game].rakeback += gameVolume * (tierData.rakebackRate / 100);
      });
    });

    // Calculate bonuses
    const achievementBonus = userData.achievements
      .reduce((sum, achievement) => sum + achievement.bonusAmount, 0);
    
    const tierBonus = totalVolume * (tierData.bonusMultiplier - 1) * 0.01;
    
    const baseRakeback = totalVolume * (tierData.rakebackRate / 100);
    const totalRakeback = baseRakeback + tierBonus + achievementBonus;

    return {
      periodStart,
      periodEnd,
      totalVolume,
      applicableVolume: totalVolume, // No caps in this implementation
      baseRakebackRate: tierData.rakebackRate,
      bonusMultipliers: tierData.bonusMultiplier,
      finalRakebackRate: tierData.rakebackRate * tierData.bonusMultiplier,
      calculatedRakeback: baseRakeback,
      tierBonus,
      achievementBonus,
      totalRakeback,
      breakdown: Object.entries(gameBreakdown).map(([gameType, data]) => ({
        gameType,
        volume: data.volume,
        rakeback: data.rakeback
      }))
    };
  }

  /**
   * Claim pending rakeback
   */
  async claimRakeback(userId: string, wallet: any): Promise<{
    amount: number;
    transactionHash: string;
  }> {
    const userData = this.userRakebackData.get(userId);
    if (!userData) {
      throw new Error('User rakeback data not found');
    }

    if (userData.pendingRakeback <= 0) {
      throw new Error('No rakeback available to claim');
    }

    try {
      // In production, this would transfer SOL to user's wallet
      const mockTransactionHash = `rakeback_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      // Update user data
      userData.claimedRakeback += userData.pendingRakeback;
      const claimedAmount = userData.pendingRakeback;
      userData.pendingRakeback = 0;
      
      this.userRakebackData.set(userId, userData);

      console.log(`💰 Rakeback claimed: ${claimedAmount} SOL`);
      console.log(`   User: ${userId}`);
      console.log(`   Transaction: ${mockTransactionHash}`);

      return {
        amount: claimedAmount,
        transactionHash: mockTransactionHash
      };

    } catch (error) {
      console.error('Failed to claim rakeback:', error);
      throw error;
    }
  }

  /**
   * Get rakeback tier information
   */
  getRakebackTiers(): RakebackTier[] {
    return this.rakebackTiers;
  }

  /**
   * Get user rakeback data
   */
  getUserRakebackData(userId: string): UserRakebackData | null {
    return this.userRakebackData.get(userId) || null;
  }

  /**
   * Get rakeback leaderboard
   */
  getRakebackLeaderboard(limit: number = 10): Array<{
    userId: string;
    volume30d: number;
    tier: string;
    rakebackEarned: number;
  }> {
    return Array.from(this.userRakebackData.values())
      .sort((a, b) => b.currentVolume30d - a.currentVolume30d)
      .slice(0, limit)
      .map(user => ({
        userId: user.userId,
        volume30d: user.currentVolume30d,
        tier: this.rakebackTiers[user.currentTier].name,
        rakebackEarned: user.claimedRakeback + user.pendingRakeback
      }));
  }

  /**
   * Get rakeback statistics
   */
  getStatistics(): {
    totalUsers: number;
    totalRakebackPaid: number;
    averageVolume: number;
    tierDistribution: { [tier: string]: number };
  } {
    const users = Array.from(this.userRakebackData.values());
    const totalUsers = users.length;
    const totalRakebackPaid = users.reduce((sum, user) => sum + user.claimedRakeback, 0);
    const averageVolume = users.reduce((sum, user) => sum + user.currentVolume30d, 0) / totalUsers;

    const tierDistribution: { [tier: string]: number } = {};
    this.rakebackTiers.forEach(tier => {
      tierDistribution[tier.name] = users.filter(user => user.currentTier === tier.tier).length;
    });

    return {
      totalUsers,
      totalRakebackPaid,
      averageVolume,
      tierDistribution
    };
  }

  /**
   * Check if service is healthy
   */
  isHealthy(): boolean {
    return this.initialized && this.connection !== null;
  }
}

export const rakebackService = new RakebackService();
export default RakebackService;