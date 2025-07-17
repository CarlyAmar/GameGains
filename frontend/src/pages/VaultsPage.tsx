import React, { useState, useEffect } from 'react';
import { Users, DollarSign, Shield, TrendingUp, Target } from 'lucide-react';
import { ColorTokens, TypographyTokens, SpacingTokens } from '../styles/tokens';
import { useWallet } from '../contexts/WalletContext';
import VaultCard from '../components/enhanced/VaultCard';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';

interface Vault {
  id: string;
  name: string;
  type: 'House' | 'Player';
  playerAddress?: string;
  ensName?: string;
  pnl24h: number;
  pnl7d: number;
  pnlAll: number;
  winRate: number;
  supporters: number;
  tvl: number;
  isStarred: boolean;
  isVerified: boolean;
  contractAddress: string;
  performance: number[];
  recentGames: string[];
  riskLevel: 'Low' | 'Medium' | 'High';
  minDeposit: number;
  maxDeposit: number;
  withdrawalFee: number;
}

interface VaultTransaction {
  id: string;
  type: 'deposit' | 'withdrawal' | 'profit' | 'loss';
  amount: number;
  timestamp: Date;
  txHash: string;
}

const VaultsPage: React.FC = () => {
  const { isConnected, address, network } = useWallet();
  const [selectedVault, setSelectedVault] = useState<string | null>(null);
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'house' | 'player' | 'trending'>('all');
  const [sortBy, setSortBy] = useState<'tvl' | 'pnl' | 'winrate' | 'supporters'>('tvl');
  const [vaults, setVaults] = useState<Vault[]>([]);
  const [userVaults, setUserVaults] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchVaults = async () => {
      setLoading(true);
      try {
        // TODO: Replace with actual API call to backend
        // const response = await fetch('/api/vaults');
        // const data = await response.json();
        // setVaults(data.vaults);
        // setUserVaults(data.userVaults);
        
        // For now, show empty state
        setVaults([]);
        setUserVaults([]);
      } catch (error) {
        console.error('Failed to fetch vaults:', error);
        setVaults([]);
        setUserVaults([]);
      } finally {
        setLoading(false);
      }
    };

    fetchVaults();
  }, []);

  const filteredVaults = vaults.filter(vault => {
    switch (selectedFilter) {
      case 'house': return vault.type === 'House';
      case 'player': return vault.type === 'Player';
      case 'trending': return vault.pnl24h > 0;
      default: return true;
    }
  }).sort((a, b) => {
    switch (sortBy) {
      case 'tvl': return b.tvl - a.tvl;
      case 'pnl': return b.pnlAll - a.pnlAll;
      case 'winrate': return b.winRate - a.winRate;
      case 'supporters': return b.supporters - a.supporters;
      default: return 0;
    }
  });

  const formatAddress = (address: string, ensName?: string) => {
    if (ensName) return ensName;
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  const getRiskColor = (risk: string) => {
    switch (risk) {
      case 'Low': return 'text-green-400';
      case 'Medium': return 'text-yellow-400';
      case 'High': return 'text-red-400';
      default: return 'text-gray-400';
    }
  };

  return (
    <div 
      className="min-h-screen py-8"
      style={{ backgroundColor: ColorTokens.bgPrimary }}
    >
      <div className="max-w-7xl mx-auto px-6">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 
            className="text-5xl font-bold mb-6"
            style={{ 
              color: ColorTokens.accentPrimary,
              fontSize: TypographyTokens.scale.displayMedium.size,
              lineHeight: TypographyTokens.scale.displayMedium.lineHeight
            }}
          >
            Vaults
          </h1>
          <p 
            className="max-w-3xl mx-auto"
            style={{ 
              color: ColorTokens.textSecondary,
              fontSize: TypographyTokens.scale.bodyLarge.size
            }}
          >
            Non-custodial smart contract vaults where you can back top players or the house. All funds are secured by audited contracts.
          </p>
        </div>

        {/* Stats Overview */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-12">
          <Card variant="elevated" padding="large" className="text-center">
            <DollarSign className={`w-8 h-8 text-[${ColorTokens.accentPrimary}] mx-auto mb-3`} />
            <div 
              className={`text-3xl font-bold mb-2 font-[${TypographyTokens.fontMono}]`}
              style={{ color: ColorTokens.accentPrimary }}
            >
              $469K
            </div>
            <div style={{ color: ColorTokens.textSecondary }}>Total TVL</div>
          </Card>
          
          <Card variant="elevated" padding="large" className="text-center">
            <Users className={`w-8 h-8 text-[${ColorTokens.accentPrimary}] mx-auto mb-3`} />
            <div 
              className={`text-3xl font-bold mb-2 font-[${TypographyTokens.fontMono}]`}
              style={{ color: ColorTokens.accentPrimary }}
            >
              4,126
            </div>
            <div style={{ color: ColorTokens.textSecondary }}>Active Backers</div>
          </Card>
          
          <Card variant="elevated" padding="large" className="text-center">
            <TrendingUp className={`w-8 h-8 text-[${ColorTokens.success}] mx-auto mb-3`} />
            <div 
              className={`text-3xl font-bold mb-2 font-[${TypographyTokens.fontMono}]`}
              style={{ color: ColorTokens.success }}
            >
              +23.4%
            </div>
            <div style={{ color: ColorTokens.textSecondary }}>Avg. 7d Return</div>
          </Card>
          
          <Card variant="elevated" padding="large" className="text-center">
            <Shield className={`w-8 h-8 text-[${ColorTokens.accentPrimary}] mx-auto mb-3`} />
            <div 
              className={`text-3xl font-bold mb-2 font-[${TypographyTokens.fontMono}]`}
              style={{ color: ColorTokens.accentPrimary }}
            >
              100%
            </div>
            <div style={{ color: ColorTokens.textSecondary }}>Non-Custodial</div>
          </Card>
        </div>

        {/* Filters and Sorting */}
        <div className="flex flex-wrap gap-4 mb-8 justify-between">
          <div className="flex flex-wrap gap-2">
            {[
              { key: 'all', label: 'All Vaults' },
              { key: 'house', label: 'House Vaults' },
              { key: 'player', label: 'Player Vaults' },
              { key: 'trending', label: 'Trending' }
            ].map((filter) => (
              <Button
                key={filter.key}
                variant={selectedFilter === filter.key ? 'primary' : 'secondary'}
                size="medium"
                onClick={() => setSelectedFilter(filter.key as any)}
              >
                {filter.label}
              </Button>
            ))}
          </div>
          
          <div className="flex items-center space-x-2">
            <span 
              className="text-sm"
              style={{ color: ColorTokens.textSecondary }}
            >
              Sort by:
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className={`
                px-3 py-2 rounded-lg border text-sm
                bg-[${ColorTokens.bgTertiary}] text-[${ColorTokens.textPrimary}]
                border-[${ColorTokens.overlayLight}] 
                focus:border-[${ColorTokens.accentPrimary}] focus:outline-none
              `}
            >
              <option value="tvl">TVL</option>
              <option value="pnl">All-Time PNL</option>
              <option value="winrate">Win Rate</option>
              <option value="supporters">Supporters</option>
            </select>
          </div>
        </div>

        {/* Connection Notice */}
        {!isConnected && (
          <Card variant="outlined" padding="medium" className="mb-8">
            <div className="flex items-center space-x-2">
              <Target className={`w-5 h-5 text-[${ColorTokens.warning}]`} />
              <span style={{ color: ColorTokens.warning }}>
                Connect your wallet to back vaults and track your investments
              </span>
            </div>
          </Card>
        )}

        {/* Vaults Grid */}
        {loading ? (
          <div className="text-center py-12">
            <div className={`animate-spin w-12 h-12 border-2 border-[${ColorTokens.accentPrimary}] border-t-transparent rounded-full mx-auto mb-4`} />
            <p style={{ color: ColorTokens.textSecondary }}>Loading vaults...</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredVaults.map((vault) => (
              <VaultCard 
                key={vault.id} 
                vault={vault}
                isUserBacking={userVaults.includes(vault.id)}
                onBack={() => console.log('Back vault:', vault.id)}
                onWithdraw={() => console.log('Withdraw from vault:', vault.id)}
                onViewDetails={() => console.log('View details:', vault.id)}
              />
            ))}
          </div>
        )}

        {/* How It Works */}
        <div className="mt-20">
          <h2 
            className="text-center mb-12 font-bold"
            style={{ 
              color: ColorTokens.accentPrimary,
              fontSize: TypographyTokens.scale.displaySmall.size
            }}
          >
            How Vaults Work
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="text-center">
              <div 
                className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
                style={{ backgroundColor: ColorTokens.accentPrimary }}
              >
                <span className="text-2xl font-bold text-black">1</span>
              </div>
              <h3 
                className="text-xl font-semibold mb-2"
                style={{ color: ColorTokens.textPrimary }}
              >
                Choose a Vault
              </h3>
              <p style={{ color: ColorTokens.textSecondary }}>
                Select a house vault or back a top player based on their performance history and risk level.
              </p>
            </div>
            <div className="text-center">
              <div 
                className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
                style={{ backgroundColor: ColorTokens.accentPrimary }}
              >
                <span className="text-2xl font-bold text-black">2</span>
              </div>
              <h3 
                className="text-xl font-semibold mb-2"
                style={{ color: ColorTokens.textPrimary }}
              >
                Deposit Funds
              </h3>
              <p style={{ color: ColorTokens.textSecondary }}>
                Your funds are secured by audited smart contracts. You maintain full control and can withdraw anytime.
              </p>
            </div>
            <div className="text-center">
              <div 
                className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
                style={{ backgroundColor: ColorTokens.accentPrimary }}
              >
                <span className="text-2xl font-bold text-black">3</span>
              </div>
              <h3 
                className="text-xl font-semibold mb-2"
                style={{ color: ColorTokens.textPrimary }}
              >
                Track Performance
              </h3>
              <p style={{ color: ColorTokens.textSecondary }}>
                Monitor real-time performance, PNL, and detailed analytics of your vault investments.
              </p>
            </div>
            <div className="text-center">
              <div 
                className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
                style={{ backgroundColor: ColorTokens.accentPrimary }}
              >
                <span className="text-2xl font-bold text-black">4</span>
              </div>
              <h3 
                className="text-xl font-semibold mb-2"
                style={{ color: ColorTokens.textPrimary }}
              >
                Earn Returns
              </h3>
              <p style={{ color: ColorTokens.textSecondary }}>
                Share in the profits based on vault performance. Withdraw your funds plus earnings anytime.
              </p>
            </div>
          </div>
        </div>

        {/* Security Notice */}
        <Card variant="elevated" padding="large" className="mt-12">
          <div className="text-center">
            <Shield className={`w-12 h-12 text-[${ColorTokens.accentPrimary}] mx-auto mb-4`} />
            <h3 
              className="text-2xl font-bold mb-6"
              style={{ color: ColorTokens.accentPrimary }}
            >
              Security & Compliance
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm text-[#AAAAAA]">
              <div>
                <h4 
                  className="font-semibold mb-2"
                  style={{ color: ColorTokens.textPrimary }}
                >
                  Smart Contract Audited
                </h4>
                <p style={{ color: ColorTokens.textSecondary }}>
                  All vault contracts have been audited by leading security firms and are open source.
                </p>
              </div>
              <div>
                <h4 
                  className="font-semibold mb-2"
                  style={{ color: ColorTokens.textPrimary }}
                >
                  Non-Custodial
                </h4>
                <p style={{ color: ColorTokens.textSecondary }}>
                  You maintain full control of your funds. No central authority can access your deposits.
                </p>
              </div>
              <div>
                <h4 
                  className="font-semibold mb-2"
                  style={{ color: ColorTokens.textPrimary }}
                >
                  Regulatory Compliant
                </h4>
                <p style={{ color: ColorTokens.textSecondary }}>
                  No promised returns. Performance is based on actual gaming results and market conditions.
                </p>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};

export default VaultsPage;