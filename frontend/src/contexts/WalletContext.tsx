import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface WalletContextType {
  isConnected: boolean;
  address: string | null;
  ensName: string | null;
  balance: number;
  network: 'ETH' | 'SOL';
  walletType: string | null;
  isConnecting: boolean;
  connect: (walletType?: string) => Promise<void>;
  disconnect: () => void;
  switchNetwork: (network: 'ETH' | 'SOL') => Promise<void>;
  signMessage: (message: string) => Promise<string>;
  getSessionToken: () => string | null;
}

const WalletContext = createContext<WalletContextType | undefined>(undefined);

export const useWallet = () => {
  const context = useContext(WalletContext);
  if (!context) {
    throw new Error('useWallet must be used within a WalletProvider');
  }
  return context;
};

interface WalletProviderProps {
  children: ReactNode;
}

export const WalletProvider: React.FC<WalletProviderProps> = ({ children }) => {
  const [isConnected, setIsConnected] = useState(false);
  const [address, setAddress] = useState<string | null>(null);
  const [ensName, setEnsName] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [network, setNetwork] = useState<'ETH' | 'SOL'>('ETH');
  const [walletType, setWalletType] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [sessionToken, setSessionToken] = useState<string | null>(null);

  // Check for existing connection on mount
  useEffect(() => {
    checkExistingConnection();
  }, []);

  const checkExistingConnection = async () => {
    try {
      // Check for Ethereum connection
      if ((window as any).ethereum) {
        const accounts = await (window as any).ethereum.request({
          method: 'eth_accounts',
        });
        if (accounts.length > 0) {
          setIsConnected(true);
          setAddress(accounts[0]);
          setNetwork('ETH');
          setWalletType('metamask');
          await updateBalance(accounts[0], 'ETH');
        }
      }
      
      // Check for Solana connection
      if ((window as any).solana?.isConnected) {
        const publicKey = (window as any).solana.publicKey;
        if (publicKey) {
          setIsConnected(true);
          setAddress(publicKey.toString());
          setNetwork('SOL');
          setWalletType('phantom');
          await updateBalance(publicKey.toString(), 'SOL');
        }
      }
    } catch (error) {
      console.error('Error checking existing connection:', error);
    }
  };

  const updateBalance = async (walletAddress: string, networkType: 'ETH' | 'SOL') => {
    try {
      if (networkType === 'ETH' && (window as any).ethereum) {
        const balance = await (window as any).ethereum.request({
          method: 'eth_getBalance',
          params: [walletAddress, 'latest'],
        });
        const ethBalance = parseInt(balance, 16) / Math.pow(10, 18);
        setBalance(ethBalance);
      } else if (networkType === 'SOL' && (window as any).solana) {
        // For Solana, we'd need to use @solana/web3.js to get balance
        // For now, set a placeholder
        setBalance(0);
      }
    } catch (error) {
      console.error('Error fetching balance:', error);
      setBalance(0);
    }
  };

  const generateSessionToken = async (walletAddress: string, signature: string): Promise<string> => {
    const timestamp = Date.now();
    const token = btoa(`${walletAddress}:${signature}:${timestamp}`);
    return token;
  };

  const signMessage = async (message: string): Promise<string> => {
    if (!isConnected || !address) {
      throw new Error('Wallet not connected');
    }

    try {
      if (network === 'ETH' && (window as any).ethereum) {
        const signature = await (window as any).ethereum.request({
          method: 'personal_sign',
          params: [message, address],
        });
        return signature;
      } else if (network === 'SOL' && (window as any).solana) {
        const encodedMessage = new TextEncoder().encode(message);
        const signedMessage = await (window as any).solana.signMessage(encodedMessage, 'utf8');
        return btoa(String.fromCharCode(...signedMessage.signature));
      }
      throw new Error('Wallet not available');
    } catch (error) {
      console.error('Message signing failed:', error);
      throw error;
    }
  };

  const connect = async (selectedWalletType?: string) => {
    setIsConnecting(true);
    try {
      let walletAddress = '';
      let detectedNetwork: 'ETH' | 'SOL' = network;
      let actualWalletType = selectedWalletType || 'metamask';

      if (selectedWalletType?.includes('phantom') || selectedWalletType?.includes('solflare') || selectedWalletType?.includes('backpack')) {
        detectedNetwork = 'SOL';
        
        // Solana wallet connection
        if (selectedWalletType === 'phantom' && (window as any).solana?.isPhantom) {
          const response = await (window as any).solana.connect();
          walletAddress = response.publicKey.toString();
        } else if (selectedWalletType === 'solflare' && (window as any).solflare) {
          const response = await (window as any).solflare.connect();
          walletAddress = response.publicKey.toString();
        } else if (selectedWalletType === 'backpack' && (window as any).backpack) {
          const response = await (window as any).backpack.connect();
          walletAddress = response.publicKey.toString();
        } else {
          throw new Error('Selected Solana wallet not found');
        }
      } else {
        detectedNetwork = 'ETH';
        
        // Ethereum wallet connection
        if (selectedWalletType === 'metamask' && (window as any).ethereum?.isMetaMask) {
          const accounts = await (window as any).ethereum.request({
            method: 'eth_requestAccounts',
          });
          walletAddress = accounts[0];
        } else if (selectedWalletType === 'coinbase' && (window as any).ethereum?.isCoinbaseWallet) {
          const accounts = await (window as any).ethereum.request({
            method: 'eth_requestAccounts',
          });
          walletAddress = accounts[0];
        } else if (selectedWalletType === 'walletconnect') {
          // WalletConnect would require additional setup
          throw new Error('WalletConnect integration requires additional setup');
        } else if ((window as any).ethereum) {
          // Fallback to any available Ethereum wallet
          const accounts = await (window as any).ethereum.request({
            method: 'eth_requestAccounts',
          });
          walletAddress = accounts[0];
        } else {
          throw new Error('No Ethereum wallet found');
        }
        
        // Try to get ENS name for Ethereum addresses
        try {
          // This would require ethers.js or similar library for proper ENS resolution
          // For now, just check for known test addresses
          if (walletAddress.toLowerCase().includes('742d35cc')) {
            setEnsName('cryptoking.eth');
          }
        } catch (error) {
          console.log('ENS resolution failed:', error);
        }
      }

      // Generate authentication message
      const authMessage = `Sign this message to authenticate with GameGains.\n\nWallet: ${walletAddress}\nTimestamp: ${Date.now()}\nNetwork: ${detectedNetwork}`;
      
      // Sign the authentication message
      const signature = await signMessage(authMessage);
      
      // Generate session token
      const token = await generateSessionToken(walletAddress, signature);

      // Update state
      setIsConnected(true);
      setAddress(walletAddress);
      setNetwork(detectedNetwork);
      setWalletType(actualWalletType);
      setSessionToken(token);
      
      // Update balance
      await updateBalance(walletAddress, detectedNetwork);

      // Save to localStorage for persistence
      localStorage.setItem('wallet_connection', JSON.stringify({
        address: walletAddress,
        network: detectedNetwork,
        walletType: actualWalletType,
        sessionToken: token
      }));

    } catch (error) {
      console.error('Wallet connection failed:', error);
      throw error;
    } finally {
      setIsConnecting(false);
    }
  };

  const disconnect = () => {
    setIsConnected(false);
    setAddress(null);
    setEnsName(null);
    setBalance(0);
    setWalletType(null);
    setSessionToken(null);
    localStorage.removeItem('wallet_connection');
    
    // Disconnect from wallet if possible
    if (network === 'SOL' && (window as any).solana?.disconnect) {
      (window as any).solana.disconnect();
    }
  };

  const switchNetwork = async (newNetwork: 'ETH' | 'SOL') => {
    if (!isConnected) {
      throw new Error('Wallet not connected');
    }

    try {
      if (newNetwork === 'ETH' && network === 'SOL') {
        // Switch from Solana to Ethereum
        await connect('metamask');
      } else if (newNetwork === 'SOL' && network === 'ETH') {
        // Switch from Ethereum to Solana
        await connect('phantom');
      }
      
      setNetwork(newNetwork);
    } catch (error) {
      console.error('Network switch failed:', error);
      throw error;
    }
  };

  const getSessionToken = () => {
    return sessionToken;
  };

  // Listen for account changes
  useEffect(() => {
    if ((window as any).ethereum) {
      (window as any).ethereum.on('accountsChanged', (accounts: string[]) => {
        if (accounts.length === 0) {
          disconnect();
        } else if (accounts[0] !== address) {
          setAddress(accounts[0]);
          updateBalance(accounts[0], 'ETH');
        }
      });

      (window as any).ethereum.on('chainChanged', () => {
        // Handle chain changes if needed
        window.location.reload();
      });
    }

    return () => {
      if ((window as any).ethereum?.removeAllListeners) {
        (window as any).ethereum.removeAllListeners();
      }
    };
  }, [address]);

  return (
    <WalletContext.Provider value={{
      isConnected,
      address,
      ensName,
      balance,
      network,
      walletType,
      isConnecting,
      connect,
      disconnect,
      switchNetwork,
      signMessage,
      getSessionToken
    }}>
      {children}
    </WalletContext.Provider>
  );
};

export default WalletProvider;