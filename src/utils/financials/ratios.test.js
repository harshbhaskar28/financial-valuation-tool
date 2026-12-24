import { computeCagr, computeCommonSize, computeRatios, computeYoYGrowth } from './ratios';

const period = {
  incomeStatement: {
    revenue: 100, grossProfit: 60, ebit: 20, ebitda: 30, netIncome: 10,
    incomeBeforeTax: 16, incomeTaxExpense: 4, interestExpense: -4
  },
  balanceSheet: {
    cashAndCashEquivalents: 10, shortTermInvestments: 5, accountsReceivable: 15,
    totalCurrentAssets: 60, totalCurrentLiabilities: 30, totalAssets: 125,
    totalDebt: 50, totalEquity: 40
  },
  cashFlow: { capitalExpenditure: -8, freeCashFlow: 12 }
};

test('calculates the profitability, liquidity, leverage, coverage and cash-flow ratios', () => {
  expect(computeRatios(period)).toEqual({
    grossMargin: 60, operatingMargin: 20, ebitdaMargin: 30, netMargin: 10,
    roe: 25, roa: 8, roic: 18.75,
    currentRatio: 2, quickRatio: 1, cashRatio: 0.5,
    debtToEquity: 1.25, netDebt: 35, netDebtToEbitda: 35 / 30, interestCoverage: 5,
    fcfMargin: 12, fcfConversion: 1.2, capexPercentOfRevenue: 8, workingCapital: 30
  });
});

test.each([[16, 20, 12.5], [16, -5, 25], [null, 3, 19.75], [16, null, 19.75], [0, 3, 19.75]])(
  'clamps or defaults the effective tax rate for ROIC (pretax %s, tax %s)',
  (incomeBeforeTax, incomeTaxExpense, expected) => {
    const values = computeRatios({ ...period, incomeStatement: { ...period.incomeStatement, incomeBeforeTax, incomeTaxExpense } });
    expect(values.roic).toBeCloseTo(expected);
  }
);

test('preserves missing values and suppresses unusable denominators without suppressing losses', () => {
  expect(Object.values(computeRatios(null)).every((ratio) => ratio === null)).toBe(true);
  const values = computeRatios({
    incomeStatement: { ...period.incomeStatement, ebit: -8, ebitda: -4, netIncome: -6 },
    balanceSheet: { ...period.balanceSheet, totalEquity: -50, totalCurrentLiabilities: 0, shortTermInvestments: null },
    cashFlow: { freeCashFlow: Infinity, capitalExpenditure: 0 }
  });
  expect(values).toMatchObject({
    grossMargin: 60, operatingMargin: -8, ebitdaMargin: -4, netMargin: -6, roa: -4.8,
    roe: null, roic: null, debtToEquity: null, currentRatio: null, quickRatio: null, cashRatio: null,
    netDebt: null, netDebtToEbitda: null, interestCoverage: -2,
    fcfMargin: null, fcfConversion: null, capexPercentOfRevenue: 0, workingCapital: 60
  });
  expect(computeRatios({ ...period, missingStatements: ['cashFlow'] }).fcfMargin).toBeNull();
  expect(computeRatios({ ...period, incomeStatement: { ...period.incomeStatement, ebitda: -1 } }).netDebtToEbitda).toBeNull();
});

test('calculates comparable growth, CAGR and common size, including real zeroes', () => {
  expect(computeYoYGrowth(125, 100)).toBe(25);
  expect(computeYoYGrowth(-10, 100)).toBeCloseTo(-110);
  expect(computeYoYGrowth(0, 100)).toBe(-100);
  expect(computeCagr(100, 121, 2)).toBeCloseTo(10);
  expect(computeCagr(100, 0, 2)).toBe(-100);
  expect(computeCommonSize(-20, 100)).toBe(-20);
  expect(computeCommonSize(0, 100)).toBe(0);
});

test('suppresses missing, non-finite, zero-base and invalid growth calculations', () => {
  for (const calculate of [computeYoYGrowth, computeCommonSize]) {
    expect(calculate(null, 10)).toBeNull();
    expect(calculate(10, null)).toBeNull();
    expect(calculate(10, 0)).toBeNull();
    expect(calculate(10, -5)).toBeNull();
    expect(calculate(Infinity, 10)).toBeNull();
  }
  expect(computeCagr(0, 100, 2)).toBeNull();
  expect(computeCagr(100, -10, 2)).toBeNull();
  expect(computeCagr(100, null, 2)).toBeNull();
  expect(computeCagr(100, 110, 0)).toBeNull();
});
