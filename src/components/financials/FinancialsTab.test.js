import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BarChart, LineChart } from 'recharts';
import { askAIAnalyst, buildDemoCompanyData, fetchAIMemo } from '../../services/api';
import { useAnalyst } from './AiMemoPanel';
import FinancialsTab from './FinancialsTab';

jest.mock('recharts', () => {
  const Empty = () => null;
  return {
    ResponsiveContainer: ({ children }) => children,
    BarChart: jest.fn(Empty),
    LineChart: jest.fn(Empty),
    Bar: Empty, CartesianGrid: Empty, Legend: Empty, Line: Empty, Tooltip: Empty, XAxis: Empty, YAxis: Empty
  };
});
jest.mock('../../services/api', () => ({
  ...jest.requireActual('../../services/api'),
  askAIAnalyst: jest.fn(),
  fetchAIMemo: jest.fn()
}));

function Explorer({ company }) {
  const analyst = useAnalyst(company);
  return <FinancialsTab companyData={company} analyst={analyst} />;
}

const choose = (name) => userEvent.click(screen.getByRole('button', { name }));
const cells = (table, row) =>
  within(within(screen.getByRole('table', { name: table })).getByRole('row', { name: row })).getAllByRole('cell');

beforeEach(() => jest.clearAllMocks());

test('switches across all three statements and the annual, quarterly and LTM views', () => {
  render(<Explorer company={buildDemoCompanyData('DEMO')} />);
  expect(screen.getByRole('table', { name: 'Income Statement' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'FY 2020' })).toBeInTheDocument();
  choose('Balance Sheet');
  expect(screen.getByRole('rowheader', { name: 'Total Assets' })).toBeInTheDocument();
  choose('Cash Flow');
  expect(screen.getByRole('rowheader', { name: 'Operating Cash Flow' })).toBeInTheDocument();
  choose('Quarterly');
  expect(screen.getByRole('columnheader', { name: '2023-03-31' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: '2024-12-31' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Quarterly Trends' })).toBeInTheDocument();
  choose('LTM');
  expect(screen.getByRole('columnheader', { name: 'LTM · 2024-12-31' })).toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: 'FY 2024' })).not.toBeInTheDocument();
  choose('Annual + LTM');
  expect(screen.getByRole('columnheader', { name: 'LTM · 2024-12-31' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'FY 2024' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Annual + LTM Trends' })).toBeInTheDocument();
});

test('passes the selected periods and the actual LTM data to all four charts', () => {
  const company = buildDemoCompanyData('DEMO');
  company.statements.ltm = {
    ...company.statements.ltm,
    incomeStatement: { ...company.statements.ltm.incomeStatement, revenue: 1600 },
    cashFlow: { ...company.statements.ltm.cashFlow, freeCashFlow: 300 }
  };
  const expectTrends = (label, periods, ltmPoints = []) => {
    expect(screen.getByRole('heading', { name: label })).toBeInTheDocument();
    for (const chart of [LineChart, BarChart]) {
      const calls = chart.mock.calls.slice(-2);
      expect(calls).toHaveLength(2);
      for (const [{ data }] of calls) {
        expect(data.map(({ name }) => name)).toEqual(periods);
        expect(data.filter(({ name }) => name === 'LTM')).toEqual(ltmPoints);
      }
    }
  };
  const annual = ['FY 2020', 'FY 2021', 'FY 2022', 'FY 2023', 'FY 2024'];
  const ltmPoints = [expect.objectContaining({ name: 'LTM', revenue: 1600, freeCashFlow: 300 })];
  render(<Explorer company={company} />);
  expectTrends('Annual Trends', annual);
  choose('Quarterly');
  expectTrends('Quarterly Trends', company.statements.quarterly.map(({ date }) => date));
  choose('LTM');
  expectTrends('LTM Trends', ['LTM'], ltmPoints);
  choose('Annual + LTM');
  expectTrends('Annual + LTM Trends', [...annual, 'LTM'], ltmPoints);
});

test('returns to an available view when refreshed company data no longer has LTM', () => {
  const company = buildDemoCompanyData('DEMO');
  const { rerender } = render(<Explorer company={company} />);
  choose('LTM');
  expect(screen.getByRole('columnheader', { name: 'LTM · 2024-12-31' })).toBeInTheDocument();
  rerender(<Explorer company={{ ...company, statements: { ...company.statements, ltm: null } }} />);
  expect(screen.getByRole('button', { name: 'LTM' })).toBeDisabled();
  expect(screen.getByRole('columnheader', { name: 'FY 2024' })).toBeInTheDocument();
});

test('updates display modes and compares equivalent quarters or trailing years', () => {
  render(<Explorer company={buildDemoCompanyData('DEMO')} />);
  expect(cells('Income Statement', /^Revenue /)[0]).toHaveTextContent('$1,000.0');
  choose('Common-Size (%)');
  expect(cells('Income Statement', /^Gross Profit /)[0]).toHaveTextContent('40.0%');
  expect(cells('Income Statement', /^EPS /)[0]).toHaveTextContent('—');
  choose('YoY Growth (%)');
  expect(cells('Income Statement', /^Revenue /)[0]).toHaveTextContent('—');
  expect(cells('Income Statement', /^Revenue /)[1]).toHaveTextContent('10.0%');
  choose('Quarterly');
  expect(cells('Income Statement', /^Revenue /)[3]).toHaveTextContent('—');
  expect(cells('Income Statement', /^Revenue /)[4]).toHaveTextContent('10.7%');
  choose('LTM');
  expect(cells('Income Statement', /^Revenue /)[0]).toHaveTextContent('10.7%');
  choose('Values ($M)');
  expect(cells('Income Statement', /^Revenue /)[0]).toHaveTextContent('$1,550.0');
});

test('shows grouped ratios and latest versus prior period changes', () => {
  render(<Explorer company={buildDemoCompanyData('DEMO')} />);
  expect(screen.getByRole('heading', { name: 'Ratio Dashboard' })).toBeInTheDocument();
  for (const name of ['Profitability', 'Liquidity', 'Leverage & Coverage', 'Cash Flow & Returns']) {
    expect(screen.getByRole('table', { name })).toBeInTheDocument();
  }
  expect(cells('Profitability', /^Gross Margin /)[0]).toHaveTextContent('41.9%');
  expect(cells('Profitability', /^Gross Margin /)[1]).toHaveTextContent('+0.5 pp');
  expect(screen.getByText(/FY 2024 vs. FY 2023/)).toBeInTheDocument();
});

test('shows tiny positive and negative changes as unsigned zero at the displayed precision', () => {
  const company = buildDemoCompanyData('DEMO');
  const [prior, latest] = company.statements.annual.slice(-2);
  Object.assign(prior.incomeStatement, { revenue: 100, grossProfit: 40, ebit: 20 });
  Object.assign(latest.incomeStatement, { revenue: 100, grossProfit: 39.96, ebit: 20.04 });
  Object.assign(prior.balanceSheet, {
    totalCurrentAssets: 200, totalCurrentLiabilities: 100, cashAndCashEquivalents: 20, shortTermInvestments: 10
  });
  Object.assign(latest.balanceSheet, {
    totalCurrentAssets: 200.04, totalCurrentLiabilities: 100, cashAndCashEquivalents: 19.98, shortTermInvestments: 10
  });

  render(<Explorer company={company} />);
  expect(cells('Liquidity', /^Current Ratio /)[1]).toHaveTextContent(/^0\.00×$/);
  expect(cells('Liquidity', /^Cash Ratio /)[1]).toHaveTextContent(/^0\.00×$/);
  expect(cells('Profitability', /^Gross Margin /)[1]).toHaveTextContent(/^0\.0 pp$/);
  expect(cells('Profitability', /^Operating \(EBIT\) Margin /)[1]).toHaveTextContent(/^0\.0 pp$/);
});

test('marks selected missing statements and shows empty views without fabricating metrics', () => {
  const company = buildDemoCompanyData('DEMO');
  const latest = company.statements.annual[4];
  latest.missingStatements = ['balanceSheet'];
  company.statements.quarterly = [];
  company.statements.ltm = null;
  const { rerender } = render(<Explorer company={company} />);
  choose('Balance Sheet');
  expect(screen.getByText('Balance Sheet unavailable for FY 2024.')).toBeInTheDocument();
  expect(cells('Balance Sheet', /^Total Assets /)[4]).toHaveTextContent('—');
  expect(cells('Liquidity', /^Current Ratio /)[0]).toHaveTextContent('—');
  expect(screen.getByRole('button', { name: 'Quarterly' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'LTM' })).toBeDisabled();

  rerender(<Explorer company={{ ...company, statements: { ...company.statements, annual: [] } }} />);
  expect(screen.getByText('No financial statements were reported for this view.')).toBeInTheDocument();
  expect(screen.getByText('No reported periods for ratio analysis.')).toBeInTheDocument();
  expect(screen.getAllByText('No reported data for this chart.')).toHaveLength(4);
});

test('renders all memo sections and only the structured response it received', async () => {
  const company = buildDemoCompanyData('DEMO');
  fetchAIMemo.mockResolvedValueOnce({ memo: {
    summary: 'Reported sales expanded.', bullThesis: ['Retention improved.'], bearThesis: ['Margins could contract.'],
    moat: 'Distribution reach.', risks: [], valuationTakeaway: 'Revisit the outlook after earnings.'
  }, provider: 'anthropic', error: null });
  render(<Explorer company={company} />);
  expect(screen.queryByRole('article', { name: 'DEMO investment memo' })).not.toBeInTheDocument();
  choose('Generate Investment Memo');
  const memo = within(await screen.findByRole('article', { name: 'DEMO investment memo' }));
  expect(fetchAIMemo).toHaveBeenCalledWith(company);
  for (const name of ['Executive Summary', 'Bull Thesis', 'Bear Thesis', 'Competitive Moat', 'Key Risks', 'Valuation Takeaway']) {
    expect(memo.getByRole('heading', { name })).toBeInTheDocument();
  }
  expect(memo.getByText('Retention improved.')).toBeInTheDocument();
  expect(memo.getByText('No items returned.')).toBeInTheDocument();
});

test('accepts suggestions and free-text questions, preserving history and citations', async () => {
  const company = buildDemoCompanyData('DEMO');
  askAIAnalyst
    .mockResolvedValueOnce({ answer: 'First answer.', citedMetrics: ['FY 2024 FCF'], error: null })
    .mockResolvedValueOnce({ answer: 'Second answer.', citedMetrics: [], error: null });
  render(<Explorer company={company} />);
  const questions = within(screen.getByRole('group', { name: 'Suggested questions' }));
  expect(questions.getAllByRole('button')).toHaveLength(3);
  expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();
  const suggestion = 'How has free cash flow changed year over year?';
  userEvent.click(questions.getByRole('button', { name: suggestion }));
  expect(await screen.findByText('First answer.')).toBeInTheDocument();
  expect(askAIAnalyst).toHaveBeenCalledWith(company, suggestion);
  expect(within(screen.getByRole('list', { name: 'Cited metrics' })).getByText('FY 2024 FCF')).toBeInTheDocument();
  userEvent.type(screen.getByRole('textbox', { name: 'Analyst question' }), '  How much debt?  {enter}');
  expect(await screen.findByText('Second answer.')).toBeInTheDocument();
  expect(screen.getByText('First answer.')).toBeInTheDocument();
  expect(askAIAnalyst).toHaveBeenLastCalledWith(company, 'How much debt?');
});

test('shows inline AI errors without adding artificial commentary', async () => {
  fetchAIMemo.mockResolvedValueOnce({ memo: null, error: 'AI memo unavailable: AI_NOT_CONFIGURED' });
  askAIAnalyst.mockResolvedValueOnce({ answer: null, citedMetrics: [], error: 'AI Q&A unavailable: AI_NOT_CONFIGURED' });
  render(<Explorer company={buildDemoCompanyData('DEMO')} />);
  choose('Generate Investment Memo');
  expect(await screen.findByRole('alert')).toHaveTextContent('The investment memo is unavailable right now. Please try again later.');
  choose('How has free cash flow changed year over year?');
  expect(await screen.findByText('An answer is unavailable right now. Please try again later.')).toBeInTheDocument();
  expect(screen.queryByText(/AI_NOT_CONFIGURED/)).not.toBeInTheDocument();
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Cited metrics' })).not.toBeInTheDocument();
});

test('shows the backend label instead of an AI attribution for local fallback results', async () => {
  const label = 'Local rules-based valuation summary (not AI-generated)';
  const origin = { provider: 'local', fallback: true, label, error: null };
  fetchAIMemo.mockResolvedValueOnce({ memo: {
    summary: 'Reported figures.', bullThesis: [], bearThesis: [], moat: 'Not assessed.', risks: [], valuationTakeaway: 'Multiples.'
  }, ...origin });
  askAIAnalyst.mockResolvedValueOnce({ answer: 'Key figures.', citedMetrics: [], ...origin });
  render(<Explorer company={buildDemoCompanyData('DEMO')} />);
  choose('Generate Investment Memo');
  await screen.findByRole('article', { name: 'DEMO investment memo' });
  choose('How has free cash flow changed year over year?');
  await screen.findByText('Key figures.');
  expect(screen.getAllByText(label)).toHaveLength(2);
  expect(screen.queryByText(/AI-generated ·/)).not.toBeInTheDocument();
});
