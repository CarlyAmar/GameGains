import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { clusterApiUrl } from '@solana/web3.js';


// Unified Security Interfaces
interface SecureWalletState {
  // Wallet Connection
  publicKey: PublicKey | null;

  balance: number;
  connected: boolean;

  connectionStatus: 'disconnected' | 'connecting' | 'connected' | 'error';
  lastHeartbeat: number | null;
}


interface SecureWalletContextType extends SecureWalletState {
  // Connection Methods
  connect: (wallet?: any) => Promise<boolean>;
}

const SecureWalletContext = createContext<SecureWalletContextType | null>(null);

export const SecureWalletProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [walletState, setWalletState] = useState<SecureWalletState>({
    publicKey: null,
    connected: false,
    balance: 0,
    connectionStatus: 'disconnected',
    lastHeartbeat: null
  });

  const connection = useRef<Connection | null>(null);

  // Initialize connection
  useEffect(() => {
    connection.current = new Connection(
      //clusterApiUrl('mainnet-beta'), //TODO change this to the main before deploying
      clusterApiUrl('devnet'),
      {
        commitment: 'confirmed',
        wsEndpoint: import.meta.env.VITE_SOLANA_WS_URL
      }
    );
  }, []);

  // Refresh balance periodically
  useEffect(() => {
    const intervalId = setInterval(async () => {
      const balance = await getBalance(connection.current, walletState.publicKey);
      setWalletState(prev => ({
        ...prev,
        balance,
        lastHeartbeat: Date.now(),
        connectionStatus: 'connected'
      }));
    }, 5000);

    return () => { clearInterval(intervalId); };

  }, [walletState.publicKey]);

  const getBalance = async(connection: Connection | null, publicKey: PublicKey | null) => {
    if (connection && publicKey) {
      try {
        const balanceResponse = await connection.getBalance(publicKey) / LAMPORTS_PER_SOL;
        return balanceResponse;
      }
      catch (error) {
        console.error('Error fetching balance:', error);
      }
    }
    return 0;
  }

  // Connect wallet with enhanced security
  const connect = useCallback(async (wallet?: any): Promise<boolean> => {
    if (walletState.connectionStatus === 'connecting') {
      return false;
    }
    try {
      setWalletState(prev => ({ 
        ...prev, 
        connecting: true, 
        connectionStatus: 'connecting' 
      }));

      // Use provided wallet or detect from window
      const targetWallet = wallet || (window as any).solana;
      
      if (!targetWallet) {
        throw new Error('No wallet detected');
      }

      const response = await targetWallet.connect({ onlyIfTrusted: false });
      if (!response.publicKey) {
        throw new Error('Failed to connect to wallet');
      }
      const balance = await getBalance(connection.current, response.publicKey);

      // Update state with connection
      setWalletState(prev => ({
        ...prev,
        publicKey: response.publicKey,
        balance,
        connected: true,
        connectionStatus: 'connected',
        lastHeartbeat: Date.now()
      }));

      console.log('✅ Wallet connected successfully');
      return true;

    } catch (error) {
      console.error('Wallet connection failed:', error);
      
      setWalletState(prev => ({
        ...prev,
        connecting: false,
        connectionStatus: 'error'
      }));

      return false;
    }
  }, [walletState.connectionStatus]);

  // Context value
  const contextValue: SecureWalletContextType = {
    ...walletState,
    connect
  };

  return (
    <SecureWalletContext.Provider value={contextValue}>
      {children}
    </SecureWalletContext.Provider>
  );
};

// Hook to use secure wallet context
export const useSecureWallet = (): SecureWalletContextType => {
  const context = useContext(SecureWalletContext);
  if (!context) {
    throw new Error('useSecureWallet must be used within SecureWalletProvider');
  }
  return context;
};


export default SecureWalletProvider;
