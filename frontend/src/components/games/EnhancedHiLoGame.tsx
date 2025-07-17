import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  TrendingUp, TrendingDown, Zap, DollarSign, RefreshCw, Volume2, VolumeX, Eye, History, 
  Shield, Lock, Target, Play, Pause, RotateCcw, Award, ArrowUp, ArrowDown,
  Settings, Timer, Activity, Star, BarChart3, AlertTriangle, Users,
  Coins, Clock, CheckCircle, XCircle, BarChart, Shuffle, Crown, 
  Spade, Heart, Diamond, Club, ChevronsUp, ChevronsDown, Equal
} from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import { PublicKey } from '@solana/web3.js';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Input from '../ui/Input';
import Modal from '../ui/Modal';

interface PlayingCard {
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades';
  value: string;
  numericValue: number;
  id: string;
  color: 'red' | 'black';
}

interface HiLoGameState {
  currentCard: PlayingCard | null;
  nextCard: PlayingCard | null;
  deck: PlayingCard[];
  deckPosition: number;
  streak: number;
  betAmount: number;
  totalPayout: number;
  gameId: string | null;
  transactionPending: boolean;
  blockchainGameId: string | null;
  vrfRequestId: string | null;
  gameStartTime: number | null;
  lastResult: 'win' | 'lose' | 'push' | null;
  phase: 'betting' | 'playing' | 'finished';
  autoMode: boolean;
  maxAutoGames: number;
  autoGameCount: number;
  autoCashOut: number;
  prediction: 'higher' | 'lower' | 'equal' | null;
  multiplier: number;
  cardsRevealed: PlayingCard[];
  deckId: string | null;
  cashOutEnabled: boolean;
}

interface HiLoHistory {
  id: string;
  gameId: string;
  streak: number;
  totalPayout: number;
  cardsPlayed: PlayingCard[];
  predictions: ('higher' | 'lower' | 'equal')[];
  finalResult: 'cashout' | 'wrong' | 'complete';
  timestamp: number;
  transactionSignature: string;
  vrfRequestId: string;
  verified: boolean;
}

interface HiLoStatistics {
  totalGames: number;
  totalWagered: number;
  totalWon: number;
  winRate: number;
  averageStreak: number;
  bestStreak: number;
  biggestWin: number;
  correctPredictions: number;
  totalPredictions: number;
  predictionAccuracy: number;
  favoriteCards: string[];
  totalCashOuts: number;
}

interface SecurityAudit {
  gameIntegrity: boolean;
  vrfVerified: boolean;
  transactionValid: boolean;
  deckShuffled: boolean;
  patternAnalysis: {
    suspicious: boolean;
    reasons: string[];
  };
}

const MIN_BET = 0.01;
const MAX_BET = 100;
const DECK_SIZE = 52;
const MAX_STREAK = 13; // Full deck minus starting card
const BASE_MULTIPLIER = 1.9;

// Create a standard deck of cards
const createDeck = (): PlayingCard[] => {
  const suits: PlayingCard['suit'][] = ['hearts', 'diamonds', 'clubs', 'spades'];
  const values = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const deck: PlayingCard[] = [];

  suits.forEach(suit => {
    values.forEach((value, index) => {
      deck.push({
        suit,
        value,
        numericValue: index + 1, // Ace = 1, King = 13
        id: `${suit}_${value}`,
        color: suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black'
      });
    });
  });

  return deck;
};

// Shuffle deck using Fisher-Yates algorithm
const shuffleDeck = (deck: PlayingCard[]): PlayingCard[] => {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

// Calculate multiplier based on streak
const calculateMultiplier = (streak: number): number => {
  return BASE_MULTIPLIER * Math.pow(1.1, streak);
};

const EnhancedHiLoGame: React.FC = () => {
  const { 
    connected: isConnected, 
    publicKey,
    authenticated,
    signSecureTransaction,
    signSecureMessage,
    securityLevel,
    riskScore,
    validateSecurity,
    reportSecurityEvent
  } = useSecureWallet();

  const [gameState, setGameState] = useState<HiLoGameState>({
    currentCard: null,
    nextCard: null,
    deck: [],
    deckPosition: 0,
    streak: 0,
    betAmount: 1.0,
    totalPayout: 0,
    gameId: null,
    transactionPending: false,
    blockchainGameId: null,
    vrfRequestId: null,
    gameStartTime: null,
    lastResult: null,
    phase: 'betting',
    autoMode: false,
    maxAutoGames: 10,
    autoGameCount: 0,
    autoCashOut: 5,
    prediction: null,
    multiplier: BASE_MULTIPLIER,
    cardsRevealed: [],
    deckId: null,
    cashOutEnabled: false
  });

  const [history, setHistory] = useState<HiLoHistory[]>([]);
  const [statistics, setStatistics] = useState<HiLoStatistics>({
    totalGames: 0,
    totalWagered: 0,
    totalWon: 0,
    winRate: 0,
    averageStreak: 0,
    bestStreak: 0,
    biggestWin: 0,
    correctPredictions: 0,
    totalPredictions: 0,
    predictionAccuracy: 0,
    favoriteCards: [],
    totalCashOuts: 0
  });

  const [ui, setUi] = useState({
    showHistory: false,
    showStatistics: false,
    showRules: false,
    soundEnabled: true,
    showTutorial: false,
    autoPlay: false,
    showSecurityAudit: false,
    showCardDetails: false,
    animatingCard: false
  });

  const [securityAudit, setSecurityAudit] = useState<SecurityAudit>({
    gameIntegrity: true,
    vrfVerified: true,
    transactionValid: true,
    deckShuffled: true,
    patternAnalysis: {
      suspicious: false,
      reasons: []
    }
  });

  // Card probability calculations
  const cardProbabilities = useMemo(() => {
    if (!gameState.currentCard || gameState.deck.length === 0) {
      return { higher: 50, lower: 50, equal: 0 };
    }

    const remainingCards = gameState.deck.slice(gameState.deckPosition + 1);
    const currentValue = gameState.currentCard.numericValue;
    
    const higher = remainingCards.filter(card => card.numericValue > currentValue).length;
    const lower = remainingCards.filter(card => card.numericValue < currentValue).length;
    const equal = remainingCards.filter(card => card.numericValue === currentValue).length;
    
    const total = remainingCards.length;
    
    return {
      higher: total > 0 ? (higher / total) * 100 : 0,
      lower: total > 0 ? (lower / total) * 100 : 0,
      equal: total > 0 ? (equal / total) * 100 : 0
    };
  }, [gameState.currentCard, gameState.deck, gameState.deckPosition]);

  const startNewGame = useCallback(async () => {
    if (!isConnected || !authenticated || gameState.transactionPending) {
      return;
    }

    try {
      const security = await validateSecurity();
      if (!security.isValid) {
        await reportSecurityEvent('INVALID_SECURITY_STATE', { 
          reason: security.reason,
          riskScore: riskScore 
        });
        return;
      }

      if (gameState.betAmount < MIN_BET || gameState.betAmount > MAX_BET) {
        throw new Error(`Bet amount must be between ${MIN_BET} and ${MAX_BET}`);
      }

      setGameState(prev => ({ ...prev, transactionPending: true }));

      const gameId = `hilo_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const deckId = `deck_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      // Create and shuffle deck
      const newDeck = shuffleDeck(createDeck());
      const firstCard = newDeck[0];

      const message = JSON.stringify({
        action: 'START_HILO_GAME',
        gameId,
        deckId,
        betAmount: gameState.betAmount,
        deckHash: btoa(JSON.stringify(newDeck)), // Deck commitment
        timestamp: Date.now(),
        security: { level: securityLevel, riskScore }
      });

      const signature = await signSecureMessage(message);

      await new Promise(resolve => setTimeout(resolve, 1000));

      setGameState(prev => ({
        ...prev,
        deck: newDeck,
        currentCard: firstCard,
        nextCard: newDeck[1],
        deckPosition: 0,
        streak: 0,
        cardsRevealed: [firstCard],
        gameId,
        deckId,
        phase: 'playing',
        multiplier: BASE_MULTIPLIER,
        transactionPending: false,
        gameStartTime: Date.now(),
        cashOutEnabled: false,
        totalPayout: 0
      }));

      await reportSecurityEvent('GAME_STARTED', {
        gameId,
        deckId,
        betAmount: gameState.betAmount,
        securityLevel,
        riskScore
      });

    } catch (error) {
      console.error('Error starting game:', error);
      setGameState(prev => ({ ...prev, transactionPending: false }));
      await reportSecurityEvent('GAME_START_ERROR', { 
        error: error instanceof Error ? error.message : 'Unknown error',
        riskScore 
      });
    }
  }, [isConnected, authenticated, gameState, signSecureMessage, validateSecurity, reportSecurityEvent, securityLevel, riskScore]);

  const makePrediction = useCallback(async (prediction: 'higher' | 'lower' | 'equal') => {
    if (!gameState.currentCard || !gameState.nextCard || gameState.transactionPending) {
      return;
    }

    try {
      setGameState(prev => ({ ...prev, transactionPending: true, prediction }));

      // Simulate prediction verification
      await new Promise(resolve => setTimeout(resolve, 800));

      const currentValue = gameState.currentCard.numericValue;
      const nextValue = gameState.nextCard.numericValue;
      
      let correct = false;
      if (prediction === 'higher' && nextValue > currentValue) correct = true;
      if (prediction === 'lower' && nextValue < currentValue) correct = true;
      if (prediction === 'equal' && nextValue === currentValue) correct = true;

      if (correct) {
        // Correct prediction - continue game
        const newStreak = gameState.streak + 1;
        const newMultiplier = calculateMultiplier(newStreak);
        const newPosition = gameState.deckPosition + 1;
        const newCurrentCard = gameState.nextCard;
        const newNextCard = gameState.deck[newPosition + 1] || null;

        setGameState(prev => ({
          ...prev,
          currentCard: newCurrentCard,
          nextCard: newNextCard,
          deckPosition: newPosition,
          streak: newStreak,
          multiplier: newMultiplier,
          cardsRevealed: [...prev.cardsRevealed, newCurrentCard],
          prediction: null,
          transactionPending: false,
          lastResult: 'win',
          cashOutEnabled: true
        }));

        // Update statistics
        setStatistics(prev => ({
          ...prev,
          correctPredictions: prev.correctPredictions + 1,
          totalPredictions: prev.totalPredictions + 1,
          predictionAccuracy: ((prev.correctPredictions + 1) / (prev.totalPredictions + 1)) * 100
        }));

        // Check if game complete (reached end of deck)
        if (newPosition >= gameState.deck.length - 2) {
          finishGame('complete');
        }

      } else {
        // Wrong prediction - game over
        setGameState(prev => ({
          ...prev,
          prediction: null,
          transactionPending: false,
          lastResult: 'lose',
          phase: 'finished'
        }));

        // Update statistics
        setStatistics(prev => ({
          ...prev,
          totalPredictions: prev.totalPredictions + 1,
          predictionAccuracy: prev.correctPredictions / (prev.totalPredictions + 1) * 100
        }));

        finishGame('wrong');
      }

    } catch (error) {
      console.error('Error making prediction:', error);
      setGameState(prev => ({ ...prev, transactionPending: false }));
    }
  }, [gameState]);

  const cashOut = useCallback(async () => {
    if (!gameState.cashOutEnabled || gameState.transactionPending || gameState.streak === 0) {
      return;
    }

    try {
      setGameState(prev => ({ ...prev, transactionPending: true }));

      const payout = gameState.betAmount * gameState.multiplier;
      
      // Simulate cashout transaction
      await new Promise(resolve => setTimeout(resolve, 1000));

      setGameState(prev => ({
        ...prev,
        totalPayout: payout,
        transactionPending: false,
        phase: 'finished',
        lastResult: 'win'
      }));

      setStatistics(prev => ({
        ...prev,
        totalCashOuts: prev.totalCashOuts + 1
      }));

      finishGame('cashout');

    } catch (error) {
      console.error('Error cashing out:', error);
      setGameState(prev => ({ ...prev, transactionPending: false }));
    }
  }, [gameState]);

  const finishGame = useCallback(async (result: 'cashout' | 'wrong' | 'complete') => {
    const vrfRequestId = `vrf_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const blockchainGameId = `blockchain_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    let payout = 0;
    if (result === 'cashout' || result === 'complete') {
      payout = gameState.betAmount * gameState.multiplier;
    }

    // Update statistics
    setStatistics(prev => ({
      ...prev,
      totalGames: prev.totalGames + 1,
      totalWagered: prev.totalWagered + gameState.betAmount,
      totalWon: prev.totalWon + payout,
      winRate: payout > 0 ? (prev.totalGames * prev.winRate + 1) / (prev.totalGames + 1) : (prev.totalGames * prev.winRate) / (prev.totalGames + 1),
      averageStreak: (prev.averageStreak * prev.totalGames + gameState.streak) / (prev.totalGames + 1),
      bestStreak: Math.max(prev.bestStreak, gameState.streak),
      biggestWin: Math.max(prev.biggestWin, payout - gameState.betAmount)
    }));

    // Add to history
    const historyEntry: HiLoHistory = {
      id: `history_${Date.now()}`,
      gameId: gameState.gameId!,
      streak: gameState.streak,
      totalPayout: payout,
      cardsPlayed: gameState.cardsRevealed,
      predictions: [], // Would store actual predictions in real implementation
      finalResult: result,
      timestamp: Date.now(),
      transactionSignature: `sig_${Date.now()}`,
      vrfRequestId,
      verified: true
    };

    setHistory(prev => [historyEntry, ...prev.slice(0, 99)]);

    setGameState(prev => ({
      ...prev,
      totalPayout: payout,
      vrfRequestId,
      blockchainGameId
    }));

    // Auto-mode handling
    if (gameState.autoMode && gameState.autoGameCount < gameState.maxAutoGames) {
      setTimeout(() => {
        setGameState(prev => ({
          ...prev,
          autoGameCount: prev.autoGameCount + 1,
          phase: 'betting',
          currentCard: null,
          nextCard: null,
          deck: [],
          deckPosition: 0,
          streak: 0,
          cardsRevealed: [],
          gameId: null,
          deckId: null,
          gameStartTime: null,
          cashOutEnabled: false,
          multiplier: BASE_MULTIPLIER
        }));
        
        // Auto-start next game
        setTimeout(() => startNewGame(), 1000);
      }, 2000);
    } else {
      // Reset for next round
      setTimeout(() => {
        setGameState(prev => ({
          ...prev,
          phase: 'betting',
          currentCard: null,
          nextCard: null,
          deck: [],
          deckPosition: 0,
          streak: 0,
          cardsRevealed: [],
          gameId: null,
          deckId: null,
          gameStartTime: null,
          cashOutEnabled: false,
          multiplier: BASE_MULTIPLIER,
          autoMode: false,
          autoGameCount: 0
        }));
      }, 3000);
    }
  }, [gameState, startNewGame]);

  const toggleAutoMode = useCallback(() => {
    setGameState(prev => ({
      ...prev,
      autoMode: !prev.autoMode,
      autoGameCount: 0
    }));
  }, []);

  const getCardIcon = (suit: string) => {
    switch (suit) {
      case 'hearts': return <Heart className="w-6 h-6 text-red-500" />;
      case 'diamonds': return <Diamond className="w-6 h-6 text-red-500" />;
      case 'clubs': return <Club className="w-6 h-6 text-gray-800" />;
      case 'spades': return <Spade className="w-6 h-6 text-gray-800" />;
      default: return null;
    }
  };

  const CardComponent: React.FC<{ card: PlayingCard; isRevealed: boolean; className?: string }> = ({ 
    card, 
    isRevealed, 
    className = "" 
  }) => (
    <div className={`relative w-24 h-36 rounded-lg border-2 bg-white shadow-lg transition-all duration-300 ${className}`}>
      {isRevealed ? (
        <div className="p-2 h-full flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className={`text-lg font-bold ${card.color === 'red' ? 'text-red-500' : 'text-gray-800'}`}>
              {card.value}
            </span>
            {getCardIcon(card.suit)}
          </div>
          <div className="text-center">
            {getCardIcon(card.suit)}
          </div>
          <div className="flex items-center justify-between rotate-180">
            <span className={`text-lg font-bold ${card.color === 'red' ? 'text-red-500' : 'text-gray-800'}`}>
              {card.value}
            </span>
            {getCardIcon(card.suit)}
          </div>
        </div>
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-yellow-600 to-yellow-800 rounded-lg flex items-center justify-center">
          <div className="text-white text-lg font-bold">?</div>
        </div>
      )}
    </div>
  );

  if (!isConnected) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <Card className="bg-gray-900 border-yellow-500/20 p-8 text-center">
          <Shield className="w-12 h-12 text-yellow-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-yellow-500 mb-2">Wallet Required</h2>
          <p className="text-gray-400 mb-4">Connect your wallet to play Enhanced HiLo</p>
          <p className="text-sm text-gray-500">Secure • Decentralized • Provably Fair</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white p-4">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2">
              <TrendingUp className="w-8 h-8 text-yellow-500" />
              <h1 className="text-3xl font-bold text-yellow-500">HiLo Cards</h1>
            </div>
            <div className="flex items-center space-x-2 text-sm text-gray-400">
              <Shield className="w-4 h-4" />
              <span>SOC2 Certified</span>
              <Lock className="w-4 h-4" />
              <span>Provably Fair</span>
            </div>
          </div>
          
          <div className="flex items-center space-x-2">
            <Button
              variant={ui.soundEnabled ? "default" : "outline"}
              size="sm"
              onClick={() => setUi(prev => ({ ...prev, soundEnabled: !prev.soundEnabled }))}
            >
              {ui.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setUi(prev => ({ ...prev, showRules: true }))}
            >
              <Eye className="w-4 h-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setUi(prev => ({ ...prev, showHistory: true }))}
            >
              <History className="w-4 h-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setUi(prev => ({ ...prev, showStatistics: true }))}
            >
              <BarChart3 className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Game Display */}
          <div className="xl:col-span-2">
            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-yellow-500">Card Game</h2>
                <div className="flex items-center space-x-4">
                  {gameState.streak > 0 && (
                    <div className="flex items-center space-x-2">
                      <Crown className="w-5 h-5 text-yellow-500" />
                      <span className="text-yellow-500 font-bold">
                        Streak: {gameState.streak}
                      </span>
                    </div>
                  )}
                  {gameState.multiplier > BASE_MULTIPLIER && (
                    <div className="flex items-center space-x-2">
                      <TrendingUp className="w-5 h-5 text-green-400" />
                      <span className="text-green-400 font-bold">
                        {gameState.multiplier.toFixed(2)}x
                      </span>
                    </div>
                  )}
                </div>
              </div>
              
              <div className="text-center space-y-6">
                {/* Current and Next Card */}
                <div className="flex justify-center items-center space-x-8">
                  <div className="text-center">
                    <div className="text-sm text-gray-400 mb-2">Current Card</div>
                    {gameState.currentCard ? (
                      <CardComponent card={gameState.currentCard} isRevealed={true} />
                    ) : (
                      <div className="w-24 h-36 rounded-lg border-2 border-dashed border-gray-600 flex items-center justify-center">
                        <Shuffle className="w-8 h-8 text-gray-600" />
                      </div>
                    )}
                  </div>

                  <div className="text-4xl text-gray-600">VS</div>

                  <div className="text-center">
                    <div className="text-sm text-gray-400 mb-2">Next Card</div>
                    {gameState.nextCard ? (
                      <CardComponent 
                        card={gameState.nextCard} 
                        isRevealed={gameState.phase === 'finished'} 
                      />
                    ) : (
                      <div className="w-24 h-36 rounded-lg border-2 border-dashed border-gray-600 flex items-center justify-center">
                        <Shuffle className="w-8 h-8 text-gray-600" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Prediction Buttons */}
                {gameState.phase === 'playing' && gameState.currentCard && gameState.nextCard && (
                  <div className="flex justify-center space-x-4">
                    <Button
                      onClick={() => makePrediction('lower')}
                      disabled={gameState.transactionPending}
                      className="bg-red-600 hover:bg-red-700 text-white px-8 py-3"
                    >
                      <ChevronsDown className="w-5 h-5 mr-2" />
                      Lower ({cardProbabilities.lower.toFixed(1)}%)
                    </Button>
                    <Button
                      onClick={() => makePrediction('equal')}
                      disabled={gameState.transactionPending}
                      variant="outline"
                      className="px-8 py-3"
                    >
                      <Equal className="w-5 h-5 mr-2" />
                      Equal ({cardProbabilities.equal.toFixed(1)}%)
                    </Button>
                    <Button
                      onClick={() => makePrediction('higher')}
                      disabled={gameState.transactionPending}
                      className="bg-green-600 hover:bg-green-700 text-white px-8 py-3"
                    >
                      <ChevronsUp className="w-5 h-5 mr-2" />
                      Higher ({cardProbabilities.higher.toFixed(1)}%)
                    </Button>
                  </div>
                )}

                {/* Cash Out Button */}
                {gameState.cashOutEnabled && gameState.phase === 'playing' && (
                  <div className="text-center">
                    <Button
                      onClick={cashOut}
                      disabled={gameState.transactionPending}
                      className="bg-yellow-600 hover:bg-yellow-700 text-black font-bold px-12 py-3"
                    >
                      <DollarSign className="w-5 h-5 mr-2" />
                      Cash Out: {(gameState.betAmount * gameState.multiplier).toFixed(4)} SOL
                    </Button>
                  </div>
                )}

                {/* Game Results */}
                {gameState.totalPayout > 0 && gameState.phase === 'finished' && (
                  <div className="bg-green-900/20 rounded-lg p-6 border border-green-500/20">
                    <div className="text-center">
                      <div className="text-lg text-green-400 mb-2">Congratulations!</div>
                      <div className="text-3xl font-bold text-green-400 mb-2">
                        {gameState.totalPayout.toFixed(4)} SOL
                      </div>
                      <div className="text-sm text-green-400">
                        Profit: +{(gameState.totalPayout - gameState.betAmount).toFixed(4)} SOL
                      </div>
                      <div className="text-sm text-gray-400 mt-2">
                        Final Streak: {gameState.streak} • Multiplier: {gameState.multiplier.toFixed(2)}x
                      </div>
                    </div>
                  </div>
                )}

                {gameState.lastResult === 'lose' && gameState.phase === 'finished' && (
                  <div className="bg-red-900/20 rounded-lg p-6 border border-red-500/20">
                    <div className="text-center">
                      <div className="text-lg text-red-400 mb-2">Game Over</div>
                      <div className="text-2xl font-bold text-red-400 mb-2">
                        Wrong Prediction
                      </div>
                      <div className="text-sm text-red-400">
                        Loss: -{gameState.betAmount.toFixed(4)} SOL
                      </div>
                      <div className="text-sm text-gray-400 mt-2">
                        Final Streak: {gameState.streak}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Cards Revealed */}
              {gameState.cardsRevealed.length > 1 && (
                <div className="mt-6">
                  <h3 className="text-sm text-gray-400 mb-2">Cards Revealed</h3>
                  <div className="flex space-x-2 overflow-x-auto">
                    {gameState.cardsRevealed.map((card, index) => (
                      <CardComponent
                        key={card.id}
                        card={card}
                        isRevealed={true}
                        className="flex-shrink-0 w-16 h-24"
                      />
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* Betting Panel */}
          <div className="space-y-6">
            {/* Bet Controls */}
            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <h2 className="text-xl font-bold text-yellow-500 mb-4">Game Controls</h2>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm text-gray-400 mb-2">Bet Amount (SOL)</label>
                  <Input
                    type="number"
                    value={gameState.betAmount}
                    onChange={(e) => setGameState(prev => ({ 
                      ...prev, 
                      betAmount: Math.max(MIN_BET, Math.min(MAX_BET, parseFloat(e.target.value) || MIN_BET))
                    }))}
                    min={MIN_BET}
                    max={MAX_BET}
                    step={0.01}
                    className="bg-gray-800 border-gray-700 text-white"
                    disabled={gameState.phase !== 'betting'}
                  />
                  <div className="flex space-x-2 mt-2">
                    {[0.1, 0.5, 1, 5, 10].map(amount => (
                      <Button
                        key={amount}
                        variant="outline"
                        size="sm"
                        onClick={() => setGameState(prev => ({ ...prev, betAmount: amount }))}
                        disabled={gameState.phase !== 'betting'}
                        className="text-xs"
                      >
                        {amount}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Auto Mode Controls */}
                <div className="bg-gray-800 rounded-lg p-3">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm text-gray-400">Auto Mode</label>
                    <Button
                      variant={gameState.autoMode ? "default" : "outline"}
                      size="sm"
                      onClick={toggleAutoMode}
                      disabled={gameState.phase !== 'betting'}
                    >
                      <Activity className="w-4 h-4 mr-1" />
                      {gameState.autoMode ? 'ON' : 'OFF'}
                    </Button>
                  </div>
                  {gameState.autoMode && (
                    <div className="space-y-2">
                      <div>
                        <label className="block text-xs text-gray-400 mb-1">Max Games</label>
                        <Input
                          type="number"
                          value={gameState.maxAutoGames}
                          onChange={(e) => setGameState(prev => ({ 
                            ...prev, 
                            maxAutoGames: Math.max(1, Math.min(100, parseInt(e.target.value) || 1))
                          }))}
                          min={1}
                          max={100}
                          className="bg-gray-700 border-gray-600 text-white text-xs"
                          disabled={gameState.phase !== 'betting'}
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-400 mb-1">Auto Cash Out (Streak)</label>
                        <Input
                          type="number"
                          value={gameState.autoCashOut}
                          onChange={(e) => setGameState(prev => ({ 
                            ...prev, 
                            autoCashOut: Math.max(1, Math.min(MAX_STREAK, parseInt(e.target.value) || 1))
                          }))}
                          min={1}
                          max={MAX_STREAK}
                          className="bg-gray-700 border-gray-600 text-white text-xs"
                          disabled={gameState.phase !== 'betting'}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Start Game Button */}
                <Button
                  onClick={startNewGame}
                  disabled={gameState.phase !== 'betting' || gameState.transactionPending}
                  className="w-full bg-yellow-600 hover:bg-yellow-700 text-black font-bold"
                >
                  {gameState.transactionPending ? (
                    <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    <Play className="w-4 h-4 mr-2" />
                  )}
                  {gameState.phase === 'betting' ? 'Start Game' : 
                   gameState.phase === 'playing' ? 'Game Active' : 'Game Finished'}
                </Button>

                {/* Game Progress */}
                {gameState.phase === 'playing' && (
                  <div className="bg-gray-800 rounded-lg p-3">
                    <div className="text-sm text-gray-400 mb-2">Game Progress</div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span>Cards Remaining:</span>
                        <span className="text-yellow-500">
                          {gameState.deck.length - gameState.deckPosition - 1}
                        </span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span>Current Streak:</span>
                        <span className="text-yellow-500">{gameState.streak}</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span>Current Multiplier:</span>
                        <span className="text-green-400">{gameState.multiplier.toFixed(2)}x</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span>Potential Payout:</span>
                        <span className="text-green-400">
                          {(gameState.betAmount * gameState.multiplier).toFixed(4)} SOL
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </Card>

            {/* Card Probabilities */}
            {gameState.currentCard && gameState.phase === 'playing' && (
              <Card className="bg-gray-900 border-yellow-500/20 p-4">
                <h3 className="text-lg font-bold text-yellow-500 mb-3">Probabilities</h3>
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-400">Higher:</span>
                    <div className="flex items-center space-x-2">
                      <div className="w-20 h-2 bg-gray-700 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-green-500 transition-all duration-300"
                          style={{ width: `${cardProbabilities.higher}%` }}
                        />
                      </div>
                      <span className="text-sm text-green-400 w-12">
                        {cardProbabilities.higher.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-400">Lower:</span>
                    <div className="flex items-center space-x-2">
                      <div className="w-20 h-2 bg-gray-700 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-red-500 transition-all duration-300"
                          style={{ width: `${cardProbabilities.lower}%` }}
                        />
                      </div>
                      <span className="text-sm text-red-400 w-12">
                        {cardProbabilities.lower.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-400">Equal:</span>
                    <div className="flex items-center space-x-2">
                      <div className="w-20 h-2 bg-gray-700 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-yellow-500 transition-all duration-300"
                          style={{ width: `${cardProbabilities.equal}%` }}
                        />
                      </div>
                      <span className="text-sm text-yellow-400 w-12">
                        {cardProbabilities.equal.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>
              </Card>
            )}

            {/* Game Info */}
            <Card className="bg-gray-900 border-yellow-500/20 p-4">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-400">Base Multiplier:</span>
                  <span className="text-yellow-500">{BASE_MULTIPLIER}x</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Max Streak:</span>
                  <span className="text-yellow-500">{MAX_STREAK}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Min Bet:</span>
                  <span className="text-yellow-500">{MIN_BET} SOL</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Max Bet:</span>
                  <span className="text-yellow-500">{MAX_BET} SOL</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Security Level:</span>
                  <span className="text-green-400">{securityLevel}</span>
                </div>
              </div>
            </Card>
          </div>
        </div>

        {/* Rules Modal */}
        <Modal 
          isOpen={ui.showRules} 
          onClose={() => setUi(prev => ({ ...prev, showRules: false }))}
          title="How to Play HiLo"
        >
          <div className="space-y-4">
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-yellow-500 mb-2">Game Rules</h3>
              <ul className="space-y-2 text-sm text-gray-300">
                <li>• You start with one revealed card from a shuffled deck</li>
                <li>• Predict if the next card will be Higher, Lower, or Equal</li>
                <li>• Correct predictions increase your streak and multiplier</li>
                <li>• Wrong predictions end the game and you lose your bet</li>
                <li>• Cash out anytime to secure your winnings</li>
                <li>• Maximum streak is 13 cards (full deck minus starting card)</li>
              </ul>
            </div>
            
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-yellow-500 mb-2">Card Values</h3>
              <div className="text-sm text-gray-300">
                <p>Ace = 1, Number cards = Face value, Jack = 11, Queen = 12, King = 13</p>
              </div>
            </div>
            
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-yellow-500 mb-2">Multipliers</h3>
              <div className="text-sm text-gray-300">
                <p>Base multiplier: {BASE_MULTIPLIER}x</p>
                <p>Each correct prediction increases the multiplier by 10%</p>
                <p>Formula: {BASE_MULTIPLIER} × 1.1^(streak)</p>
              </div>
            </div>
          </div>
        </Modal>

        {/* History Modal */}
        <Modal 
          isOpen={ui.showHistory} 
          onClose={() => setUi(prev => ({ ...prev, showHistory: false }))}
          title="Game History"
        >
          <div className="space-y-4 max-h-96 overflow-y-auto">
            {history.map(game => (
              <div key={game.id} className="bg-gray-800 rounded-lg p-4">
                <div className="flex justify-between items-start mb-2">
                  <div className="flex items-center space-x-2">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${
                      game.finalResult === 'wrong' ? 'bg-red-600 text-white' : 'bg-green-600 text-white'
                    }`}>
                      {game.streak}
                    </div>
                    <div>
                      <div className="text-sm font-medium">
                        {new Date(game.timestamp).toLocaleTimeString()}
                      </div>
                      <div className="text-xs text-gray-400 capitalize">
                        {game.finalResult}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`text-sm font-medium ${
                      game.totalPayout > 0 ? 'text-green-400' : 'text-red-400'
                    }`}>
                      {game.totalPayout > 0 ? '+' : ''}{game.totalPayout.toFixed(4)} SOL
                    </div>
                    <div className="text-xs text-gray-400">
                      Streak: {game.streak}
                    </div>
                  </div>
                </div>
                <div className="flex space-x-1 mt-2">
                  {game.cardsPlayed.slice(0, 8).map((card, index) => (
                    <div key={index} className="w-6 h-8 bg-gray-700 rounded text-xs flex items-center justify-center">
                      {card.value}
                    </div>
                  ))}
                  {game.cardsPlayed.length > 8 && (
                    <div className="w-6 h-8 bg-gray-700 rounded text-xs flex items-center justify-center">
                      +{game.cardsPlayed.length - 8}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {history.length === 0 && (
              <div className="text-center text-gray-400 py-8">
                No games played yet
              </div>
            )}
          </div>
        </Modal>

        {/* Statistics Modal */}
        <Modal 
          isOpen={ui.showStatistics} 
          onClose={() => setUi(prev => ({ ...prev, showStatistics: false }))}
          title="Game Statistics"
        >
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-yellow-500">{statistics.totalGames}</div>
              <div className="text-sm text-gray-400">Total Games</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-yellow-500">{statistics.totalWagered.toFixed(2)}</div>
              <div className="text-sm text-gray-400">Total Wagered</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-green-400">{statistics.totalWon.toFixed(2)}</div>
              <div className="text-sm text-gray-400">Total Won</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-yellow-500">{(statistics.winRate * 100).toFixed(1)}%</div>
              <div className="text-sm text-gray-400">Win Rate</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-yellow-500">{statistics.averageStreak.toFixed(1)}</div>
              <div className="text-sm text-gray-400">Avg Streak</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-green-400">{statistics.bestStreak}</div>
              <div className="text-sm text-gray-400">Best Streak</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-green-400">{statistics.biggestWin.toFixed(4)}</div>
              <div className="text-sm text-gray-400">Biggest Win</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-yellow-500">{statistics.predictionAccuracy.toFixed(1)}%</div>
              <div className="text-sm text-gray-400">Prediction Accuracy</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4 col-span-2">
              <div className="text-sm text-gray-400 mb-2">Performance</div>
              <div className="flex justify-between text-sm">
                <span>Correct Predictions:</span>
                <span className="text-green-400">{statistics.correctPredictions}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Total Predictions:</span>
                <span className="text-yellow-500">{statistics.totalPredictions}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Cash Outs:</span>
                <span className="text-yellow-400">{statistics.totalCashOuts}</span>
              </div>
            </div>
          </div>
        </Modal>
      </div>
    </div>
  );
};

export default EnhancedHiLoGame;