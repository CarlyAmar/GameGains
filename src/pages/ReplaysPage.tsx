import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { 
  Play, Pause, Download, Share2, Star, Trophy, Clock, Eye,
  Filter, Search, Grid, List, Calendar, Tag, Users, Heart,
  Award, Zap, TrendingUp, Video, Camera, Upload, Trash2,
  Edit3, Copy, ExternalLink, ChevronDown, MoreHorizontal,
  Bookmark, Flag, Volume2, VolumeX, Maximize, Settings, Lock
} from 'lucide-react';
import { useSecureWallet } from '../contexts/SecureWalletProvider';
import { PublicKey, Connection } from '@solana/web3.js';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import { shadowDriveService, StoredClip, ClipStorageData } from '../services/ShadowDriveService';

// Use StoredClip from ShadowDriveService instead of GameClip interface
type GameClip = StoredClip & {
  player: string;
  playerEns?: string;
  game: string;
  thumbnail: string; // Shadow Drive URL
  attributes: {
    trait_type: string;
    value: string | number;
  }[];
  price?: number; // SOL price if for sale
  isForSale: boolean;
  owner: string;
  creator: string;
  royalties: number; // percentage
  verificationStatus: 'pending' | 'verified' | 'featured';
  collections?: string[];
}

interface ClipCollection {
  id: string;
  name: string;
  description: string;
  creator: string;
  clips: string[]; // clip IDs
  thumbnail: string;
  isPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface StreamerHighlight {
  id: string;
  streamerId: string;
  streamerName: string;
  clipId: string;
  timestamp: Date;
  context: string;
  viewerCount: number;
  chatMessages: number;
  isLive: boolean;
}

const ReplaysPage: React.FC = () => {
  const { 
    connected: isConnected, 
    publicKey,
    authenticated,
    balance,
    signSecureTransaction,
    signSecureMessage,
    securityLevel,
    riskScore,
    validateSecurity,
    reportSecurityEvent
  } = useSecureWallet();

  const [clips, setClips] = useState<GameClip[]>([]);
  const [collections, setCollections] = useState<ClipCollection[]>([]);
  const [streamerHighlights, setStreamerHighlights] = useState<StreamerHighlight[]>([]);
  const [filteredClips, setFilteredClips] = useState<GameClip[]>([]);
  const [selectedClip, setSelectedClip] = useState<GameClip | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy] = useState<'recent' | 'popular' | 'value' | 'rarity'>('recent');
  const [filterGame, setFilterGame] = useState<string>('all');
  const [filterRarity, setFilterRarity] = useState<string>('all');
  const [filterTimeframe, setFilterTimeframe] = useState<'24h' | '7d' | '30d' | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [showClipModal, setShowClipModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [userClips, setUserClips] = useState<GameClip[]>([]);
  const [activeTab, setActiveTab] = useState<'discover' | 'trending' | 'my-clips' | 'collections'>('discover');
  const [storageInitialized, setStorageInitialized] = useState(false);
  const [createClipData, setCreateClipData] = useState<{
    title: string;
    description: string;
    gameType: string;
    videoFile: File | null;
    thumbnailFile: File | null;
    duration: number;
    winAmount: number;
    multiplier?: number;
    betAmount: number;
    isWin: boolean;
    tags: string[];
  }>({ 
    title: '', 
    description: '', 
    gameType: 'crash', 
    videoFile: null, 
    thumbnailFile: null, 
    duration: 0, 
    winAmount: 0, 
    betAmount: 0, 
    isWin: false, 
    tags: [] 
  });

  // Initialize storage service and load clips
  useEffect(() => {
    const initializeStorage = async () => {
      try {
        await shadowDriveService.initialize();
        setStorageInitialized(true);
        await loadClips();
      } catch (error) {
        console.error('Failed to initialize storage service:', error);
        // Show empty state if storage unavailable
        setClips([]);
        setUserClips([]);
      }
    };

    initializeStorage();
  }, []);

  // Filter and sort clips
  useEffect(() => {
    let filtered = clips;

    // Apply search filter
    if (searchQuery) {
      filtered = filtered.filter(clip => 
        clip.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        clip.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        clip.tags.some(tag => tag.toLowerCase().includes(searchQuery.toLowerCase()))
      );
    }

    // Apply game filter
    if (filterGame !== 'all') {
      filtered = filtered.filter(clip => clip.gameType === filterGame);
    }

    // Apply rarity filter
    if (filterRarity !== 'all') {
      filtered = filtered.filter(clip => clip.rarity === filterRarity);
    }

    // Apply timeframe filter
    if (filterTimeframe !== 'all') {
      const now = new Date();
      const timeLimit = new Date();
      switch (filterTimeframe) {
        case '24h':
          timeLimit.setHours(now.getHours() - 24);
          break;
        case '7d':
          timeLimit.setDate(now.getDate() - 7);
          break;
        case '30d':
          timeLimit.setDate(now.getDate() - 30);
          break;
      }
      filtered = filtered.filter(clip => clip.timestamp >= timeLimit);
    }

    // Apply sorting
    filtered = [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'recent':
          return b.timestamp.getTime() - a.timestamp.getTime();
        case 'popular':
          return (b.views + b.likes) - (a.views + a.likes);
        case 'value':
          return b.winAmount - a.winAmount;
        case 'rarity':
          const rarityOrder = { 'legendary': 4, 'epic': 3, 'rare': 2, 'common': 1 };
          return rarityOrder[b.rarity] - rarityOrder[a.rarity];
        default:
          return 0;
      }
    });

    setFilteredClips(filtered);
  }, [clips, searchQuery, filterGame, filterRarity, filterTimeframe, sortBy]);

  // Load clips from storage service
  const loadClips = useCallback(async () => {
    if (!storageInitialized) return;
    
    try {
      const [publicClips, userClipsData] = await Promise.all([
        shadowDriveService.getPublicClips({
          sortBy,
          gameType: filterGame !== 'all' ? filterGame : undefined,
          rarity: filterRarity !== 'all' ? filterRarity : undefined,
          timeframe: filterTimeframe !== 'all' ? filterTimeframe : undefined
        }),
        publicKey ? shadowDriveService.getUserClips(publicKey.toString()) : Promise.resolve([])
      ]);

      // Convert StoredClip to GameClip format
      const convertToGameClip = (storedClip: StoredClip): GameClip => ({
        ...storedClip,
        player: storedClip.userId,
        game: storedClip.gameType,
        thumbnail: storedClip.thumbnailUrl || storedClip.videoUrl,
        attributes: [
          { trait_type: 'Game', value: storedClip.gameType },
          { trait_type: 'Win Amount', value: `${storedClip.winAmount.toLocaleString()} SOL` },
          { trait_type: 'Rarity', value: storedClip.rarity },
          ...(storedClip.multiplier ? [{ trait_type: 'Multiplier', value: storedClip.multiplier }] : [])
        ],
        isForSale: false,
        owner: storedClip.userId,
        creator: storedClip.userId,
        royalties: 2.5,
        verificationStatus: 'verified' as const
      });

      const gameClips = publicClips.map(convertToGameClip);
      const userGameClips = userClipsData.map(convertToGameClip);

      setClips(gameClips);
      setUserClips(userGameClips);
    } catch (error) {
      console.error('Failed to load clips from storage service:', error);
      // Show empty state on error
      setClips([]);
      setUserClips([]);
    }
  }, [storageInitialized, publicKey, sortBy, filterGame, filterRarity, filterTimeframe]);


  // Reload clips when filters change
  useEffect(() => {
    if (storageInitialized) {
      loadClips();
    }
  }, [loadClips]);

  const handleCreateClip = useCallback(async () => {
    if (!isConnected || !authenticated || !storageInitialized) {
      reportSecurityEvent('unauthorized_clip_creation', 'high');
      return;
    }

    if (!createClipData.videoFile || !createClipData.title) {
      alert('Please provide a video file and title');
      return;
    }

    setIsCreating(true);
    try {
      // Validate security
      const security = await validateSecurity();
      if (security.riskLevel === 'high') {
        throw new Error('Security validation failed');
      }

      const clipStorageData: ClipStorageData = {
        clipId: `clip-${Date.now()}`,
        userId: publicKey?.toString() || '',
        gameType: createClipData.gameType,
        videoFile: createClipData.videoFile,
        thumbnailFile: createClipData.thumbnailFile || undefined,
        metadata: {
          title: createClipData.title,
          description: createClipData.description,
          duration: createClipData.duration,
          winAmount: createClipData.winAmount,
          multiplier: createClipData.multiplier,
          betAmount: createClipData.betAmount,
          isWin: createClipData.isWin,
          rarity: determineRarity({
            multiplier: createClipData.multiplier,
            winAmount: createClipData.winAmount
          }),
          tags: createClipData.tags,
          gameData: {
            gameType: createClipData.gameType,
            timestamp: new Date().toISOString()
          }
        }
      };

      // Upload clip to secure storage
      const storedClip = await shadowDriveService.uploadClip(clipStorageData, {
        publicKey,
        signMessage: signSecureMessage
      });

      // Convert to GameClip format
      const newClip: GameClip = {
        ...storedClip,
        player: storedClip.userId,
        game: storedClip.gameType,
        thumbnail: storedClip.thumbnailUrl || storedClip.videoUrl,
        attributes: [
          { trait_type: 'Game', value: storedClip.gameType },
          { trait_type: 'Win Amount', value: `${storedClip.winAmount.toLocaleString()} SOL` },
          { trait_type: 'Rarity', value: storedClip.rarity },
          ...(storedClip.multiplier ? [{ trait_type: 'Multiplier', value: storedClip.multiplier }] : [])
        ],
        isForSale: false,
        owner: storedClip.userId,
        creator: storedClip.userId,
        royalties: 2.5,
        verificationStatus: 'pending' as const
      };

      setClips(prev => [newClip, ...prev]);
      setUserClips(prev => [newClip, ...prev]);

      reportSecurityEvent('clip_created', 'low', {
        clipId: newClip.id,
        game: newClip.game,
        shdwFileId: newClip.shdwFileId
      });

      // Reset form
      setCreateClipData({
        title: '',
        description: '',
        gameType: 'crash',
        videoFile: null,
        thumbnailFile: null,
        duration: 0,
        winAmount: 0,
        betAmount: 0,
        isWin: false,
        tags: []
      });

    } catch (error) {
      console.error('Failed to create clip:', error);
      reportSecurityEvent('clip_creation_failed', 'medium', { error: error.message });
      alert(`Failed to create clip: ${error.message}`);
    } finally {
      setIsCreating(false);
      setShowCreateModal(false);
    }
  }, [isConnected, authenticated, storageInitialized, publicKey, signSecureMessage, validateSecurity, reportSecurityEvent, createClipData]);

  const determineRarity = (gameSession: any): 'common' | 'rare' | 'epic' | 'legendary' => {
    if (gameSession.multiplier >= 1000 || gameSession.winAmount >= 10000) return 'legendary';
    if (gameSession.multiplier >= 100 || gameSession.winAmount >= 1000) return 'epic';
    if (gameSession.multiplier >= 10 || gameSession.winAmount >= 100) return 'rare';
    return 'common';
  };

  const handleLikeClip = useCallback(async (clipId: string) => {
    if (!isConnected || !storageInitialized) return;

    try {
      // Update engagement metrics
      await shadowDriveService.updateEngagement(clipId, 'like');

      // Update local state
      setClips(prev => prev.map(clip => 
        clip.id === clipId 
          ? { ...clip, likes: clip.likes + 1 }
          : clip
      ));
    } catch (error) {
      console.error('Failed to like clip:', error);
    }
  }, [isConnected, storageInitialized]);

  const handleShareClip = useCallback(async (clip: GameClip) => {
    try {
      await navigator.share({
        title: clip.title,
        text: clip.description,
        url: `${window.location.origin}/replays/${clip.id}`
      });

      setClips(prev => prev.map(c => 
        c.id === clip.id 
          ? { ...c, shares: c.shares + 1 }
          : c
      ));
    } catch (error) {
      // Fallback to clipboard
      await navigator.clipboard.writeText(`${window.location.origin}/replays/${clip.id}`);
    }
  }, []);

  const getRarityColor = (rarity: string) => {
    switch (rarity) {
      case 'legendary': return '#FFD700';
      case 'epic': return '#9D4EDD';
      case 'rare': return '#0EA5E9';
      case 'common': return '#6B7280';
      default: return '#6B7280';
    }
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const renderClipCard = (clip: GameClip) => (
    <Card 
      key={clip.id} 
      variant="elevated" 
      padding="none" 
      hover 
      className="overflow-hidden cursor-pointer group"
      onClick={() => {
        setSelectedClip(clip);
        setShowClipModal(true);
      }}
    >
      <div className="relative">
        {/* Thumbnail */}
        <div className="aspect-video bg-gray-800 relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-gray-700 to-gray-900 flex items-center justify-center">
            <Video className="w-16 h-16 text-gray-500" />
          </div>
          
          {/* Overlay */}
          <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-50 transition-all duration-300 flex items-center justify-center">
            <Play className="w-12 h-12 text-white opacity-0 group-hover:opacity-100 transition-all duration-300" />
          </div>

          {/* Duration */}
          <div className="absolute bottom-2 right-2 bg-black bg-opacity-75 text-white text-xs px-2 py-1 rounded">
            {formatDuration(clip.duration)}
          </div>

          {/* Rarity Badge */}
          <div 
            className="absolute top-2 left-2 px-2 py-1 rounded text-xs font-bold text-black"
            style={{ backgroundColor: getRarityColor(clip.rarity) }}
          >
            {clip.rarity.toUpperCase()}
          </div>

          {/* Verification Badge */}
          {clip.verificationStatus === 'featured' && (
            <div className="absolute top-2 right-2 bg-[#FFD300] text-black px-2 py-1 rounded text-xs font-bold">
              FEATURED
            </div>
          )}
        </div>

        {/* Content */}
        <div className="p-4 space-y-3">
          <div>
            <h3 className="text-lg font-bold text-white line-clamp-2">{clip.title}</h3>
            <p className="text-sm text-gray-400 line-clamp-2 mt-1">{clip.description}</p>
          </div>

          {/* Game Info */}
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <span className="bg-[#FFD300] text-black px-2 py-1 rounded text-xs font-bold">
                {clip.game}
              </span>
              {clip.multiplier && (
                <span className="bg-green-500 text-white px-2 py-1 rounded text-xs font-bold">
                  {clip.multiplier}x
                </span>
              )}
            </div>
            <div className="text-right">
              <div className="text-[#FFD300] font-bold">
                {clip.winAmount > 0 ? `+${clip.winAmount.toLocaleString()} SOL` : 'Loss'}
              </div>
            </div>
          </div>

          {/* Stats */}
          <div className="flex items-center justify-between text-sm text-gray-400">
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-1">
                <Eye className="w-4 h-4" />
                <span>{clip.views.toLocaleString()}</span>
              </div>
              <div className="flex items-center space-x-1">
                <Heart className="w-4 h-4" />
                <span>{clip.likes.toLocaleString()}</span>
              </div>
              <div className="flex items-center space-x-1">
                <Share2 className="w-4 h-4" />
                <span>{clip.shares}</span>
              </div>
            </div>
            <div className="text-xs">
              {new Date(clip.timestamp).toLocaleDateString()}
            </div>
          </div>

          {/* Price */}
          {clip.isForSale && clip.price && (
            <div className="flex items-center justify-between pt-2 border-t border-gray-700">
              <span className="text-sm text-gray-400">Price:</span>
              <span className="text-[#FFD300] font-bold">{clip.price} SOL</span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );

  if (!isConnected) {
    return (
      <div className="min-h-screen bg-[#0C0C0C] text-white p-6">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-4xl font-bold text-[#FFD300] mb-2">Game Replays & Clips</h1>
              <p className="text-gray-400">Discover, create, and trade epic gaming moments as NFTs</p>
            </div>
            <div className="flex items-center space-x-4">
              <Button
                variant="primary"
                icon={<Upload className="w-4 h-4" />}
                disabled={true}
              >
                Create Clip
              </Button>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center space-x-6 border-b border-gray-700">
            {[
              { key: 'discover', label: 'Discover', icon: <Search className="w-4 h-4" /> },
              { key: 'trending', label: 'Trending', icon: <TrendingUp className="w-4 h-4" /> },
              { key: 'my-clips', label: 'My Clips', icon: <Video className="w-4 h-4" /> },
              { key: 'collections', label: 'Collections', icon: <Grid className="w-4 h-4" /> }
            ].map(tab => (
              <button
                key={tab.key}
                className={`flex items-center space-x-2 px-4 py-3 font-medium transition-colors border-b-2 ${
                  activeTab === tab.key
                    ? 'text-[#FFD300] border-[#FFD300]'
                    : 'text-gray-400 border-transparent hover:text-white'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Connect Wallet Overlay */}
        <div className="relative">
          <div className="absolute inset-0 bg-black/50 z-10 flex items-center justify-center">
            <div className="text-center bg-gray-800 p-8 rounded-xl">
              <Lock className="w-16 h-16 text-gray-600 mx-auto mb-4" />
              <h2 className="text-2xl font-bold text-gray-400 mb-2">Connect Your Wallet</h2>
              <p className="text-gray-500">Please connect your wallet to access Game Replays & Clips</p>
            </div>
          </div>
          
          {/* Blurred Clips Preview */}
          <div className="blur-sm pointer-events-none">
            {/* Filters */}
            <div className="mb-6 flex flex-wrap items-center gap-4">
              <div className="max-w-xs">
                <div className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-400">
                  Search clips...
                </div>
              </div>
              <select className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white">
                <option>All Games</option>
                <option>Crash</option>
                <option>Dice</option>
                <option>Blackjack</option>
              </select>
              <select className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white">
                <option>All Rarities</option>
                <option>Common</option>
                <option>Rare</option>
                <option>Epic</option>
                <option>Legendary</option>
              </select>
              <select className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white">
                <option>All Time</option>
                <option>Last 24 Hours</option>
                <option>Last 7 Days</option>
                <option>Last 30 Days</option>
              </select>
              <div className="flex items-center space-x-2 ml-auto">
                <button className="p-2 rounded bg-[#FFD300] text-black">
                  <Grid className="w-4 h-4" />
                </button>
                <button className="p-2 rounded bg-gray-800 text-gray-400">
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Clips Grid */}
            <div className="grid gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({length: 8}).map((_, i) => (
                <Card key={i} variant="elevated" padding="none" className="overflow-hidden group">
                  <div className="relative">
                    <div className="aspect-video bg-gray-800 relative overflow-hidden">
                      <div className="absolute inset-0 bg-gradient-to-br from-gray-700 to-gray-900 flex items-center justify-center">
                        <Video className="w-16 h-16 text-gray-500" />
                      </div>
                      <div className="absolute bottom-2 right-2 bg-black bg-opacity-75 text-white text-xs px-2 py-1 rounded">
                        1:45
                      </div>
                      <div className="absolute top-2 left-2 px-2 py-1 rounded text-xs font-bold text-black bg-yellow-400">
                        EPIC
                      </div>
                    </div>
                    <div className="p-4 space-y-3">
                      <div>
                        <h3 className="text-lg font-bold text-white line-clamp-2">Epic Game Clip {i + 1}</h3>
                        <p className="text-sm text-gray-400 line-clamp-2 mt-1">Amazing gaming moment captured</p>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="bg-[#FFD300] text-black px-2 py-1 rounded text-xs font-bold">
                            Crash
                          </span>
                          <span className="bg-green-500 text-white px-2 py-1 rounded text-xs font-bold">
                            100x
                          </span>
                        </div>
                        <div className="text-right">
                          <div className="text-[#FFD300] font-bold">+1,000 SOL</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-sm text-gray-400">
                        <div className="flex items-center space-x-4">
                          <div className="flex items-center space-x-1">
                            <Eye className="w-4 h-4" />
                            <span>1.2k</span>
                          </div>
                          <div className="flex items-center space-x-1">
                            <Heart className="w-4 h-4" />
                            <span>84</span>
                          </div>
                        </div>
                        <div className="text-xs">2 days ago</div>
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0C0C0C] text-white p-6">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-4xl font-bold text-[#FFD300] mb-2">Game Replays & Clips</h1>
            <p className="text-gray-400">Discover, create, and trade epic gaming moments as NFTs</p>
          </div>
          <div className="flex items-center space-x-4">
            <Button
              variant="primary"
              onClick={() => setShowCreateModal(true)}
              icon={<Upload className="w-4 h-4" />}
              disabled={isCreating}
            >
              {isCreating ? 'Creating...' : 'Create Clip'}
            </Button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center space-x-6 border-b border-gray-700">
          {[
            { key: 'discover', label: 'Discover', icon: <Search className="w-4 h-4" /> },
            { key: 'trending', label: 'Trending', icon: <TrendingUp className="w-4 h-4" /> },
            { key: 'my-clips', label: 'My Clips', icon: <Video className="w-4 h-4" /> },
            { key: 'collections', label: 'Collections', icon: <Grid className="w-4 h-4" /> }
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as any)}
              className={`flex items-center space-x-2 px-4 py-3 font-medium transition-colors border-b-2 ${
                activeTab === tab.key
                  ? 'text-[#FFD300] border-[#FFD300]'
                  : 'text-gray-400 border-transparent hover:text-white'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search clips..."
          className="max-w-xs"
          icon={<Search className="w-4 h-4" />}
        />

        <select
          value={filterGame}
          onChange={(e) => setFilterGame(e.target.value)}
          className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white"
        >
          <option value="all">All Games</option>
          <option value="crash">Crash</option>
          <option value="dice">Dice</option>
          <option value="blackjack">Blackjack</option>
          <option value="plinko">Plinko</option>
          <option value="roulette">Roulette</option>
          <option value="wheel">Wheel</option>
          <option value="limbo">Limbo</option>
          <option value="mines">Mines</option>
          <option value="hilo">HiLo</option>
        </select>

        <select
          value={filterRarity}
          onChange={(e) => setFilterRarity(e.target.value)}
          className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white"
        >
          <option value="all">All Rarities</option>
          <option value="common">Common</option>
          <option value="rare">Rare</option>
          <option value="epic">Epic</option>
          <option value="legendary">Legendary</option>
        </select>

        <select
          value={filterTimeframe}
          onChange={(e) => setFilterTimeframe(e.target.value as any)}
          className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white"
        >
          <option value="all">All Time</option>
          <option value="24h">Last 24 Hours</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as any)}
          className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white"
        >
          <option value="recent">Most Recent</option>
          <option value="popular">Most Popular</option>
          <option value="value">Highest Value</option>
          <option value="rarity">Rarest</option>
        </select>

        <div className="flex items-center space-x-2 ml-auto">
          <button
            onClick={() => setViewMode('grid')}
            className={`p-2 rounded ${viewMode === 'grid' ? 'bg-[#FFD300] text-black' : 'bg-gray-800 text-gray-400'}`}
          >
            <Grid className="w-4 h-4" />
          </button>
          <button
            onClick={() => setViewMode('list')}
            className={`p-2 rounded ${viewMode === 'list' ? 'bg-[#FFD300] text-black' : 'bg-gray-800 text-gray-400'}`}
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className={`grid gap-6 ${viewMode === 'grid' ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : 'grid-cols-1'}`}>
        {filteredClips.map(renderClipCard)}
      </div>

      {/* Empty State */}
      {filteredClips.length === 0 && (
        <div className="text-center py-12">
          <Video className="w-16 h-16 text-gray-600 mx-auto mb-4" />
          <h3 className="text-xl font-semibold text-gray-400 mb-2">No clips found</h3>
          <p className="text-gray-500">Try adjusting your filters or create your first clip!</p>
        </div>
      )}

      {/* Clip Modal */}
      <Modal
        isOpen={showClipModal}
        onClose={() => setShowClipModal(false)}
        title={selectedClip?.title || 'Clip Details'}
        size="large"
      >
        {selectedClip && (
          <div className="space-y-6">
            {/* Video Player */}
            <div className="aspect-video bg-gray-800 rounded-lg flex items-center justify-center">
              <div className="text-center">
                <Video className="w-16 h-16 text-gray-500 mx-auto mb-4" />
                <p className="text-gray-400">Video player would be integrated here</p>
                <p className="text-sm text-gray-500">File ID: {selectedClip.shdwFileId}</p>
              </div>
            </div>

            {/* Clip Info */}
            <div className="space-y-4">
              <div>
                <h3 className="text-2xl font-bold text-white">{selectedClip.title}</h3>
                <p className="text-gray-400 mt-2">{selectedClip.description}</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-sm text-gray-400">Game:</span>
                  <div className="text-[#FFD300] font-semibold">{selectedClip.game}</div>
                </div>
                <div>
                  <span className="text-sm text-gray-400">Rarity:</span>
                  <div style={{ color: getRarityColor(selectedClip.rarity) }} className="font-semibold">
                    {selectedClip.rarity.toUpperCase()}
                  </div>
                </div>
                <div>
                  <span className="text-sm text-gray-400">Win Amount:</span>
                  <div className="text-white font-semibold">{selectedClip.winAmount.toLocaleString()} SOL</div>
                </div>
                <div>
                  <span className="text-sm text-gray-400">Duration:</span>
                  <div className="text-white font-semibold">{formatDuration(selectedClip.duration)}</div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center space-x-4 pt-4 border-t border-gray-700">
                <Button
                  variant="secondary"
                  onClick={() => handleLikeClip(selectedClip.id)}
                  icon={<Heart className="w-4 h-4" />}
                >
                  Like ({selectedClip.likes})
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => handleShareClip(selectedClip)}
                  icon={<Share2 className="w-4 h-4" />}
                >
                  Share
                </Button>
                {selectedClip.isForSale && selectedClip.price && (
                  <Button
                    variant="primary"
                    disabled={!isConnected}
                  >
                    Buy for {selectedClip.price} SOL
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Create Clip Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create New Clip"
        size="large"
      >
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Basic Info */}
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Title</label>
                <Input
                  value={createClipData.title}
                  onChange={(e) => setCreateClipData(prev => ({ ...prev, title: e.target.value }))}
                  placeholder="Enter clip title..."
                  className="w-full"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Description</label>
                <textarea
                  value={createClipData.description}
                  onChange={(e) => setCreateClipData(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Describe your epic moment..."
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white min-h-[100px] resize-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Game Type</label>
                <select
                  value={createClipData.gameType}
                  onChange={(e) => setCreateClipData(prev => ({ ...prev, gameType: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white"
                >
                  <option value="crash">Crash</option>
                  <option value="dice">Dice</option>
                  <option value="blackjack">Blackjack</option>
                  <option value="plinko">Plinko</option>
                  <option value="roulette">Roulette</option>
                  <option value="wheel">Wheel</option>
                  <option value="limbo">Limbo</option>
                  <option value="mines">Mines</option>
                  <option value="hilo">HiLo</option>
                </select>
              </div>
            </div>

            {/* Game Data */}
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Duration (seconds)</label>
                  <Input
                    type="number"
                    value={createClipData.duration}
                    onChange={(e) => setCreateClipData(prev => ({ ...prev, duration: parseInt(e.target.value) || 0 }))}
                    placeholder="30"
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Win Amount (SOL)</label>
                  <Input
                    type="number"
                    step="0.01"
                    value={createClipData.winAmount}
                    onChange={(e) => setCreateClipData(prev => ({ ...prev, winAmount: parseFloat(e.target.value) || 0 }))}
                    placeholder="1000"
                    className="w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Bet Amount (SOL)</label>
                  <Input
                    type="number"
                    step="0.01"
                    value={createClipData.betAmount}
                    onChange={(e) => setCreateClipData(prev => ({ ...prev, betAmount: parseFloat(e.target.value) || 0 }))}
                    placeholder="10"
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Multiplier</label>
                  <Input
                    type="number"
                    step="0.01"
                    value={createClipData.multiplier || ''}
                    onChange={(e) => setCreateClipData(prev => ({ ...prev, multiplier: parseFloat(e.target.value) || undefined }))}
                    placeholder="100"
                    className="w-full"
                  />
                </div>
              </div>

              <div className="flex items-center space-x-4">
                <label className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    checked={createClipData.isWin}
                    onChange={(e) => setCreateClipData(prev => ({ ...prev, isWin: e.target.checked }))}
                    className="rounded"
                  />
                  <span className="text-sm text-gray-300">Winning Play</span>
                </label>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Tags (comma separated)</label>
                <Input
                  value={createClipData.tags.join(', ')}
                  onChange={(e) => setCreateClipData(prev => ({ 
                    ...prev, 
                    tags: e.target.value.split(',').map(tag => tag.trim()).filter(tag => tag) 
                  }))}
                  placeholder="epic, big-win, legendary"
                  className="w-full"
                />
              </div>
            </div>
          </div>

          {/* File Uploads */}
          <div className="border-t border-gray-700 pt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Video File <span className="text-red-400">*</span>
              </label>
              <div className="border-2 border-dashed border-gray-600 rounded-lg p-6 text-center">
                {createClipData.videoFile ? (
                  <div className="space-y-2">
                    <Video className="w-8 h-8 text-[#FFD300] mx-auto" />
                    <p className="text-sm text-gray-300">{createClipData.videoFile.name}</p>
                    <p className="text-xs text-gray-500">
                      {(createClipData.videoFile.size / (1024 * 1024)).toFixed(2)} MB
                    </p>
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={() => setCreateClipData(prev => ({ ...prev, videoFile: null }))}
                    >
                      Remove
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Upload className="w-8 h-8 text-gray-500 mx-auto" />
                    <p className="text-sm text-gray-300">Click to upload video file</p>
                    <p className="text-xs text-gray-500">MP4, WebM, or MOV (max 100MB)</p>
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setCreateClipData(prev => ({ ...prev, videoFile: file }));
                        }
                      }}
                      className="hidden"
                      id="video-upload"
                    />
                    <label htmlFor="video-upload">
                      <Button variant="secondary" size="small" as="span">
                        Choose File
                      </Button>
                    </label>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Thumbnail (Optional)
              </label>
              <div className="border-2 border-dashed border-gray-600 rounded-lg p-4 text-center">
                {createClipData.thumbnailFile ? (
                  <div className="space-y-2">
                    <Camera className="w-6 h-6 text-[#FFD300] mx-auto" />
                    <p className="text-sm text-gray-300">{createClipData.thumbnailFile.name}</p>
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={() => setCreateClipData(prev => ({ ...prev, thumbnailFile: null }))}
                    >
                      Remove
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Camera className="w-6 h-6 text-gray-500 mx-auto" />
                    <p className="text-sm text-gray-300">Upload custom thumbnail</p>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setCreateClipData(prev => ({ ...prev, thumbnailFile: file }));
                        }
                      }}
                      className="hidden"
                      id="thumbnail-upload"
                    />
                    <label htmlFor="thumbnail-upload">
                      <Button variant="secondary" size="small" as="span">
                        Choose Image
                      </Button>
                    </label>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between pt-6 border-t border-gray-700">
            <p className="text-sm text-gray-400">
              {storageInitialized 
                ? 'Files will be securely stored and encrypted' 
                : 'Storage service unavailable - demo mode'
              }
            </p>
            <div className="flex items-center space-x-4">
              <Button
                variant="secondary"
                onClick={() => setShowCreateModal(false)}
                disabled={isCreating}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleCreateClip}
                disabled={isCreating || !createClipData.videoFile || !createClipData.title}
                icon={isCreating ? <Upload className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              >
                {isCreating ? 'Uploading...' : 'Create Clip'}
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default ReplaysPage;