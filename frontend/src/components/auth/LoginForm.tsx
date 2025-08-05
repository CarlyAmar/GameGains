import React, { useState } from 'react';
import { Eye, EyeOff, User, Lock, LogIn } from 'lucide-react';
import { useAuth } from '../../contexts/AuthProvider';
import { ColorTokens } from '../../styles/tokens';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Card from '../ui/Card';

interface LoginFormProps {
  onSuccess?: () => void;
  onSwitchToRegister?: () => void;
}

const LoginForm: React.FC<LoginFormProps> = ({ onSuccess, onSwitchToRegister }) => {
  const { login, isAuthenticating } = useAuth();
  const [formData, setFormData] = useState({
    username: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!formData.username.trim() || !formData.password.trim()) {
      setError('Please fill in all fields');
      return;
    }

    try {
      const success = await login(formData);
      if (success) {
        setFormData({ username: '', password: '' });
        onSuccess?.();
      } else {
        setError('Invalid username or password');
      }
    } catch (error) {
      setError('Login failed. Please try again.');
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

  return (
    <Card variant="elevated" padding="large" className="w-full max-w-md mx-auto">
      <div className="space-y-6">
        {/* Header */}
        <div className="text-center">
          <div className={`
            w-16 h-16 mx-auto mb-4 
            bg-gradient-to-r from-[${ColorTokens.accentPrimary}] to-[${ColorTokens.accentSecondary}]
            rounded-full flex items-center justify-center
          `}>
            <LogIn className="w-8 h-8 text-black" />
          </div>
          <h2 className={`text-2xl font-bold text-[${ColorTokens.textPrimary}] mb-2`}>
            Welcome Back
          </h2>
          <p className={`text-[${ColorTokens.textSecondary}]`}>
            Sign in to your GameGains account
          </p>
        </div>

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
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Username */}
          <div>
            <label className={`block text-sm font-medium text-[${ColorTokens.textSecondary}] mb-2`}>
              Username
            </label>
            <div className="relative">
              <User className={`absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[${ColorTokens.textTertiary}]`} />
              <Input
                type="text"
                name="username"
                value={formData.username}
                onChange={handleChange}
                placeholder="Enter your username"
                className="pl-12"
                disabled={isAuthenticating}
                required
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <label className={`block text-sm font-medium text-[${ColorTokens.textSecondary}] mb-2`}>
              Password
            </label>
            <div className="relative">
              <Lock className={`absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[${ColorTokens.textTertiary}]`} />
              <Input
                type={showPassword ? 'text' : 'password'}
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Enter your password"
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
            size="large"
            fullWidth
            disabled={isAuthenticating}
            className="mt-6"
          >
            {isAuthenticating ? (
              <div className="flex items-center justify-center space-x-2">
                <div className="animate-spin w-5 h-5 border-2 border-black border-t-transparent rounded-full" />
                <span>Signing In...</span>
              </div>
            ) : (
              <>
                <LogIn className="w-5 h-5 mr-2" />
                Sign In
              </>
            )}
          </Button>
        </form>

        {/* Switch to Register */}
        {onSwitchToRegister && (
          <div className="text-center pt-4 border-t border-gray-700">
            <p className={`text-[${ColorTokens.textSecondary}] text-sm`}>
              Don't have an account?{' '}
              <button
                onClick={onSwitchToRegister}
                className={`
                  text-[${ColorTokens.accentPrimary}] hover:text-[${ColorTokens.accentSecondary}]
                  font-medium transition-colors
                `}
                disabled={isAuthenticating}
              >
                Create Account
              </button>
            </p>
          </div>
        )}
      </div>
    </Card>
  );
};

export default LoginForm;