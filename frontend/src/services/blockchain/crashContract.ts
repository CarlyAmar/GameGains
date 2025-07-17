import { Connection, PublicKey, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import * as anchor from '@project-serum/anchor';
import { Program, AnchorProvider, web3 } from '@project-serum/anchor';
import { sha256 } from 'js-sha256';
import { ChainlinkVRFService } from '../secure/ChainlinkVRFService';

// Types for Crash Game Smart Contract
export interface CrashRoundAccount {
  roundId: string;
  authority: PublicKey;
  commitHash: string;
  vrfRequestId: string;
  vrfFulfilled: boolean;
  chainlinkVRF: string;
  roundSalt: string;
  blockHash: string;
  crashPoint: number;
  startTime: BN;
  endTime: BN;
  phase: 'waiting' | 'betting' | 'flying' | 'crashed';
  totalBets: number;
  totalVolume: BN;
  maxPayout: BN;
}

export interface CrashBetAccount {
  betId: string;
  player: PublicKey;
  roundId: string;
  betAmount: BN;
  autoCashOut: number | null; // Multiplier * 100 (250 = 2.5x)
  cashedOut: boolean;
  cashOutMultiplier: number;
  cashOutTime: BN;
  payout: BN;
  transactionSignature: string;
}

export interface VRFRequestData {
  requestId: string;
  account: PublicKey;
  seed: string;
  fulfilled: boolean;
  randomness: string;
  blockHash: string;
}

export interface CrashRoundResult {
  roundId: string;
  commitHash: string;
  vrfRequestId: string;
  transactionSignature: string;
  expectedStartTime: number;
}

export interface BetResult {
  betId: string;
  roundId: string;
  betAmount: number;
  autoCashOut: number | null;
  transactionSignature: string;
  timestamp: number;
}

export interface CashOutResult {
  success: boolean;
  payout: number;
  multiplier: number;
  timestamp: number;
  transactionSignature: string;
}

export interface ProvablyFairData {
  roundId: string;
  crashPoint: number;
  chainlinkVRF: string;
  roundSalt: string;
  blockHash: string;
  commitHash: string;
  isVerified: boolean;
}

export class CrashSmartContract {
  private connection: Connection;
  private program: Program | null = null;
  private provider: AnchorProvider | null = null;
  private network: WalletAdapterNetwork;
  private authorityKeypair: Keypair;
  
  // Smart contract addresses
  private readonly CRASH_PROGRAM_ID = new PublicKey('CrashProgram1111111111111111111111111111111');
  private readonly VRF_PROGRAM_ID = new PublicKey('VRFProgram11111111111111111111111111111111');
  private readonly CHAINLINK_VRF_ID = new PublicKey('ChainlinkVRF1111111111111111111111111111111');
  private readonly AUTHORITY_KEYPAIR = Keypair.generate(); // In production, this would be a secure authority

  constructor(connection: Connection, network: WalletAdapterNetwork = WalletAdapterNetwork.Devnet) {
    this.connection = connection;
    this.network = network;
    this.authorityKeypair = this.AUTHORITY_KEYPAIR;
  }

  async initialize(provider: AnchorProvider): Promise<void> {
    this.provider = provider;
    
    // Load the crash game IDL
    const idl: Idl = await this.loadCrashGameIDL();
    this.program = new Program(idl, this.CRASH_PROGRAM_ID, provider);
  }

  private async loadCrashGameIDL(): Promise<Idl> {
    // Mock IDL structure for crash game
    return {
      version: "0.1.0",
      name: "crash_game",
      instructions: [
        {
          name: "createCrashRound",
          accounts: [
            { name: "authority", isMut: true, isSigner: true },
            { name: "roundAccount", isMut: true, isSigner: true },
            { name: "vrfAccount", isMut: false, isSigner: false },
            { name: "systemProgram", isMut: false, isSigner: false }
          ],
          args: [
            { name: "commitHash", type: "string" },
            { name: "vrfRequestId", type: "string" },
            { name: "roundSalt", type: "string" }
          ]
        },
        {
          name: "placeBet",
          accounts: [
            { name: "player", isMut: true, isSigner: true },
            { name: "roundAccount", isMut: true, isSigner: false },
            { name: "betAccount", isMut: true, isSigner: true },
            { name: "systemProgram", isMut: false, isSigner: false }
          ],
          args: [
            { name: "betAmount", type: "u64" },
            { name: "autoCashOut", type: { option: "u32" } }
          ]
        },
        {
          name: "cashOut",
          accounts: [
            { name: "player", isMut: true, isSigner: true },
            { name: "roundAccount", isMut: true, isSigner: false },
            { name: "betAccount", isMut: true, isSigner: false }
          ],
          args: [
            { name: "currentMultiplier", type: "u32" }
          ]
        },
        {
          name: "endRound",
          accounts: [
            { name: "authority", isMut: true, isSigner: true },
            { name: "roundAccount", isMut: true, isSigner: false }
          ],
          args: [
            { name: "crashPoint", type: "u32" },
            { name: "chainlinkVRF", type: "string" }
          ]
        }
      ],
      accounts: [
        {
          name: "CrashRound",
          type: {
            kind: "struct",
            fields: [
              { name: "roundId", type: "string" },
              { name: "authority", type: "publicKey" },
              { name: "commitHash", type: "string" },
              { name: "vrfRequestId", type: "string" },
              { name: "crashPoint", type: "u32" },
              { name: "phase", type: "u8" }
            ]
          }
        },
        {
          name: "CrashBet",
          type: {
            kind: "struct",
            fields: [
              { name: "player", type: "publicKey" },
              { name: "betAmount", type: "u64" },
              { name: "autoCashOut", type: { option: "u32" } },
              { name: "cashedOut", type: "bool" }
            ]
          }
        }
      ]
    };
  }

  // Generate provably fair crash point using Chainlink VRF
  generateProvablyFairCrashPoint(
    chainlinkVRF: string,
    roundSalt: string,
    blockHash: string
  ): number {
    // Combine multiple entropy sources for maximum security
    const combinedSeed = crypto.createHash('sha256')
      .update(`${chainlinkVRF}:${roundSalt}:${blockHash}`)
      .digest('hex');
    
    // Convert to crash point with house edge
    const hex = combinedSeed.substr(0, 8);
    const randomValue = parseInt(hex, 16) / 0xFFFFFFFF;
    const houseEdge = 0.01; // 1% house edge
    
    // Exponential distribution for crash points (more realistic crash behavior)
    const crashPoint = Math.max(1, (-Math.log(1 - randomValue) / Math.log(1 - houseEdge)));
    
    // Cap at 10000x to prevent extreme outliers
    return Math.min(crashPoint, 10000);
  }

  // Public verification function for transparency
  verifyCrashRound(
    roundId: string,
    crashPoint: number,
    chainlinkVRF: string,
    roundSalt: string,
    blockHash: string
  ): boolean {
    const calculatedCrashPoint = this.generateProvablyFairCrashPoint(
      chainlinkVRF,
      roundSalt,
      blockHash
    );
    
    // Allow for floating point precision differences
    return Math.abs(calculatedCrashPoint - crashPoint) < 0.001;
  }

  async requestChainlinkVRF(roundSalt: string): Promise<VRFRequestData> {
    if (!this.provider) {
      throw new Error('Provider not initialized');
    }

    const vrfKeypair = Keypair.generate();
    const requestId = `crash_vrf_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const seed = crypto.randomBytes(32).toString('hex');

    try {
      // In production, this would interact with actual Chainlink VRF
      const vrfTransaction = new Transaction().add(
        SystemProgram.createAccount({
          fromPubkey: this.provider.wallet.publicKey,
          newAccountPubkey: vrfKeypair.publicKey,
          space: 2048, // Space for VRF data
          lamports: await this.connection.getMinimumBalanceForRentExemption(2048),
          programId: this.VRF_PROGRAM_ID,
        })
      );

      const signature = await this.provider.sendAndConfirm(vrfTransaction, [vrfKeypair]);
      console.log(`🎲 Crash VRF request created: ${signature}`);

      // Get latest block hash for additional entropy
      const latestBlockhash = await this.connection.getLatestBlockhash();

      return {
        requestId,
        account: vrfKeypair.publicKey,
        seed,
        fulfilled: false,
        randomness: '', // Will be populated by Chainlink oracle
        blockHash: latestBlockhash.blockhash,
      };
    } catch (error) {
      console.error('VRF request failed:', error);
      throw new Error(`Failed to create crash VRF request: ${error}`);
    }
  }

  async createCrashRound(): Promise<CrashRoundResult> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    try {
      const roundSalt = crypto.randomBytes(16).toString('hex');
      
      // Request Chainlink VRF for crash point generation
      const vrfRequest = await this.requestChainlinkVRF(roundSalt);
      
      // Create commit hash for transparency (commit-reveal scheme)
      const commitHash = crypto.createHash('sha256')
        .update(`${vrfRequest.seed}:${roundSalt}:${Date.now()}`)
        .digest('hex');
      
      // Generate round account keypair
      const roundKeypair = Keypair.generate();
      const roundId = roundKeypair.publicKey.toString();
      
      // Create crash round on smart contract
      const instruction = await this.program.methods
        .createCrashRound(
          commitHash,
          vrfRequest.requestId,
          roundSalt
        )
        .accounts({
          authority: this.authorityKeypair.publicKey,
          roundAccount: roundKeypair.publicKey,
          vrfAccount: vrfRequest.account,
          systemProgram: SystemProgram.programId,
        })
        .signers([this.authorityKeypair, roundKeypair])
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction, [this.authorityKeypair, roundKeypair]);

      console.log(`🚀 Crash round created: ${signature}`);

      return {
        roundId,
        commitHash,
        vrfRequestId: vrfRequest.requestId,
        transactionSignature: signature,
        expectedStartTime: Date.now() + 10000, // 10 seconds betting phase
      };
    } catch (error) {
      console.error('Crash round creation failed:', error);
      throw new Error(`Failed to create crash round: ${error}`);
    }
  }

  async placeBet(
    roundId: string,
    playerWallet: PublicKey,
    betAmount: number,
    autoCashOut?: number
  ): Promise<BetResult> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    if (betAmount < 0.01) {
      throw new Error('Minimum bet is 0.01 SOL');
    }

    if (betAmount > 100) {
      throw new Error('Maximum bet is 100 SOL');
    }

    if (autoCashOut && (autoCashOut < 1.01 || autoCashOut > 1000)) {
      throw new Error('Auto cash out must be between 1.01x and 1000x');
    }

    try {
      const roundAccount = new PublicKey(roundId);
      const betKeypair = Keypair.generate();
      const betId = betKeypair.publicKey.toString();
      
      // Verify round is in betting phase
      const roundData = await this.getCrashRound(roundId);
      if (roundData.phase !== 'betting') {
        throw new Error('Round is not accepting bets');
      }

      // Check liquidity constraints
      const maxPayout = betAmount * (autoCashOut || 1000);
      if (maxPayout > roundData.maxPayout.toNumber()) {
        throw new Error('Bet exceeds maximum payout limit');
      }

      // Place bet on smart contract
      const instruction = await this.program.methods
        .placeBet(
          new BN(betAmount * LAMPORTS_PER_SOL),
          autoCashOut ? new BN(autoCashOut * 100) : null // Store as integer (2.5x = 250)
        )
        .accounts({
          player: playerWallet,
          roundAccount: roundAccount,
          betAccount: betKeypair.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .signers([betKeypair])
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction, [betKeypair]);

      console.log(`💰 Bet placed: ${signature}`);

      return {
        betId,
        roundId,
        betAmount,
        autoCashOut: autoCashOut || null,
        transactionSignature: signature,
        timestamp: Date.now(),
      };
    } catch (error) {
      console.error('Bet placement failed:', error);
      throw new Error(`Failed to place bet: ${error}`);
    }
  }

  async cashOut(
    roundId: string,
    betId: string,
    playerWallet: PublicKey,
    currentMultiplier: number
  ): Promise<CashOutResult> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    if (currentMultiplier < 1.0) {
      throw new Error('Invalid multiplier for cash out');
    }

    try {
      const roundAccount = new PublicKey(roundId);
      const betAccount = new PublicKey(betId);
      
      // Verify round is in flying phase
      const roundData = await this.getCrashRound(roundId);
      if (roundData.phase !== 'flying') {
        throw new Error('Round is not active for cash out');
      }

      // Verify bet hasn't already been cashed out
      const betData = await this.getCrashBet(betId);
      if (betData.cashedOut) {
        throw new Error('Bet already cashed out');
      }

      // Execute cash out on smart contract with timing validation
      const instruction = await this.program.methods
        .cashOut(
          new BN(currentMultiplier * 100) // Multiplier as integer for precision
        )
        .accounts({
          player: playerWallet,
          roundAccount: roundAccount,
          betAccount: betAccount,
        })
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction);

      // Calculate payout
      const payout = betData.betAmount.toNumber() * currentMultiplier / LAMPORTS_PER_SOL;

      console.log(`💸 Cash out successful: ${signature}`);

      return {
        success: true,
        payout,
        multiplier: currentMultiplier,
        timestamp: Date.now(),
        transactionSignature: signature,
      };
    } catch (error) {
      console.error('Cash out failed:', error);
      return {
        success: false,
        payout: 0,
        multiplier: currentMultiplier,
        timestamp: Date.now(),
        transactionSignature: '',
      };
    }
  }

  async endRound(
    roundId: string,
    crashPoint: number,
    chainlinkVRF: string
  ): Promise<string> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    try {
      const roundAccount = new PublicKey(roundId);
      
      // End round on smart contract
      const instruction = await this.program.methods
        .endRound(
          new BN(crashPoint * 100), // Store as integer for precision
          chainlinkVRF
        )
        .accounts({
          authority: this.authorityKeypair.publicKey,
          roundAccount: roundAccount,
        })
        .signers([this.authorityKeypair])
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction, [this.authorityKeypair]);

      console.log(`💥 Round ended: ${signature}`);
      return signature;
    } catch (error) {
      console.error('Round end failed:', error);
      throw new Error(`Failed to end round: ${error}`);
    }
  }

  async getCrashRound(roundId: string): Promise<CrashRoundAccount> {
    if (!this.program) {
      throw new Error('Smart contract not initialized');
    }

    try {
      const roundAccount = new PublicKey(roundId);
      const accountData = await this.program.account.crashRound.fetch(roundAccount);
      
      return accountData as CrashRoundAccount;
    } catch (error) {
      console.error('Failed to fetch crash round:', error);
      throw new Error(`Failed to get round data: ${error}`);
    }
  }

  async getCrashBet(betId: string): Promise<CrashBetAccount> {
    if (!this.program) {
      throw new Error('Smart contract not initialized');
    }

    try {
      const betAccount = new PublicKey(betId);
      const accountData = await this.program.account.crashBet.fetch(betAccount);
      
      return accountData as CrashBetAccount;
    } catch (error) {
      console.error('Failed to fetch crash bet:', error);
      throw new Error(`Failed to get bet data: ${error}`);
    }
  }

  async getPlayerBets(playerWallet: PublicKey, roundId?: string): Promise<CrashBetAccount[]> {
    if (!this.program) {
      throw new Error('Smart contract not initialized');
    }

    try {
      const filters = [
        {
          memcmp: {
            offset: 8, // Discriminator size
            bytes: playerWallet.toBase58(),
          },
        },
      ];

      if (roundId) {
        filters.push({
          memcmp: {
            offset: 40, // Player pubkey size + discriminator
            bytes: roundId,
          },
        });
      }

      const bets = await this.program.account.crashBet.all(filters);
      
      return bets
        .map(bet => bet.account as CrashBetAccount)
        .sort((a, b) => b.cashOutTime.toNumber() - a.cashOutTime.toNumber());
    } catch (error) {
      console.error('Failed to fetch player bets:', error);
      throw new Error(`Failed to get player bets: ${error}`);
    }
  }

  async waitForVRFFulfillment(vrfRequestId: string, timeout: number = 45000): Promise<VRFRequestData> {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      try {
        const vrfData = await this.getVRFRequest(vrfRequestId);
        if (vrfData.fulfilled) {
          return vrfData;
        }
        
        // Wait 2 seconds before checking again
        await new Promise(resolve => setTimeout(resolve, 2000));
      } catch (error) {
        console.error('Error checking VRF fulfillment:', error);
      }
    }
    
    throw new Error('Crash VRF fulfillment timeout');
  }

  private async getVRFRequest(vrfRequestId: string): Promise<VRFRequestData> {
    // In production, this would query the actual VRF contract
    // For demo, simulate VRF fulfillment
    console.log(`Checking VRF fulfillment for crash: ${vrfRequestId}`);
    
    // Simulate VRF fulfillment with realistic delay
    const delay = Math.random() * 5000 + 2000; // 2-7 seconds
    await new Promise(resolve => setTimeout(resolve, delay));
    
    return {
      requestId: vrfRequestId,
      account: Keypair.generate().publicKey,
      seed: crypto.randomBytes(32).toString('hex'),
      fulfilled: true,
      randomness: crypto.randomBytes(32).toString('hex'),
      blockHash: crypto.randomBytes(32).toString('hex'),
    };
  }

  // Anti-manipulation security checks
  async validateBettingActivity(playerWallet: PublicKey): Promise<{
    isValid: boolean;
    violations: string[];
    riskScore: number;
  }> {
    try {
      const recentBets = await this.getPlayerBets(playerWallet);
      const violations: string[] = [];
      let riskScore = 0;

      // Check betting frequency (max 10 bets per minute)
      const now = Date.now();
      const recentBetsCount = recentBets.filter(
        bet => now - bet.cashOutTime.toNumber() * 1000 < 60000
      ).length;

      if (recentBetsCount > 10) {
        violations.push('Excessive betting frequency');
        riskScore += 30;
      }

      // Check for consistent bet amounts (potential bot behavior)
      const betAmounts = recentBets.slice(0, 20).map(bet => bet.betAmount.toNumber());
      const uniqueAmounts = new Set(betAmounts);
      
      if (uniqueAmounts.size === 1 && betAmounts.length > 10) {
        violations.push('Suspicious betting pattern');
        riskScore += 25;
      }

      // Check for unusually high win rate (>95% over 50+ bets)
      if (recentBets.length > 50) {
        const wins = recentBets.filter(bet => bet.cashedOut && bet.payout.toNumber() > 0).length;
        const winRate = wins / recentBets.length;
        
        if (winRate > 0.95) {
          violations.push('Abnormally high win rate');
          riskScore += 40;
        }
      }

      // Check for auto cash out abuse (consistent low multipliers)
      const autoCashOuts = recentBets
        .filter(bet => bet.autoCashOut !== null)
        .map(bet => bet.autoCashOut!);
      
      if (autoCashOuts.length > 20) {
        const avgAutoCashOut = autoCashOuts.reduce((a, b) => a + b, 0) / autoCashOuts.length;
        if (avgAutoCashOut < 110) { // Less than 1.1x average
          violations.push('Potential auto cash out abuse');
          riskScore += 20;
        }
      }

      return {
        isValid: riskScore < 50,
        violations,
        riskScore,
      };
    } catch (error) {
      console.error('Betting validation failed:', error);
      return {
        isValid: true,
        violations: [],
        riskScore: 0,
      };
    }
  }

  // Get provably fair data for round verification
  async getProvablyFairData(roundId: string): Promise<ProvablyFairData> {
    try {
      const roundData = await this.getCrashRound(roundId);
      
      // In production, these would be retrieved from the blockchain
      const vrfData = await this.getVRFRequest(roundData.vrfRequestId);
      
      const isVerified = this.verifyCrashRound(
        roundId,
        roundData.crashPoint,
        vrfData.randomness,
        roundData.roundSalt,
        vrfData.blockHash
      );

      return {
        roundId,
        crashPoint: roundData.crashPoint,
        chainlinkVRF: vrfData.randomness,
        roundSalt: roundData.roundSalt,
        blockHash: vrfData.blockHash,
        commitHash: roundData.commitHash,
        isVerified,
      };
    } catch (error) {
      console.error('Failed to get provably fair data:', error);
      throw new Error(`Failed to retrieve provably fair data: ${error}`);
    }
  }
}

export default CrashSmartContract;