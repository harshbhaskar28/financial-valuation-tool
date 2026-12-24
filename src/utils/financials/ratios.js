const finiteOrNull = (value) => Number.isFinite(value) ? value : null;
const combine = (calculate, ...values) =>
  values.every(Number.isFinite) ? finiteOrNull(calculate(...values)) : null;
const divide = (value, base, scale = 1) =>
  base > 0 ? combine((a, b) => a / b * scale, value, base) : null;
const percent = (value, base) => divide(value, base, 100);

export const computeYoYGrowth = (current, prior) =>
  prior > 0 && current >= 0 ? combine((a, b) => (a / b - 1) * 100, current, prior) : null;

export const computeCagr = (start, end, years) =>
  start > 0 && end >= 0 && years > 0
    ? combine((a, b, n) => ((b / a) ** (1 / n) - 1) * 100, start, end, years)
    : null;

export const computeCommonSize = percent;

export const computeRatios = (period) => {
  const income = period?.missingStatements?.includes('incomeStatement') ? {} : period?.incomeStatement ?? {};
  const balance = period?.missingStatements?.includes('balanceSheet') ? {} : period?.balanceSheet ?? {};
  const cashFlow = period?.missingStatements?.includes('cashFlow') ? {} : period?.cashFlow ?? {};
  const { revenue, grossProfit, ebit, ebitda, netIncome, incomeBeforeTax, incomeTaxExpense, interestExpense } = income;
  const {
    cashAndCashEquivalents: cash, shortTermInvestments: investments, accountsReceivable: receivables,
    totalCurrentAssets: currentAssets, totalCurrentLiabilities: currentLiabilities, totalAssets, totalEquity, totalDebt
  } = balance;
  const { capitalExpenditure, freeCashFlow } = cashFlow;
  const taxRate = Math.min(0.5, Math.max(0, divide(incomeTaxExpense, incomeBeforeTax) ?? 0.21));
  const investedCapital = combine((debt, equity, cash) => debt + equity - cash, totalDebt, totalEquity, cash);
  const liquidAssets = combine((cash, investments) => cash + investments, cash, investments);
  const quickAssets = combine((liquid, receivables) => liquid + receivables, liquidAssets, receivables);
  const netDebt = combine((debt, liquid) => debt - liquid, totalDebt, liquidAssets);

  return {
    grossMargin: percent(grossProfit, revenue),
    operatingMargin: percent(ebit, revenue),
    ebitdaMargin: percent(ebitda, revenue),
    netMargin: percent(netIncome, revenue),
    roe: percent(netIncome, totalEquity),
    roa: percent(netIncome, totalAssets),
    roic: percent(combine((ebit) => ebit * (1 - taxRate), ebit), investedCapital),
    currentRatio: divide(currentAssets, currentLiabilities),
    quickRatio: divide(quickAssets, currentLiabilities),
    cashRatio: divide(liquidAssets, currentLiabilities),
    debtToEquity: divide(totalDebt, totalEquity),
    netDebt,
    netDebtToEbitda: divide(netDebt, ebitda),
    interestCoverage: divide(ebit, combine(Math.abs, interestExpense)),
    fcfMargin: percent(freeCashFlow, revenue),
    fcfConversion: divide(freeCashFlow, netIncome),
    capexPercentOfRevenue: percent(combine(Math.abs, capitalExpenditure), revenue),
    workingCapital: combine((assets, liabilities) => assets - liabilities, currentAssets, currentLiabilities)
  };
};
