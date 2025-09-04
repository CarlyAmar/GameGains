"""
Tests for Django models including UserProfile and related functionality.
"""
from django.contrib.auth.models import User
from django.db import IntegrityError
from .base import BaseTestCase
from ..models import UserProfile


class UserProfileModelTestCase(BaseTestCase):
    """Test cases for the UserProfile model"""
    
    def setUp(self):
        """Set up test data"""
        super().setUp()
        self.wallet_address = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
    
    def test_create_user_profile(self):
        """Test creating a UserProfile"""
        profile = UserProfile.objects.create(
            user=self.user,
            solana_wallet=self.wallet_address
        )
        
        self.assertEqual(profile.user, self.user)
        self.assertEqual(profile.solana_wallet, self.wallet_address)
        self.assertIsNotNone(profile.id)
    
    def test_user_profile_str_representation(self):
        """Test UserProfile string representation"""
        profile = UserProfile.objects.create(
            user=self.user,
            solana_wallet=self.wallet_address
        )
        
        expected_str = f"{profile.id} - {self.user.username}"
        self.assertEqual(str(profile), expected_str)
    
    def test_user_profile_str_without_user(self):
        """Test UserProfile string representation without user"""
        profile = UserProfile.objects.create(
            user=None,
            solana_wallet=self.wallet_address
        )
        
        expected_str = str(profile.id)
        self.assertEqual(str(profile), expected_str)
    
    def test_user_profile_unique_wallet_constraint(self):
        """Test that solana_wallet field has unique constraint"""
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
        profile = UserProfile.objects.create(user=self.user, solana_wallet=None)
        
        self.assertEqual(profile.user, self.user)
        self.assertIsNone(profile.solana_wallet)
    
    def test_user_info_method(self):
        """Test the user_info method returns correct data"""
        profile = UserProfile.objects.create(
            user=self.user,
            solana_wallet=self.wallet_address
        )
        
        user_info = profile.user_info()
        
        self.assertIn('profile_id', user_info)
        self.assertIn('user_id', user_info)
        self.assertIn('username', user_info)
        self.assertIn('solana_wallet', user_info)
        self.assertIn('user', user_info)
        
        self.assertEqual(user_info['profile_id'], profile.id)
        self.assertEqual(user_info['user_id'], self.user.id)
        self.assertEqual(user_info['username'], self.user.username)
        self.assertEqual(user_info['solana_wallet'], self.wallet_address)