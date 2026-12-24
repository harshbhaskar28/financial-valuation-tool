import React from 'react';
import { formatNullablePercent, formatSignedCurrency } from '../../utils/formatters';

const SOURCE_LABELS = { yahoo: 'Yahoo Finance', finviz: 'Finviz', 'alpha-vantage': 'Alpha Vantage', none: 'No provider returned data' };
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const displayDate = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value))
  ? dateFormat.format(new Date(value)) : null;

const recommendationLabel = (recommendation) => {
  if (typeof recommendation?.key === 'string' && recommendation.key.trim()) {
    return recommendation.key.replace(/[_-]+/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  }
  return Number.isFinite(recommendation?.mean) ? `Rating ${recommendation.mean}/5` : null;
};

function ConsensusEstimates({ estimates, currency }) {
  const years = [estimates?.currentYear, estimates?.nextYear].filter(Boolean);
  if (!years.length) return null;
  const revenueFormat = new Intl.NumberFormat('en-US', {
    notation: 'compact', minimumFractionDigits: 2, maximumFractionDigits: 2,
    ...(/^[A-Z]{3}$/.test(currency) && { style: 'currency', currency })
  });
  return (
    <section className="mt-4 rounded-lg border border-line px-3 py-2.5">
      <h3 className="text-sm font-semibold">Consensus Estimates</h3>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs text-gray-600"><tr>
          <th scope="col" className="py-1 text-left font-medium">Fiscal year</th>
          <th scope="col" className="py-1 text-right font-medium">Revenue</th>
          <th scope="col" className="py-1 text-right font-medium">EPS</th>
        </tr></thead>
        <tbody className="divide-y divide-gray-100 border-t border-gray-100">
          {years.map(({ period, endDate, revenue, eps }) => (
            <tr key={period}>
              <th scope="row" className="py-1.5 text-left font-medium">{displayDate(endDate)
                ? `FY ${endDate.slice(0, 4)}` : period === '0y' ? 'Current fiscal year' : 'Next fiscal year'}</th>
              <td className="py-1.5 text-right">{Number.isFinite(revenue?.avg) ? revenueFormat.format(revenue.avg) : '—'}</td>
              <td className="py-1.5 text-right">{formatSignedCurrency(eps?.avg, 2, currency || '')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const direction = (value) => {
  if (!Number.isFinite(value)) return { text: '—', color: 'text-gray-900' };
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return { text: 'In line', color: 'text-gray-900' };
  return {
    text: `${formatNullablePercent(Math.abs(value))} ${rounded > 0 ? 'upside' : 'downside'}`,
    color: rounded > 0 ? 'text-positive' : 'text-negative'
  };
};

const difference = (value) => {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return 'In line';
  return `${formatNullablePercent(Math.abs(value))} ${rounded > 0 ? 'above' : 'below'}`;
};

export default function PriceTargetCard({
  priceTarget, consensus, analystConsensusMeta, currentPrice, currency, estimateCurrency,
  compact, preliminary, pending, unavailableReason, children
}) {
  const money = (value) => formatSignedCurrency(value, 2, currency || 'USD');
  const { target, groups, consensusTarget } = priceTarget;
  const versusCurrent = direction(priceTarget.upsideVsCurrent);
  const consensusVersusCurrent = direction(priceTarget.consensusUpside);
  const range = Number.isFinite(consensus?.low) && Number.isFinite(consensus?.high)
    ? `${money(consensus.low)} – ${money(consensus.high)}` : null;
  const rating = recommendationLabel(consensus?.recommendation);
  const source = consensus?.source || analystConsensusMeta?.source;
  const retrieved = consensus && displayDate(consensus.asOf);
  const checked = displayDate(analystConsensusMeta?.checkedAt);

  return (
    <section aria-labelledby="price-target-heading" className="workspace-card p-4 sm:p-6">
      <h2 id="price-target-heading" className="text-xl font-extrabold tracking-tight">{preliminary ? 'Preliminary Model-Implied Value' : 'Model-Implied Value'}</h2>
      <p className="mt-1 text-sm text-muted">{preliminary ? 'Treat this as a starting point. Review the basis and coverage before drawing a conclusion.' : 'Compare the model’s present value per share with market expectations.'}</p>
      {children}
      <div className="mt-4 grid gap-3 md:grid-cols-3 tabular-nums">
        <div className={`rounded-lg p-4 ${preliminary ? 'border border-amber-200 bg-amber-50 text-ink' : 'bg-forest text-white'}`}>
          <p className={`text-xs font-semibold uppercase tracking-wide ${preliminary ? 'text-muted' : 'text-forest-soft'}`}>Implied per share</p>
          <p className={`mt-1 ${preliminary ? 'text-2xl font-semibold' : 'text-3xl font-extrabold'}`}>{pending ? 'Pending' : money(target)}</p>
          {!pending && target !== null && Number.isFinite(priceTarget.upsideVsCurrent) && (
            preliminary
              ? <p className="mt-1 text-xs text-muted">{difference(priceTarget.upsideVsCurrent)}{versusCurrent.text === 'In line' ? ' with' : ''} current price</p>
              : <p className="mt-1 text-sm font-semibold text-forest-soft"><span>{versusCurrent.text}</span> vs. current</p>
          )}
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
              <p className={`text-sm font-semibold ${preliminary ? 'text-muted' : consensusVersusCurrent.color}`}>{consensusVersusCurrent.text}</p>
              <p className="text-xs text-gray-600 mt-1">
                {[
                  consensus.mean === null ? 'Median target' : 'Mean target',
                  range && `range ${range}`,
                  consensus.analystCount !== null && `${consensus.analystCount} ${consensus.analystCount === 1 ? 'analyst' : 'analysts'}`
                ].filter(Boolean).join(' · ')}
              </p>
            </>
          )}
          {rating && <p className="mt-2 inline-block rounded bg-slate-200 px-1.5 py-0.5 text-xs font-semibold text-gray-700">{rating}</p>}
        </div>
      </div>
      {pending && <p className="mt-3 text-sm text-muted">Preparing valuation assumptions…</p>}
      {!pending && target === null && <p className="mt-3 text-sm text-muted">{unavailableReason || 'A model-implied value needs at least one DCF, comps, or secondary estimate.'}</p>}
      {!pending && target !== null && consensusTarget !== null && (
        <p className="mt-3 text-sm">Model-implied value is <strong>{difference(priceTarget.upsideVsConsensus).toLowerCase()}</strong>{Math.round(priceTarget.upsideVsConsensus * 10) === 0 ? ' with' : ''} the Wall Street consensus.</p>
      )}
      <ConsensusEstimates estimates={consensus?.estimates} currency={estimateCurrency} />
      <p className="mt-2 text-xs text-gray-600">
        Source: {SOURCE_LABELS[source] ?? (source || 'Not provided')} · {retrieved ? `Retrieved ${retrieved}` : checked ? `Checked ${checked}` : 'Check date unavailable'}
      </p>
      {!compact && <div className="mt-4 overflow-x-auto">
        <table className="workspace-table w-full text-sm whitespace-nowrap tabular-nums">
          <caption className="sr-only">Model-implied value synthesis</caption>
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
      </div>}
      <p className="mt-3 text-xs text-gray-600">
        {!compact && 'Each approach is the average of its available method midpoints; available approaches are weighted equally. The 52-week range is excluded. '}
        Analyst targets are typically 12-month forecasts. Model estimates are for research, not investment advice.
      </p>
    </section>
  );
}
