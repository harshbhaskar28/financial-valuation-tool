import {
  API_BASE_URL,
  askAIAnalyst,
  buildDemoCompanyData,
  buildDemoCompData,
  fetchAIAssumptions,
  fetchAIMemo,
  fetchCompanyFinancials,
  fetchComparableCompany,
  fetchDetailedAIInsights,
  fetchDriverCommentary,
  fetchSuggestedPeers,
  normalizeConsensus
} from './api';
import { calculateDCF } from '../utils/valuation/dcf';

const originalFetch = global.fetch;

test('loads driver commentary with backend local fallback metadata and a safe ticker path', async () => {
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({
    provider: 'local', fallback: true, label: 'Rules-based from filings',
    categories: { revenue: { bullets: [{ text: 'Mix helped.', sourceType: '10-K', sourceLabel: 'Annual filing' }] } }
  }) });
  const result = await fetchDriverCommentary({ ticker: ' test/a ' }, []);
  expect(global.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/driver-commentary/TEST%2FA`, undefined);
  expect(result).toMatchObject({ source: 'backend', provider: 'local', fallback: true, label: 'Rules-based from filings', error: null });
  expect(result.categories.revenue.bullets[0].sourceType).toBe('10-K');
});

test.each([404, 503, 'network', 'empty'])('falls back cleanly when the commentary endpoint returns %s', async (status) => {
  if (status === 'network') global.fetch.mockRejectedValueOnce(new Error('offline'));
  else if (status === 'empty') global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ categories: {} }) });
  else global.fetch.mockResolvedValueOnce({ ok: false, status, json: async () => ({ error: 'Unavailable' }) });
  await expect(fetchDriverCommentary({ ticker: 'TEST' }, [])).resolves.toMatchObject({
    source: 'fallback', provider: null, error: null, headline: 'No financial statements are available.'
  });
});
const income = [
  { date: '2024-12-31', revenue: 120000000, ebitda: 30000000, operatingIncome: 20000000, netIncome: 10000000 },
  { date: '2023-12-31', revenue: 100000000, ebitda: 22000000 }
];
const balance = [
  { totalCurrentAssets: 30000000, totalCurrentLiabilities: 20000000, totalDebt: 140000000, cashAndCashEquivalents: 30000000, shortTermDebt: 3000000, shortTermInvestments: 2000000 },
  { totalCurrentAssets: 25000000, totalCurrentLiabilities: 21000000, totalDebt: 10000000, cashAndCashEquivalents: 4000000 }
];
const cashFlow = [
  { capitalExpenditure: -4000000, freeCashFlow: 16000000, dividendsPaid: 3000000 },
  { capitalExpenditure: -2000000, freeCashFlow: 12000000 }
];
const profile = [{ companyName: 'Test Company', industry: 'Retail', price: 25, mktCap: 1000000000, fiftyTwoWeekHigh: 30, fiftyTwoWeekLow: 20 }];
const mockResponse = (data) => ({ ok: true, json: async () => data });

beforeEach(() => {
  global.fetch = jest.fn();
});

afterEach(() => {
  global.fetch = originalFetch;
});

test('requests the API on the current origin when there is no configured URL', async () => {
  const previous = process.env.REACT_APP_API_URL;
  delete process.env.REACT_APP_API_URL;
  try {
    let loadCommentary;
    jest.isolateModules(() => {
      loadCommentary = require('./api').fetchDriverCommentary;
    });
    global.fetch.mockResolvedValueOnce(mockResponse({ categories: {} }));
    await loadCommentary({ ticker: 'TEST' }, []);
    expect(global.fetch).toHaveBeenCalledWith('/api/driver-commentary/TEST', undefined);
  } finally {
    if (previous !== undefined) process.env.REACT_APP_API_URL = previous;
  }
});

test('reads and normalizes a configured API base URL', () => {
  const previous = process.env.REACT_APP_API_URL;
  process.env.REACT_APP_API_URL = 'https://example.com///';
  try {
    jest.isolateModules(() => {
      expect(require('./api').API_BASE_URL).toBe('https://example.com');
    });
  } finally {
    if (previous === undefined) delete process.env.REACT_APP_API_URL;
    else process.env.REACT_APP_API_URL = previous;
  }
});

test('fetches all four live datasets and returns normalized financials oldest first', async () => {
  global.fetch.mockResolvedValueOnce({ ok: false, status: 404 });
  [income, balance, cashFlow, profile].forEach((dataset) => global.fetch.mockResolvedValueOnce(mockResponse(dataset)));

  const result = await fetchCompanyFinancials(' test ');

  expect(global.fetch.mock.calls.map(([url]) => url)).toEqual(
    ['company', 'income-statement', 'balance-sheet', 'cash-flow', 'profile'].map((endpoint) => `${API_BASE_URL}/api/${endpoint}/TEST`)
  );
  expect(result).toEqual({
    isDemo: false,
    error: null,
    warnings: [],
    data: expect.objectContaining({
      ticker: 'TEST',
      name: 'Test Company',
      sharesOutstanding: 40,
      enterpriseValue: 1110,
      netDebt: 110,
      totalDebt: 140,
      cashAndCashEquivalents: 30,
      ebit: 20,
      netIncome: 10,
      dividendsPaid: 3,
      fiftyTwoWeekHigh: 30,
      fiftyTwoWeekLow: 20,
      operatingNwc: -19,
      financials: [
        expect.objectContaining({ year: 2023, revenue: 100, capex: 2, nwc: 4, fcf: 12, totalDebt: 10, cashAndCashEquivalents: 4, operatingNwc: null }),
        expect.objectContaining({ year: 2024, revenue: 120, capex: 4, nwc: 10, fcf: 16, ebit: 20, netIncome: 10, dividendsPaid: 3, totalDebt: 140, cashAndCashEquivalents: 30, operatingNwc: -19 })
      ]
    })
  });
});

test('normalizes legacy numeric strings without treating blank or invalid values as zero', async () => {
  global.fetch.mockResolvedValueOnce({ ok: false, status: 404 });
  [
    [{ date: '2024-12-31', revenue: '120000000', operatingIncome: '20000000', netIncome: '10000000', eps: ' 0 ', dilutedShares: '   ' }],
    [{ totalDebt: '140000000', cashAndEquivalents: '30000000', shortTermInvestments: 'Infinity' }],
    [{ dividendsPaid: '3000000', capitalExpenditure: '-4000000', freeCashFlow: '' }],
    profile
  ].forEach((dataset) => global.fetch.mockResolvedValueOnce(mockResponse(dataset)));

  const { data, isDemo, warnings } = await fetchCompanyFinancials('test');
  expect(isDemo).toBe(false);
  expect(warnings).toEqual([]);
  const inputs = { totalDebt: 140, cashAndCashEquivalents: 30, ebit: 20, netIncome: 10, dividendsPaid: 3 };
  expect(data).toMatchObject({ ...inputs, netDebt: 110, enterpriseValue: 1110 });
  expect(data.financials[0]).toMatchObject({ ...inputs, revenue: 120, capex: 4, shortTermInvestments: null });
  expect(data.statements.annual[0]).toMatchObject({
    incomeStatement: { eps: 0, dilutedShares: null },
    cashFlow: { freeCashFlow: null }
  });
});

test('falls back to demo company data when a required dataset is empty', async () => {
  global.fetch.mockResolvedValueOnce(mockResponse({ unexpected: true }));
  [[], balance, cashFlow, profile].forEach((dataset) => global.fetch.mockResolvedValueOnce(mockResponse(dataset)));

  await expect(fetchCompanyFinancials('test')).resolves.toEqual({
    data: buildDemoCompanyData('TEST'),
    isDemo: true,
    error: 'No income-statement data found for TEST',
    warnings: []
  });
});

test('keeps live income and cash flow when the balance sheet is empty', async () => {
  global.fetch.mockResolvedValueOnce({ ok: false, status: 404 });
  [income, [], cashFlow, profile].forEach((dataset) => global.fetch.mockResolvedValueOnce(mockResponse(dataset)));

  await expect(fetchCompanyFinancials('test')).resolves.toMatchObject({
    data: {
      totalDebt: null,
      cashAndCashEquivalents: null,
      operatingNwc: null,
      financials: [
        { year: 2023, revenue: 100, nwc: 0, capex: 2, fcf: 12 },
        { year: 2024, revenue: 120, nwc: 0, capex: 4, fcf: 16 }
      ],
      statements: { missingStatements: ['balanceSheet'], annual: [
        { balanceSheet: { totalAssets: null }, missingStatements: ['balanceSheet'] },
        { balanceSheet: { totalAssets: null }, missingStatements: ['balanceSheet'] }
      ] }
    },
    isDemo: false,
    error: null,
    warnings: ['Balance sheet data was unavailable; working capital defaults to $0.']
  });
});

test.each([[[]], [null]])('keeps live income and balance sheet when cash flow is empty or missing (%j)', async (payload) => {
  global.fetch.mockResolvedValueOnce({ ok: false, status: 404 });
  [income, balance, payload, profile].forEach((dataset) => global.fetch.mockResolvedValueOnce(mockResponse(dataset)));

  await expect(fetchCompanyFinancials('test')).resolves.toMatchObject({
    data: {
      financials: [
        { year: 2023, revenue: 100, nwc: 4, capex: 0, fcf: 0 },
        { year: 2024, revenue: 120, nwc: 10, capex: 0, fcf: 0 }
      ]
    },
    isDemo: false,
    error: null,
    warnings: ['Cash flow statement data was unavailable; CapEx and FCF default to $0.']
  });
});

test.each([
  ['balance-sheet', 404, 'Balance sheet data was unavailable; working capital defaults to $0.', { nwc: 0, capex: 4, fcf: 16 }],
  ['cash-flow', 500, 'Cash flow statement data was unavailable; CapEx and FCF default to $0.', { nwc: 10, capex: 0, fcf: 0 }],
  ['profile', 404, 'Company profile data was unavailable; market figures use illustrative defaults.', { nwc: 10, capex: 4, fcf: 16 }]
])('keeps live income when %s returns HTTP %s', async (failedEndpoint, status, warning, expectedLatest) => {
  const responses = { 'income-statement': income, 'balance-sheet': balance, 'cash-flow': cashFlow, profile };
  global.fetch.mockImplementation(async (url) => {
    const endpoint = new URL(url, window.location.origin).pathname.split('/').at(-2);
    return endpoint === failedEndpoint ? { ok: false, status } : mockResponse(responses[endpoint]);
  });

  const { data, isDemo, error, warnings } = await fetchCompanyFinancials('test');

  expect(isDemo).toBe(false);
  expect(error).toBeNull();
  expect(data.financials.at(-1)).toMatchObject({ revenue: 120, ...expectedLatest });
  expect(warnings).toEqual([warning]);
  expect(data).toMatchObject(failedEndpoint === 'profile'
    ? { marketCap: 15000, currentPrice: 150, sharesOutstanding: 100 }
    : { marketCap: 1000, currentPrice: 25, sharesOutstanding: 40 });
});

test('uses the unified endpoint, converts units without filling gaps, and retains fiscal sequence', async () => {
  const period = (date, period) => ({
    date, period, missingStatements: ['balanceSheet'],
    incomeStatement: { revenue: 120e6, netIncome: -4e6, eps: -0.2, dilutedShares: 20e6, grossProfit: null },
    cashFlow: { capitalExpenditure: 0 }
  });
  global.fetch.mockResolvedValueOnce(mockResponse({
    profile: { name: 'Unified Co', industry: 'Retail', sector: 'Consumer' },
    quote: { price: 25, currency: 'EUR', sharesOutstanding: 20e6, marketCap: 500e6 },
    analystConsensus: { mean: 30, median: null, high: null, low: null, analystCount: null, currency: 'EUR', source: 'alpha-vantage' },
    financials: {
      source: 'sec', currency: 'EUR', missingStatements: ['balanceSheet'],
      annual: [period('2024-12-31', 'FY'), period('2023-12-31', 'FY')],
      quarterly: [period('2025-06-30', 'Q'), period('2025-03-31', 'Q')],
      ltm: period('2025-06-30', 'LTM')
    },
    warnings: ['Missing statements: balanceSheet']
  }));
  const { data, isDemo, warnings } = await fetchCompanyFinancials(' test ');
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/company/TEST`, undefined);
  expect(isDemo).toBe(false);
  expect(warnings).toEqual(['Missing statements: balanceSheet']);
  expect(data).toMatchObject({
    ticker: 'TEST', name: 'Unified Co', currentPrice: 25, sharesOutstanding: 20, marketCap: 500,
    currency: 'EUR', quoteCurrency: 'EUR', consensus: { mean: 30, source: 'alpha-vantage', estimates: null },
    financials: [{ year: 2023, grossProfit: null, capex: 0 }, { year: 2024, revenue: 120, nwc: null }],
    statements: {
      source: 'sec', currency: 'EUR', missingStatements: ['balanceSheet'],
      quarterly: [{ date: '2025-03-31' }, { date: '2025-06-30' }],
      ltm: {
        period: 'LTM', incomeStatement: { netIncome: -4, eps: -0.2, dilutedShares: 20, grossProfit: null },
        cashFlow: { capitalExpenditure: 0, freeCashFlow: null }, balanceSheet: { totalAssets: null }
      }
    }
  });
});

test('normalizes bank financials in the annual summary and full statements', async () => {
  const period = {
    date: '2025-12-31', period: 'FY',
    incomeStatement: { netInterestIncome: 120e6, noninterestIncome: 10e6, noninterestExpense: 60e6,
      provisionForCreditLosses: 0, netIncomeToCommon: 45e6 },
    balanceSheet: { totalEquity: 600e6, totalAssets: 6300e6, goodwill: 15e6, intangibleAssets: 4e6,
      deposits: 5000e6, preferredStock: 25e6, intangibleAssetsEstimated: true }
  };
  global.fetch.mockResolvedValueOnce(mockResponse({
    profile: { industry: 'Banks—Regional', sector: 'Financial Services' },
    quote: { beta: 1.3 },
    financials: {
      currency: 'USD', annual: [period], quarterly: [],
      ltm: { ...period, date: '2026-03-31', period: 'LTM', balanceSheet: { ...period.balanceSheet, intangibleAssets: null } }
    }
  }));
  const { data } = await fetchCompanyFinancials('USB');
  const income = { netInterestIncome: 120, noninterestIncome: 10, noninterestExpense: 60,
    provisionForCreditLosses: 0, netIncomeToCommon: 45 };
  const balance = { totalEquity: 600, totalAssets: 6300, goodwill: 15, intangibleAssets: 4,
    deposits: 5000, preferredStock: 25, intangibleAssetsEstimated: true };
  expect(data.beta).toBe(1.3);
  expect(data.financials[0]).toMatchObject({ ...income, ...balance });
  expect(data.statements.annual[0]).toMatchObject({ incomeStatement: income, balanceSheet: balance });
  expect(data.statements.ltm).toMatchObject({ incomeStatement: income, balanceSheet: { ...balance, intangibleAssets: null } });
});

test('keeps annual estimates without a target and passes through consensus metadata', async () => {
  const asOf = '2026-12-24T00:05:00.000Z';
  const recommendation = { key: 'buy', mean: 2.3, counts: { strongBuy: 3, buy: 4, hold: 5, sell: 0, strongSell: 0 } };
  const estimates = {
    currentYear: {
      period: '0y', endDate: '2026-12-31',
      eps: { avg: -1.25, low: -2, high: 0, analystCount: 5 },
      revenue: { avg: 10e9, low: 9e9, high: 11e9, analystCount: 7 }
    },
    nextYear: null
  };
  const analystConsensusMeta = { status: 'available', source: 'yahoo', checkedAt: asOf };
  global.fetch.mockResolvedValueOnce(mockResponse({
    profile: {},
    quote: { currency: 'USD' },
    financials: { annual: [], quarterly: [] },
    analystConsensus: { source: 'yahoo', currency: 'USD', asOf, recommendation, estimates },
    analystConsensusMeta
  }));
  const { data } = await fetchCompanyFinancials('test');
  expect(data.analystConsensusMeta).toEqual(analystConsensusMeta);
  expect(data.consensus).toMatchObject({ mean: null, median: null, source: 'yahoo', asOf, recommendation, estimates });
});

test('ignores unusable consensus estimates and retains unavailable check metadata', async () => {
  expect(normalizeConsensus({ estimates: { currentYear: { period: '0y', eps: { avg: 'not a number' } } } })).toBeNull();
  const analystConsensusMeta = { status: 'unavailable', source: 'none', checkedAt: '2026-12-24T00:05:00.000Z' };
  global.fetch.mockResolvedValueOnce(mockResponse({
    profile: {}, quote: {}, financials: { annual: [], quarterly: [] },
    analystConsensus: null, analystConsensusMeta
  }));
  const { data } = await fetchCompanyFinancials('test');
  expect(data).toMatchObject({ consensus: null, analystConsensusMeta });
});

test.each([
  [159237e6, 27062e6, 27062 / 159237 * 100],
  [159237e6, 0, 0],
  [159237e6, null, 25],
  [null, 27062e6, 25],
  [0, 27062e6, 25]
])('uses normalized pretax income %s and tax expense %s in the DCF tax rate', async (incomeBeforeTax, incomeTaxExpense, expectedRate) => {
  global.fetch.mockResolvedValueOnce(mockResponse({
    profile: { name: 'Tax Co' },
    quote: { price: 100, sharesOutstanding: 100e6 },
    financials: {
      annual: [{
        date: '2024-12-31', period: 'FY',
        incomeStatement: { revenue: 478834e6, ebitda: 171486e6, incomeBeforeTax, incomeTaxExpense }
      }],
      quarterly: []
    }
  }));
  const { data } = await fetchCompanyFinancials('tax');
  expect(data.financials[0]).toMatchObject({
    incomeBeforeTax: incomeBeforeTax === null ? null : incomeBeforeTax / 1e6,
    incomeTaxExpense: incomeTaxExpense === null ? null : incomeTaxExpense / 1e6
  });
  expect(calculateDCF(data).assumptions.taxRate).toEqual(Array(5).fill(expectedRate));
});

test('treats negative unified CapEx as an outflow in the DCF summary and preserves zero and missing values', async () => {
  const period = (year, capitalExpenditure) => ({
    date: `${year}-12-31`, period: 'FY', cashFlow: { capitalExpenditure }
  });
  global.fetch.mockResolvedValueOnce(mockResponse({
    profile: { name: 'CapEx Co' },
    quote: {},
    financials: { annual: [period(2024, -4e6), period(2023, 0), period(2022, null)], quarterly: [], ltm: null }
  }));
  const { data } = await fetchCompanyFinancials('capex');
  expect(data.financials.map(({ capex }) => capex)).toEqual([null, 0, 4]);
  expect(data.statements.annual[2].cashFlow.capitalExpenditure).toBe(-4);
});

test('matches legacy periods by fiscal date instead of borrowing numbers from a neighboring year', async () => {
  global.fetch.mockResolvedValueOnce(mockResponse(null));
  [income, [{ ...balance[0], date: income[0].date }], cashFlow, profile]
    .forEach((dataset) => global.fetch.mockResolvedValueOnce(mockResponse(dataset)));

  const { data } = await fetchCompanyFinancials('test');
  expect(data.statements.annual).toMatchObject([
    { date: '2023-12-31', balanceSheet: { totalCurrentAssets: null }, missingStatements: ['balanceSheet'] },
    { date: '2024-12-31', balanceSheet: { totalCurrentAssets: 30 } }
  ]);
});

test('passes DCF balance sheet inputs through in millions for each year and uses the latest reported period for the bridge', async () => {
  const period = (date, period, balanceSheet) => ({ date, period, balanceSheet });
  const annualBalance = {
    totalDebt: 40e6, cashAndCashEquivalents: 14e6, shortTermInvestments: 3e6,
    totalCurrentAssets: 60e6, totalCurrentLiabilities: 35e6, shortTermDebt: 5e6,
    accountsReceivable: 12e6, inventory: 8e6, accountsPayable: 15e6
  };
  global.fetch.mockResolvedValueOnce(mockResponse({
    profile: { name: 'Bridge Co' },
    quote: {},
    financials: {
      annual: [period('2024-12-31', 'FY', annualBalance), period('2023-12-31', 'FY', { totalDebt: 33e6, cashAndCashEquivalents: 8e6 })],
      quarterly: [period('2025-06-30', 'Q'), period('2025-03-31', 'Q', {
        ...annualBalance, totalDebt: 45e6, cashAndCashEquivalents: 16e6, shortTermInvestments: null
      })],
      ltm: null
    }
  }));
  const { data } = await fetchCompanyFinancials('bridge');
  expect(data).toMatchObject({
    totalDebt: 45, cashAndCashEquivalents: 16, shortTermInvestments: null, operatingNwc: 14,
    financials: [
      { year: 2023, totalDebt: 33, cashAndCashEquivalents: 8, operatingNwc: null },
      {
        year: 2024, totalDebt: 40, cashAndCashEquivalents: 14, shortTermInvestments: 3,
        accountsReceivable: 12, inventory: 8, accountsPayable: 15, nwc: 25, operatingNwc: 13
      }
    ]
  });
});

test('demo statements reconcile annual and quarterly flows and use point-in-time balances', () => {
  const { statements, financials, totalDebt, cashAndCashEquivalents, operatingNwc } = buildDemoCompanyData('test');
  expect(statements).toMatchObject({ source: 'demo', currency: 'USD', missingStatements: [] });
  expect(statements.annual).toHaveLength(5);
  expect(statements.quarterly).toHaveLength(8);
  const annual = statements.annual[4];
  expect(statements.ltm).toEqual({ ...annual, period: 'LTM' });
  expect(statements.quarterly.slice(-4).reduce((sum, row) => sum + row.cashFlow.freeCashFlow, 0)).toBeCloseTo(annual.cashFlow.freeCashFlow);
  expect(statements.quarterly[7].balanceSheet).toEqual(annual.balanceSheet);
  expect(totalDebt).toBe(annual.balanceSheet.totalDebt);
  expect(cashAndCashEquivalents).toBe(annual.balanceSheet.cashAndCashEquivalents);
  expect({ totalDebt, cashAndCashEquivalents }).toEqual({ totalDebt: 2000, cashAndCashEquivalents: 1500 });
  expect(operatingNwc).toBeCloseTo(-55.25);
  expect(financials[4]).toMatchObject({ totalDebt, cashAndCashEquivalents, operatingNwc });
});

test('falls back to demo company data after a network error', async () => {
  global.fetch.mockRejectedValue(new Error('Network unavailable'));

  await expect(fetchCompanyFinancials('test')).resolves.toEqual({
    data: buildDemoCompanyData('TEST'),
    isDemo: true,
    error: 'Network unavailable',
    warnings: []
  });
});

test('fetches and normalizes comparable company data', async () => {
  [income, balance, cashFlow, profile].forEach((dataset) => global.fetch.mockResolvedValueOnce(mockResponse(dataset)));

  const result = await fetchComparableCompany('test');

  expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([
    `${API_BASE_URL}/api/income-statement/TEST`,
    `${API_BASE_URL}/api/balance-sheet/TEST`,
    `${API_BASE_URL}/api/cash-flow/TEST`,
    `${API_BASE_URL}/api/profile/TEST`
  ]);
  expect(result).toEqual({
    isDemo: false,
    error: null,
    data: expect.objectContaining({
      ticker: 'TEST', name: 'Test Company', marketCap: 1000, revenue: 120, ebitda: 30, ebit: 20, netIncome: 10, fcf: 16,
      enterpriseValue: 1110, evEstimated: false, totalDebt: 140, cashAndCashEquivalents: 30, netDebt: 110, revenueGrowth: 20, ebitdaMargin: 25,
      evRevenue: 9.25, evEbitda: 37, evEbit: 55.5, pe: 100, pFcf: 62.5
    })
  });
});

test('keeps a live comparable when optional statements fail or contain no matching fiscal period', async () => {
  global.fetch.mockResolvedValueOnce(mockResponse([{ ...income[0], ebitda: -1, operatingIncome: 0, netIncome: -1 }]))
    .mockResolvedValueOnce(mockResponse([{ ...balance[0], date: '2023-12-31' }]))
    .mockRejectedValueOnce(new Error('Cash flow unavailable'))
    .mockResolvedValueOnce(mockResponse(profile));

  await expect(fetchComparableCompany('test')).resolves.toMatchObject({
    isDemo: false, error: null,
    data: { enterpriseValue: 1000, evEstimated: true, cashAndCashEquivalents: null, netDebt: null, evEbitda: null, evEbit: null, pe: null, pFcf: null, revenueGrowth: null }
  });
});

test('falls back to demo comparable data when the profile is empty', async () => {
  [income, balance, cashFlow, []].forEach((dataset) => global.fetch.mockResolvedValueOnce(mockResponse(dataset)));

  await expect(fetchComparableCompany('test')).resolves.toEqual({
    data: buildDemoCompData('TEST'),
    isDemo: true,
    error: 'No profile data found for TEST'
  });
});

test('falls back to demo comparable data for a non-successful HTTP response', async () => {
  global.fetch.mockResolvedValue({ ok: false, status: 503 });

  await expect(fetchComparableCompany('test')).resolves.toEqual({
    data: buildDemoCompData('TEST'),
    isDemo: true,
    error: 'Request failed (HTTP 503)'
  });
});

test('returns backend peer suggestions with source, names and cache metadata', async () => {
  const result = { ticker: 'AAPL', source: 'curated', group: 'Technology', peers: [{ symbol: 'MSFT', name: 'Microsoft' }], cache: { hit: true } };
  global.fetch.mockResolvedValueOnce(mockResponse(result));

  await expect(fetchSuggestedPeers(' aapl ', 2)).resolves.toEqual(result);
  expect(global.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/peers/AAPL?limit=2`, undefined);
});

test('falls back to local peer suggestions for failures and empty responses', async () => {
  global.fetch.mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValueOnce(mockResponse({ peers: [] }))
    .mockResolvedValueOnce(mockResponse({ peers: [] }));

  await expect(fetchSuggestedPeers('aapl', 1)).resolves.toMatchObject({ source: 'fallback', peers: [{ symbol: 'MSFT' }] });
  await expect(fetchSuggestedPeers('GOOG', 2)).resolves.toMatchObject({ source: 'fallback', peers: [{ symbol: 'AAPL' }, { symbol: 'MSFT' }] });
  await expect(fetchSuggestedPeers('UNKNOWN')).resolves.toEqual({ ticker: 'UNKNOWN', source: 'fallback', group: null, peers: [] });
});

test.each(['anthropic', undefined])('posts AI requests and returns generated assumptions and insights (provider: %s)', async (provider) => {
  const company = buildDemoCompanyData('TEST');
  const assumptions = { wacc: 10, terminalGrowth: 2.5, exitMultiple: 12, revenueGrowth: [8, 7, 6, 5, 4] };
  const reasoning = 'Historical growth informed these assumptions';
  global.fetch.mockResolvedValueOnce(mockResponse({ provider, content: [{ text: JSON.stringify({ ...assumptions, reasoning }) }] }))
    .mockResolvedValueOnce(mockResponse({ content: [{ text: 'Detailed analysis' }] }));

  await expect(fetchAIAssumptions(company)).resolves.toEqual({
    assumptions: { ...assumptions, sharesOutstanding: company.sharesOutstanding },
    reasoning,
    source: 'ai',
    provider: 'anthropic',
    error: null
  });
  await expect(fetchDetailedAIInsights(company)).resolves.toEqual({ text: 'Detailed analysis', error: null });
  for (const [url, request] of global.fetch.mock.calls) {
    expect(url).toBe(`${API_BASE_URL}/api/ai-analysis`);
    expect(request.method).toBe('POST');
    expect(JSON.parse(request.body).messages[0].content).toContain('TEST Corporation');
  }
});

test('uses heuristic assumptions and no fabricated insights for missing or incomplete AI responses', async () => {
  const company = buildDemoCompanyData('TEST');
  global.fetch.mockResolvedValueOnce(mockResponse({ content: [{ text: '{"wacc": 10}' }] }))
    .mockResolvedValueOnce(mockResponse({ content: [] }));

  await expect(fetchAIAssumptions(company)).resolves.toMatchObject({
    source: 'fallback',
    provider: null,
    reasoning: '',
    assumptions: { wacc: 10, terminalGrowth: 2.5, exitMultiple: 12 },
    error: 'AI assumptions unavailable: Incomplete DCF assumptions returned'
  });
  await expect(fetchDetailedAIInsights(company)).resolves.toEqual({
    text: null,
    error: 'AI insights are temporarily unavailable: No AI analysis returned'
  });
});

test.each([
  [503, 'AI_NOT_CONFIGURED', { error: 'AI is not configured' }, 'AI is not configured'],
  [502, 'AI_AUTH_ERROR', { message: 'Provider authentication failed' }, 'Provider authentication failed']
])('returns readable AI fallback results for HTTP %s %s', async (status, code, payload, message) => {
  const company = buildDemoCompanyData('TEST');
  global.fetch.mockResolvedValue({ ok: false, status, json: async () => ({ code, ...payload }) });

  const fallback = await fetchAIAssumptions(company);
  expect(fallback).toMatchObject({
    source: 'fallback',
    provider: null,
    reasoning: '',
    assumptions: { wacc: 10, sharesOutstanding: company.sharesOutstanding },
    error: `AI assumptions unavailable: ${code}: ${message}`
  });
  expect(fallback.assumptions.revenueGrowth).toHaveLength(5);
  await expect(fetchDetailedAIInsights(company)).resolves.toEqual({
    text: null,
    error: `AI insights are temporarily unavailable: ${code}: ${message}`
  });
});

test('posts exact memo and Q&A tasks and returns structured results', async () => {
  const company = buildDemoCompanyData('TEST');
  const memo = { summary: 'Summary', bullThesis: ['Growth'], bearThesis: ['Debt'], moat: 'Distribution', risks: ['Costs'], valuationTakeaway: 'Watch earnings' };
  const qa = { answer: 'Sales rose.', citedMetrics: ['Revenue FY 2024'] };
  global.fetch.mockResolvedValueOnce(mockResponse({ result: memo, provider: 'anthropic' }))
    .mockResolvedValueOnce(mockResponse({ result: qa, provider: 'anthropic' }));

  await expect(fetchAIMemo(company)).resolves.toEqual({ memo, source: 'ai', provider: 'anthropic', error: null });
  await expect(askAIAnalyst(company, 'How did sales change?')).resolves.toEqual({
    ...qa, citations: [], grounded: true, ungroundedReason: null, sourcesChecked: [], provider: 'anthropic', error: null
  });
  const calls = global.fetch.mock.calls.map(([url, { method, headers, body }]) => [url, method, headers['Content-Type'], JSON.parse(body)]);
  expect(calls).toEqual([
    [`${API_BASE_URL}/api/ai-analysis`, 'POST', 'application/json', { task: 'memo', ticker: 'TEST' }],
    [`${API_BASE_URL}/api/ai-analysis`, 'POST', 'application/json', { task: 'qa', ticker: 'TEST', question: 'How did sales change?' }]
  ]);
});

test('posts optional workspace valuation with a memo request', async () => {
  const modelContext = {
    impliedPerShare: 40, currentPrice: 50, upsidePct: -20, activeApproaches: ['Discounted cash flow'],
    wacc: 9.5, terminalGrowth: 2.5, exitMultiple: 12
  };
  const memo = { summary: 'Summary', bullThesis: [], bearThesis: [], moat: 'Distribution', risks: [], valuationTakeaway: 'Model below market.' };
  global.fetch.mockResolvedValueOnce(mockResponse({ result: memo, provider: 'groq' }));
  await expect(fetchAIMemo({ ticker: 'TEST' }, modelContext)).resolves.toMatchObject({ memo, provider: 'groq', error: null });
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ task: 'memo', ticker: 'TEST', modelContext });
});

test('structured AI passes through the local fallback flag and label', async () => {
  const company = buildDemoCompanyData('TEST');
  const origin = { provider: 'local', fallback: true, label: 'Local rules-based valuation summary (not AI-generated)' };
  const result = { answer: 'Key figures.', citedMetrics: [] };
  global.fetch.mockResolvedValueOnce(mockResponse({ ...origin, result }));
  await expect(askAIAnalyst(company, 'How did sales change?')).resolves.toEqual({
    ...result, ...origin, citations: [], grounded: true, ungroundedReason: null, sourcesChecked: [], error: null
  });
});

test('company Q&A sends model context and history and returns evidence metadata', async () => {
  const company = buildDemoCompanyData('TEST');
  const modelContext = { dcfAssumptions: { wacc: 10 } };
  const history = [{ role: 'user', content: 'How much debt?' }];
  const result = {
    answer: 'There is not enough evidence.', citedMetrics: [], citations: [], grounded: false,
    ungroundedReason: 'No filings report this.', sourcesChecked: ['Annual statements']
  };
  global.fetch.mockResolvedValueOnce(mockResponse({ result, provider: 'groq' }));
  await expect(askAIAnalyst(company, 'What about this year?', { modelContext, history })).resolves.toEqual({
    ...result, provider: 'groq', error: null
  });
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({
    task: 'qa', ticker: 'TEST', question: 'What about this year?', modelContext, history
  });
});

test('structured AI returns honest error states for unconfigured or empty responses', async () => {
  const company = buildDemoCompanyData('TEST');
  global.fetch.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ code: 'AI_NOT_CONFIGURED', error: 'No key configured' }) })
    .mockResolvedValueOnce(mockResponse({ result: { answer: '', citedMetrics: [] } }));

  await expect(fetchAIMemo(company)).resolves.toEqual({
    memo: null, source: 'unavailable', provider: null, error: 'AI memo unavailable: AI_NOT_CONFIGURED: No key configured'
  });
  await expect(askAIAnalyst(company, 'How did sales change?')).resolves.toEqual({
    answer: null, citedMetrics: [], provider: null, error: 'AI Q&A unavailable: No analyst answer returned'
  });
});
