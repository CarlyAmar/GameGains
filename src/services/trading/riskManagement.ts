export interface RiskLimits {
  maxPositionSize: number; // As percentage of account balance
  maxLeverage: number;
  maxDailyLoss: number; // As percentage of account balance
  maxDrawdown: number; // Maximum portfolio drawdown
  maxOrderSize: number; // Maximum single order size in USD
  maxOpenPositions: number;
  allowedCoins: string[];
  blacklistedCoins: string[];
  requireStopLoss: boolean;
  maxSlippage: number; // As percentage
  tradingHours: { start: number; end: number }[];
}

export interface PositionRisk {
  coin: string;
  size: number;
  entryPrice: number;
  currentPrice: number;
  leverage: number;
  unrealizedPnl: number;
  liquidationPrice: number;
  marginUsed: number;
  riskScore: number; // 0-100
  stopLossPrice?: number;
  takeProfitPrice?: number;
  riskWarnings: string[];
}

export interface AccountRisk {
  totalEquity: number;
  marginUsed: number;
  freeMargin: number;
  marginRatio: number;
  dailyPnl: number;
  weeklyPnl: number;
  monthlyPnl: number;
  maxDrawdown: number;
  currentDrawdown: number;
  totalPositions: number;
  riskScore: number; // 0-100 (100 = highest risk)
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  violations: RiskViolation[];
}

export interface RiskViolation {
  type: 'position_size' | 'leverage' | 'daily_loss' | 'drawdown' | 'correlation' | 'concentration' | 'margin' | 'blacklist';
  severity: 'warning' | 'danger' | 'critical';
  message: string;
  coin?: string;
  value: number;
  limit: number;
  timestamp: number;
  action: 'reduce_position' | 'close_position' | 'stop_trading' | 'margin_call' | 'none';
}

export interface TradeValidation {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  recommendations: string[];
  maxAllowedSize: number;
  maxAllowedLeverage: number;
  requiredMargin: number;
  impactOnRisk: {
    newRiskScore: number;
    marginRatio: number;
    concentrationRisk: number;
  };
}

export interface AutoStopLoss {
  enabled: boolean;
  percentage: number; // Stop loss at X% loss
  trailingStop: boolean;
  trailingDistance: number; // Trailing stop distance in %
}

export interface RiskAlert {
  id: string;
  type: 'margin_call' | 'stop_loss' | 'position_limit' | 'daily_loss' | 'drawdown' | 'correlation';
  severity: 'info' | 'warning' | 'danger' | 'critical';
  message: string;
  coin?: string;
  timestamp: number;
  acknowledged: boolean;
  autoAction?: 'close_position' | 'reduce_leverage' | 'stop_trading';
}

export class RiskManagementSystem {
  private riskLimits: RiskLimits;
  private positions: Map<string, PositionRisk> = new Map();
  private dailyPnlHistory: { date: string; pnl: number }[] = [];
  private riskAlerts: RiskAlert[] = [];
  private autoStopLossConfig: AutoStopLoss;
  private emergencyMode = false;
  private tradingEnabled = true;

  constructor(riskLimits: Partial<RiskLimits> = {}) {
    this.riskLimits = {
      maxPositionSize: 0.1, // 10% of account
      maxLeverage: 20,
      maxDailyLoss: 0.05, // 5% daily loss limit
      maxDrawdown: 0.15, // 15% max drawdown
      maxOrderSize: 100000, // $100k USD
      maxOpenPositions: 10,
      allowedCoins: ['BTC', 'ETH', 'SOL', 'AVAX', 'MATIC', 'LINK', 'UNI'],
      blacklistedCoins: [],
      requireStopLoss: true,
      maxSlippage: 0.02, // 2%
      tradingHours: [{ start: 0, end: 23 }], // 24/7 by default
      ...riskLimits
    };

    this.autoStopLossConfig = {
      enabled: true,
      percentage: 0.05, // 5% stop loss
      trailingStop: false,
      trailingDistance: 0.02 // 2% trailing distance
    };

    this.startRiskMonitoring();
  }

  // Validate a new trade before execution
  validateTrade(
    coin: string,
    size: number,
    price: number,
    leverage: number,
    orderType: 'buy' | 'sell',
    accountBalance: number
  ): TradeValidation {
    const errors: string[] = [];
    const warnings: string[] = [];
    const recommendations: string[] = [];

    // Check if trading is enabled
    if (!this.tradingEnabled) {
      errors.push('Trading is currently disabled due to risk management');
    }

    if (this.emergencyMode) {
      errors.push('Emergency mode active - only position closing allowed');
    }

    // Check blacklisted coins
    if (this.riskLimits.blacklistedCoins.includes(coin)) {
      errors.push(`Trading ${coin} is blacklisted`);
    }

    // Check allowed coins
    if (!this.riskLimits.allowedCoins.includes(coin)) {
      errors.push(`Trading ${coin} is not allowed`);
    }

    // Check trading hours
    const currentHour = new Date().getHours();
    const isTradingHour = this.riskLimits.tradingHours.some(
      hours => currentHour >= hours.start && currentHour <= hours.end
    );

    if (!isTradingHour) {
      errors.push('Trading is restricted during current hours');
    }

    // Calculate position value
    const positionValue = size * price;
    const leveragedValue = positionValue * leverage;

    // Check order size limit
    if (positionValue > this.riskLimits.maxOrderSize) {
      errors.push(`Order size ${positionValue.toFixed(2)} exceeds maximum ${this.riskLimits.maxOrderSize}`);
    }

    // Check position size limit
    const positionSizePercentage = leveragedValue / accountBalance;
    if (positionSizePercentage > this.riskLimits.maxPositionSize) {
      const maxAllowed = (accountBalance * this.riskLimits.maxPositionSize) / leverage;
      errors.push(`Position size ${(positionSizePercentage * 100).toFixed(1)}% exceeds maximum ${(this.riskLimits.maxPositionSize * 100).toFixed(1)}%`);
    }

    // Check leverage limit
    if (leverage > this.riskLimits.maxLeverage) {
      errors.push(`Leverage ${leverage}x exceeds maximum ${this.riskLimits.maxLeverage}x`);
    }

    // Check maximum open positions
    if (this.positions.size >= this.riskLimits.maxOpenPositions) {
      errors.push(`Maximum open positions (${this.riskLimits.maxOpenPositions}) reached`);
    }

    // Check concentration risk (same coin)
    const existingPosition = this.positions.get(coin);
    if (existingPosition) {
      const newTotalSize = Math.abs(existingPosition.size) + size;
      const newPositionValue = newTotalSize * price * leverage;
      const newConcentration = newPositionValue / accountBalance;
      
      if (newConcentration > this.riskLimits.maxPositionSize * 1.5) {
        warnings.push(`High concentration in ${coin}: ${(newConcentration * 100).toFixed(1)}%`);
      }
    }

    // Calculate required margin
    const requiredMargin = positionValue / leverage;
    
    // Check margin requirements
    const currentAccount = this.calculateAccountRisk(accountBalance);
    const newMarginUsed = currentAccount.marginUsed + requiredMargin;
    const newMarginRatio = newMarginUsed / accountBalance;
    
    if (newMarginRatio > 0.8) { // 80% margin usage warning
      warnings.push(`High margin usage: ${(newMarginRatio * 100).toFixed(1)}%`);
    }

    if (newMarginRatio > 0.95) { // 95% margin usage error
      errors.push('Insufficient margin for this trade');
    }

    // Stop loss requirement
    if (this.riskLimits.requireStopLoss && leverage > 1) {
      recommendations.push('Consider setting a stop loss for this leveraged position');
    }

    // Calculate new risk score
    const currentRiskScore = currentAccount.riskScore;
    const riskIncrease = this.calculateRiskIncrease(coin, size, leverage, accountBalance);
    const newRiskScore = Math.min(100, currentRiskScore + riskIncrease);

    if (newRiskScore > 80) {
      warnings.push(`High risk score: ${newRiskScore.toFixed(0)}/100`);
    }

    if (newRiskScore > 95) {
      errors.push('Risk score too high for this trade');
    }

    // Calculate maximum allowed values
    const maxAllowedSize = (accountBalance * this.riskLimits.maxPositionSize) / (price * leverage);
    const maxAllowedLeverage = Math.min(
      this.riskLimits.maxLeverage,
      (accountBalance * this.riskLimits.maxPositionSize) / positionValue
    );

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      recommendations,
      maxAllowedSize,
      maxAllowedLeverage,
      requiredMargin,
      impactOnRisk: {
        newRiskScore,
        marginRatio: newMarginRatio,
        concentrationRisk: newConcentration || positionSizePercentage
      }
    };
  }

  // Update position data
  updatePosition(
    coin: string,
    size: number,
    entryPrice: number,
    currentPrice: number,
    leverage: number,
    marginUsed: number,
    liquidationPrice?: number
  ): void {
    const unrealizedPnl = (currentPrice - entryPrice) * size;
    const riskScore = this.calculatePositionRisk(coin, size, entryPrice, currentPrice, leverage, liquidationPrice);
    const riskWarnings: string[] = [];

    // Check for risk warnings
    if (liquidationPrice) {
      const liquidationDistance = Math.abs(currentPrice - liquidationPrice) / currentPrice;
      if (liquidationDistance < 0.1) { // Less than 10% from liquidation
        riskWarnings.push('Close to liquidation price');
      }
    }

    if (unrealizedPnl < 0 && Math.abs(unrealizedPnl) > marginUsed * 0.5) {
      riskWarnings.push('Large unrealized loss');
    }

    const position: PositionRisk = {
      coin,
      size,
      entryPrice,
      currentPrice,
      leverage,
      unrealizedPnl,
      liquidationPrice: liquidationPrice || 0,
      marginUsed,
      riskScore,
      riskWarnings
    };

    this.positions.set(coin, position);
    this.checkAutoStopLoss(position);
    this.generateRiskAlerts();
  }

  // Remove closed position
  closePosition(coin: string): void {
    this.positions.delete(coin);
  }

  // Calculate account-wide risk
  calculateAccountRisk(totalEquity: number): AccountRisk {
    const marginUsed = Array.from(this.positions.values())
      .reduce((sum, pos) => sum + pos.marginUsed, 0);
    
    const freeMargin = totalEquity - marginUsed;
    const marginRatio = totalEquity > 0 ? marginUsed / totalEquity : 0;
    
    const totalUnrealizedPnl = Array.from(this.positions.values())
      .reduce((sum, pos) => sum + pos.unrealizedPnl, 0);

    // Calculate daily PnL
    const today = new Date().toISOString().split('T')[0];
    const todayPnl = this.dailyPnlHistory.find(entry => entry.date === today)?.pnl || 0;
    
    // Calculate risk score (0-100)
    let riskScore = 0;
    riskScore += marginRatio * 40; // Margin usage (max 40 points)
    riskScore += Math.min(this.positions.size / this.riskLimits.maxOpenPositions * 20, 20); // Position count (max 20 points)
    riskScore += Math.min(Math.abs(todayPnl) / (totalEquity * this.riskLimits.maxDailyLoss) * 20, 20); // Daily loss (max 20 points)
    riskScore += this.calculateConcentrationRisk() * 20; // Concentration risk (max 20 points)

    // Determine risk level
    let riskLevel: 'low' | 'medium' | 'high' | 'critical' = 'low';
    if (riskScore > 30) riskLevel = 'medium';
    if (riskScore > 60) riskLevel = 'high';
    if (riskScore > 85) riskLevel = 'critical';

    // Generate violations
    const violations = this.generateViolations(totalEquity, marginRatio, todayPnl);

    return {
      totalEquity,
      marginUsed,
      freeMargin,
      marginRatio,
      dailyPnl: todayPnl,
      weeklyPnl: this.calculateWeeklyPnl(),
      monthlyPnl: this.calculateMonthlyPnl(),
      maxDrawdown: 0, // Would need historical data
      currentDrawdown: Math.min(0, totalUnrealizedPnl / totalEquity),
      totalPositions: this.positions.size,
      riskScore: Math.min(100, riskScore),
      riskLevel,
      violations
    };
  }

  private calculatePositionRisk(
    coin: string,
    size: number,
    entryPrice: number,
    currentPrice: number,
    leverage: number,
    liquidationPrice?: number
  ): number {
    let riskScore = 0;

    // Leverage risk (0-30 points)
    riskScore += Math.min(leverage / this.riskLimits.maxLeverage * 30, 30);

    // Price distance from liquidation (0-25 points)
    if (liquidationPrice) {
      const liquidationDistance = Math.abs(currentPrice - liquidationPrice) / currentPrice;
      riskScore += Math.max(0, (0.2 - liquidationDistance) / 0.2 * 25); // Risk increases as distance decreases
    }

    // Unrealized loss (0-25 points)
    const unrealizedPnl = (currentPrice - entryPrice) * size;
    if (unrealizedPnl < 0) {
      const lossPercentage = Math.abs(unrealizedPnl) / (entryPrice * Math.abs(size));
      riskScore += Math.min(lossPercentage / 0.1 * 25, 25); // Max points at 10% loss
    }

    // Volatility risk (0-20 points) - simplified
    const coinRiskMultiplier = this.getCoinRiskMultiplier(coin);
    riskScore += coinRiskMultiplier * 20;

    return Math.min(100, riskScore);
  }

  private getCoinRiskMultiplier(coin: string): number {
    // Simplified risk multipliers based on historical volatility
    const riskMultipliers: { [key: string]: number } = {
      'BTC': 0.3,
      'ETH': 0.4,
      'SOL': 0.7,
      'AVAX': 0.8,
      'MATIC': 0.6,
      'LINK': 0.5,
      'UNI': 0.6
    };
    
    return riskMultipliers[coin] || 1.0; // Default high risk for unknown coins
  }

  private calculateConcentrationRisk(): number {
    if (this.positions.size === 0) return 0;

    const totalValue = Array.from(this.positions.values())
      .reduce((sum, pos) => sum + Math.abs(pos.size) * pos.currentPrice * pos.leverage, 0);

    const maxPositionValue = Math.max(...Array.from(this.positions.values())
      .map(pos => Math.abs(pos.size) * pos.currentPrice * pos.leverage));

    return totalValue > 0 ? maxPositionValue / totalValue : 0;
  }

  private calculateRiskIncrease(coin: string, size: number, leverage: number, accountBalance: number): number {
    const positionValue = size * (this.positions.get(coin)?.currentPrice || 50000); // Use existing price or estimate
    const leveragedValue = positionValue * leverage;
    const positionPercentage = leveragedValue / accountBalance;
    
    // Risk increase based on position size and leverage
    return positionPercentage * 50 + (leverage / this.riskLimits.maxLeverage) * 20;
  }

  private generateViolations(totalEquity: number, marginRatio: number, dailyPnl: number): RiskViolation[] {
    const violations: RiskViolation[] = [];
    const now = Date.now();

    // Margin ratio violations
    if (marginRatio > 0.95) {
      violations.push({
        type: 'margin',
        severity: 'critical',
        message: 'Critical margin level - immediate action required',
        value: marginRatio,
        limit: 0.95,
        timestamp: now,
        action: 'margin_call'
      });
    } else if (marginRatio > 0.8) {
      violations.push({
        type: 'margin',
        severity: 'warning',
        message: 'High margin usage - consider reducing positions',
        value: marginRatio,
        limit: 0.8,
        timestamp: now,
        action: 'reduce_position'
      });
    }

    // Daily loss violations
    const dailyLossLimit = totalEquity * this.riskLimits.maxDailyLoss;
    if (dailyPnl < -dailyLossLimit) {
      violations.push({
        type: 'daily_loss',
        severity: 'danger',
        message: 'Daily loss limit exceeded',
        value: Math.abs(dailyPnl),
        limit: dailyLossLimit,
        timestamp: now,
        action: 'stop_trading'
      });
    }

    // Position size violations
    for (const [coin, position] of this.positions.entries()) {
      const positionValue = Math.abs(position.size) * position.currentPrice * position.leverage;
      const positionPercentage = positionValue / totalEquity;
      
      if (positionPercentage > this.riskLimits.maxPositionSize) {
        violations.push({
          type: 'position_size',
          severity: 'warning',
          message: `Position in ${coin} exceeds size limit`,
          coin,
          value: positionPercentage,
          limit: this.riskLimits.maxPositionSize,
          timestamp: now,
          action: 'reduce_position'
        });
      }

      // Leverage violations
      if (position.leverage > this.riskLimits.maxLeverage) {
        violations.push({
          type: 'leverage',
          severity: 'warning',
          message: `Leverage in ${coin} exceeds limit`,
          coin,
          value: position.leverage,
          limit: this.riskLimits.maxLeverage,
          timestamp: now,
          action: 'reduce_position'
        });
      }
    }

    return violations;
  }

  private checkAutoStopLoss(position: PositionRisk): void {
    if (!this.autoStopLossConfig.enabled) return;

    const lossPercentage = Math.abs(position.unrealizedPnl) / (position.entryPrice * Math.abs(position.size));
    
    if (position.unrealizedPnl < 0 && lossPercentage >= this.autoStopLossConfig.percentage) {
      this.generateRiskAlert({
        type: 'stop_loss',
        severity: 'critical',
        message: `Auto stop loss triggered for ${position.coin} at ${(lossPercentage * 100).toFixed(1)}% loss`,
        coin: position.coin,
        autoAction: 'close_position'
      });
    }
  }

  private generateRiskAlerts(): void {
    // Generate alerts based on current risk conditions
    const now = Date.now();
    
    // Check for positions near liquidation
    for (const [coin, position] of this.positions.entries()) {
      if (position.liquidationPrice > 0) {
        const liquidationDistance = Math.abs(position.currentPrice - position.liquidationPrice) / position.currentPrice;
        
        if (liquidationDistance < 0.05) { // 5% from liquidation
          this.generateRiskAlert({
            type: 'margin_call',
            severity: 'critical',
            message: `${coin} position is close to liquidation`,
            coin
          });
        }
      }
    }
  }

  private generateRiskAlert(alert: Omit<RiskAlert, 'id' | 'timestamp' | 'acknowledged'>): void {
    const riskAlert: RiskAlert = {
      id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(),
      timestamp: Date.now(),
      acknowledged: false,
      ...alert
    };

    this.riskAlerts.push(riskAlert);
    
    // Keep only last 100 alerts
    if (this.riskAlerts.length > 100) {
      this.riskAlerts = this.riskAlerts.slice(-100);
    }

    console.warn(`Risk Alert: ${riskAlert.message}`);
  }

  private calculateWeeklyPnl(): number {
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
    
    return this.dailyPnlHistory
      .filter(entry => new Date(entry.date) >= oneWeekAgo)
      .reduce((sum, entry) => sum + entry.pnl, 0);
  }

  private calculateMonthlyPnl(): number {
    const oneMonthAgo = new Date();
    oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);
    
    return this.dailyPnlHistory
      .filter(entry => new Date(entry.date) >= oneMonthAgo)
      .reduce((sum, entry) => sum + entry.pnl, 0);
  }

  private startRiskMonitoring(): void {
    // Monitor risk conditions every 10 seconds
    setInterval(() => {
      this.generateRiskAlerts();
      
      // Auto-disable trading if critical conditions are met
      const criticalAlerts = this.riskAlerts.filter(
        alert => alert.severity === 'critical' && !alert.acknowledged
      );
      
      if (criticalAlerts.length > 3) {
        this.enableEmergencyMode();
      }
    }, 10000);
  }

  // Public methods for risk management
  updateRiskLimits(newLimits: Partial<RiskLimits>): void {
    this.riskLimits = { ...this.riskLimits, ...newLimits };
    console.log('Risk limits updated:', this.riskLimits);
  }

  updateDailyPnl(pnl: number): void {
    const today = new Date().toISOString().split('T')[0];
    const existingEntry = this.dailyPnlHistory.find(entry => entry.date === today);
    
    if (existingEntry) {
      existingEntry.pnl = pnl;
    } else {
      this.dailyPnlHistory.push({ date: today, pnl });
    }

    // Keep only last 90 days
    if (this.dailyPnlHistory.length > 90) {
      this.dailyPnlHistory = this.dailyPnlHistory.slice(-90);
    }
  }

  enableEmergencyMode(): void {
    this.emergencyMode = true;
    this.tradingEnabled = false;
    console.error('🚨 EMERGENCY MODE ACTIVATED - Trading disabled');
    
    this.generateRiskAlert({
      type: 'margin_call',
      severity: 'critical',
      message: 'Emergency mode activated - all trading disabled',
      autoAction: 'stop_trading'
    });
  }

  disableEmergencyMode(): void {
    this.emergencyMode = false;
    this.tradingEnabled = true;
    console.log('Emergency mode disabled - trading re-enabled');
  }

  acknowledgeAlert(alertId: string): boolean {
    const alert = this.riskAlerts.find(a => a.id === alertId);
    if (alert) {
      alert.acknowledged = true;
      return true;
    }
    return false;
  }

  getActiveAlerts(): RiskAlert[] {
    return this.riskAlerts.filter(alert => !alert.acknowledged);
  }

  getAllPositions(): PositionRisk[] {
    return Array.from(this.positions.values());
  }

  getRiskLimits(): RiskLimits {
    return { ...this.riskLimits };
  }

  isEmergencyMode(): boolean {
    return this.emergencyMode;
  }

  isTradingEnabled(): boolean {
    return this.tradingEnabled;
  }

  // Emergency close all positions
  shouldCloseAllPositions(): boolean {
    return this.emergencyMode || this.getActiveAlerts().some(
      alert => alert.autoAction === 'close_position' && alert.severity === 'critical'
    );
  }
}

export default RiskManagementSystem;