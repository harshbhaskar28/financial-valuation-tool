import React from 'react';
import { ArrowRight, ChartNoAxesCombined, FileSpreadsheet } from 'lucide-react';
import { buildFallbackDriverCommentary } from '../../utils/financials/driverSummary';
import { hasCurrencyMismatch } from '../../utils/formatters';
import { buildPriceTarget } from '../../utils/valuation/priceTarget';
import AiMemoPanel from '../financials/AiMemoPanel';
import PriceTargetCard from './PriceTargetCard';
import { buildValuationSummary } from './ValuationSummaryTab';

const riskMetrics = { revenue: 'Revenue YoY', costAndMargin: 'EBITDA margin YoY', workingCapital: 'Increase in operating NWC', capexAndFcf: 'Free cash flow YoY' };

export default function ExecutiveVerdict({ company, analyst, loading, dcfAvailable, dcfAssumptions, comps, historicalBands, onTabChange }) {
  const mismatch = hasCurrencyMismatch(company);
  const consensus = company.consensus ?? null;
  const { priceTarget } = mismatch || loading
    ? { priceTarget: buildPriceTarget({ currentPrice: company.currentPrice, consensus }) }
    : buildValuationSummary({ companyData: company, dcfAvailable, dcfAssumptions, comps, historicalBands });
  const { annual, quarterly, ltm } = company.statements;
  const periods = ltm ? [ltm] : annual.length ? annual : quarterly;
  const drivers = buildFallbackDriverCommentary(company, periods);
  const observations = Object.values(drivers.categories).filter(({ bullets }) => bullets.length);
  const risks = analyst.memo?.memo.risks ?? [];
  const riskSignals = Object.entries(drivers.categories).filter(([, { impact, bullets }]) => impact === 'negative' && bullets.length);

  return (
    <div className="min-w-0 space-y-5">
      <div className="pt-1">
        <p className="eyebrow">Company research</p>
        <h2 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">Executive Verdict</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">See what the numbers imply, what’s driving the business, and where the thesis could break.</p>
      </div>

      <PriceTargetCard
        compact pending={loading && !mismatch}
        priceTarget={priceTarget} consensus={consensus}
        currentPrice={company.currentPrice} currency={company.quoteCurrency}
        unavailableReason={mismatch ? 'The model cannot compare prices when the reporting and quote currencies differ.' : undefined}
      />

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
          {risks.length > 0 ? (
            <>
              <p className="mt-1 text-sm text-muted">From {analyst.memo.fallback ? analyst.memo.label : 'the AI investment memo'}</p>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted">
                {risks.map((risk, index) => <li key={index}>{risk}</li>)}
              </ul>
            </>
          ) : (
            <>
              {riskSignals.length > 0 && (
                <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted">
                  {riskSignals.map(([key, { metricBadge }]) => <li key={key}><strong className="text-ink">{riskMetrics[key]}:</strong> {metricBadge}</li>)}
                </ul>
              )}
              <p className="mt-3 text-sm leading-relaxed text-muted">
                {riskSignals.length > 0 ? 'These signals come from the financial statements. ' : 'The available figures don’t establish company-specific thesis risks. '}
                Generate a memo below for a broader review.
              </p>
            </>
          )}
        </section>
      </div>

      <AiMemoPanel company={company} analyst={analyst} disabled={loading} overview />
      <div className="workspace-card flex flex-wrap items-center gap-3 p-4 sm:p-5">
        <div className="mr-auto">
          <h3 className="font-bold">Go deeper into the model</h3>
          <p className="mt-1 text-sm text-muted">Edit assumptions, reconcile valuation methods, or download your work.</p>
        </div>
        <button type="button" className="action-secondary" onClick={() => onTabChange('valuation')}>
          <ChartNoAxesCombined size={16} aria-hidden="true" /> Explore valuation ranges
        </button>
        <button type="button" className="action-primary" onClick={() => onTabChange('dcf')}>
          <FileSpreadsheet size={16} aria-hidden="true" /> Model &amp; exports <ArrowRight size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
