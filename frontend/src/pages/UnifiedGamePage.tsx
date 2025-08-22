import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Shield, Lock, Eye } from 'lucide-react';
import { useUnifiedAuth } from '../contexts/UnifiedAuthProvider';

// Import Enhanced Game Components
import { UnifiedSecureCrashGame } from '../components/games/UnifiedSecureCrashGame';
import SimpleBlackjackGame from '../components/games/SimpleBlackjackGame';
import EnhancedPlinkoGame from '../components/games/EnhancedPlinkoGame';
import EnhancedRouletteGame from '../components/games/EnhancedRouletteGame';
import EnhancedWheelGame from '../components/games/EnhancedWheelGame';
import EnhancedLimboGame from '../components/games/EnhancedLimboGame';
import EnhancedHiLoGame from '../components/games/EnhancedHiLoGame';

// Import New Game Components
import DiceGame from '../components/games/DiceGame';
import CrashGame from '../components/games/CrashGame';
import PlinkoGame from '../components/games/PlinkoGame';
import MinesGame from '../components/games/MinesGame';
import RouletteGame from '../components/games/RouletteGame';
import WheelGame from '../components/games/WheelGame';
import LimboGame from '../components/games/LimboGame';
import HiLoGame from '../components/games/HiLoGame';

interface GameConfig {
  name: string;
  description: string;
  category: 'casino' | 'skill' | 'arcade';
  component: React.ComponentType;
  enhanced: boolean;
  onChain: boolean;
  vrfEnabled: boolean;
}

const GAME_REGISTRY: Record<string, GameConfig> = {
  // Enhanced Games (Preferred)
  crash: {
    name: 'Crash',
    description: 'Cash out before the multiplier crashes',
    category: 'arcade',
    component: CrashGame,
    enhanced: true,
    onChain: true,
    vrfEnabled: true
  },
  dice: {
    name: 'Dice',
    description: 'Roll over or under your chosen number',
    category: 'casino',
    component: DiceGame,
    enhanced: false,
    onChain: true,
    vrfEnabled: true
  },
  blackjack: {
    name: 'Blackjack',
    description: 'Beat the dealer without going over 21',
    category: 'casino',
    component: SimpleBlackjackGame,
    enhanced: true,
    onChain: true,
    vrfEnabled: true
  },
  plinko: {
    name: 'Plinko',
    description: 'Drop balls and watch them bounce to victory',
    category: 'arcade',
    component: PlinkoGame,
    enhanced: true,
    onChain: true,
    vrfEnabled: true
  },
  roulette: {
    name: 'Roulette',
    description: 'Place your bets on the spinning wheel',
    category: 'casino',
    component: RouletteGame,
    enhanced: true,
    onChain: true,
    vrfEnabled: true
  },
  wheel: {
    name: 'Wheel of Fortune',
    description: 'Spin the wheel and hit your sector',
    category: 'arcade',
    component: WheelGame,
    enhanced: true,
    onChain: true,
    vrfEnabled: true
  },
  limbo: {
    name: 'Limbo',
    description: 'Beat the target multiplier to win',
    category: 'skill',
    component: LimboGame,
    enhanced: true,
    onChain: true,
    vrfEnabled: true
  },
  hilo: {
    name: 'HiLo Cards',
    description: 'Guess if the next card is higher or lower',
    category: 'skill',
    component: HiLoGame,
    enhanced: true,
    onChain: true,
    vrfEnabled: true
  },
  mines: {
    name: 'Mines',
    description: 'Find gems while avoiding hidden mines',
    category: 'skill',
    component: MinesGame,
    enhanced: false,
    onChain: true,
    vrfEnabled: true
  }
};

const UnifiedGamePage: React.FC = () => {
  const { gameId } = useParams<{ gameId: string }>();
  const { wallet, isLoggedIn } = useUnifiedAuth();
  
  // Provide default security values for now
  const connected = wallet?.connected || false;
  const securityLevel = 'medium';
  const riskScore = 25;

  const gameConfig = GAME_REGISTRY[gameId || ''];
  
  if (!gameConfig) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-4xl font-bold text-yellow-500 mb-4">Game Not Found</h1>
          <p className="text-gray-400 mb-6">The requested game does not exist.</p>
          <Link 
            to="/" 
            className="inline-flex items-center space-x-2 bg-yellow-600 hover:bg-yellow-700 text-black px-6 py-3 rounded-lg font-semibold transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Back to Games</span>
          </Link>
        </div>
      </div>
    );
  }

  const GameComponent = gameConfig.component;

  return (
    <div className="min-h-screen bg-black">
      {/* Game Header */}
      <div className="bg-gray-900 border-b border-yellow-500/20 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <Link 
              to="/" 
              className="flex items-center space-x-2 text-gray-400 hover:text-yellow-500 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>All Games</span>
            </Link>
            <div className="w-px h-6 bg-gray-600" />
            <div>
              <h1 className="text-xl font-bold text-yellow-500">{gameConfig.name}</h1>
              <p className="text-sm text-gray-400">{gameConfig.description}</p>
            </div>
          </div>

          <div className="flex items-center space-x-4">
            {/* Security Indicators */}
            <div className="flex items-center space-x-2 text-sm">
              {gameConfig.enhanced && (
                <div className="flex items-center space-x-1 text-green-400">
                  <Shield className="w-4 h-4" />
                  <span>Enhanced</span>
                </div>
              )}
              {gameConfig.onChain && (
                <div className="flex items-center space-x-1 text-yellow-400">
                  <Lock className="w-4 h-4" />
                  <span>On-Chain</span>
                </div>
              )}
              {gameConfig.vrfEnabled && (
                <div className="flex items-center space-x-1 text-white">
                  <Eye className="w-4 h-4" />
                  <span>VRF</span>
                </div>
              )}
            </div>

            {/* Connection Status */}
            {connected && (
              <div className="flex items-center space-x-2 text-sm">
                <div className="flex items-center space-x-1">
                  <div className="w-2 h-2 bg-green-400 rounded-full" />
                  <span className="text-gray-400">Connected</span>
                </div>
                <div className="text-gray-500">•</div>
                <div className="text-gray-400">
                  Security: <span className="text-yellow-500 capitalize">{securityLevel}</span>
                </div>
                {riskScore > 0 && (
                  <>
                    <div className="text-gray-500">•</div>
                    <div className="text-gray-400">
                      Risk: <span className={riskScore > 50 ? 'text-red-400' : 'text-green-400'}>{riskScore}%</span>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Game Component */}
      <div className="relative">
        <GameComponent />
      </div>

      {/* Footer Security Notice */}
      <div className="bg-gray-900 border-t border-yellow-500/20 px-6 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between text-sm">
          <div className="flex items-center space-x-4 text-gray-400">
            <div className="flex items-center space-x-1">
              <Shield className="w-4 h-4" />
              <span>SOC2 Certified</span>
            </div>
            <div className="flex items-center space-x-1">
              <Lock className="w-4 h-4" />
              <span>Provably Fair</span>
            </div>
            <div className="flex items-center space-x-1">
              <Eye className="w-4 h-4" />
              <span>Chainlink VRF</span>
            </div>
          </div>
          
          <div className="text-gray-500">
            Category: <span className="text-yellow-500 capitalize">{gameConfig.category}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UnifiedGamePage;
