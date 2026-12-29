import React from 'react';
import { formatCurrency, formatMultiple, formatNumber, formatPercent, formatSignedCurrency } from '../../utils/formatters';
import { isBankCompany } from '../../utils/valuation/bankValuation';
import { buildBankValuationSummary, parseValuationBands } from '../../utils/valuation/bankValuationSummary';
import { calculateCompsSummary, calculateImpliedValuations, calculateNetDebt, priceUpside } from '../../utils/valuation/comps';
import { calculateDCF } from '../../utils/valuation/dcf';
import { buildFootballFieldData } from '../../utils/valuation/footballField';
import { calculateDDM, calculateEPV, calculateHistoricalMultiplesValuation } from '../../utils/valuation/secondaryValuation';
import { buildPriceTarget } from '../../utils/valuation/priceTarget';
import FootballFieldChart from './FootballFieldChart';
import PriceTargetCard from './PriceTargetCard';
import RevenueBenchmarkBasis from './RevenueBenchmarkBasis';

const BAND_POINTS = ['low', 'mid', 'high'];
const dollars = (value, decimals = 2) =>
  Number.isFinite(value) ? `${value < 0 ? '−' : ''}${formatCurrency(value, decimals)}` : '—';
const percentage = (value) => Number.isFinite(value) ? formatPercent(value) : '—';

function calculateDcfBands(company, results) {
  const assumptions = results?.assumptions;
  if (!Number.isFinite(assumptions?.wacc)) return null;
  const scenarios = [-1, 1].map((offset) => calculateDCF(company, { ...assumptions, wacc: assumptions.wacc + offset }));
  return Object.fromEntries(Object.entries({
    exitMultiple: 'npvPerShareExitMultiple', perpetuity: 'npvPerSharePerpetuity'
  }).map(([method, key]) => {
    const mid = results[key];
    if (!Number.isFinite(mid) || mid <= 0) return [method, null];
    const prices = scenarios.map((scenario) => scenario?.[key]).filter((price) => Number.isFinite(price) && price > 0);
    return [method, { low: Math.min(mid, ...prices), mid, high: Math.max(mid, ...prices) }];
  }));
}

function HistoricalBands({ company, defaults, values, onChange, valuations, bankMetrics }) {
  const bank = Boolean(bankMetrics);
  return (
    <div className="rounded-lg border border-gray-200 p-4">
      <h4 className="font-semibold">{bank ? 'Bank P/E Multiple' : 'Valuation Multiples'}</h4>
      <p className="text-sm text-gray-600 mt-1">{bank
        ? 'Justified P/E uses ROE, sustainable payout and cost of equity (±1 percentage point). It is applied to reported common EPS. Enter bounds to override.'
        : 'EV/EBITDA and P/E use the current multiple ±15%, not observed historical quotes. Enter your own bounds to override them.'}</p>
      {bank && <dl className="my-2 space-y-1 text-sm tabular-nums">
        {[
          ['ROE', percentage(bankMetrics.roe)],
          ['Cost of Equity', percentage(bankMetrics.costOfEquity)],
          ['Long-term growth', percentage(defaults.pe?.longTermGrowth)],
          ['Sustainable payout', percentage(defaults.pe?.sustainablePayout)],
          ['Justified P/E', formatMultiple(defaults.pe?.justifiedPe)],
          ['Current P/E', formatMultiple(bankMetrics.currentPe)]
        ].map(([label, value]) => <div key={label} className="flex gap-2 justify-between">
          <dt>{label}</dt><dd className="font-semibold text-right">{value}</dd>
        </div>)}
      </dl>}
      {Object.entries(bank ? { pe: 'P/E' } : { evEbitda: 'EV/EBITDA', pe: 'P/E', evRevenue: 'EV/Revenue' }).map(([method, name]) => {
        const valuation = valuations[method];
        return (
          <fieldset key={method} className="mt-4">
            <legend className="text-sm font-semibold">{name}</legend>
            {method === 'evRevenue' && <div className="mb-2 text-xs text-gray-600">
              <p>Used when neither EV/EBITDA nor P/E produces a usable range.</p>
              <RevenueBenchmarkBasis valuation={valuation ?? defaults.evRevenue} />
              {defaults.evRevenue && <p className="mt-1">Default midpoint = sector baseline × (1 + YoY growth + gross margin − 40%), bounded to 0.50×–12.00×. Unavailable adjustments are omitted; the default range is ±15%.</p>}
              {!defaults.evRevenue && <p>Requires positive revenue, a comparable share count and at least one of revenue growth or gross margin.</p>}
            </div>}
            <div className="grid grid-cols-3 gap-2">
              {BAND_POINTS.map((point) => (
                <label key={point} className="text-xs capitalize text-gray-600">
                  {point}
                  <input type="number" aria-label={`${name} ${point} multiple`} min="0" step="any"
                    value={values[method]?.[point] ?? ''}
                    placeholder={defaults[method] ? formatNumber(defaults[method].multiples[point], 2) : 'N/M'}
                    onChange={(event) => onChange((previous) => ({
                      ...previous, [method]: { ...previous[method], [point]: event.target.value }
                    }))}
                    className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm" />
                </label>
              ))}
            </div>
            {valuation ? <p className="text-sm mt-2">Midpoint: <strong>{bank
              ? formatSignedCurrency(valuation.mid, 2, company.quoteCurrency ?? company.currency) : dollars(valuation.mid)}</strong> ({percentage(priceUpside(valuation.mid, company.currentPrice))})</p>
              : <p className="text-sm mt-2 text-gray-600">{bank && !defaults.pe
                ? 'P/E is excluded because an independent multiple could not be calculated from the available inputs.'
                : 'Requires positive financial basis and shares, and non-negative multiples ordered Low ≤ Mid ≤ High.'}</p>}
          </fieldset>
        );
      })}
    </div>
  );
}

export function buildValuationSummary({ companyData, dcfAvailable, dcfAssumptions, comps = [], historicalBands = {} }) {
  if (isBankCompany(companyData)) return buildBankValuationSummary({ companyData, comps, historicalBands });
  const bandOverrides = parseValuationBands(historicalBands);
  const defaults = calculateHistoricalMultiplesValuation(companyData);
  const historicalMultiples = calculateHistoricalMultiplesValuation(companyData, bandOverrides);
  const dcfResults = dcfAvailable ? calculateDCF(companyData, dcfAssumptions) : null;
  const firstYearTax = dcfResults?.assumptions.taxRate[0];
  const epv = calculateEPV(companyData, {
    wacc: dcfResults?.assumptions.wacc,
    taxRate: Number.isFinite(firstYearTax) ? firstYearTax / 100 : undefined
  });
  const ddm = calculateDDM(companyData);
  const dcfBands = calculateDcfBands(companyData, dcfResults);
  const compsImplied = calculateImpliedValuations(companyData, calculateCompsSummary(comps));
  const data = buildFootballFieldData({ companyData, dcfResults: dcfBands, compsImplied, historicalMultiples, epv, ddm });
  const consensus = companyData.consensus ?? null;
  const priceTarget = buildPriceTarget({ rows: data.rows, currentPrice: data.currentPrice, consensus });

  return { data, defaults, historicalMultiples, epv, ddm, consensus, priceTarget, effectiveDcfAssumptions: dcfResults?.assumptions,
    isBank: false, bankMetrics: null, bankValuation: null };
}

function BankMethodCard({ title, description, rows, available }) {
  return (
    <div className="rounded-lg border border-gray-200 p-4">
      <h4 className="font-semibold">{title}</h4>
      <p className="text-sm text-gray-600 my-2">{description}</p>
      <dl className="space-y-1 text-sm tabular-nums">
        {rows.map(([label, value]) => <div key={label} className="flex gap-2 justify-between">
          <dt>{label}</dt><dd className="font-semibold text-right">{value}</dd>
        </div>)}
      </dl>
      {!available && <p className="mt-2 text-sm text-gray-600">Insufficient valid inputs for a model-implied value.</p>}
    </div>
  );
}

function BankValuationMethods({ company, metrics, valuations, defaults, historicalBands, onHistoricalBandsChange }) {
  const { pTbv, excessReturn } = valuations;
  const money = (value, decimals = 2) => formatSignedCurrency(value, decimals, company.quoteCurrency ?? company.currency);
  return (
    <section className="workspace-card p-4 sm:p-6">
      <h3 className="font-semibold mb-3">Bank Valuation Methods</h3>
      <div className="grid gap-4 lg:grid-cols-3">
        <BankMethodCard title="P/TBV vs. ROTCE" available={pTbv}
          description="Estimates the multiple of tangible book justified by the bank’s return on tangible common equity."
          rows={[
            ['ROTCE', percentage(metrics.rotce)],
            [`TBV/share${metrics.tbvEstimated && Number.isFinite(metrics.tbvPerShare) ? ' (est.)' : ''}`, money(metrics.tbvPerShare)],
            ['Cost of Equity', percentage(metrics.costOfEquity)],
            ['Long-term growth', percentage(pTbv?.longTermGrowth)],
            ['Justified P/TBV', formatMultiple(pTbv?.justifiedPTbv)],
            ['Current P/TBV', formatMultiple(metrics.currentPTbv)],
            ['Implied midpoint per share', money(pTbv?.mid)]
          ]} />
        <BankMethodCard title="Excess Return Model" available={excessReturn}
          description="Adds the present value of returns above the cost of equity to beginning tangible common equity."
          rows={[
            [`Beginning TCE (M)${metrics.tbvEstimated && Number.isFinite(metrics.tangibleCommonEquity) ? ' (est.)' : ''}`, money(metrics.tangibleCommonEquity, 1)],
            ['ROTCE', percentage(metrics.rotce)],
            ['Cost of Equity', percentage(metrics.costOfEquity)],
            ['Forecast horizon', excessReturn ? `${excessReturn.horizon} years` : '—'],
            ['Terminal excess return (M)', money(excessReturn?.terminalExcessReturn, 1)],
            ['Implied midpoint per share', money(excessReturn?.mid)]
          ]} />
        <HistoricalBands bankMetrics={metrics} company={company} defaults={defaults} values={historicalBands}
          onChange={onHistoricalBandsChange} valuations={valuations} />
      </div>
    </section>
  );
}

export default function ValuationSummaryTab({ companyData, dcfAvailable, dcfAssumptions, comps, historicalBands, onHistoricalBandsChange }) {
  const { data, defaults, historicalMultiples, epv, ddm, consensus, priceTarget, isBank, bankMetrics, bankValuation } = buildValuationSummary({
    companyData, dcfAvailable, dcfAssumptions, comps, historicalBands
  });
  return (
    <div className="space-y-6">
      <PriceTargetCard priceTarget={priceTarget} consensus={consensus} analystConsensusMeta={companyData.analystConsensusMeta}
        currentPrice={data.currentPrice} currency={companyData.quoteCurrency} estimateCurrency={companyData.currency}
        unavailableReason={isBank ? 'A model-implied value needs at least one valid bank valuation estimate.' : undefined} />

      <section className="workspace-card p-4 sm:p-6">
        <h2 className="text-xl font-semibold">Valuation Football Field</h2>
        <p className="text-sm text-gray-600 mt-1">Implied equity value per share for {companyData.ticker} across available methods.</p>
        <FootballFieldChart data={data} />
        {((!isBank && calculateNetDebt(companyData) === null) || comps.some(({ isDemo }) => isDemo)) && <p className="mt-4 text-xs text-gray-600">
          {!isBank && calculateNetDebt(companyData) === null && 'Net debt is unavailable; enterprise methods assume a zero adjustment.'}
          {comps.some(({ isDemo }) => isDemo) && ' Comps bands include illustrative demo peers.'}
        </p>}
      </section>

      <section className="workspace-card p-4 sm:p-6">
        <h3 className="font-semibold mb-3">Valuation Reconciliation Summary</h3>
        <div className="overflow-x-auto">
          <table className="workspace-table w-full text-sm whitespace-nowrap tabular-nums">
            <thead className="bg-gray-50"><tr>
              {['Method', 'Low', 'Mid', 'High', 'Upside/Downside'].map((label, index) => <th key={label} scope="col" className={index ? 'p-3 text-right' : 'p-3 text-left'}>{label}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-gray-100">
              {data.rows.map((row) => <tr key={row.id}>
                <th scope="row" className="text-left p-3">{row.label}</th>
                {BAND_POINTS.map((point) => <td key={point} className={`p-3 text-right${point === 'mid' ? ' font-semibold' : ''}`}>{dollars(row[point])}</td>)}
                <td className="p-3 text-right">{percentage(row.upsideMid)}</td>
              </tr>)}
              {!data.rows.length && <tr><td colSpan={5} className="p-3 text-gray-600">No valuation methods have complete, positive estimates.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-gray-600">Upside/downside uses the midpoint. {isBank
          ? 'Bank model bands vary cost of equity by ±1 percentage point where valid.'
          : 'DCF bands vary WACC by ±1 percentage point where valid.'}</p>
      </section>

      {isBank ? <BankValuationMethods company={companyData} metrics={bankMetrics} valuations={bankValuation}
        defaults={defaults} historicalBands={historicalBands} onHistoricalBandsChange={onHistoricalBandsChange} /> : (
      <section className="workspace-card p-4 sm:p-6">
        <h3 className="font-semibold mb-3">Secondary Valuation Methods</h3>
        <div className="grid gap-4 lg:grid-cols-3">
          <HistoricalBands company={companyData} defaults={defaults} values={historicalBands} onChange={onHistoricalBandsChange} valuations={historicalMultiples} />
          <div className="rounded-lg border border-gray-200 p-4">
            <h4 className="font-semibold">Earnings Power Value</h4>
            <p className="text-sm text-gray-600 my-2">Capitalizes average reported EBIT using the DCF’s first-year tax rate and WACC, with no growth.</p>
            {epv ? <dl className="space-y-1 text-sm tabular-nums">
              {[
                ['Normalized EBIT ($M)', dollars(epv.normalizedEBIT, 1)], ['Tax rate', percentage(epv.taxRate * 100)],
                ['WACC', percentage(epv.wacc)], ['After-tax EBIT ($M)', dollars(epv.nopat, 1)],
                ['Enterprise value ($M)', dollars(epv.enterpriseValue, 1)], ['Net debt ($M)', dollars(epv.netDebt, 1)],
                ['Equity value ($M)', dollars(epv.equityValue, 1)], ['Midpoint per share', dollars(epv.mid)]
              ].map(([label, value]) => <div key={label} className="flex gap-2 justify-between"><dt>{label}</dt><dd className="font-semibold">{value}</dd></div>)}
            </dl> : <p className="text-sm text-gray-600">Requires positive normalized EBIT and shares, a valid tax rate, and a WACC above 1%.</p>}
          </div>
          <div className="rounded-lg border border-gray-200 p-4">
            <h4 className="font-semibold">Dividend Discount Model</h4>
            <p className="text-sm text-gray-600 my-2">Gordon Growth model using the last reported annual dividend and constant dividend growth.</p>
            {ddm ? <dl className="space-y-1 text-sm tabular-nums">
              {[
                ['Latest dividend per share', dollars(ddm.dividendPerShare)], ['Next dividend per share', dollars(ddm.nextDividendPerShare)],
                ['Cost of equity', percentage(ddm.costOfEquity)], ['Dividend growth', percentage(ddm.dividendGrowth)],
                ['Midpoint per share', dollars(ddm.mid)]
              ].map(([label, value]) => <div key={label} className="flex gap-2 justify-between"><dt>{label}</dt><dd className="font-semibold">{value}</dd></div>)}
            </dl> : <p className="text-sm text-gray-600">Not available without a positive annual dividend and valid shares outstanding.</p>}
          </div>
        </div>
      </section>
      )}
    </div>
  );
}
