import { PublicKey } from '@solana/web3.js';
import SOC2ComplianceManager from './SOC2ComplianceManager';

export interface SecurityContext {
  userId?: string;
  sessionId: string;
  ipAddress: string;
  userAgent: string;
  timestamp: Date;
  resource: string;
  action: string;
  deviceFingerprint: string;
  geolocation?: {
    country: string;
    region: string;
    city: string;
    coordinates: [number, number];
  };
  requestHeaders: Record<string, string>;
  riskFactors: string[];
}

export interface SecurityPolicy {
  id: string;
  name: string;
  description: string;
  category: 'access' | 'transaction' | 'data' | 'system' | 'compliance';
  severity: 'low' | 'medium' | 'high' | 'critical';
  conditions: SecurityCondition[];
  actions: SecurityAction[];
  enabled: boolean;
  lastModified: Date;
  modifiedBy: string;
}

export interface SecurityCondition {
  type: 'user_role' | 'ip_range' | 'time_range' | 'risk_score' | 'transaction_amount' | 'frequency' | 'geolocation' | 'device' | 'behavioral';
  operator: 'equals' | 'not_equals' | 'greater_than' | 'less_than' | 'contains' | 'in_range' | 'matches_pattern';
  value: any;
  metadata?: Record<string, any>;
}

export interface SecurityAction {
  type: 'allow' | 'deny' | 'require_mfa' | 'require_approval' | 'log_event' | 'alert' | 'quarantine' | 'rate_limit';
  parameters?: Record<string, any>;
  priority: number;
}

export interface RateLimitConfig {
  resource: string;
  maxRequests: number;
  windowMs: number;
  skipSuccessfulRequests: boolean;
  skipFailedRequests: boolean;
  keyGenerator: (context: SecurityContext) => string;
}

export interface SecurityResponse {
  allowed: boolean;
  action: 'allow' | 'deny' | 'require_mfa' | 'require_approval' | 'rate_limited';
  reason?: string;
  riskScore: number;
  additionalData?: Record<string, any>;
  requiresApproval?: boolean;
  approvalRequired?: {
    type: 'manual' | 'automatic';
    approvers: string[];
    timeout: number;
  };
  mfaRequired?: {
    methods: string[];
    timeout: number;
  };
}

export class SecurityMiddleware {
  private static instance: SecurityMiddleware;
  private complianceManager: SOC2ComplianceManager;
  private securityPolicies: Map<string, SecurityPolicy> = new Map();
  private rateLimiters: Map<string, Map<string, { count: number; resetTime: number }>> = new Map();
  private suspiciousActivities: Map<string, { events: any[]; firstSeen: Date; lastSeen: Date }> = new Map();
  private behavioralProfiles: Map<string, any> = new Map();

  private constructor() {
    this.complianceManager = SOC2ComplianceManager.getInstance();
    this.initializeSecurityPolicies();
    this.startSecurityMonitoring();
  }

  public static getInstance(): SecurityMiddleware {
    if (!SecurityMiddleware.instance) {
      SecurityMiddleware.instance = new SecurityMiddleware();
    }
    return SecurityMiddleware.instance;
  }

  // Main security validation method
  public async validateRequest(context: SecurityContext): Promise<SecurityResponse> {
    try {
      // Calculate risk score
      const riskScore = await this.calculateRiskScore(context);
      
      // Check rate limiting
      const rateLimitResult = await this.checkRateLimit(context);
      if (!rateLimitResult.allowed) {
        await this.logSecurityEvent(context, 'rate_limit_exceeded', 'medium', riskScore);
        return {
          allowed: false,
          action: 'rate_limited',
          reason: 'Rate limit exceeded',
          riskScore
        };
      }

      // Apply security policies
      const policyResult = await this.applySecurityPolicies(context, riskScore);
      if (!policyResult.allowed) {
        await this.logSecurityEvent(context, 'policy_violation', 'high', riskScore);
        return policyResult;
      }

      // Check for suspicious activity
      const suspiciousResult = await this.checkSuspiciousActivity(context);
      if (!suspiciousResult.allowed) {
        await this.logSecurityEvent(context, 'suspicious_activity', 'high', riskScore);
        return suspiciousResult;
      }

      // Update behavioral profile
      await this.updateBehavioralProfile(context);

      // Log successful access
      await this.logSecurityEvent(context, 'access_granted', 'low', riskScore);

      return {
        allowed: true,
        action: 'allow',
        riskScore
      };

    } catch (error) {
      await this.logSecurityEvent(context, 'security_error', 'critical', 100);
      return {
        allowed: false,
        action: 'deny',
        reason: 'Security validation failed',
        riskScore: 100
      };
    }
  }

  // Transaction-specific security validation
  public async validateTransaction(context: SecurityContext, transactionData: {
    amount: number;
    currency: string;
    recipient?: string;
    type: 'deposit' | 'withdrawal' | 'transfer' | 'bet' | 'trade';
  }): Promise<SecurityResponse> {
    const enhancedContext = {
      ...context,
      action: `transaction_${transactionData.type}`,
      resource: 'financial_transaction'
    };

    // Base validation
    const baseResult = await this.validateRequest(enhancedContext);
    if (!baseResult.allowed) {
      return baseResult;
    }

    // Transaction-specific checks
    const transactionRisk = await this.assessTransactionRisk(transactionData, context);
    const totalRisk = Math.max(baseResult.riskScore, transactionRisk);

    // High-value transaction checks
    if (transactionData.amount > 10000) {
      await this.logSecurityEvent(enhancedContext, 'high_value_transaction', 'high', totalRisk);
      
      if (totalRisk > 70) {
        return {
          allowed: false,
          action: 'require_approval',
          reason: 'High-value transaction requires approval',
          riskScore: totalRisk,
          requiresApproval: true,
          approvalRequired: {
            type: 'manual',
            approvers: ['security_team', 'compliance_officer'],
            timeout: 3600000 // 1 hour
          }
        };
      }
    }

    // Withdrawal-specific checks
    if (transactionData.type === 'withdrawal' && totalRisk > 50) {
      return {
        allowed: false,
        action: 'require_mfa',
        reason: 'Withdrawal requires multi-factor authentication',
        riskScore: totalRisk,
        mfaRequired: {
          methods: ['totp', 'email'],
          timeout: 300000 // 5 minutes
        }
      };
    }

    await this.logSecurityEvent(enhancedContext, 'transaction_approved', 'low', totalRisk);
    return {
      allowed: true,
      action: 'allow',
      riskScore: totalRisk
    };
  }

  // Data access security validation
  public async validateDataAccess(context: SecurityContext, dataType: 'personal' | 'financial' | 'system' | 'audit'): Promise<SecurityResponse> {
    const enhancedContext = {
      ...context,
      action: `data_access_${dataType}`,
      resource: `data_${dataType}`
    };

    const baseResult = await this.validateRequest(enhancedContext);
    if (!baseResult.allowed) {
      return baseResult;
    }

    // Data-specific access controls
    if (dataType === 'personal' || dataType === 'financial') {
      // Check GDPR compliance
      const gdprCompliant = await this.checkGDPRCompliance(context.userId, dataType);
      if (!gdprCompliant) {
        await this.logSecurityEvent(enhancedContext, 'gdpr_violation', 'high', 85);
        return {
          allowed: false,
          action: 'deny',
          reason: 'GDPR compliance violation',
          riskScore: 85
        };
      }
    }

    if (dataType === 'audit' || dataType === 'system') {
      // Require elevated privileges
      if (baseResult.riskScore > 30) {
        return {
          allowed: false,
          action: 'require_mfa',
          reason: 'Privileged data access requires MFA',
          riskScore: baseResult.riskScore,
          mfaRequired: {
            methods: ['totp', 'hardware_key'],
            timeout: 300000
          }
        };
      }
    }

    await this.logSecurityEvent(enhancedContext, 'data_access_granted', 'low', baseResult.riskScore);
    return baseResult;
  }

  // Admin action security validation
  public async validateAdminAction(context: SecurityContext, actionType: string, targetResource: string): Promise<SecurityResponse> {
    const enhancedContext = {
      ...context,
      action: `admin_${actionType}`,
      resource: targetResource
    };

    const baseResult = await this.validateRequest(enhancedContext);
    if (!baseResult.allowed) {
      return baseResult;
    }

    // Admin actions always require elevated security
    if (baseResult.riskScore > 20) {
      return {
        allowed: false,
        action: 'require_approval',
        reason: 'Admin action requires approval',
        riskScore: baseResult.riskScore,
        requiresApproval: true,
        approvalRequired: {
          type: 'manual',
          approvers: ['security_admin', 'compliance_officer'],
          timeout: 7200000 // 2 hours
        }
      };
    }

    await this.logSecurityEvent(enhancedContext, 'admin_action_approved', 'medium', baseResult.riskScore);
    return baseResult;
  }

  // Risk score calculation
  private async calculateRiskScore(context: SecurityContext): Promise<number> {
    let riskScore = 0;

    // Base risk factors
    riskScore += await this.assessUserRisk(context.userId);
    riskScore += await this.assessIPRisk(context.ipAddress);
    riskScore += await this.assessTimeRisk(context.timestamp);
    riskScore += await this.assessDeviceRisk(context.deviceFingerprint);
    riskScore += await this.assessGeolocationRisk(context.geolocation);
    riskScore += await this.assessBehavioralRisk(context);

    // Additional risk factors
    riskScore += context.riskFactors.length * 5;

    return Math.min(100, Math.max(0, riskScore));
  }

  // Rate limiting implementation
  private async checkRateLimit(context: SecurityContext): Promise<{ allowed: boolean; reason?: string }> {
    const rateLimitConfigs: RateLimitConfig[] = [
      {
        resource: 'login',
        maxRequests: 5,
        windowMs: 15 * 60 * 1000, // 15 minutes
        skipSuccessfulRequests: true,
        skipFailedRequests: false,
        keyGenerator: (ctx) => `${ctx.ipAddress}_${ctx.action}`
      },
      {
        resource: 'transaction',
        maxRequests: 100,
        windowMs: 60 * 60 * 1000, // 1 hour
        skipSuccessfulRequests: false,
        skipFailedRequests: true,
        keyGenerator: (ctx) => `${ctx.userId}_transaction`
      },
      {
        resource: 'api',
        maxRequests: 1000,
        windowMs: 60 * 60 * 1000, // 1 hour
        skipSuccessfulRequests: false,
        skipFailedRequests: false,
        keyGenerator: (ctx) => `${ctx.ipAddress}_api`
      }
    ];

    for (const config of rateLimitConfigs) {
      if (context.resource.includes(config.resource) || context.action.includes(config.resource)) {
        const key = config.keyGenerator(context);
        const now = Date.now();
        
        if (!this.rateLimiters.has(config.resource)) {
          this.rateLimiters.set(config.resource, new Map());
        }
        
        const resourceLimiters = this.rateLimiters.get(config.resource)!;
        const limiter = resourceLimiters.get(key) || { count: 0, resetTime: now + config.windowMs };
        
        // Reset if window has passed
        if (now > limiter.resetTime) {
          limiter.count = 0;
          limiter.resetTime = now + config.windowMs;
        }
        
        if (limiter.count >= config.maxRequests) {
          return { allowed: false, reason: `Rate limit exceeded for ${config.resource}` };
        }
        
        limiter.count++;
        resourceLimiters.set(key, limiter);
      }
    }

    return { allowed: true };
  }

  // Security policy application
  private async applySecurityPolicies(context: SecurityContext, riskScore: number): Promise<SecurityResponse> {
    const applicablePolicies = Array.from(this.securityPolicies.values())
      .filter(policy => policy.enabled)
      .filter(policy => this.evaluateConditions(policy.conditions, context, riskScore))
      .sort((a, b) => this.getSeverityWeight(b.severity) - this.getSeverityWeight(a.severity));

    for (const policy of applicablePolicies) {
      const action = policy.actions[0]; // Take highest priority action
      
      switch (action.type) {
        case 'deny':
          return {
            allowed: false,
            action: 'deny',
            reason: `Policy violation: ${policy.name}`,
            riskScore
          };
        
        case 'require_mfa':
          return {
            allowed: false,
            action: 'require_mfa',
            reason: `MFA required by policy: ${policy.name}`,
            riskScore,
            mfaRequired: {
              methods: action.parameters?.methods || ['totp'],
              timeout: action.parameters?.timeout || 300000
            }
          };
        
        case 'require_approval':
          return {
            allowed: false,
            action: 'require_approval',
            reason: `Approval required by policy: ${policy.name}`,
            riskScore,
            requiresApproval: true,
            approvalRequired: {
              type: action.parameters?.type || 'manual',
              approvers: action.parameters?.approvers || ['security_team'],
              timeout: action.parameters?.timeout || 3600000
            }
          };
      }
    }

    return { allowed: true, action: 'allow', riskScore };
  }

  // Suspicious activity detection
  private async checkSuspiciousActivity(context: SecurityContext): Promise<SecurityResponse> {
    const key = context.userId || context.ipAddress;
    const now = new Date();
    
    if (!this.suspiciousActivities.has(key)) {
      this.suspiciousActivities.set(key, {
        events: [],
        firstSeen: now,
        lastSeen: now
      });
    }
    
    const activity = this.suspiciousActivities.get(key)!;
    activity.events.push({
      timestamp: now,
      action: context.action,
      resource: context.resource,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent
    });
    activity.lastSeen = now;
    
    // Keep only last 100 events
    if (activity.events.length > 100) {
      activity.events = activity.events.slice(-100);
    }
    
    // Check for suspicious patterns
    const recentEvents = activity.events.filter(e => 
      (now.getTime() - e.timestamp.getTime()) < 60 * 60 * 1000 // Last hour
    );
    
    // Too many actions in short time
    if (recentEvents.length > 50) {
      return {
        allowed: false,
        action: 'deny',
        reason: 'Suspicious activity: too many actions',
        riskScore: 90
      };
    }
    
    // Multiple IP addresses
    const uniqueIPs = new Set(recentEvents.map(e => e.ipAddress));
    if (uniqueIPs.size > 3) {
      return {
        allowed: false,
        action: 'require_mfa',
        reason: 'Suspicious activity: multiple IP addresses',
        riskScore: 75,
        mfaRequired: {
          methods: ['totp', 'email'],
          timeout: 300000
        }
      };
    }
    
    return { allowed: true, action: 'allow', riskScore: 0 };
  }

  // Behavioral profile management
  private async updateBehavioralProfile(context: SecurityContext): Promise<void> {
    if (!context.userId) return;
    
    const profile = this.behavioralProfiles.get(context.userId) || {
      typicalHours: new Set(),
      typicalDays: new Set(),
      commonIPs: new Set(),
      commonLocations: new Set(),
      averageSessionDuration: 0,
      commonActions: new Map()
    };
    
    // Update typical patterns
    const hour = context.timestamp.getHours();
    const day = context.timestamp.getDay();
    
    profile.typicalHours.add(hour);
    profile.typicalDays.add(day);
    profile.commonIPs.add(context.ipAddress);
    
    if (context.geolocation) {
      profile.commonLocations.add(`${context.geolocation.city}, ${context.geolocation.country}`);
    }
    
    // Update action frequency
    const actionCount = profile.commonActions.get(context.action) || 0;
    profile.commonActions.set(context.action, actionCount + 1);
    
    this.behavioralProfiles.set(context.userId, profile);
  }

  // Initialize security policies
  private initializeSecurityPolicies(): void {
    const policies: SecurityPolicy[] = [
      {
        id: 'high_risk_block',
        name: 'Block High Risk Actions',
        description: 'Block actions with risk score above 80',
        category: 'system',
        severity: 'high',
        conditions: [
          { type: 'risk_score', operator: 'greater_than', value: 80 }
        ],
        actions: [
          { type: 'deny', priority: 1 }
        ],
        enabled: true,
        lastModified: new Date(),
        modifiedBy: 'system'
      },
      {
        id: 'large_transaction_approval',
        name: 'Large Transaction Approval',
        description: 'Require approval for transactions over $10,000',
        category: 'transaction',
        severity: 'medium',
        conditions: [
          { type: 'transaction_amount', operator: 'greater_than', value: 10000 }
        ],
        actions: [
          { type: 'require_approval', priority: 1, parameters: { approvers: ['finance_team'] } }
        ],
        enabled: true,
        lastModified: new Date(),
        modifiedBy: 'system'
      },
      {
        id: 'admin_mfa_required',
        name: 'Admin MFA Required',
        description: 'Require MFA for all admin actions',
        category: 'access',
        severity: 'high',
        conditions: [
          { type: 'user_role', operator: 'contains', value: 'admin' }
        ],
        actions: [
          { type: 'require_mfa', priority: 1, parameters: { methods: ['totp', 'hardware_key'] } }
        ],
        enabled: true,
        lastModified: new Date(),
        modifiedBy: 'system'
      }
    ];

    policies.forEach(policy => {
      this.securityPolicies.set(policy.id, policy);
    });
  }

  // Helper methods
  private evaluateConditions(conditions: SecurityCondition[], context: SecurityContext, riskScore: number): boolean {
    return conditions.every(condition => {
      switch (condition.type) {
        case 'risk_score':
          return this.evaluateOperator(riskScore, condition.operator, condition.value);
        case 'user_role':
          // Mock implementation - would check actual user roles
          return true;
        case 'ip_range':
          return this.isIPInRange(context.ipAddress, condition.value);
        case 'transaction_amount':
          // Would be passed in context for transaction-specific policies
          return true;
        default:
          return true;
      }
    });
  }

  private evaluateOperator(actual: any, operator: string, expected: any): boolean {
    switch (operator) {
      case 'equals': return actual === expected;
      case 'not_equals': return actual !== expected;
      case 'greater_than': return actual > expected;
      case 'less_than': return actual < expected;
      case 'contains': return String(actual).includes(String(expected));
      default: return false;
    }
  }

  private isIPInRange(ip: string, range: string): boolean {
    // Simple IP range check implementation
    return range.split(',').some(r => ip.startsWith(r.trim()));
  }

  private getSeverityWeight(severity: string): number {
    switch (severity) {
      case 'critical': return 4;
      case 'high': return 3;
      case 'medium': return 2;
      case 'low': return 1;
      default: return 0;
    }
  }

  // Risk assessment methods
  private async assessUserRisk(userId?: string): Promise<number> {
    if (!userId) return 20;
    
    // Mock implementation - would check user history, reputation, etc.
    return 10;
  }

  private async assessIPRisk(ipAddress: string): Promise<number> {
    // Mock implementation - would check IP reputation, geolocation, etc.
    const suspiciousIPs = ['192.168.1.100', '10.0.0.1'];
    return suspiciousIPs.includes(ipAddress) ? 50 : 5;
  }

  private async assessTimeRisk(timestamp: Date): Promise<number> {
    const hour = timestamp.getHours();
    // Higher risk for off-hours access
    if (hour < 6 || hour > 22) return 15;
    return 0;
  }

  private async assessDeviceRisk(deviceFingerprint: string): Promise<number> {
    // Mock implementation - would check device reputation, novelty, etc.
    return 5;
  }

  private async assessGeolocationRisk(geolocation?: any): Promise<number> {
    if (!geolocation) return 10;
    
    // Mock implementation - would check for high-risk countries, VPNs, etc.
    const highRiskCountries = ['XX', 'YY'];
    return highRiskCountries.includes(geolocation.country) ? 25 : 0;
  }

  private async assessBehavioralRisk(context: SecurityContext): Promise<number> {
    if (!context.userId) return 15;
    
    const profile = this.behavioralProfiles.get(context.userId);
    if (!profile) return 20; // New user
    
    let risk = 0;
    
    // Check if action is unusual
    const hour = context.timestamp.getHours();
    if (!profile.typicalHours.has(hour)) risk += 10;
    
    // Check if IP is unusual
    if (!profile.commonIPs.has(context.ipAddress)) risk += 15;
    
    return risk;
  }

  private async assessTransactionRisk(transactionData: any, context: SecurityContext): Promise<number> {
    let risk = 0;
    
    // High-value transactions
    if (transactionData.amount > 50000) risk += 30;
    else if (transactionData.amount > 10000) risk += 15;
    
    // Withdrawal risk
    if (transactionData.type === 'withdrawal') risk += 10;
    
    // New recipient risk
    if (transactionData.recipient && transactionData.type === 'transfer') risk += 20;
    
    return risk;
  }

  private async checkGDPRCompliance(userId?: string, dataType?: string): Promise<boolean> {
    // Mock implementation - would check actual consent and data processing legality
    return true;
  }

  private async logSecurityEvent(context: SecurityContext, eventType: string, severity: string, riskScore: number): Promise<void> {
    await this.complianceManager.logSecurityEvent({
      eventType: eventType as any,
      severity: severity as any,
      userId: context.userId,
      sessionId: context.sessionId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      resource: context.resource,
      action: context.action,
      outcome: 'success',
      riskScore,
      details: {
        deviceFingerprint: context.deviceFingerprint,
        geolocation: context.geolocation,
        riskFactors: context.riskFactors
      },
      geolocation: context.geolocation,
      deviceFingerprint: context.deviceFingerprint
    });
  }

  private startSecurityMonitoring(): void {
    // Clean up old rate limit entries
    setInterval(() => {
      const now = Date.now();
      this.rateLimiters.forEach((resourceLimiters, resource) => {
        const expiredKeys: string[] = [];
        resourceLimiters.forEach((limiter, key) => {
          if (now > limiter.resetTime) {
            expiredKeys.push(key);
          }
        });
        expiredKeys.forEach(key => resourceLimiters.delete(key));
      });
    }, 60000); // Every minute

    // Clean up old suspicious activities
    setInterval(() => {
      const now = new Date();
      const cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000); // 7 days
      
      this.suspiciousActivities.forEach((activity, key) => {
        if (activity.lastSeen < cutoff) {
          this.suspiciousActivities.delete(key);
        }
      });
    }, 3600000); // Every hour
  }
}

export default SecurityMiddleware;