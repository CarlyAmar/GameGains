import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { useSecureWallet } from './SecureWalletProvider';

// User account interfaces
interface User {
  id: number;
  username: string;
  email: string;
  date_joined: string;
  last_login: string | null;
  wallet_address?: string | null;
}

interface AuthState {
  // User account auth
  isLoggedIn: boolean;
  user: User | null;
  token: string | null;
  
  // Combined auth status
  isFullyAuthenticated: boolean; // Both user + wallet
  
  // Loading states
  isLoading: boolean;
  isAuthenticating: boolean;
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

interface AuthContextType extends AuthState {
  // User account methods
  login: (credentials: LoginCredentials) => Promise<boolean>;
  register: (credentials: RegisterCredentials) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  
  // Wallet integration
  linkWallet: (walletAddress: string) => Promise<boolean>;
  authenticateWithWallet: (walletAddress: string) => Promise<boolean>;
  
  // Combined auth check
  checkFullAuth: () => boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

const API_BASE_URL = 'http://127.0.0.1:8000/api';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { connected: walletConnected, publicKey } = useSecureWallet();
  const [authState, setAuthState] = useState<AuthState>({
    isLoggedIn: false,
    user: null,
    token: null,
    isFullyAuthenticated: false,
    isLoading: true,
    isAuthenticating: false,
  });

  // Initialize auth state from localStorage
  useEffect(() => {
    const initializeAuth = async () => {
      const savedToken = localStorage.getItem('auth_token');
      const savedUser = localStorage.getItem('auth_user');
      
      if (savedToken && savedUser) {
        try {
          const user = JSON.parse(savedUser);
          setAuthState(prev => ({
            ...prev,
            isLoggedIn: true,
            user,
            token: savedToken,
            isLoading: false,
          }));
          
          // Verify token is still valid
          await refreshProfile();
        } catch (error) {
          console.error('Error parsing saved auth data:', error);
          clearAuthData();
        }
      } else {
        setAuthState(prev => ({ ...prev, isLoading: false }));
      }
    };

    initializeAuth();
  }, []);

  // Update fully authenticated status when wallet or user auth changes
  useEffect(() => {
    const isFullyAuthenticated = authState.isLoggedIn && walletConnected && 
      authState.user?.wallet_address === publicKey?.toString();
    setAuthState(prev => ({
      ...prev,
      isFullyAuthenticated,
    }));
  }, [authState.isLoggedIn, walletConnected, authState.user?.wallet_address, publicKey]);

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
          // Token expired or invalid
          clearAuthData();
        }
        return Promise.reject(error);
      }
    );

    return () => {
      axios.interceptors.request.eject(requestInterceptor);
      axios.interceptors.response.eject(responseInterceptor);
    };
  }, [authState.token]);

  const clearAuthData = useCallback(() => {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    setAuthState({
      isLoggedIn: false,
      user: null,
      token: null,
      isFullyAuthenticated: false,
      isLoading: false,
      isAuthenticating: false,
    });
  }, []);

  const login = useCallback(async (credentials: LoginCredentials): Promise<boolean> => {
    setAuthState(prev => ({ ...prev, isAuthenticating: true }));
    
    try {
      const response = await axios.post(`${API_BASE_URL}/auth/login/`, credentials);
      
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
        
        console.log('✅ User logged in successfully:', user.username);
        
        // Auto-link wallet if connected and not already linked
        if (walletConnected && publicKey && !user.wallet_address) {
          console.log('🔗 Auto-linking connected wallet to newly logged in user...');
          try {
            const linked = await linkWallet(publicKey.toString());
            if (linked) {
              console.log('✅ Wallet auto-linked successfully');
            }
          } catch (error) {
            console.warn('⚠️  Auto wallet linking failed - wallet may be linked to another account:', error);
          }
        }
        
        return true;
      }
      
      return false;
    } catch (error: any) {
      console.error('Login failed:', error.response?.data || error.message);
      setAuthState(prev => ({ ...prev, isAuthenticating: false }));
      return false;
    }
  }, [walletConnected, publicKey]);

  const register = useCallback(async (credentials: RegisterCredentials): Promise<boolean> => {
    setAuthState(prev => ({ ...prev, isAuthenticating: true }));
    
    try {
      const response = await axios.post(`${API_BASE_URL}/auth/register/`, credentials);
      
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
        
        console.log('✅ User registered successfully:', user.username);
        
        // Auto-link wallet if connected
        if (walletConnected && publicKey) {
          console.log('🔗 Auto-linking connected wallet to newly registered user...');
          try {
            const linked = await linkWallet(publicKey.toString());
            if (linked) {
              console.log('✅ Wallet auto-linked successfully');
            }
          } catch (error) {
            console.warn('⚠️  Auto wallet linking failed - wallet may be linked to another account:', error);
          }
        }
        
        return true;
      }
      
      return false;
    } catch (error: any) {
      console.error('Registration failed:', error.response?.data || error.message);
      setAuthState(prev => ({ ...prev, isAuthenticating: false }));
      return false;
    }
  }, [walletConnected, publicKey]);

  const logout = useCallback(async (): Promise<void> => {
    try {
      if (authState.token) {
        await axios.post(`${API_BASE_URL}/auth/logout/`);
      }
    } catch (error) {
      console.error('Logout request failed:', error);
    } finally {
      clearAuthData();
      console.log('✅ User logged out');
    }
  }, [authState.token, clearAuthData]);

  const refreshProfile = useCallback(async (): Promise<void> => {
    if (!authState.token) return;
    
    try {
      const response = await axios.get(`${API_BASE_URL}/auth/profile/`);
      
      if (response.data.status === 200) {
        const user = response.data.user;
        localStorage.setItem('auth_user', JSON.stringify(user));
        
        setAuthState(prev => ({
          ...prev,
          user,
        }));
      }
    } catch (error: any) {
      console.error('Profile refresh failed:', error.response?.data || error.message);
      if (error.response?.status === 401) {
        clearAuthData();
      }
    }
  }, [authState.token, clearAuthData]);

  const linkWallet = useCallback(async (walletAddress: string): Promise<boolean> => {
    if (!authState.token) {
      console.error('Must be logged in to link wallet');
      return false;
    }
    
    try {
      const response = await axios.post(`${API_BASE_URL}/auth/link-wallet/`, {
        wallet_address: walletAddress,
      });
      
      if (response.data.status === 200) {
        console.log('✅ Wallet linked successfully:', walletAddress);
        await refreshProfile(); // Refresh to get updated profile
        return true;
      }
      
      return false;
    } catch (error: any) {
      console.error('Wallet linking failed:', error.response?.data || error.message);
      return false;
    }
  }, [authState.token, refreshProfile]);

  const authenticateWithWallet = useCallback(async (walletAddress: string): Promise<boolean> => {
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
    } catch (error: any) {
      console.error('Wallet authentication failed:', error.response?.data || error.message);
      setAuthState(prev => ({ ...prev, isAuthenticating: false }));
      return false;
    }
  }, []);

  const checkFullAuth = useCallback((): boolean => {
    return authState.isLoggedIn && walletConnected && 
      authState.user?.wallet_address === publicKey?.toString();
  }, [authState.isLoggedIn, walletConnected, authState.user?.wallet_address, publicKey]);

  const contextValue: AuthContextType = {
    ...authState,
    login,
    register,
    logout,
    refreshProfile,
    linkWallet,
    authenticateWithWallet,
    checkFullAuth,
  };

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};

// Hook to use auth context
export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

export default AuthProvider;
