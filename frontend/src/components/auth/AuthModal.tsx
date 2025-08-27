import React, { useState } from 'react';
import { X } from 'lucide-react';
import { ColorTokens } from '../../styles/tokens';
import { useUnifiedAuth } from '../../contexts/UnifiedAuthProvider';
import Modal from '../ui/Modal';
import LoginForm from './LoginForm';
import RegisterForm from './RegisterForm';
import WalletLinkButton from './WalletLinkButton';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register';
}

const AuthModal: React.FC<AuthModalProps> = ({ 
  isOpen, 
  onClose, 
  initialMode = 'login' 
}) => {
  const { isLoggedIn } = useUnifiedAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'wallet'>(initialMode);

  const handleSuccess = () => {
    // If user just logged in, show wallet linking option
    if (mode !== 'wallet') {
      setMode('wallet');
    } else {
      onClose();
    }
  };

  const handleSwitchMode = () => {
    if (mode === 'login') {
      setMode('register');
    } else if (mode === 'register') {
      setMode('login');
    }
  };

  // Reset mode when modal opens
  React.useEffect(() => {
    if (isOpen) {
      if (isLoggedIn) {
        setMode('wallet');
      } else {
        setMode(initialMode);
      }
    }
  }, [isOpen, initialMode, isLoggedIn]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title=""
      size="medium"
      className="p-0"
    >
      <div className="relative">
        {/* Close button */}
        <button
          onClick={onClose}
          className={`
            absolute top-4 right-4 z-10
            p-2 rounded-lg hover:bg-[${ColorTokens.overlayLight}]
            text-[${ColorTokens.textSecondary}] hover:text-[${ColorTokens.textPrimary}]
            transition-colors
          `}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Content */}
        <div className="p-6">
          {mode === 'login' ? (
            <LoginForm
              onSuccess={handleSuccess}
              onSwitchToRegister={handleSwitchMode}
            />
          ) : mode === 'register' ? (
            <RegisterForm
              onSuccess={handleSuccess}
              onSwitchToLogin={handleSwitchMode}
            />
          ) : (
            <div className="w-full max-w-md mx-auto">
              <div className="text-center mb-6">
                <h2 className={`text-2xl font-bold text-[${ColorTokens.textPrimary}] mb-2`}>
                  Link Your Wallet
                </h2>
                <p className={`text-[${ColorTokens.textSecondary}]`}>
                  Connect your wallet to your account for full access
                </p>
              </div>
              <WalletLinkButton onSuccess={handleSuccess} />
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default AuthModal;
