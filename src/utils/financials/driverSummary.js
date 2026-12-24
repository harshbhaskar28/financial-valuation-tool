import { balanceSheetInputs } from '../../services/statements';
import { periodLabel, priorLtm, yearEarlier } from '../../components/financials/periods';
import { formatNullablePercent, formatSignedCurrency } from '../formatters';
import { computeCommonSize, computeYoYGrowth } from './ratios';

export const DRIVER_CATEGORIES = {
  revenue: 'Revenue',
  costAndMargin: 'Cost & Margin',
  workingCapital: 'Working Capital',
  capexAndFcf: 'CapEx & FCF'
};

const difference = (current, prior) =>
  Number.isFinite(current) && Number.isFinite(prior) ? current - prior : null;
const bps = (current, prior) => {
  const change = difference(current, prior);
  return change === null ? null : Math.round(change * 100);
};

const ratioFields = {
  grossMargin: 'grossProfit', rdIntensity: 'rdExpense', sgaIntensity: 'sgaExpense',
  opexIntensity: 'operatingExpenses', operatingMargin: 'ebit', ebitdaMargin: 'ebitda',
  capexIntensity: 'capex', fcfMargin: 'fcf'
};

const comparablePeriod = (period, statements) =>
  period.period === 'LTM' ? priorLtm(period, statements)
    : yearEarlier(period, period.period === 'Q' ? statements.quarterly : statements.annual);

const quarterOpening = (period, quarterly) => {
  const index = quarterly.findIndex(({ date }) => date === period.date);
  const prior = quarterly[index - 1];
  const days = prior && (Date.parse(period.date) - Date.parse(prior.date)) / 86_400_000;
  return days >= 60 && days <= 120 ? prior : null;
};

function periodMetrics(period, statements) {
  const income = period.missingStatements.includes('incomeStatement') ? {} : period.incomeStatement;
  const cash = period.missingStatements.includes('cashFlow') ? {} : period.cashFlow;
  const balance = balanceSheetInputs(period);
  const opening = period.period === 'Q' ? quarterOpening(period, statements.quarterly)
    : (period.period === 'LTM' ? yearEarlier(period, statements.quarterly) : null)
      ?? yearEarlier(period, statements.annual);
  const capex = Number.isFinite(cash.capitalExpenditure) ? Math.abs(cash.capitalExpenditure) : null;
  const da = income.depreciationAndAmortization ?? cash.depreciationAndAmortization ?? null;
  const values = {
    ...balance,
    revenue: income.revenue ?? null,
    costOfRevenue: income.costOfRevenue ?? null,
    grossProfit: income.grossProfit ?? difference(income.revenue, income.costOfRevenue),
    rdExpense: income.researchAndDevelopmentExpenses ?? null,
    sgaExpense: income.sellingGeneralAndAdministrativeExpenses ?? null,
    operatingExpenses: income.operatingExpenses ?? null,
    ebit: income.ebit ?? null,
    da,
    ebitda: income.ebitda ?? difference(income.ebit, da === null ? null : -da),
    operatingCashFlow: cash.operatingCashFlow ?? null,
    changeInNwc: difference(balance.operatingNwc, balanceSheetInputs(opening).operatingNwc),
    capex,
    fcf: cash.freeCashFlow ?? difference(cash.operatingCashFlow, capex)
  };
  return {
    period,
    ...values,
    ...Object.fromEntries(Object.entries(ratioFields).map(([ratio, metric]) =>
      [ratio, computeCommonSize(values[metric], values.revenue)])),
    fcfConversion: computeCommonSize(values.fcf, values.ebitda)
  };
}

export function buildPnlFcfSummary(periods = [], statements = {
  annual: periods.filter((period) => period.period === 'FY'),
  quarterly: periods.filter((period) => period.period === 'Q')
}) {
  const columns = periods.slice(-4).map((period) => periodMetrics(period, statements));
  const latest = columns[columns.length - 1] ?? null;
  const comparison = latest && comparablePeriod(latest.period, statements);
  const prior = comparison ? periodMetrics(comparison, statements) : null;
  const yoy = Object.fromEntries(Object.keys(latest ?? {}).filter((key) => key !== 'period').map((key) => [
    key,
    key in ratioFields || key === 'fcfConversion' ? bps(latest[key], prior?.[key])
      : key === 'changeInNwc' ? difference(latest[key], prior?.[key])
      : computeYoYGrowth(latest[key], prior?.[key])
  ]));
  return { columns, latest, prior, yoy };
}

const signed = (value) => value > 0 ? '+' : '';
export const formatBps = (value) => Number.isFinite(value) ? `${signed(value)}${value.toLocaleString('en-US')} bps` : '—';
const growthLabel = (value) => `${signed(value)}${formatNullablePercent(value)}`;
const impactFor = (value) => value > 0 ? 'positive' : value < 0 ? 'negative' : 'neutral';

export function buildFallbackDriverCommentary(company, periods) {
  const { latest, prior, yoy } = buildPnlFcfSummary(periods, company.statements);
  const demo = company.statements?.source === 'demo';
  const attribution = { sourceType: 'financials', sourceLabel: demo ? 'Illustrative Demo Data' : 'Reported Financials' };
  const amount = (value) => `${formatSignedCurrency(value, 1, company.statements?.currency ?? null)}M`;
  const growth = (key, name) => Number.isFinite(yoy[key])
    ? `${name}: ${amount(prior[key])} → ${amount(latest[key])} (${growthLabel(yoy[key])} YoY).` : null;
  const ratio = (key, name) => Number.isFinite(latest?.[key])
    ? `${name}: ${formatNullablePercent(latest[key])}${Number.isFinite(yoy[key]) ? ` (${formatBps(yoy[key])} YoY)` : ''}.` : null;
  const balanceChange = (key, name) => {
    const change = difference(latest?.[key], prior?.[key]);
    return change === null ? null : `${name}: ${amount(prior[key])} → ${amount(latest[key])} (${signed(change)}${amount(change)} YoY).`;
  };
  const nwc = latest?.changeInNwc;
  const category = (key, metricBadge, impact, summary, bullets) => ({
    title: DRIVER_CATEGORIES[key], metricBadge, impact, summary,
    bullets: bullets.filter(Boolean).map((text) => ({ text, ...attribution }))
  });

  return {
    source: 'fallback',
    headline: latest
      ? `${periodLabel(latest.period)}${prior ? ` vs. ${periodLabel(prior.period)}` : ' · No comparable prior-year period'}${Number.isFinite(yoy.revenue) ? ` · Revenue ${growthLabel(yoy.revenue)} YoY` : ''}${Number.isFinite(yoy.fcf) ? ` · FCF ${growthLabel(yoy.fcf)} YoY` : ''}`
      : 'No financial statements are available.',
    categories: {
      revenue: category('revenue', growthLabel(yoy.revenue), impactFor(yoy.revenue),
        'Reported revenue movement. The statements alone do not establish price, volume or mix drivers.',
        [growth('revenue', 'Revenue') ?? (Number.isFinite(latest?.revenue) ? `Revenue: ${amount(latest.revenue)}.` : null)]),
      costAndMargin: category('costAndMargin', formatBps(yoy.ebitdaMargin), impactFor(yoy.ebitdaMargin),
        'Expense as a share of sales shows where spending grew faster or slower than revenue.',
        [growth('costOfRevenue', 'Cost of revenue'), ratio('grossMargin', 'Gross margin'),
          ratio('rdIntensity', 'R&D / revenue'), ratio('sgaIntensity', 'SG&A / revenue'),
          ratio('opexIntensity', 'Operating expenses / revenue'), ratio('ebitdaMargin', 'EBITDA margin')]),
      workingCapital: category('workingCapital', Number.isFinite(nwc) ? amount(nwc) : '—', impactFor(-nwc),
        'A rise in operating NWC is an implied use of cash; balance-sheet movements are not the reported cash-flow adjustment.',
        [Number.isFinite(nwc) ? `Operating NWC ${nwc === 0 ? 'was unchanged' : `${nwc > 0 ? 'rose' : 'fell'} by ${amount(Math.abs(nwc))}`} over the period.` : null,
          balanceChange('accountsReceivable', 'Receivables'), balanceChange('inventory', 'Inventory'),
          balanceChange('accountsPayable', 'Payables')]),
      capexAndFcf: category('capexAndFcf', growthLabel(yoy.fcf), impactFor(yoy.fcf),
        'Cash flow from operations and capital investment provide context for FCF and conversion.',
        [growth('operatingCashFlow', 'Operating cash flow'), ratio('capexIntensity', 'CapEx / revenue'),
          growth('fcf', 'FCF'), ratio('fcfConversion', 'FCF / EBITDA conversion')])
    },
    sources: latest ? [attribution] : []
  };
}

const sourceTypes = {
  '10-k': '10-K', '10-q': '10-Q', 'sec filing': 'SEC Filing',
  'earnings transcript': 'Earnings Transcript', 'management commentary': 'Management Commentary',
  'equity research': 'Equity Research', 'analyst consensus': 'Analyst Consensus',
  financials: 'financials'
};
const cleanText = (value) => typeof value === 'string' ? value.trim() : '';
const safeUrl = (value) => {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
};
const normalizeSource = (item) => {
  const rawType = cleanText(item?.sourceType);
  const sourceType = sourceTypes[rawType.toLowerCase()] ?? 'other';
  const sourceLabel = cleanText(item?.sourceLabel) || rawType || 'Source not provided';
  const url = safeUrl(item?.url);
  return { sourceType, sourceLabel, ...(url ? { url } : {}) };
};

export function normalizeDriverCommentary(payload, fallback) {
  const result = payload?.result ?? payload;
  const categories = { ...fallback.categories };
  let hasBackend = false;
  let hasFallback = false;
  for (const key of Object.keys(DRIVER_CATEGORIES)) {
    const category = result?.categories?.[key];
    const bullets = Array.isArray(category?.bullets) ? category.bullets.flatMap((item) => {
      const text = cleanText(item?.text);
      return text ? [{ text, ...normalizeSource(item) }] : [];
    }) : [];
    if (bullets.length === 0) {
      hasFallback = true;
      continue;
    }
    hasBackend = true;
    categories[key] = {
      title: cleanText(category.title) || DRIVER_CATEGORIES[key],
      metricBadge: cleanText(category.metricBadge) || fallback.categories[key].metricBadge,
      impact: ['positive', 'negative', 'neutral'].includes(category.impact) ? category.impact : fallback.categories[key].impact,
      summary: cleanText(category.summary),
      bullets
    };
  }
  if (!hasBackend) return fallback;
  return {
    ...fallback,
    source: 'backend',
    headline: cleanText(result.headline) || fallback.headline,
    categories,
    sources: [...(Array.isArray(result.sources) ? result.sources.map(normalizeSource) : []), ...(hasFallback ? fallback.sources : [])]
  };
}
