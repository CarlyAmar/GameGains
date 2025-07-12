import React, { useState } from 'react';
import { X, Shield, Eye, Check } from 'lucide-react';
import { gameService } from '../services/GameService';

interface ProvablyFairModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId?: string;
  serverSeedHash?: string;
  clientSeed?: string;
  nonce?: number;
}

const ProvablyFairModal: React.FC<ProvablyFairModalProps> = ({
  isOpen,
  onClose,
  sessionId,
  serverSeedHash,
  clientSeed,
  nonce
}) => {
  const [verificationResult, setVerificationResult] = useState<boolean | null>(null);
  const [serverSeed, setServerSeed] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  if (!isOpen) return null;

  const handleVerify = async () => {
    if (!sessionId || !serverSeed) return;
    
    setIsVerifying(true);
    try {
      const result = await gameService.verifyResult(sessionId, serverSeed);
      setVerificationResult(result);
    } catch (error) {
      setVerificationResult(false);
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-75">
      <div className="bg-gray-900 rounded-xl p-6 max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-2">
            <Shield className="w-6 h-6 text-[#FFD300]" />
            <h2 className="text-xl font-bold text-[#FFD300]">Provably Fair Verification</h2>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="space-y-6">
          {/* Current Session Info */}
          <div className="bg-gray-800 rounded-lg p-4">
            <h3 className="text-lg font-semibold text-white mb-3">Current Session</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-400">Session ID:</span>
                <span className="text-white font-mono">{sessionId || 'N/A'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Server Seed Hash:</span>
                <span className="text-white font-mono text-xs break-all">{serverSeedHash || 'N/A'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Client Seed:</span>
                <span className="text-white font-mono">{clientSeed || 'N/A'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Nonce:</span>
                <span className="text-white font-mono">{nonce || 0}</span>
              </div>
            </div>
          </div>

          {/* How It Works */}
          <div className="bg-gray-800 rounded-lg p-4">
            <h3 className="text-lg font-semibold text-white mb-3">How Provably Fair Works</h3>
            <div className="space-y-3 text-sm text-gray-300">
              <div className="flex items-start space-x-2">
                <div className="w-6 h-6 bg-[#FFD300] rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                  <span className="text-black font-bold text-xs">1</span>
                </div>
                <p>Server generates a random seed and shares its hash with you before the game</p>
              </div>
              <div className="flex items-start space-x-2">
                <div className="w-6 h-6 bg-[#FFD300] rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                  <span className="text-black font-bold text-xs">2</span>
                </div>
                <p>You provide a client seed (or we generate one for you)</p>
              </div>
              <div className="flex items-start space-x-2">
                <div className="w-6 h-6 bg-[#FFD300] rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                  <span className="text-black font-bold text-xs">3</span>
                </div>
                <p>Game results are generated using both seeds + nonce via cryptographic hash</p>
              </div>
              <div className="flex items-start space-x-2">
                <div className="w-6 h-6 bg-[#FFD300] rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                  <span className="text-black font-bold text-xs">4</span>
                </div>
                <p>After the game, server reveals the original seed for verification</p>
              </div>
            </div>
          </div>

          {/* Verification Section */}
          <div className="bg-gray-800 rounded-lg p-4">
            <h3 className="text-lg font-semibold text-white mb-3">Verify Game Result</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Server Seed (revealed after game)
                </label>
                <input
                  type="text"
                  value={serverSeed}
                  onChange={(e) => setServerSeed(e.target.value)}
                  placeholder="Enter server seed to verify..."
                  className="w-full bg-gray-700 text-white px-3 py-2 rounded border border-gray-600 focus:border-[#FFD300] focus:outline-none font-mono text-sm"
                />
              </div>
              
              <button
                onClick={handleVerify}
                disabled={!serverSeed || isVerifying}
                className="w-full bg-[#FFD300] text-black px-4 py-2 rounded font-semibold hover:bg-[#FFA500] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
              >
                {isVerifying ? (
                  <>
                    <div className="animate-spin w-4 h-4 border-2 border-black border-t-transparent rounded-full" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4" />
                    <span>Verify Result</span>
                  </>
                )}
              </button>

              {verificationResult !== null && (
                <div className={`flex items-center space-x-2 p-3 rounded ${
                  verificationResult ? 'bg-green-900 text-green-300' : 'bg-red-900 text-red-300'
                }`}>
                  <Check className="w-5 h-5" />
                  <span className="font-semibold">
                    {verificationResult ? 'Verification Successful!' : 'Verification Failed!'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Game Algorithms */}
          <div className="bg-gray-800 rounded-lg p-4">
            <h3 className="text-lg font-semibold text-white mb-3">Game Algorithms</h3>
            <div className="space-y-2 text-xs text-gray-300 font-mono">
              <div><strong>Dice:</strong> roll = (float * 10001) / 100</div>
              <div><strong>Crash:</strong> point = Math.max(1, (2^32 / (int + 1)) * 0.99)</div>
              <div><strong>Limbo:</strong> result = Math.max(Math.floor((1e8 / (float * 1e8) * 0.99) * 100) / 100, 1)</div>
              <div><strong>Mines:</strong> Fisher-Yates shuffle with secure backend validation</div>
              <div><strong>Cards:</strong> card = CARDS[Math.floor(float * 52)]</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProvablyFairModal;