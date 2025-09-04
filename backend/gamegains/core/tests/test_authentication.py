"""
Tests for authentication API endpoints and user management.
"""
from rest_framework import status
from .base import BaseAPITestCase
from ..models import UserProfile


class AuthenticationAPITestCase(BaseAPITestCase):
    """Test cases for authentication API endpoints"""
    
    def setUp(self):
        """Set up test data"""
        super().setUp()
        self.register_url = '/api/auth/register/'
        self.login_url = '/api/auth/login/'
        self.logout_url = '/api/auth/logout/'
        self.profile_url = '/api/auth/profile/'
        self.link_wallet_url = '/api/auth/link-wallet/'
    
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
        from django.contrib.auth.models import User
        self.assertTrue(User.objects.filter(username=self.test_user_data['username']).exists())
        
        # Verify token was created
        from rest_framework.authtoken.models import Token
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
        self.assertIn('Authentication credentials were not provided', str(response.data))
    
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
        from rest_framework.authtoken.models import Token
        self.assertFalse(Token.objects.filter(key=self.existing_token.key).exists())
    
    def test_user_logout_without_token(self):
        """Test logout without authentication"""
        response = self.client.post(self.logout_url)
        
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn('Authentication credentials were not provided', str(response.data))
    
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
        self.assertIn('Authentication credentials were not provided', str(response.data))
    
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