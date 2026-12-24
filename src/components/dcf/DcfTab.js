import React from 'react';
import AlertBanner from '../common/AlertBanner';
import { formatCurrency, formatPercent } from '../../utils/formatters';

const formatPerShare = (value) => value === null ? '—' : formatCurrency(value, 2);

export default function DcfTab({ companyData, dcfResults, sensitivityData, dcfAssumptions, onAssumptionsChange, aiAssumptionsStatus, loading }) {
  const hasPerShareValue = dcfResults.npvPerShareExitMultiple !== null && dcfResults.npvPerSharePerpetuity !== null;
  return (
    <div className="space-y-6">
      {loading ? (
        <AlertBanner>Preparing DCF assumptions…</AlertBanner>
      ) : aiAssumptionsStatus.source === 'ai' ? (
        <AlertBanner>
          <strong>AI-Generated DCF Assumptions</strong>
          <p>{aiAssumptionsStatus.provider === 'anthropic' ? 'Claude' : 'AI'} suggested these assumptions using historical financials. You can adjust them to run custom scenarios.</p>
        </AlertBanner>
      ) : aiAssumptionsStatus.source === 'fallback' && (
        <AlertBanner type="warning">
          <strong>Using default heuristic DCF assumptions.</strong> {aiAssumptionsStatus.error}
        </AlertBanner>
      )}

      {/* Assumptions Panel */}
      <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
        <h2 className="text-xl font-semibold mb-4">DCF Assumptions</h2>
        <div className="grid grid-cols-3 gap-6">
          <div>
            <label className="block text-sm font-medium mb-2">WACC (%)</label>
            <input
              type="number"
              disabled={loading}
              value={dcfAssumptions.wacc}
              onChange={(e) => onAssumptionsChange({...dcfAssumptions, wacc: parseFloat(e.target.value)})}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 shadow-sm"
              step="0.1"
            />
            <p className="text-xs text-gray-500 mt-1">Weighted avg cost of capital</p>
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Terminal Growth Rate (%)</label>
              <input
                type="number"
                disabled={loading}
                value={dcfAssumptions.terminalGrowth}
                onChange={(e) => onAssumptionsChange({...dcfAssumptions, terminalGrowth: parseFloat(e.target.value)})}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 shadow-sm"
                step="0.1"
              />
            <p className="text-xs text-gray-500 mt-1">Perpetual growth rate</p>
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Exit Multiple (EV/EBITDA)</label>
              <input
                type="number"
                disabled={loading}
                value={dcfAssumptions.exitMultiple}
                onChange={(e) => onAssumptionsChange({...dcfAssumptions, exitMultiple: parseFloat(e.target.value)})}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 shadow-sm"
                step="0.1"
              />
            <p className="text-xs text-gray-500 mt-1">Terminal valuation multiple</p>
          </div>
        </div>

        <div className="mt-4">
          <label className="block text-sm font-medium mb-2">5-Year Revenue Growth Rates (%)</label>
          <div className="grid grid-cols-5 gap-4">
            {dcfAssumptions.revenueGrowth.map((rate, idx) => (
              <div key={idx}>
                <label className="text-xs text-gray-500">Year {idx + 1}</label>
                <input
                  type="number"
                  disabled={loading}
                  value={rate}
                  onChange={(e) => {
                    const newRates = [...dcfAssumptions.revenueGrowth];
                    newRates[idx] = parseFloat(e.target.value);
                    onAssumptionsChange({...dcfAssumptions, revenueGrowth: newRates});
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 shadow-sm"
                  step="0.1"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <label className="block text-sm font-medium mb-2">Shares Outstanding (millions)</label>
          <input
            type="number"
            disabled={loading}
            value={dcfAssumptions.sharesOutstanding ?? ''}
            onChange={(e) => onAssumptionsChange({...dcfAssumptions, sharesOutstanding: parseFloat(e.target.value)})}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 shadow-sm"
          />
          <p className="text-xs text-gray-500 mt-1">Auto-fetched from market data</p>
        </div>
      </div>

      {/* Projected P&L and Cash Flow Statement */}
      <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
        <h3 className="text-lg font-semibold mb-4">5-Year Projected P&L and Free Cash Flow</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left p-3 font-semibold sticky left-0 bg-gray-50">Line Item ($M)</th>
                {dcfResults.fullProjections.map(proj => (
                  <th key={proj.year} className="text-right p-3 font-semibold">Year {proj.year - companyData.financials[companyData.financials.length - 1].year}</th>
                ))}
                <th className="text-right p-3 font-semibold bg-purple-50">Terminal</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium sticky left-0 bg-white">Revenue</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 font-mono">{formatCurrency(proj.revenue, 0)}</td>
                ))}
                <td className="text-right p-3 bg-purple-50 font-mono">{formatCurrency(dcfResults.terminalProjection.revenue, 0)}</td>
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium sticky left-0 bg-white">COGS</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 font-mono">({formatCurrency(proj.cogs, 0)})</td>
                ))}
                <td className="text-right p-3 bg-purple-50 font-mono">({formatCurrency(dcfResults.terminalProjection.cogs, 0)})</td>
              </tr>
              <tr className="hover:bg-gray-50 bg-blue-50">
                <td className="p-3 font-semibold sticky left-0 bg-blue-50">Gross Profit</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 font-semibold font-mono">{formatCurrency(proj.grossProfit, 0)}</td>
                ))}
                <td className="text-right p-3 font-semibold bg-purple-100 font-mono">{formatCurrency(dcfResults.terminalProjection.grossProfit, 0)}</td>
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium sticky left-0 bg-white">Operating Expenses</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 font-mono">({formatCurrency(proj.opex, 0)})</td>
                ))}
                <td className="text-right p-3 bg-purple-50 font-mono">({formatCurrency(dcfResults.terminalProjection.opex, 0)})</td>
              </tr>
              <tr className="hover:bg-gray-50 bg-green-50">
                <td className="p-3 font-semibold sticky left-0 bg-green-50">EBITDA</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 font-semibold font-mono">{formatCurrency(proj.ebitda, 0)}</td>
                ))}
                <td className="text-right p-3 font-semibold bg-purple-100 font-mono">{formatCurrency(dcfResults.terminalProjection.ebitda, 0)}</td>
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium sticky left-0 bg-white">Depreciation & Amortization</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 font-mono">({formatCurrency(proj.da, 0)})</td>
                ))}
                <td className="text-right p-3 bg-purple-50 font-mono">({formatCurrency(dcfResults.terminalProjection.da, 0)})</td>
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-semibold sticky left-0 bg-white">EBIT</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 font-semibold font-mono">{formatCurrency(proj.ebit, 0)}</td>
                ))}
                <td className="text-right p-3 font-semibold bg-purple-50 font-mono">{formatCurrency(dcfResults.terminalProjection.ebit, 0)}</td>
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium sticky left-0 bg-white">Taxes (25%)</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 font-mono">({formatCurrency(proj.tax, 0)})</td>
                ))}
                <td className="text-right p-3 bg-purple-50 font-mono">({formatCurrency(dcfResults.terminalProjection.tax, 0)})</td>
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-semibold sticky left-0 bg-white">NOPAT</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 font-semibold font-mono">{formatCurrency(proj.nopat, 0)}</td>
                ))}
                <td className="text-right p-3 font-semibold bg-purple-50 font-mono">{formatCurrency(dcfResults.terminalProjection.nopat, 0)}</td>
              </tr>
              <tr className="border-t-2 border-gray-300">
                <td className="p-3 font-medium sticky left-0 bg-white text-gray-600">Add: D&A</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 text-gray-600 font-mono">{formatCurrency(proj.da, 0)}</td>
                ))}
                <td className="text-right p-3 text-gray-600 bg-purple-50 font-mono">{formatCurrency(dcfResults.terminalProjection.da, 0)}</td>
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium sticky left-0 bg-white text-gray-600">Less: CapEx</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 text-gray-600 font-mono">({formatCurrency(proj.capex, 0)})</td>
                ))}
                <td className="text-right p-3 text-gray-600 bg-purple-50 font-mono">({formatCurrency(dcfResults.terminalProjection.capex, 0)})</td>
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium sticky left-0 bg-white text-gray-600">Less: Change in NWC</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 text-gray-600 font-mono">({formatCurrency(proj.nwcChange, 0)})</td>
                ))}
                <td className="text-right p-3 text-gray-600 bg-purple-50 font-mono">({formatCurrency(dcfResults.terminalProjection.nwcChange, 0)})</td>
              </tr>
              <tr className="bg-purple-100 border-t-2 border-purple-300">
                <td className="p-3 font-bold sticky left-0 bg-purple-100">Free Cash Flow</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 font-bold font-mono">{formatCurrency(proj.fcf, 0)}</td>
                ))}
                <td className="text-right p-3 font-bold bg-purple-200 font-mono">{formatCurrency(dcfResults.terminalProjection.fcf, 0)}</td>
              </tr>
              <tr className="border-t">
                <td className="p-3 text-sm text-gray-600 sticky left-0 bg-white">EBITDA Margin %</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 text-sm text-gray-600">{formatPercent(proj.ebitda / proj.revenue * 100)}</td>
                ))}
                <td className="text-right p-3 text-sm text-gray-600 bg-purple-50">{formatPercent(dcfResults.terminalProjection.ebitda / dcfResults.terminalProjection.revenue * 100)}</td>
              </tr>
              <tr>
                <td className="p-3 text-sm text-gray-600 sticky left-0 bg-white">FCF Margin %</td>
                {dcfResults.fullProjections.map(proj => (
                  <td key={proj.year} className="text-right p-3 text-sm text-gray-600">{formatPercent(proj.fcf / proj.revenue * 100)}</td>
                ))}
                <td className="text-right p-3 text-sm text-gray-600 bg-purple-50">{formatPercent(dcfResults.terminalProjection.fcf / dcfResults.terminalProjection.revenue * 100)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Cash Flow Projections */}
      <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
        <h3 className="text-lg font-semibold mb-4">Present Value Calculation</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left p-3 font-semibold">Year</th>
                <th className="text-right p-3 font-semibold">Free Cash Flow ($M)</th>
                <th className="text-right p-3 font-semibold">Discount Factor</th>
                <th className="text-right p-3 font-semibold">Present Value ($M)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {dcfResults.projections.map((proj, idx) => (
                <tr key={idx} className="hover:bg-gray-50">
                  <td className="p-3">Year {idx + 1}</td>
                  <td className="text-right p-3 font-mono">{formatCurrency(proj.fcf, 1)}</td>
                  <td className="text-right p-3">{(1 / Math.pow(1 + dcfAssumptions.wacc / 100, idx + 1)).toFixed(3)}</td>
                  <td className="text-right p-3 font-mono">{formatCurrency(proj.pv, 1)}</td>
                </tr>
              ))}
              <tr className="bg-blue-50 font-semibold border-t-2">
                <td className="p-3" colSpan="3">Sum of PV (5-Year Forecast)</td>
                <td className="text-right p-3 font-mono">{formatCurrency(dcfResults.pvForecast, 1)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Terminal Value Calculations */}
      <div className="grid grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
          <h3 className="text-lg font-semibold mb-4">Terminal Value - Exit Multiple Method</h3>
          <div className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Terminal Year EBITDA</span>
              <span className="font-mono">{formatCurrency(dcfResults.terminalProjection.ebitda, 1)}M</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Exit Multiple (EV/EBITDA)</span>
              <span className="font-semibold">{dcfAssumptions.exitMultiple}x</span>
            </div>
            <div className="flex justify-between border-t pt-2">
              <span className="text-gray-600">Terminal Value</span>
              <span className="font-semibold font-mono">{formatCurrency(dcfResults.tvExitMultiple, 1)}M</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Discount Factor (Year 5)</span>
              <span>{(1 / Math.pow(1 + dcfAssumptions.wacc / 100, 5)).toFixed(3)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">PV of Terminal Value</span>
              <span className="font-semibold font-mono">{formatCurrency(dcfResults.pvTVExitMultiple, 1)}M</span>
            </div>
            <div className="border-t pt-3 flex justify-between text-lg">
              <span className="font-bold">Enterprise Value</span>
              <span className="font-bold text-blue-600 font-mono">{formatCurrency(dcfResults.evExitMultiple, 1)}M</span>
            </div>
            <div className="flex justify-between">
              <span className="font-bold">NPV per Share</span>
              <span className="font-bold text-green-600 font-mono">{formatPerShare(dcfResults.npvPerShareExitMultiple)}</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
          <h3 className="text-lg font-semibold mb-4">Terminal Value - Perpetuity Growth Method</h3>
          <div className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Terminal Year FCF</span>
              <span className="font-mono">{formatCurrency(dcfResults.terminalProjection.fcf, 1)}M</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Perpetual Growth Rate</span>
              <span className="font-semibold">{dcfAssumptions.terminalGrowth}%</span>
            </div>
            <div className="flex justify-between border-t pt-2">
              <span className="text-gray-600">Terminal Value</span>
              <span className="font-semibold font-mono">{formatCurrency(dcfResults.tvPerpetuity, 1)}M</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Discount Factor (Year 5)</span>
              <span>{(1 / Math.pow(1 + dcfAssumptions.wacc / 100, 5)).toFixed(3)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">PV of Terminal Value</span>
              <span className="font-semibold font-mono">{formatCurrency(dcfResults.pvTVPerpetuity, 1)}M</span>
            </div>
            <div className="border-t pt-3 flex justify-between text-lg">
              <span className="font-bold">Enterprise Value</span>
              <span className="font-bold text-blue-600 font-mono">{formatCurrency(dcfResults.evPerpetuity, 1)}M</span>
            </div>
            <div className="flex justify-between">
              <span className="font-bold">NPV per Share</span>
              <span className="font-bold text-green-600 font-mono">{formatPerShare(dcfResults.npvPerSharePerpetuity)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Sensitivity Analysis */}
      <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
        <h3 className="text-lg font-semibold mb-4">Sensitivity Analysis - NPV per Share</h3>
        <p className="text-sm text-gray-600 mb-4">Shows how valuation changes with different WACC and terminal growth assumptions</p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-100">
                <th className="p-2 text-left">WACC \ Growth</th>
                <th className="p-2 text-center">1.5%</th>
                <th className="p-2 text-center">2.0%</th>
                <th className="p-2 text-center bg-blue-100">2.5%</th>
                <th className="p-2 text-center">3.0%</th>
                <th className="p-2 text-center">3.5%</th>
              </tr>
            </thead>
            <tbody>
              {[8, 9, 10, 11, 12].map((wacc, i) => (
                <tr key={wacc} className={wacc === dcfAssumptions.wacc ? 'bg-blue-100' : ''}>
                  <td className="p-2 font-medium">{wacc}%</td>
                  {sensitivityData[i].map((val, j) => (
                    <td key={j} className={`p-2 text-center font-mono ${wacc === dcfAssumptions.wacc && j === 2 ? 'font-bold bg-blue-200' : ''}`}>
                      {formatPerShare(val)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Valuation Summary */}
      <div className="bg-gradient-to-r from-blue-50 to-purple-50 rounded-xl shadow-lg p-6 border-2 border-blue-300">
        <h3 className="text-xl font-bold mb-4">Valuation Summary</h3>
        <div className="grid grid-cols-3 gap-6 mb-4">
          <div>
            <p className="text-sm text-gray-600 mb-1">Current Market Price</p>
            <p className="text-2xl font-bold font-mono">{formatCurrency(companyData.currentPrice, 2)}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600 mb-1">DCF Fair Value Range</p>
            <p className="text-2xl font-bold text-green-600 font-mono">
              {hasPerShareValue
                ? `${formatPerShare(Math.min(dcfResults.npvPerShareExitMultiple, dcfResults.npvPerSharePerpetuity))} - ${formatPerShare(Math.max(dcfResults.npvPerShareExitMultiple, dcfResults.npvPerSharePerpetuity))}`
                : '—'}
            </p>
          </div>
          <div>
            <p className="text-sm text-gray-600 mb-1">Upside/Downside</p>
            <p className={`text-2xl font-bold ${!hasPerShareValue ? 'text-gray-600' : ((dcfResults.npvPerShareExitMultiple + dcfResults.npvPerSharePerpetuity) / 2 - companyData.currentPrice) > 0 ? 'text-green-600' : 'text-red-600'}`}>
              {hasPerShareValue ? formatPercent(((dcfResults.npvPerShareExitMultiple + dcfResults.npvPerSharePerpetuity) / 2 / companyData.currentPrice - 1) * 100) : '—'}
            </p>
          </div>
        </div>
        <div className="p-4 bg-white rounded-lg">
          <p className="text-sm font-medium">
            {!hasPerShareValue ? 'Enter shares outstanding to calculate per-share valuation.'
              : dcfResults.npvPerShareExitMultiple > companyData.currentPrice && dcfResults.npvPerSharePerpetuity > companyData.currentPrice
              ? '✅ Stock appears undervalued based on DCF analysis. Both terminal value methods suggest upside potential.'
              : dcfResults.npvPerShareExitMultiple < companyData.currentPrice && dcfResults.npvPerSharePerpetuity < companyData.currentPrice
              ? '⚠️ Stock appears overvalued based on DCF analysis. Both terminal value methods suggest the current price exceeds intrinsic value.'
              : '📊 Stock trading within DCF valuation range. Different terminal value assumptions yield mixed signals.'}
          </p>
        </div>
      </div>
    </div>
  );
}
