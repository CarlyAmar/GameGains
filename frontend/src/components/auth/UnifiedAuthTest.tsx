import React from 'react';
import { useUnifiedAuth } from '../../contexts/UnifiedAuthProvider';
import { ColorTokens } from '../../styles/tokens';
import Button from '../ui/Button';
import Card from '../ui/Card';

const UnifiedAuthTest: React.FC = () => {
    const {
        // State
        isLoggedIn,
        user,
        wallet,
        authMethod,
        isFullyAuthenticated,
        isLoading,
        isAuthenticating,
        isLinking,
        lastError,
        walletError,
        
        // Methods
        connectWallet,
        disconnectWallet,
        registerUser,
        login,
        logout,
        authenticateWithWallet,
        linkWallet,
        unlinkWallet,
        getAuthMethod,
        checkFullAuth,
        clearError,
        clearWalletError,
    } = useUnifiedAuth();

    const [credentials, setCredentials] = React.useState({
        username: 'testuser',
        email: 'test@example.com',
        password: 'testpass123'
    });

    if (isLoading) {
        return (
            <Card variant="elevated" padding="large" className="max-w-2xl mx-auto">
                <div className="text-center">
                    <div className="animate-spin w-8 h-8 border-2 border-yellow-500 border-t-transparent rounded-full mx-auto mb-4"></div>
                    <p className={`text-[${ColorTokens.textSecondary}]`}>Loading authentication state...</p>
                </div>
            </Card>
        );
    }

    return (
        <div className="space-y-6 max-w-4xl mx-auto p-6">
            <Card variant="elevated" padding="large">
                <h2 className={`text-2xl font-bold text-[${ColorTokens.textPrimary}] mb-6`}>
                    Unified Auth Test Dashboard
                </h2>
                
                {/* Auth Status */}
                <div className="grid grid-cols-2 gap-4 mb-6">
                    <div className={`p-4 rounded-lg border ${ 
                        authMethod === 'unified' ? 'border-green-500 bg-green-500/10' :
                        authMethod === 'user-only' ? 'border-blue-500 bg-blue-500/10' :
                        authMethod === 'wallet-only' ? 'border-yellow-500 bg-yellow-500/10' :
                        'border-gray-500 bg-gray-500/10'
                    }`}>
                        <h3 className="font-semibold mb-2">Auth Method</h3>
                        <p className="text-lg font-mono">{authMethod}</p>
                        <p className="text-sm opacity-75">
                            Fully Authenticated: {isFullyAuthenticated ? '✅' : '❌'}
                        </p>
                    </div>
                    
                    <div className="space-y-2">
                        <div className="flex items-center space-x-2">
                            <span className={isLoggedIn ? 'text-green-500' : 'text-red-500'}>
                                {isLoggedIn ? '✅' : '❌'}
                            </span>
                            <span>User Logged In</span>
                        </div>
                        <div className="flex items-center space-x-2">
                            <span className={wallet?.connected ? 'text-green-500' : 'text-red-500'}>
                                {wallet?.connected ? '✅' : '❌'}
                            </span>
                            <span>Wallet Connected</span>
                        </div>
                        <div className="flex items-center space-x-2">
                            <span className={(user?.wallet_address && wallet?.publicKey && user.wallet_address === wallet.publicKey.toString()) ? 'text-green-500' : 'text-red-500'}>
                                {(user?.wallet_address && wallet?.publicKey && user.wallet_address === wallet.publicKey.toString()) ? '✅' : '❌'}
                            </span>
                            <span>Wallet Linked</span>
                        </div>
                    </div>
                </div>

                {/* User Info */}
                {user && (
                    <div className={`p-4 rounded-lg border border-[${ColorTokens.borderPrimary}] mb-6`}>
                        <h3 className="font-semibold mb-3">User Information</h3>
                        <div className="grid grid-cols-2 gap-4 text-sm">
                            <div><strong>ID:</strong> {user.id}</div>
                            <div><strong>Username:</strong> {user.username}</div>
                            <div><strong>Email:</strong> {user.email}</div>
                            <div><strong>Wallet:</strong> {user.wallet_address || 'Not linked'}</div>
                        </div>
                    </div>
                )}

                {/* Wallet Info */}
                {wallet?.connected && (
                    <div className={`p-4 rounded-lg border border-[${ColorTokens.borderPrimary}] mb-6`}>
                        <h3 className="font-semibold mb-3">Wallet Information</h3>
                        <div className="space-y-2 text-sm">
                            <div><strong>Address:</strong> <code className="text-xs">{wallet.publicKey?.toString()}</code></div>
                            <div><strong>Balance:</strong> {wallet.balance.toFixed(4)} SOL</div>
                            <div><strong>Provider:</strong> {wallet.provider}</div>
                        </div>
                    </div>
                )}
            </Card>

            {/* Controls */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* User Authentication */}
                <Card variant="elevated" padding="medium">
                    <h3 className={`text-lg font-semibold text-[${ColorTokens.textPrimary}] mb-4`}>
                        User Authentication
                    </h3>
                    
                    <div className="space-y-3 mb-4">
                        <input
                            type="text"
                            placeholder="Username"
                            value={credentials.username}
                            onChange={(e) => setCredentials(prev => ({ ...prev, username: e.target.value }))}
                            className="w-full p-2 rounded border bg-gray-800 text-white"
                        />
                        <input
                            type="email"
                            placeholder="Email"
                            value={credentials.email}
                            onChange={(e) => setCredentials(prev => ({ ...prev, email: e.target.value }))}
                            className="w-full p-2 rounded border bg-gray-800 text-white"
                        />
                        <input
                            type="password"
                            placeholder="Password"
                            value={credentials.password}
                            onChange={(e) => setCredentials(prev => ({ ...prev, password: e.target.value }))}
                            className="w-full p-2 rounded border bg-gray-800 text-white"
                        />
                    </div>
                    
                    <div className="space-y-2">
                        <Button
                            onClick={() => registerUser(credentials)}
                            disabled={isAuthenticating || isLoggedIn}
                            variant="primary"
                            size="small"
                            fullWidth
                        >
                            Register User
                        </Button>
                        <Button
                            onClick={() => login({ username: credentials.username, password: credentials.password })}
                            disabled={isAuthenticating || isLoggedIn}
                            variant="secondary"
                            size="small"
                            fullWidth
                        >
                            Login User
                        </Button>
                        <Button
                            onClick={() => logout()}
                            disabled={!isLoggedIn || isAuthenticating}
                            variant="danger"
                            size="small"
                            fullWidth
                        >
                            Logout User
                        </Button>
                    </div>
                </Card>

                {/* Wallet Authentication */}
                <Card variant="elevated" padding="medium">
                    <h3 className={`text-lg font-semibold text-[${ColorTokens.textPrimary}] mb-4`}>
                        Wallet Authentication
                    </h3>
                    
                    <div className="space-y-2">
                        <Button
                            onClick={() => connectWallet()}
                            disabled={wallet?.connected || isAuthenticating}
                            variant="primary"
                            size="small"
                            fullWidth
                        >
                            Connect Wallet
                        </Button>
                        <Button
                            onClick={() => disconnectWallet()}
                            disabled={!wallet?.connected || isAuthenticating}
                            variant="secondary"
                            size="small"
                            fullWidth
                        >
                            Disconnect Wallet
                        </Button>
                        <Button
                            onClick={() => authenticateWithWallet()}
                            disabled={!wallet?.connected || isAuthenticating}
                            variant="accent"
                            size="small"
                            fullWidth
                        >
                            Auth with Wallet
                        </Button>
                    </div>
                </Card>
            </div>

            {/* Linking Controls */}
            <Card variant="elevated" padding="medium">
                <h3 className={`text-lg font-semibold text-[${ColorTokens.textPrimary}] mb-4`}>
                    Wallet Linking
                </h3>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <Button
                        onClick={() => linkWallet()}
                        disabled={!isLoggedIn || !wallet?.connected || isLinking}
                        variant="accent"
                        size="small"
                    >
                        {isLinking ? 'Linking...' : 'Link Wallet'}
                    </Button>
                    <Button
                        onClick={() => unlinkWallet()}
                        disabled={!isLoggedIn || !user?.wallet_address || isLinking}
                        variant="danger"
                        size="small"
                    >
                        {isLinking ? 'Unlinking...' : 'Unlink Wallet'}
                    </Button>
                </div>
            </Card>

            {/* Status Indicators */}
            <Card variant="elevated" padding="medium">
                <h3 className={`text-lg font-semibold text-[${ColorTokens.textPrimary}] mb-4`}>
                    Loading States
                </h3>
                
                <div className="space-y-2 text-sm">
                    <div className="flex items-center space-x-2">
                        <div className={`w-3 h-3 rounded-full ${isAuthenticating ? 'bg-yellow-500' : 'bg-gray-500'}`}></div>
                        <span>Authenticating: {isAuthenticating ? 'Yes' : 'No'}</span>
                    </div>
                    <div className="flex items-center space-x-2">
                        <div className={`w-3 h-3 rounded-full ${isLinking ? 'bg-blue-500' : 'bg-gray-500'}`}></div>
                        <span>Linking: {isLinking ? 'Yes' : 'No'}</span>
                    </div>
                </div>
            </Card>
            
            {/* Error Display */}
            {(lastError || walletError) && (
                <Card variant="elevated" padding="medium">
                    <h3 className={`text-lg font-semibold text-red-400 mb-4`}>Errors</h3>
                    
                    {lastError && (
                        <div className="mb-3 p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
                            <div className="flex items-start justify-between">
                                <div>
                                    <p className="text-red-400 font-medium">Auth Error:</p>
                                    <p className="text-red-300 text-sm">{lastError}</p>
                                </div>
                                <button 
                                    onClick={clearError}
                                    className="text-red-400 hover:text-red-300 text-sm"
                                >
                                    ✕
                                </button>
                            </div>
                        </div>
                    )}
                    
                    {walletError && (
                        <div className="p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg">
                            <div className="flex items-start justify-between">
                                <div>
                                    <p className="text-yellow-400 font-medium">Wallet Error:</p>
                                    <p className="text-yellow-300 text-sm">{walletError}</p>
                                </div>
                                <button 
                                    onClick={clearWalletError}
                                    className="text-yellow-400 hover:text-yellow-300 text-sm"
                                >
                                    ✕
                                </button>
                            </div>
                        </div>
                    )}
                </Card>
            )}
        </div>
    );
};

export default UnifiedAuthTest;