#!/usr/bin/env python3
"""
Register GameGains server for smart contract authorization.
This script registers the current server's public key with the smart contract
so it can resolve games and process payouts.

Usage:
    python register_server.py [--server-pubkey <pubkey>]
"""

import os
import sys
import django
import argparse

# Add the backend directory to Python path
sys.path.append('/gamegains/backend')
sys.path.append('/gamegains/backend/gamegains')

# Set up Django environment
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gamegains.settings')
os.chdir('/gamegains/backend/gamegains')
django.setup()

from core.solana_contract import get_contract
from core.server_auth import ServerAuth
from solders.keypair import Keypair
from solders.pubkey import Pubkey
import json


def load_authority_keypair():
    """Load the authority keypair from Solana config"""
    # In the Docker container, this will be at /root/.config/solana/id.json
    keypair_path = "/root/.config/solana/id.json"
    
    if not os.path.exists(keypair_path):
        raise FileNotFoundError(f"Authority keypair not found at {keypair_path}")
    
    with open(keypair_path, 'r') as f:
        keypair_data = json.load(f)
    
    # Convert JSON array to bytes
    keypair_bytes = bytes(keypair_data)
    return Keypair.from_bytes(keypair_bytes)


def register_current_server():
    """Register the current server (from environment variables)"""
    print("🔐 Registering current server...")
    
    try:
        # Load server auth to get server public key
        server_auth = ServerAuth()
        server_pubkey = Pubkey.from_string(server_auth.public_key)
        return register_server_pubkey(server_pubkey)
        
    except Exception as e:
        print(f"❌ Failed to load server auth: {e}")
        print("   Make sure GAMEGAINS_SERVER_KEY environment variable is set")
        return False


def register_server_pubkey(server_pubkey: Pubkey):
    """Register a specific server public key"""
    try:
        # Load authority keypair
        authority_keypair = load_authority_keypair()
        print(f"✅ Loaded authority keypair: {authority_keypair.pubkey()}")
        
        # Get contract instance
        contract = get_contract()
        print(f"✅ Contract instance created")
        print(f"   Program ID: {contract.program_id}")
        
        print(f"\n🔐 Registering server: {server_pubkey}")
        
        # Register the server
        success, error, register_data = contract.register_server(
            authority_keypair, server_pubkey
        )
        
        if success:
            print("✅ SERVER REGISTERED SUCCESSFULLY!")
            print(f"   Registration Transaction: {register_data['transaction']}")
            print(f"   Server: {register_data['server_pubkey']}")
            print(f"   Authority: {register_data['authority']}")
            print("\n🎮 Server is now authorized for game resolution!")
            return True
        else:
            print(f"❌ SERVER REGISTRATION FAILED: {error}")
            return False
            
    except Exception as e:
        print(f"❌ ERROR: {e}")
        return False


def main():
    parser = argparse.ArgumentParser(
        description="Register GameGains server for smart contract authorization",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
    # Register current server (from environment variables)
    python register_server.py

    # Register specific server public key
    python register_server.py --server-pubkey <pubkey>
        """
    )
    
    parser.add_argument(
        "--server-pubkey",
        help="Specific server public key to register (defaults to current server)"
    )
    
    args = parser.parse_args()
    
    print("🎮 GameGains Server Registration")
    print("=" * 40)
    
    if args.server_pubkey:
        try:
            server_pubkey = Pubkey.from_string(args.server_pubkey)
            success = register_server_pubkey(server_pubkey)
        except Exception as e:
            print(f"❌ Invalid server public key: {e}")
            success = False
    else:
        success = register_current_server()
    
    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()