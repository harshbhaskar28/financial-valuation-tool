import { formatCurrency, formatPercent } from '../../utils/formatters';

export const panelClass = 'rounded-xl border border-gray-200 bg-white p-5 shadow-sm';
export const inputClass = 'w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-gray-100';

export const currency = (value, digits = 2) => Number.isFinite(value)
  ? (value < 0 ? '−' : '') + formatCurrency(value, digits)
  : 'N/A';
export const percent = (value, digits = 1) => Number.isFinite(value) ? formatPercent(value, digits) : 'N/A';
export const inputNumber = (event) => event.target.valueAsNumber;
