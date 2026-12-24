import { buildFallbackDriverCommentary, buildPnlFcfSummary, normalizeDriverCommentary } from './driverSummary';

const period = (date, revenue, nwc, kind = 'FY') => ({
  date, period: kind, missingStatements: [],
  incomeStatement: {
    revenue, costOfRevenue: 60, researchAndDevelopmentExpenses: 10,
    sellingGeneralAndAdministrativeExpenses: 15, operatingExpenses: 30, ebit: 10
  },
  balanceSheet: {
    totalCurrentAssets: 30 + nwc, cashAndCashEquivalents: 10, totalCurrentLiabilities: 25,
    shortTermDebt: 5, accountsReceivable: nwc, inventory: 8, accountsPayable: 3
  },
  cashFlow: { operatingCashFlow: revenue / 4, capitalExpenditure: -5, depreciationAndAmortization: 5 }
});

test('limits displayed history and computes annual YoY margins, NWC and cash flow from normalized statements', () => {
  const annual = [2020, 2021, 2022, 2023, 2024].map((year, index) =>
    period(`${year}-12-31`, 60 + index * 20, index ** 2));
  const { columns, latest, yoy } = buildPnlFcfSummary(annual);
  expect(columns.map(({ period }) => period.date)).toEqual(['2021-12-31', '2022-12-31', '2023-12-31', '2024-12-31']);
  expect(latest).toMatchObject({ grossProfit: 80, ebitda: 15, da: 5, capex: 5, fcf: 30, changeInNwc: 7, fcfConversion: 200 });
  expect(yoy).toMatchObject({ grossMargin: 714, changeInNwc: 2 });
  expect(yoy.revenue).toBeCloseTo(100 / 6);
});

test('uses previous quarter for the NWC movement but same quarter last year for YoY', () => {
  const quarterly = [
    period('2023-03-31', 75, 10, 'Q'), period('2023-06-30', 80, 12, 'Q'),
    period('2024-03-31', 70, 20, 'Q'), period('2024-06-30', 100, 21, 'Q')
  ];
  const { latest, prior, yoy } = buildPnlFcfSummary(quarterly);
  expect(latest.changeInNwc).toBe(1);
  expect(prior.changeInNwc).toBe(2);
  expect(yoy).toMatchObject({ changeInNwc: -1, revenue: 25 });
});

test('compares annual plus LTM against a comparable trailing period, not the displayed fiscal year', () => {
  const quarterly = ['2022-12-31', '2023-03-31', '2023-06-30', '2023-09-30'].map((date) => period(date, 25, 10, 'Q'));
  const annual = [period('2023-12-31', 120, 14)];
  const ltm = period('2024-09-30', 125, 16, 'LTM');
  const { latest, prior, yoy } = buildPnlFcfSummary([...annual, ltm], { annual, quarterly });
  expect(prior.period).toMatchObject({ date: '2023-09-30', period: 'LTM' });
  expect(latest.changeInNwc).toBe(6);
  expect(yoy.revenue).toBe(25);
});

test('uses the year-ago quarterly balance sheet for LTM NWC even without comparable trailing flows', () => {
  const quarterly = [period('2023-09-30', 25, 10, 'Q')];
  const ltm = period('2024-09-30', 125, 16, 'LTM');
  const { latest, prior, yoy } = buildPnlFcfSummary([ltm], { annual: [], quarterly });
  expect(latest.changeInNwc).toBe(6);
  expect(prior).toBeNull();
  expect(yoy.revenue).toBeNull();
});

test('does not turn missing statements, non-comparable periods or unusable bases into zeroes', () => {
  const only = { ...period('2024-12-31', 100, 12), missingStatements: ['cashFlow', 'balanceSheet'] };
  const { latest, prior, yoy } = buildPnlFcfSummary([only]);
  expect(latest).toMatchObject({ da: null, ebitda: null, capex: null, fcf: null, changeInNwc: null });
  expect(prior).toBeNull();
  expect(yoy.revenue).toBeNull();
  expect(buildPnlFcfSummary([])).toEqual({ columns: [], latest: null, prior: null, yoy: {} });
});

test('fallback explains observed data, attributes it and refrains from inventing causes', () => {
  const annual = [period('2023-12-31', 80, 10), period('2024-12-31', 100, 15)];
  const fallback = buildFallbackDriverCommentary({ statements: { annual, quarterly: [], currency: 'USD' } }, annual);
  expect(fallback.headline).toContain('Revenue +25.0% YoY');
  expect(fallback.categories.workingCapital.bullets.map(({ text }) => text).join(' ')).toContain('Receivables: $10.0M → $15.0M');
  expect(fallback.categories.workingCapital.impact).toBe('negative');
  expect(fallback.categories.costAndMargin.bullets).toContainEqual({
    text: 'R&D / revenue: 10.0% (-250 bps YoY).', sourceType: 'financials', sourceLabel: 'Reported Financials'
  });
  expect(fallback.categories.capexAndFcf.bullets[3].text).toMatch(/FCF \/ EBITDA conversion: 133.3%/);
});

test('keeps primary and analyst citations, rejects unsafe links and falls back only for missing categories', () => {
  const fallback = buildFallbackDriverCommentary({}, []);
  const payload = { categories: { revenue: { bullets: [
    { text: 'Management cited product mix.', sourceType: '10-K', sourceLabel: 'FY24 filing', url: 'https://www.sec.gov/filing' },
    { text: 'Analysts highlighted pricing.', sourceType: 'Equity Research', sourceLabel: 'Broker note', url: 'data:text/html,example' }
  ] } } };
  const result = normalizeDriverCommentary(payload, fallback);
  expect(result.source).toBe('backend');
  expect(result.categories.revenue.bullets).toEqual([
    { text: 'Management cited product mix.', sourceType: '10-K', sourceLabel: 'FY24 filing', url: 'https://www.sec.gov/filing' },
    { text: 'Analysts highlighted pricing.', sourceType: 'Equity Research', sourceLabel: 'Broker note' }
  ]);
  expect(result.categories.workingCapital).toBe(fallback.categories.workingCapital);
  expect(normalizeDriverCommentary({ categories: { revenue: {} } }, fallback)).toBe(fallback);
});
