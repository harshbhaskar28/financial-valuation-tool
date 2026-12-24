import { buildFallbackDcfAssumptions } from '../utils/valuation/dcf';
import { calculateNetDebt, calculateTargetCompsRow } from '../utils/valuation/comps';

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
  return {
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

export const fetchCompanyFinancials = async (ticker) => {
  const symbol = normalizeTicker(ticker);
  try {
    const [incomeData, balanceData, cashFlowData, profileData] = await Promise.all([
      fetchTickerData('income-statement', symbol),
      fetchOptionalTickerData('balance-sheet', symbol),
      fetchOptionalTickerData('cash-flow', symbol),
      fetchOptionalTickerData('profile', symbol)
    ]);
    const warnings = [];
    if (!balanceData.some((row) => row?.dataAvailable !== false && row)) warnings.push('Balance sheet data was unavailable; working capital defaults to $0.');
    if (!cashFlowData.some((row) => row?.dataAvailable !== false && row)) warnings.push('Cash flow statement data was unavailable; CapEx and FCF default to $0.');
    if (!profileData.length) warnings.push('Company profile data was unavailable; market figures use illustrative defaults.');
    const financials = incomeData.slice(0, 5).map((item, idx) => {
      const cf = statementForPeriod(cashFlowData, item, idx);
      const bs = statementForPeriod(balanceData, item, idx);
      return {
        year: new Date(item.date).getFullYear(),
        revenue: (item.revenue / 1000000) || 0,
        cogs: (item.costOfRevenue / 1000000) || 0,
        grossProfit: (item.grossProfit / 1000000) || 0,
        opex: ((item.operatingExpenses || item.sellingGeneralAndAdministrativeExpenses) / 1000000) || 0,
        ebitda: (item.ebitda / 1000000) || 0,
        capex: Math.abs((cf.capitalExpenditure / 1000000) || 0),
        nwc: ((bs.totalCurrentAssets - bs.totalCurrentLiabilities) / 1000000) || 0,
        fcf: ((cf.freeCashFlow / 1000000) || 0),
        rdExpense: ((item.researchAndDevelopmentExpenses / 1000000) || 0),
        sgaExpense: ((item.sellingGeneralAndAdministrativeExpenses / 1000000) || 0),
        depAmort: ((item.depreciationAndAmortization / 1000000) || 0),
        ...valuationIncome(item, cf),
        ...balanceValues(bs)
      };
    }).reverse();

    const [profile = {}] = profileData;
    const latest = financials[financials.length - 1];
    const { totalDebt, cashAndCashEquivalents, ebit, netIncome, dividendsPaid } = latest;
    const netDebt = calculateNetDebt(latest);
    const marketCap = profileData.length ? inMillions(profile.mktCap) : 15000;
    const currentPrice = profileData.length ? asNumber(profile.price) : 150;
    const companyInfo = {
      ticker: symbol,
      name: profile.companyName || `${symbol} Corporation`,
      industry: profile.industry || 'Technology',
      sector: profile.sector || 'Technology',
      financials,
      currentPrice,
      sharesOutstanding: inMillions(profile.sharesOutstanding) ?? (marketCap !== null && currentPrice > 0 ? marketCap / currentPrice : null),
      marketCap,
      totalDebt,
      cashAndCashEquivalents,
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

const requestDcfAssumptions = async (company) => {
  const financialSummary = company.financials.map(f =>
    `${f.year}: Revenue $${f.revenue.toFixed(0)}M (YoY: ${f.year > company.financials[0].year ? ((f.revenue / company.financials[company.financials.findIndex(x => x.year === f.year - 1)]?.revenue - 1) * 100).toFixed(1) : 'N/A'}%), EBITDA Margin: ${(f.ebitda / f.revenue * 100).toFixed(1)}%`
  ).join('; ');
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
  const financialSummary = company.financials.map(f =>
    `${f.year}: Rev $${f.revenue.toFixed(0)}M, COGS $${f.cogs.toFixed(0)}M, OpEx $${f.opex.toFixed(0)}M (R&D: $${f.rdExpense.toFixed(0)}M, SG&A: $${f.sgaExpense.toFixed(0)}M), EBITDA $${f.ebitda.toFixed(0)}M, FCF $${f.fcf.toFixed(0)}M`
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
