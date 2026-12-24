import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { buildDefaultScenarios, calculateDCF, DEFAULT_DCF_ASSUMPTIONS } from '../../utils/valuation/dcf';
import DcfTab from './DcfTab';
import { currency } from './display';

const company = {
  currentPrice: 3,
  sharesOutstanding: 100,
  financials: [{ year: 2024, revenue: 100, grossProfit: 60, ebitda: 30, capex: 5, nwc: 10, depAmort: 10 }]
};

function Model({ active, data = company, aiAssumptionsStatus }) {
  const [assumptions, setAssumptions] = useState(DEFAULT_DCF_ASSUMPTIONS);
  return <DcfTab active={active} companyData={data} dcfAssumptions={assumptions} onAssumptionsChange={setAssumptions}
    aiAssumptionsStatus={aiAssumptionsStatus} />;
}

test('preserves edited scenario inputs across scenario and tab changes', () => {
  const { rerender } = render(<Model />);
  fireEvent.change(screen.getByRole('combobox', { name: 'Forecast Horizon' }), { target: { value: '10' } });
  const driver = 'Revenue Growth (%) 2034';
  fireEvent.change(screen.getByRole('spinbutton', { name: driver }), { target: { value: '13.5' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mid-Year Convention' }));
  expect(screen.getByRole('cell', { name: '9.5' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Bear · 25%' }));
  expect(screen.queryByRole('spinbutton', { name: driver })).not.toBeInTheDocument();
  expect(screen.getByRole('spinbutton', { name: 'WACC (%)' })).toHaveValue(11);
  rerender(<Model active={false} />);
  expect(screen.queryByRole('heading', { name: 'DCF Assumptions' })).not.toBeInTheDocument();
  rerender(<Model />);
  expect(screen.getByRole('button', { name: 'Bear · 25%' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Base · 50%' }));
  expect(screen.getByRole('spinbutton', { name: driver })).toHaveValue(13.5);
  expect(screen.getByRole('checkbox', { name: 'Mid-Year Convention' })).toBeChecked();
});

test('shows the active historical fallback when a driver is cleared', () => {
  render(<Model />);
  const driver = screen.getByRole('spinbutton', { name: 'Revenue Growth (%) 2025' });
  expect(driver).toHaveValue(8);
  fireEvent.change(driver, { target: { value: '' } });
  expect(driver).toHaveValue(null);
  expect(driver).toHaveAttribute('placeholder', '5');
  expect(screen.getByRole('cell', { name: '$105.0' })).toBeInTheDocument();
});

test('updates expected fair value live and preserves edited weights across scenarios', () => {
  render(<Model />);
  const bear = screen.getByRole('spinbutton', { name: 'Bear Probability (%)' });
  const base = screen.getByRole('spinbutton', { name: 'Base Probability (%)' });
  const bull = screen.getByRole('spinbutton', { name: 'Bull Probability (%)' });
  expect(bear).toHaveValue(25);
  expect(base).toHaveValue(50);
  expect(bull).toHaveValue(25);
  const summary = screen.getByRole('status');
  const { bull: bullScenario } = buildDefaultScenarios(DEFAULT_DCF_ASSUMPTIONS, company);
  const bullValue = calculateDCF(company, bullScenario.assumptions);
  fireEvent.change(bear, { target: { value: '0' } });
  fireEvent.change(base, { target: { value: '' } });
  expect(within(summary).getByText(currency(bullValue.npvPerShareExitMultiple))).toBeInTheDocument();
  expect(within(summary).getByText(currency(bullValue.npvPerSharePerpetuity))).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Bull · 25%' }));
  expect(bear).toHaveValue(0);
  expect(base).toHaveValue(null);
  fireEvent.change(bull, { target: { value: '0' } });
  expect(within(summary).getAllByText('N/A')).toHaveLength(2);
});

test('applies CAPM WACC and shows unavailable perpetuity without losing exit valuation', () => {
  render(<Model />);
  fireEvent.click(screen.getByText('CAPM WACC Builder'));
  fireEvent.click(screen.getByRole('button', { name: 'Apply to Model' }));
  const wacc = screen.getByRole('spinbutton', { name: 'WACC (%)' });
  expect(wacc).toHaveValue(8.625);
  fireEvent.change(wacc, { target: { value: '2.5' } });
  expect(screen.getByRole('alert')).toHaveTextContent(/WACC greater than terminal growth/);
  const [exit, perpetuity] = screen.getAllByRole('article');
  expect(within(exit).queryByText('N/A')).not.toBeInTheDocument();
  expect(within(perpetuity).getAllByText('N/A').length).toBeGreaterThan(0);
  const sensitivity = screen.getByRole('table', { name: 'WACC vs. Terminal Growth' });
  expect(within(sensitivity).getByRole('cell', { name: 'N/A (active case)' })).toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Valuation Method' }), { target: { value: 'exitMultiple' } });
  expect(screen.getByRole('combobox', { name: 'Valuation Method' })).toHaveValue('exitMultiple');
  expect(screen.queryByText(/Infinity|NaN/)).not.toBeInTheDocument();
});

test('shows an empty state when financial history is unavailable', () => {
  render(<Model data={{ financials: [] }} />);
  expect(screen.getByRole('status')).toHaveTextContent('Financial history is required to build a DCF.');
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

test('ties the commentary to the active forecast, assumptions, and valuation', () => {
  render(<Model />);
  const approach = screen.getByRole('table', { name: 'Model Approach Summary' });
  const commentary = screen.getByRole('region', { name: 'Numbered Forecast Commentary' });
  const checks = screen.getByRole('region', { name: 'DCF Cross-Checks & Valuation Takeaway' });
  expect(within(approach).getByText(/Base \(active\) · 50%/)).toBeInTheDocument();
  expect(within(commentary).getAllByRole('heading')).toHaveLength(5);
  expect(within(checks).getByText(/Base model-implied value per share/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Bull · 25%' }));
  expect(within(approach).getByText(/Bull \(active\) · 25%/)).toBeInTheDocument();
  expect(within(checks).getByText(/Bull model-implied value per share/)).toBeInTheDocument();
  fireEvent.change(screen.getByRole('spinbutton', { name: 'WACC (%)' }), { target: { value: '2.5' } });
  const perp = within(checks).getByRole('row', { name: /^Perpetuity Growth / });
  within(perp).getAllByRole('cell').forEach((cell) => expect(cell).toHaveTextContent(/^—$/));
});

test('includes assumption provenance and sensitivity in the historical-baseline commentary', () => {
  render(<Model data={{ ...company, currentPrice: 100 }} aiAssumptionsStatus={{ source: 'fallback' }} />);
  const approach = screen.getByRole('table', { name: 'Model Approach Summary' });
  const checks = screen.getByRole('region', { name: 'DCF Cross-Checks & Valuation Takeaway' });
  expect(within(approach).getByText(/Historical-baseline heuristics/)).toBeInTheDocument();
  expect(within(checks).getByText(/sensitive to WACC and terminal inputs/)).toBeInTheDocument();
});
