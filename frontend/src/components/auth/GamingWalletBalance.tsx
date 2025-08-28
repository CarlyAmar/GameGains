import React, { useEffect, useState } from 'react';
import { Wallet, RefreshCw } from 'lucide-react';
import { useUnifiedAuth } from '../../contexts/UnifiedAuthProvider';
import { ColorTokens } from '../../styles/tokens';

const GamingWalletBalance: React.FC = () => {
  const { isLoggedIn, user, getGamingWalletBalanceFromNetwork } = useUnifiedAuth();
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Manual refresh function
  const handleRefresh = async () => {
    setIsRefreshing(true);
    await getGamingWalletBalanceFromNetwork();
    setIsRefreshing(false);
  };

  // Auto-refresh balance every 15 seconds (keeping this as backup)
  useEffect(() => {
    if (isLoggedIn && user && user.gaming_balance !== undefined) {
      const intervalId = setInterval(() => {
        getGamingWalletBalanceFromNetwork();
      }, 15000);

      return () => clearInterval(intervalId);
    }
  }, [isLoggedIn, user, getGamingWalletBalanceFromNetwork]);

  // Only show if user is logged in and has a gaming balance
  if (!isLoggedIn || !user || user.gaming_balance === undefined || user.gaming_balance === null) {
    return null;
  }

  return (
    <div className={`
      flex items-center space-x-2 px-3 py-2
      bg-[${ColorTokens.bgTertiary}] rounded-lg
      border border-[${ColorTokens.overlayLight}]
      group cursor-pointer
    `}
    onClick={handleRefresh}
    title="Click to refresh balance"
    >
      <Wallet className={`w-4 h-4 text-[${ColorTokens.accentPrimary}]`} />
      <div className="text-right">
        <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
          Gaming Wallet
        </div>
        <div className={`text-sm font-medium text-[${ColorTokens.accentPrimary}]`}>
          {user.gaming_balance.toFixed(4)} SOL
        </div>
      </div>
      <RefreshCw className={`
        w-3 h-3 text-[${ColorTokens.textTertiary}] 
        opacity-0 group-hover:opacity-100 transition-opacity
        ${isRefreshing ? 'animate-spin opacity-100' : ''}
      `} />
    </div>
  );
};

export default GamingWalletBalance;