import { useState } from 'react';
import { solveReverseDcf } from '../../utils/valuation/dcf';
import { currency, inputClass, panelClass, percent } from './display';

export default function ReverseDcfCard({ companyData, assumptions }) {
  const [method, setMethod] = useState('perpetuity');
  const result = solveReverseDcf(companyData, assumptions, { method });
  const averageGrowth = assumptions.revenueGrowth.reduce((sum, rate) => sum + rate, 0) / assumptions.horizon;
  return (
    <section className={panelClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">Reverse DCF</h3>
        <label className="flex items-center gap-2 text-sm">
          Valuation Method
          <select className={inputClass} value={method} onChange={(event) => setMethod(event.target.value)}>
            <option value="perpetuity">Perpetuity</option>
            <option value="exitMultiple">Exit Multiple</option>
          </select>
        </label>
      </div>
      <p className="mt-2 text-sm text-slate-600">
        Constant annual revenue growth needed to match the current price of {currency(result.targetPrice)}, holding other drivers fixed.
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-forest-soft p-3">
          <dt className="text-sm text-slate-700">Market-Implied Revenue Growth</dt>
          <dd className="mt-1 text-xl font-semibold text-forest">{percent(result.impliedGrowthRate, 2)}</dd>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <dt className="text-sm text-slate-700">Model Average Growth</dt>
          <dd className="mt-1 text-xl font-semibold">{percent(averageGrowth, 2)}</dd>
        </div>
      </dl>
      {result.error && <p className="mt-3 text-sm text-slate-600">{result.error}</p>}
    </section>
  );
}
