import { inputClass, inputNumber, panelClass } from './display';

const DRIVERS = [
  ['revenueGrowth', 'Revenue Growth (%)'],
  ['ebitdaMargin', 'EBITDA Margin (%)'],
  ['taxRate', 'Tax Rate (%)'],
  ['capexRate', 'CapEx / Revenue (%)'],
  ['daRate', 'D&A / Revenue (%)'],
  ['nwcRate', 'Operating NWC / Revenue (%)']
];

export default function DriversTable({ assumptions, edits, years, onChange, disabled }) {
  return (
    <section className={panelClass}>
      <h3 className="text-lg font-semibold">Operating Drivers</h3>
      <p className="mb-4 text-sm text-slate-600">Terminal-year margins and reinvestment rates carry forward from the final forecast year.</p>
      <div className="overflow-x-auto">
        <table className="workspace-table w-full text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th scope="col" className="sticky left-0 bg-slate-50 p-2 text-left">Driver</th>
              {years.map((year) => <th scope="col" key={year} className="px-2 py-2 text-right">{year}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {DRIVERS.map(([key, label]) => (
              <tr key={key}>
                <th scope="row" className="sticky left-0 whitespace-nowrap bg-white px-2 py-2 text-left font-medium">{label}</th>
                {years.map((year, index) => {
                  const value = edits[key]?.[index] ?? assumptions[key][index];
                  return <td key={year} className="min-w-[5.5rem] p-1.5">
                    <input
                      aria-label={`${label} ${year}`}
                      className={`${inputClass} text-right`}
                      disabled={disabled}
                      type="number"
                      step="any"
                      value={Number.isFinite(value) ? value : ''}
                      placeholder={String(assumptions[key][index])}
                      onChange={(event) => {
                        const values = [...(edits[key] ?? assumptions[key])];
                        values[index] = inputNumber(event);
                        onChange({ [key]: values });
                      }}
                    />
                  </td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
