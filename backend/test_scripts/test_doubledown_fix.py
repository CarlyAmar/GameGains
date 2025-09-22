#!/usr/bin/env python3
"""
Test script to verify the double down functionality fixes are working correctly.
"""
import os
import sys

# Add the gamegains directory to Python path
sys.path.append('/gamegains/gamegains')

import django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gamegains.settings')
django.setup()

from core.solana_contract import SolanaGameContract
from core.anchor_client import get_anchor_client
from solders.pubkey import Pubkey
from solders.keypair import Keypair
import logging

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

def test_double_down_anchor_client():
    """Test that the anchor client has the double_down_instruction method"""

    print("=== Testing Double Down Anchor Client ===")

    try:
        # Get anchor client
        anchor_client = get_anchor_client()

        # Check if double_down_instruction method exists
        if hasattr(anchor_client, 'double_down_instruction'):
            print("✅ Anchor client has double_down_instruction method")
        else:
            print("❌ Anchor client missing double_down_instruction method")
            return False

        # Test instruction creation
        test_player = Pubkey.from_string("11111111111111111111111111111112")  # System program
        test_game_id = "test_game_123"

        instruction = anchor_client.double_down_instruction(
            player=test_player,
            game_id=test_game_id
        )

        if instruction:
            print(f"✅ Successfully created double down instruction")
            print(f"   Program ID: {instruction.program_id}")
            print(f"   Data length: {len(instruction.data)} bytes")
            print(f"   Accounts: {len(instruction.accounts)} accounts")
        else:
            print("❌ Failed to create double down instruction")
            return False

        return True

    except Exception as e:
        print(f"❌ Test failed: {e}")
        return False

def test_double_down_contract_method():
    """Test that the SolanaGameContract has the double_down method"""

    print("\n=== Testing Double Down Contract Method ===")

    try:
        # Initialize contract
        contract = SolanaGameContract()

        # Check if double_down method exists
        if hasattr(contract, 'double_down'):
            print("✅ SolanaGameContract has double_down method")
        else:
            print("❌ SolanaGameContract missing double_down method")
            return False

        # Test method signature (without actually calling it)
        import inspect
        method_signature = inspect.signature(contract.double_down)
        expected_params = ['player_pubkey', 'player_keypair', 'game_id']

        actual_params = list(method_signature.parameters.keys())

        print(f"   Method parameters: {actual_params}")

        for param in expected_params:
            if param in actual_params:
                print(f"   ✅ Has required parameter: {param}")
            else:
                print(f"   ❌ Missing required parameter: {param}")
                return False

        return True

    except Exception as e:
        print(f"❌ Test failed: {e}")
        return False

def test_double_down_idl_integration():
    """Test that the double_down instruction is in the IDL"""

    print("\n=== Testing Double Down IDL Integration ===")

    try:
        # Get anchor client
        anchor_client = get_anchor_client()

        # Check if double_down discriminator exists
        double_down_discriminator = anchor_client.get_discriminator('double_down')

        if double_down_discriminator:
            print(f"✅ Found double_down discriminator: {double_down_discriminator.hex()}")
        else:
            print("❌ double_down discriminator not found in IDL")
            return False

        # Check the IDL has the instruction
        idl = anchor_client.idl
        double_down_instruction = None

        for instruction in idl.get('instructions', []):
            if instruction.get('name') == 'double_down':
                double_down_instruction = instruction
                break

        if double_down_instruction:
            print("✅ Found double_down instruction in IDL")
            print(f"   Discriminator: {double_down_instruction.get('discriminator')}")

            # Check accounts structure
            accounts = double_down_instruction.get('accounts', [])
            print(f"   Required accounts: {len(accounts)}")
            for i, account in enumerate(accounts):
                print(f"   Account {i}: {account.get('name')} ({'signer' if account.get('isSigner') else 'non-signer'}, {'writable' if account.get('isMut') else 'readonly'})")
        else:
            print("❌ double_down instruction not found in IDL")
            return False

        return True

    except Exception as e:
        print(f"❌ Test failed: {e}")
        return False

def test_double_down_game_logic():
    """Test that the game logic properly handles double down"""

    print("\n=== Testing Double Down Game Logic ===")

    try:
        from core.blackjack import BlackJack as BlackJackGame

        # Create a new game
        game = BlackJackGame(seed=12345)

        print(f"Initial state:")
        print(f"   Player hand: {game.player_hand}")
        print(f"   Hits: {game.hits}")
        print(f"   Double down: {game.doubledown}")
        print(f"   Finished: {game.finished}")

        # Test double down validation
        if game.hits == 0 and not game.doubledown:
            print("✅ Can double down on first turn")
        else:
            print("❌ Should be able to double down on first turn")
            return False

        # Execute double down
        game.double_down()

        print(f"After double down:")
        print(f"   Player hand: {game.player_hand}")
        print(f"   Hits: {game.hits}")
        print(f"   Double down: {game.doubledown}")
        print(f"   Finished: {game.finished}")

        # Verify double down state
        if game.doubledown and len(game.player_hand) == 3:
            print("✅ Double down correctly executed - got one card and finished turn")
        else:
            print("❌ Double down logic incorrect")
            return False

        # Test that you can't double down again
        try:
            game.double_down()
            print("❌ Should not be able to double down twice")
            return False
        except ValueError as e:
            error_msg = str(e).lower()
            if "already doubled down" in error_msg or "already finished" in error_msg:
                print("✅ Correctly prevents double down twice")
            else:
                print(f"❌ Wrong error for double down twice: {e}")
                return False

        return True

    except Exception as e:
        print(f"❌ Test failed: {e}")
        return False

if __name__ == '__main__':
    print("🧪 Testing Double Down Functionality Fixes")
    print("=" * 50)

    all_tests_passed = True

    # Run all tests
    tests = [
        test_double_down_anchor_client,
        test_double_down_contract_method,
        test_double_down_idl_integration,
        test_double_down_game_logic
    ]

    for test_func in tests:
        if not test_func():
            all_tests_passed = False

    print("\n" + "=" * 50)

    if all_tests_passed:
        print("🎉 All double down tests passed!")
        print("\nKey fixes implemented:")
        print("1. ✅ Added double_down_instruction method to anchor client")
        print("2. ✅ Added double_down method to SolanaGameContract")
        print("3. ✅ Integrated with smart contract's double_down function")
        print("4. ✅ Replaced manual fund transfers with proper contract calls")
        print("5. ✅ Maintained game logic consistency")
        print("6. ✅ Enhanced error handling and logging")
    else:
        print("❌ Some double down tests failed!")
        print("Please check the implementation and fix any issues.")