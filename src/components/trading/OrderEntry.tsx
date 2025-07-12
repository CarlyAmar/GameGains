import React, { useState, useEffect } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTradingStore } from '../../stores/tradingStore';
import { useWallet } from '../../contexts/WalletContext';
import { hyperliquidService } from '../../services/HyperliquidService';

const OrderEntry: React.FC = () => {
  const { isConnected, signMessage } = useWallet();
  const {
    selectedPair,
    orderSide,
    orderType,
    orderQuantity,
    orderPrice,
    orderStopPrice,
    leverage,
    takeProfitPrice,
    stopLossPrice,
    accountInfo,
    setOrderSide,
    setOrderType,
    setOrderQuantity,
    setOrderPrice,
    setOrderStopPrice,
    setLeverage,
    setTakeProfitPrice,
    setStopLossPrice,
    resetOrderForm,
    setIsLoading,
    setError
  } = useTradingStore();

  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [estimatedFees, setEstimatedFees] = useState(0);
  const [estimatedLiquidation, setEstimatedLiquidation] = useState(0);
  const [requiredMargin, setRequiredMargin] = useState(0);

  // Calculate order estimates
  useEffect(() => {
    if (!selectedPair || !orderQuantity || !accountInfo) return;

    const quantity = parseFloat(orderQuantity);
    const price = orderType === 'market' ? selectedPair.price : parseFloat(orderPrice || '0');
    
    if (quantity > 0 && price > 0) {
      const notionalValue = quantity * price;
      const margin = notionalValue / leverage;
      const fees = notionalValue * 0.0005; // 0.05% taker fee
      
      setRequiredMargin(margin);
      setEstimatedFees(fees);
      
      // Simplified liquidation calculation
      if (orderSide === 'long') {
        setEstimatedLiquidation(price * (1 - 0.9 / leverage));
      } else {
        setEstimatedLiquidation(price * (1 + 0.9 / leverage));
      }
    }
  }, [selectedPair, orderQuantity, orderPrice, orderType, orderSide, leverage, accountInfo]);

  const handlePlaceOrder = async () => {
    if (!selectedPair || !isConnected || !orderQuantity) return;

    try {
      setIsPlacingOrder(true);
      setError(null);

      // Create order message for signing
      const orderMessage = `Place ${orderSide} order for ${orderQuantity} ${selectedPair.symbol} at ${orderType === 'market' ? 'market price' : orderPrice}`;
      
      // Sign the order
      const signature = await signMessage(orderMessage);

      // Place the order
      const result = await hyperliquidService.placeOrder(
        selectedPair.symbol,
        orderSide,
        orderType,
        parseFloat(orderQuantity),
        orderType !== 'market' ? parseFloat(orderPrice) : undefined,
        orderType === 'stop' ? parseFloat(orderStopPrice) : undefined,
        leverage,
        signature
      );

      console.log('Order placed:', result);
      resetOrderForm();
      
      // Show success message
      alert(`Order placed successfully! Order ID: ${result.orderId}`);
      
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Failed to place order');
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const adjustLeverage = (delta: number) => {
    const newLeverage = Math.max(1, Math.min(50, leverage + delta));
    setLeverage(newLeverage);
  };

  const setPercentageQuantity = (percentage: number) => {
    if (!accountInfo || !selectedPair) return;
    
    const availableBalance = accountInfo.availableBalance;
    const price = orderType === 'market' ? selectedPair.price : parseFloat(orderPrice || '0');
    
    if (price > 0) {
      const maxQuantity = (availableBalance * leverage * percentage / 100) / price;
      setOrderQuantity(maxQuantity.toFixed(4));
    }
  };

  if (!selectedPair) {
    return (
      <div className="bg-gray-900 rounded-lg border border-gray-700 p-4">
        <div className="text-center text-gray-400">
          Select a trading pair to start trading
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-900 rounded-lg border border-gray-700">
      {/* Header */}
      <div className="p-4 border-b border-gray-700">
        <h3 className="text-lg font-bold text-white">Place Order</h3>
      </div>

      <div className="p-4 space-y-4">
        {/* Order Side */}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => setOrderSide('buy')}
            className={`py-2 px-4 rounded font-semibold transition-colors ${
              orderSide === 'buy'
                ? 'bg-green-600 text-white'
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            Buy / Long
          </button>
          <button
            onClick={() => setOrderSide('sell')}
            className={`py-2 px-4 rounded font-semibold transition-colors ${
              orderSide === 'sell'
                ? 'bg-red-600 text-white'
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            Sell / Short
          </button>
        </div>

        {/* Order Type */}
        <div className="grid grid-cols-3 gap-1">
          {['market', 'limit', 'stop'].map((type) => (
            <button
              key={type}
              onClick={() => setOrderType(type as any)}
              className={`py-1 px-2 rounded text-sm font-medium transition-colors ${
                orderType === type
                  ? 'bg-[#FFD300] text-black'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
            >
              {type.charAt(0).toUpperCase() + type.slice(1)}
            </button>
          ))}
        </div>

        {/* Leverage */}
        <div>
          <label className="block text-sm font-medium text-gray-400 mb-2">
            Leverage: {leverage}x
          </label>
          <div className="flex items-center space-x-2">
            <button
              onClick={() => adjustLeverage(-1)}
              className="w-8 h-8 bg-gray-700 rounded flex items-center justify-center hover:bg-gray-600 transition-colors"
            >
              <Minus className="w-4 h-4" />
            </button>
            <input
              type="range"
              min="1"
              max="50"
              value={leverage}
              onChange={(e) => setLeverage(parseInt(e.target.value))}
              className="flex-1 h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer slider"
            />
            <button
              onClick={() => adjustLeverage(1)}
              className="w-8 h-8 bg-gray-700 rounded flex items-center justify-center hover:bg-gray-600 transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Price (for limit/stop orders) */}
        {orderType !== 'market' && (
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">
              {orderType === 'limit' ? 'Limit Price' : 'Stop Price'}
            </label>
            <input
              type="number"
              value={orderType === 'limit' ? orderPrice : orderStopPrice}
              onChange={(e) => orderType === 'limit' ? setOrderPrice(e.target.value) : setOrderStopPrice(e.target.value)}
              placeholder={`Enter ${orderType} price`}
              className="w-full bg-gray-800 text-white px-3 py-2 rounded border border-gray-600 focus:border-[#FFD300] focus:outline-none"
            />
          </div>
        )}

        {/* Quantity */}
        <div>
          <label className="block text-sm font-medium text-gray-400 mb-1">
            Quantity ({selectedPair.baseAsset})
          </label>
          <input
            type="number"
            value={orderQuantity}
            onChange={(e) => setOrderQuantity(e.target.value)}
            placeholder="Enter quantity"
            className="w-full bg-gray-800 text-white px-3 py-2 rounded border border-gray-600 focus:border-[#FFD300] focus:outline-none mb-2"
          />
          
          {/* Percentage buttons */}
          <div className="grid grid-cols-4 gap-1">
            {[25, 50, 75, 100].map((percentage) => (
              <button
                key={percentage}
                onClick={() => setPercentageQuantity(percentage)}
                className="py-1 px-2 bg-gray-700 text-gray-300 rounded text-xs hover:bg-gray-600 transition-colors"
              >
                {percentage}%
              </button>
            ))}
          </div>
        </div>

        {/* Advanced Options */}
        <div className="space-y-2">
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">
              Take Profit (Optional)
            </label>
            <input
              type="number"
              value={takeProfitPrice}
              onChange={(e) => setTakeProfitPrice(e.target.value)}
              placeholder="Take profit price"
              className="w-full bg-gray-800 text-white px-3 py-2 rounded border border-gray-600 focus:border-[#FFD300] focus:outline-none"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">
              Stop Loss (Optional)
            </label>
            <input
              type="number"
              value={stopLossPrice}
              onChange={(e) => setStopLossPrice(e.target.value)}
              placeholder="Stop loss price"
              className="w-full bg-gray-800 text-white px-3 py-2 rounded border border-gray-600 focus:border-[#FFD300] focus:outline-none"
            />
          </div>
        </div>

        {/* Order Summary */}
        {orderQuantity && (
          <div className="bg-gray-800 rounded-lg p-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-400">Required Margin:</span>
              <span className="text-white">${requiredMargin.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Est. Fees:</span>
              <span className="text-white">${estimatedFees.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Est. Liquidation:</span>
              <span className="text-red-400">${estimatedLiquidation.toFixed(2)}</span>
            </div>
          </div>
        )}

        {/* Place Order Button */}
        <button
          onClick={handlePlaceOrder}
          disabled={!isConnected || !orderQuantity || isPlacingOrder}
          className={`w-full py-3 px-4 rounded font-semibold transition-colors ${
            orderSide === 'buy'
              ? 'bg-green-600 hover:bg-green-700 text-white'
              : 'bg-red-600 hover:bg-red-700 text-white'
          } disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          {isPlacingOrder ? (
            <div className="flex items-center justify-center space-x-2">
              <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
              <span>Placing Order...</span>
            </div>
          ) : !isConnected ? (
            'Connect Wallet'
          ) : (
            `${orderSide === 'buy' ? 'Buy' : 'Sell'} ${selectedPair.baseAsset}`
          )}
        </button>
      </div>
    </div>
  );
};

export default OrderEntry;