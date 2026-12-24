import {
  calculateBankExcessReturnValuation, calculateBankPeValuation, calculateBankPTbvValuation,
  computeBankMetrics, isBankCompany
} from './bankValuation';

const financial = {
  netInterestIncome: 50, noninterestIncome: 25, noninterestExpense: 45, provisionForCreditLosses: 5,
  netIncomeToCommon: 20, netIncome: 25, totalEquity: 125, preferredStock: 10, goodwill: 10,
  intangibleAssets: 5, totalAssets: 1015, revenue: 90
};
const company = { industry: 'Banks—Regional', currentPrice: 30, beta: 1.15, sharesOutstanding: 10, financials: [financial] };

test('identifies bank industries or financial sectors with reported net interest income', () => {
  expect(isBankCompany(company)).toBe(true);
  expect(isBankCompany({ industry: 'Lender', sector: 'Financial Services',
    statements: { quarterly: [{ incomeStatement: { netInterestIncome: 0 } }] } })).toBe(true);
  expect(isBankCompany({ sector: 'FINANCIALS', financials: [financial] })).toBe(true);
  expect(isBankCompany({ sector: 'Financials' })).toBe(false);
  expect(isBankCompany({ sector: 'Industrials', financials: [financial] })).toBe(false);
  expect(isBankCompany(null)).toBe(false);
});

test('computes bank returns and operating and capital metrics in percentage points', () => {
  const metrics = computeBankMetrics(company);
  expect(metrics).toMatchObject({
    commonEquity: 115, tangibleCommonEquity: 100, tangibleAssets: 1000, tbvPerShare: 10,
    netIncomeToCommon: 20, rotce: 20, currentPTbv: 3, currentPe: 15, nii: 50,
    noninterestIncome: 25, noninterestExpense: 45, provisionForCreditLosses: 5,
    totalBankRevenue: 75, efficiencyRatio: 60, provisionToNii: 10, tceRatio: 10,
    costOfEquity: 10, tbvEstimated: false
  });
  expect(metrics.roe).toBeCloseTo(20 / 115 * 100);
  expect(metrics.equityToAssets).toBeCloseTo(125 / 1015 * 100);
  expect(computeBankMetrics({ ...company, beta: 100 }).costOfEquity).toBe(13);
  expect(computeBankMetrics({ ...company, beta: 0 }).costOfEquity).toBe(8);
  expect(computeBankMetrics({}).costOfEquity).toBe(9.5);
});

test('uses LTM data and flags stale, partial or missing deductions in tangible book', () => {
  const balanceSheet = { totalEquity: 125, preferredStock: 10, goodwill: 10, intangibleAssets: 5 };
  const annual = { date: '2025-12-31', period: 'FY', balanceSheet };
  const ltm = { date: '2026-03-31', period: 'LTM', balanceSheet: { ...balanceSheet, intangibleAssets: null },
    incomeStatement: { netIncome: 22, revenue: 90 } };
  const bank = { ...company, statements: { annual: [annual], ltm } };
  expect(computeBankMetrics(bank)).toMatchObject({
    netIncomeToCommon: 22, tangibleCommonEquity: 100, tbvEstimated: true, totalBankRevenue: 90, efficiencyRatio: null
  });
  expect(computeBankMetrics({ ...bank, statements: { annual: [],
    ltm: { ...ltm, balanceSheet: { ...balanceSheet, intangibleAssetsEstimated: true } } } }).tbvEstimated).toBe(true);
  expect(computeBankMetrics({ ...company, sharesOutstanding: 0, financials: [{ totalEquity: 12 }] }))
    .toMatchObject({ tbvPerShare: null, currentPe: null, tceRatio: null, tbvEstimated: true });
});

test('justified P/TBV varies required return and rejects unusable book value or growth', () => {
  const value = calculateBankPTbvValuation(company);
  expect(value).toMatchObject({ justifiedPTbv: 17 / 7, currentPTbv: 3, tbvPerShare: 10, rotce: 20,
    costOfEquity: 10, longTermGrowth: 3, tbvEstimated: false });
  expect(value.low).toBeCloseTo(17 / 8 * 10);
  expect(value.mid).toBeCloseTo(17 / 7 * 10);
  expect(value.high).toBeCloseTo(17 / 6 * 10);
  expect(calculateBankPTbvValuation(company, { costOfEquity: 4 })).toBeNull();
  expect(calculateBankPTbvValuation(company, { costOfEquity: 25, longTermGrowth: 20 })).toBeNull();
  expect(calculateBankPTbvValuation({})).toBeNull();
});

test('excess return discounts explicit and terminal spreads, with a linear fade', () => {
  const value = calculateBankExcessReturnValuation(company, { horizon: 2 });
  const terminalRotce = 20 - 0.15 * (20 - 12);
  const explicit = 9.4 / 1.1 + (terminalRotce - 10) / 100 * 103 / 1.1 ** 2;
  const terminal = (terminalRotce - 10) / 100 * 100 * 1.03 ** 2 / 0.07 / 1.1 ** 2;
  expect(value.terminalRotce).toBeCloseTo(terminalRotce);
  expect(value.pvExplicitExcessReturns).toBeCloseTo(explicit);
  expect(value.pvTerminalExcessReturn).toBeCloseTo(terminal);
  expect(value.mid).toBeCloseTo((100 + explicit + terminal) / 10);
  expect(value.low).toBeLessThan(value.mid);
  expect(value.high).toBeGreaterThan(value.mid);
  expect(calculateBankExcessReturnValuation({ ...company, financials: [{ ...financial, netIncomeToCommon: 11 }] })
    .terminalRotce).toBe(11);
  expect(calculateBankExcessReturnValuation(company, { horizon: 0 })).toBeNull();
  expect(calculateBankExcessReturnValuation(company, { longTermGrowth: 9 })).toBeNull();
  expect(calculateBankExcessReturnValuation({})).toBeNull();
});

test('bank earnings multiple uses a sustainable payout and cost of equity rather than the market price', () => {
  const value = calculateBankPeValuation(company);
  expect(value).toMatchObject({ eps: 2, currentPe: 15, costOfEquity: 10, longTermGrowth: 3 });
  expect(value.roe).toBeCloseTo(20 / 115 * 100);
  expect(value.sustainablePayout).toBeCloseTo(82.75);
  expect(value.justifiedPe).toBeCloseTo(82.75 / 7);
  expect(value.low).toBeCloseTo(2 * 82.75 / 8);
  expect(value.mid).toBeCloseTo(2 * 82.75 / 7);
  expect(value.high).toBeCloseTo(2 * 82.75 / 6);
  expect(calculateBankPeValuation({ ...company, currentPrice: 50 }).mid).toBe(value.mid);
  expect(calculateBankPeValuation({ ...company, currentPrice: null }).mid).toBe(value.mid);
});

test('bank earnings multiple supports overrides and rejects negative earnings and invalid bands', () => {
  expect(calculateBankPeValuation(company, { pe: { low: 10, mid: 12, high: 14 } }))
    .toMatchObject({ low: 20, mid: 24, high: 28 });
  expect(calculateBankPeValuation(company, { pe: { low: 20 } })).toBeNull();
  expect(calculateBankPeValuation({ ...company, financials: [{ ...financial, netIncomeToCommon: -1 }] })).toBeNull();
  expect(calculateBankPeValuation({})).toBeNull();
  const overrides = { pe: { low: 10, mid: 12, high: 14 } };
  expect(calculateBankPeValuation({ ...company, financials: [{ ...financial, totalEquity: null }] }, overrides)).toBeNull();
  expect(calculateBankPeValuation({ ...company, financials: [{ ...financial, netIncomeToCommon: 2 }] })).toBeNull();
});
