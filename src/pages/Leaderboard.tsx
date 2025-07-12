import React, { useState, useEffect } from 'react';
import { Trophy, TrendingUp, TrendingDown, Star, Crown, Medal, Award, Users, DollarSign, Target, Zap } from 'lucide-react';
import { useWallet } from '../contexts/WalletContext';

interface LeaderboardEntry {
  rank: number;
  previousRank: number;
  walletAddress: string;
  ensName?: string;
  avatar: string;
  totalProfit: number;
  wageredVolume: number;
  winStreak: number;
  roi: number;
  vaultROI: number;
  streamerAccuracy: number;
  tier: 'Diamond' | 'Platinum' | 'Gold' | 'Silver' | 'Bronze';
  badge: 'crown' | 'medal' | 'trophy' | 'star' | 'award';
  recentActivity: string[];
}

interface Challenge {
  id: string;
  title: string;
  description: string;
  type: 'daily' | 'weekly' | 'monthly';
  prize: string;
  participants: number;
  timeLeft: string;
  progress: number;
  requirement: string;
  isActive: boolean;
}

const Leaderboard: React.FC = () => {
  const { isConnected } = useWallet();
  const [selectedPeriod, setSelectedPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'all-time'>('weekly');
  const [selectedMetric, setSelectedMetric] = useState<'profit' | 'volume' | 'streak' | 'roi' | 'vault' | 'streamer'>('profit');
  const [leaderboardData, setLeaderboardData] = useState<LeaderboardEntry[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());

  // Simulated real-time updates every 10 minutes
  useEffect(() => {
    const fetchLeaderboardData = async () => {
      setLoading(true);
      // Simulate API call to backend
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      const mockData: LeaderboardEntry[] = [
        {
          rank: 1,
          previousRank: 2,
          walletAddress: '0x742d35Cc6634C0532925a3b8D4dDcE',
          ensName: 'cryptoking.eth',
          avatar: 'CK',
          totalProfit: 45678.90,
          wageredVolume: 234567.89,
          winStreak: 23,
          roi: 18.4,
          vaultROI: 234.7,
          streamerAccuracy: 87.5,
          tier: 'Diamond',
          badge: 'crown',
          recentActivity: ['Won 15.2x on Limbo', 'Backed DiamondVault +12%', 'Predicted CryptoAce correctly']
        },
        {
          rank: 2,
          previousRank: 1,
          walletAddress: '0x8ba1f109551bD432803012645Hac136c',
          ensName: 'diamondhands.eth',
          avatar: 'DH',
          totalProfit: 38921.45,
          wageredVolume: 198765.43,
          winStreak: 15,
          roi: 16.2,
          vaultROI: 189.3,
          streamerAccuracy: 82.1,
          tier: 'Diamond',
          badge: 'medal',
          recentActivity: ['Hit 50x on Crash', 'Vault performance +8%', 'Weekly challenge winner']
        },
        {
          rank: 3,
          previousRank: 4,
          walletAddress: '0x1f9840a85d5aF5bf1D1762F925BDADdC',
          avatar: 'BM',
          totalProfit: 32456.78,
          wageredVolume: 156789.12,
          winStreak: 31,
          roi: 14.7,
          vaultROI: 156.8,
          streamerAccuracy: 79.3,
          tier: 'Platinum',
          badge: 'trophy',
          recentActivity: ['31-game win streak', 'Mines expert run', 'Top vault supporter']
        },
        {
          rank: 4,
          previousRank: 3,
          walletAddress: '0xA0b86a33E6842c8f606c3C725c6c2e0e',
          avatar: 'LS',
          totalProfit: 28934.12,
          wageredVolume: 134567.89,
          winStreak: 8,
          roi: 13.1,
          vaultROI: 142.3,
          streamerAccuracy: 75.8,
          tier: 'Platinum',
          badge: 'star',
          recentActivity: ['Lucky Plinko drop', 'Consistent vault gains', 'Streamer bet winner']
        },
        {
          rank: 5,
          previousRank: 6,
          walletAddress: '0x514910771AF9Ca656af840dff83E8264',
          avatar: 'GG',
          totalProfit: 26789.34,
          wageredVolume: 123456.78,
          winStreak: 19,
          roi: 12.8,
          vaultROI: 134.7,
          streamerAccuracy: 73.2,
          tier: 'Gold',
          badge: 'award',
          recentActivity: ['Blackjack master', 'Vault diversification', 'Challenge participant']
        }
      ];

      const mockChallenges: Challenge[] = [
        {
          id: 'weekly-high-roller',
          title: 'Weekly High Roller',
          description: 'Highest total wagered amount this week',
          type: 'weekly',
          prize: '5 ETH + Diamond Badge',
          participants: 1247,
          timeLeft: '4d 12h',
          progress: 67,
          requirement: 'Min 100 ETH wagered',
          isActive: true
        },
        {
          id: 'win-streak-master',
          title: 'Win Streak Master',
          description: 'Longest winning streak in any game',
          type: 'daily',
          prize: '3 ETH + Exclusive Avatar',
          participants: 834,
          timeLeft: '18h 23m',
          progress: 23,
          requirement: 'Min 10 consecutive wins',
          isActive: true
        },
        {
          id: 'vault-champion',
          title: 'Vault Champion',
          description: 'Best vault performance this month',
          type: 'monthly',
          prize: '10 ETH + VIP Status',
          participants: 456,
          timeLeft: '12d 4h',
          progress: 89,
          requirement: 'Min 1000 USDC in vault',
          isActive: true
        }
      ];

      setLeaderboardData(mockData);
      setChallenges(mockChallenges);
      setLastUpdate(new Date());
      setLoading(false);
    };

    fetchLeaderboardData();
    
    // Set up real-time updates every 10 minutes
    const interval = setInterval(fetchLeaderboardData, 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, [selectedPeriod, selectedMetric]);

  const getBadgeIcon = (badge: string) => {
    switch (badge) {
      case 'crown': return <Crown className="w-5 h-5 text-[#FFD300]" />;
      case 'medal': return <Medal className="w-5 h-5 text-gray-400" />;
      case 'trophy': return <Trophy className="w-5 h-5 text-orange-400" />;
      case 'star': return <Star className="w-5 h-5 text-gray-400" />;
      case 'award': return <Award className="w-5 h-5 text-green-400" />;
      default: return <Trophy className="w-5 h-5 text-gray-400" />;
    }
  };

  const getTierColor = (tier: string) => {
    switch (tier) {
      case 'Diamond': return 'text-gray-300';
      case 'Platinum': return 'text-gray-300';
      case 'Gold': return 'text-yellow-400';
      case 'Silver': return 'text-gray-400';
      case 'Bronze': return 'text-orange-600';
      default: return 'text-gray-500';
    }
  };

  const getRankChange = (current: number, previous: number) => {
    if (current < previous) return { icon: <TrendingUp className="w-4 h-4 text-green-400" />, change: `+${previous - current}` };
    if (current > previous) return { icon: <TrendingDown className="w-4 h-4 text-red-400" />, change: `-${current - previous}` };
    return { icon: null, change: '—' };
  };

  const getMetricValue = (entry: LeaderboardEntry, metric: string) => {
    switch (metric) {
      case 'profit': return `$${entry.totalProfit.toLocaleString()}`;
      case 'volume': return `$${entry.wageredVolume.toLocaleString()}`;
      case 'streak': return `${entry.winStreak} wins`;
      case 'roi': return `${entry.roi}%`;
      case 'vault': return `${entry.vaultROI}%`;
      case 'streamer': return `${entry.streamerAccuracy}%`;
      default: return `$${entry.totalProfit.toLocaleString()}`;
    }
  };

  const formatAddress = (address: string, ensName?: string) => {
    if (ensName) return ensName;
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  return (
    <div className="min-h-screen py-6">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-[#FFD300] mb-4">Leaderboards</h1>
          <p className="text-xl text-[#AAAAAA] max-w-2xl mx-auto mb-2">
            Compete with the best players and climb the ranks. Updated every 10 minutes.
          </p>
          <p className="text-sm text-gray-500">
            Last updated: {lastUpdate.toLocaleTimeString()}
          </p>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-4 mb-8 justify-center">
          <div className="flex bg-gray-800 rounded-lg p-1">
            {(['daily', 'weekly', 'monthly', 'all-time'] as const).map((period) => (
              <button
                key={period}
                onClick={() => setSelectedPeriod(period)}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                  selectedPeriod === period
                    ? 'bg-[#FFD300] text-black'
                    : 'text-[#AAAAAA] hover:text-white'
                }`}
              >
                {period.charAt(0).toUpperCase() + period.slice(1).replace('-', ' ')}
              </button>
            ))}
          </div>
          <div className="flex bg-gray-800 rounded-lg p-1">
            {[
              { key: 'profit', label: 'Total Profit' },
              { key: 'volume', label: 'Volume' },
              { key: 'streak', label: 'Win Streak' },
              { key: 'roi', label: 'ROI' },
              { key: 'vault', label: 'Vault ROI' },
              { key: 'streamer', label: 'Streamer Accuracy' }
            ].map((metric) => (
              <button
                key={metric.key}
                onClick={() => setSelectedMetric(metric.key as any)}
                className={`px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  selectedMetric === metric.key
                    ? 'bg-[#FFD300] text-black'
                    : 'text-[#AAAAAA] hover:text-white'
                }`}
              >
                {metric.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Leaderboard */}
          <div className="lg:col-span-2">
            <div className="bg-gray-800 rounded-xl overflow-hidden">
              <div className="p-6 border-b border-gray-700">
                <h2 className="text-xl font-bold text-[#FFD300]">Top Players</h2>
              </div>
              
              {loading ? (
                <div className="p-8 text-center">
                  <div className="animate-spin w-8 h-8 border-2 border-[#FFD300] border-t-transparent rounded-full mx-auto mb-4"></div>
                  <p className="text-[#AAAAAA]">Loading leaderboard...</p>
                </div>
              ) : (
                <div className="divide-y divide-gray-700">
                  {leaderboardData.map((player, index) => {
                    const rankChange = getRankChange(player.rank, player.previousRank);
                    const isTopThree = player.rank <= 3;
                    
                    return (
                      <div 
                        key={player.walletAddress} 
                        className={`p-6 hover:bg-gray-700 transition-colors group relative ${
                          isTopThree ? 'bg-gradient-to-r from-gray-800 to-gray-700' : ''
                        }`}
                      >
                        {/* Top 3 Special Styling */}
                        {isTopThree && (
                          <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-[#FFD300] to-orange-500"></div>
                        )}
                        
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-4">
                            {/* Rank */}
                            <div className="text-center min-w-[3rem]">
                              <div className={`text-2xl font-bold ${isTopThree ? 'text-[#FFD300]' : 'text-white'}`}>
                                #{player.rank}
                              </div>
                              <div className="flex items-center justify-center space-x-1 text-xs">
                                {rankChange.icon}
                                <span className="text-[#AAAAAA]">{rankChange.change}</span>
                              </div>
                            </div>
                            
                            {/* Avatar */}
                            <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                              isTopThree 
                                ? 'bg-gradient-to-r from-[#FFD300] to-orange-500' 
                                : 'bg-gradient-to-r from-gray-600 to-gray-500'
                            }`}>
                              <span className="text-black font-bold">{player.avatar}</span>
                            </div>
                            
                            {/* Player Info */}
                            <div>
                              <div className="flex items-center space-x-2">
                                <h3 className="font-bold text-lg">{formatAddress(player.walletAddress, player.ensName)}</h3>
                                {getBadgeIcon(player.badge)}
                              </div>
                              <div className={`text-sm font-medium ${getTierColor(player.tier)}`}>
                                {player.tier} Tier
                              </div>
                            </div>
                          </div>
                          
                          {/* Metric Value */}
                          <div className="text-right">
                            <div className="text-2xl font-bold text-green-400">
                              {getMetricValue(player, selectedMetric)}
                            </div>
                            <button className="text-sm text-[#FFD300] hover:text-orange-400 transition-colors">
                              Back Vault
                            </button>
                          </div>
                        </div>
                        
                        {/* Recent Activity Tooltip */}
                        <div className="mt-4 opacity-0 group-hover:opacity-100 transition-opacity">
                          <div className="text-xs text-[#AAAAAA]">
                            <strong>Recent Activity:</strong>
                            <ul className="mt-1 space-y-1">
                              {player.recentActivity.map((activity, idx) => (
                                <li key={idx}>• {activity}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Active Challenges */}
            <div className="bg-gray-800 rounded-xl p-6">
              <h2 className="text-xl font-bold text-[#FFD300] mb-4">Active Challenges</h2>
              <div className="space-y-4">
                {challenges.filter(c => c.isActive).map((challenge) => (
                  <div key={challenge.id} className="bg-gray-700 rounded-lg p-4">
                    <div className="flex items-start justify-between mb-2">
                      <h3 className="font-semibold text-lg">{challenge.title}</h3>
                      <div className={`px-2 py-1 rounded text-xs font-medium ${
                        challenge.type === 'daily' ? 'bg-green-900 text-green-300' :
                        challenge.type === 'weekly' ? 'bg-blue-900 text-blue-300' :
                        'bg-purple-900 text-purple-300'
                      }`}>
                        {challenge.type.toUpperCase()}
                      </div>
                    </div>
                    <p className="text-sm text-[#AAAAAA] mb-3">{challenge.description}</p>
                    
                    {/* Progress Bar */}
                    <div className="mb-3">
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-[#AAAAAA]">Progress</span>
                        <span className="text-[#FFD300]">{challenge.progress}%</span>
                      </div>
                      <div className="w-full bg-gray-600 rounded-full h-2">
                        <div 
                          className="bg-gradient-to-r from-[#FFD300] to-orange-500 h-2 rounded-full transition-all duration-300"
                          style={{ width: `${challenge.progress}%` }}
                        />
                      </div>
                    </div>
                    
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[#AAAAAA]">Prize:</span>
                        <span className="text-[#FFD300] font-semibold">{challenge.prize}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#AAAAAA]">Participants:</span>
                        <span className="text-white">{challenge.participants.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#AAAAAA]">Time Left:</span>
                        <span className="text-orange-400">{challenge.timeLeft}</span>
                      </div>
                    </div>
                    
                    <div className="text-xs text-[#AAAAAA] mt-2 p-2 bg-gray-600 rounded">
                      <strong>Requirement:</strong> {challenge.requirement}
                    </div>
                    
                    <button className="w-full bg-[#FFD300] text-black px-4 py-2 rounded font-semibold hover:bg-orange-500 transition-colors mt-3 text-sm">
                      Join Challenge
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Personal Stats */}
            {isConnected && (
              <div className="bg-gray-800 rounded-xl p-6">
                <h2 className="text-xl font-bold text-[#FFD300] mb-4">Your Stats</h2>
                <div className="space-y-3">
                  <div className="flex justify-between">
                    <span className="text-[#AAAAAA]">Current Rank:</span>
                    <span className="text-[#FFD300] font-semibold">#47</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#AAAAAA]">Total Profit:</span>
                    <span className="text-green-400 font-semibold">+$8,945</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#AAAAAA]">Win Streak:</span>
                    <span className="text-[#FFD300] font-semibold">7</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#AAAAAA]">Tier:</span>
                    <span className="text-gray-300 font-semibold">Silver</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#AAAAAA]">Vault ROI:</span>
                    <span className="text-green-400 font-semibold">+12.4%</span>
                  </div>
                </div>
              </div>
            )}

            {/* Quick Stats */}
            <div className="bg-gray-800 rounded-xl p-6">
              <h2 className="text-xl font-bold text-[#FFD300] mb-4">Platform Stats</h2>
              <div className="grid grid-cols-2 gap-4">
                <div className="text-center">
                  <div className="text-2xl font-bold text-[#FFD300]">8,934</div>
                  <div className="text-xs text-[#AAAAAA]">Active Players</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-[#FFD300]">$2.4M</div>
                  <div className="text-xs text-[#AAAAAA]">Total Volume</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-[#FFD300]">156</div>
                  <div className="text-xs text-[#AAAAAA]">Active Vaults</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-[#FFD300]">24</div>
                  <div className="text-xs text-[#AAAAAA]">Live Challenges</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Leaderboard;