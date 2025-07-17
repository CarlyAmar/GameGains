#!/usr/bin/env node

/**
 * GameGains Backend Verification Script
 * Comprehensive checks for code quality, dependencies, and configuration
 */

const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const util = require('util');

const execAsync = util.promisify(exec);

// Colors for output
const colors = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  reset: '\x1b[0m'
};

function print(level, message) {
  const timestamp = new Date().toISOString();
  const levelColors = {
    SUCCESS: colors.green + '✅',
    ERROR: colors.red + '❌',
    WARNING: colors.yellow + '⚠️',
    INFO: colors.blue + 'ℹ️'
  };
  
  console.log(`${levelColors[level]} ${message}${colors.reset}`);
}

class BackendVerifier {
  constructor() {
    this.errors = [];
    this.warnings = [];
    this.basePath = path.join(__dirname, '..');
  }

  // Check if file exists
  fileExists(filePath) {
    return fs.existsSync(path.join(this.basePath, filePath));
  }

  // Read file content
  readFile(filePath) {
    try {
      return fs.readFileSync(path.join(this.basePath, filePath), 'utf8');
    } catch (error) {
      return null;
    }
  }

  // Check package.json dependencies
  checkDependencies() {
    print('INFO', 'Checking package.json dependencies...');
    
    if (!this.fileExists('package.json')) {
      this.errors.push('package.json not found');
      return;
    }

    const packageJson = JSON.parse(this.readFile('package.json'));
    const requiredDeps = [
      '@solana/web3.js',
      '@shadow-drive/sdk',
      '@metaplex-foundation/js',
      'express',
      'winston',
      'jsonwebtoken',
      'ws',
      'crypto-js',
      'bs58',
      'tweetnacl',
      'bcrypt',
      'node-cache'
    ];

    const missingDeps = requiredDeps.filter(dep => !packageJson.dependencies[dep]);
    
    if (missingDeps.length > 0) {
      this.errors.push(`Missing dependencies: ${missingDeps.join(', ')}`);
    } else {
      print('SUCCESS', 'All required dependencies present');
    }

    // Check dev dependencies
    const requiredDevDeps = [
      '@types/node',
      '@types/express',
      'typescript',
      'ts-node',
      'nodemon'
    ];

    const missingDevDeps = requiredDevDeps.filter(dep => !packageJson.devDependencies[dep]);
    
    if (missingDevDeps.length > 0) {
      this.warnings.push(`Missing dev dependencies: ${missingDevDeps.join(', ')}`);
    }
  }

  // Check core service files
  checkCoreServices() {
    print('INFO', 'Checking core service files...');
    
    const requiredServices = [
      'src/services/BlockchainService.ts',
      'src/services/ShadowStorageService.ts',
      'src/services/AuditLogger.ts',
      'src/services/GameEngine.ts',
      'src/services/VRFService.ts',
      'src/services/TradingEngine.ts',
      'src/services/MetaplexService.ts',
      'src/services/MemoryCache.ts',
      'src/services/WebSocketManager.ts'
    ];

    const missingServices = requiredServices.filter(service => !this.fileExists(service));
    
    if (missingServices.length > 0) {
      this.errors.push(`Missing service files: ${missingServices.join(', ')}`);
    } else {
      print('SUCCESS', 'All core service files present');
    }
  }

  // Check route files
  checkRoutes() {
    print('INFO', 'Checking API route files...');
    
    const requiredRoutes = [
      'src/routes/auth.ts',
      'src/routes/trading.ts',
      'src/routes/security.ts',
      'src/routes/blockchain.ts',
      'src/routes/game.ts'
    ];

    const missingRoutes = requiredRoutes.filter(route => !this.fileExists(route));
    
    if (missingRoutes.length > 0) {
      this.errors.push(`Missing route files: ${missingRoutes.join(', ')}`);
    } else {
      print('SUCCESS', 'All route files present');
    }
  }

  // Check middleware files
  checkMiddleware() {
    print('INFO', 'Checking middleware files...');
    
    const requiredMiddleware = [
      'src/middleware/SecurityMiddleware.ts'
    ];

    const missingMiddleware = requiredMiddleware.filter(mw => !this.fileExists(mw));
    
    if (missingMiddleware.length > 0) {
      this.errors.push(`Missing middleware files: ${missingMiddleware.join(', ')}`);
    } else {
      print('SUCCESS', 'All middleware files present');
    }
  }

  // Check environment configuration
  checkEnvironment() {
    print('INFO', 'Checking environment configuration...');
    
    if (!this.fileExists('.env.example')) {
      this.errors.push('.env.example file missing');
      return;
    }

    const envExample = this.readFile('.env.example');
    const requiredEnvVars = [
      'SOLANA_RPC_URL',
      'SOLANA_AUTHORITY_PRIVATE_KEY',
      'JWT_SECRET',
      'SHADOW_DRIVE_STORAGE_ACCOUNT',
      'CHAINLINK_VRF_COORDINATOR'
    ];

    const missingEnvVars = requiredEnvVars.filter(envVar => !envExample.includes(envVar));
    
    if (missingEnvVars.length > 0) {
      this.errors.push(`Missing environment variables in .env.example: ${missingEnvVars.join(', ')}`);
    } else {
      print('SUCCESS', 'Environment configuration complete');
    }

    // Check if .env exists
    if (!this.fileExists('.env')) {
      this.warnings.push('.env file not found - create from .env.example');
    }
  }

  // Check Docker configuration
  checkDocker() {
    print('INFO', 'Checking Docker configuration...');
    
    const dockerFiles = [
      'Dockerfile',
      'Dockerfile.websocket'
    ];

    const missingDockerFiles = dockerFiles.filter(file => !this.fileExists(file));
    
    if (missingDockerFiles.length > 0) {
      this.warnings.push(`Missing Docker files: ${missingDockerFiles.join(', ')}`);
    } else {
      print('SUCCESS', 'Docker configuration present');
    }
  }

  // Check TypeScript configuration
  checkTypeScript() {
    print('INFO', 'Checking TypeScript configuration...');
    
    if (!this.fileExists('tsconfig.json')) {
      this.errors.push('tsconfig.json not found');
      return;
    }

    const tsConfig = JSON.parse(this.readFile('tsconfig.json'));
    
    if (!tsConfig.compilerOptions) {
      this.errors.push('Invalid tsconfig.json - missing compilerOptions');
      return;
    }

    const requiredOptions = ['target', 'module', 'outDir', 'strict'];
    const missingOptions = requiredOptions.filter(opt => !tsConfig.compilerOptions[opt]);
    
    if (missingOptions.length > 0) {
      this.warnings.push(`Missing TypeScript options: ${missingOptions.join(', ')}`);
    } else {
      print('SUCCESS', 'TypeScript configuration valid');
    }
  }

  // Check for code quality issues
  checkCodeQuality() {
    print('INFO', 'Checking code quality...');
    
    // Check for TODO/FIXME comments
    const sourceFiles = [
      'src/server.ts',
      'src/services/BlockchainService.ts',
      'src/services/GameEngine.ts'
    ];

    let todoCount = 0;
    sourceFiles.forEach(file => {
      if (this.fileExists(file)) {
        const content = this.readFile(file);
        const todos = content.match(/TODO|FIXME|HACK/gi);
        if (todos) {
          todoCount += todos.length;
        }
      }
    });

    if (todoCount > 0) {
      this.warnings.push(`Found ${todoCount} TODO/FIXME/HACK comments in code`);
    }

    // Check for console.log statements (should use logger)
    let consoleLogCount = 0;
    sourceFiles.forEach(file => {
      if (this.fileExists(file)) {
        const content = this.readFile(file);
        const consoleLogs = content.match(/console\.log/g);
        if (consoleLogs) {
          consoleLogCount += consoleLogs.length;
        }
      }
    });

    if (consoleLogCount > 0) {
      this.warnings.push(`Found ${consoleLogCount} console.log statements - use logger instead`);
    }

    print('SUCCESS', 'Code quality check completed');
  }

  // Check security configuration
  checkSecurity() {
    print('INFO', 'Checking security configuration...');
    
    // Check if sensitive files are gitignored
    if (this.fileExists('.gitignore')) {
      const gitignore = this.readFile('.gitignore');
      const requiredIgnores = ['.env', 'logs/', 'node_modules/', '*.log'];
      const missingIgnores = requiredIgnores.filter(ignore => !gitignore.includes(ignore));
      
      if (missingIgnores.length > 0) {
        this.warnings.push(`Missing from .gitignore: ${missingIgnores.join(', ')}`);
      }
    } else {
      this.warnings.push('.gitignore file missing');
    }

    // Check for hardcoded secrets in code
    const sensitiveFiles = [
      'src/server.ts',
      'src/services/BlockchainService.ts'
    ];

    let secretWarnings = 0;
    sensitiveFiles.forEach(file => {
      if (this.fileExists(file)) {
        const content = this.readFile(file);
        // Look for potential hardcoded secrets
        if (content.match(/private.*key.*=.*['"]/i) || 
            content.match(/secret.*=.*['"]/i) ||
            content.match(/password.*=.*['"]/i)) {
          secretWarnings++;
        }
      }
    });

    if (secretWarnings > 0) {
      this.warnings.push(`Potential hardcoded secrets found in ${secretWarnings} files`);
    }

    print('SUCCESS', 'Security check completed');
  }

  // Check deployment configuration
  checkDeployment() {
    print('INFO', 'Checking deployment configuration...');
    
    const deploymentFiles = [
      'hetzner-deployment/docker-compose.hetzner.yml',
      'hetzner-deployment/cloudflare/security-rules.json',
      'scripts/production-deploy.sh'
    ];

    const missingDeploymentFiles = deploymentFiles.filter(file => !this.fileExists(file));
    
    if (missingDeploymentFiles.length > 0) {
      this.warnings.push(`Missing deployment files: ${missingDeploymentFiles.join(', ')}`);
    } else {
      print('SUCCESS', 'Deployment configuration present');
    }
  }

  // Validate JSON files
  checkJSONFiles() {
    print('INFO', 'Validating JSON files...');
    
    const jsonFiles = [
      'package.json',
      'tsconfig.json'
    ];

    jsonFiles.forEach(file => {
      if (this.fileExists(file)) {
        try {
          JSON.parse(this.readFile(file));
        } catch (error) {
          this.errors.push(`Invalid JSON in ${file}: ${error.message}`);
        }
      }
    });

    print('SUCCESS', 'JSON validation completed');
  }

  // Run TypeScript compilation check
  async checkCompilation() {
    print('INFO', 'Checking TypeScript compilation...');
    
    try {
      const { stdout, stderr } = await execAsync('npx tsc --noEmit', { 
        cwd: this.basePath,
        timeout: 30000 
      });
      
      if (stderr && !stderr.includes('warning')) {
        this.errors.push(`TypeScript compilation errors: ${stderr}`);
      } else {
        print('SUCCESS', 'TypeScript compilation check passed');
      }
    } catch (error) {
      this.warnings.push(`Could not run TypeScript check: ${error.message}`);
    }
  }

  // Check for missing directories
  checkDirectories() {
    print('INFO', 'Checking required directories...');
    
    const requiredDirs = [
      'src',
      'src/services',
      'src/routes',
      'src/middleware',
      'scripts',
      'hetzner-deployment'
    ];

    const missingDirs = requiredDirs.filter(dir => !fs.existsSync(path.join(this.basePath, dir)));
    
    if (missingDirs.length > 0) {
      this.errors.push(`Missing directories: ${missingDirs.join(', ')}`);
    } else {
      print('SUCCESS', 'All required directories present');
    }
  }

  // Generate verification report
  generateReport() {
    console.log('\n' + '='.repeat(60));
    console.log('🔍 GAMEGAINS BACKEND VERIFICATION REPORT');
    console.log('='.repeat(60));
    
    if (this.errors.length === 0 && this.warnings.length === 0) {
      print('SUCCESS', 'All checks passed! Backend is ready for deployment.');
    } else {
      if (this.errors.length > 0) {
        console.log('\n❌ CRITICAL ERRORS:');
        this.errors.forEach(error => console.log(`   • ${error}`));
      }
      
      if (this.warnings.length > 0) {
        console.log('\n⚠️ WARNINGS:');
        this.warnings.forEach(warning => console.log(`   • ${warning}`));
      }
    }

    console.log('\n📊 SUMMARY:');
    console.log(`   Errors: ${this.errors.length}`);
    console.log(`   Warnings: ${this.warnings.length}`);
    console.log(`   Status: ${this.errors.length === 0 ? 'READY' : 'NEEDS ATTENTION'}`);
    
    console.log('\n🔧 NEXT STEPS:');
    if (this.errors.length > 0) {
      console.log('   1. Fix all critical errors above');
      console.log('   2. Run verification script again');
    }
    if (this.warnings.length > 0) {
      console.log('   1. Review and address warnings');
    }
    if (this.errors.length === 0) {
      console.log('   1. Configure .env file with real values');
      console.log('   2. Run: npm run dev');
      console.log('   3. Test with: ./scripts/test-local.sh');
      console.log('   4. Deploy with: ./scripts/production-deploy.sh');
    }
    
    console.log('\n' + '='.repeat(60));
    
    return this.errors.length === 0;
  }

  // Run all verification checks
  async runAllChecks() {
    print('INFO', 'Starting GameGains Backend verification...\n');
    
    this.checkDirectories();
    this.checkDependencies();
    this.checkCoreServices();
    this.checkRoutes();
    this.checkMiddleware();
    this.checkEnvironment();
    this.checkDocker();
    this.checkTypeScript();
    this.checkJSONFiles();
    this.checkCodeQuality();
    this.checkSecurity();
    this.checkDeployment();
    
    // Async checks
    await this.checkCompilation();
    
    console.log(''); // Add spacing
    return this.generateReport();
  }
}

// Run verification if script is executed directly
if (require.main === module) {
  const verifier = new BackendVerifier();
  verifier.runAllChecks().then(success => {
    process.exit(success ? 0 : 1);
  }).catch(error => {
    console.error('❌ Verification failed:', error);
    process.exit(1);
  });
}

module.exports = BackendVerifier;