import { useState } from 'react';
import {
  buildDefaultScenarios, calculateScenarioSummary, resizeAssumptionsForHorizon
} from '../../utils/valuation/dcf';
import AlertBanner from '../common/AlertBanner';
import DcfCommentaryPanel from './DcfCommentaryPanel';
import DriversTable from './DriversTable';
import ReverseDcfCard from './ReverseDcfCard';
import SensitivityHeatmaps from './SensitivityHeatmaps';
import WaccBuilder from './WaccBuilder';
import { currency, inputClass, inputNumber, panelClass, percent } from './display';

const CASES = { bear: 'Bear', base: 'Base', bull: 'Bull' };
const METHODS = [['ExitMultiple', 'Exit Multiple'], ['Perpetuity', 'Perpetuity']];
const MODEL_FIELDS = [
  ['wacc', 'WACC (%)'], ['terminalGrowth', 'Terminal Growth (%)'], ['exitMultiple', 'Exit Multiple (EV/EBITDA)'],
  ['sharesOutstanding', 'Shares Outstanding (millions)']
];
const BRIDGE_FIELDS = [
  ['totalDebt', 'Total Debt'], ['cashAndEquivalents', 'Cash & Equivalents'],
  ['preferredStock', 'Preferred Stock'], ['minorityInterest', 'Minority Interest']
];
const FORECAST_LINES = [
  ['revenue', 'Revenue'], ['cogs', 'Cost of Goods Sold'], ['grossProfit', 'Gross Profit'],
  ['opex', 'Operating Expenses (ex-D&A)'], ['ebitda', 'EBITDA'], ['da', 'D&A'],
  ['ebit', 'EBIT'], ['tax', 'Operating Tax'], ['nopat', 'NOPAT'], ['capex', 'CapEx'],
  ['nwcChange', 'Change in Operating NWC'], ['fcf', 'Unlevered Free Cash Flow']
];

function ModelInput({ label, value, onChange, disabled }) {
  return (
    <label className="space-y-1 text-sm font-medium">
      <span>{label}</span>
      <input
        className={inputClass}
        type="number"
        step="any"
        value={Number.isFinite(value) ? value : ''}
        disabled={disabled}
        onChange={(event) => onChange(inputNumber(event))}
      />
    </label>
  );
}

function ValuationCards({ results, currentPrice }) {
  return (
    <section aria-label="Valuation Summary" className="grid gap-4 lg:grid-cols-2">
      {METHODS.map(([key, label]) => {
        const price = results[`npvPerShare${key}`];
        const hasMarketPrice = Number.isFinite(currentPrice) && currentPrice > 0;
        const upside = price !== null && hasMarketPrice ? (price / currentPrice - 1) * 100 : null;
        const lines = [
          ['PV of Forecast Cash Flows', results.pvForecast],
          ['Terminal Value', results[`tv${key}`]],
          ['PV of Terminal Value', results[`pvTV${key}`]],
          ['Enterprise Value', results[`ev${key}`]],
          ['Less: Total Debt', results.bridge.totalDebt],
          ['Add: Cash & Equivalents', results.bridge.cashAndEquivalents],
          ['Net Debt (Debt less Cash)', results.bridge.netDebt],
          ['Less: Preferred Stock', results.bridge.preferredStock],
          ['Less: Minority Interest', results.bridge.minorityInterest],
          ['Common Equity Value', results.bridge[`equityValue${key}`]]
        ];
        return (
          <article key={key} className={panelClass}>
            <h3 className="text-lg font-semibold">{label} Valuation</h3>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg bg-forest-soft p-3">
              <div><p className="text-xs font-medium text-forest">Model-Implied Value per Share</p><p className="text-2xl font-semibold text-forest">{currency(price)}</p></div>
              <div><p className="text-xs font-medium text-slate-600">Difference vs. Market</p><p className={upside > 0 ? 'font-semibold text-emerald-800' : upside < 0 ? 'font-semibold text-rose-800' : 'font-semibold'}>{percent(upside)}</p></div>
              <div><p className="text-xs font-medium text-slate-600">Market Price</p><p className="font-semibold">{currency(hasMarketPrice ? currentPrice : null)}</p></div>
            </div>
            <h4 className="mt-4 text-sm font-semibold">Enterprise-to-Equity Bridge ($M)</h4>
            <dl className="mt-1 divide-y divide-slate-100 text-sm">
              {lines.map(([line, value]) => (
                <div key={line} className="flex justify-between gap-2 py-1.5">
                  <dt>{line}</dt><dd className="font-medium tabular-nums">{currency(value, 1)}</dd>
                </div>
              ))}
            </dl>
          </article>
        );
      })}
    </section>
  );
}

function ForecastTables({ results }) {
  const { fullProjections, terminalProjection, projections, pvForecast } = results;
  return (
    <>
      <section className={panelClass}>
        <h3 className="mb-3 text-lg font-semibold">Projected P&amp;L and Free Cash Flow</h3>
        <div className="overflow-x-auto">
          <table className="workspace-table w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th scope="col" className="sticky left-0 bg-slate-50 p-2 text-left">Line Item ($M)</th>
                {fullProjections.map(({ year }) => <th scope="col" key={year} className="p-2 text-right">{year}</th>)}
                <th scope="col" className="whitespace-nowrap bg-forest-soft p-2 text-right">Terminal Year</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {FORECAST_LINES.map(([key, label]) => (
                <tr key={key} className={key === 'fcf' ? 'font-semibold' : ''}>
                  <th scope="row" className="sticky left-0 whitespace-nowrap bg-white p-2 text-left font-medium">{label}</th>
                  {fullProjections.map((row) => <td key={row.year} className="p-2 text-right tabular-nums">{currency(row[key], 1)}</td>)}
                  <td className="bg-forest-soft p-2 text-right tabular-nums">{currency(terminalProjection?.[key], 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className={panelClass}>
        <h3 className="mb-3 text-lg font-semibold">Present Value of Forecast Cash Flows</h3>
        <div className="overflow-x-auto">
          <table className="workspace-table w-full text-right text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th scope="col" className="p-2 text-left">Fiscal Year</th>
                <th scope="col" className="p-2">Free Cash Flow ($M)</th>
                <th scope="col" className="p-2">Discount Period</th>
                <th scope="col" className="p-2">Discount Factor</th>
                <th scope="col" className="p-2">Present Value ($M)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projections.map(({ year, fcf, discountPeriod, discountFactor, pv }) => (
                <tr key={year} className="tabular-nums">
                  <th scope="row" className="p-2 text-left font-medium">{year}</th>
                  <td className="p-2">{currency(fcf, 1)}</td><td className="p-2">{discountPeriod}</td>
                  <td className="p-2">{discountFactor?.toFixed(4) ?? 'N/A'}</td><td className="p-2">{currency(pv, 1)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-forest-soft font-semibold">
              <tr><th scope="row" colSpan="4" className="p-2 text-left">Total Forecast Present Value</th><td className="p-2">{currency(pvForecast, 1)}</td></tr>
            </tfoot>
          </table>
        </div>
      </section>
    </>
  );
}

export default function DcfTab({ active = true, companyData, dcfAssumptions, onAssumptionsChange, aiAssumptionsStatus, loading }) {
  const [selected, setSelected] = useState('base');
  const [savedScenarios, setSavedScenarios] = useState(() => buildDefaultScenarios(dcfAssumptions, companyData));
  if (!active) return null;
  if (!companyData?.financials?.length) return <AlertBanner type="warning">Financial history is required to build a DCF.</AlertBanner>;

  const scenarios = { ...savedScenarios, [selected]: { ...savedScenarios[selected], assumptions: dcfAssumptions } };
  const summary = calculateScenarioSummary(companyData, scenarios);
  const results = summary.scenarios[selected].dcfResults;
  const { assumptions, projections, validationErrors } = results;
  const update = (patch) => onAssumptionsChange({ ...dcfAssumptions, ...patch });
  const updateProbability = (key, value) => {
    const probability = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : value;
    setSavedScenarios((previous) => ({ ...previous, [key]: { ...previous[key], probability } }));
  };
  const selectScenario = (key) => {
    if (key === selected) return;
    setSavedScenarios(scenarios);
    setSelected(key);
    onAssumptionsChange(scenarios[key].assumptions);
  };

  return (
    <div className="space-y-5">
      {loading ? (
        <AlertBanner>Preparing DCF assumptions…</AlertBanner>
      ) : aiAssumptionsStatus?.source === 'ai' ? (
        <AlertBanner>
          <strong>AI-Generated DCF Assumptions</strong>
          <p>These starting assumptions use historical financials. Adjust any driver to run your own scenarios.</p>
        </AlertBanner>
      ) : aiAssumptionsStatus?.source === 'fallback' && (
        <AlertBanner type="warning">
          Using baseline assumptions derived from historical fundamentals. Customize any driver in the DCF Model.
        </AlertBanner>
      )}

      <section className={panelClass}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">DCF Assumptions</h2>
            <p className="mt-1 text-sm text-slate-600">Each scenario has its own model assumptions.</p>
          </div>
          <div role="group" aria-label="Valuation scenario" className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
            {Object.entries(CASES).map(([key, label]) => {
              const { probability } = scenarios[key];
              return (
                <div key={key} className="flex flex-col items-center gap-1">
                  <button
                    type="button"
                    aria-pressed={key === selected}
                    disabled={loading}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium ${key === selected ? 'bg-forest text-white' : 'text-slate-700 hover:bg-white'}`}
                    onClick={() => selectScenario(key)}
                  >{label} · {Number.isFinite(probability) ? probability : 0}%</button>
                  <label className="flex items-center gap-1 text-xs text-slate-700">
                    <input
                      aria-label={`${label} Probability (%)`}
                      className={`${inputClass} max-w-[4.25rem] text-right`}
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      placeholder="0"
                      value={Number.isFinite(probability) ? probability : ''}
                      disabled={loading}
                      onChange={(event) => updateProbability(key, inputNumber(event))}
                    />
                    %
                  </label>
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-4 rounded-lg bg-slate-50 p-3 tabular-nums">
          <h3 className="text-sm font-semibold">Probability-Weighted Model-Implied Value</h3>
          <p role="status" className="mt-1 text-sm text-slate-600">
            Exit Multiple <strong className="mr-4 text-slate-900">{currency(summary.weightedFairValueExitMultiple)}</strong>
            Perpetuity <strong className="text-slate-900">{currency(summary.weightedFairValuePerpetuity)}</strong>
          </p>
          <p className="mt-1 text-xs text-slate-600">Positive weights are normalized across scenarios. Blank weights count as zero.</p>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            Forecast Horizon
            <select
              className={inputClass}
              disabled={loading}
              value={assumptions.horizon}
              onChange={(event) => onAssumptionsChange(resizeAssumptionsForHorizon(dcfAssumptions, Number(event.target.value), companyData))}
            >
              <option value={5}>5 Years</option>
              <option value={10}>10 Years</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="h-4 w-4 accent-forest" checked={assumptions.midYearConvention} disabled={loading} onChange={(event) => update({ midYearConvention: event.target.checked })} />
            Mid-Year Convention
          </label>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {MODEL_FIELDS.map(([key, label]) => (
            <ModelInput key={key} label={label} value={assumptions[key]} onChange={(value) => update({ [key]: value })} disabled={loading} />
          ))}
        </div>
        <fieldset className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <legend className="mb-2 text-sm font-semibold">Equity Bridge Inputs ($M)</legend>
          {BRIDGE_FIELDS.map(([key, label]) => (
            <ModelInput key={key} label={label} value={assumptions[key]} onChange={(value) => update({ [key]: value })} disabled={loading} />
          ))}
        </fieldset>
      </section>

      {validationErrors.length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {validationErrors.map((error) => <p key={error}>{error}</p>)}
        </div>
      )}
      <ValuationCards results={results} currentPrice={companyData.currentPrice} />
      <WaccBuilder disabled={loading} onApply={(wacc) => update({ wacc })} />
      <DriversTable assumptions={assumptions} edits={dcfAssumptions} years={projections.map(({ year }) => year)} onChange={update} disabled={loading} />
      <ForecastTables results={results} />
      <DcfCommentaryPanel companyData={companyData} results={results} scenarios={summary.scenarios}
        selectedCase={selected} aiAssumptionsStatus={aiAssumptionsStatus} />
      <ReverseDcfCard companyData={companyData} assumptions={assumptions} />
      <SensitivityHeatmaps companyData={companyData} assumptions={assumptions} />
    </div>
  );
}
