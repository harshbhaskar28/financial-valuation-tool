import React, { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Text, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency, formatPercent } from '../../utils/formatters';
import { priceUpside } from '../../utils/valuation/comps';
import { FOOTBALL_FIELD_CATEGORIES } from '../../utils/valuation/footballField';

const CATEGORY_COLORS = { dcf: '#166534', comps: '#0F766E', historical: '#44403C', secondary: '#B45309', market: '#78716C' };
const categoryColor = (category) => CATEGORY_COLORS[category] ?? FOOTBALL_FIELD_CATEGORIES[category].color;

function RangeTooltip({ active, payload, currentPrice }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="workspace-card p-3 text-sm tabular-nums">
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

const compactTickStyle = { fontSize: 10 };

function CompactMethodTick({ x, y, payload }) {
  return (
    <Text x={x} y={y} width={105} style={compactTickStyle} fill="#57534E" textAnchor="end" verticalAnchor="middle">
      {payload.value}
    </Text>
  );
}

export default function FootballFieldChart({ data }) {
  const [compact, setCompact] = useState(false);
  const { rows, domain, currentPrice } = data;
  if (!rows.length) return <p className="text-sm text-gray-600">No valid valuation ranges are available for this company.</p>;
  const categories = [...new Set(rows.map(({ category }) => category))];
  return (
    <>
      <div role="img" aria-label="Football field chart of valuation ranges in dollars per share. The reconciliation table lists all plotted values.">
        <ResponsiveContainer width="100%" height={rows.length * 33 + 66} onResize={(width) => setCompact(width < 500)}>
          <BarChart data={rows} layout="vertical" margin={{ top: 12, right: compact ? 18 : 28, bottom: 10, left: 0 }}>
            <CartesianGrid horizontal={false} stroke="#E5E0D8" strokeDasharray="3 3" />
            <XAxis type="number" domain={domain} allowDataOverflow tickFormatter={(value) => formatCurrency(value)}
              tickCount={compact ? 4 : 5} minTickGap={compact ? 12 : 5} tick={{ fontSize: compact ? 10 : 12 }} />
            <YAxis type="category" dataKey="label" width={compact ? 116 : 185} tick={compact ? <CompactMethodTick /> : { fontSize: 12 }} tickLine={false} />
            <Tooltip cursor={{ fill: '#F5F2EB' }} content={<RangeTooltip currentPrice={currentPrice} />} />
            <Bar dataKey="base" stackId="valuation" fill="transparent" isAnimationActive={false} />
            <Bar dataKey="range" stackId="valuation" barSize={13} minPointSize={3} isAnimationActive={false}>
              {rows.map(({ id, category }) => <Cell key={id} fill={categoryColor(category)} />)}
            </Bar>
            {currentPrice !== null && <ReferenceLine x={currentPrice} stroke="#1C1917" strokeWidth={2} strokeDasharray="5 4" />}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-600 mt-2">
        {categories.map((category) => {
          const { label } = FOOTBALL_FIELD_CATEGORIES[category];
          return <li key={category} className="flex items-center gap-2"><span aria-hidden="true" className="w-3 h-2 rounded-sm" style={{ backgroundColor: categoryColor(category) }} />{label}</li>;
        })}
        {currentPrice !== null && <li className="flex items-center gap-2"><span aria-hidden="true" className="w-3 border-t-2 border-dashed border-ink" />Current price</li>}
      </ul>
    </>
  );
}
