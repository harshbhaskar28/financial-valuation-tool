export const exportValuationCsv = (companyData, dcfResults) => {
  if (!companyData || !dcfResults) return;

  let csv = `${companyData.name} - Financial Analysis & Valuation\n\n`;

  // Historical Financials
  csv += 'HISTORICAL FINANCIALS ($M)\n';
  csv += 'Year,Revenue,COGS,Gross Profit,OpEx,EBITDA,CapEx,FCF\n';
  companyData.financials.forEach(f => {
    csv += `${f.year},${f.revenue.toFixed(1)},${f.cogs.toFixed(1)},${f.grossProfit.toFixed(1)},${f.opex.toFixed(1)},${f.ebitda.toFixed(1)},${f.capex.toFixed(1)},${f.fcf.toFixed(1)}\n`;
  });

  // DCF Projections
  csv += '\nDCF PROJECTIONS\n';
  csv += 'Year,Projected FCF,Present Value\n';
  dcfResults.projections.forEach(p => {
    csv += `${p.year},${p.fcf.toFixed(1)},${p.pv.toFixed(1)}\n`;
  });

  // Valuation Summary
  csv += '\nVALUATION SUMMARY\n';
  csv += `PV of Forecast Cash Flows,${dcfResults.pvForecast.toFixed(1)}\n`;
  csv += `Terminal Value (Exit Multiple),${dcfResults.tvExitMultiple.toFixed(1)}\n`;
  csv += `PV of Terminal Value (Exit Multiple),${dcfResults.pvTVExitMultiple.toFixed(1)}\n`;
  csv += `Enterprise Value (Exit Multiple),${dcfResults.evExitMultiple.toFixed(1)}\n`;
  csv += `NPV per Share (Exit Multiple),${dcfResults.npvPerShareExitMultiple?.toFixed(2) ?? ''}\n`;
  csv += `\nTerminal Value (Perpetuity),${dcfResults.tvPerpetuity.toFixed(1)}\n`;
  csv += `PV of Terminal Value (Perpetuity),${dcfResults.pvTVPerpetuity.toFixed(1)}\n`;
  csv += `Enterprise Value (Perpetuity),${dcfResults.evPerpetuity.toFixed(1)}\n`;
  csv += `NPV per Share (Perpetuity),${dcfResults.npvPerSharePerpetuity?.toFixed(2) ?? ''}\n`;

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
