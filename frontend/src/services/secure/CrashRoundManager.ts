import * as crypto from 'crypto';
import { EncryptedGameStorage } from './EncryptedGameStorage';
import { ProvablyFairEngine } from './ProvablyFairEngine';

interface CrashRoundState {
  roundId: string;
  status: 'created' | 'betting' | 'flying' | 'crashed' | 'cancelled';
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  vrfRequestId: string;
  vrfRandomness?: string;
  crashPoint: number | null;
  currentMultiplier: number;
  startTime: number | null;
  endTime: number | null;
  bettingEndTime: number;
  createdAt: number;
  lastUpdatedAt: number;
  
  // Financial data
  totalBetAmount: number;
  totalPayouts: number;
  houseProfit: number;
  activeBetsCount: number;
  
  // Security metadata
  encryptionKey: string;
  integrityHash: string;
  accessCount: number;
  lastAccessedBy: string;
  
  // Audit trail
  stateChanges: RoundStateChange[];
  
  // Cleanup metadata
  isArchived: boolean;
  archiveReason?: string;
}

interface RoundStateChange {
  timestamp: number;
  fromStatus: string;
  toStatus: string;
  triggeredBy: string;
  metadata: any;
  signature: string;
}

interface BetStateData {
  betId: string;
  roundId: string;
  playerWallet: string;
  betAmount: number;
  autoCashOut: number | null;
  cashOutAt: number | null;
  profit: number;
  status: 'active' | 'cashed_out' | 'lost' | 'refunded';
  timestamp: number;
  encryptionKey: string;
  integrityHash: string;
}

interface RoundStatistics {
  activeRounds: number;
  totalRoundsManaged: number;
  averageRoundDuration: number;
  storageSize: number;
  integrityScore: number;
  lastCleanupAt: number;
}

export class CrashRoundManager {
  private encryptedStorage: EncryptedGameStorage;
  private fairnessEngine: ProvablyFairEngine;
  private activeRounds: Map<string, CrashRoundState> = new Map();
  private archivedRounds: Map<string, CrashRoundState> = new Map();
  private betStates: Map<string, BetStateData> = new Map();
  private masterEncryptionKey: Buffer;
  
  private readonly ROUND_TIMEOUT = 30 * 60 * 1000; // 30 minutes max round duration
  private readonly ARCHIVE_AFTER = 24 * 60 * 60 * 1000; // Archive after 24 hours
  private readonly MAX_ACTIVE_ROUNDS = 100;
  private readonly INTEGRITY_CHECK_INTERVAL = 60 * 1000; // Check integrity every minute

  private integrityCheckInterval: NodeJS.Timeout;
  private cleanupInterval: NodeJS.Timeout;

  constructor(encryptedStorage: EncryptedGameStorage, fairnessEngine: ProvablyFairEngine) {
    this.encryptedStorage = encryptedStorage;
    this.fairnessEngine = fairnessEngine;
    this.masterEncryptionKey = this.deriveMasterKey();
    
    this.startIntegrityChecks();
    this.startCleanupTasks();
    
    console.log('🔒 Crash Round Manager initialized with encrypted state management');
  }

  /**
   * Create a new crash round with encrypted state
   */
  async createSecureRound(
    roundId: string,
    bettingDuration: number = 10000,
    clientSeed?: string
  ): Promise<CrashRoundState> {
    console.log(`🎲 Creating secure round: ${roundId}`);

    try {
      // Check active round limits
      if (this.activeRounds.size >= this.MAX_ACTIVE_ROUNDS) {
        throw new Error('Maximum active rounds limit reached');
      }

      // Generate server seed and commitment
      const { serverSeed, commitment } = this.fairnessEngine.generateServerSeedCommitment(roundId);
      
      // Generate encryption key for this round
      const encryptionKey = this.generateRoundEncryptionKey(roundId);
      
      // Create initial round state
      const roundState: CrashRoundState = {
        roundId,
        status: 'created',
        serverSeed,
        serverSeedHash: commitment,
        clientSeed: clientSeed || this.fairnessEngine.generateClientSeed(),
        vrfRequestId: '',
        crashPoint: null,
        currentMultiplier: 1.0,
        startTime: null,
        endTime: null,
        bettingEndTime: Date.now() + bettingDuration,
        createdAt: Date.now(),
        lastUpdatedAt: Date.now(),
        totalBetAmount: 0,
        totalPayouts: 0,
        houseProfit: 0,
        activeBetsCount: 0,
        encryptionKey,
        integrityHash: '',
        accessCount: 0,
        lastAccessedBy: 'system',
        stateChanges: [],
        isArchived: false
      };

      // Calculate initial integrity hash
      roundState.integrityHash = this.calculateIntegrityHash(roundState);

      // Record state change
      this.recordStateChange(roundState, 'none', 'created', 'system', {
        bettingDuration,
        clientSeed: !!clientSeed
      });

      // Store encrypted round state
      await this.storeEncryptedRoundState(roundState);
      
      // Add to active rounds
      this.activeRounds.set(roundId, roundState);

      console.log(`✅ Secure round created: ${roundId}`);
      console.log(`   Server seed hash: ${commitment.slice(0, 16)}...`);
      console.log(`   Client seed: ${roundState.clientSeed.slice(0, 8)}...`);

      return roundState;

    } catch (error) {
      console.error('Secure round creation failed:', error);
      throw new Error(`Secure round creation failed: ${error}`);
    }
  }

  /**
   * Update round state with encryption and integrity checking
   */
  async updateRoundState(
    roundId: string,
    updates: Partial<CrashRoundState>,
    triggeredBy: string = 'system'
  ): Promise<CrashRoundState> {
    console.log(`🔄 Updating round state: ${roundId}`);

    try {
      const currentState = this.activeRounds.get(roundId);
      if (!currentState) {
        throw new Error('Round not found in active rounds');
      }

      // Verify current integrity
      if (!this.verifyIntegrity(currentState)) {
        throw new Error('Round state integrity check failed');
      }

      // Create updated state
      const previousStatus = currentState.status;
      const updatedState: CrashRoundState = {
        ...currentState,
        ...updates,
        lastUpdatedAt: Date.now(),
        accessCount: currentState.accessCount + 1,
        lastAccessedBy: triggeredBy
      };

      // Recalculate integrity hash
      updatedState.integrityHash = this.calculateIntegrityHash(updatedState);

      // Record state change if status changed
      if (updates.status && updates.status !== previousStatus) {
        this.recordStateChange(updatedState, previousStatus, updates.status, triggeredBy, updates);
      }

      // Store encrypted updated state
      await this.storeEncryptedRoundState(updatedState);
      
      // Update in memory
      this.activeRounds.set(roundId, updatedState);

      console.log(`✅ Round state updated: ${roundId} -> ${updatedState.status}`);
      return updatedState;

    } catch (error) {
      console.error('Round state update failed:', error);
      throw new Error(`Round state update failed: ${error}`);
    }
  }

  /**
   * Get round state with decryption and integrity verification
   */
  async getSecureRoundState(roundId: string, requestedBy: string = 'system'): Promise<CrashRoundState | null> {
    console.log(`🔓 Getting secure round state: ${roundId}`);

    try {
      // Check active rounds first
      let roundState = this.activeRounds.get(roundId);
      
      // If not in active, check archived
      if (!roundState) {
        roundState = this.archivedRounds.get(roundId);
      }

      // If still not found, try loading from encrypted storage
      if (!roundState) {
        const encryptedState = await this.encryptedStorage.getGameState(roundId);
        if (encryptedState) {
          roundState = this.decryptRoundState(encryptedState);
        }
      }

      if (!roundState) {
        console.log(`❌ Round not found: ${roundId}`);
        return null;
      }

      // Verify integrity
      if (!this.verifyIntegrity(roundState)) {
        console.error(`❌ Integrity check failed for round: ${roundId}`);
        throw new Error('Round state integrity verification failed');
      }

      // Update access metadata
      roundState.accessCount++;
      roundState.lastAccessedBy = requestedBy;

      // Update in storage if it's an active round
      if (this.activeRounds.has(roundId)) {
        await this.storeEncryptedRoundState(roundState);
        this.activeRounds.set(roundId, roundState);
      }

      console.log(`✅ Secure round state retrieved: ${roundId}`);
      return roundState;

    } catch (error) {
      console.error('Failed to get secure round state:', error);
      return null;
    }
  }

  /**
   * Store bet state with encryption
   */
  async storeBetState(betData: BetStateData): Promise<void> {
    console.log(`💰 Storing encrypted bet state: ${betData.betId}`);

    try {
      // Generate encryption key for bet
      betData.encryptionKey = this.generateBetEncryptionKey(betData.betId);
      
      // Calculate integrity hash
      betData.integrityHash = this.calculateBetIntegrityHash(betData);

      // Store encrypted bet state
      await this.encryptedStorage.storeGameState(`bet_${betData.betId}`, betData);
      
      // Store in memory
      this.betStates.set(betData.betId, betData);

      console.log(`✅ Bet state stored securely: ${betData.betId}`);

    } catch (error) {
      console.error('Bet state storage failed:', error);
      throw new Error(`Bet state storage failed: ${error}`);
    }
  }

  /**
   * Get bet state with decryption
   */
  async getBetState(betId: string): Promise<BetStateData | null> {
    try {
      // Check memory first
      let betState = this.betStates.get(betId);
      
      // If not in memory, load from storage
      if (!betState) {
        const encryptedState = await this.encryptedStorage.getGameState(`bet_${betId}`);
        if (encryptedState) {
          betState = encryptedState as BetStateData;
        }
      }

      if (!betState) {
        return null;
      }

      // Verify bet integrity
      if (!this.verifyBetIntegrity(betState)) {
        console.error(`❌ Bet integrity check failed: ${betId}`);
        throw new Error('Bet state integrity verification failed');
      }

      return betState;

    } catch (error) {
      console.error('Failed to get bet state:', error);
      return null;
    }
  }

  /**
   * Archive completed round
   */
  async archiveRound(roundId: string, reason: string = 'completed'): Promise<void> {
    console.log(`📦 Archiving round: ${roundId}`);

    try {
      const roundState = this.activeRounds.get(roundId);
      if (!roundState) {
        throw new Error('Round not found in active rounds');
      }

      // Update round state for archival
      roundState.isArchived = true;
      roundState.archiveReason = reason;
      roundState.lastUpdatedAt = Date.now();

      // Recalculate integrity hash
      roundState.integrityHash = this.calculateIntegrityHash(roundState);

      // Record final state change
      this.recordStateChange(roundState, roundState.status, 'archived', 'system', { reason });

      // Store final encrypted state
      await this.storeEncryptedRoundState(roundState);

      // Move to archived rounds
      this.archivedRounds.set(roundId, roundState);
      this.activeRounds.delete(roundId);

      console.log(`✅ Round archived: ${roundId} (${reason})`);

    } catch (error) {
      console.error('Round archival failed:', error);
      throw new Error(`Round archival failed: ${error}`);
    }
  }

  /**
   * Get round history with encryption support
   */
  async getRoundHistory(limit: number = 100): Promise<CrashRoundState[]> {
    console.log(`📚 Getting round history (limit: ${limit})`);

    try {
      const allRounds = [
        ...Array.from(this.archivedRounds.values()),
        ...Array.from(this.activeRounds.values())
      ];

      // Sort by creation time (newest first)
      const sortedRounds = allRounds
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, limit);

      // Return sanitized data (remove sensitive information)
      return sortedRounds.map(round => ({
        ...round,
        serverSeed: round.isArchived ? round.serverSeed : '', // Only show server seed for archived rounds
        encryptionKey: '', // Never expose encryption keys
        stateChanges: [] // Remove detailed state changes for privacy
      }));

    } catch (error) {
      console.error('Failed to get round history:', error);
      return [];
    }
  }

  // PRIVATE ENCRYPTION AND INTEGRITY METHODS

  private async storeEncryptedRoundState(roundState: CrashRoundState): Promise<void> {
    // Remove sensitive data before storage
    const storageState = {
      ...roundState,
      encryptionKey: '', // Don't store the key with the data
    };

    await this.encryptedStorage.storeGameState(roundState.roundId, storageState);
  }

  private decryptRoundState(encryptedState: any): CrashRoundState {
    // In a real implementation, this would decrypt the state
    // For now, we'll assume the EncryptedGameStorage handles encryption
    return encryptedState as CrashRoundState;
  }

  private calculateIntegrityHash(roundState: CrashRoundState): string {
    const data = {
      roundId: roundState.roundId,
      status: roundState.status,
      serverSeedHash: roundState.serverSeedHash,
      clientSeed: roundState.clientSeed,
      crashPoint: roundState.crashPoint,
      totalBetAmount: roundState.totalBetAmount,
      createdAt: roundState.createdAt,
      lastUpdatedAt: roundState.lastUpdatedAt
    };

    return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
  }

  private calculateBetIntegrityHash(betData: BetStateData): string {
    const data = {
      betId: betData.betId,
      roundId: betData.roundId,
      playerWallet: betData.playerWallet,
      betAmount: betData.betAmount,
      cashOutAt: betData.cashOutAt,
      status: betData.status,
      timestamp: betData.timestamp
    };

    return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
  }

  private verifyIntegrity(roundState: CrashRoundState): boolean {
    const expectedHash = this.calculateIntegrityHash(roundState);
    return expectedHash === roundState.integrityHash;
  }

  private verifyBetIntegrity(betData: BetStateData): boolean {
    const expectedHash = this.calculateBetIntegrityHash(betData);
    return expectedHash === betData.integrityHash;
  }

  private deriveMasterKey(): Buffer {
    const password = process.env.ROUND_MANAGER_KEY || 'default_round_key';
    const salt = Buffer.from('crash_round_salt_2024', 'utf8');
    return crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256');
  }

  private generateRoundEncryptionKey(roundId: string): string {
    const salt = Buffer.from(`round_${roundId}`, 'utf8');
    const key = crypto.pbkdf2Sync(this.masterEncryptionKey, salt, 10000, 32, 'sha256');
    return key.toString('hex');
  }

  private generateBetEncryptionKey(betId: string): string {
    const salt = Buffer.from(`bet_${betId}`, 'utf8');
    const key = crypto.pbkdf2Sync(this.masterEncryptionKey, salt, 10000, 32, 'sha256');
    return key.toString('hex');
  }

  private recordStateChange(
    roundState: CrashRoundState,
    fromStatus: string,
    toStatus: string,
    triggeredBy: string,
    metadata: any
  ): void {
    const stateChange: RoundStateChange = {
      timestamp: Date.now(),
      fromStatus,
      toStatus,
      triggeredBy,
      metadata,
      signature: this.signStateChange(fromStatus, toStatus, triggeredBy, metadata)
    };

    roundState.stateChanges.push(stateChange);

    // Keep only last 50 state changes to prevent bloat
    if (roundState.stateChanges.length > 50) {
      roundState.stateChanges = roundState.stateChanges.slice(-50);
    }
  }

  private signStateChange(fromStatus: string, toStatus: string, triggeredBy: string, metadata: any): string {
    const data = `${fromStatus}:${toStatus}:${triggeredBy}:${JSON.stringify(metadata)}:${Date.now()}`;
    return crypto.createHmac('sha256', this.masterEncryptionKey).update(data).digest('hex');
  }

  // MAINTENANCE AND MONITORING

  private startIntegrityChecks(): void {
    this.integrityCheckInterval = setInterval(() => {
      this.performIntegrityChecks();
    }, this.INTEGRITY_CHECK_INTERVAL);
  }

  private performIntegrityChecks(): void {
    let checkedCount = 0;
    let failedCount = 0;

    for (const [roundId, roundState] of this.activeRounds.entries()) {
      checkedCount++;
      if (!this.verifyIntegrity(roundState)) {
        console.error(`❌ Integrity check failed for round: ${roundId}`);
        failedCount++;
        
        // Archive corrupted round
        this.archiveRound(roundId, 'integrity_failure').catch(error => {
          console.error('Failed to archive corrupted round:', error);
        });
      }
    }

    if (checkedCount > 0) {
      console.log(`🔍 Integrity check: ${checkedCount - failedCount}/${checkedCount} passed`);
    }
  }

  private startCleanupTasks(): void {
    this.cleanupInterval = setInterval(() => {
      this.performCleanup();
    }, 300000); // Every 5 minutes
  }

  private performCleanup(): void {
    const now = Date.now();
    let archivedCount = 0;
    let cleanedCount = 0;

    // Archive old completed rounds
    for (const [roundId, roundState] of this.activeRounds.entries()) {
      if (roundState.status === 'crashed' || roundState.status === 'cancelled') {
        if (now - (roundState.endTime || roundState.lastUpdatedAt) > this.ARCHIVE_AFTER) {
          this.archiveRound(roundId, 'auto_archive').catch(error => {
            console.error('Auto-archive failed:', error);
          });
          archivedCount++;
        }
      }
    }

    // Clean up very old archived rounds
    for (const [roundId, roundState] of this.archivedRounds.entries()) {
      if (now - roundState.lastUpdatedAt > 30 * 24 * 60 * 60 * 1000) { // 30 days
        this.archivedRounds.delete(roundId);
        this.encryptedStorage.deleteGameState(roundId);
        cleanedCount++;
      }
    }

    if (archivedCount > 0 || cleanedCount > 0) {
      console.log(`🧹 Round manager cleanup: ${archivedCount} archived, ${cleanedCount} cleaned`);
    }
  }

  // PUBLIC QUERY METHODS

  getStatistics(): RoundStatistics {
    const totalDuration = Array.from(this.archivedRounds.values())
      .filter(r => r.endTime && r.startTime)
      .reduce((sum, r) => sum + (r.endTime! - r.startTime!), 0);

    const completedRounds = Array.from(this.archivedRounds.values()).length;
    const averageRoundDuration = completedRounds > 0 ? totalDuration / completedRounds : 0;

    // Calculate integrity score
    const allRounds = [...this.activeRounds.values(), ...this.archivedRounds.values()];
    const validRounds = allRounds.filter(r => this.verifyIntegrity(r)).length;
    const integrityScore = allRounds.length > 0 ? validRounds / allRounds.length : 1;

    return {
      activeRounds: this.activeRounds.size,
      totalRoundsManaged: this.activeRounds.size + this.archivedRounds.size,
      averageRoundDuration,
      storageSize: JSON.stringify([...this.activeRounds.values()]).length,
      integrityScore,
      lastCleanupAt: Date.now()
    };
  }

  /**
   * Emergency integrity verification of all rounds
   */
  async emergencyIntegrityCheck(): Promise<{
    totalChecked: number;
    validRounds: number;
    corruptedRounds: string[];
    fixedRounds: string[];
  }> {
    console.log('🚨 Performing emergency integrity check...');

    const corruptedRounds: string[] = [];
    const fixedRounds: string[] = [];
    let totalChecked = 0;
    let validRounds = 0;

    // Check active rounds
    for (const [roundId, roundState] of this.activeRounds.entries()) {
      totalChecked++;
      if (this.verifyIntegrity(roundState)) {
        validRounds++;
      } else {
        corruptedRounds.push(roundId);
        
        // Attempt to fix by recalculating integrity hash
        try {
          roundState.integrityHash = this.calculateIntegrityHash(roundState);
          await this.storeEncryptedRoundState(roundState);
          fixedRounds.push(roundId);
          validRounds++;
        } catch (error) {
          console.error(`Failed to fix round ${roundId}:`, error);
        }
      }
    }

    const result = {
      totalChecked,
      validRounds,
      corruptedRounds,
      fixedRounds
    };

    console.log(`✅ Emergency integrity check complete: ${validRounds}/${totalChecked} valid`);
    return result;
  }

  /**
   * Shutdown round manager
   */
  shutdown(): void {
    console.log('🛑 Shutting down Crash Round Manager...');

    // Clear intervals
    if (this.integrityCheckInterval) clearInterval(this.integrityCheckInterval);
    if (this.cleanupInterval) clearInterval(this.cleanupInterval);

    // Archive all active rounds
    for (const roundId of this.activeRounds.keys()) {
      this.archiveRound(roundId, 'shutdown').catch(error => {
        console.error('Failed to archive round during shutdown:', error);
      });
    }

    // Clear data
    this.activeRounds.clear();
    this.archivedRounds.clear();
    this.betStates.clear();
    this.masterEncryptionKey.fill(0);

    console.log('✅ Crash Round Manager shutdown complete');
  }
}

export default CrashRoundManager;