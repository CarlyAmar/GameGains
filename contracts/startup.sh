#!/bin/bash
set -e

echo "🚀 Starting GameGains Contract Service"
echo "====================================="

# Configure Solana based on network environment
echo "⚙️  Configuring Solana..."
if [ "$SOLANA_NETWORK" = "devnet" ]; then
    echo "🌐 Using Devnet configuration..."
    solana config set --url https://api.devnet.solana.com
    solana config set --keypair /root/.config/solana/id.json
    CLUSTER="devnet"
    VALIDATOR_PID=""
else
    echo "🏠 Using Local validator configuration..."
    solana config set --url http://127.0.0.1:8899
    solana config set --keypair /root/.config/solana/id.json
    CLUSTER="localnet"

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
fi

# Airdrop SOL to the keypair for deployment
echo "💰 Requesting SOL airdrop for deployment..."
solana airdrop 10 || true

# Auto-fund server account if using local validator
if [ "$SOLANA_NETWORK" = "local" ] || [ -z "$SOLANA_NETWORK" ]; then
    echo "💸 Auto-funding server account for local development..."
    SERVER_ACCOUNT=${GAMEGAINS_SERVER_PUBKEY:-EeSDkFN4G8Rjn1vdg8JvJj7ybNvUW47amSt6uJgPZfrr}
    echo "🔧 Funding server account: $SERVER_ACCOUNT"
    solana airdrop 100 "$SERVER_ACCOUNT" || echo "⚠️  Server funding failed (might already have funds)"

    # Fund known gaming wallet if provided
    if [ ! -z "$GAMING_WALLET_TO_FUND" ]; then
        echo "🎮 Funding gaming wallet: $GAMING_WALLET_TO_FUND"
        solana airdrop 5 "$GAMING_WALLET_TO_FUND" || echo "⚠️  Gaming wallet funding failed"
    fi

    echo "✅ Auto-funding complete"
fi

# Build the contract
echo "🔨 Building contract..."
cd /gamegains/contracts/gamegains-contracts
anchor build

# Check if contract needs deployment
PROGRAM_ID="3ecQXNfxCfy4uCWA86XTD2hW4A2E4vmr17iT6pMNG2c1"
echo "🔍 Checking if contract $PROGRAM_ID is already deployed..."

# Check for force redeploy flag
if [ "$FORCE_REDEPLOY" = "true" ]; then
    echo "🔴 FORCE_REDEPLOY=true - will redeploy contract (⚠️  this will reset all on-chain state!)"
    DEPLOY_NEEDED=true
elif solana account $PROGRAM_ID >/dev/null 2>&1; then
    echo "✅ Contract is already deployed on $CLUSTER"
    echo "ℹ️  Skipping deployment to preserve existing state"
    echo "💡 Set FORCE_REDEPLOY=true to force redeployment (⚠️  will reset state)"

    # Optional: Check if binary has changed (requires more sophisticated checking)
    # For now, we assume if the program exists, we don't redeploy
    DEPLOY_NEEDED=false
else
    echo "❌ Contract not found on $CLUSTER"
    DEPLOY_NEEDED=true
fi

# Deploy only if needed
if [ "$DEPLOY_NEEDED" = true ]; then
    echo "🚀 Deploying to $CLUSTER..."
    anchor deploy --provider.cluster $CLUSTER
    echo "✅ Contract deployed successfully"
else
    echo "⏭️  Skipping deployment - contract already exists"
fi

# Verify contract is actually accessible before signaling ready
echo "🔍 Verifying contract accessibility..."
CONTRACT_VERIFIED=false
for i in {1..30}; do
    if solana account $PROGRAM_ID >/dev/null 2>&1; then
        echo "✅ Contract verified and accessible"
        CONTRACT_VERIFIED=true
        break
    fi
    echo "   Waiting for contract to be accessible... ($i/30)"
    sleep 2
done

if [ "$CONTRACT_VERIFIED" = true ]; then
    # Create a signal file that backend can check
    touch /tmp/contract-ready
    echo "🎮 GameGains contract service is ready!"
else
    echo "❌ Contract deployment verification failed"
    exit 1
fi
if [ "$SOLANA_NETWORK" = "devnet" ]; then
    echo "   📡 Connected to Solana Devnet"
    echo "   📋 Contract deployed and ready"
    echo "   ⏳ Waiting for backend to initialize..."
    # For devnet, just wait indefinitely since there's no validator process to manage
    while true; do sleep 30; done
else
    echo "   📡 Local validator running on :8899"
    echo "   📋 Contract deployed and ready"
    echo "   ⏳ Waiting for backend to initialize..."
    # Keep validator running and wait for backend initialization
    wait $VALIDATOR_PID
fi