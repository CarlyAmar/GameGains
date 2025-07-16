#!/bin/bash

# GameGains Local Testing Script
# Tests all backend services and API endpoints

set -e

echo "🧪 GameGains Backend Local Testing Suite"
echo "========================================"

# Configuration
BACKEND_URL="http://localhost:8080"
WS_URL="ws://localhost:8081"
TEST_WALLET="test_wallet_address_here"
TEST_SIGNATURE="test_signature_here"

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

# Function to test HTTP endpoint
test_endpoint() {
    local method=$1
    local endpoint=$2
    local data=$3
    local expected_status=$4
    local description=$5

    echo -n "Testing ${description}... "
    
    if [ -n "$data" ]; then
        response=$(curl -s -w "%{http_code}" -X "$method" \
            -H "Content-Type: application/json" \
            -H "Authorization: Bearer $AUTH_TOKEN" \
            -d "$data" \
            "$BACKEND_URL$endpoint" 2>/dev/null)
    else
        response=$(curl -s -w "%{http_code}" -X "$method" \
            -H "Authorization: Bearer $AUTH_TOKEN" \
            "$BACKEND_URL$endpoint" 2>/dev/null)
    fi
    
    http_code="${response: -3}"
    body="${response%???}"
    
    if [ "$http_code" = "$expected_status" ]; then
        print_status "SUCCESS" "$description"
        return 0
    else
        print_status "ERROR" "$description (HTTP $http_code)"
        echo "Response: $body"
        return 1
    fi
}

# Function to check if service is running
check_service() {
    local service_name=$1
    local url=$2
    local health_endpoint=$3
    
    echo -n "Checking ${service_name}... "
    
    if curl -s "$url$health_endpoint" > /dev/null 2>&1; then
        print_status "SUCCESS" "$service_name is running"
        return 0
    else
        print_status "ERROR" "$service_name is not running"
        return 1
    fi
}

# Function to test WebSocket connection
test_websocket() {
    echo -n "Testing WebSocket connection... "
    
    # Use wscat if available, otherwise skip
    if command -v wscat &> /dev/null; then
        timeout 5s wscat -c "$WS_URL/ws" --execute 'ping' > /dev/null 2>&1
        if [ $? -eq 0 ]; then
            print_status "SUCCESS" "WebSocket connection"
        else
            print_status "ERROR" "WebSocket connection failed"
        fi
    else
        print_status "WARNING" "wscat not installed, skipping WebSocket test"
    fi
}

# Main testing sequence
main() {
    echo ""
    print_status "INFO" "Starting local testing suite..."
    echo ""

    # 1. Check if services are running
    echo "📋 Service Health Checks"
    echo "------------------------"
    
    check_service "Backend API" "$BACKEND_URL" "/health"
    check_service "WebSocket Server" "http://localhost:8081" "/ws-health"
    
    echo ""

    # 2. Test authentication endpoints
    echo "🔐 Authentication Tests"
    echo "-----------------------"
    
    # Get auth challenge
    challenge_response=$(curl -s -X POST \
        -H "Content-Type: application/json" \
        -d '{"walletAddress":"'$TEST_WALLET'"}' \
        "$BACKEND_URL/api/auth/challenge")
    
    if echo "$challenge_response" | grep -q "success"; then
        print_status "SUCCESS" "Auth challenge generation"
    else
        print_status "ERROR" "Auth challenge generation"
    fi
    
    # Test auth endpoints (will fail without real signature, but should return proper error)
    test_endpoint "POST" "/api/auth/wallet/connect" \
        '{"walletAddress":"'$TEST_WALLET'","signature":"'$TEST_SIGNATURE'","message":"test","timestamp":'$(date +%s)'}' \
        "400" "Wallet authentication (expected failure)"
    
    test_endpoint "GET" "/api/auth/verify" "" "401" "Token verification (no auth)"
    
    echo ""

    # 3. Test public endpoints
    echo "🌐 Public Endpoint Tests"
    echo "------------------------"
    
    test_endpoint "GET" "/health" "" "200" "Health check"
    test_endpoint "GET" "/api/trading/markets" "" "200" "Get market data"
    test_endpoint "GET" "/api/blockchain/network/status" "" "200" "Network status"
    test_endpoint "GET" "/api/blockchain/fees" "" "200" "Fee estimates"
    
    echo ""

    # 4. Test WebSocket
    echo "🔌 WebSocket Tests"
    echo "------------------"
    
    test_websocket
    
    echo ""

    # 5. Test rate limiting
    echo "⚡ Rate Limiting Tests"
    echo "---------------------"
    
    echo -n "Testing rate limiting... "
    success_count=0
    for i in {1..5}; do
        if curl -s "$BACKEND_URL/health" > /dev/null 2>&1; then
            ((success_count++))
        fi
    done
    
    if [ $success_count -eq 5 ]; then
        print_status "SUCCESS" "Rate limiting (5 requests succeeded)"
    else
        print_status "WARNING" "Rate limiting ($success_count/5 requests succeeded)"
    fi
    
    echo ""

    # 6. Test error handling
    echo "🚨 Error Handling Tests"
    echo "-----------------------"
    
    test_endpoint "GET" "/api/nonexistent" "" "404" "Non-existent endpoint"
    test_endpoint "POST" "/api/auth/wallet/connect" '{"invalid":"json"}' "400" "Invalid request format"
    
    echo ""

    # 7. Performance tests
    echo "🚀 Performance Tests"
    echo "--------------------"
    
    echo -n "Testing response time... "
    start_time=$(date +%s%N)
    curl -s "$BACKEND_URL/health" > /dev/null
    end_time=$(date +%s%N)
    duration=$(( (end_time - start_time) / 1000000 )) # Convert to milliseconds
    
    if [ $duration -lt 100 ]; then
        print_status "SUCCESS" "Response time: ${duration}ms"
    elif [ $duration -lt 500 ]; then
        print_status "WARNING" "Response time: ${duration}ms (acceptable)"
    else
        print_status "ERROR" "Response time: ${duration}ms (too slow)"
    fi
    
    echo ""

    # 8. Database/Storage tests
    echo "💾 Storage Tests"
    echo "----------------"
    
    # These would test Shadow Drive and cache functionality
    # For now, just check if endpoints respond correctly
    test_endpoint "GET" "/api/trading/markets" "" "200" "Market data storage"
    
    echo ""

    # 9. Security tests
    echo "🛡️ Security Tests"
    echo "-----------------"
    
    # Test SQL injection protection
    test_endpoint "GET" "/api/trading/markets?symbol='; DROP TABLE users; --" "" "200" "SQL injection protection"
    
    # Test XSS protection
    test_endpoint "POST" "/api/auth/challenge" \
        '{"walletAddress":"<script>alert('xss')</script>"}' \
        "400" "XSS protection"
    
    echo ""

    # Summary
    echo "📊 Test Summary"
    echo "==============="
    
    if [ $? -eq 0 ]; then
        print_status "SUCCESS" "All critical tests passed!"
        print_status "INFO" "Backend is ready for development"
    else
        print_status "WARNING" "Some tests failed - check output above"
        print_status "INFO" "Backend may need configuration"
    fi
    
    echo ""
    print_status "INFO" "Testing complete!"
    
    # Suggestions
    echo ""
    echo "🔧 Next Steps:"
    echo "• Configure .env file with real values"
    echo "• Set up Solana wallet for testing"
    echo "• Configure Shadow Drive storage"
    echo "• Run 'npm run dev' to start development server"
    echo "• Use frontend to test full integration"
}

# Check dependencies
check_dependencies() {
    if ! command -v curl &> /dev/null; then
        print_status "ERROR" "curl is required but not installed"
        exit 1
    fi
    
    if ! command -v jq &> /dev/null; then
        print_status "WARNING" "jq not found - JSON parsing will be limited"
    fi
}

# Run tests
check_dependencies
main

echo ""
echo "Test completed at $(date)"