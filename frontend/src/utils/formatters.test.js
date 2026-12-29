import { formatCurrency, formatMultiple, formatNullablePercent, formatNumber, formatPercent, formatSignedCurrency } from './formatters';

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

test('formats statement values with signs and units while distinguishing zero from missing data', () => {
  expect(formatSignedCurrency(-1234, 1)).toBe('−$1,234.0');
  expect(formatSignedCurrency(0)).toBe('$0');
  expect(formatSignedCurrency(-4.5, 1, 'EUR')).toBe('−EUR 4.5');
  expect(formatNullablePercent(-4.5)).toBe('-4.5%');
  expect(formatMultiple(-2)).toBe('-2.00×');
  for (const format of [formatSignedCurrency, formatNullablePercent, formatMultiple]) {
    expect(format(null)).toBe('—');
    expect(format(Infinity)).toBe('—');
  }
});
