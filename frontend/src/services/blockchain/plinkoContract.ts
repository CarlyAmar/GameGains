import { Connection, PublicKey, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import * as anchor from '@project-serum/anchor';
import { Program, AnchorProvider, web3 } from '@project-serum/anchor';
import { sha256 } from 'js-sha256';
import { ChainlinkVRFService } from '../secure/ChainlinkVRFService';

// Types for Plinko Game Smart Contract
export interface PlinkoBoard {
  rows: number;
  risk: 'low' | 'medium' | 'high';
  multipliers: number[];
  pegPattern: number[][];
}

export interface BallPath {
  startX: number;
  path: number[]; // Array of left/right decisions (0 = left, 1 = right)
  finalBucket: number;
  multiplier: number;
}

export interface PlinkoGameResult {
  gameId: string;
  ballId: string;
  path: BallPath;
  betAmount: number;
  payout: number;
  multiplier: number;
  timestamp: number;
  transactionSignature: string;
  vrfRequestId: string;
  isWin: boolean;
}

export interface PlinkoRound {
  roundId: string;
  playerId: PublicKey;
  betAmount: number;
  ballCount: number;
  risk: 'low' | 'medium' | 'high';
  rows: number;
  ballPaths: BallPath[];
  totalMultiplier: number;
  totalPayout: number;
  stage: 'SETUP' | 'DROPPING' | 'COMPLETED';
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  vrfRequestId: string;
  timestamp: number;
  transactionSignature: string;
}

export interface ProvablyFairData {
  gameId: string;
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  combinedSeed: string;
  ballPaths: BallPath[];
  isVerified: boolean;
  chainlinkVRF: string;
  blockHash: string;
  timestamp: number;
}

export interface PlinkoConfig {
  minBet: number;
  maxBet: number;
  maxBalls: number;
  houseEdge: number;
  maxPayout: number;
  riskMultipliers: {
    low: { [key: number]: number[] };
    medium: { [key: number]: number[] };
    high: { [key: number]: number[] };
  };
}

export interface PatternAnalysis {
  suspicious: boolean;
  reasons: string[];
  riskScore: number;
  gameFrequency: number;
  winRate: number;
  averageMultiplier: number;
  ballPathConsistency: number;
}

export class PlinkoSmartContract {
  private connection: Connection;
  private program: Program | null = null;
  private provider: AnchorProvider | null = null;
  private network: 'mainnet' | 'devnet' | 'testnet';
  private vrfService: ChainlinkVRFService;
  
  // Smart contract addresses
  private readonly PLINKO_PROGRAM_ID = new PublicKey('PlinkoProgram11111111111111111111111111111');
  private readonly VRF_PROGRAM_ID = new PublicKey('VRFProgram11111111111111111111111111111111');
  private readonly AUTHORITY_KEYPAIR = web3.Keypair.generate();

  // Multiplier tables for different risk levels and row counts
  private readonly MULTIPLIER_TABLES = {
    low: {
      8: [5.6, 2.1, 1.1, 1, 0.5, 1, 1.1, 2.1, 5.6],
      12: [8.1, 3, 1.6, 1, 0.7, 0.7, 0.7, 0.7, 1, 1.6, 3, 8.1],
      16: [15.5, 8, 3, 2, 1.5, 1, 0.7, 0.7, 0.7, 0.7, 1, 1.5, 2, 3, 8, 15.5]
    },
    medium: {
      8: [13, 3, 1.3, 0.7, 0.4, 0.7, 1.3, 3, 13],
      12: [25, 6, 2, 1.4, 0.6, 0.4, 0.4, 0.4, 0.6, 1.4, 2, 6, 25],
      16: [43, 13, 6, 3, 1.3, 0.7, 0.4, 0.2, 0.2, 0.4, 0.7, 1.3, 3, 6, 13, 43]
    },
    high: {
      8: [29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29],
      12: [110, 16, 3, 1.3, 0.3, 0.2, 0.2, 0.2, 0.3, 1.3, 3, 16, 110],
      16: [620, 83, 12, 4, 1, 0.2, 0.1, 0.1, 0.1, 0.1, 0.2, 1, 4, 12, 83, 620]
    }
  };

  constructor(connection: Connection, network: 'mainnet' | 'devnet' | 'testnet' = 'devnet') {
    this.connection = connection;
    this.network = network;
    this.vrfService = new ChainlinkVRFService(connection, network);
    
    console.log(`🎯 Plinko Smart Contract initialized on ${network}`);
  }

  async initialize(provider: AnchorProvider): Promise<void> {
    this.provider = provider;
    
    // Load the Plinko game IDL
    const idl: any = await this.loadPlinkoGameIDL();
    this.program = new Program(idl, this.PLINKO_PROGRAM_ID, provider);
    
    console.log('🎯 Plinko contract initialized with provider');
  }

  private async loadPlinkoGameIDL(): Promise<any> {
    // Mock IDL structure for Plinko game
    return {
      version: "0.1.0",
      name: "plinko_game",
      instructions: [
        {
          name: "createPlinkoRound",
          accounts: [
            { name: "authority", isMut: true, isSigner: true },
            { name: "player", isMut: true, isSigner: true },
            { name: "roundAccount", isMut: true, isSigner: true },
            { name: "vrfAccount", isMut: false, isSigner: false },
            { name: "systemProgram", isMut: false, isSigner: false }
          ],
          args: [
            { name: "betAmount", type: "u64" },
            { name: "ballCount", type: "u8" },
            { name: "risk", type: "u8" }, // 0=low, 1=medium, 2=high
            { name: "rows", type: "u8" },
            { name: "clientSeed", type: "string" },
            { name: "serverSeed", type: "string" }
          ]
        },
        {
          name: "dropBall",
          accounts: [
            { name: "player", isMut: true, isSigner: true },
            { name: "roundAccount", isMut: true, isSigner: false }
          ],
          args: [
            { name: "ballIndex", type: "u8" }
          ]
        },
        {
          name: "completeRound",
          accounts: [
            { name: "authority", isMut: true, isSigner: true },
            { name: "roundAccount", isMut: true, isSigner: false }
          ],
          args: [
            { name: "finalPayout", type: "u64" }
          ]
        }
      ],
      accounts: [
        {
          name: "PlinkoRound",
          type: {
            kind: "struct",
            fields: [
              { name: "roundId", type: "string" },
              { name: "player", type: "publicKey" },
              { name: "betAmount", type: "u64" },
              { name: "ballCount", type: "u8" },
              { name: "risk", type: "u8" },
              { name: "rows", type: "u8" },
              { name: "totalMultiplier", type: "u64" }, // Stored as integer * 10000
              { name: "totalPayout", type: "u64" },
              { name: "stage", type: "u8" },
              { name: "serverSeed", type: "string" },
              { name: "clientSeed", type: "string" },
              { name: "nonce", type: "u32" }
            ]
          }
        }
      ]
    };
  }

  // Generate provably fair ball path
  generateBallPath(
    rows: number,
    serverSeed: string,
    clientSeed: string,
    nonce: number,
    ballIndex: number
  ): BallPath {
    // Create combined seed for this specific ball
    const combinedSeed = sha256(`${serverSeed}:${clientSeed}:${nonce}:${ballIndex}`);
    
    const path: number[] = [];
    let currentPosition = 0; // Start at center (relative position)
    
    // Generate path through pegs
    for (let row = 0; row < rows; row++) {
      // Use different parts of the hash for each row decision
      const seedSlice = combinedSeed.substr((row * 2) % 60, 8);
      const randomValue = parseInt(seedSlice, 16) / 0xFFFFFFFF;
      
      // 50% chance to go left or right
      const direction = randomValue < 0.5 ? 0 : 1; // 0 = left, 1 = right
      path.push(direction);
      
      // Update position (-1 for left, +1 for right from center)
      currentPosition += direction === 0 ? -1 : 1;
    }
    
    // Determine final bucket (convert position to bucket index)
    const totalBuckets = rows + 1;
    const centerBucket = Math.floor(totalBuckets / 2);
    const finalBucket = Math.max(0, Math.min(totalBuckets - 1, centerBucket + currentPosition));
    
    // Get multiplier for this bucket
    const multipliers = this.getMultipliers('medium', rows); // Default to medium risk for path generation
    const multiplier = multipliers[finalBucket] || 0;
    
    return {
      startX: 0.5, // Normalized start position (center)
      path,
      finalBucket,
      multiplier
    };
  }

  // Get multipliers for specific risk level and row count
  getMultipliers(risk: 'low' | 'medium' | 'high', rows: number): number[] {
    const validRows = [8, 12, 16];
    const actualRows = validRows.includes(rows) ? rows : 16;
    return this.MULTIPLIER_TABLES[risk][actualRows as keyof typeof this.MULTIPLIER_TABLES[typeof risk]] || [];
  }

  // Create a new Plinko round
  async createPlinkoRound(
    playerWallet: PublicKey,
    betAmount: number,
    ballCount: number,
    risk: 'low' | 'medium' | 'high',
    rows: number,
    clientSeed?: string
  ): Promise<PlinkoRound> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    if (betAmount < 0.01 || betAmount > 100) {
      throw new Error('Bet amount must be between 0.01 and 100 SOL');
    }

    if (ballCount < 1 || ballCount > 100) {
      throw new Error('Ball count must be between 1 and 100');
    }

    if (![8, 12, 16].includes(rows)) {
      throw new Error('Rows must be 8, 12, or 16');
    }

    try {
      console.log(`🎯 Creating Plinko round: ${ballCount} balls, ${betAmount} SOL each`);

      // Generate round parameters
      const roundId = `plinko_${Date.now()}_${Math.random().toString(36)}`;
      const serverSeed = this.generateServerSeed();
      const finalClientSeed = clientSeed || this.generateClientSeed();
      const nonce = 0;
      
      // Request Chainlink VRF for additional entropy
      const vrfRequestId = await this.vrfService.requestRandomness(roundId);
      
      // Generate round account keypair
      const roundKeypair = web3.Keypair.generate();
      
      // Convert risk to number
      const riskNum = risk === 'low' ? 0 : risk === 'medium' ? 1 : 2;
      
      // Create Plinko round on smart contract
      const instruction = await this.program.methods
        .createPlinkoRound(
          new anchor.BN(betAmount * LAMPORTS_PER_SOL),
          ballCount,
          riskNum,
          rows,
          finalClientSeed,
          serverSeed
        )
        .accounts({
          authority: this.AUTHORITY_KEYPAIR.publicKey,
          player: playerWallet,
          roundAccount: roundKeypair.publicKey,
          vrfAccount: (await this.vrfService.getVRFAccount(vrfRequestId)).account,
          systemProgram: SystemProgram.programId,
        })
        .signers([this.AUTHORITY_KEYPAIR, roundKeypair])
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction, [this.AUTHORITY_KEYPAIR, roundKeypair]);

      console.log(`🎯 Plinko round created: ${signature}`);

      return {
        roundId,
        playerId: playerWallet,
        betAmount,
        ballCount,
        risk,
        rows,
        ballPaths: [],
        totalMultiplier: 0,
        totalPayout: 0,
        stage: 'SETUP',
        serverSeed,
        clientSeed: finalClientSeed,
        nonce,
        vrfRequestId,
        timestamp: Date.now(),
        transactionSignature: signature
      };

    } catch (error) {
      console.error('Plinko round creation failed:', error);
      throw new Error(`Failed to create Plinko round: ${error}`);
    }
  }

  // Drop a ball in the Plinko board
  async dropBall(
    roundId: string,
    ballIndex: number,
    playerWallet: PublicKey,
    risk: 'low' | 'medium' | 'high',
    rows: number,
    serverSeed: string,
    clientSeed: string,
    nonce: number
  ): Promise<PlinkoGameResult> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    try {
      console.log(`🎯 Dropping ball ${ballIndex} in round: ${roundId}`);

      // Generate ball path using provably fair algorithm
      const ballPath = this.generateBallPath(rows, serverSeed, clientSeed, nonce, ballIndex);
      
      // Get multipliers for this risk level and row count
      const multipliers = this.getMultipliers(risk, rows);
      const finalMultiplier = multipliers[ballPath.finalBucket] || 0;
      
      // Calculate payout
      const betAmount = 1.0; // This would be retrieved from round data
      const payout = betAmount * finalMultiplier;
      const isWin = finalMultiplier >= 1.0;

      // Execute ball drop on smart contract
      const roundAccount = new PublicKey(roundId);
      const instruction = await this.program.methods
        .dropBall(ballIndex)
        .accounts({
          player: playerWallet,
          roundAccount: roundAccount,
        })
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction);

      console.log(`🎯 Ball dropped: ${signature}, Multiplier: ${finalMultiplier}x`);

      const result: PlinkoGameResult = {
        gameId: roundId,
        ballId: `ball_${ballIndex}`,
        path: ballPath,
        betAmount,
        payout,
        multiplier: finalMultiplier,
        timestamp: Date.now(),
        transactionSignature: signature,
        vrfRequestId: 'mock_vrf_request',
        isWin
      };

      return result;

    } catch (error) {
      console.error('Ball drop failed:', error);
      throw new Error(`Failed to drop ball: ${error}`);
    }
  }

  // Drop multiple balls (auto mode)
  async dropMultipleBalls(
    roundId: string,
    ballCount: number,
    playerWallet: PublicKey,
    risk: 'low' | 'medium' | 'high',
    rows: number,
    serverSeed: string,
    clientSeed: string,
    nonce: number
  ): Promise<PlinkoGameResult[]> {
    const results: PlinkoGameResult[] = [];
    
    for (let i = 0; i < ballCount; i++) {
      try {
        const result = await this.dropBall(
          roundId,
          i,
          playerWallet,
          risk,
          rows,
          serverSeed,
          clientSeed,
          nonce
        );
        results.push(result);
        
        // Small delay between balls for blockchain processing
        await new Promise(resolve => setTimeout(resolve, 100));
      } catch (error) {
        console.error(`Failed to drop ball ${i}:`, error);
        break;
      }
    }
    
    return results;
  }

  // Complete a Plinko round
  async completeRound(
    roundId: string,
    ballResults: PlinkoGameResult[],
    playerWallet: PublicKey
  ): Promise<{
    totalPayout: number;
    averageMultiplier: number;
    transactionSignature: string;
  }> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    try {
      console.log(`🎯 Completing Plinko round: ${roundId}`);

      const totalPayout = ballResults.reduce((sum, result) => sum + result.payout, 0);
      const averageMultiplier = ballResults.reduce((sum, result) => sum + result.multiplier, 0) / ballResults.length;

      // Execute round completion on smart contract
      const roundAccount = new PublicKey(roundId);
      const instruction = await this.program.methods
        .completeRound(new anchor.BN(totalPayout * LAMPORTS_PER_SOL))
        .accounts({
          authority: this.AUTHORITY_KEYPAIR.publicKey,
          roundAccount: roundAccount,
        })
        .signers([this.AUTHORITY_KEYPAIR])
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction, [this.AUTHORITY_KEYPAIR]);

      console.log(`🎯 Round completed: ${signature}, Total payout: ${totalPayout.toFixed(4)} SOL`);

      // Execute payout if won
      if (totalPayout > 0) {
        await this.executePayout(playerWallet, totalPayout);
      }

      return {
        totalPayout,
        averageMultiplier,
        transactionSignature: signature
      };

    } catch (error) {
      console.error('Round completion failed:', error);
      throw new Error(`Failed to complete round: ${error}`);
    }
  }

  // Verify game fairness
  async verifyGame(
    roundId: string,
    serverSeed: string,
    clientSeed: string,
    nonce: number,
    ballPaths: BallPath[],
    risk: 'low' | 'medium' | 'high',
    rows: number
  ): Promise<ProvablyFairData> {
    try {
      console.log(`🔍 Verifying Plinko round fairness: ${roundId}`);

      const verifiedPaths: BallPath[] = [];
      
      // Regenerate each ball path using the same seeds
      for (let i = 0; i < ballPaths.length; i++) {
        const verifiedPath = this.generateBallPath(rows, serverSeed, clientSeed, nonce, i);
        verifiedPaths.push(verifiedPath);
      }
      
      // Verify all paths match
      let isVerified = true;
      for (let i = 0; i < ballPaths.length && i < verifiedPaths.length; i++) {
        const originalPath = ballPaths[i];
        const verifiedPath = verifiedPaths[i];
        
        if (originalPath.finalBucket !== verifiedPath.finalBucket ||
            JSON.stringify(originalPath.path) !== JSON.stringify(verifiedPath.path)) {
          isVerified = false;
          break;
        }
      }

      // Get additional verification data
      const blockHash = await this.getLatestBlockHash();
      const vrfData = 'mock_vrf_data'; // Would be retrieved from VRF service

      return {
        gameId: roundId,
        serverSeed,
        clientSeed,
        nonce,
        combinedSeed: sha256(`${serverSeed}:${clientSeed}:${nonce}`),
        ballPaths: verifiedPaths,
        isVerified,
        chainlinkVRF: vrfData,
        blockHash,
        timestamp: Date.now()
      };

    } catch (error) {
      console.error('Game verification failed:', error);
      throw new Error(`Failed to verify game: ${error}`);
    }
  }

  // Get game configuration
  async getPlinkoConfig(): Promise<PlinkoConfig> {
    return {
      minBet: 0.01,
      maxBet: 100,
      maxBalls: 100,
      houseEdge: 0.01, // 1%
      maxPayout: 50000,
      riskMultipliers: this.MULTIPLIER_TABLES
    };
  }

  // Detect abnormal patterns
  async detectAbnormalPatterns(playerWallet: PublicKey): Promise<PatternAnalysis> {
    try {
      const recentRounds = await this.getPlayerRoundHistory(playerWallet, 50);
      const violations: string[] = [];
      let riskScore = 0;

      // Check for rapid consecutive rounds (bot behavior)
      const now = Date.now();
      const rapidRounds = recentRounds.filter(round => now - round.timestamp < 300000).length; // 5 minutes

      if (rapidRounds > 15) {
        violations.push('Excessive round frequency detected');
        riskScore += 25;
      }

      // Check for consistent risk level patterns
      const riskLevels = recentRounds.slice(0, 20).map(round => round.risk);
      const uniqueRisks = new Set(riskLevels);
      
      if (uniqueRisks.size === 1 && riskLevels.length > 15) {
        violations.push('Suspicious risk level pattern detected');
        riskScore += 20;
      }

      // Check for abnormal win rate
      if (recentRounds.length > 30) {
        const totalBalls = recentRounds.reduce((sum, round) => sum + round.ballCount, 0);
        const profitableRounds = recentRounds.filter(round => round.totalPayout > round.betAmount * round.ballCount).length;
        const winRate = profitableRounds / recentRounds.length;
        
        if (winRate > 0.7) {
          violations.push('Abnormally high win rate detected');
          riskScore += 30;
        }
      }

      // Check for ball path consistency (too similar patterns)
      const pathSimilarities: number[] = [];
      for (let i = 0; i < Math.min(10, recentRounds.length); i++) {
        const round = recentRounds[i];
        if (round.ballPaths.length > 1) {
          let similaritySum = 0;
          for (let j = 1; j < round.ballPaths.length; j++) {
            const similarity = this.calculatePathSimilarity(round.ballPaths[0].path, round.ballPaths[j].path);
            similaritySum += similarity;
          }
          pathSimilarities.push(similaritySum / (round.ballPaths.length - 1));
        }
      }

      const avgSimilarity = pathSimilarities.length > 0 ? 
        pathSimilarities.reduce((a, b) => a + b, 0) / pathSimilarities.length : 0;

      if (avgSimilarity > 0.8) { // 80% similarity threshold
        violations.push('Suspicious ball path patterns detected');
        riskScore += 35;
      }

      // Calculate statistics
      const totalRounds = recentRounds.length;
      const gameFrequency = totalRounds > 0 ? (now - recentRounds[recentRounds.length - 1].timestamp) / totalRounds : 0;
      const profitableRounds = recentRounds.filter(round => round.totalPayout > round.betAmount * round.ballCount).length;
      const winRate = totalRounds > 0 ? profitableRounds / totalRounds : 0;
      const averageMultiplier = totalRounds > 0 ? 
        recentRounds.reduce((sum, round) => sum + round.totalMultiplier, 0) / totalRounds : 0;

      return {
        suspicious: riskScore >= 50,
        reasons: violations,
        riskScore,
        gameFrequency,
        winRate,
        averageMultiplier,
        ballPathConsistency: avgSimilarity
      };

    } catch (error) {
      console.error('Pattern analysis failed:', error);
      return {
        suspicious: false,
        reasons: [],
        riskScore: 0,
        gameFrequency: 0,
        winRate: 0,
        averageMultiplier: 0,
        ballPathConsistency: 0
      };
    }
  }

  // PRIVATE METHODS

  private generateServerSeed(): string {
    const randomBytes = new Uint8Array(32);
    crypto.getRandomValues(randomBytes);
    return Array.from(randomBytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  private generateClientSeed(): string {
    const randomBytes = new Uint8Array(16);
    crypto.getRandomValues(randomBytes);
    return Array.from(randomBytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  private calculatePathSimilarity(path1: number[], path2: number[]): number {
    if (path1.length !== path2.length) return 0;
    
    let matches = 0;
    for (let i = 0; i < path1.length; i++) {
      if (path1[i] === path2[i]) matches++;
    }
    
    return matches / path1.length;
  }

  private async executePayout(playerWallet: PublicKey, amount: number): Promise<string> {
    if (!this.provider) {
      throw new Error('Provider not initialized');
    }

    // Create payout transaction
    const transaction = new Transaction();
    transaction.add(
      SystemProgram.transfer({
        fromPubkey: this.AUTHORITY_KEYPAIR.publicKey,
        toPubkey: playerWallet,
        lamports: amount * LAMPORTS_PER_SOL,
      })
    );

    return await this.provider.sendAndConfirm(transaction, [this.AUTHORITY_KEYPAIR]);
  }

  private async getLatestBlockHash(): Promise<string> {
    try {
      const latestBlockhash = await this.connection.getLatestBlockhash();
      return latestBlockhash.blockhash;
    } catch (error) {
      console.error('Failed to get latest block hash:', error);
      return '';
    }
  }

  async getPlayerRoundHistory(playerWallet: PublicKey, limit: number = 100): Promise<PlinkoRound[]> {
    // In production, this would query the smart contract for player's round history
    return [];
  }

  async getPlayerStats(playerWallet: PublicKey): Promise<any> {
    // In production, query smart contract for player statistics
    return {
      totalRounds: 0,
      totalBalls: 0,
      totalWagered: 0,
      totalWon: 0,
      winRate: 0,
      averageMultiplier: 0,
      biggestWin: 0,
      favoriteRisk: 'medium'
    };
  }

  shutdown(): void {
    console.log('🎯 Plinko Smart Contract shutdown');
  }
}

export default PlinkoSmartContract;