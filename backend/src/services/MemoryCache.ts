import winston from 'winston';
import NodeCache from 'node-cache';
import { EventEmitter } from 'events';

interface CacheOptions {
  stdTTL?: number;
  checkperiod?: number;
  useClones?: boolean;
  deleteOnExpire?: boolean;
  enableLogs?: boolean;
}

interface CacheStats {
  keys: number;
  hits: number;
  misses: number;
  hitRate: number;
  size: number;
}

interface CacheItem {
  key: string;
  value: any;
  ttl: number;
  size: number;
  created: number;
  accessed: number;
  hits: number;
}

export class MemoryCache extends EventEmitter {
  private cache: NodeCache;
  private logger: winston.Logger;
  private stats: {
    hits: number;
    misses: number;
    sets: number;
    deletes: number;
    totalSize: number;
  };
  private maxMemory: number;
  private compressionEnabled: boolean;

  constructor(options: CacheOptions = {}) {
    super();

    this.cache = new NodeCache({
      stdTTL: options.stdTTL || 600, // 10 minutes default
      checkperiod: options.checkperiod || 120, // 2 minutes
      useClones: options.useClones !== false,
      deleteOnExpire: options.deleteOnExpire !== false,
      errorOnMissing: false
    });

    this.logger = winston.createLogger({
      level: options.enableLogs ? 'debug' : 'warn',
      format: winston.format.json(),
      defaultMeta: { service: 'memory-cache' }
    });

    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0,
      totalSize: 0
    };

    this.maxMemory = parseInt(process.env.CACHE_MAX_MEMORY || '134217728'); // 128MB default
    this.compressionEnabled = process.env.CACHE_COMPRESSION === 'true';

    this.setupEventHandlers();
    this.logger.info('💾 Memory Cache initialized');
    this.logger.info(`   Max Memory: ${this.formatBytes(this.maxMemory)}`);
    this.logger.info(`   Default TTL: ${options.stdTTL || 600}s`);
    this.logger.info(`   Compression: ${this.compressionEnabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Get value from cache
   */
  get<T = any>(key: string): T | undefined {
    try {
      const value = this.cache.get(key);
      
      if (value !== undefined) {
        this.stats.hits++;
        this.emit('hit', key);
        
        // Decompress if needed
        if (this.compressionEnabled && this.isCompressed(value)) {
          return this.decompress(value) as T;
        }
        
        return value as T;
      } else {
        this.stats.misses++;
        this.emit('miss', key);
        return undefined;
      }
    } catch (error) {
      this.logger.error(`Cache get error for key ${key}:`, error);
      this.stats.misses++;
      return undefined;
    }
  }

  /**
   * Set value in cache
   */
  set<T = any>(key: string, value: T, ttl?: number): boolean {
    try {
      // Check memory usage before setting
      if (this.shouldEvict()) {
        this.evictLRU();
      }

      let processedValue = value;

      // Compress large values if enabled
      if (this.compressionEnabled && this.shouldCompress(value)) {
        processedValue = this.compress(value) as T;
      }

      const success = this.cache.set(key, processedValue, ttl);
      
      if (success) {
        this.stats.sets++;
        this.updateSize(key, processedValue);
        this.emit('set', key, value);
        
        this.logger.debug(`Cache set: ${key} (TTL: ${ttl || 'default'})`);
      }

      return success;
    } catch (error) {
      this.logger.error(`Cache set error for key ${key}:`, error);
      return false;
    }
  }

  /**
   * Set value with extended TTL for important data
   */
  setLongTerm(key: string, value: any, hours: number = 24): boolean {
    return this.set(key, value, hours * 3600);
  }

  /**
   * Set value with short TTL for temporary data
   */
  setShortTerm(key: string, value: any, seconds: number = 60): boolean {
    return this.set(key, value, seconds);
  }

  /**
   * Get or set pattern - get from cache, if not found execute callback and cache result
   */
  async getOrSet<T = any>(
    key: string, 
    callback: () => Promise<T> | T, 
    ttl?: number
  ): Promise<T> {
    let value = this.get<T>(key);
    
    if (value !== undefined) {
      return value;
    }

    try {
      value = await callback();
      this.set(key, value, ttl);
      return value;
    } catch (error) {
      this.logger.error(`getOrSet callback error for key ${key}:`, error);
      throw error;
    }
  }

  /**
   * Delete value from cache
   */
  delete(key: string): boolean {
    try {
      const deleted = this.cache.del(key);
      
      if (deleted > 0) {
        this.stats.deletes++;
        this.emit('delete', key);
        this.logger.debug(`Cache delete: ${key}`);
      }

      return deleted > 0;
    } catch (error) {
      this.logger.error(`Cache delete error for key ${key}:`, error);
      return false;
    }
  }

  /**
   * Check if key exists
   */
  has(key: string): boolean {
    return this.cache.has(key);
  }

  /**
   * Get multiple keys at once
   */
  getMultiple<T = any>(keys: string[]): Record<string, T> {
    const result: Record<string, T> = {};
    
    keys.forEach(key => {
      const value = this.get<T>(key);
      if (value !== undefined) {
        result[key] = value;
      }
    });

    return result;
  }

  /**
   * Set multiple key-value pairs
   */
  setMultiple<T = any>(data: Record<string, T>, ttl?: number): boolean {
    let allSuccess = true;
    
    Object.entries(data).forEach(([key, value]) => {
      if (!this.set(key, value, ttl)) {
        allSuccess = false;
      }
    });

    return allSuccess;
  }

  /**
   * Get keys matching pattern
   */
  getKeys(pattern?: string): string[] {
    const allKeys = this.cache.keys();
    
    if (!pattern) {
      return allKeys;
    }

    const regex = new RegExp(pattern.replace(/\*/g, '.*'));
    return allKeys.filter(key => regex.test(key));
  }

  /**
   * Clear cache (optionally by pattern)
   */
  clear(pattern?: string): number {
    if (!pattern) {
      const keyCount = this.cache.keys().length;
      this.cache.flushAll();
      this.resetStats();
      this.logger.info(`Cache cleared: ${keyCount} keys removed`);
      this.emit('clear');
      return keyCount;
    }

    const keys = this.getKeys(pattern);
    const deleted = this.cache.del(keys);
    this.logger.info(`Cache cleared by pattern '${pattern}': ${deleted} keys removed`);
    return deleted;
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    const keys = this.cache.keys().length;
    const totalRequests = this.stats.hits + this.stats.misses;
    
    return {
      keys,
      hits: this.stats.hits,
      misses: this.stats.misses,
      hitRate: totalRequests > 0 ? (this.stats.hits / totalRequests) * 100 : 0,
      size: this.stats.totalSize
    };
  }

  /**
   * Get detailed cache information
   */
  getInfo(): any {
    const stats = this.getStats();
    const nodeStats = this.cache.getStats();
    
    return {
      ...stats,
      nodeCache: nodeStats,
      memory: {
        used: this.stats.totalSize,
        max: this.maxMemory,
        usage: (this.stats.totalSize / this.maxMemory) * 100
      },
      compression: {
        enabled: this.compressionEnabled
      },
      operations: {
        sets: this.stats.sets,
        deletes: this.stats.deletes
      }
    };
  }

  /**
   * Increment a numeric value
   */
  increment(key: string, by: number = 1): number {
    const current = this.get<number>(key) || 0;
    const newValue = current + by;
    this.set(key, newValue);
    return newValue;
  }

  /**
   * Decrement a numeric value
   */
  decrement(key: string, by: number = 1): number {
    const current = this.get<number>(key) || 0;
    const newValue = Math.max(0, current - by);
    this.set(key, newValue);
    return newValue;
  }

  /**
   * Set expiration time for existing key
   */
  expire(key: string, ttl: number): boolean {
    return this.cache.ttl(key, ttl);
  }

  /**
   * Get TTL for key
   */
  getTTL(key: string): number {
    return this.cache.getTtl(key);
  }

  // PRIVATE METHODS

  private setupEventHandlers(): void {
    this.cache.on('expired', (key, value) => {
      this.logger.debug(`Cache expired: ${key}`);
      this.emit('expired', key, value);
    });

    this.cache.on('del', (key, value) => {
      this.emit('deleted', key, value);
    });

    this.cache.on('set', (key, value) => {
      this.emit('updated', key, value);
    });
  }

  private shouldEvict(): boolean {
    return this.stats.totalSize > this.maxMemory * 0.9; // Evict at 90% memory usage
  }

  private evictLRU(): void {
    const keys = this.cache.keys();
    
    // Simple LRU - remove oldest keys first
    // In production, you might want more sophisticated LRU tracking
    if (keys.length > 0) {
      const keysToRemove = Math.ceil(keys.length * 0.1); // Remove 10% of keys
      const keysRemoved = this.cache.del(keys.slice(0, keysToRemove));
      
      this.logger.warn(`Memory pressure: evicted ${keysRemoved} keys`);
      this.emit('eviction', keysRemoved);
    }
  }

  private updateSize(key: string, value: any): void {
    try {
      const size = this.calculateSize(value);
      this.stats.totalSize += size;
    } catch (error) {
      // Size calculation failed, use estimate
      this.stats.totalSize += 1024;
    }
  }

  private calculateSize(obj: any): number {
    return JSON.stringify(obj).length * 2; // Rough estimate: 2 bytes per character
  }

  private shouldCompress(value: any): boolean {
    const size = this.calculateSize(value);
    return size > 1024; // Compress values larger than 1KB
  }

  private isCompressed(value: any): boolean {
    return typeof value === 'object' && value.__compressed === true;
  }

  private compress(value: any): any {
    try {
      const zlib = require('zlib');
      const compressed = zlib.gzipSync(JSON.stringify(value));
      return {
        __compressed: true,
        data: compressed.toString('base64')
      };
    } catch (error) {
      this.logger.warn('Compression failed, storing uncompressed:', error);
      return value;
    }
  }

  private decompress(value: any): any {
    try {
      const zlib = require('zlib');
      const data = Buffer.from(value.data, 'base64');
      const decompressed = zlib.gunzipSync(data);
      return JSON.parse(decompressed.toString());
    } catch (error) {
      this.logger.error('Decompression failed:', error);
      return value;
    }
  }

  private formatBytes(bytes: number): string {
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = bytes;
    let unitIndex = 0;
    
    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }
    
    return `${size.toFixed(1)}${units[unitIndex]}`;
  }

  private resetStats(): void {
    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0,
      totalSize: 0
    };
  }

  /**
   * Graceful shutdown
   */
  async shutdown(): Promise<void> {
    this.cache.close();
    this.logger.info('🛑 Memory Cache shutdown');
  }
}

// Singleton instance for global use
export const globalCache = new MemoryCache({
  stdTTL: 600,
  checkperiod: 120,
  enableLogs: process.env.NODE_ENV === 'development'
});

export default MemoryCache;