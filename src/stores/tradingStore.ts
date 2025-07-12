import { create } from 'zustand';
import { TradingPair, OrderBook, Trade, Position, Order, AccountInfo, Candle } from '../services/HyperliquidService';

interface TradingState {
  // Market data
  tradingPairs: TradingPair[];
  selectedPair: TradingPair | null;
  orderBook: OrderBook | null;
  recentTrades: Trade[];
  candles: Candle[];
  
  // Chart settings
  chartInterval: string;
  chartType: 'heikin-ashi' | 'candlestick';
  
  // Account data
  accountInfo: AccountInfo | null;
  positions: Position[];
  orders: Order[];
  
  // Trading form
  orderSide: 'buy' | 'sell';
  orderType: 'market' | 'limit' | 'stop';
  orderQuantity: string;
  orderPrice: string;
  orderStopPrice: string;
  leverage: number;
  takeProfitPrice: string;
  stopLossPrice: string;
  
  // UI state
  isConnected: boolean;
  isLoading: boolean;
  error: string | null;
  
  // Actions
  setTradingPairs: (pairs: TradingPair[]) => void;
  setSelectedPair: (pair: TradingPair) => void;
  setOrderBook: (orderBook: OrderBook) => void;
  setRecentTrades: (trades: Trade[]) => void;
  setCandles: (candles: Candle[]) => void;
  setChartInterval: (interval: string) => void;
  setChartType: (type: 'heikin-ashi' | 'candlestick') => void;
  setAccountInfo: (info: AccountInfo) => void;
  setPositions: (positions: Position[]) => void;
  setOrders: (orders: Order[]) => void;
  setOrderSide: (side: 'buy' | 'sell') => void;
  setOrderType: (type: 'market' | 'limit' | 'stop') => void;
  setOrderQuantity: (quantity: string) => void;
  setOrderPrice: (price: string) => void;
  setOrderStopPrice: (price: string) => void;
  setLeverage: (leverage: number) => void;
  setTakeProfitPrice: (price: string) => void;
  setStopLossPrice: (price: string) => void;
  setIsConnected: (connected: boolean) => void;
  setIsLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  resetOrderForm: () => void;
}

export const useTradingStore = create<TradingState>((set) => ({
  // Initial state
  tradingPairs: [],
  selectedPair: null,
  orderBook: null,
  recentTrades: [],
  candles: [],
  
  chartInterval: '1m',
  chartType: 'heikin-ashi',
  
  accountInfo: null,
  positions: [],
  orders: [],
  
  orderSide: 'buy',
  orderType: 'market',
  orderQuantity: '',
  orderPrice: '',
  orderStopPrice: '',
  leverage: 1,
  takeProfitPrice: '',
  stopLossPrice: '',
  
  isConnected: false,
  isLoading: false,
  error: null,
  
  // Actions
  setTradingPairs: (pairs) => set({ tradingPairs: pairs }),
  setSelectedPair: (pair) => set({ selectedPair: pair }),
  setOrderBook: (orderBook) => set({ orderBook }),
  setRecentTrades: (trades) => set({ recentTrades: trades }),
  setCandles: (candles) => set({ candles }),
  setChartInterval: (interval) => set({ chartInterval: interval }),
  setChartType: (type) => set({ chartType: type }),
  setAccountInfo: (info) => set({ accountInfo: info }),
  setPositions: (positions) => set({ positions }),
  setOrders: (orders) => set({ orders }),
  setOrderSide: (side) => set({ orderSide: side }),
  setOrderType: (type) => set({ orderType: type }),
  setOrderQuantity: (quantity) => set({ orderQuantity: quantity }),
  setOrderPrice: (price) => set({ orderPrice: price }),
  setOrderStopPrice: (price) => set({ orderStopPrice: price }),
  setLeverage: (leverage) => set({ leverage }),
  setTakeProfitPrice: (price) => set({ takeProfitPrice: price }),
  setStopLossPrice: (price) => set({ stopLossPrice: price }),
  setIsConnected: (connected) => set({ isConnected: connected }),
  setIsLoading: (loading) => set({ isLoading: loading }),
  setError: (error) => set({ error }),
  resetOrderForm: () => set({
    orderQuantity: '',
    orderPrice: '',
    orderStopPrice: '',
    takeProfitPrice: '',
    stopLossPrice: ''
  })
}));