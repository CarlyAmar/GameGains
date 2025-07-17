export interface CrashWebSocketMessage {
  type: 'round_starting' | 'round_betting' | 'round_flying' | 'multiplier_update' | 'round_crashed' | 'bet_placed' | 'cash_out' | 'error';
  timestamp: number;
  data: any;
}

export interface RoundStartingData {
  roundId: string;
  commitHash: string;
  vrfRequestId: string;
  bettingTimeLeft: number;
  expectedStartTime: number;
}

export interface RoundBettingData {
  roundId: string;
  bettingTimeLeft: number;
  totalBets: number;
  totalVolume: number;
}

export interface RoundFlyingData {
  roundId: string;
  startMultiplier: number;
  startTime: number;
}

export interface MultiplierUpdateData {
  roundId: string;
  multiplier: number;
  timestamp: number;
  elapsedTime: number;
}

export interface RoundCrashedData {
  roundId: string;
  crashPoint: number;
  chainlinkVRF: string;
  roundSalt: string;
  blockHash: string;
  totalPayouts: number;
  winnerCount: number;
}

export interface BetPlacedData {
  betId: string;
  playerAddress: string; // Anonymized (first 6, last 4 chars)
  betAmount: number;
  autoCashOut: number | null;
  timestamp: number;
}

export interface CashOutData {
  betId: string;
  playerAddress: string; // Anonymized
  multiplier: number;
  payout: number;
  timestamp: number;
}

export interface CrashWebSocketCallbacks {
  onRoundStarting?: (data: RoundStartingData) => void;
  onRoundBetting?: (data: RoundBettingData) => void;
  onRoundFlying?: (data: RoundFlyingData) => void;
  onMultiplierUpdate?: (data: MultiplierUpdateData) => void;
  onRoundCrashed?: (data: RoundCrashedData) => void;
  onBetPlaced?: (data: BetPlacedData) => void;
  onCashOut?: (data: CashOutData) => void;
  onError?: (error: string) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

export class CrashWebSocketService {
  private ws: WebSocket | null = null;
  private callbacks: CrashWebSocketCallbacks = {};
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectTimeout: NodeJS.Timeout | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private isManualDisconnect = false;
  private wsUrl: string;

  constructor(wsUrl: string = 'wss://api.gamegains.com/crash') {
    this.wsUrl = wsUrl;
  }

  connect(callbacks: CrashWebSocketCallbacks): void {
    this.callbacks = callbacks;
    this.isManualDisconnect = false;
    this.createConnection();
  }

  private createConnection(): void {
    try {
      // In production, this would connect to the actual WebSocket server
      // For demo purposes, we'll simulate the WebSocket behavior
      this.simulateWebSocketConnection();
    } catch (error) {
      console.error('WebSocket connection failed:', error);
      this.handleReconnect();
    }
  }

  private simulateWebSocketConnection(): void {
    console.log('🔌 Connecting to crash WebSocket server...');
    
    // Simulate connection after a delay
    setTimeout(() => {
      console.log('✅ Connected to crash WebSocket server');
      this.reconnectAttempts = 0;
      this.callbacks.onConnect?.();
      this.startHeartbeat();
      this.simulateGameFlow();
    }, 1000);
  }

  private simulateGameFlow(): void {
    // Simulate a complete crash game cycle
    this.simulateRoundCycle();
  }

  private simulateRoundCycle(): void {
    const roundId = `round_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const commitHash = `commit_${Math.random().toString(36).substr(2, 16)}`;
    const vrfRequestId = `vrf_${Math.random().toString(36).substr(2, 12)}`;

    // Phase 1: Round Starting (VRF generation)
    setTimeout(() => {
      this.sendMessage({
        type: 'round_starting',
        timestamp: Date.now(),
        data: {
          roundId,
          commitHash,
          vrfRequestId,
          bettingTimeLeft: 10000,
          expectedStartTime: Date.now() + 10000,
        } as RoundStartingData
      });
    }, 1000);

    // Phase 2: Betting Phase
    setTimeout(() => {
      this.sendMessage({
        type: 'round_betting',
        timestamp: Date.now(),
        data: {
          roundId,
          bettingTimeLeft: 8000,
          totalBets: 0,
          totalVolume: 0,
        } as RoundBettingData
      });

      // Simulate bets being placed during betting phase
      this.simulateBettingActivity(roundId);
    }, 3000);

    // Phase 3: Flying Phase
    setTimeout(() => {
      this.sendMessage({
        type: 'round_flying',
        timestamp: Date.now(),
        data: {
          roundId,
          startMultiplier: 1.0,
          startTime: Date.now(),
        } as RoundFlyingData
      });

      // Start multiplier updates
      this.simulateMultiplierUpdates(roundId);
    }, 11000);
  }

  private simulateBettingActivity(roundId: string): void {
    const bettingDuration = 8000; // 8 seconds
    const betCount = Math.floor(Math.random() * 20) + 5; // 5-24 bets
    
    for (let i = 0; i < betCount; i++) {
      setTimeout(() => {
        const betAmount = Math.random() * 5 + 0.1; // 0.1 to 5.1 SOL
        const autoCashOut = Math.random() > 0.3 ? Math.random() * 10 + 1.1 : null; // 30% no auto cash out
        
        this.sendMessage({
          type: 'bet_placed',
          timestamp: Date.now(),
          data: {
            betId: `bet_${Date.now()}_${i}`,
            playerAddress: this.anonymizeAddress(`${Math.random().toString(36).substr(2, 44)}`),
            betAmount: parseFloat(betAmount.toFixed(4)),
            autoCashOut: autoCashOut ? parseFloat(autoCashOut.toFixed(2)) : null,
            timestamp: Date.now(),
          } as BetPlacedData
        });
      }, Math.random() * bettingDuration);
    }
  }

  private simulateMultiplierUpdates(roundId: string): void {
    const startTime = Date.now();
    let currentMultiplier = 1.0;
    
    // Generate crash point using realistic distribution
    const crashPoint = this.generateRealisticCrashPoint();
    console.log(`🎯 Simulated crash point: ${crashPoint.toFixed(2)}x`);
    
    const updateInterval = setInterval(() => {
      const elapsedTime = Date.now() - startTime;
      
      // Calculate current multiplier based on elapsed time and crash point
      const timeToReachCrash = this.calculateTimeToReachCrash(crashPoint);
      const progress = Math.min(elapsedTime / timeToReachCrash, 1);
      
      if (progress >= 1) {
        // Crash!
        clearInterval(updateInterval);
        this.sendMessage({
          type: 'round_crashed',
          timestamp: Date.now(),
          data: {
            roundId,
            crashPoint,
            chainlinkVRF: `vrf_${Math.random().toString(36).substr(2, 64)}`,
            roundSalt: `salt_${Math.random().toString(36).substr(2, 32)}`,
            blockHash: `block_${Math.random().toString(36).substr(2, 64)}`,
            totalPayouts: Math.random() * 1000 + 100,
            winnerCount: Math.floor(Math.random() * 15) + 1,
          } as RoundCrashedData
        });

        // Start next round after 5 seconds
        setTimeout(() => {
          this.simulateRoundCycle();
        }, 5000);
      } else {
        // Update multiplier with smooth progression
        currentMultiplier = 1 + (crashPoint - 1) * this.easeOutQuart(progress);
        
        this.sendMessage({
          type: 'multiplier_update',
          timestamp: Date.now(),
          data: {
            roundId,
            multiplier: parseFloat(currentMultiplier.toFixed(2)),
            timestamp: Date.now(),
            elapsedTime,
          } as MultiplierUpdateData
        });

        // Simulate some cash outs during the flight
        if (Math.random() < 0.1 && currentMultiplier > 1.1) { // 10% chance per update
          this.simulateCashOut(currentMultiplier);
        }
      }
    }, 100); // Update every 100ms for smooth animation
  }

  private generateRealisticCrashPoint(): number {
    // Exponential distribution similar to real crash games
    const random = Math.random();
    const houseEdge = 0.01;
    const crashPoint = Math.max(1, (-Math.log(1 - random) / Math.log(1 - houseEdge)));
    return Math.min(crashPoint, 1000); // Cap at 1000x
  }

  private calculateTimeToReachCrash(crashPoint: number): number {
    // Time calculation: slower at start, faster at higher multipliers
    if (crashPoint <= 2) return crashPoint * 2000; // 2 seconds per 1x for low multipliers
    if (crashPoint <= 10) return 4000 + (crashPoint - 2) * 1000; // 1 second per 1x for medium
    return 12000 + (crashPoint - 10) * 500; // 0.5 seconds per 1x for high multipliers
  }

  private easeOutQuart(t: number): number {
    // Smooth easing function for realistic multiplier progression
    return 1 - Math.pow(1 - t, 4);
  }

  private simulateCashOut(multiplier: number): void {
    this.sendMessage({
      type: 'cash_out',
      timestamp: Date.now(),
      data: {
        betId: `bet_${Date.now()}_cashout`,
        playerAddress: this.anonymizeAddress(`${Math.random().toString(36).substr(2, 44)}`),
        multiplier: parseFloat(multiplier.toFixed(2)),
        payout: parseFloat((Math.random() * 10 * multiplier).toFixed(4)),
        timestamp: Date.now(),
      } as CashOutData
    });
  }

  private anonymizeAddress(address: string): string {
    if (address.length < 10) return address;
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  }

  private sendMessage(message: CrashWebSocketMessage): void {
    // Simulate WebSocket message reception
    setTimeout(() => {
      this.handleMessage(message);
    }, Math.random() * 50); // Small random delay for realism
  }

  private handleMessage(message: CrashWebSocketMessage): void {
    try {
      switch (message.type) {
        case 'round_starting':
          this.callbacks.onRoundStarting?.(message.data);
          break;
        case 'round_betting':
          this.callbacks.onRoundBetting?.(message.data);
          break;
        case 'round_flying':
          this.callbacks.onRoundFlying?.(message.data);
          break;
        case 'multiplier_update':
          this.callbacks.onMultiplierUpdate?.(message.data);
          break;
        case 'round_crashed':
          this.callbacks.onRoundCrashed?.(message.data);
          break;
        case 'bet_placed':
          this.callbacks.onBetPlaced?.(message.data);
          break;
        case 'cash_out':
          this.callbacks.onCashOut?.(message.data);
          break;
        case 'error':
          this.callbacks.onError?.(message.data.error);
          break;
      }
    } catch (error) {
      console.error('Error handling WebSocket message:', error);
      this.callbacks.onError?.(`Message handling error: ${error}`);
    }
  }

  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      // In production, this would send a ping to keep connection alive
      console.log('💓 WebSocket heartbeat');
    }, 30000); // Every 30 seconds
  }

  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  private handleReconnect(): void {
    if (this.isManualDisconnect) return;

    this.reconnectAttempts++;
    if (this.reconnectAttempts <= this.maxReconnectAttempts) {
      const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000); // Exponential backoff, max 30s
      console.log(`🔄 Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
      
      this.reconnectTimeout = setTimeout(() => {
        this.createConnection();
      }, delay);
    } else {
      console.error('❌ Max reconnection attempts reached');
      this.callbacks.onError?.('Connection failed: Max reconnection attempts reached');
    }
  }

  disconnect(): void {
    this.isManualDisconnect = true;
    this.stopHeartbeat();
    
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    this.callbacks.onDisconnect?.();
    console.log('🔌 Disconnected from crash WebSocket server');
  }

  // Send player bet to server
  sendBet(betData: { roundId: string; betAmount: number; autoCashOut?: number }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.error('WebSocket not connected');
      return;
    }

    // In production, this would send the bet to the server
    console.log('📤 Sending bet to server:', betData);
  }

  // Send cash out request to server
  sendCashOut(cashOutData: { roundId: string; betId: string }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.error('WebSocket not connected');
      return;
    }

    // In production, this would send the cash out request to the server
    console.log('📤 Sending cash out to server:', cashOutData);
  }

  // Get connection status
  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  // Get reconnection status
  getReconnectAttempts(): number {
    return this.reconnectAttempts;
  }
}

export default CrashWebSocketService;