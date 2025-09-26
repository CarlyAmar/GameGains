import React, { useEffect, useState, useRef } from 'react';
import { Play, RotateCcw, Spade, Heart, Diamond, Club, Plus, Loader2 } from 'lucide-react';
import { useUnifiedAuth } from '../../contexts/UnifiedAuthProvider';
import Button from '../ui/Button';
import Card from '../ui/Card';
import TransferToGamingWallet from '../TransferToGamingWallet';
import axios from 'axios';
import { Connection, PublicKey } from '@solana/web3.js';
import { AnchorProvider } from '@coral-xyz/anchor';
import { SolanaGameContract } from '../../services/solanaContract';

interface PlayingCard {
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades';
  rank: string;
  value: number;
  faceUp: boolean;
}

const str_to_card = (card_str: string): PlayingCard => {
  // Extract suit (last character)
  const suitChar = card_str.slice(-1).toLowerCase();

  // Extract value (everything except last character)
  const valueStr = card_str.slice(0, -1);

  // Map suit character to full suit name
  const suitMap: { [key: string]: PlayingCard['suit'] } = {
    'h': 'hearts',
    'd': 'diamonds',
    'c': 'clubs',
    's': 'spades'
  };

  const suit = suitMap[suitChar];
  if (!suit) {
    throw new Error(`Invalid suit: ${suitChar}`);
  }

  // Parse value
  let value: number;
  let display: string;

  if (valueStr === 'A') {
    value = 1;
    display = 'A';
  } else if (valueStr === 'J') {
    value = 11;
    display = 'J';
  } else if (valueStr === 'Q') {
    value = 12;
    display = 'Q';
  } else if (valueStr === 'K') {
    value = 13;
    display = 'K';
  } else {
    value = parseInt(valueStr);
    display = valueStr;
    if (isNaN(value) || value < 2 || value > 10) {
      throw new Error(`Invalid card value: ${valueStr}`);
    }
  }

  return { suit, value, rank: display, faceUp: true };
}

interface GameState {
  player_hand: Array<PlayingCard>;
  dealer_hand: Array<PlayingCard>;
  player_value: number;
  dealer_value: number;
  hits: number;
  doubledown: boolean;
  finished: boolean;
  won: boolean;
}

const SimpleBlackjackGame: React.FC = () => {
  const api_base = 'http://127.0.0.1:8000/api';
  const { wallet, isLoggedIn, user, getGamingWalletBalance } = useUnifiedAuth();

  // Game configuration
  const MIN_BET = 0.01; // 0.01 SOL minimum bet for blackjack

  // Extract wallet properties
  const connected = wallet?.connected || false;
  const balance = wallet?.balance || 0;
  const publicKey = wallet?.publicKey || null;
  const walletAdapter = wallet?.walletAdapter || null;

  // Gaming wallet balance
  const gamingBalance = user?.gaming_balance || 0;

  // Can play logic: either wallet connected OR gaming wallet has sufficient funds
  const canPlay = isLoggedIn && (connected || gamingBalance >= MIN_BET);
  
  // Solana contract integration
  const [solanaContract, setSolanaContract] = useState<SolanaGameContract | null>(null);
  const [houseBalance, setHouseBalance] = useState<number>(0);
  
  // Transfer modal state
  const [showTransferModal, setShowTransferModal] = useState(false);
  
  
  // Game metadata
  const [gameID, setGameID] = useState<number | null>(null);

  // Game state
  const [gameStateBJ, setGameStateBJ] = useState<GameState>({
    player_hand: [],
    dealer_hand: [],
    player_value: 0,
    dealer_value: 0,
    hits: 0,
    doubledown: false,
    finished: false,
    won: false
  });

  // Loading states for transaction processing
  const [isCreatingGame, setIsCreatingGame] = useState(false);
  const [isProcessingAction, setIsProcessingAction] = useState(false);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);

  const getHouseAccountBalance = async (): Promise<number> => {
    try {
      const rpcUrl = import.meta.env.VITE_SOLANA_NETWORK === 'local'
        ? 'http://localhost:8899'
        : 'https://api.devnet.solana.com';
      const connection = new Connection(rpcUrl, 'confirmed');
      const houseAccountAddress = 'EeSDkFN4G8Rjn1vdg8JvJj7ybNvUW47amSt6uJgPZfrr';
      const response = await connection.getBalance(new PublicKey(houseAccountAddress));
      return response / 1_000_000_000; // Convert lamports to SOL
    } catch (error) {
      console.error('Failed to get house account balance:', error);
      return 0;
    }
  };

  const initSolanaContract = async () => {
    if (connected && publicKey) {
      try {
        const rpcUrl = import.meta.env.VITE_SOLANA_NETWORK === 'local'
          ? 'http://localhost:8899'
          : 'https://api.devnet.solana.com';
        const connection = new Connection(rpcUrl, 'confirmed');
        console.log('Wallet object:', walletAdapter);
        console.log('Wallet publicKey:', walletAdapter?.publicKey);
        const provider = new AnchorProvider(connection, walletAdapter as any, {});
        const contract = new SolanaGameContract(connection);
        await contract.initialize(provider);
        setSolanaContract(contract);
        
        // Get house account balance
        const houseAccountBalance = await getHouseAccountBalance();
        setHouseBalance(houseAccountBalance);
        
        console.log('🎮 Solana contract integration ready');
        console.log('🎮 House balance:', houseAccountBalance);
      } catch (error) {
        console.error('Failed to initialize Solana contract:', error);
      }
    }
  }

  // Initialize Solana contract when wallet connects
  useEffect(() => {
    initSolanaContract();
  }, [connected , publicKey]);

  // Load house balance on component mount
  useEffect(() => {
    const loadHouseBalance = async () => {
      const balance = await getHouseAccountBalance();
      setHouseBalance(balance);
    };
    loadHouseBalance();
  }, []);

  // Refresh gaming wallet balance when user logs in (only once per session)
  useEffect(() => {
    if (isLoggedIn && user?.id && (user?.gaming_balance === undefined || user?.gaming_balance === 0)) {
      console.log("Fetching gaming wallet balance for user", user.id);
      getGamingWalletBalance();
    }
  }, [isLoggedIn, user?.id, user?.gaming_balance]);

  // Check for active games when component loads
  useEffect(() => {
    if (isLoggedIn && !gameID) {
      checkForActiveGame();
    }
  }, [isLoggedIn]);

  const checkForActiveGame = async () => {
    try {
      const response = await axios.get(api_base + '/blackjack/active', {
        headers: {
          'Authorization': `Token ${localStorage.getItem('auth_token')}`
        }
      });

      if (response.data.active_game) {
        const activeGame = response.data.active_game;
        console.log('🔄 Found existing game on page load:', activeGame.game_id);
        
        setGameID(activeGame.game_id);
        setBetAmount(activeGame.bet);
        
        // Load the existing game state
        if (activeGame.state) {
          const data = activeGame.state;
          const player_hand_parsed = data.player_hand.map((card: string) => str_to_card(card));
          const dealer_hand_parsed = data.dealer_hand.map((card: string) => str_to_card(card));
          if (!data.finished) {
            dealer_hand_parsed.push({
              suit: 'spades',
              rank: 'A',
              value: 11,
              faceUp: false
            });
          }
          setGameStateBJ({
            player_hand: player_hand_parsed,
            dealer_hand: dealer_hand_parsed,
            player_value: data.player_value,
            dealer_value: data.dealer_value,
            hits: data.hits,
            doubledown: data.doubledown,
            finished: data.finished,
            won: data.won          
          });
        }
      } else {
        console.log('No active game found');
      }
    } catch (error) {
      console.log("Error checking for active game:", error);
    }
  };


  useEffect(() => {
    if (!gameID) 
      return;
    loadGameState();
  }, [gameID, connected]);
  
  const [betAmount, setBetAmount] = useState(MIN_BET);
 
  const createGame = async (): Promise<void> => {
    if (!isLoggedIn || !user) {
      alert("Please log in to play");
      return;
    }

    if (betAmount < MIN_BET) {
      alert(`Minimum bet is ${MIN_BET} SOL`);
      return;
    }

    if (betAmount > gamingBalance) {
      alert(`Insufficient gaming wallet balance. You have ${gamingBalance.toFixed(4)} SOL available.`);
      return;
    }

    const gameExists = gameID !== null && gameID !== undefined;

    if (gameExists) {
      alert('Game already in progress. Finish or reset the current game first.');
      return;
    }

    setIsCreatingGame(true);
    try {
      console.log('🎮 Creating blackjack game with gaming wallet, bet:', betAmount, 'SOL');

      // Create game in backend - server will handle gaming wallet transactions
      const response = await axios.post(api_base + '/blackjack', {
        bet: betAmount,
      }, {
        headers: {
          'Authorization': `Token ${localStorage.getItem('auth_token')}`
        }
      });

      if (response.data.error || response.status !== 200) {
        console.error("Error creating game:", response.data.error);
        alert(response.data.error);
        return;
      }
      
      // Update house balance after transaction
      const newHouseBalance = await getHouseAccountBalance();
      setHouseBalance(newHouseBalance);
      
      setGameID(response.data.game_id);
      
      // Handle both new and resumed games
      if (response.data.resumed) {
        console.log('🔄 Resumed existing blackjack game:', response.data.game_id);
        // Update game state immediately if game was resumed
        if (response.data.state) {
          const data = response.data.state;
          const player_hand_parsed = data.player_hand.map((card: string) => str_to_card(card));
          const dealer_hand_parsed = data.dealer_hand.map((card: string) => str_to_card(card));
          // If game not finished, add face-down card to dealer
          if (!data.finished) {
            dealer_hand_parsed.push({
              suit: 'spades',
              rank: 'A',
              value: 11,
              faceUp: false
            });
          }
          setGameStateBJ({
            player_hand: player_hand_parsed,
            dealer_hand: dealer_hand_parsed,
            player_value: data.player_value,
            dealer_value: data.dealer_value,
            hits: data.hits,
            doubledown: data.doubledown,
            finished: data.finished,
            won: data.won          
          });
          // Update bet amount to match the resumed game
          setBetAmount(response.data.bet);
        }
      } else {
        console.log('🎮 New blackjack game created:', response.data.game_id);
        // For new games, the state will be loaded by the useEffect
      }
      
      // Refresh gaming wallet balance after successful game creation
      if (isLoggedIn) {
        getGamingWalletBalance();
      }

    } catch (error) {
      console.error("Error creating game with contract:", error);
      alert("Failed to create game. Please try again.");
    } finally {
      setIsCreatingGame(false);
    }
  };

  const loadGameState = () => {
    if (gameID === null) {
      setGameStateBJ({
        player_hand: [],
        dealer_hand: [],
        player_value: 0,
        dealer_value: 0,
        hits: 0,
        doubledown: false,
        finished: false,
        won: false
      })
    }
    
    axios.get(`${api_base}/blackjack/${gameID}/`, {
      headers: {
        'Authorization': `Token ${localStorage.getItem('auth_token')}`
      }
    })
      .then(response => {
        const data = response.data.state;
        console.log("Game state loaded:", data);
        const player_hand_parsed = data.player_hand.map((card: string) => str_to_card(card));
        const dealer_hand_parsed = data.dealer_hand.map((card: string) => str_to_card(card));
        // If we have not finished, add a face-down ace of spades (the card itself does not matter)
        if (!data.finished) {
          dealer_hand_parsed.push({
            suit: 'spades',
            rank: 'A',
            value: 11,
            faceUp: false
          })
        }
        setGameStateBJ({
          player_hand: player_hand_parsed,
          dealer_hand: dealer_hand_parsed,
          player_value: data.player_value,
          dealer_value: data.dealer_value,
          hits: data.hits,
          doubledown: data.doubledown,
          finished: data.finished,
          won: data.won          
        })
        console.log("Game state loaded successfully");
      })
      .catch(error => {
        console.error("Error loading game state:", error);
        console.error("Reason: ", error.response?.data || error.message);
      })
      .finally(() => {

      });
  }

  const canDoubleDown = () => {
    // Can double down if:
    // 1. Haven't hit yet (only on initial 2 cards)
    // 2. Haven't already doubled down
    // 3. Game isn't finished
    // 4. Have sufficient balance (gaming wallet has enough for double bet)
    // 5. Can play (either wallet connected or gaming wallet funded)
    const checks = {
      noHits: gameStateBJ.hits === 0,
      notDoubled: !gameStateBJ.doubledown,
      notFinished: !gameStateBJ.finished,
      hasBalance: betAmount * 2 <= gamingBalance,
      canPlayGame: canPlay
    };

    const result = checks.noHits && checks.notDoubled && checks.notFinished && checks.hasBalance && checks.canPlayGame;

    // Debug logging
    if (!result) {
      console.log('canDoubleDown failed checks:', checks);
    }

    return result;
  }

  const getSuitIcon = (suit: string, className: string = 'w-4 h-4') => {
    const color = suit === 'hearts' || suit === 'diamonds' ? 'text-red-500' : 'text-gray-800';
    switch (suit) {
      case 'hearts': return <Heart className={`${className} ${color}`} fill="currentColor" />;
      case 'diamonds': return <Diamond className={`${className} ${color}`} fill="currentColor" />;
      case 'clubs': return <Club className={`${className} ${color}`} fill="currentColor" />;
      case 'spades': return <Spade className={`${className} ${color}`} fill="currentColor" />;
      default: return null;
    }
  };

  const send_action = (action: string) => {
    console.log(`send_action called with: ${action}`);

    if (action !== 'hit' && action !== 'stand' && action !== 'double_down') {
      console.error(`Invalid action: ${action}`);
      return;
    }

    if (!gameID) {
      console.error('No game ID available for action');
      return;
    }

    console.log(`Setting processing state for ${action}...`);
    setIsProcessingAction(true);
    setLoadingAction(action);

    console.log(`Making API request for ${action} to game ${gameID}`);
    axios.post(`${api_base}/blackjack/${gameID}/`, {
      action: action,
    }, {
      headers: {
        'Authorization': `Token ${localStorage.getItem('auth_token')}`
      }
    }).then(response => {
      console.log(`${action} action response:`, response.data);

      // Check if backend returned an error in the response
      if (response.data.error || response.data.status >= 400) {
        console.error(`Backend error for ${action}:`, response.data);
        alert(`Failed to ${action}: ${response.data.error || 'Unknown server error'}`);
        return;
      }

      loadGameState();
      // Refresh gaming wallet balance after action (especially when game finishes)
      if (isLoggedIn) {
        getGamingWalletBalance();
      }
    }).catch(error => {
      console.error(`Error ${action}ing:`, error);
      console.error('Error details:', error.response?.data || error.message);
      alert(`Failed to ${action}. Please try again.`);
    }).finally(() => {
      console.log(`${action} action completed, clearing processing state`);
      setIsProcessingAction(false);
      setLoadingAction(null);
    })
  }

  const hit = () => {
    send_action('hit');
  };

  const stand = () => {
    send_action('stand');
  };

  const double = () => {
    console.log('Double down clicked:', {
      canDoubleDown: canDoubleDown(),
      betAmount,
      gamingBalance,
      doubleDownCost: betAmount * 2,
      gameState: gameStateBJ
    });

    // Validate double down is allowed
    if (!canDoubleDown()) {
      console.error('Double down not allowed - canDoubleDown returned false');
      alert('Double down is not available at this time');
      return;
    }

    console.log('Double down validation passed, sending action...');
    send_action('double_down');
  };

  const resetGame = () => {
    setBetAmount(MIN_BET);
    setGameID(null);
    setGameStateBJ({
      player_hand: [],
      dealer_hand: [],
      player_value: 0,
      dealer_value: 0,
      hits: 0,
      doubledown: false,
      finished: false,
      won: false
    });
  };

  const renderCard = (card: PlayingCard, index: number) => {
    if (!card.faceUp) {
      return (
        <div
          key={index}
          className="w-16 h-24 bg-yellow-600 border-2 border-yellow-700 rounded-lg flex items-center justify-center shadow-lg"
        >
          <div className="text-yellow-800 font-bold text-lg">?</div>
        </div>
      );
    }
    
    return (
      <div
        key={index}
        className="w-16 h-24 bg-white border-2 border-gray-300 rounded-lg flex flex-col items-center justify-between p-1 shadow-lg"
      >
        <div className="flex items-center space-x-1">
          <span className="text-xs font-bold text-gray-800">{card.rank}</span>
          {getSuitIcon(card.suit, 'w-3 h-3')}
        </div>
        <div className="flex items-center justify-center flex-1">
          {getSuitIcon(card.suit, 'w-6 h-6')}
        </div>
        <div className="flex items-center space-x-1 rotate-180">
          <span className="text-xs font-bold text-gray-800">{card.rank}</span>
          {getSuitIcon(card.suit, 'w-3 h-3')}
        </div>
      </div>
    );
  };

  //console.log("Player hand: ", gameStateBJ.player_hand);

  return (
    <div className="min-h-screen bg-black text-white p-6">
      <div className="max-w-4xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Game Area */}
          <div className="lg:col-span-2">
            <Card className="p-6">
              <h2 className="text-2xl font-bold text-yellow-400 mb-6">Blackjack</h2>
              
              {/* Dealer Hand */}
              <div className="mb-8">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-gray-300">Dealer</h3>
                  <div className="text-lg font-bold text-yellow-400">
                    {gameStateBJ.dealer_value}
                  </div>
                </div>
                <div className="flex space-x-2 min-h-[6rem]">
                  {gameStateBJ.dealer_hand.map(renderCard)}
                </div>
              </div>

              {/* Player Hand */}
              <div className="mb-8">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-gray-300">Player</h3>
                  <div className="text-lg font-bold text-yellow-400">
                    {gameStateBJ.player_value}
                  </div>
                </div>
                <div className="flex space-x-2 min-h-[6rem]">
                  {gameStateBJ.player_hand.map(renderCard)}
                </div>
              </div>

              {/* Game Controls */}
              <div className="space-y-4">
                {gameID === null && (
                  <Button
                    onClick={createGame}
                    disabled={!canPlay || isCreatingGame}
                    className="w-full"
                    icon={isCreatingGame ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                  >
                    {isCreatingGame ? 'Creating Game...' :
                     canPlay ? 'Deal Cards' :
                     !isLoggedIn ? 'Login to Play' :
                     gamingBalance < MIN_BET ? 'Add Funds to Play' :
                     'Connect Wallet'}
                  </Button>
                )}

                {!gameStateBJ.finished && gameID && (
                  <div className="grid grid-cols-2 gap-4">
                    <Button
                      onClick={hit}
                      disabled={gameStateBJ.finished || isProcessingAction}
                      icon={isProcessingAction && loadingAction === 'hit' ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
                    >
                      {isProcessingAction && loadingAction === 'hit' ? 'Processing...' : 'Hit'}
                    </Button>
                    <Button
                      onClick={stand}
                      disabled={isProcessingAction}
                      icon={isProcessingAction && loadingAction === 'stand' ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
                    >
                      {isProcessingAction && loadingAction === 'stand' ? 'Processing...' : 'Stand'}
                    </Button>
                    {canDoubleDown() && (
                      <Button
                        onClick={double}
                        className="col-span-2"
                        disabled={isProcessingAction}
                        icon={isProcessingAction && loadingAction === 'double_down' ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
                      >
                        {isProcessingAction && loadingAction === 'double_down' ? 'Processing...' : 'Double Down'}
                      </Button>
                    )}
                  </div>
                )}
                
                {gameStateBJ.finished && (
                  <div className="text-center">
                    <div className={`text-xl font-bold mb-4 ${
                      gameStateBJ.won ? 'text-green-400' :
                      !gameStateBJ.won ? 'text-red-400' : 'text-yellow-400'
                    }`}>
                      {gameStateBJ.won && 'YOU WIN!'}
                      {!gameStateBJ.won && 'YOU LOSE!'}
                      {/* {gameResult === 'push' && 'PUSH!'}
                      {gameResult === 'blackjack' && 'BLACKJACK!'} */}
                    </div>
                    <Button
                      onClick={resetGame}
                      icon={<RotateCcw className="w-4 h-4" />}
                    >
                      Play Again
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Betting Panel */}
          <Card className="p-6">
            <h3 className="text-xl font-bold text-yellow-400 mb-4">Game: {gameID}</h3>

            {/* Transaction Status Indicator */}
            {(isCreatingGame || isProcessingAction) && (
              <div className="bg-blue-900/50 border border-blue-500 rounded-lg p-3 mb-4 flex items-center space-x-2">
                <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                <span className="text-blue-400 text-sm">
                  {isCreatingGame ? 'Creating game...' :
                   isProcessingAction ? `Processing ${loadingAction}...` : 'Processing transaction...'}
                </span>
              </div>
            )}
            
            {/* Balance */}
            <div className="bg-gray-800 rounded-lg p-4 mb-6">
              <div className="flex items-center justify-between mb-2">
                <div className="text-sm text-gray-400">Gaming Wallet Balance</div>
                <Button
                  onClick={() => setShowTransferModal(true)}
                  variant="outline"
                  size="sm"
                  icon={<Plus className="w-3 h-3" />}
                  className="text-xs px-2 py-1"
                >
                  Add Funds
                </Button>
              </div>
              <div className="text-2xl font-bold text-yellow-400">{gamingBalance.toFixed(4)} SOL</div>
              <div className="text-sm text-gray-400 mt-2">Personal Wallet {connected ? '(Connected)' : '(Disconnected)'}</div>
              <div className="text-lg font-bold text-green-400">{connected ? balance.toFixed(4) : '0.0000'} SOL</div>
              <div className="text-sm text-gray-400 mt-2">House Balance (Reserve Capacity)</div>
              <div className="text-lg font-bold text-blue-400">{houseBalance.toFixed(4)} SOL</div>
              {/* Debug info */}
              <div className="text-xs text-gray-500 mt-2">
                Debug: connected={connected.toString()}, balance={balance}, house={houseBalance.toFixed(4)}
              </div>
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
                  min={MIN_BET}
                  max={gamingBalance}
                  disabled={gameID !== null || isCreatingGame || isProcessingAction}
                  className="flex-1 px-3 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white disabled:opacity-50"
                />
                <span className="text-gray-400">SOL</span>
              </div>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => setBetAmount(MIN_BET)}
                  disabled={gameID !== null || isCreatingGame || isProcessingAction}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  {MIN_BET}
                </button>
                <button
                  onClick={() => setBetAmount(0.1)}
                  disabled={gameID !== null || isCreatingGame || isProcessingAction}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  0.1
                </button>
                <button
                  onClick={() => setBetAmount(0.5)}
                  disabled={gameID !== null || isCreatingGame || isProcessingAction}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  0.5
                </button>
                <button
                  onClick={() => setBetAmount(1.0)}
                  disabled={gameID !== null || isCreatingGame || isProcessingAction}
                  className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50"
                >
                  1.0
                </button>
              </div>
            </div>

            {/* Game Stats */}
            <div className="space-y-4">
              <div className="flex justify-between">
                <span className="text-gray-400">Bet Amount</span>
                <span className="text-yellow-400">{betAmount.toFixed(4)} SOL</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Potential Win</span>
                <span className="text-green-400">{(betAmount * 2).toFixed(4)} SOL</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Blackjack Payout</span>
                <span className="text-green-400">{(betAmount * 2.5).toFixed(4)} SOL</span>
              </div>
            </div>
          </Card>
        </div>
      </div>
      
      {/* Transfer Modal */}
      {showTransferModal && (
        <TransferToGamingWallet
          isModal={true}
          onClose={() => setShowTransferModal(false)}
          onSuccess={async (amount) => {
            setShowTransferModal(false);
            // The TransferToGamingWallet component already calls getGamingWalletBalanceFromNetwork
            // But let's also refresh the local balance display
            getGamingWalletBalance();
          }}
        />
      )}
    </div>
  );
};

export default SimpleBlackjackGame;
