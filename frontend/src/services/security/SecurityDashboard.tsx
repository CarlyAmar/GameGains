import React, { useState, useEffect, useCallback } from 'react';
import {
  Shield, AlertTriangle, CheckCircle, Eye, Lock, Users,
  Activity, BarChart3, TrendingUp, TrendingDown, Clock,
  FileText, Database, Key, Globe, Zap, RefreshCw, Download,
  Settings, Bell, Search, Filter, Calendar, ExternalLink,
  AlertCircle, Info, Cpu, HardDrive, Network, Server
} from 'lucide-react';
import { useSecureWallet } from '../../contexts/SecureWalletProvider';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import Modal from '../../components/ui/Modal';
import SOC2ComplianceManager, { ComplianceMetrics, SecurityEvent } from './SOC2ComplianceManager';

interface SecurityAlert {
  id: string;
  type: 'critical' | 'warning' | 'info';
  title: string;
  description: string;
  timestamp: Date;
  resolved: boolean;
  affectedSystems: string[];
  recommendedActions: string[];
}

interface SystemHealth {
  cpu: number;
  memory: number;
  disk: number;
  network: number;
  uptime: number;
  responseTime: number;
  errorRate: number;
  throughput: number;
}

interface ComplianceControl {
  id: string;
  name: string;
  category: 'access' | 'audit' | 'encryption' | 'monitoring' | 'incident';
  status: 'compliant' | 'non-compliant' | 'partially-compliant';
  lastAssessed: Date;
  evidence: string[];
  issues: string[];
  remediation: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
}

const SecurityDashboard: React.FC = () => {
  const { connected: isConnected, authenticated, securityLevel } = useSecureWallet();
  const [complianceManager] = useState(() => SOC2ComplianceManager.getInstance());
  
  const [complianceMetrics, setComplianceMetrics] = useState<ComplianceMetrics | null>(null);
  const [securityAlerts, setSecurityAlerts] = useState<SecurityAlert[]>([]);
  const [systemHealth, setSystemHealth] = useState<SystemHealth | null>(null);
  const [complianceControls, setComplianceControls] = useState<ComplianceControl[]>([]);
  const [recentEvents, setRecentEvents] = useState<SecurityEvent[]>([]);
  
  const [activeTab, setActiveTab] = useState<'overview' | 'compliance' | 'alerts' | 'audit' | 'controls'>('overview');
  const [showEventModal, setShowEventModal] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (authenticated && securityLevel === 'high') {
      loadDashboardData();
      const interval = setInterval(loadDashboardData, 30000); // Refresh every 30 seconds
      return () => clearInterval(interval);
    }
  }, [authenticated, securityLevel]);

  const loadDashboardData = useCallback(async () => {
    try {
      setRefreshing(true);
      
      // Load compliance metrics
      const metrics = await complianceManager.getComplianceMetrics();
      setComplianceMetrics(metrics);
      
      // Generate mock data for demonstration
      setSecurityAlerts([
        {
          id: 'alert-1',
          type: 'warning',
          title: 'High Risk Login Attempts',
          description: 'Multiple failed login attempts detected from suspicious IP addresses',
          timestamp: new Date(Date.now() - 1000 * 60 * 15),
          resolved: false,
          affectedSystems: ['authentication', 'user-management'],
          recommendedActions: ['Review IP whitelist', 'Enable additional MFA', 'Monitor user activity']
        },
        {
          id: 'alert-2',
          type: 'info',
          title: 'Compliance Audit Scheduled',
          description: 'Annual SOC2 Type II audit scheduled for next month',
          timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2),
          resolved: false,
          affectedSystems: ['all'],
          recommendedActions: ['Prepare audit documentation', 'Review control effectiveness', 'Update policies']
        },
        {
          id: 'alert-3',
          type: 'critical',
          title: 'Data Retention Policy Violation',
          description: 'Some data records exceed maximum retention period',
          timestamp: new Date(Date.now() - 1000 * 60 * 60 * 6),
          resolved: true,
          affectedSystems: ['data-management'],
          recommendedActions: ['Enforce data retention policies', 'Clean up expired data']
        }
      ]);

      setSystemHealth({
        cpu: 68,
        memory: 72,
        disk: 45,
        network: 89,
        uptime: 99.97,
        responseTime: 142,
        errorRate: 0.02,
        throughput: 1247
      });

      setComplianceControls([
        {
          id: 'cc-001',
          name: 'Access Control Management',
          category: 'access',
          status: 'compliant',
          lastAssessed: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7),
          evidence: ['RBAC implementation', 'MFA enforcement', 'Session management'],
          issues: [],
          remediation: 'No action required',
          priority: 'low'
        },
        {
          id: 'cc-002',
          name: 'Audit Trail Completeness',
          category: 'audit',
          status: 'compliant',
          lastAssessed: new Date(Date.now() - 1000 * 60 * 60 * 24 * 3),
          evidence: ['Comprehensive logging', 'Tamper-proof storage', 'Real-time monitoring'],
          issues: [],
          remediation: 'No action required',
          priority: 'low'
        },
        {
          id: 'cc-003',
          name: 'Data Encryption Standards',
          category: 'encryption',
          status: 'partially-compliant',
          lastAssessed: new Date(Date.now() - 1000 * 60 * 60 * 24 * 1),
          evidence: ['AES-256 encryption', 'TLS 1.3', 'Key management'],
          issues: ['Some legacy data not encrypted', 'Key rotation schedule needs update'],
          remediation: 'Upgrade legacy encryption and implement automated key rotation',
          priority: 'medium'
        },
        {
          id: 'cc-004',
          name: 'Incident Response Procedures',
          category: 'incident',
          status: 'compliant',
          lastAssessed: new Date(Date.now() - 1000 * 60 * 60 * 24 * 14),
          evidence: ['Response playbooks', 'Staff training', 'Communication procedures'],
          issues: [],
          remediation: 'No action required',
          priority: 'low'
        },
        {
          id: 'cc-005',
          name: 'Continuous Monitoring',
          category: 'monitoring',
          status: 'non-compliant',
          lastAssessed: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2),
          evidence: ['SIEM implementation', 'Alert management'],
          issues: ['Monitoring coverage gaps', 'Alert fatigue issues', 'Response time SLA breaches'],
          remediation: 'Implement comprehensive monitoring coverage and tune alert thresholds',
          priority: 'high'
        }
      ]);

    } catch (error) {
      console.error('Failed to load dashboard data:', error);
    } finally {
      setRefreshing(false);
    }
  }, [complianceManager]);

  const handleEventClick = (event: SecurityEvent) => {
    setSelectedEvent(event);
    setShowEventModal(true);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'compliant': return 'text-green-400';
      case 'non-compliant': return 'text-red-400';
      case 'partially-compliant': return 'text-yellow-400';
      default: return 'text-gray-400';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'compliant': return <CheckCircle className="w-5 h-5 text-green-400" />;
      case 'non-compliant': return <AlertTriangle className="w-5 h-5 text-red-400" />;
      case 'partially-compliant': return <AlertCircle className="w-5 h-5 text-yellow-400" />;
      default: return <Info className="w-5 h-5 text-gray-400" />;
    }
  };

  const getAlertIcon = (type: string) => {
    switch (type) {
      case 'critical': return <AlertTriangle className="w-5 h-5 text-red-400" />;
      case 'warning': return <AlertCircle className="w-5 h-5 text-yellow-400" />;
      case 'info': return <Info className="w-5 h-5 text-yellow-400" />;
      default: return <Bell className="w-5 h-5 text-gray-400" />;
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'critical': return 'bg-red-500';
      case 'high': return 'bg-orange-500';
      case 'medium': return 'bg-yellow-500';
      case 'low': return 'bg-green-500';
      default: return 'bg-gray-500';
    }
  };

  if (!authenticated || securityLevel !== 'high') {
    return (
      <div className="min-h-screen bg-[#0C0C0C] text-white flex items-center justify-center">
        <Card variant="elevated" padding="large" className="text-center">
          <Shield className="w-16 h-16 text-gray-600 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-400 mb-2">Access Restricted</h2>
          <p className="text-gray-500">High-level security clearance required to access this dashboard.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0C0C0C] text-white p-6">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-4xl font-bold text-[#FFD300] mb-2">Security Dashboard</h1>
            <p className="text-gray-400">SOC2 Compliance & Security Monitoring</p>
          </div>
          <div className="flex items-center space-x-4">
            <Button
              variant="secondary"
              onClick={loadDashboardData}
              disabled={refreshing}
              icon={<RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              icon={<Download className="w-4 h-4" />}
            >
              Export Report
            </Button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center space-x-6 border-b border-gray-700">
          {[
            { key: 'overview', label: 'Overview', icon: <BarChart3 className="w-4 h-4" /> },
            { key: 'compliance', label: 'Compliance', icon: <Shield className="w-4 h-4" /> },
            { key: 'alerts', label: 'Alerts', icon: <Bell className="w-4 h-4" /> },
            { key: 'audit', label: 'Audit Log', icon: <FileText className="w-4 h-4" /> },
            { key: 'controls', label: 'Controls', icon: <Settings className="w-4 h-4" /> }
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

      {/* Overview Tab */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Key Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <Card variant="elevated" padding="large">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-400">Compliance Score</p>
                  <p className="text-3xl font-bold text-[#FFD300]">
                    {complianceMetrics?.complianceScore.toFixed(0) || 0}%
                  </p>
                </div>
                <Shield className="w-12 h-12 text-[#FFD300]" />
              </div>
            </Card>

            <Card variant="elevated" padding="large">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-400">Security Events</p>
                  <p className="text-3xl font-bold text-white">
                    {complianceMetrics?.totalEvents || 0}
                  </p>
                  <p className="text-xs text-gray-500">Last 24h</p>
                </div>
                <Activity className="w-12 h-12 text-white" />
              </div>
            </Card>

            <Card variant="elevated" padding="large">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-400">Critical Alerts</p>
                  <p className="text-3xl font-bold text-red-400">
                    {complianceMetrics?.criticalEvents || 0}
                  </p>
                  <p className="text-xs text-gray-500">Requires action</p>
                </div>
                <AlertTriangle className="w-12 h-12 text-red-400" />
              </div>
            </Card>

            <Card variant="elevated" padding="large">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-400">System Uptime</p>
                  <p className="text-3xl font-bold text-green-400">
                    {systemHealth?.uptime.toFixed(2) || 0}%
                  </p>
                  <p className="text-xs text-gray-500">Last 30 days</p>
                </div>
                <Server className="w-12 h-12 text-green-400" />
              </div>
            </Card>
          </div>

          {/* System Health */}
          <Card variant="elevated" padding="large">
            <h3 className="text-xl font-bold text-white mb-6">System Health</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              <div className="text-center">
                <Cpu className="w-8 h-8 text-yellow-400 mx-auto mb-2" />
                <p className="text-sm text-gray-400">CPU Usage</p>
                <p className="text-2xl font-bold text-white">{systemHealth?.cpu || 0}%</p>
                <div className="w-full bg-gray-700 rounded-full h-2 mt-2">
                  <div 
                    className="bg-yellow-400 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${systemHealth?.cpu || 0}%` }}
                  />
                </div>
              </div>
              
              <div className="text-center">
                <HardDrive className="w-8 h-8 text-green-400 mx-auto mb-2" />
                <p className="text-sm text-gray-400">Memory</p>
                <p className="text-2xl font-bold text-white">{systemHealth?.memory || 0}%</p>
                <div className="w-full bg-gray-700 rounded-full h-2 mt-2">
                  <div 
                    className="bg-green-400 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${systemHealth?.memory || 0}%` }}
                  />
                </div>
              </div>
              
              <div className="text-center">
                <Database className="w-8 h-8 text-yellow-400 mx-auto mb-2" />
                <p className="text-sm text-gray-400">Disk Usage</p>
                <p className="text-2xl font-bold text-white">{systemHealth?.disk || 0}%</p>
                <div className="w-full bg-gray-700 rounded-full h-2 mt-2">
                  <div 
                    className="bg-yellow-400 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${systemHealth?.disk || 0}%` }}
                  />
                </div>
              </div>
              
              <div className="text-center">
                <Network className="w-8 h-8 text-purple-400 mx-auto mb-2" />
                <p className="text-sm text-gray-400">Network</p>
                <p className="text-2xl font-bold text-white">{systemHealth?.network || 0}%</p>
                <div className="w-full bg-gray-700 rounded-full h-2 mt-2">
                  <div 
                    className="bg-purple-400 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${systemHealth?.network || 0}%` }}
                  />
                </div>
              </div>
            </div>
          </Card>

          {/* Recent Alerts */}
          <Card variant="elevated" padding="large">
            <h3 className="text-xl font-bold text-white mb-6">Recent Security Alerts</h3>
            <div className="space-y-4">
              {securityAlerts.slice(0, 5).map(alert => (
                <div key={alert.id} className="flex items-start space-x-4 p-4 bg-gray-800 rounded-lg">
                  {getAlertIcon(alert.type)}
                  <div className="flex-1">
                    <h4 className="font-semibold text-white">{alert.title}</h4>
                    <p className="text-sm text-gray-400 mt-1">{alert.description}</p>
                    <div className="flex items-center space-x-4 mt-2 text-xs text-gray-500">
                      <span>{alert.timestamp.toLocaleString()}</span>
                      <span>{alert.affectedSystems.join(', ')}</span>
                      {alert.resolved && <span className="text-green-400">Resolved</span>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Compliance Tab */}
      {activeTab === 'compliance' && (
        <div className="space-y-6">
          {/* Compliance Overview */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card variant="elevated" padding="large">
              <div className="text-center">
                <div className="text-4xl font-bold text-[#FFD300] mb-2">
                  {complianceMetrics?.complianceScore.toFixed(0) || 0}%
                </div>
                <p className="text-gray-400">Overall Compliance</p>
                <div className="w-full bg-gray-700 rounded-full h-3 mt-4">
                  <div 
                    className="bg-[#FFD300] h-3 rounded-full transition-all duration-300"
                    style={{ width: `${complianceMetrics?.complianceScore || 0}%` }}
                  />
                </div>
              </div>
            </Card>

            <Card variant="elevated" padding="large">
              <div className="text-center">
                <div className="text-4xl font-bold text-green-400 mb-2">
                  {complianceMetrics?.passedControls.length || 0}
                </div>
                <p className="text-gray-400">Controls Passed</p>
                <div className="text-sm text-gray-500 mt-2">
                  of {(complianceMetrics?.passedControls.length || 0) + (complianceMetrics?.failedControls.length || 0)} total
                </div>
              </div>
            </Card>

            <Card variant="elevated" padding="large">
              <div className="text-center">
                <div className="text-4xl font-bold text-red-400 mb-2">
                  {complianceMetrics?.failedControls.length || 0}
                </div>
                <p className="text-gray-400">Controls Failed</p>
                <div className="text-sm text-gray-500 mt-2">
                  Requires remediation
                </div>
              </div>
            </Card>
          </div>

          {/* Controls Status */}
          <Card variant="elevated" padding="large">
            <h3 className="text-xl font-bold text-white mb-6">Compliance Controls</h3>
            <div className="space-y-4">
              {complianceControls.map(control => (
                <div key={control.id} className="p-4 bg-gray-800 rounded-lg">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-3">
                      {getStatusIcon(control.status)}
                      <div>
                        <h4 className="font-semibold text-white">{control.name}</h4>
                        <p className="text-sm text-gray-400 capitalize">{control.category} control</p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${getPriorityColor(control.priority)} text-white`}>
                        {control.priority.toUpperCase()}
                      </span>
                      <span className={`text-sm font-semibold ${getStatusColor(control.status)}`}>
                        {control.status.replace('-', ' ').toUpperCase()}
                      </span>
                    </div>
                  </div>
                  
                  {control.issues.length > 0 && (
                    <div className="mb-3">
                      <p className="text-sm font-semibold text-red-400 mb-1">Issues:</p>
                      <ul className="text-sm text-gray-400 space-y-1">
                        {control.issues.map((issue, index) => (
                          <li key={index}>• {issue}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  
                  <div className="flex items-center justify-between text-sm text-gray-500">
                    <span>Last assessed: {control.lastAssessed.toLocaleDateString()}</span>
                    {control.status !== 'compliant' && (
                      <span className="text-yellow-400">Remediation: {control.remediation}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Alerts Tab */}
      {activeTab === 'alerts' && (
        <div className="space-y-6">
          <Card variant="elevated" padding="large">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold text-white">Security Alerts</h3>
              <div className="flex items-center space-x-4">
                <Input
                  placeholder="Search alerts..."
                  icon={<Search className="w-4 h-4" />}
                  className="max-w-xs"
                />
                <Button variant="secondary" icon={<Filter className="w-4 h-4" />}>
                  Filter
                </Button>
              </div>
            </div>
            
            <div className="space-y-4">
              {securityAlerts.map(alert => (
                <div key={alert.id} className="p-6 bg-gray-800 rounded-lg border border-gray-700">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-start space-x-4">
                      {getAlertIcon(alert.type)}
                      <div>
                        <h4 className="font-semibold text-white text-lg">{alert.title}</h4>
                        <p className="text-gray-400 mt-2">{alert.description}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                        alert.type === 'critical' ? 'bg-red-500' :
                        alert.type === 'warning' ? 'bg-yellow-500' : 'bg-white'
                      } text-white`}>
                        {alert.type.toUpperCase()}
                      </span>
                      {alert.resolved && (
                        <div className="text-green-400 text-sm mt-2">✓ Resolved</div>
                      )}
                    </div>
                  </div>
                  
                  <div className="mb-4">
                    <p className="text-sm font-semibold text-gray-300 mb-2">Affected Systems:</p>
                    <div className="flex flex-wrap gap-2">
                      {alert.affectedSystems.map(system => (
                        <span key={system} className="bg-gray-700 text-gray-300 px-2 py-1 rounded text-xs">
                          {system}
                        </span>
                      ))}
                    </div>
                  </div>
                  
                  <div className="mb-4">
                    <p className="text-sm font-semibold text-gray-300 mb-2">Recommended Actions:</p>
                    <ul className="text-sm text-gray-400 space-y-1">
                      {alert.recommendedActions.map((action, index) => (
                        <li key={index}>• {action}</li>
                      ))}
                    </ul>
                  </div>
                  
                  <div className="flex items-center justify-between text-sm text-gray-500">
                    <span>{alert.timestamp.toLocaleString()}</span>
                    <div className="space-x-2">
                      {!alert.resolved && (
                        <Button variant="primary" size="small">
                          Resolve
                        </Button>
                      )}
                      <Button variant="secondary" size="small">
                        View Details
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Audit Log Tab */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          <Card variant="elevated" padding="large">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold text-white">Audit Trail</h3>
              <div className="flex items-center space-x-4">
                <Input
                  placeholder="Search audit logs..."
                  icon={<Search className="w-4 h-4" />}
                  className="max-w-xs"
                />
                <Button variant="secondary" icon={<Calendar className="w-4 h-4" />}>
                  Date Range
                </Button>
                <Button variant="secondary" icon={<Download className="w-4 h-4" />}>
                  Export
                </Button>
              </div>
            </div>
            
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-700">
                    <th className="text-left py-3 px-2 text-gray-400">Timestamp</th>
                    <th className="text-left py-3 px-2 text-gray-400">Event Type</th>
                    <th className="text-left py-3 px-2 text-gray-400">User</th>
                    <th className="text-left py-3 px-2 text-gray-400">Action</th>
                    <th className="text-left py-3 px-2 text-gray-400">Resource</th>
                    <th className="text-left py-3 px-2 text-gray-400">Outcome</th>
                    <th className="text-left py-3 px-2 text-gray-400">Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Mock audit log entries */}
                  {[
                    {
                      timestamp: new Date(Date.now() - 1000 * 60 * 5),
                      eventType: 'authentication',
                      user: 'admin@example.com',
                      action: 'login',
                      resource: 'admin_panel',
                      outcome: 'success',
                      riskScore: 15
                    },
                    {
                      timestamp: new Date(Date.now() - 1000 * 60 * 15),
                      eventType: 'transaction',
                      user: 'user123',
                      action: 'withdraw',
                      resource: 'wallet',
                      outcome: 'success',
                      riskScore: 45
                    },
                    {
                      timestamp: new Date(Date.now() - 1000 * 60 * 30),
                      eventType: 'security_violation',
                      user: 'unknown',
                      action: 'brute_force',
                      resource: 'login',
                      outcome: 'blocked',
                      riskScore: 95
                    }
                  ].map((entry, index) => (
                    <tr key={index} className="border-b border-gray-800 hover:bg-gray-800 transition-colors">
                      <td className="py-3 px-2 text-gray-300">
                        {entry.timestamp.toLocaleString()}
                      </td>
                      <td className="py-3 px-2">
                        <span className="bg-gray-700 text-gray-300 px-2 py-1 rounded text-xs">
                          {entry.eventType}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-gray-300">{entry.user}</td>
                      <td className="py-3 px-2 text-gray-300">{entry.action}</td>
                      <td className="py-3 px-2 text-gray-300">{entry.resource}</td>
                      <td className="py-3 px-2">
                        <span className={`px-2 py-1 rounded text-xs font-bold ${
                          entry.outcome === 'success' ? 'bg-green-500' :
                          entry.outcome === 'blocked' ? 'bg-red-500' : 'bg-yellow-500'
                        } text-white`}>
                          {entry.outcome}
                        </span>
                      </td>
                      <td className="py-3 px-2">
                        <span className={`px-2 py-1 rounded text-xs font-bold ${
                          entry.riskScore >= 80 ? 'bg-red-500' :
                          entry.riskScore >= 50 ? 'bg-yellow-500' : 'bg-green-500'
                        } text-white`}>
                          {entry.riskScore}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Controls Tab */}
      {activeTab === 'controls' && (
        <div className="space-y-6">
          <Card variant="elevated" padding="large">
            <h3 className="text-xl font-bold text-white mb-6">Security Controls Management</h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {complianceControls.map(control => (
                <Card key={control.id} variant="secondary" padding="large" hover>
                  <div className="space-y-4">
                    <div className="flex items-start justify-between">
                      {getStatusIcon(control.status)}
                      <span className={`px-2 py-1 rounded text-xs font-bold ${getPriorityColor(control.priority)} text-white`}>
                        {control.priority.toUpperCase()}
                      </span>
                    </div>
                    
                    <div>
                      <h4 className="font-semibold text-white mb-2">{control.name}</h4>
                      <p className="text-sm text-gray-400 capitalize">{control.category} control</p>
                    </div>
                    
                    <div className={`text-sm font-semibold ${getStatusColor(control.status)}`}>
                      {control.status.replace('-', ' ').toUpperCase()}
                    </div>
                    
                    {control.evidence.length > 0 && (
                      <div>
                        <p className="text-sm font-semibold text-gray-300 mb-1">Evidence:</p>
                        <ul className="text-xs text-gray-400 space-y-1">
                          {control.evidence.slice(0, 2).map((evidence, index) => (
                            <li key={index}>• {evidence}</li>
                          ))}
                          {control.evidence.length > 2 && (
                            <li className="text-gray-500">+ {control.evidence.length - 2} more</li>
                          )}
                        </ul>
                      </div>
                    )}
                    
                    <div className="text-xs text-gray-500">
                      Last assessed: {control.lastAssessed.toLocaleDateString()}
                    </div>
                    
                    <Button variant="secondary" size="small" fullWidth>
                      View Details
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Event Details Modal */}
      <Modal
        isOpen={showEventModal}
        onClose={() => setShowEventModal(false)}
        title="Security Event Details"
        size="large"
      >
        {selectedEvent && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Event ID</label>
                <p className="text-white font-mono">{selectedEvent.id}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Timestamp</label>
                <p className="text-white">{selectedEvent.timestamp.toLocaleString()}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Event Type</label>
                <p className="text-white">{selectedEvent.eventType}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Severity</label>
                <span className={`px-2 py-1 rounded text-xs font-bold ${
                  selectedEvent.severity === 'critical' ? 'bg-red-500' :
                  selectedEvent.severity === 'high' ? 'bg-orange-500' :
                  selectedEvent.severity === 'medium' ? 'bg-yellow-500' : 'bg-green-500'
                } text-white`}>
                  {selectedEvent.severity.toUpperCase()}
                </span>
              </div>
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Details</label>
              <pre className="bg-gray-800 p-4 rounded text-sm text-gray-300 overflow-x-auto">
                {JSON.stringify(selectedEvent.details, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default SecurityDashboard;