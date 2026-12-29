import { priorLtm } from './periods';

const quarterDates = ['2023-03-31', '2023-06-30', '2023-09-30', '2023-12-31'];
const quarterNetIncome = [40, 50, 60, 70];
const latest = { date: '2024-12-31', period: 'LTM' };
const quarters = (shareCounts, netIncome = quarterNetIncome) => quarterDates.map((date, i) => ({
  date, period: 'Q', missingStatements: [],
  incomeStatement: { netIncome: netIncome[i], dilutedShares: shareCounts[i], eps: 1 },
  cashFlow: {}
}));

test('prior LTM averages reported quarterly diluted shares but leaves EPS missing without an annual statement', () => {
  const prior = priorLtm(latest, { annual: [], quarterly: quarters([60, 90, null, 150]) });
  expect(prior.incomeStatement).toMatchObject({ netIncome: 220, dilutedShares: 100, eps: null });
});

test('prior LTM prefers reported annual EPS and diluted shares when the fiscal date matches', () => {
  const annual = [{ date: '2023-12-31', missingStatements: [], incomeStatement: { dilutedShares: 105, eps: 2.1 } }];
  const prior = priorLtm(latest, { annual, quarterly: quarters([60, 90, null, 150]) });
  expect(prior.incomeStatement).toMatchObject({ netIncome: 220, dilutedShares: 105, eps: 2.1 });
});

test.each([
  ['2023-12-30', 2.1, 100],
  ['2023-12-31', null, 105]
])('prior LTM requires reported EPS for the exact fiscal date (annual date %s, EPS %s)', (date, eps, expectedShares) => {
  const annual = [{ date, missingStatements: [], incomeStatement: { dilutedShares: 105, eps } }];
  const prior = priorLtm(latest, { annual, quarterly: quarters([60, 90, null, 150]) });
  expect(prior.incomeStatement).toMatchObject({ dilutedShares: expectedShares, eps: null });
});

test.each([
  [[null, null, null, null], quarterNetIncome, null],
  [[0, 0, 0, 0], quarterNetIncome, 0],
  [[80, 100, 100, 120], [40, 50, null, 70], 100]
])('prior LTM leaves EPS missing without usable shares or trailing net income', (shares, netIncome, expectedShares) => {
  const prior = priorLtm(latest, { annual: [], quarterly: quarters(shares, netIncome) });
  expect(prior.incomeStatement).toMatchObject({ dilutedShares: expectedShares, eps: null });
});
