import React from 'react';
import { ColorTokens, SpacingTokens, AnimationTokens } from '../../styles/tokens';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  padding?: 'small' | 'medium' | 'large';
  variant?: 'default' | 'elevated' | 'outlined';
}

const Card: React.FC<CardProps> = ({
  children,
  className = '',
  hover = false,
  padding = 'medium',
  variant = 'default'
}) => {
  const getPaddingStyles = () => {
    switch (padding) {
      case 'small':
        return `p-[${SpacingTokens.small}]`;
      case 'medium':
        return `p-[${SpacingTokens.medium}]`;
      case 'large':
        return `p-[${SpacingTokens.large}]`;
      default:
        return '';
    }
  };

  const getVariantStyles = () => {
    switch (variant) {
      case 'elevated':
        return `
          bg-[${ColorTokens.bgTertiary}] 
          shadow-lg shadow-black/20
        `;
      case 'outlined':
        return `
          bg-[${ColorTokens.bgSecondary}] 
          border border-[${ColorTokens.overlayLight}]
        `;
      case 'default':
      default:
        return `bg-[${ColorTokens.bgSecondary}]`;
    }
  };

  const baseStyles = `
    rounded-lg
    transition-all duration-[${AnimationTokens.durations.small}]
    ease-[${AnimationTokens.easings.standard}]
    ${hover ? `hover:bg-[${ColorTokens.bgTertiary}] hover:scale-[1.02] cursor-pointer` : ''}
    ${getVariantStyles()}
    ${getPaddingStyles()}
  `;

  return (
    <div className={`${baseStyles} ${className}`}>
      {children}
    </div>
  );
};

export default Card;