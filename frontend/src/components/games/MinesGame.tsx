import React, { useState, useEffect } from 'react';
import { Play, RotateCcw, Gem, Bomb, DollarSign } from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import Button from '../ui/Button';
import Card from '../ui/Card';

interface Cell {
  id: number;
  revealed: boolean;
  isMine: boolean;
  isGem: boolean;
}

const MinesGame: React.FC = () => {
  const { connected, balance } = useSecureWallet();
  const [betAmount, setBetAmount] = useState(0.1);
  const [minesCount, setMinesCount] = useState(3);
  const [gameState, setGameState] = useState<'betting' | 'playing' | 'won' | 'lost'>('betting');
  const [grid, setGrid] = useState<Cell[]>([]);
  const [gemsFound, setGemsFound] = useState(0);
  const [currentMultiplier, setCurrentMultiplier] = useState(1.0);
  const [canCashOut, setCanCashOut] = useState(false);

  const GRID_SIZE = 25; // 5x5 grid

  useEffect(() => {
    initializeGrid();
  }, []);

  const initializeGrid = () => {
    const newGrid: Cell[] = Array.from({ length: GRID_SIZE }, (_, index) => ({
      id: index,
      revealed: false,
      isMine: false,
      isGem: false
    }));
    setGrid(newGrid);
  };

  const calculateMultiplier = (gems: number, mines: number) => {
    if (gems === 0) return 1.0;
    const safeSpots = GRID_SIZE - mines;
    const probability = 1;
    for (let i = 0; i < gems; i++) {
      const remaining = safeSpots - i;
      const total = GRID_SIZE - i;
      // Simplified multiplier calculation
    }
    return Math.pow(1.15, gems); // Simplified multiplier
  };

  const startGame = () => {
    if (!connected) return;
    
    setGameState('playing');
    setGemsFound(0);
    setCurrentMultiplier(1.0);
    setCanCashOut(false);
    
    // Create new grid with mines
    const newGrid: Cell[] = Array.from({ length: GRID_SIZE }, (_, index) => ({
      id: index,
      revealed: false,
      isMine: false,
      isGem: false
    }));
    
    // Place mines randomly
    const minePositions = new Set<number>();
    while (minePositions.size < minesCount) {
      const position = Math.floor(Math.random() * GRID_SIZE);
      minePositions.add(position);
    }
    
    // Set mines in grid
    minePositions.forEach(position => {
      newGrid[position].isMine = true;
    });
    
    // Set gems in remaining cells
    newGrid.forEach(cell => {
      if (!cell.isMine) {
        cell.isGem = true;
      }
    });
    
    setGrid(newGrid);
  };

  const revealCell = (cellId: number) => {
    if (gameState !== 'playing') return;
    
    const cell = grid[cellId];
    if (cell.revealed) return;
    
    const newGrid = [...grid];
    newGrid[cellId].revealed = true;
    
    if (cell.isMine) {
      // Hit a mine - game over
      setGameState('lost');
      console.log(`Lost ${betAmount.toFixed(4)} SOL`);
      
      // Reveal all mines
      newGrid.forEach(cell => {
        if (cell.isMine) {
          cell.revealed = true;
        }
      });
    } else {
      // Found a gem
      const newGemsFound = gemsFound + 1;
      setGemsFound(newGemsFound);
      
      const newMultiplier = calculateMultiplier(newGemsFound, minesCount);
      setCurrentMultiplier(newMultiplier);
      setCanCashOut(true);
      
      // Check if won (all gems found)
      const totalGems = GRID_SIZE - minesCount;
      if (newGemsFound === totalGems) {
        setGameState('won');
        const winAmount = betAmount * newMultiplier;
        console.log(`Won ${winAmount.toFixed(4)} SOL`);
      }
    }
    
    setGrid(newGrid);
  };

  const cashOut = () => {
    if (!canCashOut) return;
    
    setGameState('won');
    const winAmount = betAmount * currentMultiplier;
    console.log(`Won ${winAmount.toFixed(4)} SOL`);
  };

  const resetGame = () => {
    setGameState('betting');
    setGemsFound(0);
    setCurrentMultiplier(1.0);
    setCanCashOut(false);
    initializeGrid();
  };

  const getCellContent = (cell: Cell) => {
    if (!cell.revealed) {
      return <div className="w-8 h-8 bg-gray-600 rounded" />;
    }
    
    if (cell.isMine) {
      return <Bomb className="w-6 h-6 text-red-400" />;
    }
    
    if (cell.isGem) {
      return <Gem className="w-6 h-6 text-green-400" />;
    }
    
    return <div className="w-8 h-8 bg-gray-700 rounded" />;
  };

  const getCellStyle = (cell: Cell) => {
    if (!cell.revealed) {
      return 'bg-gray-700 hover:bg-gray-600 cursor-pointer';
    }
    
    if (cell.isMine) {
      return 'bg-red-900';
    }
    
    if (cell.isGem) {
      return 'bg-green-900';
    }
    
    return 'bg-gray-800';
  };

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Game Display */}
          <div className="lg:col-span-2">
            <Card className="p-6">
              <h2 className="text-2xl font-bold text-yellow-400 mb-6">Mines</h2>
              
              {/* Game Grid */}
              <div className="bg-gray-900 rounded-xl p-6 mb-4">
                <div className="grid grid-cols-5 gap-2 max-w-md mx-auto">
                  {grid.map((cell) => (
                    <button
                      key={cell.id}
                      onClick={() => revealCell(cell.id)}
                      disabled={gameState !== 'playing'}
                      className={`
                        w-16 h-16 rounded-lg border-2 border-gray-600 
                        flex items-center justify-center transition-all
                        ${getCellStyle(cell)}
                        disabled:cursor-not-allowed
                      `}
                    >
                      {getCellContent(cell)}
                    </button>
                  ))}
                </div>
              </div>
              
              {/* Game Stats */}
              <div className="grid grid-cols-3 gap-4 mb-4">
                <div className="bg-gray-800 rounded-lg p-4 text-center">
                  <div className="text-sm text-gray-400">Gems Found</div>
                  <div className="text-xl font-bold text-green-400">{gemsFound}</div>
                </div>
                <div className="bg-gray-800 rounded-lg p-4 text-center">
                  <div className="text-sm text-gray-400">Multiplier</div>
                  <div className="text-xl font-bold text-yellow-400">{currentMultiplier.toFixed(2)}x</div>
                </div>
                <div className="bg-gray-800 rounded-lg p-4 text-center">
                  <div className="text-sm text-gray-400">Potential Win</div>
                  <div className="text-xl font-bold text-green-400">
                    {(betAmount * currentMultiplier).toFixed(4)} SOL
                  </div>
                </div>
              </div>
              
              {/* Result Display */}
              {gameState === 'won' && (
                <div className="bg-green-900 text-green-400 p-4 rounded-lg text-center mb-4">
                  <div className="text-lg font-bold">YOU WIN!</div>
                  <div>Won {(betAmount * currentMultiplier).toFixed(4)} SOL</div>
                </div>
              )}
              
              {gameState === 'lost' && (
                <div className="bg-red-900 text-red-400 p-4 rounded-lg text-center mb-4">
                  <div className="text-lg font-bold">YOU LOSE!</div>
                  <div>Hit a mine! Lost {betAmount.toFixed(4)} SOL</div>
                </div>
              )}
              
              {/* Cash Out Button */}
              {gameState === 'playing' && canCashOut && (
                <Button
                  onClick={cashOut}
                  className="w-full bg-green-600 hover:bg-green-700"
                  icon={<DollarSign className="w-4 h-4" />}
                >
                  Cash Out {(betAmount * currentMultiplier).toFixed(4)} SOL
                </Button>
              )}
            </Card>
          </div>

          {/* Betting Panel */}
          <Card className="p-6">
            <h3 className="text-xl font-bold text-yellow-400 mb-6">Betting</h3>
            
            {/* Balance */}
            <div className="bg-gray-800 rounded-lg p-4 mb-6">
              <div className="text-sm text-gray-400">Balance</div>
              <div className="text-2xl font-bold text-green-400">{connected ? balance.toFixed(4) : '0.0000'} SOL</div>
            </div>

            {/* Bet Amount */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Bet Amount
              </label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  value={betAmount}
                  onChange={(e) => setBetAmount(parseFloat(e.target.value) || 0)}
                  step="0.01"
                  min="0.01"
                  max={balance}
                  disabled={gameState === 'playing'}
                  className="flex-1 px-3 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white disabled:opacity-50"
                />
                <span className="text-gray-400">SOL</span>
              </div>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => setBetAmount(0.1)}
                  disabled={gameState === 'playing'}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  0.1
                </button>
                <button
                  onClick={() => setBetAmount(0.5)}
                  disabled={gameState === 'playing'}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  0.5
                </button>
                <button
                  onClick={() => setBetAmount(1.0)}
                  disabled={gameState === 'playing'}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  1.0
                </button>
              </div>
            </div>

            {/* Mines Count */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Number of Mines
              </label>
              <input
                type="range"
                min="1"
                max="10"
                value={minesCount}
                onChange={(e) => setMinesCount(parseInt(e.target.value))}
                disabled={gameState === 'playing'}
                className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer disabled:opacity-50"
              />
              <div className="flex justify-between text-xs text-gray-400 mt-1">
                <span>1</span>
                <span className="text-yellow-400">{minesCount}</span>
                <span>10</span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-4">
              {gameState === 'betting' && (
                <Button
                  onClick={startGame}
                  disabled={!connected}
                  className="w-full"
                  icon={<Play className="w-4 h-4" />}
                >
                  {connected ? 'Start Game' : 'Connect Wallet'}
                </Button>
              )}
              
              {(gameState === 'won' || gameState === 'lost') && (
                <Button
                  onClick={resetGame}
                  className="w-full"
                  icon={<RotateCcw className="w-4 h-4" />}
                >
                  Play Again
                </Button>
              )}
            </div>

            {/* Game Info */}
            <div className="mt-6 space-y-4">
              <div className="flex justify-between">
                <span className="text-gray-400">Mines</span>
                <span className="text-red-400">{minesCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Safe Spots</span>
                <span className="text-green-400">{GRID_SIZE - minesCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Game State</span>
                <span className={`capitalize ${
                  gameState === 'playing' ? 'text-yellow-400' :
                  gameState === 'won' ? 'text-green-400' :
                  gameState === 'lost' ? 'text-red-400' :
                  'text-gray-400'
                }`}>
                  {gameState}
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default MinesGame;