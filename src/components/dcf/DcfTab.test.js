import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { DEFAULT_DCF_ASSUMPTIONS } from '../../utils/valuation/dcf';
import DcfTab from './DcfTab';

const company = {
  currentPrice: 3,
  sharesOutstanding: 100,
  financials: [{ year: 2024, revenue: 100, grossProfit: 60, ebitda: 30, capex: 5, nwc: 10, depAmort: 10 }]
};

function Model({ active, data = company }) {
  const [assumptions, setAssumptions] = useState(DEFAULT_DCF_ASSUMPTIONS);
  return <DcfTab active={active} companyData={data} dcfAssumptions={assumptions} onAssumptionsChange={setAssumptions} />;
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
