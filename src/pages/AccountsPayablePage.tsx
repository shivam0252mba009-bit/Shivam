import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  Eye,
  Plus,
  RefreshCw,
  Search,
  ToggleLeft,
  ToggleRight,
  X,
} from 'lucide-react';
import { useFico } from '../context/FicoContext.tsx';
import { InvoiceStatus, SupplyType, Vendor } from '../types/fico.ts';
import { formatDateIN, formatINR, round2, todayISO } from '../utils/format.ts';

type APTab = 'invoices' | 'payments' | 'vendors' | 'reports';

export const AccountsPayablePage: React.FC = () => {
  const {
    state,
    createAPInvoice,
    payAPInvoice,
    createVendor,
    updateVendor,
    canPerformAction,
    lastMutationError,
    clearLastMutationError,
  } = useFico();

  const [activeTab, setActiveTab] = useState<APTab>('invoices');

  // Invoice filters & modals
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'ALL' | InvoiceStatus>('ALL');
  const [invoiceVendorFilter, setInvoiceVendorFilter] = useState<string>('ALL');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [viewInvoiceId, setViewInvoiceId] = useState<string | null>(null);

  // Payment modal & search
  const [paymentSearch, setPaymentSearch] = useState('');
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [selectedPayInvoiceId, setSelectedPayInvoiceId] = useState<string>('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [bankAccountCode, setBankAccountCode] = useState('110100');
  const [paymentRef, setPaymentRef] = useState('');

  // Vendor Master filters & modals
  const [vendorSearch, setVendorSearch] = useState('');
  const [vendorStatusFilter, setVendorStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [vendorModalMode, setVendorModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingVendorId, setEditingVendorId] = useState<string | null>(null);
  const [viewVendorId, setViewVendorId] = useState<string | null>(null);

  // Create AP Invoice Form State
  const [invVendorId, setInvVendorId] = useState('V-1001');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState('2026-12-31');
  const [expenseAccountCode, setExpenseAccountCode] = useState('510100');
  const [costCentreId, setCostCentreId] = useState('CC-200');
  const [baseAmount, setBaseAmount] = useState('');
  const [gstRatePct, setGstRatePct] = useState('18');
  const [supplyType, setSupplyType] = useState<SupplyType>('INTRA_STATE');
  const [description, setDescription] = useState('');

  // Vendor Form State
  const [vIdInput, setVIdInput] = useState('');
  const [vName, setVName] = useState('');
  const [vContact, setVContact] = useState('');
  const [vEmail, setVEmail] = useState('');
  const [vAddress, setVAddress] = useState('');
  const [vGstin, setVGstin] = useState('');
  const [vOpeningBalance, setVOpeningBalance] = useState('0');
  const [vTerms, setVTerms] = useState('30');
  const [vActive, setVActive] = useState(true);

  const [submitting, setSubmitting] = useState(false);

  const openInvoices = useMemo(
    () => (state ? state.apInvoices.filter((i) => i.balanceDue > 0) : []),
    [state]
  );

  const overdueInvoices = useMemo(
    () => (state ? state.apInvoices.filter((i) => i.status === 'Overdue') : []),
    [state]
  );

  const filteredInvoices = useMemo(() => {
    if (!state) return [];
    const q = invoiceSearch.trim().toLowerCase();
    return state.apInvoices.filter((inv) => {
      if (invoiceStatusFilter !== 'ALL' && inv.status !== invoiceStatusFilter) return false;
      if (invoiceVendorFilter !== 'ALL' && inv.vendorId !== invoiceVendorFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.vendorName.toLowerCase().includes(q) ||
        inv.description.toLowerCase().includes(q) ||
        inv.glDocumentNumber.toLowerCase().includes(q)
      );
    });
  }, [state, invoiceStatusFilter, invoiceVendorFilter, invoiceSearch]);

  const paymentHistory = useMemo(() => {
    if (!state) return [];
    const invoiceById = new Map(state.apInvoices.map((inv) => [inv.id, inv]));
    const accMap = new Map(state.accounts.map((a) => [a.code, a.name]));
    const q = paymentSearch.trim().toLowerCase();

    return state.journalEntries
      .filter((doc) => doc.documentType === 'KZ' && doc.status !== 'Draft')
      .map((doc) => {
        const inv = doc.subledgerRefId ? invoiceById.get(doc.subledgerRefId) : undefined;
        const creditLine = doc.lines.find((l) => l.credit > 0);
        const amount = doc.lines.reduce((s, l) => s + l.debit, 0);
        return {
          docId: doc.id,
          glDocNo: doc.documentNumber,
          paymentDate: doc.postingDate,
          paymentRef: doc.reference,
          vendorName: inv?.vendorName || doc.headerText.replace('Vendor Payment: ', ''),
          vendorId: inv?.vendorId || '—',
          invoiceNumber: inv?.invoiceNumber || doc.subledgerRefId || '—',
          bankCode: creditLine?.accountCode || '110100',
          bankName:
            (creditLine && accMap.get(creditLine.accountCode)) ||
            creditLine?.accountName ||
            'Bank Account',
          amount,
          actorRole: doc.postedByRole,
          status: doc.status,
        };
      })
      .filter((p) => {
        if (!q) return true;
        return (
          p.paymentRef.toLowerCase().includes(q) ||
          p.vendorName.toLowerCase().includes(q) ||
          p.invoiceNumber.toLowerCase().includes(q) ||
          p.glDocNo.toLowerCase().includes(q)
        );
      });
  }, [state, paymentSearch]);

  const vendorWiseSummary = useMemo(() => {
    if (!state) return [];
    return state.vendors.map((v) => {
      const vInvoices = state.apInvoices.filter((i) => i.vendorId === v.id);
      const totalInvoiced = round2(vInvoices.reduce((s, i) => s + i.totalAmount, 0));
      const totalPaid = round2(vInvoices.reduce((s, i) => s + i.paidAmount, 0));
      const outstanding = round2(vInvoices.reduce((s, i) => s + i.balanceDue, 0));
      const overdueAmt = round2(
        vInvoices.filter((i) => i.status === 'Overdue').reduce((s, i) => s + i.balanceDue, 0)
      );
      const overdueCount = vInvoices.filter((i) => i.status === 'Overdue').length;
      return {
        vendor: v,
        invoiceCount: vInvoices.length,
        totalInvoiced,
        totalPaid,
        outstanding,
        overdueAmt,
        overdueCount,
      };
    });
  }, [state]);

  const filteredVendors = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase();
    return vendorWiseSummary.filter(({ vendor }) => {
      if (vendorStatusFilter === 'ACTIVE' && !vendor.isActive) return false;
      if (vendorStatusFilter === 'INACTIVE' && vendor.isActive) return false;
      if (!q) return true;
      return (
        vendor.id.toLowerCase().includes(q) ||
        vendor.name.toLowerCase().includes(q) ||
        vendor.gstin.toLowerCase().includes(q) ||
        vendor.email.toLowerCase().includes(q) ||
        vendor.contactNumber.toLowerCase().includes(q) ||
        vendor.address.toLowerCase().includes(q)
      );
    });
  }, [vendorWiseSummary, vendorSearch, vendorStatusFilter]);

  if (!state) return null;

  const canModifyAP = canPerformAction('AP');
  const activeVendors = state.vendors.filter((v) => v.isActive);
  const debitableAccounts = state.accounts.filter(
    (a) =>
      a.isActive &&
      (a.type === 'Expenses' ||
        (a.type === 'Assets' && !a.isControlAccount && a.category !== 'Cash & Bank'))
  );
  const bankAccounts = state.accounts.filter((a) => a.category === 'Cash & Bank' && a.isActive);
  const selectedDebitAccount = state.accounts.find((a) => a.code === expenseAccountCode);

  const selectedPayInvoice =
    state.apInvoices.find((i) => i.id === selectedPayInvoiceId) || null;
  const inspectedInvoice = state.apInvoices.find((i) => i.id === viewInvoiceId) || null;
  const inspectedVendorSummary =
    vendorWiseSummary.find((v) => v.vendor.id === viewVendorId) || null;

  const generateUniquePayRef = (invNum: string) => {
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `NEFT-${invNum.replace(/[^A-Za-z0-9]/g, '').slice(0, 8)}-${rand}`;
  };

  const inferSupplyTypeForVendor = (vendorId: string): SupplyType => {
    const compState = (state.settings.gstin || '27').slice(0, 2);
    const v = state.vendors.find((item) => item.id === vendorId);
    const vState = (v?.gstin || '').trim().slice(0, 2);
    return vState && vState === compState ? 'INTRA_STATE' : 'INTER_STATE';
  };

  const openCreateInvoiceModal = (presetVendorId?: string) => {
    clearLastMutationError();
    const defaultVendor =
      presetVendorId && activeVendors.some((v) => v.id === presetVendorId)
        ? presetVendorId
        : activeVendors[0]?.id || state.vendors[0]?.id || 'V-1001';
    setInvVendorId(defaultVendor);
    setSupplyType(inferSupplyTypeForVendor(defaultVendor));
    setInvoiceNumber('');
    setInvoiceDate(todayISO());
    setDueDate('2026-12-31');
    setBaseAmount('');
    setDescription('');
    setInvoiceModalOpen(true);
  };

  const openPayModalForInvoice = (invId?: string) => {
    clearLastMutationError();
    const target =
      (invId ? state.apInvoices.find((i) => i.id === invId) : openInvoices[0]) || null;
    if (!target) {
      setSelectedPayInvoiceId('');
      setPaymentAmount('');
      setPaymentRef(`NEFT-${Date.now().toString().slice(-6)}`);
    } else {
      setSelectedPayInvoiceId(target.id);
      setPaymentAmount(String(target.balanceDue));
      setPaymentRef(generateUniquePayRef(target.invoiceNumber));
    }
    setPaymentDate(todayISO());
    setBankAccountCode(bankAccounts[0]?.code || '110100');
    setPayModalOpen(true);
  };

  const openCreateVendorModal = () => {
    clearLastMutationError();
    setVendorModalMode('create');
    setEditingVendorId(null);
    setVIdInput('');
    setVName('');
    setVContact('');
    setVEmail('');
    setVAddress('');
    setVGstin('');
    setVOpeningBalance('0');
    setVTerms('30');
    setVActive(true);
  };

  const openEditVendorModal = (v: Vendor) => {
    clearLastMutationError();
    setVendorModalMode('edit');
    setEditingVendorId(v.id);
    setVIdInput(v.id);
    setVName(v.name);
    setVContact(v.contactNumber);
    setVEmail(v.email);
    setVAddress(v.address);
    setVGstin(v.gstin);
    setVOpeningBalance(String(v.openingBalance));
    setVTerms(String(v.paymentTermsDays));
    setVActive(v.isActive);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    const ok = await createAPInvoice({
      vendorId: invVendorId,
      invoiceNumber,
      invoiceDate,
      dueDate,
      expenseAccountCode,
      costCentreId: selectedDebitAccount?.requiresCostCentre ? costCentreId : costCentreId || undefined,
      baseAmount: Number(baseAmount),
      gstRatePct: Number(gstRatePct),
      supplyType,
      description,
    });
    setSubmitting(false);
    if (ok) {
      setInvoiceModalOpen(false);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPayInvoice || submitting) return;
    setSubmitting(true);
    const ok = await payAPInvoice({
      invoiceId: selectedPayInvoice.id,
      paymentAmount: Number(paymentAmount),
      paymentDate,
      bankAccountCode,
      paymentRef,
    });
    setSubmitting(false);
    if (ok) {
      setPayModalOpen(false);
    }
  };

  const handleVendorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    let ok = false;
    if (vendorModalMode === 'create') {
      ok = await createVendor({
        id: vIdInput.trim() || undefined,
        name: vName,
        contactNumber: vContact,
        email: vEmail,
        address: vAddress,
        gstin: vGstin,
        openingBalance: Number(vOpeningBalance) || 0,
        paymentTermsDays: Number(vTerms) || 30,
        isActive: vActive,
      });
    } else if (vendorModalMode === 'edit' && editingVendorId) {
      ok = await updateVendor(editingVendorId, {
        name: vName,
        contactNumber: vContact,
        email: vEmail,
        address: vAddress,
        gstin: vGstin,
        paymentTermsDays: Number(vTerms) || 30,
        isActive: vActive,
      });
    }
    setSubmitting(false);
    if (ok) {
      setVendorModalMode(null);
    }
  };

  const toggleVendorStatus = async (v: Vendor) => {
    if (!canModifyAP) return;
    await updateVendor(v.id, { isActive: !v.isActive });
  };

  const exportVendorReportCSV = () => {
    let csv =
      'Vendor ID,Vendor Name,Status,GSTIN,Payment Terms (Days),Invoices Count,Total Invoiced (INR),Total Paid (INR),Outstanding Balance (INR),Overdue Amount (INR)\n';
    for (const row of vendorWiseSummary) {
      csv += `"${row.vendor.id}","${row.vendor.name.replace(/"/g, '""')}","${
        row.vendor.isActive ? 'Active' : 'Inactive'
      }","${row.vendor.gstin}",${row.vendor.paymentTermsDays},${row.invoiceCount},${row.totalInvoiced.toFixed(
        2
      )},${row.totalPaid.toFixed(2)},${row.outstanding.toFixed(2)},${row.overdueAmt.toFixed(2)}\n`;
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Orane_${state.settings.companyCode}_Vendor_Outstanding_Report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalBilled = round2(state.apInvoices.reduce((s, i) => s + i.totalAmount, 0));
  const totalPaid = round2(state.apInvoices.reduce((s, i) => s + i.paidAmount, 0));
  const totalOutstanding = round2(state.apInvoices.reduce((s, i) => s + i.balanceDue, 0));

  const getStatusClass = (status: InvoiceStatus) => {
    if (status === 'Paid') return 'text-emerald-700';
    if (status === 'Overdue') return 'text-red-600 font-semibold';
    if (status === 'Partially Paid') return 'text-[#0A6ED1] font-medium';
    return 'text-amber-700';
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary linked to GL Control 210000 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Total Vendor Liabilities (GL 210000)</div>
          <div className="font-mono font-semibold text-xl text-[#1D2D3E] mt-1 tabular-nums">
            {formatINR(state.computed.kpis.accountsPayableBalance)}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1 tabular-nums">
            Total Billed YTD: {formatINR(totalBilled)}
          </div>
        </div>

        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Total Paid Amount</div>
          <div className="font-mono font-semibold text-xl text-[#107E3E] mt-1 tabular-nums">
            {formatINR(totalPaid)}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">
            {paymentHistory.length} Clearing Payments (KZ)
          </div>
        </div>

        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Outstanding Payable Balance</div>
          <div className="font-mono font-semibold text-xl text-[#1D2D3E] mt-1 tabular-nums">
            {formatINR(totalOutstanding)}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">
            {openInvoices.length} Open / Partially Paid Invoices
          </div>
        </div>

        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Overdue Invoices</div>
          <div className="font-mono font-semibold text-xl text-[#BB0000] mt-1 tabular-nums">
            {formatINR(state.computed.kpis.overduePayables)}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">
            {overdueInvoices.length} Invoice{overdueInvoices.length === 1 ? '' : 's'} past due date
          </div>
        </div>
      </div>

      {/* SAP Fiori IconTabBar & Global AP Actions */}
      <div className="sap-tile p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="sap-tab-bar">
          {(
            [
              ['invoices', `Vendor Invoices (${state.apInvoices.length})`],
              ['payments', `Vendor Payments (${paymentHistory.length})`],
              ['vendors', `Vendor Master (${state.vendors.length})`],
              ['reports', 'Vendor Reports'],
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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canModifyAP}
            onClick={openCreateVendorModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D2D3E] bg-white border border-[#BCC7D1] hover:bg-[#F2F4F7] disabled:opacity-40 rounded cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5" /> Add Vendor (XK01)
          </button>
          <button
            type="button"
            disabled={!canModifyAP || openInvoices.length === 0}
            onClick={() => openPayModalForInvoice()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0A6ED1] bg-[#EBF5FF] border border-[#0A6ED1]/30 hover:bg-[#DBEAFE] disabled:opacity-40 rounded cursor-pointer"
          >
            <CreditCard className="w-3.5 h-3.5" /> Outgoing Payment (F-53)
          </button>
          <button
            type="button"
            disabled={!canModifyAP || activeVendors.length === 0}
            onClick={() => openCreateInvoiceModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] disabled:bg-slate-300 rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Post Vendor Invoice (FB60)
          </button>
        </div>
      </div>

      {/* TAB 1: VENDOR INVOICES */}
      {activeTab === 'invoices' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search invoice #, vendor, description..."
                  value={invoiceSearch}
                  onChange={(e) => setInvoiceSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
                />
              </div>

              <select
                value={invoiceVendorFilter}
                onChange={(e) => setInvoiceVendorFilter(e.target.value)}
                aria-label="Filter Invoices by Vendor"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white max-w-[220px]"
              >
                <option value="ALL">All Vendors</option>
                {state.vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id} · {v.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ALL', 'Unpaid', 'Partially Paid', 'Overdue', 'Paid'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setInvoiceStatusFilter(status)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    invoiceStatusFilter === status
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status === 'ALL' ? 'All' : status}
                </button>
              ))}
            </div>
          </div>

          <div className="sap-tile overflow-hidden">
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left px-4 py-2.5">Invoice No.</th>
                    <th className="text-left px-3 py-2.5">Vendor Name</th>
                    <th className="text-left px-3 py-2.5">Invoice / Due Date</th>
                    <th className="text-right px-3 py-2.5">Invoice Amt (₹)</th>
                    <th className="text-right px-3 py-2.5">Tax Amt (₹)</th>
                    <th className="text-right px-3 py-2.5">Total Amt (₹)</th>
                    <th className="text-right px-3 py-2.5">Outstanding (₹)</th>
                    <th className="text-left px-3 py-2.5">Payment Status</th>
                    <th className="text-right px-4 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-6 py-10 text-center text-slate-500">
                        No vendor invoices match the selected criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-[#0A6ED1]">
                          <div>{inv.invoiceNumber}</div>
                          <div className="text-[10px] font-normal text-slate-400">
                            GL: {inv.glDocumentNumber}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-900">{inv.vendorName}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[230px]">
                            {inv.description}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-600 whitespace-nowrap">
                          <div>{formatDateIN(inv.invoiceDate)}</div>
                          <div
                            className={`text-[11px] ${
                              inv.status === 'Overdue' ? 'text-red-600 font-medium' : 'text-slate-400'
                            }`}
                          >
                            Due {formatDateIN(inv.dueDate)}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-right text-slate-700 tabular-nums">
                          {formatINR(inv.baseAmount)}
                        </td>
                        <td className="px-3 py-3 font-mono text-right text-slate-600 tabular-nums">
                          {formatINR(inv.gstAmount)}
                        </td>
                        <td className="px-3 py-3 font-mono font-medium text-right text-slate-900 tabular-nums">
                          {formatINR(inv.totalAmount)}
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-right text-slate-900 tabular-nums">
                          {formatINR(inv.balanceDue)}
                        </td>
                        <td className="px-3 py-3">
                          <span className={`text-xs ${getStatusClass(inv.status)}`}>
                            {inv.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewInvoiceId(inv.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" /> View
                            </button>
                            {inv.balanceDue > 0 ? (
                              <button
                                type="button"
                                disabled={!canModifyAP}
                                onClick={() => openPayModalForInvoice(inv.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0A6ED1] border border-[#0A6ED1]/30 bg-[#EFF6FF] hover:bg-[#DBEAFE] disabled:opacity-40 rounded transition-colors cursor-pointer"
                              >
                                <CreditCard className="w-3 h-3" /> Pay
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Settled
                              </span>
                            )}
                          </div>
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

      {/* TAB 2: VENDOR PAYMENTS & HISTORY */}
      {activeTab === 'payments' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[240px] flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search payment ref, GL doc #, vendor, invoice..."
                value={paymentSearch}
                onChange={(e) => setPaymentSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
              />
            </div>
            <div className="text-xs text-slate-600 font-mono">
              Dr Accounts Payable (210000) / Cr Bank Account
            </div>
          </div>

          <div className="sap-tile overflow-hidden">
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left px-4 py-2.5">Payment Date</th>
                    <th className="text-left px-3 py-2.5">Payment Ref (UTR)</th>
                    <th className="text-left px-3 py-2.5">GL Doc No.</th>
                    <th className="text-left px-3 py-2.5">Vendor</th>
                    <th className="text-left px-3 py-2.5">Invoice Settled</th>
                    <th className="text-left px-3 py-2.5">Bank Account</th>
                    <th className="text-right px-4 py-2.5">Amount Paid (₹)</th>
                    <th className="text-left px-3 py-2.5">Posted By</th>
                  </tr>
                </thead>
                <tbody>
                  {paymentHistory.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-slate-500">
                        No vendor payments match the search filter.
                      </td>
                    </tr>
                  ) : (
                    paymentHistory.map((p) => (
                      <tr key={p.docId} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                          {formatDateIN(p.paymentDate)}
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-slate-900">
                          {p.paymentRef}
                        </td>
                        <td className="px-3 py-3 font-mono text-[#0A6ED1]">{p.glDocNo}</td>
                        <td className="px-3 py-3 font-medium text-slate-900">{p.vendorName}</td>
                        <td className="px-3 py-3 font-mono text-slate-700">{p.invoiceNumber}</td>
                        <td className="px-3 py-3 text-slate-700">
                          <span className="font-mono text-slate-500 mr-1">{p.bankCode}</span>
                          {p.bankName}
                        </td>
                        <td className="px-4 py-3 font-mono font-semibold text-right text-emerald-700 tabular-nums">
                          {formatINR(p.amount)}
                        </td>
                        <td className="px-3 py-3 text-slate-600">{p.actorRole}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: VENDOR MASTER */}
      {activeTab === 'vendors' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[240px] flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search Vendor ID, name, GSTIN, email, phone..."
                value={vendorSearch}
                onChange={(e) => setVendorSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setVendorStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    vendorStatusFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'All Vendors' : st === 'ACTIVE' ? 'Active' : 'Inactive'}
                </button>
              ))}
            </div>
          </div>

          <div className="sap-tile overflow-hidden">
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left px-4 py-2.5">Vendor ID</th>
                    <th className="text-left px-3 py-2.5">Vendor Name &amp; Address</th>
                    <th className="text-left px-3 py-2.5">Contact &amp; Email</th>
                    <th className="text-left px-3 py-2.5">GSTIN</th>
                    <th className="text-right px-3 py-2.5">Opening Bal (₹)</th>
                    <th className="text-right px-3 py-2.5">Outstanding (₹)</th>
                    <th className="text-center px-3 py-2.5">Terms</th>
                    <th className="text-left px-3 py-2.5">Status</th>
                    <th className="text-right px-4 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVendors.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-6 py-10 text-center text-slate-500">
                        No vendors match your search or status filter.
                      </td>
                    </tr>
                  ) : (
                    filteredVendors.map(({ vendor, outstanding }) => (
                      <tr key={vendor.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-[#0A6ED1]">
                          {vendor.id}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-900">{vendor.name}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[250px]">
                            {vendor.address}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-mono text-slate-700">{vendor.contactNumber}</div>
                          <div className="text-[11px] text-slate-500">{vendor.email}</div>
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-700">{vendor.gstin}</td>
                        <td className="px-3 py-3 font-mono text-right text-slate-600 tabular-nums">
                          {formatINR(vendor.openingBalance)}
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-right text-slate-900 tabular-nums">
                          {formatINR(outstanding)}
                        </td>
                        <td className="px-3 py-3 font-mono text-center text-slate-600">
                          Net {vendor.paymentTermsDays}d
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`text-xs font-medium ${
                              vendor.isActive ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {vendor.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {vendor.isActive && canModifyAP && (
                              <button
                                type="button"
                                onClick={() => openCreateInvoiceModal(vendor.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#0A6ED1] border border-[#0A6ED1]/30 bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded cursor-pointer"
                              >
                                <Plus className="w-3 h-3" /> Invoice
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setViewVendorId(vendor.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" /> Details
                            </button>
                            <button
                              type="button"
                              disabled={!canModifyAP}
                              onClick={() => openEditVendorModal(vendor)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0A6ED1] border border-blue-200 rounded hover:bg-blue-50 disabled:opacity-40 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" /> Edit
                            </button>
                            <button
                              type="button"
                              disabled={!canModifyAP}
                              onClick={() => toggleVendorStatus(vendor)}
                              title={vendor.isActive ? 'Deactivate Vendor' : 'Activate Vendor'}
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
                            >
                              {vendor.isActive ? (
                                <ToggleRight className="w-5 h-5 text-emerald-600" />
                              ) : (
                                <ToggleLeft className="w-5 h-5 text-slate-400" />
                              )}
                            </button>
                          </div>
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

      {/* TAB 4: VENDOR REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-5">
          {/* Vendor-wise Outstanding Balances */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                  Vendor-Wise Outstanding Balances &amp; Liability Summary (FBL1N)
                </h2>
                <p className="text-[11px] text-[#556B82] mt-0.5">
                  Reconciled with General Ledger Accounts Payable Control (210000):{' '}
                  <span className="font-mono font-semibold text-[#1D2D3E]">
                    {formatINR(state.computed.kpis.accountsPayableBalance)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={exportVendorReportCSV}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D2D3E] bg-white border border-[#B8C4D0] rounded hover:bg-[#F5F6F7] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export Report CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">Vendor ID</th>
                    <th className="text-left">Vendor Name</th>
                    <th className="text-left">Status</th>
                    <th className="text-right">Invoices</th>
                    <th className="text-right">Total Liabilities (₹)</th>
                    <th className="text-right">Total Paid (₹)</th>
                    <th className="text-right">Outstanding (₹)</th>
                    <th className="text-right">Overdue (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {vendorWiseSummary.map((row) => (
                    <tr key={row.vendor.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#0A6ED1]">
                        {row.vendor.id}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{row.vendor.name}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`text-xs font-medium ${
                            row.vendor.isActive ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {row.vendor.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-slate-700">
                        {row.invoiceCount}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                        {formatINR(row.totalInvoiced)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-emerald-700 tabular-nums">
                        {formatINR(row.totalPaid)}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-right text-slate-900 tabular-nums">
                        {formatINR(row.outstanding)}
                      </td>
                      <td
                        className={`px-4 py-2.5 font-mono font-semibold text-right tabular-nums ${
                          row.overdueAmt > 0 ? 'text-red-600' : 'text-slate-400'
                        }`}
                      >
                        {formatINR(row.overdueAmt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-semibold text-xs">
                  <tr>
                    <td colSpan={4} className="px-4 py-3 text-slate-900">
                      Total Across All Vendors
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-slate-900 tabular-nums">
                      {formatINR(totalBilled)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-emerald-700 tabular-nums">
                      {formatINR(totalPaid)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-slate-900 tabular-nums">
                      {formatINR(totalOutstanding)}
                    </td>
                    <td className="px-4 py-3 font-mono text-right text-red-600 tabular-nums">
                      {formatINR(state.computed.kpis.overduePayables)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Overdue Invoices Watchlist */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#BB0000]" />
                <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                  Overdue Vendor Invoices ({overdueInvoices.length})
                </h2>
              </div>
              <span className="font-mono text-xs font-semibold text-[#BB0000] tabular-nums">
                Overdue Total: {formatINR(state.computed.kpis.overduePayables)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">Invoice No.</th>
                    <th className="text-left">Vendor</th>
                    <th className="text-left">Due Date</th>
                    <th className="text-right">Total (₹)</th>
                    <th className="text-right">Overdue Balance (₹)</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overdueInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-8 text-center text-emerald-700">
                        No overdue vendor invoices at this time.
                      </td>
                    </tr>
                  ) : (
                    overdueInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                          {inv.invoiceNumber}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">{inv.vendorName}</td>
                        <td className="px-3 py-2.5 font-mono text-red-600 font-medium">
                          {formatDateIN(inv.dueDate)}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-right text-slate-700 tabular-nums">
                          {formatINR(inv.totalAmount)}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-right text-red-600 tabular-nums">
                          {formatINR(inv.balanceDue)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={!canModifyAP}
                            onClick={() => openPayModalForInvoice(inv.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0A6ED1] border border-[#0A6ED1]/30 bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded cursor-pointer"
                          >
                            <CreditCard className="w-3 h-3" /> Clear Now
                          </button>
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

      {/* MODAL: CREATE VENDOR INVOICE (FB60) */}
      {invoiceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Enter Vendor Invoice (FB60 · Doc Type KR)
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                  Debit Expense/Asset &amp; Input GST · Credit Accounts Payable (210000)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(false)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateInvoice} className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Active Vendor *</label>
                  <select
                    value={invVendorId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setInvVendorId(nextId);
                      setSupplyType(inferSupplyTypeForVendor(nextId));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    {activeVendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.id} · {v.name} ({v.gstin.slice(0, 2) === state.settings.gstin.slice(0, 2) ? 'Intra-State' : 'Inter-State'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Invoice Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. BPS-9921"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Invoice Date *</label>
                  <input
                    type="date"
                    required
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Due Date *</label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Expense or Asset GL Account *
                  </label>
                  <select
                    value={expenseAccountCode}
                    onChange={(e) => setExpenseAccountCode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    {debitableAccounts.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.code} · {a.name} ({a.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Cost Centre {selectedDebitAccount?.requiresCostCentre ? '*' : '(Optional)'}
                  </label>
                  <select
                    value={costCentreId}
                    required={Boolean(selectedDebitAccount?.requiresCostCentre)}
                    onChange={(e) => setCostCentreId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    {!selectedDebitAccount?.requiresCostCentre && (
                      <option value="">— Not Applicable —</option>
                    )}
                    {state.costCentres.map((cc) => (
                      <option key={cc.id} value={cc.id}>
                        {cc.id} · {cc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Invoice Amount (₹) *</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    placeholder="100000"
                    value={baseAmount}
                    onChange={(e) => setBaseAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Input Tax / GST (%)</label>
                  <select
                    value={gstRatePct}
                    onChange={(e) => setGstRatePct(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  >
                    <option value="18">18% GST</option>
                    <option value="12">12% GST</option>
                    <option value="5">5% GST</option>
                    <option value="0">0% Exempt (No GST)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    GST Supply Type (Academic Simulation)
                  </label>
                  <select
                    value={supplyType}
                    onChange={(e) => setSupplyType(e.target.value as SupplyType)}
                    disabled={Number(gstRatePct) === 0}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md disabled:bg-slate-100"
                  >
                    <option value="INTRA_STATE">Intra-State (CGST + SGST Split)</option>
                    <option value="INTER_STATE">Inter-State (IGST)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Description *</label>
                  <input
                    type="text"
                    required
                    placeholder="Supply of raw materials, IT services, or capital equipment"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              {Number(baseAmount) > 0 && (() => {
                const baseVal = round2(Number(baseAmount));
                const rateVal = Number(gstRatePct);
                const taxVal = round2((baseVal * rateVal) / 100);
                const cgstVal = supplyType === 'INTRA_STATE' && taxVal > 0 ? round2(taxVal / 2) : 0;
                const sgstVal = supplyType === 'INTRA_STATE' && taxVal > 0 ? round2(taxVal - cgstVal) : 0;
                const igstVal = supplyType === 'INTER_STATE' && taxVal > 0 ? taxVal : 0;
                const totalVal = round2(baseVal + taxVal);
                return (
                  <div className="bg-slate-50 border border-slate-200 rounded p-3 space-y-2">
                    <div className="font-mono flex flex-wrap justify-between gap-2 text-slate-700">
                      <span>
                        Taxable: {formatINR(baseVal)} + Tax: {formatINR(taxVal)}
                      </span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        Total Payable: {formatINR(totalVal)}
                      </span>
                    </div>
                    <div className="border-t border-slate-200 pt-2 text-[11px] text-slate-600 space-y-1">
                      <div className="font-semibold text-slate-700">
                        Auto-Generated GL Entry Preview (Document Type: KR)
                      </div>
                      <div className="flex justify-between font-mono tabular-nums">
                        <span>
                          Dr {expenseAccountCode} · {selectedDebitAccount?.name || 'Expense Account'}
                        </span>
                        <span className="text-slate-900 font-medium">{formatINR(baseVal)}</span>
                      </div>
                      {taxVal > 0 && supplyType === 'INTRA_STATE' && (
                        <>
                          <div className="flex justify-between font-mono tabular-nums">
                            <span>Dr 140110 · Input CGST Credit ({round2(rateVal / 2)}%)</span>
                            <span className="text-slate-900 font-medium">{formatINR(cgstVal)}</span>
                          </div>
                          <div className="flex justify-between font-mono tabular-nums">
                            <span>Dr 140120 · Input SGST Credit ({round2(rateVal / 2)}%)</span>
                            <span className="text-slate-900 font-medium">{formatINR(sgstVal)}</span>
                          </div>
                        </>
                      )}
                      {taxVal > 0 && supplyType === 'INTER_STATE' && (
                        <div className="flex justify-between font-mono tabular-nums">
                          <span>Dr 140130 · Input IGST Credit ({rateVal}%)</span>
                          <span className="text-slate-900 font-medium">{formatINR(igstVal)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-mono tabular-nums">
                        <span>Cr 210000 · Accounts Payable (Control)</span>
                        <span className="text-[#0A6ED1] font-semibold">{formatINR(totalVal)}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 pt-1">
                        Academic GST simulation: Input tax posts to dedicated tax asset accounts (never Expense).
                      </div>
                    </div>
                  </div>
                );
              })()}

              {lastMutationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="font-semibold text-red-900">Vendor Invoice Rejected</div>
                    <div className="mt-0.5">{lastMutationError}</div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setInvoiceModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-[#0A6ED1] text-white font-semibold rounded-md hover:bg-[#0052B4] cursor-pointer"
                >
                  {submitting ? 'Posting...' : 'Post Vendor Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VIEW INVOICE DETAILS */}
      {inspectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Display Vendor Invoice (FB03) · {inspectedInvoice.invoiceNumber}
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                  GL Document {inspectedInvoice.glDocumentNumber} · Status: {inspectedInvoice.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewInvoiceId(null)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-slate-50 border border-slate-200 rounded p-4">
                <div>
                  <div className="text-slate-500">Vendor</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{inspectedInvoice.vendorName}</div>
                </div>
                <div>
                  <div className="text-slate-500">Invoice Date</div>
                  <div className="font-mono text-slate-900 mt-0.5">
                    {formatDateIN(inspectedInvoice.invoiceDate)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Due Date</div>
                  <div className="font-mono text-slate-900 mt-0.5">
                    {formatDateIN(inspectedInvoice.dueDate)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Debit GL Account</div>
                  <div className="font-mono text-slate-900 mt-0.5">
                    {inspectedInvoice.expenseAccountCode}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Cost Centre</div>
                  <div className="font-mono text-slate-900 mt-0.5">
                    {inspectedInvoice.costCentreId || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Payment Status</div>
                  <div className={`mt-0.5 ${getStatusClass(inspectedInvoice.status)}`}>
                    {inspectedInvoice.status}
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <div className="text-slate-500">Description</div>
                  <div className="text-slate-900 mt-0.5">{inspectedInvoice.description}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                <div className="border border-slate-200 rounded p-3">
                  <div className="text-[11px] text-slate-500 font-sans">Invoice Amount</div>
                  <div className="font-semibold text-slate-900 mt-1">
                    {formatINR(inspectedInvoice.baseAmount)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-3">
                  <div className="text-[11px] text-slate-500 font-sans">
                    GST Tax ({inspectedInvoice.supplyType === 'INTER_STATE' ? 'IGST' : 'CGST+SGST'})
                  </div>
                  <div className="font-semibold text-slate-900 mt-1">
                    {formatINR(inspectedInvoice.gstAmount)}
                  </div>
                  {inspectedInvoice.gstAmount > 0 && (
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      {inspectedInvoice.supplyType === 'INTER_STATE'
                        ? `IGST: ${formatINR(inspectedInvoice.igstAmount ?? inspectedInvoice.gstAmount)}`
                        : `CGST: ${formatINR(inspectedInvoice.cgstAmount ?? round2(inspectedInvoice.gstAmount / 2))} · SGST: ${formatINR(inspectedInvoice.sgstAmount ?? round2(inspectedInvoice.gstAmount / 2))}`}
                    </div>
                  )}
                </div>
                <div className="border border-slate-200 rounded p-3">
                  <div className="text-[11px] text-slate-500 font-sans">Total Paid</div>
                  <div className="font-semibold text-emerald-700 mt-1">
                    {formatINR(inspectedInvoice.paidAmount)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-3">
                  <div className="text-[11px] text-slate-500 font-sans">Outstanding</div>
                  <div className="font-semibold text-slate-900 mt-1">
                    {formatINR(inspectedInvoice.balanceDue)}
                  </div>
                </div>
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-2">
                  Clearing Payment Documents ({inspectedInvoice.clearingDocuments.length})
                </div>
                {inspectedInvoice.clearingDocuments.length === 0 ? (
                  <div className="text-slate-500 border border-slate-200 rounded p-3">
                    No payments recorded against this invoice yet.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded divide-y divide-slate-100">
                    {inspectedInvoice.clearingDocuments.map((docNo) => {
                      const kz = state.journalEntries.find((d) => d.documentNumber === docNo);
                      const amt = kz ? kz.lines.reduce((s, l) => s + l.debit, 0) : 0;
                      return (
                        <div key={docNo} className="px-3 py-2 flex items-center justify-between">
                          <div>
                            <span className="font-mono font-semibold text-[#0A6ED1] mr-2">
                              {docNo}
                            </span>
                            <span className="font-mono text-slate-600">{kz?.reference}</span>
                          </div>
                          <div className="font-mono text-slate-700">
                            {kz ? formatDateIN(kz.postingDate) : ''} ·{' '}
                            <strong className="text-emerald-700">{formatINR(amt)}</strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-200 flex justify-end gap-2">
              {inspectedInvoice.balanceDue > 0 && canModifyAP && (
                <button
                  type="button"
                  onClick={() => {
                    const id = inspectedInvoice.id;
                    setViewInvoiceId(null);
                    openPayModalForInvoice(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] rounded-md cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" /> Record Payment
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewInvoiceId(null)}
                className="px-4 py-2 text-xs border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: RECORD VENDOR PAYMENT (Full or Partial, Select Invoice, Generate Ref) */}
      {payModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Post Outgoing Payment (F-53 · Doc Type KZ)
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                  Debit Accounts Payable (210000) · Credit Bank Account
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePaySubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Select Vendor Invoice *
                </label>
                <select
                  required
                  value={selectedPayInvoiceId}
                  onChange={(e) => {
                    const nextInv = state.apInvoices.find((i) => i.id === e.target.value);
                    setSelectedPayInvoiceId(e.target.value);
                    if (nextInv) {
                      setPaymentAmount(String(nextInv.balanceDue));
                      setPaymentRef(generateUniquePayRef(nextInv.invoiceNumber));
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                >
                  {openInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNumber} · {inv.vendorName} (Due: {formatINR(inv.balanceDue)})
                    </option>
                  ))}
                </select>
              </div>

              {selectedPayInvoice && (
                <div className="bg-slate-50 border border-slate-200 rounded p-3 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900">{selectedPayInvoice.vendorName}</div>
                    <div className="text-[11px] text-slate-500">
                      Status: {selectedPayInvoice.status} · Due {formatDateIN(selectedPayInvoice.dueDate)}
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-[11px] text-slate-500">Outstanding</div>
                    <div className="font-semibold text-slate-900">
                      {formatINR(selectedPayInvoice.balanceDue)}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700">Payment Amount (₹) *</label>
                  {selectedPayInvoice && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPaymentAmount(String(round2(selectedPayInvoice.balanceDue / 2)))
                        }
                        className="text-[11px] text-[#0A6ED1] hover:underline cursor-pointer"
                      >
                        50% Partial
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentAmount(String(selectedPayInvoice.balanceDue))}
                        className="text-[11px] text-[#0A6ED1] hover:underline cursor-pointer"
                      >
                        Full Balance
                      </button>
                    </div>
                  )}
                </div>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Bank Account *</label>
                <select
                  value={bankAccountCode}
                  onChange={(e) => setBankAccountCode(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                >
                  {bankAccounts.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.code} · {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-medium text-slate-700">Payment Reference *</label>
                    <button
                      type="button"
                      onClick={() =>
                        setPaymentRef(
                          generateUniquePayRef(selectedPayInvoice?.invoiceNumber || 'PAY')
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-[#0A6ED1] hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" /> Generate
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
              </div>

              {selectedPayInvoice && Number(paymentAmount) > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded p-3 space-y-1.5 text-[11px]">
                  <div className="font-semibold text-slate-700">
                    Auto-Generated Clearing Entry Preview (Document Type: KZ)
                  </div>
                  <div className="flex justify-between font-mono tabular-nums text-slate-700">
                    <span>Dr 210000 · Accounts Payable (Control)</span>
                    <span className="font-medium text-slate-900">
                      {formatINR(round2(Number(paymentAmount)))}
                    </span>
                  </div>
                  <div className="flex justify-between font-mono tabular-nums text-slate-700">
                    <span>
                      Cr {bankAccountCode} ·{' '}
                      {bankAccounts.find((b) => b.code === bankAccountCode)?.name || 'Bank Account'}
                    </span>
                    <span className="font-medium text-slate-900">
                      {formatINR(round2(Number(paymentAmount)))}
                    </span>
                  </div>
                  <div className="border-t border-slate-200 pt-1.5 flex justify-between font-mono tabular-nums">
                    <span className="font-sans text-slate-600">Remaining Invoice Balance After Posting</span>
                    <span className="font-semibold text-[#0A6ED1]">
                      {formatINR(
                        Math.max(0, round2(selectedPayInvoice.balanceDue - Number(paymentAmount)))
                      )}
                    </span>
                  </div>
                </div>
              )}

              {selectedPayInvoice && Number(paymentAmount) > selectedPayInvoice.balanceDue && (
                <div
                  role="alert"
                  className="flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-md text-[11px] text-amber-800"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Payment amount ({formatINR(Number(paymentAmount))}) exceeds remaining outstanding
                    balance ({formatINR(selectedPayInvoice.balanceDue)}). Overpayments will be
                    rejected by the accounting engine.
                  </span>
                </div>
              )}

              {lastMutationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="font-semibold text-red-900">Payment Rejected</div>
                    <div className="mt-0.5">{lastMutationError}</div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPayModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !selectedPayInvoice}
                  className="px-4 py-2 bg-[#0A6ED1] text-white font-semibold rounded-md hover:bg-[#0052B4] disabled:bg-slate-300 cursor-pointer"
                >
                  {submitting ? 'Posting Payment...' : 'Post Payment (KZ)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT VENDOR */}
      {vendorModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                {vendorModalMode === 'create'
                  ? 'Create Vendor Master (XK01)'
                  : `Change Vendor Master (XK02 · ${editingVendorId})`}
              </h3>
              <button
                type="button"
                onClick={() => setVendorModalMode(null)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleVendorSubmit} className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Vendor ID {vendorModalMode === 'create' ? '(Auto if blank)' : ''}
                  </label>
                  <input
                    type="text"
                    disabled={vendorModalMode === 'edit'}
                    placeholder="Auto (e.g. V-1006)"
                    value={vIdInput}
                    onChange={(e) => setVIdInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Vendor Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="Legal Vendor Name"
                    value={vName}
                    onChange={(e) => setVName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Contact Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="+91 20 2745 9000"
                    value={vContact}
                    onChange={(e) => setVContact(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="billing@vendor.in"
                    value={vEmail}
                    onChange={(e) => setVEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    GSTIN (Synthetic) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="27AAACO1234A1Z5"
                    value={vGstin}
                    onChange={(e) => setVGstin(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Payment Terms (Net Days) *
                  </label>
                  <select
                    value={vTerms}
                    onChange={(e) => setVTerms(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    <option value="0">Immediate (0 Days)</option>
                    <option value="15">Net 15 Days</option>
                    <option value="30">Net 30 Days</option>
                    <option value="45">Net 45 Days</option>
                    <option value="60">Net 60 Days</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Opening Balance (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={vendorModalMode === 'edit'}
                    value={vOpeningBalance}
                    onChange={(e) => setVOpeningBalance(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Vendor Status</label>
                  <select
                    value={vActive ? 'ACTIVE' : 'INACTIVE'}
                    onChange={(e) => setVActive(e.target.value === 'ACTIVE')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    <option value="ACTIVE">Active (Allowed to Bill)</option>
                    <option value="INACTIVE">Inactive (Blocked)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Address *</label>
                <input
                  type="text"
                  required
                  placeholder="Registered Office / Industrial Plot Address"
                  value={vAddress}
                  onChange={(e) => setVAddress(e.target.value)}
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
                    <div className="font-semibold text-red-900">Vendor Master Rejected</div>
                    <div className="mt-0.5">{lastMutationError}</div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setVendorModalMode(null)}
                  className="px-4 py-2 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-[#0A6ED1] text-white font-semibold rounded-md hover:bg-[#0052B4] cursor-pointer"
                >
                  {submitting
                    ? 'Saving...'
                    : vendorModalMode === 'create'
                      ? 'Save Vendor'
                      : 'Update Vendor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VIEW VENDOR DETAILS */}
      {inspectedVendorSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Display Vendor Master (XK03) · {inspectedVendorSummary.vendor.id} · {inspectedVendorSummary.vendor.name}
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                  GSTIN: {inspectedVendorSummary.vendor.gstin} · Status:{' '}
                  {inspectedVendorSummary.vendor.isActive ? 'Active' : 'Inactive'} · Net{' '}
                  {inspectedVendorSummary.vendor.paymentTermsDays} Days
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewVendorId(null)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded p-4">
                <div>
                  <div className="text-slate-500">Contact Number</div>
                  <div className="font-mono text-slate-900 mt-0.5">
                    {inspectedVendorSummary.vendor.contactNumber}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Email</div>
                  <div className="text-slate-900 mt-0.5">{inspectedVendorSummary.vendor.email}</div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-slate-500">Address</div>
                  <div className="text-slate-900 mt-0.5">{inspectedVendorSummary.vendor.address}</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 font-mono">
                <div className="border border-slate-200 rounded p-3">
                  <div className="text-[11px] font-sans text-slate-500">Total Billed</div>
                  <div className="font-semibold text-slate-900 mt-1">
                    {formatINR(inspectedVendorSummary.totalInvoiced)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-3">
                  <div className="text-[11px] font-sans text-slate-500">Total Paid</div>
                  <div className="font-semibold text-emerald-700 mt-1">
                    {formatINR(inspectedVendorSummary.totalPaid)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-3">
                  <div className="text-[11px] font-sans text-slate-500">Outstanding</div>
                  <div className="font-semibold text-slate-900 mt-1">
                    {formatINR(inspectedVendorSummary.outstanding)}
                  </div>
                </div>
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-2">Vendor Invoices</div>
                <div className="border border-slate-200 rounded divide-y divide-slate-100">
                  {state.apInvoices.filter((i) => i.vendorId === inspectedVendorSummary.vendor.id)
                    .length === 0 ? (
                    <div className="p-4 text-slate-500 text-center">
                      No invoices recorded for this vendor yet.
                    </div>
                  ) : (
                    state.apInvoices
                      .filter((i) => i.vendorId === inspectedVendorSummary.vendor.id)
                      .map((inv) => (
                        <div
                          key={inv.id}
                          className="px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-mono font-semibold text-[#0A6ED1] mr-2">
                              {inv.invoiceNumber}
                            </span>
                            <span className="text-slate-600">{inv.description}</span>
                          </div>
                          <div className="font-mono whitespace-nowrap">
                            <span className={`mr-3 font-sans ${getStatusClass(inv.status)}`}>
                              {inv.status}
                            </span>
                            <strong className="text-slate-900">{formatINR(inv.balanceDue)}</strong>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-200 flex justify-end gap-2">
              {canModifyAP && inspectedVendorSummary.vendor.isActive && (
                <button
                  type="button"
                  onClick={() => {
                    const id = inspectedVendorSummary.vendor.id;
                    setViewVendorId(null);
                    openCreateInvoiceModal(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] rounded-md cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> New Invoice for Vendor
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewVendorId(null)}
                className="px-4 py-2 text-xs border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
