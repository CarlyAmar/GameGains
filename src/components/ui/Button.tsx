import React from 'react';
import { ColorTokens, TypographyTokens, SpacingTokens, AnimationTokens } from '../../styles/tokens';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'tertiary' | 'danger' | 'success';
  size?: 'small' | 'medium' | 'large';
  fullWidth?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  children: React.ReactNode;
}

const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'medium',
  fullWidth = false,
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  ...props
}) => {
  const getVariantStyles = () => {
    switch (variant) {
      case 'primary':
        return `
          bg-[${ColorTokens.accentPrimary}] text-black 
          hover:bg-[${ColorTokens.accentSecondary}] 
          active:bg-[${ColorTokens.accentTertiary}]
          disabled:bg-gray-600 disabled:text-gray-400
        `;
      case 'secondary':
        return `
          bg-[${ColorTokens.bgTertiary}] text-[${ColorTokens.textPrimary}] 
          border border-[${ColorTokens.accentPrimary}]
          hover:bg-[${ColorTokens.overlayAccent}]
          disabled:border-gray-600 disabled:text-gray-400
        `;
      case 'tertiary':
        return `
          bg-transparent text-[${ColorTokens.textSecondary}] 
          hover:text-[${ColorTokens.textPrimary}] hover:bg-[${ColorTokens.overlayLight}]
          disabled:text-gray-600
        `;
      case 'danger':
        return `
          bg-[${ColorTokens.danger}] text-white 
          hover:bg-red-600 active:bg-red-700
          disabled:bg-gray-600 disabled:text-gray-400
        `;
      case 'success':
        return `
          bg-[${ColorTokens.success}] text-black 
          hover:bg-green-400 active:bg-green-600
          disabled:bg-gray-600 disabled:text-gray-400
        `;
      default:
        return '';
    }
  };

  const getSizeStyles = () => {
    switch (size) {
      case 'small':
        return `
          px-3 py-2 text-sm min-h-[36px]
          ${TypographyTokens.scale.bodySmall.size}
        `;
      case 'medium':
        return `
          px-4 py-3 text-base min-h-[44px]
          ${TypographyTokens.scale.bodyMedium.size}
        `;
      case 'large':
        return `
          px-6 py-4 text-lg min-h-[52px]
          ${TypographyTokens.scale.bodyLarge.size}
        `;
      default:
        return '';
    }
  };

  const baseStyles = `
    inline-flex items-center justify-center
    font-semibold rounded-lg
    transition-all duration-[${AnimationTokens.durations.small}]
    ease-[${AnimationTokens.easings.standard}]
    focus:outline-none focus:ring-2 focus:ring-[${ColorTokens.accentPrimary}] focus:ring-offset-2
    focus:ring-offset-[${ColorTokens.bgPrimary}]
    disabled:cursor-not-allowed disabled:opacity-50
    ${fullWidth ? 'w-full' : ''}
    ${getVariantStyles()}
    ${getSizeStyles()}
  `;

  return (
    <button
      className={`${baseStyles} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading && (
        <div className="animate-spin w-4 h-4 border-2 border-current border-t-transparent rounded-full mr-2" />
      )}
      {icon && !loading && (
        <span className="mr-2">{icon}</span>
      )}
      {children}
    </button>
  );
};

export default Button;