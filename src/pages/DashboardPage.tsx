import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  CreditCard,
  FileSpreadsheet,
  Landmark,
  Layers,
  Percent,
  Plus,
  Receipt,
  RefreshCw,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  APvsARComparisonChart,
  CashFlowOverviewChart,
  DepartmentExpenseChart,
  ProfitLossTrendChart,
  RevenueExpenseChart,
} from '../components/Charts.tsx';
import { useFico } from '../context/FicoContext.tsx';
import { DashboardAnalytics, DateRangePreset, NavSection } from '../types/fico.ts';
import { formatDateIN, formatINR } from '../utils/format.ts';

function resolvePresetDates(preset: DateRangePreset): { from: string; to: string } {
  switch (preset) {
    case 'current-month':
      return { from: '2026-12-01', to: '2026-12-31' };
    case 'previous-month':
      return { from: '2026-11-01', to: '2026-11-30' };
    case 'current-quarter':
      return { from: '2026-10-01', to: '2026-12-31' };
    case 'current-fy':
    default:
      return { from: '2026-04-01', to: '2027-03-31' };
  }
}

const PRESET_OPTIONS: { id: DateRangePreset; label: string }[] = [
  { id: 'current-month', label: 'Current Month' },
  { id: 'previous-month', label: 'Previous Month' },
  { id: 'current-quarter', label: 'Current Quarter' },
  { id: 'current-fy', label: 'Current Financial Year' },
  { id: 'custom', label: 'Custom Date Range' },
];

interface FioriLauncherTile {
  tcode: string;
  title: string;
  subtitle: string;
  target: 'modal-fb50' | NavSection;
  icon: React.ComponentType<{ className?: string }>;
}

const FIORI_LAUNCHERS: FioriLauncherTile[] = [
  {
    tcode: 'FB50',
    title: 'Post G/L Journal',
    subtitle: 'Enter SA Document',
    target: 'modal-fb50',
    icon: Plus,
  },
  {
    tcode: 'FB60 / F-53',
    title: 'Vendor Payables',
    subtitle: 'Invoices & Outgoing',
    target: 'accounts-payable',
    icon: CreditCard,
  },
  {
    tcode: 'FB70 / F-28',
    title: 'Customer Billing',
    subtitle: 'Invoices & Receipts',
    target: 'accounts-receivable',
    icon: Receipt,
  },
  {
    tcode: 'KSB1',
    title: 'Cost Centres',
    subtitle: 'Plan vs Actual Spend',
    target: 'cost-centre',
    icon: BarChart3,
  },
  {
    tcode: 'F.01',
    title: 'Financial Statements',
    subtitle: 'Trial Balance & P&L',
    target: 'financial-reports',
    icon: FileSpreadsheet,
  },
];

export const DashboardPage: React.FC = () => {
  const {
    state,
    setActiveNav,
    activeRole,
    setQuickJournalOpen,
    canPerformAction,
    fetchDashboardAnalytics,
  } = useFico();

  const [preset, setPreset] = useState<DateRangePreset>('current-fy');
  const [customFrom, setCustomFrom] = useState('2026-04-01');
  const [customTo, setCustomTo] = useState('2026-12-31');
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [fetchingAnalytics, setFetchingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const activeRange = useMemo(() => {
    if (preset === 'custom') {
      return {
        from: customFrom <= customTo ? customFrom : customTo,
        to: customTo >= customFrom ? customTo : customFrom,
      };
    }
    return resolvePresetDates(preset);
  }, [preset, customFrom, customTo]);

  useEffect(() => {
    let active = true;
    setFetchingAnalytics(true);
    setAnalyticsError(null);
    fetchDashboardAnalytics(activeRange.from, activeRange.to).then((res) => {
      if (!active) return;
      if (res) {
        setAnalytics(res);
      } else {
        setAnalyticsError('Unable to calculate dashboard analytics for the selected date range.');
      }
      setFetchingAnalytics(false);
    });
    return () => {
      active = false;
    };
  }, [activeRange.from, activeRange.to, state?.journalEntries, fetchDashboardAnalytics, reloadTick]);

  if (!state) return null;

  const { isBalanced, totalTrialDebit } = state.computed;
  const recentDocs = state.journalEntries
    .filter((d) => d.postingDate >= activeRange.from && d.postingDate <= activeRange.to)
    .slice(0, 6);

  const kpis = analytics?.kpis;
  const canPostGL = canPerformAction('GL');

  const handleLauncherClick = (target: FioriLauncherTile['target']) => {
    if (target === 'modal-fb50') {
      setQuickJournalOpen(true);
    } else {
      setActiveNav(target);
    }
  };

  return (
    <div className="space-y-5">
      {/* SAP Fiori Dynamic Page / Smart Filter Bar */}
      <div className="sap-tile p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#556B82] flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#1D2D3E]">{state.settings.companyName}</span>
              <span aria-hidden="true">·</span>
              <span>{state.settings.fiscalYearLabel}</span>
              <span aria-hidden="true">·</span>
              <span>Accrual Basis</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  isBalanced ? 'text-[#107E3E] font-semibold' : 'text-[#BB0000] font-semibold'
                }
              >
                GL Trial Balance {isBalanced ? 'Reconciled' : 'Out of Balance'} (
                {formatINR(totalTrialDebit, false)})
              </span>
            </div>
            <p className="text-xs sm:text-sm font-medium text-[#1D2D3E] mt-1">
              Acting Role: <span className="text-[#0A6ED1] font-semibold">{activeRole}</span> ·
              Reporting Window:{' '}
              <span className="font-mono text-[#1D2D3E]">
                {formatDateIN(activeRange.from)} to {formatDateIN(activeRange.to)}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveNav('financial-reports')}
              className="px-3.5 py-1.5 text-xs font-medium text-[#1D2D3E] bg-white border border-[#BCC7D1] rounded hover:bg-[#F2F4F7] transition-colors cursor-pointer whitespace-nowrap"
            >
              Financial Statements (F.01)
            </button>
            {canPostGL && (
              <button
                type="button"
                onClick={() => setQuickJournalOpen(true)}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                New GL Journal (FB50)
              </button>
            )}
          </div>
        </div>

        {/* SAP Fiori IconTabBar Date Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="sap-tab-bar flex-1">
            {PRESET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-active={preset === opt.id}
                onClick={() => setPreset(opt.id)}
                className="sap-tab-btn"
              >
                {opt.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Calendar className="w-3.5 h-3.5 text-[#556B82]" />
              <label className="text-[#556B82]">From</label>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="px-2.5 py-1 border border-[#BCC7D1] rounded font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
              />
              <label className="text-[#556B82]">To</label>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="px-2.5 py-1 border border-[#BCC7D1] rounded font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
              />
            </div>
          )}
        </div>
      </div>

      {/* SAP Fiori Launchpad Quick-Access App Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {FIORI_LAUNCHERS.map((tile) => {
          const Icon = tile.icon;
          const disabled = tile.target === 'modal-fb50' && !canPostGL;
          return (
            <button
              key={tile.tcode}
              type="button"
              disabled={disabled}
              onClick={() => handleLauncherClick(tile.target)}
              className="sap-tile px-3.5 py-2.5 text-left flex items-center justify-between gap-2 hover:border-[#0A6ED1] hover:bg-[#F7FBFF] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer group"
            >
              <div className="min-w-0">
                <div className="font-mono text-[10px] font-semibold text-[#0A6ED1]">
                  {tile.tcode}
                </div>
                <div className="font-display font-semibold text-xs text-[#1D2D3E] truncate group-hover:text-[#0A6ED1]">
                  {tile.title}
                </div>
                <div className="text-[11px] text-[#556B82] truncate">{tile.subtitle}</div>
              </div>
              <Icon className="w-4 h-4 text-[#556B82] group-hover:text-[#0A6ED1] shrink-0" />
            </button>
          );
        })}
      </div>

      {/* 10 Dynamic Financial KPI Tiles (SAP Fiori Numeric Content Tiles) */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 transition-opacity ${
          fetchingAnalytics ? 'opacity-70' : 'opacity-100'
        }`}
      >
        {/* Row 1: Income & Profitability Metrics (Period Flow) */}
        <div className="sap-tile p-4">
          <div className="flex items-center justify-between text-xs text-[#556B82]">
            <span className="font-medium">Total Revenue</span>
            <TrendingUp className="w-4 h-4 text-[#0A6ED1]" />
          </div>
          <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-2 tabular-nums">
            {kpis ? formatINR(kpis.totalRevenue, false) : '—'}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">Period accrual revenue</div>
        </div>

        <div className="sap-tile p-4">
          <div className="flex items-center justify-between text-xs text-[#556B82]">
            <span className="font-medium">Total Expenses</span>
            <TrendingDown className="w-4 h-4 text-[#556B82]" />
          </div>
          <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-2 tabular-nums">
            {kpis ? formatINR(kpis.totalExpenses, false) : '—'}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">Direct + operating costs</div>
        </div>

        <div className="sap-tile p-4">
          <div className="flex items-center justify-between text-xs text-[#556B82]">
            <span className="font-medium">Gross Profit</span>
            <Layers className="w-4 h-4 text-[#0A6ED1]" />
          </div>
          <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-2 tabular-nums">
            {kpis ? formatINR(kpis.grossProfit, false) : '—'}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">Revenue minus direct COGS</div>
        </div>

        <div className="sap-tile p-4">
          <div className="flex items-center justify-between text-xs text-[#556B82]">
            <span className="font-medium">Net Profit</span>
            <TrendingUp
              className={`w-4 h-4 ${
                (kpis?.netProfit ?? 0) >= 0 ? 'text-[#107E3E]' : 'text-[#BB0000]'
              }`}
            />
          </div>
          <div
            className={`font-mono font-semibold text-lg mt-2 tabular-nums ${
              (kpis?.netProfit ?? 0) >= 0 ? 'text-[#107E3E]' : 'text-[#BB0000]'
            }`}
          >
            {kpis ? formatINR(kpis.netProfit, false) : '—'}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">Bottom-line period earnings</div>
        </div>

        <div className="sap-tile p-4">
          <div className="flex items-center justify-between text-xs text-[#556B82]">
            <span className="font-medium">Profit Margin</span>
            <Percent className="w-4 h-4 text-[#0A6ED1]" />
          </div>
          <div
            className={`font-mono font-semibold text-lg mt-2 tabular-nums ${
              (kpis?.profitMarginPct ?? 0) >= 0 ? 'text-[#1D2D3E]' : 'text-[#BB0000]'
            }`}
          >
            {kpis ? `${kpis.profitMarginPct.toFixed(1)}%` : '—'}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">Net Profit / Revenue</div>
        </div>

        {/* Row 2: Balance Sheet & Working Capital Metrics (As of end date) */}
        <button
          type="button"
          onClick={() => setActiveNav('chart-of-accounts')}
          className="text-left sap-tile p-4 hover:border-[#0A6ED1] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[#556B82]">
            <span className="font-medium">Cash &amp; Bank Balance</span>
            <Landmark className="w-4 h-4 text-[#0A6ED1]" />
          </div>
          <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-2 tabular-nums">
            {kpis ? formatINR(kpis.cashAndBankBalance, false) : '—'}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">Cash + HDFC + ICICI as of end</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('accounts-receivable')}
          className="text-left sap-tile p-4 hover:border-[#0A6ED1] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[#556B82]">
            <span className="font-medium">Accounts Receivable</span>
            <Receipt className="w-4 h-4 text-[#0A6ED1]" />
          </div>
          <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-2 tabular-nums">
            {kpis ? formatINR(kpis.accountsReceivable, false) : '—'}
          </div>
          <div className="text-[11px] text-[#DF6E0C] font-medium mt-1 tabular-nums">
            {kpis && kpis.overdueReceivables > 0
              ? `Overdue: ${formatINR(kpis.overdueReceivables, false)}`
              : 'GL 120000 Control'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('accounts-payable')}
          className="text-left sap-tile p-4 hover:border-[#0A6ED1] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[#556B82]">
            <span className="font-medium">Accounts Payable</span>
            <CreditCard className="w-4 h-4 text-[#0A6ED1]" />
          </div>
          <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-2 tabular-nums">
            {kpis ? formatINR(kpis.accountsPayable, false) : '—'}
          </div>
          <div className="text-[11px] text-[#BB0000] font-medium mt-1 tabular-nums">
            {kpis && kpis.overduePayables > 0
              ? `Overdue: ${formatINR(kpis.overduePayables, false)}`
              : 'GL 210000 Control'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('financial-reports')}
          className="text-left sap-tile p-4 hover:border-[#0A6ED1] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[#556B82]">
            <span className="font-medium">Total Assets</span>
            <Scale className="w-4 h-4 text-[#0A6ED1]" />
          </div>
          <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-2 tabular-nums">
            {kpis ? formatINR(kpis.totalAssets, false) : '—'}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">Net of Acc. Depreciation</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('financial-reports')}
          className="text-left sap-tile p-4 hover:border-[#0A6ED1] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[#556B82]">
            <span className="font-medium">Total Liabilities</span>
            <Scale className="w-4 h-4 text-[#556B82]" />
          </div>
          <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-2 tabular-nums">
            {kpis ? formatINR(kpis.totalLiabilities, false) : '—'}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">Current &amp; Term Obligations</div>
        </button>
      </div>

      {analyticsError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#BB0000]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#BB0000] shrink-0" />
            <span>{analyticsError}</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadTick((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-[#BB0000] bg-white border border-red-200 rounded hover:bg-red-100 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {!analytics && fetchingAnalytics && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-6 h-72 sap-tile animate-pulse" />
          <div className="xl:col-span-6 h-72 sap-tile animate-pulse" />
          <div className="xl:col-span-6 h-64 sap-tile animate-pulse" />
          <div className="xl:col-span-6 h-64 sap-tile animate-pulse" />
        </div>
      )}

      {/* Visualizations Row 1: Revenue vs Expenses + Profit & Loss Trend */}
      {analytics && (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-6 sap-tile p-5">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#EAEEF2]">
                <div>
                  <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                    Monthly Revenue vs Expenses
                  </h2>
                  <p className="text-xs text-[#556B82] mt-0.5">
                    Accrual performance for {formatDateIN(analytics.fromDate)} –{' '}
                    {formatDateIN(analytics.toDate)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav('financial-reports')}
                  className="text-xs font-semibold text-[#0A6ED1] hover:underline cursor-pointer"
                >
                  P&amp;L Report (F.01)
                </button>
              </div>
              <RevenueExpenseChart data={analytics.timeSeries} />
            </div>

            <div className="xl:col-span-6 sap-tile p-5">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#EAEEF2]">
                <div>
                  <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                    Profit &amp; Loss Trend (Gross vs Net Profit)
                  </h2>
                  <p className="text-xs text-[#556B82] mt-0.5">
                    Margin trajectory across active buckets in selected date range
                  </p>
                </div>
              </div>
              <ProfitLossTrendChart data={analytics.timeSeries} />
            </div>
          </div>

          {/* Visualizations Row 2: AP vs AR + Expense Distribution by Department */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-6 sap-tile p-5">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#EAEEF2]">
                <div>
                  <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                    Accounts Payable vs Accounts Receivable
                  </h2>
                  <p className="text-xs text-[#556B82] mt-0.5">
                    Open control balances as of {formatDateIN(analytics.toDate)} &amp; period billing
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setActiveNav('accounts-receivable')}
                    className="text-[#0A6ED1] hover:underline cursor-pointer"
                  >
                    AR (F-28)
                  </button>
                  <span className="text-[#D9E0E6]">|</span>
                  <button
                    type="button"
                    onClick={() => setActiveNav('accounts-payable')}
                    className="text-[#0A6ED1] hover:underline cursor-pointer"
                  >
                    AP (F-53)
                  </button>
                </div>
              </div>
              <APvsARComparisonChart
                apVsAr={analytics.apVsAr}
                onNavigateAP={() => setActiveNav('accounts-payable')}
                onNavigateAR={() => setActiveNav('accounts-receivable')}
              />
            </div>

            <div className="xl:col-span-6 sap-tile p-5">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#EAEEF2]">
                <div>
                  <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                    Expense Distribution by Department
                  </h2>
                  <p className="text-xs text-[#556B82] mt-0.5">
                    Cost Centre allocation of Expenses (5xxxxx) within selected dates
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav('cost-centre')}
                  className="text-xs font-semibold text-[#0A6ED1] hover:underline cursor-pointer"
                >
                  Cost Centres (KSB1)
                </button>
              </div>
              <DepartmentExpenseChart data={analytics.departmentExpenses} />
            </div>
          </div>

          {/* Visualization Row 3: Cash Flow Overview */}
          <div className="sap-tile p-5">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#EAEEF2]">
              <div>
                <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                  Cash Flow Overview (Cash &amp; Bank Accounts)
                </h2>
                <p className="text-xs text-[#556B82] mt-0.5">
                  Opening cash bridge, operating inflows, outflows, and closing liquidity for{' '}
                  {formatDateIN(analytics.fromDate)} – {formatDateIN(analytics.toDate)}
                </p>
              </div>
            </div>
            <CashFlowOverviewChart
              data={analytics.timeSeries}
              summary={analytics.cashFlowSummary}
            />
          </div>
        </>
      )}

      {/* Period General Ledger Documents (SAP ALV Grid) */}
      <div className="sap-tile overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#D9E0E6] flex items-center justify-between bg-[#F7F9FB]">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#0A6ED1]" />
            <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
              General Ledger Documents in Selected Range (FBL3N)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('general-ledger')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A6ED1] hover:underline cursor-pointer"
          >
            Open General Ledger <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="sap-alv-table">
            <thead>
              <tr>
                <th className="text-left px-5 py-2.5">Doc No.</th>
                <th className="text-left px-4 py-2.5">Type</th>
                <th className="text-left px-4 py-2.5">Posting Date</th>
                <th className="text-left px-4 py-2.5">Reference</th>
                <th className="text-left px-4 py-2.5">Header Text</th>
                <th className="text-right px-5 py-2.5">Doc Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {recentDocs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-[#556B82]">
                    No General Ledger documents posted between {formatDateIN(activeRange.from)} and{' '}
                    {formatDateIN(activeRange.to)}.
                  </td>
                </tr>
              ) : (
                recentDocs.map((doc) => {
                  const totalAmt = doc.lines.reduce((s, l) => s + l.debit, 0);
                  return (
                    <tr
                      key={doc.id}
                      onClick={() => setActiveNav('general-ledger')}
                      className="cursor-pointer"
                    >
                      <td className="px-5 py-2.5 font-mono font-semibold text-[#0A6ED1]">
                        {doc.documentNumber}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[#354A5F]">{doc.documentType}</td>
                      <td className="px-4 py-2.5 font-mono text-[#556B82]">
                        {formatDateIN(doc.postingDate)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[#354A5F]">{doc.reference}</td>
                      <td className="px-4 py-2.5 text-[#1D2D3E] max-w-xs truncate">
                        {doc.headerText}
                      </td>
                      <td className="px-5 py-2.5 font-mono font-semibold text-right text-[#1D2D3E] tabular-nums">
                        {formatINR(totalAmt)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
