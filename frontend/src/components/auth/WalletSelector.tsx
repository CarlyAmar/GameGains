import React, { useState } from 'react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import { ColorTokens } from '../../styles/tokens';
import Modal from '../ui/Modal';
import Card from '../ui/Card';

interface WalletOption {
  id: string;
  name: string;
  icon: string;
  network: 'SOL' | 'ETH';
  description: string;
  installed?: boolean;
  downloadUrl?: string;
}

interface WalletSelectorProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  title?: string;
}

const WalletSelector: React.FC<WalletSelectorProps> = ({ 
  isOpen, 
  onClose, 
  onSuccess,
  title = "Connect Wallet"
}) => {
  const { connect } = useSecureWallet();
  const [selectedNetwork, setSelectedNetwork] = useState<'SOL' | 'ETH'>('SOL');
  const [connecting, setConnecting] = useState<string | null>(null);

  const walletOptions: WalletOption[] = [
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
      onSuccess();
    } catch (error) {
      console.error('Connection failed:', error);
      alert(`Failed to connect to ${wallet.name}. Please make sure it's installed and try again.`);
    } finally {
      setConnecting(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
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
              onClick={() => handleConnect(wallet.id)}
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
                  <div className={`text-green-400 text-sm font-medium`}>
                    Detected
                  </div>
                ) : (
                  <div className={`text-orange-400 text-sm font-medium`}>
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
              <p><strong className="text-[#FFD300]">🔒 Secure Authentication:</strong></p>
              <ul className="text-xs space-y-1">
                <li>• Non-custodial - You control your funds</li>
                <li>• Signature-based authentication</li>
                <li>• Smart contract verified transactions</li>
                <li>• No personal information required</li>
              </ul>
            </div>
          </div>
        </Card>
      </div>
    </Modal>
  );
};

export default WalletSelector;