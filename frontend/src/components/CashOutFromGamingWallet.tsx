import React, { useState } from 'react';
import { useUnifiedAuth } from '../contexts/UnifiedAuthProvider';
import Button from './ui/Button';
import Card from './ui/Card';
import { ArrowDownLeft, Wallet, User } from 'lucide-react';

interface CashOutFromGamingWalletProps {
  onSuccess?: (amount: number) => void;
  onClose?: () => void;
  isModal?: boolean;
}

const CashOutFromGamingWallet: React.FC<CashOutFromGamingWalletProps> = ({
  onSuccess,
  onClose,
  isModal = false
}) => {
  const { wallet, user, cashOutFromGamingWallet, gamingWalletError, isLoadingGamingWallet, clearGamingWalletError } = useUnifiedAuth();
  const [cashOutAmount, setCashOutAmount] = useState(0.1);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const maxCashOut = Math.max(0, (user?.gaming_balance || 0) - 0.001); // Leave 0.001 SOL for fees

  const handleCashOut = async () => {
    if (!user?.gaming_wallet) {
      setError('Gaming wallet not available');
      return;
    }

    if (cashOutAmount <= 0 || cashOutAmount > maxCashOut) {
      setError(`Cash out amount must be between 0.001 and ${maxCashOut.toFixed(4)} SOL`);
      return;
    }

    setError('');
    setSuccess('');
    clearGamingWalletError(); // Clear any previous gaming wallet errors

    try {
      setSuccess('Initiating cash out transaction...');

      // Determine destination wallet
      const destinationWallet = wallet?.connected && wallet.publicKey ?
        wallet.publicKey.toString() : undefined;

      // Use the context method which handles authentication properly
      const success = await cashOutFromGamingWallet(cashOutAmount, destinationWallet);

      if (success) {
        setSuccess(`Successfully cashed out ${cashOutAmount} SOL to your ${wallet?.connected ? 'connected' : 'linked'} wallet!`);

        console.log('✅ Cash out successful');

        if (onSuccess) {
          onSuccess(cashOutAmount);
        }
      } else {
        // Error will be set in gamingWalletError by the context
        setError(gamingWalletError || 'Cash out failed');
      }
    } catch (err: unknown) {
      console.error('Cash out error:', err);
      setError('Cash out failed. Please try again.');
    }
  };

  const content = (
    <div className="space-y-6">
      {/* Header */}
      <div className="text-center">
        <div className="flex items-center justify-center mb-4">
          <ArrowDownLeft className="w-8 h-8 text-green-400" />
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">Cash Out to Personal Wallet</h2>
        <p className="text-gray-400">
          Transfer SOL from your gaming wallet to your connected personal wallet.
        </p>
      </div>

      {/* Wallet Info */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-gray-800 rounded-lg p-4">
          <div className="flex items-center space-x-2 mb-2">
            <Wallet className="w-4 h-4 text-yellow-400" />
            <span className="text-sm font-medium text-gray-300">Gaming Wallet</span>
          </div>
          <div className="text-lg font-bold text-yellow-400">
            {user?.gaming_balance?.toFixed(4) || '0.0000'} SOL
          </div>
          <div className="text-xs text-gray-500 truncate">
            {user?.gaming_wallet}
          </div>
        </div>

        <div className="bg-gray-800 rounded-lg p-4">
          <div className="flex items-center space-x-2 mb-2">
            <User className="w-4 h-4 text-green-400" />
            <span className="text-sm font-medium text-gray-300">Personal Wallet</span>
          </div>
          <div className="text-lg font-bold text-green-400">
            {wallet?.balance?.toFixed(4) || '0.0000'} SOL
          </div>
          <div className="text-xs text-gray-500 truncate">
            {wallet?.publicKey?.toString()}
          </div>
        </div>
      </div>

      {/* Cash Out Amount */}
      <div className="space-y-4">
        <label className="block text-sm font-medium text-gray-300">
          Cash Out Amount
        </label>
        <div className="flex items-center space-x-2">
          <input
            type="number"
            value={cashOutAmount}
            onChange={(e) => setCashOutAmount(parseFloat(e.target.value) || 0)}
            step="0.001"
            min="0.001"
            max={maxCashOut}
            disabled={isLoadingGamingWallet}
            className="flex-1 px-4 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white focus:border-green-400 focus:outline-none disabled:opacity-50"
            placeholder="Enter amount in SOL"
          />
          <span className="text-gray-400 font-medium">SOL</span>
        </div>

        {/* Quick Amount Buttons */}
        <div className="flex gap-2">
          {[0.1, 0.5, 1.0].map(amount => (
            <button
              key={amount}
              onClick={() => setCashOutAmount(amount)}
              disabled={isLoadingGamingWallet || amount > maxCashOut}
              className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {amount} SOL
            </button>
          ))}
          <button
            onClick={() => setCashOutAmount(maxCashOut)}
            disabled={isLoadingGamingWallet || maxCashOut <= 0}
            className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Max ({maxCashOut.toFixed(3)})
          </button>
        </div>

        <p className="text-xs text-gray-500">
          Maximum cash out: {maxCashOut.toFixed(4)} SOL
        </p>
      </div>

      {/* Error/Success Messages */}
      {error && (
        <div className="bg-red-900/50 border border-red-500 rounded-lg p-3">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      {success && (
        <div className="bg-green-900/50 border border-green-500 rounded-lg p-3">
          <p className="text-green-400 text-sm">{success}</p>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex space-x-4">
        <Button
          onClick={handleCashOut}
          disabled={isLoadingGamingWallet || cashOutAmount <= 0 || cashOutAmount > maxCashOut}
          className="flex-1"
          icon={<ArrowDownLeft className="w-4 h-4" />}
        >
          {isLoadingGamingWallet ? 'Processing...' : `Cash Out ${cashOutAmount} SOL`}
        </Button>

        {isModal && onClose && (
          <Button
            onClick={onClose}
            disabled={isLoadingGamingWallet}
            variant="secondary"
            className="px-6"
          >
            Cancel
          </Button>
        )}
      </div>

      {/* Info */}
      <div className="bg-blue-900/20 border border-blue-500/50 rounded-lg p-3">
        <p className="text-blue-400 text-xs">
          <strong>Info:</strong> Cash out will transfer SOL from your gaming wallet to your {wallet?.connected ? 'connected personal wallet' : 'linked wallet address'}.
          This transaction is processed on the Solana blockchain and may take a few moments to confirm.
        </p>
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
        <Card className="w-full max-w-lg max-h-screen overflow-y-auto">
          <div className="p-6">
            {content}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <Card className="p-6">
      {content}
    </Card>
  );
};

export default CashOutFromGamingWallet;