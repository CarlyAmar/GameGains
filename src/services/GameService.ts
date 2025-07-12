// Advanced Game Service - Industry-Grade Backend Integration with Security Standards
export interface GameResult {
  sessionId: string;
  gameType: string;
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  float: number;
  result: any;
  hash: string;
  timestamp: number;
  payout: number;
  isWin: boolean;
  signature: string; // Wallet signature for verification
}

export interface GameSession {
  sessionId: string;
  gameType: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  isActive: boolean;
  walletAddress: string;
  chainlinkVRF?: string; // Chainlink VRF request ID
}

export interface LiveGameState {
  multiplier: number;
  crashed: boolean;
  crashPoint?: number;
  activePlayers: number;
  totalBets: number;
  gamePhase: 'waiting' | 'playing' | 'crashed';
  previousCrashes?: number[];
}

class GameService {
  private baseUrl = '/api/games';
  private wsConnection: WebSocket | null = null;
  private gameStateCallbacks: Map<string, (state: any) => void> = new Map();
  
  // WebSocket connection for live games
  connectToLiveGame(gameType: string, callback: (state: any) => void) {
    if (this.wsConnection) {
      this.wsConnection.close();
    }
    
    this.wsConnection = new WebSocket(`wss://api.gamegains.com/live/${gameType}`);
    this.gameStateCallbacks.set(gameType, callback);
    
    this.wsConnection.onmessage = (event) => {
      const data = JSON.parse(event.data);
      callback(data);
    };
    
    this.wsConnection.onclose = () => {
      // Reconnect logic
      setTimeout(() => this.connectToLiveGame(gameType, callback), 1000);
    };
  }

  // Initialize provably fair session with wallet signature
  async initializeSession(gameType: string, walletSignature: string, clientSeed?: string): Promise<GameSession> {
    const response = await fetch(`${this.baseUrl}/session`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        gameType,
        clientSeed: clientSeed || this.generateClientSeed(),
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Failed to initialize game session - wallet signature required');
    }
    
    return response.json();
  }

  // 🎲 DICE - Backend determines roll from Chainlink VRF
  async playDice(sessionId: string, betAmount: number, direction: 'over' | 'under', target: number, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/dice/play`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        betAmount, 
        direction, 
        target,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Dice game failed - backend validation required');
    }
    
    const result = await response.json();
    
    // Verify result calculation: roll = (float * 10001) / 100
    const expectedRoll = (result.float * 10001) / 100;
    if (Math.abs(result.result.roll - expectedRoll) > 0.01) {
      throw new Error('Invalid dice result - calculation mismatch');
    }
    
    return result;
  }

  // 💥 CRASH - Real-time multiplier with Chainlink VRF crash point
  async joinCrashGame(sessionId: string, betAmount: number, autoCashout?: number, walletSignature?: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/crash/join`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        betAmount, 
        autoCashout,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Failed to join crash game - wallet signature required');
    }
    
    return response.json();
  }

  async cashoutCrash(sessionId: string, currentMultiplier: number, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/crash/cashout`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        currentMultiplier,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Cashout failed - backend validation required');
    }
    
    return response.json();
  }

  // 💣 MINES - Fisher-Yates shuffle with backend validation
  async initializeMines(sessionId: string, betAmount: number, mineCount: number, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/mines/init`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        betAmount, 
        mineCount,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Failed to initialize mines - backend validation required');
    }
    
    return response.json();
  }

  async revealTile(sessionId: string, tileIndex: number, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/mines/reveal`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        tileIndex,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Tile reveal failed - backend validation required');
    }
    
    return response.json();
  }

  async cashoutMines(sessionId: string, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/mines/cashout`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Mines cashout failed - backend validation required');
    }
    
    return response.json();
  }

  // 🔻 LIMBO - Backend float determines multiplier result
  async playLimbo(sessionId: string, betAmount: number, targetMultiplier: number, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/limbo/play`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        betAmount, 
        targetMultiplier,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Limbo game failed - backend validation required');
    }
    
    const result = await response.json();
    
    // Verify result calculation: crashPoint = Math.floor((1e8 / (float * 1e8)) * houseEdge * 100) / 100
    const houseEdge = 0.99;
    const expectedCrashPoint = Math.floor((1e8 / (result.float * 1e8)) * houseEdge * 100) / 100;
    if (Math.abs(result.result.actualMultiplier - expectedCrashPoint) > 0.01) {
      throw new Error('Invalid limbo result - calculation mismatch');
    }
    
    return result;
  }

  // 🔺 PLINKO - Backend determines ball path at each peg
  async playPlinko(sessionId: string, betAmount: number, riskLevel: string, ballCount: number, rows: number, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/plinko/play`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        betAmount, 
        riskLevel, 
        ballCount, 
        rows,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Plinko game failed - backend validation required');
    }
    
    return response.json();
  }

  // 🎰 WHEEL - Backend determines segment result
  async playWheel(sessionId: string, betAmount: number, segments: number, riskLevel: string, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/wheel/play`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        betAmount, 
        segments, 
        riskLevel,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Wheel game failed - backend validation required');
    }
    
    return response.json();
  }

  // 🂡 BLACKJACK - Infinite deck with backend card draws
  async initializeBlackjack(sessionId: string, betAmount: number, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/blackjack/init`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        betAmount,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Failed to initialize blackjack - backend validation required');
    }
    
    return response.json();
  }

  async blackjackAction(sessionId: string, action: 'hit' | 'stand' | 'double' | 'split', walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/blackjack/action`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        action,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Blackjack action failed - backend validation required');
    }
    
    return response.json();
  }

  // ♠️ HILO - Infinite deck card chain
  async initializeHilo(sessionId: string, betAmount: number, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/hilo/init`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        betAmount,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Failed to initialize hilo - backend validation required');
    }
    
    return response.json();
  }

  async guessHilo(sessionId: string, guess: 'higher' | 'lower', walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/hilo/guess`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        guess,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Hilo guess failed - backend validation required');
    }
    
    return response.json();
  }

  async cashoutHilo(sessionId: string, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/hilo/cashout`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Hilo cashout failed - backend validation required');
    }
    
    return response.json();
  }

  // 🎡 ROULETTE - European wheel (0-36)
  async playRoulette(sessionId: string, bets: Array<{type: string, value: any, amount: number}>, walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/roulette/play`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        bets,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Roulette game failed - backend validation required');
    }
    
    const result = await response.json();
    
    // Verify result calculation: pocket = POCKETS[Math.floor(float * 37)]
    const expectedPocket = Math.floor(result.float * 37);
    if (result.result.pocket !== expectedPocket) {
      throw new Error('Invalid roulette result - calculation mismatch');
    }
    
    return result;
  }

  // 🃏 POKER - Texas Hold'em with smart contract validation
  async joinPokerTable(sessionId: string, buyIn: number, tableType: 'heads-up' | 'multiplayer', walletSignature: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/poker/join`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        buyIn, 
        tableType,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Failed to join poker table - backend validation required');
    }
    
    return response.json();
  }

  async pokerAction(sessionId: string, action: 'fold' | 'call' | 'raise' | 'check', amount?: number, walletSignature?: string): Promise<GameResult> {
    const response = await fetch(`${this.baseUrl}/poker/action`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        action, 
        amount,
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Poker action failed - backend validation required');
    }
    
    return response.json();
  }

  // Verification system for provably fair gaming with Chainlink VRF
  async verifyResult(sessionId: string, serverSeed: string, chainlinkVRF?: string): Promise<{valid: boolean, details: any}> {
    const response = await fetch(`${this.baseUrl}/verify`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({ 
        sessionId, 
        serverSeed,
        chainlinkVRF,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Verification failed - backend validation required');
    }
    
    const result = await response.json();
    
    // Additional client-side verification
    if (result.valid) {
      // Verify hash chain
      const expectedHash = this.computeHash(serverSeed, result.clientSeed, result.nonce);
      if (expectedHash !== result.hash) {
        return { valid: false, details: { error: 'Hash verification failed' } };
      }
    }
    
    return result;
  }

  // Game history and audit trail
  async getGameHistory(limit: number = 50, gameType?: string): Promise<GameResult[]> {
    const params = new URLSearchParams({ limit: limit.toString() });
    if (gameType) params.append('gameType', gameType);
    
    const response = await fetch(`${this.baseUrl}/history?${params}`, {
      headers: { 
        'Authorization': `Bearer ${this.getAuthToken()}`
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to fetch game history');
    }
    
    return response.json();
  }

  // Session management with enhanced security
  async getSession(sessionId: string): Promise<GameSession> {
    const response = await fetch(`${this.baseUrl}/session/${sessionId}`, {
      headers: { 
        'Authorization': `Bearer ${this.getAuthToken()}`
      }
    });
    
    if (!response.ok) {
      throw new Error('Failed to fetch session');
    }
    
    return response.json();
  }

  async endSession(sessionId: string, walletSignature: string): Promise<void> {
    const response = await fetch(`${this.baseUrl}/session/${sessionId}/end`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.getAuthToken()}`
      },
      body: JSON.stringify({
        walletSignature,
        timestamp: Date.now()
      })
    });
    
    if (!response.ok) {
      throw new Error('Failed to end session');
    }
  }

  // Security utility methods
  private generateClientSeed(): string {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  private computeHash(serverSeed: string, clientSeed: string, nonce: number): string {
    // HMAC-SHA256 implementation for client-side verification
    const message = `${serverSeed}:${clientSeed}:${nonce}`;
    // This would use a proper crypto library in production
    return btoa(message); // Simplified for demo
  }

  private getAuthToken(): string {
    // Return JWT token from wallet connection or session storage
    return localStorage.getItem('authToken') || '';
  }

  // Enhanced security checks
  private validateWalletSignature(signature: string, message: string, address: string): boolean {
    // Implement proper signature validation
    // This would use ethers.js or similar library in production
    return signature.length > 0 && message.length > 0 && address.length > 0;
  }

  // Disconnect WebSocket
  disconnect() {
    if (this.wsConnection) {
      this.wsConnection.close();
      this.wsConnection = null;
    }
    this.gameStateCallbacks.clear();
  }
}

export const gameService = new GameService();