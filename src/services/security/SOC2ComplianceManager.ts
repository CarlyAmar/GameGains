import { PublicKey } from '@solana/web3.js';

export interface SecurityEvent {
  id: string;
  timestamp: Date;
  eventType: SecurityEventType;
  severity: 'low' | 'medium' | 'high' | 'critical';
  userId?: string;
  sessionId: string;
  ipAddress: string;
  userAgent: string;
  resource: string;
  action: string;
  outcome: 'success' | 'failure' | 'blocked';
  riskScore: number;
  details: Record<string, any>;
  geolocation?: {
    country: string;
    region: string;
    city: string;
    coordinates: [number, number];
  };
  deviceFingerprint: string;
  encryptedData?: string;
  complianceFlags: string[];
}

export type SecurityEventType = 
  | 'authentication' 
  | 'authorization' 
  | 'data_access' 
  | 'transaction' 
  | 'admin_action'
  | 'wallet_connection'
  | 'game_action'
  | 'financial_transaction'
  | 'suspicious_activity'
  | 'security_violation'
  | 'system_access'
  | 'configuration_change'
  | 'data_export'
  | 'privacy_event';

export interface ComplianceMetrics {
  totalEvents: number;
  criticalEvents: number;
  highSeverityEvents: number;
  blockedAttempts: number;
  uniqueUsers: number;
  averageRiskScore: number;
  complianceScore: number;
  auditReadiness: boolean;
  lastAuditDate: Date;
  nextAuditDue: Date;
  failedControls: string[];
  passedControls: string[];
}

export interface AuditLog {
  id: string;
  timestamp: Date;
  auditType: 'access' | 'change' | 'financial' | 'security' | 'compliance';
  entity: string;
  entityId: string;
  action: string;
  actor: string;
  actorRole: string;
  beforeState?: Record<string, any>;
  afterState?: Record<string, any>;
  businessJustification: string;
  approvalRequired: boolean;
  approvedBy?: string;
  approvalTimestamp?: Date;
  retentionPeriod: number; // days
  complianceRelevant: boolean;
  regulatoryImpact: string[];
  evidenceHash: string;
}

export interface AccessControl {
  userId: string;
  roles: string[];
  permissions: string[];
  accessLevel: 'public' | 'authenticated' | 'premium' | 'admin' | 'system';
  restrictions: {
    ipWhitelist?: string[];
    timeRestrictions?: {
      allowedHours: [number, number];
      allowedDays: number[];
      timezone: string;
    };
    geographicRestrictions?: string[];
    deviceRestrictions?: string[];
  };
  lastAccess: Date;
  failedAttempts: number;
  accountLocked: boolean;
  lockoutExpiry?: Date;
  mfaEnabled: boolean;
  mfaMethod: 'totp' | 'sms' | 'email' | 'hardware';
  sessionTimeout: number;
  privilegedAccess: boolean;
  privilegedUntil?: Date;
}

export interface PrivacyCompliance {
  dataProcessingPurposes: string[];
  legalBasis: string;
  consentGiven: boolean;
  consentTimestamp?: Date;
  dataRetentionPeriod: number;
  dataMinimization: boolean;
  rightToErasure: boolean;
  rightToPortability: boolean;
  rightToRectification: boolean;
  dataBreachNotified: boolean;
  supervisoryAuthority: string;
  crossBorderTransfers: boolean;
  adequacyDecision: boolean;
  safeguards: string[];
}

export class SOC2ComplianceManager {
  private static instance: SOC2ComplianceManager;
  private auditLogs: AuditLog[] = [];
  private securityEvents: SecurityEvent[] = [];
  private accessControls: Map<string, AccessControl> = new Map();
  private privacyCompliance: Map<string, PrivacyCompliance> = new Map();
  private encryptionKey: string;
  private retentionPolicies: Map<string, number> = new Map();

  private constructor() {
    this.encryptionKey = this.generateEncryptionKey();
    this.initializeRetentionPolicies();
    this.startComplianceMonitoring();
  }

  public static getInstance(): SOC2ComplianceManager {
    if (!SOC2ComplianceManager.instance) {
      SOC2ComplianceManager.instance = new SOC2ComplianceManager();
    }
    return SOC2ComplianceManager.instance;
  }

  // Security Event Logging
  public async logSecurityEvent(event: Omit<SecurityEvent, 'id' | 'timestamp' | 'encryptedData' | 'complianceFlags'>): Promise<void> {
    const securityEvent: SecurityEvent = {
      ...event,
      id: this.generateEventId(),
      timestamp: new Date(),
      encryptedData: await this.encryptSensitiveData(event.details),
      complianceFlags: this.determineComplianceFlags(event)
    };

    this.securityEvents.push(securityEvent);
    
    // Real-time alerting for critical events
    if (event.severity === 'critical') {
      await this.triggerCriticalAlert(securityEvent);
    }

    // Store in compliance database
    await this.storeSecurityEvent(securityEvent);
    
    // Update risk metrics
    await this.updateRiskMetrics(securityEvent);
  }

  // Audit Logging
  public async createAuditLog(auditData: Omit<AuditLog, 'id' | 'timestamp' | 'evidenceHash'>): Promise<string> {
    const auditLog: AuditLog = {
      ...auditData,
      id: this.generateAuditId(),
      timestamp: new Date(),
      evidenceHash: await this.generateEvidenceHash(auditData)
    };

    this.auditLogs.push(auditLog);
    
    // Store in tamper-proof audit database
    await this.storeAuditLog(auditLog);
    
    return auditLog.id;
  }

  // Access Control Management
  public async validateAccess(userId: string, resource: string, action: string): Promise<boolean> {
    const accessControl = this.accessControls.get(userId);
    if (!accessControl) {
      await this.logSecurityEvent({
        eventType: 'authorization',
        severity: 'medium',
        userId,
        sessionId: this.getCurrentSessionId(),
        ipAddress: this.getCurrentIP(),
        userAgent: this.getCurrentUserAgent(),
        resource,
        action,
        outcome: 'failure',
        riskScore: 75,
        details: { reason: 'no_access_control_found' },
        deviceFingerprint: this.getDeviceFingerprint()
      });
      return false;
    }

    // Check account status
    if (accessControl.accountLocked) {
      if (accessControl.lockoutExpiry && accessControl.lockoutExpiry > new Date()) {
        await this.logSecurityEvent({
          eventType: 'authorization',
          severity: 'medium',
          userId,
          sessionId: this.getCurrentSessionId(),
          ipAddress: this.getCurrentIP(),
          userAgent: this.getCurrentUserAgent(),
          resource,
          action,
          outcome: 'blocked',
          riskScore: 80,
          details: { reason: 'account_locked' },
          deviceFingerprint: this.getDeviceFingerprint()
        });
        return false;
      } else {
        // Auto-unlock expired lockout
        accessControl.accountLocked = false;
        accessControl.lockoutExpiry = undefined;
        accessControl.failedAttempts = 0;
      }
    }

    // Validate permissions
    const hasPermission = this.checkPermissions(accessControl, resource, action);
    if (!hasPermission) {
      accessControl.failedAttempts++;
      
      if (accessControl.failedAttempts >= 5) {
        accessControl.accountLocked = true;
        accessControl.lockoutExpiry = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes
        
        await this.logSecurityEvent({
          eventType: 'security_violation',
          severity: 'high',
          userId,
          sessionId: this.getCurrentSessionId(),
          ipAddress: this.getCurrentIP(),
          userAgent: this.getCurrentUserAgent(),
          resource,
          action,
          outcome: 'blocked',
          riskScore: 90,
          details: { reason: 'account_locked_due_to_failed_attempts' },
          deviceFingerprint: this.getDeviceFingerprint()
        });
      }
      
      return false;
    }

    // Check restrictions
    const restrictionCheck = await this.validateRestrictions(accessControl);
    if (!restrictionCheck.allowed) {
      await this.logSecurityEvent({
        eventType: 'authorization',
        severity: 'medium',
        userId,
        sessionId: this.getCurrentSessionId(),
        ipAddress: this.getCurrentIP(),
        userAgent: this.getCurrentUserAgent(),
        resource,
        action,
        outcome: 'blocked',
        riskScore: 70,
        details: { reason: restrictionCheck.reason },
        deviceFingerprint: this.getDeviceFingerprint()
      });
      return false;
    }

    // Update last access
    accessControl.lastAccess = new Date();
    accessControl.failedAttempts = 0;

    await this.logSecurityEvent({
      eventType: 'authorization',
      severity: 'low',
      userId,
      sessionId: this.getCurrentSessionId(),
      ipAddress: this.getCurrentIP(),
      userAgent: this.getCurrentUserAgent(),
      resource,
      action,
      outcome: 'success',
      riskScore: 10,
      details: { permissions: accessControl.permissions },
      deviceFingerprint: this.getDeviceFingerprint()
    });

    return true;
  }

  // Privacy Compliance
  public async processPersonalData(userId: string, dataType: string, purpose: string): Promise<boolean> {
    const privacy = this.privacyCompliance.get(userId);
    if (!privacy) {
      return false;
    }

    if (!privacy.consentGiven || !privacy.dataProcessingPurposes.includes(purpose)) {
      await this.logSecurityEvent({
        eventType: 'privacy_event',
        severity: 'high',
        userId,
        sessionId: this.getCurrentSessionId(),
        ipAddress: this.getCurrentIP(),
        userAgent: this.getCurrentUserAgent(),
        resource: `personal_data_${dataType}`,
        action: 'process',
        outcome: 'blocked',
        riskScore: 85,
        details: { reason: 'no_consent_or_invalid_purpose' },
        deviceFingerprint: this.getDeviceFingerprint()
      });
      return false;
    }

    await this.createAuditLog({
      auditType: 'compliance',
      entity: 'personal_data',
      entityId: `${userId}_${dataType}`,
      action: 'process',
      actor: 'system',
      actorRole: 'data_processor',
      businessJustification: purpose,
      approvalRequired: false,
      retentionPeriod: privacy.dataRetentionPeriod,
      complianceRelevant: true,
      regulatoryImpact: ['GDPR', 'CCPA']
    });

    return true;
  }

  // Compliance Metrics
  public async getComplianceMetrics(): Promise<ComplianceMetrics> {
    const now = new Date();
    const last24Hours = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    
    const recentEvents = this.securityEvents.filter(e => e.timestamp >= last24Hours);
    
    return {
      totalEvents: recentEvents.length,
      criticalEvents: recentEvents.filter(e => e.severity === 'critical').length,
      highSeverityEvents: recentEvents.filter(e => e.severity === 'high').length,
      blockedAttempts: recentEvents.filter(e => e.outcome === 'blocked').length,
      uniqueUsers: new Set(recentEvents.map(e => e.userId).filter(Boolean)).size,
      averageRiskScore: recentEvents.reduce((sum, e) => sum + e.riskScore, 0) / recentEvents.length || 0,
      complianceScore: await this.calculateComplianceScore(),
      auditReadiness: await this.assessAuditReadiness(),
      lastAuditDate: new Date('2024-01-15'), // Mock date
      nextAuditDue: new Date('2024-07-15'), // Mock date
      failedControls: await this.getFailedControls(),
      passedControls: await this.getPassedControls()
    };
  }

  // Data Retention
  public async enforceDataRetention(): Promise<void> {
    const now = new Date();
    
    // Clean up expired security events
    this.securityEvents = this.securityEvents.filter(event => {
      const retentionPeriod = this.retentionPolicies.get(event.eventType) || 2555; // 7 years default
      const expiryDate = new Date(event.timestamp.getTime() + retentionPeriod * 24 * 60 * 60 * 1000);
      return expiryDate > now;
    });

    // Clean up expired audit logs
    this.auditLogs = this.auditLogs.filter(log => {
      const expiryDate = new Date(log.timestamp.getTime() + log.retentionPeriod * 24 * 60 * 60 * 1000);
      return expiryDate > now;
    });

    await this.createAuditLog({
      auditType: 'compliance',
      entity: 'data_retention',
      entityId: 'system',
      action: 'cleanup',
      actor: 'system',
      actorRole: 'data_controller',
      businessJustification: 'regulatory_compliance',
      approvalRequired: false,
      retentionPeriod: 2555,
      complianceRelevant: true,
      regulatoryImpact: ['GDPR', 'SOC2']
    });
  }

  // Risk Assessment
  public async assessRisk(userId: string, action: string, context: Record<string, any>): Promise<number> {
    let riskScore = 0;

    // Base risk factors
    riskScore += this.assessUserRisk(userId);
    riskScore += this.assessActionRisk(action);
    riskScore += this.assessContextualRisk(context);
    riskScore += await this.assessBehavioralRisk(userId, action);

    return Math.min(100, Math.max(0, riskScore));
  }

  // Incident Response
  public async handleSecurityIncident(incident: {
    type: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    description: string;
    affectedUsers: string[];
    systemsAffected: string[];
    dataCompromised: boolean;
  }): Promise<void> {
    const incidentId = this.generateIncidentId();
    
    await this.createAuditLog({
      auditType: 'security',
      entity: 'security_incident',
      entityId: incidentId,
      action: 'create',
      actor: 'system',
      actorRole: 'incident_handler',
      businessJustification: 'security_response',
      approvalRequired: true,
      retentionPeriod: 2555,
      complianceRelevant: true,
      regulatoryImpact: ['SOC2', 'ISO27001']
    });

    // Notify relevant stakeholders
    await this.notifyStakeholders(incident);
    
    // Implement containment measures
    if (incident.severity === 'critical') {
      await this.implementEmergencyControls(incident);
    }

    // Log for compliance
    await this.logSecurityEvent({
      eventType: 'security_violation',
      severity: incident.severity,
      sessionId: this.getCurrentSessionId(),
      ipAddress: this.getCurrentIP(),
      userAgent: this.getCurrentUserAgent(),
      resource: 'security_incident',
      action: 'handle',
      outcome: 'success',
      riskScore: incident.severity === 'critical' ? 100 : 80,
      details: {
        incidentId,
        type: incident.type,
        description: incident.description,
        affectedUsers: incident.affectedUsers.length,
        systemsAffected: incident.systemsAffected,
        dataCompromised: incident.dataCompromised
      },
      deviceFingerprint: this.getDeviceFingerprint()
    });
  }

  // Private helper methods
  private generateEventId(): string {
    return `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateAuditId(): string {
    return `aud_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateIncidentId(): string {
    return `inc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateEncryptionKey(): string {
    // In production, use proper key management
    return Array.from(crypto.getRandomValues(new Uint8Array(32)))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  private async encryptSensitiveData(data: Record<string, any>): Promise<string> {
    // Implement proper encryption in production
    return btoa(JSON.stringify(data));
  }

  private determineComplianceFlags(event: any): string[] {
    const flags: string[] = [];
    
    if (event.severity === 'critical') flags.push('CRITICAL_ALERT');
    if (event.eventType === 'financial_transaction') flags.push('FINANCIAL_AUDIT');
    if (event.userId) flags.push('PERSONAL_DATA');
    if (event.outcome === 'blocked') flags.push('SECURITY_CONTROL');
    
    return flags;
  }

  private async triggerCriticalAlert(event: SecurityEvent): Promise<void> {
    // Implement real-time alerting system
    console.warn('CRITICAL SECURITY EVENT:', event);
  }

  private async storeSecurityEvent(event: SecurityEvent): Promise<void> {
    // Store in secure, tamper-proof database
    // Implementation would connect to actual database
  }

  private async storeAuditLog(log: AuditLog): Promise<void> {
    // Store in tamper-proof audit database
    // Implementation would connect to actual database
  }

  private async updateRiskMetrics(event: SecurityEvent): Promise<void> {
    // Update real-time risk scoring
  }

  private async generateEvidenceHash(auditData: any): Promise<string> {
    // Generate cryptographic hash for audit trail integrity
    const dataString = JSON.stringify(auditData);
    const encoder = new TextEncoder();
    const data = encoder.encode(dataString);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  private checkPermissions(accessControl: AccessControl, resource: string, action: string): boolean {
    // Implement role-based access control logic
    return accessControl.permissions.includes(`${resource}:${action}`) ||
           accessControl.permissions.includes(`${resource}:*`) ||
           accessControl.permissions.includes('*:*');
  }

  private async validateRestrictions(accessControl: AccessControl): Promise<{ allowed: boolean; reason?: string }> {
    // Check IP restrictions
    if (accessControl.restrictions.ipWhitelist?.length) {
      const currentIP = this.getCurrentIP();
      if (!accessControl.restrictions.ipWhitelist.includes(currentIP)) {
        return { allowed: false, reason: 'ip_not_whitelisted' };
      }
    }

    // Check time restrictions
    if (accessControl.restrictions.timeRestrictions) {
      const now = new Date();
      const currentHour = now.getHours();
      const currentDay = now.getDay();
      
      const { allowedHours, allowedDays } = accessControl.restrictions.timeRestrictions;
      
      if (currentHour < allowedHours[0] || currentHour > allowedHours[1]) {
        return { allowed: false, reason: 'outside_allowed_hours' };
      }
      
      if (!allowedDays.includes(currentDay)) {
        return { allowed: false, reason: 'outside_allowed_days' };
      }
    }

    return { allowed: true };
  }

  private initializeRetentionPolicies(): void {
    this.retentionPolicies.set('authentication', 90);
    this.retentionPolicies.set('authorization', 365);
    this.retentionPolicies.set('financial_transaction', 2555); // 7 years
    this.retentionPolicies.set('security_violation', 2555);
    this.retentionPolicies.set('admin_action', 2555);
    this.retentionPolicies.set('privacy_event', 2555);
  }

  private startComplianceMonitoring(): void {
    // Start background monitoring
    setInterval(() => {
      this.enforceDataRetention();
    }, 24 * 60 * 60 * 1000); // Daily
  }

  private async calculateComplianceScore(): Promise<number> {
    // Calculate overall compliance score based on various factors
    let score = 100;
    
    const recentCritical = this.securityEvents.filter(e => 
      e.severity === 'critical' && 
      e.timestamp > new Date(Date.now() - 24 * 60 * 60 * 1000)
    ).length;
    
    score -= recentCritical * 10;
    
    return Math.max(0, score);
  }

  private async assessAuditReadiness(): Promise<boolean> {
    // Assess if system is ready for audit
    const requiredControls = await this.getRequiredControls();
    const implementedControls = await this.getImplementedControls();
    
    return requiredControls.every(control => implementedControls.includes(control));
  }

  private async getFailedControls(): Promise<string[]> {
    return []; // Mock implementation
  }

  private async getPassedControls(): Promise<string[]> {
    return [
      'access_control',
      'audit_logging',
      'data_encryption',
      'incident_response',
      'risk_assessment'
    ];
  }

  private async getRequiredControls(): Promise<string[]> {
    return [
      'access_control',
      'audit_logging',
      'data_encryption',
      'incident_response',
      'risk_assessment',
      'data_retention',
      'privacy_protection'
    ];
  }

  private async getImplementedControls(): Promise<string[]> {
    return [
      'access_control',
      'audit_logging',
      'data_encryption',
      'incident_response',
      'risk_assessment'
    ];
  }

  private assessUserRisk(userId: string): number {
    const accessControl = this.accessControls.get(userId);
    if (!accessControl) return 50;
    
    let risk = 0;
    risk += accessControl.failedAttempts * 5;
    risk += accessControl.privilegedAccess ? 20 : 0;
    risk += !accessControl.mfaEnabled ? 15 : 0;
    
    return risk;
  }

  private assessActionRisk(action: string): number {
    const highRiskActions = ['transfer', 'withdraw', 'admin', 'delete'];
    return highRiskActions.includes(action) ? 30 : 10;
  }

  private assessContextualRisk(context: Record<string, any>): number {
    let risk = 0;
    
    if (context.amount && context.amount > 10000) risk += 20;
    if (context.newDevice) risk += 15;
    if (context.foreignIP) risk += 25;
    if (context.offHours) risk += 10;
    
    return risk;
  }

  private async assessBehavioralRisk(userId: string, action: string): Promise<number> {
    // Analyze user behavior patterns
    const userEvents = this.securityEvents.filter(e => e.userId === userId);
    const recentEvents = userEvents.filter(e => 
      e.timestamp > new Date(Date.now() - 24 * 60 * 60 * 1000)
    );
    
    if (recentEvents.length > 100) return 20; // High activity
    if (recentEvents.filter(e => e.outcome === 'failure').length > 5) return 25; // Multiple failures
    
    return 5;
  }

  private async notifyStakeholders(incident: any): Promise<void> {
    // Implement stakeholder notification
  }

  private async implementEmergencyControls(incident: any): Promise<void> {
    // Implement emergency security controls
  }

  // Mock implementations for session/request context
  private getCurrentSessionId(): string {
    return `sess_${Date.now()}`;
  }

  private getCurrentIP(): string {
    return '192.168.1.1'; // Mock IP
  }

  private getCurrentUserAgent(): string {
    return navigator.userAgent;
  }

  private getDeviceFingerprint(): string {
    return `fp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}

export default SOC2ComplianceManager;