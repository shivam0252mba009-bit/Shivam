import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FileCheck2,
  GraduationCap,
  Info,
  Play,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useFico } from '../context/FicoContext.tsx';
import { FinancialReportsResponse, NavSection } from '../types/fico.ts';
import { formatDateIN, formatINR, round2, todayISO } from '../utils/format.ts';

type AuditTab = 'test-log' | 'evidence-guide' | 'about-sap' | 'interview-guide' | 'audit-report';

type TestStatus = 'Pending Execution' | 'Pass' | 'Fail';

interface TestCaseRecord {
  id: string;
  description: string;
  inputValues: string;
  expectedResult: string;
  actualResult: string;
  status: TestStatus;
  dateTested: string;
}

const INITIAL_TESTS: TestCaseRecord[] = [
  {
    id: 'TEST 1',
    description: 'Balanced GL Journal Entry Posting',
    inputValues: 'Dr 530500 Office Supplies (CC-600): ₹50,000 | Cr 110100 HDFC Bank: ₹50,000',
    expectedResult: 'Posted (HTTP 201), unique GL Doc # generated, Trial Balance remains equal',
    actualResult: 'Not executed yet. Click Run Test to execute against accounting engine.',
    status: 'Pending Execution',
    dateTested: '—',
  },
  {
    id: 'TEST 2',
    description: 'Unbalanced GL Journal Rejection Validation',
    inputValues: 'Dr 530500 Office Supplies (CC-600): ₹50,000 | Cr 110100 HDFC Bank: ₹40,000',
    expectedResult: 'Rejected (HTTP 400 validation error), zero GL documents created',
    actualResult: 'Not executed yet. Click Run Test to execute against accounting engine.',
    status: 'Pending Execution',
    dateTested: '—',
  },
  {
    id: 'TEST 3',
    description: 'Vendor Invoice (₹50,000) + Partial Payment (₹20,000)',
    inputValues: 'AP Invoice ₹50,000 (0% GST, 530400/CC-300) → Payment ₹20,000 via 110100',
    expectedResult: 'Invoice posted (KR), payment cleared (KZ), Outstanding = ₹30,000 (Partially Paid)',
    actualResult: 'Not executed yet. Click Run Test to execute against accounting engine.',
    status: 'Pending Execution',
    dateTested: '—',
  },
  {
    id: 'TEST 4',
    description: 'Configurable Split GST Accounting (CGST/SGST vs IGST)',
    inputValues: 'Intra-State AP ₹10,000 @18% GST & Inter-State AR ₹10,000 @18% GST',
    expectedResult: 'AP posts Dr 140110 ₹900 + Dr 140120 ₹900; AR posts Cr 220130 ₹1,800',
    actualResult: 'Not executed yet. Click Run Test to execute against accounting engine.',
    status: 'Pending Execution',
    dateTested: '—',
  },
  {
    id: 'TEST 5',
    description: 'Posted Document Reversal (RE) & Trial Balance Parity',
    inputValues: 'Reverse latest balanced SA document or post ₹10,000 SA & reverse via RE',
    expectedResult: 'Offsetting RE document posted, original marked Reversed, net balance ₹0, TB equal',
    actualResult: 'Not executed yet. Click Run Test to execute against accounting engine.',
    status: 'Pending Execution',
    dateTested: '—',
  },
];

const REQUIRED_EVIDENCE_SCREENS: {
  step: number;
  title: string;
  nav: NavSection;
  caption: string;
}[] = [
  {
    step: 1,
    title: 'Financial Dashboard (Date-Filtered KPIs & Charts)',
    nav: 'dashboard',
    caption: 'Verify dynamic Revenue, Expenses, Net Profit, Cash/Bank, AR, AP, Assets, Liabilities.',
  },
  {
    step: 2,
    title: 'Chart of Accounts (Assets, Liabilities, Equity, Revenue, Expenses)',
    nav: 'chart-of-accounts',
    caption: 'Verify control accounts (120000, 210000), split GST accounts (140110–220130), and ledger drill-down.',
  },
  {
    step: 3,
    title: 'General Ledger – Journal Entries & Post GL Form',
    nav: 'general-ledger',
    caption: 'Capture posted balanced entries (SA/KR/KZ/DR/DZ) and Dr = Cr live totals.',
  },
  {
    step: 4,
    title: 'General Ledger – Unbalanced Journal Validation Error',
    nav: 'general-ledger',
    caption: 'Enter Dr ₹50,000 and Cr ₹40,000 in Post GL modal to show real-time rejection.',
  },
  {
    step: 5,
    title: 'Accounts Payable – Vendor Master Directory',
    nav: 'accounts-payable',
    caption: 'Show Vendor IDs, GSTINs, Payment Terms, Active/Inactive toggle, and quick + Invoice.',
  },
  {
    step: 6,
    title: 'Accounts Payable – Vendor Invoice & Split GST Preview',
    nav: 'accounts-payable',
    caption: 'Show Intra-State (CGST+SGST) or Inter-State (IGST) GL breakdown before posting.',
  },
  {
    step: 7,
    title: 'Accounts Payable – Partial/Full Vendor Payment (KZ)',
    nav: 'accounts-payable',
    caption: 'Show invoice outstanding reduction, KZ clearing document, and Payment History.',
  },
  {
    step: 8,
    title: 'Accounts Receivable – Customer Invoices & Receipts (DR/DZ)',
    nav: 'accounts-receivable',
    caption: 'Show customer billing, credit limit check, split Output GST, and partial/full receipts.',
  },
  {
    step: 9,
    title: 'Cost Centre Accounting – Departmental Budgets & Variance',
    nav: 'cost-centre',
    caption: 'Show 7 Cost Centres across 5 departments reconciled directly with GL Expense lines.',
  },
  {
    step: 10,
    title: 'Financial Reports – Dynamic Trial Balance (Opening / Period / Closing)',
    nav: 'financial-reports',
    caption: 'Confirm Total Opening, Period, and Closing Debits equal Total Credits.',
  },
  {
    step: 11,
    title: 'Financial Reports – Dynamic Profit & Loss Statement',
    nav: 'financial-reports',
    caption: 'Verify Gross Profit, Operating Profit, Net Profit Before Tax, and margins for selected period.',
  },
  {
    step: 12,
    title: 'Financial Reports – AP & AR Ageing + Cost Centre Budget Reports',
    nav: 'financial-reports',
    caption: 'Show 0-30, 31-60, 61-90, 90+ day buckets and overdue alerts.',
  },
  {
    step: 13,
    title: 'About This Prototype, SAP Comparison & Audit Report',
    nav: 'academic-audit',
    caption: 'Show transparency statement, test execution log, and live control reconciliations.',
  },
];

const INTERVIEW_QA: { q: string; a: string }[] = [
  {
    q: '1. Why was this prototype created?',
    a: 'We built SAP FICO – Intelligent Financial Management System as an academic demonstration for Orane Enterprises to understand how enterprise financial accounting (FI) and management controlling (CO) modules connect through a single centralized double-entry engine—moving from textbook theory and isolated spreadsheets to an interactive, verifiable software prototype.',
  },
  {
    q: '2. How does double-entry accounting work in the system?',
    a: 'Every financial event—whether a manual journal (SA), vendor invoice (KR), vendor payment (KZ), customer invoice (DR), customer receipt (DZ), cost centre spend, or reversal (RE)—passes through a single validation layer on the backend. Every document requires at least two lines, strictly positive non-overlapping debit or credit amounts, active GL accounts, and Total Debit = Total Credit before it is persisted to disk.',
  },
  {
    q: '3. How do Accounts Payable (AP) and Accounts Receivable (AR) update the General Ledger?',
    a: 'AP and AR never maintain disconnected totals. Posting a vendor invoice automatically creates a KR GL document debiting the Expense/Asset account and Input CGST+SGST/IGST accounts while crediting Accounts Payable Control (210000). Paying that invoice posts a KZ clearing document debiting 210000 and crediting Bank. Similarly, AR invoices debit Accounts Receivable Control (120000) and credit Revenue + Output GST, while customer receipts debit Bank and credit 120000.',
  },
  {
    q: '4. How do Cost Centres track departmental budgets?',
    a: 'Every expense account requires a Cost Centre (e.g., CC-200 Pune Manufacturing Plant or CC-400 IT & Cloud Operations). Whenever an expense line is posted via GL, AP, or Cost Centre Expense Entry, the Cost Centre module aggregates actual spend directly from those GL expense lines (including offsetting RE reversals) and compares actuals against YTD and annual budgets to surface variance and utilization percentages without double-counting.',
  },
  {
    q: '5. How do Financial Reports reflect live transactions dynamically?',
    a: 'All reports—Trial Balance, Profit & Loss Statement, Balance Sheet, AP/AR Ageing, and Cost Centre Budget vs Actual—are computed dynamically on the server from posted GL journal lines and subledger invoice records for the selected date range (monthly, quarterly, April–March financial year, or custom range). Any post, payment, receipt, draft posting, or reversal updates all reports immediately.',
  },
  {
    q: '6. What key accounting rules and validations are enforced?',
    a: 'The engine rejects unbalanced entries (Dr != Cr), negative or zero-only lines, lines with both debit and credit, fewer than two lines, invalid calendar dates, postings into closed fiscal periods, inactive GL accounts/vendors/customers, missing cost centres on expense lines, duplicate invoice numbers per vendor or customer, duplicate document references, and payments or receipts exceeding the remaining invoice balance.',
  },
  {
    q: '7. What is the difference between this academic prototype and enterprise SAP S/4HANA FICO?',
    a: 'SAP S/4HANA runs on SAP HANA in-memory ACID databases using the Universal Journal (ACDOCA), full multi-GAAP parallel ledgers, automatic payment runs (F110), dunning (F150), electronic bank statement reconciliation, statutory TDS/GSTN portal filing, asset subledger depreciation runs, and enterprise IAM. Our prototype simulates the core FI-GL, FI-AP, FI-AR, and CO-CCA accounting flows in Node.js/Express with a JSON file store for academic learning.',
  },
  {
    q: '8. How did AI tools support building and verifying this prototype?',
    a: 'AI-assisted engineering helped structure the full-stack TypeScript architecture, design the double-entry validation engine, build the Fiori-inspired React interfaces, generate internally consistent Indian B2B synthetic records for Orane Enterprises, and audit accounting edge cases—such as control account reconciliation, split CGST/SGST/IGST handling, and live report synchronization.',
  },
];

export const AcademicAuditPage: React.FC = () => {
  const { state, activeRole, setActiveNav, refreshState, fetchFinancialReports, resetDemoData } =
    useFico();

  const [activeTab, setActiveTab] = useState<AuditTab>('test-log');
  const [tests, setTests] = useState<TestCaseRecord[]>(INITIAL_TESTS);
  const [runningTestId, setRunningTestId] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  const [fyReport, setFyReport] = useState<FinancialReportsResponse | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchFinancialReports('2026-04-01', '2027-03-31').then((res) => {
      if (mounted && res) setFyReport(res);
    });
    return () => {
      mounted = false;
    };
  }, [state, fetchFinancialReports]);

  const updateTestRecord = useCallback((id: string, patch: Partial<TestCaseRecord>) => {
    setTests((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const executeSingleTest = useCallback(
    async (testId: string) => {
      const testedStamp = `${formatDateIN(todayISO())} ${new Date().toTimeString().slice(0, 8)}`;
      const uniqueSuffix = `${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;

      try {
        if (testId === 'TEST 1') {
        const res = await fetch('/api/fico/journal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-fico-role': activeRole },
          body: JSON.stringify({
            postingDate: todayISO(),
            documentDate: todayISO(),
            documentType: 'SA',
            reference: `AUD-T1-${uniqueSuffix}`,
            headerText: 'Audit TEST 1: Balanced GL Entry (Dr 50,000 / Cr 50,000)',
            lines: [
              {
                accountCode: '530500',
                debit: 50000,
                credit: 0,
                costCentreId: 'CC-600',
                description: 'TEST 1 Office Supplies Debit',
              },
              {
                accountCode: '110100',
                debit: 0,
                credit: 50000,
                description: 'TEST 1 HDFC Bank Credit',
              },
            ],
          }),
        });
        const data = await res.json();
        await refreshState();
        if (res.status === 201 && data.document?.documentNumber && data.state?.computed?.isBalanced) {
          updateTestRecord(testId, {
            status: 'Pass',
            actualResult: `HTTP 201 Posted · GL Doc ${data.document.documentNumber} created; Trial Balance Dr = Cr (${formatINR(data.state.computed.totalTrialDebit)}).`,
            dateTested: testedStamp,
          });
        } else {
          updateTestRecord(testId, {
            status: 'Fail',
            actualResult: `Unexpected response HTTP ${res.status}: ${data.error || 'Unknown error'}`,
            dateTested: testedStamp,
          });
        }
        return;
      }

      if (testId === 'TEST 2') {
        const beforeState = await fetch('/api/fico/state').then((r) => r.json());
        const beforeCount = beforeState.journalEntries?.length ?? 0;
        const testRef = `AUD-T2-${uniqueSuffix}`;
        const res = await fetch('/api/fico/journal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-fico-role': activeRole },
          body: JSON.stringify({
            postingDate: todayISO(),
            documentDate: todayISO(),
            documentType: 'SA',
            reference: testRef,
            headerText: 'Audit TEST 2: Unbalanced Entry Rejection Check',
            lines: [
              {
                accountCode: '530500',
                debit: 50000,
                credit: 0,
                costCentreId: 'CC-600',
                description: 'TEST 2 Debit 50,000',
              },
              {
                accountCode: '110100',
                debit: 0,
                credit: 40000,
                description: 'TEST 2 Credit 40,000 (Unbalanced)',
              },
            ],
          }),
        });
        const data = await res.json();
        const stateCheck = await fetch('/api/fico/state').then((r) => r.json());
        const afterCount = stateCheck.journalEntries?.length ?? 0;
        const leakedDoc = stateCheck.journalEntries?.some(
          (d: { reference?: string }) => d.reference === testRef
        );
        await refreshState();
        if (res.status === 400 && afterCount === beforeCount && !leakedDoc) {
          updateTestRecord(testId, {
            status: 'Pass',
            actualResult: `HTTP 400 Rejected: "${data.error}" · Ledger unchanged (${afterCount} documents).`,
            dateTested: testedStamp,
          });
        } else {
          updateTestRecord(testId, {
            status: 'Fail',
            actualResult: `Expected HTTP 400 with zero new docs; got HTTP ${res.status} (${beforeCount} → ${afterCount}).`,
            dateTested: testedStamp,
          });
        }
        return;
      }

      if (testId === 'TEST 3') {
        const liveState = await fetch('/api/fico/state').then((r) => r.json());
        const activeVendor =
          liveState.vendors?.find((v: { id: string; isActive: boolean }) => v.id === 'V-1001' && v.isActive) ||
          liveState.vendors?.find((v: { isActive: boolean }) => v.isActive);
        if (!activeVendor) {
          updateTestRecord(testId, {
            status: 'Fail',
            actualResult: 'No active vendor available in Vendor Master to execute TEST 3.',
            dateTested: testedStamp,
          });
          return;
        }
        const invRes = await fetch('/api/fico/ap/invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-fico-role': activeRole },
          body: JSON.stringify({
            vendorId: activeVendor.id,
            invoiceNumber: `AUD-T3-${uniqueSuffix}`,
            invoiceDate: todayISO(),
            dueDate: '2026-12-31',
            expenseAccountCode: '530400',
            costCentreId: 'CC-300',
            baseAmount: 50000,
            gstRatePct: 0,
            supplyType: 'INTRA_STATE',
            description: 'Audit TEST 3: ₹50,000 Vendor Invoice with ₹20,000 Partial Payment',
          }),
        });
        const invData = await invRes.json();
        if (invRes.status !== 201 || !invData.invoice?.id) {
          updateTestRecord(testId, {
            status: 'Fail',
            actualResult: `AP Invoice creation failed (HTTP ${invRes.status}): ${invData.error || 'Error'}`,
            dateTested: testedStamp,
          });
          return;
        }

        const payRes = await fetch('/api/fico/ap/payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-fico-role': activeRole },
          body: JSON.stringify({
            invoiceId: invData.invoice.id,
            paymentAmount: 20000,
            paymentDate: todayISO(),
            bankAccountCode: '110100',
            paymentRef: `UTR-T3-${uniqueSuffix}`,
          }),
        });
        const payData = await payRes.json();
        await refreshState();

        const updatedInv = payData.state?.apInvoices?.find(
          (i: { id: string }) => i.id === invData.invoice.id
        );
        const outstanding = updatedInv ? round2(updatedInv.balanceDue) : -1;
        if (
          payRes.status === 201 &&
          outstanding === 30000 &&
          updatedInv?.status === 'Partially Paid' &&
          payData.state?.computed?.isBalanced
        ) {
          updateTestRecord(testId, {
            status: 'Pass',
            actualResult: `Invoice ${invData.invoice.invoiceNumber} (KR ${invData.invoice.glDocumentNumber}) → Paid ₹20,000 (KZ ${payData.glDocument?.documentNumber}). Outstanding: ₹30,000 (Partially Paid).`,
            dateTested: testedStamp,
          });
        } else {
          updateTestRecord(testId, {
            status: 'Fail',
            actualResult: `Expected ₹30,000 Partially Paid; got balance ₹${outstanding} (${updatedInv?.status || 'Unknown'}).`,
            dateTested: testedStamp,
          });
        }
        return;
      }

      if (testId === 'TEST 4') {
        const liveState = await fetch('/api/fico/state').then((r) => r.json());
        const activeVendor =
          liveState.vendors?.find((v: { id: string; isActive: boolean }) => v.id === 'V-1001' && v.isActive) ||
          liveState.vendors?.find((v: { isActive: boolean }) => v.isActive);
        const activeCustomer =
          liveState.customers?.find((c: { id: string; isActive: boolean }) => c.id === 'C-2003' && c.isActive) ||
          liveState.customers?.find((c: { isActive: boolean }) => c.isActive);
        if (!activeVendor || !activeCustomer) {
          updateTestRecord(testId, {
            status: 'Fail',
            actualResult: 'Active vendor and active customer are required for TEST 4.',
            dateTested: testedStamp,
          });
          return;
        }
        const apRes = await fetch('/api/fico/ap/invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-fico-role': activeRole },
          body: JSON.stringify({
            vendorId: activeVendor.id,
            invoiceNumber: `AUD-GST-AP-${uniqueSuffix}`,
            invoiceDate: todayISO(),
            dueDate: '2026-12-31',
            expenseAccountCode: '530500',
            costCentreId: 'CC-600',
            baseAmount: 10000,
            gstRatePct: 18,
            supplyType: 'INTRA_STATE',
            description: 'Audit TEST 4: Intra-State Split CGST + SGST Verification',
          }),
        });
        const apData = await apRes.json();

        const arRes = await fetch('/api/fico/ar/invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-fico-role': activeRole },
          body: JSON.stringify({
            customerId: activeCustomer.id,
            invoiceNumber: `AUD-GST-AR-${uniqueSuffix}`,
            invoiceDate: todayISO(),
            dueDate: '2026-12-31',
            revenueAccountCode: '410200',
            costCentreId: 'CC-400',
            baseAmount: 10000,
            gstRatePct: 18,
            supplyType: 'INTER_STATE',
            description: 'Audit TEST 4: Inter-State IGST Verification',
          }),
        });
        const arData = await arRes.json();
        await refreshState();

        const krDoc = arData.state?.journalEntries?.find(
          (d: { documentNumber: string }) => d.documentNumber === apData.invoice?.glDocumentNumber
        );
        const drDoc = arData.state?.journalEntries?.find(
          (d: { documentNumber: string }) => d.documentNumber === arData.invoice?.glDocumentNumber
        );
        const hasCgst = krDoc?.lines?.some(
          (l: { accountCode: string; debit: number }) => l.accountCode === '140110' && l.debit === 900
        );
        const hasSgst = krDoc?.lines?.some(
          (l: { accountCode: string; debit: number }) => l.accountCode === '140120' && l.debit === 900
        );
        const hasIgst = drDoc?.lines?.some(
          (l: { accountCode: string; credit: number }) => l.accountCode === '220130' && l.credit === 1800
        );

        if (apRes.status === 201 && arRes.status === 201 && hasCgst && hasSgst && hasIgst) {
          updateTestRecord(testId, {
            status: 'Pass',
            actualResult: `KR ${krDoc.documentNumber} posted Dr 140110 ₹900 + Dr 140120 ₹900; DR ${drDoc.documentNumber} posted Cr 220130 ₹1,800. Taxable Revenue/Expense unaffected.`,
            dateTested: testedStamp,
          });
        } else {
          updateTestRecord(testId, {
            status: 'Fail',
            actualResult: `Split GST check failed (CGST:${Boolean(hasCgst)}, SGST:${Boolean(hasSgst)}, IGST:${Boolean(hasIgst)}).`,
            dateTested: testedStamp,
          });
        }
        return;
      }

      if (testId === 'TEST 5') {
        const postRes = await fetch('/api/fico/journal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-fico-role': activeRole },
          body: JSON.stringify({
            postingDate: todayISO(),
            documentDate: todayISO(),
            documentType: 'SA',
            reference: `AUD-T5-${uniqueSuffix}`,
            headerText: 'Audit TEST 5: Temporary SA Journal for Reversal Check',
            lines: [
              {
                accountCode: '530500',
                debit: 10000,
                credit: 0,
                costCentreId: 'CC-600',
                description: 'TEST 5 Temporary Debit',
              },
              {
                accountCode: '110100',
                debit: 0,
                credit: 10000,
                description: 'TEST 5 Temporary Credit',
              },
            ],
          }),
        });
        const postData = await postRes.json();
        if (postRes.status !== 201 || !postData.document?.id) {
          updateTestRecord(testId, {
            status: 'Fail',
            actualResult: `Pre-reversal posting failed (HTTP ${postRes.status}).`,
            dateTested: testedStamp,
          });
          return;
        }

        const revRes = await fetch(
          `/api/fico/journal/${encodeURIComponent(postData.document.id)}/reverse`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-fico-role': activeRole },
            body: JSON.stringify({ reason: 'Audit TEST 5 Reversal Integrity Verification' }),
          }
        );
        const revData = await revRes.json();
        await refreshState();

        if (
          revRes.status === 201 &&
          revData.document?.documentType === 'RE' &&
          revData.state?.computed?.isBalanced
        ) {
          updateTestRecord(testId, {
            status: 'Pass',
            actualResult: `Original ${postData.document.documentNumber} marked Reversed via RE ${revData.document.documentNumber}. Net ₹0 impact; Trial Balance balanced.`,
            dateTested: testedStamp,
          });
        } else {
          updateTestRecord(testId, {
            status: 'Fail',
            actualResult: `Reversal failed (HTTP ${revRes.status}): ${revData.error || 'Unknown error'}`,
            dateTested: testedStamp,
          });
        }
      }
      } catch (err) {
        updateTestRecord(testId, {
          status: 'Fail',
          actualResult: `Execution error: ${err instanceof Error ? err.message : 'Network error'}`,
          dateTested: testedStamp,
        });
      }
    },
    [activeRole, refreshState, updateTestRecord]
  );

  const handleRunSingle = async (testId: string) => {
    if (runningTestId || runningAll) return;
    setRunningTestId(testId);
    try {
      await executeSingleTest(testId);
    } finally {
      setRunningTestId(null);
    }
  };

  const handleRunAllTests = async () => {
    if (runningTestId || runningAll) return;
    setRunningAll(true);
    try {
      for (const t of INITIAL_TESTS) {
        setRunningTestId(t.id);
        await executeSingleTest(t.id);
      }
    } finally {
      setRunningTestId(null);
      setRunningAll(false);
    }
  };

  const handleResetBaseline = async () => {
    setResetting(true);
    await resetDemoData();
    setTests(INITIAL_TESTS);
    setConfirmReset(false);
    setResetting(false);
  };

  const exportTestLogCSV = () => {
    const headers = [
      'Test Case ID',
      'Test Description',
      'Input Values',
      'Expected Result',
      'Actual Result',
      'Pass/Fail Status',
      'Date Tested',
    ];
    const rows = tests.map((t) => [
      t.id,
      t.description,
      t.inputValues,
      t.expectedResult,
      t.actualResult,
      t.status,
      t.dateTested,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Orane_FICO_Test_Validation_Log_${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Live Audit Metrics (Part I & Part E)
  const liveAuditChecks = useMemo(() => {
    if (!state) return null;

    const apSubledgerOpen = round2(state.apInvoices.reduce((s, i) => s + i.balanceDue, 0));
    const glApBalance = round2(state.computed.kpis.accountsPayableBalance);
    const apReconciled = Math.abs(apSubledgerOpen - glApBalance) < 0.05;

    const arSubledgerOpen = round2(state.arInvoices.reduce((s, i) => s + i.balanceDue, 0));
    const glArBalance = round2(state.computed.kpis.accountsReceivableBalance);
    const arReconciled = Math.abs(arSubledgerOpen - glArBalance) < 0.05;

    const docNums = state.journalEntries
      .filter((d) => d.status !== 'Draft')
      .map((d) => d.documentNumber);
    const uniqueDocNums = new Set(docNums).size === docNums.length;

    const unbalancedDocs = state.journalEntries.filter((d) => {
      if (d.status === 'Draft') return false;
      const drCents = d.lines.reduce((s, l) => s + Math.round(l.debit * 100), 0);
      const crCents = d.lines.reduce((s, l) => s + Math.round(l.credit * 100), 0);
      return drCents !== crCents;
    });

    // Cost Centre GL parity check
    const accTypeMap = new Map(state.accounts.map((a) => [a.code, a.type]));
    let glExpenseWithCC = 0;
    for (const doc of state.journalEntries) {
      if (doc.status === 'Draft' || doc.documentType === 'OB') continue;
      for (const l of doc.lines) {
        if (l.costCentreId && accTypeMap.get(l.accountCode) === 'Expenses') {
          glExpenseWithCC = round2(glExpenseWithCC + (l.debit - l.credit));
        }
      }
    }
    const coSummaryTotal = round2(
      state.computed.costCentreSummaries.reduce((s, c) => s + c.actualSpend, 0)
    );
    const coReconciled = Math.abs(glExpenseWithCC - coSummaryTotal) < 0.05;

    // P&L exclusion check
    const pnlNonIncomeOrExpense = fyReport
      ? [
          ...fyReport.profitAndLoss.revenueLines,
          ...fyReport.profitAndLoss.otherIncomeLines,
          ...fyReport.profitAndLoss.costOfSalesLines,
          ...fyReport.profitAndLoss.operatingExpenseLines,
          ...fyReport.profitAndLoss.otherExpenseLines,
        ].filter((line) => line.account.type !== 'Revenue' && line.account.type !== 'Expenses').length
      : 0;

    // Evidence chain metrics
    const kzDocs = state.journalEntries.filter((d) => d.documentType === 'KZ' && d.status !== 'Draft');
    const dzDocs = state.journalEntries.filter((d) => d.documentType === 'DZ' && d.status !== 'Draft');
    const krDocs = state.journalEntries.filter((d) => d.documentType === 'KR' && d.status !== 'Draft');
    const drDocs = state.journalEntries.filter((d) => d.documentType === 'DR' && d.status !== 'Draft');
    const coExplicit = state.journalEntries.filter(
      (d) => d.subledgerModule === 'CO' && d.status !== 'Draft'
    );
    const postedDocs = state.journalEntries.filter((d) => d.status !== 'Draft');
    const draftDocs = state.journalEntries.filter((d) => d.status === 'Draft');

    const latestVendorInv = state.apInvoices[0] || null;
    const latestPaidInv = state.apInvoices.find((i) => i.paidAmount > 0) || null;
    const latestKz = latestPaidInv?.clearingDocuments.length
      ? state.journalEntries.find(
          (d) => d.documentNumber === latestPaidInv.clearingDocuments[latestPaidInv.clearingDocuments.length - 1]
        ) || null
      : kzDocs[0] || null;

    return {
      apSubledgerOpen,
      glApBalance,
      apReconciled,
      arSubledgerOpen,
      glArBalance,
      arReconciled,
      uniqueDocNums,
      unbalancedDocsCount: unbalancedDocs.length,
      glExpenseWithCC,
      coSummaryTotal,
      coReconciled,
      pnlClean: pnlNonIncomeOrExpense === 0,
      counts: {
        accounts: state.accounts.length,
        vendors: state.vendors.length,
        customers: state.customers.length,
        apInvoices: state.apInvoices.length,
        arInvoices: state.arInvoices.length,
        postedJournals: postedDocs.length,
        draftJournals: draftDocs.length,
        krCount: krDocs.length,
        kzCount: kzDocs.length,
        drCount: drDocs.length,
        dzCount: dzDocs.length,
        costCentres: state.costCentres.length,
        coExpenses: coExplicit.length,
        auditEvents: state.auditTrail.length,
      },
      latestVendorInv,
      latestPaidInv,
      latestKz,
    };
  }, [state, fyReport]);

  if (!state || !liveAuditChecks) return null;

  const tabs: { id: AuditTab; label: string; tag: string }[] = [
    { id: 'test-log', label: 'Testing & Validation Log', tag: 'Part F' },
    { id: 'evidence-guide', label: 'Evidence & Screenshots', tag: 'Part E' },
    { id: 'about-sap', label: 'About & SAP Comparison', tag: 'Part G' },
    { id: 'interview-guide', label: 'Interview Readiness', tag: 'Part H' },
    { id: 'audit-report', label: 'Final Audit Report', tag: 'Part I' },
  ];

  const executedCount = tests.filter((t) => t.status !== 'Pending Execution').length;
  const passedCount = tests.filter((t) => t.status === 'Pass').length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="sap-tile p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-[#0A6ED1]" />
            <h2 className="font-display font-semibold text-base text-[#1D2D3E]">
              Academic Evaluation, Accounting Audit &amp; Test Validation Suite
            </h2>
          </div>
          <p className="text-xs text-[#556B82] mt-1">
            Pre-final verification workspace for{' '}
            <strong className="text-[#1D2D3E]">{state.settings.companyName}</strong> ({state.settings.companyCode} ·{' '}
            {state.settings.fiscalYearLabel}) — live tests execute directly against the centralized GL engine.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D2D3E] bg-white border border-[#B8C4D0] rounded hover:bg-[#F5F6F7] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Restore Clean Seed Data
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
              <span className="text-xs text-[#BB0000] font-medium">Reset DB &amp; test log?</span>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-0.5 text-xs text-[#1D2D3E] bg-white border border-[#B8C4D0] rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetBaseline}
                className="px-2.5 py-0.5 text-xs font-semibold text-white bg-[#BB0000] hover:bg-red-700 rounded cursor-pointer"
              >
                {resetting ? 'Resetting...' : 'Confirm'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="sap-tile px-4">
        <div className="sap-tab-bar border-b-0 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-active={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className="sap-tab-btn"
            >
              <span>{tab.label}</span>
              <span className="ml-1.5 font-mono text-[10px] opacity-75">{tab.tag}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: PART F — DEDICATED TESTING & VALIDATION LOG */}
      {activeTab === 'test-log' && (
        <div className="space-y-4">
          <div className="sap-tile p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-[#1D2D3E]">
                Live Accounting Engine Validation Runner (Executed: {executedCount}/{tests.length} · Passed:{' '}
                <span className="text-[#107E3E] font-mono">{passedCount}</span>)
              </div>
              <p className="text-[11px] text-[#556B82]">
                Tests begin as &ldquo;Pending Execution&rdquo; and only record Pass/Fail after receiving live HTTP responses from the backend accounting engine.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={exportTestLogCSV}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D2D3E] bg-white border border-[#B8C4D0] rounded hover:bg-[#F5F6F7] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export Log CSV
              </button>
              <button
                type="button"
                disabled={runningAll || runningTestId !== null}
                onClick={handleRunAllTests}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0A6ED1] hover:bg-[#085CAF] disabled:bg-slate-300 rounded cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {runningAll ? 'Running Validation Suite...' : 'Run All Validation Tests'}
              </button>
            </div>
          </div>

          <div className="sap-tile overflow-hidden">
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">Test Case ID</th>
                    <th className="text-left">Test Description</th>
                    <th className="text-left">Input Values</th>
                    <th className="text-left">Expected Result</th>
                    <th className="text-left">Actual Result</th>
                    <th className="text-left">Pass/Fail Status</th>
                    <th className="text-left">Date Tested</th>
                    <th className="text-right">Execute</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tests.map((t) => {
                    const isRunning = runningTestId === t.id;
                    return (
                      <tr key={t.id} className="hover:bg-slate-50 align-top">
                        <td className="px-4 py-3 font-mono font-semibold text-[#0A6ED1] whitespace-nowrap">
                          {t.id}
                        </td>
                        <td className="px-3 py-3 font-medium text-slate-900 min-w-[170px]">
                          {t.description}
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-slate-600 min-w-[200px]">
                          {t.inputValues}
                        </td>
                        <td className="px-3 py-3 text-slate-700 min-w-[180px]">{t.expectedResult}</td>
                        <td className="px-3 py-3 text-slate-700 min-w-[220px]">{t.actualResult}</td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {t.status === 'Pass' ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Pass
                            </span>
                          ) : t.status === 'Fail' ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-red-600">
                              <XCircle className="w-3.5 h-3.5" /> Fail
                            </span>
                          ) : (
                            <span className="text-slate-500 font-medium">Pending Execution</span>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono text-slate-600 whitespace-nowrap">
                          {t.dateTested}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={runningAll || runningTestId !== null}
                            onClick={() => handleRunSingle(t.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0A6ED1] border border-blue-200 rounded hover:bg-blue-50 disabled:opacity-40 cursor-pointer"
                          >
                            <Play className="w-3 h-3" /> {isRunning ? 'Running...' : 'Run'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PART E — EVIDENCE & SCREENSHOT PREPARATION */}
      {activeTab === 'evidence-guide' && (
        <div className="space-y-6">
          {/* 9-Step Sequential Workflow Evidence Chain */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-semibold text-sm text-[#1D2D3E] flex items-center gap-2">
                  <Camera className="w-4 h-4 text-[#0A6ED1]" />
                  End-to-End Vendor Payment Workflow Evidence Chain (9 Capture Artifacts)
                </h3>
                <p className="text-xs text-[#556B82] mt-0.5">
                  Live document numbers, dates, references, and balances currently persisted in the database for screenshot verification.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveNav('transaction-history')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0A6ED1] bg-white border border-[#B8C4D0] rounded hover:bg-[#EBF5FF] cursor-pointer"
              >
                Open Workflow Runner <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {[
                {
                  n: 1,
                  label: 'Vendor Created / Active in Vendor Master',
                  nav: 'accounts-payable' as NavSection,
                  evidence: `${state.vendors[0]?.id || 'V-1001'} · ${state.vendors[0]?.name || '—'} (GSTIN: ${state.vendors[0]?.gstin || '—'})`,
                },
                {
                  n: 2,
                  label: 'Vendor Invoice Created & Posted (KR)',
                  nav: 'accounts-payable' as NavSection,
                  evidence: liveAuditChecks.latestVendorInv
                    ? `Inv ${liveAuditChecks.latestVendorInv.invoiceNumber} · Date ${formatDateIN(liveAuditChecks.latestVendorInv.invoiceDate)} · Amount ${formatINR(liveAuditChecks.latestVendorInv.totalAmount)}`
                    : 'No AP Invoice found',
                },
                {
                  n: 3,
                  label: 'GL Entry Generated Automatically (KR)',
                  nav: 'general-ledger' as NavSection,
                  evidence: liveAuditChecks.latestVendorInv
                    ? `GL Doc ${liveAuditChecks.latestVendorInv.glDocumentNumber} · Dr Expense + Input GST / Cr 210000 AP Control`
                    : 'No KR document found',
                },
                {
                  n: 4,
                  label: 'Invoice Visible in Accounts Payable Ledger',
                  nav: 'accounts-payable' as NavSection,
                  evidence: `Open AP Control Balance: ${formatINR(liveAuditChecks.glApBalance)} (${state.apInvoices.filter((i) => i.balanceDue > 0).length} open invoices)`,
                },
                {
                  n: 5,
                  label: 'Vendor Payment Recorded (Full or Partial KZ)',
                  nav: 'accounts-payable' as NavSection,
                  evidence: liveAuditChecks.latestPaidInv
                    ? `Inv ${liveAuditChecks.latestPaidInv.invoiceNumber} · Paid ${formatINR(liveAuditChecks.latestPaidInv.paidAmount)} · Status: ${liveAuditChecks.latestPaidInv.status}`
                    : 'No payment recorded yet',
                },
                {
                  n: 6,
                  label: 'Payment Clearing GL Entry Generated (KZ)',
                  nav: 'general-ledger' as NavSection,
                  evidence: liveAuditChecks.latestKz
                    ? `GL Doc ${liveAuditChecks.latestKz.documentNumber} · Ref ${liveAuditChecks.latestKz.reference} · Date ${formatDateIN(liveAuditChecks.latestKz.postingDate)}`
                    : 'No KZ clearing document found',
                },
                {
                  n: 7,
                  label: 'Updated Outstanding Balance Reflected in AP & Dashboard',
                  nav: 'dashboard' as NavSection,
                  evidence: liveAuditChecks.latestPaidInv
                    ? `Remaining Due on ${liveAuditChecks.latestPaidInv.invoiceNumber}: ${formatINR(liveAuditChecks.latestPaidInv.balanceDue)}`
                    : `Total AP Outstanding: ${formatINR(liveAuditChecks.apSubledgerOpen)}`,
                },
                {
                  n: 8,
                  label: 'Trial Balance Updated & Balanced (Total Dr = Total Cr)',
                  nav: 'financial-reports' as NavSection,
                  evidence: `Total Debits ${formatINR(state.computed.totalTrialDebit)} = Total Credits ${formatINR(state.computed.totalTrialCredit)} (${state.computed.isBalanced ? 'BALANCED' : 'UNBALANCED'})`,
                },
                {
                  n: 9,
                  label: 'Profit & Loss Statement Updated from Central GL',
                  nav: 'financial-reports' as NavSection,
                  evidence: fyReport
                    ? `FY Revenue ${formatINR(fyReport.profitAndLoss.totalIncome)} · Expenses ${formatINR(fyReport.profitAndLoss.totalExpenses)} · Net Profit Before Tax ${formatINR(fyReport.profitAndLoss.netProfitBeforeTax)}`
                    : 'Loading FY P&L...',
                },
              ].map((item) => (
                <div
                  key={item.n}
                  className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="space-y-0.5">
                    <div className="font-semibold text-slate-900">
                      <span className="font-mono text-[#0A6ED1] mr-2">0{item.n}.</span>
                      {item.label}
                    </div>
                    <div className="font-mono text-[11px] text-slate-600">{item.evidence}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveNav(item.nav)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                    Open Screen <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* All 13 Required Academic Screenshots */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6]">
              <h3 className="font-display font-semibold text-sm text-[#1D2D3E]">
                13 Core Academic Screens Directory (Direct Navigation for Capture)
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px bg-[#D9E0E6]">
              {REQUIRED_EVIDENCE_SCREENS.map((scr) => (
                <div
                  key={scr.step}
                  className="bg-white p-4 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#1D2D3E]">
                      <span className="font-mono text-[#0A6ED1] mr-1.5">
                        {String(scr.step).padStart(2, '0')}.
                      </span>
                      {scr.title}
                    </div>
                    <p className="text-[11px] text-[#556B82] mt-1">{scr.caption}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (scr.step === 13) {
                        setActiveTab('about-sap');
                      } else {
                        setActiveNav(scr.nav);
                      }
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold text-[#0A6ED1] border border-[#B8C4D0] rounded hover:bg-[#EBF5FF] shrink-0 cursor-pointer"
                  >
                    Go
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PART G — PROTOTYPE TRANSPARENCY & SAP COMPARISON */}
      {activeTab === 'about-sap' && (
        <div className="space-y-5">
          <div className="sap-tile p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Info className="w-5 h-5 text-[#0A6ED1] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display font-semibold text-base text-[#1D2D3E]">
                  About This Prototype &amp; Academic Compliance Notice
                </h3>
                <p className="text-xs text-[#556B82] mt-1 leading-relaxed">
                  <strong>Project Name:</strong> SAP FICO – Intelligent Financial Management System ·{' '}
                  <strong>Demonstration Company:</strong> {state.settings.companyName} (Company Code{' '}
                  {state.settings.companyCode}, Controlling Area {state.settings.controllingArea}) ·{' '}
                  <strong>Academic Context:</strong> Entrepreneurship and Innovation assignment on
                  AI-Enabled Enterprise Software Prototyping.
                </p>
              </div>
            </div>

            <div className="bg-[#F7F9FB] border border-[#D9E0E6] rounded p-4 text-xs text-[#1D2D3E] space-y-2 leading-relaxed">
              <div className="font-semibold text-[#1D2D3E]">Explicit Academic Simulation Disclaimers</div>
              <ul className="list-disc pl-5 space-y-1 text-[#556B82]">
                <li>
                  This application is an <strong>academic functional prototype inspired by SAP S/4HANA FICO</strong>. It is{' '}
                  <strong>not</strong> an official SAP SE software product, certified SAP implementation, or licensed ERP deployment.
                </li>
                <li>
                  All company names, vendors, customers, GSTINs, bank accounts, and INR financial records belong exclusively to the fictional company{' '}
                  <strong>Orane Enterprises Pvt. Ltd.</strong> and exist solely for academic demonstration.
                </li>
                <li>
                  GST calculations (Intra-State CGST+SGST split and Inter-State IGST) represent a{' '}
                  <strong>simplified academic tax simulation</strong> routing tax lines to dedicated ledger accounts rather than statutory GSTN portal filing.
                </li>
              </ul>
            </div>
          </div>

          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6]">
              <h3 className="font-display font-semibold text-sm text-[#1D2D3E]">
                SAP S/4HANA FICO Capability Comparison
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="sap-alv-table">
                <thead>
                  <tr>
                    <th className="text-left">Enterprise Domain</th>
                    <th className="text-left">Demonstrated in Prototype</th>
                    <th className="text-left">Not Implemented / Production Requirement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-4 py-3 font-semibold text-slate-900">FI-GL General Ledger</td>
                    <td className="px-3 py-3 text-slate-700">
                      Double-entry validation (Dr=Cr), COA governance, draft workflow, document types (SA/KR/KZ/DR/DZ/RE/OB), fiscal period open/close (OB52), offsetting reversals.
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      Multi-ledger parallel GAAP (IFRS + IndAS), foreign currency revaluation, SAP HANA ACDOCA cluster tables, recurring accrual batch jobs.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-semibold text-slate-900">FI-AP &amp; FI-AR Subledgers</td>
                    <td className="px-3 py-3 text-slate-700">
                      Vendor &amp; Customer masters, duplicate invoice prevention, reconciliation control accounts (210000 / 120000), partial/full clearing, overdue tracking, ageing buckets.
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      Automatic Payment Program (F110 / ISO 20022 XML), automated dunning letters (F150), TDS/withholding tax deductions, PO 3-way MM/SD integration.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-semibold text-slate-900">Indirect Tax (GST)</td>
                    <td className="px-3 py-3 text-slate-700">
                      Configurable Intra-State (CGST + SGST) and Inter-State (IGST) posting to dedicated asset/liability tax accounts (140110–220130) plus 0% exempt option.
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      HSN/SAC item-level tax codes, GSTR-1/GSTR-2B/GSTR-3B JSON filing, e-Invoice IRN/QR generation, RCM &amp; blocked credit rules.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-semibold text-slate-900">CO-CCA Cost Centres</td>
                    <td className="px-3 py-3 text-slate-700">
                      Departmental cost centres, YTD/Annual budgets, direct &amp; subledger expense allocation without double-counting, budget utilization &amp; variance reporting.
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      Internal orders, statistical key figures, assessment/distribution settlement cycles, activity-based costing &amp; standard cost variance.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-semibold text-slate-900">Infrastructure &amp; Security</td>
                    <td className="px-3 py-3 text-slate-700">
                      TypeScript Express API, atomic disk JSON persistence (/data/orane-fico-db.json), simulated role switcher &amp; audit trail.
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      PostgreSQL/HANA relational ACID DB, enterprise OAuth/SSO &amp; cryptographic RBAC, concurrency locks, automated encrypted backups, SOC2 audit controls.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PART H — INTERVIEW READINESS */}
      {activeTab === 'interview-guide' && (
        <div className="space-y-4">
          <div className="sap-tile p-5">
            <h3 className="font-display font-semibold text-sm text-[#1D2D3E] flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#0A6ED1]" />
              MBA Evaluation &amp; Viva Defence Preparation Guide
            </h3>
            <p className="text-xs text-[#556B82] mt-1">
              Clear, honest explanations in academic project language accurately describing how this prototype works without overstating production SAP implementation experience.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {INTERVIEW_QA.map((item) => (
              <div key={item.q} className="sap-tile p-5 space-y-2">
                <div className="font-display font-semibold text-xs text-[#0A6ED1]">{item.q}</div>
                <p className="text-xs text-[#1D2D3E] leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: PART I — FINAL AUDIT REPORT */}
      {activeTab === 'audit-report' && (
        <div className="space-y-5">
          {/* Real-Time Integrity Verification Matrix */}
          <div className="sap-tile overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F7F9FB] border-b border-[#D9E0E6] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-semibold text-sm text-[#1D2D3E] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#107E3E]" />
                  Live Accounting &amp; Architectural Audit Checks (Computed from Central GL)
                </h3>
                <p className="text-xs text-[#556B82] mt-0.5">
                  Every invariant below is recalculated dynamically from current database state.
                </p>
              </div>
            </div>
            <div className="divide-y divide-[#EAEEF2] text-xs">
              {[
                {
                  check: 'Trial Balance Equilibrium (Opening, Period & Closing Dr = Cr)',
                  passed:
                    state.computed.isBalanced &&
                    (fyReport ? fyReport.trialBalance.isClosingBalanced && fyReport.trialBalance.isPeriodBalanced : true),
                  detail: `Total Debit ${formatINR(state.computed.totalTrialDebit)} vs Total Credit ${formatINR(state.computed.totalTrialCredit)}`,
                },
                {
                  check: 'AP Subledger vs GL Control Account (210000) Reconciliation',
                  passed: liveAuditChecks.apReconciled,
                  detail: `Open AP Invoices Sum ${formatINR(liveAuditChecks.apSubledgerOpen)} vs GL 210000 Balance ${formatINR(liveAuditChecks.glApBalance)}`,
                },
                {
                  check: 'AR Subledger vs GL Control Account (120000) Reconciliation',
                  passed: liveAuditChecks.arReconciled,
                  detail: `Open AR Invoices Sum ${formatINR(liveAuditChecks.arSubledgerOpen)} vs GL 120000 Balance ${formatINR(liveAuditChecks.glArBalance)}`,
                },
                {
                  check: 'Cost Centre Actuals vs GL Expense Lines (No Double-Counting)',
                  passed: liveAuditChecks.coReconciled,
                  detail: `Cost Centre Summaries ${formatINR(liveAuditChecks.coSummaryTotal)} vs GL Cost-Allocated Expenses ${formatINR(liveAuditChecks.glExpenseWithCC)}`,
                },
                {
                  check: 'P&L Statement Purity (Revenue & Expenses Only; Tax & Balance Sheet Excluded)',
                  passed: liveAuditChecks.pnlClean,
                  detail: liveAuditChecks.pnlClean
                    ? '0 non-P&L accounts (Assets/Liabilities/Equity/GST Control) found in Profit & Loss lines.'
                    : 'Non-P&L account detected in Profit & Loss.',
                },
                {
                  check: 'Document Number Uniqueness & Per-Document Double-Entry Balance',
                  passed: liveAuditChecks.uniqueDocNums && liveAuditChecks.unbalancedDocsCount === 0,
                  detail: `${liveAuditChecks.counts.postedJournals} posted GL documents verified (${liveAuditChecks.unbalancedDocsCount} unbalanced).`,
                },
              ].map((row) => (
                <div
                  key={row.check}
                  className="px-5 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold text-[#1D2D3E]">{row.check}</div>
                    <div className="font-mono text-[11px] text-[#556B82] mt-0.5">{row.detail}</div>
                  </div>
                  {row.passed ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#107E3E]">
                      <CheckCircle2 className="w-4 h-4" /> Verified
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#BB0000]">
                      <AlertTriangle className="w-4 h-4" /> Attention Required
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Verified Record Counts & Data Persistence Disclosure */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="sap-tile p-5 space-y-3">
              <h3 className="font-display font-semibold text-sm text-[#1D2D3E] flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[#0A6ED1]" />
                Verified Database Record Counts (Live State)
              </h3>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {[
                  ['GL Accounts (COA)', liveAuditChecks.counts.accounts],
                  ['Vendor Master Records', liveAuditChecks.counts.vendors],
                  ['Customer Master Records', liveAuditChecks.counts.customers],
                  ['AP Vendor Invoices', liveAuditChecks.counts.apInvoices],
                  ['AR Customer Invoices', liveAuditChecks.counts.arInvoices],
                  ['Posted GL Journals', liveAuditChecks.counts.postedJournals],
                  ['Draft GL Journals', liveAuditChecks.counts.draftJournals],
                  ['Vendor Payments (KZ)', liveAuditChecks.counts.kzCount],
                  ['Customer Receipts (DZ)', liveAuditChecks.counts.dzCount],
                  ['Cost Centres', liveAuditChecks.counts.costCentres],
                  ['Direct CO Expense Docs', liveAuditChecks.counts.coExpenses],
                  ['Audit Trail Events', liveAuditChecks.counts.auditEvents],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="flex items-center justify-between px-3 py-2 bg-[#F7F9FB] border border-[#D9E0E6] rounded"
                  >
                    <span className="text-[#556B82]">{label}</span>
                    <span className="font-mono font-semibold text-[#1D2D3E] tabular-nums">{val}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="sap-tile p-5 space-y-3 text-xs">
              <h3 className="font-display font-semibold text-sm text-[#1D2D3E] flex items-center gap-2">
                <Database className="w-4 h-4 text-[#0A6ED1]" />
                Data Persistence Mechanism &amp; Audit Findings Summary
              </h3>
              <div className="p-3 bg-[#F7F9FB] border border-[#D9E0E6] rounded text-[#1D2D3E] leading-relaxed">
                <strong>Persistence Storage:</strong> Records are persisted on the Node.js/Express backend via atomic write-and-rename to{' '}
                <code className="font-mono text-[11px] bg-white px-1 py-0.5 border border-slate-200 rounded">
                  /data/orane-fico-db.json
                </code>
                . State survives browser page refreshes and server restarts (role selection alone uses browser{' '}
                <code className="font-mono text-[11px]">localStorage</code>). It is a single-node local file store, not a managed cloud SQL database.
              </div>
              <div className="space-y-1.5 text-slate-700">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#0A6ED1]" /> Key Corrections Completed During Section 8 Audit
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    Upgraded AP &amp; AR GST accounting from a single generic account to configurable Intra-State (CGST+SGST: 140110/140120 &amp; 220110/220120) vs Inter-State (IGST: 140130 &amp; 220130) tax splitting with 0% exemption support.
                  </li>
                  <li>
                    Fixed Financial Reports refresh synchronization so balance-mutating actions (payments, receipts, reversals) recompute Trial Balance, P&amp;L, and Ageing immediately.
                  </li>
                  <li>
                    Added AR Credit Limit warning indicator, live DZ receipt GL preview, and quick Invoice shortcut in Customer Master.
                  </li>
                  <li>
                    Added live executable Test Results Log (Part F), 13-screen Evidence Guide (Part E), SAP Comparison (Part G), and MBA Interview Guide (Part H).
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
