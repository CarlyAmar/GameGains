import React, { useState, useEffect } from 'react';
import { Play, RotateCcw, Settings } from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import Button from '../ui/Button';
import Card from '../ui/Card';

const PlinkoGame: React.FC = () => {
  const { connected, balance } = useSecureWallet();
  const [betAmount, setBetAmount] = useState(0.1);
  const [rows, setRows] = useState(12);
  const [riskLevel, setRiskLevel] = useState<'low' | 'medium' | 'high'>('medium');
  const [isDropping, setIsDropping] = useState(false);
  const [ballPosition, setBallPosition] = useState<number | null>(null);
  const [lastWin, setLastWin] = useState<number | null>(null);
  const [gameResult, setGameResult] = useState<'win' | 'lose' | null>(null);

  // Multipliers for different risk levels and rows
  const multipliers = {
    low: {
      12: [5.6, 2.1, 1.1, 1.0, 0.5, 0.3, 0.5, 1.0, 1.1, 2.1, 5.6]
    },
    medium: {
      12: [13.0, 3.0, 1.3, 0.7, 0.4, 0.2, 0.2, 0.4, 0.7, 1.3, 3.0, 13.0]
    },
    high: {
      12: [29.0, 4.0, 1.5, 0.5, 0.2, 0.1, 0.1, 0.2, 0.5, 1.5, 4.0, 29.0]
    }
  };

  const currentMultipliers = multipliers[riskLevel][rows];

  const dropBall = async () => {
    if (!connected || isDropping) return;
    
    setIsDropping(true);
    setGameResult(null);
    setLastWin(null);
    setBallPosition(null);
    
    // Simulate ball path
    let path = [];
    let position = Math.floor(rows / 2); // Start from middle
    
    for (let i = 0; i < rows; i++) {
      // Random direction: left (-1) or right (+1)
      const direction = Math.random() < 0.5 ? -1 : 1;
      position += direction;
      
      // Keep within bounds
      position = Math.max(0, Math.min(position, rows));
      path.push(position);
    }
    
    // Animate ball drop
    for (let i = 0; i < path.length; i++) {
      await new Promise(resolve => setTimeout(resolve, 300));
      setBallPosition(path[i]);
    }
    
    // Final position determines multiplier
    const finalPosition = path[path.length - 1];
    const multiplier = currentMultipliers[finalPosition] || 0;
    const winAmount = betAmount * multiplier;
    
    setLastWin(winAmount);
    setGameResult(multiplier > 0.5 ? 'win' : 'lose');
    
    if (multiplier > 0.5) {
      console.log(`Won ${winAmount.toFixed(4)} SOL`);
    } else {
      console.log(`Lost ${betAmount.toFixed(4)} SOL`);
    }
    
    setIsDropping(false);
  };

  const resetGame = () => {
    setBallPosition(null);
    setLastWin(null);
    setGameResult(null);
  };

  const getMultiplierColor = (multiplier: number) => {
    if (multiplier >= 10) return 'text-red-400';
    if (multiplier >= 3) return 'text-orange-400';
    if (multiplier >= 1) return 'text-yellow-400';
    if (multiplier >= 0.5) return 'text-green-400';
    return 'text-gray-400';
  };

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Game Display */}
          <div className="lg:col-span-2">
            <Card className="p-6">
              <h2 className="text-2xl font-bold text-yellow-400 mb-6">Plinko</h2>
              
              {/* Plinko Board */}
              <div className="bg-gray-900 rounded-xl p-6 mb-4">
                <div className="relative">
                  {/* Pegs */}
                  <div className="space-y-8">
                    {Array.from({ length: rows }, (_, rowIndex) => (
                      <div key={rowIndex} className="flex justify-center space-x-4">
                        {Array.from({ length: rowIndex + 3 }, (_, pegIndex) => (
                          <div
                            key={pegIndex}
                            className="w-2 h-2 bg-yellow-400 rounded-full"
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                  
                  {/* Ball */}
                  {ballPosition !== null && (
                    <div
                      className="absolute w-3 h-3 bg-white rounded-full animate-bounce"
                      style={{
                        left: `${50 + (ballPosition - rows / 2) * 4}%`,
                        top: `${(ballPosition / rows) * 100}%`,
                        transform: 'translate(-50%, -50%)'
                      }}
                    />
                  )}
                </div>
              </div>
              
              {/* Multiplier Slots */}
              <div className="grid grid-cols-11 gap-1 lg:grid-cols-12">
                {currentMultipliers.map((multiplier, index) => (
                  <div
                    key={index}
                    className={`
                      p-2 rounded text-center font-bold text-sm
                      ${ballPosition === index ? 'bg-yellow-400 text-black' : 'bg-gray-800'}
                      ${getMultiplierColor(multiplier)}
                    `}
                  >
                    {multiplier.toFixed(1)}x
                  </div>
                ))}
              </div>
              
              {/* Result Display */}
              {gameResult && (
                <div className={`mt-4 p-4 rounded-lg text-center ${
                  gameResult === 'win' ? 'bg-green-900 text-green-400' : 'bg-red-900 text-red-400'
                }`}>
                  {gameResult === 'win' ? (
                    <div>
                      <div className="text-lg font-bold">YOU WIN!</div>
                      <div>Won {lastWin?.toFixed(4)} SOL</div>
                    </div>
                  ) : (
                    <div>
                      <div className="text-lg font-bold">YOU LOSE!</div>
                      <div>Lost {betAmount.toFixed(4)} SOL</div>
                    </div>
                  )}
                </div>
              )}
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
                  disabled={isDropping}
                  className="flex-1 px-3 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white disabled:opacity-50"
                />
                <span className="text-gray-400">SOL</span>
              </div>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => setBetAmount(0.1)}
                  disabled={isDropping}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  0.1
                </button>
                <button
                  onClick={() => setBetAmount(0.5)}
                  disabled={isDropping}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  0.5
                </button>
                <button
                  onClick={() => setBetAmount(1.0)}
                  disabled={isDropping}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  1.0
                </button>
              </div>
            </div>

            {/* Risk Level */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Risk Level
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['low', 'medium', 'high'] as const).map((level) => (
                  <button
                    key={level}
                    onClick={() => setRiskLevel(level)}
                    disabled={isDropping}
                    className={`
                      px-3 py-2 rounded capitalize font-medium transition-all
                      ${riskLevel === level
                        ? 'bg-yellow-400 text-black'
                        : 'bg-gray-700 hover:bg-gray-600'
                      }
                      disabled:opacity-50
                    `}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-4">
              <Button
                onClick={dropBall}
                disabled={!connected || isDropping}
                className="w-full"
                icon={<Play className="w-4 h-4" />}
              >
                {isDropping ? 'Dropping...' : connected ? 'Drop Ball' : 'Connect Wallet'}
              </Button>
              
              <Button
                onClick={resetGame}
                variant="secondary"
                disabled={!ballPosition}
                className="w-full"
                icon={<RotateCcw className="w-4 h-4" />}
              >
                Reset
              </Button>
            </div>

            {/* Game Stats */}
            <div className="mt-6 space-y-4">
              <div className="flex justify-between">
                <span className="text-gray-400">Risk Level</span>
                <span className="text-yellow-400 capitalize">{riskLevel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Rows</span>
                <span className="text-white">{rows}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Max Multiplier</span>
                <span className="text-red-400">{Math.max(...currentMultipliers).toFixed(1)}x</span>
              </div>
              {lastWin !== null && (
                <div className="flex justify-between">
                  <span className="text-gray-400">Last Win</span>
                  <span className="text-green-400">{lastWin.toFixed(4)} SOL</span>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default PlinkoGame;