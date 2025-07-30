import { Connection, PublicKey, Transaction, SystemProgram, LAMPORTS_PER_SOL, TransactionInstruction } from '@solana/web3.js';
import * as anchor from '@coral-xyz/anchor';
import { Program, AnchorProvider, web3 } from '@coral-xyz/anchor';

// Contract program ID from the deployed contract
const PROGRAM_ID = new PublicKey('3ecQXNfxCfy4uCWA86XTD2hW4A2E4vmr17iT6pMNG2c1');

export class SolanaGameContract {
  private connection: Connection;
  private provider: AnchorProvider | null = null;
  private program: Program | null = null;

  constructor(connection: Connection) {
    this.connection = connection;
  }

  async initialize(provider: AnchorProvider): Promise<void> {
    this.provider = provider;
    
    // Load the IDL (Interface Definition Language) for the contract
    const idl = {
      "address": "3ecQXNfxCfy4uCWA86XTD2hW4A2E4vmr17iT6pMNG2c1",
      "metadata": {
        "name": "gamegains_contracts",
        "version": "0.1.0",
        "spec": "0.1.0",
        "description": "Created with Anchor"
      },
      "instructions": [
        {
          "name": "initialize",
          "discriminator": [175, 175, 109, 31, 13, 152, 155, 237],
          "accounts": [],
          "args": []
        }
      ]
    };
    console.log('Contract IDL: ', idl);
    console.log('Program ID: ', PROGRAM_ID);
    console.log('Provider: ', provider);
    this.program = new Program(idl as any, PROGRAM_ID, provider);
    console.log('🎮 Solana Game Contract initialized');
  }

  async createGameTransaction(
    playerPubkey: PublicKey,
    betAmount: number,
    gameType: string = 'blackjack'
  ): Promise<string> {
    if (!this.provider || !this.program) {
      throw new Error('Contract not initialized');
    }

    console.log(`🎮 Creating ${gameType} game transaction for ${betAmount} SOL`);

    try {
      // Create a simple transaction that transfers the bet amount to the contract
      // This is a placeholder until we have more complex contract functions
      const transaction = new Transaction();
      
      // Add unique memo to make each transaction different
      const gameId = `${gameType}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const memoInstruction = new TransactionInstruction({
        keys: [],
        programId: new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),
        data: new TextEncoder().encode(`GameGains:${gameId}:${betAmount}SOL`),
      });
      transaction.add(memoInstruction);
      
      // Add bet transfer instruction
      transaction.add(
        SystemProgram.transfer({
          fromPubkey: playerPubkey,
          toPubkey: PROGRAM_ID, // For now, send to program ID
          lamports: betAmount * LAMPORTS_PER_SOL,
        })
      );

      // Get fresh blockhash and sign transaction
      const { blockhash } = await this.connection.getLatestBlockhash('finalized');
      transaction.recentBlockhash = blockhash;
      transaction.feePayer = playerPubkey;

      // Send and confirm the transaction
      let signature: string;
      try {
        signature = await this.provider.sendAndConfirm(transaction, [], {
          commitment: 'confirmed',
          maxRetries: 3
        });
        
        // Wait for finalization before returning
        console.log('🎮 Waiting for transaction finalization...');
        await this.connection.confirmTransaction(signature, 'finalized');
        
        await this.checkTransactionStatus(signature);
      } catch (error) {
        console.error('Error sending transaction:', error);
        throw new Error(`Transaction failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
      
      console.log(`🎮 Game creation transaction sent: ${signature}`);
      console.log('🎮 Transaction details for backend verification:');
      console.log('  - Signature:', signature);
      console.log('  - Network:', this.connection.rpcEndpoint);
      console.log('  - Game ID:', gameId);
      return signature;

    } catch (error) {
      console.error('🎮 Game creation failed:', error);
      throw new Error(`Game creation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  private async checkTransactionStatus(signature: string): Promise<void> {
    const status = await this.connection.getSignatureStatus(signature);
    
    if (status?.value?.err) {
      throw new Error(`Transaction failed with error: ${JSON.stringify(status.value.err)}`);
    }
    
    if (status?.value?.confirmationStatus !== 'confirmed' && status?.value?.confirmationStatus !== 'finalized') {
      console.warn(`🎮 Transaction may not be fully confirmed yet. Status: ${status?.value?.confirmationStatus}`);
    }
  }


  async getContractBalance(): Promise<number> {
    try {
      const balance = await this.connection.getBalance(PROGRAM_ID);
      return balance / LAMPORTS_PER_SOL;
    } catch (error) {
      console.error('Error getting contract balance:', error);
      return 0;
    }
  }

  async callInitialize(): Promise<string> {
    if (!this.provider || !this.program) {
      throw new Error('Contract not initialized');
    }

    try {
      // Call the initialize function on the contract
      const tx = await this.program.methods.initialize().rpc();
      console.log('🎮 Contract initialized:', tx);
      return tx;
    } catch (error) {
      console.error('🎮 Contract initialization failed:', error);
      throw error;
    }
  }
}
