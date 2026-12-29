import { priorLtm, yearEarlier } from '../../components/financials/periods';
import { computeCommonSize, computeYoYGrowth } from '../financials/ratios';
import { hasCurrencyMismatch } from '../formatters';
import { calculateMean, calculateMultipleBand, calculateNetDebt, calculateTargetCompsRow } from './comps';

const validShares = (shares) => Number.isFinite(shares) && shares > 0;
const bandPoints = ['low', 'mid', 'high'];
const revenueBenchmarks = [
  [/software|cloud/, 'Software / cloud', 5],
  [/biotech|health\s?care|pharma/, 'Healthcare / biotech', 4],
  [/auto|industrial|consumer|hardware/, 'Industrials / consumer / auto / hardware', 1.5],
  [/semiconductor|technology/, 'Technology / semiconductors', 3.5]
];

function revenueFundamentals({ statements, financials = [] }) {
  if (statements) {
    const { ltm, annual } = statements;
    const hasRevenue = (period) => !period?.missingStatements.includes('incomeStatement') && period?.incomeStatement.revenue > 0;
    const period = hasRevenue(ltm) ? ltm : annual[annual.length - 1];
    const comparable = period && (period === ltm ? priorLtm(period, statements) : yearEarlier(period, annual));
    const income = hasRevenue(period) ? period.incomeStatement : {};
    return {
      revenue: income.revenue,
      grossProfit: income.grossProfit ?? (Number.isFinite(income.costOfRevenue) ? income.revenue - income.costOfRevenue : null),
      priorRevenue: hasRevenue(comparable) ? comparable.incomeStatement.revenue : null
    };
  }
  const latest = financials[financials.length - 1] ?? {};
  const prior = financials.find(({ year }) => year === latest.year - 1);
  return { ...latest, priorRevenue: prior?.revenue };
}

function calculateRevenueBenchmarkValuation(company, overrides) {
  if (hasCurrencyMismatch(company)) return null;
  const { revenue, grossProfit, priorRevenue } = revenueFundamentals(company);
  if (!(revenue > 0)) return null;
  const revenueGrowth = computeYoYGrowth(revenue, priorRevenue);
  const grossMargin = computeCommonSize(grossProfit, revenue);
  if (revenueGrowth === null && grossMargin === null) return null;

  const match = (text) => revenueBenchmarks.find(([pattern]) => pattern.test(text?.toLowerCase()));
  const [, sectorLabel, baseMultiple] = match(company.industry) ?? match(company.sector) ?? [null, 'General', 2];
  const factor = 1 + (revenueGrowth ?? 0) / 100 + (grossMargin === null ? 0 : (grossMargin - 40) / 100);
  const midMultiple = Math.min(12, Math.max(0.5, baseMultiple * factor));
  const defaults = { low: midMultiple * 0.85, mid: midMultiple, high: midMultiple * 1.15 };
  const multiples = Object.fromEntries(bandPoints.map((point) => [point, overrides?.[point] ?? defaults[point]]));
  const band = calculateMultipleBand({
    basis: revenue, multiples, shares: company.sharesOutstanding, netDebt: calculateNetDebt(company), isEnterprise: true
  });
  return band && { ...band, benchmark: { sectorLabel, baseMultiple, revenueGrowth, grossMargin, midMultiple } };
}

export const calculateHistoricalMultiplesValuation = (companyData, bandOverrides = {}) => {
  const { ebitda, netIncome, netDebt, evEbitda, pe } = calculateTargetCompsRow(companyData);
  const bands = Object.fromEntries(Object.entries({ evEbitda, pe }).map(([method, current]) => {
    const defaults = { low: current === null ? null : current * 0.85, mid: current, high: current === null ? null : current * 1.15 };
    const multiples = Object.fromEntries(bandPoints.map((point) => [point, bandOverrides[method]?.[point] ?? defaults[point]]));
    return [method, calculateMultipleBand({
      basis: method === 'evEbitda' ? ebitda : netIncome,
      multiples, shares: companyData.sharesOutstanding, netDebt, isEnterprise: method === 'evEbitda'
    })];
  }));
  return { ...bands, evRevenue: calculateRevenueBenchmarkValuation(companyData, bandOverrides.evRevenue) };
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
