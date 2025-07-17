import React, { useState, useEffect, useRef } from 'react';
import { TrendingUp, DollarSign, Play, X } from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import Button from '../ui/Button';
import Card from '../ui/Card';

const CrashGame: React.FC = () => {
  const { connected, balance } = useSecureWallet();
  const [betAmount, setBetAmount] = useState(0.1);
  const [multiplier, setMultiplier] = useState(1.00);
  const [gameState, setGameState] = useState<'waiting' | 'flying' | 'crashed'>('waiting');
  const [hasBet, setHasBet] = useState(false);
  const [hasCashedOut, setHasCashedOut] = useState(false);
  const [crashPoint, setCrashPoint] = useState(0);
  const [cashedOutAt, setCashedOutAt] = useState<number | null>(null);
  const [gameResult, setGameResult] = useState<'win' | 'lose' | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const startGame = () => {
    if (!connected || gameState !== 'waiting') return;
    
    setGameState('flying');
    setMultiplier(1.00);
    setHasCashedOut(false);
    setCashedOutAt(null);
    setGameResult(null);
    
    // Generate crash point (1.0 to 10.0, weighted towards lower values)
    const crashMultiplier = Math.random() < 0.5 ? 
      1 + Math.random() * 2 : // 50% chance of 1.0-3.0
      1 + Math.random() * 9;   // 50% chance of 1.0-10.0
    
    setCrashPoint(crashMultiplier);
    
    // Start multiplier animation
    let currentMultiplier = 1.00;
    const startTime = Date.now();
    
    intervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      currentMultiplier = 1 + (elapsed / 1000) * 0.1; // Increase by 0.1 per second
      
      if (currentMultiplier >= crashMultiplier) {
        setMultiplier(crashMultiplier);
        setGameState('crashed');
        
        // Check if player won or lost
        if (hasBet && !hasCashedOut) {
          setGameResult('lose');
          console.log(`Lost ${betAmount.toFixed(4)} SOL`);
        }
        
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
        }
        
        // Reset game after 3 seconds
        setTimeout(() => {
          setGameState('waiting');
          setHasBet(false);
        }, 3000);
      } else {
        setMultiplier(currentMultiplier);
      }
    }, 100);
  };

  const placeBet = () => {
    if (!connected || gameState !== 'waiting') return;
    setHasBet(true);
    startGame();
  };

  const cashOut = () => {
    if (!hasBet || hasCashedOut || gameState !== 'flying') return;
    
    setHasCashedOut(true);
    setCashedOutAt(multiplier);
    setGameResult('win');
    
    const winAmount = betAmount * multiplier;
    console.log(`Won ${winAmount.toFixed(4)} SOL`);
  };

  // Auto-start game when not betting
  useEffect(() => {
    if (gameState === 'waiting' && !hasBet) {
      const autoStartTimer = setTimeout(() => {
        startGame();
      }, 2000);
      return () => clearTimeout(autoStartTimer);
    }
  }, [gameState, hasBet]);

  // Cleanup interval on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, []);

  const getMultiplierColor = () => {
    if (gameState === 'crashed') return 'text-red-400';
    if (multiplier >= 2) return 'text-green-400';
    if (multiplier >= 1.5) return 'text-yellow-400';
    return 'text-white';
  };

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Game Display */}
          <div className="lg:col-span-2">
            <Card className="p-6 h-96">
              <div className="h-full flex flex-col items-center justify-center relative">
                {/* Multiplier Display */}
                <div className={`text-8xl font-bold mb-4 ${getMultiplierColor()}`}>
                  {multiplier.toFixed(2)}x
                </div>
                
                {/* Game Status */}
                <div className="text-center">
                  {gameState === 'waiting' && (
                    <div className="text-gray-400 text-xl">
                      {hasBet ? 'Game starting...' : 'Waiting for next round...'}
                    </div>
                  )}
                  {gameState === 'flying' && (
                    <div className="text-yellow-400 text-xl animate-pulse">
                      🚀 Flying to the moon!
                    </div>
                  )}
                  {gameState === 'crashed' && (
                    <div className="text-red-400 text-xl">
                      💥 Crashed at {crashPoint.toFixed(2)}x
                    </div>
                  )}
                </div>
                
                {/* Result Display */}
                {gameResult && (
                  <div className={`absolute top-4 right-4 px-4 py-2 rounded-lg ${
                    gameResult === 'win' ? 'bg-green-900 text-green-400' : 'bg-red-900 text-red-400'
                  }`}>
                    {gameResult === 'win' ? (
                      <div>
                        <div className="font-bold">YOU WIN!</div>
                        <div className="text-sm">Cashed out at {cashedOutAt?.toFixed(2)}x</div>
                      </div>
                    ) : (
                      <div>
                        <div className="font-bold">YOU LOSE!</div>
                        <div className="text-sm">Crashed at {crashPoint.toFixed(2)}x</div>
                      </div>
                    )}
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
                  max={balance}
                  disabled={gameState !== 'waiting'}
                  className="flex-1 px-3 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white disabled:opacity-50"
                />
                <span className="text-gray-400">SOL</span>
              </div>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => setBetAmount(0.1)}
                  disabled={gameState !== 'waiting'}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  0.1
                </button>
                <button
                  onClick={() => setBetAmount(0.5)}
                  disabled={gameState !== 'waiting'}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  0.5
                </button>
                <button
                  onClick={() => setBetAmount(1.0)}
                  disabled={gameState !== 'waiting'}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  1.0
                </button>
                <button
                  onClick={() => setBetAmount(balance / 2)}
                  disabled={gameState !== 'waiting'}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  Half
                </button>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-4">
              {!hasBet && gameState === 'waiting' && (
                <Button
                  onClick={placeBet}
                  disabled={!connected}
                  className="w-full"
                  icon={<Play className="w-4 h-4" />}
                >
                  {connected ? 'Place Bet' : 'Connect Wallet'}
                </Button>
              )}
              
              {hasBet && gameState === 'flying' && !hasCashedOut && (
                <Button
                  onClick={cashOut}
                  className="w-full bg-green-600 hover:bg-green-700"
                  icon={<DollarSign className="w-4 h-4" />}
                >
                  Cash Out {(betAmount * multiplier).toFixed(4)} SOL
                </Button>
              )}
              
              {hasBet && (gameState === 'crashed' || hasCashedOut) && (
                <div className="text-center text-gray-400">
                  {hasCashedOut ? 'Cashed out successfully!' : 'Better luck next time!'}
                </div>
              )}
            </div>

            {/* Game Stats */}
            <div className="mt-6 space-y-4">
              <div className="flex justify-between">
                <span className="text-gray-400">Current Multiplier</span>
                <span className="text-yellow-400">{multiplier.toFixed(2)}x</span>
              </div>
              {hasBet && (
                <div className="flex justify-between">
                  <span className="text-gray-400">Potential Win</span>
                  <span className="text-green-400">
                    {(betAmount * multiplier).toFixed(4)} SOL
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-400">Game State</span>
                <span className={`capitalize ${
                  gameState === 'flying' ? 'text-yellow-400' :
                  gameState === 'crashed' ? 'text-red-400' :
                  'text-gray-400'
                }`}>
                  {gameState}
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default CrashGame;