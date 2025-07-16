import { useState, useEffect, useCallback, useRef } from 'react';
import { useSecureWallet } from '../contexts/SecureWalletProvider';
import SecurityMiddleware from '../services/security/SecurityMiddleware';
import SOC2ComplianceManager from '../services/security/SOC2ComplianceManager';
import { SECURITY_CONFIG } from '../services/security/SecurityConfig';

export interface SecurityAlert {
  id: string;
  type: 'info' | 'warning' | 'error' | 'critical';
  title: string;
  message: string;
  timestamp: Date;
  dismissed: boolean;
  actions?: {
    label: string;
    action: () => void;
  }[];
}

export interface SecurityMetrics {
  riskScore: number;
  securityLevel: string;
  threats: number;
  blocked: number;
  compliance: number;
  uptime: number;
}

export interface SecurityStatus {
  isSecure: boolean;
  level: 'none' | 'basic' | 'enhanced' | 'maximum';
  riskScore: number;
  threats: SecurityAlert[];
  lastCheck: Date;
  monitoring: boolean;
}

// Main security hook
export const useSecurity = () => {
  const { authenticated, securityLevel, riskScore, fraudAlerts } = useSecureWallet();
  const [securityMiddleware] = useState(() => SecurityMiddleware.getInstance());
  const [complianceManager] = useState(() => SOC2ComplianceManager.getInstance());
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [metrics, setMetrics] = useState<SecurityMetrics>({
    riskScore: 0,
    securityLevel: 'none',
    threats: 0,
    blocked: 0,
    compliance: 0,
    uptime: 0
  });
  const [status, setStatus] = useState<SecurityStatus>({
    isSecure: false,
    level: 'none',
    riskScore: 0,
    threats: [],
    lastCheck: new Date(),
    monitoring: false
  });

  // Security monitoring
  useEffect(() => {
    if (authenticated) {
      const interval = setInterval(async () => {
        await updateSecurityStatus();
      }, 30000); // Check every 30 seconds

      return () => clearInterval(interval);
    }
  }, [authenticated]);

  // Update security status
  const updateSecurityStatus = useCallback(async () => {
    try {
      const complianceMetrics = await complianceManager.getComplianceMetrics();
      
      setMetrics({
        riskScore: riskScore,
        securityLevel: securityLevel,
        threats: complianceMetrics.criticalEvents + complianceMetrics.highSeverityEvents,
        blocked: complianceMetrics.blockedAttempts,
        compliance: complianceMetrics.complianceScore,
        uptime: 99.9 // Mock uptime
      });

      setStatus({
        isSecure: riskScore < SECURITY_CONFIG.RISK_THRESHOLD,
        level: securityLevel as any,
        riskScore: riskScore,
        threats: alerts.filter(a => !a.dismissed),
        lastCheck: new Date(),
        monitoring: true
      });

      // Generate alerts based on current state
      await generateSecurityAlerts();

    } catch (error) {
      console.error('Failed to update security status:', error);
    }
  }, [riskScore, securityLevel, alerts, complianceManager]);

  // Generate security alerts
  const generateSecurityAlerts = useCallback(async () => {
    const newAlerts: SecurityAlert[] = [];

    // High risk score alert
    if (riskScore > SECURITY_CONFIG.HIGH_RISK_THRESHOLD) {
      newAlerts.push({
        id: `alert-risk-${Date.now()}`,
        type: 'warning',
        title: 'High Risk Score Detected',
        message: `Current risk score: ${riskScore}. Consider reviewing recent activity.`,
        timestamp: new Date(),
        dismissed: false,
        actions: [
          {
            label: 'Review Activity',
            action: () => console.log('Reviewing activity...')
          }
        ]
      });
    }

    // Fraud alerts
    if (fraudAlerts && fraudAlerts.length > 0) {
      newAlerts.push({
        id: `alert-fraud-${Date.now()}`,
        type: 'error',
        title: 'Security Concerns Detected',
        message: `${fraudAlerts.length} security concern(s) detected in your account.`,
        timestamp: new Date(),
        dismissed: false,
        actions: [
          {
            label: 'View Details',
            action: () => console.log('Viewing fraud details...')
          }
        ]
      });
    }

    // Add new alerts to state
    setAlerts(prev => [...prev, ...newAlerts]);
  }, [riskScore, fraudAlerts]);

  // Dismiss alert
  const dismissAlert = useCallback((alertId: string) => {
    setAlerts(prev => prev.map(alert => 
      alert.id === alertId ? { ...alert, dismissed: true } : alert
    ));
  }, []);

  // Clear all alerts
  const clearAlerts = useCallback(() => {
    setAlerts([]);
  }, []);

  // Check if action is allowed
  const checkPermission = useCallback(async (action: string, resource: string = 'general'): Promise<boolean> => {
    if (!authenticated) return false;

    try {
      // Use compliance manager for access control
      const hasAccess = await complianceManager.validateAccess('user', resource, action);
      return hasAccess;
    } catch (error) {
      console.error('Permission check failed:', error);
      return false;
    }
  }, [authenticated, complianceManager]);

  // Log security event
  const logSecurityEvent = useCallback(async (eventType: string, details: any) => {
    try {
      await complianceManager.logSecurityEvent({
        eventType: eventType as any,
        severity: 'low',
        sessionId: 'current',
        ipAddress: '127.0.0.1',
        userAgent: navigator.userAgent,
        resource: 'application',
        action: 'log_event',
        outcome: 'success',
        riskScore: 0,
        details,
        deviceFingerprint: 'mock_fingerprint'
      });
    } catch (error) {
      console.error('Failed to log security event:', error);
    }
  }, [complianceManager]);

  // Validate transaction security
  const validateTransaction = useCallback(async (transaction: any): Promise<boolean> => {
    try {
      const context = {
        userId: 'user',
        sessionId: 'session',
        ipAddress: '127.0.0.1',
        userAgent: navigator.userAgent,
        timestamp: new Date(),
        resource: 'transaction',
        action: 'validate',
        deviceFingerprint: 'mock',
        requestHeaders: {},
        riskFactors: []
      };

      const result = await securityMiddleware.validateTransaction(context, {
        amount: transaction.amount,
        currency: transaction.currency || 'SOL',
        type: transaction.type || 'transfer'
      });

      return result.allowed;
    } catch (error) {
      console.error('Transaction validation failed:', error);
      return false;
    }
  }, [securityMiddleware]);

  return {
    // Status
    isSecure: status.isSecure,
    securityLevel: status.level,
    riskScore: metrics.riskScore,
    monitoring: status.monitoring,
    
    // Alerts
    alerts: alerts.filter(a => !a.dismissed),
    allAlerts: alerts,
    dismissAlert,
    clearAlerts,
    
    // Metrics
    metrics,
    status,
    
    // Actions
    checkPermission,
    logSecurityEvent,
    validateTransaction,
    updateSecurityStatus,
    
    // Utilities
    isHighRisk: riskScore > SECURITY_CONFIG.HIGH_RISK_THRESHOLD,
    isCriticalRisk: riskScore > SECURITY_CONFIG.CRITICAL_RISK_THRESHOLD,
    hasActiveThreats: alerts.some(a => !a.dismissed && (a.type === 'error' || a.type === 'critical')),
    securityScore: Math.max(0, 100 - riskScore)
  };
};

// Compliance monitoring hook
export const useCompliance = () => {
  const [complianceManager] = useState(() => SOC2ComplianceManager.getInstance());
  const [metrics, setMetrics] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // Load compliance metrics
  const loadMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const data = await complianceManager.getComplianceMetrics();
      setMetrics(data);
    } catch (error) {
      console.error('Failed to load compliance metrics:', error);
    } finally {
      setLoading(false);
    }
  }, [complianceManager]);

  // Check compliance status
  const checkCompliance = useCallback(async (controlId: string): Promise<boolean> => {
    try {
      const metrics = await complianceManager.getComplianceMetrics();
      return metrics.passedControls.includes(controlId);
    } catch (error) {
      console.error('Failed to check compliance:', error);
      return false;
    }
  }, [complianceManager]);

  // Process personal data
  const processPersonalData = useCallback(async (dataType: string, purpose: string): Promise<boolean> => {
    try {
      return await complianceManager.processPersonalData('user', dataType, purpose);
    } catch (error) {
      console.error('Failed to process personal data:', error);
      return false;
    }
  }, [complianceManager]);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  return {
    metrics,
    loading,
    loadMetrics,
    checkCompliance,
    processPersonalData,
    isCompliant: metrics ? metrics.complianceScore > 80 : false,
    auditReady: metrics ? metrics.auditReadiness : false
  };
};

// Real-time security monitoring hook
export const useSecurityMonitoring = () => {
  const [events, setEvents] = useState<any[]>([]);
  const [monitoring, setMonitoring] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  // Start monitoring
  const startMonitoring = useCallback(() => {
    if (monitoring) return;

    // In a real implementation, this would connect to a WebSocket
    // For now, we'll simulate with intervals
    const interval = setInterval(() => {
      const mockEvent = {
        id: `event-${Date.now()}`,
        type: 'access',
        severity: 'low',
        timestamp: new Date(),
        details: { action: 'page_view', resource: 'application' }
      };
      
      setEvents(prev => [...prev.slice(-99), mockEvent]); // Keep last 100 events
    }, 10000); // Every 10 seconds

    setMonitoring(true);
    
    return () => {
      clearInterval(interval);
      setMonitoring(false);
    };
  }, [monitoring]);

  // Stop monitoring
  const stopMonitoring = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setMonitoring(false);
  }, []);

  // Clear events
  const clearEvents = useCallback(() => {
    setEvents([]);
  }, []);

  useEffect(() => {
    return () => {
      stopMonitoring();
    };
  }, [stopMonitoring]);

  return {
    events,
    monitoring,
    startMonitoring,
    stopMonitoring,
    clearEvents,
    eventCount: events.length,
    criticalEvents: events.filter(e => e.severity === 'critical').length,
    recentEvents: events.slice(-10) // Last 10 events
  };
};

export default useSecurity;