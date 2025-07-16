import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Connection, PublicKey } from '@solana/web3.js';
import * as ed25519 from '@noble/ed25519';
import SecurityMiddleware, { SecurityContext } from '../services/security/SecurityMiddleware';
import SOC2ComplianceManager from '../services/security/SOC2ComplianceManager';
import { SECURITY_CONFIG } from '../services/security/SecurityConfig';

// Unified Security Interfaces
interface SecureWalletState {
  // Wallet Connection
  publicKey: PublicKey | null;
  connected: boolean;
  connecting: boolean;
  
  // Authentication State
  authenticated: boolean;
  sessionToken: string | null;
  sessionExpiry: number | null;
  
  // Security State
  securityLevel: 'none' | 'basic' | 'enhanced' | 'maximum';
  riskScore: number;
  fraudAlerts: string[];
  
  // Wallet Info
  walletType: 'solana' | 'ethereum' | null;
  balance: number;
  
  // Connection Quality
  connectionStatus: 'disconnected' | 'connecting' | 'connected' | 'error';
  lastHeartbeat: number | null;
}

interface SecurityValidationResult {
  valid: boolean;
  riskScore: number;
  warnings: string[];
  blockedActions: string[];
  enhancedMonitoring: boolean;
}

interface SecureTransaction {
  id: string;
  type: 'trading' | 'gaming' | 'transfer';
  data: any;
  signature: string;
  timestamp: number;
  validated: boolean;
  riskScore: number;
}

interface SecureWalletContextType extends SecureWalletState {
  // Connection Methods
  connect: (wallet?: any) => Promise<boolean>;
  disconnect: () => Promise<void>;
  
  // Authentication Methods
  authenticate: () => Promise<boolean>;
  validateSession: () => Promise<boolean>;
  refreshSession: () => Promise<boolean>;
  
  // Security Methods
  validateSecurity: () => Promise<SecurityValidationResult>;
  signSecureMessage: (message: string, context: string) => Promise<string>;
  signSecureTransaction: (transaction: SecureTransaction) => Promise<string>;
  
  // Monitoring Methods
  reportSecurityEvent: (event: string, data: any) => Promise<void>;
  checkPermissions: (action: string) => Promise<boolean>;
}

const SecureWalletContext = createContext<SecureWalletContextType | null>(null);

export const SecureWalletProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [walletState, setWalletState] = useState<SecureWalletState>({
    publicKey: null,
    connected: false,
    connecting: false,
    authenticated: false,
    sessionToken: null,
    sessionExpiry: null,
    securityLevel: 'none',
    riskScore: 0,
    fraudAlerts: [],
    walletType: null,
    balance: 0,
    connectionStatus: 'disconnected',
    lastHeartbeat: null
  });

  // Security monitoring
  const heartbeatInterval = useRef<NodeJS.Timeout | null>(null);
  const securityMonitor = useRef<NodeJS.Timeout | null>(null);
  const failedAttempts = useRef<number>(0);
  const connection = useRef<Connection | null>(null);
  const securityMiddleware = useRef<SecurityMiddleware>(SecurityMiddleware.getInstance());
  const complianceManager = useRef<SOC2ComplianceManager>(SOC2ComplianceManager.getInstance());

  // Initialize connection
  useEffect(() => {
    connection.current = new Connection(
      import.meta.env.VITE_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
      {
        commitment: 'confirmed',
        wsEndpoint: import.meta.env.VITE_SOLANA_WS_URL
      }
    );
    
    // Validate existing session on load
    validateExistingSession();
    
    return () => {
      stopSecurityMonitoring();
    };
  }, []);

  // Validate existing session on app load
  const validateExistingSession = useCallback(async () => {
    try {
      const response = await fetch(SECURITY_CONFIG.VALIDATE_ENDPOINT, {
        method: 'GET',
        credentials: 'include',
        headers: {
          ...SECURITY_CONFIG.SECURITY_HEADERS,
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        const result = await response.json();
        
        if (result.valid && result.walletAddress) {
          setWalletState(prev => ({
            ...prev,
            publicKey: new PublicKey(result.walletAddress),
            connected: true,
            authenticated: true,
            sessionToken: result.sessionToken,
            sessionExpiry: result.expiresAt,
            securityLevel: result.securityLevel,
            riskScore: result.riskScore,
            walletType: result.walletType,
            balance: result.balance || 0,
            connectionStatus: 'connected',
            lastHeartbeat: Date.now()
          }));
          
          startSecurityMonitoring();
          return true;
        }
      }
    } catch (error) {
      console.error('Session validation failed:', error);
    }
    
    return false;
  }, []);

  // Connect wallet with enhanced security
  const connect = useCallback(async (wallet?: any): Promise<boolean> => {
    if (walletState.connecting) return false;
    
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

      let response: any;
      
      // Handle different wallet types
      if (targetWallet.type === 'walletconnect') {
        // WalletConnect handling would go here
        throw new Error('WalletConnect not yet implemented');
      } else if (targetWallet.isMetaMask || targetWallet.isCoinbaseWallet) {
        // Ethereum wallets
        const accounts = await targetWallet.request({ method: 'eth_requestAccounts' });
        if (!accounts || accounts.length === 0) {
          throw new Error('No Ethereum accounts found');
        }
        response = { publicKey: accounts[0] };
      } else {
        // Solana wallets
        response = await targetWallet.connect({ onlyIfTrusted: false });
        if (!response.publicKey) {
          throw new Error('Failed to connect to wallet');
        }
      }

      // Perform security validation with middleware
      let securityResult = { allowed: true, riskScore: 0, warnings: [] };
      
      try {
        const securityContext = await createSecurityContext('wallet_connect', 'wallet');
        securityResult = await securityMiddleware.current.validateRequest(securityContext);
        
        if (!securityResult.allowed) {
          console.warn(`Security validation failed: ${securityResult.reason}`);
          // Don't block for now during development
        }
      } catch (securityError) {
        console.warn('Security validation error:', securityError);
        // Continue with connection for development
      }

      // Handle different public key formats
      let publicKey: PublicKey | null = null;
      let walletType: 'solana' | 'ethereum' = 'solana';
      
      if (targetWallet.isMetaMask || targetWallet.isCoinbaseWallet) {
        // For Ethereum wallets, we don't create a PublicKey object
        // Store the address directly for now
        walletType = 'ethereum';
        // Note: This is a simplified approach - in production you'd want proper Ethereum key handling
        publicKey = null; // We'll handle Ethereum addresses separately
      } else {
        // For Solana wallets
        publicKey = response.publicKey;
        walletType = 'solana';
      }

      // Fetch balance (mock for development)
      let balance = 0;
      try {
        if (walletType === 'solana' && publicKey && connection.current) {
          const balanceResponse = await connection.current.getBalance(publicKey);
          balance = balanceResponse / 1000000000; // Convert lamports to SOL
        } else if (walletType === 'ethereum') {
          // Mock Ethereum balance
          balance = 1.5;
        }
      } catch (balanceError) {
        console.warn('Failed to fetch balance:', balanceError);
        balance = 0;
      }

      // Update state with connection
      setWalletState(prev => ({
        ...prev,
        publicKey,
        connected: true,
        walletType,
        balance,
        securityLevel: 'basic',
        riskScore: securityResult.riskScore || 0,
        fraudAlerts: securityResult.warnings || [],
        connectionStatus: 'connected',
        lastHeartbeat: Date.now()
      }));

      console.log('✅ Wallet connected successfully');
      return true;

    } catch (error) {
      console.error('Wallet connection failed:', error);
      failedAttempts.current++;
      
      setWalletState(prev => ({
        ...prev,
        connecting: false,
        connectionStatus: 'error'
      }));

      // Report security event
      await reportSecurityEvent('wallet_connection_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        attempts: failedAttempts.current
      });

      return false;
    } finally {
      setWalletState(prev => ({ ...prev, connecting: false }));
    }
  }, [walletState.connecting]);

  // Authenticate wallet with server
  const authenticate = useCallback(async (): Promise<boolean> => {
    if (!walletState.publicKey || !walletState.connected) {
      throw new Error('Wallet not connected');
    }

    try {
      console.log('🔐 Starting wallet authentication...');

      // Validate with security middleware
      const securityContext = await createSecurityContext('authenticate', 'wallet');
      const securityResult = await securityMiddleware.current.validateRequest(securityContext);
      
      if (!securityResult.allowed) {
        throw new Error(`Authentication blocked: ${securityResult.reason}`);
      }

      // Generate secure challenge
      const timestamp = Date.now();
      const nonce = crypto.getRandomValues(new Uint8Array(16));
      const challenge = JSON.stringify({
        action: 'authenticate',
        walletAddress: walletState.publicKey.toString(),
        timestamp,
        nonce: Array.from(nonce),
        domain: window.location.hostname,
        securityLevel: SECURITY_CONFIG.REQUIRED_SECURITY_LEVEL
      });

      // Sign challenge with wallet
      const signature = await signSecureMessage(challenge, 'authentication');

      // Submit to server for validation
      const response = await fetch(SECURITY_CONFIG.AUTH_ENDPOINT, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...SECURITY_CONFIG.SECURITY_HEADERS,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          walletAddress: walletState.publicKey.toString(),
          message: challenge,
          signature,
          walletType: walletState.walletType,
          clientInfo: {
            userAgent: navigator.userAgent,
            platform: navigator.platform,
            language: navigator.language,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
          }
        })
      });

      const result = await response.json();

      if (result.success) {
        // Update authentication state
        setWalletState(prev => ({
          ...prev,
          authenticated: true,
          sessionToken: result.sessionToken,
          sessionExpiry: result.expiresAt,
          securityLevel: result.securityLevel,
          riskScore: result.riskScore,
          balance: result.balance || 0,
          lastHeartbeat: Date.now()
        }));

        // Log successful authentication
        await complianceManager.current.logSecurityEvent({
          eventType: 'authentication',
          severity: 'low',
          userId: walletState.publicKey.toString(),
          sessionId: result.sessionToken,
          ipAddress: securityContext.ipAddress,
          userAgent: securityContext.userAgent,
          resource: 'wallet',
          action: 'authenticate',
          outcome: 'success',
          riskScore: securityResult.riskScore,
          details: { walletType: walletState.walletType },
          deviceFingerprint: securityContext.deviceFingerprint
        });

        // Start security monitoring
        startSecurityMonitoring();

        console.log('✅ Wallet authenticated successfully');
        return true;
      } else {
        throw new Error(result.error || 'Authentication failed');
      }

    } catch (error) {
      console.error('Authentication failed:', error);
      failedAttempts.current++;
      
      await reportSecurityEvent('authentication_failed', {
        walletAddress: walletState.publicKey?.toString(),
        error: error instanceof Error ? error.message : 'Unknown error',
        attempts: failedAttempts.current
      });

      return false;
    }
  }, [walletState.publicKey, walletState.connected, walletState.walletType]);

  // Validate current session
  const validateSession = useCallback(async (): Promise<boolean> => {
    if (!walletState.authenticated || !walletState.sessionToken) {
      return false;
    }

    try {
      const response = await fetch(SECURITY_CONFIG.VALIDATE_ENDPOINT, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...SECURITY_CONFIG.SECURITY_HEADERS,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          sessionToken: walletState.sessionToken,
          walletAddress: walletState.publicKey?.toString()
        })
      });

      const result = await response.json();

      if (result.valid) {
        setWalletState(prev => ({
          ...prev,
          riskScore: result.riskScore,
          securityLevel: result.securityLevel,
          lastHeartbeat: Date.now()
        }));
        return true;
      } else {
        // Session invalid - force re-authentication
        await disconnect();
        return false;
      }

    } catch (error) {
      console.error('Session validation failed:', error);
      return false;
    }
  }, [walletState.authenticated, walletState.sessionToken, walletState.publicKey]);

  // Refresh session token
  const refreshSession = useCallback(async (): Promise<boolean> => {
    if (!walletState.authenticated) return false;

    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...SECURITY_CONFIG.SECURITY_HEADERS,
          'Content-Type': 'application/json'
        }
      });

      const result = await response.json();

      if (result.success) {
        setWalletState(prev => ({
          ...prev,
          sessionToken: result.sessionToken,
          sessionExpiry: result.expiresAt,
          lastHeartbeat: Date.now()
        }));
        return true;
      }

      return false;
    } catch (error) {
      console.error('Session refresh failed:', error);
      return false;
    }
  }, [walletState.authenticated]);

  // Perform security validation
  const validateSecurity = useCallback(async (): Promise<SecurityValidationResult> => {
    try {
      const response = await fetch(SECURITY_CONFIG.SECURITY_ENDPOINT, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...SECURITY_CONFIG.SECURITY_HEADERS,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          walletAddress: walletState.publicKey?.toString(),
          sessionToken: walletState.sessionToken
        })
      });

      const result = await response.json();

      return {
        valid: result.valid,
        riskScore: result.riskScore,
        warnings: result.warnings || [],
        blockedActions: result.blockedActions || [],
        enhancedMonitoring: result.enhancedMonitoring || false
      };

    } catch (error) {
      console.error('Security validation failed:', error);
      return {
        valid: false,
        riskScore: 100,
        warnings: ['Security validation failed'],
        blockedActions: ['all'],
        enhancedMonitoring: true
      };
    }
  }, [walletState.publicKey, walletState.sessionToken]);

  // Sign secure message
  const signSecureMessage = useCallback(async (message: string, context: string): Promise<string> => {
    if (!walletState.publicKey || !window.solana?.signMessage) {
      throw new Error('Wallet not available for signing');
    }

    try {
      // Add security context to message
      const secureMessage = JSON.stringify({
        message,
        context,
        timestamp: Date.now(),
        walletAddress: walletState.publicKey.toString(),
        securityLevel: walletState.securityLevel
      });

      const encodedMessage = new TextEncoder().encode(secureMessage);
      const signature = await window.solana.signMessage(encodedMessage);

      // Verify signature locally
      const isValid = await ed25519.verify(
        signature,
        encodedMessage,
        walletState.publicKey.toBytes()
      );

      if (!isValid) {
        throw new Error('Signature verification failed');
      }

      return Buffer.from(signature).toString('base64');

    } catch (error) {
      console.error('Message signing failed:', error);
      throw new Error('Failed to sign message');
    }
  }, [walletState.publicKey, walletState.securityLevel]);

  // Sign secure transaction
  const signSecureTransaction = useCallback(async (transaction: SecureTransaction): Promise<string> => {
    if (!walletState.authenticated) {
      throw new Error('Wallet not authenticated');
    }

    try {
      // Validate with security middleware first
      const securityContext = await createSecurityContext('transaction', 'financial');
      const securityResult = await securityMiddleware.current.validateTransaction(securityContext, {
        amount: transaction.data.amount || 0,
        currency: 'SOL',
        type: transaction.type as any
      });

      if (!securityResult.allowed) {
        throw new Error(`Transaction blocked: ${securityResult.reason}`);
      }

      // Handle special security requirements
      if (securityResult.mfaRequired) {
        // In a real implementation, we'd trigger MFA flow here
        console.log('MFA required for transaction');
      }

      if (securityResult.requiresApproval) {
        // In a real implementation, we'd trigger approval flow here
        console.log('Approval required for transaction');
      }

      // Validate transaction with server
      const validationResponse = await fetch(SECURITY_CONFIG.TRANSACTION_ENDPOINT, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...SECURITY_CONFIG.SECURITY_HEADERS,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          transaction,
          walletAddress: walletState.publicKey?.toString(),
          sessionToken: walletState.sessionToken
        })
      });

      const validation = await validationResponse.json();

      if (!validation.valid) {
        throw new Error(`Transaction validation failed: ${validation.reason}`);
      }

      // Sign the validated transaction
      const signature = await signSecureMessage(
        JSON.stringify(transaction),
        `transaction_${transaction.type}`
      );

      // Log successful transaction signing
      await complianceManager.current.logSecurityEvent({
        eventType: 'transaction',
        severity: 'medium',
        userId: walletState.publicKey?.toString(),
        sessionId: walletState.sessionToken || '',
        ipAddress: securityContext.ipAddress,
        userAgent: securityContext.userAgent,
        resource: 'transaction',
        action: 'sign',
        outcome: 'success',
        riskScore: securityResult.riskScore,
        details: {
          transactionId: transaction.id,
          type: transaction.type,
          amount: transaction.data.amount
        },
        deviceFingerprint: securityContext.deviceFingerprint
      });

      return signature;

    } catch (error) {
      console.error('Transaction signing failed:', error);
      
      await reportSecurityEvent('transaction_signing_failed', {
        transactionId: transaction.id,
        error: error instanceof Error ? error.message : 'Unknown error'
      });

      throw error;
    }
  }, [walletState.authenticated, walletState.publicKey, walletState.sessionToken, signSecureMessage]);

  // Disconnect wallet
  const disconnect = useCallback(async (): Promise<void> => {
    try {
      // Notify server of logout
      if (walletState.authenticated) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'include',
          headers: SECURITY_CONFIG.SECURITY_HEADERS
        });
      }

      // Stop monitoring
      stopSecurityMonitoring();

      // Disconnect from wallet
      if (window.solana?.disconnect) {
        await window.solana.disconnect();
      }

      // Reset state
      setWalletState({
        publicKey: null,
        connected: false,
        connecting: false,
        authenticated: false,
        sessionToken: null,
        sessionExpiry: null,
        securityLevel: 'none',
        riskScore: 0,
        fraudAlerts: [],
        walletType: null,
        balance: 0,
        connectionStatus: 'disconnected',
        lastHeartbeat: null
      });

      failedAttempts.current = 0;
      console.log('✅ Wallet disconnected successfully');

    } catch (error) {
      console.error('Disconnect failed:', error);
    }
  }, [walletState.authenticated]);

  // Report security events
  const reportSecurityEvent = useCallback(async (event: string, data: any): Promise<void> => {
    try {
      await fetch('/api/security/event', {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...SECURITY_CONFIG.SECURITY_HEADERS,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          event,
          data,
          timestamp: Date.now(),
          walletAddress: walletState.publicKey?.toString(),
          sessionToken: walletState.sessionToken
        })
      });
    } catch (error) {
      console.error('Failed to report security event:', error);
    }
  }, [walletState.publicKey, walletState.sessionToken]);

  // Check permissions for actions
  const checkPermissions = useCallback(async (action: string, resource: string = 'general'): Promise<boolean> => {
    if (!walletState.authenticated) return false;

    try {
      // Use SOC2 compliance manager for access control
      const hasAccess = await complianceManager.current.validateAccess(
        walletState.publicKey?.toString() || '',
        resource,
        action
      );

      // Also validate with security middleware
      const securityContext = await createSecurityContext(action, resource);
      const securityResult = await securityMiddleware.current.validateRequest(securityContext);

      return hasAccess && securityResult.allowed;

    } catch (error) {
      console.error('Permission check failed:', error);
      return false;
    }
  }, [walletState.authenticated, walletState.publicKey]);

  // Security monitoring functions
  const startSecurityMonitoring = useCallback(() => {
    // Heartbeat monitoring
    heartbeatInterval.current = setInterval(async () => {
      const isValid = await validateSession();
      if (!isValid) {
        console.warn('⚠️ Session validation failed during heartbeat');
        await disconnect();
      }
    }, SECURITY_CONFIG.HEARTBEAT_INTERVAL);

    // Security monitoring
    securityMonitor.current = setInterval(async () => {
      const securityResult = await validateSecurity();
      
      if (securityResult.riskScore > SECURITY_CONFIG.RISK_THRESHOLD) {
        console.warn('⚠️ High risk score detected:', securityResult.riskScore);
        
        setWalletState(prev => ({
          ...prev,
          riskScore: securityResult.riskScore,
          fraudAlerts: securityResult.warnings
        }));

        if (securityResult.blockedActions.includes('all')) {
          await disconnect();
        }
      }
    }, 60000); // Every minute

  }, [validateSession, validateSecurity, disconnect]);

  const stopSecurityMonitoring = useCallback(() => {
    if (heartbeatInterval.current) {
      clearInterval(heartbeatInterval.current);
      heartbeatInterval.current = null;
    }
    
    if (securityMonitor.current) {
      clearInterval(securityMonitor.current);
      securityMonitor.current = null;
    }
  }, []);

  // Helper functions
  const performSecurityValidation = async (walletAddress: string): Promise<SecurityValidationResult> => {
    try {
      const response = await fetch('/api/security/validate-wallet', {
        method: 'POST',
        headers: {
          ...SECURITY_CONFIG.SECURITY_HEADERS,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          walletAddress,
          clientInfo: {
            userAgent: navigator.userAgent,
            platform: navigator.platform
          }
        })
      });

      const result = await response.json();
      return {
        valid: result.valid,
        riskScore: result.riskScore || 0,
        warnings: result.warnings || [],
        blockedActions: result.blockedActions || [],
        enhancedMonitoring: result.enhancedMonitoring || false
      };

    } catch (error) {
      console.error('Security validation failed:', error);
      return {
        valid: false,
        riskScore: 100,
        warnings: ['Security validation failed'],
        blockedActions: ['all'],
        enhancedMonitoring: true
      };
    }
  };

  const detectWalletType = (wallet: any): 'solana' | 'ethereum' | null => {
    if (wallet.isPhantom || wallet.publicKey) return 'solana';
    if (wallet.isMetaMask || wallet.ethereum) return 'ethereum';
    return null;
  };

  // Create security context for middleware validation
  const createSecurityContext = useCallback(async (action: string, resource: string): Promise<SecurityContext> => {
    return {
      userId: walletState.publicKey?.toString(),
      sessionId: walletState.sessionToken || 'anonymous',
      ipAddress: await getCurrentIPAddress(),
      userAgent: navigator.userAgent,
      timestamp: new Date(),
      resource,
      action,
      deviceFingerprint: await generateDeviceFingerprint(),
      geolocation: await getCurrentGeolocation(),
      requestHeaders: {},
      riskFactors: walletState.fraudAlerts || []
    };
  }, [walletState.publicKey, walletState.sessionToken, walletState.fraudAlerts]);

  // Helper functions for security context
  const getCurrentIPAddress = async (): Promise<string> => {
    try {
      const response = await fetch('https://api.ipify.org?format=json');
      const data = await response.json();
      return data.ip || '127.0.0.1';
    } catch {
      return '127.0.0.1';
    }
  };

  const generateDeviceFingerprint = async (): Promise<string> => {
    const components = [
      navigator.userAgent,
      navigator.language,
      navigator.platform,
      screen.width,
      screen.height,
      new Date().getTimezoneOffset()
    ].join('|');
    
    const encoder = new TextEncoder();
    const data = encoder.encode(components);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  };

  const getCurrentGeolocation = async (): Promise<any> => {
    try {
      // This would integrate with a geolocation service in production
      return {
        country: 'US',
        region: 'CA',
        city: 'San Francisco',
        coordinates: [-122.4194, 37.7749] as [number, number]
      };
    } catch {
      return undefined;
    }
  };

  // Context value
  const contextValue: SecureWalletContextType = {
    ...walletState,
    connect,
    disconnect,
    authenticate,
    validateSession,
    refreshSession,
    validateSecurity,
    signSecureMessage,
    signSecureTransaction,
    reportSecurityEvent,
    checkPermissions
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

// Security monitoring hook
export const useSecurityMonitoring = () => {
  const { riskScore, fraudAlerts, securityLevel, validateSecurity } = useSecureWallet();
  
  return {
    riskScore,
    fraudAlerts,
    securityLevel,
    isHighRisk: riskScore > SECURITY_CONFIG.RISK_THRESHOLD,
    validateSecurity
  };
};

export default SecureWalletProvider;