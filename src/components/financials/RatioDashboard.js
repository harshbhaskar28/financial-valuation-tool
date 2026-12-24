import React from 'react';
import { computeRatios } from '../../utils/financials/ratios';
import { formatMultiple, formatNullablePercent, formatSignedCurrency } from '../../utils/formatters';
import { periodLabel } from './periods';

const groups = [
  ['Profitability', [
    ['grossMargin', 'Gross Margin', 'pct'], ['operatingMargin', 'Operating (EBIT) Margin', 'pct'],
    ['ebitdaMargin', 'EBITDA Margin', 'pct'], ['netMargin', 'Net Margin', 'pct']
  ]],
  ['Liquidity', [
    ['currentRatio', 'Current Ratio', 'multiple'], ['quickRatio', 'Quick Ratio', 'multiple'],
    ['cashRatio', 'Cash Ratio', 'multiple'], ['workingCapital', 'Working Capital', 'money']
  ]],
  ['Leverage & Coverage', [
    ['debtToEquity', 'Debt / Equity', 'multiple'], ['netDebt', 'Net Debt', 'money'],
    ['netDebtToEbitda', 'Net Debt / EBITDA', 'multiple'], ['interestCoverage', 'Interest Coverage', 'multiple']
  ]],
  ['Cash Flow & Returns', [
    ['fcfMargin', 'FCF Margin', 'pct'], ['fcfConversion', 'FCF Conversion', 'multiple'],
    ['capexPercentOfRevenue', 'CapEx / Revenue', 'pct'], ['roe', 'ROE', 'pct'],
    ['roa', 'ROA', 'pct'], ['roic', 'ROIC', 'pct']
  ]]
];

export default function RatioDashboard({ latest, prior, currency }) {
  const values = computeRatios(latest);
  const comparables = computeRatios(prior);
  const money = (value) => Number.isFinite(value) ? `${formatSignedCurrency(value, 1, currency)}M` : '—';
  const renderValue = (value, unit) => unit === 'pct' ? formatNullablePercent(value) : unit === 'multiple' ? formatMultiple(value) : money(value);
  const renderDelta = (value, base, unit) => {
    if (!Number.isFinite(value) || !Number.isFinite(base)) return '—';
    const difference = value - base;
    const halfDisplayUnit = unit === 'multiple' ? 0.005 : 0.05;
    const delta = Math.abs(difference) < halfDisplayUnit ? 0 : difference;
    const sign = delta > 0 ? '+' : '';
    return sign + (unit === 'pct' ? formatNullablePercent(delta).replace('%', ' pp') : renderValue(delta, unit));
  };

  return (
    <section aria-labelledby="ratio-dashboard">
      <h3 id="ratio-dashboard" className="text-lg font-semibold text-slate-900">Ratio Dashboard</h3>
      {!latest ? <p className="mt-2 text-sm text-slate-600">No reported periods for ratio analysis.</p> : (
        <>
          <p className="mb-3 mt-1 text-sm text-slate-600">
            {periodLabel(latest)}{prior && ` vs. ${periodLabel(prior)}`}.
            {' '}Returns use period-end balances; quarterly ratios are not annualized.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {groups.map(([title, rows]) => (
              <section key={title} className="rounded-xl border border-slate-200 bg-white p-4">
                <h4 className="mb-2 font-semibold text-slate-900">{title}</h4>
                <table className="w-full text-sm">
                  <caption className="sr-only">{title}</caption>
                  <thead className="text-xs text-slate-600">
                    <tr>
                      <th scope="col" className="py-1.5 text-left font-medium">Metric</th>
                      <th scope="col" className="py-1.5 text-right font-medium">Latest</th>
                      {prior && <th scope="col" className="py-1.5 text-right font-medium">Change</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map(([key, label, unit]) => (
                      <tr key={key}>
                        <th scope="row" className="py-2 pr-2 text-left font-medium text-slate-700">{label}</th>
                        <td className="py-2 text-right font-mono tabular-nums text-slate-900">{renderValue(values[key], unit)}</td>
                        {prior && <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-600">{renderDelta(values[key], comparables[key], unit)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
