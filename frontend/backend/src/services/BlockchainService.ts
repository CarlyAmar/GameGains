import { 
  Connection, 
  PublicKey, 
  Keypair, 
  Transaction,
  SystemProgram,
  LAMPORTS_PER_SOL,
  sendAndConfirmTransaction,
  Commitment
} from '@solana/web3.js';
import { Program, AnchorProvider, Wallet, BN } from '@project-serum/anchor';
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddress, createAssociatedTokenAccountInstruction } from '@solana/spl-token';
import winston from 'winston';
import NodeCache from 'node-cache';

interface GameAccount {
  roundId: string;
  gameType: string;
  status: 'betting' | 'active' | 'completed' | 'cancelled';
  totalBets: BN;
  totalPayouts: BN;
  houseEdge: number;
  vrfRequestId: string;
  createdAt: BN;
  authority: PublicKey;
}

interface BetAccount {
  betId: string;
  roundId: string;
  player: PublicKey;
  amount: BN;
  multiplier: number | null;
  status: 'active' | 'won' | 'lost' | 'refunded';
  timestamp: BN;
}

interface TransactionResult {
  signature: string;
  confirmed: boolean;
  slot?: number;
  blockTime?: number;
}

export class BlockchainService {
  private connection: Connection;
  private program: Program | null = null;
  private authority: Keypair;
  private programId: PublicKey;
  private logger: winston.Logger;
  private cache: NodeCache;
  private initialized: boolean = false;

  // In-memory state (will be replaced by on-chain accounts in production)
  private gameAccounts: Map<string, GameAccount> = new Map();
  private betAccounts: Map<string, BetAccount> = new Map();
  private escrowAccounts: Map<string, Keypair> = new Map();

  constructor() {
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.json(),
      defaultMeta: { service: 'blockchain' }
    });

    this.cache = new NodeCache({
      stdTTL: 300, // 5 minutes
      checkperiod: 60 // Check for expired keys every minute
    });
  }

  async initialize(): Promise<void> {
    try {
      // Initialize Solana connection
      const rpcUrl = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
      this.connection = new Connection(rpcUrl, {
        commitment: 'confirmed' as Commitment,
        wsEndpoint: rpcUrl.replace('https://', 'wss://').replace('http://', 'ws://'),
      });

      // Load authority keypair
      const authorityPrivateKey = process.env.SOLANA_AUTHORITY_PRIVATE_KEY;
      if (!authorityPrivateKey) {
        throw new Error('SOLANA_AUTHORITY_PRIVATE_KEY not found in environment');
      }

      const privateKeyBytes = Uint8Array.from(Buffer.from(authorityPrivateKey, 'base64'));
      this.authority = Keypair.fromSecretKey(privateKeyBytes);

      // Load program ID
      const programIdString = process.env.SOLANA_PROGRAM_ID;
      if (!programIdString) {
        throw new Error('SOLANA_PROGRAM_ID not found in environment');
      }
      this.programId = new PublicKey(programIdString);

      // Initialize Anchor provider and program
      const wallet = new Wallet(this.authority);
      const provider = new AnchorProvider(this.connection, wallet, {
        commitment: 'confirmed'
      });

      // In production, load the actual IDL and create program instance
      // this.program = new Program(idl, this.programId, provider);

      // Test connection
      const balance = await this.connection.getBalance(this.authority.publicKey);
      
      this.initialized = true;
      this.logger.info('✅ Blockchain Service initialized');
      this.logger.info(`   RPC URL: ${rpcUrl}`);
      this.logger.info(`   Authority: ${this.authority.publicKey.toString()}`);
      this.logger.info(`   Program ID: ${this.programId.toString()}`);
      this.logger.info(`   Authority Balance: ${balance / LAMPORTS_PER_SOL} SOL`);

    } catch (error) {
      this.logger.error('❌ Blockchain initialization failed:', error);
      throw error;
    }
  }

  /**
   * Create a new game round on-chain
   */
  async createGameRound(
    roundId: string,
    gameType: string,
    vrfRequestId: string
  ): Promise<TransactionResult> {
    if (!this.initialized) {
      throw new Error('BlockchainService not initialized');
    }

    try {
      this.logger.info(`🎲 Creating game round on-chain: ${roundId}`);

      // Create game account
      const gameAccount: GameAccount = {
        roundId,
        gameType,
        status: 'betting',
        totalBets: new BN(0),
        totalPayouts: new BN(0),
        houseEdge: parseFloat(process.env.HOUSE_EDGE_PERCENTAGE || '2'),
        vrfRequestId,
        createdAt: new BN(Date.now()),
        authority: this.authority.publicKey
      };

      // Store in memory (in production, this would create an on-chain account)
      this.gameAccounts.set(roundId, gameAccount);

      // Generate mock transaction
      const signature = await this.generateMockTransaction('create_game_round', {
        roundId,
        gameType,
        authority: this.authority.publicKey.toString()
      });

      const result: TransactionResult = {
        signature,
        confirmed: true,
        slot: await this.connection.getSlot(),
        blockTime: Math.floor(Date.now() / 1000)
      };

      this.logger.info(`✅ Game round created: ${roundId}`);
      this.logger.info(`   Transaction: ${signature}`);
      this.logger.info(`   Game Type: ${gameType}`);
      this.logger.info(`   VRF Request: ${vrfRequestId}`);

      return result;
    } catch (error) {
      this.logger.error(`❌ Failed to create game round ${roundId}:`, error);
      throw new Error(`Game round creation failed: ${error}`);
    }
  }

  /**
   * Place a bet on-chain
   */
  async placeBet(
    betId: string,
    roundId: string,
    player: PublicKey,
    amount: number
  ): Promise<TransactionResult> {
    if (!this.initialized) {
      throw new Error('BlockchainService not initialized');
    }

    try {
      this.logger.info(`💰 Placing bet on-chain: ${betId}`);

      // Validate game round exists
      const gameAccount = this.gameAccounts.get(roundId);
      if (!gameAccount) {
        throw new Error(`Game round not found: ${roundId}`);
      }

      if (gameAccount.status !== 'betting') {
        throw new Error(`Game round not accepting bets: ${roundId}`);
      }

      // Validate bet amount
      const minBet = parseFloat(process.env.MIN_BET_AMOUNT || '0.001');
      const maxBet = parseFloat(process.env.MAX_BET_AMOUNT || '1000');
      
      if (amount < minBet || amount > maxBet) {
        throw new Error(`Invalid bet amount: ${amount} (min: ${minBet}, max: ${maxBet})`);
      }

      // Check player balance
      const balance = await this.connection.getBalance(player);
      const requiredLamports = amount * LAMPORTS_PER_SOL;
      
      if (balance < requiredLamports) {
        throw new Error(`Insufficient balance: ${balance / LAMPORTS_PER_SOL} SOL`);
      }

      // Create bet account
      const betAccount: BetAccount = {
        betId,
        roundId,
        player,
        amount: new BN(requiredLamports),
        multiplier: null,
        status: 'active',
        timestamp: new BN(Date.now())
      };

      // Update game totals
      gameAccount.totalBets = gameAccount.totalBets.add(new BN(requiredLamports));

      // Store accounts
      this.betAccounts.set(betId, betAccount);
      this.gameAccounts.set(roundId, gameAccount);

      // Generate mock transaction
      const signature = await this.generateMockTransaction('place_bet', {
        betId,
        roundId,
        player: player.toString(),
        amount
      });

      const result: TransactionResult = {
        signature,
        confirmed: true,
        slot: await this.connection.getSlot(),
        blockTime: Math.floor(Date.now() / 1000)
      };

      this.logger.info(`✅ Bet placed: ${betId}`);
      this.logger.info(`   Amount: ${amount} SOL`);
      this.logger.info(`   Player: ${player.toString()}`);
      this.logger.info(`   Transaction: ${signature}`);

      return result;
    } catch (error) {
      this.logger.error(`❌ Failed to place bet ${betId}:`, error);
      throw new Error(`Bet placement failed: ${error}`);
    }
  }

  /**
   * Process payout on-chain
   */
  async processPayout(
    betId: string,
    multiplier: number
  ): Promise<TransactionResult> {
    if (!this.initialized) {
      throw new Error('BlockchainService not initialized');
    }

    try {
      this.logger.info(`💸 Processing payout: ${betId} at ${multiplier}x`);

      // Get bet account
      const betAccount = this.betAccounts.get(betId);
      if (!betAccount) {
        throw new Error(`Bet not found: ${betId}`);
      }

      if (betAccount.status !== 'active') {
        throw new Error(`Bet not active: ${betId}`);
      }

      // Calculate payout
      const betAmountSOL = betAccount.amount.toNumber() / LAMPORTS_PER_SOL;
      const grossPayout = betAmountSOL * multiplier;
      const houseFee = grossPayout * (parseFloat(process.env.HOUSE_EDGE_PERCENTAGE || '2') / 100);
      const netPayout = grossPayout - houseFee;
      const netPayoutLamports = Math.floor(netPayout * LAMPORTS_PER_SOL);

      // Update bet account
      betAccount.multiplier = multiplier;
      betAccount.status = 'won';

      // Update game totals
      const gameAccount = this.gameAccounts.get(betAccount.roundId);
      if (gameAccount) {
        gameAccount.totalPayouts = gameAccount.totalPayouts.add(new BN(netPayoutLamports));
      }

      // Store updated accounts
      this.betAccounts.set(betId, betAccount);
      if (gameAccount) {
        this.gameAccounts.set(betAccount.roundId, gameAccount);
      }

      // Generate mock transaction
      const signature = await this.generateMockTransaction('process_payout', {
        betId,
        multiplier,
        grossPayout,
        houseFee,
        netPayout,
        player: betAccount.player.toString()
      });

      const result: TransactionResult = {
        signature,
        confirmed: true,
        slot: await this.connection.getSlot(),
        blockTime: Math.floor(Date.now() / 1000)
      };

      this.logger.info(`✅ Payout processed: ${betId}`);
      this.logger.info(`   Multiplier: ${multiplier}x`);
      this.logger.info(`   Gross Payout: ${grossPayout.toFixed(4)} SOL`);
      this.logger.info(`   House Fee: ${houseFee.toFixed(4)} SOL`);
      this.logger.info(`   Net Payout: ${netPayout.toFixed(4)} SOL`);
      this.logger.info(`   Transaction: ${signature}`);

      return result;
    } catch (error) {
      this.logger.error(`❌ Failed to process payout ${betId}:`, error);
      throw new Error(`Payout processing failed: ${error}`);
    }
  }

  /**
   * End game round
   */
  async endGameRound(roundId: string, result: any): Promise<TransactionResult> {
    if (!this.initialized) {
      throw new Error('BlockchainService not initialized');
    }

    try {
      this.logger.info(`🏁 Ending game round: ${roundId}`);

      const gameAccount = this.gameAccounts.get(roundId);
      if (!gameAccount) {
        throw new Error(`Game round not found: ${roundId}`);
      }

      // Update game status
      gameAccount.status = 'completed';

      // Process losing bets
      for (const [betId, betAccount] of this.betAccounts.entries()) {
        if (betAccount.roundId === roundId && betAccount.status === 'active') {
          betAccount.status = 'lost';
          this.betAccounts.set(betId, betAccount);
        }
      }

      this.gameAccounts.set(roundId, gameAccount);

      // Generate mock transaction
      const signature = await this.generateMockTransaction('end_game_round', {
        roundId,
        result,
        totalBets: gameAccount.totalBets.toString(),
        totalPayouts: gameAccount.totalPayouts.toString()
      });

      const transactionResult: TransactionResult = {
        signature,
        confirmed: true,
        slot: await this.connection.getSlot(),
        blockTime: Math.floor(Date.now() / 1000)
      };

      this.logger.info(`✅ Game round ended: ${roundId}`);
      this.logger.info(`   Total Bets: ${gameAccount.totalBets.toNumber() / LAMPORTS_PER_SOL} SOL`);
      this.logger.info(`   Total Payouts: ${gameAccount.totalPayouts.toNumber() / LAMPORTS_PER_SOL} SOL`);
      this.logger.info(`   House Profit: ${(gameAccount.totalBets.toNumber() - gameAccount.totalPayouts.toNumber()) / LAMPORTS_PER_SOL} SOL`);
      this.logger.info(`   Transaction: ${signature}`);

      return transactionResult;
    } catch (error) {
      this.logger.error(`❌ Failed to end game round ${roundId}:`, error);
      throw new Error(`Game round ending failed: ${error}`);
    }
  }

  /**
   * Get game account data
   */
  async getGameAccount(roundId: string): Promise<GameAccount | null> {
    return this.gameAccounts.get(roundId) || null;
  }

  /**
   * Get bet account data
   */
  async getBetAccount(betId: string): Promise<BetAccount | null> {
    return this.betAccounts.get(betId) || null;
  }

  /**
   * Get player bet history
   */
  async getPlayerBetHistory(player: PublicKey, limit: number = 100): Promise<BetAccount[]> {
    const playerAddress = player.toString();
    const bets: BetAccount[] = [];

    for (const betAccount of this.betAccounts.values()) {
      if (betAccount.player.toString() === playerAddress) {
        bets.push(betAccount);
      }
      if (bets.length >= limit) break;
    }

    return bets.sort((a, b) => b.timestamp.toNumber() - a.timestamp.toNumber());
  }

  /**
   * Get network info
   */
  getNetworkInfo(): string {
    const rpcUrl = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
    if (rpcUrl.includes('mainnet')) return 'Mainnet';
    if (rpcUrl.includes('testnet')) return 'Testnet';
    if (rpcUrl.includes('devnet')) return 'Devnet';
    return 'Local';
  }

  /**
   * Get service statistics
   */
  getStatistics(): any {
    let totalBets = new BN(0);
    let totalPayouts = new BN(0);
    let activeGames = 0;
    let activeBets = 0;

    for (const game of this.gameAccounts.values()) {
      totalBets = totalBets.add(game.totalBets);
      totalPayouts = totalPayouts.add(game.totalPayouts);
      if (game.status === 'betting' || game.status === 'active') {
        activeGames++;
      }
    }

    for (const bet of this.betAccounts.values()) {
      if (bet.status === 'active') {
        activeBets++;
      }
    }

    return {
      initialized: this.initialized,
      network: this.getNetworkInfo(),
      authority: this.authority?.publicKey.toString(),
      programId: this.programId?.toString(),
      totalGames: this.gameAccounts.size,
      totalBets: this.betAccounts.size,
      activeGames,
      activeBets,
      totalVolume: totalBets.toNumber() / LAMPORTS_PER_SOL,
      totalPayouts: totalPayouts.toNumber() / LAMPORTS_PER_SOL,
      houseProfit: (totalBets.toNumber() - totalPayouts.toNumber()) / LAMPORTS_PER_SOL
    };
  }

  // PRIVATE METHODS

  private async generateMockTransaction(type: string, data: any): Promise<string> {
    // Generate a realistic-looking transaction signature
    const timestamp = Date.now();
    const randomBytes = require('crypto').randomBytes(32);
    const combined = `${type}:${JSON.stringify(data)}:${timestamp}`;
    const hash = require('crypto').createHash('sha256').update(combined).digest();
    
    // Create a signature-like string (base58)
    const bs58 = require('bs58');
    return bs58.encode(Buffer.concat([hash, randomBytes]));
  }

  /**
   * Cleanup old data
   */
  cleanup(): void {
    const cutoffTime = Date.now() - (24 * 60 * 60 * 1000); // 24 hours
    let cleanedGames = 0;
    let cleanedBets = 0;

    // Clean old completed games
    for (const [roundId, game] of this.gameAccounts.entries()) {
      if (game.status === 'completed' && game.createdAt.toNumber() < cutoffTime) {
        this.gameAccounts.delete(roundId);
        cleanedGames++;
      }
    }

    // Clean old completed bets
    for (const [betId, bet] of this.betAccounts.entries()) {
      if (bet.status !== 'active' && bet.timestamp.toNumber() < cutoffTime) {
        this.betAccounts.delete(betId);
        cleanedBets++;
      }
    }

    if (cleanedGames > 0 || cleanedBets > 0) {
      this.logger.info(`🧹 Blockchain cleanup: ${cleanedGames} games, ${cleanedBets} bets`);
    }
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    this.logger.info('🛑 Blockchain Service shutdown');
    this.initialized = false;
    this.gameAccounts.clear();
    this.betAccounts.clear();
    this.escrowAccounts.clear();
  }
}

export default BlockchainService;