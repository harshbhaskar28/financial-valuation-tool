import React, { useEffect, useId, useRef, useState } from 'react';
import { MessageSquare, X } from 'lucide-react';
import { askAIAnalyst } from '../../services/api';
import { calculateDCF } from '../../utils/valuation/dcf';

const starters = [
  'Why did revenue increase?',
  'What was annual free cash flow?',
  'What is the DCF model-implied value?'
];
const sourceTypes = { sec_filing: 'SEC Filing', financials: 'Financials', model_output: 'Model Output' };
const providers = { groq: 'Groq', gemini: 'Gemini', openrouter: 'OpenRouter', anthropic: 'Anthropic' };
const pill = 'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold';
const button = 'rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50';

function Answer({ reply }) {
  const { answer, citations = [], citedMetrics = [], grounded, ungroundedReason, fallback, label, provider } = reply;
  const origin = fallback ? label || 'Local fallback' : provider && `AI-generated · ${providers[provider] ?? provider}`;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-2 flex flex-wrap gap-1.5">
        {grounded === false ? (
          <span className={`${pill} bg-amber-100 text-amber-900`}>Insufficient data in sources</span>
        ) : citations.length > 0 ? (
          <span className={`${pill} bg-emerald-100 text-emerald-900`}>Grounded · {citations.length} {citations.length === 1 ? 'source' : 'sources'}</span>
        ) : (
          <span className={`${pill} bg-slate-100 text-slate-800`}>No citations provided</span>
        )}
        {origin && <span className={`${pill} bg-indigo-50 text-indigo-800`}>{origin}</span>}
      </div>
      <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">
        {answer.split(/(\[S\d+\])/g).map((part, index) => {
          const id = part.slice(1, -1);
          return citations.some((source) => source.id === id)
            ? <span key={index} className={`${pill} bg-indigo-100 text-indigo-900`}>{part}</span> : part;
        })}
      </p>
      {grounded === false && ungroundedReason && <p className="mt-2 text-xs text-slate-600">{ungroundedReason}</p>}
      {citations.length > 0 && (
        <ul aria-label="Citations" className="mt-3 space-y-2">
          {citations.map(({ id, sourceType, label: sourceLabel, detail, excerpt, url }) => (
            <li key={id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-indigo-800">[{id}]</span>
                <span className={`${pill} bg-white text-slate-700 ring-1 ring-slate-200`}>{sourceTypes[sourceType] ?? 'Source'}</span>
              </div>
              <p className="mt-2 font-semibold text-slate-900">{sourceLabel}</p>
              {detail && <p className="mt-0.5 text-slate-600">{detail}</p>}
              <p className="mt-1 whitespace-pre-line leading-relaxed">{excerpt}</p>
              {/^https?:\/\//i.test(url || '') && (
                <a href={url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block font-semibold text-indigo-800 underline">
                  {sourceType === 'sec_filing' ? 'Open SEC EDGAR filing' : 'Open original source'}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {citedMetrics.length > 0 && (
        <ul aria-label="Cited metrics" className="mt-2 flex flex-wrap gap-1.5">
          {citedMetrics.map((metric, index) => <li key={index} className={`${pill} bg-slate-100 text-slate-800`}>{metric}</li>)}
        </ul>
      )}
    </div>
  );
}

function Chat({ companyData, dcfAssumptions, dcfAvailable, comps = [], isDemoData, inline = false, disabled = false }) {
  const [inlineOpen, setInlineOpen] = useState(true);
  const [floatingOpen, setFloatingOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const toggle = useRef(null);
  const transcript = useRef(null);
  const panel = useRef(null);
  const panelId = useId();
  const headingId = useId();
  const open = inline ? inlineOpen : floatingOpen;
  const setOpen = inline ? setInlineOpen : setFloatingOpen;
  const canSend = !disabled && !pending;
  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages, pending, open, inline]);
  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };

  const send = async (text) => {
    const question = text.trim();
    if (!question || !canSend) return;
    const history = messages.filter((message) => !message.error)
      .slice(-4).map(({ role, content }) => ({ role, content }));
    const modelContext = {
      ...(dcfAvailable && !isDemoData && { dcfAssumptions, dcfResults: calculateDCF(companyData, dcfAssumptions) }),
      comps: comps.filter((comp) => !comp.isDemo).map(({ ticker, evRevenue, evEbitda, evEbit, pe, pFcf }) => ({
        ticker, evRevenue, evEbitda, evEbit, pe, pFcf
      }))
    };
    setDraft('');
    setError(null);
    setPending(true);
    setMessages((previous) => [...previous, { role: 'user', content: question }]);
    const reply = await askAIAnalyst(companyData, question, { modelContext, history });
    if (reply.error) {
      setError(reply.error);
      setMessages((previous) => [...previous.slice(0, -1), { role: 'user', content: question, error: true }]);
    } else {
      setMessages((previous) => [...previous, { role: 'assistant', content: reply.answer, reply }]);
    }
    setPending(false);
  };

  return (
    <>
      <button ref={toggle} type="button" aria-expanded={open} aria-controls={open ? panelId : undefined}
        onClick={() => {
          if (inline && open) panel.current?.focus();
          else if (open) close();
          else setOpen(true);
        }}
        className={`${button} fixed bottom-4 right-4 z-40 flex items-center gap-2 shadow-lg sm:bottom-6 sm:right-6`}>
        <MessageSquare size={17} aria-hidden="true" /> Ask about {companyData.ticker}
      </button>
      {open && (
        <section ref={panel} id={panelId} tabIndex={-1} aria-labelledby={headingId} onKeyDown={(event) => {
          if (event.key === 'Escape') close();
        }} className={`flex min-h-0 flex-col overflow-hidden rounded-xl border border-indigo-200 bg-slate-50 ${inline
          ? 'mb-16 mt-4'
          : 'fixed bottom-16 left-4 right-4 z-50 max-h-[min(36rem,calc(100dvh-5rem))] shadow-xl sm:bottom-20 sm:left-auto sm:right-6 sm:w-[28rem]'}`}>
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-indigo-100 bg-white p-4">
            <div>
              <h2 id={headingId} className="text-lg font-semibold text-slate-900">{companyData.ticker} company Q&A</h2>
              <p className="mt-1 text-sm text-slate-600">Ask about SEC filings, reported results, or model-implied value.</p>
            </div>
            <button type="button" onClick={close} aria-label="Close company Q&A" className="rounded p-1 text-slate-700 hover:bg-slate-100">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div ref={transcript} className={`min-h-0 space-y-3 overflow-y-auto px-4 py-3 ${inline ? 'max-h-96' : ''}`} role="log" aria-label="Company Q&A conversation">
            {messages.length === 0 && (
              <div role="group" aria-label="Suggested questions" className="flex flex-wrap gap-2">
                {starters.filter((_, index) => index !== 2 || (dcfAvailable && !isDemoData)).map((suggestion) => (
                  <button type="button" key={suggestion} onClick={() => send(suggestion)} disabled={!canSend}
                    className="rounded-full border border-indigo-200 bg-white px-3 py-1.5 text-left text-sm font-medium text-indigo-800 hover:bg-indigo-50 disabled:opacity-50">
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
            {messages.map(({ role, content, reply }, index) => role === 'user' ? (
              <p key={index} className="ml-auto w-fit max-w-full rounded-xl bg-indigo-100 px-3 py-2 text-sm text-indigo-950">{content}</p>
            ) : <Answer key={index} reply={reply} />)}
            {disabled && <p role="status" className="text-sm text-slate-600">Preparing company data and model assumptions…</p>}
            {pending && <p role="status" className="text-sm text-slate-600">Checking available sources…</p>}
            {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
          </div>
          <form className="flex shrink-0 gap-2 border-t border-indigo-100 bg-white p-3" onSubmit={(event) => {
            event.preventDefault();
            send(draft);
          }}>
            <input aria-label="Company question" placeholder="Ask about the company…" maxLength={2000} value={draft}
              onChange={(event) => setDraft(event.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-indigo-600" />
            <button type="submit" className={button} disabled={!draft.trim() || !canSend}>Ask</button>
          </form>
        </section>
      )}
    </>
  );
}

export default function CompanyQaChatbox(props) {
  return props.companyData ? <Chat key={props.companyData.ticker} {...props} /> : null;
}
