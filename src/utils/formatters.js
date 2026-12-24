export const formatCurrency = (value, decimals = 0, showSign = true) => {
  if (value === null || value === undefined || isNaN(value)) return showSign ? '$0' : '0';
  const sign = showSign ? '$' : '';
  return sign + Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
};

export const formatNumber = (value, decimals = 0) => {
  if (value === null || value === undefined || isNaN(value)) return '0';
  return Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
};

export const formatPercent = (value, decimals = 1) => {
  if (value === null || value === undefined || isNaN(value)) return '0.0%';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }) + '%';
};

const formatSignedNumber = (value, decimals) => value.toLocaleString('en-US', {
  minimumFractionDigits: decimals,
  maximumFractionDigits: decimals
});

export const formatSignedCurrency = (value, decimals = 0, currency = 'USD') => {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '−' : '';
  const prefix = currency === 'USD' ? '$' : currency ? `${currency} ` : '';
  return sign + prefix + formatSignedNumber(Math.abs(value), decimals);
};

export const formatNullablePercent = (value, decimals = 1) =>
  Number.isFinite(value) ? `${formatSignedNumber(value, decimals)}%` : '—';

export const formatMultiple = (value, decimals = 2) =>
  Number.isFinite(value) ? `${formatSignedNumber(value, decimals)}×` : '—';

export const hasCurrencyMismatch = (company) =>
  Boolean(company?.currency && company.quoteCurrency && company.currency !== company.quoteCurrency);
