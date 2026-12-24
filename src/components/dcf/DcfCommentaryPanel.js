import { buildDcfCommentary } from '../../utils/valuation/dcfCommentary';
import { formatMultiple, formatNullablePercent } from '../../utils/formatters';
import { panelClass } from './display';

export default function DcfCommentaryPanel({ companyData, results, scenarios, selectedCase, aiAssumptionsStatus }) {
  const { approachSummary, forecastCommentary, valuationChecks } = buildDcfCommentary({
    companyData, results, scenarios, selectedCase, aiAssumptionsStatus
  });
  if (!approachSummary.length) return null;

  const {
    pvForecastShareExit, pvTvShareExit, pvForecastSharePerp, pvTvSharePerp,
    impliedPgrFromExit, impliedExitMultipleFromPerp, takeaway
  } = valuationChecks;
  const evSplits = [
    ['Exit Multiple', pvForecastShareExit, pvTvShareExit],
    ['Perpetuity Growth', pvForecastSharePerp, pvTvSharePerp]
  ];

  return (
    <div className="space-y-5">
      <section className={panelClass} aria-labelledby="dcf-approach">
        <h3 id="dcf-approach" className="text-lg font-semibold">Model Approach Summary</h3>
        <table aria-labelledby="dcf-approach" className="mt-3 w-full text-sm">
          <tbody className="divide-y divide-slate-200 border-y border-slate-200">
            {approachSummary.map(({ label, detail }) => (
              <tr key={label}>
                <th scope="row" className="w-1/4 bg-slate-50 px-3 py-2 text-left align-top font-semibold text-slate-900">{label}</th>
                <td className="whitespace-pre-line px-3 py-2 text-slate-700">{detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className={panelClass} aria-labelledby="dcf-forecast-commentary">
        <h3 id="dcf-forecast-commentary" className="text-lg font-semibold">Numbered Forecast Commentary</h3>
        <ol aria-label="Forecast drivers" className="mt-3 grid gap-3 md:grid-cols-2">
          {forecastCommentary.map(({ number, title, bullets }) => (
            <li key={number} className="flex items-start gap-2 rounded-lg border border-slate-200 p-3">
              <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">{number}</span>
              <div>
                <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-slate-700">
                  {bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className={panelClass} aria-labelledby="dcf-valuation-checks">
        <h3 id="dcf-valuation-checks" className="text-lg font-semibold">DCF Cross-Checks &amp; Valuation Takeaway</h3>
        <table aria-label="Enterprise value composition" className="mt-3 w-full text-sm">
          <thead className="bg-slate-100 text-slate-700">
            <tr>
              <th scope="col" className="p-2 text-left">Method</th>
              <th scope="col" className="p-2 text-right">PV of Forecast FCF / EV</th>
              <th scope="col" className="p-2 text-right">PV of Terminal Value / EV</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {evSplits.map(([label, forecast, terminal]) => (
              <tr key={label}>
                <th scope="row" className="p-2 text-left font-medium">{label}</th>
                <td className="p-2 text-right tabular-nums">{formatNullablePercent(forecast)}</td>
                <td className="p-2 text-right tabular-nums">{formatNullablePercent(terminal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="text-slate-700">Implied perpetuity growth from Exit Multiple</dt>
            <dd className="font-semibold tabular-nums">{formatNullablePercent(impliedPgrFromExit, 2)}</dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="text-slate-700">Implied exit multiple from Perpetuity Growth</dt>
            <dd className="font-semibold tabular-nums">{formatMultiple(impliedExitMultipleFromPerp)}</dd>
          </div>
        </dl>
        <p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-950">{takeaway}</p>
      </section>
    </div>
  );
}
