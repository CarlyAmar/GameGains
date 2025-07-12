import React, { useEffect, useRef, useState } from 'react';
import { createChart, IChartApi, ISeriesApi, CandlestickData, Time } from 'lightweight-charts';
import { useTradingStore } from '../../stores/tradingStore';
import { hyperliquidService } from '../../services/HyperliquidService';

const TradingChart: React.FC = () => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const isInitializedRef = useRef<boolean>(false);
  
  const {
    selectedPair,
    chartInterval,
    chartType,
    candles,
    setCandles,
    setIsLoading,
    setError
  } = useTradingStore();

  const [intervals] = useState(['1m', '5m', '15m', '1h', '4h', '1d']);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    // Prevent double initialization in React StrictMode
    if (isInitializedRef.current) return;
    isInitializedRef.current = true;

    // Create chart
    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.clientWidth,
      height: chartContainerRef.current.clientHeight,
      layout: {
        background: { color: '#1a1a1a' },
        textColor: '#d1d5db',
      },
      grid: {
        vertLines: { color: '#374151' },
        horzLines: { color: '#374151' },
      },
      crosshair: {
        mode: 1,
      },
      rightPriceScale: {
        borderColor: '#374151',
      },
      timeScale: {
        borderColor: '#374151',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    // Check if chart initialization was successful
    if (!chart || typeof chart.addCandlestickSeries !== 'function') {
      console.error('Chart initialization failed');
      return;
    }

    // Create candlestick series
    const series = chart.addCandlestickSeries({
      upColor: '#10b981',
      downColor: '#ef4444',
      borderDownColor: '#ef4444',
      borderUpColor: '#10b981',
      wickDownColor: '#ef4444',
      wickUpColor: '#10b981',
    });

    chartRef.current = chart;
    seriesRef.current = series;

    // Handle resize
    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: chartContainerRef.current.clientWidth,
        });
      }
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
        seriesRef.current = null;
        isInitializedRef.current = false;
      }
    };
  }, []);

  // Load chart data
  useEffect(() => {
    if (!selectedPair || !seriesRef.current) return;

    const loadChartData = async () => {
      try {
        setIsLoading(true);
        setError(null);

        const candleData = await hyperliquidService.getCandles(
          selectedPair.symbol,
          chartInterval,
          1000
        );

        let chartData: CandlestickData[];

        if (chartType === 'heikin-ashi') {
          const heikinAshiData = hyperliquidService.computeHeikinAshi(candleData);
          chartData = heikinAshiData.map(candle => ({
            time: candle.time as Time,
            open: candle.open,
            high: candle.high,
            low: candle.low,
            close: candle.close,
          }));
        } else {
          chartData = candleData.map(candle => ({
            time: (candle.timestamp / 1000) as Time,
            open: candle.open,
            high: candle.high,
            low: candle.low,
            close: candle.close,
          }));
        }

        seriesRef.current?.setData(chartData);
        setCandles(candleData);

        // Subscribe to real-time updates
        if (selectedPair) {
          hyperliquidService.subscribe(
            `candles.${selectedPair.symbol}.${chartInterval}`,
            (newCandle) => {
              if (seriesRef.current) {
                const candleData: CandlestickData = {
                  time: (newCandle.timestamp / 1000) as Time,
                  open: newCandle.open,
                  high: newCandle.high,
                  low: newCandle.low,
                  close: newCandle.close,
                };
                seriesRef.current.update(candleData);
              }
            }
          );
        }
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Failed to load chart data');
      } finally {
        setIsLoading(false);
      }
    };

    loadChartData();

    return () => {
      if (selectedPair) {
        hyperliquidService.unsubscribe(`candles.${selectedPair.symbol}.${chartInterval}`);
      }
    };
  }, [selectedPair, chartInterval, chartType]);

  return (
    <div className="bg-gray-900 rounded-lg border border-gray-700 h-full">
      {/* Chart Header */}
      <div className="flex items-center justify-between p-4 border-b border-gray-700">
        <div className="flex items-center space-x-4">
          {selectedPair && (
            <div className="flex items-center space-x-2">
              <h3 className="text-lg font-bold text-white">{selectedPair.symbol}</h3>
              <div className="flex items-center space-x-2 text-sm">
                <span className="text-2xl font-bold text-white">
                  ${selectedPair.price.toFixed(2)}
                </span>
                <span className={`font-semibold ${
                  selectedPair.change24h >= 0 ? 'text-green-400' : 'text-red-400'
                }`}>
                  {selectedPair.change24h >= 0 ? '+' : ''}{selectedPair.change24h.toFixed(2)}%
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center space-x-4">
          {/* Chart Type Toggle */}
          <div className="flex bg-gray-800 rounded-lg p-1">
            <button
              onClick={() => useTradingStore.getState().setChartType('heikin-ashi')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                chartType === 'heikin-ashi'
                  ? 'bg-[#FFD300] text-black'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Heikin Ashi
            </button>
            <button
              onClick={() => useTradingStore.getState().setChartType('candlestick')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                chartType === 'candlestick'
                  ? 'bg-[#FFD300] text-black'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Candlestick
            </button>
          </div>

          {/* Interval Selector */}
          <div className="flex bg-gray-800 rounded-lg p-1">
            {intervals.map((interval) => (
              <button
                key={interval}
                onClick={() => useTradingStore.getState().setChartInterval(interval)}
                className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                  chartInterval === interval
                    ? 'bg-[#FFD300] text-black'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {interval}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Chart Container */}
      <div ref={chartContainerRef} className="relative w-full h-full" />

      {/* Volume and additional info */}
      {selectedPair && (
        <div className="p-4 border-t border-gray-700">
          <div className="grid grid-cols-4 gap-4 text-sm">
            <div>
              <span className="text-gray-400">24h Volume:</span>
              <span className="ml-2 text-white font-semibold">
                ${selectedPair.volume24h.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-gray-400">Funding Rate:</span>
              <span className={`ml-2 font-semibold ${
                selectedPair.fundingRate >= 0 ? 'text-green-400' : 'text-red-400'
              }`}>
                {(selectedPair.fundingRate * 100).toFixed(4)}%
              </span>
            </div>
            <div>
              <span className="text-gray-400">Open Interest:</span>
              <span className="ml-2 text-white font-semibold">
                ${selectedPair.openInterest.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-gray-400">Max Leverage:</span>
              <span className="ml-2 text-white font-semibold">
                {selectedPair.maxLeverage}x
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TradingChart;