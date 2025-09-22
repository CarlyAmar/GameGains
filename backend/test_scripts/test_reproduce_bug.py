#!/usr/bin/env python3
"""
Script to reproduce the UserProfile duplication bug during account creation + wallet linking
"""
import os
import django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gamegains.settings')
django.setup()

from django.contrib.auth.models import User
from django.test import TestCase, Client
from rest_framework.authtoken.models import Token
from core.models import UserProfile, Subwallet
import json


def test_register_then_link_wallet():
    """Test the flow: register account -> link wallet -> check for duplicates"""
    
    client = Client()
    
    print("=== STEP 1: Register new user ===")
    register_data = {
        'username': 'testuser123',
        'email': 'test@example.com',
        'password': 'testpass123'
    }
    
    register_response = client.post(
        '/api/auth/register/', 
        data=json.dumps(register_data), 
        content_type='application/json'
    )
    
    print(f"Register response status: {register_response.status_code}")
    if register_response.status_code == 201:
        register_result = register_response.json()
        token = register_result.get('token')
        user_id = register_result.get('user', {}).get('id')
        print(f"User created with ID: {user_id}, Token: {token[:10]}...")
        
        # Check database state after registration
        print(f"\nAfter registration:")
        print(f"  Users: {User.objects.count()}")
        print(f"  UserProfiles: {UserProfile.objects.count()}")
        print(f"  Subwallets: {Subwallet.objects.count()}")
        
        # List all profiles
        for profile in UserProfile.objects.all():
            print(f"  Profile {profile.id}: user={profile.user.id if profile.user else None}, wallet={profile.solana_wallet}")
    else:
        print(f"Registration failed: {register_response.content}")
        return
    
    print("\n=== STEP 2: Link wallet to registered user ===")
    link_data = {
        'wallet_address': 'TestWalletAddress123456789'
    }
    
    link_response = client.post(
        '/api/auth/link-wallet/', 
        data=json.dumps(link_data),
        content_type='application/json',
        HTTP_AUTHORIZATION=f'Token {token}'
    )
    
    print(f"Link wallet response status: {link_response.status_code}")
    if link_response.status_code == 200:
        link_result = link_response.json()
        print(f"Link result: {link_result}")
        
        # Check database state after wallet linking
        print(f"\nAfter wallet linking:")
        print(f"  Users: {User.objects.count()}")
        print(f"  UserProfiles: {UserProfile.objects.count()}")
        print(f"  Subwallets: {Subwallet.objects.count()}")
        
        # List all profiles for the user
        user = User.objects.get(id=user_id)
        profiles = UserProfile.objects.filter(user=user)
        print(f"  User {user.username} has {profiles.count()} profiles:")
        for profile in profiles:
            print(f"    Profile {profile.id}: wallet={profile.solana_wallet}, anon={profile.is_anon}")
            
        # Check for subwallets
        for profile in profiles:
            if hasattr(profile, 'subwallet'):
                print(f"    Profile {profile.id} has subwallet: {profile.subwallet.solana_address[:8]}...")
            else:
                print(f"    Profile {profile.id} has NO subwallet")
                
        # Check if this created duplicates
        if profiles.count() > 1:
            print(f"\n❌ BUG CONFIRMED: User has {profiles.count()} UserProfiles!")
        else:
            print(f"\n✅ No duplicates found")
            
    else:
        print(f"Wallet linking failed: {link_response.content}")


if __name__ == '__main__':
    # Clean up any existing test data
    User.objects.filter(username='testuser123').delete()
    UserProfile.objects.filter(solana_wallet='TestWalletAddress123456789').delete()
    
    test_register_then_link_wallet()