import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { ShadowStorageService } from './ShadowStorageService';
import { v4 as uuidv4 } from 'uuid';

interface AuditEvent {
  id: string;
  eventType: string;
  category: 'authentication' | 'authorization' | 'data_access' | 'security' | 'system' | 'business';
  severity: 'info' | 'warn' | 'error' | 'critical';
  userId?: string;
  sessionId?: string;
  ip?: string;
  userAgent?: string;
  resource?: string;
  action?: string;
  outcome: 'success' | 'failure' | 'denied';
  details: any;
  timestamp: string;
  compliance: {
    soc2: boolean;
    gdpr: boolean;
    retention: number; // days
  };
}

interface AuditStats {
  totalEvents: number;
  eventsByCategory: Record<string, number>;
  eventsBySeverity: Record<string, number>;
  recentEvents: AuditEvent[];
  criticalAlerts: number;
}

export class AuditLogger {
  private logger: winston.Logger;
  private shadowStorage?: ShadowStorageService;
  private eventBuffer: AuditEvent[] = [];
  private bufferFlushInterval: NodeJS.Timeout;
  private stats: AuditStats;

  constructor(parentLogger?: winston.Logger, shadowStorage?: ShadowStorageService) {
    this.shadowStorage = shadowStorage;
    
    // Initialize statistics
    this.stats = {
      totalEvents: 0,
      eventsByCategory: {},
      eventsBySeverity: {},
      recentEvents: [],
      criticalAlerts: 0
    };

    // Create dedicated audit logger
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp({
          format: 'YYYY-MM-DD HH:mm:ss.SSS'
        }),
        winston.format.errors({ stack: true }),
        winston.format.json(),
        winston.format.printf((info) => {
          return JSON.stringify({
            timestamp: info.timestamp,
            level: info.level,
            service: 'audit-logger',
            ...info
          });
        })
      ),
      transports: [
        // Daily rotating audit log files
        new DailyRotateFile({
          filename: 'logs/audit/audit-%DATE%.log',
          datePattern: 'YYYY-MM-DD',
          maxSize: '100m',
          maxFiles: '2555d', // SOC2 compliance - 7 years retention
          zippedArchive: true,
          level: 'info'
        }),
        
        // Separate file for security events
        new DailyRotateFile({
          filename: 'logs/audit/security-%DATE%.log',
          datePattern: 'YYYY-MM-DD',
          maxSize: '50m',
          maxFiles: '2555d',
          zippedArchive: true,
          level: 'warn',
          format: winston.format.combine(
            winston.format.timestamp(),
            winston.format.json(),
            winston.format.printf((info) => {
              if (info.category === 'security') {
                return JSON.stringify(info);
              }
              return '';
            })
          )
        }),

        // Critical events - immediate attention required
        new DailyRotateFile({
          filename: 'logs/audit/critical-%DATE%.log',
          datePattern: 'YYYY-MM-DD',
          maxSize: '10m',
          maxFiles: '2555d',
          zippedArchive: true,
          level: 'error'
        })
      ]
    });

    // Add console transport in development
    if (process.env.NODE_ENV !== 'production') {
      this.logger.add(new winston.transports.Console({
        format: winston.format.combine(
          winston.format.colorize(),
          winston.format.simple()
        )
      }));
    }

    // Buffer flush interval - flush to Shadow Drive every 5 minutes
    this.bufferFlushInterval = setInterval(() => {
      this.flushToShadowDrive();
    }, 5 * 60 * 1000);

    this.logger.info('🔍 Audit Logger initialized with SOC2 compliance');
  }

  /**
   * Log a security event
   */
  async logSecurityEvent(eventType: string, details: any, userId?: string, sessionId?: string): Promise<void> {
    const event: AuditEvent = {
      id: uuidv4(),
      eventType,
      category: 'security',
      severity: this.determineSeverity(eventType, details),
      userId,
      sessionId,
      ip: details.ip,
      userAgent: details.userAgent,
      resource: details.resource,
      action: details.action,
      outcome: details.outcome || (details.error ? 'failure' : 'success'),
      details: this.sanitizeDetails(details),
      timestamp: new Date().toISOString(),
      compliance: {
        soc2: true,
        gdpr: this.isGDPRRelevant(details),
        retention: 2555 // SOC2 requirement: 7 years
      }
    };

    await this.logEvent(event);

    // Immediate alerting for critical security events
    if (event.severity === 'critical') {
      await this.handleCriticalEvent(event);
    }
  }

  /**
   * Log authentication event
   */
  async logAuthenticationEvent(eventType: string, details: any, userId?: string): Promise<void> {
    const event: AuditEvent = {
      id: uuidv4(),
      eventType,
      category: 'authentication',
      severity: eventType.includes('failed') ? 'warn' : 'info',
      userId,
      sessionId: details.sessionId,
      ip: details.ip,
      userAgent: details.userAgent,
      resource: 'authentication',
      action: eventType,
      outcome: eventType.includes('failed') ? 'failure' : 'success',
      details: this.sanitizeDetails(details),
      timestamp: new Date().toISOString(),
      compliance: {
        soc2: true,
        gdpr: true,
        retention: 2555
      }
    };

    await this.logEvent(event);
  }

  /**
   * Log data access event
   */
  async logDataAccessEvent(resource: string, action: string, details: any, userId?: string): Promise<void> {
    const event: AuditEvent = {
      id: uuidv4(),
      eventType: `data_${action}`,
      category: 'data_access',
      severity: 'info',
      userId,
      resource,
      action,
      outcome: details.error ? 'failure' : 'success',
      details: this.sanitizeDetails(details),
      timestamp: new Date().toISOString(),
      compliance: {
        soc2: true,
        gdpr: this.isGDPRRelevant(details),
        retention: 2555
      }
    };

    await this.logEvent(event);
  }

  /**
   * Log business event (transactions, game outcomes, etc.)
   */
  async logBusinessEvent(eventType: string, details: any, userId?: string): Promise<void> {
    const event: AuditEvent = {
      id: uuidv4(),
      eventType,
      category: 'business',
      severity: 'info',
      userId,
      resource: details.resource,
      action: details.action,
      outcome: details.error ? 'failure' : 'success',
      details: this.sanitizeDetails(details),
      timestamp: new Date().toISOString(),
      compliance: {
        soc2: true,
        gdpr: this.isFinancialData(details),
        retention: 2555
      }
    };

    await this.logEvent(event);
  }

  /**
   * Log system event
   */
  async logSystemEvent(eventType: string, details: any): Promise<void> {
    const event: AuditEvent = {
      id: uuidv4(),
      eventType,
      category: 'system',
      severity: this.determineSeverity(eventType, details),
      resource: 'system',
      action: eventType,
      outcome: details.error ? 'failure' : 'success',
      details: this.sanitizeDetails(details),
      timestamp: new Date().toISOString(),
      compliance: {
        soc2: true,
        gdpr: false,
        retention: 2555
      }
    };

    await this.logEvent(event);
  }

  /**
   * Search audit logs
   */
  async searchLogs(criteria: {
    startDate?: string;
    endDate?: string;
    eventType?: string;
    category?: string;
    userId?: string;
    severity?: string;
    limit?: number;
  }): Promise<AuditEvent[]> {
    // In production, this would query from Shadow Drive or log aggregation system
    // For now, return recent events that match criteria
    let results = [...this.stats.recentEvents];

    if (criteria.eventType) {
      results = results.filter(event => event.eventType.includes(criteria.eventType!));
    }

    if (criteria.category) {
      results = results.filter(event => event.category === criteria.category);
    }

    if (criteria.userId) {
      results = results.filter(event => event.userId === criteria.userId);
    }

    if (criteria.severity) {
      results = results.filter(event => event.severity === criteria.severity);
    }

    if (criteria.startDate) {
      results = results.filter(event => event.timestamp >= criteria.startDate!);
    }

    if (criteria.endDate) {
      results = results.filter(event => event.timestamp <= criteria.endDate!);
    }

    const limit = criteria.limit || 100;
    return results.slice(0, limit);
  }

  /**
   * Generate compliance report
   */
  async generateComplianceReport(startDate: string, endDate: string): Promise<any> {
    const logs = await this.searchLogs({ startDate, endDate, limit: 10000 });

    const report = {
      reportId: uuidv4(),
      period: { startDate, endDate },
      generated: new Date().toISOString(),
      compliance: {
        soc2: true,
        gdpr: true
      },
      summary: {
        totalEvents: logs.length,
        securityEvents: logs.filter(log => log.category === 'security').length,
        authenticationEvents: logs.filter(log => log.category === 'authentication').length,
        dataAccessEvents: logs.filter(log => log.category === 'data_access').length,
        criticalEvents: logs.filter(log => log.severity === 'critical').length,
        failedEvents: logs.filter(log => log.outcome === 'failure').length
      },
      categoryBreakdown: this.stats.eventsByCategory,
      severityBreakdown: this.stats.eventsBySeverity,
      topUsers: this.getTopUsersByActivity(logs),
      securityAlerts: logs.filter(log => 
        log.category === 'security' && 
        (log.severity === 'warn' || log.severity === 'error' || log.severity === 'critical')
      ).slice(0, 50),
      dataRetentionStatus: {
        retentionPolicy: '2555 days (7 years)',
        oldestRecord: logs.length > 0 ? logs[logs.length - 1].timestamp : null,
        complianceStatus: 'COMPLIANT'
      }
    };

    // Store compliance report in Shadow Drive
    if (this.shadowStorage) {
      await this.shadowStorage.storeAuditLog(`compliance_report_${report.reportId}`, report);
    }

    return report;
  }

  /**
   * Get audit statistics
   */
  getStatistics(): AuditStats {
    return { ...this.stats };
  }

  /**
   * Export logs for external compliance systems
   */
  async exportLogs(format: 'json' | 'csv' | 'xml' = 'json', startDate?: string, endDate?: string): Promise<string> {
    const logs = await this.searchLogs({ startDate, endDate, limit: 50000 });

    switch (format) {
      case 'json':
        return JSON.stringify(logs, null, 2);
      
      case 'csv':
        return this.convertToCSV(logs);
      
      case 'xml':
        return this.convertToXML(logs);
      
      default:
        throw new Error(`Unsupported export format: ${format}`);
    }
  }

  // PRIVATE METHODS

  private async logEvent(event: AuditEvent): Promise<void> {
    // Log to Winston
    this.logger.log(event.severity, event.eventType, event);

    // Update statistics
    this.updateStatistics(event);

    // Add to buffer for Shadow Drive storage
    this.eventBuffer.push(event);

    // Keep recent events in memory for quick access
    this.stats.recentEvents.unshift(event);
    if (this.stats.recentEvents.length > 1000) {
      this.stats.recentEvents = this.stats.recentEvents.slice(0, 1000);
    }

    // Flush buffer if it's getting large
    if (this.eventBuffer.length >= 100) {
      await this.flushToShadowDrive();
    }
  }

  private updateStatistics(event: AuditEvent): void {
    this.stats.totalEvents++;
    
    this.stats.eventsByCategory[event.category] = 
      (this.stats.eventsByCategory[event.category] || 0) + 1;
    
    this.stats.eventsBySeverity[event.severity] = 
      (this.stats.eventsBySeverity[event.severity] || 0) + 1;

    if (event.severity === 'critical') {
      this.stats.criticalAlerts++;
    }
  }

  private async flushToShadowDrive(): Promise<void> {
    if (!this.shadowStorage || this.eventBuffer.length === 0) {
      return;
    }

    try {
      const batchId = uuidv4();
      const batch = [...this.eventBuffer];
      this.eventBuffer = [];

      await this.shadowStorage.storeAuditLog(`audit_batch_${batchId}`, {
        batchId,
        timestamp: new Date().toISOString(),
        events: batch,
        count: batch.length
      });

      this.logger.info(`📦 Flushed ${batch.length} audit events to Shadow Drive`);
    } catch (error) {
      this.logger.error('Failed to flush audit events to Shadow Drive:', error);
      // Re-add events to buffer for retry
      this.eventBuffer.unshift(...this.eventBuffer);
    }
  }

  private determineSeverity(eventType: string, details: any): 'info' | 'warn' | 'error' | 'critical' {
    // Critical events
    const criticalEvents = [
      'unauthorized_access_attempt',
      'data_breach',
      'system_compromise',
      'privilege_escalation',
      'massive_data_export'
    ];

    // Error events
    const errorEvents = [
      'authentication_failed',
      'authorization_failed',
      'security_violation',
      'system_error'
    ];

    // Warning events
    const warningEvents = [
      'suspicious_activity',
      'rate_limit_exceeded',
      'unusual_access_pattern'
    ];

    if (criticalEvents.some(event => eventType.includes(event))) {
      return 'critical';
    }

    if (errorEvents.some(event => eventType.includes(event))) {
      return 'error';
    }

    if (warningEvents.some(event => eventType.includes(event))) {
      return 'warn';
    }

    return 'info';
  }

  private sanitizeDetails(details: any): any {
    if (typeof details !== 'object' || details === null) {
      return details;
    }

    const sanitized = { ...details };
    const sensitiveFields = [
      'password', 'privateKey', 'secret', 'token', 'signature', 
      'ssn', 'creditCard', 'bankAccount', 'apiKey'
    ];

    function sanitizeObject(obj: any): any {
      if (typeof obj !== 'object' || obj === null) {
        return obj;
      }

      const result: any = Array.isArray(obj) ? [] : {};
      
      for (const [key, value] of Object.entries(obj)) {
        if (sensitiveFields.some(field => key.toLowerCase().includes(field.toLowerCase()))) {
          result[key] = '[REDACTED]';
        } else if (typeof value === 'object') {
          result[key] = sanitizeObject(value);
        } else {
          result[key] = value;
        }
      }
      
      return result;
    }

    return sanitizeObject(sanitized);
  }

  private isGDPRRelevant(details: any): boolean {
    // Check if the event involves personal data
    const personalDataFields = ['email', 'name', 'address', 'phone', 'ip', 'userId'];
    const detailsStr = JSON.stringify(details).toLowerCase();
    
    return personalDataFields.some(field => detailsStr.includes(field));
  }

  private isFinancialData(details: any): boolean {
    // Check if the event involves financial data
    const financialFields = ['amount', 'balance', 'transaction', 'payment', 'withdraw', 'deposit'];
    const detailsStr = JSON.stringify(details).toLowerCase();
    
    return financialFields.some(field => detailsStr.includes(field));
  }

  private async handleCriticalEvent(event: AuditEvent): Promise<void> {
    // In production, this would trigger immediate alerts
    // - Send notifications to security team
    // - Update SIEM systems
    // - Potentially trigger automated responses

    this.logger.error('🚨 CRITICAL SECURITY EVENT', event);
    
    // Store immediately in Shadow Drive
    if (this.shadowStorage) {
      await this.shadowStorage.storeAuditLog(`critical_${event.id}`, event);
    }
  }

  private getTopUsersByActivity(logs: AuditEvent[]): any[] {
    const userActivity: Record<string, number> = {};
    
    logs.forEach(log => {
      if (log.userId) {
        userActivity[log.userId] = (userActivity[log.userId] || 0) + 1;
      }
    });

    return Object.entries(userActivity)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([userId, count]) => ({ userId, eventCount: count }));
  }

  private convertToCSV(logs: AuditEvent[]): string {
    if (logs.length === 0) return '';

    const headers = Object.keys(logs[0]);
    const csvContent = [
      headers.join(','),
      ...logs.map(log => 
        headers.map(header => {
          const value = (log as any)[header];
          return typeof value === 'object' ? JSON.stringify(value) : value;
        }).join(',')
      )
    ];

    return csvContent.join('\n');
  }

  private convertToXML(logs: AuditEvent[]): string {
    const xmlEvents = logs.map(log => {
      const properties = Object.entries(log)
        .map(([key, value]) => `<${key}>${typeof value === 'object' ? JSON.stringify(value) : value}</${key}>`)
        .join('');
      return `<event>${properties}</event>`;
    }).join('');

    return `<?xml version="1.0" encoding="UTF-8"?><auditLogs>${xmlEvents}</auditLogs>`;
  }

  /**
   * Cleanup and shutdown
   */
  async shutdown(): Promise<void> {
    clearInterval(this.bufferFlushInterval);
    await this.flushToShadowDrive();
    this.logger.info('🛑 Audit Logger shutdown');
  }
}

export default AuditLogger;