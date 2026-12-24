import { fireEvent, render, screen, within } from '@testing-library/react';
import { buildDemoCompanyData } from '../../services/api';
import BankerSummaryTab from './BankerSummaryTab';

const demo = buildDemoCompanyData('TEST');
const company = { ...demo, statements: { ...demo.statements, source: 'sec' } };
const originalFetch = global.fetch;

beforeEach(() => { global.fetch = jest.fn(); });
afterEach(() => { global.fetch = originalFetch; });

test('renders the two tables and synchronizes line item and commentary filters', () => {
  render(<BankerSummaryTab companyData={demo} />);
  const pnl = screen.getByRole('table', { name: 'P&L Summary (Down to EBITDA)' });
  const fcf = screen.getByRole('table', { name: 'Free Cash Flow Summary' });
  expect(within(pnl).getByRole('columnheader', { name: 'YoY' })).toBeInTheDocument();
  expect(within(pnl).getByRole('columnheader', { name: 'CAGR' })).toBeInTheDocument();
  const revenueRow = within(pnl).getByRole('row', { name: /^Revenue / });
  expect(within(revenueRow).getAllByRole('cell').at(-1)).toHaveTextContent(/%/);
  const grossMarginRow = within(pnl).getByRole('row', { name: /^Gross Margin / });
  expect(within(grossMarginRow).getAllByRole('cell').at(-1)).toHaveTextContent('—');
  expect(within(revenueRow).getByRole('button')).toHaveTextContent('1');
  expect(screen.getByRole('heading', { name: 'Revenue', exact: true })).toHaveTextContent('1');
  expect(within(fcf).getByRole('rowheader', { name: 'Free Cash Flow' })).toBeInTheDocument();
  expect(screen.getByText('Illustrative Demo Data', { selector: 'div > span' })).toBeInTheDocument();
  fireEvent.click(within(pnl).getByRole('button', { name: 'Revenue', exact: true }));
  const filters = screen.getByRole('group', { name: 'Filter drivers' });
  expect(within(filters).getByRole('button', { name: 'Revenue' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('heading', { name: 'Working Capital' })).not.toBeInTheDocument();
  fireEvent.click(within(filters).getByRole('button', { name: 'Working Capital' }));
  expect(within(fcf).getByRole('button', { name: 'Change in Operating NWC' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Quarterly' }));
  expect(within(pnl).getByRole('columnheader', { name: '2024-12-31' })).toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('shows local backend labeling and source links, then refreshes to offline metrics on failure', async () => {
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({
    provider: 'local', fallback: true, label: 'Local rules-based digest',
    headline: 'Margin benefited from mix.',
    categories: { costAndMargin: { bullets: [
      { text: 'Management cited mix.', sourceType: '10-K', sourceLabel: 'FY 2024 report', url: 'https://www.sec.gov/example' }
    ] } }
  }) }).mockRejectedValueOnce(new Error('Offline'));
  render(<BankerSummaryTab companyData={company} />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading filing commentary');
  expect(await screen.findByText('Local rules-based digest')).toBeInTheDocument();
  expect(screen.queryByText('AI-generated · local')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Primary · 10-K · FY 2024 report' })).toHaveAttribute('href', 'https://www.sec.gov/example');
  expect(screen.getByRole('heading', { name: 'Working Capital' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh Commentary' }));
  expect(await screen.findByText('Reported Financials (Offline Fallback)')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledTimes(2);
});

test('shows explicit empty state without requesting commentary or rendering empty tables', () => {
  render(<BankerSummaryTab companyData={{ ...company, statements: { annual: [], quarterly: [], ltm: null } }} />);
  expect(screen.getByText('No financial statements were reported for this view.')).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Refresh Commentary' })).toBeDisabled();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('filters reported bank drivers without requesting industrial filing commentary', () => {
  const bank = { ...company, industry: 'Banks—Regional' };
  render(<BankerSummaryTab companyData={bank} />);
  const filters = screen.getByRole('group', { name: 'Filter drivers' });
  fireEvent.click(within(filters).getByRole('button', { name: 'Capital & Returns' }));
  expect(screen.getByRole('heading', { name: 'Capital & Returns' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Net Interest Income' })).not.toBeInTheDocument();
  const pnl = screen.getByRole('table', { name: 'P&L Summary (Down to EBITDA)' });
  expect(within(pnl).queryByRole('button', { name: 'Revenue' })).not.toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalled();
});
