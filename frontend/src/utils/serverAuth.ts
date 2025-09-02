/**
 * Server authentication utilities for GameGains smart contract.
 * TypeScript version for frontend integration and testing.
 */

import { 
  PublicKey, 
  TransactionInstruction, 
  SYSVAR_INSTRUCTIONS_PUBKEY 
} from '@solana/web3.js';
import * as nacl from 'tweetnacl';

export interface ResolveGameSignature {
  signature: Uint8Array;
  nonce: bigint;
  timestamp: bigint;
  serverPubkey: PublicKey;
  ed25519Instruction: TransactionInstruction;
}

export class ServerAuth {
  private keypair: nacl.SignKeyPair;
  
  constructor(privateKey?: Uint8Array) {
    if (privateKey) {
      if (privateKey.length !== 32) {
        throw new Error('Private key must be 32 bytes');
      }
      this.keypair = nacl.sign.keyPair.fromSeed(privateKey);
    } else {
      // Generate random keypair for testing
      this.keypair = nacl.sign.keyPair();
    }
  }
  
  get publicKey(): PublicKey {
    return new PublicKey(this.keypair.publicKey);
  }
  
  get secretKey(): Uint8Array {
    return this.keypair.secretKey;
  }
  
  /**
   * Generate a cryptographically secure random nonce.
   */
  generateNonce(): bigint {
    const buffer = new Uint8Array(8);
    crypto.getRandomValues(buffer);
    
    let nonce = 0n;
    for (let i = 0; i < 8; i++) {
      nonce |= BigInt(buffer[i]) << BigInt(i * 8);
    }
    
    return nonce;
  }
  
  /**
   * Get current Unix timestamp.
   */
  getCurrentTimestamp(): bigint {
    return BigInt(Math.floor(Date.now() / 1000));
  }
  
  /**
   * Create signature for resolve_game function call with ed25519 instruction.
   */
  createResolveGameSignature(
    gameId: string,
    playerWon: boolean,
    payoutMultiplier: bigint,
    nonce?: bigint,
    timestamp?: bigint
  ): ResolveGameSignature {
    if (!nonce) {
      nonce = this.generateNonce();
    }
    if (!timestamp) {
      timestamp = this.getCurrentTimestamp();
    }
    
    // Create message matching contract format
    const message = `resolve_game:${gameId}:${playerWon}:${payoutMultiplier}:${nonce}:${timestamp}`;
    const messageBytes = new TextEncoder().encode(message);
    
    // Sign the message
    const signature = nacl.sign.detached(messageBytes, this.keypair.secretKey);
    
    // Create ed25519 verification instruction
    const ed25519Instruction = this.createEd25519VerifyInstruction(
      messageBytes,
      signature,
      this.keypair.publicKey
    );
    
    return {
      signature,
      nonce,
      timestamp,
      serverPubkey: this.publicKey,
      ed25519Instruction,
    };
  }

  /**
   * Create ed25519 signature verification instruction.
   */
  private createEd25519VerifyInstruction(
    message: Uint8Array,
    signature: Uint8Array,
    publicKey: Uint8Array
  ): TransactionInstruction {
    const ED25519_PROGRAM_ID = new PublicKey('Ed25519SigVerify111111111111111111111111111');
    
    // Ed25519 instruction data format:
    // [num_signatures: u8, padding: u8, signature_offset: u16, signature_instruction_index: u16,
    //  public_key_offset: u16, public_key_instruction_index: u16, message_data_offset: u16,
    //  message_data_size: u16, message_instruction_index: u16, signature: [u8; 64],
    //  public_key: [u8; 32], message: [u8]]
    
    const numSignatures = 1;
    const padding = 0;
    const signatureOffset = 16; // After header
    const signatureInstructionIndex = 0; // Same instruction
    const publicKeyOffset = signatureOffset + 64; // After signature
    const publicKeyInstructionIndex = 0; // Same instruction
    const messageDataOffset = publicKeyOffset + 32; // After public key
    const messageDataSize = message.length;
    const messageInstructionIndex = 0; // Same instruction
    
    const instructionData = new Uint8Array(
      16 + // Header
      64 + // Signature
      32 + // Public key
      message.length // Message
    );
    
    let offset = 0;
    
    // Header
    instructionData[offset++] = numSignatures;
    instructionData[offset++] = padding;
    instructionData[offset++] = signatureOffset & 0xff;
    instructionData[offset++] = (signatureOffset >> 8) & 0xff;
    instructionData[offset++] = signatureInstructionIndex & 0xff;
    instructionData[offset++] = (signatureInstructionIndex >> 8) & 0xff;
    instructionData[offset++] = publicKeyOffset & 0xff;
    instructionData[offset++] = (publicKeyOffset >> 8) & 0xff;
    instructionData[offset++] = publicKeyInstructionIndex & 0xff;
    instructionData[offset++] = (publicKeyInstructionIndex >> 8) & 0xff;
    instructionData[offset++] = messageDataOffset & 0xff;
    instructionData[offset++] = (messageDataOffset >> 8) & 0xff;
    instructionData[offset++] = messageDataSize & 0xff;
    instructionData[offset++] = (messageDataSize >> 8) & 0xff;
    instructionData[offset++] = messageInstructionIndex & 0xff;
    instructionData[offset++] = (messageInstructionIndex >> 8) & 0xff;
    
    // Signature
    instructionData.set(signature, offset);
    offset += 64;
    
    // Public key
    instructionData.set(publicKey, offset);
    offset += 32;
    
    // Message
    instructionData.set(message, offset);
    
    return new TransactionInstruction({
      keys: [],
      programId: ED25519_PROGRAM_ID,
      data: Buffer.from(instructionData),
    });
  }
  
  /**
   * Verify a signature (for testing purposes).
   */
  verifySignature(
    message: string,
    signature: Uint8Array,
    publicKey: PublicKey
  ): boolean {
    const messageBytes = new TextEncoder().encode(message);
    return nacl.sign.detached.verify(messageBytes, signature, publicKey.toBytes());
  }
  
  /**
   * Create a server keypair from Solana CLI format.
   */
  static fromSolanaKeypair(keypairArray: number[]): ServerAuth {
    if (keypairArray.length !== 64) {
      throw new Error('Solana keypair must be 64 bytes');
    }
    
    const privateKey = new Uint8Array(keypairArray.slice(0, 32));
    return new ServerAuth(privateKey);
  }
  
  /**
   * Export keypair in Solana CLI format.
   */
  toSolanaKeypair(): number[] {
    const fullKeypair = new Uint8Array(64);
    fullKeypair.set(this.keypair.secretKey.slice(0, 32), 0);
    fullKeypair.set(this.keypair.publicKey, 32);
    return Array.from(fullKeypair);
  }
  
  /**
   * Generate a new server keypair for testing.
   */
  static generate(): ServerAuth {
    return new ServerAuth();
  }
}

/**
 * Utility functions for working with server authentication.
 */
export const serverAuthUtils = {
  /**
   * Convert signature to format expected by Anchor program.
   */
  signatureToAnchorFormat(signature: Uint8Array): number[] {
    return Array.from(signature);
  },
  
  /**
   * Convert nonce to Anchor BN format.
   */
  nonceToAnchorBN(nonce: bigint): { toNumber: () => number; toString: () => string } {
    return {
      toNumber: () => Number(nonce),
      toString: () => nonce.toString(),
    };
  },
  
  /**
   * Validate timestamp is recent (within 5 minutes).
   */
  isTimestampValid(timestamp: bigint, maxAgeSeconds: number = 300): boolean {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const age = now - timestamp;
    return age >= 0n && age <= BigInt(maxAgeSeconds);
  },
  
  /**
   * Format signature data for logging (truncated for security).
   */
  formatSignatureForLog(signature: Uint8Array): string {
    const hex = Array.from(signature)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
    return `${hex.slice(0, 8)}...${hex.slice(-8)}`;
  },
};

// Example usage for testing
export const createTestServerAuth = (): ServerAuth => {
  console.log('Creating test server authentication...');
  const serverAuth = ServerAuth.generate();
  
  console.log('Test Server Public Key:', serverAuth.publicKey.toString());
  
  // Test signature generation
  const testSig = serverAuth.createResolveGameSignature(
    'test-game-123',
    true,
    200n
  );
  
  console.log('Test signature created:', {
    signature: serverAuthUtils.formatSignatureForLog(testSig.signature),
    nonce: testSig.nonce.toString(),
    timestamp: testSig.timestamp.toString(),
  });
  
  return serverAuth;
};