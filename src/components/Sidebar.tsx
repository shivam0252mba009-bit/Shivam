import React from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  ListTree,
  Receipt,
  Settings,
  X,
} from 'lucide-react';
import { useFico } from '../context/FicoContext.tsx';
import { NavSection } from '../types/fico.ts';

interface NavItem {
  id: NavSection;
  label: string;
  tcode: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  groupLabel: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    groupLabel: 'SAP Fiori Launchpad',
    items: [
      { id: 'dashboard', label: 'Executive Overview', tcode: 'OVP', icon: LayoutDashboard },
    ],
  },
  {
    groupLabel: 'Financial Accounting (FI)',
    items: [
      { id: 'general-ledger', label: 'General Ledger', tcode: 'FB50 / FBL3N', icon: BookOpen },
      { id: 'accounts-payable', label: 'Accounts Payable', tcode: 'FB60 / F-53', icon: CreditCard },
      { id: 'accounts-receivable', label: 'Accounts Receivable', tcode: 'FB70 / F-28', icon: Receipt },
      { id: 'chart-of-accounts', label: 'Chart of Accounts', tcode: 'FS00', icon: ListTree },
    ],
  },
  {
    groupLabel: 'Controlling & Reporting',
    items: [
      { id: 'cost-centre', label: 'Cost Centre Accounting', tcode: 'KSB1', icon: BarChart3 },
      { id: 'financial-reports', label: 'Financial Reports', tcode: 'F.01', icon: FileSpreadsheet },
    ],
  },
  {
    groupLabel: 'Governance & IMG Config',
    items: [
      { id: 'transaction-history', label: 'Transaction History', tcode: 'FB03 / FB08', icon: History },
      { id: 'academic-audit', label: 'Audit & Compliance', tcode: 'EVAL', icon: ClipboardCheck },
      { id: 'settings', label: 'Enterprise Settings', tcode: 'OB52', icon: Settings },
    ],
  },
];

export const Sidebar: React.FC<{
  mobileOpen: boolean;
  onCloseMobile: () => void;
}> = ({ mobileOpen, onCloseMobile }) => {
  const { activeNav, setActiveNav, state } = useFico();

  const handleSelect = (id: NavSection) => {
    setActiveNav(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#D9E0E6] w-64 select-none">
      {/* Enterprise Entity Header */}
      <div className="px-4 py-3 border-b border-[#D9E0E6] bg-[#F7F9FB] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded bg-[#1D2D3E] text-white flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4 text-[#7CC0FF]" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-semibold text-xs text-[#1D2D3E] truncate">
              {state?.settings.companyName.replace(' Pvt. Ltd.', '') || 'Orane Enterprises'}
            </div>
            <div className="text-[11px] text-[#556B82] font-mono truncate">
              {state?.settings.companyCode || 'OR01'} · {state?.settings.controllingArea || 'ORIN'} ·{' '}
              {state?.settings.currency || 'INR'} ({state?.settings.currencySymbol || '₹'})
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-[#556B82] hover:text-[#1D2D3E] rounded cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* SAP Easy Access / Fiori Module Tree */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label="Primary FICO Modules">
        {NAV_GROUPS.map((group) => (
          <div key={group.groupLabel}>
            <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#556B82]">
              {group.groupLabel}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A6ED1] cursor-pointer ${
                      active
                        ? 'bg-[#EBF5FF] text-[#0A6ED1] font-semibold'
                        : 'text-[#1D2D3E] hover:bg-[#F2F4F7]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#0A6ED1]' : 'text-[#556B82]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono ml-2 shrink-0 ${
                        active ? 'text-[#0A6ED1]' : 'text-[#74879B]'
                      }`}
                    >
                      {item.tcode}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Academic Disclaimer Footer */}
      <div className="px-4 py-3 border-t border-[#D9E0E6] bg-[#F7F9FB]">
        <div className="text-[11px] font-semibold text-[#1D2D3E] leading-snug">
          SAP FICO – Intelligent Financial Management
        </div>
        <div className="text-[10px] text-[#556B82] mt-0.5 leading-relaxed">
          Academic prototype inspired by SAP S/4HANA FICO · Not an official SAP product.
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0 z-30">
        {sidebarContent}
      </aside>

      {/* Tablet / Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1D2D3E]/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-full">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
};
