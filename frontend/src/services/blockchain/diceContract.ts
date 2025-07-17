import { Connection, PublicKey, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import * as anchor from '@project-serum/anchor';
import { Program, AnchorProvider, web3 } from '@project-serum/anchor';
import { sha256 } from 'js-sha256';
import { ChainlinkVRFService } from '../secure/ChainlinkVRFService';

export interface DiceGameResult {
  gameId: string;
  roll: number;
  prediction: 'under' | 'over' | 'exact';
  targetNumber: number;
  betAmount: number;
  payout: number;
  multiplier: number;
  result: 'win' | 'lose';
  transactionSignature: string;
  vrfRequestId: string;
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  timestamp: number;
}

export interface ProvablyFairData {
  gameId: string;
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  combinedSeed: string;
  roll: number;
  isVerified: boolean;
  chainlinkVRF: string;
  blockHash: string;
  timestamp: number;
}

export interface DiceGameConfig {
  minBet: number;
  maxBet: number;
  houseEdge: number;
  maxPayout: number;
  minTargetNumber: number;
  maxTargetNumber: number;
}

export interface AutoPlayConfig {
  enabled: boolean;
  numberOfBets: number;
  stopOnWin: boolean;
  stopOnLoss: boolean;
  winTarget?: number;
  lossLimit?: number;
  increaseOnWin: number;
  increaseOnLoss: number;
  resetOnWin: boolean;
  resetOnLoss: boolean;
}

class DiceSmartContract {
  private connection: Connection;
  private provider: AnchorProvider | null = null;
  private program: Program | null = null;
  private vrfService: ChainlinkVRFService;
  private contractAddress: PublicKey;
  
  constructor(connection: Connection, network: 'mainnet' | 'devnet' | 'testnet') {
    this.connection = connection;
    this.vrfService = new ChainlinkVRFService(connection, network);
    
    // Contract addresses for different networks
    const addresses = {
      mainnet: 'DiceGameMainnet111111111111111111111111',
      devnet: 'DiceGameDevnet1111111111111111111111111',
      testnet: 'DiceGameTestnet111111111111111111111111'
    };
    
    this.contractAddress = new PublicKey(addresses[network]);
    console.log(`🎲 Dice Smart Contract initialized on ${network}`);
  }

  async initialize(provider: AnchorProvider): Promise<void> {
    this.provider = provider;
    
    // Initialize Anchor program (would load from IDL in production)
    // this.program = new Program(IDL, this.contractAddress, provider);
    
    console.log('🎲 Dice contract initialized with provider');
  }

  async getGameConfig(): Promise<DiceGameConfig> {
    return {
      minBet: 0.01,
      maxBet: 100,
      houseEdge: 0.01, // 1%
      maxPayout: 10000,
      minTargetNumber: 2,
      maxTargetNumber: 98
    };
  }

  async createGame(
    playerWallet: PublicKey,
    betAmount: number,
    prediction: 'under' | 'over' | 'exact',
    targetNumber: number,
    clientSeed: string
  ): Promise<DiceGameResult> {
    if (!this.provider) {
      throw new Error('Contract not initialized');
    }

    console.log(`🎲 Creating dice game: ${prediction} ${targetNumber} for ${betAmount} SOL`);

    try {
      // 1. Validate inputs
      await this.validateGameInputs(betAmount, prediction, targetNumber);

      // 2. Generate server seed and game ID
      const gameId = `dice_${Date.now()}_${Math.random().toString(36)}`;
      const serverSeed = this.generateServerSeed();
      const nonce = await this.getNextNonce(playerWallet);

      // 3. Request Chainlink VRF for additional randomness
      const vrfRequestId = await this.vrfService.requestRandomness(gameId);

      // 4. Create transaction
      const transaction = new Transaction();
      
      // Add bet instruction (simplified for demo)
      transaction.add(
        SystemProgram.transfer({
          fromPubkey: playerWallet,
          toPubkey: this.contractAddress,
          lamports: betAmount * LAMPORTS_PER_SOL,
        })
      );

      // 5. Sign and send transaction
      const signature = await this.provider.sendAndConfirm(transaction);

      // 6. Wait for VRF fulfillment
      await this.vrfService.waitForFulfillment(vrfRequestId);
      const vrfResult = await this.vrfService.getRandomness(vrfRequestId);

      // 7. Generate provably fair result
      const roll = this.generateRoll(serverSeed, clientSeed, nonce, vrfResult);
      const isWin = this.checkWin(roll, prediction, targetNumber);
      const multiplier = this.calculateMultiplier(prediction, targetNumber);
      const payout = isWin ? betAmount * multiplier : 0;

      // 8. Execute payout if won
      if (isWin && payout > 0) {
        await this.executePayout(playerWallet, payout);
      }

      const result: DiceGameResult = {
        gameId,
        roll,
        prediction,
        targetNumber,
        betAmount,
        payout,
        multiplier,
        result: isWin ? 'win' : 'lose',
        transactionSignature: signature,
        vrfRequestId,
        serverSeed,
        clientSeed,
        nonce,
        timestamp: Date.now()
      };

      console.log(`🎲 Dice game result: ${roll} (${isWin ? 'WIN' : 'LOSE'})`);
      return result;

    } catch (error) {
      console.error('🎲 Dice game creation failed:', error);
      throw new Error(`Game creation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async verifyGame(gameResult: DiceGameResult): Promise<ProvablyFairData> {
    console.log(`🔍 Verifying dice game: ${gameResult.gameId}`);

    try {
      // 1. Get VRF data
      const vrfData = await this.vrfService.getRandomness(gameResult.vrfRequestId);
      
      // 2. Recreate the roll using the same inputs
      const recreatedRoll = this.generateRoll(
        gameResult.serverSeed,
        gameResult.clientSeed,
        gameResult.nonce,
        vrfData
      );

      // 3. Verify the roll matches
      const isVerified = Math.abs(recreatedRoll - gameResult.roll) < 0.000001;

      // 4. Get block hash for additional verification
      const blockHash = await this.getBlockHash(gameResult.transactionSignature);

      const provablyFairData: ProvablyFairData = {
        gameId: gameResult.gameId,
        serverSeed: gameResult.serverSeed,
        clientSeed: gameResult.clientSeed,
        nonce: gameResult.nonce,
        combinedSeed: this.combineSeed(gameResult.serverSeed, gameResult.clientSeed, gameResult.nonce),
        roll: recreatedRoll,
        isVerified,
        chainlinkVRF: vrfData,
        blockHash,
        timestamp: gameResult.timestamp
      };

      console.log(`🔍 Game verification ${isVerified ? 'PASSED' : 'FAILED'}`);
      return provablyFairData;

    } catch (error) {
      console.error('🔍 Game verification failed:', error);
      throw new Error(`Verification failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async executeAutoPlay(
    playerWallet: PublicKey,
    config: AutoPlayConfig,
    gameConfig: {
      prediction: 'under' | 'over' | 'exact';
      targetNumber: number;
      baseBetAmount: number;
      clientSeed: string;
    }
  ): Promise<DiceGameResult[]> {
    console.log(`🤖 Starting auto-play: ${config.numberOfBets} bets`);

    const results: DiceGameResult[] = [];
    let currentBetAmount = gameConfig.baseBetAmount;
    let consecutiveWins = 0;
    let consecutiveLosses = 0;
    let totalProfit = 0;

    for (let i = 0; i < config.numberOfBets; i++) {
      try {
        // Check stop conditions
        if (config.stopOnWin && consecutiveWins > 0 && config.winTarget && totalProfit >= config.winTarget) {
          console.log(`🤖 Auto-play stopped: Win target reached (${totalProfit})`);
          break;
        }

        if (config.stopOnLoss && consecutiveLosses > 0 && config.lossLimit && Math.abs(totalProfit) >= config.lossLimit) {
          console.log(`🤖 Auto-play stopped: Loss limit reached (${Math.abs(totalProfit)})`);
          break;
        }

        // Execute bet
        const result = await this.createGame(
          playerWallet,
          currentBetAmount,
          gameConfig.prediction,
          gameConfig.targetNumber,
          `${gameConfig.clientSeed}_${i}`
        );

        results.push(result);

        // Update statistics
        const profit = result.payout - result.betAmount;
        totalProfit += profit;

        if (result.result === 'win') {
          consecutiveWins++;
          consecutiveLosses = 0;
          
          // Adjust bet amount
          if (config.increaseOnWin > 0) {
            currentBetAmount *= (1 + config.increaseOnWin / 100);
          }
          if (config.resetOnWin) {
            currentBetAmount = gameConfig.baseBetAmount;
          }
        } else {
          consecutiveLosses++;
          consecutiveWins = 0;
          
          // Adjust bet amount
          if (config.increaseOnLoss > 0) {
            currentBetAmount *= (1 + config.increaseOnLoss / 100);
          }
          if (config.resetOnLoss) {
            currentBetAmount = gameConfig.baseBetAmount;
          }
        }

        // Small delay between bets
        await new Promise(resolve => setTimeout(resolve, 100));

      } catch (error) {
        console.error(`🤖 Auto-play bet ${i + 1} failed:`, error);
        break;
      }
    }

    console.log(`🤖 Auto-play completed: ${results.length} bets, profit: ${totalProfit.toFixed(4)}`);
    return results;
  }

  // PRIVATE METHODS

  private async validateGameInputs(betAmount: number, prediction: string, targetNumber: number): Promise<void> {
    const config = await this.getGameConfig();
    
    if (betAmount < config.minBet || betAmount > config.maxBet) {
      throw new Error(`Bet amount must be between ${config.minBet} and ${config.maxBet} SOL`);
    }

    if (!['under', 'over', 'exact'].includes(prediction)) {
      throw new Error('Invalid prediction type');
    }

    if (targetNumber < config.minTargetNumber || targetNumber > config.maxTargetNumber) {
      throw new Error(`Target number must be between ${config.minTargetNumber} and ${config.maxTargetNumber}`);
    }

    // Validate potential payout doesn't exceed maximum
    const multiplier = this.calculateMultiplier(prediction as any, targetNumber);
    const potentialPayout = betAmount * multiplier;
    
    if (potentialPayout > config.maxPayout) {
      throw new Error(`Potential payout (${potentialPayout.toFixed(4)}) exceeds maximum (${config.maxPayout})`);
    }
  }

  private generateServerSeed(): string {
    const randomBytes = new Uint8Array(32);
    crypto.getRandomValues(randomBytes);
    return Array.from(randomBytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  private async getNextNonce(playerWallet: PublicKey): Promise<number> {
    // In production, this would query the smart contract for the player's current nonce
    return Math.floor(Math.random() * 1000000);
  }

  private combineSeed(serverSeed: string, clientSeed: string, nonce: number): string {
    return sha256(`${serverSeed}:${clientSeed}:${nonce}`);
  }

  private generateRoll(serverSeed: string, clientSeed: string, nonce: number, vrfSeed: string): number {
    // Combine all entropy sources
    const combinedSeed = this.combineSeed(serverSeed, clientSeed, nonce);
    const finalSeed = sha256(`${combinedSeed}:${vrfSeed}`);
    
    // Convert to number (0-100)
    const hex = finalSeed.substring(0, 8);
    const decimal = parseInt(hex, 16);
    const roll = (decimal / 0xFFFFFFFF) * 100;
    
    return Math.max(0.01, Math.min(99.99, roll));
  }

  private checkWin(roll: number, prediction: 'under' | 'over' | 'exact', targetNumber: number): boolean {
    switch (prediction) {
      case 'under':
        return roll < targetNumber;
      case 'over':
        return roll > targetNumber;
      case 'exact':
        return Math.abs(roll - targetNumber) < 0.01;
      default:
        return false;
    }
  }

  private calculateMultiplier(prediction: 'under' | 'over' | 'exact', targetNumber: number): number {
    const houseEdge = 0.01; // 1%
    let winChance: number;
    
    switch (prediction) {
      case 'under':
        winChance = (targetNumber - 0.01) / 100;
        break;
      case 'over':
        winChance = (100 - targetNumber) / 100;
        break;
      case 'exact':
        winChance = 0.01; // 1% chance for exact hit
        break;
      default:
        winChance = 0.5;
    }
    
    if (winChance <= 0) return 0;
    
    const multiplier = (1 - houseEdge) / winChance;
    return Math.max(1.01, Math.min(multiplier, 9900)); // Cap at 9900x
  }

  private async executePayout(playerWallet: PublicKey, amount: number): Promise<string> {
    if (!this.provider) {
      throw new Error('Provider not initialized');
    }

    // Create payout transaction
    const transaction = new Transaction();
    transaction.add(
      SystemProgram.transfer({
        fromPubkey: this.contractAddress,
        toPubkey: playerWallet,
        lamports: amount * LAMPORTS_PER_SOL,
      })
    );

    return await this.provider.sendAndConfirm(transaction);
  }

  private async getBlockHash(transactionSignature: string): Promise<string> {
    try {
      const transaction = await this.connection.getTransaction(transactionSignature);
      if (transaction?.slot) {
        const block = await this.connection.getBlock(transaction.slot);
        return block?.blockhash || '';
      }
      return '';
    } catch (error) {
      console.error('Failed to get block hash:', error);
      return '';
    }
  }

  async getPlayerStats(playerWallet: PublicKey): Promise<any> {
    // In production, query smart contract for player statistics
    return {
      totalBets: 0,
      totalWagered: 0,
      totalWon: 0,
      biggestWin: 0,
      longestStreak: 0
    };
  }

  async getGameHistory(playerWallet: PublicKey, limit: number = 100): Promise<DiceGameResult[]> {
    // In production, query smart contract for game history
    return [];
  }

  shutdown(): void {
    console.log('🎲 Dice Smart Contract shutdown');
  }
}

export default DiceSmartContract;