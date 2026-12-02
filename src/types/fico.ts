export type NavSection =
  | 'dashboard'
  | 'general-ledger'
  | 'accounts-payable'
  | 'accounts-receivable'
  | 'cost-centre'
  | 'financial-reports'
  | 'chart-of-accounts'
  | 'transaction-history'
  | 'academic-audit'
  | 'settings';

export type SupplyType = 'INTRA_STATE' | 'INTER_STATE';

export type UserRole =
  | 'Finance Manager'
  | 'Accountant'
  | 'Accounts Payable Executive'
  | 'Accounts Receivable Executive'
  | 'Management Accountant';

export type AccountType = 'Assets' | 'Liabilities' | 'Equity' | 'Revenue' | 'Expenses';

export type NormalBalance = 'Debit' | 'Credit';

export type DocumentType =
  | 'SA' // G/L Account Document
  | 'KR' // Vendor Invoice (AP)
  | 'KZ' // Vendor Payment (AP Clearing)
  | 'DR' // Customer Invoice (AR)
  | 'DZ' // Customer Receipt (AR Clearing)
  | 'RE' // Reversal Document
  | 'OB'; // Opening Balance

export type InvoiceStatus = 'Unpaid' | 'Partially Paid' | 'Paid' | 'Overdue';

export type DateRangePreset =
  | 'current-month'
  | 'previous-month'
  | 'current-quarter'
  | 'current-fy'
  | 'custom';

export interface FiscalPeriod {
  periodNumber: number; // 1 = Apr ... 12 = Mar
  label: string;
  monthKey: string;
  isOpen: boolean;
}

export interface CompanySettings {
  companyCode: string;
  companyName: string;
  controllingArea: string;
  currency: 'INR';
  currencySymbol: '₹';
  dateFormat: 'DD-MM-YYYY';
  accountingBasis: 'Accrual';
  fiscalYearLabel: string;
  activePeriod: number;
  gstin: string;
  city: string;
  state: string;
  enforceRolePermissions: boolean;
  periods: FiscalPeriod[];
}

export interface GLAccount {
  code: string;
  name: string;
  type: AccountType; // Account Category: Assets, Liabilities, Equity, Revenue, Expenses
  category: string; // Account Type / Sub-classification (e.g. Current Asset, Fixed Asset, Operating Expense)
  normalBalance: NormalBalance;
  openingBalance: number;
  isControlAccount?: boolean;
  controlType?: 'AP' | 'AR';
  requiresCostCentre?: boolean;
  isActive: boolean;
  description: string;
}

export interface CostCentre {
  id: string;
  name: string;
  department: string;
  manager: string;
  annualBudget: number;
  ytdBudget: number;
  isActive: boolean;
}

export interface Vendor {
  id: string;
  name: string;
  contactNumber: string;
  email: string;
  address: string;
  city: string;
  gstin: string;
  openingBalance: number;
  paymentTermsDays: number;
  reconciliationAccount: string;
  isActive: boolean;
}

export interface Customer {
  id: string;
  name: string;
  contactNumber: string;
  email: string;
  address: string;
  city: string;
  gstin: string;
  openingBalance: number;
  creditLimit: number;
  paymentTermsDays: number;
  reconciliationAccount: string;
  isActive: boolean;
}

export interface JournalLine {
  lineNumber: number;
  accountCode: string;
  accountName?: string;
  debit: number;
  credit: number;
  costCentreId?: string;
  description: string;
}

export interface JournalDocument {
  id: string;
  documentNumber: string;
  draftNumber?: string;
  documentType: DocumentType;
  postingDate: string; // YYYY-MM-DD
  documentDate: string; // YYYY-MM-DD
  fiscalPeriod: number;
  reference: string;
  headerText: string;
  postedByRole: UserRole;
  createdAt: string;
  status: 'Draft' | 'Posted' | 'Reversed';
  reversedByDoc?: string;
  reversesDoc?: string;
  subledgerModule?: 'GL' | 'AP' | 'AR' | 'CO';
  subledgerRefId?: string;
  lines: JournalLine[];
}

export interface APInvoice {
  id: string;
  invoiceNumber: string;
  vendorId: string;
  vendorName: string;
  invoiceDate: string;
  dueDate: string;
  expenseAccountCode: string;
  costCentreId?: string;
  baseAmount: number;
  gstAmount: number;
  supplyType?: SupplyType;
  gstRatePct?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  totalAmount: number;
  paidAmount: number;
  glDocumentNumber: string;
  clearingDocuments: string[];
  description: string;
}

export interface ARInvoice {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  invoiceDate: string;
  dueDate: string;
  revenueAccountCode: string;
  costCentreId?: string;
  baseAmount: number;
  gstAmount: number;
  supplyType?: SupplyType;
  gstRatePct?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  totalAmount: number;
  receivedAmount: number;
  glDocumentNumber: string;
  clearingDocuments: string[];
  description: string;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  postingDate?: string;
  module: 'GL' | 'AP' | 'AR' | 'CO' | 'COA' | 'SETTINGS';
  transactionType?: string;
  action: string;
  documentNumber?: string;
  documentId?: string;
  referenceNumber?: string;
  postingStatus?: 'Posted' | 'Draft' | 'Reversed' | 'Rejected' | 'Master Updated' | 'Configuration';
  actorRole: UserRole;
  amount?: number;
  summary: string;
}

export interface AccountBalanceSummary {
  account: GLAccount;
  totalDebit: number;
  totalCredit: number;
  netBalance: number;
  signedBalance: number;
}

export interface CostCentreSummary {
  costCentre: CostCentre;
  actualSpend: number;
  variance: number;
  utilizationPct: number;
  transactionCount: number;
}

export interface DashboardAnalytics {
  fromDate: string;
  toDate: string;
  kpis: {
    totalRevenue: number;
    totalExpenses: number;
    grossProfit: number;
    netProfit: number;
    profitMarginPct: number;
    cashAndBankBalance: number;
    accountsReceivable: number;
    accountsPayable: number;
    totalAssets: number;
    totalLiabilities: number;
    overdueReceivables: number;
    overduePayables: number;
  };
  timeSeries: {
    bucketKey: string;
    label: string;
    revenue: number;
    expenses: number;
    grossProfit: number;
    netProfit: number;
    cashInflow: number;
    cashOutflow: number;
    netCashFlow: number;
  }[];
  apVsAr: {
    accountsReceivable: number;
    accountsPayable: number;
    arBilledInPeriod: number;
    arCollectedInPeriod: number;
    apBilledInPeriod: number;
    apPaidInPeriod: number;
    overdueAR: number;
    overdueAP: number;
  };
  departmentExpenses: {
    costCentreId: string;
    department: string;
    costCentreName: string;
    amount: number;
    sharePct: number;
  }[];
  cashFlowSummary: {
    totalInflow: number;
    totalOutflow: number;
    netCashFlow: number;
    openingCash: number;
    closingCash: number;
  };
}

export interface AccountLedgerDetail {
  account: GLAccount;
  openingBalance: number;
  periodDebit: number;
  periodCredit: number;
  closingBalance: number;
  movements: {
    documentNumber: string;
    documentType: DocumentType;
    postingDate: string;
    reference: string;
    headerText: string;
    costCentreId?: string;
    description: string;
    debit: number;
    credit: number;
  }[];
}

export interface ComputedFinancials {
  trialBalance: AccountBalanceSummary[];
  totalTrialDebit: number;
  totalTrialCredit: number;
  isBalanced: boolean;
  incomeStatement: {
    revenueLines: AccountBalanceSummary[];
    expenseLines: AccountBalanceSummary[];
    totalRevenue: number;
    totalExpenses: number;
    grossProfit: number;
    netProfit: number;
  };
  balanceSheet: {
    assetLines: AccountBalanceSummary[];
    liabilityLines: AccountBalanceSummary[];
    equityLines: AccountBalanceSummary[];
    totalAssets: number;
    totalLiabilities: number;
    totalEquityBase: number;
    retainedCurrentProfit: number;
    totalEquity: number;
    totalLiabilitiesAndEquity: number;
  };
  costCentreSummaries: CostCentreSummary[];
  monthlySeries: {
    monthKey: string;
    label: string;
    revenue: number;
    expenses: number;
    netProfit: number;
    cashInflow: number;
    cashOutflow: number;
  }[];
  kpis: {
    cashAndBankBalance: number;
    accountsReceivableBalance: number;
    accountsPayableBalance: number;
    netProfitYTD: number;
    totalRevenueYTD: number;
    totalExpensesYTD: number;
    overdueReceivables: number;
    overduePayables: number;
    budgetUtilizationPct: number;
  };
}

export interface FicoStateResponse {
  settings: CompanySettings;
  accounts: GLAccount[];
  costCentres: CostCentre[];
  vendors: Vendor[];
  customers: Customer[];
  journalEntries: JournalDocument[];
  apInvoices: (APInvoice & { status: InvoiceStatus; balanceDue: number })[];
  arInvoices: (ARInvoice & { status: InvoiceStatus; balanceDue: number })[];
  auditTrail: AuditEvent[];
  computed: ComputedFinancials;
}

export interface DynamicTrialBalanceRow {
  account: GLAccount;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
}

export interface ProfitAndLossLine {
  account: GLAccount;
  amount: number;
  pctOfRevenue: number;
}

export interface ProfitAndLossReport {
  revenueLines: ProfitAndLossLine[];
  totalRevenue: number;
  costOfSalesLines: ProfitAndLossLine[];
  totalCostOfSales: number;
  grossProfit: number;
  grossMarginPct: number;
  operatingExpenseLines: ProfitAndLossLine[];
  totalOperatingExpenses: number;
  operatingProfit: number;
  operatingMarginPct: number;
  otherIncomeLines: ProfitAndLossLine[];
  totalOtherIncome: number;
  otherExpenseLines: ProfitAndLossLine[];
  totalOtherExpenses: number;
  totalIncome: number;
  totalExpenses: number;
  netProfitBeforeTax: number;
  netMarginPct: number;
}

export interface AgeingBucketTotals {
  bucket0to30: number;
  bucket31to60: number;
  bucket61to90: number;
  bucketAbove90: number;
  totalOutstanding: number;
  overdueAmount: number;
}

export interface AgeingEntityRow extends AgeingBucketTotals {
  entityId: string;
  entityName: string;
  invoiceCount: number;
  overdueCount: number;
}

export interface AgeingInvoiceRow {
  id: string;
  invoiceNumber: string;
  entityId: string;
  entityName: string;
  invoiceDate: string;
  dueDate: string;
  totalAmount: number;
  settledAmount: number;
  outstandingAmount: number;
  ageDays: number;
  daysPastDue: number;
  ageBucket: '0-30' | '31-60' | '61-90' | '90+';
  isOverdue: boolean;
}

export interface AgeingReport {
  asOfDate: string;
  summary: AgeingBucketTotals;
  byEntity: AgeingEntityRow[];
  invoices: AgeingInvoiceRow[];
}

export interface DepartmentBudgetRow {
  department: string;
  costCentreCount: number;
  budget: number;
  annualBudget: number;
  actualExpenses: number;
  remainingBudget: number;
  variance: number;
  utilizationPct: number;
  costCentres: {
    id: string;
    name: string;
    manager: string;
    budget: number;
    actualExpenses: number;
    remainingBudget: number;
    variance: number;
    utilizationPct: number;
  }[];
}

export interface FinancialObservation {
  id: string;
  severity: 'critical' | 'warning' | 'positive' | 'info';
  category: 'Budget' | 'Payables' | 'Receivables' | 'Profitability' | 'Expenses';
  title: string;
  detail: string;
  targetReport: 'trial-balance' | 'profit-loss' | 'ap-ageing' | 'ar-ageing' | 'cost-centre' | 'balance-sheet';
}

export interface FinancialReportsResponse {
  fromDate: string;
  toDate: string;
  asOfDate: string;
  trialBalance: {
    rows: DynamicTrialBalanceRow[];
    totals: {
      openingDebit: number;
      openingCredit: number;
      periodDebit: number;
      periodCredit: number;
      closingDebit: number;
      closingCredit: number;
    };
    isOpeningBalanced: boolean;
    isPeriodBalanced: boolean;
    isClosingBalanced: boolean;
  };
  profitAndLoss: ProfitAndLossReport;
  apAgeing: AgeingReport;
  arAgeing: AgeingReport;
  costCentreBudgetReport: {
    departments: DepartmentBudgetRow[];
    totals: {
      budget: number;
      annualBudget: number;
      actualExpenses: number;
      remainingBudget: number;
      variance: number;
      utilizationPct: number;
    };
  };
  balanceSheet: ComputedFinancials['balanceSheet'];
  observations: FinancialObservation[];
}
