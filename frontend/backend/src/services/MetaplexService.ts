import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { Metaplex, keypairIdentity, bundlrStorage } from '@metaplex-foundation/js';
import winston from 'winston';
import NodeCache from 'node-cache';

interface MetaplexConfig {
  connection: Connection;
  wallet: Keypair;
  bundlrAddress?: string;
}

interface NFTMetadata {
  name: string;
  description: string;
  image: string;
  attributes?: Array<{
    trait_type: string;
    value: string | number;
  }>;
  external_url?: string;
  animation_url?: string;
  properties?: {
    category?: string;
    files?: Array<{
      uri: string;
      type: string;
    }>;
  };
}

interface ClipNFT {
  id: string;
  userId: string;
  clipId: string;
  gameType: string;
  metadata: NFTMetadata;
  mintAddress?: string;
  timestamp: number;
  isForSale: boolean;
  price?: number;
}

export class MetaplexService {
  private metaplex: Metaplex;
  private connection: Connection;
  private wallet: Keypair;
  private logger: winston.Logger;
  private cache: NodeCache;
  private initialized: boolean = false;

  // Storage - simplified for clip NFTs only
  private clipNFTs: Map<string, ClipNFT> = new Map();
  private userClipNFTs: Map<string, string[]> = new Map();

  constructor() {
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.json(),
      defaultMeta: { service: 'metaplex-service' }
    });

    this.cache = new NodeCache({
      stdTTL: 3600, // 1 hour
      checkperiod: 300 // 5 minutes
    });
  }

  async initialize(): Promise<void> {
    try {
      // Initialize Solana connection
      const rpcUrl = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
      this.connection = new Connection(rpcUrl, 'confirmed');

      // Load wallet
      const privateKeyString = process.env.METAPLEX_PRIVATE_KEY || process.env.SOLANA_AUTHORITY_PRIVATE_KEY;
      if (!privateKeyString) {
        throw new Error('METAPLEX_PRIVATE_KEY not found in environment');
      }

      const privateKeyBytes = Uint8Array.from(Buffer.from(privateKeyString, 'base64'));
      this.wallet = Keypair.fromSecretKey(privateKeyBytes);

      // Initialize Metaplex
      this.metaplex = Metaplex.make(this.connection)
        .use(keypairIdentity(this.wallet))
        .use(bundlrStorage({
          address: process.env.BUNDLR_ADDRESS || 'https://node1.bundlr.network',
          providerUrl: rpcUrl,
          timeout: 60000,
        }));

      // Test connection
      await this.connection.getSlot();

      this.initialized = true;
      this.logger.info('✅ Metaplex Service initialized');
      this.logger.info(`   Wallet: ${this.wallet.publicKey.toString()}`);
      this.logger.info(`   RPC: ${rpcUrl}`);

    } catch (error) {
      this.logger.error('❌ Metaplex initialization failed:', error);
      throw error;
    }
  }

  /**
   * Create clip NFT (optional feature for premium clips)
   */
  async createClipNFT(params: {
    userId: string;
    clipId: string;
    gameType: string;
    metadata: NFTMetadata;
    isForSale?: boolean;
    price?: number;
  }): Promise<ClipNFT> {
    if (!this.initialized) {
      throw new Error('MetaplexService not initialized');
    }

    try {
      const { userId, clipId, gameType, metadata, isForSale = false, price } = params;
      const nftId = `${userId}_${clipId}_${Date.now()}`;

      // Create clip NFT record
      const clipNFT: ClipNFT = {
        id: nftId,
        userId,
        clipId,
        gameType,
        metadata,
        timestamp: Date.now(),
        isForSale,
        price
      };

      // Store locally (production would mint actual NFT)
      this.clipNFTs.set(nftId, clipNFT);

      // Update user clip NFTs
      let userClipNFTs = this.userClipNFTs.get(userId) || [];
      userClipNFTs.push(nftId);
      this.userClipNFTs.set(userId, userClipNFTs);

      // Cache the clip NFT
      this.cache.set(`clip_nft_${nftId}`, clipNFT, 3600);

      this.logger.info(`🎬 Clip NFT created: ${nftId}`);
      this.logger.info(`   Clip: ${clipId}`);
      this.logger.info(`   Game: ${gameType}`);
      this.logger.info(`   User: ${userId}`);

      // In production, this would mint the actual NFT
      if (process.env.NODE_ENV === 'production') {
        clipNFT.mintAddress = await this.mintClipNFT(clipNFT);
      }

      return clipNFT;
    } catch (error) {
      this.logger.error('Clip NFT creation failed:', error);
      throw error;
    }
  }

  /**
   * Mint clip NFT on Solana
   */
  private async mintClipNFT(clipNFT: ClipNFT): Promise<string> {
    try {
      // Upload metadata to Arweave via Bundlr
      const { uri } = await this.metaplex.nfts().uploadMetadata(clipNFT.metadata);

      // Create NFT
      const { nft } = await this.metaplex.nfts().create({
        name: clipNFT.metadata.name,
        uri,
        sellerFeeBasisPoints: 250, // 2.5% royalty for clips
        symbol: 'GCLIP',
        creators: [
          {
            address: this.wallet.publicKey,
            share: 100,
          },
        ],
        isMutable: false,
        maxSupply: 1, // Unique clip
      });

      this.logger.info(`🎨 Clip NFT minted: ${nft.address.toString()}`);
      this.logger.info(`   Metadata URI: ${uri}`);
      
      return nft.address.toString();
    } catch (error) {
      this.logger.error('Clip NFT minting failed:', error);
      throw error;
    }
  }

  /**
   * Get user clip NFTs
   */
  async getUserClipNFTs(userId: string): Promise<ClipNFT[]> {
    const clipNFTIds = this.userClipNFTs.get(userId) || [];
    const clipNFTs: ClipNFT[] = [];

    for (const id of clipNFTIds) {
      const clipNFT = this.clipNFTs.get(id);
      if (clipNFT) {
        clipNFTs.push(clipNFT);
      }
    }

    return clipNFTs.sort((a, b) => b.timestamp - a.timestamp);
  }

  /**
   * Transfer clip NFT to user wallet
   */
  async transferClipNFT(nftId: string, userWallet: string): Promise<boolean> {
    try {
      const clipNFT = this.clipNFTs.get(nftId);
      if (!clipNFT) {
        throw new Error('Clip NFT not found');
      }

      // In production, transfer NFT to user wallet
      if (clipNFT.mintAddress && process.env.NODE_ENV === 'production') {
        await this.transferNFT(clipNFT.mintAddress, userWallet);
      }

      this.logger.info(`✅ Clip NFT transferred: ${nftId}`);
      this.logger.info(`   Wallet: ${userWallet}`);

      return true;
    } catch (error) {
      this.logger.error(`Clip NFT transfer failed for ${nftId}:`, error);
      throw error;
    }
  }

  /**
   * Transfer NFT to user wallet
   */
  private async transferNFT(mintAddress: string, toWallet: string): Promise<string> {
    try {
      const nft = await this.metaplex.nfts().findByMint({
        mintAddress: new PublicKey(mintAddress)
      });

      const { response } = await this.metaplex.nfts().transfer({
        nftOrSft: nft,
        toOwner: new PublicKey(toWallet),
      });

      this.logger.info(`📤 NFT transferred: ${mintAddress} → ${toWallet}`);
      return response.signature;
    } catch (error) {
      this.logger.error('NFT transfer failed:', error);
      throw error;
    }
  }

  // PRIVATE METHODS - Simplified for clip NFTs only

  /**
   * Get clip NFT statistics
   */
  getStatistics(): any {
    const totalClipNFTs = this.clipNFTs.size;
    const totalUsers = this.userClipNFTs.size;
    const forSaleClipNFTs = Array.from(this.clipNFTs.values())
      .filter(c => c.isForSale).length;

    return {
      totalClipNFTs,
      totalUsers,
      forSaleClipNFTs,
      mintedNFTs: Array.from(this.clipNFTs.values())
        .filter(c => c.mintAddress).length
    };
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    this.logger.info('🛑 Metaplex Service shutdown - Clip NFTs only');
  }
}

export default MetaplexService;