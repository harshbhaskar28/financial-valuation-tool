import React from 'react';
import { Loader } from 'lucide-react';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import AlertBanner from '../common/AlertBanner';
import { CustomTooltip, MarginTooltip } from '../common/ChartTooltips';
import { formatCurrency, formatPercent } from '../../utils/formatters';

const chartMargin = { top: 5, right: 20, left: 10, bottom: 5 };

export default function FinancialsTab({ companyData, aiInsight, aiError, loadingAI, onGenerateInsights }) {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold">Historical Financials - {companyData.name}</h2>
          <button
            onClick={onGenerateInsights}
            disabled={loadingAI}
            className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-purple-700 text-white rounded-lg hover:from-purple-700 hover:to-purple-800 text-sm flex items-center gap-2 disabled:from-gray-400 disabled:to-gray-500 disabled:cursor-not-allowed font-medium shadow-md hover:shadow-lg transition-all duration-200 transform hover:scale-105 disabled:transform-none"
          >
            {loadingAI ? (
              <>
                <Loader className="w-4 h-4 animate-spin" />
                Analyzing...
              </>
            ) : (
              'Generate AI Insights'
            )}
          </button>
        </div>

        {aiError && <AlertBanner type="error">{aiError}</AlertBanner>}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left p-3 font-semibold">Metric ($M)</th>
                {companyData.financials.map(f => (
                  <th key={f.year} className="text-right p-3 font-semibold">{f.year}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium">Revenue</td>
                {companyData.financials.map(f => (
                  <td key={f.year} className="text-right p-3 font-mono">{formatCurrency(f.revenue, 0)}</td>
                ))}
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium">COGS</td>
                {companyData.financials.map(f => (
                  <td key={f.year} className="text-right p-3 font-mono">{formatCurrency(f.cogs, 0)}</td>
                ))}
              </tr>
              <tr className="hover:bg-gray-50 bg-blue-50">
                <td className="p-3 font-medium">Gross Profit</td>
                {companyData.financials.map(f => (
                  <td key={f.year} className="text-right p-3 font-semibold font-mono">{formatCurrency(f.grossProfit, 0)}</td>
                ))}
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium pl-6">↳ R&D Expense</td>
                {companyData.financials.map(f => (
                  <td key={f.year} className="text-right p-3 text-gray-600 font-mono">{formatCurrency(f.rdExpense, 0)}</td>
                ))}
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium pl-6">↳ SG&A Expense</td>
                {companyData.financials.map(f => (
                  <td key={f.year} className="text-right p-3 text-gray-600 font-mono">{formatCurrency(f.sgaExpense, 0)}</td>
                ))}
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium">Total OpEx</td>
                {companyData.financials.map(f => (
                  <td key={f.year} className="text-right p-3 font-mono">{formatCurrency(f.opex, 0)}</td>
                ))}
              </tr>
              <tr className="hover:bg-gray-50 bg-green-50">
                <td className="p-3 font-medium">EBITDA</td>
                {companyData.financials.map(f => (
                  <td key={f.year} className="text-right p-3 font-semibold font-mono">{formatCurrency(f.ebitda, 0)}</td>
                ))}
              </tr>
              <tr className="hover:bg-gray-50">
                <td className="p-3 font-medium">CapEx</td>
                {companyData.financials.map(f => (
                  <td key={f.year} className="text-right p-3 font-mono">{formatCurrency(f.capex, 0)}</td>
                ))}
              </tr>
              <tr className="hover:bg-gray-50 bg-purple-50">
                <td className="p-3 font-medium">Free Cash Flow</td>
                {companyData.financials.map(f => (
                  <td key={f.year} className="text-right p-3 font-bold font-mono">{formatCurrency(f.fcf, 0)}</td>
                ))}
              </tr>
              <tr className="border-t-2">
                <td className="p-3 font-medium text-gray-600">EBITDA Margin %</td>
                {companyData.financials.map(f => (
                  <td key={f.year} className="text-right p-3 text-gray-600">{formatPercent(f.ebitda / f.revenue * 100)}</td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-medium text-gray-600">FCF Margin %</td>
                {companyData.financials.map(f => (
                  <td key={f.year} className="text-right p-3 text-gray-600">{formatPercent(f.fcf / f.revenue * 100)}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
          <h3 className="font-semibold mb-4">Revenue & EBITDA Trend</h3>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={companyData.financials} margin={chartMargin}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="year" />
              <YAxis width="auto" tickFormatter={(value) => formatCurrency(value, 0, false) + 'M'} />
              <Tooltip content={<CustomTooltip />} />
              <Legend />
              <Line type="monotone" dataKey="revenue" stroke="#3b82f6" strokeWidth={2} name="Revenue" />
              <Line type="monotone" dataKey="ebitda" stroke="#10b981" strokeWidth={2} name="EBITDA" />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
          <h3 className="font-semibold mb-4">Free Cash Flow</h3>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={companyData.financials} margin={chartMargin}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="year" />
              <YAxis width="auto" tickFormatter={(value) => formatCurrency(value, 0, false) + 'M'} />
              <Tooltip content={<CustomTooltip />} />
              <Legend />
              <Bar dataKey="fcf" fill="#8b5cf6" name="FCF" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
          <h3 className="font-semibold mb-4">Operating Expense Breakdown</h3>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={companyData.financials} margin={chartMargin}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="year" />
              <YAxis width="auto" tickFormatter={(value) => formatCurrency(value, 0, false) + 'M'} />
              <Tooltip content={<CustomTooltip />} />
              <Legend />
              <Bar dataKey="rdExpense" stackId="a" fill="#3b82f6" name="R&D" />
              <Bar dataKey="sgaExpense" stackId="a" fill="#10b981" name="SG&A" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
          <h3 className="font-semibold mb-4">Margin Trends</h3>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart margin={chartMargin} data={companyData.financials.map(f => ({
              year: f.year,
              ebitdaMargin: (f.ebitda / f.revenue * 100),
              fcfMargin: (f.fcf / f.revenue * 100)
            }))}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="year" />
              <YAxis width="auto" tickFormatter={(value) => value + '%'} />
              <Tooltip content={<MarginTooltip />} />
              <Legend />
              <Line type="monotone" dataKey="ebitdaMargin" stroke="#f59e0b" strokeWidth={2} name="EBITDA Margin" />
              <Line type="monotone" dataKey="fcfMargin" stroke="#8b5cf6" strokeWidth={2} name="FCF Margin" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* AI Insights */}
      {aiInsight && (
        <div className="bg-white rounded-xl shadow-md p-6 border border-gray-200">
          <h3 className="font-semibold mb-3 flex items-center gap-2">
            <span className="text-purple-600">🤖</span> AI-Powered Financial Analysis
          </h3>
          <div className="prose max-w-none">
            <p className="text-gray-700 whitespace-pre-line">{aiInsight}</p>
          </div>
        </div>
      )}
    </div>
  );
}
