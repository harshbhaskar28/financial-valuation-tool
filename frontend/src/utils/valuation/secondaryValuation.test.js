import { calculateDDM, calculateEPV, calculateHistoricalMultiplesValuation } from './secondaryValuation';

const company = {
  marketCap: 220, totalDebt: 50, cashAndCashEquivalents: 20, sharesOutstanding: 10,
  financials: [{ ebit: 15 }, { ebit: null }, { ebit: 25, ebitda: 50, netIncome: 20, dividendsPaid: 5 }]
};

test('default historical bands are centered on current multiples, with optional overrides', () => {
  const { evEbitda, pe } = calculateHistoricalMultiplesValuation(company);
  expect(evEbitda).toMatchObject({ low: 18.25, mid: 22, high: 25.75 });
  expect(pe).toMatchObject({ low: 18.7, mid: 22 });
  expect(pe.high).toBeCloseTo(25.3);
  const { pe: custom } = calculateHistoricalMultiplesValuation(company, { pe: { low: 8, mid: 9 } });
  expect(custom).toMatchObject({ low: 16, mid: 18 });
  expect(custom.high).toBeCloseTo(25.3);
  expect(calculateHistoricalMultiplesValuation(company, { evEbitda: { low: 9 } }).evEbitda).toBeNull();
  expect(calculateHistoricalMultiplesValuation({}).pe).toBeNull();
});

test('EV/Revenue values positive sales even when earnings and free cash flow are negative', () => {
  const lossMaker = { ...company, industry: 'Software', financials: [
    { year: 2023, revenue: 80 },
    { year: 2024, revenue: 100, grossProfit: 60, ebitda: -40, netIncome: -50, fcf: -60 }
  ] };
  const valuation = calculateHistoricalMultiplesValuation(lossMaker);
  expect(valuation).toMatchObject({
    evRevenue: {
      mid: 69.5, multiples: { mid: 7.25 },
      benchmark: { sectorLabel: 'Software / cloud', baseMultiple: 5, revenueGrowth: 25, grossMargin: 60, midMultiple: 7.25 }
    },
    evEbitda: null, pe: null
  });
  expect(calculateHistoricalMultiplesValuation({ ...lossMaker, marketCap: 1000, currentPrice: 100, enterpriseValue: 900 }).evRevenue).toEqual(valuation.evRevenue);
  expect(calculateHistoricalMultiplesValuation(lossMaker, { evRevenue: { mid: 7 } }).evRevenue.mid).toBe(67);
  expect(calculateHistoricalMultiplesValuation(lossMaker, { evRevenue: { low: 8 } }).evRevenue).toBeNull();
  expect(calculateHistoricalMultiplesValuation({ ...lossMaker, financials: [{ revenue: 0 }] }).evRevenue).toBeNull();
  expect(calculateHistoricalMultiplesValuation({ ...lossMaker, financials: [{ revenue: 100 }] }).evRevenue).toBeNull();
  expect(calculateHistoricalMultiplesValuation({ ...lossMaker, financials: [{ revenue: 100, grossProfit: 60 }] }).evRevenue.benchmark).toMatchObject({
    revenueGrowth: null, grossMargin: 60, midMultiple: 6
  });
});

test('earnings power value normalizes historical EBIT and bridges after-tax operating value to equity', () => {
  const epv = calculateEPV(company, { wacc: 10, taxRate: 0.25 });
  expect(epv).toMatchObject({ normalizedEBIT: 20, nopat: 15, enterpriseValue: 150, equityValue: 120, mid: 12 });
  expect(epv.low).toBeCloseTo((15 / 0.11 - 30) / 10);
  expect(epv.high).toBeCloseTo((15 / 0.09 - 30) / 10);
  expect(calculateEPV(company, { wacc: 1 })).toBeNull();
  expect(calculateEPV(company, { taxRate: 1.5 })).toBeNull();
  expect(calculateEPV({ ...company, financials: [] })).toBeNull();
});

test('Gordon Growth uses a forward dividend and suppresses unavailable or invalid sensitivity bands', () => {
  const ddm = calculateDDM(company);
  expect(ddm.nextDividendPerShare).toBeCloseTo(0.515);
  expect(ddm.low).toBeCloseTo(0.515 / 0.08);
  expect(ddm.mid).toBeCloseTo(0.515 / 0.07);
  expect(ddm.high).toBeCloseTo(0.515 / 0.06);
  expect(calculateDDM({ ...company, financials: [{ dividendsPaid: 0 }] })).toBeNull();
  expect(calculateDDM(company, { costOfEquity: 3, dividendGrowth: 3 })).toBeNull();
  expect(calculateDDM(company, { costOfEquity: 4, dividendGrowth: 3 })).toMatchObject({ low: 25.75, mid: 51.5, high: null });
});
