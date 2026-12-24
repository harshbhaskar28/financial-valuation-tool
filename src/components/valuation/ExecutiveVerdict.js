import React from 'react';
import { ArrowRight, Calculator, ChartNoAxesCombined, DollarSign, FileSpreadsheet, FileText, Table2 } from 'lucide-react';
import { buildBankThesisRisks, buildFallbackDriverCommentary } from '../../utils/financials/driverSummary';
import { computeCommonSize } from '../../utils/financials/ratios';
import { formatMultiple, formatNullablePercent, formatSignedCurrency, hasCurrencyMismatch } from '../../utils/formatters';
import { computeBankMetrics, isBankCompany } from '../../utils/valuation/bankValuation';
import { calculateNetDebt } from '../../utils/valuation/comps';
import { buildPriceTarget } from '../../utils/valuation/priceTarget';
import AiMemoPanel from '../financials/AiMemoPanel';
import PriceTargetCard from './PriceTargetCard';
import RevenueBenchmarkBasis from './RevenueBenchmarkBasis';

const riskMetrics = { revenue: 'Revenue YoY', costAndMargin: 'EBITDA margin YoY', workingCapital: 'Increase in operating NWC', capexAndFcf: 'Free cash flow YoY' };
const marginRisk = (label, income, marginLabel, amount) => {
  const margin = computeCommonSize(amount, income.revenue);
  return { label, value: margin === null ? null : `${marginLabel} ${formatNullablePercent(margin)}` };
};
const deepDives = [
  ['dcf', 'DCF Model', 'Edit assumptions and stress-test scenarios.', Calculator],
  ['financials', 'Financials', 'Explore the full income, balance sheet, and cash flow statements.', FileText],
  ['summary', 'P&L & FCF Summary', 'Trace margins, working capital, and cash conversion.', Table2],
  ['comps', 'Comps Analysis', 'Benchmark valuation against selected peers.', DollarSign],
  ['valuation', 'Football Field', 'Compare value ranges across methods.', ChartNoAxesCombined],
  ['exports', 'Exports', 'Open model downloads for Excel, PDF, and CSV.', FileSpreadsheet]
];

export default function ExecutiveVerdict({
  company, analyst, loading, valuation, dcfActive, comps, onTabChange,
  isDemoData, assumptionsSource, editedAssumptions, chatSlotRef
}) {
  const mismatch = hasCurrencyMismatch(company);
  const consensus = company.consensus ?? null;
  const isBank = isBankCompany(company);
  const { priceTarget, effectiveDcfAssumptions, bankMetrics } = valuation
    ?? { priceTarget: buildPriceTarget({ currentPrice: company.currentPrice, consensus, isBank, includeComps: comps.length > 0 }),
      bankMetrics: isBank ? computeBankMetrics(company) : null };
  const activeGroups = priceTarget.groups.filter(({ methodCount }) => methodCount > 0);
  const compsActive = activeGroups.some(({ id }) => id === 'comps');
  const revenueMultiple = valuation?.data.rows.some(({ id }) => id === 'benchmark-evRevenue');
  const usesModelAssumptions = dcfActive || activeGroups.some(({ id, methodCount }) =>
    id === 'secondary' && methodCount > Number(Boolean(revenueMultiple)));
  const baseline = !isBank && usesModelAssumptions && assumptionsSource !== 'ai' && !editedAssumptions;
  const hasDemoPeers = comps.some(({ isDemo }) => isDemo === true);
  const preliminary = priceTarget.target !== null && (baseline || isDemoData || hasDemoPeers);
  const dcfBasis = editedAssumptions ? 'Customized assumptions' : baseline ? 'Baseline assumptions' : 'AI-assisted assumptions';
  const { annual, quarterly, ltm } = company.statements;
  const periods = ltm ? [ltm] : annual.length ? annual : quarterly;
  const drivers = buildFallbackDriverCommentary(company, periods);
  const observations = Object.values(drivers.categories).filter(({ bullets }) => bullets.length);
  const risks = analyst.memo?.memo.risks ?? [];
  const bankRisks = !risks.length && isBank ? buildBankThesisRisks(company, periods) : [];
  const riskSignals = isBank ? [] : Object.entries(drivers.categories).flatMap(([key, { impact, bullets, metricBadge, riskSignal }]) => {
    if (impact !== 'negative') return [];
    const signals = riskSignal ? [{ label: 'Cash flow', value: riskSignal }] : [];
    if (!bullets.length || (riskSignal && !/^[-−]/.test(metricBadge))) return signals;
    if (key === 'capexAndFcf' && !metricBadge.endsWith('%')) {
      return [...signals, { label: 'Free cash flow change', value: `${metricBadge} YoY` }];
    }
    return [...signals, { label: riskMetrics[key], value: metricBadge }];
  });
  const latestPeriod = periods[periods.length - 1];
  const income = isBank || latestPeriod?.missingStatements.includes('incomeStatement') ? null : latestPeriod?.incomeStatement;
  if (income?.ebit < 0) riskSignals.unshift(marginRisk('Reported operating loss', income, 'Operating margin', income.ebit));
  else if (income?.ebitda < 0) riskSignals.unshift(marginRisk('Negative EBITDA', income, 'EBITDA margin', income.ebitda));

  return (
    <div className="min-w-0 space-y-5">
      <div className="pt-1">
        <p className="eyebrow">Company research</p>
        <h2 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">Executive Verdict</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">See what the numbers imply, what’s driving the business, and where the thesis could break.</p>
      </div>

      <div role="region" aria-label="Valuation and company questions" className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <PriceTargetCard
          compact preliminary={preliminary} pending={loading && !mismatch}
          priceTarget={priceTarget} consensus={consensus} analystConsensusMeta={company.analystConsensusMeta}
          currentPrice={company.currentPrice} currency={company.quoteCurrency}
          estimateCurrency={company.currency}
          unavailableReason={mismatch ? 'The model cannot compare prices when the reporting and quote currencies differ.'
            : isBank ? 'A model-implied value needs at least one valid bank valuation estimate.' : undefined}
        >
          {!loading && (
            <div className="mt-4 rounded-lg border border-line bg-gray-50 p-3 sm:p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink">Model Basis &amp; Support</h3>
              <div className="mt-2 grid gap-3 text-sm text-muted sm:grid-cols-2">
                <div>
                  {isBank ? (
                    <>
                      <p><span className="inline-block rounded-md bg-forest-soft px-2 py-0.5 text-xs font-bold text-forest">Bank Valuation Framework</span></p>
                      <p className="mt-1.5 tabular-nums">
                        ROTCE {formatNullablePercent(bankMetrics.rotce)} · TBV/sh {formatSignedCurrency(bankMetrics.tbvPerShare, 2, company.currency ?? company.statements.currency)}
                        {bankMetrics.tbvEstimated && Number.isFinite(bankMetrics.tbvPerShare) ? ' (est.)' : ''} · Cost of Equity {formatNullablePercent(bankMetrics.costOfEquity)}
                      </p>
                      <button type="button" className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-forest hover:underline" onClick={() => onTabChange('valuation')}>Inspect bank model <ArrowRight size={13} aria-hidden="true" /></button>
                    </>
                  ) : dcfActive ? (
                    <>
                      <p><span className={`inline-block rounded-md px-2 py-0.5 text-xs font-bold ${baseline ? 'bg-amber-100 text-amber-900' : 'bg-forest-soft text-forest'}`}>{dcfBasis}</span></p>
                      <p className="mt-1.5 tabular-nums">
                        WACC {formatNullablePercent(effectiveDcfAssumptions.wacc)} · Terminal growth {formatNullablePercent(effectiveDcfAssumptions.terminalGrowth)} · Exit multiple {formatMultiple(effectiveDcfAssumptions.exitMultiple, 1)}
                      </p>
                      <button type="button" className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-forest hover:underline" onClick={() => onTabChange('dcf')}>Tune in DCF <ArrowRight size={13} aria-hidden="true" /></button>
                    </>
                  ) : <p>Discounted cash flow is not contributing{mismatch ? ' because the reporting and quote currencies differ.' : ' because neither DCF method produced a usable positive estimate.'}</p>}
                  {revenueMultiple && (
                    <div className="mt-1.5">
                      <RevenueBenchmarkBasis valuation={valuation.historicalMultiples.evRevenue} />
                      {calculateNetDebt(company) === null && <p className="mt-1">Net debt is unavailable, so EV/Revenue assumes a zero net-debt adjustment.</p>}
                    </div>
                  )}
                </div>
                <div>
                  <p className="font-semibold text-ink">{activeGroups.length} of {priceTarget.groups.length} valuation approaches active</p>
                  {activeGroups.length > 0 && <p className="mt-1.5">Equally weighted: {activeGroups.map(({ label }) => label).join(' · ')}</p>}
                  {!comps.length && <p className="mt-1">Peer comps not added. <button type="button" className="inline-flex items-center gap-1 text-xs font-bold text-forest hover:underline" onClick={() => onTabChange('comps')}>Add Comps <ArrowRight size={13} aria-hidden="true" /></button></p>}
                  {comps.length > 0 && !compsActive && <p className="mt-1">Added peers do not produce a usable valuation.</p>}
                </div>
              </div>
              {(isDemoData || hasDemoPeers) && (
                <p className="mt-3 rounded-md bg-amber-50 px-2 py-1.5 text-xs font-semibold text-amber-900">
                  {[isDemoData && 'Company data is illustrative', hasDemoPeers && (compsActive ? 'Includes illustrative demo peer data' : 'Added peers include illustrative demo data')].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          )}
        </PriceTargetCard>
        <div ref={chatSlotRef} className="min-w-0" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <section aria-labelledby="business-drivers" className="workspace-card p-4 sm:p-6">
          <h3 id="business-drivers" className="text-lg font-bold">Key Business Drivers</h3>
          <p className="mt-1 text-sm text-muted">{drivers.headline}</p>
          {observations.length ? (
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              {observations.map(({ title, bullets }) => (
                <div key={title} className="rounded-lg bg-gray-50 p-3">
                  <dt className="text-sm font-bold">{title}</dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-muted">{bullets[0].text}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="mt-3 text-sm text-muted">There aren’t enough reported metrics to identify business drivers.</p>}
        </section>
        <section aria-labelledby="thesis-risks" className="workspace-card p-4 sm:p-6">
          <h3 id="thesis-risks" className="text-lg font-bold">Key Thesis Risks</h3>
          {riskSignals.length > 0 && (
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted">
              {riskSignals.map(({ label, value }) => <li key={label}><strong className="text-ink">{label}{value ? ':' : ''}</strong>{value && ` ${value}`}</li>)}
            </ul>
          )}
          {risks.length > 0 ? (
            <>
              <p className="mt-1 text-sm text-muted">From {analyst.memo.fallback ? analyst.memo.label : 'the AI investment memo'}</p>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted">
                {risks.map((risk, index) => <li key={index}>{risk}</li>)}
              </ul>
            </>
          ) : isBank ? (
            <>
              <p className="mt-1 text-sm text-muted">From reported bank financials. Generate a memo below for a broader review.</p>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted">
                {bankRisks.map((risk) => <li key={risk}>{risk}</li>)}
              </ul>
            </>
          ) : <p className="mt-3 text-sm leading-relaxed text-muted">
            {riskSignals.length > 0 ? 'These signals come from the financial statements. ' : 'The available figures don’t establish company-specific thesis risks. '}
            Generate a memo below for a broader review.
          </p>}
        </section>
      </div>

      <AiMemoPanel company={company} analyst={analyst} disabled={loading} overview />
      <section aria-labelledby="deep-dive-heading" className="workspace-card p-4 sm:p-5">
        <h3 id="deep-dive-heading" className="text-lg font-bold">Go deeper into the model</h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {deepDives.map(([id, label, description, Icon]) => (
            <button key={id} type="button" aria-labelledby={`title-${id}`} aria-describedby={`detail-${id}`}
              onClick={() => onTabChange(id === 'exports' ? 'dcf' : id)} className="flex items-start gap-2.5 rounded-lg border border-line px-3 py-3 text-left transition-colors hover:border-forest-line hover:bg-forest-soft">
              <Icon size={17} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" />
              <span className="flex-1">
                <span id={`title-${id}`} className="block text-sm font-bold">{isBank && id === 'dcf' ? 'Bank Model' : label}</span>
                <span id={`detail-${id}`} className="mt-1 block text-xs text-muted">{isBank && id === 'dcf'
                  ? 'Unlevered DCF is replaced by Excess Return & P/TBV vs. ROTCE.' : description}</span>
              </span>
              <ArrowRight size={15} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
