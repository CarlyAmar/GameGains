import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { 
  Home, 
  Vault, 
  Gamepad2, 
  Trophy, 
  Video, 
  BarChart3, 
  Crown, 
  Play,
  TrendingUp,
  Settings,
  Menu
} from 'lucide-react';

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ collapsed, onToggle }) => {
  const location = useLocation();

  const navItems = [
    { path: '/', label: 'Home', icon: Home },
    { path: '/trading', label: 'Trading', icon: TrendingUp },
    { path: '/vaults', label: 'Vaults', icon: Vault },
    { path: '/challenges', label: 'Challenges', icon: Trophy },
    { path: '/streamer-betting', label: 'Streamer Betting', icon: Video },
    { path: '/leaderboard', label: 'Leaderboards', icon: BarChart3 },
    { path: '/vip', label: 'VIP & Rakeback', icon: Crown },
    { path: '/replays', label: 'Replays', icon: Play },
    { path: '/auth-test', label: 'Auth Test', icon: Settings }
  ];

  return (
    <div 
      className={`
        fixed left-0 top-0 h-full bg-black border-r border-gray-800 z-40 shadow-xl
        transition-all duration-300 ease-in-out
        ${collapsed ? 'w-16' : 'w-80'}
        overflow-hidden
      `}
    >
      {/* Header with Logo and Toggle */}
      <div className="flex items-center h-16 px-4 border-b border-gray-800 flex-shrink-0">
        <button
          onClick={onToggle}
          className="p-2 rounded-lg hover:bg-gray-900 transition-colors"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <Menu className="w-5 h-5 text-gray-400" />
        </button>
        
        {!collapsed && (
          <Link to="/" className="flex-shrink-0 ml-3">
            <img 
              src="/gg.png" 
              alt="GameGains" 
              className="h-8 w-auto"
            />
          </Link>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-6 overflow-y-auto scrollbar-hide">
        <div className="space-y-1 px-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path || 
              (item.path === '/' && location.pathname.startsWith('/game/'));
            
            return (
              <div key={item.path} className="relative group">
                <Link
                  to={item.path}
                  className={`
                    flex items-center px-3 py-3 rounded-lg transition-all duration-200
                    ${collapsed ? 'justify-center' : 'justify-start'}
                    ${isActive 
                      ? 'bg-[#FFD300] text-black shadow-lg' 
                      : 'text-[#AAAAAA] hover:text-white hover:bg-gray-900'
                    }
                  `}
                >
                  <Icon className={`w-5 h-5 flex-shrink-0 ${collapsed ? '' : 'mr-3'}`} />
                  {!collapsed && (
                    <span className="text-sm font-medium truncate">{item.label}</span>
                  )}
                </Link>
                
                {/* Tooltip for collapsed state */}
                {collapsed && (
                  <div className="absolute left-full top-1/2 transform -translate-y-1/2 ml-3 px-3 py-2 bg-gray-900 text-white text-sm rounded-lg shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50 border border-gray-700">
                    {item.label}
                    <div className="absolute right-full top-1/2 transform -translate-y-1/2 border-4 border-transparent border-r-gray-900"></div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </nav>

      {/* Settings at bottom */}
      <div className="border-t border-gray-800 p-3 flex-shrink-0">
        <div className="relative group">
          <Link
            to="/settings"
            className={`
              flex items-center px-3 py-3 rounded-lg transition-all duration-200
              ${collapsed ? 'justify-center' : 'justify-start'}
              text-[#AAAAAA] hover:text-white hover:bg-gray-900
            `}
          >
            <Settings className={`w-5 h-5 flex-shrink-0 ${collapsed ? '' : 'mr-3'}`} />
            {!collapsed && (
              <span className="text-sm font-medium truncate">Settings</span>
            )}
          </Link>
          
          {collapsed && (
            <div className="absolute left-full top-1/2 transform -translate-y-1/2 ml-3 px-3 py-2 bg-gray-900 text-white text-sm rounded-lg shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50 border border-gray-700">
              Settings
              <div className="absolute right-full top-1/2 transform -translate-y-1/2 border-4 border-transparent border-r-gray-900"></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Sidebar;