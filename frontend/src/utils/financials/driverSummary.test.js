import { buildBankThesisRisks, buildFallbackDriverCommentary, buildPnlFcfSummary, normalizeDriverCommentary } from './driverSummary';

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
  const { columns, latest, yoy, cagr } = buildPnlFcfSummary(annual);
  expect(columns.map(({ period }) => period.date)).toEqual(['2021-12-31', '2022-12-31', '2023-12-31', '2024-12-31']);
  expect(latest).toMatchObject({ grossProfit: 80, ebitda: 15, da: 5, capex: 5, fcf: 30, changeInNwc: 7, fcfConversion: 200 });
  expect(yoy).toMatchObject({ grossMargin: 714, changeInNwc: 2 });
  expect(yoy.revenue).toBeCloseTo(100 / 6);
  expect(cagr.revenue).toBeCloseTo(((140 / 80) ** (1 / 3) - 1) * 100, 1);
  expect(cagr.fcf).toBeCloseTo((2 ** (1 / 3) - 1) * 100, 1);
  expect(cagr).toMatchObject({ ebitda: 0, grossMargin: null, fcfConversion: null, operatingNwc: null, changeInNwc: null });
});

test.each([
  [25, -10, '$25.0M → −$10.0M (−$35.0M YoY, turned negative)', '−$35.0M', 'negative'],
  [-10, 25, '−$10.0M → $25.0M (+$35.0M YoY, turned positive)', '+$35.0M', 'positive'],
  [-25, -10, '−$25.0M → −$10.0M (+$15.0M YoY)', '+$15.0M', 'negative'],
  [0, 25, '$0.0M → $25.0M (+$25.0M YoY)', '+$25.0M', 'positive']
])('uses an absolute YoY change for cash flow from %s to %s', (before, current, movement, metricBadge, impact) => {
  const annual = [period('2023-12-31', 100, 10), period('2024-12-31', 120, 10)];
  annual[0].cashFlow = { operatingCashFlow: before, freeCashFlow: before };
  annual[1].cashFlow = { operatingCashFlow: current, freeCashFlow: current };
  const { categories: { capexAndFcf } } = buildFallbackDriverCommentary({
    statements: { annual, quarterly: [], currency: 'USD' }
  }, annual);
  expect(capexAndFcf).toMatchObject({ metricBadge, impact });
  expect(capexAndFcf.bullets.map(({ text }) => text)).toEqual(expect.arrayContaining([
    `Operating cash flow: ${movement}.`, `FCF: ${movement}.`
  ]));
});

test('uses previous quarter for the NWC movement but same quarter last year for YoY', () => {
  const quarterly = [
    period('2023-03-31', 75, 10, 'Q'), period('2023-06-30', 80, 12, 'Q'),
    period('2024-03-31', 70, 20, 'Q'), period('2024-06-30', 100, 21, 'Q')
  ];
  const { latest, prior, yoy, cagr } = buildPnlFcfSummary(quarterly);
  expect(latest.changeInNwc).toBe(1);
  expect(prior.changeInNwc).toBe(2);
  expect(yoy).toMatchObject({ changeInNwc: -1, revenue: 25 });
  expect(cagr.revenue).toBeNull();
  const { categories } = buildFallbackDriverCommentary({ statements: { annual: [], quarterly, currency: 'USD' } }, quarterly);
  expect(categories.workingCapital.bullets[1].text).toContain('Receivables: $20.0M → $21.0M');
});

test('reconciles trade NWC against total operating NWC and leaves unknown components unallocated', () => {
  const annual = [period('2023-12-31', 100, 28), period('2024-12-31', 110, 21.7)];
  Object.assign(annual[1].balanceSheet, { accountsReceivable: 46, inventory: 21.5, accountsPayable: 21 });
  const workingCapital = () => buildFallbackDriverCommentary({
    statements: { annual, quarterly: [], currency: 'USD' }
  }, annual).categories.workingCapital;
  expect(workingCapital().bullets[0].text).toMatch(/rose by \$13.5M \(cash use\).*fell by \$19.8M \(cash source\).*operating NWC fell by \$6.3M \(cash source\)/);
  delete annual[1].balanceSheet.inventory;
  expect(workingCapital().bullets[0].text).toBe('Operating NWC fell by $6.3M over the period.');
  expect(workingCapital().bullets).toHaveLength(3);
});

test('compares annual plus LTM against a comparable trailing period, not the displayed fiscal year', () => {
  const quarterly = ['2022-12-31', '2023-03-31', '2023-06-30', '2023-09-30'].map((date) => period(date, 25, 10, 'Q'));
  const annual = [period('2023-12-31', 120, 14)];
  const ltm = period('2024-09-30', 125, 16, 'LTM');
  const { latest, prior, yoy, cagr } = buildPnlFcfSummary([...annual, ltm], { annual, quarterly });
  expect(prior.period).toMatchObject({ date: '2023-09-30', period: 'LTM' });
  expect(latest.changeInNwc).toBe(6);
  expect(yoy.revenue).toBe(25);
  expect(cagr.revenue).toBeNull();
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
  const { latest, prior, yoy, cagr } = buildPnlFcfSummary([only]);
  expect(latest).toMatchObject({ da: null, ebitda: null, capex: null, fcf: null, changeInNwc: null });
  expect(prior).toBeNull();
  expect(yoy.revenue).toBeNull();
  expect(cagr.revenue).toBeNull();
  expect(buildPnlFcfSummary([])).toEqual({ columns: [], latest: null, prior: null, yoy: {}, cagr: {} });
});

test('does not annualize zero, negative or missing endpoints', () => {
  const annual = [period('2023-12-31', 60, 12), period('2024-12-31', 0, 15)];
  expect(buildPnlFcfSummary(annual).cagr).toMatchObject({ revenue: null, grossProfit: null, fcf: null, da: 0 });
});

test('fallback explains observed data, attributes it and refrains from inventing causes', () => {
  const annual = [period('2023-12-31', 80, 10), period('2024-12-31', 100, 15)];
  const fallback = buildFallbackDriverCommentary({ statements: { annual, quarterly: [], currency: 'USD' } }, annual);
  expect(fallback.headline).toContain('Revenue +25.0% YoY');
  expect(Object.values(fallback.categories).map(({ calloutNumber }) => calloutNumber)).toEqual([1, 2, 3, 4]);
  expect(fallback.categories.revenue.summary).toContain('+25.0% CAGR');
  expect(fallback.categories.workingCapital.bullets.map(({ text }) => text).join(' ')).toContain('Receivables: $10.0M → $15.0M');
  expect(fallback.categories.workingCapital.impact).toBe('negative');
  expect(fallback.categories.workingCapital.summary).toContain('cash use of $5.0M');
  expect(fallback.categories.costAndMargin.summary).toMatch(/Gross margin expanded 1,500 bps.*EBITDA margin compressed 375 bps.*operating leverage/);
  expect(fallback.categories.costAndMargin.bullets).toContainEqual({
    text: 'R&D / revenue: 10.0% (-250 bps YoY).', sourceType: 'financials', sourceLabel: 'Reported Financials'
  });
  expect(fallback.categories.capexAndFcf.bullets[3].text).toMatch(/FCF \/ EBITDA conversion: 133.3%/);
});

test('flags cash burn when current and prior free cash flow are negative without inventing FCF growth', () => {
  const annual = [period('2023-12-31', 5000, 12), period('2024-12-31', 6500, 12)];
  Object.assign(annual[0].cashFlow, { operatingCashFlow: 1085, capitalExpenditure: 1574 });
  Object.assign(annual[1].cashFlow, { operatingCashFlow: -2629, capitalExpenditure: 1563 });
  annual[1].incomeStatement.ebit = -3431;
  const { latest, prior, yoy } = buildPnlFcfSummary(annual);
  expect(prior.fcf).toBe(-489);
  expect(latest.fcf).toBe(-4192);
  expect(yoy.fcf).toBeNull();
  expect(buildFallbackDriverCommentary({ statements: { annual, quarterly: [], currency: 'USD' } }, annual).categories.capexAndFcf)
    .toMatchObject({
      impact: 'negative', metricBadge: '−$3,703.0M',
      riskSignal: 'Free cash flow was negative (−$4,192.0M). Operating cash flow was negative (−$2,629.0M).'
    });
});

test.each([
  [-5, -1, null, null, 'negative', 'Operating cash flow was negative'],
  [100, 75, 50, 55, 'negative', 'Operating cash flow fell 25.0% YoY'],
  [100, 95, -5, -1, 'negative', 'Free cash flow was negative'],
  [100, 95, 50, 55, 'positive', undefined],
  [null, null, null, null, 'neutral', undefined]
])('screens changes in operating cash flow without marking unknown data as cash burn', (priorOcf, latestOcf, priorFcf, latestFcf, impact, risk) => {
  const annual = [period('2023-12-31', 100, 12), period('2024-12-31', 100, 12)];
  Object.assign(annual[0].cashFlow, { operatingCashFlow: priorOcf, capitalExpenditure: null, freeCashFlow: priorFcf });
  Object.assign(annual[1].cashFlow, { operatingCashFlow: latestOcf, capitalExpenditure: null, freeCashFlow: latestFcf });
  const { capexAndFcf } = buildFallbackDriverCommentary({ statements: { annual, quarterly: [], currency: 'USD' } }, annual).categories;
  expect(capexAndFcf.riskSignal).toEqual(risk ? expect.stringContaining(risk) : undefined);
  expect(capexAndFcf.impact).toBe(impact);
});

test('keeps primary and analyst citations, rejects unsafe links and falls back only for missing categories', () => {
  const fallback = buildFallbackDriverCommentary({}, []);
  const payload = { categories: { revenue: { bullets: [
    { text: 'Management cited product mix.', sourceType: '10-K', sourceLabel: 'FY24 filing', url: 'https://www.sec.gov/filing' },
    { text: 'Analysts highlighted pricing.', sourceType: 'Equity Research', sourceLabel: 'Broker note', url: 'data:text/html,example' }
  ] } } };
  const result = normalizeDriverCommentary(payload, fallback);
  expect(result.source).toBe('backend');
  expect(result.categories.revenue.calloutNumber).toBe(1);
  expect(result.categories.revenue.bullets).toEqual([
    { text: 'Management cited product mix.', sourceType: '10-K', sourceLabel: 'FY24 filing', url: 'https://www.sec.gov/filing' },
    { text: 'Analysts highlighted pricing.', sourceType: 'Equity Research', sourceLabel: 'Broker note' }
  ]);
  expect(result.categories.workingCapital).toBe(fallback.categories.workingCapital);
  expect(normalizeDriverCommentary({ categories: { revenue: {} } }, fallback)).toBe(fallback);
});

const bankPeriod = (date, incomeStatement, kind = 'FY') => ({
  date, period: kind, missingStatements: [], incomeStatement, cashFlow: {},
  balanceSheet: { totalEquity: 70, goodwill: 10, intangibleAssets: 0, preferredStock: 0, totalAssets: 1010 }
});

test('grounds four bank drivers and risks in comparable-period operating and capital metrics', () => {
  const prior = bankPeriod('2024-12-31', {
    netInterestIncome: 120, noninterestIncome: 30, noninterestExpense: 90, provisionForCreditLosses: 10
  });
  const latest = bankPeriod('2025-12-31', {
    netInterestIncome: 100, noninterestIncome: 25, noninterestExpense: 78, provisionForCreditLosses: 12, netIncomeToCommon: 9
  });
  const periods = [prior, latest];
  const bank = { industry: 'Banks—Regional', sharesOutstanding: 10, statements: { annual: periods, currency: 'USD' } };
  const commentary = buildFallbackDriverCommentary(bank, periods);
  const { categories } = commentary;
  expect(commentary.headline).toBe('FY 2025 vs. FY 2024');
  expect(Object.keys(categories)).toEqual(['nii', 'creditQuality', 'efficiency', 'capital']);
  expect(Object.values(categories).map(({ impact }) => impact)).toEqual(['negative', 'negative', 'negative', 'negative']);
  expect(categories.nii.bullets[0].text).toMatch(/\$100.0M; -16.7% YoY; 80.0% of bank revenue/);
  expect(categories.creditQuality.bullets[0].text).toContain('$12.0M; +20.0% YoY; 12.0% of NII');
  expect(categories.efficiency.bullets[0].text).toContain('62.4%; +240 bps YoY');
  expect(categories.capital.bullets[0].text).toContain('ROTCE was 15.0%; TBV/share was $6.00; TCE / tangible assets was 6.0%');
  expect(buildBankThesisRisks(bank, periods)).toMatchObject([
    expect.stringContaining('$100.0M'), expect.stringContaining('+20.0% YoY'),
    expect.stringContaining('+240 bps YoY'), expect.stringContaining('6.0% TCE / tangible assets')
  ]);
  expect(normalizeDriverCommentary({ categories: { revenue: { bullets: [{ text: 'Generic revenue.' }] } } }, commentary))
    .toBe(commentary);
});

test('reports bank data gaps without fabricating YoY or current values', () => {
  const bank = { industry: 'Banking' };
  const commentary = buildFallbackDriverCommentary(bank, []);
  expect(commentary.headline).toContain('No bank financial statements');
  expect(Object.values(commentary.categories).every(({ bullets, impact }) => !bullets.length && impact === 'neutral')).toBe(true);
  expect(buildBankThesisRisks(bank, [])).toEqual([
    expect.stringContaining('NII was unavailable'), expect.stringContaining('Credit loss provisions were unavailable')
  ]);
  expect(buildBankThesisRisks({ sector: 'Industrials' }, [])).toEqual([]);
});
