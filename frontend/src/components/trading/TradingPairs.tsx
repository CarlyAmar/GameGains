import React, { useEffect, useState } from 'react';
import { Search, Star, TrendingUp, TrendingDown } from 'lucide-react';
import { useTradingStore } from '../../stores/tradingStore';
import { hyperliquidService } from '../../services/HyperliquidService';

const TradingPairs: React.FC = () => {
  const {
    tradingPairs,
    selectedPair,
    setTradingPairs,
    setSelectedPair,
    setIsLoading,
    setError
  } = useTradingStore();

  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'symbol' | 'price' | 'change' | 'volume'>('volume');
  const [favorites, setFavorites] = useState<string[]>([]);

  useEffect(() => {
    const loadTradingPairs = async () => {
      try {
        setIsLoading(true);
        setError(null);
        
        const pairs = await hyperliquidService.getTradingPairs();
        setTradingPairs(pairs);
        
        // Set default selected pair
        if (pairs.length > 0 && !selectedPair) {
          setSelectedPair(pairs[0]);
        }
        
        // Load favorites from localStorage
        const savedFavorites = localStorage.getItem('trading_favorites');
        if (savedFavorites) {
          setFavorites(JSON.parse(savedFavorites));
        }
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Failed to load trading pairs');
      } finally {
        setIsLoading(false);
      }
    };

    loadTradingPairs();

    // Subscribe to price updates
    hyperliquidService.subscribe('allMids', (data) => {
      // Update prices in real-time
      setTradingPairs(prevPairs => 
        prevPairs.map(pair => {
          const update = data[pair.symbol.replace('-PERP', '')];
          if (update) {
            return { ...pair, price: parseFloat(update) };
          }
          return pair;
        })
      );
    });

    // Refresh every 30 seconds
    const interval = setInterval(loadTradingPairs, 30000);

    return () => {
      clearInterval(interval);
      hyperliquidService.unsubscribe('allMids');
    };
  }, []);

  const toggleFavorite = (symbol: string) => {
    const newFavorites = favorites.includes(symbol)
      ? favorites.filter(fav => fav !== symbol)
      : [...favorites, symbol];
    
    setFavorites(newFavorites);
    localStorage.setItem('trading_favorites', JSON.stringify(newFavorites));
  };

  const filteredPairs = tradingPairs
    .filter(pair => 
      pair.symbol.toLowerCase().includes(searchTerm.toLowerCase()) ||
      pair.baseAsset.toLowerCase().includes(searchTerm.toLowerCase())
    )
    .sort((a, b) => {
      // Favorites first
      const aFav = favorites.includes(a.symbol);
      const bFav = favorites.includes(b.symbol);
      if (aFav && !bFav) return -1;
      if (!aFav && bFav) return 1;

      // Then sort by selected criteria
      switch (sortBy) {
        case 'symbol':
          return a.symbol.localeCompare(b.symbol);
        case 'price':
          return b.price - a.price;
        case 'change':
          return b.change24h - a.change24h;
        case 'volume':
          return b.volume24h - a.volume24h;
        default:
          return 0;
      }
    });

  return (
    <div className="bg-gray-900 rounded-lg border border-gray-700 h-full flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-gray-700">
        <h3 className="text-lg font-bold text-white mb-3">Markets</h3>
        
        {/* Search */}
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search pairs..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-gray-800 text-white pl-10 pr-4 py-2 rounded border border-gray-600 focus:border-[#FFD300] focus:outline-none text-sm"
          />
        </div>

        {/* Sort Options */}
        <div className="flex space-x-1">
          {[
            { key: 'volume', label: 'Volume' },
            { key: 'change', label: 'Change' },
            { key: 'price', label: 'Price' },
            { key: 'symbol', label: 'Name' }
          ].map((option) => (
            <button
              key={option.key}
              onClick={() => setSortBy(option.key as any)}
              className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
                sortBy === option.key
                  ? 'bg-[#FFD300] text-black'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {/* Pairs List */}
      <div className="flex-1 overflow-y-auto">
        {filteredPairs.length === 0 ? (
          <div className="p-4 text-center text-gray-400">
            {searchTerm ? 'No pairs found' : 'Loading pairs...'}
          </div>
        ) : (
          <div className="p-2">
            {filteredPairs.map((pair) => (
              <div
                key={pair.symbol}
                onClick={() => setSelectedPair(pair)}
                className={`flex items-center justify-between p-3 rounded cursor-pointer transition-colors hover:bg-gray-800 ${
                  selectedPair?.symbol === pair.symbol ? 'bg-gray-800 border border-[#FFD300]' : ''
                }`}
              >
                <div className="flex items-center space-x-3">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(pair.symbol);
                    }}
                    className="text-gray-400 hover:text-[#FFD300] transition-colors"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        favorites.includes(pair.symbol) ? 'fill-[#FFD300] text-[#FFD300]' : ''
                      }`}
                    />
                  </button>
                  
                  <div>
                    <div className="font-semibold text-white text-sm">
                      {pair.baseAsset}
                      <span className="text-gray-400 text-xs ml-1">/{pair.quoteAsset}</span>
                    </div>
                    <div className="text-xs text-gray-400">
                      Vol: ${(pair.volume24h / 1000000).toFixed(1)}M
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-white font-mono text-sm">
                    ${pair.price.toFixed(2)}
                  </div>
                  <div className={`flex items-center text-xs font-semibold ${
                    pair.change24h >= 0 ? 'text-green-400' : 'text-red-400'
                  }`}>
                    {pair.change24h >= 0 ? (
                      <TrendingUp className="w-3 h-3 mr-1" />
                    ) : (
                      <TrendingDown className="w-3 h-3 mr-1" />
                    )}
                    {pair.change24h >= 0 ? '+' : ''}{pair.change24h.toFixed(2)}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default TradingPairs;