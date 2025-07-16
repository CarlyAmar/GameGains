import * as crypto from 'crypto';

// Types for Hyperliquid API
export interface OrderRequest {
  coin: string;
  is_buy: boolean;
  sz: number;
  limit_px?: number;
  order_type: 'Limit' | 'Market' | 'Stop' | 'StopLimit';
  reduce_only?: boolean;
  time_in_force?: 'Gtc' | 'Ioc' | 'Fok';
  post_only?: boolean;
  leverage?: number;
  stop_px?: number;
  clOrdId?: string;
  timestamp?: number;
}

export interface OrderResponse {
  status: 'ok' | 'err';
  response?: {
    type: 'order';
    data: {
      statuses: OrderStatus[];
    };
  };
  error?: string;
}

export interface OrderStatus {
  resting?: {
    oid: number;
    cloid?: string;
  };
  filled?: {
    totalSz: string;
    avgPx: string;
    oid: number;
    cloid?: string;
  };
  error?: string;
}

export interface Position {
  coin: string;
  entryPx: string;
  leverage: {
    type: 'cross' | 'isolated';
    value: number;
  };
  liquidationPx: string | null;
  marginUsed: string;
  maxLeverage: number;
  positionValue: string;
  returnOnEquity: string;
  szi: string;
  unrealizedPnl: string;
}

export interface Balance {
  coin: string;
  hold: string;
  total: string;
}

export interface MarketData {
  coin: string;
  mark_px: string;
  mid_px: string;
  funding: string;
  open_interest: string;
  prev_day_px: string;
  day_ntl_vlm: string;
}

export interface APIResponse<T = any> {
  data?: T;
  error?: string;
  timestamp: number;
  rateLimitRemaining: number;
}

export interface SecurityConfig {
  maxOrderSize: number;
  maxLeverage: number;
  requireStopLoss: boolean;
  maxDailyLoss: number;
  allowedCoins: string[];
  ipWhitelist: string[];
}

export class SecureHyperliquidAPI {
  private apiKey: string;
  private secretKey: string;
  private baseURL: string;
  private sessionToken: string | null = null;
  private rateLimitRemaining = 1200;
  private lastRequestTime = 0;
  private securityConfig: SecurityConfig;
  
  constructor(
    apiKey: string, 
    secretKey: string, 
    baseURL = 'https://api.hyperliquid.xyz',
    securityConfig?: Partial<SecurityConfig>
  ) {
    this.apiKey = this.encryptApiKey(apiKey);
    this.secretKey = this.encryptSecretKey(secretKey);
    this.baseURL = baseURL;
    this.securityConfig = {
      maxOrderSize: 1000000, // $1M USD max
      maxLeverage: 20,
      requireStopLoss: true,
      maxDailyLoss: 0.05, // 5%
      allowedCoins: ['BTC', 'ETH', 'SOL', 'AVAX', 'MATIC'], // Restricted by default
      ipWhitelist: [],
      ...securityConfig
    };
  }

  private encryptApiKey(apiKey: string): string {
    // In production, use proper encryption with user's wallet as key
    const cipher = crypto.createCipher('aes256', 'trading_session_key');
    let encrypted = cipher.update(apiKey, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return encrypted;
  }

  private encryptSecretKey(secretKey: string): string {
    // In production, use proper encryption with user's wallet as key
    const cipher = crypto.createCipher('aes256', 'trading_secret_key');
    let encrypted = cipher.update(secretKey, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return encrypted;
  }

  private decryptApiKey(): string {
    const decipher = crypto.createDecipher('aes256', 'trading_session_key');
    let decrypted = decipher.update(this.apiKey, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  private decryptSecretKey(): string {
    const decipher = crypto.createDecipher('aes256', 'trading_secret_key');
    let decrypted = decipher.update(this.secretKey, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  private generateSignature(payload: string, timestamp: number): string {
    const message = `${timestamp}${payload}`;
    const secretKey = this.decryptSecretKey();
    
    return crypto.createHmac('sha256', secretKey)
      .update(message)
      .digest('hex');
  }

  private async enforceRateLimit(): Promise<void> {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    const minInterval = 50; // 20 requests per second max
    
    if (timeSinceLastRequest < minInterval) {
      const delay = minInterval - timeSinceLastRequest;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
    
    this.lastRequestTime = Date.now();
    
    if (this.rateLimitRemaining <= 10) {
      throw new Error('Rate limit nearly exceeded. Please wait before making more requests.');
    }
  }

  private validateSecurityConstraints(): void {
    // Check IP whitelist if configured
    if (this.securityConfig.ipWhitelist.length > 0) {
      // In production, check actual client IP
      console.log('IP whitelist validation would occur here');
    }
    
    // Additional security checks
    if (!this.sessionToken) {
      throw new Error('Trading session not authenticated');
    }
  }

  private async secureRequest(endpoint: string, data: any, retries = 3): Promise<APIResponse> {
    await this.enforceRateLimit();
    this.validateSecurityConstraints();
    
    const timestamp = Date.now();
    const payload = JSON.stringify(data);
    const signature = this.generateSignature(payload, timestamp);
    const apiKey = this.decryptApiKey();
    
    const headers = {
      'Content-Type': 'application/json',
      'HX-SIGNATURE': signature,
      'HX-TIMESTAMP': timestamp.toString(),
      'HX-API-KEY': apiKey,
      'User-Agent': 'GameGains-SecureTrading/1.0',
      'X-Session-Token': this.sessionToken || '',
    };

    try {
      const response = await fetch(`${this.baseURL}${endpoint}`, {
        method: 'POST',
        headers,
        body: payload,
        signal: AbortSignal.timeout(10000), // 10 second timeout
      });

      // Update rate limit info
      const rateLimitHeader = response.headers.get('X-RateLimit-Remaining');
      if (rateLimitHeader) {
        this.rateLimitRemaining = parseInt(rateLimitHeader);
      }

      if (!response.ok) {
        if (response.status === 429) {
          throw new Error('Rate limit exceeded');
        }
        if (response.status === 401) {
          throw new Error('Authentication failed - invalid API credentials');
        }
        if (response.status === 403) {
          throw new Error('Access forbidden - check API permissions');
        }
        throw new Error(`API request failed: ${response.status} ${response.statusText}`);
      }

      const responseData = await response.json();
      
      return {
        data: responseData,
        timestamp: Date.now(),
        rateLimitRemaining: this.rateLimitRemaining,
      };
    } catch (error) {
      console.error(`API request failed (attempt ${4 - retries}/3):`, error);
      
      if (retries > 0 && this.shouldRetry(error)) {
        // Exponential backoff
        const delay = Math.pow(2, 3 - retries) * 1000;
        await new Promise(resolve => setTimeout(resolve, delay));
        return this.secureRequest(endpoint, data, retries - 1);
      }
      
      throw error;
    }
  }

  private shouldRetry(error: any): boolean {
    // Retry on network errors but not on auth/validation errors
    return !(error.message.includes('Authentication') || 
             error.message.includes('forbidden') ||
             error.message.includes('Rate limit'));
  }

  // Authentication with session management
  async authenticate(sessionToken: string): Promise<boolean> {
    this.sessionToken = sessionToken;
    
    try {
      // Test authentication with info request
      const response = await this.secureRequest('/info', { type: 'clearinghouseState' });
      return response.data !== undefined;
    } catch (error) {
      this.sessionToken = null;
      console.error('Authentication failed:', error);
      return false;
    }
  }

  // Order validation with security checks
  private validateOrder(order: OrderRequest): void {
    // Basic validation
    if (!order.coin || typeof order.coin !== 'string') {
      throw new Error('Invalid coin symbol');
    }
    
    if (!order.sz || order.sz <= 0) {
      throw new Error('Invalid order size');
    }
    
    if (order.limit_px && order.limit_px <= 0) {
      throw new Error('Invalid limit price');
    }

    // Security constraints
    if (!this.securityConfig.allowedCoins.includes(order.coin)) {
      throw new Error(`Trading not allowed for ${order.coin}`);
    }
    
    if (order.sz > this.securityConfig.maxOrderSize) {
      throw new Error(`Order size exceeds maximum limit of ${this.securityConfig.maxOrderSize}`);
    }
    
    if (order.leverage && order.leverage > this.securityConfig.maxLeverage) {
      throw new Error(`Leverage exceeds maximum allowed (${this.securityConfig.maxLeverage}x)`);
    }

    // Require stop loss for leveraged positions
    if (this.securityConfig.requireStopLoss && 
        order.leverage && 
        order.leverage > 1 && 
        !order.stop_px) {
      throw new Error('Stop loss required for leveraged positions');
    }

    // Additional validation for order types
    if (order.order_type === 'Limit' && !order.limit_px) {
      throw new Error('Limit price required for limit orders');
    }
    
    if ((order.order_type === 'Stop' || order.order_type === 'StopLimit') && !order.stop_px) {
      throw new Error('Stop price required for stop orders');
    }
  }

  // Place order with comprehensive validation
  async placeOrder(order: OrderRequest): Promise<APIResponse<OrderResponse>> {
    this.validateOrder(order);
    
    // Add client order ID for tracking
    const orderWithId: OrderRequest = {
      ...order,
      clOrdId: crypto.randomUUID(),
      timestamp: Date.now()
    };

    const response = await this.secureRequest('/exchange', {
      action: {
        type: 'order',
        orders: [orderWithId]
      },
      nonce: Date.now()
    });

    // Log order for audit trail
    console.log(`Order placed: ${orderWithId.clOrdId}`, {
      coin: orderWithId.coin,
      side: orderWithId.is_buy ? 'BUY' : 'SELL',
      size: orderWithId.sz,
      type: orderWithId.order_type,
      timestamp: orderWithId.timestamp
    });

    return response;
  }

  // Cancel order
  async cancelOrder(oid: number, coin: string): Promise<APIResponse> {
    return this.secureRequest('/exchange', {
      action: {
        type: 'cancel',
        cancels: [{ oid, coin }]
      },
      nonce: Date.now()
    });
  }

  // Cancel all orders
  async cancelAllOrders(coin?: string): Promise<APIResponse> {
    const cancelAction = coin 
      ? { type: 'cancelByCloid', coin, cloid: 'all' }
      : { type: 'cancelByCloid', cloid: 'all' };

    return this.secureRequest('/exchange', {
      action: cancelAction,
      nonce: Date.now()
    });
  }

  // Get account info
  async getAccountInfo(): Promise<APIResponse<{ balances: Balance[]; marginSummary: any }>> {
    return this.secureRequest('/info', {
      type: 'clearinghouseState',
      user: this.decryptApiKey()
    });
  }

  // Get positions
  async getPositions(): Promise<APIResponse<Position[]>> {
    const response = await this.secureRequest('/info', {
      type: 'clearinghouseState',
      user: this.decryptApiKey()
    });
    
    return {
      ...response,
      data: response.data?.assetPositions || []
    };
  }

  // Get open orders
  async getOpenOrders(): Promise<APIResponse<any[]>> {
    const response = await this.secureRequest('/info', {
      type: 'openOrders',
      user: this.decryptApiKey()
    });
    
    return {
      ...response,
      data: response.data || []
    };
  }

  // Get order history
  async getOrderHistory(limit = 100): Promise<APIResponse<any[]>> {
    return this.secureRequest('/info', {
      type: 'userFills',
      user: this.decryptApiKey()
    });
  }

  // Get market data
  async getMarketData(): Promise<APIResponse<MarketData[]>> {
    return this.secureRequest('/info', {
      type: 'allMids'
    });
  }

  // Get specific coin market data
  async getCoinMarketData(coin: string): Promise<APIResponse<MarketData>> {
    const response = await this.getMarketData();
    const coinData = response.data?.find((market: MarketData) => market.coin === coin);
    
    return {
      ...response,
      data: coinData
    };
  }

  // Risk management: Get account risk metrics
  async getRiskMetrics(): Promise<APIResponse<{
    totalEquity: number;
    marginUsed: number;
    freeMargin: number;
    marginRatio: number;
    unrealizedPnl: number;
    dailyPnl: number;
  }>> {
    const accountInfo = await this.getAccountInfo();
    const positions = await this.getPositions();
    
    if (!accountInfo.data || !positions.data) {
      throw new Error('Failed to fetch risk data');
    }

    // Calculate risk metrics
    const totalEquity = parseFloat(accountInfo.data.marginSummary?.accountValue || '0');
    const marginUsed = parseFloat(accountInfo.data.marginSummary?.totalMarginUsed || '0');
    const freeMargin = totalEquity - marginUsed;
    const marginRatio = totalEquity > 0 ? marginUsed / totalEquity : 0;
    
    const unrealizedPnl = positions.data.reduce((sum, pos) => 
      sum + parseFloat(pos.unrealizedPnl || '0'), 0
    );

    // Daily PnL calculation would require historical data
    const dailyPnl = 0; // Placeholder

    return {
      data: {
        totalEquity,
        marginUsed,
        freeMargin,
        marginRatio,
        unrealizedPnl,
        dailyPnl
      },
      timestamp: Date.now(),
      rateLimitRemaining: this.rateLimitRemaining
    };
  }

  // Update security configuration
  updateSecurityConfig(config: Partial<SecurityConfig>): void {
    this.securityConfig = { ...this.securityConfig, ...config };
    console.log('Security configuration updated', this.securityConfig);
  }

  // Get current security configuration
  getSecurityConfig(): SecurityConfig {
    return { ...this.securityConfig };
  }

  // Session management
  async refreshSession(): Promise<boolean> {
    if (!this.sessionToken) {
      return false;
    }

    try {
      // Attempt a lightweight request to verify session
      await this.secureRequest('/info', { type: 'meta' });
      return true;
    } catch (error) {
      console.error('Session refresh failed:', error);
      this.sessionToken = null;
      return false;
    }
  }

  // Cleanup and logout
  logout(): void {
    this.sessionToken = null;
    this.rateLimitRemaining = 1200;
    console.log('Trading session terminated');
  }

  // Get rate limit status
  getRateLimitStatus(): { remaining: number; resetTime: number } {
    return {
      remaining: this.rateLimitRemaining,
      resetTime: Date.now() + 60000 // Resets every minute
    };
  }

  // Emergency: Cancel all orders and close all positions
  async emergencyCloseAll(): Promise<{
    cancelledOrders: boolean;
    closedPositions: boolean;
    errors: string[];
  }> {
    const errors: string[] = [];
    let cancelledOrders = false;
    let closedPositions = false;

    try {
      // Cancel all open orders
      await this.cancelAllOrders();
      cancelledOrders = true;
      console.log('Emergency: All orders cancelled');
    } catch (error) {
      errors.push(`Failed to cancel orders: ${error}`);
    }

    try {
      // Close all positions by placing market orders
      const positions = await this.getPositions();
      if (positions.data) {
        for (const position of positions.data) {
          if (parseFloat(position.szi) !== 0) {
            const closeOrder: OrderRequest = {
              coin: position.coin,
              is_buy: parseFloat(position.szi) < 0, // Buy to close short, sell to close long
              sz: Math.abs(parseFloat(position.szi)),
              order_type: 'Market',
              reduce_only: true
            };
            
            await this.placeOrder(closeOrder);
          }
        }
        closedPositions = true;
        console.log('Emergency: All positions closed');
      }
    } catch (error) {
      errors.push(`Failed to close positions: ${error}`);
    }

    return { cancelledOrders, closedPositions, errors };
  }
}

export default SecureHyperliquidAPI;