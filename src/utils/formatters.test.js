import { formatCurrency, formatNumber, formatPercent } from './formatters';

test('formats currency with thousands separators, optional symbol, and chosen precision', () => {
  expect(formatCurrency(1234.567, 2)).toBe('$1,234.57');
  expect(formatCurrency(-1234, 0, false)).toBe('1,234');
});

test('formats absolute numbers and signed percentages', () => {
  expect(formatNumber(-1234.2, 1)).toBe('1,234.2');
  expect(formatPercent(-2.34)).toBe('-2.3%');
  expect(formatPercent(2.34, 0)).toBe('2%');
});

test.each([null, undefined, NaN])('formats missing or invalid values (%s) as zero', (value) => {
  expect(formatCurrency(value)).toBe('$0');
  expect(formatCurrency(value, 0, false)).toBe('0');
  expect(formatNumber(value)).toBe('0');
  expect(formatPercent(value)).toBe('0.0%');
});
