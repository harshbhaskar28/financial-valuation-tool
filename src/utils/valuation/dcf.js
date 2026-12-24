export const calculateAverageGrowth = (financials) => {
  if (financials.length < 2) return 5;
  const growthRates = [];
  for (let i = 1; i < financials.length; i++) {
    const growth = (financials[i].revenue / financials[i - 1].revenue - 1) * 100;
    growthRates.push(growth);
  }
  return growthRates.reduce((a, b) => a + b, 0) / growthRates.length;
};

export const calculateDCF = (companyData, dcfAssumptions) => {
  if (!companyData?.financials?.length) return null;

  const latestYear = companyData.financials[companyData.financials.length - 1];
  const projections = [];
  const fullProjections = [];

  let currentRevenue = latestYear.revenue;

  // Calculate historical margins for projection
  const grossMargin = latestYear.grossProfit / latestYear.revenue;
  const opexMargin = latestYear.opex / latestYear.revenue;
  const ebitdaMargin = latestYear.ebitda / latestYear.revenue;
  const capexRate = latestYear.capex / latestYear.revenue;
  const nwcRate = latestYear.nwc / latestYear.revenue;
  const daRate = latestYear.depAmort / latestYear.revenue;
  const taxRate = 0.25; // Assumed corporate tax rate

  // Project 5 years with full P&L
  for (let i = 0; i < 5; i++) {
    currentRevenue = currentRevenue * (1 + dcfAssumptions.revenueGrowth[i] / 100);
    const cogs = currentRevenue * (1 - grossMargin);
    const grossProfit = currentRevenue * grossMargin;
    const opex = currentRevenue * opexMargin;
    const ebitda = currentRevenue * ebitdaMargin;
    const da = currentRevenue * daRate;
    const ebit = ebitda - da;
    const tax = ebit * taxRate;
    const nopat = ebit - tax;
    const capex = currentRevenue * capexRate;
    const nwcChange = currentRevenue * nwcRate * (dcfAssumptions.revenueGrowth[i] / 100);
    const fcf = nopat + da - capex - nwcChange;

    const pv = fcf / Math.pow(1 + dcfAssumptions.wacc / 100, i + 1);

    projections.push({
      year: latestYear.year + i + 1,
      fcf: fcf,
      pv: pv
    });

    fullProjections.push({
      year: latestYear.year + i + 1,
      revenue: currentRevenue,
      cogs: cogs,
      grossProfit: grossProfit,
      opex: opex,
      ebitda: ebitda,
      da: da,
      ebit: ebit,
      tax: tax,
      nopat: nopat,
      capex: capex,
      nwcChange: nwcChange,
      fcf: fcf
    });
  }

  const pvForecast = projections.reduce((sum, p) => sum + p.pv, 0);

  // Terminal year calculations
  const terminalRevenue = currentRevenue * (1 + dcfAssumptions.terminalGrowth / 100);
  const terminalEBITDA = terminalRevenue * ebitdaMargin;
  const terminalDA = terminalRevenue * daRate;
  const terminalEBIT = terminalEBITDA - terminalDA;
  const terminalTax = terminalEBIT * taxRate;
  const terminalNOPAT = terminalEBIT - terminalTax;
  const terminalCapex = terminalRevenue * capexRate;
  const terminalNWC = terminalRevenue * nwcRate * (dcfAssumptions.terminalGrowth / 100);
  const terminalFCF = terminalNOPAT + terminalDA - terminalCapex - terminalNWC;

  // Terminal value - Exit multiple method
  const tvExitMultiple = terminalEBITDA * dcfAssumptions.exitMultiple;
  const pvTVExitMultiple = tvExitMultiple / Math.pow(1 + dcfAssumptions.wacc / 100, 5);

  // Terminal value - Perpetuity growth method
  const tvPerpetuity = terminalFCF / ((dcfAssumptions.wacc - dcfAssumptions.terminalGrowth) / 100);
  const pvTVPerpetuity = tvPerpetuity / Math.pow(1 + dcfAssumptions.wacc / 100, 5);

  // Enterprise and equity value
  const evExitMultiple = pvForecast + pvTVExitMultiple;
  const evPerpetuity = pvForecast + pvTVPerpetuity;

  return {
    projections,
    fullProjections,
    terminalProjection: {
      revenue: terminalRevenue,
      cogs: terminalRevenue * (1 - grossMargin),
      grossProfit: terminalRevenue * grossMargin,
      opex: terminalRevenue * opexMargin,
      ebitda: terminalEBITDA,
      da: terminalDA,
      ebit: terminalEBIT,
      tax: terminalTax,
      nopat: terminalNOPAT,
      capex: terminalCapex,
      nwcChange: terminalNWC,
      fcf: terminalFCF
    },
    pvForecast,
    tvExitMultiple,
    pvTVExitMultiple,
    tvPerpetuity,
    pvTVPerpetuity,
    evExitMultiple,
    evPerpetuity,
    npvPerShareExitMultiple: evExitMultiple / dcfAssumptions.sharesOutstanding,
    npvPerSharePerpetuity: evPerpetuity / dcfAssumptions.sharesOutstanding
  };
};

export const generateSensitivity = (dcfResults, dcfAssumptions) => {
  if (!dcfResults) return [];

  const waccRange = [8, 9, 10, 11, 12];
  const growthRange = [1.5, 2.0, 2.5, 3.0, 3.5];

  return waccRange.map(wacc => {
    return growthRange.map(growth => {
      const finalFCF = dcfResults.terminalProjection.fcf;
      const tv = finalFCF / ((wacc - growth) / 100);
      const pvTV = tv / Math.pow(1 + wacc / 100, 5);
      const ev = dcfResults.pvForecast + pvTV;
      return ev / dcfAssumptions.sharesOutstanding;
    });
  });
};
