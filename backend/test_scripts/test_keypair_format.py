#!/usr/bin/env python3
"""
Test Solana keypair format to understand what we're working with.
"""
import os
import sys
import django

# Add the gamegains directory to Python path
sys.path.append('/gamegains/backend/gamegains')

# Setup Django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gamegains.settings')
django.setup()

from solders.keypair import Keypair

def test_keypair_format():
    """Test how Solana keypairs work"""
    print("🔧 Testing Solana keypair format...")

    # Create a new keypair
    keypair = Keypair()
    print(f"New keypair public key: {keypair.pubkey()}")

    # Check what bytes() gives us
    keypair_bytes = bytes(keypair)
    print(f"bytes(keypair) length: {len(keypair_bytes)}")
    print(f"First 10 bytes: {list(keypair_bytes[:10])}")
    print(f"Last 10 bytes: {list(keypair_bytes[-10:])}")

    # Test reconstruction from full bytes
    try:
        reconstructed = Keypair.from_bytes(keypair_bytes)
        print(f"✅ Reconstructed from full bytes: {reconstructed.pubkey()}")
        print(f"Public keys match: {reconstructed.pubkey() == keypair.pubkey()}")
    except Exception as e:
        print(f"❌ Error reconstructing from full bytes: {e}")

    # Test reconstruction from first 32 bytes
    try:
        reconstructed = Keypair.from_bytes(keypair_bytes[:32])
        print(f"✅ Reconstructed from first 32 bytes: {reconstructed.pubkey()}")
        print(f"Public keys match: {reconstructed.pubkey() == keypair.pubkey()}")
    except Exception as e:
        print(f"❌ Error reconstructing from first 32 bytes: {e}")

    # Test from_seed with first 32 bytes
    try:
        reconstructed = Keypair.from_seed(keypair_bytes[:32])
        print(f"✅ Reconstructed from seed: {reconstructed.pubkey()}")
        print(f"Public keys match: {reconstructed.pubkey() == keypair.pubkey()}")
    except Exception as e:
        print(f"❌ Error reconstructing from seed: {e}")

if __name__ == "__main__":
    test_keypair_format()