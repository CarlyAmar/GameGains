#!/bin/bash
set -e

echo "🔍 Checking if local validator funding is needed..."

# Check if we're using local validator
if [ "$SOLANA_NETWORK" = "local" ]; then
    echo "📍 Local validator detected, using RPC calls for funding..."

    # Wait a moment for validator to be ready
    sleep 2

    # Server account address (from environment or default)
    SERVER_ACCOUNT=${GAMEGAINS_SERVER_PUBKEY:-EeSDkFN4G8Rjn1vdg8JvJj7ybNvUW47amSt6uJgPZfrr}
    RPC_URL="http://contracts:8899"

    echo "🔧 Server account: $SERVER_ACCOUNT"

    # Check server balance using RPC call
    SERVER_BALANCE_RESPONSE=$(curl -s -X POST -H "Content-Type: application/json" \
        -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"getBalance\",\"params\":[\"$SERVER_ACCOUNT\"]}" \
        "$RPC_URL" 2>/dev/null || echo '{"result":{"value":0}}')

    SERVER_BALANCE_LAMPORTS=$(echo "$SERVER_BALANCE_RESPONSE" | grep -o '"value":[0-9]*' | grep -o '[0-9]*' || echo "0")
    SERVER_BALANCE=$(echo "scale=4; $SERVER_BALANCE_LAMPORTS / 1000000000" | bc -l 2>/dev/null || echo "0")

    echo "💰 Current server balance: $SERVER_BALANCE SOL"

    # Fund server if balance is low (less than 50 SOL)
    if (( $(echo "$SERVER_BALANCE < 50" | bc -l 2>/dev/null) )); then
        echo "💸 Funding server account with 100 SOL using RPC airdrop..."
        curl -s -X POST -H "Content-Type: application/json" \
            -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"requestAirdrop\",\"params\":[\"$SERVER_ACCOUNT\", 100000000000]}" \
            "$RPC_URL" > /dev/null
        echo "✅ Server account funded successfully"
    else
        echo "✅ Server account has sufficient balance"
    fi

    # Also fund gaming wallets if any are provided
    if [ ! -z "$GAMING_WALLET_TO_FUND" ]; then
        GAMING_BALANCE_RESPONSE=$(curl -s -X POST -H "Content-Type: application/json" \
            -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"getBalance\",\"params\":[\"$GAMING_WALLET_TO_FUND\"]}" \
            "$RPC_URL" 2>/dev/null || echo '{"result":{"value":0}}')

        GAMING_BALANCE_LAMPORTS=$(echo "$GAMING_BALANCE_RESPONSE" | grep -o '"value":[0-9]*' | grep -o '[0-9]*' || echo "0")
        GAMING_BALANCE=$(echo "scale=4; $GAMING_BALANCE_LAMPORTS / 1000000000" | bc -l 2>/dev/null || echo "0")

        echo "💰 Gaming wallet balance: $GAMING_BALANCE SOL"

        if (( $(echo "$GAMING_BALANCE < 1" | bc -l 2>/dev/null) )); then
            echo "💸 Funding gaming wallet with 5 SOL..."
            curl -s -X POST -H "Content-Type: application/json" \
                -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"requestAirdrop\",\"params\":[\"$GAMING_WALLET_TO_FUND\", 5000000000]}" \
                "$RPC_URL" > /dev/null
            echo "✅ Gaming wallet funded successfully"
        fi
    fi

else
    echo "🌐 Using external network ($SOLANA_NETWORK), skipping auto-funding"
fi

echo "🎯 Local validator funding check complete"