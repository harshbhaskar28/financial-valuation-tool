import React, { useEffect, useRef, useState } from 'react';
import AlertBanner from './components/common/AlertBanner';
import CompsTab from './components/comps/CompsTab';
import DcfTab from './components/dcf/DcfTab';
import { useAnalyst } from './components/financials/AiMemoPanel';
import FinancialsTab from './components/financials/FinancialsTab';
import CompanyContext from './components/layout/CompanyContext';
import Header from './components/layout/Header';
import TabNav from './components/layout/TabNav';
import CompanyQaChatbox from './components/qa/CompanyQaChatbox';
import CompanySearchTab from './components/search/CompanySearchTab';
import TickerSearch from './components/search/TickerSearch';
import BankerSummaryTab from './components/summary/BankerSummaryTab';
import BankModelNotice from './components/valuation/BankModelNotice';
import ExecutiveVerdict from './components/valuation/ExecutiveVerdict';
import ValuationSummaryTab, { buildValuationSummary } from './components/valuation/ValuationSummaryTab';
import { fetchAIAssumptions, fetchCompanyFinancials, fetchComparableCompany } from './services/api';
import { exportValuationCsv } from './utils/export/csvExport';
import { hasCurrencyMismatch } from './utils/formatters';
import { isBankCompany } from './utils/valuation/bankValuation';
import { calculateDCF, DEFAULT_DCF_ASSUMPTIONS, generateSensitivityGrid } from './utils/valuation/dcf';

const RECENT_TICKERS_KEY = 'valuation.recentTickers';
const RECENT_TICKERS_LIMIT = 5;

function readRecentTickers() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(RECENT_TICKERS_KEY));
    return Array.isArray(saved) ? saved.filter((symbol) => typeof symbol === 'string').slice(0, RECENT_TICKERS_LIMIT) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState('search');
  const [ticker, setTicker] = useState('');
  const [companyData, setCompanyData] = useState(null);
  const [verdictChatSlot, setVerdictChatSlot] = useState(null);
  const [isDemoData, setIsDemoData] = useState(false);
  const [dataWarnings, setDataWarnings] = useState([]);
  const [notification, setNotification] = useState(null);
  const [dcfAssumptions, setDcfAssumptions] = useState(DEFAULT_DCF_ASSUMPTIONS);
  const [aiAssumptionsStatus, setAiAssumptionsStatus] = useState({ source: null });
  const [comps, setComps] = useState([]);
  const [historicalBands, setHistoricalBands] = useState({});
  const [loading, setLoading] = useState(false);
  const [loadingComparable, setLoadingComparable] = useState(false);
  const [compTicker, setCompTicker] = useState('');
  const [recentTickers, setRecentTickers] = useState(readRecentTickers);
  const workspace = useRef(null);
  const dcfAvailable = canModelDcf(companyData);
  const analyst = useAnalyst(companyData, () => {
    if (!companyData || loading || isDemoData || hasCurrencyMismatch(companyData)) return undefined;
    const { priceTarget, effectiveDcfAssumptions } = buildValuationSummary({
      companyData, dcfAvailable, dcfAssumptions, comps, historicalBands
    });
    if (!Number.isFinite(priceTarget.target)) return undefined;
    const activeGroups = priceTarget.groups.filter(({ methodCount }) => methodCount > 0);
    if (activeGroups.some(({ id }) => id === 'comps') && comps.some(({ isDemo }) => isDemo)) return undefined;
    const { wacc, terminalGrowth, exitMultiple } = effectiveDcfAssumptions ?? {};
    return {
      impliedPerShare: priceTarget.target,
      currentPrice: companyData.currentPrice,
      upsidePct: priceTarget.upsideVsCurrent,
      activeApproaches: activeGroups.map(({ label }) => label),
      wacc, terminalGrowth, exitMultiple
    };
  });

  const navigate = (tab) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    workspace.current?.scrollIntoView?.({ block: 'start' });
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENT_TICKERS_KEY, JSON.stringify(recentTickers));
    } catch {
      // Recent tickers still work in memory when storage is unavailable.
    }
  }, [recentTickers]);

  const searchCompany = async (input) => {
    const symbol = input.trim().toUpperCase();
    if (!symbol || loading || loadingComparable) return;

    setTicker(symbol);
    setNotification(null);
    setLoading(true);
    try {
      const { data, isDemo, warnings } = await fetchCompanyFinancials(symbol);
      if (data.ticker !== companyData?.ticker) {
        setHistoricalBands({});
        setComps([]);
        setCompTicker('');
      }
      setCompanyData(data);
      setIsDemoData(isDemo);
      setDataWarnings(warnings);
      if (isDemo) setNotification({ type: 'warning', message: `Could not load live financials for ${symbol}. You can explore the workspace with illustrative data.` });
      setRecentTickers((previous) => [symbol, ...previous.filter((item) => item !== symbol)].slice(0, RECENT_TICKERS_LIMIT));
      setAiAssumptionsStatus({ source: null });
      setDcfAssumptions({ ...DEFAULT_DCF_ASSUMPTIONS, sharesOutstanding: data.sharesOutstanding });

      if (canModelDcf(data)) {
        const { assumptions, source, reasoning } = await fetchAIAssumptions(data);
        setDcfAssumptions(assumptions);
        setAiAssumptionsStatus({ source, reasoning, initialAssumptions: assumptions });
      }
    } finally {
      setLoading(false);
    }
  };

  const addComparables = async (tickers) => {
    if (loadingComparable || loading) return;
    const requested = [...new Set(tickers.map((item) => item.trim().toUpperCase()).filter(Boolean))];
    const symbols = requested.filter((symbol) => symbol !== companyData.ticker && !comps.some((comp) => comp.ticker === symbol));
    if (!symbols.length) {
      if (requested.length) setNotification({
        type: 'info',
        message: requested[0] === companyData.ticker
          ? 'The target company cannot also be a comparable.'
          : 'This company is already in your comparables list.'
      });
      return;
    }

    setNotification(null);
    setLoadingComparable(true);
    try {
      const results = await Promise.all(symbols.map(fetchComparableCompany));
      setComps((previous) => [...previous, ...results.map(({ data, isDemo }) => ({ ...data, isDemo }))]);
      const fallback = results.filter(({ isDemo }) => isDemo);
      if (fallback.length) setNotification({
        type: 'warning',
        message: fallback.length === 1
          ? `Using demo data for comparable ${fallback[0].data.ticker}. Live financials were unavailable.`
          : `Using demo data for comparables ${fallback.map(({ data }) => data.ticker).join(', ')}.`
      });
      return true;
    } finally {
      setLoadingComparable(false);
    }
  };

  const isBank = isBankCompany(companyData);
  const isOverview = activeTab === 'search';
  const overviewValuation = isOverview && companyData && !loading && !hasCurrencyMismatch(companyData)
    ? buildValuationSummary({ companyData, dcfAvailable, dcfAssumptions, comps, historicalBands })
    : null;
  const dcfActive = overviewValuation?.data.rows.some(({ category }) => category === 'dcf') ?? false;
  const searchProps = { ticker, onTickerChange: setTicker, onSearch: searchCompany, loading: loading || loadingComparable, recentTickers };
  const editedAssumptions = Boolean(aiAssumptionsStatus.initialAssumptions &&
    JSON.stringify(aiAssumptionsStatus.initialAssumptions) !== JSON.stringify(dcfAssumptions));

  const getExportParams = () => ({
    companyData, dcfAssumptions, dcfResults: dcfAvailable ? calculateDCF(companyData, dcfAssumptions) : null,
    sensitivityData: dcfAvailable ? generateSensitivityGrid(companyData, dcfAssumptions) : null,
    comps, aiInsight: analyst.memo?.memo.summary || aiAssumptionsStatus.reasoning || '',
    aiInsightLabel: analyst.memo?.fallback ? analyst.memo.label : null, isDemoData, dataWarnings
  });

  const handleExport = async (format, download) => {
    try {
      await download();
    } catch {
      setNotification({ type: 'error', message: `Could not export ${format}. Please try again.` });
    }
  };

  return (
    <div ref={workspace} className="min-h-screen px-3 pb-10 pt-4 sm:px-6 sm:pt-6">
      <div className="max-w-7xl mx-auto">
        <Header
          companyData={companyData}
          showExports={!isOverview}
          onOpenModel={() => navigate('dcf')}
          onExportCsv={dcfAvailable ? () => handleExport('CSV', () => exportValuationCsv(companyData, calculateDCF(companyData, dcfAssumptions))) : undefined}
          onExportExcel={() => handleExport('Excel', async () => {
            const { exportValuationExcel } = await import('./utils/export/excelExport');
            await exportValuationExcel({ ...getExportParams(), ...(isBank ? { historicalBands } : {}) });
          })}
          onExportPdf={() => handleExport('PDF', async () => {
            const { exportValuationPdf } = await import('./utils/export/pdfExport');
            exportValuationPdf(getExportParams());
          })}
        />
        {companyData && (
          <CompanyContext company={companyData}>
            {isOverview && <TickerSearch compact {...searchProps} />}
          </CompanyContext>
        )}
        {!isOverview && <TabNav activeTab={activeTab} hasCompany={Boolean(companyData)} isBank={isBank} onTabChange={navigate} />}
        <main className="break-words">
          {notification && (
            <AlertBanner type={notification.type} onDismiss={() => setNotification(null)}>
              {notification.message}
            </AlertBanner>
          )}
          {isDemoData && (
            <AlertBanner type="warning">
              <strong>Demo Data:</strong> The financials for {companyData.ticker} are illustrative, not live market data.
            </AlertBanner>
          )}
          {dataWarnings.length > 0 && (
            <AlertBanner type="warning">
              <strong>{companyData.statements.missingStatements.length ? 'Partial financial statements' : 'Data notes'} for {companyData.ticker}.</strong>{' '}
              {activeTab === 'search' ? (
                'See details below.'
              ) : (
                <ul className="list-disc pl-5">
                  {dataWarnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>
              )}
            </AlertBanner>
          )}
          {activeTab === 'search' && (
            <CompanySearchTab
              searchProps={searchProps}
              companyData={companyData}
              isDemoData={isDemoData}
              dataWarnings={dataWarnings}
              loading={searchProps.loading}
              aiAssumptionsStatus={aiAssumptionsStatus}
              dcfActive={dcfActive}
            >
              {companyData && (
                <ExecutiveVerdict
                  key={companyData.ticker} company={companyData} analyst={analyst} loading={loading}
                  valuation={overviewValuation} dcfActive={dcfActive} comps={comps}
                  onTabChange={navigate} isDemoData={isDemoData}
                  assumptionsSource={aiAssumptionsStatus.source} editedAssumptions={editedAssumptions}
                  chatSlotRef={setVerdictChatSlot}
                />
              )}
            </CompanySearchTab>
          )}
          {activeTab === 'financials' && companyData && (
            <FinancialsTab
              key={companyData.ticker}
              companyData={companyData}
              analyst={analyst}
              loading={loading}
            />
          )}
          {activeTab === 'summary' && companyData && (
            <BankerSummaryTab key={companyData.ticker} companyData={companyData} loading={loading} />
          )}
          {dcfAvailable && (
            <DcfTab
              key={`${companyData.ticker}:${loading}`}
              active={activeTab === 'dcf'}
              companyData={companyData}
              dcfAssumptions={dcfAssumptions}
              onAssumptionsChange={setDcfAssumptions}
              aiAssumptionsStatus={aiAssumptionsStatus}
              loading={loading}
            />
          )}
          {activeTab === 'dcf' && companyData && !dcfAvailable && (isBank ? (
            <BankModelNotice companyData={companyData} historicalBands={historicalBands} onOpenValuation={() => navigate('valuation')} />
          ) : (
            <AlertBanner type="info">
              {hasCurrencyMismatch(companyData)
                ? `DCF is unavailable because the reporting currency (${companyData.currency}) differs from the quote currency (${companyData.quoteCurrency}).`
                : 'Annual financials, share count, and a share price are required for this DCF view.'}
            </AlertBanner>
          ))}
          {activeTab === 'comps' && companyData && (
            <CompsTab
              companyData={companyData}
              comps={comps}
              compTicker={compTicker}
              loading={loadingComparable || loading}
              onTickerChange={setCompTicker}
              onAddComparables={addComparables}
              onRemoveComparable={(symbol) => setComps((previous) => previous.filter((item) => item.ticker !== symbol))}
            />
          )}
          {activeTab === 'valuation' && companyData && (hasCurrencyMismatch(companyData) ? (
            <AlertBanner type="info">Football Field is unavailable because the reporting currency differs from the quote currency.</AlertBanner>
          ) : (
            <ValuationSummaryTab
              key={companyData.ticker}
              companyData={companyData}
              dcfAvailable={dcfAvailable}
              dcfAssumptions={dcfAssumptions}
              comps={comps}
              historicalBands={historicalBands}
              onHistoricalBandsChange={setHistoricalBands}
            />
          ))}
          <CompanyQaChatbox
            companyData={companyData}
            dcfAssumptions={dcfAssumptions}
            dcfAvailable={dcfAvailable}
            comps={comps}
            isDemoData={isDemoData}
            inline={isOverview}
            inlineTarget={verdictChatSlot}
            disabled={loading}
          />
        </main>
      </div>
    </div>
  );
}

function canModelDcf(company) {
  if (isBankCompany(company)) return false;
  const latest = company?.financials[company.financials.length - 1];
  return latest?.revenue > 0 && company.sharesOutstanding > 0 && company.currentPrice > 0 && !hasCurrencyMismatch(company) &&
    [latest.grossProfit, latest.opex, latest.ebitda, latest.capex, latest.nwc, latest.depAmort].every(Number.isFinite);
}
