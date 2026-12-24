import React, { useEffect, useState } from 'react';
import AlertBanner from './components/common/AlertBanner';
import CompsTab from './components/comps/CompsTab';
import DcfTab from './components/dcf/DcfTab';
import FinancialsTab from './components/financials/FinancialsTab';
import Header from './components/layout/Header';
import TabNav from './components/layout/TabNav';
import CompanySearchTab from './components/search/CompanySearchTab';
import { fetchAIAssumptions, fetchCompanyFinancials, fetchComparableCompany, fetchDetailedAIInsights } from './services/api';
import { exportValuationCsv } from './utils/export/csvExport';
import { calculateAverageGrowth, calculateDCF, generateSensitivity } from './utils/valuation/dcf';

const RECENT_TICKERS_KEY = 'valuation.recentTickers';
const RECENT_TICKERS_LIMIT = 5;
const DEFAULT_ASSUMPTIONS = {
  wacc: 10,
  terminalGrowth: 2.5,
  exitMultiple: 12,
  revenueGrowth: [8, 7, 6, 5, 4],
  sharesOutstanding: 100
};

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
  const [isDemoData, setIsDemoData] = useState(false);
  const [notification, setNotification] = useState(null);
  const [dcfAssumptions, setDcfAssumptions] = useState(DEFAULT_ASSUMPTIONS);
  const [hasAIAssumptions, setHasAIAssumptions] = useState(false);
  const [comps, setComps] = useState([]);
  const [aiInsight, setAiInsight] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingAI, setLoadingAI] = useState(false);
  const [loadingComparable, setLoadingComparable] = useState(false);
  const [compTicker, setCompTicker] = useState('');
  const [recentTickers, setRecentTickers] = useState(readRecentTickers);

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENT_TICKERS_KEY, JSON.stringify(recentTickers));
    } catch {
      // Recent tickers still work in memory when storage is unavailable.
    }
  }, [recentTickers]);

  const searchCompany = async (input) => {
    const symbol = input.trim().toUpperCase();
    if (!symbol || loading || loadingAI) return;

    setTicker(symbol);
    setNotification(null);
    setLoading(true);
    try {
      const { data, isDemo, error } = await fetchCompanyFinancials(symbol);
      const avgGrowth = calculateAverageGrowth(data.financials);
      setCompanyData(data);
      setIsDemoData(isDemo);
      if (isDemo) setNotification({ type: 'warning', message: `Could not load live financials for ${symbol}. ${error}` });
      setRecentTickers((previous) => [symbol, ...previous.filter((item) => item !== symbol)].slice(0, RECENT_TICKERS_LIMIT));
      setAiInsight('');
      setHasAIAssumptions(false);
      setDcfAssumptions({
        ...DEFAULT_ASSUMPTIONS,
        revenueGrowth: [0.8, 0.7, 0.6, 0.5, 0.4].map((factor) => Math.max(avgGrowth * factor, 3)),
        sharesOutstanding: data.sharesOutstanding
      });

      try {
        const { reasoning, ...assumptions } = await fetchAIAssumptions(data);
        setDcfAssumptions({ ...assumptions, sharesOutstanding: data.sharesOutstanding });
        setHasAIAssumptions(true);
        setAiInsight(typeof reasoning === 'string' && reasoning ? reasoning : 'AI assumptions generated based on historical performance.');
      } catch {
        if (!isDemo) setNotification({ type: 'info', message: 'AI assumptions are unavailable. Using default DCF assumptions.' });
      }
    } finally {
      setLoading(false);
    }
  };

  const generateDetailedInsights = async () => {
    if (!companyData || loading || loadingAI) return;

    setLoadingAI(true);
    setAiInsight('Analyzing financial data and generating insights...');
    try {
      setAiInsight(await fetchDetailedAIInsights(companyData));
    } catch {
      setAiInsight('');
      setNotification({ type: 'error', message: 'AI insights are temporarily unavailable. Please try again.' });
    } finally {
      setLoadingAI(false);
    }
  };

  const addComparable = async () => {
    const symbol = compTicker.trim().toUpperCase();
    if (!symbol || loadingComparable) return;
    if (comps.some((comp) => comp.ticker === symbol)) {
      setNotification({ type: 'info', message: 'This company is already in your comparables list.' });
      return;
    }

    setNotification(null);
    setLoadingComparable(true);
    try {
      const { data, isDemo, error } = await fetchComparableCompany(symbol);
      setComps((previous) => [...previous, data]);
      setCompTicker('');
      if (isDemo) setNotification({ type: 'warning', message: `Using demo data for comparable ${symbol}. ${error}` });
    } finally {
      setLoadingComparable(false);
    }
  };

  const dcfResults = calculateDCF(companyData, dcfAssumptions);
  const sensitivityData = generateSensitivity(dcfResults, dcfAssumptions);

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 p-6">
      <div className="max-w-7xl mx-auto">
        <Header companyData={companyData} onExport={() => exportValuationCsv(companyData, dcfResults)} />
        <TabNav activeTab={activeTab} hasCompany={Boolean(companyData)} onTabChange={setActiveTab} />
        <main>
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
          {activeTab === 'search' && (
            <CompanySearchTab
              ticker={ticker}
              onTickerChange={setTicker}
              onSearch={searchCompany}
              companyData={companyData}
              isDemoData={isDemoData}
              loading={loading}
              loadingAI={loadingAI}
              recentTickers={recentTickers}
              hasAIAssumptions={hasAIAssumptions}
            />
          )}
          {activeTab === 'financials' && companyData && (
            <FinancialsTab companyData={companyData} aiInsight={aiInsight} loadingAI={loading || loadingAI} onGenerateInsights={generateDetailedInsights} />
          )}
          {activeTab === 'dcf' && companyData && dcfResults && (
            <DcfTab
              companyData={companyData}
              dcfResults={dcfResults}
              sensitivityData={sensitivityData}
              dcfAssumptions={dcfAssumptions}
              onAssumptionsChange={setDcfAssumptions}
              hasAIAssumptions={hasAIAssumptions}
              loading={loading}
            />
          )}
          {activeTab === 'comps' && companyData && (
            <CompsTab
              companyData={companyData}
              comps={comps}
              compTicker={compTicker}
              loading={loadingComparable}
              onTickerChange={setCompTicker}
              onAddComparable={addComparable}
              onRemoveComparable={(symbol) => setComps((previous) => previous.filter((item) => item.ticker !== symbol))}
            />
          )}
        </main>
      </div>
    </div>
  );
}
