import * as crypto from 'crypto';
import { EncryptedGameStorage } from './EncryptedGameStorage';

interface TradingSession {
  sessionId: string;
  walletAddress: string;
  permissions: string[];
  expiresAt: number;
  ipAddress: string;
  userAgent: string;
  valid: boolean;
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
  clientOrderId?: string;
  leverage?: number;
}

interface AuthenticationRequest {
  walletAddress: string;
  ipAddress: string;
  userAgent: string;
  timestamp: number;
}

interface FraudAnalysisResult {
  suspicious: boolean;
  riskScore: number;
  reason: string;
  confidence: number;
  recommendedActions: string[];
  detectedPatterns: string[];
}

interface TradingPattern {
  walletAddress: string;
  orderFrequency: number;
  averageOrderSize: number;
  favoriteSymbols: string[];
  tradingHours: number[];
  ipAddresses: Set<string>;
  userAgents: Set<string>;
  totalVolume: number;
  winRate: number;
  averageHoldTime: number;
  riskMetrics: {
    maxDrawdown: number;
    sharpeRatio: number;
    volatility: number;
    leverage: number;
  };
  behaviorFlags: string[];
  lastUpdate: number;
  createdAt: number;
}

interface FraudAlert {
  alertId: string;
  walletAddress: string;
  alertType: 'high_frequency' | 'unusual_volume' | 'suspicious_patterns' | 'account_takeover' | 'wash_trading' | 'market_manipulation';
  riskScore: number;
  evidence: any[];
  timestamp: number;
  status: 'active' | 'investigating' | 'resolved' | 'false_positive';
  severity: 'low' | 'medium' | 'high' | 'critical';
}

interface RealTimeMetrics {
  activeUsers: number;
  ordersPerMinute: number;
  totalVolume: number;
  averageRiskScore: number;
  alertsLast24h: number;
  suspiciousActivities: number;
  blockedTransactions: number;
  falsePositiveRate: number;
}

export class TradingFraudDetector {
  private auditStorage: EncryptedGameStorage;
  private tradingPatterns: Map<string, TradingPattern> = new Map();
  private fraudAlerts: Map<string, FraudAlert> = new Map();
  private realTimeActivity: Map<string, any[]> = new Map();
  private ipGeolocation: Map<string, any> = new Map();
  private masterKey: Buffer;

  // Fraud detection thresholds
  private readonly HIGH_FREQUENCY_THRESHOLD = 100; // orders per hour
  private readonly UNUSUAL_VOLUME_THRESHOLD = 1000000; // USD value
  private readonly RAPID_ORDER_THRESHOLD = 10; // orders per minute
  private readonly SUSPICIOUS_SPREAD_THRESHOLD = 0.001; // 0.1%
  private readonly WASH_TRADING_THRESHOLD = 0.8; // similarity score
  private readonly ACCOUNT_TAKEOVER_THRESHOLD = 0.7; // behavioral change score
  private readonly MAX_LEVERAGE_THRESHOLD = 50;
  private readonly RISK_SCORE_THRESHOLD = 75;

  // Monitoring intervals
  private realTimeAnalysisInterval: NodeJS.Timeout;
  private patternUpdateInterval: NodeJS.Timeout;
  private alertProcessingInterval: NodeJS.Timeout;
  private metricsUpdateInterval: NodeJS.Timeout;

  constructor() {
    this.auditStorage = new EncryptedGameStorage();
    this.masterKey = this.deriveMasterKey();
    
    this.startRealTimeAnalysis();
    this.startPatternUpdates();
    this.startAlertProcessing();
    this.startMetricsUpdates();
    
    console.log('🔍 Trading Fraud Detector initialized with real-time analysis');
  }

  /**
   * Analyze authentication request for suspicious patterns
   */
  async analyzeAuthenticationRequest(request: AuthenticationRequest): Promise<FraudAnalysisResult> {
    console.log(`🔐 Analyzing authentication for ${request.walletAddress}`);

    try {
      let riskScore = 0;
      const detectedPatterns: string[] = [];
      const recommendedActions: string[] = [];
      let reason = '';

      // Get or create trading pattern
      let pattern = this.tradingPatterns.get(request.walletAddress);
      if (!pattern) {
        pattern = await this.initializeTradingPattern(request.walletAddress);
      }

      // 1. IP Address Analysis
      const ipRisk = await this.analyzeIPAddress(request.ipAddress, request.walletAddress);
      if (ipRisk.suspicious) {
        riskScore += ipRisk.riskScore;
        detectedPatterns.push('suspicious_ip');
        reason = ipRisk.reason;
      }

      // 2. Geographic Analysis
      const geoRisk = await this.analyzeGeolocation(request.ipAddress, pattern);
      if (geoRisk.suspicious) {
        riskScore += geoRisk.riskScore;
        detectedPatterns.push('geographic_anomaly');
        reason += '; ' + geoRisk.reason;
      }

      // 3. User Agent Analysis
      const uaRisk = this.analyzeUserAgent(request.userAgent, pattern);
      if (uaRisk.suspicious) {
        riskScore += uaRisk.riskScore;
        detectedPatterns.push('user_agent_anomaly');
        reason += '; ' + uaRisk.reason;
      }

      // 4. Temporal Analysis
      const timeRisk = this.analyzeLoginTiming(request.timestamp, pattern);
      if (timeRisk.suspicious) {
        riskScore += timeRisk.riskScore;
        detectedPatterns.push('unusual_timing');
        reason += '; ' + timeRisk.reason;
      }

      // 5. Account Takeover Detection
      const takeoverRisk = this.detectAccountTakeover(request, pattern);
      if (takeoverRisk.suspicious) {
        riskScore += takeoverRisk.riskScore;
        detectedPatterns.push('potential_takeover');
        reason += '; ' + takeoverRisk.reason;
        recommendedActions.push('require_additional_verification');
      }

      // Determine final assessment
      const suspicious = riskScore >= this.RISK_SCORE_THRESHOLD;
      const confidence = Math.min(riskScore / 100, 1.0);

      if (suspicious) {
        recommendedActions.push('enhanced_monitoring', 'limit_trading_volume');
        
        if (riskScore >= 90) {
          recommendedActions.push('block_account', 'manual_review');
        }
      }

      // Update pattern with new data
      await this.updatePattern(pattern, request);

      // Create alert if necessary
      if (suspicious) {
        await this.createFraudAlert({
          walletAddress: request.walletAddress,
          alertType: 'account_takeover',
          riskScore,
          evidence: [request, detectedPatterns],
          severity: riskScore >= 90 ? 'critical' : 'high'
        });
      }

      console.log(`📊 Authentication analysis: ${suspicious ? 'SUSPICIOUS' : 'CLEAN'} (risk: ${riskScore})`);

      return {
        suspicious,
        riskScore,
        reason: reason || 'No suspicious patterns detected',
        confidence,
        recommendedActions,
        detectedPatterns
      };

    } catch (error) {
      console.error('Authentication analysis failed:', error);
      return {
        suspicious: true,
        riskScore: 100,
        reason: 'Analysis failed - blocking for safety',
        confidence: 1.0,
        recommendedActions: ['block_account', 'manual_review'],
        detectedPatterns: ['analysis_error']
      };
    }
  }

  /**
   * Analyze trading order for suspicious patterns
   */
  async analyzeOrder(order: OrderRequest, session: TradingSession): Promise<FraudAnalysisResult> {
    console.log(`📈 Analyzing order: ${order.symbol} ${order.side} ${order.size}`);

    try {
      let riskScore = 0;
      const detectedPatterns: string[] = [];
      const recommendedActions: string[] = [];
      let reason = '';

      // Get trading pattern
      let pattern = this.tradingPatterns.get(session.walletAddress);
      if (!pattern) {
        pattern = await this.initializeTradingPattern(session.walletAddress);
      }

      // 1. High Frequency Trading Detection
      const hftRisk = await this.detectHighFrequencyTrading(session.walletAddress, order);
      if (hftRisk.suspicious) {
        riskScore += hftRisk.riskScore;
        detectedPatterns.push('high_frequency_trading');
        reason = hftRisk.reason;
      }

      // 2. Unusual Volume Detection
      const volumeRisk = this.detectUnusualVolume(order, pattern);
      if (volumeRisk.suspicious) {
        riskScore += volumeRisk.riskScore;
        detectedPatterns.push('unusual_volume');
        reason += '; ' + volumeRisk.reason;
      }

      // 3. Market Manipulation Detection
      const manipulationRisk = await this.detectMarketManipulation(order, session);
      if (manipulationRisk.suspicious) {
        riskScore += manipulationRisk.riskScore;
        detectedPatterns.push('market_manipulation');
        reason += '; ' + manipulationRisk.reason;
      }

      // 4. Wash Trading Detection
      const washRisk = await this.detectWashTrading(order, session.walletAddress);
      if (washRisk.suspicious) {
        riskScore += washRisk.riskScore;
        detectedPatterns.push('wash_trading');
        reason += '; ' + washRisk.reason;
      }

      // 5. Pump and Dump Detection
      const pumpDumpRisk = await this.detectPumpAndDump(order, session);
      if (pumpDumpRisk.suspicious) {
        riskScore += pumpDumpRisk.riskScore;
        detectedPatterns.push('pump_and_dump');
        reason += '; ' + pumpDumpRisk.reason;
      }

      // 6. Excessive Leverage Detection
      const leverageRisk = this.detectExcessiveLeverage(order, pattern);
      if (leverageRisk.suspicious) {
        riskScore += leverageRisk.riskScore;
        detectedPatterns.push('excessive_leverage');
        reason += '; ' + leverageRisk.reason;
      }

      // 7. Spoofing Detection
      const spoofingRisk = await this.detectSpoofing(order, session.walletAddress);
      if (spoofingRisk.suspicious) {
        riskScore += spoofingRisk.riskScore;
        detectedPatterns.push('spoofing');
        reason += '; ' + spoofingRisk.reason;
      }

      // Determine final assessment
      const suspicious = riskScore >= this.RISK_SCORE_THRESHOLD;
      const confidence = Math.min(riskScore / 100, 1.0);

      if (suspicious) {
        recommendedActions.push('enhanced_monitoring', 'limit_order_size');
        
        if (riskScore >= 90) {
          recommendedActions.push('block_order', 'manual_review');
        }
      }

      // Update trading pattern
      await this.updatePatternWithOrder(pattern, order);

      // Create alert if necessary
      if (suspicious) {
        await this.createFraudAlert({
          walletAddress: session.walletAddress,
          alertType: this.determineAlertType(detectedPatterns),
          riskScore,
          evidence: [order, session, detectedPatterns],
          severity: riskScore >= 90 ? 'critical' : riskScore >= 75 ? 'high' : 'medium'
        });
      }

      console.log(`📊 Order analysis: ${suspicious ? 'SUSPICIOUS' : 'CLEAN'} (risk: ${riskScore})`);

      return {
        suspicious,
        riskScore,
        reason: reason || 'No suspicious patterns detected',
        confidence,
        recommendedActions,
        detectedPatterns
      };

    } catch (error) {
      console.error('Order analysis failed:', error);
      return {
        suspicious: true,
        riskScore: 100,
        reason: 'Analysis failed - blocking for safety',
        confidence: 1.0,
        recommendedActions: ['block_order', 'manual_review'],
        detectedPatterns: ['analysis_error']
      };
    }
  }

  /**
   * Get real-time fraud metrics
   */
  getRealTimeMetrics(): RealTimeMetrics {
    const now = Date.now();
    const last24h = now - 24 * 60 * 60 * 1000;

    const activeUsers = this.tradingPatterns.size;
    const recentAlerts = Array.from(this.fraudAlerts.values())
      .filter(alert => alert.timestamp > last24h);

    const totalRiskScore = Array.from(this.tradingPatterns.values())
      .reduce((sum, pattern) => sum + this.calculateRiskScore(pattern), 0);
    const averageRiskScore = activeUsers > 0 ? totalRiskScore / activeUsers : 0;

    const falsePositives = recentAlerts.filter(a => a.status === 'false_positive').length;
    const falsePositiveRate = recentAlerts.length > 0 ? falsePositives / recentAlerts.length : 0;

    return {
      activeUsers,
      ordersPerMinute: this.calculateOrdersPerMinute(),
      totalVolume: this.calculateTotalVolume(),
      averageRiskScore,
      alertsLast24h: recentAlerts.length,
      suspiciousActivities: recentAlerts.filter(a => a.severity === 'high' || a.severity === 'critical').length,
      blockedTransactions: this.calculateBlockedTransactions(),
      falsePositiveRate
    };
  }

  // PRIVATE DETECTION METHODS

  private async initializeTradingPattern(walletAddress: string): Promise<TradingPattern> {
    const pattern: TradingPattern = {
      walletAddress,
      orderFrequency: 0,
      averageOrderSize: 0,
      favoriteSymbols: [],
      tradingHours: [],
      ipAddresses: new Set(),
      userAgents: new Set(),
      totalVolume: 0,
      winRate: 0,
      averageHoldTime: 0,
      riskMetrics: {
        maxDrawdown: 0,
        sharpeRatio: 0,
        volatility: 0,
        leverage: 1
      },
      behaviorFlags: [],
      lastUpdate: Date.now(),
      createdAt: Date.now()
    };

    this.tradingPatterns.set(walletAddress, pattern);
    return pattern;
  }

  private async analyzeIPAddress(ipAddress: string, walletAddress: string): Promise<{ suspicious: boolean; riskScore: number; reason: string }> {
    // Check if IP is from known suspicious ranges
    const suspiciousRanges = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']; // Example
    
    // Check for VPN/Proxy usage
    const isVPN = await this.checkVPNUsage(ipAddress);
    if (isVPN) {
      return {
        suspicious: true,
        riskScore: 30,
        reason: 'VPN/Proxy usage detected'
      };
    }

    // Check for multiple accounts from same IP
    const accountsFromIP = Array.from(this.tradingPatterns.values())
      .filter(pattern => pattern.ipAddresses.has(ipAddress)).length;
    
    if (accountsFromIP > 5) {
      return {
        suspicious: true,
        riskScore: 25,
        reason: 'Multiple accounts from same IP'
      };
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  private async analyzeGeolocation(ipAddress: string, pattern: TradingPattern): Promise<{ suspicious: boolean; riskScore: number; reason: string }> {
    const geo = await this.getGeolocation(ipAddress);
    if (!geo) {
      return { suspicious: false, riskScore: 0, reason: '' };
    }

    // Check for rapid geographic changes
    const recentGeoChanges = this.getRecentGeographicChanges(pattern.walletAddress);
    if (recentGeoChanges > 2) {
      return {
        suspicious: true,
        riskScore: 40,
        reason: 'Rapid geographic location changes'
      };
    }

    // Check for high-risk jurisdictions
    const highRiskCountries = ['CN', 'RU', 'IR', 'KP']; // Example
    if (highRiskCountries.includes(geo.country)) {
      return {
        suspicious: true,
        riskScore: 20,
        reason: 'Access from high-risk jurisdiction'
      };
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  private analyzeUserAgent(userAgent: string, pattern: TradingPattern): { suspicious: boolean; riskScore: number; reason: string } {
    // Check for automated/bot user agents
    const botPatterns = [/bot/i, /crawler/i, /spider/i, /curl/i, /python/i, /requests/i];
    const isBot = botPatterns.some(pattern => pattern.test(userAgent));
    
    if (isBot) {
      return {
        suspicious: true,
        riskScore: 35,
        reason: 'Automated trading bot detected'
      };
    }

    // Check for unusual user agent diversity
    if (pattern.userAgents.size > 10) {
      return {
        suspicious: true,
        riskScore: 20,
        reason: 'Excessive user agent diversity'
      };
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  private analyzeLoginTiming(timestamp: number, pattern: TradingPattern): { suspicious: boolean; riskScore: number; reason: string } {
    const hour = new Date(timestamp).getHours();
    
    // Check for 24/7 trading (potential bot)
    const hourDistribution = this.calculateHourDistribution(pattern.tradingHours);
    const activeHours = hourDistribution.filter(count => count > 0).length;
    
    if (activeHours >= 20) { // Active in 20+ hours per day
      return {
        suspicious: true,
        riskScore: 30,
        reason: '24/7 trading pattern detected'
      };
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  private detectAccountTakeover(request: AuthenticationRequest, pattern: TradingPattern): { suspicious: boolean; riskScore: number; reason: string } {
    // Calculate behavioral change score
    const ipConsistency = pattern.ipAddresses.has(request.ipAddress) ? 1 : 0;
    const uaConsistency = pattern.userAgents.has(request.userAgent) ? 1 : 0;
    
    const behaviorScore = (ipConsistency + uaConsistency) / 2;
    
    if (behaviorScore < this.ACCOUNT_TAKEOVER_THRESHOLD) {
      return {
        suspicious: true,
        riskScore: 50,
        reason: 'Significant behavioral change detected'
      };
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  private async detectHighFrequencyTrading(walletAddress: string, order: OrderRequest): Promise<{ suspicious: boolean; riskScore: number; reason: string }> {
    const recentActivity = this.getRecentActivity(walletAddress, 3600000); // Last hour
    const orderCount = recentActivity.filter(activity => activity.type === 'order').length;
    
    if (orderCount > this.HIGH_FREQUENCY_THRESHOLD) {
      return {
        suspicious: true,
        riskScore: 45,
        reason: `High frequency trading: ${orderCount} orders in last hour`
      };
    }

    // Check for rapid-fire orders
    const lastMinuteOrders = this.getRecentActivity(walletAddress, 60000).length;
    if (lastMinuteOrders > this.RAPID_ORDER_THRESHOLD) {
      return {
        suspicious: true,
        riskScore: 35,
        reason: `Rapid-fire trading: ${lastMinuteOrders} orders in last minute`
      };
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  private detectUnusualVolume(order: OrderRequest, pattern: TradingPattern): { suspicious: boolean; riskScore: number; reason: string } {
    const orderValue = order.size * (order.price || 1);
    
    // Check against historical average
    if (pattern.averageOrderSize > 0) {
      const volumeRatio = orderValue / pattern.averageOrderSize;
      if (volumeRatio > 10) { // 10x larger than average
        return {
          suspicious: true,
          riskScore: 30,
          reason: `Order size ${volumeRatio.toFixed(1)}x larger than average`
        };
      }
    }

    // Check absolute threshold
    if (orderValue > this.UNUSUAL_VOLUME_THRESHOLD) {
      return {
        suspicious: true,
        riskScore: 25,
        reason: `Unusually large order value: $${orderValue.toLocaleString()}`
      };
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  private async detectMarketManipulation(order: OrderRequest, session: TradingSession): Promise<{ suspicious: boolean; riskScore: number; reason: string }> {
    // Check for orders with very tight spreads (potential front-running)
    if (order.orderType === 'limit' && order.price) {
      const marketPrice = await this.getMarketPrice(order.symbol);
      if (marketPrice) {
        const spread = Math.abs(order.price - marketPrice) / marketPrice;
        if (spread < this.SUSPICIOUS_SPREAD_THRESHOLD) {
          return {
            suspicious: true,
            riskScore: 40,
            reason: 'Suspicious spread - potential front-running'
          };
        }
      }
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  private async detectWashTrading(order: OrderRequest, walletAddress: string): Promise<{ suspicious: boolean; riskScore: number; reason: string }> {
    // Look for matching orders from correlated accounts
    const correlatedAccounts = await this.findCorrelatedAccounts(walletAddress);
    
    for (const correlatedWallet of correlatedAccounts) {
      const recentOrders = this.getRecentActivity(correlatedWallet, 300000); // Last 5 minutes
      const matchingOrders = recentOrders.filter(activity => 
        activity.type === 'order' &&
        activity.symbol === order.symbol &&
        activity.side !== order.side &&
        Math.abs(activity.size - order.size) / order.size < 0.1 // Within 10%
      );

      if (matchingOrders.length > 0) {
        return {
          suspicious: true,
          riskScore: 60,
          reason: 'Potential wash trading with correlated account'
        };
      }
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  private async detectPumpAndDump(order: OrderRequest, session: TradingSession): Promise<{ suspicious: boolean; riskScore: number; reason: string }> {
    // Check for coordinated buying followed by selling
    const recentActivity = this.getRecentActivity(session.walletAddress, 1800000); // Last 30 minutes
    const buyOrders = recentActivity.filter(a => a.type === 'order' && a.side === 'buy' && a.symbol === order.symbol);
    const sellOrders = recentActivity.filter(a => a.type === 'order' && a.side === 'sell' && a.symbol === order.symbol);

    if (buyOrders.length > 5 && order.side === 'sell') {
      const totalBuyVolume = buyOrders.reduce((sum, o) => sum + o.size, 0);
      if (order.size > totalBuyVolume * 0.8) {
        return {
          suspicious: true,
          riskScore: 55,
          reason: 'Potential pump and dump pattern'
        };
      }
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  private detectExcessiveLeverage(order: OrderRequest, pattern: TradingPattern): { suspicious: boolean; riskScore: number; reason: string } {
    if (order.leverage && order.leverage > this.MAX_LEVERAGE_THRESHOLD) {
      return {
        suspicious: true,
        riskScore: 25,
        reason: `Excessive leverage: ${order.leverage}x`
      };
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  private async detectSpoofing(order: OrderRequest, walletAddress: string): Promise<{ suspicious: boolean; riskScore: number; reason: string }> {
    // Look for large orders that are quickly cancelled
    const recentCancellations = this.getRecentActivity(walletAddress, 60000) // Last minute
      .filter(activity => activity.type === 'cancel' && activity.symbol === order.symbol);

    if (recentCancellations.length > 3 && order.size > 100) {
      return {
        suspicious: true,
        riskScore: 45,
        reason: 'Potential spoofing - large orders with frequent cancellations'
      };
    }

    return { suspicious: false, riskScore: 0, reason: '' };
  }

  // HELPER METHODS

  private getRecentActivity(walletAddress: string, timeWindow: number): any[] {
    const activities = this.realTimeActivity.get(walletAddress) || [];
    const cutoff = Date.now() - timeWindow;
    return activities.filter(activity => activity.timestamp > cutoff);
  }

  private async getMarketPrice(symbol: string): Promise<number | null> {
    // In production, this would fetch from price feed
    return null;
  }

  private async findCorrelatedAccounts(walletAddress: string): Promise<string[]> {
    const pattern = this.tradingPatterns.get(walletAddress);
    if (!pattern) return [];

    const correlated: string[] = [];
    
    for (const [otherWallet, otherPattern] of this.tradingPatterns.entries()) {
      if (otherWallet === walletAddress) continue;

      // Check for shared IP addresses
      const sharedIPs = Array.from(pattern.ipAddresses).filter(ip => 
        otherPattern.ipAddresses.has(ip)
      );

      if (sharedIPs.length > 0) {
        correlated.push(otherWallet);
      }
    }

    return correlated;
  }

  private calculateRiskScore(pattern: TradingPattern): number {
    let score = 0;

    // High frequency trading
    if (pattern.orderFrequency > this.HIGH_FREQUENCY_THRESHOLD) {
      score += 20;
    }

    // Multiple IPs
    if (pattern.ipAddresses.size > 5) {
      score += 15;
    }

    // Multiple user agents
    if (pattern.userAgents.size > 10) {
      score += 15;
    }

    // High leverage
    if (pattern.riskMetrics.leverage > this.MAX_LEVERAGE_THRESHOLD) {
      score += 20;
    }

    // Behavior flags
    score += pattern.behaviorFlags.length * 10;

    return Math.min(100, score);
  }

  private calculateOrdersPerMinute(): number {
    const now = Date.now();
    const oneMinuteAgo = now - 60000;
    
    let totalOrders = 0;
    for (const activities of this.realTimeActivity.values()) {
      totalOrders += activities.filter(a => 
        a.type === 'order' && a.timestamp > oneMinuteAgo
      ).length;
    }

    return totalOrders;
  }

  private calculateTotalVolume(): number {
    return Array.from(this.tradingPatterns.values())
      .reduce((sum, pattern) => sum + pattern.totalVolume, 0);
  }

  private calculateBlockedTransactions(): number {
    const now = Date.now();
    const oneDayAgo = now - 24 * 60 * 60 * 1000;
    
    return Array.from(this.fraudAlerts.values())
      .filter(alert => 
        alert.timestamp > oneDayAgo && 
        (alert.severity === 'high' || alert.severity === 'critical')
      ).length;
  }

  private async updatePattern(pattern: TradingPattern, request: AuthenticationRequest): Promise<void> {
    pattern.ipAddresses.add(request.ipAddress);
    pattern.userAgents.add(request.userAgent);
    pattern.lastUpdate = Date.now();
    
    await this.auditStorage.storeGameState(`pattern_${pattern.walletAddress}`, pattern);
  }

  private async updatePatternWithOrder(pattern: TradingPattern, order: OrderRequest): Promise<void> {
    pattern.orderFrequency += 1;
    pattern.totalVolume += order.size * (order.price || 1);
    pattern.averageOrderSize = pattern.totalVolume / pattern.orderFrequency;
    
    if (!pattern.favoriteSymbols.includes(order.symbol)) {
      pattern.favoriteSymbols.push(order.symbol);
    }

    if (order.leverage) {
      pattern.riskMetrics.leverage = Math.max(pattern.riskMetrics.leverage, order.leverage);
    }

    pattern.lastUpdate = Date.now();
    
    await this.auditStorage.storeGameState(`pattern_${pattern.walletAddress}`, pattern);
  }

  private async createFraudAlert(alertData: {
    walletAddress: string;
    alertType: FraudAlert['alertType'];
    riskScore: number;
    evidence: any[];
    severity: FraudAlert['severity'];
  }): Promise<void> {
    const alertId = this.generateAlertId();
    
    const alert: FraudAlert = {
      alertId,
      ...alertData,
      timestamp: Date.now(),
      status: 'active'
    };

    this.fraudAlerts.set(alertId, alert);
    await this.auditStorage.storeGameState(`fraud_alert_${alertId}`, alert);
    
    console.log(`🚨 Fraud alert created: ${alert.alertType} for ${alert.walletAddress} (${alert.severity})`);
  }

  private determineAlertType(patterns: string[]): FraudAlert['alertType'] {
    if (patterns.includes('high_frequency_trading')) return 'high_frequency';
    if (patterns.includes('wash_trading')) return 'wash_trading';
    if (patterns.includes('market_manipulation')) return 'market_manipulation';
    if (patterns.includes('potential_takeover')) return 'account_takeover';
    if (patterns.includes('unusual_volume')) return 'unusual_volume';
    return 'suspicious_patterns';
  }

  private generateAlertId(): string {
    return `fraud_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  }

  private async checkVPNUsage(ipAddress: string): Promise<boolean> {
    // In production, this would use a VPN detection service
    return false;
  }

  private async getGeolocation(ipAddress: string): Promise<any> {
    // In production, this would use a geolocation service
    return this.ipGeolocation.get(ipAddress);
  }

  private getRecentGeographicChanges(walletAddress: string): number {
    // Calculate geographic changes in last 24 hours
    return 0;
  }

  private calculateHourDistribution(hours: number[]): number[] {
    const distribution = new Array(24).fill(0);
    hours.forEach(hour => distribution[hour]++);
    return distribution;
  }

  private deriveMasterKey(): Buffer {
    const password = process.env.FRAUD_DETECTOR_KEY || 'default_fraud_key';
    const salt = Buffer.from('trading_fraud_salt_2024', 'utf8');
    return crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256');
  }

  // MONITORING TASKS

  private startRealTimeAnalysis(): void {
    this.realTimeAnalysisInterval = setInterval(() => {
      this.performRealTimeAnalysis();
    }, 10000); // Every 10 seconds
  }

  private performRealTimeAnalysis(): void {
    // Analyze recent patterns for all active users
    const now = Date.now();
    const recentThreshold = now - 300000; // Last 5 minutes

    for (const [walletAddress, pattern] of this.tradingPatterns.entries()) {
      if (pattern.lastUpdate > recentThreshold) {
        const riskScore = this.calculateRiskScore(pattern);
        if (riskScore > this.RISK_SCORE_THRESHOLD) {
          this.createFraudAlert({
            walletAddress,
            alertType: 'suspicious_patterns',
            riskScore,
            evidence: [pattern.behaviorFlags],
            severity: riskScore >= 90 ? 'critical' : 'high'
          });
        }
      }
    }
  }

  private startPatternUpdates(): void {
    this.patternUpdateInterval = setInterval(() => {
      this.updateAllPatterns();
    }, 60000); // Every minute
  }

  private updateAllPatterns(): void {
    // Update pattern metrics for all users
    for (const pattern of this.tradingPatterns.values()) {
      // Decay old metrics
      pattern.orderFrequency *= 0.99;
    }
  }

  private startAlertProcessing(): void {
    this.alertProcessingInterval = setInterval(() => {
      this.processAlerts();
    }, 30000); // Every 30 seconds
  }

  private processAlerts(): void {
    const now = Date.now();
    const alertsToProcess = Array.from(this.fraudAlerts.values())
      .filter(alert => alert.status === 'active');

    for (const alert of alertsToProcess) {
      // Auto-resolve low severity alerts after 1 hour
      if (alert.severity === 'low' && now - alert.timestamp > 3600000) {
        alert.status = 'resolved';
      }
    }
  }

  private startMetricsUpdates(): void {
    this.metricsUpdateInterval = setInterval(() => {
      this.updateMetrics();
    }, 30000); // Every 30 seconds
  }

  private updateMetrics(): void {
    const metrics = this.getRealTimeMetrics();
    console.log(`📊 Fraud metrics: ${metrics.activeUsers} users, ${metrics.alertsLast24h} alerts, avg risk: ${metrics.averageRiskScore.toFixed(1)}`);
  }

  /**
   * Get fraud alerts for investigation
   */
  async getFraudAlerts(status?: FraudAlert['status']): Promise<FraudAlert[]> {
    let alerts = Array.from(this.fraudAlerts.values());
    
    if (status) {
      alerts = alerts.filter(alert => alert.status === status);
    }

    return alerts.sort((a, b) => b.timestamp - a.timestamp);
  }

  /**
   * Update alert status
   */
  async updateAlertStatus(alertId: string, status: FraudAlert['status']): Promise<void> {
    const alert = this.fraudAlerts.get(alertId);
    if (alert) {
      alert.status = status;
      await this.auditStorage.storeGameState(`fraud_alert_${alertId}`, alert);
    }
  }

  /**
   * Get trading pattern for wallet
   */
  getTradingPattern(walletAddress: string): TradingPattern | null {
    return this.tradingPatterns.get(walletAddress) || null;
  }

  /**
   * Shutdown fraud detector
   */
  shutdown(): void {
    console.log('🛑 Shutting down Trading Fraud Detector...');

    // Clear intervals
    if (this.realTimeAnalysisInterval) clearInterval(this.realTimeAnalysisInterval);
    if (this.patternUpdateInterval) clearInterval(this.patternUpdateInterval);
    if (this.alertProcessingInterval) clearInterval(this.alertProcessingInterval);
    if (this.metricsUpdateInterval) clearInterval(this.metricsUpdateInterval);

    // Clear sensitive data
    this.tradingPatterns.clear();
    this.fraudAlerts.clear();
    this.realTimeActivity.clear();
    this.ipGeolocation.clear();
    this.masterKey.fill(0);

    console.log('✅ Trading Fraud Detector shutdown complete');
  }
}

export default TradingFraudDetector;