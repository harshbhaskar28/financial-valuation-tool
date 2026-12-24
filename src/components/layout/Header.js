import React from 'react';
import { Download, TrendingUp } from 'lucide-react';

export default function Header({ companyData, onExportCsv, onExportExcel, onExportPdf }) {
  const exportActions = [
    ['Export CSV', onExportCsv],
    ['Export Excel', onExportExcel],
    ['Export PDF', onExportPdf]
  ];

  return (
    <header className="bg-white rounded-xl shadow-lg p-4 sm:p-6 mb-6 border border-gray-200">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 flex items-center gap-2">
            <TrendingUp className="shrink-0 text-blue-600" />
            Financial Analysis & Valuation Tool
          </h1>
          <p className="text-gray-600 mt-2">AI-powered DCF modeling with live market data</p>
        </div>
        {companyData && (
          <div className="flex flex-wrap gap-2">
            {exportActions.map(([label, onClick]) => (
              <button
                key={label}
                type="button"
                onClick={onClick}
                disabled={!onClick}
                className="px-4 py-2.5 bg-gradient-to-r from-green-600 to-green-700 text-white rounded-lg hover:from-green-700 hover:to-green-800 flex items-center gap-2 font-medium shadow-md hover:shadow-lg transition-all duration-200 disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
