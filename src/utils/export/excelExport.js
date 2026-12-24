import ExcelJS from 'exceljs';
import { buildPnlFcfSummary, reconcileWorkingCapital } from '../financials/driverSummary';
import { computeCagr } from '../financials/ratios';
import { hasCurrencyMismatch } from '../formatters';
import { isBankCompany } from '../valuation/bankValuation';
import { buildBankValuationSummary } from '../valuation/bankValuationSummary';
import { buildDefaultScenarios, calculateDCF } from '../valuation/dcf';
import { buildDcfCommentary } from '../valuation/dcfCommentary';
import {
  BRIDGE_INPUTS, COMPS_METRICS, COMPS_SUMMARY_ROWS, DRIVER_ROWS, getComparables, getUpside,
  PROJECTION_ROWS, VALUATION_ROWS, valuationValue
} from './exportData';

const NUMBER = '#,##0.0_);(#,##0.0);"-"';
const MONEY = '"$"#,##0.0_);("$"#,##0.0);"-"';
const CURRENCY = '"$"#,##0.00_);("$"#,##0.00);"-"';
const PERCENT = '0.0%_);(0.0%)';
const MULTIPLE = '0.0"x"';
const ACTUAL = '0"A"';
const ESTIMATE = '0"E"';
const NAVY = 'FF091F40';
const BLUE = 'FF0000FF';
const GREEN = 'FF008000';
const BLACK = 'FF000000';
const WHITE = 'FFFFFFFF';
const YELLOW = 'FFFFFFCC';
const CENTER = 'FFFEF5F0';
const HISTORY_START = 5;
const COMPS_START = 5;
const DRIVER_START = 17;
const FORECAST_HEADER_ROW = 25;
const REVENUE_ROW = 26;
const NWC_ROW = 36;
const FCF_ROW = 38;
const DISCOUNT_ROW = 39;
const PV_ROW = 40;
const BRIDGE_START = 43;
const PRICE_ROW = BRIDGE_START + VALUATION_ROWS.length - 1;
const BRIDGE_CELLS = BRIDGE_INPUTS.map((_, index) => `$B$${11 + index}`);

const numeric = (value, format = NUMBER, editable = false) => ({
  value: Number.isFinite(value) || typeof value === 'boolean' ? value : null, format, color: BLUE, editable
});
const formula = (expression, result, format = NUMBER, fallback = '') => ({
  value: { formula: expression, result: Number.isFinite(result) ? result : fallback },
  format, color: expression.includes('!') ? GREEN : BLACK
});
const modelFormula = (expression, result, format) => formula(expression, result, format, { error: '#N/A' });
const column = (index) => index < 26 ? String.fromCharCode(65 + index)
  : `${column(Math.floor(index / 26) - 1)}${column(index % 26)}`;
const ref = (sheet, address) => `'${sheet}'!${address}`;
const dcfRef = (address) => `'DCF Model'!${address}`;
const requireNumbers = (addresses, expression) =>
  `IF(AND(${addresses.map((address) => `ISNUMBER(${address})`).join(',')}),${expression},NA())`;
const sheetLink = (sheet, address, result, format) => {
  const cell = ref(sheet, address);
  return formula(`IF(ISNUMBER(${cell}),${cell},"")`, result, format);
};
const rate = (value) => Number.isFinite(value) ? value / 100 : null;
const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const ratio = (n, d) => Number.isFinite(n) && Number.isFinite(d) && d > 0 ? n / d : null;
const financeFormat = (currency, format) => currency && currency !== 'USD' ? format.replace(/"\$"/g, '') : format;

function appendSheet(workbook, name, rows, {
  banners = [1], totals = [], italics = [], centers = [], span = Math.max(...rows.map((row) => row.length)),
  notes = [], noteStart = 1, title = false
} = {}) {
  const views = [{ showGridLines: false, ...(title ? {} : { state: 'frozen', xSplit: 1, ySplit: 4 }) }];
  const sheet = workbook.addWorksheet(name, { views, properties: { defaultRowHeight: 13 } });
  const widths = Array(span).fill(11);
  rows.forEach((values, index) => {
    const number = index + 1;
    if (!values.length) return;
    const row = sheet.getRow(number);
    const banner = banners.includes(number);
    const total = totals.includes(number);
    const isNote = notes.includes(number);
    if (banner || total) row.height = 16;
    for (let i = 0; i < (banner || total ? span : values.length); i++) {
      const cell = row.getCell(i + 1);
      const item = values[i];
      const descriptor = item && typeof item === 'object' && !(item instanceof Date);
      if (item !== undefined) cell.value = descriptor ? item.value : item;
      if (descriptor) cell.numFmt = item.format;
      cell.font = {
        name: 'Arial', size: title && number === 1 ? 14 : 9,
        bold: banner || total, italic: italics.includes(number),
        color: { argb: banner ? WHITE : descriptor ? item.color : BLACK }
      };
      if (total) cell.border = { top: { style: 'thin' }, bottom: { style: 'double' } };
      if (banner) cell.fill = fill(NAVY);
      else if (centers.includes(cell.address)) cell.fill = fill(CENTER);
      else if (descriptor && item.editable) cell.fill = fill(YELLOW);
      if ((!banner || i > 0) && !(isNote && i + 1 >= noteStart)) {
        const value = descriptor ? item.value?.result ?? item.value : item;
        const text = typeof value === 'string' ? value : Number.isFinite(value)
          ? Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '';
        widths[i] = Math.max(widths[i], Math.min(i === 0 ? 48 : 27, text.length + 4));
        if (typeof value === 'string' && text.length > (i === 0 ? 44 : 23)) {
          cell.alignment = { wrapText: true, vertical: 'middle' };
          row.height = Math.max(row.height ?? 13, 25);
        }
      }
    }
    if (isNote && span > noteStart) {
      sheet.mergeCells(number, noteStart, number, span);
      const cell = row.getCell(noteStart);
      cell.alignment = { wrapText: true, vertical: 'middle' };
      const text = String(cell.value ?? '');
      row.height = Math.max(16, text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 100)), 0) * 13 + 4);
    }
  });
  widths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  if (title) {
    sheet.mergeCells(1, 1, 1, span);
    sheet.getRow(1).height = 25;
    sheet.getCell('B3').numFmt = 'mmm d, yyyy';
  }
  return sheet;
}

function buildCover(company, results, isDemoData, dataWarnings, asOf, bank) {
  const companyName = company.name ?? company.ticker ?? 'Company';
  const modelCurrency = company.currency ?? company.statements?.currency;
  const quoteCurrency = company.quoteCurrency ?? modelCurrency;
  const price = financeFormat(modelCurrency, CURRENCY);
  const mismatch = hasCurrencyMismatch({ currency: modelCurrency, quoteCurrency });
  const source = isDemoData || company.statements?.source === 'demo' ? 'Demo data — illustrative, not live market data'
    : ({ sec: 'SEC filings and market data', legacy: 'Financial statements and market data' }[company.statements?.source]
      ?? (company.statements?.source || 'Financial statements and market data'));
  return [
    [`${companyName} Financial Valuation Model`],
    ['Ticker', company.ticker ?? ''],
    ['Export Date', asOf],
    ['Data Source', source],
    [],
    ['Executive Summary'],
    [`Current Price${quoteCurrency ? ` (${quoteCurrency})` : ''}`, numeric(company.currentPrice, financeFormat(quoteCurrency, CURRENCY))],
    [`Market Cap (${quoteCurrency ? `${quoteCurrency} ` : ''}M)`, numeric(company.marketCap, financeFormat(quoteCurrency, MONEY))],
    bank ? ['Model-Implied Value', 'Bank Valuation'] : ['Model-Implied Value', 'Exit Multiple', 'Perpetuity Growth'],
    ...(bank ? [
      ['Model-Implied Value per Share', sheetLink('Bank Valuation', `C${bank.totalRow}`, bank.target, price)],
      ['Valuation Framework', 'Unlevered DCF is replaced by the Bank Valuation sheet.']
    ] : results ? [
      ['Model-Implied Value per Share', ...['ExitMultiple', 'Perpetuity'].map((key, i) =>
        modelFormula(dcfRef(`${column(i + 1)}${PRICE_ROW}`), results[`npvPerShare${key}`], price))],
      mismatch ? ['Implied Upside / (Downside)', 'Not comparable: market quote and model currencies differ.'] : [
        'Implied Upside / (Downside)',
        ...['B', 'C'].map((col, i) => modelFormula(`IF($B$7>0,${col}10/$B$7-1,NA())`,
          getUpside(i ? results.npvPerSharePerpetuity : results.npvPerShareExitMultiple, company.currentPrice), PERCENT))
      ]
    ] : [['DCF valuation unavailable']]),
    ['Shares Outstanding (M)', numeric(company.sharesOutstanding)],
    ...(dataWarnings.length ? [[], ['PARTIAL FINANCIAL STATEMENTS'], ...dataWarnings.map((warning) => [warning])] : [])
  ];
}

function appendBankWorkbook(workbook, company, comps, historicalBands, isDemoData, dataWarnings, asOf) {
  const currency = company.currency ?? company.statements?.currency;
  const money = financeFormat(currency, MONEY);
  const price = financeFormat(currency, CURRENCY);
  const { bankMetrics: metrics, defaults, priceTarget, data } = buildBankValuationSummary({ companyData: company, comps, historicalBands });
  const { target } = priceTarget;
  const basisNote = metrics.tbvEstimated && Number.isFinite(metrics.tangibleCommonEquity)
    ? 'Tangible book inputs are estimated because deductions are missing, partial, or drawn from the prior fiscal year.'
    : 'Financial amounts are in millions of reporting currency except per-share values and percentages.';
  const bankRows = [
    ['Bank Valuation'],
    [basisNote],
    [],
    ['Bank Key Metrics'],
    ['Net Interest Income (M)', numeric(metrics.nii, money)],
    ['Noninterest Income (M)', numeric(metrics.noninterestIncome, money)],
    ['Noninterest Expense (M)', numeric(metrics.noninterestExpense, money)],
    ['Efficiency Ratio', numeric(rate(metrics.efficiencyRatio), PERCENT)],
    ['Provision for Credit Losses (M)', numeric(metrics.provisionForCreditLosses, money)],
    ['Net Income to Common (M)', numeric(metrics.netIncomeToCommon, money)],
    ['Tangible Common Equity (M)', numeric(metrics.tangibleCommonEquity, money)],
    ['TBV/share', numeric(metrics.tbvPerShare, price)],
    ['ROTCE', numeric(rate(metrics.rotce), PERCENT)],
    ['TCE / Tangible Assets', numeric(rate(metrics.tceRatio), PERCENT)],
    ['Cost of Equity', numeric(rate(metrics.costOfEquity), PERCENT)],
    [],
    ['Bank Valuation Methods'],
    ['Method', 'Low', 'Mid', 'High', 'Upside vs. Current Price']
  ];
  const firstRow = bankRows.length + 1;
  const current = ref('Cover', '$B$7');
  priceTarget.groups.forEach(({ id, label }) => {
    const band = data.rows.find(({ category }) => category === id);
    const index = bankRows.length + 1;
    bankRows.push([
      id === 'comps' ? 'Relative valuation (comps P/E)' : label,
      ...['low', 'mid', 'high'].map((point) => numeric(band?.[point], price)),
      formula(`IF(AND(ISNUMBER(C${index}),${current}>0),C${index}/${current}-1,"")`, rate(band?.upsideMid), PERCENT)
    ]);
  });
  const totalRow = bankRows.length + 1;
  const mids = `C${firstRow}:C${totalRow - 1}`;
  bankRows.push(
    ['Model-Implied Value', undefined, formula(`IF(COUNT(${mids}),AVERAGE(${mids}),"")`, target, price)],
    [],
    ['The model equally weights available midpoints. P/E is excluded when an independent multiple or valid band is unavailable.'],
    [],
    ['Bank P/E Basis'],
    ['ROE', numeric(rate(metrics.roe), PERCENT)],
    ['Long-term growth', numeric(rate(defaults.pe?.longTermGrowth), PERCENT)],
    ['Sustainable payout', numeric(rate(defaults.pe?.sustainablePayout), PERCENT)],
    ['Justified P/E', numeric(defaults.pe?.justifiedPe, MULTIPLE)],
    ['Current P/E', numeric(metrics.currentPe, MULTIPLE)],
    ['Default P/E = sustainable payout / (cost of equity − growth), applied to reported common EPS. Default bands vary cost of equity by ±1 percentage point; user edits override those bounds.']
  );
  const cover = buildCover(company, null, isDemoData, dataWarnings, asOf, { totalRow, target });
  appendSheet(workbook, 'Cover', cover, {
    title: true, span: 5, banners: [1, 6, 9, ...(dataWarnings.length ? [cover.length - dataWarnings.length] : [])],
    totals: [10], notes: [4, 11], noteStart: 2
  });
  appendSheet(workbook, 'Bank Valuation', bankRows, {
    banners: [1, 4, 17, 18, totalRow + 4], totals: [totalRow], notes: [2, totalRow + 2, bankRows.length]
  });
  const history = buildHistory(company.financials ?? [], null).slice(0, -2);
  appendSheet(workbook, 'Historical Financials', history, { notes: [2] });
  return workbook;
}

function buildHistory(financials, results) {
  return [
    ['Historical Financials'],
    ['Reporting currency in millions, except percentages'],
    [],
    ['Fiscal Year', 'Revenue', 'COGS', 'Gross Profit', 'OpEx', 'EBITDA', 'D&A', 'CapEx', 'NWC', 'FCF', 'Gross Margin', 'EBITDA Margin', 'YoY Revenue Growth', 'Reported Gross Profit Adjustment', 'Operating NWC ($M)'],
    ...financials.map((financial, index) => {
      const row = index + HISTORY_START;
      const grossProfit = [financial.revenue, financial.cogs].every(Number.isFinite) ? financial.revenue - financial.cogs : null;
      const openingNwc = index === financials.length - 1 && results
        ? (results.usesReportedNwc
          ? formula(`IF(ISNUMBER(I${row}),I${row},0)`, results.openingNwcBalance)
          : numeric(results.openingNwcBalance))
        : undefined;
      return [
        numeric(Number(financial.year), ACTUAL), numeric(financial.revenue), numeric(financial.cogs),
        formula(`IF(COUNT(B${row}:C${row})=2,B${row}-C${row},"")`, grossProfit),
        ...[financial.opex, financial.ebitda, financial.depAmort, financial.capex, financial.nwc, financial.fcf].map((value) => numeric(value)),
        formula(`IF(AND(ISNUMBER(D${row}),B${row}>0),D${row}/B${row},"")`, ratio(grossProfit, financial.revenue), PERCENT),
        formula(`IF(AND(ISNUMBER(F${row}),B${row}>0),F${row}/B${row},"")`, ratio(financial.ebitda, financial.revenue), PERCENT),
        index > 0 ? formula(`IF(AND(ISNUMBER(B${row}),B${row - 1}>0),B${row}/B${row - 1}-1,"")`,
          Number.isFinite(ratio(financial.revenue, financials[index - 1].revenue)) ? financial.revenue / financials[index - 1].revenue - 1 : null, PERCENT) : undefined,
        numeric(Number.isFinite(financial.grossProfit) ? financial.grossProfit - (grossProfit ?? 0) : null),
        openingNwc ?? numeric(financial.operatingNwc)
      ];
    }),
    [],
    ['The model adds the gross profit adjustment to Revenue less COGS. If reported gross profit is missing, the DCF uses a 0% gross margin.']
  ];
}

function buildDcf(financials, results, commentary, currency) {
  if (!results || !financials.length) return [['DCF MODEL'], ['DCF valuation unavailable']];

  const { assumptions, fullProjections, terminalProjection } = results;
  const { horizon } = assumptions;
  const history = (col) => ref('Historical Financials', `${col}${financials.length + HISTORY_START - 1}`);
  const last = column(horizon);
  const terminal = column(horizon + 1);
  const projections = [...fullProjections, terminalProjection];
  const yearCells = fullProjections.map(({ year }, index) => {
    const previousYear = index === 0 ? history('A') : `${column(index)}${FORECAST_HEADER_ROW}`;
    return formula(`IF(ISNUMBER(${previousYear}),${previousYear}+1,"")`, year, ESTIMATE);
  });
  const projectionFormulas = projections.map((_, index) => {
    const col = column(index + 1);
    const previous = column(index);
    const previousRevenue = index === 0 ? history('B') : `${previous}${REVENUE_ROW}`;
    const previousNwc = index === 0 ? '$B$10' : `${previous}${NWC_ROW}`;
    const revenue = `${col}${REVENUE_ROW}`;
    const growth = index < horizon ? `${col}${DRIVER_START}` : '$B$4';
    const drivers = index < horizon ? col : last;
    return [
      requireNumbers([growth, previousRevenue], `${previousRevenue}*(1+${growth})`),
      `${revenue}-${col}28`,
      `${revenue}*$B$8`,
      `${col}28-${col}30`,
      `${revenue}*${drivers}18`,
      `${revenue}*${drivers}21`,
      `${col}30-${col}31`,
      `${col}32*${drivers}19`,
      `${col}32-${col}33`,
      `${revenue}*${drivers}20`,
      `${revenue}*${drivers}22`,
      `${col}${NWC_ROW}-${previousNwc}`,
      `${col}34+${col}31-${col}35-${col}37`
    ];
  });
  const bridgeFormulas = (col, terminalValue, discountPeriod) => [
    `IF(COUNT(B${PV_ROW}:${last}${PV_ROW})=$B$6,SUM(B${PV_ROW}:${last}${PV_ROW}),NA())`,
    terminalValue,
    `IF(AND(ISNUMBER($B$3),$B$3>-1),${col}44/(1+$B$3)^(${discountPeriod}),NA())`,
    `${col}43+${col}45`,
    ...BRIDGE_CELLS.map((address) => requireNumbers([address], address)),
    `${col}46-${col}47+${col}48-${col}49-${col}50`,
    `IF($B$7>0,${col}51/$B$7,NA())`
  ];
  const exit = bridgeFormulas('B', `IF(ISNUMBER($B$5),${terminal}30*$B$5,NA())`, '$B$6');
  const growth = bridgeFormulas('C', `IF(AND(ISNUMBER($B$3),ISNUMBER($B$4),$B$3>-1,$B$3>$B$4),${terminal}${FCF_ROW}/($B$3-$B$4),NA())`, '$B$6-IF($B$9,0.5,0)');
  const { valuationChecks: checks } = commentary;
  const shareOfEV = (col, row, result) => modelFormula(`IF(${col}46>0,${col}${row}/${col}46,NA())`, rate(result), PERCENT);
  const beforeNwc = `(${last}34+${last}31-${last}35)`;
  const impliedPgr = `(B44*$B$3-${beforeNwc})/(B44+${beforeNwc}-${last}${NWC_ROW})`;

  return [
    ['DCF Model'],
    ['Switches / Assumptions', 'Value'],
    ['WACC', numeric(rate(assumptions.wacc), PERCENT, true)],
    ['Terminal Growth', numeric(rate(assumptions.terminalGrowth), PERCENT, true)],
    ['Exit Multiple', numeric(assumptions.exitMultiple, MULTIPLE, true)],
    ['Forecast Years', formula(`COUNT(B${FORECAST_HEADER_ROW}:${last}${FORECAST_HEADER_ROW})`, horizon, '0')],
    ['Shares Outstanding (M)', numeric(assumptions.sharesOutstanding, NUMBER, true)],
    ['Base Gross Margin', formula(`IF(ISNUMBER(${history('N')}),IFERROR(SUM(${history('D')},${history('N')})/${history('B')},0),0)`, results.grossMargin, PERCENT)],
    ['Mid-Year Convention', numeric(Boolean(assumptions.midYearConvention), 'General', true)],
    ['Base Operating NWC ($M)', formula(history('O'), results.openingNwcBalance)],
    ...BRIDGE_INPUTS.map(([label, key], index) => [
      label, numeric(results.bridge[key], NUMBER, true),
      ...(index === 0 ? [
        undefined, 'Net Debt ($M)', modelFormula(requireNumbers(BRIDGE_CELLS.slice(0, 2), '$B$11-$B$12'), results.bridge.netDebt)
      ] : [])
    ]),
    [],
    ['Forecast Drivers', ...fullProjections.map(({ year }, index) =>
      formula(`${column(index + 1)}${FORECAST_HEADER_ROW}`, year, ESTIMATE))],
    ...DRIVER_ROWS.map(([label, key]) => [label, ...assumptions[key].map((value) => numeric(rate(value), PERCENT, true))]),
    [],
    [`Projected Cash Flows (${currency ? `${currency} ` : ''}M)`, ...Array(horizon), 'Terminal Year'],
    ['Metric', ...yearCells, formula(`${last}${FORECAST_HEADER_ROW}+1`, fullProjections[horizon - 1].year + 1, ESTIMATE)],
    ...PROJECTION_ROWS.map(([label, key], row) => [
      label, ...projections.map((p, index) => modelFormula(projectionFormulas[index][row], p?.[key]))
    ]),
    ['Discount Factor', ...fullProjections.map(({ discountFactor }, index) => modelFormula(
      `IF(AND(ISNUMBER($B$3),$B$3>-1),1/(1+$B$3)^${column(index + 1)}41,NA())`,
      discountFactor, '0.000'
    ))],
    ['PV of FCF', ...fullProjections.map(({ pv }, index) => {
      const col = column(index + 1);
      return modelFormula(`${col}${FCF_ROW}*${col}${DISCOUNT_ROW}`, pv);
    })],
    ['Discount Period', ...fullProjections.map(({ discountPeriod }, index) =>
      formula(`${index + 1}-IF($B$9,0.5,0)`, discountPeriod, '0.0'))],
    ['Valuation Bridge', 'Valuation - Exit Multiple', 'Valuation - PGR'],
    ...VALUATION_ROWS.map(([label, exitKey, growthKey], index) => {
      const format = BRIDGE_START + index === PRICE_ROW ? financeFormat(currency, CURRENCY) : NUMBER;
      return [
        label,
        modelFormula(exit[index], valuationValue(results, exitKey), format),
        modelFormula(growth[index], valuationValue(results, growthKey), format)
      ];
    }),
    ['PV of Forecast Cash Flows / EV', shareOfEV('B', 43, checks.pvForecastShareExit), shareOfEV('C', 43, checks.pvForecastSharePerp)],
    ['PV of Terminal Value / EV', shareOfEV('B', 45, checks.pvTvShareExit), shareOfEV('C', 45, checks.pvTvSharePerp)],
    ['Implied PGR from Exit Multiple',
      modelFormula(`IFERROR(IF(AND(ISNUMBER($B$3),B44>0,${impliedPgr}>-1,${impliedPgr}<$B$3),${impliedPgr},NA()),NA())`, rate(checks.impliedPgrFromExit), PERCENT)],
    ['Implied Exit Multiple from PGR', undefined,
      modelFormula(`IF(${terminal}30>0,C44/${terminal}30,NA())`, checks.impliedExitMultipleFromPerp, MULTIPLE)],
    ['Terminal Discount Period', formula('$B$6', horizon, '0.0'),
      formula('$B$6-IF($B$9,0.5,0)', horizon - (assumptions.midYearConvention ? 0.5 : 0), '0.0')],
    ['Terminal Discount Factor', ...['B', 'C'].map((col, i) => modelFormula(
      `IF(AND(ISNUMBER($B$3),$B$3>-1),(1+$B$3)^-${col}57,NA())`,
      Number.isFinite(assumptions.wacc) && assumptions.wacc > -100
        ? (1 + rate(assumptions.wacc)) ** -(horizon - (i && assumptions.midYearConvention ? 0.5 : 0)) : null,
      '0.000'
    ))],
    [],
    ['Model Approach Summary'],
    ...commentary.approachSummary.map(({ label, detail }) => [label, detail]),
    ['Valuation Takeaway', checks.takeaway],
    ['Commentary basis', 'Narrative reflects assumptions and market data at export; model cells and cross-checks recalculate in Excel.']
  ];
}

const PNL_LINES = [
  ['Revenue', 'B', 26, 'revenue'],
  ['% Growth', 'growth', 'revenue'],
  ['Cost of Revenue', 'C', 27, 'cogs'],
  ['Gross Profit', 'D', 28, 'grossProfit'],
  ['% Margin', 'margin', 'grossProfit'],
  ['Operating Expenses (ex-D&A)', 'E', 29, 'opex'],
  ['EBITDA', 'F', 30, 'ebitda'],
  ['% Margin', 'margin', 'ebitda'],
  ['Capital Expenditures', 'H', 35, 'capex'],
  ['Free Cash Flow', 'J', 38, 'fcf'],
  ['% Margin', 'margin', 'fcf'],
  ['% Growth', 'growth', 'fcf']
];
const pnlRow = (key) => PNL_LINES.findIndex((line) => line[3] === key) + 5;
const historicalGrossProfit = ({ grossProfit, revenue, cogs }) => Number.isFinite(grossProfit) ? grossProfit
  : [revenue, cogs].every(Number.isFinite) ? revenue - cogs : null;

function buildPnl(financials, results, commentary, currency, workingCapitalNote) {
  const forecast = results?.fullProjections ?? [];
  const periods = [...financials, ...forecast];
  const summary = [`P&L Summary (${currency ? `${currency} ` : ''}M)`];
  if (!periods.length) return [...summary, ['No historical or projected financials available.']];
  const lastActual = financials.length;
  const value = (periodIndex, metric) => periodIndex < lastActual && metric === 'grossProfit'
    ? historicalGrossProfit(periods[periodIndex]) : periods[periodIndex]?.[metric];
  const money = financeFormat(currency, MONEY);
  const cagr = (first, last, metric) => {
    if (first < 0 || last <= first) return undefined;
    const row = pnlRow(metric);
    const start = `${column(first + 1)}${row}`;
    const end = `${column(last + 1)}${row}`;
    const years = `${column(last + 1)}$4-${column(first + 1)}$4`;
    const beginValue = value(first, metric);
    const endValue = value(last, metric);
    const cached = endValue > 0 ? computeCagr(beginValue, endValue, Number(periods[last].year) - Number(periods[first].year)) : null;
    return formula(`IF(AND(ISNUMBER(${start}),ISNUMBER(${end}),${start}>0,${end}>0,${years}>0),IFERROR(RATE(${years},0,-${start},${end},0,(${end}/${start})^(1/(${years}))-1),""),"")`,
      rate(cached), PERCENT);
  };

  return [
    ...summary,
    ['Reported FCF for actuals; unlevered FCF for estimates. FCF growth and CAGRs compare only like-for-like periods. Historical operating expenses follow reported classifications.'],
    [],
    ['Fiscal Year', ...periods.map(({ year }, i) => sheetLink(i < lastActual ? 'Historical Financials' : 'DCF Model',
      i < lastActual ? `A${HISTORY_START + i}` : `${column(i - lastActual + 1)}${FORECAST_HEADER_ROW}`,
      Number(year), i < lastActual ? ACTUAL : ESTIMATE)), 'Historical CAGR', 'Projected CAGR'],
    ...PNL_LINES.map(([label, historicalColumn, forecastRow, metric]) => [
      label, ...periods.map((_, i) => {
        const col = column(i + 1);
        const revenue = `${col}${pnlRow('revenue')}`;
        if (historicalColumn === 'growth') {
          if (!i || (forecastRow === 'fcf' && i === lastActual)) return undefined;
          const row = pnlRow(forecastRow);
          const current = `${col}${row}`;
          const previous = `${column(i)}${row}`;
          const cached = ratio(value(i, forecastRow), value(i - 1, forecastRow));
          return formula(`IF(AND(ISNUMBER(${current}),ISNUMBER(${previous}),${previous}>0),${current}/${previous}-1,"")`,
            cached === null ? null : cached - 1, PERCENT);
        }
        if (historicalColumn === 'margin') {
          const basis = `${col}${pnlRow(forecastRow)}`;
          return formula(`IF(AND(ISNUMBER(${basis}),ISNUMBER(${revenue}),${revenue}>0),${basis}/${revenue},"")`,
            ratio(value(i, forecastRow), value(i, 'revenue')), PERCENT);
        }
        if (i >= lastActual) return sheetLink('DCF Model', `${column(i - lastActual + 1)}${forecastRow}`, value(i, metric), money);
        const historyRow = HISTORY_START + i;
        if (metric === 'grossProfit') {
          const gross = ref('Historical Financials', `D${historyRow}`);
          const adjustment = ref('Historical Financials', `N${historyRow}`);
          return formula(`IF(COUNT(${gross},${adjustment}),SUM(${gross},${adjustment}),"")`, value(i, metric), money);
        }
        return sheetLink('Historical Financials', `${historicalColumn}${historyRow}`, value(i, metric), money);
      }),
      ...(metric ? [cagr(0, lastActual - 1, metric), cagr(metric === 'fcf' ? lastActual : lastActual - 1, periods.length - 1, metric)] : [])
    ]),
    ['Numbered Forecast Commentary'],
    ...(commentary.forecastCommentary.length ? commentary.forecastCommentary.map(({ number, title, bullets }) =>
      [`${number}. ${title}`, bullets.map((bullet) => `• ${bullet}`).join('\n')]) : [['Forecast commentary unavailable.']]),
    ...(workingCapitalNote ? [['Historical Working Capital', workingCapitalNote]] : [])
  ];
}

function buildSensitivity(results, company, currency) {
  const rows = [['Sensitivity Analysis'], ['Each grid re-discounts forecast cash flows and reprices terminal value. The center is the exported case.'], []];
  const banners = [1];
  const centers = [];
  const grids = {};
  const options = { banners, centers, notes: [2], span: 6 };
  if (!results) return { rows: [...rows, ['Sensitivity analysis unavailable']], options, grids };
  const { assumptions } = results;
  const last = column(assumptions.horizon);
  const final = (row) => dcfRef(`$${last}$${row}`);
  const bridgeCells = BRIDGE_CELLS.map(dcfRef);
  const shares = dcfRef('$B$7');
  const [debt, cash, preferred, minority] = bridgeCells;
  const bridge = `-${debt}+${cash}-${preferred}-${minority}`;
  const horizon = dcfRef('$B$6');
  const shift = `IF(${dcfRef('$B$9')},0.5,0)`;
  const fcfs = dcfRef(`$B$${FCF_ROW}:$${last}$${FCF_ROW}`);
  const offsets = [-2, -1, 0, 1, 2];
  const axis = (address, value, offset, isPercent) => {
    const step = isPercent ? offset / 100 : offset;
    return modelFormula(requireNumbers([address], `${address}${step < 0 ? '' : '+'}${step}`),
      Number.isFinite(value) ? (isPercent ? rate(value + offset) : value + offset) : null, isPercent ? PERCENT : MULTIPLE);
  };
  for (const method of ['ExitMultiple', 'Perpetuity']) {
    const isExit = method === 'ExitMultiple';
    const key = isExit ? 'exitMultiple' : 'terminalGrowth';
    const base = dcfRef(isExit ? '$B$5' : '$B$4');
    const axisLabel = isExit ? 'Exit Multiple' : 'Perpetuity Growth Rate';
    const deltas = isExit ? offsets : offsets.map((offset) => offset / 2);
    const scenarios = offsets.map((waccOffset) => deltas.map((offset) => {
      const value = assumptions[key] + offset;
      return isExit && value < 0 ? null : calculateDCF(company, {
        ...assumptions, wacc: assumptions.wacc + waccOffset, [key]: value
      });
    }));
    grids[method] = {};
    for (const metric of ['npvPerShare', 'ev']) {
      const perShare = metric === 'npvPerShare';
      const name = `${metric}${method}`;
      const title = perShare ? 'Implied Share Price' : 'Enterprise Value';
      const banner = rows.length + 1;
      const header = banner + 1;
      const first = header + 1;
      const format = financeFormat(currency, perShare ? CURRENCY : MONEY);
      const values = scenarios.map((line) => line.map((scenario) => scenario?.[name]));
      grids[method][metric] = { range: `B${first}:F${first + 4}`, values: values.flat().filter(Number.isFinite) };
      banners.push(banner);
      centers.push(`D${first + 2}`);
      rows.push([`WACC vs ${axisLabel} — ${title}`],
        [`WACC / ${axisLabel}`, ...deltas.map((offset) => axis(base, assumptions[key], offset, !isExit))]);
      offsets.forEach((offset, i) => {
        const wacc = `$A${first + i}`;
        rows.push([axis(dcfRef('$B$3'), assumptions.wacc, offset, true), ...deltas.map((_, j) => {
          const input = `${column(j + 1)}$${header}`;
          const forecastPV = `NPV(${wacc},${fcfs})*(1+${wacc})^${shift}`;
          const terminalRevenue = `${final(REVENUE_ROW)}*(1+${input})`;
          const terminalFcf = `(${terminalRevenue}*((${final(18)}-${final(21)})*(1-${final(19)})+${final(21)}-${final(20)}-${final(22)})+${final(NWC_ROW)})`;
          const terminalPV = isExit ? `${dcfRef(`$${column(assumptions.horizon + 1)}$30`)}*${input}/(1+${wacc})^${horizon}`
            : `${terminalFcf}/(${wacc}-${input})/(1+${wacc})^(${horizon}-${shift})`;
          const ev = `${forecastPV}+${terminalPV}`;
          const value = perShare ? `(${ev}${bridge})/${shares}` : ev;
          const invalid = [`${wacc}<=-1`, isExit ? `${input}<0` : `${wacc}<=${input}`, `COUNT(${fcfs})<>${horizon}`];
          if (perShare) invalid.push(`${shares}<=0`);
          return modelFormula(requireNumbers([wacc, input, ...(perShare ? [shares, ...bridgeCells] : [])],
            `IF(OR(${invalid.join(',')}),NA(),${value})`), values[i][j], format);
        })]);
      });
      rows.push([]);
    }
  }
  return { rows, options, grids };
}

function buildComps(company, comps) {
  const { rows, summary, notes } = getComparables(company, comps);
  const lastRow = rows.length + COMPS_START - 1;
  const summaryFunctions = {
    p25: (range) => `PERCENTILE(${range},0.25)`,
    median: (range) => `MEDIAN(${range})`,
    mean: (range) => `AVERAGE(${range})`,
    p75: (range) => `PERCENTILE(${range},0.75)`
  };
  return { summary, lastRow, rows: [
    ['Comparable Companies'],
    ['Amounts in millions, except multiples and percentages.'],
    [],
    ['Company', 'Ticker', 'Market Cap', 'Enterprise Value', 'Revenue', 'EBITDA',
      ...COMPS_METRICS.map(([, label]) => label),
      'EBIT', 'Net Income', 'FCF', 'Total Debt', 'Cash', 'Net Debt Override', 'Reported EV', 'EV Source', 'Net Debt'],
    ...rows.map((comp, index) => {
      const row = index + COMPS_START;
      const { totalDebt, cash, netDebt, marketCap, enterpriseValue } = comp;
      const hasBalance = Number.isFinite(totalDebt) && Number.isFinite(cash);
      const netDebtOverride = Number.isFinite(netDebt) && (!hasBalance || netDebt !== totalDebt - cash) ? netDebt : null;
      const mismatch = index === 0 && hasCurrencyMismatch(company);
      const reportedEv = mismatch || (!Number.isFinite(netDebt) && !comp.evEstimated) ? enterpriseValue : null;
      const netDebtFormula = `IF(ISNUMBER(S${row}),S${row},IF(COUNT(Q${row}:R${row})=2,Q${row}-R${row},""))`;
      const cachedNetDebt = netDebtOverride ?? (hasBalance ? totalDebt - cash : null);
      const calculatedEv = `C${row}+IF(ISNUMBER(V${row}),V${row},0)`;
      const multiples = [['D', 'E'], ['D', 'F'], ['D', 'N'], ['C', 'O'], ['C', 'P']];
      return [
        comp.name, comp.ticker, numeric(marketCap),
        formula(`IF(ISNUMBER(T${row}),T${row},${mismatch ? '""' : `IF(ISNUMBER(C${row}),${calculatedEv},"")`})`, enterpriseValue),
        numeric(comp.revenue), numeric(comp.ebitda),
        ...multiples.map(([num, den], metricIndex) => {
          const value = comp[COMPS_METRICS[metricIndex][0]];
          return mismatch ? undefined : formula(
            `IF(AND(ISNUMBER(${num}${row}),ISNUMBER(${den}${row}),${num}${row}>=0,${den}${row}>0),${num}${row}/${den}${row},"")`,
            value >= 0 ? value : null, MULTIPLE
          );
        }),
        numeric(Number.isFinite(comp.revenueGrowth) ? comp.revenueGrowth / 100 : null, PERCENT),
        formula(`IF(AND(ISNUMBER(F${row}),ISNUMBER(E${row}),E${row}>0),F${row}/E${row},"")`,
          Number.isFinite(comp.ebitdaMargin) ? comp.ebitdaMargin / 100 : null, PERCENT),
        ...[comp.ebit, comp.netIncome, comp.fcf, totalDebt, cash, netDebtOverride, reportedEv].map((value) => numeric(value)),
        comp.evEstimated && Number.isFinite(enterpriseValue) ? 'Estimated' : undefined,
        formula(netDebtFormula, cachedNetDebt)
      ];
    }),
    ...(comps.length ? COMPS_SUMMARY_ROWS.map(([key, label]) => [
      label, undefined, undefined, undefined, undefined, undefined,
      ...COMPS_METRICS.map(([metric], index) => {
        const col = column(index + 6);
        const range = `${col}${COMPS_START + 1}:${col}${lastRow}`;
        const value = summary[metric][key];
        const isPercent = metric === 'revenueGrowth' || metric === 'ebitdaMargin';
        return formula(`IF(COUNT(${range}),${summaryFunctions[key](range)},"")`,
          isPercent && Number.isFinite(value) ? value / 100 : value, isPercent ? PERCENT : MULTIPLE);
      })
    ]) : []),
    ...(notes.length ? [[], ...notes.map((note) => [note])] : [])
  ] };
}

function buildFootballField(company, results, grids, compsSheet, hasPeers, currency) {
  const { financials = [], sharesOutstanding } = company;
  const latest = financials[financials.length - 1];
  const basis = ref('Historical Financials', `$F$${HISTORY_START + financials.length - 1}`);
  const netDebt = ref('Comps', `$V$${COMPS_START}`);
  const shares = ref('Cover', results ? '$B$12' : '$B$11');
  const [compsLow, compsHigh] = [compsSheet.summary.evEbitda.p25, compsSheet.summary.evEbitda.p75];
  const targetDebt = getComparables(company, []).rows[0].netDebt;
  const compsEnd = (high, perShare, format) => {
    if (!hasPeers || !financials.length) return undefined;
    const multiple = ref('Comps', `H${compsSheet.lastRow + (high ? 4 : 1)}`);
    const ev = `${multiple}*${basis}`;
    const multipleValue = high ? compsHigh : compsLow;
    const evValue = Number.isFinite(multipleValue) && latest.ebitda > 0 ? multipleValue * latest.ebitda : null;
    const cached = perShare
      ? (Number.isFinite(evValue) && Number.isFinite(targetDebt) ? ratio(evValue - targetDebt, sharesOutstanding) : null) : evValue;
    return formula(`IF(AND(ISNUMBER(${multiple}),ISNUMBER(${basis}),${basis}>0${perShare ? `,ISNUMBER(${netDebt}),${shares}>0` : ''}),${perShare
      ? `(${ev}-${netDebt})/${shares}` : ev},"")`, cached, format);
  };
  const sensitivityEnd = (metric, method, high, format) => {
    const grid = grids[method]?.[metric];
    if (!grid) return undefined;
    const cached = grid.values.length ? (high ? Math.max(...grid.values) : Math.min(...grid.values)) : null;
    return formula(`IFERROR(_xlfn.AGGREGATE(${high ? 14 : 15},6,${ref('Sensitivity', grid.range)},1),"")`, cached, format);
  };
  const rangeRow = (label, row, low, high, format) => [
    label, low, formula(`IF(COUNT(B${row},D${row})=2,D${row}-B${row},"")`,
      Number.isFinite(low?.value.result) && Number.isFinite(high?.value.result) ? high.value.result - low.value.result : null, format), high
  ];
  const table = (metric, firstRow, format) => {
    const perShare = metric === 'npvPerShare';
    return [
      ...[['ExitMultiple', 'DCF Exit Multiple'], ['Perpetuity', 'DCF PGR']].map(([method, label], i) => rangeRow(label, firstRow + i,
        sensitivityEnd(metric, method, false, format), sensitivityEnd(metric, method, true, format), format)),
      rangeRow('Comps EV/EBITDA (P25–P75)', firstRow + 2, compsEnd(false, perShare, format), compsEnd(true, perShare, format), format)
    ];
  };
  return [
    ['Valuation Football Field'],
    ['DCF ranges use the low and high of each corresponding WACC sensitivity grid. Comps use peer EV/EBITDA applied to the latest target EBITDA.'],
    ['Enterprise Value'],
    ['Method', 'Low', 'Length', 'High'],
    ...table('ev', 5, financeFormat(currency, MONEY)),
    [],
    ['Implied Share Price'],
    ['Method', 'Low', 'Length', 'High'],
    ...table('npvPerShare', 11, financeFormat(currency, CURRENCY)),
    ['Blank ranges indicate insufficient valid DCF or peer data.']
  ];
}

export function buildValuationWorkbook({
  companyData = {}, dcfResults, comps = [], isDemoData = false, dataWarnings = [],
  asOf = new Date(), scenarios, selectedCase = 'base', historicalBands = {}
} = {}) {
  const workbook = new ExcelJS.Workbook();
  workbook.created = asOf;
  workbook.calcProperties.fullCalcOnLoad = true;
  if (isBankCompany(companyData)) return appendBankWorkbook(workbook, companyData, comps, historicalBands, isDemoData, dataWarnings, asOf);
  const financials = companyData.financials ?? [];
  const currency = companyData.currency ?? companyData.statements?.currency;
  const results = financials.length ? dcfResults : null;
  const illustrative = !scenarios && results ? buildDefaultScenarios(results.assumptions, companyData) : null;
  const commentary = buildDcfCommentary({
    companyData, results,
    ...(illustrative ? {
      selectedCase: 'active', caseLabels: { active: 'Active Case', bull: 'Illustrative Upside', bear: 'Illustrative Downside' },
      scenarios: { bull: { assumptions: illustrative.bull.assumptions }, bear: { assumptions: illustrative.bear.assumptions } }
    } : { scenarios, selectedCase })
  });
  const cover = buildCover(companyData, results, isDemoData, dataWarnings, asOf);
  const annual = companyData.statements?.annual ?? [];
  const { latest } = buildPnlFcfSummary(annual);
  const { reconciliation } = reconcileWorkingCapital(latest, currency ?? null);
  const workingCapitalNote = reconciliation
    && `${latest.period.date}: ${reconciliation} This balance-sheet movement is not the reported cash-flow adjustment.`;
  const pnl = buildPnl(financials, results, commentary, currency, workingCapitalNote);
  const model = buildDcf(financials, results, commentary, currency);
  const sensitivity = buildSensitivity(results, companyData, currency);
  const compsSheet = buildComps(companyData, comps);
  const history = buildHistory(financials, results);
  const notesAfter = (start, count) => Array.from({ length: count }, (_, index) => start + index);

  appendSheet(workbook, 'Cover', cover, {
    title: true, span: 5, banners: [1, 6, 9, ...(dataWarnings.length ? [cover.length - dataWarnings.length] : [])],
    totals: results ? [10] : [], noteStart: 2, notes: [4, ...(results && hasCurrencyMismatch({ ...companyData, currency }) ? [11] : [])]
  });
  appendSheet(workbook, 'P&L Summary', pnl, {
    span: Math.max(6, ...pnl.map((row) => row.length)), banners: [1, 17],
    totals: financials.length ? [5, 8, 11, 14] : [],
    italics: [6, 9, 12, 15, 16], noteStart: 2, notes: [
      ...notesAfter(18, commentary.forecastCommentary.length), ...(workingCapitalNote ? [pnl.length] : [])
    ]
  });
  appendSheet(workbook, 'DCF Model', model, {
    banners: [1, 2, 24, 42, 60], totals: [26, 28, 30, 34, 38, 40, 46, 51, 52],
    noteStart: 2, notes: notesAfter(61, commentary.approachSummary.length + 2)
  });
  appendSheet(workbook, 'Sensitivity', sensitivity.rows, sensitivity.options);
  appendSheet(workbook, 'Football Field', buildFootballField(companyData, results, sensitivity.grids, compsSheet, !!comps.length, currency),
    { banners: [1, 3, 9], notes: [2, 14] });
  appendSheet(workbook, 'Comps', compsSheet.rows, {
    totals: comps.length ? notesAfter(compsSheet.lastRow + 1, COMPS_SUMMARY_ROWS.length) : [],
    notes: [2, ...notesAfter(compsSheet.lastRow + (comps.length ? COMPS_SUMMARY_ROWS.length : 0) + 2, compsSheet.rows.length - compsSheet.lastRow - (comps.length ? COMPS_SUMMARY_ROWS.length : 0) - 1)]
  });
  appendSheet(workbook, 'Historical Financials', history, { notes: [2, history.length] });
  return workbook;
}

export async function exportValuationExcel(params) {
  const buffer = await buildValuationWorkbook(params).xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${params.companyData.ticker}_Valuation_Model.xlsx`;
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
