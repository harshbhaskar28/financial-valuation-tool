import { useState } from 'react';
import { calculateCapmWacc, DEFAULT_CAPM_INPUTS } from '../../utils/valuation/dcf';
import { inputClass, inputNumber, panelClass, percent } from './display';

const FIELDS = [
  ['riskFreeRate', 'Risk-Free Rate (%)'], ['beta', 'Beta'], ['equityRiskPremium', 'Equity Risk Premium (%)'],
  ['costOfDebt', 'Pre-Tax Cost of Debt (%)'], ['taxRate', 'Tax Rate (%)'],
  ['equityWeight', 'Equity Weight (%)'], ['debtWeight', 'Debt Weight (%)']
];

export default function WaccBuilder({ disabled, onApply }) {
  const [inputs, setInputs] = useState(DEFAULT_CAPM_INPUTS);
  const result = calculateCapmWacc(inputs);
  return (
    <details className={panelClass}>
      <summary className="cursor-pointer text-lg font-semibold">CAPM WACC Builder</summary>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FIELDS.map(([key, label]) => (
          <label key={key} className="space-y-1 text-sm font-medium">
            <span>{label}</span>
            <input
              className={inputClass}
              disabled={disabled}
              type="number"
              step="any"
              value={Number.isFinite(inputs[key]) ? inputs[key] : ''}
              onChange={(event) => setInputs({ ...inputs, [key]: inputNumber(event) })}
            />
          </label>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4 rounded-lg bg-slate-50 p-3 text-sm">
        <span>Cost of equity <strong>{percent(result.costOfEquity, 2)}</strong></span>
        <span>After-tax cost of debt <strong>{percent(result.afterTaxCostOfDebt, 2)}</strong></span>
        <span>WACC <strong className="text-blue-700">{percent(result.wacc, 2)}</strong></span>
        <button
          className="rounded-md bg-blue-700 px-3 py-2 font-semibold text-white disabled:opacity-50"
          type="button"
          disabled={disabled || result.wacc === null}
          onClick={() => onApply(result.wacc)}
        >Apply to Model</button>
      </div>
      {result.wacc === null && <p className="mt-2 text-sm text-red-700">Enter all inputs and a positive total capital weight. Weights cannot be negative.</p>}
    </details>
  );
}
