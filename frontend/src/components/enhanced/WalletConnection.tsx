import React, { useState } from 'react';
import { Wallet, ChevronDown, Copy, ExternalLink, LogOut, Shield } from 'lucide-react';
import { useUnifiedAuth } from '../../contexts/UnifiedAuthProvider';
import { ColorTokens, TypographyTokens } from '../../styles/tokens';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import Card from '../ui/Card';
import Tooltip from '../ui/Tooltip';

interface WalletOption {
  id: string;
  name: string;
  icon: string;
  network: 'SOL' | 'ETH';
  description: string;
  installed?: boolean;
  downloadUrl?: string;
}

const WalletConnection: React.FC = () => {
  const {
    wallet,
    disconnectWallet,
    connectWallet
  } = useUnifiedAuth();

  const isConnected = wallet?.connected;
  const publicKey = wallet?.publicKey;
  const balance = wallet?.balance || 0;
  
  const address = publicKey?.toString();
  const network = 'SOL'; // Default to Solana for SecureWalletProvider
  const [showModal, setShowModal] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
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
    },
    {
      id: 'metamask',
      name: 'MetaMask',
      icon: '🦊',
      network: 'ETH',
      description: 'Most popular Ethereum wallet',
      installed: typeof window !== 'undefined' && !!(window as any).ethereum?.isMetaMask,
      downloadUrl: 'https://metamask.io/'
    },
    {
      id: 'walletconnect',
      name: 'WalletConnect',
      icon: '🔗',
      network: 'ETH',
      description: 'Connect with 300+ wallets',
      installed: true
    },
    {
      id: 'coinbase',
      name: 'Coinbase Wallet',
      icon: '🔵',
      network: 'ETH',
      description: 'Self-custody wallet from Coinbase',
      installed: typeof window !== 'undefined' && !!(window as any).ethereum?.isCoinbaseWallet,
      downloadUrl: 'https://wallet.coinbase.com/'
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
        case 'metamask':
          targetWallet = (window as any).ethereum?.isMetaMask ? (window as any).ethereum : null;
          break;
        case 'coinbase':
          targetWallet = (window as any).ethereum?.isCoinbaseWallet ? (window as any).ethereum : null;
          break;
        case 'walletconnect':
          // WalletConnect needs special handling
          targetWallet = { id: 'walletconnect', type: 'walletconnect' };
          break;
        default:
          targetWallet = (window as any).solana;
      }

      if (!targetWallet) {
        throw new Error(`${wallet.name} wallet not found`);
      }

      await connectWallet();
      setShowModal(false);
    } catch (error) {
      console.error('Connection failed:', error);
      alert(`Failed to connect to ${wallet.name}. Please make sure it's installed and try again.`);
    } finally {
      setConnecting(null);
    }
  };

  const formatAddress = (addr: string) => {
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
  };

  const copyAddress = async () => {
    if (address) {
      await navigator.clipboard.writeText(address);
    }
  };

  const openExplorer = () => {
    if (!address) return;
    const explorerUrl = network === 'SOL' 
      ? `https://solscan.io/account/${address}`
      : `https://etherscan.io/address/${address}`;
    window.open(explorerUrl, '_blank');
  };

  if (!isConnected) {
    return (
      <>
        <Button
          variant="primary"
          size="medium"
          icon={<Wallet className="w-4 h-4" />}
          onClick={() => setShowModal(true)}
          className="min-w-[180px]"
        >
          Connect Wallet
        </Button>

        <Modal
          isOpen={showModal}
          onClose={() => setShowModal(false)}
          title="Connect Wallet"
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
                  className={`
                    p-4 rounded-lg border transition-all duration-200
                    ${selectedNetwork === 'ETH'
                      ? `border-[${ColorTokens.accentPrimary}] bg-[${ColorTokens.overlayAccent}]`
                      : `border-[${ColorTokens.overlayLight}] bg-[${ColorTokens.bgTertiary}] hover:bg-[${ColorTokens.overlayLight}]`
                    }
                  `}
                >
                  <div className="text-center">
                    <div className="text-3xl mb-2">⟠</div>
                    <div className="font-semibold text-white">Ethereum</div>
                    <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>ETH, USDC</div>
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
                  <p><strong className="text-[#FFD300]">Security Features:</strong></p>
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
      </>
    );
  }

  return (
    <div className="relative">
      <div className="flex items-center space-x-4">
        {/* Balance Display */}
        <div className="text-right">
          <div className={`
            text-lg font-bold text-[${ColorTokens.accentPrimary}]
            font-[${TypographyTokens.bodySmall}]
          `}>
            {balance.toFixed(4)} {network}
          </div>
          <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
            Available Balance
          </div>
        </div>

        {/* Wallet Dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowDropdown(!showDropdown)}
            className={`
              flex items-center space-x-3 px-4 py-3
              bg-[${ColorTokens.bgTertiary}] rounded-lg
              hover:bg-[${ColorTokens.overlayLight}] transition-colors
              border border-[${ColorTokens.overlayLight}]
            `}
          >
            <div className={`
              w-8 h-8 bg-gradient-to-r from-[${ColorTokens.accentPrimary}] to-[${ColorTokens.accentSecondary}]
              rounded-full flex items-center justify-center
            `}>
              <span className="text-black font-bold text-sm">
                {network === 'SOL' ? '◎' : '⟠'}
              </span>
            </div>
            <div className="text-left">
              <div className={`text-sm font-medium text-[${ColorTokens.textPrimary}]`}>
                {formatAddress(address!)}
              </div>
              <div className={`text-xs text-[${ColorTokens.textTertiary}]`}>
                {network} Network
              </div>
            </div>
            <ChevronDown className="w-4 h-4 text-gray-400" />
          </button>

          {showDropdown && (
            <div className={`
              absolute right-0 mt-2 w-64 
              bg-[${ColorTokens.bgSecondary}] rounded-lg shadow-lg 
              border border-[${ColorTokens.overlayLight}] z-50
            `}>
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className={`text-sm text-[${ColorTokens.textSecondary}]`}>
                    Wallet Address
                  </span>
                  <div className="flex space-x-2">
                    <Tooltip content="Copy Address">
                      <button
                        onClick={copyAddress}
                        className={`p-1 hover:bg-[${ColorTokens.overlayLight}] rounded`}
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    </Tooltip>
                    <Tooltip content="View on Explorer">
                      <button
                        onClick={openExplorer}
                        className={`p-1 hover:bg-[${ColorTokens.overlayLight}] rounded`}
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    </Tooltip>
                  </div>
                </div>
                
                <div className={`
                  text-xs font-[${TypographyTokens.bodySmall}] 
                  text-[${ColorTokens.textPrimary}] break-all
                  bg-[${ColorTokens.bgTertiary}] p-2 rounded
                `}>
                  {address}
                </div>

                <hr className={`border-[${ColorTokens.overlayLight}]`} />

                <Button
                  variant="danger"
                  size="small"
                  fullWidth
                  icon={<LogOut className="w-4 h-4" />}
                  onClick={() => {
                    disconnectWallet();
                    setShowDropdown(false);
                  }}
                >
                  Disconnect
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Click outside to close dropdown */}
      {showDropdown && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setShowDropdown(false)}
        />
      )}
    </div>
  );
};

export default WalletConnection;
