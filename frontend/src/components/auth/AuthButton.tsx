import React, { useState, useEffect, useRef } from 'react';
import { User, LogIn, LogOut, Wallet, Link as LinkIcon, ChevronDown } from 'lucide-react';
import { useAuth } from '../../contexts/AuthProvider';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import { ColorTokens } from '../../styles/tokens';
import Button from '../ui/Button';
import LoginForm from './LoginForm';
import WalletAuthButton from './WalletAuthButton';

const AuthButton: React.FC = () => {
  const { isLoggedIn, user, logout, isFullyAuthenticated } = useAuth();
  const { connected: walletConnected, publicKey } = useSecureWallet();
  const [isOpen, setIsOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [showAutoLinkNotification, setShowAutoLinkNotification] = useState(false);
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
    if (walletConnected && publicKey) {
      setShowAutoLinkNotification(true);
      setTimeout(() => setShowAutoLinkNotification(false), 3000);
    }
    setIsOpen(false);
  };

  const handleSwitchMode = () => {
    setAuthMode(authMode === 'login' ? 'register' : 'login');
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
            absolute right-0 mt-2 w-80 
            bg-[#1a1a1a] rounded-lg shadow-lg 
            border border-[${ColorTokens.overlayLight}] z-50
          `}>
            <div className="p-4 space-y-3">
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
      </div>
    );
  }

  // If user is not logged in, show login/signup dropdown
  return (
    <div className="relative" ref={dropdownRef}>
      <Button
        variant="primary"
        size="medium"
        icon={<LogIn className="w-4 h-4" />}
        onClick={() => setIsOpen(!isOpen)}
        className="min-w-[120px]"
      >
        {isOpen ? 'Close' : 'Login / Sign Up'}
      </Button>

      {isOpen && (
        <div className={`
          absolute right-0 mt-2 w-80 
          bg-[#1a1a1a] rounded-lg shadow-lg 
          border border-[${ColorTokens.overlayLight}] z-50
        `}>
          <div className="p-4 space-y-4">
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
                <span className={`bg-[${ColorTokens.bgSecondary}] px-2 text-[${ColorTokens.textTertiary}]`}>
                  or
                </span>
              </div>
            </div>

            {/* Wallet Authentication */}
            <WalletAuthButton 
              mode="auth" 
              onSuccess={handleAuthSuccess}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default AuthButton;