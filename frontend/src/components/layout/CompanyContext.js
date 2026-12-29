import React from 'react';
import { formatSignedCurrency } from '../../utils/formatters';

export default function CompanyContext({ company, children }) {
  const stats = [
    ['Current price', formatSignedCurrency(company.currentPrice, 2, company.quoteCurrency)],
    ['Market cap', Number.isFinite(company.marketCap) ? `${formatSignedCurrency(company.marketCap, 0, company.quoteCurrency)}M` : '—'],
    ['Reporting currency', company.currency || '—']
  ];

  return (
    <section aria-label="Company context" className="workspace-card mb-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <p className="font-bold">{company.name} <span className="ml-1 inline-block rounded-md bg-forest-soft px-2 py-0.5 font-mono text-xs text-forest">{company.ticker}</span></p>
        <p className="mt-0.5 text-xs text-muted">{company.industry}</p>
      </div>
      <dl className="flex flex-wrap gap-x-6 gap-y-2 sm:gap-x-9">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-0.5 text-sm font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {children}
    </section>
  );
}
