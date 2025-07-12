import React, { useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import WalletConnection from './enhanced/WalletConnection';

interface HeaderProps {
  onToggleSidebar: () => void;
}

const Header: React.FC<HeaderProps> = ({ onToggleSidebar }) => {

  return (
    <header className="flex items-center justify-between h-[64px] px-6 bg-gray-800 shadow-sm border-b border-gray-700">
      {/* Left: Logo */}
      <Link to="/" className="flex items-center space-x-3">
        <img 
          src="/gg.png" 
          alt="GameGains" 
          className="h-10 w-auto"
        />
      </Link>

      {/* Right: Wallet Connection */}
      <WalletConnection />
    </header>
  );
};

export default Header;