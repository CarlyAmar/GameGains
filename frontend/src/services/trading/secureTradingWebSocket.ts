export interface TradingWebSocketMessage {
  type: 'auth' | 'subscribe' | 'unsubscribe' | 'orderbook' | 'trades' | 'prices' | 'user_orders' | 'user_fills' | 'positions' | 'balance' | 'error' | 'heartbeat';
  channel?: string;
  coin?: string;
  data?: any;
  timestamp: number;
  sequence?: number;
  signature?: string;
}

export interface OrderBookData {
  coin: string;
  levels: Array<[string, string]>; // [price, size]
  side: 'bid' | 'ask';
  timestamp: number;
  sequence: number;
}

export interface TradeData {
  coin: string;
  px: string;
  sz: string;
  side: 'A' | 'B'; // Ask/Bid (sell/buy)
  time: number;
  tid: number;
}

export interface PriceData {
  coin: string;
  mark_px: string;
  mid_px: string;
  funding: string;
  open_interest: string;
  timestamp: number;
}

export interface UserOrderData {
  coin: string;
  side: 'A' | 'B';
  sz: string;
  px: string;
  oid: number;
  cloid?: string;
  timestamp: number;
  status: 'open' | 'filled' | 'cancelled' | 'rejected';
}

export interface UserFillData {
  coin: string;
  px: string;
  sz: string;
  side: 'A' | 'B';
  time: number;
  oid: number;
  crossed: boolean;
  fee: string;
}

export interface PositionData {
  coin: string;
  szi: string;
  entryPx?: string;
  unrealizedPnl: string;
  marginUsed: string;
  leverage: number;
  liquidationPx?: string;
}

export interface BalanceData {
  coin: string;
  hold: string;
  total: string;
  available: string;
}

export interface SecureWebSocketCallbacks {
  onConnect?: () => void;
  onDisconnect?: (reason: string) => void;
  onAuthenticated?: () => void;
  onOrderBook?: (data: OrderBookData) => void;
  onTrades?: (data: TradeData[]) => void;
  onPrices?: (data: PriceData[]) => void;
  onUserOrders?: (data: UserOrderData[]) => void;
  onUserFills?: (data: UserFillData[]) => void;
  onPositions?: (data: PositionData[]) => void;
  onBalance?: (data: BalanceData[]) => void;
  onError?: (error: string) => void;
}

export interface WebSocketConfig {
  url: string;
  sessionToken: string;
  maxReconnectAttempts: number;
  reconnectInterval: number;
  heartbeatInterval: number;
  messageTimeout: number;
  enableCompression: boolean;
  rateLimitPerSecond: number;
}

export class SecureTradingWebSocket {
  private ws: WebSocket | null = null;
  private config: WebSocketConfig;
  private callbacks: SecureWebSocketCallbacks = {};
  
  private isAuthenticated = false;
  private reconnectAttempts = 0;
  private lastHeartbeat = 0;
  private messageSequence = 0;
  private expectedSequence = 0;
  private messageBuffer: TradingWebSocketMessage[] = [];
  
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private reconnectTimeout: NodeJS.Timeout | null = null;
  private messageTimeoutMap = new Map<number, NodeJS.Timeout>();
  private rateLimitQueue: number[] = [];
  
  private isManualDisconnect = false;
  private connectionStartTime = 0;
  private totalMessagesReceived = 0;
  private totalBytesReceived = 0;
  
  private subscriptions = new Set<string>();
  private pendingSubscriptions = new Set<string>();

  constructor(config: WebSocketConfig) {
    this.config = {
      maxReconnectAttempts: 5,
      reconnectInterval: 5000,
      heartbeatInterval: 30000,
      messageTimeout: 10000,
      enableCompression: true,
      rateLimitPerSecond: 20,
      ...config
    };
  }

  connect(callbacks: SecureWebSocketCallbacks): void {
    this.callbacks = callbacks;
    this.isManualDisconnect = false;
    this.createConnection();
  }

  private createConnection(): void {
    try {
      this.connectionStartTime = Date.now();
      console.log(`🔌 Connecting to secure trading WebSocket: ${this.config.url}`);
      
      // In production, this would create actual WebSocket connection
      this.simulateSecureConnection();
    } catch (error) {
      console.error('WebSocket connection failed:', error);
      this.handleReconnect(`Connection failed: ${error}`);
    }
  }

  private simulateSecureConnection(): void {
    // Simulate connection establishment
    setTimeout(() => {
      console.log('✅ Secure trading WebSocket connected');
      this.reconnectAttempts = 0;
      this.callbacks.onConnect?.();
      this.authenticate();
      this.startHeartbeat();
      this.simulateDataFlow();
    }, 1000);
  }

  private authenticate(): void {
    console.log('🔐 Authenticating trading session...');
    
    const authMessage: TradingWebSocketMessage = {
      type: 'auth',
      data: {
        sessionToken: this.config.sessionToken,
        timestamp: Date.now(),
        version: '1.0'
      },
      timestamp: Date.now(),
      sequence: this.getNextSequence()
    };

    // Add signature for message authentication
    authMessage.signature = this.signMessage(authMessage);
    
    setTimeout(() => {
      this.isAuthenticated = true;
      console.log('✅ Trading session authenticated');
      this.callbacks.onAuthenticated?.();
      this.resubscribeAll();
    }, 500);
  }

  private signMessage(message: TradingWebSocketMessage): string {
    // In production, sign with session secret
    const payload = JSON.stringify({
      type: message.type,
      data: message.data,
      timestamp: message.timestamp,
      sequence: message.sequence
    });
    
    // Simplified signing - use proper HMAC in production
    return Buffer.from(payload).toString('base64').slice(0, 32);
  }

  private verifyMessage(message: TradingWebSocketMessage): boolean {
    if (!message.signature) {
      return false;
    }
    
    // Verify message signature and sequence
    const expectedSignature = this.signMessage(message);
    const isValidSignature = message.signature === expectedSignature;
    const isValidSequence = message.sequence === undefined || message.sequence >= this.expectedSequence;
    
    if (message.sequence !== undefined) {
      this.expectedSequence = message.sequence + 1;
    }
    
    return isValidSignature && isValidSequence;
  }

  private getNextSequence(): number {
    return ++this.messageSequence;
  }

  private enforceRateLimit(): boolean {
    const now = Date.now();
    
    // Remove old timestamps
    this.rateLimitQueue = this.rateLimitQueue.filter(timestamp => 
      now - timestamp < 1000
    );
    
    if (this.rateLimitQueue.length >= this.config.rateLimitPerSecond) {
      console.warn('Rate limit exceeded, throttling messages');
      return false;
    }
    
    this.rateLimitQueue.push(now);
    return true;
  }

  private sendMessage(message: TradingWebSocketMessage): boolean {
    if (!this.enforceRateLimit()) {
      return false;
    }

    if (!this.isAuthenticated && message.type !== 'auth') {
      console.error('Cannot send message: not authenticated');
      return false;
    }

    // Add sequence and signature
    message.sequence = this.getNextSequence();
    message.signature = this.signMessage(message);
    
    console.log(`📤 Sending ${message.type} message:`, message);
    
    // Set message timeout
    if (message.sequence) {
      const timeout = setTimeout(() => {
        console.warn(`Message timeout: ${message.type} (seq: ${message.sequence})`);
        this.messageTimeoutMap.delete(message.sequence!);
      }, this.config.messageTimeout);
      
      this.messageTimeoutMap.set(message.sequence, timeout);
    }
    
    return true;
  }

  // Subscribe to market data
  subscribe(channel: string, coin?: string): boolean {
    const subscription = coin ? `${channel}:${coin}` : channel;
    
    if (this.subscriptions.has(subscription)) {
      console.log(`Already subscribed to ${subscription}`);
      return true;
    }

    const message: TradingWebSocketMessage = {
      type: 'subscribe',
      channel,
      coin,
      timestamp: Date.now()
    };

    if (this.sendMessage(message)) {
      this.pendingSubscriptions.add(subscription);
      console.log(`📡 Subscribing to ${subscription}`);
      return true;
    }
    
    return false;
  }

  // Unsubscribe from market data
  unsubscribe(channel: string, coin?: string): boolean {
    const subscription = coin ? `${channel}:${coin}` : channel;
    
    if (!this.subscriptions.has(subscription)) {
      console.log(`Not subscribed to ${subscription}`);
      return true;
    }

    const message: TradingWebSocketMessage = {
      type: 'unsubscribe',
      channel,
      coin,
      timestamp: Date.now()
    };

    if (this.sendMessage(message)) {
      this.subscriptions.delete(subscription);
      console.log(`📡 Unsubscribing from ${subscription}`);
      return true;
    }
    
    return false;
  }

  private resubscribeAll(): void {
    // Resubscribe to all previous subscriptions after reconnection
    const subscriptionsToRestore = Array.from(this.subscriptions);
    this.subscriptions.clear();
    
    for (const subscription of subscriptionsToRestore) {
      const [channel, coin] = subscription.split(':');
      this.subscribe(channel, coin);
    }
  }

  private handleMessage(message: TradingWebSocketMessage): void {
    this.totalMessagesReceived++;
    this.totalBytesReceived += JSON.stringify(message).length;
    
    // Verify message integrity
    if (!this.verifyMessage(message)) {
      console.error('Message verification failed:', message);
      this.callbacks.onError?.('Message verification failed');
      return;
    }

    // Clear message timeout if applicable
    if (message.sequence && this.messageTimeoutMap.has(message.sequence)) {
      clearTimeout(this.messageTimeoutMap.get(message.sequence)!);
      this.messageTimeoutMap.delete(message.sequence);
    }

    // Handle different message types
    switch (message.type) {
      case 'heartbeat':
        this.lastHeartbeat = Date.now();
        break;
        
      case 'orderbook':
        this.callbacks.onOrderBook?.(message.data as OrderBookData);
        break;
        
      case 'trades':
        this.callbacks.onTrades?.(message.data as TradeData[]);
        break;
        
      case 'prices':
        this.callbacks.onPrices?.(message.data as PriceData[]);
        break;
        
      case 'user_orders':
        this.callbacks.onUserOrders?.(message.data as UserOrderData[]);
        break;
        
      case 'user_fills':
        this.callbacks.onUserFills?.(message.data as UserFillData[]);
        break;
        
      case 'positions':
        this.callbacks.onPositions?.(message.data as PositionData[]);
        break;
        
      case 'balance':
        this.callbacks.onBalance?.(message.data as BalanceData[]);
        break;
        
      case 'error':
        console.error('Server error:', message.data);
        this.callbacks.onError?.(message.data.error || 'Unknown server error');
        break;
        
      default:
        console.log('Unknown message type:', message.type);
    }
  }

  private simulateDataFlow(): void {
    // Simulate real-time trading data
    this.simulateOrderBookUpdates();
    this.simulateTradeData();
    this.simulatePriceUpdates();
    this.simulateUserData();
  }

  private simulateOrderBookUpdates(): void {
    setInterval(() => {
      if (!this.isAuthenticated) return;
      
      const coins = ['BTC', 'ETH', 'SOL', 'AVAX'];
      const coin = coins[Math.floor(Math.random() * coins.length)];
      
      const orderBookData: OrderBookData = {
        coin,
        levels: this.generateOrderBookLevels(),
        side: Math.random() > 0.5 ? 'bid' : 'ask',
        timestamp: Date.now(),
        sequence: this.getNextSequence()
      };

      const message: TradingWebSocketMessage = {
        type: 'orderbook',
        data: orderBookData,
        timestamp: Date.now(),
        sequence: orderBookData.sequence
      };

      this.handleMessage(message);
    }, 1000); // Every second
  }

  private simulateTradeData(): void {
    setInterval(() => {
      if (!this.isAuthenticated) return;
      
      const coins = ['BTC', 'ETH', 'SOL', 'AVAX'];
      const trades: TradeData[] = [];
      
      for (let i = 0; i < Math.floor(Math.random() * 5) + 1; i++) {
        const coin = coins[Math.floor(Math.random() * coins.length)];
        trades.push({
          coin,
          px: (Math.random() * 100000 + 1000).toFixed(2),
          sz: (Math.random() * 10).toFixed(4),
          side: Math.random() > 0.5 ? 'A' : 'B',
          time: Date.now(),
          tid: Math.floor(Math.random() * 1000000)
        });
      }

      const message: TradingWebSocketMessage = {
        type: 'trades',
        data: trades,
        timestamp: Date.now(),
        sequence: this.getNextSequence()
      };

      this.handleMessage(message);
    }, 2000); // Every 2 seconds
  }

  private simulatePriceUpdates(): void {
    setInterval(() => {
      if (!this.isAuthenticated) return;
      
      const priceData: PriceData[] = [
        {
          coin: 'BTC',
          mark_px: (Math.random() * 10000 + 40000).toFixed(2),
          mid_px: (Math.random() * 10000 + 40000).toFixed(2),
          funding: (Math.random() * 0.001).toFixed(6),
          open_interest: (Math.random() * 1000000).toFixed(0),
          timestamp: Date.now()
        },
        {
          coin: 'ETH',
          mark_px: (Math.random() * 1000 + 2000).toFixed(2),
          mid_px: (Math.random() * 1000 + 2000).toFixed(2),
          funding: (Math.random() * 0.001).toFixed(6),
          open_interest: (Math.random() * 500000).toFixed(0),
          timestamp: Date.now()
        }
      ];

      const message: TradingWebSocketMessage = {
        type: 'prices',
        data: priceData,
        timestamp: Date.now(),
        sequence: this.getNextSequence()
      };

      this.handleMessage(message);
    }, 5000); // Every 5 seconds
  }

  private simulateUserData(): void {
    // Simulate user orders, fills, positions, and balance updates
    setInterval(() => {
      if (!this.isAuthenticated) return;
      
      // Simulate position updates
      const positions: PositionData[] = [
        {
          coin: 'BTC',
          szi: (Math.random() * 2 - 1).toFixed(4), // Random position size
          entryPx: (Math.random() * 10000 + 40000).toFixed(2),
          unrealizedPnl: (Math.random() * 1000 - 500).toFixed(2),
          marginUsed: (Math.random() * 5000).toFixed(2),
          leverage: Math.floor(Math.random() * 10) + 1,
          liquidationPx: (Math.random() * 5000 + 35000).toFixed(2)
        }
      ];

      const positionMessage: TradingWebSocketMessage = {
        type: 'positions',
        data: positions,
        timestamp: Date.now(),
        sequence: this.getNextSequence()
      };

      this.handleMessage(positionMessage);

      // Simulate balance updates
      const balances: BalanceData[] = [
        {
          coin: 'USDC',
          hold: (Math.random() * 1000).toFixed(2),
          total: (Math.random() * 10000 + 5000).toFixed(2),
          available: (Math.random() * 9000 + 4000).toFixed(2)
        }
      ];

      const balanceMessage: TradingWebSocketMessage = {
        type: 'balance',
        data: balances,
        timestamp: Date.now(),
        sequence: this.getNextSequence()
      };

      this.handleMessage(balanceMessage);
    }, 10000); // Every 10 seconds
  }

  private generateOrderBookLevels(): Array<[string, string]> {
    const levels: Array<[string, string]> = [];
    const basePrice = Math.random() * 50000 + 40000;
    
    for (let i = 0; i < 10; i++) {
      const price = (basePrice + (Math.random() - 0.5) * 1000).toFixed(2);
      const size = (Math.random() * 10).toFixed(4);
      levels.push([price, size]);
    }
    
    return levels.sort((a, b) => parseFloat(b[0]) - parseFloat(a[0]));
  }

  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      const heartbeatMessage: TradingWebSocketMessage = {
        type: 'heartbeat',
        timestamp: Date.now()
      };
      
      this.sendMessage(heartbeatMessage);
      
      // Check for heartbeat timeout
      const now = Date.now();
      if (this.lastHeartbeat > 0 && now - this.lastHeartbeat > this.config.heartbeatInterval * 2) {
        console.warn('Heartbeat timeout detected');
        this.handleReconnect('Heartbeat timeout');
      }
    }, this.config.heartbeatInterval);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  private handleReconnect(reason: string): void {
    if (this.isManualDisconnect) return;

    console.log(`🔄 Reconnecting due to: ${reason}`);
    this.cleanup();

    this.reconnectAttempts++;
    if (this.reconnectAttempts <= this.config.maxReconnectAttempts) {
      const delay = Math.min(this.config.reconnectInterval * Math.pow(2, this.reconnectAttempts - 1), 30000);
      console.log(`Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/${this.config.maxReconnectAttempts})`);
      
      this.reconnectTimeout = setTimeout(() => {
        this.createConnection();
      }, delay);
    } else {
      console.error('❌ Max reconnection attempts reached');
      this.callbacks.onError?.('Connection failed: Max reconnection attempts reached');
    }
  }

  private cleanup(): void {
    this.isAuthenticated = false;
    this.stopHeartbeat();
    
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    // Clear all message timeouts
    for (const timeout of this.messageTimeoutMap.values()) {
      clearTimeout(timeout);
    }
    this.messageTimeoutMap.clear();
  }

  disconnect(): void {
    this.isManualDisconnect = true;
    this.cleanup();
    this.callbacks.onDisconnect?.('Manual disconnect');
    console.log('🔌 Disconnected from secure trading WebSocket');
  }

  // Get connection statistics
  getConnectionStats(): {
    isConnected: boolean;
    isAuthenticated: boolean;
    uptime: number;
    messagesReceived: number;
    bytesReceived: number;
    reconnectAttempts: number;
    subscriptions: string[];
  } {
    return {
      isConnected: !this.isManualDisconnect,
      isAuthenticated: this.isAuthenticated,
      uptime: this.connectionStartTime > 0 ? Date.now() - this.connectionStartTime : 0,
      messagesReceived: this.totalMessagesReceived,
      bytesReceived: this.totalBytesReceived,
      reconnectAttempts: this.reconnectAttempts,
      subscriptions: Array.from(this.subscriptions)
    };
  }

  // Get subscribed channels
  getSubscriptions(): string[] {
    return Array.from(this.subscriptions);
  }

  // Check if connected and authenticated
  isReady(): boolean {
    return this.isAuthenticated && !this.isManualDisconnect;
  }
}

export default SecureTradingWebSocket;