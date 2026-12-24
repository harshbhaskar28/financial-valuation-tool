import React from 'react';
import { Loader } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';

export default function CompsTab({ companyData, comps, compTicker, loading, onTickerChange, onAddComparable, onRemoveComparable }) {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
        <h2 className="text-xl font-semibold mb-4">Comparable Companies Analysis</h2>

        <div className="mb-6">
          <p className="text-sm text-gray-600 mb-4">Add comparable companies to benchmark multiples and valuation</p>
          <div className="flex gap-4">
            <input
              type="text"
              placeholder="Enter comp ticker (e.g., GOOGL, META)"
              value={compTicker}
              onChange={(e) => onTickerChange(e.target.value.toUpperCase())}
              className="flex-1 px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 shadow-sm hover:shadow-md"
              onKeyDown={(e) => e.key === 'Enter' && onAddComparable()}
            />
            <button
              onClick={onAddComparable}
              disabled={!compTicker.trim() || loading}
              className="px-6 py-2.5 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-lg hover:from-blue-700 hover:to-blue-800 disabled:from-gray-300 disabled:to-gray-400 disabled:cursor-not-allowed font-medium shadow-md hover:shadow-lg transition-all duration-200 transform hover:scale-105 disabled:transform-none disabled:shadow-none"
            >
              {loading ? (
                <>
                  <Loader className="w-4 h-4 animate-spin inline mr-2" />
                  Loading...
                </>
              ) : (
                'Add Comparable'
              )}
            </button>
          </div>
        </div>

        {/* Trading Multiples Table */}
        <div className="bg-gray-50 rounded-xl p-6 border border-gray-200">
          <h3 className="font-semibold mb-4">Trading Multiples Comparison</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-white">
                <tr>
                  <th className="text-left p-3 font-semibold">Company</th>
                  <th className="text-right p-3 font-semibold">Market Cap ($M)</th>
                  <th className="text-right p-3 font-semibold">Revenue ($M)</th>
                  <th className="text-right p-3 font-semibold">EBITDA ($M)</th>
                  <th className="text-right p-3 font-semibold">EV/Revenue</th>
                  <th className="text-right p-3 font-semibold">EV/EBITDA</th>
                  <th className="text-center p-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                <tr className="bg-blue-50 font-medium">
                  <td className="p-3">{companyData.name} (Target)</td>
                  <td className="text-right p-3 font-mono">{formatCurrency(companyData.marketCap, 0)}</td>
                  <td className="text-right p-3 font-mono">{formatCurrency(companyData.financials[companyData.financials.length - 1].revenue, 0)}</td>
                  <td className="text-right p-3 font-mono">{formatCurrency(companyData.financials[companyData.financials.length - 1].ebitda, 0)}</td>
                  <td className="text-right p-3">
                    {((companyData.marketCap + 500) / companyData.financials[companyData.financials.length - 1].revenue).toFixed(2)}x
                  </td>
                  <td className="text-right p-3">
                    {((companyData.marketCap + 500) / companyData.financials[companyData.financials.length - 1].ebitda).toFixed(2)}x
                  </td>
                  <td className="text-center p-3">-</td>
                </tr>
                {comps.map((comp) => (
                  <tr key={comp.ticker} className="hover:bg-gray-50">
                    <td className="p-3">{comp.name}</td>
                    <td className="text-right p-3 font-mono">{formatCurrency(comp.marketCap, 0)}</td>
                    <td className="text-right p-3 font-mono">{formatCurrency(comp.revenue, 0)}</td>
                    <td className="text-right p-3 font-mono">{formatCurrency(comp.ebitda, 0)}</td>
                    <td className="text-right p-3">{comp.evRevenue.toFixed(2)}x</td>
                    <td className="text-right p-3">{comp.evEbitda.toFixed(2)}x</td>
                    <td className="text-center p-3">
                      <button
                        onClick={() => onRemoveComparable(comp.ticker)}
                        className="px-3 py-1 text-xs font-medium text-red-600 hover:text-white hover:bg-red-600 rounded-md transition-all duration-200"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
                {comps.length > 0 && (
                  <tr className="bg-green-50 font-semibold">
                    <td className="p-3">Median</td>
                    <td className="text-right p-3">-</td>
                    <td className="text-right p-3">-</td>
                    <td className="text-right p-3">-</td>
                    <td className="text-right p-3">
                      {(comps.reduce((sum, c) => sum + c.evRevenue, 0) / comps.length).toFixed(2)}x
                    </td>
                    <td className="text-right p-3">
                      {(comps.reduce((sum, c) => sum + c.evEbitda, 0) / comps.length).toFixed(2)}x
                    </td>
                    <td className="text-center p-3">-</td>
                  </tr>
                )}
                {comps.length === 0 && (
                  <tr>
                    <td className="p-3 text-gray-500 text-center" colSpan="7">Add comparable companies to see benchmarking analysis</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {comps.length > 0 && (
          <div className="mt-6 p-4 bg-green-50 border border-green-200 rounded-lg">
            <h4 className="font-semibold text-green-900 mb-2">Implied Valuation Based on Comps</h4>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-gray-600">EV/Revenue Multiple:</span>
                <span className="ml-2 font-semibold font-mono">
                  {formatCurrency(((comps.reduce((sum, c) => sum + c.evRevenue, 0) / comps.length) *
                    companyData.financials[companyData.financials.length - 1].revenue), 0)}M
                </span>
              </div>
              <div>
                <span className="text-gray-600">EV/EBITDA Multiple:</span>
                <span className="ml-2 font-semibold font-mono">
                  {formatCurrency(((comps.reduce((sum, c) => sum + c.evEbitda, 0) / comps.length) *
                    companyData.financials[companyData.financials.length - 1].ebitda), 0)}M
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
          <p className="text-sm text-blue-800">
            💡 <strong>Tip:</strong> Add 3-5 comparable companies in the {companyData.industry} industry to get robust median multiples for valuation benchmarking.
          </p>
        </div>
      </div>
    </div>
  );
}
