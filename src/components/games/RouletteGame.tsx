import React, { useState, useEffect, useCallback } from 'react';
import { DollarSign, RotateCcw, Trophy, TrendingUp, Users, Clock, Star, Target } from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';

interface BetType {
  id: string;
  name: string;
  payout: number;
  probability: number;
  color?: string;
  numbers?: number[];
}

interface Bet {
  id: string;
  type: BetType;
  amount: number;
  timestamp: number;
}

interface SpinResult {
  number: number;
  color: 'red' | 'black' | 'green';
  winningBets: string[];
  totalPayout: number;
}

const RouletteGame: React.FC = () => {
  const { connected, publicKey, balance } = useSecureWallet();
  const [betAmount, setBetAmount] = useState<number>(1);
  const [bets, setBets] = useState<Bet[]>([]);
  const [isSpinning, setIsSpinning] = useState(false);
  const [currentNumber, setCurrentNumber] = useState<number | null>(null);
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

  // Roulette numbers and colors (European style)
  const rouletteNumbers = [
    { number: 0, color: 'green' },
    { number: 1, color: 'red' }, { number: 2, color: 'black' }, { number: 3, color: 'red' },
    { number: 4, color: 'black' }, { number: 5, color: 'red' }, { number: 6, color: 'black' },
    { number: 7, color: 'red' }, { number: 8, color: 'black' }, { number: 9, color: 'red' },
    { number: 10, color: 'black' }, { number: 11, color: 'black' }, { number: 12, color: 'red' },
    { number: 13, color: 'black' }, { number: 14, color: 'red' }, { number: 15, color: 'black' },
    { number: 16, color: 'red' }, { number: 17, color: 'black' }, { number: 18, color: 'red' },
    { number: 19, color: 'red' }, { number: 20, color: 'black' }, { number: 21, color: 'red' },
    { number: 22, color: 'black' }, { number: 23, color: 'red' }, { number: 24, color: 'black' },
    { number: 25, color: 'red' }, { number: 26, color: 'black' }, { number: 27, color: 'red' },
    { number: 28, color: 'black' }, { number: 29, color: 'black' }, { number: 30, color: 'red' },
    { number: 31, color: 'black' }, { number: 32, color: 'red' }, { number: 33, color: 'black' },
    { number: 34, color: 'red' }, { number: 35, color: 'black' }, { number: 36, color: 'red' }
  ];

  const betTypes: BetType[] = [
    { id: 'red', name: 'Red', payout: 2, probability: 18/37, color: 'red' },
    { id: 'black', name: 'Black', payout: 2, probability: 18/37, color: 'black' },
    { id: 'even', name: 'Even', payout: 2, probability: 18/37 },
    { id: 'odd', name: 'Odd', payout: 2, probability: 18/37 },
    { id: 'low', name: '1-18', payout: 2, probability: 18/37 },
    { id: 'high', name: '19-36', payout: 2, probability: 18/37 },
    { id: 'first12', name: '1st 12', payout: 3, probability: 12/37 },
    { id: 'second12', name: '2nd 12', payout: 3, probability: 12/37 },
    { id: 'third12', name: '3rd 12', payout: 3, probability: 12/37 },
    { id: 'column1', name: 'Column 1', payout: 3, probability: 12/37 },
    { id: 'column2', name: 'Column 2', payout: 3, probability: 12/37 },
    { id: 'column3', name: 'Column 3', payout: 3, probability: 12/37 },
  ];

  const placeBet = useCallback((betType: BetType) => {
    if (!connected || betAmount <= 0 || betAmount > balance) return;

    const newBet: Bet = {
      id: Date.now().toString(),
      type: betType,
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

    // Simulate spinning animation
    const spinDuration = 3000;
    const spinInterval = setInterval(() => {
      setCurrentNumber(Math.floor(Math.random() * 37));
    }, 100);

    setTimeout(() => {
      clearInterval(spinInterval);
      
      // Generate result
      const resultNumber = Math.floor(Math.random() * 37);
      const resultColor = rouletteNumbers.find(n => n.number === resultNumber)?.color || 'green';
      
      setCurrentNumber(resultNumber);
      
      // Calculate winning bets
      const winningBets: string[] = [];
      let totalPayout = 0;

      bets.forEach(bet => {
        let isWinner = false;
        
        switch (bet.type.id) {
          case 'red':
            isWinner = resultColor === 'red';
            break;
          case 'black':
            isWinner = resultColor === 'black';
            break;
          case 'even':
            isWinner = resultNumber !== 0 && resultNumber % 2 === 0;
            break;
          case 'odd':
            isWinner = resultNumber !== 0 && resultNumber % 2 === 1;
            break;
          case 'low':
            isWinner = resultNumber >= 1 && resultNumber <= 18;
            break;
          case 'high':
            isWinner = resultNumber >= 19 && resultNumber <= 36;
            break;
          case 'first12':
            isWinner = resultNumber >= 1 && resultNumber <= 12;
            break;
          case 'second12':
            isWinner = resultNumber >= 13 && resultNumber <= 24;
            break;
          case 'third12':
            isWinner = resultNumber >= 25 && resultNumber <= 36;
            break;
          case 'column1':
            isWinner = resultNumber > 0 && (resultNumber - 1) % 3 === 0;
            break;
          case 'column2':
            isWinner = resultNumber > 0 && (resultNumber - 2) % 3 === 0;
            break;
          case 'column3':
            isWinner = resultNumber > 0 && (resultNumber - 3) % 3 === 0;
            break;
        }

        if (isWinner) {
          winningBets.push(bet.id);
          totalPayout += bet.amount * bet.type.payout;
        }
      });

      const result: SpinResult = {
        number: resultNumber,
        color: resultColor,
        winningBets,
        totalPayout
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
    }, spinDuration);
  }, [connected, bets, isSpinning]);

  const getNumberColor = (number: number) => {
    const numberData = rouletteNumbers.find(n => n.number === number);
    return numberData?.color || 'green';
  };

  const renderRouletteWheel = () => (
    <div className="relative w-80 h-80 mx-auto mb-8">
      <div className={`w-full h-full rounded-full border-4 border-[#FFD300] bg-gradient-to-br from-gray-800 to-gray-900 flex items-center justify-center transition-transform duration-1000 ${isSpinning ? 'animate-spin' : ''}`}>
        <div className="w-32 h-32 rounded-full bg-gray-700 flex items-center justify-center">
          <div className="text-4xl font-bold text-[#FFD300]">
            {currentNumber !== null ? currentNumber : '?'}
          </div>
        </div>
      </div>
      {currentNumber !== null && (
        <div className={`absolute top-4 left-1/2 transform -translate-x-1/2 w-8 h-8 rounded-full flex items-center justify-center text-white font-bold ${
          getNumberColor(currentNumber) === 'red' ? 'bg-red-500' :
          getNumberColor(currentNumber) === 'black' ? 'bg-black' : 'bg-green-500'
        }`}>
          {currentNumber}
        </div>
      )}
    </div>
  );

  const renderBettingBoard = () => (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
      {betTypes.map(betType => (
        <button
          key={betType.id}
          onClick={() => placeBet(betType)}
          disabled={!connected || betAmount <= 0 || betAmount > balance || isSpinning}
          className={`p-4 rounded-lg border-2 transition-all duration-200 ${
            betType.color === 'red' 
              ? 'bg-red-600 border-red-400 hover:bg-red-500' 
              : betType.color === 'black' 
                ? 'bg-gray-900 border-gray-600 hover:bg-gray-800'
                : 'bg-gray-700 border-gray-500 hover:bg-gray-600'
          } ${!connected || betAmount <= 0 || betAmount > balance || isSpinning ? 'opacity-50 cursor-not-allowed' : 'hover:scale-105'}`}
        >
          <div className="text-white font-bold text-sm">{betType.name}</div>
          <div className="text-[#FFD300] text-xs">{betType.payout}:1</div>
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-[#FFD300] mb-2">Roulette</h1>
          <p className="text-gray-400">Place your bets on the spinning wheel</p>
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
          {/* Roulette Wheel */}
          <div className="lg:col-span-2">
            {renderRouletteWheel()}
            
            {/* Spin Result */}
            {spinResult && (
              <div className="bg-gray-800 rounded-lg p-6 mb-6 text-center">
                <div className="text-2xl font-bold text-[#FFD300] mb-2">
                  Result: {spinResult.number}
                </div>
                <div className={`text-lg font-semibold mb-2 ${
                  spinResult.color === 'red' ? 'text-red-400' :
                  spinResult.color === 'black' ? 'text-white' : 'text-green-400'
                }`}>
                  {spinResult.color.toUpperCase()}
                </div>
                {spinResult.totalPayout > 0 && (
                  <div className="text-green-400 text-xl font-bold">
                    Won: {spinResult.totalPayout.toFixed(2)} SOL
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
                  className="flex-1 bg-[#FFD300] hover:bg-[#FFA500] text-black font-bold py-3 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSpinning ? 'Spinning...' : 'Spin'}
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
                      <span className="text-sm">{bet.type.name}</span>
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
                      <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                        result.color === 'red' ? 'bg-red-500 text-white' :
                        result.color === 'black' ? 'bg-black text-white' : 'bg-green-500 text-white'
                      }`}>
                        {result.number}
                      </div>
                      <span className="text-sm">{result.color}</span>
                    </div>
                    {result.totalPayout > 0 && (
                      <span className="text-green-400 text-sm">+{result.totalPayout.toFixed(2)}</span>
                    )}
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

export default RouletteGame;