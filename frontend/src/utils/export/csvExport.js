const formatDcfValue = (value, precision = 1) => Number.isFinite(value) ? value.toFixed(precision) : 'N/A';

export const exportValuationCsv = (companyData, dcfResults) => {
  if (!companyData || !dcfResults) return;

  let csv = `${companyData.name} - Financial Analysis & Valuation\n\n`;

  // Historical Financials
  const currency = companyData.statements ? companyData.statements.currency : 'USD';
  const units = currency === 'USD' ? '$M' : currency ? `${currency} M` : 'M';
  csv += `HISTORICAL FINANCIALS (${units})\n`;
  csv += 'Year,Revenue,COGS,Gross Profit,OpEx,EBITDA,CapEx,FCF\n';
  companyData.financials.forEach(f => {
    csv += [f.year, ...[f.revenue, f.cogs, f.grossProfit, f.opex, f.ebitda, f.capex, f.fcf]
      .map(value => Number.isFinite(value) ? value.toFixed(1) : '')].join(',') + '\n';
  });

  // DCF Projections
  csv += '\nDCF PROJECTIONS\n';
  csv += 'Year,Projected FCF,Present Value\n';
  dcfResults.projections.forEach(p => {
    csv += `${p.year},${formatDcfValue(p.fcf)},${formatDcfValue(p.pv)}\n`;
  });

  // Valuation Summary
  csv += '\nVALUATION SUMMARY\n';
  csv += `PV of Forecast Cash Flows,${formatDcfValue(dcfResults.pvForecast)}\n`;
  csv += `Terminal Value (Exit Multiple),${formatDcfValue(dcfResults.tvExitMultiple)}\n`;
  csv += `PV of Terminal Value (Exit Multiple),${formatDcfValue(dcfResults.pvTVExitMultiple)}\n`;
  csv += `Enterprise Value (Exit Multiple),${formatDcfValue(dcfResults.evExitMultiple)}\n`;
  csv += `NPV per Share (Exit Multiple),${formatDcfValue(dcfResults.npvPerShareExitMultiple, 2)}\n`;
  csv += `\nTerminal Value (Perpetuity),${formatDcfValue(dcfResults.tvPerpetuity)}\n`;
  csv += `PV of Terminal Value (Perpetuity),${formatDcfValue(dcfResults.pvTVPerpetuity)}\n`;
  csv += `Enterprise Value (Perpetuity),${formatDcfValue(dcfResults.evPerpetuity)}\n`;
  csv += `NPV per Share (Perpetuity),${formatDcfValue(dcfResults.npvPerSharePerpetuity, 2)}\n`;

  // Create download
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${companyData.ticker}_Valuation_Analysis.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
