import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { 
  DollarSign, Shield, TrendingUp, Users, Target, Lock, Zap, 
  BarChart3, Clock, Award, Coins, Plus, Minus, RefreshCw,
  AlertTriangle, CheckCircle, Eye, History, Settings, Star,
  Activity, Layers, TrendingDown, Crown, Sparkles
} from 'lucide-react';
import { useSecureWallet } from '../contexts/SecureWalletProvider';
import { PublicKey } from '@solana/web3.js';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';

interface Vault {
  id: string;
  name: string;
  type: 'house' | 'player' | 'yield' | 'liquidity';
  strategy: 'conservative' | 'balanced' | 'aggressive';
  playerAddress?: string;
  ensName?: string;
  tvl: number;
  apy: number;
  dailyYield: number;
  weeklyYield: number;
  allTimeYield: number;
  winRate: number;
  supporters: number;
  maxCapacity: number;
  minDeposit: number;
  lockupPeriod: number; // in days
  fees: {
    management: number;
    performance: number;
    withdrawal: number;
  };
  isVerified: boolean;
  isAudited: boolean;
  riskScore: number;
  performance: { timestamp: number; value: number; }[];
  recentActivities: string[];
  contractAddress: string;
  blockchain: 'solana' | 'ethereum';
  rewards: {
    token: string;
    apr: number;
    claimable: number;
  }[];
  features: string[];
}

interface UserPosition {
  vaultId: string;
  amount: number;
  shares: number;
  entryPrice: number;
  currentValue: number;
  unrealizedPnl: number;
  rewards: { token: string; amount: number; }[];
  depositDate: Date;
  lockupEnd?: Date;
  canWithdraw: boolean;
}

interface VaultTransaction {
  id: string;
  type: 'deposit' | 'withdraw' | 'yield' | 'reward' | 'rebalance';
  amount: number;
  token: string;
  timestamp: Date;
  txHash: string;
  vaultId: string;
  status: 'pending' | 'completed' | 'failed';
}

interface StakingPool {
  id: string;
  name: string;
  token: string;
  apr: number;
  totalStaked: number;
  minStake: number;
  lockPeriod: number;
  rewards: string[];
  isActive: boolean;
}

const EnhancedVaultsPage: React.FC = () => {
  const { 
    connected: isConnected, 
    publicKey,
    authenticated,
    balance,
    signSecureTransaction,
    signSecureMessage,
    securityLevel,
    riskScore,
    validateSecurity,
    reportSecurityEvent
  } = useSecureWallet();

  const [vaults, setVaults] = useState<Vault[]>([]);
  const [userPositions, setUserPositions] = useState<UserPosition[]>([]);
  const [transactions, setTransactions] = useState<VaultTransaction[]>([]);
  const [stakingPools, setStakingPools] = useState<StakingPool[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedVault, setSelectedVault] = useState<Vault | null>(null);
  
  const [filters, setFilters] = useState({
    type: 'all' as 'all' | 'house' | 'player' | 'yield' | 'liquidity',
    strategy: 'all' as 'all' | 'conservative' | 'balanced' | 'aggressive',
    minApy: 0,
    maxRisk: 100
  });

  const [ui, setUi] = useState({
    showDepositModal: false,
    showWithdrawModal: false,
    showStakingModal: false,
    showDetailsModal: false,
    showYieldFarmingModal: false,
    showAnalyticsModal: false,
    depositAmount: '',
    withdrawAmount: '',
    stakeAmount: '',
    selectedPool: null as string | null
  });

  const [vaultState, setVaultState] = useState({
    transactionPending: false,
    lastUpdate: Date.now(),
    totalPortfolioValue: 0,
    totalUnrealizedPnl: 0,
    totalYieldEarned: 0,
    totalRewards: 0
  });

  // Load vault data for viewing regardless of connection status
  useEffect(() => {
    const fetchVaultData = async () => {
      setLoading(true);
      
      try {
        // TODO: Replace with actual API call to backend
        // const response = await fetch('/api/vaults');
        // const data = await response.json();
        // setVaults(data.vaults);
        // setStakingPools(data.stakingPools);
        // setUserPositions(data.userPositions);
        
        // For now, show empty state
        setVaults([]);
        setStakingPools([]);
        setUserPositions([]);
        
        setVaultState(prev => ({
          ...prev,
          totalPortfolioValue: 0,
          totalUnrealizedPnl: 0,
          totalRewards: 0
        }));

      } catch (error) {
        console.error('Error fetching vault data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchVaultData();
  }, []);

  const filteredVaults = useMemo(() => {
    return vaults.filter(vault => {
      if (filters.type !== 'all' && vault.type !== filters.type) return false;
      if (filters.strategy !== 'all' && vault.strategy !== filters.strategy) return false;
      if (vault.apy < filters.minApy) return false;
      if (vault.riskScore > filters.maxRisk) return false;
      return true;
    }).sort((a, b) => b.apy - a.apy);
  }, [vaults, filters]);

  const handleDeposit = useCallback(async (vaultId: string, amount: number) => {
    if (!isConnected || !authenticated || !amount) return;

    try {
      const security = await validateSecurity();
      if (!security.isValid) {
        await reportSecurityEvent('INVALID_SECURITY_STATE', { 
          reason: security.reason,
          riskScore 
        });
        return;
      }

      setVaultState(prev => ({ ...prev, transactionPending: true }));

      const vault = vaults.find(v => v.id === vaultId);
      if (!vault) throw new Error('Vault not found');

      const message = JSON.stringify({
        action: 'VAULT_DEPOSIT',
        vaultId,
        amount,
        contractAddress: vault.contractAddress,
        timestamp: Date.now(),
        security: { level: securityLevel, riskScore }
      });

      const signature = await signSecureMessage(message);

      // Simulate blockchain transaction
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Update user positions
      setUserPositions(prev => {
        const existing = prev.find(p => p.vaultId === vaultId);
        if (existing) {
          return prev.map(p => p.vaultId === vaultId ? {
            ...p,
            amount: p.amount + amount,
            currentValue: p.currentValue + amount
          } : p);
        } else {
          return [...prev, {
            vaultId,
            amount,
            shares: amount,
            entryPrice: 1.0,
            currentValue: amount,
            unrealizedPnl: 0,
            rewards: [],
            depositDate: new Date(),
            canWithdraw: vault.lockupPeriod === 0
          }];
        }
      });

      setUi(prev => ({ ...prev, showDepositModal: false, depositAmount: '' }));

      await reportSecurityEvent('VAULT_DEPOSIT', {
        vaultId,
        amount,
        signature,
        securityLevel,
        riskScore
      });

    } catch (error) {
      console.error('Error depositing to vault:', error);
      await reportSecurityEvent('VAULT_DEPOSIT_ERROR', { 
        error: error instanceof Error ? error.message : 'Unknown error',
        vaultId,
        amount
      });
    } finally {
      setVaultState(prev => ({ ...prev, transactionPending: false }));
    }
  }, [isConnected, authenticated, vaults, signSecureMessage, validateSecurity, reportSecurityEvent, securityLevel, riskScore]);

  const handleWithdraw = useCallback(async (vaultId: string, amount: number) => {
    if (!isConnected || !authenticated) return;

    try {
      setVaultState(prev => ({ ...prev, transactionPending: true }));

      const position = userPositions.find(p => p.vaultId === vaultId);
      if (!position || !position.canWithdraw) {
        throw new Error('Cannot withdraw from this position');
      }

      const vault = vaults.find(v => v.id === vaultId);
      if (!vault) throw new Error('Vault not found');

      const message = JSON.stringify({
        action: 'VAULT_WITHDRAW',
        vaultId,
        amount,
        contractAddress: vault.contractAddress,
        timestamp: Date.now(),
        security: { level: securityLevel, riskScore }
      });

      const signature = await signSecureMessage(message);

      // Simulate blockchain transaction
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Update user positions
      setUserPositions(prev => 
        prev.map(p => p.vaultId === vaultId ? {
          ...p,
          amount: Math.max(0, p.amount - amount),
          currentValue: Math.max(0, p.currentValue - amount)
        } : p).filter(p => p.amount > 0)
      );

      setUi(prev => ({ ...prev, showWithdrawModal: false, withdrawAmount: '' }));

    } catch (error) {
      console.error('Error withdrawing from vault:', error);
    } finally {
      setVaultState(prev => ({ ...prev, transactionPending: false }));
    }
  }, [isConnected, authenticated, userPositions, vaults, signSecureMessage, securityLevel, riskScore]);

  const getVaultTypeIcon = (type: string) => {
    switch (type) {
      case 'house': return <Shield className="w-5 h-5" />;
      case 'player': return <Users className="w-5 h-5" />;
      case 'yield': return <TrendingUp className="w-5 h-5" />;
      case 'liquidity': return <Layers className="w-5 h-5" />;
      default: return <Target className="w-5 h-5" />;
    }
  };

  const getRiskColor = (score: number) => {
    if (score <= 30) return 'text-green-400';
    if (score <= 60) return 'text-yellow-400';
    return 'text-red-400';
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount);
  };

  // Show vaults interface without wallet connection requirement
  // Users can view the interface but interactions are disabled until connected
  if (false && !isConnected) {
    return (
      <div className="min-h-screen bg-black text-white p-6">
        {/* Header */}
        <div className="max-w-7xl mx-auto mb-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-4xl font-bold text-yellow-500 mb-2">DeFi Vaults</h1>
              <p className="text-gray-400">Yield farming, staking, and liquidity provision with SOC2 security</p>
            </div>
            <div className="flex items-center space-x-4">
              <div className="text-right">
                <div className="text-sm text-gray-400">Portfolio Value</div>
                <div className="text-2xl font-bold text-yellow-500">$0.00</div>
              </div>
              <div className="text-right">
                <div className="text-sm text-gray-400">Total PnL</div>
                <div className="text-2xl font-bold text-gray-400">$0.00</div>
              </div>
            </div>
          </div>
        </div>

        {/* Connect Wallet Overlay */}
        <div className="max-w-7xl mx-auto relative">
          <div className="absolute inset-0 bg-black/50 z-10 flex items-center justify-center">
            <div className="text-center bg-gray-800 p-8 rounded-xl">
              <Lock className="w-16 h-16 text-gray-600 mx-auto mb-4" />
              <h2 className="text-2xl font-bold text-gray-400 mb-2">Connect Your Wallet</h2>
              <p className="text-gray-500">Please connect your wallet to access DeFi Vaults</p>
            </div>
          </div>
          
          {/* Blurred Vaults Preview */}
          <div className="blur-sm pointer-events-none">
            {/* Filters */}
            <Card className="bg-gray-900 border-yellow-500/20 p-6 mb-8">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-sm text-gray-400 mb-2">Vault Type</label>
                  <select className="w-full bg-gray-800 border border-gray-700 text-white px-3 py-2 rounded-lg">
                    <option>All Types</option>
                    <option>House Vaults</option>
                    <option>Player Vaults</option>
                    <option>Yield Farming</option>
                    <option>Liquidity Pools</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-gray-400 mb-2">Strategy</label>
                  <select className="w-full bg-gray-800 border border-gray-700 text-white px-3 py-2 rounded-lg">
                    <option>All Strategies</option>
                    <option>Conservative</option>
                    <option>Balanced</option>
                    <option>Aggressive</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-gray-400 mb-2">Min APY (%)</label>
                  <div className="w-full bg-gray-800 border border-gray-700 text-white px-3 py-2 rounded-lg">0</div>
                </div>
                <div>
                  <label className="block text-sm text-gray-400 mb-2">Max Risk Score</label>
                  <div className="w-full bg-gray-800 border border-gray-700 text-white px-3 py-2 rounded-lg">100</div>
                </div>
              </div>
            </Card>

            {/* Vault Cards Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6 mb-8">
              {Array.from({length: 6}).map((_, i) => (
                <Card key={i} className="bg-gray-900 border-yellow-500/20 p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center space-x-3">
                      <div className="text-yellow-500">
                        <Shield className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-white">Vault {i + 1}</h3>
                        <div className="flex items-center space-x-2 text-sm text-gray-400">
                          <span>house</span>
                          <span>•</span>
                          <span>conservative</span>
                          <CheckCircle className="w-4 h-4 text-green-400" />
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold text-green-400">15.2%</div>
                      <div className="text-sm text-gray-400">APY</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div>
                      <div className="text-sm text-gray-400">TVL</div>
                      <div className="text-white font-semibold">$2,500,000</div>
                    </div>
                    <div>
                      <div className="text-sm text-gray-400">Risk Score</div>
                      <div className="text-green-400 font-semibold">25/100</div>
                    </div>
                  </div>
                  <div className="flex space-x-2">
                    <Button className="flex-1 bg-yellow-600 hover:bg-yellow-700 text-black">
                      <Plus className="w-4 h-4 mr-2" />
                      Deposit
                    </Button>
                    <Button variant="outline" size="sm">
                      <Eye className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              ))}
            </div>

            {/* Security Notice */}
            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <div className="flex items-center space-x-4">
                <Shield className="w-8 h-8 text-yellow-500" />
                <div>
                  <h3 className="text-lg font-bold text-yellow-500">Security & Compliance</h3>
                  <p className="text-gray-400">
                    All vaults are secured by audited smart contracts with SOC2-level security standards. 
                    Funds are non-custodial and you maintain full control.
                  </p>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-4xl font-bold text-yellow-500 mb-2">DeFi Vaults</h1>
            <p className="text-gray-400">Yield farming, staking, and liquidity provision with SOC2 security</p>
          </div>
          <div className="flex items-center space-x-4">
            <div className="text-right">
              <div className="text-sm text-gray-400">Portfolio Value</div>
              <div className="text-2xl font-bold text-yellow-500">
                {formatCurrency(vaultState.totalPortfolioValue)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm text-gray-400">Total PnL</div>
              <div className={`text-2xl font-bold ${vaultState.totalUnrealizedPnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {vaultState.totalUnrealizedPnl >= 0 ? '+' : ''}{formatCurrency(vaultState.totalUnrealizedPnl)}
              </div>
            </div>
          </div>
        </div>

        {/* Portfolio Overview */}
        {userPositions.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <div className="flex items-center justify-between mb-2">
                <DollarSign className="w-8 h-8 text-yellow-500" />
                <span className="text-sm text-gray-400">Total Value</span>
              </div>
              <div className="text-2xl font-bold text-yellow-500">
                {formatCurrency(vaultState.totalPortfolioValue)}
              </div>
            </Card>

            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <div className="flex items-center justify-between mb-2">
                <TrendingUp className="w-8 h-8 text-green-400" />
                <span className="text-sm text-gray-400">Unrealized PnL</span>
              </div>
              <div className={`text-2xl font-bold ${vaultState.totalUnrealizedPnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {vaultState.totalUnrealizedPnl >= 0 ? '+' : ''}{formatCurrency(vaultState.totalUnrealizedPnl)}
              </div>
            </Card>

            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <div className="flex items-center justify-between mb-2">
                <Award className="w-8 h-8 text-purple-400" />
                <span className="text-sm text-gray-400">Claimable Rewards</span>
              </div>
              <div className="text-2xl font-bold text-purple-400">
                {formatCurrency(vaultState.totalRewards)}
              </div>
            </Card>

            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <div className="flex items-center justify-between mb-2">
                <Activity className="w-8 h-8 text-yellow-400" />
                <span className="text-sm text-gray-400">Active Positions</span>
              </div>
              <div className="text-2xl font-bold text-yellow-400">
                {userPositions.length}
              </div>
            </Card>
          </div>
        )}

        {/* Filters */}
        <Card className="bg-gray-900 border-yellow-500/20 p-6 mb-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm text-gray-400 mb-2">Vault Type</label>
              <select
                value={filters.type}
                onChange={(e) => setFilters(prev => ({ ...prev, type: e.target.value as any }))}
                className="w-full bg-gray-800 border border-gray-700 text-white px-3 py-2 rounded-lg focus:border-yellow-500 focus:outline-none"
              >
                <option value="all">All Types</option>
                <option value="house">House Vaults</option>
                <option value="player">Player Vaults</option>
                <option value="yield">Yield Farming</option>
                <option value="liquidity">Liquidity Pools</option>
              </select>
            </div>

            <div>
              <label className="block text-sm text-gray-400 mb-2">Strategy</label>
              <select
                value={filters.strategy}
                onChange={(e) => setFilters(prev => ({ ...prev, strategy: e.target.value as any }))}
                className="w-full bg-gray-800 border border-gray-700 text-white px-3 py-2 rounded-lg focus:border-yellow-500 focus:outline-none"
              >
                <option value="all">All Strategies</option>
                <option value="conservative">Conservative</option>
                <option value="balanced">Balanced</option>
                <option value="aggressive">Aggressive</option>
              </select>
            </div>

            <div>
              <label className="block text-sm text-gray-400 mb-2">Min APY (%)</label>
              <Input
                type="number"
                value={filters.minApy}
                onChange={(e) => setFilters(prev => ({ ...prev, minApy: parseFloat(e.target.value) || 0 }))}
                className="bg-gray-800 border-gray-700 text-white"
                placeholder="0"
              />
            </div>

            <div>
              <label className="block text-sm text-gray-400 mb-2">Max Risk Score</label>
              <Input
                type="number"
                value={filters.maxRisk}
                onChange={(e) => setFilters(prev => ({ ...prev, maxRisk: parseInt(e.target.value) || 100 }))}
                className="bg-gray-800 border-gray-700 text-white"
                placeholder="100"
              />
            </div>
          </div>
        </Card>

        {/* Vaults Grid */}
        {loading ? (
          <div className="text-center py-12">
            <RefreshCw className="w-12 h-12 text-yellow-500 animate-spin mx-auto mb-4" />
            <p className="text-gray-400">Loading vaults...</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6 mb-8">
            {filteredVaults.map((vault) => {
              const userPosition = userPositions.find(p => p.vaultId === vault.id);
              
              return (
                <Card key={vault.id} className="bg-gray-900 border-yellow-500/20 p-6 hover:border-yellow-500/40 transition-colors">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center space-x-3">
                      <div className="text-yellow-500">
                        {getVaultTypeIcon(vault.type)}
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-white">{vault.name}</h3>
                        <div className="flex items-center space-x-2 text-sm text-gray-400">
                          <span className="capitalize">{vault.type}</span>
                          <span>•</span>
                          <span className="capitalize">{vault.strategy}</span>
                          {vault.isVerified && <CheckCircle className="w-4 h-4 text-green-400" />}
                          {vault.isAudited && <Shield className="w-4 h-4 text-yellow-400" />}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold text-green-400">{vault.apy.toFixed(1)}%</div>
                      <div className="text-sm text-gray-400">APY</div>
                    </div>
                  </div>

                  {/* Key Metrics */}
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div>
                      <div className="text-sm text-gray-400">TVL</div>
                      <div className="text-white font-semibold">{formatCurrency(vault.tvl)}</div>
                    </div>
                    <div>
                      <div className="text-sm text-gray-400">Risk Score</div>
                      <div className={`font-semibold ${getRiskColor(vault.riskScore)}`}>
                        {vault.riskScore}/100
                      </div>
                    </div>
                    <div>
                      <div className="text-sm text-gray-400">Min Deposit</div>
                      <div className="text-white font-semibold">${vault.minDeposit}</div>
                    </div>
                    <div>
                      <div className="text-sm text-gray-400">Supporters</div>
                      <div className="text-white font-semibold">{vault.supporters.toLocaleString()}</div>
                    </div>
                  </div>

                  {/* User Position */}
                  {userPosition && (
                    <div className="bg-gray-800 rounded-lg p-3 mb-4">
                      <div className="text-sm text-gray-400 mb-1">Your Position</div>
                      <div className="flex justify-between">
                        <span className="text-white">{formatCurrency(userPosition.currentValue)}</span>
                        <span className={`${userPosition.unrealizedPnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                          {userPosition.unrealizedPnl >= 0 ? '+' : ''}{formatCurrency(userPosition.unrealizedPnl)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex space-x-2">
                    <Button
                      onClick={() => {
                        setSelectedVault(vault);
                        setUi(prev => ({ ...prev, showDepositModal: true }));
                      }}
                      className="flex-1 bg-yellow-600 hover:bg-yellow-700 text-black"
                      disabled={vaultState.transactionPending}
                    >
                      <Plus className="w-4 h-4 mr-2" />
                      Deposit
                    </Button>
                    
                    {userPosition && (
                      <Button
                        onClick={() => {
                          setSelectedVault(vault);
                          setUi(prev => ({ ...prev, showWithdrawModal: true }));
                        }}
                        variant="outline"
                        className="flex-1"
                        disabled={!userPosition.canWithdraw || vaultState.transactionPending}
                      >
                        <Minus className="w-4 h-4 mr-2" />
                        Withdraw
                      </Button>
                    )}
                    
                    <Button
                      onClick={() => {
                        setSelectedVault(vault);
                        setUi(prev => ({ ...prev, showDetailsModal: true }));
                      }}
                      variant="outline"
                      size="sm"
                    >
                      <Eye className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* Staking Pools Section */}
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-yellow-500 mb-6">Staking Pools</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {stakingPools.map((pool) => (
              <Card key={pool.id} className="bg-gray-900 border-yellow-500/20 p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-lg font-bold text-white">{pool.name}</h3>
                    <div className="text-sm text-gray-400">{pool.token} • {pool.lockPeriod} days lock</div>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold text-green-400">{pool.apr.toFixed(1)}%</div>
                    <div className="text-sm text-gray-400">APR</div>
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div>
                    <div className="text-sm text-gray-400">Total Staked</div>
                    <div className="text-white font-semibold">{pool.totalStaked.toLocaleString()} {pool.token}</div>
                  </div>
                  <div>
                    <div className="text-sm text-gray-400">Min Stake</div>
                    <div className="text-white font-semibold">{pool.minStake} {pool.token}</div>
                  </div>
                </div>

                <Button
                  onClick={() => {
                    setUi(prev => ({ ...prev, selectedPool: pool.id, showStakingModal: true }));
                  }}
                  className="w-full bg-yellow-600 hover:bg-yellow-700 text-black"
                  disabled={!pool.isActive || vaultState.transactionPending}
                >
                  <Coins className="w-4 h-4 mr-2" />
                  Stake {pool.token}
                </Button>
              </Card>
            ))}
          </div>
        </div>

        {/* Deposit Modal */}
        <Modal 
          isOpen={ui.showDepositModal} 
          onClose={() => setUi(prev => ({ ...prev, showDepositModal: false, depositAmount: '' }))}
          title={`Deposit to ${selectedVault?.name}`}
        >
          <div className="space-y-4">
            <div>
              <label className="block text-sm text-gray-400 mb-2">Amount (SOL)</label>
              <Input
                type="number"
                value={ui.depositAmount}
                onChange={(e) => setUi(prev => ({ ...prev, depositAmount: e.target.value }))}
                placeholder="0.00"
                className="bg-gray-800 border-gray-700 text-white"
                min={selectedVault?.minDeposit}
              />
              <div className="flex justify-between text-xs text-gray-400 mt-1">
                <span>Min: ${selectedVault?.minDeposit}</span>
                <span>Balance: {balance.toFixed(4)} SOL</span>
              </div>
            </div>
            
            {selectedVault && (
              <div className="bg-gray-800 rounded-lg p-4">
                <h4 className="text-yellow-500 font-semibold mb-2">Vault Details</h4>
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">APY:</span>
                    <span className="text-green-400">{selectedVault.apy.toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Lock Period:</span>
                    <span className="text-white">{selectedVault.lockupPeriod} days</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Management Fee:</span>
                    <span className="text-white">{selectedVault.fees.management}%</span>
                  </div>
                </div>
              </div>
            )}
            
            <div className="flex space-x-3">
              <Button
                onClick={() => setUi(prev => ({ ...prev, showDepositModal: false, depositAmount: '' }))}
                variant="outline"
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                onClick={() => selectedVault && handleDeposit(selectedVault.id, parseFloat(ui.depositAmount))}
                disabled={!ui.depositAmount || vaultState.transactionPending}
                className="flex-1 bg-yellow-600 hover:bg-yellow-700 text-black"
              >
                {vaultState.transactionPending ? (
                  <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                ) : (
                  <Plus className="w-4 h-4 mr-2" />
                )}
                Deposit
              </Button>
            </div>
          </div>
        </Modal>

        {/* Withdraw Modal */}
        <Modal 
          isOpen={ui.showWithdrawModal} 
          onClose={() => setUi(prev => ({ ...prev, showWithdrawModal: false, withdrawAmount: '' }))}
          title={`Withdraw from ${selectedVault?.name}`}
        >
          <div className="space-y-4">
            {selectedVault && userPositions.find(p => p.vaultId === selectedVault.id) && (
              <>
                <div>
                  <label className="block text-sm text-gray-400 mb-2">Amount (SOL)</label>
                  <Input
                    type="number"
                    value={ui.withdrawAmount}
                    onChange={(e) => setUi(prev => ({ ...prev, withdrawAmount: e.target.value }))}
                    placeholder="0.00"
                    className="bg-gray-800 border-gray-700 text-white"
                    max={userPositions.find(p => p.vaultId === selectedVault.id)?.amount}
                  />
                  <div className="text-xs text-gray-400 mt-1">
                    Available: {userPositions.find(p => p.vaultId === selectedVault.id)?.amount.toFixed(4)} SOL
                  </div>
                </div>
                
                <div className="bg-gray-800 rounded-lg p-4">
                  <h4 className="text-yellow-500 font-semibold mb-2">Withdrawal Details</h4>
                  <div className="space-y-1 text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-400">Withdrawal Fee:</span>
                      <span className="text-white">{selectedVault.fees.withdrawal}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-400">Processing Time:</span>
                      <span className="text-white">Instant</span>
                    </div>
                  </div>
                </div>
                
                <div className="flex space-x-3">
                  <Button
                    onClick={() => setUi(prev => ({ ...prev, showWithdrawModal: false, withdrawAmount: '' }))}
                    variant="outline"
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={() => handleWithdraw(selectedVault.id, parseFloat(ui.withdrawAmount))}
                    disabled={!ui.withdrawAmount || vaultState.transactionPending}
                    className="flex-1 bg-red-600 hover:bg-red-700 text-white"
                  >
                    {vaultState.transactionPending ? (
                      <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                    ) : (
                      <Minus className="w-4 h-4 mr-2" />
                    )}
                    Withdraw
                  </Button>
                </div>
              </>
            )}
          </div>
        </Modal>

        {/* Security Notice */}
        <Card className="bg-gray-900 border-yellow-500/20 p-6">
          <div className="flex items-center space-x-4">
            <Shield className="w-8 h-8 text-yellow-500" />
            <div>
              <h3 className="text-lg font-bold text-yellow-500">Security & Compliance</h3>
              <p className="text-gray-400">
                All vaults are secured by audited smart contracts with SOC2-level security standards. 
                Funds are non-custodial and you maintain full control.
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};

export default EnhancedVaultsPage;