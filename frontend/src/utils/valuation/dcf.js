export const DEFAULT_DCF_ASSUMPTIONS = {
  wacc: 10,
  terminalGrowth: 2.5,
  exitMultiple: 12,
  horizon: 5,
  midYearConvention: false,
  revenueGrowth: [8, 7, 6, 5, 4],
  sharesOutstanding: 100
};

const finiteOrNull = (value) => Number.isFinite(value) ? value : null;
const latestFinancials = (company) => company?.financials?.[company.financials.length - 1];
const ratio = (numerator, denominator, fallback = 0) =>
  Number.isFinite(numerator) && Number.isFinite(denominator) && denominator !== 0
    ? numerator / denominator * 100 : fallback;

export const calculateAverageGrowth = (financials) => {
  if (financials.length < 2) return 5;
  const growthRates = [];
  for (let i = 1; i < financials.length; i++) {
    const growth = (financials[i].revenue / financials[i - 1].revenue - 1) * 100;
    growthRates.push(growth);
  }
  return growthRates.reduce((a, b) => a + b, 0) / growthRates.length;
};

export const buildFallbackDcfAssumptions = (company) => {
  const historicalGrowth = calculateAverageGrowth(company.financials);
  const growth = Number.isFinite(historicalGrowth) ? historicalGrowth : 5;
  return {
    ...DEFAULT_DCF_ASSUMPTIONS,
    revenueGrowth: [0.8, 0.7, 0.6, 0.5, 0.4].map((factor) => Math.max(growth * factor, 3)),
    sharesOutstanding: company.sharesOutstanding
  };
};

function operatingNwc(latest) {
  if (Number.isFinite(latest.operatingNwc)) return { balance: latest.operatingNwc, usesReportedNwc: false };
  const assets = latest.totalCurrentAssets ?? latest.currentAssets;
  const liabilities = latest.totalCurrentLiabilities ?? latest.currentLiabilities;
  const cash = latest.cashAndEquivalents ?? latest.cashAndCashEquivalents;
  const debt = latest.shortTermDebt ?? latest.currentDebt;
  if ([assets, liabilities, cash, debt].every(Number.isFinite)) {
    return { balance: assets - cash - (finiteOrNull(latest.shortTermInvestments) ?? 0) - (liabilities - debt), usesReportedNwc: false };
  }
  return { balance: latest.nwc, usesReportedNwc: true };
}

export function resizeAssumptionsForHorizon(assumptions = {}, horizon = assumptions.horizon, companyData) {
  const latest = latestFinancials(companyData) ?? {};
  const previous = companyData?.financials?.[companyData.financials.length - 2];
  const revenue = latest.revenue;
  const historicalTaxRate = finiteOrNull(latest.taxRate) ?? ratio(latest.incomeTaxExpense, latest.incomeBeforeTax, 25);
  const defaults = {
    revenueGrowth: finiteOrNull(latest.revenueGrowth) ?? (ratio(revenue, previous?.revenue, 105) - 100),
    ebitdaMargin: ratio(latest.ebitda, revenue),
    taxRate: historicalTaxRate >= 0 && historicalTaxRate <= 50 ? historicalTaxRate : 25,
    capexRate: ratio(latest.capex, revenue),
    daRate: ratio(latest.depAmort, revenue),
    nwcRate: ratio(operatingNwc(latest).balance, revenue)
  };
  const years = horizon === 10 ? 10 : 5;
  const drivers = Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [
    key, Array.from({ length: years }, (_, i) => finiteOrNull(assumptions[key]?.[i]) ?? fallback)
  ]));
  return { ...assumptions, ...drivers, horizon: years };
}

function modelAssumptions(company, assumptions) {
  const resized = resizeAssumptionsForHorizon(assumptions, assumptions.horizon, company);
  const { wacc, terminalGrowth, exitMultiple, midYearConvention } = DEFAULT_DCF_ASSUMPTIONS;
  return {
    wacc, terminalGrowth, exitMultiple, midYearConvention,
    sharesOutstanding: company?.sharesOutstanding,
    ...resized,
    totalDebt: resized.totalDebt ?? company?.totalDebt ?? 0,
    cashAndEquivalents: resized.cashAndEquivalents ?? company?.cashAndEquivalents ?? company?.cashAndCashEquivalents ?? 0,
    preferredStock: resized.preferredStock ?? company?.preferredStock ?? 0,
    minorityInterest: resized.minorityInterest ?? company?.minorityInterest ?? 0
  };
}

function projectYear(previousRevenue, previousNwcBalance, growth, grossMargin, assumptions, index, year) {
  const revenue = previousRevenue * (1 + growth / 100);
  const grossProfit = revenue * grossMargin;
  const ebitda = revenue * assumptions.ebitdaMargin[index] / 100;
  const da = revenue * assumptions.daRate[index] / 100;
  const ebit = ebitda - da;
  const tax = ebit * assumptions.taxRate[index] / 100;
  const nopat = ebit - tax;
  const capex = revenue * assumptions.capexRate[index] / 100;
  const nwcBalance = revenue * assumptions.nwcRate[index] / 100;
  const nwcChange = nwcBalance - previousNwcBalance;
  return {
    year, revenue, cogs: revenue - grossProfit, grossProfit, opex: grossProfit - ebitda, ebitda,
    da, ebit, tax, nopat, capex, nwcBalance, nwcChange, fcf: nopat + da - capex - nwcChange
  };
}

function discountForecast(forecast, wacc, midYearConvention) {
  return forecast.map(({ year, fcf }, index) => {
    const discountPeriod = index + (midYearConvention ? 0.5 : 1);
    const discountFactor = Number.isFinite(wacc) && wacc > -100
      ? finiteOrNull((1 + wacc / 100) ** -discountPeriod) : null;
    return { year, fcf, discountPeriod, discountFactor, pv: discountFactor === null ? null : finiteOrNull(fcf * discountFactor) };
  });
}

function valueForecast(forecast, grossMargin, assumptions) {
  const { wacc, terminalGrowth, exitMultiple, horizon, midYearConvention, sharesOutstanding,
    totalDebt, cashAndEquivalents, preferredStock, minorityInterest } = assumptions;
  const validationErrors = [];
  const validDiscount = Number.isFinite(wacc) && wacc > -100;
  const validGrowth = Number.isFinite(terminalGrowth);
  const validPerpetuity = validDiscount && validGrowth && wacc > terminalGrowth;
  if (!validPerpetuity) validationErrors.push('Perpetuity value requires a finite WACC greater than terminal growth and above -100%.');
  const validShares = Number.isFinite(sharesOutstanding) && sharesOutstanding > 0;
  if (!validShares) validationErrors.push('Shares outstanding must be positive to calculate fair value per share.');

  const projections = discountForecast(forecast, wacc, midYearConvention);
  const pvForecast = projections.every((row) => row.pv !== null)
    ? finiteOrNull(projections.reduce((sum, row) => sum + row.pv, 0)) : null;
  const last = forecast[horizon - 1];
  const terminalProjection = validGrowth
    ? projectYear(last.revenue, last.nwcBalance, terminalGrowth, grossMargin, assumptions, horizon - 1, last.year + 1) : null;
  const tvExitMultiple = terminalProjection && finiteOrNull(terminalProjection.ebitda * exitMultiple);
  const tvPerpetuity = validPerpetuity ? finiteOrNull(terminalProjection.fcf / ((wacc - terminalGrowth) / 100)) : null;
  const presentValue = (tv, period) => validDiscount && tv !== null
    ? finiteOrNull(tv / (1 + wacc / 100) ** period) : null;
  const pvTVExitMultiple = presentValue(tvExitMultiple, horizon);
  const pvTVPerpetuity = presentValue(tvPerpetuity, horizon - (midYearConvention ? 0.5 : 0));
  const enterpriseValue = (pvTV) => pvForecast !== null && pvTV !== null ? finiteOrNull(pvForecast + pvTV) : null;
  const evExitMultiple = enterpriseValue(pvTVExitMultiple);
  const evPerpetuity = enterpriseValue(pvTVPerpetuity);
  const netDebt = finiteOrNull(totalDebt - cashAndEquivalents);
  const equityValue = (ev) => ev !== null && netDebt !== null
    ? finiteOrNull(ev - netDebt - preferredStock - minorityInterest) : null;
  const equityValueExitMultiple = equityValue(evExitMultiple);
  const equityValuePerpetuity = equityValue(evPerpetuity);
  const perShare = (equity) => validShares && equity !== null ? finiteOrNull(equity / sharesOutstanding) : null;

  return {
    projections,
    fullProjections: forecast.map((row, i) => ({ ...row, ...projections[i] })),
    terminalProjection, pvForecast, tvExitMultiple, pvTVExitMultiple, tvPerpetuity, pvTVPerpetuity,
    evExitMultiple, evPerpetuity, equityValueExitMultiple, equityValuePerpetuity,
    npvPerShareExitMultiple: perShare(equityValueExitMultiple),
    npvPerSharePerpetuity: perShare(equityValuePerpetuity),
    bridge: { totalDebt, cashAndEquivalents, preferredStock, minorityInterest, netDebt, equityValueExitMultiple, equityValuePerpetuity },
    validationErrors
  };
}

export function calculateDCF(companyData, dcfAssumptions = {}) {
  const latest = latestFinancials(companyData);
  if (!latest) return null;
  const assumptions = modelAssumptions(companyData, dcfAssumptions);
  const grossMargin = ratio(latest.grossProfit, latest.revenue) / 100;
  let revenue = latest.revenue;
  const { balance, usesReportedNwc } = operatingNwc(latest);
  const openingNwcBalance = finiteOrNull(balance) ?? 0;
  let nwcBalance = openingNwcBalance;
  const forecast = assumptions.revenueGrowth.map((growth, i) => {
    const projection = projectYear(revenue, nwcBalance, growth, grossMargin, assumptions, i, Number(latest.year) + i + 1);
    ({ revenue, nwcBalance } = projection);
    return projection;
  });
  return { ...valueForecast(forecast, grossMargin, assumptions), assumptions, grossMargin, openingNwcBalance, usesReportedNwc };
}

export const DEFAULT_CAPM_INPUTS = {
  riskFreeRate: 4.25, beta: 1, equityRiskPremium: 5.5, costOfDebt: 5.5,
  taxRate: 25, equityWeight: 80, debtWeight: 20
};

export function calculateCapmWacc(inputs = {}) {
  const { riskFreeRate, beta, equityRiskPremium, costOfDebt, taxRate, equityWeight, debtWeight } = {
    ...DEFAULT_CAPM_INPUTS, ...inputs
  };
  const costOfEquity = finiteOrNull(riskFreeRate + beta * equityRiskPremium);
  const afterTaxCostOfDebt = finiteOrNull(costOfDebt * (1 - taxRate / 100));
  const total = equityWeight + debtWeight;
  const validWeights = Number.isFinite(total) && total > 0 && equityWeight >= 0 && debtWeight >= 0;
  const equity = validWeights ? equityWeight / total * 100 : null;
  const debt = validWeights ? debtWeight / total * 100 : null;
  const wacc = validWeights && costOfEquity !== null && afterTaxCostOfDebt !== null
    ? finiteOrNull((costOfEquity * equity + afterTaxCostOfDebt * debt) / 100) : null;
  return { costOfEquity, afterTaxCostOfDebt, wacc, equityWeight: equity, debtWeight: debt };
}

export function buildDefaultScenarios(baseAssumptions = {}, companyData = {}) {
  const base = modelAssumptions(companyData, baseAssumptions);
  const shifted = (growth, margin, wacc, multiple) => ({
    ...base,
    revenueGrowth: base.revenueGrowth.map((value) => value + growth),
    ebitdaMargin: base.ebitdaMargin.map((value) => value + margin),
    wacc: base.wacc + wacc,
    exitMultiple: Math.max(0, base.exitMultiple + multiple)
  });
  return {
    bear: { probability: 25, assumptions: shifted(-2, -1.5, 1, -1.5) },
    base: { probability: 50, assumptions: base },
    bull: { probability: 25, assumptions: shifted(2, 1.5, -0.75, 1.5) }
  };
}

export function calculateScenarioSummary(companyData, scenarios = {}) {
  const results = Object.fromEntries(Object.entries(scenarios).map(([key, scenario]) => [
    key, { ...scenario, dcfResults: calculateDCF(companyData, scenario.assumptions) }
  ]));
  const weighted = Object.values(results).filter(({ probability }) => Number.isFinite(probability) && probability > 0);
  const total = weighted.reduce((sum, { probability }) => sum + probability, 0);
  const expectedValue = (field) => total > 0 && weighted.every(({ dcfResults }) => Number.isFinite(dcfResults?.[field]))
    ? weighted.reduce((sum, { probability, dcfResults }) => sum + probability / total * dcfResults[field], 0)
    : null;
  return {
    scenarios: results,
    weightedFairValueExitMultiple: expectedValue('npvPerShareExitMultiple'),
    weightedFairValuePerpetuity: expectedValue('npvPerSharePerpetuity')
  };
}

const priceField = (method) => method === 'exitMultiple' ? 'npvPerShareExitMultiple' : 'npvPerSharePerpetuity';

export function solveReverseDcf(companyData, dcfAssumptions = {}, { method = 'perpetuity', targetPrice = companyData?.currentPrice } = {}) {
  const failure = (error) => ({ impliedGrowthRate: null, converged: false, targetPrice: finiteOrNull(targetPrice), calculatedPrice: null, error });
  if (!Number.isFinite(targetPrice) || targetPrice <= 0) return failure('A positive market price is required.');
  if (!latestFinancials(companyData)) return failure('Financial history is required.');
  if (method !== 'perpetuity' && method !== 'exitMultiple') return failure('Unsupported valuation method.');
  const assumptions = modelAssumptions(companyData, dcfAssumptions);
  const priceAt = (growth) => calculateDCF(companyData, {
    ...assumptions, revenueGrowth: Array(assumptions.horizon).fill(growth)
  })[priceField(method)];
  const solved = (impliedGrowthRate, calculatedPrice) => ({
    impliedGrowthRate, converged: true, targetPrice, calculatedPrice, error: null
  });
  const tolerance = Math.max(1e-8, targetPrice * 1e-8);
  const step = 5;
  let previousPrice = null;
  let hasPrice = false;
  let bracket;
  for (let growth = -30; growth <= 80; growth += step) {
    const price = priceAt(growth);
    if (price !== null) {
      hasPrice = true;
      if (Math.abs(price - targetPrice) <= tolerance) return solved(growth, price);
      if (previousPrice !== null && (previousPrice < targetPrice) !== (price < targetPrice)) {
        bracket = { low: growth - step, high: growth, lowIsBelow: previousPrice < targetPrice };
        break;
      }
    }
    previousPrice = price;
  }
  if (!hasPrice) {
    const { validationErrors } = calculateDCF(companyData, assumptions);
    return failure(validationErrors[0] ?? 'The valuation is unavailable with these assumptions.');
  }
  if (!bracket) return failure('The target price is not bracketed by growth rates from -30% to 80%.');
  let { low, high } = bracket;
  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    const price = priceAt(mid);
    if (price === null) break;
    if (Math.abs(price - targetPrice) <= tolerance) return solved(mid, price);
    if ((price < targetPrice) === bracket.lowIsBelow) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return failure('The reverse DCF did not converge.');
}

function sensitivityGrid(results, assumptions, mode) {
  if (!results) return { rowValues: [], colValues: [], matrix: [] };
  const exit = mode === 'exitMultiple';
  const columnKey = exit ? 'exitMultiple' : 'terminalGrowth';
  const center = assumptions[columnKey];
  const axis = (value, offsets) => offsets.map((offset) => Number.isFinite(value) ? value + offset : null);
  const rowValues = axis(assumptions.wacc, [-2, -1, 0, 1, 2]);
  const colValues = axis(center, exit ? [-2, -1, 0, 1, 2] : [-1, -0.5, 0, 0.5, 1]);
  const matrix = rowValues.map((wacc) => colValues.map((value) =>
    wacc === null || value === null || (exit && value < 0)
      ? null : valueForecast(results.fullProjections, results.grossMargin, { ...assumptions, wacc, [columnKey]: value })[priceField(mode)]
  ));
  return { rowValues, colValues, matrix };
}

export function generateSensitivity(dcfResults, dcfAssumptions, companyData) {
  if (!dcfResults) return [];
  if (companyData) return generateSensitivityGrid(companyData, dcfAssumptions).matrix;
  const { wacc, terminalGrowth } = dcfAssumptions ?? dcfResults.assumptions;
  return sensitivityGrid(dcfResults, { ...dcfResults.assumptions, wacc, terminalGrowth }, 'perpetuity').matrix;
}

export function generateSensitivityGrid(companyData, dcfAssumptions, mode = 'perpetuity') {
  const results = calculateDCF(companyData, dcfAssumptions);
  return sensitivityGrid(results, results?.assumptions, mode);
}
