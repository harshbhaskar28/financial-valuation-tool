import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { fetchDriverCommentary } from '../../services/api';
import {
  buildFallbackDriverCommentary, buildPnlFcfSummary, DRIVER_CALLOUTS, DRIVER_CATEGORIES, formatBps
} from '../../utils/financials/driverSummary';
import { formatNullablePercent, formatSignedCurrency } from '../../utils/formatters';
import { isBankCompany } from '../../utils/valuation/bankValuation';
import { periodLabel } from '../financials/periods';
import { ExplorerControls } from '../financials/StatementTable';

const PNL = [
  ['revenue', 'Revenue', 'revenue', 'total'],
  ['costOfRevenue', 'Cost of Revenue', 'costAndMargin'],
  ['grossProfit', 'Gross Profit', 'costAndMargin', 'total'],
  ['grossMargin', 'Gross Margin', 'costAndMargin', 'ratio'],
  ['rdExpense', 'R&D Expense', 'costAndMargin'],
  ['sgaExpense', 'SG&A Expense', 'costAndMargin'],
  ['operatingExpenses', 'Operating Expenses', 'costAndMargin'],
  ['opexIntensity', 'OpEx / Revenue', 'costAndMargin', 'ratio'],
  ['ebit', 'Operating Income (EBIT)', 'costAndMargin', 'total'],
  ['operatingMargin', 'Operating Margin', 'costAndMargin', 'ratio'],
  ['da', 'Depreciation & Amortization', 'costAndMargin'],
  ['ebitda', 'EBITDA', 'costAndMargin', 'total'],
  ['ebitdaMargin', 'EBITDA Margin', 'costAndMargin', 'ratio']
];
const FCF = [
  ['ebitda', 'EBITDA', 'capexAndFcf'],
  ['operatingCashFlow', 'Operating Cash Flow', 'capexAndFcf', 'total'],
  ['changeInNwc', 'Change in Operating NWC', 'workingCapital'],
  ['capex', 'Capital Expenditures', 'capexAndFcf'],
  ['capexIntensity', 'CapEx / Revenue', 'capexAndFcf', 'ratio'],
  ['fcf', 'Free Cash Flow', 'capexAndFcf', 'total'],
  ['fcfMargin', 'FCF Margin', 'capexAndFcf', 'ratio'],
  ['fcfConversion', 'FCF / EBITDA', 'capexAndFcf', 'ratio']
];
const FILTERS = [['all', 'All'], ...Object.entries(DRIVER_CATEGORIES)];
const CALLOUT_ROWS = new Set(['revenue', 'grossMargin', 'ebitdaMargin', 'changeInNwc', 'capex', 'fcf']);
const PANEL = 'workspace-card';
const PRIMARY = ['10-K', '10-Q', 'SEC Filing', 'Earnings Transcript', 'Management Commentary'];
const SECONDARY = ['Equity Research', 'Analyst Consensus'];
const IMPACT = {
  positive: 'bg-emerald-50 text-emerald-800',
  negative: 'bg-rose-50 text-rose-800',
  neutral: 'bg-slate-100 text-slate-700'
};

function DriverCallout({ number }) {
  return <span aria-hidden="true" className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-xs font-bold not-italic text-white">{number}</span>;
}

function SummaryTable({ title, rows, data, currency, selected, onSelect, note }) {
  const money = (value) => formatSignedCurrency(value, 1, currency);
  return (
    <section className={PANEL}>
      <h3 className="px-4 pt-4 text-sm font-bold text-slate-900">{title}</h3>
      {note && <p className="px-4 pt-1 text-xs text-slate-600">{note}</p>}
      <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label={`${title} scroll area`}>
        <table className="workspace-table w-full whitespace-nowrap text-xs">
          <caption className="sr-only">{title}</caption>
          <thead className="bg-slate-100 text-slate-700">
            <tr>
              <th scope="col" className="px-3 py-2 text-left">Line item</th>
              {data.columns.map(({ period }) => (
                <th key={`${period.period}-${period.date}`} scope="col" className="px-2 py-2 text-right">{periodLabel(period)}</th>
              ))}
              <th scope="col" className="border-l border-slate-200 px-3 py-2 text-right">YoY</th>
              <th scope="col" className="px-3 py-2 text-right" title="Annualized growth across displayed periods">CAGR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(([key, label, group, style]) => (
              <tr key={key} className={selected === group ? 'bg-forest-soft text-forest'
                : style === 'total' ? 'bg-slate-50 font-semibold text-slate-900' : 'text-slate-700'}>
                <th scope="row" className={style === 'ratio' ? 'pl-5 text-left font-normal italic' : 'pl-3 text-left'}>
                  {onSelect ? <button type="button" aria-pressed={selected === group} aria-controls="banker-driver-cards"
                    className="py-2 pr-2 text-left hover:underline focus-visible:outline-forest-accent"
                    onClick={() => onSelect(selected === group ? 'all' : group)}>
                    {CALLOUT_ROWS.has(key) && <DriverCallout number={DRIVER_CALLOUTS[group]} />}{label}
                  </button> : <span className="inline-block py-2 pr-2">{label}</span>}
                </th>
                {data.columns.map((column) => (
                  <td key={`${column.period.period}-${column.period.date}`} className="px-2 py-2 text-right tabular-nums">
                    {style === 'ratio' ? formatNullablePercent(column[key]) : money(column[key])}
                  </td>
                ))}
                <td className="border-l border-slate-200 px-3 py-2 text-right font-medium tabular-nums">
                  {style === 'ratio' ? formatBps(data.yoy[key]) : key === 'changeInNwc' ? money(data.yoy[key]) : formatNullablePercent(data.yoy[key])}
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">{formatNullablePercent(data.cagr[key])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SourceBadge({ sourceType, sourceLabel, url }) {
  const kind = PRIMARY.includes(sourceType) ? 'Primary' : SECONDARY.includes(sourceType) ? 'Analyst' : '';
  const style = kind === 'Primary' ? 'bg-forest-soft text-forest' : kind === 'Analyst' ? 'bg-amber-50 text-amber-800'
    : 'bg-slate-100 text-slate-700';
  const className = `mt-1 inline-block rounded px-2 py-0.5 text-xs font-semibold ${style}`;
  const label = [kind, sourceType !== 'financials' && sourceType !== 'other' && sourceType !== sourceLabel ? sourceType : '', sourceLabel]
    .filter(Boolean).join(' · ');
  return url ? <a className={`${className} underline`} href={url} target="_blank" rel="noreferrer">{label}</a>
    : <span className={className}>{label}</span>;
}

function DriverCard({ category }) {
  return (
    <article className="rounded-lg border border-slate-200 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900"><DriverCallout number={category.calloutNumber} />{category.title}</h4>
        {category.metricBadge !== '—' && (
          <span className={`rounded px-2 py-0.5 text-xs font-semibold ${IMPACT[category.impact]}`}>{category.metricBadge}</span>
        )}
      </div>
      {category.summary && <p className="mt-2 text-sm text-slate-600">{category.summary}</p>}
      {category.bullets.length ? (
        <ul className="mt-2 list-disc space-y-2 pl-4 text-sm text-slate-800">
          {category.bullets.map((bullet, index) => (
            <li key={index}>
              <p>{bullet.text}</p>
              <SourceBadge {...bullet} />
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-xs text-slate-600">Not enough statement data for this driver.</p>}
    </article>
  );
}

export default function BankerSummaryTab({ companyData, loading }) {
  const { statements } = companyData;
  const { annual, quarterly, ltm, currency, source } = statements;
  const [requestedView, setView] = useState(null);
  const [selected, setSelected] = useState('all');
  const [request, refresh] = useState(0);
  const [result, setResult] = useState(null);
  const options = [
    ['annual', 'Annual', !annual.length && !!quarterly.length], ['quarterly', 'Quarterly', !quarterly.length],
    ['ltm', 'LTM', !ltm], ['annual-ltm', 'Annual + LTM', !ltm || !annual.length]
  ];
  const view = options.find(([key, , disabled]) => key === requestedView && !disabled)?.[0]
    ?? (annual.length || !quarterly.length ? 'annual' : 'quarterly');
  const periods = useMemo(() => ({ annual, quarterly, ltm: [ltm], 'annual-ltm': [...annual, ltm] })[view],
    [annual, quarterly, ltm, view]);
  const data = buildPnlFcfSummary(periods, statements);
  const fallback = buildFallbackDriverCommentary(companyData, periods);
  const bank = isBankCompany(companyData);
  const canFetch = !bank && view === 'annual' && !!annual.length && source !== 'demo';
  const currentResult = result?.company === companyData && result.request === request ? result.commentary : null;
  const commentary = (canFetch && currentResult) || fallback;
  const pending = canFetch && !currentResult && !loading;

  useEffect(() => {
    if (!canFetch || loading || currentResult) return;
    let active = true;
    fetchDriverCommentary(companyData, annual).then((commentary) => {
      if (active) setResult({ company: companyData, request, commentary });
    });
    return () => { active = false; };
  }, [annual, canFetch, companyData, currentResult, loading, request]);

  const sourceLabel = commentary.source === 'backend'
    ? commentary.fallback ? commentary.label || 'Rules-based commentary'
      : commentary.provider ? 'AI-generated' : 'Sourced Driver Commentary'
    : source === 'demo' ? 'Illustrative Demo Data'
      : canFetch && !pending ? 'Reported Financials (Offline Fallback)' : 'Reported Financials';
  const filters = bank ? [['all', 'All'], ...Object.entries(commentary.categories).map(([key, { title }]) => [key, title])] : FILTERS;
  const selectedDriver = filters.some(([key]) => key === selected) ? selected : 'all';
  const tableProps = { data, currency, selected: selectedDriver, onSelect: bank ? undefined : setSelected };

  return (
    <div className="space-y-6">
      <section className={`${PANEL} p-4 sm:p-6`}>
        <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-forest">Banker Summary · P&L & Cash Flow</p>
        <h2 className="text-xl font-semibold text-slate-900">P&L (to EBITDA) & FCF Summary — {companyData.name}</h2>
        <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-700">
          <span className="rounded bg-slate-100 px-2 py-1">{currency ? `${currency} in millions` : 'In millions · Reporting currency unavailable'}</span>
          <span className="rounded bg-forest-soft px-2 py-1 text-forest">{sourceLabel}</span>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <ExplorerControls label="Periodicity" options={options} value={view} onChange={setView} />
          <button type="button" disabled={!canFetch || pending || loading}
            className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-forest hover:bg-forest-soft disabled:text-slate-500"
            onClick={() => refresh((count) => count + 1)}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh Commentary
          </button>
        </div>
        {!bank && view !== 'annual' && source !== 'demo' && (
          <p className="mt-2 text-xs text-slate-600">Switch to Annual for filing commentary. This view uses financial statements for the selected periods.</p>
        )}
      </section>
      {!data.latest ? (
        <p className={`${PANEL} p-4 text-sm text-slate-600`}>No financial statements were reported for this view.</p>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-4 lg:col-span-7">
            <SummaryTable title="P&L Summary (Down to EBITDA)" rows={PNL} {...tableProps}
              note={data.prior ? `YoY: ${periodLabel(data.latest.period)} vs. ${periodLabel(data.prior.period)}. Margin and ratio changes are in basis points.`
                : bank ? 'No comparable prior-year period.' : 'No comparable prior-year period. Select a line item to focus on its drivers.'} />
            <SummaryTable title="Free Cash Flow Summary" rows={FCF} {...tableProps}
              note="FCF is reported or calculated as operating cash flow less CapEx. A positive change in operating NWC is an implied use of cash." />
          </div>
          <section className={`${PANEL} p-4 lg:col-span-5`} aria-labelledby="banker-driver-heading">
            <h3 id="banker-driver-heading" className="mb-3 text-sm font-bold text-slate-900">Key Driver Commentary</h3>
            <ExplorerControls label="Filter drivers" options={filters} value={selectedDriver} onChange={setSelected} />
            {pending && <p role="status" className="mt-3 text-sm text-forest">Loading filing commentary…</p>}
            <p className="my-3 rounded-lg bg-slate-900 p-3 text-sm font-semibold text-white">{commentary.headline}</p>
            <div id="banker-driver-cards" className="space-y-3">
              {Object.entries(commentary.categories).filter(([key]) => selectedDriver === 'all' || key === selectedDriver)
                .map(([key, category]) => <DriverCard key={key} category={category} />)}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
