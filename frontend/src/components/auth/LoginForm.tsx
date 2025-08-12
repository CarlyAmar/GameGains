import React, { useState } from 'react';
import { Eye, EyeOff, User, Lock, LogIn } from 'lucide-react';
import { useUnifiedAuth } from '../../contexts/UnifiedAuthProvider';
import { ColorTokens } from '../../styles/tokens';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Card from '../ui/Card';

interface LoginFormProps {
  onSuccess?: () => void;
  onSwitchToRegister?: () => void;
  onSwitchMode?: () => void;
  mode?: 'login' | 'register';
  compact?: boolean;
}

const LoginForm: React.FC<LoginFormProps> = ({ 
  onSuccess, 
  onSwitchToRegister, 
  onSwitchMode,
  mode = 'login',
  compact = false 
}) => {
  const { login, registerUser, isAuthenticating } = useUnifiedAuth();
  const [formData, setFormData] = useState({
    username: '',
    email: mode === 'register' ? '' : undefined,
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'register') {
      if (!formData.username.trim() || !formData.email?.trim() || !formData.password.trim()) {
        setError('Please fill in all fields');
        return;
      }
    } else {
      if (!formData.username.trim() || !formData.password.trim()) {
        setError('Please fill in all fields');
        return;
      }
    }

    try {
      const success = mode === 'register' 
        ? await registerUser(formData as { username: string; email: string; password: string })
        : await login(formData as { username: string; password: string });
        
      if (success) {
        setFormData({ username: '', email: mode === 'register' ? '' : undefined, password: '' });
        onSuccess?.();
      } else {
        setError(mode === 'register' ? 'Registration failed' : 'Invalid username or password');
      }
    } catch (error) {
      setError(mode === 'register' ? 'Registration failed. Please try again.' : 'Login failed. Please try again.');
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value,
    }));
    // Clear error when user starts typing
    if (error) setError('');
  };

  // If compact mode, don't wrap in Card
  const content = (
    <div className={compact ? "space-y-3" : "space-y-6"}>
      {/* Header - only show in non-compact mode */}
      {!compact && (
        <div className="text-center">
          <div className={`
            w-16 h-16 mx-auto mb-4 
            bg-gradient-to-r from-[${ColorTokens.accentPrimary}] to-[${ColorTokens.accentSecondary}]
            rounded-full flex items-center justify-center
          `}>
            <LogIn className="w-8 h-8 text-black" />
          </div>
          <h2 className={`text-2xl font-bold text-[${ColorTokens.textPrimary}] mb-2`}>
            {mode === 'register' ? 'Create Account' : 'Welcome Back'}
          </h2>
          <p className={`text-[${ColorTokens.textSecondary}]`}>
            {mode === 'register' ? 'Create your GameGains account' : 'Sign in to your GameGains account'}
          </p>
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div className={`
          p-3 rounded-lg bg-red-500/10 border border-red-500/20
          text-red-400 text-sm text-center
        `}>
          {error}
        </div>
      )}

      {/* Form */}
      <form onSubmit={handleSubmit} className={compact ? "space-y-3" : "space-y-4"}>
        {/* Username */}
        <div>
          {!compact && (
            <label className={`block text-sm font-medium text-[${ColorTokens.textSecondary}] mb-2`}>
              Username
            </label>
          )}
          <div className="relative">
            <User className={`absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[${ColorTokens.textTertiary}]`} />
            <Input
              type="text"
              name="username"
              value={formData.username}
              onChange={handleChange}
              placeholder="Username"
              className="pl-12"
              disabled={isAuthenticating}
              required
            />
          </div>
        </div>

        {/* Email - only for register mode */}
        {mode === 'register' && (
          <div>
            {!compact && (
              <label className={`block text-sm font-medium text-[${ColorTokens.textSecondary}] mb-2`}>
                Email
              </label>
            )}
            <div className="relative">
              <User className={`absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[${ColorTokens.textTertiary}]`} />
              <Input
                type="email"
                name="email"
                value={formData.email || ''}
                onChange={handleChange}
                placeholder="Email address"
                className="pl-12"
                disabled={isAuthenticating}
                required
              />
            </div>
          </div>
        )}

        {/* Password */}
        <div>
          {!compact && (
            <label className={`block text-sm font-medium text-[${ColorTokens.textSecondary}] mb-2`}>
              Password
            </label>
          )}
          <div className="relative">
            <Lock className={`absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[${ColorTokens.textTertiary}]`} />
            <Input
              type={showPassword ? 'text' : 'password'}
              name="password"
              value={formData.password}
              onChange={handleChange}
              placeholder="Password"
              className="pl-12 pr-12"
              disabled={isAuthenticating}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className={`
                absolute right-3 top-1/2 transform -translate-y-1/2
                text-[${ColorTokens.textTertiary}] hover:text-[${ColorTokens.textSecondary}]
                transition-colors
              `}
              disabled={isAuthenticating}
            >
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Submit Button */}
        <Button
          type="submit"
          variant="primary"
          size={compact ? "medium" : "large"}
          fullWidth
          disabled={isAuthenticating}
          className={compact ? "" : "mt-6"}
        >
          {isAuthenticating ? (
            <div className="flex items-center justify-center space-x-2">
              <div className="animate-spin w-5 h-5 border-2 border-black border-t-transparent rounded-full" />
              <span>{mode === 'register' ? 'Creating Account...' : 'Signing In...'}</span>
            </div>
          ) : (
            <>
              <LogIn className="w-5 h-5 mr-2" />
              {mode === 'register' ? 'Create Account' : 'Sign In'}
            </>
          )}
        </Button>
      </form>

      {/* Switch Mode */}
      {(onSwitchToRegister || onSwitchMode) && (
        <div className={`text-center ${compact ? 'pt-2' : 'pt-4 border-t border-gray-700'}`}>
          <p className={`text-[${ColorTokens.textSecondary}] text-sm`}>
            {mode === 'register' ? 'Already have an account?' : "Don't have an account?"}{' '}
            <button
              onClick={onSwitchMode || onSwitchToRegister}
              className={`
                text-[${ColorTokens.accentPrimary}] hover:text-[${ColorTokens.accentSecondary}]
                font-medium transition-colors
              `}
              disabled={isAuthenticating}
            >
              {mode === 'register' ? 'Sign In' : 'Create Account'}
            </button>
          </p>
        </div>
      )}
    </div>
  );

  return compact ? content : (
    <Card variant="elevated" padding="large" className="w-full max-w-md mx-auto">
      {content}
    </Card>
  );
};

export default LoginForm;