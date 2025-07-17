import { WebSocket, WebSocketServer } from 'ws';
import { SignatureVerificationService } from '../secure/SignatureVerificationService';
import { EncryptedGameStorage } from '../secure/EncryptedGameStorage';
import * as crypto from 'crypto';

interface WebSocketMessage {
  type: string;
  data: any;
  timestamp: number;
  messageId: string;
}

interface AuthenticatedWebSocket extends WebSocket {
  walletAddress?: string;
  gameId?: string;
  isAuthenticated: boolean;
  lastHeartbeat: number;
  subscriptions: Set<string>;
}

interface ClientSubscription {
  gameId: string;
  walletAddress: string;
  subscriptionId: string;
}

interface GameUpdateEvent {
  type: 'game_created' | 'vrf_fulfilled' | 'tile_revealed' | 'game_ended' | 'cash_out' | 'error';
  gameId: string;
  playerWallet: string;
  data: any;
  timestamp: number;
}

export class SecureMinesWebSocket {
  private wss: WebSocketServer;
  private clients: Map<string, AuthenticatedWebSocket> = new Map();
  private gameSubscriptions: Map<string, Set<string>> = new Map(); // gameId -> clientIds
  private clientSubscriptions: Map<string, Set<string>> = new Map(); // clientId -> gameIds
  private signatureVerifier: SignatureVerificationService;
  private gameStorage: EncryptedGameStorage;
  private heartbeatInterval: NodeJS.Timeout;
  private cleanupInterval: NodeJS.Timeout;

  private readonly HEARTBEAT_INTERVAL = 30000; // 30 seconds
  private readonly CONNECTION_TIMEOUT = 60000; // 60 seconds
  private readonly MAX_SUBSCRIPTIONS_PER_CLIENT = 10;

  constructor(port: number = 8080) {
    this.signatureVerifier = new SignatureVerificationService();
    this.gameStorage = new EncryptedGameStorage();

    // Create WebSocket server
    this.wss = new WebSocketServer({ 
      port,
      verifyClient: this.verifyClient.bind(this)
    });

    this.setupWebSocketServer();
    this.startHeartbeat();
    this.startCleanupTask();

    console.log(`🔗 Secure Mines WebSocket server started on port ${port}`);
  }

  private setupWebSocketServer(): void {
    this.wss.on('connection', (ws: AuthenticatedWebSocket, req) => {
      console.log('🔌 New WebSocket connection');

      // Initialize connection
      ws.isAuthenticated = false;
      ws.lastHeartbeat = Date.now();
      ws.subscriptions = new Set();

      const clientId = this.generateClientId();
      this.clients.set(clientId, ws);

      // Setup message handler
      ws.on('message', (data) => {
        this.handleMessage(clientId, ws, data);
      });

      // Setup close handler
      ws.on('close', () => {
        this.handleDisconnection(clientId, ws);
      });

      // Setup error handler
      ws.on('error', (error) => {
        console.error(`WebSocket error for client ${clientId}:`, error);
        this.handleDisconnection(clientId, ws);
      });

      // Send welcome message
      this.sendMessage(ws, {
        type: 'welcome',
        data: {
          clientId,
          serverTime: Date.now(),
          requiresAuthentication: true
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
      const message = JSON.parse(data.toString());
      console.log(`📨 Received message from ${clientId}:`, message.type);

      // Update heartbeat
      ws.lastHeartbeat = Date.now();

      switch (message.type) {
        case 'authenticate':
          await this.handleAuthentication(clientId, ws, message.data);
          break;

        case 'subscribe_game':
          await this.handleGameSubscription(clientId, ws, message.data);
          break;

        case 'unsubscribe_game':
          await this.handleGameUnsubscription(clientId, ws, message.data);
          break;

        case 'heartbeat':
          this.handleHeartbeat(clientId, ws);
          break;

        case 'get_game_state':
          await this.handleGetGameState(clientId, ws, message.data);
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

      console.log(`✅ Client ${clientId} authenticated as ${walletAddress}`);

      this.sendMessage(ws, {
        type: 'authenticated',
        data: {
          walletAddress,
          clientId,
          authenticated: true
        },
        timestamp: Date.now(),
        messageId: this.generateMessageId()
      });

    } catch (error) {
      console.error('Authentication error:', error);
      this.sendError(ws, 'Authentication failed');
    }
  }

  private async handleGameSubscription(clientId: string, ws: AuthenticatedWebSocket, data: any): Promise<void> {
    try {
      if (!ws.isAuthenticated) {
        this.sendError(ws, 'Authentication required');
        return;
      }

      const { gameId, signature, message } = data;

      if (!gameId) {
        this.sendError(ws, 'Game ID required');
        return;
      }

      // Check subscription limit
      if (ws.subscriptions.size >= this.MAX_SUBSCRIPTIONS_PER_CLIENT) {
        this.sendError(ws, 'Maximum subscriptions reached');
        return;
      }

      // Verify signature for subscription
      if (signature && message) {
        const verificationResult = await this.signatureVerifier.verifyFormattedMessage(
          ws.walletAddress!,
          message,
          signature
        );

        if (!verificationResult.isValid) {
          this.sendError(ws, `Subscription verification failed: ${verificationResult.errorMessage}`);
          return;
        }
      }

      // Verify game access (player must be authorized to view this game)
      const gameState = await this.gameStorage.getGameState(gameId);
      if (!gameState || gameState.playerWallet !== ws.walletAddress) {
        this.sendError(ws, 'Unauthorized game access');
        return;
      }

      // Add subscription
      this.addGameSubscription(clientId, gameId);
      ws.subscriptions.add(gameId);

      console.log(`📡 Client ${clientId} subscribed to game ${gameId}`);

      this.sendMessage(ws, {
        type: 'subscribed',
        data: {
          gameId,
          subscribed: true
        },
        timestamp: Date.now(),
        messageId: this.generateMessageId()
      });

      // Send current game state
      this.sendMessage(ws, {
        type: 'game_state_update',
        data: {
          gameId,
          gameState: {
            gameId: gameState.gameId,
            gameStatus: gameState.gameStatus,
            currentMultiplier: gameState.currentMultiplier,
            revealedTiles: gameState.revealedTiles,
            betAmount: gameState.betAmount,
            mineCount: gameState.mineCount
          }
        },
        timestamp: Date.now(),
        messageId: this.generateMessageId()
      });

    } catch (error) {
      console.error('Game subscription error:', error);
      this.sendError(ws, 'Subscription failed');
    }
  }

  private handleGameUnsubscription(clientId: string, ws: AuthenticatedWebSocket, data: any): void {
    try {
      const { gameId } = data;

      if (!gameId) {
        this.sendError(ws, 'Game ID required');
        return;
      }

      // Remove subscription
      this.removeGameSubscription(clientId, gameId);
      ws.subscriptions.delete(gameId);

      console.log(`📡 Client ${clientId} unsubscribed from game ${gameId}`);

      this.sendMessage(ws, {
        type: 'unsubscribed',
        data: {
          gameId,
          unsubscribed: true
        },
        timestamp: Date.now(),
        messageId: this.generateMessageId()
      });

    } catch (error) {
      console.error('Game unsubscription error:', error);
      this.sendError(ws, 'Unsubscription failed');
    }
  }

  private handleHeartbeat(clientId: string, ws: AuthenticatedWebSocket): void {
    ws.lastHeartbeat = Date.now();
    
    this.sendMessage(ws, {
      type: 'heartbeat_ack',
      data: {
        serverTime: Date.now()
      },
      timestamp: Date.now(),
      messageId: this.generateMessageId()
    });
  }

  private async handleGetGameState(clientId: string, ws: AuthenticatedWebSocket, data: any): Promise<void> {
    try {
      if (!ws.isAuthenticated) {
        this.sendError(ws, 'Authentication required');
        return;
      }

      const { gameId } = data;

      if (!gameId) {
        this.sendError(ws, 'Game ID required');
        return;
      }

      // Get game state
      const gameState = await this.gameStorage.getGameState(gameId);

      if (!gameState || gameState.playerWallet !== ws.walletAddress) {
        this.sendError(ws, 'Game not found or access denied');
        return;
      }

      this.sendMessage(ws, {
        type: 'game_state_response',
        data: {
          gameId,
          gameState: {
            gameId: gameState.gameId,
            gameStatus: gameState.gameStatus,
            currentMultiplier: gameState.currentMultiplier,
            revealedTiles: gameState.revealedTiles,
            betAmount: gameState.betAmount,
            mineCount: gameState.mineCount
          }
        },
        timestamp: Date.now(),
        messageId: this.generateMessageId()
      });

    } catch (error) {
      console.error('Get game state error:', error);
      this.sendError(ws, 'Failed to get game state');
    }
  }

  /**
   * Broadcast game update to subscribed clients
   */
  broadcastGameUpdate(event: GameUpdateEvent): void {
    const subscribers = this.gameSubscriptions.get(event.gameId);
    if (!subscribers || subscribers.size === 0) {
      return;
    }

    console.log(`📢 Broadcasting ${event.type} for game ${event.gameId} to ${subscribers.size} clients`);

    const message: WebSocketMessage = {
      type: 'game_update',
      data: {
        eventType: event.type,
        gameId: event.gameId,
        playerWallet: event.playerWallet,
        ...event.data
      },
      timestamp: event.timestamp,
      messageId: this.generateMessageId()
    };

    for (const clientId of subscribers) {
      const client = this.clients.get(clientId);
      if (client && client.readyState === WebSocket.OPEN) {
        // Only send updates to the player who owns the game
        if (client.walletAddress === event.playerWallet) {
          this.sendMessage(client, message);
        }
      }
    }
  }

  /**
   * Send VRF fulfillment notification
   */
  notifyVRFFulfillment(gameId: string, playerWallet: string): void {
    this.broadcastGameUpdate({
      type: 'vrf_fulfilled',
      gameId,
      playerWallet,
      data: {
        message: 'Game is now ready to play',
        gameStatus: 'active'
      },
      timestamp: Date.now()
    });
  }

  /**
   * Send tile reveal notification
   */
  notifyTileRevealed(gameId: string, playerWallet: string, tileIndex: number, isMine: boolean, gameEnded: boolean, currentMultiplier: number): void {
    this.broadcastGameUpdate({
      type: 'tile_revealed',
      gameId,
      playerWallet,
      data: {
        tileIndex,
        isMine,
        gameEnded,
        currentMultiplier,
        gameStatus: gameEnded ? (isMine ? 'lost' : 'won') : 'active'
      },
      timestamp: Date.now()
    });
  }

  /**
   * Send cash out notification
   */
  notifyCashOut(gameId: string, playerWallet: string, winAmount: number, finalMultiplier: number): void {
    this.broadcastGameUpdate({
      type: 'cash_out',
      gameId,
      playerWallet,
      data: {
        winAmount,
        finalMultiplier,
        gameStatus: 'cashed_out'
      },
      timestamp: Date.now()
    });
  }

  // PRIVATE HELPER METHODS

  private verifyClient(info: any): boolean {
    // Additional client verification logic can be added here
    return true;
  }

  private handleDisconnection(clientId: string, ws: AuthenticatedWebSocket): void {
    console.log(`🔌 Client ${clientId} disconnected`);

    // Remove all subscriptions for this client
    for (const gameId of ws.subscriptions) {
      this.removeGameSubscription(clientId, gameId);
    }

    // Remove client
    this.clients.delete(clientId);
    this.clientSubscriptions.delete(clientId);
  }

  private addGameSubscription(clientId: string, gameId: string): void {
    // Add to game subscribers
    if (!this.gameSubscriptions.has(gameId)) {
      this.gameSubscriptions.set(gameId, new Set());
    }
    this.gameSubscriptions.get(gameId)!.add(clientId);

    // Add to client subscriptions
    if (!this.clientSubscriptions.has(clientId)) {
      this.clientSubscriptions.set(clientId, new Set());
    }
    this.clientSubscriptions.get(clientId)!.add(gameId);
  }

  private removeGameSubscription(clientId: string, gameId: string): void {
    // Remove from game subscribers
    const gameSubscribers = this.gameSubscriptions.get(gameId);
    if (gameSubscribers) {
      gameSubscribers.delete(clientId);
      if (gameSubscribers.size === 0) {
        this.gameSubscriptions.delete(gameId);
      }
    }

    // Remove from client subscriptions
    const clientGames = this.clientSubscriptions.get(clientId);
    if (clientGames) {
      clientGames.delete(gameId);
      if (clientGames.size === 0) {
        this.clientSubscriptions.delete(clientId);
      }
    }
  }

  private sendMessage(ws: WebSocket, message: WebSocketMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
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

  private generateClientId(): string {
    return `client_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
  }

  private generateMessageId(): string {
    return `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  }

  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();

      for (const [clientId, client] of this.clients.entries()) {
        if (now - client.lastHeartbeat > this.CONNECTION_TIMEOUT) {
          console.log(`⏰ Client ${clientId} timed out`);
          client.terminate();
          this.handleDisconnection(clientId, client);
        } else if (client.readyState === WebSocket.OPEN) {
          // Send heartbeat ping
          this.sendMessage(client, {
            type: 'heartbeat',
            data: { serverTime: now },
            timestamp: now,
            messageId: this.generateMessageId()
          });
        }
      }
    }, this.HEARTBEAT_INTERVAL);
  }

  private startCleanupTask(): void {
    this.cleanupInterval = setInterval(() => {
      // Clean up empty subscriptions
      let cleanedGames = 0;
      let cleanedClients = 0;

      for (const [gameId, subscribers] of this.gameSubscriptions.entries()) {
        if (subscribers.size === 0) {
          this.gameSubscriptions.delete(gameId);
          cleanedGames++;
        }
      }

      for (const [clientId, games] of this.clientSubscriptions.entries()) {
        if (games.size === 0) {
          this.clientSubscriptions.delete(clientId);
          cleanedClients++;
        }
      }

      if (cleanedGames > 0 || cleanedClients > 0) {
        console.log(`🧹 WebSocket cleanup: ${cleanedGames} games, ${cleanedClients} clients`);
      }
    }, 300000); // Every 5 minutes
  }

  /**
   * Get connection statistics
   */
  getStatistics(): {
    totalConnections: number;
    authenticatedConnections: number;
    totalSubscriptions: number;
    activeGames: number;
  } {
    let authenticatedCount = 0;
    let totalSubscriptions = 0;

    for (const client of this.clients.values()) {
      if (client.isAuthenticated) {
        authenticatedCount++;
      }
      totalSubscriptions += client.subscriptions.size;
    }

    return {
      totalConnections: this.clients.size,
      authenticatedConnections: authenticatedCount,
      totalSubscriptions,
      activeGames: this.gameSubscriptions.size
    };
  }

  /**
   * Shutdown WebSocket server
   */
  shutdown(): void {
    console.log('🛑 Shutting down WebSocket server...');

    // Clear intervals
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }

    // Close all connections
    for (const [clientId, client] of this.clients.entries()) {
      client.close(1000, 'Server shutdown');
    }

    // Close server
    this.wss.close();

    // Clear data
    this.clients.clear();
    this.gameSubscriptions.clear();
    this.clientSubscriptions.clear();

    console.log('✅ WebSocket server shutdown complete');
  }
}

export default SecureMinesWebSocket;