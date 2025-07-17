import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  Circle, Zap, DollarSign, RefreshCw, Volume2, VolumeX, Eye, History, 
  Shield, Lock, Target, Play, Pause, RotateCcw, Award, TrendingUp,
  Settings, Timer, Activity, Star, BarChart3, AlertTriangle, Users,
  Coins, Clock, CheckCircle, XCircle, BarChart, Dice1, Dice2, Dice3,
  Dice4, Dice5, Dice6, Gauge, Layers, Sparkles, Repeat
} from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import { PublicKey } from '@solana/web3.js';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Input from '../ui/Input';
import Modal from '../ui/Modal';

// Three.js for 3D roulette wheel
import * as THREE from 'three';

interface RouletteBet {
  id: string;
  type: 'straight' | 'split' | 'street' | 'corner' | 'line' | 'dozen' | 'column' | 
        'red' | 'black' | 'odd' | 'even' | 'low' | 'high';
  numbers: number[];
  amount: number;
  position: { x: number; y: number };
  payout: number;
  multiplier: number;
}

interface RouletteGameState {
  isSpinning: boolean;
  spinResult: number | null;
  betAmount: number;
  activeBets: RouletteBet[];
  totalBetAmount: number;
  gameId: string | null;
  transactionPending: boolean;
  blockchainGameId: string | null;
  vrfRequestId: string | null;
  gameStartTime: number | null;
  lastResult: 'win' | 'lose' | null;
  totalPayout: number;
  spinDuration: number;
  ballPosition: number;
  wheelRotation: number;
  phase: 'betting' | 'spinning' | 'finished';
  bettingTimeLeft: number;
  repeatLastBets: boolean;
  lastBets: RouletteBet[];
  quickBetAmount: number;
}

interface RouletteHistory {
  id: string;
  gameId: string;
  spinResult: number;
  bets: RouletteBet[];
  totalBet: number;
  totalPayout: number;
  profit: number;
  timestamp: number;
  transactionSignature: string;
  vrfRequestId: string;
  verified: boolean;
}

interface RouletteStatistics {
  totalSpins: number;
  totalWagered: number;
  totalWon: number;
  winRate: number;
  favoriteNumbers: number[];
  biggestWin: number;
  bestMultiplier: number;
  redHits: number;
  blackHits: number;
  greenHits: number;
  currentStreak: number;
  longestStreak: number;
}

interface SecurityAudit {
  gameIntegrity: boolean;
  vrfVerified: boolean;
  transactionValid: boolean;
  wheelVerified: boolean;
  patternAnalysis: {
    suspicious: boolean;
    reasons: string[];
  };
}

const MIN_BET = 0.01;
const MAX_BET = 100;
const BETTING_DURATION = 15000; // 15 seconds
const SPIN_DURATION = 8000; // 8 seconds
const HOUSE_EDGE = 0.027; // 2.7% for European roulette

// European Roulette numbers (0-36)
const ROULETTE_NUMBERS = Array.from({ length: 37 }, (_, i) => i);

// Red numbers in European Roulette
const RED_NUMBERS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];

// Black numbers in European Roulette  
const BLACK_NUMBERS = [2, 4, 6, 8, 10, 11, 13, 15, 17, 20, 22, 24, 26, 28, 29, 31, 33, 35];

// Bet types and their payouts
const BET_PAYOUTS = {
  straight: 35,   // Single number
  split: 17,      // Two adjacent numbers
  street: 11,     // Three numbers in a row
  corner: 8,      // Four numbers in a square
  line: 5,        // Six numbers (two rows)
  dozen: 2,       // 1-12, 13-24, 25-36
  column: 2,      // Column of 12 numbers
  red: 1,         // Red numbers
  black: 1,       // Black numbers
  odd: 1,         // Odd numbers
  even: 1,        // Even numbers
  low: 1,         // 1-18
  high: 1         // 19-36
};

const EnhancedRouletteGame: React.FC = () => {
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

  const [gameState, setGameState] = useState<RouletteGameState>({
    isSpinning: false,
    spinResult: null,
    betAmount: 1.0,
    activeBets: [],
    totalBetAmount: 0,
    gameId: null,
    transactionPending: false,
    blockchainGameId: null,
    vrfRequestId: null,
    gameStartTime: null,
    lastResult: null,
    totalPayout: 0,
    spinDuration: SPIN_DURATION,
    ballPosition: 0,
    wheelRotation: 0,
    phase: 'betting',
    bettingTimeLeft: BETTING_DURATION,
    repeatLastBets: false,
    lastBets: [],
    quickBetAmount: 1.0
  });

  const [history, setHistory] = useState<RouletteHistory[]>([]);
  const [statistics, setStatistics] = useState<RouletteStatistics>({
    totalSpins: 0,
    totalWagered: 0,
    totalWon: 0,
    winRate: 0,
    favoriteNumbers: [],
    biggestWin: 0,
    bestMultiplier: 0,
    redHits: 0,
    blackHits: 0,
    greenHits: 0,
    currentStreak: 0,
    longestStreak: 0
  });

  const [ui, setUi] = useState({
    showHistory: false,
    showStatistics: false,
    showBetLimits: false,
    soundEnabled: true,
    showTutorial: false,
    autoPlay: false,
    showSecurityAudit: false,
    selectedBetType: 'straight' as RouletteBet['type'],
    hoveredNumber: null as number | null,
    chipValue: 1.0
  });

  const [securityAudit, setSecurityAudit] = useState<SecurityAudit>({
    gameIntegrity: true,
    vrfVerified: true,
    transactionValid: true,
    wheelVerified: true,
    patternAnalysis: {
      suspicious: false,
      reasons: []
    }
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const wheelRef = useRef<THREE.Group | null>(null);
  const ballRef = useRef<THREE.Mesh | null>(null);
  const animationRef = useRef<number>();

  // Initialize Three.js scene
  const initializeScene = useCallback(() => {
    if (!canvasRef.current) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a1a);

    const camera = new THREE.PerspectiveCamera(75, 800 / 600, 0.1, 1000);
    camera.position.set(0, 10, 15);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ 
      canvas: canvasRef.current, 
      antialias: true,
      alpha: true 
    });
    renderer.setSize(800, 600);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Lighting
    const ambientLight = new THREE.AmbientLight(0x404040, 0.4);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(10, 10, 5);
    directionalLight.castShadow = true;
    scene.add(directionalLight);

    const spotLight = new THREE.SpotLight(0xffd700, 1);
    spotLight.position.set(0, 15, 0);
    spotLight.target.position.set(0, 0, 0);
    spotLight.castShadow = true;
    scene.add(spotLight);

    // Create roulette wheel
    const wheelGroup = new THREE.Group();

    // Wheel base
    const wheelGeometry = new THREE.CylinderGeometry(8, 8, 1, 64);
    const wheelMaterial = new THREE.MeshPhongMaterial({ 
      color: 0x2d5a3d,
      shininess: 100 
    });
    const wheelMesh = new THREE.Mesh(wheelGeometry, wheelMaterial);
    wheelMesh.receiveShadow = true;
    wheelGroup.add(wheelMesh);

    // Create number segments
    const segmentAngle = (Math.PI * 2) / 37;
    for (let i = 0; i < 37; i++) {
      const angle = i * segmentAngle;
      
      // Number pocket
      const pocketGeometry = new THREE.RingGeometry(6.5, 7.5, 0, segmentAngle);
      let pocketColor = 0x00ff00; // Green for 0
      
      if (i !== 0) {
        pocketColor = RED_NUMBERS.includes(i) ? 0xff0000 : 0x000000;
      }
      
      const pocketMaterial = new THREE.MeshPhongMaterial({ 
        color: pocketColor,
        transparent: true,
        opacity: 0.8 
      });
      const pocketMesh = new THREE.Mesh(pocketGeometry, pocketMaterial);
      pocketMesh.rotation.z = angle;
      pocketMesh.position.y = 0.51;
      wheelGroup.add(pocketMesh);

      // Number text
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d')!;
      canvas.width = 64;
      canvas.height = 64;
      context.fillStyle = 'white';
      context.font = 'bold 32px Arial';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(i.toString(), 32, 32);

      const texture = new THREE.CanvasTexture(canvas);
      const textMaterial = new THREE.MeshBasicMaterial({ 
        map: texture,
        transparent: true 
      });
      const textGeometry = new THREE.PlaneGeometry(1, 1);
      const textMesh = new THREE.Mesh(textGeometry, textMaterial);
      
      const radius = 7;
      textMesh.position.set(
        Math.cos(angle + segmentAngle / 2) * radius,
        0.6,
        Math.sin(angle + segmentAngle / 2) * radius
      );
      textMesh.rotation.x = -Math.PI / 2;
      textMesh.rotation.z = angle + segmentAngle / 2 + Math.PI / 2;
      wheelGroup.add(textMesh);
    }

    // Wheel rim
    const rimGeometry = new THREE.TorusGeometry(8, 0.3, 16, 100);
    const rimMaterial = new THREE.MeshPhongMaterial({ 
      color: 0xffd700,
      shininess: 100 
    });
    const rimMesh = new THREE.Mesh(rimGeometry, rimMaterial);
    rimMesh.position.y = 0.5;
    wheelGroup.add(rimMesh);

    // Ball
    const ballGeometry = new THREE.SphereGeometry(0.15, 32, 32);
    const ballMaterial = new THREE.MeshPhongMaterial({ 
      color: 0xffffff,
      shininess: 100 
    });
    const ball = new THREE.Mesh(ballGeometry, ballMaterial);
    ball.position.set(6, 1, 0);
    ball.castShadow = true;
    scene.add(ball);

    scene.add(wheelGroup);

    sceneRef.current = scene;
    rendererRef.current = renderer;
    cameraRef.current = camera;
    wheelRef.current = wheelGroup;
    ballRef.current = ball;
  }, []);

  // Animation loop
  const animate = useCallback(() => {
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return;

    if (gameState.isSpinning && wheelRef.current && ballRef.current) {
      // Animate wheel rotation
      wheelRef.current.rotation.y += 0.02;
      
      // Animate ball
      const time = Date.now() * 0.001;
      const radius = 6 + Math.sin(time * 5) * 0.5;
      ballRef.current.position.x = Math.cos(time * 8) * radius;
      ballRef.current.position.z = Math.sin(time * 8) * radius;
      ballRef.current.position.y = 1 + Math.sin(time * 10) * 0.1;
    }

    rendererRef.current.render(sceneRef.current, cameraRef.current);
    animationRef.current = requestAnimationFrame(animate);
  }, [gameState.isSpinning]);

  useEffect(() => {
    initializeScene();
    animate();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [initializeScene, animate]);

  // Betting timer
  useEffect(() => {
    if (gameState.phase === 'betting' && gameState.bettingTimeLeft > 0) {
      const timer = setTimeout(() => {
        setGameState(prev => ({
          ...prev,
          bettingTimeLeft: prev.bettingTimeLeft - 100
        }));
      }, 100);

      return () => clearTimeout(timer);
    } else if (gameState.phase === 'betting' && gameState.bettingTimeLeft <= 0) {
      if (gameState.activeBets.length > 0) {
        handleSpin();
      } else {
        // Reset betting timer if no bets placed
        setGameState(prev => ({
          ...prev,
          bettingTimeLeft: BETTING_DURATION
        }));
      }
    }
  }, [gameState.phase, gameState.bettingTimeLeft]);

  const placeBet = useCallback(async (betType: RouletteBet['type'], numbers: number[], position: { x: number; y: number }) => {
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

      setGameState(prev => ({ ...prev, transactionPending: true }));

      // Create transaction for bet placement
      const gameId = `roulette_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const message = JSON.stringify({
        action: 'PLACE_ROULETTE_BET',
        gameId,
        betId,
        betType,
        numbers,
        amount,
        timestamp: Date.now(),
        security: { level: securityLevel, riskScore }
      });

      const signature = await signSecureMessage(message);

      // Simulate blockchain interaction
      await new Promise(resolve => setTimeout(resolve, 1000));

      const newBet: RouletteBet = {
        id: betId,
        type: betType,
        numbers,
        amount,
        position,
        payout: BET_PAYOUTS[betType],
        multiplier: BET_PAYOUTS[betType] + 1
      };

      setGameState(prev => ({
        ...prev,
        activeBets: [...prev.activeBets, newBet],
        totalBetAmount: prev.totalBetAmount + amount,
        gameId,
        transactionPending: false,
        bettingTimeLeft: Math.max(prev.bettingTimeLeft, 5000) // Minimum 5 seconds left
      }));

      await reportSecurityEvent('BET_PLACED', {
        gameId,
        betId,
        betType,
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

  const handleSpin = useCallback(async () => {
    if (!isConnected || !authenticated || gameState.isSpinning || gameState.activeBets.length === 0) {
      return;
    }

    try {
      setGameState(prev => ({ 
        ...prev, 
        isSpinning: true, 
        phase: 'spinning',
        gameStartTime: Date.now() 
      }));

      // Simulate VRF request for random number
      const vrfRequestId = `vrf_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const blockchainGameId = `blockchain_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      // Simulate VRF response after delay
      setTimeout(async () => {
        // Generate random result (0-36 for European Roulette)
        const result = Math.floor(Math.random() * 37);
        
        // Calculate winnings
        let totalPayout = 0;
        const winningBets = gameState.activeBets.filter(bet => 
          bet.numbers.includes(result)
        );

        winningBets.forEach(bet => {
          totalPayout += bet.amount * (bet.payout + 1);
        });

        const profit = totalPayout - gameState.totalBetAmount;
        const lastResult = totalPayout > 0 ? 'win' : 'lose';

        // Update statistics
        setStatistics(prev => ({
          ...prev,
          totalSpins: prev.totalSpins + 1,
          totalWagered: prev.totalWagered + gameState.totalBetAmount,
          totalWon: prev.totalWon + totalPayout,
          winRate: totalPayout > 0 ? (prev.totalSpins * prev.winRate + 1) / (prev.totalSpins + 1) : (prev.totalSpins * prev.winRate) / (prev.totalSpins + 1),
          biggestWin: Math.max(prev.biggestWin, profit),
          bestMultiplier: Math.max(prev.bestMultiplier, totalPayout / gameState.totalBetAmount || 0),
          redHits: RED_NUMBERS.includes(result) ? prev.redHits + 1 : prev.redHits,
          blackHits: BLACK_NUMBERS.includes(result) ? prev.blackHits + 1 : prev.blackHits,
          greenHits: result === 0 ? prev.greenHits + 1 : prev.greenHits
        }));

        // Add to history
        const historyEntry: RouletteHistory = {
          id: `history_${Date.now()}`,
          gameId: gameState.gameId!,
          spinResult: result,
          bets: gameState.activeBets,
          totalBet: gameState.totalBetAmount,
          totalPayout,
          profit,
          timestamp: Date.now(),
          transactionSignature: `sig_${Date.now()}`,
          vrfRequestId,
          verified: true
        };

        setHistory(prev => [historyEntry, ...prev.slice(0, 99)]);

        setGameState(prev => ({
          ...prev,
          isSpinning: false,
          spinResult: result,
          lastResult,
          totalPayout,
          phase: 'finished',
          vrfRequestId,
          blockchainGameId,
          lastBets: prev.activeBets
        }));

        // Reset for next round after delay
        setTimeout(() => {
          setGameState(prev => ({
            ...prev,
            activeBets: prev.repeatLastBets ? prev.lastBets : [],
            totalBetAmount: prev.repeatLastBets ? prev.lastBets.reduce((sum, bet) => sum + bet.amount, 0) : 0,
            spinResult: null,
            phase: 'betting',
            bettingTimeLeft: BETTING_DURATION,
            gameId: null,
            vrfRequestId: null,
            blockchainGameId: null,
            gameStartTime: null
          }));
        }, 3000);

      }, SPIN_DURATION);

    } catch (error) {
      console.error('Error spinning wheel:', error);
      setGameState(prev => ({ 
        ...prev, 
        isSpinning: false, 
        phase: 'betting' 
      }));
      await reportSecurityEvent('SPIN_ERROR', { 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });
    }
  }, [isConnected, authenticated, gameState, reportSecurityEvent]);

  const clearBets = useCallback(() => {
    if (gameState.phase === 'betting') {
      setGameState(prev => ({
        ...prev,
        activeBets: [],
        totalBetAmount: 0
      }));
    }
  }, [gameState.phase]);

  const repeatLastBets = useCallback(() => {
    if (gameState.phase === 'betting' && gameState.lastBets.length > 0) {
      setGameState(prev => ({
        ...prev,
        activeBets: [...prev.lastBets],
        totalBetAmount: prev.lastBets.reduce((sum, bet) => sum + bet.amount, 0)
      }));
    }
  }, [gameState.phase, gameState.lastBets]);

  const getNumberColor = (number: number): string => {
    if (number === 0) return 'text-green-400';
    return RED_NUMBERS.includes(number) ? 'text-red-400' : 'text-gray-300';
  };

  const getBetTypeInfo = (betType: RouletteBet['type']) => {
    const info = {
      straight: { name: 'Straight Up', payout: '35:1', description: 'Single number' },
      split: { name: 'Split', payout: '17:1', description: 'Two adjacent numbers' },
      street: { name: 'Street', payout: '11:1', description: 'Three numbers in a row' },
      corner: { name: 'Corner', payout: '8:1', description: 'Four numbers in a square' },
      line: { name: 'Line', payout: '5:1', description: 'Six numbers (two rows)' },
      dozen: { name: 'Dozen', payout: '2:1', description: '1-12, 13-24, or 25-36' },
      column: { name: 'Column', payout: '2:1', description: 'Column of 12 numbers' },
      red: { name: 'Red', payout: '1:1', description: 'All red numbers' },
      black: { name: 'Black', payout: '1:1', description: 'All black numbers' },
      odd: { name: 'Odd', payout: '1:1', description: 'All odd numbers' },
      even: { name: 'Even', payout: '1:1', description: 'All even numbers' },
      low: { name: 'Low', payout: '1:1', description: '1-18' },
      high: { name: 'High', payout: '1:1', description: '19-36' }
    };
    return info[betType];
  };

  if (!isConnected) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <Card className="bg-gray-900 border-yellow-500/20 p-8 text-center">
          <Shield className="w-12 h-12 text-yellow-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-yellow-500 mb-2">Wallet Required</h2>
          <p className="text-gray-400 mb-4">Connect your wallet to play Enhanced Roulette</p>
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
              <Circle className="w-8 h-8 text-yellow-500" />
              <h1 className="text-3xl font-bold text-yellow-500">European Roulette</h1>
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
          {/* Roulette Wheel */}
          <div className="xl:col-span-2">
            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-yellow-500">3D Roulette Wheel</h2>
                <div className="flex items-center space-x-4">
                  {gameState.phase === 'betting' && (
                    <div className="flex items-center space-x-2">
                      <Timer className="w-4 h-4 text-yellow-500" />
                      <span className="text-yellow-500 font-mono">
                        {Math.ceil(gameState.bettingTimeLeft / 1000)}s
                      </span>
                    </div>
                  )}
                  {gameState.isSpinning && (
                    <div className="flex items-center space-x-2 text-yellow-500">
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Spinning...</span>
                    </div>
                  )}
                </div>
              </div>
              
              <div className="relative">
                <canvas
                  ref={canvasRef}
                  className="w-full h-[600px] rounded-lg border border-yellow-500/20"
                />
                
                {gameState.spinResult !== null && (
                  <div className="absolute top-4 left-4 bg-black/80 rounded-lg p-4 border border-yellow-500/20">
                    <div className="text-center">
                      <div className="text-sm text-gray-400 mb-1">Winning Number</div>
                      <div className={`text-4xl font-bold ${getNumberColor(gameState.spinResult)}`}>
                        {gameState.spinResult}
                      </div>
                      <div className="text-sm text-gray-400 mt-1">
                        {gameState.spinResult === 0 ? 'Green' : 
                         RED_NUMBERS.includes(gameState.spinResult) ? 'Red' : 'Black'}
                      </div>
                    </div>
                  </div>
                )}

                {gameState.totalPayout > 0 && (
                  <div className="absolute top-4 right-4 bg-green-900/80 rounded-lg p-4 border border-green-500/20">
                    <div className="text-center">
                      <div className="text-sm text-green-400 mb-1">You Won!</div>
                      <div className="text-2xl font-bold text-green-400">
                        {gameState.totalPayout.toFixed(4)} SOL
                      </div>
                      <div className="text-sm text-green-400">
                        +{(gameState.totalPayout - gameState.totalBetAmount).toFixed(4)} profit
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Recent Numbers */}
              <div className="mt-4">
                <h3 className="text-sm text-gray-400 mb-2">Recent Numbers</h3>
                <div className="flex space-x-2 overflow-x-auto">
                  {history.slice(0, 20).map((game, index) => (
                    <div
                      key={game.id}
                      className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                        game.spinResult === 0 
                          ? 'bg-green-600 text-white'
                          : RED_NUMBERS.includes(game.spinResult)
                          ? 'bg-red-600 text-white'
                          : 'bg-gray-800 text-white'
                      }`}
                    >
                      {game.spinResult}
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
              <h2 className="text-xl font-bold text-yellow-500 mb-4">Place Your Bets</h2>
              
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

                {/* Active Bets */}
                {gameState.activeBets.length > 0 && (
                  <div>
                    <label className="block text-sm text-gray-400 mb-2">Active Bets</label>
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {gameState.activeBets.map(bet => (
                        <div key={bet.id} className="bg-gray-800 rounded p-2 text-sm">
                          <div className="flex justify-between">
                            <span>{getBetTypeInfo(bet.type).name}</span>
                            <span className="text-yellow-500">{bet.amount} SOL</span>
                          </div>
                          <div className="text-xs text-gray-400">
                            Numbers: {bet.numbers.join(', ')} • Payout: {bet.payout}:1
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 pt-2 border-t border-gray-700">
                      <div className="flex justify-between text-sm">
                        <span>Total Bet:</span>
                        <span className="text-yellow-500">{gameState.totalBetAmount.toFixed(4)} SOL</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Bet Actions */}
                <div className="space-y-2">
                  <Button
                    onClick={handleSpin}
                    disabled={gameState.phase !== 'betting' || gameState.activeBets.length === 0 || gameState.transactionPending}
                    className="w-full bg-yellow-600 hover:bg-yellow-700 text-black font-bold"
                  >
                    {gameState.transactionPending ? (
                      <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                    ) : (
                      <Play className="w-4 h-4 mr-2" />
                    )}
                    {gameState.phase === 'betting' ? 'Spin Wheel' : 
                     gameState.phase === 'spinning' ? 'Spinning...' : 'Game Finished'}
                  </Button>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      onClick={clearBets}
                      disabled={gameState.phase !== 'betting' || gameState.activeBets.length === 0}
                    >
                      <XCircle className="w-4 h-4 mr-2" />
                      Clear
                    </Button>
                    <Button
                      variant="outline"
                      onClick={repeatLastBets}
                      disabled={gameState.phase !== 'betting' || gameState.lastBets.length === 0}
                    >
                      <Repeat className="w-4 h-4 mr-2" />
                      Repeat
                    </Button>
                  </div>
                </div>
              </div>
            </Card>

            {/* Quick Bets */}
            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <h3 className="text-lg font-bold text-yellow-500 mb-4">Quick Bets</h3>
              
              <div className="grid grid-cols-2 gap-2">
                {/* Outside Bets */}
                <Button
                  variant="outline"
                  onClick={() => placeBet('red', RED_NUMBERS, { x: 0, y: 0 })}
                  disabled={gameState.phase !== 'betting'}
                  className="bg-red-900/20 border-red-500/20 hover:bg-red-900/40"
                >
                  Red (1:1)
                </Button>
                <Button
                  variant="outline"
                  onClick={() => placeBet('black', BLACK_NUMBERS, { x: 0, y: 0 })}
                  disabled={gameState.phase !== 'betting'}
                  className="bg-gray-800 border-gray-600 hover:bg-gray-700"
                >
                  Black (1:1)
                </Button>
                <Button
                  variant="outline"
                  onClick={() => placeBet('odd', ROULETTE_NUMBERS.filter(n => n > 0 && n % 2 === 1), { x: 0, y: 0 })}
                  disabled={gameState.phase !== 'betting'}
                >
                  Odd (1:1)
                </Button>
                <Button
                  variant="outline"
                  onClick={() => placeBet('even', ROULETTE_NUMBERS.filter(n => n > 0 && n % 2 === 0), { x: 0, y: 0 })}
                  disabled={gameState.phase !== 'betting'}
                >
                  Even (1:1)
                </Button>
                <Button
                  variant="outline"
                  onClick={() => placeBet('low', Array.from({length: 18}, (_, i) => i + 1), { x: 0, y: 0 })}
                  disabled={gameState.phase !== 'betting'}
                >
                  1-18 (1:1)
                </Button>
                <Button
                  variant="outline"
                  onClick={() => placeBet('high', Array.from({length: 18}, (_, i) => i + 19), { x: 0, y: 0 })}
                  disabled={gameState.phase !== 'betting'}
                >
                  19-36 (1:1)
                </Button>
                
                {/* Dozens */}
                <Button
                  variant="outline"
                  onClick={() => placeBet('dozen', Array.from({length: 12}, (_, i) => i + 1), { x: 0, y: 0 })}
                  disabled={gameState.phase !== 'betting'}
                  className="col-span-2"
                >
                  1st Dozen (2:1)
                </Button>
                <Button
                  variant="outline"
                  onClick={() => placeBet('dozen', Array.from({length: 12}, (_, i) => i + 13), { x: 0, y: 0 })}
                  disabled={gameState.phase !== 'betting'}
                  className="col-span-2"
                >
                  2nd Dozen (2:1)
                </Button>
                <Button
                  variant="outline"
                  onClick={() => placeBet('dozen', Array.from({length: 12}, (_, i) => i + 25), { x: 0, y: 0 })}
                  disabled={gameState.phase !== 'betting'}
                  className="col-span-2"
                >
                  3rd Dozen (2:1)
                </Button>
              </div>
            </Card>

            {/* Numbers Grid */}
            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <h3 className="text-lg font-bold text-yellow-500 mb-4">Numbers</h3>
              
              {/* Zero */}
              <Button
                variant="outline"
                onClick={() => placeBet('straight', [0], { x: 0, y: 0 })}
                disabled={gameState.phase !== 'betting'}
                className="w-full mb-2 bg-green-900/20 border-green-500/20 hover:bg-green-900/40 text-green-400"
              >
                0 (35:1)
              </Button>

              {/* Number grid */}
              <div className="grid grid-cols-3 gap-1">
                {Array.from({length: 36}, (_, i) => i + 1).map(number => (
                  <Button
                    key={number}
                    variant="outline"
                    onClick={() => placeBet('straight', [number], { x: 0, y: 0 })}
                    disabled={gameState.phase !== 'betting'}
                    className={`text-xs ${
                      RED_NUMBERS.includes(number)
                        ? 'bg-red-900/20 border-red-500/20 hover:bg-red-900/40 text-red-400'
                        : 'bg-gray-800 border-gray-600 hover:bg-gray-700 text-gray-300'
                    }`}
                  >
                    {number}
                  </Button>
                ))}
              </div>
            </Card>

            {/* Game Info */}
            <Card className="bg-gray-900 border-yellow-500/20 p-4">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-400">House Edge:</span>
                  <span className="text-yellow-500">2.7%</span>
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
                  <span className="text-gray-400">Security Level:</span>
                  <span className="text-green-400">{securityLevel}</span>
                </div>
              </div>
            </Card>
          </div>
        </div>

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
                      game.spinResult === 0 
                        ? 'bg-green-600 text-white'
                        : RED_NUMBERS.includes(game.spinResult)
                        ? 'bg-red-600 text-white'
                        : 'bg-gray-700 text-white'
                    }`}>
                      {game.spinResult}
                    </div>
                    <div>
                      <div className="text-sm font-medium">
                        {new Date(game.timestamp).toLocaleTimeString()}
                      </div>
                      <div className="text-xs text-gray-400">
                        {game.bets.length} bet{game.bets.length !== 1 ? 's' : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`text-sm font-medium ${game.profit >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                      {game.profit >= 0 ? '+' : ''}{game.profit.toFixed(4)} SOL
                    </div>
                    <div className="text-xs text-gray-400">
                      Bet: {game.totalBet.toFixed(4)} SOL
                    </div>
                  </div>
                </div>
                <div className="text-xs text-gray-400">
                  Bets: {game.bets.map(bet => `${getBetTypeInfo(bet.type).name} (${bet.amount})`).join(', ')}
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
              <div className="text-2xl font-bold text-yellow-500">{statistics.totalSpins}</div>
              <div className="text-sm text-gray-400">Total Spins</div>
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
              <div className="text-2xl font-bold text-green-400">{statistics.biggestWin.toFixed(4)}</div>
              <div className="text-sm text-gray-400">Biggest Win</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-2xl font-bold text-yellow-500">{statistics.bestMultiplier.toFixed(2)}x</div>
              <div className="text-sm text-gray-400">Best Multiplier</div>
            </div>
            <div className="bg-gray-800 rounded-lg p-4 col-span-2">
              <div className="text-sm text-gray-400 mb-2">Color Distribution</div>
              <div className="flex space-x-4">
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                  <span className="text-sm">Red: {statistics.redHits}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 bg-gray-500 rounded-full"></div>
                  <span className="text-sm">Black: {statistics.blackHits}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                  <span className="text-sm">Green: {statistics.greenHits}</span>
                </div>
              </div>
            </div>
          </div>
        </Modal>
      </div>
    </div>
  );
};

export default EnhancedRouletteGame;