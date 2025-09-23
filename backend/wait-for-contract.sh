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
sleep 10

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