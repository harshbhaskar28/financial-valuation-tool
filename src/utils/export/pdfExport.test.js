/** @jest-environment node */

import { buildDemoCompanyData, buildDemoCompData } from '../../services/api';
import { calculateDCF, DEFAULT_DCF_ASSUMPTIONS, generateSensitivityGrid } from '../valuation/dcf';
import { buildValuationPdf } from './pdfExport';

const companyData = buildDemoCompanyData('ACME');
const dcfAssumptions = DEFAULT_DCF_ASSUMPTIONS;
const dcfResults = calculateDCF(companyData, dcfAssumptions);
const sensitivityData = generateSensitivityGrid(companyData, dcfAssumptions);
const params = { companyData, dcfAssumptions, dcfResults, sensitivityData };

test('produces a US Letter PDF containing the demo badge, model, sensitivity, and peer benchmarks', () => {
  const doc = buildValuationPdf({
    ...params,
    isDemoData: true,
    comps: [buildDemoCompData('PEER')],
    aiInsight: 'Illustrative AI commentary.'
  });
  const pdf = doc.output();
  expect(pdf).toMatch(/^%PDF-/);
  expect(pdf.trim()).toMatch(/%%EOF$/);
  expect(doc.internal.pageSize.getWidth()).toBe(612);
  expect(doc.internal.pageSize.getHeight()).toBe(792);
  expect(pdf).toContain('ACME Corporation');
  expect(pdf).toContain('DEMO DATA');
  expect(pdf).toContain('Executive Valuation Summary');
  expect(pdf).toContain('DCF Assumptions');
  expect(pdf).toContain('Projected Financials');
  expect(pdf).toContain('Sensitivity | Implied Price Per Share');
  expect(pdf).toContain(`$${dcfResults.npvPerShareExitMultiple.toFixed(2)}`);
  expect(pdf).toContain(`$${sensitivityData.matrix[0][0].toFixed(2)}`);
  expect(pdf).toContain('PEER Corp');
  expect(pdf).toContain('Median');
  expect(pdf).toContain('Mean');
  expect(pdf).toContain('25th Percentile');
  expect(pdf).toContain('75th Percentile');
  expect(pdf).toContain('EV/EBIT');
  expect(pdf).toContain('P/E');
  expect(pdf).toContain('P/FCF');
  expect(pdf).toContain('15,500');
  expect(pdf).toContain('Illustrative AI commentary.');
  expect(pdf).toContain('Not investment advice.');
  expect(pdf).toContain(`1 / ${doc.getNumberOfPages()}`);
});

test('omits optional demo, comps, and commentary sections by default', () => {
  const pdf = buildValuationPdf(params).output();
  expect(pdf).toMatch(/^%PDF-/);
  expect(pdf).not.toContain('DEMO DATA');
  expect(pdf).not.toContain('Comparable Companies');
  expect(pdf).not.toContain('AI-Generated Commentary');
});

test('prints the institutional equity bridge, 10-year model, and unavailable sensitivity cells', () => {
  const results = calculateDCF(companyData, {
    ...dcfAssumptions, horizon: 10, midYearConvention: true, wacc: 3, terminalGrowth: 3,
    totalDebt: 490, cashAndEquivalents: 150, preferredStock: 35, minorityInterest: 12
  });
  const pdf = buildValuationPdf({ ...params, dcfResults: results, sensitivityData: undefined }).output();
  expect(pdf).toContain('Less: Total Debt');
  expect(pdf).toContain('Add: Cash & Equivalents');
  expect(pdf).toContain('Less: Preferred Stock');
  expect(pdf).toContain('Less: Minority Interest');
  expect(pdf).toContain('Equity Value');
  expect(pdf).toContain('10 years');
  expect(pdf).toContain('Mid-Year');
  expect(pdf).toContain('2034');
  expect(pdf).toContain(`$${results.npvPerShareExitMultiple.toFixed(2)}`);
  expect(pdf).toContain('(N/A) Tj');
});

test('heads local fallback commentary with its label rather than as AI-generated', () => {
  const pdf = buildValuationPdf({ ...params, aiInsight: 'Reported figures.', aiInsightLabel: 'Local summary' }).output();
  expect(pdf).toContain('Local summary');
  expect(pdf).not.toContain('AI-Generated Commentary');
});

test('still exports when an AI insights request returned null', () => {
  const pdf = buildValuationPdf({ ...params, aiInsight: null }).output();
  expect(pdf).toMatch(/^%PDF-/);
  expect(pdf).not.toContain('AI-Generated Commentary');
});

test('labels fallback peers as demo even for a live target', () => {
  const comps = [{ ...buildDemoCompData('DEMO'), isDemo: true }, buildDemoCompData('LIVE')];
  const pdf = buildValuationPdf({ ...params, comps }).output();
  expect(pdf).toContain('DEMO Corp \\(Demo\\)');
  expect(pdf).toContain('LIVE Corp');
  expect(pdf).not.toContain('LIVE Corp \\(Demo\\)');
  expect(pdf).not.toContain('DEMO DATA');
});

test('keeps the report usable without a DCF and with an unavailable peer multiple', () => {
  const pdf = buildValuationPdf({
    ...params, dcfResults: null, comps: [{ ...buildDemoCompData('PEER'), ebitda: 0, evEbitda: null }]
  }).output();
  expect(pdf).toContain('DCF valuation unavailable.');
  expect(pdf).toContain('PEER Corp');
  expect(pdf).toContain('N/A');
  expect(pdf).not.toContain('Infinity');
});

test('discloses estimated EV and shows peer-only percentiles from engine rows', () => {
  const target = { name: 'Target Co', ticker: 'TGT', marketCap: 900, financials: [{ revenue: 200 }] };
  const comps = [2, 6].map((evRevenue, index) => ({ name: `Peer ${index}`, evRevenue }));
  const pdf = buildValuationPdf({ companyData: target, comps }).output();
  expect(pdf).toContain('900*');
  expect(pdf).toContain('Estimated EV uses market cap when net debt is unavailable.');
  expect(pdf).toContain('3.00x');
  expect(pdf).toContain('5.00x');
});

test('includes each partial-statement warning in the PDF', () => {
  const dataWarnings = ['Balance sheet data was unavailable.', 'Cash flow statement data was unavailable.'];
  const pdf = buildValuationPdf({ ...params, dataWarnings }).output();
  expect(pdf).toContain('Partial Financial Statements');
  dataWarnings.forEach((warning) => expect(pdf).toContain(warning));
});
