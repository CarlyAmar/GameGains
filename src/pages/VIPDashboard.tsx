import React from 'react';
import { Crown, Gift, Users, TrendingUp, Star, Shield, Zap } from 'lucide-react';

const VIPDashboard: React.FC = () => {
  const vipTiers = [
    { name: 'Bronze', color: 'text-orange-600', requirement: '$1,000', benefits: ['1% Rakeback', 'Basic Support'] },
    { name: 'Silver', color: 'text-gray-400', requirement: '$5,000', benefits: ['2% Rakeback', 'Priority Support'] },
    { name: 'Gold', color: 'text-yellow-400', requirement: '$25,000', benefits: ['3% Rakeback', 'Custom Avatar'] },
    { name: 'Platinum', color: 'text-gray-300', requirement: '$100,000', benefits: ['4% Rakeback', 'Exclusive Tables'] },
    { name: 'Diamond', color: 'text-cyan-400', requirement: '$500,000', benefits: ['5% Rakeback', 'VIP Events'] }
  ];

  const referrals = [
    { username: 'User123', joined: '2 days ago', volume: 2450, commission: 24.50 },
    { username: 'CryptoFan', joined: '1 week ago', volume: 8920, commission: 89.20 },
    { username: 'BetLover', joined: '2 weeks ago', volume: 15600, commission: 156.00 },
    { username: 'GameMaster', joined: '3 weeks ago', volume: 32100, commission: 321.00 }
  ];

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
        <div className="bg-gradient-to-r from-gray-800 to-gray-900 rounded-xl p-8 mb-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="w-16 h-16 bg-gradient-to-r from-[#FFD300] to-[#FFA500] rounded-full flex items-center justify-center">
                <Crown className="w-8 h-8 text-black" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-[#FFD300]">Gold Tier</h2>
                <p className="text-[#AAAAAA]">Current VIP Level</p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-3xl font-bold text-green-400">$47,890</div>
              <div className="text-[#AAAAAA]">Total Volume</div>
            </div>
          </div>
          <div className="mt-6">
            <div className="flex justify-between mb-2">
              <span className="text-[#AAAAAA]">Progress to Platinum</span>
              <span className="text-[#FFD300]">$47,890 / $100,000</span>
            </div>
            <div className="w-full bg-gray-700 rounded-full h-3">
              <div 
                className="bg-gradient-to-r from-[#FFD300] to-[#FFA500] h-3 rounded-full" 
                style={{ width: '47.89%' }}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Benefits & Rakeback */}
          <div className="lg:col-span-2 space-y-6">
            {/* Rakeback */}
            <div className="bg-gray-800 rounded-xl p-6">
              <h3 className="text-xl font-bold text-[#FFD300] mb-4">Rakeback System</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                <div className="bg-gray-700 rounded-lg p-4 text-center">
                  <div className="text-2xl font-bold text-[#FFD300] mb-1">3.2%</div>
                  <div className="text-sm text-[#AAAAAA]">Current Rate</div>
                </div>
                <div className="bg-gray-700 rounded-lg p-4 text-center">
                  <div className="text-2xl font-bold text-green-400 mb-1">$234.50</div>
                  <div className="text-sm text-[#AAAAAA]">Pending</div>
                </div>
                <div className="bg-gray-700 rounded-lg p-4 text-center">
                  <div className="text-2xl font-bold text-[#FFD300] mb-1">$1,890</div>
                  <div className="text-sm text-[#AAAAAA]">Total Earned</div>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-[#AAAAAA]">Next Payout:</span>
                  <span className="text-[#FFD300]">In 2 days</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#AAAAAA]">Payout Method:</span>
                  <span className="text-white">Auto to Wallet</span>
                </div>
              </div>
            </div>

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
                  https://gamegains.com/ref/GG47890
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div className="text-center">
                  <div className="text-2xl font-bold text-[#FFD300]">12</div>
                  <div className="text-sm text-[#AAAAAA]">Referrals</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-green-400">$591</div>
                  <div className="text-sm text-[#AAAAAA]">Commission</div>
                </div>
              </div>
              <div className="space-y-2">
                {referrals.map((ref, index) => (
                  <div key={index} className="flex items-center justify-between py-2 border-b border-gray-700 last:border-b-0">
                    <div>
                      <div className="font-semibold">{ref.username}</div>
                      <div className="text-sm text-[#AAAAAA]">{ref.joined}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[#FFD300]">${ref.volume}</div>
                      <div className="text-sm text-green-400">+${ref.commission}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* VIP Tiers & Benefits */}
          <div className="space-y-6">
            {/* VIP Tiers */}
            <div className="bg-gray-800 rounded-xl p-6">
              <h3 className="text-xl font-bold text-[#FFD300] mb-4">VIP Tiers</h3>
              <div className="space-y-4">
                {vipTiers.map((tier, index) => (
                  <div key={tier.name} className={`border rounded-lg p-4 ${tier.name === 'Gold' ? 'border-[#FFD300] bg-yellow-900 bg-opacity-20' : 'border-gray-600'}`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className={`font-bold ${tier.color}`}>{tier.name}</span>
                      <span className="text-sm text-[#AAAAAA]">{tier.requirement}</span>
                    </div>
                    <div className="text-sm text-[#AAAAAA]">
                      {tier.benefits.join(' • ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* VIP Benefits */}
            <div className="bg-gray-800 rounded-xl p-6">
              <h3 className="text-xl font-bold text-[#FFD300] mb-4">Your Benefits</h3>
              <div className="space-y-3">
                <div className="flex items-center space-x-3">
                  <TrendingUp className="w-5 h-5 text-green-400" />
                  <span className="text-sm">3% Rakeback Rate</span>
                </div>
                <div className="flex items-center space-x-3">
                  <Shield className="w-5 h-5 text-gray-400" />
                  <span className="text-sm">Priority Support</span>
                </div>
                <div className="flex items-center space-x-3">
                  <Star className="w-5 h-5 text-yellow-400" />
                  <span className="text-sm">Custom Avatar Frames</span>
                </div>
                <div className="flex items-center space-x-3">
                  <Zap className="w-5 h-5 text-purple-400" />
                  <span className="text-sm">Weekly Bonuses</span>
                </div>
                <div className="flex items-center space-x-3">
                  <Gift className="w-5 h-5 text-pink-400" />
                  <span className="text-sm">Birthday Rewards</span>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="bg-gray-800 rounded-xl p-6">
              <h3 className="text-xl font-bold text-[#FFD300] mb-4">Quick Actions</h3>
              <div className="space-y-3">
                <button className="w-full bg-[#FFD300] text-black px-4 py-2 rounded-lg font-semibold hover:bg-[#FFA500] transition-colors">
                  Claim Rakeback
                </button>
                <button className="w-full bg-gray-700 text-white px-4 py-2 rounded-lg font-semibold hover:bg-gray-600 transition-colors">
                  Invite Friends
                </button>
                <button className="w-full bg-gray-700 text-white px-4 py-2 rounded-lg font-semibold hover:bg-gray-600 transition-colors">
                  VIP Support
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VIPDashboard;