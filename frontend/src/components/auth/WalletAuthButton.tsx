import React, { useState } from 'react';
import { Wallet, Link as LinkIcon, Check, AlertCircle, ChevronDown } from 'lucide-react';
import { useUnifiedAuth } from '../../contexts/UnifiedAuthProvider';
import { ColorTokens, TypographyTokens } from '../../styles/tokens';
import Button from '../ui/Button';
import Card from '../ui/Card';
import WalletSelector from './WalletSelector';

interface WalletAuthButtonProps {
  mode: 'auth' | 'link'; // 'auth' for wallet-only authentication, 'link' for linking to existing account
  onSuccess?: () => void;
}

const WalletAuthButton: React.FC<WalletAuthButtonProps> = ({ mode, onSuccess }) => {
  const { linkWallet, user, isFullyAuthenticated, authenticateWithWallet, connectWallet, wallet } = useUnifiedAuth();
  const [showWalletSelector, setShowWalletSelector] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [selectedNetwork, setSelectedNetwork] = useState<'SOL' | 'ETH'>('SOL');
  const [connecting, setConnecting] = useState<string | null>(null);

  // Wallet options (moved from WalletConnection)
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

  const handleConnect = async (walletId: string) => {
    const wallet = walletOptions.find(w => w.id === walletId);
    if (!wallet) return;

    if (!wallet.installed && wallet.downloadUrl) {
      window.open(wallet.downloadUrl, '_blank');
      return;
    }

    setConnecting(walletId);
    try {
      // Get the actual wallet object from window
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

      // Use unified auth provider's connectWallet method
      const connected = await connectWallet();
      setShowWalletSelector(false);
      
      // After wallet connection, proceed with auth or linking
      if (mode === 'auth') {
        // Implement wallet authentication
        await handleWalletAuthentication();
      } else if (mode === 'link') {
        // Auto-trigger the link process
        await handleWalletLink();
      }
    } catch (error: any) {
      console.error('Connection failed:', error);
      setError(error.message || 'Failed to connect wallet. Please try again.');
    } finally {
      setConnecting(null);
    }
  };

  const handleWalletAuthentication = async () => {
    if (!wallet?.publicKey || !authenticateWithWallet) {
      setError('Wallet authentication not available');
      return;
    }

    setIsProcessing(true);
    setError('');

    try {
      const result = await authenticateWithWallet(wallet.publicKey.toString());
      if (result) {
        setSuccess(true);
        setTimeout(() => {
          onSuccess?.();
        }, 1500);
      } else {
        setError('Failed to authenticate with wallet. Please try again.');
      }
    } catch (error) {
      setError('An error occurred during wallet authentication.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleWalletLink = async () => {
    if (!wallet?.publicKey) {
      setError('No wallet connected');
      return;
    }

    setIsProcessing(true);
    setError('');

    try {
      const result = await linkWallet(wallet.publicKey.toString());
      if (result) {
        setSuccess(true);
        setTimeout(() => {
          onSuccess?.();
        }, 1500);
      } else {
        setError('Failed to link wallet. Please try again.');
      }
    } catch (error) {
      setError('An error occurred while linking your wallet.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleWalletConnect = async () => {
    // If wallet is not connected, show selector first
    if (!wallet?.connected || !wallet?.publicKey) {
      setShowWalletSelector(true);
      return;
    }

    // If wallet is already connected, proceed with auth or link
    if (mode === 'auth') {
      await handleWalletAuthentication();
    } else if (mode === 'link') {
      await handleWalletLink();
    }
  };

  const handleWalletConnected = async () => {
    setShowWalletSelector(false);
    // Auto-trigger the appropriate process after wallet connection
    if (wallet?.publicKey) {
      if (mode === 'auth') {
        await handleWalletAuthentication();
      } else if (mode === 'link') {
        await handleWalletLink();
      }
    }
  };

  // If wallet is already linked and matches current wallet (for link mode)
  if (mode === 'link' && isFullyAuthenticated && user?.wallet_address === wallet?.publicKey?.toString()) {
    return (
      <div className={`
        flex items-center justify-center p-3 rounded-lg
        bg-green-500/10 border border-green-500/20 text-green-400
      `}>
        <Check className="w-5 h-5 mr-2" />
        <span className="font-medium">Wallet Linked</span>
      </div>
    );
  }

  // If user has a different wallet linked (for link mode)
  if (mode === 'link' && user?.wallet_address && user.wallet_address !== wallet?.publicKey?.toString()) {
    return (
      <div className="space-y-3">
        <div className={`
          flex items-center p-3 rounded-lg
          bg-yellow-500/10 border border-yellow-500/20 text-yellow-400
        `}>
          <AlertCircle className="w-5 h-5 mr-2" />
          <div className="text-sm">
            <div className="font-medium">Different wallet linked</div>
            <div className="text-xs opacity-80">
              Current: {user.wallet_address.slice(0, 8)}...{user.wallet_address.slice(-8)}
            </div>
          </div>
        </div>
        
        <Button
          onClick={handleWalletConnect}
          disabled={isProcessing}
          variant="primary"
          size="small"
          fullWidth
          icon={<LinkIcon className="w-4 h-4" />}
        >
          {isProcessing ? 'Linking...' : 'Update Linked Wallet'}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Error Message */}
      {error && (
        <div className={`
          p-3 rounded-lg bg-red-500/10 border border-red-500/20
          text-red-400 text-sm text-center
        `}>
          {error}
        </div>
      )}

      {/* Success Message */}
      {success && (
        <div className={`
          flex items-center justify-center p-3 rounded-lg
          bg-green-500/10 border border-green-500/20 text-green-400
        `}>
          <Check className="w-5 h-5 mr-2" />
          <span className="font-medium">
            {mode === 'auth' ? 'Authenticated with wallet!' : 'Wallet linked successfully!'}
          </span>
        </div>
      )}

      {/* Main Button */}
      { !wallet?.connected && ( 
        <Button
          onClick={handleWalletConnect}
          disabled={isProcessing}
          variant={mode === 'auth' ? 'secondary' : 'primary'}
          size="medium"
          fullWidth
          //icon={mode === 'auth' ? <Wallet className="w-4 h-4" /> : <LinkIcon className="w-4 h-4" />}
        >
          {isProcessing ? (
            <div className="flex items-center justify-center space-x-2">
              <div className="animate-spin w-4 h-4 border-2 border-black border-t-transparent rounded-full" />
              <span>{mode === 'auth' ? 'Authenticating...' : 'Linking...'}</span>
            </div>
          ) : (
            <>
              {mode === 'auth' ? (
                <>
                  <Wallet className="w-4 h-4 mr-2" />
                  Sign in with Wallet
                </>
              ) : (
                <>
                  <LinkIcon className="w-4 h-4 mr-2" />
                  {wallet?.connected ? 'Link Wallet to Account' : 'Connect & Link Wallet'}
                </>
              )}
            </>
          )}
        </Button>
      )}

      {/* Wallet status info */}
      <div className={`
        flex items-center justify-between p-2 rounded
        bg-[${ColorTokens.bgTertiary}] text-xs
      `}>
        <span className={`text-[${ColorTokens.textTertiary}]`}>Wallet Status:</span>
        <span className={`
          ${wallet?.connected ? 'text-green-400' : 'text-yellow-400'}
        `}>
          {wallet?.connected ? (
            <>Connected: {wallet.publicKey?.toString().slice(0, 10)}...</>
          ) : (
            'Not connected'
          )}
        </span>
      </div>

      { wallet?.connected && wallet.publicKey && (
        <div className="text-right">
          <div className={`
            text-lg font-bold text-[${ColorTokens.accentPrimary}]
            font-[${TypographyTokens.bodySmall}]
          `}>
            {wallet.balance.toFixed(4)} SOL
          </div>
          <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
            Available Balance
          </div>
        </div>  
      )}

      {/* Wallet Selector Modal */}
      {showWalletSelector && (
        <WalletSelector
          isOpen={showWalletSelector}
          onClose={() => setShowWalletSelector(false)}
          onSuccess={handleWalletConnected}
          title={mode === 'auth' ? 'Connect Wallet to Sign In' : 'Connect Wallet to Link'}
        />
      )}
    </div>
  );
};

export default WalletAuthButton;
