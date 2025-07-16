import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSecureWallet, useSecurityMonitoring } from '../../contexts/SecureWalletProvider';

interface TradingAccount {
  balance: number;
  available: number;
  reserved: number;
  unrealizedPnl: number;
  marginUsed: number;
  marginRequirement: number;
}

interface Position {
  symbol: string;
  side: 'long' | 'short';
  size: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  marginUsed: number;
  leverage: number;
  liquidationPrice: number;
}

interface Order {
  orderId: string;
  symbol: string;
  orderType: 'market' | 'limit' | 'stop' | 'stop_limit';
  side: 'buy' | 'sell';
  size: number;
  price?: number;
  stopPrice?: number;
  status: 'pending' | 'filled' | 'cancelled' | 'rejected';
  timestamp: number;
  validated: boolean;
  securityScore: number;
}

interface OrderRequest {
  symbol: string;
  orderType: 'market' | 'limit' | 'stop' | 'stop_limit';
  side: 'buy' | 'sell';
  size: number;
  price?: number;
  stopPrice?: number;
  timeInForce?: 'GTC' | 'IOC' | 'FOK' | 'GTT';
  reduceOnly?: boolean;
  postOnly?: boolean;
  leverage?: number;
}

interface MarketData {
  symbol: string;
  price: number;
  change24h: number;
  volume24h: number;
  high24h: number;
  low24h: number;
  timestamp: number;
}

interface TradingRestrictions {
  maxOrderSize: number;
  maxPositionSize: number;
  allowedSymbols: string[];
  restrictedActions: string[];
  requiresApproval: boolean;
}

const POPULAR_SYMBOLS = ['BTC-PERP', 'ETH-PERP', 'SOL-PERP', 'DOGE-PERP', 'AVAX-PERP'];
const ORDER_TYPES = ['market', 'limit', 'stop', 'stop_limit'] as const;
const TIME_IN_FORCE = ['GTC', 'IOC', 'FOK', 'GTT'] as const;

export const UnifiedSecureTradingInterface: React.FC = () => {
  const {
    publicKey,
    authenticated,
    securityLevel,
    riskScore,
    connect,
    authenticate,
    signSecureTransaction,
    checkPermissions,
    reportSecurityEvent
  } = useSecureWallet();

  const { isHighRisk, fraudAlerts } = useSecurityMonitoring();

  // Trading state
  const [tradingAccount, setTradingAccount] = useState<TradingAccount | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [marketData, setMarketData] = useState<{ [symbol: string]: MarketData }>({});
  
  // Order form state
  const [orderForm, setOrderForm] = useState<OrderRequest>({
    symbol: 'BTC-PERP',
    orderType: 'market',
    side: 'buy',
    size: 0.01,
    leverage: 1
  });

  // UI state
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'order' | 'positions' | 'orders' | 'history'>('order');
  const [tradingRestrictions, setTradingRestrictions] = useState<TradingRestrictions>({
    maxOrderSize: 0,
    maxPositionSize: 0,
    allowedSymbols: [],
    restrictedActions: [],
    requiresApproval: false
  });

  // Security state
  const [tradingEnabled, setTradingEnabled] = useState(false);
  const [securityWarnings, setSecurityWarnings] = useState<string[]>([]);

  // WebSocket for real-time data
  const wsRef = useRef<WebSocket | null>(null);

  // Initialize trading interface
  useEffect(() => {
    if (authenticated && publicKey) {
      initializeTradingInterface();
    }
  }, [authenticated, publicKey]);

  // Update trading restrictions based on security
  useEffect(() => {
    updateTradingRestrictions();
  }, [securityLevel, riskScore, isHighRisk, fraudAlerts]);

  const initializeTradingInterface = useCallback(async () => {
    try {
      setIsLoading(true);
      console.log('🏦 Initializing secure trading interface...');

      // Check trading permissions
      const hasPermission = await checkPermissions('trading');
      if (!hasPermission) {
        setError('Insufficient permissions for trading');
        return;
      }

      // Authenticate for trading
      await authenticateTrading();

      // Load account data
      await Promise.all([
        loadTradingAccount(),
        loadPositions(),
        loadOrders(),
        connectMarketData()
      ]);

      setTradingEnabled(true);
      console.log('✅ Trading interface initialized successfully');

    } catch (error) {
      console.error('Trading interface initialization failed:', error);
      setError(error instanceof Error ? error.message : 'Initialization failed');
    } finally {
      setIsLoading(false);
    }
  }, [checkPermissions]);

  const authenticateTrading = useCallback(async () => {
    if (!publicKey) return;

    try {
      const authMessage = JSON.stringify({
        action: 'authenticate_trading',
        walletAddress: publicKey.toString(),
        timestamp: Date.now(),
        securityLevel,
        domain: window.location.hostname
      });

      const signature = await signSecureTransaction({
        id: `trading_auth_${Date.now()}`,
        type: 'trading',
        data: authMessage,
        signature: '',
        timestamp: Date.now(),
        validated: false,
        riskScore: 0
      });

      const response = await fetch('/api/secure/trading/authenticate', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Security-Level': securityLevel
        },
        body: JSON.stringify({
          walletAddress: publicKey.toString(),
          signature,
          message: authMessage
        })
      });

      const result = await response.json();

      if (!result.success) {
        throw new Error(result.error || 'Trading authentication failed');
      }

      await reportSecurityEvent('trading_authenticated', {
        securityLevel,
        riskScore
      });

    } catch (error) {
      throw new Error(`Trading authentication failed: ${error}`);
    }
  }, [publicKey, securityLevel, signSecureTransaction, reportSecurityEvent]);

  const loadTradingAccount = useCallback(async () => {
    try {
      const response = await fetch('/api/secure/trading/balance', {
        method: 'GET',
        credentials: 'include',
        headers: {
          'X-Security-Level': securityLevel
        }
      });

      const result = await response.json();

      if (result.success) {
        setTradingAccount(result.data);
      }
    } catch (error) {
      console.error('Failed to load trading account:', error);
    }
  }, [securityLevel]);

  const loadPositions = useCallback(async () => {
    try {
      const response = await fetch('/api/secure/trading/positions', {
        method: 'GET',
        credentials: 'include',
        headers: {
          'X-Security-Level': securityLevel
        }
      });

      const result = await response.json();

      if (result.success) {
        setPositions(result.data);
      }
    } catch (error) {
      console.error('Failed to load positions:', error);
    }
  }, [securityLevel]);

  const loadOrders = useCallback(async () => {
    try {
      const response = await fetch('/api/secure/trading/history?limit=50', {
        method: 'GET',
        credentials: 'include',
        headers: {
          'X-Security-Level': securityLevel
        }
      });

      const result = await response.json();

      if (result.success) {
        setOrders(result.data);
      }
    } catch (error) {
      console.error('Failed to load orders:', error);
    }
  }, [securityLevel]);

  const connectMarketData = useCallback(() => {
    try {
      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//${window.location.host}/ws/trading`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log('📊 Market data WebSocket connected');
        
        // Subscribe to market data for popular symbols
        POPULAR_SYMBOLS.forEach(symbol => {
          ws.send(JSON.stringify({
            type: 'subscribe_market_data',
            symbol
          }));
        });
      };

      ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        
        if (message.type === 'market_data_update') {
          setMarketData(prev => ({
            ...prev,
            [message.data.symbol]: message.data
          }));
        }
      };

      ws.onclose = () => {
        console.log('📊 Market data WebSocket disconnected');
      };

    } catch (error) {
      console.error('Failed to connect market data:', error);
    }
  }, []);

  const updateTradingRestrictions = useCallback(() => {
    const restrictions: TradingRestrictions = {
      maxOrderSize: 10, // Default
      maxPositionSize: 50, // Default
      allowedSymbols: POPULAR_SYMBOLS,
      restrictedActions: [],
      requiresApproval: false
    };

    // Apply restrictions based on security level and risk
    if (securityLevel === 'none' || isHighRisk) {
      restrictions.restrictedActions.push('all');
      restrictions.maxOrderSize = 0;
      restrictions.maxPositionSize = 0;
    } else if (securityLevel === 'basic' || riskScore > 75) {
      restrictions.maxOrderSize = 1;
      restrictions.maxPositionSize = 5;
      restrictions.requiresApproval = true;
      restrictions.restrictedActions.push('large_orders');
    } else if (securityLevel === 'enhanced' || riskScore > 50) {
      restrictions.maxOrderSize = 5;
      restrictions.maxPositionSize = 25;
    }

    // Additional restrictions for fraud alerts
    if (fraudAlerts.length > 0) {
      restrictions.restrictedActions.push('high_risk_orders');
      restrictions.requiresApproval = true;
    }

    setTradingRestrictions(restrictions);
    setSecurityWarnings(fraudAlerts);
  }, [securityLevel, riskScore, isHighRisk, fraudAlerts]);

  const placeOrder = useCallback(async () => {
    if (!tradingEnabled || tradingRestrictions.restrictedActions.includes('all')) {
      setError('Trading is currently restricted');
      return;
    }

    if (orderForm.size > tradingRestrictions.maxOrderSize) {
      setError(`Order size exceeds limit of ${tradingRestrictions.maxOrderSize}`);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      console.log('📈 Placing secure order...');

      // Create order transaction
      const orderTransaction = {
        id: `order_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        type: 'trading' as const,
        data: {
          ...orderForm,
          timestamp: Date.now(),
          securityLevel,
          requiresApproval: tradingRestrictions.requiresApproval
        },
        signature: '',
        timestamp: Date.now(),
        validated: false,
        riskScore: 0
      };

      // Sign the order
      const signature = await signSecureTransaction(orderTransaction);

      // Submit order
      const response = await fetch('/api/secure/trading/order', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Security-Level': securityLevel
        },
        body: JSON.stringify({
          orderRequest: orderForm,
          signature
        })
      });

      const result = await response.json();

      if (!result.success) {
        throw new Error(result.error || 'Order placement failed');
      }

      // Add to orders list
      const newOrder: Order = {
        orderId: result.data.orderId,
        ...orderForm,
        status: result.data.status,
        timestamp: Date.now(),
        validated: true,
        securityScore: result.riskScore || 0
      };

      setOrders(prev => [newOrder, ...prev]);

      // Refresh account data
      await Promise.all([
        loadTradingAccount(),
        loadPositions()
      ]);

      // Reset form
      setOrderForm(prev => ({
        ...prev,
        size: 0.01
      }));

      console.log('✅ Order placed successfully');

    } catch (error) {
      console.error('Order placement failed:', error);
      setError(error instanceof Error ? error.message : 'Order placement failed');
      
      await reportSecurityEvent('order_placement_failed', {
        order: orderForm,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setIsLoading(false);
    }
  }, [
    tradingEnabled,
    tradingRestrictions,
    orderForm,
    securityLevel,
    signSecureTransaction,
    loadTradingAccount,
    loadPositions,
    reportSecurityEvent
  ]);

  const cancelOrder = useCallback(async (orderId: string) => {
    try {
      setIsLoading(true);

      const cancelTransaction = {
        id: `cancel_${Date.now()}`,
        type: 'trading' as const,
        data: { orderId, action: 'cancel_order' },
        signature: '',
        timestamp: Date.now(),
        validated: false,
        riskScore: 0
      };

      const signature = await signSecureTransaction(cancelTransaction);

      const response = await fetch('/api/secure/trading/cancel', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Security-Level': securityLevel
        },
        body: JSON.stringify({
          orderId,
          signature
        })
      });

      const result = await response.json();

      if (result.success) {
        // Update order status
        setOrders(prev => prev.map(order => 
          order.orderId === orderId 
            ? { ...order, status: 'cancelled' }
            : order
        ));

        await loadTradingAccount();
      }

    } catch (error) {
      console.error('Order cancellation failed:', error);
      setError(error instanceof Error ? error.message : 'Cancellation failed');
    } finally {
      setIsLoading(false);
    }
  }, [securityLevel, signSecureTransaction, loadTradingAccount]);

  const formatCurrency = useCallback((amount: number, symbol: string = 'USD') => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: symbol,
      minimumFractionDigits: 2,
      maximumFractionDigits: 6
    }).format(amount);
  }, []);

  const formatPercentage = useCallback((value: number) => {
    return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
  }, []);

  const handleConnect = useCallback(async () => {
    const connected = await connect();
    if (connected) {
      await authenticate();
    }
  }, [connect, authenticate]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-yellow-900 to-slate-900 text-white">
      <div className="container mx-auto px-4 py-6">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold mb-4 bg-gradient-to-r from-green-400 to-yellow-500 bg-clip-text text-transparent">
            🏦 Secure Trading Interface
          </h1>
          <p className="text-gray-300 mb-6">
            Enterprise-grade trading with real-time fraud detection and risk management
          </p>

          {/* Security Status */}
          <div className="flex justify-center items-center gap-4 mb-6">
            <div className={`px-4 py-2 rounded-lg border ${
              tradingEnabled 
                ? 'bg-green-900/30 border-green-500 text-green-400'
                : 'bg-red-900/30 border-red-500 text-red-400'
            }`}>
              <span className="text-sm font-semibold">
                Trading: {tradingEnabled ? 'ENABLED' : 'RESTRICTED'}
              </span>
            </div>
            
            <div className={`px-4 py-2 rounded-lg border ${
              securityLevel === 'maximum' ? 'bg-green-900/30 border-green-500 text-green-400' :
              securityLevel === 'enhanced' ? 'bg-yellow-900/30 border-yellow-500 text-yellow-400' :
              securityLevel === 'basic' ? 'bg-yellow-900/30 border-yellow-500 text-yellow-400' :
              'bg-red-900/30 border-red-500 text-red-400'
            }`}>
              <span className="text-sm font-semibold">
                Security: {securityLevel.toUpperCase()}
              </span>
            </div>

            {securityWarnings.length > 0 && (
              <div className="px-4 py-2 rounded-lg bg-orange-900/30 border border-orange-500 text-orange-400">
                <span className="text-sm">⚠️ {securityWarnings.length} alert(s)</span>
              </div>
            )}
          </div>

          {!authenticated ? (
            <button
              onClick={handleConnect}
              className="px-6 py-3 bg-gradient-to-r from-green-500 to-yellow-600 hover:from-green-600 hover:to-yellow-700 rounded-lg font-semibold transition-all duration-200"
            >
              Connect Secure Wallet for Trading
            </button>
          ) : !tradingEnabled ? (
            <div className="bg-red-900/30 border border-red-500 rounded-lg p-4 max-w-md mx-auto">
              <h3 className="text-red-400 font-semibold mb-2">🚫 Trading Restricted</h3>
              <ul className="text-red-300 text-sm">
                {tradingRestrictions.restrictedActions.map((action, index) => (
                  <li key={index}>• {action.replace('_', ' ').toUpperCase()}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="text-green-400">
              ✅ Secure trading connection established
            </div>
          )}
        </div>

        {authenticated && tradingEnabled && (
          <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
            {/* Trading Panel */}
            <div className="xl:col-span-1 space-y-6">
              {/* Account Summary */}
              {tradingAccount && (
                <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                  <h3 className="text-xl font-semibold mb-4">Account Balance</h3>
                  <div className="space-y-3">
                    <div className="flex justify-between">
                      <span className="text-gray-400">Total Balance:</span>
                      <span className="font-bold text-green-400">
                        {formatCurrency(tradingAccount.balance)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-400">Available:</span>
                      <span className="font-bold">
                        {formatCurrency(tradingAccount.available)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-400">Unrealized PnL:</span>
                      <span className={`font-bold ${
                        tradingAccount.unrealizedPnl >= 0 ? 'text-green-400' : 'text-red-400'
                      }`}>
                        {formatCurrency(tradingAccount.unrealizedPnl)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-400">Margin Used:</span>
                      <span className="font-bold text-yellow-400">
                        {formatCurrency(tradingAccount.marginUsed)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Order Form */}
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                <h3 className="text-xl font-semibold mb-4">Secure Order</h3>
                
                <div className="space-y-4">
                  {/* Symbol Selection */}
                  <div>
                    <label className="block text-sm font-medium mb-2">Symbol</label>
                    <select
                      value={orderForm.symbol}
                      onChange={(e) => setOrderForm(prev => ({ ...prev, symbol: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-yellow-500"
                    >
                      {tradingRestrictions.allowedSymbols.map(symbol => (
                        <option key={symbol} value={symbol}>
                          {symbol} {marketData[symbol] && `- $${marketData[symbol].price.toFixed(2)}`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Order Type */}
                  <div>
                    <label className="block text-sm font-medium mb-2">Order Type</label>
                    <select
                      value={orderForm.orderType}
                      onChange={(e) => setOrderForm(prev => ({ ...prev, orderType: e.target.value as any }))}
                      className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-yellow-500"
                    >
                      {ORDER_TYPES.map(type => (
                        <option key={type} value={type}>
                          {type.toUpperCase().replace('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Side Selection */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setOrderForm(prev => ({ ...prev, side: 'buy' }))}
                      className={`py-2 rounded-lg font-semibold transition-colors ${
                        orderForm.side === 'buy'
                          ? 'bg-green-600 text-white'
                          : 'bg-slate-700 text-gray-400 hover:bg-slate-600'
                      }`}
                    >
                      BUY
                    </button>
                    <button
                      onClick={() => setOrderForm(prev => ({ ...prev, side: 'sell' }))}
                      className={`py-2 rounded-lg font-semibold transition-colors ${
                        orderForm.side === 'sell'
                          ? 'bg-red-600 text-white'
                          : 'bg-slate-700 text-gray-400 hover:bg-slate-600'
                      }`}
                    >
                      SELL
                    </button>
                  </div>

                  {/* Size */}
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Size (Max: {tradingRestrictions.maxOrderSize})
                    </label>
                    <input
                      type="number"
                      min="0.001"
                      max={tradingRestrictions.maxOrderSize}
                      step="0.001"
                      value={orderForm.size}
                      onChange={(e) => setOrderForm(prev => ({ ...prev, size: parseFloat(e.target.value) || 0 }))}
                      className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-yellow-500"
                    />
                  </div>

                  {/* Price (for limit orders) */}
                  {(orderForm.orderType === 'limit' || orderForm.orderType === 'stop_limit') && (
                    <div>
                      <label className="block text-sm font-medium mb-2">Price</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={orderForm.price || ''}
                        onChange={(e) => setOrderForm(prev => ({ ...prev, price: parseFloat(e.target.value) || undefined }))}
                        className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-yellow-500"
                      />
                    </div>
                  )}

                  {/* Stop Price (for stop orders) */}
                  {(orderForm.orderType === 'stop' || orderForm.orderType === 'stop_limit') && (
                    <div>
                      <label className="block text-sm font-medium mb-2">Stop Price</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={orderForm.stopPrice || ''}
                        onChange={(e) => setOrderForm(prev => ({ ...prev, stopPrice: parseFloat(e.target.value) || undefined }))}
                        className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-yellow-500"
                      />
                    </div>
                  )}

                  {/* Leverage */}
                  <div>
                    <label className="block text-sm font-medium mb-2">Leverage</label>
                    <select
                      value={orderForm.leverage || 1}
                      onChange={(e) => setOrderForm(prev => ({ ...prev, leverage: parseInt(e.target.value) }))}
                      className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-yellow-500"
                    >
                      {[1, 2, 3, 5, 10, 20, 50].map(lev => (
                        <option key={lev} value={lev}>{lev}x</option>
                      ))}
                    </select>
                  </div>

                  {/* Security Warnings */}
                  {tradingRestrictions.requiresApproval && (
                    <div className="bg-yellow-900/30 border border-yellow-500 rounded-lg p-3">
                      <p className="text-yellow-400 text-sm">
                        ⚠️ Order requires manual approval due to security level
                      </p>
                    </div>
                  )}

                  {/* Place Order Button */}
                  <button
                    onClick={placeOrder}
                    disabled={isLoading || !tradingEnabled || orderForm.size === 0}
                    className={`w-full py-3 rounded-lg font-semibold transition-all duration-200 ${
                      orderForm.side === 'buy'
                        ? 'bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700'
                        : 'bg-gradient-to-r from-red-500 to-pink-600 hover:from-red-600 hover:to-pink-700'
                    } disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    {isLoading ? 'Processing...' : `${orderForm.side.toUpperCase()} ${orderForm.size} ${orderForm.symbol}`}
                  </button>
                </div>
              </div>
            </div>

            {/* Main Trading Area */}
            <div className="xl:col-span-3 space-y-6">
              {/* Market Data */}
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                <h3 className="text-xl font-semibold mb-4">Market Overview</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {POPULAR_SYMBOLS.slice(0, 6).map(symbol => {
                    const data = marketData[symbol];
                    return (
                      <div key={symbol} className="bg-slate-700/50 rounded-lg p-4">
                        <div className="flex justify-between items-center mb-2">
                          <span className="font-semibold">{symbol}</span>
                          <span className={`text-sm ${
                            data?.change24h >= 0 ? 'text-green-400' : 'text-red-400'
                          }`}>
                            {data ? formatPercentage(data.change24h) : '--'}
                          </span>
                        </div>
                        <div className="text-2xl font-bold">
                          {data ? formatCurrency(data.price) : '--'}
                        </div>
                        <div className="text-xs text-gray-400">
                          Vol: {data ? formatCurrency(data.volume24h) : '--'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tabs */}
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                <div className="flex space-x-4 mb-6 border-b border-slate-600">
                  {[
                    { key: 'positions', label: 'Positions' },
                    { key: 'orders', label: 'Orders' },
                    { key: 'history', label: 'History' }
                  ].map(tab => (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key as any)}
                      className={`pb-2 px-1 transition-colors ${
                        activeTab === tab.key
                          ? 'text-yellow-400 border-b-2 border-yellow-400'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Positions Tab */}
                {activeTab === 'positions' && (
                  <div className="space-y-4">
                    {positions.length > 0 ? (
                      positions.map((position, index) => (
                        <div key={index} className="bg-slate-700/50 rounded-lg p-4">
                          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                            <div>
                              <p className="text-gray-400 text-sm">Symbol</p>
                              <p className="font-semibold">{position.symbol}</p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Side</p>
                              <p className={`font-semibold ${
                                position.side === 'long' ? 'text-green-400' : 'text-red-400'
                              }`}>
                                {position.side.toUpperCase()}
                              </p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Size</p>
                              <p className="font-semibold">{position.size}</p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Entry Price</p>
                              <p className="font-semibold">{formatCurrency(position.entryPrice)}</p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Mark Price</p>
                              <p className="font-semibold">{formatCurrency(position.markPrice)}</p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Unrealized PnL</p>
                              <p className={`font-semibold ${
                                position.unrealizedPnl >= 0 ? 'text-green-400' : 'text-red-400'
                              }`}>
                                {formatCurrency(position.unrealizedPnl)}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-8 text-gray-400">
                        No open positions
                      </div>
                    )}
                  </div>
                )}

                {/* Orders Tab */}
                {activeTab === 'orders' && (
                  <div className="space-y-4">
                    {orders.filter(order => order.status === 'pending').length > 0 ? (
                      orders.filter(order => order.status === 'pending').map((order, index) => (
                        <div key={index} className="bg-slate-700/50 rounded-lg p-4">
                          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                            <div>
                              <p className="text-gray-400 text-sm">Symbol</p>
                              <p className="font-semibold">{order.symbol}</p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Type</p>
                              <p className="font-semibold">{order.orderType.toUpperCase()}</p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Side</p>
                              <p className={`font-semibold ${
                                order.side === 'buy' ? 'text-green-400' : 'text-red-400'
                              }`}>
                                {order.side.toUpperCase()}
                              </p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Size</p>
                              <p className="font-semibold">{order.size}</p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Price</p>
                              <p className="font-semibold">
                                {order.price ? formatCurrency(order.price) : 'Market'}
                              </p>
                            </div>
                            <div className="flex items-center">
                              <button
                                onClick={() => cancelOrder(order.orderId)}
                                disabled={isLoading}
                                className="px-3 py-1 bg-red-600 hover:bg-red-700 rounded text-sm font-semibold transition-colors disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                          {order.validated && (
                            <div className="mt-2 text-xs text-green-400">
                              ✅ Security validated (Score: {order.securityScore}/100)
                            </div>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-8 text-gray-400">
                        No pending orders
                      </div>
                    )}
                  </div>
                )}

                {/* History Tab */}
                {activeTab === 'history' && (
                  <div className="space-y-4">
                    {orders.length > 0 ? (
                      orders.slice(0, 10).map((order, index) => (
                        <div key={index} className="bg-slate-700/50 rounded-lg p-4">
                          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                            <div>
                              <p className="text-gray-400 text-sm">Symbol</p>
                              <p className="font-semibold">{order.symbol}</p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Side</p>
                              <p className={`font-semibold ${
                                order.side === 'buy' ? 'text-green-400' : 'text-red-400'
                              }`}>
                                {order.side.toUpperCase()}
                              </p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Size</p>
                              <p className="font-semibold">{order.size}</p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Status</p>
                              <p className={`font-semibold ${
                                order.status === 'filled' ? 'text-green-400' :
                                order.status === 'cancelled' ? 'text-yellow-400' :
                                order.status === 'rejected' ? 'text-red-400' :
                                'text-yellow-400'
                              }`}>
                                {order.status.toUpperCase()}
                              </p>
                            </div>
                            <div>
                              <p className="text-gray-400 text-sm">Time</p>
                              <p className="font-semibold text-sm">
                                {new Date(order.timestamp).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-8 text-gray-400">
                        No trading history
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div className="fixed bottom-6 right-6 bg-red-900/90 border border-red-700 text-red-300 px-6 py-4 rounded-lg shadow-lg max-w-md">
            <p className="font-semibold">Trading Error</p>
            <p className="text-sm">{error}</p>
            <button
              onClick={() => setError(null)}
              className="mt-2 text-xs text-red-400 hover:text-red-300 underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default UnifiedSecureTradingInterface;