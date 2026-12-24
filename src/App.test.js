import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { API_BASE_URL } from './services/api';

jest.mock('recharts', () => ({ ResponsiveContainer: () => null }));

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
  jest.restoreAllMocks();
});

test('renders the heading and navigation with data views disabled until a company is loaded', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Financial Analysis & Valuation Tool' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Company Search' })).toBeEnabled();
  for (const name of ['Financials', 'DCF Model', 'Comps Analysis']) {
    expect(screen.getByRole('button', { name })).toBeDisabled();
  }
  expect(screen.getByRole('button', { name: 'Fetch Data' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument();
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
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Financials' })).toBeEnabled();
  userEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
  expect(screen.queryByText(/could not load live financials/i)).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'DCF Model' }));
  expect(screen.getByRole('heading', { name: 'DCF Assumptions' })).toBeInTheDocument();
  expect(screen.getByText('Demo Data:')).toBeInTheDocument();
  expect(alertSpy).not.toHaveBeenCalled();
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

  userEvent.type(input, 'meta');
  userEvent.click(screen.getByRole('button', { name: 'Add Comparable' }));
  expect(screen.getByText(/already in your comparables list/i)).toBeInTheDocument();
  expect(screen.getAllByText('META Corp')).toHaveLength(1);
});

test('loads live data and reports unavailable AI without substituting fake analysis', async () => {
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => [{ date: '2024-12-31', revenue: 100000000 }] })
    .mockResolvedValueOnce({ ok: true, json: async () => [{ totalCurrentAssets: 5000000 }] })
    .mockResolvedValueOnce({ ok: true, json: async () => [{ freeCashFlow: 4000000 }] })
    .mockResolvedValueOnce({ ok: true, json: async () => [{ companyName: 'Live Co' }] })
    .mockResolvedValue({ ok: false, status: 503 });
  render(<App />);

  userEvent.type(screen.getByRole('textbox', { name: 'Ticker symbol' }), 'live{enter}');
  await screen.findByText('AI assumptions are unavailable. Using default DCF assumptions.');
  expect(screen.queryByText('Demo Data:')).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Financials' }));
  expect(screen.getByRole('heading', { name: 'Historical Financials - Live Co' })).toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Generate AI Insights' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('AI insights are temporarily unavailable.');
  expect(screen.queryByText('AI-Powered Financial Analysis')).not.toBeInTheDocument();
});
