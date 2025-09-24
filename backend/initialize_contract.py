#!/usr/bin/env python3
"""
Initialize the GameGains smart contract on Solana devnet.
This script should be run once to set up the contract state.
"""

import os
import sys
import time
import django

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


def main():
    """Initialize the contract"""
    print("🎮 Initializing GameGains Smart Contract")
    print("=" * 50)
    
    try:
        # Load authority keypair
        authority_keypair = load_authority_keypair()
        print(f"✅ Loaded authority keypair: {authority_keypair.pubkey()}")
        
        # Get contract instance
        contract = get_contract()
        print(f"✅ Contract instance created")
        print(f"   Program ID: {contract.program_id}")
        print(f"   Treasury: {contract.treasury_pubkey}")
        print(f"   Game State PDA: {contract.game_state_pda}")
        
        # Check if contract is already initialized with retries
        print("\n🔍 Checking if contract is already initialized...")
        max_retries = 10
        retry_delay = 5

        for attempt in range(max_retries):
            try:
                print(f"   Attempt {attempt + 1}/{max_retries}...")
                # Try to fetch the game state account
                game_state_info = contract.connection.get_account_info(contract.game_state_pda)
                if game_state_info.value is not None:
                    print("✅ Contract is already initialized, skipping initialization")
                    success = True
                    init_data = {
                        'transaction': 'already_initialized',
                        'authority': str(authority_keypair.pubkey()),
                        'treasury': str(contract.treasury_pubkey),
                        'game_state_pda': str(contract.game_state_pda)
                    }
                    break
                else:
                    print("📝 Contract not initialized, proceeding with initialization...")
                    success, error, init_data = contract.initialize_contract(authority_keypair)
                    break
            except Exception as e:
                error_msg = str(e)
                print(f"🔍 Attempt {attempt + 1} failed: {error_msg}")

                # Check for specific program not found error
                if "program that does not exist" in error_msg or "ProgramAccountNotFound" in error_msg:
                    print("   ⚠️  Contract program not found on blockchain yet")
                    if attempt < max_retries - 1:
                        print(f"   Waiting {retry_delay} seconds for program to become available...")
                        time.sleep(retry_delay)
                        continue
                    else:
                        print("   ❌ Program still not found after all retries")
                        print("   This indicates the contract deployment may have failed")
                        return 1

                if attempt < max_retries - 1:
                    print(f"   Retrying in {retry_delay} seconds...")
                    time.sleep(retry_delay)
                else:
                    print("📝 All attempts failed, proceeding with initialization...")
                    success, error, init_data = contract.initialize_contract(authority_keypair)
                    break
        
        if success:
            print("✅ CONTRACT INITIALIZED SUCCESSFULLY!")
            print(f"   Transaction: {init_data['transaction']}")
            print(f"   Authority: {init_data['authority']}")
            print(f"   Treasury: {init_data['treasury']}")
            print(f"   Game State PDA: {init_data['game_state_pda']}")
            
            # Automatically register the server after initialization
            print("\n🔐 Registering game server...")
            try:
                # Load server auth to get server public key
                server_auth = ServerAuth()
                server_pubkey = server_auth.public_key  # This is already a Pubkey object
                
                print(f"   Server pubkey: {server_pubkey}")
                
                # Check if server is already registered by trying to register it
                print("🔍 Checking server registration status...")
                register_success, register_error, register_data = contract.register_server(
                    authority_keypair, server_pubkey
                )
                
                if register_success:
                    print("✅ SERVER REGISTERED SUCCESSFULLY!")
                    print(f"   Registration Transaction: {register_data['transaction']}")
                    print(f"   Server: {register_data['server_pubkey']}")
                else:
                    print(f"❌ SERVER REGISTRATION FAILED: {register_error}")
                    print("   Contract is initialized but server is not authorized!")
                    print("   You'll need to manually register the server to enable payouts.")
                    return 1
                    
            except Exception as e:
                print(f"❌ ERROR DURING SERVER REGISTRATION: {e}")
                print("   Contract is initialized but server registration failed!")
                print("   Check that GAMEGAINS_SERVER_KEY environment variable is set.")
                return 1
                
            print("\n🎉 DEPLOYMENT COMPLETE!")
            print("   ✅ Contract initialized")
            print("   ✅ Server authorized")
            print("   🎮 Ready for game transactions!")
            return 0
        else:
            print(f"❌ INITIALIZATION FAILED: {error}")
            return 1
            
    except Exception as e:
        print(f"❌ ERROR: {e}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
