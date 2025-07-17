# 🔑 Required API Keys and Services for GameGains

## Blockchain Infrastructure

### **Solana Network**
```bash
# Mainnet RPC (Choose one)
VITE_SOLANA_RPC_URL_MAINNET=https://api.mainnet-beta.solana.com
# OR Premium providers:
VITE_SOLANA_RPC_URL_MAINNET=https://solana-api.projectserum.com
VITE_SOLANA_RPC_URL_MAINNET=https://rpc.ankr.com/solana

# Devnet for testing
VITE_SOLANA_RPC_URL_DEVNET=https://api.devnet.solana.com

# WebSocket endpoints
VITE_SOLANA_WS_URL_MAINNET=wss://api.mainnet-beta.solana.com
VITE_SOLANA_WS_URL_DEVNET=wss://api.devnet.solana.com
```

### **Ethereum Network**
```bash
# Infura (Free tier: 100K requests/day)
VITE_ETHEREUM_RPC_URL=https://mainnet.infura.io/v3/YOUR_INFURA_PROJECT_ID
VITE_INFURA_PROJECT_ID=your_infura_project_id
VITE_INFURA_SECRET=your_infura_secret

# Alternative: Alchemy (Free tier: 300M compute units/month)
VITE_ETHEREUM_RPC_URL=https://eth-mainnet.g.alchemy.com/v2/YOUR_ALCHEMY_KEY
VITE_ALCHEMY_API_KEY=your_alchemy_api_key

# Alternative: QuickNode
VITE_ETHEREUM_RPC_URL=https://your-endpoint.quiknode.pro/YOUR_TOKEN/
```

## Oracle Services

### **Chainlink VRF (Verifiable Random Function)**
```bash
# Chainlink VRF Coordinator addresses
VITE_CHAINLINK_VRF_COORDINATOR_SOLANA=9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM
VITE_CHAINLINK_VRF_COORDINATOR_ETH=0x271682DEB8C4E0901D1a1550aD2e64D568E69909

# Chainlink VRF subscription ID (you need to create this)
VITE_CHAINLINK_VRF_SUBSCRIPTION_ID=your_subscription_id

# Chainlink VRF key hash
VITE_CHAINLINK_VRF_KEY_HASH=0x8af398995b04c28e9951adb9721ef74c74f93e6a478f39e7e0777be13527e7ef
```

### **Pyth Network (Price Feeds)**
```bash
# Pyth price feed IDs
VITE_PYTH_SOL_USD_FEED=0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d
VITE_PYTH_ETH_USD_FEED=0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace
VITE_PYTH_BTC_USD_FEED=0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43
```

## Smart Contract Addresses

### **Deploy and Set These After Contract Deployment**
```bash
# Main game contracts (deploy these first)
VITE_DICE_CONTRACT_ADDRESS=your_deployed_dice_contract
VITE_MINES_CONTRACT_ADDRESS=your_deployed_mines_contract
VITE_CRASH_CONTRACT_ADDRESS=your_deployed_crash_contract
VITE_PLINKO_CONTRACT_ADDRESS=your_deployed_plinko_contract
VITE_LIMBO_CONTRACT_ADDRESS=your_deployed_limbo_contract

# Vault system contracts
VITE_VAULT_FACTORY_ADDRESS=your_deployed_vault_factory
VITE_HOUSE_VAULT_ADDRESS=your_deployed_house_vault

# Trading contracts
VITE_TRADING_CONTRACT_ADDRESS=your_deployed_trading_contract

# Streamer betting contracts
VITE_STREAMER_BETTING_ADDRESS=your_deployed_streamer_betting_contract
```

## Backend API Services

### **Your Custom API (You'll need to deploy these)**
```bash
# Main API endpoints
VITE_API_BASE_URL=https://api.gamegains.com
VITE_API_VERSION=v1

# WebSocket for real-time features
VITE_WS_URL=wss://ws.gamegains.com
VITE_WS_CRASH_URL=wss://crash.gamegains.com
VITE_WS_TRADING_URL=wss://trading.gamegains.com

# Authentication endpoints
VITE_AUTH_API_URL=https://auth.gamegains.com
```

## External Service Integrations

### **Hyperliquid (Trading)**
```bash
# Hyperliquid API (if using for trading features)
VITE_HYPERLIQUID_API_URL=https://api.hyperliquid.xyz
VITE_HYPERLIQUID_TESTNET_URL=https://api.hyperliquid-testnet.xyz
# Note: Hyperliquid doesn't require API keys for read operations
```

### **Stream Integration (Twitch, YouTube, Kick)**
```bash
# Twitch API
VITE_TWITCH_CLIENT_ID=your_twitch_client_id
VITE_TWITCH_CLIENT_SECRET=your_twitch_client_secret

# YouTube API
VITE_YOUTUBE_API_KEY=your_youtube_api_key

# Kick API (if available)
VITE_KICK_API_KEY=your_kick_api_key
```

## Monitoring & Analytics

### **Error Tracking - Sentry**
```bash
VITE_SENTRY_DSN=https://your-sentry-dsn@sentry.io/project-id
VITE_SENTRY_ENVIRONMENT=production
VITE_SENTRY_RELEASE=1.0.0
```

### **Analytics - Google Analytics**
```bash
VITE_GA_MEASUREMENT_ID=G-XXXXXXXXXX
VITE_GTM_ID=GTM-XXXXXXX
```

### **Performance Monitoring**
```bash
# DataDog (optional)
VITE_DATADOG_APPLICATION_ID=your_datadog_app_id
VITE_DATADOG_CLIENT_TOKEN=your_datadog_client_token

# LogRocket (optional)
VITE_LOGROCKET_APP_ID=your_logrocket_app_id
```

## Security & Compliance

### **Security Services**
```bash
# Rate limiting service
VITE_RATE_LIMIT_SERVICE_URL=https://ratelimit.gamegains.com

# Fraud detection service
VITE_FRAUD_DETECTION_URL=https://fraud.gamegains.com

# KYC service (if needed for certain jurisdictions)
VITE_KYC_SERVICE_URL=https://kyc-provider.com/api
VITE_KYC_API_KEY=your_kyc_api_key
```

### **Compliance & Legal**
```bash
# Geolocation service for compliance
VITE_GEOLOCATION_API_KEY=your_maxmind_api_key
VITE_GEOLOCATION_SERVICE_URL=https://geoip.maxmind.com/geoip/v2.1/country
```

## CDN & Storage

### **AWS S3 / CloudFront (for assets)**
```bash
AWS_ACCESS_KEY_ID=your_aws_access_key
AWS_SECRET_ACCESS_KEY=your_aws_secret_key
AWS_REGION=us-east-1
AWS_S3_BUCKET=gamegains-assets
AWS_CLOUDFRONT_DISTRIBUTION_ID=E1234567890ABC
```

### **IPFS (for decentralized storage)**
```bash
VITE_IPFS_GATEWAY=https://gateway.pinata.cloud/ipfs/
VITE_PINATA_API_KEY=your_pinata_api_key
VITE_PINATA_SECRET_KEY=your_pinata_secret_key
```

## Database & Caching

### **Database (PostgreSQL/MongoDB)**
```bash
DATABASE_URL=postgresql://user:password@host:5432/gamegains
# OR
MONGODB_URI=mongodb+srv://user:password@cluster.mongodb.net/gamegains
```

### **Redis (Caching)**
```bash
REDIS_URL=redis://localhost:6379
# OR managed Redis
REDIS_URL=rediss://:password@host:port
```

## Email & Notifications

### **Email Service (SendGrid/AWS SES)**
```bash
SENDGRID_API_KEY=your_sendgrid_api_key
FROM_EMAIL=noreply@gamegains.com

# OR AWS SES
AWS_SES_ACCESS_KEY=your_ses_access_key
AWS_SES_SECRET_KEY=your_ses_secret_key
```

### **Push Notifications**
```bash
# Firebase Cloud Messaging
FIREBASE_PROJECT_ID=your_firebase_project_id
FIREBASE_PRIVATE_KEY=your_firebase_private_key
FIREBASE_CLIENT_EMAIL=your_firebase_client_email
```

## Feature Flags

### **Feature Toggle Service**
```bash
# LaunchDarkly (optional)
VITE_LAUNCHDARKLY_CLIENT_ID=your_launchdarkly_client_id

# Or simple environment flags
VITE_ENABLE_TRADING=true
VITE_ENABLE_VAULTS=true
VITE_ENABLE_STREAMER_BETTING=true
VITE_ENABLE_LEADERBOARDS=true
VITE_ENABLE_VIP_FEATURES=true
```

## Development & Testing

### **Testing Environment**
```bash
# Test network configurations
VITE_ENABLE_TESTNET=false
VITE_TEST_MODE=false
VITE_MOCK_BLOCKCHAIN=false

# Test wallet addresses (for development)
VITE_TEST_WALLET_ADDRESS=your_test_wallet_address
```

---

## 🚀 **Quick Setup Guide**

### **Essential APIs (Must Have)**
1. **Solana RPC**: Free at `api.mainnet-beta.solana.com`
2. **Ethereum RPC**: Free tier at Infura or Alchemy
3. **Sentry**: Free tier for error tracking
4. **Google Analytics**: Free for basic analytics

### **Deployment-Required APIs**
1. **Smart Contracts**: Deploy your own (costs SOL/ETH for deployment)
2. **Backend API**: Deploy your own backend services
3. **WebSocket Server**: For real-time features

### **Optional Premium APIs**
1. **Chainlink VRF**: For enhanced randomness (~$0.0001 per request)
2. **Premium RPC**: For higher throughput
3. **Advanced Analytics**: DataDog, LogRocket
4. **CDN**: AWS CloudFront for global asset delivery

---

## 💰 **Estimated Costs**

### **Free Tier (Development)**
- Solana RPC: Free
- Ethereum RPC: Free (Infura/Alchemy free tiers)
- Sentry: Free (up to 5K errors/month)
- Google Analytics: Free
- **Total: $0/month**

### **Production Tier**
- Premium RPC: $50-200/month
- Chainlink VRF: $100-500/month (depending on usage)
- Monitoring: $50-100/month
- Infrastructure: $200-500/month
- **Total: ~$400-1300/month**

### **Enterprise Tier**
- Dedicated infrastructure: $1000-5000/month
- Advanced security: $500-1000/month
- Premium support: $500-1000/month
- **Total: ~$2000-7000/month**

---

## 🔧 **Setup Priority Order**

1. **Solana RPC** (Essential)
2. **Deploy Smart Contracts** (Essential)
3. **Backend API** (Essential)
4. **Error Tracking** (Recommended)
5. **Analytics** (Recommended)
6. **Enhanced Features** (Optional)

Start with the essentials and add premium features as you scale! 🚀