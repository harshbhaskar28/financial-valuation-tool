import { computeCagr, computeCommonSize } from '../financials/ratios';
import { formatNullablePercent as pct, formatMultiple, formatSignedCurrency, hasCurrencyMismatch } from '../formatters';
import { calculateDCF } from './dcf';

const CASES = { base: 'Base', bull: 'Bull', bear: 'Bear' };
const last = (rows) => rows?.[rows.length - 1];
const finite = (value) => Number.isFinite(value) ? value : null;
const ratio = (numerator, denominator) =>
  Number.isFinite(numerator) && Number.isFinite(denominator) && denominator > 0 ? finite(numerator / denominator) : null;
const positive = (value) => Number.isFinite(value) && value > 0;
const path = (start, end) => start === end ? pct(start) : `${pct(start)} → ${pct(end)}`;
const changeInBps = (start, end) => {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'comparison unavailable';
  const bps = Math.round((end - start) * 100);
  return bps ? `${bps > 0 ? '+' : '−'}${Math.abs(bps).toLocaleString('en-US')} bps` : 'flat';
};
const shareOfEv = (pv, ev) => positive(ev) ? computeCommonSize(pv, ev) : null;
const average = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

function conversionCommentary(historical, forecast) {
  const years = forecast.filter(({ fcf, ebitda }) => Number.isFinite(computeCommonSize(fcf, ebitda)));
  const conversion = average(years.map(({ fcf, ebitda }) => computeCommonSize(fcf, ebitda)));
  if (conversion === null) return ['Forecast FCF / EBITDA conversion is unavailable.'];

  const summary = `Forecast FCF / EBITDA conversion averages ${pct(conversion)} across years with positive EBITDA.`;
  const reported = computeCommonSize(historical?.fcf, historical?.ebitda);
  if (reported === null || Math.abs(conversion - reported) < 5) return [summary];

  const gap = Math.abs(conversion - reported).toFixed(1);
  const comparison = `${summary} That is ${gap} percentage points ${conversion < reported ? 'below' : 'above'} the latest fiscal year’s reported FCF conversion of ${pct(reported)}.`;
  const impact = (key) => {
    const rates = years.map((year) => computeCommonSize(year[key], year.ebitda));
    return rates.every(Number.isFinite) ? -average(rates) : null;
  };
  const tax = impact('tax');
  const capex = impact('capex');
  const nwc = impact('nwcChange');
  const historicalCapex = computeCommonSize(historical?.capex, historical?.ebitda);
  const points = (value) => `${value < 0 ? '−' : value > 0 ? '+' : ''}${Math.abs(value).toFixed(1)} pts`;
  const bridge = [tax, capex, nwc].every(Number.isFinite)
    ? `Starting from 100% of EBITDA, average modeled operating taxes (${points(tax)}), CapEx (${points(capex)}) and working capital (${points(nwc)}${nwc === 0 ? '' : nwc > 0 ? '; cash release' : '; cash use'}) explain the forecast conversion. `
    : '';
  const capexComparison = capex !== null && historicalCapex !== null
    ? `CapEx is ${pct(-capex)} of forecast EBITDA versus ${pct(historicalCapex)} in the latest fiscal year. ` : '';
  return [comparison, `${bridge}${capexComparison}Reported FCF (operating cash flow less CapEx) and modeled unlevered FCF are not directly comparable: reported cash flow can reflect stock-based compensation add-backs, cash interest and tax timing, which the forecast does not model separately. The available figures do not isolate their contribution to the gap.`];
}

function impliedGrowth(results, terminalYear) {
  const { tvExitMultiple: tv, assumptions: { wacc } } = results;
  if (!positive(tv) || !Number.isFinite(wacc) || !terminalYear) return null;
  const { nopat, da, capex, nwcBalance } = terminalYear;
  if (![nopat, da, capex, nwcBalance].every(Number.isFinite)) return null;
  // Next-year FCF at growth g is (NOPAT + D&A − CapEx) × (1 + g) − NWC × g.
  const beforeNwc = nopat + da - capex;
  const denominator = tv + beforeNwc - nwcBalance;
  const rate = denominator ? (tv * wacc / 100 - beforeNwc) / denominator * 100 : null;
  return Number.isFinite(rate) && rate > -100 && rate < wacc ? rate : null;
}

export function buildDcfCommentary({
  companyData, results, scenarios = {}, selectedCase = 'base', caseLabels = CASES, aiAssumptionsStatus
} = {}) {
  const emptyChecks = {
    pvForecastShareExit: null, pvTvShareExit: null, pvForecastSharePerp: null, pvTvSharePerp: null,
    impliedPgrFromExit: null, impliedExitMultipleFromPerp: null, takeaway: 'Model-implied value is unavailable.'
  };
  if (!results?.assumptions || !results.fullProjections?.length) {
    return { approachSummary: [], forecastCommentary: [], valuationChecks: emptyChecks };
  }

  const { assumptions, fullProjections: forecast, terminalProjection, bridge } = results;
  const { horizon, revenueGrowth, ebitdaMargin, capexRate, nwcRate, taxRate,
    wacc, midYearConvention, exitMultiple, terminalGrowth, sharesOutstanding } = assumptions;
  const history = companyData?.financials ?? [];
  const historical = last(history);
  const historicalYear = historical?.year;
  const fiscalPeriod = last(companyData?.statements?.annual)?.date ?? historicalYear ?? 'unavailable';
  const start = history[0];
  const historicCagr = positive(historical?.revenue)
    ? computeCagr(start?.revenue, historical.revenue, historicalYear - start?.year) : null;
  const lastForecast = last(forecast);
  const fiveYearCagr = positive(forecast[4]?.revenue) ? computeCagr(historical?.revenue, forecast[4].revenue, 5) : null;
  const forecastCagr = positive(lastForecast.revenue) ? computeCagr(historical?.revenue, lastForecast.revenue, horizon) : null;
  const historicalMargin = positive(historical?.revenue) ? computeCommonSize(historical.ebitda, historical.revenue) : null;
  const grossMargin = finite(results.grossMargin * 100);
  const opexRate = (margin) => grossMargin !== null && Number.isFinite(margin) ? grossMargin - margin : null;
  const modelCurrency = companyData?.currency ?? companyData?.statements?.currency ?? null;
  const quoteCurrency = companyData?.quoteCurrency ?? modelCurrency;
  const price = (value, currency = modelCurrency) => formatSignedCurrency(value, 2, currency);
  const amount = (value) => Number.isFinite(value) ? `${formatSignedCurrency(value, 1, modelCurrency)}M` : '—';
  const operatingCases = Object.entries(caseLabels).flatMap(([key, label]) => {
    const scenario = scenarios[key];
    const caseResults = key === selectedCase ? results
      : scenario?.dcfResults ?? (scenario?.assumptions ? calculateDCF(companyData, scenario.assumptions) : null);
    if (!caseResults) return [];
    const { revenueGrowth, ebitdaMargin } = caseResults.assumptions;
    const weight = Number.isFinite(scenario?.probability) ? ` · ${pct(scenario.probability, 0)} weight` : '';
    return [`${label}${key === selectedCase && key !== 'active' ? ' (active)' : ''}${weight}: growth ${path(revenueGrowth[0], last(revenueGrowth))}; ${pct(last(ebitdaMargin))} terminal EBITDA margin; ${price(caseResults.npvPerShareExitMultiple)} exit / ${price(caseResults.npvPerSharePerpetuity)} perpetuity per share.`];
  });
  const checkExit = results.npvPerShareExitMultiple;
  const checkPerp = results.npvPerSharePerpetuity;
  const impliedPgrFromExit = impliedGrowth(results, lastForecast);
  const impliedExitMultipleFromPerp = ratio(results.tvPerpetuity, terminalProjection?.ebitda);
  const terminalMethodsDisagree = impliedPgrFromExit !== null && impliedExitMultipleFromPerp !== null
    && positive(results.tvPerpetuity) && Number.isFinite(terminalGrowth) && Number.isFinite(exitMultiple)
    && (Math.abs(impliedPgrFromExit - terminalGrowth) >= 0.5 || Math.abs(impliedExitMultipleFromPerp - exitMultiple) >= 1);
  const terminalComparison = terminalMethodsDisagree
    ? ` The terminal methods disagree: the Exit Multiple implies ${pct(impliedPgrFromExit, 2)} perpetual growth vs. ${pct(terminalGrowth, 2)} assumed, and Perpetuity Growth implies ${formatMultiple(impliedExitMultipleFromPerp, 2)} vs. ${formatMultiple(exitMultiple, 2)} assumed. ${results.tvExitMultiple > results.tvPerpetuity ? 'Exit Multiple' : 'Perpetuity Growth'} is the more aggressive terminal assumption because it produces the higher undiscounted terminal value.`
    : '';
  const marketPrice = companyData?.currentPrice;
  const validMarket = positive(marketPrice);
  const currencyMismatch = hasCurrencyMismatch({ currency: modelCurrency, quoteCurrency });
  const historicalBaseline = aiAssumptionsStatus?.source === 'fallback';
  const wideGap = validMarket && !currencyMismatch && [checkExit, checkPerp].some((value) =>
    Number.isFinite(value) && Math.abs(value / marketPrice - 1) > 0.25);
  const comparison = (value) => {
    const gap = (value / marketPrice - 1) * 100;
    if (!Number.isFinite(value) || !validMarket || currencyMismatch || !Number.isFinite(gap)) return '';
    return Math.abs(gap) < 0.05 ? ' (in line with market)' : ` (${pct(Math.abs(gap))} ${gap > 0 ? 'above' : 'below'} market)`;
  };
  const takeaway = Number.isFinite(checkExit) || Number.isFinite(checkPerp)
    ? `${caseLabels[selectedCase] ?? 'Active Case'} model-implied value per share: ${price(checkExit)} under Exit Multiple${comparison(checkExit)} vs. ${price(checkPerp)} under Perpetuity Growth${comparison(checkPerp)}. ${!validMarket
      ? 'No positive market quote is available for comparison.' : currencyMismatch
        ? `Market price is ${price(marketPrice, quoteCurrency)}; currencies differ, so no relative comparison is shown.`
        : `Current market price: ${price(marketPrice, quoteCurrency)}.`}${historicalBaseline && wideGap
      ? ' The gap under these baseline assumptions is sensitive to WACC and terminal inputs.' : ''}${terminalComparison}`
    : emptyChecks.takeaway;

  return {
    approachSummary: [
      { label: 'Methodology', detail: `Standalone ${horizon}-year unlevered DCF. Forecast free cash flow to the firm and cross-check terminal value using Exit Multiple and Perpetuity Growth.` },
      { label: 'P&L & Cash Flow Drivers', detail: `Latest fiscal revenue of ${amount(historical?.revenue)} and ${pct(historicalMargin)} EBITDA margin anchor the model. Revenue reaches ${amount(lastForecast.revenue)} at a ${pct(last(ebitdaMargin))} margin in the final forecast year; taxes, reinvestment and changes in NWC convert EBITDA to unlevered FCF.` },
      { label: 'Operating Cases', detail: `Year 1 → final forecast-year revenue growth, final EBITDA margin and model-implied values per share.\n${operatingCases.join('\n')}` },
      { label: 'Discount Rate', detail: `${pct(wacc, 2)} WACC; mid-year convention ${midYearConvention ? 'on' : 'off'}. Sensitivity tables include ±100 bps around the active WACC.` },
      { label: 'Valuation Date & Bridge', detail: `Latest fiscal period: ${fiscalPeriod}. The model deducts ${amount(bridge?.netDebt)} net debt, ${amount(bridge?.preferredStock)} preferred stock and ${amount(bridge?.minorityInterest)} minority interest from EV, then divides by ${positive(sharesOutstanding) ? `${sharesOutstanding.toLocaleString('en-US', { maximumFractionDigits: 2 })}M` : '—'} shares (model’s diluted-share input).` },
      { label: 'Additional Assumptions', detail: `Effective operating tax rate (Year 1 → final year): ${path(taxRate[0], last(taxRate))}. Terminal value uses ${formatMultiple(exitMultiple, 1)} next-year EBITDA or ${pct(terminalGrowth)} perpetuity growth.${historicalBaseline
        ? ' Historical-baseline heuristics, rather than company-specific AI estimates, are the starting point for the editable assumptions.' : ''}` }
    ],
    forecastCommentary: [
      { number: 1, title: 'Revenue growth driven by', bullets: [
        `Historical revenue CAGR: ${pct(historicCagr)}. Modeled growth is ${pct(revenueGrowth[0])} in Year 1 and ${pct(last(revenueGrowth))} in the final forecast year before the model applies ${pct(terminalGrowth)} in perpetuity.`,
        `5-year forecast revenue CAGR: ${pct(fiveYearCagr)}.${horizon > 5 ? ` Full ${horizon}-year forecast CAGR: ${pct(forecastCagr)}.` : ''}`
      ] },
      { number: 2, title: 'Gross margin & cost structure', bullets: [
        `Gross margin is held at ${pct(grossMargin)} across the forecast, anchored to the latest fiscal year. Implied OpEx excluding D&A is ${path(opexRate(ebitdaMargin[0]), opexRate(last(ebitdaMargin)))} of revenue (Year 1 → final year).`
      ] },
      { number: 3, title: 'EBITDA margin trajectory', bullets: [
        `Latest fiscal margin of ${pct(historicalMargin)} compares with ${pct(ebitdaMargin[0])} in Year 1 and ${pct(last(ebitdaMargin))} in the final forecast year (${changeInBps(historicalMargin, last(ebitdaMargin))} vs. latest fiscal year).`
      ] },
      { number: 4, title: 'Cash flow item assumptions', bullets: [
        `CapEx is ${path(capexRate[0], last(capexRate))} of revenue; NWC is ${path(nwcRate[0], last(nwcRate))} of revenue (Year 1 → final year). ${results.usesReportedNwc ? 'The opening balance uses reported NWC as a proxy for operating NWC.' : 'Growth in NWC ties up cash; a decline releases it.'}`,
        ...conversionCommentary(historical, forecast)
      ] }
    ],
    valuationChecks: {
      pvForecastShareExit: shareOfEv(results.pvForecast, results.evExitMultiple),
      pvTvShareExit: shareOfEv(results.pvTVExitMultiple, results.evExitMultiple),
      pvForecastSharePerp: shareOfEv(results.pvForecast, results.evPerpetuity),
      pvTvSharePerp: shareOfEv(results.pvTVPerpetuity, results.evPerpetuity),
      impliedPgrFromExit,
      impliedExitMultipleFromPerp,
      takeaway
    }
  };
}
