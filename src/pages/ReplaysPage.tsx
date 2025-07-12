import React, { useState } from 'react';
import { Play, Share, Download, Filter, Search, TrendingUp, TrendingDown } from 'lucide-react';

const ReplaysPage: React.FC = () => {
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  const replays = [
    {
      id: 'replay1',
      game: 'Dice',
      player: 'CryptoKing',
      betAmount: 50,
      multiplier: 9.9,
      payout: 495,
      profit: 445,
      timestamp: '2 hours ago',
      thumbnail: '🎲',
      isWin: true,
      riskLevel: 'high'
    },
    {
      id: 'replay2',
      game: 'Crash',
      player: 'DiamondHands',
      betAmount: 25,
      multiplier: 2.4,
      payout: 60,
      profit: 35,
      timestamp: '4 hours ago',
      thumbnail: '🚀',
      isWin: true,
      riskLevel: 'medium'
    },
    {
      id: 'replay3',
      game: 'Plinko',
      player: 'BetMaster',
      betAmount: 100,
      multiplier: 0,
      payout: 0,
      profit: -100,
      timestamp: '6 hours ago',
      thumbnail: '🎯',
      isWin: false,
      riskLevel: 'low'
    },
    {
      id: 'replay4',
      game: 'Mines',
      player: 'LuckyStrike',
      betAmount: 75,
      multiplier: 5.2,
      payout: 390,
      profit: 315,
      timestamp: '8 hours ago',
      thumbnail: '💎',
      isWin: true,
      riskLevel: 'high'
    },
    {
      id: 'replay5',
      game: 'Limbo',
      player: 'GambitGuru',
      betAmount: 30,
      multiplier: 15.7,
      payout: 471,
      profit: 441,
      timestamp: '12 hours ago',
      thumbnail: '📈',
      isWin: true,
      riskLevel: 'extreme'
    },
    {
      id: 'replay6',
      game: 'Wheel',
      player: 'SpinMaster',
      betAmount: 20,
      multiplier: 0,
      payout: 0,
      profit: -20,
      timestamp: '1 day ago',
      thumbnail: '🎡',
      isWin: false,
      riskLevel: 'medium'
    }
  ];

  const getRiskColor = (risk: string) => {
    switch (risk) {
      case 'low': return 'text-green-400';
      case 'medium': return 'text-yellow-400';
      case 'high': return 'text-orange-400';
      case 'extreme': return 'text-red-400';
      default: return 'text-gray-400';
    }
  };

  const ReplayCard = ({ replay }: { replay: typeof replays[0] }) => (
    <div className="bg-gray-800 rounded-xl p-6 border border-gray-700 hover:border-[#FFD300] transition-all duration-300 group">
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center space-x-3">
          <div className="w-12 h-12 bg-gray-700 rounded-lg flex items-center justify-center text-2xl">
            {replay.thumbnail}
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">{replay.game}</h3>
            <p className="text-[#AAAAAA] text-sm">by {replay.player}</p>
          </div>
        </div>
        <div className="text-right">
          <div className={`text-lg font-bold ${replay.isWin ? 'text-green-400' : 'text-red-400'}`}>
            {replay.isWin ? '+' : ''}{replay.profit} ETH
          </div>
          <div className="text-sm text-[#AAAAAA]">{replay.timestamp}</div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-4">
        <div className="text-center">
          <div className="text-lg font-semibold text-white">{replay.betAmount}</div>
          <div className="text-xs text-[#AAAAAA]">Bet Amount</div>
        </div>
        <div className="text-center">
          <div className="text-lg font-semibold text-[#FFD300]">{replay.multiplier}x</div>
          <div className="text-xs text-[#AAAAAA]">Multiplier</div>
        </div>
        <div className="text-center">
          <div className="text-lg font-semibold text-white">{replay.payout}</div>
          <div className="text-xs text-[#AAAAAA]">Payout</div>
        </div>
      </div>

      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-2">
          <span className="text-sm text-[#AAAAAA]">Risk:</span>
          <span className={`text-sm font-semibold ${getRiskColor(replay.riskLevel)}`}>
            {replay.riskLevel.toUpperCase()}
          </span>
        </div>
        <div className="flex items-center space-x-1">
          {replay.isWin ? (
            <TrendingUp className="w-4 h-4 text-green-400" />
          ) : (
            <TrendingDown className="w-4 h-4 text-red-400" />
          )}
        </div>
      </div>

      <div className="flex space-x-2">
        <button className="flex-1 bg-[#FFD300] text-black px-4 py-2 rounded-lg font-semibold hover:bg-[#FFA500] transition-colors flex items-center justify-center space-x-2">
          <Play className="w-4 h-4" />
          <span>Watch</span>
        </button>
        <button className="bg-gray-700 text-white px-4 py-2 rounded-lg font-semibold hover:bg-gray-600 transition-colors">
          <Share className="w-4 h-4" />
        </button>
        <button className="bg-gray-700 text-white px-4 py-2 rounded-lg font-semibold hover:bg-gray-600 transition-colors">
          <Download className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="text-center mb-8">
        <h1 className="text-4xl font-bold text-[#FFD300] mb-4">Replays</h1>
        <p className="text-xl text-[#AAAAAA] max-w-2xl mx-auto">
          Watch epic wins, analyze strategies, and share your best moments with the community.
        </p>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col md:flex-row gap-4 mb-8">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[#AAAAAA]" />
          <input
            type="text"
            placeholder="Search replays by player or game..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-gray-800 text-white pl-10 pr-4 py-3 rounded-lg border border-gray-700 focus:border-[#FFD300] focus:outline-none"
          />
        </div>
        
        <div className="flex space-x-2">
          <div className="flex bg-gray-800 rounded-lg p-1 border border-gray-700">
            {[
              { key: 'all', label: 'All' },
              { key: 'wins', label: 'Wins' },
              { key: 'big-wins', label: 'Big Wins' },
              { key: 'recent', label: 'Recent' }
            ].map((filter) => (
              <button
                key={filter.key}
                onClick={() => setSelectedFilter(filter.key)}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                  selectedFilter === filter.key
                    ? 'bg-[#FFD300] text-black'
                    : 'text-[#AAAAAA] hover:text-white'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
          
          <button className="bg-gray-800 text-white px-4 py-2 rounded-lg border border-gray-700 hover:bg-gray-700 transition-colors flex items-center space-x-2">
            <Filter className="w-4 h-4" />
            <span>Filter</span>
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
        <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
          <div className="text-2xl font-bold text-[#FFD300] mb-1">2,847</div>
          <div className="text-sm text-[#AAAAAA]">Total Replays</div>
        </div>
        <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
          <div className="text-2xl font-bold text-green-400 mb-1">1,923</div>
          <div className="text-sm text-[#AAAAAA]">Winning Replays</div>
        </div>
        <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
          <div className="text-2xl font-bold text-[#FFD300] mb-1">156</div>
          <div className="text-sm text-[#AAAAAA]">Shared Today</div>
        </div>
        <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
          <div className="text-2xl font-bold text-[#FFD300] mb-1">89K</div>
          <div className="text-sm text-[#AAAAAA]">Total Views</div>
        </div>
      </div>

      {/* Replays Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {replays.map((replay) => (
          <ReplayCard key={replay.id} replay={replay} />
        ))}
      </div>

      {/* Load More */}
      <div className="text-center mt-8">
        <button className="bg-gray-800 text-white px-8 py-3 rounded-lg font-semibold hover:bg-gray-700 transition-colors border border-gray-700">
          Load More Replays
        </button>
      </div>
    </div>
  );
};

export default ReplaysPage;