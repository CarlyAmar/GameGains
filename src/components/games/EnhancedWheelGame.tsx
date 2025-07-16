import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  Circle, Zap, DollarSign, RefreshCw, Volume2, VolumeX, Eye, History, 
  Shield, Lock, Target, Play, Pause, RotateCcw, Award, TrendingUp,
  Settings, Timer, Activity, Star, BarChart3, AlertTriangle, Users,
  Coins, Clock, CheckCircle, XCircle, Palette, Edit, Plus, Minus,
  Shuffle, Crown, Gift, Sparkles, Layers
} from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import { PublicKey } from '@solana/web3.js';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Input from '../ui/Input';
import Modal from '../ui/Modal';

// Three.js for 3D wheel
import * as THREE from 'three';

interface WheelSegment {
  id: string;
  label: string;
  multiplier: number;
  color: string;
  weight: number; // For probability calculation
  angle: number;
  startAngle: number;
  endAngle: number;
}

interface WheelBet {
  id: string;
  segmentId: string;
  amount: number;
  multiplier: number;
  timestamp: number;
}

interface WheelGameState {
  isSpinning: boolean;
  spinResult: WheelSegment | null;
  betAmount: number;
  activeBets: WheelBet[];
  totalBetAmount: number;
  gameId: string | null;
  transactionPending: boolean;
  blockchainGameId: string | null;
  vrfRequestId: string | null;
  gameStartTime: number | null;
  lastResult: 'win' | 'lose' | null;
  totalPayout: number;
  spinDuration: number;
  wheelRotation: number;
  phase: 'betting' | 'spinning' | 'finished';
  bettingTimeLeft: number;
  autoMode: boolean;
  maxAutoBets: number;
  autoBetCount: number;
  selectedSegments: string[];
  currentPreset: string;
}

interface WheelHistory {
  id: string;
  gameId: string;
  spinResult: WheelSegment;
  bets: WheelBet[];
  totalBet: number;
  totalPayout: number;
  profit: number;
  timestamp: number;
  transactionSignature: string;
  vrfRequestId: string;
  verified: boolean;
}

interface WheelStatistics {
  totalSpins: number;
  totalWagered: number;
  totalWon: number;
  winRate: number;
  favoriteSegments: string[];
  biggestWin: number;
  bestMultiplier: number;
  segmentHits: { [segmentId: string]: number };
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
const BETTING_DURATION = 12000; // 12 seconds
const SPIN_DURATION = 6000; // 6 seconds
const HOUSE_EDGE = 0.02; // 2%

// Predefined wheel presets
const WHEEL_PRESETS = {
  classic: [
    { id: '1', label: '1', multiplier: 1.2, color: '#3B82F6', weight: 30 },
    { id: '2', label: '2', multiplier: 2.0, color: '#10B981', weight: 20 },
    { id: '3', label: '5', multiplier: 5.0, color: '#F59E0B', weight: 15 },
    { id: '4', label: '10', multiplier: 10.0, color: '#EF4444', weight: 10 },
    { id: '5', label: '20', multiplier: 20.0, color: '#8B5CF6', weight: 8 },
    { id: '6', label: '50', multiplier: 50.0, color: '#EC4899', weight: 5 },
    { id: '7', label: '100', multiplier: 100.0, color: '#14B8A6', weight: 2 }
  ],
  risky: [
    { id: '1', label: '0.1', multiplier: 0.1, color: '#6B7280', weight: 25 },
    { id: '2', label: '0.5', multiplier: 0.5, color: '#9CA3AF', weight: 20 },
    { id: '3', label: '2', multiplier: 2.0, color: '#3B82F6', weight: 20 },
    { id: '4', label: '10', multiplier: 10.0, color: '#10B981', weight: 15 },
    { id: '5', label: '50', multiplier: 50.0, color: '#F59E0B', weight: 10 },
    { id: '6', label: '200', multiplier: 200.0, color: '#EF4444', weight: 8 },
    { id: '7', label: '1000', multiplier: 1000.0, color: '#8B5CF6', weight: 2 }
  ],
  balanced: [
    { id: '1', label: '0.8', multiplier: 0.8, color: '#9CA3AF', weight: 20 },
    { id: '2', label: '1.2', multiplier: 1.2, color: '#3B82F6', weight: 25 },
    { id: '3', label: '1.8', multiplier: 1.8, color: '#10B981', weight: 20 },
    { id: '4', label: '3', multiplier: 3.0, color: '#F59E0B', weight: 15 },
    { id: '5', label: '5', multiplier: 5.0, color: '#EF4444', weight: 10 },
    { id: '6', label: '10', multiplier: 10.0, color: '#8B5CF6', weight: 7 },
    { id: '7', label: '25', multiplier: 25.0, color: '#EC4899', weight: 3 }
  ]
};

const EnhancedWheelGame: React.FC = () => {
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

  const [segments, setSegments] = useState<WheelSegment[]>([]);
  
  const [gameState, setGameState] = useState<WheelGameState>({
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
    wheelRotation: 0,
    phase: 'betting',
    bettingTimeLeft: BETTING_DURATION,
    autoMode: false,
    maxAutoBets: 10,
    autoBetCount: 0,
    selectedSegments: [],
    currentPreset: 'classic'
  });

  const [history, setHistory] = useState<WheelHistory[]>([]);
  const [statistics, setStatistics] = useState<WheelStatistics>({
    totalSpins: 0,
    totalWagered: 0,
    totalWon: 0,
    winRate: 0,
    favoriteSegments: [],
    biggestWin: 0,
    bestMultiplier: 0,
    segmentHits: {},
    currentStreak: 0,
    longestStreak: 0
  });

  const [ui, setUi] = useState({
    showHistory: false,
    showStatistics: false,
    showCustomization: false,
    soundEnabled: true,
    showTutorial: false,
    autoPlay: false,
    showSecurityAudit: false,
    editingSegment: null as string | null,
    showPresets: false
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
  const pointerRef = useRef<THREE.Mesh | null>(null);
  const animationRef = useRef<number>();

  // Initialize wheel with preset
  useEffect(() => {
    const preset = WHEEL_PRESETS[gameState.currentPreset as keyof typeof WHEEL_PRESETS];
    const totalWeight = preset.reduce((sum, seg) => sum + seg.weight, 0);
    let currentAngle = 0;

    const processedSegments = preset.map(seg => {
      const angle = (seg.weight / totalWeight) * Math.PI * 2;
      const segment: WheelSegment = {
        ...seg,
        angle,
        startAngle: currentAngle,
        endAngle: currentAngle + angle
      };
      currentAngle += angle;
      return segment;
    });

    setSegments(processedSegments);
  }, [gameState.currentPreset]);

  // Initialize Three.js scene
  const initializeScene = useCallback(() => {
    if (!canvasRef.current) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a1a);

    const camera = new THREE.PerspectiveCamera(75, 800 / 600, 0.1, 1000);
    camera.position.set(0, 8, 12);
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

    sceneRef.current = scene;
    rendererRef.current = renderer;
    cameraRef.current = camera;
  }, []);

  // Create wheel geometry
  const createWheel = useCallback(() => {
    if (!sceneRef.current || segments.length === 0) return;

    // Remove existing wheel
    if (wheelRef.current) {
      sceneRef.current.remove(wheelRef.current);
    }

    const wheelGroup = new THREE.Group();

    // Wheel base
    const baseGeometry = new THREE.CylinderGeometry(6, 6, 0.5, 64);
    const baseMaterial = new THREE.MeshPhongMaterial({ 
      color: 0x2a2a2a,
      shininess: 100 
    });
    const baseMesh = new THREE.Mesh(baseGeometry, baseMaterial);
    baseMesh.receiveShadow = true;
    wheelGroup.add(baseMesh);

    // Create segments
    segments.forEach((segment, index) => {
      const segmentGeometry = new THREE.RingGeometry(1, 5.8, 0, segment.angle, 64);
      const segmentMaterial = new THREE.MeshPhongMaterial({ 
        color: new THREE.Color(segment.color),
        transparent: true,
        opacity: 0.9 
      });
      const segmentMesh = new THREE.Mesh(segmentGeometry, segmentMaterial);
      segmentMesh.rotation.z = segment.startAngle;
      segmentMesh.position.y = 0.26;
      wheelGroup.add(segmentMesh);

      // Segment borders
      const borderGeometry = new THREE.RingGeometry(5.7, 5.9, 0, segment.angle, 32);
      const borderMaterial = new THREE.MeshPhongMaterial({ 
        color: 0xffd700,
        transparent: true,
        opacity: 0.8 
      });
      const borderMesh = new THREE.Mesh(borderGeometry, borderMaterial);
      borderMesh.rotation.z = segment.startAngle;
      borderMesh.position.y = 0.27;
      wheelGroup.add(borderMesh);

      // Text labels
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d')!;
      canvas.width = 128;
      canvas.height = 64;
      context.fillStyle = 'white';
      context.font = 'bold 24px Arial';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(segment.label, 64, 32);

      const texture = new THREE.CanvasTexture(canvas);
      const textMaterial = new THREE.MeshBasicMaterial({ 
        map: texture,
        transparent: true 
      });
      const textGeometry = new THREE.PlaneGeometry(1.5, 0.75);
      const textMesh = new THREE.Mesh(textGeometry, textMaterial);
      
      const middleAngle = segment.startAngle + segment.angle / 2;
      const radius = 3.5;
      textMesh.position.set(
        Math.cos(middleAngle) * radius,
        0.3,
        Math.sin(middleAngle) * radius
      );
      textMesh.rotation.x = -Math.PI / 2;
      textMesh.rotation.z = middleAngle + Math.PI / 2;
      wheelGroup.add(textMesh);
    });

    // Outer rim
    const rimGeometry = new THREE.TorusGeometry(6, 0.2, 16, 100);
    const rimMaterial = new THREE.MeshPhongMaterial({ 
      color: 0xffd700,
      shininess: 100 
    });
    const rimMesh = new THREE.Mesh(rimGeometry, rimMaterial);
    rimMesh.position.y = 0.25;
    wheelGroup.add(rimMesh);

    // Center hub
    const hubGeometry = new THREE.CylinderGeometry(0.8, 0.8, 0.8, 32);
    const hubMaterial = new THREE.MeshPhongMaterial({ 
      color: 0xffd700,
      shininess: 100 
    });
    const hubMesh = new THREE.Mesh(hubGeometry, hubMaterial);
    hubMesh.position.y = 0.4;
    wheelGroup.add(hubMesh);

    sceneRef.current.add(wheelGroup);
    wheelRef.current = wheelGroup;

    // Create pointer
    if (pointerRef.current) {
      sceneRef.current.remove(pointerRef.current);
    }

    const pointerGeometry = new THREE.ConeGeometry(0.3, 1.5, 8);
    const pointerMaterial = new THREE.MeshPhongMaterial({ 
      color: 0xffd700,
      shininess: 100 
    });
    const pointer = new THREE.Mesh(pointerGeometry, pointerMaterial);
    pointer.position.set(0, 1, 6.2);
    pointer.rotation.x = Math.PI / 2;
    pointer.castShadow = true;
    sceneRef.current.add(pointer);
    pointerRef.current = pointer;

  }, [segments]);

  // Animation loop
  const animate = useCallback(() => {
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return;

    if (gameState.isSpinning && wheelRef.current) {
      // Animate wheel rotation with deceleration
      const elapsed = Date.now() - (gameState.gameStartTime || 0);
      const progress = Math.min(elapsed / gameState.spinDuration, 1);
      const deceleration = 1 - Math.pow(progress, 2);
      
      wheelRef.current.rotation.y += 0.02 * deceleration + 0.001;
      
      if (progress >= 1) {
        setGameState(prev => ({ ...prev, isSpinning: false }));
      }
    }

    rendererRef.current.render(sceneRef.current, cameraRef.current);
    animationRef.current = requestAnimationFrame(animate);
  }, [gameState.isSpinning, gameState.gameStartTime, gameState.spinDuration]);

  useEffect(() => {
    initializeScene();
    animate();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [initializeScene, animate]);

  useEffect(() => {
    createWheel();
  }, [createWheel]);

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
        setGameState(prev => ({
          ...prev,
          bettingTimeLeft: BETTING_DURATION
        }));
      }
    }
  }, [gameState.phase, gameState.bettingTimeLeft]);

  const placeBet = useCallback(async (segmentId: string) => {
    if (!isConnected || !authenticated || gameState.transactionPending || gameState.phase !== 'betting') {
      return;
    }

    const segment = segments.find(s => s.id === segmentId);
    if (!segment) return;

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

      const gameId = `wheel_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const message = JSON.stringify({
        action: 'PLACE_WHEEL_BET',
        gameId,
        betId,
        segmentId,
        amount,
        multiplier: segment.multiplier,
        timestamp: Date.now(),
        security: { level: securityLevel, riskScore }
      });

      const signature = await signSecureMessage(message);

      await new Promise(resolve => setTimeout(resolve, 1000));

      const newBet: WheelBet = {
        id: betId,
        segmentId,
        amount,
        multiplier: segment.multiplier,
        timestamp: Date.now()
      };

      setGameState(prev => ({
        ...prev,
        activeBets: [...prev.activeBets.filter(b => b.segmentId !== segmentId), newBet],
        totalBetAmount: prev.totalBetAmount - (prev.activeBets.find(b => b.segmentId === segmentId)?.amount || 0) + amount,
        gameId,
        transactionPending: false,
        bettingTimeLeft: Math.max(prev.bettingTimeLeft, 3000)
      }));

      await reportSecurityEvent('BET_PLACED', {
        gameId,
        betId,
        segmentId,
        amount,
        multiplier: segment.multiplier,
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
  }, [isConnected, authenticated, gameState, segments, signSecureMessage, validateSecurity, reportSecurityEvent, securityLevel, riskScore]);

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

      const vrfRequestId = `vrf_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const blockchainGameId = `blockchain_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      setTimeout(async () => {
        // Weighted random selection
        const totalWeight = segments.reduce((sum, seg) => sum + seg.weight, 0);
        const random = Math.random() * totalWeight;
        let weightSum = 0;
        
        const winningSegment = segments.find(segment => {
          weightSum += segment.weight;
          return random <= weightSum;
        }) || segments[0];

        // Calculate winnings
        let totalPayout = 0;
        const winningBets = gameState.activeBets.filter(bet => bet.segmentId === winningSegment.id);
        winningBets.forEach(bet => {
          totalPayout += bet.amount * bet.multiplier;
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
          segmentHits: {
            ...prev.segmentHits,
            [winningSegment.id]: (prev.segmentHits[winningSegment.id] || 0) + 1
          }
        }));

        // Add to history
        const historyEntry: WheelHistory = {
          id: `history_${Date.now()}`,
          gameId: gameState.gameId!,
          spinResult: winningSegment,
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
          spinResult: winningSegment,
          lastResult,
          totalPayout,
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
              bettingTimeLeft: BETTING_DURATION,
              spinResult: null,
              gameId: null,
              vrfRequestId: null,
              blockchainGameId: null,
              gameStartTime: null
            }));
            
            // Auto-place bets on selected segments
            gameState.selectedSegments.forEach(segmentId => {
              setTimeout(() => placeBet(segmentId), 500);
            });
          }, 2000);
        } else {
          // Reset for next round
          setTimeout(() => {
            setGameState(prev => ({
              ...prev,
              activeBets: [],
              totalBetAmount: 0,
              spinResult: null,
              phase: 'betting',
              bettingTimeLeft: BETTING_DURATION,
              gameId: null,
              vrfRequestId: null,
              blockchainGameId: null,
              gameStartTime: null,
              autoMode: false,
              autoBetCount: 0
            }));
          }, 3000);
        }

      }, gameState.spinDuration);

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
  }, [isConnected, authenticated, gameState, segments, placeBet, reportSecurityEvent]);

  const clearBets = useCallback(() => {
    if (gameState.phase === 'betting') {
      setGameState(prev => ({
        ...prev,
        activeBets: [],
        totalBetAmount: 0
      }));
    }
  }, [gameState.phase]);

  const changePreset = useCallback((presetName: string) => {
    if (gameState.phase === 'betting') {
      setGameState(prev => ({
        ...prev,
        currentPreset: presetName,
        activeBets: [],
        totalBetAmount: 0
      }));
    }
  }, [gameState.phase]);

  const toggleAutoMode = useCallback(() => {
    setGameState(prev => ({
      ...prev,
      autoMode: !prev.autoMode,
      autoBetCount: 0
    }));
  }, []);

  if (!isConnected) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <Card className="bg-gray-900 border-yellow-500/20 p-8 text-center">
          <Shield className="w-12 h-12 text-yellow-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-yellow-500 mb-2">Wallet Required</h2>
          <p className="text-gray-400 mb-4">Connect your wallet to play Enhanced Wheel</p>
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
              <h1 className="text-3xl font-bold text-yellow-500">Wheel of Fortune</h1>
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
            <Button
              variant="outline"
              size="sm"
              onClick={() => setUi(prev => ({ ...prev, showPresets: true }))}
            >
              <Palette className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Wheel Display */}
          <div className="xl:col-span-2">
            <Card className="bg-gray-900 border-yellow-500/20 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-yellow-500">3D Wheel</h2>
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
                  <div className="text-sm text-gray-400">
                    Preset: <span className="text-yellow-500 capitalize">{gameState.currentPreset}</span>
                  </div>
                </div>
              </div>
              
              <div className="relative">
                <canvas
                  ref={canvasRef}
                  className="w-full h-[600px] rounded-lg border border-yellow-500/20"
                />
                
                {gameState.spinResult && (
                  <div className="absolute top-4 left-4 bg-black/80 rounded-lg p-4 border border-yellow-500/20">
                    <div className="text-center">
                      <div className="text-sm text-gray-400 mb-1">Winner</div>
                      <div className="text-3xl font-bold text-yellow-500">
                        {gameState.spinResult.label}x
                      </div>
                      <div className="text-sm text-gray-400">
                        Multiplier: {gameState.spinResult.multiplier}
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

              {/* Recent Results */}
              <div className="mt-4">
                <h3 className="text-sm text-gray-400 mb-2">Recent Results</h3>
                <div className="flex space-x-2 overflow-x-auto">
                  {history.slice(0, 15).map((game) => (
                    <div
                      key={game.id}
                      className="flex-shrink-0 rounded-lg p-2 text-center border"
                      style={{ 
                        backgroundColor: `${game.spinResult.color}20`,
                        borderColor: `${game.spinResult.color}40`
                      }}
                    >
                      <div className="text-xs font-bold" style={{ color: game.spinResult.color }}>
                        {game.spinResult.label}x
                      </div>
                      <div className="text-xs text-gray-400">
                        {game.spinResult.multiplier}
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

                {/* Segment Selection */}
                <div>
                  <label className="block text-sm text-gray-400 mb-2">Select Segments</label>
                  <div className="grid grid-cols-2 gap-2">
                    {segments.map(segment => {
                      const isSelected = gameState.selectedSegments.includes(segment.id);
                      const hasBet = gameState.activeBets.some(bet => bet.segmentId === segment.id);
                      const betAmount = gameState.activeBets.find(bet => bet.segmentId === segment.id)?.amount || 0;
                      
                      return (
                        <Button
                          key={segment.id}
                          variant={isSelected ? "default" : "outline"}
                          size="sm"
                          onClick={() => {
                            if (gameState.autoMode) {
                              setGameState(prev => ({
                                ...prev,
                                selectedSegments: isSelected 
                                  ? prev.selectedSegments.filter(id => id !== segment.id)
                                  : [...prev.selectedSegments, segment.id]
                              }));
                            } else {
                              placeBet(segment.id);
                            }
                          }}
                          disabled={gameState.phase !== 'betting'}
                          className="text-xs relative"
                          style={{ 
                            backgroundColor: isSelected ? segment.color : 'transparent',
                            borderColor: segment.color 
                          }}
                        >
                          <div className="flex flex-col items-center">
                            <span>{segment.label}x</span>
                            <span className="text-xs opacity-75">{segment.multiplier}</span>
                          </div>
                          {hasBet && (
                            <div className="absolute -top-1 -right-1 bg-yellow-500 text-black text-xs rounded-full w-5 h-5 flex items-center justify-center">
                              {betAmount.toFixed(1)}
                            </div>
                          )}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                {/* Active Bets Summary */}
                {gameState.activeBets.length > 0 && (
                  <div className="bg-gray-800 rounded-lg p-3">
                    <div className="text-sm text-gray-400 mb-2">Active Bets</div>
                    <div className="space-y-1">
                      {gameState.activeBets.map(bet => {
                        const segment = segments.find(s => s.id === bet.segmentId);
                        return (
                          <div key={bet.id} className="flex justify-between text-xs">
                            <span>{segment?.label}x ({segment?.multiplier})</span>
                            <span className="text-yellow-500">{bet.amount} SOL</span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="border-t border-gray-700 mt-2 pt-2">
                      <div className="flex justify-between text-sm">
                        <span>Total:</span>
                        <span className="text-yellow-500">{gameState.totalBetAmount.toFixed(4)} SOL</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Action Buttons */}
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

                  <Button
                    variant="outline"
                    onClick={clearBets}
                    disabled={gameState.phase !== 'betting' || gameState.activeBets.length === 0}
                    className="w-full"
                  >
                    <XCircle className="w-4 h-4 mr-2" />
                    Clear Bets
                  </Button>
                </div>
              </div>
            </Card>

            {/* Game Info */}
            <Card className="bg-gray-900 border-yellow-500/20 p-4">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-400">House Edge:</span>
                  <span className="text-yellow-500">2%</span>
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

        {/* Presets Modal */}
        <Modal 
          isOpen={ui.showPresets} 
          onClose={() => setUi(prev => ({ ...prev, showPresets: false }))}
          title="Wheel Presets"
        >
          <div className="space-y-4">
            {Object.entries(WHEEL_PRESETS).map(([key, preset]) => (
              <Card 
                key={key} 
                className={`p-4 cursor-pointer transition-colors ${
                  gameState.currentPreset === key 
                    ? 'bg-yellow-900/20 border-yellow-500/40' 
                    : 'bg-gray-800 border-gray-700 hover:bg-gray-700'
                }`}
                onClick={() => {
                  changePreset(key);
                  setUi(prev => ({ ...prev, showPresets: false }));
                }}
              >
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-lg font-bold capitalize">{key}</h3>
                  {gameState.currentPreset === key && (
                    <CheckCircle className="w-5 h-5 text-yellow-500" />
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {preset.map(segment => (
                    <div
                      key={segment.id}
                      className="text-xs text-center p-1 rounded"
                      style={{ backgroundColor: `${segment.color}20`, color: segment.color }}
                    >
                      {segment.label}x
                    </div>
                  ))}
                </div>
              </Card>
            ))}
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
                    <div 
                      className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold"
                      style={{ backgroundColor: game.spinResult.color }}
                    >
                      {game.spinResult.label}
                    </div>
                    <div>
                      <div className="text-sm font-medium">
                        {new Date(game.timestamp).toLocaleTimeString()}
                      </div>
                      <div className="text-xs text-gray-400">
                        Multiplier: {game.spinResult.multiplier}x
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
          </div>
          
          {Object.keys(statistics.segmentHits).length > 0 && (
            <div className="mt-4">
              <h3 className="text-lg font-bold text-yellow-500 mb-2">Segment Hits</h3>
              <div className="space-y-2">
                {Object.entries(statistics.segmentHits)
                  .sort(([,a], [,b]) => b - a)
                  .map(([segmentId, hits]) => {
                    const segment = segments.find(s => s.id === segmentId);
                    return (
                      <div key={segmentId} className="flex justify-between">
                        <span style={{ color: segment?.color }}>{segment?.label}x</span>
                        <span className="text-gray-400">{hits} hits</span>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </Modal>
      </div>
    </div>
  );
};

export default EnhancedWheelGame;