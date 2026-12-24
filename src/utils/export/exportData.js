export const WACC_RANGE = [8, 9, 10, 11, 12];
export const GROWTH_RANGE = [1.5, 2, 2.5, 3, 3.5];
export const TAX_RATE = 0.25;

export const VALUATION_ROWS = [
  ['PV of Forecast FCFs ($M)', 'pvForecast', 'pvForecast'],
  ['Terminal Value ($M)', 'tvExitMultiple', 'tvPerpetuity'],
  ['PV of Terminal Value ($M)', 'pvTVExitMultiple', 'pvTVPerpetuity'],
  ['Enterprise Value ($M)', 'evExitMultiple', 'evPerpetuity'],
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
  ['NWC Change', 'nwcChange'],
  ['FCF', 'fcf']
];

export const getUpside = (sharePrice, currentPrice) => currentPrice > 0 ? sharePrice / currentPrice - 1 : NaN;

export function getComparables(companyData, comps) {
  const latest = companyData.financials?.[companyData.financials.length - 1];
  const target = {
    name: `${companyData.name} (Target)`,
    ticker: companyData.ticker,
    marketCap: companyData.marketCap,
    enterpriseValue: companyData.enterpriseValue ?? companyData.marketCap + 500,
    revenue: latest?.revenue,
    ebitda: latest?.ebitda
  };
  const rows = [target, ...comps].map((comp) => ({
    ...comp,
    name: comp.isDemo ? `${comp.name} (Demo)` : comp.name,
    evRevenue: comp.enterpriseValue / comp.revenue,
    evEbitda: comp.enterpriseValue / comp.ebitda
  }));
  const stats = (key) => {
    const values = rows.slice(1).map((row) => row[key]).filter(Number.isFinite).sort((a, b) => a - b);
    const middle = Math.floor(values.length / 2);
    return {
      median: values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2,
      mean: values.reduce((sum, value) => sum + value, 0) / values.length
    };
  };
  return { rows, revenue: stats('evRevenue'), ebitda: stats('evEbitda') };
}
