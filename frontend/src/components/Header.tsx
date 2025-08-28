import React from 'react';
import { useLocation, Link } from 'react-router-dom';
import WalletConnection from './enhanced/WalletConnection';
import AuthButton from './auth/AuthButton';
import GamingWalletBalance from './auth/GamingWalletBalance';
import { ColorTokens } from '../styles/tokens';

interface HeaderProps {
  onToggleSidebar: () => void;
}

const Header: React.FC<HeaderProps> = ({ onToggleSidebar }) => {
  return (
    <header className="flex items-center justify-between h-[64px] px-6 bg-black shadow-sm border-b border-gray-700">
      {/* Left: Logo */}
      <Link to="/" className="flex items-center space-x-3">
        <img 
          src="/gg.png" 
          alt="GameGains" 
          className="h-10 w-auto"
        />
      </Link>

      {/* Right: Gaming Balance & Authentication */}
      <div className="flex items-center space-x-4">
        {/* Gaming Wallet Balance */}
        <GamingWalletBalance />
        
        {/* Unified Authentication */}
        <AuthButton />
        
        {/* Wallet Connection */}
        {/* <WalletConnection /> */}
      </div>
    </header>
  );
};

export default Header;
