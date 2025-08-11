import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { clusterApiUrl, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import axios from 'axios';
import { Wallet } from 'lucide-react';


/**
 * Interfaces
 */
interface WalletState {
    publicKey: PublicKey | null;
    balance: number;
    connected: boolean;
    provider: 'phantom' | null;
    currency: 'SOL' | null;
    walletAdapter: any; // wallet or null
}

interface UserState {
    user_id: number | null;
    user_name: string | null;
    user_profile: number;
    token: string | null;
    wallet_address: string | null;
}

interface AuthState {
    user: UserState | null;
    wallet: WalletState | null;
    houseKey: PublicKey | null;
    latestBlockhash: string | null;
}
interface AuthProvider extends AuthState {
    connectWallet: () => Promise<boolean>;
    disconnectWallet: () => Promise<void>;
    reset: () => void;
    registerUser: (credentials: {username: string, email: string, password: string}) => Promise<UserState | null>;
    login: (credentials: {username: string, password: string}) => Promise<boolean>;
    logout: () => void;
    authenticateWithWallet: (walletAddress: string) => Promise<boolean>;
}

/**
 * Create Context
 */
const AuthContext = createContext<AuthProvider | undefined>(undefined);


/**
 * Private functions
 */
const API_BASE_URL = 'http://127.0.0.1:8000/api';

const getHouseKey = async (): Promise<PublicKey | null> => {
    const houseKeyEndpoint = "http://127.0.0.1:8000/api/token";
    return axios.get(houseKeyEndpoint).then(response => {
        if (response.status === 200) {
            return new PublicKey(response.data.house_key);
        }
        return null;
    }).catch(error => {
        console.error("Error fetching house key:", error);
        return null;
    })
}

const getLatestBlockhash = async (connection: Connection) => {
    return connection.getLatestBlockhash()
      .then(resp => {
        if (!resp || !resp.blockhash) {
          throw new Error('Failed to fetch latest block hash');
        }
        return resp.blockhash;
      })
      .catch(error => {
        console.error('Error fetching latest block hash:', error);
        return null;
      });
}

const getBalance = async (connection: Connection, publicKey: PublicKey): Promise<number> => {
    try {
        const balanceResponse = await connection.getBalance(publicKey) / LAMPORTS_PER_SOL;
        return balanceResponse;
    }
    catch (error) {
        console.error('Error fetching balance:', error);
        return 0;
    }
}

const registerUser = async (credentials: {username: string, email: string, password: string}): Promise<UserState | null> => {
    // try {
    //     const response = await axios.post(`${API_BASE_URL}/auth/register/`, credentials);
    //     if (response.data.status === 200) {
    //         const { user, token } = response.data;
            
    //         // Save to localStorage
    //         localStorage.setItem('auth_token', token);
    //         localStorage.setItem('auth_user', JSON.stringify(user));
            
    //         setAuthState(prev => ({
    //           ...prev,
    //           isLoggedIn: true,
    //           user,
    //           token,
    //           isAuthenticating: false,
    //         }));
            
    //         console.log('✅ User registered successfully:', user.username);
            
    //         // Auto-link wallet if connected
    //         if (walletConnected && publicKey) {
    //             console.log('🔗 Auto-linking connected wallet to newly registered user...');
    //             try {
    //                 const linked = await linkWallet(publicKey.toString());
    //                 if (linked) {
    //                 console.log('✅ Wallet auto-linked successfully');
    //                 }
    //             } catch (error) {
    //                 console.warn('⚠️  Auto wallet linking failed - wallet may be linked to another account:', error);
    //             }
    //         }
    //         return true;
    //     }  
    //     return false;
    // } catch (error: any) {
    //     console.error('Registration failed:', error.response?.data || error.message);
    //     setAuthState(prev => ({ ...prev, isAuthenticating: false }));
    //     return false;
    // }
    return null;
}





export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {  
    /**
     * State
     */
    const connection = useRef<Connection | null>(null);
    const [authState, setAuthState] = useState<AuthState>({
        user: null,
        houseKey: null,
        wallet: null,
        latestBlockhash: null,
    });

    /** Effects */

    // Set house key
    useEffect(() => {
        // Initialize house key
        getHouseKey().then(houseKey => {
            setAuthState(prevState => ({
                ...prevState,
                houseKey: houseKey,
            }));
        });
    }, []);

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
        }, []
    );

    // get latest blockhash every 5 sec
    useEffect(() => {
        const intervalId = setInterval(() => {
            if (connection && connection.current) {
                getLatestBlockhash(connection.current).then(blockhash => {
                    setAuthState(prevState => ({
                        ...prevState,
                        latestBlockhash: blockhash,
                    }))
                })
            }
        }, 5000); 
        return () => clearInterval(intervalId);
      }, [connection]);

    // Refresh balance every 5 seconds
    useEffect(() => {
        const intervalId = setInterval(async () => {
            if (!connection.current || !authState.wallet?.publicKey) {
                return;
            }
            const balance = await getBalance(connection.current as Connection, authState.wallet?.publicKey as PublicKey);
            setAuthState(prev => ({
                ...prev,
                balance,
            }));
        }, 5000);
    
        return () => { clearInterval(intervalId); };
    
      }, [connection.current, authState.wallet?.publicKey]);

    /**
     * Methods
     */
    const connectWallet = async () => {
        try {
            const target = (window as any).solana;
            const response = await target.connect({ onlyIfTrusted: false });
            
            const walletAdapter = {
                publicKey: response.publicKey,
                signTransaction: target.signTransaction?.bind(target),
                signAllTransactions: target.signAllTransactions?.bind(target),
                signMessage: target.signMessage?.bind(target),
                connected: true,
            };

            setAuthState(prevState => ({
                ...prevState,
                wallet: {
                    publicKey: response.publicKey,
                    balance: 0, // Will be updated after connection
                    connected: true,
                    provider: 'phantom',
                    currency: 'SOL',
                    walletAdapter: walletAdapter,
                },
            }));
            return true;
        } 
        catch (error) {
            console.error("Error connecting wallet:", error);
            setAuthState(prevState => ({
                ...prevState,
                wallet: {
                    publicKey: null,
                    balance: 0,
                    connected: false,
                    provider: null,
                    currency: null,
                    walletAdapter: null,
                },
            }));
            return false;
        }

    }

    const disconnectWallet = async () => {
        console.log("Disconnecting wallet...");
        setAuthState(prevState => ({
            ...prevState,
            wallet: {
                publicKey: null,
                balance: 0,
                connected: false,
                provider: null,
                currency: null,
                walletAdapter: null,
            },
        }));
    }

    const reset = () => {
        setAuthState({
            user: null,
            houseKey: null,
            wallet: null,
            latestBlockhash: null,
        });
    }

    const logout = () => {
        console.log("Logging out...");
        setAuthState({
            user: null,
            houseKey: null,
            wallet: null,
            latestBlockhash: null,
        });
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_user');
    }

    const authenticateWithWallet = async (walletAddress: string): Promise<boolean> => {
        setAuthState(prev => ({ ...prev, isAuthenticating: true }));
    
        try {
            const response = await axios.post(`${API_BASE_URL}/auth/wallet-login/`, {
                wallet_address: walletAddress,
            });
            
            if (response.data.status === 200) {
                const { user, token } = response.data;
                
                // Save to localStorage
                localStorage.setItem('auth_token', token);
                localStorage.setItem('auth_user', JSON.stringify(user));
                
                setAuthState(prev => ({
                ...prev,
                isLoggedIn: true,
                user,
                token,
                isAuthenticating: false,
                }));
                
                console.log('✅ Wallet authentication successful:', user.username);
                return true;
            }
            return false;
        } 
        catch (error: any) {
            console.error('Wallet authentication failed:', error.response?.data || error.message);
            setAuthState(prev => ({ ...prev, isAuthenticating: false }));
            return false;
        }
    }

    const login = async (): Promise<boolean> => {
        return false
    }

    /**
     * Context Trailer
     */
    const contextValue: AuthProvider = {
        ...authState,
        connectWallet,
        disconnectWallet,
        reset,
        registerUser,
        logout,
        authenticateWithWallet,
        login,
    };

    return (
        <AuthContext.Provider value={contextValue}>
            {children}    
        </AuthContext.Provider>
    );
};

// Export context
export const useAuth = (): AuthProvider => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}

export default AuthProvider;
