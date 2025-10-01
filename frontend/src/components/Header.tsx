import React from 'react';
import { Link } from 'react-router-dom';
import AuthButton from './auth/AuthButton';
import GamingWalletBalance from './auth/GamingWalletBalance';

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
        {/* Gaming Wallet Balance - show when logged in */}
        <GamingWalletBalance />

        {/* Unified Authentication - handles both wallet and user auth */}
        <AuthButton />
      </div>
    </header>
  );
};

export default Header;
