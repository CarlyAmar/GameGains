import { ShadowDriveApi, ShdwDrive } from '@shadow-drive/sdk';
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { AES, enc } from 'crypto-js';
import winston from 'winston';

interface StorageConfig {
  connection: Connection;
  wallet: Keypair;
  storageAccount: PublicKey;
  encryptionKey: string;
}

interface StoredData {
  id: string;
  type: 'game_state' | 'audit_log' | 'user_data' | 'transaction_record';
  data: any;
  timestamp: number;
  encrypted: boolean;
  checksum: string;
}

export class ShadowStorageService {
  private drive: ShdwDrive;
  private connection: Connection;
  private wallet: Keypair;
  private storageAccount: PublicKey;
  private encryptionKey: string;
  private logger: winston.Logger;
  private initialized: boolean = false;

  constructor() {
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.json(),
      defaultMeta: { service: 'shadow-storage' }
    });
  }

  async initialize(): Promise<void> {
    try {
      // Initialize Solana connection
      this.connection = new Connection(
        process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
        'confirmed'
      );

      // Load wallet from private key
      const privateKeyString = process.env.SHADOW_DRIVE_PRIVATE_KEY;
      if (!privateKeyString) {
        throw new Error('SHADOW_DRIVE_PRIVATE_KEY not found in environment');
      }

      const privateKeyBytes = Uint8Array.from(Buffer.from(privateKeyString, 'base64'));
      this.wallet = Keypair.fromSecretKey(privateKeyBytes);

      // Load storage account
      const storageAccountString = process.env.SHADOW_DRIVE_STORAGE_ACCOUNT;
      if (!storageAccountString) {
        throw new Error('SHADOW_DRIVE_STORAGE_ACCOUNT not found in environment');
      }

      this.storageAccount = new PublicKey(storageAccountString);
      this.encryptionKey = process.env.ENCRYPTION_KEY || '';

      // Initialize Shadow Drive
      this.drive = await new ShadowDriveApi(this.connection, this.wallet).init();

      this.initialized = true;
      this.logger.info('✅ Shadow Drive Storage Service initialized');
      this.logger.info(`   Storage Account: ${this.storageAccount.toString()}`);
      this.logger.info(`   Wallet: ${this.wallet.publicKey.toString()}`);
    } catch (error) {
      this.logger.error('❌ Shadow Drive initialization failed:', error);
      throw error;
    }
  }

  /**
   * Store data in Shadow Drive with encryption
   */
  async store(data: Omit<StoredData, 'timestamp' | 'checksum' | 'encrypted'>): Promise<string> {
    if (!this.initialized) {
      throw new Error('ShadowStorageService not initialized');
    }

    try {
      const timestamp = Date.now();
      const shouldEncrypt = this.shouldEncryptData(data.type);
      
      let processedData = data.data;
      let encrypted = false;

      // Encrypt sensitive data
      if (shouldEncrypt && this.encryptionKey) {
        processedData = this.encryptData(JSON.stringify(data.data));
        encrypted = true;
      }

      // Create storage object
      const storageObject: StoredData = {
        ...data,
        data: processedData,
        timestamp,
        encrypted,
        checksum: this.generateChecksum(processedData)
      };

      // Convert to JSON
      const jsonData = JSON.stringify(storageObject);
      const buffer = Buffer.from(jsonData, 'utf-8');

      // Create file name with ID and timestamp
      const fileName = `${data.type}_${data.id}_${timestamp}.json`;

      // Upload to Shadow Drive
      const uploadResult = await this.drive.uploadFile(
        this.storageAccount,
        {
          name: fileName,
          file: buffer
        }
      );

      this.logger.info(`📦 Data stored in Shadow Drive: ${fileName}`);
      this.logger.info(`   URL: ${uploadResult.finalized_locations[0]}`);
      this.logger.info(`   Size: ${buffer.length} bytes`);
      this.logger.info(`   Encrypted: ${encrypted}`);

      // Log audit trail
      await this.logStorageEvent('data_stored', {
        id: data.id,
        type: data.type,
        fileName,
        size: buffer.length,
        encrypted,
        url: uploadResult.finalized_locations[0]
      });

      return uploadResult.finalized_locations[0];
    } catch (error) {
      this.logger.error('❌ Failed to store data in Shadow Drive:', error);
      throw new Error(`Shadow storage failed: ${error}`);
    }
  }

  /**
   * Retrieve data from Shadow Drive with decryption
   */
  async retrieve(url: string): Promise<StoredData> {
    if (!this.initialized) {
      throw new Error('ShadowStorageService not initialized');
    }

    try {
      // Fetch data from Shadow Drive URL
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch data: ${response.status} ${response.statusText}`);
      }

      const jsonData = await response.text();
      const storageObject: StoredData = JSON.parse(jsonData);

      // Verify checksum
      const expectedChecksum = this.generateChecksum(storageObject.data);
      if (storageObject.checksum !== expectedChecksum) {
        throw new Error('Data integrity check failed: checksum mismatch');
      }

      // Decrypt if necessary
      if (storageObject.encrypted && this.encryptionKey) {
        const decryptedData = this.decryptData(storageObject.data);
        storageObject.data = JSON.parse(decryptedData);
      }

      this.logger.info(`📥 Data retrieved from Shadow Drive: ${storageObject.id}`);
      this.logger.info(`   Type: ${storageObject.type}`);
      this.logger.info(`   Timestamp: ${new Date(storageObject.timestamp).toISOString()}`);

      // Log audit trail
      await this.logStorageEvent('data_retrieved', {
        id: storageObject.id,
        type: storageObject.type,
        url,
        encrypted: storageObject.encrypted
      });

      return storageObject;
    } catch (error) {
      this.logger.error('❌ Failed to retrieve data from Shadow Drive:', error);
      throw new Error(`Shadow retrieval failed: ${error}`);
    }
  }

  /**
   * Store game state
   */
  async storeGameState(gameId: string, gameState: any): Promise<string> {
    return this.store({
      id: gameId,
      type: 'game_state',
      data: gameState
    });
  }

  /**
   * Store audit log
   */
  async storeAuditLog(logId: string, auditData: any): Promise<string> {
    return this.store({
      id: logId,
      type: 'audit_log',
      data: auditData
    });
  }

  /**
   * Store user data (encrypted)
   */
  async storeUserData(userId: string, userData: any): Promise<string> {
    return this.store({
      id: userId,
      type: 'user_data',
      data: userData
    });
  }

  /**
   * Store transaction record
   */
  async storeTransactionRecord(txId: string, txData: any): Promise<string> {
    return this.store({
      id: txId,
      type: 'transaction_record',
      data: txData
    });
  }

  /**
   * List files in storage account
   */
  async listFiles(): Promise<any[]> {
    if (!this.initialized) {
      throw new Error('ShadowStorageService not initialized');
    }

    try {
      const files = await this.drive.listObjects(this.storageAccount);
      this.logger.info(`📋 Listed ${files.keys.length} files in Shadow Drive`);
      return files.keys;
    } catch (error) {
      this.logger.error('❌ Failed to list files:', error);
      throw error;
    }
  }

  /**
   * Get storage account info
   */
  async getStorageInfo(): Promise<any> {
    if (!this.initialized) {
      throw new Error('ShadowStorageService not initialized');
    }

    try {
      const info = await this.drive.getStorageAccount(this.storageAccount);
      this.logger.info('📊 Storage account info retrieved');
      return info;
    } catch (error) {
      this.logger.error('❌ Failed to get storage info:', error);
      throw error;
    }
  }

  /**
   * Create new storage account
   */
  async createStorageAccount(name: string, size: string): Promise<PublicKey> {
    if (!this.initialized) {
      throw new Error('ShadowStorageService not initialized');
    }

    try {
      const result = await this.drive.createStorageAccount(name, size);
      this.logger.info(`🆕 Created new storage account: ${result.shdw_bucket}`);
      this.logger.info(`   Name: ${name}`);
      this.logger.info(`   Size: ${size}`);
      return new PublicKey(result.shdw_bucket);
    } catch (error) {
      this.logger.error('❌ Failed to create storage account:', error);
      throw error;
    }
  }

  // PRIVATE METHODS

  private shouldEncryptData(type: StoredData['type']): boolean {
    return ['user_data', 'audit_log'].includes(type);
  }

  private encryptData(data: string): string {
    return AES.encrypt(data, this.encryptionKey).toString();
  }

  private decryptData(encryptedData: string): string {
    const bytes = AES.decrypt(encryptedData, this.encryptionKey);
    return bytes.toString(enc.Utf8);
  }

  private generateChecksum(data: any): string {
    const crypto = require('crypto');
    const hash = crypto.createHash('sha256');
    hash.update(typeof data === 'string' ? data : JSON.stringify(data));
    return hash.digest('hex');
  }

  private async logStorageEvent(event: string, data: any): Promise<void> {
    // This would normally store audit logs in a separate system
    // For now, we'll just log to console
    this.logger.info(`🔍 Storage Event: ${event}`, data);
  }

  /**
   * Cleanup old files (SOC2 compliance)
   */
  async cleanup(retentionDays: number = 2555): Promise<void> {
    if (!this.initialized) {
      throw new Error('ShadowStorageService not initialized');
    }

    try {
      const files = await this.listFiles();
      const cutoffTime = Date.now() - (retentionDays * 24 * 60 * 60 * 1000);
      let cleanedCount = 0;

      for (const file of files) {
        try {
          // Extract timestamp from filename
          const timestampMatch = file.match(/_(\d+)\.json$/);
          if (timestampMatch) {
            const fileTimestamp = parseInt(timestampMatch[1]);
            if (fileTimestamp < cutoffTime) {
              await this.drive.deleteFile(this.storageAccount, file);
              cleanedCount++;
            }
          }
        } catch (error) {
          this.logger.warn(`Failed to delete old file ${file}:`, error);
        }
      }

      this.logger.info(`🧹 Cleaned up ${cleanedCount} old files from Shadow Drive`);
    } catch (error) {
      this.logger.error('❌ Cleanup failed:', error);
      throw error;
    }
  }

  /**
   * Get service statistics
   */
  getStatistics(): any {
    return {
      initialized: this.initialized,
      storageAccount: this.storageAccount?.toString(),
      wallet: this.wallet?.publicKey.toString(),
      encryptionEnabled: !!this.encryptionKey
    };
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    this.logger.info('🛑 Shadow Storage Service shutdown');
    this.initialized = false;
  }
}

export default ShadowStorageService;