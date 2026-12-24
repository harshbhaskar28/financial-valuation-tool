import React from 'react';
import { formatCurrency, formatPercent } from '../../utils/formatters';

export const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="workspace-card p-3">
        <p className="font-semibold mb-2">{`Year ${label}`}</p>
        {payload.map((entry, index) => (
          <p key={index} style={{ color: entry.color }} className="text-sm">
            {`${entry.name}: ${formatCurrency(entry.value, 0)}`}
          </p>
        ))}
      </div>
    );
  }
  return null;
};

export const MarginTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="workspace-card p-3">
        <p className="font-semibold mb-2">{`Year ${label}`}</p>
        {payload.map((entry, index) => (
          <p key={index} style={{ color: entry.color }} className="text-sm">
            {`${entry.name}: ${formatPercent(entry.value)}`}
          </p>
        ))}
      </div>
    );
  }
  return null;
};
