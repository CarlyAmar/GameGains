import React from 'react';
import { TrendingUp, TrendingDown, Crown, Medal, Trophy, Star, Award } from 'lucide-react';
import { ColorTokens, TypographyTokens } from '../../styles/tokens';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Tooltip from '../ui/Tooltip';

interface LeaderboardEntryProps {
  player: {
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
  };
  metric: 'profit' | 'volume' | 'streak' | 'roi' | 'vault' | 'streamer';
  showDetails?: boolean;
}

const LeaderboardEntry: React.FC<LeaderboardEntryProps> = ({
  player,
  metric,
  showDetails = false
}) => {
  const getBadgeIcon = (badge: string) => {
    const iconProps = { className: "w-5 h-5" };
    switch (badge) {
      case 'crown': return <Crown {...iconProps} className="w-5 h-5 text-[#FFD300]" />;
      case 'medal': return <Medal {...iconProps} className="w-5 h-5 text-gray-400" />;
      case 'trophy': return <Trophy {...iconProps} className="w-5 h-5 text-orange-400" />;
      case 'star': return <Star {...iconProps} className="w-5 h-5 text-gray-400" />;
      case 'award': return <Award {...iconProps} className="w-5 h-5 text-green-400" />;
      default: return <Trophy {...iconProps} className="w-5 h-5 text-gray-400" />;
    }
  };

  const getTierColor = (tier: string) => {
    switch (tier) {
      case 'Diamond': return ColorTokens.info;
      case 'Platinum': return '#E5E7EB';
      case 'Gold': return ColorTokens.accentPrimary;
      case 'Silver': return '#9CA3AF';
      case 'Bronze': return '#D97706';
      default: return ColorTokens.textTertiary;
    }
  };

  const getRankChange = (current: number, previous: number) => {
    if (current < previous) {
      return { 
        icon: <TrendingUp className="w-4 h-4 text-green-400" />, 
        change: `+${previous - current}`,
        color: ColorTokens.success
      };
    }
    if (current > previous) {
      return { 
        icon: <TrendingDown className="w-4 h-4 text-red-400" />, 
        change: `-${current - previous}`,
        color: ColorTokens.danger
      };
    }
    return { icon: null, change: '—', color: ColorTokens.textTertiary };
  };

  const getMetricValue = (metric: string) => {
    switch (metric) {
      case 'profit': return `$${player.totalProfit.toLocaleString()}`;
      case 'volume': return `$${player.wageredVolume.toLocaleString()}`;
      case 'streak': return `${player.winStreak} wins`;
      case 'roi': return `${player.roi.toFixed(1)}%`;
      case 'vault': return `${player.vaultROI.toFixed(1)}%`;
      case 'streamer': return `${player.streamerAccuracy.toFixed(1)}%`;
      default: return `$${player.totalProfit.toLocaleString()}`;
    }
  };

  const formatAddress = (address: string, ensName?: string) => {
    if (ensName) return ensName;
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  const isTopThree = player.rank <= 3;
  const rankChange = getRankChange(player.rank, player.previousRank);

  return (
    <Card 
      variant={isTopThree ? "elevated" : "default"} 
      padding="large" 
      hover
      className={`
        relative transition-all duration-300
        ${isTopThree ? `border-l-4 border-l-[${ColorTokens.accentPrimary}]` : ''}
      `}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-4">
          {/* Rank */}
          <div className="text-center min-w-[3rem]">
            <div className={`
              text-2xl font-bold
              ${isTopThree ? `text-[${ColorTokens.accentPrimary}]` : `text-[${ColorTokens.textPrimary}]`}
            `}>
              #{player.rank}
            </div>
            <div className="flex items-center justify-center space-x-1 text-xs">
              {rankChange.icon}
              <span style={{ color: rankChange.color }}>{rankChange.change}</span>
            </div>
          </div>

          {/* Avatar */}
          <div className={`
            w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg
            ${isTopThree 
              ? `bg-gradient-to-r from-[${ColorTokens.accentPrimary}] to-[${ColorTokens.accentSecondary}] text-black`
              : `bg-gradient-to-r from-gray-600 to-gray-500 text-white`
            }
          `}>
            {player.avatar}
          </div>

          {/* Player Info */}
          <div>
            <div className="flex items-center space-x-2">
              <h3 className={`font-bold text-lg text-[${ColorTokens.textPrimary}]`}>
                {formatAddress(player.walletAddress, player.ensName)}
              </h3>
              <Tooltip content={`${player.tier} Tier Player`}>
                {getBadgeIcon(player.badge)}
              </Tooltip>
            </div>
            <div className="flex items-center space-x-2">
              <span 
                className="text-sm font-medium"
                style={{ color: getTierColor(player.tier) }}
              >
                {player.tier} Tier
              </span>
              <span className={`text-xs text-[${ColorTokens.textTertiary}]`}>
                • {player.recentActivity.length} recent activities
              </span>
            </div>
          </div>
        </div>

        {/* Metric Value & Actions */}
        <div className="text-right space-y-2">
          <div className={`
            text-2xl font-bold text-[${ColorTokens.success}]
            font-[${TypographyTokens.fontMono}]
          `}>
            {getMetricValue(metric)}
          </div>
          <Button
            variant="secondary"
            size="small"
            className="text-xs"
          >
            Back Vault
          </Button>
        </div>
      </div>

      {/* Detailed Stats (expandable) */}
      {showDetails && (
        <div className={`
          mt-6 pt-6 border-t border-[${ColorTokens.overlayLight}]
          grid grid-cols-2 md:grid-cols-4 gap-4
        `}>
          <div className="text-center">
            <div className={`text-lg font-semibold text-[${ColorTokens.textPrimary}]`}>
              ${player.totalProfit.toLocaleString()}
            </div>
            <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
              Total Profit
            </div>
          </div>
          <div className="text-center">
            <div className={`text-lg font-semibold text-[${ColorTokens.textPrimary}]`}>
              {player.winStreak}
            </div>
            <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
              Win Streak
            </div>
          </div>
          <div className="text-center">
            <div className={`text-lg font-semibold text-[${ColorTokens.textPrimary}]`}>
              {player.roi.toFixed(1)}%
            </div>
            <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
              ROI
            </div>
          </div>
          <div className="text-center">
            <div className={`text-lg font-semibold text-[${ColorTokens.textPrimary}]`}>
              {player.vaultROI.toFixed(1)}%
            </div>
            <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
              Vault ROI
            </div>
          </div>
        </div>
      )}

      {/* Recent Activity (hover tooltip) */}
      <div className={`
        mt-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300
        text-xs text-[${ColorTokens.textTertiary}]
      `}>
        <strong className={`text-[${ColorTokens.textSecondary}]`}>Recent Activity:</strong>
        <ul className="mt-1 space-y-1">
          {player.recentActivity.slice(0, 3).map((activity, idx) => (
            <li key={idx}>• {activity}</li>
          ))}
        </ul>
      </div>
    </Card>
  );
};

export default LeaderboardEntry;