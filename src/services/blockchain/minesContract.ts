import { 
  Connection, 
  PublicKey, 
  SystemProgram, 
  Transaction,
  LAMPORTS_PER_SOL,
  Keypair,
  AccountInfo,
  ParsedAccountData
} from '@solana/web3.js';
import { Program, AnchorProvider, web3, BN, Idl } from '@project-serum/anchor';
import { WalletAdapterNetwork } from '@solana/wallet-adapter-base';

// Types for Mines Game Smart Contract
export interface MinesGameAccount {
  player: PublicKey;
  betAmount: BN;
  mineCount: number;
  tilesRevealed: number;
  gameActive: boolean;
  gameCompleted: boolean;
  minePositions: number[]; // Encrypted until game ends
  revealedTiles: boolean[];
  currentMultiplier: number;
  vrfRequestId: string;
  vrfFulfilled: boolean;
  gameId: string;
  createdAt: BN;
  lastActionAt: BN;
}

export interface VRFRequest {
  requestId: string;
  account: PublicKey;
  fulfilled: boolean;
  randomness: number[];
}

export interface GameResult {
  isMine: boolean;
  gameEnded: boolean;
  payout: number;
  newMultiplier: number;
  tilesRevealed: number;
  transactionSignature: string;
}

export interface CashOutResult {
  payout: number;
  finalMultiplier: number;
  transactionSignature: string;
  gameEnded: boolean;
}

export class MinesSmartContract {
  private connection: Connection;
  private program: Program | null = null;
  private provider: AnchorProvider | null = null;
  private network: WalletAdapterNetwork;
  
  // Smart contract addresses (would be deployed contracts)
  private readonly MINES_PROGRAM_ID = new PublicKey('MinesProgram1111111111111111111111111111111');
  private readonly VRF_PROGRAM_ID = new PublicKey('VRFProgram11111111111111111111111111111111');
  private readonly CHAINLINK_VRF_ID = new PublicKey('ChainlinkVRF1111111111111111111111111111111');

  constructor(connection: Connection, network: WalletAdapterNetwork = WalletAdapterNetwork.Devnet) {
    this.connection = connection;
    this.network = network;
  }

  async initialize(provider: AnchorProvider): Promise<void> {
    this.provider = provider;
    
    // In production, this would load the actual IDL from the deployed smart contract
    const idl: Idl = await this.loadMinesGameIDL();
    this.program = new Program(idl, this.MINES_PROGRAM_ID, provider);
  }

  private async loadMinesGameIDL(): Promise<Idl> {
    // Mock IDL structure - in production this would be the actual compiled IDL
    return {
      version: "0.1.0",
      name: "mines_game",
      instructions: [
        {
          name: "createMinesGame",
          accounts: [
            { name: "player", isMut: true, isSigner: true },
            { name: "gameAccount", isMut: true, isSigner: true },
            { name: "vrfAccount", isMut: false, isSigner: false },
            { name: "systemProgram", isMut: false, isSigner: false }
          ],
          args: [
            { name: "betAmount", type: "u64" },
            { name: "mineCount", type: "u8" },
            { name: "vrfRequestId", type: "string" }
          ]
        },
        {
          name: "revealTile",
          accounts: [
            { name: "player", isMut: true, isSigner: true },
            { name: "gameAccount", isMut: true, isSigner: false }
          ],
          args: [
            { name: "tileIndex", type: "u8" }
          ]
        },
        {
          name: "cashOut",
          accounts: [
            { name: "player", isMut: true, isSigner: true },
            { name: "gameAccount", isMut: true, isSigner: false }
          ],
          args: []
        }
      ],
      accounts: [
        {
          name: "MinesGame",
          type: {
            kind: "struct",
            fields: [
              { name: "player", type: "publicKey" },
              { name: "betAmount", type: "u64" },
              { name: "mineCount", type: "u8" },
              { name: "gameActive", type: "bool" },
              { name: "vrfRequestId", type: "string" },
              { name: "vrfFulfilled", type: "bool" }
            ]
          }
        }
      ]
    };
  }

  async requestChainlinkVRF(): Promise<VRFRequest> {
    if (!this.provider) {
      throw new Error('Provider not initialized');
    }

    // Generate VRF request using Chainlink VRF
    const vrfKeypair = Keypair.generate();
    const requestId = `vrf_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    try {
      // In production, this would interact with actual Chainlink VRF smart contract
      const vrfTransaction = new Transaction().add(
        SystemProgram.createAccount({
          fromPubkey: this.provider.wallet.publicKey,
          newAccountPubkey: vrfKeypair.publicKey,
          space: 1024, // Space for VRF data
          lamports: await this.connection.getMinimumBalanceForRentExemption(1024),
          programId: this.VRF_PROGRAM_ID,
        })
      );

      const signature = await this.provider.sendAndConfirm(vrfTransaction, [vrfKeypair]);
      console.log(`VRF request created: ${signature}`);

      return {
        requestId,
        account: vrfKeypair.publicKey,
        fulfilled: false,
        randomness: [], // Will be populated by Chainlink oracle
      };
    } catch (error) {
      console.error('VRF request failed:', error);
      throw new Error(`Failed to create VRF request: ${error}`);
    }
  }

  async createGame(
    playerWallet: PublicKey,
    betAmount: number,
    mineCount: number
  ): Promise<{ gameId: string; vrfRequestId: string; transactionSignature: string }> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    if (mineCount < 1 || mineCount > 24) {
      throw new Error('Invalid mine count: must be between 1 and 24');
    }

    if (betAmount < 0.01) {
      throw new Error('Minimum bet is 0.01 SOL');
    }

    try {
      // Request Chainlink VRF for secure randomness
      const vrfRequest = await this.requestChainlinkVRF();
      
      // Generate game account keypair
      const gameKeypair = Keypair.generate();
      
      // Create game on smart contract
      const instruction = await this.program.methods
        .createMinesGame(
          new BN(betAmount * LAMPORTS_PER_SOL),
          mineCount,
          vrfRequest.requestId
        )
        .accounts({
          player: playerWallet,
          gameAccount: gameKeypair.publicKey,
          vrfAccount: vrfRequest.account,
          systemProgram: SystemProgram.programId,
        })
        .signers([gameKeypair])
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction, [gameKeypair]);

      console.log(`Mines game created: ${signature}`);

      return {
        gameId: gameKeypair.publicKey.toString(),
        vrfRequestId: vrfRequest.requestId,
        transactionSignature: signature,
      };
    } catch (error) {
      console.error('Game creation failed:', error);
      throw new Error(`Failed to create game: ${error}`);
    }
  }

  async revealTile(
    gameId: string,
    tileIndex: number,
    playerWallet: PublicKey
  ): Promise<GameResult> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    if (tileIndex < 0 || tileIndex > 24) {
      throw new Error('Invalid tile index: must be between 0 and 24');
    }

    try {
      const gameAccount = new PublicKey(gameId);
      
      // Verify game state before revealing
      const gameData = await this.getGameAccount(gameId);
      if (!gameData.gameActive) {
        throw new Error('Game is not active');
      }

      if (!gameData.vrfFulfilled) {
        throw new Error('Waiting for VRF fulfillment');
      }

      if (gameData.revealedTiles[tileIndex]) {
        throw new Error('Tile already revealed');
      }

      // Execute tile reveal on smart contract
      const instruction = await this.program.methods
        .revealTile(tileIndex)
        .accounts({
          player: playerWallet,
          gameAccount: gameAccount,
        })
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction);

      // Parse transaction result to get game outcome
      const result = await this.parseGameResult(signature, gameId);
      
      console.log(`Tile revealed: ${signature}`);
      return result;
    } catch (error) {
      console.error('Tile reveal failed:', error);
      throw new Error(`Failed to reveal tile: ${error}`);
    }
  }

  async cashOut(gameId: string, playerWallet: PublicKey): Promise<CashOutResult> {
    if (!this.program || !this.provider) {
      throw new Error('Smart contract not initialized');
    }

    try {
      const gameAccount = new PublicKey(gameId);
      
      // Verify game state before cashing out
      const gameData = await this.getGameAccount(gameId);
      if (!gameData.gameActive) {
        throw new Error('Game is not active');
      }

      if (gameData.tilesRevealed === 0) {
        throw new Error('Cannot cash out before revealing any tiles');
      }

      // Execute cash out on smart contract
      const instruction = await this.program.methods
        .cashOut()
        .accounts({
          player: playerWallet,
          gameAccount: gameAccount,
        })
        .instruction();

      const transaction = new Transaction().add(instruction);
      const signature = await this.provider.sendAndConfirm(transaction);

      // Parse transaction result
      const result = await this.parseCashOutResult(signature, gameId);
      
      console.log(`Cash out successful: ${signature}`);
      return result;
    } catch (error) {
      console.error('Cash out failed:', error);
      throw new Error(`Failed to cash out: ${error}`);
    }
  }

  async getGameAccount(gameId: string): Promise<MinesGameAccount> {
    if (!this.program) {
      throw new Error('Smart contract not initialized');
    }

    try {
      const gameAccount = new PublicKey(gameId);
      const accountData = await this.program.account.minesGame.fetch(gameAccount);
      
      return accountData as MinesGameAccount;
    } catch (error) {
      console.error('Failed to fetch game account:', error);
      throw new Error(`Failed to get game data: ${error}`);
    }
  }

  async waitForVRFFulfillment(vrfRequestId: string, timeout: number = 30000): Promise<boolean> {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      try {
        const fulfilled = await this.checkVRFFulfillment(vrfRequestId);
        if (fulfilled) {
          return true;
        }
        
        // Wait 2 seconds before checking again
        await new Promise(resolve => setTimeout(resolve, 2000));
      } catch (error) {
        console.error('Error checking VRF fulfillment:', error);
      }
    }
    
    throw new Error('VRF fulfillment timeout');
  }

  private async checkVRFFulfillment(vrfRequestId: string): Promise<boolean> {
    // In production, this would check the actual Chainlink VRF fulfillment
    // For demo purposes, simulate VRF fulfillment after a delay
    console.log(`Checking VRF fulfillment for request: ${vrfRequestId}`);
    
    // Simulate random delay (1-5 seconds)
    const delay = Math.random() * 4000 + 1000;
    await new Promise(resolve => setTimeout(resolve, delay));
    
    return true; // Simulate successful fulfillment
  }

  private async parseGameResult(transactionSignature: string, gameId: string): Promise<GameResult> {
    try {
      // In production, this would parse the actual transaction logs
      const gameData = await this.getGameAccount(gameId);
      
      // Simulate parsing transaction result
      // This would normally parse the smart contract event logs
      return {
        isMine: false, // Would be determined by smart contract
        gameEnded: !gameData.gameActive,
        payout: gameData.gameCompleted ? gameData.betAmount.toNumber() * gameData.currentMultiplier : 0,
        newMultiplier: gameData.currentMultiplier,
        tilesRevealed: gameData.tilesRevealed,
        transactionSignature,
      };
    } catch (error) {
      console.error('Failed to parse game result:', error);
      throw new Error(`Failed to parse transaction result: ${error}`);
    }
  }

  private async parseCashOutResult(transactionSignature: string, gameId: string): Promise<CashOutResult> {
    try {
      // In production, this would parse the actual transaction logs
      const gameData = await this.getGameAccount(gameId);
      
      return {
        payout: gameData.betAmount.toNumber() * gameData.currentMultiplier,
        finalMultiplier: gameData.currentMultiplier,
        transactionSignature,
        gameEnded: true,
      };
    } catch (error) {
      console.error('Failed to parse cash out result:', error);
      throw new Error(`Failed to parse cash out result: ${error}`);
    }
  }

  // Security validation methods
  async validateGameIntegrity(gameId: string): Promise<boolean> {
    try {
      const gameData = await this.getGameAccount(gameId);
      
      // Validate game state consistency
      if (gameData.tilesRevealed < 0 || gameData.tilesRevealed > 25) {
        return false;
      }
      
      if (gameData.mineCount < 1 || gameData.mineCount > 24) {
        return false;
      }
      
      // Validate VRF fulfillment
      if (gameData.gameActive && !gameData.vrfFulfilled) {
        return false;
      }
      
      return true;
    } catch (error) {
      console.error('Game integrity validation failed:', error);
      return false;
    }
  }

  async getPlayerGames(playerWallet: PublicKey, limit: number = 10): Promise<MinesGameAccount[]> {
    if (!this.program) {
      throw new Error('Smart contract not initialized');
    }

    try {
      // Filter games by player wallet
      const games = await this.program.account.minesGame.all([
        {
          memcmp: {
            offset: 8, // Discriminator size
            bytes: playerWallet.toBase58(),
          },
        },
      ]);

      return games
        .map(game => game.account as MinesGameAccount)
        .sort((a, b) => b.createdAt.toNumber() - a.createdAt.toNumber())
        .slice(0, limit);
    } catch (error) {
      console.error('Failed to fetch player games:', error);
      throw new Error(`Failed to get player games: ${error}`);
    }
  }

  // Anti-cheat monitoring
  async detectAbnormalPatterns(playerWallet: PublicKey): Promise<{
    suspicious: boolean;
    reasons: string[];
  }> {
    try {
      const recentGames = await this.getPlayerGames(playerWallet, 50);
      const reasons: string[] = [];
      
      // Check for rapid successive games
      const now = Date.now() / 1000;
      const recentGameCount = recentGames.filter(
        game => now - game.createdAt.toNumber() < 300 // Last 5 minutes
      ).length;
      
      if (recentGameCount > 20) {
        reasons.push('Excessive game frequency');
      }
      
      // Check for unusual win rates
      const wins = recentGames.filter(game => game.gameCompleted && !game.gameActive).length;
      const winRate = wins / recentGames.length;
      
      if (winRate > 0.95 && recentGames.length > 10) {
        reasons.push('Abnormally high win rate');
      }
      
      // Check for consistent betting patterns
      const betAmounts = recentGames.map(game => game.betAmount.toNumber());
      const uniqueBets = new Set(betAmounts);
      
      if (uniqueBets.size === 1 && recentGames.length > 20) {
        reasons.push('Suspicious betting pattern');
      }
      
      return {
        suspicious: reasons.length > 0,
        reasons,
      };
    } catch (error) {
      console.error('Pattern detection failed:', error);
      return { suspicious: false, reasons: [] };
    }
  }
}

export default MinesSmartContract;