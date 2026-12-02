import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  Info,
  Printer,
  RefreshCw,
  Search,
  TrendingUp,
} from 'lucide-react';
import { useFico } from '../context/FicoContext.tsx';
import { AccountType, FinancialReportsResponse } from '../types/fico.ts';
import { formatDateIN, formatINR, round2, todayISO } from '../utils/format.ts';

type ReportTab =
  | 'trial-balance'
  | 'profit-loss'
  | 'ap-ageing'
  | 'ar-ageing'
  | 'cost-centre'
  | 'balance-sheet';

type PeriodMode = 'monthly' | 'quarterly' | 'fy' | 'custom';

const FISCAL_MONTHS = [
  { key: '2026-04', label: 'April 2026 (P01)', from: '2026-04-01', to: '2026-04-30' },
  { key: '2026-05', label: 'May 2026 (P02)', from: '2026-05-01', to: '2026-05-31' },
  { key: '2026-06', label: 'June 2026 (P03)', from: '2026-06-01', to: '2026-06-30' },
  { key: '2026-07', label: 'July 2026 (P04)', from: '2026-07-01', to: '2026-07-31' },
  { key: '2026-08', label: 'August 2026 (P05)', from: '2026-08-01', to: '2026-08-31' },
  { key: '2026-09', label: 'September 2026 (P06)', from: '2026-09-01', to: '2026-09-30' },
  { key: '2026-10', label: 'October 2026 (P07)', from: '2026-10-01', to: '2026-10-31' },
  { key: '2026-11', label: 'November 2026 (P08)', from: '2026-11-01', to: '2026-11-30' },
  { key: '2026-12', label: 'December 2026 (P09)', from: '2026-12-01', to: '2026-12-31' },
  { key: '2027-01', label: 'January 2027 (P10)', from: '2027-01-01', to: '2027-01-31' },
  { key: '2027-02', label: 'February 2027 (P11)', from: '2027-02-01', to: '2027-02-28' },
  { key: '2027-03', label: 'March 2027 (P12)', from: '2027-03-01', to: '2027-03-31' },
];

const FISCAL_QUARTERS = [
  { key: 'Q1', label: 'Q1 FY26-27 (Apr – Jun 2026)', from: '2026-04-01', to: '2026-06-30' },
  { key: 'Q2', label: 'Q2 FY26-27 (Jul – Sep 2026)', from: '2026-07-01', to: '2026-09-30' },
  { key: 'Q3', label: 'Q3 FY26-27 (Oct – Dec 2026)', from: '2026-10-01', to: '2026-12-31' },
  { key: 'Q4', label: 'Q4 FY26-27 (Jan – Mar 2027)', from: '2027-01-01', to: '2027-03-31' },
];

export const FinancialReportsPage: React.FC = () => {
  const { state, fetchFinancialReports } = useFico();

  const [activeTab, setActiveTab] = useState<ReportTab>('trial-balance');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('fy');
  const [selectedMonth, setSelectedMonth] = useState('2026-12');
  const [selectedQuarter, setSelectedQuarter] = useState('Q3');
  const [customFrom, setCustomFrom] = useState('2026-04-01');
  const [customTo, setCustomTo] = useState('2026-12-31');
  const [ageingAsOfDate, setAgeingAsOfDate] = useState(todayISO());

  const [reportData, setReportData] = useState<FinancialReportsResponse | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Filters per report
  const [tbSearch, setTbSearch] = useState('');
  const [tbTypeFilter, setTbTypeFilter] = useState<'ALL' | AccountType>('ALL');
  const [tbAccountFilter, setTbAccountFilter] = useState<string>('ALL');
  const [tbShowZero, setTbShowZero] = useState(false);

  const [pnlSearch, setPnlSearch] = useState('');

  const [ageingSearch, setAgeingSearch] = useState('');
  const [ageingBucketFilter, setAgeingBucketFilter] = useState<'ALL' | '0-30' | '31-60' | '61-90' | '90+'>('ALL');
  const [ageingOverdueOnly, setAgeingOverdueOnly] = useState(false);

  const [coSearch, setCoSearch] = useState('');
  const [coDeptFilter, setCoDeptFilter] = useState('ALL');
  const [coShowBreakdown, setCoShowBreakdown] = useState(true);

  const activeRange = useMemo(() => {
    if (periodMode === 'monthly') {
      const m = FISCAL_MONTHS.find((x) => x.key === selectedMonth) || FISCAL_MONTHS[8];
      return { from: m.from, to: m.to, label: m.label };
    }
    if (periodMode === 'quarterly') {
      const q = FISCAL_QUARTERS.find((x) => x.key === selectedQuarter) || FISCAL_QUARTERS[2];
      return { from: q.from, to: q.to, label: q.label };
    }
    if (periodMode === 'custom') {
      return {
        from: customFrom,
        to: customTo,
        label: `Custom Range (${formatDateIN(customFrom)} – ${formatDateIN(customTo)})`,
      };
    }
    return {
      from: '2026-04-01',
      to: '2027-03-31',
      label: 'Financial Year 2026-27 (Apr 2026 – Mar 2027)',
    };
  }, [periodMode, selectedMonth, selectedQuarter, customFrom, customTo]);

  useEffect(() => {
    let active = true;
    setLoadingReport(true);
    setReportError(null);
    const asOfParam =
      activeTab === 'ap-ageing' || activeTab === 'ar-ageing' ? ageingAsOfDate : undefined;
    fetchFinancialReports(activeRange.from, activeRange.to, asOfParam).then((res) => {
      if (!active) return;
      if (res) {
        setReportData(res);
      } else {
        setReportError('Failed to calculate financial statements from the General Ledger.');
      }
      setLoadingReport(false);
    });
    return () => {
      active = false;
    };
  }, [
    activeRange.from,
    activeRange.to,
    ageingAsOfDate,
    activeTab,
    state,
    fetchFinancialReports,
    reloadTick,
  ]);

  const filteredTrialBalanceRows = useMemo(() => {
    if (!reportData) return [];
    const q = tbSearch.trim().toLowerCase();
    return reportData.trialBalance.rows.filter((r) => {
      if (tbTypeFilter !== 'ALL' && r.account.type !== tbTypeFilter) return false;
      if (tbAccountFilter !== 'ALL' && r.account.code !== tbAccountFilter) return false;
      const hasMovement =
        r.openingDebit > 0 ||
        r.openingCredit > 0 ||
        r.periodDebit > 0 ||
        r.periodCredit > 0 ||
        r.closingDebit > 0 ||
        r.closingCredit > 0;
      if (!tbShowZero && !hasMovement) return false;
      if (!q) return true;
      return (
        r.account.code.toLowerCase().includes(q) ||
        r.account.name.toLowerCase().includes(q) ||
        r.account.category.toLowerCase().includes(q)
      );
    });
  }, [reportData, tbSearch, tbTypeFilter, tbAccountFilter, tbShowZero]);

  const filteredTrialTotals = useMemo(() => {
    return filteredTrialBalanceRows.reduce(
      (acc, r) => ({
        openingDebit: round2(acc.openingDebit + r.openingDebit),
        openingCredit: round2(acc.openingCredit + r.openingCredit),
        periodDebit: round2(acc.periodDebit + r.periodDebit),
        periodCredit: round2(acc.periodCredit + r.periodCredit),
        closingDebit: round2(acc.closingDebit + r.closingDebit),
        closingCredit: round2(acc.closingCredit + r.closingCredit),
      }),
      {
        openingDebit: 0,
        openingCredit: 0,
        periodDebit: 0,
        periodCredit: 0,
        closingDebit: 0,
        closingCredit: 0,
      }
    );
  }, [filteredTrialBalanceRows]);

  const currentAgeing = useMemo(() => {
    if (!reportData) return null;
    return activeTab === 'ap-ageing' ? reportData.apAgeing : reportData.arAgeing;
  }, [reportData, activeTab]);

  const filteredAgeingInvoices = useMemo(() => {
    if (!currentAgeing) return [];
    const q = ageingSearch.trim().toLowerCase();
    return currentAgeing.invoices.filter((inv) => {
      if (ageingBucketFilter !== 'ALL' && inv.ageBucket !== ageingBucketFilter) return false;
      if (ageingOverdueOnly && !inv.isOverdue) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.entityName.toLowerCase().includes(q) ||
        inv.entityId.toLowerCase().includes(q)
      );
    });
  }, [currentAgeing, ageingSearch, ageingBucketFilter, ageingOverdueOnly]);

  const filteredAgeingEntities = useMemo(() => {
    if (!currentAgeing) return [];
    const q = ageingSearch.trim().toLowerCase();
    return currentAgeing.byEntity.filter((row) => {
      if (ageingOverdueOnly && row.overdueAmount <= 0) return false;
      if (!q) return true;
      return (
        row.entityName.toLowerCase().includes(q) ||
        row.entityId.toLowerCase().includes(q)
      );
    });
  }, [currentAgeing, ageingSearch, ageingOverdueOnly]);

  const filteredCoDepartments = useMemo(() => {
    if (!reportData) return [];
    const q = coSearch.trim().toLowerCase();
    return reportData.costCentreBudgetReport.departments.filter((dept) => {
      if (coDeptFilter !== 'ALL' && dept.department !== coDeptFilter) return false;
      if (!q) return true;
      return (
        dept.department.toLowerCase().includes(q) ||
        dept.costCentres.some(
          (cc) => cc.id.toLowerCase().includes(q) || cc.name.toLowerCase().includes(q)
        )
      );
    });
  }, [reportData, coSearch, coDeptFilter]);

  if (!state) return null;

  if (!reportData) {
    if (reportError) {
      return (
        <div
          role="alert"
          className="sap-tile border-[#F5B8B8] p-6 max-w-lg mx-auto mt-6 text-center space-y-3 text-xs"
        >
          <AlertCircle className="w-7 h-7 text-[#BB0000] mx-auto" />
          <div className="font-display font-semibold text-sm text-[#1D2D3E]">
            Unable to Load Financial Reports
          </div>
          <p className="text-[#556B82]">{reportError}</p>
          <button
            type="button"
            onClick={() => setReloadTick((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0A6ED1] hover:bg-[#085CAF] rounded cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry Report Calculation
          </button>
        </div>
      );
    }
    return (
      <div className="space-y-4">
        <div className="h-24 sap-tile animate-pulse" />
        <div className="h-80 sap-tile animate-pulse" />
      </div>
    );
  }

  const { profitAndLoss, apAgeing, arAgeing, costCentreBudgetReport, balanceSheet, observations } =
    reportData;

  const exportCSV = () => {
    let csv = '';
    const suffix = `${reportData.fromDate}_to_${reportData.toDate}`;

    if (activeTab === 'trial-balance') {
      csv =
        'Account Code,Account Name,Account Category,Opening Debit (INR),Opening Credit (INR),Period Debit (INR),Period Credit (INR),Closing Debit (INR),Closing Credit (INR)\n';
      for (const row of filteredTrialBalanceRows) {
        csv += `"${row.account.code}","${row.account.name.replace(/"/g, '""')}","${
          row.account.type
        }",${row.openingDebit.toFixed(2)},${row.openingCredit.toFixed(2)},${row.periodDebit.toFixed(
          2
        )},${row.periodCredit.toFixed(2)},${row.closingDebit.toFixed(2)},${row.closingCredit.toFixed(
          2
        )}\n`;
      }
      csv += `,"TOTAL","",${filteredTrialTotals.openingDebit.toFixed(
        2
      )},${filteredTrialTotals.openingCredit.toFixed(2)},${filteredTrialTotals.periodDebit.toFixed(
        2
      )},${filteredTrialTotals.periodCredit.toFixed(2)},${filteredTrialTotals.closingDebit.toFixed(
        2
      )},${filteredTrialTotals.closingCredit.toFixed(2)}\n`;
    } else if (activeTab === 'profit-loss') {
      csv = 'Section,Account Code,Account Name,Amount (INR),% of Total Income\n';
      for (const l of profitAndLoss.revenueLines) {
        csv += `Revenue,"${l.account.code}","${l.account.name}",${l.amount.toFixed(
          2
        )},${l.pctOfRevenue.toFixed(2)}%\n`;
      }
      csv += `Total Revenue,,,${profitAndLoss.totalRevenue.toFixed(2)},\n`;
      for (const l of profitAndLoss.costOfSalesLines) {
        csv += `Cost of Sales,"${l.account.code}","${l.account.name}",${l.amount.toFixed(
          2
        )},${l.pctOfRevenue.toFixed(2)}%\n`;
      }
      csv += `Gross Profit,,,${profitAndLoss.grossProfit.toFixed(
        2
      )},${profitAndLoss.grossMarginPct.toFixed(2)}%\n`;
      for (const l of profitAndLoss.operatingExpenseLines) {
        csv += `Operating Expenses,"${l.account.code}","${l.account.name}",${l.amount.toFixed(
          2
        )},${l.pctOfRevenue.toFixed(2)}%\n`;
      }
      csv += `Operating Profit,,,${profitAndLoss.operatingProfit.toFixed(
        2
      )},${profitAndLoss.operatingMarginPct.toFixed(2)}%\n`;
      for (const l of profitAndLoss.otherIncomeLines) {
        csv += `Other Income,"${l.account.code}","${l.account.name}",${l.amount.toFixed(
          2
        )},${l.pctOfRevenue.toFixed(2)}%\n`;
      }
      for (const l of profitAndLoss.otherExpenseLines) {
        csv += `Other Expenses,"${l.account.code}","${l.account.name}",${l.amount.toFixed(
          2
        )},${l.pctOfRevenue.toFixed(2)}%\n`;
      }
      csv += `Net Profit Before Tax,,,${profitAndLoss.netProfitBeforeTax.toFixed(
        2
      )},${profitAndLoss.netMarginPct.toFixed(2)}%\n`;
    } else if (activeTab === 'ap-ageing' || activeTab === 'ar-ageing') {
      const entityLabel = activeTab === 'ap-ageing' ? 'Vendor' : 'Customer';
      csv = `${entityLabel} ID,${entityLabel} Name,Invoice No.,Invoice Date,Due Date,Age (Days),Bucket,Total (INR),Settled (INR),Outstanding (INR),Overdue Status\n`;
      for (const inv of filteredAgeingInvoices) {
        csv += `"${inv.entityId}","${inv.entityName.replace(/"/g, '""')}","${
          inv.invoiceNumber
        }","${formatDateIN(inv.invoiceDate)}","${formatDateIN(inv.dueDate)}",${inv.ageDays},"${
          inv.ageBucket
        } days",${inv.totalAmount.toFixed(2)},${inv.settledAmount.toFixed(
          2
        )},${inv.outstandingAmount.toFixed(2)},"${
          inv.isOverdue ? `Overdue (${inv.daysPastDue}d)` : 'Current'
        }"\n`;
      }
    } else if (activeTab === 'cost-centre') {
      csv =
        'Department,Cost Centre ID,Cost Centre Name,Budget (INR),Actual Expenses (INR),Remaining Budget (INR),Variance (INR),Utilization (%)\n';
      for (const d of filteredCoDepartments) {
        csv += `"${d.department}","ALL","${d.department} Summary",${d.budget.toFixed(
          2
        )},${d.actualExpenses.toFixed(2)},${d.remainingBudget.toFixed(2)},${d.variance.toFixed(
          2
        )},${d.utilizationPct.toFixed(2)}\n`;
        for (const cc of d.costCentres) {
          csv += `"${d.department}","${cc.id}","${cc.name.replace(/"/g, '""')}",${cc.budget.toFixed(
            2
          )},${cc.actualExpenses.toFixed(2)},${cc.remainingBudget.toFixed(2)},${cc.variance.toFixed(
            2
          )},${cc.utilizationPct.toFixed(2)}\n`;
        }
      }
    } else {
      csv = 'Section,GL Code,Account Name,Balance (INR)\n';
      for (const a of balanceSheet.assetLines) {
        csv += `Assets,"${a.account.code}","${a.account.name}",${a.signedBalance.toFixed(2)}\n`;
      }
      for (const l of balanceSheet.liabilityLines) {
        csv += `Liabilities,"${l.account.code}","${l.account.name}",${(-l.signedBalance).toFixed(2)}\n`;
      }
      for (const eq of balanceSheet.equityLines) {
        csv += `Equity,"${eq.account.code}","${eq.account.name}",${(-eq.signedBalance).toFixed(2)}\n`;
      }
      csv += `Equity,,"Current Period Net Profit",${balanceSheet.retainedCurrentProfit.toFixed(2)}\n`;
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Orane_${state.settings.companyCode}_${activeTab}_${suffix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const matchPnlSearch = (code: string, name: string) => {
    const q = pnlSearch.trim().toLowerCase();
    if (!q) return true;
    return code.toLowerCase().includes(q) || name.toLowerCase().includes(q);
  };

  const isGlobalTBFiltered =
    tbSearch.trim() !== '' || tbTypeFilter !== 'ALL' || tbAccountFilter !== 'ALL';

  return (
    <div className="space-y-5">
      {/* Report Navigation & Period Filter Controls */}
      <div className="sap-tile overflow-hidden no-print">
        <div className="px-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#D9E0E6]">
          <div className="sap-tab-bar border-b-0 flex-1 overflow-x-auto">
            {(
              [
                ['trial-balance', 'Trial Balance (F.08)'],
                ['profit-loss', 'Profit & Loss (F.01)'],
                ['ap-ageing', 'AP Ageing (S_ALR_87012085)'],
                ['ar-ageing', 'AR Ageing (S_ALR_87012178)'],
                ['cost-centre', 'Cost Centre Budget (KSB1)'],
                ['balance-sheet', 'Balance Sheet (F.01)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                data-active={activeTab === key}
                onClick={() => setActiveTab(key)}
                className="sap-tab-btn"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 py-2">
            <button
              type="button"
              onClick={exportCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D2D3E] bg-white border border-[#B8C4D0] rounded hover:bg-[#F5F6F7] cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#085CAF] rounded cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" /> Print Report
            </button>
          </div>
        </div>

        {/* Dynamic Period & Date Filter Row */}
        <div className="px-4 py-3 bg-[#F7F9FB] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-[#556B82]">Reporting Period:</span>
            <div className="inline-flex items-center border border-[#D9E0E6] bg-white rounded overflow-hidden">
              {(
                [
                  ['monthly', 'Monthly'],
                  ['quarterly', 'Quarterly'],
                  ['fy', 'Financial Year'],
                  ['custom', 'Custom Date Range'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPeriodMode(mode)}
                  className={`px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap border-r last:border-r-0 border-[#D9E0E6] ${
                    periodMode === mode
                      ? 'bg-[#EBF5FF] text-[#0A6ED1]'
                      : 'text-[#556B82] hover:bg-[#F5F6F7] hover:text-[#1D2D3E]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {periodMode === 'monthly' && (
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="Select Monthly Period"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
              >
                {FISCAL_MONTHS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            )}

            {periodMode === 'quarterly' && (
              <select
                value={selectedQuarter}
                onChange={(e) => setSelectedQuarter(e.target.value)}
                aria-label="Select Quarterly Period"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
              >
                {FISCAL_QUARTERS.map((q) => (
                  <option key={q.key} value={q.key}>
                    {q.label}
                  </option>
                ))}
              </select>
            )}

            {periodMode === 'custom' && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md font-mono"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md font-mono"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {(activeTab === 'ap-ageing' || activeTab === 'ar-ageing') && (
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-600">Ageing As-Of Date:</span>
                <input
                  type="date"
                  value={ageingAsOfDate}
                  onChange={(e) => setAgeingAsOfDate(e.target.value)}
                  className="px-2.5 py-1 text-xs border border-slate-200 rounded-md font-mono"
                />
              </div>
            )}
            <span className="font-mono text-[11px] text-slate-500">
              {loadingReport
                ? 'Refreshing...'
                : `${formatDateIN(reportData.fromDate)} – ${formatDateIN(reportData.toDate)}`}
            </span>
          </div>
        </div>
      </div>

      {/* MANAGEMENT DECISION SUPPORT (Automated Insights Calculated from Live GL & Subledgers) */}
      <div className="sap-tile overflow-hidden">
        <div className="px-5 py-3 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
              Management Decision Support — Automated Financial Observations
            </h2>
            <p className="text-[11px] text-[#556B82] mt-0.5">
              Calculated automatically from General Ledger, AP/AR subledgers, and Cost Centre actuals ({activeRange.label})
            </p>
          </div>
          <span className="text-[11px] font-mono text-[#556B82]">
            {observations.length} Active Observations
          </span>
        </div>

        <div className="divide-y divide-[#EAEEF2]">
          {observations.map((obs) => (
            <div
              key={obs.id}
              className="px-5 py-3 flex flex-wrap items-start justify-between gap-3 hover:bg-[#EBF5FF]/60 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="mt-0.5 shrink-0">
                  {obs.severity === 'critical' || obs.severity === 'warning' ? (
                    <AlertTriangle
                      className={`w-4 h-4 ${
                        obs.severity === 'critical' ? 'text-[#BB0000]' : 'text-[#DF6E0C]'
                      }`}
                    />
                  ) : obs.severity === 'positive' ? (
                    <CheckCircle2 className="w-4 h-4 text-[#107E3E]" />
                  ) : (
                    <Info className="w-4 h-4 text-[#0A6ED1]" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        obs.severity === 'critical'
                          ? 'text-[#BB0000]'
                          : obs.severity === 'warning'
                            ? 'text-[#DF6E0C]'
                            : obs.severity === 'positive'
                              ? 'text-[#107E3E]'
                              : 'text-[#1D2D3E]'
                      }`}
                    >
                      {obs.title}
                    </span>
                    <span className="text-[#D9E0E6]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[11px] font-medium text-[#556B82]">{obs.category}</span>
                  </div>
                  <p className="text-xs text-[#556B82] mt-0.5 leading-relaxed">{obs.detail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab(obs.targetReport)}
                className="text-[11px] font-semibold text-[#0A6ED1] hover:underline whitespace-nowrap shrink-0 cursor-pointer no-print"
              >
                Inspect Report →
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* ======================================================================== */}
      {/* REPORT 1: DYNAMIC TRIAL BALANCE                                          */}
      {/* ======================================================================== */}
      {activeTab === 'trial-balance' && (
        <div className="sap-tile overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold text-sm sm:text-base text-[#1D2D3E]">
                General Ledger Trial Balance (F.08) — {state.settings.companyName}
              </h2>
              <p className="text-xs text-[#556B82] mt-0.5">
                Company Code {state.settings.companyCode} · Period: {formatDateIN(reportData.fromDate)} to{' '}
                {formatDateIN(reportData.toDate)} · Currency: INR (₹) · Accrual Basis
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold">
              {reportData.trialBalance.isOpeningBalanced &&
              reportData.trialBalance.isPeriodBalanced &&
              reportData.trialBalance.isClosingBalanced ? (
                <span className="inline-flex items-center gap-1.5 text-[#107E3E]">
                  <CheckCircle2 className="w-4 h-4" />
                  Opening, Period &amp; Closing Debits Equal Credits
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[#BB0000]">
                  <AlertTriangle className="w-4 h-4" />
                  Balance Variance Detected
                </span>
              )}
            </div>
          </div>

          {/* Account-Wise Filter Bar */}
          <div className="px-5 py-3 bg-white border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[200px] max-w-xs flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search account code or name..."
                  value={tbSearch}
                  onChange={(e) => setTbSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
                />
              </div>

              <select
                value={tbTypeFilter}
                onChange={(e) => setTbTypeFilter(e.target.value as 'ALL' | AccountType)}
                aria-label="Filter Trial Balance by Category"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
              >
                <option value="ALL">All Categories</option>
                <option value="Assets">Assets</option>
                <option value="Liabilities">Liabilities</option>
                <option value="Equity">Equity</option>
                <option value="Revenue">Revenue</option>
                <option value="Expenses">Expenses</option>
              </select>

              <select
                value={tbAccountFilter}
                onChange={(e) => setTbAccountFilter(e.target.value)}
                aria-label="Filter Specific GL Account"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white max-w-[230px]"
              >
                <option value="ALL">All GL Accounts</option>
                {state.accounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} · {a.name}
                  </option>
                ))}
              </select>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={tbShowZero}
                onChange={(e) => setTbShowZero(e.target.checked)}
                className="rounded border-slate-300"
              />
              Include zero-balance accounts
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="sap-alv-table">
              <thead>
                <tr>
                  <th className="text-left">Account Code</th>
                  <th className="text-left">Account Name</th>
                  <th className="text-right">Opening Debit (₹)</th>
                  <th className="text-right">Opening Credit (₹)</th>
                  <th className="text-right">Period Debit (₹)</th>
                  <th className="text-right">Period Credit (₹)</th>
                  <th className="text-right">Closing Debit (₹)</th>
                  <th className="text-right">Closing Credit (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTrialBalanceRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-10 text-center text-slate-500">
                      No GL accounts match the selected filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredTrialBalanceRows.map((row) => (
                    <tr key={row.account.code} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#0A6ED1]">
                        {row.account.code}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-900">{row.account.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {row.account.type} · {row.account.category}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-slate-600 tabular-nums">
                        {row.openingDebit > 0 ? formatINR(row.openingDebit) : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-slate-600 tabular-nums">
                        {row.openingCredit > 0 ? formatINR(row.openingCredit) : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-slate-700 tabular-nums">
                        {row.periodDebit > 0 ? formatINR(row.periodDebit) : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-slate-700 tabular-nums">
                        {row.periodCredit > 0 ? formatINR(row.periodCredit) : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-right text-slate-900 tabular-nums">
                        {row.closingDebit > 0 ? formatINR(row.closingDebit) : '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-right text-slate-900 tabular-nums">
                        {row.closingCredit > 0 ? formatINR(row.closingCredit) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-semibold text-xs text-slate-900">
                <tr>
                  <td colSpan={2} className="px-4 py-3">
                    {isGlobalTBFiltered ? 'Filtered Subtotal' : 'Grand Total (All GL Accounts)'}
                  </td>
                  <td className="px-3 py-3 font-mono text-right tabular-nums">
                    {formatINR(filteredTrialTotals.openingDebit)}
                  </td>
                  <td className="px-3 py-3 font-mono text-right tabular-nums">
                    {formatINR(filteredTrialTotals.openingCredit)}
                  </td>
                  <td className="px-3 py-3 font-mono text-right tabular-nums">
                    {formatINR(filteredTrialTotals.periodDebit)}
                  </td>
                  <td className="px-3 py-3 font-mono text-right tabular-nums">
                    {formatINR(filteredTrialTotals.periodCredit)}
                  </td>
                  <td className="px-3 py-3 font-mono text-right tabular-nums">
                    {formatINR(filteredTrialTotals.closingDebit)}
                  </td>
                  <td className="px-4 py-3 font-mono text-right tabular-nums">
                    {formatINR(filteredTrialTotals.closingCredit)}
                  </td>
                </tr>
                {!isGlobalTBFiltered && (
                  <tr className="text-[11px] bg-white border-t border-slate-200 text-emerald-700">
                    <td colSpan={2} className="px-4 py-2 font-medium">
                      Double-Entry Verification (Dr − Cr)
                    </td>
                    <td colSpan={2} className="px-3 py-2 font-mono text-center tabular-nums">
                      Opening Diff:{' '}
                      {formatINR(
                        reportData.trialBalance.totals.openingDebit -
                          reportData.trialBalance.totals.openingCredit
                      )}
                    </td>
                    <td colSpan={2} className="px-3 py-2 font-mono text-center tabular-nums">
                      Period Diff:{' '}
                      {formatINR(
                        reportData.trialBalance.totals.periodDebit -
                          reportData.trialBalance.totals.periodCredit
                      )}
                    </td>
                    <td colSpan={2} className="px-4 py-2 font-mono text-center tabular-nums">
                      Closing Diff:{' '}
                      {formatINR(
                        reportData.trialBalance.totals.closingDebit -
                          reportData.trialBalance.totals.closingCredit
                      )}
                    </td>
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ======================================================================== */}
      {/* REPORT 2: PROFIT AND LOSS STATEMENT                                      */}
      {/* ======================================================================== */}
      {activeTab === 'profit-loss' && (
        <div className="space-y-4">
          {/* Margin Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="sap-tile p-4">
              <div className="text-xs font-medium text-[#556B82]">Operating Revenue</div>
              <div className="font-mono font-semibold text-xl text-[#1D2D3E] mt-1 tabular-nums">
                {formatINR(profitAndLoss.totalRevenue)}
              </div>
              <div className="text-[11px] text-[#556B82] mt-1 tabular-nums">
                Total Income (incl. Other): {formatINR(profitAndLoss.totalIncome)}
              </div>
            </div>

            <div className="sap-tile p-4">
              <div className="text-xs font-medium text-[#556B82]">Gross Profit</div>
              <div className="font-mono font-semibold text-xl text-[#1D2D3E] mt-1 tabular-nums">
                {formatINR(profitAndLoss.grossProfit)}
              </div>
              <div className="text-[11px] font-mono text-[#0A6ED1] mt-1 tabular-nums">
                Gross Margin: {profitAndLoss.grossMarginPct.toFixed(2)}%
              </div>
            </div>

            <div className="sap-tile p-4">
              <div className="text-xs font-medium text-[#556B82]">Operating Profit (EBIT)</div>
              <div className="font-mono font-semibold text-xl text-[#1D2D3E] mt-1 tabular-nums">
                {formatINR(profitAndLoss.operatingProfit)}
              </div>
              <div className="text-[11px] font-mono text-[#556B82] mt-1 tabular-nums">
                Operating Margin: {profitAndLoss.operatingMarginPct.toFixed(2)}%
              </div>
            </div>

            <div className="sap-tile p-4">
              <div className="text-xs font-medium text-[#556B82]">Net Profit Before Tax</div>
              <div
                className={`font-mono font-semibold text-xl mt-1 tabular-nums ${
                  profitAndLoss.netProfitBeforeTax >= 0 ? 'text-[#107E3E]' : 'text-[#BB0000]'
                }`}
              >
                {formatINR(profitAndLoss.netProfitBeforeTax)}
              </div>
              <div
                className={`text-[11px] font-mono mt-1 tabular-nums ${
                  profitAndLoss.netMarginPct >= 0 ? 'text-[#107E3E]' : 'text-[#BB0000]'
                }`}
              >
                Net Profit Margin: {profitAndLoss.netMarginPct.toFixed(2)}%
              </div>
            </div>
          </div>

          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-semibold text-sm sm:text-base text-[#1D2D3E]">
                  Statement of Profit &amp; Loss (F.01) — {state.settings.companyName}
                </h2>
                <p className="text-xs text-[#556B82] mt-0.5">
                  {activeRange.label} ({formatDateIN(reportData.fromDate)} to{' '}
                  {formatDateIN(reportData.toDate)}) · Accrual Basis · INR (₹)
                </p>
              </div>
              <div className="relative w-60 no-print">
                <Search className="w-3.5 h-3.5 text-[#556B82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter GL line items..."
                  value={pnlSearch}
                  onChange={(e) => setPnlSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#B8C4D0] rounded focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">Particulars / GL Account</th>
                    <th className="text-left w-28">GL Code</th>
                    <th className="text-right">Amount (₹)</th>
                    <th className="text-right w-32">% of Income</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {/* I. Revenue */}
                  <tr className="bg-slate-50/70 font-semibold text-slate-800">
                    <td colSpan={4} className="px-6 py-2.5">
                      I. Revenue (Operating Sales &amp; Services)
                    </td>
                  </tr>
                  {profitAndLoss.revenueLines.filter((l) =>
                    matchPnlSearch(l.account.code, l.account.name)
                  ).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-2.5 text-slate-400">
                        No operating revenue postings in selected period.
                      </td>
                    </tr>
                  ) : (
                    profitAndLoss.revenueLines
                      .filter((l) => matchPnlSearch(l.account.code, l.account.name))
                      .map((l) => (
                        <tr key={l.account.code} className="hover:bg-slate-50">
                          <td className="px-6 py-2.5 pl-10 text-slate-900">{l.account.name}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-500">{l.account.code}</td>
                          <td className="px-4 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                            {formatINR(l.amount)}
                          </td>
                          <td className="px-6 py-2.5 font-mono text-right text-slate-500 tabular-nums">
                            {l.pctOfRevenue.toFixed(1)}%
                          </td>
                        </tr>
                      ))
                  )}
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td colSpan={2} className="px-6 py-2.5">
                      Total Operating Revenue (I)
                    </td>
                    <td className="px-4 py-2.5 font-mono text-right tabular-nums">
                      {formatINR(profitAndLoss.totalRevenue)}
                    </td>
                    <td className="px-6 py-2.5 font-mono text-right text-slate-600 tabular-nums">
                      {profitAndLoss.totalIncome > 0
                        ? `${((profitAndLoss.totalRevenue / profitAndLoss.totalIncome) * 100).toFixed(1)}%`
                        : '0.0%'}
                    </td>
                  </tr>

                  {/* II. Cost of Services / Cost of Sales */}
                  <tr className="bg-slate-50/70 font-semibold text-slate-800">
                    <td colSpan={4} className="px-6 py-2.5">
                      II. Cost of Services / Cost of Sales
                    </td>
                  </tr>
                  {profitAndLoss.costOfSalesLines.filter((l) =>
                    matchPnlSearch(l.account.code, l.account.name)
                  ).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-2.5 text-slate-400">
                        No direct cost postings in selected period.
                      </td>
                    </tr>
                  ) : (
                    profitAndLoss.costOfSalesLines
                      .filter((l) => matchPnlSearch(l.account.code, l.account.name))
                      .map((l) => (
                        <tr key={l.account.code} className="hover:bg-slate-50">
                          <td className="px-6 py-2.5 pl-10 text-slate-900">{l.account.name}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-500">{l.account.code}</td>
                          <td className="px-4 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                            {formatINR(l.amount)}
                          </td>
                          <td className="px-6 py-2.5 font-mono text-right text-slate-500 tabular-nums">
                            {l.pctOfRevenue.toFixed(1)}%
                          </td>
                        </tr>
                      ))
                  )}
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td colSpan={2} className="px-6 py-2.5">
                      Total Cost of Services / Sales (II)
                    </td>
                    <td className="px-4 py-2.5 font-mono text-right tabular-nums">
                      {formatINR(profitAndLoss.totalCostOfSales)}
                    </td>
                    <td className="px-6 py-2.5 font-mono text-right text-slate-600 tabular-nums">
                      {profitAndLoss.totalIncome > 0
                        ? `${((profitAndLoss.totalCostOfSales / profitAndLoss.totalIncome) * 100).toFixed(1)}%`
                        : '0.0%'}
                    </td>
                  </tr>

                  {/* Gross Profit */}
                  <tr className="bg-[#EFF6FF]/60 font-semibold text-slate-900 border-y border-slate-200">
                    <td colSpan={2} className="px-6 py-3">
                      Gross Profit (I − II) · Gross Margin: {profitAndLoss.grossMarginPct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-3 font-mono text-right tabular-nums">
                      {formatINR(profitAndLoss.grossProfit)}
                    </td>
                    <td className="px-6 py-3 font-mono text-right text-[#0A6ED1] tabular-nums">
                      {profitAndLoss.grossMarginPct.toFixed(1)}%
                    </td>
                  </tr>

                  {/* III. Operating Expenses */}
                  <tr className="bg-slate-50/70 font-semibold text-slate-800">
                    <td colSpan={4} className="px-6 py-2.5">
                      III. Operating Expenses
                    </td>
                  </tr>
                  {profitAndLoss.operatingExpenseLines.filter((l) =>
                    matchPnlSearch(l.account.code, l.account.name)
                  ).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-2.5 text-slate-400">
                        No operating expense postings in selected period.
                      </td>
                    </tr>
                  ) : (
                    profitAndLoss.operatingExpenseLines
                      .filter((l) => matchPnlSearch(l.account.code, l.account.name))
                      .map((l) => (
                        <tr key={l.account.code} className="hover:bg-slate-50">
                          <td className="px-6 py-2.5 pl-10 text-slate-900">{l.account.name}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-500">{l.account.code}</td>
                          <td className="px-4 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                            {formatINR(l.amount)}
                          </td>
                          <td className="px-6 py-2.5 font-mono text-right text-slate-500 tabular-nums">
                            {l.pctOfRevenue.toFixed(1)}%
                          </td>
                        </tr>
                      ))
                  )}
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td colSpan={2} className="px-6 py-2.5">
                      Total Operating Expenses (III)
                    </td>
                    <td className="px-4 py-2.5 font-mono text-right tabular-nums">
                      {formatINR(profitAndLoss.totalOperatingExpenses)}
                    </td>
                    <td className="px-6 py-2.5 font-mono text-right text-slate-600 tabular-nums">
                      {profitAndLoss.totalIncome > 0
                        ? `${((profitAndLoss.totalOperatingExpenses / profitAndLoss.totalIncome) * 100).toFixed(1)}%`
                        : '0.0%'}
                    </td>
                  </tr>

                  {/* Operating Profit */}
                  <tr className="bg-[#EFF6FF]/60 font-semibold text-slate-900 border-y border-slate-200">
                    <td colSpan={2} className="px-6 py-3">
                      Operating Profit (Gross Profit − III) · Operating Margin:{' '}
                      {profitAndLoss.operatingMarginPct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-3 font-mono text-right tabular-nums">
                      {formatINR(profitAndLoss.operatingProfit)}
                    </td>
                    <td className="px-6 py-3 font-mono text-right text-[#0A6ED1] tabular-nums">
                      {profitAndLoss.operatingMarginPct.toFixed(1)}%
                    </td>
                  </tr>

                  {/* IV. Other Income */}
                  <tr className="bg-slate-50/70 font-semibold text-slate-800">
                    <td colSpan={4} className="px-6 py-2.5">
                      IV. Other Income
                    </td>
                  </tr>
                  {profitAndLoss.otherIncomeLines.filter((l) =>
                    matchPnlSearch(l.account.code, l.account.name)
                  ).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-2.5 text-slate-400">
                        No other income recorded in selected period.
                      </td>
                    </tr>
                  ) : (
                    profitAndLoss.otherIncomeLines
                      .filter((l) => matchPnlSearch(l.account.code, l.account.name))
                      .map((l) => (
                        <tr key={l.account.code} className="hover:bg-slate-50">
                          <td className="px-6 py-2.5 pl-10 text-slate-900">{l.account.name}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-500">{l.account.code}</td>
                          <td className="px-4 py-2.5 font-mono text-right text-emerald-700 tabular-nums">
                            {formatINR(l.amount)}
                          </td>
                          <td className="px-6 py-2.5 font-mono text-right text-slate-500 tabular-nums">
                            {l.pctOfRevenue.toFixed(1)}%
                          </td>
                        </tr>
                      ))
                  )}

                  {/* V. Other Expenses */}
                  <tr className="bg-slate-50/70 font-semibold text-slate-800">
                    <td colSpan={4} className="px-6 py-2.5">
                      V. Other Expenses (Finance Costs &amp; Non-Operating Charges)
                    </td>
                  </tr>
                  {profitAndLoss.otherExpenseLines.filter((l) =>
                    matchPnlSearch(l.account.code, l.account.name)
                  ).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-2.5 text-slate-400">
                        No other expenses recorded in selected period.
                      </td>
                    </tr>
                  ) : (
                    profitAndLoss.otherExpenseLines
                      .filter((l) => matchPnlSearch(l.account.code, l.account.name))
                      .map((l) => (
                        <tr key={l.account.code} className="hover:bg-slate-50">
                          <td className="px-6 py-2.5 pl-10 text-slate-900">{l.account.name}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-500">{l.account.code}</td>
                          <td className="px-4 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                            {formatINR(l.amount)}
                          </td>
                          <td className="px-6 py-2.5 font-mono text-right text-slate-500 tabular-nums">
                            {l.pctOfRevenue.toFixed(1)}%
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-300 text-sm font-semibold">
                  <tr>
                    <td colSpan={2} className="px-6 py-3.5 text-slate-900">
                      Net Profit Before Tax (Operating Profit + IV − V)
                    </td>
                    <td
                      className={`px-4 py-3.5 font-mono text-right tabular-nums ${
                        profitAndLoss.netProfitBeforeTax >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {formatINR(profitAndLoss.netProfitBeforeTax)}
                    </td>
                    <td
                      className={`px-6 py-3.5 font-mono text-right tabular-nums ${
                        profitAndLoss.netMarginPct >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {profitAndLoss.netMarginPct.toFixed(2)}%
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================================== */}
      {/* REPORT 3 & 4: ACCOUNTS PAYABLE AGEING & ACCOUNTS RECEIVABLE AGEING       */}
      {/* ======================================================================== */}
      {(activeTab === 'ap-ageing' || activeTab === 'ar-ageing') && currentAgeing && (
        <div className="space-y-4">
          {/* 5 Summary Bucket Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3.5">
            <div className="sap-tile p-3.5">
              <div className="text-xs font-medium text-[#556B82]">0–30 Days</div>
              <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-1 tabular-nums">
                {formatINR(currentAgeing.summary.bucket0to30)}
              </div>
            </div>
            <div className="sap-tile p-3.5">
              <div className="text-xs font-medium text-[#556B82]">31–60 Days</div>
              <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-1 tabular-nums">
                {formatINR(currentAgeing.summary.bucket31to60)}
              </div>
            </div>
            <div className="sap-tile p-3.5">
              <div className="text-xs font-medium text-[#556B82]">61–90 Days</div>
              <div className="font-mono font-semibold text-lg text-[#DF6E0C] mt-1 tabular-nums">
                {formatINR(currentAgeing.summary.bucket61to90)}
              </div>
            </div>
            <div className="sap-tile p-3.5">
              <div className="text-xs font-medium text-[#556B82]">Above 90 Days</div>
              <div className="font-mono font-semibold text-lg text-[#BB0000] mt-1 tabular-nums">
                {formatINR(currentAgeing.summary.bucketAbove90)}
              </div>
            </div>
            <div className="sap-tile p-3.5 col-span-2 sm:col-span-1">
              <div className="text-xs font-medium text-[#556B82]">Total Outstanding</div>
              <div className="font-mono font-semibold text-lg text-[#0A6ED1] mt-1 tabular-nums">
                {formatINR(currentAgeing.summary.totalOutstanding)}
              </div>
              <div className="text-[11px] font-mono text-[#BB0000] mt-0.5 tabular-nums">
                Overdue: {formatINR(currentAgeing.summary.overdueAmount)}
              </div>
            </div>
          </div>

          {/* Search & Ageing Bucket Filters */}
          <div className="sap-tile p-3.5 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[220px] max-w-xs flex-1">
                <Search className="w-4 h-4 text-[#556B82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={`Search ${activeTab === 'ap-ageing' ? 'vendor' : 'customer'} or invoice #...`}
                  value={ageingSearch}
                  onChange={(e) => setAgeingSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-[#B8C4D0] rounded focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
                />
              </div>

              <div className="inline-flex flex-wrap items-center border border-[#D9E0E6] bg-[#F7F9FB] rounded overflow-hidden">
                {(
                  [
                    ['ALL', 'All Buckets'],
                    ['0-30', '0–30 Days'],
                    ['31-60', '31–60 Days'],
                    ['61-90', '61–90 Days'],
                    ['90+', 'Above 90 Days'],
                  ] as const
                ).map(([b, label]) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setAgeingBucketFilter(b)}
                    className={`px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer border-r last:border-r-0 border-[#D9E0E6] ${
                      ageingBucketFilter === b
                        ? 'bg-[#EBF5FF] text-[#0A6ED1]'
                        : 'text-[#556B82] hover:bg-white hover:text-[#1D2D3E]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#556B82] cursor-pointer">
              <input
                type="checkbox"
                checked={ageingOverdueOnly}
                onChange={(e) => setAgeingOverdueOnly(e.target.checked)}
                className="rounded border-[#B8C4D0]"
              />
              Overdue invoices only
            </label>
          </div>

          {/* Entity-Wise Ageing Summary */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-sm sm:text-base text-[#1D2D3E]">
                  {activeTab === 'ap-ageing'
                    ? 'Accounts Payable Ageing Summary (S_ALR_87012085) — By Vendor'
                    : 'Accounts Receivable Ageing Summary (S_ALR_87012178) — By Customer'}
                </h2>
                <p className="text-xs text-[#556B82] mt-0.5">
                  {state.settings.companyName} · As-Of Date: {formatDateIN(currentAgeing.asOfDate)} ·
                  Reconciled with GL {activeTab === 'ap-ageing' ? '210000' : '120000'}
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-[#1D2D3E] tabular-nums">
                {filteredAgeingEntities.length}{' '}
                {activeTab === 'ap-ageing' ? 'Vendors' : 'Customers'} with Open Balances
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">
                      {activeTab === 'ap-ageing' ? 'Vendor' : 'Customer'}
                    </th>
                    <th className="text-center">Open Docs</th>
                    <th className="text-right">0–30 Days (₹)</th>
                    <th className="text-right">31–60 Days (₹)</th>
                    <th className="text-right">61–90 Days (₹)</th>
                    <th className="text-right">Above 90 Days (₹)</th>
                    <th className="text-right">Total Outstanding (₹)</th>
                    <th className="text-right">Past Due (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAgeingEntities.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-8 text-center text-slate-500">
                        No open balances match the selected ageing filters.
                      </td>
                    </tr>
                  ) : (
                    filteredAgeingEntities.map((row) => (
                      <tr key={row.entityId} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900">{row.entityName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{row.entityId}</div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-center text-slate-700">
                          {row.invoiceCount}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-right text-slate-700 tabular-nums">
                          {row.bucket0to30 > 0 ? formatINR(row.bucket0to30) : '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-right text-slate-700 tabular-nums">
                          {row.bucket31to60 > 0 ? formatINR(row.bucket31to60) : '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-right text-amber-700 tabular-nums">
                          {row.bucket61to90 > 0 ? formatINR(row.bucket61to90) : '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-right text-red-600 tabular-nums">
                          {row.bucketAbove90 > 0 ? formatINR(row.bucketAbove90) : '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-right text-slate-900 tabular-nums">
                          {formatINR(row.totalOutstanding)}
                        </td>
                        <td
                          className={`px-4 py-2.5 font-mono font-semibold text-right tabular-nums ${
                            row.overdueAmount > 0 ? 'text-red-600' : 'text-slate-400'
                          }`}
                        >
                          {row.overdueAmount > 0 ? formatINR(row.overdueAmount) : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-semibold text-xs text-slate-900">
                  <tr>
                    <td colSpan={2} className="px-4 py-3">
                      Total Open {activeTab === 'ap-ageing' ? 'Payables' : 'Receivables'}
                    </td>
                    <td className="px-3 py-3 font-mono text-right tabular-nums">
                      {formatINR(currentAgeing.summary.bucket0to30)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right tabular-nums">
                      {formatINR(currentAgeing.summary.bucket31to60)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-amber-700 tabular-nums">
                      {formatINR(currentAgeing.summary.bucket61to90)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-red-600 tabular-nums">
                      {formatINR(currentAgeing.summary.bucketAbove90)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right tabular-nums">
                      {formatINR(currentAgeing.summary.totalOutstanding)}
                    </td>
                    <td className="px-4 py-3 font-mono text-right text-red-600 tabular-nums">
                      {formatINR(currentAgeing.summary.overdueAmount)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Detailed Invoice Ageing Schedule */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm text-[#1D2D3E]">
                Invoice-Level Ageing Schedule ({filteredAgeingInvoices.length} Invoices)
              </h3>
              <span className="text-[11px] text-[#556B82]">
                Age measured in days from Invoice Date to {formatDateIN(currentAgeing.asOfDate)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">Invoice No.</th>
                    <th className="text-left">
                      {activeTab === 'ap-ageing' ? 'Vendor' : 'Customer'}
                    </th>
                    <th className="text-left">Invoice Date</th>
                    <th className="text-left">Due Date</th>
                    <th className="text-right">Age (Days)</th>
                    <th className="text-left">Ageing Bucket</th>
                    <th className="text-right">Outstanding (₹)</th>
                    <th className="text-left">Due Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAgeingInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-8 text-center text-slate-500">
                        No outstanding invoices match the selected ageing bucket.
                      </td>
                    </tr>
                  ) : (
                    filteredAgeingInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono font-semibold text-[#0A6ED1]">
                          {inv.invoiceNumber}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">{inv.entityName}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-600">
                          {formatDateIN(inv.invoiceDate)}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-600">
                          {formatDateIN(inv.dueDate)}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-right text-slate-800 tabular-nums">
                          {inv.ageDays}d
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-700">
                          {inv.ageBucket === '90+' ? 'Above 90 days' : `${inv.ageBucket} days`}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-right text-slate-900 tabular-nums">
                          {formatINR(inv.outstandingAmount)}
                        </td>
                        <td className="px-4 py-2.5">
                          {inv.isOverdue ? (
                            <span className="text-xs font-semibold text-red-600">
                              Overdue ({inv.daysPastDue}d)
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-emerald-700">Within Terms</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================================== */}
      {/* REPORT 5: COST CENTRE BUDGET VS ACTUAL                                   */}
      {/* ======================================================================== */}
      {activeTab === 'cost-centre' && (
        <div className="sap-tile overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold text-sm sm:text-base text-[#1D2D3E]">
                Department &amp; Cost Centre Budget vs Actual Report (KSB1) — {state.settings.companyName}
              </h2>
              <p className="text-xs text-[#556B82] mt-0.5">
                Controlling Area {state.settings.controllingArea} · Actual Expenses Posted:{' '}
                {formatDateIN(reportData.fromDate)} to {formatDateIN(reportData.toDate)}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono text-[#1D2D3E] tabular-nums">
              <TrendingUp className="w-4 h-4 text-[#0A6ED1]" />
              Overall Utilization: {costCentreBudgetReport.totals.utilizationPct.toFixed(1)}%
            </div>
          </div>

          <div className="px-5 py-3 bg-white border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[200px] max-w-xs flex-1">
                <Search className="w-4 h-4 text-[#556B82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search department or cost centre..."
                  value={coSearch}
                  onChange={(e) => setCoSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-[#B8C4D0] rounded focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
                />
              </div>

              <select
                value={coDeptFilter}
                onChange={(e) => setCoDeptFilter(e.target.value)}
                aria-label="Filter Report by Department"
                className="px-2.5 py-1.5 text-xs border border-[#B8C4D0] rounded bg-white"
              >
                <option value="ALL">All Departments</option>
                {costCentreBudgetReport.departments.map((d) => (
                  <option key={d.department} value={d.department}>
                    {d.department}
                  </option>
                ))}
              </select>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#556B82] cursor-pointer">
              <input
                type="checkbox"
                checked={coShowBreakdown}
                onChange={(e) => setCoShowBreakdown(e.target.checked)}
                className="rounded border-[#B8C4D0]"
              />
              Show cost centre breakdown
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="sap-alv-table">
              <thead>
                <tr>
                  <th className="text-left">Department / Cost Centre</th>
                  <th className="text-right">Budget (₹)</th>
                  <th className="text-right">Actual Expenses (₹)</th>
                  <th className="text-right">Remaining Budget (₹)</th>
                  <th className="text-right">Variance (₹)</th>
                  <th className="text-right w-48">Utilization %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCoDepartments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                      No departments match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredCoDepartments.map((dept) => {
                    const over = dept.utilizationPct > 100;
                    const barW = Math.min(100, Math.max(0, dept.utilizationPct));
                    return (
                      <React.Fragment key={dept.department}>
                        <tr className="bg-slate-50/70 font-semibold text-slate-900">
                          <td className="px-5 py-3">
                            {dept.department}{' '}
                            <span className="text-[11px] font-normal text-slate-500">
                              · {dept.costCentreCount} Cost Centre{dept.costCentreCount === 1 ? '' : 's'}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-right tabular-nums">
                            {formatINR(dept.budget, false)}
                          </td>
                          <td className="px-4 py-3 font-mono text-right tabular-nums">
                            {formatINR(dept.actualExpenses, false)}
                          </td>
                          <td
                            className={`px-4 py-3 font-mono text-right tabular-nums ${
                              dept.remainingBudget >= 0 ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {formatINR(dept.remainingBudget, false)}
                          </td>
                          <td
                            className={`px-4 py-3 font-mono text-right tabular-nums ${
                              dept.variance >= 0 ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {dept.variance >= 0
                              ? `+${formatINR(dept.variance, false)}`
                              : formatINR(dept.variance, false)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <div className="w-20 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    over
                                      ? 'bg-red-600'
                                      : dept.utilizationPct > 85
                                        ? 'bg-amber-500'
                                        : 'bg-[#0A6ED1]'
                                  }`}
                                  style={{ width: `${barW}%` }}
                                />
                              </div>
                              <span
                                className={`font-mono w-12 text-right tabular-nums ${
                                  over ? 'text-red-600' : 'text-slate-900'
                                }`}
                              >
                                {dept.utilizationPct.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                        {coShowBreakdown &&
                          dept.costCentres.map((cc) => (
                            <tr key={cc.id} className="hover:bg-slate-50 text-slate-700">
                              <td className="px-5 py-2 pl-9">
                                <span className="font-mono font-medium text-[#0A6ED1] mr-2">
                                  {cc.id}
                                </span>
                                <span>{cc.name}</span>
                                <span className="text-[11px] text-slate-400 ml-2">
                                  ({cc.manager})
                                </span>
                              </td>
                              <td className="px-4 py-2 font-mono text-right tabular-nums">
                                {formatINR(cc.budget, false)}
                              </td>
                              <td className="px-4 py-2 font-mono text-right tabular-nums">
                                {formatINR(cc.actualExpenses, false)}
                              </td>
                              <td
                                className={`px-4 py-2 font-mono text-right tabular-nums ${
                                  cc.remainingBudget >= 0 ? 'text-emerald-700' : 'text-red-600'
                                }`}
                              >
                                {formatINR(cc.remainingBudget, false)}
                              </td>
                              <td
                                className={`px-4 py-2 font-mono text-right tabular-nums ${
                                  cc.variance >= 0 ? 'text-emerald-700' : 'text-red-600'
                                }`}
                              >
                                {cc.variance >= 0
                                  ? `+${formatINR(cc.variance, false)}`
                                  : formatINR(cc.variance, false)}
                              </td>
                              <td className="px-5 py-2 font-mono text-right tabular-nums">
                                {cc.utilizationPct.toFixed(1)}%
                              </td>
                            </tr>
                          ))}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
              <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-semibold text-xs text-slate-900">
                <tr>
                  <td className="px-5 py-3">Grand Total (All Departments)</td>
                  <td className="px-4 py-3 font-mono text-right tabular-nums">
                    {formatINR(costCentreBudgetReport.totals.budget, false)}
                  </td>
                  <td className="px-4 py-3 font-mono text-right tabular-nums">
                    {formatINR(costCentreBudgetReport.totals.actualExpenses, false)}
                  </td>
                  <td
                    className={`px-4 py-3 font-mono text-right tabular-nums ${
                      costCentreBudgetReport.totals.remainingBudget >= 0
                        ? 'text-emerald-700'
                        : 'text-red-600'
                    }`}
                  >
                    {formatINR(costCentreBudgetReport.totals.remainingBudget, false)}
                  </td>
                  <td
                    className={`px-4 py-3 font-mono text-right tabular-nums ${
                      costCentreBudgetReport.totals.variance >= 0
                        ? 'text-emerald-700'
                        : 'text-red-600'
                    }`}
                  >
                    {costCentreBudgetReport.totals.variance >= 0
                      ? `+${formatINR(costCentreBudgetReport.totals.variance, false)}`
                      : formatINR(costCentreBudgetReport.totals.variance, false)}
                  </td>
                  <td className="px-5 py-3 font-mono text-right tabular-nums">
                    {costCentreBudgetReport.totals.utilizationPct.toFixed(1)}%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ======================================================================== */}
      {/* PRESERVED REPORT: BALANCE SHEET                                          */}
      {/* ======================================================================== */}
      {activeTab === 'balance-sheet' && (
        <div className="sap-tile overflow-hidden">
          <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-semibold text-sm sm:text-base text-[#1D2D3E]">
                Balance Sheet (F.01 Statement of Financial Position) — {state.settings.companyName}
              </h2>
              <p className="text-xs text-[#556B82] mt-0.5">
                As of {formatDateIN(reportData.toDate)} · Accounting Equation: Assets = Liabilities + Equity
              </p>
            </div>
            <span className="text-xs font-semibold text-[#107E3E]">
              {Math.abs(balanceSheet.totalAssets - balanceSheet.totalLiabilitiesAndEquity) < 0.05
                ? 'Equation Balanced'
                : 'Variance Detected'}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 text-xs">
            {/* Assets */}
            <div className="p-6 space-y-3">
              <h3 className="font-semibold text-slate-800 pb-2 border-b border-slate-200">
                Assets (1xxxxx)
              </h3>
              <div className="divide-y divide-slate-100">
                {balanceSheet.assetLines.map((row) => (
                  <div key={row.account.code} className="py-2.5 flex justify-between items-center">
                    <div>
                      <span className="font-mono text-slate-500 mr-2.5">{row.account.code}</span>
                      <span className="text-slate-900">{row.account.name}</span>
                    </div>
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      {formatINR(row.signedBalance)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="pt-3 border-t-2 border-slate-300 flex justify-between font-semibold text-sm text-slate-900">
                <span>Total Assets</span>
                <span className="font-mono tabular-nums">{formatINR(balanceSheet.totalAssets)}</span>
              </div>
            </div>

            {/* Liabilities & Equity */}
            <div className="p-6 space-y-6">
              <div>
                <h3 className="font-semibold text-slate-800 pb-2 border-b border-slate-200">
                  Liabilities (2xxxxx)
                </h3>
                <div className="divide-y divide-slate-100">
                  {balanceSheet.liabilityLines.map((row) => (
                    <div key={row.account.code} className="py-2.5 flex justify-between items-center">
                      <div>
                        <span className="font-mono text-slate-500 mr-2.5">{row.account.code}</span>
                        <span className="text-slate-900">{row.account.name}</span>
                      </div>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        {formatINR(-row.signedBalance)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="py-2 flex justify-between font-semibold text-slate-800 bg-slate-50 px-2.5 rounded mt-1">
                  <span>Total Liabilities</span>
                  <span className="font-mono tabular-nums">{formatINR(balanceSheet.totalLiabilities)}</span>
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-slate-800 pb-2 border-b border-slate-200">
                  Shareholders&apos; Equity (3xxxxx + Current YTD Profit)
                </h3>
                <div className="divide-y divide-slate-100">
                  {balanceSheet.equityLines.map((row) => (
                    <div key={row.account.code} className="py-2.5 flex justify-between items-center">
                      <div>
                        <span className="font-mono text-slate-500 mr-2.5">{row.account.code}</span>
                        <span className="text-slate-900">{row.account.name}</span>
                      </div>
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        {formatINR(-row.signedBalance)}
                      </span>
                    </div>
                  ))}
                  <div className="py-2.5 flex justify-between items-center">
                    <span className="text-slate-900 font-medium">Current Period Net Profit (YTD)</span>
                    <span className="font-mono font-medium text-emerald-700 tabular-nums">
                      {formatINR(balanceSheet.retainedCurrentProfit)}
                    </span>
                  </div>
                </div>
                <div className="pt-3 border-t-2 border-slate-300 flex justify-between font-semibold text-sm text-slate-900 mt-2">
                  <span>Total Liabilities &amp; Equity</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(balanceSheet.totalLiabilitiesAndEquity)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
