import {
  API_BASE_URL,
  buildDemoCompanyData,
  buildDemoCompData,
  fetchAIAssumptions,
  fetchCompanyFinancials,
  fetchComparableCompany,
  fetchDetailedAIInsights
} from './api';

const originalFetch = global.fetch;
const income = [
  { date: '2024-12-31', revenue: 120000000, ebitda: 30000000, netIncome: 10000000 },
  { date: '2023-12-31', revenue: 100000000, ebitda: 22000000 }
];
const balance = [
  { totalCurrentAssets: 30000000, totalCurrentLiabilities: 20000000 },
  { totalCurrentAssets: 25000000, totalCurrentLiabilities: 21000000 }
];
const cashFlow = [
  { capitalExpenditure: -4000000, freeCashFlow: 16000000 },
  { capitalExpenditure: -2000000, freeCashFlow: 12000000 }
];
const profile = [{ companyName: 'Test Company', industry: 'Retail', price: 25, mktCap: 1000000000 }];
const mockResponse = (data) => ({ ok: true, json: async () => data });

beforeEach(() => {
  global.fetch = jest.fn();
});

afterEach(() => {
  global.fetch = originalFetch;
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
  [income, balance, cashFlow, profile].forEach((dataset) => global.fetch.mockResolvedValueOnce(mockResponse(dataset)));

  const result = await fetchCompanyFinancials(' test ');

  expect(global.fetch.mock.calls.map(([url]) => url)).toEqual(
    ['income-statement', 'balance-sheet', 'cash-flow', 'profile'].map((endpoint) => `${API_BASE_URL}/api/${endpoint}/TEST`)
  );
  expect(result).toEqual({
    isDemo: false,
    error: null,
    data: expect.objectContaining({
      ticker: 'TEST',
      name: 'Test Company',
      sharesOutstanding: 40,
      financials: [
        expect.objectContaining({ year: 2023, revenue: 100, capex: 2, nwc: 4, fcf: 12 }),
        expect.objectContaining({ year: 2024, revenue: 120, capex: 4, nwc: 10, fcf: 16 })
      ]
    })
  });
});

test('falls back to demo company data when a required dataset is empty', async () => {
  [income, [], cashFlow, profile].forEach((dataset) => global.fetch.mockResolvedValueOnce(mockResponse(dataset)));

  await expect(fetchCompanyFinancials('test')).resolves.toEqual({
    data: buildDemoCompanyData('TEST'),
    isDemo: true,
    error: 'No balance-sheet data found for TEST'
  });
});

test('falls back to demo company data after a network error', async () => {
  global.fetch.mockRejectedValue(new Error('Network unavailable'));

  await expect(fetchCompanyFinancials('test')).resolves.toEqual({
    data: buildDemoCompanyData('TEST'),
    isDemo: true,
    error: 'Network unavailable'
  });
});

test('fetches and normalizes comparable company data', async () => {
  global.fetch.mockResolvedValueOnce(mockResponse(income)).mockResolvedValueOnce(mockResponse(profile));

  const result = await fetchComparableCompany('test');

  expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([
    `${API_BASE_URL}/api/income-statement/TEST`,
    `${API_BASE_URL}/api/profile/TEST`
  ]);
  expect(result).toEqual({
    isDemo: false,
    error: null,
    data: expect.objectContaining({ ticker: 'TEST', name: 'Test Company', marketCap: 1000, revenue: 120, ebitda: 30, evEbitda: 50 })
  });
});

test('falls back to demo comparable data when the profile is empty', async () => {
  global.fetch.mockResolvedValueOnce(mockResponse(income)).mockResolvedValueOnce(mockResponse([]));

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

test('posts both AI analysis requests and returns assumptions and plain text insights', async () => {
  const company = buildDemoCompanyData('TEST');
  const assumptions = { wacc: 10, terminalGrowth: 2.5, exitMultiple: 12, revenueGrowth: [8, 7, 6, 5, 4] };
  global.fetch.mockResolvedValueOnce(mockResponse({ content: [{ text: JSON.stringify(assumptions) }] }))
    .mockResolvedValueOnce(mockResponse({ content: [{ text: 'Detailed analysis' }] }));

  await expect(fetchAIAssumptions(company)).resolves.toEqual(assumptions);
  await expect(fetchDetailedAIInsights(company)).resolves.toBe('Detailed analysis');
  for (const [url, request] of global.fetch.mock.calls) {
    expect(url).toBe(`${API_BASE_URL}/api/ai-analysis`);
    expect(request.method).toBe('POST');
    expect(JSON.parse(request.body).messages[0].content).toContain('TEST Corporation');
  }
});

test('rejects missing or incomplete AI responses', async () => {
  const company = buildDemoCompanyData('TEST');
  global.fetch.mockResolvedValueOnce(mockResponse({ content: [{ text: '{"wacc": 10}' }] }))
    .mockResolvedValueOnce(mockResponse({ content: [] }));

  await expect(fetchAIAssumptions(company)).rejects.toThrow('Incomplete DCF assumptions returned');
  await expect(fetchDetailedAIInsights(company)).rejects.toThrow('No AI analysis returned');
});
