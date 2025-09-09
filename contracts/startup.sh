#!/bin/bash
set -e

echo "🚀 Starting GameGains Contract Service"
echo "====================================="

# Configure Solana for local development
echo "⚙️  Configuring Solana..."
solana config set --url http://127.0.0.1:8899
solana config set --keypair /root/.config/solana/id.json

# Clean up any existing ledger data
echo "🧹 Cleaning up existing ledger data..."
rm -rf /tmp/test-ledger

# Start local validator in background
echo "🔧 Starting local Solana validator..."
solana-test-validator --quiet --reset --ledger /tmp/test-ledger &
VALIDATOR_PID=$!

# Function to cleanup on exit
cleanup() {
    echo "🛑 Shutting down validator..."
    kill $VALIDATOR_PID 2>/dev/null || true
    wait $VALIDATOR_PID 2>/dev/null || true
}
trap cleanup EXIT

# Wait for validator to be ready
echo "⏳ Waiting for validator to start..."
for i in {1..30}; do
    if solana cluster-version >/dev/null 2>&1; then
        echo "✅ Validator is ready"
        break
    fi
    if [ $i -eq 30 ]; then
        echo "❌ Validator failed to start"
        exit 1
    fi
    sleep 2
done

# Airdrop SOL to the keypair for deployment
echo "💰 Requesting SOL airdrop for deployment..."
solana airdrop 10 || true

# Build and deploy the contract
echo "🔨 Building and deploying contract..."
cd /gamegains/contracts/gamegains-contracts
anchor build
anchor deploy --provider.cluster localnet

echo "✅ Contract deployed successfully"

# Create a signal file that backend can check
touch /tmp/contract-ready

echo "🎮 GameGains contract service is ready!"
echo "   📡 Local validator running on :8899"
echo "   📋 Contract deployed and ready"
echo "   ⏳ Waiting for backend to initialize..."

# Keep validator running and wait for backend initialization
wait $VALIDATOR_PID