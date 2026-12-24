import { calculateAverageGrowth, calculateDCF, generateSensitivity } from './dcf';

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
  expect(results.tvPerpetuity).toBeCloseTo(269.9167);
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
