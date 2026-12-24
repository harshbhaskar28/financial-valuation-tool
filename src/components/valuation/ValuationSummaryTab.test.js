import { render, screen, within } from '@testing-library/react';
import ValuationSummaryTab, { buildValuationSummary } from './ValuationSummaryTab';

jest.mock('recharts', () => ({ ResponsiveContainer: () => null }));

const companyData = {
  ticker: 'USB', industry: 'Regional Banks', currentPrice: 30, sharesOutstanding: 10,
  currency: 'USD', quoteCurrency: 'USD',
  financials: [{ totalEquity: 125, totalAssets: 1000, goodwill: 10, preferredStock: 10,
    netIncomeToCommon: 20, netIncome: 45, ebit: 35, ebitda: 40, dividendsPaid: 20 }]
};
const comps = [{ pe: 10, evEbitda: 5 }, { pe: 14, evEbitda: 8 }];

test('reconciles bank methods and peer P/E using common earnings, without enterprise methods', () => {
  const { data, priceTarget, bankMetrics, isBank } = buildValuationSummary({
    companyData, comps, dcfAvailable: true, historicalBands: { pe: { low: '10', mid: '12', high: '14' } }
  });
  expect(isBank).toBe(true);
  expect(bankMetrics.tbvEstimated).toBe(true);
  expect(data.rows.map(({ id }) => id)).toEqual(['comps-pe', 'bank-intrinsic', 'bank-ptbv', 'bank-pe']);
  expect(data.rows[0]).toMatchObject({ mid: 24 });
  expect(data.rows[3]).toMatchObject({ mid: 24 });
  expect(priceTarget.target).toBeCloseTo(data.rows.reduce((sum, row) => sum + row.mid, 0) / 4);
});

test('renders the bank cards and editable P/E bounds, not industrial secondary methods', () => {
  render(<ValuationSummaryTab companyData={companyData} comps={[]} historicalBands={{ pe: { mid: '14' } }}
    onHistoricalBandsChange={jest.fn()} />);
  expect(screen.getByRole('heading', { name: 'Bank Valuation Methods' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'P/TBV vs. ROTCE' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Excess Return Model' })).toBeInTheDocument();
  expect(screen.getByText('TBV/share (est.)')).toBeInTheDocument();
  expect(screen.getByText('5 years')).toBeInTheDocument();
  expect(screen.getByText('Sustainable payout')).toBeInTheDocument();
  expect(screen.getByText('Justified P/E')).toBeInTheDocument();
  expect(screen.getByText(/Bank model bands vary cost of equity/)).toBeInTheDocument();
  expect(screen.queryByText(/DCF bands vary WACC/)).not.toBeInTheDocument();
  expect(screen.getByRole('spinbutton', { name: 'P/E mid multiple' })).toHaveValue(14);
  const synthesis = within(screen.getByRole('table', { name: 'Model-implied value synthesis' }));
  expect(within(synthesis.getByRole('row', { name: /^P\/E Multiple / })).getByRole('cell', { name: '$28.00' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Secondary Valuation Methods' })).not.toBeInTheDocument();
});

test('excludes P/E from weighting when ROE does not support sustainable growth', () => {
  const lowReturnBank = { ...companyData, financials: [{ ...companyData.financials[0],
    totalEquity: 710, goodwill: 650 }] };
  const { data, priceTarget } = buildValuationSummary({ companyData: lowReturnBank });
  const active = priceTarget.groups.filter(({ methodCount }) => methodCount > 0);
  expect(active.map(({ id }) => id)).toEqual(['bank-intrinsic', 'bank-ptbv']);
  expect(priceTarget.target).toBeCloseTo(data.rows.reduce((sum, row) => sum + row.mid, 0) / 2);
});

test('withholds model values when bank inputs are missing or reporting and quote currencies differ', () => {
  expect(buildValuationSummary({ companyData: { industry: 'Banking' } }).priceTarget.target).toBeNull();
  expect(buildValuationSummary({ companyData: { ...companyData, quoteCurrency: 'EUR' }, comps }).priceTarget.target).toBeNull();
});
