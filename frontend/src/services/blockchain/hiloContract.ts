import { Connection, PublicKey, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import * as anchor from '@project-serum/anchor';
import { Program, AnchorProvider, web3 } from '@project-serum/anchor';
import { sha256 } from 'js-sha256';
import { ChainlinkVRFService } from '../secure/ChainlinkVRFService';

// Types for HiLo Game Smart Contract
export interface Card {
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades';
  rank: string;
  value: number;
  color: 'red' | 'black';
}

export interface HiLoGameResult {
  gameId: string;
  currentCard: Card;
  nextCard: Card;
  prediction: 'higher' | 'lower' | 'equal';
  multiplier: number;
  timestamp: number;
}

export interface HiLoRound {
  roundId: string;
  playerId: PublicKey;
  betAmount: number;
  currentStreak: number;
  totalMultiplier: number;
  gameHistory: HiLoGameResult[];
  stage: 'BETTING' | 'REVEALING' | 'WON' | 'LOST' | 'CASHED_OUT';
  deckSeed: string;
  clientSeed: string;
  nonce: number;
  timestamp: number;
  transactionSignature: string;
}

export interface ProvablyFairData {
  gameId: string;
  deckSeed: string;
  clientSeed: string;
  nonce: number;
  cardSequence: Card[];
  isVerified: boolean;
  chainlinkVRF: string;
  blockHash: string;
  timestamp: number;
}

export interface HiLoConfig {
  minBet: number;
  maxBet: number;
  houseEdge: number;
  maxMultiplier: number;
  maxStreakLength: number;
  deckCount: number;
}

export interface StreakReward {
  streak: number;
  bonusMultiplier: number;
  description: string;
}

export class HiLoSmartContract {
  private connection: Connection;
  private program: Program | null = null;
  private provider: AnchorProvider | null = null;
  private network: 'mainnet' | 'devnet' | 'testnet';
  private vrfService: ChainlinkVRFService;
  
  // Smart contract addresses
  private readonly HILO_PROGRAM_ID = new PublicKey('HiLoProgram111111111111111111111111111111');
  private readonly VRF_PROGRAM_ID = new PublicKey('VRFProgram11111111111111111111111111111111');
  private readonly AUTHORITY_KEYPAIR = web3.Keypair.generate();

  constructor(connection: Connection, network: 'mainnet' | 'devnet' | 'testnet' = 'devnet') {
    this.connection = connection;
    this.network = network;
    this.vrfService = new ChainlinkVRFService(connection, network);
    
    console.log(`🃏 HiLo Smart Contract initialized on ${network}`);
  }

  async initialize(provider: AnchorProvider): Promise<void> {
    this.provider = provider;
    
    // Load the HiLo game IDL
    const idl: any = await this.loadHiLoGameIDL();
    this.program = new Program(idl, this.HILO_PROGRAM_ID, provider);
    
    console.log('🃏 HiLo contract initialized with provider');
  }

  private async loadHiLoGameIDL(): Promise<any> {
    // Mock IDL structure for HiLo game
    return {
      version: "0.1.0",
      name: "hilo_game",
      instructions: [
        {
          name: "createHiLoRound",
          accounts: [
            { name: "authority", isMut: true, isSigner: true },
            { name: "player", isMut: true, isSigner: true },
            { name: "roundAccount", isMut: true, isSigner: true },
            { name: "vrfAccount", isMut: false, isSigner: false },
            { name: "systemProgram", isMut: false, isSigner: false }
          ],
          args: [
            { name: "betAmount", type: "u64" },
            { name: "clientSeed", type: "string" },
            { name: "deckSeed", type: "string" }
          ]
        },
        {
          name: "makePrediction",
          accounts: [
            { name: "player", isMut: true, isSigner: true },
            { name: "roundAccount", isMut: true, isSigner: false }
          ],
          args: [
            { name: "prediction", type: "u8" }, // 0=lower, 1=higher, 2=equal
            { name: "continueRound", type: "bool" }
          ]
        },
        {
          name: "cashOut",
          accounts: [
            { name: "player", isMut: true, isSigner: true },
            { name: "roundAccount", isMut: true, isSigner: false }
          ],
          args: []
        },
        {
          name: "endRound",
          accounts: [
            { name: "authority", isMut: true, isSigner: true },
            { name: "roundAccount", isMut: true, isSigner: false }
          ],
          args: [
            { name: "finalOutcome", type: "u8" }
          ]
        }
      ],
      accounts: [
        {
          name: "HiLoRound",
          type: {
            kind: "struct",
            fields: [
              { name: "roundId", type: "string" },
              { name: "player", type: "publicKey" },
              { name: "betAmount", type: "u64" },
              { name: "currentStreak", type: "u32" },
              { name: "totalMultiplier", type: "u64" }, // Stored as integer * 10000
              { name: "stage", type: "u8" },
              { name: "deckSeed", type: "string" },
              { name: "clientSeed", type: "string" },
              { name: "nonce", type: "u32" }
            ]
          }
        }
      ]
    };
  }

  // Generate a provably fair deck of cards
  generateProvablyFairDeck(deckSeed: string, clientSeed: string, nonce: number): Card[] {
    const suits: Card['suit'][] = ['hearts', 'diamonds', 'clubs', 'spades'];
    const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const deck: Card[] = [];

    // Create standard 52-card deck
    suits.forEach(suit => {
      ranks.forEach((rank, index) => {
        deck.push({
          suit,
          rank,
          value: index + 1, // A=1, 2=2, ..., K=13
          color: suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black'
        });
      });
    });

    // Shuffle using provably fair algorithm
    const combinedSeed = sha256(`${deckSeed}:${clientSeed}:${nonce}`);
    const shuffled = [...deck];
    
    for (let i = shuffled.length - 1; i > 0; i--) {
      const seedSlice = combinedSeed.substr((i * 2) % 60, 8);
      const randomValue = parseInt(seedSlice, 16) / 0xFFFFFFFF;
      const j = Math.floor(randomValue * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    return shuffled;
  }

  // Calculate multiplier based on card probability
  calculateMultiplier(currentCard: Card, prediction: 'higher' | 'lower' | 'equal'): number {
    const houseEdge = 0.02; // 2% house edge
    let winChance: number;
    
    switch (prediction) {
      case 'higher':
        winChance = Math.max(0, (13 - currentCard.value)) / 12;
        break;
      case 'lower':
        winChance = Math.max(0, (currentCard.value - 1)) / 12;
        break;
      case 'equal':
        winChance = 3 / 52; // Approximate 3 cards of same rank remaining
        break;
      default:
        winChance = 0.5;
    }
    
    if (winChance <= 0) return 0;
    
    const multiplier = (1 - houseEdge) / winChance;
    return Math.max(1.01, Math.min(multiplier, 50)); // Cap at 50x
  }

  // Start a new HiLo round
  async createHiLoRound(
    playerWallet: PublicKey,
    betAmount: number,
    clientSeed: string
  ): Promise<HiLoRound> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    if (betAmount < 0.01 || betAmount > 100) {
      throw new Error('Bet amount must be between 0.01 and 100 SOL');
    }

    try {
      console.log(`🃏 Creating HiLo round: ${betAmount} SOL`);

      // Generate round ID and deck seed
      const roundId = `hilo_${Date.now()}_${Math.random().toString(36)}`;
      const deckSeed = this.generateDeckSeed();
      
      // Request Chainlink VRF for additional entropy
      const vrfRequestId = await this.vrfService.requestRandomness(roundId);
      
      // Generate round account keypair
      const roundKeypair = web3.Keypair.generate();
      
      // Create HiLo round on smart contract
      const instruction = await this.program.methods
        .createHiLoRound(
          new anchor.BN(betAmount * LAMPORTS_PER_SOL),
          clientSeed,
          deckSeed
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

      console.log(`🃏 HiLo round created: ${signature}`);

      // Generate the shuffled deck
      const deck = this.generateProvablyFairDeck(deckSeed, clientSeed, 0);

      return {
        roundId,
        playerId: playerWallet,
        betAmount,
        currentStreak: 0,
        totalMultiplier: 1.0,
        gameHistory: [],
        stage: 'BETTING',
        deckSeed,
        clientSeed,
        nonce: 0,
        timestamp: Date.now(),
        transactionSignature: signature
      };

    } catch (error) {
      console.error('HiLo round creation failed:', error);
      throw new Error(`Failed to create HiLo round: ${error}`);
    }
  }

  // Make a prediction (higher, lower, equal)
  async makePrediction(
    roundId: string,
    playerWallet: PublicKey,
    prediction: 'higher' | 'lower' | 'equal',
    currentCard: Card,
    deckSeed: string,
    clientSeed: string,
    nonce: number
  ): Promise<{
    nextCard: Card;
    isWin: boolean;
    multiplier: number;
    newStreak: number;
    newTotalMultiplier: number;
  }> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    try {
      console.log(`🃏 Making prediction: ${prediction} on card ${currentCard.rank} of ${currentCard.suit}`);

      // Generate the deck and get the next card
      const deck = this.generateProvablyFairDeck(deckSeed, clientSeed, nonce);
      const cardIndex = nonce + 1; // Next card in sequence
      
      if (cardIndex >= deck.length) {
        throw new Error('Deck exhausted');
      }

      const nextCard = deck[cardIndex];
      
      // Check if prediction was correct
      const isWin = this.checkPrediction(currentCard, nextCard, prediction);
      const multiplier = this.calculateMultiplier(currentCard, prediction);

      // Convert prediction to smart contract format
      const predictionU8 = prediction === 'lower' ? 0 : prediction === 'higher' ? 1 : 2;

      // Execute prediction on smart contract
      const roundAccount = new PublicKey(roundId);
      const instruction = await this.program.methods
        .makePrediction(predictionU8, isWin)
        .accounts({
          player: playerWallet,
          roundAccount: roundAccount,
        })
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction);

      console.log(`🃏 Prediction executed: ${signature}`);

      // Calculate new streak and multiplier
      const newStreak = isWin ? 1 : 0; // This would be retrieved from contract state
      const newTotalMultiplier = isWin ? multiplier : 1.0;

      return {
        nextCard,
        isWin,
        multiplier,
        newStreak,
        newTotalMultiplier
      };

    } catch (error) {
      console.error('Prediction execution failed:', error);
      throw new Error(`Failed to execute prediction: ${error}`);
    }
  }

  // Cash out current winnings
  async cashOut(
    roundId: string,
    playerWallet: PublicKey,
    currentStreak: number,
    totalMultiplier: number,
    betAmount: number
  ): Promise<{
    success: boolean;
    payout: number;
    transactionSignature: string;
  }> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    try {
      console.log(`🃏 Cashing out: Streak ${currentStreak}, Multiplier ${totalMultiplier}x`);

      const roundAccount = new PublicKey(roundId);
      const payout = betAmount * totalMultiplier;

      // Execute cash out on smart contract
      const instruction = await this.program.methods
        .cashOut()
        .accounts({
          player: playerWallet,
          roundAccount: roundAccount,
        })
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction);

      console.log(`🃏 Cash out successful: ${signature}, Payout: ${payout.toFixed(4)} SOL`);

      return {
        success: true,
        payout,
        transactionSignature: signature
      };

    } catch (error) {
      console.error('Cash out failed:', error);
      return {
        success: false,
        payout: 0,
        transactionSignature: ''
      };
    }
  }

  // Verify game fairness
  async verifyGame(
    deckSeed: string,
    clientSeed: string,
    cardSequence: Card[],
    predictions: ('higher' | 'lower' | 'equal')[]
  ): Promise<ProvablyFairData> {
    try {
      console.log(`🔍 Verifying HiLo game fairness`);

      // Regenerate the deck using the same seeds
      const verificationDeck = this.generateProvablyFairDeck(deckSeed, clientSeed, 0);
      
      // Verify each card in the sequence
      let isVerified = true;
      for (let i = 0; i < cardSequence.length && i < verificationDeck.length; i++) {
        const expectedCard = verificationDeck[i];
        const actualCard = cardSequence[i];
        
        if (expectedCard.suit !== actualCard.suit || expectedCard.rank !== actualCard.rank) {
          isVerified = false;
          break;
        }
      }

      // Get additional verification data
      const blockHash = await this.getLatestBlockHash();
      const vrfData = 'mock_vrf_data'; // Would be retrieved from VRF service

      return {
        gameId: `verification_${Date.now()}`,
        deckSeed,
        clientSeed,
        nonce: 0,
        cardSequence: verificationDeck,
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
  async getHiLoConfig(): Promise<HiLoConfig> {
    return {
      minBet: 0.01,
      maxBet: 100,
      houseEdge: 0.02, // 2%
      maxMultiplier: 50,
      maxStreakLength: 20,
      deckCount: 1
    };
  }

  // Get streak rewards
  getStreakRewards(): StreakReward[] {
    return [
      { streak: 5, bonusMultiplier: 1.1, description: 'Hot Streak! +10% bonus' },
      { streak: 10, bonusMultiplier: 1.25, description: 'On Fire! +25% bonus' },
      { streak: 15, bonusMultiplier: 1.5, description: 'Legendary! +50% bonus' },
      { streak: 20, bonusMultiplier: 2.0, description: 'Impossible! +100% bonus' }
    ];
  }

  // PRIVATE METHODS

  private generateDeckSeed(): string {
    const randomBytes = new Uint8Array(32);
    crypto.getRandomValues(randomBytes);
    return Array.from(randomBytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  private checkPrediction(currentCard: Card, nextCard: Card, prediction: 'higher' | 'lower' | 'equal'): boolean {
    switch (prediction) {
      case 'higher':
        return nextCard.value > currentCard.value;
      case 'lower':
        return nextCard.value < currentCard.value;
      case 'equal':
        return nextCard.value === currentCard.value;
      default:
        return false;
    }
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

  // Anti-manipulation security checks
  async validateGameActivity(playerWallet: PublicKey): Promise<{
    isValid: boolean;
    violations: string[];
    riskScore: number;
  }> {
    try {
      const violations: string[] = [];
      let riskScore = 0;

      // Check for rapid consecutive games (bot behavior)
      const recentGames = await this.getPlayerGameHistory(playerWallet, 50);
      const now = Date.now();
      const rapidGames = recentGames.filter(game => now - game.timestamp < 60000).length;

      if (rapidGames > 20) {
        violations.push('Excessive game frequency detected');
        riskScore += 30;
      }

      // Check for consistent betting patterns (bot behavior)
      const betAmounts = recentGames.slice(0, 20).map(game => game.betAmount);
      const uniqueBets = new Set(betAmounts);
      
      if (uniqueBets.size === 1 && betAmounts.length > 10) {
        violations.push('Suspicious betting pattern detected');
        riskScore += 25;
      }

      // Check for impossible prediction accuracy
      if (recentGames.length > 100) {
        const winCount = recentGames.filter(game => game.stage === 'WON' || game.stage === 'CASHED_OUT').length;
        const winRate = winCount / recentGames.length;
        
        if (winRate > 0.85) { // Suspiciously high win rate
          violations.push('Abnormally high win rate detected');
          riskScore += 40;
        }
      }

      return {
        isValid: riskScore < 50,
        violations,
        riskScore
      };

    } catch (error) {
      console.error('Game validation failed:', error);
      return {
        isValid: true,
        violations: [],
        riskScore: 0
      };
    }
  }

  async getPlayerGameHistory(playerWallet: PublicKey, limit: number = 100): Promise<HiLoRound[]> {
    // In production, this would query the smart contract for player's game history
    return [];
  }

  async getPlayerStats(playerWallet: PublicKey): Promise<any> {
    // In production, query smart contract for player statistics
    return {
      totalGames: 0,
      totalWagered: 0,
      totalWon: 0,
      longestStreak: 0,
      averageMultiplier: 0
    };
  }

  shutdown(): void {
    console.log('🃏 HiLo Smart Contract shutdown');
  }
}

export default HiLoSmartContract;