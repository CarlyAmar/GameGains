import React, { useState } from 'react';
import { Eye, EyeOff, User, Mail, Lock, UserPlus } from 'lucide-react';
import { useUnifiedAuth } from '../../contexts/UnifiedAuthProvider';
import { ColorTokens } from '../../styles/tokens';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Card from '../ui/Card';

interface RegisterFormProps {
  onSuccess?: () => void;
  onSwitchToLogin?: () => void;
}

const RegisterForm: React.FC<RegisterFormProps> = ({ onSuccess, onSwitchToLogin }) => {
  const { registerUser, isAuthenticating } = useUnifiedAuth();
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');

  const validateForm = () => {
    if (!formData.username.trim()) {
      return 'Username is required';
    }
    if (formData.username.length < 3) {
      return 'Username must be at least 3 characters';
    }
    if (!formData.email.trim()) {
      return 'Email is required';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      return 'Please enter a valid email address';
    }
    if (!formData.password) {
      return 'Password is required';
    }
    if (formData.password.length < 8) {
      return 'Password must be at least 8 characters';
    }
    if (formData.password !== formData.confirmPassword) {
      return 'Passwords do not match';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    try {
      const success = await registerUser({
        username: formData.username,
        email: formData.email,
        password: formData.password,
      });

      if (success) {
        setFormData({
          username: '',
          email: '',
          password: '',
          confirmPassword: '',
        });
        onSuccess?.();
      } else {
        setError('Registration failed. Please try again.');
      }
    } catch (error) {
      setError('Registration failed. Please try again.');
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
            <UserPlus className="w-8 h-8 text-black" />
          </div>
          <h2 className={`text-2xl font-bold text-[${ColorTokens.textPrimary}] mb-2`}>
            Create Account
          </h2>
          <p className={`text-[${ColorTokens.textSecondary}]`}>
            Join GameGains and start playing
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
                placeholder="Choose a username"
                className="pl-12 text-black"
                disabled={isAuthenticating}
                required
              />
            </div>
            <p className={`text-xs text-[${ColorTokens.textTertiary}] mt-1`}>
              At least 3 characters
            </p>
          </div>

          {/* Email */}
          <div>
            <label className={`block text-sm font-medium text-[${ColorTokens.textSecondary}] mb-2`}>
              Email
            </label>
            <div className="relative">
              <Mail className={`absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[${ColorTokens.textTertiary}]`} />
              <Input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="Enter your email"
                className="pl-12 text-black"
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
                placeholder="Create a password"
                className="pl-12 pr-12 text-black"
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
            <p className={`text-xs text-[${ColorTokens.textTertiary}] mt-1`}>
              At least 8 characters
            </p>
          </div>

          {/* Confirm Password */}
          <div>
            <label className={`block text-sm font-medium text-[${ColorTokens.textSecondary}] mb-2`}>
              Confirm Password
            </label>
            <div className="relative">
              <Lock className={`absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[${ColorTokens.textTertiary}]`} />
              <Input
                type={showConfirmPassword ? 'text' : 'password'}
                name="confirmPassword"
                value={formData.confirmPassword}
                onChange={handleChange}
                placeholder="Confirm your password"
                className="pl-12 pr-12 text-black"
                disabled={isAuthenticating}
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className={`
                  absolute right-3 top-1/2 transform -translate-y-1/2
                  text-[${ColorTokens.textTertiary}] hover:text-[${ColorTokens.textSecondary}]
                  transition-colors
                `}
                disabled={isAuthenticating}
              >
                {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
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
                <span>Creating Account...</span>
              </div>
            ) : (
              <>
                <UserPlus className="w-5 h-5 mr-2" />
                Create Account
              </>
            )}
          </Button>
        </form>

        {/* Switch to Login */}
        {onSwitchToLogin && (
          <div className="text-center pt-4 border-t border-gray-700">
            <p className={`text-[${ColorTokens.textSecondary}] text-sm`}>
              Already have an account?{' '}
              <button
                onClick={onSwitchToLogin}
                className={`
                  text-[${ColorTokens.accentPrimary}] hover:text-[${ColorTokens.accentSecondary}]
                  font-medium transition-colors
                `}
                disabled={isAuthenticating}
              >
                Sign In
              </button>
            </p>
          </div>
        )}
      </div>
    </Card>
  );
};

export default RegisterForm;
