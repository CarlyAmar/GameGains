import * as crypto from 'crypto';
import { Buffer } from 'buffer';

interface EncryptedData {
  iv: string;
  authTag: string;
  encryptedData: string;
  algorithm: string;
  timestamp: number;
}

interface GameStateMetadata {
  gameId: string;
  playerWallet: string;
  createdAt: number;
  lastAccessedAt: number;
  accessCount: number;
  checksumHash: string;
}

interface StorageStatistics {
  totalGames: number;
  totalStorageSize: number;
  averageAccessTime: number;
  successfulDecryptions: number;
  failedDecryptions: number;
}

export class EncryptedGameStorage {
  private encryptedStorage: Map<string, EncryptedData> = new Map();
  private metadata: Map<string, GameStateMetadata> = new Map();
  private masterKey: Buffer;
  private readonly ALGORITHM = 'aes-256-gcm';
  private readonly KEY_DERIVATION_ROUNDS = 100000;
  private statistics: StorageStatistics;
  private cleanupInterval: NodeJS.Timeout;

  constructor(masterPassword?: string) {
    // Generate or derive master encryption key
    this.masterKey = this.deriveMasterKey(masterPassword || process.env.STORAGE_MASTER_KEY || 'default_key');
    
    this.statistics = {
      totalGames: 0,
      totalStorageSize: 0,
      averageAccessTime: 0,
      successfulDecryptions: 0,
      failedDecryptions: 0
    };

    // Start periodic cleanup
    this.cleanupInterval = setInterval(() => {
      this.performCleanup();
    }, 300000); // Every 5 minutes

    console.log('🔐 Encrypted game storage initialized');
  }

  /**
   * Store encrypted game state
   */
  async storeGameState(gameId: string, gameState: any): Promise<void> {
    const startTime = Date.now();
    
    try {
      console.log(`💾 Storing encrypted game state: ${gameId}`);

      // Validate inputs
      if (!gameId || !gameState) {
        throw new Error('Invalid game ID or game state');
      }

      // Serialize game state
      const serializedState = JSON.stringify(gameState);
      
      // Generate game-specific encryption key
      const gameKey = this.deriveGameKey(gameId);
      
      // Encrypt the game state
      const encryptedData = this.encryptData(serializedState, gameKey);
      
      // Calculate checksum for integrity verification
      const checksumHash = this.calculateChecksum(serializedState);
      
      // Create metadata
      const metadata: GameStateMetadata = {
        gameId,
        playerWallet: gameState.playerWallet || 'unknown',
        createdAt: Date.now(),
        lastAccessedAt: Date.now(),
        accessCount: 0,
        checksumHash
      };

      // Store encrypted data and metadata
      this.encryptedStorage.set(gameId, encryptedData);
      this.metadata.set(gameId, metadata);

      // Update statistics
      this.statistics.totalGames++;
      this.statistics.totalStorageSize += Buffer.byteLength(JSON.stringify(encryptedData));

      const accessTime = Date.now() - startTime;
      console.log(`✅ Game state stored successfully: ${gameId} (${accessTime}ms)`);

    } catch (error) {
      console.error(`Failed to store game state ${gameId}:`, error);
      throw new Error(`Storage failed: ${error}`);
    }
  }

  /**
   * Retrieve and decrypt game state
   */
  async getGameState(gameId: string): Promise<any | null> {
    const startTime = Date.now();
    
    try {
      console.log(`🔓 Retrieving encrypted game state: ${gameId}`);

      // Check if game exists
      const encryptedData = this.encryptedStorage.get(gameId);
      const metadata = this.metadata.get(gameId);

      if (!encryptedData || !metadata) {
        console.log(`❌ Game state not found: ${gameId}`);
        return null;
      }

      // Update access metadata
      metadata.lastAccessedAt = Date.now();
      metadata.accessCount++;
      this.metadata.set(gameId, metadata);

      // Generate game-specific decryption key
      const gameKey = this.deriveGameKey(gameId);
      
      // Decrypt the game state
      const decryptedData = this.decryptData(encryptedData, gameKey);
      
      // Parse the game state
      const gameState = JSON.parse(decryptedData);
      
      // Verify checksum for integrity
      const currentChecksum = this.calculateChecksum(decryptedData);
      if (currentChecksum !== metadata.checksumHash) {
        console.error(`❌ Checksum verification failed for game ${gameId}`);
        this.statistics.failedDecryptions++;
        throw new Error('Data integrity check failed');
      }

      // Update statistics
      this.statistics.successfulDecryptions++;
      const accessTime = Date.now() - startTime;
      this.updateAverageAccessTime(accessTime);

      console.log(`✅ Game state retrieved successfully: ${gameId} (${accessTime}ms)`);
      return gameState;

    } catch (error) {
      console.error(`Failed to retrieve game state ${gameId}:`, error);
      this.statistics.failedDecryptions++;
      return null;
    }
  }

  /**
   * Update existing encrypted game state
   */
  async updateGameState(gameId: string, updatedGameState: any): Promise<void> {
    try {
      console.log(`🔄 Updating encrypted game state: ${gameId}`);

      // Check if game exists
      if (!this.encryptedStorage.has(gameId)) {
        throw new Error(`Game not found: ${gameId}`);
      }

      // Store the updated state (overwrites existing)
      await this.storeGameState(gameId, updatedGameState);
      
      console.log(`✅ Game state updated successfully: ${gameId}`);

    } catch (error) {
      console.error(`Failed to update game state ${gameId}:`, error);
      throw new Error(`Update failed: ${error}`);
    }
  }

  /**
   * Delete encrypted game state
   */
  async deleteGameState(gameId: string): Promise<boolean> {
    try {
      console.log(`🗑️ Deleting encrypted game state: ${gameId}`);

      const encryptedData = this.encryptedStorage.get(gameId);
      if (!encryptedData) {
        console.log(`❌ Game state not found for deletion: ${gameId}`);
        return false;
      }

      // Update statistics
      this.statistics.totalStorageSize -= Buffer.byteLength(JSON.stringify(encryptedData));
      this.statistics.totalGames--;

      // Remove from storage
      this.encryptedStorage.delete(gameId);
      this.metadata.delete(gameId);

      console.log(`✅ Game state deleted successfully: ${gameId}`);
      return true;

    } catch (error) {
      console.error(`Failed to delete game state ${gameId}:`, error);
      return false;
    }
  }

  /**
   * List all game metadata for a player
   */
  getPlayerGames(playerWallet: string): GameStateMetadata[] {
    const playerGames: GameStateMetadata[] = [];
    
    for (const metadata of this.metadata.values()) {
      if (metadata.playerWallet === playerWallet) {
        playerGames.push({ ...metadata }); // Return copy to prevent modification
      }
    }

    return playerGames.sort((a, b) => b.createdAt - a.createdAt);
  }

  /**
   * Get storage statistics
   */
  getStatistics(): StorageStatistics {
    return { ...this.statistics };
  }

  /**
   * Verify integrity of all stored games
   */
  async verifyIntegrity(): Promise<{
    totalGames: number;
    validGames: number;
    corruptedGames: string[];
  }> {
    console.log('🔍 Performing storage integrity verification...');
    
    const corruptedGames: string[] = [];
    let validGames = 0;

    for (const [gameId, _] of this.encryptedStorage.entries()) {
      try {
        const gameState = await this.getGameState(gameId);
        if (gameState) {
          validGames++;
        } else {
          corruptedGames.push(gameId);
        }
      } catch (error) {
        console.error(`Integrity check failed for game ${gameId}:`, error);
        corruptedGames.push(gameId);
      }
    }

    const result = {
      totalGames: this.encryptedStorage.size,
      validGames,
      corruptedGames
    };

    console.log(`✅ Integrity verification complete: ${validGames}/${result.totalGames} valid`);
    if (corruptedGames.length > 0) {
      console.warn(`⚠️ Found ${corruptedGames.length} corrupted games:`, corruptedGames);
    }

    return result;
  }

  // PRIVATE METHODS

  private deriveMasterKey(password: string): Buffer {
    const salt = Buffer.from('gamegains_storage_salt_2024', 'utf8');
    return crypto.pbkdf2Sync(password, salt, this.KEY_DERIVATION_ROUNDS, 32, 'sha256');
  }

  private deriveGameKey(gameId: string): Buffer {
    const salt = Buffer.from(`game_${gameId}`, 'utf8');
    return crypto.pbkdf2Sync(this.masterKey, salt, 10000, 32, 'sha256');
  }

  private encryptData(data: string, key: Buffer): EncryptedData {
    try {
      // Generate random IV
      const iv = crypto.randomBytes(16);
      
      // Create cipher
      const cipher = crypto.createCipherGCM(this.ALGORITHM, key, iv);
      
      // Encrypt data
      let encrypted = cipher.update(data, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      
      // Get authentication tag
      const authTag = cipher.getAuthTag();

      return {
        iv: iv.toString('hex'),
        authTag: authTag.toString('hex'),
        encryptedData: encrypted,
        algorithm: this.ALGORITHM,
        timestamp: Date.now()
      };

    } catch (error) {
      console.error('Encryption failed:', error);
      throw new Error(`Encryption failed: ${error}`);
    }
  }

  private decryptData(encryptedData: EncryptedData, key: Buffer): string {
    try {
      // Convert hex strings back to buffers
      const iv = Buffer.from(encryptedData.iv, 'hex');
      const authTag = Buffer.from(encryptedData.authTag, 'hex');
      
      // Create decipher
      const decipher = crypto.createDecipherGCM(encryptedData.algorithm, key, iv);
      decipher.setAuthTag(authTag);
      
      // Decrypt data
      let decrypted = decipher.update(encryptedData.encryptedData, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      
      return decrypted;

    } catch (error) {
      console.error('Decryption failed:', error);
      throw new Error(`Decryption failed: ${error}`);
    }
  }

  private calculateChecksum(data: string): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  private updateAverageAccessTime(newAccessTime: number): void {
    const totalAccesses = this.statistics.successfulDecryptions + this.statistics.failedDecryptions;
    if (totalAccesses === 0) {
      this.statistics.averageAccessTime = newAccessTime;
    } else {
      this.statistics.averageAccessTime = (
        (this.statistics.averageAccessTime * (totalAccesses - 1)) + newAccessTime
      ) / totalAccesses;
    }
  }

  private performCleanup(): void {
    const now = Date.now();
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours
    const inactiveThreshold = 2 * 60 * 60 * 1000; // 2 hours
    
    let cleanedCount = 0;

    for (const [gameId, metadata] of this.metadata.entries()) {
      // Clean up very old games
      if (now - metadata.createdAt > maxAge) {
        this.deleteGameState(gameId);
        cleanedCount++;
        continue;
      }

      // Clean up inactive games (no access in 2 hours)
      if (now - metadata.lastAccessedAt > inactiveThreshold && metadata.accessCount === 0) {
        this.deleteGameState(gameId);
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      console.log(`🧹 Storage cleanup: removed ${cleanedCount} expired games`);
    }
  }

  /**
   * Export encrypted data for backup
   */
  exportEncryptedBackup(): {
    metadata: { [gameId: string]: GameStateMetadata };
    encryptedData: { [gameId: string]: EncryptedData };
    exportedAt: number;
  } {
    console.log('📦 Exporting encrypted backup...');
    
    const metadata: { [gameId: string]: GameStateMetadata } = {};
    const encryptedData: { [gameId: string]: EncryptedData } = {};

    for (const [gameId, meta] of this.metadata.entries()) {
      metadata[gameId] = { ...meta };
    }

    for (const [gameId, data] of this.encryptedStorage.entries()) {
      encryptedData[gameId] = { ...data };
    }

    const backup = {
      metadata,
      encryptedData,
      exportedAt: Date.now()
    };

    console.log(`✅ Backup exported: ${Object.keys(metadata).length} games`);
    return backup;
  }

  /**
   * Import encrypted data from backup
   */
  async importEncryptedBackup(backup: {
    metadata: { [gameId: string]: GameStateMetadata };
    encryptedData: { [gameId: string]: EncryptedData };
    exportedAt: number;
  }): Promise<{ imported: number; skipped: number }> {
    console.log('📥 Importing encrypted backup...');
    
    let imported = 0;
    let skipped = 0;

    for (const [gameId, meta] of Object.entries(backup.metadata)) {
      if (!this.metadata.has(gameId) && backup.encryptedData[gameId]) {
        this.metadata.set(gameId, meta);
        this.encryptedStorage.set(gameId, backup.encryptedData[gameId]);
        imported++;
      } else {
        skipped++;
      }
    }

    console.log(`✅ Backup imported: ${imported} games imported, ${skipped} skipped`);
    return { imported, skipped };
  }

  /**
   * Shutdown storage service
   */
  shutdown(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    
    // Clear sensitive data from memory
    this.masterKey.fill(0);
    this.encryptedStorage.clear();
    this.metadata.clear();
    
    console.log('🛑 Encrypted storage service shutdown');
  }
}

export default EncryptedGameStorage;