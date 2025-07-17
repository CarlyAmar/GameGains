import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { Connection, PublicKey } from '@solana/web3.js';
import * as ed25519 from '@noble/ed25519';

interface GameState {
  gameId: string;
  gameStatus: 'idle' | 'creating' | 'awaiting_vrf' | 'active' | 'won' | 'lost' | 'cashed_out';
  currentMultiplier: number;
  revealedTiles: number[];
  betAmount: number;
  mineCount: number;
  canCashOut: boolean;
  vrfRequestId?: string;
}

interface TileState {
  index: number;
  revealed: boolean;
  isMine: boolean;
  isAnimating: boolean;
}

interface GameConfig {
  minBet: number;
  maxBet: number;
  minMines: number;
  maxMines: number;
  gridSize: number;
}

const GAME_CONFIG: GameConfig = {
  minBet: 0.01,
  maxBet: 100,
  minMines: 1,
  maxMines: 24,
  gridSize: 25
};

export const SecureMinesGame: React.FC = () => {
  const { publicKey, signMessage } = useWallet();
  const [gameState, setGameState] = useState<GameState>({
    gameId: '',
    gameStatus: 'idle',
    currentMultiplier: 1.0,
    revealedTiles: [],
    betAmount: 0.1,
    mineCount: 3,
    canCashOut: false
  });

  const [tiles, setTiles] = useState<TileState[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localNonce, setLocalNonce] = useState<string>('');

  // Initialize tiles
  useEffect(() => {
    const initialTiles: TileState[] = Array.from({ length: GAME_CONFIG.gridSize }, (_, index) => ({
      index,
      revealed: false,
      isMine: false,
      isAnimating: false
    }));
    setTiles(initialTiles);
  }, []);

  // Update tiles when game state changes
  useEffect(() => {
    setTiles(prevTiles => 
      prevTiles.map(tile => ({
        ...tile,
        revealed: gameState.revealedTiles.includes(tile.index),
        isAnimating: false
      }))
    );
  }, [gameState.revealedTiles]);

  // Generate secure message for signing
  const generateSigningMessage = useCallback((action: string, data: any): string => {
    const timestamp = Date.now();
    const nonce = `${timestamp}_${Math.random().toString(36).substr(2, 9)}`;
    setLocalNonce(nonce);

    return JSON.stringify({
      action,
      data,
      wallet: publicKey?.toString(),
      timestamp,
      nonce,
      domain: 'gamegains.io',
      version: '1.0'
    });
  }, [publicKey]);

  // Sign message with wallet
  const signMessageSecurely = useCallback(async (message: string): Promise<string> => {
    if (!publicKey || !signMessage) {
      throw new Error('Wallet not connected');
    }

    try {
      const messageBytes = new TextEncoder().encode(message);
      const signature = await signMessage(messageBytes);
      return Buffer.from(signature).toString('base64');
    } catch (error) {
      console.error('Message signing failed:', error);
      throw new Error('Failed to sign message');
    }
  }, [publicKey, signMessage]);

  // Create new game
  const createGame = useCallback(async () => {
    if (!publicKey || !signMessage) {
      setError('Please connect your wallet');
      return;
    }

    if (gameState.betAmount < GAME_CONFIG.minBet || gameState.betAmount > GAME_CONFIG.maxBet) {
      setError(`Bet amount must be between ${GAME_CONFIG.minBet} and ${GAME_CONFIG.maxBet} SOL`);
      return;
    }

    if (gameState.mineCount < GAME_CONFIG.minMines || gameState.mineCount > GAME_CONFIG.maxMines) {
      setError(`Mine count must be between ${GAME_CONFIG.minMines} and ${GAME_CONFIG.maxMines}`);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      // Generate signing message
      const message = generateSigningMessage('create_mines_game', {
        betAmount: gameState.betAmount,
        mineCount: gameState.mineCount
      });

      // Sign message
      const signature = await signMessageSecurely(message);

      console.log('🎮 Creating secure mines game...');
      console.log('Message:', message);
      console.log('Signature:', signature);

      // Call API to create game
      const response = await fetch('/api/games/mines/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          playerWallet: publicKey.toString(),
          betAmount: gameState.betAmount,
          mineCount: gameState.mineCount,
          signature,
          message
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to create game');
      }

      const result = await response.json();
      
      setGameState(prev => ({
        ...prev,
        gameId: result.gameId,
        gameStatus: 'awaiting_vrf',
        vrfRequestId: result.vrfRequestId,
        revealedTiles: [],
        currentMultiplier: 1.0,
        canCashOut: false
      }));

      // Reset tiles
      setTiles(prevTiles =>
        prevTiles.map(tile => ({
          ...tile,
          revealed: false,
          isMine: false,
          isAnimating: false
        }))
      );

      console.log('✅ Game created successfully:', result.gameId);

      // Start polling for VRF fulfillment
      pollForGameReady(result.gameId);

    } catch (error) {
      console.error('Game creation failed:', error);
      setError(error instanceof Error ? error.message : 'Failed to create game');
    } finally {
      setIsLoading(false);
    }
  }, [publicKey, signMessage, gameState.betAmount, gameState.mineCount, generateSigningMessage, signMessageSecurely]);

  // Poll for game ready status
  const pollForGameReady = useCallback((gameId: string) => {
    const pollInterval = setInterval(async () => {
      try {
        const response = await fetch(`/api/games/mines/state/${gameId}?wallet=${publicKey?.toString()}`);
        if (response.ok) {
          const state = await response.json();
          if (state.gameStatus === 'active') {
            setGameState(prev => ({ ...prev, gameStatus: 'active' }));
            clearInterval(pollInterval);
            console.log('🟢 Game is now active and ready to play');
          }
        }
      } catch (error) {
        console.error('Error polling game state:', error);
      }
    }, 2000);

    // Stop polling after 5 minutes
    setTimeout(() => {
      clearInterval(pollInterval);
    }, 300000);
  }, [publicKey]);

  // Reveal tile
  const revealTile = useCallback(async (tileIndex: number) => {
    if (!publicKey || !signMessage || gameState.gameStatus !== 'active') {
      return;
    }

    if (gameState.revealedTiles.includes(tileIndex)) {
      return; // Tile already revealed
    }

    setIsLoading(true);
    setError(null);

    // Animate tile
    setTiles(prevTiles =>
      prevTiles.map(tile =>
        tile.index === tileIndex
          ? { ...tile, isAnimating: true }
          : tile
      )
    );

    try {
      // Generate signing message
      const message = generateSigningMessage('reveal_tile', {
        gameId: gameState.gameId,
        tileIndex
      });

      // Sign message
      const signature = await signMessageSecurely(message);

      console.log(`🎯 Revealing tile ${tileIndex}...`);

      // Call API to reveal tile
      const response = await fetch('/api/games/mines/reveal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          gameId: gameState.gameId,
          tileIndex,
          playerWallet: publicKey.toString(),
          signature,
          message
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to reveal tile');
      }

      const result = await response.json();
      
      console.log('Tile reveal result:', result);

      // Update game state
      setGameState(prev => ({
        ...prev,
        revealedTiles: result.revealedTiles,
        currentMultiplier: result.currentMultiplier,
        gameStatus: result.gameStatus,
        canCashOut: result.gameStatus === 'active' && result.revealedTiles.length > 0
      }));

      // Update tile state
      setTiles(prevTiles =>
        prevTiles.map(tile =>
          tile.index === tileIndex
            ? { ...tile, revealed: true, isMine: result.isMine, isAnimating: false }
            : { ...tile, isAnimating: false }
        )
      );

      if (result.isMine) {
        console.log('💥 Mine hit! Game over.');
      } else if (result.gameEnded) {
        console.log('🎉 Perfect game! All safe tiles revealed.');
      }

    } catch (error) {
      console.error('Tile reveal failed:', error);
      setError(error instanceof Error ? error.message : 'Failed to reveal tile');
      
      // Reset tile animation
      setTiles(prevTiles =>
        prevTiles.map(tile => ({ ...tile, isAnimating: false }))
      );
    } finally {
      setIsLoading(false);
    }
  }, [publicKey, signMessage, gameState, generateSigningMessage, signMessageSecurely]);

  // Cash out
  const cashOut = useCallback(async () => {
    if (!publicKey || !signMessage || !gameState.canCashOut) {
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      // Generate signing message
      const message = generateSigningMessage('cash_out', {
        gameId: gameState.gameId
      });

      // Sign message
      const signature = await signMessageSecurely(message);

      console.log('💰 Processing cash out...');

      // Call API to cash out
      const response = await fetch('/api/games/mines/cashout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          gameId: gameState.gameId,
          playerWallet: publicKey.toString(),
          signature,
          message
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to cash out');
      }

      const result = await response.json();
      
      console.log('Cash out result:', result);

      setGameState(prev => ({
        ...prev,
        gameStatus: 'cashed_out',
        canCashOut: false
      }));

      console.log(`✅ Cash out successful: ${result.winAmount} SOL`);

    } catch (error) {
      console.error('Cash out failed:', error);
      setError(error instanceof Error ? error.message : 'Failed to cash out');
    } finally {
      setIsLoading(false);
    }
  }, [publicKey, signMessage, gameState, generateSigningMessage, signMessageSecurely]);

  // Reset game
  const resetGame = useCallback(() => {
    setGameState({
      gameId: '',
      gameStatus: 'idle',
      currentMultiplier: 1.0,
      revealedTiles: [],
      betAmount: 0.1,
      mineCount: 3,
      canCashOut: false
    });
    
    setTiles(prevTiles =>
      prevTiles.map(tile => ({
        ...tile,
        revealed: false,
        isMine: false,
        isAnimating: false
      }))
    );
    
    setError(null);
  }, []);

  // Calculate potential winnings
  const potentialWinnings = useMemo(() => {
    return gameState.betAmount * gameState.currentMultiplier;
  }, [gameState.betAmount, gameState.currentMultiplier]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 text-white p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold mb-4 bg-gradient-to-r from-yellow-400 to-orange-500 bg-clip-text text-transparent">
            🎲 Secure Mines Game
          </h1>
          <p className="text-gray-300 mb-6">
            Provably fair mining game with Chainlink VRF randomness and blockchain validation
          </p>
          <WalletMultiButton className="btn-primary" />
        </div>

        {publicKey ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Game Controls */}
            <div className="lg:col-span-1 space-y-6">
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                <h2 className="text-xl font-semibold mb-4">Game Controls</h2>
                
                {gameState.gameStatus === 'idle' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium mb-2">Bet Amount (SOL)</label>
                      <input
                        type="number"
                        min={GAME_CONFIG.minBet}
                        max={GAME_CONFIG.maxBet}
                        step="0.01"
                        value={gameState.betAmount}
                        onChange={(e) => setGameState(prev => ({ 
                          ...prev, 
                          betAmount: parseFloat(e.target.value) || 0 
                        }))}
                        className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium mb-2">Mine Count</label>
                      <input
                        type="number"
                        min={GAME_CONFIG.minMines}
                        max={GAME_CONFIG.maxMines}
                        value={gameState.mineCount}
                        onChange={(e) => setGameState(prev => ({ 
                          ...prev, 
                          mineCount: parseInt(e.target.value) || 1 
                        }))}
                        className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                    
                    <button
                      onClick={createGame}
                      disabled={isLoading}
                      className="w-full py-3 bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg font-semibold transition-all duration-200"
                    >
                      {isLoading ? 'Creating Game...' : 'Create Secure Game'}
                    </button>
                  </div>
                )}

                {gameState.gameStatus === 'awaiting_vrf' && (
                  <div className="text-center py-8">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500 mx-auto mb-4"></div>
                    <p className="text-purple-400">Waiting for Chainlink VRF...</p>
                    <p className="text-sm text-gray-400 mt-2">
                      Generating cryptographically secure randomness
                    </p>
                  </div>
                )}

                {(gameState.gameStatus === 'active' || gameState.gameStatus === 'won' || gameState.gameStatus === 'lost' || gameState.gameStatus === 'cashed_out') && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4 text-center">
                      <div className="bg-slate-700/50 rounded-lg p-3">
                        <p className="text-sm text-gray-400">Current Multiplier</p>
                        <p className="text-lg font-bold text-yellow-400">
                          {gameState.currentMultiplier.toFixed(4)}x
                        </p>
                      </div>
                      <div className="bg-slate-700/50 rounded-lg p-3">
                        <p className="text-sm text-gray-400">Potential Win</p>
                        <p className="text-lg font-bold text-green-400">
                          {potentialWinnings.toFixed(4)} SOL
                        </p>
                      </div>
                    </div>

                    <div className="text-center text-sm text-gray-400">
                      <p>Tiles Revealed: {gameState.revealedTiles.length} / {GAME_CONFIG.gridSize - gameState.mineCount}</p>
                      <p>Mines: {gameState.mineCount}</p>
                    </div>

                    {gameState.canCashOut && (
                      <button
                        onClick={cashOut}
                        disabled={isLoading}
                        className="w-full py-3 bg-gradient-to-r from-yellow-500 to-orange-600 hover:from-yellow-600 hover:to-orange-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg font-semibold transition-all duration-200"
                      >
                        {isLoading ? 'Processing...' : `Cash Out ${potentialWinnings.toFixed(4)} SOL`}
                      </button>
                    )}

                    {(gameState.gameStatus === 'won' || gameState.gameStatus === 'lost' || gameState.gameStatus === 'cashed_out') && (
                      <button
                        onClick={resetGame}
                        className="w-full py-3 bg-gradient-to-r from-yellow-500 to-yellow-600 hover:from-yellow-600 hover:to-yellow-700 rounded-lg font-semibold transition-all duration-200"
                      >
                        Play Again
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Game Status */}
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                <h3 className="text-lg font-semibold mb-3">Game Status</h3>
                <div className="space-y-2 text-sm">
                  <p>Status: <span className={`font-medium ${
                    gameState.gameStatus === 'active' ? 'text-green-400' :
                    gameState.gameStatus === 'won' ? 'text-yellow-400' :
                    gameState.gameStatus === 'lost' ? 'text-red-400' :
                    gameState.gameStatus === 'cashed_out' ? 'text-yellow-400' :
                    'text-gray-400'
                  }`}>{gameState.gameStatus}</span></p>
                  {gameState.gameId && (
                    <p>Game ID: <span className="text-purple-400 font-mono text-xs">{gameState.gameId.slice(0, 16)}...</span></p>
                  )}
                  {gameState.vrfRequestId && (
                    <p>VRF Request: <span className="text-orange-400 font-mono text-xs">{gameState.vrfRequestId.slice(0, 16)}...</span></p>
                  )}
                </div>
              </div>

              {/* Security Features */}
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                <h3 className="text-lg font-semibold mb-3">🔐 Security Features</h3>
                <ul className="text-sm space-y-2 text-gray-300">
                  <li>• Chainlink VRF randomness</li>
                  <li>• Server-side validation</li>
                  <li>• Cryptographic signatures</li>
                  <li>• Blockchain settlement</li>
                  <li>• Replay attack prevention</li>
                </ul>
              </div>
            </div>

            {/* Game Grid */}
            <div className="lg:col-span-2">
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-xl p-6">
                <div className="grid grid-cols-5 gap-2 max-w-md mx-auto">
                  {tiles.map((tile) => (
                    <button
                      key={tile.index}
                      onClick={() => revealTile(tile.index)}
                      disabled={
                        gameState.gameStatus !== 'active' ||
                        tile.revealed ||
                        isLoading ||
                        tile.isAnimating
                      }
                      className={`
                        aspect-square rounded-lg border-2 font-bold text-lg transition-all duration-300 transform
                        ${tile.revealed
                          ? tile.isMine
                            ? 'bg-red-600 border-red-500 text-white'
                            : 'bg-green-600 border-green-500 text-white'
                          : gameState.gameStatus === 'active'
                          ? 'bg-slate-700 border-slate-600 hover:bg-slate-600 hover:scale-105 hover:border-purple-500'
                          : 'bg-slate-800 border-slate-700 cursor-not-allowed'
                        }
                        ${tile.isAnimating ? 'animate-pulse scale-110' : ''}
                      `}
                    >
                      {tile.revealed ? (tile.isMine ? '💣' : '💎') : '?'}
                    </button>
                  ))}
                </div>

                {gameState.gameStatus === 'lost' && (
                  <div className="text-center mt-6 p-4 bg-red-900/50 border border-red-700 rounded-lg">
                    <p className="text-red-400 font-semibold">💥 Mine Hit! Game Over</p>
                  </div>
                )}

                {gameState.gameStatus === 'won' && (
                  <div className="text-center mt-6 p-4 bg-green-900/50 border border-green-700 rounded-lg">
                    <p className="text-green-400 font-semibold">🎉 Perfect Game! All Safe Tiles Found</p>
                  </div>
                )}

                {gameState.gameStatus === 'cashed_out' && (
                  <div className="text-center mt-6 p-4 bg-yellow-900/50 border border-yellow-700 rounded-lg">
                    <p className="text-yellow-400 font-semibold">💰 Successfully Cashed Out!</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-20">
            <h2 className="text-2xl font-semibold mb-4">Connect Your Wallet</h2>
            <p className="text-gray-400 mb-8">Connect your Solana wallet to start playing the secure mines game</p>
            <WalletMultiButton className="btn-primary" />
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div className="fixed bottom-6 right-6 bg-red-900/90 border border-red-700 text-red-300 px-6 py-4 rounded-lg shadow-lg max-w-md">
            <p className="font-semibold">Error</p>
            <p className="text-sm">{error}</p>
            <button
              onClick={() => setError(null)}
              className="mt-2 text-xs text-red-400 hover:text-red-300 underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default SecureMinesGame;