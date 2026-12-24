const fields = {
  incomeStatement: [
    'revenue', 'costOfRevenue', 'grossProfit', 'researchAndDevelopmentExpenses',
    'sellingGeneralAndAdministrativeExpenses', 'operatingExpenses', 'ebit', 'ebitda',
    'depreciationAndAmortization', 'interestExpense', 'incomeBeforeTax', 'incomeTaxExpense',
    'netIncome', 'eps', 'dilutedShares'
  ],
  balanceSheet: [
    'cashAndCashEquivalents', 'shortTermInvestments', 'accountsReceivable', 'inventory',
    'totalCurrentAssets', 'totalAssets', 'accountsPayable', 'shortTermDebt', 'longTermDebt',
    'totalDebt', 'totalCurrentLiabilities', 'totalLiabilities', 'preferredStock',
    'minorityInterest', 'totalEquity'
  ],
  cashFlow: [
    'operatingCashFlow', 'capitalExpenditure', 'freeCashFlow', 'depreciationAndAmortization',
    'stockBasedCompensation', 'dividendsPaid', 'shareRepurchases'
  ]
};

const sections = Object.keys(fields);

export const toMillions = (value) => Number.isFinite(value) ? value / 1e6 : null;

const normalizePeriod = (period) => {
  const result = { date: period.date, period: period.period };
  for (const section of sections) {
    result[section] = Object.fromEntries(fields[section].map((field) => {
      const value = period[section]?.[field];
      return [field, field === 'eps' ? (Number.isFinite(value) ? value : null) : toMillions(value)];
    }));
  }
  result.missingStatements = sections.filter((section) =>
    period.missingStatements?.includes(section) ||
    fields[section].every((field) => result[section][field] === null));
  return result;
};

export const normalizeStatements = ({ source, currency, missingStatements, annual, quarterly, ltm }) => ({
  source: source ?? null,
  currency: currency ?? null,
  missingStatements: missingStatements ?? sections.filter((section) =>
    [...annual, ...quarterly, ...(ltm ? [ltm] : [])].every((period) =>
      period.missingStatements?.includes(section) ||
      fields[section].every((field) => !Number.isFinite(period[section]?.[field])))),
  annual: annual.map(normalizePeriod).reverse(),
  quarterly: quarterly.map(normalizePeriod).reverse(),
  ltm: ltm ? normalizePeriod(ltm) : null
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
          capitalExpenditure: Number.isFinite(cf.capitalExpenditure) ? Math.abs(cf.capitalExpenditure) : null
        }
      };
    }),
    quarterly: [],
    ltm: null
  });

export const summarizeStatements = (annual, legacy = false) => annual.slice(-5).map((period) => {
  const { incomeStatement: income, balanceSheet: balance, cashFlow } = period;
  const { totalCurrentAssets, totalCurrentLiabilities } = balance;
  const missing = legacy ? 0 : null;
  return {
    year: Number(period.date?.slice(0, 4)),
    revenue: income.revenue ?? missing,
    cogs: income.costOfRevenue ?? missing,
    grossProfit: income.grossProfit ?? missing,
    opex: (legacy ? income.operatingExpenses || income.sellingGeneralAndAdministrativeExpenses : income.operatingExpenses) ?? missing,
    ebitda: income.ebitda ?? missing,
    capex: cashFlow.capitalExpenditure ?? missing,
    nwc: totalCurrentAssets !== null && totalCurrentLiabilities !== null ? totalCurrentAssets - totalCurrentLiabilities : missing,
    fcf: cashFlow.freeCashFlow ?? missing,
    rdExpense: income.researchAndDevelopmentExpenses ?? missing,
    sgaExpense: income.sellingGeneralAndAdministrativeExpenses ?? missing,
    depAmort: income.depreciationAndAmortization ?? missing,
    ebit: income.ebit,
    netIncome: income.netIncome,
    dividendsPaid: cashFlow.dividendsPaid,
    totalDebt: balance.totalDebt,
    cashAndCashEquivalents: balance.cashAndCashEquivalents
  };
});

const demoBalanceSheet = ({ revenue, nwc }) => {
  const cashAndCashEquivalents = revenue * 0.08;
  const shortTermInvestments = revenue * 0.025;
  const accountsReceivable = revenue * 0.12;
  const inventory = revenue * 0.09;
  const totalCurrentAssets = cashAndCashEquivalents + shortTermInvestments + accountsReceivable + inventory;
  const totalCurrentLiabilities = totalCurrentAssets - nwc;
  const totalAssets = revenue * 0.95;
  const shortTermDebt = revenue * 0.05;
  const longTermDebt = revenue * 0.23;
  const totalLiabilities = totalCurrentLiabilities + longTermDebt + revenue * 0.06;
  return {
    cashAndCashEquivalents, shortTermInvestments, accountsReceivable, inventory, totalCurrentAssets, totalAssets,
    accountsPayable: revenue * 0.12, shortTermDebt, longTermDebt, totalDebt: shortTermDebt + longTermDebt,
    totalCurrentLiabilities, totalLiabilities, preferredStock: 0, minorityInterest: 0,
    totalEquity: totalAssets - totalLiabilities
  };
};

const demoPeriod = (row, date, period, weight, balanceSheet) => {
  const { revenue, cogs, grossProfit, rdExpense, sgaExpense, opex, ebitda, depAmort, capex, fcf } = row;
  const ebit = ebitda - depAmort;
  const interestExpense = balanceSheet.totalDebt * 0.045;
  const incomeBeforeTax = ebit - interestExpense;
  const incomeTaxExpense = incomeBeforeTax * 0.21;
  const netIncome = incomeBeforeTax - incomeTaxExpense;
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
      dividendsPaid: netIncome * 0.25, shareRepurchases: netIncome * 0.2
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
      const balance = demoBalanceSheet({
        revenue: previous.revenue + (row.revenue - previous.revenue) * elapsed,
        nwc: previous.nwc + (row.nwc - previous.nwc) * elapsed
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
