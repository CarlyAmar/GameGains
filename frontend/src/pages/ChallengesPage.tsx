import React, { useState, useEffect } from 'react';
import { Trophy, Clock, Users, DollarSign, Star, Target, Zap } from 'lucide-react';

interface Challenge {
  id: string;
  title: string;
  description: string;
  prize: string;
  participants: number;
  timeLeft: string;
  requirement: string;
  progress: number;
  status: 'active' | 'upcoming' | 'completed';
  category: 'volume' | 'streak' | 'vault' | 'game';
}

const ChallengesPage: React.FC = () => {
  const [selectedTab, setSelectedTab] = useState('active');
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    activeChallenges: 0,
    totalPrizes: '0 SOL',
    participants: 0,
    completed: 0
  });

  useEffect(() => {
    const fetchChallenges = async () => {
      setLoading(true);
      try {
        // TODO: Replace with actual API call to backend
        // const response = await fetch('/api/challenges');
        // const data = await response.json();
        // setChallenges(data.challenges);
        // setStats(data.stats);
        
        // For now, show empty state
        setChallenges([]);
        setStats({
          activeChallenges: 0,
          totalPrizes: '0 SOL',
          participants: 0,
          completed: 0
        });
      } catch (error) {
        console.error('Failed to fetch challenges:', error);
        setChallenges([]);
      } finally {
        setLoading(false);
      }
    };

    fetchChallenges();
  }, []);

  const ChallengeCard = ({ challenge }: { challenge: Challenge }) => (
    <div className="bg-gray-800 rounded-xl p-6 border border-gray-700 hover:border-[#FFD300] transition-all duration-300">
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center space-x-3">
          <div className="w-12 h-12 bg-gradient-to-r from-[#FFD300] to-[#FFA500] rounded-lg flex items-center justify-center">
            <Trophy className="w-6 h-6 text-black" />
          </div>
          <div>
            <h3 className="text-xl font-bold text-white">{challenge.title}</h3>
            <p className="text-[#AAAAAA] text-sm">{challenge.description}</p>
          </div>
        </div>
        <div className="text-right">
          <div className="flex items-center space-x-1 text-orange-400 text-sm">
            <Clock className="w-4 h-4" />
            <span>{challenge.timeLeft}</span>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-gray-700 rounded-lg p-3 text-center">
            <div className="text-lg font-bold text-[#FFD300]">{challenge.prize}</div>
            <div className="text-xs text-[#AAAAAA]">Prize Pool</div>
          </div>
          <div className="bg-gray-700 rounded-lg p-3 text-center">
            <div className="text-lg font-bold text-white">{challenge.participants}</div>
            <div className="text-xs text-[#AAAAAA]">Participants</div>
          </div>
        </div>

        <div>
          <div className="flex justify-between mb-2">
            <span className="text-sm text-[#AAAAAA]">Your Progress</span>
            <span className="text-sm text-[#FFD300]">{challenge.progress}%</span>
          </div>
          <div className="w-full bg-gray-700 rounded-full h-2">
            <div 
              className="bg-gradient-to-r from-[#FFD300] to-[#FFA500] h-2 rounded-full transition-all duration-300"
              style={{ width: `${challenge.progress}%` }}
            />
          </div>
        </div>

        <div className="text-xs text-[#AAAAAA] bg-gray-700 rounded-lg p-3">
          <strong>Requirement:</strong> {challenge.requirement}
        </div>

        <button className="w-full bg-[#FFD300] text-black px-4 py-3 rounded-lg font-semibold hover:bg-[#FFA500] transition-colors">
          Join Challenge
        </button>
      </div>
    </div>
  );

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="text-center mb-8">
        <h1 className="text-4xl font-bold text-[#FFD300] mb-4">Challenges</h1>
        <p className="text-xl text-[#AAAAAA] max-w-2xl mx-auto">
          Compete in time-limited events and earn exclusive rewards. New challenges every week!
        </p>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
        <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
          <Trophy className="w-8 h-8 text-[#FFD300] mx-auto mb-2" />
          <div className="text-2xl font-bold text-[#FFD300] mb-1">{stats.activeChallenges}</div>
          <div className="text-sm text-[#AAAAAA]">Active Challenges</div>
        </div>
        <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
          <DollarSign className="w-8 h-8 text-[#FFD300] mx-auto mb-2" />
          <div className="text-2xl font-bold text-[#FFD300] mb-1">{stats.totalPrizes}</div>
          <div className="text-sm text-[#AAAAAA]">Total Prizes</div>
        </div>
        <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
          <Users className="w-8 h-8 text-[#FFD300] mx-auto mb-2" />
          <div className="text-2xl font-bold text-[#FFD300] mb-1">{stats.participants.toLocaleString()}</div>
          <div className="text-sm text-[#AAAAAA]">Participants</div>
        </div>
        <div className="bg-gray-800 rounded-lg p-6 text-center border border-gray-700">
          <Star className="w-8 h-8 text-[#FFD300] mx-auto mb-2" />
          <div className="text-2xl font-bold text-[#FFD300] mb-1">{stats.completed}</div>
          <div className="text-sm text-[#AAAAAA]">Completed</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-1 mb-8 bg-gray-800 rounded-lg p-1 w-fit">
        {[
          { key: 'active', label: 'Active' },
          { key: 'upcoming', label: 'Upcoming' },
          { key: 'completed', label: 'Completed' }
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setSelectedTab(tab.key)}
            className={`px-6 py-2 rounded-md text-sm font-medium transition-colors ${
              selectedTab === tab.key
                ? 'bg-[#FFD300] text-black'
                : 'text-[#AAAAAA] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Challenges Grid */}
      {loading ? (
        <div className="text-center py-12">
          <div className="animate-spin w-8 h-8 border-2 border-[#FFD300] border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-[#AAAAAA]">Loading challenges...</p>
        </div>
      ) : challenges.length === 0 ? (
        <div className="text-center py-12">
          <Trophy className="w-16 h-16 text-gray-600 mx-auto mb-4" />
          <p className="text-xl text-gray-400 mb-2">No Challenges Available</p>
          <p className="text-sm text-gray-500">New challenges will be added soon. Check back later!</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {challenges.map((challenge) => (
            <ChallengeCard key={challenge.id} challenge={challenge} />
          ))}
        </div>
      )}

      {/* How Challenges Work */}
      <div className="mt-16 bg-gray-800 rounded-xl p-8 border border-gray-700">
        <h2 className="text-2xl font-bold text-[#FFD300] text-center mb-8">How Challenges Work</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <div className="text-center">
            <div className="w-12 h-12 bg-[#FFD300] rounded-full flex items-center justify-center mx-auto mb-4">
              <Target className="w-6 h-6 text-black" />
            </div>
            <h3 className="text-lg font-semibold mb-2">Join Challenge</h3>
            <p className="text-[#AAAAAA] text-sm">Select an active challenge and meet the entry requirements.</p>
          </div>
          <div className="text-center">
            <div className="w-12 h-12 bg-[#FFD300] rounded-full flex items-center justify-center mx-auto mb-4">
              <Zap className="w-6 h-6 text-black" />
            </div>
            <h3 className="text-lg font-semibold mb-2">Complete Tasks</h3>
            <p className="text-[#AAAAAA] text-sm">Play games and complete objectives within the time limit.</p>
          </div>
          <div className="text-center">
            <div className="w-12 h-12 bg-[#FFD300] rounded-full flex items-center justify-center mx-auto mb-4">
              <Users className="w-6 h-6 text-black" />
            </div>
            <h3 className="text-lg font-semibold mb-2">Compete</h3>
            <p className="text-[#AAAAAA] text-sm">Climb the leaderboard and outperform other participants.</p>
          </div>
          <div className="text-center">
            <div className="w-12 h-12 bg-[#FFD300] rounded-full flex items-center justify-center mx-auto mb-4">
              <Trophy className="w-6 h-6 text-black" />
            </div>
            <h3 className="text-lg font-semibold mb-2">Win Prizes</h3>
            <p className="text-[#AAAAAA] text-sm">Earn SOL, NFTs, and exclusive badges based on your rank.</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChallengesPage;