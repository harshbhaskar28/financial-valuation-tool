import React from 'react';
import { Calculator, ChartNoAxesCombined, DollarSign, FileText, Search, Table2 } from 'lucide-react';

const TABS = [
  { id: 'search', label: 'Company Search', icon: Search },
  { id: 'financials', label: 'Financials', icon: FileText, requiresCompany: true },
  { id: 'summary', label: 'P&L & FCF Summary', icon: Table2, requiresCompany: true },
  { id: 'dcf', label: 'DCF Model', icon: Calculator, requiresCompany: true },
  { id: 'comps', label: 'Comps Analysis', icon: DollarSign, requiresCompany: true },
  { id: 'valuation', label: 'Football Field', icon: ChartNoAxesCombined, requiresCompany: true }
];

export default function TabNav({ activeTab, hasCompany, onTabChange }) {
  return (
    <nav aria-label="Valuation views" className="bg-white rounded-xl shadow-md mb-6 overflow-x-auto">
      <div className="grid grid-cols-2 border-b border-gray-200 sm:flex">
        {TABS.map(({ id, label, icon: Icon, requiresCompany }) => (
          <button
            key={id}
            type="button"
            aria-current={activeTab === id ? 'page' : undefined}
            onClick={() => onTabChange(id)}
            disabled={requiresCompany && !hasCompany}
            className={`px-3 py-3.5 sm:px-6 font-medium transition-all duration-200 flex items-center gap-2 sm:whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
              activeTab === id
                ? 'border-b-2 border-blue-600 text-blue-600 bg-blue-50'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            {label}
          </button>
        ))}
      </div>
    </nav>
  );
}
