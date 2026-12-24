const bankIncomeFields = [
  'netInterestIncome', 'noninterestIncome', 'noninterestExpense', 'provisionForCreditLosses', 'netIncomeToCommon'
];
const bankBalanceFields = ['goodwill', 'intangibleAssets', 'deposits'];

const fields = {
  incomeStatement: [
    'revenue', 'costOfRevenue', 'grossProfit', 'researchAndDevelopmentExpenses',
    'sellingGeneralAndAdministrativeExpenses', 'operatingExpenses', 'ebit', 'ebitda',
    'depreciationAndAmortization', 'interestExpense', 'incomeBeforeTax', 'incomeTaxExpense',
    'netIncome', 'eps', 'dilutedShares', ...bankIncomeFields
  ],
  balanceSheet: [
    'cashAndCashEquivalents', 'shortTermInvestments', 'accountsReceivable', 'inventory',
    'totalCurrentAssets', 'totalAssets', 'accountsPayable', 'shortTermDebt', 'longTermDebt',
    'totalDebt', 'totalCurrentLiabilities', 'totalLiabilities', 'preferredStock',
    'minorityInterest', 'totalEquity', ...bankBalanceFields
  ],
  cashFlow: [
    'operatingCashFlow', 'capitalExpenditure', 'freeCashFlow', 'depreciationAndAmortization',
    'stockBasedCompensation', 'dividendsPaid', 'shareRepurchases'
  ]
};

const sections = Object.keys(fields);

export const toMillions = (value) => Number.isFinite(value) ? value / 1e6 : null;

const finiteNumber = (value) => Number.isFinite(value) ? value : null;
const legacyNumber = (value) => finiteNumber(typeof value === 'string' && value.trim() ? Number(value) : value);

const normalizePeriod = (period, parseNumber) => {
  const result = { date: period.date, period: period.period };
  for (const section of sections) {
    result[section] = Object.fromEntries(fields[section].map((field) => {
      const value = parseNumber(period[section]?.[field]);
      return [field, field === 'eps' ? value : toMillions(value)];
    }));
  }
  result.missingStatements = sections.filter((section) =>
    period.missingStatements?.includes(section) ||
    fields[section].every((field) => result[section][field] === null));
  if (period.balanceSheet?.intangibleAssetsEstimated === true) result.balanceSheet.intangibleAssetsEstimated = true;
  return result;
};

export const normalizeStatements = ({ source, currency, missingStatements, annual, quarterly, ltm }, parseNumber = finiteNumber) => ({
  source: source ?? null,
  currency: currency ?? null,
  missingStatements: missingStatements ?? sections.filter((section) =>
    [...annual, ...quarterly, ...(ltm ? [ltm] : [])].every((period) =>
      period.missingStatements?.includes(section) ||
      fields[section].every((field) => parseNumber(period[section]?.[field]) === null))),
  annual: annual.map((period) => normalizePeriod(period, parseNumber)).reverse(),
  quarterly: quarterly.map((period) => normalizePeriod(period, parseNumber)).reverse(),
  ltm: ltm ? normalizePeriod(ltm, parseNumber) : null
});

const legacyPeriod = (rows, date, index) =>
  rows.find((row) => row?.date && row.date === date) ?? (rows[index]?.date ? undefined : rows[index]);

export const normalizeLegacyStatements = (income, balance, cashFlow, profile) =>
  normalizeStatements({
    source: 'legacy',
    currency: profile.currency,
    annual: income.map((row, index) => {
      const bs = legacyPeriod(balance, row.date, index);
      const cf = legacyPeriod(cashFlow, row.date, index);
      const capex = legacyNumber(cf?.capitalExpenditure);
      return {
        date: row.date,
        period: 'FY',
        missingStatements: sections.filter((section, i) => [row, bs, cf][i]?.dataAvailable === false),
        incomeStatement: {
          ...row,
          ebit: row.ebit ?? row.operatingIncome,
          dilutedShares: row.dilutedShares ?? row.weightedAverageShsOutDil
        },
        balanceSheet: bs && {
          ...bs,
          cashAndCashEquivalents: bs.cashAndCashEquivalents ?? bs.cashAndEquivalents ?? bs.cash,
          totalEquity: bs.totalEquity ?? bs.totalStockholdersEquity
        },
        cashFlow: cf && {
          ...cf,
          capitalExpenditure: capex === null ? null : Math.abs(capex)
        }
      };
    }),
    quarterly: [],
    ltm: null
  }, legacyNumber);

export const balanceSheetInputs = (period) => {
  const balance = period && !period.missingStatements.includes('balanceSheet') ? period.balanceSheet : {};
  const {
    totalDebt = null, cashAndCashEquivalents = null, shortTermInvestments = null,
    accountsReceivable = null, inventory = null, accountsPayable = null,
    totalCurrentAssets = null, totalCurrentLiabilities = null, shortTermDebt = null
  } = balance;
  const operatingNwc = [totalCurrentAssets, totalCurrentLiabilities, cashAndCashEquivalents, shortTermDebt].every(Number.isFinite)
    ? totalCurrentAssets - cashAndCashEquivalents - (shortTermInvestments ?? 0) - (totalCurrentLiabilities - shortTermDebt)
    : null;
  return {
    totalDebt, cashAndCashEquivalents, shortTermInvestments, accountsReceivable, inventory, accountsPayable,
    totalCurrentAssets, totalCurrentLiabilities, shortTermDebt, operatingNwc
  };
};

export const latestBalanceSheetInputs = ({ annual, quarterly, ltm }) => {
  const latest = [...annual, ...quarterly, ltm].reduce((latest, period) =>
    period && !period.missingStatements.includes('balanceSheet') && (!latest || period.date > latest.date)
      ? period : latest, null);
  return balanceSheetInputs(latest);
};

export const bankStatementInputs = (period) => {
  const income = period.missingStatements?.includes('incomeStatement') ? {} : period.incomeStatement;
  const balance = period.missingStatements?.includes('balanceSheet') ? {} : period.balanceSheet;
  const inputs = (keys, section) => Object.fromEntries(keys.map((key) => [key, section?.[key] ?? null]));
  return {
    ...inputs(['revenue', 'netIncome', ...bankIncomeFields], income),
    ...inputs(['totalEquity', 'totalAssets', 'preferredStock', ...bankBalanceFields], balance),
    ...(balance?.intangibleAssetsEstimated === true ? { intangibleAssetsEstimated: true } : {})
  };
};

export const summarizeStatements = (annual, legacy = false) => annual.slice(-5).map((period) => {
  const { incomeStatement: income, cashFlow } = period;
  const balance = balanceSheetInputs(period);
  const { totalCurrentAssets, totalCurrentLiabilities } = balance;
  const missing = legacy ? 0 : null;
  return {
    ...balance,
    ...bankStatementInputs(period),
    year: Number(period.date?.slice(0, 4)),
    revenue: income.revenue ?? missing,
    cogs: income.costOfRevenue ?? missing,
    grossProfit: income.grossProfit ?? missing,
    opex: (legacy ? income.operatingExpenses || income.sellingGeneralAndAdministrativeExpenses : income.operatingExpenses) ?? missing,
    ebitda: income.ebitda ?? missing,
    capex: Number.isFinite(cashFlow.capitalExpenditure) ? Math.abs(cashFlow.capitalExpenditure) : missing,
    nwc: totalCurrentAssets !== null && totalCurrentLiabilities !== null ? totalCurrentAssets - totalCurrentLiabilities : missing,
    fcf: cashFlow.freeCashFlow ?? missing,
    rdExpense: income.researchAndDevelopmentExpenses ?? missing,
    sgaExpense: income.sellingGeneralAndAdministrativeExpenses ?? missing,
    depAmort: income.depreciationAndAmortization ?? missing,
    ebit: income.ebit,
    incomeBeforeTax: income.incomeBeforeTax,
    incomeTaxExpense: income.incomeTaxExpense,
    netIncome: income.netIncome,
    dividendsPaid: cashFlow.dividendsPaid
  };
});

const demoBalanceSheet = ({ revenue, nwc, cashAndCashEquivalents = revenue * 0.08, totalDebt = revenue * 0.28 }) => {
  const shortTermInvestments = revenue * 0.025;
  const accountsReceivable = revenue * 0.12;
  const inventory = revenue * 0.09;
  const totalCurrentAssets = cashAndCashEquivalents + shortTermInvestments + accountsReceivable + inventory;
  const totalCurrentLiabilities = totalCurrentAssets - nwc;
  const excessCash = Math.max(0, cashAndCashEquivalents - revenue * 0.08);
  const shortTermDebt = Math.min(totalDebt, revenue * 0.05 + excessCash);
  const longTermDebt = totalDebt - shortTermDebt;
  const totalLiabilities = totalCurrentLiabilities + longTermDebt + revenue * 0.06;
  const totalAssets = Math.max(revenue * 0.95, totalLiabilities + revenue * 0.3);
  return {
    cashAndCashEquivalents, shortTermInvestments, accountsReceivable, inventory, totalCurrentAssets, totalAssets,
    accountsPayable: revenue * 0.12, shortTermDebt, longTermDebt, totalDebt,
    totalCurrentLiabilities, totalLiabilities, preferredStock: 0, minorityInterest: 0,
    totalEquity: totalAssets - totalLiabilities
  };
};

const demoPeriod = (row, date, period, weight, balanceSheet) => {
  const { revenue, cogs, grossProfit, rdExpense, sgaExpense, opex, ebitda, depAmort, capex, fcf } = row;
  const ebit = ebitda - depAmort;
  const interestExpense = balanceSheet.totalDebt * 0.045;
  const incomeBeforeTax = ebit - interestExpense;
  const netIncome = row.netIncome ?? incomeBeforeTax * 0.79;
  const incomeTaxExpense = incomeBeforeTax - netIncome;
  const scale = (items) => Object.fromEntries(Object.entries(items).map(([key, value]) => [key, value * weight]));
  return {
    date, period, balanceSheet, missingStatements: [],
    incomeStatement: {
      ...scale({
        revenue, costOfRevenue: cogs, grossProfit, researchAndDevelopmentExpenses: rdExpense,
        sellingGeneralAndAdministrativeExpenses: sgaExpense, operatingExpenses: opex + depAmort, ebit,
        ebitda, depreciationAndAmortization: depAmort, interestExpense, incomeBeforeTax, incomeTaxExpense,
        netIncome, eps: netIncome / 100
      }),
      dilutedShares: 100
    },
    cashFlow: scale({
      operatingCashFlow: fcf + capex, capitalExpenditure: capex, freeCashFlow: fcf,
      depreciationAndAmortization: depAmort, stockBasedCompensation: revenue * 0.018,
      dividendsPaid: row.dividendsPaid ?? netIncome * 0.25, shareRepurchases: netIncome * 0.2
    })
  };
};

export const buildDemoStatements = (financials) => {
  const annual = financials.map((row) =>
    demoPeriod(row, `${row.year}-12-31`, 'FY', 1, demoBalanceSheet(row)));
  const quarterly = financials.slice(-2).flatMap((row, yearIndex) => {
    const weights = [0.22, 0.24, 0.25, 0.29];
    const dates = ['03-31', '06-30', '09-30', '12-31'];
    const previous = financials[financials.length - 3 + yearIndex];
    return weights.map((weight, quarter) => {
      const elapsed = (quarter + 1) / 4;
      const interpolate = (field) => previous[field] + (row[field] - previous[field]) * elapsed;
      const balance = demoBalanceSheet({
        revenue: interpolate('revenue'),
        nwc: interpolate('nwc'),
        cashAndCashEquivalents: interpolate('cashAndCashEquivalents'),
        totalDebt: interpolate('totalDebt')
      });
      const result = demoPeriod(row, `${row.year}-${dates[quarter]}`, 'Q', weight, demoBalanceSheet(row));
      return { ...result, balanceSheet: balance };
    });
  });
  return {
    source: 'demo', currency: 'USD', missingStatements: [], annual, quarterly,
    ltm: { ...annual[annual.length - 1], period: 'LTM' }
  };
};
