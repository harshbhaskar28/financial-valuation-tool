import { buildFallbackDcfAssumptions } from '../utils/valuation/dcf';
import { calculateNetDebt, calculateTargetCompsRow } from '../utils/valuation/comps';
import { computeCommonSize, computeYoYGrowth } from '../utils/financials/ratios';
import { buildFallbackDriverCommentary, normalizeDriverCommentary } from '../utils/financials/driverSummary';
import {
  balanceSheetInputs, buildDemoStatements, latestBalanceSheetInputs,
  normalizeLegacyStatements, normalizeStatements, summarizeStatements, toMillions
} from './statements';

export const API_BASE_URL = (process.env.REACT_APP_API_URL || 'https://financial-valuation-backend-ebwf.onrender.com').replace(/\/+$/, '');

const normalizeTicker = (ticker) => ticker.trim().toUpperCase();
const asNumber = (value) => (typeof value === 'number' || (typeof value === 'string' && value.trim()))
  && Number.isFinite(Number(value)) ? Number(value) : null;
const inMillions = (value) => {
  const number = asNumber(value);
  return number === null ? null : number / 1000000;
};
const balanceValues = (balance) => ({
  totalDebt: inMillions(balance.totalDebt),
  cashAndCashEquivalents: inMillions(balance.cashAndCashEquivalents ?? balance.cashAndEquivalents ?? balance.cash)
});
const positiveNumber = (value) => asNumber(value) > 0 ? asNumber(value) : null;

const normalizeEstimateMetric = (metric) => ({
  avg: asNumber(metric?.avg),
  low: asNumber(metric?.low),
  high: asNumber(metric?.high),
  analystCount: asNumber(metric?.analystCount)
});

const normalizeEstimateYear = (year, period) => {
  if (year?.period !== period) return null;
  const eps = normalizeEstimateMetric(year.eps);
  const revenue = normalizeEstimateMetric(year.revenue);
  if ([...Object.values(eps), ...Object.values(revenue)].every((value) => value === null)) return null;
  return { period, endDate: typeof year.endDate === 'string' ? year.endDate : null, eps, revenue };
};

export const normalizeConsensus = (consensus, quoteCurrency) => {
  if (!consensus || (consensus.currency && quoteCurrency && consensus.currency !== quoteCurrency)) return null;
  const mean = positiveNumber(consensus.mean);
  const median = positiveNumber(consensus.median);
  const currentYear = normalizeEstimateYear(consensus.estimates?.currentYear, '0y');
  const nextYear = normalizeEstimateYear(consensus.estimates?.nextYear, '+1y');
  const estimates = currentYear || nextYear ? { currentYear, nextYear } : null;
  if (mean === null && median === null && !estimates) return null;
  return {
    mean,
    median,
    high: positiveNumber(consensus.high),
    low: positiveNumber(consensus.low),
    analystCount: positiveNumber(consensus.analystCount),
    source: consensus.source ?? null,
    asOf: consensus.asOf ?? null,
    recommendation: consensus.recommendation ?? null,
    estimates
  };
};
const statementForPeriod = (rows, income, index) => (rows.find((row) => income.date && row?.date === income.date)
  ?? (rows[index]?.date ? undefined : rows[index]) ?? {});

const PEER_GROUPS = [
  ['Consumer technology platforms', ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META']],
  ['Semiconductors', ['NVDA', 'AMD', 'AVGO', 'INTC', 'QCOM', 'TXN', 'MU']],
  ['Automakers', ['TSLA', 'GM', 'F', 'TM', 'RIVN']],
  ['Money-center banks', ['JPM', 'BAC', 'WFC', 'C', 'GS', 'MS']],
  ['Payments', ['V', 'MA', 'AXP', 'PYPL']],
  ['Pharmaceuticals', ['JNJ', 'LLY', 'MRK', 'PFE', 'ABBV', 'BMY']],
  ['Big-box retail', ['WMT', 'COST', 'TGT', 'DG', 'BJ']],
  ['Integrated energy', ['XOM', 'CVX', 'SHEL', 'BP', 'COP']]
];

export const buildDemoCompanyData = (ticker) => {
  const symbol = normalizeTicker(ticker);
  const data = {
    ticker: symbol,
    name: `${symbol} Corporation`,
    industry: 'Technology',
    sector: 'Technology',
    financials: [
      { year: 2020, revenue: 1000, cogs: 600, grossProfit: 400, opex: 200, ebitda: 200, capex: 50, nwc: 20, fcf: 130, rdExpense: 80, sgaExpense: 120, depAmort: 30, ebit: 170, netIncome: 114, dividendsPaid: 40, totalDebt: 1700, cashAndCashEquivalents: 980 },
      { year: 2021, revenue: 1100, cogs: 650, grossProfit: 450, opex: 210, ebitda: 240, capex: 55, nwc: 22, fcf: 163, rdExpense: 88, sgaExpense: 122, depAmort: 32, ebit: 208, netIncome: 141, dividendsPaid: 48, totalDebt: 1820, cashAndCashEquivalents: 1100 },
      { year: 2022, revenue: 1250, cogs: 730, grossProfit: 520, opex: 225, ebitda: 295, capex: 60, nwc: 25, fcf: 210, rdExpense: 95, sgaExpense: 130, depAmort: 35, ebit: 260, netIncome: 178, dividendsPaid: 55, totalDebt: 1940, cashAndCashEquivalents: 1250 },
      { year: 2023, revenue: 1400, cogs: 820, grossProfit: 580, opex: 240, ebitda: 340, capex: 65, nwc: 28, fcf: 247, rdExpense: 105, sgaExpense: 135, depAmort: 38, ebit: 302, netIncome: 208, dividendsPaid: 65, totalDebt: 2050, cashAndCashEquivalents: 1380 },
      { year: 2024, revenue: 1550, cogs: 900, grossProfit: 650, opex: 260, ebitda: 390, capex: 70, nwc: 30, fcf: 290, rdExpense: 115, sgaExpense: 145, depAmort: 40, ebit: 350, netIncome: 242, dividendsPaid: 75, totalDebt: 2000, cashAndCashEquivalents: 1500 }
    ],
    currentPrice: 150,
    sharesOutstanding: 100,
    marketCap: 15000,
    totalDebt: 2000,
    cashAndCashEquivalents: 1500,
    netDebt: 500,
    enterpriseValue: 15500,
    ebit: 350,
    netIncome: 242,
    dividendsPaid: 75,
    fiftyTwoWeekHigh: 175,
    fiftyTwoWeekLow: 120
  };
  const statements = buildDemoStatements(data.financials);
  return {
    ...data,
    currency: statements.currency,
    quoteCurrency: statements.currency,
    ...latestBalanceSheetInputs(statements),
    financials: data.financials.map((row, index) => ({ ...row, ...balanceSheetInputs(statements.annual[index]) })),
    statements
  };
};

export const buildDemoCompData = (ticker) => {
  const symbol = normalizeTicker(ticker);
  const variation = [...symbol].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % 19, 0);
  const revenue = 1200 + variation * 40;
  const ebitda = 240 + variation * 12;
  const totalDebt = 850 + variation * 23;
  const cashAndCashEquivalents = 350 + variation * 11;
  return { ...calculateTargetCompsRow({
    ticker: symbol,
    name: `${symbol} Corp`,
    marketCap: 7500 + variation * 730,
    totalDebt,
    cashAndCashEquivalents,
    financials: [
      { revenue: revenue / (1.04 + variation / 100) },
      { revenue, ebitda, ebit: ebitda - 35, netIncome: 135 + variation * 7, fcf: 150 + variation * 8 }
    ]
  }), totalDebt, cashAndCashEquivalents };
};

const requestJson = async (path, options) => {
  const response = await fetch(`${API_BASE_URL}/api/${path}`, options);
  if (!response.ok) {
    let payload;
    try {
      payload = await response.json();
    } catch {
      // Non-JSON error responses still have a useful HTTP status.
    }
    throw new Error(getApiErrorMessage(payload, `Request failed (HTTP ${response.status})`));
  }
  return response.json();
};

const getApiErrorMessage = (payload, fallback) => {
  const details = [payload?.message, payload?.error?.message, payload?.error]
    .find((value) => typeof value === 'string' && value.trim());
  const code = typeof payload?.code === 'string' && payload.code.trim();
  return code ? `${code}: ${details || fallback}` : details || fallback;
};

export const fetchDriverCommentary = async (company, periods) => {
  const fallback = { ...buildFallbackDriverCommentary(company, periods), provider: null, error: null };
  const symbol = normalizeTicker(company.ticker);
  if (!symbol || company.statements?.source === 'demo') return fallback;
  try {
    const data = await requestJson(`driver-commentary/${encodeURIComponent(symbol)}`);
    const commentary = normalizeDriverCommentary(data, fallback);
    if (commentary.source !== 'backend') return fallback;
    return {
      ...commentary,
      provider: data.provider ?? null,
      fallback: data.fallback === true,
      label: typeof data.label === 'string' ? data.label.trim() : null
    };
  } catch {
    return fallback;
  }
};

const fetchTickerData = async (endpoint, symbol) => {
  const data = await requestJson(`${endpoint}/${encodeURIComponent(symbol)}`);
  if (!Array.isArray(data) || !data.length || !data[0]) {
    throw new Error(`No ${endpoint} data found for ${symbol}`);
  }
  return data;
};

const fetchOptionalTickerData = (endpoint, symbol) => fetchTickerData(endpoint, symbol).catch(() => []);

export const fetchSuggestedPeers = async (ticker, limit = 6) => {
  const symbol = normalizeTicker(ticker);
  const size = Number.isFinite(limit) ? Math.min(10, Math.max(1, Math.trunc(limit))) : 6;
  try {
    const result = await requestJson(`peers/${encodeURIComponent(symbol)}?limit=${size}`);
    if (Array.isArray(result?.peers) && result.peers.length) return result;
  } catch {
    // The hosted API may not have the peers endpoint yet.
  }
  const canonical = symbol === 'GOOG' ? 'GOOGL' : symbol;
  const [group, symbols] = PEER_GROUPS.find(([, members]) => members.includes(canonical)) || [null, []];
  const peers = symbols.filter((peer) => peer !== canonical).slice(0, size).map((peer) => ({ symbol: peer, name: null }));
  return { ticker: symbol, source: 'fallback', group, peers };
};

const valuationIncome = (income, cashFlow) => ({
  ebit: inMillions(income.ebit ?? income.operatingIncome),
  netIncome: inMillions(income.netIncome),
  dividendsPaid: inMillions(cashFlow.dividendsPaid)
});

const fetchUnifiedCompany = async (symbol) => {
  const payload = await requestJson(`company/${encodeURIComponent(symbol)}`);
  if (!payload?.profile || !payload.quote || !Array.isArray(payload.financials?.annual) ||
      !Array.isArray(payload.financials.quarterly)) {
    throw new Error(`No company response found for ${symbol}`);
  }
  const { profile, quote, warnings } = payload;
  const statements = normalizeStatements(payload.financials);
  const price = Number.isFinite(quote.price) ? quote.price : null;
  const marketCap = toMillions(quote.marketCap);
  const financials = summarizeStatements(statements.annual);
  const { ebit, netIncome, dividendsPaid } = financials[financials.length - 1] ?? {};
  return {
    data: {
      ticker: symbol,
      name: profile.name || `${symbol} Corporation`,
      industry: profile.industry || 'Unclassified',
      sector: profile.sector || 'Unclassified',
      ...latestBalanceSheetInputs(statements),
      financials,
      statements,
      currency: statements.currency,
      currentPrice: price,
      quoteCurrency: quote.currency ?? null,
      beta: asNumber(quote.beta),
      consensus: normalizeConsensus(payload.analystConsensus, quote.currency),
      analystConsensusMeta: payload.analystConsensusMeta ?? null,
      sharesOutstanding: toMillions(quote.sharesOutstanding) ?? (marketCap !== null && price > 0 ? marketCap / price : null),
      marketCap,
      enterpriseValue: toMillions(quote.enterpriseValue),
      ebit,
      netIncome,
      dividendsPaid,
      fiftyTwoWeekHigh: asNumber(quote.fiftyTwoWeekHigh),
      fiftyTwoWeekLow: asNumber(quote.fiftyTwoWeekLow)
    },
    isDemo: false,
    error: null,
    warnings: Array.isArray(warnings) ? warnings : []
  };
};

const fetchLegacyCompany = async (symbol) => {
  try {
    const [incomeData, balanceData, cashFlowData, profileData] = await Promise.all([
      fetchTickerData('income-statement', symbol),
      fetchOptionalTickerData('balance-sheet', symbol),
      fetchOptionalTickerData('cash-flow', symbol),
      fetchOptionalTickerData('profile', symbol)
    ]);
    const [profile = {}] = profileData;
    const statements = normalizeLegacyStatements(incomeData, balanceData, cashFlowData, profile);
    const warnings = [];
    if (statements.missingStatements.includes('balanceSheet')) warnings.push('Balance sheet data was unavailable; working capital defaults to $0.');
    if (statements.missingStatements.includes('cashFlow')) warnings.push('Cash flow statement data was unavailable; CapEx and FCF default to $0.');
    if (!profileData.length) warnings.push('Company profile data was unavailable; market figures use illustrative defaults.');
    const marketCap = profileData.length ? inMillions(profile.mktCap) : 15000;
    const currentPrice = profileData.length ? asNumber(profile.price) : 150;
    const financials = summarizeStatements(statements.annual, true);
    const balance = latestBalanceSheetInputs(statements);
    const { ebit, netIncome, dividendsPaid } = financials[financials.length - 1];
    const netDebt = calculateNetDebt(balance);
    const companyInfo = {
      ticker: symbol,
      name: profile.companyName || `${symbol} Corporation`,
      industry: profile.industry || 'Technology',
      sector: profile.sector || 'Technology',
      ...balance,
      financials,
      statements,
      currency: statements.currency,
      quoteCurrency: profile.currency,
      beta: asNumber(profile.beta),
      currentPrice,
      sharesOutstanding: inMillions(profile.sharesOutstanding) ?? (marketCap !== null && currentPrice > 0 ? marketCap / currentPrice : null),
      marketCap,
      netDebt,
      enterpriseValue: marketCap === null ? null : marketCap + (netDebt ?? 0),
      evEstimated: netDebt === null,
      ebit,
      netIncome,
      dividendsPaid,
      fiftyTwoWeekHigh: asNumber(profile.fiftyTwoWeekHigh),
      fiftyTwoWeekLow: asNumber(profile.fiftyTwoWeekLow)
    };

    return { data: companyInfo, isDemo: false, error: null, warnings };
  } catch (error) {
    return { data: buildDemoCompanyData(symbol), isDemo: true, error: error.message, warnings: [] };
  }
};

export const fetchCompanyFinancials = async (ticker) => {
  const symbol = normalizeTicker(ticker);
  try {
    return await fetchUnifiedCompany(symbol);
  } catch {
    return fetchLegacyCompany(symbol);
  }
};

export const fetchComparableCompany = async (ticker) => {
  const symbol = normalizeTicker(ticker);
  try {
    const [income, balance, cashFlow, [profile]] = await Promise.all([
      fetchTickerData('income-statement', symbol),
      fetchOptionalTickerData('balance-sheet', symbol),
      fetchOptionalTickerData('cash-flow', symbol),
      fetchTickerData('profile', symbol)
    ]);
    const [latest, prior] = income;
    const cf = statementForPeriod(cashFlow, latest, 0);
    const { totalDebt, cashAndCashEquivalents } = balanceValues(statementForPeriod(balance, latest, 0));
    const comp = calculateTargetCompsRow({
      ticker: symbol,
      name: profile.companyName || symbol,
      marketCap: inMillions(profile.mktCap),
      totalDebt,
      cashAndCashEquivalents,
      financials: [
        { revenue: inMillions(prior?.revenue) },
        { revenue: inMillions(latest.revenue), ebitda: inMillions(latest.ebitda), fcf: inMillions(cf.freeCashFlow), ...valuationIncome(latest, cf) }
      ]
    });

    return { data: { ...comp, totalDebt, cashAndCashEquivalents }, isDemo: false, error: null };
  } catch (error) {
    return { data: buildDemoCompData(symbol), isDemo: true, error: error.message };
  }
};

const requestAI = async (prompt, maxTokens) => {
  const data = await requestJson('ai-analysis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }]
    })
  });
  const text = data?.content?.[0]?.text;
  if (typeof text !== 'string' || !text.trim()) throw new Error(getApiErrorMessage(data, 'No AI analysis returned'));
  return { text, provider: data.provider || 'anthropic' };
};

const requestStructuredAI = (body) => requestJson('ai-analysis', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

const isText = (value) => typeof value === 'string' && !!value.trim();
const isTextList = (value) => Array.isArray(value) && value.every(isText);
const aiOrigin = (data) => ({
  provider: data.provider ?? null,
  ...(data.fallback === true && { fallback: true, label: isText(data.label) ? data.label : null })
});

export const fetchAIMemo = async (company, modelContext) => {
  try {
    const data = await requestStructuredAI({ task: 'memo', ticker: company.ticker, modelContext });
    const memo = data?.result;
    if (!['summary', 'moat', 'valuationTakeaway'].every((field) => isText(memo?.[field])) ||
        !['bullThesis', 'bearThesis', 'risks'].every((field) => isTextList(memo?.[field]))) {
      throw new Error(getApiErrorMessage(data, 'No complete investment memo returned'));
    }
    const origin = aiOrigin(data);
    return { memo, source: origin.fallback ? 'local' : 'ai', ...origin, error: null };
  } catch (error) {
    return { memo: null, source: 'unavailable', provider: null, error: `AI memo unavailable: ${error.message}` };
  }
};

export const askAIAnalyst = async (company, question, { modelContext, history } = {}) => {
  try {
    const data = await requestStructuredAI({ task: 'qa', ticker: company.ticker, question, modelContext, history });
    const result = data?.result;
    if (!isText(result?.answer) || !isTextList(result?.citedMetrics)) {
      throw new Error(getApiErrorMessage(data, 'No analyst answer returned'));
    }
    return {
      answer: result.answer, citedMetrics: result.citedMetrics,
      citations: Array.isArray(result.citations) ? result.citations : [],
      grounded: result.grounded !== false,
      ungroundedReason: result.ungroundedReason ?? null,
      sourcesChecked: isTextList(result.sourcesChecked) ? result.sourcesChecked : [],
      ...aiOrigin(data), error: null
    };
  } catch (error) {
    return { answer: null, citedMetrics: [], provider: null, error: `AI Q&A unavailable: ${error.message}` };
  }
};

const summaryAmount = (value, currency) => Number.isFinite(value) ? `${currency} ${value.toFixed(0)}M` : 'N/A';
const summaryPercent = (value) => Number.isFinite(value) ? `${value.toFixed(1)}%` : 'N/A';

const requestDcfAssumptions = async (company) => {
  const financialSummary = company.financials.map(f => {
    const prior = company.financials.find((row) => row.year === f.year - 1);
    return `${f.year}: Revenue ${summaryAmount(f.revenue, company.statements?.currency ?? 'currency units')}` +
      ` (YoY: ${summaryPercent(computeYoYGrowth(f.revenue, prior?.revenue))}), EBITDA Margin: ${summaryPercent(computeCommonSize(f.ebitda, f.revenue))}`;
  }).join('; ');
  const { text, provider } = await requestAI(`You are a financial analyst. Based on this company's financial data, recommend DCF assumptions. Company: ${company.name}, Industry: ${company.industry}, Financials: ${financialSummary}.

Return ONLY a JSON object with these exact keys (no additional text):
{
  "wacc": <number between 7-15>,
  "terminalGrowth": <number between 2-4>,
  "exitMultiple": <number between 8-20>,
  "revenueGrowth": [<year1>, <year2>, <year3>, <year4>, <year5>],
  "reasoning": "<brief explanation of assumptions>"
}

Consider: historical growth trends, industry characteristics, margin sustainability, and economic conditions.`, 1000);
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('No DCF assumptions returned');
  let parsed;
  try {
    parsed = JSON.parse(jsonMatch[0]);
  } catch {
    throw new Error('Invalid DCF assumptions returned');
  }
  const { wacc, terminalGrowth, exitMultiple, revenueGrowth, reasoning } = parsed;
  if (![wacc, terminalGrowth, exitMultiple].every(Number.isFinite) ||
      !Array.isArray(revenueGrowth) ||
      revenueGrowth.length !== 5 ||
      !revenueGrowth.every(Number.isFinite)) {
    throw new Error('Incomplete DCF assumptions returned');
  }
  return {
    assumptions: { wacc, terminalGrowth, exitMultiple, revenueGrowth, sharesOutstanding: company.sharesOutstanding },
    reasoning: typeof reasoning === 'string' ? reasoning : '',
    source: 'ai',
    provider,
    error: null
  };
};

export const fetchAIAssumptions = async (company) => {
  try {
    return await requestDcfAssumptions(company);
  } catch (error) {
    return {
      assumptions: buildFallbackDcfAssumptions(company),
      reasoning: '',
      source: 'fallback',
      provider: null,
      error: `AI assumptions unavailable: ${error.message}`
    };
  }
};

const requestDetailedInsights = (company) => {
  const money = (value) => summaryAmount(value, company.statements?.currency ?? 'currency units');
  const financialSummary = company.financials.map(f =>
    `${f.year}: Rev ${money(f.revenue)}, COGS ${money(f.cogs)}, OpEx ${money(f.opex)} (R&D: ${money(f.rdExpense)}, SG&A: ${money(f.sgaExpense)}), EBITDA ${money(f.ebitda)}, FCF ${money(f.fcf)}`
  ).join('; ');
  return requestAI(`Provide a detailed M&A financial analysis for ${company.name} (${company.ticker}) in the ${company.industry} industry.

Financial Data: ${financialSummary}

Analyze:
1. Revenue growth trends and sustainability
2. Gross margin evolution and drivers
3. Operating expense efficiency - detailed breakdown of R&D vs SG&A spending, trends, and efficiency relative to revenue
4. EBITDA margin trends and profitability outlook
5. Free cash flow generation and quality
6. Key risks and opportunities for M&A consideration
7. Valuation perspective

Be concise but insightful. Focus on actionable insights for M&A evaluation.`, 1500);
};

export const fetchDetailedAIInsights = async (company) => {
  try {
    const { text } = await requestDetailedInsights(company);
    return { text, error: null };
  } catch (error) {
    return { text: null, error: `AI insights are temporarily unavailable: ${error.message}` };
  }
};
