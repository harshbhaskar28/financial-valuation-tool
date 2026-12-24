import { generateSensitivityGrid } from '../../utils/valuation/dcf';
import { currency, panelClass, percent } from './display';

const multiple = (value) => Number.isFinite(value) ? `${Number(value.toFixed(2))}×` : 'N/A';

function cellTone(price, marketPrice) {
  if (price === null || !Number.isFinite(marketPrice) || marketPrice <= 0) return 'bg-slate-100 text-slate-700';
  if (price > marketPrice) return 'bg-forest-soft text-forest';
  if (price < marketPrice) return 'bg-rose-50 text-negative';
  return 'bg-slate-100 text-slate-900';
}

function Heatmap({ companyData, assumptions, mode, title, columnLabel, formatColumn }) {
  const { rowValues, colValues, matrix } = generateSensitivityGrid(companyData, assumptions, mode);
  return (
    <div className="overflow-x-auto">
      <table className="workspace-table w-full text-center text-sm">
        <caption className="mb-2 text-left font-semibold">{title}</caption>
        <thead className="bg-slate-50 text-slate-700">
          <tr>
            <th scope="col" className="whitespace-nowrap p-2">WACC / {columnLabel}</th>
            {colValues.map((value, index) => <th scope="col" key={index} className="p-2">{formatColumn(value)}</th>)}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => (
            <tr key={i}>
              <th scope="row" className="bg-slate-50 p-2">{percent(rowValues[i], 2)}</th>
              {row.map((price, j) => {
                const center = i === 2 && j === 2;
                return (
                  <td
                    key={j}
                    className={`border-2 border-white p-2 tabular-nums ${cellTone(price, companyData.currentPrice)} ${center ? 'font-bold ring-2 ring-inset ring-forest-accent' : ''}`}
                  >
                    {currency(price)}
                    {center && <span className="sr-only"> (active case)</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function SensitivityHeatmaps({ companyData, assumptions }) {
  return (
    <section className={panelClass}>
      <h3 className="text-lg font-semibold">Two-Way Sensitivity</h3>
      <p className="mb-4 text-sm text-slate-600">
        Model-implied value per share. The outlined cell is the active case; green is above and red below the current price.
        Perpetuity requires WACC above terminal growth.
      </p>
      <div className="grid gap-5 xl:grid-cols-2">
        <Heatmap companyData={companyData} assumptions={assumptions} mode="perpetuity" title="WACC vs. Terminal Growth" columnLabel="Growth" formatColumn={(value) => percent(value, 2)} />
        <Heatmap companyData={companyData} assumptions={assumptions} mode="exitMultiple" title="WACC vs. Exit Multiple" columnLabel="Multiple" formatColumn={multiple} />
      </div>
    </section>
  );
}
