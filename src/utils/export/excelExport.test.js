import * as XLSX from 'xlsx';
import { buildDemoCompanyData, buildDemoCompData } from '../../services/api';
import { calculateCompsSummary, calculateTargetCompsRow } from '../valuation/comps';
import { calculateDCF, DEFAULT_DCF_ASSUMPTIONS, generateSensitivityGrid } from '../valuation/dcf';
import { buildValuationWorkbook } from './excelExport';

const companyData = buildDemoCompanyData('ACME');
const dcfAssumptions = { ...DEFAULT_DCF_ASSUMPTIONS, wacc: 11, terminalGrowth: 2, sharesOutstanding: 80 };
const dcfResults = calculateDCF(companyData, dcfAssumptions);
const sensitivityData = generateSensitivityGrid(companyData, dcfAssumptions);
const params = { companyData, dcfAssumptions, dcfResults, sensitivityData };

test('writes five formatted sheets and preserves formula text and cached values through XLSX serialization', () => {
  const source = buildValuationWorkbook({ ...params, isDemoData: true });
  const workbook = XLSX.read(XLSX.write(source, { type: 'array', bookType: 'xlsx' }), { cellNF: true, cellStyles: true });
  expect(workbook.SheetNames).toEqual(['Summary', 'Historical Financials', 'DCF Model', 'Sensitivity', 'Comps']);
  for (const name of workbook.SheetNames) expect(workbook.Sheets[name]['!cols'].length).toBeGreaterThan(0);

  const { Summary, 'Historical Financials': history, 'DCF Model': model, Sensitivity } = workbook.Sheets;
  expect(Summary.B7.v).toMatch(/demo data/i);
  expect(Summary.B13).toMatchObject({ f: "'DCF Model'!B46", v: dcfResults.evExitMultiple });
  expect(Summary.C19).toMatchObject({ f: "'DCF Model'!C52", v: dcfResults.npvPerSharePerpetuity });
  expect(Summary.C20.v).toBeCloseTo(dcfResults.npvPerSharePerpetuity / companyData.currentPrice - 1);

  expect(history.D7).toMatchObject({ f: 'B7-C7', v: 650 });
  expect(history.K7.v).toBeCloseTo(650 / 1550);
  expect(history.L7.v).toBeCloseTo(390 / 1550);
  expect(history.M7.v).toBeCloseTo(1550 / 1400 - 1);
  expect(model.B8.f).toContain("'Historical Financials'!D7");
  expect(model.B6).toMatchObject({ f: 'COUNT(B25:F25)', v: 5 });
  const projectionKeys = ['revenue', 'cogs', 'grossProfit', 'opex', 'ebitda', 'da', 'ebit', 'tax', 'nopat', 'capex', 'nwcBalance', 'nwcChange', 'fcf'];
  [...dcfResults.fullProjections, dcfResults.terminalProjection].forEach((projection, col) => {
    projectionKeys.forEach((key, row) => {
      const cell = model[XLSX.utils.encode_cell({ c: col + 1, r: row + 25 })];
      expect(cell.f).toBeTruthy();
      expect(cell.v).toBeCloseTo(projection[key]);
      expect(cell.z).toBeTruthy();
    });
  });
  expect(model.B43).toMatchObject({ f: expect.stringContaining('SUM(B40:F40)'), v: dcfResults.pvForecast });
  expect(model.B44.v).toBeCloseTo(dcfResults.tvExitMultiple);
  expect(model.C44.v).toBeCloseTo(dcfResults.tvPerpetuity);
  expect(model.B45.v).toBeCloseTo(dcfResults.pvTVExitMultiple);
  expect(model.C45.v).toBeCloseTo(dcfResults.pvTVPerpetuity);
  expect(model.B52.v).toBeCloseTo(dcfResults.npvPerShareExitMultiple);
  expect(model.C52.v).toBeCloseTo(dcfResults.npvPerSharePerpetuity);
  sensitivityData.matrix.forEach((values, row) => values.forEach((value, col) => {
    const cell = Sensitivity[XLSX.utils.encode_cell({ c: col + 1, r: row + 2 })];
    expect(cell.f).toContain("NPV($A" + (row + 3) + ",'DCF Model'!$B$38:$F$38)");
    expect(cell.v).toBeCloseTo(value);
  }));
});

test('reconciles reported gross profit when it differs from revenue less COGS', () => {
  const financials = [{ ...companyData.financials[4], grossProfit: 0 }];
  const company = { ...companyData, financials };
  const results = calculateDCF(company, dcfAssumptions);
  const { Sheets } = buildValuationWorkbook({ ...params, companyData: company, dcfResults: results, sensitivityData: undefined });
  expect(Sheets['Historical Financials'].D3.v).toBe(650);
  expect(Sheets['Historical Financials'].N3.v).toBe(-650);
  expect(Sheets['DCF Model'].B8).toMatchObject({ v: 0, f: expect.stringContaining("'Historical Financials'!N3") });
  expect(Sheets['DCF Model'].B28.v).toBe(results.fullProjections[0].grossProfit);
});

test.each([
  ['reported NWC', {}, 30, true],
  ['missing reported NWC', { nwc: undefined }, 0, true],
  ['explicit operating NWC', { operatingNwc: 48 }, 48, false],
  ['balance-sheet operating NWC', { totalCurrentAssets: 72, totalCurrentLiabilities: 32, cashAndEquivalents: 20, shortTermDebt: 10 }, 30, false]
])('uses the engine’s opening balance for %s', (_, overrides, openingNwc, linked) => {
  const financials = [{
    ...companyData.financials[4],
    operatingNwc: undefined, totalCurrentAssets: undefined, totalCurrentLiabilities: undefined,
    cashAndCashEquivalents: undefined, shortTermDebt: undefined, shortTermInvestments: undefined,
    ...overrides
  }];
  const company = { ...companyData, financials };
  const results = calculateDCF(company, dcfAssumptions);
  const { Sheets } = buildValuationWorkbook({ ...params, companyData: company, dcfResults: results, sensitivityData: undefined });
  const openingNwcCell = Sheets['Historical Financials'].O3;
  expect(openingNwcCell.v).toBe(openingNwc);
  expect(openingNwcCell.f).toBe(linked ? 'IF(ISNUMBER(I3),I3,0)' : undefined);
  const model = Sheets['DCF Model'];
  expect(model.B10).toMatchObject({ f: "'Historical Financials'!O3", v: openingNwc });
  expect(model.B37).toMatchObject({ f: 'B36-$B$10', v: results.fullProjections[0].nwcChange });
  expect(model.B38).toMatchObject({ f: 'B34+B31-B35-B37', v: results.fullProjections[0].fcf });
});

test('marks terminal-value-dependent exit outputs as #N/A when the exit multiple is blank', () => {
  const assumptions = { ...dcfAssumptions, exitMultiple: NaN };
  const source = buildValuationWorkbook({
    ...params, dcfAssumptions: assumptions, dcfResults: calculateDCF(companyData, assumptions), sensitivityData: undefined
  });
  const { Sheets } = XLSX.read(XLSX.write(source, { type: 'array', bookType: 'xlsx' }));
  const model = Sheets['DCF Model'];
  expect(model.B5).toBeUndefined();
  expect(model.B43).toMatchObject({ t: 'n', v: dcfResults.pvForecast });
  expect(model.B44.f).toContain('IF(ISNUMBER($B$5),');
  for (const row of [44, 45, 46, 51, 52]) {
    expect(model[`B${row}`]).toMatchObject({ t: 'e', w: '#N/A' });
  }
  expect(Sheets.Summary.B18).toMatchObject({ t: 'e', w: '#N/A' });
  expect(Sheets.Summary.B19).toMatchObject({ t: 'e', w: '#N/A' });
  expect(model.C52).toMatchObject({ t: 'n', v: dcfResults.npvPerSharePerpetuity });
});

test('uses normalized ten-year drivers, mid-year discounting, and the engine equity bridge', () => {
  const assumptions = {
    ...dcfAssumptions, horizon: 10, midYearConvention: true,
    totalDebt: 500, cashAndEquivalents: 125, preferredStock: 30, minorityInterest: 20,
    ebitdaMargin: [28, 32], taxRate: [20, 24], nwcRate: [3, 4]
  };
  const results = calculateDCF(companyData, assumptions);
  const { Sheets } = buildValuationWorkbook({ ...params, dcfResults: results, sensitivityData: undefined });
  const model = Sheets['DCF Model'];
  expect(model.B6).toMatchObject({ f: 'COUNT(B25:K25)', v: 10 });
  expect(model.B9.v).toBe(true);
  expect(model.C18.v).toBeCloseTo(0.32);
  expect(model.K22.v).toBeCloseTo(results.assumptions.nwcRate[9] / 100);
  expect(model.K39.v).toBeCloseTo(results.fullProjections[9].discountFactor);
  expect(model.L38.v).toBeCloseTo(results.terminalProjection.fcf);
  expect(model.B51).toMatchObject({ f: 'B46-B47+B48-B49-B50', v: results.bridge.equityValueExitMultiple });
  expect(model.C52).toMatchObject({ f: 'IF($B$7>0,C51/$B$7,NA())', v: results.npvPerSharePerpetuity });
  expect(Sheets.Summary.B17.v).toBeCloseTo(results.bridge.equityValueExitMultiple);
  expect(Sheets.Sensitivity.B3.f).toContain("'DCF Model'!$B$38:$K$38");
  expect(Sheets.Sensitivity.D5.v).toBeCloseTo(results.npvPerSharePerpetuity);
});

test('stores #N/A for invalid perpetuity and sensitivity cells while preserving the exit valuation', () => {
  const results = calculateDCF(companyData, { ...dcfAssumptions, wacc: 3, terminalGrowth: 3 });
  const { Sheets } = buildValuationWorkbook({ ...params, dcfResults: results, sensitivityData: undefined });
  expect(Sheets['DCF Model'].C52.t).toBe('e');
  expect(Sheets['DCF Model'].B52.v).toBeCloseTo(results.npvPerShareExitMultiple);
  expect(Sheets.Sensitivity.D5).toMatchObject({ t: 'e', f: expect.stringContaining('$A5<=D$2') });
});

test.each([
  ['totalDebt', 11, 47], ['cashAndEquivalents', 12, 48], ['preferredStock', 13, 49], ['minorityInterest', 14, 50]
])('does not treat a cleared %s input as zero in the equity bridge or sensitivity', (key, input, bridge) => {
  const results = calculateDCF(companyData, { ...dcfAssumptions, [key]: NaN });
  const { Sheets } = buildValuationWorkbook({ ...params, dcfResults: results, sensitivityData: undefined });
  const model = Sheets['DCF Model'];
  expect(model[`B${input}`]).toBeUndefined();
  expect(model[`B${bridge}`]).toMatchObject({ t: 'e', f: expect.stringContaining(`ISNUMBER($B$${input})`) });
  expect(model.B46.v).toBeCloseTo(results.evExitMultiple);
  expect(model.B51.t).toBe('e');
  expect(model.C52.t).toBe('e');
  expect(model.E11.t).toBe(input <= 12 ? 'e' : 'n');
  expect(Sheets.Sensitivity.D5).toMatchObject({ t: 'e', f: expect.stringContaining(`ISNUMBER('DCF Model'!$B$${input})`) });
});

test('calculates peer-only median and mean, excluding undefined multiples', () => {
  const peers = [1000, 500, 100].map((revenue, index) => ({
    ...calculateTargetCompsRow({
      name: `Peer ${index}`, marketCap: 900, totalDebt: 120, cash: 20,
      financials: [{ revenue: revenue / 2 }, { revenue, ebitda: 0, ebit: 50, netIncome: 30, fcf: 45 }]
    }),
    totalDebt: 120, cash: 20
  }));
  const { Sheets } = buildValuationWorkbook({ ...params, comps: peers });
  expect(Sheets.Comps.D3).toMatchObject({ f: expect.stringContaining('Q3-R3'), v: 15500 });
  expect(Sheets.Comps.G3).toMatchObject({ f: expect.stringContaining('D3/E3'), v: 15500 / 1550 });
  expect(Sheets.Comps.D4).toMatchObject({ f: expect.stringContaining('Q4-R4'), v: 1000 });
  expect(Sheets.Comps.I4).toMatchObject({ f: expect.stringContaining('D4/N4'), v: 20 });
  expect(Sheets.Comps.J4).toMatchObject({ f: expect.stringContaining('C4/O4'), v: 30 });
  expect(Sheets.Comps.K4).toMatchObject({ f: expect.stringContaining('C4/P4'), v: 20 });
  expect(Sheets.Comps.L4.v).toBe(1);
  expect(Sheets.Comps.M4.v).toBe(0);
  expect(Sheets.Comps.G7).toMatchObject({ f: expect.stringContaining('PERCENTILE(G4:G6,0.25)'), v: 1.5 });
  expect(Sheets.Comps.G8).toMatchObject({ f: expect.stringContaining('MEDIAN(G4:G6)'), v: 2 });
  expect(Sheets.Comps.G9).toMatchObject({ f: expect.stringContaining('AVERAGE(G4:G6)'), v: 13 / 3 });
  expect(Sheets.Comps.G10).toMatchObject({ f: expect.stringContaining('PERCENTILE(G4:G6,0.75)'), v: 6 });
  expect(Sheets.Comps.H7.v).toBe('');
  expect(Sheets.Comps.L7.v).toBe(calculateCompsSummary(peers).revenueGrowth.p25 / 100);
});

test('uses the engine EV fallback and explicit overrides when net debt inputs are incomplete', () => {
  const target = { ...companyData, totalDebt: 50, netDebt: null, enterpriseValue: null,
    cashAndCashEquivalents: null, financials: [{ revenue: 200 }] };
  const workbook = (company) => buildValuationWorkbook({ companyData: company }).Sheets.Comps;
  expect(workbook(target).D3.v).toBe(target.marketCap);
  expect(workbook(target).U3.v).toBe('Estimated');
  expect(workbook(target).A5.v).toMatch(/estimated EV uses market cap/i);
  expect(workbook({ ...target, cashAndEquivalents: 25 }).D3.v).toBe(target.marketCap + 25);
  expect(workbook({ ...target, netDebt: 75 }).S3.v).toBe(75);
  expect(workbook({ ...target, enterpriseValue: 1234 }).T3.v).toBe(1234);
});

test('labels only demo peers as demo in the workbook', () => {
  const comps = [{ ...buildDemoCompData('DEMO'), isDemo: true }, buildDemoCompData('LIVE')];
  const { Sheets } = buildValuationWorkbook({ ...params, comps });
  expect(Sheets.Comps.A4.v).toBe('DEMO Corp (Demo)');
  expect(Sheets.Comps.A5.v).toBe('LIVE Corp');
});

test('includes the target alone without peers and marks missing DCF data unavailable', () => {
  const { Sheets } = buildValuationWorkbook({ ...params, companyData: { ...companyData, financials: [] }, dcfResults: null });
  expect(Sheets.Summary.B7).toBeUndefined();
  expect(Sheets['DCF Model'].A2.v).toMatch(/unavailable/i);
  expect(Sheets.Sensitivity.A2.v).toMatch(/unavailable/i);
  expect(Sheets.Comps.A3.v).toMatch(/target/i);
  expect(Sheets.Comps.G3.v).toBe('');
  expect(Sheets.Comps.G4).toBeUndefined();
});

test('includes each partial-statement warning in the workbook summary', () => {
  const dataWarnings = ['Balance sheet data was unavailable.', 'Cash flow statement data was unavailable.'];
  const { Sheets } = buildValuationWorkbook({ ...params, dataWarnings });
  const text = XLSX.utils.sheet_to_csv(Sheets.Summary);
  expect(text).toContain('PARTIAL FINANCIAL STATEMENTS');
  dataWarnings.forEach((warning) => expect(text).toContain(warning));
});
