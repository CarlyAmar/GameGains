"""
Tests for wallet functionality including Solana integration and transaction verification.
"""
from .base import BaseTestCase
from ..wallet import Wallet, SolanaGameContract


class TestWallet(BaseTestCase):
    def setUp(self):
        super().setUp()
    
    def test_wallet(self):
        wallet = Wallet()
        balance = wallet.balance()
        print("BALANCE: ", balance)

    def test_send(self):
        wallet = Wallet(None, Wallet.Network.DEV)
        carly_key = "9Lvkog8SRJkRwiZnH8DK6oTzkFjfgbaUarmmLTjgdav6"
        balance_before = wallet.balance()
        print("BALANCE BEFORE: ", balance_before)
        tx = wallet.send(None, carly_key, 1)
        print("TX: ", tx)
        balance_after = wallet.balance()
        print("BALANCE AFTER: ", balance_after)
        # self.assertNotEqual(balance_before, balance_after)

    def test_recieve(self):
        pass
        # wallet = Wallet(None, Wallet.Network.DEV)
        # carly_key = "9Lvkog8SRJkRwiZnH8DK6oTzkFjfgbaUarmmLTjgdav6"
        # balance_before = wallet.balance()
        # print("BALANCE BEFORE: ", balance_before)
        # tx = wallet.send(carly_key, None, 1)
        # print("TX: ", tx)
        # balance_after = wallet.balance()
        # print("BALANCE AFTER: ", balance_after)
        # # self.assertNotEqual(balance_before, balance_after)


class TestTransactionVerification(BaseTestCase):
    """Test transaction verification with known good transactions"""
    
    def setUp(self):
        super().setUp()
        self.test_signature = "52kwS3HWiJgUVtWzwJYnitGLQ96nK4XzsrAGtUV72qDN27C5zPv14b6DPgymFhUex8h2cGd4JQgYHQgg4kMgsTiF"
        self.test_player_pubkey = "9Lvkog8SRJkRwiZnH8DK6oTzkFjfgbaUarmmLTjgdav6"
        self.test_bet_amount = 0.1
    
    def test_client_configuration(self):
        """Test the client configuration and basic connectivity"""
        print(f"\n🔧 Testing client configuration...")
        print("-" * 80)
        
        wallet = Wallet(None, Wallet.Network.DEV)
        
        print(f"Client endpoint: {wallet._client._provider.endpoint_uri}")
        print(f"Client connected: {wallet._client.is_connected()}")
        
        # Test a simple call
        from solders.pubkey import Pubkey
        test_pubkey = Pubkey.from_string(self.test_player_pubkey)
        balance = wallet._client.get_balance(test_pubkey)
        print(f"Test balance call successful: {balance}")
        
        self.assertTrue(wallet._client.is_connected())
        self.assertIsNotNone(balance)
    
    def test_raw_transaction_calls(self):
        """Test raw transaction call with different methods"""
        print(f"\n🔍 Testing raw transaction calls...")
        print("-" * 80)
        
        from solders.signature import Signature
        from solana.rpc.api import Client
        from solana.rpc.types import TxOpts
        from solana.rpc.commitment import Commitment
        
        client = Client("https://api.devnet.solana.com")
        sig_obj = Signature.from_string(self.test_signature)
        
        print("Testing different call methods:")
        
        # Method 1: Basic call
        try:
            print("1. Basic get_transaction call...")
            response1 = client.get_transaction(sig_obj)
            print(f"   Response type: {type(response1)}")
            print(f"   Response value: {response1.value is not None}")
            if response1.value:
                print("   ✅ Method 1 SUCCESS")
                print(f"   Transaction slot: {getattr(response1.value, 'slot', 'N/A')}")
                print(f"   Transaction meta: {hasattr(response1.value, 'meta')}")
            else:
                print("   ❌ Method 1 FAILED - no value")
        except Exception as e:
            print(f"   ❌ Method 1 FAILED - {e}")
        
        # Method 2: With TxOpts
        try:
            print("2. With TxOpts...")
            opts = TxOpts(
                encoding="json",
                commitment=Commitment("finalized"),
                max_supported_transaction_version=0
            )
            response2 = client.get_transaction(sig_obj, opts=opts)
            print(f"   Response type: {type(response2)}")
            print(f"   Response value: {response2.value is not None}")
            if response2.value:
                print("   ✅ Method 2 SUCCESS")
                print(f"   Transaction slot: {getattr(response2.value, 'slot', 'N/A')}")
                print(f"   Transaction meta: {hasattr(response2.value, 'meta')}")
            else:
                print("   ❌ Method 2 FAILED - no value")
        except Exception as e:
            print(f"   ❌ Method 2 FAILED - {e}")
        
        # Method 3: Alternative parameters
        try:
            print("3. Alternative parameters...")
            response3 = client.get_transaction(sig_obj, encoding="json", commitment="finalized")
            print(f"   Response type: {type(response3)}")
            print(f"   Response value: {response3.value is not None}")
            if response3.value:
                print("   ✅ Method 3 SUCCESS")
                print(f"   Transaction slot: {getattr(response3.value, 'slot', 'N/A')}")
                print(f"   Transaction meta: {hasattr(response3.value, 'meta')}")
            else:
                print("   ❌ Method 3 FAILED - no value")
        except Exception as e:
            print(f"   ❌ Method 3 FAILED - {e}")
    
    def test_get_transaction_details(self):
        """Test the get_transaction_details method"""
        print(f"\n📋 Testing get_transaction_details...")
        print("-" * 80)
        
        wallet = Wallet(None, Wallet.Network.DEV)
        tx_details = wallet.get_transaction_details(self.test_signature)
        
        if tx_details:
            print("   ✅ Transaction found via get_transaction_details!")
            print(f"      - Signature: {tx_details['signature']}")
            print(f"      - Successful: {tx_details['successful']}")
            print(f"      - Slot: {tx_details['slot']}")
            print(f"      - Fee: {tx_details['fee']}")
            print(f"      - Commitment: {tx_details['commitment']}")
            
            self.assertIsNotNone(tx_details)
            self.assertEqual(tx_details['signature'], self.test_signature)
            self.assertTrue(tx_details['successful'])
        else:
            print("   ❌ Transaction NOT found via get_transaction_details")
            self.fail("Transaction details should be found")
    
    def test_contract_verification(self):
        """Test SolanaGameContract verification"""
        print(f"\n🎮 Testing SolanaGameContract verification...")
        print("-" * 80)
        
        wallet = Wallet(None, Wallet.Network.DEV)
        contract = SolanaGameContract(wallet)
        
        is_valid = contract.verify_game_transaction(
            self.test_signature, 
            self.test_bet_amount, 
            self.test_player_pubkey
        )
        
        if is_valid:
            print("   ✅ Transaction verified successfully via SolanaGameContract!")
            self.assertTrue(is_valid)
        else:
            print("   ❌ Transaction verification FAILED via SolanaGameContract")
            self.fail("Transaction verification should succeed")
    
    def test_full_verification_flow(self):
        """Test the complete verification flow"""
        print(f"\n🚀 Testing full verification flow...")
        print("-" * 80)
        print(f"   Transaction: {self.test_signature}")
        print(f"   Player: {self.test_player_pubkey}")
        print(f"   Bet Amount: {self.test_bet_amount} SOL")
        
        # Step 1: Create wallet
        wallet = Wallet(None, Wallet.Network.DEV)
        self.assertIsNotNone(wallet)
        
        # Step 2: Test direct lookup
        tx_details = wallet.get_transaction_details(self.test_signature)
        self.assertIsNotNone(tx_details, "Direct transaction lookup should work")
        self.assertTrue(tx_details['successful'], "Transaction should be successful")
        
        # Step 3: Test contract verification
        contract = SolanaGameContract(wallet)
        is_valid = contract.verify_game_transaction(
            self.test_signature, 
            self.test_bet_amount, 
            self.test_player_pubkey
        )
        self.assertTrue(is_valid, "Contract verification should succeed")
        
        print("   ✅ Full verification flow completed successfully!")