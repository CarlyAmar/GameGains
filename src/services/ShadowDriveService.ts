import { Connection, PublicKey } from '@solana/web3.js';
import SecurityMiddleware, { SecurityContext } from './security/SecurityMiddleware';
import SOC2ComplianceManager from './security/SOC2ComplianceManager';
import SecureSessionManager from './secure/SecureSessionManager.browser';

export interface ShadowDriveFile {
  id: string;
  name: string;
  url: string;
  size: number;
  contentType: string;
  uploadedAt: Date;
  metadata?: Record<string, any>;
}

export interface ClipStorageData {
  clipId: string;
  userId: string;
  gameType: string;
  videoFile: File;
  thumbnailFile?: File;
  metadata: {
    title: string;
    description: string;
    duration: number;
    winAmount: number;
    multiplier?: number;
    betAmount: number;
    isWin: boolean;
    rarity: string;
    tags: string[];
    gameData: Record<string, any>;
  };
}

export interface StoredClip {
  id: string;
  userId: string;
  gameType: string;
  title: string;
  description: string;
  videoUrl: string;
  thumbnailUrl?: string;
  duration: number;
  winAmount: number;
  multiplier?: number;
  betAmount: number;
  isWin: boolean;
  rarity: string;
  tags: string[];
  timestamp: Date;
  views: number;
  likes: number;
  shares: number;
  bookmarks: number;
  metadata: Record<string, any>;
  shdwFileId: string;
}

class ShadowDriveService {
  private readonly baseUrl: string;
  private initialized: boolean = false;
  private securityMiddleware: SecurityMiddleware;
  private complianceManager: SOC2ComplianceManager;
  private sessionManager: SecureSessionManager;

  constructor() {
    this.baseUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';
    this.securityMiddleware = SecurityMiddleware.getInstance();
    this.complianceManager = SOC2ComplianceManager.getInstance();
    this.sessionManager = SecureSessionManager.getInstance();
  }

  async initialize(): Promise<void> {
    try {
      // Test connection to backend storage service
      const response = await fetch(`${this.baseUrl}/api/storage/health`);
      if (!response.ok) {
        throw new Error('Cloud storage backend service not available');
      }
      
      this.initialized = true;
      console.log('✅ Cloud Storage Service initialized');
    } catch (error) {
      console.error('❌ Cloud Storage Service initialization failed:', error);
      throw error;
    }
  }

  /**
   * Upload clip data to Shadow Drive with enhanced security
   */
  async uploadClip(clipData: ClipStorageData, wallet: any): Promise<StoredClip> {
    if (!this.initialized) {
      throw new Error('Shadow Drive Service not initialized');
    }

    try {
      // Create security context for validation
      const securityContext = await this.createSecurityContext(
        clipData.userId,
        'file_upload',
        'storage'
      );

      // Validate request with security middleware
      const securityResult = await this.securityMiddleware.validateRequest(securityContext);
      
      if (!securityResult.allowed) {
        throw new Error(`Upload blocked: ${securityResult.reason}`);
      }

      // Validate session
      const sessionValid = await this.sessionManager.validateSession(
        clipData.userId,
        wallet?.publicKey?.toString()
      );
      
      if (!sessionValid) {
        throw new Error('Invalid session - authentication required');
      }

      // Validate file upload with additional security checks
      const fileValidation = await this.validateFileUpload(clipData);
      if (!fileValidation.valid) {
        throw new Error(`File validation failed: ${fileValidation.reason}`);
      }

      const formData = new FormData();
      
      // Add files
      formData.append('video', clipData.videoFile);
      if (clipData.thumbnailFile) {
        formData.append('thumbnail', clipData.thumbnailFile);
      }

      // Add metadata with security context
      formData.append('metadata', JSON.stringify({
        clipId: clipData.clipId,
        userId: clipData.userId,
        gameType: clipData.gameType,
        ...clipData.metadata,
        timestamp: new Date().toISOString(),
        walletAddress: wallet?.publicKey?.toString(),
        securityContext: {
          riskScore: securityResult.riskScore,
          deviceFingerprint: securityContext.deviceFingerprint,
          ipAddress: securityContext.ipAddress
        }
      }));

      // Sign upload request with enhanced security
      const uploadMessage = `Upload clip: ${clipData.clipId} - ${clipData.metadata.title} - ${Date.now()}`;
      const signature = await wallet.signMessage(new TextEncoder().encode(uploadMessage));

      formData.append('signature', Array.from(signature).join(','));
      formData.append('message', uploadMessage);
      formData.append('securityToken', securityResult.securityToken || '');

      const response = await fetch(`${this.baseUrl}/api/storage/upload-clip`, {
        method: 'POST',
        body: formData,
        headers: {
          'Authorization': `Bearer ${wallet?.publicKey?.toString()}`,
          'X-Security-Level': 'maximum',
          'X-Risk-Score': securityResult.riskScore.toString(),
          'X-Session-Token': await this.sessionManager.getSessionToken(clipData.userId) || ''
        }
      });

      if (!response.ok) {
        const error = await response.json();
        
        // Log security event for failed upload
        await this.complianceManager.logSecurityEvent({
          eventType: 'storage',
          severity: 'medium',
          userId: clipData.userId,
          sessionId: await this.sessionManager.getSessionToken(clipData.userId) || 'unknown',
          ipAddress: securityContext.ipAddress,
          userAgent: securityContext.userAgent,
          resource: 'clip_upload',
          action: 'upload',
          outcome: 'failure',
          riskScore: securityResult.riskScore,
          details: {
            clipId: clipData.clipId,
            error: error.message,
            fileSize: clipData.videoFile.size,
            contentType: clipData.videoFile.type
          },
          deviceFingerprint: securityContext.deviceFingerprint
        });
        
        throw new Error(`Upload failed: ${error.message}`);
      }

      const result = await response.json();
      
      // Log successful upload
      await this.complianceManager.logSecurityEvent({
        eventType: 'storage',
        severity: 'low',
        userId: clipData.userId,
        sessionId: await this.sessionManager.getSessionToken(clipData.userId) || 'unknown',
        ipAddress: securityContext.ipAddress,
        userAgent: securityContext.userAgent,
        resource: 'clip_upload',
        action: 'upload',
        outcome: 'success',
        riskScore: securityResult.riskScore,
        details: {
          clipId: clipData.clipId,
          title: clipData.metadata.title,
          fileSize: clipData.videoFile.size,
          contentType: clipData.videoFile.type,
          shdwFileId: result.shdwFileId
        },
        deviceFingerprint: securityContext.deviceFingerprint
      });
      
      return {
        id: result.clipId,
        userId: clipData.userId,
        gameType: clipData.gameType,
        title: clipData.metadata.title,
        description: clipData.metadata.description,
        videoUrl: result.videoUrl,
        thumbnailUrl: result.thumbnailUrl,
        duration: clipData.metadata.duration,
        winAmount: clipData.metadata.winAmount,
        multiplier: clipData.metadata.multiplier,
        betAmount: clipData.metadata.betAmount,
        isWin: clipData.metadata.isWin,
        rarity: clipData.metadata.rarity,
        tags: clipData.metadata.tags,
        timestamp: new Date(result.timestamp),
        views: 0,
        likes: 0,
        shares: 0,
        bookmarks: 0,
        metadata: result.metadata,
        shdwFileId: result.shdwFileId
      };
    } catch (error) {
      console.error('Clip upload failed:', error);
      
      // Log security event for upload failure
      await this.complianceManager.logSecurityEvent({
        eventType: 'storage',
        severity: 'high',
        userId: clipData.userId,
        sessionId: await this.sessionManager.getSessionToken(clipData.userId) || 'unknown',
        ipAddress: '127.0.0.1', // Would be actual IP in production
        userAgent: navigator.userAgent,
        resource: 'clip_upload',
        action: 'upload',
        outcome: 'error',
        riskScore: 100,
        details: {
          clipId: clipData.clipId,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        deviceFingerprint: 'unknown'
      });
      
      throw error;
    }
  }

  /**
   * Get clips for a user
   */
  async getUserClips(userId: string): Promise<StoredClip[]> {
    if (!this.initialized) {
      throw new Error('Shadow Drive Service not initialized');
    }

    try {
      const response = await fetch(`${this.baseUrl}/api/storage/clips/${userId}`);
      if (!response.ok) {
        throw new Error('Failed to fetch user clips');
      }

      const clips = await response.json();
      return clips.map((clip: any) => ({
        ...clip,
        timestamp: new Date(clip.timestamp)
      }));
    } catch (error) {
      console.error('Failed to fetch user clips:', error);
      throw error;
    }
  }

  /**
   * Get all public clips with filtering
   */
  async getPublicClips(filters?: {
    gameType?: string;
    rarity?: string;
    timeframe?: string;
    sortBy?: string;
    limit?: number;
  }): Promise<StoredClip[]> {
    if (!this.initialized) {
      throw new Error('Shadow Drive Service not initialized');
    }

    try {
      const params = new URLSearchParams();
      if (filters) {
        Object.entries(filters).forEach(([key, value]) => {
          if (value) params.append(key, value.toString());
        });
      }

      const response = await fetch(`${this.baseUrl}/api/storage/clips/public?${params}`);
      if (!response.ok) {
        throw new Error('Failed to fetch public clips');
      }

      const clips = await response.json();
      return clips.map((clip: any) => ({
        ...clip,
        timestamp: new Date(clip.timestamp)
      }));
    } catch (error) {
      console.error('Failed to fetch public clips:', error);
      throw error;
    }
  }

  /**
   * Get clip by ID
   */
  async getClip(clipId: string): Promise<StoredClip> {
    if (!this.initialized) {
      throw new Error('Shadow Drive Service not initialized');
    }

    try {
      const response = await fetch(`${this.baseUrl}/api/storage/clip/${clipId}`);
      if (!response.ok) {
        throw new Error('Clip not found');
      }

      const clip = await response.json();
      return {
        ...clip,
        timestamp: new Date(clip.timestamp)
      };
    } catch (error) {
      console.error('Failed to fetch clip:', error);
      throw error;
    }
  }

  /**
   * Update clip metadata with security validation
   */
  async updateClip(clipId: string, updates: Partial<StoredClip>, wallet: any): Promise<StoredClip> {
    if (!this.initialized) {
      throw new Error('Shadow Drive Service not initialized');
    }

    try {
      const userId = wallet?.publicKey?.toString();
      if (!userId) {
        throw new Error('Wallet not connected');
      }

      // Create security context
      const securityContext = await this.createSecurityContext(userId, 'update', 'storage');
      
      // Validate request with security middleware
      const securityResult = await this.securityMiddleware.validateRequest(securityContext);
      
      if (!securityResult.allowed) {
        throw new Error(`Update blocked: ${securityResult.reason}`);
      }

      // Validate session
      const sessionValid = await this.sessionManager.validateSession(userId, userId);
      if (!sessionValid) {
        throw new Error('Invalid session - authentication required');
      }

      // Sign update request with timestamp for security
      const updateMessage = `Update clip: ${clipId} - ${Date.now()}`;
      const signature = await wallet.signMessage(new TextEncoder().encode(updateMessage));

      const response = await fetch(`${this.baseUrl}/api/storage/clip/${clipId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${userId}`,
          'X-Security-Level': 'maximum',
          'X-Risk-Score': securityResult.riskScore.toString(),
          'X-Session-Token': await this.sessionManager.getSessionToken(userId) || ''
        },
        body: JSON.stringify({
          updates,
          signature: Array.from(signature).join(','),
          message: updateMessage,
          securityToken: securityResult.securityToken || ''
        })
      });

      if (!response.ok) {
        const error = await response.json();
        
        // Log failed update
        await this.complianceManager.logSecurityEvent({
          eventType: 'storage',
          severity: 'medium',
          userId,
          sessionId: await this.sessionManager.getSessionToken(userId) || 'unknown',
          ipAddress: securityContext.ipAddress,
          userAgent: securityContext.userAgent,
          resource: 'clip_update',
          action: 'update',
          outcome: 'failure',
          riskScore: securityResult.riskScore,
          details: { clipId, error: error.message },
          deviceFingerprint: securityContext.deviceFingerprint
        });
        
        throw new Error(`Update failed: ${error.message}`);
      }

      const clip = await response.json();
      
      // Log successful update
      await this.complianceManager.logSecurityEvent({
        eventType: 'storage',
        severity: 'low',
        userId,
        sessionId: await this.sessionManager.getSessionToken(userId) || 'unknown',
        ipAddress: securityContext.ipAddress,
        userAgent: securityContext.userAgent,
        resource: 'clip_update',
        action: 'update',
        outcome: 'success',
        riskScore: securityResult.riskScore,
        details: { clipId, updatedFields: Object.keys(updates) },
        deviceFingerprint: securityContext.deviceFingerprint
      });
      
      return {
        ...clip,
        timestamp: new Date(clip.timestamp)
      };
    } catch (error) {
      console.error('Failed to update clip:', error);
      throw error;
    }
  }

  /**
   * Delete clip with security validation
   */
  async deleteClip(clipId: string, wallet: any): Promise<boolean> {
    if (!this.initialized) {
      throw new Error('Shadow Drive Service not initialized');
    }

    try {
      const userId = wallet?.publicKey?.toString();
      if (!userId) {
        throw new Error('Wallet not connected');
      }

      // Create security context
      const securityContext = await this.createSecurityContext(userId, 'delete', 'storage');
      
      // Validate request with security middleware
      const securityResult = await this.securityMiddleware.validateRequest(securityContext);
      
      if (!securityResult.allowed) {
        throw new Error(`Delete blocked: ${securityResult.reason}`);
      }

      // Validate session
      const sessionValid = await this.sessionManager.validateSession(userId, userId);
      if (!sessionValid) {
        throw new Error('Invalid session - authentication required');
      }

      // Sign delete request with timestamp for security
      const deleteMessage = `Delete clip: ${clipId} - ${Date.now()}`;
      const signature = await wallet.signMessage(new TextEncoder().encode(deleteMessage));

      const response = await fetch(`${this.baseUrl}/api/storage/clip/${clipId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${userId}`,
          'X-Security-Level': 'maximum',
          'X-Risk-Score': securityResult.riskScore.toString(),
          'X-Session-Token': await this.sessionManager.getSessionToken(userId) || ''
        },
        body: JSON.stringify({
          signature: Array.from(signature).join(','),
          message: deleteMessage,
          securityToken: securityResult.securityToken || ''
        })
      });

      const success = response.ok;
      
      // Log deletion attempt
      await this.complianceManager.logSecurityEvent({
        eventType: 'storage',
        severity: success ? 'medium' : 'high',
        userId,
        sessionId: await this.sessionManager.getSessionToken(userId) || 'unknown',
        ipAddress: securityContext.ipAddress,
        userAgent: securityContext.userAgent,
        resource: 'clip_delete',
        action: 'delete',
        outcome: success ? 'success' : 'failure',
        riskScore: securityResult.riskScore,
        details: { clipId },
        deviceFingerprint: securityContext.deviceFingerprint
      });
      
      return success;
    } catch (error) {
      console.error('Failed to delete clip:', error);
      return false;
    }
  }

  /**
   * Update clip engagement (views, likes, shares)
   */
  async updateEngagement(clipId: string, type: 'view' | 'like' | 'share' | 'bookmark'): Promise<void> {
    if (!this.initialized) {
      throw new Error('Shadow Drive Service not initialized');
    }

    try {
      await fetch(`${this.baseUrl}/api/storage/clip/${clipId}/engagement`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ type })
      });
    } catch (error) {
      console.error('Failed to update engagement:', error);
    }
  }

  /**
   * Get storage statistics
   */
  async getStorageStats(): Promise<{
    totalClips: number;
    totalStorage: number;
    userStats: Record<string, any>;
  }> {
    if (!this.initialized) {
      throw new Error('Shadow Drive Service not initialized');
    }

    try {
      const response = await fetch(`${this.baseUrl}/api/storage/stats`);
      if (!response.ok) {
        throw new Error('Failed to fetch storage stats');
      }

      return await response.json();
    } catch (error) {
      console.error('Failed to fetch storage stats:', error);
      throw error;
    }
  }

  /**
   * Check if service is healthy
   */
  async isHealthy(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/api/storage/health`);
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * Create security context for middleware validation
   */
  private async createSecurityContext(userId: string, action: string, resource: string): Promise<SecurityContext> {
    return {
      userId,
      sessionId: await this.sessionManager.getSessionToken(userId) || 'anonymous',
      ipAddress: await this.getCurrentIPAddress(),
      userAgent: navigator.userAgent,
      timestamp: new Date(),
      resource,
      action,
      deviceFingerprint: await this.generateDeviceFingerprint(),
      geolocation: await this.getCurrentGeolocation(),
      requestHeaders: {},
      riskFactors: []
    };
  }

  /**
   * Validate file upload with security checks
   */
  private async validateFileUpload(clipData: ClipStorageData): Promise<{ valid: boolean; reason?: string }> {
    // Check file size limits
    const maxVideoSize = 100 * 1024 * 1024; // 100MB
    if (clipData.videoFile.size > maxVideoSize) {
      return { valid: false, reason: 'Video file too large' };
    }

    // Check file type
    const allowedVideoTypes = ['video/mp4', 'video/webm', 'video/ogg'];
    if (!allowedVideoTypes.includes(clipData.videoFile.type)) {
      return { valid: false, reason: 'Invalid video file type' };
    }

    // Check thumbnail if provided
    if (clipData.thumbnailFile) {
      const maxThumbnailSize = 5 * 1024 * 1024; // 5MB
      if (clipData.thumbnailFile.size > maxThumbnailSize) {
        return { valid: false, reason: 'Thumbnail file too large' };
      }

      const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
      if (!allowedImageTypes.includes(clipData.thumbnailFile.type)) {
        return { valid: false, reason: 'Invalid thumbnail file type' };
      }
    }

    // Validate metadata
    if (!clipData.metadata.title || clipData.metadata.title.length > 200) {
      return { valid: false, reason: 'Invalid title' };
    }

    if (clipData.metadata.description && clipData.metadata.description.length > 1000) {
      return { valid: false, reason: 'Description too long' };
    }

    return { valid: true };
  }

  /**
   * Helper functions for security context
   */
  private async getCurrentIPAddress(): Promise<string> {
    try {
      const response = await fetch('https://api.ipify.org?format=json');
      const data = await response.json();
      return data.ip || '127.0.0.1';
    } catch {
      return '127.0.0.1';
    }
  }

  private async generateDeviceFingerprint(): Promise<string> {
    const components = [
      navigator.userAgent,
      navigator.language,
      navigator.platform,
      screen.width,
      screen.height,
      new Date().getTimezoneOffset()
    ].join('|');
    
    const encoder = new TextEncoder();
    const data = encoder.encode(components);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  private async getCurrentGeolocation(): Promise<any> {
    try {
      return {
        country: 'US',
        region: 'CA',
        city: 'San Francisco',
        coordinates: [-122.4194, 37.7749] as [number, number]
      };
    } catch {
      return undefined;
    }
  }

  /**
   * Get direct download URL for a file
   */
  getFileUrl(shdwFileId: string): string {
    return `${this.baseUrl}/api/storage/file/${shdwFileId}`;
  }
}

export const shadowDriveService = new ShadowDriveService();
export default ShadowDriveService;