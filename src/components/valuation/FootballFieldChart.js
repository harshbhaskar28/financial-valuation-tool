import React from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency, formatPercent } from '../../utils/formatters';
import { priceUpside } from '../../utils/valuation/comps';
import { FOOTBALL_FIELD_CATEGORIES } from '../../utils/valuation/footballField';

function RangeTooltip({ active, payload, currentPrice }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="bg-white rounded-lg border p-3 shadow text-sm tabular-nums">
      <strong>{row.label}</strong>
      <dl className="mt-2 space-y-1">
        {['low', 'mid', 'high'].map((point) => (
          <div key={point} className="flex justify-between gap-5">
            <dt className="capitalize">{point}</dt>
            <dd>{formatCurrency(row[point], 2)}{currentPrice !== null ? ` (${formatPercent(priceUpside(row[point], currentPrice))})` : ''}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function FootballFieldChart({ data }) {
  const { rows, domain, currentPrice } = data;
  if (!rows.length) return <p className="text-sm text-gray-600">No valid valuation ranges are available for this company.</p>;
  const categories = [...new Set(rows.map(({ category }) => category))];
  return (
    <>
      <div className="overflow-x-auto">
        <div className="min-w-[610px]" role="img" aria-label="Football field chart of valuation ranges in dollars per share. The reconciliation table lists all plotted values.">
          <ResponsiveContainer width="100%" height={rows.length * 33 + 66}>
            <BarChart data={rows} layout="vertical" margin={{ top: 12, right: 28, bottom: 10, left: 0 }}>
              <CartesianGrid horizontal={false} strokeDasharray="3 3" />
              <XAxis type="number" domain={domain} allowDataOverflow tickFormatter={(value) => formatCurrency(value)} tick={{ fontSize: 12 }} />
              <YAxis type="category" dataKey="label" width={185} tick={{ fontSize: 12 }} tickLine={false} />
              <Tooltip cursor={{ fill: '#f1f5f9' }} content={<RangeTooltip currentPrice={currentPrice} />} />
              <Bar dataKey="base" stackId="valuation" fill="transparent" isAnimationActive={false} />
              <Bar dataKey="range" stackId="valuation" barSize={13} minPointSize={3} isAnimationActive={false}>
                {rows.map(({ id, category }) => <Cell key={id} fill={FOOTBALL_FIELD_CATEGORIES[category].color} />)}
              </Bar>
              {currentPrice !== null && <ReferenceLine x={currentPrice} stroke="#172554" strokeWidth={2} strokeDasharray="5 4" />}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-600 mt-2">
        {categories.map((category) => {
          const { label, color } = FOOTBALL_FIELD_CATEGORIES[category];
          return <li key={category} className="flex items-center gap-2"><span aria-hidden="true" className="w-3 h-2 rounded-sm" style={{ backgroundColor: color }} />{label}</li>;
        })}
        {currentPrice !== null && <li className="flex items-center gap-2"><span aria-hidden="true" className="w-3 border-t-2 border-dashed border-blue-950" />Current price</li>}
      </ul>
    </>
  );
}
