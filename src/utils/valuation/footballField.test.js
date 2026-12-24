import { buildFootballFieldData } from './footballField';

const band = { low: 80, mid: 95, high: 120 };

test('builds range bars for all supported methods', () => {
  const data = buildFootballFieldData({
    companyData: { currentPrice: 130, fiftyTwoWeekLow: 105, fiftyTwoWeekHigh: 115 },
    dcfResults: { exitMultiple: band, perpetuity: band },
    compsImplied: { evRevenue: band, evEbitda: band, evEbit: band, pe: band, pFcf: band },
    historicalMultiples: { evEbitda: band, pe: band },
    epv: band, ddm: band
  });
  expect(data.rows.map(({ id }) => id)).toEqual([
    'dcf-exit', 'dcf-perpetuity', 'comps-evRevenue', 'comps-evEbitda', 'comps-evEbit', 'comps-pe', 'comps-pFcf',
    'historical-evEbitda', 'historical-pe', 'epv', 'ddm', 'market-52-week'
  ]);
  expect(data.rows[0]).toMatchObject({ base: 80, range: 40, upsideMid: (95 / 130 - 1) * 100 });
  expect(data.rows[11].mid).toBe(110);
  expect(data.currentPrice).toBe(130);
  expect(data.domain[0]).toBeLessThan(80);
  expect(data.domain[1]).toBeGreaterThan(130);
});

test('uses EV/Revenue only when neither earnings multiple produces a usable range', () => {
  const rows = (historicalMultiples) => buildFootballFieldData({ historicalMultiples }).rows;
  expect(rows({ evRevenue: band, pe: { ...band, low: 0 } })).toMatchObject([
    { id: 'benchmark-evRevenue', label: 'EV/Revenue (Fundamentals Benchmark)', category: 'benchmark', mid: 95 }
  ]);
  expect(rows({ evRevenue: band, evEbitda: band }).map(({ id }) => id)).toEqual(['historical-evEbitda']);
  expect(rows({ evRevenue: band, pe: band }).map(({ id }) => id)).toEqual(['historical-pe']);
});

test('handles absent data, point DCF estimates and non-positive, non-finite or reversed bands', () => {
  expect(buildFootballFieldData({})).toEqual({ rows: [], domain: [0, 1], currentPrice: null });
  expect(buildFootballFieldData({
    companyData: { currentPrice: 0, fiftyTwoWeekLow: 120, fiftyTwoWeekHigh: 105 },
    dcfResults: { npvPerShareExitMultiple: 75, npvPerSharePerpetuity: Infinity },
    epv: { low: 0, mid: 30, high: 40 },
    ddm: { low: -1, mid: 2, high: 3 }
  })).toMatchObject({
    rows: [{ id: 'dcf-exit', low: 75, mid: 75, high: 75, range: 0, upsideMid: null }],
    currentPrice: null
  });
});

test('labels bank bands and omits unavailable methods', () => {
  const bankValuation = { excessReturn: band, pTbv: band, pe: band };
  const { rows } = buildFootballFieldData({ bankValuation });
  expect(rows.map(({ category, label }) => [category, label])).toEqual([
    ['bank-intrinsic', 'Excess Return Model'], ['bank-ptbv', 'P/TBV vs. ROTCE'], ['bank-pe', 'P/E Multiple']
  ]);
  expect(buildFootballFieldData({ bankValuation: { ...bankValuation, pe: null } }).rows).toHaveLength(2);
});
