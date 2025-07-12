import React, { useEffect } from 'react';
import { useWallet } from '../contexts/WalletContext';
import { useTradingStore } from '../stores/tradingStore';
import { hyperliquidService } from '../services/HyperliquidService';
import TradingPairs from '../components/trading/TradingPairs';
import TradingChart from '../components/trading/TradingChart';
import OrderBook from '../components/trading/OrderBook';
import RecentTrades from '../components/trading/RecentTrades';
import OrderEntry from '../components/trading/OrderEntry';

const TradingPage: React.FC = () => {
  const { isConnected, address, signMessage } = useWallet();
  const { 
    isConnected: tradingConnected, 
    setIsConnected, 
    setAccountInfo, 
    setPositions, 
    setOrders,
    setError 
  } = useTradingStore();

  // Initialize Hyperliquid connection when wallet connects
  useEffect(() => {
    const initializeTrading = async () => {
      if (isConnected && address && !tradingConnected) {
        try {
          // Create authentication message
          const authMessage = `Authenticate trading session for ${address} at ${Date.now()}`;
          const signature = await signMessage(authMessage);
          
          // Initialize Hyperliquid service
          await hyperliquidService.initialize(address, signature);
          setIsConnected(true);
          
          // Load account data
          const [accountInfo, positions, orders] = await Promise.all([
            hyperliquidService.getAccountInfo(),
            hyperliquidService.getPositions(),
            hyperliquidService.getOrders()
          ]);
          
          setAccountInfo(accountInfo);
          setPositions(positions);
          setOrders(orders);
          
        } catch (error) {
          console.error('Failed to initialize trading:', error);
          setError(error instanceof Error ? error.message : 'Failed to connect to trading service');
        }
      }
    };

    initializeTrading();
  }, [isConnected, address, tradingConnected]);

  // Cleanup on disconnect
  useEffect(() => {
    if (!isConnected && tradingConnected) {
      hyperliquidService.disconnect();
      setIsConnected(false);
    }
  }, [isConnected, tradingConnected]);

  return (
    <div className="h-[calc(100vh-56px)] flex flex-col bg-[#0C0C0C] text-white overflow-hidden">
      {/* Trading Interface */}
      <div className="flex-1 grid grid-cols-12 gap-2 p-2 min-h-0">
        {/* Left Sidebar - Trading Pairs */}
        <div className="col-span-2">
          <TradingPairs />
        </div>

        {/* Main Content Area */}
        <div className="col-span-7 flex flex-col space-y-2">
          {/* Chart */}
          <div className="flex-1">
            <TradingChart />
          </div>
          
          {/* Bottom Tabs - Positions, Orders, Trade History */}
          <div className="h-48">
            <TradingTabs />
          </div>
        </div>

        {/* Right Sidebar */}
        <div className="col-span-3 flex flex-col space-y-2">
          {/* Order Book */}
          <div className="flex-1">
            <OrderBook />
          </div>
          
          {/* Recent Trades */}
          <div className="h-64">
            <RecentTrades />
          </div>
          
          {/* Order Entry */}
          <div>
            <OrderEntry />
          </div>
        </div>
      </div>
    </div>
  );
};

// Trading Tabs Component
const TradingTabs: React.FC = () => {
  const [activeTab, setActiveTab] = React.useState<'positions' | 'orders' | 'history'>('positions');
  const { positions, orders, accountInfo } = useTradingStore();

  const tabs = [
    { key: 'positions', label: 'Positions', count: positions.length },
    { key: 'orders', label: 'Open Orders', count: orders.length },
    { key: 'history', label: 'Trade History', count: 0 }
  ];

  return (
    <div className="bg-gray-900 rounded-lg border border-gray-700 h-full flex flex-col">
      {/* Tab Headers */}
      <div className="flex border-b border-gray-700">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.key
                ? 'text-[#FFD300] border-b-2 border-[#FFD300]'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            {tab.label}
            {tab.count > 0 && (
              <span className="ml-2 bg-gray-700 text-xs px-2 py-0.5 rounded">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'positions' && (
          <div className="space-y-2">
            {positions.length === 0 ? (
              <div className="text-center text-gray-400 py-8">
                No open positions
              </div>
            ) : (
              positions.map((position, index) => (
                <div key={index} className="bg-gray-800 rounded-lg p-3">
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <div className="font-semibold text-white">{position.symbol}</div>
                      <div className={`text-sm font-medium ${
                        position.side === 'long' ? 'text-green-400' : 'text-red-400'
                      }`}>
                        {position.side.toUpperCase()} {position.size}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`font-semibold ${
                        position.pnl >= 0 ? 'text-green-400' : 'text-red-400'
                      }`}>
                        {position.pnl >= 0 ? '+' : ''}${position.pnl.toFixed(2)}
                      </div>
                      <div className="text-xs text-gray-400">
                        ({position.pnlPercent >= 0 ? '+' : ''}{position.pnlPercent.toFixed(2)}%)
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs text-gray-400">
                    <div>
                      <div>Entry: ${position.entryPrice.toFixed(2)}</div>
                      <div>Mark: ${position.markPrice.toFixed(2)}</div>
                    </div>
                    <div>
                      <div>Margin: ${position.margin.toFixed(2)}</div>
                      <div>Liq: ${position.liquidationPrice.toFixed(2)}</div>
                    </div>
                    <div>
                      <div>Leverage: {position.leverage}x</div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'orders' && (
          <div className="space-y-2">
            {orders.length === 0 ? (
              <div className="text-center text-gray-400 py-8">
                No open orders
              </div>
            ) : (
              orders.map((order) => (
                <div key={order.id} className="bg-gray-800 rounded-lg p-3">
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <div className="font-semibold text-white">{order.symbol}</div>
                      <div className={`text-sm font-medium ${
                        order.side === 'buy' ? 'text-green-400' : 'text-red-400'
                      }`}>
                        {order.side.toUpperCase()} {order.quantity}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-white font-semibold">
                        ${order.price?.toFixed(2) || 'Market'}
                      </div>
                      <div className="text-xs text-gray-400 capitalize">
                        {order.type}
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-between text-xs text-gray-400">
                    <span>Filled: {order.filled}/{order.quantity}</span>
                    <span>{order.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <div className="text-center text-gray-400 py-8">
            Trade history coming soon
          </div>
        )}
      </div>
    </div>
  );
};

export default TradingPage;