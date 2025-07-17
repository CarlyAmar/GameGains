import { WebSocketServer, WebSocket } from 'ws';
import { Server } from 'http';
import winston from 'winston';
import { v4 as uuidv4 } from 'uuid';
import jwt from 'jsonwebtoken';
import { MemoryCache } from './MemoryCache';
import { AuditLogger } from './AuditLogger';
import { EventEmitter } from 'events';

interface WSConnection {
  id: string;
  socket: WebSocket;
  userId?: string;
  authenticated: boolean;
  gameRooms: Set<string>;
  lastActivity: number;
  ipAddress: string;
  userAgent: string;
  subscriptions: Set<string>;
  rateLimit: {
    messageCount: number;
    windowStart: number;
  };
}

interface WSMessage {
  type: string;
  payload?: any;
  timestamp?: number;
  messageId?: string;
}

interface GameRoomUpdate {
  roomId: string;
  type: 'game_state' | 'player_joined' | 'player_left' | 'bet_placed' | 'game_result';
  data: any;
  timestamp: number;
}

interface RateLimitConfig {
  windowMs: number;
  maxMessages: number;
  punishmentMs: number;
}

export class WebSocketManager extends EventEmitter {
  private wss: WebSocketServer | null = null;
  private connections: Map<string, WSConnection> = new Map();
  private userConnections: Map<string, Set<string>> = new Map(); // userId -> connectionIds
  private gameRooms: Map<string, Set<string>> = new Map(); // roomId -> connectionIds
  private logger: winston.Logger;
  private cache: MemoryCache;
  private auditLogger: AuditLogger;
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private cleanupInterval: NodeJS.Timeout | null = null;

  // Configuration
  private readonly HEARTBEAT_INTERVAL = 30000; // 30 seconds
  private readonly CONNECTION_TIMEOUT = 60000; // 1 minute
  private readonly MAX_CONNECTIONS_PER_IP = 10;
  private readonly RATE_LIMIT: RateLimitConfig = {
    windowMs: 60000, // 1 minute
    maxMessages: 120, // 2 messages per second average
    punishmentMs: 30000 // 30 second timeout
  };

  constructor(cache: MemoryCache, auditLogger: AuditLogger) {
    super();
    
    this.cache = cache;
    this.auditLogger = auditLogger;
    
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.json(),
      defaultMeta: { service: 'websocket-manager' }
    });
  }

  /**
   * Initialize WebSocket server
   */
  initialize(server: Server): void {
    this.wss = new WebSocketServer({
      server,
      path: '/ws',
      perMessageDeflate: {
        zlibDeflateOptions: {
          level: 9,
          chunkSize: 1024,
        },
        threshold: 1024,
        concurrencyLimit: 10,
        clientMaxWindowBits: 15,
        serverMaxWindowBits: 15,
        serverMaxNoContextTakeover: false,
        clientMaxNoContextTakeover: false,
      },
      skipUTF8Validation: false,
    });

    this.wss.on('connection', this.handleConnection.bind(this));
    this.wss.on('error', this.handleServerError.bind(this));

    // Start maintenance intervals
    this.startHeartbeat();
    this.startCleanup();

    this.logger.info('🔌 WebSocket Manager initialized');
    this.logger.info(`   Path: /ws`);
    this.logger.info(`   Heartbeat: ${this.HEARTBEAT_INTERVAL}ms`);
    this.logger.info(`   Max connections per IP: ${this.MAX_CONNECTIONS_PER_IP}`);
  }

  /**
   * Handle new WebSocket connection
   */
  private async handleConnection(socket: WebSocket, request: any): Promise<void> {
    const connectionId = uuidv4();
    const ipAddress = this.getClientIP(request);
    const userAgent = request.headers['user-agent'] || 'Unknown';

    // Check IP-based connection limit
    if (this.getConnectionCountByIP(ipAddress) >= this.MAX_CONNECTIONS_PER_IP) {
      socket.close(1008, 'Too many connections from IP');
      this.logger.warn(`Connection rejected - IP limit exceeded: ${ipAddress}`);
      return;
    }

    const connection: WSConnection = {
      id: connectionId,
      socket,
      authenticated: false,
      gameRooms: new Set(),
      lastActivity: Date.now(),
      ipAddress,
      userAgent,
      subscriptions: new Set(),
      rateLimit: {
        messageCount: 0,
        windowStart: Date.now()
      }
    };

    this.connections.set(connectionId, connection);

    socket.on('message', (data) => this.handleMessage(connectionId, data));
    socket.on('close', () => this.handleDisconnection(connectionId));
    socket.on('error', (error) => this.handleConnectionError(connectionId, error));
    socket.on('pong', () => this.handlePong(connectionId));

    // Send welcome message
    this.sendToConnection(connectionId, {
      type: 'welcome',
      payload: {
        connectionId,
        serverTime: Date.now(),
        heartbeatInterval: this.HEARTBEAT_INTERVAL
      }
    });

    await this.auditLogger.logSecurityEvent('websocket_connection', {
      connectionId,
      ipAddress,
      userAgent,
      action: 'connect'
    });

    this.logger.info(`🔗 WebSocket connected: ${connectionId} from ${ipAddress}`);
    this.emit('connection', { connectionId, ipAddress });
  }

  /**
   * Handle incoming message
   */
  private async handleMessage(connectionId: string, data: Buffer): Promise<void> {
    const connection = this.connections.get(connectionId);
    if (!connection) return;

    try {
      // Rate limiting
      if (!this.checkRateLimit(connection)) {
        this.sendError(connectionId, 'Rate limit exceeded');
        return;
      }

      connection.lastActivity = Date.now();

      const message: WSMessage = JSON.parse(data.toString());
      message.timestamp = Date.now();

      this.logger.debug(`📨 Message received: ${connectionId} - ${message.type}`);

      switch (message.type) {
        case 'authenticate':
          await this.handleAuthentication(connectionId, message.payload);
          break;

        case 'join_room':
          await this.handleJoinRoom(connectionId, message.payload);
          break;

        case 'leave_room':
          await this.handleLeaveRoom(connectionId, message.payload);
          break;

        case 'subscribe':
          await this.handleSubscribe(connectionId, message.payload);
          break;

        case 'unsubscribe':
          await this.handleUnsubscribe(connectionId, message.payload);
          break;

        case 'ping':
          this.sendToConnection(connectionId, { type: 'pong', payload: { timestamp: Date.now() } });
          break;

        case 'game_action':
          await this.handleGameAction(connectionId, message.payload);
          break;

        default:
          this.sendError(connectionId, `Unknown message type: ${message.type}`);
      }

      this.emit('message', { connectionId, message });

    } catch (error) {
      this.logger.error(`Message handling error for ${connectionId}:`, error);
      this.sendError(connectionId, 'Invalid message format');

      await this.auditLogger.logSecurityEvent('websocket_invalid_message', {
        connectionId,
        error: error.message,
        rawData: data.toString().slice(0, 1000), // Log first 1000 chars
        action: 'invalid_message'
      });
    }
  }

  /**
   * Handle user authentication
   */
  private async handleAuthentication(connectionId: string, payload: any): Promise<void> {
    const connection = this.connections.get(connectionId);
    if (!connection) return;

    try {
      const { token } = payload;
      
      if (!token) {
        this.sendError(connectionId, 'Authentication token required');
        return;
      }

      // Verify JWT token
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'default-secret') as any;
      const userId = decoded.userId || decoded.sub;

      if (!userId) {
        this.sendError(connectionId, 'Invalid token payload');
        return;
      }

      // Update connection
      connection.authenticated = true;
      connection.userId = userId;

      // Track user connections
      if (!this.userConnections.has(userId)) {
        this.userConnections.set(userId, new Set());
      }
      this.userConnections.get(userId)!.add(connectionId);

      this.sendToConnection(connectionId, {
        type: 'authenticated',
        payload: { userId, timestamp: Date.now() }
      });

      await this.auditLogger.logBusinessEvent('websocket_authenticated', {
        connectionId,
        userId,
        ipAddress: connection.ipAddress,
        action: 'authenticate'
      }, userId);

      this.logger.info(`🔐 WebSocket authenticated: ${connectionId} - User: ${userId}`);
      this.emit('authenticated', { connectionId, userId });

    } catch (error) {
      this.sendError(connectionId, 'Authentication failed');
      
      await this.auditLogger.logSecurityEvent('websocket_auth_failed', {
        connectionId,
        error: error.message,
        ipAddress: connection.ipAddress,
        action: 'auth_failure'
      });
      
      this.logger.warn(`❌ Authentication failed for ${connectionId}: ${error.message}`);
    }
  }

  /**
   * Handle joining game room
   */
  private async handleJoinRoom(connectionId: string, payload: any): Promise<void> {
    const connection = this.connections.get(connectionId);
    if (!connection || !connection.authenticated) {
      this.sendError(connectionId, 'Authentication required');
      return;
    }

    const { roomId } = payload;
    if (!roomId) {
      this.sendError(connectionId, 'Room ID required');
      return;
    }

    // Add to room
    if (!this.gameRooms.has(roomId)) {
      this.gameRooms.set(roomId, new Set());
    }
    
    this.gameRooms.get(roomId)!.add(connectionId);
    connection.gameRooms.add(roomId);

    this.sendToConnection(connectionId, {
      type: 'room_joined',
      payload: { roomId, timestamp: Date.now() }
    });

    // Notify other room members
    this.broadcastToRoom(roomId, {
      type: 'player_joined',
      payload: { 
        userId: connection.userId, 
        roomId,
        timestamp: Date.now() 
      }
    }, [connectionId]);

    this.logger.info(`🏠 User ${connection.userId} joined room ${roomId}`);
    this.emit('room_joined', { connectionId, roomId, userId: connection.userId });
  }

  /**
   * Handle leaving game room
   */
  private async handleLeaveRoom(connectionId: string, payload: any): Promise<void> {
    const connection = this.connections.get(connectionId);
    if (!connection) return;

    const { roomId } = payload;
    if (!roomId) return;

    this.removeFromRoom(connectionId, roomId);

    this.sendToConnection(connectionId, {
      type: 'room_left',
      payload: { roomId, timestamp: Date.now() }
    });

    this.logger.info(`🚪 User ${connection.userId} left room ${roomId}`);
    this.emit('room_left', { connectionId, roomId, userId: connection.userId });
  }

  /**
   * Handle game action
   */
  private async handleGameAction(connectionId: string, payload: any): Promise<void> {
    const connection = this.connections.get(connectionId);
    if (!connection || !connection.authenticated) {
      this.sendError(connectionId, 'Authentication required');
      return;
    }

    // Forward to game engine via event
    this.emit('game_action', {
      connectionId,
      userId: connection.userId,
      action: payload
    });
  }

  /**
   * Send message to specific connection
   */
  sendToConnection(connectionId: string, message: WSMessage): boolean {
    const connection = this.connections.get(connectionId);
    if (!connection || connection.socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    try {
      message.timestamp = Date.now();
      message.messageId = uuidv4();
      
      connection.socket.send(JSON.stringify(message));
      return true;
    } catch (error) {
      this.logger.error(`Failed to send message to ${connectionId}:`, error);
      return false;
    }
  }

  /**
   * Send message to user (all their connections)
   */
  sendToUser(userId: string, message: WSMessage): number {
    const connectionIds = this.userConnections.get(userId) || new Set();
    let sentCount = 0;

    for (const connectionId of connectionIds) {
      if (this.sendToConnection(connectionId, message)) {
        sentCount++;
      }
    }

    return sentCount;
  }

  /**
   * Broadcast to all connections in a room
   */
  broadcastToRoom(roomId: string, message: WSMessage, exclude: string[] = []): number {
    const connectionIds = this.gameRooms.get(roomId) || new Set();
    let sentCount = 0;

    for (const connectionId of connectionIds) {
      if (!exclude.includes(connectionId)) {
        if (this.sendToConnection(connectionId, message)) {
          sentCount++;
        }
      }
    }

    return sentCount;
  }

  /**
   * Broadcast to all authenticated connections
   */
  broadcastToAll(message: WSMessage, exclude: string[] = []): number {
    let sentCount = 0;

    for (const [connectionId, connection] of this.connections) {
      if (connection.authenticated && !exclude.includes(connectionId)) {
        if (this.sendToConnection(connectionId, message)) {
          sentCount++;
        }
      }
    }

    return sentCount;
  }

  /**
   * Send game room update
   */
  sendGameUpdate(roomUpdate: GameRoomUpdate): number {
    const message: WSMessage = {
      type: 'game_update',
      payload: roomUpdate,
      timestamp: Date.now()
    };

    return this.broadcastToRoom(roomUpdate.roomId, message);
  }

  /**
   * Get connection statistics
   */
  getStats(): any {
    const totalConnections = this.connections.size;
    const authenticatedConnections = Array.from(this.connections.values())
      .filter(conn => conn.authenticated).length;
    const totalRooms = this.gameRooms.size;
    const totalUsers = this.userConnections.size;

    // Calculate connections per room
    const roomStats: Record<string, number> = {};
    for (const [roomId, connections] of this.gameRooms) {
      roomStats[roomId] = connections.size;
    }

    return {
      connections: {
        total: totalConnections,
        authenticated: authenticatedConnections,
        anonymous: totalConnections - authenticatedConnections
      },
      rooms: {
        total: totalRooms,
        stats: roomStats
      },
      users: {
        unique: totalUsers
      },
      memory: {
        connections: this.connections.size,
        userMappings: this.userConnections.size,
        roomMappings: this.gameRooms.size
      }
    };
  }

  // PRIVATE METHODS

  private getClientIP(request: any): string {
    return request.headers['x-forwarded-for']?.split(',')[0] ||
           request.headers['x-real-ip'] ||
           request.connection.remoteAddress ||
           request.socket.remoteAddress ||
           'unknown';
  }

  private getConnectionCountByIP(ipAddress: string): number {
    return Array.from(this.connections.values())
      .filter(conn => conn.ipAddress === ipAddress).length;
  }

  private checkRateLimit(connection: WSConnection): boolean {
    const now = Date.now();
    const windowStart = connection.rateLimit.windowStart;

    // Reset window if expired
    if (now - windowStart > this.RATE_LIMIT.windowMs) {
      connection.rateLimit = {
        messageCount: 1,
        windowStart: now
      };
      return true;
    }

    // Check if limit exceeded
    connection.rateLimit.messageCount++;
    return connection.rateLimit.messageCount <= this.RATE_LIMIT.maxMessages;
  }

  private sendError(connectionId: string, error: string): void {
    this.sendToConnection(connectionId, {
      type: 'error',
      payload: { error, timestamp: Date.now() }
    });
  }

  private removeFromRoom(connectionId: string, roomId: string): void {
    const connection = this.connections.get(connectionId);
    if (connection) {
      connection.gameRooms.delete(roomId);
    }

    const room = this.gameRooms.get(roomId);
    if (room) {
      room.delete(connectionId);
      
      // Notify other room members
      if (connection && connection.userId) {
        this.broadcastToRoom(roomId, {
          type: 'player_left',
          payload: { 
            userId: connection.userId, 
            roomId,
            timestamp: Date.now() 
          }
        }, [connectionId]);
      }

      // Clean up empty room
      if (room.size === 0) {
        this.gameRooms.delete(roomId);
      }
    }
  }

  private handleDisconnection(connectionId: string): void {
    const connection = this.connections.get(connectionId);
    if (!connection) return;

    // Remove from all rooms
    for (const roomId of connection.gameRooms) {
      this.removeFromRoom(connectionId, roomId);
    }

    // Remove from user connections
    if (connection.userId) {
      const userConnections = this.userConnections.get(connection.userId);
      if (userConnections) {
        userConnections.delete(connectionId);
        if (userConnections.size === 0) {
          this.userConnections.delete(connection.userId);
        }
      }
    }

    // Remove connection
    this.connections.delete(connectionId);

    this.logger.info(`❌ WebSocket disconnected: ${connectionId}`);
    this.emit('disconnection', { connectionId, userId: connection.userId });
  }

  private handleConnectionError(connectionId: string, error: Error): void {
    this.logger.error(`WebSocket error for ${connectionId}:`, error);
    this.emit('connection_error', { connectionId, error });
  }

  private handleServerError(error: Error): void {
    this.logger.error('WebSocket server error:', error);
    this.emit('server_error', error);
  }

  private handlePong(connectionId: string): void {
    const connection = this.connections.get(connectionId);
    if (connection) {
      connection.lastActivity = Date.now();
    }
  }

  private handleSubscribe(connectionId: string, payload: any): void {
    const connection = this.connections.get(connectionId);
    if (!connection || !connection.authenticated) {
      this.sendError(connectionId, 'Authentication required');
      return;
    }

    const { topic } = payload;
    if (topic) {
      connection.subscriptions.add(topic);
      this.sendToConnection(connectionId, {
        type: 'subscribed',
        payload: { topic, timestamp: Date.now() }
      });
    }
  }

  private handleUnsubscribe(connectionId: string, payload: any): void {
    const connection = this.connections.get(connectionId);
    if (!connection) return;

    const { topic } = payload;
    if (topic) {
      connection.subscriptions.delete(topic);
      this.sendToConnection(connectionId, {
        type: 'unsubscribed',
        payload: { topic, timestamp: Date.now() }
      });
    }
  }

  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();
      
      for (const [connectionId, connection] of this.connections) {
        if (connection.socket.readyState === WebSocket.OPEN) {
          // Send ping
          connection.socket.ping();
          
          // Check for timeout
          if (now - connection.lastActivity > this.CONNECTION_TIMEOUT) {
            this.logger.warn(`Connection timeout: ${connectionId}`);
            connection.socket.terminate();
          }
        }
      }
    }, this.HEARTBEAT_INTERVAL);
  }

  private startCleanup(): void {
    this.cleanupInterval = setInterval(() => {
      let cleaned = 0;
      
      for (const [connectionId, connection] of this.connections) {
        if (connection.socket.readyState !== WebSocket.OPEN) {
          this.handleDisconnection(connectionId);
          cleaned++;
        }
      }
      
      if (cleaned > 0) {
        this.logger.info(`🧹 Cleaned up ${cleaned} stale connections`);
      }
    }, 60000); // Clean every minute
  }

  /**
   * Shutdown WebSocket manager
   */
  async shutdown(): Promise<void> {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
    
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }

    if (this.wss) {
      // Close all connections
      for (const [connectionId, connection] of this.connections) {
        connection.socket.close(1001, 'Server shutdown');
      }
      
      this.wss.close();
    }

    this.logger.info('🛑 WebSocket Manager shutdown');
  }
}

export default WebSocketManager;