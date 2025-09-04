"""
Base test classes and common utilities for core app tests.
"""
from django.test import TestCase
from django.contrib.auth.models import User
from rest_framework.test import APITestCase
from rest_framework.authtoken.models import Token
from rest_framework import status
from django.urls import reverse
from ..wallet import Wallet, SolanaGameContract, SubwalletManager, encrypt_private_key, decrypt_private_key
from ..models import UserProfile, Subwallet
import logging
import json
from unittest.mock import patch, MagicMock

# Set up detailed logging for tests
logging.basicConfig(level=logging.DEBUG, format='%(levelname)s:%(name)s:%(message)s')


class BaseTestCase(TestCase):
    """Base test case with common setup for model tests"""
    
    def setUp(self):
        self.user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='testpass123'
        )


class BaseAPITestCase(APITestCase):
    """Base test case with common setup for API tests"""
    
    def setUp(self):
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
        
        # Test wallet addresses
        self.wallet_address_1 = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
        self.wallet_address_2 = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'