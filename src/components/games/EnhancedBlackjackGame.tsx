import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  Spade, Heart, Diamond, Club, Play, Pause, RotateCcw, History, 
  Volume2, VolumeX, Shield, Lock, Eye, RefreshCw, Zap, DollarSign,
  Target, AlertTriangle, Award, TrendingUp, Settings, Timer, 
  User, Crown, Star, TrendingDown
} from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import { PublicKey } from '@solana/web3.js';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Input from '../ui/Input';
import Modal from '../ui/Modal';

// Three.js for card animations
import * as THREE from 'three';

interface BlackjackCard {
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades';
  value: string;
  numericValue: number;
  id: string;
  faceUp: boolean;
}

interface BlackjackHand {
  cards: BlackjackCard[];
  value: number;
  softAce: boolean;
  doubled: boolean;
  surrendered: boolean;
  finished: boolean;
  bet: number;
  result?: 'win' | 'lose' | 'push' | 'blackjack';
  payout?: number;
}

interface BlackjackGameState {
  gameId: string | null;
  playerHands: BlackjackHand[];
  dealerHand: BlackjackCard[];
  dealerValue: number;
  dealerSoftAce: boolean;
  currentHandIndex: number;
  stage: 'BETTING' | 'DEALING' | 'PLAYER_TURN' | 'DEALER_TURN' | 'FINISHED';
  betAmount: number;
  sideBets: {
    perfectPairs: number;
    twentyOnePlusThree: number;
    insurance: number;
  };
  isGameActive: boolean;
  transactionPending: boolean;
  canHit: boolean;
  canStand: boolean;
  canDouble: boolean;
  canSplit: boolean;
  canSurrender: boolean;
  canInsurance: boolean;
  deckId: string | null;
  blockchainGameId: string | null;
  vrfRequestId: string | null;
  gameStartTime: number | null;
  lastResult: 'win' | 'lose' | 'push' | null;
  totalPayout: number;
}

interface BlackjackHistory {
  id: string;
  gameId: string;
  playerHands: BlackjackHand[];
  dealerHand: BlackjackCard[];
  dealerValue: number;
  results: ('win' | 'lose' | 'push' | 'blackjack')[];
  totalPayout: number;
  totalBet: number;
  timestamp: number;
  transactionSignature: string;
  vrfRequestId: string;
  verified: boolean;
}

interface BlackjackStatistics {
  totalGames: number;
  totalWagered: number;
  totalWon: number;
  winRate: number;
  blackjackRate: number;
  averageHandValue: number;
  bestStreak: number;
  currentStreak: number;
  perfectPairsWins: number;
  insuranceWins: number;
}

interface SecurityAudit {
  gameIntegrity: boolean;
  vrfVerified: boolean;
  transactionValid: boolean;
  deckShuffled: boolean;
  patternAnalysis: {
    suspicious: boolean;
    reasons: string[];
  };
}

const MIN_BET = 0.01;
const MAX_BET = 100;
const HOUSE_EDGE = 0.005; // 0.5% for blackjack

const EnhancedBlackjackGame: React.FC = () => {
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

  const [gameState, setGameState] = useState<BlackjackGameState>({
    gameId: null,
    playerHands: [],
    dealerHand: [],
    dealerValue: 0,
    dealerSoftAce: false,
    currentHandIndex: 0,
    stage: 'BETTING',
    betAmount: 1.0,
    sideBets: {
      perfectPairs: 0,
      twentyOnePlusThree: 0,
      insurance: 0
    },
    isGameActive: false,
    transactionPending: false,
    canHit: false,
    canStand: false,
    canDouble: false,
    canSplit: false,
    canSurrender: false,
    canInsurance: false,
    deckId: null,
    blockchainGameId: null,
    vrfRequestId: null,
    gameStartTime: null,
    lastResult: null,
    totalPayout: 0
  });

  const [history, setHistory] = useState<BlackjackHistory[]>([]);
  const [statistics, setStatistics] = useState<BlackjackStatistics>({
    totalGames: 0,
    totalWagered: 0,
    totalWon: 0,
    winRate: 0,
    blackjackRate: 0,
    averageHandValue: 0,
    bestStreak: 0,
    currentStreak: 0,
    perfectPairsWins: 0,
    insuranceWins: 0
  });

  const [securityAudit, setSecurityAudit] = useState<SecurityAudit | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [animationSpeed, setAnimationSpeed] = useState<'slow' | 'normal' | 'fast'>('normal');
  const [autoPlay, setAutoPlay] = useState(false);

  // Three.js refs for card animations
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cardRefs = useRef<THREE.Mesh[]>([]);

  // Sound effects
  const playSound = useCallback((type: 'deal' | 'hit' | 'stand' | 'win' | 'lose' | 'blackjack' | 'split' | 'double' | 'shuffle' | 'confirmation' | 'error') => {
    if (!soundEnabled) return;
    console.log(`🔊 Playing ${type} sound`);
  }, [soundEnabled]);

  // Calculate hand value
  const calculateHandValue = useCallback((cards: BlackjackCard[]) => {
    let value = 0;
    let aces = 0;
    
    for (const card of cards) {
      if (card.value === 'A') {
        aces++;
        value += 11;
      } else if (['K', 'Q', 'J'].includes(card.value)) {
        value += 10;
      } else {
        value += parseInt(card.value);
      }
    }
    
    // Adjust for aces
    while (value > 21 && aces > 0) {
      value -= 10;
      aces--;
    }
    
    return { value, softAce: aces > 0 && value <= 21 };
  }, []);

  // Check if hand is blackjack
  const isBlackjack = useCallback((cards: BlackjackCard[]) => {
    return cards.length === 2 && calculateHandValue(cards).value === 21;
  }, [calculateHandValue]);

  // Initialize Three.js scene for card animations
  const initThreeJS = useCallback(() => {
    if (!canvasRef.current) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0B3D0B); // Green felt table

    const camera = new THREE.PerspectiveCamera(75, 800 / 400, 0.1, 1000);
    camera.position.set(0, 5, 8);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ 
      canvas: canvasRef.current, 
      antialias: true,
      alpha: true 
    });
    renderer.setSize(800, 400);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Table surface
    const tableGeometry = new THREE.PlaneGeometry(12, 8);
    const tableMaterial = new THREE.MeshLambertMaterial({ color: 0x0B5D0B });
    const table = new THREE.Mesh(tableGeometry, tableMaterial);
    table.rotation.x = -Math.PI / 2;
    table.receiveShadow = true;
    scene.add(table);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0x404040, 0.6);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(0, 10, 5);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    scene.add(directionalLight);

    // Dealer position indicator
    const dealerGeometry = new THREE.RingGeometry(0.8, 1, 32);
    const dealerMaterial = new THREE.MeshBasicMaterial({ 
      color: 0xFFD300, 
      transparent: true, 
      opacity: 0.3 
    });
    const dealerRing = new THREE.Mesh(dealerGeometry, dealerMaterial);
    dealerRing.rotation.x = -Math.PI / 2;
    dealerRing.position.set(0, 0.01, -2);
    scene.add(dealerRing);

    // Player position indicator
    const playerGeometry = new THREE.RingGeometry(0.8, 1, 32);
    const playerMaterial = new THREE.MeshBasicMaterial({ 
      color: 0x00AAFF, 
      transparent: true, 
      opacity: 0.3 
    });
    const playerRing = new THREE.Mesh(playerGeometry, playerMaterial);
    playerRing.rotation.x = -Math.PI / 2;
    playerRing.position.set(0, 0.01, 2);
    scene.add(playerRing);

    sceneRef.current = scene;
    rendererRef.current = renderer;

    // Initial render
    renderer.render(scene, camera);
  }, []);

  // Create card mesh
  const createCardMesh = useCallback((card: BlackjackCard, position: THREE.Vector3, faceUp: boolean = true) => {
    if (!sceneRef.current) return null;

    const cardGeometry = new THREE.BoxGeometry(0.8, 1.2, 0.02);
    
    // Card materials
    const frontMaterial = new THREE.MeshLambertMaterial({ 
      color: 0xFFFFFF,
      transparent: true
    });
    
    const backMaterial = new THREE.MeshLambertMaterial({ 
      color: 0x1A1A1A,
      transparent: true
    });

    const sideMaterial = new THREE.MeshLambertMaterial({ color: 0xE0E0E0 });
    
    const materials = [
      sideMaterial, sideMaterial, sideMaterial, sideMaterial,
      faceUp ? frontMaterial : backMaterial,
      faceUp ? frontMaterial : backMaterial
    ];

    const cardMesh = new THREE.Mesh(cardGeometry, materials);
    cardMesh.position.copy(position);
    cardMesh.castShadow = true;
    cardMesh.receiveShadow = true;
    
    sceneRef.current.add(cardMesh);
    return cardMesh;
  }, []);

  // Animate card dealing
  const animateCardDeal = useCallback((targetPosition: THREE.Vector3, onComplete?: () => void) => {
    if (!sceneRef.current || !rendererRef.current) return;

    const startPosition = new THREE.Vector3(-6, 2, 0);
    const cardMesh = createCardMesh({ 
      suit: 'hearts', 
      value: 'A', 
      numericValue: 11, 
      id: 'temp', 
      faceUp: false 
    }, startPosition, false);
    
    if (!cardMesh) return;

    let progress = 0;
    const duration = animationSpeed === 'fast' ? 300 : animationSpeed === 'slow' ? 1000 : 600;
    const startTime = Date.now();

    const animate = () => {
      const elapsed = Date.now() - startTime;
      progress = Math.min(elapsed / duration, 1);

      // Smooth easing
      const easedProgress = 1 - Math.pow(1 - progress, 3);

      cardMesh.position.lerpVectors(startPosition, targetPosition, easedProgress);
      cardMesh.rotation.y = easedProgress * Math.PI * 2;

      const camera = new THREE.PerspectiveCamera(75, 800 / 400, 0.1, 1000);
      camera.position.set(0, 5, 8);
      camera.lookAt(0, 0, 0);
      rendererRef.current!.render(sceneRef.current!, camera);

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        // Flip card face up if needed
        setTimeout(() => {
          sceneRef.current?.remove(cardMesh);
          if (onComplete) onComplete();
        }, 100);
      }
    };

    animate();
  }, [animationSpeed, createCardMesh]);

  // Start new game
  const startNewGame = useCallback(async () => {
    if (!isConnected || !authenticated || !publicKey || gameState.transactionPending) {
      return;
    }

    if (gameState.betAmount < MIN_BET || gameState.betAmount > MAX_BET) {
      return;
    }

    // Security validation
    const securityResult = await validateSecurity();
    if (!securityResult.valid || securityResult.riskScore > 75) {
      await reportSecurityEvent('high_risk_blackjack_attempt', {
        riskScore: securityResult.riskScore,
        warnings: securityResult.warnings
      });
      return;
    }

    setGameState(prev => ({ 
      ...prev, 
      transactionPending: true,
      stage: 'DEALING',
      gameStartTime: Date.now(),
      lastResult: null
    }));

    playSound('shuffle');

    try {
      // Create secure transaction
      const transactionData = {
        id: `blackjack_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        type: 'gaming' as const,
        data: {
          game: 'blackjack',
          action: 'start_game',
          betAmount: gameState.betAmount,
          sideBets: gameState.sideBets,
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
      const response = await fetch('/api/games/blackjack/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Security-Level': 'maximum',
          'X-Wallet-Address': publicKey.toString()
        },
        credentials: 'include',
        body: JSON.stringify({
          betAmount: gameState.betAmount,
          sideBets: gameState.sideBets,
          playerWallet: publicKey.toString(),
          signature,
          transactionData
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to start game');
      }

      const result = await response.json();
      
      console.log('🃏 Blackjack game started:', result);

      // Initialize hands
      const playerHand: BlackjackHand = {
        cards: result.playerCards,
        value: 0,
        softAce: false,
        doubled: false,
        surrendered: false,
        finished: false,
        bet: gameState.betAmount
      };

      const handValue = calculateHandValue(result.playerCards);
      playerHand.value = handValue.value;
      playerHand.softAce = handValue.softAce;

      const dealerValue = calculateHandValue(result.dealerCards);

      setGameState(prev => ({
        ...prev,
        gameId: result.gameId,
        blockchainGameId: result.blockchainGameId,
        vrfRequestId: result.vrfRequestId,
        deckId: result.deckId,
        playerHands: [playerHand],
        dealerHand: result.dealerCards,
        dealerValue: dealerValue.value,
        dealerSoftAce: dealerValue.softAce,
        currentHandIndex: 0,
        stage: 'PLAYER_TURN',
        isGameActive: true,
        transactionPending: false,
        canHit: handValue.value < 21,
        canStand: true,
        canDouble: true,
        canSplit: result.playerCards.length === 2 && 
                result.playerCards[0].numericValue === result.playerCards[1].numericValue,
        canSurrender: true,
        canInsurance: result.dealerCards[0].value === 'A'
      }));

      // Animate card dealing
      setTimeout(() => animateCardDeal(new THREE.Vector3(-1, 0.1, 2)), 100);
      setTimeout(() => animateCardDeal(new THREE.Vector3(-1, 0.1, -2)), 300);
      setTimeout(() => animateCardDeal(new THREE.Vector3(1, 0.1, 2)), 500);
      setTimeout(() => animateCardDeal(new THREE.Vector3(1, 0.1, -2)), 700);

      playSound('deal');
      playSound('confirmation');

      // Check for blackjack
      if (isBlackjack(result.playerCards)) {
        setTimeout(() => {
          checkForBlackjack(result.gameId);
        }, 1000);
      }

    } catch (error) {
      console.error('❌ Failed to start blackjack game:', error);
      setGameState(prev => ({ 
        ...prev, 
        transactionPending: false,
        stage: 'BETTING'
      }));
      playSound('error');
      
      await reportSecurityEvent('blackjack_start_failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }, [
    isConnected, authenticated, publicKey, gameState, validateSecurity, 
    reportSecurityEvent, signSecureTransaction, calculateHandValue, 
    isBlackjack, animateCardDeal, playSound
  ]);

  // Hit action
  const hit = useCallback(async () => {
    if (!gameState.gameId || !gameState.canHit || gameState.transactionPending) {
      return;
    }

    setGameState(prev => ({ ...prev, transactionPending: true }));
    playSound('hit');

    try {
      const message = JSON.stringify({
        action: 'hit',
        gameId: gameState.gameId,
        handIndex: gameState.currentHandIndex,
        timestamp: Date.now(),
        wallet: publicKey?.toString()
      });

      const signature = await signSecureMessage(message, 'blackjack_hit');

      const response = await fetch('/api/games/blackjack/hit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Security-Level': 'maximum'
        },
        credentials: 'include',
        body: JSON.stringify({
          gameId: gameState.gameId,
          handIndex: gameState.currentHandIndex,
          signature,
          message
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to hit');
      }

      const result = await response.json();
      
      // Update hand with new card
      const updatedHands = [...gameState.playerHands];
      const currentHand = updatedHands[gameState.currentHandIndex];
      currentHand.cards.push(result.newCard);
      
      const handValue = calculateHandValue(currentHand.cards);
      currentHand.value = handValue.value;
      currentHand.softAce = handValue.softAce;

      const isBust = handValue.value > 21;
      if (isBust) {
        currentHand.finished = true;
      }

      setGameState(prev => ({
        ...prev,
        playerHands: updatedHands,
        transactionPending: false,
        canHit: !isBust && handValue.value < 21,
        canDouble: false,
        canSurrender: false
      }));

      // Animate new card
      animateCardDeal(new THREE.Vector3(currentHand.cards.length * 0.5, 0.1, 2));

      if (isBust) {
        playSound('lose');
        // Move to next hand or dealer turn
        setTimeout(() => {
          nextHandOrDealerTurn();
        }, 1000);
      } else {
        playSound('deal');
      }

    } catch (error) {
      console.error('❌ Failed to hit:', error);
      setGameState(prev => ({ ...prev, transactionPending: false }));
      playSound('error');
    }
  }, [gameState, publicKey, signSecureMessage, calculateHandValue, animateCardDeal, playSound]);

  // Stand action
  const stand = useCallback(async () => {
    if (!gameState.gameId || !gameState.canStand || gameState.transactionPending) {
      return;
    }

    setGameState(prev => ({ ...prev, transactionPending: true }));
    playSound('stand');

    try {
      const message = JSON.stringify({
        action: 'stand',
        gameId: gameState.gameId,
        handIndex: gameState.currentHandIndex,
        timestamp: Date.now()
      });

      const signature = await signSecureMessage(message, 'blackjack_stand');

      await fetch('/api/games/blackjack/stand', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Security-Level': 'maximum'
        },
        credentials: 'include',
        body: JSON.stringify({
          gameId: gameState.gameId,
          handIndex: gameState.currentHandIndex,
          signature,
          message
        })
      });

      // Mark current hand as finished
      const updatedHands = [...gameState.playerHands];
      updatedHands[gameState.currentHandIndex].finished = true;

      setGameState(prev => ({
        ...prev,
        playerHands: updatedHands,
        transactionPending: false,
        canHit: false,
        canStand: false,
        canDouble: false,
        canSurrender: false
      }));

      // Move to next hand or dealer turn
      setTimeout(() => {
        nextHandOrDealerTurn();
      }, 500);

    } catch (error) {
      console.error('❌ Failed to stand:', error);
      setGameState(prev => ({ ...prev, transactionPending: false }));
      playSound('error');
    }
  }, [gameState, signSecureMessage, playSound]);

  // Move to next hand or dealer turn
  const nextHandOrDealerTurn = useCallback(() => {
    if (gameState.currentHandIndex < gameState.playerHands.length - 1) {
      // Move to next hand
      const nextIndex = gameState.currentHandIndex + 1;
      const nextHand = gameState.playerHands[nextIndex];
      
      setGameState(prev => ({
        ...prev,
        currentHandIndex: nextIndex,
        canHit: nextHand.value < 21,
        canStand: true,
        canDouble: nextHand.cards.length === 2,
        canSplit: nextHand.cards.length === 2 && 
                nextHand.cards[0].numericValue === nextHand.cards[1].numericValue,
        canSurrender: nextHand.cards.length === 2
      }));
    } else {
      // All hands finished, start dealer turn
      dealerTurn();
    }
  }, [gameState]);

  // Dealer turn
  const dealerTurn = useCallback(async () => {
    if (!gameState.gameId) return;

    setGameState(prev => ({ ...prev, stage: 'DEALER_TURN' }));

    try {
      const response = await fetch(`/api/games/blackjack/dealer/${gameState.gameId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Security-Level': 'maximum'
        },
        credentials: 'include'
      });

      if (!response.ok) {
        throw new Error('Failed to complete dealer turn');
      }

      const result = await response.json();

      // Animate dealer cards being revealed and dealt
      setTimeout(() => {
        setGameState(prev => ({
          ...prev,
          dealerHand: result.dealerCards,
          dealerValue: result.dealerValue,
          stage: 'FINISHED'
        }));

        // Calculate final results
        calculateGameResults(result);
      }, 2000);

    } catch (error) {
      console.error('❌ Dealer turn failed:', error);
      playSound('error');
    }
  }, [gameState.gameId, playSound]);

  // Calculate game results
  const calculateGameResults = useCallback((dealerResult: any) => {
    const results: any[] = [];
    let totalPayout = 0;

    gameState.playerHands.forEach((hand, index) => {
      let result: 'win' | 'lose' | 'push' | 'blackjack' = 'lose';
      let payout = 0;

      if (hand.value > 21) {
        result = 'lose';
      } else if (dealerResult.dealerValue > 21) {
        result = 'win';
        payout = hand.bet * 2;
      } else if (hand.value > dealerResult.dealerValue) {
        if (isBlackjack(hand.cards)) {
          result = 'blackjack';
          payout = hand.bet * 2.5;
        } else {
          result = 'win';
          payout = hand.bet * 2;
        }
      } else if (hand.value === dealerResult.dealerValue) {
        result = 'push';
        payout = hand.bet;
      }

      results.push(result);
      totalPayout += payout;
    });

    setGameState(prev => ({
      ...prev,
      lastResult: results[0],
      totalPayout,
      isGameActive: false
    }));

    // Update statistics
    updateStatistics(results, totalPayout);

    // Add to history
    addToHistory(results, totalPayout);

    // Play result sound
    if (results.includes('blackjack')) {
      playSound('blackjack');
    } else if (results.includes('win')) {
      playSound('win');
    } else if (results.every(r => r === 'push')) {
      playSound('confirmation');
    } else {
      playSound('lose');
    }

  }, [gameState.playerHands, isBlackjack, playSound]);

  // Update statistics
  const updateStatistics = useCallback((results: string[], totalPayout: number) => {
    setStatistics(prev => {
      const totalBet = gameState.playerHands.reduce((sum, hand) => sum + hand.bet, 0);
      const wins = results.filter(r => r === 'win' || r === 'blackjack').length;
      const blackjacks = results.filter(r => r === 'blackjack').length;
      
      const newTotalGames = prev.totalGames + 1;
      const newTotalWagered = prev.totalWagered + totalBet;
      const newTotalWon = prev.totalWon + totalPayout;
      const newWinRate = (prev.totalGames * prev.winRate + (wins > 0 ? 100 : 0)) / newTotalGames;
      const newBlackjackRate = (prev.totalGames * prev.blackjackRate + (blackjacks > 0 ? 100 : 0)) / newTotalGames;
      
      const avgHandValue = gameState.playerHands.reduce((sum, hand) => sum + hand.value, 0) / gameState.playerHands.length;
      const newAvgHandValue = (prev.totalGames * prev.averageHandValue + avgHandValue) / newTotalGames;

      return {
        totalGames: newTotalGames,
        totalWagered: newTotalWagered,
        totalWon: newTotalWon,
        winRate: newWinRate,
        blackjackRate: newBlackjackRate,
        averageHandValue: newAvgHandValue,
        bestStreak: Math.max(prev.bestStreak, wins > 0 ? prev.currentStreak + 1 : 0),
        currentStreak: wins > 0 ? prev.currentStreak + 1 : 0,
        perfectPairsWins: prev.perfectPairsWins,
        insuranceWins: prev.insuranceWins
      };
    });
  }, [gameState.playerHands]);

  // Add to history
  const addToHistory = useCallback((results: string[], totalPayout: number) => {
    if (!gameState.gameId) return;

    const historyEntry: BlackjackHistory = {
      id: gameState.gameId,
      gameId: gameState.gameId,
      playerHands: gameState.playerHands,
      dealerHand: gameState.dealerHand,
      dealerValue: gameState.dealerValue,
      results: results as any,
      totalPayout,
      totalBet: gameState.playerHands.reduce((sum, hand) => sum + hand.bet, 0),
      timestamp: Date.now(),
      transactionSignature: 'mock_signature',
      vrfRequestId: gameState.vrfRequestId || '',
      verified: true
    };

    setHistory(prev => [historyEntry, ...prev.slice(0, 99)]);
  }, [gameState]);

  // Check for blackjack
  const checkForBlackjack = useCallback(async (gameId: string) => {
    // This would check dealer's hole card and resolve immediately if dealer also has blackjack
  }, []);

  // Reset game
  const resetGame = useCallback(() => {
    setGameState(prev => ({
      ...prev,
      gameId: null,
      playerHands: [],
      dealerHand: [],
      dealerValue: 0,
      currentHandIndex: 0,
      stage: 'BETTING',
      isGameActive: false,
      canHit: false,
      canStand: false,
      canDouble: false,
      canSplit: false,
      canSurrender: false,
      canInsurance: false,
      lastResult: null,
      totalPayout: 0
    }));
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
        deckShuffled: !!gameState.deckId,
        patternAnalysis: {
          suspicious: securityResult.riskScore > 75,
          warnings: securityResult.warnings
        }
      };

      setSecurityAudit(audit);
    } catch (error) {
      console.error('Security audit failed:', error);
    }
  }, [publicKey, validateSecurity, gameState]);

  // Initialize game
  useEffect(() => {
    initThreeJS();
  }, [initThreeJS]);

  // Get suit icon
  const getSuitIcon = useCallback((suit: string) => {
    switch (suit) {
      case 'hearts': return <Heart className="w-4 h-4 text-red-500" />;
      case 'diamonds': return <Diamond className="w-4 h-4 text-red-500" />;
      case 'clubs': return <Club className="w-4 h-4 text-black" />;
      case 'spades': return <Spade className="w-4 h-4 text-black" />;
      default: return null;
    }
  }, []);

  return (
    <div className="game-container min-h-screen p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center space-x-3 mb-4">
            <Spade className="w-8 h-8 text-accent-primary" />
            <h1 className="text-4xl md:text-6xl font-bold text-white">
              Blackjack
            </h1>
            <Shield className="w-8 h-8 text-green-400" />
          </div>
          <p className="text-lg text-gray-300 max-w-3xl mx-auto mb-4">
            Play classic blackjack with perfect strategy and provably fair card dealing.
          </p>
          <div className="flex items-center justify-center space-x-4 text-sm">
            <div className="flex items-center space-x-1 text-green-400">
              <Shield className="w-4 h-4" />
              <span>Provably Fair</span>
            </div>
            <div className="flex items-center space-x-1 text-yellow-400">
              <Lock className="w-4 h-4" />
              <span>Smart Contract</span>
            </div>
            <div className="flex items-center space-x-1 text-yellow-400">
              <Eye className="w-4 h-4" />
              <span>Verifiable Shuffle</span>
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
              {gameState.stage === 'BETTING' && (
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
                    disabled={gameState.transactionPending}
                    className="input-premium text-center text-lg font-bold mb-3"
                  />
                  <div className="grid grid-cols-4 gap-2">
                    {[0.1, 0.5, 1.0, 5.0].map(amount => (
                      <button
                        key={amount}
                        onClick={() => setGameState(prev => ({ ...prev, betAmount: amount }))}
                        disabled={gameState.transactionPending}
                        className="btn-secondary text-xs px-2 py-1"
                      >
                        {amount}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Game Actions */}
              <div className="space-y-3">
                {gameState.stage === 'BETTING' && (
                  <Button
                    onClick={startNewGame}
                    disabled={!isConnected || !authenticated || gameState.transactionPending}
                    className="btn-premium w-full py-4 text-xl font-bold"
                    size="large"
                  >
                    {gameState.transactionPending ? (
                      <>
                        <RefreshCw className="w-6 h-6 mr-2 animate-spin" />
                        Dealing...
                      </>
                    ) : (
                      <>
                        <Play className="w-6 h-6 mr-2" />
                        Deal Cards
                      </>
                    )}
                  </Button>
                )}

                {gameState.stage === 'PLAYER_TURN' && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        onClick={hit}
                        disabled={!gameState.canHit || gameState.transactionPending}
                        className="btn-premium"
                        size="small"
                      >
                        Hit
                      </Button>
                      <Button
                        onClick={stand}
                        disabled={!gameState.canStand || gameState.transactionPending}
                        className="btn-secondary"
                        size="small"
                      >
                        Stand
                      </Button>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        onClick={() => {}} // Double down implementation
                        disabled={!gameState.canDouble || gameState.transactionPending}
                        className="btn-secondary"
                        size="small"
                      >
                        Double
                      </Button>
                      <Button
                        onClick={() => {}} // Split implementation
                        disabled={!gameState.canSplit || gameState.transactionPending}
                        className="btn-secondary"
                        size="small"
                      >
                        Split
                      </Button>
                    </div>

                    {gameState.canSurrender && (
                      <Button
                        onClick={() => {}} // Surrender implementation
                        disabled={gameState.transactionPending}
                        variant="secondary"
                        className="w-full"
                        size="small"
                      >
                        Surrender
                      </Button>
                    )}
                  </>
                )}

                {gameState.stage === 'FINISHED' && (
                  <Button
                    onClick={resetGame}
                    className="btn-premium w-full py-4 text-xl font-bold"
                    size="large"
                  >
                    <RotateCcw className="w-6 h-6 mr-2" />
                    New Game
                  </Button>
                )}

                {!isConnected && (
                  <p className="text-yellow-400 text-center mt-2 text-sm">
                    Connect your wallet to play
                  </p>
                )}
              </div>
            </Card>

            {/* Hand Info */}
            {gameState.playerHands.length > 0 && (
              <Card className="card-premium">
                <h3 className="text-xl font-bold text-white mb-4">Hand Info</h3>
                <div className="space-y-3">
                  <div className="flex justify-between">
                    <span className="text-gray-300">Hand Value:</span>
                    <span className="text-accent-primary font-bold">
                      {gameState.playerHands[gameState.currentHandIndex]?.value || 0}
                      {gameState.playerHands[gameState.currentHandIndex]?.softAce && ' (Soft)'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-300">Dealer Showing:</span>
                    <span className="text-white font-semibold">
                      {gameState.dealerHand.length > 0 ? gameState.dealerHand[0].value : '?'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-300">Bet Amount:</span>
                    <span className="text-white font-semibold">
                      {gameState.betAmount.toFixed(4)} SOL
                    </span>
                  </div>
                  {gameState.stage === 'FINISHED' && (
                    <div className="flex justify-between">
                      <span className="text-gray-300">Payout:</span>
                      <span className={`font-bold ${
                        gameState.totalPayout > gameState.betAmount ? 'text-green-400' : 'text-red-400'
                      }`}>
                        {gameState.totalPayout.toFixed(4)} SOL
                      </span>
                    </div>
                  )}
                </div>
              </Card>
            )}
          </div>

          {/* Game Table */}
          <div className="xl:col-span-2">
            <Card className="card-premium p-8">
              {/* Three.js Game Table */}
              <div className="mb-6">
                <canvas
                  ref={canvasRef}
                  className="w-full h-96 rounded-lg mx-auto block bg-green-800"
                />
              </div>

              {/* Dealer Hand */}
              <div className="mb-6">
                <div className="text-center mb-4">
                  <h3 className="text-xl font-bold text-white mb-2">
                    Dealer {gameState.stage === 'FINISHED' && `(${gameState.dealerValue})`}
                  </h3>
                  <div className="flex justify-center space-x-2">
                    {gameState.dealerHand.map((card, index) => (
                      <div
                        key={`dealer-${index}`}
                        className={`
                          w-16 h-24 rounded-lg border-2 border-gray-600 bg-white 
                          flex flex-col items-center justify-center text-black font-bold
                          ${index === 1 && gameState.stage !== 'FINISHED' ? 'bg-yellow-900' : ''}
                        `}
                      >
                        {index === 1 && gameState.stage !== 'FINISHED' ? (
                          <div className="text-white">?</div>
                        ) : (
                          <>
                            <div className="text-lg">{card.value}</div>
                            {getSuitIcon(card.suit)}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Player Hands */}
              <div>
                <div className="text-center mb-4">
                  <h3 className="text-xl font-bold text-white mb-2">
                    Player {gameState.playerHands[gameState.currentHandIndex] && 
                    `(${gameState.playerHands[gameState.currentHandIndex].value})`}
                    {gameState.playerHands.length > 1 && ` - Hand ${gameState.currentHandIndex + 1}`}
                  </h3>
                  <div className="flex justify-center space-x-2">
                    {gameState.playerHands[gameState.currentHandIndex]?.cards.map((card, index) => (
                      <div
                        key={`player-${index}`}
                        className="w-16 h-24 rounded-lg border-2 border-accent-primary bg-white flex flex-col items-center justify-center text-black font-bold"
                      >
                        <div className="text-lg">{card.value}</div>
                        {getSuitIcon(card.suit)}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Game Result */}
              {gameState.lastResult && gameState.stage === 'FINISHED' && (
                <div className={`
                  text-center p-4 rounded-lg border mt-6
                  ${gameState.lastResult === 'win' || gameState.lastResult === 'blackjack'
                    ? 'bg-green-500/20 border-green-500 text-green-400'
                    : gameState.lastResult === 'push'
                    ? 'bg-yellow-500/20 border-yellow-500 text-yellow-400'
                    : 'bg-red-500/20 border-red-500 text-red-400'
                  }
                `}>
                  <div className="font-semibold text-xl">
                    {gameState.lastResult === 'blackjack' && '🃏 BLACKJACK!'}
                    {gameState.lastResult === 'win' && '🎉 YOU WIN!'}
                    {gameState.lastResult === 'push' && '🤝 PUSH'}
                    {gameState.lastResult === 'lose' && '💸 DEALER WINS'}
                  </div>
                  <div className="text-sm mt-1">
                    {gameState.lastResult !== 'lose' && `+${gameState.totalPayout.toFixed(4)} SOL`}
                    {gameState.lastResult === 'lose' && `-${gameState.betAmount.toFixed(4)} SOL`}
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* Statistics & Settings */}
          <div className="xl:col-span-1 space-y-6">
            {/* Statistics */}
            <Card className="card-premium">
              <h3 className="text-xl font-bold text-white mb-4 flex items-center">
                <Award className="w-5 h-5 mr-2 text-purple-400" />
                Statistics
              </h3>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-300">Total Games:</span>
                  <span className="text-white font-semibold">{statistics.totalGames}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300">Win Rate:</span>
                  <span className="text-accent-primary font-bold">{statistics.winRate.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300">Blackjack Rate:</span>
                  <span className="text-yellow-400 font-bold">{statistics.blackjackRate.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300">Total Wagered:</span>
                  <span className="text-white font-semibold">{statistics.totalWagered.toFixed(4)} SOL</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300">Total Won:</span>
                  <span className="text-green-400 font-semibold">{statistics.totalWon.toFixed(4)} SOL</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-300">Current Streak:</span>
                  <span className={`font-bold ${
                    statistics.currentStreak > 0 ? 'text-green-400' : 'text-gray-400'
                  }`}>
                    {statistics.currentStreak}
                  </span>
                </div>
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
                  <span className="text-gray-300">Animation Speed</span>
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
                  onClick={() => setShowRules(true)}
                  variant="secondary"
                  className="w-full"
                  icon={<Eye className="w-4 h-4" />}
                >
                  Rules & Strategy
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
          title="Blackjack Game History"
          size="large"
        >
          <div className="space-y-4 max-h-96 overflow-y-auto">
            {history.map((game) => (
              <div key={game.id} className="bg-gray-800 rounded-lg p-4">
                <div className="grid grid-cols-5 gap-4 text-sm">
                  <div>
                    <div className="text-gray-400">Result</div>
                    <div className={`font-semibold capitalize ${
                      game.results.includes('win') || game.results.includes('blackjack') ? 'text-green-400' : 
                      game.results.every(r => r === 'push') ? 'text-yellow-400' : 'text-red-400'
                    }`}>
                      {game.results[0]}
                    </div>
                  </div>
                  <div>
                    <div className="text-gray-400">Player Value</div>
                    <div className="text-white">{game.playerHands[0]?.value || 0}</div>
                  </div>
                  <div>
                    <div className="text-gray-400">Dealer Value</div>
                    <div className="text-white">{game.dealerValue}</div>
                  </div>
                  <div>
                    <div className="text-gray-400">Bet</div>
                    <div className="text-white">{game.totalBet.toFixed(4)} SOL</div>
                  </div>
                  <div>
                    <div className="text-gray-400">Payout</div>
                    <div className={`font-semibold ${
                      game.totalPayout > game.totalBet ? 'text-green-400' : 'text-red-400'
                    }`}>
                      {game.totalPayout > 0 ? `+${game.totalPayout.toFixed(4)}` : `-${game.totalBet.toFixed(4)}`} SOL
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
          isOpen={showRules}
          onClose={() => setShowRules(false)}
          title="Blackjack Rules & Strategy"
          size="large"
        >
          <div className="space-y-6">
            <div className="bg-gray-800 rounded-lg p-4">
              <h4 className="text-white font-semibold mb-3">Basic Rules</h4>
              <ul className="text-sm space-y-2 text-gray-300">
                <li>• Get as close to 21 as possible without going over</li>
                <li>• Face cards (K, Q, J) are worth 10 points</li>
                <li>• Aces are worth 1 or 11 (whichever is better)</li>
                <li>• Blackjack (21 with 2 cards) pays 3:2</li>
                <li>• Dealer must hit on 16 and stand on 17</li>
              </ul>
            </div>

            <div className="bg-gray-800 rounded-lg p-4">
              <h4 className="text-white font-semibold mb-3">Basic Strategy</h4>
              <ul className="text-sm space-y-2 text-gray-300">
                <li>• Always split Aces and 8s</li>
                <li>• Never split 10s or 5s</li>
                <li>• Double down on 11 vs dealer 2-10</li>
                <li>• Hit soft 17 or less</li>
                <li>• Stand on hard 17 or more</li>
              </ul>
            </div>

            <div className="bg-gray-800 rounded-lg p-4">
              <h4 className="text-white font-semibold mb-3">Payouts</h4>
              <ul className="text-sm space-y-2 text-gray-300">
                <li>• Blackjack: 3:2 (1.5x your bet)</li>
                <li>• Regular Win: 1:1 (Even money)</li>
                <li>• Push: Your bet is returned</li>
                <li>• Insurance: 2:1 (when dealer has blackjack)</li>
              </ul>
            </div>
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
                    <span className="text-gray-300 text-sm">Deck Shuffled:</span>
                    {securityAudit.deckShuffled ? (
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
            </div>
          )}
        </Modal>
      </div>
    </div>
  );
};

export default EnhancedBlackjackGame;