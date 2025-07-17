import React, { useState, useEffect, useCallback } from 'react';
import { Crown, Gift, Users, TrendingUp, Star, Shield, Zap, DollarSign, BarChart3, Calendar, Award, Target, Percent, Clock, Activity } from 'lucide-react';
import { useSecureWallet } from '../contexts/SecureWalletProvider';
import { rakebackService, UserRakebackData, RakebackTier } from '../services/RakebackService';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';

const VIPDashboard: React.FC = () => {
  const { 
    connected: isConnected, 
    publicKey,
    authenticated,
    signSecureMessage,
    validateSecurity,
    reportSecurityEvent
  } = useSecureWallet();

  const [userRakebackData, setUserRakebackData] = useState<UserRakebackData | null>(null);
  const [rakebackTiers, setRakebackTiers] = useState<RakebackTier[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [rakebackInitialized, setRakebackInitialized] = useState(false);

  // Initialize rakeback service
  useEffect(() => {
    const initializeRakeback = async () => {
      try {
        await rakebackService.initialize();
        setRakebackInitialized(true);
        setRakebackTiers(rakebackService.getRakebackTiers());
        console.log('✅ Rakeback service ready');
      } catch (error) {
        console.error('Failed to initialize rakeback service:', error);
      }
    };

    initializeRakeback();
  }, []);

  // Load user rakeback data when wallet connected
  useEffect(() => {
    if (isConnected && publicKey && rakebackInitialized) {
      loadUserRakebackData();
    }
  }, [isConnected, publicKey, rakebackInitialized]);

  const loadUserRakebackData = useCallback(async () => {
    if (!publicKey) return;

    setIsLoading(true);
    try {
      const userData = await rakebackService.calculateUserRakeback(
        publicKey.toString(),
        publicKey.toString()
      );
      setUserRakebackData(userData);
    } catch (error) {
      console.error('Failed to load rakeback data:', error);
    } finally {
      setIsLoading(false);
    }
  }, [publicKey]);

  const handleClaimRakeback = useCallback(async () => {
    if (!userRakebackData || !publicKey || userRakebackData.pendingRakeback <= 0) return;

    setIsClaiming(true);
    try {
      // Validate security
      const security = await validateSecurity();
      if (security.riskLevel === 'high') {
        throw new Error('Security validation failed');
      }

      // Sign claim message
      const message = `Claim rakeback: ${userRakebackData.pendingRakeback} SOL`;
      await signSecureMessage(message);

      // Claim rakeback
      const result = await rakebackService.claimRakeback(userRakebackData.userId, {
        publicKey,
        signMessage: signSecureMessage
      });

      // Update user data
      await loadUserRakebackData();

      alert(`Successfully claimed ${result.amount.toFixed(4)} SOL rakeback!`);
      
      reportSecurityEvent('rakeback_claimed', 'low', {
        amount: result.amount,
        transactionHash: result.transactionHash
      });

    } catch (error) {
      console.error('Failed to claim rakeback:', error);
      reportSecurityEvent('rakeback_claim_failed', 'medium', { error: error.message });
      alert('Failed to claim rakeback. Please try again.');
    } finally {
      setIsClaiming(false);
    }
  }, [userRakebackData, publicKey, signSecureMessage, validateSecurity, reportSecurityEvent, loadUserRakebackData]);

  // Get tier color based on tier number
  const getTierColor = (tierNumber: number): string => {
    const colors = [
      '#CD7F32', // Bronze
      '#C0C0C0', // Silver  
      '#FFD700', // Gold
      '#E5E4E2', // Platinum
      '#B9F2FF'  // Diamond
    ];
    return colors[tierNumber] || colors[0];
  };

  const [referrals, setReferrals] = useState<any[]>([]);
  const [referralStats, setReferralStats] = useState({
    totalReferrals: 0,
    totalCommission: 0,
    referralCode: 'GG47890'
  });

  // Load referral data
  useEffect(() => {
    const fetchReferralData = async () => {
      if (!isConnected || !publicKey) return;
      
      try {
        // TODO: Replace with actual API call to backend
        // const response = await fetch('/api/referrals');
        // const data = await response.json();
        // setReferrals(data.referrals);
        // setReferralStats(data.stats);
        
        // For now, show empty state
        setReferrals([]);
        setReferralStats({
          totalReferrals: 0,
          totalCommission: 0,
          referralCode: publicKey.toString().slice(0, 6) + '...'
        });
      } catch (error) {
        console.error('Failed to fetch referral data:', error);
        setReferrals([]);
      }
    };

    fetchReferralData();
  }, [isConnected, publicKey]);

  return (
    <div className="min-h-screen py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-[#FFD300] mb-4">VIP Dashboard</h1>
          <p className="text-xl text-[#AAAAAA] max-w-2xl mx-auto">
            Exclusive benefits, enhanced rakeback, and premium features for our valued players.
          </p>
        </div>

        {/* Current Status */}
        {userRakebackData ? (
          <Card variant="elevated" padding="large" className="mb-8">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <div 
                  className="w-16 h-16 rounded-full flex items-center justify-center"
                  style={{ 
                    background: `linear-gradient(135deg, ${getTierColor(userRakebackData.currentTier)}, ${getTierColor(userRakebackData.currentTier)}88)` 
                  }}
                >
                  <Crown className="w-8 h-8 text-black" />
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-[#FFD300]">
                    {rakebackTiers[userRakebackData.currentTier]?.name || 'Bronze'} Tier
                  </h2>
                  <p className="text-gray-400">Current Rakeback Level</p>
                  <p className="text-sm text-gray-500">
                    {userRakebackData.rakebackRate}% rakeback rate
                  </p>
                </div>
              </div>
              <div className="text-right">
                <div className="text-3xl font-bold text-green-400">
                  {userRakebackData.currentVolume30d.toLocaleString()} SOL
                </div>
                <div className="text-gray-400">30-Day Volume</div>
                <div className="text-sm text-gray-500">
                  {userRakebackData.totalVolumeAllTime.toLocaleString()} SOL all-time
                </div>
              </div>
            </div>
            
            {/* Progress to next tier */}
            {userRakebackData.currentTier < rakebackTiers.length - 1 && (
              <div className="mt-6">
                <div className="flex justify-between mb-2">
                  <span className="text-gray-400">
                    Progress to {rakebackTiers[userRakebackData.currentTier + 1]?.name}
                  </span>
                  <span className="text-[#FFD300]">
                    {userRakebackData.currentVolume30d.toLocaleString()} / {userRakebackData.nextTierVolume.toLocaleString()} SOL
                  </span>
                </div>
                <div className="w-full bg-gray-700 rounded-full h-3">
                  <div 
                    className="bg-gradient-to-r from-[#FFD300] to-[#FFA500] h-3 rounded-full transition-all duration-500" 
                    style={{ 
                      width: `${Math.min(100, (userRakebackData.currentVolume30d / userRakebackData.nextTierVolume) * 100)}%` 
                    }}
                  />
                </div>
              </div>
            )}

            {/* Achievements */}
            {userRakebackData.achievements.length > 0 && (
              <div className="mt-6">
                <h4 className="text-sm font-medium text-gray-300 mb-3">Recent Achievements</h4>
                <div className="flex flex-wrap gap-2">
                  {userRakebackData.achievements.slice(0, 3).map(achievement => (
                    <div 
                      key={achievement.id}
                      className="bg-gray-800 rounded-lg px-3 py-2 flex items-center space-x-2"
                      title={achievement.description}
                    >
                      <span className="text-lg">{achievement.icon}</span>
                      <span className="text-sm text-gray-300">{achievement.name}</span>
                      <span className="text-xs text-[#FFD300]">+{achievement.bonusAmount} SOL</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        ) : isLoading ? (
          <Card variant="elevated" padding="large" className="mb-8">
            <div className="flex items-center justify-center py-8">
              <Activity className="w-8 h-8 text-[#FFD300] animate-spin mr-3" />
              <span className="text-gray-400">Loading rakeback data...</span>
            </div>
          </Card>
        ) : (
          <Card variant="elevated" padding="large" className="mb-8">
            <div className="text-center py-8">
              <Crown className="w-16 h-16 text-gray-600 mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-gray-400 mb-2">Connect Wallet</h3>
              <p className="text-gray-500">Connect your wallet to view rakeback information</p>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Benefits & Rakeback */}
          <div className="lg:col-span-2 space-y-6">
            {/* Rakeback */}
            <Card variant="elevated" padding="large">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-bold text-[#FFD300]">Volume-Based Rakeback</h3>
                {rakebackInitialized && (
                  <div className="flex items-center space-x-2">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span className="text-xs text-green-400">Live</span>
                  </div>
                )}
              </div>
              
              {userRakebackData ? (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                    <div className="bg-gray-800 rounded-lg p-4 text-center">
                      <div className="text-2xl font-bold text-[#FFD300] mb-1">
                        {userRakebackData.rakebackRate}%
                      </div>
                      <div className="text-sm text-gray-400">Current Rate</div>
                    </div>
                    <div className="bg-gray-800 rounded-lg p-4 text-center">
                      <div className="text-2xl font-bold text-green-400 mb-1">
                        {userRakebackData.pendingRakeback.toFixed(4)}
                      </div>
                      <div className="text-sm text-gray-400">Pending SOL</div>
                    </div>
                    <div className="bg-gray-800 rounded-lg p-4 text-center">
                      <div className="text-2xl font-bold text-[#FFD300] mb-1">
                        {userRakebackData.claimedRakeback.toFixed(2)}
                      </div>
                      <div className="text-sm text-gray-400">Total Earned SOL</div>
                    </div>
                  </div>
                  
                  {/* Rakeback Actions */}
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-gray-400">Last Calculated:</span>
                      <span className="text-[#FFD300]">
                        {userRakebackData.lastCalculated.toLocaleDateString()}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-400">Tier Benefits:</span>
                      <span className="text-white">
                        {rakebackTiers[userRakebackData.currentTier]?.bonusMultiplier}x multiplier
                      </span>
                    </div>
                    
                    {userRakebackData.pendingRakeback > 0 && (
                      <div className="pt-4 border-t border-gray-700">
                        <Button
                          variant="primary"
                          onClick={handleClaimRakeback}
                          disabled={isClaiming}
                          icon={<DollarSign className="w-4 h-4" />}
                          fullWidth
                        >
                          {isClaiming ? 'Claiming...' : `Claim ${userRakebackData.pendingRakeback.toFixed(4)} SOL`}
                        </Button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="text-center py-8">
                  <BarChart3 className="w-12 h-12 text-gray-600 mx-auto mb-4" />
                  <p className="text-gray-400">Connect wallet to view rakeback data</p>
                </div>
              )}
            </Card>

            {/* Referral Program */}
            <div className="bg-gray-800 rounded-xl p-6">
              <h3 className="text-xl font-bold text-[#FFD300] mb-4">Referral Program</h3>
              <div className="bg-gray-700 rounded-lg p-4 mb-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[#AAAAAA]">Your Referral Code:</span>
                  <button className="text-[#FFD300] hover:text-[#FFA500] transition-colors">
                    Copy Link
                  </button>
                </div>
                <div className="bg-gray-600 rounded px-3 py-2 font-mono text-sm">
                  https://gamegains.com/ref/{referralStats.referralCode}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div className="text-center">
                  <div className="text-2xl font-bold text-[#FFD300]">{referralStats.totalReferrals}</div>
                  <div className="text-sm text-[#AAAAAA]">Referrals</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-green-400">{referralStats.totalCommission.toFixed(2)} SOL</div>
                  <div className="text-sm text-[#AAAAAA]">Commission</div>
                </div>
              </div>
              <div className="space-y-2">
                {referrals.length === 0 ? (
                  <div className="text-center py-8">
                    <Users className="w-12 h-12 text-gray-600 mx-auto mb-4" />
                    <p className="text-gray-400 mb-2">No Referrals Yet</p>
                    <p className="text-sm text-gray-500">Share your referral link to earn commissions</p>
                  </div>
                ) : (
                  referrals.map((ref, index) => (
                    <div key={index} className="flex items-center justify-between py-2 border-b border-gray-700 last:border-b-0">
                      <div>
                        <div className="font-semibold">{ref.username}</div>
                        <div className="text-sm text-[#AAAAAA]">{ref.joined}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[#FFD300]">{ref.volume} SOL</div>
                        <div className="text-sm text-green-400">+{ref.commission} SOL</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* VIP Tiers & Benefits */}
          <div className="space-y-6">
            {/* Rakeback Tiers */}
            <Card variant="elevated" padding="large">
              <h3 className="text-xl font-bold text-[#FFD300] mb-4">Rakeback Tiers</h3>
              <div className="space-y-4">
                {rakebackTiers.map((tier, index) => (
                  <div 
                    key={tier.name} 
                    className={`border rounded-lg p-4 transition-all duration-200 ${
                      userRakebackData?.currentTier === index 
                        ? 'border-[#FFD300] bg-yellow-900 bg-opacity-20 shadow-lg' 
                        : 'border-gray-600 hover:border-gray-500'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center space-x-2">
                        <span 
                          className="font-bold"
                          style={{ color: tier.color }}
                        >
                          {tier.name}
                        </span>
                        {userRakebackData?.currentTier === index && (
                          <span className="text-xs bg-[#FFD300] text-black px-2 py-1 rounded-full">
                            Current
                          </span>
                        )}
                      </div>
                      <span className="text-sm text-gray-400">
                        {tier.minVolume.toLocaleString()} SOL
                      </span>
                    </div>
                    <div className="text-sm text-gray-400 mb-2">
                      <strong className="text-[#FFD300]">{tier.rakebackRate}%</strong> rakeback • 
                      <strong className="text-green-400">{tier.bonusMultiplier}x</strong> multiplier
                    </div>
                    <div className="text-xs text-gray-500">
                      {tier.benefits.slice(0, 2).join(' • ')}
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Current Benefits */}
            <Card variant="elevated" padding="large">
              <h3 className="text-xl font-bold text-[#FFD300] mb-4">Your Benefits</h3>
              {userRakebackData ? (
                <div className="space-y-3">
                  <div className="flex items-center space-x-3">
                    <Percent className="w-5 h-5 text-green-400" />
                    <span className="text-sm">
                      {userRakebackData.rakebackRate}% Rakeback Rate
                    </span>
                  </div>
                  <div className="flex items-center space-x-3">
                    <TrendingUp className="w-5 h-5 text-yellow-400" />
                    <span className="text-sm">
                      {rakebackTiers[userRakebackData.currentTier]?.bonusMultiplier}x Bonus Multiplier
                    </span>
                  </div>
                  {rakebackTiers[userRakebackData.currentTier]?.benefits.map((benefit, index) => (
                    <div key={index} className="flex items-center space-x-3">
                      <Star className="w-5 h-5 text-yellow-400" />
                      <span className="text-sm">{benefit}</span>
                    </div>
                  ))}
                  <div className="flex items-center space-x-3">
                    <Award className="w-5 h-5 text-purple-400" />
                    <span className="text-sm">
                      {userRakebackData.achievements.length} Achievements Unlocked
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-center py-4">
                  <p className="text-gray-400">Connect wallet to view benefits</p>
                </div>
              )}
            </Card>

            {/* Quick Actions */}
            <Card variant="elevated" padding="large">
              <h3 className="text-xl font-bold text-[#FFD300] mb-4">Quick Actions</h3>
              <div className="space-y-3">
                {userRakebackData ? (
                  <>
                    <Button
                      variant="primary"
                      onClick={handleClaimRakeback}
                      disabled={isClaiming || userRakebackData.pendingRakeback <= 0}
                      icon={<DollarSign className="w-4 h-4" />}
                      fullWidth
                    >
                      {userRakebackData.pendingRakeback > 0 
                        ? `Claim ${userRakebackData.pendingRakeback.toFixed(4)} SOL`
                        : 'No Rakeback Available'
                      }
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => loadUserRakebackData()}
                      icon={<Activity className="w-4 h-4" />}
                      fullWidth
                    >
                      Refresh Data
                    </Button>
                  </>
                ) : (
                  <Button variant="primary" disabled fullWidth>
                    Connect Wallet
                  </Button>
                )}
                <Button
                  variant="secondary"
                  icon={<Users className="w-4 h-4" />}
                  fullWidth
                >
                  Invite Friends
                </Button>
                <Button
                  variant="secondary"
                  icon={<Shield className="w-4 h-4" />}
                  fullWidth
                >
                  VIP Support
                </Button>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VIPDashboard;