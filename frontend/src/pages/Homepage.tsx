import React from 'react';
import { Link } from 'react-router-dom';
import { 
  Trophy, 
  Vault, 
  Video, 
  Dice1, 
  Zap, 
  Target, 
  Pickaxe, 
  TrendingUp, 
  RotateCcw,
  Users, 
  Spade,
  ArrowRight
} from 'lucide-react';

const Homepage: React.FC = () => {
  const ctaCards = [
    {
      icon: <Trophy className="w-8 h-8" />,
      title: "🔥 Challenges",
      description: "Competitive events with prize pools",
      link: "/challenges",
      gradient: "from-red-500 to-orange-500"
    },
    {
      icon: <Vault className="w-8 h-8" />,
      title: "🏦 Vaults",
      description: "Bet behind House or Top Players",
      link: "/vaults",
      gradient: "from-green-500 to-emerald-500"
    },
    {
      icon: <Video className="w-8 h-8" />,
      title: "🎥 Streamer Betting",
      description: "Bet on streamers' performance",
      link: "/streamer-betting",
      gradient: "from-purple-500 to-pink-500"
    }
  ];

  const games = [
    { name: "Dice", icon: <Dice1 className="w-8 h-8" />, id: "dice", description: "Roll over/under 0-99.99" },
    { name: "Crash", icon: <Zap className="w-8 h-8" />, id: "crash", description: "Cash out before crash" },
    { name: "Plinko", icon: <Target className="w-8 h-8" />, id: "plinko", description: "Drop balls through pegs" },
    { name: "Mines", icon: <Pickaxe className="w-8 h-8" />, id: "mines", description: "Find gems, avoid mines" },
    { name: "Limbo", icon: <TrendingUp className="w-8 h-8" />, id: "limbo", description: "Beat target multiplier" },
    { name: "Wheel", icon: <RotateCcw className="w-8 h-8" />, id: "wheel", description: "Spin for sector wins" },
    { name: "HiLo", icon: <Users className="w-8 h-8" />, id: "hilo", description: "Chain card predictions" },
    { name: "Blackjack", icon: <Spade className="w-8 h-8" />, id: "blackjack", description: "Beat dealer to 21" },
    { name: "Roulette", icon: <RotateCcw className="w-8 h-8" />, id: "roulette", description: "Classic wheel betting" },
    { name: "Poker", icon: <Users className="w-8 h-8" />, id: "poker", description: "Texas Hold'em tables" }
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Hero Section */}
      <div className="text-center mb-12">
        <h1 className="text-4xl md:text-6xl font-bold text-[#FFD300] mb-4">
          The Future of Crypto Gaming
        </h1>
        <p className="text-xl text-[#AAAAAA] max-w-2xl mx-auto mb-8">
          Provably fair games, non-custodial vaults, and social betting - all powered by smart contracts
        </p>
      </div>

      {/* CTA Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16">
        {ctaCards.map((card, index) => (
          <Link
            key={index}
            to={card.link}
            className="group relative overflow-hidden bg-gray-800 rounded-xl p-8 hover:bg-gray-700 transition-all duration-300 hover:scale-105 border border-gray-700"
          >
            <div className={`absolute inset-0 bg-gradient-to-r ${card.gradient} opacity-0 group-hover:opacity-10 transition-opacity duration-300`} />
            <div className="relative z-10">
              <div className="text-[#FFD300] mb-4 group-hover:scale-110 transition-transform">
                {card.icon}
              </div>
              <h3 className="text-2xl font-bold mb-3 text-white">{card.title}</h3>
              <p className="text-[#AAAAAA] mb-4">{card.description}</p>
              <div className="flex items-center text-[#FFD300] font-semibold">
                <span>Explore</span>
                <ArrowRight className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Games Section */}
      <div className="mb-16">
        <div className="text-center mb-8">
          <h2 className="text-3xl font-bold text-[#FFD300] mb-4">Original GameGains Games</h2>
          <p className="text-lg text-[#AAAAAA]">All games are provably fair and executed by smart contract</p>
        </div>

        {/* Games Grid - 2 rows of 5 */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {games.map((game, index) => (
            <Link
              key={index}
              to={`/game/${game.id}`}
              className="group relative bg-gray-800 rounded-xl p-6 hover:bg-gray-700 transition-all duration-300 hover:scale-105 flex flex-col items-center justify-center border border-gray-700 min-h-[140px]"
            >
              <div className="text-[#FFD300] mb-4 group-hover:scale-110 transition-transform">
                {game.icon}
              </div>
              <h3 className="text-lg font-semibold text-center text-white">{game.name}</h3>
              <p className="text-xs text-[#AAAAAA] text-center mt-2">{game.description}</p>
              <div className="absolute inset-0 bg-gradient-to-r from-[#FFD300] to-[#FFA500] opacity-0 group-hover:opacity-10 transition-opacity duration-300 rounded-xl" />
            </Link>
          ))}
        </div>
      </div>

      {/* Stats Section */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6 bg-gray-800 rounded-xl p-8 border border-gray-700">
        <div className="text-center">
          <div className="text-3xl font-bold text-[#FFD300] mb-2">$2.4M+</div>
          <div className="text-[#AAAAAA]">Total Volume</div>
        </div>
        <div className="text-center">
          <div className="text-3xl font-bold text-[#FFD300] mb-2">15,000+</div>
          <div className="text-[#AAAAAA]">Active Players</div>
        </div>
        <div className="text-center">
          <div className="text-3xl font-bold text-[#FFD300] mb-2">99.1%</div>
          <div className="text-[#AAAAAA]">RTP Rate</div>
        </div>
        <div className="text-center">
          <div className="text-3xl font-bold text-[#FFD300] mb-2">24/7</div>
          <div className="text-[#AAAAAA]">Provably Fair</div>
        </div>
      </div>
    </div>
  );
};

export default Homepage;