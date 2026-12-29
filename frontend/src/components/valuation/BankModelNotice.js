import React from 'react';
import { formatSignedCurrency } from '../../utils/formatters';
import { buildBankValuationSummary } from '../../utils/valuation/bankValuationSummary';
import { BANK_METHODS } from '../../utils/valuation/footballField';

export default function BankModelNotice({ companyData, historicalBands, onOpenValuation }) {
  const { data } = buildBankValuationSummary({ companyData, historicalBands });
  const currency = companyData.currency ?? companyData.statements?.currency;

  return (
    <section className="workspace-card p-4 sm:p-6" aria-labelledby="bank-model-title">
      <h2 id="bank-model-title" className="text-xl font-semibold">Bank Valuation Model</h2>
      <p className="mt-2 text-sm text-muted">Deposits and other debt fund a bank’s operations rather than simply financing its capital structure.
        An unlevered free cash flow DCF is not a good fit, so this model values common equity directly.</p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        {BANK_METHODS.map(({ key, category, label }) => {
          const band = data.rows.find(({ category: rowCategory }) => rowCategory === category);
          return <div className="rounded-lg bg-gray-50 p-3" key={key}>
            <dt className="text-sm font-semibold">{label}</dt>
            <dd className="mt-1 tabular-nums">{band ? `${formatSignedCurrency(band.mid, 2, currency)} / share` : 'Unavailable'}</dd>
          </div>;
        })}
      </dl>
      <button type="button" onClick={onOpenValuation}
        className="mt-4 rounded-md bg-forest px-3 py-2 text-sm font-semibold text-white hover:bg-forest-accent">
        Open Football Field &amp; Bank Valuation
      </button>
    </section>
  );
}
