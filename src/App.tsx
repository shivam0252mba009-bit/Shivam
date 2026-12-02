/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, X } from 'lucide-react';
import { PostJournalModal } from './components/PostJournalModal.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { FicoProvider, useFico } from './context/FicoContext.tsx';
import { AccountsPayablePage } from './pages/AccountsPayablePage.tsx';
import { AccountsReceivablePage } from './pages/AccountsReceivablePage.tsx';
import { AcademicAuditPage } from './pages/AcademicAuditPage.tsx';
import { ChartOfAccountsPage } from './pages/ChartOfAccountsPage.tsx';
import { CostCentrePage } from './pages/CostCentrePage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { FinancialReportsPage } from './pages/FinancialReportsPage.tsx';
import { GeneralLedgerPage } from './pages/GeneralLedgerPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { TransactionHistoryPage } from './pages/TransactionHistoryPage.tsx';

const WorkspaceShell: React.FC = () => {
  const {
    activeNav,
    loading,
    error,
    refreshState,
    quickJournalOpen,
    setQuickJournalOpen,
    setEditingDraft,
    setAdjustmentSource,
    clearLastMutationError,
    toasts,
    dismissToast,
  } = useFico();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const renderActivePage = () => {
    switch (activeNav) {
      case 'dashboard':
        return <DashboardPage />;
      case 'general-ledger':
        return <GeneralLedgerPage />;
      case 'accounts-payable':
        return <AccountsPayablePage />;
      case 'accounts-receivable':
        return <AccountsReceivablePage />;
      case 'cost-centre':
        return <CostCentrePage />;
      case 'financial-reports':
        return <FinancialReportsPage />;
      case 'chart-of-accounts':
        return <ChartOfAccountsPage />;
      case 'transaction-history':
        return <TransactionHistoryPage />;
      case 'academic-audit':
        return <AcademicAuditPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F5F6F7] text-[#1D2D3E]">
      <Sidebar mobileOpen={mobileNavOpen} onCloseMobile={() => setMobileNavOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar onOpenMobileNav={() => setMobileNavOpen(true)} />

        <main className="flex-1 p-4 sm:p-5 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-20 sap-tile animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-28 sap-tile animate-pulse"
                  />
                ))}
              </div>
              <div className="h-72 sap-tile animate-pulse" />
            </div>
          ) : error ? (
            <div className="bg-white border border-red-200 rounded-md p-6 max-w-lg mx-auto mt-10 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-[#BB0000] mx-auto" />
              <h2 className="font-display font-semibold text-base text-[#1D2D3E]">
                Unable to Connect to Accounting Engine
              </h2>
              <p className="text-xs text-[#556B82]">{error}</p>
              <button
                type="button"
                onClick={refreshState}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] rounded cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry Connection
              </button>
            </div>
          ) : (
            renderActivePage()
          )}
        </main>
      </div>

      <PostJournalModal
        open={quickJournalOpen}
        onClose={() => {
          setQuickJournalOpen(false);
          setEditingDraft(null);
          setAdjustmentSource(null);
          clearLastMutationError();
        }}
      />

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[60] space-y-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
          {toasts.map((t) => (
            <div
              key={t.id}
              role={t.type === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-lg border shadow-lg bg-white text-xs ${
                t.type === 'error' ? 'border-red-200' : 'border-emerald-200'
              }`}
            >
              {t.type === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-slate-900">{t.title}</div>
                {t.detail && <div className="text-slate-600 mt-0.5">{t.detail}</div>}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <FicoProvider>
      <WorkspaceShell />
    </FicoProvider>
  );
}
