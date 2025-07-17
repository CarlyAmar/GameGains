import { Connection, PublicKey } from '@solana/web3.js';
import SecurityMiddleware, { SecurityContext } from './security/SecurityMiddleware';
import SOC2ComplianceManager from './security/SOC2ComplianceManager';
import SecureSessionManager from './secure/SecureSessionManager.browser';

export interface UMAAssertion {
  assertionId: string;
  streamerId: string;
  betId: string;
  claim: string;
  asserter: string;
  callbackRecipient: string;
  escalationManager: string;
  caller: string;
  expirationTime: number;
  currency: string;
  bond: number;
  identifier: string;
  domainId: string;
  timestamp: Date;
  status: 'pending' | 'settled' | 'disputed' | 'expired';
  result?: boolean;
  disputeWindow: number;
}

export interface StreamerBetResolution {
  betId: string;
  streamerId: string;
  gameRound: string;
  outcome: 'win' | 'loss';
  multiplier?: number;
  timestamp: Date;
  evidence: {
    videoClipId?: string;
    gameStateHash: string;
    blockNumber: number;
    transactionHash: string;
    witnessSignatures: string[];
  };
  validated: boolean;
  disputePeriodEnd: Date;
}

export interface OracleConfig {
  optimisticOracleV3Address: string;
  defaultCurrency: string;
  defaultBond: number;
  disputeWindow: number; // seconds
  escalationManager: string;
  identifier: string; // "GAMEGAINS_STREAMER_BET"
}

class UMAOracleService {
  private connection: Connection;
  private config: OracleConfig;
  private initialized: boolean = false;
  private assertions: Map<string, UMAAssertion> = new Map();
  private resolutions: Map<string, StreamerBetResolution> = new Map();
  
  // Security components
  private securityMiddleware: SecurityMiddleware;
  private complianceManager: SOC2ComplianceManager;
  private sessionManager: SecureSessionManager;

  constructor() {
    // UMA Optimistic Oracle V3 configuration
    this.config = {
      optimisticOracleV3Address: import.meta.env.VITE_UMA_ORACLE_ADDRESS || 'UMA3...', // Placeholder
      defaultCurrency: import.meta.env.VITE_UMA_CURRENCY || 'USDC',
      defaultBond: parseFloat(import.meta.env.VITE_UMA_BOND || '100'), // 100 USDC
      disputeWindow: parseInt(import.meta.env.VITE_UMA_DISPUTE_WINDOW || '7200'), // 2 hours
      escalationManager: import.meta.env.VITE_UMA_ESCALATION_MANAGER || '',
      identifier: 'GAMEGAINS_STREAMER_BET'
    };
    
    // Initialize security components
    this.securityMiddleware = SecurityMiddleware.getInstance();
    this.complianceManager = SOC2ComplianceManager.getInstance();
    this.sessionManager = SecureSessionManager.getInstance();
  }

  async initialize(): Promise<void> {
    try {
      // Initialize Solana connection
      const rpcUrl = import.meta.env.VITE_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
      this.connection = new Connection(rpcUrl, 'confirmed');

      // Test connection
      await this.connection.getSlot();

      this.initialized = true;
      console.log('✅ UMA Oracle Service initialized');
      console.log(`   Oracle Address: ${this.config.optimisticOracleV3Address}`);
      console.log(`   Currency: ${this.config.defaultCurrency}`);
      console.log(`   Bond: ${this.config.defaultBond}`);
      console.log(`   Dispute Window: ${this.config.disputeWindow}s`);

    } catch (error) {
      console.error('❌ UMA Oracle Service initialization failed:', error);
      throw error;
    }
  }

  /**
   * Submit a bet outcome assertion to UMA Oracle
   */
  async assertBetOutcome(params: {
    betId: string;
    streamerId: string;
    gameRound: string;
    outcome: 'win' | 'loss';
    multiplier?: number;
    evidence: {
      videoClipId?: string;
      gameStateHash: string;
      blockNumber: number;
      transactionHash: string;
      witnessSignatures: string[];
    };
    asserter: string;
    wallet: any;
  }): Promise<UMAAssertion> {
    if (!this.initialized) {
      throw new Error('UMA Oracle Service not initialized');
    }

    try {
      const { betId, streamerId, gameRound, outcome, multiplier, evidence, asserter } = params;

      // Construct the claim for the assertion
      const claim = this.constructClaim({
        betId,
        streamerId,
        gameRound,
        outcome,
        multiplier,
        evidence
      });

      // Generate assertion ID
      const assertionId = `assertion_${betId}_${Date.now()}`;

      // Create UMA assertion
      const assertion: UMAAssertion = {
        assertionId,
        streamerId,
        betId,
        claim,
        asserter,
        callbackRecipient: asserter, // Could be a smart contract
        escalationManager: this.config.escalationManager,
        caller: asserter,
        expirationTime: Date.now() + (this.config.disputeWindow * 1000),
        currency: this.config.defaultCurrency,
        bond: this.config.defaultBond,
        identifier: this.config.identifier,
        domainId: '1', // Mainnet
        timestamp: new Date(),
        status: 'pending',
        disputeWindow: this.config.disputeWindow
      };

      // In production, this would call the actual UMA Oracle contract
      // For now, we'll simulate the assertion process
      console.log('📝 Submitting assertion to UMA Oracle V3:');
      console.log(`   Assertion ID: ${assertionId}`);
      console.log(`   Claim: ${claim}`);
      console.log(`   Bond: ${assertion.bond} ${assertion.currency}`);
      console.log(`   Dispute window: ${assertion.disputeWindow}s`);

      // Store assertion
      this.assertions.set(assertionId, assertion);

      // Create resolution record
      const resolution: StreamerBetResolution = {
        betId,
        streamerId,
        gameRound,
        outcome,
        multiplier,
        timestamp: new Date(),
        evidence,
        validated: false,
        disputePeriodEnd: new Date(assertion.expirationTime)
      };

      this.resolutions.set(betId, resolution);

      // Simulate UMA Oracle processing delay
      setTimeout(() => {
        this.processAssertion(assertionId);
      }, 5000); // 5 second delay for demo

      return assertion;

    } catch (error) {
      console.error('Failed to assert bet outcome:', error);
      throw error;
    }
  }

  /**
   * Construct a standardized claim for UMA Oracle
   */
  private constructClaim(params: {
    betId: string;
    streamerId: string;
    gameRound: string;
    outcome: 'win' | 'loss';
    multiplier?: number;
    evidence: {
      videoClipId?: string;
      gameStateHash: string;
      blockNumber: number;
      transactionHash: string;
      witnessSignatures: string[];
    };
  }): string {
    const { betId, streamerId, gameRound, outcome, multiplier, evidence } = params;

    return `GameGains Streamer Bet Resolution: Bet ${betId} for streamer ${streamerId} in game round ${gameRound} resulted in ${outcome}${multiplier ? ` with multiplier ${multiplier}x` : ''}. Evidence: Game state hash ${evidence.gameStateHash}, block ${evidence.blockNumber}, transaction ${evidence.transactionHash}${evidence.videoClipId ? `, video clip ${evidence.videoClipId}` : ''}, verified by ${evidence.witnessSignatures.length} witnesses.`;
  }

  /**
   * Process an assertion (simulate UMA Oracle behavior)
   */
  private async processAssertion(assertionId: string): Promise<void> {
    const assertion = this.assertions.get(assertionId);
    if (!assertion) return;

    try {
      // Simulate oracle processing time
      console.log(`🔍 UMA Oracle processing assertion: ${assertionId}`);

      // Check if assertion has been disputed (simulate random dispute for demo)
      const isDisputed = Math.random() < 0.05; // 5% chance of dispute

      if (isDisputed) {
        assertion.status = 'disputed';
        console.log(`⚠️ Assertion ${assertionId} has been disputed`);
        
        // In production, this would trigger the escalation process
        // For demo, we'll resolve it after additional delay
        setTimeout(() => {
          this.resolveDisputedAssertion(assertionId);
        }, 10000);
      } else {
        // Assertion settles without dispute
        assertion.status = 'settled';
        assertion.result = true; // Assertion is accepted

        // Update resolution
        const resolution = this.resolutions.get(assertion.betId);
        if (resolution) {
          resolution.validated = true;
        }

        console.log(`✅ Assertion ${assertionId} settled successfully`);
        console.log(`   Result: ${assertion.result ? 'ACCEPTED' : 'REJECTED'}`);
      }

      this.assertions.set(assertionId, assertion);

    } catch (error) {
      console.error(`Failed to process assertion ${assertionId}:`, error);
      assertion.status = 'expired';
      this.assertions.set(assertionId, assertion);
    }
  }

  /**
   * Resolve a disputed assertion
   */
  private async resolveDisputedAssertion(assertionId: string): Promise<void> {
    const assertion = this.assertions.get(assertionId);
    if (!assertion) return;

    // Simulate dispute resolution process
    console.log(`🏛️ Resolving disputed assertion: ${assertionId}`);

    // In production, this would involve UMA's dispute resolution mechanism
    // For demo, we'll assume the original assertion was correct
    assertion.status = 'settled';
    assertion.result = true;

    const resolution = this.resolutions.get(assertion.betId);
    if (resolution) {
      resolution.validated = true;
    }

    console.log(`✅ Disputed assertion ${assertionId} resolved: ${assertion.result ? 'ACCEPTED' : 'REJECTED'}`);
    this.assertions.set(assertionId, assertion);
  }

  /**
   * Get assertion status
   */
  async getAssertion(assertionId: string): Promise<UMAAssertion | null> {
    return this.assertions.get(assertionId) || null;
  }

  /**
   * Get bet resolution
   */
  async getBetResolution(betId: string): Promise<StreamerBetResolution | null> {
    return this.resolutions.get(betId) || null;
  }

  /**
   * Check if a bet outcome has been validated
   */
  async isBetValidated(betId: string): Promise<boolean> {
    const resolution = this.resolutions.get(betId);
    return resolution?.validated || false;
  }

  /**
   * Get all pending assertions
   */
  getPendingAssertions(): UMAAssertion[] {
    return Array.from(this.assertions.values()).filter(a => a.status === 'pending');
  }

  /**
   * Get all disputed assertions
   */
  getDisputedAssertions(): UMAAssertion[] {
    return Array.from(this.assertions.values()).filter(a => a.status === 'disputed');
  }

  /**
   * Calculate bond requirement for assertion
   */
  calculateBondRequirement(betAmount: number): number {
    // Bond scales with bet amount but has minimum and maximum
    const minBond = this.config.defaultBond;
    const maxBond = this.config.defaultBond * 10;
    const scaledBond = Math.max(minBond, betAmount * 0.1); // 10% of bet amount
    
    return Math.min(maxBond, scaledBond);
  }

  /**
   * Estimate dispute probability based on bet characteristics
   */
  estimateDisputeProbability(params: {
    betAmount: number;
    evidenceQuality: 'low' | 'medium' | 'high';
    streamerReputation: number; // 0-100
    gameType: string;
  }): number {
    const { betAmount, evidenceQuality, streamerReputation, gameType } = params;

    let baseProbability = 0.02; // 2% base dispute rate

    // Higher bet amounts are more likely to be disputed
    if (betAmount > 1000) baseProbability += 0.03;
    if (betAmount > 10000) baseProbability += 0.05;

    // Evidence quality affects dispute probability
    if (evidenceQuality === 'low') baseProbability += 0.08;
    if (evidenceQuality === 'medium') baseProbability += 0.03;
    // High quality evidence reduces dispute probability

    // Streamer reputation affects dispute probability
    const reputationFactor = (100 - streamerReputation) / 1000; // 0-0.1
    baseProbability += reputationFactor;

    // Some games are more subjective and dispute-prone
    const gameRiskFactors: Record<string, number> = {
      'crash': 0.01,
      'dice': 0.005,
      'blackjack': 0.02,
      'roulette': 0.005,
      'plinko': 0.01
    };
    baseProbability += gameRiskFactors[gameType.toLowerCase()] || 0.01;

    return Math.min(0.3, Math.max(0.001, baseProbability)); // Cap between 0.1% and 30%
  }

  /**
   * Get service statistics
   */
  getStatistics(): {
    totalAssertions: number;
    settledAssertions: number;
    disputedAssertions: number;
    averageSettlementTime: number;
    disputeRate: number;
  } {
    const assertions = Array.from(this.assertions.values());
    const totalAssertions = assertions.length;
    const settledAssertions = assertions.filter(a => a.status === 'settled').length;
    const disputedAssertions = assertions.filter(a => a.status === 'disputed').length;
    
    // Calculate average settlement time for settled assertions
    const settledTimes = assertions
      .filter(a => a.status === 'settled')
      .map(a => a.expirationTime - a.timestamp.getTime());
    const averageSettlementTime = settledTimes.length > 0 
      ? settledTimes.reduce((sum, time) => sum + time, 0) / settledTimes.length 
      : 0;

    const disputeRate = totalAssertions > 0 ? disputedAssertions / totalAssertions : 0;

    return {
      totalAssertions,
      settledAssertions,
      disputedAssertions,
      averageSettlementTime,
      disputeRate
    };
  }

  /**
   * Check if service is healthy
   */
  isHealthy(): boolean {
    return this.initialized && this.connection !== null;
  }
}

export const umaOracleService = new UMAOracleService();
export default UMAOracleService;