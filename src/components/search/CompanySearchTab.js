import React from 'react';
import { Loader, Search } from 'lucide-react';
import { formatSignedCurrency } from '../../utils/formatters';

export default function CompanySearchTab({ ticker, onTickerChange, onSearch, companyData, isDemoData, dataWarnings, loading, recentTickers, aiAssumptionsStatus }) {
  const hasWarnings = dataWarnings.length > 0;
  const loadedHeading = companyData?.statements.missingStatements.length ? 'Data Loaded with Partial Financial Statements'
    : hasWarnings ? 'Data Loaded with Notes' : isDemoData ? 'Demo Financials Loaded' : '✓ Data Loaded Successfully';

  return (
    <div className="bg-white rounded-xl shadow-md p-4 sm:p-6 border border-gray-200">
      <h2 className="text-xl font-semibold mb-4">Search Public Company</h2>
      <form className="flex flex-col gap-4 mb-6 sm:flex-row" onSubmit={(event) => { event.preventDefault(); onSearch(ticker); }}>
        <input
          type="text"
          aria-label="Ticker symbol"
          placeholder="Ticker symbol (e.g., AAPL)"
          value={ticker}
          onChange={(e) => onTickerChange(e.target.value.toUpperCase())}
          className="min-w-0 flex-1 px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 shadow-sm hover:shadow-md"
        />
        <button
          type="submit"
          disabled={!ticker.trim() || loading}
          className="px-6 py-2.5 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-lg hover:from-blue-700 hover:to-blue-800 disabled:from-gray-300 disabled:to-gray-400 disabled:cursor-not-allowed flex items-center gap-2 font-medium shadow-md hover:shadow-lg transition-all duration-200 transform hover:scale-105 disabled:transform-none disabled:shadow-none"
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
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <span className="text-sm font-medium text-gray-600">Recent Tickers:</span>
          {recentTickers.map((symbol) => (
            <button
              key={symbol}
              type="button"
              disabled={loading}
              onClick={() => onSearch(symbol)}
              className="px-3 py-1 text-sm font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100 disabled:opacity-50"
            >
              {symbol}
            </button>
          ))}
        </div>
      )}

      <div className="border-t pt-4">
        <p className="text-sm text-gray-600 mb-2">
          <strong>Data Sources:</strong>
        </p>
        <ul className="text-sm text-gray-600 list-disc list-inside space-y-1">
          <li>Financial Modeling Prep API for financial statements and company profiles</li>
          <li>Automatic fetch of: Income Statement, Balance Sheet, Cash Flow Statement</li>
          <li>Market data including stock price and shares outstanding</li>
          <li>AI can suggest DCF assumptions based on company fundamentals when available</li>
        </ul>
        <p className="text-sm text-gray-500 mt-3 italic">
          Data is provided through the valuation backend. If live data is unavailable, the app loads clearly labeled demo data.
        </p>
      </div>

      {companyData && (
        <div className={`mt-6 p-5 bg-gradient-to-r border rounded-xl shadow-sm ${
          hasWarnings ? 'from-amber-50 to-amber-100 border-amber-300 text-amber-900'
            : 'from-green-50 to-green-100 border-green-300 text-green-900'
        }`}>
          <h3 className="font-semibold">{loadedHeading}</h3>
          {hasWarnings && (
            <ul className="mt-2 text-sm list-disc pl-5">
              {dataWarnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          )}
          <div className="mt-2 grid grid-cols-2 gap-4 text-sm [&>div>span]:block sm:[&>div>span]:inline">
            <div>
              <span className="text-gray-600">Company:</span>
              <span className="sm:ml-2 font-semibold">{companyData.name} ({companyData.ticker})</span>
            </div>
            <div>
              <span className="text-gray-600">Industry:</span>
              <span className="sm:ml-2 font-semibold">{companyData.industry}</span>
            </div>
            <div>
              <span className="text-gray-600">Current Price:</span>
              <span className="sm:ml-2 font-semibold">{formatSignedCurrency(companyData.currentPrice, 2, companyData.quoteCurrency)}</span>
            </div>
            <div>
              <span className="text-gray-600">Shares Outstanding:</span>
              <span className="sm:ml-2 font-semibold">{Number.isFinite(companyData.sharesOutstanding) ? `${formatSignedCurrency(companyData.sharesOutstanding, 1, null)}M` : '—'}</span>
            </div>
            <div>
              <span className="text-gray-600">Market Cap:</span>
              <span className="sm:ml-2 font-semibold">{Number.isFinite(companyData.marketCap) ? `${formatSignedCurrency(companyData.marketCap, 0, companyData.quoteCurrency)}M` : '—'}</span>
            </div>
            <div>
              <span className="text-gray-600">Years of Data:</span>
              <span className="sm:ml-2 font-semibold">{companyData.financials.length}</span>
            </div>
          </div>
          <p className="text-sm mt-3">
            {loading && 'Preparing DCF assumptions…'}
            {!loading && aiAssumptionsStatus.source === 'ai' && 'AI-powered DCF assumptions generated.'}
            {!loading && aiAssumptionsStatus.source === 'fallback' && (
              <>Using default heuristic DCF assumptions. {aiAssumptionsStatus.error}</>
            )}
          </p>
        </div>
      )}
    </div>
  );
}
