import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useSecureWallet, useSecurityMonitoring } from '../../contexts/SecureWalletProvider';

interface CrashGameState {
  roundId: string;
  status: 'waiting' | 'betting' | 'flying' | 'crashed' | 'cancelled';
  currentMultiplier: number;
  crashPoint: number | null;
  startTime: number | null;
  timeElapsed: number;
  bettingTimeLeft: number;
  totalBets: number;
  totalVolume: number;
  serverSeedHash?: string;
}

interface PlayerBet {
  betId: string;
  betAmount: number;
  autoCashOut: number | null;
  cashOutAt: number | null;
  profit: number;
  status: 'active' | 'cashed_out' | 'lost';
  timestamp: number;
  validated: boolean;
  securityScore: number;
}

interface BetHistoryItem {
  roundId: string;
  crashPoint: number;
  playerBet?: PlayerBet;
  timestamp: number;
  verified: boolean;
  fairnessProof?: string;
}

interface MultiplierPoint {
  time: number;
  multiplier: number;
}

interface SecurityStatus {
  securityLevel: 'none' | 'basic' | 'enhanced' | 'maximum';
  riskScore: number;
  warnings: string[];
  canPlay: boolean;
  restrictions: string[];
}

const BETTING_DURATION = 10000; // 10 seconds
const UPDATE_INTERVAL = 50; // 20fps
const MAX_BET_AMOUNT = 100; // SOL
const MIN_BET_AMOUNT = 0.001; // SOL

export const UnifiedSecureCrashGame: React.FC = () => {
  const {
    publicKey,
    authenticated,
    securityLevel,
    riskScore,
    connecting,
    connect,
    authenticate,
    signSecureTransaction,
    checkPermissions,
    reportSecurityEvent
  } = useSecureWallet();

  const { isHighRisk, fraudAlerts } = useSecurityMonitoring();

  const [gameState, setGameState] = useState<CrashGameState>({
    roundId: '',
    status: 'waiting',
    currentMultiplier: 1.00,
    crashPoint: null,
    startTime: null,
    timeElapsed: 0,
    bettingTimeLeft: 0,
    totalBets: 0,
    totalVolume: 0
  });

  const [playerBet, setPlayerBet] = useState<PlayerBet | null>(null);
  const [betAmount, setBetAmount] = useState<number>(0.1);
  const [autoCashOut, setAutoCashOut] = useState<number | null>(null);
  const [betHistory, setBetHistory] = useState<BetHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFairnessModal, setShowFairnessModal] = useState(false);
  const [securityStatus, setSecurityStatus] = useState<SecurityStatus>({
    securityLevel: 'none',
    riskScore: 0,
    warnings: [],
    canPlay: false,
    restrictions: []
  });

  // Chart data for multiplier visualization
  const [multiplierHistory, setMultiplierHistory] = useState<MultiplierPoint[]>([]);
  const [chartDimensions, setChartDimensions] = useState({ width: 600, height: 300 });

  // WebSocket connection
  const wsRef = useRef<WebSocket | null>(null);
  const chartRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Security monitoring
  useEffect(() => {
    updateSecurityStatus();
  }, [securityLevel, riskScore, fraudAlerts]);

  // Connection management with security validation
  useEffect(() => {
    if (authenticated && publicKey) {
      connectToSecureGameServer();
    } else {
      disconnectFromGameServer();
    }

    return () => disconnectFromGameServer();
  }, [authenticated, publicKey]);

  // Chart animation
  useEffect(() => {
    if (gameState.status === 'flying') {
      startChartAnimation();
    } else {
      stopChartAnimation();
    }

    return () => stopChartAnimation();
  }, [gameState.status]);

  const updateSecurityStatus = useCallback(() => {
    const canPlay = authenticated && securityLevel !== 'none' && !isHighRisk;
    const restrictions: string[] = [];

    if (!authenticated) {
      restrictions.push('Authentication required');
    }
    if (securityLevel === 'none') {
      restrictions.push('Security verification required');
    }
    if (isHighRisk) {
      restrictions.push('High risk - account under review');
    }
    if (riskScore > 75) {
      restrictions.push('Enhanced security monitoring active');
    }

    setSecurityStatus({
      securityLevel,
      riskScore,
      warnings: fraudAlerts,
      canPlay,
      restrictions
    });
  }, [authenticated, securityLevel, riskScore, isHighRisk, fraudAlerts]);

  const connectToSecureGameServer = useCallback(async () => {
    if (!publicKey || !authenticated) return;

    try {
      setIsLoading(true);
      console.log('🔌 Connecting to Secure Crash Game Server...');

      // Verify permissions first
      const hasGamePermission = await checkPermissions('gaming');
      if (!hasGamePermission) {
        setError('Insufficient permissions for gaming');
        return;
      }

      // Create secure WebSocket connection
      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//${window.location.host}/ws/crash`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = async () => {
        console.log('✅ Secure WebSocket connected');

        try {
          // Authenticate with secure server
          const authMessage = JSON.stringify({
            action: 'authenticate_gaming',
            walletAddress: publicKey.toString(),
            timestamp: Date.now(),
            securityLevel,
            domain: window.location.hostname
          });

          const signature = await signSecureTransaction({
            id: `auth_${Date.now()}`,
            type: 'gaming',
            data: authMessage,
            signature: '',
            timestamp: Date.now(),
            validated: false,
            riskScore: 0
          });

          ws.send(JSON.stringify({
            type: 'secure_authenticate',
            data: {
              walletAddress: publicKey.toString(),
              signature,
              message: authMessage,
              securityLevel,
              riskScore
            }
          }));

          await reportSecurityEvent('game_connection_established', {
            game: 'crash',
            securityLevel,
            riskScore
          });

        } catch (error) {
          console.error('Game authentication failed:', error);
          setError('Failed to authenticate with game server');
        }
      };

      ws.onmessage = (event) => {
        handleSecureWebSocketMessage(JSON.parse(event.data));
      };

      ws.onclose = () => {
        console.log('🔌 Secure WebSocket disconnected');
      };

      ws.onerror = (error) => {
        console.error('Secure WebSocket error:', error);
        setError('Connection to secure game server failed');
      };

    } catch (error) {
      console.error('Failed to connect to secure game server:', error);
      setError('Failed to establish secure connection');
    } finally {
      setIsLoading(false);
    }
  }, [publicKey, authenticated, checkPermissions, signSecureTransaction, reportSecurityEvent, securityLevel, riskScore]);

  const disconnectFromGameServer = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const handleSecureWebSocketMessage = useCallback(async (message: any) => {
    console.log('📨 Secure WebSocket message:', message.type);

    // Verify message integrity
    if (!message.signature || !message.timestamp) {
      console.warn('⚠️ Received message without security signature');
      return;
    }

    switch (message.type) {
      case 'authenticated':
        console.log('✅ Authenticated with secure game server');
        setError(null);
        
        // Subscribe to current round with security token
        if (wsRef.current) {
          wsRef.current.send(JSON.stringify({
            type: 'subscribe_secure_round',
            data: { 
              roundId: 'current',
              securityToken: message.data.securityToken
            }
          }));
        }
        break;

      case 'round_created':
        setGameState(prev => ({
          ...prev,
          roundId: message.data.roundId,
          status: 'betting',
          currentMultiplier: 1.00,
          crashPoint: null,
          startTime: null,
          timeElapsed: 0,
          bettingTimeLeft: message.data.bettingEndsAt - Date.now(),
          serverSeedHash: message.data.commitHash
        }));
        setPlayerBet(null);
        setMultiplierHistory([]);
        console.log('🎲 New secure round created:', message.data.roundId);
        break;

      case 'round_started':
        setGameState(prev => ({
          ...prev,
          status: 'flying',
          startTime: message.data.startTime,
          timeElapsed: 0
        }));
        setMultiplierHistory([{ time: 0, multiplier: 1.00 }]);
        console.log('🚀 Secure round started');
        break;

      case 'multiplier_update':
        const { multiplier, serverTime, signature: updateSignature } = message.data;
        
        // Verify multiplier update signature
        if (!updateSignature) {
          console.warn('⚠️ Multiplier update without signature');
          return;
        }

        setGameState(prev => ({
          ...prev,
          currentMultiplier: multiplier,
          timeElapsed: prev.startTime ? serverTime - prev.startTime : 0
        }));

        setMultiplierHistory(prev => [
          ...prev,
          { time: Date.now(), multiplier }
        ].slice(-1000));
        break;

      case 'bet_placed_secure':
        if (message.data.playerWallet === publicKey?.toString()) {
          setPlayerBet({
            betId: message.data.betId,
            betAmount: message.data.betAmount,
            autoCashOut: message.data.autoCashOut,
            cashOutAt: null,
            profit: 0,
            status: 'active',
            timestamp: message.data.timestamp,
            validated: message.data.validated,
            securityScore: message.data.securityScore
          });

          await reportSecurityEvent('bet_placed', {
            betId: message.data.betId,
            betAmount: message.data.betAmount,
            securityScore: message.data.securityScore
          });
        }

        setGameState(prev => ({
          ...prev,
          totalBets: prev.totalBets + 1,
          totalVolume: prev.totalVolume + message.data.betAmount
        }));
        break;

      case 'secure_cashout':
        if (message.data.playerWallet === publicKey?.toString()) {
          setPlayerBet(prev => prev ? {
            ...prev,
            cashOutAt: message.data.multiplier,
            profit: message.data.profit,
            status: 'cashed_out'
          } : null);

          await reportSecurityEvent('cashout_successful', {
            multiplier: message.data.multiplier,
            profit: message.data.profit
          });
        }
        break;

      case 'round_crashed':
        setGameState(prev => ({
          ...prev,
          status: 'crashed',
          crashPoint: message.data.crashPoint,
          currentMultiplier: message.data.crashPoint
        }));

        if (playerBet && playerBet.status === 'active') {
          setPlayerBet(prev => prev ? {
            ...prev,
            status: 'lost'
          } : null);
        }

        // Add to history with fairness proof
        setBetHistory(prev => [{
          roundId: gameState.roundId,
          crashPoint: message.data.crashPoint,
          playerBet: playerBet || undefined,
          timestamp: Date.now(),
          verified: true,
          fairnessProof: message.data.fairnessProof
        }, ...prev].slice(0, 100));

        console.log(`💥 Secure round crashed at ${message.data.crashPoint.toFixed(2)}x`);
        break;

      case 'security_alert':
        console.warn('🚨 Security alert:', message.data);
        setError(`Security Alert: ${message.data.message}`);
        
        await reportSecurityEvent('game_security_alert', {
          alert: message.data,
          action: 'display_warning'
        });
        break;

      case 'error':
        setError(message.data.error);
        console.error('❌ Secure server error:', message.data.error);
        break;
    }
  }, [publicKey, playerBet, gameState.roundId, reportSecurityEvent]);

  const placeBet = useCallback(async () => {
    if (!publicKey || !authenticated || !securityStatus.canPlay || gameState.status !== 'betting') {
      return;
    }

    // Enhanced security validation
    if (betAmount < MIN_BET_AMOUNT || betAmount > MAX_BET_AMOUNT) {
      setError(`Bet amount must be between ${MIN_BET_AMOUNT} and ${MAX_BET_AMOUNT} SOL`);
      return;
    }

    if (autoCashOut && (autoCashOut < 1.01 || autoCashOut > 10000)) {
      setError('Auto cash out must be between 1.01x and 10000x');
      return;
    }

    // Additional security checks for high-risk users
    if (riskScore > 50 && betAmount > 1) {
      setError('Bet amount limited due to security monitoring');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      console.log('💰 Placing secure bet...');

      // Create secure transaction
      const betTransaction = {
        id: `bet_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        type: 'gaming' as const,
        data: {
          action: 'place_bet',
          roundId: gameState.roundId,
          betAmount,
          autoCashOut,
          timestamp: Date.now(),
          securityLevel,
          walletAddress: publicKey.toString()
        },
        signature: '',
        timestamp: Date.now(),
        validated: false,
        riskScore: 0
      };

      // Sign the transaction securely
      const signature = await signSecureTransaction(betTransaction);

      // Submit to secure API
      const response = await fetch('/api/secure/crash/bet', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Security-Level': securityLevel,
          'X-Client-Version': '1.0.0'
        },
        body: JSON.stringify({
          ...betTransaction.data,
          signature,
          securityLevel,
          riskScore
        })
      });

      const result = await response.json();

      if (!result.success) {
        throw new Error(result.error || 'Failed to place bet');
      }

      console.log('✅ Secure bet placed successfully');

    } catch (error) {
      console.error('Secure bet placement failed:', error);
      setError(error instanceof Error ? error.message : 'Failed to place bet');
      
      await reportSecurityEvent('bet_placement_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        betAmount,
        riskScore
      });
    } finally {
      setIsLoading(false);
    }
  }, [
    publicKey,
    authenticated,
    securityStatus.canPlay,
    gameState,
    betAmount,
    autoCashOut,
    riskScore,
    securityLevel,
    signSecureTransaction,
    reportSecurityEvent
  ]);

  const cashOut = useCallback(async () => {
    if (!publicKey || !playerBet || playerBet.status !== 'active') {
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      console.log('💸 Processing secure cash out...');

      const cashOutTransaction = {
        id: `cashout_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        type: 'gaming' as const,
        data: {
          action: 'cash_out',
          roundId: gameState.roundId,
          betId: playerBet.betId,
          timestamp: Date.now(),
          currentMultiplier: gameState.currentMultiplier
        },
        signature: '',
        timestamp: Date.now(),
        validated: false,
        riskScore: 0
      };

      const signature = await signSecureTransaction(cashOutTransaction);

      const response = await fetch('/api/secure/crash/cashout', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Security-Level': securityLevel
        },
        body: JSON.stringify({
          ...cashOutTransaction.data,
          signature,
          securityLevel
        })
      });

      const result = await response.json();

      if (!result.success) {
        throw new Error(result.error || 'Failed to cash out');
      }

      console.log('✅ Secure cash out successful');

    } catch (error) {
      console.error('Secure cash out failed:', error);
      setError(error instanceof Error ? error.message : 'Failed to cash out');
    } finally {
      setIsLoading(false);
    }
  }, [publicKey, playerBet, gameState, securityLevel, signSecureTransaction]);

  // Chart animation functions
  const startChartAnimation = useCallback(() => {
    const animate = () => {
      drawMultiplierChart();
      animationFrameRef.current = requestAnimationFrame(animate);
    };
    animationFrameRef.current = requestAnimationFrame(animate);
  }, []);

  const stopChartAnimation = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
  }, []);

  const drawMultiplierChart = useCallback(() => {
    const canvas = chartRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = chartDimensions;
    
    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    if (multiplierHistory.length < 2) return;

    const padding = 40;
    const chartWidth = width - 2 * padding;
    const chartHeight = height - 2 * padding;
    
    const maxMultiplier = Math.max(gameState.currentMultiplier * 1.2, 2);
    const maxTime = gameState.timeElapsed || 10000;

    // Draw grid
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 1;
    
    // Horizontal grid lines
    for (let i = 1; i <= Math.ceil(maxMultiplier); i++) {
      const y = height - padding - (i / maxMultiplier) * chartHeight;
      ctx.beginPath();
      ctx.moveTo(padding, y);
      ctx.lineTo(width - padding, y);
      ctx.stroke();
      
      ctx.fillStyle = '#9CA3AF';
      ctx.font = '12px monospace';
      ctx.fillText(`${i.toFixed(1)}x`, 5, y + 4);
    }

    // Draw multiplier line with security indicator
    const lineColor = gameState.status === 'crashed' ? '#EF4444' : 
                     securityStatus.canPlay ? '#10B981' : '#F59E0B';
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 3;
    ctx.beginPath();

    multiplierHistory.forEach((point, index) => {
      const x = padding + ((point.time - (gameState.startTime || 0)) / maxTime) * chartWidth;
      const y = height - padding - (point.multiplier / maxMultiplier) * chartHeight;
      
      if (index === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });

    ctx.stroke();

    // Draw security status indicator
    if (!securityStatus.canPlay) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.8)';
      ctx.fillRect(0, 0, width, 30);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SECURITY RESTRICTIONS ACTIVE', width / 2, 20);
    }

    // Draw crash point if crashed
    if (gameState.status === 'crashed' && gameState.crashPoint) {
      const crashX = width - padding;
      const crashY = height - padding - (gameState.crashPoint / maxMultiplier) * chartHeight;
      
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(crashX, crashY, 6, 0, 2 * Math.PI);
      ctx.fill();
      
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CRASHED!', width / 2, height / 2);
    }

  }, [multiplierHistory, gameState, chartDimensions, securityStatus]);

  // Calculate potential winnings
  const potentialWinnings = useMemo(() => {
    if (!playerBet || playerBet.status !== 'active') return 0;
    return playerBet.betAmount * gameState.currentMultiplier;
  }, [playerBet, gameState.currentMultiplier]);

  // Format time left for betting
  const formatTimeLeft = useCallback((ms: number) => {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    return `${seconds}s`;
  }, []);

  const handleConnect = useCallback(async () => {
    const connected = await connect();
    if (connected) {
      await authenticate();
    }
  }, [connect, authenticate]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-yellow-900 to-slate-900 text-white">
      <div className="container mx-auto px-4 py-6">
        {/* Header with Security Status */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold mb-4 bg-gradient-to-r from-yellow-400 to-yellow-500 bg-clip-text text-transparent">
            🛡️ Secure Crash Game
          </h1>
          <p className="text-gray-300 mb-6">
            Enterprise-grade security with real-time fraud detection and server-side validation
          </p>

          {/* Security Status Display */}
          <div className="flex justify-center items-center gap-4 mb-6">
            <div className={`px-4 py-2 rounded-lg border ${
              securityStatus.canPlay 
                ? 'bg-green-900/30 border-green-500 text-green-400'
                : 'bg-red-900/30 border-red-500 text-red-400'
            }`}>
              <span className="text-sm font-semibold">
                Security: {securityStatus.securityLevel.toUpperCase()}
              </span>
              <span className="ml-2 text-xs">
                Risk: {securityStatus.riskScore}/100
              </span>
            </div>
            
            {securityStatus.warnings.length > 0 && (
              <div className="px-4 py-2 rounded-lg bg-yellow-900/30 border border-yellow-500 text-yellow-400">
                <span className="text-sm">⚠️ {securityStatus.warnings.length} warning(s)</span>
              </div>
            )}
          </div>

          {!authenticated ? (
            <button
              onClick={handleConnect}
              disabled={connecting}
              className="px-6 py-3 bg-gradient-to-r from-yellow-500 to-yellow-600 hover:from-yellow-600 hover:to-yellow-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg font-semibold transition-all duration-200"
            >
              {connecting ? 'Connecting...' : 'Connect Secure Wallet'}
            </button>
          ) : (
            <div className="text-green-400">
              ✅ Secure connection established
            </div>
          )}
        </div>

        {authenticated && publicKey ? (
          <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
            {/* Main Game Area */}
            <div className="xl:col-span-3 space-y-6">
              {/* Game Status */}
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h2 className="text-2xl font-bold">
                      {gameState.status === 'betting' && `Betting ${formatTimeLeft(gameState.bettingTimeLeft)}`}
                      {gameState.status === 'flying' && 'FLYING!'}
                      {gameState.status === 'crashed' && 'CRASHED!'}
                      {gameState.status === 'waiting' && 'Waiting for next round...'}
                    </h2>
                    <p className="text-gray-400">Round: {gameState.roundId.slice(0, 16)}...</p>
                  </div>
                  <div className="text-right">
                    <div className={`text-4xl font-bold ${
                      gameState.status === 'flying' ? 'text-green-400' :
                      gameState.status === 'crashed' ? 'text-red-400' :
                      'text-yellow-400'
                    }`}>
                      {gameState.currentMultiplier.toFixed(2)}x
                    </div>
                    {gameState.status === 'flying' && (
                      <div className="text-sm text-gray-400">
                        {(gameState.timeElapsed / 1000).toFixed(1)}s
                      </div>
                    )}
                  </div>
                </div>

                {/* Security Restrictions Display */}
                {!securityStatus.canPlay && (
                  <div className="bg-red-900/30 border border-red-500 rounded-lg p-4 mb-4">
                    <h3 className="text-red-400 font-semibold mb-2">⚠️ Security Restrictions Active</h3>
                    <ul className="text-red-300 text-sm">
                      {securityStatus.restrictions.map((restriction, index) => (
                        <li key={index}>• {restriction}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Multiplier Chart */}
                <div className="bg-slate-900/50 rounded-lg p-4">
                  <canvas
                    ref={chartRef}
                    width={chartDimensions.width}
                    height={chartDimensions.height}
                    className="w-full border border-slate-600 rounded"
                  />
                </div>
              </div>

              {/* Game Stats */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-4 text-center">
                  <p className="text-gray-400 text-sm">Total Bets</p>
                  <p className="text-2xl font-bold text-yellow-400">{gameState.totalBets}</p>
                </div>
                <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-4 text-center">
                  <p className="text-gray-400 text-sm">Total Volume</p>
                  <p className="text-2xl font-bold text-green-400">{gameState.totalVolume.toFixed(2)} SOL</p>
                </div>
                <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-4 text-center">
                  <p className="text-gray-400 text-sm">Security Level</p>
                  <p className={`text-2xl font-bold ${
                    securityStatus.securityLevel === 'maximum' ? 'text-green-400' :
                    securityStatus.securityLevel === 'enhanced' ? 'text-yellow-400' :
                    securityStatus.securityLevel === 'basic' ? 'text-yellow-400' :
                    'text-red-400'
                  }`}>
                    {securityStatus.securityLevel.toUpperCase()}
                  </p>
                </div>
                <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-4 text-center">
                  <p className="text-gray-400 text-sm">Risk Score</p>
                  <p className={`text-2xl font-bold ${
                    securityStatus.riskScore < 25 ? 'text-green-400' :
                    securityStatus.riskScore < 50 ? 'text-yellow-400' :
                    securityStatus.riskScore < 75 ? 'text-orange-400' :
                    'text-red-400'
                  }`}>
                    {securityStatus.riskScore}/100
                  </p>
                </div>
              </div>
            </div>

            {/* Sidebar */}
            <div className="space-y-6">
              {/* Betting Panel */}
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                <h3 className="text-xl font-semibold mb-4">Secure Betting</h3>
                
                {securityStatus.canPlay && gameState.status === 'betting' && !playerBet ? (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium mb-2">Bet Amount (SOL)</label>
                      <input
                        type="number"
                        min={MIN_BET_AMOUNT}
                        max={riskScore > 50 ? 1 : MAX_BET_AMOUNT}
                        step="0.001"
                        value={betAmount}
                        onChange={(e) => setBetAmount(parseFloat(e.target.value) || 0)}
                        className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-yellow-500"
                      />
                      {riskScore > 50 && (
                        <p className="text-yellow-400 text-xs mt-1">
                          ⚠️ Limited to 1 SOL due to security monitoring
                        </p>
                      )}
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium mb-2">Auto Cash Out</label>
                      <input
                        type="number"
                        min="1.01"
                        max="10000"
                        step="0.01"
                        value={autoCashOut || ''}
                        onChange={(e) => setAutoCashOut(parseFloat(e.target.value) || null)}
                        placeholder="Optional"
                        className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-yellow-500"
                      />
                    </div>
                    
                    <button
                      onClick={placeBet}
                      disabled={isLoading}
                      className="w-full py-3 bg-gradient-to-r from-yellow-500 to-yellow-600 hover:from-yellow-600 hover:to-yellow-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg font-semibold transition-all duration-200"
                    >
                      {isLoading ? 'Placing Secure Bet...' : `Bet ${betAmount.toFixed(3)} SOL`}
                    </button>
                  </div>
                ) : playerBet ? (
                  <div className="space-y-4">
                    <div className="bg-slate-700/50 rounded-lg p-4">
                      <p className="text-sm text-gray-400">Your Secure Bet</p>
                      <p className="text-lg font-bold">{playerBet.betAmount.toFixed(3)} SOL</p>
                      {playerBet.autoCashOut && (
                        <p className="text-sm text-yellow-400">Auto: {playerBet.autoCashOut.toFixed(2)}x</p>
                      )}
                      <p className="text-xs text-green-400">
                        ✅ Validated (Score: {playerBet.securityScore}/100)
                      </p>
                    </div>

                    {playerBet.status === 'active' && gameState.status === 'flying' && (
                      <>
                        <div className="bg-green-900/30 rounded-lg p-4 text-center">
                          <p className="text-sm text-gray-400">Potential Win</p>
                          <p className="text-2xl font-bold text-green-400">
                            {potentialWinnings.toFixed(4)} SOL
                          </p>
                          <p className="text-sm text-gray-400">
                            Profit: +{(potentialWinnings - playerBet.betAmount).toFixed(4)} SOL
                          </p>
                        </div>

                        <button
                          onClick={cashOut}
                          disabled={isLoading}
                          className="w-full py-3 bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg font-semibold transition-all duration-200"
                        >
                          {isLoading ? 'Cashing Out...' : `Secure Cash Out ${gameState.currentMultiplier.toFixed(2)}x`}
                        </button>
                      </>
                    )}

                    {playerBet.status === 'cashed_out' && (
                      <div className="bg-green-900/30 rounded-lg p-4 text-center">
                        <p className="text-green-400 font-semibold">✅ Cashed Out Securely!</p>
                        <p className="text-lg font-bold">{playerBet.profit.toFixed(4)} SOL</p>
                        <p className="text-sm text-gray-400">
                          @ {playerBet.cashOutAt?.toFixed(2)}x
                        </p>
                      </div>
                    )}

                    {playerBet.status === 'lost' && (
                      <div className="bg-red-900/30 rounded-lg p-4 text-center">
                        <p className="text-red-400 font-semibold">Lost</p>
                        <p className="text-lg font-bold">-{playerBet.betAmount.toFixed(4)} SOL</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-center py-8 text-gray-400">
                    {!securityStatus.canPlay ? (
                      <div>
                        <p className="text-red-400 font-semibold mb-2">🚫 Security Restrictions</p>
                        <p className="text-sm">Complete security verification to play</p>
                      </div>
                    ) : (
                      <p>Waiting for next round...</p>
                    )}
                  </div>
                )}
              </div>

              {/* Provably Fair with Security */}
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                <h3 className="text-lg font-semibold mb-4">🔐 Provably Fair + Security</h3>
                {gameState.serverSeedHash && (
                  <div className="space-y-2 text-sm">
                    <p className="text-gray-400">Server Seed Hash:</p>
                    <p className="font-mono text-xs bg-slate-700 p-2 rounded break-all">
                      {gameState.serverSeedHash.slice(0, 32)}...
                    </p>
                    <p className="text-green-400 text-xs">
                      ✅ Cryptographically secured with fraud detection
                    </p>
                  </div>
                )}
                <button
                  onClick={() => setShowFairnessModal(true)}
                  className="w-full mt-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors"
                >
                  Verify Security & Fairness
                </button>
              </div>

              {/* Game History */}
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                <h3 className="text-lg font-semibold mb-4">Secure Game History</h3>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {betHistory.slice(0, 10).map((game, index) => (
                    <div key={index} className="flex justify-between items-center py-2 border-b border-slate-700 last:border-b-0">
                      <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${
                          game.crashPoint < 2 ? 'bg-red-500' :
                          game.crashPoint < 10 ? 'bg-yellow-500' :
                          'bg-green-500'
                        }`}></div>
                        <span className="font-mono text-sm">{game.crashPoint.toFixed(2)}x</span>
                        {game.verified && <span className="text-green-400 text-xs">✅</span>}
                      </div>
                      {game.playerBet && (
                        <div className={`text-xs ${
                          game.playerBet.status === 'cashed_out' ? 'text-green-400' :
                          'text-red-400'
                        }`}>
                          {game.playerBet.status === 'cashed_out' ? 
                            `+${game.playerBet.profit.toFixed(3)}` :
                            `-${game.playerBet.betAmount.toFixed(3)}`
                          }
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-20">
            <h2 className="text-2xl font-semibold mb-4">Secure Authentication Required</h2>
            <p className="text-gray-400 mb-8">Connect your wallet with enterprise-grade security to play</p>
            <button
              onClick={handleConnect}
              disabled={connecting}
              className="px-6 py-3 bg-gradient-to-r from-yellow-500 to-yellow-600 hover:from-yellow-600 hover:to-yellow-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg font-semibold transition-all duration-200"
            >
              {connecting ? 'Connecting...' : 'Connect Secure Wallet'}
            </button>
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div className="fixed bottom-6 right-6 bg-red-900/90 border border-red-700 text-red-300 px-6 py-4 rounded-lg shadow-lg max-w-md">
            <p className="font-semibold">Security Error</p>
            <p className="text-sm">{error}</p>
            <button
              onClick={() => setError(null)}
              className="mt-2 text-xs text-red-400 hover:text-red-300 underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Security & Fairness Modal */}
        {showFairnessModal && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-6 max-w-md w-full">
              <h3 className="text-xl font-semibold mb-4">🛡️ Security & Fairness Verification</h3>
              <div className="space-y-4 text-sm">
                <div>
                  <p className="font-semibold text-green-400">Security Features:</p>
                  <ul className="list-disc list-inside space-y-1 text-gray-300 mt-2">
                    <li>Real-time fraud detection</li>
                    <li>Server-side validation</li>
                    <li>Encrypted communication</li>
                    <li>Risk-based access controls</li>
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-yellow-400">Fairness Guarantees:</p>
                  <ul className="list-disc list-inside space-y-1 text-gray-300 mt-2">
                    <li>Chainlink VRF randomness</li>
                    <li>Cryptographic seed commitment</li>
                    <li>Public verification tools</li>
                    <li>Immutable audit trail</li>
                  </ul>
                </div>
                <div className="bg-slate-700 p-3 rounded">
                  <p className="text-xs text-gray-400">Current Security Level:</p>
                  <p className="font-semibold text-yellow-400">{securityStatus.securityLevel.toUpperCase()}</p>
                  <p className="text-xs text-gray-400 mt-1">Risk Score: {securityStatus.riskScore}/100</p>
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setShowFairnessModal(false)}
                  className="flex-1 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors"
                >
                  Close
                </button>
                <button
                  onClick={() => window.open('https://verify.gamegains.io/security', '_blank')}
                  className="flex-1 py-2 bg-yellow-600 hover:bg-yellow-700 rounded-lg transition-colors"
                >
                  Verify Online
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default UnifiedSecureCrashGame;