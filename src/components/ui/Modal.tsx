import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { ColorTokens, AnimationTokens, SpacingTokens } from '../../styles/tokens';
import Button from './Button';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  size?: 'small' | 'medium' | 'large' | 'xlarge';
  closeOnOverlay?: boolean;
}

const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  size = 'medium',
  closeOnOverlay = true
}) => {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const getSizeStyles = () => {
    switch (size) {
      case 'small':
        return 'max-w-md';
      case 'medium':
        return 'max-w-lg';
      case 'large':
        return 'max-w-2xl';
      case 'xlarge':
        return 'max-w-4xl';
      default:
        return 'max-w-lg';
    }
  };

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget && closeOnOverlay) {
      onClose();
    }
  };

  return (
    <div 
      className={`
        fixed inset-0 z-50 flex items-center justify-center
        bg-[${ColorTokens.overlayDark}] backdrop-blur-sm
        animate-in fade-in duration-[${AnimationTokens.durations.medium}]
      `}
      onClick={handleOverlayClick}
    >
      <div 
        className={`
          relative w-full mx-4 ${getSizeStyles()}
          bg-[${ColorTokens.bgSecondary}] 
          border border-[${ColorTokens.overlayLight}]
          rounded-xl shadow-2xl
          animate-in zoom-in-95 duration-[${AnimationTokens.durations.medium}]
          ease-[${AnimationTokens.easings.decelerate}]
          max-h-[90vh] overflow-y-auto
        `}
      >
        {/* Header */}
        {title && (
          <div className={`
            flex items-center justify-between
            p-[${SpacingTokens.large}] 
            border-b border-[${ColorTokens.overlayLight}]
          `}>
            <h2 className={`
              text-xl font-semibold text-[${ColorTokens.textPrimary}]
            `}>
              {title}
            </h2>
            <Button
              variant="tertiary"
              size="small"
              onClick={onClose}
              className="!p-2 !min-h-auto"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>
        )}

        {/* Content */}
        <div className={`p-[${SpacingTokens.large}]`}>
          {children}
        </div>
      </div>
    </div>
  );
};

export default Modal;