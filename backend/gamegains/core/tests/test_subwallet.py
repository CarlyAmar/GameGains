"""
Tests for gaming wallet (Subwallet) functionality.
"""
from django.contrib.auth.models import User
from rest_framework.test import APITestCase
from rest_framework.authtoken.models import Token
from rest_framework import status
from unittest.mock import patch, MagicMock
from .base import BaseTestCase, BaseAPITestCase
from ..models import UserProfile, Subwallet
from ..wallet import SubwalletManager, encrypt_private_key, decrypt_private_key


class TestSubwalletModel(BaseTestCase):
    """Test the Subwallet model functionality"""
    
    def setUp(self):
        super().setUp()
        self.user_profile = UserProfile.objects.create(
            user=self.user,
            solana_wallet='TestWallet123',
            is_anon=False
        )
    
    def test_create_subwallet_for_profile(self):
        """Test creating a gaming wallet for a user profile"""
        # Delete any existing subwallet (created by signal)
        if hasattr(self.user_profile, 'subwallet'):
            self.user_profile.subwallet.delete()
        
        # Create gaming wallet
        subwallet = Subwallet.create_for_profile(self.user_profile)
        
        # Verify creation
        self.assertIsNotNone(subwallet)
        self.assertEqual(subwallet.user_profile, self.user_profile)
        self.assertIsNotNone(subwallet.solana_address)
        self.assertIsNotNone(subwallet.solana_private_key)
        self.assertEqual(subwallet.cached_balance, 0)
        
        # Verify it's a valid Solana address (43-44 characters base58)
        self.assertIn(len(subwallet.solana_address), [43, 44])
        
        # Verify private key is encrypted (should be longer than raw key)
        self.assertGreater(len(subwallet.solana_private_key), 100)
    
    def test_subwallet_onetoone_relationship(self):
        """Test that each UserProfile has exactly one Subwallet"""
        # Delete any existing subwallet (created by signal)
        if hasattr(self.user_profile, 'subwallet'):
            self.user_profile.subwallet.delete()
        
        # Create first gaming wallet
        subwallet1 = Subwallet.create_for_profile(self.user_profile)
        
        # Verify OneToOne relationship
        self.assertEqual(self.user_profile.subwallet, subwallet1)
        
        # Creating another should return the existing one, not create a duplicate
        subwallet2 = Subwallet.create_for_profile(self.user_profile)
        self.assertEqual(subwallet1.id, subwallet2.id)  # Should be the same instance
        self.assertEqual(Subwallet.objects.filter(user_profile=self.user_profile).count(), 1)
    
    def test_subwallet_str_representation(self):
        """Test string representation of Subwallet"""
        # Delete any existing subwallet (created by signal)
        if hasattr(self.user_profile, 'subwallet'):
            self.user_profile.subwallet.delete()
        
        subwallet = Subwallet.create_for_profile(self.user_profile)
        expected_str = f"Gaming wallet for {self.user_profile.id}"
        self.assertEqual(str(subwallet), expected_str)
    
    def test_userprofile_automatic_subwallet_creation(self):
        """Test that creating a UserProfile automatically creates a gaming wallet"""
        # Create a new user and profile
        new_user = User.objects.create_user(
            username='newuser',
            email='new@example.com',
            password='newpass123'
        )
        
        # Create profile (should trigger automatic subwallet creation via signal)
        new_profile = UserProfile.objects.create(
            user=new_user,
            solana_wallet='NewWallet456'
        )
        
        # Verify gaming wallet was created automatically
        self.assertTrue(hasattr(new_profile, 'subwallet'))
        self.assertIsNotNone(new_profile.subwallet)
        self.assertEqual(new_profile.subwallet.user_profile, new_profile)
    
    def test_userprofile_gaming_wallet_properties(self):
        """Test UserProfile properties for gaming wallet access"""
        # Delete any existing subwallet (created by signal)
        if hasattr(self.user_profile, 'subwallet'):
            self.user_profile.subwallet.delete()
        
        subwallet = Subwallet.create_for_profile(self.user_profile)
        
        # Test gaming_wallet_address property
        self.assertEqual(self.user_profile.gaming_wallet_address, subwallet.solana_address)
        
        # Test gaming_wallet_balance property
        subwallet.cached_balance = 1.5
        subwallet.save()
        self.assertEqual(self.user_profile.gaming_wallet_balance, 1.5)
    
    def test_userprofile_user_info_includes_gaming_wallet(self):
        """Test that user_info includes gaming wallet information"""
        # Delete any existing subwallet (created by signal)
        if hasattr(self.user_profile, 'subwallet'):
            self.user_profile.subwallet.delete()
        
        subwallet = Subwallet.create_for_profile(self.user_profile)
        subwallet.cached_balance = 2.5
        subwallet.save()
        
        user_info = self.user_profile.user_info()
        
        self.assertIn('gaming_wallet', user_info)
        self.assertIn('gaming_balance', user_info)
        self.assertEqual(user_info['gaming_wallet'], subwallet.solana_address)
        self.assertEqual(user_info['gaming_balance'], 2.5)


class TestSubwalletEncryption(BaseTestCase):
    """Test encryption/decryption of gaming wallet private keys"""
    
    def test_private_key_encryption_decryption(self):
        """Test that private keys are properly encrypted and can be decrypted"""
        test_private_key = "[1,2,3,4,5,6,7,8,9,10]"  # Mock private key format
        
        # Encrypt the key
        encrypted_key = encrypt_private_key(test_private_key)
        
        # In development without cryptography, it falls back to unencrypted
        # So we'll test that the decrypt function works correctly
        decrypted_key = decrypt_private_key(encrypted_key)
        self.assertEqual(decrypted_key, test_private_key)
        
        # If cryptography is available, they should be different
        try:
            from cryptography.fernet import Fernet
            self.assertNotEqual(encrypted_key, test_private_key)
        except ImportError:
            # In development without cryptography, they might be the same
            self.skipTest("Cryptography package not available - using fallback encryption")
    
    def test_subwallet_creates_encrypted_keys(self):
        """Test that Subwallet.create_for_profile stores encrypted private keys"""
        user = User.objects.create_user(username='enctest', password='pass')
        profile = UserProfile.objects.create(user=user)
        
        # Use the auto-created subwallet from signal
        subwallet = profile.subwallet
        
        # Private key should be encrypted (longer than raw format)
        self.assertGreater(len(subwallet.solana_private_key), 50)
        
        # Should be able to decrypt it
        try:
            decrypted = decrypt_private_key(subwallet.solana_private_key)
            # Should be in JSON array format
            self.assertTrue(decrypted.startswith('['))
            self.assertTrue(decrypted.endswith(']'))
        except Exception as e:
            self.fail(f"Failed to decrypt private key: {e}")


class TestSubwalletManager(BaseTestCase):
    """Test the SubwalletManager utility class"""
    
    def setUp(self):
        super().setUp()
        self.profile = UserProfile.objects.create(user=self.user)
        # Delete auto-created subwallet and create our own for testing
        if hasattr(self.profile, 'subwallet'):
            self.profile.subwallet.delete()
        self.subwallet = Subwallet.create_for_profile(self.profile)
    
    @patch('core.wallet.Wallet')
    def test_get_balance(self, mock_wallet_class):
        """Test getting balance for a gaming wallet"""
        # Mock the wallet balance call
        mock_wallet_instance = MagicMock()
        mock_wallet_instance.balance.return_value = 1500000000  # 1.5 SOL in lamports
        mock_wallet_class.return_value = mock_wallet_instance
        
        balance = SubwalletManager.get_balance(self.subwallet)
        
        self.assertEqual(balance, 1500000000)
        mock_wallet_class.assert_called_once_with(public_key=self.subwallet.solana_address)
        mock_wallet_instance.balance.assert_called_once()
    
    @patch('core.wallet.Wallet')
    @patch('core.wallet.decrypt_private_key')
    @patch('solders.keypair.Keypair')
    def test_get_wallet_for_subwallet(self, mock_keypair, mock_decrypt, mock_wallet_class):
        """Test creating a Wallet instance for a gaming wallet"""
        # Mock decryption
        mock_decrypt.return_value = "[1,2,3,4,5]"
        
        # Mock keypair creation
        mock_keypair_instance = MagicMock()
        mock_keypair.from_bytes.return_value = mock_keypair_instance
        
        # Mock wallet creation
        mock_wallet_instance = MagicMock()
        mock_wallet_class.__new__.return_value = mock_wallet_instance
        
        wallet = SubwalletManager.get_wallet_for_subwallet(self.subwallet)
        
        self.assertIsNotNone(wallet)
        mock_decrypt.assert_called_once_with(self.subwallet.solana_private_key)


class TestGamingWalletAPIEndpoints(BaseAPITestCase):
    """Test the gaming wallet API endpoints"""
    
    def setUp(self):
        super().setUp()
        self.user = User.objects.create_user(
            username='apitest',
            email='api@test.com',
            password='testpass123'
        )
        self.profile = UserProfile.objects.create(user=self.user)
        # Delete auto-created subwallet and create our own for testing
        if hasattr(self.profile, 'subwallet'):
            self.profile.subwallet.delete()
        self.subwallet = Subwallet.create_for_profile(self.profile)
        self.token = Token.objects.create(user=self.user)
        
        # Set up authentication headers
        self.auth_headers = {'HTTP_AUTHORIZATION': f'Token {self.token.key}'}
    
    def test_gaming_wallet_balance_endpoint(self):
        """Test the gaming wallet balance endpoint"""
        url = '/api/auth/gaming-wallet/balance/'
        
        with patch('core.wallet.SubwalletManager.get_balance') as mock_get_balance:
            mock_get_balance.return_value = 2000000000  # 2 SOL in lamports
            
            response = self.client.get(url, **self.auth_headers)
            
            self.assertEqual(response.status_code, status.HTTP_200_OK)
            data = response.json()
            self.assertEqual(data['status'], 200)
            self.assertEqual(data['balance_lamports'], 2000000000)
            self.assertEqual(data['balance_sol'], 2.0)
            self.assertEqual(data['gaming_wallet'], self.subwallet.solana_address)
    
    def test_gaming_wallet_balance_unauthorized(self):
        """Test gaming wallet balance endpoint without authentication"""
        url = '/api/auth/gaming-wallet/balance/'
        
        response = self.client.get(url)
        
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
    
    def test_gaming_wallet_info_endpoint(self):
        """Test the gaming wallet info endpoint"""
        url = '/api/auth/gaming-wallet/info/'
        
        # Set some cached balance
        self.subwallet.cached_balance = 1.5
        self.subwallet.save()
        
        response = self.client.get(url, **self.auth_headers)
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data['status'], 200)
        self.assertEqual(data['gaming_wallet']['address'], self.subwallet.solana_address)
        self.assertEqual(data['gaming_wallet']['cached_balance_sol'], 1.5)
    
    @patch('core.views.game_contract')
    def test_verify_transfer_to_gaming_wallet(self, mock_game_contract):
        """Test the transfer verification endpoint"""
        url = '/api/auth/gaming-wallet/verify-transfer/'
        
        # Mock game contract verification
        mock_contract_instance = MagicMock()
        mock_contract_instance.verify_game_transaction.return_value = True
        mock_game_contract = mock_contract_instance
        
        with patch('core.wallet.SubwalletManager.get_balance') as mock_get_balance:
            mock_get_balance.return_value = 1500000000  # 1.5 SOL
            
            data = {
                'transaction_signature': 'test_signature_123',
                'amount': 1.0
            }
            
            response = self.client.post(url, data, format='json', **self.auth_headers)
            
            self.assertEqual(response.status_code, status.HTTP_200_OK)
            response_data = response.json()
            self.assertEqual(response_data['status'], 200)
            self.assertEqual(response_data['new_balance_sol'], 1.5)
    
    def test_verify_transfer_missing_data(self):
        """Test transfer verification with missing data"""
        url = '/api/auth/gaming-wallet/verify-transfer/'
        
        data = {'transaction_signature': 'test_sig'}  # Missing amount
        
        response = self.client.post(url, data, format='json', **self.auth_headers)
        
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        response_data = response.json()
        self.assertEqual(response_data['status'], 400)


class TestUserProfileWithGamingWallet(BaseAPITestCase):
    """Test that existing user endpoints include gaming wallet info"""
    
    def setUp(self):
        super().setUp()
        self.user = User.objects.create_user(
            username='profiletest',
            email='profile@test.com',
            password='testpass123'
        )
        self.profile = UserProfile.objects.create(
            user=self.user,
            solana_wallet='PersonalWallet123'
        )
        # Delete auto-created subwallet and create our own for testing
        if hasattr(self.profile, 'subwallet'):
            self.profile.subwallet.delete()
        self.subwallet = Subwallet.create_for_profile(self.profile)
        self.token = Token.objects.create(user=self.user)
        
        self.auth_headers = {'HTTP_AUTHORIZATION': f'Token {self.token.key}'}
    
    def test_user_profile_includes_gaming_wallet(self):
        """Test that user profile endpoint includes gaming wallet info"""
        url = '/api/auth/profile/'
        
        response = self.client.get(url, **self.auth_headers)
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        user_data = data['user']
        
        self.assertIn('wallet_address', user_data)  # Personal wallet
        self.assertIn('gaming_wallet', user_data)   # Gaming wallet
        self.assertIn('gaming_balance', user_data)  # Gaming balance
        
        self.assertEqual(user_data['wallet_address'], 'PersonalWallet123')
        self.assertEqual(user_data['gaming_wallet'], self.subwallet.solana_address)
        self.assertEqual(user_data['gaming_balance'], 0.0)
    
    def test_login_includes_gaming_wallet(self):
        """Test that login response includes gaming wallet info"""
        url = '/api/auth/login/'
        
        data = {
            'username': 'profiletest',
            'password': 'testpass123'
        }
        
        response = self.client.post(url, data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        response_data = response.json()
        user_data = response_data['user']
        
        self.assertIn('gaming_wallet', user_data)
        self.assertIn('gaming_balance', user_data)
        self.assertEqual(user_data['gaming_wallet'], self.subwallet.solana_address)
    
    def test_register_creates_gaming_wallet(self):
        """Test that user registration automatically creates a gaming wallet"""
        url = '/api/auth/register/'
        
        data = {
            'username': 'newgamer',
            'email': 'newgamer@test.com',
            'password': 'newpass123'
        }
        
        response = self.client.post(url, data, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        response_data = response.json()
        user_data = response_data['user']
        
        # Should have gaming wallet info
        self.assertIn('gaming_wallet', user_data)
        self.assertIn('gaming_balance', user_data)
        self.assertIsNotNone(user_data['gaming_wallet'])
        self.assertEqual(user_data['gaming_balance'], 0.0)
        
        # Verify gaming wallet was actually created in database
        new_user = User.objects.get(username='newgamer')
        new_profile = UserProfile.objects.get(user=new_user)
        self.assertTrue(hasattr(new_profile, 'subwallet'))
        self.assertIsNotNone(new_profile.subwallet)