"""
Test for duplicate UserProfile creation during account registration + wallet linking
"""
from django.contrib.auth.models import User
from rest_framework.test import APITestCase
from rest_framework import status
from core.models import UserProfile, Subwallet


class TestDuplicateUserProfileBug(APITestCase):
    """Test the bug where register + link_wallet creates duplicate UserProfiles"""
    
    def test_register_then_link_wallet_no_duplicates(self):
        """Test: register user -> link wallet -> should have only 1 UserProfile"""
        
        # Step 1: Register new user
        register_data = {
            'username': 'testuser123',
            'email': 'test@example.com', 
            'password': 'testpass123'
        }
        
        register_response = self.client.post('/api/auth/register/', register_data, format='json')
        
        self.assertEqual(register_response.status_code, status.HTTP_201_CREATED)
        register_result = register_response.json()
        token = register_result['token']
        user_id = register_result['user']['id']
        
        # Check state after registration
        user = User.objects.get(id=user_id)
        profiles_after_register = UserProfile.objects.filter(user=user)
        self.assertEqual(profiles_after_register.count(), 1, "Should have exactly 1 UserProfile after registration")
        
        profile = profiles_after_register.first()
        self.assertIsNone(profile.solana_wallet, "Should have no wallet linked initially")
        self.assertFalse(profile.is_anon, "Should not be anonymous")
        
        # Step 2: Link wallet to registered user
        link_data = {
            'wallet_address': 'TestWalletAddress123456789'
        }
        
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {token}')
        link_response = self.client.post('/api/auth/link-wallet/', link_data, format='json')
        
        self.assertEqual(link_response.status_code, status.HTTP_200_OK)
        link_result = link_response.json()
        
        # Check state after wallet linking - THIS IS WHERE THE BUG MIGHT OCCUR
        profiles_after_link = UserProfile.objects.filter(user=user)
        self.assertEqual(profiles_after_link.count(), 1, 
                        f"Should still have exactly 1 UserProfile after wallet linking, but found {profiles_after_link.count()}")
        
        # Verify the profile was updated, not duplicated
        profile_after_link = profiles_after_link.first()
        self.assertEqual(profile_after_link.id, profile.id, "Should be the same UserProfile instance")
        self.assertEqual(profile_after_link.solana_wallet, 'TestWalletAddress123456789', "Wallet should be linked")
        
        # Verify response indicates profile was updated, not created
        self.assertFalse(link_result.get('profile_created', True), "Should indicate profile was NOT created")
        self.assertFalse(link_result.get('merged', True), "Should indicate no merge occurred")
        
        # Verify subwallet exists (should be auto-created)
        self.assertTrue(hasattr(profile_after_link, 'subwallet'), "Should have a gaming wallet")
        
        print(f"✅ Test passed - User {user.username} has {profiles_after_link.count()} UserProfile(s)")
        
    def test_register_then_link_existing_anonymous_wallet(self):
        """Test: create anon wallet user -> register new user -> link same wallet -> should merge"""
        
        # Step 1: Create anonymous wallet user (simulates wallet-only login)
        anon_user = User.objects.create_user(
            username='wallet_temp123',
            email='wallet_temp123@wallet.local',
            password='randompass'
        )
        anon_profile = UserProfile.objects.create(
            user=anon_user,
            solana_wallet='TestWalletAddress123456789',
            is_anon=True
        )
        
        # Step 2: Register new user with different credentials
        register_data = {
            'username': 'realuser456',
            'email': 'real@example.com',
            'password': 'realpass123'
        }
        
        register_response = self.client.post('/api/auth/register/', register_data, format='json')
        self.assertEqual(register_response.status_code, status.HTTP_201_CREATED)
        
        register_result = register_response.json()
        token = register_result['token']
        real_user = User.objects.get(username='realuser456')
        
        # Step 3: Link the same wallet (should trigger merge)
        link_data = {
            'wallet_address': 'TestWalletAddress123456789'
        }
        
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {token}')
        link_response = self.client.post('/api/auth/link-wallet/', link_data, format='json')
        
        self.assertEqual(link_response.status_code, status.HTTP_200_OK)
        link_result = link_response.json()
        
        # Verify merge occurred
        self.assertTrue(link_result.get('merged', False), "Should indicate merge occurred")
        
        # Verify anonymous user was deleted
        self.assertFalse(User.objects.filter(username='wallet_temp123').exists(), 
                        "Anonymous user should be deleted after merge")
        
        # Verify real user has the wallet
        real_profiles = UserProfile.objects.filter(user=real_user)
        self.assertEqual(real_profiles.count(), 1, "Real user should have exactly 1 UserProfile")
        
        real_profile = real_profiles.first()
        self.assertEqual(real_profile.solana_wallet, 'TestWalletAddress123456789')
        self.assertFalse(real_profile.is_anon, "Should not be anonymous after merge")
        
        print(f"✅ Merge test passed - Real user has wallet, anonymous user deleted")