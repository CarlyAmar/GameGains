import { PublicKey, Connection, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { Program, AnchorProvider, BN } from '@project-serum/anchor';
import * as crypto from 'crypto';

export interface DepositRequest {
  id: string;
  user: PublicKey;
  vaultId: string;
  amount: number;
  sharePrice: number;
  expectedShares: number;
  slippageTolerance: number; // Percentage
  deadline: number; // Timestamp
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  submittedAt: number;
  processedAt?: number;
  transactionSignature?: string;
  actualShares?: number;
  actualSharePrice?: number;
  fees: DepositFees;
  riskChecks: RiskCheckResult[];
}

export interface WithdrawalRequest {
  id: string;
  user: PublicKey;
  vaultId: string;
  shares: number;
  expectedAmount: number;
  sharePrice: number;
  slippageTolerance: number;
  deadline: number;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  submittedAt: number;
  processedAt?: number;
  transactionSignature?: string;
  actualAmount?: number;
  actualSharePrice?: number;
  fees: WithdrawalFees;
  lockupCheck: LockupCheckResult;
  riskChecks: RiskCheckResult[];
}

export interface DepositFees {
  platformFee: number;
  gasFee: number;
  slippageFee: number;
  totalFees: number;
}

export interface WithdrawalFees {
  platformFee: number;
  earlyWithdrawalPenalty: number;
  gasFee: number;
  performanceFee: number;
  totalFees: number;
}

export interface LockupCheckResult {
  hasLockup: boolean;
  lockupEnd: number;
  remainingTime: number;
  penaltyRate: number;
  canWithdraw: boolean;
  reason?: string;
}

export interface RiskCheckResult {
  checkType: 'amount_limit' | 'frequency_limit' | 'daily_limit' | 'vault_capacity' | 'liquidity_check' | 'user_verification';
  passed: boolean;
  message: string;
  details?: Record<string, any>;
}

export interface TransactionLimits {
  minDeposit: number;
  maxDeposit: number;
  maxDailyDeposits: number;
  maxDailyWithdrawals: number;
  maxWithdrawalPercentage: number; // Max % of vault that can be withdrawn at once
  cooldownPeriod: number; // Hours between transactions
}

export interface LiquidityPool {
  available: number;
  reserved: number;
  utilizationRate: number;
  rebalanceThreshold: number;
  emergencyReserve: number;
}

export interface UserTransactionHistory {
  user: PublicKey;
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  totalDeposited: number;
  totalWithdrawn: number;
  lastTransactionTime: number;
  riskScore: number;
}

export interface CircuitBreaker {
  type: 'daily_volume' | 'single_transaction' | 'vault_drain' | 'price_deviation' | 'emergency_pause';
  threshold: number;
  currentValue: number;
  triggered: boolean;
  triggeredAt?: number;
  autoReset: boolean;
  resetAfter: number; // Hours
}

export class SecureDepositWithdrawalSystem {
  private connection: Connection;
  private program: Program | null = null;
  private depositRequests = new Map<string, DepositRequest>();
  private withdrawalRequests = new Map<string, WithdrawalRequest>();
  private userHistory = new Map<string, UserTransactionHistory>();
  private liquidityPool: LiquidityPool;
  private circuitBreakers = new Map<string, CircuitBreaker>();
  private transactionLimits: TransactionLimits;
  private processingQueue: string[] = [];
  private isProcessing = false;

  constructor(connection: Connection, limits: Partial<TransactionLimits> = {}) {
    this.connection = connection;
    this.transactionLimits = {
      minDeposit: 0.1, // 0.1 SOL
      maxDeposit: 10000, // 10k SOL
      maxDailyDeposits: 50000, // 50k SOL
      maxDailyWithdrawals: 25000, // 25k SOL
      maxWithdrawalPercentage: 0.1, // 10% of vault
      cooldownPeriod: 1, // 1 hour
      ...limits
    };

    this.liquidityPool = {
      available: 100000,
      reserved: 10000,
      utilizationRate: 0,
      rebalanceThreshold: 0.8,
      emergencyReserve: 5000
    };

    this.initializeCircuitBreakers();
    this.startProcessingQueue();
    this.startLiquidityMonitoring();
  }

  async initialize(provider: AnchorProvider): Promise<void> {
    this.program = provider.wallet ? new Program({} as any, provider.wallet.publicKey, provider) : null;
  }

  // Submit deposit request
  async submitDeposit(
    user: PublicKey,
    vaultId: string,
    amount: number,
    slippageTolerance: number = 0.005, // 0.5%
    deadline?: number
  ): Promise<string> {
    try {
      const requestId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
      
      // Perform pre-deposit validations
      await this.validateDepositRequest(user, vaultId, amount);

      // Get current share price
      const sharePrice = await this.getCurrentSharePrice(vaultId);
      const expectedShares = amount / sharePrice;

      // Calculate fees
      const fees = await this.calculateDepositFees(amount, vaultId);

      // Perform risk checks
      const riskChecks = await this.performDepositRiskChecks(user, vaultId, amount);

      const depositRequest: DepositRequest = {
        id: requestId,
        user,
        vaultId,
        amount,
        sharePrice,
        expectedShares,
        slippageTolerance,
        deadline: deadline || Date.now() + (60 * 60 * 1000), // 1 hour default
        status: 'pending',
        submittedAt: Date.now(),
        fees,
        riskChecks
      };

      // Check if all risk checks passed
      const riskChecksPassed = riskChecks.every(check => check.passed);
      if (!riskChecksPassed) {
        depositRequest.status = 'failed';
        const failedChecks = riskChecks.filter(check => !check.passed);
        throw new Error(`Risk checks failed: ${failedChecks.map(c => c.message).join(', ')}`);
      }

      this.depositRequests.set(requestId, depositRequest);
      this.addToProcessingQueue(requestId, 'deposit');

      console.log(`💰 Deposit request submitted: ${requestId}`);
      console.log(`   User: ${user.toString()}`);
      console.log(`   Amount: ${amount} SOL`);
      console.log(`   Expected shares: ${expectedShares.toFixed(4)}`);

      return requestId;
    } catch (error) {
      console.error('Failed to submit deposit:', error);
      throw error;
    }
  }

  // Submit withdrawal request  
  async submitWithdrawal(
    user: PublicKey,
    vaultId: string,
    shares: number,
    slippageTolerance: number = 0.005,
    deadline?: number
  ): Promise<string> {
    try {
      const requestId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
      
      // Perform pre-withdrawal validations
      await this.validateWithdrawalRequest(user, vaultId, shares);

      // Get current share price
      const sharePrice = await this.getCurrentSharePrice(vaultId);
      const expectedAmount = shares * sharePrice;

      // Check lockup status
      const lockupCheck = await this.checkLockupStatus(user, vaultId);

      // Calculate fees
      const fees = await this.calculateWithdrawalFees(expectedAmount, vaultId, lockupCheck);

      // Perform risk checks
      const riskChecks = await this.performWithdrawalRiskChecks(user, vaultId, shares);

      const withdrawalRequest: WithdrawalRequest = {
        id: requestId,
        user,
        vaultId,
        shares,
        expectedAmount,
        sharePrice,
        slippageTolerance,
        deadline: deadline || Date.now() + (60 * 60 * 1000),
        status: 'pending',
        submittedAt: Date.now(),
        fees,
        lockupCheck,
        riskChecks
      };

      // Check lockup restrictions
      if (!lockupCheck.canWithdraw) {
        withdrawalRequest.status = 'failed';
        throw new Error(`Withdrawal blocked: ${lockupCheck.reason}`);
      }

      // Check if all risk checks passed
      const riskChecksPassed = riskChecks.every(check => check.passed);
      if (!riskChecksPassed) {
        withdrawalRequest.status = 'failed';
        const failedChecks = riskChecks.filter(check => !check.passed);
        throw new Error(`Risk checks failed: ${failedChecks.map(c => c.message).join(', ')}`);
      }

      this.withdrawalRequests.set(requestId, withdrawalRequest);
      this.addToProcessingQueue(requestId, 'withdrawal');

      console.log(`💸 Withdrawal request submitted: ${requestId}`);
      console.log(`   User: ${user.toString()}`);
      console.log(`   Shares: ${shares}`);
      console.log(`   Expected amount: ${expectedAmount} SOL`);

      return requestId;
    } catch (error) {
      console.error('Failed to submit withdrawal:', error);
      throw error;
    }
  }

  private async validateDepositRequest(user: PublicKey, vaultId: string, amount: number): Promise<void> {
    // Check circuit breakers
    this.checkCircuitBreakers();

    // Check amount limits
    if (amount < this.transactionLimits.minDeposit) {
      throw new Error(`Deposit amount below minimum: ${this.transactionLimits.minDeposit} SOL`);
    }

    if (amount > this.transactionLimits.maxDeposit) {
      throw new Error(`Deposit amount exceeds maximum: ${this.transactionLimits.maxDeposit} SOL`);
    }

    // Check daily limits
    const userHistory = this.getUserHistory(user);
    const todayDeposits = this.calculateTodayDeposits(userHistory);
    
    if (todayDeposits + amount > this.transactionLimits.maxDailyDeposits) {
      throw new Error('Daily deposit limit exceeded');
    }

    // Check cooldown period
    if (userHistory.lastTransactionTime > 0) {
      const timeSinceLastTx = Date.now() - userHistory.lastTransactionTime;
      const cooldownMs = this.transactionLimits.cooldownPeriod * 60 * 60 * 1000;
      
      if (timeSinceLastTx < cooldownMs) {
        const remainingCooldown = (cooldownMs - timeSinceLastTx) / (60 * 1000);
        throw new Error(`Cooldown active. Can transact in ${remainingCooldown.toFixed(0)} minutes`);
      }
    }

    // Check vault capacity
    const vaultCapacity = await this.getVaultCapacity(vaultId);
    if (amount > vaultCapacity.available) {
      throw new Error('Vault at maximum capacity');
    }
  }

  private async validateWithdrawalRequest(user: PublicKey, vaultId: string, shares: number): Promise<void> {
    // Check circuit breakers
    this.checkCircuitBreakers();

    // Check user balance
    const userShares = await this.getUserShares(user, vaultId);
    if (shares > userShares) {
      throw new Error('Insufficient shares');
    }

    // Check vault withdrawal limits
    const vaultTotalShares = await this.getVaultTotalShares(vaultId);
    const withdrawalPercentage = shares / vaultTotalShares;
    
    if (withdrawalPercentage > this.transactionLimits.maxWithdrawalPercentage) {
      throw new Error(`Withdrawal exceeds maximum percentage: ${this.transactionLimits.maxWithdrawalPercentage * 100}%`);
    }

    // Check liquidity availability
    const withdrawalAmount = shares * await this.getCurrentSharePrice(vaultId);
    if (withdrawalAmount > this.liquidityPool.available) {
      throw new Error('Insufficient liquidity available');
    }

    // Check daily limits
    const userHistory = this.getUserHistory(user);
    const todayWithdrawals = this.calculateTodayWithdrawals(userHistory);
    
    if (todayWithdrawals + withdrawalAmount > this.transactionLimits.maxDailyWithdrawals) {
      throw new Error('Daily withdrawal limit exceeded');
    }
  }

  private async performDepositRiskChecks(user: PublicKey, vaultId: string, amount: number): Promise<RiskCheckResult[]> {
    const checks: RiskCheckResult[] = [];

    // Amount limit check
    checks.push({
      checkType: 'amount_limit',
      passed: amount >= this.transactionLimits.minDeposit && amount <= this.transactionLimits.maxDeposit,
      message: `Amount within limits (${this.transactionLimits.minDeposit}-${this.transactionLimits.maxDeposit} SOL)`
    });

    // Frequency check
    const userHistory = this.getUserHistory(user);
    const recentTxCount = this.getRecentTransactionCount(userHistory, 60); // Last hour
    checks.push({
      checkType: 'frequency_limit',
      passed: recentTxCount < 10, // Max 10 transactions per hour
      message: `Transaction frequency check (${recentTxCount}/10 per hour)`
    });

    // Vault capacity check
    const vaultCapacity = await this.getVaultCapacity(vaultId);
    checks.push({
      checkType: 'vault_capacity',
      passed: amount <= vaultCapacity.available,
      message: `Vault capacity check (${vaultCapacity.available} SOL available)`
    });

    // Daily limit check
    const todayDeposits = this.calculateTodayDeposits(userHistory);
    checks.push({
      checkType: 'daily_limit',
      passed: todayDeposits + amount <= this.transactionLimits.maxDailyDeposits,
      message: `Daily deposit limit check (${todayDeposits + amount}/${this.transactionLimits.maxDailyDeposits} SOL)`
    });

    return checks;
  }

  private async performWithdrawalRiskChecks(user: PublicKey, vaultId: string, shares: number): Promise<RiskCheckResult[]> {
    const checks: RiskCheckResult[] = [];

    // Liquidity check
    const withdrawalAmount = shares * await this.getCurrentSharePrice(vaultId);
    checks.push({
      checkType: 'liquidity_check',
      passed: withdrawalAmount <= this.liquidityPool.available,
      message: `Liquidity availability check (${withdrawalAmount}/${this.liquidityPool.available} SOL)`
    });

    // Vault drain protection
    const vaultTotalShares = await this.getVaultTotalShares(vaultId);
    const withdrawalPercentage = shares / vaultTotalShares;
    checks.push({
      checkType: 'amount_limit',
      passed: withdrawalPercentage <= this.transactionLimits.maxWithdrawalPercentage,
      message: `Vault drain protection (${(withdrawalPercentage * 100).toFixed(2)}%/${this.transactionLimits.maxWithdrawalPercentage * 100}%)`
    });

    // Daily limit check
    const userHistory = this.getUserHistory(user);
    const todayWithdrawals = this.calculateTodayWithdrawals(userHistory);
    checks.push({
      checkType: 'daily_limit',
      passed: todayWithdrawals + withdrawalAmount <= this.transactionLimits.maxDailyWithdrawals,
      message: `Daily withdrawal limit check (${todayWithdrawals + withdrawalAmount}/${this.transactionLimits.maxDailyWithdrawals} SOL)`
    });

    return checks;
  }

  private async checkLockupStatus(user: PublicKey, vaultId: string): Promise<LockupCheckResult> {
    // Get user's deposit history to check lockup
    const userHistory = this.getUserHistory(user);
    const deposits = userHistory.deposits.filter(d => d.vaultId === vaultId && d.status === 'completed');
    
    if (deposits.length === 0) {
      return {
        hasLockup: false,
        lockupEnd: 0,
        remainingTime: 0,
        penaltyRate: 0,
        canWithdraw: true
      };
    }

    // Find the most recent deposit to check lockup
    const latestDeposit = deposits.reduce((latest, deposit) => 
      deposit.processedAt! > latest.processedAt! ? deposit : latest
    );

    // Get vault lockup period (in production, get from smart contract)
    const vaultLockupHours = 168; // 7 days default
    const lockupEnd = latestDeposit.processedAt! + (vaultLockupHours * 60 * 60 * 1000);
    const now = Date.now();
    const remainingTime = Math.max(0, lockupEnd - now);
    
    const hasLockup = remainingTime > 0;
    const penaltyRate = hasLockup ? 0.05 : 0; // 5% early withdrawal penalty

    return {
      hasLockup,
      lockupEnd,
      remainingTime,
      penaltyRate,
      canWithdraw: true, // Allow withdrawal with penalty
      reason: hasLockup ? `Lockup period active for ${Math.ceil(remainingTime / (60 * 60 * 1000))} hours` : undefined
    };
  }

  private async calculateDepositFees(amount: number, vaultId: string): Promise<DepositFees> {
    const platformFeeRate = 0.001; // 0.1%
    const platformFee = amount * platformFeeRate;
    const gasFee = 0.001; // Fixed gas fee
    const slippageFee = 0; // No slippage fee for deposits
    
    return {
      platformFee,
      gasFee,
      slippageFee,
      totalFees: platformFee + gasFee + slippageFee
    };
  }

  private async calculateWithdrawalFees(amount: number, vaultId: string, lockupCheck: LockupCheckResult): Promise<WithdrawalFees> {
    const platformFeeRate = 0.002; // 0.2%
    const performanceFeeRate = 0.20; // 20% of gains
    
    const platformFee = amount * platformFeeRate;
    const earlyWithdrawalPenalty = lockupCheck.hasLockup ? amount * lockupCheck.penaltyRate : 0;
    const gasFee = 0.002; // Fixed gas fee
    
    // Calculate performance fee (simplified - based on gains)
    const performanceFee = amount * 0.05 * performanceFeeRate; // Assume 5% gain
    
    return {
      platformFee,
      earlyWithdrawalPenalty,
      gasFee,
      performanceFee,
      totalFees: platformFee + earlyWithdrawalPenalty + gasFee + performanceFee
    };
  }

  // Process deposit
  private async processDeposit(requestId: string): Promise<void> {
    const request = this.depositRequests.get(requestId);
    if (!request) {
      throw new Error('Deposit request not found');
    }

    try {
      request.status = 'processing';
      console.log(`🔄 Processing deposit: ${requestId}`);

      // Check deadline
      if (Date.now() > request.deadline) {
        request.status = 'failed';
        throw new Error('Deposit deadline exceeded');
      }

      // Get current share price
      const currentSharePrice = await this.getCurrentSharePrice(request.vaultId);
      
      // Check slippage
      const priceDeviation = Math.abs(currentSharePrice - request.sharePrice) / request.sharePrice;
      if (priceDeviation > request.slippageTolerance) {
        request.status = 'failed';
        throw new Error(`Slippage exceeded tolerance: ${(priceDeviation * 100).toFixed(2)}%`);
      }

      // Reserve liquidity
      this.liquidityPool.reserved += request.amount;
      this.liquidityPool.available -= request.amount;

      // Execute deposit transaction
      const actualShares = request.amount / currentSharePrice;
      const transactionSignature = await this.executeDepositTransaction(request, actualShares);

      // Update request
      request.status = 'completed';
      request.processedAt = Date.now();
      request.transactionSignature = transactionSignature;
      request.actualShares = actualShares;
      request.actualSharePrice = currentSharePrice;

      // Update user history
      this.updateUserHistory(request.user, 'deposit', request);

      // Update liquidity pool
      this.liquidityPool.reserved -= request.amount;
      this.updateUtilizationRate();

      console.log(`✅ Deposit completed: ${requestId}`);
      console.log(`   Shares issued: ${actualShares.toFixed(4)}`);
      console.log(`   Share price: ${currentSharePrice.toFixed(6)}`);

    } catch (error) {
      request.status = 'failed';
      
      // Release reserved liquidity
      if (this.liquidityPool.reserved >= request.amount) {
        this.liquidityPool.reserved -= request.amount;
        this.liquidityPool.available += request.amount;
      }
      
      console.error(`❌ Deposit failed: ${requestId}`, error);
      throw error;
    }
  }

  // Process withdrawal
  private async processWithdrawal(requestId: string): Promise<void> {
    const request = this.withdrawalRequests.get(requestId);
    if (!request) {
      throw new Error('Withdrawal request not found');
    }

    try {
      request.status = 'processing';
      console.log(`🔄 Processing withdrawal: ${requestId}`);

      // Check deadline
      if (Date.now() > request.deadline) {
        request.status = 'failed';
        throw new Error('Withdrawal deadline exceeded');
      }

      // Get current share price
      const currentSharePrice = await this.getCurrentSharePrice(request.vaultId);
      
      // Check slippage
      const priceDeviation = Math.abs(currentSharePrice - request.sharePrice) / request.sharePrice;
      if (priceDeviation > request.slippageTolerance) {
        request.status = 'failed';
        throw new Error(`Slippage exceeded tolerance: ${(priceDeviation * 100).toFixed(2)}%`);
      }

      // Calculate actual withdrawal amount
      const actualAmount = request.shares * currentSharePrice;
      const finalAmount = actualAmount - request.fees.totalFees;

      // Reserve liquidity
      if (finalAmount > this.liquidityPool.available) {
        request.status = 'failed';
        throw new Error('Insufficient liquidity');
      }

      this.liquidityPool.reserved += finalAmount;
      this.liquidityPool.available -= finalAmount;

      // Execute withdrawal transaction
      const transactionSignature = await this.executeWithdrawalTransaction(request, finalAmount);

      // Update request
      request.status = 'completed';
      request.processedAt = Date.now();
      request.transactionSignature = transactionSignature;
      request.actualAmount = finalAmount;
      request.actualSharePrice = currentSharePrice;

      // Update user history
      this.updateUserHistory(request.user, 'withdrawal', request);

      // Update liquidity pool
      this.liquidityPool.reserved -= finalAmount;
      this.updateUtilizationRate();

      console.log(`✅ Withdrawal completed: ${requestId}`);
      console.log(`   Amount withdrawn: ${finalAmount.toFixed(4)} SOL`);
      console.log(`   Share price: ${currentSharePrice.toFixed(6)}`);

    } catch (error) {
      request.status = 'failed';
      
      console.error(`❌ Withdrawal failed: ${requestId}`, error);
      throw error;
    }
  }

  private async executeDepositTransaction(request: DepositRequest, shares: number): Promise<string> {
    // In production, execute actual blockchain transaction
    console.log(`📝 Executing deposit transaction for ${request.amount} SOL`);
    await new Promise(resolve => setTimeout(resolve, 2000)); // Simulate transaction time
    return `deposit_tx_${Date.now()}`;
  }

  private async executeWithdrawalTransaction(request: WithdrawalRequest, amount: number): Promise<string> {
    // In production, execute actual blockchain transaction
    console.log(`📝 Executing withdrawal transaction for ${amount} SOL`);
    await new Promise(resolve => setTimeout(resolve, 2000)); // Simulate transaction time
    return `withdrawal_tx_${Date.now()}`;
  }

  // Helper methods
  private async getCurrentSharePrice(vaultId: string): Promise<number> {
    // In production, get from smart contract
    return 1.05 + (Math.random() - 0.5) * 0.02; // Simulate price movement
  }

  private async getVaultCapacity(vaultId: string): Promise<{ available: number; total: number }> {
    return { available: 50000, total: 100000 }; // Mock capacity
  }

  private async getUserShares(user: PublicKey, vaultId: string): Promise<number> {
    // In production, get from smart contract
    return 1000; // Mock user shares
  }

  private async getVaultTotalShares(vaultId: string): Promise<number> {
    return 100000; // Mock total shares
  }

  private getUserHistory(user: PublicKey): UserTransactionHistory {
    const userKey = user.toString();
    if (!this.userHistory.has(userKey)) {
      this.userHistory.set(userKey, {
        user,
        deposits: [],
        withdrawals: [],
        totalDeposited: 0,
        totalWithdrawn: 0,
        lastTransactionTime: 0,
        riskScore: 0
      });
    }
    return this.userHistory.get(userKey)!;
  }

  private updateUserHistory(user: PublicKey, type: 'deposit' | 'withdrawal', request: DepositRequest | WithdrawalRequest): void {
    const history = this.getUserHistory(user);
    
    if (type === 'deposit') {
      const deposit = request as DepositRequest;
      history.deposits.push(deposit);
      history.totalDeposited += deposit.amount;
    } else {
      const withdrawal = request as WithdrawalRequest;
      history.withdrawals.push(withdrawal);
      history.totalWithdrawn += withdrawal.actualAmount || 0;
    }
    
    history.lastTransactionTime = Date.now();
  }

  private calculateTodayDeposits(history: UserTransactionHistory): number {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayTimestamp = today.getTime();
    
    return history.deposits
      .filter(d => d.submittedAt >= todayTimestamp)
      .reduce((sum, d) => sum + d.amount, 0);
  }

  private calculateTodayWithdrawals(history: UserTransactionHistory): number {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayTimestamp = today.getTime();
    
    return history.withdrawals
      .filter(w => w.submittedAt >= todayTimestamp)
      .reduce((sum, w) => sum + (w.actualAmount || w.expectedAmount), 0);
  }

  private getRecentTransactionCount(history: UserTransactionHistory, minutes: number): number {
    const cutoff = Date.now() - (minutes * 60 * 1000);
    const recentDeposits = history.deposits.filter(d => d.submittedAt >= cutoff).length;
    const recentWithdrawals = history.withdrawals.filter(w => w.submittedAt >= cutoff).length;
    return recentDeposits + recentWithdrawals;
  }

  private initializeCircuitBreakers(): void {
    const breakers: Array<[string, CircuitBreaker]> = [
      ['daily_volume', {
        type: 'daily_volume',
        threshold: 100000, // 100k SOL daily volume
        currentValue: 0,
        triggered: false,
        autoReset: true,
        resetAfter: 24
      }],
      ['single_transaction', {
        type: 'single_transaction',
        threshold: 10000, // 10k SOL single transaction
        currentValue: 0,
        triggered: false,
        autoReset: true,
        resetAfter: 1
      }],
      ['vault_drain', {
        type: 'vault_drain',
        threshold: 0.5, // 50% of vault drained
        currentValue: 0,
        triggered: false,
        autoReset: false,
        resetAfter: 0
      }]
    ];

    breakers.forEach(([key, breaker]) => {
      this.circuitBreakers.set(key, breaker);
    });
  }

  private checkCircuitBreakers(): void {
    for (const [key, breaker] of this.circuitBreakers.entries()) {
      if (breaker.triggered) {
        const hoursTriggered = (Date.now() - (breaker.triggeredAt || 0)) / (60 * 60 * 1000);
        
        if (breaker.autoReset && hoursTriggered >= breaker.resetAfter) {
          breaker.triggered = false;
          breaker.currentValue = 0;
          console.log(`🔄 Circuit breaker reset: ${key}`);
        } else {
          throw new Error(`Circuit breaker active: ${key}`);
        }
      }
    }
  }

  private updateUtilizationRate(): void {
    const totalLiquidity = this.liquidityPool.available + this.liquidityPool.reserved;
    this.liquidityPool.utilizationRate = this.liquidityPool.reserved / totalLiquidity;
  }

  private addToProcessingQueue(requestId: string, type: 'deposit' | 'withdrawal'): void {
    this.processingQueue.push(`${type}:${requestId}`);
  }

  private startProcessingQueue(): void {
    setInterval(async () => {
      if (this.isProcessing || this.processingQueue.length === 0) return;

      this.isProcessing = true;
      const item = this.processingQueue.shift();
      
      if (item) {
        const [type, requestId] = item.split(':');
        
        try {
          if (type === 'deposit') {
            await this.processDeposit(requestId);
          } else if (type === 'withdrawal') {
            await this.processWithdrawal(requestId);
          }
        } catch (error) {
          console.error(`Failed to process ${type} ${requestId}:`, error);
        }
      }
      
      this.isProcessing = false;
    }, 5000); // Process queue every 5 seconds
  }

  private startLiquidityMonitoring(): void {
    setInterval(() => {
      this.updateUtilizationRate();
      
      // Check if rebalancing needed
      if (this.liquidityPool.utilizationRate > this.liquidityPool.rebalanceThreshold) {
        console.log(`⚠️ High liquidity utilization: ${(this.liquidityPool.utilizationRate * 100).toFixed(1)}%`);
        // In production, trigger liquidity rebalancing
      }
      
      // Check emergency reserve
      if (this.liquidityPool.available < this.liquidityPool.emergencyReserve) {
        console.log(`🚨 Emergency reserve triggered: ${this.liquidityPool.available} SOL remaining`);
        // In production, pause withdrawals or trigger emergency funding
      }
    }, 30000); // Check every 30 seconds
  }

  // Public getters
  getDepositRequest(requestId: string): DepositRequest | null {
    return this.depositRequests.get(requestId) || null;
  }

  getWithdrawalRequest(requestId: string): WithdrawalRequest | null {
    return this.withdrawalRequests.get(requestId) || null;
  }

  getUserTransactionHistory(user: PublicKey): UserTransactionHistory {
    return this.getUserHistory(user);
  }

  getLiquidityStatus(): LiquidityPool {
    return { ...this.liquidityPool };
  }

  getCircuitBreakerStatus(): Map<string, CircuitBreaker> {
    return new Map(this.circuitBreakers);
  }

  getTransactionLimits(): TransactionLimits {
    return { ...this.transactionLimits };
  }
}

export default SecureDepositWithdrawalSystem;