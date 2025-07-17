import * as crypto from 'crypto';
import { PublicKey } from '@solana/web3.js';

export interface SocialActivity {
  id: string;
  type: 'message' | 'username_change' | 'comment' | 'leaderboard_entry' | 'achievement_claim' | 'referral_creation' | 'profile_update';
  walletAddress: string;
  content?: string;
  metadata: Record<string, any>;
  timestamp: number;
  ipAddress?: string;
  deviceFingerprint?: string;
  verified: boolean;
  riskScore: number;
}

export interface SecurityRule {
  id: string;
  name: string;
  type: 'rate_limit' | 'content_filter' | 'spam_detection' | 'abuse_prevention' | 'bot_detection' | 'trust_score';
  enabled: boolean;
  severity: 'low' | 'medium' | 'high' | 'critical';
  parameters: Record<string, any>;
  action: 'warn' | 'flag' | 'rate_limit' | 'block' | 'suspend' | 'ban';
  createdAt: number;
  lastTriggered?: number;
  triggerCount: number;
}

export interface SecurityIncident {
  id: string;
  ruleId: string;
  walletAddress: string;
  activityId: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  evidence: SecurityEvidence[];
  status: 'open' | 'investigating' | 'resolved' | 'false_positive';
  autoResolved: boolean;
  createdAt: number;
  resolvedAt?: number;
  resolvedBy?: string;
  resolution?: string;
}

export interface SecurityEvidence {
  type: 'content_analysis' | 'pattern_match' | 'rate_violation' | 'device_anomaly' | 'behavioral_change' | 'network_analysis';
  description: string;
  severity: number; // 0-100
  confidence: number; // 0-100
  data: any;
  timestamp: number;
}

export interface UserTrustProfile {
  walletAddress: string;
  trustScore: number; // 0-100
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  verificationLevel: 'unverified' | 'basic' | 'enhanced' | 'trusted';
  accountAge: number; // Days
  activityCount: number;
  violationCount: number;
  lastViolation?: number;
  positiveSignals: string[];
  negativeSignals: string[];
  restrictions: UserRestriction[];
  lastUpdated: number;
}

export interface UserRestriction {
  type: 'rate_limit' | 'content_block' | 'feature_disable' | 'temporary_ban' | 'permanent_ban';
  reason: string;
  appliedAt: number;
  expiresAt?: number;
  isActive: boolean;
  metadata?: Record<string, any>;
}

export interface ContentFilter {
  id: string;
  name: string;
  patterns: string[];
  type: 'profanity' | 'spam' | 'scam' | 'harassment' | 'phishing' | 'malware' | 'toxic';
  severity: 'low' | 'medium' | 'high' | 'critical';
  enabled: boolean;
  action: 'warn' | 'block' | 'moderate';
  bypassTrustLevel?: number;
}

export interface RateLimitConfig {
  window: number; // Time window in milliseconds
  maxActions: number;
  activityType: string;
  penalty: 'warning' | 'timeout' | 'suspension';
  penaltyDuration: number; // milliseconds
}

export interface SpamDetectionResult {
  isSpam: boolean;
  confidence: number;
  reasons: string[];
  riskScore: number;
  patterns: SpamPattern[];
}

export interface SpamPattern {
  type: 'repetitive_content' | 'rapid_posting' | 'duplicate_activity' | 'suspicious_timing' | 'bot_behavior' | 'link_spam';
  description: string;
  confidence: number;
  evidence: any;
}

export interface NetworkAnalysis {
  ipAddress: string;
  country: string;
  isVPN: boolean;
  isTor: boolean;
  isProxy: boolean;
  riskScore: number;
  reputation: 'good' | 'neutral' | 'suspicious' | 'malicious';
  lastSeen: number;
  associatedAccounts: string[];
}

export interface BehaviorAnalysis {
  walletAddress: string;
  activityPatterns: ActivityPattern[];
  timingAnalysis: TimingAnalysis;
  contentAnalysis: ContentAnalysis;
  networkAnalysis: NetworkAnalysis;
  deviceConsistency: DeviceConsistency;
  overallBehaviorScore: number;
  suspiciousIndicators: string[];
}

export interface ActivityPattern {
  type: string;
  frequency: number;
  averageInterval: number;
  variance: number;
  lastActivity: number;
  suspicious: boolean;
  reason?: string;
}

export interface TimingAnalysis {
  averageSessionDuration: number;
  typicalActiveHours: number[];
  timezoneConsistency: number;
  humanLikePatterns: boolean;
  suspiciousTimingEvents: number;
}

export interface ContentAnalysis {
  averageContentLength: number;
  vocabularyDiversity: number;
  sentimentProfile: number[];
  topicConsistency: number;
  originalityScore: number;
  suspiciousContentEvents: number;
}

export interface DeviceConsistency {
  deviceChangeFrequency: number;
  fingerprintStability: number;
  suspiciousDeviceEvents: number;
  knownDeviceCount: number;
  lastDeviceChange: number;
}

export class SocialSecurityMonitor {
  private securityRules = new Map<string, SecurityRule>();
  private incidents = new Map<string, SecurityIncident>();
  private userProfiles = new Map<string, UserTrustProfile>();
  private contentFilters = new Map<string, ContentFilter>();
  private rateLimits = new Map<string, Map<string, number[]>>();
  private networkAnalysis = new Map<string, NetworkAnalysis>();
  private behaviorProfiles = new Map<string, BehaviorAnalysis>();
  private recentActivities = new Map<string, SocialActivity[]>();
  private suspiciousPatterns = new Map<string, number>();
  
  private readonly MAX_RECENT_ACTIVITIES = 100;
  private readonly TRUST_SCORE_DECAY_RATE = 0.95; // Daily decay
  private readonly MIN_TRUST_SCORE = 0;
  private readonly MAX_TRUST_SCORE = 100;

  constructor() {
    this.initializeSecurityRules();
    this.initializeContentFilters();
    this.startSecurityMonitoring();
  }

  // Main security monitoring function
  async monitorSocialActivity(
    walletAddress: string,
    activity: SocialActivity
  ): Promise<{ allowed: boolean; reason?: string; warnings?: string[]; restrictions?: UserRestriction[] }> {
    try {
      console.log(`🔍 Monitoring social activity: ${activity.type} from ${walletAddress.substring(0, 8)}...`);

      const warnings: string[] = [];
      const restrictions: UserRestriction[] = [];
      let blocked = false;
      let blockReason = '';

      // Get or create user trust profile
      const userProfile = await this.getUserTrustProfile(walletAddress);
      
      // Store activity for analysis
      this.storeActivity(walletAddress, activity);

      // 1. Rate limiting check
      const rateLimitResult = await this.checkRateLimit(walletAddress, activity);
      if (!rateLimitResult.allowed) {
        blocked = true;
        blockReason = rateLimitResult.reason || 'Rate limit exceeded';
      }

      // 2. Content validation
      if (activity.content) {
        const contentResult = await this.validateContent(activity.content, userProfile);
        if (!contentResult.allowed) {
          blocked = true;
          blockReason = contentResult.reason || 'Content policy violation';
        }
        warnings.push(...(contentResult.warnings || []));
      }

      // 3. Spam detection
      const spamResult = await this.detectSpam(walletAddress, activity);
      if (spamResult.isSpam) {
        blocked = true;
        blockReason = `Spam detected: ${spamResult.reasons.join(', ')}`;
        await this.flagSuspiciousActivity(walletAddress, 'spam_detection', spamResult);
      }

      // 4. Bot detection
      const botResult = await this.detectBotBehavior(walletAddress, activity);
      if (botResult.isBot) {
        blocked = true;
        blockReason = `Bot behavior detected: ${botResult.reason}`;
        await this.flagSuspiciousActivity(walletAddress, 'bot_detection', botResult);
      }

      // 5. Abuse pattern detection
      const abuseResult = await this.detectAbusePatterns(walletAddress, activity);
      if (abuseResult.detected) {
        if (abuseResult.severity === 'critical') {
          blocked = true;
          blockReason = `Abuse pattern detected: ${abuseResult.reason}`;
        } else {
          warnings.push(abuseResult.reason || 'Potential abuse pattern detected');
        }
      }

      // 6. Network security analysis
      if (activity.ipAddress) {
        const networkResult = await this.analyzeNetworkSecurity(activity.ipAddress, walletAddress);
        if (networkResult.blocked) {
          blocked = true;
          blockReason = networkResult.reason || 'Network security violation';
        }
        warnings.push(...(networkResult.warnings || []));
      }

      // 7. Check existing restrictions
      const activeRestrictions = userProfile.restrictions.filter(r => 
        r.isActive && (!r.expiresAt || r.expiresAt > Date.now())
      );
      
      for (const restriction of activeRestrictions) {
        if (this.appliesToActivity(restriction, activity)) {
          blocked = true;
          blockReason = `Account restricted: ${restriction.reason}`;
          restrictions.push(restriction);
        }
      }

      // Update user trust score based on activity
      await this.updateTrustScore(walletAddress, activity, { blocked, warnings: warnings.length });

      // Generate security incidents if needed
      if (blocked || warnings.length > 0) {
        await this.generateSecurityIncident(walletAddress, activity, { blocked, blockReason, warnings });
      }

      const allowed = !blocked;

      console.log(`📊 Security monitoring result:`);
      console.log(`   Allowed: ${allowed}`);
      console.log(`   Warnings: ${warnings.length}`);
      console.log(`   Trust Score: ${userProfile.trustScore}`);
      if (!allowed) {
        console.log(`   Block Reason: ${blockReason}`);
      }

      return { allowed, reason: blockReason, warnings, restrictions };

    } catch (error) {
      console.error('Social security monitoring error:', error);
      // Fail safe - allow activity but log error
      return { allowed: true, warnings: ['Security monitoring error - activity allowed'] };
    }
  }

  // Rate limiting
  private async checkRateLimit(
    walletAddress: string,
    activity: SocialActivity
  ): Promise<{ allowed: boolean; reason?: string }> {
    const userRateLimits = this.rateLimits.get(walletAddress) || new Map();
    const activityLimits = userRateLimits.get(activity.type) || [];
    
    const now = Date.now();
    const config = this.getRateLimitConfig(activity.type);
    
    // Remove old timestamps
    const validTimestamps = activityLimits.filter(timestamp => 
      now - timestamp < config.window
    );
    
    if (validTimestamps.length >= config.maxActions) {
      // Apply penalty
      await this.applyRateLimitPenalty(walletAddress, config);
      
      return { 
        allowed: false, 
        reason: `Rate limit exceeded: ${validTimestamps.length}/${config.maxActions} ${activity.type} actions in ${config.window / 1000}s` 
      };
    }
    
    // Add current timestamp
    validTimestamps.push(now);
    userRateLimits.set(activity.type, validTimestamps);
    this.rateLimits.set(walletAddress, userRateLimits);
    
    return { allowed: true };
  }

  private getRateLimitConfig(activityType: string): RateLimitConfig {
    const configs = {
      'message': { window: 60000, maxActions: 20, penalty: 'timeout', penaltyDuration: 300000 }, // 20 messages per minute
      'comment': { window: 300000, maxActions: 10, penalty: 'timeout', penaltyDuration: 600000 }, // 10 comments per 5 minutes
      'username_change': { window: 3600000, maxActions: 1, penalty: 'timeout', penaltyDuration: 3600000 }, // 1 change per hour
      'achievement_claim': { window: 60000, maxActions: 5, penalty: 'warning', penaltyDuration: 0 }, // 5 claims per minute
      'referral_creation': { window: 3600000, maxActions: 5, penalty: 'timeout', penaltyDuration: 3600000 } // 5 referrals per hour
    };
    
    return configs[activityType] || { 
      window: 60000, 
      maxActions: 10, 
      penalty: 'warning', 
      penaltyDuration: 0,
      activityType 
    };
  }

  // Content validation
  private async validateContent(
    content: string,
    userProfile: UserTrustProfile
  ): Promise<{ allowed: boolean; reason?: string; warnings?: string[] }> {
    const warnings: string[] = [];
    
    // Check content filters
    for (const filter of this.contentFilters.values()) {
      if (!filter.enabled) continue;
      
      const filterResult = this.applyContentFilter(content, filter, userProfile);
      if (filterResult.triggered) {
        if (filter.action === 'block') {
          return { 
            allowed: false, 
            reason: `Content blocked: ${filter.name}` 
          };
        } else if (filter.action === 'warn') {
          warnings.push(`Content warning: ${filter.name}`);
        }
      }
    }
    
    // Additional content checks
    const lengthCheck = this.checkContentLength(content);
    if (!lengthCheck.valid) {
      return { allowed: false, reason: lengthCheck.reason };
    }
    
    const encodingCheck = this.checkContentEncoding(content);
    if (!encodingCheck.valid) {
      warnings.push(encodingCheck.reason || 'Suspicious content encoding');
    }
    
    return { allowed: true, warnings };
  }

  private applyContentFilter(
    content: string,
    filter: ContentFilter,
    userProfile: UserTrustProfile
  ): { triggered: boolean; confidence?: number } {
    // Check if user's trust level bypasses this filter
    if (filter.bypassTrustLevel && userProfile.trustScore >= filter.bypassTrustLevel) {
      return { triggered: false };
    }
    
    const lowerContent = content.toLowerCase();
    let matchCount = 0;
    
    for (const pattern of filter.patterns) {
      if (lowerContent.includes(pattern.toLowerCase())) {
        matchCount++;
      }
    }
    
    const confidence = matchCount / filter.patterns.length;
    const triggered = confidence > 0.3; // 30% match threshold
    
    return { triggered, confidence };
  }

  private checkContentLength(content: string): { valid: boolean; reason?: string } {
    if (content.length > 5000) {
      return { valid: false, reason: 'Content too long (max 5000 characters)' };
    }
    
    if (content.trim().length === 0) {
      return { valid: false, reason: 'Empty content not allowed' };
    }
    
    return { valid: true };
  }

  private checkContentEncoding(content: string): { valid: boolean; reason?: string } {
    // Check for suspicious unicode patterns
    const suspiciousPatterns = [
      /[\u200B-\u200D\uFEFF]/g, // Zero-width characters
      /[\u0000-\u001F]/g, // Control characters
      /[\uD800-\uDFFF]/g // Surrogate pairs
    ];
    
    for (const pattern of suspiciousPatterns) {
      if (pattern.test(content)) {
        return { valid: false, reason: 'Suspicious character encoding detected' };
      }
    }
    
    return { valid: true };
  }

  // Spam detection
  private async detectSpam(
    walletAddress: string,
    activity: SocialActivity
  ): Promise<SpamDetectionResult> {
    const patterns: SpamPattern[] = [];
    let totalConfidence = 0;
    
    // Get recent activities
    const recentActivities = this.getRecentActivities(walletAddress);
    
    // 1. Repetitive content detection
    if (activity.content) {
      const repetitiveCheck = this.checkRepetitiveContent(recentActivities, activity);
      if (repetitiveCheck.detected) {
        patterns.push(repetitiveCheck.pattern);
        totalConfidence += repetitiveCheck.pattern.confidence;
      }
    }
    
    // 2. Rapid posting detection
    const rapidCheck = this.checkRapidPosting(recentActivities, activity);
    if (rapidCheck.detected) {
      patterns.push(rapidCheck.pattern);
      totalConfidence += rapidCheck.pattern.confidence;
    }
    
    // 3. Duplicate activity detection
    const duplicateCheck = this.checkDuplicateActivity(recentActivities, activity);
    if (duplicateCheck.detected) {
      patterns.push(duplicateCheck.pattern);
      totalConfidence += duplicateCheck.pattern.confidence;
    }
    
    // 4. Suspicious timing detection
    const timingCheck = this.checkSuspiciousTiming(recentActivities, activity);
    if (timingCheck.detected) {
      patterns.push(timingCheck.pattern);
      totalConfidence += timingCheck.pattern.confidence;
    }
    
    const averageConfidence = patterns.length > 0 ? totalConfidence / patterns.length : 0;
    const isSpam = averageConfidence >= 70; // 70% confidence threshold
    const riskScore = Math.min(100, totalConfidence);
    
    return {
      isSpam,
      confidence: averageConfidence,
      reasons: patterns.map(p => p.description),
      riskScore,
      patterns
    };
  }

  private checkRepetitiveContent(
    recentActivities: SocialActivity[],
    currentActivity: SocialActivity
  ): { detected: boolean; pattern?: SpamPattern } {
    if (!currentActivity.content) {
      return { detected: false };
    }
    
    const similarCount = recentActivities.filter(activity => 
      activity.content && 
      this.calculateContentSimilarity(activity.content, currentActivity.content!) > 0.8
    ).length;
    
    if (similarCount >= 3) {
      return {
        detected: true,
        pattern: {
          type: 'repetitive_content',
          description: `${similarCount} similar messages detected`,
          confidence: Math.min(100, similarCount * 25),
          evidence: { similarCount, threshold: 3 }
        }
      };
    }
    
    return { detected: false };
  }

  private checkRapidPosting(
    recentActivities: SocialActivity[],
    currentActivity: SocialActivity
  ): { detected: boolean; pattern?: SpamPattern } {
    const fiveMinutesAgo = Date.now() - (5 * 60 * 1000);
    const recentCount = recentActivities.filter(activity => 
      activity.timestamp >= fiveMinutesAgo
    ).length;
    
    if (recentCount >= 15) { // 15 activities in 5 minutes
      return {
        detected: true,
        pattern: {
          type: 'rapid_posting',
          description: `${recentCount} activities in 5 minutes`,
          confidence: Math.min(100, (recentCount - 10) * 10),
          evidence: { recentCount, timeWindow: 5 * 60 * 1000 }
        }
      };
    }
    
    return { detected: false };
  }

  private checkDuplicateActivity(
    recentActivities: SocialActivity[],
    currentActivity: SocialActivity
  ): { detected: boolean; pattern?: SpamPattern } {
    const duplicates = recentActivities.filter(activity =>
      activity.type === currentActivity.type &&
      JSON.stringify(activity.metadata) === JSON.stringify(currentActivity.metadata)
    ).length;
    
    if (duplicates >= 2) {
      return {
        detected: true,
        pattern: {
          type: 'duplicate_activity',
          description: `${duplicates} duplicate activities detected`,
          confidence: Math.min(100, duplicates * 30),
          evidence: { duplicateCount: duplicates }
        }
      };
    }
    
    return { detected: false };
  }

  private checkSuspiciousTiming(
    recentActivities: SocialActivity[],
    currentActivity: SocialActivity
  ): { detected: boolean; pattern?: SpamPattern } {
    if (recentActivities.length < 5) {
      return { detected: false };
    }
    
    // Check for perfect timing intervals (bot behavior)
    const intervals = [];
    for (let i = 1; i < Math.min(recentActivities.length, 10); i++) {
      intervals.push(recentActivities[i-1].timestamp - recentActivities[i].timestamp);
    }
    
    const averageInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const variance = intervals.reduce((sum, interval) => 
      sum + Math.pow(interval - averageInterval, 2), 0
    ) / intervals.length;
    
    const standardDeviation = Math.sqrt(variance);
    const coefficientOfVariation = standardDeviation / averageInterval;
    
    // Perfect timing indicates bot behavior
    if (coefficientOfVariation < 0.1 && intervals.length >= 5) {
      return {
        detected: true,
        pattern: {
          type: 'suspicious_timing',
          description: 'Unrealistically consistent timing patterns',
          confidence: Math.max(70, 100 - (coefficientOfVariation * 1000)),
          evidence: { 
            coefficientOfVariation, 
            averageInterval, 
            intervalCount: intervals.length 
          }
        }
      };
    }
    
    return { detected: false };
  }

  // Bot detection
  private async detectBotBehavior(
    walletAddress: string,
    activity: SocialActivity
  ): Promise<{ isBot: boolean; confidence: number; reason?: string }> {
    const behaviorProfile = await this.getBehaviorProfile(walletAddress);
    let botScore = 0;
    const reasons: string[] = [];
    
    // 1. Device consistency check
    if (behaviorProfile.deviceConsistency.suspiciousDeviceEvents > 5) {
      botScore += 25;
      reasons.push('Multiple suspicious device events');
    }
    
    // 2. Timing analysis
    if (!behaviorProfile.timingAnalysis.humanLikePatterns) {
      botScore += 30;
      reasons.push('Non-human timing patterns');
    }
    
    // 3. Content analysis
    if (behaviorProfile.contentAnalysis.originalityScore < 0.3) {
      botScore += 20;
      reasons.push('Low content originality');
    }
    
    // 4. Activity patterns
    const suspiciousPatterns = behaviorProfile.activityPatterns.filter(p => p.suspicious).length;
    if (suspiciousPatterns >= 3) {
      botScore += 25;
      reasons.push('Multiple suspicious activity patterns');
    }
    
    const isBot = botScore >= 70;
    
    return {
      isBot,
      confidence: botScore,
      reason: isBot ? reasons.join(', ') : undefined
    };
  }

  // Abuse pattern detection
  private async detectAbusePatterns(
    walletAddress: string,
    activity: SocialActivity
  ): Promise<{ detected: boolean; severity?: 'low' | 'medium' | 'high' | 'critical'; reason?: string }> {
    const userProfile = await this.getUserTrustProfile(walletAddress);
    const recentActivities = this.getRecentActivities(walletAddress);
    
    // Check for harassment patterns
    const harassmentCheck = this.checkHarassmentPatterns(recentActivities, activity);
    if (harassmentCheck.detected) {
      return { detected: true, severity: 'high', reason: 'Harassment pattern detected' };
    }
    
    // Check for scam patterns
    const scamCheck = this.checkScamPatterns(activity);
    if (scamCheck.detected) {
      return { detected: true, severity: 'critical', reason: 'Potential scam content detected' };
    }
    
    // Check for manipulation patterns
    const manipulationCheck = this.checkManipulationPatterns(recentActivities, activity);
    if (manipulationCheck.detected) {
      return { detected: true, severity: 'medium', reason: 'Market manipulation detected' };
    }
    
    return { detected: false };
  }

  private checkHarassmentPatterns(
    recentActivities: SocialActivity[],
    activity: SocialActivity
  ): { detected: boolean } {
    // Simplified harassment detection
    if (!activity.content) return { detected: false };
    
    const aggressiveWords = ['stupid', 'idiot', 'hate', 'kill', 'die', 'loser'];
    const content = activity.content.toLowerCase();
    const aggressiveCount = aggressiveWords.filter(word => content.includes(word)).length;
    
    return { detected: aggressiveCount >= 2 };
  }

  private checkScamPatterns(activity: SocialActivity): { detected: boolean } {
    if (!activity.content) return { detected: false };
    
    const scamIndicators = [
      'guaranteed profit',
      'risk free',
      'send me',
      'double your',
      'free money',
      'click here',
      'limited time',
      'act now'
    ];
    
    const content = activity.content.toLowerCase();
    const scamCount = scamIndicators.filter(indicator => content.includes(indicator)).length;
    
    return { detected: scamCount >= 2 };
  }

  private checkManipulationPatterns(
    recentActivities: SocialActivity[],
    activity: SocialActivity
  ): { detected: boolean } {
    if (!activity.content) return { detected: false };
    
    const manipulationWords = ['pump', 'dump', 'moon', 'to the moon', 'buy now', 'sell now'];
    const content = activity.content.toLowerCase();
    const manipulationCount = manipulationWords.filter(word => content.includes(word)).length;
    
    return { detected: manipulationCount >= 2 };
  }

  // Network security analysis
  private async analyzeNetworkSecurity(
    ipAddress: string,
    walletAddress: string
  ): Promise<{ blocked: boolean; reason?: string; warnings?: string[] }> {
    const warnings: string[] = [];
    let blocked = false;
    let reason = '';
    
    const networkInfo = await this.getNetworkAnalysis(ipAddress);
    
    // Check VPN/Proxy usage
    if (networkInfo.isVPN || networkInfo.isProxy) {
      warnings.push('VPN/Proxy usage detected');
    }
    
    // Check Tor usage
    if (networkInfo.isTor) {
      blocked = true;
      reason = 'Tor network usage not allowed';
    }
    
    // Check IP reputation
    if (networkInfo.reputation === 'malicious') {
      blocked = true;
      reason = 'IP address flagged as malicious';
    }
    
    // Check for multiple accounts from same IP
    if (networkInfo.associatedAccounts.length > 5) {
      warnings.push('Multiple accounts detected from this IP');
    }
    
    return { blocked, reason, warnings };
  }

  // Trust score management
  private async updateTrustScore(
    walletAddress: string,
    activity: SocialActivity,
    result: { blocked: boolean; warnings: number }
  ): Promise<void> {
    const userProfile = await this.getUserTrustProfile(walletAddress);
    
    let scoreChange = 0;
    
    // Positive signals
    if (!result.blocked && result.warnings === 0) {
      scoreChange += 0.5; // Small positive increase for clean activity
    }
    
    // Negative signals
    if (result.blocked) {
      scoreChange -= 10; // Significant decrease for blocked activity
      userProfile.violationCount++;
      userProfile.lastViolation = Date.now();
    }
    
    if (result.warnings > 0) {
      scoreChange -= result.warnings * 2; // Decrease based on warning count
    }
    
    // Apply score change
    userProfile.trustScore = Math.max(
      this.MIN_TRUST_SCORE,
      Math.min(this.MAX_TRUST_SCORE, userProfile.trustScore + scoreChange)
    );
    
    // Update risk level
    userProfile.riskLevel = this.calculateRiskLevel(userProfile.trustScore);
    
    // Update activity count
    userProfile.activityCount++;
    userProfile.lastUpdated = Date.now();
    
    this.userProfiles.set(walletAddress, userProfile);
  }

  private calculateRiskLevel(trustScore: number): 'low' | 'medium' | 'high' | 'critical' {
    if (trustScore >= 80) return 'low';
    if (trustScore >= 60) return 'medium';
    if (trustScore >= 30) return 'high';
    return 'critical';
  }

  // Helper methods
  private storeActivity(walletAddress: string, activity: SocialActivity): void {
    const activities = this.recentActivities.get(walletAddress) || [];
    activities.unshift(activity); // Add to beginning
    
    // Keep only recent activities
    if (activities.length > this.MAX_RECENT_ACTIVITIES) {
      activities.splice(this.MAX_RECENT_ACTIVITIES);
    }
    
    this.recentActivities.set(walletAddress, activities);
  }

  private getRecentActivities(walletAddress: string): SocialActivity[] {
    return this.recentActivities.get(walletAddress) || [];
  }

  private calculateContentSimilarity(content1: string, content2: string): number {
    // Simplified similarity calculation
    const words1 = content1.toLowerCase().split(/\s+/);
    const words2 = content2.toLowerCase().split(/\s+/);
    
    const commonWords = words1.filter(word => words2.includes(word));
    const totalWords = new Set([...words1, ...words2]).size;
    
    return totalWords > 0 ? commonWords.length / totalWords : 0;
  }

  private async getUserTrustProfile(walletAddress: string): Promise<UserTrustProfile> {
    let profile = this.userProfiles.get(walletAddress);
    
    if (!profile) {
      profile = {
        walletAddress,
        trustScore: 50, // Start with neutral trust
        riskLevel: 'medium',
        verificationLevel: 'unverified',
        accountAge: 0,
        activityCount: 0,
        violationCount: 0,
        positiveSignals: [],
        negativeSignals: [],
        restrictions: [],
        lastUpdated: Date.now()
      };
      this.userProfiles.set(walletAddress, profile);
    }
    
    return profile;
  }

  private async getBehaviorProfile(walletAddress: string): Promise<BehaviorAnalysis> {
    let profile = this.behaviorProfiles.get(walletAddress);
    
    if (!profile) {
      profile = {
        walletAddress,
        activityPatterns: [],
        timingAnalysis: {
          averageSessionDuration: 0,
          typicalActiveHours: [],
          timezoneConsistency: 0,
          humanLikePatterns: true,
          suspiciousTimingEvents: 0
        },
        contentAnalysis: {
          averageContentLength: 0,
          vocabularyDiversity: 0,
          sentimentProfile: [],
          topicConsistency: 0,
          originalityScore: 1,
          suspiciousContentEvents: 0
        },
        networkAnalysis: {
          ipAddress: '',
          country: '',
          isVPN: false,
          isTor: false,
          isProxy: false,
          riskScore: 0,
          reputation: 'neutral',
          lastSeen: 0,
          associatedAccounts: []
        },
        deviceConsistency: {
          deviceChangeFrequency: 0,
          fingerprintStability: 1,
          suspiciousDeviceEvents: 0,
          knownDeviceCount: 1,
          lastDeviceChange: 0
        },
        overallBehaviorScore: 50,
        suspiciousIndicators: []
      };
      this.behaviorProfiles.set(walletAddress, profile);
    }
    
    return profile;
  }

  private async getNetworkAnalysis(ipAddress: string): Promise<NetworkAnalysis> {
    let analysis = this.networkAnalysis.get(ipAddress);
    
    if (!analysis) {
      analysis = {
        ipAddress,
        country: 'US', // Mock
        isVPN: false,
        isTor: false,
        isProxy: false,
        riskScore: 0,
        reputation: 'neutral',
        lastSeen: Date.now(),
        associatedAccounts: []
      };
      this.networkAnalysis.set(ipAddress, analysis);
    }
    
    return analysis;
  }

  private appliesToActivity(restriction: UserRestriction, activity: SocialActivity): boolean {
    switch (restriction.type) {
      case 'content_block':
        return activity.content !== undefined;
      case 'feature_disable':
        return restriction.metadata?.disabledFeatures?.includes(activity.type);
      case 'temporary_ban':
      case 'permanent_ban':
        return true;
      default:
        return false;
    }
  }

  private async applyRateLimitPenalty(walletAddress: string, config: RateLimitConfig): Promise<void> {
    const userProfile = await this.getUserTrustProfile(walletAddress);
    
    if (config.penalty === 'timeout' || config.penalty === 'suspension') {
      const restriction: UserRestriction = {
        type: config.penalty === 'timeout' ? 'rate_limit' : 'temporary_ban',
        reason: `Rate limit exceeded for ${config.activityType}`,
        appliedAt: Date.now(),
        expiresAt: Date.now() + config.penaltyDuration,
        isActive: true
      };
      
      userProfile.restrictions.push(restriction);
    }
    
    // Decrease trust score
    userProfile.trustScore = Math.max(0, userProfile.trustScore - 5);
  }

  private async flagSuspiciousActivity(
    walletAddress: string,
    type: string,
    evidence: any
  ): Promise<void> {
    const currentFlags = this.suspiciousPatterns.get(walletAddress) || 0;
    this.suspiciousPatterns.set(walletAddress, currentFlags + 1);
    
    console.log(`🚨 Suspicious activity flagged: ${type} for ${walletAddress.substring(0, 8)}...`);
    
    // Auto-suspend if too many flags
    if (currentFlags >= 5) {
      await this.autoSuspendUser(walletAddress, 'Multiple suspicious activities');
    }
  }

  private async autoSuspendUser(walletAddress: string, reason: string): Promise<void> {
    const userProfile = await this.getUserTrustProfile(walletAddress);
    
    const restriction: UserRestriction = {
      type: 'temporary_ban',
      reason: `Auto-suspended: ${reason}`,
      appliedAt: Date.now(),
      expiresAt: Date.now() + (24 * 60 * 60 * 1000), // 24 hours
      isActive: true
    };
    
    userProfile.restrictions.push(restriction);
    userProfile.trustScore = 0;
    
    console.log(`🔒 User auto-suspended: ${walletAddress.substring(0, 8)}... - ${reason}`);
  }

  private async generateSecurityIncident(
    walletAddress: string,
    activity: SocialActivity,
    result: { blocked: boolean; blockReason: string; warnings: string[] }
  ): Promise<void> {
    const incidentId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
    
    const incident: SecurityIncident = {
      id: incidentId,
      ruleId: 'general_security',
      walletAddress,
      activityId: activity.id,
      severity: result.blocked ? 'high' : 'medium',
      description: result.blocked ? result.blockReason : result.warnings.join('; '),
      evidence: [],
      status: 'open',
      autoResolved: false,
      createdAt: Date.now()
    };
    
    this.incidents.set(incidentId, incident);
  }

  // Initialize security rules
  private initializeSecurityRules(): void {
    const defaultRules: SecurityRule[] = [
      {
        id: 'rate_limit_messages',
        name: 'Message Rate Limiting',
        type: 'rate_limit',
        enabled: true,
        severity: 'medium',
        parameters: { maxPerMinute: 20 },
        action: 'rate_limit',
        createdAt: Date.now(),
        triggerCount: 0
      },
      {
        id: 'spam_detection',
        name: 'Spam Content Detection',
        type: 'spam_detection',
        enabled: true,
        severity: 'high',
        parameters: { confidence: 70 },
        action: 'block',
        createdAt: Date.now(),
        triggerCount: 0
      },
      {
        id: 'bot_detection',
        name: 'Bot Behavior Detection',
        type: 'bot_detection',
        enabled: true,
        severity: 'critical',
        parameters: { confidence: 85 },
        action: 'suspend',
        createdAt: Date.now(),
        triggerCount: 0
      }
    ];

    defaultRules.forEach(rule => this.securityRules.set(rule.id, rule));
    console.log(`🛡️ Security rules initialized: ${defaultRules.length} rules active`);
  }

  // Initialize content filters
  private initializeContentFilters(): void {
    const defaultFilters: ContentFilter[] = [
      {
        id: 'profanity_filter',
        name: 'Profanity Filter',
        patterns: ['fuck', 'shit', 'damn', 'bitch', 'asshole'],
        type: 'profanity',
        severity: 'medium',
        enabled: true,
        action: 'warn',
        bypassTrustLevel: 80
      },
      {
        id: 'scam_filter',
        name: 'Scam Content Filter',
        patterns: ['guaranteed profit', 'risk free', 'double your money', 'free crypto'],
        type: 'scam',
        severity: 'critical',
        enabled: true,
        action: 'block'
      },
      {
        id: 'spam_filter',
        name: 'Spam Content Filter',
        patterns: ['click here', 'buy now', 'limited time', 'act fast'],
        type: 'spam',
        severity: 'high',
        enabled: true,
        action: 'block'
      }
    ];

    defaultFilters.forEach(filter => this.contentFilters.set(filter.id, filter));
    console.log(`🔍 Content filters initialized: ${defaultFilters.length} filters active`);
  }

  // Background monitoring
  private startSecurityMonitoring(): void {
    // Trust score decay
    setInterval(() => {
      this.applyTrustScoreDecay();
    }, 24 * 60 * 60 * 1000); // Daily

    // Restriction cleanup
    setInterval(() => {
      this.cleanupExpiredRestrictions();
    }, 60 * 60 * 1000); // Hourly

    // Security analysis
    setInterval(() => {
      this.performSecurityAnalysis();
    }, 10 * 60 * 1000); // Every 10 minutes
  }

  private applyTrustScoreDecay(): void {
    for (const [walletAddress, profile] of this.userProfiles.entries()) {
      if (profile.trustScore > 50) {
        profile.trustScore = Math.max(50, profile.trustScore * this.TRUST_SCORE_DECAY_RATE);
        profile.riskLevel = this.calculateRiskLevel(profile.trustScore);
      }
    }
  }

  private cleanupExpiredRestrictions(): void {
    const now = Date.now();
    for (const profile of this.userProfiles.values()) {
      profile.restrictions = profile.restrictions.filter(restriction => 
        !restriction.expiresAt || restriction.expiresAt > now
      );
    }
  }

  private performSecurityAnalysis(): void {
    const highRiskUsers = Array.from(this.userProfiles.values())
      .filter(profile => profile.riskLevel === 'critical').length;
    
    const activeIncidents = Array.from(this.incidents.values())
      .filter(incident => incident.status === 'open').length;
    
    if (highRiskUsers > 10 || activeIncidents > 50) {
      console.log(`⚠️ High security activity detected: ${highRiskUsers} high-risk users, ${activeIncidents} open incidents`);
    }
  }

  // Public getters
  getUserTrustScore(walletAddress: string): number {
    const profile = this.userProfiles.get(walletAddress);
    return profile?.trustScore || 50;
  }

  getUserRestrictions(walletAddress: string): UserRestriction[] {
    const profile = this.userProfiles.get(walletAddress);
    return profile?.restrictions.filter(r => r.isActive) || [];
  }

  getSecurityMetrics(): {
    totalUsers: number;
    activeRestrictions: number;
    openIncidents: number;
    averageTrustScore: number;
  } {
    const totalUsers = this.userProfiles.size;
    const activeRestrictions = Array.from(this.userProfiles.values())
      .reduce((total, profile) => total + profile.restrictions.filter(r => r.isActive).length, 0);
    const openIncidents = Array.from(this.incidents.values())
      .filter(incident => incident.status === 'open').length;
    const averageTrustScore = Array.from(this.userProfiles.values())
      .reduce((sum, profile) => sum + profile.trustScore, 0) / Math.max(1, totalUsers);

    return { totalUsers, activeRestrictions, openIncidents, averageTrustScore };
  }
}

export default SocialSecurityMonitor;