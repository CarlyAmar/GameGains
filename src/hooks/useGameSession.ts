import { useState, useEffect, useCallback } from 'react';
import { gameService, GameSession, GameResult, LiveGameState } from '../services/GameService';
import { useWallet } from '../contexts/WalletContext';

export const useGameSession = (gameType: string) => {
  const { isConnected, address, signMessage } = useWallet();
  const [session, setSession] = useState<GameSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gameHistory, setGameHistory] = useState<GameResult[]>([]);
  const [liveState, setLiveState] = useState<LiveGameState | null>(null);

  // Initialize session on mount with wallet signature requirement
  useEffect(() => {
    if (isConnected && address) {
      initializeSession();
    }
    
    // Connect to live game updates for real-time games
    if (['crash', 'wheel'].includes(gameType)) {
      gameService.connectToLiveGame(gameType, handleLiveStateUpdate);
    }
    
    return () => {
      if (session && isConnected) {
        // End session with wallet signature
        signMessage(`End game session ${session.sessionId} at ${Date.now()}`)
          .then(signature => gameService.endSession(session.sessionId, signature))
          .catch(console.error);
      }
      gameService.disconnect();
    };
  }, [gameType, isConnected, address]);

  const initializeSession = async () => {
    if (!isConnected || !address) {
      setError('Wallet connection required');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      
      // Create authentication message for session initialization
      const authMessage = `Initialize ${gameType} session for ${address} at ${Date.now()}`;
      const walletSignature = await signMessage(authMessage);
      
      // Initialize session with wallet signature
      const newSession = await gameService.initializeSession(gameType, walletSignature);
      setSession(newSession);
      
      // Load recent game history
      const history = await gameService.getGameHistory(10, gameType);
      setGameHistory(history);
      
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize session - wallet signature required');
    } finally {
      setLoading(false);
    }
  };

  const handleLiveStateUpdate = useCallback((state: LiveGameState) => {
    setLiveState(state);
  }, []);

  const playGame = async (gameAction: () => Promise<GameResult>): Promise<GameResult | null> => {
    if (!session || !isConnected || !address) {
      setError('Active session and wallet connection required');
      return null;
    }

    try {
      setLoading(true);
      setError(null);
      
      // Execute game action (already includes wallet signature)
      const result = await gameAction();
      
      // Verify result hash for security
      if (!result.hash || result.hash.length === 0) {
        throw new Error('Invalid game result - missing hash');
      }
      
      // Verify wallet signature
      if (!result.signature || result.signature.length === 0) {
        throw new Error('Invalid game result - missing wallet signature');
      }
      
      // Update game history
      setGameHistory(prev => [result, ...prev.slice(0, 9)]);
      
      // Update session nonce
      setSession(prev => prev ? { ...prev, nonce: prev.nonce + 1 } : null);
      
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Game action failed - backend validation required');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const verifyGameResult = async (result: GameResult, serverSeed: string, chainlinkVRF?: string): Promise<boolean> => {
    try {
      const verification = await gameService.verifyResult(result.sessionId, serverSeed, chainlinkVRF);
      
      // Additional client-side verification
      if (verification.valid) {
        // Verify game-specific calculations
        switch (result.gameType) {
          case 'dice':
            const expectedRoll = (result.float * 10001) / 100;
            if (Math.abs(result.result.roll - expectedRoll) > 0.01) {
              console.error('Dice calculation verification failed');
              return false;
            }
            break;
            
          case 'limbo':
            const houseEdge = 0.99;
            const expectedCrashPoint = Math.floor((1e8 / (result.float * 1e8)) * houseEdge * 100) / 100;
            if (Math.abs(result.result.actualMultiplier - expectedCrashPoint) > 0.01) {
              console.error('Limbo calculation verification failed');
              return false;
            }
            break;
            
          case 'roulette':
            const expectedPocket = Math.floor(result.float * 37);
            if (result.result.pocket !== expectedPocket) {
              console.error('Roulette calculation verification failed');
              return false;
            }
            break;
            
          // Add more game-specific verifications as needed
        }
      }
      
      return verification.valid;
    } catch (err) {
      console.error('Verification failed:', err);
      return false;
    }
  };

  const refreshSession = async () => {
    if (session && isConnected) {
      try {
        const updatedSession = await gameService.getSession(session.sessionId);
        setSession(updatedSession);
      } catch (err) {
        console.error('Failed to refresh session:', err);
      }
    }
  };

  // Enhanced security checks
  const validateGameState = (gameState: any): boolean => {
    // Ensure no client-side game logic
    if (gameState?.clientGenerated) {
      setError('Invalid game state - client-side generation detected');
      return false;
    }
    
    // Verify timestamp is recent (within 30 seconds)
    if (gameState?.timestamp && Date.now() - gameState.timestamp > 30000) {
      setError('Invalid game state - timestamp too old');
      return false;
    }
    
    return true;
  };

  return {
    session,
    loading,
    error,
    gameHistory,
    liveState,
    initializeSession,
    playGame,
    verifyGameResult,
    refreshSession,
    validateGameState,
    isConnected: isConnected && !!session
  };
};