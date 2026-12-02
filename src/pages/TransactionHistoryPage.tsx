import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FilePlus2,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useFico } from '../context/FicoContext.tsx';
import { FinancialReportsResponse, JournalDocument } from '../types/fico.ts';
import { formatDateIN, formatDateTimeIN, formatINR, round2, todayISO } from '../utils/format.ts';

type HistoryTab = 'audit' | 'verification';

interface WorkflowStepResult {
  step: number;
  title: string;
  status: 'pending' | 'passed' | 'failed';
  detail: string;
}

interface TestCaseOutcome {
  id: 'TC1' | 'TC2' | 'TC3';
  status: 'idle' | 'running' | 'passed' | 'failed';
  httpStatus?: number;
  message?: string;
  proofLines: string[];
}

const INITIAL_WORKFLOW_STEPS: WorkflowStepResult[] = [
  { step: 1, title: 'Create Vendor Master Record', status: 'pending', detail: 'Pending execution' },
  { step: 2, title: 'Create Vendor Invoice for ₹50,000', status: 'pending', detail: 'Pending execution' },
  { step: 3, title: 'Validate & Post Vendor Invoice (KR)', status: 'pending', detail: 'Pending execution' },
  {
    step: 4,
    title: 'Verify Auto GL Entry (Dr Expense ₹50,000 / Cr AP ₹50,000)',
    status: 'pending',
    detail: 'Pending execution',
  },
  { step: 5, title: 'Verify Invoice Appears in Accounts Payable', status: 'pending', detail: 'Pending execution' },
  { step: 6, title: 'Record Partial Vendor Payment of ₹20,000', status: 'pending', detail: 'Pending execution' },
  {
    step: 7,
    title: 'Verify Auto Payment Entry (Dr AP ₹20,000 / Cr Bank ₹20,000)',
    status: 'pending',
    detail: 'Pending execution',
  },
  {
    step: 8,
    title: 'Verify Remaining AP Balance ₹30,000 (Partially Paid)',
    status: 'pending',
    detail: 'Pending execution',
  },
  {
    step: 9,
    title: 'Verify GL Journal Entries & Audit Trail Recorded',
    status: 'pending',
    detail: 'Pending execution',
  },
  {
    step: 10,
    title: 'Verify Updated Trial Balance & Financial Reports',
    status: 'pending',
    detail: 'Pending execution',
  },
];

export const TransactionHistoryPage: React.FC = () => {
  const {
    state,
    activeRole,
    refreshState,
    reverseJournal,
    openAdjustmentJournalModal,
    openNewJournalModal,
    resetDemoData,
    canPerformAction,
    setActiveNav,
    pushToast,
    lastMutationError,
    clearLastMutationError,
  } = useFico();

  const [activeTab, setActiveTab] = useState<HistoryTab>('audit');

  // Part D Audit Filters
  const [moduleFilter, setModuleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  // Inspect & Reverse Modals
  const [inspectedDoc, setInspectedDoc] = useState<JournalDocument | null>(null);
  const [reversalTarget, setReversalTarget] = useState<JournalDocument | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversing, setReversing] = useState(false);

  // Part B E2E Workflow State
  const [workflowRunning, setWorkflowRunning] = useState(false);
  const [workflowSteps, setWorkflowSteps] = useState<WorkflowStepResult[]>(INITIAL_WORKFLOW_STEPS);
  const [workflowArtifacts, setWorkflowArtifacts] = useState<{
    vendorId?: string;
    invoiceNumber?: string;
    krDocNumber?: string;
    kzDocNumber?: string;
  }>({});

  // Part C Mandatory Test Cases State
  const [tc1, setTc1] = useState<TestCaseOutcome>({ id: 'TC1', status: 'idle', proofLines: [] });
  const [tc2, setTc2] = useState<TestCaseOutcome>({ id: 'TC2', status: 'idle', proofLines: [] });
  const [tc3, setTc3] = useState<TestCaseOutcome>({ id: 'TC3', status: 'idle', proofLines: [] });
  const [runningAllTests, setRunningAllTests] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);

  const docLookup = useMemo(() => {
    const byId = new Map<string, JournalDocument>();
    const byNum = new Map<string, JournalDocument>();
    if (!state) return { byId, byNum };
    for (const d of state.journalEntries) {
      byId.set(d.id, d);
      byNum.set(d.documentNumber, d);
    }
    return { byId, byNum };
  }, [state]);

  const filteredEvents = useMemo(() => {
    if (!state) return [];
    const q = search.trim().toLowerCase();
    return state.auditTrail.filter((ev) => {
      if (moduleFilter !== 'ALL' && ev.module !== moduleFilter) return false;
      const derivedStatus = ev.postingStatus || 'Posted';
      if (statusFilter !== 'ALL' && derivedStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        ev.id.toLowerCase().includes(q) ||
        (ev.documentNumber || '').toLowerCase().includes(q) ||
        (ev.referenceNumber || '').toLowerCase().includes(q) ||
        (ev.transactionType || ev.action).toLowerCase().includes(q) ||
        ev.summary.toLowerCase().includes(q) ||
        ev.actorRole.toLowerCase().includes(q)
      );
    });
  }, [state, moduleFilter, statusFilter, search]);

  const auditSummary = useMemo(() => {
    const events = state?.auditTrail || [];
    const postedCount = events.filter((e) => (e.postingStatus || 'Posted') === 'Posted').length;
    const reversedCount = events.filter((e) => e.postingStatus === 'Reversed').length;
    const draftCount = events.filter((e) => e.postingStatus === 'Draft').length;
    return { total: events.length, postedCount, reversedCount, draftCount };
  }, [state?.auditTrail]);

  if (!state) return null;

  const canModifyGL = canPerformAction('GL');

  const getPostingStatusClass = (status?: string) => {
    if (status === 'Reversed') return 'text-red-600 font-semibold';
    if (status === 'Rejected') return 'text-red-700 font-semibold';
    if (status === 'Draft') return 'text-amber-700 font-medium';
    if (status === 'Master Updated' || status === 'Configuration') return 'text-slate-600 font-medium';
    return 'text-emerald-700 font-medium';
  };

  const exportAuditCSV = () => {
    let csv =
      'Transaction ID,Document Number,Transaction Type,Posting Date,Timestamp,Reference Number,Created By,Posting Status,Amount (INR),Audit Summary\n';
    for (const ev of filteredEvents) {
      const dateStr = formatDateIN(ev.postingDate || ev.timestamp.slice(0, 10));
      csv += `"${ev.id}","${ev.documentNumber || ''}","${(ev.transactionType || ev.action).replace(/"/g, '""')}","${dateStr}","${formatDateTimeIN(ev.timestamp)}","${(ev.referenceNumber || '').replace(/"/g, '""')}","${ev.actorRole}","${ev.postingStatus || 'Posted'}",${ev.amount ?? ''},"${ev.summary.replace(/"/g, '""')}"\n`;
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Orane_${state.settings.companyCode}_Audit_Trail.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversalTarget || reversing) return;
    setReversing(true);
    const ok = await reverseJournal(reversalTarget.id, reversalReason.trim() || undefined);
    setReversing(false);
    if (ok) {
      setReversalTarget(null);
      setReversalReason('');
    }
  };

  // Helper for real API calls in Part B & Part C verification
  const apiRequest = async <T,>(
    url: string,
    method: 'GET' | 'POST',
    body?: unknown
  ): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> => {
    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-fico-role': activeRole,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json()) as T & { error?: string };
    return { ok: res.ok, status: res.status, data };
  };

  // PART B: Execute 10-Step End-to-End Vendor Invoice to Payment Workflow
  const runPartBWorkflow = async () => {
    if (workflowRunning) return;
    setWorkflowRunning(true);
    const steps: WorkflowStepResult[] = INITIAL_WORKFLOW_STEPS.map((s) => ({ ...s }));
    const markStep = (stepNo: number, status: 'passed' | 'failed', detail: string) => {
      const idx = stepNo - 1;
      steps[idx] = { ...steps[idx], status, detail };
      setWorkflowSteps([...steps]);
    };

    try {
      const tag = Date.now().toString().slice(-5);
      const today = todayISO();
      const invNo = `E2E-INV-${tag}`;
      const payRef = `NEFT-E2E-${tag}`;

      // Step 1: Create Vendor
      const vRes = await apiRequest<{ vendor?: { id: string; name: string } }>('/api/fico/vendors', 'POST', {
        name: `Sahyadri Precision Engineering (${tag})`,
        contactNumber: '+91 20 2714 8820',
        email: `ap-e2e-${tag}@sahyadri.in`,
        address: 'Plot E-14, Bhosari MIDC, Pune 411026',
        city: 'Pune',
        gstin: `27AABCS${tag.slice(0, 4)}A1Z5`,
        openingBalance: 0,
        paymentTermsDays: 30,
        isActive: true,
      });
      if (!vRes.ok || !vRes.data.vendor) {
        markStep(1, 'failed', vRes.data.error || 'Vendor creation failed.');
        setWorkflowRunning(false);
        return;
      }
      const vendor = vRes.data.vendor;
      markStep(1, 'passed', `Created active vendor ${vendor.id} · ${vendor.name}`);

      // Steps 2 & 3: Create & Post ₹50,000 Vendor Invoice (0% GST for exact ₹50,000 entry)
      const invRes = await apiRequest<{
        invoice?: {
          id: string;
          invoiceNumber: string;
          totalAmount: number;
          glDocumentNumber: string;
        };
        state?: typeof state;
      }>('/api/fico/ap/invoices', 'POST', {
        vendorId: vendor.id,
        invoiceNumber: invNo,
        invoiceDate: today,
        dueDate: '2027-02-28',
        expenseAccountCode: '510100',
        costCentreId: 'CC-200',
        baseAmount: 50000,
        gstRatePct: 0,
        description: 'CNC Spindle Calibration & Preventative Maintenance (E2E Verification)',
      });
      if (!invRes.ok || !invRes.data.invoice || !invRes.data.state) {
        markStep(2, 'failed', invRes.data.error || 'Vendor invoice creation failed.');
        setWorkflowRunning(false);
        return;
      }
      const createdInv = invRes.data.invoice;
      markStep(2, 'passed', `Prepared Vendor Invoice ${createdInv.invoiceNumber} for ${formatINR(50000)}`);
      markStep(
        3,
        'passed',
        `Validated & posted to General Ledger as KR Document ${createdInv.glDocumentNumber}`
      );

      // Step 4: Verify auto-generated GL entry Dr Expense 50,000 / Cr AP 50,000
      const krDoc = invRes.data.state.journalEntries.find(
        (d) => d.documentNumber === createdInv.glDocumentNumber
      );
      const hasDrExp = krDoc?.lines.some((l) => l.accountCode === '510100' && l.debit === 50000);
      const hasCrAP = krDoc?.lines.some((l) => l.accountCode === '210000' && l.credit === 50000);
      if (!krDoc || !hasDrExp || !hasCrAP) {
        markStep(4, 'failed', 'Expected KR double-entry lines (Dr 510100 / Cr 210000) not found.');
        setWorkflowRunning(false);
        return;
      }
      markStep(
        4,
        'passed',
        `Verified Doc ${krDoc.documentNumber}: Dr 510100 (${formatINR(50000)}) / Cr 210000 (${formatINR(50000)})`
      );

      // Step 5: Verify invoice appears in Accounts Payable with Unpaid status
      const apEntry = invRes.data.state.apInvoices.find((i) => i.id === createdInv.id);
      if (!apEntry || apEntry.balanceDue !== 50000) {
        markStep(5, 'failed', 'Invoice did not appear in AP subledger with ₹50,000 balance.');
        setWorkflowRunning(false);
        return;
      }
      markStep(
        5,
        'passed',
        `AP Subledger shows ${apEntry.invoiceNumber} · Status: ${apEntry.status} · Balance: ${formatINR(apEntry.balanceDue)}`
      );

      // Step 6: Record Partial Vendor Payment of ₹20,000
      const payRes = await apiRequest<{
        glDocument?: { documentNumber: string };
        state?: typeof state;
      }>('/api/fico/ap/payments', 'POST', {
        invoiceId: createdInv.id,
        paymentAmount: 20000,
        paymentDate: today,
        bankAccountCode: '110100',
        paymentRef: payRef,
      });
      if (!payRes.ok || !payRes.data.glDocument || !payRes.data.state) {
        markStep(6, 'failed', payRes.data.error || 'Partial payment failed.');
        setWorkflowRunning(false);
        return;
      }
      const kzDocNo = payRes.data.glDocument.documentNumber;
      markStep(
        6,
        'passed',
        `Recorded partial payment of ${formatINR(20000)} via HDFC Bank (110100) · Ref ${payRef}`
      );

      // Step 7: Verify auto payment entry Dr AP 20,000 / Cr Bank 20,000
      const kzDoc = payRes.data.state.journalEntries.find((d) => d.documentNumber === kzDocNo);
      const hasDrAP = kzDoc?.lines.some((l) => l.accountCode === '210000' && l.debit === 20000);
      const hasCrBank = kzDoc?.lines.some((l) => l.accountCode === '110100' && l.credit === 20000);
      if (!kzDoc || !hasDrAP || !hasCrBank) {
        markStep(7, 'failed', 'Expected KZ clearing entry (Dr 210000 / Cr 110100) not found.');
        setWorkflowRunning(false);
        return;
      }
      markStep(
        7,
        'passed',
        `Verified Doc ${kzDoc.documentNumber}: Dr 210000 (${formatINR(20000)}) / Cr 110100 (${formatINR(20000)})`
      );

      // Step 8: Verify remaining AP balance is ₹30,000 and status is Partially Paid
      const updatedInv = payRes.data.state.apInvoices.find((i) => i.id === createdInv.id);
      if (!updatedInv || updatedInv.balanceDue !== 30000 || updatedInv.status !== 'Partially Paid') {
        markStep(
          8,
          'failed',
          `Expected balance ₹30,000 & Partially Paid, got ${updatedInv?.balanceDue} (${updatedInv?.status}).`
        );
        setWorkflowRunning(false);
        return;
      }
      markStep(
        8,
        'passed',
        `Remaining AP Balance: ${formatINR(updatedInv.balanceDue)} · Status: ${updatedInv.status} (Paid: ${formatINR(updatedInv.paidAmount)})`
      );

      // Step 9: Verify GL Journal Entries & Audit Trail
      const auditKR = payRes.data.state.auditTrail.find(
        (a) => a.documentNumber === createdInv.glDocumentNumber
      );
      const auditKZ = payRes.data.state.auditTrail.find((a) => a.documentNumber === kzDocNo);
      if (!auditKR || !auditKZ) {
        markStep(9, 'failed', 'GL documents missing from Audit Trail.');
        setWorkflowRunning(false);
        return;
      }
      markStep(
        9,
        'passed',
        `Both GL Docs (${createdInv.glDocumentNumber}, ${kzDocNo}) logged in Audit Trail (${auditKR.id}, ${auditKZ.id})`
      );

      // Step 10: Verify Trial Balance & Financial Reports
      const repRes = await apiRequest<FinancialReportsResponse>(
        '/api/fico/reports?from=2026-04-01&to=2027-03-31',
        'GET'
      );
      if (!repRes.ok || !repRes.data.trialBalance?.isClosingBalanced) {
        markStep(10, 'failed', 'Trial Balance failed verification after E2E posting.');
        setWorkflowRunning(false);
        return;
      }
      const tbTotals = repRes.data.trialBalance.totals;
      markStep(
        10,
        'passed',
        `Trial Balance Balanced: Closing Dr ${formatINR(tbTotals.closingDebit)} = Closing Cr ${formatINR(tbTotals.closingCredit)} · AP Total: ${formatINR(repRes.data.apAgeing.summary.totalOutstanding)}`
      );

      setWorkflowArtifacts({
        vendorId: vendor.id,
        invoiceNumber: createdInv.invoiceNumber,
        krDocNumber: createdInv.glDocumentNumber,
        kzDocNumber: kzDocNo,
      });

      await refreshState();
      pushToast({
        type: 'success',
        title: 'Part B E2E Workflow Verified (10/10 Steps)',
        detail: `Vendor ${vendor.id}, Invoice ${createdInv.invoiceNumber} (₹50,000), Partial Payment ₹20,000, Balance ₹30,000.`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'E2E Workflow Error',
        detail: err instanceof Error ? err.message : 'Unexpected workflow failure.',
      });
    } finally {
      setWorkflowRunning(false);
    }
  };

  // PART C: Test Case 1 — Valid Journal Entry (Dr ₹50,000 / Cr ₹50,000)
  const runTestCase1 = async (): Promise<boolean> => {
    setTc1({ id: 'TC1', status: 'running', proofLines: [] });
    try {
      const tag = Date.now().toString().slice(-4);
      const res = await apiRequest<{ document?: JournalDocument }>('/api/fico/journal', 'POST', {
        postingDate: todayISO(),
        documentDate: todayISO(),
        documentType: 'SA',
        reference: `TC1-BAL-${tag}`,
        headerText: `Test Case 1: Balanced Journal Posting (${tag})`,
        lines: [
          {
            accountCode: '530100',
            debit: 50000,
            credit: 0,
            costCentreId: 'CC-400',
            description: 'Cloud infrastructure accrual (Test Case 1 Debit)',
          },
          {
            accountCode: '110100',
            debit: 0,
            credit: 50000,
            description: 'HDFC Bank settlement (Test Case 1 Credit)',
          },
        ],
      });
      await refreshState();
      if (res.ok && res.data.document) {
        const doc = res.data.document;
        setTc1({
          id: 'TC1',
          status: 'passed',
          httpStatus: res.status,
          message: `Accepted & Posted as GL Document ${doc.documentNumber} (${doc.status}).`,
          proofLines: [
            `HTTP ${res.status} Created · Document No: ${doc.documentNumber} · Ref: ${doc.reference}`,
            `Line 1: Dr 530100 (${formatINR(50000)}) | Line 2: Cr 110100 (${formatINR(50000)})`,
            `Total Debit ${formatINR(50000)} = Total Credit ${formatINR(50000)}`,
          ],
        });
        return true;
      }
      setTc1({
        id: 'TC1',
        status: 'failed',
        httpStatus: res.status,
        message: res.data.error || 'Balanced journal entry was unexpectedly rejected.',
        proofLines: [`HTTP ${res.status}`],
      });
      return false;
    } catch (err) {
      setTc1({
        id: 'TC1',
        status: 'failed',
        message: err instanceof Error ? err.message : 'Network error running Test Case 1.',
        proofLines: [],
      });
      return false;
    }
  };

  // PART C: Test Case 2 — Invalid Unbalanced Journal Entry (Dr ₹50,000 / Cr ₹40,000)
  const runTestCase2 = async (): Promise<boolean> => {
    setTc2({ id: 'TC2', status: 'running', proofLines: [] });
    try {
      const beforeState = await apiRequest<typeof state>('/api/fico/state', 'GET');
      const beforeCount = beforeState.data.journalEntries?.length ?? state.journalEntries.length;

      const tag = Date.now().toString().slice(-4);
      const res = await apiRequest<{ document?: JournalDocument }>('/api/fico/journal', 'POST', {
        postingDate: todayISO(),
        documentDate: todayISO(),
        documentType: 'SA',
        reference: `TC2-UNBAL-${tag}`,
        headerText: `Test Case 2: Unbalanced Journal Rejection (${tag})`,
        lines: [
          {
            accountCode: '530100',
            debit: 50000,
            credit: 0,
            costCentreId: 'CC-400',
            description: 'Debit ₹50,000 line',
          },
          {
            accountCode: '110100',
            debit: 0,
            credit: 40000,
            description: 'Credit ₹40,000 line (Intentional ₹10,000 imbalance)',
          },
        ],
      });

      const afterState = await apiRequest<typeof state>('/api/fico/state', 'GET');
      const afterCount = afterState.data.journalEntries?.length ?? state.journalEntries.length;

      if (!res.ok && res.status === 400 && beforeCount === afterCount) {
        setTc2({
          id: 'TC2',
          status: 'passed',
          httpStatus: res.status,
          message: res.data.error || 'Unbalanced entry rejected.',
          proofLines: [
            `HTTP ${res.status} Bad Request · Server Validation: "${res.data.error}"`,
            `GL Document Count Before: ${beforeCount} -> After: ${afterCount} (Zero records posted)`,
          ],
        });
        return true;
      }

      setTc2({
        id: 'TC2',
        status: 'failed',
        httpStatus: res.status,
        message: 'Unbalanced entry was not properly rejected or modified ledger state.',
        proofLines: [`Before count: ${beforeCount}, After count: ${afterCount}`],
      });
      return false;
    } catch (err) {
      setTc2({
        id: 'TC2',
        status: 'failed',
        message: err instanceof Error ? err.message : 'Network error running Test Case 2.',
        proofLines: [],
      });
      return false;
    }
  };

  // PART C: Test Case 3 — Partial Vendor Payment (Invoice ₹50,000, Payment ₹20,000)
  const runTestCase3 = async (): Promise<boolean> => {
    setTc3({ id: 'TC3', status: 'running', proofLines: [] });
    try {
      const tag = Date.now().toString().slice(-5);
      const today = todayISO();

      const vRes = await apiRequest<{ vendor?: { id: string; name: string } }>('/api/fico/vendors', 'POST', {
        name: `Deccan Logistics & Freight (${tag})`,
        contactNumber: '+91 22 4012 9900',
        email: `billing-tc3-${tag}@deccanfreight.in`,
        address: 'JNPT Logistics Park, Navi Mumbai 400707',
        city: 'Mumbai',
        gstin: `27AABCD${tag.slice(0, 4)}K1Z2`,
        openingBalance: 0,
        paymentTermsDays: 30,
        isActive: true,
      });
      if (!vRes.ok || !vRes.data.vendor) {
        setTc3({
          id: 'TC3',
          status: 'failed',
          httpStatus: vRes.status,
          message: vRes.data.error || 'Could not create test vendor.',
          proofLines: [],
        });
        return false;
      }

      const invRes = await apiRequest<{
        invoice?: { id: string; invoiceNumber: string; glDocumentNumber: string };
      }>('/api/fico/ap/invoices', 'POST', {
        vendorId: vRes.data.vendor.id,
        invoiceNumber: `TC3-INV-${tag}`,
        invoiceDate: today,
        dueDate: '2027-02-28',
        expenseAccountCode: '510300',
        costCentreId: 'CC-200',
        baseAmount: 50000,
        gstRatePct: 0,
        description: 'Test Case 3 Freight & Clearing Invoice',
      });
      if (!invRes.ok || !invRes.data.invoice) {
        setTc3({
          id: 'TC3',
          status: 'failed',
          httpStatus: invRes.status,
          message: invRes.data.error || 'Could not post ₹50,000 invoice.',
          proofLines: [],
        });
        return false;
      }

      const payRes = await apiRequest<{
        glDocument?: JournalDocument;
        state?: typeof state;
      }>('/api/fico/ap/payments', 'POST', {
        invoiceId: invRes.data.invoice.id,
        paymentAmount: 20000,
        paymentDate: today,
        bankAccountCode: '110100',
        paymentRef: `UTR-TC3-${tag}`,
      });

      await refreshState();

      const updatedInv = payRes.data.state?.apInvoices.find((i) => i.id === invRes.data.invoice?.id);
      const reportsRes = await apiRequest<FinancialReportsResponse>(
        '/api/fico/reports?from=2026-04-01&to=2027-03-31',
        'GET'
      );

      if (
        payRes.ok &&
        updatedInv &&
        round2(updatedInv.balanceDue) === 30000 &&
        updatedInv.status === 'Partially Paid' &&
        reportsRes.data.trialBalance?.isClosingBalanced
      ) {
        setTc3({
          id: 'TC3',
          status: 'passed',
          httpStatus: payRes.status,
          message: `Invoice ${updatedInv.invoiceNumber} updated to Partially Paid with ₹30,000 remaining.`,
          proofLines: [
            `Vendor ${vRes.data.vendor.id} · Invoice ${updatedInv.invoiceNumber} (${formatINR(50000)}) · KR Doc: ${invRes.data.invoice.glDocumentNumber}`,
            `Partial Payment: ${formatINR(20000)} · KZ Doc: ${payRes.data.glDocument?.documentNumber} · Remaining Balance: ${formatINR(updatedInv.balanceDue)} (${updatedInv.status})`,
            `Trial Balance Verified Balanced · AP Ageing Total Outstanding: ${formatINR(reportsRes.data.apAgeing.summary.totalOutstanding)}`,
          ],
        });
        return true;
      }

      setTc3({
        id: 'TC3',
        status: 'failed',
        httpStatus: payRes.status,
        message: payRes.data.error || 'Partial payment verification failed.',
        proofLines: [],
      });
      return false;
    } catch (err) {
      setTc3({
        id: 'TC3',
        status: 'failed',
        message: err instanceof Error ? err.message : 'Network error running Test Case 3.',
        proofLines: [],
      });
      return false;
    }
  };

  const runAllTestCases = async () => {
    if (runningAllTests) return;
    setRunningAllTests(true);
    try {
      const p1 = await runTestCase1();
      const p2 = await runTestCase2();
      const p3 = await runTestCase3();
      pushToast({
        type: p1 && p2 && p3 ? 'success' : 'error',
        title: p1 && p2 && p3 ? 'All 3 Mandatory Test Cases Passed' : 'One or More Test Cases Failed',
        detail: 'Live Accounting Engine responses and GL/AP updates verified.',
      });
    } finally {
      setRunningAllTests(false);
    }
  };

  const handleResetDemo = async () => {
    if (resettingDemo) return;
    setResettingDemo(true);
    const ok = await resetDemoData();
    setResettingDemo(false);
    if (ok) {
      setWorkflowSteps(INITIAL_WORKFLOW_STEPS);
      setWorkflowArtifacts({});
      setTc1({ id: 'TC1', status: 'idle', proofLines: [] });
      setTc2({ id: 'TC2', status: 'idle', proofLines: [] });
      setTc3({ id: 'TC3', status: 'idle', proofLines: [] });
    }
  };

  const renderTestBadge = (status: TestCaseOutcome['status']) => {
    if (status === 'passed') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="w-4 h-4" /> PASSED
        </span>
      );
    }
    if (status === 'failed') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600">
          <AlertCircle className="w-4 h-4" /> FAILED
        </span>
      );
    }
    if (status === 'running') {
      return <span className="text-xs font-medium text-[#0A6ED1]">Executing...</span>;
    }
    return <span className="text-xs text-slate-400">Ready</span>;
  };

  return (
    <div className="space-y-5">
      {/* Top Sub-Navigation */}
      <div className="sap-tile px-4 flex flex-wrap items-center justify-between gap-3">
        <div className="sap-tab-bar border-b-0 flex-1 overflow-x-auto">
          <button
            type="button"
            data-active={activeTab === 'audit'}
            onClick={() => setActiveTab('audit')}
            className="sap-tab-btn"
          >
            Transaction Audit Trail &amp; Reversals (FB03/FB08 · {state.auditTrail.length})
          </button>
          <button
            type="button"
            data-active={activeTab === 'verification'}
            onClick={() => setActiveTab('verification')}
            className="sap-tab-btn inline-flex items-center gap-1.5"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            E2E Workflow &amp; Mandatory Test Suite
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 py-2">
          <button
            type="button"
            disabled={resettingDemo}
            onClick={handleResetDemo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D2D3E] bg-white border border-[#B8C4D0] rounded hover:bg-[#F5F6F7] disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {resettingDemo ? 'Restoring...' : 'Restore Baseline Demo Data'}
          </button>
          {activeTab === 'audit' && (
            <button
              type="button"
              onClick={exportAuditCSV}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#1D2D3E] bg-white border border-[#B8C4D0] rounded hover:bg-[#F5F6F7] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export Audit CSV
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: PART D AUDIT TRAIL & REVERSALS / ADJUSTMENTS */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="sap-tile p-4">
              <div className="text-xs font-medium text-[#556B82]">Total Audit Trail Events</div>
              <div className="font-mono font-semibold text-xl text-[#1D2D3E] mt-1 tabular-nums">
                {auditSummary.total}
              </div>
              <div className="text-[11px] text-[#556B82] mt-1">
                Immutable TXN log across GL, AP, AR &amp; CO
              </div>
            </div>
            <div className="sap-tile p-4">
              <div className="text-xs font-medium text-[#556B82]">Posted Ledger Events</div>
              <div className="font-mono font-semibold text-xl text-[#107E3E] mt-1 tabular-nums">
                {auditSummary.postedCount}
              </div>
              <div className="text-[11px] text-[#556B82] mt-1">
                Double-entry validated documents
              </div>
            </div>
            <div className="sap-tile p-4">
              <div className="text-xs font-medium text-[#556B82]">Reversed Entries (RE)</div>
              <div className="font-mono font-semibold text-xl text-[#BB0000] mt-1 tabular-nums">
                {auditSummary.reversedCount}
              </div>
              <div className="text-[11px] text-[#556B82] mt-1">
                Corrected via offsetting RE postings
              </div>
            </div>
            <div className="sap-tile p-4">
              <div className="text-xs font-medium text-[#556B82]">Unposted Draft Events</div>
              <div className="font-mono font-semibold text-xl text-[#DF6E0C] mt-1 tabular-nums">
                {auditSummary.draftCount}
              </div>
              <div className="text-[11px] text-[#556B82] mt-1">
                Awaiting final General Ledger commit
              </div>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="sap-tile p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[230px] flex-1 max-w-xs">
                <Search className="w-4 h-4 text-[#556B82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search TXN ID, Doc #, Ref #, type, role..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-[#B8C4D0] rounded focus:outline-none focus:ring-2 focus:ring-[#0A6ED1]"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by Posting Status"
                className="px-2.5 py-1.5 text-xs border border-[#B8C4D0] rounded bg-white"
              >
                <option value="ALL">All Posting Statuses</option>
                <option value="Posted">Posted</option>
                <option value="Reversed">Reversed</option>
                <option value="Draft">Draft</option>
                <option value="Master Updated">Master Updated</option>
                <option value="Configuration">Configuration</option>
              </select>
            </div>

            <div className="inline-flex flex-wrap items-center border border-[#D9E0E6] bg-[#F7F9FB] rounded overflow-hidden">
              {(['ALL', 'GL', 'AP', 'AR', 'CO', 'COA', 'SETTINGS'] as const).map((mod) => (
                <button
                  key={mod}
                  type="button"
                  onClick={() => setModuleFilter(mod)}
                  className={`px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer border-r last:border-r-0 border-[#D9E0E6] ${
                    moduleFilter === mod
                      ? 'bg-[#EBF5FF] text-[#0A6ED1]'
                      : 'text-[#556B82] hover:bg-white hover:text-[#1D2D3E]'
                  }`}
                >
                  {mod === 'ALL' ? 'All' : mod}
                </button>
              ))}
            </div>
          </div>

          {/* Audit Governance Notice */}
          <div className="bg-[#F7F9FB] border border-[#D9E0E6] rounded px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#556B82]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0A6ED1] shrink-0" />
              <span>
                Original posted accounting records cannot be silently edited or deleted. Corrections
                must be posted via <strong>Reversal (RE / FB08)</strong> or <strong>Adjustment (SA)</strong>{' '}
                entries.
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#556B82]">
              Showing {filteredEvents.length} of {state.auditTrail.length} records
            </span>
          </div>

          {/* Part D Audit Table */}
          <div className="sap-tile overflow-hidden">
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">Transaction ID</th>
                    <th className="text-left">Document No.</th>
                    <th className="text-left">Transaction Type</th>
                    <th className="text-left">Date</th>
                    <th className="text-left">Reference No.</th>
                    <th className="text-left">Created By</th>
                    <th className="text-left">Posting Status</th>
                    <th className="text-right">Amount (₹)</th>
                    <th className="text-right">Audit Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEvents.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-6 py-10 text-center text-slate-500">
                        No audit trail records match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredEvents.map((ev) => {
                      const linkedDoc =
                        (ev.documentId && docLookup.byId.get(ev.documentId)) ||
                        (ev.documentNumber && docLookup.byNum.get(ev.documentNumber)) ||
                        undefined;
                      const canReverseDoc =
                        Boolean(linkedDoc) &&
                        linkedDoc?.status === 'Posted' &&
                        linkedDoc.documentType !== 'RE' &&
                        linkedDoc.documentType !== 'OB' &&
                        canModifyGL;
                      const canAdjustDoc =
                        Boolean(linkedDoc) && linkedDoc?.status !== 'Draft' && canModifyGL;

                      return (
                        <tr key={ev.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                            <div>{ev.id}</div>
                            <div className="text-[10px] font-normal text-slate-400">{ev.module}</div>
                          </td>
                          <td className="px-3 py-3 font-mono font-semibold text-[#0A6ED1] whitespace-nowrap">
                            {ev.documentNumber || '—'}
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-medium text-slate-900">
                              {ev.transactionType || ev.action}
                            </div>
                            <div className="text-[11px] text-slate-500 max-w-xs truncate" title={ev.summary}>
                              {ev.summary}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono text-slate-600 whitespace-nowrap">
                            <div>{formatDateIN(ev.postingDate || ev.timestamp.slice(0, 10))}</div>
                            <div className="text-[10px] text-slate-400">
                              {formatDateTimeIN(ev.timestamp).split(' ')[1] || ''}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono text-slate-700 whitespace-nowrap">
                            {ev.referenceNumber || '—'}
                          </td>
                          <td className="px-3 py-3 text-slate-700 whitespace-nowrap">
                            {ev.actorRole}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className={getPostingStatusClass(ev.postingStatus)}>
                              {ev.postingStatus || 'Posted'}
                            </span>
                          </td>
                          <td className="px-3 py-3 font-mono font-semibold text-right text-slate-900 tabular-nums whitespace-nowrap">
                            {ev.amount !== undefined ? formatINR(ev.amount) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {linkedDoc ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setInspectedDoc(linkedDoc)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" /> Inspect
                                </button>
                                {canAdjustDoc && (
                                  <button
                                    type="button"
                                    onClick={() => openAdjustmentJournalModal(linkedDoc)}
                                    title="Post corrective adjustment entry referencing this document"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0A6ED1] border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
                                  >
                                    <FilePlus2 className="w-3 h-3" /> Adjust
                                  </button>
                                )}
                                {canReverseDoc && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      clearLastMutationError();
                                      setReversalTarget(linkedDoc);
                                      setReversalReason('');
                                    }}
                                    title="Post offsetting reversal entry (RE)"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-600 border border-red-200 rounded hover:bg-red-50 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" /> Reverse
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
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
      )}

      {/* TAB 2: PART B E2E WORKFLOW & PART C MANDATORY TEST SUITE */}
      {activeTab === 'verification' && (
        <div className="space-y-6">
          {/* PART B: 10-STEP VENDOR INVOICE TO PAYMENT E2E WORKFLOW */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                  End-to-End Business Workflow: Vendor Invoice to Partial Payment (Steps 1–10)
                </h2>
                <p className="text-xs text-[#556B82] mt-0.5">
                  Executes live against the Orane Accounting Engine: Vendor Creation → ₹50,000 Invoice
                  (KR) → ₹20,000 Partial Payment (KZ) → ₹30,000 Balance → Trial Balance &amp; Reports.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={workflowRunning}
                  onClick={runPartBWorkflow}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#085CAF] disabled:bg-slate-300 rounded transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  {workflowRunning ? 'Executing Steps 1–10...' : 'Execute E2E Workflow (Steps 1–10)'}
                </button>
              </div>
            </div>

            {workflowArtifacts.vendorId && (
              <div className="px-5 py-3 bg-emerald-50/70 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="font-mono text-emerald-900">
                  Created Artifacts: Vendor <strong>{workflowArtifacts.vendorId}</strong> · Invoice{' '}
                  <strong>{workflowArtifacts.invoiceNumber}</strong> · KR Doc{' '}
                  <strong>{workflowArtifacts.krDocNumber}</strong> · KZ Doc{' '}
                  <strong>{workflowArtifacts.kzDocNumber}</strong>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveNav('accounts-payable')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0A6ED1] bg-white border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
                  >
                    Inspect in AP <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveNav('general-ledger')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0A6ED1] bg-white border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
                  >
                    Inspect in GL <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveNav('financial-reports')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0A6ED1] bg-white border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
                  >
                    Inspect Reports <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {workflowSteps.map((s) => (
                <div
                  key={s.step}
                  className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50"
                >
                  <div className="flex items-start gap-3">
                    <span className="font-mono font-semibold text-slate-500 w-14 shrink-0">
                      STEP {s.step}
                    </span>
                    <div>
                      <div className="font-medium text-slate-900">{s.title}</div>
                      <div className="text-[11px] text-slate-600 mt-0.5 font-mono">{s.detail}</div>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {s.status === 'passed' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" /> Verified
                      </span>
                    ) : s.status === 'failed' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600">
                        <AlertCircle className="w-4 h-4" /> Failed
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">Pending</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* PART C: MANDATORY TEST CASES 1, 2, 3 */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-semibold text-sm text-[#1D2D3E]">
                  Mandatory Validation &amp; Accounting Engine Test Cases
                </h2>
                <p className="text-xs text-[#556B82] mt-0.5">
                  Tests live HTTP posting &amp; validation behavior against the centralized double-entry
                  accounting engine.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openNewJournalModal}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1D2D3E] bg-white border border-[#B8C4D0] rounded hover:bg-[#F5F6F7] cursor-pointer"
                >
                  Test Manually in FB50 Modal
                </button>
                <button
                  type="button"
                  disabled={runningAllTests}
                  onClick={runAllTestCases}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#085CAF] disabled:bg-slate-300 rounded transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  {runningAllTests ? 'Running Suite...' : 'Run All 3 Test Cases'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
              {/* Test Case 1 */}
              <div className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0A6ED1]">
                      TEST CASE 1
                    </span>
                    {renderTestBadge(tc1.status)}
                  </div>
                  <h3 className="font-display font-semibold text-sm text-slate-900">
                    Valid Journal Entry (Dr ₹50,000 = Cr ₹50,000)
                  </h3>
                  <p className="text-xs text-slate-600">
                    Expected Result: Accepted and posted to General Ledger with auto-generated document
                    number.
                  </p>
                  {tc1.message && (
                    <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-[11px] space-y-1">
                      <div className="font-medium text-slate-900">{tc1.message}</div>
                      {tc1.proofLines.map((line, i) => (
                        <div key={i} className="font-mono text-slate-600">
                          {line}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={tc1.status === 'running'}
                  onClick={runTestCase1}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0A6ED1] bg-[#EFF6FF] border border-[#0A6ED1]/30 hover:bg-[#DBEAFE] rounded-md cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Execute Test Case 1
                </button>
              </div>

              {/* Test Case 2 */}
              <div className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0A6ED1]">
                      TEST CASE 2
                    </span>
                    {renderTestBadge(tc2.status)}
                  </div>
                  <h3 className="font-display font-semibold text-sm text-slate-900">
                    Invalid Journal Entry (Dr ₹50,000 ≠ Cr ₹40,000)
                  </h3>
                  <p className="text-xs text-slate-600">
                    Expected Result: System displays clear validation message and posts zero journal
                    entries.
                  </p>
                  {tc2.message && (
                    <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-[11px] space-y-1">
                      <div className="font-medium text-slate-900">{tc2.message}</div>
                      {tc2.proofLines.map((line, i) => (
                        <div key={i} className="font-mono text-slate-600">
                          {line}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={tc2.status === 'running'}
                  onClick={runTestCase2}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0A6ED1] bg-[#EFF6FF] border border-[#0A6ED1]/30 hover:bg-[#DBEAFE] rounded-md cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Execute Test Case 2
                </button>
              </div>

              {/* Test Case 3 */}
              <div className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0A6ED1]">
                      TEST CASE 3
                    </span>
                    {renderTestBadge(tc3.status)}
                  </div>
                  <h3 className="font-display font-semibold text-sm text-slate-900">
                    Partial Vendor Payment (₹50,000 Inv / ₹20,000 Pay)
                  </h3>
                  <p className="text-xs text-slate-600">
                    Expected Result: Outstanding balance ₹30,000, status Partially Paid, GL &amp; AP
                    reports updated.
                  </p>
                  {tc3.message && (
                    <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-[11px] space-y-1">
                      <div className="font-medium text-slate-900">{tc3.message}</div>
                      {tc3.proofLines.map((line, i) => (
                        <div key={i} className="font-mono text-slate-600">
                          {line}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={tc3.status === 'running'}
                  onClick={runTestCase3}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0A6ED1] bg-[#EFF6FF] border border-[#0A6ED1]/30 hover:bg-[#DBEAFE] rounded-md cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Execute Test Case 3
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: INSPECT LINKED JOURNAL DOCUMENT */}
      {inspectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Display Document (FB03) · {inspectedDoc.documentNumber} ({inspectedDoc.documentType})
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                  Posting Date: {formatDateIN(inspectedDoc.postingDate)} · Ref: {inspectedDoc.reference} ·
                  Status: {inspectedDoc.status}
                  {inspectedDoc.reversedByDoc && ` · Reversed by ${inspectedDoc.reversedByDoc}`}
                  {inspectedDoc.reversesDoc && ` · Reverses ${inspectedDoc.reversesDoc}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedDoc(null)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <div className="text-slate-500">Created By Role</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{inspectedDoc.postedByRole}</div>
                </div>
                <div>
                  <div className="text-slate-500">Module</div>
                  <div className="font-mono text-slate-900 mt-0.5">
                    {inspectedDoc.subledgerModule || 'GL'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Document Date</div>
                  <div className="font-mono text-slate-900 mt-0.5">
                    {formatDateIN(inspectedDoc.documentDate)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Fiscal Period</div>
                  <div className="font-mono text-slate-900 mt-0.5">
                    P{String(inspectedDoc.fiscalPeriod).padStart(2, '0')}
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-4">
                  <div className="text-slate-500">Header Narration</div>
                  <div className="text-slate-900 font-medium mt-0.5">{inspectedDoc.headerText}</div>
                </div>
              </div>

              <div className="border border-slate-200 rounded overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="text-left px-3 py-2.5 font-medium">#</th>
                      <th className="text-left px-3 py-2.5 font-medium">Account</th>
                      <th className="text-left px-3 py-2.5 font-medium">Cost Centre</th>
                      <th className="text-left px-3 py-2.5 font-medium">Narration</th>
                      <th className="text-right px-3 py-2.5 font-medium">Debit (₹)</th>
                      <th className="text-right px-3 py-2.5 font-medium">Credit (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {inspectedDoc.lines.map((l) => (
                      <tr key={l.lineNumber}>
                        <td className="px-3 py-2.5 font-mono text-slate-400">{l.lineNumber}</td>
                        <td className="px-3 py-2.5">
                          <span className="font-mono font-semibold text-[#0A6ED1] mr-1.5">
                            {l.accountCode}
                          </span>
                          <span className="text-slate-800">{l.accountName}</span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-600">
                          {l.costCentreId || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">{l.description}</td>
                        <td className="px-3 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                          {l.debit > 0 ? formatINR(l.debit) : '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-right text-slate-900 tabular-nums">
                          {l.credit > 0 ? formatINR(l.credit) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-200 flex justify-end gap-2">
              {canModifyGL && inspectedDoc.status !== 'Draft' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = inspectedDoc;
                    setInspectedDoc(null);
                    openAdjustmentJournalModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0A6ED1] bg-[#EFF6FF] border border-[#0A6ED1]/30 rounded-md hover:bg-[#DBEAFE] cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" /> Post Adjustment Entry
                </button>
              )}
              {canModifyGL &&
                inspectedDoc.status === 'Posted' &&
                inspectedDoc.documentType !== 'RE' &&
                inspectedDoc.documentType !== 'OB' && (
                  <button
                    type="button"
                    onClick={() => {
                      clearLastMutationError();
                      const target = inspectedDoc;
                      setInspectedDoc(null);
                      setReversalTarget(target);
                      setReversalReason('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reverse Document (RE)
                  </button>
                )}
              <button
                type="button"
                onClick={() => setInspectedDoc(null)}
                className="px-4 py-2 text-xs border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM DOCUMENT REVERSAL (RE) */}
      {reversalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D2D3E]/50 backdrop-blur-[1px]">
          <div className="bg-white border border-[#C8D1DA] rounded-md shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1D2D3E] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-sm sm:text-base text-white">
                  Reverse Document (FB08) · {reversalTarget.documentNumber}
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                  Posts an offsetting Reversal Document (RE) without altering original records.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReversalTarget(null)}
                className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmReversal} className="p-6 space-y-4 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded p-3 space-y-1">
                <div className="font-semibold text-slate-900">{reversalTarget.headerText}</div>
                <div className="font-mono text-slate-600">
                  Ref: {reversalTarget.reference} · Date: {formatDateIN(reversalTarget.postingDate)} ·
                  Amount:{' '}
                  {formatINR(reversalTarget.lines.reduce((s, l) => s + l.debit, 0))}
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Reversal Reason (Audit Log)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Incorrect cost centre allocation — reposting via adjustment"
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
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
                    <div className="font-semibold text-red-900">Reversal Rejected</div>
                    <div className="mt-0.5">{lastMutationError}</div>
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setReversalTarget(null)}
                  className="px-4 py-2 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reversing}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-md cursor-pointer"
                >
                  {reversing ? 'Posting Reversal...' : 'Confirm & Post Reversal (RE)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
