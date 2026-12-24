import { calculateMean, calculateMultipleBand, calculateTargetCompsRow } from './comps';

const validShares = (shares) => Number.isFinite(shares) && shares > 0;
const bandPoints = ['low', 'mid', 'high'];

export const calculateHistoricalMultiplesValuation = (companyData, bandOverrides = {}) => {
  const { ebitda, netIncome, revenue, netDebt, evEbitda, pe, evRevenue } = calculateTargetCompsRow(companyData);
  const bases = { evEbitda: ebitda, pe: netIncome, evRevenue: revenue };
  return Object.fromEntries(Object.entries({ evEbitda, pe, evRevenue }).map(([method, current]) => {
    const defaults = { low: current === null ? null : current * 0.85, mid: current, high: current === null ? null : current * 1.15 };
    const multiples = Object.fromEntries(bandPoints.map((point) => [point, bandOverrides[method]?.[point] ?? defaults[point]]));
    return [method, calculateMultipleBand({
      basis: bases[method], multiples, shares: companyData.sharesOutstanding, netDebt, isEnterprise: method !== 'pe'
    })];
  }));
};

export const calculateEPV = (companyData, { wacc = 10, taxRate = 0.25 } = {}) => {
  const shares = companyData.sharesOutstanding;
  const { ebit, netDebt } = calculateTargetCompsRow(companyData);
  const history = (companyData.financials || []).map((year) => year.ebit);
  const normalizedEBIT = calculateMean(history) ?? ebit;
  if (!validShares(shares) || !Number.isFinite(normalizedEBIT) || normalizedEBIT <= 0
    || !Number.isFinite(wacc) || wacc <= 1 || !Number.isFinite(taxRate) || taxRate < 0 || taxRate >= 1) return null;

  const nopat = normalizedEBIT * (1 - taxRate);
  const enterpriseValue = nopat / (wacc / 100);
  const equityValue = enterpriseValue - (netDebt ?? 0);
  const [low, mid, high] = [wacc + 1, wacc, wacc - 1].map((rate) => (nopat / (rate / 100) - (netDebt ?? 0)) / shares);
  return { low, mid, high, normalizedEBIT, taxRate, wacc, nopat, enterpriseValue, netDebt, equityValue };
};

export const calculateDDM = (companyData, { costOfEquity = 10, dividendGrowth = 3 } = {}) => {
  const { sharesOutstanding: shares, financials = [] } = companyData;
  const dividendsPaid = financials[financials.length - 1]?.dividendsPaid ?? companyData.dividendsPaid;
  if (!validShares(shares) || !Number.isFinite(dividendsPaid) || dividendsPaid <= 0
    || !Number.isFinite(costOfEquity) || !Number.isFinite(dividendGrowth)
    || dividendGrowth <= -100 || costOfEquity <= dividendGrowth) return null;

  const dividendPerShare = dividendsPaid / shares;
  const nextDividendPerShare = dividendPerShare * (1 + dividendGrowth / 100);
  const [low, mid, high] = [costOfEquity + 1, costOfEquity, costOfEquity - 1].map((rate) =>
    rate > dividendGrowth ? nextDividendPerShare / ((rate - dividendGrowth) / 100) : null
  );
  return { low, mid, high, dividendPerShare, nextDividendPerShare, costOfEquity, dividendGrowth };
};
