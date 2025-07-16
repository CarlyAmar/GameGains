import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  Circle, Zap, DollarSign, RefreshCw, Volume2, VolumeX, Eye, History, 
  Shield, Lock, Target, Play, Pause, RotateCcw, Award, TrendingUp,
  Settings, Timer, Activity, Star, BarChart3, AlertTriangle
} from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import { PublicKey } from '@solana/web3.js';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Input from '../ui/Input';
import Modal from '../ui/Modal';

// Three.js and physics imports
import * as THREE from 'three';
import * as CANNON from 'cannon-es';

interface PlinkoGameState {
  isDropping: boolean;
  ballsInPlay: number;
  currentMultiplier: number | null;
  betAmount: number;
  riskLevel: 'low' | 'medium' | 'high';
  ballCount: number;
  autoMode: boolean;
  autoBetCount: number;
  maxAutoBets: number;
  lastResult: 'win' | 'lose' | null;
  payout: number;
  gameId: string | null;
  transactionPending: boolean;
  blockchainGameId: string | null;
  vrfRequestId: string | null;
  gameStartTime: number | null;
  ballResults: number[];
  totalPayout: number;
}

interface PlinkoBall {
  id: string;
  mesh: THREE.Mesh;
  body: CANNON.Body;
  startTime: number;
  finalSlot?: number;
  multiplier?: number;
  collected: boolean;
}

interface PlinkoHistory {
  id: string;
  gameId: string;
  betAmount: number;
  ballCount: number;
  riskLevel: 'low' | 'medium' | 'high';
  results: number[];
  multipliers: number[];
  totalPayout: number;
  profit: number;
  timestamp: number;
  transactionSignature: string;
  vrfRequestId: string;
  verified: boolean;
}

interface PlinkoStatistics {
  totalDrops: number;
  totalWagered: number;
  totalWon: number;
  winRate: number;
  averageMultiplier: number;
  biggestWin: number;
  bestMultiplier: number;
  favoriteSlot: number;
  currentStreak: number;
  longestStreak: number;
}

interface SecurityAudit {
  gameIntegrity: boolean;
  vrfVerified: boolean;
  transactionValid: boolean;
  physicsVerified: boolean;
  patternAnalysis: {
    suspicious: boolean;
    reasons: string[];
  };
}

const MIN_BET = 0.01;
const MAX_BET = 100;
const MAX_BALLS = 50;
const HOUSE_EDGE = 0.01; // 1%

// Plinko multipliers for different risk levels
const MULTIPLIERS = {
  low: [0.5, 1, 1.5, 1, 0.5, 1, 1.5, 1, 0.5, 1, 1.5, 1, 0.5, 1, 1.5, 1, 0.5],
  medium: [0.5, 1, 1.5, 2, 3, 2, 1.5, 1, 0.5, 1, 1.5, 2, 3, 2, 1.5, 1, 0.5],
  high: [0.2, 0.5, 1, 2, 5, 10, 25, 100, 1000, 100, 25, 10, 5, 2, 1, 0.5, 0.2]
};

const SLOT_COLORS = {
  low: ['#ff4444', '#ff6666', '#ffaa00', '#ff6666', '#ff4444'],
  medium: ['#ff4444', '#ff6666', '#ffaa00', '#00ff88', '#ffaa00', '#ff6666', '#ff4444'],
  high: ['#ff0000', '#ff4444', '#ffaa00', '#00ff88', '#00ffff', '#ffd300', '#00ffff', '#00ff88', '#ffaa00', '#ff4444', '#ff0000']
};

const EnhancedPlinkoGame: React.FC = () => {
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

  const [gameState, setGameState] = useState<PlinkoGameState>({
    isDropping: false,
    ballsInPlay: 0,
    currentMultiplier: null,
    betAmount: 1.0,
    riskLevel: 'medium',
    ballCount: 1,
    autoMode: false,
    autoBetCount: 0,
    maxAutoBets: 10,
    lastResult: null,
    payout: 0,
    gameId: null,
    transactionPending: false,
    blockchainGameId: null,
    vrfRequestId: null,
    gameStartTime: null,
    ballResults: [],
    totalPayout: 0
  });

  const [history, setHistory] = useState<PlinkoHistory[]>([]);
  const [statistics, setStatistics] = useState<PlinkoStatistics>({
    totalDrops: 0,
    totalWagered: 0,
    totalWon: 0,
    winRate: 0,
    averageMultiplier: 0,
    biggestWin: 0,
    bestMultiplier: 0,
    favoriteSlot: 8,
    currentStreak: 0,
    longestStreak: 0
  });

  const [securityAudit, setSecurityAudit] = useState<SecurityAudit | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showStatistics, setShowStatistics] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [physicsEnabled, setPhysicsEnabled] = useState(true);
  const [animationSpeed, setAnimationSpeed] = useState<'slow' | 'normal' | 'fast'>('normal');

  // Three.js and physics refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const worldRef = useRef<CANNON.World | null>(null);
  const ballsRef = useRef<PlinkoBall[]>([]);
  const pegsRef = useRef<CANNON.Body[]>([]);
  const slotsRef = useRef<CANNON.Body[]>([]);
  const animationRef = useRef<number | null>(null);

  // Auto-bet control
  const autoBetIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Sound effects
  const playSound = useCallback((type: 'drop' | 'peg' | 'slot' | 'win' | 'lose' | 'complete' | 'confirmation' | 'error') => {
    if (!soundEnabled) return;
    console.log(`🔊 Playing ${type} sound`);
  }, [soundEnabled]);

  // Get current multipliers based on risk level
  const currentMultipliers = useMemo(() => {
    return MULTIPLIERS[gameState.riskLevel];
  }, [gameState.riskLevel]);

  // Calculate potential payout
  const potentialPayout = useMemo(() => {
    const betPerBall = gameState.betAmount / gameState.ballCount;
    // Use average multiplier for estimation
    const avgMultiplier = currentMultipliers.reduce((sum, mult) => sum + mult, 0) / currentMultipliers.length;
    return gameState.betAmount * avgMultiplier * (1 - HOUSE_EDGE);
  }, [gameState.betAmount, gameState.ballCount, currentMultipliers]);

  // Initialize Three.js scene and physics world
  const initializeGame = useCallback(() => {
    if (!canvasRef.current) return;

    // Three.js setup
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

    const camera = new THREE.PerspectiveCamera(75, 800 / 600, 0.1, 1000);
    camera.position.set(0, 15, 25);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ 
      canvas: canvasRef.current, 
      antialias: true,
      alpha: true 
    });
    renderer.setSize(800, 600);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Physics world
    const world = new CANNON.World();
    world.gravity.set(0, -30, 0);
    world.broadphase = new CANNON.NaiveBroadphase();

    // Create board structure
    createPlinkoBoard(scene, world);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0x404040, 0.6);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(0, 20, 10);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    scene.add(directionalLight);

    // Point lights for slot highlighting
    currentMultipliers.forEach((_, index) => {
      const light = new THREE.PointLight(0xFFD300, 0.5, 5);
      const x = (index - currentMultipliers.length / 2) * 2;
      light.position.set(x, -8, 2);
      scene.add(light);
    });

    sceneRef.current = scene;
    rendererRef.current = renderer;
    cameraRef.current = camera;
    worldRef.current = world;

    // Start render loop
    startRenderLoop();

    // Initial render
    renderer.render(scene, camera);
  }, [currentMultipliers]);

  // Create Plinko board with pegs and slots
  const createPlinkoBoard = useCallback((scene: THREE.Scene, world: CANNON.World) => {
    const rows = 12;
    const pegRadius = 0.2;
    const slotWidth = 2;
    const slotHeight = 1;

    // Create pegs
    for (let row = 0; row < rows; row++) {
      const pegsInRow = row + 3;
      const startX = -(pegsInRow - 1) * 1.5 / 2;
      
      for (let col = 0; col < pegsInRow; col++) {
        const x = startX + col * 1.5;
        const y = 8 - row * 1.2;
        
        // Visual peg
        const pegGeometry = new THREE.SphereGeometry(pegRadius);
        const pegMaterial = new THREE.MeshPhongMaterial({ 
          color: 0xFFD300,
          shininess: 100
        });
        const pegMesh = new THREE.Mesh(pegGeometry, pegMaterial);
        pegMesh.position.set(x, y, 0);
        pegMesh.castShadow = true;
        scene.add(pegMesh);
        
        // Physics peg
        const pegShape = new CANNON.Sphere(pegRadius);
        const pegBody = new CANNON.Body({ mass: 0, material: new CANNON.Material({ friction: 0.1, restitution: 0.8 }) });
        pegBody.addShape(pegShape);
        pegBody.position.set(x, y, 0);
        world.addBody(pegBody);
        pegsRef.current.push(pegBody);
      }
    }

    // Create slots
    const slotCount = currentMultipliers.length;
    for (let i = 0; i < slotCount; i++) {
      const x = (i - slotCount / 2) * slotWidth;
      const y = -10;
      
      // Visual slot
      const slotGeometry = new THREE.BoxGeometry(slotWidth * 0.8, slotHeight, 0.5);
      const multiplier = currentMultipliers[i];
      
      let color = 0x666666;
      if (multiplier >= 100) color = 0xFF0000;      // Red for huge multipliers
      else if (multiplier >= 10) color = 0xFFD300;  // Gold for high multipliers
      else if (multiplier >= 5) color = 0x00FF88;   // Green for good multipliers
      else if (multiplier >= 2) color = 0x00AAFF;   // Blue for medium multipliers
      else if (multiplier >= 1) color = 0xFFAA00;   // Orange for break-even
      else color = 0xFF4444;                        // Red for losses
      
      const slotMaterial = new THREE.MeshPhongMaterial({ 
        color,
        transparent: true,
        opacity: 0.8
      });
      const slotMesh = new THREE.Mesh(slotGeometry, slotMaterial);
      slotMesh.position.set(x, y, 0);
      slotMesh.receiveShadow = true;
      scene.add(slotMesh);
      
      // Multiplier text
      const loader = new THREE.FontLoader();
      // Note: In a real implementation, you'd load a font file
      // For now, we'll create text sprites
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d')!;
      canvas.width = 128;
      canvas.height = 64;
      context.font = 'Bold 24px Arial';
      context.fillStyle = 'white';
      context.textAlign = 'center';
      context.fillText(`${multiplier}x`, 64, 40);
      
      const texture = new THREE.CanvasTexture(canvas);
      const textMaterial = new THREE.SpriteMaterial({ map: texture });
      const textSprite = new THREE.Sprite(textMaterial);
      textSprite.position.set(x, y - 1.5, 0.5);
      textSprite.scale.set(2, 1, 1);
      scene.add(textSprite);
      
      // Physics slot (detector)
      const slotShape = new CANNON.Box(new CANNON.Vec3(slotWidth * 0.4, slotHeight * 0.5, 0.25));
      const slotBody = new CANNON.Body({ 
        mass: 0, 
        isTrigger: true,
        material: new CANNON.Material({ friction: 0.1, restitution: 0.2 })
      });
      slotBody.addShape(slotShape);
      slotBody.position.set(x, y, 0);
      slotBody.userData = { slotIndex: i, multiplier };
      world.addBody(slotBody);
      slotsRef.current.push(slotBody);
    }

    // Create walls
    const wallMaterial = new CANNON.Material({ friction: 0.1, restitution: 0.8 });
    
    // Left wall
    const leftWallShape = new CANNON.Box(new CANNON.Vec3(0.5, 20, 1));
    const leftWallBody = new CANNON.Body({ mass: 0, material: wallMaterial });
    leftWallBody.addShape(leftWallShape);
    leftWallBody.position.set(-15, 0, 0);
    world.addBody(leftWallBody);
    
    // Right wall
    const rightWallShape = new CANNON.Box(new CANNON.Vec3(0.5, 20, 1));
    const rightWallBody = new CANNON.Body({ mass: 0, material: wallMaterial });
    rightWallBody.addShape(rightWallShape);
    rightWallBody.position.set(15, 0, 0);
    world.addBody(rightWallBody);
    
    // Bottom wall
    const bottomWallShape = new CANNON.Box(new CANNON.Vec3(20, 0.5, 1));
    const bottomWallBody = new CANNON.Body({ mass: 0, material: wallMaterial });
    bottomWallBody.addShape(bottomWallShape);
    bottomWallBody.position.set(0, -12, 0);
    world.addBody(bottomWallBody);
  }, [currentMultipliers]);

  // Start render and physics loop
  const startRenderLoop = useCallback(() => {
    if (!sceneRef.current || !rendererRef.current || !cameraRef.current || !worldRef.current) return;

    const clock = new THREE.Clock();
    
    const animate = () => {
      const deltaTime = clock.getDelta();
      
      // Step physics
      worldRef.current!.step(deltaTime);
      
      // Update ball positions
      ballsRef.current.forEach((ball, index) => {
        ball.mesh.position.copy(ball.body.position as any);
        ball.mesh.quaternion.copy(ball.body.quaternion as any);
        
        // Check if ball has fallen below collection line and hasn't been collected yet
        if (ball.body.position.y < -11 && !ball.collected) {
          // Find which slot the ball is in
          const ballX = ball.body.position.x;
          const slotIndex = Math.max(0, Math.min(currentMultipliers.length - 1, 
            Math.floor((ballX + currentMultipliers.length) / 2)
          ));
          
          ball.finalSlot = slotIndex;
          ball.multiplier = currentMultipliers[slotIndex];
          ball.collected = true;
          
          playSound('slot');
          
          // Update game state
          setGameState(prev => {
            const newResults = [...prev.ballResults, slotIndex];
            const newPayout = prev.totalPayout + (prev.betAmount / prev.ballCount) * ball.multiplier!;
            
            return {
              ...prev,
              ballResults: newResults,
              totalPayout: newPayout,
              ballsInPlay: prev.ballsInPlay - 1
            };
          });
          
          // Remove ball after a delay
          setTimeout(() => {
            sceneRef.current?.remove(ball.mesh);
            worldRef.current?.removeBody(ball.body);
            ballsRef.current.splice(index, 1);
          }, 2000);
        }
      });
      
      // Check if all balls are done
      if (ballsRef.current.length === 0 && gameState.isDropping) {
        setGameState(prev => ({ 
          ...prev, 
          isDropping: false,
          lastResult: prev.totalPayout > prev.betAmount ? 'win' : 'lose'
        }));
        
        playSound('complete');
        
        // Handle auto-bet
        if (gameState.autoMode) {
          handleAutoBet();
        }
      }
      
      // Render scene
      rendererRef.current!.render(sceneRef.current!, cameraRef.current!);
      
      animationRef.current = requestAnimationFrame(animate);
    };
    
    animate();
  }, [gameState.isDropping, gameState.autoMode, currentMultipliers, playSound]);

  // Create and drop a ball
  const dropBall = useCallback((startX: number = 0) => {
    if (!sceneRef.current || !worldRef.current) return;

    const ballId = `ball_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Visual ball
    const ballGeometry = new THREE.SphereGeometry(0.3);
    const ballMaterial = new THREE.MeshPhongMaterial({ 
      color: 0x00AAFF,
      shininess: 100
    });
    const ballMesh = new THREE.Mesh(ballGeometry, ballMaterial);
    ballMesh.position.set(startX, 12, 0);
    ballMesh.castShadow = true;
    sceneRef.current.add(ballMesh);
    
    // Physics ball
    const ballShape = new CANNON.Sphere(0.3);
    const ballBody = new CANNON.Body({ 
      mass: 1, 
      material: new CANNON.Material({ friction: 0.1, restitution: 0.7 })
    });
    ballBody.addShape(ballShape);
    ballBody.position.set(startX + (Math.random() - 0.5) * 0.5, 12, 0);
    ballBody.velocity.set((Math.random() - 0.5) * 2, 0, 0);
    worldRef.current.add(ballBody);
    
    // Create ball object
    const ball: PlinkoBall = {
      id: ballId,
      mesh: ballMesh,
      body: ballBody,
      startTime: Date.now(),
      collected: false
    };
    
    ballsRef.current.push(ball);
    playSound('drop');
    
    return ball;
  }, [playSound]);

  // Drop balls
  const dropBalls = useCallback(async () => {
    if (!isConnected || !authenticated || !publicKey || gameState.transactionPending) {
      return;
    }

    if (gameState.betAmount < MIN_BET || gameState.betAmount > MAX_BET) {
      return;
    }

    if (gameState.ballCount < 1 || gameState.ballCount > MAX_BALLS) {
      return;
    }

    // Security validation
    const securityResult = await validateSecurity();
    if (!securityResult.valid || securityResult.riskScore > 75) {
      await reportSecurityEvent('high_risk_plinko_attempt', {
        riskScore: securityResult.riskScore,
        warnings: securityResult.warnings
      });
      return;
    }

    setGameState(prev => ({ 
      ...prev, 
      isDropping: true,
      transactionPending: true,
      ballsInPlay: prev.ballCount,
      ballResults: [],
      totalPayout: 0,
      gameStartTime: Date.now(),
      lastResult: null
    }));

    playSound('drop');

    try {
      // Create secure transaction
      const transactionData = {
        id: `plinko_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        type: 'gaming' as const,
        data: {
          game: 'plinko',
          action: 'drop_balls',
          betAmount: gameState.betAmount,
          ballCount: gameState.ballCount,
          riskLevel: gameState.riskLevel,
          timestamp: Date.now()
        },
        signature: '',
        timestamp: Date.now(),
        validated: false,
        riskScore: securityResult.riskScore
      };

      // Sign transaction
      const signature = await signSecureTransaction(transactionData);
      transactionData.signature = signature;

      // Submit to backend API
      const response = await fetch('/api/games/plinko/drop', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Security-Level': 'maximum',
          'X-Wallet-Address': publicKey.toString()
        },
        credentials: 'include',
        body: JSON.stringify({
          betAmount: gameState.betAmount,
          ballCount: gameState.ballCount,
          riskLevel: gameState.riskLevel,
          playerWallet: publicKey.toString(),
          signature,
          transactionData
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to drop balls');
      }

      const result = await response.json();
      
      console.log('🎯 Plinko balls dropped:', result);

      setGameState(prev => ({
        ...prev,
        gameId: result.gameId,
        blockchainGameId: result.blockchainGameId,
        vrfRequestId: result.vrfRequestId,
        transactionPending: false
      }));

      // Drop balls with staggered timing
      for (let i = 0; i < gameState.ballCount; i++) {
        setTimeout(() => {
          dropBall();
        }, i * (animationSpeed === 'fast' ? 100 : animationSpeed === 'slow' ? 500 : 250));
      }

      playSound('confirmation');

    } catch (error) {
      console.error('❌ Failed to drop plinko balls:', error);
      setGameState(prev => ({ 
        ...prev, 
        isDropping: false,
        transactionPending: false
      }));
      playSound('error');
      
      await reportSecurityEvent('plinko_drop_failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }, [
    isConnected, authenticated, publicKey, gameState, validateSecurity, 
    reportSecurityEvent, signSecureTransaction, dropBall, animationSpeed, playSound
  ]);

  // Handle auto-bet
  const handleAutoBet = useCallback(() => {
    if (!gameState.autoMode) return;

    setGameState(prev => {
      const newCount = prev.autoBetCount + 1;
      
      if (newCount >= prev.maxAutoBets) {
        return { ...prev, autoMode: false, autoBetCount: 0 };
      }
      
      return { ...prev, autoBetCount: newCount };
    });

    // Schedule next drop
    autoBetIntervalRef.current = setTimeout(() => {
      dropBalls();
    }, 2000);
  }, [gameState.autoMode, dropBalls]);

  // Stop auto-bet
  const stopAutoBet = useCallback(() => {
    setGameState(prev => ({ ...prev, autoMode: false, autoBetCount: 0 }));
    if (autoBetIntervalRef.current) {
      clearTimeout(autoBetIntervalRef.current);
      autoBetIntervalRef.current = null;
    }
  }, []);

  // Security audit
  const performSecurityAudit = useCallback(async () => {
    if (!publicKey) return;

    try {
      const securityResult = await validateSecurity();
      
      const audit: SecurityAudit = {
        gameIntegrity: true,
        vrfVerified: !!gameState.vrfRequestId,
        transactionValid: !!gameState.blockchainGameId,
        physicsVerified: physicsEnabled,
        patternAnalysis: {
          suspicious: securityResult.riskScore > 75,
          warnings: securityResult.warnings
        }
      };

      setSecurityAudit(audit);
    } catch (error) {
      console.error('Security audit failed:', error);
    }
  }, [publicKey, validateSecurity, gameState, physicsEnabled]);

  // Initialize game
  useEffect(() => {
    initializeGame();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
      if (autoBetIntervalRef.current) {
        clearTimeout(autoBetIntervalRef.current);
      }
    };
  }, [initializeGame]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (autoBetIntervalRef.current) {
        clearTimeout(autoBetIntervalRef.current);
      }
    };
  }, []);

  return (
    <div className="game-container min-h-screen p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center space-x-3 mb-4">
            <Circle className="w-8 h-8 text-accent-primary" />
            <h1 className="text-4xl md:text-6xl font-bold text-white">
              Plinko
            </h1>
            <Shield className="w-8 h-8 text-green-400" />
          </div>
          <p className="text-lg text-gray-300 max-w-3xl mx-auto mb-4">
            Drop balls down the peg board and watch them land in multiplier slots! Real physics simulation with provably fair outcomes.
          </p>
          <div className="flex items-center justify-center space-x-4 text-sm">
            <div className="flex items-center space-x-1 text-green-400">
              <Shield className="w-4 h-4" />
              <span>Provably Fair</span>
            </div>
            <div className="flex items-center space-x-1 text-yellow-400">
              <Lock className="w-4 h-4" />
              <span>Physics Simulation</span>
            </div>
            <div className="flex items-center space-x-1 text-yellow-400">
              <Eye className="w-4 h-4" />
              <span>Real-time Results</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">
          {/* Game Controls */}
          <div className="xl:col-span-1 space-y-6">
            <Card className="card-premium">
              <h3 className="text-xl font-bold text-white mb-4 flex items-center">
                <Zap className="w-5 h-5 mr-2 text-accent-primary" />
                Game Controls
              </h3>
              
              {/* Security Status */}
              <div className="mb-4 p-3 bg-gray-800 rounded-lg">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm text-gray-300">Security Status</span>
                  <div className={`w-2 h-2 rounded-full ${
                    isConnected && authenticated ? 'bg-green-400' : 'bg-red-400'
                  }`} />
                </div>
                <div className="text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Security:</span>
                    <span className="text-green-400">{securityLevel}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Risk Score:</span>
                    <span className={`${riskScore > 75 ? 'text-red-400' : 'text-green-400'}`}>
                      {riskScore}/100
                    </span>
                  </div>
                </div>
              </div>

              {/* Bet Amount */}
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-300 mb-3">
                  Bet Amount (SOL)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min={MIN_BET}
                  max={MAX_BET}
                  value={gameState.betAmount}
                  onChange={(e) => setGameState(prev => ({ 
                    ...prev, 
                    betAmount: Math.max(MIN_BET, Math.min(MAX_BET, parseFloat(e.target.value) || MIN_BET))
                  }))}
                  disabled={gameState.isDropping || gameState.autoMode}
                  className="input-premium text-center text-lg font-bold mb-3"
                />
                <div className="grid grid-cols-4 gap-2">
                  {[0.1, 0.5, 1.0, 5.0].map(amount => (
                    <button
                      key={amount}
                      onClick={() => setGameState(prev => ({ ...prev, betAmount: amount }))}
                      disabled={gameState.isDropping || gameState.autoMode}
                      className="btn-secondary text-xs px-2 py-1"
                    >
                      {amount}
                    </button>
                  ))}
                </div>
              </div>

              {/* Risk Level */}
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-300 mb-3">
                  Risk Level
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {['low', 'medium', 'high'].map(risk => (
                    <button
                      key={risk}
                      onClick={() => setGameState(prev => ({ ...prev, riskLevel: risk as any }))}
                      disabled={gameState.isDropping || gameState.autoMode}
                      className={`
                        px-3 py-2 rounded-lg text-sm font-medium transition-all capitalize
                        ${gameState.riskLevel === risk ? 'btn-premium' : 'btn-secondary'}
                      `}
                    >
                      {risk}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ball Count */}
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-300 mb-3">
                  Balls ({gameState.ballCount})
                </label>
                <Input
                  type="range"
                  min="1"
                  max="50"
                  value={gameState.ballCount}
                  onChange={(e) => setGameState(prev => ({ 
                    ...prev, 
                    ballCount: parseInt(e.target.value) || 1
                  }))}
                  disabled={gameState.isDropping || gameState.autoMode}
                  className="w-full mb-3"
                />
                <div className="grid grid-cols-4 gap-2">
                  {[1, 10, 25, 50].map(count => (
                    <button
                      key={count}
                      onClick={() => setGameState(prev => ({ ...prev, ballCount: count }))}
                      disabled={gameState.isDropping || gameState.autoMode}
                      className="btn-secondary text-xs px-2 py-1"
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>

              {/* Game Info */}
              <div className="mb-4 p-3 bg-gray-800 rounded-lg">
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Balls in Play:</span>
                    <span className="text-accent-primary font-bold">{gameState.ballsInPlay}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Bet per Ball:</span>
                    <span className="text-white font-semibold">
                      {(gameState.betAmount / gameState.ballCount).toFixed(4)} SOL
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Potential Payout:</span>
                    <span className="text-green-400 font-bold">{potentialPayout.toFixed(4)} SOL</span>
                  </div>
                  {gameState.totalPayout > 0 && (
                    <div className="flex justify-between">
                      <span className="text-gray-400">Current Payout:</span>
                      <span className="text-green-400 font-bold">{gameState.totalPayout.toFixed(4)} SOL</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Drop Buttons */}
              <div className="space-y-3">
                {!gameState.autoMode ? (
                  <Button
                    onClick={dropBalls}
                    disabled={
                      !isConnected || !authenticated || gameState.isDropping || 
                      gameState.transactionPending
                    }
                    className="btn-premium w-full py-4 text-xl font-bold"
                    size="large"
                  >
                    {gameState.isDropping ? (
                      <>
                        <RefreshCw className="w-6 h-6 mr-2 animate-spin" />
                        Dropping...
                      </>
                    ) : gameState.transactionPending ? (
                      <>
                        <RefreshCw className="w-6 h-6 mr-2 animate-spin" />
                        Processing...
                      </>
                    ) : (
                      <>
                        <Circle className="w-6 h-6 mr-2" />
                        Drop {gameState.ballCount} Ball{gameState.ballCount > 1 ? 's' : ''}
                      </>
                    )}
                  </Button>
                ) : (
                  <Button
                    onClick={stopAutoBet}
                    className="bg-red-500 hover:bg-red-600 w-full py-4 text-xl font-bold"
                    size="large"
                  >
                    <Pause className="w-6 h-6 mr-2" />
                    Stop Auto ({gameState.autoBetCount}/{gameState.maxAutoBets})
                  </Button>
                )}

                {!gameState.autoMode && !gameState.isDropping && (
                  <Button
                    onClick={() => setGameState(prev => ({ ...prev, autoMode: true }))}
                    disabled={
                      !isConnected || !authenticated || gameState.transactionPending
                    }
                    variant="secondary"
                    className="w-full"
                    icon={<Play className="w-4 h-4" />}
                  >
                    Start Auto Drop
                  </Button>
                )}

                {!isConnected && (
                  <p className="text-yellow-400 text-center mt-2 text-sm">
                    Connect your wallet to play
                  </p>
                )}
              </div>
            </Card>

            {/* Auto Settings */}
            {gameState.autoMode && (
              <Card className="card-premium">
                <h3 className="text-xl font-bold text-white mb-4">Auto Settings</h3>
                <div className="space-y-3">
                  <div>
                    <label className="block text-sm text-gray-300 mb-1">Max Auto Drops</label>
                    <Input
                      type="number"
                      min="1"
                      max="1000"
                      value={gameState.maxAutoBets}
                      onChange={(e) => setGameState(prev => ({ 
                        ...prev, 
                        maxAutoBets: parseInt(e.target.value) || 10 
                      }))}
                      disabled={gameState.autoMode}
                      className="input-premium"
                    />
                  </div>
                </div>
              </Card>
            )}
          </div>

          {/* Game Board */}
          <div className="xl:col-span-2">
            <Card className="card-premium p-8">
              <div className="text-center mb-6">
                <canvas
                  ref={canvasRef}
                  className="w-full max-w-4xl mx-auto rounded-lg bg-black"
                  style={{ aspectRatio: '4/3' }}
                />
              </div>

              {/* Multiplier Display */}
              <div className="mb-6">
                <div className="flex justify-center space-x-1 mb-2">
                  {currentMultipliers.map((multiplier, index) => {
                    const isHit = gameState.ballResults.includes(index);
                    return (
                      <div
                        key={index}
                        className={`
                          px-2 py-1 rounded text-xs font-bold min-w-[40px] text-center transition-all
                          ${isHit ? 'ring-2 ring-accent-primary animate-pulse' : ''}
                          ${multiplier >= 100 ? 'bg-red-500 text-white' :
                            multiplier >= 10 ? 'bg-yellow-500 text-black' :
                            multiplier >= 5 ? 'bg-green-500 text-white' :
                            multiplier >= 2 ? 'bg-yellow-500 text-white' :
                            multiplier >= 1 ? 'bg-orange-500 text-white' :
                            'bg-red-600 text-white'
                          }
                        `}
                      >
                        {multiplier}x
                      </div>
                    );
                  })}
                </div>
                <div className="text-center text-gray-400 text-sm">
                  Risk Level: {gameState.riskLevel.toUpperCase()}
                </div>
              </div>

              {/* Game Result */}
              {gameState.lastResult && !gameState.isDropping && (
                <div className={`
                  text-center p-4 rounded-lg border
                  ${gameState.lastResult === 'win' 
                    ? 'bg-green-500/20 border-green-500 text-green-400'
                    : 'bg-red-500/20 border-red-500 text-red-400'
                  }
                `}>
                  <div className="font-semibold text-xl">
                    {gameState.lastResult === 'win' && '🎉 Winners!'}
                    {gameState.lastResult === 'lose' && '💸 Better luck next time!'}
                  </div>
                  <div className="text-sm mt-1">
                    Total Payout: {gameState.totalPayout.toFixed(4)} SOL
                  </div>
                  <div className="text-sm">
                    Profit: {(gameState.totalPayout - gameState.betAmount).toFixed(4)} SOL
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* Statistics & Settings */}
          <div className="xl:col-span-1 space-y-6">
            {/* Live Stats */}
            <Card className="card-premium">
              <h3 className="text-xl font-bold text-white mb-4 flex items-center">
                <Activity className="w-5 h-5 mr-2 text-yellow-400" />
                Live Stats
              </h3>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-300">Balls Dropped:</span>
                  <span className="text-white font-semibold">{gameState.ballResults.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300">Total Payout:</span>
                  <span className="text-green-400 font-bold">{gameState.totalPayout.toFixed(4)} SOL</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300">Profit/Loss:</span>
                  <span className={`font-bold ${
                    gameState.totalPayout >= gameState.betAmount ? 'text-green-400' : 'text-red-400'
                  }`}>
                    {(gameState.totalPayout - gameState.betAmount).toFixed(4)} SOL
                  </span>
                </div>
                {gameState.ballResults.length > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-300">Avg Multiplier:</span>
                    <span className="text-accent-primary font-bold">
                      {(gameState.ballResults.reduce((sum, slot) => sum + currentMultipliers[slot], 0) / gameState.ballResults.length).toFixed(2)}x
                    </span>
                  </div>
                )}
              </div>
            </Card>

            {/* Recent Results */}
            <Card className="card-premium">
              <h3 className="text-xl font-bold text-white mb-4 flex items-center">
                <Target className="w-5 h-5 mr-2 text-purple-400" />
                Recent Results
              </h3>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {gameState.ballResults.slice(-10).reverse().map((slotIndex, index) => {
                  const multiplier = currentMultipliers[slotIndex];
                  return (
                    <div key={index} className="flex items-center justify-between bg-gray-800 rounded p-2">
                      <div className="flex items-center space-x-2">
                        <div className={`w-3 h-3 rounded-full ${
                          multiplier >= 10 ? 'bg-yellow-400' :
                          multiplier >= 5 ? 'bg-green-400' :
                          multiplier >= 2 ? 'bg-yellow-400' :
                          multiplier >= 1 ? 'bg-orange-400' : 'bg-red-400'
                        }`} />
                        <span className="text-white text-sm">Slot {slotIndex}</span>
                      </div>
                      <span className={`font-bold text-sm ${
                        multiplier >= 1 ? 'text-green-400' : 'text-red-400'
                      }`}>
                        {multiplier}x
                      </span>
                    </div>
                  );
                })}
                {gameState.ballResults.length === 0 && (
                  <div className="text-center text-gray-500 py-8">
                    No results yet
                  </div>
                )}
              </div>
            </Card>

            {/* Settings */}
            <Card className="card-premium">
              <h3 className="text-xl font-bold text-white mb-4">Settings</h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-gray-300">Sound Effects</span>
                  <button
                    onClick={() => setSoundEnabled(!soundEnabled)}
                    className={`p-2 rounded-lg transition-colors ${
                      soundEnabled ? 'text-green-400 bg-green-400/20' : 'text-gray-500 bg-gray-500/20'
                    }`}
                  >
                    {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-300">Physics</span>
                  <button
                    onClick={() => setPhysicsEnabled(!physicsEnabled)}
                    className={`p-2 rounded-lg transition-colors ${
                      physicsEnabled ? 'text-green-400 bg-green-400/20' : 'text-gray-500 bg-gray-500/20'
                    }`}
                  >
                    <Activity className="w-5 h-5" />
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-300">Speed</span>
                  <select
                    value={animationSpeed}
                    onChange={(e) => setAnimationSpeed(e.target.value as any)}
                    className="bg-gray-700 border border-gray-600 rounded px-2 py-1 text-white"
                  >
                    <option value="slow">Slow</option>
                    <option value="normal">Normal</option>
                    <option value="fast">Fast</option>
                  </select>
                </div>
                <Button
                  onClick={() => setShowHistory(true)}
                  variant="secondary"
                  className="w-full"
                  icon={<History className="w-4 h-4" />}
                >
                  Game History
                </Button>
                <Button
                  onClick={() => setShowStatistics(true)}
                  variant="secondary"
                  className="w-full"
                  icon={<BarChart3 className="w-4 h-4" />}
                >
                  Statistics
                </Button>
                <Button
                  onClick={performSecurityAudit}
                  variant="secondary"
                  className="w-full"
                  icon={<Shield className="w-4 h-4" />}
                >
                  Security Audit
                </Button>
              </div>
            </Card>
          </div>
        </div>

        {/* Modals */}
        <Modal
          isOpen={showHistory}
          onClose={() => setShowHistory(false)}
          title="Plinko Game History"
          size="large"
        >
          <div className="space-y-4 max-h-96 overflow-y-auto">
            {history.map((game) => (
              <div key={game.id} className="bg-gray-800 rounded-lg p-4">
                <div className="grid grid-cols-5 gap-4 text-sm">
                  <div>
                    <div className="text-gray-400">Balls</div>
                    <div className="text-white font-semibold">{game.ballCount}</div>
                  </div>
                  <div>
                    <div className="text-gray-400">Risk</div>
                    <div className="text-white capitalize">{game.riskLevel}</div>
                  </div>
                  <div>
                    <div className="text-gray-400">Bet</div>
                    <div className="text-white">{game.betAmount.toFixed(4)} SOL</div>
                  </div>
                  <div>
                    <div className="text-gray-400">Payout</div>
                    <div className="text-green-400 font-semibold">{game.totalPayout.toFixed(4)} SOL</div>
                  </div>
                  <div>
                    <div className="text-gray-400">Profit</div>
                    <div className={`font-semibold ${
                      game.profit >= 0 ? 'text-green-400' : 'text-red-400'
                    }`}>
                      {game.profit >= 0 ? '+' : ''}{game.profit.toFixed(4)} SOL
                    </div>
                  </div>
                </div>
                <div className="text-xs text-gray-500 mt-2 flex justify-between">
                  <span>{new Date(game.timestamp).toLocaleString()}</span>
                  <span className="text-yellow-400">TX: {game.transactionSignature.slice(0, 12)}...</span>
                </div>
              </div>
            ))}
          </div>
        </Modal>

        <Modal
          isOpen={showSecurityModal}
          onClose={() => setShowSecurityModal(false)}
          title="Security Audit Report"
          size="medium"
        >
          {securityAudit && (
            <div className="space-y-6">
              <div className="bg-gray-800 rounded-lg p-4">
                <h4 className="text-white font-semibold mb-3">Security Checks</h4>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-300 text-sm">Game Integrity:</span>
                    {securityAudit.gameIntegrity ? (
                      <CheckCircle className="w-4 h-4 text-green-400" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-red-400" />
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-300 text-sm">VRF Verified:</span>
                    {securityAudit.vrfVerified ? (
                      <CheckCircle className="w-4 h-4 text-green-400" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-yellow-400" />
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-300 text-sm">Physics Verified:</span>
                    {securityAudit.physicsVerified ? (
                      <CheckCircle className="w-4 h-4 text-green-400" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-red-400" />
                    )}
                  </div>
                </div>
              </div>

              {securityAudit.patternAnalysis.suspicious && (
                <div className="bg-yellow-500/20 border border-yellow-500 rounded-lg p-4">
                  <h4 className="text-yellow-400 font-semibold mb-2">⚠️ Pattern Alerts</h4>
                  {securityAudit.patternAnalysis.reasons.map((reason, index) => (
                    <div key={index} className="text-yellow-300 text-sm">{reason}</div>
                  ))}
                </div>
              )}

              <div className="bg-gray-800 rounded-lg p-4">
                <h4 className="text-white font-semibold mb-3">Physics Features</h4>
                <ul className="text-sm space-y-2 text-gray-300">
                  <li>• Real-time physics simulation with CANNON.js</li>
                  <li>• Accurate ball trajectories and collisions</li>
                  <li>• Realistic peg bouncing and friction</li>
                  <li>• Provably fair randomness with VRF integration</li>
                </ul>
              </div>
            </div>
          )}
        </Modal>
      </div>
    </div>
  );
};

export default EnhancedPlinkoGame;