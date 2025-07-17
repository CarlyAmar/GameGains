import React, { useState, useEffect, useCallback } from 'react';
import { TrendingUp, TrendingDown, DollarSign, Trophy, Target, RotateCcw, Users, Clock } from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';

interface Card {
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades';
  rank: string;
  value: number;
  color: 'red' | 'black';
}

interface GameRound {
  id: string;
  cards: Card[];
  predictions: ('higher' | 'lower')[];
  betAmounts: number[];
  multipliers: number[];
  totalPayout: number;
  isComplete: boolean;
  timestamp: number;
}

const HiLoGame: React.FC = () => {
  const { connected, publicKey, balance } = useSecureWallet();
  const [betAmount, setBetAmount] = useState<number>(1);
  const [currentRound, setCurrentRound] = useState<GameRound | null>(null);
  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [deck, setDeck] = useState<Card[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [currentMultiplier, setCurrentMultiplier] = useState(1.0);
  const [gameHistory, setGameHistory] = useState<GameRound[]>([]);
  const [stats, setStats] = useState({
    totalGames: 0,
    totalWagered: 0,
    totalWon: 0,
    biggestWin: 0,
    winStreak: 0,
    currentStreak: 0,
    longestRound: 0
  });

  // Create a shuffled deck of cards
  const createDeck = useCallback((): Card[] => {
    const suits: Card['suit'][] = ['hearts', 'diamonds', 'clubs', 'spades'];
    const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
    
    const newDeck: Card[] = [];
    
    suits.forEach(suit => {
      ranks.forEach((rank, index) => {
        newDeck.push({
          suit,
          rank,
          value: values[index],
          color: suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black'
        });
      });
    });
    
    // Shuffle the deck
    for (let i = newDeck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [newDeck[i], newDeck[j]] = [newDeck[j], newDeck[i]];
    }
    
    return newDeck;
  }, []);

  const startNewRound = useCallback(() => {
    if (!connected || betAmount <= 0 || betAmount > balance) return;

    const newDeck = createDeck();
    const newRound: GameRound = {
      id: Date.now().toString(),
      cards: [newDeck[0]], // Start with first card
      predictions: [],
      betAmounts: [betAmount],
      multipliers: [1.0],
      totalPayout: 0,
      isComplete: false,
      timestamp: Date.now()
    };

    setDeck(newDeck);
    setCurrentRound(newRound);
    setCurrentCardIndex(0);
    setCurrentMultiplier(1.0);
    setIsPlaying(true);
    setShowResult(false);
  }, [connected, betAmount, balance, createDeck]);

  const makePrediction = useCallback((prediction: 'higher' | 'lower') => {
    if (!currentRound || !isPlaying || currentCardIndex >= deck.length - 1) return;

    const nextCard = deck[currentCardIndex + 1];
    const currentCard = currentRound.cards[currentCardIndex];
    
    let isCorrect = false;
    if (prediction === 'higher') {
      isCorrect = nextCard.value > currentCard.value;
    } else {
      isCorrect = nextCard.value < currentCard.value;
    }

    // If values are equal, it's a push (neither win nor lose)
    const isPush = nextCard.value === currentCard.value;

    if (isPush) {
      // Push - no change in multiplier, just move to next card
      setCurrentRound(prev => prev ? {
        ...prev,
        cards: [...prev.cards, nextCard],
        predictions: [...prev.predictions, prediction],
        betAmounts: [...prev.betAmounts, 0], // No additional bet on push
        multipliers: [...prev.multipliers, currentMultiplier] // Same multiplier
      } : null);
    } else if (isCorrect) {
      // Correct prediction - increase multiplier
      const newMultiplier = currentMultiplier * 1.5; // 50% increase per correct guess
      setCurrentMultiplier(newMultiplier);
      
      setCurrentRound(prev => prev ? {
        ...prev,
        cards: [...prev.cards, nextCard],
        predictions: [...prev.predictions, prediction],
        betAmounts: [...prev.betAmounts, 0], // No additional bet after first
        multipliers: [...prev.multipliers, newMultiplier]
      } : null);
    } else {
      // Wrong prediction - game over
      endRound(false, nextCard, prediction);
      return;
    }

    setCurrentCardIndex(prev => prev + 1);
    setShowResult(true);

    // Auto-hide result after 2 seconds
    setTimeout(() => {
      setShowResult(false);
    }, 2000);
  }, [currentRound, isPlaying, currentCardIndex, deck, currentMultiplier]);

  const cashOut = useCallback(() => {
    if (!currentRound || !isPlaying) return;
    
    const payout = betAmount * currentMultiplier;
    const updatedRound = {
      ...currentRound,
      totalPayout: payout,
      isComplete: true
    };

    setCurrentRound(updatedRound);
    setGameHistory(prev => [updatedRound, ...prev.slice(0, 19)]);
    
    // Update stats
    setStats(prev => ({
      ...prev,
      totalGames: prev.totalGames + 1,
      totalWagered: prev.totalWagered + betAmount,
      totalWon: prev.totalWon + payout,
      biggestWin: Math.max(prev.biggestWin, payout),
      currentStreak: prev.currentStreak + 1,
      winStreak: Math.max(prev.winStreak, prev.currentStreak + 1),
      longestRound: Math.max(prev.longestRound, currentRound.cards.length)
    }));

    setIsPlaying(false);
  }, [currentRound, isPlaying, betAmount, currentMultiplier]);

  const endRound = useCallback((won: boolean, nextCard: Card, prediction: 'higher' | 'lower') => {
    if (!currentRound) return;

    const payout = won ? betAmount * currentMultiplier : 0;
    const updatedRound = {
      ...currentRound,
      cards: [...currentRound.cards, nextCard],
      predictions: [...currentRound.predictions, prediction],
      betAmounts: [...currentRound.betAmounts, 0],
      multipliers: [...currentRound.multipliers, currentMultiplier],
      totalPayout: payout,
      isComplete: true
    };

    setCurrentRound(updatedRound);
    setGameHistory(prev => [updatedRound, ...prev.slice(0, 19)]);
    
    // Update stats
    setStats(prev => ({
      ...prev,
      totalGames: prev.totalGames + 1,
      totalWagered: prev.totalWagered + betAmount,
      totalWon: prev.totalWon + payout,
      biggestWin: Math.max(prev.biggestWin, payout),
      currentStreak: won ? prev.currentStreak + 1 : 0,
      winStreak: won ? Math.max(prev.winStreak, prev.currentStreak + 1) : prev.winStreak,
      longestRound: Math.max(prev.longestRound, currentRound.cards.length)
    }));

    setIsPlaying(false);
    setShowResult(true);

    // Auto-hide result after 5 seconds
    setTimeout(() => {
      setShowResult(false);
    }, 5000);
  }, [currentRound, betAmount, currentMultiplier]);

  const renderCard = (card: Card | null, isHidden = false) => {
    if (!card || isHidden) {
      return (
        <div className="w-24 h-36 bg-blue-900 border-2 border-blue-700 rounded-lg flex items-center justify-center">
          <div className="text-white text-xs">?</div>
        </div>
      );
    }

    const suitSymbols = {
      hearts: '♥',
      diamonds: '♦',
      clubs: '♣',
      spades: '♠'
    };

    return (
      <div className={`w-24 h-36 bg-white border-2 border-gray-300 rounded-lg flex flex-col items-center justify-center shadow-lg ${card.color === 'red' ? 'text-red-600' : 'text-black'}`}>
        <div className="text-lg font-bold">{card.rank}</div>
        <div className="text-2xl">{suitSymbols[card.suit]}</div>
      </div>
    );
  };

  const getCurrentCard = () => {
    return currentRound?.cards[currentCardIndex] || null;
  };

  const getNextCard = () => {
    return deck[currentCardIndex + 1] || null;
  };

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-[#FFD300] mb-2">HiLo Cards</h1>
          <p className="text-gray-400">Guess if the next card is higher or lower than the current one</p>
        </div>

        {/* Wallet Connection Notice */}
        {!connected && (
          <div className="bg-gray-800 border border-[#FFD300] rounded-lg p-4 mb-6 text-center">
            <p className="text-[#FFD300]">Connect your wallet to start playing</p>
          </div>
        )}

        {/* Game Stats */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-4 mb-8">
          <div className="bg-gray-800 rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-[#FFD300]">{stats.totalGames}</div>
            <div className="text-sm text-gray-400">Total Games</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-[#FFD300]">{stats.totalWagered.toFixed(2)}</div>
            <div className="text-sm text-gray-400">Total Wagered</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-green-400">{stats.totalWon.toFixed(2)}</div>
            <div className="text-sm text-gray-400">Total Won</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-[#FFD300]">{stats.biggestWin.toFixed(2)}</div>
            <div className="text-sm text-gray-400">Biggest Win</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-[#FFD300]">{stats.winStreak}</div>
            <div className="text-sm text-gray-400">Win Streak</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-[#FFD300]">{connected ? balance.toFixed(2) : '0.00'}</div>
            <div className="text-sm text-gray-400">Balance SOL</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Game Area */}
          <div className="lg:col-span-2">
            {/* Cards Display */}
            <div className="bg-gray-800 rounded-lg p-8 mb-6">
              <div className="flex items-center justify-center space-x-8 mb-6">
                {/* Current Card */}
                <div className="text-center">
                  <div className="text-sm text-gray-400 mb-2">Current Card</div>
                  {renderCard(getCurrentCard())}
                  {getCurrentCard() && (
                    <div className="text-sm text-gray-400 mt-2">Value: {getCurrentCard()?.value}</div>
                  )}
                </div>

                {/* VS */}
                <div className="text-4xl font-bold text-[#FFD300]">VS</div>

                {/* Next Card */}
                <div className="text-center">
                  <div className="text-sm text-gray-400 mb-2">Next Card</div>
                  {renderCard(showResult ? getNextCard() : null, !showResult)}
                  {showResult && getNextCard() && (
                    <div className="text-sm text-gray-400 mt-2">Value: {getNextCard()?.value}</div>
                  )}
                </div>
              </div>

              {/* Current Multiplier */}
              {isPlaying && (
                <div className="text-center mb-6">
                  <div className="text-4xl font-bold text-[#FFD300] mb-2">
                    {currentMultiplier.toFixed(2)}x
                  </div>
                  <div className="text-sm text-gray-400">
                    Current Multiplier • Potential Payout: {(betAmount * currentMultiplier).toFixed(2)} SOL
                  </div>
                </div>
              )}

              {/* Game Result */}
              {showResult && currentRound?.isComplete && (
                <div className="text-center mb-6">
                  <div className={`text-2xl font-bold mb-2 ${currentRound.totalPayout > 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {currentRound.totalPayout > 0 ? 
                      `🎉 You Won ${currentRound.totalPayout.toFixed(2)} SOL!` : 
                      '💥 Game Over!'
                    }
                  </div>
                  <div className="text-gray-400">
                    Round lasted {currentRound.cards.length - 1} predictions
                  </div>
                </div>
              )}
            </div>

            {/* Game Controls */}
            <div className="bg-gray-800 rounded-lg p-6">
              {!isPlaying ? (
                // Start Game Controls
                <div>
                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      Bet Amount (SOL)
                    </label>
                    <input
                      type="number"
                      value={betAmount}
                      onChange={(e) => setBetAmount(Number(e.target.value))}
                      min="0.01"
                      step="0.01"
                      max={balance}
                      className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
                      disabled={!connected}
                    />
                    <div className="flex space-x-2 mt-2">
                      <button
                        onClick={() => setBetAmount(balance / 4)}
                        disabled={!connected}
                        className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                      >
                        1/4
                      </button>
                      <button
                        onClick={() => setBetAmount(balance / 2)}
                        disabled={!connected}
                        className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                      >
                        1/2
                      </button>
                      <button
                        onClick={() => setBetAmount(balance)}
                        disabled={!connected}
                        className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                      >
                        Max
                      </button>
                    </div>
                  </div>

                  <button
                    onClick={startNewRound}
                    disabled={!connected || betAmount <= 0 || betAmount > balance}
                    className="w-full bg-[#FFD300] hover:bg-[#FFA500] text-black font-bold py-3 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Start New Round
                  </button>
                </div>
              ) : (
                // Game Action Controls
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <button
                      onClick={() => makePrediction('higher')}
                      disabled={!isPlaying || showResult}
                      className="bg-green-600 hover:bg-green-700 text-white font-bold py-4 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                    >
                      <TrendingUp className="w-5 h-5" />
                      <span>Higher</span>
                    </button>
                    <button
                      onClick={() => makePrediction('lower')}
                      disabled={!isPlaying || showResult}
                      className="bg-red-600 hover:bg-red-700 text-white font-bold py-4 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                    >
                      <TrendingDown className="w-5 h-5" />
                      <span>Lower</span>
                    </button>
                  </div>

                  <button
                    onClick={cashOut}
                    disabled={!isPlaying || showResult || currentMultiplier <= 1}
                    className="w-full bg-[#FFD300] hover:bg-[#FFA500] text-black font-bold py-3 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Cash Out: {(betAmount * currentMultiplier).toFixed(2)} SOL
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Current Round Progress */}
            {isPlaying && currentRound && (
              <div className="bg-gray-800 rounded-lg p-4">
                <h3 className="text-lg font-bold text-[#FFD300] mb-4">Round Progress</h3>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Cards Seen:</span>
                    <span className="text-white">{currentRound.cards.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Correct Predictions:</span>
                    <span className="text-green-400">{currentRound.predictions.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Current Multiplier:</span>
                    <span className="text-[#FFD300]">{currentMultiplier.toFixed(2)}x</span>
                  </div>
                </div>
              </div>
            )}

            {/* Recent Games */}
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-[#FFD300] mb-4">Recent Games</h3>
              <div className="space-y-2">
                {gameHistory.slice(0, 8).map((game, index) => (
                  <div key={game.id} className="flex items-center justify-between p-2 bg-gray-700 rounded">
                    <div className="flex items-center space-x-2">
                      <div className={`w-2 h-2 rounded-full ${game.totalPayout > 0 ? 'bg-green-400' : 'bg-red-400'}`}></div>
                      <span className="text-sm">{game.cards.length - 1} cards</span>
                    </div>
                    {game.totalPayout > 0 ? (
                      <span className="text-green-400 text-sm">+{game.totalPayout.toFixed(2)}</span>
                    ) : (
                      <span className="text-red-400 text-sm">-{game.betAmounts[0].toFixed(2)}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Game Statistics */}
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-[#FFD300] mb-4">Statistics</h3>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-400">Win Rate:</span>
                  <span className="text-white">
                    {stats.totalGames > 0 
                      ? ((gameHistory.filter(g => g.totalPayout > 0).length / stats.totalGames) * 100).toFixed(1) 
                      : '0.0'
                    }%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Profit/Loss:</span>
                  <span className={`font-bold ${stats.totalWon - stats.totalWagered >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {(stats.totalWon - stats.totalWagered).toFixed(2)} SOL
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Longest Round:</span>
                  <span className="text-[#FFD300]">{stats.longestRound} cards</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Current Streak:</span>
                  <span className="text-white">{stats.currentStreak}</span>
                </div>
              </div>
            </div>

            {/* How to Play */}
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-[#FFD300] mb-4">How to Play</h3>
              <div className="space-y-2 text-sm text-gray-300">
                <p>1. Set your bet amount and start a round</p>
                <p>2. Predict if the next card is higher or lower</p>
                <p>3. Each correct guess increases your multiplier by 1.5x</p>
                <p>4. Cash out anytime or risk it for higher multipliers</p>
                <p>5. Wrong guess = game over, equal cards = push</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HiLoGame;