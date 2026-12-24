import * as XLSX from 'xlsx';
import { generateSensitivityGrid } from '../valuation/dcf';
import {
  BRIDGE_INPUTS, COMPS_METRICS, COMPS_SUMMARY_ROWS, DRIVER_ROWS, getComparables, getUpside,
  PROJECTION_ROWS, VALUATION_ROWS, valuationValue
} from './exportData';

const NUMBER = '#,##0.0;(#,##0.0)';
const CURRENCY = '$#,##0.00;($#,##0.00)';
const PERCENT = '0.0%;(0.0%)';
const MULTIPLE = '0.00"x"';
const EXCEL_NA = 0x2a;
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

const numeric = (value, z = NUMBER) => Number.isFinite(value) ? { t: 'n', v: value, z } : undefined;
const formula = (f, value, z = NUMBER) => Number.isFinite(value) ? { t: 'n', f, v: value, z } : { t: 's', f, v: '', z };
const modelFormula = (f, value, z = NUMBER) => Number.isFinite(value)
  ? formula(f, value, z)
  : { t: 'e', f, v: EXCEL_NA, z };
const column = (index) => XLSX.utils.encode_col(index);
const dcfRef = (address) => `'DCF Model'!${address}`;
const requireNumbers = (addresses, expression) =>
  `IF(AND(${addresses.map((address) => `ISNUMBER(${address})`).join(',')}),${expression},NA())`;

function appendSheet(workbook, name, rows, widths) {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = widths.map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(workbook, sheet, name);
}

function buildSummary(company, results, isDemoData, dataWarnings) {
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
        const format = row === PRICE_ROW ? CURRENCY : NUMBER;
        return [
          label,
          modelFormula(dcfRef(`B${row}`), valuationValue(results, exitKey), format),
          modelFormula(dcfRef(`C${row}`), valuationValue(results, growthKey), format)
        ];
      }),
      [
        'Implied Upside / (Downside)',
        ...['B', 'C'].map((col, index) => {
          const implied = dcfRef(`${col}${PRICE_ROW}`);
          const key = VALUATION_ROWS[VALUATION_ROWS.length - 1][index + 1];
          return modelFormula(`IF($B$4>0,${implied}/$B$4-1,NA())`, getUpside(results[key], company.currentPrice), PERCENT);
        })
      ]
    ] : [['DCF valuation unavailable']]),
    ...(dataWarnings.length ? [[], ['PARTIAL FINANCIAL STATEMENTS'], ...dataWarnings.map((warning) => [warning])] : [])
  ];
}

function buildHistory(financials, results) {
  return [
    ['HISTORICAL FINANCIALS ($M)'],
    ['Fiscal Year', 'Revenue', 'COGS', 'Gross Profit', 'OpEx', 'EBITDA', 'D&A', 'CapEx', 'NWC', 'FCF', 'Gross Margin', 'EBITDA Margin', 'YoY Revenue Growth', 'Reported Gross Profit Adjustment', 'Operating NWC ($M)'],
    ...financials.map((financial, index) => {
      const row = index + 3;
      const grossProfit = financial.revenue - financial.cogs;
      const openingNwc = index === financials.length - 1 && results
        ? (results.usesReportedNwc
          ? formula(`IF(ISNUMBER(I${row}),I${row},0)`, results.openingNwcBalance)
          : numeric(results.openingNwcBalance))
        : undefined;
      return [
        financial.year, numeric(financial.revenue), numeric(financial.cogs),
        formula(`B${row}-C${row}`, grossProfit),
        ...[financial.opex, financial.ebitda, financial.depAmort, financial.capex, financial.nwc, financial.fcf].map((value) => numeric(value)),
        formula(`IFERROR(D${row}/B${row},"")`, grossProfit / financial.revenue, PERCENT),
        formula(`IFERROR(F${row}/B${row},"")`, financial.ebitda / financial.revenue, PERCENT),
        index > 0 ? formula(`IFERROR(B${row}/B${row - 1}-1,"")`, financial.revenue / financials[index - 1].revenue - 1, PERCENT) : undefined,
        numeric(financial.grossProfit - grossProfit),
        openingNwc
      ];
    }),
    [],
    ['Reported gross profit adjustment reconciles Revenue − COGS to the reported gross profit used by the DCF.']
  ];
}

function buildDcf(financials, results) {
  if (!results || !financials.length) return [['DCF MODEL'], ['DCF valuation unavailable']];

  const { assumptions, fullProjections, terminalProjection } = results;
  const { horizon } = assumptions;
  const history = (col) => `'Historical Financials'!${col}${financials.length + 2}`;
  const last = column(horizon);
  const terminal = column(horizon + 1);
  const projections = [...fullProjections, terminalProjection];
  const projectionFormulas = projections.map((_, index) => {
    const col = column(index + 1);
    const previous = column(index);
    const previousRevenue = index === 0 ? history('B') : `${previous}${REVENUE_ROW}`;
    const previousNwc = index === 0 ? '$B$10' : `${previous}${NWC_ROW}`;
    const revenue = `${col}${REVENUE_ROW}`;
    const growth = index < horizon ? `${col}${DRIVER_START}` : '$B$4';
    const drivers = index < horizon ? col : last;
    return [
      `IF(ISNUMBER(${growth}),${previousRevenue}*(1+${growth}),NA())`,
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

  return [
    ['DCF MODEL'],
    ['Assumption', 'Value'],
    ['WACC', numeric(assumptions.wacc / 100, PERCENT)],
    ['Terminal Growth', numeric(assumptions.terminalGrowth / 100, PERCENT)],
    ['Exit Multiple', numeric(assumptions.exitMultiple, MULTIPLE)],
    ['Forecast Years', formula(`COUNT(B${FORECAST_HEADER_ROW}:${last}${FORECAST_HEADER_ROW})`, horizon, '0')],
    ['Shares Outstanding (M)', numeric(assumptions.sharesOutstanding)],
    ['Base Gross Margin', formula(`IFERROR((${history('D')}+${history('N')})/${history('B')},0)`, results.grossMargin, PERCENT)],
    ['Mid-Year Convention', Boolean(assumptions.midYearConvention)],
    ['Base Operating NWC ($M)', formula(history('O'), results.openingNwcBalance)],
    ...BRIDGE_INPUTS.map(([label, key], index) => [
      label, numeric(results.bridge[key]),
      ...(index === 0 ? [
        undefined, 'Net Debt ($M)', modelFormula(requireNumbers(BRIDGE_CELLS.slice(0, 2), '$B$11-$B$12'), results.bridge.netDebt)
      ] : [])
    ]),
    [],
    ['Forecast Drivers', ...fullProjections.map(({ year }) => year)],
    ...DRIVER_ROWS.map(([label, key]) => [label, ...assumptions[key].map((value) => numeric(value / 100, PERCENT))]),
    [],
    ['PROJECTED FINANCIALS ($M)'],
    ['Metric', ...fullProjections.map(({ year }) => year), 'Terminal Year'],
    ...PROJECTION_ROWS.map(([label, key], row) => [
      label, ...projections.map((p, index) => modelFormula(projectionFormulas[index][row], p?.[key]))
    ]),
    ['Discount Factor', ...fullProjections.map(({ discountFactor }, index) => modelFormula(
      `IF(AND(ISNUMBER($B$3),$B$3>-1),1/(1+$B$3)^(${index + 1}-IF($B$9,0.5,0)),NA())`,
      discountFactor, '0.000'
    ))],
    ['PV of FCF', ...fullProjections.map(({ pv }, index) => {
      const col = column(index + 1);
      return modelFormula(`${col}${FCF_ROW}*${col}${DISCOUNT_ROW}`, pv);
    })],
    [],
    ['VALUATION BRIDGE', 'Exit Multiple', 'Perpetuity Growth'],
    ...VALUATION_ROWS.map(([label, exitKey, growthKey], index) => {
      const format = BRIDGE_START + index === PRICE_ROW ? CURRENCY : NUMBER;
      return [
        label,
        modelFormula(exit[index], valuationValue(results, exitKey), format),
        modelFormula(growth[index], valuationValue(results, growthKey), format)
      ];
    })
  ];
}

function buildSensitivity(results, data, company) {
  if (!results) return [['SENSITIVITY'], ['Sensitivity analysis unavailable']];
  const { assumptions } = results;
  const { rowValues, colValues, matrix } = data ?? generateSensitivityGrid(company, assumptions);
  const last = column(assumptions.horizon);
  const final = (row) => dcfRef(`$${last}$${row}`);
  const baseWacc = dcfRef('$B$3');
  const baseGrowth = dcfRef('$B$4');
  const bridgeCells = BRIDGE_CELLS.map(dcfRef);
  const axis = (address, value, offset) =>
    modelFormula(`IF(ISNUMBER(${address}),${address}${offset < 0 ? '' : '+'}${offset / 100},NA())`, Number.isFinite(value) ? value / 100 : null, PERCENT);

  return [
    ['IMPLIED SHARE PRICE SENSITIVITY'],
    ['WACC / Terminal Growth', ...colValues.map((value, index) => axis(baseGrowth, value, (index - 2) / 2))],
    ...rowValues.map((wacc, index) => {
      const row = index + 3;
      return [
        axis(baseWacc, wacc, index - 2),
        ...colValues.map((_, col) => {
          const sheetCol = column(col + 1);
          const rowWacc = `$A${row}`;
          const scenarioGrowth = `${sheetCol}$2`;
          const shares = dcfRef('$B$7');
          const discountShift = `IF(${dcfRef('$B$9')},0.5,0)`;
          const forecastPV = `NPV(${rowWacc},${dcfRef(`$B$${FCF_ROW}:$${last}$${FCF_ROW}`)})*(1+${rowWacc})^${discountShift}`;
          const terminalRevenue = `${final(REVENUE_ROW)}*(1+${scenarioGrowth})`;
          const terminalFcf = `(${terminalRevenue}*((${final(18)}-${final(21)})*(1-${final(19)})+${final(21)}-${final(20)}-${final(22)})+${final(NWC_ROW)})`;
          const terminalPV = `${terminalFcf}/(${rowWacc}-${scenarioGrowth})/(1+${rowWacc})^(${dcfRef('$B$6')}-${discountShift})`;
          const [debt, cash, preferred, minority] = bridgeCells;
          const bridge = `-${debt}+${cash}-${preferred}-${minority}`;
          return modelFormula(
            requireNumbers(bridgeCells, `IF(OR(${rowWacc}<=${scenarioGrowth},${rowWacc}<=-1,${shares}<=0),NA(),(${forecastPV}+${terminalPV}${bridge})/${shares})`),
            matrix[index][col], CURRENCY
          );
        })
      ];
    }),
    [],
    ['Each scenario re-discounts forecast cash flows and recalculates terminal FCF at its own growth rate.']
  ];
}

function buildComps(company, comps) {
  const { rows, summary, notes } = getComparables(company, comps);
  const lastRow = rows.length + 2;
  const summaryFunctions = {
    p25: (range) => `PERCENTILE(${range},0.25)`,
    median: (range) => `MEDIAN(${range})`,
    mean: (range) => `AVERAGE(${range})`,
    p75: (range) => `PERCENTILE(${range},0.75)`
  };
  return [
    ['COMPARABLE COMPANIES ($M)'],
    ['Company', 'Ticker', 'Market Cap', 'Enterprise Value', 'Revenue', 'EBITDA',
      ...COMPS_METRICS.map(([, label]) => label),
      'EBIT', 'Net Income', 'FCF', 'Total Debt', 'Cash', 'Net Debt Override', 'Reported EV', 'EV Source'],
    ...rows.map((comp, index) => {
      const row = index + 3;
      const { totalDebt, cash, netDebt, marketCap, enterpriseValue } = comp;
      const hasBalance = Number.isFinite(totalDebt) && Number.isFinite(cash);
      const netDebtOverride = Number.isFinite(netDebt) && (!hasBalance || netDebt !== totalDebt - cash) ? netDebt : null;
      const reportedEv = !hasBalance && !Number.isFinite(netDebt) && !comp.evEstimated ? enterpriseValue : null;
      const calculatedEv = `C${row}+IF(ISNUMBER(S${row}),S${row},IF(AND(ISNUMBER(Q${row}),ISNUMBER(R${row})),Q${row}-R${row},0))`;
      const multiples = [['D', 'E'], ['D', 'F'], ['D', 'N'], ['C', 'O'], ['C', 'P']];
      return [
        comp.name, comp.ticker, numeric(marketCap),
        formula(`IF(ISNUMBER(T${row}),T${row},IF(ISNUMBER(C${row}),${calculatedEv},""))`, enterpriseValue),
        numeric(comp.revenue), numeric(comp.ebitda),
        ...multiples.map(([num, den], metricIndex) => {
          const value = comp[COMPS_METRICS[metricIndex][0]];
          return formula(
            `IF(AND(ISNUMBER(${num}${row}),ISNUMBER(${den}${row}),${num}${row}>=0,${den}${row}>0),${num}${row}/${den}${row},"")`,
            value >= 0 ? value : null, MULTIPLE
          );
        }),
        numeric(Number.isFinite(comp.revenueGrowth) ? comp.revenueGrowth / 100 : null, PERCENT),
        formula(`IF(AND(ISNUMBER(F${row}),ISNUMBER(E${row}),E${row}>0),F${row}/E${row},"")`,
          Number.isFinite(comp.ebitdaMargin) ? comp.ebitdaMargin / 100 : null, PERCENT),
        ...[comp.ebit, comp.netIncome, comp.fcf, totalDebt, cash, netDebtOverride, reportedEv].map((value) => numeric(value)),
        comp.evEstimated && Number.isFinite(enterpriseValue) ? 'Estimated' : undefined
      ];
    }),
    ...(comps.length ? COMPS_SUMMARY_ROWS.map(([key, label]) => [
      label, undefined, undefined, undefined, undefined, undefined,
      ...COMPS_METRICS.map(([metric], index) => {
        const col = column(index + 6);
        const range = `${col}4:${col}${lastRow}`;
        const value = summary[metric][key];
        const isPercent = metric === 'revenueGrowth' || metric === 'ebitdaMargin';
        return formula(`IF(COUNT(${range}),${summaryFunctions[key](range)},"")`,
          isPercent && Number.isFinite(value) ? value / 100 : value, isPercent ? PERCENT : MULTIPLE);
      })
    ]) : []),
    ...(notes.length ? [[], ...notes.map((note) => [note])] : [])
  ];
}

export function buildValuationWorkbook({ companyData, dcfResults, sensitivityData, comps = [], isDemoData = false, dataWarnings = [] }) {
  const workbook = XLSX.utils.book_new();
  const financials = companyData.financials ?? [];
  appendSheet(workbook, 'Summary', buildSummary(companyData, dcfResults, isDemoData, dataWarnings), [34, 26, 23]);
  appendSheet(workbook, 'Historical Financials', buildHistory(financials, dcfResults), [26, 15, 15, 15, 15, 15, 15, 15, 15, 15, 16, 17, 22, 34, 22]);
  appendSheet(workbook, 'DCF Model', buildDcf(financials, dcfResults), [34, 19, 22, ...Array(dcfResults?.assumptions.horizon ?? 5).fill(15)]);
  appendSheet(workbook, 'Sensitivity', buildSensitivity(dcfResults, sensitivityData, companyData), [32, 14, 14, 14, 14, 14]);
  appendSheet(workbook, 'Comps', buildComps(companyData, comps), [
    36, 13, 16, 19, 16, 16, 15, 15, 15, 15, 15, 15, 17, 15, 15, 15, 15, 15, 20, 16, 14
  ]);
  return workbook;
}

export function exportValuationExcel(params) {
  XLSX.writeFile(buildValuationWorkbook(params), `${params.companyData.ticker}_Valuation_Model.xlsx`);
}
