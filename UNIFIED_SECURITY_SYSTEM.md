# 🛡️ Unified Security System Documentation

## Overview

This document describes the complete unified security system for GameGains, featuring enterprise-grade security with real-time fraud detection, server-side validation, and comprehensive audit trails for both gaming and trading features.

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    FRONTEND LAYER                           │
├─────────────────────────────────────────────────────────────┤
│  SecureWalletProvider (Unified Authentication)              │
│  ├── Wallet Connection Management                           │
│  ├── Session Token Management (HttpOnly Cookies)           │
│  ├── Real-time Security Validation                         │
│  └── Unified Error Handling                                │
├─────────────────────────────────────────────────────────────┤
│  Secure Components                                          │
│  ├── UnifiedSecureCrashGame                                │
│  └── UnifiedSecureTradingInterface                         │
├─────────────────────────────────────────────────────────────┤
│                    API LAYER                                │
├─────────────────────────────────────────────────────────────┤
│  SecureAPIEndpoints (Express.js)                           │
│  ├── Authentication Endpoints                              │
│  ├── Security Validation Endpoints                         │
│  ├── Gaming Endpoints                                      │
│  ├── Trading Endpoints                                     │
│  └── Admin/Monitoring Endpoints                            │
├─────────────────────────────────────────────────────────────┤
│                    SECURITY LAYER                           │
├─────────────────────────────────────────────────────────────┤
│  UnifiedSecurityGateway                                     │
│  ├── Wallet Authentication                                 │
│  ├── Session Management                                     │
│  ├── Transaction Validation                                │
│  └── Permission Management                                 │
├─────────────────────────────────────────────────────────────┤
│  Security Services                                          │
│  ├── SecureSessionManager (Encrypted Tokens)               │
│  ├── TradingFraudDetector (Real-time Analysis)             │
│  ├── SignatureVerificationService                          │
│  └── EncryptedGameStorage (AES-256-GCM)                   │
├─────────────────────────────────────────────────────────────┤
│                    BUSINESS LOGIC LAYER                     │
├─────────────────────────────────────────────────────────────┤
│  ├── SecureCrashController                                 │
│  ├── SecureTradingGateway                                  │
│  ├── CrashSmartContract (Blockchain Integration)           │
│  └── HyperliquidSecureAPI                                  │
└─────────────────────────────────────────────────────────────┘
```

## 🔐 Core Security Features

### 1. Unified Wallet Authentication
- **Single Sign-On**: One authentication for all features
- **Multi-signature Verification**: Ed25519 signature validation
- **Device Fingerprinting**: Browser and device tracking
- **Geographic Validation**: IP-based location verification
- **Risk-based Authentication**: Adaptive security levels

### 2. Session Management
- **Encrypted Sessions**: AES-256-GCM encryption
- **HttpOnly Cookies**: XSS-resistant token storage
- **Session Binding**: IP and device consistency checks
- **Automatic Cleanup**: Expired session removal
- **Emergency Revocation**: Instant session invalidation

### 3. Real-time Fraud Detection
- **Pattern Analysis**: Behavioral anomaly detection
- **Risk Scoring**: Dynamic 0-100 risk assessment
- **ML-based Detection**: Trading pattern analysis
- **Correlation Detection**: Multi-account identification
- **Geographic Anomalies**: Location-based alerts

### 4. Server-side Validation
- **All Logic Server-side**: Zero client-side trust
- **Transaction Validation**: Cryptographic verification
- **Rate Limiting**: Per-user and per-IP limits
- **Input Sanitization**: Comprehensive validation
- **Business Rule Enforcement**: Automated compliance

## 📁 File Structure

```
src/
├── contexts/
│   └── SecureWalletProvider.tsx          # Unified wallet authentication
├── components/
│   ├── games/
│   │   └── UnifiedSecureCrashGame.tsx    # Secure crash game interface
│   └── trading/
│       └── UnifiedSecureTradingInterface.tsx # Secure trading interface
├── services/
│   ├── security/
│   │   └── UnifiedSecurityGateway.ts     # Central security validation
│   ├── secure/
│   │   ├── SecureSessionManager.ts       # Session management
│   │   ├── TradingFraudDetector.ts       # Fraud detection engine
│   │   ├── CrashGameController.ts        # Secure game logic
│   │   ├── TradingGateway.ts            # Trading security
│   │   └── EncryptedGameStorage.ts      # Encrypted storage
│   └── api/
│       └── SecureAPIEndpoints.ts         # Unified API layer
└── api/
    └── unified/
        └── SecureAPIEndpoints.ts         # Express.js server setup
```

## 🚀 Quick Start Guide

### 1. Environment Setup

Create `.env` file:
```bash
# Solana Configuration
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
SOLANA_WS_URL=wss://api.mainnet-beta.solana.com

# Security Keys (Generate secure values in production)
SESSION_MASTER_KEY=your_secure_session_key_here
FRAUD_DETECTOR_KEY=your_fraud_detector_key_here
AUDIT_MASTER_KEY=your_audit_master_key_here

# API Configuration
FRONTEND_URL=http://localhost:3000
NODE_ENV=development

# Database (if using)
DATABASE_URL=your_database_url_here

# External Services
CHAINLINK_VRF_KEY=your_chainlink_vrf_key
HYPERLIQUID_API_KEY=your_hyperliquid_key
```

### 2. Installation

```bash
# Install dependencies
npm install

# Install additional security packages
npm install helmet cors express-rate-limit
npm install @solana/web3.js @noble/ed25519
npm install bcrypt crypto-js
```

### 3. Server Setup

Create `server.ts`:
```typescript
import express from 'express';
import { SecureAPIEndpoints } from './src/api/unified/SecureAPIEndpoints';
import { Connection } from '@solana/web3.js';

const app = express();
const connection = new Connection(process.env.SOLANA_RPC_URL!);

// Initialize secure API
const secureAPI = new SecureAPIEndpoints();

// Use the secure API routes
app.use(secureAPI.getApp());

// Start server
const PORT = process.env.PORT || 3001;
secureAPI.listen(PORT);

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  secureAPI.shutdown();
  process.exit(0);
});
```

### 4. Frontend Integration

```typescript
// App.tsx
import React from 'react';
import { SecureWalletProvider } from './src/contexts/SecureWalletProvider';
import { UnifiedSecureCrashGame } from './src/components/games/UnifiedSecureCrashGame';
import { UnifiedSecureTradingInterface } from './src/components/trading/UnifiedSecureTradingInterface';

function App() {
  return (
    <SecureWalletProvider>
      <div className="App">
        {/* Your app routing */}
        <UnifiedSecureCrashGame />
        <UnifiedSecureTradingInterface />
      </div>
    </SecureWalletProvider>
  );
}

export default App;
```

## 🔒 Security Levels

### Level 1: None
- **Access**: Blocked
- **Features**: View only
- **Risk Score**: 90-100

### Level 2: Basic
- **Access**: Limited
- **Features**: Small trades/bets only
- **Max Bet**: 1 SOL
- **Max Trade**: $100
- **Risk Score**: 75-89

### Level 3: Enhanced
- **Access**: Standard
- **Features**: Normal trading/gaming
- **Max Bet**: 10 SOL
- **Max Trade**: $1,000
- **Risk Score**: 25-74

### Level 4: Maximum
- **Access**: Full
- **Features**: All features enabled
- **Max Bet**: 100 SOL
- **Max Trade**: $10,000
- **Risk Score**: 0-24

## 📊 Fraud Detection Algorithms

### 1. High-Frequency Trading Detection
```typescript
// Detects rapid-fire trading patterns
if (ordersPerMinute > HIGH_FREQUENCY_THRESHOLD) {
  riskScore += 45;
  flagPattern('high_frequency_trading');
}
```

### 2. Wash Trading Detection
```typescript
// Identifies self-trading patterns
const correlatedAccounts = findCorrelatedAccounts(walletAddress);
if (hasMatchingOrders(correlatedAccounts)) {
  riskScore += 60;
  flagPattern('wash_trading');
}
```

### 3. Account Takeover Detection
```typescript
// Behavioral change analysis
const behaviorScore = calculateBehaviorChange(currentSession, historicalPattern);
if (behaviorScore < TAKEOVER_THRESHOLD) {
  riskScore += 50;
  flagPattern('potential_takeover');
}
```

### 4. Geographic Anomaly Detection
```typescript
// Rapid location changes
if (getRecentLocationChanges(walletAddress) > 2) {
  riskScore += 40;
  flagPattern('geographic_anomaly');
}
```

## 🛠️ API Endpoints

### Authentication
```
POST /api/auth/wallet          # Authenticate wallet
GET  /api/auth/validate        # Validate session
POST /api/auth/refresh         # Refresh session
POST /api/auth/logout          # Logout
```

### Security
```
POST /api/security/validate    # Security validation
POST /api/security/event       # Report security event
POST /api/permissions/check    # Check permissions
```

### Gaming (Secure)
```
POST /api/secure/crash/bet     # Place secure bet
POST /api/secure/crash/cashout # Secure cashout
GET  /api/secure/crash/current # Get current round
GET  /api/secure/crash/history # Game history
POST /api/secure/crash/verify  # Verify fairness
```

### Trading (Secure)
```
POST /api/secure/trading/authenticate # Trading auth
POST /api/secure/trading/order       # Place order
POST /api/secure/trading/cancel      # Cancel order
GET  /api/secure/trading/balance     # Get balance
GET  /api/secure/trading/positions   # Get positions
GET  /api/secure/trading/history     # Trading history
```

### Administration
```
GET  /api/admin/security/metrics  # Security metrics
POST /api/admin/security/lockdown # Emergency lockdown
```

## 🔧 Configuration Options

### Rate Limiting
```typescript
const RATE_LIMITS = {
  AUTH: { requests: 5, window: 15 * 60 * 1000 },      // 5 per 15 min
  TRADING: { requests: 100, window: 60 * 1000 },      // 100 per min
  GAMING: { requests: 50, window: 60 * 1000 },        // 50 per min
  GENERAL: { requests: 200, window: 60 * 1000 }       // 200 per min
};
```

### Security Thresholds
```typescript
const RISK_THRESHOLDS = {
  LOW: 25,      // Green - Full access
  MEDIUM: 50,   // Yellow - Enhanced monitoring
  HIGH: 75,     // Orange - Limited access
  CRITICAL: 90  // Red - Blocked
};
```

### Session Configuration
```typescript
const SESSION_CONFIG = {
  DURATION: 4 * 60 * 60 * 1000,        // 4 hours
  HEARTBEAT_INTERVAL: 30000,           // 30 seconds
  CLEANUP_INTERVAL: 300000,            // 5 minutes
  MAX_SESSIONS_PER_WALLET: 5           // 5 concurrent sessions
};
```

## 📈 Monitoring & Metrics

### Security Metrics Dashboard
- **Active Sessions**: Real-time session count
- **Risk Score Distribution**: User risk histogram
- **Fraud Alerts**: Active alerts requiring attention
- **Failed Authentications**: Failed login attempts
- **Blocked Transactions**: Security-blocked operations
- **Geographic Distribution**: User location mapping

### Performance Metrics
- **API Response Times**: Endpoint performance
- **Database Query Times**: Storage performance
- **WebSocket Connections**: Real-time connections
- **Memory Usage**: System resource usage
- **Error Rates**: System reliability metrics

## 🚨 Security Incident Response

### Automatic Responses
1. **High Risk Score (75+)**
   - Enable enhanced monitoring
   - Limit transaction sizes
   - Require additional verification

2. **Critical Risk Score (90+)**
   - Block all transactions
   - Invalidate sessions
   - Flag for manual review

3. **Fraud Detection**
   - Create security alert
   - Notify administrators
   - Preserve audit trail

### Manual Interventions
```typescript
// Emergency lockdown
await securityGateway.emergencyLockdown('Security incident detected');

// Block specific wallet
await securityGateway.blockWallet(walletAddress, 'Fraudulent activity');

// Revoke all sessions
await sessionManager.emergencyRevokeAll();
```

## 🔍 Audit Trail

### Event Types
- **Authentication Events**: Login/logout activities
- **Transaction Events**: Trading and gaming transactions
- **Security Events**: Fraud detection and violations
- **System Events**: Configuration changes

### Audit Data Structure
```typescript
interface AuditEvent {
  eventId: string;
  timestamp: number;
  eventType: 'authentication' | 'transaction' | 'security' | 'system';
  severity: 'low' | 'medium' | 'high' | 'critical';
  walletAddress: string;
  sessionToken?: string;
  ipAddress: string;
  userAgent: string;
  data: any;
  riskScore: number;
  actionTaken: string;
  signature: string;  // HMAC signature for integrity
}
```

## 🧪 Testing

### Security Testing
```bash
# Run security tests
npm run test:security

# Test authentication flows
npm run test:auth

# Test fraud detection
npm run test:fraud

# Load testing
npm run test:load
```

### Manual Testing Checklist
- [ ] Wallet connection and authentication
- [ ] Session management and expiration
- [ ] Fraud detection triggers
- [ ] Rate limiting enforcement
- [ ] Emergency lockdown procedures
- [ ] Audit trail completeness

## 🚀 Deployment

### Production Checklist
- [ ] Update all environment variables with secure values
- [ ] Enable HTTPS/TLS for all communications
- [ ] Configure production database
- [ ] Set up monitoring and alerting
- [ ] Configure backup procedures
- [ ] Test emergency procedures
- [ ] Security audit completion

### Docker Deployment
```dockerfile
FROM node:18-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

COPY . .
RUN npm run build

EXPOSE 3001
CMD ["npm", "start"]
```

### Kubernetes Configuration
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: gamegains-secure-api
spec:
  replicas: 3
  selector:
    matchLabels:
      app: gamegains-secure-api
  template:
    metadata:
      labels:
        app: gamegains-secure-api
    spec:
      containers:
      - name: api
        image: gamegains/secure-api:latest
        ports:
        - containerPort: 3001
        env:
        - name: NODE_ENV
          value: "production"
        - name: SESSION_MASTER_KEY
          valueFrom:
            secretKeyRef:
              name: gamegains-secrets
              key: session-master-key
```

## 🔧 Troubleshooting

### Common Issues

#### 1. Session Validation Failures
**Symptoms**: Users getting logged out frequently
**Cause**: IP address changes or clock synchronization
**Solution**: 
```typescript
// Adjust session validation tolerance
const IP_CHANGE_TOLERANCE = true;
const CLOCK_SKEW_TOLERANCE = 30000; // 30 seconds
```

#### 2. High False Positive Rate
**Symptoms**: Legitimate users flagged as fraudulent
**Cause**: Overly sensitive fraud detection
**Solution**:
```typescript
// Adjust thresholds
const RISK_THRESHOLDS = {
  HIGH: 85,     // Increase from 75
  CRITICAL: 95  // Increase from 90
};
```

#### 3. Performance Issues
**Symptoms**: Slow API responses
**Cause**: Complex fraud detection calculations
**Solution**:
```typescript
// Implement caching
const FRAUD_ANALYSIS_CACHE_TTL = 60000; // 1 minute
const RISK_SCORE_CACHE_TTL = 300000;    // 5 minutes
```

### Debug Mode
```typescript
// Enable debug logging
process.env.DEBUG_SECURITY = 'true';
process.env.LOG_LEVEL = 'debug';
```

## 📞 Support

### Security Issues
- **Critical Security Issues**: security@gamegains.io
- **General Security Questions**: support@gamegains.io
- **Bug Reports**: GitHub Issues

### Documentation Updates
This documentation should be updated whenever:
- New security features are added
- Configuration options change
- API endpoints are modified
- Security thresholds are adjusted

---

## 🏆 Security Achievements

✅ **Enterprise-Grade Security**
- Bank-level authentication and validation
- Real-time fraud detection and prevention
- Comprehensive audit trails and compliance
- Zero-trust architecture implementation

✅ **Unified Architecture**
- Single authentication system for all features
- Consistent security policies across gaming and trading
- Centralized session and risk management
- Scalable and maintainable codebase

✅ **Advanced Features**
- ML-based behavioral analysis
- Geographic and device fingerprinting
- Real-time risk scoring and adaptation
- Emergency response capabilities

This unified security system provides enterprise-grade protection while maintaining excellent user experience and system performance.