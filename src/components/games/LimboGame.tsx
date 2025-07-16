import React, { useState, useEffect, useCallback } from 'react';
import { Target, TrendingUp, DollarSign, Zap, Trophy, BarChart3, Clock, Users } from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';

interface GameResult {
  id: string;
  targetMultiplier: number;
  actualMultiplier: number;
  betAmount: number;
  isWin: boolean;
  payout: number;
  timestamp: number;
}

const LimboGame: React.FC = () => {
  const { connected, publicKey, balance } = useSecureWallet();
  const [betAmount, setBetAmount] = useState<number>(1);
  const [targetMultiplier, setTargetMultiplier] = useState<number>(2.0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentMultiplier, setCurrentMultiplier] = useState<number | null>(null);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  const [gameHistory, setGameHistory] = useState<GameResult[]>([]);
  const [animationPhase, setAnimationPhase] = useState<'idle' | 'climbing' | 'result'>('idle');
  const [stats, setStats] = useState({
    totalGames: 0,
    totalWagered: 0,
    totalWon: 0,
    biggestWin: 0,
    winStreak: 0,
    currentStreak: 0,
    highestMultiplier: 0
  });

  const minMultiplier = 1.01;
  const maxMultiplier = 1000;

  // Calculate win probability and potential payout
  const winProbability = (1 / targetMultiplier) * 100;
  const potentialPayout = betAmount * targetMultiplier;

  const playGame = useCallback(async () => {
    if (!connected || betAmount <= 0 || betAmount > balance || targetMultiplier < minMultiplier) return;

    setIsPlaying(true);
    setGameResult(null);
    setCurrentMultiplier(1.0);
    setAnimationPhase('climbing');

    // Generate the actual multiplier using exponential distribution
    // This creates a realistic crash-style distribution
    const crash = Math.random();
    let actualMultiplier = Math.max(1.0, -Math.log(crash) / 0.04);
    
    // Cap at maximum
    actualMultiplier = Math.min(actualMultiplier, maxMultiplier);

    // Animate the multiplier climbing
    const animationDuration = 2000; // 2 seconds
    const startTime = Date.now();
    const startMultiplier = 1.0;

    const animate = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / animationDuration, 1);
      
      // Exponential easing for realistic climb
      const easedProgress = 1 - Math.exp(-progress * 4);
      const displayMultiplier = startMultiplier + (actualMultiplier - startMultiplier) * easedProgress;
      
      setCurrentMultiplier(displayMultiplier);

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        // Animation complete, show result
        setCurrentMultiplier(actualMultiplier);
        setAnimationPhase('result');
        
        const isWin = actualMultiplier >= targetMultiplier;
        const payout = isWin ? betAmount * targetMultiplier : 0;

        const result: GameResult = {
          id: Date.now().toString(),
          targetMultiplier,
          actualMultiplier,
          betAmount,
          isWin,
          payout,
          timestamp: Date.now()
        };

        setGameResult(result);
        setGameHistory(prev => [result, ...prev.slice(0, 19)]);

        // Update stats
        setStats(prev => ({
          ...prev,
          totalGames: prev.totalGames + 1,
          totalWagered: prev.totalWagered + betAmount,
          totalWon: prev.totalWon + payout,
          biggestWin: Math.max(prev.biggestWin, payout),
          currentStreak: isWin ? prev.currentStreak + 1 : 0,
          winStreak: isWin ? Math.max(prev.winStreak, prev.currentStreak + 1) : prev.winStreak,
          highestMultiplier: Math.max(prev.highestMultiplier, actualMultiplier)
        }));

        setIsPlaying(false);
        
        // Reset to idle after showing result
        setTimeout(() => {
          setAnimationPhase('idle');
          setCurrentMultiplier(null);
        }, 3000);
      }
    };

    requestAnimationFrame(animate);
  }, [connected, betAmount, balance, targetMultiplier]);

  const renderMultiplierDisplay = () => {
    const displayMultiplier = currentMultiplier || targetMultiplier;
    const isActive = animationPhase !== 'idle';
    
    return (
      <div className="text-center mb-8">
        <div className={`text-8xl font-bold mb-4 transition-all duration-300 ${
          animationPhase === 'climbing' ? 'text-yellow-400 animate-pulse' :
          animationPhase === 'result' ? 
            (gameResult?.isWin ? 'text-green-400' : 'text-red-400') :
          'text-[#FFD300]'
        }`}>
          {displayMultiplier.toFixed(2)}x
        </div>
        
        {animationPhase === 'result' && gameResult && (
          <div className={`text-2xl font-bold ${gameResult.isWin ? 'text-green-400' : 'text-red-400'}`}>
            {gameResult.isWin ? 
              `🎉 WIN! You beat ${targetMultiplier}x` : 
              `💥 Crashed at ${gameResult.actualMultiplier.toFixed(2)}x`
            }
          </div>
        )}
        
        {animationPhase === 'idle' && (
          <div className="text-gray-400">
            Target: {targetMultiplier.toFixed(2)}x • Win Chance: {winProbability.toFixed(1)}%
          </div>
        )}
      </div>
    );
  };

  const getMultiplierPresets = () => [1.1, 1.5, 2.0, 3.0, 5.0, 10.0, 25.0, 50.0, 100.0];

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-[#FFD300] mb-2">Limbo</h1>
          <p className="text-gray-400">Set your target multiplier and see if you can beat it</p>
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
            {/* Multiplier Display */}
            <div className="bg-gray-800 rounded-lg p-8 mb-6">
              {renderMultiplierDisplay()}
              
              {/* Progress Bar for Animation */}
              {animationPhase === 'climbing' && (
                <div className="w-full bg-gray-700 rounded-full h-2 mb-4">
                  <div className="bg-[#FFD300] h-2 rounded-full transition-all duration-100 animate-pulse"
                       style={{ width: `${Math.min(100, (currentMultiplier || 1) / targetMultiplier * 100)}%` }}>
                  </div>
                </div>
              )}
            </div>

            {/* Result Display */}
            {gameResult && animationPhase === 'result' && (
              <div className="bg-gray-800 rounded-lg p-6 mb-6 text-center">
                <div className="text-xl font-bold text-[#FFD300] mb-2">Game Result</div>
                <div className="grid grid-cols-2 gap-4 text-center">
                  <div>
                    <div className="text-sm text-gray-400">Target</div>
                    <div className="text-2xl font-bold text-white">{gameResult.targetMultiplier.toFixed(2)}x</div>
                  </div>
                  <div>
                    <div className="text-sm text-gray-400">Actual</div>
                    <div className="text-2xl font-bold text-white">{gameResult.actualMultiplier.toFixed(2)}x</div>
                  </div>
                </div>
                {gameResult.isWin && (
                  <div className="mt-4 text-green-400 text-xl font-bold">
                    Payout: {gameResult.payout.toFixed(2)} SOL
                  </div>
                )}
              </div>
            )}

            {/* Game Controls */}
            <div className="bg-gray-800 rounded-lg p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Bet Amount */}
                <div>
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
                    className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white mb-3"
                    disabled={!connected || isPlaying}
                  />
                  <div className="flex space-x-2">
                    <button
                      onClick={() => setBetAmount(balance / 4)}
                      disabled={!connected || isPlaying}
                      className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                    >
                      1/4
                    </button>
                    <button
                      onClick={() => setBetAmount(balance / 2)}
                      disabled={!connected || isPlaying}
                      className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                    >
                      1/2
                    </button>
                    <button
                      onClick={() => setBetAmount(balance)}
                      disabled={!connected || isPlaying}
                      className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm"
                    >
                      Max
                    </button>
                  </div>
                </div>

                {/* Target Multiplier */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Target Multiplier
                  </label>
                  <input
                    type="number"
                    value={targetMultiplier}
                    onChange={(e) => setTargetMultiplier(Math.max(minMultiplier, Number(e.target.value)))}
                    min={minMultiplier}
                    max={maxMultiplier}
                    step="0.01"
                    className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white mb-3"
                    disabled={!connected || isPlaying}
                  />
                  <div className="grid grid-cols-3 gap-1">
                    {getMultiplierPresets().map(preset => (
                      <button
                        key={preset}
                        onClick={() => setTargetMultiplier(preset)}
                        disabled={!connected || isPlaying}
                        className={`px-2 py-1 rounded text-xs transition-colors ${
                          targetMultiplier === preset 
                            ? 'bg-[#FFD300] text-black' 
                            : 'bg-gray-700 hover:bg-gray-600 text-white'
                        }`}
                      >
                        {preset}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Game Info */}
              <div className="mt-6 p-4 bg-gray-700 rounded-lg">
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <div className="text-sm text-gray-400">Win Chance</div>
                    <div className="text-lg font-bold text-[#FFD300]">{winProbability.toFixed(1)}%</div>
                  </div>
                  <div>
                    <div className="text-sm text-gray-400">Potential Payout</div>
                    <div className="text-lg font-bold text-green-400">{potentialPayout.toFixed(2)} SOL</div>
                  </div>
                  <div>
                    <div className="text-sm text-gray-400">Profit</div>
                    <div className="text-lg font-bold text-white">{(potentialPayout - betAmount).toFixed(2)} SOL</div>
                  </div>
                </div>
              </div>

              {/* Play Button */}
              <button
                onClick={playGame}
                disabled={!connected || betAmount <= 0 || betAmount > balance || targetMultiplier < minMultiplier || isPlaying}
                className="w-full mt-6 bg-[#FFD300] hover:bg-[#FFA500] text-black font-bold py-4 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
              >
                <Target className="w-5 h-5" />
                <span>{isPlaying ? 'Playing...' : 'Play Limbo'}</span>
              </button>
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Recent Games */}
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-[#FFD300] mb-4">Recent Games</h3>
              <div className="space-y-2">
                {gameHistory.slice(0, 10).map((game, index) => (
                  <div key={game.id} className="flex items-center justify-between p-2 bg-gray-700 rounded">
                    <div className="flex items-center space-x-2">
                      <div className={`w-2 h-2 rounded-full ${game.isWin ? 'bg-green-400' : 'bg-red-400'}`}></div>
                      <span className="text-sm">{game.targetMultiplier.toFixed(2)}x</span>
                      <span className="text-xs text-gray-400">vs</span>
                      <span className="text-sm">{game.actualMultiplier.toFixed(2)}x</span>
                    </div>
                    {game.isWin ? (
                      <span className="text-green-400 text-sm">+{game.payout.toFixed(2)}</span>
                    ) : (
                      <span className="text-red-400 text-sm">-{game.betAmount.toFixed(2)}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Statistics */}
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-[#FFD300] mb-4">Statistics</h3>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-400">Win Rate:</span>
                  <span className="text-white">
                    {stats.totalGames > 0 
                      ? ((gameHistory.filter(g => g.isWin).length / stats.totalGames) * 100).toFixed(1) 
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
                  <span className="text-gray-400">Highest Multiplier:</span>
                  <span className="text-[#FFD300]">{stats.highestMultiplier.toFixed(2)}x</span>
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
                <p>1. Set your bet amount</p>
                <p>2. Choose your target multiplier</p>
                <p>3. The game generates a random multiplier</p>
                <p>4. If it reaches your target, you win!</p>
                <p>5. Higher targets = bigger payouts but lower win chance</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LimboGame;