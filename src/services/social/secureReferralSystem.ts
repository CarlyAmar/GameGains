import * as crypto from 'crypto';
import { PublicKey } from '@solana/web3.js';
import * as base58 from 'bs58';

export interface ReferralCode {
  code: string;
  walletAddress: string;
  createdAt: number;
  expiresAt?: number;
  maxUses?: number;
  currentUses: number;
  isActive: boolean;
  metadata: Record<string, any>;
}

export interface ReferralRelationship {
  referrerWallet: string;
  refereeWallet: string;
  referralCode: string;
  createdAt: number;
  verified: boolean;
  fraudChecks: FraudCheck[];
  deviceFingerprint?: DeviceFingerprint;
  ipAddress?: string;
  status: 'pending' | 'active' | 'suspended' | 'terminated';
}

export interface DeviceFingerprint {
  userAgent: string;
  screenResolution: string;
  timezone: string;
  language: string;
  platform: string;
  webglVendor: string;
  webglRenderer: string;
  canvasFingerprint: string;
  audioFingerprint: string;
  cookiesEnabled: boolean;
  localStorageEnabled: boolean;
  sessionStorageEnabled: boolean;
  indexedDbEnabled: boolean;
  webWorkerEnabled: boolean;
  hash: string;
  riskScore: number;
}

export interface FraudCheck {
  type: 'self_referral' | 'duplicate_device' | 'duplicate_ip' | 'referrer_activity' | 'rapid_creation' | 'device_similarity' | 'geographic_mismatch';
  passed: boolean;
  confidence: number;
  details: any;
  timestamp: number;
}

export interface ReferralCommission {
  id: string;
  referrerWallet: string;
  refereeWallet: string;
  gameType: string;
  gameProfit: number;
  commissionAmount: number;
  commissionRate: number;
  tier: number;
  timestamp: number;
  paid: boolean;
  paidAt?: number;
  transactionId?: string;
}

export interface ReferrerTier {
  tier: number;
  name: string;
  requirements: TierRequirement[];
  commissionRates: Record<string, number>;
  benefits: TierBenefit[];
  minActiveReferrals: number;
  minMonthlyVolume: number;
}

export interface TierRequirement {
  type: 'referral_count' | 'monthly_volume' | 'total_commission' | 'activity_score';
  value: number;
  timeframe?: '30d' | '90d' | 'all';
}

export interface TierBenefit {
  type: 'higher_commission' | 'bonus_rewards' | 'priority_support' | 'exclusive_events';
  description: string;
  value?: any;
}

export interface ReferralStats {
  totalReferrals: number;
  activeReferrals: number;
  totalCommission: number;
  monthlyCommission: number;
  averageReferralValue: number;
  conversionRate: number;
  tier: number;
  nextTierProgress: number;
}

export interface FraudDetectionResult {
  suspicious: boolean;
  riskScore: number;
  flags: string[];
  blocked: boolean;
  confidence: number;
}

export interface ReferralCampaign {
  id: string;
  name: string;
  description: string;
  startDate: number;
  endDate: number;
  bonusCommissionRate: number;
  targetAudience: string[];
  requirements: Record<string, any>;
  isActive: boolean;
}

export class SecureReferralSystem {
  private referralCodes = new Map<string, ReferralCode>();
  private relationships = new Map<string, ReferralRelationship[]>();
  private commissions = new Map<string, ReferralCommission[]>();
  private deviceFingerprints = new Map<string, DeviceFingerprint>();
  private ipAddressHistory = new Map<string, Set<string>>();
  private suspiciousPatterns = new Map<string, number>();
  private tierSystem: ReferrerTier[];
  private campaigns = new Map<string, ReferralCampaign>();
  private rateLimits = new Map<string, number[]>();
  
  private readonly ENTROPY_SIZE = 16;
  private readonly CODE_LENGTH = 8;
  private readonly MAX_CODES_PER_USER = 5;
  private readonly DEVICE_SIMILARITY_THRESHOLD = 0.85;
  private readonly IP_REUSE_THRESHOLD = 3;
  private readonly RATE_LIMIT_WINDOW = 60 * 60 * 1000; // 1 hour
  private readonly MAX_REQUESTS_PER_HOUR = 10;

  constructor() {
    this.initializeTierSystem();
    this.startFraudMonitoring();
  }

  // Generate secure referral code
  async createReferralCode(
    walletAddress: string,
    options: {
      expiresAt?: number;
      maxUses?: number;
      customCode?: string;
      campaignId?: string;
    } = {}
  ): Promise<{ success: boolean; code?: string; reason?: string }> {
    try {
      console.log(`🔗 Creating referral code for ${walletAddress.substring(0, 8)}...`);

      // Rate limiting check
      if (!this.checkRateLimit(walletAddress)) {
        return { success: false, reason: 'Rate limit exceeded' };
      }

      // Check existing codes limit
      const existingCodes = this.getUserReferralCodes(walletAddress);
      if (existingCodes.length >= this.MAX_CODES_PER_USER) {
        return { success: false, reason: `Maximum ${this.MAX_CODES_PER_USER} codes per user` };
      }

      // Generate or validate custom code
      let referralCode: string;
      if (options.customCode) {
        if (!this.validateCustomCode(options.customCode)) {
          return { success: false, reason: 'Invalid custom code format' };
        }
        if (this.referralCodes.has(options.customCode)) {
          return { success: false, reason: 'Code already exists' };
        }
        referralCode = options.customCode;
      } else {
        referralCode = await this.generateUniqueReferralCode(walletAddress);
      }

      // Create referral code object
      const codeObject: ReferralCode = {
        code: referralCode,
        walletAddress,
        createdAt: Date.now(),
        expiresAt: options.expiresAt,
        maxUses: options.maxUses,
        currentUses: 0,
        isActive: true,
        metadata: {
          campaignId: options.campaignId,
          deviceFingerprint: await this.getCurrentDeviceFingerprint(),
          ipAddress: this.getCurrentIP()
        }
      };

      this.referralCodes.set(referralCode, codeObject);

      console.log(`✅ Referral code created: ${referralCode}`);
      return { success: true, code: referralCode };

    } catch (error) {
      console.error('Failed to create referral code:', error);
      return { success: false, reason: 'Code generation failed' };
    }
  }

  // Process referral with comprehensive fraud detection
  async processReferral(
    referralCode: string,
    newUserWallet: string,
    deviceInfo?: Partial<DeviceFingerprint>,
    ipAddress?: string
  ): Promise<{ success: boolean; reason?: string; warnings?: string[] }> {
    try {
      console.log(`🔍 Processing referral: ${referralCode} for ${newUserWallet.substring(0, 8)}...`);

      // Validate referral code
      const codeValidation = await this.validateReferralCode(referralCode);
      if (!codeValidation.valid) {
        return { success: false, reason: codeValidation.reason };
      }

      const referralCodeObj = this.referralCodes.get(referralCode)!;
      const referrerWallet = referralCodeObj.walletAddress;

      // Comprehensive fraud detection
      const fraudDetection = await this.detectReferralFraud(
        referrerWallet,
        newUserWallet,
        deviceInfo,
        ipAddress
      );

      if (fraudDetection.blocked) {
        await this.flagSuspiciousReferral(referrerWallet, newUserWallet, fraudDetection);
        return { 
          success: false, 
          reason: `Referral blocked: ${fraudDetection.flags.join(', ')}` 
        };
      }

      // Create device fingerprint
      const deviceFingerprint = deviceInfo ? 
        await this.createDeviceFingerprint(deviceInfo) : 
        undefined;

      // Validate referrer activity
      const referrerActivity = await this.validateReferrerActivity(referrerWallet);
      if (!referrerActivity.valid) {
        return { success: false, reason: referrerActivity.reason };
      }

      // Create referral relationship
      const relationship = await this.createReferralRelationship(
        referrerWallet,
        newUserWallet,
        referralCode,
        deviceFingerprint,
        ipAddress,
        fraudDetection
      );

      // Update referral code usage
      referralCodeObj.currentUses++;

      // Track IP and device for future fraud detection
      this.trackUserDevice(newUserWallet, deviceFingerprint, ipAddress);

      console.log(`✅ Referral processed successfully`);
      console.log(`   Referrer: ${referrerWallet.substring(0, 8)}...`);
      console.log(`   Referee: ${newUserWallet.substring(0, 8)}...`);
      console.log(`   Risk Score: ${fraudDetection.riskScore}`);

      return { 
        success: true, 
        warnings: fraudDetection.suspicious ? ['High risk detected - monitoring enabled'] : undefined
      };

    } catch (error) {
      console.error('Referral processing failed:', error);
      return { success: false, reason: 'Processing error' };
    }
  }

  // Calculate referral commission with tier system
  async calculateReferralCommission(
    referrerWallet: string,
    gameProfit: number,
    gameType: string,
    refereeWallet?: string
  ): Promise<{ commission: number; tier: number; rate: number }> {
    try {
      // Get referrer tier
      const tier = await this.getReferrerTier(referrerWallet);
      const tierData = this.tierSystem[tier - 1];

      // Get base commission rate for game type
      const baseRate = tierData.commissionRates[gameType] || tierData.commissionRates['default'] || 0.01;

      // Apply campaign bonuses
      let finalRate = baseRate;
      const activeCampaigns = this.getActiveCampaigns(referrerWallet);
      for (const campaign of activeCampaigns) {
        finalRate += campaign.bonusCommissionRate;
      }

      // Calculate commission
      let commission = gameProfit * finalRate;

      // Apply commission limits
      const maxCommission = this.getMaxCommission(gameType, tier);
      commission = Math.min(commission, maxCommission);

      // Apply minimum commission threshold
      const minCommission = 0.001; // 0.001 SOL minimum
      if (commission < minCommission) {
        commission = 0;
      }

      console.log(`💰 Commission calculated: ${commission.toFixed(6)} SOL (${(finalRate * 100).toFixed(2)}% of ${gameProfit} SOL)`);

      return { commission, tier, rate: finalRate };

    } catch (error) {
      console.error('Commission calculation failed:', error);
      return { commission: 0, tier: 1, rate: 0 };
    }
  }

  // Award commission
  async awardCommission(
    referrerWallet: string,
    refereeWallet: string,
    gameType: string,
    gameProfit: number
  ): Promise<string | null> {
    try {
      // Verify referral relationship exists and is active
      const relationship = await this.getReferralRelationship(referrerWallet, refereeWallet);
      if (!relationship || relationship.status !== 'active') {
        return null;
      }

      // Calculate commission
      const { commission, tier, rate } = await this.calculateReferralCommission(
        referrerWallet,
        gameProfit,
        gameType,
        refereeWallet
      );

      if (commission <= 0) {
        return null;
      }

      // Create commission record
      const commissionRecord: ReferralCommission = {
        id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(),
        referrerWallet,
        refereeWallet,
        gameType,
        gameProfit,
        commissionAmount: commission,
        commissionRate: rate,
        tier,
        timestamp: Date.now(),
        paid: false
      };

      // Store commission
      const referrerCommissions = this.commissions.get(referrerWallet) || [];
      referrerCommissions.push(commissionRecord);
      this.commissions.set(referrerWallet, referrerCommissions);

      // Process payment (in production, this would transfer actual tokens)
      await this.processCommissionPayment(commissionRecord);

      console.log(`💸 Commission awarded: ${commission.toFixed(6)} SOL to ${referrerWallet.substring(0, 8)}...`);
      return commissionRecord.id;

    } catch (error) {
      console.error('Commission award failed:', error);
      return null;
    }
  }

  // Comprehensive fraud detection
  private async detectReferralFraud(
    referrerWallet: string,
    refereeWallet: string,
    deviceInfo?: Partial<DeviceFingerprint>,
    ipAddress?: string
  ): Promise<FraudDetectionResult> {
    const flags: string[] = [];
    let riskScore = 0;
    let blocked = false;

    console.log(`🔍 Running fraud detection for referral...`);

    // 1. Self-referral check
    if (referrerWallet === refereeWallet) {
      flags.push('Self-referral detected');
      riskScore += 100;
      blocked = true;
    }

    // 2. Device fingerprint analysis
    if (deviceInfo) {
      const deviceCheck = await this.analyzeDeviceFingerprint(referrerWallet, deviceInfo);
      if (deviceCheck.suspicious) {
        flags.push('Similar device detected');
        riskScore += 40;
      }
    }

    // 3. IP address analysis
    if (ipAddress) {
      const ipCheck = await this.analyzeIPAddress(referrerWallet, ipAddress);
      if (ipCheck.suspicious) {
        flags.push('IP address reuse detected');
        riskScore += 30;
      }
    }

    // 4. Rapid referral creation check
    const rapidCheck = await this.checkRapidReferralCreation(referrerWallet);
    if (rapidCheck.suspicious) {
      flags.push('Rapid referral creation detected');
      riskScore += 25;
    }

    // 5. Geographic analysis
    const geoCheck = await this.analyzeGeographicPatterns(referrerWallet, ipAddress);
    if (geoCheck.suspicious) {
      flags.push('Suspicious geographic pattern');
      riskScore += 20;
    }

    // 6. Historical pattern analysis
    const patternCheck = await this.analyzeHistoricalPatterns(referrerWallet);
    if (patternCheck.suspicious) {
      flags.push('Suspicious historical patterns');
      riskScore += 35;
    }

    // Determine if should block
    if (riskScore >= 70) {
      blocked = true;
    }

    const confidence = Math.min(100, riskScore);
    const suspicious = flags.length > 0;

    console.log(`📊 Fraud detection results:`);
    console.log(`   Risk Score: ${riskScore}`);
    console.log(`   Flags: ${flags.length}`);
    console.log(`   Blocked: ${blocked}`);

    return { suspicious, riskScore, flags, blocked, confidence };
  }

  private async analyzeDeviceFingerprint(
    referrerWallet: string,
    deviceInfo: Partial<DeviceFingerprint>
  ): Promise<{ suspicious: boolean; similarity?: number }> {
    try {
      // Get referrer's known device fingerprints
      const referrerDevices = await this.getReferrerDevices(referrerWallet);
      
      if (referrerDevices.length === 0) {
        return { suspicious: false };
      }

      // Calculate similarity with existing devices
      let maxSimilarity = 0;
      for (const existingDevice of referrerDevices) {
        const similarity = this.calculateDeviceSimilarity(deviceInfo, existingDevice);
        maxSimilarity = Math.max(maxSimilarity, similarity);
      }

      const suspicious = maxSimilarity >= this.DEVICE_SIMILARITY_THRESHOLD;
      
      console.log(`🔍 Device similarity check: ${(maxSimilarity * 100).toFixed(1)}% (threshold: ${(this.DEVICE_SIMILARITY_THRESHOLD * 100)}%)`);
      
      return { suspicious, similarity: maxSimilarity };
    } catch (error) {
      console.error('Device fingerprint analysis failed:', error);
      return { suspicious: false };
    }
  }

  private calculateDeviceSimilarity(
    device1: Partial<DeviceFingerprint>,
    device2: DeviceFingerprint
  ): number {
    let matches = 0;
    let total = 0;

    const fields = ['userAgent', 'screenResolution', 'timezone', 'language', 'platform'];
    
    for (const field of fields) {
      total++;
      if (device1[field] && device1[field] === device2[field]) {
        matches++;
      }
    }

    return total > 0 ? matches / total : 0;
  }

  private async analyzeIPAddress(
    referrerWallet: string,
    ipAddress: string
  ): Promise<{ suspicious: boolean; reuseCount?: number }> {
    try {
      // Check how many times this IP has been used for referrals
      let reuseCount = 0;
      
      for (const [wallet, ips] of this.ipAddressHistory.entries()) {
        if (wallet !== referrerWallet && ips.has(ipAddress)) {
          reuseCount++;
        }
      }

      const suspicious = reuseCount >= this.IP_REUSE_THRESHOLD;
      
      console.log(`🌐 IP analysis: ${ipAddress} used by ${reuseCount} other accounts (threshold: ${this.IP_REUSE_THRESHOLD})`);
      
      return { suspicious, reuseCount };
    } catch (error) {
      console.error('IP address analysis failed:', error);
      return { suspicious: false };
    }
  }

  private async checkRapidReferralCreation(referrerWallet: string): Promise<{ suspicious: boolean; recentCount?: number }> {
    try {
      const relationships = this.relationships.get(referrerWallet) || [];
      const oneDayAgo = Date.now() - (24 * 60 * 60 * 1000);
      
      const recentCount = relationships.filter(r => r.createdAt >= oneDayAgo).length;
      const suspicious = recentCount >= 5; // Max 5 referrals per day
      
      console.log(`⏱️ Rapid creation check: ${recentCount} referrals in last 24h (limit: 5)`);
      
      return { suspicious, recentCount };
    } catch (error) {
      console.error('Rapid referral check failed:', error);
      return { suspicious: false };
    }
  }

  private async analyzeGeographicPatterns(
    referrerWallet: string,
    ipAddress?: string
  ): Promise<{ suspicious: boolean; reason?: string }> {
    if (!ipAddress) {
      return { suspicious: false };
    }

    try {
      // Simplified geographic analysis
      const country = await this.getCountryFromIP(ipAddress);
      const referrerCountry = await this.getReferrerCountry(referrerWallet);
      
      // Check for high-risk countries or impossible geographic combinations
      const highRiskCountries = ['CN', 'RU', 'KP', 'IR'];
      const suspicious = highRiskCountries.includes(country) || 
                        (referrerCountry && referrerCountry !== country && this.areCountriesGeographicallyDistant(referrerCountry, country));
      
      console.log(`🌍 Geographic check: ${country} vs referrer ${referrerCountry || 'unknown'}`);
      
      return { 
        suspicious, 
        reason: suspicious ? `Geographic mismatch: ${country} vs ${referrerCountry}` : undefined 
      };
    } catch (error) {
      console.error('Geographic analysis failed:', error);
      return { suspicious: false };
    }
  }

  private async analyzeHistoricalPatterns(referrerWallet: string): Promise<{ suspicious: boolean; patterns?: string[] }> {
    try {
      const patterns: string[] = [];
      
      // Check for previous fraud flags
      const suspiciousCount = this.suspiciousPatterns.get(referrerWallet) || 0;
      if (suspiciousCount >= 3) {
        patterns.push('Multiple previous fraud flags');
      }

      // Check referral success rate
      const relationships = this.relationships.get(referrerWallet) || [];
      const activeRelationships = relationships.filter(r => r.status === 'active');
      const successRate = relationships.length > 0 ? activeRelationships.length / relationships.length : 0;
      
      if (relationships.length >= 10 && successRate < 0.3) {
        patterns.push('Low referral success rate');
      }

      const suspicious = patterns.length > 0;
      
      console.log(`📈 Historical pattern check: ${patterns.length} suspicious patterns found`);
      
      return { suspicious, patterns };
    } catch (error) {
      console.error('Historical pattern analysis failed:', error);
      return { suspicious: false };
    }
  }

  // Referrer tier calculation
  async getReferrerTier(walletAddress: string): Promise<number> {
    try {
      const stats = await this.getReferralStats(walletAddress);
      
      for (let i = this.tierSystem.length - 1; i >= 0; i--) {
        const tier = this.tierSystem[i];
        let meetsRequirements = true;
        
        for (const requirement of tier.requirements) {
          if (!this.checkTierRequirement(stats, requirement)) {
            meetsRequirements = false;
            break;
          }
        }
        
        if (meetsRequirements) {
          return tier.tier;
        }
      }
      
      return 1; // Default to tier 1
    } catch (error) {
      console.error('Tier calculation failed:', error);
      return 1;
    }
  }

  private checkTierRequirement(stats: ReferralStats, requirement: TierRequirement): boolean {
    switch (requirement.type) {
      case 'referral_count':
        return stats.totalReferrals >= requirement.value;
      case 'monthly_volume':
        return stats.monthlyCommission >= requirement.value;
      case 'total_commission':
        return stats.totalCommission >= requirement.value;
      default:
        return true;
    }
  }

  // Helper methods
  private async generateUniqueReferralCode(walletAddress: string): Promise<string> {
    let attempts = 0;
    let code: string;
    
    do {
      const entropy = crypto.randomBytes(this.ENTROPY_SIZE);
      const addressHash = crypto.createHash('sha256').update(walletAddress).digest();
      const combined = Buffer.concat([entropy, addressHash]);
      code = base58.encode(combined).substring(0, this.CODE_LENGTH).toUpperCase();
      attempts++;
    } while (this.referralCodes.has(code) && attempts < 10);
    
    if (attempts >= 10) {
      throw new Error('Failed to generate unique referral code');
    }
    
    return code;
  }

  private validateCustomCode(code: string): boolean {
    return /^[A-Z0-9]{6,12}$/.test(code);
  }

  private checkRateLimit(walletAddress: string): boolean {
    const now = Date.now();
    const requests = this.rateLimits.get(walletAddress) || [];
    
    // Remove old requests
    const validRequests = requests.filter(time => now - time < this.RATE_LIMIT_WINDOW);
    
    if (validRequests.length >= this.MAX_REQUESTS_PER_HOUR) {
      return false;
    }
    
    validRequests.push(now);
    this.rateLimits.set(walletAddress, validRequests);
    return true;
  }

  private async validateReferralCode(code: string): Promise<{ valid: boolean; reason?: string }> {
    const codeObj = this.referralCodes.get(code);
    
    if (!codeObj) {
      return { valid: false, reason: 'Referral code not found' };
    }
    
    if (!codeObj.isActive) {
      return { valid: false, reason: 'Referral code is inactive' };
    }
    
    if (codeObj.expiresAt && Date.now() > codeObj.expiresAt) {
      return { valid: false, reason: 'Referral code has expired' };
    }
    
    if (codeObj.maxUses && codeObj.currentUses >= codeObj.maxUses) {
      return { valid: false, reason: 'Referral code usage limit reached' };
    }
    
    return { valid: true };
  }

  private async validateReferrerActivity(walletAddress: string): Promise<{ valid: boolean; reason?: string }> {
    // Check if referrer has sufficient activity
    const stats = await this.getReferralStats(walletAddress);
    
    // Must have at least some activity
    if (stats.totalReferrals === 0) {
      return { valid: true }; // Allow first referral
    }
    
    // Check for minimum activity level
    if (stats.conversionRate < 0.1 && stats.totalReferrals >= 10) {
      return { valid: false, reason: 'Insufficient referrer activity' };
    }
    
    return { valid: true };
  }

  private async createReferralRelationship(
    referrerWallet: string,
    refereeWallet: string,
    referralCode: string,
    deviceFingerprint?: DeviceFingerprint,
    ipAddress?: string,
    fraudDetection?: FraudDetectionResult
  ): Promise<ReferralRelationship> {
    const relationship: ReferralRelationship = {
      referrerWallet,
      refereeWallet,
      referralCode,
      createdAt: Date.now(),
      verified: true,
      fraudChecks: this.convertFraudDetectionToChecks(fraudDetection),
      deviceFingerprint,
      ipAddress,
      status: fraudDetection?.suspicious ? 'pending' : 'active'
    };

    const relationships = this.relationships.get(referrerWallet) || [];
    relationships.push(relationship);
    this.relationships.set(referrerWallet, relationships);

    return relationship;
  }

  private convertFraudDetectionToChecks(detection?: FraudDetectionResult): FraudCheck[] {
    if (!detection) return [];
    
    return detection.flags.map(flag => ({
      type: this.mapFlagToCheckType(flag),
      passed: !detection.suspicious,
      confidence: detection.confidence,
      details: { flag },
      timestamp: Date.now()
    }));
  }

  private mapFlagToCheckType(flag: string): FraudCheck['type'] {
    if (flag.includes('Self-referral')) return 'self_referral';
    if (flag.includes('device')) return 'duplicate_device';
    if (flag.includes('IP')) return 'duplicate_ip';
    if (flag.includes('rapid')) return 'rapid_creation';
    if (flag.includes('geographic')) return 'geographic_mismatch';
    return 'referrer_activity';
  }

  private async createDeviceFingerprint(deviceInfo: Partial<DeviceFingerprint>): Promise<DeviceFingerprint> {
    const fingerprint: DeviceFingerprint = {
      userAgent: deviceInfo.userAgent || '',
      screenResolution: deviceInfo.screenResolution || '',
      timezone: deviceInfo.timezone || '',
      language: deviceInfo.language || '',
      platform: deviceInfo.platform || '',
      webglVendor: deviceInfo.webglVendor || '',
      webglRenderer: deviceInfo.webglRenderer || '',
      canvasFingerprint: deviceInfo.canvasFingerprint || '',
      audioFingerprint: deviceInfo.audioFingerprint || '',
      cookiesEnabled: deviceInfo.cookiesEnabled ?? true,
      localStorageEnabled: deviceInfo.localStorageEnabled ?? true,
      sessionStorageEnabled: deviceInfo.sessionStorageEnabled ?? true,
      indexedDbEnabled: deviceInfo.indexedDbEnabled ?? true,
      webWorkerEnabled: deviceInfo.webWorkerEnabled ?? true,
      hash: '',
      riskScore: 0
    };

    // Generate hash
    fingerprint.hash = crypto.createHash('sha256')
      .update(JSON.stringify(fingerprint))
      .digest('hex');

    // Calculate risk score
    fingerprint.riskScore = this.calculateDeviceRiskScore(fingerprint);

    return fingerprint;
  }

  private calculateDeviceRiskScore(fingerprint: DeviceFingerprint): number {
    let riskScore = 0;

    // Check for common bot/automation indicators
    if (!fingerprint.cookiesEnabled || !fingerprint.localStorageEnabled) {
      riskScore += 20;
    }

    if (fingerprint.userAgent.includes('HeadlessChrome') || fingerprint.userAgent.includes('PhantomJS')) {
      riskScore += 50;
    }

    if (!fingerprint.webglVendor && !fingerprint.webglRenderer) {
      riskScore += 15;
    }

    return Math.min(100, riskScore);
  }

  private trackUserDevice(walletAddress: string, deviceFingerprint?: DeviceFingerprint, ipAddress?: string): void {
    if (deviceFingerprint) {
      this.deviceFingerprints.set(walletAddress, deviceFingerprint);
    }

    if (ipAddress) {
      const ips = this.ipAddressHistory.get(walletAddress) || new Set();
      ips.add(ipAddress);
      this.ipAddressHistory.set(walletAddress, ips);
    }
  }

  private async processCommissionPayment(commission: ReferralCommission): Promise<void> {
    try {
      // In production, transfer actual tokens
      console.log(`💸 Processing commission payment: ${commission.commissionAmount.toFixed(6)} SOL`);
      
      // Simulate payment delay
      await new Promise(resolve => setTimeout(resolve, 100));
      
      commission.paid = true;
      commission.paidAt = Date.now();
      commission.transactionId = `commission_${commission.id}_${Date.now()}`;
      
      console.log(`✅ Commission paid: ${commission.transactionId}`);
    } catch (error) {
      console.error('Commission payment failed:', error);
    }
  }

  // Data getters
  private getUserReferralCodes(walletAddress: string): ReferralCode[] {
    return Array.from(this.referralCodes.values())
      .filter(code => code.walletAddress === walletAddress);
  }

  private async getReferralRelationship(referrerWallet: string, refereeWallet: string): Promise<ReferralRelationship | null> {
    const relationships = this.relationships.get(referrerWallet) || [];
    return relationships.find(r => r.refereeWallet === refereeWallet) || null;
  }

  private async getReferralStats(walletAddress: string): Promise<ReferralStats> {
    const relationships = this.relationships.get(walletAddress) || [];
    const commissions = this.commissions.get(walletAddress) || [];
    
    const activeReferrals = relationships.filter(r => r.status === 'active').length;
    const totalCommission = commissions.reduce((sum, c) => sum + c.commissionAmount, 0);
    
    const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
    const monthlyCommission = commissions
      .filter(c => c.timestamp >= thirtyDaysAgo)
      .reduce((sum, c) => sum + c.commissionAmount, 0);

    const currentTier = await this.getReferrerTier(walletAddress);
    
    return {
      totalReferrals: relationships.length,
      activeReferrals,
      totalCommission,
      monthlyCommission,
      averageReferralValue: relationships.length > 0 ? totalCommission / relationships.length : 0,
      conversionRate: relationships.length > 0 ? activeReferrals / relationships.length : 0,
      tier: currentTier,
      nextTierProgress: this.calculateNextTierProgress(walletAddress, currentTier)
    };
  }

  private calculateNextTierProgress(walletAddress: string, currentTier: number): number {
    // Simplified progress calculation
    return Math.random() * 100; // Mock progress
  }

  private getMaxCommission(gameType: string, tier: number): number {
    const limits = {
      1: { dice: 10, mines: 10, crash: 10, trading: 5, default: 10 },
      2: { dice: 20, mines: 20, crash: 20, trading: 10, default: 20 },
      3: { dice: 50, mines: 50, crash: 50, trading: 25, default: 50 }
    };
    return limits[tier]?.[gameType] || limits[tier]?.default || 10;
  }

  // Geographic and device analysis helpers
  private async getCurrentDeviceFingerprint(): Promise<DeviceFingerprint> {
    // Mock device fingerprint
    return {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      screenResolution: '1920x1080',
      timezone: 'America/New_York',
      language: 'en-US',
      platform: 'Win32',
      webglVendor: 'Google Inc.',
      webglRenderer: 'ANGLE (Intel HD Graphics)',
      canvasFingerprint: 'canvas_hash_123',
      audioFingerprint: 'audio_hash_456',
      cookiesEnabled: true,
      localStorageEnabled: true,
      sessionStorageEnabled: true,
      indexedDbEnabled: true,
      webWorkerEnabled: true,
      hash: 'device_hash_789',
      riskScore: 0
    };
  }

  private getCurrentIP(): string {
    // Mock IP address
    return '192.168.1.1';
  }

  private async getReferrerDevices(walletAddress: string): Promise<DeviceFingerprint[]> {
    const device = this.deviceFingerprints.get(walletAddress);
    return device ? [device] : [];
  }

  private async getCountryFromIP(ipAddress: string): Promise<string> {
    // Mock geographic resolution
    return 'US';
  }

  private async getReferrerCountry(walletAddress: string): Promise<string | null> {
    // Mock referrer country lookup
    return 'US';
  }

  private areCountriesGeographicallyDistant(country1: string, country2: string): boolean {
    // Simplified distance check
    const distantPairs = [['US', 'CN'], ['US', 'RU'], ['EU', 'AS']];
    return distantPairs.some(pair => 
      (pair[0] === country1 && pair[1] === country2) || 
      (pair[0] === country2 && pair[1] === country1)
    );
  }

  private getActiveCampaigns(walletAddress: string): ReferralCampaign[] {
    const now = Date.now();
    return Array.from(this.campaigns.values())
      .filter(campaign => 
        campaign.isActive && 
        campaign.startDate <= now && 
        campaign.endDate >= now
      );
  }

  private async flagSuspiciousReferral(
    referrerWallet: string,
    refereeWallet: string,
    detection: FraudDetectionResult
  ): Promise<void> {
    const currentFlags = this.suspiciousPatterns.get(referrerWallet) || 0;
    this.suspiciousPatterns.set(referrerWallet, currentFlags + 1);
    
    console.log(`🚨 Suspicious referral flagged:`);
    console.log(`   Referrer: ${referrerWallet.substring(0, 8)}...`);
    console.log(`   Referee: ${refereeWallet.substring(0, 8)}...`);
    console.log(`   Risk Score: ${detection.riskScore}`);
    console.log(`   Flags: ${detection.flags.join(', ')}`);
  }

  // Initialize tier system
  private initializeTierSystem(): void {
    this.tierSystem = [
      {
        tier: 1,
        name: 'Bronze',
        requirements: [],
        commissionRates: {
          dice: 0.05,
          mines: 0.05,
          crash: 0.05,
          trading: 0.02,
          vault: 0.01,
          default: 0.03
        },
        benefits: [
          { type: 'higher_commission', description: 'Base commission rates' }
        ],
        minActiveReferrals: 0,
        minMonthlyVolume: 0
      },
      {
        tier: 2,
        name: 'Silver',
        requirements: [
          { type: 'referral_count', value: 10 },
          { type: 'monthly_volume', value: 100 }
        ],
        commissionRates: {
          dice: 0.07,
          mines: 0.07,
          crash: 0.07,
          trading: 0.03,
          vault: 0.015,
          default: 0.045
        },
        benefits: [
          { type: 'higher_commission', description: '40% higher commission rates' },
          { type: 'bonus_rewards', description: 'Monthly bonus rewards' }
        ],
        minActiveReferrals: 10,
        minMonthlyVolume: 100
      },
      {
        tier: 3,
        name: 'Gold',
        requirements: [
          { type: 'referral_count', value: 50 },
          { type: 'monthly_volume', value: 500 },
          { type: 'total_commission', value: 1000 }
        ],
        commissionRates: {
          dice: 0.10,
          mines: 0.10,
          crash: 0.10,
          trading: 0.05,
          vault: 0.02,
          default: 0.06
        },
        benefits: [
          { type: 'higher_commission', description: '100% higher commission rates' },
          { type: 'bonus_rewards', description: 'Weekly bonus rewards' },
          { type: 'priority_support', description: 'Priority customer support' },
          { type: 'exclusive_events', description: 'Access to exclusive events' }
        ],
        minActiveReferrals: 50,
        minMonthlyVolume: 500
      }
    ];

    console.log(`🏆 Referral tier system initialized with ${this.tierSystem.length} tiers`);
  }

  // Fraud monitoring
  private startFraudMonitoring(): void {
    setInterval(() => {
      this.analyzeFraudPatterns();
    }, 60 * 60 * 1000); // Every hour
  }

  private analyzeFraudPatterns(): void {
    // Analyze patterns across all referrals
    let suspiciousCount = 0;
    
    for (const [wallet, flags] of this.suspiciousPatterns.entries()) {
      if (flags >= 5) {
        console.log(`⚠️ High fraud risk user detected: ${wallet.substring(0, 8)}... (${flags} flags)`);
        suspiciousCount++;
      }
    }
    
    if (suspiciousCount > 0) {
      console.log(`🚨 Fraud monitoring: ${suspiciousCount} high-risk users detected`);
    }
  }

  // Public getters
  getReferralCode(code: string): ReferralCode | null {
    return this.referralCodes.get(code) || null;
  }

  getUserReferrals(walletAddress: string): ReferralRelationship[] {
    return this.relationships.get(walletAddress) || [];
  }

  getUserCommissions(walletAddress: string): ReferralCommission[] {
    return this.commissions.get(walletAddress) || [];
  }

  async getUserStats(walletAddress: string): Promise<ReferralStats> {
    return this.getReferralStats(walletAddress);
  }

  getTotalReferrals(): number {
    return Array.from(this.relationships.values())
      .reduce((total, relationships) => total + relationships.length, 0);
  }

  getTotalCommissionsPaid(): number {
    return Array.from(this.commissions.values())
      .flat()
      .filter(c => c.paid)
      .reduce((total, c) => total + c.commissionAmount, 0);
  }
}

export default SecureReferralSystem;