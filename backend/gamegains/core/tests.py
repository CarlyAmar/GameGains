from django.test import TestCase
from django.contrib.auth.models import User
from rest_framework.test import APITestCase
from rest_framework.authtoken.models import Token
from rest_framework import status
from django.urls import reverse
from .wallet import Wallet, SolanaGameContract
import logging
import json

# Set up detailed logging for tests
logging.basicConfig(level=logging.DEBUG, format='%(levelname)s:%(name)s:%(message)s')

class TestWallet(TestCase):
    def setUp(self):
        pass
    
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

class TestTransactionVerification(TestCase):
    """Test transaction verification with known good transactions"""
    
    def setUp(self):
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


class AuthenticationAPITestCase(APITestCase):
    """Test cases for authentication API endpoints"""
    
    def setUp(self):
        """Set up test data"""
        self.register_url = '/api/auth/register/'
        self.login_url = '/api/auth/login/'
        self.logout_url = '/api/auth/logout/'
        self.profile_url = '/api/auth/profile/'
        self.link_wallet_url = '/api/auth/link-wallet/'
        
        # Test user data
        self.test_user_data = {
            'username': 'testuser',
            'email': 'test@example.com',
            'password': 'testpass123'
        }
        
        # Create a test user for some tests
        self.existing_user = User.objects.create_user(
            username='existinguser',
            email='existing@example.com',
            password='existingpass123'
        )
        self.existing_token = Token.objects.create(user=self.existing_user)
    
    def test_user_registration_success(self):
        """Test successful user registration"""
        response = self.client.post(self.register_url, self.test_user_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['status'], 200)
        self.assertEqual(response.data['message'], 'User created successfully')
        self.assertEqual(response.data['user']['username'], self.test_user_data['username'])
        self.assertEqual(response.data['user']['email'], self.test_user_data['email'])
        self.assertIn('token', response.data)
        
        # Verify user was created in database
        self.assertTrue(User.objects.filter(username=self.test_user_data['username']).exists())
        
        # Verify token was created
        user = User.objects.get(username=self.test_user_data['username'])
        self.assertTrue(Token.objects.filter(user=user).exists())
    
    def test_user_registration_missing_fields(self):
        """Test registration with missing required fields"""
        incomplete_data = {'username': 'testuser'}
        response = self.client.post(self.register_url, incomplete_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['status'], 400)
        self.assertIn('Username, email, and password are required', response.data['error'])
    
    def test_user_registration_duplicate_username(self):
        """Test registration with existing username"""
        duplicate_data = {
            'username': 'existinguser',
            'email': 'newemail@example.com',
            'password': 'newpass123'
        }
        response = self.client.post(self.register_url, duplicate_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['status'], 400)
        self.assertIn('Username already exists', response.data['error'])
    
    def test_user_registration_duplicate_email(self):
        """Test registration with existing email"""
        duplicate_data = {
            'username': 'newuser',
            'email': 'existing@example.com',
            'password': 'newpass123'
        }
        response = self.client.post(self.register_url, duplicate_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['status'], 400)
        self.assertIn('Email already exists', response.data['error'])
    
    def test_user_login_success(self):
        """Test successful user login"""
        login_data = {
            'username': 'existinguser',
            'password': 'existingpass123'
        }
        response = self.client.post(self.login_url, login_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 200)
        self.assertEqual(response.data['message'], 'Login successful')
        self.assertEqual(response.data['user']['username'], 'existinguser')
        self.assertIn('token', response.data)
        self.assertEqual(response.data['token'], self.existing_token.key)
    
    def test_user_login_invalid_credentials(self):
        """Test login with invalid credentials"""
        invalid_data = {
            'username': 'existinguser',
            'password': 'wrongpassword'
        }
        response = self.client.post(self.login_url, invalid_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['status'], 400)
        self.assertIn('Invalid username or password', response.data['error'])
    
    def test_user_login_missing_fields(self):
        """Test login with missing fields"""
        incomplete_data = {'username': 'existinguser'}
        response = self.client.post(self.login_url, incomplete_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['status'], 400)
        self.assertIn('Username and password are required', response.data['error'])
    
    def test_user_login_nonexistent_user(self):
        """Test login with non-existent user"""
        nonexistent_data = {
            'username': 'nonexistentuser',
            'password': 'somepassword'
        }
        response = self.client.post(self.login_url, nonexistent_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['status'], 400)
        self.assertIn('Invalid username or password', response.data['error'])
    
    def test_user_profile_with_valid_token(self):
        """Test getting user profile with valid token"""
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.existing_token.key)
        response = self.client.get(self.profile_url)
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 200)
        self.assertEqual(response.data['user']['username'], self.existing_user.username)
        self.assertEqual(response.data['user']['email'], self.existing_user.email)
        self.assertIn('date_joined', response.data['user'])
    
    def test_user_profile_without_token(self):
        """Test getting user profile without authentication"""
        response = self.client.get(self.profile_url)
        
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn('Authentication credentials were not provided', response.data['detail'])
    
    def test_user_profile_with_invalid_token(self):
        """Test getting user profile with invalid token"""
        self.client.credentials(HTTP_AUTHORIZATION='Token invalidtoken123')
        response = self.client.get(self.profile_url)
        
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn('Invalid token', response.data['detail'])
    
    def test_user_logout_success(self):
        """Test successful logout"""
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.existing_token.key)
        response = self.client.post(self.logout_url)
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 200)
        self.assertIn('Logout successful', response.data['message'])
        
        # Verify token was deleted
        self.assertFalse(Token.objects.filter(key=self.existing_token.key).exists())
    
    def test_user_logout_without_token(self):
        """Test logout without authentication"""
        response = self.client.post(self.logout_url)
        
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn('Authentication credentials were not provided', response.data['detail'])
    
    def test_token_deleted_after_logout(self):
        """Test that token is actually deleted and can't be reused"""
        token_key = self.existing_token.key
        
        # First, logout
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token_key)
        logout_response = self.client.post(self.logout_url)
        self.assertEqual(logout_response.status_code, status.HTTP_200_OK)
        
        # Try to use the same token for profile access
        profile_response = self.client.get(self.profile_url)
        self.assertEqual(profile_response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn('Invalid token', profile_response.data['detail'])
    
    def test_link_wallet_success(self):
        """Test successful wallet linking"""
        wallet_data = {
            'wallet_address': '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
        }
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.existing_token.key)
        response = self.client.post(self.link_wallet_url, wallet_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 200)
        self.assertIn('Wallet', response.data['message'])
        self.assertIn('linked to user', response.data['message'])
        self.assertEqual(response.data['user_id'], self.existing_user.id)
        self.assertEqual(response.data['wallet_address'], wallet_data['wallet_address'])
    
    def test_link_wallet_without_token(self):
        """Test wallet linking without authentication"""
        wallet_data = {
            'wallet_address': '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
        }
        response = self.client.post(self.link_wallet_url, wallet_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn('Authentication credentials were not provided', response.data['detail'])
    
    def test_link_wallet_missing_address(self):
        """Test wallet linking without wallet address"""
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.existing_token.key)
        response = self.client.post(self.link_wallet_url, {}, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['status'], 400)
        self.assertIn('Wallet address is required', response.data['error'])
    
    def test_complete_registration_login_flow(self):
        """Test complete flow: register -> login -> profile -> logout"""
        # Step 1: Register
        register_response = self.client.post(self.register_url, self.test_user_data, format='json')
        self.assertEqual(register_response.status_code, status.HTTP_201_CREATED)
        register_token = register_response.data['token']
        
        # Step 2: Login (should return same token)
        login_data = {
            'username': self.test_user_data['username'],
            'password': self.test_user_data['password']
        }
        login_response = self.client.post(self.login_url, login_data, format='json')
        self.assertEqual(login_response.status_code, status.HTTP_200_OK)
        self.assertEqual(login_response.data['token'], register_token)
        
        # Step 3: Access profile
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + register_token)
        profile_response = self.client.get(self.profile_url)
        self.assertEqual(profile_response.status_code, status.HTTP_200_OK)
        self.assertEqual(profile_response.data['user']['username'], self.test_user_data['username'])
        
        # Step 4: Logout
        logout_response = self.client.post(self.logout_url)
        self.assertEqual(logout_response.status_code, status.HTTP_200_OK)
        
        # Step 5: Verify token is deleted
        profile_after_logout = self.client.get(self.profile_url)
        self.assertEqual(profile_after_logout.status_code, status.HTTP_401_UNAUTHORIZED)


class WalletLinkingTestCase(APITestCase):
    """Test cases specifically for wallet linking functionality"""
    
    def setUp(self):
        """Set up test data for wallet linking tests"""
        from .models import UserProfile
        
        self.link_wallet_url = '/api/auth/link-wallet/'
        self.profile_url = '/api/auth/profile/'
        
        # Create test user
        self.user = User.objects.create_user(
            username='walletuser',
            email='wallet@example.com',
            password='walletpass123'
        )
        self.token = Token.objects.create(user=self.user)
        
        # Test wallet addresses
        self.wallet_address_1 = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
        self.wallet_address_2 = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
        
    def test_first_wallet_link_creates_profile(self):
        """Test that linking a wallet creates a UserProfile"""
        from .models import UserProfile
        
        # Ensure no profile exists initially
        self.assertFalse(UserProfile.objects.filter(user=self.user).exists())
        
        # Link wallet
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.token.key)
        wallet_data = {'wallet_address': self.wallet_address_1}
        response = self.client.post(self.link_wallet_url, wallet_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 200)
        self.assertTrue(response.data['profile_created'])
        
        # Verify profile was created
        self.assertTrue(UserProfile.objects.filter(user=self.user).exists())
        profile = UserProfile.objects.get(user=self.user)
        self.assertEqual(profile.solana_wallet, self.wallet_address_1)
    
    def test_wallet_link_updates_existing_profile(self):
        """Test that linking a different wallet updates existing profile"""
        from .models import UserProfile
        
        # Create initial profile with first wallet
        profile = UserProfile.objects.create(user=self.user, solana_wallet=self.wallet_address_1)
        
        # Link different wallet
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.token.key)
        wallet_data = {'wallet_address': self.wallet_address_2}
        response = self.client.post(self.link_wallet_url, wallet_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 200)
        self.assertFalse(response.data['profile_created'])  # Profile existed
        
        # Verify profile was updated
        profile.refresh_from_db()
        self.assertEqual(profile.solana_wallet, self.wallet_address_2)
    
    def test_wallet_link_same_address_idempotent(self):
        """Test that linking the same wallet address is idempotent"""
        from .models import UserProfile
        
        # Create initial profile
        profile = UserProfile.objects.create(user=self.user, solana_wallet=self.wallet_address_1)
        
        # Link same wallet again
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.token.key)
        wallet_data = {'wallet_address': self.wallet_address_1}
        response = self.client.post(self.link_wallet_url, wallet_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 200)
        self.assertFalse(response.data['profile_created'])
        
        # Verify profile unchanged
        profile.refresh_from_db()
        self.assertEqual(profile.solana_wallet, self.wallet_address_1)
    
    def test_profile_endpoint_returns_wallet_address(self):
        """Test that profile endpoint returns wallet address when linked"""
        from .models import UserProfile
        
        # Initially no wallet linked
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.token.key)
        response = self.client.get(self.profile_url)
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data['user']['wallet_address'])
        
        # Link wallet
        UserProfile.objects.create(user=self.user, solana_wallet=self.wallet_address_1)
        
        # Check profile again
        response = self.client.get(self.profile_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['user']['wallet_address'], self.wallet_address_1)
    
    def test_wallet_link_with_invalid_address_format(self):
        """Test wallet linking with invalid address format"""
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.token.key)
        wallet_data = {'wallet_address': 'invalid_wallet_address'}
        response = self.client.post(self.link_wallet_url, wallet_data, format='json')
        
        # Should still succeed - we don't validate format in the backend
        # (validation could be added if needed)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
    
    def test_wallet_link_with_empty_string(self):
        """Test wallet linking with empty string"""
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.token.key)
        wallet_data = {'wallet_address': ''}
        response = self.client.post(self.link_wallet_url, wallet_data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['status'], 400)
        self.assertIn('Wallet address is required', response.data['error'])
    
    def test_complete_wallet_linking_flow(self):
        """Test complete flow: register -> login -> link wallet -> check profile"""
        from .models import UserProfile
        
        # Step 1: Register new user
        register_url = '/api/auth/register/'
        user_data = {
            'username': 'newwalletuser',
            'email': 'newwallet@example.com',
            'password': 'newpass123'
        }
        register_response = self.client.post(register_url, user_data, format='json')
        self.assertEqual(register_response.status_code, status.HTTP_201_CREATED)
        token = register_response.data['token']
        
        # Step 2: Link wallet
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + token)
        wallet_data = {'wallet_address': self.wallet_address_1}
        link_response = self.client.post(self.link_wallet_url, wallet_data, format='json')
        self.assertEqual(link_response.status_code, status.HTTP_200_OK)
        self.assertTrue(link_response.data['profile_created'])
        
        # Step 3: Check profile shows wallet
        profile_response = self.client.get(self.profile_url)
        self.assertEqual(profile_response.status_code, status.HTTP_200_OK)
        self.assertEqual(profile_response.data['user']['wallet_address'], self.wallet_address_1)
        
        # Step 4: Update wallet
        wallet_data_2 = {'wallet_address': self.wallet_address_2}
        update_response = self.client.post(self.link_wallet_url, wallet_data_2, format='json')
        self.assertEqual(update_response.status_code, status.HTTP_200_OK)
        self.assertFalse(update_response.data['profile_created'])
        
        # Step 5: Verify wallet was updated
        final_profile_response = self.client.get(self.profile_url)
        self.assertEqual(final_profile_response.status_code, status.HTTP_200_OK)
        self.assertEqual(final_profile_response.data['user']['wallet_address'], self.wallet_address_2)


class UserProfileModelTestCase(TestCase):
    """Test cases for the UserProfile model"""
    
    def setUp(self):
        """Set up test data"""
        from .models import UserProfile
        
        self.user = User.objects.create_user(
            username='profileuser',
            email='profile@example.com',
            password='profilepass123'
        )
        self.wallet_address = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
    
    def test_create_user_profile(self):
        """Test creating a UserProfile"""
        from .models import UserProfile
        
        profile = UserProfile.objects.create(
            user=self.user,
            solana_wallet=self.wallet_address
        )
        
        self.assertEqual(profile.user, self.user)
        self.assertEqual(profile.solana_wallet, self.wallet_address)
        self.assertIsNotNone(profile.id)
    
    def test_user_profile_str_representation(self):
        """Test UserProfile string representation"""
        from .models import UserProfile
        
        profile = UserProfile.objects.create(
            user=self.user,
            solana_wallet=self.wallet_address
        )
        
        expected_str = f"{profile.id} - {self.user.username}"
        self.assertEqual(str(profile), expected_str)
    
    def test_user_profile_str_without_user(self):
        """Test UserProfile string representation without user"""
        from .models import UserProfile
        
        profile = UserProfile.objects.create(
            user=None,
            solana_wallet=self.wallet_address
        )
        
        expected_str = str(profile.id)
        self.assertEqual(str(profile), expected_str)
    
    def test_user_profile_unique_wallet_constraint(self):
        """Test that solana_wallet field has unique constraint"""
        from .models import UserProfile
        from django.db import IntegrityError
        
        # Create first profile
        UserProfile.objects.create(
            user=self.user,
            solana_wallet=self.wallet_address
        )
        
        # Try to create another profile with same wallet
        user2 = User.objects.create_user(
            username='user2',
            email='user2@example.com',
            password='pass123'
        )
        
        with self.assertRaises(IntegrityError):
            UserProfile.objects.create(
                user=user2,
                solana_wallet=self.wallet_address
            )
    
    def test_user_profile_cascade_delete(self):
        """Test that UserProfile is deleted when user is deleted"""
        from .models import UserProfile
        
        profile = UserProfile.objects.create(
            user=self.user,
            solana_wallet=self.wallet_address
        )
        profile_id = profile.id
        
        # Delete user
        self.user.delete()
        
        # Verify profile was deleted
        self.assertFalse(UserProfile.objects.filter(id=profile_id).exists())
    
    def test_user_can_have_null_wallet(self):
        """Test that user profile can have null wallet"""
        from .models import UserProfile
        
        profile = UserProfile.objects.create(user=self.user, solana_wallet=None)
        
        self.assertEqual(profile.user, self.user)
        self.assertIsNone(profile.solana_wallet)
    
    def test_subwallets_method(self):
        """Test the subwallets method returns empty list"""
        from .models import UserProfile
        
        profile = UserProfile.objects.create(
            user=self.user,
            solana_wallet=self.wallet_address
        )
        
        # Should return empty list since no subwallets exist
        subwallets = profile.subwallets()
        self.assertEqual(subwallets, [])
        self.assertIsInstance(subwallets, list)
