// Browser-compatible version of SecureSessionManager
// This is a simplified version for UI/UX testing in the browser

interface SecureSession {
  sessionId: string;
  walletAddress: string;
  permissions: string[];
  expiresAt: number;
  ipAddress: string;
  userAgent: string;
  createdAt: number;
  lastAccessedAt: number;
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

export class SecureSessionManager {
  private static instance: SecureSessionManager;
  private activeSessions: Map<string, SecureSession> = new Map();
  private sessionTokens: Map<string, string> = new Map();
  
  private readonly MAX_SESSIONS_PER_WALLET = 5;
  private readonly MAX_SESSION_DURATION = 24 * 60 * 60 * 1000; // 24 hours
  private readonly SESSION_INACTIVITY_TIMEOUT = 2 * 60 * 60 * 1000; // 2 hours

  private constructor() {
    console.log('🔐 Browser-compatible Secure Session Manager initialized');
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
   * Create a new secure session with basic token management
   */
  async createSecureSession(request: CreateSessionRequest): Promise<string> {
    console.log(`🔑 Creating secure session for ${request.walletAddress}`);

    try {
      // Generate session ID
      const sessionId = this.generateSessionId();
      
      // Create session object
      const session: SecureSession = {
        sessionId,
        walletAddress: request.walletAddress,
        permissions: request.permissions,
        expiresAt: Math.min(request.expiresAt, Date.now() + this.MAX_SESSION_DURATION),
        ipAddress: request.ipAddress,
        userAgent: request.userAgent,
        createdAt: Date.now(),
        lastAccessedAt: Date.now(),
        status: 'active'
      };

      // Store session
      this.activeSessions.set(sessionId, session);
      
      // Generate token
      const token = this.generateToken(sessionId);
      this.sessionTokens.set(sessionId, token);

      console.log(`✅ Session created successfully: ${sessionId}`);
      return token;
    } catch (error) {
      console.error('❌ Session creation failed:', error);
      throw new Error('Failed to create secure session');
    }
  }

  /**
   * Validate a session token
   */
  async validateSession(sessionId: string, walletAddress: string): Promise<boolean> {
    try {
      const session = this.activeSessions.get(sessionId);
      
      if (!session) {
        return false;
      }

      if (session.walletAddress !== walletAddress) {
        return false;
      }

      if (session.status !== 'active') {
        return false;
      }

      if (Date.now() > session.expiresAt) {
        session.status = 'expired';
        return false;
      }

      // Update last accessed time
      session.lastAccessedAt = Date.now();
      
      return true;
    } catch (error) {
      console.error('Session validation failed:', error);
      return false;
    }
  }

  /**
   * Get session token for a user
   */
  async getSessionToken(userId: string): Promise<string | null> {
    try {
      // Find session for this user
      for (const [sessionId, session] of this.activeSessions.entries()) {
        if (session.walletAddress === userId && session.status === 'active') {
          return this.sessionTokens.get(sessionId) || null;
        }
      }
      return null;
    } catch (error) {
      console.error('Failed to get session token:', error);
      return null;
    }
  }

  /**
   * Revoke a session
   */
  async revokeSession(sessionId: string): Promise<void> {
    try {
      const session = this.activeSessions.get(sessionId);
      if (session) {
        session.status = 'revoked';
        this.sessionTokens.delete(sessionId);
        console.log(`🔒 Session revoked: ${sessionId}`);
      }
    } catch (error) {
      console.error('Failed to revoke session:', error);
    }
  }

  /**
   * Get all active sessions for a wallet
   */
  getSessionsForWallet(walletAddress: string): SecureSession[] {
    const sessions: SecureSession[] = [];
    for (const session of this.activeSessions.values()) {
      if (session.walletAddress === walletAddress && session.status === 'active') {
        sessions.push(session);
      }
    }
    return sessions;
  }

  /**
   * Get session statistics
   */
  getSessionStats(): { activeSessions: number; totalSessions: number } {
    const activeSessions = Array.from(this.activeSessions.values())
      .filter(s => s.status === 'active').length;
    
    return {
      activeSessions,
      totalSessions: this.activeSessions.size
    };
  }

  /**
   * Private helper methods
   */
  private generateSessionId(): string {
    return 'session_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 9);
  }

  private generateToken(sessionId: string): string {
    return 'token_' + sessionId + '_' + Date.now().toString(36);
  }

  /**
   * Cleanup expired sessions
   */
  private performCleanup(): void {
    const now = Date.now();
    for (const [sessionId, session] of this.activeSessions.entries()) {
      if (now > session.expiresAt || session.status !== 'active') {
        this.activeSessions.delete(sessionId);
        this.sessionTokens.delete(sessionId);
      }
    }
  }
}

export default SecureSessionManager;