import React, { useState } from 'react';
import { ColorTokens, AnimationTokens, SpacingTokens } from '../../styles/tokens';

interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  delay?: number;
  className?: string;
}

const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  position = 'top',
  delay = 500,
  className = ''
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [timeoutId, setTimeoutId] = useState<NodeJS.Timeout | null>(null);

  const handleMouseEnter = () => {
    const id = setTimeout(() => {
      setIsVisible(true);
    }, delay);
    setTimeoutId(id);
  };

  const handleMouseLeave = () => {
    if (timeoutId) {
      clearTimeout(timeoutId);
      setTimeoutId(null);
    }
    setIsVisible(false);
  };

  const getPositionStyles = () => {
    switch (position) {
      case 'top':
        return 'bottom-full left-1/2 transform -translate-x-1/2 mb-2';
      case 'bottom':
        return 'top-full left-1/2 transform -translate-x-1/2 mt-2';
      case 'left':
        return 'right-full top-1/2 transform -translate-y-1/2 mr-2';
      case 'right':
        return 'left-full top-1/2 transform -translate-y-1/2 ml-2';
      default:
        return 'bottom-full left-1/2 transform -translate-x-1/2 mb-2';
    }
  };

  const getArrowStyles = () => {
    switch (position) {
      case 'top':
        return 'top-full left-1/2 transform -translate-x-1/2 border-t-[#2A2A2A] border-t-4 border-x-transparent border-x-4 border-b-0';
      case 'bottom':
        return 'bottom-full left-1/2 transform -translate-x-1/2 border-b-[#2A2A2A] border-b-4 border-x-transparent border-x-4 border-t-0';
      case 'left':
        return 'left-full top-1/2 transform -translate-y-1/2 border-l-[#2A2A2A] border-l-4 border-y-transparent border-y-4 border-r-0';
      case 'right':
        return 'right-full top-1/2 transform -translate-y-1/2 border-r-[#2A2A2A] border-r-4 border-y-transparent border-y-4 border-l-0';
      default:
        return '';
    }
  };

  return (
    <div 
      className={`relative inline-block ${className}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {children}
      
      {isVisible && (
        <div className={`
          absolute z-50 ${getPositionStyles()}
          animate-in fade-in zoom-in-95 duration-[${AnimationTokens.durations.small}]
        `}>
          <div className={`
            px-3 py-2 text-sm
            bg-[${ColorTokens.bgTertiary}]
            text-[${ColorTokens.textPrimary}]
            rounded-lg shadow-lg
            border border-[${ColorTokens.overlayLight}]
            whitespace-nowrap max-w-xs
          `}>
            {content}
          </div>
          
          {/* Arrow */}
          <div className={`absolute ${getArrowStyles()}`} />
        </div>
      )}
    </div>
  );
};

export default Tooltip;