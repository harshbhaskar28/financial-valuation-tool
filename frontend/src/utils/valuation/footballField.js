import { MULTIPLE_LABELS, priceUpside } from './comps';

export const BANK_METHODS = [
  { key: 'excessReturn', category: 'bank-intrinsic', label: 'Excess Return Model', color: '#166534' },
  { key: 'pTbv', category: 'bank-ptbv', label: 'P/TBV vs. ROTCE', color: '#7c3aed' },
  { key: 'pe', category: 'bank-pe', label: 'P/E Multiple', color: '#b45309' }
];

export const FOOTBALL_FIELD_CATEGORIES = {
  dcf: { label: 'DCF', color: '#2563eb' },
  comps: { label: 'Trading comps', color: '#0f766e' },
  historical: { label: 'Historical multiples', color: '#7c3aed' },
  benchmark: { label: 'Fundamentals benchmark', color: '#7c3aed' },
  secondary: { label: 'EPV / DDM', color: '#b45309' },
  market: { label: 'Market reference', color: '#64748b' },
  ...Object.fromEntries(BANK_METHODS.map(({ category, label, color }) => [category, { label, color }]))
};

const pointBand = (price) => ({ low: price, mid: price, high: price });
const positive = (value) => Number.isFinite(value) && value > 0;

export const buildFootballFieldData = ({ companyData, dcfResults, compsImplied, historicalMultiples, epv, ddm, bankValuation }) => {
  const { currentPrice: price, fiftyTwoWeekLow, fiftyTwoWeekHigh } = companyData || {};
  const currentPrice = positive(price) ? price : null;
  const rows = [];
  const add = (id, label, category, band) => {
    const { low, mid, high } = band || {};
    if (!positive(low) || !positive(high) || high < low) return;
    const midpoint = Number.isFinite(mid) && mid >= low && mid <= high ? mid : low + (high - low) / 2;
    rows.push({ id, label, category, low, mid: midpoint, high, base: low, range: high - low, upsideMid: priceUpside(midpoint, currentPrice) });
  };

  add('dcf-exit', 'DCF (Exit Multiple)', 'dcf', dcfResults?.exitMultiple ?? pointBand(dcfResults?.npvPerShareExitMultiple));
  add('dcf-perpetuity', 'DCF (Perpetuity Growth)', 'dcf', dcfResults?.perpetuity ?? pointBand(dcfResults?.npvPerSharePerpetuity));
  Object.entries(MULTIPLE_LABELS).forEach(([key, label]) => add(`comps-${key}`, `Comps (${label})`, 'comps', compsImplied?.[key]));
  add('historical-evEbitda', 'Historical EV/EBITDA', 'historical', historicalMultiples?.evEbitda);
  add('historical-pe', 'Historical P/E', 'historical', historicalMultiples?.pe);
  if (!rows.some(({ category }) => category === 'historical')) {
    add('benchmark-evRevenue', 'EV/Revenue (Fundamentals Benchmark)', 'benchmark', historicalMultiples?.evRevenue);
  }
  add('epv', 'Earnings Power Value', 'secondary', epv);
  add('ddm', 'Dividend Discount Model', 'secondary', ddm);
  BANK_METHODS.forEach(({ key, category, label }) => add(category, label, category, bankValuation?.[key]));
  add('market-52-week', '52-Week Range', 'market', { low: fiftyTwoWeekLow, high: fiftyTwoWeekHigh });

  const prices = rows.flatMap(({ low, high }) => [low, high]);
  if (currentPrice !== null) prices.push(currentPrice);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const padding = prices.length ? Math.max((max - min) * 0.08, max * 0.02) : 0;
  return {
    rows,
    domain: prices.length ? [Math.max(0, min - padding), max + padding] : [0, 1],
    currentPrice
  };
};
