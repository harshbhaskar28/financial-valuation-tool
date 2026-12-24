import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { API_BASE_URL, buildDemoCompanyData } from './services/api';
import { formatCurrency } from './utils/formatters';
import { calculateDCF } from './utils/valuation/dcf';
import { exportValuationExcel } from './utils/export/excelExport';
import { exportValuationPdf } from './utils/export/pdfExport';

jest.mock('recharts', () => ({ ResponsiveContainer: () => null }));
jest.mock('./utils/export/excelExport', () => ({ exportValuationExcel: jest.fn() }));
jest.mock('./utils/export/pdfExport', () => ({ exportValuationPdf: jest.fn() }));

const originalFetch = global.fetch;
const validAssumptions = { wacc: 10, terminalGrowth: 2.5, exitMultiple: 12, revenueGrowth: [8, 7, 6, 5, 4] };

beforeEach(() => {
  window.localStorage.clear();
  global.fetch = jest.fn((url) => {
    if (url.endsWith('/ai-analysis')) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ content: [{ text: JSON.stringify(validAssumptions) }] })
      });
    }
    return Promise.resolve({ ok: false, status: 503 });
  });
});

afterEach(() => {
  global.fetch = originalFetch;
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

test('renders the search hero without model navigation before a company is loaded', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Financial Analysis & Valuation Tool' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Search Public Company' })).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Valuation views' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Open Full Model' })).not.toBeInTheDocument();
  for (const name of ['Financials', 'DCF Model', 'Comps Analysis', 'Football Field']) {
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  }
  expect(screen.getByRole('button', { name: 'Fetch Data' })).toBeDisabled();
  expect(screen.queryByRole('heading', { name: 'Executive Verdict' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Export Excel' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Export PDF' })).not.toBeInTheDocument();
  expect(screen.queryByText('Demo Data:')).not.toBeInTheDocument();
  expect(screen.queryByText('Recent Tickers:')).not.toBeInTheDocument();
});

test('submits a ticker, falls back inline without an alert, and keeps the demo banner across views', async () => {
  const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {});
  render(<App />);

  const input = screen.getByRole('textbox', { name: 'Ticker symbol' });
  userEvent.type(input, 'aapl');
  expect(input).toHaveValue('AAPL');
  userEvent.click(screen.getByRole('button', { name: 'Fetch Data' }));

  await screen.findByText('Demo Data:');
  const fetchButton = await screen.findByRole('button', { name: 'Fetch Data' });
  expect(fetchButton).toBeEnabled();
  expect(global.fetch.mock.calls.map(([url]) => url)).toContain(`${API_BASE_URL}/api/income-statement/AAPL`);
  expect(screen.getByRole('heading', { name: 'Executive Verdict' })).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Valuation views' })).not.toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Company context' })).getByRole('textbox', { name: 'Ticker symbol' })).toHaveValue('AAPL');
  expect(within(screen.getByRole('region', { name: 'Go deeper into the model' })).getByRole('button', { name: 'P&L & FCF Summary' })).toBeEnabled();
  expect(screen.getByText('Company data is illustrative')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Export Excel' })).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Open Full Model' }));
  expect(screen.getByRole('navigation', { name: 'Valuation views' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Export Excel' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Export PDF' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Financials' })).toBeEnabled();
  userEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
  expect(screen.queryByText(/could not load live financials/i)).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'DCF Model' }));
  expect(screen.getByRole('heading', { name: 'DCF Assumptions' })).toBeInTheDocument();
  expect(screen.getByText(/these starting assumptions use historical financials/i)).toBeInTheDocument();
  expect(screen.getByText('Demo Data:')).toBeInTheDocument();
  expect(alertSpy).not.toHaveBeenCalled();
});

test('downloads Excel and PDF with the current model and reports download errors inline', async () => {
  render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'aapl{enter}');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Fetch Data' })).toBeEnabled());
  userEvent.click(screen.getByRole('button', { name: 'DCF Model' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Forecast Horizon' }), { target: { value: '10' } });
  userEvent.click(screen.getByRole('checkbox', { name: 'Mid-Year Convention' }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Total Debt' }), { target: { value: '500' } });
  userEvent.click(screen.getByRole('button', { name: 'Export Excel' }));
  userEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
  const expected = expect.objectContaining({
    companyData: expect.objectContaining({ ticker: 'AAPL' }),
    dcfAssumptions: expect.objectContaining({ wacc: 10, horizon: 10, midYearConvention: true, totalDebt: 500 }),
    dcfResults: expect.objectContaining({
      pvForecast: expect.any(Number),
      assumptions: expect.objectContaining({ horizon: 10, midYearConvention: true }),
      bridge: expect.objectContaining({ totalDebt: 500, equityValueExitMultiple: expect.any(Number) })
    }),
    sensitivityData: expect.objectContaining({ rowValues: [8, 9, 10, 11, 12], matrix: expect.any(Array) }),
    comps: [],
    aiInsight: expect.any(String),
    isDemoData: true
  });
  await waitFor(() => expect(exportValuationExcel).toHaveBeenCalledWith(expected));
  await waitFor(() => expect(exportValuationPdf).toHaveBeenCalledWith(expected));

  exportValuationPdf.mockImplementationOnce(() => { throw new Error('Download failed'); });
  userEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
  expect(await screen.findByText('Could not export PDF. Please try again.')).toBeInTheDocument();
});

test('restores a recent ticker and lets the user run it again without duplicating the history', async () => {
  const { unmount } = render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'msft{enter}');
  await screen.findByRole('button', { name: 'MSFT' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Fetch Data' })).toBeEnabled());
  unmount();

  render(<App />);
  const recent = screen.getByRole('button', { name: 'MSFT' });
  expect(screen.getByRole('textbox', { name: 'Ticker symbol' })).toHaveValue('');
  userEvent.click(recent);
  await screen.findByText('Demo Data:');
  expect(screen.getByRole('textbox', { name: 'Ticker symbol' })).toHaveValue('MSFT');
  expect(screen.getAllByRole('button', { name: 'MSFT' })).toHaveLength(1);
  expect(await screen.findByRole('button', { name: 'Fetch Data' })).toBeEnabled();
});

test('adds a fallback comparable and reports duplicate tickers inline', async () => {
  render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'aapl{enter}');
  await screen.findByText('Demo Data:');
  userEvent.click(screen.getByRole('button', { name: 'Comps Analysis' }));

  const input = screen.getByPlaceholderText(/enter comp ticker/i);
  expect(screen.getByText(/add comparable companies to see benchmarking analysis/i)).toBeInTheDocument();
  userEvent.type(input, 'meta');
  userEvent.click(screen.getByRole('button', { name: 'Add Comparable' }));
  expect(await screen.findByText('META Corp')).toBeInTheDocument();
  expect(screen.getByText(/using demo data for comparable meta/i)).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Export Excel' }));
  userEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
  const expected = expect.objectContaining({
    comps: [expect.objectContaining({
      ticker: 'META', isDemo: true, evEstimated: false,
      enterpriseValue: expect.any(Number), totalDebt: expect.any(Number), cashAndCashEquivalents: expect.any(Number),
      evEbit: expect.any(Number), pe: expect.any(Number), pFcf: expect.any(Number),
      revenueGrowth: expect.any(Number), ebitdaMargin: expect.any(Number)
    })]
  });
  await waitFor(() => expect(exportValuationExcel).toHaveBeenCalledWith(expected));
  await waitFor(() => expect(exportValuationPdf).toHaveBeenCalledWith(expected));

  userEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
  userEvent.click(screen.getByRole('button', { name: 'Company Search' }));
  expect(screen.queryByText(/using demo data for comparable meta/i)).not.toBeInTheDocument();
  expect(screen.getByText(/includes illustrative demo peer data/i)).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Comps Analysis' }));
  await screen.findByRole('button', { name: 'Load All Suggested' });
  userEvent.type(screen.getByPlaceholderText(/enter comp ticker/i), 'meta');
  userEvent.click(screen.getByRole('button', { name: 'Add Comparable' }));
  expect(screen.getByText(/already in your comparables list/i)).toBeInTheDocument();
  expect(screen.getAllByText('META Corp')).toHaveLength(1);
});

test('loads a suggested peer and remaining peers, then reconciles peer valuations in the football field', async () => {
  render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'aapl{enter}');
  await screen.findByText('Demo Data:');
  userEvent.click(screen.getByRole('button', { name: 'Comps Analysis' }));
  expect(screen.getByRole('row', { name: /AAPL Corporation/i })).toHaveTextContent('$15,500');
  userEvent.click(await screen.findByRole('button', { name: 'MSFT' }));
  expect(await screen.findByText('MSFT Corp')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'MSFT' })).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Load All Suggested' }));
  await screen.findByText('All suggested peers are already added.');

  const [tradingTable] = screen.getAllByRole('table');
  for (const label of ['25th Percentile', 'Median', 'Mean', '75th Percentile']) {
    expect(within(tradingTable).getByRole('row', { name: new RegExp(`^${label}`) })).toHaveTextContent(/\d+\.\d+x/);
  }
  expect(within(tradingTable).getByRole('row', { name: /^Median/ }).textContent.replace('Median', ''))
    .not.toBe(within(tradingTable).getByRole('row', { name: /^Mean/ }).textContent.replace('Mean', ''));

  userEvent.click(screen.getByRole('button', { name: 'Football Field' }));
  expect(screen.getByRole('heading', { name: 'Valuation Football Field' })).toBeInTheDocument();
  for (const row of ['DCF (Exit Multiple)', 'DCF (Perpetuity Growth)', 'Comps (EV/EBITDA)', '52-Week Range', 'Dividend Discount Model']) {
    expect(screen.getByRole('rowheader', { name: row })).toBeInTheDocument();
  }
  const midInput = screen.getByRole('spinbutton', { name: 'P/E mid multiple' });
  userEvent.type(midInput, '60');
  expect(screen.getByRole('row', { name: /^Historical P\/E/ })).toHaveTextContent('$145.20');
  userEvent.click(screen.getByRole('button', { name: 'Comps Analysis' }));
  userEvent.click(screen.getByRole('button', { name: 'Football Field' }));
  expect(screen.getByRole('spinbutton', { name: 'P/E mid multiple' })).toHaveValue(60);
});

test('clears peer rows and the pending comparable ticker when the target changes', async () => {
  render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'aapl{enter}');
  await screen.findByText('Demo Data:');
  userEvent.click(screen.getByRole('button', { name: 'Comps Analysis' }));
  userEvent.click(await screen.findByRole('button', { name: 'MSFT' }));
  await screen.findByText('MSFT Corp');
  userEvent.type(screen.getByPlaceholderText(/enter comp ticker/i), 'META');

  userEvent.click(screen.getByRole('button', { name: 'Company Search' }));
  const input = screen.getByRole('textbox', { name: 'Ticker symbol' });
  userEvent.clear(input);
  userEvent.type(input, 'nvda{enter}');
  await screen.findByText('NVDA Corporation (NVDA)');

  userEvent.click(screen.getByRole('button', { name: 'Comps Analysis' }));
  await screen.findByRole('button', { name: 'AMD' });
  expect(screen.queryByText('MSFT Corp')).not.toBeInTheDocument();
  expect(screen.getByPlaceholderText(/enter comp ticker/i)).toHaveValue('');
  userEvent.click(screen.getByRole('button', { name: 'Football Field' }));
  expect(screen.queryByRole('rowheader', { name: 'Comps (EV/EBITDA)' })).not.toBeInTheDocument();
});

test('uses equity-bridged DCF prices for the football field, including edited bridge inputs and WACC ranges', async () => {
  render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'aapl{enter}');
  await screen.findByText('Demo Data:');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Fetch Data' })).toBeEnabled());
  userEvent.click(screen.getByRole('button', { name: 'DCF Model' }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Cash & Equivalents' }), { target: { value: '1600' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Preferred Stock' }), { target: { value: '25' } });
  userEvent.click(screen.getByRole('button', { name: 'Football Field' }));

  const company = buildDemoCompanyData('AAPL');
  const models = [11, 10, 9].map((wacc) => calculateDCF(company, {
    ...validAssumptions, wacc, cashAndEquivalents: 1600, preferredStock: 25
  }));
  for (const [label, key] of [
    ['Exit Multiple', 'npvPerShareExitMultiple'], ['Perpetuity Growth', 'npvPerSharePerpetuity']
  ]) {
    const row = screen.getByRole('row', { name: (name) => name.startsWith(`DCF (${label})`) });
    const cells = within(row).getAllByRole('cell');
    models.forEach((model, index) => expect(cells[index]).toHaveTextContent(formatCurrency(model[key], 2)));
  }

  userEvent.click(screen.getByRole('button', { name: 'DCF Model' }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Shares Outstanding (millions)' }), { target: { value: '0' } });
  userEvent.click(screen.getByRole('button', { name: 'Football Field' }));
  expect(screen.queryByRole('rowheader', { name: /^DCF/ })).not.toBeInTheDocument();
  expect(screen.getByRole('rowheader', { name: '52-Week Range' })).toBeInTheDocument();
});

test('keeps a positive DCF midpoint when a WACC sensitivity endpoint is negative', async () => {
  const company = buildDemoCompanyData('AAPL');
  const priceAt = (wacc, totalDebt) => calculateDCF(company, {
    ...validAssumptions, wacc, totalDebt
  });
  const totalDebt = company.cashAndCashEquivalents
    + (priceAt(10, 0).evExitMultiple + priceAt(11, 0).evExitMultiple) / 2;
  const mid = priceAt(10, totalDebt).npvPerShareExitMultiple;
  expect(mid).toBeGreaterThan(0);
  expect(priceAt(11, totalDebt).npvPerShareExitMultiple).toBeLessThan(0);

  render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'aapl{enter}');
  await screen.findByText('Demo Data:');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Fetch Data' })).toBeEnabled());
  userEvent.click(screen.getByRole('button', { name: 'DCF Model' }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Total Debt' }), { target: { value: String(totalDebt) } });
  userEvent.click(screen.getByRole('button', { name: 'Football Field' }));

  const row = screen.getByRole('row', { name: /^DCF \(Exit Multiple\)/ });
  const [lowCell, midCell, highCell] = within(row).getAllByRole('cell');
  expect(lowCell).toHaveTextContent(formatCurrency(mid, 2));
  expect(midCell).toHaveTextContent(formatCurrency(mid, 2));
  expect(highCell).toHaveTextContent(formatCurrency(priceAt(9, totalDebt).npvPerShareExitMultiple, 2));
});

test('shows an EV/Revenue model-implied value when AI-assisted DCF does not contribute', async () => {
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({
    profile: { name: 'Growth Co' },
    quote: { price: 22, currency: 'USD', sharesOutstanding: 10e6, marketCap: 220e6 },
    financials: { source: 'sec', currency: 'USD', annual: [{
      date: '2024-12-31', period: 'FY', missingStatements: [],
      incomeStatement: {
        revenue: 100e6, grossProfit: 20e6, operatingExpenses: 60e6, ebit: -40e6,
        ebitda: -36e6, netIncome: -50e6, depreciationAndAmortization: 4e6
      },
      balanceSheet: {
        totalCurrentAssets: 40e6, totalCurrentLiabilities: 14e6,
        cashAndCashEquivalents: 20e6, shortTermInvestments: 2e6, shortTermDebt: 6e6
      },
      cashFlow: { freeCashFlow: -60e6, operatingCashFlow: -50e6, capitalExpenditure: 10e6 }
    }, {
      date: '2023-12-31', period: 'FY', missingStatements: [],
      incomeStatement: { revenue: 80e6, ebit: -35e6, ebitda: -32e6 },
      cashFlow: { freeCashFlow: 5e6, operatingCashFlow: 10e6 }
    }], quarterly: [], ltm: null }
  }) });
  render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'growth{enter}');
  expect(await screen.findByText('AI-assisted DCF assumptions are available, but DCF does not contribute to the model-implied value.')).toBeInTheDocument();
  expect(screen.queryByText('AI-powered DCF assumptions generated.')).not.toBeInTheDocument();
  const estimate = within(screen.getByRole('region', { name: 'Model-Implied Value' }));
  expect(estimate.getByText('1 of 3 valuation approaches active')).toBeInTheDocument();
  expect(estimate.getByText(/Independent EV\/Revenue benchmark: 2\.10× midpoint/)).toBeInTheDocument();
  expect(estimate.getByText(/General baseline assumption of 2\.00×, adjusted for 25\.0% YoY revenue growth and 20\.0% gross margin/)).toBeInTheDocument();
  expect(estimate.getByText(/Net debt is unavailable, so EV\/Revenue assumes a zero net-debt adjustment/)).toBeInTheDocument();
  expect(estimate.getByText('$21.00')).toBeInTheDocument();
  expect(estimate.getByText('$22.00')).toBeInTheDocument();
  const risks = within(screen.getByRole('region', { name: 'Key Thesis Risks' }));
  expect(risks.getByText('Reported operating loss:')).toBeInTheDocument();
  expect(risks.getByText('Operating margin -40.0%')).toBeInTheDocument();
  expect(risks.getByText('Cash flow:')).toBeInTheDocument();
  expect(risks.getByText('Free cash flow was negative (−$60.0M). Operating cash flow was negative (−$50.0M).')).toBeInTheDocument();
  expect(risks.getByText('Free cash flow change:')).toBeInTheDocument();
  expect(risks.getByText('−$65.0M YoY')).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Football Field' }));
  const row = screen.getByRole('row', { name: /^EV\/Revenue \(Fundamentals Benchmark\)/ });
  expect(within(row).getAllByRole('cell')[1]).toHaveTextContent('$21.00');
  fireEvent.change(screen.getByRole('spinbutton', { name: 'EV/Revenue mid multiple' }), { target: { value: '2.4' } });
  expect(within(row).getAllByRole('cell')[1]).toHaveTextContent('$24.00');
});

test('loads live data and reports unavailable AI without substituting fake analysis', async () => {
  global.fetch.mockResolvedValueOnce({ ok: false, status: 404 })
    .mockResolvedValueOnce({ ok: true, json: async () => [{
      date: '2024-12-31', revenue: 100e6, grossProfit: 60e6, operatingExpenses: 25e6,
      ebitda: 40e6, ebit: 35e6, depreciationAndAmortization: 5e6
    }] })
    .mockResolvedValueOnce({ ok: true, json: async () => [{ totalCurrentAssets: 5000000, totalDebt: 32000000, cashAndCashEquivalents: 12000000 }] })
    .mockResolvedValueOnce({ ok: true, json: async () => [{ freeCashFlow: 0 }] })
    .mockResolvedValueOnce({ ok: true, json: async () => [{ companyName: 'Live Co', mktCap: 200000000, price: 20 }] })
    .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ code: 'AI_BILLING_ERROR', error: 'Your credit balance is too low to access the Anthropic API' }) })
    .mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({ code: 'AI_AUTH_ERROR', error: 'AI provider authentication failed' }) });
  render(<App />);

  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'live{enter}');
  expect(await screen.findByText('Using baseline assumptions derived from historical fundamentals.')).toBeInTheDocument();
  expect(screen.queryByText(/AI_BILLING_ERROR|credit balance|Anthropic/i)).not.toBeInTheDocument();
  const estimate = within(screen.getByRole('region', { name: 'Preliminary Model-Implied Value' }));
  expect(estimate.getByText('Baseline assumptions')).toBeInTheDocument();
  expect(estimate.getByText(/WACC .* Terminal growth .* Exit multiple/)).toBeInTheDocument();
  expect(estimate.getByText('2 of 3 valuation approaches active')).toBeInTheDocument();
  expect(estimate.getByRole('button', { name: 'Add Comps' })).toBeEnabled();
  expect(screen.queryByText('Demo Data:')).not.toBeInTheDocument();
  expect(screen.queryByText(/AI-powered DCF assumptions generated|Claude/i)).not.toBeInTheDocument();

  userEvent.click(estimate.getByRole('button', { name: 'Tune in DCF' }));
  expect(screen.getByText('Using baseline assumptions derived from historical fundamentals. Customize any driver in the DCF Model.')).toBeInTheDocument();
  expect(screen.queryByText(/AI_BILLING_ERROR|credit balance|Anthropic/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/AI-Generated DCF Assumptions|Claude/i)).not.toBeInTheDocument();

  const wacc = () => screen.getByRole('spinbutton', { name: 'WACC (%)' });
  const baselineWacc = wacc().value;
  fireEvent.change(wacc(), { target: { value: String(Number(baselineWacc) + 1) } });
  userEvent.click(screen.getByRole('button', { name: 'Company Search' }));
  expect(screen.getByText('Customized assumptions')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Preliminary Model-Implied Value' })).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Tune in DCF' }));
  fireEvent.change(wacc(), { target: { value: baselineWacc } });
  userEvent.click(screen.getByRole('button', { name: 'Company Search' }));
  expect(screen.getByRole('heading', { name: 'Preliminary Model-Implied Value' })).toBeInTheDocument();
  expect(screen.getByText('Baseline assumptions')).toBeInTheDocument();

  userEvent.click(screen.getByRole('button', { name: 'Financials' }));
  expect(screen.getByRole('heading', { name: 'Historical Financials - Live Co' })).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Generate Investment Memo' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The investment memo is unavailable right now. Please try again later.');
  expect(screen.queryByText(/AI_AUTH_ERROR|provider authentication failed/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('article', { name: 'LIVE investment memo' })).not.toBeInTheDocument();
  expect(screen.queryByText(/free cash flow generation is strong/i)).not.toBeInTheDocument();

  userEvent.click(screen.getByRole('button', { name: 'Comps Analysis' }));
  await screen.findByText('No suggestions available. Enter a peer ticker below.');
  const target = screen.getByRole('row', { name: /Live Co/ });
  expect(within(target).getByRole('cell', { name: '$220' })).toBeInTheDocument();
});

test('labels missing statements as partial and keeps their warnings visible on data tabs', async () => {
  global.fetch.mockResolvedValueOnce({ ok: false, status: 404 })
    .mockResolvedValueOnce({ ok: true, json: async () => [{ date: '2024-12-31', revenue: 100000000 }] })
    .mockResolvedValueOnce({ ok: true, json: async () => [] })
    .mockResolvedValueOnce({ ok: true, json: async () => [] })
    .mockResolvedValueOnce({ ok: true, json: async () => [{ companyName: 'Partial Co' }] });
  render(<App />);

  const input = screen.getByRole('textbox', { name: 'Ticker symbol' });
  userEvent.type(input, 'part{enter}');
  expect(await screen.findByRole('heading', { name: 'Data Loaded with Partial Financial Statements' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /data loaded successfully/i })).not.toBeInTheDocument();
  expect(screen.queryByText('Demo Data:')).not.toBeInTheDocument();
  expect(screen.getByText(/balance sheet data was unavailable/i)).toBeInTheDocument();
  expect(screen.getByText(/cash flow statement data was unavailable/i)).toBeInTheDocument();
  await screen.findByRole('button', { name: 'Fetch Data' });

  userEvent.click(screen.getByRole('button', { name: 'Financials' }));
  expect(screen.getByRole('heading', { name: 'Historical Financials - Partial Co' })).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Partial financial statements for PART.');
  expect(screen.getByRole('status')).toHaveTextContent('Balance sheet data was unavailable; working capital defaults to $0.');
  expect(screen.getByRole('status')).toHaveTextContent('Cash flow statement data was unavailable; CapEx and FCF default to $0.');
  expect(screen.queryByRole('button', { name: 'Dismiss notification' })).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
  await waitFor(() => expect(exportValuationPdf).toHaveBeenCalledWith(expect.objectContaining({
    dataWarnings: [
      'Balance sheet data was unavailable; working capital defaults to $0.',
      'Cash flow statement data was unavailable; CapEx and FCF default to $0.'
    ]
  })));

  userEvent.click(screen.getByRole('button', { name: 'Football Field' }));
  expect(screen.getByText('No valid valuation ranges are available for this company.')).toBeInTheDocument();
  expect(screen.queryByRole('rowheader', { name: 'Dividend Discount Model' })).not.toBeInTheDocument();

  userEvent.click(screen.getByRole('button', { name: 'Company Search' }));
  const nextInput = screen.getByRole('textbox', { name: 'Ticker symbol' });
  userEvent.clear(nextInput);
  userEvent.type(nextInput, 'demo{enter}');
  expect(await screen.findByText('Demo Data:')).toBeInTheDocument();
  expect(screen.queryByText(/partial financial statements for part/i)).not.toBeInTheDocument();
  await screen.findByRole('button', { name: 'Fetch Data' });
});

test('loads the unified endpoint and scopes the memo and Q&A history to the searched company', async () => {
  const period = {
    date: '2024-12-31', period: 'FY',
    incomeStatement: { revenue: 120e6, grossProfit: 60e6, operatingExpenses: 20e6, ebitda: 30e6, depreciationAndAmortization: 4e6 },
    balanceSheet: {
      totalCurrentAssets: 30e6, totalCurrentLiabilities: 14e6, totalDebt: 45e6,
      cashAndCashEquivalents: 8e6, shortTermInvestments: 2e6, shortTermDebt: 6e6
    },
    cashFlow: { capitalExpenditure: 4e6, freeCashFlow: 15e6 }
  };
  const respond = (data) => Promise.resolve({ ok: true, json: async () => data });
  global.fetch.mockImplementation((url, request) => {
    if (url.endsWith('/company/FIRST')) return respond({
      profile: { name: 'First Co' }, quote: { price: 25, currency: 'USD', sharesOutstanding: 10e6, marketCap: 250e6 },
      financials: { source: 'sec', currency: 'USD', annual: [period], quarterly: [], ltm: null },
      analystConsensus: { mean: 30, currency: 'USD' }
    });
    if (url.endsWith('/company/NEXT')) return respond({
      profile: { name: 'Next Co' }, quote: { price: 12, currency: 'USD' },
      financials: { annual: [], quarterly: [], ltm: null },
      warnings: ['Financial statements unavailable']
    });
    if (url.endsWith('/ai-analysis')) {
      const { task } = JSON.parse(request.body);
      if (task === 'memo') return respond({ provider: 'anthropic', result: {
        summary: 'First Co memo.', bullThesis: [], bearThesis: [], moat: 'Moat', risks: ['Customer concentration.'], valuationTakeaway: 'Takeaway'
      } });
      if (task === 'qa') return respond({ provider: 'anthropic', result: { answer: 'First Co answer.', citedMetrics: ['FY 2024 Revenue'] } });
      return respond({ content: [{ text: JSON.stringify(validAssumptions) }] });
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'first{enter}');
  await screen.findByText('AI-powered DCF assumptions generated.');
  expect(global.fetch).toHaveBeenCalledWith(`${API_BASE_URL}/api/company/FIRST`, undefined);
  expect(screen.getByRole('heading', { name: 'Executive Verdict' })).toBeInTheDocument();
  const value = within(screen.getByRole('region', { name: 'Model-Implied Value' }));
  expect(value.getByText('$25.00')).toBeInTheDocument();
  expect(value.getByText('$30.00')).toBeInTheDocument();
  expect(value.getByText('20.0% upside')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Key Business Drivers' })).getByText('Revenue: $120.0M.')).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Generate Investment Memo' }));
  expect(await screen.findByText('First Co memo.')).toBeInTheDocument();
  const memoRequests = () => global.fetch.mock.calls.flatMap(([url, request]) => {
    if (!url.endsWith('/ai-analysis')) return [];
    const body = JSON.parse(request.body);
    return body.task === 'memo' ? [body] : [];
  });
  const [{ modelContext }] = memoRequests();
  expect(modelContext).toMatchObject({
    impliedPerShare: expect.any(Number), currentPrice: 25,
    activeApproaches: expect.arrayContaining(['Discounted cash flow']),
    wacc: 10, terminalGrowth: 2.5, exitMultiple: 12
  });
  expect(modelContext.upsidePct).toBeCloseTo((modelContext.impliedPerShare / 25 - 1) * 100);
  expect(value.getAllByText(`$${modelContext.impliedPerShare.toFixed(2)}`).length).toBeGreaterThan(0);
  expect(within(screen.getByRole('region', { name: 'Key Thesis Risks' })).getByText('Customer concentration.')).toBeInTheDocument();
  const verdictResearch = within(screen.getByRole('region', { name: 'Valuation and company questions' }));
  expect(verdictResearch.getByRole('region', { name: 'Model-Implied Value' })).toBeInTheDocument();
  const chat = within(verdictResearch.getByRole('region', { name: 'FIRST company Q&A' }));
  expect(screen.queryByRole('button', { name: 'Ask about FIRST' })).not.toBeInTheDocument();
  userEvent.click(chat.getByRole('button', { name: 'What was annual free cash flow?' }));
  expect(await screen.findByText('FY 2024 Revenue')).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Financials' }));
  userEvent.click(screen.getByRole('button', { name: 'Generate Investment Memo' }));
  await waitFor(() => expect(memoRequests()).toHaveLength(2));
  expect(memoRequests()[1]).toEqual({ task: 'memo', ticker: 'FIRST', modelContext });
  await screen.findByRole('button', { name: 'Generate Investment Memo' });
  userEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
  await waitFor(() => expect(exportValuationPdf).toHaveBeenCalledWith(expect.objectContaining({
    aiInsight: 'First Co memo.'
  })));
  userEvent.click(screen.getByRole('button', { name: 'DCF Model' }));
  expect(screen.getByRole('spinbutton', { name: 'Total Debt' })).toHaveValue(45);
  expect(screen.getByRole('spinbutton', { name: 'Cash & Equivalents' })).toHaveValue(8);
  expect(screen.getByRole('spinbutton', { name: 'Operating NWC / Revenue (%) 2025' })).toHaveValue(10);
  userEvent.click(screen.getByRole('button', { name: 'Financials' }));
  expect(screen.getByText('First Co memo.')).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Ask about FIRST' }));
  expect(screen.getByText('First Co answer.')).toBeInTheDocument();

  userEvent.click(screen.getByRole('button', { name: 'Company Search' }));
  const input = screen.getByRole('textbox', { name: 'Ticker symbol' });
  userEvent.clear(input);
  userEvent.type(input, 'next{enter}');
  await screen.findByText('Next Co (NEXT)');
  expect(screen.queryByText('Demo Data:')).not.toBeInTheDocument();
  expect(screen.getByText('There aren’t enough reported metrics to identify business drivers.')).toBeInTheDocument();
  expect(screen.getByText('No analyst consensus target was provided for this company.')).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Exports' }));
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  userEvent.click(screen.getByRole('button', { name: 'Export Excel' }));
  userEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
  const expected = expect.objectContaining({
    companyData: expect.objectContaining({ ticker: 'NEXT' }), dcfResults: null, sensitivityData: null, aiInsight: ''
  });
  await waitFor(() => expect(exportValuationExcel).toHaveBeenCalledWith(expected));
  await waitFor(() => expect(exportValuationPdf).toHaveBeenCalledWith(expected));
  userEvent.click(screen.getByRole('button', { name: 'Financials' }));
  expect(screen.getByText('No financial statements were reported for this view.')).toBeInTheDocument();
  expect(screen.queryByText('First Co memo.')).not.toBeInTheDocument();
  expect(screen.queryByText('First Co answer.')).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Comps Analysis' }));
  expect(await screen.findByRole('rowheader', { name: /Next Co.*Target/ })).toBeInTheDocument();
});

test('keeps non-DCF Football Field methods when CapEx is missing', async () => {
  const period = {
    date: '2024-12-31', period: 'FY',
    incomeStatement: {
      revenue: 120e6, grossProfit: 60e6, operatingExpenses: 20e6,
      ebitda: 30e6, ebit: 26e6, depreciationAndAmortization: 4e6
    },
    balanceSheet: { totalCurrentAssets: 15e6, totalCurrentLiabilities: 10e6 }
  };
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({
    profile: { name: 'Missing CapEx Co' },
    quote: { price: 25, currency: 'USD', sharesOutstanding: 10e6, marketCap: 250e6, fiftyTwoWeekHigh: 30, fiftyTwoWeekLow: 20 },
    financials: { currency: 'USD', annual: [period], quarterly: [], ltm: null }
  }) });

  render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'nocapex{enter}');
  await screen.findByText('Missing CapEx Co (NOCAPEX)');
  expect(screen.getByRole('heading', { name: 'Preliminary Model-Implied Value' })).toBeInTheDocument();
  expect(screen.getByText('1 of 3 valuation approaches active')).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Football Field' }));
  expect(screen.getByRole('rowheader', { name: '52-Week Range' })).toBeInTheDocument();
  expect(screen.queryByRole('rowheader', { name: /^DCF/ })).not.toBeInTheDocument();
});

test('shows the bank verdict, opens the bank model, and exports edited bank P/E bounds', async () => {
  const period = {
    date: '2025-12-31', period: 'FY',
    incomeStatement: {
      revenue: 120e6, grossProfit: 90e6, operatingExpenses: 60e6, ebitda: 30e6, depreciationAndAmortization: 5e6,
      netInterestIncome: 90e6, noninterestIncome: 30e6, noninterestExpense: 70e6,
      provisionForCreditLosses: 12e6, netIncomeToCommon: 20e6
    },
    balanceSheet: { totalEquity: 125e6, totalAssets: 1000e6, goodwill: 10e6, preferredStock: 10e6,
      totalCurrentAssets: 100e6, totalCurrentLiabilities: 50e6 },
    cashFlow: { capitalExpenditure: 4e6, operatingCashFlow: -84159e6, freeCashFlow: -84163e6 }
  };
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({
    profile: { name: 'Test Regional Bank', industry: 'Banks—Regional' },
    quote: { price: 30, currency: 'USD', sharesOutstanding: 10e6, beta: 1.15 },
    financials: { currency: 'USD', annual: [period], quarterly: [], ltm: null }
  }) });
  render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'usb{enter}');
  expect(await screen.findByText('Bank Valuation Framework')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Model-Implied Value' })).toBeInTheDocument();
  expect(screen.getByText('3 of 3 valuation approaches active')).toBeInTheDocument();
  expect(screen.getByText('Equally weighted: Excess Return Model · P/TBV vs. ROTCE · P/E Multiple')).toBeInTheDocument();
  expect(screen.getByText(/ROTCE 19.0% · TBV\/sh \$10.50 \(est.\) · Cost of Equity 10.0%/)).toBeInTheDocument();
  const risks = within(screen.getByRole('region', { name: 'Key Thesis Risks' }));
  expect(risks.getAllByRole('listitem')).toHaveLength(4);
  expect(risks.getByText(/Rate sensitivity: NII was \$90.0M/)).toBeInTheDocument();
  expect(risks.queryByText(/cash burn|cash flow/i)).not.toBeInTheDocument();
  expect(global.fetch.mock.calls.some(([url]) => url.endsWith('/ai-analysis'))).toBe(false);

  userEvent.click(screen.getByRole('button', { name: 'Inspect bank model' }));
  expect(screen.getByRole('heading', { name: 'Bank Valuation Methods' })).toBeInTheDocument();
  fireEvent.change(screen.getByRole('spinbutton', { name: 'P/E high multiple' }), { target: { value: '15' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'P/E mid multiple' }), { target: { value: '14' } });
  userEvent.click(screen.getByRole('button', { name: 'Bank Model' }));
  expect(screen.getByRole('heading', { name: 'Bank Valuation Model' })).toBeInTheDocument();
  expect(screen.getByText('$28.00 / share')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'DCF Assumptions' })).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Export Excel' }));
  await waitFor(() => expect(exportValuationExcel).toHaveBeenCalledWith(expect.objectContaining({
    dcfResults: null, sensitivityData: null, historicalBands: { pe: { mid: '14', high: '15' } }
  })));
  userEvent.click(screen.getByRole('button', { name: 'Open Football Field & Bank Valuation' }));
  expect(screen.getByRole('heading', { name: 'Bank Valuation Methods' })).toBeInTheDocument();
});

test('does not present DCF or target trading multiples in mismatched currencies', async () => {
  const period = {
    date: '2024-12-31', period: 'FY',
    incomeStatement: { revenue: 120e6, grossProfit: 60e6, operatingExpenses: 20e6, ebitda: 30e6, depreciationAndAmortization: 4e6 },
    balanceSheet: { totalCurrentAssets: 15e6, totalCurrentLiabilities: 10e6 },
    cashFlow: { capitalExpenditure: 4e6 }
  };
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({
    profile: { name: 'Dual Currency Co' },
    quote: { price: 25, currency: 'USD', sharesOutstanding: 10e6, marketCap: 250e6, enterpriseValue: 300e6 },
    financials: { currency: 'EUR', annual: [period], quarterly: [], ltm: null }
  }) });

  render(<App />);
  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'dual{enter}');
  await screen.findByText('Dual Currency Co (DUAL)');
  expect(screen.getByText('The model cannot compare prices when the reporting and quote currencies differ.')).toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledTimes(1);
  userEvent.click(screen.getByRole('button', { name: 'DCF Model' }));
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  expect(screen.getByText(/reporting currency \(EUR\) differs from the quote currency \(USD\)/)).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'DCF Assumptions' })).not.toBeInTheDocument();

  userEvent.click(screen.getByRole('button', { name: 'Comps Analysis' }));
  await screen.findByText('Target trading multiples and implied valuation are unavailable because the reporting and quote currencies differ.');
  const row = within(screen.getByRole('row', { name: /Dual Currency Co.*Target/ }));
  expect(row.getByRole('cell', { name: '$250' })).toBeInTheDocument();
  expect(row.getByRole('cell', { name: '$300' })).toBeInTheDocument();
  expect(row.getByRole('cell', { name: 'EUR 120' })).toBeInTheDocument();
  expect(row.getAllByRole('cell').slice(5, 10).map((cell) => cell.textContent)).toEqual(Array(5).fill('—'));
  userEvent.click(screen.getByRole('button', { name: 'Football Field' }));
  expect(screen.getByText(/Football Field is unavailable because the reporting currency differs/)).toBeInTheDocument();
});
