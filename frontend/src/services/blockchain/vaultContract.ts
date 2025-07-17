import { 
  Connection, 
  PublicKey, 
  SystemProgram, 
  Transaction,
  LAMPORTS_PER_SOL,
  Keypair,
  SYSVAR_RENT_PUBKEY
} from '@solana/web3.js';
import { 
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
  getAccount,
  TokenAccountNotFoundError
} from '@solana/spl-token';
import { Program, AnchorProvider, BN, Idl } from '@project-serum/anchor';
import { WalletAdapterNetwork } from '@solana/wallet-adapter-base';

// Vault Types
export interface VaultCreationParams {
  name: string;
  description: string;
  strategy: 'conservative' | 'moderate' | 'aggressive' | 'algorithmic';
  managementFee: number; // Basis points (200 = 2%)
  performanceFee: number; // Basis points (2000 = 20%)
  minDeposit: number; // SOL amount
  maxDeposit: number; // SOL amount
  maxTotalValue: number; // Maximum vault size
  lockupPeriod: number; // Days
  withdrawalFee: number; // Basis points for early withdrawal
  whitelistRequired: boolean;
  emergencyPause: boolean;
}

export interface VaultAccount {
  vaultId: string;
  manager: PublicKey;
  name: string;
  strategy: string;
  shareTokenMint: PublicKey;
  tokenAccount: PublicKey;
  totalAssets: BN;
  totalShares: BN;
  managementFee: number;
  performanceFee: number;
  minDeposit: BN;
  maxDeposit: BN;
  maxTotalValue: BN;
  lockupPeriod: number;
  withdrawalFee: number;
  lastFeeCollection: BN;
  paused: boolean;
  createdAt: BN;
  depositorCount: number;
  performanceMetrics: PerformanceMetrics;
}

export interface PerformanceMetrics {
  totalReturn: number;
  annualizedReturn: number;
  volatility: number;
  maxDrawdown: number;
  sharpeRatio: number;
  totalDeposits: number;
  totalWithdrawals: number;
  currentValue: number;
  lastUpdated: number;
  dailyReturns: number[];
  netAssetValue: number;
}

export interface VaultTransaction {
  id: string;
  vaultId: string;
  user: PublicKey;
  type: 'deposit' | 'withdrawal' | 'fee_collection' | 'rebalance';
  amount: number;
  shares?: number;
  sharePrice: number;
  timestamp: number;
  blockHeight: number;
  signature: string;
  gasUsed: number;
}

export interface DepositResult {
  shares: number;
  sharePrice: number;
  transactionId: string;
  newTotalShares: number;
  newTotalAssets: number;
}

export interface WithdrawalResult {
  amount: number;
  fees: number;
  sharePrice: number;
  transactionId: string;
  penaltyApplied: boolean;
  timeToWithdrawal: number;
}

export interface VaultSecurity {
  multiSigThreshold: number;
  timeLockPeriod: number; // Hours
  emergencyPauseEnabled: boolean;
  maxSlippage: number; // Basis points
  allowedTokens: PublicKey[];
  blacklistedAddresses: PublicKey[];
  dailyWithdrawalLimit: BN;
  suspiciousActivityThreshold: number;
}

export class SecureVaultContract {
  private connection: Connection;
  private program: Program | null = null;
  private provider: AnchorProvider | null = null;
  private network: WalletAdapterNetwork;
  
  // Smart contract addresses
  private readonly VAULT_PROGRAM_ID = new PublicKey('VaultProgram1111111111111111111111111111111');
  private readonly VAULT_AUTHORITY = new PublicKey('VaultAuth11111111111111111111111111111111');
  
  constructor(connection: Connection, network: WalletAdapterNetwork = WalletAdapterNetwork.Devnet) {
    this.connection = connection;
    this.network = network;
  }

  async initialize(provider: AnchorProvider): Promise<void> {
    this.provider = provider;
    
    // Load vault program IDL
    const idl: Idl = await this.loadVaultIDL();
    this.program = new Program(idl, this.VAULT_PROGRAM_ID, provider);
  }

  private async loadVaultIDL(): Promise<Idl> {
    // Mock IDL for vault smart contract
    return {
      version: "0.1.0",
      name: "secure_vault",
      instructions: [
        {
          name: "createVault",
          accounts: [
            { name: "manager", isMut: true, isSigner: true },
            { name: "vaultAccount", isMut: true, isSigner: true },
            { name: "shareTokenMint", isMut: true, isSigner: true },
            { name: "vaultTokenAccount", isMut: true, isSigner: false },
            { name: "tokenProgram", isMut: false, isSigner: false },
            { name: "systemProgram", isMut: false, isSigner: false },
            { name: "rent", isMut: false, isSigner: false }
          ],
          args: [
            { name: "params", type: "VaultCreationParams" }
          ]
        },
        {
          name: "deposit",
          accounts: [
            { name: "depositor", isMut: true, isSigner: true },
            { name: "vaultAccount", isMut: true, isSigner: false },
            { name: "depositorTokenAccount", isMut: true, isSigner: false },
            { name: "vaultTokenAccount", isMut: true, isSigner: false },
            { name: "shareTokenMint", isMut: true, isSigner: false },
            { name: "depositorShareAccount", isMut: true, isSigner: false },
            { name: "tokenProgram", isMut: false, isSigner: false }
          ],
          args: [
            { name: "amount", type: "u64" }
          ]
        },
        {
          name: "withdraw",
          accounts: [
            { name: "withdrawer", isMut: true, isSigner: true },
            { name: "vaultAccount", isMut: true, isSigner: false },
            { name: "withdrawerTokenAccount", isMut: true, isSigner: false },
            { name: "vaultTokenAccount", isMut: true, isSigner: false },
            { name: "shareTokenMint", isMut: true, isSigner: false },
            { name: "withdrawerShareAccount", isMut: true, isSigner: false },
            { name: "tokenProgram", isMut: false, isSigner: false }
          ],
          args: [
            { name: "shares", type: "u64" }
          ]
        },
        {
          name: "collectFees",
          accounts: [
            { name: "manager", isMut: true, isSigner: true },
            { name: "vaultAccount", isMut: true, isSigner: false },
            { name: "feeAccount", isMut: true, isSigner: false }
          ],
          args: []
        },
        {
          name: "pauseVault",
          accounts: [
            { name: "manager", isMut: true, isSigner: true },
            { name: "vaultAccount", isMut: true, isSigner: false }
          ],
          args: [
            { name: "paused", type: "bool" }
          ]
        },
        {
          name: "updatePerformance",
          accounts: [
            { name: "vaultAccount", isMut: true, isSigner: false },
            { name: "oracle", isMut: false, isSigner: false }
          ],
          args: [
            { name: "metrics", type: "PerformanceMetrics" }
          ]
        }
      ],
      accounts: [
        {
          name: "Vault",
          type: {
            kind: "struct",
            fields: [
              { name: "manager", type: "publicKey" },
              { name: "shareTokenMint", type: "publicKey" },
              { name: "totalAssets", type: "u64" },
              { name: "totalShares", type: "u64" },
              { name: "managementFee", type: "u16" },
              { name: "performanceFee", type: "u16" },
              { name: "paused", type: "bool" }
            ]
          }
        }
      ]
    };
  }

  // Validate vault creation parameters
  private validateVaultParams(params: VaultCreationParams): void {
    if (params.managementFee > 1000) { // Max 10% management fee
      throw new Error('Management fee exceeds maximum (10%)');
    }
    
    if (params.performanceFee > 3000) { // Max 30% performance fee
      throw new Error('Performance fee exceeds maximum (30%)');
    }
    
    if (params.minDeposit < 0.01) {
      throw new Error('Minimum deposit too low (0.01 SOL minimum)');
    }
    
    if (params.maxDeposit < params.minDeposit) {
      throw new Error('Maximum deposit must be greater than minimum');
    }
    
    if (params.maxTotalValue < params.maxDeposit) {
      throw new Error('Maximum vault value must be greater than maximum deposit');
    }
    
    if (params.lockupPeriod > 365) { // Max 1 year lockup
      throw new Error('Lockup period exceeds maximum (365 days)');
    }
    
    if (params.withdrawalFee > 1000) { // Max 10% early withdrawal fee
      throw new Error('Withdrawal fee exceeds maximum (10%)');
    }
  }

  // Create new vault
  async createVault(
    manager: PublicKey,
    vaultParams: VaultCreationParams
  ): Promise<{ vaultId: string; shareTokenMint: string; transactionId: string }> {
    if (!this.program || !this.provider) {
      throw new Error('Vault contract not initialized');
    }

    this.validateVaultParams(vaultParams);

    try {
      // Generate vault and share token accounts
      const vaultAccount = Keypair.generate();
      const shareTokenMint = Keypair.generate();
      
      // Create vault token account
      const vaultTokenAccount = await getAssociatedTokenAddress(
        shareTokenMint.publicKey,
        vaultAccount.publicKey,
        true
      );

      // Create vault on smart contract
      const instruction = await this.program.methods
        .createVault(vaultParams)
        .accounts({
          manager,
          vaultAccount: vaultAccount.publicKey,
          shareTokenMint: shareTokenMint.publicKey,
          vaultTokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
          rent: SYSVAR_RENT_PUBKEY,
        })
        .signers([vaultAccount, shareTokenMint])
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction, [vaultAccount, shareTokenMint]);

      console.log(`💼 Vault created: ${signature}`);

      return {
        vaultId: vaultAccount.publicKey.toString(),
        shareTokenMint: shareTokenMint.publicKey.toString(),
        transactionId: signature,
      };
    } catch (error) {
      console.error('Vault creation failed:', error);
      throw new Error(`Failed to create vault: ${error}`);
    }
  }

  // Calculate current share price
  private calculateSharePrice(vaultAccount: VaultAccount): number {
    const totalAssets = vaultAccount.totalAssets.toNumber() / LAMPORTS_PER_SOL;
    const totalShares = vaultAccount.totalShares.toNumber() / 1e9; // 9 decimal precision
    
    if (totalShares === 0) return 1.0; // Initial price
    
    return totalAssets / totalShares;
  }

  // Get or create associated token account
  private async getOrCreateAssociatedTokenAccount(
    owner: PublicKey,
    mint: PublicKey
  ): Promise<PublicKey> {
    const associatedTokenAddress = await getAssociatedTokenAddress(mint, owner);
    
    try {
      await getAccount(this.connection, associatedTokenAddress);
      return associatedTokenAddress;
    } catch (error) {
      if (error instanceof TokenAccountNotFoundError) {
        // Account doesn't exist, create it
        const createInstruction = createAssociatedTokenAccountInstruction(
          owner,
          associatedTokenAddress,
          owner,
          mint
        );
        
        const transaction = new Transaction().add(createInstruction);
        await this.provider!.sendAndConfirm(transaction);
        
        return associatedTokenAddress;
      }
      throw error;
    }
  }

  // Deposit to vault
  async depositToVault(
    vaultId: string,
    depositor: PublicKey,
    amount: number
  ): Promise<DepositResult> {
    if (!this.program || !this.provider) {
      throw new Error('Vault contract not initialized');
    }

    try {
      const vaultAccount = await this.getVaultAccount(vaultId);
      
      // Validate deposit
      if (vaultAccount.paused) {
        throw new Error('Vault is paused');
      }
      
      if (amount < vaultAccount.minDeposit.toNumber() / LAMPORTS_PER_SOL) {
        throw new Error(`Deposit below minimum: ${vaultAccount.minDeposit.toNumber() / LAMPORTS_PER_SOL} SOL`);
      }
      
      if (amount > vaultAccount.maxDeposit.toNumber() / LAMPORTS_PER_SOL) {
        throw new Error(`Deposit exceeds maximum: ${vaultAccount.maxDeposit.toNumber() / LAMPORTS_PER_SOL} SOL`);
      }

      // Check vault capacity
      const newTotalAssets = vaultAccount.totalAssets.toNumber() + (amount * LAMPORTS_PER_SOL);
      if (newTotalAssets > vaultAccount.maxTotalValue.toNumber() * LAMPORTS_PER_SOL) {
        throw new Error('Deposit would exceed vault capacity');
      }

      // Calculate share price and shares to issue
      const sharePrice = this.calculateSharePrice(vaultAccount);
      const sharesIssued = amount / sharePrice;

      // Get token accounts
      const depositorTokenAccount = await this.getOrCreateAssociatedTokenAccount(
        depositor,
        new PublicKey('So11111111111111111111111111111111111111112') // SOL mint
      );
      
      const depositorShareAccount = await this.getOrCreateAssociatedTokenAccount(
        depositor,
        vaultAccount.shareTokenMint
      );

      // Execute deposit transaction
      const instruction = await this.program.methods
        .deposit(new BN(amount * LAMPORTS_PER_SOL))
        .accounts({
          depositor,
          vaultAccount: new PublicKey(vaultId),
          depositorTokenAccount,
          vaultTokenAccount: vaultAccount.tokenAccount,
          shareTokenMint: vaultAccount.shareTokenMint,
          depositorShareAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction);

      console.log(`💰 Deposit successful: ${signature}`);

      return {
        shares: sharesIssued,
        sharePrice,
        transactionId: signature,
        newTotalShares: vaultAccount.totalShares.toNumber() + (sharesIssued * 1e9),
        newTotalAssets: newTotalAssets,
      };
    } catch (error) {
      console.error('Deposit failed:', error);
      throw new Error(`Failed to deposit: ${error}`);
    }
  }

  // Calculate withdrawal fees and penalties
  private calculateWithdrawalFees(
    amount: number,
    vaultAccount: VaultAccount,
    depositor: PublicKey,
    depositTime?: number
  ): { finalAmount: number; fees: number; penaltyApplied: boolean } {
    let totalFees = 0;
    let penaltyApplied = false;

    // Check lockup period
    if (depositTime) {
      const lockupPeriodMs = vaultAccount.lockupPeriod * 24 * 60 * 60 * 1000;
      const timeSinceDeposit = Date.now() - depositTime;
      
      if (timeSinceDeposit < lockupPeriodMs) {
        // Apply early withdrawal penalty
        const penaltyRate = vaultAccount.withdrawalFee / 10000; // Convert basis points
        totalFees += amount * penaltyRate;
        penaltyApplied = true;
      }
    }

    // Apply standard withdrawal fee (if any)
    const standardFeeRate = 0.001; // 0.1% standard withdrawal fee
    totalFees += amount * standardFeeRate;

    return {
      finalAmount: amount - totalFees,
      fees: totalFees,
      penaltyApplied,
    };
  }

  // Withdraw from vault
  async withdrawFromVault(
    vaultId: string,
    withdrawer: PublicKey,
    shares: number
  ): Promise<WithdrawalResult> {
    if (!this.program || !this.provider) {
      throw new Error('Vault contract not initialized');
    }

    try {
      const vaultAccount = await this.getVaultAccount(vaultId);
      
      // Validate withdrawal
      if (vaultAccount.paused) {
        throw new Error('Vault is paused');
      }

      // Calculate withdrawal amount
      const sharePrice = this.calculateSharePrice(vaultAccount);
      const withdrawalAmount = shares * sharePrice;

      // Get deposit time for lockup calculation (would come from on-chain data)
      const depositTime = await this.getDepositorData(vaultId, withdrawer);
      
      // Calculate fees and penalties
      const { finalAmount, fees, penaltyApplied } = this.calculateWithdrawalFees(
        withdrawalAmount,
        vaultAccount,
        withdrawer,
        depositTime?.lastDepositTime
      );

      // Get token accounts
      const withdrawerTokenAccount = await this.getOrCreateAssociatedTokenAccount(
        withdrawer,
        new PublicKey('So11111111111111111111111111111111111111112') // SOL mint
      );
      
      const withdrawerShareAccount = await this.getOrCreateAssociatedTokenAccount(
        withdrawer,
        vaultAccount.shareTokenMint
      );

      // Execute withdrawal transaction
      const instruction = await this.program.methods
        .withdraw(new BN(shares * 1e9)) // Shares with precision
        .accounts({
          withdrawer,
          vaultAccount: new PublicKey(vaultId),
          withdrawerTokenAccount,
          vaultTokenAccount: vaultAccount.tokenAccount,
          shareTokenMint: vaultAccount.shareTokenMint,
          withdrawerShareAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction);

      console.log(`💸 Withdrawal successful: ${signature}`);

      return {
        amount: finalAmount,
        fees,
        sharePrice,
        transactionId: signature,
        penaltyApplied,
        timeToWithdrawal: depositTime?.timeToWithdrawal || 0,
      };
    } catch (error) {
      console.error('Withdrawal failed:', error);
      throw new Error(`Failed to withdraw: ${error}`);
    }
  }

  // Collect management and performance fees
  async collectFees(vaultId: string, manager: PublicKey): Promise<string> {
    if (!this.program || !this.provider) {
      throw new Error('Vault contract not initialized');
    }

    try {
      const vaultAccount = await this.getVaultAccount(vaultId);
      
      // Verify manager authorization
      if (!vaultAccount.manager.equals(manager)) {
        throw new Error('Unauthorized: Only vault manager can collect fees');
      }

      // Calculate management fees (time-based)
      const timeSinceLastCollection = Date.now() - vaultAccount.lastFeeCollection.toNumber();
      const yearInMs = 365.25 * 24 * 60 * 60 * 1000;
      const managementFeeRate = vaultAccount.managementFee / 10000; // Convert basis points
      const timeBasedFee = (vaultAccount.totalAssets.toNumber() / LAMPORTS_PER_SOL) * 
                          managementFeeRate * 
                          (timeSinceLastCollection / yearInMs);

      // Get manager fee account
      const managerFeeAccount = await this.getOrCreateAssociatedTokenAccount(
        manager,
        new PublicKey('So11111111111111111111111111111111111111112') // SOL mint
      );

      // Execute fee collection
      const instruction = await this.program.methods
        .collectFees()
        .accounts({
          manager,
          vaultAccount: new PublicKey(vaultId),
          feeAccount: managerFeeAccount,
        })
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction);

      console.log(`💼 Fees collected: ${signature}, Amount: ${timeBasedFee.toFixed(4)} SOL`);
      return signature;
    } catch (error) {
      console.error('Fee collection failed:', error);
      throw new Error(`Failed to collect fees: ${error}`);
    }
  }

  // Pause or unpause vault
  async pauseVault(vaultId: string, manager: PublicKey, paused: boolean): Promise<string> {
    if (!this.program || !this.provider) {
      throw new Error('Vault contract not initialized');
    }

    try {
      const vaultAccount = await this.getVaultAccount(vaultId);
      
      // Verify manager authorization
      if (!vaultAccount.manager.equals(manager)) {
        throw new Error('Unauthorized: Only vault manager can pause vault');
      }

      const instruction = await this.program.methods
        .pauseVault(paused)
        .accounts({
          manager,
          vaultAccount: new PublicKey(vaultId),
        })
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction);

      console.log(`⏸️ Vault ${paused ? 'paused' : 'unpaused'}: ${signature}`);
      return signature;
    } catch (error) {
      console.error('Vault pause operation failed:', error);
      throw new Error(`Failed to ${paused ? 'pause' : 'unpause'} vault: ${error}`);
    }
  }

  // Get vault account data
  async getVaultAccount(vaultId: string): Promise<VaultAccount> {
    if (!this.program) {
      throw new Error('Vault contract not initialized');
    }

    try {
      const vaultAccount = new PublicKey(vaultId);
      const accountData = await this.program.account.vault.fetch(vaultAccount);
      
      return accountData as VaultAccount;
    } catch (error) {
      console.error('Failed to fetch vault account:', error);
      throw new Error(`Failed to get vault data: ${error}`);
    }
  }

  // Get depositor data (deposit time, share balance, etc.)
  async getDepositorData(vaultId: string, depositor: PublicKey): Promise<{
    shareBalance: number;
    lastDepositTime: number;
    timeToWithdrawal: number;
    totalDeposited: number;
  } | null> {
    try {
      const vaultAccount = await this.getVaultAccount(vaultId);
      
      // Get depositor's share token account
      const depositorShareAccount = await getAssociatedTokenAddress(
        vaultAccount.shareTokenMint,
        depositor
      );
      
      const shareAccountInfo = await getAccount(this.connection, depositorShareAccount);
      const shareBalance = Number(shareAccountInfo.amount) / 1e9; // Convert to decimal

      // In production, this would come from on-chain depositor data
      // For demo, calculate based on current time and lockup period
      const mockDepositTime = Date.now() - (Math.random() * 30 * 24 * 60 * 60 * 1000); // Random time in last 30 days
      const lockupPeriodMs = vaultAccount.lockupPeriod * 24 * 60 * 60 * 1000;
      const timeToWithdrawal = Math.max(0, (mockDepositTime + lockupPeriodMs) - Date.now());

      return {
        shareBalance,
        lastDepositTime: mockDepositTime,
        timeToWithdrawal,
        totalDeposited: shareBalance * this.calculateSharePrice(vaultAccount), // Approximate
      };
    } catch (error) {
      if (error instanceof TokenAccountNotFoundError) {
        return null; // Depositor has no shares
      }
      throw error;
    }
  }

  // Get vault performance metrics
  async getVaultPerformance(vaultId: string): Promise<PerformanceMetrics> {
    try {
      const vaultAccount = await this.getVaultAccount(vaultId);
      
      // In production, this would be calculated from historical transaction data
      // For demo, return mock performance data
      const currentValue = vaultAccount.totalAssets.toNumber() / LAMPORTS_PER_SOL;
      const totalDeposits = currentValue * 0.9; // Assume 10% growth
      
      return {
        totalReturn: (currentValue - totalDeposits) / totalDeposits,
        annualizedReturn: 0.12, // 12% annualized
        volatility: 0.15, // 15% volatility
        maxDrawdown: -0.08, // 8% max drawdown
        sharpeRatio: 0.8,
        totalDeposits,
        totalWithdrawals: totalDeposits * 0.1, // 10% of deposits withdrawn
        currentValue,
        lastUpdated: Date.now(),
        dailyReturns: Array.from({ length: 30 }, () => (Math.random() - 0.5) * 0.02), // Random daily returns
        netAssetValue: this.calculateSharePrice(vaultAccount),
      };
    } catch (error) {
      console.error('Failed to get vault performance:', error);
      throw new Error(`Failed to get performance data: ${error}`);
    }
  }

  // Get all vaults managed by a specific manager
  async getManagerVaults(manager: PublicKey): Promise<VaultAccount[]> {
    if (!this.program) {
      throw new Error('Vault contract not initialized');
    }

    try {
      const vaults = await this.program.account.vault.all([
        {
          memcmp: {
            offset: 8, // Discriminator size
            bytes: manager.toBase58(),
          },
        },
      ]);

      return vaults.map(vault => vault.account as VaultAccount);
    } catch (error) {
      console.error('Failed to fetch manager vaults:', error);
      throw new Error(`Failed to get manager vaults: ${error}`);
    }
  }

  // Get all vaults (with pagination)
  async getAllVaults(limit: number = 50, offset: number = 0): Promise<VaultAccount[]> {
    if (!this.program) {
      throw new Error('Vault contract not initialized');
    }

    try {
      const vaults = await this.program.account.vault.all();
      
      return vaults
        .map(vault => vault.account as VaultAccount)
        .slice(offset, offset + limit);
    } catch (error) {
      console.error('Failed to fetch vaults:', error);
      throw new Error(`Failed to get vaults: ${error}`);
    }
  }

  // Emergency pause all vaults (admin function)
  async emergencyPauseAll(authority: PublicKey): Promise<number> {
    if (!this.program) {
      throw new Error('Vault contract not initialized');
    }

    try {
      // This would be restricted to emergency authority in production
      const allVaults = await this.getAllVaults(1000);
      let pausedCount = 0;

      for (const vault of allVaults) {
        if (!vault.paused) {
          try {
            await this.pauseVault(vault.vaultId, vault.manager, true);
            pausedCount++;
          } catch (error) {
            console.error(`Failed to pause vault ${vault.vaultId}:`, error);
          }
        }
      }

      console.log(`🚨 Emergency pause: ${pausedCount} vaults paused`);
      return pausedCount;
    } catch (error) {
      console.error('Emergency pause failed:', error);
      throw new Error(`Emergency pause failed: ${error}`);
    }
  }

  // Calculate total value locked (TVL) across all vaults
  async getTotalValueLocked(): Promise<{
    totalTVL: number;
    vaultCount: number;
    totalDepositors: number;
    averageVaultSize: number;
  }> {
    try {
      const allVaults = await this.getAllVaults(1000);
      
      const totalTVL = allVaults.reduce(
        (sum, vault) => sum + (vault.totalAssets.toNumber() / LAMPORTS_PER_SOL),
        0
      );
      
      const totalDepositors = allVaults.reduce(
        (sum, vault) => sum + vault.depositorCount,
        0
      );

      return {
        totalTVL,
        vaultCount: allVaults.length,
        totalDepositors,
        averageVaultSize: allVaults.length > 0 ? totalTVL / allVaults.length : 0,
      };
    } catch (error) {
      console.error('Failed to calculate TVL:', error);
      throw new Error(`Failed to calculate TVL: ${error}`);
    }
  }
}

export default SecureVaultContract;