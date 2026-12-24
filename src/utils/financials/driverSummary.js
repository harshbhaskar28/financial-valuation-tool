import { balanceSheetInputs } from '../../services/statements';
import { periodLabel, priorLtm, yearEarlier } from '../../components/financials/periods';
import { formatNullablePercent, formatSignedCurrency } from '../formatters';
import { computeBankMetrics, isBankCompany } from '../valuation/bankValuation';
import { computeCagr, computeCommonSize, computeYoYGrowth } from './ratios';

export const DRIVER_CATEGORIES = {
  revenue: 'Revenue',
  costAndMargin: 'Cost & Margin',
  workingCapital: 'Working Capital',
  capexAndFcf: 'CapEx & FCF'
};
export const DRIVER_CALLOUTS = { revenue: 1, costAndMargin: 2, workingCapital: 3, capexAndFcf: 4 };

const BANK_DRIVER_CATEGORIES = {
  nii: 'Net Interest Income',
  creditQuality: 'Credit Quality & Provisions',
  efficiency: 'Operating Efficiency',
  capital: 'Capital & Returns'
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
  const openingBalance = balanceSheetInputs(opening);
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
    changeInNwc: difference(balance.operatingNwc, openingBalance.operatingNwc),
    capex,
    fcf: cash.freeCashFlow ?? difference(cash.operatingCashFlow, capex)
  };
  return {
    period,
    openingBalance,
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
  const keys = Object.keys(latest ?? {}).filter((key) => !['period', 'openingBalance'].includes(key));
  const yoy = Object.fromEntries(keys.map((key) => [
    key,
    key in ratioFields || key === 'fcfConversion' ? bps(latest[key], prior?.[key])
      : key === 'changeInNwc' ? difference(latest[key], prior?.[key])
      : computeYoYGrowth(latest[key], prior?.[key])
  ]));
  const first = columns[0];
  const startDate = first?.period.date;
  const endDate = latest?.period.date;
  const annualHistory = columns.every(({ period }) => period.period === 'FY');
  const years = startDate?.slice(5) === endDate?.slice(5)
    ? Number(endDate?.slice(0, 4)) - Number(startDate?.slice(0, 4))
    : (Date.parse(endDate) - Date.parse(startDate)) / (365.25 * 86_400_000);
  const cagr = Object.fromEntries(keys.map((key) => [
    key,
    annualHistory && !(key in ratioFields) && !['fcfConversion', 'changeInNwc', 'operatingNwc'].includes(key) && latest[key] > 0
      ? computeCagr(first[key], latest[key], years) : null
  ]));
  return { columns, latest, prior, yoy, cagr };
}

const signed = (value) => value > 0 ? '+' : '';
export const formatBps = (value) => Number.isFinite(value) ? `${signed(value)}${value.toLocaleString('en-US')} bps` : '—';
const growthLabel = (value) => `${signed(value)}${formatNullablePercent(value)}`;
const impactFor = (value) => value > 0 ? 'positive' : value < 0 ? 'negative' : 'neutral';
const SHARP_OCF_DECLINE_PCT = -20;

const tradeDrivers = [
  ['accountsReceivable', 'Receivables'], ['inventory', 'Inventory'], ['accountsPayable', 'Payables']
];
const nwcMovement = (change, amount) => change === 0 ? 'was unchanged'
  : `${change > 0 ? 'rose' : 'fell'} by ${amount(Math.abs(change))}`;
const nwcCashImpact = (change) => change > 0 ? 'cash use' : change < 0 ? 'cash source' : 'no cash impact';

export function reconcileWorkingCapital(latest, currency) {
  const amount = (value) => `${formatSignedCurrency(value, 1, currency)}M`;
  const nwc = latest?.changeInNwc;
  const opening = latest?.openingBalance;
  const drivers = tradeDrivers.map(([key, name]) => ({ key, name, change: difference(latest?.[key], opening?.[key]) }));
  const [receivables, inventory, payables] = drivers.map(({ change }) => change);
  const tradeChange = [receivables, inventory, payables].every(Number.isFinite)
    ? receivables + inventory - payables : null;
  const otherChange = difference(nwc, tradeChange);
  const movement = (change) => `${nwcMovement(change, amount)} (${nwcCashImpact(change)})`;
  const reconciliation = otherChange === null ? null
    : `Trade working capital (receivables + inventory − payables) ${movement(tradeChange)}; other operating current items, net, ${movement(otherChange)}. Together, operating NWC ${movement(nwc)}.`;
  const driverDetails = drivers.map(({ key, name, change }) => change === null ? null
    : `${name}: ${amount(opening[key])} → ${amount(latest[key])} (${signed(change)}${amount(change)} over the period).`);
  return { reconciliation, driverDetails };
}

function bankDriverInputs(company, periods) {
  const statements = { annual: [], quarterly: [], ...company.statements };
  const selected = (periods ?? [statements.ltm ?? statements.annual[statements.annual.length - 1]]).filter(Boolean);
  const period = selected[selected.length - 1];
  const priorPeriod = period && comparablePeriod(period, statements);
  const latest = computeBankMetrics(company, period);
  const prior = priorPeriod ? computeBankMetrics(company, priorPeriod) : null;
  const currency = statements.currency ?? company.currency ?? null;
  const amount = (value) => `${formatSignedCurrency(value, 1, currency)}M`;
  return {
    period, priorPeriod, latest, amount, perShare: (value) => formatSignedCurrency(value, 2, currency),
    niiGrowth: computeYoYGrowth(latest.nii, prior?.nii),
    provisionGrowth: computeYoYGrowth(latest.provisionForCreditLosses, prior?.provisionForCreditLosses),
    efficiencyChange: bps(latest.efficiencyRatio, prior?.efficiencyRatio),
    efficiencyWorsened: difference(latest.efficiencyRatio, prior?.efficiencyRatio) > 1,
    niiShare: computeCommonSize(latest.nii, latest.totalBankRevenue)
  };
}

const metricText = (value, text) => Number.isFinite(value) ? text() : null;
const metricSentence = (parts) => parts.some(Boolean) ? `${parts.filter(Boolean).join('; ')}.` : null;

function buildBankDriverCommentary(company, periods) {
  const { period, priorPeriod, latest, amount, perShare, niiGrowth, provisionGrowth,
    efficiencyChange, efficiencyWorsened, niiShare } = bankDriverInputs(company, periods);
  const { nii, provisionForCreditLosses, provisionToNii, noninterestExpense, efficiencyRatio,
    tceRatio, rotce, tbvPerShare, tbvEstimated } = latest;
  const source = { sourceType: 'financials', sourceLabel: company.statements?.source === 'demo'
    ? 'Illustrative Demo Data' : 'Reported Financials' };
  const category = (key, metricBadge, impact, parts) => {
    const text = metricSentence(parts);
    return {
      title: BANK_DRIVER_CATEGORIES[key], calloutNumber: Object.keys(BANK_DRIVER_CATEGORIES).indexOf(key) + 1,
      metricBadge, impact, summary: '', bullets: text ? [{ text, ...source }] : []
    };
  };
  const capitalPressure = (Number.isFinite(tceRatio) && tceRatio < 7)
    || (period?.period !== 'Q' && Number.isFinite(rotce) && rotce < 10);
  const categories = {
    nii: category('nii', growthLabel(niiGrowth), impactFor(niiGrowth), [
      metricText(nii, () => `Net interest income was ${amount(nii)}`),
      metricText(niiGrowth, () => `${growthLabel(niiGrowth)} YoY`),
      metricText(niiShare, () => `${formatNullablePercent(niiShare)} of bank revenue`)
    ]),
    creditQuality: category('creditQuality', formatNullablePercent(provisionToNii),
      provisionGrowth > 10 || provisionToNii > 15 ? 'negative' : 'neutral', [
        metricText(provisionForCreditLosses, () => `Credit loss provisions were ${amount(provisionForCreditLosses)}`),
        metricText(provisionGrowth, () => `${growthLabel(provisionGrowth)} YoY`),
        metricText(provisionToNii, () => `${formatNullablePercent(provisionToNii)} of NII`)
      ]),
    efficiency: category('efficiency', formatNullablePercent(efficiencyRatio),
      efficiencyWorsened || efficiencyRatio > 65 ? 'negative' : 'neutral', [
        metricText(efficiencyRatio, () => `Efficiency ratio was ${formatNullablePercent(efficiencyRatio)}`),
        metricText(efficiencyChange, () => `${formatBps(efficiencyChange)} YoY`),
        metricText(noninterestExpense, () => `noninterest expense was ${amount(noninterestExpense)}`)
      ]),
    capital: category('capital', formatNullablePercent(tceRatio), capitalPressure ? 'negative' : 'neutral', [
      metricText(rotce, () => `${tbvEstimated ? 'Estimated ROTCE' : 'ROTCE'} was ${formatNullablePercent(rotce)}`),
      metricText(tbvPerShare, () => `${tbvEstimated ? 'estimated ' : ''}TBV/share was ${perShare(tbvPerShare)}`),
      metricText(tceRatio, () => `${tbvEstimated ? 'estimated ' : ''}TCE / tangible assets was ${formatNullablePercent(tceRatio)}`)
    ])
  };
  const hasData = Object.values(categories).some(({ bullets }) => bullets.length);
  return {
    source: 'fallback',
    headline: period ? `${periodLabel(period)}${priorPeriod ? ` vs. ${periodLabel(priorPeriod)}` : ' · No comparable prior-year period'}`
      : hasData ? 'Latest bank financials' : 'No bank financial statements are available.',
    categories,
    sources: hasData ? [source] : []
  };
}

export function buildBankThesisRisks(company, periods) {
  if (!isBankCompany(company)) return [];
  const { latest, amount, niiGrowth, provisionGrowth, efficiencyChange, niiShare } = bankDriverInputs(company, periods);
  const { nii, provisionForCreditLosses, provisionToNii, efficiencyRatio, tceRatio, rotce, tbvEstimated } = latest;
  const niiEvidence = [metricText(nii, () => `NII was ${amount(nii)}`),
    metricText(niiShare, () => `${formatNullablePercent(niiShare)} of revenue`),
    metricText(niiGrowth, () => `${growthLabel(niiGrowth)} YoY`)].filter(Boolean).join(', ');
  const provisions = [metricText(provisionForCreditLosses, () => `Provisions were ${amount(provisionForCreditLosses)}`),
    metricText(provisionToNii, () => `${formatNullablePercent(provisionToNii)} of NII`),
    metricText(provisionGrowth, () => `${growthLabel(provisionGrowth)} YoY`)].filter(Boolean).join(', ');
  const capital = [metricText(tceRatio, () => `${formatNullablePercent(tceRatio)} TCE / tangible assets`),
    metricText(rotce, () => `${formatNullablePercent(rotce)} ROTCE`)].filter(Boolean).join(' and ');
  return [
    niiEvidence ? `Rate sensitivity: ${niiEvidence}; higher funding costs or lower asset yields could compress it.`
      : 'Rate sensitivity: NII was unavailable for this period, so reliance on the interest spread could not be measured.',
    provisions ? `Credit quality: ${provisions}; further credit deterioration could raise provisions and reduce earnings.`
      : 'Credit quality: Credit loss provisions were unavailable for this period, limiting assessment of credit costs.',
    metricText(efficiencyRatio, () => `Expense discipline: Efficiency was ${formatNullablePercent(efficiencyRatio)}${Number.isFinite(efficiencyChange) ? ` (${formatBps(efficiencyChange)} YoY)` : ''}; costs rising faster than revenue would erode returns.`),
    capital ? `Capital & returns: ${tbvEstimated ? 'Estimated ' : ''}${capital}; losses could weaken the capital buffer and investment returns.` : null
  ].filter(Boolean);
}

export function buildFallbackDriverCommentary(company, periods) {
  if (isBankCompany(company)) return buildBankDriverCommentary(company, periods);
  const { latest, prior, yoy, cagr } = buildPnlFcfSummary(periods, company.statements);
  const demo = company.statements?.source === 'demo';
  const attribution = { sourceType: 'financials', sourceLabel: demo ? 'Illustrative Demo Data' : 'Reported Financials' };
  const amount = (value) => `${formatSignedCurrency(value, 1, company.statements?.currency ?? null)}M`;
  const amountChange = (value) => `${signed(value)}${amount(value)}`;
  const growth = (key, name) => {
    const before = prior?.[key];
    const current = latest?.[key];
    const change = difference(current, before);
    if (change === null) return null;
    const movement = Number.isFinite(yoy[key]) ? growthLabel(yoy[key]) : amountChange(change);
    const signChange = before > 0 && current < 0 ? ', turned negative'
      : before < 0 && current > 0 ? ', turned positive' : '';
    return `${name}: ${amount(before)} → ${amount(current)} (${movement} YoY${signChange}).`;
  };
  const fcfChange = difference(latest?.fcf, prior?.fcf);
  const ratio = (key, name) => Number.isFinite(latest?.[key])
    ? `${name}: ${formatNullablePercent(latest[key])}${Number.isFinite(yoy[key]) ? ` (${formatBps(yoy[key])} YoY)` : ''}.` : null;
  const cashFlowRisk = [
    latest?.fcf < 0 ? `Free cash flow was negative (${amount(latest.fcf)}).` : null,
    yoy.operatingCashFlow <= SHARP_OCF_DECLINE_PCT
      ? `Operating cash flow fell ${formatNullablePercent(-yoy.operatingCashFlow)} YoY to ${amount(latest.operatingCashFlow)}.`
      : latest?.operatingCashFlow < 0 ? `Operating cash flow was negative (${amount(latest.operatingCashFlow)}).` : null
  ].filter(Boolean).join(' ');
  const nwc = latest?.changeInNwc;
  const { reconciliation, driverDetails } = reconcileWorkingCapital(latest, company.statements?.currency);
  const trajectory = (key, name) => Number.isFinite(cagr[key])
    ? `${name} posted a ${growthLabel(cagr[key])} CAGR across the periods shown.` : null;
  const revenueSummary = [trajectory('revenue', 'Revenue'), Number.isFinite(yoy.revenue)
    ? `Latest revenue was ${yoy.revenue > 0 ? 'up' : yoy.revenue < 0 ? 'down' : 'flat'}${yoy.revenue ? ` ${formatNullablePercent(Math.abs(yoy.revenue))}` : ''} YoY.` : null]
    .filter(Boolean).join(' ');
  const marginMove = (key, name) => !Number.isFinite(yoy[key]) ? null : yoy[key] === 0 ? `${name} was flat YoY.`
    : `${name} ${yoy[key] > 0 ? 'expanded' : 'compressed'} ${Math.abs(yoy[key]).toLocaleString('en-US')} bps YoY.`;
  const opexMove = !Number.isFinite(yoy.opexIntensity) ? null : yoy.opexIntensity < 0
    ? 'Lower OpEx intensity indicates operating leverage.'
    : yoy.opexIntensity > 0 ? 'Higher OpEx intensity points to expense pressure.' : 'OpEx intensity was flat YoY.';
  const category = (key, metricBadge, impact, summary, bullets) => ({
    title: DRIVER_CATEGORIES[key], calloutNumber: DRIVER_CALLOUTS[key], metricBadge, impact, summary,
    bullets: bullets.filter(Boolean).map((text) => ({ text, ...attribution }))
  });

  return {
    source: 'fallback',
    headline: latest
      ? `${periodLabel(latest.period)}${prior ? ` vs. ${periodLabel(prior.period)}` : ' · No comparable prior-year period'}${Number.isFinite(yoy.revenue) ? ` · Revenue ${growthLabel(yoy.revenue)} YoY` : ''}${Number.isFinite(yoy.fcf) ? ` · FCF ${growthLabel(yoy.fcf)} YoY` : ''}`
      : 'No financial statements are available.',
    categories: {
      revenue: category('revenue', growthLabel(yoy.revenue ?? cagr.revenue), impactFor(yoy.revenue ?? cagr.revenue),
        revenueSummary,
        [growth('revenue', 'Revenue') ?? (Number.isFinite(latest?.revenue) ? `Revenue: ${amount(latest.revenue)}.` : null)]),
      costAndMargin: category('costAndMargin', formatBps(yoy.ebitdaMargin), impactFor(yoy.ebitdaMargin),
        [marginMove('grossMargin', 'Gross margin'), marginMove('ebitdaMargin', 'EBITDA margin'), opexMove].filter(Boolean).join(' '),
        [growth('costOfRevenue', 'Cost of revenue'), ratio('grossMargin', 'Gross margin'),
          ratio('rdIntensity', 'R&D / revenue'), ratio('sgaIntensity', 'SG&A / revenue'),
          ratio('opexIntensity', 'Operating expenses / revenue'), ratio('ebitdaMargin', 'EBITDA margin')]),
      workingCapital: category('workingCapital', Number.isFinite(nwc) ? amount(nwc) : '—', impactFor(-nwc),
        !Number.isFinite(nwc) ? '' : nwc === 0 ? 'Operating NWC was neutral for cash flow.'
          : `The balance-sheet movement implies a cash ${nwc > 0 ? 'use' : 'source'} of ${amount(Math.abs(nwc))}; it is not the reported cash-flow adjustment.`,
        [reconciliation ?? (Number.isFinite(nwc) ? `Operating NWC ${nwcMovement(nwc, amount)} over the period.` : null),
          ...driverDetails]),
      capexAndFcf: {
        ...category('capexAndFcf', Number.isFinite(yoy.fcf) ? growthLabel(yoy.fcf)
          : fcfChange !== null ? amountChange(fcfChange) : growthLabel(cagr.fcf),
          cashFlowRisk ? 'negative' : impactFor(fcfChange ?? cagr.fcf),
          [trajectory('fcf', 'FCF'), Number.isFinite(latest?.capexIntensity) && Number.isFinite(latest?.fcfConversion)
            ? `CapEx absorbed ${formatNullablePercent(latest.capexIntensity)} of sales; FCF was ${formatNullablePercent(latest.fcfConversion)} of EBITDA.`
            : null].filter(Boolean).join(' '),
          [growth('operatingCashFlow', 'Operating cash flow'), ratio('capexIntensity', 'CapEx / revenue'),
            growth('fcf', 'FCF'), ratio('fcfConversion', 'FCF / EBITDA conversion')]),
        ...(cashFlowRisk && { riskSignal: cashFlowRisk })
      }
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
  for (const [key, fallbackCategory] of Object.entries(fallback.categories)) {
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
      title: cleanText(category.title) || fallbackCategory.title,
      calloutNumber: fallbackCategory.calloutNumber,
      metricBadge: cleanText(category.metricBadge) || fallbackCategory.metricBadge,
      impact: ['positive', 'negative', 'neutral'].includes(category.impact) ? category.impact : fallbackCategory.impact,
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
