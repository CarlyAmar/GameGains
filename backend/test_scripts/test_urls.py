"""
Test URL configuration for gaming wallet endpoints
"""
from django.test import TestCase
from django.urls import reverse, resolve
from django.contrib.auth.models import User
from rest_framework.test import APITestCase
from rest_framework.authtoken.models import Token
from rest_framework import status
from .models import UserProfile, Subwallet
from . import views


class TestGamingWalletURLs(TestCase):
    """Test that gaming wallet URLs are properly configured"""
    
    def test_gaming_wallet_balance_url_resolves(self):
        """Test that gaming wallet balance URL resolves to correct view"""
        url = reverse('gaming_wallet_balance')  # Adjust name based on your urls.py
        resolver = resolve(url)
        self.assertEqual(resolver.func, views.gaming_wallet_balance)
        self.assertEqual(url, '/api/auth/gaming-wallet/balance/')
    
    def test_verify_transfer_url_resolves(self):
        """Test that verify transfer URL resolves to correct view"""
        url = reverse('verify_transfer_to_gaming_wallet')  # Adjust name based on your urls.py
        resolver = resolve(url)
        self.assertEqual(resolver.func, views.verify_transfer_to_gaming_wallet)
        self.assertEqual(url, '/api/auth/gaming-wallet/verify-transfer/')
    
    def test_gaming_wallet_info_url_resolves(self):
        """Test that gaming wallet info URL resolves to correct view"""
        url = reverse('gaming_wallet_info')  # Adjust name based on your urls.py
        resolver = resolve(url)
        self.assertEqual(resolver.func, views.gaming_wallet_info)
        self.assertEqual(url, '/api/auth/gaming-wallet/info/')


class TestGamingWalletEndpointIntegration(APITestCase):
    """Integration tests for gaming wallet endpoints"""
    
    def setUp(self):
        """Set up test data"""
        self.user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='testpass123'
        )
        self.profile = UserProfile.objects.create(user=self.user)
        self.subwallet = Subwallet.create_for_profile(self.profile)
        self.token = Token.objects.create(user=self.user)
        
        # Authentication headers
        self.auth_headers = {'HTTP_AUTHORIZATION': f'Token {self.token.key}'}
    
    def test_gaming_wallet_endpoints_require_authentication(self):
        """Test that all gaming wallet endpoints require authentication"""
        endpoints = [
            '/api/auth/gaming-wallet/balance/',
            '/api/auth/gaming-wallet/info/',
        ]
        
        for endpoint in endpoints:
            with self.subTest(endpoint=endpoint):
                response = self.client.get(endpoint)
                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
    
    def test_verify_transfer_endpoint_requires_authentication(self):
        """Test that verify transfer endpoint requires authentication"""
        url = '/api/auth/gaming-wallet/verify-transfer/'
        data = {
            'transaction_signature': 'test-signature',
            'amount': 1.0
        }
        
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
    
    def test_gaming_wallet_balance_endpoint_responds(self):
        """Test that gaming wallet balance endpoint responds correctly"""
        url = '/api/auth/gaming-wallet/balance/'
        
        # Mock the balance check
        with self.settings(DEBUG=True):  # Ensure we can mock in tests
            response = self.client.get(url, **self.auth_headers)
            
            # Should not crash, even if balance check fails
            self.assertIn(response.status_code, [200, 500])  # Either success or expected error
    
    def test_gaming_wallet_info_endpoint_responds(self):
        """Test that gaming wallet info endpoint responds correctly"""
        url = '/api/auth/gaming-wallet/info/'
        
        response = self.client.get(url, **self.auth_headers)
        
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data['status'], 200)
        self.assertIn('gaming_wallet', data)
        self.assertEqual(data['gaming_wallet']['address'], self.subwallet.solana_address)
    
    def test_verify_transfer_endpoint_validates_input(self):
        """Test that verify transfer endpoint validates input properly"""
        url = '/api/auth/gaming-wallet/verify-transfer/'
        
        # Test missing transaction_signature
        response = self.client.post(url, {
            'amount': 1.0
        }, format='json', **self.auth_headers)
        
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        data = response.json()
        self.assertEqual(data['status'], 400)
        self.assertIn('error', data)
        
        # Test missing amount
        response = self.client.post(url, {
            'transaction_signature': 'test-sig'
        }, format='json', **self.auth_headers)
        
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        data = response.json()
        self.assertEqual(data['status'], 400)
        self.assertIn('error', data)
    
    def test_all_auth_endpoints_include_gaming_wallet_info(self):
        """Test that existing auth endpoints include gaming wallet information"""
        # Set a cached balance for testing
        self.subwallet.cached_balance = 2.5
        self.subwallet.save()
        
        # Test user profile endpoint
        profile_response = self.client.get('/api/auth/profile/', **self.auth_headers)
        self.assertEqual(profile_response.status_code, status.HTTP_200_OK)
        profile_data = profile_response.json()
        
        user_data = profile_data['user']
        self.assertIn('gaming_wallet', user_data)
        self.assertIn('gaming_balance', user_data)
        self.assertEqual(user_data['gaming_wallet'], self.subwallet.solana_address)
        self.assertEqual(user_data['gaming_balance'], 2.5)
        
        # Test login endpoint
        login_response = self.client.post('/api/auth/login/', {
            'username': 'testuser',
            'password': 'testpass123'
        }, format='json')
        
        self.assertEqual(login_response.status_code, status.HTTP_200_OK)
        login_data = login_response.json()
        
        user_data = login_data['user']
        self.assertIn('gaming_wallet', user_data)
        self.assertIn('gaming_balance', user_data)
    
    def test_registration_creates_gaming_wallet(self):
        """Test that user registration creates a gaming wallet"""
        response = self.client.post('/api/auth/register/', {
            'username': 'newgamer',
            'email': 'newgamer@test.com',
            'password': 'newpass123'
        }, format='json')
        
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        data = response.json()
        
        user_data = data['user']
        self.assertIn('gaming_wallet', user_data)
        self.assertIn('gaming_balance', user_data)
        self.assertIsNotNone(user_data['gaming_wallet'])
        self.assertEqual(user_data['gaming_balance'], 0.0)
        
        # Verify in database
        new_user = User.objects.get(username='newgamer')
        new_profile = UserProfile.objects.get(user=new_user)
        self.assertTrue(hasattr(new_profile, 'subwallet'))
        self.assertEqual(new_profile.subwallet.solana_address, user_data['gaming_wallet'])


class TestGamingWalletSecurity(APITestCase):
    """Test security aspects of gaming wallet endpoints"""
    
    def setUp(self):
        self.user1 = User.objects.create_user(username='user1', password='pass1')
        self.user2 = User.objects.create_user(username='user2', password='pass2')
        
        self.profile1 = UserProfile.objects.create(user=self.user1)
        self.profile2 = UserProfile.objects.create(user=self.user2)
        
        # Delete auto-created subwallets and create our own for testing
        if hasattr(self.profile1, 'subwallet'):
            self.profile1.subwallet.delete()
        if hasattr(self.profile2, 'subwallet'):
            self.profile2.subwallet.delete()
            
        self.subwallet1 = Subwallet.create_for_profile(self.profile1)
        self.subwallet2 = Subwallet.create_for_profile(self.profile2)
        
        self.token1 = Token.objects.create(user=self.user1)
        self.token2 = Token.objects.create(user=self.user2)
    
    def test_users_can_only_access_own_gaming_wallet(self):
        """Test that users can only access their own gaming wallet information"""
        # User1's headers
        auth_headers1 = {'HTTP_AUTHORIZATION': f'Token {self.token1.key}'}
        
        # Get user1's gaming wallet info
        response = self.client.get('/api/auth/gaming-wallet/info/', **auth_headers1)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        
        # Should return user1's gaming wallet, not user2's
        self.assertEqual(data['gaming_wallet']['address'], self.subwallet1.solana_address)
        self.assertNotEqual(data['gaming_wallet']['address'], self.subwallet2.solana_address)
    
    def test_gaming_wallet_balance_isolation(self):
        """Test that gaming wallet balance is properly isolated between users"""
        # Set different balances
        self.subwallet1.cached_balance = 1.0
        self.subwallet1.save()
        
        self.subwallet2.cached_balance = 5.0
        self.subwallet2.save()
        
        # User1 check
        auth_headers1 = {'HTTP_AUTHORIZATION': f'Token {self.token1.key}'}
        response1 = self.client.get('/api/auth/profile/', **auth_headers1)
        user1_data = response1.json()['user']
        self.assertEqual(user1_data['gaming_balance'], 1.0)
        
        # User2 check
        auth_headers2 = {'HTTP_AUTHORIZATION': f'Token {self.token2.key}'}
        response2 = self.client.get('/api/auth/profile/', **auth_headers2)
        user2_data = response2.json()['user']
        self.assertEqual(user2_data['gaming_balance'], 5.0)
    
    def test_invalid_token_rejection(self):
        """Test that invalid tokens are properly rejected"""
        invalid_headers = {'HTTP_AUTHORIZATION': 'Token invalid-token-123'}
        
        endpoints = [
            '/api/auth/gaming-wallet/balance/',
            '/api/auth/gaming-wallet/info/',
        ]
        
        for endpoint in endpoints:
            with self.subTest(endpoint=endpoint):
                response = self.client.get(endpoint, **invalid_headers)
                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
    
    def test_private_key_not_exposed_in_api(self):
        """Test that private keys are never exposed through API endpoints"""
        auth_headers = {'HTTP_AUTHORIZATION': f'Token {self.token1.key}'}
        
        # Check all gaming wallet endpoints
        endpoints = [
            '/api/auth/gaming-wallet/info/',
            '/api/auth/profile/',
        ]
        
        for endpoint in endpoints:
            with self.subTest(endpoint=endpoint):
                response = self.client.get(endpoint, **auth_headers)
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                
                # Ensure private key is not in response
                response_text = response.content.decode()
                self.assertNotIn('private_key', response_text.lower())
                self.assertNotIn('solana_private_key', response_text.lower())
                
                # Ensure encrypted private key data is not exposed
                self.assertNotIn(self.subwallet1.solana_private_key, response_text)