import React, { useState } from 'react';
import { Play, RotateCcw, Spade, Heart, Diamond, Club } from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import Button from '../ui/Button';
import Card from '../ui/Card';

interface PlayingCard {
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades';
  rank: string;
  value: number;
  faceUp: boolean;
}

const SimpleBlackjackGame: React.FC = () => {
  const { connected, balance } = useSecureWallet();
  const [betAmount, setBetAmount] = useState(0.1);
  const [playerHand, setPlayerHand] = useState<PlayingCard[]>([]);
  const [dealerHand, setDealerHand] = useState<PlayingCard[]>([]);
  const [gameState, setGameState] = useState<'betting' | 'playing' | 'dealer' | 'finished'>('betting');
  const [gameResult, setGameResult] = useState<'win' | 'lose' | 'push' | 'blackjack' | null>(null);
  const [canHit, setCanHit] = useState(true);
  const [canDouble, setCanDouble] = useState(true);

  const createDeck = (): PlayingCard[] => {
    const suits: ('hearts' | 'diamonds' | 'clubs' | 'spades')[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const deck: PlayingCard[] = [];
    
    for (const suit of suits) {
      for (const rank of ranks) {
        let value = parseInt(rank);
        if (rank === 'A') value = 11;
        else if (['J', 'Q', 'K'].includes(rank)) value = 10;
        
        deck.push({ suit, rank, value, faceUp: true });
      }
    }
    
    // Shuffle deck
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    
    return deck;
  };

  const calculateHandValue = (hand: PlayingCard[]): number => {
    let value = 0;
    let aces = 0;
    
    for (const card of hand) {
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
  };

  const getSuitIcon = (suit: string, className: string = 'w-4 h-4') => {
    const color = suit === 'hearts' || suit === 'diamonds' ? 'text-red-500' : 'text-gray-800';
    switch (suit) {
      case 'hearts': return <Heart className={`${className} ${color}`} fill="currentColor" />;
      case 'diamonds': return <Diamond className={`${className} ${color}`} fill="currentColor" />;
      case 'clubs': return <Club className={`${className} ${color}`} fill="currentColor" />;
      case 'spades': return <Spade className={`${className} ${color}`} fill="currentColor" />;
      default: return null;
    }
  };

  const dealInitialCards = () => {
    const deck = createDeck();
    const newPlayerHand = [deck[0], deck[2]];
    const newDealerHand = [deck[1], { ...deck[3], faceUp: false }]; // Dealer's second card is face down
    
    setPlayerHand(newPlayerHand);
    setDealerHand(newDealerHand);
    setGameState('playing');
    setGameResult(null);
    setCanHit(true);
    setCanDouble(true);
    
    // Check for blackjack
    const playerValue = calculateHandValue(newPlayerHand);
    const dealerValue = calculateHandValue([newDealerHand[0]]);
    
    if (playerValue === 21) {
      // Player has blackjack
      setGameState('finished');
      setGameResult('blackjack');
      console.log(`Blackjack! Won ${(betAmount * 2.5).toFixed(4)} SOL`);
    }
  };

  const hit = () => {
    if (gameState !== 'playing') return;
    
    const deck = createDeck();
    const newCard = deck[Math.floor(Math.random() * deck.length)];
    const newPlayerHand = [...playerHand, newCard];
    setPlayerHand(newPlayerHand);
    
    const playerValue = calculateHandValue(newPlayerHand);
    
    if (playerValue > 21) {
      setGameState('finished');
      setGameResult('lose');
      console.log(`Busted! Lost ${betAmount.toFixed(4)} SOL`);
    } else if (playerValue === 21) {
      stand();
    }
    
    setCanDouble(false);
  };

  const stand = () => {
    if (gameState !== 'playing') return;
    
    // Flip dealer's hidden card
    const newDealerHand = dealerHand.map(card => ({ ...card, faceUp: true }));
    setDealerHand(newDealerHand);
    setGameState('dealer');
    
    // Dealer logic
    setTimeout(() => {
      dealerPlay(newDealerHand);
    }, 1000);
  };

  const dealerPlay = (currentDealerHand: PlayingCard[]) => {
    let dealerValue = calculateHandValue(currentDealerHand);
    let newDealerHand = [...currentDealerHand];
    
    while (dealerValue < 17) {
      const deck = createDeck();
      const newCard = deck[Math.floor(Math.random() * deck.length)];
      newDealerHand.push(newCard);
      dealerValue = calculateHandValue(newDealerHand);
      setDealerHand([...newDealerHand]);
    }
    
    // Determine winner
    const playerValue = calculateHandValue(playerHand);
    
    if (dealerValue > 21) {
      setGameResult('win');
      console.log(`Dealer busted! Won ${betAmount.toFixed(4)} SOL`);
    } else if (dealerValue > playerValue) {
      setGameResult('lose');
      console.log(`Dealer wins! Lost ${betAmount.toFixed(4)} SOL`);
    } else if (playerValue > dealerValue) {
      setGameResult('win');
      console.log(`Player wins! Won ${betAmount.toFixed(4)} SOL`);
    } else {
      setGameResult('push');
      console.log(`Push! Bet returned`);
    }
    
    setGameState('finished');
  };

  const double = () => {
    if (gameState !== 'playing' || !canDouble) return;
    
    setBetAmount(prev => prev * 2);
    hit();
    if (calculateHandValue(playerHand) <= 21) {
      stand();
    }
  };

  const resetGame = () => {
    setPlayerHand([]);
    setDealerHand([]);
    setGameState('betting');
    setGameResult(null);
    setCanHit(true);
    setCanDouble(true);
    setBetAmount(0.1);
  };

  const renderCard = (card: PlayingCard, index: number) => {
    if (!card.faceUp) {
      return (
        <div
          key={index}
          className="w-16 h-24 bg-yellow-600 border-2 border-yellow-700 rounded-lg flex items-center justify-center shadow-lg"
        >
          <div className="text-yellow-800 font-bold text-lg">?</div>
        </div>
      );
    }
    
    return (
      <div
        key={index}
        className="w-16 h-24 bg-white border-2 border-gray-300 rounded-lg flex flex-col items-center justify-between p-1 shadow-lg"
      >
        <div className="flex items-center space-x-1">
          <span className="text-xs font-bold text-gray-800">{card.rank}</span>
          {getSuitIcon(card.suit, 'w-3 h-3')}
        </div>
        <div className="flex items-center justify-center flex-1">
          {getSuitIcon(card.suit, 'w-6 h-6')}
        </div>
        <div className="flex items-center space-x-1 rotate-180">
          <span className="text-xs font-bold text-gray-800">{card.rank}</span>
          {getSuitIcon(card.suit, 'w-3 h-3')}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-4xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Game Area */}
          <div className="lg:col-span-2">
            <Card className="p-6">
              <h2 className="text-2xl font-bold text-yellow-400 mb-6">Blackjack</h2>
              
              {/* Dealer Hand */}
              <div className="mb-8">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-gray-300">Dealer</h3>
                  <div className="text-lg font-bold text-yellow-400">
                    {gameState === 'betting' || gameState === 'playing' ? 
                      (dealerHand.length > 0 ? calculateHandValue([dealerHand[0]]) : 0) :
                      calculateHandValue(dealerHand)
                    }
                  </div>
                </div>
                <div className="flex space-x-2 min-h-[6rem]">
                  {dealerHand.map(renderCard)}
                </div>
              </div>

              {/* Player Hand */}
              <div className="mb-8">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-gray-300">Player</h3>
                  <div className="text-lg font-bold text-yellow-400">
                    {calculateHandValue(playerHand)}
                  </div>
                </div>
                <div className="flex space-x-2 min-h-[6rem]">
                  {playerHand.map(renderCard)}
                </div>
              </div>

              {/* Game Controls */}
              <div className="space-y-4">
                {gameState === 'betting' && (
                  <Button
                    onClick={dealInitialCards}
                    disabled={!connected}
                    className="w-full"
                    icon={<Play className="w-4 h-4" />}
                  >
                    {connected ? 'Deal Cards' : 'Connect Wallet'}
                  </Button>
                )}
                
                {gameState === 'playing' && (
                  <div className="grid grid-cols-2 gap-4">
                    <Button onClick={hit} disabled={!canHit}>
                      Hit
                    </Button>
                    <Button onClick={stand}>
                      Stand
                    </Button>
                    {canDouble && (
                      <Button onClick={double} className="col-span-2">
                        Double Down
                      </Button>
                    )}
                  </div>
                )}
                
                {gameState === 'finished' && (
                  <div className="text-center">
                    <div className={`text-xl font-bold mb-4 ${
                      gameResult === 'win' || gameResult === 'blackjack' ? 'text-green-400' :
                      gameResult === 'lose' ? 'text-red-400' : 'text-yellow-400'
                    }`}>
                      {gameResult === 'win' && 'YOU WIN!'}
                      {gameResult === 'lose' && 'YOU LOSE!'}
                      {gameResult === 'push' && 'PUSH!'}
                      {gameResult === 'blackjack' && 'BLACKJACK!'}
                    </div>
                    <Button
                      onClick={resetGame}
                      icon={<RotateCcw className="w-4 h-4" />}
                    >
                      Play Again
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Betting Panel */}
          <Card className="p-6">
            <h3 className="text-xl font-bold text-yellow-400 mb-6">Betting</h3>
            
            {/* Balance */}
            <div className="bg-gray-800 rounded-lg p-4 mb-6">
              <div className="text-sm text-gray-400">Balance</div>
              <div className="text-2xl font-bold text-green-400">{connected ? balance.toFixed(4) : '0.0000'} SOL</div>
            </div>

            {/* Bet Amount */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Bet Amount
              </label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  value={betAmount}
                  onChange={(e) => setBetAmount(parseFloat(e.target.value) || 0)}
                  step="0.01"
                  min="0.01"
                  max={connected ? balance : 0}
                  disabled={gameState !== 'betting'}
                  className="flex-1 px-3 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white disabled:opacity-50"
                />
                <span className="text-gray-400">SOL</span>
              </div>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => setBetAmount(0.1)}
                  disabled={gameState !== 'betting'}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  0.1
                </button>
                <button
                  onClick={() => setBetAmount(0.5)}
                  disabled={gameState !== 'betting'}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  0.5
                </button>
                <button
                  onClick={() => setBetAmount(1.0)}
                  disabled={gameState !== 'betting'}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  1.0
                </button>
              </div>
            </div>

            {/* Game Stats */}
            <div className="space-y-4">
              <div className="flex justify-between">
                <span className="text-gray-400">Bet Amount</span>
                <span className="text-yellow-400">{betAmount.toFixed(4)} SOL</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Potential Win</span>
                <span className="text-green-400">{(betAmount * 2).toFixed(4)} SOL</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Blackjack Payout</span>
                <span className="text-green-400">{(betAmount * 2.5).toFixed(4)} SOL</span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default SimpleBlackjackGame;