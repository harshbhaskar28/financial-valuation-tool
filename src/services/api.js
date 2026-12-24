import { buildFallbackDcfAssumptions } from '../utils/valuation/dcf';

export const API_BASE_URL = (process.env.REACT_APP_API_URL || 'https://financial-valuation-backend-ebwf.onrender.com').replace(/\/+$/, '');

const normalizeTicker = (ticker) => ticker.trim().toUpperCase();

export const buildDemoCompanyData = (ticker) => {
  const symbol = normalizeTicker(ticker);
  return {
    ticker: symbol,
    name: `${symbol} Corporation`,
    industry: 'Technology',
    sector: 'Technology',
    financials: [
      { year: 2020, revenue: 1000, cogs: 600, grossProfit: 400, opex: 200, ebitda: 200, capex: 50, nwc: 20, fcf: 130, rdExpense: 80, sgaExpense: 120, depAmort: 30 },
      { year: 2021, revenue: 1100, cogs: 650, grossProfit: 450, opex: 210, ebitda: 240, capex: 55, nwc: 22, fcf: 163, rdExpense: 88, sgaExpense: 122, depAmort: 32 },
      { year: 2022, revenue: 1250, cogs: 730, grossProfit: 520, opex: 225, ebitda: 295, capex: 60, nwc: 25, fcf: 210, rdExpense: 95, sgaExpense: 130, depAmort: 35 },
      { year: 2023, revenue: 1400, cogs: 820, grossProfit: 580, opex: 240, ebitda: 340, capex: 65, nwc: 28, fcf: 247, rdExpense: 105, sgaExpense: 135, depAmort: 38 },
      { year: 2024, revenue: 1550, cogs: 900, grossProfit: 650, opex: 260, ebitda: 390, capex: 70, nwc: 30, fcf: 290, rdExpense: 115, sgaExpense: 145, depAmort: 40 }
    ],
    currentPrice: 150,
    sharesOutstanding: 100,
    marketCap: 15000
  };
};

export const buildDemoCompData = (ticker) => {
  const symbol = normalizeTicker(ticker);
  return {
    ticker: symbol,
    name: `${symbol} Corp`,
    revenue: 1200,
    ebitda: 240,
    marketCap: 12000,
    enterpriseValue: 12500,
    evRevenue: 10.4,
    evEbitda: 52.1,
    pe: 25.0
  };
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
    if (!balanceData.length) warnings.push('Balance sheet data was unavailable; working capital defaults to $0.');
    if (!cashFlowData.length) warnings.push('Cash flow statement data was unavailable; CapEx and FCF default to $0.');
    if (!profileData.length) warnings.push('Company profile data was unavailable; market figures use illustrative defaults.');
    const financials = incomeData.slice(0, 5).reverse().map((item, idx) => {
      const cf = cashFlowData[cashFlowData.length - 1 - idx] || {};
      const bs = balanceData[balanceData.length - 1 - idx] || {};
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
        depAmort: ((item.depreciationAndAmortization / 1000000) || 0)
      };
    });

    const [profile = {}] = profileData;
    const companyInfo = {
      ticker: symbol,
      name: profile.companyName || `${symbol} Corporation`,
      industry: profile.industry || 'Technology',
      sector: profile.sector || 'Technology',
      financials,
      currentPrice: profile.price || 150,
      sharesOutstanding: (profile.mktCap / profile.price / 1000000) || 100,
      marketCap: (profile.mktCap / 1000000) || 15000
    };

    return { data: companyInfo, isDemo: false, error: null, warnings };
  } catch (error) {
    return { data: buildDemoCompanyData(symbol), isDemo: true, error: error.message, warnings: [] };
  }
};

export const fetchComparableCompany = async (ticker) => {
  const symbol = normalizeTicker(ticker);
  try {
    const [[latest], [profile]] = await Promise.all([
      fetchTickerData('income-statement', symbol),
      fetchTickerData('profile', symbol)
    ]);
    const comp = {
      ticker: symbol,
      name: profile.companyName || symbol,
      revenue: (latest.revenue / 1000000) || 1000,
      ebitda: (latest.ebitda / 1000000) || 200,
      marketCap: (profile.mktCap / 1000000) || 10000,
      enterpriseValue: ((profile.mktCap / 1000000) || 10000) + 500,
      evRevenue: (((profile.mktCap / 1000000) || 10000) + 500) / ((latest.revenue / 1000000) || 1000),
      evEbitda: (((profile.mktCap / 1000000) || 10000) + 500) / ((latest.ebitda / 1000000) || 200),
      pe: (profile.price || 100) / ((latest.netIncome / ((profile.mktCap / profile.price) || 1000000)) || 10)
    };

    return { data: comp, isDemo: false, error: null };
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
