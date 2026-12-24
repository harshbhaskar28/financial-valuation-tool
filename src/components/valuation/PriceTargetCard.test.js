import React from 'react';
import { render, screen } from '@testing-library/react';
import { normalizeConsensus } from '../../services/api';
import { buildPriceTarget } from '../../utils/valuation/priceTarget';
import PriceTargetCard from './PriceTargetCard';

const renderCard = (consensus) => render(<PriceTargetCard consensus={consensus} currentPrice={100} currency="USD"
  priceTarget={buildPriceTarget({ rows: [{ category: 'dcf', mid: 120 }], currentPrice: 100, consensus })} />);

test('shows the target against the current price and analyst consensus', () => {
  renderCard(normalizeConsensus({
    mean: 150, median: 155, high: 180, low: 90, analystCount: 12, currency: 'USD', source: 'yahoo'
  }, 'USD'));
  expect(screen.getByRole('heading', { name: 'Model-Implied Value' })).toBeInTheDocument();
  expect(screen.getByText('20.0% upside')).toBeInTheDocument();
  expect(screen.getByText('50.0% upside')).toBeInTheDocument();
  expect(screen.getByText('20.0% below')).toBeInTheDocument();
  expect(screen.getByText('Mean target · range $90.00 – $180.00 · 12 analysts · Yahoo Finance')).toBeInTheDocument();
});

test('shows a clean unavailable state without consensus data', () => {
  renderCard(null);
  expect(screen.getByText('No analyst consensus target was provided for this company.')).toBeInTheDocument();
  expect(screen.queryByText(/Model-implied value is/)).not.toBeInTheDocument();
});

test('frames a preliminary estimate as a neutral comparison, not a directional verdict', () => {
  render(<PriceTargetCard preliminary compact consensus={null} currentPrice={100} currency="USD"
    priceTarget={buildPriceTarget({ rows: [{ category: 'dcf', mid: 46.5 }], currentPrice: 100 })} />);
  expect(screen.getByRole('heading', { name: 'Preliminary Model-Implied Value' })).toBeInTheDocument();
  expect(screen.getByText('53.5% below current price')).toBeInTheDocument();
  expect(screen.queryByText(/downside/i)).not.toBeInTheDocument();
});

test('rejects missing, non-positive and mismatched-currency consensus payloads', () => {
  expect(normalizeConsensus(null, 'USD')).toBeNull();
  expect(normalizeConsensus({ mean: 0, median: null }, 'USD')).toBeNull();
  expect(normalizeConsensus({ mean: 10, currency: 'EUR' }, 'USD')).toBeNull();
});
