import React from 'react';
import { ColorTokens, TypographyTokens, SpacingTokens, AnimationTokens } from '../../styles/tokens';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  icon?: React.ReactNode;
  suffix?: React.ReactNode;
  variant?: 'default' | 'crypto';
}

const Input: React.FC<InputProps> = ({
  label,
  error,
  icon,
  suffix,
  variant = 'default',
  className = '',
  ...props
}) => {
  const getVariantStyles = () => {
    switch (variant) {
      case 'crypto':
        return `
          font-[${TypographyTokens.fontMono}]
          text-[${ColorTokens.accentPrimary}]
          text-right
        `;
      default:
        return '';
    }
  };

  const baseInputStyles = `
    w-full px-4 py-3
    bg-[${ColorTokens.bgTertiary}]
    border border-[${ColorTokens.overlayLight}]
    rounded-lg
    text-[${ColorTokens.textPrimary}]
    placeholder-[${ColorTokens.textTertiary}]
    transition-all duration-[${AnimationTokens.durations.small}]
    ease-[${AnimationTokens.easings.standard}]
    focus:outline-none focus:ring-2 focus:ring-[${ColorTokens.accentPrimary}]
    focus:border-[${ColorTokens.accentPrimary}]
    disabled:opacity-50 disabled:cursor-not-allowed
    ${error ? `border-[${ColorTokens.danger}] focus:ring-[${ColorTokens.danger}]` : ''}
    ${icon ? 'pl-12' : ''}
    ${suffix ? 'pr-12' : ''}
    ${getVariantStyles()}
  `;

  return (
    <div className={`relative ${className}`}>
      {label && (
        <label className={`
          block text-sm font-medium text-[${ColorTokens.textSecondary}] 
          mb-2
        `}>
          {label}
        </label>
      )}
      
      <div className="relative">
        {icon && (
          <div className={`
            absolute left-4 top-1/2 transform -translate-y-1/2
            text-[${ColorTokens.textTertiary}]
          `}>
            {icon}
          </div>
        )}
        
        <input
          className={baseInputStyles}
          {...props}
        />
        
        {suffix && (
          <div className={`
            absolute right-4 top-1/2 transform -translate-y-1/2
            text-[${ColorTokens.textTertiary}]
          `}>
            {suffix}
          </div>
        )}
      </div>
      
      {error && (
        <p className={`
          mt-2 text-sm text-[${ColorTokens.danger}]
        `}>
          {error}
        </p>
      )}
    </div>
  );
};

export default Input;