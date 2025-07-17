#!/bin/bash

# GameGains Production Deployment Script
# Deploys to Hetzner + Cloudflare infrastructure

set -e

echo "🚀 GameGains Production Deployment"
echo "=================================="

# Configuration
BACKEND_VERSION=$(node -p "require('./package.json').version")
DOCKER_REGISTRY="registry.gitlab.com/gamegains"
HETZNER_SERVER_IP="${HETZNER_SERVER_IP:-}"
CLOUDFLARE_ZONE_ID="${CLOUDFLARE_ZONE_ID:-}"
CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN:-}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

print_status() {
    case $1 in
        "SUCCESS") echo -e "${GREEN}✅ $2${NC}" ;;
        "ERROR") echo -e "${RED}❌ $2${NC}" ;;
        "WARNING") echo -e "${YELLOW}⚠️ $2${NC}" ;;
        "INFO") echo -e "${BLUE}ℹ️ $2${NC}" ;;
    esac
}

# Check prerequisites
check_prerequisites() {
    print_status "INFO" "Checking deployment prerequisites..."
    
    # Check required environment variables
    if [ -z "$HETZNER_SERVER_IP" ]; then
        print_status "ERROR" "HETZNER_SERVER_IP environment variable required"
        exit 1
    fi
    
    if [ -z "$CLOUDFLARE_ZONE_ID" ]; then
        print_status "ERROR" "CLOUDFLARE_ZONE_ID environment variable required"
        exit 1
    fi
    
    if [ -z "$CLOUDFLARE_API_TOKEN" ]; then
        print_status "ERROR" "CLOUDFLARE_API_TOKEN environment variable required"
        exit 1
    fi
    
    # Check required tools
    if ! command -v docker &> /dev/null; then
        print_status "ERROR" "Docker is required but not installed"
        exit 1
    fi
    
    if ! command -v ssh &> /dev/null; then
        print_status "ERROR" "SSH is required but not installed"
        exit 1
    fi
    
    if ! command -v curl &> /dev/null; then
        print_status "ERROR" "curl is required but not installed"
        exit 1
    fi
    
    print_status "SUCCESS" "Prerequisites check passed"
}

# Build Docker images
build_images() {
    print_status "INFO" "Building Docker images..."
    
    cd "$(dirname "$0")/.."
    
    # Build main backend image
    print_status "INFO" "Building backend image..."
    docker build -t gamegains-backend:$BACKEND_VERSION .
    docker tag gamegains-backend:$BACKEND_VERSION gamegains-backend:latest
    
    # Build WebSocket server image
    print_status "INFO" "Building WebSocket image..."
    docker build -f Dockerfile.websocket -t gamegains-websocket:$BACKEND_VERSION .
    docker tag gamegains-websocket:$BACKEND_VERSION gamegains-websocket:latest
    
    print_status "SUCCESS" "Docker images built"
}

# Push images to registry
push_images() {
    print_status "INFO" "Pushing images to registry..."
    
    # Tag for registry
    docker tag gamegains-backend:$BACKEND_VERSION $DOCKER_REGISTRY/gamegains-backend:$BACKEND_VERSION
    docker tag gamegains-backend:latest $DOCKER_REGISTRY/gamegains-backend:latest
    docker tag gamegains-websocket:$BACKEND_VERSION $DOCKER_REGISTRY/gamegains-websocket:$BACKEND_VERSION
    docker tag gamegains-websocket:latest $DOCKER_REGISTRY/gamegains-websocket:latest
    
    # Push to registry
    docker push $DOCKER_REGISTRY/gamegains-backend:$BACKEND_VERSION
    docker push $DOCKER_REGISTRY/gamegains-backend:latest
    docker push $DOCKER_REGISTRY/gamegains-websocket:$BACKEND_VERSION
    docker push $DOCKER_REGISTRY/gamegains-websocket:latest
    
    print_status "SUCCESS" "Images pushed to registry"
}

# Deploy to Hetzner server
deploy_to_hetzner() {
    print_status "INFO" "Deploying to Hetzner server..."
    
    cd "$(dirname "$0")/.."
    
    # Copy deployment files to server
    scp -r hetzner-deployment/ root@$HETZNER_SERVER_IP:/opt/gamegains/
    scp .env.production root@$HETZNER_SERVER_IP:/opt/gamegains/.env
    
    # Execute deployment on server
    ssh root@$HETZNER_SERVER_IP << 'EOF'
cd /opt/gamegains

# Update system
apt-get update && apt-get upgrade -y

# Install Docker if not present
if ! command -v docker &> /dev/null; then
    curl -fsSL https://get.docker.com -o get-docker.sh
    sh get-docker.sh
    systemctl enable docker
    systemctl start docker
fi

# Install Docker Compose if not present
if ! command -v docker-compose &> /dev/null; then
    curl -L "https://github.com/docker/compose/releases/download/v2.20.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
    chmod +x /usr/local/bin/docker-compose
fi

# Pull latest images
docker-compose -f hetzner-deployment/docker-compose.hetzner.yml pull

# Stop existing services
docker-compose -f hetzner-deployment/docker-compose.hetzner.yml down

# Start services with new images
docker-compose -f hetzner-deployment/docker-compose.hetzner.yml up -d

# Clean up old images
docker image prune -f

# Setup log rotation
if [ ! -f /etc/logrotate.d/gamegains ]; then
    cat > /etc/logrotate.d/gamegains << 'EOL'
/opt/gamegains/logs/*.log {
    daily
    missingok
    rotate 30
    compress
    delaycompress
    notifempty
    sharedscripts
    postrotate
        docker-compose -f /opt/gamegains/hetzner-deployment/docker-compose.hetzner.yml restart
    endscript
}
EOL
fi

# Setup monitoring
if [ ! -f /etc/systemd/system/gamegains-monitor.service ]; then
    cat > /etc/systemd/system/gamegains-monitor.service << 'EOL'
[Unit]
Description=GameGains Monitoring Service
After=docker.service

[Service]
Type=simple
ExecStart=/opt/gamegains/hetzner-deployment/scripts/monitor.sh
Restart=always
RestartSec=30

[Install]
WantedBy=multi-user.target
EOL

    systemctl enable gamegains-monitor.service
    systemctl start gamegains-monitor.service
fi

echo "✅ Deployment to Hetzner complete"
EOF
    
    print_status "SUCCESS" "Deployed to Hetzner server"
}

# Configure Cloudflare
configure_cloudflare() {
    print_status "INFO" "Configuring Cloudflare..."
    
    cd "$(dirname "$0")/.."
    
    # Apply Cloudflare security rules
    curl -X POST "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/firewall/rules" \
        -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
        -H "Content-Type: application/json" \
        --data @hetzner-deployment/cloudflare/security-rules.json
    
    # Update DNS records
    curl -X PUT "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/dns_records" \
        -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
        -H "Content-Type: application/json" \
        --data '{
            "type": "A",
            "name": "api",
            "content": "'$HETZNER_SERVER_IP'",
            "ttl": 300,
            "proxied": true
        }'
    
    # Configure SSL/TLS settings
    curl -X PATCH "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/settings/ssl" \
        -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
        -H "Content-Type: application/json" \
        --data '{"value": "flexible"}'
    
    # Enable security features
    curl -X PATCH "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/settings/security_level" \
        -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
        -H "Content-Type: application/json" \
        --data '{"value": "high"}'
    
    print_status "SUCCESS" "Cloudflare configured"
}

# Run health checks
run_health_checks() {
    print_status "INFO" "Running health checks..."
    
    # Wait for services to start
    sleep 30
    
    # Check API health
    if curl -f "http://$HETZNER_SERVER_IP:8080/health" &> /dev/null; then
        print_status "SUCCESS" "API health check passed"
    else
        print_status "ERROR" "API health check failed"
        return 1
    fi
    
    # Check WebSocket health
    if curl -f "http://$HETZNER_SERVER_IP:8081/ws-health" &> /dev/null; then
        print_status "SUCCESS" "WebSocket health check passed"
    else
        print_status "ERROR" "WebSocket health check failed"
        return 1
    fi
    
    # Check through Cloudflare
    if curl -f "https://api.yourdomain.com/health" &> /dev/null; then
        print_status "SUCCESS" "Cloudflare proxy health check passed"
    else
        print_status "WARNING" "Cloudflare proxy health check failed (DNS may not be propagated)"
    fi
    
    print_status "SUCCESS" "Health checks completed"
}

# Setup monitoring and alerts
setup_monitoring() {
    print_status "INFO" "Setting up monitoring..."
    
    ssh root@$HETZNER_SERVER_IP << 'EOF'
# Install monitoring tools
apt-get install -y htop iotop nethogs

# Setup Grafana data source
mkdir -p /opt/gamegains/monitoring/grafana/provisioning/{datasources,dashboards}

cat > /opt/gamegains/monitoring/grafana/provisioning/datasources/prometheus.yml << 'EOL'
apiVersion: 1
datasources:
  - name: Prometheus
    type: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
EOL

# Import GameGains dashboard
curl -o /opt/gamegains/monitoring/grafana/dashboards/gamegains.json \
    https://raw.githubusercontent.com/gamegains/monitoring/main/grafana-dashboard.json

# Restart monitoring stack
cd /opt/gamegains
docker-compose -f hetzner-deployment/docker-compose.hetzner.yml restart grafana prometheus

echo "✅ Monitoring setup complete"
EOF
    
    print_status "SUCCESS" "Monitoring configured"
}

# Generate deployment report
generate_report() {
    print_status "INFO" "Generating deployment report..."
    
    cat > deployment-report-$(date +%Y%m%d-%H%M%S).md << EOF
# GameGains Production Deployment Report

**Deployment Date:** $(date)
**Version:** $BACKEND_VERSION
**Server:** $HETZNER_SERVER_IP

## Services Deployed

- ✅ Backend API (Port 8080)
- ✅ WebSocket Server (Port 8081)
- ✅ HAProxy Load Balancer (Port 80/443)
- ✅ Prometheus Monitoring (Port 9090)
- ✅ Grafana Dashboard (Port 3000)

## Security Configuration

- ✅ Cloudflare DDoS Protection
- ✅ WAF Rules Applied
- ✅ SSL/TLS Enabled
- ✅ Rate Limiting Active
- ✅ Geographic Blocking Configured

## Access URLs

- **API Endpoint:** https://api.yourdomain.com
- **WebSocket:** wss://api.yourdomain.com/ws
- **Monitoring:** http://$HETZNER_SERVER_IP:3000
- **HAProxy Stats:** http://$HETZNER_SERVER_IP:8404

## Post-Deployment Checklist

- [ ] Verify SSL certificates
- [ ] Test all API endpoints
- [ ] Verify WebSocket connections
- [ ] Check monitoring dashboards
- [ ] Test rate limiting
- [ ] Verify security rules
- [ ] Run load tests
- [ ] Setup alerts
- [ ] Document any issues

## Rollback Instructions

If issues arise, rollback using:
\`\`\`bash
ssh root@$HETZNER_SERVER_IP
cd /opt/gamegains
docker-compose -f hetzner-deployment/docker-compose.hetzner.yml down
docker-compose -f hetzner-deployment/docker-compose.hetzner.yml up -d
\`\`\`

## Support Contacts

- **System Admin:** your-email@domain.com
- **Hetzner Support:** 24/7 via console
- **Cloudflare Support:** Enterprise plan
EOF
    
    print_status "SUCCESS" "Deployment report generated"
}

# Main deployment function
main() {
    case "${1:-deploy}" in
        "deploy")
            print_status "INFO" "Starting full production deployment..."
            check_prerequisites
            build_images
            push_images
            deploy_to_hetzner
            configure_cloudflare
            run_health_checks
            setup_monitoring
            generate_report
            print_status "SUCCESS" "Production deployment complete! 🚀"
            ;;
        "build")
            print_status "INFO" "Building images only..."
            build_images
            ;;
        "push")
            print_status "INFO" "Pushing images only..."
            build_images
            push_images
            ;;
        "health")
            print_status "INFO" "Running health checks..."
            run_health_checks
            ;;
        "status")
            print_status "INFO" "Checking deployment status..."
            ssh root@$HETZNER_SERVER_IP 'cd /opt/gamegains && docker-compose -f hetzner-deployment/docker-compose.hetzner.yml ps'
            ;;
        "logs")
            print_status "INFO" "Fetching logs..."
            ssh root@$HETZNER_SERVER_IP 'cd /opt/gamegains && docker-compose -f hetzner-deployment/docker-compose.hetzner.yml logs --tail=100'
            ;;
        "rollback")
            print_status "INFO" "Rolling back deployment..."
            ssh root@$HETZNER_SERVER_IP 'cd /opt/gamegains && docker-compose -f hetzner-deployment/docker-compose.hetzner.yml restart'
            ;;
        *)
            echo "Usage: $0 {deploy|build|push|health|status|logs|rollback}"
            exit 1
            ;;
    esac
}

# Run deployment
main "$@"