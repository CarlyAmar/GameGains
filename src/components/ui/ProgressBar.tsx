import React from 'react';
import { ColorTokens, AnimationTokens } from '../../styles/tokens';

interface ProgressBarProps {
  value: number;
  max?: number;
  variant?: 'default' | 'success' | 'warning' | 'danger';
  size?: 'small' | 'medium' | 'large';
  showLabel?: boolean;
  label?: string;
  animated?: boolean;
  className?: string;
}

const ProgressBar: React.FC<ProgressBarProps> = ({
  value,
  max = 100,
  variant = 'default',
  size = 'medium',
  showLabel = false,
  label,
  animated = true,
  className = ''
}) => {
  const percentage = Math.min(Math.max((value / max) * 100, 0), 100);

  const getVariantStyles = () => {
    switch (variant) {
      case 'success':
        return `bg-[${ColorTokens.success}]`;
      case 'warning':
        return `bg-[${ColorTokens.warning}]`;
      case 'danger':
        return `bg-[${ColorTokens.danger}]`;
      default:
        return `bg-[${ColorTokens.accentPrimary}]`;
    }
  };

  const getSizeStyles = () => {
    switch (size) {
      case 'small':
        return 'h-2';
      case 'medium':
        return 'h-3';
      case 'large':
        return 'h-4';
      default:
        return 'h-3';
    }
  };

  return (
    <div className={`w-full ${className}`}>
      {(showLabel || label) && (
        <div className="flex justify-between items-center mb-2">
          {label && (
            <span className={`text-sm text-[${ColorTokens.textSecondary}]`}>
              {label}
            </span>
          )}
          {showLabel && (
            <span className={`text-sm font-medium text-[${ColorTokens.textPrimary}]`}>
              {Math.round(percentage)}%
            </span>
          )}
        </div>
      )}
      
      <div className={`
        w-full bg-[${ColorTokens.bgTertiary}] rounded-full overflow-hidden
        ${getSizeStyles()}
      `}>
        <div
          className={`
            h-full rounded-full
            transition-all duration-[${AnimationTokens.durations.medium}]
            ease-[${AnimationTokens.easings.decelerate}]
            ${getVariantStyles()}
            ${animated ? 'animate-pulse' : ''}
          `}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
};

export default ProgressBar;