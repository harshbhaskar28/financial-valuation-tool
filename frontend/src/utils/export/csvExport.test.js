import { calculateDCF } from '../valuation/dcf';
import { exportValuationCsv } from './csvExport';

test('exports unavailable perpetuity values as N/A rather than interrupting the download', async () => {
  const company = {
    name: 'Test Company', ticker: 'TEST', sharesOutstanding: 100,
    financials: [{ year: 2024, revenue: 100, cogs: 40, grossProfit: 60, opex: 30, ebitda: 30, capex: 5, fcf: 20 }]
  };
  const results = calculateDCF(company, { wacc: 2.5, terminalGrowth: 2.5 });
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn(() => 'blob:test');
  URL.revokeObjectURL = jest.fn();
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  try {
    exportValuationCsv(company, results);
    expect(click).toHaveBeenCalledTimes(1);
    const [[blob]] = URL.createObjectURL.mock.calls;
    const csv = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsText(blob);
    });
    expect(csv).toContain(`NPV per Share (Exit Multiple),${results.npvPerShareExitMultiple.toFixed(2)}`);
    expect(csv).toContain('NPV per Share (Perpetuity),N/A');
  } finally {
    click.mockRestore();
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});
