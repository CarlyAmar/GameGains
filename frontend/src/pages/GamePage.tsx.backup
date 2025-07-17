import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Dice1, Minus, Plus, Play, RotateCcw, Zap, Target, Pickaxe, TrendingUp, Users, Spade, Shield, ChevronUp, ChevronDown } from 'lucide-react';
import { useWallet } from '../contexts/WalletContext';
import { useGameSession } from '../hooks/useGameSession';
import { gameService } from '../services/GameService';
import ProvablyFairModal from '../components/ProvablyFairModal';

const GamePage: React.FC = () => {
  const { gameId } = useParams<{ gameId: string }>();
  const { balance, network, isConnected, address, signMessage } = useWallet();
  const { session, loading: sessionLoading, playGame, gameHistory, liveState } = useGameSession(gameId || 'dice');
  
  const [betAmount, setBetAmount] = useState(10);
  const [isPlaying, setIsPlaying] = useState(false);
  const [gameResult, setGameResult] = useState<any>(null);
  const [showProvablyFair, setShowProvablyFair] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gameState, setGameState] = useState<any>({});

  // Dice specific states
  const [rollDirection, setRollDirection] = useState<'over' | 'under'>('under');
  const [targetNumber, setTargetNumber] = useState(49.5);

  // Crash specific states
  const [autoCashout, setAutoCashout] = useState(1.5);
  const [currentMultiplier, setCurrentMultiplier] = useState(1.0);

  // Plinko specific states
  const [riskLevel, setRiskLevel] = useState<'low' | 'medium' | 'high'>('medium');
  const [rows, setRows] = useState(16);

  // Mines specific states
  const [mineCount, setMineCount] = useState(3);
  const [revealedTiles, setRevealedTiles] = useState<number[]>([]);
  const [gameActive, setGameActive] = useState(false);

  // Limbo specific states
  const [targetMultiplier, setTargetMultiplier] = useState(2.00);

  // Wheel specific states
  const [segments, setSegments] = useState(20);
  const [wheelRisk, setWheelRisk] = useState<'low' | 'medium' | 'high'>('medium');

  // HiLo specific states
  const [currentCard, setCurrentCard] = useState<any>(null);
  const [streak, setStreak] = useState(0);

  // Blackjack specific states
  const [playerCards, setPlayerCards] = useState<any[]>([]);
  const [dealerCards, setDealerCards] = useState<any[]>([]);
  const [playerTotal, setPlayerTotal] = useState(0);
  const [dealerTotal, setDealerTotal] = useState(0);

  // Roulette specific states
  const [selectedNumbers, setSelectedNumbers] = useState<number[]>([]);
  const [chipValue, setChipValue] = useState(1);

  const games = {
    dice: { name: 'Dice', icon: <Dice1 className="w-8 h-8" />, description: 'Roll over or under your chosen number' },
    crash: { name: 'Crash', icon: <Zap className="w-8 h-8" />, description: 'Cash out before the multiplier crashes' },
    plinko: { name: 'Plinko', icon: <Target className="w-8 h-8" />, description: 'Drop balls and watch them bounce to victory' },
    mines: { name: 'Mines', icon: <Pickaxe className="w-8 h-8" />, description: 'Find gems while avoiding hidden mines' },
    limbo: { name: 'Limbo', icon: <TrendingUp className="w-8 h-8" />, description: 'Beat the target multiplier to win' },
    wheel: { name: 'Wheel', icon: <RotateCcw className="w-8 h-8" />, description: 'Spin the wheel and hit your sector' },
    hilo: { name: 'HiLo', icon: <Users className="w-8 h-8" />, description: 'Guess if the next card is higher or lower' },
    blackjack: { name: 'Blackjack', icon: <Spade className="w-8 h-8" />, description: 'Beat the dealer without going over 21' },
    roulette: { name: 'Roulette', icon: <RotateCcw className="w-8 h-8" />, description: 'Place your bets on the spinning wheel' },
    poker: { name: 'Poker', icon: <Users className="w-8 h-8" />, description: 'Texas Hold\'em heads-up and multiplayer' }
  };

  const currentGame = games[gameId as keyof typeof games] || games.dice;

  // Game-specific calculations
  const calculateDicePayout = () => {
    const winChance = rollDirection === 'under' ? targetNumber : (100 - targetNumber);
    return betAmount * (99 / winChance);
  };

  const calculateWinChance = () => {
    if (gameId === 'dice') {
      return rollDirection === 'under' ? targetNumber : (100 - targetNumber);
    }
    return 50;
  };

  const calculateMinesMultiplier = () => {
    if (revealedTiles.length === 0) return 1;
    const safeTiles = 25 - mineCount;
    return Math.pow(25 / safeTiles, revealedTiles.length);
  };

  // Game handlers
  const handlePlay = async () => {
    if (!session || !isConnected || !address) {
      setError('Wallet connection and active session required');
      return;
    }
    
    setIsPlaying(true);
    setGameResult(null);
    setError(null);
    
    try {
      const gameMessage = `Play ${gameId} with bet ${betAmount} at ${Date.now()}`;
      const walletSignature = await signMessage(gameMessage);
      
      let result;
      switch (gameId) {
        case 'dice':
          result = await gameService.playDice(session.sessionId, betAmount, rollDirection, targetNumber, walletSignature);
          break;
        case 'crash':
          result = await gameService.joinCrashGame(session.sessionId, betAmount, autoCashout, walletSignature);
          setCurrentMultiplier(1.0);
          break;
        case 'limbo':
          result = await gameService.playLimbo(session.sessionId, betAmount, targetMultiplier, walletSignature);
          break;
        case 'plinko':
          result = await gameService.playPlinko(session.sessionId, betAmount, riskLevel, 1, rows, walletSignature);
          break;
        case 'mines':
          result = await gameService.initializeMines(session.sessionId, betAmount, mineCount, walletSignature);
          setGameActive(true);
          setRevealedTiles([]);
          break;
        case 'wheel':
          result = await gameService.playWheel(session.sessionId, betAmount, segments, wheelRisk, walletSignature);
          break;
        case 'hilo':
          result = await gameService.initializeHilo(session.sessionId, betAmount, walletSignature);
          setCurrentCard(result.result.currentCard);
          break;
        case 'blackjack':
          result = await gameService.initializeBlackjack(session.sessionId, betAmount, walletSignature);
          setPlayerCards(result.result.playerCards);
          setDealerCards(result.result.dealerCards);
          break;
        case 'roulette':
          const bets = selectedNumbers.map(num => ({ type: 'straight', value: num, amount: betAmount }));
          result = await gameService.playRoulette(session.sessionId, bets, walletSignature);
          break;
        default:
          throw new Error('Game not implemented');
      }

      if (result) {
        setGameResult(result);
        setGameState(prev => ({ ...prev, ...result.result }));
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Game failed');
    } finally {
      if (gameId !== 'mines') {
        setIsPlaying(false);
      }
    }
  };

  const handleMineClick = async (index: number) => {
    if (!gameActive || revealedTiles.includes(index) || !session) return;
    
    try {
      const revealMessage = `Reveal tile ${index} in session ${session.sessionId} at ${Date.now()}`;
      const walletSignature = await signMessage(revealMessage);
      const result = await gameService.revealTile(session.sessionId, index, walletSignature);
      
      if (result.result.isMine) {
        setGameActive(false);
        setIsPlaying(false);
      } else {
        setRevealedTiles(prev => [...prev, index]);
      }
      setGameResult(result);
    } catch (error) {
      console.error('Tile reveal failed:', error);
    }
  };

  const handleCashOut = async () => {
    if (!session || !isConnected) return;
    
    try {
      const cashoutMessage = `Cashout ${gameId} session ${session.sessionId} at ${Date.now()}`;
      const walletSignature = await signMessage(cashoutMessage);
      
      let result;
      switch (gameId) {
        case 'crash':
          result = await gameService.cashoutCrash(session.sessionId, currentMultiplier, walletSignature);
          break;
        case 'mines':
          result = await gameService.cashoutMines(session.sessionId, walletSignature);
          setGameActive(false);
          break;
        case 'hilo':
          result = await gameService.cashoutHilo(session.sessionId, walletSignature);
          break;
      }
      
      if (result) {
        setGameResult(result);
        setIsPlaying(false);
      }
    } catch (error) {
      console.error('Cashout failed:', error);
    }
  };

  // Render game-specific UI
  const renderGameInterface = () => {
    switch (gameId) {
      case 'dice':
        return (
          <div className="flex flex-col h-full">
            {/* Dice Display (50%) */}
            <div className="flex-[0.5] flex items-center justify-center bg-gradient-to-br from-gray-900 to-gray-800 rounded-lg mb-4">
              <div className="relative">
                <div className={`w-32 h-32 bg-white rounded-lg shadow-2xl transform transition-transform duration-2000 ${isPlaying ? 'animate-spin' : ''}`}>
                  <div className="absolute inset-2 flex items-center justify-center">
                    <span className="text-4xl font-bold text-gray-800">
                      {gameResult?.result?.roll ? Math.floor(gameResult.result.roll) : '?'}
                    </span>
                  </div>
                </div>
                <div className="absolute -bottom-4 -right-4 w-8 h-8 bg-black opacity-30 rounded-full blur-md"></div>
              </div>
            </div>

            {/* Betting Controls (30%) */}
            <div className="flex-[0.3] bg-gray-800 rounded-lg p-4 mb-4">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Prediction</label>
                  <div className="flex space-x-2 mb-2">
                    <button
                      onClick={() => setRollDirection('under')}
                      className={`flex-1 py-2 px-4 rounded font-semibold transition-colors ${
                        rollDirection === 'under' ? 'bg-green-600 text-white' : 'bg-gray-700 text-gray-300'
                      }`}
                    >
                      Roll Under
                    </button>
                    <button
                      onClick={() => setRollDirection('over')}
                      className={`flex-1 py-2 px-4 rounded font-semibold transition-colors ${
                        rollDirection === 'over' ? 'bg-red-600 text-white' : 'bg-gray-700 text-gray-300'
                      }`}
                    >
                      Roll Over
                    </button>
                  </div>
                  <input
                    type="range"
                    min="2"
                    max="98"
                    value={targetNumber}
                    onChange={(e) => setTargetNumber(parseFloat(e.target.value))}
                    className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
                  />
                  <div className="flex justify-between text-sm text-gray-400 mt-1">
                    <span>Target: {targetNumber}</span>
                    <span>Win Chance: {calculateWinChance().toFixed(1)}%</span>
                    <span>Payout: {(calculateDicePayout() / betAmount).toFixed(2)}x</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Statistics Panel (20%) */}
            <div className="flex-[0.2] bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-semibold text-[#FFD300] mb-2">Statistics</h3>
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div className="text-center">
                  <div className="text-white font-semibold">
                    {gameHistory.filter(g => g.isWin).length}
                  </div>
                  <div className="text-gray-400">Wins</div>
                </div>
                <div className="text-center">
                  <div className="text-white font-semibold">
                    {gameHistory.filter(g => !g.isWin).length}
                  </div>
                  <div className="text-gray-400">Losses</div>
                </div>
                <div className="text-center">
                  <div className="text-white font-semibold">
                    {gameHistory.length > 0 ? ((gameHistory.filter(g => g.isWin).length / gameHistory.length) * 100).toFixed(1) : 0}%
                  </div>
                  <div className="text-gray-400">Win Rate</div>
                </div>
              </div>
            </div>
          </div>
        );

      case 'mines':
        return (
          <div className="flex flex-col h-full">
            {/* Game Grid (60%) */}
            <div className="flex-[0.6] flex items-center justify-center bg-gradient-to-br from-gray-900 to-gray-800 rounded-lg mb-4">
              <div className="grid grid-cols-5 gap-2 p-4">
                {Array.from({ length: 25 }, (_, index) => (
                  <button
                    key={index}
                    onClick={() => handleMineClick(index)}
                    disabled={!gameActive || revealedTiles.includes(index)}
                    className={`w-16 h-16 rounded-lg border-2 transition-all duration-200 ${
                      revealedTiles.includes(index)
                        ? gameResult?.result?.mines?.includes(index)
                          ? 'bg-red-600 border-red-500'
                          : 'bg-green-600 border-green-500'
                        : 'bg-gray-700 border-gray-600 hover:bg-gray-600'
                    }`}
                  >
                    {revealedTiles.includes(index) && (
                      <span className="text-2xl">
                        {gameResult?.result?.mines?.includes(index) ? '💣' : '💎'}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Control Panel (25%) */}
            <div className="flex-[0.25] bg-gray-800 rounded-lg p-4 mb-4">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Mine Count</label>
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => setMineCount(Math.max(1, mineCount - 1))}
                      disabled={gameActive}
                      className="w-8 h-8 bg-gray-700 rounded flex items-center justify-center hover:bg-gray-600 disabled:opacity-50"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="flex-1 text-center font-semibold">{mineCount}</span>
                    <button
                      onClick={() => setMineCount(Math.min(24, mineCount + 1))}
                      disabled={gameActive}
                      className="w-8 h-8 bg-gray-700 rounded flex items-center justify-center hover:bg-gray-600 disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {gameActive && (
                  <button
                    onClick={handleCashOut}
                    className="w-full bg-[#FFD300] text-black py-2 px-4 rounded font-semibold hover:bg-[#FFA500] transition-colors"
                  >
                    Cash Out ({calculateMinesMultiplier().toFixed(2)}x)
                  </button>
                )}
              </div>
            </div>

            {/* Statistics (15%) */}
            <div className="flex-[0.15] bg-gray-800 rounded-lg p-4">
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">{revealedTiles.length}</div>
                  <div className="text-gray-400">Revealed</div>
                </div>
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">{calculateMinesMultiplier().toFixed(2)}x</div>
                  <div className="text-gray-400">Multiplier</div>
                </div>
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">${(betAmount * calculateMinesMultiplier()).toFixed(2)}</div>
                  <div className="text-gray-400">Potential</div>
                </div>
              </div>
            </div>
          </div>
        );

      case 'crash':
        return (
          <div className="flex flex-col h-full">
            {/* Graph Area (55%) */}
            <div className="flex-[0.55] bg-gradient-to-br from-gray-900 to-gray-800 rounded-lg mb-4 p-4">
              <div className="relative w-full h-full">
                <svg className="w-full h-full">
                  <defs>
                    <linearGradient id="crashGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#10b981" />
                      <stop offset="100%" stopColor="#ef4444" />
                    </linearGradient>
                  </defs>
                  <path
                    d={`M 0 ${300} Q ${currentMultiplier * 50} ${300 - (currentMultiplier * 50)} ${500} ${300 - (currentMultiplier * 100)}`}
                    stroke="url(#crashGradient)"
                    strokeWidth="3"
                    fill="none"
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="text-6xl font-bold text-[#FFD300]">
                    {currentMultiplier.toFixed(2)}x
                  </div>
                </div>
              </div>
            </div>

            {/* Multiplier Display (25%) */}
            <div className="flex-[0.25] bg-gray-800 rounded-lg p-4 mb-4">
              <div className="text-center">
                <div className="text-4xl font-bold text-[#FFD300] mb-2">
                  {currentMultiplier.toFixed(2)}x
                </div>
                <div className="text-gray-400">Current Multiplier</div>
                {isPlaying && (
                  <button
                    onClick={handleCashOut}
                    className="mt-4 w-full bg-red-600 text-white py-2 px-4 rounded font-semibold hover:bg-red-700 transition-colors"
                  >
                    Cash Out
                  </button>
                )}
              </div>
            </div>

            {/* Controls (20%) */}
            <div className="flex-[0.2] bg-gray-800 rounded-lg p-4">
              <div className="space-y-2">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1">Auto Cash Out</label>
                  <input
                    type="number"
                    value={autoCashout}
                    onChange={(e) => setAutoCashout(parseFloat(e.target.value) || 1.5)}
                    min="1.01"
                    step="0.01"
                    className="w-full bg-gray-700 text-white px-3 py-2 rounded border border-gray-600 focus:border-[#FFD300] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        );

      case 'plinko':
        return (
          <div className="flex flex-col h-full">
            {/* Plinko Board (70%) */}
            <div className="flex-[0.7] bg-gradient-to-br from-gray-900 to-gray-800 rounded-lg mb-4 p-4">
              <div className="relative w-full h-full flex items-center justify-center">
                <div className="relative" style={{ width: '400px', height: '500px' }}>
                  {/* Pegs */}
                  {Array.from({ length: rows }, (_, row) => (
                    <div key={row} className="absolute flex justify-center" style={{ 
                      top: `${(row + 1) * (500 / (rows + 1))}px`,
                      left: '0',
                      right: '0'
                    }}>
                      {Array.from({ length: row + 3 }, (_, peg) => (
                        <div
                          key={peg}
                          className="w-2 h-2 bg-gray-400 rounded-full mx-4"
                        />
                      ))}
                    </div>
                  ))}
                  
                  {/* Multiplier buckets */}
                  <div className="absolute bottom-0 left-0 right-0 flex">
                    {Array.from({ length: rows + 2 }, (_, bucket) => {
                      const multipliers = {
                        low: [0.2, 0.5, 1, 1.5, 2, 3, 5, 3, 2, 1.5, 1, 0.5, 0.2],
                        medium: [0.2, 0.7, 1.2, 2, 3, 5, 10, 5, 3, 2, 1.2, 0.7, 0.2],
                        high: [0.2, 1, 2, 5, 10, 25, 100, 25, 10, 5, 2, 1, 0.2]
                      };
                      const mult = multipliers[riskLevel][bucket] || 1;
                      return (
                        <div key={bucket} className="flex-1 bg-gray-700 border border-gray-600 text-center py-2">
                          <div className="text-xs text-[#FFD300] font-semibold">{mult}x</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Controls (20%) */}
            <div className="flex-[0.2] bg-gray-800 rounded-lg p-4 mb-4">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Risk Level</label>
                  <div className="flex space-x-2">
                    {(['low', 'medium', 'high'] as const).map((risk) => (
                      <button
                        key={risk}
                        onClick={() => setRiskLevel(risk)}
                        className={`flex-1 py-2 px-4 rounded font-semibold transition-colors ${
                          riskLevel === risk ? 'bg-[#FFD300] text-black' : 'bg-gray-700 text-gray-300'
                        }`}
                      >
                        {risk.charAt(0).toUpperCase() + risk.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Rows: {rows}</label>
                  <input
                    type="range"
                    min="8"
                    max="16"
                    value={rows}
                    onChange={(e) => setRows(parseInt(e.target.value))}
                    className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Multiplier Display (10%) */}
            <div className="flex-[0.1] bg-gray-800 rounded-lg p-4">
              <div className="text-center">
                <div className="text-sm text-gray-400">Expected Multiplier</div>
                <div className="text-lg font-semibold text-[#FFD300]">
                  {riskLevel === 'low' ? '1.5x' : riskLevel === 'medium' ? '3.0x' : '10.0x'}
                </div>
              </div>
            </div>
          </div>
        );

      case 'limbo':
        return (
          <div className="flex flex-col h-full">
            {/* Multiplier Display (40%) */}
            <div className="flex-[0.4] bg-gradient-to-br from-gray-900 to-gray-800 rounded-lg mb-4 flex items-center justify-center">
              <div className="text-center">
                <div className="text-8xl font-bold text-[#FFD300] mb-4">
                  {gameResult?.result?.actualMultiplier?.toFixed(2) || targetMultiplier.toFixed(2)}x
                </div>
                <div className="text-xl text-gray-400">
                  {gameResult ? (gameResult.isWin ? 'WIN!' : 'BUST!') : 'Target Multiplier'}
                </div>
              </div>
            </div>

            {/* Graph Area (35%) */}
            <div className="flex-[0.35] bg-gray-800 rounded-lg mb-4 p-4">
              <div className="w-full h-full bg-gray-900 rounded relative overflow-hidden">
                {/* Matrix background effect */}
                <div className="absolute inset-0 opacity-20">
                  {Array.from({ length: 20 }, (_, i) => (
                    <div
                      key={i}
                      className="absolute text-green-400 text-xs font-mono animate-pulse"
                      style={{
                        left: `${Math.random() * 100}%`,
                        top: `${Math.random() * 100}%`,
                        animationDelay: `${Math.random() * 2}s`
                      }}
                    >
                      {Math.random() > 0.5 ? '1' : '0'}
                    </div>
                  ))}
                </div>
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="text-2xl font-bold text-[#FFD300]">
                    Limbo Graph
                  </div>
                </div>
              </div>
            </div>

            {/* Controls (25%) */}
            <div className="flex-[0.25] bg-gray-800 rounded-lg p-4">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Target Multiplier</label>
                  <input
                    type="number"
                    value={targetMultiplier}
                    onChange={(e) => setTargetMultiplier(parseFloat(e.target.value) || 2.0)}
                    min="1.01"
                    max="1000"
                    step="0.01"
                    className="w-full bg-gray-700 text-white px-3 py-2 rounded border border-gray-600 focus:border-[#FFD300] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div className="text-center">
                    <div className="text-[#FFD300] font-semibold">{(99 / targetMultiplier).toFixed(1)}%</div>
                    <div className="text-gray-400">Win Chance</div>
                  </div>
                  <div className="text-center">
                    <div className="text-[#FFD300] font-semibold">{targetMultiplier.toFixed(2)}x</div>
                    <div className="text-gray-400">Payout</div>
                  </div>
                  <div className="text-center">
                    <div className="text-[#FFD300] font-semibold">1%</div>
                    <div className="text-gray-400">House Edge</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );

      case 'wheel':
        return (
          <div className="flex flex-col h-full">
            {/* Main Wheel (70%) */}
            <div className="flex-[0.7] bg-gradient-to-br from-gray-900 to-gray-800 rounded-lg mb-4 flex items-center justify-center">
              <div className="relative">
                <div className={`w-80 h-80 rounded-full border-8 border-[#FFD300] relative overflow-hidden ${isPlaying ? 'animate-spin' : ''}`}>
                  {Array.from({ length: segments }, (_, i) => {
                    const angle = (360 / segments) * i;
                    const multipliers = [1.2, 1.5, 2, 3, 5, 10, 1.2, 1.5, 2, 3, 5, 10, 1.2, 1.5, 2, 3, 5, 10, 1.2, 1.5];
                    return (
                      <div
                        key={i}
                        className={`absolute w-full h-full ${i % 2 === 0 ? 'bg-red-600' : 'bg-black'}`}
                        style={{
                          transform: `rotate(${angle}deg)`,
                          clipPath: `polygon(50% 50%, 50% 0%, ${50 + 50 * Math.cos((360 / segments) * Math.PI / 180)}% ${50 - 50 * Math.sin((360 / segments) * Math.PI / 180)}%)`
                        }}
                      >
                        <div className="absolute top-4 left-1/2 transform -translate-x-1/2 text-white text-sm font-bold">
                          {multipliers[i]}x
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="absolute top-0 left-1/2 transform -translate-x-1/2 -translate-y-2">
                  <div className="w-0 h-0 border-l-4 border-r-4 border-b-8 border-l-transparent border-r-transparent border-b-[#FFD300]"></div>
                </div>
              </div>
            </div>

            {/* Betting Panel (20%) */}
            <div className="flex-[0.2] bg-gray-800 rounded-lg p-4 mb-4">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Risk Level</label>
                  <div className="flex space-x-2">
                    {(['low', 'medium', 'high'] as const).map((risk) => (
                      <button
                        key={risk}
                        onClick={() => setWheelRisk(risk)}
                        className={`flex-1 py-2 px-4 rounded font-semibold transition-colors ${
                          wheelRisk === risk ? 'bg-[#FFD300] text-black' : 'bg-gray-700 text-gray-300'
                        }`}
                      >
                        {risk.charAt(0).toUpperCase() + risk.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Game Info (10%) */}
            <div className="flex-[0.1] bg-gray-800 rounded-lg p-4">
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">{segments}</div>
                  <div className="text-gray-400">Segments</div>
                </div>
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">1%</div>
                  <div className="text-gray-400">House Edge</div>
                </div>
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">10x</div>
                  <div className="text-gray-400">Max Win</div>
                </div>
              </div>
            </div>
          </div>
        );

      case 'hilo':
        return (
          <div className="flex flex-col h-full">
            {/* Card Display (50%) */}
            <div className="flex-[0.5] bg-gradient-to-br from-gray-900 to-gray-800 rounded-lg mb-4 flex items-center justify-center">
              <div className="flex space-x-8">
                {/* Current Card */}
                <div className="w-32 h-48 bg-white rounded-lg shadow-2xl flex items-center justify-center border-2 border-gray-300">
                  {currentCard ? (
                    <div className="text-center">
                      <div className="text-4xl font-bold text-black">{currentCard.value}</div>
                      <div className="text-2xl">{currentCard.suit}</div>
                    </div>
                  ) : (
                    <div className="text-gray-500">?</div>
                  )}
                </div>
                
                {/* Next Card Placeholder */}
                <div className="w-32 h-48 bg-gray-700 rounded-lg shadow-2xl flex items-center justify-center border-2 border-gray-600 opacity-50">
                  <div className="text-gray-400 text-4xl">?</div>
                </div>
              </div>
            </div>

            {/* Prediction Controls (30%) */}
            <div className="flex-[0.3] bg-gray-800 rounded-lg p-4 mb-4">
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <button
                    onClick={() => handleGameAction('hilo-guess', { guess: 'higher' })}
                    disabled={!currentCard || isPlaying}
                    className="bg-green-600 text-white py-4 px-6 rounded-lg font-semibold hover:bg-green-700 transition-colors disabled:opacity-50 flex items-center justify-center space-x-2"
                  >
                    <ChevronUp className="w-6 h-6" />
                    <span>Higher</span>
                  </button>
                  <button
                    onClick={() => handleGameAction('hilo-guess', { guess: 'lower' })}
                    disabled={!currentCard || isPlaying}
                    className="bg-red-600 text-white py-4 px-6 rounded-lg font-semibold hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center space-x-2"
                  >
                    <ChevronDown className="w-6 h-6" />
                    <span>Lower</span>
                  </button>
                </div>
                {streak > 0 && (
                  <button
                    onClick={handleCashOut}
                    className="w-full bg-[#FFD300] text-black py-2 px-4 rounded font-semibold hover:bg-[#FFA500] transition-colors"
                  >
                    Cash Out ({(Math.pow(1.8, streak)).toFixed(2)}x)
                  </button>
                )}
              </div>
            </div>

            {/* Game Progress (20%) */}
            <div className="flex-[0.2] bg-gray-800 rounded-lg p-4">
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">{streak}</div>
                  <div className="text-gray-400">Streak</div>
                </div>
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">{(Math.pow(1.8, streak)).toFixed(2)}x</div>
                  <div className="text-gray-400">Multiplier</div>
                </div>
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">52</div>
                  <div className="text-gray-400">Cards Left</div>
                </div>
              </div>
            </div>
          </div>
        );

      case 'blackjack':
        return (
          <div className="flex flex-col h-full">
            {/* Primary Game Area (60%) */}
            <div className="flex-[0.6] bg-gradient-to-br from-green-800 to-green-900 rounded-lg mb-4 p-4">
              {/* Dealer Cards */}
              <div className="mb-8">
                <div className="text-center mb-2">
                  <span className="text-white font-semibold">Dealer ({dealerTotal})</span>
                </div>
                <div className="flex justify-center space-x-2">
                  {dealerCards.map((card, index) => (
                    <div key={index} className="w-16 h-24 bg-white rounded border-2 border-gray-300 flex items-center justify-center">
                      <div className="text-center">
                        <div className="text-lg font-bold">{card.value}</div>
                        <div className="text-sm">{card.suit}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Player Cards */}
              <div>
                <div className="text-center mb-2">
                  <span className="text-white font-semibold">Player ({playerTotal})</span>
                </div>
                <div className="flex justify-center space-x-2">
                  {playerCards.map((card, index) => (
                    <div key={index} className="w-16 h-24 bg-white rounded border-2 border-gray-300 flex items-center justify-center">
                      <div className="text-center">
                        <div className="text-lg font-bold">{card.value}</div>
                        <div className="text-sm">{card.suit}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Side Panel (25%) */}
            <div className="flex-[0.25] bg-gray-800 rounded-lg p-4 mb-4">
              <div className="space-y-2">
                <button
                  onClick={() => handleGameAction('blackjack-action', { action: 'hit' })}
                  disabled={!playerCards.length || isPlaying}
                  className="w-full bg-blue-600 text-white py-2 px-4 rounded font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50"
                >
                  Hit
                </button>
                <button
                  onClick={() => handleGameAction('blackjack-action', { action: 'stand' })}
                  disabled={!playerCards.length || isPlaying}
                  className="w-full bg-red-600 text-white py-2 px-4 rounded font-semibold hover:bg-red-700 transition-colors disabled:opacity-50"
                >
                  Stand
                </button>
                <button
                  onClick={() => handleGameAction('blackjack-action', { action: 'double' })}
                  disabled={!playerCards.length || playerCards.length !== 2 || isPlaying}
                  className="w-full bg-yellow-600 text-white py-2 px-4 rounded font-semibold hover:bg-yellow-700 transition-colors disabled:opacity-50"
                >
                  Double
                </button>
              </div>
            </div>

            {/* Footer Controls (15%) */}
            <div className="flex-[0.15] bg-gray-800 rounded-lg p-4">
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">3:2</div>
                  <div className="text-gray-400">Blackjack</div>
                </div>
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">1:1</div>
                  <div className="text-gray-400">Win</div>
                </div>
                <div className="text-center">
                  <div className="text-[#FFD300] font-semibold">0.5%</div>
                  <div className="text-gray-400">House Edge</div>
                </div>
              </div>
            </div>
          </div>
        );

      case 'roulette':
        return (
          <div className="flex flex-col h-full">
            {/* Wheel Area (40%) */}
            <div className="flex-[0.4] bg-gradient-to-br from-gray-900 to-gray-800 rounded-lg mb-4 flex items-center justify-center">
              <div className="relative">
                <div className={`w-64 h-64 rounded-full border-8 border-[#FFD300] relative ${isPlaying ? 'animate-spin' : ''}`}>
                  {/* Roulette wheel segments */}
                  {Array.from({ length: 37 }, (_, i) => {
                    const angle = (360 / 37) * i;
                    const isRed = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36].includes(i);
                    const isBlack = i !== 0 && !isRed;
                    return (
                      <div
                        key={i}
                        className={`absolute w-full h-full ${i === 0 ? 'bg-green-600' : isRed ? 'bg-red-600' : 'bg-black'}`}
                        style={{
                          transform: `rotate(${angle}deg)`,
                          clipPath: `polygon(50% 50%, 50% 0%, ${50 + 50 * Math.cos((360 / 37) * Math.PI / 180)}% ${50 - 50 * Math.sin((360 / 37) * Math.PI / 180)}%)`
                        }}
                      >
                        <div className="absolute top-2 left-1/2 transform -translate-x-1/2 text-white text-xs font-bold">
                          {i}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="absolute top-0 left-1/2 transform -translate-x-1/2 -translate-y-2">
                  <div className="w-0 h-0 border-l-2 border-r-2 border-b-4 border-l-transparent border-r-transparent border-b-white"></div>
                </div>
              </div>
            </div>

            {/* Betting Table (45%) */}
            <div className="flex-[0.45] bg-gray-800 rounded-lg p-4 mb-4">
              <div className="grid grid-cols-12 gap-1 mb-4">
                {/* Numbers 1-36 */}
                {Array.from({ length: 36 }, (_, i) => {
                  const num = i + 1;
                  const isRed = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36].includes(num);
                  return (
                    <button
                      key={num}
                      onClick={() => {
                        if (selectedNumbers.includes(num)) {
                          setSelectedNumbers(prev => prev.filter(n => n !== num));
                        } else {
                          setSelectedNumbers(prev => [...prev, num]);
                        }
                      }}
                      className={`h-8 text-xs font-bold rounded ${
                        selectedNumbers.includes(num)
                          ? 'bg-[#FFD300] text-black'
                          : isRed
                          ? 'bg-red-600 text-white hover:bg-red-700'
                          : 'bg-black text-white hover:bg-gray-800'
                      } transition-colors`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
              
              {/* Outside bets */}
              <div className="grid grid-cols-6 gap-2">
                <button className="bg-red-600 text-white py-2 px-4 rounded text-sm font-semibold hover:bg-red-700 transition-colors">
                  Red
                </button>
                <button className="bg-black text-white py-2 px-4 rounded text-sm font-semibold hover:bg-gray-800 transition-colors">
                  Black
                </button>
                <button className="bg-gray-700 text-white py-2 px-4 rounded text-sm font-semibold hover:bg-gray-600 transition-colors">
                  Even
                </button>
                <button className="bg-gray-700 text-white py-2 px-4 rounded text-sm font-semibold hover:bg-gray-600 transition-colors">
                  Odd
                </button>
                <button className="bg-gray-700 text-white py-2 px-4 rounded text-sm font-semibold hover:bg-gray-600 transition-colors">
                  1-18
                </button>
                <button className="bg-gray-700 text-white py-2 px-4 rounded text-sm font-semibold hover:bg-gray-600 transition-colors">
                  19-36
                </button>
              </div>
            </div>

            {/* Controls Panel (15%) */}
            <div className="flex-[0.15] bg-gray-800 rounded-lg p-4">
              <div className="flex justify-between items-center">
                <div className="flex space-x-2">
                  <button
                    onClick={() => setSelectedNumbers([])}
                    className="bg-gray-700 text-white px-3 py-1 rounded text-sm hover:bg-gray-600 transition-colors"
                  >
                    Clear
                  </button>
                  <button
                    onClick={() => setSelectedNumbers([])}
                    className="bg-gray-700 text-white px-3 py-1 rounded text-sm hover:bg-gray-600 transition-colors"
                  >
                    Undo
                  </button>
                </div>
                <div className="text-sm text-gray-400">
                  Selected: {selectedNumbers.length} numbers
                </div>
              </div>
            </div>
          </div>
        );

      default:
        return (
          <div className="flex items-center justify-center h-full bg-gray-800 rounded-lg">
            <div className="text-center">
              <div className="text-6xl mb-4">{currentGame.icon}</div>
              <h2 className="text-2xl font-bold text-[#FFD300] mb-2">{currentGame.name}</h2>
              <p className="text-gray-400 mb-4">{currentGame.description}</p>
              <p className="text-sm text-gray-500">Game implementation coming soon...</p>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#0C0C0C] text-[#EAEAEA] p-6">
      <div className="max-w-7xl mx-auto">
        {/* Game Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-4">
            <div className="text-[#FFD300]">{currentGame.icon}</div>
            <div>
              <h1 className="text-3xl font-bold text-[#FFD300]">{currentGame.name}</h1>
              <p className="text-gray-400">{currentGame.description}</p>
            </div>
          </div>
          <button
            onClick={() => setShowProvablyFair(true)}
            className="flex items-center space-x-2 text-gray-400 hover:text-[#FFD300] transition-colors"
          >
            <Shield className="w-5 h-5" />
            <span>Provably Fair</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Main Game Area */}
          <div className="lg:col-span-3">
            <div className="h-[600px]">
              {renderGameInterface()}
            </div>
          </div>

          {/* Betting Controls Sidebar */}
          <div className="lg:col-span-1">
            <div className="bg-gray-800 rounded-lg p-6 space-y-6">
              {/* Balance */}
              <div className="text-center">
                <div className="text-sm text-gray-400">Balance</div>
                <div className="text-2xl font-bold text-[#FFD300]">{balance.toFixed(4)} {network}</div>
              </div>

              {/* Bet Amount */}
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Bet Amount</label>
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => setBetAmount(Math.max(0.1, betAmount - 1))}
                    className="w-10 h-10 bg-gray-700 rounded flex items-center justify-center hover:bg-gray-600 transition-colors"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    value={betAmount}
                    onChange={(e) => setBetAmount(parseFloat(e.target.value) || 0)}
                    className="flex-1 bg-gray-700 text-white px-3 py-2 rounded border border-gray-600 focus:border-[#FFD300] focus:outline-none text-center"
                    step="0.1"
                    min="0.1"
                  />
                  <button
                    onClick={() => setBetAmount(betAmount + 1)}
                    className="w-10 h-10 bg-gray-700 rounded flex items-center justify-center hover:bg-gray-600 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                
                {/* Quick bet buttons */}
                <div className="grid grid-cols-4 gap-1 mt-2">
                  {[25, 50, 75, 100].map((percentage) => (
                    <button
                      key={percentage}
                      onClick={() => setBetAmount((balance * percentage) / 100)}
                      className="py-1 px-2 bg-gray-700 text-gray-300 rounded text-xs hover:bg-gray-600 transition-colors"
                    >
                      {percentage}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Play Button */}
              <button
                onClick={handlePlay}
                disabled={!isConnected || isPlaying || (gameId === 'mines' && gameActive)}
                className={`w-full py-3 px-4 rounded-lg font-semibold text-lg transition-colors ${
                  isPlaying
                    ? 'bg-gray-600 text-gray-400 cursor-not-allowed'
                    : 'bg-[#FFD300] text-black hover:bg-[#FFA500]'
                }`}
              >
                {isPlaying ? 'Playing...' : gameId === 'mines' && gameActive ? 'Game Active' : 'PLAY'}
              </button>

              {/* Game Stats */}
              <div className="border-t border-gray-700 pt-4">
                <h3 className="text-lg font-semibold text-[#FFD300] mb-3">Game Stats</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">House Edge:</span>
                    <span className="text-white">1.0%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">RTP:</span>
                    <span className="text-white">99.0%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Max Win:</span>
                    <span className="text-white">10,000x</span>
                  </div>
                </div>
              </div>

              {/* Recent Games */}
              {gameHistory.length > 0 && (
                <div className="border-t border-gray-700 pt-4">
                  <h3 className="text-lg font-semibold text-[#FFD300] mb-3">Recent Games</h3>
                  <div className="space-y-2">
                    {gameHistory.slice(0, 5).map((game, index) => (
                      <div key={index} className="flex justify-between text-sm">
                        <span className={game.isWin ? 'text-green-400' : 'text-red-400'}>
                          {game.isWin ? 'WIN' : 'LOSE'}
                        </span>
                        <span className="text-white">
                          {game.payout > 0 ? '+' : ''}{game.payout.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Error Display */}
              {error && (
                <div className="bg-red-900 bg-opacity-20 border border-red-700 rounded-lg p-3">
                  <p className="text-red-300 text-sm">{error}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ProvablyFairModal
        isOpen={showProvablyFair}
        onClose={() => setShowProvablyFair(false)}
        sessionId={session?.sessionId}
        serverSeedHash={session?.serverSeedHash}
        clientSeed={session?.clientSeed}
        nonce={session?.nonce}
      />
    </div>
  );
};

export default GamePage;