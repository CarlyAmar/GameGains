import React, { useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ColorTokens, TypographyTokens } from './styles/tokens';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Footer from './components/Footer';
import Homepage from './pages/Homepage';
import EnhancedVaultsPage from './pages/EnhancedVaultsPage';
import UnifiedGamePage from './pages/UnifiedGamePage';
import EnhancedTradingPage from './pages/EnhancedTradingPage';
import StreamerBetting from './pages/StreamerBetting';
import Leaderboard from './pages/Leaderboard';
import VIPDashboard from './pages/VIPDashboard';
import ChallengesPage from './pages/ChallengesPage';
import ReplaysPage from './pages/ReplaysPage';
import SettingsPage from './pages/SettingsPage';
import { UnifiedAuthProvider } from './contexts/UnifiedAuthProvider';
import UnifiedAuthTest from './components/auth/UnifiedAuthTest';
import BackendHealthCheck from './components/util/backendhealth';

function App() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const toggleSidebar = () => {
    setSidebarCollapsed(!sidebarCollapsed);
  };

  const backend_url = "http://127.0.0.1:8000/api";

  return (
    <UnifiedAuthProvider>
      <Router>
        <div 
          className="min-h-screen flex"
          style={{ 
            backgroundColor: ColorTokens.bgPrimary,
            color: ColorTokens.textPrimary,
            fontFamily: TypographyTokens.fontPrimary
          }}
        >
          <Sidebar collapsed={sidebarCollapsed} onToggle={toggleSidebar} />
          
          <div className={`
            flex-1 flex flex-col transition-all duration-300 
            ${sidebarCollapsed ? 'ml-16' : 'ml-80'}
          `}>
            <Header onToggleSidebar={toggleSidebar} />

            <BackendHealthCheck url={backend_url}/>

            <main className="flex-1 overflow-y-auto">
              <Routes>
                <Route path="/" element={<Homepage />} />
                <Route path="/trading" element={<EnhancedTradingPage />} />
                <Route path="/vaults" element={<EnhancedVaultsPage />} />
                <Route path="/game/:gameId" element={<UnifiedGamePage />} />
                <Route path="/challenges" element={<ChallengesPage />} />
                <Route path="/streamer-betting" element={<StreamerBetting />} />
                <Route path="/leaderboard" element={<Leaderboard />} />
                <Route path="/vip" element={<VIPDashboard />} />
                <Route path="/replays" element={<ReplaysPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/auth-test" element={<UnifiedAuthTest />} />
              </Routes>
            </main>
            
            <Footer />
          </div>
        </div>
        </Router>
    </UnifiedAuthProvider>
  );
}

export default App;
