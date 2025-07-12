import React, { useState, useEffect } from 'react';
import { Play, Users, Clock, TrendingUp, DollarSign, Eye, Zap, Target, Trophy } from 'lucide-react';
import { useWallet } from '../contexts/WalletContext';

interface StreamerPrediction {
  id: string;
  streamerId: string;
  streamerName: string;
  streamerAvatar: string;
  platform: 'Twitch' | 'YouTube' | 'Kick';
  viewers: number;
  isLive: boolean;
  prediction: string;
  description: string;
  category: 'survival' | 'multiplier' | 'streak' | 'volume';
  yesOdds: number;
  noOdds: number;
  yesPool: number;
  noPool: number;
  totalPool: number;
  timeLeft: string;
  timeLeftMs: number;
  contractAddress: string;
  isVerified: boolean;
  accuracy: number;
  recentPredictions: string[];
  streamUrl: string;
}

interface StreamerStats {
  totalPredictions: number;
  accuracy: number;
  totalVolume: number;
  followers: number;
  avgViewers: number;
}

const StreamerBetting: React.FC = () => {
  const { isConnected, address, network } = useWallet();
  const [selectedBet, setSelectedBet] = useState<string | null>(null);
  const [betAmount, setBetAmount] = useState(10);
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'live' | 'ending-soon' | 'high-stakes'>('all');
  const [selectedPlatform, setSelectedPlatform] = useState<'all' | 'Twitch' | 'YouTube' | 'Kick'>('all');
  const [predictions, setPredictions] = useState<StreamerPrediction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchPredictions = async () => {
      setLoading(true);
      // Simulate API call
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      const mockPredictions: StreamerPrediction[] = [
        {
          id: 'pred-1',
          streamerId: 'cryptoace',
          streamerName: 'CryptoAce',
          streamerAvatar: 'CA',
          platform: 'Twitch',
          viewers: 1247,
          isLive: true,
          prediction: 'Will survive 5 waves in Mines',
          description: 'Playing Mines with 3 mines, needs to survive 5 consecutive waves without hitting a mine',
          category: 'survival',
          yesOdds: 2.4,
          noOdds: 1.6,
          yesPool: 2400,
          noPool: 3600,
          totalPool: 6000,
          timeLeft: '12m 34s',
          timeLeftMs: 754000,
          contractAddress: '0x742d35Cc6634C0532925a3b8D4dDcE',
          isVerified: true,
          accuracy: 87.5,
          recentPredictions: ['✓ Hit 10x on Crash', '✗ Survive 3 Mines waves', '✓ Win 5 Dice in a row'],
          streamUrl: 'https://twitch.tv/cryptoace'
        },
        {
          id: 'pred-2',
          streamerId: 'betqueen',
          streamerName: 'BetQueen',
          streamerAvatar: 'BQ',
          platform: 'YouTube',
          viewers: 834,
          isLive: true,
          prediction: 'Will hit 100x multiplier in Crash',
          description: 'Attempting to hit 100x or higher multiplier in Crash game within next 10 attempts',
          category: 'multiplier',
          yesOdds: 8.5,
          noOdds: 1.1,
          yesPool: 890,
          noPool: 7800,
          totalPool: 8690,
          timeLeft: '25m 17s',
          timeLeftMs: 1517000,
          contractAddress: '0x8ba1f109551bD432803012645Hac136c',
          isVerified: true,
          accuracy: 82.1,
          recentPredictions: ['✓ 15-game win streak', '✓ Hit 50x Limbo', '✗ Survive 10 HiLo'],
          streamUrl: 'https://youtube.com/betqueen'
        },
        {
          id: 'pred-3',
          streamerId: 'diceking',
          streamerName: 'DiceKing',
          streamerAvatar: 'DK',
          platform: 'Kick',
          viewers: 2156,
          isLive: false,
          prediction: 'Will win 10 Dice games in a row',
          description: 'Consecutive wins on Dice with 50% win chance, no losses allowed',
          category: 'streak',
          yesOdds: 3.2,
          noOdds: 1.3,
          yesPool: 1800,
          noPool: 4200,
          totalPool: 6000,
          timeLeft: '8m 45s',
          timeLeftMs: 525000,
          contractAddress: '0x1f9840a85d5aF5bf1D1762F925BDADdC',
          isVerified: false,
          accuracy: 79.3,
          recentPredictions: ['✗ Hit 25x Plinko', '✓ Win 5 Blackjack', '✓ Profit $1000'],
          streamUrl: 'https://kick.com/diceking'
        },
        {
          id: 'pred-4',
          streamerId: 'wheelmaster',
          streamerName: 'WheelMaster',
          streamerAvatar: 'WM',
          platform: 'Twitch',
          viewers: 567,
          isLive: true,
          prediction: 'Will profit $500 in next hour',
          description: 'Net profit of $500 or more within the next 60 minutes of gameplay',
          category: 'volume',
          yesOdds: 1.8,
          noOdds: 2.1,
          yesPool: 3200,
          noPool: 2800,
          totalPool: 6000,
          timeLeft: '45m 12s',
          timeLeftMs: 2712000,
          contractAddress: '0xA0b86a33E6842c8f606c3C725c6c2e0e',
          isVerified: true,
          accuracy: 75.8,
          recentPredictions: ['✓ Profit $300', '✗ Hit 20x Wheel', '✓ 8-game streak'],
          streamUrl: 'https://twitch.tv/wheelmaster'
        }
      ];

      setPredictions(mockPredictions);
      setLoading(false);
    };

    fetchPredictions();
    
    // Update countdown timers every second
    const interval = setInterval(() => {
      setPredictions(prev => prev.map(pred => ({
        ...pred,
        timeLeftMs: Math.max(0, pred.timeLeftMs - 1000),
        timeLeft: formatTimeLeft(Math.max(0, pred.timeLeftMs - 1000))
      })));
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const formatTimeLeft = (ms: number) => {
    const minutes = Math.floor(ms / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);
    return `${minutes}m ${seconds}s`;
  };

  const filteredPredictions = predictions.filter(pred => {
    if (selectedFilter === 'live' && !pred.isLive) return false;
    if (selectedFilter === 'ending-soon' && pred.timeLeftMs > 600000) return false; // 10 minutes
    if (selectedFilter === 'high-stakes' && pred.totalPool < 5000) return false;
    if (selectedPlatform !== 'all' && pred.platform !== selectedPlatform) return false;
    return true;
  });

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'survival': return <Target className="w-4 h-4" />;
      case 'multiplier': return <Zap className="w-4 h-4" />;
      case 'streak': return <Trophy className="w-4 h-4" />;
      case 'volume': return <DollarSign className="w-4 h-4" />;
      default: return <Target className="w-4 h-4" />;
    }
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'survival': return 'text-orange-400';
      case 'multiplier': return 'text-purple-400';
      case 'streak': return 'text-green-400';
      case 'volume': return 'text-blue-400';
      default: return 'text-gray-400';
    }
  };

  const PredictionCard = ({ prediction }: { prediction: StreamerPrediction }) => (
    <div className="bg-gray-800 rounded-xl p-6 hover:bg-gray-700 transition-all duration-300 border border-gray-700">
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center space-x-3">
          <div className="relative">
            <div className="w-12 h-12 bg-gradient-to-r from-[#FFD300] to-orange-500 rounded-full flex items-center justify-center">
              <span className="text-black font-bold text-lg">{prediction.streamerAvatar}</span>
            </div>
            {prediction.isLive && (
              <div className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full flex items-center justify-center">
                <div className="w-2 h-2 bg-white rounded-full animate-pulse"></div>
              </div>
            )}
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-lg font-bold text-[#FFD300]">{prediction.streamerName}</h3>
              {prediction.isVerified && <div className="w-4 h-4 bg-blue-500 rounded-full flex items-center justify-center text-white text-xs">✓</div>}
            </div>
            <div className="flex items-center space-x-2 text-sm text-[#AAAAAA]">
              <span>{prediction.platform}</span>
              <span>•</span>
              <div className="flex items-center space-x-1">
                <Eye className="w-3 h-3" />
                <span>{prediction.viewers.toLocaleString()}</span>
              </div>
              <span>•</span>
              <span className="text-green-400">{prediction.accuracy}% accuracy</span>
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="flex items-center space-x-2">
            {prediction.isLive ? (
              <div className="flex items-center space-x-1 text-red-500 text-sm">
                <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                <span>LIVE</span>
              </div>
            ) : (
              <div className="text-gray-500 text-sm">Offline</div>
            )}
            <div className="flex items-center space-x-1 text-sm text-[#AAAAAA]">
              <Clock className="w-4 h-4" />
              <span className={prediction.timeLeftMs < 600000 ? 'text-red-400' : ''}>{prediction.timeLeft}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Prediction Details */}
      <div className="mb-4">
        <div className="flex items-center space-x-2 mb-2">
          <div className={getCategoryColor(prediction.category)}>
            {getCategoryIcon(prediction.category)}
          </div>
          <h4 className="font-semibold text-white">{prediction.prediction}</h4>
        </div>
        <p className="text-sm text-[#AAAAAA]">{prediction.description}</p>
      </div>

      {/* Betting Pools */}
      <div className="grid grid-cols-2 gap-4 mb-4">
        <div className="bg-green-900 bg-opacity-30 border border-green-500 rounded-lg p-4">
          <div className="text-center">
            <div className="text-2xl font-bold text-green-400 mb-1">{prediction.yesOdds}x</div>
            <div className="text-sm text-green-300 mb-2">YES</div>
            <div className="text-xs text-[#AAAAAA]">${prediction.yesPool.toLocaleString()}</div>
            <div className="text-xs text-green-300">{((prediction.yesPool / prediction.totalPool) * 100).toFixed(1)}%</div>
          </div>
        </div>
        <div className="bg-red-900 bg-opacity-30 border border-red-500 rounded-lg p-4">
          <div className="text-center">
            <div className="text-2xl font-bold text-red-400 mb-1">{prediction.noOdds}x</div>
            <div className="text-sm text-red-300 mb-2">NO</div>
            <div className="text-xs text-[#AAAAAA]">${prediction.noPool.toLocaleString()}</div>
            <div className="text-xs text-red-300">{((prediction.noPool / prediction.totalPool) * 100).toFixed(1)}%</div>
          </div>
        </div>
      </div>

      {/* Recent Predictions */}
      <div className="mb-4">
        <div className="text-sm text-[#AAAAAA] mb-2">Recent Predictions</div>
        <div className="space-y-1">
          {prediction.recentPredictions.map((recent, index) => (
            <div key={index} className="text-xs flex items-center space-x-2">
              <span className={recent.startsWith('✓') ? 'text-green-400' : 'text-red-400'}>
                {recent.slice(0, 1)}
              </span>
              <span className="text-gray-300">{recent.slice(2)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="space-y-3">
        <div className="flex space-x-2">
          <button 
            className="flex-1 bg-green-600 text-white px-4 py-2 rounded-lg font-semibold hover:bg-green-700 transition-colors disabled:opacity-50"
            disabled={!isConnected || prediction.timeLeftMs === 0}
          >
            Bet YES ({prediction.yesOdds}x)
          </button>
          <button 
            className="flex-1 bg-red-600 text-white px-4 py-2 rounded-lg font-semibold hover:bg-red-700 transition-colors disabled:opacity-50"
            disabled={!isConnected || prediction.timeLeftMs === 0}
          >
            Bet NO ({prediction.noOdds}x)
          </button>
        </div>
        <button 
          className="w-full bg-gray-700 text-white px-4 py-2 rounded-lg font-semibold hover:bg-gray-600 transition-colors flex items-center justify-center space-x-2"
          onClick={() => window.open(prediction.streamUrl, '_blank')}
        >
          <Play className="w-4 h-4" />
          <span>Watch Stream</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-[#FFD300] mb-4">Streamer Betting</h1>
          <p className="text-xl text-[#AAAAAA] max-w-2xl mx-auto">
            Bet on your favorite streamers' performance in real-time. All predictions are validated by smart contracts and oracles.
          </p>
        </div>

        {/* Stats Overview */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-12">
          <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
            <Play className="w-8 h-8 text-[#FFD300] mx-auto mb-2" />
            <div className="text-2xl font-bold text-[#FFD300] mb-1">47</div>
            <div className="text-sm text-[#AAAAAA]">Live Streams</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
            <DollarSign className="w-8 h-8 text-[#FFD300] mx-auto mb-2" />
            <div className="text-2xl font-bold text-[#FFD300] mb-1">$89K</div>
            <div className="text-sm text-[#AAAAAA]">Total Pool</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
            <Users className="w-8 h-8 text-[#FFD300] mx-auto mb-2" />
            <div className="text-2xl font-bold text-[#FFD300] mb-1">2,347</div>
            <div className="text-sm text-[#AAAAAA]">Active Bettors</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
            <TrendingUp className="w-8 h-8 text-green-400 mx-auto mb-2" />
            <div className="text-2xl font-bold text-green-400 mb-1">94%</div>
            <div className="text-sm text-[#AAAAAA]">Payout Rate</div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-4 mb-8 justify-between">
          <div className="flex flex-wrap gap-2">
            {[
              { key: 'all', label: 'All Predictions' },
              { key: 'live', label: 'Live Only' },
              { key: 'ending-soon', label: 'Ending Soon' },
              { key: 'high-stakes', label: 'High Stakes' }
            ].map((filter) => (
              <button
                key={filter.key}
                onClick={() => setSelectedFilter(filter.key as any)}
                className={`px-4 py-2 rounded-lg font-semibold text-sm transition-colors ${
                  selectedFilter === filter.key
                    ? 'bg-[#FFD300] text-black'
                    : 'bg-gray-700 text-white hover:bg-gray-600'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
          
          <div className="flex items-center space-x-2">
            <span className="text-sm text-[#AAAAAA]">Platform:</span>
            <select
              value={selectedPlatform}
              onChange={(e) => setSelectedPlatform(e.target.value as any)}
              className="bg-gray-700 text-white px-3 py-2 rounded border border-gray-600 focus:border-[#FFD300] focus:outline-none text-sm"
            >
              <option value="all">All Platforms</option>
              <option value="Twitch">Twitch</option>
              <option value="YouTube">YouTube</option>
              <option value="Kick">Kick</option>
            </select>
          </div>
        </div>

        {/* Connection Notice */}
        {!isConnected && (
          <div className="bg-yellow-900 bg-opacity-20 border border-yellow-700 rounded-lg p-4 mb-8">
            <div className="flex items-center space-x-2">
              <Target className="w-5 h-5 text-yellow-400" />
              <span className="text-yellow-300">Connect your wallet to place bets on streamer predictions</span>
            </div>
          </div>
        )}

        {/* Predictions Grid */}
        {loading ? (
          <div className="text-center py-12">
            <div className="animate-spin w-12 h-12 border-2 border-[#FFD300] border-t-transparent rounded-full mx-auto mb-4"></div>
            <p className="text-[#AAAAAA]">Loading predictions...</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredPredictions.map((prediction) => (
              <PredictionCard key={prediction.id} prediction={prediction} />
            ))}
          </div>
        )}

        {/* How It Works */}
        <div className="mt-20">
          <h2 className="text-3xl font-bold text-[#FFD300] text-center mb-12">How Streamer Betting Works</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="text-center">
              <div className="w-16 h-16 bg-[#FFD300] rounded-full flex items-center justify-center mx-auto mb-4">
                <span className="text-2xl font-bold text-black">1</span>
              </div>
              <h3 className="text-xl font-semibold mb-2">Choose Prediction</h3>
              <p className="text-[#AAAAAA] text-sm">Select a live streamer and their active prediction challenge with dynamic odds.</p>
            </div>
            <div className="text-center">
              <div className="w-16 h-16 bg-[#FFD300] rounded-full flex items-center justify-center mx-auto mb-4">
                <span className="text-2xl font-bold text-black">2</span>
              </div>
              <h3 className="text-xl font-semibold mb-2">Place Your Bet</h3>
              <p className="text-[#AAAAAA] text-sm">Bet YES or NO on the streamer's prediction with real-time odds based on pool distribution.</p>
            </div>
            <div className="text-center">
              <div className="w-16 h-16 bg-[#FFD300] rounded-full flex items-center justify-center mx-auto mb-4">
                <span className="text-2xl font-bold text-black">3</span>
              </div>
              <h3 className="text-xl font-semibold mb-2">Watch Live</h3>
              <p className="text-[#AAAAAA] text-sm">Follow the action live on stream and see if your prediction comes true in real-time.</p>
            </div>
            <div className="text-center">
              <div className="w-16 h-16 bg-[#FFD300] rounded-full flex items-center justify-center mx-auto mb-4">
                <span className="text-2xl font-bold text-black">4</span>
              </div>
              <h3 className="text-xl font-semibold mb-2">Collect Winnings</h3>
              <p className="text-[#AAAAAA] text-sm">Smart contracts and oracles automatically validate results and distribute winnings.</p>
            </div>
          </div>
        </div>

        {/* Oracle Validation */}
        <div className="mt-12 bg-gray-800 rounded-xl p-8 border border-gray-700">
          <div className="text-center">
            <div className="w-12 h-12 bg-[#FFD300] rounded-full flex items-center justify-center mx-auto mb-4">
              <Target className="w-6 h-6 text-black" />
            </div>
            <h3 className="text-2xl font-bold text-[#FFD300] mb-4">Oracle Validation System</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm text-[#AAAAAA]">
              <div>
                <h4 className="font-semibold text-white mb-2">AI-Powered Verification</h4>
                <p>Advanced AI analyzes stream metadata, game logs, and video content to verify prediction outcomes.</p>
              </div>
              <div>
                <h4 className="font-semibold text-white mb-2">Multi-Oracle Consensus</h4>
                <p>Multiple independent oracles must agree on the outcome before smart contracts execute payouts.</p>
              </div>
              <div>
                <h4 className="font-semibold text-white mb-2">Transparent Results</h4>
                <p>All verification data is publicly available and can be audited by the community for transparency.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StreamerBetting;