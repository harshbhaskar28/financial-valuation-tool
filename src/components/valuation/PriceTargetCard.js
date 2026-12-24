import React from 'react';
import { formatNullablePercent, formatSignedCurrency } from '../../utils/formatters';

const SOURCE_LABELS = { yahoo: 'Yahoo Finance', 'alpha-vantage': 'Alpha Vantage' };

const direction = (value) => {
  if (!Number.isFinite(value)) return { text: '—', color: 'text-gray-900' };
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return { text: 'In line', color: 'text-gray-900' };
  return {
    text: `${formatNullablePercent(Math.abs(value))} ${rounded > 0 ? 'upside' : 'downside'}`,
    color: rounded > 0 ? 'text-green-700' : 'text-red-700'
  };
};

const difference = (value) => {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return 'In line';
  return `${formatNullablePercent(Math.abs(value))} ${rounded > 0 ? 'above' : 'below'}`;
};

export default function PriceTargetCard({ priceTarget, consensus, currentPrice, currency }) {
  const money = (value) => formatSignedCurrency(value, 2, currency || 'USD');
  const { target, groups, consensusTarget } = priceTarget;
  const versusCurrent = direction(priceTarget.upsideVsCurrent);
  const consensusVersusCurrent = direction(priceTarget.consensusUpside);
  const range = Number.isFinite(consensus?.low) && Number.isFinite(consensus?.high)
    ? `${money(consensus.low)} – ${money(consensus.high)}` : null;

  return (
    <section aria-labelledby="price-target-heading" className="bg-white rounded-xl shadow-md border border-gray-200 p-6">
      <h2 id="price-target-heading" className="text-xl font-semibold">Recommended Price Target</h2>
      <div className="mt-4 grid gap-3 md:grid-cols-3 tabular-nums">
        <div className="rounded-lg bg-blue-50 p-4">
          <p className="text-sm text-gray-600">Price target</p>
          <p className="text-3xl font-bold text-blue-700">{money(target)}</p>
          <p className={`text-sm font-semibold ${versusCurrent.color}`}>{versusCurrent.text}</p>
        </div>
        <div className="rounded-lg bg-slate-50 p-4">
          <p className="text-sm text-gray-600">Current price</p>
          <p className="text-2xl font-semibold">{money(currentPrice)}</p>
        </div>
        <div className="rounded-lg bg-slate-50 p-4">
          <p className="text-sm text-gray-600">Wall Street consensus</p>
          {consensusTarget === null ? (
            <>
              <p className="text-lg font-semibold">Unavailable</p>
              <p className="text-sm text-gray-600">No analyst consensus target was provided for this company.</p>
            </>
          ) : (
            <>
              <p className="text-2xl font-semibold">{money(consensusTarget)}</p>
              <p className={`text-sm font-semibold ${consensusVersusCurrent.color}`}>{consensusVersusCurrent.text}</p>
              <p className="text-xs text-gray-600 mt-1">
                {[
                  consensus.mean === null ? 'Median target' : 'Mean target',
                  range && `range ${range}`,
                  consensus.analystCount !== null && `${consensus.analystCount} ${consensus.analystCount === 1 ? 'analyst' : 'analysts'}`,
                  SOURCE_LABELS[consensus.source] ?? consensus.source
                ].filter(Boolean).join(' · ')}
              </p>
            </>
          )}
        </div>
      </div>
      {target === null && <p className="mt-3 text-sm text-gray-600">A price target needs at least one DCF, comps, or secondary estimate.</p>}
      {target !== null && consensusTarget !== null && (
        <p className="mt-3 text-sm">Our target is <strong>{difference(priceTarget.upsideVsConsensus)}</strong>{Math.round(priceTarget.upsideVsConsensus * 10) === 0 ? ' with' : ''} the Wall Street consensus.</p>
      )}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm whitespace-nowrap tabular-nums">
          <caption className="sr-only">Price target synthesis</caption>
          <thead className="bg-gray-50"><tr>
            <th scope="col" className="p-3 text-left">Approach</th>
            <th scope="col" className="p-3 text-right">Implied price</th>
            <th scope="col" className="p-3 text-right">Weight</th>
          </tr></thead>
          <tbody className="divide-y divide-gray-100">
            {groups.map(({ id, label, value, methodCount, weight }) => <tr key={id}>
              <th scope="row" className="p-3 text-left">{label}</th>
              <td className="p-3 text-right">{value === null ? 'Unavailable' : money(value)}</td>
              <td className="p-3 text-right" title={`${methodCount} methods`}>{formatNullablePercent(weight)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-gray-600">
        Each approach is the average of its available method midpoints; available approaches are weighted equally. The 52-week range is excluded.
        Analyst targets are typically 12-month forecasts, while this target reflects the model’s present-value estimates.
      </p>
    </section>
  );
}
