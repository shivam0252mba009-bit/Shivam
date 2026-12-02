import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, FileText, Plus, Save, Trash2, X } from 'lucide-react';
import { useFico } from '../context/FicoContext.tsx';
import { formatDateIN, formatINR, round2, todayISO } from '../utils/format.ts';

interface DraftLine {
  accountCode: string;
  debit: string;
  credit: string;
  costCentreId: string;
  description: string;
}

const DEFAULT_LINES: DraftLine[] = [
  {
    accountCode: '530100',
    debit: '50000',
    credit: '',
    costCentreId: 'CC-400',
    description: 'Cloud & ERP monthly cluster usage',
  },
  {
    accountCode: '110100',
    debit: '',
    credit: '50000',
    costCentreId: '',
    description: 'HDFC Bank account settlement',
  },
];

export const PostJournalModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const {
    state,
    editingDraft,
    adjustmentSource,
    postJournal,
    saveDraftJournal,
    updateDraftJournal,
    postDraftJournal,
    activeRole,
    lastMutationError,
    clearLastMutationError,
    pushToast,
  } = useFico();

  const [postingDate, setPostingDate] = useState(todayISO());
  const [documentDate, setDocumentDate] = useState(todayISO());
  const [reference, setReference] = useState('');
  const [headerText, setHeaderText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>(DEFAULT_LINES);

  useEffect(() => {
    if (!open) return;
    clearLastMutationError();
    if (editingDraft) {
      setPostingDate(editingDraft.postingDate);
      setDocumentDate(editingDraft.documentDate || editingDraft.postingDate);
      setReference(editingDraft.reference);
      setHeaderText(editingDraft.headerText);
      setLines(
        editingDraft.lines.map((l) => ({
          accountCode: l.accountCode,
          debit: l.debit > 0 ? String(l.debit) : '',
          credit: l.credit > 0 ? String(l.credit) : '',
          costCentreId: l.costCentreId || '',
          description: l.description || '',
        }))
      );
    } else if (adjustmentSource) {
      setPostingDate(todayISO());
      setDocumentDate(todayISO());
      setReference(`ADJ-${adjustmentSource.documentNumber}`);
      setHeaderText(`Adjustment for Doc ${adjustmentSource.documentNumber}: ${adjustmentSource.headerText}`);
      setLines(
        adjustmentSource.lines.map((l) => ({
          accountCode: l.accountCode,
          debit: l.credit > 0 ? String(l.credit) : '',
          credit: l.debit > 0 ? String(l.debit) : '',
          costCentreId: l.costCentreId || '',
          description: `Adjustment for Doc ${adjustmentSource.documentNumber}: ${l.description}`,
        }))
      );
    } else {
      setPostingDate(todayISO());
      setDocumentDate(todayISO());
      setReference('');
      setHeaderText('');
      setLines(DEFAULT_LINES);
    }
  }, [open, editingDraft, adjustmentSource, clearLastMutationError]);

  const allAccounts = useMemo(() => state?.accounts || [], [state?.accounts]);
  const activeAccounts = useMemo(
    () => allAccounts.filter((a) => a.isActive),
    [allAccounts]
  );
  const costCentres = useMemo(
    () => (state?.costCentres || []).filter((c) => c.isActive),
    [state?.costCentres]
  );

  const totals = useMemo(() => {
    const debitCents = lines.reduce(
      (s, l) => s + Math.round((Number(l.debit) || 0) * 100),
      0
    );
    const creditCents = lines.reduce(
      (s, l) => s + Math.round((Number(l.credit) || 0) * 100),
      0
    );
    const debit = debitCents / 100;
    const credit = creditCents / 100;
    const diffCents = debitCents - creditCents;
    const diff = diffCents / 100;
    const hasNegative = lines.some((l) => Number(l.debit) < 0 || Number(l.credit) < 0);
    const hasBoth = lines.some((l) => Number(l.debit) > 0 && Number(l.credit) > 0);
    const hasEmptyAmt = lines.some((l) => (Number(l.debit) || 0) === 0 && (Number(l.credit) || 0) === 0);
    const missingNarration = lines.some((l) => !l.description.trim());
    const balanced =
      lines.length >= 2 &&
      debitCents > 0 &&
      diffCents === 0 &&
      !hasNegative &&
      !hasBoth &&
      !hasEmptyAmt;

    return {
      debit,
      credit,
      diff,
      hasNegative,
      hasBoth,
      hasEmptyAmt,
      missingNarration,
      balanced,
    };
  }, [lines]);

  if (!open) return null;

  const updateLine = (idx: number, field: keyof DraftLine, value: string) => {
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        const next = { ...line, [field]: value };
        if (field === 'debit' && Number(value) > 0) next.credit = '';
        if (field === 'credit' && Number(value) > 0) next.debit = '';
        return next;
      })
    );
  };

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      {
        accountCode: activeAccounts[0]?.code || '110100',
        debit: '',
        credit: '',
        costCentreId: '',
        description: '',
      },
    ]);
  };

  const removeLine = (idx: number) => {
    if (lines.length <= 2) return;
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const applyTemplate = (preset: 'expense' | 'vendor-pay' | 'cust-inv' | 'cust-rcpt') => {
    if (preset === 'expense') {
      setHeaderText('Accrued Utility & Operations Expense Recognition');
      setLines([
        { accountCode: '530220', debit: '45000', credit: '', costCentreId: 'CC-200', description: 'Plant electricity accrual' },
        { accountCode: '220300', debit: '', credit: '45000', costCentreId: '', description: 'Outstanding expenses payable' },
      ]);
    } else if (preset === 'vendor-pay') {
      setHeaderText('Vendor Liability Settlement via HDFC Bank');
      setLines([
        { accountCode: '210000', debit: '75000', credit: '', costCentreId: '', description: 'Clear AP vendor balance' },
        { accountCode: '110100', debit: '', credit: '75000', costCentreId: '', description: 'HDFC Bank NEFT outflow' },
      ]);
    } else if (preset === 'cust-inv') {
      setHeaderText('Accrued Service Revenue Billing to Customer');
      setLines([
        { accountCode: '120000', debit: '120000', credit: '', costCentreId: '', description: 'AR Customer receivable debit' },
        { accountCode: '410200', debit: '', credit: '120000', costCentreId: 'CC-400', description: 'IT & Engineering Service Revenue' },
      ]);
    } else if (preset === 'cust-rcpt') {
      setHeaderText('Customer Invoice Collection Receipt via HDFC');
      setLines([
        { accountCode: '110100', debit: '120000', credit: '', costCentreId: '', description: 'HDFC Bank inward RTGS receipt' },
        { accountCode: '120000', debit: '', credit: '120000', costCentreId: '', description: 'Clear AR customer receivable' },
      ]);
    }
  };

  const buildPayload = () => ({
    postingDate,
    documentDate,
    documentType: 'SA' as const,
    reference: reference.trim(),
    headerText: headerText.trim(),
    lines: lines.map((l) => ({
      accountCode: l.accountCode,
      debit: round2(Number(l.debit) || 0),
      credit: round2(Number(l.credit) || 0),
      costCentreId: l.costCentreId || undefined,
      description: l.description.trim(),
    })),
  });

  const handleSaveDraft = async () => {
    if (submitting) return;
    if (!headerText.trim()) {
      pushToast({
        type: 'error',
        title: 'Description Required',
        detail: 'Please enter a Description / Header Narration before saving a draft.',
      });
      return;
    }
    setSubmitting(true);
    const ok = editingDraft
      ? await updateDraftJournal(editingDraft.id, buildPayload())
      : await saveDraftJournal(buildPayload());
    setSubmitting(false);
    if (ok) onClose();
  };

  const handleSubmitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    if (editingDraft) {
      // Save latest draft edits first, then atomically post to GL
      const updated = await updateDraftJournal(editingDraft.id, buildPayload());
      if (updated) {
        const posted = await postDraftJournal(editingDraft.id);
        setSubmitting(false);
        if (posted) onClose();
        return;
      }
      setSubmitting(false);
      return;
    }
    const ok = await postJournal(buildPayload());
    setSubmitting(false);
    if (ok) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
      <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* SAP FB50 Dialog Header */}
        <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
          <div>
            <h2 className="font-display font-semibold text-sm sm:text-base text-white">
              {editingDraft
                ? `Edit Draft G/L Document · FB50 (${editingDraft.draftNumber || editingDraft.documentNumber})`
                : adjustmentSource
                  ? `Post Adjustment G/L Document · FB50 (Ref: ${adjustmentSource.documentNumber})`
                  : 'Enter G/L Account Document (FB50 · Doc Type SA)'}
            </h2>
            <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
              Company Code {state?.settings.companyCode || 'OR01'} · Accrual Double-Entry · Acting Role: {activeRole}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-[#293E54] rounded cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmitPost} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Header fields: Document Number, Posting Date, Document Date, Reference Number, Description */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Document Number
              </label>
              <input
                type="text"
                readOnly
                value={
                  editingDraft
                    ? `${editingDraft.draftNumber || editingDraft.documentNumber} (Draft)`
                    : 'Auto-generated on Post'
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 bg-slate-50 text-slate-600 rounded-md font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Posting Date * <span className="text-[11px] text-slate-400 font-mono">({formatDateIN(postingDate)})</span>
              </label>
              <input
                type="date"
                required
                value={postingDate}
                onChange={(e) => setPostingDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A6ED1] font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Document Date * <span className="text-[11px] text-slate-400 font-mono">({formatDateIN(documentDate)})</span>
              </label>
              <input
                type="date"
                required
                value={documentDate}
                onChange={(e) => setDocumentDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A6ED1] font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reference Number *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. JV-DEC-2026-01"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A6ED1] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-6">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Description (Document Header Narration) *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Monthly Cloud Cluster & Utility Accrual"
                value={headerText}
                onChange={(e) => setHeaderText(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
              />
            </div>
            <div className="lg:col-span-6">
              <div className="text-[11px] font-medium text-slate-500 mb-1">
                Standard Accounting Treatment Templates
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyTemplate('expense')}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                >
                  Expense Accrual
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate('vendor-pay')}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                >
                  Vendor Payment
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate('cust-inv')}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                >
                  Customer Invoice
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplate('cust-rcpt')}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                >
                  Customer Receipt
                </button>
              </div>
            </div>
          </div>

          {/* Line items */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700">
                Journal Line Items (Minimum 2 Lines · Debit or Credit per Line)
              </span>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0A6ED1] hover:text-[#0052B4] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Journal Line
              </button>
            </div>

            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="text-left px-2.5 py-2 font-medium w-32">Account Code *</th>
                    <th className="text-left px-2.5 py-2 font-medium min-w-[160px]">Account Name</th>
                    <th className="text-left px-2.5 py-2 font-medium w-44">Cost Centre</th>
                    <th className="text-left px-2.5 py-2 font-medium min-w-[170px]">Narration *</th>
                    <th className="text-right px-2.5 py-2 font-medium w-28">Debit Amount (₹)</th>
                    <th className="text-right px-2.5 py-2 font-medium w-28">Credit Amount (₹)</th>
                    <th className="w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((line, idx) => {
                    const selectedAcc = allAccounts.find((a) => a.code === line.accountCode);
                    const needsCC = Boolean(selectedAcc?.requiresCostCentre);
                    const isInactiveAcc = selectedAcc && !selectedAcc.isActive;
                    return (
                      <tr key={idx}>
                        <td className="p-2">
                          <select
                            aria-label={`Line ${idx + 1} Account Code`}
                            value={line.accountCode}
                            onChange={(e) => updateLine(idx, 'accountCode', e.target.value)}
                            className={`w-full px-2 py-1.5 border rounded text-xs font-mono focus:outline-none focus:ring-1 focus:ring-[#0A6ED1] ${
                              isInactiveAcc ? 'border-red-400 bg-red-50/40' : 'border-slate-200'
                            }`}
                          >
                            {allAccounts.map((a) => (
                              <option key={a.code} value={a.code} disabled={!a.isActive}>
                                {a.code} {!a.isActive ? '(Inactive)' : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2">
                          <div className="text-xs font-medium text-slate-800">
                            {selectedAcc ? selectedAcc.name : 'Unknown Account'}
                          </div>
                          {selectedAcc && (
                            <div className="text-[11px] text-slate-500">
                              {selectedAcc.type} · {selectedAcc.category}
                              {isInactiveAcc && (
                                <span className="text-red-600 font-medium ml-1">(Inactive)</span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="p-2">
                          <select
                            aria-label={`Line ${idx + 1} Cost Centre`}
                            value={line.costCentreId}
                            onChange={(e) => updateLine(idx, 'costCentreId', e.target.value)}
                            className={`w-full px-2 py-1.5 border rounded text-xs focus:outline-none focus:ring-1 focus:ring-[#0A6ED1] ${
                              needsCC && !line.costCentreId
                                ? 'border-amber-400 bg-amber-50/40'
                                : 'border-slate-200'
                            }`}
                          >
                            <option value="">{needsCC ? 'Required for Expense' : '— Optional —'}</option>
                            {costCentres.map((cc) => (
                              <option key={cc.id} value={cc.id}>
                                {cc.id} · {cc.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            required
                            placeholder="Line narration *"
                            value={line.description}
                            onChange={(e) => updateLine(idx, 'description', e.target.value)}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-[#0A6ED1]"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0.00"
                            value={line.debit}
                            onChange={(e) => updateLine(idx, 'debit', e.target.value)}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs text-right font-mono focus:outline-none focus:ring-1 focus:ring-[#0A6ED1]"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0.00"
                            value={line.credit}
                            onChange={(e) => updateLine(idx, 'credit', e.target.value)}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs text-right font-mono focus:outline-none focus:ring-1 focus:ring-[#0A6ED1]"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeLine(idx)}
                            disabled={lines.length <= 2}
                            className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                            aria-label="Remove line"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Live Double-Entry Balance Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 bg-slate-50 border border-slate-200 rounded-md text-xs">
            <div className="flex items-center gap-2">
              {totals.balanced && !totals.missingNarration ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-medium text-emerald-700">
                    Double-Entry Balanced &amp; Ready to Post (Total Debit = Total Credit)
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="font-medium text-amber-800">
                    {totals.hasNegative
                      ? 'Negative amounts are not allowed.'
                      : totals.hasBoth
                        ? 'A single line cannot have both Debit and Credit.'
                        : totals.hasEmptyAmt
                          ? 'Every line requires either a Debit or Credit amount.'
                          : totals.missingNarration
                            ? 'Every journal line requires a Narration before posting (you may still Save as Draft).'
                            : `Out of Balance · Difference: ${formatINR(Math.abs(totals.diff))}`}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-6 font-mono tabular-nums">
              <span>
                Dr: <strong className="text-slate-900">{formatINR(totals.debit)}</strong>
              </span>
              <span>
                Cr: <strong className="text-slate-900">{formatINR(totals.credit)}</strong>
              </span>
            </div>
          </div>

          {lastMutationError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <div className="font-semibold text-red-900">
                  Transaction Rejected — No Journal Entry Posted
                </div>
                <div className="mt-0.5">{lastMutationError}</div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              Drafts do not affect General Ledger balances or Financial Reports until posted.
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSaveDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {editingDraft ? 'Update Draft' : 'Save as Draft'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#0052B4] disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Validating & Posting...'
                  : editingDraft
                    ? 'Save & Post to GL'
                    : 'Post Journal Document'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
