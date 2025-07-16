// Security Configuration Module
// Centralized security settings for the entire application

export const SECURITY_CONFIG = {
  // Session Management
  SESSION_DURATION: 4 * 60 * 60 * 1000, // 4 hours
  SESSION_REFRESH_THRESHOLD: 30 * 60 * 1000, // 30 minutes before expiry
  HEARTBEAT_INTERVAL: 30000, // 30 seconds
  
  // Risk Assessment
  RISK_THRESHOLD: 75,
  HIGH_RISK_THRESHOLD: 85,
  CRITICAL_RISK_THRESHOLD: 95,
  
  // Authentication
  MAX_FAILED_ATTEMPTS: 3,
  LOCKOUT_DURATION: 30 * 60 * 1000, // 30 minutes
  REQUIRED_SECURITY_LEVEL: 'enhanced' as const,
  
  // API Endpoints
  AUTH_ENDPOINT: '/api/auth/wallet',
  VALIDATE_ENDPOINT: '/api/auth/validate',
  REFRESH_ENDPOINT: '/api/auth/refresh',
  LOGOUT_ENDPOINT: '/api/auth/logout',
  SECURITY_ENDPOINT: '/api/security/validate',
  TRANSACTION_ENDPOINT: '/api/transactions/validate',
  PERMISSIONS_ENDPOINT: '/api/permissions/check',
  SECURITY_EVENT_ENDPOINT: '/api/security/event',
  
  // Security Headers
  SECURITY_HEADERS: {
    'X-Security-Level': 'maximum',
    'X-Client-Version': '1.0.0',
    'X-Request-Source': 'gamegains-web',
    'X-CSRF-Protection': 'enabled',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-XSS-Protection': '1; mode=block'
  },
  
  // Rate Limiting
  RATE_LIMITS: {
    LOGIN: { maxRequests: 5, windowMs: 15 * 60 * 1000 },
    TRANSACTION: { maxRequests: 100, windowMs: 60 * 60 * 1000 },
    API: { maxRequests: 1000, windowMs: 60 * 60 * 1000 },
    WALLET_CONNECT: { maxRequests: 10, windowMs: 5 * 60 * 1000 }
  },
  
  // Compliance
  SOC2_COMPLIANCE: {
    AUDIT_RETENTION_DAYS: 2555, // 7 years
    SECURITY_EVENT_RETENTION_DAYS: 365, // 1 year
    FINANCIAL_TRANSACTION_RETENTION_DAYS: 2555, // 7 years
    PRIVACY_EVENT_RETENTION_DAYS: 2555, // 7 years
    REQUIRED_CONTROLS: [
      'access_control',
      'audit_logging',
      'data_encryption',
      'incident_response',
      'risk_assessment',
      'data_retention',
      'privacy_protection'
    ]
  },
  
  // Monitoring
  MONITORING: {
    ALERT_THRESHOLDS: {
      CRITICAL_EVENTS_PER_HOUR: 10,
      HIGH_RISK_EVENTS_PER_HOUR: 25,
      FAILED_LOGINS_PER_HOUR: 50,
      BLOCKED_TRANSACTIONS_PER_HOUR: 100
    },
    NOTIFICATION_CHANNELS: {
      EMAIL: ['security@gamegains.com', 'compliance@gamegains.com'],
      SLACK: ['#security-alerts', '#compliance-alerts'],
      SMS: ['+1234567890'] // Emergency contact
    }
  },
  
  // Blockchain Security
  BLOCKCHAIN: {
    SOLANA_RPC_URL: import.meta.env.VITE_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
    SOLANA_WS_URL: import.meta.env.VITE_SOLANA_WS_URL || 'wss://api.mainnet-beta.solana.com',
    TRANSACTION_TIMEOUT: 30000, // 30 seconds
    CONFIRMATION_TIMEOUT: 60000, // 1 minute
    MAX_RETRIES: 3,
    PRIORITY_FEE: 0.000005 // 0.000005 SOL
  },
  
  // Wallet Security
  WALLET: {
    SUPPORTED_WALLETS: ['Phantom', 'Solflare', 'Sollet', 'Ledger'],
    REQUIRED_CONFIRMATIONS: 1,
    AUTO_DISCONNECT_TIME: 24 * 60 * 60 * 1000, // 24 hours
    SIGNATURE_VERIFICATION: true,
    MULTI_SIG_THRESHOLD: 2
  },
  
  // Game Security
  GAME: {
    MAX_BET_AMOUNT: 1000, // SOL
    MIN_BET_AMOUNT: 0.01, // SOL
    MAX_MULTIPLIER: 1000,
    HOUSE_EDGE: 0.01, // 1%
    RNG_VERIFICATION: true,
    CHAINLINK_VRF: true
  },
  
  // Data Protection
  DATA_PROTECTION: {
    ENCRYPTION_ALGORITHM: 'AES-256-GCM',
    KEY_ROTATION_INTERVAL: 30 * 24 * 60 * 60 * 1000, // 30 days
    HASH_ALGORITHM: 'SHA-256',
    SALT_ROUNDS: 12,
    PII_ANONYMIZATION: true,
    GDPR_COMPLIANCE: true
  },
  
  // Incident Response
  INCIDENT_RESPONSE: {
    SEVERITY_LEVELS: ['low', 'medium', 'high', 'critical'],
    RESPONSE_TIMES: {
      CRITICAL: 15 * 60 * 1000, // 15 minutes
      HIGH: 60 * 60 * 1000, // 1 hour
      MEDIUM: 4 * 60 * 60 * 1000, // 4 hours
      LOW: 24 * 60 * 60 * 1000 // 24 hours
    },
    ESCALATION_MATRIX: {
      CRITICAL: ['security_team', 'ciso', 'ceo'],
      HIGH: ['security_team', 'ciso'],
      MEDIUM: ['security_team'],
      LOW: ['security_team']
    }
  },
  
  // Feature Flags
  FEATURE_FLAGS: {
    ENHANCED_MONITORING: true,
    BEHAVIORAL_ANALYSIS: true,
    GEOLOCATION_TRACKING: true,
    DEVICE_FINGERPRINTING: true,
    REAL_TIME_ALERTS: true,
    AUTOMATED_RESPONSE: true,
    COMPLIANCE_REPORTING: true,
    SECURITY_DASHBOARD: true
  }
};

// Security utility functions
export const SecurityUtils = {
  // Generate secure random string
  generateSecureString: (length: number = 32): string => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    const array = new Uint8Array(length);
    crypto.getRandomValues(array);
    
    for (let i = 0; i < length; i++) {
      result += chars.charAt(array[i] % chars.length);
    }
    
    return result;
  },
  
  // Hash data with salt
  hashWithSalt: async (data: string, salt?: string): Promise<string> => {
    const actualSalt = salt || SecurityUtils.generateSecureString();
    const encoder = new TextEncoder();
    const dataBuffer = encoder.encode(data + actualSalt);
    const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  },
  
  // Validate security level
  validateSecurityLevel: (level: string): boolean => {
    return ['none', 'basic', 'enhanced', 'maximum'].includes(level);
  },
  
  // Calculate risk score
  calculateRiskScore: (factors: { [key: string]: number }): number => {
    const baseScore = Object.values(factors).reduce((sum, score) => sum + score, 0);
    return Math.min(100, Math.max(0, baseScore));
  },
  
  // Check if action is high risk
  isHighRiskAction: (action: string): boolean => {
    const highRiskActions = [
      'withdraw',
      'transfer',
      'admin_action',
      'delete_account',
      'change_password',
      'large_transaction'
    ];
    return highRiskActions.includes(action);
  },
  
  // Validate IP address format
  isValidIP: (ip: string): boolean => {
    const ipRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    return ipRegex.test(ip);
  },
  
  // Check if timestamp is recent
  isRecentTimestamp: (timestamp: Date, maxAgeMs: number = 5 * 60 * 1000): boolean => {
    const now = new Date();
    const age = now.getTime() - timestamp.getTime();
    return age <= maxAgeMs;
  },
  
  // Sanitize user input
  sanitizeInput: (input: string): string => {
    return input
      .replace(/[<>]/g, '')
      .replace(/javascript:/gi, '')
      .replace(/on\w+=/gi, '')
      .trim();
  },
  
  // Format security event for logging
  formatSecurityEvent: (event: any): string => {
    return JSON.stringify({
      timestamp: new Date().toISOString(),
      ...event
    }, null, 2);
  }
};

export default SECURITY_CONFIG;