#!/bin/bash

# GameGains Local Development Setup Script
# Sets up the development environment

set -e

echo "🚀 GameGains Local Development Setup"
echo "===================================="

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    case $1 in
        "SUCCESS") echo -e "${GREEN}✅ $2${NC}" ;;
        "ERROR") echo -e "${RED}❌ $2${NC}" ;;
        "WARNING") echo -e "${YELLOW}⚠️ $2${NC}" ;;
        "INFO") echo -e "${BLUE}ℹ️ $2${NC}" ;;
    esac
}

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to generate random string
generate_secret() {
    openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | xxd -p -c 32
}

# Check prerequisites
check_prerequisites() {
    print_status "INFO" "Checking prerequisites..."
    
    # Check Node.js
    if command_exists node; then
        node_version=$(node --version)
        print_status "SUCCESS" "Node.js found: $node_version"
    else
        print_status "ERROR" "Node.js is required but not found"
        echo "Please install Node.js 18+ from https://nodejs.org/"
        exit 1
    fi
    
    # Check npm
    if command_exists npm; then
        npm_version=$(npm --version)
        print_status "SUCCESS" "npm found: $npm_version"
    else
        print_status "ERROR" "npm is required but not found"
        exit 1
    fi
    
    # Check Docker (optional)
    if command_exists docker; then
        docker_version=$(docker --version)
        print_status "SUCCESS" "Docker found: $docker_version"
    else
        print_status "WARNING" "Docker not found - some features may be limited"
    fi
    
    # Check git
    if command_exists git; then
        git_version=$(git --version)
        print_status "SUCCESS" "Git found: $git_version"
    else
        print_status "WARNING" "Git not found - version control features disabled"
    fi
}

# Install dependencies
install_dependencies() {
    print_status "INFO" "Installing dependencies..."
    
    # Install backend dependencies
    cd "$(dirname "$0")/.."
    
    if [ -f "package.json" ]; then
        print_status "INFO" "Installing backend dependencies..."
        npm install
        print_status "SUCCESS" "Backend dependencies installed"
    else
        print_status "ERROR" "package.json not found"
        exit 1
    fi
    
    # Install frontend dependencies
    if [ -d "../" ]; then
        cd "../"
        if [ -f "package.json" ]; then
            print_status "INFO" "Installing frontend dependencies..."
            npm install
            print_status "SUCCESS" "Frontend dependencies installed"
        fi
    fi
}

# Setup environment file
setup_environment() {
    print_status "INFO" "Setting up environment configuration..."
    
    cd "$(dirname "$0")/.."
    
    if [ ! -f ".env" ]; then
        if [ -f ".env.example" ]; then
            cp .env.example .env
            print_status "SUCCESS" "Created .env from .env.example"
            
            # Generate secrets
            jwt_secret=$(generate_secret)
            refresh_secret=$(generate_secret)
            encryption_key=$(generate_secret)
            aes_key=$(generate_secret)
            
            # Update .env with generated secrets
            if command_exists sed; then
                sed -i.bak "s/your_super_secret_jwt_key_change_this_in_production/$jwt_secret/" .env
                sed -i.bak "s/your_super_secret_refresh_key_change_this_in_production/$refresh_secret/" .env
                sed -i.bak "s/your_32_character_encryption_key_here/$encryption_key/" .env
                sed -i.bak "s/your_aes_256_key_here_32_characters/$aes_key/" .env
                rm .env.bak 2>/dev/null || true
                print_status "SUCCESS" "Generated security secrets"
            fi
            
            print_status "WARNING" "Please configure remaining values in .env file:"
            echo "  • SOLANA_AUTHORITY_PRIVATE_KEY"
            echo "  • SHADOW_DRIVE_STORAGE_ACCOUNT"
            echo "  • CHAINLINK_VRF_SUBSCRIPTION_ID"
            echo "  • And other service-specific keys"
            
        else
            print_status "ERROR" ".env.example not found"
            exit 1
        fi
    else
        print_status "INFO" ".env file already exists"
    fi
}

# Create development directories
create_directories() {
    print_status "INFO" "Creating development directories..."
    
    cd "$(dirname "$0")/.."
    
    # Create log directories
    mkdir -p logs/{audit,websocket,error}
    mkdir -p logs/daily-rotate
    
    # Create temp directories
    mkdir -p temp/{uploads,cache}
    
    # Create test directories
    mkdir -p tests/{unit,integration,e2e}
    
    print_status "SUCCESS" "Development directories created"
}

# Setup development database/storage
setup_storage() {
    print_status "INFO" "Setting up development storage..."
    
    # For development, we'll use local file-based storage simulation
    cd "$(dirname "$0")/.."
    
    mkdir -p data/{shadow-drive-sim,cache,session}
    mkdir -p data/blockchain-sim/{accounts,transactions,blocks}
    
    print_status "SUCCESS" "Development storage directories created"
    print_status "INFO" "Using simulated storage for development"
}

# Generate development certificates (for HTTPS)
generate_dev_certs() {
    print_status "INFO" "Generating development certificates..."
    
    cd "$(dirname "$0")/.."
    mkdir -p certs
    
    if command_exists openssl; then
        if [ ! -f "certs/dev-cert.pem" ]; then
            openssl req -x509 -newkey rsa:4096 -keyout certs/dev-key.pem -out certs/dev-cert.pem -days 365 -nodes \
                -subj "/C=US/ST=Dev/L=Local/O=GameGains/CN=localhost" 2>/dev/null
            print_status "SUCCESS" "Development certificates generated"
        else
            print_status "INFO" "Development certificates already exist"
        fi
    else
        print_status "WARNING" "OpenSSL not found - HTTPS certificates not generated"
    fi
}

# Setup development tools
setup_dev_tools() {
    print_status "INFO" "Setting up development tools..."
    
    cd "$(dirname "$0")/.."
    
    # Create useful scripts
    cat > scripts/dev-start.sh << 'EOF'
#!/bin/bash
echo "🚀 Starting GameGains Development Environment"
echo "Backend: http://localhost:8080"
echo "WebSocket: ws://localhost:8081"
echo "Frontend: http://localhost:3000"
echo ""

# Start backend in development mode
npm run dev
EOF
    
    cat > scripts/dev-test.sh << 'EOF'
#!/bin/bash
echo "🧪 Running GameGains Tests"
npm run test
npm run lint
npm run typecheck
EOF
    
    cat > scripts/dev-reset.sh << 'EOF'
#!/bin/bash
echo "🔄 Resetting Development Environment"
rm -rf node_modules package-lock.json
rm -rf data/cache/* data/session/*
npm install
echo "✅ Environment reset complete"
EOF
    
    chmod +x scripts/dev-*.sh scripts/test-local.sh scripts/setup-local.sh
    
    print_status "SUCCESS" "Development scripts created"
}

# Setup VS Code configuration
setup_vscode() {
    print_status "INFO" "Setting up VS Code configuration..."
    
    cd "$(dirname "$0")/.."
    mkdir -p .vscode
    
    # VS Code settings
    cat > .vscode/settings.json << 'EOF'
{
  "typescript.preferences.includePackageJsonAutoImports": "auto",
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.codeActionsOnSave": {
    "source.fixAll.eslint": true
  },
  "files.exclude": {
    "**/node_modules": true,
    "**/dist": true,
    "**/.git": true,
    "**/logs": true,
    "**/temp": true
  },
  "search.exclude": {
    "**/node_modules": true,
    "**/dist": true,
    "**/logs": true
  }
}
EOF

    # VS Code launch configuration
    cat > .vscode/launch.json << 'EOF'
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Debug Backend",
      "type": "node",
      "request": "launch",
      "program": "${workspaceFolder}/backend/src/server.ts",
      "outFiles": ["${workspaceFolder}/backend/dist/**/*.js"],
      "runtimeArgs": ["-r", "ts-node/register"],
      "env": {
        "NODE_ENV": "development"
      },
      "console": "integratedTerminal",
      "skipFiles": ["<node_internals>/**"]
    },
    {
      "name": "Debug WebSocket Server",
      "type": "node",
      "request": "launch",
      "program": "${workspaceFolder}/backend/src/websocket-server.ts",
      "outFiles": ["${workspaceFolder}/backend/dist/**/*.js"],
      "runtimeArgs": ["-r", "ts-node/register"],
      "env": {
        "NODE_ENV": "development"
      },
      "console": "integratedTerminal",
      "skipFiles": ["<node_internals>/**"]
    }
  ]
}
EOF

    # VS Code tasks
    cat > .vscode/tasks.json << 'EOF'
{
  "version": "2.0.0",
  "tasks": [
    {
      "label": "Build Backend",
      "type": "npm",
      "script": "build",
      "path": "backend/",
      "group": "build",
      "presentation": {
        "echo": true,
        "reveal": "always",
        "focus": false,
        "panel": "shared"
      }
    },
    {
      "label": "Start Development",
      "type": "shell",
      "command": "./scripts/dev-start.sh",
      "group": "build",
      "presentation": {
        "echo": true,
        "reveal": "always",
        "focus": false,
        "panel": "shared"
      }
    },
    {
      "label": "Run Tests",
      "type": "shell",
      "command": "./scripts/dev-test.sh",
      "group": "test",
      "presentation": {
        "echo": true,
        "reveal": "always",
        "focus": false,
        "panel": "shared"
      }
    }
  ]
}
EOF

    print_status "SUCCESS" "VS Code configuration created"
}

# Create README for development
create_dev_readme() {
    print_status "INFO" "Creating development documentation..."
    
    cd "$(dirname "$0")/.."
    
    cat > DEVELOPMENT.md << 'EOF'
# GameGains Development Guide

## Quick Start

1. **Setup Environment**
   ```bash
   ./scripts/setup-local.sh
   ```

2. **Configure Environment**
   ```bash
   # Edit .env file with your settings
   vim .env
   ```

3. **Start Development**
   ```bash
   ./scripts/dev-start.sh
   ```

4. **Run Tests**
   ```bash
   ./scripts/test-local.sh
   ```

## Available Scripts

- `npm run dev` - Start backend in development mode
- `npm run build` - Build for production
- `npm run test` - Run test suite
- `npm run lint` - Run ESLint
- `npm run typecheck` - Run TypeScript checks

## Development URLs

- **Backend API**: http://localhost:8080
- **WebSocket**: ws://localhost:8081
- **Frontend**: http://localhost:3000
- **Health Check**: http://localhost:8080/health

## Project Structure

```
backend/
├── src/
│   ├── services/          # Core business logic
│   ├── routes/           # API endpoints
│   ├── middleware/       # Express middleware
│   ├── types/           # TypeScript definitions
│   └── server.ts        # Main server entry
├── scripts/             # Development scripts
├── logs/               # Application logs
├── certs/              # Development certificates
└── data/               # Development data storage
```

## Configuration

### Required Environment Variables

- `SOLANA_AUTHORITY_PRIVATE_KEY` - Base64 encoded Solana private key
- `SHADOW_DRIVE_STORAGE_ACCOUNT` - Shadow Drive account ID
- `JWT_SECRET` - JWT signing secret
- `ENCRYPTION_KEY` - Data encryption key

### Optional Configuration

- `NODE_ENV` - Environment (development/production)
- `PORT` - API server port (default: 8080)
- `WS_PORT` - WebSocket server port (default: 8081)
- `LOG_LEVEL` - Logging level (debug/info/warn/error)

## Testing

### Unit Tests
```bash
npm run test
```

### Integration Tests
```bash
./scripts/test-local.sh
```

### Manual Testing
1. Start development server
2. Open http://localhost:8080/health
3. Check WebSocket at ws://localhost:8081/ws

## Troubleshooting

### Common Issues

1. **Port Already in Use**
   ```bash
   lsof -ti:8080 | xargs kill -9
   ```

2. **Missing Dependencies**
   ```bash
   rm -rf node_modules package-lock.json
   npm install
   ```

3. **Environment Configuration**
   - Check .env file exists
   - Verify all required variables are set
   - Ensure secrets are properly generated

### Logs Location

- Application logs: `logs/`
- Error logs: `logs/error/`
- Audit logs: `logs/audit/`
- WebSocket logs: `logs/websocket/`

## Contributing

1. Create feature branch
2. Make changes
3. Run tests: `./scripts/test-local.sh`
4. Submit pull request

## Production Deployment

See `DEPLOYMENT_GUIDE.md` for production deployment instructions.
EOF

    print_status "SUCCESS" "Development documentation created"
}

# Main setup function
main() {
    print_status "INFO" "Starting GameGains development setup..."
    echo ""
    
    check_prerequisites
    echo ""
    
    install_dependencies
    echo ""
    
    setup_environment
    echo ""
    
    create_directories
    echo ""
    
    setup_storage
    echo ""
    
    generate_dev_certs
    echo ""
    
    setup_dev_tools
    echo ""
    
    setup_vscode
    echo ""
    
    create_dev_readme
    echo ""
    
    print_status "SUCCESS" "Development environment setup complete!"
    echo ""
    
    print_status "INFO" "Next steps:"
    echo "1. Configure .env file with your settings"
    echo "2. Run './scripts/dev-start.sh' to start development"
    echo "3. Run './scripts/test-local.sh' to test the setup"
    echo "4. Open http://localhost:8080/health to verify"
    echo ""
    
    print_status "INFO" "Happy coding! 🚀"
}

# Run setup
main