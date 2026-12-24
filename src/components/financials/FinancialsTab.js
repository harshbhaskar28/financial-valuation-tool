import React, { useState } from 'react';
import AiMemoPanel from './AiMemoPanel';
import FinancialCharts from './FinancialCharts';
import RatioDashboard from './RatioDashboard';
import StatementTable, { ExplorerControls } from './StatementTable';
import { priorLtm } from './periods';

export default function FinancialsTab({ companyData, analyst, loading }) {
  const { statements } = companyData;
  const { annual, quarterly, ltm, source, currency } = statements;
  const [requestedView, setView] = useState(null);
  const options = [
    ['annual', 'Annual', !annual.length && !!quarterly.length], ['quarterly', 'Quarterly', !quarterly.length],
    ['ltm', 'LTM', !ltm], ['both', 'Annual + LTM', !ltm || !annual.length]
  ];
  const view = options.find(([key, , disabled]) => key === requestedView && !disabled)?.[0]
    ?? (annual.length || !quarterly.length ? 'annual' : 'quarterly');
  const isQuarterly = view === 'quarterly';
  const history = isQuarterly ? quarterly : annual;
  const periods = view === 'ltm' ? [ltm] : view === 'both' ? [...annual, ltm] : history;
  const latest = periods[periods.length - 1];
  const prior = latest?.period === 'LTM' ? priorLtm(latest, statements) : periods[periods.length - 2];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-blue-700">Three-Statement Explorer</p>
          <h2 className="text-xl font-semibold text-slate-900">Historical Financials - {companyData.name}</h2>
          <p className="mt-1 text-sm text-slate-600">
            {currency ? `Reported in ${currency}` : 'Reporting currency unavailable'}
            {source && ` · ${source === 'demo' ? 'Illustrative demo data' : source === 'legacy' ? 'Legacy data feed' : source}`}
          </p>
        </div>
        <ExplorerControls
          label="Periodicity"
          options={options}
          value={view} onChange={setView}
        />
      </div>
      <StatementTable data={statements} periods={periods} />
      <RatioDashboard latest={latest} prior={prior} currency={currency} />
      <FinancialCharts periods={history} quarterly={isQuarterly} currency={currency} />
      <AiMemoPanel company={companyData} analyst={analyst} disabled={loading} />
    </div>
  );
}
