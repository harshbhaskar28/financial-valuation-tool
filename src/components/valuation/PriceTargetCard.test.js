import React from 'react';
import { render, screen } from '@testing-library/react';
import { normalizeConsensus } from '../../services/api';
import { buildPriceTarget } from '../../utils/valuation/priceTarget';
import PriceTargetCard from './PriceTargetCard';

const renderCard = (consensus, analystConsensusMeta) => render(<PriceTargetCard consensus={consensus}
  analystConsensusMeta={analystConsensusMeta} currentPrice={100} currency="USD" estimateCurrency="USD"
  priceTarget={buildPriceTarget({ rows: [{ category: 'dcf', mid: 120 }], currentPrice: 100, consensus })} />);

test('shows the target against the current price and analyst consensus', () => {
  renderCard(normalizeConsensus({
    mean: 150, median: 155, high: 180, low: 90, analystCount: 12, currency: 'USD', source: 'yahoo',
    asOf: '2026-12-24T00:05:00.000Z', recommendation: { key: 'buy', mean: 2 },
    estimates: {
      currentYear: { period: '0y', endDate: '2026-12-31', eps: { avg: -1.5 }, revenue: { avg: 6.7e9 } },
      nextYear: { period: '+1y', endDate: '2027-12-31', eps: { avg: 0 }, revenue: { avg: 7.8e9 } }
    }
  }, 'USD'));
  expect(screen.getByRole('heading', { name: 'Model-Implied Value' })).toBeInTheDocument();
  expect(screen.getByText('20.0% upside')).toBeInTheDocument();
  expect(screen.getByText('50.0% upside')).toBeInTheDocument();
  expect(screen.getByText('20.0% below')).toBeInTheDocument();
  expect(screen.getByText('Mean target · range $90.00 – $180.00 · 12 analysts')).toBeInTheDocument();
  expect(screen.getByText('Buy')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Consensus Estimates' })).toBeInTheDocument();
  expect(screen.getByRole('row', { name: 'FY 2026 $6.70B −$1.50' })).toBeInTheDocument();
  expect(screen.getByRole('row', { name: 'FY 2027 $7.80B $0.00' })).toBeInTheDocument();
  expect(screen.getByText('Source: Yahoo Finance · Retrieved Dec 24, 2026')).toBeInTheDocument();
});

test('shows a clean unavailable state without consensus data', () => {
  renderCard(null, { status: 'unavailable', source: 'none', checkedAt: '2026-12-24T00:05:00.000Z' });
  expect(screen.getByText('No analyst consensus target was provided for this company.')).toBeInTheDocument();
  expect(screen.getByText('Source: No provider returned data · Checked Dec 24, 2026')).toBeInTheDocument();
  expect(screen.queryByText(/Model-implied value is/)).not.toBeInTheDocument();
});

test('shows estimates even without a target and uses a relative fiscal year when the end date is missing', () => {
  renderCard(normalizeConsensus({
    source: 'finviz', recommendation: { mean: 2.14 },
    estimates: { nextYear: { period: '+1y', endDate: null, eps: { avg: -1.89 } } }
  }, 'USD'));
  expect(screen.getByText('No analyst consensus target was provided for this company.')).toBeInTheDocument();
  expect(screen.getByText('Rating 2.14/5')).toBeInTheDocument();
  expect(screen.getByRole('row', { name: 'Next fiscal year — −$1.89' })).toBeInTheDocument();
  expect(screen.queryByText(/Model-implied value is/)).not.toBeInTheDocument();
});

test('uses the median target and reports an unknown date for an older target-only payload', () => {
  renderCard(normalizeConsensus({ median: 150, source: 'yahoo' }, 'USD'));
  expect(screen.getByText('Median target')).toBeInTheDocument();
  expect(screen.getByText('$150.00')).toBeInTheDocument();
  expect(screen.getByText('Source: Yahoo Finance · Check date unavailable')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Consensus Estimates' })).not.toBeInTheDocument();
});

test('frames a preliminary estimate as a neutral comparison, not a directional verdict', () => {
  render(<PriceTargetCard preliminary compact consensus={null} currentPrice={100} currency="USD"
    priceTarget={buildPriceTarget({ rows: [{ category: 'dcf', mid: 46.5 }], currentPrice: 100 })} />);
  expect(screen.getByRole('heading', { name: 'Preliminary Model-Implied Value' })).toBeInTheDocument();
  expect(screen.getByText('53.5% below current price')).toBeInTheDocument();
  expect(screen.queryByText(/downside/i)).not.toBeInTheDocument();
  expect(screen.getByText('Source: Not provided · Check date unavailable')).toBeInTheDocument();
});

test('rejects missing, non-positive and mismatched-currency consensus payloads', () => {
  expect(normalizeConsensus(null, 'USD')).toBeNull();
  expect(normalizeConsensus({ mean: 0, median: null }, 'USD')).toBeNull();
  expect(normalizeConsensus({ mean: 10, currency: 'EUR' }, 'USD')).toBeNull();
});
