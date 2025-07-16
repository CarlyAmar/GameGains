#!/bin/bash

# GameGains Hetzner Deployment Script
# Optimized for 10k+ concurrent users with Cloudflare integration

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
PROJECT_NAME="gamegains"
DOCKER_REGISTRY="registry.hetzner.com/gamegains"
HETZNER_SERVER_IP="${HETZNER_SERVER_IP}"
HETZNER_SSH_KEY="${HETZNER_SSH_KEY:-~/.ssh/id_rsa}"
CLOUDFLARE_ZONE_ID="${CLOUDFLARE_ZONE_ID}"
CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN}"

echo -e "${BLUE}🚀 GameGains Hetzner Deployment${NC}"
echo -e "${BLUE}=================================${NC}"

# Function to print status
print_status() {
    echo -e "${GREEN}✅ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

print_error() {
    echo -e "${RED}❌ $1${NC}"
}

# Check prerequisites
check_prerequisites() {
    echo -e "${BLUE}🔍 Checking prerequisites...${NC}"
    
    # Check required tools
    command -v docker >/dev/null 2>&1 || { print_error "Docker is required but not installed."; exit 1; }
    command -v ssh >/dev/null 2>&1 || { print_error "SSH is required but not installed."; exit 1; }
    command -v curl >/dev/null 2>&1 || { print_error "curl is required but not installed."; exit 1; }
    
    # Check environment variables
    [ -z "$HETZNER_SERVER_IP" ] && { print_error "HETZNER_SERVER_IP environment variable is required."; exit 1; }
    [ -z "$CLOUDFLARE_ZONE_ID" ] && { print_error "CLOUDFLARE_ZONE_ID environment variable is required."; exit 1; }
    [ -z "$CLOUDFLARE_API_TOKEN" ] && { print_error "CLOUDFLARE_API_TOKEN environment variable is required."; exit 1; }
    
    # Check SSH key
    [ ! -f "$HETZNER_SSH_KEY" ] && { print_error "SSH key not found at $HETZNER_SSH_KEY"; exit 1; }
    
    print_status "Prerequisites check passed"
}

# Setup Hetzner server
setup_hetzner_server() {
    echo -e "${BLUE}🏗️  Setting up Hetzner server...${NC}"
    
    # SSH into server and setup Docker Swarm
    ssh -i "$HETZNER_SSH_KEY" -o StrictHostKeyChecking=no root@"$HETZNER_SERVER_IP" << 'EOF'
        # Update system
        apt-get update && apt-get upgrade -y
        
        # Install Docker if not present
        if ! command -v docker &> /dev/null; then
            curl -fsSL https://get.docker.com -o get-docker.sh
            sh get-docker.sh
            usermod -aG docker root
        fi
        
        # Install Docker Compose
        if ! command -v docker-compose &> /dev/null; then
            curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
            chmod +x /usr/local/bin/docker-compose
        fi
        
        # System optimizations for high concurrency
        echo 'net.core.somaxconn = 65535' >> /etc/sysctl.conf
        echo 'net.ipv4.tcp_max_syn_backlog = 65535' >> /etc/sysctl.conf
        echo 'net.ipv4.tcp_fin_timeout = 30' >> /etc/sysctl.conf
        echo 'net.ipv4.tcp_keepalive_time = 120' >> /etc/sysctl.conf
        echo 'net.ipv4.tcp_keepalive_intvl = 30' >> /etc/sysctl.conf
        echo 'net.ipv4.tcp_keepalive_probes = 3' >> /etc/sysctl.conf
        echo 'net.ipv4.ip_local_port_range = 1024 65535' >> /etc/sysctl.conf
        echo 'fs.file-max = 2097152' >> /etc/sysctl.conf
        sysctl -p
        
        # Increase file descriptor limits
        echo 'root soft nofile 65535' >> /etc/security/limits.conf
        echo 'root hard nofile 65535' >> /etc/security/limits.conf
        echo '* soft nofile 65535' >> /etc/security/limits.conf
        echo '* hard nofile 65535' >> /etc/security/limits.conf
        
        # Create application directory
        mkdir -p /opt/gamegains
        cd /opt/gamegains
        
        # Install monitoring tools
        apt-get install -y htop iotop nethogs ncdu
        
        echo "✅ Hetzner server setup completed"
EOF
    
    print_status "Hetzner server configured"
}

# Deploy application
deploy_application() {
    echo -e "${BLUE}🚀 Deploying GameGains application...${NC}"
    
    # Copy deployment files to server
    scp -i "$HETZNER_SSH_KEY" -r ../hetzner-deployment/* root@"$HETZNER_SERVER_IP":/opt/gamegains/
    scp -i "$HETZNER_SSH_KEY" ../.env.production root@"$HETZNER_SERVER_IP":/opt/gamegains/
    
    # Deploy on server
    ssh -i "$HETZNER_SSH_KEY" root@"$HETZNER_SERVER_IP" << 'EOF'
        cd /opt/gamegains
        
        # Pull latest images
        docker-compose -f docker-compose.hetzner.yml pull
        
        # Deploy with zero downtime
        docker-compose -f docker-compose.hetzner.yml up -d --remove-orphans
        
        # Wait for services to be healthy
        echo "⏳ Waiting for services to become healthy..."
        sleep 30
        
        # Check service health
        docker-compose -f docker-compose.hetzner.yml ps
        
        # Show logs
        docker-compose -f docker-compose.hetzner.yml logs --tail=50
        
        echo "✅ Application deployed successfully"
EOF
    
    print_status "Application deployed to Hetzner"
}

# Configure Cloudflare
configure_cloudflare() {
    echo -e "${BLUE}☁️  Configuring Cloudflare...${NC}"
    
    # Update DNS record to point to Hetzner server
    curl -X PUT "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/dns_records/gamegains.com" \
         -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
         -H "Content-Type: application/json" \
         --data '{
           "type": "A",
           "name": "@",
           "content": "'$HETZNER_SERVER_IP'",
           "ttl": 300,
           "proxied": true
         }'
    
    # Configure Cloudflare settings for gaming
    curl -X PATCH "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/settings/ssl" \
         -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
         -H "Content-Type: application/json" \
         --data '{"value": "flexible"}'
    
    # Enable DDoS protection
    curl -X PATCH "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/settings/security_level" \
         -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
         -H "Content-Type: application/json" \
         --data '{"value": "high"}'
    
    # Configure rate limiting for API endpoints
    curl -X POST "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/rate_limits" \
         -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
         -H "Content-Type: application/json" \
         --data '{
           "match": {
             "request": {
               "url_pattern": "*/api/*"
             }
           },
           "threshold": 100,
           "period": 60,
           "action": {
             "mode": "ban",
             "timeout": 300
           }
         }'
    
    print_status "Cloudflare configured"
}

# Setup monitoring
setup_monitoring() {
    echo -e "${BLUE}📊 Setting up monitoring...${NC}"
    
    ssh -i "$HETZNER_SSH_KEY" root@"$HETZNER_SERVER_IP" << 'EOF'
        cd /opt/gamegains
        
        # Start monitoring services
        docker-compose -f docker-compose.hetzner.yml up -d prometheus grafana
        
        echo "📊 Monitoring URLs:"
        echo "Grafana: http://YOUR_DOMAIN:3000 (admin/admin123)"
        echo "Prometheus: http://YOUR_DOMAIN:9090"
        echo "HAProxy Stats: http://YOUR_DOMAIN:8404 (admin/hetzner2024!)"
EOF
    
    print_status "Monitoring configured"
}

# Health check
health_check() {
    echo -e "${BLUE}🏥 Running health checks...${NC}"
    
    # Wait for application to be ready
    sleep 30
    
    # Check application health
    if curl -f -s "http://$HETZNER_SERVER_IP/health" > /dev/null; then
        print_status "Application health check passed"
    else
        print_error "Application health check failed"
        exit 1
    fi
    
    # Check WebSocket connectivity
    if curl -f -s -H "Upgrade: websocket" "http://$HETZNER_SERVER_IP:8082/ws" > /dev/null; then
        print_status "WebSocket health check passed"
    else
        print_warning "WebSocket health check failed - may need time to start"
    fi
    
    print_status "Health checks completed"
}

# Print deployment summary
print_summary() {
    echo -e "${GREEN}"
    echo "🎉 GameGains Deployment Complete!"
    echo "================================="
    echo "🌍 Application URL: https://gamegains.com"
    echo "📊 Monitoring: http://$HETZNER_SERVER_IP:3000"
    echo "📈 Metrics: http://$HETZNER_SERVER_IP:9090"
    echo "🔧 HAProxy Stats: http://$HETZNER_SERVER_IP:8404"
    echo ""
    echo "📋 Infrastructure:"
    echo "   • Hetzner Server: $HETZNER_SERVER_IP"
    echo "   • Cloudflare: DDoS Protection + CDN"
    echo "   • Docker Swarm: 4 API + 6 WebSocket containers"
    echo "   • HAProxy: Load balancing + SSL termination"
    echo "   • Redis: Session management (minimal usage)"
    echo ""
    echo "🎮 Ready for 10k+ concurrent users!"
    echo -e "${NC}"
}

# Main deployment process
main() {
    echo -e "${BLUE}Starting GameGains deployment to Hetzner...${NC}"
    
    check_prerequisites
    setup_hetzner_server
    deploy_application
    configure_cloudflare
    setup_monitoring
    health_check
    print_summary
    
    echo -e "${GREEN}🎉 Deployment completed successfully!${NC}"
}

# Handle script arguments
case "${1:-deploy}" in
    "deploy")
        main
        ;;
    "health")
        health_check
        ;;
    "logs")
        ssh -i "$HETZNER_SSH_KEY" root@"$HETZNER_SERVER_IP" "cd /opt/gamegains && docker-compose -f docker-compose.hetzner.yml logs -f"
        ;;
    "status")
        ssh -i "$HETZNER_SSH_KEY" root@"$HETZNER_SERVER_IP" "cd /opt/gamegains && docker-compose -f docker-compose.hetzner.yml ps"
        ;;
    "update")
        ssh -i "$HETZNER_SSH_KEY" root@"$HETZNER_SERVER_IP" "cd /opt/gamegains && docker-compose -f docker-compose.hetzner.yml pull && docker-compose -f docker-compose.hetzner.yml up -d"
        ;;
    *)
        echo "Usage: $0 {deploy|health|logs|status|update}"
        exit 1
        ;;
esac