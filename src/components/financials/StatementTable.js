import React, { useState } from 'react';
import { formatNullablePercent, formatSignedCurrency } from '../../utils/formatters';
import { computeCommonSize, computeYoYGrowth } from '../../utils/financials/ratios';
import { periodLabel, priorLtm, yearEarlier } from './periods';

const statements = {
  incomeStatement: {
    label: 'Income Statement',
    base: 'Revenue',
    rows: [
      ['revenue', 'Revenue', 'total'],
      ['costOfRevenue', 'Cost of Revenue', 'sub'],
      ['grossProfit', 'Gross Profit', 'total'],
      ['researchAndDevelopmentExpenses', 'Research & Development', 'sub'],
      ['sellingGeneralAndAdministrativeExpenses', 'Selling, General & Administrative', 'sub'],
      ['operatingExpenses', 'Total Operating Expenses', 'total'],
      ['ebit', 'Operating Income (EBIT)', 'total'],
      ['depreciationAndAmortization', 'Depreciation & Amortization', 'sub'],
      ['ebitda', 'EBITDA', 'total'],
      ['interestExpense', 'Interest Expense', 'sub'],
      ['incomeBeforeTax', 'Income Before Tax', 'total'],
      ['incomeTaxExpense', 'Income Tax Expense', 'sub'],
      ['netIncome', 'Net Income', 'total'],
      ['eps', 'EPS (per share)'],
      ['dilutedShares', 'Diluted Shares (M)']
    ]
  },
  balanceSheet: {
    label: 'Balance Sheet',
    base: 'Total Assets',
    rows: [
      ['cashAndCashEquivalents', 'Cash & Cash Equivalents', 'sub'],
      ['shortTermInvestments', 'Short-Term Investments', 'sub'],
      ['accountsReceivable', 'Accounts Receivable', 'sub'],
      ['inventory', 'Inventory', 'sub'],
      ['totalCurrentAssets', 'Total Current Assets', 'total'],
      ['totalAssets', 'Total Assets', 'total'],
      ['accountsPayable', 'Accounts Payable', 'sub'],
      ['shortTermDebt', 'Short-Term Debt', 'sub'],
      ['totalCurrentLiabilities', 'Total Current Liabilities', 'total'],
      ['longTermDebt', 'Long-Term Debt', 'sub'],
      ['totalDebt', 'Total Debt', 'total'],
      ['totalLiabilities', 'Total Liabilities', 'total'],
      ['preferredStock', 'Preferred Stock', 'sub'],
      ['minorityInterest', 'Minority Interest', 'sub'],
      ['totalEquity', 'Total Equity', 'total']
    ]
  },
  cashFlow: {
    label: 'Cash Flow',
    base: 'Revenue',
    rows: [
      ['depreciationAndAmortization', 'Depreciation & Amortization', 'sub'],
      ['stockBasedCompensation', 'Stock-Based Compensation', 'sub'],
      ['operatingCashFlow', 'Operating Cash Flow', 'total'],
      ['capitalExpenditure', 'Capital Expenditure', 'sub'],
      ['freeCashFlow', 'Free Cash Flow', 'total'],
      ['dividendsPaid', 'Dividends Paid', 'sub'],
      ['shareRepurchases', 'Share Repurchases', 'sub']
    ]
  }
};

export function ExplorerControls({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
      {options.map(([key, text, disabled]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          disabled={disabled}
          onClick={() => onChange(key)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium focus-visible:outline-blue-600 disabled:opacity-40 ${value === key ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-blue-800'}`}
        >{text}</button>
      ))}
    </div>
  );
}

export default function StatementTable({ data, periods }) {
  const [section, setSection] = useState('incomeStatement');
  const [mode, setMode] = useState('values');
  const { label, rows, base } = statements[section];
  const currency = data.currency;
  const valueUnit = currency === 'USD' ? '$M' : currency ? `${currency} M` : 'M';
  const valueLabel = `Values (${valueUnit})`;
  const missing = periods.filter((period) => period.missingStatements.includes(section));
  const columns = periods.map((period) => ({
    period,
    prior: mode === 'yoy' && (period.period === 'LTM' ? priorLtm(period, data)
      : yearEarlier(period, period.period === 'Q' ? data.quarterly : data.annual))
  }));

  const cell = (period, prior, field) => {
    const value = period[section][field];
    if (period.missingStatements.includes(section)) return '—';
    if (mode === 'yoy') {
      const comparable = prior?.missingStatements.includes(section) ? null : prior?.[section]?.[field];
      return formatNullablePercent(computeYoYGrowth(value, comparable));
    }
    if (mode === 'common') {
      if (field === 'eps' || field === 'dilutedShares') return '—';
      const sizeBase = section === 'balanceSheet' ? period.balanceSheet.totalAssets
        : period.missingStatements.includes('incomeStatement') ? null : period.incomeStatement.revenue;
      return formatNullablePercent(computeCommonSize(value, sizeBase));
    }
    return formatSignedCurrency(value, field === 'eps' ? 2 : 1, field === 'dilutedShares' ? null : currency);
  };

  return (
    <section aria-label="Financial statements" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <ExplorerControls
          label="Statement" options={Object.entries(statements).map(([key, { label }]) => [key, label])}
          value={section} onChange={setSection}
        />
        <ExplorerControls
          label="Display mode" options={[[ 'values', valueLabel], ['common', 'Common-Size (%)'], ['yoy', 'YoY Growth (%)']]}
          value={mode} onChange={setMode}
        />
      </div>
      {mode === 'common' && <p className="mb-3 text-sm text-slate-600">Line items as a percentage of {base.toLowerCase()}.</p>}
      {mode === 'yoy' && <p className="mb-3 text-sm text-slate-600">Compared with the equivalent fiscal period one year earlier. A positive prior value is required.</p>}
      {missing.length > 0 && (
        <p className="mb-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          {label} unavailable for {missing.map(periodLabel).join(', ')}.
        </p>
      )}
      {periods.length === 0 ? (
        <p className="py-4 text-sm text-slate-600">No financial statements were reported for this view.</p>
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${label} table scroll area`}>
          <table className="w-full whitespace-nowrap text-sm">
            <caption className="sr-only">{label}</caption>
            <thead className="border-b border-slate-200 bg-slate-100 text-slate-700">
              <tr>
                <th scope="col" className="p-3 text-left">{label}</th>
                {periods.map((period) => (
                  <th key={`${period.period}-${period.date}`} scope="col" className="p-3 text-right">{periodLabel(period)}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(([field, name, style]) => (
                <tr key={field} className={style === 'total' ? 'bg-blue-50/70 font-semibold text-slate-900' : 'text-slate-700'}>
                  <th scope="row" className={`p-3 text-left ${style === 'sub' ? 'pl-7 font-normal' : 'font-medium'}`}>{name}</th>
                  {columns.map(({ period, prior }) => (
                    <td key={`${period.period}-${period.date}`} className="p-3 text-right font-mono tabular-nums">{cell(period, prior, field)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
