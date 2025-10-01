import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import axios from 'axios';

/**
 * Interfaces
 */
interface WalletState {
    publicKey: PublicKey | null;
    balance: number;
    connected: boolean;
    provider: 'phantom' | 'solflare' | null;
    walletAdapter: any;
}

interface User {
    id: number;
    username: string;
    email: string;
    date_joined: string;
    last_login: string | null;
    wallet_address?: string | null;  // User's personal wallet
    gaming_wallet?: string | null;   // System-controlled gaming wallet
    gaming_balance?: number;         // Gaming wallet balance in SOL
}

interface UnifiedAuthState {
    // User Authentication
    isLoggedIn: boolean;
    user: User | null;
    token: string | null;
    
    // Wallet Authentication  
    wallet: WalletState | null;
    
    // System State
    houseKey: PublicKey | null;
    latestBlockhash: string | null;
    
    // Combined Status
    isFullyAuthenticated: boolean; // Both user + wallet connected & linked
    authMethod: 'none' | 'user-only' | 'wallet-only' | 'unified';
    
    // Loading States
    isLoading: boolean;
    isAuthenticating: boolean;
    isLinking: boolean;
    
    // Error States
    lastError: string | null;
    walletError: string | null;
    
    // Gaming Wallet States
    isLoadingGamingWallet: boolean;
    gamingWalletError: string | null;
}

interface LoginCredentials {
    username: string;
    password: string;
}

interface RegisterCredentials {
    username: string;
    email: string;
    password: string;
}

interface UnifiedAuthProvider extends UnifiedAuthState {
    // Wallet methods
    connectWallet: () => Promise<boolean>;
    disconnectWallet: () => Promise<void>;
    
    // User auth methods
    registerUser: (credentials: RegisterCredentials) => Promise<boolean>;
    login: (credentials: LoginCredentials) => Promise<boolean>;
    logout: () => Promise<void>;
    
    // Wallet auth methods
    authenticateWithWallet: (walletAddress?: string) => Promise<boolean>;
    linkWallet: (walletAddress?: string) => Promise<boolean>;
    unlinkWallet: () => Promise<boolean>;
    
    // Utility methods
    refreshProfile: () => Promise<void>;
    reset: () => void;
    checkFullAuth: () => boolean;
    getAuthMethod: () => 'none' | 'user-only' | 'wallet-only' | 'unified';
    autoLink: () => Promise<boolean>;
    
    // Gaming wallet methods
    getGamingWalletBalance: () => Promise<number | null>;
    getGamingWalletBalanceFromNetwork: () => Promise<number | null>;
    verifyTransferToGamingWallet: (signature: string, amount: number) => Promise<boolean>;
    cashOutFromGamingWallet: (amount: number, destinationWallet?: string) => Promise<boolean>;
    refreshGamingWalletInfo: () => Promise<void>;

    // Personal wallet methods
    refreshPersonalWallet: () => Promise<void>;
    
    // Error handling
    clearError: () => void;
    clearWalletError: () => void;
    clearGamingWalletError: () => void;
}

/**
 * Create Context
 */
const UnifiedAuthContext = createContext<UnifiedAuthProvider | undefined>(undefined);

/**
 * Configuration and Constants
 */
const API_BASE_URL = 'http://127.0.0.1:8000/api';

interface UnifiedAuthConfig {
    autoLinkOnLogin: boolean;
    autoLinkOnConnect: boolean;
    allowWalletOnlyAuth: boolean;
    requireEmailVerification: boolean;
    walletProviders: ('phantom' | 'solflare')[];
}

const DEFAULT_CONFIG: UnifiedAuthConfig = {
    autoLinkOnLogin: true,
    autoLinkOnConnect: true,
    allowWalletOnlyAuth: true,
    requireEmailVerification: false,
    walletProviders: ['phantom'],
};

/**
 * Helper Functions
 */
const getHouseKey = async (): Promise<PublicKey | null> => {
    try {
        const response = await axios.get(`${API_BASE_URL}/token`);
        if (response.status === 200) {
            return new PublicKey(response.data.house_key);
        }
        return null;
    } catch (error) {
        console.error("Error fetching house key:", error);
        return null;
    }
};

const getLatestBlockhash = async (connection: Connection): Promise<string | null> => {
    try {
        const resp = await connection.getLatestBlockhash();
        if (!resp || !resp.blockhash) {
            throw new Error('Failed to fetch latest block hash');
        }
        return resp.blockhash;
    } catch (error) {
        console.error('Error fetching latest block hash:', error);
        return null;
    }
};

const getBalance = async (connection: Connection, publicKey: PublicKey): Promise<number> => {
    try {
        const balanceResponse = await connection.getBalance(publicKey) / LAMPORTS_PER_SOL;
        return balanceResponse;
    } catch (error) {
        console.error('Error fetching balance:', error);
        return 0;
    }
};

/**
 * Main Provider Component
 */
export const UnifiedAuthProvider: React.FC<{ 
    children: React.ReactNode;
    config?: Partial<UnifiedAuthConfig>;
}> = ({ children, config = {} }) => {
    
    const authConfig = { ...DEFAULT_CONFIG, ...config };
    const connection = useRef<Connection | null>(null);
    
    const [authState, setAuthState] = useState<UnifiedAuthState>({
        // User auth
        isLoggedIn: false,
        user: null,
        token: null,
        
        // Wallet state
        wallet: null,
        houseKey: null,
        latestBlockhash: null,
        
        // Combined status
        isFullyAuthenticated: false,
        authMethod: 'none',
        
        // Loading states
        isLoading: true,
        isAuthenticating: false,
        isLinking: false,
        
        // Error states
        lastError: null,
        walletError: null,
        
        // Gaming wallet states
        isLoadingGamingWallet: false,
        gamingWalletError: null,
    });

    /**
     * Utility Methods
     */
    const calculateAuthMethod = useCallback((state: Partial<UnifiedAuthState>): UnifiedAuthState['authMethod'] => {
        const currentState = { ...authState, ...state };
        const hasUser = currentState.isLoggedIn && currentState.user;
        const hasWallet = currentState.wallet?.connected;
        const isLinked = hasUser && hasWallet && currentState.user?.wallet_address === currentState.wallet?.publicKey?.toString();
        
        if (hasUser && hasWallet && isLinked) return 'unified';
        if (hasUser && !hasWallet) return 'user-only';
        if (!hasUser && hasWallet) return 'wallet-only';
        return 'none';
    }, [authState]);

    const updateAuthState = useCallback((updates: Partial<UnifiedAuthState>) => {
        setAuthState(prev => {
            const newState = { ...prev, ...updates };
            const authMethod = calculateAuthMethod(newState);
            const isFullyAuthenticated = authMethod === 'unified';
            
            return {
                ...newState,
                authMethod,
                isFullyAuthenticated,
            };
        });
    }, [calculateAuthMethod]);

    const clearAuthData = useCallback(() => {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_user');
    }, []);
    
    const setError = useCallback((error: string) => {
        updateAuthState({ lastError: error });
        console.error('Auth Error:', error);
    }, [updateAuthState]);
    
    const clearError = useCallback(() => {
        updateAuthState({ lastError: null });
    }, [updateAuthState]);
    
    const setWalletError = useCallback((error: string) => {
        updateAuthState({ walletError: error });
        console.error('Wallet Error:', error);
    }, [updateAuthState]);
    
    const clearWalletError = useCallback(() => {
        updateAuthState({ walletError: null });
    }, [updateAuthState]);
    
    const setGamingWalletError = useCallback((error: string) => {
        updateAuthState({ gamingWalletError: error });
        console.error('Gaming Wallet Error:', error);
    }, [updateAuthState]);
    
    const clearGamingWalletError = useCallback(() => {
        updateAuthState({ gamingWalletError: null });
    }, [updateAuthState]);
    
    // Input validation helpers
    const validateLoginCredentials = (credentials: LoginCredentials): string | null => {
        if (!credentials.username?.trim()) {
            return 'Username is required';
        }
        if (credentials.username.length < 3) {
            return 'Username must be at least 3 characters';
        }
        if (!credentials.password?.trim()) {
            return 'Password is required';
        }
        if (credentials.password.length < 6) {
            return 'Password must be at least 6 characters';
        }
        return null;
    };

    const validateRegisterCredentials = (credentials: RegisterCredentials): string | null => {
        if (!credentials.username?.trim()) {
            return 'Username is required';
        }
        if (credentials.username.length < 3) {
            return 'Username must be at least 3 characters';
        }
        if (!credentials.password?.trim()) {
            return 'Password is required';
        }
        if (credentials.password.length < 6) {
            return 'Password must be at least 6 characters';
        }
        if (!credentials.email?.trim()) {
            return 'Email is required for registration';
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(credentials.email)) {
            return 'Invalid email format';
        }
        return null;
    };

    /**
     * Effects for System Initialization
     */
    
    // Initialize connection
    useEffect(() => {
        const rpcUrl = import.meta.env.VITE_SOLANA_NETWORK === 'local'
            ? 'http://localhost:8899'
            : 'https://api.devnet.solana.com';

        connection.current = new Connection(
            rpcUrl,
            {
                commitment: 'confirmed',
                wsEndpoint: import.meta.env.VITE_SOLANA_WS_URL
            }
        );
    }, []);

    // Initialize house key
    useEffect(() => {
        if (!authState.houseKey) { 
            getHouseKey().then(houseKey => {
                setAuthState(prev => ({ ...prev, houseKey }));
            });
        }
    }, []);

    // Initialize auth state from localStorage
    useEffect(() => {
        const initializeAuth = async () => {
            const savedToken = localStorage.getItem('auth_token');
            const savedUser = localStorage.getItem('auth_user');
            
            if (savedToken && savedUser) {
                try {
                    const user = JSON.parse(savedUser);
                    setAuthState(prev => {
                        const newState = {
                            ...prev,
                            isLoggedIn: true,
                            user,
                            token: savedToken,
                            isLoading: false,
                        };
                        const hasUser = newState.isLoggedIn && newState.user;
                        const hasWallet = newState.wallet?.connected;
                        const isLinked = hasUser && hasWallet && newState.user?.wallet_address === newState.wallet?.publicKey?.toString();
                        
                        const authMethod = hasUser && hasWallet && isLinked ? 'unified' :
                                         hasUser && !hasWallet ? 'user-only' :
                                         !hasUser && hasWallet ? 'wallet-only' : 'none';
                        return {
                            ...newState,
                            authMethod,
                            isFullyAuthenticated: authMethod === 'unified',
                        };
                    });
                    
                    // Note: We'll verify token validity on first API call via interceptor
                } catch (error) {
                    console.error('Error parsing saved auth data:', error);
                    localStorage.removeItem('auth_token');
                    localStorage.removeItem('auth_user');
                    setAuthState(prev => ({
                        ...prev,
                        isLoading: false,
                        isLoggedIn: false,
                        user: null,
                        token: null,
                        lastError: 'Invalid saved session data',
                    }));
                }
            } else {
                setAuthState(prev => ({ ...prev, isLoading: false }));
            }
        };

        initializeAuth();
    }, []);  // Empty dependency - only run once on mount

    // Auto-connect wallet if user has linked wallet but wallet is not connected
    useEffect(() => {
        const attemptAutoConnect = async () => {
            // Only attempt if user is logged in, has a linked wallet, but wallet is not connected
            if (authState.isLoggedIn &&
                authState.user?.wallet_address &&
                !authState.wallet?.connected &&
                !authState.isAuthenticating) {

                console.log('🔄 Attempting auto-connect for user with linked wallet:', authState.user.wallet_address);

                try {
                    // Check if Phantom wallet is available and has the expected account
                    const target = (window as any).solana;
                    if (target && target.isPhantom) {
                        // Try to connect with onlyIfTrusted=true (silent connection)
                        const response = await target.connect({ onlyIfTrusted: true });

                        if (response?.publicKey?.toString() === authState.user.wallet_address) {
                            console.log('✅ Auto-connected wallet matches linked wallet');

                            const walletAdapter = {
                                publicKey: response.publicKey,
                                signTransaction: target.signTransaction?.bind(target),
                                signAllTransactions: target.signAllTransactions?.bind(target),
                                signMessage: target.signMessage?.bind(target),
                                connected: true,
                            };

                            const balance = connection.current ?
                                await getBalance(connection.current, response.publicKey) : 0;

                            const newWalletState: WalletState = {
                                publicKey: response.publicKey,
                                balance,
                                connected: true,
                                provider: 'phantom',
                                walletAdapter,
                            };

                            updateAuthState({
                                wallet: newWalletState,
                                walletError: null,
                            });

                            console.log('✅ Auto-connected wallet successfully restored');
                        } else if (response?.publicKey) {
                            console.log('⚠️ Auto-connected wallet does not match linked wallet');
                            console.log('Expected:', authState.user.wallet_address);
                            console.log('Connected:', response.publicKey.toString());
                        }
                    }
                } catch (error) {
                    // Silent failure for auto-connect is expected if user hasn't granted permission
                    console.log('🔇 Auto-connect failed (expected if user hasn\'t granted permission):', error);
                }
            }
        };

        // Delay auto-connect to ensure auth state is fully initialized
        const timeoutId = setTimeout(attemptAutoConnect, 1000);
        return () => clearTimeout(timeoutId);
    }, [authState.isLoggedIn, authState.user?.wallet_address, authState.wallet?.connected, authState.isAuthenticating, updateAuthState]);

    // Get latest blockhash every 10 seconds
    useEffect(() => {
        const intervalId = setInterval(() => {
            if (connection.current) {
                getLatestBlockhash(connection.current).then(blockhash => {
                    setAuthState(prev => ({ ...prev, latestBlockhash: blockhash }));
                });
            }
        }, 10000);
        return () => clearInterval(intervalId);
    }, []);  // Empty dependency - updateAuthState is stable

    // Refresh wallet balance every 10 seconds
    useEffect(() => {
        const intervalId = setInterval(async () => {
            if (!connection.current || !authState.wallet?.publicKey) {
                return;
            }
            const balance = await getBalance(connection.current, authState.wallet.publicKey);
            setAuthState(prev => ({
                ...prev,
                wallet: prev.wallet ? { ...prev.wallet, balance } : null
            }));
        }, 10000);

        return () => clearInterval(intervalId);
    }, [authState.wallet?.publicKey]);  // Only depend on publicKey changes

    // Refresh gaming wallet balance every 15 seconds
    useEffect(() => {
        if (!authState.isLoggedIn || !authState.user?.gaming_wallet) {
            return;
        }

        const intervalId = setInterval(async () => {
            try {
                // Get balance directly from network
                const rpcUrl = import.meta.env.VITE_SOLANA_NETWORK === 'local'
                  ? 'http://localhost:8899'
                  : 'https://api.devnet.solana.com';
                const connection = new Connection(rpcUrl, 'confirmed');
                const publicKey = new PublicKey(authState.user!.gaming_wallet!);
                const balanceLamports = await connection.getBalance(publicKey);
                const balanceSol = balanceLamports / 1_000_000_000;
                
                // Update user state with network balance
                setAuthState(prev => ({
                    ...prev,
                    user: prev.user ? { ...prev.user, gaming_balance: balanceSol } : null
                }));
                
                console.log('🔄 Auto-refreshed gaming wallet balance:', balanceSol, 'SOL');
            } catch (error) {
                console.error('❌ Auto-refresh gaming balance failed:', error);
            }
        }, 15000);

        return () => clearInterval(intervalId);
    }, [authState.isLoggedIn, authState.user?.gaming_wallet]);  // Refresh when user or gaming wallet changes

    // Setup axios interceptor for auth token
    useEffect(() => {
        const requestInterceptor = axios.interceptors.request.use(
            (config) => {
                if (authState.token) {
                    config.headers.Authorization = `Token ${authState.token}`;
                }
                return config;
            },
            (error) => Promise.reject(error)
        );

        const responseInterceptor = axios.interceptors.response.use(
            (response) => response,
            (error) => {
                if (error.response?.status === 401) {
                    localStorage.removeItem('auth_token');
                    localStorage.removeItem('auth_user');
                    setAuthState(prev => ({
                        ...prev,
                        isLoggedIn: false,
                        user: null,
                        token: null,
                        authMethod: 'none',
                        isFullyAuthenticated: false,
                    }));
                }
                return Promise.reject(error);
            }
        );

        return () => {
            axios.interceptors.request.eject(requestInterceptor);
            axios.interceptors.response.eject(responseInterceptor);
        };
    }, [authState.token]);  // Only depend on token changes

    /**
     * User Authentication Methods
     */
    const registerUser = useCallback(async (credentials: RegisterCredentials): Promise<boolean> => {
        clearError();
        
        // Validate input
        const validationError = validateRegisterCredentials(credentials);
        if (validationError) {
            setError(validationError);
            return false;
        }
        
        updateAuthState({ isAuthenticating: true });
        
        try {
            const response = await axios.post(`${API_BASE_URL}/auth/register/`, credentials);
            
            if (response.data.status === 200) {
                const { user, token } = response.data;
                
                // Save to localStorage
                localStorage.setItem('auth_token', token);
                localStorage.setItem('auth_user', JSON.stringify(user));
                
                updateAuthState({
                    isLoggedIn: true,
                    user,
                    token,
                    isAuthenticating: false,
                    lastError: null,
                });
                
                console.log('✅ User registered successfully:', user.username);
                
                // Auto-link wallet if connected and config allows
                if (authConfig.autoLinkOnLogin && authState.wallet?.connected && authState.wallet?.publicKey) {
                    console.log('🔗 Auto-linking connected wallet to newly registered user...');
                    setTimeout(async () => {
                        try {
                            await autoLink();
                        } catch (error) {
                            console.warn('⚠️ Auto wallet linking failed:', error);
                        }
                    }, 100); // Small delay to ensure state is updated
                }
                
                return true;
            } else {
                const errorMsg = response.data.error || 'Registration failed';
                setError(errorMsg);
                updateAuthState({ isAuthenticating: false });
                return false;
            }
        } catch (error: any) {
            const errorMsg = error.response?.data?.error || error.message || 'Registration failed. Please try again.';
            setError(errorMsg);
            updateAuthState({ isAuthenticating: false });
            return false;
        }
    }, [updateAuthState, authConfig.autoLinkOnLogin, authState.wallet, clearError, setError, validateRegisterCredentials]);

    const login = useCallback(async (credentials: LoginCredentials): Promise<boolean> => {
        clearError();
        
        // Validate input
        const validationError = validateLoginCredentials(credentials);
        if (validationError) {
            setError(validationError);
            return false;
        }
        
        updateAuthState({ isAuthenticating: true });
        
        try {
            const response = await axios.post(`${API_BASE_URL}/auth/login/`, credentials);
            
            if (response.data.status === 200) {
                const { user, token } = response.data;
                
                // Save to localStorage
                localStorage.setItem('auth_token', token);
                localStorage.setItem('auth_user', JSON.stringify(user));
                
                updateAuthState({
                    isLoggedIn: true,
                    user,
                    token,
                    isAuthenticating: false,
                    lastError: null,
                });
                
                console.log('✅ User logged in successfully:', user.username);
                
                // Auto-link wallet if connected and config allows
                if (authConfig.autoLinkOnLogin && authState.wallet?.connected && authState.wallet?.publicKey) {
                    console.log('🔗 Auto-linking connected wallet to logged in user...');
                    setTimeout(async () => {
                        try {
                            await autoLink();
                        } catch (error) {
                            console.warn('⚠️ Auto wallet linking failed:', error);
                        }
                    }, 100); // Small delay to ensure state is updated
                }
                
                return true;
            } else {
                console.log('Error logging in: ', response.data);
                const errorMsg = response.data.error || 'Invalid username or password';
                setError(errorMsg);
                updateAuthState({ isAuthenticating: false });
                return false;
            }
        } catch (error: any) {
            const errorMsg = error.response?.data?.error || error.message || 'Login failed. Please try again.';
            setError(errorMsg);
            updateAuthState({ isAuthenticating: false });
            return false;
        }
    }, [updateAuthState, authConfig.autoLinkOnLogin, authState.wallet, clearError, setError, validateLoginCredentials]);

    const logout = useCallback(async (): Promise<void> => {
        try {
            if (authState.token) {
                await axios.post(`${API_BASE_URL}/auth/logout/`);
            }
        } catch (error) {
            console.error('Logout request failed:', error);
        } finally {
            clearAuthData();
            updateAuthState({
                isLoggedIn: false,
                user: null,
                token: null,
            });
            console.log('✅ User logged out');
        }
    }, [authState.token, clearAuthData, updateAuthState]);

    const refreshProfile = useCallback(async (): Promise<void> => {
        if (!authState.token) return;
        
        try {
            const response = await axios.get(`${API_BASE_URL}/auth/profile/`);
            
            if (response.data.status === 200) {
                const user = response.data.user;
                localStorage.setItem('auth_user', JSON.stringify(user));
                
                updateAuthState({ user });
            }
        } catch (error: any) {
            console.error('Profile refresh failed:', error.response?.data || error.message);
            if (error.response?.status === 401) {
                clearAuthData();
                updateAuthState({
                    isLoggedIn: false,
                    user: null,
                    token: null,
                });
            }
        }
    }, [authState.token, clearAuthData, updateAuthState]);

    /**
     * Wallet Methods
     */
    const connectWallet = useCallback(async (): Promise<boolean> => {
        clearWalletError();
        
        try {
            // Check if Phantom wallet is available
            const target = (window as any).solana;
            if (!target) {
                setWalletError('Phantom wallet extension not found. Please install Phantom wallet.');
                return false;
            }
            
            if (!target.isPhantom) {
                setWalletError('Please use Phantom wallet for the best experience.');
                return false;
            }

            updateAuthState({ isAuthenticating: true });
            
            const response = await target.connect({ onlyIfTrusted: false });
            
            if (!response.publicKey) {
                throw new Error('Failed to get wallet public key');
            }
            
            const walletAdapter = {
                publicKey: response.publicKey,
                signTransaction: target.signTransaction?.bind(target),
                signAllTransactions: target.signAllTransactions?.bind(target),
                signMessage: target.signMessage?.bind(target),
                connected: true,
            };

            const balance = connection.current ? 
                await getBalance(connection.current, response.publicKey) : 0;

            const newWalletState: WalletState = {
                publicKey: response.publicKey,
                balance,
                connected: true,
                provider: 'phantom',
                walletAdapter,
            };

            updateAuthState({
                wallet: newWalletState,
                isAuthenticating: false,
                walletError: null,
            });

            console.log('✅ Wallet connected:', response.publicKey.toString());
            
            // TODO always hit the backend letting them know we are logged in

            // POST wallet-login
            await axios.post(`${API_BASE_URL}/auth/wallet-login/`, {
                wallet_address: response.publicKey.toString(),
            }).then(res => {
                console.log("Wallet authenticated with backend ", res);
            }).catch(err => {
                console.error('Error during wallet login:', err);
                setWalletError('Failed to authenticate with wallet. Please try again.');
                updateAuthState({ isAuthenticating: false });
                return false;
            });

            // Auto-link if user is logged in and config allows
            if (authConfig.autoLinkOnConnect && authState.isLoggedIn) {
                console.log('🔗 Auto-linking wallet to logged in user...');
                try {
                    // Pass the wallet address directly to avoid race condition
                    const success = await linkWallet(response.publicKey.toString());
                    if (success) {
                        console.log('✅ Auto-link successful during wallet connection');
                    } else {
                        console.log('⚠️ Auto-link failed during wallet connection');
                    }
                } catch (error) {
                    console.warn('⚠️ Auto wallet linking failed:', error);
                }
            }

            return true;
        } catch (error: any) {
            const errorMsg = error.code === 4001 ? 
                'Wallet connection was rejected by user' : 
                error.message || 'Failed to connect wallet. Please try again.';
            setWalletError(errorMsg);
            updateAuthState({ 
                wallet: {
                    publicKey: null,
                    balance: 0,
                    connected: false,
                    provider: null,
                    walletAdapter: null,
                },
                isAuthenticating: false,
            });
            return false;
        }
    }, [updateAuthState, authConfig.autoLinkOnConnect, authState.isLoggedIn, connection, clearWalletError, setWalletError]);

    const disconnectWallet = useCallback(async (): Promise<void> => {
        try {
            const target = (window as any).solana;
            if (target && target.disconnect) {
                await target.disconnect();
            }
        } catch (error) {
            console.error('Error disconnecting wallet:', error);
        } finally {
            updateAuthState({
                wallet: {
                    publicKey: null,
                    balance: 0,
                    connected: false,
                    provider: null,
                    walletAdapter: null,
                },
            });
            console.log('✅ Wallet disconnected');
        }
    }, [updateAuthState]);

    const authenticateWithWallet = useCallback(async (walletAddress?: string): Promise<boolean> => {
        const addressToUse = walletAddress || authState.wallet?.publicKey?.toString();
        
        if (!addressToUse) {
            console.error('No wallet address provided for authentication');
            return false;
        }

        updateAuthState({ isAuthenticating: true });
        
        try {
            const response = await axios.post(`${API_BASE_URL}/auth/wallet-login/`, {
                wallet_address: addressToUse,
            });
            
            if (response.data.status === 200) {
                const { user, token } = response.data;
                
                // Save to localStorage
                localStorage.setItem('auth_token', token);
                localStorage.setItem('auth_user', JSON.stringify(user));
                
                updateAuthState({
                    isLoggedIn: true,
                    user,
                    token,
                    isAuthenticating: false,
                });
                
                console.log('✅ Wallet authentication successful:', user.username);
                return true;
            }
            
            updateAuthState({ isAuthenticating: false });
            return false;
        } catch (error: any) {
            console.error('Wallet authentication failed:', error.response?.data || error.message);
            updateAuthState({ isAuthenticating: false });
            return false;
        }
    }, [updateAuthState, authState.wallet?.publicKey]);

    const linkWallet = useCallback(async (walletAddress?: string): Promise<boolean> => {
        if (!authState.token || !authState.isLoggedIn) {
            console.error('Must be logged in to link wallet');
            return false;
        }
        
        const addressToUse = walletAddress || authState.wallet?.publicKey?.toString();
        
        if (!addressToUse) {
            console.error('No wallet address provided for linking. Wallet state:', {
                connected: authState.wallet?.connected,
                publicKey: authState.wallet?.publicKey?.toString(),
                walletExists: !!authState.wallet
            });
            return false;
        }

        updateAuthState({ isLinking: true });
        
        try {
            const response = await axios.post(`${API_BASE_URL}/auth/link-wallet/`, {
                wallet_address: addressToUse,
            });
            
            if (response.data.status === 200) {
                console.log('✅ Wallet linked successfully:', addressToUse);
                
                // After linking, authenticate with wallet to update session
                try {
                    console.log('🔑 Authenticating with linked wallet...');
                    const walletAuthResponse = await axios.post(`${API_BASE_URL}/auth/wallet-login/`, {
                        wallet_address: addressToUse,
                    });
                    
                    if (walletAuthResponse.data.status === 200) {
                        const { user, token } = walletAuthResponse.data;
                        
                        // Update localStorage with new token and user data
                        localStorage.setItem('auth_token', token);
                        localStorage.setItem('auth_user', JSON.stringify(user));
                        
                        // Update auth state with fresh data
                        updateAuthState({
                            user,
                            token,
                            isLinking: false,
                        });
                        
                        console.log('✅ Wallet authentication successful after linking');
                    } else {
                        console.warn('⚠️ Wallet authentication failed after linking, falling back to profile refresh');
                        await refreshProfile(); // Fallback to profile refresh
                        updateAuthState({ isLinking: false });
                    }
                } catch (error) {
                    console.warn('⚠️ Wallet authentication failed after linking:', error);
                    await refreshProfile(); // Fallback to profile refresh
                    updateAuthState({ isLinking: false });
                }
                
                return true;
            }
            
            updateAuthState({ isLinking: false });
            return false;
        } catch (error: any) {
            console.error('Wallet linking failed:', error.response?.data || error.message);
            updateAuthState({ isLinking: false });
            return false;
        }
    }, [authState.token, authState.isLoggedIn, authState.wallet?.publicKey, updateAuthState, refreshProfile]);

    const unlinkWallet = useCallback(async (): Promise<boolean> => {
        if (!authState.token || !authState.isLoggedIn) {
            console.error('Must be logged in to unlink wallet');
            return false;
        }

        updateAuthState({ isLinking: true });
        
        try {
            // For now, we'll implement this by linking an empty wallet address
            // Backend should be updated to have a proper unlink endpoint
            const response = await axios.post(`${API_BASE_URL}/auth/link-wallet/`, {
                wallet_address: null,
            });
            
            if (response.data.status === 200) {
                console.log('✅ Wallet unlinked successfully');
                await refreshProfile();
                updateAuthState({ isLinking: false });
                return true;
            }
            
            updateAuthState({ isLinking: false });``
            return false;
        } catch (error: any) {
            console.error('Wallet unlinking failed:', error.response?.data || error.message);
            updateAuthState({ isLinking: false });
            return false;
        }
    }, [authState.token, authState.isLoggedIn, updateAuthState, refreshProfile]);

    const autoLink = useCallback(async (): Promise<boolean> => {
        // Auto-link only if:
        // 1. User is logged in but has no linked wallet
        // 2. Wallet is connected 
        // 3. The connected wallet is not already linked to another user
        console.log('🔗 Init auto-link...');
        if (!authState.isLoggedIn || !authState.user || !authState.wallet?.connected || !authState.wallet?.publicKey) {
            console.log('⚠️ Auto-link skipped - user not logged in or wallet not connected');
            console.log('Auth State: ', authState);
            return false;
        }
        
        // If wallet is already linked to this user, no need to link again
        if (authState.user.wallet_address === authState.wallet.publicKey.toString()) {
            console.log('✅ Wallet already linked to user');
            return true;
        }
        
        console.log('🔗 Attempting auto-link...');
        
        try {
            // Pass the wallet address explicitly to avoid race condition
            const walletAddress = authState.wallet.publicKey.toString();
            const success = await linkWallet(walletAddress);
            if (success) {
                console.log('✅ Auto-link successful');
            } else {
                console.log('⚠️ Auto-link failed - wallet may be linked to another account');
            }
            return success;
        } catch (error) {
            console.warn('⚠️ Auto-link error:', error);
            return false;
        }
    }, [authState.isLoggedIn, authState.user, authState.wallet, linkWallet]);

    /**
     * Gaming Wallet Methods
     */
    const getGamingWalletBalance = useCallback(async (): Promise<number | null> => {
        if (!authState.token) {
            setGamingWalletError('Must be logged in to get gaming wallet balance');
            return null;
        }

        updateAuthState({ isLoadingGamingWallet: true });
        clearGamingWalletError();

        try {
            const response = await axios.get(`${API_BASE_URL}/auth/gaming-wallet/balance/`);
            
            if (response.data.status === 200) {
                const balanceSol = response.data.balance_sol;
                
                // Update user state with new gaming balance
                if (authState.user) {
                    updateAuthState({
                        user: { ...authState.user, gaming_balance: balanceSol },
                        isLoadingGamingWallet: false
                    });
                }
                
                console.log('✅ Gaming wallet balance retrieved:', balanceSol);
                return balanceSol;
            } else {
                setGamingWalletError('Failed to get gaming wallet balance');
                updateAuthState({ isLoadingGamingWallet: false });
                return null;
            }
        } catch (error: any) {
            const errorMsg = error.response?.data?.error || error.message || 'Failed to get gaming wallet balance';
            setGamingWalletError(errorMsg);
            updateAuthState({ isLoadingGamingWallet: false });
            return null;
        }
    }, [authState.token, authState.user, updateAuthState, setGamingWalletError, clearGamingWalletError]);

    const getGamingWalletBalanceFromNetwork = useCallback(async (): Promise<number | null> => {
        if (!authState.user?.gaming_wallet) {
            setGamingWalletError('Gaming wallet address not available');
            return null;
        }

        clearGamingWalletError();

        try {
            // Connect directly to Solana network to get balance
            const rpcUrl = import.meta.env.VITE_SOLANA_NETWORK === 'local'
              ? 'http://localhost:8899'
              : 'https://api.devnet.solana.com';
            const connection = new Connection(rpcUrl, 'confirmed');
            const publicKey = new PublicKey(authState.user.gaming_wallet);
            
            const balanceLamports = await connection.getBalance(publicKey);
            const balanceSol = balanceLamports / 1_000_000_000; // Convert lamports to SOL
            
            console.log('📡 Network gaming wallet balance:', balanceSol, 'SOL');
            
            // Update user state with network-verified balance
            if (authState.user) {
                updateAuthState({
                    user: { ...authState.user, gaming_balance: balanceSol }
                });
            }
            
            return balanceSol;
        } catch (error: any) {
            const errorMsg = error.message || 'Failed to get gaming wallet balance from network';
            setGamingWalletError(errorMsg);
            console.error('❌ Network balance fetch error:', error);
            return null;
        }
    }, [authState.user, updateAuthState, setGamingWalletError, clearGamingWalletError]);

    const verifyTransferToGamingWallet = useCallback(async (signature: string, amount: number): Promise<boolean> => {
        if (!authState.token) {
            setGamingWalletError('Must be logged in to verify transfer');
            return false;
        }

        updateAuthState({ isLoadingGamingWallet: true });
        clearGamingWalletError();

        try {
            const response = await axios.post(`${API_BASE_URL}/auth/gaming-wallet/verify-transfer/`, {
                transaction_signature: signature,
                amount: amount
            });

            if (response.data.status === 200) {
                const newBalance = response.data.new_balance_sol;
                
                // Update user state with new gaming balance
                if (authState.user) {
                    updateAuthState({
                        user: { ...authState.user, gaming_balance: newBalance },
                        isLoadingGamingWallet: false
                    });
                }
                
                console.log('✅ Transfer to gaming wallet verified:', newBalance);
                return true;
            } else {
                setGamingWalletError(response.data.error || 'Transfer verification failed');
                updateAuthState({ isLoadingGamingWallet: false });
                return false;
            }
        } catch (error: any) {
            const errorMsg = error.response?.data?.error || error.message || 'Transfer verification failed';
            setGamingWalletError(errorMsg);
            updateAuthState({ isLoadingGamingWallet: false });
            return false;
        }
    }, [authState.token, authState.user, updateAuthState, setGamingWalletError, clearGamingWalletError]);

    const cashOutFromGamingWallet = useCallback(async (amount: number, destinationWallet?: string): Promise<boolean> => {
        if (!authState.token) {
            setGamingWalletError('Must be logged in to cash out');
            return false;
        }

        updateAuthState({ isLoadingGamingWallet: true });
        clearGamingWalletError();

        try {
            const requestData: { amount: number; destination_wallet?: string } = {
                amount: amount
            };

            // Use provided destination wallet, or let backend use linked wallet
            if (destinationWallet) {
                requestData.destination_wallet = destinationWallet;
            }

            const response = await axios.post(`${API_BASE_URL}/auth/gaming-wallet/cash-out/`, requestData);

            if (response.data.status === 200) {
                const newBalance = response.data.new_gaming_balance_sol;

                // Update user state with new gaming balance
                if (authState.user) {
                    updateAuthState({
                        user: { ...authState.user, gaming_balance: newBalance },
                        isLoadingGamingWallet: false
                    });
                }

                console.log('✅ Cash out successful:', response.data);
                return true;
            } else {
                setGamingWalletError(response.data.error || 'Cash out failed');
                updateAuthState({ isLoadingGamingWallet: false });
                return false;
            }
        } catch (error: any) {
            const errorMsg = error.response?.data?.error || error.message || 'Cash out failed';
            setGamingWalletError(errorMsg);
            updateAuthState({ isLoadingGamingWallet: false });
            return false;
        }
    }, [authState.token, authState.user, updateAuthState, setGamingWalletError, clearGamingWalletError]);

    const refreshGamingWalletInfo = useCallback(async (): Promise<void> => {
        if (!authState.token) return;

        try {
            const response = await axios.get(`${API_BASE_URL}/auth/gaming-wallet/info/`);

            if (response.data.status === 200) {
                const gamingWallet = response.data.gaming_wallet;

                // Update user state with gaming wallet info
                if (authState.user) {
                    updateAuthState({
                        user: {
                            ...authState.user,
                            gaming_wallet: gamingWallet.address,
                            gaming_balance: gamingWallet.cached_balance_sol
                        }
                    });
                }

                console.log('✅ Gaming wallet info refreshed');
            }
        } catch (error: any) {
            console.error('Failed to refresh gaming wallet info:', error);
        }
    }, [authState.token, authState.user, updateAuthState]);

    const refreshPersonalWallet = useCallback(async (): Promise<void> => {
        if (!connection.current || !authState.wallet?.publicKey || !authState.wallet?.connected) {
            console.warn('Cannot refresh personal wallet: no connection or wallet not connected');
            return;
        }

        try {
            console.log('🔄 Refreshing personal wallet balance...');
            const balance = await getBalance(connection.current, authState.wallet.publicKey);

            // Update wallet state with fresh balance
            updateAuthState({
                wallet: authState.wallet ? { ...authState.wallet, balance } : null
            });

            console.log('✅ Personal wallet balance refreshed:', balance, 'SOL');
        } catch (error: any) {
            console.error('❌ Failed to refresh personal wallet:', error);
        }
    }, [connection, authState.wallet, updateAuthState]);

    /**
     * Utility Methods
     */
    const reset = useCallback(() => {
        clearAuthData();
        updateAuthState({
            isLoggedIn: false,
            user: null,
            token: null,
            wallet: null,
            isFullyAuthenticated: false,
            authMethod: 'none',
            isLoading: false,
            isAuthenticating: false,
            isLinking: false,
            lastError: null,
            walletError: null,
            isLoadingGamingWallet: false,
            gamingWalletError: null,
        });
    }, [clearAuthData, updateAuthState]);

    const checkFullAuth = useCallback((): boolean => {
        return authState.isFullyAuthenticated;
    }, [authState.isFullyAuthenticated]);

    const getAuthMethod = useCallback((): UnifiedAuthState['authMethod'] => {
        return authState.authMethod;
    }, [authState.authMethod]);

    /**
     * Context Value
     */
    const contextValue: UnifiedAuthProvider = {
        ...authState,
        
        // Wallet methods
        connectWallet,
        disconnectWallet,
        
        // User auth methods
        registerUser,
        login,
        logout,
        
        // Wallet auth methods
        authenticateWithWallet,
        linkWallet,
        unlinkWallet,
        
        // Gaming wallet methods
        getGamingWalletBalance,
        getGamingWalletBalanceFromNetwork,
        verifyTransferToGamingWallet,
        cashOutFromGamingWallet,
        refreshGamingWalletInfo,

        // Personal wallet methods
        refreshPersonalWallet,
        
        // Utility methods
        refreshProfile,
        reset,
        checkFullAuth,
        getAuthMethod,
        autoLink,
        
        // Error handling
        clearError,
        clearWalletError,
        clearGamingWalletError,
    };

    return (
        <UnifiedAuthContext.Provider value={contextValue}>
            {children}    
        </UnifiedAuthContext.Provider>
    );
};

/**
 * Hook to use the unified auth context
 */
export const useUnifiedAuth = (): UnifiedAuthProvider => {
    const context = useContext(UnifiedAuthContext);
    if (!context) {
        throw new Error('useUnifiedAuth must be used within a UnifiedAuthProvider');
    }
    return context;
};

export default UnifiedAuthProvider;
