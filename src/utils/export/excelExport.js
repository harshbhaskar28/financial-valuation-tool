import * as XLSX from 'xlsx';
import { generateSensitivity } from '../valuation/dcf';
import { getComparables, getUpside, GROWTH_RANGE, PROJECTION_ROWS, TAX_RATE, VALUATION_ROWS, WACC_RANGE } from './exportData';

const NUMBER = '#,##0.0;(#,##0.0)';
const CURRENCY = '$#,##0.00;($#,##0.00)';
const PERCENT = '0.0%;(0.0%)';
const MULTIPLE = '0.00"x"';
const BRIDGE_START = 39;
const EXCEL_NA = 0x2a;

const numeric = (value, z = NUMBER) => Number.isFinite(value) ? { t: 'n', v: value, z } : undefined;
const formula = (f, value, z = NUMBER) => Number.isFinite(value) ? { t: 'n', f, v: value, z } : { t: 's', f, v: '', z };
const exitMultipleFormula = (f, value, z, exitMultiple) => Number.isFinite(exitMultiple)
  ? formula(f, value, z)
  : { t: 'e', f, v: EXCEL_NA, z };
const column = (index) => XLSX.utils.encode_col(index);

function appendSheet(workbook, name, rows, widths) {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = widths.map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(workbook, sheet, name);
}

function buildSummary(company, assumptions, results, isDemoData, dataWarnings) {
  return [
    ['VALUATION SUMMARY'],
    ['Company', company.name],
    ['Ticker', company.ticker],
    ['Current Price', numeric(company.currentPrice, CURRENCY)],
    ['Market Cap ($M)', numeric(company.marketCap)],
    ['Shares Outstanding (M)', numeric(company.sharesOutstanding)],
    ...(isDemoData ? [['Data Source', 'Demo data — illustrative, not live market data']] : []),
    [],
    ['Valuation Metric', 'Exit Multiple', 'Perpetuity Growth'],
    ...(results ? [
      ...VALUATION_ROWS.map(([label, exitKey, growthKey], index) => {
        const row = BRIDGE_START + index;
        const format = index === VALUATION_ROWS.length - 1 ? CURRENCY : NUMBER;
        return [
          label,
          index === 0
            ? formula(`'DCF Model'!B${row}`, results[exitKey], format)
            : exitMultipleFormula(`'DCF Model'!B${row}`, results[exitKey], format, assumptions.exitMultiple),
          formula(`'DCF Model'!C${row}`, results[growthKey], format)
        ];
      }),
      [
        'Implied Upside / (Downside)',
        ...['B', 'C'].map((col, index) => {
          const implied = `'DCF Model'!${col}${BRIDGE_START + 4}`;
          const key = VALUATION_ROWS[4][index + 1];
          const upside = `IF(AND(ISNUMBER(${implied}),$B$4>0),${implied}/$B$4-1,"")`;
          const value = getUpside(results[key], company.currentPrice);
          return index === 0
            ? exitMultipleFormula(`IF(ISNA(${implied}),NA(),${upside})`, value, PERCENT, assumptions.exitMultiple)
            : formula(upside, value, PERCENT);
        })
      ]
    ] : [['DCF valuation unavailable']]),
    ...(dataWarnings.length ? [[], ['PARTIAL FINANCIAL STATEMENTS'], ...dataWarnings.map((warning) => [warning])] : [])
  ];
}

function buildHistory(financials) {
  return [
    ['HISTORICAL FINANCIALS ($M)'],
    ['Fiscal Year', 'Revenue', 'COGS', 'Gross Profit', 'OpEx', 'EBITDA', 'D&A', 'CapEx', 'NWC', 'FCF', 'Gross Margin', 'EBITDA Margin', 'YoY Revenue Growth', 'Reported Gross Profit Adjustment'],
    ...financials.map((financial, index) => {
      const row = index + 3;
      const grossProfit = financial.revenue - financial.cogs;
      return [
        financial.year, numeric(financial.revenue), numeric(financial.cogs),
        formula(`B${row}-C${row}`, grossProfit),
        ...[financial.opex, financial.ebitda, financial.depAmort, financial.capex, financial.nwc, financial.fcf].map((value) => numeric(value)),
        formula(`IFERROR(D${row}/B${row},"")`, grossProfit / financial.revenue, PERCENT),
        formula(`IFERROR(F${row}/B${row},"")`, financial.ebitda / financial.revenue, PERCENT),
        index > 0 ? formula(`IFERROR(B${row}/B${row - 1}-1,"")`, financial.revenue / financials[index - 1].revenue - 1, PERCENT) : undefined,
        numeric(financial.grossProfit - grossProfit)
      ];
    }),
    [],
    ['Reported gross profit adjustment reconciles Revenue − COGS to the reported gross profit used by the DCF.']
  ];
}

function buildDcf(financials, assumptions, results) {
  if (!results || !financials.length) return [['DCF MODEL'], ['DCF valuation unavailable']];

  const latest = financials[financials.length - 1];
  const history = (col) => `'Historical Financials'!${col}${financials.length + 2}`;
  const historicalRate = (numerator, value) => formula(`IFERROR(${numerator}/${history('B')},"")`, value / latest.revenue, PERCENT);
  const projections = [...results.fullProjections, results.terminalProjection];
  const projectionFormulas = (index) => {
    const col = column(index + 1);
    const previousRevenue = index === 0 ? history('B') : `${column(index)}23`;
    const growth = index < 5 ? `$${col}$19` : '$B$4';
    return [
      `${previousRevenue}*(1+${growth})`,
      `${col}23*(1-$B$8)`,
      `${col}23-${col}24`,
      `${col}23*$B$9`,
      `${col}23*$B$10`,
      `${col}23*$B$11`,
      `${col}27-${col}28`,
      `${col}29*$B$6`,
      `${col}29-${col}30`,
      `${col}23*$B$12`,
      `${col}23*$B$13*${growth}`,
      `${col}31+${col}28-${col}32-${col}33`
    ];
  };
  const projectionColumns = projections.map((_, index) => projectionFormulas(index));
  const discountFactor = (index) => (1 + assumptions.wacc / 100) ** -(index + 1);
  const bridgeFormulas = (col, terminalValue) => [
    'SUM(B36:F36)', terminalValue, `${col}40*$F$35`, `${col}39+${col}41`, `${col}42/$B$7`
  ];
  const exitFormulas = bridgeFormulas('B', 'G27*$B$5');
  const growthFormulas = bridgeFormulas('C', 'G34/($B$3-$B$4)');

  return [
    ['DCF MODEL'],
    ['Assumption', 'Value'],
    ['WACC', numeric(assumptions.wacc / 100, PERCENT)],
    ['Terminal Growth', numeric(assumptions.terminalGrowth / 100, PERCENT)],
    ['Exit Multiple', numeric(assumptions.exitMultiple, MULTIPLE)],
    ['Tax Rate', numeric(TAX_RATE, PERCENT)],
    ['Shares Outstanding (M)', numeric(assumptions.sharesOutstanding)],
    ['Base Gross Margin', historicalRate(`(${history('D')}+${history('N')})`, latest.grossProfit)],
    ['Base OpEx / Revenue', historicalRate(history('E'), latest.opex)],
    ['Base EBITDA Margin', historicalRate(history('F'), latest.ebitda)],
    ['Base D&A / Revenue', historicalRate(history('G'), latest.depAmort)],
    ['Base CapEx / Revenue', historicalRate(history('H'), latest.capex)],
    ['Base NWC / Revenue', historicalRate(history('I'), latest.nwc)],
    [],
    ['Model Basis', 'Implied price divides enterprise value by model shares; no net debt adjustment.'],
    ['Terminal Value Basis', 'Both methods use terminal-year metrics and discount terminal value to year five.'],
    [],
    ['Revenue Growth Inputs', ...assumptions.revenueGrowth.map((_, index) => `Year ${index + 1}`)],
    ['Revenue Growth', ...assumptions.revenueGrowth.map((growth) => numeric(growth / 100, PERCENT))],
    [],
    ['PROJECTED FINANCIALS ($M)'],
    ['Metric', ...results.fullProjections.map(({ year }) => year), 'Terminal Year'],
    ...PROJECTION_ROWS.map(([label, key], row) => [
      label, ...projections.map((p, col) => formula(`IFERROR(${projectionColumns[col][row]},"")`, p[key]))
    ]),
    ['Discount Factor', ...projections.map((_, index) => formula(`IFERROR(1/(1+$B$3)^${index + 1},"")`, discountFactor(index), '0.000'))],
    ['PV of FCF', ...projections.map((p, index) => {
      const col = column(index + 1);
      return formula(`IFERROR(${col}34*${col}35,"")`, results.projections[index]?.pv ?? p.fcf * discountFactor(index));
    })],
    [],
    ['VALUATION BRIDGE', 'Exit Multiple', 'Perpetuity Growth'],
    ...VALUATION_ROWS.map(([label, exitKey, growthKey], index) => {
      const format = index === VALUATION_ROWS.length - 1 ? CURRENCY : NUMBER;
      return [
        label,
        index === 0
          ? formula(exitFormulas[index], results[exitKey], format)
          : exitMultipleFormula(`IF(ISNUMBER($B$5),IFERROR(${exitFormulas[index]},""),NA())`, results[exitKey], format, assumptions.exitMultiple),
        formula(`IFERROR(${growthFormulas[index]},"")`, results[growthKey], format)
      ];
    })
  ];
}

function buildSensitivity(assumptions, results, sensitivityData) {
  if (!results) return [['SENSITIVITY'], ['Sensitivity analysis unavailable']];
  const data = sensitivityData ?? generateSensitivity(results, assumptions);
  return [
    ['IMPLIED SHARE PRICE SENSITIVITY'],
    ['WACC / Terminal Growth', ...GROWTH_RANGE.map((growth) => numeric(growth / 100, PERCENT))],
    ...WACC_RANGE.map((wacc, index) => {
      const row = index + 3;
      return [
        numeric(wacc / 100, PERCENT),
        ...GROWTH_RANGE.map((_, col) => formula(
          `IFERROR(('DCF Model'!$B$${BRIDGE_START}+'DCF Model'!$G$34/($A${row}-${column(col + 1)}$2)/(1+$A${row})^5)/'DCF Model'!$B$7,"")`,
          data[index]?.[col],
          CURRENCY
        ))
      ];
    }),
    [],
    ['Forecast PV and terminal-year FCF are held at the base DCF assumptions.']
  ];
}

function buildComps(company, comps) {
  const { rows, revenue, ebitda } = getComparables(company, comps);
  const lastRow = rows.length + 2;
  return [
    ['COMPARABLE COMPANIES ($M)'],
    ['Company', 'Ticker', 'Market Cap', 'Enterprise Value', 'Revenue', 'EBITDA', 'EV/Revenue', 'EV/EBITDA'],
    ...rows.map((comp, index) => {
      const row = index + 3;
      return [
        comp.name, comp.ticker, numeric(comp.marketCap),
        index === 0 && company.enterpriseValue == null ? formula(`C${row}+500`, comp.enterpriseValue) : numeric(comp.enterpriseValue),
        numeric(comp.revenue), numeric(comp.ebitda),
        formula(`IFERROR(D${row}/E${row},"")`, comp.evRevenue, MULTIPLE),
        formula(`IFERROR(D${row}/F${row},"")`, comp.evEbitda, MULTIPLE)
      ];
    }),
    ...(comps.length ? [['Median', 'MEDIAN', 'median'], ['Mean', 'AVERAGE', 'mean']].map(([label, fn, key]) => [
      label, undefined, undefined, undefined, undefined, undefined,
      formula(`IF(COUNT(G4:G${lastRow}),${fn}(G4:G${lastRow}),"")`, revenue[key], MULTIPLE),
      formula(`IF(COUNT(H4:H${lastRow}),${fn}(H4:H${lastRow}),"")`, ebitda[key], MULTIPLE)
    ]) : []),
    ...(company.enterpriseValue == null ? [[], ['Target EV is estimated as market cap plus $500M, as in Comps Analysis.']] : [])
  ];
}

export function buildValuationWorkbook({ companyData, dcfAssumptions, dcfResults, sensitivityData, comps = [], isDemoData = false, dataWarnings = [] }) {
  const workbook = XLSX.utils.book_new();
  const financials = companyData.financials ?? [];
  appendSheet(workbook, 'Summary', buildSummary(companyData, dcfAssumptions, dcfResults, isDemoData, dataWarnings), [34, 26, 23]);
  appendSheet(workbook, 'Historical Financials', buildHistory(financials), [26, 15, 15, 15, 15, 15, 15, 15, 15, 15, 16, 17, 22, 34]);
  appendSheet(workbook, 'DCF Model', buildDcf(financials, dcfAssumptions, dcfResults), [34, 19, 21, 15, 15, 15, 18]);
  appendSheet(workbook, 'Sensitivity', buildSensitivity(dcfAssumptions, dcfResults, sensitivityData), [32, 14, 14, 14, 14, 14]);
  appendSheet(workbook, 'Comps', buildComps(companyData, comps), [36, 13, 16, 19, 16, 16, 15, 15]);
  return workbook;
}

export function exportValuationExcel(params) {
  XLSX.writeFile(buildValuationWorkbook(params), `${params.companyData.ticker}_Valuation_Model.xlsx`);
}
