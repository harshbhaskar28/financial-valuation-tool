import { hasCurrencyMismatch } from '../formatters';

export const MULTIPLE_LABELS = {
  evRevenue: 'EV/Rev',
  evEbitda: 'EV/EBITDA',
  evEbit: 'EV/EBIT',
  pe: 'P/E',
  pFcf: 'P/FCF'
};

const METRICS = Object.keys(MULTIPLE_LABELS).concat('revenueGrowth', 'ebitdaMargin');
const positive = (value) => Number.isFinite(value) && value > 0;
const ratio = (numerator, denominator) => Number.isFinite(numerator) && positive(denominator)
  ? numerator / denominator : null;
const percentage = (value) => value === null ? null : value * 100;
const finiteOrZero = (value) => Number.isFinite(value) ? value : 0;

const readCash = ({ cashAndCashEquivalents, cashAndEquivalents, cash }) =>
  cashAndCashEquivalents ?? cashAndEquivalents ?? cash;

export const calculateEnterpriseValue = (companyData) => {
  const { marketCap, totalDebt, preferredStock, minorityInterest } = companyData;
  return Number.isFinite(marketCap)
    ? marketCap + finiteOrZero(totalDebt) - finiteOrZero(readCash(companyData)) + finiteOrZero(preferredStock) + finiteOrZero(minorityInterest)
    : null;
};

export const calculateNetDebt = (companyData) => {
  const { netDebt, totalDebt, financials } = companyData;
  const latest = financials?.[financials.length - 1] || {};
  const debt = totalDebt ?? latest.totalDebt;
  const cashAndCashEquivalents = readCash(companyData) ?? readCash(latest);
  return Number.isFinite(netDebt) ? netDebt
    : Number.isFinite(debt) && Number.isFinite(cashAndCashEquivalents) ? debt - cashAndCashEquivalents : null;
};

export const priceUpside = (price, currentPrice) =>
  Number.isFinite(price) && positive(currentPrice) ? (price / currentPrice - 1) * 100 : null;

export const calculateTargetCompsRow = (companyData) => {
  const { financials = [], ticker, name, marketCap, enterpriseValue: quoteEnterpriseValue } = companyData;
  const latest = financials[financials.length - 1] || {};
  const prior = financials[financials.length - 2] || {};
  const netDebt = calculateNetDebt(companyData);
  const currencyMismatch = hasCurrencyMismatch(companyData);
  const useQuoteEnterpriseValue = (currencyMismatch || netDebt === null) && Number.isFinite(quoteEnterpriseValue);
  const enterpriseValue = useQuoteEnterpriseValue ? quoteEnterpriseValue
    : currencyMismatch ? null : calculateEnterpriseValue({ marketCap, totalDebt: netDebt });
  const { revenue, ebitda, fcf } = latest;
  const ebit = latest.ebit ?? companyData.ebit;
  const netIncome = latest.netIncome ?? companyData.netIncome;
  return {
    ticker, name, marketCap, enterpriseValue, netDebt, revenue, ebitda, ebit, netIncome, fcf,
    evEstimated: !currencyMismatch && (companyData.evEstimated ?? (netDebt === null && !useQuoteEnterpriseValue)),
    revenueGrowth: percentage(ratio(Number.isFinite(revenue) ? revenue - prior.revenue : null, prior.revenue)),
    ebitdaMargin: percentage(ratio(ebitda, revenue)),
    evRevenue: currencyMismatch ? null : ratio(enterpriseValue, revenue),
    evEbitda: currencyMismatch ? null : ratio(enterpriseValue, ebitda),
    evEbit: currencyMismatch ? null : ratio(enterpriseValue, ebit),
    pe: currencyMismatch ? null : ratio(marketCap, netIncome),
    pFcf: currencyMismatch ? null : ratio(marketCap, fcf)
  };
};

export const calculatePercentile = (values, p) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length || !Number.isFinite(p) || p < 0 || p > 100) return null;
  const index = (sorted.length - 1) * (p / 100);
  const lower = Math.floor(index);
  return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
};

export const calculateMean = (values) => {
  const finite = values.filter(Number.isFinite);
  return finite.length ? finite.reduce((sum, value) => sum + value, 0) / finite.length : null;
};

export const calculateCompsSummary = (comps) => Object.fromEntries(METRICS.map((metric) => {
  const values = comps.map((comp) => comp[metric]).filter((value) => Number.isFinite(value)
    && (!(metric in MULTIPLE_LABELS) || value >= 0));
  return [metric, {
    p25: calculatePercentile(values, 25),
    median: calculatePercentile(values, 50),
    mean: calculateMean(values),
    p75: calculatePercentile(values, 75),
    min: calculatePercentile(values, 0),
    max: calculatePercentile(values, 100),
    count: values.length
  }];
}));

export const calculateMultipleBand = ({ basis, multiples, shares, netDebt, isEnterprise }) => {
  if (!positive(basis) || !positive(shares) || !multiples
    || !['low', 'mid', 'high'].every((key) => Number.isFinite(multiples[key]) && multiples[key] >= 0)
    || multiples.low > multiples.mid || multiples.mid > multiples.high) return null;
  const values = Object.entries(multiples).map(([key, value]) => [key, value * basis]);
  const impliedEV = isEnterprise || Number.isFinite(netDebt)
    ? Object.fromEntries(values.map(([key, value]) => [key, isEnterprise ? value : value + netDebt])) : null;
  const impliedEquity = Object.fromEntries(values.map(([key, value]) => [
    key, isEnterprise ? value - finiteOrZero(netDebt) : value
  ]));
  const [low, mid, high] = ['low', 'mid', 'high'].map((key) => impliedEquity[key] / shares);
  return { low, mid, high, impliedEV, impliedEquity, multiples };
};

export const calculateImpliedValuations = (companyData, compsSummary) => {
  const { netDebt, revenue, ebitda, ebit, netIncome, fcf } = calculateTargetCompsRow(companyData);
  const bases = { evRevenue: revenue, evEbitda: ebitda, evEbit: ebit, pe: netIncome, pFcf: fcf };
  return Object.fromEntries(Object.entries(bases).map(([metric, basis]) => {
    const { p25, median, p75 } = compsSummary?.[metric] || {};
    return [metric, calculateMultipleBand({
      basis, multiples: { low: p25, mid: median, high: p75 },
      shares: companyData.sharesOutstanding, netDebt, isEnterprise: metric.startsWith('ev')
    })];
  }));
};
