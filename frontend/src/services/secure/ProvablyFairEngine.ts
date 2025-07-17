import * as crypto from 'crypto';
import { ChainlinkVRFService } from './ChainlinkVRFService';

interface FairnessProof {
  serverSeed: string;
  clientSeed: string;
  vrfRandomness: string;
  nonce: number;
  combinedSeed: string;
  result: number;
  algorithm: string;
  timestamp: number;
  verificationHash: string;
}

interface FairnessVerification {
  isValid: boolean;
  originalResult: number;
  recalculatedResult: number;
  proof: FairnessProof;
  errorMessage?: string;
}

interface RoundFairnessData {
  roundId: string;
  serverSeedHash: string; // Committed before round
  serverSeed: string; // Revealed after round
  clientSeed: string;
  vrfRequestId: string;
  vrfRandomness: string;
  crashPoint: number;
  calculationMethod: string;
  timestamp: number;
}

export class ProvablyFairEngine {
  private vrfService: ChainlinkVRFService;
  private fairnessProofs: Map<string, RoundFairnessData> = new Map();
  private seedCommitments: Map<string, string> = new Map(); // roundId -> serverSeedHash
  
  private readonly HOUSE_EDGE = 0.01; // 1% house edge
  private readonly MAX_MULTIPLIER = 10000;
  private readonly MIN_MULTIPLIER = 1.0;

  constructor(vrfService: ChainlinkVRFService) {
    this.vrfService = vrfService;
    console.log('🎲 Provably Fair Engine initialized');
  }

  /**
   * Generate and commit server seed for a new round
   */
  generateServerSeedCommitment(roundId: string): { serverSeed: string; commitment: string } {
    console.log(`🔐 Generating server seed commitment for round ${roundId}`);

    // Generate cryptographically secure server seed
    const serverSeed = crypto.randomBytes(32).toString('hex');
    
    // Create commitment hash (SHA-256 of server seed)
    const commitment = crypto.createHash('sha256').update(serverSeed).digest('hex');
    
    // Store commitment for later verification
    this.seedCommitments.set(roundId, commitment);

    console.log(`✅ Server seed committed: ${commitment.slice(0, 16)}...`);
    
    return {
      serverSeed,
      commitment
    };
  }

  /**
   * Calculate provably fair crash point using multiple entropy sources
   */
  async calculateProvablyFairCrashPoint(
    roundId: string,
    serverSeed: string,
    clientSeed: string,
    vrfRandomness: string
  ): Promise<{ crashPoint: number; proof: FairnessProof }> {
    console.log(`🧮 Calculating provably fair crash point for round ${roundId}`);

    try {
      // 1. Verify server seed matches commitment
      const expectedCommitment = crypto.createHash('sha256').update(serverSeed).digest('hex');
      const storedCommitment = this.seedCommitments.get(roundId);
      
      if (storedCommitment && expectedCommitment !== storedCommitment) {
        throw new Error('Server seed does not match commitment');
      }

      // 2. Combine all entropy sources
      const combinedSeed = this.combineEntropySourcesV2(
        serverSeed,
        clientSeed,
        vrfRandomness,
        roundId
      );

      // 3. Calculate crash point using enhanced algorithm
      const crashPoint = this.calculateCrashPointFromSeed(combinedSeed);

      // 4. Create fairness proof
      const proof: FairnessProof = {
        serverSeed,
        clientSeed,
        vrfRandomness,
        nonce: this.extractNonce(roundId),
        combinedSeed,
        result: crashPoint,
        algorithm: 'SHA256-HMAC-ExpDist-v2',
        timestamp: Date.now(),
        verificationHash: this.generateVerificationHash(serverSeed, clientSeed, vrfRandomness, crashPoint)
      };

      // 5. Store fairness data
      const fairnessData: RoundFairnessData = {
        roundId,
        serverSeedHash: expectedCommitment,
        serverSeed,
        clientSeed,
        vrfRequestId: '', // Would be populated from VRF service
        vrfRandomness,
        crashPoint,
        calculationMethod: proof.algorithm,
        timestamp: proof.timestamp
      };

      this.fairnessProofs.set(roundId, fairnessData);

      console.log(`✅ Crash point calculated: ${crashPoint.toFixed(2)}x`);
      console.log(`   Algorithm: ${proof.algorithm}`);
      console.log(`   Combined Seed: ${combinedSeed.slice(0, 32)}...`);

      return { crashPoint, proof };

    } catch (error) {
      console.error('Crash point calculation failed:', error);
      throw new Error(`Provably fair calculation failed: ${error}`);
    }
  }

  /**
   * Enhanced entropy combination using HMAC and multiple hash functions
   */
  private combineEntropySourcesV2(
    serverSeed: string,
    clientSeed: string,
    vrfRandomness: string,
    roundId: string
  ): string {
    // Step 1: Create base entropy using HMAC-SHA256
    const hmacKey = crypto.createHash('sha256').update(`${serverSeed}:${clientSeed}`).digest();
    const hmac = crypto.createHmac('sha256', hmacKey);
    hmac.update(vrfRandomness);
    hmac.update(roundId);
    const baseEntropy = hmac.digest('hex');

    // Step 2: Apply additional hash rounds for security
    let entropy = baseEntropy;
    for (let i = 0; i < 1000; i++) {
      entropy = crypto.createHash('sha256').update(entropy + i.toString()).digest('hex');
    }

    // Step 3: Final entropy using all sources
    const finalEntropy = crypto.createHash('sha256')
      .update(`${entropy}:${serverSeed}:${clientSeed}:${vrfRandomness}:${roundId}`)
      .digest('hex');

    return finalEntropy;
  }

  /**
   * Calculate crash point from combined seed using exponential distribution
   */
  private calculateCrashPointFromSeed(combinedSeed: string): number {
    // Use first 52 bits for maximum precision (JavaScript safe integer range)
    const hex = combinedSeed.substring(0, 13); // 52 bits = 13 hex chars
    const randomValue = parseInt(hex, 16) / Math.pow(2, 52);

    // Apply house edge adjustment
    const houseEdgeAdjustment = 1 - this.HOUSE_EDGE;
    
    // Calculate crash point using inverse exponential distribution
    // Formula: crashPoint = 1 / (1 - random * houseEdgeAdjustment)
    const rawCrashPoint = 1 / (1 - randomValue * houseEdgeAdjustment);
    
    // Ensure minimum and maximum bounds
    const boundedCrashPoint = Math.max(this.MIN_MULTIPLIER, Math.min(rawCrashPoint, this.MAX_MULTIPLIER));
    
    // Round to 2 decimal places for consistency
    return Math.round(boundedCrashPoint * 100) / 100;
  }

  /**
   * Verify the fairness of a completed round
   */
  verifyRoundFairness(roundId: string): FairnessVerification {
    console.log(`🔍 Verifying fairness for round ${roundId}`);

    try {
      const fairnessData = this.fairnessProofs.get(roundId);
      if (!fairnessData) {
        return {
          isValid: false,
          originalResult: 0,
          recalculatedResult: 0,
          proof: {} as FairnessProof,
          errorMessage: 'Fairness data not found'
        };
      }

      // Recalculate crash point using stored data
      const recalculatedCombinedSeed = this.combineEntropySourcesV2(
        fairnessData.serverSeed,
        fairnessData.clientSeed,
        fairnessData.vrfRandomness,
        roundId
      );

      const recalculatedCrashPoint = this.calculateCrashPointFromSeed(recalculatedCombinedSeed);

      // Create verification proof
      const proof: FairnessProof = {
        serverSeed: fairnessData.serverSeed,
        clientSeed: fairnessData.clientSeed,
        vrfRandomness: fairnessData.vrfRandomness,
        nonce: this.extractNonce(roundId),
        combinedSeed: recalculatedCombinedSeed,
        result: recalculatedCrashPoint,
        algorithm: fairnessData.calculationMethod,
        timestamp: fairnessData.timestamp,
        verificationHash: this.generateVerificationHash(
          fairnessData.serverSeed,
          fairnessData.clientSeed,
          fairnessData.vrfRandomness,
          recalculatedCrashPoint
        )
      };

      // Check if results match (within tolerance for floating point precision)
      const tolerance = 0.01;
      const isValid = Math.abs(fairnessData.crashPoint - recalculatedCrashPoint) < tolerance;

      const verification: FairnessVerification = {
        isValid,
        originalResult: fairnessData.crashPoint,
        recalculatedResult: recalculatedCrashPoint,
        proof,
        errorMessage: isValid ? undefined : 'Crash point verification failed'
      };

      console.log(`✅ Fairness verification: ${isValid ? 'VALID' : 'INVALID'}`);
      console.log(`   Original: ${fairnessData.crashPoint.toFixed(2)}x`);
      console.log(`   Recalculated: ${recalculatedCrashPoint.toFixed(2)}x`);

      return verification;

    } catch (error) {
      console.error('Fairness verification failed:', error);
      return {
        isValid: false,
        originalResult: 0,
        recalculatedResult: 0,
        proof: {} as FairnessProof,
        errorMessage: `Verification error: ${error}`
      };
    }
  }

  /**
   * Generate verification hash for integrity checking
   */
  private generateVerificationHash(
    serverSeed: string,
    clientSeed: string,
    vrfRandomness: string,
    result: number
  ): string {
    const data = `${serverSeed}:${clientSeed}:${vrfRandomness}:${result}:${Date.now()}`;
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  /**
   * Extract nonce from round ID for additional entropy
   */
  private extractNonce(roundId: string): number {
    const hash = crypto.createHash('sha256').update(roundId).digest('hex');
    return parseInt(hash.substring(0, 8), 16);
  }

  /**
   * Generate client seed (for player to influence randomness)
   */
  generateClientSeed(): string {
    return crypto.randomBytes(16).toString('hex');
  }

  /**
   * Validate client seed format
   */
  validateClientSeed(clientSeed: string): boolean {
    // Client seed should be 32 hex characters (16 bytes)
    const hexRegex = /^[0-9a-fA-F]{32}$/;
    return hexRegex.test(clientSeed);
  }

  /**
   * Create public verification URL for a round
   */
  generateVerificationURL(roundId: string): string {
    const fairnessData = this.fairnessProofs.get(roundId);
    if (!fairnessData) {
      throw new Error('Round fairness data not found');
    }

    // Encode verification data
    const verificationData = {
      roundId,
      serverSeed: fairnessData.serverSeed,
      clientSeed: fairnessData.clientSeed,
      vrfRandomness: fairnessData.vrfRandomness,
      crashPoint: fairnessData.crashPoint,
      algorithm: fairnessData.calculationMethod
    };

    const encodedData = Buffer.from(JSON.stringify(verificationData)).toString('base64');
    return `https://verify.gamegains.io/crash?data=${encodedData}`;
  }

  /**
   * Batch verify multiple rounds
   */
  batchVerifyRounds(roundIds: string[]): { [roundId: string]: FairnessVerification } {
    console.log(`🔍 Batch verifying ${roundIds.length} rounds...`);

    const results: { [roundId: string]: FairnessVerification } = {};

    for (const roundId of roundIds) {
      results[roundId] = this.verifyRoundFairness(roundId);
    }

    const validCount = Object.values(results).filter(r => r.isValid).length;
    console.log(`✅ Batch verification complete: ${validCount}/${roundIds.length} valid`);

    return results;
  }

  /**
   * Get fairness statistics
   */
  getFairnessStatistics(): {
    totalRounds: number;
    averageCrashPoint: number;
    distributionStats: {
      under2x: number;
      between2x5x: number;
      between5x10x: number;
      over10x: number;
    };
    houseEdgeActual: number;
  } {
    const rounds = Array.from(this.fairnessProofs.values());
    
    if (rounds.length === 0) {
      return {
        totalRounds: 0,
        averageCrashPoint: 0,
        distributionStats: { under2x: 0, between2x5x: 0, between5x10x: 0, over10x: 0 },
        houseEdgeActual: 0
      };
    }

    const totalRounds = rounds.length;
    const averageCrashPoint = rounds.reduce((sum, round) => sum + round.crashPoint, 0) / totalRounds;

    // Calculate distribution
    const distributionStats = {
      under2x: rounds.filter(r => r.crashPoint < 2).length / totalRounds,
      between2x5x: rounds.filter(r => r.crashPoint >= 2 && r.crashPoint < 5).length / totalRounds,
      between5x10x: rounds.filter(r => r.crashPoint >= 5 && r.crashPoint < 10).length / totalRounds,
      over10x: rounds.filter(r => r.crashPoint >= 10).length / totalRounds
    };

    // Calculate actual house edge (theoretical should be 1%)
    const theoreticalAverage = 1 / (1 - this.HOUSE_EDGE);
    const houseEdgeActual = (theoreticalAverage - averageCrashPoint) / theoreticalAverage;

    return {
      totalRounds,
      averageCrashPoint,
      distributionStats,
      houseEdgeActual
    };
  }

  /**
   * Export fairness data for external verification
   */
  exportFairnessData(roundId: string): RoundFairnessData | null {
    return this.fairnessProofs.get(roundId) || null;
  }

  /**
   * Import and verify external fairness data
   */
  importAndVerifyFairnessData(data: RoundFairnessData): FairnessVerification {
    console.log(`📥 Importing fairness data for round ${data.roundId}`);

    // Store imported data temporarily
    this.fairnessProofs.set(data.roundId, data);

    // Verify the imported data
    const verification = this.verifyRoundFairness(data.roundId);

    if (!verification.isValid) {
      // Remove invalid data
      this.fairnessProofs.delete(data.roundId);
    }

    return verification;
  }

  /**
   * Generate comprehensive fairness report
   */
  generateFairnessReport(): {
    reportId: string;
    timestamp: number;
    statistics: ReturnType<typeof this.getFairnessStatistics>;
    sampleVerifications: FairnessVerification[];
    summary: {
      totalVerified: number;
      validRounds: number;
      invalidRounds: number;
      integrityScore: number;
    };
  } {
    console.log('📊 Generating comprehensive fairness report...');

    const reportId = `report_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const statistics = this.getFairnessStatistics();
    
    // Sample 10 random rounds for verification
    const allRoundIds = Array.from(this.fairnessProofs.keys());
    const sampleSize = Math.min(10, allRoundIds.length);
    const sampleRoundIds = allRoundIds.sort(() => Math.random() - 0.5).slice(0, sampleSize);
    const sampleVerifications = sampleRoundIds.map(id => this.verifyRoundFairness(id));

    const validRounds = sampleVerifications.filter(v => v.isValid).length;
    const invalidRounds = sampleVerifications.length - validRounds;
    const integrityScore = sampleVerifications.length > 0 ? validRounds / sampleVerifications.length : 0;

    const report = {
      reportId,
      timestamp: Date.now(),
      statistics,
      sampleVerifications,
      summary: {
        totalVerified: sampleVerifications.length,
        validRounds,
        invalidRounds,
        integrityScore
      }
    };

    console.log(`✅ Fairness report generated: ${(integrityScore * 100).toFixed(1)}% integrity score`);

    return report;
  }

  /**
   * Cleanup old fairness data
   */
  cleanup(): void {
    const now = Date.now();
    const maxAge = 30 * 24 * 60 * 60 * 1000; // 30 days
    let cleanedCount = 0;

    for (const [roundId, data] of this.fairnessProofs.entries()) {
      if (now - data.timestamp > maxAge) {
        this.fairnessProofs.delete(roundId);
        this.seedCommitments.delete(roundId);
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      console.log(`🧹 Fairness engine cleanup: removed ${cleanedCount} old rounds`);
    }
  }

  /**
   * Shutdown fairness engine
   */
  shutdown(): void {
    this.fairnessProofs.clear();
    this.seedCommitments.clear();
    console.log('🛑 Provably Fair Engine shutdown');
  }
}

export default ProvablyFairEngine;