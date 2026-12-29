import React from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { computeRatios } from '../../utils/financials/ratios';
import { formatNullablePercent, formatSignedCurrency } from '../../utils/formatters';
import { periodLabel } from './periods';

const margin = { top: 8, right: 12, bottom: 0, left: 4 };
const trendLabels = {
  annual: 'Annual Trends',
  quarterly: 'Quarterly Trends',
  ltm: 'LTM Trends',
  'annual-ltm': 'Annual + LTM Trends'
};
const panels = [
  {
    title: 'Revenue & EBITDA Trend', type: 'line',
    series: [['revenue', 'Revenue', '#166534'], ['ebitda', 'EBITDA', '#0F766E']]
  },
  {
    title: 'Free Cash Flow & CapEx', type: 'bar',
    series: [['freeCashFlow', 'Free Cash Flow', '#44403C'], ['capitalExpenditure', 'CapEx', '#B45309']]
  },
  {
    title: 'Operating Expense Breakdown', type: 'bar', stack: 'expenses',
    series: [['researchAndDevelopmentExpenses', 'R&D', '#166534'], ['sellingGeneralAndAdministrativeExpenses', 'SG&A', '#0F766E']]
  },
  {
    title: 'Margin Trends', type: 'line', percent: true,
    series: [['grossMargin', 'Gross', '#166534'], ['ebitdaMargin', 'EBITDA', '#0F766E'], ['netMargin', 'Net', '#B45309'], ['fcfMargin', 'FCF', '#44403C']]
  }
];

export default function FinancialCharts({ periods, view, currency }) {
  const trend = periods.map((period) => ({
    name: period.period === 'LTM' ? 'LTM' : periodLabel(period),
    ...(!period.missingStatements.includes('incomeStatement') && period.incomeStatement),
    ...(!period.missingStatements.includes('cashFlow') && period.cashFlow),
    ...computeRatios(period)
  }));
  return (
    <section aria-labelledby="financial-trends">
      <h3 id="financial-trends" className="mb-3 text-lg font-semibold text-slate-900">{trendLabels[view]}</h3>
      <div className="grid gap-4 lg:grid-cols-2">
        {panels.map(({ title, type, series, percent, stack }) => {
          const Chart = type === 'line' ? LineChart : BarChart;
          const fmt = (value) => percent ? formatNullablePercent(value)
            : Number.isFinite(value) ? `${formatSignedCurrency(value, 0, currency)}M` : '—';
          return (
            <section key={title} className="workspace-card p-4">
              <h4 className="mb-3 font-semibold text-slate-900">{title}</h4>
              {trend.some((point) => series.some(([key]) => Number.isFinite(point[key]))) ? (
                <ResponsiveContainer width="100%" height={250}>
                  <Chart data={trend} margin={margin}>
                    <CartesianGrid vertical={false} stroke="#E5E0D8" strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} minTickGap={20} />
                    <YAxis width="auto" tick={{ fontSize: 11 }} tickFormatter={fmt} />
                    <Tooltip formatter={fmt} />
                    <Legend />
                    {series.map(([key, label, color]) => type === 'line'
                      ? <Line key={key} dataKey={key} name={label} stroke={color} strokeWidth={2} />
                      : <Bar key={key} dataKey={key} name={label} fill={color} stackId={stack} />)}
                  </Chart>
                </ResponsiveContainer>
              ) : <p className="py-8 text-sm text-slate-600">No reported data for this chart.</p>}
            </section>
          );
        })}
      </div>
    </section>
  );
}
