import React, { useState } from 'react';
import { Dice1, Dice2, Dice3, Dice4, Dice5, Dice6, Play, RotateCcw } from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import Button from '../ui/Button';
import Card from '../ui/Card';

const DiceGame: React.FC = () => {
  const { connected, balance } = useSecureWallet();
  const [betAmount, setBetAmount] = useState(0.1);
  const [prediction, setPrediction] = useState<'over' | 'under'>('over');
  const [targetNumber, setTargetNumber] = useState(50);
  const [isRolling, setIsRolling] = useState(false);
  const [lastRoll, setLastRoll] = useState<number | null>(null);
  const [gameResult, setGameResult] = useState<'win' | 'lose' | null>(null);

  const getDiceIcon = (number: number) => {
    switch (Math.floor(number / 16.67)) {
      case 0: return <Dice1 className="w-12 h-12 text-yellow-400" />;
      case 1: return <Dice2 className="w-12 h-12 text-yellow-400" />;
      case 2: return <Dice3 className="w-12 h-12 text-yellow-400" />;
      case 3: return <Dice4 className="w-12 h-12 text-yellow-400" />;
      case 4: return <Dice5 className="w-12 h-12 text-yellow-400" />;
      default: return <Dice6 className="w-12 h-12 text-yellow-400" />;
    }
  };

  const calculateMultiplier = () => {
    const chance = prediction === 'over' ? (100 - targetNumber) : targetNumber;
    return (95 / chance).toFixed(2);
  };

  const calculateWinChance = () => {
    return prediction === 'over' ? (100 - targetNumber) : targetNumber;
  };

  const rollDice = async () => {
    if (!connected) return;
    
    setIsRolling(true);
    setGameResult(null);
    
    // Simulate rolling animation
    const rollInterval = setInterval(() => {
      setLastRoll(Math.floor(Math.random() * 100) + 1);
    }, 100);
    
    setTimeout(() => {
      clearInterval(rollInterval);
      
      // Final roll
      const finalRoll = Math.floor(Math.random() * 100) + 1;
      setLastRoll(finalRoll);
      
      // Check win/lose
      const won = (prediction === 'over' && finalRoll > targetNumber) || 
                  (prediction === 'under' && finalRoll < targetNumber);
      
      setGameResult(won ? 'win' : 'lose');
      
      if (won) {
        const multiplier = parseFloat(calculateMultiplier());
        const winAmount = betAmount * multiplier;
        // In a real implementation, this would update the blockchain balance
        console.log(`Won ${winAmount.toFixed(4)} SOL`);
      } else {
        // In a real implementation, this would deduct from blockchain balance
        console.log(`Lost ${betAmount.toFixed(4)} SOL`);
      }
      
      setIsRolling(false);
    }, 2000);
  };

  const resetGame = () => {
    setLastRoll(null);
    setGameResult(null);
  };

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-4xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Game Area */}
          <Card className="p-6">
            <h2 className="text-2xl font-bold text-yellow-400 mb-6">Dice Game</h2>
            
            {/* Dice Display */}
            <div className="flex flex-col items-center mb-8">
              <div className="bg-gray-800 rounded-xl p-8 mb-4">
                {lastRoll !== null ? (
                  <div className="text-center">
                    {getDiceIcon(lastRoll)}
                    <div className="text-4xl font-bold text-yellow-400 mt-4">
                      {lastRoll}
                    </div>
                  </div>
                ) : (
                  <div className="w-12 h-12 bg-gray-600 rounded-lg flex items-center justify-center">
                    <span className="text-gray-400">?</span>
                  </div>
                )}
              </div>
              
              {gameResult && (
                <div className={`text-xl font-bold ${
                  gameResult === 'win' ? 'text-green-400' : 'text-red-400'
                }`}>
                  {gameResult === 'win' ? 'YOU WIN!' : 'YOU LOSE!'}
                </div>
              )}
            </div>

            {/* Target Number Slider */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Target Number: {targetNumber}
              </label>
              <input
                type="range"
                min="1"
                max="99"
                value={targetNumber}
                onChange={(e) => setTargetNumber(parseInt(e.target.value))}
                className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
                style={{
                  background: `linear-gradient(to right, #FFA500 0%, #FFA500 ${targetNumber}%, #374151 ${targetNumber}%, #374151 100%)`
                }}
              />
              <div className="flex justify-between text-xs text-gray-400 mt-1">
                <span>1</span>
                <span>99</span>
              </div>
            </div>

            {/* Prediction Selection */}
            <div className="grid grid-cols-2 gap-4 mb-6">
              <button
                onClick={() => setPrediction('under')}
                className={`p-4 rounded-lg border-2 transition-all ${
                  prediction === 'under'
                    ? 'border-yellow-400 bg-yellow-400/20 text-yellow-400'
                    : 'border-gray-600 hover:border-gray-500'
                }`}
              >
                <div className="text-center">
                  <div className="text-xl font-bold">Under {targetNumber}</div>
                  <div className="text-sm opacity-70">
                    {calculateWinChance()}% chance • {calculateMultiplier()}x
                  </div>
                </div>
              </button>
              <button
                onClick={() => setPrediction('over')}
                className={`p-4 rounded-lg border-2 transition-all ${
                  prediction === 'over'
                    ? 'border-yellow-400 bg-yellow-400/20 text-yellow-400'
                    : 'border-gray-600 hover:border-gray-500'
                }`}
              >
                <div className="text-center">
                  <div className="text-xl font-bold">Over {targetNumber}</div>
                  <div className="text-sm opacity-70">
                    {calculateWinChance()}% chance • {calculateMultiplier()}x
                  </div>
                </div>
              </button>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-4">
              <Button
                onClick={rollDice}
                disabled={!connected || isRolling}
                className="flex-1"
                icon={<Play className="w-4 h-4" />}
              >
                {isRolling ? 'Rolling...' : connected ? 'Roll Dice' : 'Connect Wallet'}
              </Button>
              <Button
                onClick={resetGame}
                variant="secondary"
                disabled={!lastRoll}
                icon={<RotateCcw className="w-4 h-4" />}
              >
                Reset
              </Button>
            </div>
          </Card>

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
                  className="flex-1 px-3 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white"
                />
                <span className="text-gray-400">SOL</span>
              </div>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => setBetAmount(0.1)}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                >
                  0.1
                </button>
                <button
                  onClick={() => setBetAmount(0.5)}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                >
                  0.5
                </button>
                <button
                  onClick={() => setBetAmount(1.0)}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                >
                  1.0
                </button>
                <button
                  onClick={() => setBetAmount(connected ? balance / 2 : 0)}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                >
                  Half
                </button>
                <button
                  onClick={() => setBetAmount(connected ? balance : 0)}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                >
                  Max
                </button>
              </div>
            </div>

            {/* Game Stats */}
            <div className="space-y-4">
              <div className="flex justify-between">
                <span className="text-gray-400">Win Chance</span>
                <span className="text-yellow-400">{calculateWinChance()}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Multiplier</span>
                <span className="text-green-400">{calculateMultiplier()}x</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Potential Win</span>
                <span className="text-green-400">
                  {(betAmount * parseFloat(calculateMultiplier())).toFixed(4)} SOL
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default DiceGame;