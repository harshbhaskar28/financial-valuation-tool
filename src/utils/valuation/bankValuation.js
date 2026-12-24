import { bankStatementInputs } from '../../services/statements';
import { computeCommonSize } from '../financials/ratios';
import { calculateMultipleBand } from './comps';

const number = (value) => Number.isFinite(value) ? value : null;
const divide = (value, base) => base > 0 && Number.isFinite(value) ? number(value / base) : null;
const annualRow = (company) => company?.financials?.[company.financials.length - 1];
const latestAnnual = (company) => company?.statements?.annual?.[company.statements.annual.length - 1];
const rates = (costOfEquity) => [costOfEquity + 1, costOfEquity, costOfEquity - 1];

export function isBankCompany(company) {
  if (/bank/i.test(company?.industry || '')) return true;
  if (!/financial/i.test(company?.sector || '')) return false;
  const { annual = [], quarterly = [], ltm } = company?.statements ?? {};
  return [...annual, ...quarterly, ltm].some((period) => Number.isFinite(period?.incomeStatement?.netInterestIncome))
    || (company?.financials ?? []).some((row) => Number.isFinite(row.netInterestIncome));
}

const hasBankBalance = (p) => p && !p.missingStatements?.includes('balanceSheet') && Number.isFinite(p.balanceSheet?.totalEquity);

// Financial inputs are in millions, including share count. Rates and ratios are in percentage points.
export function computeBankMetrics(company, period) {
  const annual = latestAnnual(company);
  const ltm = company?.statements?.ltm;
  const selected = period ?? (hasBankBalance(ltm) && (!hasBankBalance(annual) || ltm.date >= annual.date) ? ltm : annual ?? ltm);
  const latest = selected ? bankStatementInputs(selected) : annualRow(company) ?? {};
  const reportedIntangibles = number(latest.intangibleAssets);
  const fallbackIntangibles = selected?.period === 'LTM' && annual && annual.date <= selected.date
    ? number(bankStatementInputs(annual).intangibleAssets) : null;
  const intangibleAssets = reportedIntangibles ?? fallbackIntangibles;
  const { totalEquity, totalAssets, preferredStock, goodwill } = latest;
  const commonEquity = Number.isFinite(totalEquity) ? totalEquity - (number(preferredStock) ?? 0) : null;
  const deductions = (number(goodwill) ?? 0) + (intangibleAssets ?? 0);
  const tangibleCommonEquity = commonEquity === null ? null : commonEquity - deductions;
  const tangibleAssets = Number.isFinite(totalAssets) ? totalAssets - deductions : null;
  const tbvEstimated = reportedIntangibles === null || latest.intangibleAssetsEstimated === true
    || !Number.isFinite(preferredStock) || !Number.isFinite(goodwill);
  const sharesOutstanding = number(company?.sharesOutstanding);
  const tbvPerShare = divide(tangibleCommonEquity, sharesOutstanding);
  const netIncomeToCommon = number(latest.netIncomeToCommon) ?? number(latest.netIncome);
  const eps = divide(netIncomeToCommon, sharesOutstanding);
  const nii = number(latest.netInterestIncome);
  const noninterestIncome = number(latest.noninterestIncome);
  const noninterestExpense = number(latest.noninterestExpense);
  const provisionForCreditLosses = number(latest.provisionForCreditLosses);
  const totalBankRevenue = nii !== null && noninterestIncome !== null ? nii + noninterestIncome : number(latest.revenue);
  const beta = number(company?.beta) ?? 1.05;
  const costOfEquity = Math.min(13, Math.max(8, 4.25 + beta * 5));
  const currentPrice = company?.currentPrice > 0 ? number(company.currentPrice) : null;
  return {
    commonEquity, tangibleCommonEquity, tangibleAssets, intangibleAssets, tbvEstimated, tbvPerShare,
    netIncomeToCommon, sharesOutstanding, eps, nii, noninterestIncome, noninterestExpense,
    provisionForCreditLosses, totalBankRevenue, costOfEquity,
    rotce: computeCommonSize(netIncomeToCommon, tangibleCommonEquity),
    roe: computeCommonSize(netIncomeToCommon, commonEquity),
    currentPTbv: divide(currentPrice, tbvPerShare),
    currentPe: divide(currentPrice, eps),
    efficiencyRatio: computeCommonSize(noninterestExpense, totalBankRevenue),
    provisionToNii: computeCommonSize(provisionForCreditLosses, nii),
    tceRatio: computeCommonSize(tangibleCommonEquity, tangibleAssets),
    equityToAssets: computeCommonSize(totalEquity, totalAssets)
  };
}

const validRates = (costOfEquity, growth) => Number.isFinite(costOfEquity) && Number.isFinite(growth)
  && growth > -100 && costOfEquity - 1 > Math.max(0, growth);

export function calculateBankPTbvValuation(company, { costOfEquity, longTermGrowth = 3 } = {}) {
  const { rotce, tbvPerShare, currentPTbv, tbvEstimated, costOfEquity: capm } = computeBankMetrics(company);
  const rate = costOfEquity ?? capm;
  if (!(tbvPerShare > 0) || !Number.isFinite(rotce) || rotce <= longTermGrowth
    || !validRates(rate, longTermGrowth)) return null;
  const multiples = rates(rate).map((coe) => (rotce - longTermGrowth) / (coe - longTermGrowth));
  const [low, mid, high] = multiples.map((multiple) => multiple * tbvPerShare);
  if (![low, mid, high].every(Number.isFinite)) return null;
  return { low, mid, high, justifiedPTbv: multiples[1], currentPTbv, tbvPerShare, rotce,
    costOfEquity: rate, longTermGrowth, tbvEstimated };
}

export function calculateBankExcessReturnValuation(company, { costOfEquity, longTermGrowth = 3, horizon = 5 } = {}) {
  const { tangibleCommonEquity, rotce, sharesOutstanding, tbvEstimated, costOfEquity: capm } = computeBankMetrics(company);
  const rate = costOfEquity ?? capm;
  if (!(tangibleCommonEquity > 0) || !(sharesOutstanding > 0) || !Number.isFinite(rotce)
    || !Number.isSafeInteger(horizon) || horizon <= 0 || !validRates(rate, longTermGrowth)) return null;
  const g = longTermGrowth / 100;
  const scenario = (coe) => {
    const discount = 1 + coe / 100;
    const fade = 0.15 * Math.max(0, rotce - (coe + 2));
    let beginningTce = tangibleCommonEquity;
    let pvExplicitExcessReturns = 0;
    for (let year = 1; year <= horizon; year += 1) {
      const projectedRotce = rotce - fade * year / horizon;
      const excessReturn = (projectedRotce - coe) / 100 * beginningTce;
      pvExplicitExcessReturns += excessReturn / discount ** year;
      beginningTce *= 1 + g;
    }
    const terminalRotce = rotce - fade;
    const terminalExcessReturn = (terminalRotce - coe) / 100 * beginningTce;
    const pvTerminalExcessReturn = terminalExcessReturn / ((coe - longTermGrowth) / 100) / discount ** horizon;
    const equityValue = tangibleCommonEquity + pvExplicitExcessReturns + pvTerminalExcessReturn;
    return { value: equityValue / sharesOutstanding, terminalRotce, terminalExcessReturn,
      pvExplicitExcessReturns, pvTerminalExcessReturn, equityValue };
  };
  const [lowCase, midCase, highCase] = rates(rate).map(scenario);
  const { value: mid, ...details } = midCase;
  const { value: low } = lowCase;
  const { value: high } = highCase;
  if (![low, mid, high].every(Number.isFinite) || low < 0 || low > mid || mid > high) return null;
  return { low, mid, high, ...details, tangibleCommonEquity, rotce, costOfEquity: rate,
    longTermGrowth, horizon, tbvEstimated };
}

export function calculateBankPeValuation(company, bandOverrides = {}) {
  const { eps, netIncomeToCommon, sharesOutstanding, currentPe, roe, costOfEquity } = computeBankMetrics(company);
  const longTermGrowth = 3;
  if (!(roe > longTermGrowth) || !validRates(costOfEquity, longTermGrowth)) return null;
  const sustainablePayout = 100 * (1 - longTermGrowth / roe);
  const [low, mid, high] = rates(costOfEquity).map((rate) => sustainablePayout / (rate - longTermGrowth));
  const defaults = { low, mid, high };
  const multiples = Object.fromEntries(Object.entries(defaults).map(([point, value]) => [point, bandOverrides.pe?.[point] ?? value]));
  const band = calculateMultipleBand({ basis: netIncomeToCommon, shares: sharesOutstanding, multiples });
  return band ? { ...band, eps, currentPe, justifiedPe: mid, sustainablePayout, roe, costOfEquity, longTermGrowth } : null;
}
