#!/usr/bin/env python3
"""
Debug ed25519 signature verification instruction format.
This script helps identify issues with the ed25519 instruction construction.
"""

import os
import sys
import django
import struct
from solders.pubkey import Pubkey
from solders.instruction import Instruction

# Setup Django environment
os.chdir('/gamegains/backend')
sys.path.insert(0, '/gamegains/backend')
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'gamegains.settings')
django.setup()

from gamegains.core.server_auth import ServerAuth
from gamegains.core.solana_contract import SolanaGameContract


def analyze_ed25519_instruction_data(message: bytes, signature: bytes, pubkey: bytes):
    """Analyze the ed25519 instruction data format step by step"""
    
    print("🔍 Ed25519 Instruction Data Analysis")
    print("=" * 50)
    
    print(f"Message: {message}")
    print(f"Message (bytes): {message.hex()}")
    print(f"Message length: {len(message)}")
    print(f"Signature: {signature.hex()}")
    print(f"Signature length: {len(signature)}")
    print(f"Public key: {pubkey.hex()}")
    print(f"Public key length: {len(pubkey)}")
    print()
    
    # Build instruction data step by step
    instruction_data = bytearray()
    
    print("Building instruction data:")
    
    # Number of signatures (1)
    instruction_data.extend([1])
    print(f"1. Num signatures: 1 -> {[1]}")
    
    # Signature offset (starts at byte 16)
    instruction_data.extend([16, 0])  # u16 little endian
    print(f"2. Signature offset: 16 -> {[16, 0]}")
    
    # Signature instruction index (0 = this instruction)
    instruction_data.extend([0, 0])  # u16 little endian
    print(f"3. Signature instruction index: 0 -> {[0, 0]}")
    
    # Public key offset (starts after signature: 16 + 64 = 80)
    instruction_data.extend([80, 0])  # u16 little endian
    print(f"4. Public key offset: 80 -> {[80, 0]}")
    
    # Public key instruction index (0 = this instruction)
    instruction_data.extend([0, 0])  # u16 little endian
    print(f"5. Public key instruction index: 0 -> {[0, 0]}")
    
    # Message data offset (starts after pubkey: 80 + 32 = 112)
    instruction_data.extend([112, 0])  # u16 little endian
    print(f"6. Message data offset: 112 -> {[112, 0]}")
    
    # Message data size
    message_len = len(message)
    instruction_data.extend([message_len & 0xFF, (message_len >> 8) & 0xFF])
    print(f"7. Message data size: {message_len} -> {[message_len & 0xFF, (message_len >> 8) & 0xFF]}")
    
    # Message instruction index (0 = this instruction)
    instruction_data.extend([0, 0])  # u16 little endian
    print(f"8. Message instruction index: 0 -> {[0, 0]}")
    
    print(f"Header size so far: {len(instruction_data)} bytes")
    
    # Add signature (64 bytes)
    instruction_data.extend(signature)
    print(f"9. Added signature (64 bytes), total size: {len(instruction_data)}")
    
    # Add public key (32 bytes)
    instruction_data.extend(pubkey)
    print(f"10. Added public key (32 bytes), total size: {len(instruction_data)}")
    
    # Add message
    instruction_data.extend(message)
    print(f"11. Added message ({len(message)} bytes), total size: {len(instruction_data)}")
    
    print()
    print("Final instruction data:")
    print(f"Total length: {len(instruction_data)} bytes")
    print(f"Hex dump: {bytes(instruction_data).hex()}")
    print()
    
    # Verify offsets
    print("Verifying offsets:")
    print(f"Expected signature at offset 16: {bytes(instruction_data)[16:80].hex()}")
    print(f"Actual signature:               {signature.hex()}")
    print(f"Match: {bytes(instruction_data)[16:80] == signature}")
    print()
    
    print(f"Expected pubkey at offset 80: {bytes(instruction_data)[80:112].hex()}")
    print(f"Actual pubkey:                {pubkey.hex()}")
    print(f"Match: {bytes(instruction_data)[80:112] == pubkey}")
    print()
    
    print(f"Expected message at offset 112: {bytes(instruction_data)[112:112+len(message)].hex()}")
    print(f"Actual message:                 {message.hex()}")
    print(f"Match: {bytes(instruction_data)[112:112+len(message)] == message}")
    
    return bytes(instruction_data)


def compare_with_working_format():
    """Compare our format with Solana documentation"""
    print("\n📚 Comparing with Solana Ed25519 Documentation")
    print("=" * 50)
    
    print("Expected Ed25519 instruction format (from Solana docs):")
    print("struct Ed25519SignatureOffsets {")
    print("    signature_offset: u16,")
    print("    signature_instruction_index: u16,")
    print("    public_key_offset: u16,")
    print("    public_key_instruction_index: u16,")
    print("    message_data_offset: u16,")
    print("    message_data_size: u16,")
    print("    message_instruction_index: u16,")
    print("}")
    print()
    print("Full format:")
    print("num_signatures: u8")
    print("Ed25519SignatureOffsets[num_signatures]")
    print("signature_data")
    print("public_key_data")
    print("message_data")


def test_signature_verification():
    """Test the signature verification components"""
    print("\n🧪 Testing Signature Verification Components")
    print("=" * 50)
    
    try:
        # Create test data
        server_auth = ServerAuth()
        game_id = "test-debug-123"
        player_won = True
        payout_multiplier = 200
        
        print(f"Test parameters:")
        print(f"  Game ID: {game_id}")
        print(f"  Player won: {player_won}")
        print(f"  Payout multiplier: {payout_multiplier}")
        print()
        
        # Generate signature
        signature_bytes, nonce, timestamp = server_auth.create_resolve_game_signature(
            game_id=game_id,
            player_won=player_won,
            payout_multiplier=payout_multiplier
        )
        
        signed_message = f"resolve_game:{game_id}:{player_won}:{payout_multiplier}:{nonce}:{timestamp}"
        message_bytes = signed_message.encode('utf-8')
        
        print(f"Generated signature:")
        print(f"  Message: {signed_message}")
        print(f"  Nonce: {nonce}")
        print(f"  Timestamp: {timestamp}")
        print(f"  Signature: {signature_bytes.hex()}")
        print(f"  Public key: {server_auth.public_key}")
        print()
        
        # Test with nacl verification (should work)
        print("Testing nacl signature verification:")
        try:
            server_auth.signing_key.verify_key.verify(message_bytes, signature_bytes)
            print("✅ nacl verification passed")
        except Exception as e:
            print(f"❌ nacl verification failed: {e}")
        
        # Analyze ed25519 instruction
        instruction_data = analyze_ed25519_instruction_data(
            message_bytes, signature_bytes, server_auth.public_key_bytes
        )
        
        # Create the actual instruction
        ED25519_PROGRAM_ID = Pubkey.from_string("Ed25519SigVerify111111111111111111111111111")
        
        ed25519_ix = Instruction(
            program_id=ED25519_PROGRAM_ID,
            accounts=[],
            data=instruction_data
        )
        
        print(f"\nCreated Ed25519 Instruction:")
        print(f"  Program ID: {ed25519_ix.program_id}")
        print(f"  Accounts: {len(ed25519_ix.accounts)}")
        print(f"  Data length: {len(ed25519_ix.data)} bytes")
        
        return ed25519_ix, message_bytes, signature_bytes, server_auth.public_key_bytes
        
    except Exception as e:
        print(f"❌ Error in signature verification test: {e}")
        import traceback
        traceback.print_exc()
        return None, None, None, None


def main():
    print("🐛 Ed25519 Debug Analysis")
    print("=" * 80)
    
    # Step 1: Compare with documentation
    compare_with_working_format()
    
    # Step 2: Test signature verification
    instruction, message, signature, pubkey = test_signature_verification()
    
    if instruction:
        print(f"\n✅ Ed25519 instruction created successfully")
        print(f"   Data size: {len(instruction.data)} bytes")
        
        # Save debug info to file for further analysis
        with open("/gamegains/backend/ed25519_debug.txt", "w") as f:
            f.write(f"Ed25519 Debug Information\n")
            f.write(f"========================\n\n")
            f.write(f"Message: {message.decode()}\n")
            f.write(f"Message hex: {message.hex()}\n")
            f.write(f"Signature hex: {signature.hex()}\n")
            f.write(f"Public key hex: {pubkey.hex()}\n")
            f.write(f"Instruction data hex: {instruction.data.hex()}\n")
            f.write(f"Instruction data length: {len(instruction.data)}\n")
        
        print(f"   Debug info saved to ed25519_debug.txt")
    else:
        print(f"\n❌ Failed to create ed25519 instruction")
    
    print(f"\n🔍 Next steps:")
    print(f"1. Check if instruction data format matches Solana requirements")
    print(f"2. Verify message encoding is consistent")
    print(f"3. Test with simplified message to isolate issues")
    print(f"4. Compare with working ed25519 examples from other projects")


if __name__ == "__main__":
    main()