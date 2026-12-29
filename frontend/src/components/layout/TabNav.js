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

export default function TabNav({ activeTab, hasCompany, isBank = false, onTabChange }) {
  return (
    <nav aria-label="Valuation views" className="workspace-card mb-5 overflow-x-auto">
      <div className="grid grid-cols-2 gap-1 p-1.5 md:flex">
        {TABS.map(({ id, label, icon: Icon, requiresCompany }) => (
          <button
            key={id}
            type="button"
            aria-current={activeTab === id ? 'page' : undefined}
            onClick={() => onTabChange(id)}
            disabled={requiresCompany && !hasCompany}
            className={`flex items-center gap-2 rounded-lg px-3 py-3 text-left text-sm font-semibold transition-colors focus-visible:-outline-offset-2 md:whitespace-nowrap xl:px-5 disabled:opacity-50 ${
              activeTab === id
                ? 'bg-forest-soft text-forest shadow-[inset_0_-2px_0_#14532d]'
                : 'text-muted enabled:hover:bg-gray-100'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            {isBank && id === 'dcf' ? 'Bank Model' : label}
          </button>
        ))}
      </div>
    </nav>
  );
}
