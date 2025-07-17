import React, { useState, useEffect, useCallback } from 'react';
import { 
  Users, DollarSign, TrendingUp, Award, Zap, Clock, Target, Trophy,
  Plus, RefreshCw, AlertTriangle, CheckCircle, X, Filter, Search
} from 'lucide-react';
import { useSecureWallet } from '../contexts/SecureWalletProvider';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import { ColorTokens } from '../styles/tokens';

interface BettingPool {
  id: string;
  title: string;
  description: string;
  creator: string;
  createdAt: Date;
  expiresAt: Date;
  status: 'active' | 'closed' | 'resolved';
  totalVolume: number;
  participants: number;
  options: BettingOption[];
  category: 'gaming' | 'sports' | 'entertainment' | 'crypto';
  minBet: number;
  maxBet: number;
  resolutionSource: string;
  tags: string[];
}

interface BettingOption {
  id: string;
  title: string;
  description: string;
  odds: number;
  totalBets: number;
  betCount: number;
  isWinner?: boolean;
}

interface UserBet {
  id: string;
  poolId: string;
  optionId: string;
  amount: number;
  timestamp: Date;
  status: 'active' | 'won' | 'lost' | 'refunded';
  payout?: number;
}

const StreamerBetting: React.FC = () => {
  const { connected, publicKey } = useSecureWallet();
  const [bettingPools, setBettingPools] = useState<BettingPool[]>([]);
  const [userBets, setUserBets] = useState<UserBet[]>([]);
  const [showCreatePool, setShowCreatePool] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'volume' | 'participants' | 'expiry'>('volume');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchBettingPools = async () => {
      setLoading(true);
      try {
        // TODO: Replace with actual API call to backend
        // const response = await fetch('/api/betting-pools');
        // const data = await response.json();
        // setBettingPools(data.pools);
        // setUserBets(data.userBets);
        
        // For now, show empty state
        setBettingPools([]);
        setUserBets([]);
      } catch (error) {
        console.error('Failed to fetch betting pools:', error);
        setBettingPools([]);
        setUserBets([]);
      } finally {
        setLoading(false);
      }
    };

    fetchBettingPools();
  }, []);

  const filteredPools = bettingPools.filter(pool => {
    const matchesCategory = selectedCategory === 'all' || pool.category === selectedCategory;
    const matchesSearch = pool.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         pool.description.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const sortedPools = [...filteredPools].sort((a, b) => {
    switch (sortBy) {
      case 'volume':
        return b.totalVolume - a.totalVolume;
      case 'participants':
        return b.participants - a.participants;
      case 'expiry':
        return a.expiresAt.getTime() - b.expiresAt.getTime();
      default:
        return 0;
    }
  });

  const renderPoolCard = (pool: BettingPool) => (
    <Card key={pool.id} className="mb-4" hover>
      <div className="p-6">
        <div className="flex justify-between items-start mb-4">
          <div>
            <h3 className="text-xl font-bold text-white mb-2">{pool.title}</h3>
            <p className="text-gray-300 text-sm mb-3">{pool.description}</p>
            <div className="flex items-center gap-2 text-sm text-gray-400">
              <Users className="w-4 h-4" />
              <span>{pool.participants} participants</span>
              <DollarSign className="w-4 h-4 ml-4" />
              <span>{pool.totalVolume.toFixed(2)} SOL</span>
              <Clock className="w-4 h-4 ml-4" />
              <span>Ends {pool.expiresAt.toLocaleDateString()}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`px-2 py-1 rounded text-xs font-medium ${
              pool.status === 'active' 
                ? 'bg-green-900 text-green-300' 
                : 'bg-gray-700 text-gray-300'
            }`}>
              {pool.status.toUpperCase()}
            </span>
            <span className="px-2 py-1 rounded text-xs bg-gray-700 text-gray-300">
              {pool.category}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {pool.options.map((option) => (
            <div key={option.id} className="border border-gray-700 rounded-lg p-4">
              <div className="flex justify-between items-start mb-2">
                <h4 className="font-semibold text-white">{option.title}</h4>
                <span className="text-yellow-400 font-bold">{option.odds}x</span>
              </div>
              <p className="text-sm text-gray-400 mb-3">{option.description}</p>
              <div className="flex justify-between items-center text-sm text-gray-400 mb-3">
                <span>{option.betCount} bets</span>
                <span>{option.totalBets.toFixed(2)} SOL</span>
              </div>
              <Button
                size="small"
                className="w-full"
                disabled={!connected || pool.status !== 'active'}
              >
                {connected ? 'Place Bet' : 'Connect Wallet'}
              </Button>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );

  const CreatePoolModal = () => (
    <Modal
      isOpen={showCreatePool}
      onClose={() => setShowCreatePool(false)}
      title="Create Betting Pool"
    >
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            Pool Title
          </label>
          <Input placeholder="Enter a clear, descriptive title" />
        </div>
        
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            Description
          </label>
          <textarea 
            className="w-full px-3 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white"
            rows={3}
            placeholder="Describe what this pool is about..."
          />
        </div>
        
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Category
            </label>
            <select className="w-full px-3 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white">
              <option value="gaming">Gaming</option>
              <option value="sports">Sports</option>
              <option value="crypto">Crypto</option>
              <option value="entertainment">Entertainment</option>
            </select>
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Expires At
            </label>
            <Input type="datetime-local" />
          </div>
        </div>
        
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Min Bet (SOL)
            </label>
            <Input type="number" step="0.01" placeholder="0.1" />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Max Bet (SOL)
            </label>
            <Input type="number" step="0.01" placeholder="100" />
          </div>
        </div>
        
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            Resolution Source
          </label>
          <Input placeholder="How will this be resolved? (e.g., CoinGecko API)" />
        </div>
        
        <div className="flex justify-end gap-3 mt-6">
          <Button variant="secondary" onClick={() => setShowCreatePool(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!connected}>
            Create Pool
          </Button>
        </div>
      </div>
    </Modal>
  );

  return (
    <div className="min-h-screen bg-black p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold text-white mb-2">Betting Pools</h1>
            <p className="text-gray-400">
              Create and participate in community betting pools
            </p>
          </div>
          <Button
            variant="primary"
            onClick={() => setShowCreatePool(true)}
            disabled={!connected}
            icon={<Plus className="w-4 h-4" />}
          >
            Create Pool
          </Button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-4 mb-6">
          <div className="flex-1 min-w-64">
            <Input
              placeholder="Search pools..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              icon={<Search className="w-4 h-4" />}
            />
          </div>
          
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white"
          >
            <option value="all">All Categories</option>
            <option value="gaming">Gaming</option>
            <option value="sports">Sports</option>
            <option value="crypto">Crypto</option>
            <option value="entertainment">Entertainment</option>
          </select>
          
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-3 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white"
          >
            <option value="volume">Sort by Volume</option>
            <option value="participants">Sort by Participants</option>
            <option value="expiry">Sort by Expiry</option>
          </select>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <Card className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-yellow-500 rounded-lg">
                <Trophy className="w-5 h-5 text-black" />
              </div>
              <div>
                <p className="text-sm text-gray-400">Active Pools</p>
                <p className="text-xl font-bold text-white">{bettingPools.filter(p => p.status === 'active').length}</p>
              </div>
            </div>
          </Card>
          
          <Card className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-yellow-500 rounded-lg">
                <DollarSign className="w-5 h-5 text-black" />
              </div>
              <div>
                <p className="text-sm text-gray-400">Total Volume</p>
                <p className="text-xl font-bold text-white">
                  {bettingPools.reduce((sum, pool) => sum + pool.totalVolume, 0).toFixed(2)} SOL
                </p>
              </div>
            </div>
          </Card>
          
          <Card className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-yellow-500 rounded-lg">
                <Users className="w-5 h-5 text-black" />
              </div>
              <div>
                <p className="text-sm text-gray-400">Participants</p>
                <p className="text-xl font-bold text-white">
                  {bettingPools.reduce((sum, pool) => sum + pool.participants, 0)}
                </p>
              </div>
            </div>
          </Card>
          
          <Card className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-yellow-500 rounded-lg">
                <TrendingUp className="w-5 h-5 text-black" />
              </div>
              <div>
                <p className="text-sm text-gray-400">Avg. Odds</p>
                <p className="text-xl font-bold text-white">
                  {bettingPools.length > 0 
                    ? (bettingPools.reduce((sum, pool) => sum + pool.options.reduce((optSum, opt) => optSum + opt.odds, 0) / pool.options.length, 0) / bettingPools.length).toFixed(1) + 'x'
                    : '--'}
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* Pools List */}
        <div className="space-y-4">
          {loading ? (
            <div className="text-center py-8">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-yellow-500 mx-auto mb-4"></div>
              <p className="text-gray-400">Loading betting pools...</p>
            </div>
          ) : sortedPools.length === 0 ? (
            <div className="text-center py-12">
              <Trophy className="w-16 h-16 text-gray-600 mx-auto mb-4" />
              <p className="text-xl text-gray-400 mb-2">No Betting Pools Available</p>
              <p className="text-sm text-gray-500">
                {bettingPools.length === 0 
                  ? "Be the first to create a betting pool!" 
                  : "No pools match your search criteria"}
              </p>
            </div>
          ) : (
            sortedPools.map(renderPoolCard)
          )}
        </div>

        {/* Create Pool Modal */}
        <CreatePoolModal />
      </div>
    </div>
  );
};

export default StreamerBetting;