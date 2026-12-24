import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { fetchAIMemo } from '../../services/api';
import AlertBanner from '../common/AlertBanner';

const emptySession = { memo: null, memoError: null, memoPending: false };
const sections = [
  ['summary', 'Executive Summary'], ['bullThesis', 'Bull Thesis'], ['bearThesis', 'Bear Thesis'],
  ['moat', 'Competitive Moat'], ['risks', 'Key Risks'], ['valuationTakeaway', 'Valuation Takeaway']
];
const attribution = ({ fallback, label, provider }) => (fallback ? label : provider && 'AI-generated');
const Attribution = ({ result }) => attribution(result)
  ? <p className="eyebrow">{attribution(result)}</p> : null;

export function useAnalyst(company, getModelContext) {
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
    const modelContext = getModelContext?.();
    const result = modelContext ? await fetchAIMemo(company, modelContext) : await fetchAIMemo(company);
    finish(() => ({
      memoPending: false,
      memoError: Boolean(result.error),
      memo: result.memo ? result : null
    }));
  };

  return { ...current, generateMemo };
}

export default function AiMemoPanel({ company, analyst, disabled, overview }) {
  const { memo, memoError, memoPending, generateMemo } = analyst;
  return (
    <section aria-label="Analyst Commentary" className="workspace-card p-4 sm:p-6">
      <p className="eyebrow mb-4">Analyst Commentary</p>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="ai-memo" className="flex items-center gap-2 text-lg font-semibold text-ink">
            <Sparkles size={18} className="text-forest" aria-hidden="true" /> AI Investment Memo
          </h3>
          <p className="mt-1 text-sm text-muted">Request a company-specific memo and review its thesis against the reported statements.</p>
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
                <h4 className="font-semibold text-ink">{label}</h4>
                {Array.isArray(content) ? (
                  content.length > 0 ? (
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">
                      {content.map((item, index) => <li key={index}>{item}</li>)}
                    </ul>
                  ) : <p className="mt-1 text-sm text-muted">No items returned.</p>
                ) : <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-muted">{content}</p>}
              </section>
            );
          })}
        </article>
      )}
    </section>
  );
}
