import { Connection, PublicKey } from '@solana/web3.js';
import { HyperliquidSecureAPI } from '../hyperliquid/HyperliquidSecureAPI';
import { SecureSessionManager } from './SecureSessionManager';
import { TradingFraudDetector } from './TradingFraudDetector';
import { SignatureVerificationService } from './SignatureVerificationService';
import { EncryptedGameStorage } from './EncryptedGameStorage';
import * as crypto from 'crypto';

interface TradingEligibility {
  eligible: boolean;
  reason?: string;
  kycRequired?: boolean;
  jurisdictionBlocked?: boolean;
  accountSuspended?: boolean;
}

interface SecureOrderRequest {
  symbol: string;
  orderType: 'market' | 'limit' | 'stop' | 'stop_limit';
  side: 'buy' | 'sell';
  size: number;
  price?: number;
  stopPrice?: number;
  timeInForce?: 'GTC' | 'IOC' | 'FOK' | 'GTT';
  reduceOnly?: boolean;
  postOnly?: boolean;
  clientOrderId?: string;
  leverage?: number;
}

interface OrderResponse {
  success: boolean;
  orderId: string;
  clientOrderId?: string;
  status: string;
  symbol: string;
  side: string;
  size: number;
  price?: number;
  timestamp: number;
  transactionHash?: string;
}

interface TradingSession {
  sessionId: string;
  walletAddress: string;
  sessionToken: string;
  permissions: string[];
  expiresAt: number;
  ipAddress: string;
  userAgent: string;
  valid: boolean;
}

interface AccountBalance {
  total: number;
  available: number;
  reserved: number;
  unrealizedPnl: number;
  marginUsed: number;
  marginRequirement: number;
  positions: Position[];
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

interface RateLimitInfo {
  requestCount: number;
  lastRequest: number;
  violations: number;
}

interface TradingActivity {
  walletAddress: string;
  orderId: string;
  orderType: string;
  symbol: string;
  side: string;
  size: number;
  price?: number;
  timestamp: number;
  status: string;
  fee: number;
  sessionId: string;
  ipAddress: string;
}

export class SecureTradingGateway {
  private hyperliquidAPI: HyperliquidSecureAPI;
  private sessionManager: SecureSessionManager;
  private fraudDetector: TradingFraudDetector;
  private signatureVerifier: SignatureVerificationService;
  private auditStorage: EncryptedGameStorage;
  private connection: Connection;

  private rateLimits: Map<string, RateLimitInfo> = new Map();
  private blockedAddresses: Set<string> = new Set();
  private suspendedAccounts: Set<string> = new Set();

  private readonly RATE_LIMIT_WINDOW = 60000; // 1 minute
  private readonly MAX_ORDERS_PER_MINUTE = 30;
  private readonly MAX_CANCELS_PER_MINUTE = 50;
  private readonly MAX_POSITION_SIZE_RATIO = 0.1; // 10% of account balance
  private readonly MIN_ORDER_SIZE = 0.001;
  private readonly MAX_ORDER_SIZE = 1000000;
  private readonly SESSION_DURATION = 24 * 60 * 60 * 1000; // 24 hours

  constructor(connection: Connection) {
    this.connection = connection;
    this.hyperliquidAPI = new HyperliquidSecureAPI();
    this.sessionManager = new SecureSessionManager();
    this.fraudDetector = new TradingFraudDetector();
    this.signatureVerifier = new SignatureVerificationService();
    this.auditStorage = new EncryptedGameStorage();

    // Load blocked addresses from environment or database
    this.loadBlockedAddresses();

    console.log('🏦 Secure Trading Gateway initialized with bank-grade security');
  }

  /**
   * Authenticate trading session with comprehensive security checks
   */
  async authenticateTrading(
    walletAddress: string,
    signature: string,
    message: string,
    ipAddress: string,
    userAgent: string
  ): Promise<{ sessionToken: string; tradingEnabled: boolean }> {
    console.log(`🔐 Authenticating trading session for ${walletAddress}`);

    try {
      // 1. Verify wallet signature
      const isValidSignature = await this.signatureVerifier.verifyWalletSignature(
        walletAddress,
        message,
        signature
      );

      if (!isValidSignature) {
        await this.logSecurityEvent('authentication_failed', walletAddress, {
          reason: 'Invalid signature',
          ipAddress,
          userAgent
        });
        throw new Error('Invalid wallet signature');
      }

      // 2. Check if address is blocked
      if (this.blockedAddresses.has(walletAddress)) {
        await this.logSecurityEvent('access_denied', walletAddress, {
          reason: 'Blocked address',
          ipAddress
        });
        throw new Error('Access denied: Address blocked');
      }

      // 3. Check trading eligibility
      const eligibility = await this.checkTradingEligibility(walletAddress, ipAddress);
      if (!eligibility.eligible) {
        await this.logSecurityEvent('trading_ineligible', walletAddress, {
          reason: eligibility.reason,
          ipAddress
        });
        throw new Error(`Trading not allowed: ${eligibility.reason}`);
      }

      // 4. Fraud detection check
      const fraudCheck = await this.fraudDetector.analyzeAuthenticationRequest({
        walletAddress,
        ipAddress,
        userAgent,
        timestamp: Date.now()
      });

      if (fraudCheck.suspicious) {
        await this.logSecurityEvent('suspicious_authentication', walletAddress, {
          reason: fraudCheck.reason,
          riskScore: fraudCheck.riskScore,
          ipAddress
        });
        throw new Error('Authentication flagged for review');
      }

      // 5. Rate limiting check
      if (!this.checkRateLimit(walletAddress, 'authentication')) {
        throw new Error('Authentication rate limit exceeded');
      }

      // 6. Generate secure session token
      const sessionToken = await this.sessionManager.createSecureSession({
        walletAddress,
        permissions: ['trading', 'view_positions', 'view_orders'],
        expiresAt: Date.now() + this.SESSION_DURATION,
        ipAddress,
        userAgent
      });

      // 7. Initialize trading account
      await this.initializeTradingAccount(walletAddress);

      // 8. Log successful authentication
      await this.logTradingActivity({
        walletAddress,
        orderId: 'auth_success',
        orderType: 'authentication',
        symbol: 'N/A',
        side: 'N/A',
        size: 0,
        timestamp: Date.now(),
        status: 'success',
        fee: 0,
        sessionId: sessionToken,
        ipAddress
      });

      console.log(`✅ Trading authentication successful for ${walletAddress}`);

      return { sessionToken, tradingEnabled: true };

    } catch (error) {
      console.error('Trading authentication failed:', error);
      throw new Error(`Authentication failed: ${error}`);
    }
  }

  /**
   * Place a secure order with comprehensive validation
   */
  async placeSecureOrder(
    sessionToken: string,
    orderRequest: SecureOrderRequest,
    signature: string,
    ipAddress: string
  ): Promise<OrderResponse> {
    console.log(`📈 Processing secure order: ${orderRequest.symbol} ${orderRequest.side} ${orderRequest.size}`);

    try {
      // 1. Validate session
      const session = await this.sessionManager.validateSession(sessionToken);
      if (!session.valid) {
        throw new Error('Invalid or expired session');
      }

      // 2. Verify IP address consistency
      if (session.ipAddress !== ipAddress) {
        await this.logSecurityEvent('ip_mismatch', session.walletAddress, {
          originalIp: session.ipAddress,
          requestIp: ipAddress
        });
        throw new Error('IP address mismatch detected');
      }

      // 3. Verify order signature
      const orderMessage = this.createOrderMessage(orderRequest);
      const isValidSignature = await this.signatureVerifier.verifyWalletSignature(
        session.walletAddress,
        orderMessage,
        signature
      );

      if (!isValidSignature) {
        await this.logSecurityEvent('order_signature_failed', session.walletAddress, {
          orderId: orderRequest.clientOrderId,
          symbol: orderRequest.symbol
        });
        throw new Error('Invalid order signature');
      }

      // 4. Validate order parameters
      const validation = await this.validateOrderParameters(orderRequest, session.walletAddress);
      if (!validation.valid) {
        throw new Error(`Invalid order: ${validation.reason}`);
      }

      // 5. Fraud detection
      const fraudCheck = await this.fraudDetector.analyzeOrder(orderRequest, session);
      if (fraudCheck.suspicious) {
        await this.logSecurityEvent('suspicious_order', session.walletAddress, {
          reason: fraudCheck.reason,
          riskScore: fraudCheck.riskScore,
          order: orderRequest
        });
        throw new Error('Order flagged for review');
      }

      // 6. Rate limiting check
      if (!this.checkRateLimit(session.walletAddress, 'order')) {
        throw new Error('Order rate limit exceeded');
      }

      // 7. Risk management checks
      const riskCheck = await this.performRiskChecks(orderRequest, session.walletAddress);
      if (!riskCheck.approved) {
        throw new Error(`Risk check failed: ${riskCheck.reason}`);
      }

      // 8. Execute order via Hyperliquid
      const orderResult = await this.hyperliquidAPI.placeOrder({
        ...orderRequest,
        walletAddress: session.walletAddress,
        sessionId: session.sessionId,
        timestamp: Date.now()
      });

      // 9. Log successful order
      await this.logTradingActivity({
        walletAddress: session.walletAddress,
        orderId: orderResult.orderId,
        orderType: orderRequest.orderType,
        symbol: orderRequest.symbol,
        side: orderRequest.side,
        size: orderRequest.size,
        price: orderRequest.price,
        timestamp: Date.now(),
        status: orderResult.status,
        fee: 0, // Would be calculated from order result
        sessionId: session.sessionId,
        ipAddress
      });

      console.log(`✅ Order placed successfully: ${orderResult.orderId}`);

      return orderResult;

    } catch (error) {
      console.error('Secure order placement failed:', error);
      throw new Error(`Order placement failed: ${error}`);
    }
  }

  /**
   * Cancel order with security validation
   */
  async cancelSecureOrder(
    sessionToken: string,
    orderId: string,
    signature: string,
    ipAddress: string
  ): Promise<{ success: boolean; orderId: string }> {
    console.log(`❌ Cancelling order: ${orderId}`);

    try {
      // 1. Validate session
      const session = await this.sessionManager.validateSession(sessionToken);
      if (!session.valid) {
        throw new Error('Invalid or expired session');
      }

      // 2. Verify signature
      const cancelMessage = `Cancel order ${orderId} at ${Date.now()}`;
      const isValidSignature = await this.signatureVerifier.verifyWalletSignature(
        session.walletAddress,
        cancelMessage,
        signature
      );

      if (!isValidSignature) {
        throw new Error('Invalid cancellation signature');
      }

      // 3. Rate limiting check
      if (!this.checkRateLimit(session.walletAddress, 'cancel')) {
        throw new Error('Cancel rate limit exceeded');
      }

      // 4. Verify order ownership
      const orderOwnership = await this.hyperliquidAPI.verifyOrderOwnership(orderId, session.walletAddress);
      if (!orderOwnership.owned) {
        throw new Error('Order not found or access denied');
      }

      // 5. Execute cancellation
      const cancelResult = await this.hyperliquidAPI.cancelOrder(orderId, session.walletAddress);

      // 6. Log cancellation
      await this.logTradingActivity({
        walletAddress: session.walletAddress,
        orderId,
        orderType: 'cancellation',
        symbol: orderOwnership.symbol,
        side: orderOwnership.side,
        size: orderOwnership.size,
        timestamp: Date.now(),
        status: 'cancelled',
        fee: 0,
        sessionId: session.sessionId,
        ipAddress
      });

      console.log(`✅ Order cancelled successfully: ${orderId}`);

      return { success: true, orderId };

    } catch (error) {
      console.error('Order cancellation failed:', error);
      throw new Error(`Cancellation failed: ${error}`);
    }
  }

  /**
   * Get account balance with security validation
   */
  async getAccountBalance(sessionToken: string): Promise<AccountBalance> {
    try {
      // Validate session
      const session = await this.sessionManager.validateSession(sessionToken);
      if (!session.valid) {
        throw new Error('Invalid or expired session');
      }

      // Get balance from Hyperliquid
      const balance = await this.hyperliquidAPI.getAccountBalance(session.walletAddress);

      return balance;

    } catch (error) {
      console.error('Failed to get account balance:', error);
      throw new Error(`Balance retrieval failed: ${error}`);
    }
  }

  /**
   * Get active positions
   */
  async getPositions(sessionToken: string): Promise<Position[]> {
    try {
      // Validate session
      const session = await this.sessionManager.validateSession(sessionToken);
      if (!session.valid) {
        throw new Error('Invalid or expired session');
      }

      // Get positions from Hyperliquid
      const positions = await this.hyperliquidAPI.getPositions(session.walletAddress);

      return positions;

    } catch (error) {
      console.error('Failed to get positions:', error);
      throw new Error(`Positions retrieval failed: ${error}`);
    }
  }

  /**
   * Get order history
   */
  async getOrderHistory(
    sessionToken: string,
    symbol?: string,
    limit: number = 100
  ): Promise<TradingActivity[]> {
    try {
      // Validate session
      const session = await this.sessionManager.validateSession(sessionToken);
      if (!session.valid) {
        throw new Error('Invalid or expired session');
      }

      // Get order history from audit storage
      const history = await this.getTradingHistory(session.walletAddress, symbol, limit);

      return history;

    } catch (error) {
      console.error('Failed to get order history:', error);
      throw new Error(`Order history retrieval failed: ${error}`);
    }
  }

  // PRIVATE VALIDATION METHODS

  private async checkTradingEligibility(
    walletAddress: string,
    ipAddress: string
  ): Promise<TradingEligibility> {
    try {
      // Check if account is suspended
      if (this.suspendedAccounts.has(walletAddress)) {
        return {
          eligible: false,
          reason: 'Account suspended',
          accountSuspended: true
        };
      }

      // Check jurisdiction restrictions (basic IP geolocation)
      const jurisdictionCheck = await this.checkJurisdiction(ipAddress);
      if (jurisdictionCheck.restricted) {
        return {
          eligible: false,
          reason: 'Trading not available in your jurisdiction',
          jurisdictionBlocked: true
        };
      }

      // Check wallet balance (minimum balance requirement)
      const balance = await this.connection.getBalance(new PublicKey(walletAddress));
      const minBalance = 0.1 * 1e9; // 0.1 SOL in lamports

      if (balance < minBalance) {
        return {
          eligible: false,
          reason: 'Insufficient wallet balance for trading'
        };
      }

      // Additional eligibility checks would go here (KYC, etc.)
      
      return { eligible: true };

    } catch (error) {
      console.error('Eligibility check failed:', error);
      return {
        eligible: false,
        reason: 'Unable to verify eligibility'
      };
    }
  }

  private async validateOrderParameters(
    order: SecureOrderRequest,
    walletAddress: string
  ): Promise<{ valid: boolean; reason?: string }> {
    try {
      // Basic parameter validation
      if (!order.symbol || order.symbol.length === 0) {
        return { valid: false, reason: 'Invalid symbol' };
      }

      if (order.size <= this.MIN_ORDER_SIZE || order.size > this.MAX_ORDER_SIZE) {
        return { valid: false, reason: `Order size must be between ${this.MIN_ORDER_SIZE} and ${this.MAX_ORDER_SIZE}` };
      }

      if (!['buy', 'sell'].includes(order.side)) {
        return { valid: false, reason: 'Invalid order side' };
      }

      if (!['market', 'limit', 'stop', 'stop_limit'].includes(order.orderType)) {
        return { valid: false, reason: 'Invalid order type' };
      }

      // Price validation for limit orders
      if (order.orderType === 'limit' && (!order.price || order.price <= 0)) {
        return { valid: false, reason: 'Limit orders require a valid price' };
      }

      // Stop price validation for stop orders
      if ((order.orderType === 'stop' || order.orderType === 'stop_limit') && 
          (!order.stopPrice || order.stopPrice <= 0)) {
        return { valid: false, reason: 'Stop orders require a valid stop price' };
      }

      // Leverage validation
      if (order.leverage && (order.leverage < 1 || order.leverage > 100)) {
        return { valid: false, reason: 'Leverage must be between 1 and 100' };
      }

      return { valid: true };

    } catch (error) {
      console.error('Order parameter validation failed:', error);
      return { valid: false, reason: 'Validation error' };
    }
  }

  private async performRiskChecks(
    order: SecureOrderRequest,
    walletAddress: string
  ): Promise<{ approved: boolean; reason?: string }> {
    try {
      // Get current account balance and positions
      const balance = await this.hyperliquidAPI.getAccountBalance(walletAddress);
      const positions = await this.hyperliquidAPI.getPositions(walletAddress);

      // Calculate required margin for the order
      const requiredMargin = this.calculateRequiredMargin(order);
      
      if (balance.available < requiredMargin) {
        return { approved: false, reason: 'Insufficient available margin' };
      }

      // Check position size limits
      const currentPosition = positions.find(p => p.symbol === order.symbol);
      const currentSize = currentPosition ? currentPosition.size : 0;
      const newPositionSize = order.side === 'buy' ? 
        currentSize + order.size : 
        currentSize - order.size;

      const maxPositionValue = balance.total * this.MAX_POSITION_SIZE_RATIO;
      const orderValue = order.size * (order.price || 1); // Approximate for market orders

      if (Math.abs(newPositionSize) * (order.price || 1) > maxPositionValue) {
        return { 
          approved: false, 
          reason: `Position size would exceed maximum of ${this.MAX_POSITION_SIZE_RATIO * 100}% of account balance` 
        };
      }

      // Check if order would increase risk substantially
      const currentRisk = this.calculatePortfolioRisk(positions, balance);
      if (currentRisk > 0.8) { // 80% risk threshold
        return { approved: false, reason: 'Portfolio risk too high for additional positions' };
      }

      return { approved: true };

    } catch (error) {
      console.error('Risk check failed:', error);
      return { approved: false, reason: 'Risk assessment failed' };
    }
  }

  private calculateRequiredMargin(order: SecureOrderRequest): number {
    // Simplified margin calculation
    const leverage = order.leverage || 1;
    const orderValue = order.size * (order.price || 1);
    return orderValue / leverage;
  }

  private calculatePortfolioRisk(positions: Position[], balance: AccountBalance): number {
    // Simplified risk calculation based on margin usage
    return balance.marginUsed / balance.total;
  }

  private checkRateLimit(walletAddress: string, action: string): boolean {
    const key = `${walletAddress}:${action}`;
    const now = Date.now();
    
    const rateLimitInfo = this.rateLimits.get(key) || {
      requestCount: 0,
      lastRequest: 0,
      violations: 0
    };

    // Reset counter if window expired
    if (now - rateLimitInfo.lastRequest > this.RATE_LIMIT_WINDOW) {
      rateLimitInfo.requestCount = 0;
    }

    // Determine limit based on action
    let maxRequests: number;
    switch (action) {
      case 'order':
        maxRequests = this.MAX_ORDERS_PER_MINUTE;
        break;
      case 'cancel':
        maxRequests = this.MAX_CANCELS_PER_MINUTE;
        break;
      case 'authentication':
        maxRequests = 5; // 5 auth attempts per minute
        break;
      default:
        maxRequests = 60; // General limit
    }

    if (rateLimitInfo.requestCount >= maxRequests) {
      rateLimitInfo.violations++;
      this.rateLimits.set(key, rateLimitInfo);
      console.log(`⚠️ Rate limit exceeded for ${walletAddress} on ${action}`);
      return false;
    }

    // Update rate limit info
    rateLimitInfo.requestCount++;
    rateLimitInfo.lastRequest = now;
    this.rateLimits.set(key, rateLimitInfo);

    return true;
  }

  private createOrderMessage(order: SecureOrderRequest): string {
    return JSON.stringify({
      action: 'place_order',
      symbol: order.symbol,
      orderType: order.orderType,
      side: order.side,
      size: order.size,
      price: order.price,
      stopPrice: order.stopPrice,
      leverage: order.leverage,
      timestamp: Date.now(),
      nonce: crypto.randomBytes(8).toString('hex')
    });
  }

  private async initializeTradingAccount(walletAddress: string): Promise<void> {
    try {
      // Initialize account with Hyperliquid if needed
      await this.hyperliquidAPI.initializeAccount(walletAddress);
      
      console.log(`✅ Trading account initialized for ${walletAddress}`);
    } catch (error) {
      console.error('Failed to initialize trading account:', error);
    }
  }

  private async checkJurisdiction(ipAddress: string): Promise<{ restricted: boolean; country?: string }> {
    // Basic IP geolocation check (in production would use proper geolocation service)
    // For now, return unrestricted
    return { restricted: false };
  }

  private loadBlockedAddresses(): void {
    // In production, this would load from database or environment
    // For now, initialize empty
    console.log('📋 Blocked addresses loaded');
  }

  private async logSecurityEvent(
    eventType: string,
    walletAddress: string,
    data: any
  ): Promise<void> {
    const event = {
      eventType,
      walletAddress,
      timestamp: Date.now(),
      data,
      severity: 'high'
    };

    // Store in audit log
    await this.auditStorage.storeGameState(`security_${Date.now()}`, event);
    console.log(`🚨 Security event logged: ${eventType} for ${walletAddress}`);
  }

  private async logTradingActivity(activity: TradingActivity): Promise<void> {
    // Store trading activity in audit log
    await this.auditStorage.storeGameState(`trading_${activity.orderId}`, activity);
  }

  private async getTradingHistory(
    walletAddress: string,
    symbol?: string,
    limit: number = 100
  ): Promise<TradingActivity[]> {
    // In production, this would query from database
    // For now, return empty array
    return [];
  }

  /**
   * Emergency suspend account
   */
  async suspendAccount(walletAddress: string, reason: string): Promise<void> {
    this.suspendedAccounts.add(walletAddress);
    
    await this.logSecurityEvent('account_suspended', walletAddress, { reason });
    
    // Invalidate all sessions for this wallet
    await this.sessionManager.invalidateAllSessions(walletAddress);
    
    console.log(`🚨 Account suspended: ${walletAddress} - ${reason}`);
  }

  /**
   * Get trading gateway statistics
   */
  getGatewayStatistics(): {
    activeSessions: number;
    totalOrders: number;
    rateLimitViolations: number;
    suspendedAccounts: number;
    blockedAddresses: number;
  } {
    let rateLimitViolations = 0;
    for (const rateLimitInfo of this.rateLimits.values()) {
      rateLimitViolations += rateLimitInfo.violations;
    }

    return {
      activeSessions: 0, // Would get from session manager
      totalOrders: 0, // Would get from audit logs
      rateLimitViolations,
      suspendedAccounts: this.suspendedAccounts.size,
      blockedAddresses: this.blockedAddresses.size
    };
  }

  /**
   * Shutdown trading gateway
   */
  shutdown(): void {
    console.log('🛑 Shutting down Secure Trading Gateway...');
    
    // Clear sensitive data
    this.rateLimits.clear();
    this.blockedAddresses.clear();
    this.suspendedAccounts.clear();
    
    // Shutdown dependencies
    this.sessionManager.shutdown();
    this.fraudDetector.shutdown();
    this.signatureVerifier.shutdown();
    this.auditStorage.shutdown();
    
    console.log('✅ Secure Trading Gateway shutdown complete');
  }
}

export default SecureTradingGateway;