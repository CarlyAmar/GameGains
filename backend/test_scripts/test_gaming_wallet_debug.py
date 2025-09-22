#!/usr/bin/env python3
"""
Quick debug script to test gaming wallet private key decryption and keypair reconstruction.
"""
import os
import sys
import django

# Add the gamegains directory to Python path
sys.path.append('/gamegains/backend/gamegains')

# Setup Django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gamegains.settings')
django.setup()

from core.models import Subwallet, UserProfile
from core.wallet import SubwalletManager, decrypt_private_key
import json

def test_gaming_wallets():
    """Test all gaming wallets to see which ones have issues"""
    print("🔧 Testing all gaming wallets...")

    subwallets = Subwallet.objects.all()
    print(f"Found {len(subwallets)} gaming wallets")

    for subwallet in subwallets:
        print(f"\n--- Testing Subwallet {subwallet.id} ---")
        print(f"User: {subwallet.user_profile.user.username}")
        print(f"Address: {subwallet.solana_address}")
        print(f"Private key length: {len(subwallet.solana_private_key) if subwallet.solana_private_key else 'None'}")

        if not subwallet.solana_private_key:
            print("❌ No private key stored!")
            continue

        try:
            # Test decryption
            decrypted = decrypt_private_key(subwallet.solana_private_key)
            print(f"✅ Decryption successful, length: {len(decrypted)}")

            # Test JSON parsing
            private_key_list = json.loads(decrypted)
            print(f"✅ JSON parsing successful, array length: {len(private_key_list)}")

            # Test bytes conversion
            private_key_bytes = bytes(private_key_list)
            print(f"✅ Bytes conversion successful, length: {len(private_key_bytes)}")

            # Test wallet creation
            wallet = SubwalletManager.get_wallet_for_subwallet(subwallet)
            if wallet:
                print(f"✅ Wallet creation successful, public key: {wallet.public_key}")
            else:
                print("❌ Wallet creation failed!")

        except Exception as e:
            print(f"❌ Error: {type(e).__name__}: {e}")

if __name__ == "__main__":
    test_gaming_wallets()