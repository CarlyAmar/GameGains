#!/usr/bin/env python3
"""
Check users and gaming wallet creation.
"""
import os
import sys
import django

# Add the gamegains directory to Python path
sys.path.append('/gamegains/backend/gamegains')

# Setup Django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gamegains.settings')
django.setup()

from django.contrib.auth.models import User
from core.models import Subwallet, UserProfile

def check_users_and_wallets():
    """Check all users and their gaming wallets"""
    print("🔧 Checking users and gaming wallets...")

    users = User.objects.all()
    print(f"Found {len(users)} users")

    for user in users:
        print(f"\n--- User: {user.username} (ID: {user.id}) ---")

        try:
            profile = UserProfile.objects.get(user=user)
            print(f"✅ UserProfile exists (ID: {profile.id})")

            if hasattr(profile, 'subwallet') and profile.subwallet:
                subwallet = profile.subwallet
                print(f"✅ Gaming wallet exists (ID: {subwallet.id})")
                print(f"   Address: {subwallet.solana_address}")
                print(f"   Private key length: {len(subwallet.solana_private_key) if subwallet.solana_private_key else 'None'}")
                print(f"   Balance: {subwallet.cached_balance} SOL")
            else:
                print("❌ No gaming wallet found!")

        except UserProfile.DoesNotExist:
            print("❌ No UserProfile found!")

    # Also check orphaned subwallets
    subwallets = Subwallet.objects.all()
    print(f"\nTotal subwallets in database: {len(subwallets)}")

if __name__ == "__main__":
    check_users_and_wallets()