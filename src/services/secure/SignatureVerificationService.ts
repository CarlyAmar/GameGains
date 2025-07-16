import { PublicKey } from '@solana/web3.js';
import * as ed25519 from '@noble/ed25519';
import * as crypto from 'crypto';
import { Buffer } from 'buffer';

interface SignatureVerificationResult {
  isValid: boolean;
  timestamp: number;
  walletAddress: string;
  message: string;
  errorMessage?: string;
}

interface NonceInfo {
  nonce: string;
  timestamp: number;
  used: boolean;
  walletAddress: string;
}

export class SignatureVerificationService {
  private usedNonces: Map<string, NonceInfo> = new Map();
  private readonly NONCE_EXPIRY = 300000; // 5 minutes
  private readonly MAX_MESSAGE_AGE = 600000; // 10 minutes
  private cleanupInterval: NodeJS.Timeout;

  constructor() {
    // Start cleanup task for expired nonces
    this.cleanupInterval = setInterval(() => {
      this.cleanupExpiredNonces();
    }, 60000); // Cleanup every minute
  }

  /**
   * Verify wallet signature with comprehensive security checks
   */
  async verifyWalletSignature(
    walletAddress: string,
    message: string,
    signature: string,
    requireNonce: boolean = true
  ): Promise<boolean> {
    try {
      console.log(`🔐 Verifying signature for wallet: ${walletAddress}`);

      // 1. Basic input validation
      if (!this.validateInputs(walletAddress, message, signature)) {
        console.log('❌ Input validation failed');
        return false;
      }

      // 2. Validate wallet address format
      if (!this.isValidSolanaAddress(walletAddress)) {
        console.log('❌ Invalid Solana wallet address format');
        return false;
      }

      // 3. Check message timestamp and format
      if (requireNonce && !this.validateMessageFormat(message)) {
        console.log('❌ Invalid message format or expired timestamp');
        return false;
      }

      // 4. Verify nonce (prevent replay attacks)
      if (requireNonce && !this.verifyNonce(message, walletAddress)) {
        console.log('❌ Nonce verification failed (replay attack prevention)');
        return false;
      }

      // 5. Cryptographic signature verification
      const isSignatureValid = await this.verifyCryptographicSignature(
        walletAddress,
        message,
        signature
      );

      if (!isSignatureValid) {
        console.log('❌ Cryptographic signature verification failed');
        return false;
      }

      // 6. Mark nonce as used if verification successful
      if (requireNonce) {
        this.markNonceAsUsed(message, walletAddress);
      }

      console.log('✅ Signature verification successful');
      return true;

    } catch (error) {
      console.error('Signature verification error:', error);
      return false;
    }
  }

  /**
   * Generate a secure nonce for message signing
   */
  generateSecureNonce(walletAddress: string): string {
    const timestamp = Date.now();
    const randomBytes = crypto.randomBytes(16);
    const nonce = `${timestamp}_${randomBytes.toString('hex')}`;
    
    // Store nonce info
    const nonceInfo: NonceInfo = {
      nonce,
      timestamp,
      used: false,
      walletAddress
    };
    
    this.usedNonces.set(nonce, nonceInfo);
    
    console.log(`🎲 Generated nonce for ${walletAddress}: ${nonce}`);
    return nonce;
  }

  /**
   * Create a standard message format for signing
   */
  createSigningMessage(
    action: string,
    data: any,
    walletAddress: string,
    nonce?: string
  ): string {
    const timestamp = Date.now();
    const actualNonce = nonce || this.generateSecureNonce(walletAddress);
    
    const message = {
      action,
      data,
      wallet: walletAddress,
      timestamp,
      nonce: actualNonce,
      domain: 'gamegains.io',
      version: '1.0'
    };

    return JSON.stringify(message, null, 0);
  }

  /**
   * Verify a pre-formatted message with embedded nonce
   */
  async verifyFormattedMessage(
    walletAddress: string,
    formattedMessage: string,
    signature: string
  ): Promise<SignatureVerificationResult> {
    const timestamp = Date.now();
    
    try {
      // Parse the formatted message
      const messageObj = JSON.parse(formattedMessage);
      
      // Validate message structure
      if (!this.validateMessageStructure(messageObj)) {
        return {
          isValid: false,
          timestamp,
          walletAddress,
          message: formattedMessage,
          errorMessage: 'Invalid message structure'
        };
      }

      // Verify wallet address matches
      if (messageObj.wallet !== walletAddress) {
        return {
          isValid: false,
          timestamp,
          walletAddress,
          message: formattedMessage,
          errorMessage: 'Wallet address mismatch'
        };
      }

      // Verify domain
      if (messageObj.domain !== 'gamegains.io') {
        return {
          isValid: false,
          timestamp,
          walletAddress,
          message: formattedMessage,
          errorMessage: 'Invalid domain'
        };
      }

      // Verify timestamp (not too old)
      if (timestamp - messageObj.timestamp > this.MAX_MESSAGE_AGE) {
        return {
          isValid: false,
          timestamp,
          walletAddress,
          message: formattedMessage,
          errorMessage: 'Message too old'
        };
      }

      // Verify nonce
      const nonceKey = messageObj.nonce;
      const nonceInfo = this.usedNonces.get(nonceKey);
      
      if (!nonceInfo) {
        return {
          isValid: false,
          timestamp,
          walletAddress,
          message: formattedMessage,
          errorMessage: 'Invalid nonce'
        };
      }

      if (nonceInfo.used) {
        return {
          isValid: false,
          timestamp,
          walletAddress,
          message: formattedMessage,
          errorMessage: 'Nonce already used (replay attack)'
        };
      }

      if (nonceInfo.walletAddress !== walletAddress) {
        return {
          isValid: false,
          timestamp,
          walletAddress,
          message: formattedMessage,
          errorMessage: 'Nonce wallet mismatch'
        };
      }

      // Perform cryptographic verification
      const isValid = await this.verifyCryptographicSignature(
        walletAddress,
        formattedMessage,
        signature
      );

      if (isValid) {
        // Mark nonce as used
        nonceInfo.used = true;
        this.usedNonces.set(nonceKey, nonceInfo);
      }

      return {
        isValid,
        timestamp,
        walletAddress,
        message: formattedMessage,
        errorMessage: isValid ? undefined : 'Cryptographic verification failed'
      };

    } catch (error) {
      return {
        isValid: false,
        timestamp,
        walletAddress,
        message: formattedMessage,
        errorMessage: `Verification error: ${error}`
      };
    }
  }

  /**
   * Batch verify multiple signatures
   */
  async batchVerifySignatures(
    verifications: Array<{
      walletAddress: string;
      message: string;
      signature: string;
    }>
  ): Promise<SignatureVerificationResult[]> {
    const results: SignatureVerificationResult[] = [];
    
    // Verify signatures in parallel
    const verificationPromises = verifications.map(async (verification) => {
      const isValid = await this.verifyWalletSignature(
        verification.walletAddress,
        verification.message,
        verification.signature
      );
      
      return {
        isValid,
        timestamp: Date.now(),
        walletAddress: verification.walletAddress,
        message: verification.message
      };
    });

    const batchResults = await Promise.all(verificationPromises);
    return batchResults;
  }

  // PRIVATE METHODS

  private validateInputs(walletAddress: string, message: string, signature: string): boolean {
    return (
      typeof walletAddress === 'string' && walletAddress.length > 0 &&
      typeof message === 'string' && message.length > 0 &&
      typeof signature === 'string' && signature.length > 0
    );
  }

  private isValidSolanaAddress(address: string): boolean {
    try {
      const publicKey = new PublicKey(address);
      return PublicKey.isOnCurve(publicKey.toBytes());
    } catch {
      return false;
    }
  }

  private validateMessageFormat(message: string): boolean {
    try {
      // Check if message contains timestamp
      const timestampMatch = message.match(/(\d{13})/); // 13-digit timestamp
      if (!timestampMatch) {
        return false;
      }

      const timestamp = parseInt(timestampMatch[1]);
      const age = Date.now() - timestamp;
      
      // Message must not be older than MAX_MESSAGE_AGE
      return age >= 0 && age <= this.MAX_MESSAGE_AGE;
    } catch {
      return false;
    }
  }

  private validateMessageStructure(messageObj: any): boolean {
    return (
      messageObj &&
      typeof messageObj.action === 'string' &&
      typeof messageObj.wallet === 'string' &&
      typeof messageObj.timestamp === 'number' &&
      typeof messageObj.nonce === 'string' &&
      typeof messageObj.domain === 'string' &&
      typeof messageObj.version === 'string'
    );
  }

  private verifyNonce(message: string, walletAddress: string): boolean {
    try {
      // Extract nonce from message (multiple possible formats)
      let nonce: string | null = null;
      
      // Try JSON format first
      try {
        const messageObj = JSON.parse(message);
        nonce = messageObj.nonce;
      } catch {
        // Try regex extraction for other formats
        const nonceMatch = message.match(/nonce:\s*([a-f0-9_]+)/i);
        if (nonceMatch) {
          nonce = nonceMatch[1];
        }
      }

      if (!nonce) {
        console.log('❌ No nonce found in message');
        return false;
      }

      const nonceInfo = this.usedNonces.get(nonce);
      if (!nonceInfo) {
        console.log('❌ Unknown nonce');
        return false;
      }

      if (nonceInfo.used) {
        console.log('❌ Nonce already used');
        return false;
      }

      if (nonceInfo.walletAddress !== walletAddress) {
        console.log('❌ Nonce wallet address mismatch');
        return false;
      }

      if (Date.now() - nonceInfo.timestamp > this.NONCE_EXPIRY) {
        console.log('❌ Nonce expired');
        return false;
      }

      return true;
    } catch (error) {
      console.error('Nonce verification error:', error);
      return false;
    }
  }

  private async verifyCryptographicSignature(
    walletAddress: string,
    message: string,
    signature: string
  ): Promise<boolean> {
    try {
      // Convert wallet address to PublicKey
      const publicKey = new PublicKey(walletAddress);
      
      // Encode message as bytes
      const messageBytes = new TextEncoder().encode(message);
      
      // Decode signature from base64
      let signatureBytes: Uint8Array;
      try {
        signatureBytes = Buffer.from(signature, 'base64');
      } catch {
        // Try hex encoding if base64 fails
        signatureBytes = Buffer.from(signature, 'hex');
      }

      // Verify Ed25519 signature
      const isValid = await ed25519.verify(
        signatureBytes,
        messageBytes,
        publicKey.toBytes()
      );

      console.log(`🔍 Cryptographic verification: ${isValid ? 'VALID' : 'INVALID'}`);
      return isValid;

    } catch (error) {
      console.error('Cryptographic signature verification error:', error);
      return false;
    }
  }

  private markNonceAsUsed(message: string, walletAddress: string): void {
    try {
      let nonce: string | null = null;
      
      // Extract nonce from message
      try {
        const messageObj = JSON.parse(message);
        nonce = messageObj.nonce;
      } catch {
        const nonceMatch = message.match(/nonce:\s*([a-f0-9_]+)/i);
        if (nonceMatch) {
          nonce = nonceMatch[1];
        }
      }

      if (nonce) {
        const nonceInfo = this.usedNonces.get(nonce);
        if (nonceInfo && nonceInfo.walletAddress === walletAddress) {
          nonceInfo.used = true;
          this.usedNonces.set(nonce, nonceInfo);
          console.log(`✅ Nonce marked as used: ${nonce}`);
        }
      }
    } catch (error) {
      console.error('Error marking nonce as used:', error);
    }
  }

  private cleanupExpiredNonces(): void {
    const now = Date.now();
    let cleanedCount = 0;

    for (const [nonce, nonceInfo] of this.usedNonces.entries()) {
      if (now - nonceInfo.timestamp > this.NONCE_EXPIRY) {
        this.usedNonces.delete(nonce);
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      console.log(`🧹 Cleaned ${cleanedCount} expired nonces`);
    }
  }

  /**
   * Get service statistics
   */
  getStatistics(): {
    totalNonces: number;
    usedNonces: number;
    expiredNonces: number;
  } {
    const now = Date.now();
    let usedCount = 0;
    let expiredCount = 0;

    for (const nonceInfo of this.usedNonces.values()) {
      if (nonceInfo.used) {
        usedCount++;
      }
      if (now - nonceInfo.timestamp > this.NONCE_EXPIRY) {
        expiredCount++;
      }
    }

    return {
      totalNonces: this.usedNonces.size,
      usedNonces: usedCount,
      expiredNonces: expiredCount
    };
  }

  /**
   * Shutdown the service
   */
  shutdown(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    this.usedNonces.clear();
    console.log('🛑 Signature verification service shutdown');
  }
}

export default SignatureVerificationService;