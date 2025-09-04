#!/usr/bin/env python3
"""
GameGains Server Keypair Generation Script

This script generates a server keypair for authenticating smart contract operations.
The keypair should be generated once and then mounted into Docker containers.

Usage:
    python generate_server_keypair.py [--output-dir ./keys]
"""

import argparse
import json
import os
import sys
from pathlib import Path

# Setup Django environment
import django
from django.conf import settings

# Add gamegains directory to Python path
current_dir = os.path.dirname(__file__)
gamegains_dir = os.path.join(current_dir, 'gamegains')
sys.path.insert(0, gamegains_dir)

# Change to gamegains directory for Django to work properly
os.chdir(gamegains_dir)

# Configure Django settings
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gamegains.settings')

# Initialize Django
django.setup()

# Now import our module (we're in gamegains dir now, so import directly)
from core.server_auth import ServerAuth


def generate_keypair(output_dir: str = "./keys"):
    """Generate server keypair and save to files"""
    
    # Convert to absolute path since we changed directories
    if not os.path.isabs(output_dir):
        # Go back to the original backend directory for keys
        backend_dir = os.path.dirname(os.path.dirname(os.getcwd()))
        output_dir = os.path.join(backend_dir, output_dir.lstrip('./'))
    
    # Create output directory
    keys_dir = Path(output_dir)
    keys_dir.mkdir(exist_ok=True, mode=0o700)  # rwx------
    
    print("🔑 Generating GameGains server keypair...")
    
    # Generate keypair
    signing_key, public_key_str = ServerAuth.generate_server_keypair()
    
    # Paths for key files
    private_key_path = keys_dir / "server-keypair.json"
    public_key_path = keys_dir / "server-pubkey.txt"
    env_file_path = keys_dir / "server.env"
    
    # Save public key in readable format
    with open(public_key_path, 'w') as f:
        f.write(public_key_str)
    
    # Create environment file for Docker
    keypair_bytes = signing_key.encode() + signing_key.verify_key.encode()
    keypair_json = json.dumps(list(keypair_bytes))
    
    with open(env_file_path, 'w') as f:
        f.write(f"GAMEGAINS_SERVER_KEY={keypair_json}\n")
        f.write(f"GAMEGAINS_SERVER_PUBKEY={public_key_str}\n")
    
    # Set secure permissions
    os.chmod(private_key_path, 0o600)  # rw-------
    os.chmod(env_file_path, 0o600)     # rw-------
    os.chmod(public_key_path, 0o644)   # rw-r--r--
    
    print(f"✅ Keypair generated successfully!")
    print(f"📁 Keys saved to: {keys_dir.absolute()}")
    print(f"🔐 Private key: {private_key_path}")
    print(f"🔓 Public key: {public_key_path}")
    print(f"⚙️  Environment: {env_file_path}")
    print()
    print(f"🌐 Server Public Key: {public_key_str}")
    print()
    print("📋 Next steps:")
    print("1. Add the server public key to your smart contract using register_server()")
    print("2. Mount the keys directory to your Docker container:")
    print(f"   docker run -v {keys_dir.absolute()}:/app/keys <your-image>")
    print("3. Set environment variable in Docker:")
    print("   --env-file keys/server.env")
    print()
    print("⚠️  IMPORTANT: Keep the private key secure and never commit it to version control!")


def verify_keypair(keys_dir: str = "./keys"):
    """Verify that a keypair can be loaded and used"""
    
    keys_path = Path(keys_dir)
    env_file = keys_path / "server.env"
    
    if not env_file.exists():
        print(f"❌ Environment file not found: {env_file}")
        return False
    
    # Load environment variables from file
    env_vars = {}
    with open(env_file, 'r') as f:
        for line in f:
            if '=' in line and not line.startswith('#'):
                key, value = line.strip().split('=', 1)
                env_vars[key] = value
    
    # Set environment variable temporarily
    old_value = os.environ.get('GAMEGAINS_SERVER_KEY')
    os.environ['GAMEGAINS_SERVER_KEY'] = env_vars.get('GAMEGAINS_SERVER_KEY', '')
    
    try:
        # Test loading the keypair
        server_auth = ServerAuth()
        public_key = server_auth.public_key
        
        # Test signature generation
        signature, nonce, timestamp = server_auth.create_resolve_game_signature(
            game_id="test-verification",
            player_won=True,
            payout_multiplier=200
        )
        
        print(f"✅ Keypair verification successful!")
        print(f"🔓 Public Key: {public_key}")
        print(f"✏️  Test signature: {signature.hex()[:16]}...")
        print(f"🔢 Nonce: {nonce}")
        print(f"⏰ Timestamp: {timestamp}")
        
        return True
        
    except Exception as e:
        print(f"❌ Keypair verification failed: {e}")
        return False
    
    finally:
        # Restore environment
        if old_value is not None:
            os.environ['GAMEGAINS_SERVER_KEY'] = old_value
        else:
            os.environ.pop('GAMEGAINS_SERVER_KEY', None)


def main():
    parser = argparse.ArgumentParser(
        description="Generate or verify GameGains server keypair",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
    # Generate new keypair
    python generate_server_keypair.py

    # Generate keypair in custom directory
    python generate_server_keypair.py --output-dir /secure/keys

    # Verify existing keypair
    python generate_server_keypair.py --verify

    # Verify keypair in custom directory
    python generate_server_keypair.py --verify --output-dir /secure/keys
        """
    )
    
    parser.add_argument(
        "--output-dir", 
        default="./keys",
        help="Directory to save keypair files (default: ./keys)"
    )
    
    parser.add_argument(
        "--verify",
        action="store_true",
        help="Verify existing keypair instead of generating new one"
    )
    
    parser.add_argument(
        "--force",
        action="store_true",
        help="Overwrite existing keypair files"
    )
    
    args = parser.parse_args()
    
    if args.verify:
        success = verify_keypair(args.output_dir)
        sys.exit(0 if success else 1)
    
    # Check if keypair already exists
    keys_dir = Path(args.output_dir)
    env_file = keys_dir / "server.env"
    
    if env_file.exists() and not args.force:
        print(f"❌ Keypair already exists at {env_file}")
        print("Use --force to overwrite or --verify to check existing keypair")
        sys.exit(1)
    
    try:
        generate_keypair(args.output_dir)
    except Exception as e:
        print(f"❌ Failed to generate keypair: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()