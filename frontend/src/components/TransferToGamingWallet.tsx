import React, { useState } from 'react';
import { PublicKey, Connection, SystemProgram, Transaction } from '@solana/web3.js';
import { useUnifiedAuth } from '../contexts/UnifiedAuthProvider';
import Button from './ui/Button';
import Card from './ui/Card';
import { ArrowRightLeft, Wallet, Shield } from 'lucide-react';

// Configuration constants
const NETWORK_PROPAGATION_DELAY = 3000; // 3 seconds
const BALANCE_CHECK_DELAY = 2000; // 2 seconds
const MAX_TRANSACTION_RETRIES = 3;
const MIN_FEE_BUFFER = 0.001; // SOL to leave for fees

interface TransferToGamingWalletProps {
  onSuccess?: (amount: number) => void;
  onClose?: () => void;
  isModal?: boolean;
}

const TransferToGamingWallet: React.FC<TransferToGamingWalletProps> = ({
  onSuccess,
  onClose,
  isModal = false
}) => {
  const { wallet, user, verifyTransferToGamingWallet, getGamingWalletBalance, getGamingWalletBalanceFromNetwork } = useUnifiedAuth();
  const [transferAmount, setTransferAmount] = useState(0.1);
  const [isTransferring, setIsTransferring] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const maxTransfer = Math.max(0, (wallet?.balance || 0) - MIN_FEE_BUFFER);

  const handleTransfer = async (retryCount = 0) => {
    if (!wallet?.connected || !wallet.walletAdapter || !user?.gaming_wallet) {
      setError('Wallet not connected or gaming wallet not available');
      return;
    }

    if (transferAmount <= 0 || transferAmount > maxTransfer) {
      setError(`Transfer amount must be between 0.001 and ${maxTransfer.toFixed(4)} SOL`);
      return;
    }

    setIsTransferring(true);
    setError('');
    setSuccess('');

    try {
      const rpcUrl = import.meta.env.VITE_SOLANA_NETWORK === 'local'
        ? 'http://localhost:8899'
        : 'https://api.devnet.solana.com';
      console.log(`Using RPC URL: ${rpcUrl}`);
      const connection = new Connection(rpcUrl, 'confirmed');
      
      // Create transfer transaction
      const fromPubkey = wallet.publicKey!;
      const toPubkey = new PublicKey(user.gaming_wallet);
      const lamports = Math.floor(transferAmount * 1_000_000_000); // Convert SOL to lamports

      // Check if the gaming wallet account exists
      let accountExists = false;
      try {
        const accountInfo = await connection.getAccountInfo(toPubkey);
        accountExists = accountInfo !== null;
        console.log(`Gaming wallet account exists: ${accountExists}`);
      } catch (err) {
        console.log('Could not check account info, assuming account does not exist');
      }

      const transaction = new Transaction();

      if (!accountExists) {
        // For new accounts, ensure we send enough to make account rent-exempt
        const minBalance = await connection.getMinimumBalanceForRentExemption(0);
        const actualLamports = Math.max(lamports, minBalance);

        console.log(`Creating new gaming wallet account with ${actualLamports} lamports (min: ${minBalance})`);

        transaction.add(
          SystemProgram.transfer({
            fromPubkey,
            toPubkey,
            lamports: actualLamports,
          })
        );

        // Update transfer amount if we had to increase it for rent exemption
        if (actualLamports > lamports) {
          setSuccess(`Creating gaming wallet account (minimum ${(actualLamports / 1_000_000_000).toFixed(6)} SOL required)...`);
        } else {
          setSuccess('Creating gaming wallet account...');
        }
      } else {
        // Account exists, normal transfer
        console.log(`Transferring ${lamports} lamports to existing gaming wallet`);
        transaction.add(
          SystemProgram.transfer({
            fromPubkey,
            toPubkey,
            lamports,
          })
        );
      }

      // Get recent blockhash with proper commitment
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
      transaction.recentBlockhash = blockhash;
      transaction.feePayer = fromPubkey;

      // Sign and send transaction
      setSuccess('Signing transaction...');
      const signedTransaction = await wallet.walletAdapter.signTransaction(transaction);

      setSuccess('Sending transaction...');
      console.log(`Sending transaction for ${accountExists ? 'existing' : 'new'} account`);

      const signature = await connection.sendRawTransaction(signedTransaction.serialize(), {
        skipPreflight: !accountExists,
        preflightCommitment: 'confirmed',
        maxRetries: MAX_TRANSACTION_RETRIES,
      });

      // Wait for confirmation with a more generous timeout
      setSuccess('Transaction sent. Waiting for confirmation...');

      try {
        // Use a simpler confirmation strategy
        await connection.confirmTransaction({
          signature,
          blockhash,
          lastValidBlockHeight,
        }, 'confirmed');
        console.log('Transaction confirmed successfully');
      } catch (confirmError: any) {
        console.log('Confirmation error, verifying transaction status:', confirmError.message);

        // Check both transaction status and balance as fallback
        setSuccess('Verifying transaction status...');
        await new Promise(resolve => setTimeout(resolve, NETWORK_PROPAGATION_DELAY));

        try {
          // First, check if the transaction was actually processed
          const txStatus = await connection.getSignatureStatus(signature);
          console.log('Transaction status:', txStatus.value);

          if (txStatus.value?.confirmationStatus) {
            // Transaction was processed, check if it succeeded
            if (txStatus.value.err) {
              throw new Error(`Transaction failed: ${JSON.stringify(txStatus.value.err)}`);
            }
            console.log('Transaction confirmed with status:', txStatus.value.confirmationStatus);
            setSuccess('Transaction verified! Continuing...');
          } else {
            // Transaction status unknown, check balance as final fallback
            const newBalance = await connection.getBalance(toPubkey);
            console.log(`Gaming wallet balance after transaction: ${newBalance} lamports`);

            if (newBalance > 0) {
              console.log('Gaming wallet has balance, assuming transaction succeeded');
              setSuccess('Transaction appears to have succeeded! Continuing...');
            } else {
              throw new Error('Transaction status unclear and gaming wallet has no balance. Please try again.');
            }
          }
        } catch (statusError) {
          console.error('Could not verify transaction:', statusError);
          throw new Error('Unable to verify transaction success. Please check your gaming wallet balance manually.');
        }
      }

      // Verify the transfer with backend
      const verified = await verifyTransferToGamingWallet(signature, transferAmount);

      if (verified) {
        setSuccess(`Transfer verified! Fetching updated balance from network...`);
        
        // Wait a moment for the Solana network to propagate the balance change
        await new Promise(resolve => setTimeout(resolve, BALANCE_CHECK_DELAY));
        
        // Double-check by getting balance directly from network
        const networkBalance = await getGamingWalletBalanceFromNetwork();
        
        if (networkBalance !== null) {
          setSuccess(`Successfully transferred ${transferAmount} SOL to gaming wallet! New balance: ${networkBalance.toFixed(4)} SOL`);
        } else {
          setSuccess(`Transfer verified! Please refresh to see updated balance.`);
          // Fallback to backend balance if network fetch fails
          await getGamingWalletBalance();
        }
        
        if (onSuccess) {
          onSuccess(transferAmount);
        }
      } else {
        setError('Transfer sent but verification failed. Please contact support.');
      }

    } catch (err: any) {
      console.error('Transfer error:', err);
      
      // Handle specific Solana transaction errors
      if (err.name === 'SendTransactionError') {
        try {
          const logs = err.getLogs?.() || [];
          console.error('Transaction logs:', logs);
          
          if (err.message.includes('Blockhash not found')) {
            if (retryCount < 2) {
              console.log(`Retrying transaction due to stale blockhash (attempt ${retryCount + 1})`);
              setSuccess(`Retrying transaction (attempt ${retryCount + 1})`);
              setTimeout(() => handleTransfer(retryCount + 1), 1000);
              return;
            } else {
              setError('Transaction failed due to network congestion after retries. Please try again later.');
            }
          } else if (err.message.includes('insufficient')) {
            setError('Insufficient balance for transaction including fees.');
          } else if (err.message.includes('Attempt to debit an account but found no record of a prior credit')) {
            setError('Gaming wallet account does not exist on-chain. This should have been handled automatically. Please try again.');
          } else {
            setError(`Transaction failed: ${err.message}`);
          }
        } catch (logError) {
          console.error('Error getting transaction logs:', logError);
          setError('Transaction failed. Please check your connection and try again.');
        }
      } else if (err.message?.includes('User rejected')) {
        setError('Transaction was cancelled by user.');
      } else if (err.message?.includes('Wallet not connected')) {
        setError('Please connect your wallet and try again.');
      } else {
        setError(err.message || 'Transfer failed. Please try again.');
      }
    } finally {
      setIsTransferring(false);
    }
  };

  const content = (
    <div className="space-y-6">
      {/* Header */}
      <div className="text-center">
        <div className="flex items-center justify-center mb-4">
          <ArrowRightLeft className="w-8 h-8 text-yellow-400" />
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">Transfer to Gaming Wallet</h2>
        <p className="text-gray-400">
          Move SOL from your personal wallet to your secure gaming wallet for playing games.
        </p>
      </div>

      {/* Wallet Info */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-gray-800 rounded-lg p-4">
          <div className="flex items-center space-x-2 mb-2">
            <Wallet className="w-4 h-4 text-green-400" />
            <span className="text-sm font-medium text-gray-300">Personal Wallet</span>
          </div>
          <div className="text-lg font-bold text-green-400">
            {wallet?.balance?.toFixed(4) || '0.0000'} SOL
          </div>
          <div className="text-xs text-gray-500 truncate">
            {wallet?.publicKey?.toString()}
          </div>
        </div>

        <div className="bg-gray-800 rounded-lg p-4">
          <div className="flex items-center space-x-2 mb-2">
            <Shield className="w-4 h-4 text-yellow-400" />
            <span className="text-sm font-medium text-gray-300">Gaming Wallet</span>
          </div>
          <div className="text-lg font-bold text-yellow-400">
            {user?.gaming_balance?.toFixed(4) || '0.0000'} SOL
          </div>
          <div className="text-xs text-gray-500 truncate">
            {user?.gaming_wallet}
          </div>
        </div>
      </div>

      {/* Transfer Amount */}
      <div className="space-y-4">
        <label className="block text-sm font-medium text-gray-300">
          Transfer Amount
        </label>
        <div className="flex items-center space-x-2">
          <input
            type="number"
            value={transferAmount}
            onChange={(e) => setTransferAmount(parseFloat(e.target.value) || 0)}
            step="0.001"
            min="0.001"
            max={maxTransfer}
            disabled={isTransferring}
            className="flex-1 px-4 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white focus:border-yellow-400 focus:outline-none disabled:opacity-50"
            placeholder="Enter amount in SOL"
          />
          <span className="text-gray-400 font-medium">SOL</span>
        </div>
        
        {/* Quick Amount Buttons */}
        <div className="flex gap-2">
          {[0.1, 0.5, 1.0].map(amount => (
            <button
              key={amount}
              onClick={() => setTransferAmount(amount)}
              disabled={isTransferring || amount > maxTransfer}
              className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {amount} SOL
            </button>
          ))}
          <button
            onClick={() => setTransferAmount(maxTransfer)}
            disabled={isTransferring || maxTransfer <= 0}
            className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Max ({maxTransfer.toFixed(3)})
          </button>
        </div>

        <p className="text-xs text-gray-500">
          Maximum transfer: {maxTransfer.toFixed(4)} SOL (leaving 0.001 SOL for transaction fees)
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
          onClick={() => handleTransfer()}
          disabled={isTransferring || !wallet?.connected || transferAmount <= 0 || transferAmount > maxTransfer}
          className="flex-1"
          icon={<ArrowRightLeft className="w-4 h-4" />}
        >
          {isTransferring ? 'Transferring...' : `Transfer ${transferAmount} SOL`}
        </Button>
        
        {isModal && onClose && (
          <Button
            onClick={onClose}
            disabled={isTransferring}
            variant="primary"
            className="px-6"
          >
            Cancel
          </Button>
        )}
      </div>

      {/* Info */}
      <div className="bg-blue-900/20 border border-blue-500/50 rounded-lg p-3">
        <p className="text-blue-400 text-xs">
          <strong>Security:</strong> Your gaming wallet is controlled by GameGains for secure gameplay. 
          You can withdraw funds back to your personal wallet at any time.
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

export default TransferToGamingWallet;
