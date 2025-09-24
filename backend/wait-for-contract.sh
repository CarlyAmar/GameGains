#!/bin/bash
set -e

echo "⏳ Waiting for contract deployment..."

# Wait for contract deployment signal
for i in {1..60}; do
    if [ -f /tmp/contract-ready ]; then
        echo "✅ Contract is deployed, proceeding with initialization..."
        break
    fi
    if [ $i -eq 60 ]; then
        echo "❌ Contract deployment timeout"
        exit 1
    fi
    echo "   Waiting for contract... ($i/60)"
    sleep 2
done

# Wait a bit more for validator stability and account propagation
echo "⏳ Waiting for validator to stabilize..."
sleep 5

# Additional verification that the contract program is accessible
echo "🔍 Verifying contract program is accessible..."
PROGRAM_ID="3ecQXNfxCfy4uCWA86XTD2hW4A2E4vmr17iT6pMNG2c1"

# Determine the correct solana command based on network
if [ "$SOLANA_NETWORK" = "local" ]; then
    SOLANA_URL="http://127.0.0.1:8899"
else
    SOLANA_URL="https://api.devnet.solana.com"
fi

for i in {1..20}; do
    if solana account $PROGRAM_ID --url $SOLANA_URL >/dev/null 2>&1; then
        echo "✅ Contract program verified and accessible"
        break
    fi
    if [ $i -eq 20 ]; then
        echo "❌ Contract program not accessible after 20 attempts"
        echo "   This may cause initialization to fail"
    fi
    echo "   Waiting for program to be accessible... ($i/20)"
    sleep 3
done

# Fund local accounts if needed
echo "💰 Checking local validator funding..."
cd /gamegains/backend
bash fund_local_accounts.sh

# Run contract initialization
echo "🔧 Initializing contract and registering server..."
python3 initialize_contract.py

if [ $? -eq 0 ]; then
    echo "✅ Contract initialization complete"
else
    echo "❌ Contract initialization failed"
    exit 1
fi

# Initialize database
echo "🗄️  Initializing database..."
cd /gamegains/backend/gamegains
bash /gamegains/backend/init-db.sh

# Start Django server
echo "🚀 Starting Django backend..."
exec python manage.py runserver 0.0.0.0:8000