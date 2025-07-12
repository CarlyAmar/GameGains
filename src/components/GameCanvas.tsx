import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GameResult } from '../services/GameService';

interface GameCanvasProps {
  gameType: string;
  gameState: any;
  result: GameResult | null;
  isPlaying: boolean;
  onAnimationComplete?: () => void;
  onTileClick?: (index: number) => void;
  onCashout?: () => void;
  onPlay?: () => void;
  betAmount?: number;
  setBetAmount?: (amount: number) => void;
  balance?: number;
  network?: string;
  gameControls?: any;
}

const GameCanvas: React.FC<GameCanvasProps> = ({
  gameType,
  gameState,
  result,
  isPlaying,
  onAnimationComplete,
  onTileClick,
  onCashout,
  onPlay,
  betAmount = 10,
  setBetAmount,
  balance = 0,
  network = 'ETH',
  gameControls
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>();
  const [animationProgress, setAnimationProgress] = useState(0);
  const [hoveredTile, setHoveredTile] = useState<number | null>(null);
  const [particles, setParticles] = useState<any[]>([]);
  const [glowEffects, setGlowEffects] = useState<any[]>([]);

  // Advanced particle system for visual effects
  const createParticles = useCallback((x: number, y: number, type: 'explosion' | 'sparkle' | 'coin' | 'fire', count: number = 20) => {
    const newParticles = [];
    for (let i = 0; i < count; i++) {
      newParticles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 10,
        vy: (Math.random() - 0.5) * 10,
        life: 1,
        maxLife: 60 + Math.random() * 40,
        size: Math.random() * 8 + 2,
        color: type === 'explosion' ? '#FF4444' : type === 'coin' ? '#FFD300' : '#FFFFFF',
        type
      });
    }
    setParticles(prev => [...prev, ...newParticles]);
  }, []);

  // Advanced glow effect system
  const createGlow = useCallback((x: number, y: number, radius: number, color: string, duration: number = 60) => {
    setGlowEffects(prev => [...prev, {
      x, y, radius, color, life: duration, maxLife: duration, intensity: 1
    }]);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas size
    canvas.width = 1280;
    canvas.height = 720;

    if (isPlaying) {
      startAdvancedAnimation();
    } else {
      renderStaticGame(ctx);
    }

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isPlaying, gameType, gameState, result, particles, glowEffects]);

  const startAdvancedAnimation = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let startTime = Date.now();
    const duration = getAnimationDuration(gameType);

    const animate = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / duration, 1);
      
      setAnimationProgress(progress);
      
      // Clear canvas with advanced background
      renderAdvancedBackground(ctx);
      
      // Update and render particles
      updateParticles();
      renderParticles(ctx);
      
      // Update and render glow effects
      updateGlowEffects();
      renderGlowEffects(ctx);
      
      // Render game-specific animation
      renderGameAnimation(ctx, gameType, progress);
      
      // Render game-specific controls overlay
      renderGameControls(ctx);
      
      if (progress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      } else {
        onAnimationComplete?.();
      }
    };

    animate();
  };

  const renderStaticGame = (ctx: CanvasRenderingContext2D) => {
    // Advanced background rendering
    renderAdvancedBackground(ctx);
    
    // Render static game content
    switch (gameType) {
      case 'dice':
        renderDiceGame(ctx, false);
        break;
      case 'crash':
        renderCrashGame(ctx, false);
        break;
      case 'mines':
        renderMinesGame(ctx, false);
        break;
      case 'limbo':
        renderLimboGame(ctx, false);
        break;
      case 'plinko':
        renderPlinkoGame(ctx, false);
        break;
      case 'wheel':
        renderWheelGame(ctx, false);
        break;
      case 'hilo':
        renderHiloGame(ctx, false);
        break;
      case 'blackjack':
        renderBlackjackGame(ctx, false);
        break;
      case 'roulette':
        renderRouletteGame(ctx, false);
        break;
      default:
        renderDefaultGame(ctx);
        break;
    }
    
    // Render game-specific controls
    renderGameControls(ctx);
    
    // Render particles and effects
    updateParticles();
    renderParticles(ctx);
    updateGlowEffects();
    renderGlowEffects(ctx);
  };

  const renderAdvancedBackground = (ctx: CanvasRenderingContext2D) => {
    const { width, height } = ctx.canvas;
    
    // Create advanced gradient background
    const gradient = ctx.createRadialGradient(width/2, height/2, 0, width/2, height/2, Math.max(width, height));
    gradient.addColorStop(0, '#1A1A1A');
    gradient.addColorStop(0.5, '#0F0F0F');
    gradient.addColorStop(1, '#0C0C0C');
    
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    
    // Add subtle grid pattern
    ctx.strokeStyle = 'rgba(255, 211, 0, 0.05)';
    ctx.lineWidth = 1;
    const gridSize = 40;
    
    for (let x = 0; x <= width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    
    for (let y = 0; y <= height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  };

  // Render probability chart for dice game
  const renderProbabilityChart = (ctx: CanvasRenderingContext2D, x: number, y: number, diceControls: any) => {
    const width = 120;
    const height = 200;
    const targetNumber = diceControls?.targetNumber || 49.50;
    const direction = diceControls?.rollDirection || 'under';
    
    const winChance = direction === 'under' ? targetNumber : (100 - targetNumber);
    const loseChance = 100 - winChance;
    
    // Chart background
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(x, y, width, height);
    
    // Chart border
    ctx.strokeStyle = '#FFD300';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, width, height);
    
    // Win probability bar
    const winBarHeight = (winChance / 100) * (height - 40);
    const winGradient = ctx.createLinearGradient(x, y + height - 20, x, y + height - 20 - winBarHeight);
    winGradient.addColorStop(0, '#10b981');
    winGradient.addColorStop(1, '#34d399');
    
    ctx.fillStyle = winGradient;
    ctx.fillRect(x + 10, y + height - 20 - winBarHeight, 40, winBarHeight);
    
    // Lose probability bar
    const loseBarHeight = (loseChance / 100) * (height - 40);
    const loseGradient = ctx.createLinearGradient(x + width - 50, y + height - 20, x + width - 50, y + height - 20 - loseBarHeight);
    loseGradient.addColorStop(0, '#ef4444');
    loseGradient.addColorStop(1, '#f87171');
    
    ctx.fillStyle = loseGradient;
    ctx.fillRect(x + width - 50, y + height - 20 - loseBarHeight, 40, loseBarHeight);
    
    // Labels
    ctx.fillStyle = '#EAEAEA';
    ctx.font = '12px Arial';
    ctx.textAlign = 'center';
    
    // Win chance label
    ctx.fillText('WIN', x + 30, y + height - 5);
    ctx.fillText(`${winChance.toFixed(1)}%`, x + 30, y + height - 25 - winBarHeight);
    
    // Lose chance label
    ctx.fillText('LOSE', x + width - 30, y + height - 5);
    ctx.fillText(`${loseChance.toFixed(1)}%`, x + width - 30, y + height - 25 - loseBarHeight);
    
    // Title
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 14px Arial';
    ctx.fillText('PROBABILITY', x + width / 2, y + 20);
  };

  // 🎲 DICE - Ultra-realistic 3D with metallic texture
  const renderDiceGame = (ctx: CanvasRenderingContext2D, animated: boolean) => {
    const centerX = 400;
    const centerY = 360;
    const diceSize = 120;
    
    // Create 3D dice with advanced lighting
    const rotation = animated ? animationProgress * Math.PI * 4 : 0;
    
    // Dice shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(centerX + 10, centerY + diceSize + 20, diceSize * 0.8, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    
    // Main dice body with metallic gradient
    const diceGradient = ctx.createLinearGradient(centerX - diceSize/2, centerY - diceSize/2, centerX + diceSize/2, centerY + diceSize/2);
    diceGradient.addColorStop(0, '#FFFFFF');
    diceGradient.addColorStop(0.3, '#F0F0F0');
    diceGradient.addColorStop(0.7, '#D0D0D0');
    diceGradient.addColorStop(1, '#B0B0B0');
    
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(rotation);
    
    // 3D cube faces
    ctx.fillStyle = diceGradient;
    ctx.fillRect(-diceSize/2, -diceSize/2, diceSize, diceSize);
    
    // Top face (lighter)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.moveTo(-diceSize/2, -diceSize/2);
    ctx.lineTo(-diceSize/4, -diceSize/2 - 20);
    ctx.lineTo(diceSize/4, -diceSize/2 - 20);
    ctx.lineTo(diceSize/2, -diceSize/2);
    ctx.closePath();
    ctx.fill();
    
    // Right face (darker)
    ctx.fillStyle = 'rgba(200, 200, 200, 0.8)';
    ctx.beginPath();
    ctx.moveTo(diceSize/2, -diceSize/2);
    ctx.lineTo(diceSize/2 + 20, -diceSize/4);
    ctx.lineTo(diceSize/2 + 20, diceSize/4);
    ctx.lineTo(diceSize/2, diceSize/2);
    ctx.closePath();
    ctx.fill();
    
    // Dice dots with glow effect
    const resultValue = result?.result?.roll || gameState?.roll || 6;
    const dotPositions = getDiceDotsPattern(Math.floor(resultValue) % 6 + 1);
    
    ctx.fillStyle = '#000000';
    ctx.shadowColor = '#FFD300';
    ctx.shadowBlur = animated ? 10 : 0;
    
    dotPositions.forEach(([dx, dy]) => {
      ctx.beginPath();
      ctx.arc(dx * diceSize/3, dy * diceSize/3, 8, 0, Math.PI * 2);
      ctx.fill();
    });
    
    ctx.restore();
    ctx.shadowBlur = 0;
    
    // Result ring with LED effect
    if (result) {
      const ringRadius = 200;
      const ringGradient = ctx.createRadialGradient(centerX, centerY, ringRadius - 20, centerX, centerY, ringRadius);
      ringGradient.addColorStop(0, 'rgba(255, 211, 0, 0)');
      ringGradient.addColorStop(0.8, result.isWin ? 'rgba(255, 211, 0, 0.6)' : 'rgba(255, 68, 68, 0.6)');
      ringGradient.addColorStop(1, 'rgba(255, 211, 0, 0)');
      
      ctx.strokeStyle = ringGradient;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(centerX, centerY, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
      
      // Pulsing effect
      if (animated) {
        const pulse = Math.sin(animationProgress * Math.PI * 8) * 0.3 + 0.7;
        ctx.globalAlpha = pulse;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    
    // Probability visualization
    renderProbabilityChart(ctx, 700, 100, gameControls?.dice);
    
    // Result display
    if (result) {
      ctx.fillStyle = result.isWin ? '#10B981' : '#EF4444';
      ctx.font = 'bold 32px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(`${resultValue.toFixed(2)}`, centerX, centerY - 100);
      ctx.fillText(result.isWin ? 'WIN!' : 'LOSE', centerX, centerY + 200);
      
      if (result.isWin && animated) {
        createParticles(centerX, centerY, 'sparkle', 30);
      }
    }
    
    ctx.textAlign = 'left';
  };

  // 💥 CRASH - Dynamic multiplier curve with real-time glow
  const renderCrashGame = (ctx: CanvasRenderingContext2D, animated: boolean) => {
    const chartX = 50;
    const chartY = 100;
    const chartWidth = 600;
    const chartHeight = 400;
    
    // Chart background with grid
    ctx.fillStyle = 'rgba(26, 26, 26, 0.8)';
    ctx.fillRect(chartX, chartY, chartWidth, chartHeight);
    
    // Advanced grid with glow
    ctx.strokeStyle = 'rgba(255, 211, 0, 0.2)';
    ctx.lineWidth = 1;
    ctx.shadowColor = '#FFD300';
    ctx.shadowBlur = 2;
    
    for (let i = 0; i <= 10; i++) {
      const x = chartX + (i / 10) * chartWidth;
      const y = chartY + (i / 10) * chartHeight;
      
      ctx.beginPath();
      ctx.moveTo(x, chartY);
      ctx.lineTo(x, chartY + chartHeight);
      ctx.stroke();
      
      ctx.beginPath();
      ctx.moveTo(chartX, y);
      ctx.lineTo(chartX + chartWidth, y);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    
    // Multiplier curve with glow trail
    const currentMultiplier = gameState?.multiplier || 1;
    const maxMultiplier = Math.max(currentMultiplier, 10);
    
    ctx.strokeStyle = '#FFD300';
    ctx.lineWidth = 4;
    ctx.shadowColor = '#FFD300';
    ctx.shadowBlur = 10;
    
    ctx.beginPath();
    ctx.moveTo(chartX, chartY + chartHeight);
    
    const curvePoints = 100;
    for (let i = 0; i <= curvePoints; i++) {
      const progress = i / curvePoints;
      const multiplier = 1 + progress * (currentMultiplier - 1);
      
      if (multiplier <= currentMultiplier) {
        const x = chartX + progress * chartWidth;
        const y = chartY + chartHeight - (Math.log(multiplier) / Math.log(maxMultiplier)) * chartHeight;
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    
    // Current multiplier display with holographic effect
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 48px Arial';
    ctx.textAlign = 'center';
    ctx.shadowColor = '#FFD300';
    ctx.shadowBlur = 20;
    ctx.fillText(`${currentMultiplier.toFixed(2)}x`, 400, 80);
    ctx.shadowBlur = 0;
    
    // Crash effect
    if (gameState?.crashed) {
      // Screen shake effect
      ctx.save();
      ctx.translate(Math.random() * 10 - 5, Math.random() * 10 - 5);
      
      // Red overlay with pulse
      ctx.fillStyle = 'rgba(239, 68, 68, 0.3)';
      ctx.fillRect(0, 0, 832, 720);
      
      // Explosion at crash point
      const crashX = chartX + chartWidth;
      const crashY = chartY + chartHeight - (Math.log(currentMultiplier) / Math.log(maxMultiplier)) * chartHeight;
      
      createParticles(crashX, crashY, 'explosion', 50);
      createGlow(crashX, crashY, 100, '#FF4444', 120);
      
      ctx.fillStyle = '#EF4444';
      ctx.font = 'bold 64px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('CRASHED!', 400, 400);
      
      ctx.restore();
    }
    
    // Recent crashes visualization
    renderCrashHistory(ctx, 700, 500);
    
    ctx.textAlign = 'left';
  };

  // 💣 MINES - Tactile 3D grid with explosive effects
  const renderMinesGame = (ctx: CanvasRenderingContext2D, animated: boolean) => {
    const gridSize = 5;
    const tileSize = 80;
    const spacing = 12;
    const startX = 100;
    const startY = 150;
    
    // Grid background glow
    ctx.shadowColor = '#FFD300';
    ctx.shadowBlur = 20;
    ctx.fillStyle = 'rgba(255, 211, 0, 0.1)';
    ctx.fillRect(startX - 20, startY - 20, 
      gridSize * tileSize + (gridSize - 1) * spacing + 40,
      gridSize * tileSize + (gridSize - 1) * spacing + 40);
    ctx.shadowBlur = 0;
    
    // Render tiles with 3D effect
    for (let row = 0; row < gridSize; row++) {
      for (let col = 0; col < gridSize; col++) {
        const tileX = startX + col * (tileSize + spacing);
        const tileY = startY + row * (tileSize + spacing);
        const tileIndex = row * gridSize + col;
        
        const isRevealed = gameState?.revealedTiles?.includes(tileIndex);
        const isMine = gameState?.mines?.includes(tileIndex);
        const isHovered = hoveredTile === tileIndex;
        
        // 3D tile with advanced lighting
        const tileGradient = ctx.createLinearGradient(tileX, tileY, tileX + tileSize, tileY + tileSize);
        
        if (isRevealed) {
          if (isMine) {
            tileGradient.addColorStop(0, '#7F1D1D');
            tileGradient.addColorStop(1, '#450A0A');
          } else {
            tileGradient.addColorStop(0, '#065F46');
            tileGradient.addColorStop(1, '#022C22');
          }
        } else {
          tileGradient.addColorStop(0, isHovered ? '#4B5563' : '#374151');
          tileGradient.addColorStop(1, isHovered ? '#1F2937' : '#111827');
        }
        
        ctx.fillStyle = tileGradient;
        ctx.fillRect(tileX, tileY, tileSize, tileSize);
        
        // 3D border effect
        ctx.strokeStyle = isRevealed ? (isMine ? '#EF4444' : '#10B981') : '#6B7280';
        ctx.lineWidth = 3;
        ctx.strokeRect(tileX, tileY, tileSize, tileSize);
        
        // Top highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tileX, tileY);
        ctx.lineTo(tileX + tileSize, tileY);
        ctx.moveTo(tileX, tileY);
        ctx.lineTo(tileX, tileY + tileSize);
        ctx.stroke();
        
        // Content with advanced effects
        if (isRevealed) {
          if (isMine) {
            // Explosion effect
            ctx.fillStyle = '#EF4444';
            ctx.font = 'bold 32px Arial';
            ctx.textAlign = 'center';
            ctx.shadowColor = '#EF4444';
            ctx.shadowBlur = 15;
            ctx.fillText('💣', tileX + tileSize/2, tileY + tileSize/2 + 10);
            
            if (animated) {
              createParticles(tileX + tileSize/2, tileY + tileSize/2, 'explosion', 20);
            }
          } else {
            // Gem with sparkle effect
            ctx.fillStyle = '#10B981';
            ctx.font = 'bold 32px Arial';
            ctx.textAlign = 'center';
            ctx.shadowColor = '#10B981';
            ctx.shadowBlur = 15;
            ctx.fillText('💎', tileX + tileSize/2, tileY + tileSize/2 + 10);
            
            if (animated) {
              createParticles(tileX + tileSize/2, tileY + tileSize/2, 'sparkle', 10);
            }
          }
          ctx.shadowBlur = 0;
        } else if (isHovered) {
          // Hover glow effect
          ctx.fillStyle = 'rgba(255, 211, 0, 0.3)';
          ctx.fillRect(tileX + 5, tileY + 5, tileSize - 10, tileSize - 10);
        }
      }
    }
    
    // Multiplier ladder with glow
    renderMultiplierLadder(ctx, 650, 150, gameState?.currentMultiplier || 1);
    
    ctx.textAlign = 'left';
  };

  // 🔻 LIMBO - Matrix-style multiplier with glitch effects
  const renderLimboGame = (ctx: CanvasRenderingContext2D, animated: boolean) => {
    const centerX = 400;
    const centerY = 360;
    
    // Matrix background effect
    renderMatrixBackground(ctx, animated);
    
    // Main multiplier with holographic effect
    const multiplier = result?.result?.actualMultiplier || gameState?.multiplier || 1.00;
    
    // Energy rings around multiplier
    if (animated) {
      for (let i = 0; i < 3; i++) {
        const radius = 100 + i * 40 + Math.sin(Date.now() * 0.01 + i) * 20;
        ctx.strokeStyle = `rgba(255, 211, 0, ${0.3 - i * 0.1})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    
    // Holographic multiplier display
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 72px Arial';
    ctx.textAlign = 'center';
    ctx.shadowColor = '#FFD300';
    ctx.shadowBlur = 30;
    
    // Scan line effect
    if (animated) {
      const scanY = centerY + Math.sin(Date.now() * 0.02) * 50;
      ctx.fillStyle = 'rgba(255, 211, 0, 0.3)';
      ctx.fillRect(centerX - 200, scanY, 400, 4);
    }
    
    ctx.fillText(`${multiplier.toFixed(2)}x`, centerX, centerY);
    ctx.shadowBlur = 0;
    
    // Target line with neon effect
    if (gameControls?.limbo?.targetMultiplier) {
      const targetY = centerY + 100;
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 10]);
      ctx.shadowColor = '#10B981';
      ctx.shadowBlur = 10;
      
      ctx.beginPath();
      ctx.moveTo(100, targetY);
      ctx.lineTo(700, targetY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
      
      ctx.fillStyle = '#10B981';
      ctx.font = '20px Arial';
      ctx.fillText(`Target: ${gameControls.limbo.targetMultiplier.toFixed(2)}x`, centerX, targetY + 30);
    }
    
    // Crash effect with glitch
    if (result && !result.isWin) {
      renderGlitchEffect(ctx, centerX, centerY, animated);
    }
    
    // Result display
    if (result) {
      ctx.fillStyle = result.isWin ? '#10B981' : '#EF4444';
      ctx.font = 'bold 32px Arial';
      ctx.fillText(result.isWin ? 'WIN!' : 'LOSE', centerX, centerY + 150);
    }
    
    ctx.textAlign = 'left';
  };

  // 🎯 PLINKO - Neon pegboard with realistic physics
  const renderPlinkoGame = (ctx: CanvasRenderingContext2D, animated: boolean) => {
    const rows = gameState?.rows || 16;
    const pegRadius = 6;
    const startY = 100;
    const endY = 550;
    const rowHeight = (endY - startY) / rows;
    const boardWidth = 600;
    const startX = 100;
    
    // Neon glow background
    ctx.fillStyle = 'rgba(255, 211, 0, 0.05)';
    ctx.fillRect(startX - 50, startY - 50, boardWidth + 100, endY - startY + 150);
    
    // Draw pegs with neon effect
    ctx.shadowColor = '#FFD300';
    ctx.shadowBlur = 10;
    
    for (let row = 0; row < rows; row++) {
      const pegsInRow = row + 3;
      const pegSpacing = boardWidth / (pegsInRow + 1);
      const y = startY + row * rowHeight;
      
      for (let peg = 0; peg < pegsInRow; peg++) {
        const x = startX + (peg + 1) * pegSpacing;
        
        // Peg glow
        const pegGradient = ctx.createRadialGradient(x, y, 0, x, y, pegRadius * 2);
        pegGradient.addColorStop(0, '#FFD300');
        pegGradient.addColorStop(0.7, '#FFA500');
        pegGradient.addColorStop(1, 'rgba(255, 211, 0, 0)');
        
        ctx.fillStyle = pegGradient;
        ctx.beginPath();
        ctx.arc(x, y, pegRadius * 2, 0, Math.PI * 2);
        ctx.fill();
        
        // Peg core
        ctx.fillStyle = '#FFD300';
        ctx.beginPath();
        ctx.arc(x, y, pegRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.shadowBlur = 0;
    
    // Multiplier bins with LED effect
    const binCount = rows + 1;
    const binWidth = boardWidth / binCount;
    
    for (let i = 0; i < binCount; i++) {
      const x = startX + i * binWidth;
      const y = endY + 20;
      
      // Bin glow
      const binGradient = ctx.createLinearGradient(x, y, x, y + 60);
      binGradient.addColorStop(0, 'rgba(55, 65, 81, 0.8)');
      binGradient.addColorStop(1, 'rgba(17, 24, 39, 0.8)');
      
      ctx.fillStyle = binGradient;
      ctx.fillRect(x, y, binWidth - 4, 60);
      
      // LED border
      ctx.strokeStyle = '#FFD300';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, binWidth - 4, 60);
      
      // Multiplier values with glow
      const multiplier = getPlinkoMultiplier(i, binCount, gameState?.riskLevel || 'medium');
      ctx.fillStyle = '#FFD300';
      ctx.font = 'bold 14px Arial';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#FFD300';
      ctx.shadowBlur = 5;
      ctx.fillText(`${multiplier.toFixed(1)}x`, x + binWidth/2, y + 35);
      ctx.shadowBlur = 0;
    }
    
    // Ball animation with heat trail
    if (animated && result) {
      renderPlinkoBall(ctx, startX + boardWidth/2, startY, endY, animationProgress);
    }
    
    ctx.textAlign = 'left';
  };

  // 🎡 WHEEL - HDR spinning wheel with realistic physics
  const renderWheelGame = (ctx: CanvasRenderingContext2D, animated: boolean) => {
    const centerX = 400;
    const centerY = 360;
    const radius = 180;
    const segments = gameState?.segments || 20;
    
    // Wheel base with metallic effect
    const baseGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius + 20);
    baseGradient.addColorStop(0, '#2D3748');
    baseGradient.addColorStop(0.8, '#1A202C');
    baseGradient.addColorStop(1, '#000000');
    
    ctx.fillStyle = baseGradient;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius + 20, 0, Math.PI * 2);
    ctx.fill();
    
    // Wheel segments with HDR lighting
    const rotation = animated ? animationProgress * Math.PI * 8 : 0;
    
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(rotation);
    
    for (let i = 0; i < segments; i++) {
      const startAngle = (i / segments) * Math.PI * 2;
      const endAngle = ((i + 1) / segments) * Math.PI * 2;
      
      // Segment gradient
      const segmentGradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      const isEven = i % 2 === 0;
      
      if (isEven) {
        segmentGradient.addColorStop(0, '#4A5568');
        segmentGradient.addColorStop(1, '#2D3748');
      } else {
        segmentGradient.addColorStop(0, '#2D3748');
        segmentGradient.addColorStop(1, '#1A202C');
      }
      
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius, startAngle, endAngle);
      ctx.closePath();
      ctx.fillStyle = segmentGradient;
      ctx.fill();
      
      // Segment border with glow
      ctx.strokeStyle = '#FFD300';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#FFD300';
      ctx.shadowBlur = 5;
      ctx.stroke();
      ctx.shadowBlur = 0;
      
      // Segment numbers with glow
      const textAngle = startAngle + (endAngle - startAngle) / 2;
      const textX = Math.cos(textAngle) * (radius * 0.7);
      const textY = Math.sin(textAngle) * (radius * 0.7);
      
      ctx.fillStyle = '#FFD300';
      ctx.font = 'bold 16px Arial';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#FFD300';
      ctx.shadowBlur = 3;
      ctx.fillText((i + 1).toString(), textX, textY);
      ctx.shadowBlur = 0;
    }
    
    ctx.restore();
    
    // Center hub with metallic finish
    const hubGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, 30);
    hubGradient.addColorStop(0, '#FFD300');
    hubGradient.addColorStop(0.7, '#FFA500');
    hubGradient.addColorStop(1, '#FF8C00');
    
    ctx.fillStyle = hubGradient;
    ctx.beginPath();
    ctx.arc(centerX, centerY, 30, 0, Math.PI * 2);
    ctx.fill();
    
    // Pointer with glow effect
    ctx.fillStyle = '#FFD300';
    ctx.shadowColor = '#FFD300';
    ctx.shadowBlur = 15;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY - radius - 30);
    ctx.lineTo(centerX - 15, centerY - radius - 10);
    ctx.lineTo(centerX + 15, centerY - radius - 10);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    
    // Winning segment highlight
    if (result && !animated) {
      const winningSegment = result.result?.segment || 0;
      const winAngle = (winningSegment / segments) * Math.PI * 2;
      
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(winAngle);
      
      ctx.strokeStyle = '#FFD300';
      ctx.lineWidth = 8;
      ctx.shadowColor = '#FFD300';
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(0, 0, radius - 10, -Math.PI/segments, Math.PI/segments);
      ctx.stroke();
      
      ctx.restore();
    }
    
    ctx.textAlign = 'left';
  };

  // ♥️ HiLo - Oversized 3D cards with neon effects
  const renderHiloGame = (ctx: CanvasRenderingContext2D, animated: boolean) => {
    const cardWidth = 160;
    const cardHeight = 240;
    const cardX = 350;
    const cardY = 240;
    
    // Card shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(cardX + 10, cardY + 10, cardWidth, cardHeight);
    
    // 3D card with realistic texture
    const cardGradient = ctx.createLinearGradient(cardX, cardY, cardX + cardWidth, cardY + cardHeight);
    cardGradient.addColorStop(0, '#FFFFFF');
    cardGradient.addColorStop(0.1, '#F8F8F8');
    cardGradient.addColorStop(0.9, '#E8E8E8');
    cardGradient.addColorStop(1, '#D8D8D8');
    
    ctx.fillStyle = cardGradient;
    ctx.fillRect(cardX, cardY, cardWidth, cardHeight);
    
    // Card border with glow
    ctx.strokeStyle = '#FFD300';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#FFD300';
    ctx.shadowBlur = 10;
    ctx.strokeRect(cardX, cardY, cardWidth, cardHeight);
    ctx.shadowBlur = 0;
    
    // Card value with 3D effect
    const cardValue = gameState?.currentCard || 'A';
    const isRed = ['♥', '♦'].includes(cardValue.slice(-1));
    
    ctx.fillStyle = isRed ? '#DC2626' : '#000000';
    ctx.font = 'bold 64px Arial';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.3)';
    ctx.shadowOffsetX = 3;
    ctx.shadowOffsetY = 3;
    ctx.shadowBlur = 0;
    ctx.fillText(cardValue, cardX + cardWidth/2, cardY + cardHeight/2 + 20);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    
    // Chain multiplier with energy effect
    const multiplier = gameState?.chainMultiplier || 1;
    if (multiplier > 1) {
      // Energy rings
      for (let i = 0; i < 3; i++) {
        const radius = 50 + i * 20 + Math.sin(Date.now() * 0.01 + i) * 10;
        ctx.strokeStyle = `rgba(16, 185, 129, ${0.5 - i * 0.15})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cardX + cardWidth/2, cardY - 50, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    
    ctx.fillStyle = '#10B981';
    ctx.font = 'bold 32px Arial';
    ctx.shadowColor = '#10B981';
    ctx.shadowBlur = 15;
    ctx.fillText(`${multiplier.toFixed(2)}x`, cardX + cardWidth/2, cardY - 30);
    ctx.shadowBlur = 0;
    
    // Card history strip with sliding animation
    renderCardHistory(ctx, 100, 600, gameState?.cardHistory || []);
    
    // Choice arrows with neon glow
    if (gameState?.canChoose) {
      renderChoiceArrows(ctx, cardX + cardWidth/2, cardY + cardHeight + 50, animated);
    }
    
    ctx.textAlign = 'left';
  };

  // ♠️ BLACKJACK - Professional casino table
  const renderBlackjackGame = (ctx: CanvasRenderingContext2D, animated: boolean) => {
    // Casino table with realistic felt texture
    const tableGradient = ctx.createRadialGradient(400, 360, 0, 400, 360, 500);
    tableGradient.addColorStop(0, '#0F5132');
    tableGradient.addColorStop(0.7, '#0A3D26');
    tableGradient.addColorStop(1, '#052E1F');
    
    ctx.fillStyle = tableGradient;
    ctx.fillRect(0, 0, 832, 720);
    
    // Table border with gold trim
    ctx.strokeStyle = '#FFD300';
    ctx.lineWidth = 8;
    ctx.strokeRect(20, 20, 792, 680);
    
    // Dealer area with subtle glow
    ctx.fillStyle = 'rgba(55, 65, 81, 0.3)';
    ctx.fillRect(50, 50, 732, 150);
    ctx.strokeStyle = '#FFD300';
    ctx.lineWidth = 2;
    ctx.strokeRect(50, 50, 732, 150);
    
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 24px Arial';
    ctx.fillText('DEALER', 70, 85);
    
    // Player area
    ctx.fillStyle = 'rgba(55, 65, 81, 0.3)';
    ctx.fillRect(50, 520, 732, 150);
    ctx.strokeRect(50, 520, 732, 150);
    
    ctx.fillText('PLAYER', 70, 555);
    
    // Render cards with 3D effects
    const playerCards = gameState?.playerCards || [];
    const dealerCards = gameState?.dealerCards || [];
    
    // Player cards
    playerCards.forEach((card: string, index: number) => {
      renderCard3D(ctx, 100 + index * 80, 560, card, false, animated);
    });
    
    // Dealer cards
    dealerCards.forEach((card: string, index: number) => {
      const isHoleCard = index === 1 && !gameState?.gameComplete;
      renderCard3D(ctx, 100 + index * 80, 90, card, isHoleCard, animated);
    });
    
    // Hand values with glow
    if (gameState?.playerValue) {
      ctx.fillStyle = '#FFD300';
      ctx.font = 'bold 28px Arial';
      ctx.shadowColor = '#FFD300';
      ctx.shadowBlur = 10;
      ctx.fillText(`Player: ${gameState.playerValue}`, 600, 600);
      ctx.shadowBlur = 0;
    }
    
    if (gameState?.dealerValue && gameState?.gameComplete) {
      ctx.fillStyle = '#FFD300';
      ctx.font = 'bold 28px Arial';
      ctx.shadowColor = '#FFD300';
      ctx.shadowBlur = 10;
      ctx.fillText(`Dealer: ${gameState.dealerValue}`, 600, 130);
      ctx.shadowBlur = 0;
    }
    
    // Chip stacks animation
    if (animated) {
      renderChipStacks(ctx, 400, 400, betAmount);
    }
  };

  // 🎰 ROULETTE - Authentic 3D European wheel
  const renderRouletteGame = (ctx: CanvasRenderingContext2D, animated: boolean) => {
    const centerX = 400;
    const centerY = 200;
    const radius = 140;
    
    // Wheel base with metallic finish
    const baseGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius + 30);
    baseGradient.addColorStop(0, '#8B4513');
    baseGradient.addColorStop(0.7, '#654321');
    baseGradient.addColorStop(1, '#2F1B14');
    
    ctx.fillStyle = baseGradient;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius + 30, 0, Math.PI * 2);
    ctx.fill();
    
    // Wheel rotation
    const rotation = animated ? animationProgress * Math.PI * 6 : 0;
    
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(rotation);
    
    // European wheel pockets (0-36)
    const pockets = 37;
    const pocketNumbers = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
    
    for (let i = 0; i < pockets; i++) {
      const angle = (i / pockets) * Math.PI * 2;
      const number = pocketNumbers[i];
      
      // Pocket color (European roulette rules)
      let pocketColor = '#10B981'; // Green for 0
      if (number > 0) {
        const redNumbers = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
        pocketColor = redNumbers.includes(number) ? '#DC2626' : '#1F2937';
      }
      
      // Pocket with 3D effect
      const pocketX = Math.cos(angle) * (radius - 20);
      const pocketY = Math.sin(angle) * (radius - 20);
      
      const pocketGradient = ctx.createRadialGradient(pocketX, pocketY, 0, pocketX, pocketY, 15);
      pocketGradient.addColorStop(0, pocketColor);
      pocketGradient.addColorStop(0.7, pocketColor);
      pocketGradient.addColorStop(1, '#000000');
      
      ctx.fillStyle = pocketGradient;
      ctx.beginPath();
      ctx.arc(pocketX, pocketY, 15, 0, Math.PI * 2);
      ctx.fill();
      
      // Pocket border
      ctx.strokeStyle = '#FFD300';
      ctx.lineWidth = 1;
      ctx.stroke();
      
      // Number with glow
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 12px Arial';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#FFFFFF';
      ctx.shadowBlur = 3;
      ctx.fillText(number.toString(), pocketX, pocketY + 4);
      ctx.shadowBlur = 0;
    }
    
    ctx.restore();
    
    // Ball with realistic physics
    if (gameState?.result?.pocket !== undefined) {
      const ballAngle = (pocketNumbers.indexOf(gameState.result.pocket) / pockets) * Math.PI * 2 + rotation;
      const ballX = centerX + Math.cos(ballAngle) * (radius - 20);
      const ballY = centerY + Math.sin(ballAngle) * (radius - 20);
      
      // Ball glow
      const ballGradient = ctx.createRadialGradient(ballX, ballY, 0, ballX, ballY, 10);
      ballGradient.addColorStop(0, '#FFFFFF');
      ballGradient.addColorStop(0.7, '#E5E5E5');
      ballGradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
      
      ctx.fillStyle = ballGradient;
      ctx.beginPath();
      ctx.arc(ballX, ballY, 10, 0, Math.PI * 2);
      ctx.fill();
      
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ballX, ballY, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    
    // Betting table
    renderRouletteBettingTable(ctx, 50, 400, gameState?.bets || []);
    
    ctx.textAlign = 'left';
  };

  // Helper function for roulette betting table
  const renderRouletteBettingTable = (ctx: CanvasRenderingContext2D, x: number, y: number, bets: any[]) => {
    // Betting table background
    ctx.fillStyle = 'rgba(26, 26, 26, 0.8)';
    ctx.fillRect(x, y, 700, 250);
    
    // Table border
    ctx.strokeStyle = '#FFD300';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, 700, 250);
    
    // Quick bet areas
    const quickBets = [
      { label: 'RED', color: '#DC2626', x: x + 20, y: y + 20, width: 100, height: 50 },
      { label: 'BLACK', color: '#1F2937', x: x + 140, y: y + 20, width: 100, height: 50 },
      { label: 'ODD', color: '#374151', x: x + 260, y: y + 20, width: 100, height: 50 },
      { label: 'EVEN', color: '#374151', x: x + 380, y: y + 20, width: 100, height: 50 },
      { label: '1-18', color: '#374151', x: x + 500, y: y + 20, width: 80, height: 50 },
      { label: '19-36', color: '#374151', x: x + 600, y: y + 20, width: 80, height: 50 }
    ];
    
    quickBets.forEach(bet => {
      ctx.fillStyle = bet.color;
      ctx.fillRect(bet.x, bet.y, bet.width, bet.height);
      
      ctx.strokeStyle = '#FFD300';
      ctx.lineWidth = 1;
      ctx.strokeRect(bet.x, bet.y, bet.width, bet.height);
      
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 14px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(bet.label, bet.x + bet.width/2, bet.y + bet.height/2 + 5);
    });
    
    // Number grid (simplified)
    const numberGrid = [
      [3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36],
      [2, 5, 8, 11, 14, 17, 20, 23, 26, 29, 32, 35],
      [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34]
    ];
    
    const cellWidth = 50;
    const cellHeight = 40;
    const gridStartX = x + 50;
    const gridStartY = y + 100;
    
    numberGrid.forEach((row, rowIndex) => {
      row.forEach((number, colIndex) => {
        const cellX = gridStartX + colIndex * cellWidth;
        const cellY = gridStartY + rowIndex * cellHeight;
        
        // Number color (European roulette rules)
        const redNumbers = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
        const isRed = redNumbers.includes(number);
        
        ctx.fillStyle = isRed ? '#DC2626' : '#1F2937';
        ctx.fillRect(cellX, cellY, cellWidth, cellHeight);
        
        ctx.strokeStyle = '#FFD300';
        ctx.lineWidth = 1;
        ctx.strokeRect(cellX, cellY, cellWidth, cellHeight);
        
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(number.toString(), cellX + cellWidth/2, cellY + cellHeight/2 + 4);
      });
    });
    
    // Zero pocket
    ctx.fillStyle = '#10B981';
    ctx.fillRect(x + 20, y + 100, cellWidth, cellHeight * 3);
    ctx.strokeStyle = '#FFD300';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 20, y + 100, cellWidth, cellHeight * 3);
    
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 16px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('0', x + 20 + cellWidth/2, y + 100 + (cellHeight * 3)/2 + 6);
    
    ctx.textAlign = 'left';
  };
  const renderDefaultGame = (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = '#EAEAEA';
    ctx.font = '48px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(`${gameType.toUpperCase()}`, 400, 300);
    ctx.fillText('Coming Soon', 400, 400);
    ctx.textAlign = 'left';
  };

  // Game-specific controls rendering
  const renderGameControls = (ctx: CanvasRenderingContext2D) => {
    const controlsX = 832;
    const controlsY = 0;
    const controlsWidth = 448;
    const controlsHeight = 720;
    
    // Controls background with advanced styling
    const controlsGradient = ctx.createLinearGradient(controlsX, controlsY, controlsX + controlsWidth, controlsY);
    controlsGradient.addColorStop(0, 'rgba(26, 26, 26, 0.95)');
    controlsGradient.addColorStop(1, 'rgba(12, 12, 12, 0.95)');
    
    ctx.fillStyle = controlsGradient;
    ctx.fillRect(controlsX, controlsY, controlsWidth, controlsHeight);
    
    // Border with glow
    ctx.strokeStyle = '#FFD300';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#FFD300';
    ctx.shadowBlur = 10;
    ctx.strokeRect(controlsX, controlsY, controlsWidth, controlsHeight);
    ctx.shadowBlur = 0;
    
    // Game-specific controls based on game type
    switch (gameType) {
      case 'dice':
        renderDiceControls(ctx, controlsX, controlsY, controlsWidth, controlsHeight);
        break;
      case 'crash':
        renderCrashControls(ctx, controlsX, controlsY, controlsWidth, controlsHeight);
        break;
      case 'mines':
        renderMinesControls(ctx, controlsX, controlsY, controlsWidth, controlsHeight);
        break;
      case 'limbo':
        renderLimboControls(ctx, controlsX, controlsY, controlsWidth, controlsHeight);
        break;
      case 'plinko':
        renderPlinkoControls(ctx, controlsX, controlsY, controlsWidth, controlsHeight);
        break;
      case 'wheel':
        renderWheelControls(ctx, controlsX, controlsY, controlsWidth, controlsHeight);
        break;
      case 'hilo':
        renderHiloControls(ctx, controlsX, controlsY, controlsWidth, controlsHeight);
        break;
      case 'blackjack':
        renderBlackjackControls(ctx, controlsX, controlsY, controlsWidth, controlsHeight);
        break;
      case 'roulette':
        renderRouletteControls(ctx, controlsX, controlsY, controlsWidth, controlsHeight);
        break;
    }
  };

  // Helper functions for advanced graphics
  const getDiceDotsPattern = (value: number): [number, number][] => {
    const patterns: { [key: number]: [number, number][] } = {
      1: [[0, 0]],
      2: [[-0.3, -0.3], [0.3, 0.3]],
      3: [[-0.3, -0.3], [0, 0], [0.3, 0.3]],
      4: [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]],
      5: [[-0.3, -0.3], [0.3, -0.3], [0, 0], [-0.3, 0.3], [0.3, 0.3]],
      6: [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0], [0.3, 0], [-0.3, 0.3], [0.3, 0.3]]
    };
    return patterns[value] || patterns[1];
  };

  const getPlinkoMultiplier = (binIndex: number, totalBins: number, risk: string): number => {
    const center = Math.floor(totalBins / 2);
    const distance = Math.abs(binIndex - center);
    
    const multipliers = {
      low: [0.5, 1, 1.5, 2, 3, 5, 3, 2, 1.5, 1, 0.5],
      medium: [0.3, 0.5, 1, 2, 5, 10, 5, 2, 1, 0.5, 0.3],
      high: [0.2, 0.3, 0.5, 2, 10, 50, 10, 2, 0.5, 0.3, 0.2]
    };
    
    const riskMultipliers = multipliers[risk as keyof typeof multipliers] || multipliers.medium;
    return riskMultipliers[Math.min(distance, riskMultipliers.length - 1)] || 1;
  };

  const updateParticles = () => {
    setParticles(prev => prev.map(particle => ({
      ...particle,
      x: particle.x + particle.vx,
      y: particle.y + particle.vy,
      vx: particle.vx * 0.98,
      vy: particle.vy * 0.98 + 0.1,
      life: particle.life - 1
    })).filter(particle => particle.life > 0));
  };

  const updateGlowEffects = () => {
    setGlowEffects(prev => prev.map(glow => ({
      ...glow,
      life: glow.life - 1,
      intensity: glow.life / glow.maxLife
    })).filter(glow => glow.life > 0));
  };

  const renderParticles = (ctx: CanvasRenderingContext2D) => {
    particles.forEach(particle => {
      const alpha = particle.life / particle.maxLife;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  };

  const renderGlowEffects = (ctx: CanvasRenderingContext2D) => {
    glowEffects.forEach(glow => {
      ctx.globalAlpha = glow.intensity * 0.5;
      ctx.fillStyle = glow.color;
      ctx.shadowColor = glow.color;
      ctx.shadowBlur = glow.radius;
      ctx.beginPath();
      ctx.arc(glow.x, glow.y, glow.radius * glow.intensity, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    });
    ctx.globalAlpha = 1;
  };

  // Additional helper functions would be implemented here for:
  // - renderCrashHistory
  // - renderMultiplierLadder
  // - renderMatrixBackground
  // - renderGlitchEffect
  // - renderPlinkoball
  // - renderCardHistory
  // - renderChoiceArrows
  // - renderCard3D
  // - renderChipStacks
  // - renderRouletteBettingTable
  // - All game-specific control renderers

  const getAnimationDuration = (gameType: string): number => {
    switch (gameType) {
      case 'dice': return 3000;
      case 'crash': return 0; // Real-time
      case 'mines': return 800;
      case 'limbo': return 2500;
      case 'plinko': return 5000;
      case 'wheel': return 6000;
      case 'hilo': return 1500;
      case 'blackjack': return 2000;
      case 'roulette': return 8000;
      default: return 2000;
    }
  };

  const renderGameAnimation = (ctx: CanvasRenderingContext2D, gameType: string, progress: number) => {
    // Animation-specific rendering based on game type and progress
    switch (gameType) {
      case 'dice':
        renderDiceGame(ctx, true);
        break;
      case 'crash':
        renderCrashGame(ctx, true);
        break;
      case 'mines':
        renderMinesGame(ctx, true);
        break;
      case 'limbo':
        renderLimboGame(ctx, true);
        break;
      case 'plinko':
        renderPlinkoGame(ctx, true);
        break;
      case 'wheel':
        renderWheelGame(ctx, true);
        break;
      case 'hilo':
        renderHiloGame(ctx, true);
        break;
      case 'blackjack':
        renderBlackjackGame(ctx, true);
        break;
      case 'roulette':
        renderRouletteGame(ctx, true);
        break;
    }
  };

  // Placeholder implementations for control renderers
  const renderDiceControls = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 24px Arial';
    ctx.fillText('DICE CONTROLS', x + 20, y + 50);
    
    // Over/Under buttons
    ctx.fillStyle = gameControls?.dice?.rollDirection === 'under' ? '#FFD300' : '#374151';
    ctx.fillRect(x + 20, y + 80, 180, 50);
    ctx.fillStyle = '#000000';
    ctx.font = '18px Arial';
    ctx.fillText('UNDER', x + 80, y + 110);
    
    ctx.fillStyle = gameControls?.dice?.rollDirection === 'over' ? '#FFD300' : '#374151';
    ctx.fillRect(x + 220, y + 80, 180, 50);
    ctx.fillStyle = '#000000';
    ctx.fillText('OVER', x + 290, y + 110);
    
    // Target number
    ctx.fillStyle = '#EAEAEA';
    ctx.font = '16px Arial';
    ctx.fillText(`Target: ${gameControls?.dice?.targetNumber?.toFixed(2) || '49.50'}`, x + 20, y + 170);
  };

  const renderCrashControls = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 24px Arial';
    ctx.fillText('CRASH CONTROLS', x + 20, y + 50);
    
    // Auto cashout
    ctx.fillStyle = '#EAEAEA';
    ctx.font = '16px Arial';
    ctx.fillText(`Auto Cashout: ${gameControls?.crash?.autoCashout?.toFixed(2) || '1.50'}x`, x + 20, y + 100);
    
    // Manual cashout button
    if (gameState?.multiplier > 1 && !gameState?.crashed) {
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(x + 20, y + 120, width - 40, 60);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 20px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('CASH OUT', x + width/2, y + 155);
      ctx.textAlign = 'left';
    }
  };

  const renderMinesControls = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 24px Arial';
    ctx.fillText('MINES CONTROLS', x + 20, y + 50);
    
    // Mine count
    ctx.fillStyle = '#EAEAEA';
    ctx.font = '16px Arial';
    ctx.fillText(`Mines: ${gameControls?.mines?.mineCount || 3}`, x + 20, y + 100);
    
    // Current multiplier
    const multiplier = gameState?.currentMultiplier || 1;
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 20px Arial';
    ctx.fillText(`${multiplier.toFixed(2)}x`, x + 20, y + 140);
  };

  const renderLimboControls = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 24px Arial';
    ctx.fillText('LIMBO CONTROLS', x + 20, y + 50);
    
    // Target multiplier
    ctx.fillStyle = '#EAEAEA';
    ctx.font = '16px Arial';
    ctx.fillText(`Target: ${gameControls?.limbo?.targetMultiplier?.toFixed(2) || '2.00'}x`, x + 20, y + 100);
  };

  const renderPlinkoControls = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 24px Arial';
    ctx.fillText('PLINKO CONTROLS', x + 20, y + 50);
    
    // Risk level
    ctx.fillStyle = '#EAEAEA';
    ctx.font = '16px Arial';
    ctx.fillText(`Risk: ${gameControls?.plinko?.riskLevel || 'Medium'}`, x + 20, y + 100);
    ctx.fillText(`Rows: ${gameControls?.plinko?.rows || 16}`, x + 20, y + 130);
  };

  const renderWheelControls = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 24px Arial';
    ctx.fillText('WHEEL CONTROLS', x + 20, y + 50);
    
    // Segments and risk
    ctx.fillStyle = '#EAEAEA';
    ctx.font = '16px Arial';
    ctx.fillText(`Segments: ${gameControls?.wheel?.segments || 20}`, x + 20, y + 100);
    ctx.fillText(`Risk: ${gameControls?.wheel?.wheelRisk || 'Medium'}`, x + 20, y + 130);
  };

  const renderHiloControls = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 24px Arial';
    ctx.fillText('HILO CONTROLS', x + 20, y + 50);
    
    // Higher/Lower buttons
    ctx.fillStyle = '#374151';
    ctx.fillRect(x + 20, y + 80, 180, 50);
    ctx.fillStyle = '#EAEAEA';
    ctx.font = '18px Arial';
    ctx.fillText('HIGHER', x + 70, y + 110);
    
    ctx.fillStyle = '#374151';
    ctx.fillRect(x + 220, y + 80, 180, 50);
    ctx.fillText('LOWER', x + 280, y + 110);
  };

  const renderBlackjackControls = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 24px Arial';
    ctx.fillText('BLACKJACK CONTROLS', x + 20, y + 50);
    
    // Action buttons
    const actions = ['HIT', 'STAND', 'DOUBLE', 'SPLIT'];
    actions.forEach((action, index) => {
      const buttonX = x + 20 + (index % 2) * 200;
      const buttonY = y + 80 + Math.floor(index / 2) * 60;
      
      ctx.fillStyle = '#374151';
      ctx.fillRect(buttonX, buttonY, 180, 50);
      ctx.fillStyle = '#EAEAEA';
      ctx.font = '16px Arial';
      ctx.fillText(action, buttonX + 60, buttonY + 30);
    });
  };

  const renderRouletteControls = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = '#FFD300';
    ctx.font = 'bold 24px Arial';
    ctx.fillText('ROULETTE CONTROLS', x + 20, y + 50);
    
    // Chip selector
    const chips = [5, 10, 25, 50, 100];
    chips.forEach((chip, index) => {
      const chipX = x + 20 + index * 80;
      const chipY = y + 80;
      
      ctx.fillStyle = gameControls?.roulette?.selectedChip === chip ? '#FFD300' : '#374151';
      ctx.beginPath();
      ctx.arc(chipX + 30, chipY + 30, 25, 0, Math.PI * 2);
      ctx.fill();
      
      ctx.fillStyle = '#000000';
      ctx.font = '12px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(chip.toString(), chipX + 30, chipY + 35);
    });
    ctx.textAlign = 'left';
  };

  // Mouse interaction handling
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleClick = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const x = (event.clientX - rect.left) * scaleX;
      const y = (event.clientY - rect.top) * scaleY;

      // Handle game-specific interactions
      if (gameType === 'mines' && onTileClick && x < 832) {
        const tileIndex = getMinesTileIndex(x, y);
        if (tileIndex !== -1 && !gameState?.revealedTiles?.includes(tileIndex)) {
          onTileClick(tileIndex);
        }
      }
    };

    const handleMouseMove = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const x = (event.clientX - rect.left) * scaleX;
      const y = (event.clientY - rect.top) * scaleY;

      if (gameType === 'mines' && x < 832) {
        const tileIndex = getMinesTileIndex(x, y);
        setHoveredTile(tileIndex);
      }
    };

    canvas.addEventListener('click', handleClick);
    canvas.addEventListener('mousemove', handleMouseMove);

    return () => {
      canvas.removeEventListener('click', handleClick);
      canvas.removeEventListener('mousemove', handleMouseMove);
    };
  }, [gameType, gameState, onTileClick]);

  const getMinesTileIndex = (x: number, y: number): number => {
    const gridSize = 5;
    const tileSize = 80;
    const spacing = 12;
    const startX = 100;
    const startY = 150;

    for (let row = 0; row < gridSize; row++) {
      for (let col = 0; col < gridSize; col++) {
        const tileX = startX + col * (tileSize + spacing);
        const tileY = startY + row * (tileSize + spacing);
        
        if (x >= tileX && x <= tileX + tileSize && y >= tileY && y <= tileY + tileSize) {
          return row * gridSize + col;
        }
      }
    }
    return -1;
  };

  return (
    <div className="relative w-full h-full flex items-center justify-center bg-[#0C0C0C]">
      <canvas
        ref={canvasRef}
        width={1280}
        height={720}
        className="border border-gray-700 rounded-lg cursor-pointer"
        style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
      />
      
      {/* Provably Fair Hash Display */}
      {result?.hash && (
        <div className="absolute bottom-4 right-4 bg-black bg-opacity-80 text-[#FFD300] px-3 py-1 rounded text-xs font-mono">
          Hash: {result.hash.slice(0, 16)}...
        </div>
      )}
    </div>
  );
};

export default GameCanvas;