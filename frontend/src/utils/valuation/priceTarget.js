import { calculateMean, priceUpside } from './comps';
import { BANK_METHODS } from './footballField';

export const METHOD_GROUPS = [
  { id: 'dcf', label: 'Discounted cash flow', categories: ['dcf'] },
  { id: 'comps', label: 'Relative valuation (comps)', categories: ['comps'] },
  { id: 'secondary', label: 'Secondary methods', categories: ['historical', 'benchmark', 'secondary'] }
];

// Each group counts once, so the five comps multiples cannot outvote the two DCF methods.
export const buildPriceTarget = ({ rows = [], currentPrice = null, consensus = null, isBank = false,
  includeComps = rows.some(({ category }) => category === 'comps') } = {}) => {
  const methodGroups = isBank ? [
    ...BANK_METHODS.map(({ category, label }) => ({ id: category, label, categories: [category] })),
    ...(includeComps ? [METHOD_GROUPS[1]] : [])
  ] : METHOD_GROUPS;
  const groups = methodGroups.map(({ id, label, categories }) => {
    const mids = rows.filter(({ category }) => categories.includes(category)).map(({ mid }) => mid);
    return { id, label, value: calculateMean(mids), methodCount: mids.length };
  });
  const available = groups.filter(({ value }) => value !== null);
  const target = calculateMean(available.map(({ value }) => value));
  const consensusTarget = consensus?.mean ?? consensus?.median ?? null;
  return {
    target,
    groups: groups.map((group) => ({ ...group, weight: group.value === null ? 0 : 100 / available.length })),
    consensusTarget,
    upsideVsCurrent: priceUpside(target, currentPrice),
    upsideVsConsensus: priceUpside(target, consensusTarget),
    consensusUpside: priceUpside(consensusTarget, currentPrice)
  };
};
