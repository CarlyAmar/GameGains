import React, { useState, useEffect, useCallback } from 'react';
import { RotateCcw, Trophy, Target, Zap, DollarSign, TrendingUp, Users, Clock } from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';

interface WheelSegment {
  id: string;
  label: string;
  multiplier: number;
  color: string;
  probability: number;
}

interface Bet {
  id: string;
  segment: WheelSegment;
  amount: number;
  timestamp: number;
}

interface SpinResult {
  segment: WheelSegment;
  winningBets: string[];
  totalPayout: number;
  angle: number;
}

const WheelGame: React.FC = () => {
  const { connected, publicKey, balance } = useSecureWallet();
  const [betAmount, setBetAmount] = useState<number>(1);
  const [bets, setBets] = useState<Bet[]>([]);
  const [isSpinning, setIsSpinning] = useState(false);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [spinResult, setSpinResult] = useState<SpinResult | null>(null);
  const [gameHistory, setGameHistory] = useState<SpinResult[]>([]);
  const [stats, setStats] = useState({
    totalSpins: 0,
    totalWagered: 0,
    totalWon: 0,
    biggestWin: 0,
    winStreak: 0,
    currentStreak: 0
  });

  // Wheel segments with different multipliers and probabilities
  const wheelSegments: WheelSegment[] = [
    { id: '1', label: '1x', multiplier: 1, color: '#FF6B6B', probability: 0.3 },
    { id: '2', label: '2x', multiplier: 2, color: '#4ECDC4', probability: 0.25 },
    { id: '3', label: '3x', multiplier: 3, color: '#45B7D1', probability: 0.2 },
    { id: '4', label: '5x', multiplier: 5, color: '#96CEB4', probability: 0.12 },
    { id: '5', label: '10x', multiplier: 10, color: '#FFEAA7', probability: 0.08 },
    { id: '6', label: '20x', multiplier: 20, color: '#DDA0DD', probability: 0.03 },
    { id: '7', label: '50x', multiplier: 50, color: '#FFD700', probability: 0.015 },
    { id: '8', label: '100x', multiplier: 100, color: '#FF69B4', probability: 0.005 }
  ];

  const placeBet = useCallback((segment: WheelSegment) => {
    if (!connected || betAmount <= 0 || betAmount > balance) return;

    const newBet: Bet = {
      id: Date.now().toString(),
      segment,
      amount: betAmount,
      timestamp: Date.now()
    };

    setBets(prev => [...prev, newBet]);
  }, [connected, betAmount, balance]);

  const clearBets = useCallback(() => {
    setBets([]);
  }, []);

  const spin = useCallback(async () => {
    if (!connected || bets.length === 0 || isSpinning) return;

    setIsSpinning(true);
    setSpinResult(null);

    // Generate weighted random result
    const random = Math.random();
    let cumulativeProbability = 0;
    let resultSegment = wheelSegments[0];

    for (const segment of wheelSegments) {
      cumulativeProbability += segment.probability;
      if (random <= cumulativeProbability) {
        resultSegment = segment;
        break;
      }
    }

    // Calculate spin animation
    const segmentIndex = wheelSegments.findIndex(s => s.id === resultSegment.id);
    const segmentAngle = 360 / wheelSegments.length;
    const targetAngle = segmentIndex * segmentAngle;
    const spins = 5 + Math.random() * 3; // 5-8 full rotations
    const finalRotation = spins * 360 + (360 - targetAngle); // Stop at the winning segment

    setWheelRotation(prev => prev + finalRotation);

    // Wait for animation to complete
    setTimeout(() => {
      // Calculate winning bets
      const winningBets: string[] = [];
      let totalPayout = 0;

      bets.forEach(bet => {
        if (bet.segment.id === resultSegment.id) {
          winningBets.push(bet.id);
          totalPayout += bet.amount * bet.segment.multiplier;
        }
      });

      const result: SpinResult = {
        segment: resultSegment,
        winningBets,
        totalPayout,
        angle: finalRotation
      };

      setSpinResult(result);
      setGameHistory(prev => [result, ...prev.slice(0, 19)]);
      
      // Update stats
      const totalBetAmount = bets.reduce((sum, bet) => sum + bet.amount, 0);
      setStats(prev => ({
        ...prev,
        totalSpins: prev.totalSpins + 1,
        totalWagered: prev.totalWagered + totalBetAmount,
        totalWon: prev.totalWon + totalPayout,
        biggestWin: Math.max(prev.biggestWin, totalPayout),
        currentStreak: totalPayout > 0 ? prev.currentStreak + 1 : 0,
        winStreak: totalPayout > 0 ? Math.max(prev.winStreak, prev.currentStreak + 1) : prev.winStreak
      }));

      setBets([]);
      setIsSpinning(false);
    }, 4000); // 4 second spin animation
  }, [connected, bets, isSpinning, wheelSegments]);

  const renderWheel = () => {
    const segmentAngle = 360 / wheelSegments.length;
    
    return (
      <div className="relative w-80 h-80 mx-auto mb-8">
        {/* Wheel Container */}
        <div className="relative w-full h-full">
          {/* Pointer */}
          <div className="absolute top-0 left-1/2 transform -translate-x-1/2 z-10">
            <div className="w-0 h-0 border-l-4 border-r-4 border-b-8 border-l-transparent border-r-transparent border-b-[#FFD300]"></div>
          </div>
          
          {/* Wheel */}
          <div 
            className="w-full h-full rounded-full border-4 border-[#FFD300] overflow-hidden transition-transform duration-4000 ease-out"
            style={{ transform: `rotate(${wheelRotation}deg)` }}
          >
            <svg viewBox="0 0 200 200" className="w-full h-full">
              {wheelSegments.map((segment, index) => {
                const startAngle = index * segmentAngle;
                const endAngle = (index + 1) * segmentAngle;
                const startAngleRad = (startAngle - 90) * (Math.PI / 180);
                const endAngleRad = (endAngle - 90) * (Math.PI / 180);
                
                const x1 = 100 + 90 * Math.cos(startAngleRad);
                const y1 = 100 + 90 * Math.sin(startAngleRad);
                const x2 = 100 + 90 * Math.cos(endAngleRad);
                const y2 = 100 + 90 * Math.sin(endAngleRad);
                
                const largeArcFlag = segmentAngle > 180 ? 1 : 0;
                
                const pathData = [
                  `M 100 100`,
                  `L ${x1} ${y1}`,
                  `A 90 90 0 ${largeArcFlag} 1 ${x2} ${y2}`,
                  'Z'
                ].join(' ');
                
                const textAngle = startAngle + segmentAngle / 2;
                const textAngleRad = (textAngle - 90) * (Math.PI / 180);
                const textX = 100 + 60 * Math.cos(textAngleRad);
                const textY = 100 + 60 * Math.sin(textAngleRad);
                
                return (
                  <g key={segment.id}>
                    <path
                      d={pathData}
                      fill={segment.color}
                      stroke="#000"
                      strokeWidth="1"
                    />
                    <text
                      x={textX}
                      y={textY}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="white"
                      fontSize="12"
                      fontWeight="bold"
                      transform={`rotate(${textAngle}, ${textX}, ${textY})`}
                    >
                      {segment.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>
    );
  };

  const renderBettingBoard = () => (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
      {wheelSegments.map(segment => (
        <button
          key={segment.id}
          onClick={() => placeBet(segment)}
          disabled={!connected || betAmount <= 0 || betAmount > balance || isSpinning}
          className="p-4 rounded-lg border-2 transition-all duration-200 hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
          style={{ 
            backgroundColor: segment.color + '20', 
            borderColor: segment.color,
            color: 'white'
          }}
        >
          <div className="text-2xl font-bold mb-1">{segment.label}</div>
          <div className="text-sm opacity-75">{(segment.probability * 100).toFixed(1)}%</div>
          <div className="text-xs text-[#FFD300] mt-1">
            Bets: {bets.filter(bet => bet.segment.id === segment.id).length}
          </div>
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-[#FFD300] mb-2">Wheel of Fortune</h1>
          <p className="text-gray-400">Spin the wheel and hit your sector for massive multipliers</p>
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
            <div className="text-2xl font-bold text-[#FFD300]">{stats.totalSpins}</div>
            <div className="text-sm text-gray-400">Total Spins</div>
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
          {/* Wheel */}
          <div className="lg:col-span-2">
            {renderWheel()}
            
            {/* Spin Result */}
            {spinResult && (
              <div className="bg-gray-800 rounded-lg p-6 mb-6 text-center">
                <div className="text-2xl font-bold text-[#FFD300] mb-2">
                  Result: {spinResult.segment.label}
                </div>
                {spinResult.totalPayout > 0 ? (
                  <div className="text-green-400 text-xl font-bold">
                    🎉 Won: {spinResult.totalPayout.toFixed(2)} SOL
                  </div>
                ) : (
                  <div className="text-red-400 text-lg">
                    Better luck next time!
                  </div>
                )}
              </div>
            )}

            {/* Betting Board */}
            {renderBettingBoard()}

            {/* Bet Controls */}
            <div className="bg-gray-800 rounded-lg p-6">
              <div className="flex items-center space-x-4 mb-4">
                <div className="flex-1">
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
                    disabled={!connected || isSpinning}
                  />
                </div>
                <div className="flex space-x-2">
                  <button
                    onClick={() => setBetAmount(balance / 4)}
                    disabled={!connected || isSpinning}
                    className="px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg text-sm"
                  >
                    1/4
                  </button>
                  <button
                    onClick={() => setBetAmount(balance / 2)}
                    disabled={!connected || isSpinning}
                    className="px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg text-sm"
                  >
                    1/2
                  </button>
                  <button
                    onClick={() => setBetAmount(balance)}
                    disabled={!connected || isSpinning}
                    className="px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg text-sm"
                  >
                    Max
                  </button>
                </div>
              </div>

              <div className="flex space-x-4">
                <button
                  onClick={spin}
                  disabled={!connected || bets.length === 0 || isSpinning}
                  className="flex-1 bg-[#FFD300] hover:bg-[#FFA500] text-black font-bold py-3 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                >
                  <RotateCcw className={`w-5 h-5 ${isSpinning ? 'animate-spin' : ''}`} />
                  <span>{isSpinning ? 'Spinning...' : 'Spin Wheel'}</span>
                </button>
                <button
                  onClick={clearBets}
                  disabled={!connected || bets.length === 0 || isSpinning}
                  className="px-6 py-3 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Clear Bets
                </button>
              </div>
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Current Bets */}
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-[#FFD300] mb-4">Current Bets</h3>
              {bets.length === 0 ? (
                <p className="text-gray-400">No bets placed</p>
              ) : (
                <div className="space-y-2">
                  {bets.map(bet => (
                    <div key={bet.id} className="flex justify-between items-center p-2 bg-gray-700 rounded">
                      <span className="text-sm">{bet.segment.label}</span>
                      <span className="text-[#FFD300] font-bold">{bet.amount.toFixed(2)} SOL</span>
                    </div>
                  ))}
                  <div className="border-t border-gray-600 pt-2 mt-2">
                    <div className="flex justify-between items-center font-bold">
                      <span>Total:</span>
                      <span className="text-[#FFD300]">{bets.reduce((sum, bet) => sum + bet.amount, 0).toFixed(2)} SOL</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Recent Results */}
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-[#FFD300] mb-4">Recent Results</h3>
              <div className="space-y-1">
                {gameHistory.slice(0, 10).map((result, index) => (
                  <div key={index} className="flex items-center justify-between p-2 bg-gray-700 rounded">
                    <div className="flex items-center space-x-2">
                      <div 
                        className="w-6 h-6 rounded flex items-center justify-center text-xs font-bold text-white"
                        style={{ backgroundColor: result.segment.color }}
                      >
                        {result.segment.multiplier}x
                      </div>
                      <span className="text-sm">{result.segment.label}</span>
                    </div>
                    {result.totalPayout > 0 && (
                      <span className="text-green-400 text-sm">+{result.totalPayout.toFixed(2)}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Segment Probabilities */}
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-[#FFD300] mb-4">Probabilities</h3>
              <div className="space-y-2">
                {wheelSegments.map(segment => (
                  <div key={segment.id} className="flex items-center justify-between p-2 bg-gray-700 rounded">
                    <div className="flex items-center space-x-2">
                      <div 
                        className="w-4 h-4 rounded"
                        style={{ backgroundColor: segment.color }}
                      ></div>
                      <span className="text-sm">{segment.label}</span>
                    </div>
                    <span className="text-xs text-gray-400">{(segment.probability * 100).toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WheelGame;