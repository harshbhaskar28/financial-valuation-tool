import React from 'react';
import { formatMultiple, formatNullablePercent } from '../../utils/formatters';

export default function RevenueBenchmarkBasis({ valuation }) {
  if (!valuation) return null;
  const { multiples, benchmark: { sectorLabel, baseMultiple, revenueGrowth, grossMargin, midMultiple } } = valuation;
  const multiple = (value) => formatMultiple(value, 2);
  const inputs = [
    Number.isFinite(revenueGrowth) && `${formatNullablePercent(revenueGrowth)} YoY revenue growth`,
    Number.isFinite(grossMargin) && `${formatNullablePercent(grossMargin)} gross margin`
  ].filter(Boolean);
  return (
    <>
      <p>Independent EV/Revenue benchmark: {multiple(multiples.mid)} midpoint ({multiple(multiples.low)}–{multiple(multiples.high)}).</p>
      <p className="mt-1">{sectorLabel} baseline assumption of {multiple(baseMultiple)}, adjusted for {inputs.join(' and ')} to a default midpoint of {multiple(midMultiple)}. This is a model assumption, not an observed peer multiple.</p>
    </>
  );
}
