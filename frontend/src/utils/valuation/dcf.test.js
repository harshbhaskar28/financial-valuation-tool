import {
  buildDefaultScenarios, calculateAverageGrowth, calculateCapmWacc, calculateDCF, calculateScenarioSummary,
  generateSensitivity, generateSensitivityGrid, resizeAssumptionsForHorizon, solveReverseDcf
} from './dcf';

const assumptions = {
  wacc: 10,
  terminalGrowth: 2.5,
  exitMultiple: 12,
  revenueGrowth: [0, 0, 0, 0, 0],
  sharesOutstanding: 100
};
const company = {
  financials: [
    { year: 2024, revenue: 100, grossProfit: 60, opex: 30, ebitda: 30, capex: 5, nwc: 10, depAmort: 10 }
  ]
};

test('averages the historical year-over-year revenue growth rates', () => {
  expect(calculateAverageGrowth([{ revenue: 100 }, { revenue: 110 }, { revenue: 132 }])).toBeCloseTo(15);
});

test('uses the default growth rate when there is insufficient history', () => {
  expect(calculateAverageGrowth([])).toBe(5);
  expect(calculateAverageGrowth(company.financials)).toBe(5);
});

test('projects five years of cash flow and estimates valuation with both terminal methods', () => {
  const results = calculateDCF(company, assumptions);

  expect(results.projections.map(({ year }) => year)).toEqual([2025, 2026, 2027, 2028, 2029]);
  expect(results.projections[0].fcf).toBeCloseTo(20);
  expect(results.projections[0].pv).toBeCloseTo(18.18);
  expect(results.pvForecast).toBeCloseTo(75.8157);
  expect(results.tvExitMultiple).toBeCloseTo(369);
  expect(results.tvPerpetuity).toBeCloseTo(270);
  expect(results.npvPerShareExitMultiple).toBeCloseTo(3.05);
  expect(results.npvPerSharePerpetuity).toBeCloseTo(2.43);
});

test('returns the five-by-five sensitivity grid with the base valuation at the center', () => {
  const results = calculateDCF(company, assumptions);
  const sensitivity = generateSensitivity(results, assumptions);

  expect(sensitivity.map((row) => row.length)).toEqual([5, 5, 5, 5, 5]);
  expect(sensitivity[2][2]).toBeCloseTo(results.npvPerSharePerpetuity);
  expect(sensitivity[0][4]).toBeGreaterThan(sensitivity[4][0]);
});

test('returns no valuation or sensitivity when required data is missing', () => {
  expect(calculateDCF(null, assumptions)).toBeNull();
  expect(calculateDCF({ financials: [] }, assumptions)).toBeNull();
  expect(generateSensitivity(null, assumptions)).toEqual([]);
});

test.each([null, 0])('keeps enterprise values but returns no per-share estimates with %s shares', (sharesOutstanding) => {
  const inputs = { ...assumptions, sharesOutstanding };
  const results = calculateDCF(company, inputs);

  expect(results.evExitMultiple).toBeGreaterThan(0);
  expect(results.evPerpetuity).toBeGreaterThan(0);
  expect(results.npvPerShareExitMultiple).toBeNull();
  expect(results.npvPerSharePerpetuity).toBeNull();
  expect(generateSensitivity(results, inputs)).toEqual(Array.from({ length: 5 }, () => Array(5).fill(null)));
});

test('bridges both enterprise values to common equity and prices per share', () => {
  const financed = { ...company, totalDebt: 45, cashAndEquivalents: 12, preferredStock: 3, minorityInterest: 4 };
  const result = calculateDCF(financed, { ...assumptions, totalDebt: 40 });
  expect(result.bridge).toEqual({
    totalDebt: 40, cashAndEquivalents: 12, preferredStock: 3, minorityInterest: 4, netDebt: 28,
    equityValueExitMultiple: result.evExitMultiple - 35,
    equityValuePerpetuity: result.evPerpetuity - 35
  });
  expect(result.npvPerShareExitMultiple).toBeCloseTo((result.evExitMultiple - 35) / 100);
  expect(result.npvPerSharePerpetuity).toBeCloseTo((result.evPerpetuity - 35) / 100);
  const noShares = calculateDCF(financed, { ...assumptions, sharesOutstanding: 0 });
  expect(noShares.npvPerShareExitMultiple).toBeNull();
  expect(noShares.npvPerSharePerpetuity).toBeNull();
  expect(noShares.bridge.equityValueExitMultiple).not.toBeNull();
});

test('models changes in operating NWC off incremental revenue, including the terminal year', () => {
  const latest = { ...company.financials[0], totalCurrentAssets: 60, totalCurrentLiabilities: 30,
    cashAndCashEquivalents: 15, shortTermDebt: 5 };
  const drivers = { ...assumptions, terminalGrowth: 5, revenueGrowth: [10, 0, 0, 0, 0] };
  const result = calculateDCF({ financials: [latest] }, drivers);
  expect(result.fullProjections[0].nwcChange).toBeCloseTo(2);
  expect(result.fullProjections[1].nwcChange).toBe(0);
  expect(result.terminalProjection.nwcChange).toBeCloseTo(1.1);
  expect(calculateDCF(company, drivers).fullProjections[0].nwcChange).toBeCloseTo(1);
});

test('uses historical NWC and reflects changes in NWC rates even at flat revenue', () => {
  const history = { financials: [{ ...company.financials[0], operatingNwc: 20 }] };
  const result = calculateDCF(history, { ...assumptions, terminalGrowth: 5, nwcRate: [25, 15, 15, 15, 30] });
  expect(result.fullProjections.map(({ nwcBalance }) => nwcBalance)).toEqual([25, 15, 15, 15, 30]);
  expect(result.fullProjections.map(({ nwcChange }) => nwcChange)).toEqual([5, -10, 0, 0, 15]);
  expect(result.fullProjections[0].fcf).toBeCloseTo(15);
  expect(result.fullProjections[1].fcf).toBeCloseTo(30);
  expect(result.terminalProjection.nwcBalance).toBeCloseTo(31.5);
  expect(result.terminalProjection.nwcChange).toBeCloseTo(1.5);
});

test('pads historical driver defaults to 10 years and slices without mutating the original model', () => {
  const history = { financials: [
    { year: 2023, revenue: 80 },
    { ...company.financials[0], incomeBeforeTax: 20, incomeTaxExpense: 4 }
  ] };
  const inputs = { ...assumptions, revenueGrowth: [9], ebitdaMargin: [32], capexRate: [8] };
  const resized = resizeAssumptionsForHorizon(inputs, 10, history);
  expect(resized.revenueGrowth).toEqual([9, ...Array(9).fill(25)]);
  expect(resized.ebitdaMargin).toEqual([32, ...Array(9).fill(30)]);
  expect(resized.capexRate).toEqual([8, ...Array(9).fill(5)]);
  expect(resized.taxRate).toEqual(Array(10).fill(20));
  expect(resized.daRate).toEqual(Array(10).fill(10));
  expect(resized.nwcRate).toEqual(Array(10).fill(10));
  expect(inputs.revenueGrowth).toEqual([9]);
  const result = calculateDCF(history, resized);
  expect(result.fullProjections).toHaveLength(10);
  expect(result.fullProjections[0].ebitda).toBeCloseTo(34.88);
  expect(result.fullProjections[0].capex).toBeCloseTo(8.72);
  expect(result.terminalProjection.year).toBe(2035);
  expect(resizeAssumptionsForHorizon(resized, 5, history).revenueGrowth).toEqual([9, 25, 25, 25, 25]);
  expect(resizeAssumptionsForHorizon({}, 5, company).taxRate).toEqual(Array(5).fill(25));
});

test.each([[-2, 25], [10.2, 25], [24, 25], [0, 0], [10, 50]])(
  'uses historical tax expense %s on pretax income of 20 to default to %s%% tax',
  (incomeTaxExpense, expectedTaxRate) => {
    const history = { financials: [{ incomeBeforeTax: 20, incomeTaxExpense }] };
    expect(resizeAssumptionsForHorizon({}, 5, history).taxRate).toEqual(Array(5).fill(expectedTaxRate));
    expect(resizeAssumptionsForHorizon({ taxRate: [30] }, 5, history).taxRate)
      .toEqual([30, ...Array(4).fill(expectedTaxRate)]);
  }
);

test('mid-year discounting shifts forecast and perpetuity timing but not exit multiple timing', () => {
  const result = calculateDCF(company, { ...assumptions, horizon: 10, midYearConvention: true });
  const annual = calculateDCF(company, { ...assumptions, horizon: 10 });
  expect(result.projections[0].discountPeriod).toBe(0.5);
  expect(result.projections[9].discountPeriod).toBe(9.5);
  expect(result.projections[0].discountFactor).toBeCloseTo(1.1 ** -0.5);
  expect(result.pvForecast).toBeCloseTo(annual.pvForecast * Math.sqrt(1.1));
  expect(result.pvTVPerpetuity).toBeCloseTo(result.tvPerpetuity / 1.1 ** 9.5);
  expect(result.pvTVExitMultiple).toBeCloseTo(annual.pvTVExitMultiple);
});

test.each([[10, 10, true], [8, 10, true], [NaN, 2.5, false], [10, Infinity, false]])('validates perpetuity for WACC %s and terminal growth %s', (wacc, terminalGrowth, exitAvailable) => {
  const result = calculateDCF(company, { ...assumptions, wacc, terminalGrowth });
  for (const field of ['tvPerpetuity', 'pvTVPerpetuity', 'evPerpetuity', 'equityValuePerpetuity', 'npvPerSharePerpetuity']) {
    expect(result[field]).toBeNull();
  }
  expect(result.bridge.equityValuePerpetuity).toBeNull();
  expect(result.validationErrors[0]).toMatch(/WACC greater than terminal growth/);
  expect(Number.isFinite(result.npvPerShareExitMultiple)).toBe(exitAvailable);
});

test('computes CAPM WACC and normalizes capital structure weights', () => {
  expect(calculateCapmWacc()).toEqual({
    costOfEquity: 9.75, afterTaxCostOfDebt: 4.125, wacc: 8.625, equityWeight: 80, debtWeight: 20
  });
  expect(calculateCapmWacc({ equityWeight: 3, debtWeight: 1 })).toMatchObject({ equityWeight: 75, debtWeight: 25 });
  expect(calculateCapmWacc({ equityWeight: 0, debtWeight: 0 }).wacc).toBeNull();
});

test('values the three scenarios and weights valid funded scenarios without hiding unavailable values', () => {
  const scenarios = buildDefaultScenarios(assumptions, company);
  expect(Object.values(scenarios).map(({ probability }) => probability)).toEqual([25, 50, 25]);
  expect(scenarios.bear.assumptions).toMatchObject({ wacc: 11, exitMultiple: 10.5 });
  expect(scenarios.bull.assumptions).toMatchObject({ wacc: 9.25, exitMultiple: 13.5 });
  expect(scenarios.bull.assumptions.revenueGrowth[0]).toBe(2);
  expect(scenarios.bear.assumptions.ebitdaMargin[0]).toBe(28.5);
  const summary = calculateScenarioSummary(company, scenarios);
  for (const method of ['ExitMultiple', 'Perpetuity']) {
    const prices = Object.values(summary.scenarios).map(({ dcfResults }) => dcfResults[`npvPerShare${method}`]);
    expect(prices[2]).toBeGreaterThan(prices[1]);
    expect(prices[1]).toBeGreaterThan(prices[0]);
    expect(summary[`weightedFairValue${method}`]).toBeCloseTo((prices[0] + 2 * prices[1] + prices[2]) / 4);
  }
  scenarios.bear.assumptions.terminalGrowth = 11;
  expect(calculateScenarioSummary(company, scenarios).weightedFairValuePerpetuity).toBeNull();
  expect(calculateScenarioSummary(company).weightedFairValueExitMultiple).toBeNull();
});

test.each([['perpetuity', 'npvPerSharePerpetuity'], ['exitMultiple', 'npvPerShareExitMultiple']])('reverse-solves growth using %s', (method, field) => {
  const model = { ...assumptions, horizon: 10, midYearConvention: true, totalDebt: 20 };
  const price = calculateDCF(company, { ...model, revenueGrowth: Array(10).fill(12) })[field];
  const result = solveReverseDcf({ ...company, currentPrice: price }, model, { method });
  expect(result).toMatchObject({ converged: true, targetPrice: price, error: null });
  expect(result.impliedGrowthRate).toBeCloseTo(12);
  expect(result.calculatedPrice).toBeCloseTo(price);
});

test('reverse DCF finds an interior bracket in a non-monotonic, working-capital-heavy model', () => {
  const model = { ...assumptions, exitMultiple: 2, nwcRate: Array(5).fill(100) };
  const priceAt = (growth) => calculateDCF(company, {
    ...model, revenueGrowth: Array(5).fill(growth)
  }).npvPerShareExitMultiple;
  const targetPrice = 0.32;
  expect(priceAt(-30)).toBeLessThan(targetPrice);
  expect(priceAt(80)).toBeLessThan(targetPrice);
  expect(priceAt(20)).toBeGreaterThan(targetPrice);
  const result = solveReverseDcf(company, model, { method: 'exitMultiple', targetPrice });
  expect(result).toMatchObject({ converged: true, error: null });
  expect(result.impliedGrowthRate).toBeLessThan(20);
  expect(priceAt(result.impliedGrowthRate)).toBeCloseTo(targetPrice, 7);
});

test('reverse DCF returns a grid point that matches the target exactly', () => {
  const targetPrice = calculateDCF(company, { ...assumptions, revenueGrowth: Array(5).fill(15) }).npvPerSharePerpetuity;
  expect(solveReverseDcf(company, assumptions, { targetPrice })).toMatchObject({
    impliedGrowthRate: 15, converged: true, calculatedPrice: targetPrice, error: null
  });
});

test('reverse DCF reports invalid inputs and an out-of-range market price', () => {
  expect(solveReverseDcf(company, assumptions)).toMatchObject({ converged: false, error: expect.stringMatching(/market price/) });
  expect(solveReverseDcf(company, { ...assumptions, wacc: 2.5 }, { targetPrice: 4 }))
    .toMatchObject({ converged: false, impliedGrowthRate: null, error: expect.stringMatching(/WACC/) });
  expect(solveReverseDcf(company, assumptions, { targetPrice: 10000 }))
    .toMatchObject({ converged: false, error: expect.stringMatching(/not bracketed/) });
});

test('sensitivity grid re-discounts both forecast cash flows and TV, with dynamic axes and null cells', () => {
  const model = { ...assumptions, wacc: 4, terminalGrowth: 3, exitMultiple: 9, midYearConvention: true, totalDebt: 20 };
  const base = calculateDCF(company, model);
  const perpetuity = generateSensitivityGrid(company, model, 'perpetuity');
  const exit = generateSensitivityGrid(company, model, 'exitMultiple');
  expect(perpetuity.rowValues).toEqual([2, 3, 4, 5, 6]);
  expect(perpetuity.colValues).toEqual([2, 2.5, 3, 3.5, 4]);
  expect(exit.colValues).toEqual([7, 8, 9, 10, 11]);
  expect(perpetuity.matrix[0]).toEqual(Array(5).fill(null));
  expect(perpetuity.matrix[2][4]).toBeNull();
  expect(perpetuity.matrix[2][2]).toBeCloseTo(base.npvPerSharePerpetuity);
  expect(exit.matrix[2][2]).toBeCloseTo(base.npvPerShareExitMultiple);
  const pvAtSix = [0.5, 1.5, 2.5, 3.5, 4.5].reduce((pv, period) => pv + 20 / 1.06 ** period, 0);
  const terminalFcfAtFour = 20 * 1.04 - 0.4;
  expect(perpetuity.matrix[4][4]).toBeCloseTo((pvAtSix + terminalFcfAtFour / 0.02 / 1.06 ** 4.5 - 20) / 100);
  expect(exit.matrix[4][4]).toBeCloseTo((pvAtSix + 30 * 1.03 * 11 / 1.06 ** 5 - 20) / 100);
  expect(generateSensitivity(base, model)).toEqual(perpetuity.matrix);
  expect(generateSensitivityGrid(null, model)).toEqual({ rowValues: [], colValues: [], matrix: [] });
});
