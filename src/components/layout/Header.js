import React from 'react';
import { Download, TrendingUp } from 'lucide-react';

export default function Header({ companyData, onExport }) {
  return (
    <header className="bg-white rounded-xl shadow-lg p-6 mb-6 border border-gray-200">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
            <TrendingUp className="text-blue-600" />
            Financial Analysis & Valuation Tool
          </h1>
          <p className="text-gray-600 mt-2">AI-powered DCF modeling with live market data</p>
        </div>
        {companyData && (
          <button
            onClick={onExport}
            className="px-5 py-2.5 bg-gradient-to-r from-green-600 to-green-700 text-white rounded-lg hover:from-green-700 hover:to-green-800 flex items-center gap-2 font-medium shadow-md hover:shadow-lg transition-all duration-200 transform hover:scale-105"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        )}
      </div>
    </header>
  );
}
