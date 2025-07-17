import { PublicKey } from '@solana/web3.js';

// Backend API Configuration
const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8080/api';

interface APIError {
  error: string;
  code?: string;
  details?: any;
}

interface APIResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp?: number;
}

class BackendAPIService {
  private baseURL: string;
  private authToken: string | null = null;

  constructor() {
    this.baseURL = API_BASE;
  }

  /**
   * Set authentication token
   */
  setAuthToken(token: string): void {
    this.authToken = token;
  }

  /**
   * Clear authentication token
   */
  clearAuthToken(): void {
    this.authToken = null;
  }

  /**
   * Make authenticated API request
   */
  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<APIResponse<T>> {
    const url = `${this.baseURL}${endpoint}`;
    
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    if (this.authToken) {
      headers.Authorization = `Bearer ${this.authToken}`;
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }

      return data;
    } catch (error) {
      console.error(`API Error [${endpoint}]:`, error);
      throw error;
    }
  }

  // AUTHENTICATION ENDPOINTS

  /**
   * Get authentication challenge
   */
  async getAuthChallenge(walletAddress: string): Promise<APIResponse<{
    message: string;
    timestamp: number;
  }>> {
    return this.request('/auth/challenge', {
      method: 'POST',
      body: JSON.stringify({
        walletAddress
      })
    });
  }

  /**
   * Authenticate with wallet signature
   */
  async authenticate(
    walletAddress: string,
    signature: string, 
    message: string, 
    timestamp: number
  ): Promise<APIResponse<{
    token: string;
    refreshToken: string;
    user: any;
    expiresIn: number;
  }>> {
    return this.request('/auth/wallet/connect', {
      method: 'POST',
      body: JSON.stringify({
        walletAddress,
        signature,
        message,
        timestamp
      })
    });
  }

  /**
   * Refresh authentication token
   */
  async refreshToken(refreshToken: string): Promise<APIResponse<{ 
    token: string;
    refreshToken: string;
    expiresIn: number;
  }>> {
    return this.request('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({
        refreshToken
      })
    });
  }

  /**
   * Verify token
   */
  async verifyToken(): Promise<APIResponse<{
    valid: boolean;
    user: any;
  }>> {
    return this.request('/auth/verify');
  }

  /**
   * Get user profile
   */
  async getUserProfile(): Promise<APIResponse<{
    user: any;
    stats: any;
  }>> {
    return this.request('/auth/profile');
  }

  /**
   * Update user profile
   */
  async updateUserProfile(profile: {
    username?: string;
    displayName?: string;
    bio?: string;
  }): Promise<APIResponse<{
    user: any;
  }>> {
    return this.request('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(profile)
    });
  }

  /**
   * Logout
   */
  async logout(): Promise<APIResponse<{}>> {
    return this.request('/auth/logout', {
      method: 'POST'
    });
  }

  // GAME ENDPOINTS

  /**
   * Get game status
   */
  async getGameStatus(): Promise<APIResponse<any>> {
    return this.request('/game/status');
  }

  /**
   * Create crash game round
   */
  async createCrashRound(settings: any): Promise<APIResponse<any>> {
    return this.request('/game/crash/create', {
      method: 'POST',
      body: JSON.stringify({
        gameType: 'crash',
        settings
      })
    });
  }

  /**
   * Place bet in crash game
   */
  async placeCrashBet(
    roundId: string,
    amount: number,
    autoCashOut: number | null,
    signature: string,
    message: string
  ): Promise<APIResponse<any>> {
    return this.request(`/game/crash/${roundId}/bet`, {
      method: 'POST',
      body: JSON.stringify({
        amount,
        autoCashOut,
        signature,
        message
      })
    });
  }

  /**
   * Cash out from crash game
   */
  async crashCashOut(
    roundId: string,
    betId: string,
    signature: string,
    message: string
  ): Promise<APIResponse<any>> {
    return this.request(`/game/crash/${roundId}/cashout`, {
      method: 'POST',
      body: JSON.stringify({
        betId,
        signature,
        message
      })
    });
  }

  /**
   * Get crash game round details
   */
  async getCrashRound(roundId: string): Promise<APIResponse<any>> {
    return this.request(`/game/crash/${roundId}`);
  }

  /**
   * Get player game history
   */
  async getGameHistory(
    limit: number = 50,
    offset: number = 0,
    gameType?: string
  ): Promise<APIResponse<any>> {
    const params = new URLSearchParams({
      limit: limit.toString(),
      offset: offset.toString(),
    });
    
    if (gameType) {
      params.append('gameType', gameType);
    }

    return this.request(`/game/history?${params}`);
  }

  /**
   * Get leaderboard
   */
  async getLeaderboard(
    period: string = 'weekly',
    gameType?: string,
    limit: number = 20
  ): Promise<APIResponse<any>> {
    const params = new URLSearchParams({
      period,
      limit: limit.toString(),
    });
    
    if (gameType) {
      params.append('gameType', gameType);
    }

    return this.request(`/game/leaderboard?${params}`);
  }

  /**
   * Verify game fairness
   */
  async verifyGameFairness(
    roundId: string,
    vrfRequestId: string
  ): Promise<APIResponse<any>> {
    return this.request('/game/verify-fairness', {
      method: 'POST',
      body: JSON.stringify({
        roundId,
        vrfRequestId
      })
    });
  }

  // TRADING ENDPOINTS

  /**
   * Get trading account info
   */
  async getTradingAccount(): Promise<APIResponse<any>> {
    return this.request('/trading/account');
  }

  /**
   * Get trading positions
   */
  async getTradingPositions(): Promise<APIResponse<any>> {
    return this.request('/trading/positions');
  }

  /**
   * Get trading orders
   */
  async getTradingOrders(): Promise<APIResponse<any>> {
    return this.request('/trading/orders');
  }

  /**
   * Place trading order
   */
  async placeTradingOrder(order: {
    symbol: string;
    orderType: 'market' | 'limit' | 'stop' | 'stop_limit';
    side: 'buy' | 'sell';
    size: number;
    price?: number;
    stopPrice?: number;
    timeInForce?: 'GTC' | 'IOC' | 'FOK' | 'GTT';
    reduceOnly?: boolean;
    postOnly?: boolean;
    leverage?: number;
    signature: string;
  }): Promise<APIResponse<any>> {
    return this.request('/trading/orders', {
      method: 'POST',
      body: JSON.stringify(order)
    });
  }

  /**
   * Cancel trading order
   */
  async cancelTradingOrder(orderId: string): Promise<APIResponse<any>> {
    return this.request(`/trading/orders/${orderId}`, {
      method: 'DELETE'
    });
  }

  /**
   * Get trading statistics
   */
  async getTradingStats(): Promise<APIResponse<any>> {
    return this.request('/trading/stats');
  }

  /**
   * Get market data
   */
  async getMarketData(symbol?: string): Promise<APIResponse<any>> {
    const endpoint = symbol ? `/trading/market/${symbol}` : '/trading/market';
    return this.request(endpoint);
  }

  /**
   * Get trading history
   */
  async getTradingHistory(
    limit: number = 50,
    offset: number = 0
  ): Promise<APIResponse<any>> {
    const params = new URLSearchParams({
      limit: limit.toString(),
      offset: offset.toString(),
    });

    return this.request(`/trading/history?${params}`);
  }

  // SECURITY ENDPOINTS

  /**
   * Get security status
   */
  async getSecurityStatus(): Promise<APIResponse<any>> {
    return this.request('/security/status');
  }

  /**
   * Update security settings
   */
  async updateSecuritySettings(
    settings: any,
    signature: string,
    message: string
  ): Promise<APIResponse<any>> {
    return this.request('/security/settings', {
      method: 'PUT',
      body: JSON.stringify({
        settings,
        signature,
        message
      })
    });
  }

  /**
   * Get audit logs
   */
  async getAuditLogs(
    startDate?: string,
    endDate?: string,
    eventType?: string,
    limit: number = 100
  ): Promise<APIResponse<any>> {
    const params = new URLSearchParams({
      limit: limit.toString(),
    });
    
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (eventType) params.append('eventType', eventType);

    return this.request(`/security/audit-logs?${params}`);
  }

  // BLOCKCHAIN ENDPOINTS

  /**
   * Get user balance
   */
  async getBalance(): Promise<APIResponse<any>> {
    return this.request('/blockchain/balance');
  }

  /**
   * Process deposit
   */
  async processDeposit(deposit: {
    amount: number;
    transactionSignature: string;
    mintAddress?: string;
  }): Promise<APIResponse<any>> {
    return this.request('/blockchain/deposit', {
      method: 'POST',
      body: JSON.stringify(deposit)
    });
  }

  /**
   * Process withdrawal
   */
  async processWithdrawal(withdrawal: {
    amount: number;
    toAddress: string;
    signature: string;
  }): Promise<APIResponse<any>> {
    return this.request('/blockchain/withdraw', {
      method: 'POST',
      body: JSON.stringify(withdrawal)
    });
  }

  /**
   * Get transaction history
   */
  async getTransactionHistory(filters?: {
    type?: string;
    limit?: number;
    offset?: number;
    startDate?: string;
    endDate?: string;
  }): Promise<APIResponse<any>> {
    const params = new URLSearchParams();
    if (filters) {
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== undefined) {
          params.append(key, value.toString());
        }
      });
    }
    return this.request(`/blockchain/transactions?${params}`);
  }

  /**
   * Verify transaction
   */
  async verifyTransaction(signature: string): Promise<APIResponse<any>> {
    return this.request(`/blockchain/transactions/${signature}/verify`);
  }

  /**
   * Request VRF randomness
   */
  async requestVRF(request: {
    gameType: string;
    seed: string;
    fee: string;
  }): Promise<APIResponse<any>> {
    return this.request('/blockchain/vrf/request', {
      method: 'POST',
      body: JSON.stringify(request)
    });
  }

  /**
   * Get VRF result
   */
  async getVRFResult(requestId: string): Promise<APIResponse<any>> {
    return this.request(`/blockchain/vrf/${requestId}`);
  }

  /**
   * Get network status
   */
  async getNetworkStatus(): Promise<APIResponse<any>> {
    return this.request('/blockchain/network/status');
  }

  /**
   * Get fee estimates
   */
  async getFeeEstimates(): Promise<APIResponse<any>> {
    return this.request('/blockchain/fees');
  }

  /**
   * Get user game state
   */
  async getUserGameState(): Promise<APIResponse<any>> {
    return this.request('/blockchain/game-state');
  }

  /**
   * Submit game round
   */
  async submitGameRound(gameRound: {
    gameType: string;
    roundId: string;
    bet: any;
    result: any;
    vrfRequestId?: string;
    signature: string;
  }): Promise<APIResponse<any>> {
    return this.request('/blockchain/game/round', {
      method: 'POST',
      body: JSON.stringify(gameRound)
    });
  }

  // UTILITY METHODS

  /**
   * Sign message for API requests
   */
  async signMessage(message: string, wallet: any): Promise<string> {
    if (!wallet.signMessage) {
      throw new Error('Wallet does not support message signing');
    }

    const encodedMessage = new TextEncoder().encode(message);
    const signature = await wallet.signMessage(encodedMessage);
    
    return signature;
  }

  /**
   * Create authenticated message
   */
  createAuthMessage(action: string, timestamp: number = Date.now()): string {
    return `GameGains Action: ${action}\nTimestamp: ${timestamp}`;
  }

  /**
   * Handle API errors
   */
  handleError(error: any): never {
    if (error.response?.data?.error) {
      throw new Error(error.response.data.error);
    }
    
    if (error.message) {
      throw new Error(error.message);
    }
    
    throw new Error('Unknown API error occurred');
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    return !!this.authToken;
  }

  /**
   * Get current auth token
   */
  getAuthToken(): string | null {
    return this.authToken;
  }
}

// Create singleton instance
export const backendAPI = new BackendAPIService();

// Export types for use in components
export type {
  APIResponse,
  APIError
};

export default BackendAPIService;