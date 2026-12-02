import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, Menu, Plus, Search, UserCheck } from 'lucide-react';
import { USER_ROLES, useFico } from '../context/FicoContext.tsx';
import { NavSection, UserRole } from '../types/fico.ts';

interface SapAppMeta {
  title: string;
  fioriAppName: string;
  tCode: string;
}

const SECTION_META: Record<NavSection, SapAppMeta> = {
  dashboard: {
    title: 'Executive Financial Overview',
    fioriAppName: 'CFO Overview Page',
    tCode: 'Fiori OVP',
  },
  'general-ledger': {
    title: 'General Ledger Accounting',
    fioriAppName: 'Manage Journal Entries',
    tCode: 'FB50 / FBL3N',
  },
  'accounts-payable': {
    title: 'Accounts Payable Subledger',
    fioriAppName: 'Manage Supplier Line Items',
    tCode: 'FB60 / F-53',
  },
  'accounts-receivable': {
    title: 'Accounts Receivable Subledger',
    fioriAppName: 'Manage Customer Line Items',
    tCode: 'FB70 / F-28',
  },
  'cost-centre': {
    title: 'Cost Centre Accounting',
    fioriAppName: 'Cost Centers - Plan/Actual',
    tCode: 'KSB1 / KS01',
  },
  'financial-reports': {
    title: 'Financial Statements & Reporting',
    fioriAppName: 'Financial Statement Insights',
    tCode: 'F.01 / S_ALR',
  },
  'chart-of-accounts': {
    title: 'Chart of Accounts (OR01)',
    fioriAppName: 'Manage G/L Account Master Data',
    tCode: 'FS00 / OB13',
  },
  'transaction-history': {
    title: 'Transaction History & Audit Log',
    fioriAppName: 'Display Document & Reversals',
    tCode: 'FB03 / FB08',
  },
  'academic-audit': {
    title: 'Academic Audit, Testing & Compliance',
    fioriAppName: 'FICO Governance & Test Console',
    tCode: 'AUDIT',
  },
  settings: {
    title: 'Enterprise Structure & Settings',
    fioriAppName: 'Posting Periods & Company Config',
    tCode: 'OB52 / OBY6',
  },
};

interface QuickCommand {
  tcode: string;
  label: string;
  action: 'modal-fb50' | NavSection;
}

const QUICK_COMMANDS: QuickCommand[] = [
  { tcode: 'FB50', label: 'Enter G/L Account Document', action: 'modal-fb50' },
  { tcode: 'FBL3N', label: 'G/L Account Line Items & Entries', action: 'general-ledger' },
  { tcode: 'FB60', label: 'Enter Vendor Invoice (AP)', action: 'accounts-payable' },
  { tcode: 'F-53', label: 'Post Outgoing Vendor Payment', action: 'accounts-payable' },
  { tcode: 'FB70', label: 'Enter Customer Invoice (AR)', action: 'accounts-receivable' },
  { tcode: 'F-28', label: 'Post Incoming Customer Receipt', action: 'accounts-receivable' },
  { tcode: 'KSB1', label: 'Cost Centers: Actual/Budget Line Items', action: 'cost-centre' },
  { tcode: 'F.01', label: 'Trial Balance & Financial Statements', action: 'financial-reports' },
  { tcode: 'FS00', label: 'G/L Account Master Record (COA)', action: 'chart-of-accounts' },
  { tcode: 'FB03', label: 'Display Document / Audit Trail', action: 'transaction-history' },
  { tcode: 'OB52', label: 'Open and Close Posting Periods', action: 'settings' },
  { tcode: 'OVP', label: 'SAP Fiori Executive Overview', action: 'dashboard' },
  { tcode: 'AUDIT', label: 'Academic Evaluation & Test Log', action: 'academic-audit' },
];

export const TopBar: React.FC<{ onOpenMobileNav: () => void }> = ({ onOpenMobileNav }) => {
  const {
    activeNav,
    setActiveNav,
    activeRole,
    setActiveRole,
    openNewJournalModal,
    state,
    canPerformAction,
    pushToast,
  } = useFico();

  const [cmdQuery, setCmdQuery] = useState('');
  const [cmdDropdownOpen, setCmdDropdownOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const activePeriodObj = state?.settings.periods.find(
    (p) => p.periodNumber === state.settings.activePeriod
  );

  const canPostGL = canPerformAction('GL');
  const currentMeta = SECTION_META[activeNav];

  const matchingCommands = useMemo(() => {
    const cleaned = cmdQuery.trim().replace(/^\/n/i, '').toLowerCase();
    if (!cleaned) return QUICK_COMMANDS.slice(0, 8);
    return QUICK_COMMANDS.filter(
      (c) => c.tcode.toLowerCase().includes(cleaned) || c.label.toLowerCase().includes(cleaned)
    );
  }, [cmdQuery]);

  const executeCommand = (cmd: QuickCommand) => {
    setCmdQuery('');
    setCmdDropdownOpen(false);
    inputRef.current?.blur();
    if (cmd.action === 'modal-fb50') {
      if (!canPostGL) {
        pushToast({
          type: 'error',
          title: 'Authorization Check (FB50)',
          detail: 'Switch to Finance Manager or Accountant to post direct G/L entries.',
        });
        return;
      }
      openNewJournalModal();
    } else {
      setActiveNav(cmd.action);
    }
  };

  const handleCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cmdQuery.trim().replace(/^\/n/i, '').toLowerCase();
    if (!cleaned) return;
    const exact = QUICK_COMMANDS.find((c) => c.tcode.toLowerCase() === cleaned);
    const target = exact || matchingCommands[0];
    if (target) {
      executeCommand(target);
    } else {
      pushToast({
        type: 'info',
        title: `Transaction "${cmdQuery.trim()}" not found`,
        detail: 'Try SAP T-Codes: FB50, FBL3N, FB60, F-53, FB70, F-28, KSB1, F.01, FS00, OB52.',
      });
    }
  };

  return (
    <header className="sticky top-0 z-20 shrink-0">
      {/* SAP Fiori Launchpad Shell Bar (#1D2D3E) */}
      <div className="bg-[#1D2D3E] text-white h-12 px-4 sm:px-5 flex items-center justify-between gap-3 border-b border-[#13202E]">
        {/* Left: Menu + SAP Fiori App Breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            className="lg:hidden p-1.5 -ml-1 text-slate-200 hover:text-white hover:bg-[#293E54] rounded cursor-pointer"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* SAP-inspired geometric logo mark */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className="h-6 px-2 bg-[#0A6ED1] flex items-center justify-center font-display font-bold text-[11px] tracking-wider text-white select-none"
              style={{ clipPath: 'polygon(0 0, 100% 0, 86% 100%, 0% 100%)' }}
            >
              FICO
            </div>
            <span className="hidden md:inline font-display font-semibold text-xs text-slate-100 whitespace-nowrap">
              SAP S/4HANA Fiori
            </span>
          </div>

          <span className="hidden md:inline text-slate-500 text-xs" aria-hidden="true">
            /
          </span>

          <div className="min-w-0 flex items-center gap-2">
            <span className="font-display font-semibold text-xs sm:text-sm text-white truncate">
              {currentMeta.title}
            </span>
            <span className="hidden xl:inline font-mono text-[11px] text-[#89C4FF] whitespace-nowrap">
              ({currentMeta.tCode})
            </span>
          </div>
        </div>

        {/* Right: Working SAP T-Code Command Field + Role Selector + FB50 Post */}
        <div className="flex items-center gap-2.5 shrink-0">
          {/* Interactive SAP Command / T-Code Jump Box */}
          <div className="relative hidden md:block">
            <form onSubmit={handleCommandSubmit} className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-300 absolute left-2.5 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={cmdQuery}
                onFocus={() => setCmdDropdownOpen(true)}
                onBlur={() => {
                  setTimeout(() => setCmdDropdownOpen(false), 160);
                }}
                onChange={(e) => {
                  setCmdQuery(e.target.value);
                  setCmdDropdownOpen(true);
                }}
                placeholder="T-Code (e.g. FB50, F.01)..."
                aria-label="SAP Transaction Code Command Bar"
                className="w-44 lg:w-52 bg-[#2B3E52] hover:bg-[#32485E] focus:bg-white focus:text-[#1D2D3E] text-white placeholder:text-slate-300 focus:placeholder:text-slate-400 border border-[#3E556D] focus:border-[#1B90FF] rounded pl-8 pr-2.5 py-1 text-xs font-mono focus:outline-none transition-colors"
              />
            </form>

            {cmdDropdownOpen && matchingCommands.length > 0 && (
              <div className="absolute right-0 mt-1.5 w-72 bg-white border border-[#C8D1DA] rounded-md shadow-lg py-1 z-50 text-[#1D2D3E]">
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#556B82] border-b border-[#EAEEF2]">
                  SAP Fiori Apps &amp; T-Codes
                </div>
                <div className="max-h-64 overflow-y-auto">
                  {matchingCommands.map((cmd) => (
                    <button
                      key={cmd.tcode}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        executeCommand(cmd);
                      }}
                      className="w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-[#EBF5FF] text-xs cursor-pointer"
                    >
                      <span className="truncate text-[#1D2D3E]">{cmd.label}</span>
                      <span className="font-mono font-semibold text-[#0A6ED1] shrink-0">
                        {cmd.tcode}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Active SAP Role Selector */}
          <div className="relative flex items-center">
            <UserCheck className="w-3.5 h-3.5 text-[#7CC0FF] absolute left-2.5 pointer-events-none" />
            <select
              aria-label="Active User Role"
              value={activeRole}
              onChange={(e) => setActiveRole(e.target.value as UserRole)}
              className="appearance-none bg-[#2B3E52] hover:bg-[#32485E] border border-[#3E556D] rounded pl-8 pr-6 py-1 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#1B90FF] cursor-pointer max-w-[155px] sm:max-w-[205px] truncate"
            >
              {USER_ROLES.map((role) => (
                <option key={role} value={role} className="bg-white text-[#1D2D3E]">
                  {role}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-300 absolute right-2 pointer-events-none" />
          </div>

          {/* Primary Emphasized Action (FB50) */}
          <button
            type="button"
            onClick={openNewJournalModal}
            disabled={!canPostGL}
            title={
              canPostGL
                ? 'Post G/L Account Document (FB50)'
                : 'Switch to Finance Manager or Accountant to post direct GL entries'
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#1B90FF] disabled:bg-slate-600 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Post GL (FB50)</span>
            <span className="sm:hidden">FB50</span>
          </button>
        </div>
      </div>

      {/* SAP Fiori Dynamic Context Sub-Bar */}
      <div className="bg-white border-b border-[#D9E0E6] px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#556B82]">
          <span className="font-semibold text-[#1D2D3E]">{currentMeta.fioriAppName}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[#0A6ED1]">{currentMeta.tCode}</span>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span className="hidden sm:inline">
            Co. Code <strong className="font-mono text-[#1D2D3E]">{state?.settings.companyCode || 'OR01'}</strong>
          </span>
          <span aria-hidden="true" className="hidden md:inline">
            ·
          </span>
          <span className="hidden md:inline">
            Controlling Area{' '}
            <strong className="font-mono text-[#1D2D3E]">
              {state?.settings.controllingArea || 'ORIN'}
            </strong>
          </span>
          {activePeriodObj && (
            <>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="hidden sm:inline font-mono text-[#1D2D3E]">
                Period {String(activePeriodObj.periodNumber).padStart(2, '0')} ({activePeriodObj.label})
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px] text-[#556B82]">
          <span>
            Currency: <strong className="text-[#1D2D3E]">{state?.settings.currency || 'INR'} (₹)</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span
            className={
              state?.computed.isBalanced ? 'text-[#107E3E] font-medium' : 'text-[#BB0000] font-medium'
            }
          >
            {state?.computed.isBalanced ? 'Ledger Balanced (Dr = Cr)' : 'Ledger Variance'}
          </span>
        </div>
      </div>
    </header>
  );
};
