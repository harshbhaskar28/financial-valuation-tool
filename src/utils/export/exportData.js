import { calculateCompsSummary, calculateTargetCompsRow, MULTIPLE_LABELS } from '../valuation/comps';

export const BRIDGE_INPUTS = [
  ['Less: Total Debt ($M)', 'totalDebt'],
  ['Add: Cash & Equivalents ($M)', 'cashAndEquivalents'],
  ['Less: Preferred Stock ($M)', 'preferredStock'],
  ['Less: Minority Interest ($M)', 'minorityInterest']
];

export const VALUATION_ROWS = [
  ['PV of Forecast FCFs ($M)', 'pvForecast', 'pvForecast'],
  ['Terminal Value ($M)', 'tvExitMultiple', 'tvPerpetuity'],
  ['PV of Terminal Value ($M)', 'pvTVExitMultiple', 'pvTVPerpetuity'],
  ['Enterprise Value ($M)', 'evExitMultiple', 'evPerpetuity'],
  ...BRIDGE_INPUTS.map(([label, key]) => [label, key, key]),
  ['Equity Value ($M)', 'equityValueExitMultiple', 'equityValuePerpetuity'],
  ['Implied Share Price', 'npvPerShareExitMultiple', 'npvPerSharePerpetuity']
];

export const PROJECTION_ROWS = [
  ['Revenue', 'revenue'],
  ['COGS', 'cogs'],
  ['Gross Profit', 'grossProfit'],
  ['OpEx', 'opex'],
  ['EBITDA', 'ebitda'],
  ['D&A', 'da'],
  ['EBIT', 'ebit'],
  ['Tax', 'tax'],
  ['NOPAT', 'nopat'],
  ['CapEx', 'capex'],
  ['Operating NWC', 'nwcBalance'],
  ['NWC Change', 'nwcChange'],
  ['FCF', 'fcf']
];

export const DRIVER_ROWS = [
  ['Revenue Growth', 'revenueGrowth'],
  ['EBITDA Margin', 'ebitdaMargin'],
  ['Tax Rate', 'taxRate'],
  ['CapEx / Revenue', 'capexRate'],
  ['D&A / Revenue', 'daRate'],
  ['Operating NWC / Revenue', 'nwcRate']
];

export const valuationValue = (results, key) => results.bridge[key] ?? results[key];

export const getUpside = (sharePrice, currentPrice) =>
  Number.isFinite(sharePrice) && currentPrice > 0 ? sharePrice / currentPrice - 1 : NaN;

export const COMPS_METRICS = [
  ...Object.entries(MULTIPLE_LABELS),
  ['revenueGrowth', 'Rev Growth'],
  ['ebitdaMargin', 'EBITDA Margin']
];

export const COMPS_SUMMARY_ROWS = [
  ['p25', '25th Percentile'], ['median', 'Median'], ['mean', 'Mean'], ['p75', '75th Percentile']
];

export const COMPS_ESTIMATE_NOTE = 'Estimated EV uses market cap when net debt is unavailable.';
export const COMPS_DEMO_NOTE = 'Peer statistics include illustrative demo values.';

const readCash = (row) => row.cashAndCashEquivalents ?? row.cashAndEquivalents ?? row.cash;

export function getComparables(companyData, comps) {
  const financials = companyData.financials ?? [];
  const latest = financials[financials.length - 1] ?? {};
  const target = calculateTargetCompsRow(companyData);
  const rows = [{
    ...target,
    name: `${target.name} (Target)`,
    totalDebt: companyData.totalDebt ?? latest.totalDebt,
    cash: readCash(companyData) ?? readCash(latest)
  }, ...comps.map((peer) => ({
    ...peer,
    cash: readCash(peer),
    name: peer.isDemo ? `${peer.name} (Demo)` : peer.name
  }))];
  return {
    rows,
    summary: calculateCompsSummary(comps),
    notes: [
      ...(rows.some((row) => row.evEstimated && Number.isFinite(row.enterpriseValue)) ? [COMPS_ESTIMATE_NOTE] : []),
      ...(comps.some((row) => row.isDemo) ? [COMPS_DEMO_NOTE] : [])
    ]
  };
}
