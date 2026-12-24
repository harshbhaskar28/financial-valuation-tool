import { buildPriceTarget } from './priceTarget';

const row = (category, mid) => ({ category, mid });

test('weights the available approaches equally regardless of method count and ignores the market range', () => {
  const result = buildPriceTarget({
    rows: [row('dcf', 100), row('dcf', 140), row('comps', 90), row('comps', 90), row('comps', 90),
      row('historical', 150), row('secondary', 180), row('market', 1000)],
    currentPrice: 100,
    consensus: { mean: 150, median: 140 }
  });
  expect(result.groups.map(({ value }) => value)).toEqual([120, 90, 165]);
  expect(result.target).toBe(125);
  expect(result.upsideVsCurrent).toBeCloseTo(25);
  expect(result.upsideVsConsensus).toBeCloseTo(-16.667, 2);
  expect(result.consensusUpside).toBeCloseTo(50);
});

test('reweights missing approaches and falls back to the median consensus', () => {
  const result = buildPriceTarget({ rows: [row('dcf', 80)], currentPrice: 100, consensus: { mean: null, median: 100 } });
  expect(result.groups.map(({ weight }) => weight)).toEqual([100, 0, 0]);
  expect(result.upsideVsCurrent).toBeCloseTo(-20);
  expect(result.consensusTarget).toBe(100);
});

test('returns no target or comparisons without estimates', () => {
  expect(buildPriceTarget({ rows: [row('market', 50)] })).toMatchObject({
    target: null, consensusTarget: null, upsideVsCurrent: null, upsideVsConsensus: null, consensusUpside: null
  });
});

test('weights named bank methods and optional peer P/E but not industrial methods', () => {
  const rows = [
    row('bank-intrinsic', 80), row('bank-ptbv', 100), row('bank-pe', 120),
    row('dcf', 700), row('historical', 800), row('secondary', 900), row('market', 1000)
  ];
  const noPeers = buildPriceTarget({ rows, isBank: true });
  expect(noPeers.target).toBe(100);
  expect(noPeers.groups.map(({ label }) => label)).toEqual(['Excess Return Model', 'P/TBV vs. ROTCE', 'P/E Multiple']);
  const withPeers = buildPriceTarget({ rows: [...rows, row('comps', 140)], isBank: true });
  expect(withPeers.target).toBe(110);
  expect(withPeers.groups[3]).toMatchObject({ label: 'Relative valuation (comps)', value: 140, weight: 25 });
  const unusablePeers = buildPriceTarget({ isBank: true, includeComps: true });
  expect(unusablePeers.target).toBeNull();
  expect(unusablePeers.groups[3]).toMatchObject({ id: 'comps', weight: 0 });
});
