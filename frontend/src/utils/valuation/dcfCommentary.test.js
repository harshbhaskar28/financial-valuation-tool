import { buildDefaultScenarios, calculateDCF, calculateScenarioSummary } from './dcf';
import { buildDcfCommentary } from './dcfCommentary';

const company = {
  currency: 'USD', quoteCurrency: 'USD', currentPrice: 20, sharesOutstanding: 100,
  totalDebt: 200, cashAndEquivalents: 50, preferredStock: 10, minorityInterest: 5,
  statements: { annual: [{ date: '2024-09-30' }] },
  financials: [
    { year: 2022, revenue: 1000 },
    { year: 2024, revenue: 1210, grossProfit: 605, ebitda: 242, capex: 48, depAmort: 36, operatingNwc: 121 }
  ]
};
const scenarios = buildDefaultScenarios({
  horizon: 10, midYearConvention: true, wacc: 9, exitMultiple: 13, terminalGrowth: 3,
  revenueGrowth: [12, 10, 8, 6, 4, 3, 3, 3, 3, 3],
  ebitdaMargin: [21, 22, 23, 24, 25, 25, 25, 26, 26, 26],
  capexRate: Array(10).fill(5), nwcRate: Array(10).fill(10), taxRate: Array(10).fill(24)
}, company);
const results = calculateDCF(company, scenarios.base.assumptions);

test('writes quantitative active-case rationale and contrasts all operating cases', () => {
  const summary = calculateScenarioSummary(company, scenarios);
  const { approachSummary, forecastCommentary } = buildDcfCommentary({
    companyData: company, results, scenarios: summary.scenarios
  });
  expect(approachSummary.map(({ label }) => label)).toEqual([
    'Methodology', 'P&L & Cash Flow Drivers', 'Operating Cases', 'Discount Rate', 'Valuation Date & Bridge', 'Additional Assumptions'
  ]);
  expect(approachSummary[0].detail).toContain('10-year unlevered DCF');
  expect(approachSummary[2].detail).toMatch(/Base \(active\) · 50% weight: growth 12.0% → 3.0%; 26.0% terminal EBITDA margin; \$[\d.]+ exit/);
  expect(approachSummary[2].detail).toMatch(/Bull · 25% weight: growth 14.0% → 5.0%/);
  expect(approachSummary[2].detail).toMatch(/Bear · 25% weight: growth 10.0% → 1.0%/);
  expect(approachSummary[3].detail).toContain('9.00% WACC; mid-year convention on');
  expect(approachSummary[4].detail).toMatch(/2024-09-30.*\$150.0M net debt.*\$10.0M preferred.*\$5.0M minority.*100M shares/);
  expect(approachSummary[5].detail).toMatch(/24.0%.*13.0×.*3.0% perpetuity growth/);
  expect(forecastCommentary.map(({ number }) => number)).toEqual([1, 2, 3, 4]);
  expect(forecastCommentary[0].bullets.join(' ')).toMatch(/Historical revenue CAGR: 10.0%.*5-year forecast revenue CAGR: 8.0%.*Full 10-year forecast CAGR: 5.5%/);
  expect(forecastCommentary[1].bullets[0]).toMatch(/50.0%.*29.0% → 24.0%/);
  expect(forecastCommentary[2].bullets[0]).toContain('+600 bps');
  const meanConversion = results.fullProjections.reduce((sum, row) => sum + row.fcf / row.ebitda * 100, 0) / 10;
  expect(forecastCommentary[3].bullets.join(' ')).toMatch(new RegExp(`CapEx is 5.0%.*NWC is 10.0%.*averages ${meanConversion.toFixed(1)}%`));
});

test('reconciles both EV splits and finds growth that recreates the Exit Multiple terminal value', () => {
  const { valuationChecks: checks } = buildDcfCommentary({ companyData: company, results, scenarios });
  expect(checks.pvForecastShareExit).toBeCloseTo(results.pvForecast / results.evExitMultiple * 100);
  expect(checks.pvForecastShareExit + checks.pvTvShareExit).toBeCloseTo(100);
  expect(checks.pvForecastSharePerp + checks.pvTvSharePerp).toBeCloseTo(100);
  expect(checks.impliedExitMultipleFromPerp).toBeCloseTo(results.tvPerpetuity / results.terminalProjection.ebitda);
  const recalc = calculateDCF(company, { ...results.assumptions, terminalGrowth: checks.impliedPgrFromExit });
  expect(recalc.tvPerpetuity).toBeCloseTo(results.tvExitMultiple, 8);
  expect(checks.takeaway).toMatch(/Base model-implied value per share: .*under Exit Multiple.*under Perpetuity Growth.*Current market price: \$20.00/);
});

test('quantifies the conversion gap and reconciles the modeled EBITDA-to-FCF deductions', () => {
  const model = { ...results, fullProjections: [
    { ...results.fullProjections[0], ebitda: 100, fcf: 60, tax: 25, capex: 20, nwcChange: -5 },
    { ...results.fullProjections[1], ebitda: 200, fcf: 120, tax: 40, capex: 30, nwcChange: 10 },
    { ...results.fullProjections[2], ebitda: 0, fcf: -50 }
  ] };
  const bullets = (fcf) => buildDcfCommentary({
    companyData: { ...company, financials: [{ ...company.financials.at(-1), ebitda: 200, capex: 35, fcf }] },
    results: model
  }).forecastCommentary[3].bullets;
  expect(bullets(150)[1]).toMatch(/averages 60.0%.*15.0 percentage points below.*75.0%/);
  expect(bullets(150)[2]).toContain('operating taxes (−22.5 pts), CapEx (−17.5 pts) and working capital (0.0 pts)');
  expect(bullets(150)[2]).toContain('CapEx is 17.5% of forecast EBITDA versus 17.5% in the latest fiscal year.');
  expect(bullets(150)[2]).toContain('The available figures do not isolate their contribution to the gap.');
  expect(bullets(100)[1]).toMatch(/10.0 percentage points above.*50.0%/);
  expect(bullets(123)).toHaveLength(2);
  expect(bullets(null)).toHaveLength(2);
});

test('returns explicit empty and unavailable states without inventing values', () => {
  const empty = buildDcfCommentary();
  expect(empty.approachSummary).toEqual([]);
  expect(empty.forecastCommentary).toEqual([]);
  expect(empty.valuationChecks).toMatchObject({ impliedPgrFromExit: null, takeaway: 'Model-implied value is unavailable.' });
  const invalid = calculateDCF(company, { ...results.assumptions, terminalGrowth: results.assumptions.wacc });
  const { valuationChecks: checks } = buildDcfCommentary({
    companyData: { ...company, currentPrice: 0 }, results: invalid
  });
  expect(checks).toMatchObject({ pvForecastSharePerp: null, pvTvSharePerp: null, impliedExitMultipleFromPerp: null });
  expect(checks.pvTvShareExit).toBeGreaterThan(0);
  expect(checks.takeaway).toContain('No positive market quote is available');
  expect(checks.takeaway).not.toMatch(/NaN|Infinity/);
  expect(checks.takeaway).not.toContain('terminal methods disagree');
  const mismatch = buildDcfCommentary({ companyData: { ...company, quoteCurrency: 'EUR' }, results });
  expect(mismatch.valuationChecks.takeaway).toContain('Market price is EUR 20.00; currencies differ');
  expect(mismatch.valuationChecks.takeaway).not.toMatch(/above market|below market/);
});

test('compares the implied and assumed terminal inputs and identifies the higher terminal value', () => {
  const check = (exitMultiple) => buildDcfCommentary({
    companyData: company, results: calculateDCF(company, { ...results.assumptions, exitMultiple })
  }).valuationChecks;
  const baseline = check(13);
  const matchedMultiple = baseline.impliedExitMultipleFromPerp;
  const higherExit = check(matchedMultiple + 3);
  expect(higherExit.takeaway).toMatch(/terminal methods disagree:.*implies [\d.]+% perpetual growth vs\. 3\.00% assumed.*implies [\d.]+× vs\. [\d.]+× assumed.*Exit Multiple is the more aggressive terminal assumption/);
  expect(check(matchedMultiple - 3).takeaway).toContain('Perpetuity Growth is the more aggressive terminal assumption');
  expect(check(matchedMultiple).takeaway).not.toContain('terminal methods disagree');
});

test('identifies historical-baseline inputs and flags wide market gaps only when comparable', () => {
  const input = { companyData: { ...company, currentPrice: 100 }, results,
    aiAssumptionsStatus: { source: 'fallback', error: 'Raw provider error' } };
  const { approachSummary, valuationChecks } = buildDcfCommentary(input);
  expect(approachSummary.at(-1).detail).toContain('Historical-baseline heuristics');
  expect(valuationChecks.takeaway).toContain('sensitive to WACC and terminal inputs');
  expect(JSON.stringify({ approachSummary, valuationChecks })).not.toContain('Raw provider error');
  const nearMarket = buildDcfCommentary({ ...input,
    companyData: { ...company, currentPrice: 20 },
    results: { ...results, npvPerShareExitMultiple: 21, npvPerSharePerpetuity: 19 }
  });
  expect(nearMarket.valuationChecks.takeaway).not.toContain('sensitive');
  expect(buildDcfCommentary({ ...input, aiAssumptionsStatus: { source: 'ai' } }).valuationChecks.takeaway).not.toContain('sensitive');
});
