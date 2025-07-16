// Production Deployment Configuration
export const deployConfig = {
  // Environment Settings
  environment: 'production',
  deploymentTarget: 'vercel', // or 'netlify', 'aws', 'custom'
  
  // Build Configuration
  build: {
    command: 'npm run build',
    outputDirectory: 'dist',
    nodeVersion: '18.x',
    installCommand: 'npm ci',
  },
  
  // Environment Variables (set these in your deployment platform)
  envVars: {
    // Blockchain Configuration
    VITE_SOLANA_RPC_URL: 'https://api.mainnet-beta.solana.com',
    VITE_ETHEREUM_RPC_URL: 'https://mainnet.infura.io/v3/YOUR_INFURA_KEY',
    
    // Smart Contract Addresses
    VITE_MINES_CONTRACT_ADDRESS: 'YOUR_DEPLOYED_MINES_CONTRACT',
    VITE_CRASH_CONTRACT_ADDRESS: 'YOUR_DEPLOYED_CRASH_CONTRACT',
    VITE_VAULT_CONTRACT_ADDRESS: 'YOUR_DEPLOYED_VAULT_CONTRACT',
    
    // API Endpoints
    VITE_API_BASE_URL: 'https://api.gamegains.com',
    VITE_WS_URL: 'wss://ws.gamegains.com',
    
    // Security Configuration
    VITE_ENABLE_SECURITY_FEATURES: 'true',
    VITE_RATE_LIMIT_ENABLED: 'true',
    VITE_AUDIT_LOGGING: 'true',
    
    // Analytics & Monitoring
    VITE_ANALYTICS_ID: 'YOUR_ANALYTICS_ID',
    VITE_SENTRY_DSN: 'YOUR_SENTRY_DSN',
    
    // Feature Flags
    VITE_ENABLE_TRADING: 'true',
    VITE_ENABLE_VAULTS: 'true',
    VITE_ENABLE_STREAMER_BETTING: 'true',
    VITE_ENABLE_LEADERBOARDS: 'true',
  },
  
  // Security Headers
  headers: {
    '/*': {
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'X-XSS-Protection': '1; mode=block',
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
      'Content-Security-Policy': `
        default-src 'self';
        script-src 'self' 'unsafe-inline' 'unsafe-eval' *.vercel.app;
        style-src 'self' 'unsafe-inline';
        img-src 'self' data: blob: *.gravatar.com;
        font-src 'self' data:;
        connect-src 'self' *.solana.com *.infura.io wss://*.gamegains.com;
        worker-src 'self' blob:;
        frame-ancestors 'none';
        base-uri 'self';
        form-action 'self';
      `.replace(/\s+/g, ' ').trim(),
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    }
  },
  
  // CDN & Performance
  cdn: {
    enabled: true,
    regions: ['us-east-1', 'us-west-2', 'eu-west-1', 'ap-southeast-1'],
    caching: {
      static: '31536000', // 1 year
      dynamic: '3600',    // 1 hour
      api: '60'           // 1 minute
    }
  },
  
  // Monitoring & Alerts
  monitoring: {
    uptime: {
      enabled: true,
      endpoints: [
        '/health',
        '/api/status',
        '/games/dice',
        '/trading'
      ],
      interval: '60s',
      timeout: '10s'
    },
    performance: {
      enabled: true,
      thresholds: {
        loadTime: 3000,   // 3 seconds
        ttfb: 500,        // 500ms
        cls: 0.1,         // Cumulative Layout Shift
        fcp: 1500         // First Contentful Paint
      }
    }
  }
};

// Vercel Configuration
export const vercelConfig = {
  "version": 2,
  "builds": [
    {
      "src": "package.json",
      "use": "@vercel/static-build",
      "config": {
        "distDir": "dist"
      }
    }
  ],
  "routes": [
    {
      "src": "/api/(.*)",
      "dest": "/api/$1"
    },
    {
      "src": "/(.*)",
      "dest": "/index.html"
    }
  ],
  "headers": [
    {
      "source": "/(.*)",
      "headers": Object.entries(deployConfig.headers['/*']).map(([key, value]) => ({
        "key": key,
        "value": value
      }))
    }
  ],
  "env": deployConfig.envVars
};

// Netlify Configuration
export const netlifyConfig = {
  "build": {
    "command": "npm run build",
    "publish": "dist"
  },
  "redirects": [
    {
      "from": "/api/*",
      "to": "/.netlify/functions/:splat",
      "status": 200
    },
    {
      "from": "/*",
      "to": "/index.html",
      "status": 200
    }
  ],
  "headers": [
    {
      "for": "/*",
      "values": deployConfig.headers['/*']
    }
  ]
};

export default deployConfig;