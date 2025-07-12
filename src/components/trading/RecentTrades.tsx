import React, { useEffect } from 'react';
import { useTradingStore } from '../../stores/tradingStore';
import { hyperliquidService } from '../../services/HyperliquidService';

const RecentTrades: React.FC = () => {
  const { selectedPair, recentTrades, setRecentTrades } = useTradingStore();

  useEffect(() => {
    if (!selectedPair) return;

    const loadRecentTrades = async () => {
      try {
        const trades = await hyperliquidService.getRecentTrades(selectedPair.symbol);
        setRecentTrades(trades);
      } catch (error) {
        console.error('Failed to load recent trades:', error);
      }
    };

    loadRecentTrades();

    // Subscribe to real-time trade updates
    hyperliquidService.subscribe(`trades.${selectedPair.symbol}`, (newTrade) => {
      setRecentTrades([newTrade, ...recentTrades.slice(0, 49)]);
    });

    // Refresh every 2 seconds
    const interval = setInterval(loadRecentTrades, 2000);

    return () => {
      clearInterval(interval);
      hyperliquidService.unsubscribe(`trades.${selectedPair.symbol}`);
    };
  }, [selectedPair]);

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  return (
    <div className="bg-gray-900 rounded-lg border border-gray-700">
      {/* Header */}
      <div className="p-4 border-b border-gray-700">
        <h3 className="text-lg font-bold text-white mb-2">Recent Trades</h3>
        <div className="flex justify-between text-xs text-gray-400">
          <span>Time</span>
          <span>Price</span>
          <span>Size</span>
        </div>
      </div>

      {/* Trades List */}
      <div className="max-h-96 overflow-y-auto">
        {recentTrades.length === 0 ? (
          <div className="p-4 text-center text-gray-400">
            <div className="animate-pulse">Loading trades...</div>
          </div>
        ) : (
          <div className="p-2">
            {recentTrades.map((trade, index) => (
              <div
                key={trade.id}
                className={`flex justify-between items-center py-1 px-2 text-xs hover:bg-gray-800 transition-colors ${
                  index === 0 ? 'bg-gray-800 bg-opacity-50' : ''
                }`}
              >
                <span className="text-gray-400 font-mono w-16">
                  {formatTime(trade.timestamp)}
                </span>
                <span className={`font-mono font-semibold ${
                  trade.side === 'buy' ? 'text-green-400' : 'text-red-400'
                }`}>
                  {trade.price.toFixed(2)}
                </span>
                <span className="text-white font-mono text-right w-20">
                  {trade.quantity.toFixed(4)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Summary */}
      {recentTrades.length > 0 && (
        <div className="p-4 border-t border-gray-700">
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-gray-400">Last Price:</span>
              <span className={`ml-2 font-mono font-semibold ${
                recentTrades[0].side === 'buy' ? 'text-green-400' : 'text-red-400'
              }`}>
                {recentTrades[0].price.toFixed(2)}
              </span>
            </div>
            <div>
              <span className="text-gray-400">24h Volume:</span>
              <span className="ml-2 text-white font-semibold">
                {recentTrades.reduce((sum, trade) => sum + trade.quantity, 0).toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RecentTrades;