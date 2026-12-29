import React from 'react';
import { Loader, Search } from 'lucide-react';

export default function TickerSearch({ compact, ticker, onTickerChange, onSearch, loading, recentTickers }) {
  return (
    <div className={compact ? 'min-w-0 w-full lg:w-auto' : 'px-5 py-6 sm:px-10'}>
      <h2 className={compact ? 'sr-only' : 'mb-3 text-base font-bold'}>Search Public Company</h2>
      <form className={`flex gap-2 ${compact ? 'min-w-0' : 'max-w-2xl'}`} onSubmit={(event) => { event.preventDefault(); onSearch(ticker); }}>
        <input
          type="text"
          aria-label="Ticker symbol"
          placeholder={compact ? 'Switch ticker' : 'Ticker symbol (e.g., AAPL)'}
          value={ticker}
          onChange={(e) => onTickerChange(e.target.value.toUpperCase())}
          className={`min-w-0 flex-1 rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 font-mono text-sm placeholder:font-sans ${compact ? 'w-full sm:w-32' : ''}`}
        />
        <button
          type="submit"
          disabled={!ticker.trim() || loading}
          className="action-primary"
        >
          {loading ? (
            <>
              <Loader className="w-4 h-4 animate-spin" />
              Loading...
            </>
          ) : (
            <>
              <Search className="w-4 h-4" />
              Fetch Data
            </>
          )}
        </button>
      </form>

      {recentTickers.length > 0 && (
        <div className={`flex flex-wrap items-center gap-2 ${compact ? 'mt-2' : 'mt-4'}`}>
          <span className="text-sm font-medium text-gray-600">Recent Tickers:</span>
          {recentTickers.map((symbol) => (
            <button
              key={symbol}
              type="button"
              disabled={loading}
              onClick={() => onSearch(symbol)}
              className="rounded-md border border-forest-line bg-forest-soft px-2.5 py-1 font-mono text-xs font-semibold text-forest enabled:hover:border-forest disabled:opacity-50"
            >
              {symbol}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
