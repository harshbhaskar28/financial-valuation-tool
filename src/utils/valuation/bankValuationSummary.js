import { hasCurrencyMismatch } from '../formatters';
import {
  calculateBankExcessReturnValuation, calculateBankPeValuation, calculateBankPTbvValuation, computeBankMetrics
} from './bankValuation';
import { calculateCompsSummary, calculateMultipleBand } from './comps';
import { buildFootballFieldData } from './footballField';
import { buildPriceTarget } from './priceTarget';

export const parseValuationBands = (historicalBands) => Object.fromEntries(Object.entries(historicalBands).map(([method, values]) => [
  method, Object.fromEntries(Object.entries(values).filter(([, value]) => value !== '').map(([key, value]) => [key, Number(value)]))
]));

export function buildBankValuationSummary({ companyData, comps = [], historicalBands = {} }) {
  const bankMetrics = computeBankMetrics(companyData);
  const mismatch = hasCurrencyMismatch({ ...companyData, currency: companyData.currency ?? companyData.statements?.currency });
  const bankValuation = {
    excessReturn: mismatch ? null : calculateBankExcessReturnValuation(companyData),
    pTbv: mismatch ? null : calculateBankPTbvValuation(companyData),
    pe: mismatch ? null : calculateBankPeValuation(companyData, parseValuationBands(historicalBands))
  };
  const { p25, median, p75 } = calculateCompsSummary(comps).pe;
  const peerPe = !mismatch && comps.length ? calculateMultipleBand({
    basis: bankMetrics.netIncomeToCommon, shares: bankMetrics.sharesOutstanding,
    multiples: { low: p25, mid: median, high: p75 }
  }) : null;
  const data = buildFootballFieldData({ companyData, compsImplied: { pe: peerPe }, bankValuation });
  const consensus = companyData.consensus ?? null;
  const priceTarget = buildPriceTarget({
    rows: data.rows, currentPrice: data.currentPrice, consensus, isBank: true, includeComps: comps.length > 0
  });
  return {
    isBank: true, bankMetrics, bankValuation, data, consensus, priceTarget,
    defaults: { pe: mismatch ? null : calculateBankPeValuation(companyData) },
    historicalMultiples: { pe: bankValuation.pe }, epv: null, ddm: null, effectiveDcfAssumptions: undefined
  };
}
