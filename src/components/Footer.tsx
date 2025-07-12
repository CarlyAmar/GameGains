import React from 'react';
import { Link } from 'react-router-dom';

const Footer: React.FC = () => {
  return (
    <footer className="bg-[#0C0C0C] border-t border-gray-800 py-6 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="text-center space-y-3">
          <div className="text-xs text-[#AAAAAA] max-w-4xl mx-auto space-y-1">
            <p>
              GameGains is an entertainment-only platform and does not offer services to users in jurisdictions where online gambling is prohibited.
            </p>
            <p>
              No fiat deposits accepted. Wallet-based only.
            </p>
            <p>
              All games are provably fair and executed by smart contract.
            </p>
          </div>
          
          <div className="flex justify-center flex-wrap gap-4 text-xs">
            <Link to="/terms" className="text-[#AAAAAA] hover:text-[#FFD300] transition-colors">
              Terms of Service
            </Link>
            <Link to="/privacy" className="text-[#AAAAAA] hover:text-[#FFD300] transition-colors">
              Privacy Policy
            </Link>
            <Link to="/responsible-gaming" className="text-[#AAAAAA] hover:text-[#FFD300] transition-colors">
              Responsible Gaming
            </Link>
            <Link to="/legal" className="text-[#AAAAAA] hover:text-[#FFD300] transition-colors">
              Legal Disclaimers
            </Link>
            <Link to="/arbitration" className="text-[#AAAAAA] hover:text-[#FFD300] transition-colors">
              Arbitration & Dispute Resolution (Geneva/SCAI)
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;