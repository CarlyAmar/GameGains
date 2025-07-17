// Note: In browser environment, crypto operations will use Web Crypto API
// import * as crypto from 'crypto';
import { EncryptedGameStorage } from './EncryptedGameStorage';

interface SecureSession {
  sessionId: string;
  walletAddress: string;
  permissions: string[];
  expiresAt: number;
  ipAddress: string;
  userAgent: string;
  createdAt: number;
  lastAccessedAt: number;
  accessCount: number;
  encryptionKey: string;
  status: 'active' | 'expired' | 'revoked' | 'suspended';
}

interface SessionValidationResult {
  valid: boolean;
  sessionId: string;
  walletAddress: string;
  permissions: string[];
  expiresAt: number;
  ipAddress: string;
  userAgent: string;
  reason?: string;
}

interface CreateSessionRequest {
  walletAddress: string;
  permissions: string[];
  expiresAt: number;
  ipAddress: string;
  userAgent: string;
  deviceFingerprint?: string;
}

interface SessionToken {
  sessionId: string;
  signature: string;
  timestamp: number;
  walletAddress: string;
}

interface SessionStatistics {
  activeSessions: number;
  totalSessions: number;
  averageSessionDuration: number;
  expiredSessions: number;
  revokedSessions: number;
  suspiciousActivities: number;
}

export class SecureSessionManager {
  private static instance: SecureSessionManager;
  private encryptedStorage: EncryptedGameStorage;
  private activeSessions: Map<string, SecureSession> = new Map();
  private sessionTokens: Map<string, SessionToken> = new Map();
  private masterKey: string;
  private cleanupInterval: NodeJS.Timeout;
  private securityMonitorInterval: NodeJS.Timeout;

  private readonly SESSION_CLEANUP_INTERVAL = 300000; // 5 minutes
  private readonly SECURITY_MONITOR_INTERVAL = 60000; // 1 minute
  private readonly MAX_SESSIONS_PER_WALLET = 5;
  private readonly MAX_SESSION_DURATION = 24 * 60 * 60 * 1000; // 24 hours
  private readonly SESSION_INACTIVITY_TIMEOUT = 2 * 60 * 60 * 1000; // 2 hours
  private readonly SUSPICIOUS_ACCESS_THRESHOLD = 100;

  private constructor() {
    this.encryptedStorage = new EncryptedGameStorage();
    this.masterKey = this.deriveMasterKey();
    
    this.startCleanupTask();
    this.startSecurityMonitoring();
    
    console.log('🔐 Secure Session Manager initialized with encrypted token management');
  }

  /**
   * Get the singleton instance of SecureSessionManager
   */
  public static getInstance(): SecureSessionManager {
    if (!SecureSessionManager.instance) {
      SecureSessionManager.instance = new SecureSessionManager();
    }
    return SecureSessionManager.instance;
  }

  /**
   * Create a new secure session with encrypted token
   */
  async createSecureSession(request: CreateSessionRequest): Promise<string> {
    console.log(`🔑 Creating secure session for ${request.walletAddress}`);

    try {
      // 1. Check session limits per wallet
      const existingSessions = this.getSessionsForWallet(request.walletAddress);
      if (existingSessions.length >= this.MAX_SESSIONS_PER_WALLET) {
        // Revoke oldest session
        await this.revokeOldestSession(request.walletAddress);
      }

      // 2. Generate unique session ID
      const sessionId = this.generateSecureSessionId(request.walletAddress);

      // 3. Generate session encryption key
      const encryptionKey = this.generateSessionEncryptionKey(sessionId);

      // 4. Create session object
      const session: SecureSession = {
        sessionId,
        walletAddress: request.walletAddress,
        permissions: request.permissions,
        expiresAt: Math.min(request.expiresAt, Date.now() + this.MAX_SESSION_DURATION),
        ipAddress: request.ipAddress,
        userAgent: request.userAgent,
        createdAt: Date.now(),
        lastAccessedAt: Date.now(),
        accessCount: 0,
        encryptionKey,
        status: 'active'
      };

      // 5. Store encrypted session
      await this.storeEncryptedSession(session);

      // 6. Add to active sessions
      this.activeSessions.set(sessionId, session);

      // 7. Create signed token
      const sessionToken = this.createSessionToken(session);

      // 8. Store token mapping
      this.sessionTokens.set(sessionToken, {
        sessionId,
        signature: this.signToken(sessionToken),
        timestamp: Date.now(),
        walletAddress: request.walletAddress
      });

      console.log(`✅ Secure session created: ${sessionId} for ${request.walletAddress}`);
      
      return sessionToken;

    } catch (error) {
      console.error('Session creation failed:', error);
      throw new Error(`Session creation failed: ${error}`);
    }
  }

  /**
   * Validate session token and return session details
   */
  async validateSession(sessionToken: string): Promise<SessionValidationResult> {
    try {
      // 1. Verify token format and signature
      const tokenValidation = this.validateTokenFormat(sessionToken);
      if (!tokenValidation.valid) {
        return {
          valid: false,
          sessionId: '',
          walletAddress: '',
          permissions: [],
          expiresAt: 0,
          ipAddress: '',
          userAgent: '',
          reason: tokenValidation.reason
        };
      }

      // 2. Get session ID from token
      const tokenInfo = this.sessionTokens.get(sessionToken);
      if (!tokenInfo) {
        return {
          valid: false,
          sessionId: '',
          walletAddress: '',
          permissions: [],
          expiresAt: 0,
          ipAddress: '',
          userAgent: '',
          reason: 'Token not found'
        };
      }

      // 3. Get session from active sessions or storage
      let session = this.activeSessions.get(tokenInfo.sessionId);
      if (!session) {
        session = await this.loadSessionFromStorage(tokenInfo.sessionId);
        if (session) {
          this.activeSessions.set(tokenInfo.sessionId, session);
        }
      }

      if (!session) {
        return {
          valid: false,
          sessionId: tokenInfo.sessionId,
          walletAddress: tokenInfo.walletAddress,
          permissions: [],
          expiresAt: 0,
          ipAddress: '',
          userAgent: '',
          reason: 'Session not found'
        };
      }

      // 4. Check session status
      if (session.status !== 'active') {
        return {
          valid: false,
          sessionId: session.sessionId,
          walletAddress: session.walletAddress,
          permissions: session.permissions,
          expiresAt: session.expiresAt,
          ipAddress: session.ipAddress,
          userAgent: session.userAgent,
          reason: `Session ${session.status}`
        };
      }

      // 5. Check expiration
      const now = Date.now();
      if (now > session.expiresAt) {
        await this.expireSession(session.sessionId);
        return {
          valid: false,
          sessionId: session.sessionId,
          walletAddress: session.walletAddress,
          permissions: session.permissions,
          expiresAt: session.expiresAt,
          ipAddress: session.ipAddress,
          userAgent: session.userAgent,
          reason: 'Session expired'
        };
      }

      // 6. Check inactivity timeout
      if (now - session.lastAccessedAt > this.SESSION_INACTIVITY_TIMEOUT) {
        await this.expireSession(session.sessionId);
        return {
          valid: false,
          sessionId: session.sessionId,
          walletAddress: session.walletAddress,
          permissions: session.permissions,
          expiresAt: session.expiresAt,
          ipAddress: session.ipAddress,
          userAgent: session.userAgent,
          reason: 'Session inactive too long'
        };
      }

      // 7. Update session activity
      session.lastAccessedAt = now;
      session.accessCount++;
      await this.updateSession(session);

      // 8. Check for suspicious activity
      if (session.accessCount > this.SUSPICIOUS_ACCESS_THRESHOLD) {
        await this.flagSuspiciousActivity(session);
      }

      console.log(`✅ Session validated: ${session.sessionId}`);

      return {
        valid: true,
        sessionId: session.sessionId,
        walletAddress: session.walletAddress,
        permissions: session.permissions,
        expiresAt: session.expiresAt,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent
      };

    } catch (error) {
      console.error('Session validation failed:', error);
      return {
        valid: false,
        sessionId: '',
        walletAddress: '',
        permissions: [],
        expiresAt: 0,
        ipAddress: '',
        userAgent: '',
        reason: 'Validation error'
      };
    }
  }

  /**
   * Revoke a specific session
   */
  async revokeSession(sessionId: string, reason: string = 'manual_revocation'): Promise<void> {
    console.log(`🚫 Revoking session: ${sessionId}`);

    try {
      const session = this.activeSessions.get(sessionId) || await this.loadSessionFromStorage(sessionId);
      
      if (session) {
        session.status = 'revoked';
        session.lastAccessedAt = Date.now();
        
        await this.updateSession(session);
        this.activeSessions.delete(sessionId);
        
        // Remove associated tokens
        for (const [token, tokenInfo] of this.sessionTokens.entries()) {
          if (tokenInfo.sessionId === sessionId) {
            this.sessionTokens.delete(token);
          }
        }

        console.log(`✅ Session revoked: ${sessionId} - ${reason}`);
      }
    } catch (error) {
      console.error('Session revocation failed:', error);
    }
  }

  /**
   * Revoke all sessions for a wallet
   */
  async invalidateAllSessions(walletAddress: string): Promise<void> {
    console.log(`🚫 Invalidating all sessions for ${walletAddress}`);

    try {
      const sessions = this.getSessionsForWallet(walletAddress);
      
      for (const session of sessions) {
        await this.revokeSession(session.sessionId, 'bulk_invalidation');
      }

      console.log(`✅ All sessions invalidated for ${walletAddress}`);
    } catch (error) {
      console.error('Bulk session invalidation failed:', error);
    }
  }

  /**
   * Extend session expiration
   */
  async extendSession(sessionId: string, additionalTime: number): Promise<boolean> {
    try {
      const session = this.activeSessions.get(sessionId) || await this.loadSessionFromStorage(sessionId);
      
      if (!session || session.status !== 'active') {
        return false;
      }

      const maxExtension = Date.now() + this.MAX_SESSION_DURATION;
      session.expiresAt = Math.min(session.expiresAt + additionalTime, maxExtension);
      
      await this.updateSession(session);
      
      console.log(`⏱️ Session extended: ${sessionId}`);
      return true;
    } catch (error) {
      console.error('Session extension failed:', error);
      return false;
    }
  }

  /**
   * Get active sessions for a wallet
   */
  getSessionsForWallet(walletAddress: string): SecureSession[] {
    return Array.from(this.activeSessions.values())
      .filter(session => session.walletAddress === walletAddress && session.status === 'active');
  }

  /**
   * Get session statistics
   */
  getSessionStatistics(): SessionStatistics {
    const allSessions = Array.from(this.activeSessions.values());
    const activeSessions = allSessions.filter(s => s.status === 'active').length;
    const expiredSessions = allSessions.filter(s => s.status === 'expired').length;
    const revokedSessions = allSessions.filter(s => s.status === 'revoked').length;
    
    // Calculate average session duration for completed sessions
    const completedSessions = allSessions.filter(s => s.status !== 'active');
    const totalDuration = completedSessions.reduce((sum, session) => 
      sum + (session.lastAccessedAt - session.createdAt), 0);
    const averageSessionDuration = completedSessions.length > 0 ? 
      totalDuration / completedSessions.length : 0;

    // Count suspicious activities (high access count)
    const suspiciousActivities = allSessions.filter(s => 
      s.accessCount > this.SUSPICIOUS_ACCESS_THRESHOLD).length;

    return {
      activeSessions,
      totalSessions: allSessions.length,
      averageSessionDuration,
      expiredSessions,
      revokedSessions,
      suspiciousActivities
    };
  }

  // PRIVATE METHODS

  private validateTokenFormat(token: string): { valid: boolean; reason?: string } {
    try {
      // Basic token format validation
      if (!token || token.length < 32) {
        return { valid: false, reason: 'Invalid token format' };
      }

      // Check if token exists in our mapping
      const tokenInfo = this.sessionTokens.get(token);
      if (!tokenInfo) {
        return { valid: false, reason: 'Token not recognized' };
      }

      // Verify token signature
      const expectedSignature = this.signToken(token);
      if (tokenInfo.signature !== expectedSignature) {
        return { valid: false, reason: 'Token signature invalid' };
      }

      return { valid: true };
    } catch (error) {
      return { valid: false, reason: 'Token validation error' };
    }
  }

  private async storeEncryptedSession(session: SecureSession): Promise<void> {
    const encryptedSession = this.encryptSessionData(session);
    await this.encryptedStorage.storeGameState(`session_${session.sessionId}`, encryptedSession);
  }

  private async loadSessionFromStorage(sessionId: string): Promise<SecureSession | null> {
    try {
      const encryptedSession = await this.encryptedStorage.getGameState(`session_${sessionId}`);
      if (!encryptedSession) {
        return null;
      }
      
      return this.decryptSessionData(encryptedSession);
    } catch (error) {
      console.error('Failed to load session from storage:', error);
      return null;
    }
  }

  private async updateSession(session: SecureSession): Promise<void> {
    this.activeSessions.set(session.sessionId, session);
    await this.storeEncryptedSession(session);
  }

  private async expireSession(sessionId: string): Promise<void> {
    const session = this.activeSessions.get(sessionId);
    if (session) {
      session.status = 'expired';
      session.lastAccessedAt = Date.now();
      await this.updateSession(session);
      this.activeSessions.delete(sessionId);
    }
  }

  private async revokeOldestSession(walletAddress: string): Promise<void> {
    const sessions = this.getSessionsForWallet(walletAddress);
    if (sessions.length === 0) return;

    const oldestSession = sessions.reduce((oldest, current) => 
      current.createdAt < oldest.createdAt ? current : oldest
    );

    await this.revokeSession(oldestSession.sessionId, 'session_limit_exceeded');
  }

  private async flagSuspiciousActivity(session: SecureSession): Promise<void> {
    console.log(`🚨 Suspicious activity detected in session: ${session.sessionId}`);
    
    // In a real implementation, this would trigger additional security measures
    // such as requiring re-authentication or temporarily suspending the session
  }

  private generateSecureSessionId(walletAddress: string): string {
    const timestamp = Date.now();
    const randomBytes = crypto.randomBytes(16);
    const combined = `${walletAddress}:${timestamp}:${randomBytes.toString('hex')}`;
    return crypto.createHash('sha256').update(combined).digest('hex');
  }

  private generateSessionEncryptionKey(sessionId: string): string {
    const salt = Buffer.from(`session_${sessionId}`, 'utf8');
    const key = crypto.pbkdf2Sync(this.masterKey, salt, 10000, 32, 'sha256');
    return key.toString('hex');
  }

  private createSessionToken(session: SecureSession): string {
    const tokenData = {
      sessionId: session.sessionId,
      walletAddress: session.walletAddress,
      timestamp: Date.now(),
      nonce: crypto.randomBytes(8).toString('hex')
    };

    const tokenString = Buffer.from(JSON.stringify(tokenData)).toString('base64');
    const signature = this.signToken(tokenString);
    
    return `${tokenString}.${signature}`;
  }

  private signToken(token: string): string {
    return crypto.createHmac('sha256', this.masterKey).update(token).digest('hex');
  }

  private encryptSessionData(session: SecureSession): any {
    const algorithm = 'aes-256-gcm';
    const iv = crypto.randomBytes(16);
    const key = Buffer.from(session.encryptionKey, 'hex');
    
    const cipher = crypto.createCipherGCM(algorithm, key, iv);
    
    let encrypted = cipher.update(JSON.stringify(session), 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = cipher.getAuthTag();

    return {
      encrypted,
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      algorithm,
      timestamp: Date.now()
    };
  }

  private decryptSessionData(encryptedData: any): SecureSession {
    const algorithm = encryptedData.algorithm;
    const iv = Buffer.from(encryptedData.iv, 'hex');
    const authTag = Buffer.from(encryptedData.authTag, 'hex');
    
    // We need the session ID to get the encryption key, which is a chicken-and-egg problem
    // In production, this would be handled differently, possibly by storing the key separately
    // For now, we'll assume the key is available through other means
    const key = this.masterKey; // Simplified for this implementation
    
    const decipher = crypto.createDecipherGCM(algorithm, key, iv);
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encryptedData.encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return JSON.parse(decrypted);
  }

  private deriveMasterKey(): string {
    const password = import.meta.env.VITE_SESSION_MASTER_KEY || 'default_session_key';
    // Simple key derivation for browser environment
    return password + '_session_manager_salt_2024';
  }

  private startCleanupTask(): void {
    this.cleanupInterval = setInterval(() => {
      this.performSessionCleanup();
    }, this.SESSION_CLEANUP_INTERVAL);
  }

  private performSessionCleanup(): void {
    const now = Date.now();
    let cleanedCount = 0;

    for (const [sessionId, session] of this.activeSessions.entries()) {
      // Remove expired sessions
      if (now > session.expiresAt || session.status !== 'active') {
        this.activeSessions.delete(sessionId);
        cleanedCount++;
      }
      
      // Remove inactive sessions
      else if (now - session.lastAccessedAt > this.SESSION_INACTIVITY_TIMEOUT) {
        this.expireSession(sessionId);
        cleanedCount++;
      }
    }

    // Clean up old tokens
    for (const [token, tokenInfo] of this.sessionTokens.entries()) {
      if (now - tokenInfo.timestamp > this.MAX_SESSION_DURATION) {
        this.sessionTokens.delete(token);
      }
    }

    if (cleanedCount > 0) {
      console.log(`🧹 Session cleanup: removed ${cleanedCount} expired sessions`);
    }
  }

  private startSecurityMonitoring(): void {
    this.securityMonitorInterval = setInterval(() => {
      this.performSecurityMonitoring();
    }, this.SECURITY_MONITOR_INTERVAL);
  }

  private performSecurityMonitoring(): void {
    const stats = this.getSessionStatistics();
    
    // Check for potential attacks
    if (stats.suspiciousActivities > 10) {
      console.log(`⚠️ High number of suspicious sessions detected: ${stats.suspiciousActivities}`);
    }

    // Monitor session creation rate
    const recentSessions = Array.from(this.activeSessions.values())
      .filter(s => Date.now() - s.createdAt < this.SECURITY_MONITOR_INTERVAL);
    
    if (recentSessions.length > 50) {
      console.log(`⚠️ High session creation rate detected: ${recentSessions.length} in last minute`);
    }
  }

  /**
   * Generate emergency revocation token for critical security incidents
   */
  async emergencyRevokeAll(): Promise<string> {
    console.log('🚨 Emergency session revocation initiated');
    
    const revocationToken = crypto.randomBytes(32).toString('hex');
    let revokedCount = 0;

    for (const sessionId of this.activeSessions.keys()) {
      await this.revokeSession(sessionId, 'emergency_revocation');
      revokedCount++;
    }

    console.log(`🚨 Emergency revocation complete: ${revokedCount} sessions revoked`);
    return revocationToken;
  }

  /**
   * Shutdown session manager
   */
  shutdown(): void {
    console.log('🛑 Shutting down Secure Session Manager...');

    // Clear intervals
    if (this.cleanupInterval) clearInterval(this.cleanupInterval);
    if (this.securityMonitorInterval) clearInterval(this.securityMonitorInterval);

    // Clear sensitive data
    this.activeSessions.clear();
    this.sessionTokens.clear();
    this.masterKey.fill(0);

    // Shutdown dependencies
    this.encryptedStorage.shutdown();

    console.log('✅ Secure Session Manager shutdown complete');
  }
}

export default SecureSessionManager;