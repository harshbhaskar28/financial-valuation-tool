import { formatCurrency, formatPercent } from '../../utils/formatters';

export const panelClass = 'workspace-card p-4 sm:p-5';
export const inputClass = 'w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums focus:border-forest-accent focus:outline-none focus:ring-1 focus:ring-forest-accent disabled:bg-gray-100';

export const currency = (value, digits = 2) => Number.isFinite(value)
  ? (value < 0 ? '−' : '') + formatCurrency(value, digits)
  : 'N/A';
export const percent = (value, digits = 1) => Number.isFinite(value) ? formatPercent(value, digits) : 'N/A';
export const inputNumber = (event) => event.target.valueAsNumber;
