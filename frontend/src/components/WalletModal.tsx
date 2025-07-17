import React, { useState } from 'react';
import { X, Wallet, Shield, AlertTriangle } from 'lucide-react';
import { useWallet } from '../contexts/WalletContext';

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface WalletOption {
  id: string;
  name: string;
  icon: string;
  network: 'ETH' | 'SOL';
  description: string;
  installed?: boolean;
  downloadUrl?: string;
}

const WalletModal: React.FC<WalletModalProps> = ({ isOpen, onClose }) => {
  const { connect, switchNetwork } = useWallet();
  const [selectedNetwork, setSelectedNetwork] = useState<'ETH' | 'SOL'>('ETH');
  const [connecting, setConnecting] = useState<string | null>(null);

  if (!isOpen) return null;

  const walletOptions: WalletOption[] = [
    {
      id: 'metamask',
      name: 'MetaMask',
      icon: '🦊',
      network: 'ETH',
      description: 'Most popular Ethereum wallet',
      installed: typeof window !== 'undefined' && !!(window as any).ethereum?.isMetaMask,
      downloadUrl: 'https://metamask.io/download/'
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
      description: 'Coinbase\'s self-custody wallet',
      installed: typeof window !== 'undefined' && !!(window as any).ethereum?.isCoinbaseWallet,
      downloadUrl: 'https://wallet.coinbase.com/'
    },
    {
      id: 'phantom',
      name: 'Phantom',
      icon: '👻',
      network: 'SOL',
      description: 'Leading Solana wallet',
      installed: typeof window !== 'undefined' && !!(window as any).solana?.isPhantom,
      downloadUrl: 'https://phantom.app/'
    },
    {
      id: 'backpack',
      name: 'Backpack',
      icon: '🎒',
      network: 'SOL',
      description: 'Multi-chain wallet for Solana',
      installed: typeof window !== 'undefined' && !!(window as any).backpack,
      downloadUrl: 'https://backpack.app/'
    },
    {
      id: 'solflare',
      name: 'Solflare',
      icon: '☀️',
      network: 'SOL',
      description: 'Secure Solana wallet',
      installed: typeof window !== 'undefined' && !!(window as any).solflare,
      downloadUrl: 'https://solflare.com/'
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
      await connect(walletId);
      onClose();
    } catch (error) {
      console.error('Connection failed:', error);
      // Show error to user
      alert(`Connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setConnecting(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-75">
      <div className="bg-gray-900 rounded-xl p-6 max-w-md w-full mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-2">
            <Wallet className="w-6 h-6 text-[#FFD300]" />
            <h2 className="text-xl font-bold text-[#FFD300]">Connect Wallet</h2>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Network Selector */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-[#AAAAAA] mb-2">
            Select Network
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setSelectedNetwork('ETH')}
              className={`p-3 rounded-lg border transition-colors ${
                selectedNetwork === 'ETH'
                  ? 'border-[#FFD300] bg-yellow-900 bg-opacity-20'
                  : 'border-gray-700 bg-gray-800 hover:bg-gray-700'
              }`}
            >
              <div className="text-center">
                <div className="text-2xl mb-1">⟠</div>
                <div className="text-sm font-medium">Ethereum</div>
                <div className="text-xs text-[#AAAAAA]">ETH, USDC</div>
              </div>
            </button>
            <button
              onClick={() => setSelectedNetwork('SOL')}
              className={`p-3 rounded-lg border transition-colors ${
                selectedNetwork === 'SOL'
                  ? 'border-[#FFD300] bg-yellow-900 bg-opacity-20'
                  : 'border-gray-700 bg-gray-800 hover:bg-gray-700'
              }`}
            >
              <div className="text-center">
                <div className="text-2xl mb-1">◎</div>
                <div className="text-sm font-medium">Solana</div>
                <div className="text-xs text-[#AAAAAA]">SOL, USDC</div>
              </div>
            </button>
          </div>
        </div>

        {/* Wallet Options */}
        <div className="space-y-3 mb-6">
          {filteredWallets.map((wallet) => (
            <button
              key={wallet.id}
              onClick={() => handleConnect(wallet.id)}
              disabled={connecting === wallet.id}
              className="w-full flex items-center justify-between p-4 bg-gray-800 rounded-lg hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-gray-700 rounded-full flex items-center justify-center text-xl">
                  {wallet.icon}
                </div>
                <div className="text-left">
                  <div className="font-semibold">{wallet.name}</div>
                  <div className="text-sm text-gray-400">{wallet.description}</div>
                </div>
              </div>
              <div className="text-right">
                {connecting === wallet.id ? (
                  <div className="animate-spin w-5 h-5 border-2 border-[#FFD300] border-t-transparent rounded-full"></div>
                ) : wallet.installed ? (
                  <div className="text-green-400 text-sm">Detected</div>
                ) : (
                  <div className="text-orange-400 text-sm">Install</div>
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Security Notice */}
        <div className="bg-gray-800 rounded-lg p-4 mb-4">
          <div className="flex items-start space-x-3">
            <Shield className="w-5 h-5 text-[#FFD300] mt-0.5 flex-shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-[#FFD300] mb-1">Security Features</h3>
              <ul className="text-xs text-[#AAAAAA] space-y-1">
                <li>• Non-custodial - You control your funds</li>
                <li>• Signature-based authentication</li>
                <li>• No personal information required</li>
                <li>• Smart contract verified transactions</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Important Notice */}
        <div className="bg-red-900 bg-opacity-20 border border-red-700 rounded-lg p-4">
          <div className="flex items-start space-x-3">
            <AlertTriangle className="w-5 h-5 text-red-400 mt-0.5 flex-shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-red-400 mb-1">Important Notice</h3>
              <ul className="text-xs text-red-300 space-y-1">
                <li>• Only connect wallets you control</li>
                <li>• Never share your private keys</li>
                <li>• Verify all transactions before signing</li>
                <li>• Use hardware wallets for large amounts</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Supported Tokens */}
        <div className="mt-4 pt-4 border-t border-gray-700">
          <div className="text-xs text-gray-400 text-center">
            <p><strong>Supported Tokens:</strong></p>
            <p>Ethereum: ETH, USDC, USDT</p>
            <p>Solana: SOL, USDC</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WalletModal;