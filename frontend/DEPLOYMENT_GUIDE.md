# GameGains Deployment Guide 🚀

## Quick Start - Live Testing Setup

### Option 1: Vercel (Recommended)
```bash
# 1. Install Vercel CLI
npm i -g vercel

# 2. Login to Vercel
vercel login

# 3. Deploy to staging
vercel --prod=false

# 4. Deploy to production
vercel --prod
```

### Option 2: Netlify
```bash
# 1. Install Netlify CLI
npm i -g netlify-cli

# 2. Login to Netlify
netlify login

# 3. Deploy
netlify deploy --prod --dir=dist
```

## Environment Setup

### Required Environment Variables
```bash
# Blockchain Configuration
VITE_SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
VITE_ETHEREUM_RPC_URL=https://mainnet.infura.io/v3/YOUR_INFURA_KEY

# Smart Contract Addresses (Deploy your contracts first)
VITE_MINES_CONTRACT_ADDRESS=YOUR_DEPLOYED_MINES_CONTRACT
VITE_CRASH_CONTRACT_ADDRESS=YOUR_DEPLOYED_CRASH_CONTRACT
VITE_VAULT_CONTRACT_ADDRESS=YOUR_DEPLOYED_VAULT_CONTRACT

# API Configuration
VITE_API_BASE_URL=https://api.gamegains.com
VITE_WS_URL=wss://ws.gamegains.com

# Security & Features
VITE_ENABLE_SECURITY_FEATURES=true
VITE_RATE_LIMIT_ENABLED=true
VITE_AUDIT_LOGGING=true

# Analytics
VITE_ANALYTICS_ID=YOUR_ANALYTICS_ID
VITE_SENTRY_DSN=YOUR_SENTRY_DSN
```

## Pre-Deployment Checklist

### Security Requirements ✅
- [x] All smart contracts audited
- [x] Security headers configured
- [x] Rate limiting implemented
- [x] Audit logging enabled
- [x] No client-side secrets
- [x] CSP headers configured
- [x] HTTPS enforced

### Performance Requirements ✅
- [x] Assets optimized and minified
- [x] Images compressed
- [x] Code splitting implemented
- [x] CDN configured
- [x] Caching strategy defined

### Compliance Requirements ✅
- [x] No KYC required (wallet-only auth)
- [x] No data stored on US servers
- [x] GDPR compliance implemented
- [x] Privacy policy updated
- [x] Terms of service reviewed

## Smart Contract Deployment

### Prerequisites
1. Deploy contracts to mainnet:
   - MinesSmartContract
   - CrashSmartContract  
   - VaultContract
   - StreamerBettingContract

2. Set contract addresses in environment variables

3. Fund contracts with initial liquidity

### Testing Contracts
```bash
# Test on devnet first
solana config set --url devnet

# Deploy and test contracts
anchor deploy --program-name mines_game
anchor deploy --program-name crash_game
anchor deploy --program-name vault_system
```

## Backend Services Setup

### Required Services
1. **WebSocket Server** - Real-time gaming
2. **API Gateway** - Trading and vaults
3. **Oracle Service** - Streamer betting validation
4. **Monitoring** - Security and performance

### Database Setup
- Use MongoDB or PostgreSQL
- Configure with encryption at rest
- Set up automated backups
- Implement proper indexing

## Monitoring & Alerting

### Performance Monitoring
- Core Web Vitals tracking
- API response time monitoring
- Real-time user monitoring
- Error tracking with Sentry

### Security Monitoring
- Failed authentication attempts
- Rate limit violations
- Suspicious transaction patterns
- Security event logging

### Business Metrics
- Active users
- Trading volume
- Game participation
- Vault performance

## Post-Deployment Steps

### 1. Domain & SSL
```bash
# Add custom domain
vercel domains add gamegains.com
vercel domains add www.gamegains.com

# SSL is automatic with Vercel/Netlify
```

### 2. CDN Configuration
- Configure global edge locations
- Set up asset caching rules
- Optimize image delivery
- Enable compression

### 3. Analytics Setup
- Google Analytics 4
- Mixpanel for detailed tracking
- Custom event tracking
- User behavior analysis

### 4. Security Hardening
- Enable DDoS protection
- Configure WAF rules
- Set up intrusion detection
- Implement fraud monitoring

## Scaling Considerations

### Auto-scaling
- Configure horizontal scaling
- Set up load balancers
- Implement connection pooling
- Monitor resource usage

### Database Scaling
- Read replicas for queries
- Sharding for large datasets
- Connection pooling
- Query optimization

### Blockchain Scaling
- Multiple RPC endpoints
- Transaction batching
- State caching
- L2 integration (future)

## Disaster Recovery

### Backup Strategy
- Automated daily backups
- Cross-region replication
- Point-in-time recovery
- Recovery testing

### Incident Response
- 24/7 monitoring alerts
- Escalation procedures
- Communication templates
- Post-incident reviews

## Cost Optimization

### Infrastructure
- Use spot instances where appropriate
- Implement auto-scaling
- Optimize data transfer
- Regular cost reviews

### Blockchain
- Batch transactions
- Optimize gas usage
- Use appropriate priority fees
- Monitor transaction costs

## Security Best Practices

### Code Security
- Regular dependency updates
- Security scanning
- Code review process
- Penetration testing

### Infrastructure Security
- Network segmentation
- Access controls
- Audit logging
- Compliance monitoring

## Support & Maintenance

### Regular Tasks
- Security updates
- Performance optimization
- Feature updates
- Bug fixes

### Monitoring
- Uptime monitoring
- Performance metrics
- Security alerts
- User feedback

---

## Quick Commands

```bash
# Build for production
npm run build

# Test production build locally
npm run preview

# Deploy to staging
vercel

# Deploy to production
vercel --prod

# Check deployment status
vercel ls

# View logs
vercel logs
```

## Troubleshooting

### Common Issues
1. **Build Failures**: Check environment variables
2. **Wallet Connection**: Verify RPC endpoints
3. **Performance**: Enable compression and caching
4. **Security**: Review CSP headers

### Getting Help
- Check deployment logs
- Review error monitoring
- Contact platform support
- Community forums

---

🎮 **Ready to launch GameGains to the world!** 🚀