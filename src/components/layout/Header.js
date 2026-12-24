import React from 'react';
import { ArrowRight, Download, TrendingUp } from 'lucide-react';

export default function Header({ companyData, showExports = true, onOpenModel, onExportCsv, onExportExcel, onExportPdf }) {
  const exportActions = [
    ['Export CSV', onExportCsv],
    ['Export Excel', onExportExcel],
    ['Export PDF', onExportPdf]
  ];

  return (
    <header className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5 pt-2">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-forest text-white">
          <TrendingUp size={23} aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-base font-extrabold leading-tight tracking-tight sm:text-xl">Financial Analysis &amp; Valuation Tool</h1>
          <p className="mt-1 text-xs font-medium text-muted">A workspace for fundamental investors</p>
        </div>
      </div>
      {companyData && !showExports && (
        <button type="button" className="action-secondary" onClick={onOpenModel}>
          Open Full Model <ArrowRight size={15} aria-hidden="true" />
        </button>
      )}
      {companyData && showExports && (
        <div className="flex flex-wrap gap-2">
          {exportActions.map(([label, onClick]) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              disabled={!onClick}
              className={label === 'Export Excel' ? 'action-primary' : 'action-secondary'}
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}
    </header>
  );
}
