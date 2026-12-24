import React, { useEffect, useState } from 'react';
import { CartesianGrid, Legend, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { fetchSuggestedPeers } from '../../services/api';
import { formatCurrency, formatNumber, formatPercent, formatSignedCurrency, hasCurrencyMismatch } from '../../utils/formatters';
import { calculateCompsSummary, calculateImpliedValuations, calculateTargetCompsRow, MULTIPLE_LABELS, priceUpside } from '../../utils/valuation/comps';

const percentage = (value) => Number.isFinite(value) ? formatPercent(value) : '—';
const multiple = (value) => Number.isFinite(value) && value >= 0 ? `${formatNumber(value, 2)}x` : 'N/M';
const amount = (value, decimals = 0) => Number.isFinite(value) ? `${value < 0 ? '−' : ''}${formatCurrency(value, decimals)}` : '—';
const MULTIPLES = Object.entries(MULTIPLE_LABELS);
const SUMMARY_ROWS = [['p25', '25th Percentile'], ['median', 'Median'], ['mean', 'Mean'], ['p75', '75th Percentile']];
const PERCENT_METRICS = { revenueGrowth: 'Revenue growth', ebitdaMargin: 'EBITDA margin' };
const COLUMNS = [
  ['marketCap', 'Mkt Cap (M)', amount], ['enterpriseValue', 'EV (M)', amount], ['revenue', 'Revenue (M)', amount],
  ['revenueGrowth', 'Rev Growth', percentage], ['ebitdaMargin', 'EBITDA Margin', percentage],
  ...MULTIPLES.map(([id, label]) => [id, label, multiple])
];

function TradingScatter({ target, comps }) {
  const [xMetric, setXMetric] = useState('revenueGrowth');
  const [yMetric, setYMetric] = useState('evEbitda');
  const hasPoint = (row) => Number.isFinite(row[xMetric]) && Number.isFinite(row[yMetric]) && row[yMetric] >= 0;
  const peers = comps.filter(hasPoint);
  const targetPoints = hasPoint(target) ? [target] : [];
  return (
    <section className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
      <div className="flex flex-wrap justify-between gap-3 mb-4">
        <h3 className="font-semibold">Growth / Margin vs Multiple</h3>
        <div className="flex flex-wrap gap-3 text-sm">
          <label>X-axis <select className="border rounded-md p-2" value={xMetric} onChange={(event) => setXMetric(event.target.value)}>
            {Object.entries(PERCENT_METRICS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <label>Y-axis <select className="border rounded-md p-2" value={yMetric} onChange={(event) => setYMetric(event.target.value)}>
            {MULTIPLES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
        </div>
      </div>
      {peers.length || targetPoints.length ? (
        <div role="img" aria-label={`${PERCENT_METRICS[xMetric]} versus ${MULTIPLE_LABELS[yMetric]} for the target and available peers. See the trading multiples table for data.`}>
          <ResponsiveContainer width="100%" height={310}>
            <ScatterChart margin={{ top: 10, right: 25, bottom: 10 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" dataKey={xMetric} name={PERCENT_METRICS[xMetric]} domain={['dataMin', 'dataMax']} tickFormatter={percentage} />
              <YAxis type="number" dataKey={yMetric} name={MULTIPLE_LABELS[yMetric]} tickFormatter={multiple} />
              <Tooltip content={({ active, payload }) => {
                const row = payload?.[0]?.payload;
                return active && row ? (
                  <div className="bg-white rounded-lg border p-3 shadow text-sm">
                    <strong>{row.ticker}{row.isDemo ? ' · Demo' : ''}</strong>
                    <p>{PERCENT_METRICS[xMetric]}: {percentage(row[xMetric])}</p>
                    <p>{MULTIPLE_LABELS[yMetric]}: {multiple(row[yMetric])}</p>
                  </div>
                ) : null;
              }} />
              <Legend />
              <Scatter name="Peers" data={peers} fill="#0f766e" />
              <Scatter name="Target" data={targetPoints} fill="#2563eb" shape="diamond" />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      ) : <p className="text-sm text-gray-600">No companies have data for both selected metrics.</p>}
    </section>
  );
}

export default function CompsTab({ companyData, comps, compTicker, loading, onTickerChange, onAddComparables, onRemoveComparable }) {
  const { ticker, currentPrice } = companyData;
  const [suggestions, setSuggestions] = useState(null);
  useEffect(() => {
    let active = true;
    fetchSuggestedPeers(ticker).then((result) => {
      if (active) setSuggestions({ ...result, target: ticker });
    });
    return () => { active = false; };
  }, [ticker]);

  const currentSuggestions = suggestions?.target === ticker ? suggestions : null;
  const availablePeers = (currentSuggestions?.peers || []).filter(({ symbol }) =>
    symbol !== ticker && !comps.some((comp) => comp.ticker === symbol));
  const target = calculateTargetCompsRow(companyData);
  const currencyMismatch = hasCurrencyMismatch(companyData);
  const summary = calculateCompsSummary(comps);
  const implied = currencyMismatch ? null : calculateImpliedValuations(companyData, summary);
  const targetCurrencies = {
    marketCap: companyData.quoteCurrency,
    enterpriseValue: companyData.quoteCurrency,
    revenue: companyData.currency
  };

  const submit = async (event) => {
    event.preventDefault();
    if (await onAddComparables([compTicker])) onTickerChange('');
  };


  return (
    <div className="space-y-6">
      <section className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
        <h2 className="text-xl font-semibold mb-2">Comparable Companies Analysis</h2>
        <p className="text-sm text-gray-600 mb-5">Benchmark the target against its peers using the latest annual financials.</p>
        <div className="bg-blue-50 rounded-lg border border-blue-100 p-4 mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Suggested Peers</h3>
            {availablePeers.length > 0 && (
              <button type="button" className="text-sm font-semibold text-blue-700 disabled:opacity-50" disabled={loading}
                onClick={() => onAddComparables(availablePeers.map(({ symbol }) => symbol))}>Load All Suggested</button>
            )}
          </div>
          {!currentSuggestions && <p className="mt-2 text-sm text-gray-600" role="status">Finding peers for {ticker}…</p>}
          {currentSuggestions?.group && (
            <p className="mt-1 text-sm text-gray-600">{currentSuggestions.group}{currentSuggestions.source === 'fallback' ? ' · Local peer list' : ''}</p>
          )}
          {currentSuggestions && (
            <div className="flex flex-wrap gap-2 mt-3">
              {availablePeers.map(({ symbol, name }) => (
                <button key={symbol} type="button" title={name || undefined} disabled={loading} onClick={() => onAddComparables([symbol])}
                  className="rounded-full border border-blue-200 bg-white px-3 py-1 text-sm font-semibold text-blue-800 hover:border-blue-500 disabled:opacity-50">
                  {symbol}
                </button>
              ))}
              {!availablePeers.length && <p className="text-sm text-gray-600">
                {currentSuggestions.peers.length ? 'All suggested peers are already added.' : 'No suggestions available. Enter a peer ticker below.'}
              </p>}
            </div>
          )}
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <input aria-label="Comparable ticker" type="text" placeholder="Enter comp ticker (e.g., GOOGL, META)"
            value={compTicker} disabled={loading} onChange={(event) => onTickerChange(event.target.value.toUpperCase())}
            className="flex-1 min-w-0 sm:min-w-48 px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
          <button type="submit" disabled={!compTicker.trim() || loading}
            className="px-5 py-2.5 bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-50 font-medium">
            Add Comparable
          </button>
        </form>
        {loading && <p className="mt-2 text-sm text-gray-600" role="status">Loading comparables…</p>}
      </section>

      <section className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
        <h3 className="font-semibold mb-3">Institutional Trading Multiples</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm whitespace-nowrap tabular-nums">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="text-left p-3">Company</th>
                {COLUMNS.map(([id, label]) => <th key={id} scope="col" className="text-right p-3">{label}</th>)}
                <th scope="col" className="text-right p-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {[target, ...comps].map((row, index) => (
                <tr key={row.ticker} className={index === 0 ? 'bg-blue-50 font-semibold' : 'hover:bg-gray-50'}>
                  <th scope="row" className="text-left p-3">
                    <span>{row.name}</span>
                    <span className="block text-xs text-gray-600">{row.ticker}{index === 0 ? ' · Target' : ''}{row.isDemo ? ' · Demo' : ''}</span>
                  </th>
                  {COLUMNS.map(([id, , format]) => (
                    <td key={id} className="text-right p-3">
                      {index === 0 && id in targetCurrencies ? formatSignedCurrency(row[id], 0, targetCurrencies[id] ?? 'USD')
                        : index === 0 && currencyMismatch && id in MULTIPLE_LABELS ? '—' : format(row[id])}
                      {id === 'enterpriseValue' && row.evEstimated && Number.isFinite(row[id]) ? ' *' : ''}
                    </td>
                  ))}
                  <td className="text-right p-3">{index === 0 ? '—' : (
                    <button type="button" className="text-red-700 hover:underline" onClick={() => onRemoveComparable(row.ticker)}>Remove</button>
                  )}</td>
                </tr>
              ))}
              {comps.length ? SUMMARY_ROWS.map(([key, label]) => (
                <tr key={key} className={key === 'median' ? 'bg-teal-50 font-semibold' : 'bg-gray-50'}>
                  <th scope="row" className="p-3 text-left">{label}</th>
                  {COLUMNS.map(([id, , format]) => <td key={id} className="p-3 text-right">{summary[id] ? format(summary[id][key]) : '—'}</td>)}
                  <td className="text-right p-3">—</td>
                </tr>
              )) : <tr><td className="p-3 text-gray-600 text-center" colSpan={COLUMNS.length + 2}>Add comparable companies to see benchmarking analysis</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-gray-600">Statistics use peers only. N/M = not meaningful.
          {[target, ...comps].some((row) => row.evEstimated && Number.isFinite(row.enterpriseValue)) && ' * EV uses market cap where debt or cash is unavailable.'}
          {comps.some(({ isDemo }) => isDemo) && ' Peer statistics include illustrative demo values.'}
        </p>
      </section>

      {currencyMismatch && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">Target trading multiples and implied valuation are unavailable because the reporting and quote currencies differ.</p>
      )}
      {comps.length > 0 && implied && (
        <section className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
          <h3 className="font-semibold mb-2">Implied Valuation from Comps</h3>
          <p className="text-sm text-gray-600 mb-4">Peer multiples applied to the target, in dollars per share and upside/downside versus its current price.
            {target.netDebt === null && ' Net debt is unavailable; EV-based valuations assume a zero adjustment.'}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm whitespace-nowrap tabular-nums">
              <thead className="bg-gray-50"><tr>
                {['Method', '25th Percentile', 'Median', '75th Percentile'].map((label, index) => (
                  <th key={label} scope="col" className={index ? 'text-right p-3' : 'text-left p-3'}>{label}</th>
                ))}
              </tr></thead>
              <tbody className="divide-y divide-gray-100">
                {MULTIPLES.map(([id, label]) => <tr key={id}>
                  <th scope="row" className="p-3 text-left">{label}</th>
                  {['low', 'mid', 'high'].map((key) => <td key={key} className="p-3 text-right">
                    <span className="font-semibold">{amount(implied[id]?.[key], 2)}</span>
                    {Number.isFinite(implied[id]?.[key]) && <span className="block text-xs text-gray-600">{percentage(priceUpside(implied[id][key], currentPrice))}</span>}
                  </td>)}
                </tr>)}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <TradingScatter target={target} comps={comps} />
    </div>
  );
}
