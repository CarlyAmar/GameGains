import React, { useState, useEffect, useCallback } from 'react';
import { 
  Settings, User, Shield, Bell, Eye, EyeOff, Volume2, VolumeX,
  Monitor, Moon, Sun, Smartphone, Globe, Lock, Key, AlertTriangle,
  CheckCircle, X, Save, RotateCcw, Trash2, Download, Upload,
  Camera, Palette, Zap, Clock, DollarSign, Percent, Target,
  TrendingUp, BarChart3, Activity, Sliders, Info, HelpCircle
} from 'lucide-react';
import { useSecureWallet } from '../contexts/SecureWalletProvider';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import { ColorTokens, TypographyTokens, SpacingTokens } from '../styles/tokens';

interface UserSettings {
  // Profile Settings
  displayName: string;
  avatar: string;
  bio: string;
  isPublic: boolean;
  showStats: boolean;
  
  // Privacy & Security
  twoFactorEnabled: boolean;
  sessionTimeout: number; // minutes
  requireSignatureForBets: boolean;
  maxBetAmount: number;
  dailySpendLimit: number;
  privateMode: boolean;
  
  // Notifications
  emailNotifications: boolean;
  pushNotifications: boolean;
  betWinNotifications: boolean;
  betLossNotifications: boolean;
  streamerLiveNotifications: boolean;
  priceAlerts: boolean;
  weeklyReports: boolean;
  
  // Interface Preferences
  theme: 'dark' | 'light' | 'auto';
  language: string;
  currency: 'SOL' | 'USD' | 'USDC';
  soundEnabled: boolean;
  animationsEnabled: boolean;
  compactMode: boolean;
  
  // Gaming Preferences
  autoPlayEnabled: boolean;
  quickBetAmounts: number[];
  defaultGameType: string;
  riskLevel: 'conservative' | 'moderate' | 'aggressive';
  stopLossEnabled: boolean;
  stopLossAmount: number;
  takeProfitEnabled: boolean;
  takeProfitAmount: number;
  
  // Advanced Settings
  enableDevMode: boolean;
  debugLogging: boolean;
  betaFeatures: boolean;
  customRPC: string;
  slippageTolerance: number;
}

const SettingsPage: React.FC = () => {
  const { 
    connected: isConnected, 
    publicKey,
    authenticated,
    balance,
    signSecureMessage,
    securityLevel,
    riskScore,
    validateSecurity,
    reportSecurityEvent
  } = useSecureWallet();

  const [settings, setSettings] = useState<UserSettings>({
    // Profile Settings
    displayName: '',
    avatar: '🎮',
    bio: '',
    isPublic: true,
    showStats: true,
    
    // Privacy & Security
    twoFactorEnabled: false,
    sessionTimeout: 60,
    requireSignatureForBets: true,
    maxBetAmount: 1000,
    dailySpendLimit: 5000,
    privateMode: false,
    
    // Notifications
    emailNotifications: true,
    pushNotifications: true,
    betWinNotifications: true,
    betLossNotifications: false,
    streamerLiveNotifications: true,
    priceAlerts: true,
    weeklyReports: true,
    
    // Interface Preferences
    theme: 'dark',
    language: 'en',
    currency: 'SOL',
    soundEnabled: true,
    animationsEnabled: true,
    compactMode: false,
    
    // Gaming Preferences
    autoPlayEnabled: false,
    quickBetAmounts: [1, 5, 10, 25, 50],
    defaultGameType: 'crash',
    riskLevel: 'moderate',
    stopLossEnabled: false,
    stopLossAmount: 100,
    takeProfitEnabled: false,
    takeProfitAmount: 500,
    
    // Advanced Settings
    enableDevMode: false,
    debugLogging: false,
    betaFeatures: false,
    customRPC: '',
    slippageTolerance: 1.0
  });

  const [activeTab, setActiveTab] = useState<'profile' | 'security' | 'notifications' | 'interface' | 'gaming' | 'advanced'>('profile');
  const [hasChanges, setHasChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showConfirmReset, setShowConfirmReset] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [originalSettings, setOriginalSettings] = useState<UserSettings>(settings);

  // Load user settings on component mount
  useEffect(() => {
    if (isConnected && publicKey) {
      loadUserSettings();
    }
  }, [isConnected, publicKey]);

  const loadUserSettings = useCallback(async () => {
    try {
      // In production, this would load from backend/localStorage
      const savedSettings = localStorage.getItem(`settings_${publicKey?.toString()}`);
      if (savedSettings) {
        const parsed = JSON.parse(savedSettings);
        setSettings(parsed);
        setOriginalSettings(parsed);
      } else {
        // Set defaults based on wallet
        setSettings(prev => ({
          ...prev,
          displayName: `Player_${publicKey?.toString().slice(-6)}`
        }));
      }
    } catch (error) {
      console.error('Failed to load settings:', error);
    }
  }, [publicKey]);

  const updateSetting = useCallback((key: keyof UserSettings, value: any) => {
    setSettings(prev => {
      const newSettings = { ...prev, [key]: value };
      setHasChanges(JSON.stringify(newSettings) !== JSON.stringify(originalSettings));
      return newSettings;
    });
  }, [originalSettings]);

  const saveSettings = useCallback(async () => {
    if (!isConnected || !authenticated) {
      reportSecurityEvent('unauthorized_settings_change', 'high');
      return;
    }

    setIsSaving(true);
    try {
      // Validate security for sensitive changes
      const security = await validateSecurity();
      if (security.riskLevel === 'high') {
        throw new Error('Security validation failed');
      }

      // Sign settings change
      const settingsHash = JSON.stringify(settings);
      const message = `Update settings: ${settingsHash.slice(0, 100)}...`;
      await signSecureMessage(message);

      // Save to localStorage (in production, would save to backend)
      localStorage.setItem(`settings_${publicKey?.toString()}`, JSON.stringify(settings));
      
      setOriginalSettings(settings);
      setHasChanges(false);

      reportSecurityEvent('settings_updated', 'low', {
        changes: Object.keys(settings).filter(key => 
          settings[key as keyof UserSettings] !== originalSettings[key as keyof UserSettings]
        )
      });

      alert('Settings saved successfully!');

    } catch (error) {
      console.error('Failed to save settings:', error);
      reportSecurityEvent('settings_save_failed', 'medium', { error: error.message });
      alert('Failed to save settings. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }, [isConnected, authenticated, settings, originalSettings, publicKey, signSecureMessage, validateSecurity, reportSecurityEvent]);

  const resetSettings = useCallback(() => {
    setSettings(originalSettings);
    setHasChanges(false);
    setShowConfirmReset(false);
  }, [originalSettings]);

  const exportSettings = useCallback(() => {
    const dataStr = JSON.stringify(settings, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gamegains-settings-${publicKey?.toString().slice(-6)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setShowExportModal(false);
  }, [settings, publicKey]);

  const importSettings = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const imported = JSON.parse(e.target?.result as string);
        setSettings(imported);
        setHasChanges(true);
        alert('Settings imported successfully!');
      } catch (error) {
        alert('Invalid settings file format.');
      }
    };
    reader.readAsText(file);
  }, []);

  const tabs = [
    { key: 'profile', label: 'Profile', icon: User },
    { key: 'security', label: 'Security', icon: Shield },
    { key: 'notifications', label: 'Notifications', icon: Bell },
    { key: 'interface', label: 'Interface', icon: Monitor },
    { key: 'gaming', label: 'Gaming', icon: Target },
    { key: 'advanced', label: 'Advanced', icon: Settings }
  ];

  const renderProfileSettings = () => (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Profile Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Display Name</label>
            <Input
              value={settings.displayName}
              onChange={(e) => updateSetting('displayName', e.target.value)}
              placeholder="Enter display name..."
              maxLength={50}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Avatar</label>
            <div className="flex items-center space-x-3">
              <div className="w-12 h-12 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full flex items-center justify-center text-2xl">
                {settings.avatar}
              </div>
              <Input
                value={settings.avatar}
                onChange={(e) => updateSetting('avatar', e.target.value)}
                placeholder="🎮"
                maxLength={2}
                className="w-20"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-300 mb-2">Bio</label>
            <textarea
              value={settings.bio}
              onChange={(e) => updateSetting('bio', e.target.value)}
              placeholder="Tell others about yourself..."
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white min-h-[100px] resize-none"
              maxLength={200}
            />
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Privacy</h3>
        <div className="space-y-4">
          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.isPublic}
              onChange={(e) => updateSetting('isPublic', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Public Profile</span>
            <Info className="w-4 h-4 text-gray-500" title="Allow others to view your profile" />
          </label>

          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.showStats}
              onChange={(e) => updateSetting('showStats', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Show Gaming Statistics</span>
          </label>

          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.privateMode}
              onChange={(e) => updateSetting('privateMode', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Private Mode</span>
            <Info className="w-4 h-4 text-gray-500" title="Hide your activity from public leaderboards" />
          </label>
        </div>
      </div>
    </div>
  );

  const renderSecuritySettings = () => (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Authentication</h3>
        <div className="space-y-4">
          <div className="flex items-center justify-between p-4 bg-gray-800 rounded-lg">
            <div>
              <div className="text-white font-medium">Two-Factor Authentication</div>
              <div className="text-sm text-gray-400">Add an extra layer of security to your account</div>
            </div>
            <Button
              variant={settings.twoFactorEnabled ? "danger" : "primary"}
              onClick={() => updateSetting('twoFactorEnabled', !settings.twoFactorEnabled)}
            >
              {settings.twoFactorEnabled ? 'Disable' : 'Enable'}
            </Button>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Session Timeout (minutes)</label>
            <Input
              type="number"
              value={settings.sessionTimeout}
              onChange={(e) => updateSetting('sessionTimeout', parseInt(e.target.value) || 60)}
              min="5"
              max="1440"
            />
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Betting Limits</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Max Bet Amount (SOL)</label>
            <Input
              type="number"
              value={settings.maxBetAmount}
              onChange={(e) => updateSetting('maxBetAmount', parseFloat(e.target.value) || 0)}
              min="0"
              step="0.1"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Daily Spend Limit (SOL)</label>
            <Input
              type="number"
              value={settings.dailySpendLimit}
              onChange={(e) => updateSetting('dailySpendLimit', parseFloat(e.target.value) || 0)}
              min="0"
              step="0.1"
            />
          </div>
        </div>

        <div className="mt-4">
          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.requireSignatureForBets}
              onChange={(e) => updateSetting('requireSignatureForBets', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Require wallet signature for all bets</span>
          </label>
        </div>
      </div>
    </div>
  );

  const renderNotificationSettings = () => (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Communication</h3>
        <div className="space-y-4">
          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.emailNotifications}
              onChange={(e) => updateSetting('emailNotifications', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Email Notifications</span>
          </label>

          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.pushNotifications}
              onChange={(e) => updateSetting('pushNotifications', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Push Notifications</span>
          </label>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Gaming Alerts</h3>
        <div className="space-y-4">
          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.betWinNotifications}
              onChange={(e) => updateSetting('betWinNotifications', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Bet Win Notifications</span>
          </label>

          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.betLossNotifications}
              onChange={(e) => updateSetting('betLossNotifications', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Bet Loss Notifications</span>
          </label>

          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.streamerLiveNotifications}
              onChange={(e) => updateSetting('streamerLiveNotifications', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Streamer Live Alerts</span>
          </label>

          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.priceAlerts}
              onChange={(e) => updateSetting('priceAlerts', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Price Alerts</span>
          </label>

          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.weeklyReports}
              onChange={(e) => updateSetting('weeklyReports', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Weekly Reports</span>
          </label>
        </div>
      </div>
    </div>
  );

  const renderInterfaceSettings = () => (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Appearance</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Theme</label>
            <select
              value={settings.theme}
              onChange={(e) => updateSetting('theme', e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white"
            >
              <option value="dark">Dark</option>
              <option value="light">Light</option>
              <option value="auto">Auto</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Language</label>
            <select
              value={settings.language}
              onChange={(e) => updateSetting('language', e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white"
            >
              <option value="en">English</option>
              <option value="es">Español</option>
              <option value="fr">Français</option>
              <option value="de">Deutsch</option>
              <option value="zh">中文</option>
              <option value="ja">日本語</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Currency Display</label>
            <select
              value={settings.currency}
              onChange={(e) => updateSetting('currency', e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white"
            >
              <option value="SOL">SOL</option>
              <option value="USD">USD</option>
              <option value="USDC">USDC</option>
            </select>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(e) => updateSetting('soundEnabled', e.target.checked)}
              className="rounded"
            />
            <span className={`text-sm text-[${ColorTokens.textSecondary}]`}>Sound Effects</span>
            {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </label>

          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.animationsEnabled}
              onChange={(e) => updateSetting('animationsEnabled', e.target.checked)}
              className="rounded"
            />
            <span className={`text-sm text-[${ColorTokens.textSecondary}]`}>Animations</span>
          </label>

          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.compactMode}
              onChange={(e) => updateSetting('compactMode', e.target.checked)}
              className="rounded"
            />
            <span className={`text-sm text-[${ColorTokens.textSecondary}]`}>Compact Mode</span>
          </label>
        </div>
      </div>
    </div>
  );

  const renderGamingSettings = () => (
    <div className="space-y-6">
      <div>
        <h3 className={`text-lg font-semibold text-[${ColorTokens.textPrimary}] mb-4`}>Gameplay</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={`block text-sm font-medium text-[${ColorTokens.textSecondary}] mb-2`}>Default Game</label>
            <select
              value={settings.defaultGameType}
              onChange={(e) => updateSetting('defaultGameType', e.target.value)}
              className={`w-full bg-[${ColorTokens.bgSecondary}] border border-[${ColorTokens.borderAccent}] rounded-lg px-3 py-2 text-[${ColorTokens.textPrimary}]`}
            >
              <option value="crash">Crash</option>
              <option value="dice">Dice</option>
              <option value="blackjack">Blackjack</option>
              <option value="plinko">Plinko</option>
              <option value="roulette">Roulette</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Risk Level</label>
            <select
              value={settings.riskLevel}
              onChange={(e) => updateSetting('riskLevel', e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white"
            >
              <option value="conservative">Conservative</option>
              <option value="moderate">Moderate</option>
              <option value="aggressive">Aggressive</option>
            </select>
          </div>
        </div>

        <div className="mt-4">
          <label className="block text-sm font-medium text-gray-300 mb-2">Quick Bet Amounts (SOL)</label>
          <div className="flex flex-wrap gap-2">
            {settings.quickBetAmounts.map((amount, index) => (
              <Input
                key={index}
                type="number"
                value={amount}
                onChange={(e) => {
                  const newAmounts = [...settings.quickBetAmounts];
                  newAmounts[index] = parseFloat(e.target.value) || 0;
                  updateSetting('quickBetAmounts', newAmounts);
                }}
                className="w-20"
                min="0"
                step="0.1"
              />
            ))}
          </div>
        </div>

        <div className="mt-4">
          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.autoPlayEnabled}
              onChange={(e) => updateSetting('autoPlayEnabled', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Enable Auto-Play</span>
            <AlertTriangle className="w-4 h-4 text-yellow-500" title="Use with caution" />
          </label>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Risk Management</h3>
        <div className="space-y-4">
          <div className="flex items-center space-x-4">
            <label className="flex items-center space-x-3">
              <input
                type="checkbox"
                checked={settings.stopLossEnabled}
                onChange={(e) => updateSetting('stopLossEnabled', e.target.checked)}
                className="rounded"
              />
              <span className="text-sm text-gray-300">Stop Loss</span>
            </label>
            {settings.stopLossEnabled && (
              <Input
                type="number"
                value={settings.stopLossAmount}
                onChange={(e) => updateSetting('stopLossAmount', parseFloat(e.target.value) || 0)}
                placeholder="Amount (SOL)"
                className="w-32"
                min="0"
                step="0.1"
              />
            )}
          </div>

          <div className="flex items-center space-x-4">
            <label className="flex items-center space-x-3">
              <input
                type="checkbox"
                checked={settings.takeProfitEnabled}
                onChange={(e) => updateSetting('takeProfitEnabled', e.target.checked)}
                className="rounded"
              />
              <span className="text-sm text-gray-300">Take Profit</span>
            </label>
            {settings.takeProfitEnabled && (
              <Input
                type="number"
                value={settings.takeProfitAmount}
                onChange={(e) => updateSetting('takeProfitAmount', parseFloat(e.target.value) || 0)}
                placeholder="Amount (SOL)"
                className="w-32"
                min="0"
                step="0.1"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );

  const renderAdvancedSettings = () => (
    <div className="space-y-6">
      <div className="bg-yellow-900 border border-yellow-600 rounded-lg p-4">
        <div className="flex items-center space-x-2">
          <AlertTriangle className="w-5 h-5 text-yellow-400" />
          <span className="text-yellow-400 font-medium">Advanced Settings</span>
        </div>
        <p className="text-yellow-200 text-sm mt-1">
          These settings are for advanced users only. Incorrect configuration may affect platform functionality.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Developer Options</h3>
        <div className="space-y-4">
          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.enableDevMode}
              onChange={(e) => updateSetting('enableDevMode', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Developer Mode</span>
          </label>

          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.debugLogging}
              onChange={(e) => updateSetting('debugLogging', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Debug Logging</span>
          </label>

          <label className="flex items-center space-x-3">
            <input
              type="checkbox"
              checked={settings.betaFeatures}
              onChange={(e) => updateSetting('betaFeatures', e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Beta Features</span>
          </label>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Network Settings</h3>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Custom RPC Endpoint</label>
            <Input
              value={settings.customRPC}
              onChange={(e) => updateSetting('customRPC', e.target.value)}
              placeholder="https://api.mainnet-beta.solana.com"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Slippage Tolerance (%)</label>
            <Input
              type="number"
              value={settings.slippageTolerance}
              onChange={(e) => updateSetting('slippageTolerance', parseFloat(e.target.value) || 0)}
              min="0.1"
              max="10"
              step="0.1"
              className="w-32"
            />
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-4">Data Management</h3>
        <div className="flex flex-wrap gap-4">
          <Button
            variant="secondary"
            onClick={() => setShowExportModal(true)}
            icon={<Download className="w-4 h-4" />}
          >
            Export Settings
          </Button>

          <Button
            variant="secondary"
            icon={<Upload className="w-4 h-4" />}
            as="label"
          >
            Import Settings
            <input
              type="file"
              accept=".json"
              onChange={importSettings}
              className="hidden"
            />
          </Button>

          <Button
            variant="danger"
            onClick={() => setShowConfirmReset(true)}
            icon={<Trash2 className="w-4 h-4" />}
          >
            Reset All Settings
          </Button>
        </div>
      </div>
    </div>
  );

  // Show settings interface without wallet connection requirement
  // Users can view the interface but interactions are disabled until connected
  if (false && !isConnected) {
    return (
      <div className="min-h-screen bg-[#0C0C0C] text-white p-6">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-[#FFD300] mb-2">Settings</h1>
              <p className="text-[#AAAAAA]">Configure your GameGains experience</p>
            </div>
          </div>
        </div>

        {/* Connect Wallet Overlay */}
        <div className="relative">
          <div className="absolute inset-0 bg-black/50 z-10 flex items-center justify-center">
            <div className="text-center bg-gray-800 p-8 rounded-xl">
              <Lock className="w-16 h-16 text-gray-600 mx-auto mb-4" />
              <h2 className="text-2xl font-bold text-gray-400 mb-2">Connect Your Wallet</h2>
              <p className="text-gray-500">Please connect your wallet to access settings</p>
            </div>
          </div>
          
          {/* Blurred Settings Preview */}
          <div className="blur-sm pointer-events-none">
            <div className="grid grid-cols-12 gap-6">
              <div className="col-span-3">
                <Card variant="elevated" padding="none">
                  <div className="p-4 border-b border-gray-700">
                    <h3 className="text-lg font-semibold text-white">Categories</h3>
                  </div>
                  <nav className="p-2">
                    <div className="flex items-center space-x-3 px-4 py-3 text-[#FFD300] bg-gray-700 rounded-lg">
                      <User className="w-4 h-4" />
                      <span className="font-medium">Profile</span>
                    </div>
                  </nav>
                </Card>
              </div>
              <div className="col-span-9">
                <Card variant="elevated" padding="large">
                  <h2 className="text-xl font-bold text-[#FFD300] mb-6">Profile Settings</h2>
                  <div className="space-y-6">
                    <div className="h-12 bg-gray-700 rounded animate-pulse"></div>
                    <div className="h-12 bg-gray-700 rounded animate-pulse"></div>
                    <div className="h-12 bg-gray-700 rounded animate-pulse"></div>
                  </div>
                </Card>
              </div>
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
            <h1 className="text-4xl font-bold text-[#FFD300] mb-2">Settings</h1>
            <p className="text-gray-400">Customize your GameGains experience</p>
          </div>
          
          {hasChanges && (
            <div className="flex items-center space-x-4">
              <Button
                variant="secondary"
                onClick={resetSettings}
                icon={<RotateCcw className="w-4 h-4" />}
              >
                Reset
              </Button>
              <Button
                variant="primary"
                onClick={saveSettings}
                disabled={isSaving}
                icon={<Save className="w-4 h-4" />}
              >
                {isSaving ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          )}
        </div>

        {/* Security Status */}
        {authenticated && (
          <div className="flex items-center space-x-4 text-sm">
            <div className="flex items-center space-x-2">
              <CheckCircle className="w-4 h-4 text-green-400" />
              <span className="text-green-400">Authenticated</span>
            </div>
            <div className="flex items-center space-x-2">
              <Shield className="w-4 h-4 text-yellow-400" />
              <span className="text-yellow-400">Security Level: {securityLevel}</span>
            </div>
            <div className="flex items-center space-x-2">
              <Activity className="w-4 h-4 text-yellow-400" />
              <span className="text-yellow-400">Risk Score: {riskScore}</span>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-12 gap-6">
        {/* Left Sidebar - Navigation */}
        <div className="col-span-3">
          <Card variant="elevated" padding="none">
            <div className="p-4 border-b border-gray-700">
              <h3 className="text-lg font-semibold text-white">Categories</h3>
            </div>
            <nav className="p-2">
              {tabs.map(tab => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key as any)}
                    className={`w-full flex items-center space-x-3 px-3 py-3 rounded-lg transition-all duration-200 ${
                      activeTab === tab.key
                        ? 'bg-[#FFD300] text-black'
                        : 'text-gray-400 hover:text-white hover:bg-gray-800'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-sm font-medium">{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </Card>
        </div>

        {/* Main Content */}
        <div className="col-span-9">
          <Card variant="elevated" padding="large">
            {activeTab === 'profile' && renderProfileSettings()}
            {activeTab === 'security' && renderSecuritySettings()}
            {activeTab === 'notifications' && renderNotificationSettings()}
            {activeTab === 'interface' && renderInterfaceSettings()}
            {activeTab === 'gaming' && renderGamingSettings()}
            {activeTab === 'advanced' && renderAdvancedSettings()}
          </Card>
        </div>
      </div>

      {/* Confirm Reset Modal */}
      <Modal
        isOpen={showConfirmReset}
        onClose={() => setShowConfirmReset(false)}
        title="Reset Settings"
        size="medium"
      >
        <div className="space-y-4">
          <p className="text-gray-300">
            Are you sure you want to reset all settings to their default values? This action cannot be undone.
          </p>
          <div className="flex space-x-4">
            <Button
              variant="secondary"
              onClick={() => setShowConfirmReset(false)}
              fullWidth
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={resetSettings}
              fullWidth
            >
              Reset All Settings
            </Button>
          </div>
        </div>
      </Modal>

      {/* Export Settings Modal */}
      <Modal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        title="Export Settings"
        size="medium"
      >
        <div className="space-y-4">
          <p className="text-gray-300">
            Export your settings as a JSON file. You can import these settings on another device or after resetting.
          </p>
          <div className="flex space-x-4">
            <Button
              variant="secondary"
              onClick={() => setShowExportModal(false)}
              fullWidth
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={exportSettings}
              icon={<Download className="w-4 h-4" />}
              fullWidth
            >
              Download Settings File
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default SettingsPage;