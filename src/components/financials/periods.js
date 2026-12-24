const day = 86_400_000;

export const periodLabel = ({ date, period }) => {
  if (period === 'LTM') return `LTM · ${date}`;
  return period === 'FY' ? `FY ${date.slice(0, 4)}` : date;
};

export const yearEarlier = (period, history) => {
  const target = Date.parse(period.date) - 365 * day;
  return history.reduce((closest, candidate) => {
    const distance = Math.abs(Date.parse(candidate.date) - target);
    return distance <= 30 * day && (!closest || distance < Math.abs(Date.parse(closest.date) - target))
      ? candidate : closest;
  }, null);
};

export const priorLtm = (period, { annual, quarterly }) => {
  const last = yearEarlier(period, quarterly);
  const end = quarterly.indexOf(last);
  const trailing = end >= 3 ? quarterly.slice(end - 3, end + 1) : [];
  if (trailing.length !== 4 || !trailing.slice(1).every((quarter, index) => {
    const gap = (Date.parse(quarter.date) - Date.parse(trailing[index].date)) / day;
    return gap >= 60 && gap <= 120;
  })) return yearEarlier(period, annual);

  const sum = (section) => Object.fromEntries(Object.keys(last[section]).map((field) => {
    const values = trailing.map((quarter) => quarter.missingStatements.includes(section) ? null : quarter[section][field]);
    return [field, values.every(Number.isFinite) ? values.reduce((a, b) => a + b, 0) : null];
  }));
  const reportedAnnual = annual.find((year) => year.date === last.date && !year.missingStatements.includes('incomeStatement'));
  const incomeStatement = sum('incomeStatement');
  const shareCounts = trailing
    .filter((quarter) => !quarter.missingStatements.includes('incomeStatement'))
    .map((quarter) => quarter.incomeStatement.dilutedShares)
    .filter(Number.isFinite);
  const meanShares = shareCounts.length ? shareCounts.reduce((a, b) => a + b, 0) / shareCounts.length : null;
  const dilutedShares = reportedAnnual?.incomeStatement.dilutedShares ?? meanShares;
  const eps = reportedAnnual?.incomeStatement.eps ??
    (Number.isFinite(incomeStatement.netIncome) && Number.isFinite(dilutedShares) && dilutedShares > 0
      ? incomeStatement.netIncome / dilutedShares : null);
  return {
    ...last,
    period: 'LTM',
    incomeStatement: { ...incomeStatement, dilutedShares, eps },
    cashFlow: sum('cashFlow')
  };
};
