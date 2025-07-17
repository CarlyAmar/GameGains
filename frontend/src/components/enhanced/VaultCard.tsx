import React from 'react';
import { TrendingUp, TrendingDown, Users, Shield, Star, BarChart3 } from 'lucide-react';
import { ColorTokens, TypographyTokens } from '../../styles/tokens';
import Card from '../ui/Card';
import Button from '../ui/Button';
import ProgressBar from '../ui/ProgressBar';
import Tooltip from '../ui/Tooltip';

interface VaultCardProps {
  vault: {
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
    performance: number[];
    riskLevel: 'Low' | 'Medium' | 'High';
    minDeposit: number;
    maxDeposit: number;
    withdrawalFee: number;
  };
  isUserBacking?: boolean;
  onBack?: () => void;
  onWithdraw?: () => void;
  onViewDetails?: () => void;
}

const VaultCard: React.FC<VaultCardProps> = ({
  vault,
  isUserBacking = false,
  onBack,
  onWithdraw,
  onViewDetails
}) => {
  const formatAddress = (address: string, ensName?: string) => {
    if (ensName) return ensName;
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  const getRiskColor = (risk: string) => {
    switch (risk) {
      case 'Low': return ColorTokens.success;
      case 'Medium': return ColorTokens.warning;
      case 'High': return ColorTokens.danger;
      default: return ColorTokens.textTertiary;
    }
  };

  const formatCurrency = (amount: number) => {
    if (amount >= 1000000) {
      return `$${(amount / 1000000).toFixed(1)}M`;
    } else if (amount >= 1000) {
      return `$${(amount / 1000).toFixed(1)}K`;
    }
    return `$${amount.toLocaleString()}`;
  };

  return (
    <Card variant="elevated" padding="large" hover className="h-full">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div className="flex items-center space-x-3">
            <div className={`
              w-12 h-12 rounded-full flex items-center justify-center
              ${vault.type === 'House' 
                ? `bg-gradient-to-r from-[${ColorTokens.accentPrimary}] to-[${ColorTokens.accentSecondary}]`
                : `bg-gradient-to-r from-blue-500 to-purple-500`
              }
            `}>
              <span className="text-black font-bold text-lg">
                {vault.type === 'House' ? '🏦' : '👤'}
              </span>
            </div>
            
            <div>
              <div className="flex items-center space-x-2">
                <h3 className={`text-xl font-bold text-[${ColorTokens.textPrimary}]`}>
                  {vault.name}
                </h3>
                {vault.isStarred && (
                  <Star className="w-5 h-5 text-yellow-500 fill-current" />
                )}
                {vault.isVerified && (
                  <Tooltip content="Verified Vault">
                    <Shield className="w-5 h-5 text-green-400" />
                  </Tooltip>
                )}
              </div>
              
              <div className="flex items-center space-x-2 mt-1">
                <span className={`text-sm text-[${ColorTokens.textSecondary}]`}>
                  {vault.type} Vault
                </span>
                <span 
                  className={`text-xs px-2 py-1 rounded-full`}
                  style={{ 
                    color: getRiskColor(vault.riskLevel),
                    backgroundColor: `${getRiskColor(vault.riskLevel)}20`
                  }}
                >
                  {vault.riskLevel} Risk
                </span>
              </div>
              
              {vault.type === 'Player' && vault.playerAddress && (
                <p className={`text-xs text-[${ColorTokens.textTertiary}] mt-1`}>
                  {formatAddress(vault.playerAddress, vault.ensName)}
                </p>
              )}
            </div>
          </div>

          <div className="text-right">
            <div className={`
              text-2xl font-bold text-[${ColorTokens.accentPrimary}]
              font-[${TypographyTokens.fontMono}]
            `}>
              {formatCurrency(vault.tvl)}
            </div>
            <div className={`text-sm text-[${ColorTokens.textSecondary}]`}>
              Total Value Locked
            </div>
            {isUserBacking && (
              <div className={`text-xs text-[${ColorTokens.success}] mt-1 font-medium`}>
                ✓ Backing
              </div>
            )}
          </div>
        </div>

        {/* Performance Chart */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <span className={`text-sm text-[${ColorTokens.textSecondary}]`}>
              7-Day Performance
            </span>
            <span className={`
              text-sm font-semibold
              ${vault.pnl7d >= 0 ? `text-[${ColorTokens.success}]` : `text-[${ColorTokens.danger}]`}
            `}>
              {vault.pnl7d >= 0 ? '+' : ''}{vault.pnl7d.toFixed(1)}%
            </span>
          </div>
          
          <div className="h-12 flex items-end space-x-1">
            {vault.performance.map((value, index) => (
              <div
                key={index}
                className={`
                  flex-1 rounded-t transition-all duration-300
                  ${value >= 100 
                    ? `bg-[${ColorTokens.success}]` 
                    : `bg-[${ColorTokens.danger}]`
                  }
                `}
                style={{ 
                  height: `${Math.max(Math.abs(value - 100) * 2, 8)}px`,
                  opacity: 0.7 + (index * 0.1)
                }}
              />
            ))}
          </div>
        </div>

        {/* Key Metrics */}
        <div className="grid grid-cols-3 gap-4">
          <div className="text-center">
            <div className={`
              text-lg font-semibold
              ${vault.pnl24h >= 0 ? `text-[${ColorTokens.success}]` : `text-[${ColorTokens.danger}]`}
            `}>
              {vault.pnl24h >= 0 ? '+' : ''}{vault.pnl24h.toFixed(1)}%
            </div>
            <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
              24h PNL
            </div>
          </div>
          
          <div className="text-center">
            <div className={`text-lg font-semibold text-[${ColorTokens.accentPrimary}]`}>
              {vault.winRate.toFixed(1)}%
            </div>
            <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
              Win Rate
            </div>
          </div>
          
          <div className="text-center">
            <div className={`text-lg font-semibold text-[${ColorTokens.textPrimary}]`}>
              {vault.supporters.toLocaleString()}
            </div>
            <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
              Supporters
            </div>
          </div>
        </div>

        {/* Vault Details */}
        <div className={`
          bg-[${ColorTokens.bgTertiary}] rounded-lg p-4 space-y-2
        `}>
          <div className="flex justify-between text-sm">
            <span className={`text-[${ColorTokens.textSecondary}]`}>Min Deposit:</span>
            <span className={`text-[${ColorTokens.textPrimary}] font-[${TypographyTokens.fontMono}]`}>
              {vault.minDeposit} SOL
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className={`text-[${ColorTokens.textSecondary}]`}>Max Deposit:</span>
            <span className={`text-[${ColorTokens.textPrimary}] font-[${TypographyTokens.fontMono}]`}>
              {vault.maxDeposit.toLocaleString()} SOL
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className={`text-[${ColorTokens.textSecondary}]`}>Withdrawal Fee:</span>
            <span className={`text-[${ColorTokens.textPrimary}] font-[${TypographyTokens.fontMono}]`}>
              {vault.withdrawalFee}%
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-3">
          {isUserBacking ? (
            <Button
              variant="danger"
              size="medium"
              onClick={onWithdraw}
              fullWidth
            >
              Withdraw
            </Button>
          ) : (
            <Button
              variant="primary"
              size="medium"
              onClick={onBack}
              fullWidth
            >
              Back Vault
            </Button>
          )}
          
          <Button
            variant="secondary"
            size="medium"
            onClick={onViewDetails}
            fullWidth
            icon={<BarChart3 className="w-4 h-4" />}
          >
            Details
          </Button>
        </div>
      </div>
    </Card>
  );
};

export default VaultCard;