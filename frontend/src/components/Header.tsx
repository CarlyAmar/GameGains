import React, { useState, useEffect } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { User, LogIn, LogOut, Wallet, Link as LinkIcon, ChevronDown, Copy, ExternalLink } from 'lucide-react';
import WalletConnection from './enhanced/WalletConnection';
import AuthModal from './auth/AuthModal';
import Modal from './ui/Modal';
import Card from './ui/Card';
import Tooltip from './ui/Tooltip';
import { useAuth } from '../contexts/AuthProvider';
import { useSecureWallet } from '../contexts/SecureWalletProvider';
import { ColorTokens } from '../styles/tokens';
import Button from './ui/Button';

interface HeaderProps {
  onToggleSidebar: () => void;
}

const Header: React.FC<HeaderProps> = ({ onToggleSidebar }) => {
  const { isLoggedIn, user, logout, linkWallet, isFullyAuthenticated } = useAuth();
  const { connected: walletConnected, publicKey, connect } = useSecureWallet();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [selectedNetwork, setSelectedNetwork] = useState<'SOL' | 'ETH'>('SOL');
  const [connecting, setConnecting] = useState<string | null>(null);

  // Wallet options (copied from WalletConnection)
  const walletOptions = [
    {
      id: 'phantom',
      name: 'Phantom',
      icon: '👻',
      network: 'SOL',
      description: 'Leading Solana wallet with mobile support',
      installed: typeof window !== 'undefined' && !!(window as any).solana?.isPhantom,
      downloadUrl: 'https://phantom.app/'
    },
    {
      id: 'solflare',
      name: 'Solflare',
      icon: '☀️',
      network: 'SOL',
      description: 'Secure Solana wallet with hardware support',
      installed: typeof window !== 'undefined' && !!(window as any).solflare,
      downloadUrl: 'https://solflare.com/'
    },
    {
      id: 'backpack',
      name: 'Backpack',
      icon: '🎒',
      network: 'SOL',
      description: 'Multi-chain wallet for Solana ecosystem',
      installed: typeof window !== 'undefined' && !!(window as any).backpack,
      downloadUrl: 'https://backpack.app/'
    }
  ];

  const filteredWallets = walletOptions.filter(wallet => wallet.network === selectedNetwork);

  const handleLogin = () => {
    setAuthMode('login');
    setShowAuthModal(true);
  };

  const handleRegister = () => {
    setAuthMode('register');
    setShowAuthModal(true);
  };

  const [showWalletModal, setShowWalletModal] = useState(false);

  const handleConnectWallet = async (walletId: string) => {
    const wallet = walletOptions.find(w => w.id === walletId);
    if (!wallet) return;

    if (!wallet.installed && wallet.downloadUrl) {
      window.open(wallet.downloadUrl, '_blank');
      return;
    }

    setConnecting(walletId);
    try {
      let targetWallet = null;
      
      switch (walletId) {
        case 'phantom':
          targetWallet = (window as any).solana?.isPhantom ? (window as any).solana : null;
          break;
        case 'solflare':
          targetWallet = (window as any).solflare;
          break;
        case 'backpack':
          targetWallet = (window as any).backpack;
          break;
        default:
          targetWallet = (window as any).solana;
      }

      if (!targetWallet) {
        throw new Error(`${wallet.name} wallet not found`);
      }

      await connect(targetWallet);
      setShowWalletModal(false);
      
      // After successful wallet connection, automatically link it if user is logged in
      // We'll use useEffect to handle this
    } catch (error) {
      console.error('Connection failed:', error);
      alert(`Failed to connect to ${wallet.name}. Please make sure it's installed and try again.`);
    } finally {
      setConnecting(null);
    }
  };

  const handleLinkWallet = async () => {
    // If wallet is not connected, show wallet connection modal first
    if (!walletConnected || !publicKey) {
      setShowWalletModal(true);
      return;
    }

    // If wallet is connected and user is logged in, link the wallet
    if (publicKey && isLoggedIn) {
      const success = await linkWallet(publicKey.toString());
      if (success) {
        console.log('✅ Wallet linked successfully');
        // Close the user dropdown after successful linking
        setShowUserDropdown(false);
      }
    }
  };

  // Auto-link wallet after connection if user is logged in
  useEffect(() => {
    if (walletConnected && publicKey && isLoggedIn && !isFullyAuthenticated) {
      handleLinkWallet();
    }
  }, [walletConnected, publicKey, isLoggedIn]);

  const handleLogout = async () => {
    await logout();
    setShowUserDropdown(false);
  };

  return (
    <>
      <header className="flex items-center justify-between h-[64px] px-6 bg-black shadow-sm border-b border-gray-700">
        {/* Left: Logo */}
        <Link to="/" className="flex items-center space-x-3">
          <img 
            src="/gg.png" 
            alt="GameGains" 
            className="h-10 w-auto"
          />
        </Link>

        {/* Right: Authentication Status */}
        <div className="flex items-center space-x-4">
          {/* User Account Status */}
          {isLoggedIn ? (
            <div className="relative">
              <button
                onClick={() => setShowUserDropdown(!showUserDropdown)}
                className={`
                  flex items-center space-x-2 px-3 py-2
                  bg-[${ColorTokens.bgTertiary}] rounded-lg
                  hover:bg-[${ColorTokens.overlayLight}] transition-colors
                  border border-[${ColorTokens.overlayLight}]
                `}
              >
                <div className={`
                  w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-500
                  rounded-full flex items-center justify-center
                `}>
                  <User className="w-4 h-4 text-white" />
                </div>
                <div className="text-left">
                  <div className={`text-sm font-medium text-[${ColorTokens.textPrimary}]`}>
                    {user?.username}
                  </div>
                  <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
                    {isFullyAuthenticated ? 'Full Access' : 
                     user?.wallet_address ? 'Connect Wallet' : 'Link Wallet'}
                  </div>
                </div>
              </button>

              {showUserDropdown && (
                <div className={`
                  absolute right-0 mt-2 w-64 
                  bg-[${ColorTokens.bgSecondary}] rounded-lg shadow-lg 
                  border border-[${ColorTokens.overlayLight}] z-50
                `}>
                  <div className="p-4 space-y-3">
                    <div className="text-center border-b border-gray-700 pb-3">
                      <div className={`text-sm font-medium text-[${ColorTokens.textPrimary}]`}>
                        {user?.username}
                      </div>
                      <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
                        {user?.email}
                      </div>
                    </div>

                    {/* Wallet Link Status */}
                    {walletConnected && !isFullyAuthenticated && user?.wallet_address !== publicKey?.toString() && (
                      <Button
                        variant="primary"
                        size="small"
                        fullWidth
                        icon={<LinkIcon className="w-4 h-4" />}
                        onClick={handleLinkWallet}
                      >
                        {user?.wallet_address ? 'Update Wallet' : 'Link Wallet'}
                      </Button>
                    )}

                    {/* Always show Link Wallet button for testing */}
                    <Button
                      variant="secondary"
                      size="small"
                      fullWidth
                      icon={<LinkIcon className="w-4 h-4" />}
                      onClick={handleLinkWallet}
                    >
                      Link Wallet to Account
                    </Button>

                    {isFullyAuthenticated && (
                      <div className={`
                        text-xs text-center p-2 rounded
                        bg-green-500/10 border border-green-500/20 text-green-400
                      `}>
                        ✅ Wallet & Account Linked
                      </div>
                    )}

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
          ) : (
            <div className="flex items-center space-x-2">
              <Button
                variant="ghost"
                size="small"
                icon={<LogIn className="w-4 h-4" />}
                onClick={handleLogin}
              >
                Sign In
              </Button>
              <Button
                variant="primary"
                size="small"
                icon={<User className="w-4 h-4" />}
                onClick={handleRegister}
              >
                Sign Up
              </Button>
            </div>
          )}

          {/* Wallet Connection */}
          <WalletConnection />
        </div>
      </header>

      {/* Auth Modal */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        initialMode={authMode}
      />

      {/* Wallet Connection Modal */}
      <Modal
        isOpen={showWalletModal}
        onClose={() => setShowWalletModal(false)}
        title="Connect Wallet to Link to Account"
        size="medium"
      >
        <div className="space-y-6">
          {/* Network Selector */}
          <div>
            <label className={`block text-sm font-medium text-[${ColorTokens.textSecondary}] mb-3`}>
              Select Network
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setSelectedNetwork('SOL')}
                className={`
                  p-4 rounded-lg border transition-all duration-200
                  ${selectedNetwork === 'SOL'
                    ? `border-[${ColorTokens.accentPrimary}] bg-[${ColorTokens.overlayAccent}]`
                    : `border-[${ColorTokens.overlayLight}] bg-[${ColorTokens.bgTertiary}] hover:bg-[${ColorTokens.overlayLight}]`
                  }
                `}
              >
                <div className="text-center">
                  <div className="text-3xl mb-2">◎</div>
                  <div className="font-semibold text-white">Solana</div>
                  <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>SOL, USDC</div>
                </div>
              </button>
              <button
                onClick={() => setSelectedNetwork('ETH')}
                disabled
                className={`
                  p-4 rounded-lg border transition-all duration-200 opacity-50 cursor-not-allowed
                  border-[${ColorTokens.overlayLight}] bg-[${ColorTokens.bgTertiary}]
                `}
              >
                <div className="text-center">
                  <div className="text-3xl mb-2">⟠</div>
                  <div className="font-semibold text-white">Ethereum</div>
                  <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>Coming Soon</div>
                </div>
              </button>
            </div>
          </div>

          {/* Wallet Options */}
          <div className="space-y-3">
            {filteredWallets.map((wallet) => (
              <button
                key={wallet.id}
                onClick={() => handleConnectWallet(wallet.id)}
                disabled={connecting === wallet.id}
                className={`
                  w-full flex items-center justify-between p-4 
                  bg-[${ColorTokens.bgTertiary}] rounded-lg 
                  hover:bg-[${ColorTokens.overlayLight}] 
                  transition-colors disabled:opacity-50
                `}
              >
                <div className="flex items-center space-x-3">
                  <div className={`
                    w-12 h-12 bg-[${ColorTokens.overlayLight}] rounded-full 
                    flex items-center justify-center text-2xl
                  `}>
                    {wallet.icon}
                  </div>
                  <div className="text-left">
                    <div className="font-semibold text-white">{wallet.name}</div>
                    <div className={`text-sm text-[${ColorTokens.textTertiary}]`}>
                      {wallet.description}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  {connecting === wallet.id ? (
                    <div className="animate-spin w-5 h-5 border-2 border-[#FFD300] border-t-transparent rounded-full" />
                  ) : wallet.installed ? (
                    <div className={`text-[${ColorTokens.success}] text-sm font-medium`}>
                      Detected
                    </div>
                  ) : (
                    <div className={`text-[${ColorTokens.warning}] text-sm font-medium`}>
                      Install
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>

          {/* Security Notice */}
          <Card variant="outlined" padding="medium">
            <div className="text-center">
              <div className={`text-sm text-[${ColorTokens.textSecondary}] space-y-2`}>
                <p><strong className="text-[#FFD300]">🔗 Link Wallet to Account:</strong></p>
                <ul className="text-xs space-y-1">
                  <li>• Connect your wallet securely</li>
                  <li>• Link to your {user?.username} account</li>
                  <li>• Enable full GameGains features</li>
                  <li>• Your keys remain in your control</li>
                </ul>
              </div>
            </div>
          </Card>
        </div>
      </Modal>

      {/* Click outside to close dropdown */}
      {showUserDropdown && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setShowUserDropdown(false)}
        />
      )}
    </>
  );
};

export default Header;