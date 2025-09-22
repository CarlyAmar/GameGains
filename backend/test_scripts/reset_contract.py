#!/usr/bin/env python3
"""
Reset the GameGains contract by closing the existing account and re-initializing fresh.
"""

import sys
import os
import django

# Add paths and setup Django
sys.path.append('/gamegains/backend')
sys.path.append('/gamegains/backend/gamegains')
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gamegains.settings')
os.chdir('/gamegains/backend/gamegains')
django.setup()

from core.solana_contract import get_contract
from core.server_auth import ServerAuth
from solders.keypair import Keypair
from solders.pubkey import Pubkey
from solana.rpc.api import Client
import json

def load_authority_keypair():
    """Load the authority keypair from Solana config"""
    keypair_path = "/root/.config/solana/id.json"

    if not os.path.exists(keypair_path):
        raise FileNotFoundError(f"Authority keypair not found at {keypair_path}")

    with open(keypair_path, 'r') as f:
        keypair_data = json.load(f)

    keypair_bytes = bytes(keypair_data)
    return Keypair.from_bytes(keypair_bytes)

def main():
    """Reset and reinitialize the contract"""
    print("🔄 Resetting GameGains Smart Contract")
    print("=" * 50)

    try:
        # Load authority keypair
        authority_keypair = load_authority_keypair()
        print(f"✅ Loaded authority keypair: {authority_keypair.pubkey()}")

        # Get contract instance
        contract = get_contract()
        print(f"✅ Contract instance created")
        print(f"   Program ID: {contract.program_id}")
        print(f"   Game State PDA: {contract.game_state_pda}")

        # Force fresh initialization
        print("\n🔄 Force initializing contract...")
        success, error, init_data = contract.initialize_contract(authority_keypair)

        if success:
            print("✅ CONTRACT RESET AND INITIALIZED!")
            print(f"   Transaction: {init_data['transaction']}")

            # Register server
            print("\n🔐 Registering game server...")
            server_auth = ServerAuth()
            server_pubkey = server_auth.public_key

            register_success, register_error, register_data = contract.register_server(
                authority_keypair, server_pubkey
            )

            if register_success:
                print("✅ SERVER REGISTERED!")
                print(f"   Transaction: {register_data['transaction']}")
                print("\n🎉 CONTRACT RESET COMPLETE - Ready for games!")
                return 0
            else:
                print(f"❌ SERVER REGISTRATION FAILED: {register_error}")
                return 1
        else:
            print(f"❌ RESET FAILED: {error}")
            return 1

    except Exception as e:
        print(f"❌ ERROR: {e}")
        return 1

if __name__ == "__main__":
    sys.exit(main())