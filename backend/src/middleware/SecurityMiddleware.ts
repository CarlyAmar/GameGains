import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { body, validationResult } from 'express-validator';
import { PublicKey } from '@solana/web3.js';
import winston from 'winston';
import NodeCache from 'node-cache';
import { AuditLogger } from '../services/AuditLogger';

// Extend Express Request interface
declare global {
  namespace Express {
    interface Request {
      id?: string;
      user?: {
        id: string;
        wallet: string;
        securityLevel: 'none' | 'basic' | 'enhanced' | 'maximum';
        riskScore: number;
        permissions: string[];
      };
      sessionId?: string;
      securityContext?: {
        ipAddress: string;
        userAgent: string;
        timestamp: number;
        geoLocation?: string;
        deviceFingerprint?: string;
      };
    }
  }
}

interface SecurityConfig {
  auditLogger: AuditLogger;
  cache: NodeCache;
}

interface AuthTokenPayload {
  userId: string;
  wallet: string;
  securityLevel: string;
  iat: number;
  exp: number;
  sessionId: string;
}

interface SecurityViolation {
  type: 'rate_limit' | 'invalid_token' | 'suspicious_activity' | 'blacklisted_ip' | 'invalid_signature';
  severity: 'low' | 'medium' | 'high' | 'critical';
  details: any;
  timestamp: number;
}

export class SecurityMiddleware {
  private logger: winston.Logger;
  private auditLogger: AuditLogger;
  private cache: NodeCache;
  private blacklistedIPs: Set<string> = new Set();
  private suspiciousPatterns: RegExp[] = [
    /(\%27)|(\')|(\-\-)|(\%23)|(#)/i, // SQL injection patterns
    /<(\%20)*script/i, // XSS patterns
    /(\%3C)|(<)[\s]*script[\s]*(\%3E)|(>)/i, // More XSS
    /(\.\.\/)/i, // Path traversal
    /(union[\s]+(all[\s]+)?select)/i // SQL union attacks
  ];

  constructor(config: SecurityConfig) {
    this.auditLogger = config.auditLogger;
    this.cache = config.cache;
    
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.json(),
      defaultMeta: { service: 'security-middleware' }
    });

    // Load blacklisted IPs from environment or external source
    this.loadBlacklistedIPs();
  }

  /**
   * Main security middleware factory
   */
  public createMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      this.setupSecurityContext(req);
      this.logRequest(req);
      
      // Security checks
      if (this.isBlacklistedIP(req)) {
        return this.handleSecurityViolation(req, res, {
          type: 'blacklisted_ip',
          severity: 'high',
          details: { ip: req.ip },
          timestamp: Date.now()
        });
      }

      if (this.detectSuspiciousPatterns(req)) {
        return this.handleSecurityViolation(req, res, {
          type: 'suspicious_activity',
          severity: 'medium',
          details: { 
            url: req.url,
            method: req.method,
            body: this.sanitizeLogData(req.body)
          },
          timestamp: Date.now()
        });
      }

      next();
    };
  }

  /**
   * JWT Authentication middleware
   */
  public authenticateToken() {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authHeader = req.headers.authorization;
        const token = authHeader && authHeader.split(' ')[1];

        if (!token) {
          return this.sendUnauthorized(res, 'Access token required');
        }

        // Check if token is blacklisted
        const isBlacklisted = this.cache.get(`blacklist_token_${token}`);
        if (isBlacklisted) {
          return this.handleSecurityViolation(req, res, {
            type: 'invalid_token',
            severity: 'medium',
            details: { reason: 'blacklisted_token' },
            timestamp: Date.now()
          });
        }

        // Verify JWT
        const decoded = jwt.verify(token, process.env.JWT_SECRET!) as AuthTokenPayload;
        
        // Additional security checks
        if (!this.validateTokenSecurity(decoded, req)) {
          return this.handleSecurityViolation(req, res, {
            type: 'invalid_token',
            severity: 'high',
            details: { reason: 'security_validation_failed' },
            timestamp: Date.now()
          });
        }

        // Set user context
        req.user = {
          id: decoded.userId,
          wallet: decoded.wallet,
          securityLevel: decoded.securityLevel as any,
          riskScore: await this.calculateRiskScore(decoded, req),
          permissions: await this.getUserPermissions(decoded.userId)
        };

        req.sessionId = decoded.sessionId;

        // Log successful authentication
        await this.auditLogger.logSecurityEvent('authentication_success', {
          userId: decoded.userId,
          wallet: decoded.wallet,
          securityLevel: decoded.securityLevel,
          ip: req.ip,
          userAgent: req.get('User-Agent')
        });

        next();
      } catch (error) {
        this.logger.error('Authentication failed:', error);
        
        await this.auditLogger.logSecurityEvent('authentication_failed', {
          error: error instanceof Error ? error.message : 'Unknown error',
          ip: req.ip,
          userAgent: req.get('User-Agent')
        });

        return this.sendUnauthorized(res, 'Invalid or expired token');
      }
    };
  }

  /**
   * Wallet signature verification middleware
   */
  public verifyWalletSignature() {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { signature, message, publicKey } = req.body;

        if (!signature || !message || !publicKey) {
          return this.sendBadRequest(res, 'Signature verification requires signature, message, and publicKey');
        }

        // Verify Solana wallet signature
        const isValid = await this.verifySolanaSignature(signature, message, publicKey);
        
        if (!isValid) {
          return this.handleSecurityViolation(req, res, {
            type: 'invalid_signature',
            severity: 'high',
            details: { publicKey, message },
            timestamp: Date.now()
          });
        }

        // Log successful signature verification
        await this.auditLogger.logSecurityEvent('signature_verified', {
          publicKey,
          message,
          ip: req.ip
        });

        next();
      } catch (error) {
        this.logger.error('Signature verification failed:', error);
        return this.sendUnauthorized(res, 'Signature verification failed');
      }
    };
  }

  /**
   * Permission-based authorization middleware
   */
  public requirePermission(permission: string) {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.user) {
        return this.sendUnauthorized(res, 'Authentication required');
      }

      if (!req.user.permissions.includes(permission)) {
        this.auditLogger.logSecurityEvent('authorization_failed', {
          userId: req.user.id,
          requiredPermission: permission,
          userPermissions: req.user.permissions,
          ip: req.ip
        });

        return this.sendForbidden(res, `Permission required: ${permission}`);
      }

      next();
    };
  }

  /**
   * Security level requirement middleware
   */
  public requireSecurityLevel(minLevel: 'basic' | 'enhanced' | 'maximum') {
    const levels = { basic: 1, enhanced: 2, maximum: 3 };
    
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.user) {
        return this.sendUnauthorized(res, 'Authentication required');
      }

      const userLevel = levels[req.user.securityLevel as keyof typeof levels] || 0;
      const requiredLevel = levels[minLevel];

      if (userLevel < requiredLevel) {
        this.auditLogger.logSecurityEvent('security_level_insufficient', {
          userId: req.user.id,
          userLevel: req.user.securityLevel,
          requiredLevel: minLevel,
          ip: req.ip
        });

        return this.sendForbidden(res, `Security level ${minLevel} required`);
      }

      next();
    };
  }

  /**
   * Risk score validation middleware
   */
  public validateRiskScore(maxRiskScore: number = 75) {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.user) {
        return this.sendUnauthorized(res, 'Authentication required');
      }

      if (req.user.riskScore > maxRiskScore) {
        this.auditLogger.logSecurityEvent('high_risk_user_blocked', {
          userId: req.user.id,
          riskScore: req.user.riskScore,
          maxAllowed: maxRiskScore,
          ip: req.ip
        });

        return this.sendForbidden(res, 'Risk score too high for this operation');
      }

      next();
    };
  }

  /**
   * Input validation middleware
   */
  public validateInput(validations: any[]) {
    return [
      ...validations,
      (req: Request, res: Response, next: NextFunction) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
          this.auditLogger.logSecurityEvent('input_validation_failed', {
            errors: errors.array(),
            body: this.sanitizeLogData(req.body),
            ip: req.ip
          });

          return res.status(400).json({
            error: 'Validation failed',
            details: errors.array()
          });
        }
        next();
      }
    ];
  }

  /**
   * CSRF protection middleware
   */
  public csrfProtection() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
        const token = req.headers['x-csrf-token'] || req.body._csrf;
        const sessionToken = this.cache.get(`csrf_${req.sessionId}`);

        if (!token || token !== sessionToken) {
          return this.handleSecurityViolation(req, res, {
            type: 'suspicious_activity',
            severity: 'high',
            details: { reason: 'csrf_token_mismatch' },
            timestamp: Date.now()
          });
        }
      }
      next();
    };
  }

  // PRIVATE METHODS

  private setupSecurityContext(req: Request): void {
    req.securityContext = {
      ipAddress: req.ip,
      userAgent: req.get('User-Agent') || 'unknown',
      timestamp: Date.now(),
      geoLocation: this.getGeoLocation(req.ip),
      deviceFingerprint: this.generateDeviceFingerprint(req)
    };
  }

  private logRequest(req: Request): void {
    this.logger.info('Request received', {
      method: req.method,
      path: req.path,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      requestId: req.id
    });
  }

  private isBlacklistedIP(req: Request): boolean {
    return this.blacklistedIPs.has(req.ip);
  }

  private detectSuspiciousPatterns(req: Request): boolean {
    const checkString = `${req.url}${JSON.stringify(req.query)}${JSON.stringify(req.body)}`;
    return this.suspiciousPatterns.some(pattern => pattern.test(checkString));
  }

  private validateTokenSecurity(token: AuthTokenPayload, req: Request): boolean {
    // Check token age
    const now = Math.floor(Date.now() / 1000);
    const tokenAge = now - token.iat;
    const maxAge = 24 * 60 * 60; // 24 hours
    
    if (tokenAge > maxAge) {
      return false;
    }

    // Check if session exists
    const sessionExists = this.cache.get(`session_${token.sessionId}`);
    if (!sessionExists) {
      return false;
    }

    return true;
  }

  private async calculateRiskScore(token: AuthTokenPayload, req: Request): Promise<number> {
    let riskScore = 0;

    // IP-based risk
    const ipRisk = this.cache.get(`ip_risk_${req.ip}`) || 0;
    riskScore += ipRisk as number;

    // Frequency-based risk
    const requestCount = this.cache.get(`request_count_${token.userId}`) || 0;
    if (requestCount as number > 100) {
      riskScore += 20;
    }

    // Geo-location risk
    const previousLocation = this.cache.get(`last_location_${token.userId}`);
    const currentLocation = this.getGeoLocation(req.ip);
    if (previousLocation && previousLocation !== currentLocation) {
      riskScore += 15;
    }

    // Time-based risk (unusual hours)
    const hour = new Date().getHours();
    if (hour < 6 || hour > 22) {
      riskScore += 5;
    }

    return Math.min(riskScore, 100);
  }

  private async getUserPermissions(userId: string): Promise<string[]> {
    // In production, this would query the user's permissions from storage
    const defaultPermissions = ['read_profile', 'place_bet', 'withdraw_funds'];
    const cachedPermissions = this.cache.get(`permissions_${userId}`);
    
    return (cachedPermissions as string[]) || defaultPermissions;
  }

  private async verifySolanaSignature(signature: string, message: string, publicKey: string): Promise<boolean> {
    try {
      const { verify } = await import('tweetnacl');
      const { decode } = await import('bs58');
      
      const publicKeyBytes = new PublicKey(publicKey).toBytes();
      const messageBytes = new TextEncoder().encode(message);
      const signatureBytes = decode(signature);

      return verify(messageBytes, signatureBytes, publicKeyBytes);
    } catch (error) {
      this.logger.error('Signature verification error:', error);
      return false;
    }
  }

  private getGeoLocation(ip: string): string {
    // In production, use a GeoIP service
    // For now, return a placeholder
    return 'unknown';
  }

  private generateDeviceFingerprint(req: Request): string {
    const crypto = require('crypto');
    const components = [
      req.get('User-Agent') || '',
      req.get('Accept-Language') || '',
      req.get('Accept-Encoding') || '',
      req.ip
    ].join('|');
    
    return crypto.createHash('sha256').update(components).digest('hex').substring(0, 16);
  }

  private sanitizeLogData(data: any): any {
    if (typeof data !== 'object' || data === null) return data;
    
    const sanitized = { ...data };
    const sensitiveFields = ['password', 'privateKey', 'secret', 'token', 'signature'];
    
    for (const field of sensitiveFields) {
      if (sanitized[field]) {
        sanitized[field] = '[REDACTED]';
      }
    }
    
    return sanitized;
  }

  private handleSecurityViolation(req: Request, res: Response, violation: SecurityViolation): void {
    this.logger.warn('Security violation detected', {
      violation,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      path: req.path
    });

    this.auditLogger.logSecurityEvent('security_violation', {
      ...violation,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      path: req.path
    });

    // Temporary IP blocking for severe violations
    if (violation.severity === 'high' || violation.severity === 'critical') {
      this.blacklistedIPs.add(req.ip);
      setTimeout(() => {
        this.blacklistedIPs.delete(req.ip);
      }, 15 * 60 * 1000); // 15 minutes
    }

    res.status(403).json({
      error: 'Security violation detected',
      code: violation.type,
      timestamp: violation.timestamp
    });
  }

  private sendUnauthorized(res: Response, message: string): void {
    res.status(401).json({ error: message });
  }

  private sendForbidden(res: Response, message: string): void {
    res.status(403).json({ error: message });
  }

  private sendBadRequest(res: Response, message: string): void {
    res.status(400).json({ error: message });
  }

  private loadBlacklistedIPs(): void {
    // In production, load from external threat intelligence feeds
    const knownBadIPs = [
      // Add known malicious IPs
    ];
    
    knownBadIPs.forEach(ip => this.blacklistedIPs.add(ip));
  }
}

export function SecurityMiddleware(config: SecurityConfig) {
  const middleware = new SecurityMiddleware(config);
  return middleware.createMiddleware();
}