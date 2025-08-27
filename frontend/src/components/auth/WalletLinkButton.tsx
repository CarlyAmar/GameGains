import React, { useState } from 'react';
import { Wallet, Link as LinkIcon, Check, AlertCircle } from 'lucide-react';
import { useUnifiedAuth } from '../../contexts/UnifiedAuthProvider';
import { ColorTokens } from '../../styles/tokens';
import Button from '../ui/Button';

interface WalletLinkButtonProps {
  onSuccess?: () => void;
}

const WalletLinkButton: React.FC<WalletLinkButtonProps> = ({ onSuccess }) => {
  const { linkWallet, user, isFullyAuthenticated, wallet } = useUnifiedAuth();
  const walletConnected = wallet?.connected || false;
  const publicKey = wallet?.publicKey;
  const [isLinking, setIsLinking] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleLinkWallet = async () => {
    if (!walletConnected || !publicKey) {
      setError('Please connect your wallet first');
      return;
    }

    setIsLinking(true);
    setError('');
    setSuccess(false);

    try {
      const success = await linkWallet(publicKey.toString());
      if (success) {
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
      setIsLinking(false);
    }
  };

  // If wallet is already linked and matches current wallet
  if (isFullyAuthenticated && user?.wallet_address === publicKey?.toString()) {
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

  // If user has a different wallet linked
  if (user?.wallet_address && user.wallet_address !== publicKey?.toString()) {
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
              Linked:  {user.wallet_address.slice(0, 8)}...{user.wallet_address.slice(-8)}
              Current: {publicKey?.toString()}
            </div>
          </div>
        </div>
        
        {walletConnected && (
          <Button
            onClick={handleLinkWallet}
            disabled={isLinking}
            variant="primary"
            size="medium"
            fullWidth
            icon={<LinkIcon className="w-4 h-4" />}
          >
            {isLinking ? 'Linking...' : 'Link Current Wallet'}
          </Button>
        )}
      </div>
    );
  }

  // Show link button if no wallet is linked or wallet doesn't match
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
          <span className="font-medium">Wallet linked successfully!</span>
        </div>
      )}

      {/* Wallet Status */}
      <div className={`
        flex items-center justify-between p-3 rounded-lg
        bg-[${ColorTokens.bgTertiary}] border border-[${ColorTokens.overlayLight}]
      `}>
        <div className="flex items-center space-x-2">
          <Wallet className={`w-5 h-5 text-[${ColorTokens.textTertiary}]`} />
          <div>
            <div className={`text-sm font-medium text-[${ColorTokens.textPrimary}]`}>
              Wallet Status
            </div>
            <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
              {walletConnected ? (
                <>Connected: {publicKey?.toString().slice(0, 8)}...{publicKey?.toString().slice(-8)}</>
              ) : (
                'Not connected'
              )}
            </div>
          </div>
        </div>
        <div className={`
          px-2 py-1 rounded text-xs font-medium
          ${walletConnected 
            ? 'bg-green-500/10 text-green-400' 
            : 'bg-red-500/10 text-red-400'
          }
        `}>
          {walletConnected ? 'Connected' : 'Disconnected'}
        </div>
      </div>

      {/* Link Button */}
      <Button
        onClick={handleLinkWallet}
        disabled={isLinking || !walletConnected}
        variant="primary"
        size="medium"
        fullWidth
        icon={<LinkIcon className="w-4 h-4" />}
      >
        {isLinking ? (
          <div className="flex items-center justify-center space-x-2">
            <div className="animate-spin w-4 h-4 border-2 border-black border-t-transparent rounded-full" />
            <span>Linking Wallet...</span>
          </div>
        ) : (
          'Link Wallet to Account'
        )}
      </Button>

      {!walletConnected && (
        <p className={`text-xs text-center text-[${ColorTokens.textTertiary}]`}>
          Connect your wallet first to link it to your account
        </p>
      )}
    </div>
  );
};

export default WalletLinkButton;
