"""
Legacy tests.py file - imports all tests from the tests/ directory.

This file maintains backward compatibility while organizing tests into
separate modules. All test classes are now organized in tests/ directory.
"""

# Import all test classes from organized modules
from .tests.test_wallet import TestWallet, TestTransactionVerification
from .tests.test_authentication import AuthenticationAPITestCase
from .tests.test_wallet_linking import WalletLinkingTestCase
from .tests.test_models import UserProfileModelTestCase
from .tests.test_subwallet import (
    TestSubwalletModel,
    TestSubwalletEncryption,
    TestSubwalletManager,
    TestGamingWalletAPIEndpoints,
    TestUserProfileWithGamingWallet,
)

# All test classes are now available for discovery by Django's test runner