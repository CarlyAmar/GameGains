# GameGains Core Tests

This directory contains organized test modules for the GameGains core application.

## Structure

```
tests/
├── __init__.py                 # Package initialization
├── README.md                   # This file
├── base.py                     # Base test classes and common utilities
├── test_authentication.py     # Authentication API endpoint tests
├── test_models.py             # Django model tests
├── test_subwallet.py          # Gaming wallet (Subwallet) tests
├── test_wallet.py             # Solana wallet integration tests
└── test_wallet_linking.py     # Wallet linking functionality tests
```

## Test Categories

### 🔐 Authentication (`test_authentication.py`)
- User registration and login
- Token management
- Authentication flow testing
- Profile endpoints

### 🏦 Wallet Integration (`test_wallet.py`)
- Solana wallet connectivity
- Transaction verification
- Blockchain interaction
- Contract integration

### 🔗 Wallet Linking (`test_wallet_linking.py`)
- Personal wallet to user account linking
- Profile creation and updates
- Wallet address management

### 🎮 Gaming Wallets (`test_subwallet.py`)
- System-controlled gaming wallets (Subwallets)
- Automatic creation and encryption
- Gaming wallet API endpoints
- Balance management and transfers

### 📊 Models (`test_models.py`)
- Django model validation
- Database constraints
- Model relationships
- Data integrity

### 🛠️ Base Classes (`base.py`)
- Common test utilities
- Shared setup methods
- Test data fixtures

## Running Tests

### Run all tests:
```bash
docker-compose exec backend python manage.py test core.tests
```

### Run specific test modules:
```bash
# Authentication tests
docker-compose exec backend python manage.py test core.tests.test_authentication

# Subwallet tests
docker-compose exec backend python manage.py test core.tests.test_subwallet

# Wallet integration tests
docker-compose exec backend python manage.py test core.tests.test_wallet
```

### Run specific test classes:
```bash
# Subwallet model tests
docker-compose exec backend python manage.py test core.tests.TestSubwalletModel

# Authentication API tests
docker-compose exec backend python manage.py test core.tests.AuthenticationAPITestCase
```

### Run with verbose output:
```bash
docker-compose exec backend python manage.py test core.tests -v 2
```

## Test Coverage

The test suite covers:

✅ **User Authentication System**
- Registration, login, logout
- Token-based authentication
- Profile management

✅ **Wallet Integration**
- Solana blockchain connectivity
- Transaction verification
- Smart contract interaction

✅ **Gaming Wallet System**
- Automatic subwallet creation
- Private key encryption
- Balance tracking and caching
- Transfer verification

✅ **Dual-Login System**
- Traditional user accounts
- Wallet-only authentication
- Account-wallet linking

✅ **API Endpoints**
- All core authentication endpoints
- Gaming wallet management APIs
- Error handling and validation

## Key Features Tested

- **Automatic Gaming Wallet Creation**: Every user gets a gaming wallet
- **Private Key Security**: Encrypted storage of gaming wallet keys
- **Unified Authentication**: Both traditional and wallet-based login
- **Balance Management**: Real-time balance tracking and caching
- **Transaction Verification**: Solana transaction validation
- **API Security**: Proper authentication and authorization

## Notes

- Tests use mock Solana transactions for reliable testing
- Database migrations are applied automatically
- Some tests require network connectivity for Solana devnet
- Encryption tests fall back gracefully if cryptography package unavailable