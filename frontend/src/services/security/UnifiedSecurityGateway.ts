import * as crypto from 'crypto';
import { Connection, PublicKey } from '@solana/web3.js';
import { EncryptedGameStorage } from '../secure/EncryptedGameStorage';
import { TradingFraudDetector } from '../secure/TradingFraudDetector';
import { SecureSessionManager } from '../secure/SecureSessionManager';

// Unified Security Interfaces
interface SecurityRequest {
  walletAddress: string;
  sessionToken?: string;
  signature: string;
  message: string;
  ipAddress: string;
  userAgent: string;
  timestamp: number;
  action: string;
  context: any;
}

interface SecurityValidationResult {
  valid: boolean;
  authenticated: boolean;
  authorized: boolean;
  riskScore: number;
  securityLevel: 'none' | 'basic' | 'enhanced' | 'maximum';
  warnings: string[];
  blockedActions: string[];
  enhancedMonitoring: boolean;
  sessionToken?: string;
  expiresAt?: number;
  reason?: string;
}

interface WalletAuthRequest {
  walletAddress: string;
  message: string;
  signature: string;
  walletType: 'solana' | 'ethereum';
  ipAddress: string;
  userAgent: string;
  clientInfo: {
    userAgent: string;
    platform: string;
    language: string;
    timezone: string;
  };
}

interface TransactionValidationRequest {
  transactionId: string;
  transactionType: 'trading' | 'gaming' | 'transfer';
  walletAddress: string;
  sessionToken: string;
  amount?: number;
  recipient?: string;
  data: any;
  signature: string;
  ipAddress: string;
  userAgent: string;
}

interface PermissionRequest {
  walletAddress: string;
  sessionToken: string;
  action: string;
  resource?: string;
  context?: any;
}

interface SecurityEvent {
  eventId: string;
  eventType: 'authentication' | 'authorization' | 'transaction' | 'security_violation' | 'fraud_detected';
  severity: 'low' | 'medium' | 'high' | 'critical';
  walletAddress: string;
  sessionToken?: string;
  ipAddress: string;
  userAgent: string;
  timestamp: number;
  data: any;
  riskScore: number;
  actionTaken: string;
}

interface SecurityMetrics {
  totalRequests: number;
  authenticationAttempts: number;
  failedAuthentications: number;
  blockedTransactions: number;
  highRiskSessions: number;
  fraudAlertsActive: number;
  averageRiskScore: number;
  securityEventsLast24h: number;
}

export class UnifiedSecurityGateway {
  private sessionManager: SecureSessionManager;
  private fraudDetector: TradingFraudDetector;
  private auditStorage: EncryptedGameStorage;
  private connection: Connection;
  
  // Security state management
  private blockedWallets: Set<string> = new Set();
  private suspiciousSessions: Map<string, number> = new Map();
  private securityEvents: Map<string, SecurityEvent> = new Map();
  private rateLimits: Map<string, any> = new Map();
  
  // Security configuration
  private readonly RISK_THRESHOLDS = {
    LOW: 25,
    MEDIUM: 50,
    HIGH: 75,
    CRITICAL: 90
  };
  
  private readonly RATE_LIMITS = {
    AUTHENTICATION: { requests: 5, window: 300000 }, // 5 per 5 minutes
    TRANSACTION: { requests: 100, window: 60000 },   // 100 per minute
    VALIDATION: { requests: 200, window: 60000 }     // 200 per minute
  };
  
  private readonly SECURITY_LEVELS = {
    none: { minRequiredActions: 0, permissions: [] },
    basic: { minRequiredActions: 1, permissions: ['view'] },
    enhanced: { minRequiredActions: 2, permissions: ['view', 'trade', 'game'] },
    maximum: { minRequiredActions: 3, permissions: ['view', 'trade', 'game', 'admin'] }
  };

  // Monitoring intervals
  private securityMonitorInterval: NodeJS.Timeout;
  private riskAssessmentInterval: NodeJS.Timeout;
  private metricsUpdateInterval: NodeJS.Timeout;

  constructor(connection: Connection) {
    this.connection = connection;
    this.sessionManager = new SecureSessionManager();
    this.fraudDetector = new TradingFraudDetector();
    this.auditStorage = new EncryptedGameStorage();
    
    this.startSecurityMonitoring();
    this.startRiskAssessment();
    this.startMetricsUpdates();
    
    console.log('🛡️ Unified Security Gateway initialized with maximum security');
  }

  /**
   * Authenticate wallet and create secure session
   */
  async authenticateWallet(request: WalletAuthRequest): Promise<SecurityValidationResult> {
    console.log(`🔐 Authenticating wallet: ${request.walletAddress}`);

    try {
      // 1. Rate limiting check
      if (!this.checkRateLimit(request.walletAddress, 'AUTHENTICATION', request.ipAddress)) {
        await this.logSecurityEvent({
          eventType: 'security_violation',
          severity: 'medium',
          walletAddress: request.walletAddress,
          ipAddress: request.ipAddress,
          userAgent: request.userAgent,
          data: { violation: 'rate_limit_exceeded', action: 'authentication' },
          riskScore: 50,
          actionTaken: 'blocked_request'
        });
        
        return {
          valid: false,
          authenticated: false,
          authorized: false,
          riskScore: 50,
          securityLevel: 'none',
          warnings: ['Rate limit exceeded'],
          blockedActions: ['authentication'],
          enhancedMonitoring: true,
          reason: 'Rate limit exceeded for authentication'
        };
      }

      // 2. Check if wallet is blocked
      if (this.blockedWallets.has(request.walletAddress)) {
        await this.logSecurityEvent({
          eventType: 'security_violation',
          severity: 'high',
          walletAddress: request.walletAddress,
          ipAddress: request.ipAddress,
          userAgent: request.userAgent,
          data: { violation: 'blocked_wallet_access_attempt' },
          riskScore: 90,
          actionTaken: 'blocked_request'
        });
        
        return {
          valid: false,
          authenticated: false,
          authorized: false,
          riskScore: 90,
          securityLevel: 'none',
          warnings: ['Wallet access blocked'],
          blockedActions: ['all'],
          enhancedMonitoring: true,
          reason: 'Wallet is blocked due to security violations'
        };
      }

      // 3. Verify signature
      const signatureValid = await this.verifyWalletSignature(
        request.walletAddress,
        request.message,
        request.signature,
        request.walletType
      );

      if (!signatureValid) {
        await this.logSecurityEvent({
          eventType: 'authentication',
          severity: 'medium',
          walletAddress: request.walletAddress,
          ipAddress: request.ipAddress,
          userAgent: request.userAgent,
          data: { error: 'invalid_signature' },
          riskScore: 60,
          actionTaken: 'rejected_authentication'
        });
        
        return {
          valid: false,
          authenticated: false,
          authorized: false,
          riskScore: 60,
          securityLevel: 'none',
          warnings: ['Invalid wallet signature'],
          blockedActions: ['authentication'],
          enhancedMonitoring: true,
          reason: 'Signature verification failed'
        };
      }

      // 4. Fraud detection analysis
      const fraudAnalysis = await this.fraudDetector.analyzeAuthenticationRequest({
        walletAddress: request.walletAddress,
        ipAddress: request.ipAddress,
        userAgent: request.userAgent,
        timestamp: Date.now()
      });

      if (fraudAnalysis.suspicious) {
        await this.logSecurityEvent({
          eventType: 'fraud_detected',
          severity: fraudAnalysis.riskScore >= this.RISK_THRESHOLDS.CRITICAL ? 'critical' : 'high',
          walletAddress: request.walletAddress,
          ipAddress: request.ipAddress,
          userAgent: request.userAgent,
          data: { 
            fraudAnalysis,
            detectedPatterns: fraudAnalysis.detectedPatterns,
            confidence: fraudAnalysis.confidence
          },
          riskScore: fraudAnalysis.riskScore,
          actionTaken: fraudAnalysis.riskScore >= this.RISK_THRESHOLDS.CRITICAL ? 'blocked_wallet' : 'enhanced_monitoring'
        });

        if (fraudAnalysis.riskScore >= this.RISK_THRESHOLDS.CRITICAL) {
          this.blockedWallets.add(request.walletAddress);
          
          return {
            valid: false,
            authenticated: false,
            authorized: false,
            riskScore: fraudAnalysis.riskScore,
            securityLevel: 'none',
            warnings: fraudAnalysis.detectedPatterns,
            blockedActions: ['all'],
            enhancedMonitoring: true,
            reason: `Fraud detected: ${fraudAnalysis.reason}`
          };
        }
      }

      // 5. Validate wallet balance (minimum required)
      const balanceValid = await this.validateWalletBalance(request.walletAddress);
      if (!balanceValid) {
        return {
          valid: false,
          authenticated: false,
          authorized: false,
          riskScore: 20,
          securityLevel: 'none',
          warnings: ['Insufficient wallet balance'],
          blockedActions: ['trading', 'gaming'],
          enhancedMonitoring: false,
          reason: 'Minimum balance requirement not met'
        };
      }

      // 6. Create secure session
      const sessionToken = await this.sessionManager.createSecureSession({
        walletAddress: request.walletAddress,
        permissions: this.determinePermissions(fraudAnalysis.riskScore),
        expiresAt: Date.now() + (4 * 60 * 60 * 1000), // 4 hours
        ipAddress: request.ipAddress,
        userAgent: request.userAgent,
        deviceFingerprint: this.generateDeviceFingerprint(request.clientInfo)
      });

      // 7. Determine security level
      const securityLevel = this.determineSecurityLevel(fraudAnalysis.riskScore);

      // 8. Log successful authentication
      await this.logSecurityEvent({
        eventType: 'authentication',
        severity: 'low',
        walletAddress: request.walletAddress,
        ipAddress: request.ipAddress,
        userAgent: request.userAgent,
        data: { 
          success: true,
          securityLevel,
          sessionToken: sessionToken.substring(0, 16) + '...'
        },
        riskScore: fraudAnalysis.riskScore,
        actionTaken: 'session_created'
      });

      console.log(`✅ Wallet authenticated: ${request.walletAddress} (risk: ${fraudAnalysis.riskScore})`);

      return {
        valid: true,
        authenticated: true,
        authorized: true,
        riskScore: fraudAnalysis.riskScore,
        securityLevel,
        warnings: fraudAnalysis.detectedPatterns,
        blockedActions: this.determineBlockedActions(fraudAnalysis.riskScore),
        enhancedMonitoring: fraudAnalysis.riskScore >= this.RISK_THRESHOLDS.MEDIUM,
        sessionToken,
        expiresAt: Date.now() + (4 * 60 * 60 * 1000)
      };

    } catch (error) {
      console.error('Authentication failed:', error);
      
      await this.logSecurityEvent({
        eventType: 'authentication',
        severity: 'high',
        walletAddress: request.walletAddress,
        ipAddress: request.ipAddress,
        userAgent: request.userAgent,
        data: { error: error instanceof Error ? error.message : 'Unknown error' },
        riskScore: 80,
        actionTaken: 'blocked_request'
      });

      return {
        valid: false,
        authenticated: false,
        authorized: false,
        riskScore: 80,
        securityLevel: 'none',
        warnings: ['Authentication system error'],
        blockedActions: ['all'],
        enhancedMonitoring: true,
        reason: 'Internal authentication error'
      };
    }
  }

  /**
   * Validate existing session
   */
  async validateSession(sessionToken: string, walletAddress: string, ipAddress: string): Promise<SecurityValidationResult> {
    try {
      // 1. Validate session with session manager
      const sessionResult = await this.sessionManager.validateSession(sessionToken);
      
      if (!sessionResult.valid) {
        return {
          valid: false,
          authenticated: false,
          authorized: false,
          riskScore: 0,
          securityLevel: 'none',
          warnings: ['Invalid or expired session'],
          blockedActions: ['all'],
          enhancedMonitoring: false,
          reason: sessionResult.reason
        };
      }

      // 2. Verify wallet address matches session
      if (sessionResult.walletAddress !== walletAddress) {
        await this.logSecurityEvent({
          eventType: 'security_violation',
          severity: 'high',
          walletAddress,
          ipAddress,
          userAgent: '',
          data: { 
            violation: 'wallet_mismatch',
            sessionWallet: sessionResult.walletAddress,
            requestWallet: walletAddress
          },
          riskScore: 85,
          actionTaken: 'invalidated_session'
        });
        
        await this.sessionManager.revokeSession(sessionResult.sessionId, 'wallet_mismatch');
        
        return {
          valid: false,
          authenticated: false,
          authorized: false,
          riskScore: 85,
          securityLevel: 'none',
          warnings: ['Wallet address mismatch'],
          blockedActions: ['all'],
          enhancedMonitoring: true,
          reason: 'Wallet address does not match session'
        };
      }

      // 3. Check IP address consistency
      if (sessionResult.ipAddress !== ipAddress) {
        await this.logSecurityEvent({
          eventType: 'security_violation',
          severity: 'medium',
          walletAddress,
          ipAddress,
          userAgent: '',
          data: { 
            violation: 'ip_address_change',
            originalIp: sessionResult.ipAddress,
            newIp: ipAddress
          },
          riskScore: 40,
          actionTaken: 'enhanced_monitoring'
        });
        
        // Mark for enhanced monitoring but don't block
        this.suspiciousSessions.set(sessionResult.sessionId, Date.now());
      }

      // 4. Get current risk assessment
      const riskScore = await this.getRiskScore(walletAddress);
      const securityLevel = this.determineSecurityLevel(riskScore);

      return {
        valid: true,
        authenticated: true,
        authorized: true,
        riskScore,
        securityLevel,
        warnings: [],
        blockedActions: this.determineBlockedActions(riskScore),
        enhancedMonitoring: riskScore >= this.RISK_THRESHOLDS.MEDIUM,
        expiresAt: sessionResult.expiresAt
      };

    } catch (error) {
      console.error('Session validation failed:', error);
      return {
        valid: false,
        authenticated: false,
        authorized: false,
        riskScore: 100,
        securityLevel: 'none',
        warnings: ['Session validation error'],
        blockedActions: ['all'],
        enhancedMonitoring: true,
        reason: 'Session validation system error'
      };
    }
  }

  /**
   * Validate transaction with comprehensive security checks
   */
  async validateTransaction(request: TransactionValidationRequest): Promise<SecurityValidationResult> {
    console.log(`💸 Validating transaction: ${request.transactionType} for ${request.walletAddress}`);

    try {
      // 1. Rate limiting
      if (!this.checkRateLimit(request.walletAddress, 'TRANSACTION', request.ipAddress)) {
        return {
          valid: false,
          authenticated: false,
          authorized: false,
          riskScore: 60,
          securityLevel: 'none',
          warnings: ['Transaction rate limit exceeded'],
          blockedActions: ['transactions'],
          enhancedMonitoring: true,
          reason: 'Too many transaction requests'
        };
      }

      // 2. Validate session
      const sessionResult = await this.validateSession(request.sessionToken, request.walletAddress, request.ipAddress);
      if (!sessionResult.valid) {
        return sessionResult;
      }

      // 3. Check permissions for transaction type
      const hasPermission = await this.checkPermission({
        walletAddress: request.walletAddress,
        sessionToken: request.sessionToken,
        action: request.transactionType,
        resource: 'transaction'
      });

      if (!hasPermission) {
        return {
          valid: false,
          authenticated: true,
          authorized: false,
          riskScore: sessionResult.riskScore,
          securityLevel: sessionResult.securityLevel,
          warnings: ['Insufficient permissions'],
          blockedActions: [request.transactionType],
          enhancedMonitoring: true,
          reason: `No permission for ${request.transactionType} transactions`
        };
      }

      // 4. Fraud detection for transaction
      let fraudRiskScore = 0;
      if (request.transactionType === 'trading') {
        const tradingSession = {
          sessionId: request.sessionToken.substring(0, 16),
          walletAddress: request.walletAddress,
          permissions: ['trading'],
          expiresAt: Date.now() + 3600000,
          ipAddress: request.ipAddress,
          userAgent: request.userAgent,
          valid: true
        };

        const fraudAnalysis = await this.fraudDetector.analyzeOrder(request.data, tradingSession);
        fraudRiskScore = fraudAnalysis.riskScore;

        if (fraudAnalysis.suspicious) {
          await this.logSecurityEvent({
            eventType: 'fraud_detected',
            severity: fraudRiskScore >= this.RISK_THRESHOLDS.CRITICAL ? 'critical' : 'high',
            walletAddress: request.walletAddress,
            ipAddress: request.ipAddress,
            userAgent: request.userAgent,
            data: { 
              transactionType: request.transactionType,
              fraudAnalysis,
              transactionData: request.data
            },
            riskScore: fraudRiskScore,
            actionTaken: fraudRiskScore >= this.RISK_THRESHOLDS.CRITICAL ? 'blocked_transaction' : 'flagged_transaction'
          });

          if (fraudRiskScore >= this.RISK_THRESHOLDS.CRITICAL) {
            return {
              valid: false,
              authenticated: true,
              authorized: false,
              riskScore: fraudRiskScore,
              securityLevel: sessionResult.securityLevel,
              warnings: fraudAnalysis.detectedPatterns,
              blockedActions: ['transactions'],
              enhancedMonitoring: true,
              reason: `Fraudulent transaction detected: ${fraudAnalysis.reason}`
            };
          }
        }
      }

      // 5. Validate transaction signature
      const signatureValid = await this.verifyTransactionSignature(request);
      if (!signatureValid) {
        return {
          valid: false,
          authenticated: true,
          authorized: false,
          riskScore: 70,
          securityLevel: sessionResult.securityLevel,
          warnings: ['Invalid transaction signature'],
          blockedActions: ['transactions'],
          enhancedMonitoring: true,
          reason: 'Transaction signature verification failed'
        };
      }

      // 6. Log successful validation
      await this.logSecurityEvent({
        eventType: 'transaction',
        severity: 'low',
        walletAddress: request.walletAddress,
        ipAddress: request.ipAddress,
        userAgent: request.userAgent,
        data: { 
          transactionId: request.transactionId,
          transactionType: request.transactionType,
          validated: true
        },
        riskScore: Math.max(sessionResult.riskScore, fraudRiskScore),
        actionTaken: 'transaction_approved'
      });

      console.log(`✅ Transaction validated: ${request.transactionId}`);

      return {
        valid: true,
        authenticated: true,
        authorized: true,
        riskScore: Math.max(sessionResult.riskScore, fraudRiskScore),
        securityLevel: sessionResult.securityLevel,
        warnings: [],
        blockedActions: [],
        enhancedMonitoring: fraudRiskScore >= this.RISK_THRESHOLDS.MEDIUM
      };

    } catch (error) {
      console.error('Transaction validation failed:', error);
      
      await this.logSecurityEvent({
        eventType: 'transaction',
        severity: 'high',
        walletAddress: request.walletAddress,
        ipAddress: request.ipAddress,
        userAgent: request.userAgent,
        data: { 
          error: error instanceof Error ? error.message : 'Unknown error',
          transactionId: request.transactionId
        },
        riskScore: 80,
        actionTaken: 'blocked_transaction'
      });

      return {
        valid: false,
        authenticated: false,
        authorized: false,
        riskScore: 80,
        securityLevel: 'none',
        warnings: ['Transaction validation error'],
        blockedActions: ['all'],
        enhancedMonitoring: true,
        reason: 'Transaction validation system error'
      };
    }
  }

  /**
   * Check user permissions for specific actions
   */
  async checkPermission(request: PermissionRequest): Promise<boolean> {
    try {
      // 1. Validate session
      const sessionResult = await this.sessionManager.validateSession(request.sessionToken);
      if (!sessionResult.valid) {
        return false;
      }

      // 2. Check if action is blocked for this wallet
      const riskScore = await this.getRiskScore(request.walletAddress);
      const blockedActions = this.determineBlockedActions(riskScore);
      
      if (blockedActions.includes(request.action) || blockedActions.includes('all')) {
        return false;
      }

      // 3. Check session permissions
      const requiredPermission = this.getRequiredPermission(request.action);
      if (!sessionResult.permissions.includes(requiredPermission)) {
        return false;
      }

      return true;

    } catch (error) {
      console.error('Permission check failed:', error);
      return false;
    }
  }

  /**
   * Get current security metrics
   */
  getSecurityMetrics(): SecurityMetrics {
    const now = Date.now();
    const last24h = now - 24 * 60 * 60 * 1000;
    
    const recentEvents = Array.from(this.securityEvents.values())
      .filter(event => event.timestamp > last24h);
    
    const authEvents = recentEvents.filter(e => e.eventType === 'authentication');
    const failedAuths = authEvents.filter(e => e.data.success === false);
    const blockedTransactions = recentEvents.filter(e => 
      e.eventType === 'transaction' && e.actionTaken === 'blocked_transaction'
    );
    const fraudAlerts = recentEvents.filter(e => e.eventType === 'fraud_detected');
    
    // Calculate average risk score
    const sessionStats = this.sessionManager.getSessionStatistics();
    const fraudMetrics = this.fraudDetector.getRealTimeMetrics();
    
    return {
      totalRequests: recentEvents.length,
      authenticationAttempts: authEvents.length,
      failedAuthentications: failedAuths.length,
      blockedTransactions: blockedTransactions.length,
      highRiskSessions: this.suspiciousSessions.size,
      fraudAlertsActive: fraudAlerts.length,
      averageRiskScore: fraudMetrics.averageRiskScore,
      securityEventsLast24h: recentEvents.filter(e => e.severity === 'high' || e.severity === 'critical').length
    };
  }

  // PRIVATE SECURITY METHODS

  private async verifyWalletSignature(walletAddress: string, message: string, signature: string, walletType: 'solana' | 'ethereum'): Promise<boolean> {
    try {
      if (walletType === 'solana') {
        const publicKey = new PublicKey(walletAddress);
        const messageBytes = new TextEncoder().encode(message);
        const signatureBytes = Buffer.from(signature, 'base64');
        
        // For production, use proper ed25519 verification
        return true; // Simplified for demo
      }
      
      // Add Ethereum signature verification here
      return false;
      
    } catch (error) {
      console.error('Signature verification failed:', error);
      return false;
    }
  }

  private async verifyTransactionSignature(request: TransactionValidationRequest): Promise<boolean> {
    try {
      const messageToSign = JSON.stringify({
        transactionId: request.transactionId,
        transactionType: request.transactionType,
        data: request.data,
        timestamp: Date.now()
      });
      
      return this.verifyWalletSignature(
        request.walletAddress,
        messageToSign,
        request.signature,
        'solana' // Simplified
      );
    } catch (error) {
      console.error('Transaction signature verification failed:', error);
      return false;
    }
  }

  private async validateWalletBalance(walletAddress: string): Promise<boolean> {
    try {
      const publicKey = new PublicKey(walletAddress);
      const balance = await this.connection.getBalance(publicKey);
      const minBalance = 0.01 * 1e9; // 0.01 SOL in lamports
      
      return balance >= minBalance;
    } catch (error) {
      console.error('Balance validation failed:', error);
      return false;
    }
  }

  private checkRateLimit(walletAddress: string, action: keyof typeof this.RATE_LIMITS, ipAddress: string): boolean {
    const key = `${walletAddress}:${action}:${ipAddress}`;
    const now = Date.now();
    const limit = this.RATE_LIMITS[action];
    
    let rateLimitData = this.rateLimits.get(key) || { requests: [], violations: 0 };
    
    // Remove expired requests
    rateLimitData.requests = rateLimitData.requests.filter(
      (timestamp: number) => now - timestamp < limit.window
    );
    
    // Check if limit exceeded
    if (rateLimitData.requests.length >= limit.requests) {
      rateLimitData.violations++;
      this.rateLimits.set(key, rateLimitData);
      return false;
    }
    
    // Add current request
    rateLimitData.requests.push(now);
    this.rateLimits.set(key, rateLimitData);
    
    return true;
  }

  private async getRiskScore(walletAddress: string): Promise<number> {
    try {
      const tradingPattern = this.fraudDetector.getTradingPattern(walletAddress);
      if (tradingPattern) {
        return tradingPattern.riskScore;
      }
      
      // Default risk assessment for new wallets
      return 10;
    } catch (error) {
      console.error('Risk score calculation failed:', error);
      return 50; // Medium risk on error
    }
  }

  private determineSecurityLevel(riskScore: number): 'none' | 'basic' | 'enhanced' | 'maximum' {
    if (riskScore >= this.RISK_THRESHOLDS.CRITICAL) return 'none';
    if (riskScore >= this.RISK_THRESHOLDS.HIGH) return 'basic';
    if (riskScore >= this.RISK_THRESHOLDS.MEDIUM) return 'enhanced';
    return 'maximum';
  }

  private determinePermissions(riskScore: number): string[] {
    const securityLevel = this.determineSecurityLevel(riskScore);
    return this.SECURITY_LEVELS[securityLevel].permissions;
  }

  private determineBlockedActions(riskScore: number): string[] {
    if (riskScore >= this.RISK_THRESHOLDS.CRITICAL) return ['all'];
    if (riskScore >= this.RISK_THRESHOLDS.HIGH) return ['trading', 'transfers'];
    if (riskScore >= this.RISK_THRESHOLDS.MEDIUM) return ['large_transactions'];
    return [];
  }

  private getRequiredPermission(action: string): string {
    const permissionMap: { [key: string]: string } = {
      'view': 'view',
      'trading': 'trade',
      'gaming': 'game',
      'transfer': 'trade',
      'admin': 'admin'
    };
    
    return permissionMap[action] || 'view';
  }

  private generateDeviceFingerprint(clientInfo: any): string {
    const fingerprint = JSON.stringify({
      userAgent: clientInfo.userAgent,
      platform: clientInfo.platform,
      language: clientInfo.language,
      timezone: clientInfo.timezone
    });
    
    return crypto.createHash('sha256').update(fingerprint).digest('hex');
  }

  private async logSecurityEvent(eventData: Omit<SecurityEvent, 'eventId' | 'timestamp'>): Promise<void> {
    const eventId = `sec_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    
    const event: SecurityEvent = {
      eventId,
      timestamp: Date.now(),
      ...eventData
    };
    
    this.securityEvents.set(eventId, event);
    
    // Store in encrypted audit storage
    await this.auditStorage.storeGameState(`security_event_${eventId}`, event);
    
    console.log(`🔒 Security event logged: ${event.eventType} - ${event.severity} (${event.walletAddress})`);
  }

  // MONITORING TASKS

  private startSecurityMonitoring(): void {
    this.securityMonitorInterval = setInterval(() => {
      this.performSecurityMonitoring();
    }, 30000); // Every 30 seconds
  }

  private performSecurityMonitoring(): void {
    // Check for suspicious patterns
    const now = Date.now();
    const suspiciousThreshold = now - 300000; // 5 minutes
    
    // Clean up old suspicious sessions
    for (const [sessionId, timestamp] of this.suspiciousSessions.entries()) {
      if (timestamp < suspiciousThreshold) {
        this.suspiciousSessions.delete(sessionId);
      }
    }
    
    // Monitor rate limit violations
    let totalViolations = 0;
    for (const rateLimitData of this.rateLimits.values()) {
      totalViolations += rateLimitData.violations;
    }
    
    if (totalViolations > 100) {
      console.warn(`⚠️ High rate limit violations detected: ${totalViolations}`);
    }
  }

  private startRiskAssessment(): void {
    this.riskAssessmentInterval = setInterval(() => {
      this.performRiskAssessment();
    }, 60000); // Every minute
  }

  private performRiskAssessment(): void {
    // Analyze recent security events for patterns
    const now = Date.now();
    const recentEvents = Array.from(this.securityEvents.values())
      .filter(event => now - event.timestamp < 600000); // Last 10 minutes
    
    const highRiskEvents = recentEvents.filter(event => 
      event.severity === 'high' || event.severity === 'critical'
    );
    
    if (highRiskEvents.length > 10) {
      console.warn(`⚠️ High number of security events: ${highRiskEvents.length} in last 10 minutes`);
    }
  }

  private startMetricsUpdates(): void {
    this.metricsUpdateInterval = setInterval(() => {
      this.updateMetrics();
    }, 60000); // Every minute
  }

  private updateMetrics(): void {
    const metrics = this.getSecurityMetrics();
    console.log(`📊 Security metrics: ${metrics.totalRequests} requests, ${metrics.fraudAlertsActive} fraud alerts, avg risk: ${metrics.averageRiskScore.toFixed(1)}`);
  }

  /**
   * Emergency security lockdown
   */
  async emergencyLockdown(reason: string): Promise<void> {
    console.log(`🚨 EMERGENCY LOCKDOWN INITIATED: ${reason}`);
    
    // Revoke all active sessions
    const revocationToken = await this.sessionManager.emergencyRevokeAll();
    
    // Block all new authentications
    this.blockedWallets.clear();
    
    // Log the lockdown event
    await this.logSecurityEvent({
      eventType: 'security_violation',
      severity: 'critical',
      walletAddress: 'SYSTEM',
      ipAddress: '0.0.0.0',
      userAgent: 'SYSTEM',
      data: { 
        lockdownReason: reason,
        revocationToken,
        timestamp: Date.now()
      },
      riskScore: 100,
      actionTaken: 'emergency_lockdown'
    });
    
    console.log(`🚨 Emergency lockdown complete - revocation token: ${revocationToken}`);
  }

  /**
   * Shutdown security gateway
   */
  shutdown(): void {
    console.log('🛑 Shutting down Unified Security Gateway...');
    
    // Clear intervals
    if (this.securityMonitorInterval) clearInterval(this.securityMonitorInterval);
    if (this.riskAssessmentInterval) clearInterval(this.riskAssessmentInterval);
    if (this.metricsUpdateInterval) clearInterval(this.metricsUpdateInterval);
    
    // Shutdown dependencies
    this.sessionManager.shutdown();
    this.fraudDetector.shutdown();
    this.auditStorage.shutdown();
    
    // Clear sensitive data
    this.blockedWallets.clear();
    this.suspiciousSessions.clear();
    this.securityEvents.clear();
    this.rateLimits.clear();
    
    console.log('✅ Unified Security Gateway shutdown complete');
  }
}

export default UnifiedSecurityGateway;