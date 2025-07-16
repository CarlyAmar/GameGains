import { WebSocket, WebSocketServer } from 'ws';
import { SignatureVerificationService } from '../secure/SignatureVerificationService';
import * as crypto from 'crypto';

interface AuthenticatedWebSocket extends WebSocket {
  clientId: string;
  walletAddress?: string;
  isAuthenticated: boolean;
  lastHeartbeat: number;
  subscriptions: Set<string>;
  rateLimitData: {
    messageCount: number;
    lastReset: number;
  };
}

interface CrashWebSocketMessage {
  type: string;
  data: any;
  timestamp: number;
  messageId: string;
  signature?: string;
}

interface BetData {
  betId: string;
  playerWallet: string;
  betAmount: number;
  autoCashOut: number | null;
  timestamp: number;
}

interface CashOutData {
  betId: string;
  playerWallet: string;
  multiplier: number;
  profit: number;
  timestamp: number;
}

interface RoundEndData {
  totalBets: number;
  totalVolume: number;
  totalPayout: number;
  houseProfit: number;
  verificationData?: any;
}

export class CrashWebSocketServer {
  private wss: WebSocketServer;
  private clients: Map<string, AuthenticatedWebSocket> = new Map();
  private authenticatedClients: Map<string, AuthenticatedWebSocket> = new Map();
  private signatureVerifier: SignatureVerificationService;
  private heartbeatInterval: NodeJS.Timeout;
  private cleanupInterval: NodeJS.Timeout;
  private rateLimitCleanupInterval: NodeJS.Timeout;

  private readonly HEARTBEAT_INTERVAL = 30000; // 30 seconds
  private readonly CONNECTION_TIMEOUT = 60000; // 60 seconds
  private readonly RATE_LIMIT_WINDOW = 60000; // 1 minute
  private readonly MAX_MESSAGES_PER_MINUTE = 60;
  private readonly MAX_CONNECTIONS_PER_IP = 10;

  private connectionCounts: Map<string, number> = new Map();
  private broadcastStats = {
    totalMessages: 0,
    multiplierUpdates: 0,
    betNotifications: 0,
    cashOutNotifications: 0,
    roundNotifications: 0
  };

  constructor(port: number = 8081) {
    this.signatureVerifier = new SignatureVerificationService();

    // Create WebSocket server with enhanced security
    this.wss = new WebSocketServer({
      port,
      verifyClient: this.verifyClient.bind(this),
      perMessageDeflate: true, // Enable compression
      maxPayload: 16 * 1024 // 16KB max message size
    });

    this.setupWebSocketServer();
    this.startHeartbeat();
    this.startCleanupTasks();

    console.log(`🔗 Crash WebSocket Server started on port ${port}`);
    console.log('   Features: Authentication, Rate Limiting, Compression');
  }

  private setupWebSocketServer(): void {
    this.wss.on('connection', (ws: AuthenticatedWebSocket, req) => {
      const clientIp = this.getClientIP(req);
      console.log(`🔌 New WebSocket connection from ${clientIp}`);

      // Check IP connection limit
      const currentConnections = this.connectionCounts.get(clientIp) || 0;
      if (currentConnections >= this.MAX_CONNECTIONS_PER_IP) {
        console.log(`⚠️ Connection limit exceeded for IP: ${clientIp}`);
        ws.close(1008, 'Connection limit exceeded');
        return;
      }

      // Initialize connection
      const clientId = this.generateClientId();
      ws.clientId = clientId;
      ws.isAuthenticated = false;
      ws.lastHeartbeat = Date.now();
      ws.subscriptions = new Set();
      ws.rateLimitData = {
        messageCount: 0,
        lastReset: Date.now()
      };

      // Update connection count
      this.connectionCounts.set(clientIp, currentConnections + 1);

      // Store client
      this.clients.set(clientId, ws);

      // Setup event handlers
      ws.on('message', (data) => {
        this.handleMessage(clientId, ws, data);
      });

      ws.on('close', (code, reason) => {
        this.handleDisconnection(clientId, ws, clientIp);
      });

      ws.on('error', (error) => {
        console.error(`WebSocket error for client ${clientId}:`, error);
        this.handleDisconnection(clientId, ws, clientIp);
      });

      ws.on('pong', () => {
        ws.lastHeartbeat = Date.now();
      });

      // Send welcome message
      this.sendMessage(ws, {
        type: 'welcome',
        data: {
          clientId,
          serverTime: Date.now(),
          requiresAuthentication: true,
          rateLimits: {
            maxMessagesPerMinute: this.MAX_MESSAGES_PER_MINUTE,
            windowMs: this.RATE_LIMIT_WINDOW
          }
        },
        timestamp: Date.now(),
        messageId: this.generateMessageId()
      });
    });

    this.wss.on('error', (error) => {
      console.error('WebSocket server error:', error);
    });
  }

  private async handleMessage(clientId: string, ws: AuthenticatedWebSocket, data: Buffer): Promise<void> {
    try {
      // Rate limiting check
      if (!this.checkRateLimit(ws)) {
        this.sendError(ws, 'Rate limit exceeded');
        return;
      }

      const message: CrashWebSocketMessage = JSON.parse(data.toString());
      
      // Update heartbeat
      ws.lastHeartbeat = Date.now();

      console.log(`📨 Message from ${clientId}: ${message.type}`);

      switch (message.type) {
        case 'authenticate':
          await this.handleAuthentication(clientId, ws, message.data);
          break;

        case 'subscribe_round':
          this.handleRoundSubscription(clientId, ws, message.data);
          break;

        case 'unsubscribe_round':
          this.handleRoundUnsubscription(clientId, ws, message.data);
          break;

        case 'heartbeat':
          this.handleHeartbeat(clientId, ws);
          break;

        case 'get_round_state':
          this.handleGetRoundState(clientId, ws, message.data);
          break;

        case 'verify_fairness':
          this.handleVerifyFairness(clientId, ws, message.data);
          break;

        default:
          this.sendError(ws, `Unknown message type: ${message.type}`);
      }

    } catch (error) {
      console.error(`Message handling error for client ${clientId}:`, error);
      this.sendError(ws, 'Invalid message format');
    }
  }

  private async handleAuthentication(clientId: string, ws: AuthenticatedWebSocket, data: any): Promise<void> {
    try {
      const { walletAddress, signature, message } = data;

      if (!walletAddress || !signature || !message) {
        this.sendError(ws, 'Missing authentication data');
        return;
      }

      // Verify signature
      const verificationResult = await this.signatureVerifier.verifyFormattedMessage(
        walletAddress,
        message,
        signature
      );

      if (!verificationResult.isValid) {
        this.sendError(ws, `Authentication failed: ${verificationResult.errorMessage}`);
        return;
      }

      // Authenticate client
      ws.isAuthenticated = true;
      ws.walletAddress = walletAddress;
      this.authenticatedClients.set(walletAddress, ws);

      console.log(`✅ Client ${clientId} authenticated as ${walletAddress}`);

      this.sendMessage(ws, {
        type: 'authenticated',
        data: {
          walletAddress,
          clientId,
          authenticated: true,
          serverFeatures: ['real_time_multiplier', 'provably_fair', 'auto_cashout']
        },
        timestamp: Date.now(),
        messageId: this.generateMessageId()
      });

    } catch (error) {
      console.error('Authentication error:', error);
      this.sendError(ws, 'Authentication failed');
    }
  }

  private handleRoundSubscription(clientId: string, ws: AuthenticatedWebSocket, data: any): void {
    try {
      const { roundId } = data;

      if (!roundId) {
        this.sendError(ws, 'Round ID required');
        return;
      }

      ws.subscriptions.add(roundId);

      console.log(`📡 Client ${clientId} subscribed to round ${roundId}`);

      this.sendMessage(ws, {
        type: 'subscribed',
        data: {
          roundId,
          subscribed: true
        },
        timestamp: Date.now(),
        messageId: this.generateMessageId()
      });

    } catch (error) {
      console.error('Round subscription error:', error);
      this.sendError(ws, 'Subscription failed');
    }
  }

  private handleRoundUnsubscription(clientId: string, ws: AuthenticatedWebSocket, data: any): void {
    try {
      const { roundId } = data;

      if (!roundId) {
        this.sendError(ws, 'Round ID required');
        return;
      }

      ws.subscriptions.delete(roundId);

      console.log(`📡 Client ${clientId} unsubscribed from round ${roundId}`);

      this.sendMessage(ws, {
        type: 'unsubscribed',
        data: {
          roundId,
          unsubscribed: true
        },
        timestamp: Date.now(),
        messageId: this.generateMessageId()
      });

    } catch (error) {
      console.error('Round unsubscription error:', error);
      this.sendError(ws, 'Unsubscription failed');
    }
  }

  private handleHeartbeat(clientId: string, ws: AuthenticatedWebSocket): void {
    ws.lastHeartbeat = Date.now();
    
    this.sendMessage(ws, {
      type: 'heartbeat_ack',
      data: {
        serverTime: Date.now(),
        clientId
      },
      timestamp: Date.now(),
      messageId: this.generateMessageId()
    });
  }

  private handleGetRoundState(clientId: string, ws: AuthenticatedWebSocket, data: any): void {
    try {
      const { roundId } = data;

      if (!roundId) {
        this.sendError(ws, 'Round ID required');
        return;
      }

      // In a real implementation, this would fetch from the crash controller
      this.sendMessage(ws, {
        type: 'round_state_response',
        data: {
          roundId,
          status: 'flying',
          currentMultiplier: 1.50,
          betsCount: 25,
          totalVolume: 150.5,
          timeElapsed: 5000
        },
        timestamp: Date.now(),
        messageId: this.generateMessageId()
      });

    } catch (error) {
      console.error('Get round state error:', error);
      this.sendError(ws, 'Failed to get round state');
    }
  }

  private handleVerifyFairness(clientId: string, ws: AuthenticatedWebSocket, data: any): void {
    try {
      const { roundId } = data;

      if (!roundId) {
        this.sendError(ws, 'Round ID required');
        return;
      }

      // In a real implementation, this would verify with the crash controller
      this.sendMessage(ws, {
        type: 'fairness_verification',
        data: {
          roundId,
          isValid: true,
          serverSeed: 'server_seed_hash',
          vrfResult: 'vrf_result_hash',
          calculatedCrashPoint: 2.50,
          verificationUrl: `https://verify.gamegains.io/crash/${roundId}`
        },
        timestamp: Date.now(),
        messageId: this.generateMessageId()
      });

    } catch (error) {
      console.error('Fairness verification error:', error);
      this.sendError(ws, 'Verification failed');
    }
  }

  // BROADCAST METHODS (Server-Authoritative)

  /**
   * Broadcast round creation to all clients
   */
  broadcastRoundCreated(roundId: string, commitHash: string, bettingEndsAt: number): void {
    const message: CrashWebSocketMessage = {
      type: 'round_created',
      data: {
        roundId,
        commitHash,
        bettingEndsAt,
        status: 'betting'
      },
      timestamp: Date.now(),
      messageId: this.generateMessageId()
    };

    this.broadcastToAll(message);
    this.broadcastStats.roundNotifications++;
    console.log(`📢 Broadcasted round creation: ${roundId}`);
  }

  /**
   * Broadcast round start to all clients
   */
  broadcastRoundStarted(roundId: string, startTime: number): void {
    const message: CrashWebSocketMessage = {
      type: 'round_started',
      data: {
        roundId,
        startTime,
        status: 'flying',
        initialMultiplier: 1.00
      },
      timestamp: Date.now(),
      messageId: this.generateMessageId()
    };

    this.broadcastToAll(message);
    this.broadcastStats.roundNotifications++;
    console.log(`📢 Broadcasted round start: ${roundId}`);
  }

  /**
   * Broadcast server-authoritative multiplier update
   */
  broadcastMultiplierUpdate(roundId: string, multiplier: number, serverTime: number): void {
    const message: CrashWebSocketMessage = {
      type: 'multiplier_update',
      data: {
        roundId,
        multiplier: parseFloat(multiplier.toFixed(2)),
        serverTime,
        authority: 'server' // Mark as server-authoritative
      },
      timestamp: serverTime,
      messageId: this.generateMessageId()
    };

    this.broadcastToSubscribers(roundId, message);
    this.broadcastStats.multiplierUpdates++;
  }

  /**
   * Broadcast bet placement
   */
  broadcastBetPlaced(roundId: string, betData: BetData): void {
    const message: CrashWebSocketMessage = {
      type: 'bet_placed',
      data: {
        roundId,
        ...betData,
        playerWallet: this.anonymizeWallet(betData.playerWallet) // Anonymize for privacy
      },
      timestamp: Date.now(),
      messageId: this.generateMessageId()
    };

    this.broadcastToAll(message);
    this.broadcastStats.betNotifications++;
    console.log(`📢 Broadcasted bet placement: ${betData.betAmount} SOL`);
  }

  /**
   * Broadcast manual cash out
   */
  broadcastManualCashOut(roundId: string, cashOutData: CashOutData): void {
    const message: CrashWebSocketMessage = {
      type: 'manual_cashout',
      data: {
        roundId,
        ...cashOutData,
        playerWallet: this.anonymizeWallet(cashOutData.playerWallet)
      },
      timestamp: Date.now(),
      messageId: this.generateMessageId()
    };

    this.broadcastToAll(message);
    this.broadcastStats.cashOutNotifications++;
    console.log(`📢 Broadcasted manual cash out: ${cashOutData.multiplier.toFixed(2)}x`);
  }

  /**
   * Broadcast auto cash outs
   */
  broadcastAutoCashOuts(roundId: string, autoCashOuts: any[]): void {
    const message: CrashWebSocketMessage = {
      type: 'auto_cashouts',
      data: {
        roundId,
        cashOuts: autoCashOuts.map(cashOut => ({
          ...cashOut,
          playerWallet: this.anonymizeWallet(cashOut.playerWallet)
        })),
        count: autoCashOuts.length
      },
      timestamp: Date.now(),
      messageId: this.generateMessageId()
    };

    this.broadcastToAll(message);
    this.broadcastStats.cashOutNotifications++;
    console.log(`📢 Broadcasted ${autoCashOuts.length} auto cash outs`);
  }

  /**
   * Broadcast round crash (game over)
   */
  broadcastRoundCrashed(roundId: string, crashPoint: number, roundEndData: RoundEndData): void {
    const message: CrashWebSocketMessage = {
      type: 'round_crashed',
      data: {
        roundId,
        crashPoint: parseFloat(crashPoint.toFixed(2)),
        ...roundEndData,
        status: 'crashed'
      },
      timestamp: Date.now(),
      messageId: this.generateMessageId()
    };

    this.broadcastToAll(message);
    this.broadcastStats.roundNotifications++;
    console.log(`📢 Broadcasted round crash: ${crashPoint.toFixed(2)}x`);
  }

  /**
   * Broadcast round cancellation
   */
  broadcastRoundCancelled(roundId: string, reason: string): void {
    const message: CrashWebSocketMessage = {
      type: 'round_cancelled',
      data: {
        roundId,
        reason,
        status: 'cancelled'
      },
      timestamp: Date.now(),
      messageId: this.generateMessageId()
    };

    this.broadcastToAll(message);
    this.broadcastStats.roundNotifications++;
    console.log(`📢 Broadcasted round cancellation: ${roundId}`);
  }

  // PRIVATE HELPER METHODS

  private verifyClient(info: any): boolean {
    const clientIp = this.getClientIP(info.req);
    const currentConnections = this.connectionCounts.get(clientIp) || 0;
    
    if (currentConnections >= this.MAX_CONNECTIONS_PER_IP) {
      console.log(`⚠️ Rejected connection from ${clientIp}: too many connections`);
      return false;
    }

    return true;
  }

  private getClientIP(req: any): string {
    return req.headers['x-forwarded-for']?.split(',')[0] || 
           req.headers['x-real-ip'] || 
           req.connection.remoteAddress || 
           'unknown';
  }

  private handleDisconnection(clientId: string, ws: AuthenticatedWebSocket, clientIp: string): void {
    console.log(`🔌 Client ${clientId} disconnected`);

    // Remove from clients
    this.clients.delete(clientId);
    
    if (ws.walletAddress) {
      this.authenticatedClients.delete(ws.walletAddress);
    }

    // Update connection count
    const currentConnections = this.connectionCounts.get(clientIp) || 1;
    if (currentConnections <= 1) {
      this.connectionCounts.delete(clientIp);
    } else {
      this.connectionCounts.set(clientIp, currentConnections - 1);
    }
  }

  private checkRateLimit(ws: AuthenticatedWebSocket): boolean {
    const now = Date.now();
    
    // Reset counter if window expired
    if (now - ws.rateLimitData.lastReset > this.RATE_LIMIT_WINDOW) {
      ws.rateLimitData.messageCount = 0;
      ws.rateLimitData.lastReset = now;
    }

    ws.rateLimitData.messageCount++;

    if (ws.rateLimitData.messageCount > this.MAX_MESSAGES_PER_MINUTE) {
      console.log(`⚠️ Rate limit exceeded for client ${ws.clientId}`);
      return false;
    }

    return true;
  }

  private broadcastToAll(message: CrashWebSocketMessage): void {
    let sentCount = 0;
    
    for (const client of this.clients.values()) {
      if (client.readyState === WebSocket.OPEN) {
        this.sendMessage(client, message);
        sentCount++;
      }
    }

    this.broadcastStats.totalMessages++;
    console.log(`📡 Broadcast sent to ${sentCount} clients`);
  }

  private broadcastToSubscribers(roundId: string, message: CrashWebSocketMessage): void {
    let sentCount = 0;
    
    for (const client of this.clients.values()) {
      if (client.readyState === WebSocket.OPEN && client.subscriptions.has(roundId)) {
        this.sendMessage(client, message);
        sentCount++;
      }
    }

    if (sentCount > 0) {
      console.log(`📡 Multiplier update sent to ${sentCount} subscribers`);
    }
  }

  private sendMessage(ws: WebSocket, message: CrashWebSocketMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(message));
      } catch (error) {
        console.error('Failed to send message:', error);
      }
    }
  }

  private sendError(ws: WebSocket, error: string): void {
    this.sendMessage(ws, {
      type: 'error',
      data: { error },
      timestamp: Date.now(),
      messageId: this.generateMessageId()
    });
  }

  private anonymizeWallet(walletAddress: string): string {
    if (!walletAddress || walletAddress.length < 8) return 'anonymous';
    return `${walletAddress.slice(0, 4)}...${walletAddress.slice(-4)}`;
  }

  private generateClientId(): string {
    return `client_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  }

  private generateMessageId(): string {
    return `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  }

  // MAINTENANCE METHODS

  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();
      const deadClients: string[] = [];

      for (const [clientId, client] of this.clients.entries()) {
        if (now - client.lastHeartbeat > this.CONNECTION_TIMEOUT) {
          console.log(`⏰ Client ${clientId} timed out`);
          client.terminate();
          deadClients.push(clientId);
        } else if (client.readyState === WebSocket.OPEN) {
          // Send ping
          client.ping();
        }
      }

      // Clean up dead clients
      deadClients.forEach(clientId => {
        const client = this.clients.get(clientId);
        if (client) {
          const clientIp = 'unknown'; // We'd need to track this
          this.handleDisconnection(clientId, client, clientIp);
        }
      });

    }, this.HEARTBEAT_INTERVAL);
  }

  private startCleanupTasks(): void {
    // General cleanup
    this.cleanupInterval = setInterval(() => {
      this.performCleanup();
    }, 300000); // Every 5 minutes

    // Rate limit cleanup
    this.rateLimitCleanupInterval = setInterval(() => {
      this.cleanupRateLimits();
    }, this.RATE_LIMIT_WINDOW); // Every rate limit window
  }

  private performCleanup(): void {
    let cleanedConnections = 0;

    // Clean up stale connections
    for (const [clientId, client] of this.clients.entries()) {
      if (client.readyState === WebSocket.CLOSED || client.readyState === WebSocket.CLOSING) {
        this.clients.delete(clientId);
        if (client.walletAddress) {
          this.authenticatedClients.delete(client.walletAddress);
        }
        cleanedConnections++;
      }
    }

    if (cleanedConnections > 0) {
      console.log(`🧹 WebSocket cleanup: removed ${cleanedConnections} stale connections`);
    }
  }

  private cleanupRateLimits(): void {
    const now = Date.now();
    
    for (const client of this.clients.values()) {
      if (now - client.rateLimitData.lastReset > this.RATE_LIMIT_WINDOW) {
        client.rateLimitData.messageCount = 0;
        client.rateLimitData.lastReset = now;
      }
    }
  }

  // PUBLIC QUERY METHODS

  getServerStatistics(): {
    totalConnections: number;
    authenticatedConnections: number;
    messageStats: typeof this.broadcastStats;
    connectionsByIP: number;
  } {
    return {
      totalConnections: this.clients.size,
      authenticatedConnections: this.authenticatedClients.size,
      messageStats: { ...this.broadcastStats },
      connectionsByIP: this.connectionCounts.size
    };
  }

  /**
   * Shutdown WebSocket server
   */
  shutdown(): void {
    console.log('🛑 Shutting down Crash WebSocket Server...');

    // Clear intervals
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    if (this.cleanupInterval) clearInterval(this.cleanupInterval);
    if (this.rateLimitCleanupInterval) clearInterval(this.rateLimitCleanupInterval);

    // Close all connections
    for (const [clientId, client] of this.clients.entries()) {
      client.close(1000, 'Server shutdown');
    }

    // Close server
    this.wss.close();

    // Clear data
    this.clients.clear();
    this.authenticatedClients.clear();
    this.connectionCounts.clear();

    console.log('✅ Crash WebSocket Server shutdown complete');
  }
}

export default CrashWebSocketServer;