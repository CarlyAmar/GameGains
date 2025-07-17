import { PublicKey } from '@solana/web3.js';
import * as crypto from 'crypto';

export interface TradingSession {
  sessionId: string;
  walletAddress: string;
  apiKeysHash: string;
  isAuthenticated: boolean;
  createdAt: number;
  expiresAt: number;
  permissions: TradingPermission[];
  riskProfile: RiskProfile;
  lastActivity: number;
}

export interface TradingPermission {
  action: 'read' | 'trade' | 'withdraw' | 'admin';
  coins: string[];
  maxOrderSize: number;
  maxLeverage: number;
}

export interface RiskProfile {
  maxDailyLoss: number;
  maxPositionSize: number;
  allowedLeverage: number;
  requireStopLoss: boolean;
  allowedMarkets: string[];
  restrictedHours: { start: number; end: number }[];
}

export interface AuthenticationChallenge {
  challenge: string;
  timestamp: number;
  nonce: string;
  expiresAt: number;
}

export interface APICredentials {
  apiKey: string;
  secretKey: string;
  exchange: 'hyperliquid' | 'binance' | 'coinbase';
  label: string;
  permissions: string[];
  createdAt: number;
}

export interface SessionValidationResult {
  isValid: boolean;
  remainingTime: number;
  requiresRefresh: boolean;
  violations: string[];
}

export class SecureTradingAuth {
  private sessions = new Map<string, TradingSession>();
  private challenges = new Map<string, AuthenticationChallenge>();
  private encryptionKey: string;
  private sessionTimeout = 3600000; // 1 hour
  private challengeTimeout = 300000; // 5 minutes
  private maxFailedAttempts = 5;
  private failedAttempts = new Map<string, number>();
  private rateLimiter = new Map<string, number[]>();

  constructor(encryptionKey?: string) {
    this.encryptionKey = encryptionKey || this.generateEncryptionKey();
    this.startSessionCleanup();
  }

  private generateEncryptionKey(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private encryptData(data: string): string {
    const cipher = crypto.createCipher('aes256', this.encryptionKey);
    let encrypted = cipher.update(data, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return encrypted;
  }

  private decryptData(encryptedData: string): string {
    const decipher = crypto.createDecipher('aes256', this.encryptionKey);
    let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  private hashApiCredentials(apiKey: string, secretKey: string): string {
    return crypto.createHash('sha256')
      .update(`${apiKey}:${secretKey}`)
      .digest('hex');
  }

  private checkRateLimit(identifier: string, maxRequests = 10, windowMs = 60000): boolean {
    const now = Date.now();
    const requests = this.rateLimiter.get(identifier) || [];
    
    // Remove old requests outside the window
    const validRequests = requests.filter(time => now - time < windowMs);
    
    if (validRequests.length >= maxRequests) {
      return false;
    }
    
    validRequests.push(now);
    this.rateLimiter.set(identifier, validRequests);
    return true;
  }

  private isBlocked(walletAddress: string): boolean {
    const attempts = this.failedAttempts.get(walletAddress) || 0;
    return attempts >= this.maxFailedAttempts;
  }

  private recordFailedAttempt(walletAddress: string): void {
    const current = this.failedAttempts.get(walletAddress) || 0;
    this.failedAttempts.set(walletAddress, current + 1);
    
    // Auto-unblock after 1 hour
    setTimeout(() => {
      this.failedAttempts.delete(walletAddress);
    }, 3600000);
  }

  private clearFailedAttempts(walletAddress: string): void {
    this.failedAttempts.delete(walletAddress);
  }

  // Generate authentication challenge
  generateChallenge(walletAddress: string): AuthenticationChallenge {
    if (!this.checkRateLimit(walletAddress, 5, 60000)) {
      throw new Error('Rate limit exceeded for challenge generation');
    }

    if (this.isBlocked(walletAddress)) {
      throw new Error('Wallet address is temporarily blocked due to failed attempts');
    }

    const challenge: AuthenticationChallenge = {
      challenge: crypto.randomUUID(),
      timestamp: Date.now(),
      nonce: crypto.randomBytes(16).toString('hex'),
      expiresAt: Date.now() + this.challengeTimeout
    };

    this.challenges.set(walletAddress, challenge);
    
    console.log(`Authentication challenge generated for ${walletAddress}`);
    return challenge;
  }

  // Verify wallet signature and create session
  async authenticateWallet(
    walletAddress: string,
    signature: Uint8Array,
    publicKey: PublicKey,
    apiCredentials?: APICredentials
  ): Promise<TradingSession> {
    if (!this.checkRateLimit(walletAddress, 3, 60000)) {
      throw new Error('Rate limit exceeded for authentication');
    }

    if (this.isBlocked(walletAddress)) {
      throw new Error('Wallet address is temporarily blocked');
    }

    const challenge = this.challenges.get(walletAddress);
    if (!challenge) {
      this.recordFailedAttempt(walletAddress);
      throw new Error('No active challenge found');
    }

    if (Date.now() > challenge.expiresAt) {
      this.challenges.delete(walletAddress);
      this.recordFailedAttempt(walletAddress);
      throw new Error('Challenge expired');
    }

    try {
      // Verify signature
      const message = `Authenticate trading session: ${challenge.challenge}`;
      const messageBytes = new TextEncoder().encode(message);
      
      // In production, use actual signature verification
      const isValidSignature = this.verifySignature(messageBytes, signature, publicKey);
      
      if (!isValidSignature) {
        this.recordFailedAttempt(walletAddress);
        throw new Error('Invalid signature');
      }

      // Clear failed attempts on successful auth
      this.clearFailedAttempts(walletAddress);
      this.challenges.delete(walletAddress);

      // Create trading session
      const session = this.createTradingSession(walletAddress, apiCredentials);
      
      console.log(`Trading session created for ${walletAddress}: ${session.sessionId}`);
      return session;
    } catch (error) {
      this.recordFailedAttempt(walletAddress);
      throw error;
    }
  }

  private verifySignature(message: Uint8Array, signature: Uint8Array, publicKey: PublicKey): boolean {
    // Simplified signature verification - in production use proper crypto library
    try {
      // This would use actual signature verification library like tweetnacl
      console.log('Verifying signature for trading authentication');
      return signature.length > 0 && message.length > 0; // Simplified check
    } catch (error) {
      console.error('Signature verification failed:', error);
      return false;
    }
  }

  private createTradingSession(walletAddress: string, apiCredentials?: APICredentials): TradingSession {
    const sessionId = crypto.randomUUID();
    const now = Date.now();
    
    // Default risk profile - conservative by default
    const defaultRiskProfile: RiskProfile = {
      maxDailyLoss: 0.05, // 5%
      maxPositionSize: 0.1, // 10% of account
      allowedLeverage: 5, // 5x max
      requireStopLoss: true,
      allowedMarkets: ['BTC', 'ETH', 'SOL'],
      restrictedHours: [
        { start: 22, end: 6 } // No trading 10 PM - 6 AM
      ]
    };

    // Default permissions - read-only until API keys verified
    const defaultPermissions: TradingPermission[] = [
      {
        action: 'read',
        coins: ['BTC', 'ETH', 'SOL', 'AVAX', 'MATIC'],
        maxOrderSize: 0,
        maxLeverage: 1
      }
    ];

    let apiKeysHash = '';
    let permissions = defaultPermissions;

    if (apiCredentials) {
      apiKeysHash = this.hashApiCredentials(apiCredentials.apiKey, apiCredentials.secretKey);
      
      // Grant trading permissions if API keys provided
      permissions = [
        {
          action: 'read',
          coins: ['BTC', 'ETH', 'SOL', 'AVAX', 'MATIC'],
          maxOrderSize: 1000000,
          maxLeverage: 20
        },
        {
          action: 'trade',
          coins: ['BTC', 'ETH', 'SOL', 'AVAX', 'MATIC'],
          maxOrderSize: 100000, // $100k max per order
          maxLeverage: 10
        }
      ];
    }

    const session: TradingSession = {
      sessionId,
      walletAddress,
      apiKeysHash,
      isAuthenticated: true,
      createdAt: now,
      expiresAt: now + this.sessionTimeout,
      permissions,
      riskProfile: defaultRiskProfile,
      lastActivity: now
    };

    this.sessions.set(sessionId, session);
    return session;
  }

  // Validate existing session
  validateSession(sessionId: string): SessionValidationResult {
    const session = this.sessions.get(sessionId);
    
    if (!session) {
      return {
        isValid: false,
        remainingTime: 0,
        requiresRefresh: false,
        violations: ['Session not found']
      };
    }

    const now = Date.now();
    const violations: string[] = [];

    // Check expiration
    if (now > session.expiresAt) {
      this.sessions.delete(sessionId);
      return {
        isValid: false,
        remainingTime: 0,
        requiresRefresh: true,
        violations: ['Session expired']
      };
    }

    // Check inactivity
    const inactivityLimit = 1800000; // 30 minutes
    if (now - session.lastActivity > inactivityLimit) {
      violations.push('Session inactive too long');
    }

    // Check restricted hours
    const currentHour = new Date().getHours();
    const isRestrictedHour = session.riskProfile.restrictedHours.some(
      restriction => currentHour >= restriction.start || currentHour < restriction.end
    );

    if (isRestrictedHour) {
      violations.push('Trading restricted during current hours');
    }

    const remainingTime = session.expiresAt - now;
    const requiresRefresh = remainingTime < 600000; // Refresh if less than 10 minutes

    // Update last activity
    session.lastActivity = now;

    return {
      isValid: violations.length === 0,
      remainingTime,
      requiresRefresh,
      violations
    };
  }

  // Refresh session
  refreshSession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return false;
    }

    const validation = this.validateSession(sessionId);
    if (!validation.isValid && !validation.requiresRefresh) {
      return false;
    }

    // Extend session
    session.expiresAt = Date.now() + this.sessionTimeout;
    session.lastActivity = Date.now();
    
    console.log(`Session refreshed: ${sessionId}`);
    return true;
  }

  // Update risk profile
  updateRiskProfile(sessionId: string, riskProfile: Partial<RiskProfile>): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return false;
    }

    // Validate risk profile updates
    if (riskProfile.maxDailyLoss && riskProfile.maxDailyLoss > 0.2) {
      throw new Error('Maximum daily loss cannot exceed 20%');
    }

    if (riskProfile.allowedLeverage && riskProfile.allowedLeverage > 20) {
      throw new Error('Maximum leverage cannot exceed 20x');
    }

    session.riskProfile = { ...session.riskProfile, ...riskProfile };
    console.log(`Risk profile updated for session: ${sessionId}`);
    return true;
  }

  // Store encrypted API credentials
  storeAPICredentials(sessionId: string, credentials: APICredentials): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return false;
    }

    // Encrypt and store API credentials
    const encryptedApiKey = this.encryptData(credentials.apiKey);
    const encryptedSecretKey = this.encryptData(credentials.secretKey);
    
    // Update session with API key hash
    session.apiKeysHash = this.hashApiCredentials(credentials.apiKey, credentials.secretKey);
    
    // In production, store encrypted credentials in secure database
    console.log(`API credentials stored for session: ${sessionId}`);
    
    // Update permissions to allow trading
    session.permissions = [
      ...session.permissions,
      {
        action: 'trade',
        coins: ['BTC', 'ETH', 'SOL', 'AVAX', 'MATIC'],
        maxOrderSize: 100000,
        maxLeverage: session.riskProfile.allowedLeverage
      }
    ];

    return true;
  }

  // Retrieve and decrypt API credentials
  getAPICredentials(sessionId: string): APICredentials | null {
    const session = this.sessions.get(sessionId);
    if (!session || !session.apiKeysHash) {
      return null;
    }

    // In production, retrieve from secure database and decrypt
    // For demo, return placeholder
    return {
      apiKey: 'encrypted_api_key',
      secretKey: 'encrypted_secret_key',
      exchange: 'hyperliquid',
      label: 'Main Trading Account',
      permissions: ['read', 'trade'],
      createdAt: session.createdAt
    };
  }

  // Get session info
  getSession(sessionId: string): TradingSession | null {
    return this.sessions.get(sessionId) || null;
  }

  // Terminate session
  terminateSession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return false;
    }

    this.sessions.delete(sessionId);
    console.log(`Session terminated: ${sessionId}`);
    return true;
  }

  // Check if wallet has permission for action
  hasPermission(sessionId: string, action: string, coin: string, orderSize?: number): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return false;
    }

    const validation = this.validateSession(sessionId);
    if (!validation.isValid) {
      return false;
    }

    // Check permissions
    const hasPermission = session.permissions.some(perm => {
      if (perm.action !== action && action !== 'read') {
        return false;
      }
      
      if (!perm.coins.includes(coin)) {
        return false;
      }
      
      if (orderSize && orderSize > perm.maxOrderSize) {
        return false;
      }
      
      return true;
    });

    return hasPermission;
  }

  // Get all active sessions (admin function)
  getActiveSessions(): TradingSession[] {
    return Array.from(this.sessions.values())
      .filter(session => Date.now() < session.expiresAt);
  }

  // Emergency: Terminate all sessions
  terminateAllSessions(): number {
    const count = this.sessions.size;
    this.sessions.clear();
    console.log(`Emergency: Terminated ${count} trading sessions`);
    return count;
  }

  // Session cleanup
  private startSessionCleanup(): void {
    setInterval(() => {
      const now = Date.now();
      let cleaned = 0;

      // Clean expired sessions
      for (const [sessionId, session] of this.sessions.entries()) {
        if (now > session.expiresAt) {
          this.sessions.delete(sessionId);
          cleaned++;
        }
      }

      // Clean expired challenges
      for (const [walletAddress, challenge] of this.challenges.entries()) {
        if (now > challenge.expiresAt) {
          this.challenges.delete(walletAddress);
        }
      }

      // Clean old rate limit data
      for (const [identifier, requests] of this.rateLimiter.entries()) {
        const validRequests = requests.filter(time => now - time < 60000);
        if (validRequests.length === 0) {
          this.rateLimiter.delete(identifier);
        } else {
          this.rateLimiter.set(identifier, validRequests);
        }
      }

      if (cleaned > 0) {
        console.log(`Cleaned ${cleaned} expired trading sessions`);
      }
    }, 300000); // Clean every 5 minutes
  }

  // Security metrics
  getSecurityMetrics(): {
    activeSessions: number;
    failedAttempts: number;
    blockedWallets: number;
    totalChallenges: number;
  } {
    const now = Date.now();
    const activeSessions = Array.from(this.sessions.values())
      .filter(session => now < session.expiresAt).length;
    
    const blockedWallets = Array.from(this.failedAttempts.values())
      .filter(attempts => attempts >= this.maxFailedAttempts).length;

    return {
      activeSessions,
      failedAttempts: this.failedAttempts.size,
      blockedWallets,
      totalChallenges: this.challenges.size
    };
  }
}

export default SecureTradingAuth;