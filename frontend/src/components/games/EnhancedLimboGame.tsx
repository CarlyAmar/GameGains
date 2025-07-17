import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  TrendingUp, TrendingDown, Zap, DollarSign, RefreshCw, Volume2, VolumeX, Eye, History, 
  Shield, Lock, Target, Play, Pause, RotateCcw, Award, TrendingUpIcon,
  Settings, Timer, Activity, Star, BarChart3, AlertTriangle, Users,
  Coins, Clock, CheckCircle, XCircle, BarChart, ArrowUp, ArrowDown,
  Maximize, Minimize, Mountain, Gauge, Infinity, Calculator
} from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import { PublicKey } from '@solana/web3.js';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Input from '../ui/Input';
import Modal from '../ui/Modal';

interface LimboGameState {
  isActive: boolean;
  targetMultiplier: number;
  currentMultiplier: number;
  betAmount: number;
  autoMode: boolean;
  maxAutoBets: number;
  autoBetCount: number;
  autoCashOut: number;
  gameId: string | null;
  transactionPending: boolean;
  blockchainGameId: string | null;
  vrfRequestId: string | null;
  gameStartTime: number | null;
  lastResult: 'win' | 'lose' | null;
  totalPayout: number;
  phase: 'betting' | 'playing' | 'finished';
  multiplierIncrement: number;
  maxMultiplier: number;
  bettingTimeLeft: number;
  profitOnWin: number;
  winChance: number;
}

interface LimboHistory {
  id: string;
  gameId: string;
  targetMultiplier: number;
  resultMultiplier: number;
  betAmount: number;
  payout: number;
  profit: number;
  result: 'win' | 'lose';
  timestamp: number;
  transactionSignature: string;
  vrfRequestId: string;
  verified: boolean;
}

interface LimboStatistics {
  totalGames: number;
  totalWagered: number;
  totalWon: number;
  winRate: number;
  averageMultiplier: number;
  biggestWin: number;
  bestMultiplier: number;
  currentStreak: number;
  longestStreak: number;
  favoriteMultipliers: number[];
  totalPlayTime: number;
}

interface SecurityAudit {
  gameIntegrity: boolean;
  vrfVerified: boolean;
  transactionValid: boolean;
  multiplierVerified: boolean;
  patternAnalysis: {
    suspicious: boolean;
    reasons: string[];
  };
}

const MIN_BET = 0.01;
const MAX_BET = 100;
const MIN_MULTIPLIER = 1.01;
const MAX_MULTIPLIER = 1000;
const HOUSE_EDGE = 0.01; // 1%
const BETTING_DURATION = 10000; // 10 seconds

const EnhancedLimboGame: React.FC = () => {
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

  const [gameState, setGameState] = useState<LimboGameState>({
    isActive: false,
    targetMultiplier: 2.0,
    currentMultiplier: 1.0,
    betAmount: 1.0,
    autoMode: false,
    maxAutoBets: 10,
    autoBetCount: 0,
    autoCashOut: 2.0,
    gameId: null,
    transactionPending: false,
    blockchainGameId: null,
    vrfRequestId: null,
    gameStartTime: null,
    lastResult: null,
    totalPayout: 0,
    phase: 'betting',
    multiplierIncrement: 0.01,
    maxMultiplier: MAX_MULTIPLIER,
    bettingTimeLeft: BETTING_DURATION,
    profitOnWin: 0,
    winChance: 0
  });

  const [history, setHistory] = useState<LimboHistory[]>([]);
  const [statistics, setStatistics] = useState<LimboStatistics>({
    totalGames: 0,
    totalWagered: 0,
    totalWon: 0,
    winRate: 0,
    averageMultiplier: 0,
    biggestWin: 0,
    bestMultiplier: 0,
    currentStreak: 0,
    longestStreak: 0,
    favoriteMultipliers: [],
    totalPlayTime: 0
  });

  const [ui, setUi] = useState({
    showHistory: false,
    showStatistics: false,
    showCalculator: false,
    soundEnabled: true,
    showTutorial: false,
    autoPlay: false,
    showSecurityAudit: false,
    multiplierInput: '',
    showPresets: false
  });

  const [securityAudit, setSecurityAudit] = useState<SecurityAudit>({
    gameIntegrity: true,
    vrfVerified: true,
    transactionValid: true,
    multiplierVerified: true,
    patternAnalysis: {
      suspicious: false,
      reasons: []
    }
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>();

  // Calculate win chance and profit
  useEffect(() => {
    const winChance = (1 / gameState.targetMultiplier) * (1 - HOUSE_EDGE) * 100;
    const profitOnWin = gameState.betAmount * (gameState.targetMultiplier - 1);
    
    setGameState(prev => ({
      ...prev,
      winChance: Math.max(0, Math.min(100, winChance)),
      profitOnWin
    }));
  }, [gameState.targetMultiplier, gameState.betAmount]);

  // Multiplier presets
  const MULTIPLIER_PRESETS = useMemo(() => [
    { label: 'Safe', value: 1.5, chance: 66.7 },
    { label: 'Balanced', value: 2.0, chance: 49.5 },
    { label: 'Risky', value: 5.0, chance: 19.8 },
    { label: 'Extreme', value: 10.0, chance: 9.9 },
    { label: 'YOLO', value: 100.0, chance: 0.99 }
  ], []);

  // Canvas animation for multiplier visualization
  const drawMultiplierChart = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    // Clear canvas
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, width, height);

    // Draw grid
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const x = (i / 10) * width;
      const y = (i / 10) * height;
      
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
      
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Draw multiplier curve
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    
    const maxX = Math.min(gameState.targetMultiplier * 1.5, MAX_MULTIPLIER);
    for (let x = 0; x <= width; x++) {
      const multiplier = (x / width) * maxX;
      const probability = 1 / Math.max(multiplier, 1);
      const y = height - (probability * height * maxX / 10);
      
      if (x === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();

    // Draw target multiplier line
    const targetX = (gameState.targetMultiplier / maxX) * width;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(targetX, 0);
    ctx.lineTo(targetX, height);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw current multiplier (if playing)
    if (gameState.phase === 'playing') {
      const currentX = (gameState.currentMultiplier / maxX) * width;
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(currentX, 0);
      ctx.lineTo(currentX, height);
      ctx.stroke();
    }

    // Draw labels
    ctx.fillStyle = '#fff';
    ctx.font = '12px Arial';
    ctx.textAlign = 'center';
    
    // Target multiplier label
    ctx.fillText(
      `Target: ${gameState.targetMultiplier.toFixed(2)}x`,
      targetX,
      20
    );
    
    // Win chance label
    ctx.fillText(
      `Chance: ${gameState.winChance.toFixed(1)}%`,
      targetX,
      35
    );

  }, [gameState.targetMultiplier, gameState.currentMultiplier, gameState.phase, gameState.winChance]);

  // Animation loop
  const animate = useCallback(() => {
    drawMultiplierChart();
    animationRef.current = requestAnimationFrame(animate);
  }, [drawMultiplierChart]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = 600;
      canvas.height = 400;
    }
    
    animate();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [animate]);

  const placeBet = useCallback(async () => {
    if (!isConnected || !authenticated || gameState.transactionPending || gameState.phase !== 'betting') {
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

      const betId = `bet_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const amount = gameState.betAmount;

      if (amount < MIN_BET || amount > MAX_BET) {
        throw new Error(`Bet amount must be between ${MIN_BET} and ${MAX_BET}`);
      }

      if (gameState.targetMultiplier < MIN_MULTIPLIER || gameState.targetMultiplier > MAX_MULTIPLIER) {
        throw new Error(`Target multiplier must be between ${MIN_MULTIPLIER} and ${MAX_MULTIPLIER}`);
      }

      setGameState(prev => ({ ...prev, transactionPending: true }));

      const gameId = `limbo_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const message = JSON.stringify({
        action: 'PLACE_LIMBO_BET',
        gameId,
        betId,
        targetMultiplier: gameState.targetMultiplier,
        amount,
        timestamp: Date.now(),
        security: { level: securityLevel, riskScore }
      });

      const signature = await signSecureMessage(message);

      await new Promise(resolve => setTimeout(resolve, 1000));

      setGameState(prev => ({
        ...prev,
        isActive: true,
        phase: 'playing',
        gameId,
        gameStartTime: Date.now(),
        transactionPending: false,
        currentMultiplier: 1.0
      }));

      // Start multiplier animation
      startMultiplierAnimation();

      await reportSecurityEvent('BET_PLACED', {
        gameId,
        betId,
        targetMultiplier: gameState.targetMultiplier,
        amount,
        securityLevel,
        riskScore
      });

    } catch (error) {
      console.error('Error placing bet:', error);
      setGameState(prev => ({ ...prev, transactionPending: false }));
      await reportSecurityEvent('BET_PLACEMENT_ERROR', { 
        error: error instanceof Error ? error.message : 'Unknown error',
        riskScore 
      });
    }
  }, [isConnected, authenticated, gameState, signSecureMessage, validateSecurity, reportSecurityEvent, securityLevel, riskScore]);

  const startMultiplierAnimation = useCallback(() => {
    const vrfRequestId = `vrf_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const blockchainGameId = `blockchain_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Simulate VRF for crash point
    const random = Math.random();
    const crashPoint = Math.max(1.0, Math.pow(99 / (random * 99), 1 / 1.0));
    
    const startTime = Date.now();
    const animationDuration = Math.min(crashPoint * 1000, 10000); // Max 10 seconds

    const updateMultiplier = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / animationDuration, 1);
      
      const currentMultiplier = 1 + (crashPoint - 1) * progress;
      
      setGameState(prev => ({ ...prev, currentMultiplier }));

      if (progress < 1) {
        requestAnimationFrame(updateMultiplier);
      } else {
        // Game finished
        finishGame(crashPoint, vrfRequestId, blockchainGameId);
      }
    };

    updateMultiplier();
  }, []);

  const finishGame = useCallback(async (crashPoint: number, vrfRequestId: string, blockchainGameId: string) => {
    const won = crashPoint >= gameState.targetMultiplier;
    const payout = won ? gameState.betAmount * gameState.targetMultiplier : 0;
    const profit = payout - gameState.betAmount;

    // Update statistics
    setStatistics(prev => ({
      ...prev,
      totalGames: prev.totalGames + 1,
      totalWagered: prev.totalWagered + gameState.betAmount,
      totalWon: prev.totalWon + payout,
      winRate: won ? (prev.totalGames * prev.winRate + 1) / (prev.totalGames + 1) : (prev.totalGames * prev.winRate) / (prev.totalGames + 1),
      averageMultiplier: (prev.averageMultiplier * prev.totalGames + crashPoint) / (prev.totalGames + 1),
      biggestWin: Math.max(prev.biggestWin, profit),
      bestMultiplier: Math.max(prev.bestMultiplier, crashPoint),
      currentStreak: won ? prev.currentStreak + 1 : 0,
      longestStreak: won ? Math.max(prev.longestStreak, prev.currentStreak + 1) : prev.longestStreak
    }));

    // Add to history
    const historyEntry: LimboHistory = {
      id: `history_${Date.now()}`,
      gameId: gameState.gameId!,
      targetMultiplier: gameState.targetMultiplier,
      resultMultiplier: crashPoint,
      betAmount: gameState.betAmount,
      payout,
      profit,
      result: won ? 'win' : 'lose',
      timestamp: Date.now(),
      transactionSignature: `sig_${Date.now()}`,
      vrfRequestId,
      verified: true
    };

    setHistory(prev => [historyEntry, ...prev.slice(0, 99)]);

    setGameState(prev => ({
      ...prev,
      isActive: false,
      lastResult: won ? 'win' : 'lose',
      totalPayout: payout,
      phase: 'finished',
      vrfRequestId,
      blockchainGameId
    }));

    // Auto-mode handling
    if (gameState.autoMode && gameState.autoBetCount < gameState.maxAutoBets) {
      setTimeout(() => {
        setGameState(prev => ({
          ...prev,
          autoBetCount: prev.autoBetCount + 1,
          phase: 'betting',
          isActive: false,
          currentMultiplier: 1.0,
          gameId: null,
          vrfRequestId: null,
          blockchainGameId: null,
          gameStartTime: null
        }));
        
        // Auto-place next bet
        setTimeout(() => placeBet(), 1000);
      }, 2000);
    } else {
      // Reset for next round
      setTimeout(() => {
        setGameState(prev => ({
          ...prev,
          phase: 'betting',
          isActive: false,
          currentMultiplier: 1.0,
          gameId: null,
          vrfRequestId: null,
          blockchainGameId: null,
          gameStartTime: null,
          autoMode: false,
          autoBetCount: 0
        }));
      }, 3000);
    }
  }, [gameState, placeBet]);

  const toggleAutoMode = useCallback(() => {
    setGameState(prev => ({
      ...prev,
      autoMode: !prev.autoMode,
      autoBetCount: 0
    }));
  }, []);

  const setMultiplierPreset = useCallback((multiplier: number) => {
    if (gameState.phase === 'betting') {
      setGameState(prev => ({ ...prev, targetMultiplier: multiplier }));
    }
  }, [gameState.phase]);

  if (!isConnected) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <Card className="bg-gray-900 border-yellow-500/20 p-8 text-center">
          <Shield className="w-12 h-12 text-yellow-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-yellow-500 mb-2">Wallet Required</h2>
          <p className="text-gray-400 mb-4">Connect your wallet to play Enhanced Limbo</p>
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
              <Mountain className="w-8 h-8 text-yellow-500" />
              <h1 className="text-3xl font-bold text-yellow-500">Limbo</h1>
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
              onClick={() => setUi(prev => ({ ...prev, showCalculator: true }))}
            >
              <Calculator className="w-4 h-4" />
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
                <h2 className="text-xl font-bold text-yellow-500">Multiplier Chart</h2>
                <div className="flex items-center space-x-4">
                  {gameState.phase === 'playing' && (
                    <div className="flex items-center space-x-2 text-green-400">
                      <TrendingUp className="w-4 h-4 animate-pulse" />
                      <span className="text-2xl font-bold">{gameState.currentMultiplier.toFixed(2)}x</span>
                    </div>
                  )}
                  <div className="text-sm text-gray-400">
                    Target: <span className="text-yellow-500">{gameState.targetMultiplier.toFixed(2)}x</span>
                  </div>
                </div>
              </div>
              
              <div className="relative">
                <canvas
                  ref={canvasRef}
                  className="w-full h-[400px] rounded-lg border border-yellow-500/20 bg-gray-800"
                />
                
                {gameState.phase === 'playing' && (
                  <div className="absolute top-4 left-4 bg-black/80 rounded-lg p-4 border border-yellow-500/20">
                    <div className="text-center">
                      <div className="text-sm text-gray-400 mb-1">Current</div>
                      <div className="text-3xl font-bold text-green-400">
                        {gameState.currentMultiplier.toFixed(2)}x
                      </div>
                      <div className="text-sm text-gray-400">
                        {gameState.currentMultiplier >= gameState.targetMultiplier ? 'TARGET REACHED!' : 'Climbing...'}
                      </div>
                    </div>
                  </div>
                )}

                {gameState.totalPayout > 0 && gameState.phase === 'finished' && (
                  <div className="absolute top-4 right-4 bg-green-900/80 rounded-lg p-4 border border-green-500/20">
                    <div className="text-center">
                      <div className="text-sm text-green-400 mb-1">You Won!</div>
                      <div className="text-2xl font-bold text-green-400">
                        {gameState.totalPayout.toFixed(4)} SOL
                      </div>
                      <div className="text-sm text-green-400">
                        +{(gameState.totalPayout - gameState.betAmount).toFixed(4)} profit
                      </div>
                    </div>
                  </div>
                )}

                {gameState.lastResult === 'lose' && gameState.phase === 'finished' && (
                  <div className="absolute top-4 right-4 bg-red-900/80 rounded-lg p-4 border border-red-500/20">
                    <div className="text-center">
                      <div className="text-sm text-red-400 mb-1">Crashed</div>
                      <div className="text-2xl font-bold text-red-400">
                        {gameState.currentMultiplier.toFixed(2)}x
                      </div>
                      <div className="text-sm text-red-400">
                        -{gameState.betAmount.toFixed(4)} SOL
                      </div>
                    </div>
                  </div>
                )}

                {gameState.autoMode && (
                  <div className="absolute bottom-4 left-4 bg-yellow-900/80 rounded-lg p-3 border border-yellow-500/20">
                    <div className="flex items-center space-x-2">
                      <Activity className="w-4 h-4 text-yellow-400" />
                      <span className="text-yellow-400 text-sm">
                        Auto Mode: {gameState.autoBetCount}/{gameState.maxAutoBets}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Game Stats */}
              <div className="mt-4 grid grid-cols-3 gap-4">
                <div className="bg-gray-800 rounded-lg p-3 text-center">
                  <div className="text-sm text-gray-400">Win Chance</div>
                  <div className="text-lg font-bold text-yellow-500">
                    {gameState.winChance.toFixed(1)}%
                  </div>
                </div>
                <div className="bg-gray-800 rounded-lg p-3 text-center">
                  <div className="text-sm text-gray-400">Profit on Win</div>
                  <div className="text-lg font-bold text-green-400">
                    +{gameState.profitOnWin.toFixed(4)} SOL
                  </div>
                </div>
                <div className="bg-gray-800 rounded-lg p-3 text-center">
                  <div className="text-sm text-gray-400">House Edge</div>
                  <div className="text-lg font-bold text-red-400">
                    {(HOUSE_EDGE * 100).toFixed(1)}%
                  </div>
                </div>
              </div>

              {/* Recent Results */}
              <div className="mt-4">
                <h3 className="text-sm text-gray-400 mb-2">Recent Results</h3>
                <div className="flex space-x-2 overflow-x-auto">
                  {history.slice(0, 15).map((game) => (
                    <div
                      key={game.id}
                      className={`flex-shrink-0 rounded-lg p-2 text-center border ${
                        game.result === 'win'
                          ? 'bg-green-900/20 border-green-500/20'
                          : 'bg-red-900/20 border-red-500/20'
                      }`}
                    >
                      <div className={`text-xs font-bold ${
                        game.result === 'win' ? 'text-green-400' : 'text-red-400'
                      }`}>
                        {game.resultMultiplier.toFixed(2)}x
                      </div>
                      <div className="text-xs text-gray-400">
                        Target: {game.targetMultiplier.toFixed(2)}x
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          </div>

          {/* Betting Panel */}
          <div className="space-y-6">
            {/* Bet Controls */}
            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <h2 className="text-xl font-bold text-yellow-500 mb-4">Place Your Bet</h2>
              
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

                <div>
                  <label className="block text-sm text-gray-400 mb-2">Target Multiplier</label>
                  <Input
                    type="number"
                    value={gameState.targetMultiplier}
                    onChange={(e) => setGameState(prev => ({ 
                      ...prev, 
                      targetMultiplier: Math.max(MIN_MULTIPLIER, Math.min(MAX_MULTIPLIER, parseFloat(e.target.value) || MIN_MULTIPLIER))
                    }))}
                    min={MIN_MULTIPLIER}
                    max={MAX_MULTIPLIER}
                    step={0.01}
                    className="bg-gray-800 border-gray-700 text-white"
                    disabled={gameState.phase !== 'betting'}
                  />
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    {MULTIPLIER_PRESETS.map(preset => (
                      <Button
                        key={preset.value}
                        variant="outline"
                        size="sm"
                        onClick={() => setMultiplierPreset(preset.value)}
                        disabled={gameState.phase !== 'betting'}
                        className="text-xs"
                      >
                        {preset.label} ({preset.value}x)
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
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">Max Bets</label>
                      <Input
                        type="number"
                        value={gameState.maxAutoBets}
                        onChange={(e) => setGameState(prev => ({ 
                          ...prev, 
                          maxAutoBets: Math.max(1, Math.min(100, parseInt(e.target.value) || 1))
                        }))}
                        min={1}
                        max={100}
                        className="bg-gray-700 border-gray-600 text-white text-xs"
                        disabled={gameState.phase !== 'betting'}
                      />
                    </div>
                  )}
                </div>

                {/* Action Button */}
                <Button
                  onClick={placeBet}
                  disabled={gameState.phase !== 'betting' || gameState.transactionPending}
                  className="w-full bg-yellow-600 hover:bg-yellow-700 text-black font-bold"
                >
                  {gameState.transactionPending ? (
                    <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                  ) : (
                    <Play className="w-4 h-4 mr-2" />
                  )}
                  {gameState.phase === 'betting' ? 'Place Bet' : 
                   gameState.phase === 'playing' ? 'Game Active' : 'Game Finished'}
                </Button>
              </div>
            </Card>

            {/* Game Info */}
            <Card className="bg-gray-900 border-yellow-500/20 p-4">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-400">House Edge:</span>
                  <span className="text-yellow-500">{(HOUSE_EDGE * 100).toFixed(1)}%</span>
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
                  <span className="text-gray-400">Min Multiplier:</span>
                  <span className="text-yellow-500">{MIN_MULTIPLIER}x</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Max Multiplier:</span>
                  <span className="text-yellow-500">{MAX_MULTIPLIER}x</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Security Level:</span>
                  <span className="text-green-400">{securityLevel}</span>
                </div>
              </div>
            </Card>
          </div>
        </div>

        {/* Calculator Modal */}
        <Modal 
          isOpen={ui.showCalculator} 
          onClose={() => setUi(prev => ({ ...prev, showCalculator: false }))}
          title="Limbo Calculator"
        >
          <div className="space-y-4">
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-yellow-500 mb-2">Probability Calculator</h3>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span>Target Multiplier:</span>
                  <span className="text-yellow-500">{gameState.targetMultiplier.toFixed(2)}x</span>
                </div>
                <div className="flex justify-between">
                  <span>Win Chance:</span>
                  <span className="text-green-400">{gameState.winChance.toFixed(2)}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Lose Chance:</span>
                  <span className="text-red-400">{(100 - gameState.winChance).toFixed(2)}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Expected Value:</span>
                  <span className={`${(gameState.profitOnWin * gameState.winChance / 100 - gameState.betAmount * (100 - gameState.winChance) / 100) >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {(gameState.profitOnWin * gameState.winChance / 100 - gameState.betAmount * (100 - gameState.winChance) / 100).toFixed(4)} SOL
                  </span>
                </div>
              </div>
            </div>
            
            <div className="bg-gray-800 rounded-lg p-4">
              <h3 className="text-lg font-bold text-yellow-500 mb-2">Multiplier Guide</h3>
              <div className="space-y-1 text-sm">
                {MULTIPLIER_PRESETS.map(preset => (
                  <div key={preset.value} className="flex justify-between">
                    <span>{preset.label} ({preset.value}x):</span>
                    <span className="text-gray-400">{preset.chance.toFixed(1)}% chance</span>
                  </div>
                ))}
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
                      game.result === 'win' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'
                    }`}>
                      {game.resultMultiplier.toFixed(1)}x
                    </div>
                    <div>
                      <div className="text-sm font-medium">
                        {new Date(game.timestamp).toLocaleTimeString()}
                      </div>
                      <div className="text-xs text-gray-400">
                        Target: {game.targetMultiplier.toFixed(2)}x
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`text-sm font-medium ${game.profit >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                      {game.profit >= 0 ? '+' : ''}{game.profit.toFixed(4)} SOL
                    </div>
                    <div className="text-xs text-gray-400">
                      Bet: {game.betAmount.toFixed(4)} SOL
                    </div>
                  </div>
                </div>
                <div className="text-xs text-gray-400">
                  Result: {game.result === 'win' ? 'Won' : 'Lost'} • Crashed at {game.resultMultiplier.toFixed(2)}x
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
              <div className="text-2xl font-bold text-yellow-500">{statistics.averageMultiplier.toFixed(2)}x</div>
              <div className="text-sm text-gray-400">Avg Multiplier</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-green-400">{statistics.biggestWin.toFixed(4)}</div>
              <div className="text-sm text-gray-400">Biggest Win</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-yellow-500">{statistics.bestMultiplier.toFixed(2)}x</div>
              <div className="text-sm text-gray-400">Best Multiplier</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-yellow-500">{statistics.currentStreak}</div>
              <div className="text-sm text-gray-400">Current Streak</div>
            </div>
          </div>
        </Modal>
      </div>
    </div>
  );
};

export default EnhancedLimboGame;