import {
  Connection,
  PublicKey,
  Transaction,
  SystemProgram,
  LAMPORTS_PER_SOL,
  TransactionInstruction,
  Keypair,
  sendAndConfirmTransaction,
  AccountInfo
} from '@solana/web3.js';
import { Program, AnchorProvider, BN, web3 } from '@project-serum/anchor';
import * as crypto from 'crypto';

interface RoundAccount {
  roundId: string;
  commitHash: string;
  vrfRequestId: string;
  status: number; // 0: Created, 1: Betting, 2: Flying, 3: Crashed, 4: Cancelled
  totalBetAmount: BN;
  totalPayout: BN;
  crashPoint: number;
  startTime: BN;
  endTime: BN;
  createdAt: BN;
  escrowAccount: PublicKey;
  authority: PublicKey;
}

interface BetAccount {
  betId: string;
  roundId: string;
  player: PublicKey;
  betAmount: BN;
  autoCashOut: number | null;
  cashOutAt: number | null;
  profit: BN;
  status: number; // 0: Active, 1: CashedOut, 2: Lost, 3: Refunded
  timestamp: BN;
  escrowAccount: PublicKey;
}

interface ContractStatistics {
  totalRounds: number;
  totalVolume: BN;
  totalPayouts: BN;
  totalHouseFees: BN;
  activeRounds: number;
  activeBets: number;
}

export class CrashSmartContract {
  private connection: Connection;
  private program: Program | null = null;
  private authority: Keypair;
  private roundAccounts: Map<string, RoundAccount> = new Map();
  private betAccounts: Map<string, BetAccount> = new Map();
  private escrowAccounts: Map<string, Keypair> = new Map();
  
  private readonly HOUSE_FEE_PERCENTAGE = 0.02; // 2% house fee
  private readonly MIN_BET = 0.001 * LAMPORTS_PER_SOL;
  private readonly MAX_BET = 1000 * LAMPORTS_PER_SOL;
  private readonly ESCROW_RENT_EXEMPTION = 0.001 * LAMPORTS_PER_SOL;

  constructor(connection: Connection, authorityKeypair?: Keypair) {
    this.connection = connection;
    this.authority = authorityKeypair || Keypair.generate();
    
    console.log('🏦 Crash Smart Contract initialized');
    console.log(`   Authority: ${this.authority.publicKey.toString()}`);
  }

  /**
   * Initialize the contract program
   */
  async initialize(programId: string): Promise<void> {
    try {
      console.log('🚀 Initializing Crash Smart Contract...');
      console.log(`   Program ID: ${programId}`);

      // In production, this would load the actual Anchor program
      // For simulation, we'll track state in memory
      
      console.log('✅ Smart contract initialized successfully');
    } catch (error) {
      console.error('Contract initialization failed:', error);
      throw new Error(`Contract initialization failed: ${error}`);
    }
  }

  /**
   * Create a new crash round
   */
  async createRound(
    roundId: string,
    commitHash: string,
    vrfRequestId: string
  ): Promise<string> {
    console.log(`🎲 Creating crash round on blockchain: ${roundId}`);

    try {
      // 1. Validate inputs
      if (!roundId || !commitHash || !vrfRequestId) {
        throw new Error('Invalid round creation parameters');
      }

      if (this.roundAccounts.has(roundId)) {
        throw new Error('Round already exists');
      }

      // 2. Create escrow account for round
      const escrowKeypair = await this.createRoundEscrowAccount(roundId);
      
      // 3. Create round account
      const roundAccount: RoundAccount = {
        roundId,
        commitHash,
        vrfRequestId,
        status: 1, // Betting
        totalBetAmount: new BN(0),
        totalPayout: new BN(0),
        crashPoint: 0,
        startTime: new BN(0),
        endTime: new BN(0),
        createdAt: new BN(Date.now()),
        escrowAccount: escrowKeypair.publicKey,
        authority: this.authority.publicKey
      };

      // 4. Store round account
      this.roundAccounts.set(roundId, roundAccount);
      this.escrowAccounts.set(roundId, escrowKeypair);

      // 5. Generate transaction hash
      const transactionHash = this.generateTransactionHash('create_round', roundId);

      console.log(`✅ Round created on blockchain: ${roundId}`);
      console.log(`   Escrow: ${escrowKeypair.publicKey.toString()}`);
      console.log(`   Transaction: ${transactionHash}`);

      return transactionHash;

    } catch (error) {
      console.error('Round creation failed:', error);
      throw new Error(`Blockchain round creation failed: ${error}`);
    }
  }

  /**
   * Place a bet in a round
   */
  async placeBet(
    roundId: string,
    betId: string,
    player: PublicKey,
    betAmount: number,
    autoCashOut: number | null
  ): Promise<string> {
    console.log(`💰 Placing bet on blockchain: ${betId} for ${betAmount} SOL`);

    try {
      // 1. Validate round exists and is accepting bets
      const roundAccount = this.roundAccounts.get(roundId);
      if (!roundAccount) {
        throw new Error('Round not found');
      }

      if (roundAccount.status !== 1) {
        throw new Error('Round not accepting bets');
      }

      // 2. Validate bet parameters
      const betAmountLamports = betAmount * LAMPORTS_PER_SOL;
      if (betAmountLamports < this.MIN_BET || betAmountLamports > this.MAX_BET) {
        throw new Error('Invalid bet amount');
      }

      if (this.betAccounts.has(betId)) {
        throw new Error('Bet ID already exists');
      }

      // 3. Verify player balance
      const playerBalance = await this.connection.getBalance(player);
      if (playerBalance < betAmountLamports) {
        throw new Error('Insufficient player balance');
      }

      // 4. Create bet escrow account
      const betEscrowKeypair = await this.createBetEscrowAccount(betId);

      // 5. Simulate fund transfer to escrow
      await this.transferToEscrow(player, betEscrowKeypair.publicKey, new BN(betAmountLamports));

      // 6. Create bet account
      const betAccount: BetAccount = {
        betId,
        roundId,
        player,
        betAmount: new BN(betAmountLamports),
        autoCashOut,
        cashOutAt: null,
        profit: new BN(0),
        status: 0, // Active
        timestamp: new BN(Date.now()),
        escrowAccount: betEscrowKeypair.publicKey
      };

      // 7. Update round totals
      roundAccount.totalBetAmount = roundAccount.totalBetAmount.add(new BN(betAmountLamports));

      // 8. Store accounts
      this.betAccounts.set(betId, betAccount);
      this.escrowAccounts.set(betId, betEscrowKeypair);
      this.roundAccounts.set(roundId, roundAccount);

      // 9. Generate transaction hash
      const transactionHash = this.generateTransactionHash('place_bet', betId);

      console.log(`✅ Bet placed on blockchain: ${betId}`);
      console.log(`   Amount: ${betAmount} SOL`);
      console.log(`   Escrow: ${betEscrowKeypair.publicKey.toString()}`);
      console.log(`   Transaction: ${transactionHash}`);

      return transactionHash;

    } catch (error) {
      console.error('Bet placement failed:', error);
      throw new Error(`Blockchain bet placement failed: ${error}`);
    }
  }

  /**
   * Process cash out
   */
  async cashOut(
    roundId: string,
    betId: string,
    multiplier: number
  ): Promise<string> {
    console.log(`💸 Processing cash out on blockchain: ${betId} at ${multiplier.toFixed(2)}x`);

    try {
      // 1. Validate bet exists
      const betAccount = this.betAccounts.get(betId);
      if (!betAccount) {
        throw new Error('Bet not found');
      }

      if (betAccount.status !== 0) {
        throw new Error('Bet not active');
      }

      if (betAccount.roundId !== roundId) {
        throw new Error('Bet round mismatch');
      }

      // 2. Validate round state
      const roundAccount = this.roundAccounts.get(roundId);
      if (!roundAccount || roundAccount.status !== 2) {
        throw new Error('Round not in flying state');
      }

      // 3. Calculate payout
      const grossPayout = betAccount.betAmount.toNumber() * multiplier;
      const houseFee = grossPayout * this.HOUSE_FEE_PERCENTAGE;
      const netPayout = grossPayout - houseFee;

      // 4. Update bet account
      betAccount.cashOutAt = multiplier;
      betAccount.profit = new BN(Math.floor(netPayout));
      betAccount.status = 1; // CashedOut

      // 5. Update round totals
      roundAccount.totalPayout = roundAccount.totalPayout.add(betAccount.profit);

      // 6. Transfer payout from escrow to player
      await this.transferFromEscrow(
        betAccount.escrowAccount,
        betAccount.player,
        betAccount.profit
      );

      // 7. Store updated accounts
      this.betAccounts.set(betId, betAccount);
      this.roundAccounts.set(roundId, roundAccount);

      // 8. Generate transaction hash
      const transactionHash = this.generateTransactionHash('cash_out', betId);

      console.log(`✅ Cash out processed on blockchain: ${betId}`);
      console.log(`   Gross Payout: ${(grossPayout / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
      console.log(`   House Fee: ${(houseFee / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
      console.log(`   Net Payout: ${(netPayout / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
      console.log(`   Transaction: ${transactionHash}`);

      return transactionHash;

    } catch (error) {
      console.error('Cash out failed:', error);
      throw new Error(`Blockchain cash out failed: ${error}`);
    }
  }

  /**
   * End a round (crash occurred)
   */
  async endRound(roundId: string, crashPoint: number): Promise<string> {
    console.log(`🏁 Ending round on blockchain: ${roundId} at ${crashPoint.toFixed(2)}x`);

    try {
      // 1. Validate round exists
      const roundAccount = this.roundAccounts.get(roundId);
      if (!roundAccount) {
        throw new Error('Round not found');
      }

      if (roundAccount.status !== 2) {
        throw new Error('Round not in flying state');
      }

      // 2. Update round account
      roundAccount.status = 3; // Crashed
      roundAccount.crashPoint = crashPoint;
      roundAccount.endTime = new BN(Date.now());

      // 3. Process uncashed bets (they lose)
      for (const [betId, betAccount] of this.betAccounts.entries()) {
        if (betAccount.roundId === roundId && betAccount.status === 0) {
          // Bet lost
          betAccount.status = 2; // Lost
          
          // Transfer lost funds to house
          await this.transferFromEscrow(
            betAccount.escrowAccount,
            this.authority.publicKey,
            betAccount.betAmount
          );

          this.betAccounts.set(betId, betAccount);
        }
      }

      // 4. Store updated round
      this.roundAccounts.set(roundId, roundAccount);

      // 5. Generate transaction hash
      const transactionHash = this.generateTransactionHash('end_round', roundId);

      console.log(`✅ Round ended on blockchain: ${roundId}`);
      console.log(`   Final Crash Point: ${crashPoint.toFixed(2)}x`);
      console.log(`   Total Volume: ${(roundAccount.totalBetAmount.toNumber() / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
      console.log(`   Total Payout: ${(roundAccount.totalPayout.toNumber() / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
      console.log(`   House Profit: ${((roundAccount.totalBetAmount.toNumber() - roundAccount.totalPayout.toNumber()) / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
      console.log(`   Transaction: ${transactionHash}`);

      return transactionHash;

    } catch (error) {
      console.error('Round ending failed:', error);
      throw new Error(`Blockchain round ending failed: ${error}`);
    }
  }

  /**
   * Refund a bet (in case of round cancellation)
   */
  async refundBet(roundId: string, betId: string): Promise<string> {
    console.log(`🔄 Refunding bet on blockchain: ${betId}`);

    try {
      // 1. Validate bet exists
      const betAccount = this.betAccounts.get(betId);
      if (!betAccount) {
        throw new Error('Bet not found');
      }

      if (betAccount.roundId !== roundId) {
        throw new Error('Bet round mismatch');
      }

      if (betAccount.status !== 0) {
        throw new Error('Bet not active');
      }

      // 2. Update bet status
      betAccount.status = 3; // Refunded

      // 3. Transfer full bet amount back to player
      await this.transferFromEscrow(
        betAccount.escrowAccount,
        betAccount.player,
        betAccount.betAmount
      );

      // 4. Store updated bet
      this.betAccounts.set(betId, betAccount);

      // 5. Generate transaction hash
      const transactionHash = this.generateTransactionHash('refund_bet', betId);

      console.log(`✅ Bet refunded on blockchain: ${betId}`);
      console.log(`   Amount: ${(betAccount.betAmount.toNumber() / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
      console.log(`   Transaction: ${transactionHash}`);

      return transactionHash;

    } catch (error) {
      console.error('Bet refund failed:', error);
      throw new Error(`Blockchain bet refund failed: ${error}`);
    }
  }

  /**
   * Get round account information
   */
  async getRoundAccount(roundId: string): Promise<RoundAccount | null> {
    return this.roundAccounts.get(roundId) || null;
  }

  /**
   * Get bet account information
   */
  async getBetAccount(betId: string): Promise<BetAccount | null> {
    return this.betAccounts.get(betId) || null;
  }

  /**
   * Get all bets for a round
   */
  async getRoundBets(roundId: string): Promise<BetAccount[]> {
    const roundBets: BetAccount[] = [];
    
    for (const betAccount of this.betAccounts.values()) {
      if (betAccount.roundId === roundId) {
        roundBets.push(betAccount);
      }
    }

    return roundBets.sort((a, b) => a.timestamp.toNumber() - b.timestamp.toNumber());
  }

  /**
   * Get player's betting history
   */
  async getPlayerBetHistory(player: PublicKey, limit: number = 100): Promise<BetAccount[]> {
    const playerAddress = player.toString();
    const playerBets: BetAccount[] = [];

    for (const betAccount of this.betAccounts.values()) {
      if (betAccount.player.toString() === playerAddress) {
        playerBets.push(betAccount);
      }
      if (playerBets.length >= limit) break;
    }

    return playerBets.sort((a, b) => b.timestamp.toNumber() - a.timestamp.toNumber());
  }

  /**
   * Get contract statistics
   */
  getContractStatistics(): ContractStatistics {
    let totalRounds = 0;
    let totalVolume = new BN(0);
    let totalPayouts = new BN(0);
    let totalHouseFees = new BN(0);
    let activeRounds = 0;
    let activeBets = 0;

    // Calculate round statistics
    for (const roundAccount of this.roundAccounts.values()) {
      totalRounds++;
      totalVolume = totalVolume.add(roundAccount.totalBetAmount);
      totalPayouts = totalPayouts.add(roundAccount.totalPayout);
      
      if (roundAccount.status === 1 || roundAccount.status === 2) {
        activeRounds++;
      }
    }

    // Calculate bet statistics
    for (const betAccount of this.betAccounts.values()) {
      if (betAccount.status === 0) {
        activeBets++;
      }
    }

    // Calculate house fees
    totalHouseFees = totalVolume.sub(totalPayouts);

    return {
      totalRounds,
      totalVolume,
      totalPayouts,
      totalHouseFees,
      activeRounds,
      activeBets
    };
  }

  // PRIVATE ESCROW METHODS

  private async createRoundEscrowAccount(roundId: string): Promise<Keypair> {
    // Generate deterministic escrow account from round ID
    const seed = crypto.createHash('sha256').update(`round_${roundId}`).digest();
    const escrowKeypair = Keypair.fromSeed(seed.slice(0, 32));

    console.log(`🏦 Created round escrow: ${escrowKeypair.publicKey.toString()}`);
    return escrowKeypair;
  }

  private async createBetEscrowAccount(betId: string): Promise<Keypair> {
    // Generate deterministic escrow account from bet ID
    const seed = crypto.createHash('sha256').update(`bet_${betId}`).digest();
    const escrowKeypair = Keypair.fromSeed(seed.slice(0, 32));

    console.log(`🏦 Created bet escrow: ${escrowKeypair.publicKey.toString()}`);
    return escrowKeypair;
  }

  private async transferToEscrow(
    from: PublicKey,
    escrowAccount: PublicKey,
    amount: BN
  ): Promise<string> {
    try {
      console.log(`💸 Simulating transfer to escrow: ${amount.toNumber() / LAMPORTS_PER_SOL} SOL`);
      
      // In production, this would create an actual Solana transaction
      const transactionHash = this.generateTransactionHash('transfer_to_escrow', from.toString());
      
      console.log(`✅ Transfer to escrow completed: ${transactionHash}`);
      return transactionHash;
    } catch (error) {
      console.error('Transfer to escrow failed:', error);
      throw error;
    }
  }

  private async transferFromEscrow(
    escrowAccount: PublicKey,
    to: PublicKey,
    amount: BN
  ): Promise<string> {
    try {
      console.log(`💰 Simulating transfer from escrow: ${amount.toNumber() / LAMPORTS_PER_SOL} SOL`);
      
      // In production, this would create an actual Solana transaction
      const transactionHash = this.generateTransactionHash('transfer_from_escrow', to.toString());
      
      console.log(`✅ Transfer from escrow completed: ${transactionHash}`);
      return transactionHash;
    } catch (error) {
      console.error('Transfer from escrow failed:', error);
      throw error;
    }
  }

  private generateTransactionHash(operation: string, identifier: string): string {
    const timestamp = Date.now();
    const randomBytes = crypto.randomBytes(16);
    const combined = `${operation}:${identifier}:${timestamp}:${randomBytes.toString('hex')}`;
    return crypto.createHash('sha256').update(combined).digest('hex');
  }

  /**
   * Start round (change status from betting to flying)
   */
  async startRound(roundId: string): Promise<void> {
    const roundAccount = this.roundAccounts.get(roundId);
    if (!roundAccount) {
      throw new Error('Round not found');
    }

    if (roundAccount.status !== 1) {
      throw new Error('Round not in betting state');
    }

    roundAccount.status = 2; // Flying
    roundAccount.startTime = new BN(Date.now());
    this.roundAccounts.set(roundId, roundAccount);

    console.log(`🚀 Round started on blockchain: ${roundId}`);
  }

  /**
   * Cancel a round
   */
  async cancelRound(roundId: string): Promise<string> {
    console.log(`❌ Cancelling round on blockchain: ${roundId}`);

    try {
      const roundAccount = this.roundAccounts.get(roundId);
      if (!roundAccount) {
        throw new Error('Round not found');
      }

      // Update round status
      roundAccount.status = 4; // Cancelled
      roundAccount.endTime = new BN(Date.now());

      // Refund all active bets
      for (const [betId, betAccount] of this.betAccounts.entries()) {
        if (betAccount.roundId === roundId && betAccount.status === 0) {
          await this.refundBet(roundId, betId);
        }
      }

      this.roundAccounts.set(roundId, roundAccount);

      const transactionHash = this.generateTransactionHash('cancel_round', roundId);

      console.log(`✅ Round cancelled on blockchain: ${roundId}`);
      return transactionHash;

    } catch (error) {
      console.error('Round cancellation failed:', error);
      throw new Error(`Blockchain round cancellation failed: ${error}`);
    }
  }

  /**
   * Emergency pause (stop all operations)
   */
  async emergencyPause(): Promise<string> {
    console.log('🚨 Emergency pause activated');

    // In production, this would update contract state to prevent new operations
    const transactionHash = this.generateTransactionHash('emergency_pause', 'system');

    console.log(`✅ Emergency pause transaction: ${transactionHash}`);
    return transactionHash;
  }

  /**
   * Cleanup expired accounts
   */
  cleanup(): void {
    const now = Date.now();
    const expiration = 24 * 60 * 60 * 1000; // 24 hours
    let cleanedRounds = 0;
    let cleanedBets = 0;

    // Clean up old completed rounds
    for (const [roundId, roundAccount] of this.roundAccounts.entries()) {
      if (roundAccount.status >= 3 && // Crashed or Cancelled
          now - roundAccount.endTime.toNumber() > expiration) {
        this.roundAccounts.delete(roundId);
        this.escrowAccounts.delete(roundId);
        cleanedRounds++;
      }
    }

    // Clean up old completed bets
    for (const [betId, betAccount] of this.betAccounts.entries()) {
      if (betAccount.status >= 1 && // Not active
          now - betAccount.timestamp.toNumber() > expiration) {
        this.betAccounts.delete(betId);
        this.escrowAccounts.delete(betId);
        cleanedBets++;
      }
    }

    if (cleanedRounds > 0 || cleanedBets > 0) {
      console.log(`🧹 Contract cleanup: ${cleanedRounds} rounds, ${cleanedBets} bets`);
    }
  }

  /**
   * Get escrow balance for debugging
   */
  async getEscrowBalance(escrowAccount: PublicKey): Promise<number> {
    try {
      const balance = await this.connection.getBalance(escrowAccount);
      return balance / LAMPORTS_PER_SOL;
    } catch (error) {
      console.error('Failed to get escrow balance:', error);
      return 0;
    }
  }

  /**
   * Shutdown contract service
   */
  shutdown(): void {
    // Clear all data
    this.roundAccounts.clear();
    this.betAccounts.clear();
    this.escrowAccounts.clear();
    
    console.log('🛑 Crash Smart Contract shutdown');
  }
}

export default CrashSmartContract;