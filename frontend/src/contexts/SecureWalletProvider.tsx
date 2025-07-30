import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { clusterApiUrl, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import axios from 'axios';

// Unified Security Interfaces
interface SecureWalletState {
  // Wallet Connection
  publicKey: PublicKey | null;
  houseKey: PublicKey | null;
  latestBlockHash: string | null;

  balance: number;
  connected: boolean;
  wallet: any;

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
    lastHeartbeat: null,
    houseKey: null,
    latestBlockHash: null,
    wallet: null,
  });

  const connection = useRef<Connection | null>(null);
  const houseKeyEndpoint = "http://127.0.0.1:8000/api/token";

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

  useEffect(() => {
    getHouseKey();
  }, [PublicKey]);

  useEffect(() => {
    const intervalId = setInterval(() => {
      if (walletState.publicKey) {
        getLatestBlockhash();
      }
    }, 5000); 
    
    return () => clearInterval(intervalId);
  }, [walletState.publicKey]); 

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

  const getLatestBlockhash = async () => {
    connection.current?.getLatestBlockhash()
      .then(resp => {
        console.log('Latest block hash:', resp.blockhash);
        setWalletState(prev => ({
          ...prev,
          latestBlockHash: resp.blockhash
        }));
        return resp.blockhash;
      })
      .catch(error => {
        console.error('Error fetching latest block hash:', error);
        return null;
      });
  }

  const getHouseKey = () => {
    axios.get(houseKeyEndpoint).then(resp => {
      console.log('House Key: ', resp.data);
      const houseKey = resp.data.house_key;
      if (houseKey) {
        return new PublicKey(houseKey);
      } else {
        throw new Error('House key not found in response');
      }
    })
  }

  const send = async (lamports: number) => {
    // create array of instructions
    if (!walletState.publicKey || !connection.current) {
      console.error('Wallet not connected or connection not initialized');
      return;
    }

    if (!walletState.houseKey) {
      console.error('House key is not available');
      return;
    }

    const instructions = [
      SystemProgram.transfer({
        fromPubkey: walletState.publicKey,
        toPubkey: walletState.houseKey,
        lamports: 1,
      }),
    ];

    if (!walletState.latestBlockHash) {
      console.error('Latest block hash not available');
      return;
    }
    // create v0 compatible message
    const messageV0 = new TransactionMessage({
      payerKey: walletState.publicKey,
      recentBlockhash: walletState.latestBlockHash,
      instructions,
    }).compileToV0Message();

    // make a versioned transaction
    const transactionV0 = new VersionedTransaction(messageV0);

    const provider =  window.phantom?.solana// see "Detecting the Provider"
    const { signature } = await provider.signAndSendTransaction(transactionV0);
    await connection.current.getSignatureStatus(signature);
    console.log('Sent ', lamports, ' lamports to house key:', walletState.houseKey?.toBase58());
  }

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

      // Create wallet adapter for Anchor
      const walletAdapter = {
        publicKey: response.publicKey,
        signTransaction: targetWallet.signTransaction?.bind(targetWallet),
        signAllTransactions: targetWallet.signAllTransactions?.bind(targetWallet),
        signMessage: targetWallet.signMessage?.bind(targetWallet),
        connected: true,
      };

      // Update state with connection
      setWalletState(prev => ({
        ...prev,
        publicKey: response.publicKey,
        balance,
        connected: true,
        connectionStatus: 'connected',
        lastHeartbeat: Date.now(),
        wallet: walletAdapter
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
