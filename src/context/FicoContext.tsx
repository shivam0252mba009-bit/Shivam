import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AccountLedgerDetail,
  CompanySettings,
  Customer,
  DashboardAnalytics,
  DocumentType,
  FicoStateResponse,
  FinancialReportsResponse,
  GLAccount,
  JournalDocument,
  JournalLine,
  NavSection,
  SupplyType,
  UserRole,
  Vendor,
} from '../types/fico.ts';

export const USER_ROLES: UserRole[] = [
  'Finance Manager',
  'Accountant',
  'Accounts Payable Executive',
  'Accounts Receivable Executive',
  'Management Accountant',
];

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}

interface FicoContextValue {
  state: FicoStateResponse | null;
  loading: boolean;
  error: string | null;
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  activeRole: UserRole;
  setActiveRole: (role: UserRole) => void;
  quickJournalOpen: boolean;
  setQuickJournalOpen: (open: boolean) => void;
  editingDraft: JournalDocument | null;
  setEditingDraft: (draft: JournalDocument | null) => void;
  adjustmentSource: JournalDocument | null;
  setAdjustmentSource: (doc: JournalDocument | null) => void;
  openNewJournalModal: () => void;
  openEditDraftModal: (draft: JournalDocument) => void;
  openAdjustmentJournalModal: (doc: JournalDocument) => void;
  lastMutationError: string | null;
  clearLastMutationError: () => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  refreshState: () => Promise<void>;
  fetchDashboardAnalytics: (fromDate: string, toDate: string) => Promise<DashboardAnalytics | null>;
  fetchFinancialReports: (
    fromDate: string,
    toDate: string,
    asOfDate?: string
  ) => Promise<FinancialReportsResponse | null>;
  fetchAccountLedger: (code: string) => Promise<AccountLedgerDetail | null>;
  postJournal: (payload: {
    postingDate: string;
    documentDate?: string;
    documentType?: DocumentType;
    reference: string;
    headerText: string;
    lines: Omit<JournalLine, 'lineNumber' | 'accountName'>[];
  }) => Promise<boolean>;
  postJournalEntry: (payload: {
    postingDate: string;
    documentDate?: string;
    documentType?: DocumentType;
    reference: string;
    headerText: string;
    lines: Omit<JournalLine, 'lineNumber' | 'accountName'>[];
  }) => Promise<boolean>;
  saveDraftJournal: (payload: {
    postingDate: string;
    documentDate?: string;
    documentType?: DocumentType;
    reference: string;
    headerText: string;
    lines: Omit<JournalLine, 'lineNumber' | 'accountName'>[];
  }) => Promise<boolean>;
  updateDraftJournal: (
    docId: string,
    payload: {
      postingDate: string;
      documentDate?: string;
      documentType?: DocumentType;
      reference: string;
      headerText: string;
      lines: Omit<JournalLine, 'lineNumber' | 'accountName'>[];
    }
  ) => Promise<boolean>;
  postDraftJournal: (docId: string) => Promise<boolean>;
  deleteDraftJournal: (docId: string) => Promise<boolean>;
  reverseJournal: (docId: string, reason?: string) => Promise<boolean>;
  createAPInvoice: (payload: {
    vendorId: string;
    invoiceNumber: string;
    invoiceDate: string;
    dueDate: string;
    expenseAccountCode: string;
    costCentreId?: string;
    baseAmount: number;
    gstRatePct: number;
    supplyType?: SupplyType;
    description: string;
  }) => Promise<boolean>;
  payAPInvoice: (payload: {
    invoiceId: string;
    paymentAmount: number;
    paymentDate: string;
    bankAccountCode: string;
    paymentRef: string;
  }) => Promise<boolean>;
  createVendor: (payload: {
    id?: string;
    name: string;
    contactNumber: string;
    email: string;
    address: string;
    city?: string;
    gstin: string;
    openingBalance?: number;
    paymentTermsDays: number;
    isActive?: boolean;
  }) => Promise<boolean>;
  updateVendor: (
    id: string,
    patch: Partial<Omit<Vendor, 'id' | 'openingBalance' | 'reconciliationAccount'>>
  ) => Promise<boolean>;
  createARInvoice: (payload: {
    customerId: string;
    invoiceNumber: string;
    invoiceDate: string;
    dueDate: string;
    revenueAccountCode: string;
    costCentreId?: string;
    baseAmount: number;
    gstRatePct: number;
    supplyType?: SupplyType;
    description: string;
  }) => Promise<boolean>;
  receiveARPayment: (payload: {
    invoiceId: string;
    receiptAmount: number;
    receiptDate: string;
    bankAccountCode: string;
    receiptRef: string;
  }) => Promise<boolean>;
  createCustomer: (payload: {
    id?: string;
    name: string;
    contactNumber: string;
    email: string;
    address: string;
    city?: string;
    gstin: string;
    openingBalance?: number;
    creditLimit: number;
    paymentTermsDays?: number;
    isActive?: boolean;
  }) => Promise<boolean>;
  updateCustomer: (
    id: string,
    patch: Partial<Omit<Customer, 'id' | 'openingBalance' | 'reconciliationAccount'>>
  ) => Promise<boolean>;
  createGLAccount: (payload: GLAccount) => Promise<boolean>;
  updateGLAccount: (code: string, patch: Partial<Omit<GLAccount, 'code'>>) => Promise<boolean>;
  upsertCostCentre: (payload: {
    id: string;
    name: string;
    department: string;
    manager: string;
    annualBudget: number;
    ytdBudget: number;
  }) => Promise<boolean>;
  recordCostCentreExpense: (payload: {
    date: string;
    costCentreId: string;
    expenseAccountCode: string;
    creditAccountCode: string;
    amount: number;
    reference: string;
    description: string;
  }) => Promise<boolean>;
  updateSettings: (patch: Partial<CompanySettings>) => Promise<boolean>;
  resetDemoData: () => Promise<boolean>;
  canPerformAction: (module: 'GL' | 'AP' | 'AR' | 'CO' | 'COA' | 'SETTINGS') => boolean;
}

const FicoContext = createContext<FicoContextValue | null>(null);

export const FicoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<FicoStateResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [activeRole, setActiveRoleState] = useState<UserRole>(() => {
    const saved = localStorage.getItem('orane_fico_role') as UserRole | null;
    return saved && USER_ROLES.includes(saved) ? saved : 'Finance Manager';
  });
  const [quickJournalOpen, setQuickJournalOpen] = useState(false);
  const [editingDraft, setEditingDraft] = useState<JournalDocument | null>(null);
  const [adjustmentSource, setAdjustmentSource] = useState<JournalDocument | null>(null);
  const [lastMutationError, setLastMutationError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const clearLastMutationError = useCallback(() => {
    setLastMutationError(null);
  }, []);

  const openNewJournalModal = useCallback(() => {
    setEditingDraft(null);
    setAdjustmentSource(null);
    setLastMutationError(null);
    setQuickJournalOpen(true);
  }, []);

  const openEditDraftModal = useCallback((draft: JournalDocument) => {
    setAdjustmentSource(null);
    setEditingDraft(draft);
    setLastMutationError(null);
    setQuickJournalOpen(true);
  }, []);

  const openAdjustmentJournalModal = useCallback((doc: JournalDocument) => {
    setEditingDraft(null);
    setAdjustmentSource(doc);
    setLastMutationError(null);
    setQuickJournalOpen(true);
  }, []);

  const setActiveRole = useCallback((role: UserRole) => {
    setActiveRoleState(role);
    localStorage.setItem('orane_fico_role', role);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, ...toast }]);
      setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast]
  );

  const refreshState = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/fico/state');
      if (!res.ok) throw new Error('Unable to load Orane FICO ledger state.');
      const data: FicoStateResponse = await res.json();
      setState(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to accounting engine.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  const mutate = useCallback(
    async (
      url: string,
      method: 'POST' | 'PATCH' | 'DELETE',
      body: unknown,
      successTitle: string,
      successDetail?: string
    ): Promise<boolean> => {
      try {
        setLastMutationError(null);
        const res = await fetch(url, {
          method,
          headers: {
            'Content-Type': 'application/json',
            'x-fico-role': activeRole,
          },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) {
          const msg = data.error || 'Validation failed.';
          setLastMutationError(msg);
          pushToast({
            type: 'error',
            title: 'Posting Rejected by Accounting Engine',
            detail: msg,
          });
          return false;
        }
        if (data.state) {
          setState(data.state);
        } else {
          await refreshState();
        }
        pushToast({ type: 'success', title: successTitle, detail: successDetail });
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not reach server.';
        setLastMutationError(msg);
        pushToast({
          type: 'error',
          title: 'Network Error',
          detail: msg,
        });
        return false;
      }
    },
    [activeRole, pushToast, refreshState]
  );

  const canPerformAction = useCallback(
    (module: 'GL' | 'AP' | 'AR' | 'CO' | 'COA' | 'SETTINGS') => {
      if (!state?.settings.enforceRolePermissions) return true;
      if (activeRole === 'Finance Manager') return true;
      if (activeRole === 'Accountant') return module === 'GL' || module === 'COA';
      if (activeRole === 'Accounts Payable Executive') return module === 'AP';
      if (activeRole === 'Accounts Receivable Executive') return module === 'AR';
      if (activeRole === 'Management Accountant') return module === 'CO';
      return false;
    },
    [activeRole, state?.settings.enforceRolePermissions]
  );

  const postJournal: FicoContextValue['postJournal'] = useCallback(
    async (payload) => {
      const lines = Array.isArray(payload.lines) ? payload.lines : [];
      const hasInvalidNumber = lines.some(
        (l) => !Number.isFinite(Number(l.debit ?? 0)) || !Number.isFinite(Number(l.credit ?? 0))
      );
      const hasNegative = lines.some(
        (l) => Number(l.debit ?? 0) < 0 || Number(l.credit ?? 0) < 0
      );
      const totalDebitCents = lines.reduce(
        (sum, line) => sum + Math.round((Number(line.debit ?? 0) || 0) * 100),
        0
      );
      const totalCreditCents = lines.reduce(
        (sum, line) => sum + Math.round((Number(line.credit ?? 0) || 0) * 100),
        0
      );

      if (
        hasInvalidNumber ||
        hasNegative ||
        lines.length < 2 ||
        totalDebitCents <= 0 ||
        totalDebitCents !== totalCreditCents
      ) {
        const msg = hasInvalidNumber
          ? 'Debit and Credit amounts must be valid numbers.'
          : hasNegative
            ? 'Negative transaction amounts are rejected.'
            : lines.length < 2
              ? 'Double-entry bookkeeping requires at least 2 valid journal lines.'
              : totalDebitCents !== totalCreditCents
                ? `Journal entry is out of balance: Total Debits (₹${(totalDebitCents / 100).toFixed(2)}) must equal Total Credits (₹${(totalCreditCents / 100).toFixed(2)}).`
                : 'Journal entry total amount must be greater than zero.';
        setLastMutationError(msg);
        pushToast({
          type: 'error',
          title: 'Posting Rejected by Accounting Engine',
          detail: msg,
        });
        return false;
      }

      return mutate(
        '/api/fico/journal',
        'POST',
        payload,
        'GL Document Posted',
        `Entry "${payload.headerText}" committed to General Ledger.`
      );
    },
    [mutate, pushToast]
  );

  const postJournalEntry: FicoContextValue['postJournalEntry'] = postJournal;

  const saveDraftJournal: FicoContextValue['saveDraftJournal'] = (payload) =>
    mutate(
      '/api/fico/journal/drafts',
      'POST',
      payload,
      'Journal Draft Saved',
      `Draft "${payload.headerText}" saved without affecting GL balances.`
    );

  const updateDraftJournal: FicoContextValue['updateDraftJournal'] = (docId, payload) =>
    mutate(
      `/api/fico/journal/drafts/${encodeURIComponent(docId)}`,
      'PATCH',
      payload,
      'Journal Draft Updated',
      `Draft "${payload.headerText}" updated.`
    );

  const postDraftJournal: FicoContextValue['postDraftJournal'] = (docId) =>
    mutate(
      `/api/fico/journal/drafts/${encodeURIComponent(docId)}/post`,
      'POST',
      {},
      'Draft Posted to General Ledger',
      'Draft promoted to Posted GL document; balances and reports updated.'
    );

  const deleteDraftJournal: FicoContextValue['deleteDraftJournal'] = (docId) =>
    mutate(
      `/api/fico/journal/drafts/${encodeURIComponent(docId)}`,
      'DELETE',
      {},
      'Journal Draft Discarded',
      'Unposted draft removed.'
    );

  const reverseJournal: FicoContextValue['reverseJournal'] = (docId, reason) =>
    mutate(
      `/api/fico/journal/${encodeURIComponent(docId)}/reverse`,
      'POST',
      { reason },
      'Document Reversed',
      'Reversing double-entry document posted to General Ledger.'
    );

  const createAPInvoice: FicoContextValue['createAPInvoice'] = (payload) =>
    mutate(
      '/api/fico/ap/invoices',
      'POST',
      payload,
      'Vendor Invoice Posted (KR)',
      `Invoice ${payload.invoiceNumber} credited to AP Control (210000).`
    );

  const payAPInvoice: FicoContextValue['payAPInvoice'] = (payload) =>
    mutate(
      '/api/fico/ap/payments',
      'POST',
      payload,
      'Vendor Payment Cleared (KZ)',
      'Clearing document posted to General Ledger & Bank Account.'
    );

  const createVendor: FicoContextValue['createVendor'] = (payload) =>
    mutate(
      '/api/fico/vendors',
      'POST',
      payload,
      'Vendor Created',
      `Vendor ${payload.name} added to Vendor Master.`
    );

  const updateVendor: FicoContextValue['updateVendor'] = (id, patch) =>
    mutate(
      `/api/fico/vendors/${encodeURIComponent(id)}`,
      'PATCH',
      patch,
      'Vendor Master Updated',
      `Vendor ${id} updated.`
    );

  const createARInvoice: FicoContextValue['createARInvoice'] = (payload) =>
    mutate(
      '/api/fico/ar/invoices',
      'POST',
      payload,
      'Customer Invoice Posted (DR)',
      `Invoice ${payload.invoiceNumber} debited to AR Control (120000).`
    );

  const receiveARPayment: FicoContextValue['receiveARPayment'] = (payload) =>
    mutate(
      '/api/fico/ar/receipts',
      'POST',
      payload,
      'Customer Receipt Recorded (DZ)',
      'Clearing document posted to Bank & AR Control.'
    );

  const createCustomer: FicoContextValue['createCustomer'] = (payload) =>
    mutate(
      '/api/fico/customers',
      'POST',
      payload,
      'Customer Created',
      `Customer ${payload.name} added to Customer Master.`
    );

  const updateCustomer: FicoContextValue['updateCustomer'] = (id, patch) =>
    mutate(
      `/api/fico/customers/${encodeURIComponent(id)}`,
      'PATCH',
      patch,
      'Customer Master Updated',
      `Customer ${id} updated.`
    );

  const fetchDashboardAnalytics = useCallback(
    async (fromDate: string, toDate: string): Promise<DashboardAnalytics | null> => {
      try {
        const res = await fetch(
          `/api/fico/dashboard?from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}`
        );
        if (!res.ok) return null;
        return (await res.json()) as DashboardAnalytics;
      } catch {
        return null;
      }
    },
    []
  );

  const fetchFinancialReports = useCallback(
    async (
      fromDate: string,
      toDate: string,
      asOfDate?: string
    ): Promise<FinancialReportsResponse | null> => {
      try {
        const params = new URLSearchParams({ from: fromDate, to: toDate });
        if (asOfDate) params.set('asOf', asOfDate);
        const res = await fetch(`/api/fico/reports?${params.toString()}`);
        if (!res.ok) return null;
        return (await res.json()) as FinancialReportsResponse;
      } catch {
        return null;
      }
    },
    []
  );

  const fetchAccountLedger = useCallback(async (code: string): Promise<AccountLedgerDetail | null> => {
    try {
      const res = await fetch(`/api/fico/accounts/${encodeURIComponent(code)}/ledger`);
      if (!res.ok) return null;
      return (await res.json()) as AccountLedgerDetail;
    } catch {
      return null;
    }
  }, []);

  const createGLAccount: FicoContextValue['createGLAccount'] = (payload) =>
    mutate(
      '/api/fico/accounts',
      'POST',
      payload,
      'GL Account Created',
      `${payload.code} – ${payload.name} added to Chart of Accounts.`
    );

  const updateGLAccount: FicoContextValue['updateGLAccount'] = (code, patch) =>
    mutate(
      `/api/fico/accounts/${encodeURIComponent(code)}`,
      'PATCH',
      patch,
      'GL Account Updated',
      `Account ${code} updated in Chart of Accounts.`
    );

  const upsertCostCentre: FicoContextValue['upsertCostCentre'] = (payload) =>
    mutate(
      '/api/fico/cost-centres',
      'POST',
      payload,
      'Cost Centre Saved',
      `${payload.id} – ${payload.name} updated in Controlling Area.`
    );

  const recordCostCentreExpense: FicoContextValue['recordCostCentreExpense'] = (payload) =>
    mutate(
      '/api/fico/cost-centres/expenses',
      'POST',
      payload,
      'Cost Centre Expense Posted',
      `Expense "${payload.description}" posted to General Ledger & Cost Centre ${payload.costCentreId}.`
    );

  const updateSettings: FicoContextValue['updateSettings'] = (patch) =>
    mutate('/api/fico/settings', 'PATCH', patch, 'Settings Updated', 'Company configuration saved.');

  const resetDemoData: FicoContextValue['resetDemoData'] = () =>
    mutate(
      '/api/fico/reset',
      'POST',
      {},
      'Demo Dataset Restored',
      'Orane Enterprises (OR01) baseline accounting records restored.'
    );

  return (
    <FicoContext.Provider
      value={{
        state,
        loading,
        error,
        activeNav,
        setActiveNav,
        activeRole,
        setActiveRole,
        quickJournalOpen,
        setQuickJournalOpen,
        editingDraft,
        setEditingDraft,
        adjustmentSource,
        setAdjustmentSource,
        openNewJournalModal,
        openEditDraftModal,
        openAdjustmentJournalModal,
        lastMutationError,
        clearLastMutationError,
        toasts,
        dismissToast,
        pushToast,
        refreshState,
        fetchDashboardAnalytics,
        fetchFinancialReports,
        fetchAccountLedger,
        postJournal,
        postJournalEntry,
        saveDraftJournal,
        updateDraftJournal,
        postDraftJournal,
        deleteDraftJournal,
        reverseJournal,
        createAPInvoice,
        payAPInvoice,
        createVendor,
        updateVendor,
        createARInvoice,
        receiveARPayment,
        createCustomer,
        updateCustomer,
        createGLAccount,
        updateGLAccount,
        upsertCostCentre,
        recordCostCentreExpense,
        updateSettings,
        resetDemoData,
        canPerformAction,
      }}
    >
      {children}
    </FicoContext.Provider>
  );
};

export function useFico() {
  const ctx = useContext(FicoContext);
  if (!ctx) throw new Error('useFico must be used inside FicoProvider');
  return ctx;
}
