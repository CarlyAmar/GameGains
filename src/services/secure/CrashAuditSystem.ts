import * as crypto from 'crypto';
import { EncryptedGameStorage } from './EncryptedGameStorage';

interface AuditEvent {
  eventId: string;
  timestamp: number;
  eventType: 'round_created' | 'bet_placed' | 'cash_out' | 'round_ended' | 'fraud_detected' | 'system_action';
  actorType: 'player' | 'system' | 'admin';
  actorId: string;
  roundId?: string;
  betId?: string;
  data: any;
  ipAddress?: string;
  userAgent?: string;
  signature: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
}

interface FraudAlert {
  alertId: string;
  timestamp: number;
  alertType: 'suspicious_betting' | 'rapid_fire' | 'unusual_patterns' | 'impossible_timing' | 'multiple_accounts';
  playerWallet: string;
  roundId?: string;
  riskScore: number;
  evidence: any[];
  status: 'active' | 'investigated' | 'resolved' | 'false_positive';
  investigationNotes?: string;
  resolvedAt?: number;
  resolvedBy?: string;
}

interface PlayerRiskProfile {
  playerWallet: string;
  riskScore: number;
  totalBets: number;
  totalVolume: number;
  averageBetSize: number;
  sessionCount: number;
  lastActivity: number;
  flaggedActions: number;
  behaviorPattern: {
    averageBetInterval: number;
    preferredBetSizes: number[];
    cashOutPatterns: number[];
    sessionDurations: number[];
    ipAddresses: Set<string>;
    userAgents: Set<string>;
  };
  riskFactors: string[];
  createdAt: number;
  updatedAt: number;
}

interface SecurityMetrics {
  totalEvents: number;
  fraudAlertsToday: number;
  highRiskPlayers: number;
  suspiciousActivities: number;
  falsePositiveRate: number;
  averageRiskScore: number;
  topRiskFactors: { factor: string; count: number }[];
}

export class CrashAuditSystem {
  private auditStorage: EncryptedGameStorage;
  private auditEvents: Map<string, AuditEvent> = new Map();
  private fraudAlerts: Map<string, FraudAlert> = new Map();
  private playerProfiles: Map<string, PlayerRiskProfile> = new Map();
  private masterKey: Buffer;
  
  // Fraud detection thresholds
  private readonly MAX_BETS_PER_MINUTE = 15;
  private readonly MAX_RAPID_CASHOUTS = 5;
  private readonly SUSPICIOUS_BET_RATIO = 0.95; // 95% of wallet balance
  private readonly UNUSUAL_PATTERN_THRESHOLD = 3;
  private readonly HIGH_RISK_THRESHOLD = 75;
  private readonly CRITICAL_RISK_THRESHOLD = 90;

  // Monitoring intervals
  private fraudDetectionInterval: NodeJS.Timeout;
  private metricsUpdateInterval: NodeJS.Timeout;
  private cleanupInterval: NodeJS.Timeout;

  constructor(auditStorage: EncryptedGameStorage) {
    this.auditStorage = auditStorage;
    this.masterKey = this.deriveMasterKey();
    
    this.startFraudDetection();
    this.startMetricsUpdates();
    this.startCleanupTasks();
    
    console.log('🔍 Crash Audit System initialized with fraud detection');
  }

  /**
   * Log an audit event
   */
  async logAuditEvent(
    eventType: AuditEvent['eventType'],
    actorType: AuditEvent['actorType'],
    actorId: string,
    data: any,
    severity: AuditEvent['severity'] = 'low',
    roundId?: string,
    betId?: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<string> {
    const eventId = this.generateEventId();
    const timestamp = Date.now();

    try {
      const auditEvent: AuditEvent = {
        eventId,
        timestamp,
        eventType,
        actorType,
        actorId,
        roundId,
        betId,
        data: this.sanitizeData(data),
        ipAddress,
        userAgent,
        signature: this.signEvent(eventId, timestamp, actorId, data),
        severity
      };

      // Store in encrypted storage
      await this.auditStorage.storeGameState(`audit_${eventId}`, auditEvent);
      
      // Store in memory for quick access
      this.auditEvents.set(eventId, auditEvent);

      // Update player risk profile if it's a player action
      if (actorType === 'player') {
        await this.updatePlayerRiskProfile(actorId, auditEvent);
      }

      // Real-time fraud detection
      if (actorType === 'player') {
        await this.performRealTimeFraudCheck(actorId, auditEvent);
      }

      console.log(`📝 Audit event logged: ${eventType} by ${actorId} (${severity})`);
      return eventId;

    } catch (error) {
      console.error('Failed to log audit event:', error);
      throw new Error(`Audit logging failed: ${error}`);
    }
  }

  /**
   * Create a fraud alert
   */
  async createFraudAlert(
    alertType: FraudAlert['alertType'],
    playerWallet: string,
    riskScore: number,
    evidence: any[],
    roundId?: string
  ): Promise<string> {
    const alertId = this.generateAlertId();
    const timestamp = Date.now();

    try {
      const fraudAlert: FraudAlert = {
        alertId,
        timestamp,
        alertType,
        playerWallet,
        roundId,
        riskScore,
        evidence: evidence.map(e => this.sanitizeData(e)),
        status: 'active'
      };

      // Store alert
      await this.auditStorage.storeGameState(`alert_${alertId}`, fraudAlert);
      this.fraudAlerts.set(alertId, fraudAlert);

      // Log the fraud alert as an audit event
      await this.logAuditEvent(
        'fraud_detected',
        'system',
        'fraud_detector',
        {
          alertType,
          playerWallet,
          riskScore,
          evidenceCount: evidence.length
        },
        riskScore >= this.CRITICAL_RISK_THRESHOLD ? 'critical' : 'high'
      );

      console.log(`🚨 Fraud alert created: ${alertType} for ${playerWallet} (risk: ${riskScore})`);
      return alertId;

    } catch (error) {
      console.error('Failed to create fraud alert:', error);
      throw new Error(`Fraud alert creation failed: ${error}`);
    }
  }

  /**
   * Update player risk profile
   */
  private async updatePlayerRiskProfile(playerWallet: string, auditEvent: AuditEvent): Promise<void> {
    try {
      let profile = this.playerProfiles.get(playerWallet);
      
      if (!profile) {
        profile = {
          playerWallet,
          riskScore: 0,
          totalBets: 0,
          totalVolume: 0,
          averageBetSize: 0,
          sessionCount: 0,
          lastActivity: 0,
          flaggedActions: 0,
          behaviorPattern: {
            averageBetInterval: 0,
            preferredBetSizes: [],
            cashOutPatterns: [],
            sessionDurations: [],
            ipAddresses: new Set(),
            userAgents: new Set()
          },
          riskFactors: [],
          createdAt: Date.now(),
          updatedAt: Date.now()
        };
      }

      // Update basic metrics
      profile.lastActivity = auditEvent.timestamp;
      profile.updatedAt = Date.now();

      // Track IP addresses and user agents
      if (auditEvent.ipAddress) {
        profile.behaviorPattern.ipAddresses.add(auditEvent.ipAddress);
      }
      if (auditEvent.userAgent) {
        profile.behaviorPattern.userAgents.add(auditEvent.userAgent);
      }

      // Update event-specific metrics
      switch (auditEvent.eventType) {
        case 'bet_placed':
          profile.totalBets++;
          const betAmount = auditEvent.data.betAmount || 0;
          profile.totalVolume += betAmount;
          profile.averageBetSize = profile.totalVolume / profile.totalBets;
          profile.behaviorPattern.preferredBetSizes.push(betAmount);
          break;

        case 'cash_out':
          const multiplier = auditEvent.data.multiplier || 0;
          profile.behaviorPattern.cashOutPatterns.push(multiplier);
          break;
      }

      // Calculate risk score
      profile.riskScore = this.calculateRiskScore(profile);

      // Store updated profile
      this.playerProfiles.set(playerWallet, profile);
      await this.auditStorage.storeGameState(`profile_${playerWallet}`, profile);

    } catch (error) {
      console.error('Failed to update player risk profile:', error);
    }
  }

  /**
   * Calculate player risk score
   */
  private calculateRiskScore(profile: PlayerRiskProfile): number {
    let riskScore = 0;
    const riskFactors: string[] = [];

    // Multiple IP addresses (potential account sharing)
    if (profile.behaviorPattern.ipAddresses.size > 5) {
      riskScore += 20;
      riskFactors.push('multiple_ips');
    }

    // Rapid betting patterns
    if (profile.behaviorPattern.preferredBetSizes.length > 0) {
      const recentBets = profile.behaviorPattern.preferredBetSizes.slice(-20);
      const avgInterval = this.calculateAverageInterval(recentBets);
      if (avgInterval < 1000) { // Less than 1 second between bets
        riskScore += 30;
        riskFactors.push('rapid_betting');
      }
    }

    // Unusual bet sizes (very high or very low compared to balance)
    const maxBetSize = Math.max(...profile.behaviorPattern.preferredBetSizes.slice(-10));
    if (maxBetSize > 100) { // Very high bet
      riskScore += 15;
      riskFactors.push('high_bet_amounts');
    }

    // Consistent cash out patterns (potentially using bots)
    const recentCashOuts = profile.behaviorPattern.cashOutPatterns.slice(-10);
    if (recentCashOuts.length > 5) {
      const variance = this.calculateVariance(recentCashOuts);
      if (variance < 0.1) { // Very consistent cash outs
        riskScore += 25;
        riskFactors.push('consistent_cashouts');
      }
    }

    // Multiple user agents (potential automation)
    if (profile.behaviorPattern.userAgents.size > 3) {
      riskScore += 15;
      riskFactors.push('multiple_user_agents');
    }

    // High volume relative to typical players
    if (profile.totalVolume > 10000) { // More than 10,000 SOL
      riskScore += 10;
      riskFactors.push('high_volume');
    }

    // Update risk factors
    profile.riskFactors = riskFactors;

    return Math.min(100, riskScore);
  }

  /**
   * Real-time fraud detection
   */
  private async performRealTimeFraudCheck(playerWallet: string, auditEvent: AuditEvent): Promise<void> {
    try {
      const profile = this.playerProfiles.get(playerWallet);
      if (!profile) return;

      const evidence: any[] = [];
      let alertType: FraudAlert['alertType'] | null = null;
      let riskScore = profile.riskScore;

      // Check for rapid-fire betting
      if (auditEvent.eventType === 'bet_placed') {
        const recentBets = this.getRecentEvents(playerWallet, 'bet_placed', 60000); // Last minute
        if (recentBets.length > this.MAX_BETS_PER_MINUTE) {
          alertType = 'rapid_fire';
          riskScore += 40;
          evidence.push({
            type: 'rapid_betting',
            count: recentBets.length,
            timeWindow: '60s'
          });
        }
      }

      // Check for impossible timing
      if (auditEvent.eventType === 'cash_out') {
        const betEvent = this.findBetEvent(auditEvent.betId!);
        if (betEvent) {
          const timeDiff = auditEvent.timestamp - betEvent.timestamp;
          if (timeDiff < 100) { // Less than 100ms reaction time
            alertType = 'impossible_timing';
            riskScore += 50;
            evidence.push({
              type: 'impossible_reaction',
              reactionTime: timeDiff,
              humanThreshold: 100
            });
          }
        }
      }

      // Check for suspicious betting patterns
      const recentVolume = this.getRecentVolume(playerWallet, 3600000); // Last hour
      if (recentVolume > profile.totalVolume * 0.8) { // 80% of total volume in one hour
        alertType = 'suspicious_betting';
        riskScore += 30;
        evidence.push({
          type: 'volume_spike',
          recentVolume,
          historicalVolume: profile.totalVolume
        });
      }

      // Create fraud alert if threshold exceeded
      if (alertType && riskScore >= this.HIGH_RISK_THRESHOLD) {
        await this.createFraudAlert(alertType, playerWallet, riskScore, evidence, auditEvent.roundId);
      }

    } catch (error) {
      console.error('Real-time fraud check failed:', error);
    }
  }

  /**
   * Get audit events for investigation
   */
  async getAuditEvents(
    filters: {
      actorId?: string;
      eventType?: string;
      severity?: string;
      timeRange?: { start: number; end: number };
      limit?: number;
    }
  ): Promise<AuditEvent[]> {
    const events = Array.from(this.auditEvents.values());
    
    let filteredEvents = events;

    // Apply filters
    if (filters.actorId) {
      filteredEvents = filteredEvents.filter(e => e.actorId === filters.actorId);
    }
    if (filters.eventType) {
      filteredEvents = filteredEvents.filter(e => e.eventType === filters.eventType);
    }
    if (filters.severity) {
      filteredEvents = filteredEvents.filter(e => e.severity === filters.severity);
    }
    if (filters.timeRange) {
      filteredEvents = filteredEvents.filter(e => 
        e.timestamp >= filters.timeRange!.start && e.timestamp <= filters.timeRange!.end
      );
    }

    // Sort by timestamp (newest first)
    filteredEvents.sort((a, b) => b.timestamp - a.timestamp);

    // Apply limit
    if (filters.limit) {
      filteredEvents = filteredEvents.slice(0, filters.limit);
    }

    return filteredEvents;
  }

  /**
   * Get fraud alerts
   */
  async getFraudAlerts(status?: FraudAlert['status']): Promise<FraudAlert[]> {
    let alerts = Array.from(this.fraudAlerts.values());
    
    if (status) {
      alerts = alerts.filter(a => a.status === status);
    }

    return alerts.sort((a, b) => b.timestamp - a.timestamp);
  }

  /**
   * Investigate fraud alert
   */
  async investigateFraudAlert(
    alertId: string,
    investigatorId: string,
    notes: string,
    resolution: 'resolved' | 'false_positive'
  ): Promise<void> {
    try {
      const alert = this.fraudAlerts.get(alertId);
      if (!alert) {
        throw new Error('Fraud alert not found');
      }

      // Update alert status
      alert.status = resolution === 'resolved' ? 'resolved' : 'false_positive';
      alert.investigationNotes = notes;
      alert.resolvedAt = Date.now();
      alert.resolvedBy = investigatorId;

      // Store updated alert
      await this.auditStorage.storeGameState(`alert_${alertId}`, alert);
      this.fraudAlerts.set(alertId, alert);

      // Log investigation
      await this.logAuditEvent(
        'system_action',
        'admin',
        investigatorId,
        {
          action: 'fraud_investigation',
          alertId,
          resolution,
          notes
        },
        'medium'
      );

      console.log(`🔍 Fraud alert investigated: ${alertId} -> ${resolution}`);

    } catch (error) {
      console.error('Failed to investigate fraud alert:', error);
      throw new Error(`Investigation failed: ${error}`);
    }
  }

  /**
   * Get player risk profile
   */
  getPlayerRiskProfile(playerWallet: string): PlayerRiskProfile | null {
    return this.playerProfiles.get(playerWallet) || null;
  }

  /**
   * Get security metrics
   */
  getSecurityMetrics(): SecurityMetrics {
    const now = Date.now();
    const oneDayAgo = now - 24 * 60 * 60 * 1000;

    const totalEvents = this.auditEvents.size;
    const fraudAlertsToday = Array.from(this.fraudAlerts.values())
      .filter(a => a.timestamp > oneDayAgo).length;
    
    const highRiskPlayers = Array.from(this.playerProfiles.values())
      .filter(p => p.riskScore >= this.HIGH_RISK_THRESHOLD).length;

    const suspiciousActivities = Array.from(this.auditEvents.values())
      .filter(e => e.severity === 'high' || e.severity === 'critical').length;

    // Calculate false positive rate
    const resolvedAlerts = Array.from(this.fraudAlerts.values())
      .filter(a => a.status === 'resolved' || a.status === 'false_positive');
    const falsePositives = resolvedAlerts.filter(a => a.status === 'false_positive').length;
    const falsePositiveRate = resolvedAlerts.length > 0 ? falsePositives / resolvedAlerts.length : 0;

    // Calculate average risk score
    const profiles = Array.from(this.playerProfiles.values());
    const averageRiskScore = profiles.length > 0 ? 
      profiles.reduce((sum, p) => sum + p.riskScore, 0) / profiles.length : 0;

    // Get top risk factors
    const riskFactorCounts: { [factor: string]: number } = {};
    profiles.forEach(p => {
      p.riskFactors.forEach(factor => {
        riskFactorCounts[factor] = (riskFactorCounts[factor] || 0) + 1;
      });
    });

    const topRiskFactors = Object.entries(riskFactorCounts)
      .map(([factor, count]) => ({ factor, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      totalEvents,
      fraudAlertsToday,
      highRiskPlayers,
      suspiciousActivities,
      falsePositiveRate,
      averageRiskScore,
      topRiskFactors
    };
  }

  // PRIVATE HELPER METHODS

  private getRecentEvents(playerWallet: string, eventType: string, timeWindow: number): AuditEvent[] {
    const now = Date.now();
    return Array.from(this.auditEvents.values())
      .filter(e => 
        e.actorId === playerWallet &&
        e.eventType === eventType &&
        now - e.timestamp <= timeWindow
      );
  }

  private getRecentVolume(playerWallet: string, timeWindow: number): number {
    const recentBets = this.getRecentEvents(playerWallet, 'bet_placed', timeWindow);
    return recentBets.reduce((sum, event) => sum + (event.data.betAmount || 0), 0);
  }

  private findBetEvent(betId: string): AuditEvent | null {
    return Array.from(this.auditEvents.values())
      .find(e => e.betId === betId && e.eventType === 'bet_placed') || null;
  }

  private calculateAverageInterval(values: number[]): number {
    if (values.length < 2) return 0;
    
    const intervals: number[] = [];
    for (let i = 1; i < values.length; i++) {
      intervals.push(Math.abs(values[i] - values[i - 1]));
    }
    
    return intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
  }

  private calculateVariance(values: number[]): number {
    if (values.length < 2) return 0;
    
    const mean = values.reduce((sum, val) => sum + val, 0) / values.length;
    const squaredDiffs = values.map(val => Math.pow(val - mean, 2));
    return squaredDiffs.reduce((sum, diff) => sum + diff, 0) / values.length;
  }

  private sanitizeData(data: any): any {
    // Remove or mask sensitive information
    const sanitized = { ...data };
    
    // Remove potential PII
    if (sanitized.privateKey) delete sanitized.privateKey;
    if (sanitized.seed) delete sanitized.seed;
    if (sanitized.password) delete sanitized.password;
    
    return sanitized;
  }

  private signEvent(eventId: string, timestamp: number, actorId: string, data: any): string {
    const payload = `${eventId}:${timestamp}:${actorId}:${JSON.stringify(data)}`;
    return crypto.createHmac('sha256', this.masterKey).update(payload).digest('hex');
  }

  private deriveMasterKey(): Buffer {
    const password = process.env.AUDIT_MASTER_KEY || 'default_audit_key';
    const salt = Buffer.from('crash_audit_salt_2024', 'utf8');
    return crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256');
  }

  private generateEventId(): string {
    return `evt_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
  }

  private generateAlertId(): string {
    return `alert_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  }

  // MAINTENANCE TASKS

  private startFraudDetection(): void {
    this.fraudDetectionInterval = setInterval(() => {
      this.performBatchFraudDetection();
    }, 60000); // Every minute
  }

  private performBatchFraudDetection(): void {
    // Batch analysis of patterns across all players
    const profiles = Array.from(this.playerProfiles.values());
    
    // Look for coordinated activities
    this.detectCoordinatedBetting(profiles);
    
    // Analyze betting patterns
    this.analyzeBettingPatterns(profiles);
    
    console.log('🔍 Batch fraud detection completed');
  }

  private detectCoordinatedBetting(profiles: PlayerRiskProfile[]): void {
    // Group players by IP address
    const ipGroups: { [ip: string]: PlayerRiskProfile[] } = {};
    
    profiles.forEach(profile => {
      profile.behaviorPattern.ipAddresses.forEach(ip => {
        if (!ipGroups[ip]) ipGroups[ip] = [];
        ipGroups[ip].push(profile);
      });
    });

    // Flag IPs with too many high-activity players
    Object.entries(ipGroups).forEach(([ip, playersFromIP]) => {
      if (playersFromIP.length > 5) { // More than 5 active players from same IP
        playersFromIP.forEach(async (profile) => {
          await this.createFraudAlert(
            'multiple_accounts',
            profile.playerWallet,
            profile.riskScore + 20,
            [{ type: 'shared_ip', ip, playerCount: playersFromIP.length }]
          );
        });
      }
    });
  }

  private analyzeBettingPatterns(profiles: PlayerRiskProfile[]): void {
    // Look for unusual patterns across the population
    profiles.forEach(async (profile) => {
      if (profile.riskScore > this.HIGH_RISK_THRESHOLD && profile.totalBets > 100) {
        const evidence = [{
          type: 'high_risk_profile',
          riskScore: profile.riskScore,
          riskFactors: profile.riskFactors,
          totalBets: profile.totalBets
        }];

        await this.createFraudAlert(
          'unusual_patterns',
          profile.playerWallet,
          profile.riskScore,
          evidence
        );
      }
    });
  }

  private startMetricsUpdates(): void {
    this.metricsUpdateInterval = setInterval(() => {
      this.updateSecurityMetrics();
    }, 300000); // Every 5 minutes
  }

  private updateSecurityMetrics(): void {
    const metrics = this.getSecurityMetrics();
    console.log(`📊 Security metrics: ${metrics.fraudAlertsToday} alerts today, ${metrics.highRiskPlayers} high-risk players`);
  }

  private startCleanupTasks(): void {
    this.cleanupInterval = setInterval(() => {
      this.performCleanup();
    }, 3600000); // Every hour
  }

  private performCleanup(): void {
    const now = Date.now();
    const maxAge = 30 * 24 * 60 * 60 * 1000; // 30 days
    let cleanedEvents = 0;
    let cleanedAlerts = 0;

    // Clean old audit events
    for (const [eventId, event] of this.auditEvents.entries()) {
      if (now - event.timestamp > maxAge) {
        this.auditEvents.delete(eventId);
        this.auditStorage.deleteGameState(`audit_${eventId}`);
        cleanedEvents++;
      }
    }

    // Clean old resolved alerts
    for (const [alertId, alert] of this.fraudAlerts.entries()) {
      if (alert.status !== 'active' && now - alert.timestamp > maxAge) {
        this.fraudAlerts.delete(alertId);
        this.auditStorage.deleteGameState(`alert_${alertId}`);
        cleanedAlerts++;
      }
    }

    if (cleanedEvents > 0 || cleanedAlerts > 0) {
      console.log(`🧹 Audit cleanup: ${cleanedEvents} events, ${cleanedAlerts} alerts`);
    }
  }

  /**
   * Generate comprehensive security report
   */
  async generateSecurityReport(): Promise<{
    reportId: string;
    timestamp: number;
    metrics: SecurityMetrics;
    topRiskyPlayers: PlayerRiskProfile[];
    recentAlerts: FraudAlert[];
    recommendations: string[];
  }> {
    const reportId = `security_report_${Date.now()}`;
    const metrics = this.getSecurityMetrics();
    
    // Get top risky players
    const topRiskyPlayers = Array.from(this.playerProfiles.values())
      .sort((a, b) => b.riskScore - a.riskScore)
      .slice(0, 10);

    // Get recent alerts
    const recentAlerts = (await this.getFraudAlerts())
      .filter(a => a.status === 'active')
      .slice(0, 20);

    // Generate recommendations
    const recommendations: string[] = [];
    
    if (metrics.falsePositiveRate > 0.3) {
      recommendations.push('High false positive rate detected. Review fraud detection thresholds.');
    }
    
    if (metrics.highRiskPlayers > 50) {
      recommendations.push('Large number of high-risk players. Consider implementing additional verification.');
    }
    
    if (metrics.fraudAlertsToday > 20) {
      recommendations.push('High number of fraud alerts today. Investigate for potential attack patterns.');
    }

    return {
      reportId,
      timestamp: Date.now(),
      metrics,
      topRiskyPlayers,
      recentAlerts,
      recommendations
    };
  }

  /**
   * Shutdown audit system
   */
  shutdown(): void {
    console.log('🛑 Shutting down Crash Audit System...');

    // Clear intervals
    if (this.fraudDetectionInterval) clearInterval(this.fraudDetectionInterval);
    if (this.metricsUpdateInterval) clearInterval(this.metricsUpdateInterval);
    if (this.cleanupInterval) clearInterval(this.cleanupInterval);

    // Clear sensitive data
    this.auditEvents.clear();
    this.fraudAlerts.clear();
    this.playerProfiles.clear();
    this.masterKey.fill(0);

    console.log('✅ Crash Audit System shutdown complete');
  }
}

export default CrashAuditSystem;