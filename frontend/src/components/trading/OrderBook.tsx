import React, { useEffect, useState } from 'react';
import { useTradingStore } from '../../stores/tradingStore';
import { hyperliquidService } from '../../services/HyperliquidService';

const OrderBook: React.FC = () => {
  const { selectedPair, orderBook, setOrderBook, setOrderPrice } = useTradingStore();
  const [spread, setSpread] = useState(0);
  const [spreadPercent, setSpreadPercent] = useState(0);

  useEffect(() => {
    if (!selectedPair) return;

    const loadOrderBook = async () => {
      try {
        const book = await hyperliquidService.getOrderBook(selectedPair.symbol);
        setOrderBook(book);

        // Calculate spread
        if (book.asks.length > 0 && book.bids.length > 0) {
          const bestAsk = book.asks[0].price;
          const bestBid = book.bids[0].price;
          const spreadValue = bestAsk - bestBid;
          const spreadPercentValue = (spreadValue / bestBid) * 100;
          
          setSpread(spreadValue);
          setSpreadPercent(spreadPercentValue);
        }
      } catch (error) {
        console.error('Failed to load order book:', error);
      }
    };

    loadOrderBook();

    // Subscribe to real-time order book updates
    hyperliquidService.subscribe(`orderbook.${selectedPair.symbol}`, (data) => {
      setOrderBook(data);
    });

    // Refresh every 500ms for smooth updates
    const interval = setInterval(loadOrderBook, 500);

    return () => {
      clearInterval(interval);
      hyperliquidService.unsubscribe(`orderbook.${selectedPair.symbol}`);
    };
  }, [selectedPair]);

  const handlePriceClick = (price: number) => {
    setOrderPrice(price.toString());
  };

  const getVolumeBarWidth = (quantity: number, maxQuantity: number) => {
    return Math.max((quantity / maxQuantity) * 100, 2);
  };

  if (!orderBook) {
    return (
      <div className="bg-gray-900 rounded-lg border border-gray-700 p-4">
        <div className="animate-pulse">
          <div className="h-4 bg-gray-700 rounded mb-2"></div>
          <div className="space-y-1">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="h-3 bg-gray-800 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const maxQuantity = Math.max(
    ...orderBook.asks.map(level => level.quantity),
    ...orderBook.bids.map(level => level.quantity)
  );

  return (
    <div className="bg-gray-900 rounded-lg border border-gray-700">
      {/* Header */}
      <div className="p-4 border-b border-gray-700">
        <h3 className="text-lg font-bold text-white mb-2">Order Book</h3>
        <div className="flex justify-between text-xs text-gray-400">
          <span>Price</span>
          <span>Size</span>
          <span>Total</span>
        </div>
      </div>

      <div className="p-2">
        {/* Asks (Sell Orders) */}
        <div className="mb-4">
          <div className="space-y-0.5">
            {orderBook.asks.slice(0, 15).reverse().map((level, index) => (
              <div
                key={`ask-${index}`}
                className="relative flex justify-between items-center py-0.5 px-2 hover:bg-gray-800 cursor-pointer group text-xs"
                onClick={() => handlePriceClick(level.price)}
              >
                {/* Volume bar */}
                <div
                  className="absolute right-0 top-0 bottom-0 bg-red-900 bg-opacity-20"
                  style={{ width: `${getVolumeBarWidth(level.quantity, maxQuantity)}%` }}
                />
                
                <span className="text-red-400 font-mono relative z-10">
                  {level.price.toFixed(2)}
                </span>
                <span className="text-white font-mono relative z-10">
                  {level.quantity.toFixed(4)}
                </span>
                <span className="text-gray-400 font-mono relative z-10">
                  {level.total.toFixed(4)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Spread */}
        <div className="py-2 px-2 bg-gray-800 rounded mb-4">
          <div className="flex justify-between items-center text-xs">
            <span className="text-gray-400">Spread:</span>
            <div className="text-right">
              <div className="text-white font-mono">{spread.toFixed(2)}</div>
              <div className="text-gray-400">({spreadPercent.toFixed(3)}%)</div>
            </div>
          </div>
        </div>

        {/* Bids (Buy Orders) */}
        <div>
          <div className="space-y-0.5">
            {orderBook.bids.slice(0, 15).map((level, index) => (
              <div
                key={`bid-${index}`}
                className="relative flex justify-between items-center py-0.5 px-2 hover:bg-gray-800 cursor-pointer group text-xs"
                onClick={() => handlePriceClick(level.price)}
              >
                {/* Volume bar */}
                <div
                  className="absolute right-0 top-0 bottom-0 bg-green-900 bg-opacity-20"
                  style={{ width: `${getVolumeBarWidth(level.quantity, maxQuantity)}%` }}
                />
                
                <span className="text-green-400 font-mono relative z-10">
                  {level.price.toFixed(2)}
                </span>
                <span className="text-white font-mono relative z-10">
                  {level.quantity.toFixed(4)}
                </span>
                <span className="text-gray-400 font-mono relative z-10">
                  {level.total.toFixed(4)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default OrderBook;