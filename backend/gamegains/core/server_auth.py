"""
Server authentication utilities for GameGains smart contract.
Handles ed25519 signature generation for secure server-only operations.
"""

import time
import secrets
from nacl.signing import SigningKey
from nacl.encoding import RawEncoder
from solders.pubkey import Pubkey
from typing import Tuple, Optional
import json
import os


class ServerAuth:
    """Handles server authentication for GameGains smart contract operations."""
    
    def __init__(self, private_key_path: Optional[str] = None):
        """
        Initialize server authentication.
        
        Args:
            private_key_path: Path to server private key file. If None, looks for keys automatically.
        """
        self.signing_key = self._initialize_signing_key(private_key_path)
    
    def _initialize_signing_key(self, private_key_path: Optional[str] = None) -> SigningKey:
        """
        Initialize signing key from various sources.
        
        Args:
            private_key_path: Optional explicit path to private key file
            
        Returns:
            SigningKey instance for server authentication
            
        Raises:
            ValueError: If no valid private key is found
        """
        # Try explicit path first
        if private_key_path:
            return self._load_private_key(private_key_path)
        
        # Check for file path from environment (Docker mounted keys)
        key_path = os.getenv('GAMEGAINS_SERVER_KEY_PATH')
        if key_path and os.path.exists(key_path):
            return self._load_private_key(key_path)
        
        # Fall back to environment variable
        key_data = os.getenv('GAMEGAINS_SERVER_KEY')
        if not key_data:
            raise ValueError(
                "No server private key provided. Set one of:\n"
                "- GAMEGAINS_SERVER_KEY_PATH (file path)\n"
                "- GAMEGAINS_SERVER_KEY (hex string or JSON array)"
            )
        
        # Parse key data from environment variable
        return self._parse_key_data(key_data)
    
    def _parse_key_data(self, key_data: str) -> SigningKey:
        """
        Parse key data from environment variable.
        
        Args:
            key_data: Key data as hex string or JSON array
            
        Returns:
            SigningKey instance
            
        Raises:
            ValueError: If key data format is invalid
        """
        # Try hex format first
        try:
            key_bytes = bytes.fromhex(key_data)
            if len(key_bytes) == 32:
                return SigningKey(key_bytes)
            elif len(key_bytes) == 64:
                # Solana keypair format - take first 32 bytes
                return SigningKey(key_bytes[:32])
            else:
                raise ValueError(f"Invalid key length: {len(key_bytes)} bytes")
        except ValueError:
            # Try JSON format
            try:
                key_array = json.loads(key_data)
                if not isinstance(key_array, list) or len(key_array) < 32:
                    raise ValueError("JSON key array must have at least 32 elements")
                key_bytes = bytes(key_array[:32])  # Take first 32 bytes for private key
                return SigningKey(key_bytes)
            except (json.JSONDecodeError, TypeError) as e:
                raise ValueError(f"Invalid key format - must be hex string or JSON array: {e}")

    @property
    def public_key(self) -> Pubkey:
        """Get the server's public key."""
        verify_key_bytes = self.signing_key.verify_key.encode()
        return Pubkey(verify_key_bytes)
    
    @property  
    def public_key_bytes(self) -> bytes:
        """Get public key as raw bytes (32 bytes)"""
        return bytes(self.signing_key.verify_key.encode())
    
    def _load_private_key(self, key_path: str) -> SigningKey:
        """Load private key from file."""
        if not os.path.exists(key_path):
            raise FileNotFoundError(f"Private key file not found: {key_path}")
        
        with open(key_path, 'rb') as f:
            key_data = f.read()
        
        # Support different key formats
        if len(key_data) == 32:
            # Raw 32-byte private key
            return SigningKey(key_data)
        elif len(key_data) == 64:
            # 64-byte keypair (Solana format)
            return SigningKey(key_data[:32])
        else:
            # Try JSON format
            try:
                key_array = json.loads(key_data.decode())
                key_bytes = bytes(key_array[:32])
                return SigningKey(key_bytes)
            except (json.JSONDecodeError, ValueError) as e:
                raise ValueError(f"Invalid private key format: {e}")
    
    def generate_nonce(self) -> int:
        """Generate a cryptographically secure random nonce."""
        return secrets.randbits(64)
    
    def get_current_timestamp(self) -> int:
        """Get current Unix timestamp."""
        return int(time.time())
    
    def create_resolve_game_signature(
        self,
        game_id: str,
        player_won: bool,
        payout_multiplier: int,
        nonce: Optional[int] = None,
        timestamp: Optional[int] = None
    ) -> Tuple[bytes, int, int]:
        """
        Create signature for resolve_game function call.
        
        Args:
            game_id: Unique game identifier
            player_won: Whether player won the game
            payout_multiplier: Payout multiplier (e.g., 200 = 2.00x)
            nonce: Optional nonce (generates if not provided)
            timestamp: Optional timestamp (uses current if not provided)
        
        Returns:
            Tuple of (signature_bytes, nonce, timestamp)
        """
        if nonce is None:
            nonce = self.generate_nonce()
        if timestamp is None:
            timestamp = self.get_current_timestamp()
        
        # Create message matching contract format
        message = f"resolve_game:{game_id}:{player_won}:{payout_multiplier}:{nonce}:{timestamp}"
        message_bytes = message.encode('utf-8')
        
        # Sign the message
        signature = self.signing_key.sign(message_bytes, encoder=RawEncoder)
        
        return signature.signature, nonce, timestamp
    
    def verify_signature_format(self, signature: bytes) -> bool:
        """Verify signature is correct format (64 bytes)."""
        return len(signature) == 64
    
    @classmethod
    def generate_server_keypair(cls, output_path: Optional[str] = None) -> Tuple[SigningKey, str]:
        """
        Generate a new server keypair for testing/setup.
        
        Args:
            output_path: Optional path to save private key
        
        Returns:
            Tuple of (SigningKey, public_key_string)
        """
        signing_key = SigningKey.generate()
        public_key = Pubkey(signing_key.verify_key.encode())
        
        if output_path:
            # Save as JSON array (Solana format)
            keypair_bytes = signing_key.encode() + signing_key.verify_key.encode()
            keypair_array = list(keypair_bytes)
            
            with open(output_path, 'w') as f:
                json.dump(keypair_array, f)
            
            print(f"Server keypair saved to {output_path}")
        
        return signing_key, str(public_key)


# Example usage and testing utilities
if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(description="GameGains Server Authentication Utilities")
    parser.add_argument("--generate-keypair", action="store_true", help="Generate new server keypair")
    parser.add_argument("--output", "-o", help="Output path for generated keypair")
    parser.add_argument("--test-signature", action="store_true", help="Test signature generation")
    
    args = parser.parse_args()
    
    if args.generate_keypair:
        signing_key, public_key = ServerAuth.generate_server_keypair(args.output)
        print(f"Generated server keypair:")
        print(f"Public Key: {public_key}")
        print(f"Add this public key to your contract using register_server()")
    
    elif args.test_signature:
        # Test signature generation
        try:
            server_auth = ServerAuth()
            signature, nonce, timestamp = server_auth.create_resolve_game_signature(
                game_id="test-game-123",
                player_won=True,
                payout_multiplier=200
            )
            
            print("Test signature generated successfully:")
            print(f"Signature: {signature.hex()}")
            print(f"Nonce: {nonce}")
            print(f"Timestamp: {timestamp}")
            print(f"Public Key: {server_auth.public_key}")
            
        except Exception as e:
            print(f"Error: {e}")
            print("Make sure GAMEGAINS_SERVER_KEY environment variable is set")
    
    else:
        parser.print_help()