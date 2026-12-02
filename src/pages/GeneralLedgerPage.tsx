import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  History,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useFico } from '../context/FicoContext.tsx';
import { DocumentType, JournalDocument } from '../types/fico.ts';
import { formatDateIN, formatDateTimeIN, formatINR } from '../utils/format.ts';

const DOC_TYPE_LABELS: Record<DocumentType, string> = {
  SA: 'SA · GL Journal',
  KR: 'KR · Vendor Invoice',
  KZ: 'KZ · Vendor Payment',
  DR: 'DR · Customer Invoice',
  DZ: 'DZ · Customer Receipt',
  RE: 'RE · Reversal',
  OB: 'OB · Opening Balance',
};

export const GeneralLedgerPage: React.FC = () => {
  const {
    state,
    openNewJournalModal,
    openEditDraftModal,
    postDraftJournal,
    deleteDraftJournal,
    reverseJournal,
    setActiveNav,
    canPerformAction,
  } = useFico();

  const [activeView, setActiveView] = useState<'entries' | 'balances'>('entries');
  const [search, setSearch] = useState('');
  const [docTypeFilter, setDocTypeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Posted' | 'Draft' | 'Reversed'>('ALL');
  const [accountFilter, setAccountFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  const [detailDoc, setDetailDoc] = useState<JournalDocument | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredDocs = useMemo(() => {
    if (!state) return [];
    const q = search.trim().toLowerCase();
    return state.journalEntries.filter((doc) => {
      if (docTypeFilter !== 'ALL' && doc.documentType !== docTypeFilter) return false;
      if (statusFilter !== 'ALL' && doc.status !== statusFilter) return false;
      if (fromDate && doc.postingDate < fromDate) return false;
      if (toDate && doc.postingDate > toDate) return false;
      if (
        accountFilter !== 'ALL' &&
        !doc.lines.some((l) => l.accountCode === accountFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        doc.documentNumber.toLowerCase().includes(q) ||
        (doc.draftNumber || '').toLowerCase().includes(q) ||
        doc.reference.toLowerCase().includes(q) ||
        doc.headerText.toLowerCase().includes(q) ||
        doc.lines.some(
          (l) =>
            l.accountCode.includes(q) ||
            (l.accountName || '').toLowerCase().includes(q) ||
            l.description.toLowerCase().includes(q)
        )
      );
    });
  }, [state, search, docTypeFilter, statusFilter, fromDate, toDate, accountFilter]);

  const draftCount = useMemo(
    () => (state ? state.journalEntries.filter((d) => d.status === 'Draft').length : 0),
    [state]
  );
  const postedDocsCount = useMemo(
    () => (state ? state.journalEntries.filter((d) => d.status !== 'Draft').length : 0),
    [state]
  );

  if (!state) return null;
  const canPost = canPerformAction('GL');

  const handleReverse = async (docId: string) => {
    setBusyId(docId);
    await reverseJournal(docId, 'Academic FICO Reversal');
    setBusyId(null);
    if (detailDoc?.id === docId) setDetailDoc(null);
  };

  const handlePostDraft = async (docId: string) => {
    setBusyId(docId);
    const ok = await postDraftJournal(docId);
    setBusyId(null);
    if (ok && detailDoc?.id === docId) setDetailDoc(null);
  };

  const handleDeleteDraft = async (docId: string) => {
    setBusyId(docId);
    const ok = await deleteDraftJournal(docId);
    setBusyId(null);
    if (ok && detailDoc?.id === docId) setDetailDoc(null);
  };

  const clearFilters = () => {
    setSearch('');
    setDocTypeFilter('ALL');
    setStatusFilter('ALL');
    setAccountFilter('ALL');
    setFromDate('');
    setToDate('');
  };

  const exportLedgerCSV = () => {
    let csv =
      'Document Number,Status,Document Type,Posting Date,Document Date,Fiscal Period,Reference Number,Description,Line,Account Code,Account Name,Cost Centre,Narration,Debit (INR),Credit (INR)\n';
    for (const doc of filteredDocs) {
      for (const line of doc.lines) {
        csv += `"${doc.documentNumber}","${doc.status}","${doc.documentType}","${formatDateIN(doc.postingDate)}","${formatDateIN(doc.documentDate)}","P${String(doc.fiscalPeriod).padStart(2, '0')}","${doc.reference.replace(/"/g, '""')}","${doc.headerText.replace(/"/g, '""')}",${line.lineNumber},"${line.accountCode}","${(line.accountName || '').replace(/"/g, '""')}","${line.costCentreId || ''}","${line.description.replace(/"/g, '""')}",${line.debit.toFixed(2)},${line.credit.toFixed(2)}\n`;
      }
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Orane_${state.settings.companyCode}_General_Ledger.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* SAP Fiori Dynamic Header Toolbar & IconTabBar */}
      <div className="sap-tile p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="sap-tab-bar">
            <button
              type="button"
              data-active={activeView === 'entries'}
              onClick={() => setActiveView('entries')}
              className="sap-tab-btn"
            >
              Journal Entries ({state.journalEntries.length})
            </button>
            <button
              type="button"
              data-active={activeView === 'balances'}
              onClick={() => setActiveView('balances')}
              className="sap-tab-btn"
            >
              GL Debit &amp; Credit Balances ({state.accounts.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveNav('transaction-history')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D2D3E] bg-white border border-[#BCC7D1] rounded hover:bg-[#F2F4F7] cursor-pointer"
            >
              <History className="w-3.5 h-3.5" /> Audit Log (FB03)
            </button>
            <button
              type="button"
              onClick={exportLedgerCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1D2D3E] bg-white border border-[#BCC7D1] rounded hover:bg-[#F2F4F7] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export ALV CSV
            </button>
            <button
              type="button"
              onClick={openNewJournalModal}
              disabled={!canPost}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] disabled:bg-slate-300 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Post GL Entry (FB50)
            </button>
          </div>
        </div>

        {/* Filter Row (Shown on Journal Entries view) */}
        {activeView === 'entries' && (
          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
            <div className="relative flex-1 min-w-[210px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search doc #, ref, account, narration..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-500">From</span>
              <input
                type="date"
                aria-label="Filter From Posting Date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md font-mono focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
              />
              <span className="text-[11px] text-slate-500">To</span>
              <input
                type="date"
                aria-label="Filter To Posting Date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md font-mono focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
              />
            </div>

            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              aria-label="Filter by GL Account"
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0A6ED1] max-w-[220px]"
            >
              <option value="ALL">All GL Accounts</option>
              {state.accounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>

            <select
              value={docTypeFilter}
              onChange={(e) => setDocTypeFilter(e.target.value)}
              aria-label="Filter by Document Type"
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
            >
              <option value="ALL">All Doc Types</option>
              {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              aria-label="Filter by Document Status"
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
            >
              <option value="ALL">All Statuses</option>
              <option value="Posted">Posted</option>
              <option value="Draft">Draft</option>
              <option value="Reversed">Reversed</option>
            </select>

            {(search || docTypeFilter !== 'ALL' || statusFilter !== 'ALL' || accountFilter !== 'ALL' || fromDate || toDate) && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-2.5 py-1.5 text-xs font-medium text-[#0A6ED1] hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        )}
      </div>

      {/* Central GL Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="sap-tile px-4 py-3.5">
          <div className="text-xs text-[#556B82]">Posted GL Documents</div>
          <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-1">
            {postedDocsCount} Documents
          </div>
        </div>
        <div className="sap-tile px-4 py-3.5">
          <div className="text-xs text-[#556B82]">Saved Draft Entries</div>
          <div className="font-mono font-semibold text-lg text-[#DF6E0C] mt-1">
            {draftCount} Drafts
          </div>
        </div>
        <div className="sap-tile px-4 py-3.5">
          <div className="text-xs text-[#556B82]">Cumulative Posted GL Debits</div>
          <div className="font-mono font-semibold text-lg text-[#1D2D3E] mt-1 tabular-nums">
            {formatINR(state.computed.totalTrialDebit)}
          </div>
        </div>
        <div className="sap-tile px-4 py-3.5">
          <div className="text-xs text-[#556B82]">Cumulative Posted GL Credits</div>
          <div className="font-mono font-semibold text-lg text-[#107E3E] mt-1 tabular-nums">
            {formatINR(state.computed.totalTrialCredit)}
          </div>
        </div>
      </div>

      {activeView === 'entries' ? (
        /* Journal Document ALV Grid */
        <div className="sap-tile overflow-hidden">
          <div className="overflow-x-auto">
            <table className="sap-alv-table">
              <thead>
                <tr>
                  <th className="w-8 px-3 py-2.5" />
                  <th className="text-left px-3 py-2.5">Document No.</th>
                  <th className="text-left px-3 py-2.5">Type</th>
                  <th className="text-left px-3 py-2.5">Posting Date</th>
                  <th className="text-left px-3 py-2.5">Period</th>
                  <th className="text-left px-3 py-2.5">Reference</th>
                  <th className="text-left px-3 py-2.5">Description &amp; Role</th>
                  <th className="text-right px-4 py-2.5">Amount (₹)</th>
                  <th className="text-left px-3 py-2.5">Status</th>
                  <th className="text-right px-4 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDocs.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-10 text-center text-slate-500">
                      No General Ledger documents match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredDocs.map((doc) => {
                    const isExpanded = expandedDocId === doc.id;
                    const docTotal = doc.lines.reduce((s, l) => s + l.debit, 0);
                    const isDraft = doc.status === 'Draft';
                    const canReverse =
                      canPost && doc.status === 'Posted' && doc.documentType !== 'OB' && doc.documentType !== 'RE';

                    return (
                      <React.Fragment key={doc.id}>
                        <tr
                          onClick={() => setExpandedDocId(isExpanded ? null : doc.id)}
                          className={`hover:bg-slate-50 cursor-pointer transition-colors ${
                            isDraft ? 'bg-amber-50/20' : ''
                          }`}
                        >
                          <td className="px-3 py-3 text-slate-400">
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </td>
                          <td className="px-3 py-3 font-mono font-semibold text-[#0A6ED1]">
                            <div>{doc.documentNumber}</div>
                            {doc.draftNumber && doc.status !== 'Draft' && (
                              <div className="text-[10px] text-slate-400 font-normal">
                                from {doc.draftNumber}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 font-mono text-slate-700">{doc.documentType}</td>
                          <td className="px-3 py-3 font-mono text-slate-600 whitespace-nowrap">
                            {formatDateIN(doc.postingDate)}
                          </td>
                          <td className="px-3 py-3 font-mono text-slate-600">
                            P{String(doc.fiscalPeriod).padStart(2, '0')}
                          </td>
                          <td className="px-3 py-3 font-mono text-slate-700">{doc.reference}</td>
                          <td className="px-3 py-3">
                            <div className="font-medium text-slate-900">{doc.headerText}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {doc.subledgerModule || 'GL'} · {doc.postedByRole}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono font-semibold text-right text-slate-900 tabular-nums">
                            {formatINR(docTotal)}
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`text-xs font-medium ${
                                doc.status === 'Reversed'
                                  ? 'text-red-600'
                                  : doc.status === 'Draft'
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {doc.status}
                            </span>
                          </td>
                          <td
                            className="px-4 py-3 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailDoc(doc)}
                                title="View full transaction details"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                              >
                                <Eye className="w-3 h-3" /> Details
                              </button>

                              {isDraft && canPost && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditDraftModal(doc)}
                                    title="Edit draft journal entry"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0A6ED1] border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
                                  >
                                    <Edit3 className="w-3 h-3" /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === doc.id}
                                    onClick={() => handlePostDraft(doc.id)}
                                    title="Validate and post draft to General Ledger"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] rounded cursor-pointer"
                                  >
                                    <Send className="w-3 h-3" /> Post
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === doc.id}
                                    onClick={() => handleDeleteDraft(doc.id)}
                                    title="Discard draft"
                                    className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}

                              {canReverse && (
                                <button
                                  type="button"
                                  disabled={busyId === doc.id}
                                  onClick={() => handleReverse(doc.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Reverse
                                </button>
                              )}

                              {doc.reversedByDoc && (
                                <span className="text-[11px] font-mono text-slate-400">
                                  Rev: {doc.reversedByDoc}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={10} className="px-8 py-4 border-t border-slate-200">
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                <div className="text-[11px] font-semibold text-slate-600">
                                  Line Items (BSEG) for {doc.status === 'Draft' ? 'Draft' : 'Document'}{' '}
                                  {doc.documentNumber} · Doc Date: {formatDateIN(doc.documentDate)}
                                </div>
                              </div>
                              <table className="w-full text-xs bg-white border border-slate-200 rounded">
                                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                                  <tr>
                                    <th className="text-left px-3 py-2 font-medium w-12">Line</th>
                                    <th className="text-left px-3 py-2 font-medium w-28">Account Code</th>
                                    <th className="text-left px-3 py-2 font-medium">Account Name</th>
                                    <th className="text-left px-3 py-2 font-medium">Cost Centre</th>
                                    <th className="text-left px-3 py-2 font-medium">Narration</th>
                                    <th className="text-right px-3 py-2 font-medium">Debit (₹)</th>
                                    <th className="text-right px-3 py-2 font-medium">Credit (₹)</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {doc.lines.map((line) => (
                                    <tr key={line.lineNumber}>
                                      <td className="px-3 py-2 font-mono text-slate-500">
                                        {String(line.lineNumber).padStart(3, '0')}
                                      </td>
                                      <td className="px-3 py-2 font-mono font-medium text-slate-800">
                                        {line.accountCode}
                                      </td>
                                      <td className="px-3 py-2 text-slate-700">{line.accountName}</td>
                                      <td className="px-3 py-2 font-mono text-slate-600">
                                        {line.costCentreId || '—'}
                                      </td>
                                      <td className="px-3 py-2 text-slate-700">{line.description}</td>
                                      <td className="px-3 py-2 font-mono text-right text-slate-900 tabular-nums">
                                        {line.debit > 0 ? formatINR(line.debit) : '—'}
                                      </td>
                                      <td className="px-3 py-2 font-mono text-right text-slate-900 tabular-nums">
                                        {line.credit > 0 ? formatINR(line.credit) : '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* GL Debit & Credit Balances ALV Grid */
        <div className="sap-tile overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-2 bg-[#F7F9FB]">
            <div className="text-xs font-semibold text-[#1D2D3E]">
              General Ledger Account Debit &amp; Credit Balances (FBL3N · Derived from Posted Documents)
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#107E3E]">
              <CheckCircle2 className="w-4 h-4" />
              {state.computed.isBalanced ? 'Trial Balance Reconciled (Dr = Cr)' : 'Out of Balance'}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="sap-alv-table">
              <thead>
                <tr>
                  <th className="text-left px-4 py-2.5">Account Code</th>
                  <th className="text-left px-3 py-2.5">Account Name</th>
                  <th className="text-left px-3 py-2.5">Category</th>
                  <th className="text-left px-3 py-2.5">Status</th>
                  <th className="text-right px-3 py-2.5">Total Debit (₹)</th>
                  <th className="text-right px-3 py-2.5">Total Credit (₹)</th>
                  <th className="text-right px-4 py-2.5">Net Balance (₹)</th>
                  <th className="text-right px-4 py-2.5">Ledger Filter</th>
                </tr>
              </thead>
              <tbody>
                {state.computed.trialBalance.map((row) => (
                  <tr key={row.account.code} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-semibold text-[#0A6ED1]">
                      {row.account.code}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{row.account.name}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {row.account.type} · {row.account.category}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`text-xs font-medium ${
                          row.account.isActive ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {row.account.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                      {formatINR(row.totalDebit)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                      {formatINR(row.totalCredit)}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-right text-slate-900 tabular-nums">
                      {formatINR(row.netBalance)}{' '}
                      <span className="text-[10px] font-normal text-slate-500">
                        {row.signedBalance >= 0 ? 'Dr' : 'Cr'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setAccountFilter(row.account.code);
                          setActiveView('entries');
                        }}
                        className="text-[11px] font-medium text-[#0A6ED1] hover:underline cursor-pointer"
                      >
                        View Entries
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-semibold text-xs">
                <tr>
                  <td colSpan={4} className="px-4 py-3 text-slate-900">
                    Cumulative General Ledger Totals
                  </td>
                  <td className="px-3 py-3 font-mono text-right text-slate-900 tabular-nums">
                    {formatINR(state.computed.totalTrialDebit)}
                  </td>
                  <td className="px-3 py-3 font-mono text-right text-emerald-700 tabular-nums">
                    {formatINR(state.computed.totalTrialCredit)}
                  </td>
                  <td colSpan={2} className="px-4 py-3 text-right font-mono text-emerald-700">
                    Difference: {formatINR(Math.abs(state.computed.totalTrialDebit - state.computed.totalTrialCredit))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Transaction Details Modal (SAP FB03 Display Document) */}
      {detailDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Display Document (FB03) · {detailDoc.documentNumber} ({DOC_TYPE_LABELS[detailDoc.documentType]})
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                  Status: {detailDoc.status} · Created {formatDateTimeIN(detailDoc.createdAt)} · Role: {detailDoc.postedByRole}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailDoc(null)}
                className="p-1.5 text-slate-300 hover:text-white hover:bg-[#293E54] rounded cursor-pointer"
                aria-label="Close transaction details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-slate-50 border border-slate-200 rounded-md p-4">
                <div>
                  <div className="text-slate-500">Document Number</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {detailDoc.documentNumber}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Posting Date</div>
                  <div className="font-mono font-medium text-slate-900 mt-0.5">
                    {formatDateIN(detailDoc.postingDate)} (P{String(detailDoc.fiscalPeriod).padStart(2, '0')})
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Document Date</div>
                  <div className="font-mono font-medium text-slate-900 mt-0.5">
                    {formatDateIN(detailDoc.documentDate)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Reference Number</div>
                  <div className="font-mono font-medium text-slate-900 mt-0.5">
                    {detailDoc.reference}
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <div className="text-slate-500">Description (Header Narration)</div>
                  <div className="font-medium text-slate-900 mt-0.5">{detailDoc.headerText}</div>
                </div>
                <div>
                  <div className="text-slate-500">Origin Module</div>
                  <div className="font-mono font-medium text-slate-900 mt-0.5">
                    {detailDoc.subledgerModule || 'GL'}
                    {detailDoc.subledgerRefId ? ` · ${detailDoc.subledgerRefId}` : ''}
                  </div>
                </div>
              </div>

              {(detailDoc.reversesDoc || detailDoc.reversedByDoc) && (
                <div className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-700 font-mono">
                  {detailDoc.reversesDoc && `Reversal of Document: ${detailDoc.reversesDoc}`}
                  {detailDoc.reversedByDoc && `Reversed by Document: ${detailDoc.reversedByDoc}`}
                </div>
              )}

              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="text-left px-3 py-2.5 font-medium w-12">Line</th>
                      <th className="text-left px-3 py-2.5 font-medium">Account Code</th>
                      <th className="text-left px-3 py-2.5 font-medium">Account Name</th>
                      <th className="text-left px-3 py-2.5 font-medium">Cost Centre</th>
                      <th className="text-left px-3 py-2.5 font-medium">Narration</th>
                      <th className="text-right px-3 py-2.5 font-medium">Debit (₹)</th>
                      <th className="text-right px-3 py-2.5 font-medium">Credit (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailDoc.lines.map((line) => (
                      <tr key={line.lineNumber}>
                        <td className="px-3 py-2.5 font-mono text-slate-500">
                          {String(line.lineNumber).padStart(3, '0')}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-800">
                          {line.accountCode}
                        </td>
                        <td className="px-3 py-2.5 text-slate-800">{line.accountName}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-600">
                          {line.costCentreId || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">{line.description}</td>
                        <td className="px-3 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                          {line.debit > 0 ? formatINR(line.debit) : '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                          {line.credit > 0 ? formatINR(line.credit) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold">
                    <tr>
                      <td colSpan={5} className="px-3 py-2.5 text-right text-slate-700">
                        Document Totals:
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                        {formatINR(detailDoc.lines.reduce((s, l) => s + l.debit, 0))}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                        {formatINR(detailDoc.lines.reduce((s, l) => s + l.credit, 0))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-end gap-2.5">
              {detailDoc.status === 'Draft' && canPost && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const d = detailDoc;
                      setDetailDoc(null);
                      openEditDraftModal(d);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0A6ED1] border border-blue-200 rounded-md hover:bg-blue-50 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit Draft
                  </button>
                  <button
                    type="button"
                    disabled={busyId === detailDoc.id}
                    onClick={() => handlePostDraft(detailDoc.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] rounded-md cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> Post to GL
                  </button>
                </>
              )}
              {canPost && detailDoc.status === 'Posted' && detailDoc.documentType !== 'OB' && detailDoc.documentType !== 'RE' && (
                <button
                  type="button"
                  disabled={busyId === detailDoc.id}
                  onClick={() => handleReverse(detailDoc.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 border border-red-200 rounded-md hover:bg-red-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reverse Document
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailDoc(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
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
