import { PublicKey } from '@solana/web3.js';
import * as crypto from 'crypto';

export interface FraudDetectionRule {
  id: string;
  name: string;
  type: 'behavioral' | 'pattern' | 'velocity' | 'amount' | 'network' | 'device';
  severity: 'low' | 'medium' | 'high' | 'critical';
  enabled: boolean;
  threshold: number;
  timeWindow: number; // Hours
  action: 'flag' | 'require_approval' | 'block' | 'suspend_account';
  description: string;
  parameters: Record<string, any>;
}

export interface FraudAlert {
  id: string;
  ruleId: string;
  ruleName: string;
  user: PublicKey;
  transactionId?: string;
  vaultId?: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  confidence: number; // 0-100
  triggeredAt: number;
  description: string;
  evidence: FraudEvidence[];
  status: 'open' | 'investigating' | 'resolved' | 'false_positive';
  assignedTo?: string;
  resolution?: string;
  resolvedAt?: number;
  autoBlocked: boolean;
  metadata: Record<string, any>;
}

export interface FraudEvidence {
  type: 'transaction_pattern' | 'ip_address' | 'device_fingerprint' | 'timing_anomaly' | 'amount_anomaly' | 'velocity_spike';
  description: string;
  value: any;
  weight: number; // 0-1, importance of this evidence
  timestamp: number;
}

export interface UserRiskProfile {
  user: PublicKey;
  riskScore: number; // 0-100
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  accountAge: number; // Days
  transactionCount: number;
  totalVolume: number;
  averageTransactionSize: number;
  lastActivity: number;
  suspiciousActivityCount: number;
  verificationLevel: 'unverified' | 'basic' | 'enhanced' | 'institutional';
  whitelist: boolean;
  blacklist: boolean;
  notes: string[];
  updatedAt: number;
}

export interface DeviceFingerprint {
  deviceId: string;
  userAgent: string;
  ipAddress: string;
  ipGeolocation: {
    country: string;
    region: string;
    city: string;
    timezone: string;
  };
  screenResolution: string;
  timezone: string;
  language: string;
  platform: string;
  firstSeen: number;
  lastSeen: number;
  sessionCount: number;
  riskScore: number;
}

export interface TransactionPattern {
  user: PublicKey;
  patternType: 'round_amounts' | 'time_clustering' | 'amount_progression' | 'velocity_spike' | 'unusual_timing';
  confidence: number;
  occurrences: number;
  firstDetected: number;
  lastDetected: number;
  parameters: Record<string, any>;
}

export interface MonitoringMetrics {
  alertsGenerated: number;
  alertsByRule: Map<string, number>;
  alertsBySeverity: Map<string, number>;
  falsePositiveRate: number;
  averageResolutionTime: number;
  blockedTransactions: number;
  totalMonitoredTransactions: number;
  riskScoreDistribution: Map<string, number>;
}

export interface GeolocationRisk {
  country: string;
  riskLevel: 'low' | 'medium' | 'high' | 'blocked';
  reason: string;
  updatedAt: number;
}

export class FraudPreventionSystem {
  private rules = new Map<string, FraudDetectionRule>();
  private alerts = new Map<string, FraudAlert>();
  private userProfiles = new Map<string, UserRiskProfile>();
  private deviceFingerprints = new Map<string, DeviceFingerprint>();
  private transactionPatterns = new Map<string, TransactionPattern[]>();
  private geolocationRisks = new Map<string, GeolocationRisk>();
  private blockedUsers = new Set<string>();
  private whitelist = new Set<string>();
  private blacklist = new Set<string>();
  private metrics: MonitoringMetrics;

  constructor() {
    this.metrics = {
      alertsGenerated: 0,
      alertsByRule: new Map(),
      alertsBySeverity: new Map(),
      falsePositiveRate: 0,
      averageResolutionTime: 0,
      blockedTransactions: 0,
      totalMonitoredTransactions: 0,
      riskScoreDistribution: new Map()
    };

    this.initializeDefaultRules();
    this.initializeGeolocationRisks();
    this.startMonitoring();
  }

  private initializeDefaultRules(): void {
    const defaultRules: FraudDetectionRule[] = [
      {
        id: 'velocity_1',
        name: 'High Transaction Velocity',
        type: 'velocity',
        severity: 'high',
        enabled: true,
        threshold: 10, // 10 transactions
        timeWindow: 1, // 1 hour
        action: 'require_approval',
        description: 'User exceeds maximum transaction velocity',
        parameters: { maxTransactions: 10, windowHours: 1 }
      },
      {
        id: 'amount_1',
        name: 'Large Transaction Amount',
        type: 'amount',
        severity: 'medium',
        enabled: true,
        threshold: 50000, // 50k SOL
        timeWindow: 24,
        action: 'require_approval',
        description: 'Transaction amount exceeds threshold',
        parameters: { maxAmount: 50000 }
      },
      {
        id: 'pattern_1',
        name: 'Round Amount Pattern',
        type: 'pattern',
        severity: 'low',
        enabled: true,
        threshold: 5, // 5 round amounts
        timeWindow: 24,
        action: 'flag',
        description: 'Multiple round amount transactions detected',
        parameters: { roundAmountCount: 5 }
      },
      {
        id: 'behavioral_1',
        name: 'Unusual Time Pattern',
        type: 'behavioral',
        severity: 'medium',
        enabled: true,
        threshold: 3, // 3 transactions outside normal hours
        timeWindow: 7 * 24, // 7 days
        action: 'flag',
        description: 'Transactions outside normal user hours',
        parameters: { outsideNormalHours: 3 }
      },
      {
        id: 'network_1',
        name: 'High-Risk Geolocation',
        type: 'network',
        severity: 'high',
        enabled: true,
        threshold: 1,
        timeWindow: 1,
        action: 'block',
        description: 'Transaction from high-risk country',
        parameters: { checkGeolocation: true }
      },
      {
        id: 'device_1',
        name: 'New Device Access',
        type: 'device',
        severity: 'medium',
        enabled: true,
        threshold: 1,
        timeWindow: 24,
        action: 'require_approval',
        description: 'Access from new or unrecognized device',
        parameters: { requireDeviceVerification: true }
      },
      {
        id: 'velocity_2',
        name: 'Rapid Consecutive Transactions',
        type: 'velocity',
        severity: 'critical',
        enabled: true,
        threshold: 5, // 5 transactions
        timeWindow: 0.1, // 6 minutes
        action: 'block',
        description: 'Multiple transactions in rapid succession',
        parameters: { maxConsecutive: 5, windowMinutes: 6 }
      },
      {
        id: 'amount_2',
        name: 'Unusual Amount Pattern',
        type: 'amount',
        severity: 'medium',
        enabled: true,
        threshold: 3, // 3 standard deviations
        timeWindow: 30 * 24, // 30 days
        action: 'flag',
        description: 'Transaction amount deviates significantly from user pattern',
        parameters: { standardDeviations: 3 }
      }
    ];

    defaultRules.forEach(rule => this.rules.set(rule.id, rule));
  }

  private initializeGeolocationRisks(): void {
    const highRiskCountries = ['CN', 'RU', 'KP', 'IR', 'SY'];
    const mediumRiskCountries = ['AF', 'IQ', 'LY', 'MM', 'SO', 'SS', 'SD', 'VE', 'YE'];
    
    highRiskCountries.forEach(country => {
      this.geolocationRisks.set(country, {
        country,
        riskLevel: 'high',
        reason: 'High-risk jurisdiction with regulatory restrictions',
        updatedAt: Date.now()
      });
    });

    mediumRiskCountries.forEach(country => {
      this.geolocationRisks.set(country, {
        country,
        riskLevel: 'medium',
        reason: 'Medium-risk jurisdiction requiring enhanced monitoring',
        updatedAt: Date.now()
      });
    });
  }

  // Analyze transaction for fraud indicators
  async analyzeTransaction(transaction: {
    id: string;
    user: PublicKey;
    vaultId: string;
    amount: number;
    type: 'deposit' | 'withdrawal';
    timestamp: number;
    deviceFingerprint?: DeviceFingerprint;
    ipAddress?: string;
  }): Promise<{
    allowed: boolean;
    riskScore: number;
    alerts: FraudAlert[];
    requiredActions: string[];
  }> {
    try {
      this.metrics.totalMonitoredTransactions++;
      const alerts: FraudAlert[] = [];
      const requiredActions: string[] = [];
      let totalRiskScore = 0;

      console.log(`🔍 Analyzing transaction ${transaction.id} for fraud indicators`);

      // Update user profile
      await this.updateUserProfile(transaction);

      // Check each enabled rule
      for (const rule of this.rules.values()) {
        if (!rule.enabled) continue;

        const ruleResult = await this.evaluateRule(rule, transaction);
        if (ruleResult.triggered) {
          const alert = await this.generateAlert(rule, transaction, ruleResult.evidence, ruleResult.confidence);
          alerts.push(alert);
          totalRiskScore += ruleResult.riskScore;

          // Determine required actions
          switch (rule.action) {
            case 'block':
              requiredActions.push('BLOCK_TRANSACTION');
              break;
            case 'require_approval':
              requiredActions.push('REQUIRE_MANUAL_APPROVAL');
              break;
            case 'suspend_account':
              requiredActions.push('SUSPEND_USER_ACCOUNT');
              this.blockedUsers.add(transaction.user.toString());
              break;
            case 'flag':
              requiredActions.push('FLAG_FOR_REVIEW');
              break;
          }
        }
      }

      // Check whitelist/blacklist
      const userKey = transaction.user.toString();
      if (this.blacklist.has(userKey)) {
        requiredActions.push('BLOCK_TRANSACTION');
        totalRiskScore += 100;
      } else if (this.whitelist.has(userKey)) {
        totalRiskScore = Math.max(0, totalRiskScore - 20); // Reduce risk for whitelisted users
      }

      // Determine if transaction is allowed
      const allowed = !requiredActions.includes('BLOCK_TRANSACTION') && 
                    !requiredActions.includes('SUSPEND_USER_ACCOUNT') &&
                    !this.blockedUsers.has(userKey);

      if (!allowed) {
        this.metrics.blockedTransactions++;
      }

      const finalRiskScore = Math.min(100, totalRiskScore);

      console.log(`📊 Transaction analysis complete:`);
      console.log(`   Risk Score: ${finalRiskScore}`);
      console.log(`   Alerts: ${alerts.length}`);
      console.log(`   Allowed: ${allowed}`);
      console.log(`   Actions: ${requiredActions.join(', ')}`);

      return {
        allowed,
        riskScore: finalRiskScore,
        alerts,
        requiredActions
      };
    } catch (error) {
      console.error('Fraud analysis failed:', error);
      
      // Fail safe - block on analysis error
      return {
        allowed: false,
        riskScore: 100,
        alerts: [],
        requiredActions: ['BLOCK_TRANSACTION']
      };
    }
  }

  private async evaluateRule(
    rule: FraudDetectionRule, 
    transaction: any
  ): Promise<{
    triggered: boolean;
    confidence: number;
    riskScore: number;
    evidence: FraudEvidence[];
  }> {
    const evidence: FraudEvidence[] = [];
    let triggered = false;
    let confidence = 0;
    let riskScore = 0;

    switch (rule.type) {
      case 'velocity':
        const velocityResult = await this.checkVelocityRule(rule, transaction);
        triggered = velocityResult.triggered;
        confidence = velocityResult.confidence;
        riskScore = velocityResult.riskScore;
        evidence.push(...velocityResult.evidence);
        break;

      case 'amount':
        const amountResult = await this.checkAmountRule(rule, transaction);
        triggered = amountResult.triggered;
        confidence = amountResult.confidence;
        riskScore = amountResult.riskScore;
        evidence.push(...amountResult.evidence);
        break;

      case 'pattern':
        const patternResult = await this.checkPatternRule(rule, transaction);
        triggered = patternResult.triggered;
        confidence = patternResult.confidence;
        riskScore = patternResult.riskScore;
        evidence.push(...patternResult.evidence);
        break;

      case 'behavioral':
        const behavioralResult = await this.checkBehavioralRule(rule, transaction);
        triggered = behavioralResult.triggered;
        confidence = behavioralResult.confidence;
        riskScore = behavioralResult.riskScore;
        evidence.push(...behavioralResult.evidence);
        break;

      case 'network':
        const networkResult = await this.checkNetworkRule(rule, transaction);
        triggered = networkResult.triggered;
        confidence = networkResult.confidence;
        riskScore = networkResult.riskScore;
        evidence.push(...networkResult.evidence);
        break;

      case 'device':
        const deviceResult = await this.checkDeviceRule(rule, transaction);
        triggered = deviceResult.triggered;
        confidence = deviceResult.confidence;
        riskScore = deviceResult.riskScore;
        evidence.push(...deviceResult.evidence);
        break;
    }

    return { triggered, confidence, riskScore, evidence };
  }

  private async checkVelocityRule(rule: FraudDetectionRule, transaction: any): Promise<any> {
    const userProfile = this.getUserProfile(transaction.user);
    const timeWindow = rule.timeWindow * 60 * 60 * 1000; // Convert hours to milliseconds
    const cutoff = transaction.timestamp - timeWindow;
    
    // Count recent transactions
    const recentTxCount = this.countRecentTransactions(transaction.user, cutoff);
    
    if (recentTxCount >= rule.threshold) {
      return {
        triggered: true,
        confidence: Math.min(95, 50 + (recentTxCount - rule.threshold) * 10),
        riskScore: Math.min(50, (recentTxCount - rule.threshold) * 5),
        evidence: [{
          type: 'velocity_spike' as const,
          description: `${recentTxCount} transactions in ${rule.timeWindow} hours (threshold: ${rule.threshold})`,
          value: recentTxCount,
          weight: 0.8,
          timestamp: Date.now()
        }]
      };
    }

    return { triggered: false, confidence: 0, riskScore: 0, evidence: [] };
  }

  private async checkAmountRule(rule: FraudDetectionRule, transaction: any): Promise<any> {
    if (transaction.amount >= rule.threshold) {
      const riskMultiplier = transaction.amount / rule.threshold;
      return {
        triggered: true,
        confidence: Math.min(90, 30 + riskMultiplier * 20),
        riskScore: Math.min(40, riskMultiplier * 10),
        evidence: [{
          type: 'amount_anomaly' as const,
          description: `Transaction amount ${transaction.amount} exceeds threshold ${rule.threshold}`,
          value: transaction.amount,
          weight: 0.7,
          timestamp: Date.now()
        }]
      };
    }

    // Check for unusual amount patterns
    const userProfile = this.getUserProfile(transaction.user);
    if (userProfile.averageTransactionSize > 0) {
      const deviationRatio = transaction.amount / userProfile.averageTransactionSize;
      
      if (deviationRatio > 5 || deviationRatio < 0.1) {
        return {
          triggered: true,
          confidence: 60,
          riskScore: 20,
          evidence: [{
            type: 'amount_anomaly' as const,
            description: `Amount deviates significantly from user's average (${deviationRatio.toFixed(1)}x)`,
            value: deviationRatio,
            weight: 0.5,
            timestamp: Date.now()
          }]
        };
      }
    }

    return { triggered: false, confidence: 0, riskScore: 0, evidence: [] };
  }

  private async checkPatternRule(rule: FraudDetectionRule, transaction: any): Promise<any> {
    const evidence: FraudEvidence[] = [];
    let triggered = false;
    let confidence = 0;
    let riskScore = 0;

    // Check for round amounts (e.g., 1000, 5000, 10000)
    if (rule.id === 'pattern_1') {
      const isRoundAmount = this.isRoundAmount(transaction.amount);
      if (isRoundAmount) {
        const roundAmountCount = this.countRecentRoundAmounts(transaction.user, Date.now() - (24 * 60 * 60 * 1000));
        
        if (roundAmountCount >= rule.threshold) {
          triggered = true;
          confidence = 70;
          riskScore = 15;
          evidence.push({
            type: 'transaction_pattern',
            description: `${roundAmountCount} round amount transactions in 24 hours`,
            value: roundAmountCount,
            weight: 0.6,
            timestamp: Date.now()
          });
        }
      }
    }

    return { triggered, confidence, riskScore, evidence };
  }

  private async checkBehavioralRule(rule: FraudDetectionRule, transaction: any): Promise<any> {
    const evidence: FraudEvidence[] = [];
    let triggered = false;
    let confidence = 0;
    let riskScore = 0;

    // Check for unusual timing patterns
    if (rule.id === 'behavioral_1') {
      const hour = new Date(transaction.timestamp).getHours();
      const isUnusualHour = hour < 6 || hour > 22; // Outside 6 AM - 10 PM
      
      if (isUnusualHour) {
        const unusualHourCount = this.countUnusualHourTransactions(transaction.user, 7 * 24 * 60 * 60 * 1000);
        
        if (unusualHourCount >= rule.threshold) {
          triggered = true;
          confidence = 65;
          riskScore = 20;
          evidence.push({
            type: 'timing_anomaly',
            description: `${unusualHourCount} transactions outside normal hours (6 AM - 10 PM)`,
            value: { hour, count: unusualHourCount },
            weight: 0.5,
            timestamp: Date.now()
          });
        }
      }
    }

    return { triggered, confidence, riskScore, evidence };
  }

  private async checkNetworkRule(rule: FraudDetectionRule, transaction: any): Promise<any> {
    const evidence: FraudEvidence[] = [];
    let triggered = false;
    let confidence = 0;
    let riskScore = 0;

    if (transaction.deviceFingerprint?.ipGeolocation) {
      const country = transaction.deviceFingerprint.ipGeolocation.country;
      const geoRisk = this.geolocationRisks.get(country);
      
      if (geoRisk) {
        if (geoRisk.riskLevel === 'high' || geoRisk.riskLevel === 'blocked') {
          triggered = true;
          confidence = 90;
          riskScore = geoRisk.riskLevel === 'blocked' ? 100 : 60;
          evidence.push({
            type: 'ip_address',
            description: `Transaction from ${geoRisk.riskLevel}-risk country: ${country}`,
            value: { country, riskLevel: geoRisk.riskLevel },
            weight: 0.9,
            timestamp: Date.now()
          });
        } else if (geoRisk.riskLevel === 'medium') {
          triggered = true;
          confidence = 60;
          riskScore = 30;
          evidence.push({
            type: 'ip_address',
            description: `Transaction from medium-risk country: ${country}`,
            value: { country, riskLevel: geoRisk.riskLevel },
            weight: 0.6,
            timestamp: Date.now()
          });
        }
      }
    }

    return { triggered, confidence, riskScore, evidence };
  }

  private async checkDeviceRule(rule: FraudDetectionRule, transaction: any): Promise<any> {
    const evidence: FraudEvidence[] = [];
    let triggered = false;
    let confidence = 0;
    let riskScore = 0;

    if (transaction.deviceFingerprint) {
      const deviceId = transaction.deviceFingerprint.deviceId;
      const existingDevice = this.deviceFingerprints.get(deviceId);
      
      if (!existingDevice) {
        // New device
        triggered = true;
        confidence = 70;
        riskScore = 25;
        evidence.push({
          type: 'device_fingerprint',
          description: 'Transaction from new/unrecognized device',
          value: { deviceId, isNew: true },
          weight: 0.7,
          timestamp: Date.now()
        });
        
        // Store new device fingerprint
        this.deviceFingerprints.set(deviceId, {
          ...transaction.deviceFingerprint,
          firstSeen: Date.now(),
          lastSeen: Date.now(),
          sessionCount: 1,
          riskScore: 25
        });
      } else {
        // Update existing device
        existingDevice.lastSeen = Date.now();
        existingDevice.sessionCount++;
        
        // Check for device anomalies
        const ipChanged = existingDevice.ipAddress !== transaction.deviceFingerprint.ipAddress;
        const locationChanged = existingDevice.ipGeolocation.country !== transaction.deviceFingerprint.ipGeolocation.country;
        
        if (ipChanged && locationChanged) {
          triggered = true;
          confidence = 60;
          riskScore = 20;
          evidence.push({
            type: 'device_fingerprint',
            description: 'Device location changed significantly',
            value: { 
              oldCountry: existingDevice.ipGeolocation.country,
              newCountry: transaction.deviceFingerprint.ipGeolocation.country
            },
            weight: 0.6,
            timestamp: Date.now()
          });
        }
      }
    }

    return { triggered, confidence, riskScore, evidence };
  }

  private async generateAlert(
    rule: FraudDetectionRule,
    transaction: any,
    evidence: FraudEvidence[],
    confidence: number
  ): Promise<FraudAlert> {
    const alertId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
    
    const alert: FraudAlert = {
      id: alertId,
      ruleId: rule.id,
      ruleName: rule.name,
      user: transaction.user,
      transactionId: transaction.id,
      vaultId: transaction.vaultId,
      severity: rule.severity,
      confidence,
      triggeredAt: Date.now(),
      description: rule.description,
      evidence,
      status: 'open',
      autoBlocked: rule.action === 'block' || rule.action === 'suspend_account',
      metadata: {
        transactionAmount: transaction.amount,
        transactionType: transaction.type,
        ruleParameters: rule.parameters
      }
    };

    this.alerts.set(alertId, alert);
    this.updateMetrics(alert);

    console.log(`🚨 Fraud alert generated: ${alertId}`);
    console.log(`   Rule: ${rule.name} (${rule.severity})`);
    console.log(`   Confidence: ${confidence}%`);
    console.log(`   Evidence count: ${evidence.length}`);

    return alert;
  }

  private updateUserProfile(transaction: any): void {
    const userKey = transaction.user.toString();
    let profile = this.userProfiles.get(userKey);
    
    if (!profile) {
      profile = {
        user: transaction.user,
        riskScore: 10, // Start with low risk
        riskLevel: 'low',
        accountAge: 0,
        transactionCount: 0,
        totalVolume: 0,
        averageTransactionSize: 0,
        lastActivity: 0,
        suspiciousActivityCount: 0,
        verificationLevel: 'unverified',
        whitelist: this.whitelist.has(userKey),
        blacklist: this.blacklist.has(userKey),
        notes: [],
        updatedAt: Date.now()
      };
    }

    // Update profile
    profile.transactionCount++;
    profile.totalVolume += transaction.amount;
    profile.averageTransactionSize = profile.totalVolume / profile.transactionCount;
    profile.lastActivity = transaction.timestamp;
    profile.updatedAt = Date.now();

    // Calculate account age (simplified)
    if (profile.accountAge === 0) {
      profile.accountAge = 1; // Set to 1 day for new accounts
    }

    this.userProfiles.set(userKey, profile);
  }

  private getUserProfile(user: PublicKey): UserRiskProfile {
    const userKey = user.toString();
    let profile = this.userProfiles.get(userKey);
    
    if (!profile) {
      profile = {
        user,
        riskScore: 50, // Default medium risk for unknown users
        riskLevel: 'medium',
        accountAge: 0,
        transactionCount: 0,
        totalVolume: 0,
        averageTransactionSize: 0,
        lastActivity: 0,
        suspiciousActivityCount: 0,
        verificationLevel: 'unverified',
        whitelist: false,
        blacklist: false,
        notes: [],
        updatedAt: Date.now()
      };
      this.userProfiles.set(userKey, profile);
    }
    
    return profile;
  }

  // Helper methods for rule evaluation
  private countRecentTransactions(user: PublicKey, cutoff: number): number {
    // In production, query actual transaction history
    return Math.floor(Math.random() * 15); // Mock data
  }

  private isRoundAmount(amount: number): boolean {
    // Check if amount is a round number (ends in multiple zeros)
    const str = amount.toString();
    return str.endsWith('000') || str.endsWith('00');
  }

  private countRecentRoundAmounts(user: PublicKey, cutoff: number): number {
    // In production, query actual transaction history for round amounts
    return Math.floor(Math.random() * 8); // Mock data
  }

  private countUnusualHourTransactions(user: PublicKey, windowMs: number): number {
    // In production, query transactions outside normal hours
    return Math.floor(Math.random() * 5); // Mock data
  }

  private updateMetrics(alert: FraudAlert): void {
    this.metrics.alertsGenerated++;
    
    // Update alerts by rule
    const ruleCount = this.metrics.alertsByRule.get(alert.ruleId) || 0;
    this.metrics.alertsByRule.set(alert.ruleId, ruleCount + 1);
    
    // Update alerts by severity
    const severityCount = this.metrics.alertsBySeverity.get(alert.severity) || 0;
    this.metrics.alertsBySeverity.set(alert.severity, severityCount + 1);
  }

  // Administrative functions
  async resolveAlert(alertId: string, resolution: string, resolvedBy: string): Promise<boolean> {
    const alert = this.alerts.get(alertId);
    if (!alert) {
      return false;
    }

    alert.status = 'resolved';
    alert.resolution = resolution;
    alert.resolvedAt = Date.now();
    alert.assignedTo = resolvedBy;

    console.log(`✅ Alert resolved: ${alertId} by ${resolvedBy}`);
    return true;
  }

  async markFalsePositive(alertId: string, resolvedBy: string): Promise<boolean> {
    const alert = this.alerts.get(alertId);
    if (!alert) {
      return false;
    }

    alert.status = 'false_positive';
    alert.resolution = 'Marked as false positive';
    alert.resolvedAt = Date.now();
    alert.assignedTo = resolvedBy;

    // Update false positive rate
    const totalResolved = Array.from(this.alerts.values())
      .filter(a => a.status === 'resolved' || a.status === 'false_positive').length;
    const falsePositives = Array.from(this.alerts.values())
      .filter(a => a.status === 'false_positive').length;
    
    this.metrics.falsePositiveRate = totalResolved > 0 ? falsePositives / totalResolved : 0;

    console.log(`❌ Alert marked as false positive: ${alertId}`);
    return true;
  }

  addToWhitelist(user: PublicKey): void {
    const userKey = user.toString();
    this.whitelist.add(userKey);
    this.blacklist.delete(userKey); // Remove from blacklist if present
    
    const profile = this.getUserProfile(user);
    profile.whitelist = true;
    profile.blacklist = false;
    profile.riskScore = Math.max(0, profile.riskScore - 30); // Reduce risk score
    
    console.log(`✅ User added to whitelist: ${userKey}`);
  }

  addToBlacklist(user: PublicKey, reason: string): void {
    const userKey = user.toString();
    this.blacklist.add(userKey);
    this.whitelist.delete(userKey); // Remove from whitelist if present
    this.blockedUsers.add(userKey);
    
    const profile = this.getUserProfile(user);
    profile.blacklist = true;
    profile.whitelist = false;
    profile.riskScore = 100; // Maximum risk score
    profile.notes.push(`Blacklisted: ${reason}`);
    
    console.log(`🚫 User added to blacklist: ${userKey} - ${reason}`);
  }

  blockUser(user: PublicKey, reason: string): void {
    const userKey = user.toString();
    this.blockedUsers.add(userKey);
    
    const profile = this.getUserProfile(user);
    profile.notes.push(`Blocked: ${reason}`);
    profile.riskScore = 100;
    
    console.log(`🔒 User blocked: ${userKey} - ${reason}`);
  }

  unblockUser(user: PublicKey): void {
    const userKey = user.toString();
    this.blockedUsers.delete(userKey);
    
    const profile = this.getUserProfile(user);
    profile.riskScore = Math.min(50, profile.riskScore); // Reduce to medium risk
    
    console.log(`🔓 User unblocked: ${userKey}`);
  }

  // Getters
  getAlert(alertId: string): FraudAlert | null {
    return this.alerts.get(alertId) || null;
  }

  getOpenAlerts(): FraudAlert[] {
    return Array.from(this.alerts.values()).filter(alert => alert.status === 'open');
  }

  getCriticalAlerts(): FraudAlert[] {
    return Array.from(this.alerts.values()).filter(alert => 
      alert.severity === 'critical' && alert.status === 'open'
    );
  }

  getUserProfile(user: PublicKey): UserRiskProfile {
    return this.getUserProfile(user);
  }

  getMetrics(): MonitoringMetrics {
    return { ...this.metrics };
  }

  isUserBlocked(user: PublicKey): boolean {
    return this.blockedUsers.has(user.toString());
  }

  private startMonitoring(): void {
    // Periodic cleanup and maintenance
    setInterval(() => {
      this.cleanupOldAlerts();
      this.updateRiskScores();
      this.rebalanceThresholds();
    }, 60 * 60 * 1000); // Every hour
  }

  private cleanupOldAlerts(): void {
    const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
    let cleaned = 0;
    
    for (const [alertId, alert] of this.alerts.entries()) {
      if (alert.triggeredAt < thirtyDaysAgo && alert.status === 'resolved') {
        this.alerts.delete(alertId);
        cleaned++;
      }
    }
    
    if (cleaned > 0) {
      console.log(`🧹 Cleaned ${cleaned} old resolved alerts`);
    }
  }

  private updateRiskScores(): void {
    // Update user risk scores based on recent activity
    for (const profile of this.userProfiles.values()) {
      const daysSinceActivity = (Date.now() - profile.lastActivity) / (24 * 60 * 60 * 1000);
      
      // Reduce risk score for inactive users
      if (daysSinceActivity > 30) {
        profile.riskScore = Math.max(0, profile.riskScore - 5);
      }
      
      // Update risk level based on score
      if (profile.riskScore < 25) {
        profile.riskLevel = 'low';
      } else if (profile.riskScore < 50) {
        profile.riskLevel = 'medium';
      } else if (profile.riskScore < 75) {
        profile.riskLevel = 'high';
      } else {
        profile.riskLevel = 'critical';
      }
    }
  }

  private rebalanceThresholds(): void {
    // Adjust rule thresholds based on false positive rates
    if (this.metrics.falsePositiveRate > 0.3) { // 30% false positive rate
      console.log(`⚠️ High false positive rate detected: ${(this.metrics.falsePositiveRate * 100).toFixed(1)}%`);
      
      // Increase thresholds for rules with high false positive rates
      for (const rule of this.rules.values()) {
        if (rule.severity === 'low' || rule.severity === 'medium') {
          rule.threshold = Math.floor(rule.threshold * 1.1); // Increase by 10%
        }
      }
    }
  }
}

export default FraudPreventionSystem;