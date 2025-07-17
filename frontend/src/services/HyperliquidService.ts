// Hyperliquid API Integration Service
import SecurityMiddleware, { SecurityContext } from './security/SecurityMiddleware';
import SOC2ComplianceManager from './security/SOC2ComplianceManager';
import SecureSessionManager from './secure/SecureSessionManager.browser';

export interface TradingPair {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  price: number;
  change24h: number;
  volume24h: number;
  fundingRate: number;
  openInterest: number;
  maxLeverage: number;
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
  total: number;
}

export interface OrderBook {
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  lastUpdate: number;
}

export interface Trade {
  id: string;
  price: number;
  quantity: number;
  side: 'buy' | 'sell';
  timestamp: number;
}

export interface Candle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface HeikinAshiCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface Position {
  symbol: string;
  side: 'long' | 'short';
  size: number;
  entryPrice: number;
  markPrice: number;
  pnl: number;
  pnlPercent: number;
  margin: number;
  liquidationPrice: number;
  leverage: number;
}

export interface Order {
  id: string;
  symbol: string;
  side: 'buy' | 'sell';
  type: 'market' | 'limit' | 'stop';
  quantity: number;
  price?: number;
  stopPrice?: number;
  status: 'pending' | 'filled' | 'cancelled' | 'rejected';
  timestamp: number;
  filled: number;
  remaining: number;
}

export interface AccountInfo {
  totalBalance: number;
  availableBalance: number;
  usedMargin: number;
  unrealizedPnl: number;
  totalEquity: number;
  marginRatio: number;
}

class HyperliquidService {
  private baseUrl = 'https://api.hyperliquid.xyz';
  private wsUrl = 'wss://api.hyperliquid.xyz/ws';
  private ws: WebSocket | null = null;
  private subscriptions: Map<string, (data: any) => void> = new Map();
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  
  // Wallet-based authentication (no session tokens)
  private walletAddress: string | null = null;
  private nonce: number = Date.now();
  
  // Security components
  private securityMiddleware: SecurityMiddleware;
  private complianceManager: SOC2ComplianceManager;
  private sessionManager: SecureSessionManager;

  constructor() {
    this.securityMiddleware = SecurityMiddleware.getInstance();
    this.complianceManager = SOC2ComplianceManager.getInstance();
    this.sessionManager = SecureSessionManager.getInstance();
  }

  // Initialize connection with wallet
  async initialize(walletAddress: string): Promise<void> {
    this.walletAddress = walletAddress;
    await this.connectWebSocket();
  }

  // Generate nonce for request signing (per Hyperliquid docs)
  private generateNonce(): number {
    this.nonce = Date.now();
    return this.nonce;
  }

  // Sign action for Hyperliquid API (per docs)
  private async signAction(action: any, wallet: any): Promise<any> {
    const nonce = this.generateNonce();
    const actionWithNonce = {
      ...action,
      nonce
    };
    
    // This would integrate with actual wallet signing
    // For now, return the action with nonce
    return actionWithNonce;
  }

  // WebSocket connection management
  private async connectWebSocket(): Promise<void> {
    if (this.ws) {
      this.ws.close();
    }

    this.ws = new WebSocket(this.wsUrl);
    
    this.ws.onopen = () => {
      console.log('Hyperliquid WebSocket connected');
      this.reconnectAttempts = 0;
      
      // No authentication needed for WebSocket per Hyperliquid docs
      // Public market data is accessible without auth
    };

    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        this.handleWebSocketMessage(data);
      } catch (error) {
        console.error('WebSocket message parse error:', error);
      }
    };

    this.ws.onclose = () => {
      console.log('Hyperliquid WebSocket disconnected');
      this.attemptReconnect();
    };

    this.ws.onerror = (error) => {
      console.error('WebSocket error:', error);
    };
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      const delay = Math.pow(2, this.reconnectAttempts) * 1000; // Exponential backoff
      
      setTimeout(() => {
        console.log(`Reconnecting... Attempt ${this.reconnectAttempts}`);
        this.connectWebSocket();
      }, delay);
    }
  }

  private handleWebSocketMessage(data: any): void {
    const { channel, data: messageData } = data;
    
    if (this.subscriptions.has(channel)) {
      const callback = this.subscriptions.get(channel);
      callback?.(messageData);
    }
  }

  // Subscribe to WebSocket channels
  subscribe(channel: string, callback: (data: any) => void): void {
    this.subscriptions.set(channel, callback);
    
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        method: 'subscribe',
        params: { channel }
      }));
    }
  }

  unsubscribe(channel: string): void {
    this.subscriptions.delete(channel);
    
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        method: 'unsubscribe',
        params: { channel }
      }));
    }
  }

  // Get trading pairs
  async getTradingPairs(): Promise<TradingPair[]> {
    const response = await fetch(`${this.baseUrl}/v1/info`);
    if (!response.ok) throw new Error('Failed to fetch trading pairs');
    
    const data = await response.json();
    return data.universe.map((pair: any) => ({
      symbol: pair.name,
      baseAsset: pair.name.split('-')[0],
      quoteAsset: 'USD',
      price: parseFloat(pair.markPx),
      change24h: parseFloat(pair.dayNtlVlm),
      volume24h: parseFloat(pair.dayNtlVlm),
      fundingRate: parseFloat(pair.funding),
      openInterest: parseFloat(pair.openInterest),
      maxLeverage: pair.maxLeverage
    }));
  }

  // Get OHLC data for charts
  async getCandles(symbol: string, interval: string, limit: number = 1000): Promise<Candle[]> {
    const response = await fetch(`${this.baseUrl}/v1/candlestick`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coin: symbol.replace('-PERP', ''),
        interval,
        startTime: Date.now() - (limit * this.getIntervalMs(interval))
      })
    });
    
    if (!response.ok) throw new Error('Failed to fetch candles');
    
    const data = await response.json();
    return data.map((candle: any) => ({
      timestamp: candle.t,
      open: parseFloat(candle.o),
      high: parseFloat(candle.h),
      low: parseFloat(candle.l),
      close: parseFloat(candle.c),
      volume: parseFloat(candle.v)
    }));
  }

  // Convert regular candles to Heikin Ashi
  computeHeikinAshi(candles: Candle[]): HeikinAshiCandle[] {
    if (candles.length === 0) return [];
    
    const result: HeikinAshiCandle[] = [];
    let prevClose = (candles[0].open + candles[0].close + candles[0].high + candles[0].low) / 4;
    let prevOpen = candles[0].open;

    candles.forEach((candle, i) => {
      const haClose = (candle.open + candle.close + candle.high + candle.low) / 4;
      const haOpen = i === 0 ? candle.open : (prevOpen + prevClose) / 2;
      const haHigh = Math.max(candle.high, haOpen, haClose);
      const haLow = Math.min(candle.low, haOpen, haClose);

      result.push({
        time: candle.timestamp / 1000, // TradingView expects seconds
        open: haOpen,
        high: haHigh,
        low: haLow,
        close: haClose
      });
      
      prevOpen = haOpen;
      prevClose = haClose;
    });

    return result;
  }

  // Get order book
  async getOrderBook(symbol: string): Promise<OrderBook> {
    const response = await fetch(`${this.baseUrl}/v1/l2Book`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ coin: symbol.replace('-PERP', '') })
    });
    
    if (!response.ok) throw new Error('Failed to fetch order book');
    
    const data = await response.json();
    
    const processLevels = (levels: any[]): OrderBookLevel[] => {
      let total = 0;
      return levels.map(([price, quantity]) => {
        total += parseFloat(quantity);
        return {
          price: parseFloat(price),
          quantity: parseFloat(quantity),
          total
        };
      });
    };

    return {
      bids: processLevels(data.levels.slice(0, 25).reverse()),
      asks: processLevels(data.levels.slice(25, 50)),
      lastUpdate: Date.now()
    };
  }

  // Get recent trades
  async getRecentTrades(symbol: string): Promise<Trade[]> {
    const response = await fetch(`${this.baseUrl}/v1/trades`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ coin: symbol.replace('-PERP', '') })
    });
    
    if (!response.ok) throw new Error('Failed to fetch trades');
    
    const data = await response.json();
    return data.slice(0, 50).map((trade: any, index: number) => ({
      id: `${trade.time}-${index}`,
      price: parseFloat(trade.px),
      quantity: parseFloat(trade.sz),
      side: trade.side.toLowerCase() as 'buy' | 'sell',
      timestamp: trade.time
    }));
  }

  // Get account information
  async getAccountInfo(): Promise<AccountInfo> {
    if (!this.walletAddress) throw new Error('Wallet not connected');
    
    const response = await fetch(`${this.baseUrl}/info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        type: 'clearinghouseState',
        user: this.walletAddress 
      })
    });
    
    if (!response.ok) throw new Error('Failed to fetch account info');
    
    const data = await response.json();
    const marginSummary = data.marginSummary;
    
    return {
      totalBalance: parseFloat(marginSummary.accountValue),
      availableBalance: parseFloat(marginSummary.totalMarginUsed),
      usedMargin: parseFloat(marginSummary.totalMarginUsed),
      unrealizedPnl: parseFloat(marginSummary.totalNtlPos),
      totalEquity: parseFloat(marginSummary.accountValue),
      marginRatio: parseFloat(marginSummary.marginUsed) / parseFloat(marginSummary.accountValue)
    };
  }

  // Get positions
  async getPositions(): Promise<Position[]> {
    if (!this.walletAddress) throw new Error('Wallet not connected');
    
    const response = await fetch(`${this.baseUrl}/info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        type: 'clearinghouseState',
        user: this.walletAddress 
      })
    });
    
    if (!response.ok) throw new Error('Failed to fetch positions');
    
    const data = await response.json();
    
    return data.assetPositions
      .filter((pos: any) => parseFloat(pos.position.szi) !== 0)
      .map((pos: any) => ({
        symbol: `${pos.position.coin}-PERP`,
        side: parseFloat(pos.position.szi) > 0 ? 'long' : 'short',
        size: Math.abs(parseFloat(pos.position.szi)),
        entryPrice: parseFloat(pos.position.entryPx),
        markPrice: parseFloat(pos.markPx),
        pnl: parseFloat(pos.unrealizedPnl),
        pnlPercent: (parseFloat(pos.unrealizedPnl) / parseFloat(pos.position.entryPx)) * 100,
        margin: parseFloat(pos.marginUsed),
        liquidationPrice: parseFloat(pos.liquidationPx),
        leverage: parseFloat(pos.leverage)
      }));
  }

  // Get orders
  async getOrders(): Promise<Order[]> {
    if (!this.walletAddress) throw new Error('Wallet not connected');
    
    const response = await fetch(`${this.baseUrl}/info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        type: 'openOrders',
        user: this.walletAddress 
      })
    });
    
    if (!response.ok) throw new Error('Failed to fetch orders');
    
    const data = await response.json();
    
    return data.map((order: any) => ({
      id: order.oid.toString(),
      symbol: `${order.coin}-PERP`,
      side: order.side.toLowerCase() as 'buy' | 'sell',
      type: order.orderType.toLowerCase() as 'market' | 'limit' | 'stop',
      quantity: parseFloat(order.sz),
      price: parseFloat(order.limitPx),
      stopPrice: parseFloat(order.triggerPx),
      status: 'pending',
      timestamp: order.timestamp,
      filled: parseFloat(order.sz) - parseFloat(order.remainingSize),
      remaining: parseFloat(order.remainingSize)
    }));
  }

  // Place order
  async placeOrder(
    symbol: string,
    side: 'buy' | 'sell',
    type: 'market' | 'limit' | 'stop',
    quantity: number,
    price?: number,
    stopPrice?: number,
    leverage?: number,
    wallet?: any
  ): Promise<{ orderId: string; status: string }> {
    if (!this.walletAddress || !wallet) throw new Error('Wallet not connected');
    
    const orderData = {
      coin: symbol.replace('-PERP', ''),
      is_buy: side === 'buy',
      sz: quantity,
      limit_px: price,
      order_type: { limit: price ? { tif: 'Gtc' } : { tif: 'Ioc' } },
      reduce_only: false
    };

    const action = {
      type: 'order',
      orders: [orderData]
    };

    // Sign the action with wallet (per Hyperliquid docs)
    const signedAction = await this.signAction(action, wallet);

    const response = await fetch(`${this.baseUrl}/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(signedAction)
    });
    
    if (!response.ok) throw new Error('Failed to place order');
    
    const data = await response.json();
    return {
      orderId: data.response.data.statuses[0].resting?.oid?.toString() || 'market',
      status: data.response.data.statuses[0].filled ? 'filled' : 'pending'
    };
  }

  // Cancel order
  async cancelOrder(orderId: string, wallet: any): Promise<boolean> {
    if (!this.walletAddress || !wallet) throw new Error('Wallet not connected');
    
    const action = {
      type: 'cancel',
      cancels: [{ oid: parseInt(orderId) }]
    };

    // Sign the action with wallet (per Hyperliquid docs)
    const signedAction = await this.signAction(action, wallet);
    
    const response = await fetch(`${this.baseUrl}/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(signedAction)
    });
    
    return response.ok;
  }

  // Utility functions
  private getIntervalMs(interval: string): number {
    const intervals: { [key: string]: number } = {
      '1m': 60 * 1000,
      '5m': 5 * 60 * 1000,
      '15m': 15 * 60 * 1000,
      '1h': 60 * 60 * 1000,
      '4h': 4 * 60 * 60 * 1000,
      '1d': 24 * 60 * 60 * 1000
    };
    return intervals[interval] || 60 * 1000;
  }

  // Disconnect
  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.subscriptions.clear();
    this.walletAddress = null;
  }
}

export const hyperliquidService = new HyperliquidService();