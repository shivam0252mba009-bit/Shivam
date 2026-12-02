import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Eye,
  Lock,
  Plus,
  Power,
  Search,
  Unlock,
  X,
} from 'lucide-react';
import { useFico } from '../context/FicoContext.tsx';
import { AccountLedgerDetail, AccountType, GLAccount, NormalBalance } from '../types/fico.ts';
import { formatDateIN, formatINR } from '../utils/format.ts';

const ACCOUNT_CATEGORIES: ('ALL' | AccountType)[] = [
  'ALL',
  'Assets',
  'Liabilities',
  'Equity',
  'Revenue',
  'Expenses',
];

const ACCOUNT_TYPE_OPTIONS: Record<AccountType, string[]> = {
  Assets: ['Cash & Bank', 'Current Asset', 'Tax Asset', 'Fixed Asset', 'Contra Asset'],
  Liabilities: ['Current Liability', 'Tax Liability', 'Long-Term Liability'],
  Equity: ['Equity'],
  Revenue: ['Operating Revenue', 'Other Income'],
  Expenses: ['Direct Cost', 'Operating Expense', 'Non-Cash Operating', 'Finance Cost'],
};

export const ChartOfAccountsPage: React.FC = () => {
  const {
    state,
    createGLAccount,
    updateGLAccount,
    fetchAccountLedger,
    canPerformAction,
    lastMutationError,
    clearLastMutationError,
    pushToast,
  } = useFico();

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | AccountType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [search, setSearch] = useState('');

  // Add / Edit Modal State
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<GLAccount | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('Expenses');
  const [category, setCategory] = useState('Operating Expense');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [requiresCostCentre, setRequiresCostCentre] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // View Account Details Drawer/Modal
  const [inspectDetail, setInspectDetail] = useState<AccountLedgerDetail | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  const rows = useMemo(() => {
    if (!state) return [];
    const q = search.trim().toLowerCase();
    return state.computed.trialBalance.filter((item) => {
      if (categoryFilter !== 'ALL' && item.account.type !== categoryFilter) return false;
      if (statusFilter === 'ACTIVE' && !item.account.isActive) return false;
      if (statusFilter === 'INACTIVE' && item.account.isActive) return false;
      if (!q) return true;
      return (
        item.account.code.toLowerCase().includes(q) ||
        item.account.name.toLowerCase().includes(q) ||
        item.account.category.toLowerCase().includes(q) ||
        item.account.description.toLowerCase().includes(q)
      );
    });
  }, [state, categoryFilter, statusFilter, search]);

  if (!state) return null;

  const canModifyCOA = canPerformAction('COA');
  const activeCount = state.accounts.filter((a) => a.isActive).length;
  const inactiveCount = state.accounts.length - activeCount;

  const openCreateModal = () => {
    clearLastMutationError();
    setEditingAccount(null);
    setCode('');
    setName('');
    setType('Expenses');
    setCategory('Operating Expense');
    setOpeningBalance('0');
    setRequiresCostCentre(true);
    setIsActive(true);
    setDescription('');
    setFormModalOpen(true);
  };

  const openEditModal = (acc: GLAccount) => {
    clearLastMutationError();
    setEditingAccount(acc);
    setCode(acc.code);
    setName(acc.name);
    setType(acc.type);
    setCategory(acc.category);
    setOpeningBalance(String(acc.openingBalance ?? 0));
    setRequiresCostCentre(Boolean(acc.requiresCostCentre));
    setIsActive(acc.isActive);
    setDescription(acc.description);
    setFormModalOpen(true);
  };

  const handleCategoryChange = (nextCategory: AccountType) => {
    setType(nextCategory);
    setCategory(ACCOUNT_TYPE_OPTIONS[nextCategory][0]);
    setRequiresCostCentre(nextCategory === 'Expenses');
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);

    if (editingAccount) {
      const ok = await updateGLAccount(editingAccount.code, {
        name,
        type,
        category,
        openingBalance: Number(openingBalance) || 0,
        requiresCostCentre,
        isActive,
        description,
      });
      setSubmitting(false);
      if (ok) setFormModalOpen(false);
    } else {
      const normalBalance: NormalBalance =
        type === 'Assets' || type === 'Expenses' ? 'Debit' : 'Credit';
      const ok = await createGLAccount({
        code,
        name,
        type,
        category,
        normalBalance,
        openingBalance: Number(openingBalance) || 0,
        requiresCostCentre,
        isActive,
        description,
      });
      setSubmitting(false);
      if (ok) setFormModalOpen(false);
    }
  };

  const handleToggleStatus = async (acc: GLAccount) => {
    await updateGLAccount(acc.code, { isActive: !acc.isActive });
  };

  const handleInspectAccount = async (accountCode: string) => {
    setInspectLoading(true);
    const detail = await fetchAccountLedger(accountCode);
    setInspectLoading(false);
    if (detail) {
      setInspectDetail(detail);
    } else {
      pushToast({
        type: 'error',
        title: 'Unable to Load Account Ledger',
        detail: `Could not retrieve GL movements for account ${accountCode}.`,
      });
    }
  };

  const duplicateCodeWarning =
    !editingAccount &&
    code.trim().length === 6 &&
    state.accounts.some((a) => a.code === code.trim());

  return (
    <div className="space-y-5">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Total GL Accounts</div>
          <div className="font-mono font-semibold text-xl text-[#1D2D3E] mt-1">
            {state.accounts.length} Accounts
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">
            Chart of Accounts {state.settings.companyCode}
          </div>
        </div>
        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Active / Inactive</div>
          <div className="font-mono font-semibold text-xl text-[#107E3E] mt-1">
            {activeCount} Active{' '}
            <span className="text-sm font-normal text-[#556B82]">/ {inactiveCount} Inactive</span>
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">Inactive accounts block posting</div>
        </div>
        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Control Accounts</div>
          <div className="font-mono font-semibold text-xl text-[#0A6ED1] mt-1">
            120000 &amp; 210000
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">AR &amp; AP Subledger Linked</div>
        </div>
        <div className="sap-tile p-4">
          <div className="text-xs text-[#556B82]">Trial Balance Integrity</div>
          <div className="font-mono font-semibold text-xl text-[#107E3E] mt-1">
            {state.computed.isBalanced ? 'Balanced' : 'Variance'}
          </div>
          <div className="text-[11px] text-[#556B82] mt-1">All postings double-entry</div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="sap-tile p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="sap-tab-bar">
            {ACCOUNT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                data-active={categoryFilter === cat}
                onClick={() => setCategoryFilter(cat)}
                className="sap-tab-btn"
              >
                {cat === 'ALL' ? 'All Categories' : cat}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!canModifyCOA}
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] disabled:bg-slate-300 rounded cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add GL Account (FS00)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[230px] flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#556B82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search code, name, type, description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-[#BCC7D1] rounded focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
            aria-label="Filter by Status"
            className="px-3 py-1.5 text-xs border border-[#BCC7D1] rounded bg-white focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>
      </div>

      {/* Chart of Accounts Master Table (SAP ALV Grid) */}
      <div className="sap-tile overflow-hidden">
        <div className="overflow-x-auto">
          <table className="sap-alv-table">
            <thead>
              <tr>
                <th className="text-left px-4 py-2.5">Account Code</th>
                <th className="text-left px-4 py-2.5">Account Name &amp; Description</th>
                <th className="text-left px-3 py-2.5">Category</th>
                <th className="text-left px-3 py-2.5">Account Type</th>
                <th className="text-right px-4 py-2.5">Opening Bal (₹)</th>
                <th className="text-right px-4 py-2.5">Current Bal (₹)</th>
                <th className="text-left px-3 py-2.5">Status</th>
                <th className="text-right px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-slate-500">
                    No Chart of Accounts entries match your search or category filter.
                  </td>
                </tr>
              ) : (
                rows.map(({ account, netBalance }) => (
                  <tr
                    key={account.code}
                    className={`hover:bg-slate-50 ${!account.isActive ? 'bg-slate-50/60 opacity-75' : ''}`}
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-[#0A6ED1]">
                      {account.code}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {account.name}
                        {account.isControlAccount && (
                          <span className="ml-2 text-[10px] font-mono text-slate-500">
                            ({account.controlType} Control)
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 max-w-md truncate">
                        {account.description || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-800">{account.type}</td>
                    <td className="px-3 py-3 text-slate-600">{account.category}</td>
                    <td className="px-4 py-3 font-mono text-right text-slate-600 tabular-nums">
                      {formatINR(account.openingBalance ?? 0)}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-right text-slate-900 tabular-nums">
                      {formatINR(netBalance)}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          account.isActive ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {account.isActive ? (
                          <>
                            <Unlock className="w-3 h-3" /> Active
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" /> Inactive
                          </>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleInspectAccount(account.code)}
                          title="View Account Information & Ledger Movements"
                          className="p-1.5 text-slate-600 hover:text-[#0A6ED1] hover:bg-[#EFF6FF] rounded cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canModifyCOA}
                          onClick={() => openEditModal(account)}
                          title="Edit Account Details"
                          className="p-1.5 text-slate-600 hover:text-[#0A6ED1] hover:bg-[#EFF6FF] disabled:opacity-40 rounded cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canModifyCOA || account.isControlAccount}
                          onClick={() => handleToggleStatus(account)}
                          title={
                            account.isControlAccount
                              ? 'Control accounts cannot be deactivated'
                              : account.isActive
                                ? 'Deactivate Account'
                                : 'Activate Account'
                          }
                          className={`p-1.5 rounded cursor-pointer disabled:opacity-30 ${
                            account.isActive
                              ? 'text-slate-600 hover:text-red-600 hover:bg-red-50'
                              : 'text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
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

      {/* Add / Edit GL Account Modal (FS00) */}
      {formModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                {editingAccount
                  ? `Edit GL Account Master (FS00) · ${editingAccount.code}`
                  : 'Create GL Account Master (FS00)'}
              </h3>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitForm} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Account Code (6-Digit) *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingAccount)}
                    pattern="\d{6}"
                    placeholder="e.g. 530600"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className={`w-full px-3 py-2 border rounded-md font-mono disabled:bg-slate-100 disabled:text-slate-500 ${
                      duplicateCodeWarning ? 'border-red-500 bg-red-50' : 'border-slate-200'
                    }`}
                  />
                  {duplicateCodeWarning && (
                    <p className="text-[11px] text-red-600 mt-1">
                      Account code {code} already exists.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Account Category *</label>
                  <select
                    value={type}
                    onChange={(e) => handleCategoryChange(e.target.value as AccountType)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    <option value="Assets">Assets (1xxxxx)</option>
                    <option value="Liabilities">Liabilities (2xxxxx)</option>
                    <option value="Equity">Equity (3xxxxx)</option>
                    <option value="Revenue">Revenue (4xxxxx)</option>
                    <option value="Expenses">Expenses (5xxxxx)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Account Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Software Subscriptions & Licenses"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Account Type *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  >
                    {ACCOUNT_TYPE_OPTIONS[type].map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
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
                    disabled={editingAccount?.code === '320000'}
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  placeholder="Accounting purpose and posting rules"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requiresCostCentre}
                    onChange={(e) => setRequiresCostCentre(e.target.checked)}
                    className="rounded border-slate-300 text-[#0A6ED1]"
                  />
                  Require Cost Centre on postings
                </label>

                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={Boolean(editingAccount?.isControlAccount)}
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded border-slate-300 text-[#0A6ED1]"
                  />
                  Account Active
                </label>
              </div>

              <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded p-2.5">
                Non-zero opening balance adjustments automatically post a balanced Opening Balance (OB)
                offset to Retained Earnings (320000) to preserve double-entry integrity.
              </div>

              {lastMutationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="font-semibold text-red-900">Action Rejected</div>
                    <div className="mt-0.5">{lastMutationError}</div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || duplicateCodeWarning}
                  className="px-4 py-2 bg-[#0A6ED1] text-white font-semibold rounded-md hover:bg-[#0052B4] disabled:bg-slate-300 cursor-pointer"
                >
                  {submitting
                    ? 'Saving...'
                    : editingAccount
                      ? 'Save Changes'
                      : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Account Information & Ledger Movements Modal (FBL3N) */}
      {(inspectDetail || inspectLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  {inspectDetail
                    ? `G/L Account Line Items (FBL3N) · ${inspectDetail.account.code} · ${inspectDetail.account.name}`
                    : 'Loading Account Ledger...'}
                </h3>
                {inspectDetail && (
                  <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                    {inspectDetail.account.type} · {inspectDetail.account.category} · Normal{' '}
                    {inspectDetail.account.normalBalance} ·{' '}
                    {inspectDetail.account.isActive ? 'Active' : 'Inactive'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setInspectDetail(null)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {inspectDetail && (
              <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
                <p className="text-slate-700">{inspectDetail.account.description}</p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-slate-50 border border-slate-200 rounded p-3">
                    <div className="text-slate-500">Opening Balance</div>
                    <div className="font-mono font-semibold text-slate-900 mt-1 tabular-nums">
                      {formatINR(inspectDetail.openingBalance)}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded p-3">
                    <div className="text-slate-500">Period Debits</div>
                    <div className="font-mono font-semibold text-slate-900 mt-1 tabular-nums">
                      {formatINR(inspectDetail.periodDebit)}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded p-3">
                    <div className="text-slate-500">Period Credits</div>
                    <div className="font-mono font-semibold text-slate-900 mt-1 tabular-nums">
                      {formatINR(inspectDetail.periodCredit)}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded p-3">
                    <div className="text-slate-500">Closing Balance</div>
                    <div className="font-mono font-semibold text-[#0A6ED1] mt-1 tabular-nums">
                      {formatINR(inspectDetail.closingBalance)}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-slate-800 mb-2 flex items-center justify-between">
                    <span>General Ledger Postings (FBL3N)</span>
                    <span className="font-mono text-slate-500">
                      {inspectDetail.movements.length} Entries
                    </span>
                  </div>
                  <div className="border border-slate-200 rounded overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="text-left px-3 py-2 font-medium">Doc No.</th>
                          <th className="text-left px-3 py-2 font-medium">Date</th>
                          <th className="text-left px-3 py-2 font-medium">Ref</th>
                          <th className="text-left px-3 py-2 font-medium">Description</th>
                          <th className="text-right px-3 py-2 font-medium">Debit (₹)</th>
                          <th className="text-right px-3 py-2 font-medium">Credit (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {inspectDetail.movements.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                              No General Ledger postings recorded on this account yet.
                            </td>
                          </tr>
                        ) : (
                          inspectDetail.movements.map((m, idx) => (
                            <tr key={`${m.documentNumber}-${idx}`}>
                              <td className="px-3 py-2 font-mono font-medium text-[#0A6ED1]">
                                {m.documentNumber}
                              </td>
                              <td className="px-3 py-2 font-mono text-slate-600">
                                {formatDateIN(m.postingDate)}
                              </td>
                              <td className="px-3 py-2 font-mono text-slate-600">{m.reference}</td>
                              <td className="px-3 py-2 text-slate-800">{m.description}</td>
                              <td className="px-3 py-2 font-mono text-right text-slate-900 tabular-nums">
                                {m.debit > 0 ? formatINR(m.debit) : '—'}
                              </td>
                              <td className="px-3 py-2 font-mono text-right text-slate-900 tabular-nums">
                                {m.credit > 0 ? formatINR(m.credit) : '—'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Reconciled with Central General Ledger
                  </span>
                  <button
                    type="button"
                    onClick={() => setInspectDetail(null)}
                    className="px-4 py-2 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
