import {
  calculateCompsSummary, calculateEnterpriseValue, calculateImpliedValuations, calculateMean,
  calculatePercentile, calculateTargetCompsRow
} from './comps';

const company = {
  marketCap: 220, totalDebt: 60, cashAndCashEquivalents: 10, sharesOutstanding: 20,
  financials: [
    { revenue: 100 },
    { revenue: 125, ebitda: 25, ebit: 15, netIncome: 10, fcf: 5 }
  ]
};

test('calculates EV from market cap, debt, cash, preferred stock and minority interest', () => {
  expect(calculateEnterpriseValue({ ...company, preferredStock: 20, minorityInterest: 10 })).toBe(300);
  expect(calculateEnterpriseValue({ ...company, cashAndEquivalents: 30, cash: 40 })).toBe(270);
  expect(calculateEnterpriseValue({ marketCap: 220, cashAndEquivalents: 20, cash: 40 })).toBe(200);
  expect(calculateEnterpriseValue({ marketCap: 220 })).toBe(220);
  expect(calculateEnterpriseValue({ marketCap: null })).toBeNull();
});

test('calculates target ratios with debt and cash, never dividing by missing or non-positive financial results', () => {
  expect(calculateTargetCompsRow(company)).toMatchObject({
    enterpriseValue: 270, netDebt: 50, revenueGrowth: 25, ebitdaMargin: 20,
    evRevenue: 2.16, evEbitda: 10.8, evEbit: 18, pe: 22, pFcf: 44
  });
  expect(calculateTargetCompsRow({ marketCap: 220, financials: [{ revenue: 0, ebitda: -5 }] })).toMatchObject({
    enterpriseValue: 220, evEstimated: true, revenueGrowth: null, ebitdaMargin: null,
    evRevenue: null, evEbitda: null, evEbit: null, pe: null, pFcf: null
  });
});

test('preserves a quote-supplied EV without calculating mixed-currency multiples or estimating EV', () => {
  const mismatch = { ...company, currency: 'EUR', quoteCurrency: 'USD' };
  const suppressed = { evRevenue: null, evEbitda: null, evEbit: null, pe: null, pFcf: null, evEstimated: false };
  expect(calculateTargetCompsRow({ ...mismatch, enterpriseValue: 290 })).toMatchObject({
    ...suppressed, enterpriseValue: 290, netDebt: 50, ebitdaMargin: 20
  });
  expect(calculateTargetCompsRow(mismatch)).toMatchObject({ ...suppressed, enterpriseValue: null });
});

test('interpolates percentiles without mutating data and excludes invalid observations', () => {
  const values = [20, 1, 9, 3, null, NaN, Infinity];
  expect([0, 25, 50, 75, 100].map((p) => calculatePercentile(values, p))).toEqual([1, 2.5, 6, 11.75, 20]);
  expect(values.slice(0, 4)).toEqual([20, 1, 9, 3]);
  expect(calculateMean(values)).toBe(8.25);
  expect(calculatePercentile(values, -1)).toBeNull();
  expect(calculatePercentile([null, NaN], 50)).toBeNull();
  expect(calculateMean([])).toBeNull();
});

test('summarizes peer metrics, including negative growth but not negative multiples', () => {
  const summary = calculateCompsSummary([
    { evRevenue: 4, revenueGrowth: -20 }, { evRevenue: 2, revenueGrowth: 10 },
    { evRevenue: -6 }, { evRevenue: 10 }, { evRevenue: null }
  ]);
  expect(summary.evRevenue).toEqual({ p25: 3, median: 4, mean: 16 / 3, p75: 7, min: 2, max: 10, count: 3 });
  expect(summary.revenueGrowth).toMatchObject({ min: -20, median: -5, count: 2 });
  expect(summary.pFcf).toEqual({ p25: null, median: null, mean: null, p75: null, min: null, max: null, count: 0 });
});

test('bridges EV to equity once but does not deduct debt from P/E or P/FCF equity values', () => {
  const summary = {
    evEbitda: { p25: 8, median: 10, p75: 12 },
    pe: { p25: 12, median: 18, p75: 24 },
    pFcf: { p25: 15, median: 20, p75: 30 }
  };
  const implied = calculateImpliedValuations(company, summary);
  expect(implied.evEbitda).toMatchObject({
    low: 7.5, mid: 10, high: 12.5,
    impliedEV: { low: 200, mid: 250, high: 300 },
    impliedEquity: { low: 150, mid: 200, high: 250 }
  });
  expect(implied.pe).toMatchObject({ low: 6, mid: 9, high: 12, impliedEV: { low: 170, mid: 230, high: 290 } });
  expect(implied.pFcf).toMatchObject({ low: 3.75, mid: 5, high: 7.5, impliedEV: { low: 125, mid: 150, high: 200 } });
  expect(implied.evRevenue).toBeNull();
  expect(calculateImpliedValuations({ ...company, cashAndCashEquivalents: 80 }, summary).evEbitda.mid).toBe(13.5);
  expect(calculateImpliedValuations({ ...company, sharesOutstanding: 0 }, summary).evEbitda).toBeNull();
});
