import * as crypto from 'crypto';
import { PublicKey } from '@solana/web3.js';

export interface PrivacyConsent {
  walletAddress: string;
  consentGiven: boolean;
  consentDate: number;
  consentVersion: string;
  consentType: 'essential' | 'analytics' | 'marketing' | 'social' | 'all';
  ipAddress?: string;
  userAgent?: string;
  consentMethod: 'explicit' | 'implied' | 'granular';
  withdrawnAt?: number;
  withdrawalReason?: string;
}

export interface DataProcessingPurpose {
  id: string;
  name: string;
  description: string;
  legalBasis: 'consent' | 'contract' | 'legal_obligation' | 'vital_interests' | 'public_task' | 'legitimate_interests';
  dataTypes: string[];
  retentionPeriod: number; // Days
  isOptional: boolean;
  thirdParties: string[];
}

export interface PersonalDataRecord {
  id: string;
  walletAddress: string;
  dataType: string;
  data: any;
  purpose: string;
  lawfulBasis: string;
  createdAt: number;
  lastAccessed?: number;
  encrypted: boolean;
  anonymized: boolean;
  pseudonymized: boolean;
  expiresAt?: number;
  deletionScheduled?: number;
  source: string;
}

export interface DataSubjectRequest {
  id: string;
  walletAddress: string;
  requestType: 'access' | 'rectification' | 'erasure' | 'portability' | 'restriction' | 'objection';
  status: 'pending' | 'processing' | 'completed' | 'rejected' | 'appeal';
  submittedAt: number;
  completedAt?: number;
  requestedBy: string;
  description: string;
  verificationMethod: 'wallet_signature' | 'email_verification' | 'identity_document';
  verificationStatus: 'pending' | 'verified' | 'failed';
  responseData?: any;
  rejectionReason?: string;
  appealDeadline?: number;
}

export interface PrivacySettings {
  walletAddress: string;
  dataMinimization: boolean;
  profileVisibility: 'public' | 'friends' | 'private';
  leaderboardParticipation: boolean;
  achievementVisibility: boolean;
  activityTracking: boolean;
  analyticsOptOut: boolean;
  marketingOptOut: boolean;
  thirdPartySharing: boolean;
  dataRetentionPreference: number; // Days
  contactPreferences: ContactPreference[];
  lastUpdated: number;
}

export interface ContactPreference {
  type: 'email' | 'sms' | 'push' | 'in_app';
  purpose: 'security' | 'updates' | 'marketing' | 'social';
  enabled: boolean;
  frequency: 'immediate' | 'daily' | 'weekly' | 'monthly';
}

export interface DataBreachIncident {
  id: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  detectedAt: number;
  reportedAt?: number;
  description: string;
  affectedDataTypes: string[];
  affectedUserCount: number;
  affectedUsers: string[];
  containmentMeasures: string[];
  notificationRequired: boolean;
  authorityNotified: boolean;
  usersNotified: boolean;
  status: 'detected' | 'contained' | 'investigated' | 'resolved';
  rootCause?: string;
  preventiveMeasures?: string[];
}

export interface ComplianceAuditLog {
  id: string;
  timestamp: number;
  action: string;
  walletAddress?: string;
  dataType?: string;
  purpose?: string;
  legalBasis?: string;
  operator: string;
  ipAddress?: string;
  details: Record<string, any>;
  compliance: boolean;
  riskLevel: 'low' | 'medium' | 'high';
}

export interface AnonymizationRecord {
  originalId: string;
  anonymizedId: string;
  technique: 'k_anonymity' | 'l_diversity' | 'differential_privacy' | 'synthetic_data';
  anonymizedAt: number;
  dataTypes: string[];
  utilityScore: number; // 0-100
  privacyRisk: number; // 0-100
  reversible: boolean;
}

export interface DataTransfer {
  id: string;
  walletAddress: string;
  transferType: 'export' | 'migration' | 'backup' | 'sharing';
  destination: string;
  dataTypes: string[];
  transferredAt: number;
  method: 'api' | 'file_download' | 'secure_transfer';
  encryption: boolean;
  lawfulBasis: string;
  adequacyDecision?: boolean;
  safeguards?: string[];
}

export class PrivacyComplianceManager {
  private consents = new Map<string, PrivacyConsent[]>();
  private dataRecords = new Map<string, PersonalDataRecord[]>();
  private dataSubjectRequests = new Map<string, DataSubjectRequest>();
  private privacySettings = new Map<string, PrivacySettings>();
  private processingPurposes = new Map<string, DataProcessingPurpose>();
  private auditLogs: ComplianceAuditLog[] = [];
  private dataBreaches = new Map<string, DataBreachIncident>();
  private anonymizationRecords = new Map<string, AnonymizationRecord>();
  private dataTransfers = new Map<string, DataTransfer>();
  private encryptionKey: string;
  
  private readonly CONSENT_VERSION = '2024.1';
  private readonly DEFAULT_RETENTION_DAYS = 90;
  private readonly GDPR_RESPONSE_DEADLINE = 30; // Days
  private readonly BREACH_NOTIFICATION_DEADLINE = 72; // Hours

  constructor(encryptionKey?: string) {
    this.encryptionKey = encryptionKey || this.generateEncryptionKey();
    this.initializeProcessingPurposes();
    this.startComplianceMonitoring();
  }

  // Consent management
  async recordConsent(
    walletAddress: string,
    consentType: PrivacyConsent['consentType'],
    consentMethod: PrivacyConsent['consentMethod'] = 'explicit',
    metadata?: { ipAddress?: string; userAgent?: string }
  ): Promise<string> {
    try {
      console.log(`📋 Recording consent: ${consentType} for ${walletAddress.substring(0, 8)}...`);

      const consent: PrivacyConsent = {
        walletAddress,
        consentGiven: true,
        consentDate: Date.now(),
        consentVersion: this.CONSENT_VERSION,
        consentType,
        consentMethod,
        ipAddress: metadata?.ipAddress,
        userAgent: metadata?.userAgent
      };

      // Store consent
      const userConsents = this.consents.get(walletAddress) || [];
      userConsents.push(consent);
      this.consents.set(walletAddress, userConsents);

      // Log for compliance
      await this.logComplianceAction('consent_recorded', walletAddress, {
        consentType,
        consentMethod,
        version: this.CONSENT_VERSION
      });

      console.log(`✅ Consent recorded: ${consentType}`);
      return `consent_${Date.now()}`;

    } catch (error) {
      console.error('Failed to record consent:', error);
      throw error;
    }
  }

  async withdrawConsent(
    walletAddress: string,
    consentType: PrivacyConsent['consentType'],
    reason?: string
  ): Promise<boolean> {
    try {
      console.log(`❌ Withdrawing consent: ${consentType} for ${walletAddress.substring(0, 8)}...`);

      const userConsents = this.consents.get(walletAddress) || [];
      const consent = userConsents.find(c => 
        c.consentType === consentType && 
        c.consentGiven && 
        !c.withdrawnAt
      );

      if (!consent) {
        throw new Error('No active consent found for withdrawal');
      }

      // Mark consent as withdrawn
      consent.consentGiven = false;
      consent.withdrawnAt = Date.now();
      consent.withdrawalReason = reason;

      // Handle data deletion based on consent withdrawal
      await this.handleConsentWithdrawal(walletAddress, consentType);

      // Log for compliance
      await this.logComplianceAction('consent_withdrawn', walletAddress, {
        consentType,
        reason,
        withdrawnAt: consent.withdrawnAt
      });

      console.log(`✅ Consent withdrawn: ${consentType}`);
      return true;

    } catch (error) {
      console.error('Failed to withdraw consent:', error);
      throw error;
    }
  }

  // Data subject rights (GDPR Articles 15-22)
  async handleDataSubjectRequest(
    walletAddress: string,
    requestType: DataSubjectRequest['requestType'],
    description: string,
    verificationMethod: DataSubjectRequest['verificationMethod'] = 'wallet_signature'
  ): Promise<string> {
    try {
      console.log(`📨 Processing data subject request: ${requestType} for ${walletAddress.substring(0, 8)}...`);

      const requestId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
      
      const request: DataSubjectRequest = {
        id: requestId,
        walletAddress,
        requestType,
        status: 'pending',
        submittedAt: Date.now(),
        requestedBy: walletAddress,
        description,
        verificationMethod,
        verificationStatus: 'pending'
      };

      this.dataSubjectRequests.set(requestId, request);

      // Verify request authenticity
      const verificationResult = await this.verifyDataSubjectRequest(request);
      if (!verificationResult.verified) {
        request.status = 'rejected';
        request.rejectionReason = 'Verification failed';
        return requestId;
      }

      request.verificationStatus = 'verified';
      request.status = 'processing';

      // Process request based on type
      await this.processDataSubjectRequest(request);

      // Log for compliance
      await this.logComplianceAction('data_subject_request', walletAddress, {
        requestType,
        requestId,
        status: request.status
      });

      console.log(`✅ Data subject request processed: ${requestId}`);
      return requestId;

    } catch (error) {
      console.error('Failed to handle data subject request:', error);
      throw error;
    }
  }

  // Right to access (GDPR Article 15)
  async processAccessRequest(walletAddress: string): Promise<any> {
    try {
      console.log(`📋 Processing access request for ${walletAddress.substring(0, 8)}...`);

      const userData = {
        personalData: await this.getUserPersonalData(walletAddress),
        processingPurposes: await this.getUserProcessingPurposes(walletAddress),
        dataRecipients: await this.getUserDataRecipients(walletAddress),
        retentionPeriods: await this.getUserRetentionPeriods(walletAddress),
        rights: this.getDataSubjectRights(),
        consents: this.getUserConsents(walletAddress),
        transfers: this.getUserDataTransfers(walletAddress)
      };

      // Redact sensitive information
      const redactedData = this.redactSensitiveData(userData);

      console.log(`✅ Access request data compiled`);
      return redactedData;

    } catch (error) {
      console.error('Failed to process access request:', error);
      throw error;
    }
  }

  // Right to erasure (GDPR Article 17)
  async processErasureRequest(walletAddress: string, reason: string): Promise<boolean> {
    try {
      console.log(`🗑️ Processing erasure request for ${walletAddress.substring(0, 8)}...`);

      // Check if erasure is legally permissible
      const erasureCheck = await this.checkErasurePermissibility(walletAddress, reason);
      if (!erasureCheck.permitted) {
        throw new Error(`Erasure not permitted: ${erasureCheck.reason}`);
      }

      // Schedule data deletion
      const deletionTasks = await this.scheduleDataDeletion(walletAddress);

      // Anonymize data that cannot be deleted immediately
      const anonymizationTasks = await this.scheduleDataAnonymization(walletAddress);

      // Log deletion/anonymization actions
      await this.logComplianceAction('data_erasure', walletAddress, {
        reason,
        deletionTasks: deletionTasks.length,
        anonymizationTasks: anonymizationTasks.length
      });

      console.log(`✅ Erasure request processed: ${deletionTasks.length} deletions, ${anonymizationTasks.length} anonymizations`);
      return true;

    } catch (error) {
      console.error('Failed to process erasure request:', error);
      throw error;
    }
  }

  // Right to data portability (GDPR Article 20)
  async processPortabilityRequest(walletAddress: string, format: 'json' | 'csv' | 'xml' = 'json'): Promise<{
    data: any;
    transferId: string;
    downloadUrl?: string;
  }> {
    try {
      console.log(`📦 Processing portability request for ${walletAddress.substring(0, 8)}...`);

      // Get portable data (only data provided by user or automatically collected)
      const portableData = await this.getPortableUserData(walletAddress);

      // Create secure download
      const transferId = await this.createSecureDataTransfer(walletAddress, portableData, format);

      console.log(`✅ Portability request processed: ${transferId}`);
      return {
        data: portableData,
        transferId,
        downloadUrl: `https://api.example.com/data-export/${transferId}`
      };

    } catch (error) {
      console.error('Failed to process portability request:', error);
      throw error;
    }
  }

  // Privacy settings management
  async updatePrivacySettings(
    walletAddress: string,
    settings: Partial<PrivacySettings>
  ): Promise<boolean> {
    try {
      console.log(`⚙️ Updating privacy settings for ${walletAddress.substring(0, 8)}...`);

      let currentSettings = this.privacySettings.get(walletAddress);
      
      if (!currentSettings) {
        currentSettings = this.createDefaultPrivacySettings(walletAddress);
      }

      // Validate settings
      const validationResult = this.validatePrivacySettings(settings);
      if (!validationResult.valid) {
        throw new Error(`Invalid privacy settings: ${validationResult.reason}`);
      }

      // Update settings
      Object.assign(currentSettings, settings);
      currentSettings.lastUpdated = Date.now();

      this.privacySettings.set(walletAddress, currentSettings);

      // Apply settings changes
      await this.applyPrivacySettings(walletAddress, currentSettings);

      // Log for compliance
      await this.logComplianceAction('privacy_settings_updated', walletAddress, {
        settingsChanged: Object.keys(settings)
      });

      console.log(`✅ Privacy settings updated`);
      return true;

    } catch (error) {
      console.error('Failed to update privacy settings:', error);
      throw error;
    }
  }

  // Data encryption and anonymization
  async encryptPersonalData(data: any, purpose: string): Promise<string> {
    try {
      const algorithm = 'aes-256-gcm';
      const iv = crypto.randomBytes(16);
      const cipher = crypto.createCipher(algorithm, this.encryptionKey);
      
      const dataString = JSON.stringify({
        data,
        purpose,
        timestamp: Date.now()
      });
      
      let encrypted = cipher.update(dataString, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      
      return `${iv.toString('hex')}:${encrypted}`;
    } catch (error) {
      console.error('Data encryption failed:', error);
      throw error;
    }
  }

  async decryptPersonalData(encryptedData: string): Promise<any> {
    try {
      const [ivHex, encrypted] = encryptedData.split(':');
      const algorithm = 'aes-256-gcm';
      const decipher = crypto.createDecipher(algorithm, this.encryptionKey);
      
      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      
      return JSON.parse(decrypted);
    } catch (error) {
      console.error('Data decryption failed:', error);
      throw error;
    }
  }

  async anonymizeData(
    walletAddress: string,
    dataType: string,
    technique: AnonymizationRecord['technique'] = 'k_anonymity'
  ): Promise<string> {
    try {
      console.log(`🎭 Anonymizing data: ${dataType} for ${walletAddress.substring(0, 8)}...`);

      const originalData = await this.getUserDataByType(walletAddress, dataType);
      if (!originalData) {
        throw new Error('No data found for anonymization');
      }

      // Generate anonymous ID
      const anonymizedId = crypto.createHash('sha256')
        .update(`${walletAddress}:${dataType}:${Date.now()}`)
        .digest('hex');

      // Apply anonymization technique
      const anonymizedData = await this.applyAnonymizationTechnique(originalData, technique);

      // Record anonymization
      const record: AnonymizationRecord = {
        originalId: walletAddress,
        anonymizedId,
        technique,
        anonymizedAt: Date.now(),
        dataTypes: [dataType],
        utilityScore: this.calculateUtilityScore(originalData, anonymizedData),
        privacyRisk: this.calculatePrivacyRisk(anonymizedData, technique),
        reversible: technique === 'synthetic_data'
      };

      this.anonymizationRecords.set(anonymizedId, record);

      // Replace original data with anonymized version
      await this.replaceWithAnonymizedData(walletAddress, dataType, anonymizedData, anonymizedId);

      console.log(`✅ Data anonymized: ${anonymizedId}`);
      return anonymizedId;

    } catch (error) {
      console.error('Data anonymization failed:', error);
      throw error;
    }
  }

  // Data breach management
  async reportDataBreach(
    severity: DataBreachIncident['severity'],
    description: string,
    affectedDataTypes: string[],
    affectedUsers: string[]
  ): Promise<string> {
    try {
      console.log(`🚨 Reporting data breach: ${severity} severity`);

      const breachId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
      
      const incident: DataBreachIncident = {
        id: breachId,
        severity,
        detectedAt: Date.now(),
        description,
        affectedDataTypes,
        affectedUserCount: affectedUsers.length,
        affectedUsers,
        containmentMeasures: [],
        notificationRequired: severity === 'high' || severity === 'critical',
        authorityNotified: false,
        usersNotified: false,
        status: 'detected'
      };

      this.dataBreaches.set(breachId, incident);

      // Immediate containment measures
      await this.implementContainmentMeasures(incident);

      // Schedule notifications if required
      if (incident.notificationRequired) {
        await this.scheduleBreachNotifications(incident);
      }

      // Log for compliance
      await this.logComplianceAction('data_breach_reported', undefined, {
        breachId,
        severity,
        affectedUserCount: affectedUsers.length
      });

      console.log(`🚨 Data breach reported: ${breachId}`);
      return breachId;

    } catch (error) {
      console.error('Failed to report data breach:', error);
      throw error;
    }
  }

  // Helper methods
  private async verifyDataSubjectRequest(request: DataSubjectRequest): Promise<{ verified: boolean; reason?: string }> {
    // Simplified verification - in production, implement proper verification
    switch (request.verificationMethod) {
      case 'wallet_signature':
        // Verify wallet ownership through signature
        return { verified: true };
      
      case 'email_verification':
        // Send verification email
        return { verified: true };
      
      case 'identity_document':
        // Manual identity verification process
        return { verified: true };
      
      default:
        return { verified: false, reason: 'Unknown verification method' };
    }
  }

  private async processDataSubjectRequest(request: DataSubjectRequest): Promise<void> {
    try {
      switch (request.requestType) {
        case 'access':
          request.responseData = await this.processAccessRequest(request.walletAddress);
          break;
        
        case 'erasure':
          await this.processErasureRequest(request.walletAddress, request.description);
          break;
        
        case 'portability':
          request.responseData = await this.processPortabilityRequest(request.walletAddress);
          break;
        
        case 'rectification':
          // Handle data correction requests
          await this.processRectificationRequest(request);
          break;
        
        case 'restriction':
          // Handle processing restriction requests
          await this.processRestrictionRequest(request);
          break;
        
        case 'objection':
          // Handle objection to processing
          await this.processObjectionRequest(request);
          break;
      }
      
      request.status = 'completed';
      request.completedAt = Date.now();
      
    } catch (error) {
      request.status = 'rejected';
      request.rejectionReason = error.message;
    }
  }

  private async getUserPersonalData(walletAddress: string): Promise<any> {
    const userRecords = this.dataRecords.get(walletAddress) || [];
    return userRecords.map(record => ({
      type: record.dataType,
      purpose: record.purpose,
      created: new Date(record.createdAt).toISOString(),
      lastAccessed: record.lastAccessed ? new Date(record.lastAccessed).toISOString() : null,
      encrypted: record.encrypted,
      source: record.source
    }));
  }

  private async getUserProcessingPurposes(walletAddress: string): Promise<any> {
    const userRecords = this.dataRecords.get(walletAddress) || [];
    const purposes = new Set(userRecords.map(r => r.purpose));
    
    return Array.from(purposes).map(purposeId => {
      const purpose = this.processingPurposes.get(purposeId);
      return purpose ? {
        name: purpose.name,
        description: purpose.description,
        legalBasis: purpose.legalBasis,
        retentionPeriod: purpose.retentionPeriod
      } : null;
    }).filter(Boolean);
  }

  private getUserConsents(walletAddress: string): PrivacyConsent[] {
    return this.consents.get(walletAddress) || [];
  }

  private getUserDataTransfers(walletAddress: string): DataTransfer[] {
    return Array.from(this.dataTransfers.values())
      .filter(transfer => transfer.walletAddress === walletAddress);
  }

  private getDataSubjectRights(): string[] {
    return [
      'Right to be informed',
      'Right of access',
      'Right to rectification',
      'Right to erasure',
      'Right to restrict processing',
      'Right to data portability',
      'Right to object',
      'Rights in relation to automated decision making and profiling'
    ];
  }

  private redactSensitiveData(data: any): any {
    // Redact sensitive information before providing to user
    const redacted = JSON.parse(JSON.stringify(data));
    
    // Example redactions
    if (redacted.personalData) {
      redacted.personalData.forEach((item: any) => {
        if (item.type === 'internal_notes') {
          item.data = '[REDACTED]';
        }
      });
    }
    
    return redacted;
  }

  private async checkErasurePermissibility(walletAddress: string, reason: string): Promise<{ permitted: boolean; reason?: string }> {
    // Check if data can be legally erased
    const userRecords = this.dataRecords.get(walletAddress) || [];
    
    // Check for legal obligations to retain data
    const legalObligations = userRecords.filter(record => 
      record.lawfulBasis === 'legal_obligation'
    );
    
    if (legalObligations.length > 0) {
      return { 
        permitted: false, 
        reason: 'Data subject to legal retention requirements' 
      };
    }
    
    return { permitted: true };
  }

  private async scheduleDataDeletion(walletAddress: string): Promise<string[]> {
    const tasks: string[] = [];
    
    // Schedule deletion of user data
    tasks.push('user_profile');
    tasks.push('activity_history');
    tasks.push('preferences');
    
    // In production, implement actual deletion scheduling
    console.log(`📅 Scheduled ${tasks.length} deletion tasks for ${walletAddress.substring(0, 8)}...`);
    
    return tasks;
  }

  private async scheduleDataAnonymization(walletAddress: string): Promise<string[]> {
    const tasks: string[] = [];
    
    // Schedule anonymization of aggregated data
    tasks.push('usage_statistics');
    tasks.push('performance_metrics');
    
    console.log(`📅 Scheduled ${tasks.length} anonymization tasks for ${walletAddress.substring(0, 8)}...`);
    
    return tasks;
  }

  private async getPortableUserData(walletAddress: string): Promise<any> {
    // Get data that user provided or was automatically collected with consent
    const userRecords = this.dataRecords.get(walletAddress) || [];
    const portableRecords = userRecords.filter(record => 
      record.lawfulBasis === 'consent' || record.source === 'user_provided'
    );
    
    return {
      userProfile: portableRecords.filter(r => r.dataType === 'profile'),
      preferences: portableRecords.filter(r => r.dataType === 'preferences'),
      activityData: portableRecords.filter(r => r.dataType === 'activity'),
      exportedAt: new Date().toISOString(),
      format: 'GDPR_compliant'
    };
  }

  private async createSecureDataTransfer(
    walletAddress: string,
    data: any,
    format: string
  ): Promise<string> {
    const transferId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
    
    const transfer: DataTransfer = {
      id: transferId,
      walletAddress,
      transferType: 'export',
      destination: 'user_download',
      dataTypes: Object.keys(data),
      transferredAt: Date.now(),
      method: 'file_download',
      encryption: true,
      lawfulBasis: 'data_portability_right'
    };
    
    this.dataTransfers.set(transferId, transfer);
    
    return transferId;
  }

  private createDefaultPrivacySettings(walletAddress: string): PrivacySettings {
    return {
      walletAddress,
      dataMinimization: true,
      profileVisibility: 'private',
      leaderboardParticipation: false,
      achievementVisibility: false,
      activityTracking: true,
      analyticsOptOut: false,
      marketingOptOut: true,
      thirdPartySharing: false,
      dataRetentionPreference: this.DEFAULT_RETENTION_DAYS,
      contactPreferences: [
        { type: 'email', purpose: 'security', enabled: true, frequency: 'immediate' },
        { type: 'email', purpose: 'updates', enabled: false, frequency: 'weekly' },
        { type: 'email', purpose: 'marketing', enabled: false, frequency: 'monthly' }
      ],
      lastUpdated: Date.now()
    };
  }

  private validatePrivacySettings(settings: Partial<PrivacySettings>): { valid: boolean; reason?: string } {
    if (settings.dataRetentionPreference && settings.dataRetentionPreference < 30) {
      return { valid: false, reason: 'Minimum retention period is 30 days' };
    }
    
    return { valid: true };
  }

  private async applyPrivacySettings(walletAddress: string, settings: PrivacySettings): Promise<void> {
    // Apply privacy settings to user data and processing
    console.log(`⚙️ Applying privacy settings for ${walletAddress.substring(0, 8)}...`);
    
    // Example applications
    if (!settings.leaderboardParticipation) {
      await this.removeFromLeaderboards(walletAddress);
    }
    
    if (settings.analyticsOptOut) {
      await this.excludeFromAnalytics(walletAddress);
    }
    
    if (settings.dataMinimization) {
      await this.minimizeDataCollection(walletAddress);
    }
  }

  private async handleConsentWithdrawal(walletAddress: string, consentType: PrivacyConsent['consentType']): Promise<void> {
    console.log(`🔄 Handling consent withdrawal: ${consentType} for ${walletAddress.substring(0, 8)}...`);
    
    switch (consentType) {
      case 'analytics':
        await this.stopAnalyticsTracking(walletAddress);
        break;
      case 'marketing':
        await this.removeFromMarketing(walletAddress);
        break;
      case 'social':
        await this.limitSocialFeatures(walletAddress);
        break;
      case 'all':
        await this.processFullDataDeletion(walletAddress);
        break;
    }
  }

  // Anonymization techniques
  private async applyAnonymizationTechnique(data: any, technique: AnonymizationRecord['technique']): Promise<any> {
    switch (technique) {
      case 'k_anonymity':
        return this.applyKAnonymity(data);
      case 'l_diversity':
        return this.applyLDiversity(data);
      case 'differential_privacy':
        return this.applyDifferentialPrivacy(data);
      case 'synthetic_data':
        return this.generateSyntheticData(data);
      default:
        throw new Error(`Unknown anonymization technique: ${technique}`);
    }
  }

  private applyKAnonymity(data: any): any {
    // Simplified k-anonymity implementation
    return {
      ...data,
      _anonymized: true,
      _technique: 'k_anonymity',
      _anonymizedAt: Date.now()
    };
  }

  private applyLDiversity(data: any): any {
    // Simplified l-diversity implementation
    return {
      ...data,
      _anonymized: true,
      _technique: 'l_diversity',
      _anonymizedAt: Date.now()
    };
  }

  private applyDifferentialPrivacy(data: any): any {
    // Simplified differential privacy implementation
    return {
      ...data,
      _anonymized: true,
      _technique: 'differential_privacy',
      _anonymizedAt: Date.now()
    };
  }

  private generateSyntheticData(data: any): any {
    // Simplified synthetic data generation
    return {
      synthetic: true,
      structure: typeof data,
      _technique: 'synthetic_data',
      _generatedAt: Date.now()
    };
  }

  private calculateUtilityScore(original: any, anonymized: any): number {
    // Calculate data utility after anonymization (0-100)
    return Math.random() * 30 + 70; // Mock score 70-100
  }

  private calculatePrivacyRisk(anonymized: any, technique: string): number {
    // Calculate privacy risk score (0-100)
    const baseRisk = {
      'k_anonymity': 20,
      'l_diversity': 15,
      'differential_privacy': 5,
      'synthetic_data': 10
    };
    return baseRisk[technique] || 30;
  }

  // Compliance logging
  private async logComplianceAction(
    action: string,
    walletAddress?: string,
    details: Record<string, any> = {}
  ): Promise<void> {
    const logEntry: ComplianceAuditLog = {
      id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(),
      timestamp: Date.now(),
      action,
      walletAddress,
      operator: 'system',
      details,
      compliance: true,
      riskLevel: 'low'
    };

    this.auditLogs.push(logEntry);
    
    // Keep only recent logs (last 1000)
    if (this.auditLogs.length > 1000) {
      this.auditLogs = this.auditLogs.slice(-1000);
    }
  }

  // Initialize default processing purposes
  private initializeProcessingPurposes(): void {
    const purposes: DataProcessingPurpose[] = [
      {
        id: 'service_provision',
        name: 'Service Provision',
        description: 'Providing core gaming and social features',
        legalBasis: 'contract',
        dataTypes: ['profile', 'game_data', 'preferences'],
        retentionPeriod: 365,
        isOptional: false,
        thirdParties: []
      },
      {
        id: 'analytics',
        name: 'Analytics and Improvement',
        description: 'Analyzing usage patterns to improve services',
        legalBasis: 'consent',
        dataTypes: ['usage_data', 'performance_metrics'],
        retentionPeriod: 180,
        isOptional: true,
        thirdParties: ['analytics_provider']
      },
      {
        id: 'security',
        name: 'Security and Fraud Prevention',
        description: 'Detecting and preventing fraudulent activities',
        legalBasis: 'legitimate_interests',
        dataTypes: ['ip_address', 'device_info', 'behavioral_data'],
        retentionPeriod: 730,
        isOptional: false,
        thirdParties: ['security_provider']
      }
    ];

    purposes.forEach(purpose => this.processingPurposes.set(purpose.id, purpose));
    console.log(`📋 Processing purposes initialized: ${purposes.length} purposes`);
  }

  // Background compliance monitoring
  private startComplianceMonitoring(): void {
    // Daily compliance checks
    setInterval(() => {
      this.performComplianceChecks();
    }, 24 * 60 * 60 * 1000);

    // Data retention cleanup
    setInterval(() => {
      this.performDataRetentionCleanup();
    }, 60 * 60 * 1000); // Hourly
  }

  private performComplianceChecks(): void {
    console.log('🔍 Performing daily compliance checks...');
    
    // Check for overdue data subject requests
    const overdueRequests = Array.from(this.dataSubjectRequests.values())
      .filter(request => 
        request.status === 'processing' && 
        Date.now() - request.submittedAt > (this.GDPR_RESPONSE_DEADLINE * 24 * 60 * 60 * 1000)
      );
    
    if (overdueRequests.length > 0) {
      console.warn(`⚠️ ${overdueRequests.length} overdue data subject requests`);
    }
    
    // Check data retention compliance
    this.checkDataRetentionCompliance();
  }

  private performDataRetentionCleanup(): void {
    const now = Date.now();
    let deletedCount = 0;
    
    for (const [walletAddress, records] of this.dataRecords.entries()) {
      const validRecords = records.filter(record => {
        if (record.expiresAt && record.expiresAt <= now) {
          deletedCount++;
          return false;
        }
        return true;
      });
      
      if (validRecords.length !== records.length) {
        this.dataRecords.set(walletAddress, validRecords);
      }
    }
    
    if (deletedCount > 0) {
      console.log(`🧹 Data retention cleanup: ${deletedCount} expired records deleted`);
    }
  }

  private checkDataRetentionCompliance(): void {
    // Check if data is being retained longer than permitted
    const now = Date.now();
    let nonCompliantCount = 0;
    
    for (const records of this.dataRecords.values()) {
      for (const record of records) {
        if (record.expiresAt && record.expiresAt <= now) {
          nonCompliantCount++;
        }
      }
    }
    
    if (nonCompliantCount > 0) {
      console.warn(`⚠️ ${nonCompliantCount} records exceed retention period`);
    }
  }

  // Placeholder methods for privacy setting applications
  private async removeFromLeaderboards(walletAddress: string): Promise<void> {
    console.log(`📊 Removing ${walletAddress.substring(0, 8)}... from leaderboards`);
  }

  private async excludeFromAnalytics(walletAddress: string): Promise<void> {
    console.log(`📈 Excluding ${walletAddress.substring(0, 8)}... from analytics`);
  }

  private async minimizeDataCollection(walletAddress: string): Promise<void> {
    console.log(`📉 Minimizing data collection for ${walletAddress.substring(0, 8)}...`);
  }

  private async stopAnalyticsTracking(walletAddress: string): Promise<void> {
    console.log(`🛑 Stopping analytics tracking for ${walletAddress.substring(0, 8)}...`);
  }

  private async removeFromMarketing(walletAddress: string): Promise<void> {
    console.log(`📧 Removing ${walletAddress.substring(0, 8)}... from marketing`);
  }

  private async limitSocialFeatures(walletAddress: string): Promise<void> {
    console.log(`👥 Limiting social features for ${walletAddress.substring(0, 8)}...`);
  }

  private async processFullDataDeletion(walletAddress: string): Promise<void> {
    console.log(`🗑️ Processing full data deletion for ${walletAddress.substring(0, 8)}...`);
  }

  // Generate encryption key
  private generateEncryptionKey(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  // Public getters for compliance reporting
  getComplianceMetrics(): {
    totalConsents: number;
    activeRequests: number;
    completedRequests: number;
    dataBreaches: number;
    auditLogEntries: number;
  } {
    const totalConsents = Array.from(this.consents.values())
      .reduce((total, consents) => total + consents.length, 0);
    
    const requests = Array.from(this.dataSubjectRequests.values());
    const activeRequests = requests.filter(r => r.status === 'processing').length;
    const completedRequests = requests.filter(r => r.status === 'completed').length;
    
    return {
      totalConsents,
      activeRequests,
      completedRequests,
      dataBreaches: this.dataBreaches.size,
      auditLogEntries: this.auditLogs.length
    };
  }

  getUserPrivacySettings(walletAddress: string): PrivacySettings | null {
    return this.privacySettings.get(walletAddress) || null;
  }

  getUserConsents(walletAddress: string): PrivacyConsent[] {
    return this.consents.get(walletAddress) || [];
  }

  getDataSubjectRequest(requestId: string): DataSubjectRequest | null {
    return this.dataSubjectRequests.get(requestId) || null;
  }

  getAuditLogs(limit: number = 100): ComplianceAuditLog[] {
    return this.auditLogs.slice(-limit);
  }
}

export default PrivacyComplianceManager;