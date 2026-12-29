import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { generateSensitivityGrid } from '../valuation/dcf';
import {
  COMPS_METRICS, COMPS_SUMMARY_ROWS, DRIVER_ROWS, getComparables, getUpside,
  PROJECTION_ROWS, VALUATION_ROWS, valuationValue
} from './exportData';

const NAVY = [18, 37, 61];
const BLUE = [30, 71, 112];
const SLATE = [71, 85, 105];
const LIGHT = [240, 245, 251];
const MARGIN = 40;
const numberFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const priceFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const number = (value) => Number.isFinite(value) ? numberFormatter.format(value) : 'N/A';
const price = (value) => Number.isFinite(value) ? priceFormatter.format(value) : 'N/A';
const percent = (value) => Number.isFinite(value) ? `${value.toFixed(1)}%` : 'N/A';
const multiple = (value) => Number.isFinite(value) ? `${value.toFixed(2)}x` : 'N/A';

function addHeader(doc, company, isDemoData) {
  const width = doc.internal.pageSize.getWidth();
  const contentWidth = width - MARGIN * 2;
  doc.setFont('helvetica', 'bold').setFontSize(25);
  const name = doc.splitTextToSize(company.name || company.ticker, contentWidth);
  const nameHeight = doc.getLineHeight() * name.length;
  const bannerHeight = 94 + nameHeight;
  doc.setFillColor(...NAVY).rect(0, 0, width, bannerHeight, 'F');
  doc.setTextColor(220, 232, 248).setFont('helvetica', 'bold').setFontSize(10);
  doc.text(`VALUATION TEAR SHEET  /  ${company.ticker}`, MARGIN, 31);

  if (isDemoData) {
    doc.setFillColor(255, 235, 179).roundedRect(width - MARGIN - 78, 18, 78, 20, 4, 4, 'F');
    doc.setTextColor(...NAVY).text('DEMO DATA', width - MARGIN - 39, 31, { align: 'center' });
  }

  doc.setTextColor(255, 255, 255).setFontSize(25).text(name, MARGIN, 61);
  const date = new Date().toISOString().slice(0, 10);
  const facts = [
    ['CURRENT PRICE', price(company.currentPrice)],
    ['MARKET CAP ($M)', number(company.marketCap)],
    ['SHARES OUT. (M)', number(company.sharesOutstanding)],
    ['EXPORT DATE (UTC)', date]
  ];
  facts.forEach(([label, value], index) => {
    const x = MARGIN + index * contentWidth / facts.length;
    doc.setTextColor(220, 232, 248).setFontSize(8).text(label, x, bannerHeight - 35);
    doc.setTextColor(255, 255, 255).setFontSize(12).text(value, x, bannerHeight - 18);
  });
  return bannerHeight + 23;
}

function addFooters(doc, company, isDemoData) {
  const pageCount = doc.getNumberOfPages();
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    if (page > 1) {
      doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor(...BLUE);
      doc.text(`${company.ticker}  /  VALUATION TEAR SHEET${isDemoData ? '  /  DEMO DATA' : ''}`, MARGIN, 25);
    }
    doc.setDrawColor(217, 226, 238).line(MARGIN, height - 33, width - MARGIN, height - 33);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...SLATE);
    doc.text('For informational purposes only. Not investment advice.', MARGIN, height - 20);
    doc.text(`${page} / ${pageCount}`, width - MARGIN, height - 20, { align: 'right' });
  }
}

export function buildValuationPdf({ companyData, dcfResults, sensitivityData, comps = [], aiInsight = '', aiInsightLabel = null, isDemoData = false, dataWarnings = [] }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
  doc.setProperties({ title: `${companyData.ticker} | Valuation Tear Sheet` });
  const height = doc.internal.pageSize.getHeight();
  const contentWidth = doc.internal.pageSize.getWidth() - MARGIN * 2;
  let y = addHeader(doc, companyData, isDemoData);

  const section = (title, minSpace = 67) => {
    if (y + minSpace > height - 42) {
      doc.addPage();
      y = MARGIN;
    }
    doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(...NAVY);
    doc.text(title, MARGIN, y);
    y += 7;
  };

  const table = (head, body, { textCols = 1, highlightRows = [], fontSize = 8.5 } = {}) => {
    autoTable(doc, {
      startY: y,
      margin: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: 43 },
      head: [head],
      body,
      theme: 'striped',
      styles: { fontSize, cellPadding: 3, textColor: NAVY },
      headStyles: { fillColor: BLUE, textColor: 255 },
      alternateRowStyles: { fillColor: LIGHT },
      rowPageBreak: 'avoid',
      didParseCell: ({ cell, column, row, section: cellSection }) => {
        if (column.index >= textCols) cell.styles.halign = 'right';
        if (cellSection === 'body' && highlightRows.includes(row.index)) {
          cell.styles.fontStyle = 'bold';
          cell.styles.fillColor = [222, 235, 250];
        }
      }
    });
    y = doc.lastAutoTable.finalY + 16;
  };

  const paragraph = (text) => {
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...SLATE);
    doc.splitTextToSize(text, contentWidth).forEach((line) => {
      if (y + 11 > height - 42) {
        doc.addPage();
        y = MARGIN;
      }
      doc.text(line, MARGIN, y + 5);
      y += 11;
    });
    y += 12;
  };

  if (dataWarnings.length > 0) {
    section('Partial Financial Statements');
    paragraph(dataWarnings.join('\n'));
  }

  section('Executive Valuation Summary');
  if (dcfResults) {
    const { assumptions, fullProjections } = dcfResults;
    const bridgeRows = VALUATION_ROWS.slice(3);
    table(['Valuation Metric', 'Exit Multiple', 'Perpetuity Growth'], [
      ...bridgeRows.map(([label, exitKey, growthKey], index) => {
        const format = index === bridgeRows.length - 1 ? price : number;
        return [label, format(valuationValue(dcfResults, exitKey)), format(valuationValue(dcfResults, growthKey))];
      }),
      ['Implied Upside / (Downside)',
        percent(getUpside(dcfResults.npvPerShareExitMultiple, companyData.currentPrice) * 100),
        percent(getUpside(dcfResults.npvPerSharePerpetuity, companyData.currentPrice) * 100)]
    ], { highlightRows: [bridgeRows.length - 2, bridgeRows.length - 1] });

    section('DCF Assumptions');
    table(['WACC', 'Terminal Growth', 'Exit Multiple', 'Horizon', 'Discounting', 'Model Shares (M)'], [[
      percent(assumptions.wacc), percent(assumptions.terminalGrowth), multiple(assumptions.exitMultiple),
      `${assumptions.horizon} years`, assumptions.midYearConvention ? 'Mid-Year' : 'Year-End', number(assumptions.sharesOutstanding)
    ]], { textCols: 0 });

    for (let start = 0; start < fullProjections.length; start += 5) {
      const projections = fullProjections.slice(start, start + 5);
      const years = projections.map(({ year }) => String(year));
      section(`Projected Financials ($M) | ${years[0]}–${years[years.length - 1]}`);
      table(['Metric', ...years], [
        ...DRIVER_ROWS.map(([label, key]) => [label, ...assumptions[key].slice(start, start + 5).map(percent)]),
        ...PROJECTION_ROWS.map(([label, key]) => [label, ...projections.map((projection) => number(projection[key]))]),
        ['PV of FCF', ...projections.map(({ pv }) => number(pv))]
      ], { highlightRows: [DRIVER_ROWS.length + PROJECTION_ROWS.length - 1, DRIVER_ROWS.length + PROJECTION_ROWS.length] });
    }

    section('Sensitivity | Implied Price Per Share');
    const { rowValues, colValues, matrix } = sensitivityData ?? generateSensitivityGrid(companyData, assumptions);
    table(['WACC / Growth', ...colValues.map(percent)], rowValues.map((wacc, index) => [
      percent(wacc), ...matrix[index].map(price)
    ]));
    y -= 12;
    paragraph('Each perpetuity scenario re-discounts forecast cash flows and recalculates terminal FCF at its own growth rate. N/A indicates an unavailable valuation.');
  } else {
    paragraph('DCF valuation unavailable.');
  }

  if (comps.length > 0) {
    section('Comparable Companies ($M)');
    const { rows, summary, notes } = getComparables(companyData, comps);
    const formatMetric = (key, value) =>
      key === 'revenueGrowth' || key === 'ebitdaMargin' ? percent(value) : multiple(value >= 0 ? value : null);
    table(['Company', 'Ticker', 'Mkt Cap', 'EV', 'Revenue', 'EBITDA', ...COMPS_METRICS.map(([, label]) => label)], [
      ...rows.map((comp) => [
        comp.name, comp.ticker, number(comp.marketCap),
        number(comp.enterpriseValue) + (comp.evEstimated && Number.isFinite(comp.enterpriseValue) ? '*' : ''),
        number(comp.revenue), number(comp.ebitda), ...COMPS_METRICS.map(([key]) => formatMetric(key, comp[key]))
      ]),
      ...COMPS_SUMMARY_ROWS.map(([key, label]) => [
        `${label} (Peers)`, '', '', '', '', '', ...COMPS_METRICS.map(([metric]) => formatMetric(metric, summary[metric][key]))
      ])
    ], { textCols: 2, highlightRows: [0, rows.length + 1], fontSize: 7.5 });
    y -= 12;
    paragraph(['Statistics use peers only.', ...notes].join(' '));
  }

  const commentary = typeof aiInsight === 'string' ? aiInsight.trim() : '';
  if (commentary) {
    section(aiInsightLabel || 'AI-Generated Commentary');
    paragraph(commentary);
  }

  addFooters(doc, companyData, isDemoData);
  return doc;
}

export function exportValuationPdf(params) {
  buildValuationPdf(params).save(`${params.companyData.ticker}_Valuation_Tear_Sheet.pdf`);
}
