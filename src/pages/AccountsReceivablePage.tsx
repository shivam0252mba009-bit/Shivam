import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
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
import { Customer, InvoiceStatus, SupplyType } from '../types/fico.ts';
import { formatDateIN, formatINR, round2, todayISO } from '../utils/format.ts';

type ARTab = 'invoices' | 'receipts' | 'customers' | 'reports';

export const AccountsReceivablePage: React.FC = () => {
  const {
    state,
    createARInvoice,
    receiveARPayment,
    createCustomer,
    updateCustomer,
    canPerformAction,
    lastMutationError,
    clearLastMutationError,
  } = useFico();

  const [activeTab, setActiveTab] = useState<ARTab>('invoices');

  // Invoice filters & modals
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'ALL' | InvoiceStatus>('ALL');
  const [invoiceCustomerFilter, setInvoiceCustomerFilter] = useState<string>('ALL');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [viewInvoiceId, setViewInvoiceId] = useState<string | null>(null);

  // Receipt modal & search
  const [receiptSearch, setReceiptSearch] = useState('');
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [selectedReceiptInvoiceId, setSelectedReceiptInvoiceId] = useState<string>('');
  const [receiptAmount, setReceiptAmount] = useState('');
  const [receiptDate, setReceiptDate] = useState(todayISO());
  const [bankAccountCode, setBankAccountCode] = useState('110100');
  const [receiptRef, setReceiptRef] = useState('');

  // Customer Master filters & modals
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerStatusFilter, setCustomerStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [customerModalMode, setCustomerModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [viewCustomerId, setViewCustomerId] = useState<string | null>(null);

  // Create AR Invoice Form State
  const [invCustomerId, setInvCustomerId] = useState('C-2001');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState('2026-12-31');
  const [revenueAccountCode, setRevenueAccountCode] = useState('410100');
  const [costCentreId, setCostCentreId] = useState('CC-200');
  const [baseAmount, setBaseAmount] = useState('');
  const [gstRatePct, setGstRatePct] = useState('18');
  const [supplyType, setSupplyType] = useState<SupplyType>('INTRA_STATE');
  const [description, setDescription] = useState('');

  // Customer Form State
  const [cIdInput, setCIdInput] = useState('');
  const [cName, setCName] = useState('');
  const [cContact, setCContact] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cGstin, setCGstin] = useState('');
  const [cOpeningBalance, setCOpeningBalance] = useState('0');
  const [cCreditLimit, setCCreditLimit] = useState('2500000');
  const [cTerms, setCTerms] = useState('30');
  const [cActive, setCActive] = useState(true);

  const [submitting, setSubmitting] = useState(false);

  const openInvoices = useMemo(
    () => (state ? state.arInvoices.filter((i) => i.balanceDue > 0) : []),
    [state]
  );

  const overdueInvoices = useMemo(
    () => (state ? state.arInvoices.filter((i) => i.status === 'Overdue') : []),
    [state]
  );

  const filteredInvoices = useMemo(() => {
    if (!state) return [];
    const q = invoiceSearch.trim().toLowerCase();
    return state.arInvoices.filter((inv) => {
      if (invoiceStatusFilter !== 'ALL' && inv.status !== invoiceStatusFilter) return false;
      if (invoiceCustomerFilter !== 'ALL' && inv.customerId !== invoiceCustomerFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.description.toLowerCase().includes(q) ||
        inv.glDocumentNumber.toLowerCase().includes(q)
      );
    });
  }, [state, invoiceStatusFilter, invoiceCustomerFilter, invoiceSearch]);

  const receiptHistory = useMemo(() => {
    if (!state) return [];
    const invoiceById = new Map(state.arInvoices.map((inv) => [inv.id, inv]));
    const accMap = new Map(state.accounts.map((a) => [a.code, a.name]));
    const q = receiptSearch.trim().toLowerCase();

    return state.journalEntries
      .filter((doc) => doc.documentType === 'DZ' && doc.status !== 'Draft')
      .map((doc) => {
        const inv = doc.subledgerRefId ? invoiceById.get(doc.subledgerRefId) : undefined;
        const debitLine = doc.lines.find((l) => l.debit > 0);
        const amount = doc.lines.reduce((s, l) => s + l.debit, 0);
        return {
          docId: doc.id,
          glDocNo: doc.documentNumber,
          receiptDate: doc.postingDate,
          receiptRef: doc.reference,
          customerName: inv?.customerName || doc.headerText.replace('Customer Receipt: ', ''),
          customerId: inv?.customerId || '—',
          invoiceNumber: inv?.invoiceNumber || doc.subledgerRefId || '—',
          bankCode: debitLine?.accountCode || '110100',
          bankName:
            (debitLine && accMap.get(debitLine.accountCode)) ||
            debitLine?.accountName ||
            'Bank Account',
          amount,
          actorRole: doc.postedByRole,
          status: doc.status,
        };
      })
      .filter((r) => {
        if (!q) return true;
        return (
          r.receiptRef.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          r.invoiceNumber.toLowerCase().includes(q) ||
          r.glDocNo.toLowerCase().includes(q)
        );
      });
  }, [state, receiptSearch]);

  const customerWiseSummary = useMemo(() => {
    if (!state) return [];
    return state.customers.map((c) => {
      const cInvoices = state.arInvoices.filter((i) => i.customerId === c.id);
      const totalBilled = round2(cInvoices.reduce((s, i) => s + i.totalAmount, 0));
      const totalCollected = round2(cInvoices.reduce((s, i) => s + i.receivedAmount, 0));
      const outstanding = round2(cInvoices.reduce((s, i) => s + i.balanceDue, 0));
      const overdueAmt = round2(
        cInvoices.filter((i) => i.status === 'Overdue').reduce((s, i) => s + i.balanceDue, 0)
      );
      const overdueCount = cInvoices.filter((i) => i.status === 'Overdue').length;
      return {
        customer: c,
        invoiceCount: cInvoices.length,
        totalBilled,
        totalCollected,
        outstanding,
        overdueAmt,
        overdueCount,
      };
    });
  }, [state]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customerWiseSummary.filter(({ customer }) => {
      if (customerStatusFilter === 'ACTIVE' && !customer.isActive) return false;
      if (customerStatusFilter === 'INACTIVE' && customer.isActive) return false;
      if (!q) return true;
      return (
        customer.id.toLowerCase().includes(q) ||
        customer.name.toLowerCase().includes(q) ||
        customer.gstin.toLowerCase().includes(q) ||
        customer.email.toLowerCase().includes(q) ||
        customer.contactNumber.toLowerCase().includes(q) ||
        customer.address.toLowerCase().includes(q)
      );
    });
  }, [customerWiseSummary, customerSearch, customerStatusFilter]);

  if (!state) return null;

  const canModifyAR = canPerformAction('AR');
  const activeCustomers = state.customers.filter((c) => c.isActive);
  const revenueAccounts = state.accounts.filter((a) => a.type === 'Revenue' && a.isActive);
  const bankAccounts = state.accounts.filter((a) => a.category === 'Cash & Bank' && a.isActive);

  const selectedReceiptInvoice =
    state.arInvoices.find((i) => i.id === selectedReceiptInvoiceId) || null;
  const inspectedInvoice = state.arInvoices.find((i) => i.id === viewInvoiceId) || null;
  const inspectedCustomerSummary =
    customerWiseSummary.find((c) => c.customer.id === viewCustomerId) || null;

  const generateUniqueReceiptRef = (invNum: string) => {
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `RTGS-${invNum.replace(/[^A-Za-z0-9]/g, '').slice(0, 8)}-${rand}`;
  };

  const inferSupplyTypeForCustomer = (customerId: string): SupplyType => {
    const compState = (state.settings.gstin || '27').slice(0, 2);
    const c = state.customers.find((item) => item.id === customerId);
    const cState = (c?.gstin || '').trim().slice(0, 2);
    return cState && cState === compState ? 'INTRA_STATE' : 'INTER_STATE';
  };

  const openCreateInvoiceModal = (presetCustomerId?: string) => {
    clearLastMutationError();
    const defaultCustomer =
      presetCustomerId && activeCustomers.some((c) => c.id === presetCustomerId)
        ? presetCustomerId
        : activeCustomers[0]?.id || state.customers[0]?.id || 'C-2001';
    setInvCustomerId(defaultCustomer);
    setSupplyType(inferSupplyTypeForCustomer(defaultCustomer));
    setInvoiceNumber('');
    setInvoiceDate(todayISO());
    setDueDate('2026-12-31');
    setRevenueAccountCode(revenueAccounts[0]?.code || '410100');
    setBaseAmount('');
    setDescription('');
    setInvoiceModalOpen(true);
  };

  const openReceiptModalForInvoice = (invId?: string) => {
    clearLastMutationError();
    const target =
      (invId ? state.arInvoices.find((i) => i.id === invId) : openInvoices[0]) || null;
    if (!target) {
      setSelectedReceiptInvoiceId('');
      setReceiptAmount('');
      setReceiptRef(`RTGS-${Date.now().toString().slice(-6)}`);
    } else {
      setSelectedReceiptInvoiceId(target.id);
      setReceiptAmount(String(target.balanceDue));
      setReceiptRef(generateUniqueReceiptRef(target.invoiceNumber));
    }
    setReceiptDate(todayISO());
    setBankAccountCode(bankAccounts[0]?.code || '110100');
    setReceiptModalOpen(true);
  };

  const openCreateCustomerModal = () => {
    clearLastMutationError();
    setCustomerModalMode('create');
    setEditingCustomerId(null);
    setCIdInput('');
    setCName('');
    setCContact('');
    setCEmail('');
    setCAddress('');
    setCGstin('');
    setCOpeningBalance('0');
    setCCreditLimit('2500000');
    setCTerms('30');
    setCActive(true);
  };

  const openEditCustomerModal = (c: Customer) => {
    clearLastMutationError();
    setCustomerModalMode('edit');
    setEditingCustomerId(c.id);
    setCIdInput(c.id);
    setCName(c.name);
    setCContact(c.contactNumber);
    setCEmail(c.email);
    setCAddress(c.address);
    setCGstin(c.gstin);
    setCOpeningBalance(String(c.openingBalance));
    setCCreditLimit(String(c.creditLimit));
    setCTerms(String(c.paymentTermsDays));
    setCActive(c.isActive);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    const ok = await createARInvoice({
      customerId: invCustomerId,
      invoiceNumber,
      invoiceDate,
      dueDate,
      revenueAccountCode,
      costCentreId: costCentreId || undefined,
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

  const handleReceiptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReceiptInvoice || submitting) return;
    setSubmitting(true);
    const ok = await receiveARPayment({
      invoiceId: selectedReceiptInvoice.id,
      receiptAmount: Number(receiptAmount),
      receiptDate,
      bankAccountCode,
      receiptRef,
    });
    setSubmitting(false);
    if (ok) {
      setReceiptModalOpen(false);
    }
  };

  const handleCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    let ok = false;
    if (customerModalMode === 'create') {
      ok = await createCustomer({
        id: cIdInput.trim() || undefined,
        name: cName,
        contactNumber: cContact,
        email: cEmail,
        address: cAddress,
        gstin: cGstin,
        openingBalance: Number(cOpeningBalance) || 0,
        creditLimit: Number(cCreditLimit) || 0,
        paymentTermsDays: Number(cTerms) || 30,
        isActive: cActive,
      });
    } else if (customerModalMode === 'edit' && editingCustomerId) {
      ok = await updateCustomer(editingCustomerId, {
        name: cName,
        contactNumber: cContact,
        email: cEmail,
        address: cAddress,
        gstin: cGstin,
        creditLimit: Number(cCreditLimit) || 0,
        paymentTermsDays: Number(cTerms) || 30,
        isActive: cActive,
      });
    }
    setSubmitting(false);
    if (ok) {
      setCustomerModalMode(null);
    }
  };

  const toggleCustomerStatus = async (c: Customer) => {
    if (!canModifyAR) return;
    await updateCustomer(c.id, { isActive: !c.isActive });
  };

  const exportCustomerReportCSV = () => {
    let csv =
      'Customer ID,Customer Name,Status,GSTIN,Credit Limit (INR),Invoices Count,Total Billed (INR),Total Collections (INR),Outstanding Balance (INR),Overdue Amount (INR)\n';
    for (const row of customerWiseSummary) {
      csv += `"${row.customer.id}","${row.customer.name.replace(/"/g, '""')}","${
        row.customer.isActive ? 'Active' : 'Inactive'
      }","${row.customer.gstin}",${row.customer.creditLimit.toFixed(2)},${row.invoiceCount},${row.totalBilled.toFixed(
        2
      )},${row.totalCollected.toFixed(2)},${row.outstanding.toFixed(2)},${row.overdueAmt.toFixed(2)}\n`;
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Orane_${state.settings.companyCode}_Customer_Receivables_Report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalBilled = round2(state.arInvoices.reduce((s, i) => s + i.totalAmount, 0));
  const totalCollected = round2(state.arInvoices.reduce((s, i) => s + i.receivedAmount, 0));
  const totalOutstanding = round2(state.arInvoices.reduce((s, i) => s + i.balanceDue, 0));

  const getStatusClass = (status: InvoiceStatus) => {
    if (status === 'Paid') return 'text-emerald-700';
    if (status === 'Overdue') return 'text-red-600 font-semibold';
    if (status === 'Partially Paid') return 'text-[#0A6ED1] font-medium';
    return 'text-amber-700';
  };

  const getAccountName = (code: string) =>
    state.accounts.find((a) => a.code === code)?.name || code;

  return (
    <div className="space-y-5">
      {/* KPI Summary linked to GL Control 120000 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Total Receivables (GL 120000)</div>
          <div className="font-mono font-semibold text-xl text-[#1D2D3E] mt-1 tabular-nums">
            {formatINR(state.computed.kpis.accountsReceivableBalance)}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1 tabular-nums">
            Total Billed YTD: {formatINR(totalBilled)}
          </div>
        </div>

        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Total Collections</div>
          <div className="font-mono font-semibold text-xl text-[#107E3E] mt-1 tabular-nums">
            {formatINR(totalCollected)}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">
            {receiptHistory.length} Clearing Receipts (DZ)
          </div>
        </div>

        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Outstanding Balances</div>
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
            {formatINR(state.computed.kpis.overdueReceivables)}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">
            {overdueInvoices.length} Invoice{overdueInvoices.length === 1 ? '' : 's'} past due date
          </div>
        </div>
      </div>

      {/* SAP Fiori IconTabBar & Global AR Actions */}
      <div className="sap-tile p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="sap-tab-bar">
          {(
            [
              ['invoices', `Customer Invoices (${state.arInvoices.length})`],
              ['receipts', `Customer Receipts (${receiptHistory.length})`],
              ['customers', `Customer Master (${state.customers.length})`],
              ['reports', 'Customer Reports'],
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
            disabled={!canModifyAR}
            onClick={openCreateCustomerModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D2D3E] bg-white border border-[#BCC7D1] hover:bg-[#F2F4F7] disabled:opacity-40 rounded cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5" /> Add Customer (XD01)
          </button>
          <button
            type="button"
            disabled={!canModifyAR || openInvoices.length === 0}
            onClick={() => openReceiptModalForInvoice()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#107E3E] bg-emerald-50 border border-[#107E3E]/30 hover:bg-emerald-100 disabled:opacity-40 rounded cursor-pointer"
          >
            <Banknote className="w-3.5 h-3.5" /> Incoming Receipt (F-28)
          </button>
          <button
            type="button"
            disabled={!canModifyAR || activeCustomers.length === 0}
            onClick={() => openCreateInvoiceModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] disabled:bg-slate-300 rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Post Customer Invoice (FB70)
          </button>
        </div>
      </div>

      {/* TAB 1: CUSTOMER INVOICES */}
      {activeTab === 'invoices' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search invoice #, customer, description..."
                  value={invoiceSearch}
                  onChange={(e) => setInvoiceSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
                />
              </div>

              <select
                value={invoiceCustomerFilter}
                onChange={(e) => setInvoiceCustomerFilter(e.target.value)}
                aria-label="Filter Invoices by Customer"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white max-w-[220px]"
              >
                <option value="ALL">All Customers</option>
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} · {c.name}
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
                    <th className="text-left px-3 py-2.5">Customer Name</th>
                    <th className="text-left px-3 py-2.5">Invoice / Due Date</th>
                    <th className="text-left px-3 py-2.5">Revenue Account</th>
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
                      <td colSpan={10} className="px-6 py-10 text-center text-slate-500">
                        No customer invoices match the selected criteria.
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
                          <div className="font-medium text-slate-900">{inv.customerName}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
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
                        <td className="px-3 py-3">
                          <div className="font-mono text-slate-700">{inv.revenueAccountCode}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                            {getAccountName(inv.revenueAccountCode)}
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
                                disabled={!canModifyAR}
                                onClick={() => openReceiptModalForInvoice(inv.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 border border-emerald-600/30 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 rounded transition-colors cursor-pointer"
                              >
                                <Banknote className="w-3 h-3" /> Receive
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Collected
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

      {/* TAB 2: CUSTOMER RECEIPTS & HISTORY */}
      {activeTab === 'receipts' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[240px] flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search receipt ref, GL doc #, customer, invoice..."
                value={receiptSearch}
                onChange={(e) => setReceiptSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
              />
            </div>
            <div className="text-xs text-slate-600 font-mono">
              Dr Bank Account / Cr Accounts Receivable (120000)
            </div>
          </div>

          <div className="sap-tile overflow-hidden">
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left px-4 py-2.5">Receipt Date</th>
                    <th className="text-left px-3 py-2.5">Receipt Ref (UTR)</th>
                    <th className="text-left px-3 py-2.5">GL Doc No.</th>
                    <th className="text-left px-3 py-2.5">Customer</th>
                    <th className="text-left px-3 py-2.5">Invoice Cleared</th>
                    <th className="text-left px-3 py-2.5">Deposit Bank Account</th>
                    <th className="text-right px-4 py-2.5">Amount Received (₹)</th>
                    <th className="text-left px-3 py-2.5">Posted By</th>
                  </tr>
                </thead>
                <tbody>
                  {receiptHistory.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-slate-500">
                        No customer receipts match the search filter.
                      </td>
                    </tr>
                  ) : (
                    receiptHistory.map((r) => (
                      <tr key={r.docId} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                          {formatDateIN(r.receiptDate)}
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-slate-900">
                          {r.receiptRef}
                        </td>
                        <td className="px-3 py-3 font-mono text-[#0A6ED1]">{r.glDocNo}</td>
                        <td className="px-3 py-3 font-medium text-slate-900">{r.customerName}</td>
                        <td className="px-3 py-3 font-mono text-slate-700">{r.invoiceNumber}</td>
                        <td className="px-3 py-3 text-slate-700">
                          <span className="font-mono text-slate-500 mr-1">{r.bankCode}</span>
                          {r.bankName}
                        </td>
                        <td className="px-4 py-3 font-mono font-semibold text-right text-emerald-700 tabular-nums">
                          {formatINR(r.amount)}
                        </td>
                        <td className="px-3 py-3 text-slate-600">{r.actorRole}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CUSTOMER MASTER */}
      {activeTab === 'customers' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[240px] flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search Customer ID, name, GSTIN, email, phone..."
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCustomerStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                    customerStatusFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'All Customers' : st === 'ACTIVE' ? 'Active' : 'Inactive'}
                </button>
              ))}
            </div>
          </div>

          <div className="sap-tile overflow-hidden">
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left px-4 py-2.5">Customer ID</th>
                    <th className="text-left px-3 py-2.5">Customer Name &amp; Address</th>
                    <th className="text-left px-3 py-2.5">Contact &amp; Email</th>
                    <th className="text-left px-3 py-2.5">GSTIN</th>
                    <th className="text-right px-3 py-2.5">Opening Bal (₹)</th>
                    <th className="text-right px-3 py-2.5">Credit Limit (₹)</th>
                    <th className="text-right px-3 py-2.5">Outstanding (₹)</th>
                    <th className="text-left px-3 py-2.5">Status</th>
                    <th className="text-right px-4 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-6 py-10 text-center text-slate-500">
                        No customers match your search or status filter.
                      </td>
                    </tr>
                  ) : (
                    filteredCustomers.map(({ customer, outstanding }) => (
                      <tr key={customer.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-[#0A6ED1]">
                          {customer.id}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-900">{customer.name}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                            {customer.address}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-mono text-slate-700">{customer.contactNumber}</div>
                          <div className="text-[11px] text-slate-500">{customer.email}</div>
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-700">{customer.gstin}</td>
                        <td className="px-3 py-3 font-mono text-right text-slate-600 tabular-nums">
                          {formatINR(customer.openingBalance)}
                        </td>
                        <td className="px-3 py-3 font-mono text-right text-slate-700 tabular-nums">
                          {formatINR(customer.creditLimit)}
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-right text-slate-900 tabular-nums">
                          {formatINR(outstanding)}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`text-xs font-medium ${
                              customer.isActive ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {customer.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {customer.isActive && canModifyAR && (
                              <button
                                type="button"
                                onClick={() => openCreateInvoiceModal(customer.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#0A6ED1] border border-[#0A6ED1]/30 bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded cursor-pointer"
                              >
                                <Plus className="w-3 h-3" /> Invoice
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setViewCustomerId(customer.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" /> Details
                            </button>
                            <button
                              type="button"
                              disabled={!canModifyAR}
                              onClick={() => openEditCustomerModal(customer)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0A6ED1] border border-blue-200 rounded hover:bg-blue-50 disabled:opacity-40 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" /> Edit
                            </button>
                            <button
                              type="button"
                              disabled={!canModifyAR}
                              onClick={() => toggleCustomerStatus(customer)}
                              title={customer.isActive ? 'Deactivate Customer' : 'Activate Customer'}
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
                            >
                              {customer.isActive ? (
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

      {/* TAB 4: CUSTOMER REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-5">
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                  Customer-Wise Outstanding Amounts &amp; Receivables Summary (FBL5N)
                </h2>
                <p className="text-[11px] text-[#556B82] mt-0.5">
                  Reconciled with General Ledger Accounts Receivable Control (120000):{' '}
                  <span className="font-mono font-semibold text-[#1D2D3E]">
                    {formatINR(state.computed.kpis.accountsReceivableBalance)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={exportCustomerReportCSV}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D2D3E] bg-white border border-[#B8C4D0] rounded hover:bg-[#F5F6F7] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export Report CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">Customer ID</th>
                    <th className="text-left">Customer Name</th>
                    <th className="text-left">Status</th>
                    <th className="text-right">Invoices</th>
                    <th className="text-right">Total Receivables (₹)</th>
                    <th className="text-right">Total Collections (₹)</th>
                    <th className="text-right">Outstanding (₹)</th>
                    <th className="text-right">Overdue (₹)</th>
                    <th className="text-right">Credit Limit (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {customerWiseSummary.map((row) => (
                    <tr key={row.customer.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#0A6ED1]">
                        {row.customer.id}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{row.customer.name}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`text-xs font-medium ${
                            row.customer.isActive ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {row.customer.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-slate-700">
                        {row.invoiceCount}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                        {formatINR(row.totalBilled)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-emerald-700 tabular-nums">
                        {formatINR(row.totalCollected)}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-right text-slate-900 tabular-nums">
                        {formatINR(row.outstanding)}
                      </td>
                      <td
                        className={`px-3 py-2.5 font-mono font-semibold text-right tabular-nums ${
                          row.overdueAmt > 0 ? 'text-red-600' : 'text-slate-400'
                        }`}
                      >
                        {formatINR(row.overdueAmt)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-right text-slate-600 tabular-nums">
                        {formatINR(row.customer.creditLimit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-semibold text-xs">
                  <tr>
                    <td colSpan={4} className="px-4 py-3 text-slate-900">
                      Total Across All Customers
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-slate-900 tabular-nums">
                      {formatINR(totalBilled)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-emerald-700 tabular-nums">
                      {formatINR(totalCollected)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-slate-900 tabular-nums">
                      {formatINR(totalOutstanding)}
                    </td>
                    <td className="px-3 py-3 font-mono text-right text-red-600 tabular-nums">
                      {formatINR(state.computed.kpis.overdueReceivables)}
                    </td>
                    <td className="px-4 py-3" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Overdue Customer Invoices Watchlist */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#BB0000]" />
                <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                  Overdue Customer Invoices ({overdueInvoices.length})
                </h2>
              </div>
              <span className="font-mono text-xs font-semibold text-[#BB0000] tabular-nums">
                Overdue Total: {formatINR(state.computed.kpis.overdueReceivables)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">Invoice No.</th>
                    <th className="text-left">Customer</th>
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
                        No overdue customer invoices at this time.
                      </td>
                    </tr>
                  ) : (
                    overdueInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                          {inv.invoiceNumber}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">{inv.customerName}</td>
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
                            disabled={!canModifyAR}
                            onClick={() => openReceiptModalForInvoice(inv.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 border border-emerald-600/30 bg-emerald-50 hover:bg-emerald-100 rounded cursor-pointer"
                          >
                            <Banknote className="w-3 h-3" /> Collect Now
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

      {/* MODAL: CREATE CUSTOMER INVOICE (FB70) */}
      {invoiceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Enter Customer Invoice (FB70 · Doc Type DR)
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                  Debit Accounts Receivable (120000) · Credit Revenue &amp; Output GST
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
                  <label className="block font-medium text-slate-700 mb-1">Active Customer *</label>
                  <select
                    value={invCustomerId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setInvCustomerId(nextId);
                      setSupplyType(inferSupplyTypeForCustomer(nextId));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    {activeCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.id} · {c.name} ({c.gstin.slice(0, 2) === state.settings.gstin.slice(0, 2) ? 'Intra-State' : 'Inter-State'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Invoice Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. INV-OR-2607"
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
                  <label className="block font-medium text-slate-700 mb-1">Revenue Account *</label>
                  <select
                    value={revenueAccountCode}
                    onChange={(e) => setRevenueAccountCode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    {revenueAccounts.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Profit / Cost Centre</label>
                  <select
                    value={costCentreId}
                    onChange={(e) => setCostCentreId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    <option value="">— Optional —</option>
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
                    placeholder="250000"
                    value={baseAmount}
                    onChange={(e) => setBaseAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Output Tax / GST (%)</label>
                  <select
                    value={gstRatePct}
                    onChange={(e) => setGstRatePct(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  >
                    <option value="18">18% GST</option>
                    <option value="12">12% GST</option>
                    <option value="5">5% GST</option>
                    <option value="0">0% Export / Exempt</option>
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
                    placeholder="Industrial systems delivery / Annual service billing"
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
                const selectedCustSummary = customerWiseSummary.find((c) => c.customer.id === invCustomerId);
                const projectedExposure = round2((selectedCustSummary?.outstanding || 0) + totalVal);
                const creditLimit = selectedCustSummary?.customer.creditLimit || 0;
                const exceedsCreditLimit = creditLimit > 0 && projectedExposure > creditLimit;

                return (
                  <div className="space-y-2.5">
                    {exceedsCreditLimit && (
                      <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-800 flex items-start gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          Credit exposure warning: Projected balance ({formatINR(projectedExposure)}) exceeds
                          configured customer credit limit of {formatINR(creditLimit)}.
                        </span>
                      </div>
                    )}
                    <div className="bg-slate-50 border border-slate-200 rounded p-3 space-y-2">
                      <div className="font-mono flex flex-wrap justify-between gap-2 text-slate-700">
                        <span>
                          Taxable: {formatINR(baseVal)} + Tax: {formatINR(taxVal)}
                        </span>
                        <span className="font-semibold text-slate-900 tabular-nums">
                          Total Receivable: {formatINR(totalVal)}
                        </span>
                      </div>
                      <div className="border-t border-slate-200 pt-2 text-[11px] text-slate-600 space-y-1">
                        <div className="font-semibold text-slate-700">
                          Auto-Generated GL Entry Preview (Document Type: DR)
                        </div>
                        <div className="flex justify-between font-mono tabular-nums">
                          <span>Dr 120000 · Accounts Receivable (Control)</span>
                          <span className="text-[#0A6ED1] font-semibold">{formatINR(totalVal)}</span>
                        </div>
                        <div className="flex justify-between font-mono tabular-nums">
                          <span>
                            Cr {revenueAccountCode} ·{' '}
                            {revenueAccounts.find((a) => a.code === revenueAccountCode)?.name || 'Revenue Account'}
                          </span>
                          <span className="text-slate-900 font-medium">{formatINR(baseVal)}</span>
                        </div>
                        {taxVal > 0 && supplyType === 'INTRA_STATE' && (
                          <>
                            <div className="flex justify-between font-mono tabular-nums">
                              <span>Cr 220110 · Output CGST Payable ({round2(rateVal / 2)}%)</span>
                              <span className="text-slate-900 font-medium">{formatINR(cgstVal)}</span>
                            </div>
                            <div className="flex justify-between font-mono tabular-nums">
                              <span>Cr 220120 · Output SGST Payable ({round2(rateVal / 2)}%)</span>
                              <span className="text-slate-900 font-medium">{formatINR(sgstVal)}</span>
                            </div>
                          </>
                        )}
                        {taxVal > 0 && supplyType === 'INTER_STATE' && (
                          <div className="flex justify-between font-mono tabular-nums">
                            <span>Cr 220130 · Output IGST Payable ({rateVal}%)</span>
                            <span className="text-slate-900 font-medium">{formatINR(igstVal)}</span>
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 pt-1">
                          Academic GST simulation: Output tax posts to liability accounts (never Revenue).
                        </div>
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
                    <div className="font-semibold text-red-900">Customer Invoice Rejected</div>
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
                  {submitting ? 'Posting...' : 'Post Customer Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VIEW CUSTOMER INVOICE DETAILS */}
      {inspectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Display Customer Invoice (FB03) · {inspectedInvoice.invoiceNumber}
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
                  <div className="text-slate-500">Customer</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{inspectedInvoice.customerName}</div>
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
                  <div className="text-slate-500">Revenue GL Account</div>
                  <div className="font-mono text-slate-900 mt-0.5">
                    {inspectedInvoice.revenueAccountCode} · {getAccountName(inspectedInvoice.revenueAccountCode)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Cost / Profit Centre</div>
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
                  <div className="text-[11px] text-slate-500 font-sans">Total Collected</div>
                  <div className="font-semibold text-emerald-700 mt-1">
                    {formatINR(inspectedInvoice.receivedAmount)}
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
                  Clearing Receipt Documents ({inspectedInvoice.clearingDocuments.length})
                </div>
                {inspectedInvoice.clearingDocuments.length === 0 ? (
                  <div className="text-slate-500 border border-slate-200 rounded p-3">
                    No customer receipts recorded against this invoice yet.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded divide-y divide-slate-100">
                    {inspectedInvoice.clearingDocuments.map((docNo) => {
                      const dz = state.journalEntries.find((d) => d.documentNumber === docNo);
                      const amt = dz ? dz.lines.reduce((s, l) => s + l.debit, 0) : 0;
                      return (
                        <div key={docNo} className="px-3 py-2 flex items-center justify-between">
                          <div>
                            <span className="font-mono font-semibold text-[#0A6ED1] mr-2">
                              {docNo}
                            </span>
                            <span className="font-mono text-slate-600">{dz?.reference}</span>
                          </div>
                          <div className="font-mono text-slate-700">
                            {dz ? formatDateIN(dz.postingDate) : ''} ·{' '}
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
              {inspectedInvoice.balanceDue > 0 && canModifyAR && (
                <button
                  type="button"
                  onClick={() => {
                    const id = inspectedInvoice.id;
                    setViewInvoiceId(null);
                    openReceiptModalForInvoice(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] rounded-md cursor-pointer"
                >
                  <Banknote className="w-3.5 h-3.5" /> Record Receipt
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

      {/* MODAL: RECORD CUSTOMER RECEIPT (Full or Partial, Select Invoice, Generate Ref) */}
      {receiptModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Post Incoming Receipt (F-28 · Doc Type DZ)
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                  Debit Bank Account · Credit Accounts Receivable (120000)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModalOpen(false)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReceiptSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Select Outstanding Customer Invoice *
                </label>
                <select
                  required
                  value={selectedReceiptInvoiceId}
                  onChange={(e) => {
                    const nextInv = state.arInvoices.find((i) => i.id === e.target.value);
                    setSelectedReceiptInvoiceId(e.target.value);
                    if (nextInv) {
                      setReceiptAmount(String(nextInv.balanceDue));
                      setReceiptRef(generateUniqueReceiptRef(nextInv.invoiceNumber));
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                >
                  {openInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNumber} · {inv.customerName} (Due: {formatINR(inv.balanceDue)})
                    </option>
                  ))}
                </select>
              </div>

              {selectedReceiptInvoice && (
                <div className="bg-slate-50 border border-slate-200 rounded p-3 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {selectedReceiptInvoice.customerName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Status: {selectedReceiptInvoice.status} · Due{' '}
                      {formatDateIN(selectedReceiptInvoice.dueDate)}
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-[11px] text-slate-500">Outstanding</div>
                    <div className="font-semibold text-slate-900">
                      {formatINR(selectedReceiptInvoice.balanceDue)}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700">Receipt Amount (₹) *</label>
                  {selectedReceiptInvoice && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setReceiptAmount(String(round2(selectedReceiptInvoice.balanceDue / 2)))
                        }
                        className="text-[11px] text-[#0A6ED1] hover:underline cursor-pointer"
                      >
                        50% Partial
                      </button>
                      <button
                        type="button"
                        onClick={() => setReceiptAmount(String(selectedReceiptInvoice.balanceDue))}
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
                  value={receiptAmount}
                  onChange={(e) => setReceiptAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Deposit Bank Account *</label>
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
                  <label className="block font-medium text-slate-700 mb-1">Receipt Date *</label>
                  <input
                    type="date"
                    required
                    value={receiptDate}
                    onChange={(e) => setReceiptDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-medium text-slate-700">Receipt Reference *</label>
                    <button
                      type="button"
                      onClick={() =>
                        setReceiptRef(
                          generateUniqueReceiptRef(selectedReceiptInvoice?.invoiceNumber || 'RCPT')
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
                    value={receiptRef}
                    onChange={(e) => setReceiptRef(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
              </div>

              {selectedReceiptInvoice && Number(receiptAmount) > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded p-3 space-y-1.5 text-[11px]">
                  <div className="font-semibold text-slate-700">
                    Auto-Generated Clearing Entry Preview (Document Type: DZ)
                  </div>
                  <div className="flex justify-between font-mono tabular-nums text-slate-700">
                    <span>
                      Dr {bankAccountCode} ·{' '}
                      {bankAccounts.find((b) => b.code === bankAccountCode)?.name || 'Bank Account'}
                    </span>
                    <span className="font-semibold text-emerald-700">
                      {formatINR(round2(Number(receiptAmount)))}
                    </span>
                  </div>
                  <div className="flex justify-between font-mono tabular-nums text-slate-700">
                    <span>Cr 120000 · Accounts Receivable (Control)</span>
                    <span className="font-semibold text-[#0A6ED1]">
                      {formatINR(round2(Number(receiptAmount)))}
                    </span>
                  </div>
                </div>
              )}

              {selectedReceiptInvoice && Number(receiptAmount) > selectedReceiptInvoice.balanceDue && (
                <div
                  role="alert"
                  className="flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-md text-[11px] text-amber-800"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Receipt amount ({formatINR(Number(receiptAmount))}) exceeds open receivable
                    balance ({formatINR(selectedReceiptInvoice.balanceDue)}). Over-receipts will be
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
                    <div className="font-semibold text-red-900">Receipt Rejected</div>
                    <div className="mt-0.5">{lastMutationError}</div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setReceiptModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !selectedReceiptInvoice}
                  className="px-4 py-2 bg-[#0A6ED1] text-white font-semibold rounded-md hover:bg-[#0052B4] disabled:bg-slate-300 cursor-pointer"
                >
                  {submitting ? 'Posting Receipt...' : 'Post Receipt (DZ)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT CUSTOMER */}
      {customerModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                {customerModalMode === 'create'
                  ? 'Create Customer Master (XD01)'
                  : `Change Customer Master (XD02 · ${editingCustomerId})`}
              </h3>
              <button
                type="button"
                onClick={() => setCustomerModalMode(null)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCustomerSubmit} className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Customer ID {customerModalMode === 'create' ? '(Auto if blank)' : ''}
                  </label>
                  <input
                    type="text"
                    disabled={customerModalMode === 'edit'}
                    placeholder="Auto (e.g. C-2006)"
                    value={cIdInput}
                    onChange={(e) => setCIdInput(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="Legal Customer Name"
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Contact Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="+91 22 6640 1800"
                    value={cContact}
                    onChange={(e) => setCContact(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="accounts@customer.in"
                    value={cEmail}
                    onChange={(e) => setCEmail(e.target.value)}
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
                    value={cGstin}
                    onChange={(e) => setCGstin(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Credit Limit (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={cCreditLimit}
                    onChange={(e) => setCCreditLimit(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Opening Balance (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={customerModalMode === 'edit'}
                    value={cOpeningBalance}
                    onChange={(e) => setCOpeningBalance(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Payment Terms</label>
                  <select
                    value={cTerms}
                    onChange={(e) => setCTerms(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    <option value="0">Immediate (0 Days)</option>
                    <option value="15">Net 15 Days</option>
                    <option value="30">Net 30 Days</option>
                    <option value="45">Net 45 Days</option>
                    <option value="60">Net 60 Days</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Address *</label>
                  <input
                    type="text"
                    required
                    placeholder="Registered Corporate / Plant Address"
                    value={cAddress}
                    onChange={(e) => setCAddress(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer Status</label>
                  <select
                    value={cActive ? 'ACTIVE' : 'INACTIVE'}
                    onChange={(e) => setCActive(e.target.value === 'ACTIVE')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    <option value="ACTIVE">Active (Allowed)</option>
                    <option value="INACTIVE">Inactive (Blocked)</option>
                  </select>
                </div>
              </div>

              {lastMutationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="font-semibold text-red-900">Customer Master Rejected</div>
                    <div className="mt-0.5">{lastMutationError}</div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCustomerModalMode(null)}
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
                    : customerModalMode === 'create'
                      ? 'Save Customer'
                      : 'Update Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VIEW CUSTOMER DETAILS */}
      {inspectedCustomerSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Display Customer Master (XD03) · {inspectedCustomerSummary.customer.id} · {inspectedCustomerSummary.customer.name}
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                  GSTIN: {inspectedCustomerSummary.customer.gstin} · Status:{' '}
                  {inspectedCustomerSummary.customer.isActive ? 'Active' : 'Inactive'} · Credit Limit:{' '}
                  {formatINR(inspectedCustomerSummary.customer.creditLimit)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewCustomerId(null)}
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
                    {inspectedCustomerSummary.customer.contactNumber}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Email</div>
                  <div className="text-slate-900 mt-0.5">{inspectedCustomerSummary.customer.email}</div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-slate-500">Address</div>
                  <div className="text-slate-900 mt-0.5">{inspectedCustomerSummary.customer.address}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                <div className="border border-slate-200 rounded p-3">
                  <div className="text-[11px] font-sans text-slate-500">Total Billed</div>
                  <div className="font-semibold text-slate-900 mt-1">
                    {formatINR(inspectedCustomerSummary.totalBilled)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-3">
                  <div className="text-[11px] font-sans text-slate-500">Total Collected</div>
                  <div className="font-semibold text-emerald-700 mt-1">
                    {formatINR(inspectedCustomerSummary.totalCollected)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-3">
                  <div className="text-[11px] font-sans text-slate-500">Outstanding</div>
                  <div className="font-semibold text-slate-900 mt-1">
                    {formatINR(inspectedCustomerSummary.outstanding)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded p-3">
                  <div className="text-[11px] font-sans text-slate-500">Credit Available</div>
                  <div className="font-semibold text-[#0A6ED1] mt-1">
                    {formatINR(
                      Math.max(
                        0,
                        inspectedCustomerSummary.customer.creditLimit -
                          inspectedCustomerSummary.outstanding
                      )
                    )}
                  </div>
                </div>
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-2">Customer Invoices</div>
                <div className="border border-slate-200 rounded divide-y divide-slate-100">
                  {state.arInvoices.filter((i) => i.customerId === inspectedCustomerSummary.customer.id)
                    .length === 0 ? (
                    <div className="p-4 text-slate-500 text-center">
                      No invoices recorded for this customer yet.
                    </div>
                  ) : (
                    state.arInvoices
                      .filter((i) => i.customerId === inspectedCustomerSummary.customer.id)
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
              {canModifyAR && inspectedCustomerSummary.customer.isActive && (
                <button
                  type="button"
                  onClick={() => {
                    const id = inspectedCustomerSummary.customer.id;
                    setViewCustomerId(null);
                    openCreateInvoiceModal(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] rounded-md cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> New Invoice for Customer
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewCustomerId(null)}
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
