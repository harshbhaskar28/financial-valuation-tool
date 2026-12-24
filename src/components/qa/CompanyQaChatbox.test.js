import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { askAIAnalyst, buildDemoCompanyData } from '../../services/api';
import CompanyQaChatbox from './CompanyQaChatbox';

jest.mock('../../services/api', () => ({
  ...jest.requireActual('../../services/api'),
  askAIAnalyst: jest.fn()
}));

const companyData = buildDemoCompanyData('TEST');
const filing = {
  id: 'S1', sourceType: 'sec_filing', label: 'SEC 10-K · 2025-12-31', detail: 'MD&A',
  excerpt: 'Sales grew due to higher subscription volumes.', url: 'https://www.sec.gov/Archives/example.htm'
};
const grounded = {
  answer: 'Revenue grew because subscriptions increased. [S1]', citations: [filing],
  citedMetrics: ['FY 2025 revenue'], grounded: true, provider: 'groq', error: null
};
const insufficient = {
  answer: 'The available sources do not contain enough information.', citations: [], citedMetrics: [],
  grounded: false, ungroundedReason: 'No filing reports this.', fallback: true,
  provider: 'local', label: 'Local cited excerpts (not AI-generated)', error: null
};

beforeEach(() => askAIAnalyst.mockReset());

test('opens anywhere, sends live model context and renders grounded answers and SEC citations', async () => {
  askAIAnalyst.mockResolvedValueOnce(grounded).mockResolvedValueOnce(insufficient);
  const assumptions = { wacc: 11 };
  const comps = [{ ticker: 'PEER', evEbitda: 12, pe: 30 }, { ticker: 'DEMO', evEbitda: 8, isDemo: true }];
  render(<CompanyQaChatbox companyData={companyData} dcfAvailable dcfAssumptions={assumptions} comps={comps} />);
  const launcher = screen.getByRole('button', { name: 'Ask about TEST' });
  expect(launcher).toHaveAttribute('aria-expanded', 'false');
  userEvent.click(launcher);
  expect(launcher).toHaveAttribute('aria-expanded', 'true');
  const questions = within(screen.getByRole('group', { name: 'Suggested questions' }));
  expect(questions.getAllByRole('button')).toHaveLength(3);
  expect(screen.getByRole('button', { name: 'Ask', exact: true })).toBeDisabled();
  const suggestion = 'Why did revenue increase?';
  userEvent.click(questions.getByRole('button', { name: suggestion }));
  expect(await screen.findByText('Grounded · 1 source')).toBeInTheDocument();
  expect(screen.getByText('AI-generated · Groq')).toBeInTheDocument();
  expect(screen.getAllByText('[S1]')).toHaveLength(2);
  expect(askAIAnalyst).toHaveBeenCalledWith(companyData, suggestion, {
    modelContext: {
      dcfAssumptions: assumptions,
      dcfResults: expect.objectContaining({ npvPerShareExitMultiple: expect.any(Number) }),
      comps: [expect.objectContaining({ ticker: 'PEER', evEbitda: 12, pe: 30 })]
    },
    history: []
  });
  const citations = within(screen.getByRole('list', { name: 'Citations' }));
  expect(citations.getByText('SEC Filing')).toBeInTheDocument();
  expect(citations.getByText(filing.label)).toBeInTheDocument();
  expect(citations.getByText(filing.excerpt)).toBeInTheDocument();
  const link = citations.getByRole('link', { name: 'Open SEC EDGAR filing' });
  expect(link).toHaveAttribute('href', filing.url);
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  expect(within(screen.getByRole('list', { name: 'Cited metrics' })).getByText('FY 2025 revenue')).toBeInTheDocument();

  userEvent.type(screen.getByRole('textbox', { name: 'Company question' }), '  How much debt?  {enter}');
  expect(await screen.findByText(insufficient.answer)).toBeInTheDocument();
  expect(askAIAnalyst).toHaveBeenLastCalledWith(companyData, 'How much debt?', expect.objectContaining({
    history: [{ role: 'user', content: suggestion }, { role: 'assistant', content: grounded.answer }]
  }));
  expect(screen.getByText('Grounded · 1 source')).toBeInTheDocument();
});

test('shows insufficient evidence and fallback attribution, without a fabricated citation', async () => {
  askAIAnalyst.mockResolvedValueOnce(insufficient);
  render(<CompanyQaChatbox inline companyData={companyData} dcfAvailable isDemoData />);
  expect(screen.getByRole('region', { name: 'TEST company Q&A' })).toBeInTheDocument();
  expect(screen.queryByText('What is the DCF model-implied value?')).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'What was annual free cash flow?' }));
  expect(await screen.findByText('Insufficient data in sources')).toBeInTheDocument();
  expect(screen.getByText(insufficient.label)).toBeInTheDocument();
  expect(screen.getByText(insufficient.ungroundedReason)).toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Citations' })).not.toBeInTheDocument();
  expect(askAIAnalyst).toHaveBeenCalledWith(companyData, 'What was annual free cash flow?', {
    modelContext: { comps: [] }, history: []
  });
});

test('blocks suggestions and typed questions until the current model assumptions are ready', async () => {
  askAIAnalyst.mockResolvedValueOnce(grounded);
  const props = { inline: true, companyData, dcfAvailable: true };
  const { rerender } = render(<CompanyQaChatbox {...props} dcfAssumptions={{ wacc: 10 }} disabled />);
  const starter = screen.getByRole('button', { name: 'What is the DCF model-implied value?' });
  const input = screen.getByRole('textbox', { name: 'Company question' });
  expect(starter).toBeDisabled();
  userEvent.click(starter);
  userEvent.type(input, 'What is the WACC?{enter}');
  expect(screen.getByRole('button', { name: 'Ask', exact: true })).toBeDisabled();
  expect(askAIAnalyst).not.toHaveBeenCalled();

  rerender(<CompanyQaChatbox {...props} dcfAssumptions={{ wacc: 13 }} />);
  expect(starter).toBeEnabled();
  userEvent.click(screen.getByRole('button', { name: 'Ask', exact: true }));
  await screen.findByText('Grounded · 1 source');
  expect(askAIAnalyst).toHaveBeenCalledWith(companyData, 'What is the WACC?', expect.objectContaining({
    modelContext: expect.objectContaining({ dcfAssumptions: { wacc: 13 } })
  }));
});

test('keeps the conversation across tabs, resets it for a different ticker and shows request failures', async () => {
  askAIAnalyst.mockResolvedValueOnce(grounded).mockResolvedValueOnce({ error: 'Q&A is temporarily unavailable.' });
  const { rerender } = render(<CompanyQaChatbox inline companyData={companyData} />);
  userEvent.click(screen.getByRole('button', { name: 'Why did revenue increase?' }));
  await screen.findByText('Grounded · 1 source');
  rerender(<CompanyQaChatbox companyData={companyData} />);
  userEvent.click(screen.getByRole('button', { name: 'Ask about TEST' }));
  expect(screen.getByText('Grounded · 1 source')).toBeInTheDocument();
  rerender(<CompanyQaChatbox inline companyData={{ ...companyData, ticker: 'NEXT' }} />);
  expect(screen.queryByText('Grounded · 1 source')).not.toBeInTheDocument();
  userEvent.click(screen.getByRole('button', { name: 'Why did revenue increase?' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('An answer is unavailable right now. Please try again later.');
  expect(screen.queryByRole('list', { name: 'Citations' })).not.toBeInTheDocument();
});
