import * as XLSX from 'xlsx';
import { buildDemoCompanyData, buildDemoCompData } from '../../services/api';
import { calculateDCF, DEFAULT_DCF_ASSUMPTIONS, generateSensitivity } from '../valuation/dcf';
import { buildValuationWorkbook } from './excelExport';

const companyData = buildDemoCompanyData('ACME');
const dcfAssumptions = { ...DEFAULT_DCF_ASSUMPTIONS, wacc: 11, terminalGrowth: 2, sharesOutstanding: 80 };
const dcfResults = calculateDCF(companyData, dcfAssumptions);
const sensitivityData = generateSensitivity(dcfResults, dcfAssumptions);
const params = { companyData, dcfAssumptions, dcfResults, sensitivityData };

test('writes five formatted sheets and preserves formula text and cached values through XLSX serialization', () => {
  const source = buildValuationWorkbook({ ...params, isDemoData: true });
  const workbook = XLSX.read(XLSX.write(source, { type: 'array', bookType: 'xlsx' }), { cellNF: true, cellStyles: true });
  expect(workbook.SheetNames).toEqual(['Summary', 'Historical Financials', 'DCF Model', 'Sensitivity', 'Comps']);
  for (const name of workbook.SheetNames) expect(workbook.Sheets[name]['!cols'].length).toBeGreaterThan(0);

  const { Summary, 'Historical Financials': history, 'DCF Model': model, Sensitivity } = workbook.Sheets;
  expect(Summary.B7.v).toMatch(/demo data/i);
  expect(Summary.B13).toMatchObject({ f: "'DCF Model'!B42", v: dcfResults.evExitMultiple });
  expect(Summary.C14).toMatchObject({ f: "'DCF Model'!C43", v: dcfResults.npvPerSharePerpetuity });
  expect(Summary.C15.v).toBeCloseTo(dcfResults.npvPerSharePerpetuity / companyData.currentPrice - 1);

  expect(history.D7).toMatchObject({ f: 'B7-C7', v: 650 });
  expect(history.K7.v).toBeCloseTo(650 / 1550);
  expect(history.L7.v).toBeCloseTo(390 / 1550);
  expect(history.M7.v).toBeCloseTo(1550 / 1400 - 1);
  expect(model.B8.f).toContain("'Historical Financials'!D7");
  const projectionKeys = ['revenue', 'cogs', 'grossProfit', 'opex', 'ebitda', 'da', 'ebit', 'tax', 'nopat', 'capex', 'nwcChange', 'fcf'];
  [...dcfResults.fullProjections, dcfResults.terminalProjection].forEach((projection, col) => {
    projectionKeys.forEach((key, row) => {
      const cell = model[XLSX.utils.encode_cell({ c: col + 1, r: row + 22 })];
      expect(cell.f).toBeTruthy();
      expect(cell.v).toBeCloseTo(projection[key]);
      expect(cell.z).toBeTruthy();
    });
  });
  expect(model.B39).toMatchObject({ f: expect.stringContaining('SUM(B36:F36)'), v: dcfResults.pvForecast });
  expect(model.B40.v).toBeCloseTo(dcfResults.tvExitMultiple);
  expect(model.C40.v).toBeCloseTo(dcfResults.tvPerpetuity);
  expect(model.B41.v).toBeCloseTo(dcfResults.pvTVExitMultiple);
  expect(model.C41.v).toBeCloseTo(dcfResults.pvTVPerpetuity);
  expect(model.B43.v).toBeCloseTo(dcfResults.npvPerShareExitMultiple);
  expect(model.C43.v).toBeCloseTo(dcfResults.npvPerSharePerpetuity);
  sensitivityData.forEach((values, row) => values.forEach((value, col) => {
    const cell = Sensitivity[XLSX.utils.encode_cell({ c: col + 1, r: row + 2 })];
    expect(cell.f).toContain("'DCF Model'!$G$34");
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
  expect(Sheets['DCF Model'].B25.v).toBe(results.fullProjections[0].grossProfit);
});

test('marks terminal-value-dependent exit outputs as #N/A when the exit multiple is blank', () => {
  const assumptions = { ...dcfAssumptions, exitMultiple: NaN };
  const source = buildValuationWorkbook({
    ...params, dcfAssumptions: assumptions, dcfResults: calculateDCF(companyData, assumptions)
  });
  const { Sheets } = XLSX.read(XLSX.write(source, { type: 'array', bookType: 'xlsx' }));
  const model = Sheets['DCF Model'];
  expect(model.B5).toBeUndefined();
  expect(model.B39).toMatchObject({ t: 'n', v: dcfResults.pvForecast });
  for (const row of [40, 41, 42, 43]) {
    expect(model[`B${row}`]).toMatchObject({ t: 'e', w: '#N/A', f: expect.stringContaining('IF(ISNUMBER($B$5),') });
  }
  expect(Sheets.Summary.B13).toMatchObject({ t: 'e', w: '#N/A' });
  expect(Sheets.Summary.B14).toMatchObject({ t: 'e', w: '#N/A' });
  expect(model.C43).toMatchObject({ t: 'n', v: dcfResults.npvPerSharePerpetuity });
});

test('calculates peer-only median and mean, excluding undefined multiples', () => {
  const peers = [1000, 500, 100].map((revenue, index) => ({
    ...buildDemoCompData(`PEER${index}`), enterpriseValue: 1000, revenue, ebitda: 0
  }));
  const { Sheets } = buildValuationWorkbook({ ...params, comps: peers });
  expect(Sheets.Comps.G3).toMatchObject({ f: 'IFERROR(D3/E3,"")', v: 15500 / 1550 });
  expect(Sheets.Comps.G7).toMatchObject({ f: expect.stringContaining('MEDIAN(G4:G6)'), v: 2 });
  expect(Sheets.Comps.G8).toMatchObject({ f: expect.stringContaining('AVERAGE(G4:G6)'), v: 13 / 3 });
  expect(Sheets.Comps.H7.v).toBe('');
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
