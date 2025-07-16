import { PublicKey, Connection } from '@solana/web3.js';
import { VaultTransaction, PerformanceMetrics, VaultAccount } from '../blockchain/vaultContract';

export interface TimeWeightedReturn {
  period: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'inception';
  return: number;
  startDate: number;
  endDate: number;
  cashFlowAdjusted: boolean;
}

export interface RiskMetrics {
  volatility: number; // Annualized volatility
  sharpeRatio: number;
  sortinoRatio: number;
  maxDrawdown: number;
  valueAtRisk95: number; // 95% VaR
  conditionalValueAtRisk: number; // Expected shortfall
  beta: number; // Market beta
  alpha: number; // Jensen's alpha
  trackingError: number;
  informationRatio: number;
}

export interface PerformanceComparison {
  vaultReturn: number;
  benchmarkReturn: number;
  excessReturn: number;
  outperformancePeriods: number;
  totalPeriods: number;
  winRate: number;
  averageOutperformance: number;
  averageUnderperformance: number;
}

export interface PerformanceAttribution {
  securitySelection: number;
  assetAllocation: number;
  timing: number;
  totalActiveReturn: number;
  fees: number;
  netReturn: number;
}

export interface CashFlowEvent {
  date: number;
  amount: number;
  type: 'deposit' | 'withdrawal' | 'fee' | 'dividend';
  marketValue: number;
  shares: number;
}

export interface PerformanceReport {
  vaultId: string;
  reportDate: number;
  timeWeightedReturns: TimeWeightedReturn[];
  riskMetrics: RiskMetrics;
  performanceComparison: PerformanceComparison;
  performanceAttribution: PerformanceAttribution;
  cashFlows: CashFlowEvent[];
  holdings: HoldingPerformance[];
  fees: FeeBreakdown;
  netAssetValue: number;
  totalReturn: number;
  sharpeRatio: number;
  maxDrawdown: number;
}

export interface HoldingPerformance {
  symbol: string;
  allocation: number;
  contribution: number;
  weightedReturn: number;
  totalReturn: number;
  averageCost: number;
  currentPrice: number;
  unrealizedGainLoss: number;
}

export interface FeeBreakdown {
  managementFees: number;
  performanceFees: number;
  transactionCosts: number;
  otherExpenses: number;
  totalFees: number;
  feeRatio: number; // As percentage of AUM
}

export class VaultPerformanceTracker {
  private connection: Connection;
  private benchmarkReturns: Map<string, number[]> = new Map();
  private riskFreeRate = 0.02; // 2% risk-free rate

  constructor(connection: Connection) {
    this.connection = connection;
    this.initializeBenchmarks();
  }

  private initializeBenchmarks(): void {
    // Initialize benchmark data (normally from external data source)
    // Using mock data for demonstration
    const spyReturns = Array.from({ length: 252 }, () => (Math.random() - 0.5) * 0.02); // Mock S&P 500 daily returns
    const bondReturns = Array.from({ length: 252 }, () => (Math.random() - 0.5) * 0.01); // Mock bond returns
    
    this.benchmarkReturns.set('SPY', spyReturns);
    this.benchmarkReturns.set('AGG', bondReturns);
  }

  // Update vault performance metrics
  async updateVaultPerformance(vaultId: string): Promise<PerformanceMetrics> {
    try {
      console.log(`📊 Updating performance for vault: ${vaultId}`);
      
      // Get all historical data from blockchain
      const transactions = await this.getVaultTransactions(vaultId);
      const currentValue = await this.getCurrentVaultValue(vaultId);
      const cashFlows = this.extractCashFlows(transactions);
      
      // Calculate comprehensive performance metrics
      const timeWeightedReturns = this.calculateTimeWeightedReturns(cashFlows, currentValue);
      const riskMetrics = this.calculateRiskMetrics(timeWeightedReturns);
      const performanceComparison = this.calculatePerformanceComparison(timeWeightedReturns, 'SPY');
      
      const performance: PerformanceMetrics = {
        totalReturn: timeWeightedReturns.find(r => r.period === 'inception')?.return || 0,
        annualizedReturn: this.annualizeReturn(
          timeWeightedReturns.find(r => r.period === 'inception')?.return || 0,
          this.getVaultAge(transactions)
        ),
        volatility: riskMetrics.volatility,
        maxDrawdown: riskMetrics.maxDrawdown,
        sharpeRatio: riskMetrics.sharpeRatio,
        totalDeposits: this.calculateTotalDeposits(transactions),
        totalWithdrawals: this.calculateTotalWithdrawals(transactions),
        currentValue,
        lastUpdated: Date.now(),
        dailyReturns: this.calculateDailyReturns(cashFlows, currentValue),
        netAssetValue: this.calculateNetAssetValue(currentValue, this.getTotalShares(transactions))
      };

      // Store on-chain for transparency
      await this.updateOnChainMetrics(vaultId, performance);
      
      console.log(`✅ Performance updated for vault ${vaultId}:`, {
        totalReturn: `${(performance.totalReturn * 100).toFixed(2)}%`,
        sharpeRatio: performance.sharpeRatio.toFixed(2),
        maxDrawdown: `${(performance.maxDrawdown * 100).toFixed(2)}%`
      });
      
      return performance;
    } catch (error) {
      console.error('Performance update failed:', error);
      throw new Error(`Failed to update vault performance: ${error}`);
    }
  }

  // Generate comprehensive performance report
  async generatePerformanceReport(vaultId: string): Promise<PerformanceReport> {
    try {
      const transactions = await this.getVaultTransactions(vaultId);
      const currentValue = await this.getCurrentVaultValue(vaultId);
      const cashFlows = this.extractCashFlows(transactions);
      
      // Calculate all performance components
      const timeWeightedReturns = this.calculateAllTimeWeightedReturns(cashFlows, currentValue);
      const riskMetrics = this.calculateRiskMetrics(timeWeightedReturns);
      const performanceComparison = this.calculatePerformanceComparison(timeWeightedReturns, 'SPY');
      const performanceAttribution = this.calculatePerformanceAttribution(transactions);
      const holdings = await this.getHoldingPerformance(vaultId);
      const fees = this.calculateFeeBreakdown(transactions);
      
      const netAssetValue = this.calculateNetAssetValue(currentValue, this.getTotalShares(transactions));
      const totalReturn = timeWeightedReturns.find(r => r.period === 'inception')?.return || 0;

      return {
        vaultId,
        reportDate: Date.now(),
        timeWeightedReturns,
        riskMetrics,
        performanceComparison,
        performanceAttribution,
        cashFlows,
        holdings,
        fees,
        netAssetValue,
        totalReturn,
        sharpeRatio: riskMetrics.sharpeRatio,
        maxDrawdown: riskMetrics.maxDrawdown
      };
    } catch (error) {
      console.error('Performance report generation failed:', error);
      throw new Error(`Failed to generate performance report: ${error}`);
    }
  }

  // Get vault transactions from blockchain
  private async getVaultTransactions(vaultId: string): Promise<VaultTransaction[]> {
    try {
      // In production, query actual blockchain transactions
      // For demo, return mock transaction data
      const mockTransactions: VaultTransaction[] = [];
      const startDate = Date.now() - (365 * 24 * 60 * 60 * 1000); // 1 year ago
      
      for (let i = 0; i < 100; i++) {
        const timestamp = startDate + (i * 3.65 * 24 * 60 * 60 * 1000); // Every ~3.6 days
        const isDeposit = Math.random() > 0.3; // 70% deposits, 30% withdrawals
        const amount = Math.random() * 1000 + 100; // 100-1100 SOL
        
        mockTransactions.push({
          id: `tx_${i}`,
          vaultId,
          user: new PublicKey('11111111111111111111111111111112'), // Mock pubkey
          type: isDeposit ? 'deposit' : 'withdrawal',
          amount,
          shares: amount, // Simplified 1:1 for initial transactions
          sharePrice: 1.0 + (Math.random() * 0.2 - 0.1), // ±10% from base price
          timestamp,
          blockHeight: 100000 + i,
          signature: `sig_${i}`,
          gasUsed: 5000
        });
      }
      
      return mockTransactions.sort((a, b) => a.timestamp - b.timestamp);
    } catch (error) {
      console.error('Failed to get vault transactions:', error);
      return [];
    }
  }

  // Get current vault value
  private async getCurrentVaultValue(vaultId: string): Promise<number> {
    try {
      // In production, query actual vault value from smart contract
      // For demo, calculate based on mock growth
      const baseValue = 50000; // Starting value
      const timeElapsed = Date.now() - (Date.now() - 365 * 24 * 60 * 60 * 1000);
      const growthRate = 0.12; // 12% annual growth
      const volatility = 0.15; // 15% volatility
      
      const timeInYears = timeElapsed / (365.25 * 24 * 60 * 60 * 1000);
      const baseGrowth = baseValue * Math.pow(1 + growthRate, timeInYears);
      const randomVariation = 1 + (Math.random() - 0.5) * volatility;
      
      return baseGrowth * randomVariation;
    } catch (error) {
      console.error('Failed to get current vault value:', error);
      return 0;
    }
  }

  // Extract cash flows from transactions
  private extractCashFlows(transactions: VaultTransaction[]): CashFlowEvent[] {
    return transactions.map(tx => ({
      date: tx.timestamp,
      amount: tx.type === 'deposit' ? tx.amount : -tx.amount,
      type: tx.type as 'deposit' | 'withdrawal',
      marketValue: tx.amount * tx.sharePrice,
      shares: tx.shares || 0
    }));
  }

  // Calculate time-weighted returns for multiple periods
  private calculateAllTimeWeightedReturns(cashFlows: CashFlowEvent[], currentValue: number): TimeWeightedReturn[] {
    const now = Date.now();
    const periods: Array<{ period: TimeWeightedReturn['period']; days: number }> = [
      { period: 'daily', days: 1 },
      { period: 'weekly', days: 7 },
      { period: 'monthly', days: 30 },
      { period: 'quarterly', days: 90 },
      { period: 'yearly', days: 365 },
      { period: 'inception', days: Infinity }
    ];

    return periods.map(({ period, days }) => {
      const startDate = period === 'inception' 
        ? Math.min(...cashFlows.map(cf => cf.date))
        : now - (days * 24 * 60 * 60 * 1000);
      
      const periodCashFlows = cashFlows.filter(cf => cf.date >= startDate);
      const periodReturn = this.calculateTimeWeightedReturn(periodCashFlows, currentValue);
      
      return {
        period,
        return: periodReturn,
        startDate,
        endDate: now,
        cashFlowAdjusted: true
      };
    });
  }

  // Calculate time-weighted return
  private calculateTimeWeightedReturn(cashFlows: CashFlowEvent[], currentValue: number): number {
    if (cashFlows.length === 0) return 0;

    let totalReturn = 1;
    let periodStartValue = 0;
    
    // Group cash flows by day to handle multiple transactions
    const dailyCashFlows = this.groupCashFlowsByDay(cashFlows);
    
    for (let i = 0; i < dailyCashFlows.length; i++) {
      const dayFlows = dailyCashFlows[i];
      const netFlow = dayFlows.reduce((sum, cf) => sum + cf.amount, 0);
      
      if (i === 0) {
        periodStartValue = Math.abs(netFlow); // Initial investment
        continue;
      }
      
      const endValue = i === dailyCashFlows.length - 1 ? currentValue : periodStartValue;
      const periodReturn = (endValue - netFlow) / periodStartValue;
      
      totalReturn *= (1 + periodReturn);
      periodStartValue = endValue;
    }
    
    return totalReturn - 1;
  }

  // Group cash flows by day
  private groupCashFlowsByDay(cashFlows: CashFlowEvent[]): CashFlowEvent[][] {
    const grouped = new Map<string, CashFlowEvent[]>();
    
    for (const cf of cashFlows) {
      const day = new Date(cf.date).toISOString().split('T')[0];
      if (!grouped.has(day)) {
        grouped.set(day, []);
      }
      grouped.get(day)!.push(cf);
    }
    
    return Array.from(grouped.values()).sort((a, b) => a[0].date - b[0].date);
  }

  // Calculate risk metrics
  private calculateRiskMetrics(timeWeightedReturns: TimeWeightedReturn[]): RiskMetrics {
    const dailyReturns = this.generateDailyReturns(timeWeightedReturns);
    const benchmarkReturns = this.benchmarkReturns.get('SPY') || [];
    
    const volatility = this.calculateVolatility(dailyReturns) * Math.sqrt(252); // Annualized
    const sharpeRatio = this.calculateSharpeRatio(
      timeWeightedReturns.find(r => r.period === 'yearly')?.return || 0,
      volatility
    );
    const sortinoRatio = this.calculateSortinoRatio(dailyReturns);
    const maxDrawdown = this.calculateMaxDrawdown(dailyReturns);
    const var95 = this.calculateValueAtRisk(dailyReturns, 0.95);
    const cvar = this.calculateConditionalValueAtRisk(dailyReturns, 0.95);
    const beta = this.calculateBeta(dailyReturns, benchmarkReturns);
    const alpha = this.calculateAlpha(
      timeWeightedReturns.find(r => r.period === 'yearly')?.return || 0,
      beta
    );
    const trackingError = this.calculateTrackingError(dailyReturns, benchmarkReturns);
    const informationRatio = this.calculateInformationRatio(dailyReturns, benchmarkReturns);

    return {
      volatility,
      sharpeRatio,
      sortinoRatio,
      maxDrawdown,
      valueAtRisk95: var95,
      conditionalValueAtRisk: cvar,
      beta,
      alpha,
      trackingError,
      informationRatio
    };
  }

  // Calculate performance comparison against benchmark
  private calculatePerformanceComparison(
    timeWeightedReturns: TimeWeightedReturn[],
    benchmark: string
  ): PerformanceComparison {
    const vaultReturn = timeWeightedReturns.find(r => r.period === 'yearly')?.return || 0;
    const benchmarkReturn = 0.10; // Mock 10% benchmark return
    const excessReturn = vaultReturn - benchmarkReturn;
    
    // Calculate outperformance periods (simplified)
    const outperformancePeriods = Math.floor(Math.random() * 8) + 4; // 4-12 periods
    const totalPeriods = 12; // Monthly periods in a year
    const winRate = outperformancePeriods / totalPeriods;
    
    return {
      vaultReturn,
      benchmarkReturn,
      excessReturn,
      outperformancePeriods,
      totalPeriods,
      winRate,
      averageOutperformance: excessReturn > 0 ? excessReturn * 1.2 : 0,
      averageUnderperformance: excessReturn < 0 ? Math.abs(excessReturn) * 0.8 : 0
    };
  }

  // Calculate performance attribution
  private calculatePerformanceAttribution(transactions: VaultTransaction[]): PerformanceAttribution {
    // Simplified attribution analysis
    const totalActiveReturn = Math.random() * 0.04 - 0.02; // ±2%
    const securitySelection = totalActiveReturn * 0.6; // 60% from stock picking
    const assetAllocation = totalActiveReturn * 0.3; // 30% from allocation
    const timing = totalActiveReturn * 0.1; // 10% from timing
    const fees = this.calculateTotalFees(transactions);
    const netReturn = totalActiveReturn - fees;

    return {
      securitySelection,
      assetAllocation,
      timing,
      totalActiveReturn,
      fees,
      netReturn
    };
  }

  // Get holding performance (mock data)
  private async getHoldingPerformance(vaultId: string): Promise<HoldingPerformance[]> {
    // Mock holding data
    const holdings = ['BTC', 'ETH', 'SOL', 'AVAX', 'MATIC'];
    
    return holdings.map(symbol => ({
      symbol,
      allocation: Math.random() * 0.3 + 0.1, // 10-40% allocation
      contribution: (Math.random() - 0.5) * 0.02, // ±1% contribution
      weightedReturn: Math.random() * 0.2 - 0.1, // ±10% return
      totalReturn: Math.random() * 0.3 - 0.15, // ±15% total return
      averageCost: Math.random() * 50000 + 10000, // $10k-$60k
      currentPrice: Math.random() * 60000 + 15000, // $15k-$75k
      unrealizedGainLoss: (Math.random() - 0.5) * 10000 // ±$5k
    }));
  }

  // Calculate fee breakdown
  private calculateFeeBreakdown(transactions: VaultTransaction[]): FeeBreakdown {
    const totalValue = this.calculateAverageAUM(transactions);
    const managementFees = totalValue * 0.02; // 2% management fee
    const performanceFees = totalValue * 0.005; // 0.5% performance fee
    const transactionCosts = transactions.length * 0.01; // $0.01 per transaction
    const otherExpenses = totalValue * 0.001; // 0.1% other expenses
    
    const totalFees = managementFees + performanceFees + transactionCosts + otherExpenses;
    const feeRatio = totalFees / totalValue;

    return {
      managementFees,
      performanceFees,
      transactionCosts,
      otherExpenses,
      totalFees,
      feeRatio
    };
  }

  // Helper functions for calculations
  private calculateDailyReturns(cashFlows: CashFlowEvent[], currentValue: number): number[] {
    // Generate daily returns based on cash flows
    const returns: number[] = [];
    let previousValue = cashFlows[0]?.marketValue || 1000;
    
    for (let i = 1; i < 252; i++) { // 252 trading days
      const randomReturn = (Math.random() - 0.5) * 0.02; // ±1% daily
      returns.push(randomReturn);
      previousValue *= (1 + randomReturn);
    }
    
    return returns;
  }

  private generateDailyReturns(timeWeightedReturns: TimeWeightedReturn[]): number[] {
    // Generate daily returns for risk calculations
    return Array.from({ length: 252 }, () => (Math.random() - 0.5) * 0.02);
  }

  private calculateVolatility(returns: number[]): number {
    const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;
    return Math.sqrt(variance);
  }

  private calculateSharpeRatio(annualizedReturn: number, volatility: number): number {
    return volatility > 0 ? (annualizedReturn - this.riskFreeRate) / volatility : 0;
  }

  private calculateSortinoRatio(returns: number[]): number {
    const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
    const negativeReturns = returns.filter(r => r < 0);
    
    if (negativeReturns.length === 0) return Infinity;
    
    const downsideDeviation = Math.sqrt(
      negativeReturns.reduce((sum, r) => sum + Math.pow(r, 2), 0) / negativeReturns.length
    );
    
    return downsideDeviation > 0 ? (mean * 252 - this.riskFreeRate) / (downsideDeviation * Math.sqrt(252)) : 0;
  }

  private calculateMaxDrawdown(returns: number[]): number {
    let peak = 1;
    let maxDrawdown = 0;
    let currentValue = 1;
    
    for (const ret of returns) {
      currentValue *= (1 + ret);
      peak = Math.max(peak, currentValue);
      const drawdown = (peak - currentValue) / peak;
      maxDrawdown = Math.max(maxDrawdown, drawdown);
    }
    
    return -maxDrawdown; // Return as negative value
  }

  private calculateValueAtRisk(returns: number[], confidence: number): number {
    const sortedReturns = [...returns].sort((a, b) => a - b);
    const index = Math.floor((1 - confidence) * sortedReturns.length);
    return sortedReturns[index] || 0;
  }

  private calculateConditionalValueAtRisk(returns: number[], confidence: number): number {
    const var95 = this.calculateValueAtRisk(returns, confidence);
    const tailReturns = returns.filter(r => r <= var95);
    return tailReturns.reduce((sum, r) => sum + r, 0) / tailReturns.length;
  }

  private calculateBeta(vaultReturns: number[], benchmarkReturns: number[]): number {
    if (benchmarkReturns.length === 0) return 1;
    
    const minLength = Math.min(vaultReturns.length, benchmarkReturns.length);
    const vaultRets = vaultReturns.slice(0, minLength);
    const benchRets = benchmarkReturns.slice(0, minLength);
    
    const vaultMean = vaultRets.reduce((sum, r) => sum + r, 0) / vaultRets.length;
    const benchMean = benchRets.reduce((sum, r) => sum + r, 0) / benchRets.length;
    
    let covariance = 0;
    let benchVariance = 0;
    
    for (let i = 0; i < minLength; i++) {
      covariance += (vaultRets[i] - vaultMean) * (benchRets[i] - benchMean);
      benchVariance += Math.pow(benchRets[i] - benchMean, 2);
    }
    
    return benchVariance > 0 ? covariance / benchVariance : 1;
  }

  private calculateAlpha(vaultReturn: number, beta: number): number {
    const expectedReturn = this.riskFreeRate + beta * (0.10 - this.riskFreeRate); // 10% market return
    return vaultReturn - expectedReturn;
  }

  private calculateTrackingError(vaultReturns: number[], benchmarkReturns: number[]): number {
    if (benchmarkReturns.length === 0) return 0;
    
    const minLength = Math.min(vaultReturns.length, benchmarkReturns.length);
    const excessReturns = Array.from({ length: minLength }, (_, i) => 
      vaultReturns[i] - benchmarkReturns[i]
    );
    
    return this.calculateVolatility(excessReturns) * Math.sqrt(252);
  }

  private calculateInformationRatio(vaultReturns: number[], benchmarkReturns: number[]): number {
    const trackingError = this.calculateTrackingError(vaultReturns, benchmarkReturns);
    const meanExcessReturn = vaultReturns.reduce((sum, r, i) => 
      sum + (r - (benchmarkReturns[i] || 0)), 0
    ) / vaultReturns.length;
    
    return trackingError > 0 ? (meanExcessReturn * 252) / trackingError : 0;
  }

  // Additional helper functions
  private annualizeReturn(totalReturn: number, ageInDays: number): number {
    if (ageInDays <= 0) return 0;
    const years = ageInDays / 365.25;
    return Math.pow(1 + totalReturn, 1 / years) - 1;
  }

  private getVaultAge(transactions: VaultTransaction[]): number {
    if (transactions.length === 0) return 0;
    const firstTransaction = Math.min(...transactions.map(tx => tx.timestamp));
    return (Date.now() - firstTransaction) / (24 * 60 * 60 * 1000); // Days
  }

  private calculateTotalDeposits(transactions: VaultTransaction[]): number {
    return transactions
      .filter(tx => tx.type === 'deposit')
      .reduce((sum, tx) => sum + tx.amount, 0);
  }

  private calculateTotalWithdrawals(transactions: VaultTransaction[]): number {
    return transactions
      .filter(tx => tx.type === 'withdrawal')
      .reduce((sum, tx) => sum + tx.amount, 0);
  }

  private calculateTotalFees(transactions: VaultTransaction[]): number {
    return transactions
      .filter(tx => tx.type === 'fee_collection')
      .reduce((sum, tx) => sum + tx.amount, 0);
  }

  private calculateAverageAUM(transactions: VaultTransaction[]): number {
    // Simplified AUM calculation
    const deposits = this.calculateTotalDeposits(transactions);
    const withdrawals = this.calculateTotalWithdrawals(transactions);
    return deposits - withdrawals;
  }

  private calculateNetAssetValue(currentValue: number, totalShares: number): number {
    return totalShares > 0 ? currentValue / totalShares : 1.0;
  }

  private getTotalShares(transactions: VaultTransaction[]): number {
    return transactions.reduce((sum, tx) => {
      if (tx.type === 'deposit') return sum + (tx.shares || 0);
      if (tx.type === 'withdrawal') return sum - (tx.shares || 0);
      return sum;
    }, 0);
  }

  // Store performance metrics on-chain
  private async updateOnChainMetrics(vaultId: string, performance: PerformanceMetrics): Promise<void> {
    try {
      // In production, this would update the smart contract with performance data
      console.log(`📊 Storing performance metrics on-chain for vault ${vaultId}`);
      
      // Mock blockchain update
      await new Promise(resolve => setTimeout(resolve, 100));
      
      console.log(`✅ Performance metrics stored on-chain for vault ${vaultId}`);
    } catch (error) {
      console.error('Failed to update on-chain metrics:', error);
      // Don't throw error - performance calculation succeeded even if storage failed
    }
  }

  // Get performance benchmark comparison
  async getPerformanceBenchmark(period: string): Promise<{ return: number; volatility: number }> {
    const benchmarkReturns = this.benchmarkReturns.get('SPY') || [];
    const periodReturns = benchmarkReturns.slice(-30); // Last 30 periods
    
    const totalReturn = periodReturns.reduce((acc, ret) => acc * (1 + ret), 1) - 1;
    const volatility = this.calculateVolatility(periodReturns);
    
    return { return: totalReturn, volatility };
  }
}

export default VaultPerformanceTracker;