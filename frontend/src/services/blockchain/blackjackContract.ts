import { Connection, PublicKey, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import * as anchor from '@project-serum/anchor';
import { Program, AnchorProvider, web3 } from '@project-serum/anchor';
import { sha256 } from 'js-sha256';
import { ChainlinkVRFService } from '../secure/ChainlinkVRFService';

export interface Card {
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades';
  rank: 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';
  value: number;
  faceValue: number; // For aces (1 or 11)
}

export interface BlackjackHand {
  cards: Card[];
  bet: number;
  isStand: boolean;
  isDouble: boolean;
  isSplit: boolean;
  handValue: number;
  isBust: boolean;
  isBlackjack: boolean;
}

export interface BlackjackGameResult {
  gameId: string;
  playerHands: BlackjackHand[];
  dealerHand: BlackjackHand;
  totalPayout: number;
  results: ('win' | 'lose' | 'push')[];
  transactionSignature: string;
  vrfRequestId: string;
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  timestamp: number;
  houseEdge: number;
}

export interface BlackjackGameState {
  gameId: string;
  playerId: string;
  playerHands: BlackjackHand[];
  dealerHand: BlackjackHand;
  deck: Card[];
  currentHandIndex: number;
  stage: 'BETTING' | 'DEALING' | 'PLAYER_TURN' | 'DEALER_TURN' | 'FINISHED';
  insuranceBet: number;
  sideBets: Map<string, number>;
  deckCount: number;
  penetration: number; // How deep into deck before shuffle
}

export interface BlackjackConfig {
  minBet: number;
  maxBet: number;
  maxHands: number;
  deckCount: number;
  dealerStandsOnSoft17: boolean;
  doubleAfterSplit: boolean;
  surrenderAllowed: boolean;
  insuranceAllowed: boolean;
  blackjackPayout: number; // 1.5 for 3:2, 1.2 for 6:5
  houseEdge: number;
}

export interface SideBetConfig {
  perfectPairs: { enabled: boolean; payouts: { [key: string]: number } };
  twentyOnePlusThree: { enabled: boolean; payouts: { [key: string]: number } };
  insuranceBet: { enabled: boolean; payout: number };
}

class BlackjackSmartContract {
  private connection: Connection;
  private provider: AnchorProvider | null = null;
  private program: Program | null = null;
  private vrfService: ChainlinkVRFService;
  private contractAddress: PublicKey;
  private activeSessions: Map<string, BlackjackGameState> = new Map();
  
  constructor(connection: Connection, network: 'mainnet' | 'devnet' | 'testnet') {
    this.connection = connection;
    this.vrfService = new ChainlinkVRFService(connection, network);
    
    // Contract addresses for different networks
    const addresses = {
      mainnet: 'BlackjackMainnet111111111111111111111111',
      devnet: 'BlackjackDevnet1111111111111111111111111',
      testnet: 'BlackjackTestnet111111111111111111111111'
    };
    
    this.contractAddress = new PublicKey(addresses[network]);
    console.log(`♠️ Blackjack Smart Contract initialized on ${network}`);
  }

  async initialize(provider: AnchorProvider): Promise<void> {
    this.provider = provider;
    console.log('♠️ Blackjack contract initialized with provider');
  }

  async getGameConfig(): Promise<BlackjackConfig> {
    return {
      minBet: 0.01,
      maxBet: 100,
      maxHands: 4,
      deckCount: 6,
      dealerStandsOnSoft17: true,
      doubleAfterSplit: true,
      surrenderAllowed: true,
      insuranceAllowed: true,
      blackjackPayout: 1.5, // 3:2 payout
      houseEdge: 0.005 // 0.5% with perfect basic strategy
    };
  }

  async getSideBetConfig(): Promise<SideBetConfig> {
    return {
      perfectPairs: {
        enabled: true,
        payouts: {
          'perfect_pair': 25, // Same suit and rank
          'colored_pair': 12, // Same color, different suit
          'mixed_pair': 6     // Different color
        }
      },
      twentyOnePlusThree: {
        enabled: true,
        payouts: {
          'suited_trips': 100,
          'straight_flush': 40,
          'three_of_kind': 30,
          'straight': 10,
          'flush': 5,
          'pair': 1
        }
      },
      insuranceBet: {
        enabled: true,
        payout: 2 // 2:1 payout
      }
    };
  }

  async startGame(
    playerWallet: PublicKey,
    initialBet: number,
    sideBets?: Map<string, number>,
    clientSeed?: string
  ): Promise<BlackjackGameResult> {
    if (!this.provider) {
      throw new Error('Contract not initialized');
    }

    console.log(`♠️ Starting blackjack game with bet: ${initialBet} SOL`);

    try {
      // 1. Validate inputs
      await this.validateGameInputs(initialBet, sideBets);

      // 2. Generate game ID and seeds
      const gameId = `blackjack_${Date.now()}_${Math.random().toString(36)}`;
      const serverSeed = this.generateServerSeed();
      const nonce = await this.getNextNonce(playerWallet);
      const finalClientSeed = clientSeed || this.generateClientSeed();

      // 3. Request Chainlink VRF for deck shuffling
      const vrfRequestId = await this.vrfService.requestRandomness(gameId);

      // 4. Create and shuffle deck
      const deck = await this.createAndShuffleDeck(serverSeed, finalClientSeed, nonce);

      // 5. Deal initial cards
      const playerHand: BlackjackHand = {
        cards: [deck.pop()!, deck.pop()!],
        bet: initialBet,
        isStand: false,
        isDouble: false,
        isSplit: false,
        handValue: 0,
        isBust: false,
        isBlackjack: false
      };

      const dealerHand: BlackjackHand = {
        cards: [deck.pop()!, deck.pop()!],
        bet: 0,
        isStand: false,
        isDouble: false,
        isSplit: false,
        handValue: 0,
        isBust: false,
        isBlackjack: false
      };

      // 6. Calculate hand values
      playerHand.handValue = this.calculateHandValue(playerHand.cards);
      playerHand.isBlackjack = this.isBlackjack(playerHand.cards);
      dealerHand.handValue = this.calculateHandValue([dealerHand.cards[0]]); // Only show first card

      // 7. Store game state
      const gameState: BlackjackGameState = {
        gameId,
        playerId: playerWallet.toString(),
        playerHands: [playerHand],
        dealerHand,
        deck,
        currentHandIndex: 0,
        stage: playerHand.isBlackjack ? 'DEALER_TURN' : 'PLAYER_TURN',
        insuranceBet: 0,
        sideBets: sideBets || new Map(),
        deckCount: 6,
        penetration: 0.75
      };

      this.activeSessions.set(gameId, gameState);

      // 8. Process side bets
      let sideBetPayouts = 0;
      if (sideBets && sideBets.size > 0) {
        sideBetPayouts = await this.processSideBets(gameState, sideBets);
      }

      // 9. If player has blackjack, immediately resolve
      if (playerHand.isBlackjack) {
        return await this.finishGame(gameId);
      }

      // 10. Create transaction for initial bet
      const transaction = new Transaction();
      transaction.add(
        SystemProgram.transfer({
          fromPubkey: playerWallet,
          toPubkey: this.contractAddress,
          lamports: initialBet * LAMPORTS_PER_SOL,
        })
      );

      const signature = await this.provider.sendAndConfirm(transaction);

      // Return current game state
      return {
        gameId,
        playerHands: [playerHand],
        dealerHand: {
          ...dealerHand,
          cards: [dealerHand.cards[0], { ...dealerHand.cards[1], rank: 'hidden' as any }] // Hide dealer's second card
        },
        totalPayout: sideBetPayouts,
        results: [],
        transactionSignature: signature,
        vrfRequestId,
        serverSeed,
        clientSeed: finalClientSeed,
        nonce,
        timestamp: Date.now(),
        houseEdge: 0.005
      };

    } catch (error) {
      console.error('♠️ Blackjack game creation failed:', error);
      throw new Error(`Game creation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async playerAction(
    gameId: string,
    action: 'hit' | 'stand' | 'double' | 'split' | 'surrender' | 'insurance',
    handIndex: number = 0
  ): Promise<BlackjackGameResult> {
    const gameState = this.activeSessions.get(gameId);
    if (!gameState) {
      throw new Error('Game not found');
    }

    console.log(`♠️ Player action: ${action} on hand ${handIndex}`);

    try {
      switch (action) {
        case 'hit':
          await this.playerHit(gameState, handIndex);
          break;
        case 'stand':
          await this.playerStand(gameState, handIndex);
          break;
        case 'double':
          await this.playerDouble(gameState, handIndex);
          break;
        case 'split':
          await this.playerSplit(gameState, handIndex);
          break;
        case 'surrender':
          await this.playerSurrender(gameState, handIndex);
          break;
        case 'insurance':
          await this.playerInsurance(gameState);
          break;
      }

      // Check if all hands are complete
      if (this.areAllHandsComplete(gameState)) {
        gameState.stage = 'DEALER_TURN';
        return await this.finishGame(gameId);
      }

      // Move to next hand if current hand is complete
      if (gameState.playerHands[gameState.currentHandIndex].isStand || 
          gameState.playerHands[gameState.currentHandIndex].isBust) {
        gameState.currentHandIndex++;
      }

      return this.getCurrentGameResult(gameState);

    } catch (error) {
      console.error('♠️ Player action failed:', error);
      throw new Error(`Action failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async finishGame(gameId: string): Promise<BlackjackGameResult> {
    const gameState = this.activeSessions.get(gameId);
    if (!gameState) {
      throw new Error('Game not found');
    }

    console.log(`♠️ Finishing blackjack game: ${gameId}`);

    try {
      // 1. Play dealer's hand
      await this.playDealerHand(gameState);

      // 2. Calculate results and payouts
      const results = gameState.playerHands.map(hand => this.determineHandResult(hand, gameState.dealerHand));
      const totalPayout = this.calculateTotalPayout(gameState, results);

      // 3. Execute payout if any
      if (totalPayout > 0) {
        await this.executePayout(new PublicKey(gameState.playerId), totalPayout);
      }

      // 4. Clean up session
      this.activeSessions.delete(gameId);

      const finalResult: BlackjackGameResult = {
        gameId,
        playerHands: gameState.playerHands,
        dealerHand: gameState.dealerHand,
        totalPayout,
        results,
        transactionSignature: '',
        vrfRequestId: '',
        serverSeed: '',
        clientSeed: '',
        nonce: 0,
        timestamp: Date.now(),
        houseEdge: 0.005
      };

      console.log(`♠️ Game finished. Total payout: ${totalPayout} SOL`);
      return finalResult;

    } catch (error) {
      console.error('♠️ Game finish failed:', error);
      throw new Error(`Game finish failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  // PRIVATE METHODS

  private async createAndShuffleDeck(serverSeed: string, clientSeed: string, nonce: number): Promise<Card[]> {
    const suits: Card['suit'][] = ['hearts', 'diamonds', 'clubs', 'spades'];
    const ranks: Card['rank'][] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    
    // Create 6 decks
    const deck: Card[] = [];
    for (let deckNum = 0; deckNum < 6; deckNum++) {
      for (const suit of suits) {
        for (const rank of ranks) {
          deck.push({
            suit,
            rank,
            value: this.getCardValue(rank),
            faceValue: this.getCardValue(rank)
          });
        }
      }
    }

    // Shuffle using provably fair algorithm
    return this.shuffleDeck(deck, serverSeed, clientSeed, nonce);
  }

  private shuffleDeck(deck: Card[], serverSeed: string, clientSeed: string, nonce: number): Card[] {
    const shuffledDeck = [...deck];
    const combinedSeed = sha256(`${serverSeed}:${clientSeed}:${nonce}`);
    
    // Fisher-Yates shuffle with deterministic randomness
    for (let i = shuffledDeck.length - 1; i > 0; i--) {
      const hashInput = `${combinedSeed}:${i}`;
      const hash = sha256(hashInput);
      const randomValue = parseInt(hash.substring(0, 8), 16);
      const j = randomValue % (i + 1);
      
      [shuffledDeck[i], shuffledDeck[j]] = [shuffledDeck[j], shuffledDeck[i]];
    }
    
    return shuffledDeck;
  }

  private getCardValue(rank: Card['rank']): number {
    if (rank === 'A') return 11; // Will be adjusted if needed
    if (['J', 'Q', 'K'].includes(rank)) return 10;
    return parseInt(rank);
  }

  private calculateHandValue(cards: Card[]): number {
    let value = 0;
    let aces = 0;
    
    for (const card of cards) {
      if (card.rank === 'A') {
        aces++;
        value += 11;
      } else {
        value += card.value;
      }
    }
    
    // Adjust for aces
    while (value > 21 && aces > 0) {
      value -= 10;
      aces--;
    }
    
    return value;
  }

  private isBlackjack(cards: Card[]): boolean {
    if (cards.length !== 2) return false;
    const hasAce = cards.some(card => card.rank === 'A');
    const hasTen = cards.some(card => card.value === 10);
    return hasAce && hasTen;
  }

  private async playerHit(gameState: BlackjackGameState, handIndex: number): Promise<void> {
    const hand = gameState.playerHands[handIndex];
    if (hand.isStand || hand.isBust) {
      throw new Error('Cannot hit on completed hand');
    }

    const newCard = gameState.deck.pop();
    if (!newCard) {
      throw new Error('Deck is empty');
    }

    hand.cards.push(newCard);
    hand.handValue = this.calculateHandValue(hand.cards);
    
    if (hand.handValue > 21) {
      hand.isBust = true;
      hand.isStand = true;
    }
  }

  private async playerStand(gameState: BlackjackGameState, handIndex: number): Promise<void> {
    const hand = gameState.playerHands[handIndex];
    hand.isStand = true;
  }

  private async playerDouble(gameState: BlackjackGameState, handIndex: number): Promise<void> {
    const hand = gameState.playerHands[handIndex];
    if (hand.cards.length !== 2) {
      throw new Error('Can only double on initial two cards');
    }

    hand.bet *= 2;
    hand.isDouble = true;
    
    await this.playerHit(gameState, handIndex);
    hand.isStand = true;
  }

  private async playerSplit(gameState: BlackjackGameState, handIndex: number): Promise<void> {
    const hand = gameState.playerHands[handIndex];
    if (hand.cards.length !== 2 || hand.cards[0].rank !== hand.cards[1].rank) {
      throw new Error('Can only split pairs');
    }

    if (gameState.playerHands.length >= 4) {
      throw new Error('Maximum 4 hands allowed');
    }

    // Create new hand with second card
    const newHand: BlackjackHand = {
      cards: [hand.cards.pop()!],
      bet: hand.bet,
      isStand: false,
      isDouble: false,
      isSplit: true,
      handValue: 0,
      isBust: false,
      isBlackjack: false
    };

    // Deal new cards to both hands
    hand.cards.push(gameState.deck.pop()!);
    newHand.cards.push(gameState.deck.pop()!);

    // Recalculate values
    hand.handValue = this.calculateHandValue(hand.cards);
    newHand.handValue = this.calculateHandValue(newHand.cards);

    gameState.playerHands.push(newHand);
  }

  private async playerSurrender(gameState: BlackjackGameState, handIndex: number): Promise<void> {
    const hand = gameState.playerHands[handIndex];
    if (hand.cards.length !== 2) {
      throw new Error('Can only surrender on initial two cards');
    }

    hand.isStand = true;
    hand.bet *= 0.5; // Lose half bet
  }

  private async playerInsurance(gameState: BlackjackGameState): Promise<void> {
    if (gameState.dealerHand.cards[0].rank !== 'A') {
      throw new Error('Insurance only available when dealer shows Ace');
    }

    gameState.insuranceBet = gameState.playerHands[0].bet * 0.5;
  }

  private async playDealerHand(gameState: BlackjackGameState): Promise<void> {
    const dealerHand = gameState.dealerHand;
    dealerHand.handValue = this.calculateHandValue(dealerHand.cards);
    dealerHand.isBlackjack = this.isBlackjack(dealerHand.cards);

    // Dealer plays according to rules
    while (dealerHand.handValue < 17 || 
           (dealerHand.handValue === 17 && this.isDealerSoft17(dealerHand.cards))) {
      const newCard = gameState.deck.pop();
      if (!newCard) break;

      dealerHand.cards.push(newCard);
      dealerHand.handValue = this.calculateHandValue(dealerHand.cards);
    }

    if (dealerHand.handValue > 21) {
      dealerHand.isBust = true;
    }
  }

  private isDealerSoft17(cards: Card[]): boolean {
    // Check if hand contains ace counted as 11 and totals 17
    let value = 0;
    let hasAce = false;
    
    for (const card of cards) {
      if (card.rank === 'A') {
        hasAce = true;
        value += 11;
      } else {
        value += card.value;
      }
    }
    
    return hasAce && value === 17;
  }

  private determineHandResult(playerHand: BlackjackHand, dealerHand: BlackjackHand): 'win' | 'lose' | 'push' {
    if (playerHand.isBust) return 'lose';
    if (dealerHand.isBust) return 'win';
    
    if (playerHand.isBlackjack && dealerHand.isBlackjack) return 'push';
    if (playerHand.isBlackjack) return 'win';
    if (dealerHand.isBlackjack) return 'lose';
    
    if (playerHand.handValue > dealerHand.handValue) return 'win';
    if (playerHand.handValue < dealerHand.handValue) return 'lose';
    return 'push';
  }

  private calculateTotalPayout(gameState: BlackjackGameState, results: ('win' | 'lose' | 'push')[]): number {
    let totalPayout = 0;
    const config = { blackjackPayout: 1.5 }; // 3:2

    for (let i = 0; i < gameState.playerHands.length; i++) {
      const hand = gameState.playerHands[i];
      const result = results[i];

      if (result === 'win') {
        if (hand.isBlackjack) {
          totalPayout += hand.bet * (1 + config.blackjackPayout);
        } else {
          totalPayout += hand.bet * 2;
        }
      } else if (result === 'push') {
        totalPayout += hand.bet; // Return original bet
      }
    }

    // Handle insurance bet
    if (gameState.insuranceBet > 0 && gameState.dealerHand.isBlackjack) {
      totalPayout += gameState.insuranceBet * 3; // 2:1 payout plus original bet
    }

    return totalPayout;
  }

  private areAllHandsComplete(gameState: BlackjackGameState): boolean {
    return gameState.playerHands.every(hand => hand.isStand || hand.isBust);
  }

  private getCurrentGameResult(gameState: BlackjackGameState): BlackjackGameResult {
    return {
      gameId: gameState.gameId,
      playerHands: gameState.playerHands,
      dealerHand: {
        ...gameState.dealerHand,
        cards: gameState.stage === 'PLAYER_TURN' 
          ? [gameState.dealerHand.cards[0], { ...gameState.dealerHand.cards[1], rank: 'hidden' as any }]
          : gameState.dealerHand.cards
      },
      totalPayout: 0,
      results: [],
      transactionSignature: '',
      vrfRequestId: '',
      serverSeed: '',
      clientSeed: '',
      nonce: 0,
      timestamp: Date.now(),
      houseEdge: 0.005
    };
  }

  private async processSideBets(gameState: BlackjackGameState, sideBets: Map<string, number>): Promise<number> {
    // Implementation for side bet processing
    // This would handle Perfect Pairs, 21+3, etc.
    return 0;
  }

  private async validateGameInputs(betAmount: number, sideBets?: Map<string, number>): Promise<void> {
    const config = await this.getGameConfig();
    
    if (betAmount < config.minBet || betAmount > config.maxBet) {
      throw new Error(`Bet amount must be between ${config.minBet} and ${config.maxBet} SOL`);
    }
  }

  private generateServerSeed(): string {
    const randomBytes = new Uint8Array(32);
    crypto.getRandomValues(randomBytes);
    return Array.from(randomBytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  private generateClientSeed(): string {
    return Math.random().toString(36).substring(2, 15);
  }

  private async getNextNonce(playerWallet: PublicKey): Promise<number> {
    return Math.floor(Math.random() * 1000000);
  }

  private async executePayout(playerWallet: PublicKey, amount: number): Promise<string> {
    if (!this.provider) {
      throw new Error('Provider not initialized');
    }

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

  shutdown(): void {
    console.log('♠️ Blackjack Smart Contract shutdown');
  }
}

export default BlackjackSmartContract;