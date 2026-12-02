import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Download,
  Edit3,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useFico } from '../context/FicoContext.tsx';
import { CostCentre } from '../types/fico.ts';
import { formatDateIN, formatINR, round2, todayISO } from '../utils/format.ts';

const REQUIRED_DEPARTMENTS = [
  'Finance',
  'Human Resources',
  'Marketing',
  'Operations',
  'Administration',
] as const;

type COTab = 'reports' | 'expenses';

export const CostCentrePage: React.FC = () => {
  const {
    state,
    upsertCostCentre,
    recordCostCentreExpense,
    canPerformAction,
    lastMutationError,
    clearLastMutationError,
  } = useFico();

  const [activeTab, setActiveTab] = useState<COTab>('reports');
  const [selectedCCId, setSelectedCCId] = useState<string>('CC-100');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');

  // Expense Ledger Filters
  const [expSearch, setExpSearch] = useState('');
  const [expDeptFilter, setExpDeptFilter] = useState<string>('ALL');
  const [expCCFilter, setExpCCFilter] = useState<string>('ALL');
  const [expCategoryFilter, setExpCategoryFilter] = useState<string>('ALL');

  // Modals
  const [ccModalOpen, setCcModalOpen] = useState(false);
  const [ccModalMode, setCcModalMode] = useState<'create' | 'edit'>('create');
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);

  // Upsert Cost Centre Form
  const [ccId, setCcId] = useState('');
  const [ccName, setCcName] = useState('');
  const [department, setDepartment] = useState<string>('Finance');
  const [manager, setManager] = useState('');
  const [annualBudget, setAnnualBudget] = useState('');
  const [ytdBudget, setYtdBudget] = useState('');

  // Record Cost Centre Expense Form
  const [expDate, setExpDate] = useState(todayISO());
  const [expCostCentreId, setExpCostCentreId] = useState('CC-100');
  const [expAccountCode, setExpAccountCode] = useState('520100');
  const [expCreditAccountCode, setExpCreditAccountCode] = useState('110100');
  const [expAmount, setExpAmount] = useState('');
  const [expRef, setExpRef] = useState('');
  const [expDescription, setExpDescription] = useState('');

  const [submitting, setSubmitting] = useState(false);

  const allExpenseRecords = useMemo(() => {
    if (!state) return [];
    const ccMap = new Map(state.costCentres.map((c) => [c.id, c]));
    const accMap = new Map(state.accounts.map((a) => [a.code, a]));

    const rows: {
      expenseId: string;
      date: string;
      department: string;
      costCentreId: string;
      costCentreName: string;
      expenseAccountCode: string;
      expenseCategory: string;
      description: string;
      amount: number;
      referenceNumber: string;
      glDocNo: string;
      docType: string;
    }[] = [];

    for (const doc of state.journalEntries) {
      if (doc.status === 'Draft' || doc.documentType === 'OB') continue;
      for (const line of doc.lines) {
        if (!line.costCentreId) continue;
        const acc = accMap.get(line.accountCode);
        if (!acc || acc.type !== 'Expenses') continue;
        const netAmount = round2(line.debit - line.credit);
        if (Math.abs(netAmount) < 0.01) continue;

        const cc = ccMap.get(line.costCentreId);
        const expenseId =
          doc.subledgerModule === 'CO' && doc.subledgerRefId?.startsWith('EXP-')
            ? doc.subledgerRefId
            : `EXP-${doc.documentNumber}-${line.lineNumber}`;

        rows.push({
          expenseId,
          date: doc.postingDate,
          department: cc?.department || 'Unassigned',
          costCentreId: line.costCentreId,
          costCentreName: cc?.name || line.costCentreId,
          expenseAccountCode: line.accountCode,
          expenseCategory: acc.name,
          description: line.description || doc.headerText,
          amount: netAmount,
          referenceNumber: doc.reference,
          glDocNo: doc.documentNumber,
          docType: doc.documentType,
        });
      }
    }

    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [state]);

  const departmentSummaries = useMemo(() => {
    if (!state) return [];
    const summaries = state.computed.costCentreSummaries;
    const deptNames = Array.from(
      new Set([
        ...REQUIRED_DEPARTMENTS,
        ...summaries.map((s) => s.costCentre.department).filter(Boolean),
      ])
    );

    return deptNames.map((dept) => {
      const items = summaries.filter((s) => s.costCentre.department === dept);
      const annualBudgetTotal = round2(items.reduce((s, i) => s + i.costCentre.annualBudget, 0));
      const ytdBudgetTotal = round2(items.reduce((s, i) => s + i.costCentre.ytdBudget, 0));
      const actualExpenditure = round2(items.reduce((s, i) => s + i.actualSpend, 0));
      const remainingBudget = round2(ytdBudgetTotal - actualExpenditure);
      const utilizationPct =
        ytdBudgetTotal > 0 ? round2((actualExpenditure / ytdBudgetTotal) * 100) : 0;
      const expenseCount = allExpenseRecords.filter((e) => e.department === dept).length;
      return {
        department: dept,
        costCentreCount: items.length,
        annualBudget: annualBudgetTotal,
        ytdBudget: ytdBudgetTotal,
        actualExpenditure,
        remainingBudget,
        variance: remainingBudget,
        utilizationPct,
        expenseCount,
      };
    });
  }, [state, allExpenseRecords]);

  const filteredSummaries = useMemo(() => {
    if (!state) return [];
    return state.computed.costCentreSummaries.filter(
      (item) => deptFilter === 'ALL' || item.costCentre.department === deptFilter
    );
  }, [state, deptFilter]);

  const filteredExpenseRecords = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    return allExpenseRecords.filter((r) => {
      if (expDeptFilter !== 'ALL' && r.department !== expDeptFilter) return false;
      if (expCCFilter !== 'ALL' && r.costCentreId !== expCCFilter) return false;
      if (expCategoryFilter !== 'ALL' && r.expenseAccountCode !== expCategoryFilter) return false;
      if (!q) return true;
      return (
        r.expenseId.toLowerCase().includes(q) ||
        r.referenceNumber.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.costCentreId.toLowerCase().includes(q) ||
        r.costCentreName.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.expenseCategory.toLowerCase().includes(q) ||
        r.glDocNo.toLowerCase().includes(q)
      );
    });
  }, [allExpenseRecords, expSearch, expDeptFilter, expCCFilter, expCategoryFilter]);

  const selectedCCExpenses = useMemo(
    () => allExpenseRecords.filter((r) => r.costCentreId === selectedCCId),
    [allExpenseRecords, selectedCCId]
  );

  if (!state) return null;

  const canModifyCO = canPerformAction('CO');
  const summaries = state.computed.costCentreSummaries;
  const activeCostCentres = state.costCentres.filter((c) => c.isActive);
  const expenseGLAccounts = state.accounts.filter((a) => a.type === 'Expenses' && a.isActive);
  const settlementAccounts = state.accounts.filter(
    (a) =>
      a.isActive &&
      (a.category === 'Cash & Bank' || a.code === '220300')
  );

  const totalYTDBudget = round2(summaries.reduce((s, c) => s + c.costCentre.ytdBudget, 0));
  const totalAnnualBudget = round2(summaries.reduce((s, c) => s + c.costCentre.annualBudget, 0));
  const totalActual = round2(summaries.reduce((s, c) => s + c.actualSpend, 0));
  const totalRemaining = round2(totalYTDBudget - totalActual);
  const selectedSummary = summaries.find((s) => s.costCentre.id === selectedCCId);
  const selectedExpenseCC = state.costCentres.find((c) => c.id === expCostCentreId);

  const availableDepartments = Array.from(
    new Set([
      ...REQUIRED_DEPARTMENTS,
      ...state.costCentres.map((c) => c.department).filter(Boolean),
    ])
  );

  const generateUniqueExpenseRef = (ccCode: string) => {
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `CO-${ccCode.replace(/[^A-Za-z0-9]/g, '')}-${rand}`;
  };

  const openCostCentreModal = (cc?: CostCentre) => {
    clearLastMutationError();
    if (cc) {
      setCcModalMode('edit');
      setCcId(cc.id);
      setCcName(cc.name);
      setDepartment(cc.department);
      setManager(cc.manager);
      setAnnualBudget(String(cc.annualBudget));
      setYtdBudget(String(cc.ytdBudget));
    } else {
      setCcModalMode('create');
      const nextNum = 800 + state.costCentres.length * 10;
      setCcId(`CC-${nextNum}`);
      setCcName('');
      setDepartment(deptFilter !== 'ALL' ? deptFilter : 'Finance');
      setManager('');
      setAnnualBudget('1800000');
      setYtdBudget('1350000');
    }
    setCcModalOpen(true);
  };

  const openRecordExpenseModal = (presetCCId?: string) => {
    clearLastMutationError();
    const targetCC =
      presetCCId && activeCostCentres.some((c) => c.id === presetCCId)
        ? presetCCId
        : activeCostCentres[0]?.id || 'CC-100';
    setExpCostCentreId(targetCC);
    setExpDate(todayISO());
    setExpAccountCode(
      expenseGLAccounts.find((a) => a.code === '530400')?.code ||
        expenseGLAccounts[0]?.code ||
        '520100'
    );
    setExpCreditAccountCode(settlementAccounts[0]?.code || '110100');
    setExpAmount('');
    setExpRef(generateUniqueExpenseRef(targetCC));
    setExpDescription('');
    setExpenseModalOpen(true);
  };

  const handleSaveCostCentre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    const ok = await upsertCostCentre({
      id: ccId,
      name: ccName,
      department,
      manager,
      annualBudget: Number(annualBudget),
      ytdBudget: Number(ytdBudget),
    });
    setSubmitting(false);
    if (ok) {
      setCcModalOpen(false);
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    const ok = await recordCostCentreExpense({
      date: expDate,
      costCentreId: expCostCentreId,
      expenseAccountCode: expAccountCode,
      creditAccountCode: expCreditAccountCode,
      amount: Number(expAmount),
      reference: expRef,
      description: expDescription,
    });
    setSubmitting(false);
    if (ok) {
      setExpenseModalOpen(false);
      setSelectedCCId(expCostCentreId);
    }
  };

  const exportDepartmentReportCSV = () => {
    let csv =
      'Department,Cost Centres,Annual Budget (INR),YTD Budget (INR),Actual Expenditure (INR),Remaining Budget (INR),Budget Variance (INR),Utilization (%)\n';
    for (const d of departmentSummaries) {
      csv += `"${d.department}",${d.costCentreCount},${d.annualBudget.toFixed(2)},${d.ytdBudget.toFixed(
        2
      )},${d.actualExpenditure.toFixed(2)},${d.remainingBudget.toFixed(2)},${d.variance.toFixed(
        2
      )},${d.utilizationPct.toFixed(2)}\n`;
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Orane_${state.settings.companyCode}_Department_Budget_vs_Actual.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportExpensesCSV = () => {
    let csv =
      'Expense ID,Date,Department,Cost Centre ID,Cost Centre Name,Expense Account,Expense Category,Description,Amount (INR),Reference Number,GL Document\n';
    for (const r of filteredExpenseRecords) {
      csv += `"${r.expenseId}","${formatDateIN(r.date)}","${r.department}","${
        r.costCentreId
      }","${r.costCentreName.replace(/"/g, '""')}","${r.expenseAccountCode}","${
        r.expenseCategory
      }","${r.description.replace(/"/g, '""')}",${r.amount.toFixed(2)},"${
        r.referenceNumber
      }","${r.glDocNo}"\n`;
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Orane_${state.settings.companyCode}_Cost_Centre_Expenses.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Controlling Area Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">
            YTD Controlling Budget ({state.settings.controllingArea})
          </div>
          <div className="font-mono font-semibold text-xl text-[#1D2D3E] mt-1 tabular-nums">
            {formatINR(totalYTDBudget, false)}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">
            {summaries.length} Cost Centres · {departmentSummaries.length} Departments
          </div>
        </div>

        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Actual Expenditure (GL Connected)</div>
          <div className="font-mono font-semibold text-xl text-[#1D2D3E] mt-1 tabular-nums">
            {formatINR(totalActual, false)}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1 tabular-nums">
            Utilization: {state.computed.kpis.budgetUtilizationPct.toFixed(1)}% of YTD Budget
          </div>
        </div>

        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Remaining Budget / Variance</div>
          <div
            className={`font-mono font-semibold text-xl mt-1 tabular-nums ${
              totalRemaining >= 0 ? 'text-[#107E3E]' : 'text-[#BB0000]'
            }`}
          >
            {totalRemaining >= 0
              ? `+${formatINR(totalRemaining, false)}`
              : formatINR(totalRemaining, false)}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">
            {totalRemaining >= 0 ? 'Favorable (Under YTD Budget)' : 'Unfavorable (Over Budget)'}
          </div>
        </div>

        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Posted Cost Centre Expenses</div>
          <div className="font-mono font-semibold text-xl text-[#0A6ED1] mt-1 tabular-nums">
            {allExpenseRecords.length}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1 tabular-nums">
            Annual Budget Cap: {formatINR(totalAnnualBudget, false)}
          </div>
        </div>
      </div>

      {/* SAP Fiori IconTabBar & CO Actions */}
      <div className="sap-tile p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="sap-tab-bar">
          <button
            type="button"
            data-active={activeTab === 'reports'}
            onClick={() => setActiveTab('reports')}
            className="sap-tab-btn"
          >
            Department &amp; Cost Centre Reports (KSB1)
          </button>
          <button
            type="button"
            data-active={activeTab === 'expenses'}
            onClick={() => setActiveTab('expenses')}
            className="sap-tab-btn"
          >
            Cost Centre Expenses ({allExpenseRecords.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canModifyCO || activeCostCentres.length === 0}
            onClick={() => openRecordExpenseModal(selectedCCId)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0A6ED1] bg-[#EBF5FF] border border-[#0A6ED1]/30 hover:bg-[#DBEAFE] disabled:opacity-40 rounded cursor-pointer whitespace-nowrap"
          >
            <Receipt className="w-3.5 h-3.5" /> Record Expense (GL)
          </button>
          <button
            type="button"
            disabled={!canModifyCO}
            onClick={() => openCostCentreModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] disabled:bg-slate-300 rounded cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add Cost Centre (KS01)
          </button>
        </div>
      </div>

      {/* TAB 1: DEPARTMENT & COST CENTRE BUDGET REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-5">
          {/* Department-Wise Budget vs Actual Report */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D9E0E6] bg-[#F7F9FB] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                  Department-Wise Budget vs Actual Expenditure Report
                </h2>
                <p className="text-[11px] text-[#556B82] mt-0.5">
                  Controlling Area {state.settings.controllingArea} · Aggregated live from posted General Ledger expenses
                </p>
              </div>
              <button
                type="button"
                onClick={exportDepartmentReportCSV}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D2D3E] bg-white border border-[#BCC7D1] rounded hover:bg-[#F2F4F7] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export Dept CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left px-4 py-2.5">Department</th>
                    <th className="text-center px-3 py-2.5">Cost Centres</th>
                    <th className="text-right px-3 py-2.5">Department Budget (YTD)</th>
                    <th className="text-right px-3 py-2.5">Actual Expenditure</th>
                    <th className="text-right px-3 py-2.5">Remaining Budget</th>
                    <th className="text-right px-3 py-2.5">Budget Variance</th>
                    <th className="text-right px-4 py-2.5 w-44">Budget Utilization %</th>
                  </tr>
                </thead>
                <tbody>
                  {departmentSummaries.map((d) => {
                    const isDeptActive = deptFilter === d.department;
                    const barWidth = Math.min(100, Math.max(0, d.utilizationPct));
                    const isOverBudget = d.utilizationPct > 100;
                    return (
                      <tr
                        key={d.department}
                        onClick={() =>
                          setDeptFilter(isDeptActive ? 'ALL' : d.department)
                        }
                        className={`cursor-pointer transition-colors ${
                          isDeptActive ? 'bg-[#EFF6FF]/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{d.department}</div>
                          <div className="text-[11px] text-slate-500">
                            {d.expenseCount} posted GL expense lines
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-center text-slate-700">
                          {d.costCentreCount}
                        </td>
                        <td className="px-3 py-3 font-mono text-right text-slate-700 tabular-nums">
                          {formatINR(d.ytdBudget, false)}
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-right text-slate-900 tabular-nums">
                          {formatINR(d.actualExpenditure, false)}
                        </td>
                        <td
                          className={`px-3 py-3 font-mono font-medium text-right tabular-nums ${
                            d.remainingBudget >= 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {formatINR(d.remainingBudget, false)}
                        </td>
                        <td
                          className={`px-3 py-3 font-mono font-medium text-right tabular-nums ${
                            d.variance >= 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {d.variance >= 0
                            ? `+${formatINR(d.variance, false)}`
                            : formatINR(d.variance, false)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-20 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  isOverBudget
                                    ? 'bg-red-600'
                                    : d.utilizationPct > 85
                                      ? 'bg-amber-500'
                                      : 'bg-[#0A6ED1]'
                                }`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                            <span
                              className={`font-mono font-medium w-12 text-right tabular-nums ${
                                isOverBudget ? 'text-red-600' : 'text-slate-700'
                              }`}
                            >
                              {d.utilizationPct.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-semibold text-xs">
                  <tr>
                    <td className="px-4 py-3 text-slate-900">Total Across All Departments</td>
                    <td className="px-3 py-3 font-mono text-center text-slate-900">
                      {summaries.length}
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-slate-900 tabular-nums">
                      {formatINR(totalYTDBudget, false)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-slate-900 tabular-nums">
                      {formatINR(totalActual, false)}
                    </td>
                    <td
                      className={`px-3 py-3 font-mono text-right tabular-nums ${
                        totalRemaining >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {formatINR(totalRemaining, false)}
                    </td>
                    <td
                      className={`px-3 py-3 font-mono text-right tabular-nums ${
                        totalRemaining >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {totalRemaining >= 0
                        ? `+${formatINR(totalRemaining, false)}`
                        : formatINR(totalRemaining, false)}
                    </td>
                    <td className="px-4 py-3 font-mono text-right text-slate-900 tabular-nums">
                      {state.computed.kpis.budgetUtilizationPct.toFixed(1)}%
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Cost Centre Budget vs Actual Report */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D9E0E6] bg-[#F7F9FB] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#0A6ED1]" />
                <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                  Cost Centre Budget vs Actual Report (KSB1 / S_ALR_87013611)
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  aria-label="Filter Cost Centres by Department"
                  className="px-2.5 py-1.5 text-xs border border-[#BCC7D1] rounded bg-white"
                >
                  <option value="ALL">All Departments</option>
                  {availableDepartments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left px-4 py-2.5">Cost Centre</th>
                    <th className="text-left px-3 py-2.5">Department &amp; Owner</th>
                    <th className="text-right px-3 py-2.5">Annual Budget (₹)</th>
                    <th className="text-right px-3 py-2.5">YTD Budget (₹)</th>
                    <th className="text-right px-3 py-2.5">Actual Spend (₹)</th>
                    <th className="text-right px-3 py-2.5">Remaining / Variance (₹)</th>
                    <th className="text-right px-3 py-2.5">Util %</th>
                    <th className="text-right px-4 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSummaries.map((item) => {
                    const isSelected = item.costCentre.id === selectedCCId;
                    return (
                      <tr
                        key={item.costCentre.id}
                        onClick={() => setSelectedCCId(item.costCentre.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#EFF6FF]/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="font-mono font-semibold text-[#0A6ED1]">
                            {item.costCentre.id}
                          </div>
                          <div className="font-medium text-slate-900">{item.costCentre.name}</div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-800">{item.costCentre.department}</div>
                          <div className="text-[11px] text-slate-500">{item.costCentre.manager}</div>
                        </td>
                        <td className="px-3 py-3 font-mono text-right text-slate-600 tabular-nums">
                          {formatINR(item.costCentre.annualBudget, false)}
                        </td>
                        <td className="px-3 py-3 font-mono text-right text-slate-700 tabular-nums">
                          {formatINR(item.costCentre.ytdBudget, false)}
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-right text-slate-900 tabular-nums">
                          {formatINR(item.actualSpend, false)}
                        </td>
                        <td
                          className={`px-3 py-3 font-mono font-medium text-right tabular-nums ${
                            item.variance >= 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {item.variance >= 0
                            ? `+${formatINR(item.variance, false)}`
                            : formatINR(item.variance, false)}
                        </td>
                        <td
                          className={`px-3 py-3 font-mono text-right tabular-nums ${
                            item.utilizationPct > 100 ? 'text-red-600 font-semibold' : 'text-slate-700'
                          }`}
                        >
                          {item.utilizationPct.toFixed(1)}%
                        </td>
                        <td
                          className="px-4 py-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={!canModifyCO}
                              onClick={() => openRecordExpenseModal(item.costCentre.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0A6ED1] border border-[#0A6ED1]/30 bg-[#EFF6FF] hover:bg-[#DBEAFE] disabled:opacity-40 rounded cursor-pointer"
                            >
                              <Receipt className="w-3 h-3" /> Post Expense
                            </button>
                            <button
                              type="button"
                              disabled={!canModifyCO}
                              onClick={() => openCostCentreModal(item.costCentre)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 hover:bg-slate-100 disabled:opacity-40 rounded cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" /> Edit
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Selected Cost Centre GL Drill-down */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm text-[#1D2D3E]">
                  Posted GL Expense Line Items (KSB1) — {selectedSummary?.costCentre.id} (
                  {selectedSummary?.costCentre.name} · {selectedSummary?.costCentre.department})
                </h3>
                <p className="text-xs text-[#556B82] mt-0.5">
                  Click any Cost Centre row above to inspect its General Ledger expense postings
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-[#1D2D3E]">
                {selectedCCExpenses.length} Line Items
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">Expense ID</th>
                    <th className="text-left">Date</th>
                    <th className="text-left">Reference No.</th>
                    <th className="text-left">Expense Category</th>
                    <th className="text-left">Description</th>
                    <th className="text-left">GL Doc #</th>
                    <th className="text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedCCExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-8 text-center text-slate-500">
                        No expense postings recorded under {selectedCCId} yet.
                      </td>
                    </tr>
                  ) : (
                    selectedCCExpenses.map((row, idx) => (
                      <tr key={`${row.glDocNo}-${row.expenseId}-${idx}`} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                          {row.expenseId}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {formatDateIN(row.date)}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-700">
                          {row.referenceNumber}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-mono text-slate-500 mr-1.5">
                            {row.expenseAccountCode}
                          </span>
                          <span className="text-slate-800">{row.expenseCategory}</span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-800">{row.description}</td>
                        <td className="px-3 py-2.5 font-mono text-[#0A6ED1]">{row.glDocNo}</td>
                        <td className="px-4 py-2.5 font-mono font-semibold text-right text-slate-900 tabular-nums">
                          {formatINR(row.amount)}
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

      {/* TAB 2: COST CENTRE EXPENSE LEDGER */}
      {activeTab === 'expenses' && (
        <div className="space-y-4">
          <div className="sap-tile p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[200px] flex-1 max-w-xs">
                <Search className="w-4 h-4 text-[#556B82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search Expense ID, ref #, description..."
                  value={expSearch}
                  onChange={(e) => setExpSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-[#B8C4D0] rounded focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
                />
              </div>

              <select
                value={expDeptFilter}
                onChange={(e) => setExpDeptFilter(e.target.value)}
                aria-label="Filter Expenses by Department"
                className="px-2.5 py-1.5 text-xs border border-[#B8C4D0] rounded bg-white"
              >
                <option value="ALL">All Departments</option>
                {availableDepartments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                value={expCCFilter}
                onChange={(e) => setExpCCFilter(e.target.value)}
                aria-label="Filter Expenses by Cost Centre"
                className="px-2.5 py-1.5 text-xs border border-[#B8C4D0] rounded bg-white max-w-[200px]"
              >
                <option value="ALL">All Cost Centres</option>
                {state.costCentres.map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    {cc.id} · {cc.name}
                  </option>
                ))}
              </select>

              <select
                value={expCategoryFilter}
                onChange={(e) => setExpCategoryFilter(e.target.value)}
                aria-label="Filter Expenses by Category"
                className="px-2.5 py-1.5 text-xs border border-[#B8C4D0] rounded bg-white max-w-[200px]"
              >
                <option value="ALL">All Expense Categories</option>
                {expenseGLAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} · {a.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={exportExpensesCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D2D3E] bg-white border border-[#B8C4D0] rounded hover:bg-[#F5F6F7] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export Expenses CSV
            </button>
          </div>

          <div className="sap-tile overflow-hidden">
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">Expense ID</th>
                    <th className="text-left">Date</th>
                    <th className="text-left">Department</th>
                    <th className="text-left">Cost Centre</th>
                    <th className="text-left">Expense Category</th>
                    <th className="text-left">Description</th>
                    <th className="text-right">Amount (₹)</th>
                    <th className="text-left">Reference Number</th>
                    <th className="text-left">GL Doc #</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredExpenseRecords.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-6 py-10 text-center text-slate-500">
                        No cost centre expenses match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredExpenseRecords.map((r, idx) => (
                      <tr key={`${r.glDocNo}-${r.expenseId}-${idx}`} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {r.expenseId}
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-600 whitespace-nowrap">
                          {formatDateIN(r.date)}
                        </td>
                        <td className="px-3 py-3 font-medium text-slate-800 whitespace-nowrap">
                          {r.department}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-mono font-semibold text-[#0A6ED1]">
                            {r.costCentreId}
                          </div>
                          <div className="text-[11px] text-slate-500">{r.costCentreName}</div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-900">{r.expenseCategory}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            GL {r.expenseAccountCode}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-slate-800 max-w-[240px]">
                          {r.description}
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-right text-slate-900 tabular-nums whitespace-nowrap">
                          {formatINR(r.amount)}
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-700 whitespace-nowrap">
                          {r.referenceNumber}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#0A6ED1] whitespace-nowrap">
                          {r.glDocNo}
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

      {/* MODAL: RECORD COST CENTRE EXPENSE (Connected to GL Engine) */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Record Cost Centre Expense (CO → General Ledger)
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                  Debit Expense Category (Cost Centre) · Credit Cash/Bank or Accrued Liability
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRecordExpense} className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Expense Date *</label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Department (Auto)</label>
                  <input
                    type="text"
                    readOnly
                    value={selectedExpenseCC?.department || '—'}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-slate-50 font-medium text-slate-700"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Cost Centre *</label>
                  <select
                    value={expCostCentreId}
                    onChange={(e) => {
                      setExpCostCentreId(e.target.value);
                      setExpRef(generateUniqueExpenseRef(e.target.value));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    {activeCostCentres.map((cc) => (
                      <option key={cc.id} value={cc.id}>
                        {cc.id} · {cc.name} ({cc.department})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Expense Category (GL) *
                  </label>
                  <select
                    value={expAccountCode}
                    onChange={(e) => setExpAccountCode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    {expenseGLAccounts.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    placeholder="25000"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Credit / Settlement Account *
                  </label>
                  <select
                    value={expCreditAccountCode}
                    onChange={(e) => setExpCreditAccountCode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    {settlementAccounts.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700">Reference Number *</label>
                  <button
                    type="button"
                    onClick={() => setExpRef(generateUniqueExpenseRef(expCostCentreId))}
                    className="inline-flex items-center gap-1 text-[11px] text-[#0A6ED1] hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Generate Ref
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={expRef}
                  onChange={(e) => setExpRef(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Description *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Q3 Recruitment & Onboarding Workshop Expenses"
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>

              {lastMutationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="font-semibold text-red-900">Expense Posting Rejected</div>
                    <div className="mt-0.5">{lastMutationError}</div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-[#0A6ED1] text-white font-semibold rounded-md hover:bg-[#0052B4] cursor-pointer"
                >
                  {submitting ? 'Posting Expense...' : 'Post Expense to GL'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT COST CENTRE (KS01) */}
      {ccModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                {ccModalMode === 'create'
                  ? 'Create Cost Centre (KS01) & Assign Budget'
                  : `Edit Cost Centre (${ccId})`}
              </h3>
              <button
                type="button"
                onClick={() => setCcModalOpen(false)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCostCentre} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Cost Centre ID *</label>
                  <input
                    type="text"
                    required
                    disabled={ccModalMode === 'edit'}
                    value={ccId}
                    onChange={(e) => setCcId(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Department *</label>
                  <select
                    required
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    {REQUIRED_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Cost Centre Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Digital Brand & Performance Marketing"
                  value={ccName}
                  onChange={(e) => setCcName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Responsible Manager *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Priya Deshmukh"
                  value={manager}
                  onChange={(e) => setManager(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Annual Budget (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={annualBudget}
                    onChange={(e) => setAnnualBudget(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">YTD Budget (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={ytdBudget}
                    onChange={(e) => setYtdBudget(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
              </div>
              {lastMutationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="font-semibold text-red-900">Cost Centre Save Rejected</div>
                    <div className="mt-0.5">{lastMutationError}</div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCcModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-[#0A6ED1] text-white font-semibold rounded-md hover:bg-[#0052B4] cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Save Cost Centre'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
