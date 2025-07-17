import winston from 'winston';
import { BlockchainService } from './BlockchainService';
import { AuditLogger } from './AuditLogger';
import { PublicKey } from '@solana/web3.js';
import { v4 as uuidv4 } from 'uuid';
import NodeCache from 'node-cache';

interface TradingEngineConfig {
  blockchainService: BlockchainService;
  auditLogger: AuditLogger;
}

interface TradingAccount {
  userId: string;
  walletAddress: string;
  balance: number;
  available: number;
  reserved: number;
  unrealizedPnl: number;
  marginUsed: number;
  marginRequirement: number;
  totalVolume: number;
  totalTrades: number;
  lastActivity: number;
  riskLevel: 'low' | 'medium' | 'high';
}

interface Position {
  positionId: string;
  userId: string;
  symbol: string;
  side: 'long' | 'short';
  size: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  marginUsed: number;
  leverage: number;
  liquidationPrice: number;
  timestamp: number;
  status: 'open' | 'closed' | 'liquidated';
}

interface Order {
  orderId: string;
  userId: string;
  symbol: string;
  orderType: 'market' | 'limit' | 'stop' | 'stop_limit';
  side: 'buy' | 'sell';
  size: number;
  price?: number;
  stopPrice?: number;
  status: 'pending' | 'filled' | 'cancelled' | 'rejected' | 'partially_filled';
  filledSize: number;
  avgFillPrice: number;
  timestamp: number;
  timeInForce: 'GTC' | 'IOC' | 'FOK' | 'GTT';
  reduceOnly: boolean;
  postOnly: boolean;
  leverage?: number;
  validated: boolean;
  securityScore: number;
  fees: number;
  blockchainTx?: string;
}

interface MarketData {
  symbol: string;
  lastPrice: number;
  bid: number;
  ask: number;
  volume24h: number;
  change24h: number;
  high24h: number;
  low24h: number;
  markPrice: number;
  indexPrice: number;
  fundingRate: number;
  openInterest: number;
  timestamp: number;
}

interface Trade {
  tradeId: string;
  orderId: string;
  symbol: string;
  side: 'buy' | 'sell';
  size: number;
  price: number;
  timestamp: number;
  fees: number;
  maker: boolean;
}

export class TradingEngine {
  private logger: winston.Logger;
  private blockchainService: BlockchainService;
  private auditLogger: AuditLogger;
  private cache: NodeCache;

  // Trading state
  private accounts: Map<string, TradingAccount> = new Map();
  private positions: Map<string, Position> = new Map();
  private orders: Map<string, Order> = new Map();
  private marketData: Map<string, MarketData> = new Map();
  private trades: Trade[] = [];

  // Configuration
  private readonly TRADING_FEE = parseFloat(process.env.TRADING_FEE_PERCENTAGE || '0.05') / 100;
  private readonly MIN_TRADE_AMOUNT = parseFloat(process.env.MIN_TRADE_AMOUNT || '1');
  private readonly MAX_TRADE_AMOUNT = parseFloat(process.env.MAX_TRADE_AMOUNT || '100000');
  private readonly MAX_LEVERAGE = 100;

  constructor(config: TradingEngineConfig) {
    this.blockchainService = config.blockchainService;
    this.auditLogger = config.auditLogger;

    this.cache = new NodeCache({
      stdTTL: 300, // 5 minutes
      checkperiod: 60
    });

    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.json(),
      defaultMeta: { service: 'trading-engine' }
    });

    // Initialize market data
    this.initializeMarketData();

    // Start market data updates
    this.startMarketDataLoop();

    this.logger.info('📈 Trading Engine initialized');
    this.logger.info(`   Trading Fee: ${this.TRADING_FEE * 100}%`);
    this.logger.info(`   Min Trade: $${this.MIN_TRADE_AMOUNT}`);
    this.logger.info(`   Max Trade: $${this.MAX_TRADE_AMOUNT}`);
  }

  /**
   * Get or create trading account
   */
  async getTradingAccount(userId: string, walletAddress: string): Promise<TradingAccount> {
    let account = this.accounts.get(userId);
    
    if (!account) {
      account = {
        userId,
        walletAddress,
        balance: 0,
        available: 0,
        reserved: 0,
        unrealizedPnl: 0,
        marginUsed: 0,
        marginRequirement: 0,
        totalVolume: 0,
        totalTrades: 0,
        lastActivity: Date.now(),
        riskLevel: 'low'
      };

      this.accounts.set(userId, account);
      
      await this.auditLogger.logBusinessEvent('trading_account_created', {
        userId,
        walletAddress,
        action: 'create_account',
        resource: 'trading_account'
      }, userId);
    }

    return account;
  }

  /**
   * Place a trading order
   */
  async placeOrder(params: {
    userId: string;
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
    signature: string;
  }): Promise<Order> {
    try {
      const orderId = uuidv4();
      
      // Validate order
      const validation = await this.validateOrder(params);
      if (!validation.valid) {
        throw new Error(validation.reason);
      }

      // Get trading account
      const account = this.accounts.get(params.userId);
      if (!account) {
        throw new Error('Trading account not found');
      }

      // Calculate fees
      const notionalValue = params.size * (params.price || this.getMarketPrice(params.symbol));
      const fees = notionalValue * this.TRADING_FEE;

      // Create order
      const order: Order = {
        orderId,
        userId: params.userId,
        symbol: params.symbol,
        orderType: params.orderType,
        side: params.side,
        size: params.size,
        price: params.price,
        stopPrice: params.stopPrice,
        status: 'pending',
        filledSize: 0,
        avgFillPrice: 0,
        timestamp: Date.now(),
        timeInForce: params.timeInForce || 'GTC',
        reduceOnly: params.reduceOnly || false,
        postOnly: params.postOnly || false,
        leverage: params.leverage,
        validated: true,
        securityScore: await this.calculateOrderRiskScore(params),
        fees,
        blockchainTx: undefined
      };

      // Reserve funds for order
      if (params.side === 'buy') {
        const requiredMargin = notionalValue / (params.leverage || 1) + fees;
        if (account.available < requiredMargin) {
          throw new Error('Insufficient balance');
        }
        account.available -= requiredMargin;
        account.reserved += requiredMargin;
      }

      // Store order
      this.orders.set(orderId, order);

      // Try to execute immediately if market order
      if (params.orderType === 'market') {
        await this.executeOrder(order);
      }

      // Update account activity
      account.lastActivity = Date.now();
      account.totalTrades++;

      await this.auditLogger.logBusinessEvent('order_placed', {
        orderId,
        symbol: params.symbol,
        orderType: params.orderType,
        side: params.side,
        size: params.size,
        price: params.price,
        fees,
        action: 'place_order',
        resource: 'trading_order'
      }, params.userId);

      this.logger.info(`📊 Order placed: ${orderId}`);
      this.logger.info(`   Symbol: ${params.symbol}`);
      this.logger.info(`   Type: ${params.orderType}`);
      this.logger.info(`   Side: ${params.side}`);
      this.logger.info(`   Size: ${params.size}`);
      this.logger.info(`   Price: ${params.price || 'Market'}`);

      return order;
    } catch (error) {
      this.logger.error('Order placement failed:', error);
      throw error;
    }
  }

  /**
   * Cancel an order
   */
  async cancelOrder(userId: string, orderId: string): Promise<boolean> {
    try {
      const order = this.orders.get(orderId);
      if (!order) {
        throw new Error('Order not found');
      }

      if (order.userId !== userId) {
        throw new Error('Unauthorized order cancellation');
      }

      if (order.status !== 'pending' && order.status !== 'partially_filled') {
        throw new Error('Order cannot be cancelled');
      }

      // Release reserved funds
      const account = this.accounts.get(userId);
      if (account && order.side === 'buy') {
        const remainingSize = order.size - order.filledSize;
        const remainingValue = remainingSize * (order.price || this.getMarketPrice(order.symbol));
        const remainingMargin = remainingValue / (order.leverage || 1) + (remainingSize / order.size) * order.fees;
        
        account.reserved -= remainingMargin;
        account.available += remainingMargin;
      }

      // Update order status
      order.status = 'cancelled';

      await this.auditLogger.logBusinessEvent('order_cancelled', {
        orderId,
        symbol: order.symbol,
        originalSize: order.size,
        filledSize: order.filledSize,
        action: 'cancel_order',
        resource: 'trading_order'
      }, userId);

      this.logger.info(`❌ Order cancelled: ${orderId}`);

      return true;
    } catch (error) {
      this.logger.error(`Order cancellation failed for ${orderId}:`, error);
      throw error;
    }
  }

  /**
   * Get user's orders
   */
  async getUserOrders(userId: string, status?: string): Promise<Order[]> {
    const userOrders: Order[] = [];
    
    for (const order of this.orders.values()) {
      if (order.userId === userId) {
        if (!status || order.status === status) {
          userOrders.push(order);
        }
      }
    }

    return userOrders.sort((a, b) => b.timestamp - a.timestamp);
  }

  /**
   * Get user's positions
   */
  async getUserPositions(userId: string): Promise<Position[]> {
    const userPositions: Position[] = [];
    
    for (const position of this.positions.values()) {
      if (position.userId === userId && position.status === 'open') {
        // Update unrealized PnL
        position.markPrice = this.getMarketPrice(position.symbol);
        position.unrealizedPnl = this.calculateUnrealizedPnl(position);
        userPositions.push(position);
      }
    }

    return userPositions;
  }

  /**
   * Get market data
   */
  getMarketData(symbol?: string): MarketData | MarketData[] {
    if (symbol) {
      return this.marketData.get(symbol) || null;
    }
    
    return Array.from(this.marketData.values());
  }

  /**
   * Get trading history
   */
  async getTradingHistory(userId: string, limit: number = 50): Promise<Trade[]> {
    // Filter trades for user (in production, this would be more efficient)
    const userTrades = this.trades.filter(trade => {
      const order = this.orders.get(trade.orderId);
      return order && order.userId === userId;
    });

    return userTrades
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, limit);
  }

  // PRIVATE METHODS

  private async validateOrder(params: any): Promise<{ valid: boolean; reason?: string }> {
    // Validate symbol
    if (!this.marketData.has(params.symbol)) {
      return { valid: false, reason: 'Invalid trading symbol' };
    }

    // Validate size
    if (params.size < this.MIN_TRADE_AMOUNT || params.size > this.MAX_TRADE_AMOUNT) {
      return { valid: false, reason: `Trade size must be between $${this.MIN_TRADE_AMOUNT} and $${this.MAX_TRADE_AMOUNT}` };
    }

    // Validate leverage
    if (params.leverage && (params.leverage < 1 || params.leverage > this.MAX_LEVERAGE)) {
      return { valid: false, reason: `Leverage must be between 1x and ${this.MAX_LEVERAGE}x` };
    }

    // Validate price for limit orders
    if ((params.orderType === 'limit' || params.orderType === 'stop_limit') && !params.price) {
      return { valid: false, reason: 'Price required for limit orders' };
    }

    // Validate stop price for stop orders
    if ((params.orderType === 'stop' || params.orderType === 'stop_limit') && !params.stopPrice) {
      return { valid: false, reason: 'Stop price required for stop orders' };
    }

    return { valid: true };
  }

  private async executeOrder(order: Order): Promise<void> {
    try {
      const marketPrice = this.getMarketPrice(order.symbol);
      const fillPrice = order.price || marketPrice;

      // Execute full size for market orders (simplified)
      const fillSize = order.size;
      const notionalValue = fillSize * fillPrice;

      // Create trade
      const trade: Trade = {
        tradeId: uuidv4(),
        orderId: order.orderId,
        symbol: order.symbol,
        side: order.side,
        size: fillSize,
        price: fillPrice,
        timestamp: Date.now(),
        fees: notionalValue * this.TRADING_FEE,
        maker: false // Simplified - all market orders are taker
      };

      this.trades.push(trade);

      // Update order
      order.status = 'filled';
      order.filledSize = fillSize;
      order.avgFillPrice = fillPrice;

      // Update or create position
      await this.updatePosition(order, trade);

      // Update account
      const account = this.accounts.get(order.userId);
      if (account) {
        account.totalVolume += notionalValue;
        
        // Release reserved funds and apply fees
        if (order.side === 'buy') {
          const reservedAmount = notionalValue / (order.leverage || 1) + order.fees;
          account.reserved -= reservedAmount;
          account.balance -= order.fees; // Deduct fees
        } else {
          account.balance -= order.fees; // Deduct fees
        }
      }

      this.logger.info(`✅ Order executed: ${order.orderId}`);
      this.logger.info(`   Fill Price: $${fillPrice}`);
      this.logger.info(`   Fill Size: ${fillSize}`);
      this.logger.info(`   Fees: $${trade.fees.toFixed(4)}`);

    } catch (error) {
      this.logger.error(`Order execution failed for ${order.orderId}:`, error);
      order.status = 'rejected';
      throw error;
    }
  }

  private async updatePosition(order: Order, trade: Trade): Promise<void> {
    const positionKey = `${order.userId}_${order.symbol}`;
    let position = this.positions.get(positionKey);

    if (!position) {
      // Create new position
      position = {
        positionId: uuidv4(),
        userId: order.userId,
        symbol: order.symbol,
        side: order.side === 'buy' ? 'long' : 'short',
        size: trade.size,
        entryPrice: trade.price,
        markPrice: trade.price,
        unrealizedPnl: 0,
        marginUsed: (trade.size * trade.price) / (order.leverage || 1),
        leverage: order.leverage || 1,
        liquidationPrice: this.calculateLiquidationPrice(trade.price, order.leverage || 1, order.side),
        timestamp: Date.now(),
        status: 'open'
      };

      this.positions.set(positionKey, position);
    } else {
      // Update existing position (simplified - same side only)
      if ((position.side === 'long' && order.side === 'buy') || 
          (position.side === 'short' && order.side === 'sell')) {
        
        const totalSize = position.size + trade.size;
        const totalValue = (position.size * position.entryPrice) + (trade.size * trade.price);
        
        position.entryPrice = totalValue / totalSize;
        position.size = totalSize;
        position.marginUsed += (trade.size * trade.price) / (order.leverage || 1);
      }
    }

    // Update mark price and unrealized PnL
    position.markPrice = this.getMarketPrice(order.symbol);
    position.unrealizedPnl = this.calculateUnrealizedPnl(position);
  }

  private calculateUnrealizedPnl(position: Position): number {
    const priceDiff = position.markPrice - position.entryPrice;
    const multiplier = position.side === 'long' ? 1 : -1;
    return priceDiff * position.size * multiplier;
  }

  private calculateLiquidationPrice(entryPrice: number, leverage: number, side: string): number {
    const liquidationBuffer = 0.05; // 5% buffer
    const maxLoss = (1 / leverage) - liquidationBuffer;
    
    if (side === 'buy') {
      return entryPrice * (1 - maxLoss);
    } else {
      return entryPrice * (1 + maxLoss);
    }
  }

  private getMarketPrice(symbol: string): number {
    const market = this.marketData.get(symbol);
    return market ? market.lastPrice : 0;
  }

  private async calculateOrderRiskScore(params: any): Promise<number> {
    let riskScore = 0;

    // Size-based risk
    const notionalValue = params.size * (params.price || this.getMarketPrice(params.symbol));
    if (notionalValue > 10000) riskScore += 20;
    if (notionalValue > 50000) riskScore += 30;

    // Leverage-based risk
    if (params.leverage > 10) riskScore += 25;
    if (params.leverage > 50) riskScore += 40;

    // Account history risk
    const account = this.accounts.get(params.userId);
    if (account && account.totalTrades < 10) riskScore += 15;

    return Math.min(riskScore, 100);
  }

  private initializeMarketData(): void {
    // Initialize with popular trading pairs
    const symbols = ['BTCUSD', 'ETHUSD', 'SOLUSD', 'ADAUSD', 'DOTUSD'];
    const basePrices = [45000, 2800, 95, 0.45, 6.5];

    symbols.forEach((symbol, index) => {
      this.marketData.set(symbol, {
        symbol,
        lastPrice: basePrices[index],
        bid: basePrices[index] * 0.999,
        ask: basePrices[index] * 1.001,
        volume24h: Math.random() * 1000000,
        change24h: (Math.random() - 0.5) * 10,
        high24h: basePrices[index] * 1.05,
        low24h: basePrices[index] * 0.95,
        markPrice: basePrices[index],
        indexPrice: basePrices[index],
        fundingRate: (Math.random() - 0.5) * 0.001,
        openInterest: Math.random() * 100000,
        timestamp: Date.now()
      });
    });

    this.logger.info(`📊 Initialized market data for ${symbols.length} symbols`);
  }

  private startMarketDataLoop(): void {
    // Update market data every 5 seconds
    setInterval(() => {
      this.updateMarketData();
    }, 5000);
  }

  private updateMarketData(): void {
    for (const [symbol, market] of this.marketData.entries()) {
      // Simulate price movement (±0.1%)
      const change = (Math.random() - 0.5) * 0.002;
      market.lastPrice *= (1 + change);
      market.bid = market.lastPrice * 0.999;
      market.ask = market.lastPrice * 1.001;
      market.markPrice = market.lastPrice;
      market.indexPrice = market.lastPrice;
      market.timestamp = Date.now();

      // Update 24h stats occasionally
      if (Math.random() < 0.1) {
        market.volume24h *= (1 + (Math.random() - 0.5) * 0.1);
        market.change24h = (Math.random() - 0.5) * 10;
      }
    }
  }

  /**
   * Get trading statistics
   */
  getStatistics(): any {
    return {
      totalAccounts: this.accounts.size,
      totalOrders: this.orders.size,
      totalPositions: this.positions.size,
      totalTrades: this.trades.length,
      totalVolume: Array.from(this.accounts.values()).reduce((sum, acc) => sum + acc.totalVolume, 0),
      activeMarkets: this.marketData.size
    };
  }

  /**
   * Shutdown trading engine
   */
  async shutdown(): Promise<void> {
    this.logger.info('🛑 Trading Engine shutdown');
  }
}

export default TradingEngine;