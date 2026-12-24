import React, { useState } from 'react';
import { MessageSquareText, Sparkles } from 'lucide-react';
import { askAIAnalyst, fetchAIMemo } from '../../services/api';
import AlertBanner from '../common/AlertBanner';

const emptySession = { memo: null, memoError: null, memoPending: false, exchanges: [], qaError: null, pendingQuestion: null };
const sections = [
  ['summary', 'Executive Summary'], ['bullThesis', 'Bull Thesis'], ['bearThesis', 'Bear Thesis'],
  ['moat', 'Competitive Moat'], ['risks', 'Key Risks'], ['valuationTakeaway', 'Valuation Takeaway']
];
const suggestedQuestions = [
  'What drove the latest change in revenue and margins?',
  'How has free cash flow changed year over year?',
  'What do the balance sheet and debt levels tell us?'
];
const attribution = ({ fallback, label, provider }) => (fallback ? label : provider && 'AI-generated');
const Attribution = ({ result }) => attribution(result)
  ? <p className="eyebrow">{attribution(result)}</p> : null;

export function useAnalyst(company) {
  const [session, setSession] = useState(null);
  const current = session?.company === company ? session : emptySession;

  const start = (patch) => setSession((previous) => ({
    ...(previous?.company === company ? previous : emptySession), company, ...patch
  }));
  const finish = (patch) => setSession((previous) =>
    previous?.company === company ? { ...previous, ...patch(previous) } : previous);

  const generateMemo = async () => {
    if (!company || current.memoPending) return;
    start({ memoPending: true, memoError: null });
    const result = await fetchAIMemo(company);
    finish(() => ({
      memoPending: false,
      memoError: Boolean(result.error),
      memo: result.memo ? result : null
    }));
  };

  const ask = async (input) => {
    const question = input.trim();
    if (!company || !question || current.pendingQuestion) return;
    start({ pendingQuestion: question, qaError: null });
    const result = await askAIAnalyst(company, question);
    finish((previous) => ({
      pendingQuestion: null,
      qaError: Boolean(result.error),
      exchanges: result.answer ? [...previous.exchanges, { question, ...result }] : previous.exchanges
    }));
  };

  return { ...current, generateMemo, ask };
}

export default function AiMemoPanel({ company, analyst, disabled, overview }) {
  const [question, setQuestion] = useState('');
  const { memo, memoError, memoPending, exchanges, qaError, pendingQuestion, generateMemo, ask } = analyst;
  const qaDisabled = disabled || !!pendingQuestion;
  return (
    <section aria-label="Analyst Commentary & Company Q&A" className="workspace-card p-4 sm:p-6">
      <p className="eyebrow mb-4">Analyst Commentary &amp; Company Q&amp;A</p>
      <div className="grid gap-4 lg:grid-cols-[5fr_4fr]">
        <div className={`min-w-0 rounded-xl border border-line p-4 sm:p-5 ${overview ? 'order-2 lg:order-none' : ''}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 id="ai-memo" className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                <Sparkles size={18} className="text-forest" aria-hidden="true" /> AI Investment Memo
              </h3>
              <p className="mt-1 text-sm text-slate-600">Request a company-specific memo and review its thesis against the reported statements.</p>
            </div>
            <button type="button" className="action-secondary" disabled={disabled || memoPending} onClick={generateMemo}>
              {memoPending ? 'Generating memo…' : 'Generate Investment Memo'}
            </button>
          </div>
          {memoError && <div className="mt-3"><AlertBanner type="error">The investment memo is unavailable right now. Please try again later.</AlertBanner></div>}
          {memo && (
            <article aria-label={`${company.ticker} investment memo`} className="mt-4 space-y-4 rounded-lg bg-gray-50 p-4">
              <Attribution result={memo} />
              {sections.filter(([field]) => !overview || field !== 'risks').map(([field, label]) => {
                const content = memo.memo[field];
                return (
                  <section key={field}>
                    <h4 className="font-semibold text-slate-900">{label}</h4>
                    {Array.isArray(content) ? (
                      content.length > 0 ? (
                        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                          {content.map((item, index) => <li key={index}>{item}</li>)}
                        </ul>
                      ) : <p className="mt-1 text-sm text-slate-600">No items returned.</p>
                    ) : <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700">{content}</p>}
                  </section>
                );
              })}
            </article>
          )}
        </div>
        <div className="min-w-0 rounded-xl border border-forest-line bg-gray-50 p-4 sm:p-5">
            <h4 className="flex items-center gap-2 font-bold"><MessageSquareText size={18} className="text-forest" aria-hidden="true" /> Ask the Analyst</h4>
            <p className="mb-3 mt-1 text-sm text-muted">Ask about {company.ticker}’s financials. Answers use the company data available to this workspace.</p>
            <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Suggested questions">
              {suggestedQuestions.map((suggestion) => (
                <button
                  className="rounded-full border border-forest-line bg-white px-3 py-1.5 text-left text-xs font-semibold text-forest enabled:hover:bg-forest-soft disabled:opacity-50"
                  type="button" key={suggestion} disabled={qaDisabled} onClick={() => ask(suggestion)}
                >{suggestion}</button>
              ))}
            </div>
            <form className="flex gap-2" onSubmit={(event) => {
              event.preventDefault();
              if (!question.trim() || qaDisabled) return;
              ask(question);
              setQuestion('');
            }}>
              <input
                aria-label="Analyst question" placeholder="Ask about revenue, cash flow, or leverage…" maxLength={2000}
                value={question} onChange={(event) => setQuestion(event.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
              />
              <button type="submit" disabled={qaDisabled || !question.trim()} className="action-primary">Ask</button>
            </form>
            {qaError && <div className="mt-3"><AlertBanner type="error">An answer is unavailable right now. Please try again later.</AlertBanner></div>}
            <div aria-live="polite" className="space-y-3">
              {exchanges.map(({ question, answer, citedMetrics, ...origin }, index) => (
                <article key={index} className="mt-3 rounded-lg border border-line bg-white p-3 text-sm">
                  <h5 className="ml-4 rounded-lg bg-forest-soft p-2 font-semibold text-forest">{question}</h5>
                  <p className="mt-2 whitespace-pre-line px-1 leading-relaxed text-muted">{answer}</p>
                  {origin.fallback && <div className="mt-2"><Attribution result={origin} /></div>}
                  {citedMetrics.length > 0 && (
                    <ul aria-label="Cited metrics" className="mt-3 flex flex-wrap gap-2">
                      {citedMetrics.map((metric, metricIndex) => (
                        <li key={metricIndex} className="rounded-full bg-forest-soft px-2 py-1 text-xs font-medium text-forest">{metric}</li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
              {pendingQuestion && <p className="mt-3 text-sm text-slate-600">Analyzing: {pendingQuestion}</p>}
            </div>
        </div>
      </div>
    </section>
  );
}
