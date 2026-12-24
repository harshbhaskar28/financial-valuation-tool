import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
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
const attribution = ({ fallback, label, provider }) => (fallback ? label : provider && `AI-generated · ${provider}`);
const Attribution = ({ result }) => attribution(result)
  ? <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">{attribution(result)}</p> : null;
const primaryButton = 'rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50';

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
      memoError: result.error,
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
      qaError: result.error,
      exchanges: result.answer ? [...previous.exchanges, { question, ...result }] : previous.exchanges
    }));
  };

  return { ...current, generateMemo, ask };
}

export default function AiMemoPanel({ company, analyst, disabled }) {
  const [question, setQuestion] = useState('');
  const { memo, memoError, memoPending, exchanges, qaError, pendingQuestion, generateMemo, ask } = analyst;
  const qaDisabled = disabled || !!pendingQuestion;
  return (
    <section aria-labelledby="ai-memo" className="rounded-xl border border-indigo-200 bg-white p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="ai-memo" className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Sparkles size={18} className="text-indigo-700" aria-hidden="true" /> AI Investment Memo
          </h3>
          <p className="mt-1 text-sm text-slate-600">Request a company-specific memo and review its thesis against the reported statements.</p>
        </div>
        <button type="button" className={primaryButton} disabled={disabled || memoPending} onClick={generateMemo}>
          {memoPending ? 'Generating memo…' : 'Generate Investment Memo'}
        </button>
      </div>
      {memoError && <AlertBanner type="error">{memoError}</AlertBanner>}
      {memo && (
        <article aria-label={`${company.ticker} investment memo`} className="space-y-4 rounded-lg bg-indigo-50/60 p-4">
          <Attribution result={memo} />
          {sections.map(([field, label]) => {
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
                ) : <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{content}</p>}
              </section>
            );
          })}
        </article>
      )}
      <div className="mt-6 border-t border-slate-200 pt-5">
        <h4 className="font-semibold text-slate-900">Ask the Analyst</h4>
        <p className="mb-3 mt-1 text-sm text-slate-600">Pick a question or ask your own about {company.ticker}.</p>
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Suggested questions">
          {suggestedQuestions.map((suggestion) => (
            <button
              className="rounded-full border border-indigo-200 px-3 py-1.5 text-left text-sm text-indigo-800 hover:bg-indigo-50 disabled:opacity-50"
              type="button" key={suggestion} disabled={qaDisabled} onClick={() => ask(suggestion)}
            >{suggestion}</button>
          ))}
        </div>
        <form className="flex flex-wrap gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (!question.trim() || qaDisabled) return;
          ask(question);
          setQuestion('');
        }}>
          <input
            aria-label="Analyst question" placeholder="Ask about revenue, cash flow, or leverage…" maxLength={2000}
            value={question} onChange={(event) => setQuestion(event.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-indigo-600"
          />
          <button type="submit" disabled={qaDisabled || !question.trim()} className={primaryButton}>Ask</button>
        </form>
        {qaError && <div className="mt-3"><AlertBanner type="error">{qaError}</AlertBanner></div>}
        <div aria-live="polite" className="space-y-3">
          {exchanges.map(({ question, answer, citedMetrics, ...origin }, index) => (
            <article key={index} className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
              <h5 className="font-semibold text-slate-900">{question}</h5>
              <p className="mt-2 whitespace-pre-line text-slate-700">{answer}</p>
              {origin.fallback && <div className="mt-2"><Attribution result={origin} /></div>}
              {citedMetrics.length > 0 && (
                <ul aria-label="Cited metrics" className="mt-3 flex flex-wrap gap-2">
                  {citedMetrics.map((metric, metricIndex) => (
                    <li key={metricIndex} className="rounded-full bg-indigo-100 px-2 py-1 text-xs font-medium text-indigo-900">{metric}</li>
                  ))}
                </ul>
              )}
            </article>
          ))}
          {pendingQuestion && <p className="mt-3 text-sm text-slate-600">Analyzing: {pendingQuestion}</p>}
        </div>
      </div>
    </section>
  );
}
