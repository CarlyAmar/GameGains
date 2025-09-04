"""
Tests for wallet linking functionality and UserProfile management.
"""
from rest_framework import status
from django.contrib.auth.models import User
from rest_framework.authtoken.models import Token
from .base import BaseAPITestCase
from ..models import UserProfile


class WalletLinkingTestCase(BaseAPITestCase):
    """Test cases specifically for wallet linking functionality"""
    
    def setUp(self):
        """Set up test data for wallet linking tests"""
        super().setUp()
        
        self.link_wallet_url = '/api/auth/link-wallet/'
        self.profile_url = '/api/auth/profile/'
        
        # Create test user
        self.user = User.objects.create_user(
            username='walletuser',
            email='wallet@example.com',
            password='walletpass123'
        )
        self.token = Token.objects.create(user=self.user)
        
    def test_first_wallet_link_creates_profile(self):
        """Test that linking a wallet creates a UserProfile"""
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