import React, { useState, useEffect, useRef } from 'react';
import { User, LogIn, LogOut, Wallet, Link as LinkIcon, ChevronDown, ArrowRightLeft, ArrowDownLeft, Copy, Check, RotateCcw } from 'lucide-react';
import { useUnifiedAuth } from '../../contexts/UnifiedAuthProvider';
import { ColorTokens } from '../../styles/tokens';
import Button from '../ui/Button';
import LoginForm from './LoginForm';
import WalletAuthButton from './WalletAuthButton';
import TransferToGamingWallet from '../TransferToGamingWallet';
import CashOutFromGamingWallet from '../CashOutFromGamingWallet';

const AuthButton: React.FC = () => {
  const { isLoggedIn, user, logout, isFullyAuthenticated, wallet, getGamingWalletBalanceFromNetwork, refreshPersonalWallet, disconnectWallet } = useUnifiedAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [showAutoLinkNotification, setShowAutoLinkNotification] = useState(false);
  const [showAddFunds, setShowAddFunds] = useState(false);
  const [showCashOut, setShowCashOut] = useState(false);
  const [copiedGaming, setCopiedGaming] = useState(false);
  const [copiedPersonal, setCopiedPersonal] = useState(false);
  const [isRefreshingGaming, setIsRefreshingGaming] = useState(false);
  const [isRefreshingPersonal, setIsRefreshingPersonal] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    await logout();
    setIsOpen(false);
  };

  const handleAuthSuccess = () => {
    // Show auto-link notification if wallet was connected during auth
    if (wallet?.connected && wallet?.publicKey) {
      setShowAutoLinkNotification(true);
      setTimeout(() => setShowAutoLinkNotification(false), 3000);
    }
    setIsOpen(false);
  };

  const handleSwitchMode = () => {
    setAuthMode(authMode === 'login' ? 'register' : 'login');
  };

  const copyToClipboard = async (text: string, type: 'gaming' | 'personal') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'gaming') {
        setCopiedGaming(true);
        setTimeout(() => setCopiedGaming(false), 2000);
      } else {
        setCopiedPersonal(true);
        setTimeout(() => setCopiedPersonal(false), 2000);
      }
    } catch (err) {
      console.error('Failed to copy to clipboard:', err);
    }
  };

  const truncateAddress = (address: string) => {
    if (!address) return '';
    return `${address.slice(0, 4)}...${address.slice(-4)}`;
  };

  const handleCashOut = () => {
    setShowCashOut(true);
  };

  const refreshGamingWallet = async () => {
    setIsRefreshingGaming(true);
    try {
      await getGamingWalletBalanceFromNetwork();
    } catch (error) {
      console.error('Failed to refresh gaming wallet:', error);
    } finally {
      setIsRefreshingGaming(false);
    }
  };

  const handleRefreshPersonalWallet = async () => {
    setIsRefreshingPersonal(true);
    try {
      await refreshPersonalWallet();
    } catch (error) {
      console.error('Failed to refresh personal wallet:', error);
    } finally {
      setIsRefreshingPersonal(false);
    }
  };

  // If user is logged in, show user profile dropdown
  if (isLoggedIn && user) {
    return (
      <div className="relative" ref={dropdownRef}>
        <button
          onClick={() => setIsOpen(!isOpen)}
          className={`
            flex items-center space-x-3 px-4 py-2
            bg-[${ColorTokens.bgTertiary}] rounded-lg
            hover:bg-[${ColorTokens.overlayLight}] transition-colors
            border border-[${ColorTokens.overlayLight}]
          `}
        >
          <div className={`
            w-8 h-8 bg-gradient-to-r from-[${ColorTokens.accentPrimary}] to-[${ColorTokens.accentSecondary}]
            rounded-full flex items-center justify-center
          `}>
            <User className="w-4 h-4 text-black" />
          </div>
          <div className="text-left">
            <div className={`text-sm font-medium text-[${ColorTokens.textPrimary}]`}>
              {user.username}
            </div>
            <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
              {isFullyAuthenticated ? 'Full Access' : 
               user?.wallet_address ? 'Connect Wallet' : 'Link Wallet'}
            </div>
          </div>
          <ChevronDown className="w-4 h-4 text-gray-400" />
        </button>

        {isOpen && (
          <div className={`
            absolute right-0 mt-2 w-96
            bg-[#1a1a1a] rounded-lg shadow-lg
            border border-[${ColorTokens.overlayLight}] z-50
          `}>
            <div className="p-4 space-y-4">
              {/* User Info */}
              <div className="text-center border-b border-[#333] pb-3">
                <div className={`text-lg font-medium text-[${ColorTokens.textPrimary}]`}>
                  {user.username}
                </div>
                <div className={`text-sm text-[${ColorTokens.textSecondary}]`}>
                  {user.email}
                </div>
              </div>

              {/* Auto-Link Notification */}
              {showAutoLinkNotification && (
                <div className={`
                  text-xs text-center p-2 rounded
                  bg-blue-500/10 border border-blue-500/20 text-blue-400
                `}>
                  🔗 Connected wallet auto-linked to account!
                </div>
              )}

              {/* Wallet Balances Widget */}
              {user?.gaming_wallet && (
                <div className="space-y-3">
                  <h4 className={`text-sm font-medium text-[${ColorTokens.textPrimary}] border-b border-[#333] pb-2`}>
                    Wallet Balances
                  </h4>

                  {/* Balance Display */}
                  <div className="grid grid-cols-2 gap-3">
                    {/* Gaming Wallet */}
                    <div className={`
                      bg-[${ColorTokens.bgTertiary}] rounded-lg p-3
                      border border-[${ColorTokens.overlayLight}]
                    `}>
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center space-x-2">
                          <Wallet className={`w-4 h-4 text-[${ColorTokens.accentPrimary}]`} />
                          <span className={`text-xs font-medium text-[${ColorTokens.textSecondary}]`}>
                            Gaming Wallet
                          </span>
                        </div>
                        <button
                          onClick={refreshGamingWallet}
                          disabled={isRefreshingGaming}
                          className="p-1 hover:bg-gray-600 rounded transition-colors disabled:opacity-50"
                          title="Refresh gaming wallet balance"
                        >
                          <RotateCcw className={`w-3 h-3 text-gray-400 hover:text-white ${isRefreshingGaming ? 'animate-spin' : ''}`} />
                        </button>
                      </div>
                      <div className={`text-lg font-bold text-[${ColorTokens.accentPrimary}]`}>
                        {user.gaming_balance?.toFixed(4) || '0.0000'} SOL
                      </div>
                      {user.gaming_wallet && (
                        <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#333]">
                          <span className="text-xs text-gray-400 font-mono">
                            {truncateAddress(user.gaming_wallet)}
                          </span>
                          <button
                            onClick={() => copyToClipboard(user.gaming_wallet!, 'gaming')}
                            className="ml-2 p-1 hover:bg-gray-600 rounded transition-colors"
                            title="Copy gaming wallet address"
                          >
                            {copiedGaming ? (
                              <Check className="w-3 h-3 text-green-400" />
                            ) : (
                              <Copy className="w-3 h-3 text-gray-400 hover:text-white" />
                            )}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Personal Wallet - Always show but disabled state when not connected */}
                    <div className={`
                      bg-[${ColorTokens.bgTertiary}] rounded-lg p-3
                      border border-[${ColorTokens.overlayLight}]
                      ${!wallet?.connected ? 'opacity-50' : ''}
                    `}>
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center space-x-2">
                          <Wallet className={`w-4 h-4 ${wallet?.connected ? 'text-green-400' : 'text-gray-500'}`} />
                          <span className={`text-xs font-medium text-[${ColorTokens.textSecondary}]`}>
                            Personal Wallet
                          </span>
                        </div>
                        <button
                          onClick={handleRefreshPersonalWallet}
                          disabled={!wallet?.connected || isRefreshingPersonal}
                          className="p-1 hover:bg-gray-600 rounded transition-colors disabled:opacity-50"
                          title={!wallet?.connected ? "Connect wallet to refresh" : "Refresh personal wallet balance"}
                        >
                          <RotateCcw className={`w-3 h-3 text-gray-400 hover:text-white ${isRefreshingPersonal ? 'animate-spin' : ''}`} />
                        </button>
                      </div>
                      <div className={`text-lg font-bold ${wallet?.connected ? 'text-green-400' : 'text-gray-500'}`}>
                        {wallet?.connected ? (wallet?.balance?.toFixed(4) || '0.0000') : '---.----'} SOL
                      </div>
                      {wallet?.connected && wallet?.publicKey ? (
                        <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#333]">
                          <span className="text-xs text-gray-400 font-mono">
                            {truncateAddress(wallet.publicKey.toString())}
                          </span>
                          <button
                            onClick={() => copyToClipboard(wallet.publicKey!.toString(), 'personal')}
                            className="ml-2 p-1 hover:bg-gray-600 rounded transition-colors"
                            title="Copy personal wallet address"
                          >
                            {copiedPersonal ? (
                              <Check className="w-3 h-3 text-green-400" />
                            ) : (
                              <Copy className="w-3 h-3 text-gray-400 hover:text-white" />
                            )}
                          </button>
                        </div>
                      ) : !wallet?.connected && (
                        <div className="text-xs text-gray-500 mt-1">
                          Not connected
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      size="small"
                      icon={<ArrowRightLeft className="w-4 h-4" />}
                      onClick={() => setShowAddFunds(true)}
                      className="flex-1"
                      disabled={!wallet?.connected}
                      title={!wallet?.connected ? "Connect wallet to add funds" : "Transfer SOL to gaming wallet"}
                    >
                      Add Funds
                    </Button>
                    <Button
                      variant="secondary"
                      size="small"
                      icon={<ArrowDownLeft className="w-4 h-4" />}
                      onClick={handleCashOut}
                      className="flex-1"
                      disabled={!user.gaming_balance || user.gaming_balance <= 0}
                      title={(!user.gaming_balance || user.gaming_balance <= 0) ? "No balance to cash out" : "Withdraw SOL from gaming wallet"}
                    >
                      Cash Out
                    </Button>
                  </div>
                </div>
              )}

              {/* Wallet Linking Section */}
              <div className="space-y-2">
                {isFullyAuthenticated ? (
                  <div className={`
                    text-xs text-center p-2 rounded
                    bg-green-500/10 border border-green-500/20 text-green-400
                  `}>
                    ✅ Wallet & Account Linked
                  </div>
                ) : (
                  <WalletAuthButton
                    mode="link"
                    onSuccess={() => setIsOpen(false)}
                  />
                )}
              </div>

              {/* Network Indicator */}
              <div className={`
                text-xs text-center p-2 rounded border-t
                border-[${ColorTokens.overlayLight}] text-[${ColorTokens.textTertiary}]
              `}>
                <div className="flex items-center justify-center space-x-2">
                  <div className={`w-2 h-2 rounded-full ${
                    import.meta.env.VITE_SOLANA_NETWORK === 'local'
                      ? 'bg-yellow-500'
                      : 'bg-green-500'
                  }`}></div>
                  <span>
                    Network: {import.meta.env.VITE_SOLANA_NETWORK === 'local' ? 'Local Validator' : 'Devnet'}
                  </span>
                </div>
              </div>

              {/* Logout Button */}
              <Button
                variant="danger"
                size="small"
                fullWidth
                icon={<LogOut className="w-4 h-4" />}
                onClick={handleLogout}
              >
                Sign Out
              </Button>
            </div>
          </div>
        )}

        {/* Add Funds Modal */}
        {showAddFunds && (
          <TransferToGamingWallet
            isModal={true}
            onClose={() => setShowAddFunds(false)}
            onSuccess={() => {
              setShowAddFunds(false);
              // Optionally show success message or refresh balances
            }}
          />
        )}

        {/* Cash Out Modal */}
        {showCashOut && (
          <CashOutFromGamingWallet
            isModal={true}
            onClose={() => setShowCashOut(false)}
            onSuccess={() => {
              setShowCashOut(false);
              // Optionally show success message or refresh balances
            }}
          />
        )}
      </div>
    );
  }

  // If user is not logged in, show login/signup dropdown or wallet info
  return (
    <div className="relative" ref={dropdownRef}>
      {wallet?.connected ? (
        // Wallet connected but not logged in - show wallet info like dropdown
        <button
          onClick={() => setIsOpen(!isOpen)}
          className={`
            flex items-center space-x-3 px-4 py-2
            bg-[${ColorTokens.bgTertiary}] rounded-lg
            hover:bg-[${ColorTokens.overlayLight}] transition-colors
            border border-[${ColorTokens.overlayLight}]
          `}
        >
          {/* Balance Display */}
          <div className="text-right">
            <div className={`text-sm font-bold text-[${ColorTokens.accentPrimary}]`}>
              {(wallet.balance || 0).toFixed(4)} SOL
            </div>
            <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
              Available Balance
            </div>
          </div>

          {/* Wallet Icon */}
          <div className={`
            w-8 h-8 bg-gradient-to-r from-[${ColorTokens.accentPrimary}] to-[${ColorTokens.accentSecondary}]
            rounded-full flex items-center justify-center
          `}>
            <Wallet className="w-4 h-4 text-black" />
          </div>

          <div className="text-left">
            <div className={`text-sm font-medium text-[${ColorTokens.textPrimary}]`}>
              {wallet.publicKey?.toString().slice(0, 6)}...{wallet.publicKey?.toString().slice(-4)}
            </div>
            <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
              SOL Network
            </div>
          </div>
          <ChevronDown className="w-4 h-4 text-gray-400" />
        </button>
      ) : (
        // No wallet connected - show regular login button
        <Button
          variant="primary"
          size="medium"
          icon={<LogIn className="w-4 h-4" />}
          onClick={() => setIsOpen(!isOpen)}
          className="min-w-[120px]"
        >
          {isOpen ? 'Close' : 'Login / Sign Up'}
        </Button>
      )}

      {isOpen && (
        <div className={`
          absolute right-0 mt-2 w-80
          bg-[#1a1a1a] rounded-lg shadow-lg
          border border-[${ColorTokens.overlayLight}] z-50
        `}>
          <div className="p-4 space-y-4">
            {wallet?.connected ? (
              // Wallet connected but not logged in - show balance widget and auth options
              <>
                {/* Wallet Balances Widget - same as logged in but gaming wallet disabled */}
                <div className="space-y-3">
                  <h4 className={`text-sm font-medium text-[${ColorTokens.textPrimary}] border-b border-[#333] pb-2`}>
                    Wallet Balances
                  </h4>

                  {/* Balance Display */}
                  <div className="grid grid-cols-2 gap-3">
                    {/* Gaming Wallet - Disabled when not logged in */}
                    <div className={`
                      bg-[${ColorTokens.bgTertiary}] rounded-lg p-3
                      border border-[${ColorTokens.overlayLight}]
                      opacity-50
                    `}>
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center space-x-2">
                          <Wallet className="w-4 h-4 text-gray-500" />
                          <span className={`text-xs font-medium text-[${ColorTokens.textSecondary}]`}>
                            Gaming Wallet
                          </span>
                        </div>
                        <button
                          disabled={true}
                          className="p-1 rounded transition-colors opacity-50 cursor-not-allowed"
                          title="Sign in to access gaming wallet"
                        >
                          <RotateCcw className="w-3 h-3 text-gray-500" />
                        </button>
                      </div>
                      <div className="text-lg font-bold text-gray-500">
                        ---.---- SOL
                      </div>
                      <div className="text-xs text-gray-500 mt-1">
                        Sign in to access
                      </div>
                    </div>

                    {/* Personal Wallet */}
                    <div className={`
                      bg-[${ColorTokens.bgTertiary}] rounded-lg p-3
                      border border-[${ColorTokens.overlayLight}]
                    `}>
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center space-x-2">
                          <Wallet className="w-4 h-4 text-green-400" />
                          <span className={`text-xs font-medium text-[${ColorTokens.textSecondary}]`}>
                            Personal Wallet
                          </span>
                        </div>
                        <button
                          onClick={handleRefreshPersonalWallet}
                          disabled={isRefreshingPersonal}
                          className="p-1 hover:bg-gray-600 rounded transition-colors disabled:opacity-50"
                          title="Refresh personal wallet balance"
                        >
                          <RotateCcw className={`w-3 h-3 text-gray-400 hover:text-white ${isRefreshingPersonal ? 'animate-spin' : ''}`} />
                        </button>
                      </div>
                      <div className="text-lg font-bold text-green-400">
                        {wallet?.balance?.toFixed(4) || '0.0000'} SOL
                      </div>
                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#333]">
                        <span className="text-xs text-gray-400 font-mono">
                          {truncateAddress(wallet.publicKey?.toString() || '')}
                        </span>
                        <button
                          onClick={() => copyToClipboard(wallet.publicKey?.toString() || '', 'personal')}
                          className="ml-2 p-1 hover:bg-gray-600 rounded transition-colors"
                          title="Copy personal wallet address"
                        >
                          {copiedPersonal ? (
                            <Check className="w-3 h-3 text-green-400" />
                          ) : (
                            <Copy className="w-3 h-3 text-gray-400 hover:text-white" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sign In Options */}
                <div className="space-y-3">
                  <h4 className={`text-sm font-medium text-[${ColorTokens.textPrimary}] text-center`}>
                    {authMode === 'login' ? 'Sign in to your account' : 'Create a new account'}
                  </h4>

                  {/* Username/Password Form */}
                  <LoginForm
                    mode={authMode}
                    onSuccess={handleAuthSuccess}
                    onSwitchMode={handleSwitchMode}
                    compact={true}
                  />

                  {/* Divider */}
                  <div className="relative">
                    <div className={`absolute inset-0 flex items-center`}>
                      <div className={`w-full border-t border-[${ColorTokens.overlayLight}]`} />
                    </div>
                    <div className="relative flex justify-center text-sm">
                      <span className={`bg-[#1a1a1a] px-2 text-[${ColorTokens.textTertiary}]`}>
                        or sign in with wallet
                      </span>
                    </div>
                  </div>

                  {/* Wallet Authentication */}
                  <WalletAuthButton
                    mode="auth"
                    onSuccess={handleAuthSuccess}
                  />
                </div>

                {/* Disconnect Wallet */}
                <Button
                  variant="danger"
                  size="small"
                  fullWidth
                  icon={<LogOut className="w-4 h-4" />}
                  onClick={() => {
                    disconnectWallet();
                    setIsOpen(false);
                  }}
                >
                  Disconnect Wallet
                </Button>
              </>
            ) : (
              // No wallet connected - show regular auth flow
              <>
                {/* Header */}
                <div className="text-center">
                  <h3 className={`text-lg font-bold text-[${ColorTokens.textPrimary}] mb-1`}>
                    {authMode === 'login' ? 'Sign In' : 'Create Account'}
                  </h3>
                  <p className={`text-sm text-[${ColorTokens.textSecondary}]`}>
                    {authMode === 'login'
                      ? 'Welcome back! Choose how to sign in.'
                      : 'Join GameGains to start playing!'}
                  </p>
                </div>

                {/* Username/Password Form */}
                <div className="space-y-3">
                  <LoginForm
                    mode={authMode}
                    onSuccess={handleAuthSuccess}
                    onSwitchMode={handleSwitchMode}
                    compact={true}
                  />
                </div>

                {/* Divider */}
                <div className="relative">
                  <div className={`absolute inset-0 flex items-center`}>
                    <div className={`w-full border-t border-[${ColorTokens.overlayLight}]`} />
                  </div>
                  <div className="relative flex justify-center text-sm">
                    <span className={`bg-[#1a1a1a] px-2 text-[${ColorTokens.textTertiary}]`}>
                      or
                    </span>
                  </div>
                </div>

                {/* Wallet Authentication */}
                <WalletAuthButton
                  mode="auth"
                  onSuccess={handleAuthSuccess}
                />
              </>
            )}

            {/* Network Indicator */}
            <div className={`
              text-xs text-center p-2 rounded border-t
              border-[${ColorTokens.overlayLight}] text-[${ColorTokens.textTertiary}]
            `}>
              <div className="flex items-center justify-center space-x-2">
                <div className={`w-2 h-2 rounded-full ${
                  import.meta.env.VITE_SOLANA_NETWORK === 'local'
                    ? 'bg-yellow-500'
                    : 'bg-green-500'
                }`}></div>
                <span>
                  Network: {import.meta.env.VITE_SOLANA_NETWORK === 'local' ? 'Local Validator' : 'Devnet'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AuthButton;