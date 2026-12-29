import React from 'react';
import { Database } from 'lucide-react';
import { formatSignedCurrency } from '../../utils/formatters';
import TickerSearch from './TickerSearch';

export default function CompanySearchTab({ searchProps, companyData, isDemoData, dataWarnings, loading, aiAssumptionsStatus, dcfActive, children }) {
  const hasWarnings = dataWarnings.length > 0;
  const loadedHeading = companyData?.statements.missingStatements.length ? 'Data Loaded with Partial Financial Statements'
    : hasWarnings ? 'Data Loaded with Notes' : isDemoData ? 'Demo Financials Loaded' : '✓ Data Loaded Successfully';

  return (
    <div className="space-y-5">
      {!companyData && (
        <section className="workspace-card overflow-hidden">
          <div className="bg-forest-strong bg-[radial-gradient(ellipse_at_top_right,_#24643d,_transparent_67%)] px-5 py-9 text-white sm:px-10 sm:py-12">
            <p className="text-xs font-bold uppercase tracking-widest text-forest-soft">Fundamental research workspace</p>
            <h2 className="mt-3 max-w-2xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">Know the business.<br />Test the valuation.</h2>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-forest-soft sm:text-base">Start with a ticker to see what the model implies, what drives the business, and how your assumptions change the outcome.</p>
          </div>
          <TickerSearch {...searchProps} />
        </section>
      )}

      {children}

      {companyData && (
        <section aria-label="Company snapshot" className="workspace-card p-4 sm:p-5">
          <p className="eyebrow mb-1">Company snapshot</p>
          <h3 className="font-semibold">{loadedHeading}</h3>
          {hasWarnings && (
            <ul className="mt-2 text-sm list-disc pl-5">
              {dataWarnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm tabular-nums sm:grid-cols-3 [&>div]:rounded-lg [&>div]:bg-gray-50 [&>div]:p-3 [&>div>span]:block">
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
            {!loading && aiAssumptionsStatus.source === 'ai' && (dcfActive
              ? 'AI-powered DCF assumptions generated.'
              : 'AI-assisted DCF assumptions are available, but DCF does not contribute to the model-implied value.')}
            {!loading && aiAssumptionsStatus.source === 'fallback' && (
              'Using baseline assumptions derived from historical fundamentals.'
            )}
          </p>
        </section>
      )}
      <section className="workspace-card flex items-start gap-3 p-4 sm:p-5">
        <Database size={18} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" />
        <div>
          <h3 className="text-sm font-bold">Data Sources:</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted">Company profiles, quotes, and financial statements come from the valuation backend, including SEC filings when available. If live data is unavailable, illustrative data is clearly labeled.</p>
        </div>
      </section>
    </div>
  );
}
