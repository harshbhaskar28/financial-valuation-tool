import ExcelJS from 'exceljs';
import { buildDemoCompanyData, buildDemoCompData } from '../../services/api';
import { calculateCompsSummary, calculateTargetCompsRow } from '../valuation/comps';
import { buildBankValuationSummary } from '../valuation/bankValuationSummary';
import { buildDefaultScenarios, calculateDCF, DEFAULT_DCF_ASSUMPTIONS, generateSensitivityGrid } from '../valuation/dcf';
import { buildValuationWorkbook, exportValuationExcel } from './excelExport';

const companyData = buildDemoCompanyData('ACME');
const dcfAssumptions = { ...DEFAULT_DCF_ASSUMPTIONS, wacc: 11, terminalGrowth: 2, sharesOutstanding: 80 };
const dcfResults = calculateDCF(companyData, dcfAssumptions);
const params = { companyData, dcfResults };
const sheets = (options = {}) => buildValuationWorkbook({ ...params, ...options });
const unavailable = { error: '#N/A' };
const rowWith = (sheet, label) => sheet.getRows(1, sheet.rowCount).find((row) => row.getCell(1).value === label);

test('round-trips seven banker-formatted worksheets, cached values and live links', async () => {
  const date = new Date('2024-12-31T00:00:00Z');
  const source = sheets({ asOf: date, isDemoData: true });
  const workbook = await new ExcelJS.Workbook().xlsx.load(await source.xlsx.writeBuffer());
  expect(workbook.worksheets.map(({ name }) => name)).toEqual([
    'Cover', 'P&L Summary', 'DCF Model', 'Sensitivity', 'Football Field', 'Comps', 'Historical Financials'
  ]);
  workbook.worksheets.forEach((sheet, index) => {
    expect(sheet.views[0]).toMatchObject({ showGridLines: false,
      ...(index === 0 ? {} : { state: 'frozen', xSplit: 1, ySplit: 4 }) });
    expect(sheet.getCell('A1').fill.fgColor.argb).toBe('FF091F40');
    expect(sheet.getCell('A1').font).toMatchObject({ name: 'Arial', size: index ? 9 : 14, bold: true, color: { argb: 'FFFFFFFF' } });
    expect(sheet.getColumn(1).width).toBeGreaterThan(10);
  });
  const cover = workbook.getWorksheet('Cover');
  const history = workbook.getWorksheet('Historical Financials');
  const pnl = workbook.getWorksheet('P&L Summary');
  const model = workbook.getWorksheet('DCF Model');
  expect(cover.getCell('A1').value).toBe('ACME Corporation Financial Valuation Model');
  expect(cover.getCell('B3').value).toEqual(date);
  expect(cover.getCell('B4').value).toMatch(/demo data/i);
  expect(cover.getCell('A10').value).toBe('Model-Implied Value per Share');
  expect(cover.getCell('C10').value).toMatchObject({ formula: "'DCF Model'!C52", result: dcfResults.npvPerSharePerpetuity });
  expect(cover.getCell('C11').result).toBeCloseTo(dcfResults.npvPerSharePerpetuity / companyData.currentPrice - 1);
  expect(cover.getCell('B7').numFmt).toBe('"$"#,##0.00_);("$"#,##0.00);"-"');
  expect(history.getCell('B9').font.color.argb).toBe('FF0000FF');
  expect(history.getCell('D9').font.color.argb).toBe('FF000000');
  expect(history.getCell('D9').value).toMatchObject({ formula: expect.stringContaining('B9-C9'), result: 650 });
  expect(history.getCell('K9').result).toBeCloseTo(650 / 1550);
  expect(history.getCell('L9').result).toBeCloseTo(390 / 1550);
  expect(history.getCell('M9').result).toBeCloseTo(1550 / 1400 - 1);
  expect(pnl.getCell('B4').numFmt).toBe('0"A"');
  expect(pnl.getCell('G4').numFmt).toBe('0"E"');
  expect(pnl.getCell('B5').numFmt).toBe('"$"#,##0.0_);("$"#,##0.0);"-"');
  expect(pnl.getCell('B5').formula).toContain("'Historical Financials'!B5");
  expect(pnl.getCell('G5').formula).toContain("'DCF Model'!B26");
  expect(pnl.getCell('G5').font.color.argb).toBe('FF008000');
  expect(pnl.getCell('G5').border).toMatchObject({ top: { style: 'thin' }, bottom: { style: 'double' } });
  expect(pnl.getCell('G6').font.italic).toBe(true);
  expect(pnl.getCell('G6').font.color.argb).toBe('FF000000');
  expect(pnl.getCell('G6').numFmt).toBe('0.0%_);(0.0%)');
  expect(pnl.getCell('L5').formula).toContain('RATE(');
  expect(pnl.getCell('L5').result).toBeCloseTo((1550 / 1000) ** 0.25 - 1);
  expect(pnl.getCell('M5').result).toBeCloseTo((dcfResults.fullProjections.at(-1).revenue / 1550) ** 0.2 - 1);
  expect(model.getCell('B3').fill.fgColor.argb).toBe('FFFFFFCC');
  expect(model.getCell('B3').font.color.argb).toBe('FF0000FF');
  expect(model.getCell('B5').numFmt).toBe('0.0"x"');
  expect(model.getCell('B8').formula).toContain("'Historical Financials'!D9");
  expect(model.getCell('B8').font.color.argb).toBe('FF008000');
  expect(model.getCell('B6').value).toMatchObject({ formula: 'COUNT(B25:F25)', result: 5 });
  const keys = ['revenue', 'cogs', 'grossProfit', 'opex', 'ebitda', 'da', 'ebit', 'tax', 'nopat', 'capex', 'nwcBalance', 'nwcChange', 'fcf'];
  [...dcfResults.fullProjections, dcfResults.terminalProjection].forEach((projection, index) => {
    keys.forEach((key, row) => {
      const cell = model.getRow(row + 26).getCell(index + 2);
      expect(cell.formula).toBeTruthy();
      expect(cell.result).toBeCloseTo(projection[key]);
      expect(cell.numFmt).toBe('#,##0.0_);(#,##0.0);"-"');
    });
  });
  expect(model.getCell('B43').value).toMatchObject({ formula: expect.stringContaining('SUM(B40:F40)'), result: dcfResults.pvForecast });
  for (const [column, method] of [['B', 'ExitMultiple'], ['C', 'Perpetuity']]) {
    expect(model.getCell(`${column}44`).result).toBeCloseTo(dcfResults[`tv${method}`]);
    expect(model.getCell(`${column}45`).result).toBeCloseTo(dcfResults[`pvTV${method}`]);
    expect(model.getCell(`${column}52`).result).toBeCloseTo(dcfResults[`npvPerShare${method}`]);
    expect(model.getCell(`${column}53`).result + model.getCell(`${column}54`).result).toBeCloseTo(1);
  }
  const growth = model.getCell('B55').result * 100;
  expect(calculateDCF(companyData, { ...dcfAssumptions, terminalGrowth: growth }).tvPerpetuity).toBeCloseTo(dcfResults.tvExitMultiple);
  expect(model.getCell('C56').result).toBeCloseTo(dcfResults.tvPerpetuity / dcfResults.terminalProjection.ebitda);
  expect(rowWith(model, 'Model Approach Summary')).toBeDefined();
  const operatingCases = rowWith(model, 'Operating Cases').getCell(2).value;
  expect(operatingCases).toMatch(/\nActive Case:.*\nIllustrative Upside:.*\nIllustrative Downside:/s);
  expect(operatingCases).not.toContain('weight');
  expect(rowWith(model, 'Valuation Takeaway').getCell(2).value).toMatch(/model-implied value per share/);
  expect(rowWith(model, 'Valuation Takeaway').getCell(2).value).toContain('Exit Multiple is the more aggressive terminal assumption');
  expect(rowWith(pnl, 'Numbered Forecast Commentary')).toBeDefined();
  expect([18, 19, 20, 21].map((number) => pnl.getRow(number).getCell(1).value[0])).toEqual(['1', '2', '3', '4']);
  expect(pnl.getCell('B21').value).toMatch(/percentage points below.*reported FCF conversion of 74.4%/);
  expect(pnl.getCell('B21').value).toMatch(/operating taxes .*CapEx .*working capital .*cash release/);
  expect(rowWith(pnl, 'Historical Working Capital').getCell(2).value).toMatch(/rose by \$13.5M \(cash use\).*fell by \$19.8M \(cash source\).*operating NWC fell by \$6.3M \(cash source\)/);
});

test('uses supplied scenarios and probability weights without relabeling the active case as Base', () => {
  const scenarios = buildDefaultScenarios(dcfAssumptions, companyData);
  scenarios.bear.probability = 40;
  scenarios.base.probability = 35;
  const selectedResult = calculateDCF(companyData, scenarios.bear.assumptions);
  const model = sheets({ scenarios, selectedCase: 'bear', dcfResults: selectedResult }).getWorksheet('DCF Model');
  expect(rowWith(model, 'Operating Cases').getCell(2).value).toMatch(/Base · 35% weight.*\nBull · 25% weight.*\nBear \(active\) · 40% weight/s);
  expect(rowWith(model, 'Valuation Takeaway').getCell(2).value).toMatch(/^Bear model-implied value/);
  expect(model.getCell('B52').result).toBe(selectedResult.npvPerShareExitMultiple);
});

test('does not mix reported and unlevered FCF in growth or projected CAGR', () => {
  const pnl = sheets().getWorksheet('P&L Summary');
  expect(pnl.getCell('A16').value).toBe('% Growth');
  expect(pnl.getCell('F16').result).toBeCloseTo(290 / 247 - 1);
  expect(pnl.getCell('G16').value).toBeNull();
  expect(pnl.getCell('H16').formula).toContain('H14/G14-1');
  expect(pnl.getCell('H16').result).toBeCloseTo(dcfResults.fullProjections[1].fcf / dcfResults.fullProjections[0].fcf - 1);
  expect(pnl.getCell('M14').formula).toContain('-G14,K14');
});

test('reconciles reported gross profit and keeps missing statement values blank', () => {
  const company = { ...companyData, financials: [{ ...companyData.financials[4], grossProfit: 0, fcf: null }] };
  const results = calculateDCF(company, dcfAssumptions);
  const workbook = sheets({ companyData: company, dcfResults: results });
  const history = workbook.getWorksheet('Historical Financials');
  const pnl = workbook.getWorksheet('P&L Summary');
  const model = workbook.getWorksheet('DCF Model');
  expect(history.getCell('D5').result).toBe(650);
  expect(history.getCell('N5').value).toBe(-650);
  expect(history.getCell('J5').value).toBeNull();
  expect(pnl.getCell('B14').result).toBe('');
  expect(model.getCell('B8').result).toBe(0);
  expect(model.getCell('B8').formula).toContain("'Historical Financials'!N5");
  expect(model.getCell('B28').result).toBe(results.fullProjections[0].grossProfit);
});

test.each([
  ['reported NWC', {}, 30, true],
  ['missing reported NWC', { nwc: undefined }, 0, true],
  ['explicit operating NWC', { operatingNwc: 48 }, 48, false],
  ['balance-sheet operating NWC', { totalCurrentAssets: 72, totalCurrentLiabilities: 32, cashAndEquivalents: 20, shortTermDebt: 10 }, 30, false]
])('uses the engine’s opening balance for %s', (_, overrides, openingNwc, linked) => {
  const company = { ...companyData, financials: [{
    ...companyData.financials[4], operatingNwc: undefined, totalCurrentAssets: undefined, totalCurrentLiabilities: undefined,
    cashAndCashEquivalents: undefined, shortTermDebt: undefined, shortTermInvestments: undefined, ...overrides
  }] };
  const results = calculateDCF(company, dcfAssumptions);
  const workbook = sheets({ companyData: company, dcfResults: results });
  const history = workbook.getWorksheet('Historical Financials');
  const model = workbook.getWorksheet('DCF Model');
  expect(linked ? history.getCell('O5').result : history.getCell('O5').value).toBe(openingNwc);
  expect(history.getCell('O5').formula).toBe(linked ? 'IF(ISNUMBER(I5),I5,0)' : undefined);
  expect(model.getCell('B10').formula).toBe("'Historical Financials'!O5");
  expect(model.getCell('B10').result).toBe(openingNwc);
  expect(model.getCell('B37').formula).toBe('B36-$B$10');
  expect(model.getCell('B37').result).toBe(results.fullProjections[0].nwcChange);
  expect(model.getCell('B38').formula).toBe('B34+B31-B35-B37');
  expect(model.getCell('B38').result).toBe(results.fullProjections[0].fcf);
});

test('preserves formula errors through serialization when the exit multiple is cleared', async () => {
  const results = calculateDCF(companyData, { ...dcfAssumptions, exitMultiple: NaN });
  const buffer = await sheets({ dcfResults: results }).xlsx.writeBuffer();
  const workbook = await new ExcelJS.Workbook().xlsx.load(buffer);
  const model = workbook.getWorksheet('DCF Model');
  expect(model.getCell('B5').value).toBeNull();
  expect(model.getCell('B43').result).toBeCloseTo(results.pvForecast);
  expect(model.getCell('B44').formula).toContain('IF(ISNUMBER($B$5),');
  [44, 45, 46, 51, 52].forEach((row) => expect(model.getCell(`B${row}`).result).toEqual(unavailable));
  expect(workbook.getWorksheet('Cover').getCell('B10').result).toEqual(unavailable);
  expect(workbook.getWorksheet('Cover').getCell('B11').result).toEqual(unavailable);
  expect(model.getCell('C52').result).toBeCloseTo(results.npvPerSharePerpetuity);
});

test('uses normalized ten-year drivers, mid-year discounting, and the engine equity bridge', () => {
  const results = calculateDCF(companyData, {
    ...dcfAssumptions, horizon: 10, midYearConvention: true,
    totalDebt: 500, cashAndEquivalents: 125, preferredStock: 30, minorityInterest: 20,
    ebitdaMargin: [28, 32], taxRate: [20, 24], nwcRate: [3, 4]
  });
  const workbook = sheets({ dcfResults: results });
  const model = workbook.getWorksheet('DCF Model');
  expect(model.getCell('B6').value).toMatchObject({ formula: 'COUNT(B25:K25)', result: 10 });
  expect(model.getCell('B9').value).toBe(true);
  expect(model.getCell('C18').value).toBeCloseTo(0.32);
  expect(model.getCell('K22').value).toBeCloseTo(results.assumptions.nwcRate[9] / 100);
  expect(model.getCell('K39').result).toBeCloseTo(results.fullProjections[9].discountFactor);
  expect(model.getCell('K41').result).toBe(9.5);
  expect(model.getCell('L38').result).toBeCloseTo(results.terminalProjection.fcf);
  expect(model.getCell('B51').value).toMatchObject({ formula: 'B46-B47+B48-B49-B50', result: results.bridge.equityValueExitMultiple });
  expect(model.getCell('C52').value).toMatchObject({ formula: 'IF($B$7>0,C51/$B$7,NA())', result: results.npvPerSharePerpetuity });
  expect(model.getCell('B57').result).toBe(10);
  expect(model.getCell('C57').result).toBe(9.5);
  expect(workbook.getWorksheet('Sensitivity').getCell('D24').result).toBeCloseTo(results.npvPerSharePerpetuity);
});

test('writes four live 5×5 sensitivity grids with accurate values and one highlighted center each', () => {
  const sheet = sheets().getWorksheet('Sensitivity');
  const layout = [
    ['exitMultiple', 4, 'npvPerShareExitMultiple'], ['exitMultiple', 12, 'evExitMultiple'],
    ['perpetuity', 20, 'npvPerSharePerpetuity'], ['perpetuity', 28, 'evPerpetuity']
  ];
  layout.forEach(([method, banner, field]) => {
    expect(sheet.getCell(`A${banner}`).value).toMatch(method === 'perpetuity' ? /WACC vs Perpetuity Growth Rate/ : /WACC vs Exit Multiple/);
    const { rowValues, colValues, matrix } = generateSensitivityGrid(companyData, dcfAssumptions, method);
    matrix.forEach((values, i) => values.forEach((price, j) => {
      const cell = sheet.getRow(banner + 2 + i).getCell(j + 2);
      const result = calculateDCF(companyData, { ...dcfAssumptions, wacc: rowValues[i],
        [method === 'perpetuity' ? 'terminalGrowth' : 'exitMultiple']: colValues[j] });
      expect(cell.formula).toContain(`NPV($A${banner + 2 + i},'DCF Model'!$B$38:$F$38)`);
      expect(cell.result).toBeCloseTo(field.startsWith('npvPerShare') ? price : result[field]);
      expect(cell.fill?.fgColor?.argb === 'FFFEF5F0').toBe(i === 2 && j === 2);
    }));
  });
});

test('preserves exit valuation and reports invalid PGR sensitivity as unavailable', () => {
  const results = calculateDCF(companyData, { ...dcfAssumptions, wacc: 3, terminalGrowth: 3 });
  const workbook = sheets({ dcfResults: results });
  const model = workbook.getWorksheet('DCF Model');
  expect(model.getCell('C52').result).toEqual(unavailable);
  expect(model.getCell('B52').result).toBeCloseTo(results.npvPerShareExitMultiple);
  expect(workbook.getWorksheet('Sensitivity').getCell('D24').value).toMatchObject({
    result: unavailable, formula: expect.stringContaining('$A24<=D$21')
  });
});

test.each([
  ['totalDebt', 11, 47], ['cashAndEquivalents', 12, 48], ['preferredStock', 13, 49], ['minorityInterest', 14, 50]
])('does not treat cleared %s as zero in the equity bridge or share-price sensitivity', (key, input, bridge) => {
  const results = calculateDCF(companyData, { ...dcfAssumptions, [key]: NaN });
  const workbook = sheets({ dcfResults: results });
  const model = workbook.getWorksheet('DCF Model');
  expect(model.getCell(`B${input}`).value).toBeNull();
  expect(model.getCell(`B${bridge}`).value).toMatchObject({ result: unavailable, formula: expect.stringContaining(`ISNUMBER($B$${input})`) });
  expect(model.getCell('B46').result).toBeCloseTo(results.evExitMultiple);
  expect(model.getCell('B51').result).toEqual(unavailable);
  expect(model.getCell('C52').result).toEqual(unavailable);
  expect(model.getCell('E11').result).toEqual(input <= 12 ? unavailable : results.bridge.netDebt);
  const sensitivity = workbook.getWorksheet('Sensitivity');
  expect(sensitivity.getCell('D24').value).toMatchObject({ result: unavailable,
    formula: expect.stringContaining(`ISNUMBER('DCF Model'!$B$${input})`) });
  expect(sensitivity.getCell('D32').result).toBeCloseTo(results.evPerpetuity);
});

test('calculates peer-only P25, median, mean and P75, excluding undefined multiples', () => {
  const comps = [1000, 500, 100].map((revenue, index) => ({
    ...calculateTargetCompsRow({
      name: `Peer ${index}`, marketCap: 900, totalDebt: 120, cash: 20,
      financials: [{ revenue: revenue / 2 }, { revenue, ebitda: 0, ebit: 50, netIncome: 30, fcf: 45 }]
    }),
    totalDebt: 120, cash: 20
  }));
  const peers = sheets({ comps }).getWorksheet('Comps');
  expect(peers.getCell('D5').value).toMatchObject({ formula: expect.stringContaining('C5+IF(ISNUMBER(V5),V5,0)'), result: 15500 });
  expect(peers.getCell('G5').value).toMatchObject({ formula: expect.stringContaining('D5/E5'), result: 15500 / 1550 });
  expect(peers.getCell('V6').formula).toContain('Q6-R6');
  expect(peers.getCell('D6').result).toBe(1000);
  expect(peers.getCell('I6').value).toMatchObject({ formula: expect.stringContaining('D6/N6'), result: 20 });
  expect(peers.getCell('J6').value).toMatchObject({ formula: expect.stringContaining('C6/O6'), result: 30 });
  expect(peers.getCell('K6').value).toMatchObject({ formula: expect.stringContaining('C6/P6'), result: 20 });
  expect(peers.getCell('L6').value).toBe(1);
  expect(peers.getCell('M6').result).toBe(0);
  expect(peers.getCell('G9').value).toMatchObject({ formula: expect.stringContaining('PERCENTILE(G6:G8,0.25)'), result: 1.5 });
  expect(peers.getCell('G10').value).toMatchObject({ formula: expect.stringContaining('MEDIAN(G6:G8)'), result: 2 });
  expect(peers.getCell('G11').value).toMatchObject({ formula: expect.stringContaining('AVERAGE(G6:G8)'), result: 13 / 3 });
  expect(peers.getCell('G12').value).toMatchObject({ formula: expect.stringContaining('PERCENTILE(G6:G8,0.75)'), result: 6 });
  expect(peers.getCell('H9').result).toBe('');
  expect(peers.getCell('L9').result).toBe(calculateCompsSummary(comps).revenueGrowth.p25 / 100);
});

test('links both football fields to live low, high, and peer P25–P75 endpoints', () => {
  const comps = ['PEER1', 'PEER2', 'PEER3'].map(buildDemoCompData);
  const workbook = sheets({ comps });
  const field = workbook.getWorksheet('Football Field');
  const sensitivity = workbook.getWorksheet('Sensitivity');
  expect(field.getCell('A3').value).toBe('Enterprise Value');
  expect(field.getCell('A9').value).toBe('Implied Share Price');
  expect(field.getCell('A7').value).toMatch(/Comps.*P25–P75/);
  for (const [row, grid] of [[5, 14], [6, 30], [11, 6], [12, 22]]) {
    const values = sensitivity.getRows(grid, 5).flatMap((row) => row.values.slice(2).map(({ result }) => result));
    expect(field.getCell(`B${row}`).formula).toContain(`'Sensitivity'!B${grid}:F${grid + 4}`);
    expect(field.getCell(`B${row}`).result).toBeCloseTo(Math.min(...values));
    expect(field.getCell(`D${row}`).result).toBeCloseTo(Math.max(...values));
    expect(field.getCell(`C${row}`).result).toBeCloseTo(Math.max(...values) - Math.min(...values));
  }
  const { p25, p75 } = calculateCompsSummary(comps).evEbitda;
  expect(field.getCell('B7').formula).toContain("'Comps'!H9");
  expect(field.getCell('D7').formula).toContain("'Comps'!H12");
  expect(field.getCell('B7').result).toBeCloseTo(p25 * 390);
  expect(field.getCell('D13').result).toBeCloseTo((p75 * 390 - 500) / 100);
});

test('keeps estimated EV, overrides, and per-row demo labels', () => {
  const target = { ...companyData, totalDebt: 50, netDebt: null, enterpriseValue: null,
    cashAndCashEquivalents: null, financials: [{ revenue: 200 }] };
  const read = (companyData) => sheets({ companyData, dcfResults: null }).getWorksheet('Comps');
  expect(read(target).getCell('D5').result).toBe(target.marketCap);
  expect(read(target).getCell('U5').value).toBe('Estimated');
  expect(read(target).getCell('A7').value).toMatch(/estimated EV uses market cap/i);
  expect(read({ ...target, cashAndEquivalents: 25 }).getCell('D5').result).toBe(target.marketCap + 25);
  expect(read({ ...target, netDebt: 75 }).getCell('S5').value).toBe(75);
  expect(read({ ...target, enterpriseValue: 1234 }).getCell('T5').value).toBe(1234);
  const comps = [{ ...buildDemoCompData('DEMO'), isDemo: true }, buildDemoCompData('LIVE')];
  const peers = sheets({ comps }).getWorksheet('Comps');
  expect(peers.getCell('A6').value).toBe('DEMO Corp (Demo)');
  expect(peers.getCell('A7').value).toBe('LIVE Corp');
});

test('handles empty inputs, suppresses cross-currency upside, and includes partial-data warnings', () => {
  const workbook = sheets({ companyData: { ...companyData, financials: [] }, dcfResults: null });
  expect(workbook.getWorksheet('P&L Summary').getCell('A2').value).toMatch(/no historical/i);
  expect(workbook.getWorksheet('DCF Model').getCell('A2').value).toMatch(/unavailable/i);
  expect(workbook.getWorksheet('Sensitivity').getCell('A4').value).toMatch(/unavailable/i);
  expect(workbook.getWorksheet('Football Field').getCell('B5').value).toBeNull();
  const peers = workbook.getWorksheet('Comps');
  expect(peers.getCell('A5').value).toMatch(/target/i);
  expect(peers.getCell('G5').result).toBe('');
  expect(peers.getCell('G6').value).toBeNull();
  const dataWarnings = ['Balance sheet data was unavailable.', 'Cash flow statement data was unavailable.'];
  const cover = sheets({ companyData: { ...companyData, quoteCurrency: 'EUR' }, dataWarnings }).getWorksheet('Cover');
  expect(cover.getCell('B11').value).toMatch(/currencies differ/);
  expect(cover.getCell('A14').value).toBe('PARTIAL FINANCIAL STATEMENTS');
  expect(cover.getCell('A15').value).toBe(dataWarnings[0]);
  expect(cover.getCell('A16').value).toBe(dataWarnings[1]);
  expect(buildValuationWorkbook().worksheets).toHaveLength(7);
});

test('round-trips a bank workbook with the same model-implied value and edited P/E as the bank reconciliation', async () => {
  const bank = {
    ticker: 'USB', industry: 'Regional Banks', currency: 'USD', quoteCurrency: 'USD', currentPrice: 30, sharesOutstanding: 10,
    financials: [{ year: 2025, netInterestIncome: 90, noninterestIncome: 30, noninterestExpense: 70,
      provisionForCreditLosses: 12, netIncomeToCommon: 20, totalEquity: 125, totalAssets: 1000,
      preferredStock: 10, goodwill: 10 }]
  };
  const comps = [{ pe: 12, evEbitda: 9 }];
  const historicalBands = { pe: { mid: '14' } };
  const { priceTarget } = buildBankValuationSummary({ companyData: bank, comps, historicalBands });
  const workbook = buildValuationWorkbook({ companyData: bank, dcfResults, comps, historicalBands });
  const loaded = await new ExcelJS.Workbook().xlsx.load(await workbook.xlsx.writeBuffer());
  expect(loaded.worksheets.map(({ name }) => name)).toEqual(['Cover', 'Bank Valuation', 'Historical Financials']);
  const sheet = loaded.getWorksheet('Bank Valuation');
  expect(rowWith(sheet, 'Net Interest Income (M)').getCell(2).value).toBe(90);
  expect(rowWith(sheet, 'Efficiency Ratio').getCell(2).value).toBeCloseTo(70 / 120);
  expect(rowWith(sheet, 'TBV/share').getCell(2).value).toBe(10.5);
  expect(rowWith(sheet, 'Excess Return Model').getCell(2).value).toBeGreaterThan(0);
  expect(rowWith(sheet, 'P/TBV vs. ROTCE').getCell(4).value).toBeGreaterThan(0);
  expect(rowWith(sheet, 'P/E Multiple').getCell(3).value).toBe(28);
  expect(rowWith(sheet, 'P/E Multiple').getCell(5).result).toBeCloseTo(28 / 30 - 1);
  expect(rowWith(sheet, 'ROE').getCell(2).value).toBeCloseTo(20 / 115);
  expect(rowWith(sheet, 'Sustainable payout').getCell(2).value).toBeCloseTo(0.8275);
  expect(rowWith(sheet, 'Justified P/E').getCell(2).value).toBeCloseTo(82.75 / 6.5);
  expect(rowWith(sheet, 'Current P/E').getCell(2).value).toBe(15);
  expect(rowWith(sheet, 'Relative valuation (comps P/E)').getCell(3).value).toBe(24);
  const total = rowWith(sheet, 'Model-Implied Value');
  expect(total.getCell(3).formula).toContain('AVERAGE(C19:C22)');
  expect(total.getCell(3).result).toBeCloseTo(priceTarget.target);
  const cover = loaded.getWorksheet('Cover');
  expect(rowWith(cover, 'Model-Implied Value per Share').getCell(2).formula).toContain("'Bank Valuation'!C23");
  expect(rowWith(cover, 'Model-Implied Value per Share').getCell(2).result).toBeCloseTo(priceTarget.target);
  expect(rowWith(cover, 'Valuation Framework').getCell(2).value).toContain('Unlevered DCF is replaced');
  loaded.eachSheet((worksheet) => worksheet.eachRow((row) => row.eachCell((cell) => {
    expect(cell.formula ?? '').not.toContain("'DCF Model'!");
    expect(cell.result).not.toEqual(unavailable);
  })));
});

test('leaves unavailable bank methods blank rather than exporting invalid formulas or cross-currency upside', () => {
  const workbook = buildValuationWorkbook({ companyData: { industry: 'Banking', currency: 'EUR', quoteCurrency: 'USD', currentPrice: 30 } });
  const sheet = workbook.getWorksheet('Bank Valuation');
  expect(rowWith(sheet, 'P/E Multiple').getCell(3).value).toBeNull();
  expect(rowWith(sheet, 'P/E Multiple').getCell(5).result).toBe('');
  expect(rowWith(sheet, 'Justified P/E').getCell(2).value).toBeNull();
  expect(rowWith(sheet, 'Model-Implied Value').getCell(3).result).toBe('');
  expect(workbook.getWorksheet('Cover').getCell('B10').result).toBe('');
});

test('downloads the generated bytes with the Excel filename and cleans up the object URL', async () => {
  const mockedUrl = URL;
  const create = mockedUrl.createObjectURL;
  const revoke = mockedUrl.revokeObjectURL;
  const file = jest.fn();
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { file(this.download, this.href); });
  mockedUrl.createObjectURL = jest.fn(() => 'blob:valuation');
  mockedUrl.revokeObjectURL = jest.fn();
  try {
    await exportValuationExcel(params);
    expect(file).toHaveBeenCalledWith('ACME_Valuation_Model.xlsx', 'blob:valuation');
    const [[blob]] = mockedUrl.createObjectURL.mock.calls;
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(blob.size).toBeGreaterThan(1000);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(mockedUrl.revokeObjectURL).toHaveBeenCalledWith('blob:valuation');
  } finally {
    click.mockRestore();
    mockedUrl.createObjectURL = create;
    mockedUrl.revokeObjectURL = revoke;
  }
});
