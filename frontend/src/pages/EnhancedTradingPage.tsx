import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { 
  TrendingUp, TrendingDown, DollarSign, BarChart3, Activity, 
  Target, Shield, Lock, Eye, RefreshCw, Settings, Clock,
  ArrowUp, ArrowDown, Plus, Minus, Zap, Award, AlertTriangle,
  Users, Volume2, VolumeX, History, Layers, Star, Crown
} from 'lucide-react';
import { useSecureWallet } from '../contexts/SecureWalletProvider';
import { PublicKey } from '@solana/web3.js';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';

// Lightweight Charts integration
import { createChart, ColorType, CrosshairMode, LineStyle } from 'lightweight-charts';

interface TradingPair {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  price: number;
  change24h: number;
  volume24h: number;
  high24h: number;
  low24h: number;
  marketCap: number;
  isActive: boolean;
  leverage: number;
}

interface OrderBookEntry {
  price: number;
  size: number;
  total: number;
}

interface Trade {
  id: string;
  symbol: string;
  price: number;
  size: number;
  side: 'buy' | 'sell';
  timestamp: Date;
  isMaker: boolean;
}

interface Position {
  id: string;
  symbol: string;
  side: 'long' | 'short';
  size: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  leverage: number;
  margin: number;
  liquidationPrice: number;
  timestamp: Date;
}

interface Order {
  id: string;
  symbol: string;
  side: 'buy' | 'sell';
  type: 'market' | 'limit' | 'stop' | 'take_profit';
  size: number;
  price?: number;
  stopPrice?: number;
  status: 'pending' | 'filled' | 'cancelled' | 'rejected';
  timestamp: Date;
}

interface ChartData {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const EnhancedTradingPage: React.FC = () => {
  const { 
    connected: isConnected, 
    publicKey,
    authenticated,
    balance,
    signSecureTransaction,
    signSecureMessage,
    securityLevel,
    riskScore,
    validateSecurity,
    reportSecurityEvent
  } = useSecureWallet();

  const [tradingPairs, setTradingPairs] = useState<TradingPair[]>([]);
  const [selectedPair, setSelectedPair] = useState<TradingPair | null>(null);
  const [orderBook, setOrderBook] = useState<{ bids: OrderBookEntry[]; asks: OrderBookEntry[]; }>({ bids: [], asks: [] });
  const [recentTrades, setRecentTrades] = useState<Trade[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [chartData, setChartData] = useState<ChartData[]>([]);
  const [loading, setLoading] = useState(true);

  const [orderEntry, setOrderEntry] = useState({
    side: 'buy' as 'buy' | 'sell',
    type: 'limit' as 'market' | 'limit' | 'stop' | 'take_profit',
    size: '',
    price: '',
    stopPrice: '',
    leverage: 1,
    reduceOnly: false
  });

  const [ui, setUi] = useState({
    showOrderModal: false,
    showPositionModal: false,
    showSettingsModal: false,
    chartTimeframe: '1h' as '1m' | '5m' | '15m' | '1h' | '4h' | '1d',
    soundEnabled: true,
    showTechnicalIndicators: true,
    tradingMode: 'spot' as 'spot' | 'futures',
    selectedTab: 'trade' as 'trade' | 'positions' | 'orders' | 'history'
  });

  const [tradingState, setTradingState] = useState({
    transactionPending: false,
    connected: false,
    totalPnl: 0,
    totalMargin: 0,
    availableBalance: 0,
    lastUpdate: Date.now()
  });

  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<any>(null);

  // Mock trading data - in production this would come from real trading APIs
  useEffect(() => {
    const fetchTradingData = async () => {
      setLoading(true);
      
      try {
        // Simulate API calls
        await new Promise(resolve => setTimeout(resolve, 1500));

        const mockPairs: TradingPair[] = [
          {
            symbol: 'SOL/USDC',
            baseAsset: 'SOL',
            quoteAsset: 'USDC',
            price: 98.47,
            change24h: 5.2,
            volume24h: 145600000,
            high24h: 102.34,
            low24h: 93.21,
            marketCap: 45600000000,
            isActive: true,
            leverage: 10
          },
          {
            symbol: 'BTC/USDC',
            baseAsset: 'BTC',
            quoteAsset: 'USDC',
            price: 67234.56,
            change24h: -2.1,
            volume24h: 2340000000,
            high24h: 69500.00,
            low24h: 66800.00,
            marketCap: 1320000000000,
            isActive: true,
            leverage: 20
          },
          {
            symbol: 'ETH/USDC',
            baseAsset: 'ETH',
            quoteAsset: 'USDC',
            price: 3456.78,
            change24h: 3.8,
            volume24h: 890000000,
            high24h: 3589.90,
            low24h: 3321.45,
            marketCap: 415000000000,
            isActive: true,
            leverage: 15
          }
        ];

        const mockChartData: ChartData[] = Array.from({length: 100}, (_, i) => {
          const basePrice = 98.47;
          const time = Date.now() - (99 - i) * 60 * 60 * 1000; // Hourly data
          const open = basePrice + (Math.random() - 0.5) * 10;
          const close = open + (Math.random() - 0.5) * 5;
          const high = Math.max(open, close) + Math.random() * 2;
          const low = Math.min(open, close) - Math.random() * 2;
          return {
            time: Math.floor(time / 1000),
            open,
            high,
            low,
            close,
            volume: Math.random() * 1000000
          };
        });

        const mockPositions: Position[] = [
          {
            id: 'pos1',
            symbol: 'SOL/USDC',
            side: 'long',
            size: 50,
            entryPrice: 95.20,
            markPrice: 98.47,
            unrealizedPnl: 163.50,
            leverage: 5,
            margin: 954.00,
            liquidationPrice: 76.16,
            timestamp: new Date(Date.now() - 2 * 60 * 60 * 1000)
          }
        ];

        const mockOrders: Order[] = [
          {
            id: 'order1',
            symbol: 'SOL/USDC',
            side: 'buy',
            type: 'limit',
            size: 25,
            price: 96.50,
            status: 'pending',
            timestamp: new Date()
          }
        ];

        setTradingPairs(mockPairs);
        setSelectedPair(mockPairs[0]);
        setChartData(mockChartData);
        setPositions(mockPositions);
        setOrders(mockOrders);

        // Generate mock order book
        const basePrice = mockPairs[0].price;
        const bids = Array.from({length: 20}, (_, i) => {
          const price = basePrice - (i + 1) * 0.01;
          const size = Math.random() * 100;
          return { price, size, total: size * price };
        });
        const asks = Array.from({length: 20}, (_, i) => {
          const price = basePrice + (i + 1) * 0.01;
          const size = Math.random() * 100;
          return { price, size, total: size * price };
        });
        setOrderBook({ bids, asks });

        setTradingState(prev => ({
          ...prev,
          connected: true,
          totalPnl: 163.50,
          totalMargin: 954.00,
          availableBalance: balance
        }));

      } catch (error) {
        console.error('Error fetching trading data:', error);
      } finally {
        setLoading(false);
      }
    };

    // Always fetch data for viewing, regardless of connection status
    fetchTradingData();
  }, [balance]);

  // Initialize chart
  useEffect(() => {
    if (chartContainerRef.current && chartData.length > 0) {
      const chart = createChart(chartContainerRef.current, {
        width: chartContainerRef.current.clientWidth,
        height: 400,
        layout: {
          background: { type: ColorType.Solid, color: '#0a0a0a' },
          textColor: '#ffffff',
        },
        grid: {
          vertLines: { color: '#1a1a1a' },
          horzLines: { color: '#1a1a1a' },
        },
        crosshair: {
          mode: CrosshairMode.Normal,
        },
        rightPriceScale: {
          borderColor: '#ffd700',
        },
        timeScale: {
          borderColor: '#ffd700',
        },
      });

      const candlestickSeries = chart.addCandlestickSeries({
        upColor: '#00ff88',
        downColor: '#ff4444',
        borderDownColor: '#ff4444',
        borderUpColor: '#00ff88',
        wickDownColor: '#ff4444',
        wickUpColor: '#00ff88',
      });

      const volumeSeries = chart.addHistogramSeries({
        color: '#ffd700',
        priceFormat: { type: 'volume' },
        priceScaleId: '',
        scaleMargins: { top: 0.8, bottom: 0 },
      });

      candlestickSeries.setData(chartData);
      volumeSeries.setData(chartData.map(d => ({ time: d.time, value: d.volume, color: d.close > d.open ? '#00ff88' : '#ff4444' })));

      chartRef.current = chart;

      return () => {
        chart.remove();
      };
    }
  }, [chartData]);

  const handlePlaceOrder = useCallback(async () => {
    if (!isConnected || !authenticated || !selectedPair) return;

    try {
      const security = await validateSecurity();
      if (!security.isValid) {
        await reportSecurityEvent('INVALID_SECURITY_STATE', { 
          reason: security.reason,
          riskScore 
        });
        return;
      }

      setTradingState(prev => ({ ...prev, transactionPending: true }));

      const orderId = `order_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const size = parseFloat(orderEntry.size);
      const price = orderEntry.type === 'market' ? selectedPair.price : parseFloat(orderEntry.price);

      const message = JSON.stringify({
        action: 'PLACE_TRADING_ORDER',
        orderId,
        symbol: selectedPair.symbol,
        side: orderEntry.side,
        type: orderEntry.type,
        size,
        price,
        leverage: orderEntry.leverage,
        timestamp: Date.now(),
        security: { level: securityLevel, riskScore }
      });

      const signature = await signSecureMessage(message);

      // Simulate order processing
      await new Promise(resolve => setTimeout(resolve, 1500));

      const newOrder: Order = {
        id: orderId,
        symbol: selectedPair.symbol,
        side: orderEntry.side,
        type: orderEntry.type,
        size,
        price: orderEntry.type === 'market' ? undefined : price,
        status: orderEntry.type === 'market' ? 'filled' : 'pending',
        timestamp: new Date()
      };

      setOrders(prev => [newOrder, ...prev]);

      // If market order, create position
      if (orderEntry.type === 'market') {
        const newPosition: Position = {
          id: `pos_${Date.now()}`,
          symbol: selectedPair.symbol,
          side: orderEntry.side === 'buy' ? 'long' : 'short',
          size,
          entryPrice: price,
          markPrice: selectedPair.price,
          unrealizedPnl: 0,
          leverage: orderEntry.leverage,
          margin: (size * price) / orderEntry.leverage,
          liquidationPrice: orderEntry.side === 'buy' ? 
            price * (1 - 0.8 / orderEntry.leverage) : 
            price * (1 + 0.8 / orderEntry.leverage),
          timestamp: new Date()
        };

        setPositions(prev => [newPosition, ...prev]);
      }

      setOrderEntry({
        side: 'buy',
        type: 'limit',
        size: '',
        price: '',
        stopPrice: '',
        leverage: 1,
        reduceOnly: false
      });

      await reportSecurityEvent('TRADING_ORDER_PLACED', {
        orderId,
        symbol: selectedPair.symbol,
        side: orderEntry.side,
        type: orderEntry.type,
        size,
        securityLevel,
        riskScore
      });

    } catch (error) {
      console.error('Error placing order:', error);
      await reportSecurityEvent('TRADING_ORDER_ERROR', { 
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    } finally {
      setTradingState(prev => ({ ...prev, transactionPending: false }));
    }
  }, [isConnected, authenticated, selectedPair, orderEntry, signSecureMessage, validateSecurity, reportSecurityEvent, securityLevel, riskScore]);

  const handleClosePosition = useCallback(async (positionId: string) => {
    if (!isConnected || !authenticated) return;

    try {
      setTradingState(prev => ({ ...prev, transactionPending: true }));

      const position = positions.find(p => p.id === positionId);
      if (!position) return;

      const message = JSON.stringify({
        action: 'CLOSE_POSITION',
        positionId,
        symbol: position.symbol,
        timestamp: Date.now(),
        security: { level: securityLevel, riskScore }
      });

      const signature = await signSecureMessage(message);

      await new Promise(resolve => setTimeout(resolve, 1000));

      setPositions(prev => prev.filter(p => p.id !== positionId));

      await reportSecurityEvent('POSITION_CLOSED', {
        positionId,
        symbol: position.symbol,
        pnl: position.unrealizedPnl,
        securityLevel,
        riskScore
      });

    } catch (error) {
      console.error('Error closing position:', error);
    } finally {
      setTradingState(prev => ({ ...prev, transactionPending: false }));
    }
  }, [isConnected, authenticated, positions, signSecureMessage, securityLevel, riskScore, reportSecurityEvent]);

  // Show trading interface without wallet connection requirement
  // Users can view the interface but interactions are disabled until connected
  if (false && !isConnected) {
    return (
      <div className="min-h-screen bg-black text-white">
        {/* Header */}
        <div className="bg-gray-900 border-b border-yellow-500/20 px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-6">
              <h1 className="text-2xl font-bold text-yellow-500">Advanced Trading</h1>
              <div className="flex items-center space-x-4">
                <div>
                  <div className="text-lg font-bold text-white">SOL/USDC</div>
                  <div className="text-sm text-gray-400">SOL/USDC</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-white">$98.47</div>
                  <div className="text-sm text-green-400">+5.2%</div>
                </div>
              </div>
            </div>
            <div className="flex items-center space-x-4">
              <div className="text-right">
                <div className="text-sm text-gray-400">Available Balance</div>
                <div className="text-lg font-bold text-yellow-500">$0.00</div>
              </div>
              <div className="text-right">
                <div className="text-sm text-gray-400">Total PnL</div>
                <div className="text-lg font-bold text-gray-400">$0.00</div>
              </div>
              <Button variant="outline" size="sm">
                <Settings className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Connect Wallet Overlay */}
        <div className="relative h-[calc(100vh-80px)]">
          <div className="absolute inset-0 bg-black/50 z-10 flex items-center justify-center">
            <div className="text-center bg-gray-800 p-8 rounded-xl">
              <Lock className="w-16 h-16 text-gray-600 mx-auto mb-4" />
              <h2 className="text-2xl font-bold text-gray-400 mb-2">Connect Your Wallet</h2>
              <p className="text-gray-500">Please connect your wallet to access Advanced Trading</p>
            </div>
          </div>
          
          {/* Blurred Trading Interface Preview */}
          <div className="blur-sm pointer-events-none flex h-full">
            {/* Trading Pairs Sidebar */}
            <div className="w-80 bg-gray-900 border-r border-yellow-500/20 p-4">
              <div className="mb-4">
                <h3 className="text-lg font-bold text-yellow-500 mb-3">Trading Pairs</h3>
                <div className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-400 mb-3">
                  Search pairs...
                </div>
              </div>
              <div className="space-y-2">
                {Array.from({length: 5}).map((_, i) => (
                  <div key={i} className="p-3 rounded-lg bg-gray-800">
                    <div className="flex justify-between items-start mb-1">
                      <span className="font-semibold text-white">SOL/USDC</span>
                      <span className="text-sm text-green-400">+5.2%</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-lg font-bold text-white">$98.47</span>
                      <span className="text-xs text-gray-400">10x</span>
                    </div>
                    <div className="text-xs text-gray-400 mt-1">Vol: 145.6M</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Main Trading Interface */}
            <div className="flex-1 flex flex-col">
              {/* Chart */}
              <div className="flex-1 bg-gray-900 border-b border-yellow-500/20">
                <div className="p-4">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-yellow-500">Price Chart</h3>
                    <div className="flex space-x-2">
                      {['1m', '5m', '15m', '1h', '4h', '1d'].map((timeframe) => (
                        <Button key={timeframe} variant="outline" size="sm">
                          {timeframe}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="w-full h-[400px] bg-black rounded-lg flex items-center justify-center">
                    <div className="text-center">
                      <BarChart3 className="w-16 h-16 text-gray-600 mx-auto mb-4" />
                      <p className="text-gray-400">Trading Chart</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Tabs */}
              <div className="bg-gray-900">
                <div className="flex border-b border-yellow-500/20">
                  {[
                    { id: 'trade', label: 'Order Entry', icon: <Target className="w-4 h-4" /> },
                    { id: 'positions', label: 'Positions', icon: <TrendingUp className="w-4 h-4" /> },
                    { id: 'orders', label: 'Orders', icon: <Activity className="w-4 h-4" /> },
                    { id: 'history', label: 'Trade History', icon: <History className="w-4 h-4" /> }
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      className="flex items-center space-x-2 px-6 py-3 text-yellow-500 border-b-2 border-yellow-500"
                    >
                      {tab.icon}
                      <span>{tab.label}</span>
                    </button>
                  ))}
                </div>
                <div className="p-6">
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Order Entry */}
                    <Card className="bg-gray-800 border-yellow-500/20 p-6">
                      <h3 className="text-lg font-bold text-yellow-500 mb-4">Place Order</h3>
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-2">
                          <Button className="bg-green-600 hover:bg-green-700">Buy</Button>
                          <Button variant="outline">Sell</Button>
                        </div>
                        <select className="w-full bg-gray-700 border border-gray-600 text-white px-3 py-2 rounded-lg">
                          <option>Market</option>
                          <option>Limit</option>
                          <option>Stop</option>
                        </select>
                        <div className="space-y-2">
                          <div className="bg-gray-700 border border-gray-600 text-white px-3 py-2 rounded-lg">Size</div>
                          <div className="bg-gray-700 border border-gray-600 text-white px-3 py-2 rounded-lg">Price</div>
                        </div>
                        <Button className="w-full bg-green-600 hover:bg-green-700 text-white">
                          <ArrowUp className="w-4 h-4 mr-2" />
                          Buy SOL
                        </Button>
                      </div>
                    </Card>

                    {/* Order Book */}
                    <Card className="bg-gray-800 border-yellow-500/20 p-6">
                      <h3 className="text-lg font-bold text-yellow-500 mb-4">Order Book</h3>
                      <div className="space-y-2">
                        <div className="grid grid-cols-3 gap-2 text-xs text-gray-400 font-semibold">
                          <span>Price</span>
                          <span className="text-right">Size</span>
                          <span className="text-right">Total</span>
                        </div>
                        {Array.from({length: 8}).map((_, i) => (
                          <div key={i} className="grid grid-cols-3 gap-2 text-sm">
                            <span className="text-red-400">$98.{50 + i}</span>
                            <span className="text-right text-white">1.{i}4</span>
                            <span className="text-right text-gray-400">$145</span>
                          </div>
                        ))}
                      </div>
                    </Card>

                    {/* Recent Trades */}
                    <Card className="bg-gray-800 border-yellow-500/20 p-6">
                      <h3 className="text-lg font-bold text-yellow-500 mb-4">Recent Trades</h3>
                      <div className="space-y-2">
                        <div className="grid grid-cols-3 gap-2 text-xs text-gray-400 font-semibold">
                          <span>Price</span>
                          <span className="text-right">Size</span>
                          <span className="text-right">Time</span>
                        </div>
                        {Array.from({length: 8}).map((_, i) => (
                          <div key={i} className="grid grid-cols-3 gap-2 text-sm">
                            <span className="text-green-400">$98.{47 + i}</span>
                            <span className="text-right text-white">2.{i}1</span>
                            <span className="text-right text-gray-400">12:3{i}</span>
                          </div>
                        ))}
                      </div>
                    </Card>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Header */}
      <div className="bg-gray-900 border-b border-yellow-500/20 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-6">
            <h1 className="text-2xl font-bold text-yellow-500">Advanced Trading</h1>
            {selectedPair && (
              <div className="flex items-center space-x-4">
                <div>
                  <div className="text-lg font-bold text-white">{selectedPair.symbol}</div>
                  <div className="text-sm text-gray-400">{selectedPair.baseAsset}/{selectedPair.quoteAsset}</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-white">${selectedPair.price.toFixed(2)}</div>
                  <div className={`text-sm ${selectedPair.change24h >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {selectedPair.change24h >= 0 ? '+' : ''}{selectedPair.change24h.toFixed(2)}%
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center space-x-4">
            <div className="text-right">
              <div className="text-sm text-gray-400">Available Balance</div>
              <div className="text-lg font-bold text-yellow-500">${tradingState.availableBalance.toFixed(2)}</div>
            </div>
            <div className="text-right">
              <div className="text-sm text-gray-400">Total PnL</div>
              <div className={`text-lg font-bold ${tradingState.totalPnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {tradingState.totalPnl >= 0 ? '+' : ''}${tradingState.totalPnl.toFixed(2)}
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setUi(prev => ({ ...prev, showSettingsModal: true }))}
            >
              <Settings className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>

      <div className="flex h-[calc(100vh-80px)]">
        {/* Trading Pairs Sidebar */}
        <div className="w-80 bg-gray-900 border-r border-yellow-500/20 p-4">
          <div className="mb-4">
            <h3 className="text-lg font-bold text-yellow-500 mb-3">Trading Pairs</h3>
            <Input
              type="text"
              placeholder="Search pairs..."
              className="bg-gray-800 border-gray-700 text-white mb-3"
            />
          </div>

          <div className="space-y-2">
            {tradingPairs.map((pair) => (
              <div
                key={pair.symbol}
                onClick={() => setSelectedPair(pair)}
                className={`p-3 rounded-lg cursor-pointer transition-colors ${
                  selectedPair?.symbol === pair.symbol 
                    ? 'bg-yellow-500/20 border border-yellow-500/40' 
                    : 'bg-gray-800 hover:bg-gray-700'
                }`}
              >
                <div className="flex justify-between items-start mb-1">
                  <span className="font-semibold text-white">{pair.symbol}</span>
                  <span className={`text-sm ${pair.change24h >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {pair.change24h >= 0 ? '+' : ''}{pair.change24h.toFixed(2)}%
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-lg font-bold text-white">${pair.price.toFixed(2)}</span>
                  <span className="text-xs text-gray-400">{pair.leverage}x</span>
                </div>
                <div className="text-xs text-gray-400 mt-1">
                  Vol: ${(pair.volume24h / 1000000).toFixed(1)}M
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Main Trading Interface */}
        <div className="flex-1 flex flex-col">
          {/* Chart */}
          <div className="flex-1 bg-gray-900 border-b border-yellow-500/20">
            <div className="p-4">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-4">
                  <h3 className="text-lg font-bold text-yellow-500">Price Chart</h3>
                  <div className="flex space-x-2">
                    {['1m', '5m', '15m', '1h', '4h', '1d'].map((timeframe) => (
                      <Button
                        key={timeframe}
                        variant={ui.chartTimeframe === timeframe ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setUi(prev => ({ ...prev, chartTimeframe: timeframe as any }))}
                      >
                        {timeframe}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <Button
                    variant={ui.showTechnicalIndicators ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setUi(prev => ({ ...prev, showTechnicalIndicators: !prev.showTechnicalIndicators }))}
                  >
                    <BarChart3 className="w-4 h-4" />
                  </Button>
                  <Button
                    variant={ui.soundEnabled ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setUi(prev => ({ ...prev, soundEnabled: !prev.soundEnabled }))}
                  >
                    {ui.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
              <div ref={chartContainerRef} className="w-full h-[400px] bg-black rounded-lg" />
            </div>
          </div>

          {/* Bottom Tabs */}
          <div className="bg-gray-900">
            <div className="flex border-b border-yellow-500/20">
              {[
                { id: 'trade', label: 'Order Entry', icon: <Target className="w-4 h-4" /> },
                { id: 'positions', label: 'Positions', icon: <TrendingUp className="w-4 h-4" /> },
                { id: 'orders', label: 'Orders', icon: <Activity className="w-4 h-4" /> },
                { id: 'history', label: 'Trade History', icon: <History className="w-4 h-4" /> }
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setUi(prev => ({ ...prev, selectedTab: tab.id as any }))}
                  className={`flex items-center space-x-2 px-6 py-3 transition-colors ${
                    ui.selectedTab === tab.id 
                      ? 'text-yellow-500 border-b-2 border-yellow-500' 
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            <div className="p-6">
              {ui.selectedTab === 'trade' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Order Entry */}
                  <Card className="bg-gray-800 border-yellow-500/20 p-6">
                    <h3 className="text-lg font-bold text-yellow-500 mb-4">Place Order</h3>
                    
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          variant={orderEntry.side === 'buy' ? 'default' : 'outline'}
                          onClick={() => setOrderEntry(prev => ({ ...prev, side: 'buy' }))}
                          className={orderEntry.side === 'buy' ? 'bg-green-600 hover:bg-green-700' : ''}
                        >
                          Buy
                        </Button>
                        <Button
                          variant={orderEntry.side === 'sell' ? 'default' : 'outline'}
                          onClick={() => setOrderEntry(prev => ({ ...prev, side: 'sell' }))}
                          className={orderEntry.side === 'sell' ? 'bg-red-600 hover:bg-red-700' : ''}
                        >
                          Sell
                        </Button>
                      </div>

                      <select
                        value={orderEntry.type}
                        onChange={(e) => setOrderEntry(prev => ({ ...prev, type: e.target.value as any }))}
                        className="w-full bg-gray-700 border border-gray-600 text-white px-3 py-2 rounded-lg focus:border-yellow-500 focus:outline-none"
                      >
                        <option value="market">Market</option>
                        <option value="limit">Limit</option>
                        <option value="stop">Stop</option>
                        <option value="take_profit">Take Profit</option>
                      </select>

                      <div>
                        <label className="block text-sm text-gray-400 mb-2">Size</label>
                        <Input
                          type="number"
                          value={orderEntry.size}
                          onChange={(e) => setOrderEntry(prev => ({ ...prev, size: e.target.value }))}
                          placeholder="0.00"
                          className="bg-gray-700 border-gray-600 text-white"
                        />
                      </div>

                      {orderEntry.type !== 'market' && (
                        <div>
                          <label className="block text-sm text-gray-400 mb-2">Price</label>
                          <Input
                            type="number"
                            value={orderEntry.price}
                            onChange={(e) => setOrderEntry(prev => ({ ...prev, price: e.target.value }))}
                            placeholder={selectedPair?.price.toFixed(2)}
                            className="bg-gray-700 border-gray-600 text-white"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-sm text-gray-400 mb-2">Leverage: {orderEntry.leverage}x</label>
                        <input
                          type="range"
                          min="1"
                          max={selectedPair?.leverage || 20}
                          value={orderEntry.leverage}
                          onChange={(e) => setOrderEntry(prev => ({ ...prev, leverage: parseInt(e.target.value) }))}
                          className="w-full"
                        />
                      </div>

                      <Button
                        onClick={handlePlaceOrder}
                        disabled={!orderEntry.size || tradingState.transactionPending}
                        className={`w-full ${
                          orderEntry.side === 'buy' 
                            ? 'bg-green-600 hover:bg-green-700' 
                            : 'bg-red-600 hover:bg-red-700'
                        } text-white`}
                      >
                        {tradingState.transactionPending ? (
                          <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                        ) : (
                          orderEntry.side === 'buy' ? <ArrowUp className="w-4 h-4 mr-2" /> : <ArrowDown className="w-4 h-4 mr-2" />
                        )}
                        {orderEntry.side === 'buy' ? 'Buy' : 'Sell'} {selectedPair?.baseAsset}
                      </Button>
                    </div>
                  </Card>

                  {/* Order Book */}
                  <Card className="bg-gray-800 border-yellow-500/20 p-6">
                    <h3 className="text-lg font-bold text-yellow-500 mb-4">Order Book</h3>
                    
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2 text-xs text-gray-400 font-semibold">
                        <span>Price</span>
                        <span className="text-right">Size</span>
                        <span className="text-right">Total</span>
                      </div>
                      
                      {/* Asks */}
                      <div className="space-y-1">
                        {orderBook.asks.slice(0, 10).reverse().map((ask, index) => (
                          <div key={index} className="grid grid-cols-3 gap-2 text-sm hover:bg-gray-700 p-1 rounded">
                            <span className="text-red-400">${ask.price.toFixed(2)}</span>
                            <span className="text-right text-white">{ask.size.toFixed(4)}</span>
                            <span className="text-right text-gray-400">${ask.total.toFixed(0)}</span>
                          </div>
                        ))}
                      </div>

                      {/* Spread */}
                      <div className="text-center text-yellow-500 font-semibold py-2 border-y border-gray-700">
                        Spread: ${(orderBook.asks[0]?.price - orderBook.bids[0]?.price || 0).toFixed(2)}
                      </div>

                      {/* Bids */}
                      <div className="space-y-1">
                        {orderBook.bids.slice(0, 10).map((bid, index) => (
                          <div key={index} className="grid grid-cols-3 gap-2 text-sm hover:bg-gray-700 p-1 rounded">
                            <span className="text-green-400">${bid.price.toFixed(2)}</span>
                            <span className="text-right text-white">{bid.size.toFixed(4)}</span>
                            <span className="text-right text-gray-400">${bid.total.toFixed(0)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </Card>

                  {/* Recent Trades */}
                  <Card className="bg-gray-800 border-yellow-500/20 p-6">
                    <h3 className="text-lg font-bold text-yellow-500 mb-4">Recent Trades</h3>
                    
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2 text-xs text-gray-400 font-semibold">
                        <span>Price</span>
                        <span className="text-right">Size</span>
                        <span className="text-right">Time</span>
                      </div>
                      
                      {recentTrades.slice(0, 15).map((trade, index) => (
                        <div key={trade.id} className="grid grid-cols-3 gap-2 text-sm hover:bg-gray-700 p-1 rounded">
                          <span className={trade.side === 'buy' ? 'text-green-400' : 'text-red-400'}>
                            ${trade.price.toFixed(2)}
                          </span>
                          <span className="text-right text-white">{trade.size.toFixed(4)}</span>
                          <span className="text-right text-gray-400">
                            {trade.timestamp.toLocaleTimeString().slice(0, 5)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </Card>
                </div>
              )}

              {ui.selectedTab === 'positions' && (
                <div className="space-y-4">
                  {positions.length === 0 ? (
                    <div className="text-center py-8 text-gray-400">
                      No open positions
                    </div>
                  ) : (
                    positions.map((position) => (
                      <Card key={position.id} className="bg-gray-800 border-yellow-500/20 p-4">
                        <div className="grid grid-cols-7 gap-4 items-center">
                          <div>
                            <div className="font-semibold text-white">{position.symbol}</div>
                            <div className={`text-sm ${position.side === 'long' ? 'text-green-400' : 'text-red-400'}`}>
                              {position.side.toUpperCase()} {position.leverage}x
                            </div>
                          </div>
                          <div>
                            <div className="text-sm text-gray-400">Size</div>
                            <div className="text-white">{position.size.toFixed(4)}</div>
                          </div>
                          <div>
                            <div className="text-sm text-gray-400">Entry Price</div>
                            <div className="text-white">${position.entryPrice.toFixed(2)}</div>
                          </div>
                          <div>
                            <div className="text-sm text-gray-400">Mark Price</div>
                            <div className="text-white">${position.markPrice.toFixed(2)}</div>
                          </div>
                          <div>
                            <div className="text-sm text-gray-400">PnL</div>
                            <div className={`${position.unrealizedPnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                              {position.unrealizedPnl >= 0 ? '+' : ''}${position.unrealizedPnl.toFixed(2)}
                            </div>
                          </div>
                          <div>
                            <div className="text-sm text-gray-400">Liq. Price</div>
                            <div className="text-red-400">${position.liquidationPrice.toFixed(2)}</div>
                          </div>
                          <div>
                            <Button
                              onClick={() => handleClosePosition(position.id)}
                              size="sm"
                              className="bg-red-600 hover:bg-red-700 text-white"
                              disabled={tradingState.transactionPending}
                            >
                              Close
                            </Button>
                          </div>
                        </div>
                      </Card>
                    ))
                  )}
                </div>
              )}

              {ui.selectedTab === 'orders' && (
                <div className="space-y-4">
                  {orders.length === 0 ? (
                    <div className="text-center py-8 text-gray-400">
                      No open orders
                    </div>
                  ) : (
                    orders.map((order) => (
                      <Card key={order.id} className="bg-gray-800 border-yellow-500/20 p-4">
                        <div className="grid grid-cols-6 gap-4 items-center">
                          <div>
                            <div className="font-semibold text-white">{order.symbol}</div>
                            <div className={`text-sm ${order.side === 'buy' ? 'text-green-400' : 'text-red-400'}`}>
                              {order.side.toUpperCase()}
                            </div>
                          </div>
                          <div>
                            <div className="text-sm text-gray-400">Type</div>
                            <div className="text-white capitalize">{order.type}</div>
                          </div>
                          <div>
                            <div className="text-sm text-gray-400">Size</div>
                            <div className="text-white">{order.size.toFixed(4)}</div>
                          </div>
                          <div>
                            <div className="text-sm text-gray-400">Price</div>
                            <div className="text-white">
                              {order.price ? `$${order.price.toFixed(2)}` : 'Market'}
                            </div>
                          </div>
                          <div>
                            <div className="text-sm text-gray-400">Status</div>
                            <div className={`text-sm capitalize ${
                              order.status === 'filled' ? 'text-green-400' :
                              order.status === 'pending' ? 'text-yellow-400' :
                              order.status === 'cancelled' ? 'text-gray-400' : 'text-red-400'
                            }`}>
                              {order.status}
                            </div>
                          </div>
                          <div>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={order.status !== 'pending' || tradingState.transactionPending}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      </Card>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EnhancedTradingPage;