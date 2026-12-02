import fs from 'fs';
import path from 'path';
import {
  AccountBalanceSummary,
  AccountLedgerDetail,
  AgeingEntityRow,
  AgeingInvoiceRow,
  AgeingReport,
  APInvoice,
  ARInvoice,
  AuditEvent,
  CompanySettings,
  ComputedFinancials,
  CostCentre,
  CostCentreSummary,
  Customer,
  DashboardAnalytics,
  DepartmentBudgetRow,
  DocumentType,
  DynamicTrialBalanceRow,
  FicoStateResponse,
  FinancialObservation,
  FinancialReportsResponse,
  GLAccount,
  InvoiceStatus,
  JournalDocument,
  JournalLine,
  ProfitAndLossLine,
  SupplyType,
  UserRole,
  Vendor,
} from '../types/fico.ts';
import { computeFiscalPeriodFromISO, round2, todayISO } from '../utils/format.ts';
import { createSeedDatabase, FicoDatabase } from './seedData.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'orane-fico-db.json');

export class AccountingError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

class CentralizedAccountingEngine {
  private db: FicoDatabase;

  constructor() {
    this.db = this.loadDatabase();
  }

  private loadDatabase(): FicoDatabase {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as FicoDatabase;
        if (
          parsed &&
          parsed.schemaVersion === 7 &&
          Array.isArray(parsed.journalEntries) &&
          Array.isArray(parsed.accounts)
        ) {
          if (!parsed.nextDraftSeq) parsed.nextDraftSeq = 100003;
          if (!parsed.nextVendorSeq) parsed.nextVendorSeq = 1006;
          if (!parsed.nextCustomerSeq) parsed.nextCustomerSeq = 2006;
          if (!parsed.nextExpenseSeq) parsed.nextExpenseSeq = 1003;
          return parsed;
        }
      }
    } catch (err) {
      console.error('Failed to read FICO database file, reinitializing seed:', err);
    }
    const seed = createSeedDatabase();
    this.persistDatabase(seed);
    return seed;
  }

  private persistDatabase(dbToSave: FicoDatabase = this.db): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(dbToSave, null, 2), 'utf-8');
    fs.renameSync(tmpPath, DB_FILE);
  }

  private nextDocumentNumber(): string {
    const docNo = String(this.db.nextDocSeq);
    this.db.nextDocSeq += 1;
    return docNo;
  }

  private nextDraftNumber(): string {
    const draftNo = `DRF-${this.db.nextDraftSeq}`;
    this.db.nextDraftSeq += 1;
    return draftNo;
  }

  private addAuditEvent(event: Omit<AuditEvent, 'id' | 'timestamp'>): void {
    const nextSeq = 1001 + this.db.auditTrail.length;
    this.db.auditTrail.unshift({
      id: `TXN-${nextSeq}`,
      timestamp: new Date().toISOString(),
      postingDate: event.postingDate || todayISO(),
      ...event,
    });
  }

  private isValidCalendarDate(dateStr: string): boolean {
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return false;
    }
    const [yyyy, mm, dd] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
    return (
      dt.getUTCFullYear() === yyyy &&
      dt.getUTCMonth() === mm - 1 &&
      dt.getUTCDate() === dd
    );
  }

  private validatePostingDateAndPeriod(postingDate: string, documentDate?: string): number {
    if (!this.isValidCalendarDate(postingDate)) {
      throw new AccountingError('Posting date is invalid or missing. Please provide a valid calendar date.');
    }
    if (documentDate !== undefined && !this.isValidCalendarDate(documentDate)) {
      throw new AccountingError('Document date is invalid. Please provide a valid calendar date.');
    }
    const monthKey = postingDate.slice(0, 7);
    const period = this.db.settings.periods.find((p) => p.monthKey === monthKey);
    if (!period) {
      const startMonth = this.db.settings.periods[0]?.monthKey || '2026-04';
      const endMonth = this.db.settings.periods[this.db.settings.periods.length - 1]?.monthKey || '2027-03';
      throw new AccountingError(
        `Posting date ${postingDate} is outside the active Fiscal Year (${this.db.settings.fiscalYearLabel}: ${startMonth} to ${endMonth}).`
      );
    }
    if (!period.isOpen) {
      throw new AccountingError(
        `Fiscal Period P${String(period.periodNumber).padStart(2, '0')} (${period.label}) is CLOSED for postings in Company Code ${this.db.settings.companyCode}. Open the period in Settings or use an open posting date.`
      );
    }
    return period.periodNumber;
  }

  private assertExactBalanceInCents(
    lines: Pick<JournalLine, 'debit' | 'credit'>[]
  ): { totalDebitCents: number; totalCreditCents: number } {
    let totalDebitCents = 0;
    let totalCreditCents = 0;
    for (const line of lines) {
      totalDebitCents += Math.round(Number(line.debit ?? 0) * 100);
      totalCreditCents += Math.round(Number(line.credit ?? 0) * 100);
    }
    if (totalDebitCents !== totalCreditCents) {
      const totalDebit = totalDebitCents / 100;
      const totalCredit = totalCreditCents / 100;
      throw new AccountingError(
        `Journal entry is out of balance: Total Debits (₹${totalDebit.toFixed(2)}) must equal Total Credits (₹${totalCredit.toFixed(2)}).`,
        400
      );
    }
    if (totalDebitCents <= 0) {
      throw new AccountingError('Journal entry total amount must be greater than zero.', 400);
    }
    return { totalDebitCents, totalCreditCents };
  }

  private validateAndBuildJournalLines(
    rawLines: Omit<JournalLine, 'lineNumber' | 'accountName'>[],
    options?: { requireNarration?: boolean }
  ): JournalLine[] {
    if (!Array.isArray(rawLines) || rawLines.length < 2) {
      throw new AccountingError('Double-entry bookkeeping requires at least 2 valid journal lines.', 400);
    }

    let totalDebitCents = 0;
    let totalCreditCents = 0;

    const validated: JournalLine[] = rawLines.map((line, idx) => {
      if (!line.accountCode || !String(line.accountCode).trim()) {
        throw new AccountingError(`Line ${idx + 1}: Account Code is mandatory.`, 400);
      }
      const account = this.db.accounts.find((a) => a.code === line.accountCode);
      if (!account) {
        throw new AccountingError(`GL Account ${line.accountCode} does not exist in Chart of Accounts.`, 400);
      }
      if (!account.isActive) {
        throw new AccountingError(
          `Posting blocked: GL Account ${account.code} (${account.name}) is Inactive.`,
          400
        );
      }

      const rawDebit = Number(line.debit ?? 0);
      const rawCredit = Number(line.credit ?? 0);
      if (!Number.isFinite(rawDebit) || !Number.isFinite(rawCredit)) {
        throw new AccountingError(`Line ${idx + 1} (${account.code}): Debit/Credit amounts must be valid numbers.`, 400);
      }
      if (rawDebit < 0 || rawCredit < 0) {
        throw new AccountingError(`Line ${idx + 1} (${account.code}): Negative transaction amounts are rejected.`, 400);
      }

      const debitCents = Math.round(rawDebit * 100);
      const creditCents = Math.round(rawCredit * 100);

      if (debitCents > 0 && creditCents > 0) {
        throw new AccountingError(
          `Line ${idx + 1} (${account.code}): Cannot enter both Debit and Credit amounts on the same journal line.`,
          400
        );
      }
      if (debitCents === 0 && creditCents === 0) {
        throw new AccountingError(
          `Line ${idx + 1} (${account.code}): Each journal line must carry either a positive Debit or a positive Credit.`,
          400
        );
      }

      if (options?.requireNarration && !line.description?.trim()) {
        throw new AccountingError(
          `Line ${idx + 1} (${account.code} · ${account.name}): Line narration is mandatory.`,
          400
        );
      }

      if (account.requiresCostCentre && !line.costCentreId) {
        throw new AccountingError(
          `GL Account ${account.code} (${account.name}) requires a Cost Centre assignment for Controlling.`,
          400
        );
      }

      if (line.costCentreId) {
        const cc = this.db.costCentres.find((c) => c.id === line.costCentreId && c.isActive);
        if (!cc) {
          throw new AccountingError(`Cost Centre ${line.costCentreId} is invalid or inactive.`, 400);
        }
      }

      totalDebitCents += debitCents;
      totalCreditCents += creditCents;

      return {
        lineNumber: idx + 1,
        accountCode: account.code,
        accountName: account.name,
        debit: debitCents / 100,
        credit: creditCents / 100,
        costCentreId: line.costCentreId || undefined,
        description: line.description?.trim() || account.name,
      };
    });

    if (totalDebitCents !== totalCreditCents) {
      const totalDebit = totalDebitCents / 100;
      const totalCredit = totalCreditCents / 100;
      throw new AccountingError(
        `Journal entry is out of balance: Total Debits (₹${totalDebit.toFixed(2)}) must equal Total Credits (₹${totalCredit.toFixed(2)}).`,
        400
      );
    }

    if (totalDebitCents <= 0) {
      throw new AccountingError('Journal entry total amount must be greater than zero.', 400);
    }

    return validated;
  }

  private assertNoDuplicateReference(documentType: DocumentType, reference: string, excludeId?: string): void {
    if (documentType === 'OB') return;
    const normalizedRef = reference.trim().toLowerCase();
    if (!normalizedRef) return;
    const duplicate = this.db.journalEntries.find(
      (d) =>
        d.id !== excludeId &&
        d.status === 'Posted' &&
        d.documentType === documentType &&
        d.reference.trim().toLowerCase() === normalizedRef
    );
    if (duplicate) {
      throw new AccountingError(
        `Duplicate document posting blocked: Reference "${reference.trim()}" already exists on posted ${documentType} Document ${duplicate.documentNumber}.`
      );
    }
  }

  private postInternalJournal(params: {
    documentType: DocumentType;
    postingDate: string;
    documentDate?: string;
    reference: string;
    headerText: string;
    postedByRole: UserRole;
    subledgerModule: 'GL' | 'AP' | 'AR' | 'CO';
    subledgerRefId?: string;
    lines: Omit<JournalLine, 'lineNumber' | 'accountName'>[];
    requireLineNarration?: boolean;
  }): JournalDocument {
    const docDate = params.documentDate || params.postingDate;
    const fiscalPeriod = this.validatePostingDateAndPeriod(params.postingDate, docDate);
    if (!params.headerText?.trim()) {
      throw new AccountingError('Description / Document header narration is mandatory.');
    }
    const cleanRef = params.reference?.trim() || '';
    if (!cleanRef && params.documentType !== 'OB') {
      throw new AccountingError('Reference Number is mandatory.');
    }
    this.assertNoDuplicateReference(params.documentType, cleanRef);
    const lines = this.validateAndBuildJournalLines(params.lines, {
      requireNarration: params.requireLineNarration,
    });
    // Strict guard before sequence increment or state push
    this.assertExactBalanceInCents(lines);
    const documentNumber = this.nextDocumentNumber();

    const doc: JournalDocument = {
      id: `gl-${documentNumber}`,
      documentNumber,
      documentType: params.documentType,
      postingDate: params.postingDate,
      documentDate: docDate,
      fiscalPeriod,
      reference: cleanRef || `REF-${documentNumber}`,
      headerText: params.headerText.trim(),
      postedByRole: params.postedByRole,
      createdAt: new Date().toISOString(),
      status: 'Posted',
      subledgerModule: params.subledgerModule,
      subledgerRefId: params.subledgerRefId,
      lines,
    };

    this.db.journalEntries.unshift(doc);
    return doc;
  }

  // ============================================================================
  // PUBLIC MUTATION HANDLERS
  // ============================================================================

  public postManualJournal(input: {
    postingDate: string;
    documentDate?: string;
    documentType?: DocumentType;
    reference: string;
    headerText: string;
    postedByRole: UserRole;
    lines: Omit<JournalLine, 'lineNumber' | 'accountName'>[];
  }): JournalDocument {
    if (!input.postingDate?.trim()) {
      throw new AccountingError('Posting Date is mandatory.');
    }
    if (!input.documentDate?.trim()) {
      throw new AccountingError('Document Date is mandatory.');
    }
    if (!input.reference?.trim()) {
      throw new AccountingError('Reference Number is mandatory.');
    }
    if (!input.headerText?.trim()) {
      throw new AccountingError('Description / Header Narration is mandatory.');
    }
    const doc = this.postInternalJournal({
      documentType: input.documentType || 'SA',
      postingDate: input.postingDate,
      documentDate: input.documentDate,
      reference: input.reference,
      headerText: input.headerText,
      postedByRole: input.postedByRole,
      subledgerModule: 'GL',
      lines: input.lines,
      requireLineNarration: true,
    });

    const totalAmount = round2(doc.lines.reduce((s, l) => s + l.debit, 0));
    this.addAuditEvent({
      module: 'GL',
      postingDate: doc.postingDate,
      transactionType: `${doc.documentType} · GL Journal`,
      action: 'GL Journal Posted',
      documentNumber: doc.documentNumber,
      documentId: doc.id,
      referenceNumber: doc.reference,
      postingStatus: 'Posted',
      actorRole: input.postedByRole,
      amount: totalAmount,
      summary: `${doc.headerText} (Ref: ${doc.reference})`,
    });

    this.persistDatabase();
    return doc;
  }

  public postJournalEntry(input: {
    postingDate: string;
    documentDate?: string;
    documentType?: DocumentType;
    reference: string;
    headerText: string;
    postedByRole: UserRole;
    lines: Omit<JournalLine, 'lineNumber' | 'accountName'>[];
  }): JournalDocument {
    return this.postManualJournal(input);
  }

  private buildDraftLines(rawLines: Omit<JournalLine, 'lineNumber' | 'accountName'>[]): JournalLine[] {
    if (!Array.isArray(rawLines) || rawLines.length === 0) {
      throw new AccountingError('A draft journal entry must contain at least one line item.');
    }
    return rawLines.map((line, idx) => {
      const account = this.db.accounts.find((a) => a.code === line.accountCode);
      if (!account) {
        throw new AccountingError(`Line ${idx + 1}: GL Account ${line.accountCode || '(blank)'} does not exist.`);
      }
      const rawDebit = Number(line.debit ?? 0);
      const rawCredit = Number(line.credit ?? 0);
      if (!Number.isFinite(rawDebit) || !Number.isFinite(rawCredit) || rawDebit < 0 || rawCredit < 0) {
        throw new AccountingError(`Line ${idx + 1} (${account.code}): Amounts cannot be negative or invalid.`);
      }
      const debit = round2(rawDebit);
      const credit = round2(rawCredit);
      if (debit > 0 && credit > 0) {
        throw new AccountingError(
          `Line ${idx + 1} (${account.code}): Cannot enter both Debit and Credit amounts on the same line.`
        );
      }
      return {
        lineNumber: idx + 1,
        accountCode: account.code,
        accountName: account.name,
        debit,
        credit,
        costCentreId: line.costCentreId || undefined,
        description: line.description?.trim() || '',
      };
    });
  }

  public saveDraftJournal(input: {
    postingDate: string;
    documentDate?: string;
    documentType?: DocumentType;
    reference: string;
    headerText: string;
    postedByRole: UserRole;
    lines: Omit<JournalLine, 'lineNumber' | 'accountName'>[];
  }): JournalDocument {
    const postingDate = input.postingDate || todayISO();
    const documentDate = input.documentDate || postingDate;
    if (!this.isValidCalendarDate(postingDate) || !this.isValidCalendarDate(documentDate)) {
      throw new AccountingError('Draft dates must be valid calendar dates.');
    }
    if (!input.headerText?.trim()) {
      throw new AccountingError('Description / Header Narration is required even for a Draft journal.');
    }
    const lines = this.buildDraftLines(input.lines);
    const draftNumber = this.nextDraftNumber();
    const fiscalPeriod = computeFiscalPeriodFromISO(postingDate);

    const draft: JournalDocument = {
      id: `draft-${draftNumber}`,
      documentNumber: draftNumber,
      draftNumber,
      documentType: input.documentType || 'SA',
      postingDate,
      documentDate,
      fiscalPeriod,
      reference: input.reference?.trim() || draftNumber,
      headerText: input.headerText.trim(),
      postedByRole: input.postedByRole,
      createdAt: new Date().toISOString(),
      status: 'Draft',
      subledgerModule: 'GL',
      lines,
    };

    this.db.journalEntries.unshift(draft);

    const totalAmount = round2(lines.reduce((s, l) => s + l.debit, 0));
    this.addAuditEvent({
      module: 'GL',
      postingDate: draft.postingDate,
      transactionType: 'SA · GL Draft',
      action: 'GL Draft Saved',
      documentNumber: draft.documentNumber,
      documentId: draft.id,
      referenceNumber: draft.reference,
      postingStatus: 'Draft',
      actorRole: input.postedByRole,
      amount: totalAmount,
      summary: `Saved draft "${draft.headerText}" (Ref: ${draft.reference}) — not yet posted to GL`,
    });

    this.persistDatabase();
    return draft;
  }

  public updateDraftJournal(
    docId: string,
    input: {
      postingDate: string;
      documentDate?: string;
      documentType?: DocumentType;
      reference: string;
      headerText: string;
      postedByRole: UserRole;
      lines: Omit<JournalLine, 'lineNumber' | 'accountName'>[];
    }
  ): JournalDocument {
    const existing = this.db.journalEntries.find((d) => d.id === docId || d.documentNumber === docId);
    if (!existing) {
      throw new AccountingError('Draft journal document not found.', 404);
    }
    if (existing.status !== 'Draft') {
      throw new AccountingError(
        `Document ${existing.documentNumber} is already ${existing.status}. Posted or reversed documents are immutable; use Reversal instead.`
      );
    }

    const postingDate = input.postingDate || existing.postingDate;
    const documentDate = input.documentDate || postingDate;
    if (!this.isValidCalendarDate(postingDate) || !this.isValidCalendarDate(documentDate)) {
      throw new AccountingError('Draft dates must be valid calendar dates.');
    }
    if (!input.headerText?.trim()) {
      throw new AccountingError('Description / Header Narration is required.');
    }

    const lines = this.buildDraftLines(input.lines);

    existing.postingDate = postingDate;
    existing.documentDate = documentDate;
    existing.fiscalPeriod = computeFiscalPeriodFromISO(postingDate);
    existing.documentType = input.documentType || existing.documentType;
    existing.reference = input.reference?.trim() || existing.reference;
    existing.headerText = input.headerText.trim();
    existing.postedByRole = input.postedByRole;
    existing.lines = lines;

    const totalAmount = round2(lines.reduce((s, l) => s + l.debit, 0));
    this.addAuditEvent({
      module: 'GL',
      postingDate: existing.postingDate,
      transactionType: 'SA · GL Draft',
      action: 'GL Draft Updated',
      documentNumber: existing.documentNumber,
      documentId: existing.id,
      referenceNumber: existing.reference,
      postingStatus: 'Draft',
      actorRole: input.postedByRole,
      amount: totalAmount,
      summary: `Updated draft "${existing.headerText}" (Ref: ${existing.reference})`,
    });

    this.persistDatabase();
    return existing;
  }

  public postDraftJournal(docId: string, actorRole: UserRole): JournalDocument {
    const draft = this.db.journalEntries.find((d) => d.id === docId || d.documentNumber === docId);
    if (!draft) {
      throw new AccountingError('Draft journal document not found.', 404);
    }
    if (draft.status !== 'Draft') {
      throw new AccountingError(`Document ${draft.documentNumber} is already ${draft.status}.`);
    }
    if (!draft.reference?.trim()) {
      throw new AccountingError('Reference Number is mandatory before posting.');
    }
    if (!draft.headerText?.trim()) {
      throw new AccountingError('Description / Header Narration is mandatory before posting.');
    }

    const fiscalPeriod = this.validatePostingDateAndPeriod(draft.postingDate, draft.documentDate);
    this.assertNoDuplicateReference(draft.documentType, draft.reference, draft.id);
    const validatedLines = this.validateAndBuildJournalLines(draft.lines, { requireNarration: true });
    this.assertExactBalanceInCents(validatedLines);
    const officialDocNumber = this.nextDocumentNumber();

    const prevDraftNo = draft.draftNumber || draft.documentNumber;
    draft.draftNumber = prevDraftNo;
    draft.documentNumber = officialDocNumber;
    draft.fiscalPeriod = fiscalPeriod;
    draft.status = 'Posted';
    draft.postedByRole = actorRole;
    draft.createdAt = new Date().toISOString();
    draft.lines = validatedLines;

    const totalAmount = round2(validatedLines.reduce((s, l) => s + l.debit, 0));
    this.addAuditEvent({
      module: 'GL',
      postingDate: draft.postingDate,
      transactionType: `${draft.documentType} · GL Journal`,
      action: 'GL Draft Posted',
      documentNumber: officialDocNumber,
      documentId: draft.id,
      referenceNumber: draft.reference,
      postingStatus: 'Posted',
      actorRole,
      amount: totalAmount,
      summary: `Promoted ${prevDraftNo} to Posted GL Doc ${officialDocNumber}: ${draft.headerText}`,
    });

    this.persistDatabase();
    return draft;
  }

  public deleteDraftJournal(docId: string, actorRole: UserRole): void {
    const idx = this.db.journalEntries.findIndex((d) => d.id === docId || d.documentNumber === docId);
    if (idx === -1) {
      throw new AccountingError('Draft journal document not found.', 404);
    }
    const target = this.db.journalEntries[idx];
    if (target.status !== 'Draft') {
      throw new AccountingError(
        `Cannot delete ${target.status} Document ${target.documentNumber}. Posted documents must remain in the immutable ledger.`
      );
    }

    this.db.journalEntries.splice(idx, 1);
    this.addAuditEvent({
      module: 'GL',
      postingDate: target.postingDate,
      transactionType: 'SA · GL Draft',
      action: 'GL Draft Discarded',
      documentNumber: target.documentNumber,
      referenceNumber: target.reference,
      postingStatus: 'Rejected',
      actorRole,
      summary: `Discarded unposted draft ${target.documentNumber}: ${target.headerText}`,
    });
    this.persistDatabase();
  }

  public reverseJournalDocument(docId: string, actorRole: UserRole, reason?: string): JournalDocument {
    const original = this.db.journalEntries.find((d) => d.id === docId || d.documentNumber === docId);
    if (!original) {
      throw new AccountingError('Journal document not found.', 404);
    }
    if (original.status === 'Draft') {
      throw new AccountingError(`Draft ${original.documentNumber} has not been posted yet and does not require reversal.`);
    }
    if (original.status === 'Reversed') {
      throw new AccountingError(`Document ${original.documentNumber} has already been reversed.`);
    }
    if (original.documentType === 'OB') {
      throw new AccountingError('Opening Balance (OB) carryforward documents cannot be reversed.');
    }
    if (original.documentType === 'RE') {
      throw new AccountingError('Reversal documents (RE) cannot be reversed again.');
    }

    // Subledger reconciliation integrity checks before reversal
    if (original.documentType === 'KR' && original.subledgerRefId) {
      const inv = this.db.apInvoices.find((i) => i.id === original.subledgerRefId);
      if (inv && inv.paidAmount > 0.01) {
        throw new AccountingError(
          `Cannot reverse Vendor Invoice ${inv.invoiceNumber} because ₹${inv.paidAmount.toFixed(2)} in clearing payments exist. Reverse the payment document(s) first.`
        );
      }
    }
    if (original.documentType === 'DR' && original.subledgerRefId) {
      const inv = this.db.arInvoices.find((i) => i.id === original.subledgerRefId);
      if (inv && inv.receivedAmount > 0.01) {
        throw new AccountingError(
          `Cannot reverse Customer Invoice ${inv.invoiceNumber} because ₹${inv.receivedAmount.toFixed(2)} in receipts exist. Reverse the receipt document(s) first.`
        );
      }
    }

    const postingDate = todayISO();
    const reversedLines = original.lines.map((l) => ({
      accountCode: l.accountCode,
      debit: l.credit,
      credit: l.debit,
      costCentreId: l.costCentreId,
      description: `Reversal of ${original.documentNumber}: ${l.description}`,
    }));

    const reversalDoc = this.postInternalJournal({
      documentType: 'RE',
      postingDate,
      reference: `REV-${original.documentNumber}`,
      headerText: reason?.trim()
        ? `Reversal of ${original.documentNumber} (${reason.trim()})`
        : `Reversal of Document ${original.documentNumber}`,
      postedByRole: actorRole,
      subledgerModule: original.subledgerModule || 'GL',
      subledgerRefId: original.subledgerRefId,
      lines: reversedLines,
    });

    reversalDoc.reversesDoc = original.documentNumber;
    original.status = 'Reversed';
    original.reversedByDoc = reversalDoc.documentNumber;

    // Synchronize AP/AR subledger balances if a clearing or unpaid invoice doc was reversed
    if (original.documentType === 'KZ' && original.subledgerRefId) {
      const inv = this.db.apInvoices.find((i) => i.id === original.subledgerRefId);
      if (inv) {
        const reversedAmt = round2(original.lines.reduce((s, l) => s + l.debit, 0));
        inv.paidAmount = Math.max(0, round2(inv.paidAmount - reversedAmt));
        inv.clearingDocuments = inv.clearingDocuments.filter((d) => d !== original.documentNumber);
      }
    } else if (original.documentType === 'DZ' && original.subledgerRefId) {
      const inv = this.db.arInvoices.find((i) => i.id === original.subledgerRefId);
      if (inv) {
        const reversedAmt = round2(original.lines.reduce((s, l) => s + l.debit, 0));
        inv.receivedAmount = Math.max(0, round2(inv.receivedAmount - reversedAmt));
        inv.clearingDocuments = inv.clearingDocuments.filter((d) => d !== original.documentNumber);
      }
    } else if (original.documentType === 'KR' && original.subledgerRefId) {
      this.db.apInvoices = this.db.apInvoices.filter((i) => i.id !== original.subledgerRefId);
    } else if (original.documentType === 'DR' && original.subledgerRefId) {
      this.db.arInvoices = this.db.arInvoices.filter((i) => i.id !== original.subledgerRefId);
    }

    for (const ev of this.db.auditTrail) {
      if (ev.documentNumber === original.documentNumber && ev.postingStatus === 'Posted') {
        ev.postingStatus = 'Reversed';
      }
    }

    const totalAmount = round2(reversalDoc.lines.reduce((s, l) => s + l.debit, 0));
    this.addAuditEvent({
      module: original.subledgerModule || 'GL',
      postingDate,
      transactionType: 'RE · Reversal',
      action: 'GL Document Reversed',
      documentNumber: reversalDoc.documentNumber,
      documentId: reversalDoc.id,
      referenceNumber: reversalDoc.reference,
      postingStatus: 'Posted',
      actorRole,
      amount: totalAmount,
      summary: `Reversed Doc ${original.documentNumber} (${original.reference}) via ${reversalDoc.documentNumber}${reason?.trim() ? ` — ${reason.trim()}` : ''}`,
    });

    this.persistDatabase();
    return reversalDoc;
  }

  private resolveSupplyType(counterpartyGstin: string, requested?: SupplyType): SupplyType {
    if (requested === 'INTRA_STATE' || requested === 'INTER_STATE') {
      return requested;
    }
    const companyState = (this.db.settings.gstin || '27').slice(0, 2);
    const partyState = (counterpartyGstin || '').trim().slice(0, 2);
    return partyState && partyState === companyState ? 'INTRA_STATE' : 'INTER_STATE';
  }

  public createAPInvoice(input: {
    vendorId: string;
    invoiceNumber: string;
    invoiceDate: string;
    dueDate: string;
    expenseAccountCode: string;
    costCentreId?: string;
    baseAmount: number;
    gstRatePct?: number;
    supplyType?: SupplyType;
    description: string;
    actorRole: UserRole;
  }): APInvoice {
    const vendor = this.db.vendors.find((v) => v.id === input.vendorId);
    if (!vendor) throw new AccountingError('Selected Vendor does not exist.');
    if (!vendor.isActive) {
      throw new AccountingError(
        `Vendor ${vendor.id} (${vendor.name}) is Inactive. Activate the vendor before posting invoices.`
      );
    }
    if (!input.invoiceNumber?.trim()) throw new AccountingError('Vendor Invoice Number is required.');
    if (!input.description?.trim()) throw new AccountingError('Invoice Description is required.');
    if (!this.isValidCalendarDate(input.invoiceDate) || !this.isValidCalendarDate(input.dueDate)) {
      throw new AccountingError('Vendor Invoice Date and Due Date must be valid calendar dates.');
    }
    if (input.dueDate < input.invoiceDate) {
      throw new AccountingError('Vendor Invoice Due Date cannot be earlier than the Invoice Date.');
    }
    if (
      this.db.apInvoices.some(
        (inv) =>
          inv.vendorId === vendor.id &&
          inv.invoiceNumber.trim().toLowerCase() === input.invoiceNumber.trim().toLowerCase()
      )
    ) {
      throw new AccountingError(
        `Duplicate AP Invoice: Invoice ${input.invoiceNumber.trim()} already exists for ${vendor.name}.`
      );
    }

    const debitAcc = this.db.accounts.find((a) => a.code === input.expenseAccountCode);
    if (!debitAcc) {
      throw new AccountingError(`GL Account ${input.expenseAccountCode} does not exist.`);
    }
    if (!debitAcc.isActive) {
      throw new AccountingError(`Posting blocked: GL Account ${debitAcc.code} (${debitAcc.name}) is Inactive.`);
    }
    if (
      debitAcc.type !== 'Expenses' &&
      !(debitAcc.type === 'Assets' && !debitAcc.isControlAccount && debitAcc.category !== 'Cash & Bank')
    ) {
      throw new AccountingError(
        `Vendor invoices must debit an Expense or non-cash Asset account (selected: ${debitAcc.code} · ${debitAcc.type}).`
      );
    }

    const baseAmount = round2(Number(input.baseAmount));
    if (!Number.isFinite(baseAmount) || baseAmount <= 0) {
      throw new AccountingError('Invoice base amount must be greater than zero.');
    }

    const gstRate = Number.isFinite(input.gstRatePct) ? Number(input.gstRatePct) : 18;
    if (gstRate < 0) {
      throw new AccountingError('Tax rate cannot be negative.');
    }
    const supplyType = this.resolveSupplyType(vendor.gstin, input.supplyType);
    const gstAmount = round2((baseAmount * gstRate) / 100);
    const cgstAmount = supplyType === 'INTRA_STATE' && gstAmount > 0 ? round2(gstAmount / 2) : 0;
    const sgstAmount = supplyType === 'INTRA_STATE' && gstAmount > 0 ? round2(gstAmount - cgstAmount) : 0;
    const igstAmount = supplyType === 'INTER_STATE' && gstAmount > 0 ? gstAmount : 0;
    const totalAmount = round2(baseAmount + gstAmount);

    const apId = `AP-${Date.now().toString().slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`;
    const lines: Omit<JournalLine, 'lineNumber' | 'accountName'>[] = [
      {
        accountCode: input.expenseAccountCode,
        debit: baseAmount,
        credit: 0,
        costCentreId: input.costCentreId || undefined,
        description: `${vendor.name}: ${input.description.trim()}`,
      },
    ];

    if (gstAmount > 0) {
      if (supplyType === 'INTRA_STATE') {
        const halfRate = round2(gstRate / 2);
        lines.push({
          accountCode: '140110',
          debit: cgstAmount,
          credit: 0,
          description: `Input CGST @ ${halfRate}% on ${input.invoiceNumber.trim()} (Intra-State)`,
        });
        lines.push({
          accountCode: '140120',
          debit: sgstAmount,
          credit: 0,
          description: `Input SGST @ ${halfRate}% on ${input.invoiceNumber.trim()} (Intra-State)`,
        });
      } else {
        lines.push({
          accountCode: '140130',
          debit: igstAmount,
          credit: 0,
          description: `Input IGST @ ${gstRate}% on ${input.invoiceNumber.trim()} (Inter-State)`,
        });
      }
    }

    lines.push({
      accountCode: vendor.reconciliationAccount,
      debit: 0,
      credit: totalAmount,
      description: `AP Control - ${vendor.name} (${input.invoiceNumber.trim()})`,
    });

    const glDoc = this.postInternalJournal({
      documentType: 'KR',
      postingDate: input.invoiceDate,
      documentDate: input.invoiceDate,
      reference: input.invoiceNumber.trim(),
      headerText: `Vendor Invoice: ${vendor.name}`,
      postedByRole: input.actorRole,
      subledgerModule: 'AP',
      subledgerRefId: apId,
      lines,
    });

    const invoice: APInvoice = {
      id: apId,
      invoiceNumber: input.invoiceNumber.trim(),
      vendorId: vendor.id,
      vendorName: vendor.name,
      invoiceDate: input.invoiceDate,
      dueDate: input.dueDate,
      expenseAccountCode: input.expenseAccountCode,
      costCentreId: input.costCentreId || undefined,
      baseAmount,
      gstAmount,
      supplyType,
      gstRatePct: gstRate,
      cgstAmount,
      sgstAmount,
      igstAmount,
      totalAmount,
      paidAmount: 0,
      glDocumentNumber: glDoc.documentNumber,
      clearingDocuments: [],
      description: input.description.trim(),
    };

    this.db.apInvoices.unshift(invoice);

    this.addAuditEvent({
      module: 'AP',
      postingDate: glDoc.postingDate,
      transactionType: 'KR · Vendor Invoice',
      action: 'Vendor Invoice Posted',
      documentNumber: glDoc.documentNumber,
      documentId: glDoc.id,
      referenceNumber: invoice.invoiceNumber,
      postingStatus: 'Posted',
      actorRole: input.actorRole,
      amount: totalAmount,
      summary: `${invoice.invoiceNumber} from ${vendor.name} (Dr ${debitAcc.code}${
        gstAmount > 0
          ? supplyType === 'INTRA_STATE'
            ? ' + CGST/SGST'
            : ' + IGST'
          : ''
      } / Cr ${vendor.reconciliationAccount})`,
    });

    this.persistDatabase();
    return invoice;
  }

  public payAPInvoice(input: {
    invoiceId: string;
    paymentAmount: number;
    paymentDate: string;
    bankAccountCode: string;
    paymentRef: string;
    actorRole: UserRole;
  }): { invoice: APInvoice; glDocument: JournalDocument } {
    const invoice = this.db.apInvoices.find((i) => i.id === input.invoiceId);
    if (!invoice) throw new AccountingError('AP Invoice does not exist.', 404);

    if (!this.isValidCalendarDate(input.paymentDate)) {
      throw new AccountingError('Payment Date must be a valid calendar date.');
    }
    const cleanRef = input.paymentRef?.trim();
    if (!cleanRef) {
      throw new AccountingError('Payment Reference / UTR is mandatory.');
    }

    const bankAcc = this.db.accounts.find((a) => a.code === input.bankAccountCode);
    if (!bankAcc || !bankAcc.isActive || bankAcc.category !== 'Cash & Bank') {
      throw new AccountingError('Selected Bank Account must be an active Cash & Bank GL account.');
    }

    const remaining = round2(invoice.totalAmount - invoice.paidAmount);
    if (remaining <= 0) {
      throw new AccountingError(`Invoice ${invoice.invoiceNumber} is already fully paid.`);
    }

    const rawAmount = Number(input.paymentAmount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      throw new AccountingError('Payment amount must be greater than zero and cannot be negative.');
    }
    const paymentAmount = round2(rawAmount);
    if (paymentAmount > remaining) {
      throw new AccountingError(
        `Payment amount (₹${paymentAmount.toFixed(2)}) exceeds outstanding invoice balance of ₹${remaining.toFixed(2)}.`
      );
    }

    const glDoc = this.postInternalJournal({
      documentType: 'KZ',
      postingDate: input.paymentDate,
      documentDate: input.paymentDate,
      reference: cleanRef,
      headerText: `Vendor Payment: ${invoice.vendorName} (${invoice.invoiceNumber})`,
      postedByRole: input.actorRole,
      subledgerModule: 'AP',
      subledgerRefId: invoice.id,
      lines: [
        {
          accountCode: '210000',
          debit: paymentAmount,
          credit: 0,
          description: `Clearing AP Invoice ${invoice.invoiceNumber}`,
        },
        {
          accountCode: bankAcc.code,
          debit: 0,
          credit: paymentAmount,
          description: `Bank Outflow (${bankAcc.name}) to ${invoice.vendorName}`,
        },
      ],
    });

    invoice.paidAmount = round2(invoice.paidAmount + paymentAmount);
    invoice.clearingDocuments.push(glDoc.documentNumber);

    this.addAuditEvent({
      module: 'AP',
      postingDate: glDoc.postingDate,
      transactionType: 'KZ · Vendor Payment',
      action: invoice.paidAmount >= invoice.totalAmount ? 'Vendor Invoice Cleared' : 'Vendor Partial Payment',
      documentNumber: glDoc.documentNumber,
      documentId: glDoc.id,
      referenceNumber: cleanRef,
      postingStatus: 'Posted',
      actorRole: input.actorRole,
      amount: paymentAmount,
      summary: `Paid ₹${paymentAmount.toFixed(2)} to ${invoice.vendorName} against ${invoice.invoiceNumber} (Ref: ${cleanRef})`,
    });

    this.persistDatabase();
    return { invoice, glDocument: glDoc };
  }

  public createVendor(
    input: {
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
    },
    actorRole: UserRole
  ): Vendor {
    const id = input.id?.trim() ? input.id.trim().toUpperCase() : `V-${this.db.nextVendorSeq}`;
    if (this.db.vendors.some((v) => v.id.toUpperCase() === id)) {
      throw new AccountingError(`Duplicate Vendor ID: Vendor ${id} already exists.`);
    }
    if (!input.name?.trim()) throw new AccountingError('Vendor Name is required.');
    if (!input.contactNumber?.trim()) throw new AccountingError('Contact Number is required.');
    if (!input.email?.trim()) throw new AccountingError('Vendor Email is required.');
    if (!input.address?.trim()) throw new AccountingError('Vendor Address is required.');
    if (!input.gstin?.trim()) throw new AccountingError('Vendor GSTIN is required.');

    const openingBalance = round2(Number(input.openingBalance ?? 0));
    if (!Number.isFinite(openingBalance) || openingBalance < 0) {
      throw new AccountingError('Vendor Opening Balance cannot be negative.');
    }
    const paymentTermsDays = Math.max(0, Math.round(Number(input.paymentTermsDays) || 30));
    const isActive = input.isActive ?? true;

    let obDocNumber: string | undefined;
    if (openingBalance > 0) {
      const obDoc = this.postInternalJournal({
        documentType: 'OB',
        postingDate: '2026-04-01',
        documentDate: '2026-04-01',
        reference: `OB-${id}`,
        headerText: `Vendor Opening Balance Carryforward: ${id} ${input.name.trim()}`,
        postedByRole: actorRole,
        subledgerModule: 'AP',
        subledgerRefId: id,
        lines: [
          {
            accountCode: '320000',
            debit: openingBalance,
            credit: 0,
            description: `Opening AP Offset for Vendor ${input.name.trim()}`,
          },
          {
            accountCode: '210000',
            debit: 0,
            credit: openingBalance,
            description: `Opening Balance Payable - ${input.name.trim()}`,
          },
        ],
      });
      obDocNumber = obDoc.documentNumber;

      this.db.apInvoices.unshift({
        id: `AP-OB-${id}`,
        invoiceNumber: `OB-${id}`,
        vendorId: id,
        vendorName: input.name.trim(),
        invoiceDate: '2026-04-01',
        dueDate: '2026-05-01',
        expenseAccountCode: '320000',
        baseAmount: openingBalance,
        gstAmount: 0,
        totalAmount: openingBalance,
        paidAmount: 0,
        glDocumentNumber: obDoc.documentNumber,
        clearingDocuments: [],
        description: `Opening Balance Carryforward (${id})`,
      });
    }

    if (!input.id?.trim()) {
      this.db.nextVendorSeq += 1;
    }

    const vendor: Vendor = {
      id,
      name: input.name.trim(),
      contactNumber: input.contactNumber.trim(),
      email: input.email.trim(),
      address: input.address.trim(),
      city: input.city?.trim() || input.address.trim().split(',').slice(-1)[0].trim() || 'India',
      gstin: input.gstin.trim().toUpperCase(),
      openingBalance,
      paymentTermsDays,
      reconciliationAccount: '210000',
      isActive,
    };

    this.db.vendors.push(vendor);

    this.addAuditEvent({
      module: 'AP',
      postingDate: todayISO(),
      transactionType: 'AP · Vendor Master',
      action: 'Vendor Created',
      documentNumber: obDocNumber || vendor.id,
      referenceNumber: vendor.id,
      postingStatus: obDocNumber ? 'Posted' : 'Master Updated',
      actorRole,
      amount: openingBalance > 0 ? openingBalance : undefined,
      summary: `Created Vendor ${vendor.id} – ${vendor.name} (GSTIN: ${vendor.gstin})`,
    });

    this.persistDatabase();
    return vendor;
  }

  public updateVendor(
    id: string,
    patch: Partial<Omit<Vendor, 'id' | 'openingBalance' | 'reconciliationAccount'>>,
    actorRole: UserRole
  ): Vendor {
    const vendor = this.db.vendors.find((v) => v.id === id);
    if (!vendor) {
      throw new AccountingError(`Vendor ${id} not found.`, 404);
    }

    if (patch.name !== undefined) {
      if (!patch.name.trim()) throw new AccountingError('Vendor Name cannot be empty.');
      vendor.name = patch.name.trim();
      for (const inv of this.db.apInvoices) {
        if (inv.vendorId === vendor.id) inv.vendorName = vendor.name;
      }
    }
    if (patch.contactNumber !== undefined) {
      if (!patch.contactNumber.trim()) throw new AccountingError('Contact Number cannot be empty.');
      vendor.contactNumber = patch.contactNumber.trim();
    }
    if (patch.email !== undefined) {
      if (!patch.email.trim()) throw new AccountingError('Email cannot be empty.');
      vendor.email = patch.email.trim();
    }
    if (patch.address !== undefined) {
      if (!patch.address.trim()) throw new AccountingError('Address cannot be empty.');
      vendor.address = patch.address.trim();
    }
    if (patch.city !== undefined) {
      vendor.city = patch.city.trim() || vendor.city;
    }
    if (patch.gstin !== undefined) {
      if (!patch.gstin.trim()) throw new AccountingError('GSTIN cannot be empty.');
      vendor.gstin = patch.gstin.trim().toUpperCase();
    }
    if (patch.paymentTermsDays !== undefined) {
      vendor.paymentTermsDays = Math.max(0, Math.round(Number(patch.paymentTermsDays) || 0));
    }

    const statusChanged = patch.isActive !== undefined && patch.isActive !== vendor.isActive;
    if (patch.isActive !== undefined) {
      vendor.isActive = patch.isActive;
    }

    this.addAuditEvent({
      module: 'AP',
      postingDate: todayISO(),
      transactionType: 'AP · Vendor Master',
      action: statusChanged
        ? vendor.isActive
          ? 'Vendor Activated'
          : 'Vendor Deactivated'
        : 'Vendor Updated',
      documentNumber: vendor.id,
      referenceNumber: vendor.id,
      postingStatus: 'Master Updated',
      actorRole,
      summary: `Updated Vendor ${vendor.id} – ${vendor.name} (Status: ${
        vendor.isActive ? 'Active' : 'Inactive'
      })`,
    });

    this.persistDatabase();
    return vendor;
  }

  public createARInvoice(input: {
    customerId: string;
    invoiceNumber: string;
    invoiceDate: string;
    dueDate: string;
    revenueAccountCode: string;
    costCentreId?: string;
    baseAmount: number;
    gstRatePct?: number;
    supplyType?: SupplyType;
    description: string;
    actorRole: UserRole;
  }): ARInvoice {
    const customer = this.db.customers.find((c) => c.id === input.customerId);
    if (!customer) throw new AccountingError('Selected Customer does not exist.');
    if (!customer.isActive) {
      throw new AccountingError(
        `Customer ${customer.id} (${customer.name}) is Inactive. Activate the customer before posting invoices.`
      );
    }
    if (!input.invoiceNumber?.trim()) throw new AccountingError('Customer Invoice Number is required.');
    if (!input.description?.trim()) throw new AccountingError('Invoice Description is required.');
    if (!this.isValidCalendarDate(input.invoiceDate) || !this.isValidCalendarDate(input.dueDate)) {
      throw new AccountingError('Customer Invoice Date and Due Date must be valid calendar dates.');
    }
    if (input.dueDate < input.invoiceDate) {
      throw new AccountingError('Customer Invoice Due Date cannot be earlier than the Invoice Date.');
    }
    if (
      this.db.arInvoices.some(
        (inv) => inv.invoiceNumber.trim().toLowerCase() === input.invoiceNumber.trim().toLowerCase()
      )
    ) {
      throw new AccountingError(
        `Duplicate AR Invoice: Invoice ${input.invoiceNumber.trim()} has already been billed.`
      );
    }

    const revAcc = this.db.accounts.find((a) => a.code === input.revenueAccountCode);
    if (!revAcc) {
      throw new AccountingError(`GL Account ${input.revenueAccountCode} does not exist.`);
    }
    if (!revAcc.isActive) {
      throw new AccountingError(`Posting blocked: GL Account ${revAcc.code} (${revAcc.name}) is Inactive.`);
    }
    if (revAcc.type !== 'Revenue') {
      throw new AccountingError(
        `Customer invoices must credit an active Revenue account (selected: ${revAcc.code} · ${revAcc.type}).`
      );
    }

    const baseAmount = round2(Number(input.baseAmount));
    if (!Number.isFinite(baseAmount) || baseAmount <= 0) {
      throw new AccountingError('Invoice base amount must be greater than zero.');
    }

    const gstRate = Number.isFinite(input.gstRatePct) ? Number(input.gstRatePct) : 18;
    if (gstRate < 0) {
      throw new AccountingError('Tax rate cannot be negative.');
    }
    const supplyType = this.resolveSupplyType(customer.gstin, input.supplyType);
    const gstAmount = round2((baseAmount * gstRate) / 100);
    const cgstAmount = supplyType === 'INTRA_STATE' && gstAmount > 0 ? round2(gstAmount / 2) : 0;
    const sgstAmount = supplyType === 'INTRA_STATE' && gstAmount > 0 ? round2(gstAmount - cgstAmount) : 0;
    const igstAmount = supplyType === 'INTER_STATE' && gstAmount > 0 ? gstAmount : 0;
    const totalAmount = round2(baseAmount + gstAmount);

    const arId = `AR-${Date.now().toString().slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`;
    const lines: Omit<JournalLine, 'lineNumber' | 'accountName'>[] = [
      {
        accountCode: customer.reconciliationAccount,
        debit: totalAmount,
        credit: 0,
        description: `AR Control - ${customer.name} (${input.invoiceNumber.trim()})`,
      },
      {
        accountCode: input.revenueAccountCode,
        debit: 0,
        credit: baseAmount,
        costCentreId: input.costCentreId || undefined,
        description: `${customer.name}: ${input.description.trim()}`,
      },
    ];

    if (gstAmount > 0) {
      if (supplyType === 'INTRA_STATE') {
        const halfRate = round2(gstRate / 2);
        lines.push({
          accountCode: '220110',
          debit: 0,
          credit: cgstAmount,
          description: `Output CGST @ ${halfRate}% on ${input.invoiceNumber.trim()} (Intra-State)`,
        });
        lines.push({
          accountCode: '220120',
          debit: 0,
          credit: sgstAmount,
          description: `Output SGST @ ${halfRate}% on ${input.invoiceNumber.trim()} (Intra-State)`,
        });
      } else {
        lines.push({
          accountCode: '220130',
          debit: 0,
          credit: igstAmount,
          description: `Output IGST @ ${gstRate}% on ${input.invoiceNumber.trim()} (Inter-State)`,
        });
      }
    }

    const glDoc = this.postInternalJournal({
      documentType: 'DR',
      postingDate: input.invoiceDate,
      documentDate: input.invoiceDate,
      reference: input.invoiceNumber.trim(),
      headerText: `Customer Invoice: ${customer.name}`,
      postedByRole: input.actorRole,
      subledgerModule: 'AR',
      subledgerRefId: arId,
      lines,
    });

    const invoice: ARInvoice = {
      id: arId,
      invoiceNumber: input.invoiceNumber.trim(),
      customerId: customer.id,
      customerName: customer.name,
      invoiceDate: input.invoiceDate,
      dueDate: input.dueDate,
      revenueAccountCode: input.revenueAccountCode,
      costCentreId: input.costCentreId || undefined,
      baseAmount,
      gstAmount,
      supplyType,
      gstRatePct: gstRate,
      cgstAmount,
      sgstAmount,
      igstAmount,
      totalAmount,
      receivedAmount: 0,
      glDocumentNumber: glDoc.documentNumber,
      clearingDocuments: [],
      description: input.description.trim(),
    };

    this.db.arInvoices.unshift(invoice);

    this.addAuditEvent({
      module: 'AR',
      postingDate: glDoc.postingDate,
      transactionType: 'DR · Customer Invoice',
      action: 'Customer Invoice Posted',
      documentNumber: glDoc.documentNumber,
      documentId: glDoc.id,
      referenceNumber: invoice.invoiceNumber,
      postingStatus: 'Posted',
      actorRole: input.actorRole,
      amount: totalAmount,
      summary: `${invoice.invoiceNumber} billed to ${customer.name} (Dr ${customer.reconciliationAccount} / Cr ${revAcc.code}${
        gstAmount > 0
          ? supplyType === 'INTRA_STATE'
            ? ' + CGST/SGST'
            : ' + IGST'
          : ''
      })`,
    });

    this.persistDatabase();
    return invoice;
  }

  public receiveARPayment(input: {
    invoiceId: string;
    receiptAmount: number;
    receiptDate: string;
    bankAccountCode: string;
    receiptRef: string;
    actorRole: UserRole;
  }): { invoice: ARInvoice; glDocument: JournalDocument } {
    const invoice = this.db.arInvoices.find((i) => i.id === input.invoiceId);
    if (!invoice) throw new AccountingError('AR Invoice does not exist.', 404);

    if (!this.isValidCalendarDate(input.receiptDate)) {
      throw new AccountingError('Receipt Date must be a valid calendar date.');
    }
    const cleanRef = input.receiptRef?.trim();
    if (!cleanRef) {
      throw new AccountingError('Receipt Reference / NEFT UTR is mandatory.');
    }

    const bankAcc = this.db.accounts.find((a) => a.code === input.bankAccountCode);
    if (!bankAcc || !bankAcc.isActive || bankAcc.category !== 'Cash & Bank') {
      throw new AccountingError('Selected Bank Account must be an active Cash & Bank GL account.');
    }

    const remaining = round2(invoice.totalAmount - invoice.receivedAmount);
    if (remaining <= 0) {
      throw new AccountingError(`Invoice ${invoice.invoiceNumber} is already fully collected.`);
    }

    const rawAmount = Number(input.receiptAmount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      throw new AccountingError('Receipt amount must be greater than zero and cannot be negative.');
    }
    const receiptAmount = round2(rawAmount);
    if (receiptAmount > remaining) {
      throw new AccountingError(
        `Receipt amount (₹${receiptAmount.toFixed(2)}) exceeds outstanding invoice balance of ₹${remaining.toFixed(2)}.`
      );
    }

    const glDoc = this.postInternalJournal({
      documentType: 'DZ',
      postingDate: input.receiptDate,
      documentDate: input.receiptDate,
      reference: cleanRef,
      headerText: `Customer Receipt: ${invoice.customerName} (${invoice.invoiceNumber})`,
      postedByRole: input.actorRole,
      subledgerModule: 'AR',
      subledgerRefId: invoice.id,
      lines: [
        {
          accountCode: bankAcc.code,
          debit: receiptAmount,
          credit: 0,
          description: `Bank Receipt (${bankAcc.name}) from ${invoice.customerName}`,
        },
        {
          accountCode: '120000',
          debit: 0,
          credit: receiptAmount,
          description: `Clearing AR Invoice ${invoice.invoiceNumber}`,
        },
      ],
    });

    invoice.receivedAmount = round2(invoice.receivedAmount + receiptAmount);
    invoice.clearingDocuments.push(glDoc.documentNumber);

    this.addAuditEvent({
      module: 'AR',
      postingDate: glDoc.postingDate,
      transactionType: 'DZ · Customer Receipt',
      action: invoice.receivedAmount >= invoice.totalAmount ? 'Customer Invoice Cleared' : 'Customer Partial Receipt',
      documentNumber: glDoc.documentNumber,
      documentId: glDoc.id,
      referenceNumber: cleanRef,
      postingStatus: 'Posted',
      actorRole: input.actorRole,
      amount: receiptAmount,
      summary: `Received ₹${receiptAmount.toFixed(2)} from ${invoice.customerName} against ${invoice.invoiceNumber} (Ref: ${cleanRef})`,
    });

    this.persistDatabase();
    return { invoice, glDocument: glDoc };
  }

  public createCustomer(
    input: {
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
    },
    actorRole: UserRole
  ): Customer {
    const id = input.id?.trim() ? input.id.trim().toUpperCase() : `C-${this.db.nextCustomerSeq}`;
    if (this.db.customers.some((c) => c.id.toUpperCase() === id)) {
      throw new AccountingError(`Duplicate Customer ID: Customer ${id} already exists.`);
    }
    if (!input.name?.trim()) throw new AccountingError('Customer Name is required.');
    if (!input.contactNumber?.trim()) throw new AccountingError('Contact Number is required.');
    if (!input.email?.trim()) throw new AccountingError('Customer Email is required.');
    if (!input.address?.trim()) throw new AccountingError('Customer Address is required.');
    if (!input.gstin?.trim()) throw new AccountingError('Customer GSTIN is required.');

    const openingBalance = round2(Number(input.openingBalance ?? 0));
    if (!Number.isFinite(openingBalance) || openingBalance < 0) {
      throw new AccountingError('Customer Opening Balance cannot be negative.');
    }

    const creditLimit = round2(Number(input.creditLimit ?? 0));
    if (!Number.isFinite(creditLimit) || creditLimit < 0) {
      throw new AccountingError('Credit Limit cannot be negative.');
    }

    const paymentTermsDays = Math.max(0, Math.round(Number(input.paymentTermsDays) || 30));
    const isActive = input.isActive ?? true;

    let obDocNumber: string | undefined;
    if (openingBalance > 0) {
      const obDoc = this.postInternalJournal({
        documentType: 'OB',
        postingDate: '2026-04-01',
        documentDate: '2026-04-01',
        reference: `OB-${id}`,
        headerText: `Customer Opening Balance Carryforward: ${id} ${input.name.trim()}`,
        postedByRole: actorRole,
        subledgerModule: 'AR',
        subledgerRefId: id,
        lines: [
          {
            accountCode: '120000',
            debit: openingBalance,
            credit: 0,
            description: `Opening Balance Receivable - ${input.name.trim()}`,
          },
          {
            accountCode: '320000',
            debit: 0,
            credit: openingBalance,
            description: `Opening AR Offset for Customer ${input.name.trim()}`,
          },
        ],
      });
      obDocNumber = obDoc.documentNumber;

      this.db.arInvoices.unshift({
        id: `AR-OB-${id}`,
        invoiceNumber: `OB-${id}`,
        customerId: id,
        customerName: input.name.trim(),
        invoiceDate: '2026-04-01',
        dueDate: '2026-05-01',
        revenueAccountCode: '320000',
        baseAmount: openingBalance,
        gstAmount: 0,
        totalAmount: openingBalance,
        receivedAmount: 0,
        glDocumentNumber: obDoc.documentNumber,
        clearingDocuments: [],
        description: `Opening Balance Carryforward (${id})`,
      });
    }

    if (!input.id?.trim()) {
      this.db.nextCustomerSeq += 1;
    }

    const customer: Customer = {
      id,
      name: input.name.trim(),
      contactNumber: input.contactNumber.trim(),
      email: input.email.trim(),
      address: input.address.trim(),
      city: input.city?.trim() || input.address.trim().split(',').slice(-1)[0].trim() || 'India',
      gstin: input.gstin.trim().toUpperCase(),
      openingBalance,
      creditLimit,
      paymentTermsDays,
      reconciliationAccount: '120000',
      isActive,
    };

    this.db.customers.push(customer);

    this.addAuditEvent({
      module: 'AR',
      postingDate: todayISO(),
      transactionType: 'AR · Customer Master',
      action: 'Customer Created',
      documentNumber: obDocNumber || customer.id,
      referenceNumber: customer.id,
      postingStatus: obDocNumber ? 'Posted' : 'Master Updated',
      actorRole,
      amount: openingBalance > 0 ? openingBalance : undefined,
      summary: `Created Customer ${customer.id} – ${customer.name} (GSTIN: ${customer.gstin})`,
    });

    this.persistDatabase();
    return customer;
  }

  public updateCustomer(
    id: string,
    patch: Partial<Omit<Customer, 'id' | 'openingBalance' | 'reconciliationAccount'>>,
    actorRole: UserRole
  ): Customer {
    const customer = this.db.customers.find((c) => c.id === id);
    if (!customer) {
      throw new AccountingError(`Customer ${id} not found.`, 404);
    }

    if (patch.name !== undefined) {
      if (!patch.name.trim()) throw new AccountingError('Customer Name cannot be empty.');
      customer.name = patch.name.trim();
      for (const inv of this.db.arInvoices) {
        if (inv.customerId === customer.id) inv.customerName = customer.name;
      }
    }
    if (patch.contactNumber !== undefined) {
      if (!patch.contactNumber.trim()) throw new AccountingError('Contact Number cannot be empty.');
      customer.contactNumber = patch.contactNumber.trim();
    }
    if (patch.email !== undefined) {
      if (!patch.email.trim()) throw new AccountingError('Email cannot be empty.');
      customer.email = patch.email.trim();
    }
    if (patch.address !== undefined) {
      if (!patch.address.trim()) throw new AccountingError('Address cannot be empty.');
      customer.address = patch.address.trim();
    }
    if (patch.city !== undefined) {
      customer.city = patch.city.trim() || customer.city;
    }
    if (patch.gstin !== undefined) {
      if (!patch.gstin.trim()) throw new AccountingError('GSTIN cannot be empty.');
      customer.gstin = patch.gstin.trim().toUpperCase();
    }
    if (patch.creditLimit !== undefined) {
      const nextLimit = round2(Number(patch.creditLimit));
      if (!Number.isFinite(nextLimit) || nextLimit < 0) {
        throw new AccountingError('Credit Limit cannot be negative.');
      }
      customer.creditLimit = nextLimit;
    }
    if (patch.paymentTermsDays !== undefined) {
      customer.paymentTermsDays = Math.max(0, Math.round(Number(patch.paymentTermsDays) || 0));
    }

    const statusChanged = patch.isActive !== undefined && patch.isActive !== customer.isActive;
    if (patch.isActive !== undefined) {
      customer.isActive = patch.isActive;
    }

    this.addAuditEvent({
      module: 'AR',
      postingDate: todayISO(),
      transactionType: 'AR · Customer Master',
      action: statusChanged
        ? customer.isActive
          ? 'Customer Activated'
          : 'Customer Deactivated'
        : 'Customer Updated',
      documentNumber: customer.id,
      referenceNumber: customer.id,
      postingStatus: 'Master Updated',
      actorRole,
      summary: `Updated Customer ${customer.id} – ${customer.name} (Status: ${
        customer.isActive ? 'Active' : 'Inactive'
      })`,
    });

    this.persistDatabase();
    return customer;
  }

  public createGLAccount(input: GLAccount, actorRole: UserRole): GLAccount {
    const code = input.code.trim();
    if (!/^\d{6}$/.test(code)) {
      throw new AccountingError('Account Code must be a 6-digit numeric identifier (e.g., 530600).');
    }
    if (this.db.accounts.some((a) => a.code === code)) {
      throw new AccountingError(`Duplicate Account Code: GL Account ${code} already exists.`);
    }
    if (!input.name?.trim()) {
      throw new AccountingError('Account Name is required.');
    }

    const openingBalance = round2(Math.max(0, Number(input.openingBalance) || 0));
    const normalBalance =
      input.type === 'Assets' || input.type === 'Expenses' ? 'Debit' : 'Credit';

    const newAccount: GLAccount = {
      ...input,
      code,
      name: input.name.trim(),
      category: input.category.trim() || 'General',
      normalBalance,
      openingBalance,
      description: input.description?.trim() || '',
      isActive: input.isActive ?? true,
    };

    this.db.accounts.push(newAccount);
    this.db.accounts.sort((a, b) => a.code.localeCompare(b.code));

    // If user specified a non-zero Opening Balance on a new active account, post a balanced OB entry against Retained Earnings (320000)
    if (openingBalance > 0 && code !== '320000' && newAccount.isActive) {
      const isDebitNormal = normalBalance === 'Debit';
      this.postInternalJournal({
        documentType: 'OB',
        postingDate: '2026-04-01',
        documentDate: '2026-04-01',
        reference: `OB-${code}`,
        headerText: `Opening Balance Carryforward: ${code} ${newAccount.name}`,
        postedByRole: actorRole,
        subledgerModule: 'GL',
        lines: [
          {
            accountCode: code,
            debit: isDebitNormal ? openingBalance : 0,
            credit: isDebitNormal ? 0 : openingBalance,
            costCentreId: newAccount.requiresCostCentre ? 'CC-100' : undefined,
            description: `Opening Balance for ${newAccount.name}`,
          },
          {
            accountCode: '320000',
            debit: isDebitNormal ? 0 : openingBalance,
            credit: isDebitNormal ? openingBalance : 0,
            description: `Opening Balance Offset (Retained Earnings)`,
          },
        ],
      });
    }

    this.addAuditEvent({
      module: 'COA',
      postingDate: todayISO(),
      transactionType: 'COA · GL Account',
      action: 'GL Account Created',
      documentNumber: newAccount.code,
      referenceNumber: newAccount.code,
      postingStatus: 'Master Updated',
      actorRole,
      amount: openingBalance > 0 ? openingBalance : undefined,
      summary: `Added GL ${newAccount.code} - ${newAccount.name} (${newAccount.type})`,
    });

    this.persistDatabase();
    return newAccount;
  }

  public updateGLAccount(
    code: string,
    patch: Partial<Omit<GLAccount, 'code'>>,
    actorRole: UserRole
  ): GLAccount {
    const account = this.db.accounts.find((a) => a.code === code);
    if (!account) {
      throw new AccountingError(`GL Account ${code} not found.`, 404);
    }

    // Prevent deactivating reconciliation control accounts when open subledger balances exist
    if (patch.isActive === false && account.isControlAccount) {
      throw new AccountingError(
        `Control Account ${account.code} (${account.name}) cannot be deactivated because subledger reconciliation depends on it.`
      );
    }

    const prevOpening = account.openingBalance;
    const nextOpening =
      patch.openingBalance !== undefined
        ? round2(Math.max(0, Number(patch.openingBalance) || 0))
        : prevOpening;
    const nextIsActive = patch.isActive !== undefined ? patch.isActive : account.isActive;

    if (patch.name !== undefined && !patch.name.trim()) {
      throw new AccountingError('Account Name cannot be empty.');
    }

    const openingDelta = round2(nextOpening - prevOpening);
    if (Math.abs(openingDelta) >= 0.01 && account.code !== '320000') {
      if (!nextIsActive) {
        throw new AccountingError('Activate the account before adjusting its Opening Balance.');
      }
      const nextNormalBalance =
        patch.type !== undefined && account.code !== '150900'
          ? patch.type === 'Assets' || patch.type === 'Expenses'
            ? 'Debit'
            : 'Credit'
          : account.normalBalance;
      const isDebitNormal = nextNormalBalance === 'Debit';
      const absDelta = Math.abs(openingDelta);
      const debitAccount =
        (isDebitNormal && openingDelta > 0) || (!isDebitNormal && openingDelta < 0);
      const nextReqCC =
        patch.requiresCostCentre !== undefined
          ? patch.requiresCostCentre
          : account.requiresCostCentre;

      this.postInternalJournal({
        documentType: 'OB',
        postingDate: '2026-04-01',
        documentDate: '2026-04-01',
        reference: `OB-ADJ-${code}`,
        headerText: `Opening Balance Adjustment: ${code} ${patch.name?.trim() || account.name}`,
        postedByRole: actorRole,
        subledgerModule: 'GL',
        lines: [
          {
            accountCode: code,
            debit: debitAccount ? absDelta : 0,
            credit: debitAccount ? 0 : absDelta,
            costCentreId: nextReqCC ? 'CC-100' : undefined,
            description: `Opening Balance adjusted from ₹${prevOpening} to ₹${nextOpening}`,
          },
          {
            accountCode: '320000',
            debit: debitAccount ? 0 : absDelta,
            credit: debitAccount ? absDelta : 0,
            description: 'Opening Balance Adjustment Offset (Retained Earnings)',
          },
        ],
      });
      account.openingBalance = nextOpening;
    }

    if (patch.name !== undefined) {
      account.name = patch.name.trim();
    }
    if (patch.type !== undefined) {
      account.type = patch.type;
      if (account.code !== '150900') {
        account.normalBalance =
          patch.type === 'Assets' || patch.type === 'Expenses' ? 'Debit' : 'Credit';
      }
    }
    if (patch.category !== undefined) account.category = patch.category.trim() || account.category;
    if (patch.description !== undefined) account.description = patch.description.trim();
    if (patch.requiresCostCentre !== undefined) account.requiresCostCentre = patch.requiresCostCentre;

    const statusChanged = patch.isActive !== undefined && patch.isActive !== account.isActive;
    if (patch.isActive !== undefined) account.isActive = patch.isActive;

    this.addAuditEvent({
      module: 'COA',
      postingDate: todayISO(),
      transactionType: 'COA · GL Account',
      action: statusChanged
        ? account.isActive
          ? 'GL Account Activated'
          : 'GL Account Deactivated'
        : 'GL Account Updated',
      documentNumber: account.code,
      referenceNumber: account.code,
      postingStatus: 'Master Updated',
      actorRole,
      summary: `Updated GL ${account.code} - ${account.name} (Status: ${
        account.isActive ? 'Active' : 'Inactive'
      })`,
    });

    this.persistDatabase();
    return account;
  }

  public getAccountLedgerDetails(code: string): AccountLedgerDetail {
    const account = this.db.accounts.find((a) => a.code === code);
    if (!account) {
      throw new AccountingError(`GL Account ${code} not found.`, 404);
    }

    const movements: AccountLedgerDetail['movements'] = [];
    let periodDebit = 0;
    let periodCredit = 0;
    let totalDebit = 0;
    let totalCredit = 0;

    // Sort oldest to newest for ledger running view
    const docsAsc = [...this.db.journalEntries].sort((a, b) =>
      a.postingDate.localeCompare(b.postingDate)
    );

    for (const doc of docsAsc) {
      if (doc.status === 'Draft') continue;
      for (const line of doc.lines) {
        if (line.accountCode === code) {
          totalDebit = round2(totalDebit + line.debit);
          totalCredit = round2(totalCredit + line.credit);
          if (doc.documentType !== 'OB') {
            periodDebit = round2(periodDebit + line.debit);
            periodCredit = round2(periodCredit + line.credit);
          }
          movements.push({
            documentNumber: doc.documentNumber,
            documentType: doc.documentType,
            postingDate: doc.postingDate,
            reference: doc.reference,
            headerText: doc.headerText,
            costCentreId: line.costCentreId,
            description: line.description,
            debit: line.debit,
            credit: line.credit,
          });
        }
      }
    }

    const signed = round2(totalDebit - totalCredit);
    const closingBalance = account.normalBalance === 'Debit' ? signed : round2(-signed);

    return {
      account,
      openingBalance: account.openingBalance,
      periodDebit,
      periodCredit,
      closingBalance,
      movements: movements.reverse(),
    };
  }

  public upsertCostCentre(
    input: {
      id: string;
      name: string;
      department: string;
      manager: string;
      annualBudget: number;
      ytdBudget: number;
    },
    actorRole: UserRole
  ): CostCentre {
    const id = input.id.trim().toUpperCase();
    if (!id || !input.name?.trim()) {
      throw new AccountingError('Cost Centre ID and Name are required.');
    }
    if (!input.department?.trim()) {
      throw new AccountingError('Department is required for Cost Centre allocation.');
    }
    const annualBudget = round2(Number(input.annualBudget));
    const ytdBudget = round2(Number(input.ytdBudget));
    if (!Number.isFinite(annualBudget) || annualBudget < 0 || !Number.isFinite(ytdBudget) || ytdBudget < 0) {
      throw new AccountingError('Cost Centre budgets must be valid non-negative numbers.');
    }

    const existing = this.db.costCentres.find((c) => c.id === id);
    if (existing) {
      existing.name = input.name.trim();
      existing.department = input.department.trim();
      existing.manager = input.manager.trim() || existing.manager;
      existing.annualBudget = annualBudget;
      existing.ytdBudget = ytdBudget;

      this.addAuditEvent({
        module: 'CO',
        postingDate: todayISO(),
        transactionType: 'CO · Budget Master',
        action: 'Cost Centre Updated',
        documentNumber: existing.id,
        referenceNumber: existing.id,
        postingStatus: 'Master Updated',
        actorRole,
        amount: existing.ytdBudget,
        summary: `Updated ${existing.id} (${existing.name} · ${existing.department}) YTD Budget to ₹${existing.ytdBudget}`,
      });
      this.persistDatabase();
      return existing;
    }

    const created: CostCentre = {
      id,
      name: input.name.trim(),
      department: input.department.trim(),
      manager: input.manager.trim() || 'Unassigned',
      annualBudget,
      ytdBudget,
      isActive: true,
    };

    this.db.costCentres.push(created);
    this.addAuditEvent({
      module: 'CO',
      postingDate: todayISO(),
      transactionType: 'CO · Budget Master',
      action: 'Cost Centre Created',
      documentNumber: created.id,
      referenceNumber: created.id,
      postingStatus: 'Master Updated',
      actorRole,
      amount: created.annualBudget,
      summary: `Created Cost Centre ${created.id} - ${created.name} (${created.department})`,
    });

    this.persistDatabase();
    return created;
  }

  public recordCostCentreExpense(input: {
    date: string;
    costCentreId: string;
    expenseAccountCode: string;
    creditAccountCode: string;
    amount: number;
    reference: string;
    description: string;
    actorRole: UserRole;
  }): { expenseId: string; glDocument: JournalDocument } {
    if (!this.isValidCalendarDate(input.date)) {
      throw new AccountingError('Expense Date must be a valid calendar date.');
    }
    const cc = this.db.costCentres.find((c) => c.id === input.costCentreId);
    if (!cc || !cc.isActive) {
      throw new AccountingError('Selected Cost Centre does not exist or is inactive.');
    }
    const expAcc = this.db.accounts.find((a) => a.code === input.expenseAccountCode);
    if (!expAcc || !expAcc.isActive || expAcc.type !== 'Expenses') {
      throw new AccountingError('Expense Category must be an active Expenses GL account.');
    }
    const creditAcc = this.db.accounts.find((a) => a.code === input.creditAccountCode);
    if (
      !creditAcc ||
      !creditAcc.isActive ||
      (creditAcc.category !== 'Cash & Bank' &&
        creditAcc.code !== '220300' &&
        creditAcc.type !== 'Liabilities')
    ) {
      throw new AccountingError(
        'Credit / Settlement account must be an active Cash & Bank or Accrued Liability GL account.'
      );
    }

    const rawAmount = Number(input.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      throw new AccountingError('Expense amount must be greater than zero and cannot be negative.');
    }
    const amount = round2(rawAmount);

    const cleanRef = input.reference?.trim();
    if (!cleanRef) {
      throw new AccountingError('Reference Number is mandatory for Cost Centre expenses.');
    }
    const cleanDesc = input.description?.trim();
    if (!cleanDesc) {
      throw new AccountingError('Expense Description is mandatory.');
    }

    const expenseId = `EXP-${this.db.nextExpenseSeq}`;

    const glDoc = this.postInternalJournal({
      documentType: 'SA',
      postingDate: input.date,
      documentDate: input.date,
      reference: cleanRef,
      headerText: `CO Expense [${cc.department} · ${cc.id}]: ${cleanDesc}`,
      postedByRole: input.actorRole,
      subledgerModule: 'CO',
      subledgerRefId: expenseId,
      lines: [
        {
          accountCode: expAcc.code,
          debit: amount,
          credit: 0,
          costCentreId: cc.id,
          description: `${cc.department} (${cc.name}): ${cleanDesc}`,
        },
        {
          accountCode: creditAcc.code,
          debit: 0,
          credit: amount,
          description: `Settlement via ${creditAcc.name} (${cleanRef})`,
        },
      ],
    });

    this.db.nextExpenseSeq += 1;

    this.addAuditEvent({
      module: 'CO',
      postingDate: glDoc.postingDate,
      transactionType: 'CO · Cost Expense',
      action: 'Cost Centre Expense Posted',
      documentNumber: glDoc.documentNumber,
      documentId: glDoc.id,
      referenceNumber: cleanRef,
      postingStatus: 'Posted',
      actorRole: input.actorRole,
      amount,
      summary: `${expenseId} · ${cc.department} (${cc.id}) — ${expAcc.name}: ₹${amount.toFixed(2)} (Ref: ${cleanRef})`,
    });

    this.persistDatabase();
    return { expenseId, glDocument: glDoc };
  }

  public updateSettings(patch: Partial<CompanySettings>, actorRole: UserRole): CompanySettings {
    this.db.settings = {
      ...this.db.settings,
      ...patch,
      currency: 'INR',
      currencySymbol: '₹',
      dateFormat: 'DD-MM-YYYY',
      accountingBasis: 'Accrual',
      periods: patch.periods || this.db.settings.periods,
    };

    this.addAuditEvent({
      module: 'SETTINGS',
      postingDate: todayISO(),
      transactionType: 'IMG · Configuration',
      action: 'System Configuration Updated',
      referenceNumber: this.db.settings.companyCode,
      postingStatus: 'Configuration',
      actorRole,
      summary: `Updated settings for Company Code ${this.db.settings.companyCode}`,
    });

    this.persistDatabase();
    return this.db.settings;
  }

  public resetDemoData(actorRole: UserRole): void {
    this.db = createSeedDatabase();
    this.addAuditEvent({
      module: 'SETTINGS',
      postingDate: todayISO(),
      transactionType: 'IMG · System Reset',
      action: 'Demo Dataset Restored',
      referenceNumber: 'OR01-SEED-V6',
      postingStatus: 'Configuration',
      actorRole,
      summary: 'Restored Orane Enterprises (OR01) FY 2026-27 baseline dataset',
    });
    this.persistDatabase();
  }

  // ============================================================================
  // DATE-FILTERED DASHBOARD ANALYTICS ENGINE
  // ============================================================================

  public getDashboardAnalytics(fromDate: string, toDate: string): DashboardAnalytics {
    let safeFrom = this.isValidCalendarDate(fromDate) ? fromDate : '2026-04-01';
    let safeTo = this.isValidCalendarDate(toDate) ? toDate : '2027-03-31';
    if (safeFrom > safeTo) {
      const tmp = safeFrom;
      safeFrom = safeTo;
      safeTo = tmp;
    }

    const accountMap = new Map(this.db.accounts.map((a) => [a.code, a]));
    const ccMap = new Map(this.db.costCentres.map((c) => [c.id, c]));

    let totalRevenue = 0;
    let totalExpenses = 0;
    let directCosts = 0;

    // Position balances as of `safeTo`
    const debitAsOf = new Map<string, number>();
    const creditAsOf = new Map<string, number>();

    // Cash flow opening (before safeFrom) vs in-period [safeFrom, safeTo]
    let openingCash = 0;
    let totalInflow = 0;
    let totalOutflow = 0;

    // Department expense map in period
    const deptExpenseMap = new Map<string, { costCentreId: string; department: string; costCentreName: string; amount: number }>();

    // Determine whether to bucket by week (<= 45 days) or by month (> 45 days)
    const fromMs = new Date(`${safeFrom}T00:00:00Z`).getTime();
    const toMs = new Date(`${safeTo}T00:00:00Z`).getTime();
    const spanDays = Math.max(1, Math.round((toMs - fromMs) / 86400000) + 1);
    const useWeekly = spanDays <= 45;

    interface Bucket {
      bucketKey: string;
      label: string;
      revenue: number;
      expenses: number;
      directCosts: number;
      cashInflow: number;
      cashOutflow: number;
    }

    const buckets = new Map<string, Bucket>();

    if (useWeekly) {
      const weeksCount = Math.max(1, Math.min(7, Math.ceil(spanDays / 7)));
      for (let w = 0; w < weeksCount; w++) {
        const key = `W${w + 1}`;
        buckets.set(key, {
          bucketKey: key,
          label: `Wk ${w + 1}`,
          revenue: 0,
          expenses: 0,
          directCosts: 0,
          cashInflow: 0,
          cashOutflow: 0,
        });
      }
    } else {
      const start = new Date(`${safeFrom.slice(0, 7)}-01T00:00:00Z`);
      const end = new Date(`${safeTo.slice(0, 7)}-01T00:00:00Z`);
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const cursor = new Date(start);
      let safety = 0;
      while (cursor <= end && safety < 24) {
        const ym = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`;
        const label = `${monthNames[cursor.getUTCMonth()]} '${String(cursor.getUTCFullYear()).slice(2)}`;
        buckets.set(ym, {
          bucketKey: ym,
          label,
          revenue: 0,
          expenses: 0,
          directCosts: 0,
          cashInflow: 0,
          cashOutflow: 0,
        });
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
        safety++;
      }
    }

    const resolveBucket = (postingDate: string): Bucket | undefined => {
      if (useWeekly) {
        const dMs = new Date(`${postingDate}T00:00:00Z`).getTime();
        const dayOffset = Math.max(0, Math.floor((dMs - fromMs) / 86400000));
        const weekIdx = Math.min(buckets.size - 1, Math.floor(dayOffset / 7));
        return buckets.get(`W${weekIdx + 1}`);
      }
      return buckets.get(postingDate.slice(0, 7));
    };

    for (const doc of this.db.journalEntries) {
      if (doc.status === 'Draft') continue;
      const inRange = doc.postingDate >= safeFrom && doc.postingDate <= safeTo;
      const beforeRange = doc.postingDate < safeFrom;
      const asOfRange = doc.postingDate <= safeTo;
      const bucket = inRange && doc.documentType !== 'OB' ? resolveBucket(doc.postingDate) : undefined;

      for (const line of doc.lines) {
        const acc = accountMap.get(line.accountCode);
        if (!acc) continue;

        if (asOfRange) {
          debitAsOf.set(acc.code, round2((debitAsOf.get(acc.code) || 0) + line.debit));
          creditAsOf.set(acc.code, round2((creditAsOf.get(acc.code) || 0) + line.credit));
        }

        const isCashBank = acc.category === 'Cash & Bank';
        if (isCashBank && beforeRange) {
          openingCash = round2(openingCash + (line.debit - line.credit));
        }

        // Flow metrics exclude Opening Balances (OB)
        if (inRange && doc.documentType !== 'OB') {
          if (acc.type === 'Revenue') {
            const rev = round2(line.credit - line.debit);
            totalRevenue = round2(totalRevenue + rev);
            if (bucket) bucket.revenue = round2(bucket.revenue + rev);
          } else if (acc.type === 'Expenses') {
            const exp = round2(line.debit - line.credit);
            totalExpenses = round2(totalExpenses + exp);
            const isDirect = acc.category === 'Direct Cost' || acc.code === '510100';
            if (isDirect) {
              directCosts = round2(directCosts + exp);
            }
            if (bucket) {
              bucket.expenses = round2(bucket.expenses + exp);
              if (isDirect) bucket.directCosts = round2(bucket.directCosts + exp);
            }

            // Department Expense Distribution
            const cc = line.costCentreId ? ccMap.get(line.costCentreId) : undefined;
            const deptKey = cc ? cc.id : 'UNALLOCATED';
            const prev = deptExpenseMap.get(deptKey) || {
              costCentreId: deptKey,
              department: cc ? cc.department : 'Unallocated Corporate',
              costCentreName: cc ? cc.name : 'General Overhead',
              amount: 0,
            };
            prev.amount = round2(prev.amount + exp);
            deptExpenseMap.set(deptKey, prev);
          } else if (isCashBank) {
            totalInflow = round2(totalInflow + line.debit);
            totalOutflow = round2(totalOutflow + line.credit);
            if (bucket) {
              bucket.cashInflow = round2(bucket.cashInflow + line.debit);
              bucket.cashOutflow = round2(bucket.cashOutflow + line.credit);
            }
          }
        }
      }
    }

    const grossProfit = round2(totalRevenue - directCosts);
    const netProfit = round2(totalRevenue - totalExpenses);
    const profitMarginPct = totalRevenue > 0 ? round2((netProfit / totalRevenue) * 100) : 0;

    // Point-in-time Balance Sheet KPIs as of `safeTo`
    let cashAndBankBalance = 0;
    let accountsReceivable = 0;
    let accountsPayable = 0;
    let totalAssets = 0;
    let totalLiabilities = 0;

    for (const acc of this.db.accounts) {
      const signed = round2((debitAsOf.get(acc.code) || 0) - (creditAsOf.get(acc.code) || 0));
      if (acc.category === 'Cash & Bank') {
        cashAndBankBalance = round2(cashAndBankBalance + signed);
      }
      if (acc.code === '120000') accountsReceivable = signed;
      if (acc.code === '210000') accountsPayable = round2(-signed);
      if (acc.type === 'Assets') totalAssets = round2(totalAssets + signed);
      if (acc.type === 'Liabilities') totalLiabilities = round2(totalLiabilities + -signed);
    }

    // Subledger AP/AR in-period movements & overdue as of min(safeTo, today)
    const overdueRefDate = safeTo < todayISO() ? safeTo : todayISO();
    const overdueReceivables = round2(
      this.db.arInvoices
        .filter((i) => i.invoiceDate <= safeTo && i.receivedAmount < i.totalAmount && i.dueDate < overdueRefDate)
        .reduce((s, i) => s + (i.totalAmount - i.receivedAmount), 0)
    );
    const overduePayables = round2(
      this.db.apInvoices
        .filter((i) => i.invoiceDate <= safeTo && i.paidAmount < i.totalAmount && i.dueDate < overdueRefDate)
        .reduce((s, i) => s + (i.totalAmount - i.paidAmount), 0)
    );

    const arBilledInPeriod = round2(
      this.db.arInvoices
        .filter((i) => i.invoiceDate >= safeFrom && i.invoiceDate <= safeTo)
        .reduce((s, i) => s + i.totalAmount, 0)
    );
    const apBilledInPeriod = round2(
      this.db.apInvoices
        .filter((i) => i.invoiceDate >= safeFrom && i.invoiceDate <= safeTo)
        .reduce((s, i) => s + i.totalAmount, 0)
    );
    const arCollectedInPeriod = round2(
      this.db.journalEntries
        .filter((d) => d.status !== 'Draft' && d.documentType === 'DZ' && d.postingDate >= safeFrom && d.postingDate <= safeTo)
        .reduce((s, d) => s + d.lines.reduce((ls, l) => ls + l.debit, 0), 0)
    );
    const apPaidInPeriod = round2(
      this.db.journalEntries
        .filter((d) => d.status !== 'Draft' && d.documentType === 'KZ' && d.postingDate >= safeFrom && d.postingDate <= safeTo)
        .reduce((s, d) => s + d.lines.reduce((ls, l) => ls + l.debit, 0), 0)
    );

    const timeSeries = Array.from(buckets.values()).map((b) => ({
      bucketKey: b.bucketKey,
      label: b.label,
      revenue: b.revenue,
      expenses: b.expenses,
      grossProfit: round2(b.revenue - b.directCosts),
      netProfit: round2(b.revenue - b.expenses),
      cashInflow: b.cashInflow,
      cashOutflow: b.cashOutflow,
      netCashFlow: round2(b.cashInflow - b.cashOutflow),
    }));

    const deptTotal = Array.from(deptExpenseMap.values()).reduce((s, d) => s + d.amount, 0);
    const departmentExpenses = Array.from(deptExpenseMap.values())
      .filter((d) => d.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .map((d) => ({
        ...d,
        sharePct: deptTotal > 0 ? round2((d.amount / deptTotal) * 100) : 0,
      }));

    const netCashFlow = round2(totalInflow - totalOutflow);

    return {
      fromDate: safeFrom,
      toDate: safeTo,
      kpis: {
        totalRevenue,
        totalExpenses,
        grossProfit,
        netProfit,
        profitMarginPct,
        cashAndBankBalance,
        accountsReceivable,
        accountsPayable,
        totalAssets,
        totalLiabilities,
        overdueReceivables,
        overduePayables,
      },
      timeSeries,
      apVsAr: {
        accountsReceivable,
        accountsPayable,
        arBilledInPeriod,
        arCollectedInPeriod,
        apBilledInPeriod,
        apPaidInPeriod,
        overdueAR: overdueReceivables,
        overdueAP: overduePayables,
      },
      departmentExpenses,
      cashFlowSummary: {
        totalInflow,
        totalOutflow,
        netCashFlow,
        openingCash,
        closingCash: round2(openingCash + netCashFlow),
      },
    };
  }

  // ============================================================================
  // CENTRALIZED COMPUTATION ENGINE (ALL REPORTS DERIVED FROM CENTRAL GL)
  // ============================================================================

  public computeFinancials(): ComputedFinancials {
    const accountMap = new Map<string, GLAccount>();
    const debitTotals = new Map<string, number>();
    const creditTotals = new Map<string, number>();

    for (const acc of this.db.accounts) {
      accountMap.set(acc.code, acc);
      debitTotals.set(acc.code, 0);
      creditTotals.set(acc.code, 0);
    }

    const ccActualMap = new Map<string, { spend: number; count: number }>();
    for (const cc of this.db.costCentres) {
      ccActualMap.set(cc.id, { spend: 0, count: 0 });
    }

    const monthlyMap = new Map<
      string,
      { revenue: number; expenses: number; cashInflow: number; cashOutflow: number }
    >();
    for (const p of this.db.settings.periods.slice(0, 9)) {
      monthlyMap.set(p.monthKey, { revenue: 0, expenses: 0, cashInflow: 0, cashOutflow: 0 });
    }

    for (const doc of this.db.journalEntries) {
      if (doc.status === 'Draft') continue;
      const monthKey = doc.postingDate.slice(0, 7);
      const mBucket = monthlyMap.get(monthKey);

      for (const line of doc.lines) {
        debitTotals.set(line.accountCode, round2((debitTotals.get(line.accountCode) || 0) + line.debit));
        creditTotals.set(line.accountCode, round2((creditTotals.get(line.accountCode) || 0) + line.credit));

        const acc = accountMap.get(line.accountCode);
        if (!acc) continue;

        if (line.costCentreId && acc.type === 'Expenses') {
          const prev = ccActualMap.get(line.costCentreId) || { spend: 0, count: 0 };
          ccActualMap.set(line.costCentreId, {
            spend: round2(prev.spend + (line.debit - line.credit)),
            count: prev.count + 1,
          });
        }

        if (mBucket && doc.documentType !== 'OB') {
          if (acc.type === 'Revenue') {
            mBucket.revenue = round2(mBucket.revenue + (line.credit - line.debit));
          } else if (acc.type === 'Expenses') {
            mBucket.expenses = round2(mBucket.expenses + (line.debit - line.credit));
          } else if (acc.category === 'Cash & Bank') {
            mBucket.cashInflow = round2(mBucket.cashInflow + line.debit);
            mBucket.cashOutflow = round2(mBucket.cashOutflow + line.credit);
          }
        }
      }
    }

    const trialBalance: AccountBalanceSummary[] = [];
    let totalTrialDebit = 0;
    let totalTrialCredit = 0;

    for (const account of this.db.accounts) {
      const d = debitTotals.get(account.code) || 0;
      const c = creditTotals.get(account.code) || 0;
      const signed = round2(d - c);
      const netBalance = account.normalBalance === 'Debit' ? signed : round2(-signed);

      totalTrialDebit = round2(totalTrialDebit + d);
      totalTrialCredit = round2(totalTrialCredit + c);

      trialBalance.push({
        account,
        totalDebit: d,
        totalCredit: c,
        netBalance,
        signedBalance: signed,
      });
    }

    const revenueLines = trialBalance.filter(
      (t) => t.account.type === 'Revenue' && (t.totalDebit > 0 || t.totalCredit > 0)
    );
    const expenseLines = trialBalance.filter(
      (t) => t.account.type === 'Expenses' && (t.totalDebit > 0 || t.totalCredit > 0)
    );

    const totalRevenue = round2(revenueLines.reduce((s, l) => s + l.netBalance, 0));
    const totalExpenses = round2(expenseLines.reduce((s, l) => s + l.netBalance, 0));
    const directCostTotal = round2(
      expenseLines
        .filter((l) => l.account.category === 'Direct Cost' || l.account.code === '510100')
        .reduce((s, l) => s + l.netBalance, 0)
    );
    const grossProfit = round2(totalRevenue - directCostTotal);
    const netProfit = round2(totalRevenue - totalExpenses);

    const assetLines = trialBalance.filter(
      (t) => t.account.type === 'Assets' && (t.totalDebit > 0 || t.totalCredit > 0)
    );
    const liabilityLines = trialBalance.filter(
      (t) => t.account.type === 'Liabilities' && (t.totalDebit > 0 || t.totalCredit > 0)
    );
    const equityLines = trialBalance.filter(
      (t) => t.account.type === 'Equity' && (t.totalDebit > 0 || t.totalCredit > 0)
    );

    const totalAssets = round2(assetLines.reduce((s, l) => s + l.signedBalance, 0));
    const totalLiabilities = round2(liabilityLines.reduce((s, l) => s + -l.signedBalance, 0));
    const totalEquityBase = round2(equityLines.reduce((s, l) => s + -l.signedBalance, 0));
    const totalEquity = round2(totalEquityBase + netProfit);
    const totalLiabilitiesAndEquity = round2(totalLiabilities + totalEquity);

    const costCentreSummaries: CostCentreSummary[] = this.db.costCentres.map((cc) => {
      const actual = ccActualMap.get(cc.id) || { spend: 0, count: 0 };
      const variance = round2(cc.ytdBudget - actual.spend);
      const utilizationPct = cc.ytdBudget > 0 ? round2((actual.spend / cc.ytdBudget) * 100) : 0;
      return {
        costCentre: cc,
        actualSpend: actual.spend,
        variance,
        utilizationPct,
        transactionCount: actual.count,
      };
    });

    const monthNames = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlySeries = this.db.settings.periods.slice(0, 9).map((p, idx) => {
      const m = monthlyMap.get(p.monthKey) || { revenue: 0, expenses: 0, cashInflow: 0, cashOutflow: 0 };
      return {
        monthKey: p.monthKey,
        label: monthNames[idx] || p.label,
        revenue: m.revenue,
        expenses: m.expenses,
        netProfit: round2(m.revenue - m.expenses),
        cashInflow: m.cashInflow,
        cashOutflow: m.cashOutflow,
      };
    });

    const getGLBalance = (code: string) => trialBalance.find((t) => t.account.code === code)?.netBalance || 0;
    const cashAndBankBalance = round2(
      trialBalance
        .filter((t) => t.account.category === 'Cash & Bank')
        .reduce((s, t) => s + t.netBalance, 0)
    );
    const accountsReceivableBalance = getGLBalance('120000');
    const accountsPayableBalance = getGLBalance('210000');

    const refDate = todayISO();
    const overdueReceivables = round2(
      this.db.arInvoices
        .filter((inv) => inv.receivedAmount < inv.totalAmount && inv.dueDate < refDate)
        .reduce((s, inv) => s + (inv.totalAmount - inv.receivedAmount), 0)
    );
    const overduePayables = round2(
      this.db.apInvoices
        .filter((inv) => inv.paidAmount < inv.totalAmount && inv.dueDate < refDate)
        .reduce((s, inv) => s + (inv.totalAmount - inv.paidAmount), 0)
    );

    const totalYTDBudget = costCentreSummaries.reduce((s, c) => s + c.costCentre.ytdBudget, 0);
    const totalActualCCSpend = costCentreSummaries.reduce((s, c) => s + c.actualSpend, 0);
    const budgetUtilizationPct = totalYTDBudget > 0 ? round2((totalActualCCSpend / totalYTDBudget) * 100) : 0;

    return {
      trialBalance,
      totalTrialDebit,
      totalTrialCredit,
      isBalanced:
        Math.round(totalTrialDebit * 100) === Math.round(totalTrialCredit * 100),
      incomeStatement: {
        revenueLines,
        expenseLines,
        totalRevenue,
        totalExpenses,
        grossProfit,
        netProfit,
      },
      balanceSheet: {
        assetLines,
        liabilityLines,
        equityLines,
        totalAssets,
        totalLiabilities,
        totalEquityBase,
        retainedCurrentProfit: netProfit,
        totalEquity,
        totalLiabilitiesAndEquity,
      },
      costCentreSummaries,
      monthlySeries,
      kpis: {
        cashAndBankBalance,
        accountsReceivableBalance,
        accountsPayableBalance,
        netProfitYTD: netProfit,
        totalRevenueYTD: totalRevenue,
        totalExpensesYTD: totalExpenses,
        overdueReceivables,
        overduePayables,
        budgetUtilizationPct,
      },
    };
  }

  private enrichInvoiceStatus(
    total: number,
    settled: number,
    dueDate: string
  ): { status: InvoiceStatus; balanceDue: number } {
    const balanceDue = round2(total - settled);
    if (balanceDue <= 0.01) return { status: 'Paid', balanceDue: 0 };
    if (dueDate < todayISO()) return { status: 'Overdue', balanceDue };
    if (settled > 0) return { status: 'Partially Paid', balanceDue };
    return { status: 'Unpaid', balanceDue };
  }

  public getState(): FicoStateResponse {
    const accNameMap = new Map(this.db.accounts.map((a) => [a.code, a.name]));
    const docByNo = new Map(this.db.journalEntries.map((d) => [d.documentNumber, d]));
    const journalEntries = this.db.journalEntries.map((doc) => ({
      ...doc,
      lines: doc.lines.map((l) => ({
        ...l,
        accountName: accNameMap.get(l.accountCode) || l.accountName || l.accountCode,
      })),
    }));

    const auditTrail = this.db.auditTrail.map((ev) => {
      const linked = ev.documentNumber ? docByNo.get(ev.documentNumber) : undefined;
      if (!linked) return ev;
      return {
        ...ev,
        documentId: ev.documentId || linked.id,
        postingDate: ev.postingDate || linked.postingDate,
        referenceNumber: ev.referenceNumber || linked.reference,
        postingStatus:
          linked.status === 'Reversed'
            ? ('Reversed' as const)
            : ev.postingStatus || (linked.status === 'Draft' ? ('Draft' as const) : ('Posted' as const)),
      };
    });

    return {
      settings: this.db.settings,
      accounts: this.db.accounts,
      costCentres: this.db.costCentres,
      vendors: this.db.vendors,
      customers: this.db.customers,
      journalEntries,
      apInvoices: this.db.apInvoices.map((inv) => ({
        ...inv,
        ...this.enrichInvoiceStatus(inv.totalAmount, inv.paidAmount, inv.dueDate),
      })),
      arInvoices: this.db.arInvoices.map((inv) => ({
        ...inv,
        ...this.enrichInvoiceStatus(inv.totalAmount, inv.receivedAmount, inv.dueDate),
      })),
      auditTrail,
      computed: this.computeFinancials(),
    };
  }

  // ============================================================================
  // SECTION 6: DYNAMIC FINANCIAL REPORTING & MANAGEMENT DECISION SUPPORT ENGINE
  // ============================================================================

  private daysBetweenISO(earlierISO: string, laterISO: string): number {
    const t1 = new Date(`${earlierISO}T00:00:00Z`).getTime();
    const t2 = new Date(`${laterISO}T00:00:00Z`).getTime();
    if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 0;
    return Math.round((t2 - t1) / 86400000);
  }

  private buildAgeingReport(
    items: {
      id: string;
      invoiceNumber: string;
      entityId: string;
      entityName: string;
      invoiceDate: string;
      dueDate: string;
      totalAmount: number;
      settledAmount: number;
    }[],
    asOfDate: string
  ): AgeingReport {
    const entityMap = new Map<string, AgeingEntityRow>();
    const invoiceRows: AgeingInvoiceRow[] = [];

    const summary = {
      bucket0to30: 0,
      bucket31to60: 0,
      bucket61to90: 0,
      bucketAbove90: 0,
      totalOutstanding: 0,
      overdueAmount: 0,
    };

    for (const inv of items) {
      if (inv.invoiceDate > asOfDate) continue;
      const outstanding = round2(inv.totalAmount - inv.settledAmount);
      if (outstanding <= 0.01) continue;

      const ageDays = Math.max(0, this.daysBetweenISO(inv.invoiceDate, asOfDate));
      const daysPastDue = inv.dueDate < asOfDate ? this.daysBetweenISO(inv.dueDate, asOfDate) : 0;
      const isOverdue = daysPastDue > 0;

      let ageBucket: AgeingInvoiceRow['ageBucket'] = '0-30';
      if (ageDays > 90) ageBucket = '90+';
      else if (ageDays > 60) ageBucket = '61-90';
      else if (ageDays > 30) ageBucket = '31-60';

      if (ageBucket === '0-30') summary.bucket0to30 = round2(summary.bucket0to30 + outstanding);
      else if (ageBucket === '31-60') summary.bucket31to60 = round2(summary.bucket31to60 + outstanding);
      else if (ageBucket === '61-90') summary.bucket61to90 = round2(summary.bucket61to90 + outstanding);
      else summary.bucketAbove90 = round2(summary.bucketAbove90 + outstanding);

      summary.totalOutstanding = round2(summary.totalOutstanding + outstanding);
      if (isOverdue) {
        summary.overdueAmount = round2(summary.overdueAmount + outstanding);
      }

      const prevEntity = entityMap.get(inv.entityId) || {
        entityId: inv.entityId,
        entityName: inv.entityName,
        invoiceCount: 0,
        overdueCount: 0,
        bucket0to30: 0,
        bucket31to60: 0,
        bucket61to90: 0,
        bucketAbove90: 0,
        totalOutstanding: 0,
        overdueAmount: 0,
      };
      prevEntity.invoiceCount += 1;
      if (isOverdue) {
        prevEntity.overdueCount += 1;
        prevEntity.overdueAmount = round2(prevEntity.overdueAmount + outstanding);
      }
      if (ageBucket === '0-30') prevEntity.bucket0to30 = round2(prevEntity.bucket0to30 + outstanding);
      else if (ageBucket === '31-60') prevEntity.bucket31to60 = round2(prevEntity.bucket31to60 + outstanding);
      else if (ageBucket === '61-90') prevEntity.bucket61to90 = round2(prevEntity.bucket61to90 + outstanding);
      else prevEntity.bucketAbove90 = round2(prevEntity.bucketAbove90 + outstanding);
      prevEntity.totalOutstanding = round2(prevEntity.totalOutstanding + outstanding);
      entityMap.set(inv.entityId, prevEntity);

      invoiceRows.push({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        entityId: inv.entityId,
        entityName: inv.entityName,
        invoiceDate: inv.invoiceDate,
        dueDate: inv.dueDate,
        totalAmount: inv.totalAmount,
        settledAmount: inv.settledAmount,
        outstandingAmount: outstanding,
        ageDays,
        daysPastDue,
        ageBucket,
        isOverdue,
      });
    }

    const byEntity = Array.from(entityMap.values()).sort(
      (a, b) => b.totalOutstanding - a.totalOutstanding
    );
    invoiceRows.sort((a, b) => b.ageDays - a.ageDays);

    return {
      asOfDate,
      summary,
      byEntity,
      invoices: invoiceRows,
    };
  }

  public getFinancialReports(
    fromDate: string,
    toDate: string,
    asOfDate?: string
  ): FinancialReportsResponse {
    let safeFrom = this.isValidCalendarDate(fromDate) ? fromDate : '2026-04-01';
    let safeTo = this.isValidCalendarDate(toDate) ? toDate : '2026-12-31';
    if (safeFrom > safeTo) {
      const tmp = safeFrom;
      safeFrom = safeTo;
      safeTo = tmp;
    }

    const defaultAsOf = safeTo < todayISO() ? safeTo : todayISO();
    const safeAsOf = asOfDate && this.isValidCalendarDate(asOfDate) ? asOfDate : defaultAsOf;

    const accountMap = new Map(this.db.accounts.map((a) => [a.code, a]));

    // 1. Trial Balance accumulators + Period P&L accumulators + Cost Centre spend
    const openRawDr = new Map<string, number>();
    const openRawCr = new Map<string, number>();
    const periodDr = new Map<string, number>();
    const periodCr = new Map<string, number>();
    const ccPeriodSpend = new Map<string, number>();

    // Monthly tracking for Automated Management Decision Support
    const monthlyProfitMap = new Map<string, { revenue: number; expenses: number }>();
    const monthlyAccountExpMap = new Map<string, Map<string, number>>();

    for (const acc of this.db.accounts) {
      openRawDr.set(acc.code, 0);
      openRawCr.set(acc.code, 0);
      periodDr.set(acc.code, 0);
      periodCr.set(acc.code, 0);
    }

    for (const doc of this.db.journalEntries) {
      if (doc.status === 'Draft') continue;

      const isOB = doc.documentType === 'OB';
      const isBefore = !isOB && doc.postingDate < safeFrom;
      const isInPeriod = !isOB && doc.postingDate >= safeFrom && doc.postingDate <= safeTo;
      const includeInOpening = (isOB && doc.postingDate <= safeTo) || isBefore;

      for (const line of doc.lines) {
        const acc = accountMap.get(line.accountCode);
        if (!acc) continue;

        if (includeInOpening) {
          openRawDr.set(acc.code, round2((openRawDr.get(acc.code) || 0) + line.debit));
          openRawCr.set(acc.code, round2((openRawCr.get(acc.code) || 0) + line.credit));
        } else if (isInPeriod) {
          periodDr.set(acc.code, round2((periodDr.get(acc.code) || 0) + line.debit));
          periodCr.set(acc.code, round2((periodCr.get(acc.code) || 0) + line.credit));

          if (acc.type === 'Expenses' && line.costCentreId) {
            const netExp = round2(line.debit - line.credit);
            ccPeriodSpend.set(
              line.costCentreId,
              round2((ccPeriodSpend.get(line.costCentreId) || 0) + netExp)
            );
          }
        }

        // Track monthly FY activity up to safeTo for profitability & expense spike insights
        if (!isOB && doc.postingDate <= safeTo) {
          const ym = doc.postingDate.slice(0, 7);
          const m = monthlyProfitMap.get(ym) || { revenue: 0, expenses: 0 };
          if (acc.type === 'Revenue') {
            m.revenue = round2(m.revenue + (line.credit - line.debit));
          } else if (acc.type === 'Expenses') {
            const expAmt = round2(line.debit - line.credit);
            m.expenses = round2(m.expenses + expAmt);
            let accMonthMap = monthlyAccountExpMap.get(ym);
            if (!accMonthMap) {
              accMonthMap = new Map<string, number>();
              monthlyAccountExpMap.set(ym, accMonthMap);
            }
            accMonthMap.set(acc.code, round2((accMonthMap.get(acc.code) || 0) + expAmt));
          }
          monthlyProfitMap.set(ym, m);
        }
      }
    }

    // Build Dynamic Trial Balance Rows
    const tbRows: DynamicTrialBalanceRow[] = [];
    const tbTotals = {
      openingDebit: 0,
      openingCredit: 0,
      periodDebit: 0,
      periodCredit: 0,
      closingDebit: 0,
      closingCredit: 0,
    };

    for (const acc of this.db.accounts) {
      const netOpen = round2((openRawDr.get(acc.code) || 0) - (openRawCr.get(acc.code) || 0));
      const openingDebit = netOpen > 0 ? netOpen : 0;
      const openingCredit = netOpen < 0 ? round2(-netOpen) : 0;

      const pDr = round2(periodDr.get(acc.code) || 0);
      const pCr = round2(periodCr.get(acc.code) || 0);

      const netClose = round2(openingDebit - openingCredit + pDr - pCr);
      const closingDebit = netClose > 0 ? netClose : 0;
      const closingCredit = netClose < 0 ? round2(-netClose) : 0;

      tbTotals.openingDebit = round2(tbTotals.openingDebit + openingDebit);
      tbTotals.openingCredit = round2(tbTotals.openingCredit + openingCredit);
      tbTotals.periodDebit = round2(tbTotals.periodDebit + pDr);
      tbTotals.periodCredit = round2(tbTotals.periodCredit + pCr);
      tbTotals.closingDebit = round2(tbTotals.closingDebit + closingDebit);
      tbTotals.closingCredit = round2(tbTotals.closingCredit + closingCredit);

      tbRows.push({
        account: acc,
        openingDebit,
        openingCredit,
        periodDebit: pDr,
        periodCredit: pCr,
        closingDebit,
        closingCredit,
      });
    }

    // 2. Build Profit & Loss Statement for [safeFrom, safeTo]
    const rawRevLines: { account: GLAccount; amount: number }[] = [];
    const rawOtherIncLines: { account: GLAccount; amount: number }[] = [];
    const rawCogsLines: { account: GLAccount; amount: number }[] = [];
    const rawOpexLines: { account: GLAccount; amount: number }[] = [];
    const rawOtherExpLines: { account: GLAccount; amount: number }[] = [];

    for (const row of tbRows) {
      const pDr = row.periodDebit;
      const pCr = row.periodCredit;
      if (pDr === 0 && pCr === 0) continue;

      if (row.account.type === 'Revenue') {
        const amt = round2(pCr - pDr);
        if (Math.abs(amt) < 0.01) continue;
        if (row.account.category === 'Other Income' || row.account.code.startsWith('42')) {
          rawOtherIncLines.push({ account: row.account, amount: amt });
        } else {
          rawRevLines.push({ account: row.account, amount: amt });
        }
      } else if (row.account.type === 'Expenses') {
        const amt = round2(pDr - pCr);
        if (Math.abs(amt) < 0.01) continue;
        if (row.account.category === 'Direct Cost' || row.account.code === '510100') {
          rawCogsLines.push({ account: row.account, amount: amt });
        } else if (
          row.account.category === 'Finance Cost' ||
          row.account.category === 'Other Expense' ||
          row.account.code.startsWith('56') ||
          row.account.code.startsWith('57')
        ) {
          rawOtherExpLines.push({ account: row.account, amount: amt });
        } else {
          rawOpexLines.push({ account: row.account, amount: amt });
        }
      }
    }

    const totalRevenue = round2(rawRevLines.reduce((s, r) => s + r.amount, 0));
    const totalOtherIncome = round2(rawOtherIncLines.reduce((s, r) => s + r.amount, 0));
    const totalCostOfSales = round2(rawCogsLines.reduce((s, r) => s + r.amount, 0));
    const totalOperatingExpenses = round2(rawOpexLines.reduce((s, r) => s + r.amount, 0));
    const totalOtherExpenses = round2(rawOtherExpLines.reduce((s, r) => s + r.amount, 0));

    const totalIncome = round2(totalRevenue + totalOtherIncome);
    const totalExpenses = round2(totalCostOfSales + totalOperatingExpenses + totalOtherExpenses);
    const grossProfit = round2(totalRevenue - totalCostOfSales);
    const grossMarginPct = totalRevenue > 0 ? round2((grossProfit / totalRevenue) * 100) : 0;
    const operatingProfit = round2(grossProfit - totalOperatingExpenses);
    const operatingMarginPct = totalRevenue > 0 ? round2((operatingProfit / totalRevenue) * 100) : 0;
    const netProfitBeforeTax = round2(operatingProfit + totalOtherIncome - totalOtherExpenses);
    const netMarginPct = totalIncome > 0 ? round2((netProfitBeforeTax / totalIncome) * 100) : 0;

    const addPct = (list: { account: GLAccount; amount: number }[]): ProfitAndLossLine[] =>
      list.map((item) => ({
        account: item.account,
        amount: item.amount,
        pctOfRevenue: totalIncome > 0 ? round2((item.amount / totalIncome) * 100) : 0,
      }));

    const profitAndLoss = {
      revenueLines: addPct(rawRevLines),
      totalRevenue,
      costOfSalesLines: addPct(rawCogsLines),
      totalCostOfSales,
      grossProfit,
      grossMarginPct,
      operatingExpenseLines: addPct(rawOpexLines),
      totalOperatingExpenses,
      operatingProfit,
      operatingMarginPct,
      otherIncomeLines: addPct(rawOtherIncLines),
      totalOtherIncome,
      otherExpenseLines: addPct(rawOtherExpLines),
      totalOtherExpenses,
      totalIncome,
      totalExpenses,
      netProfitBeforeTax,
      netMarginPct,
    };

    // 3. AP & AR Ageing Reports (as of safeAsOf)
    const apAgeing = this.buildAgeingReport(
      this.db.apInvoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        entityId: inv.vendorId,
        entityName: inv.vendorName,
        invoiceDate: inv.invoiceDate,
        dueDate: inv.dueDate,
        totalAmount: inv.totalAmount,
        settledAmount: inv.paidAmount,
      })),
      safeAsOf
    );

    const arAgeing = this.buildAgeingReport(
      this.db.arInvoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        entityId: inv.customerId,
        entityName: inv.customerName,
        invoiceDate: inv.invoiceDate,
        dueDate: inv.dueDate,
        totalAmount: inv.totalAmount,
        settledAmount: inv.receivedAmount,
      })),
      safeAsOf
    );

    // 4. Cost Centre Budget vs Actual Report (by Department)
    const deptNames = Array.from(
      new Set([
        'Finance',
        'Human Resources',
        'Marketing',
        'Operations',
        'Administration',
        ...this.db.costCentres.map((c) => c.department).filter(Boolean),
      ])
    );

    const departments: DepartmentBudgetRow[] = deptNames.map((dept) => {
      const ccs = this.db.costCentres.filter((c) => c.department === dept);
      const ccRows = ccs.map((cc) => {
        const actual = round2(ccPeriodSpend.get(cc.id) || 0);
        const remaining = round2(cc.ytdBudget - actual);
        const util = cc.ytdBudget > 0 ? round2((actual / cc.ytdBudget) * 100) : 0;
        return {
          id: cc.id,
          name: cc.name,
          manager: cc.manager,
          budget: cc.ytdBudget,
          actualExpenses: actual,
          remainingBudget: remaining,
          variance: remaining,
          utilizationPct: util,
        };
      });

      const budget = round2(ccs.reduce((s, c) => s + c.ytdBudget, 0));
      const annualBudget = round2(ccs.reduce((s, c) => s + c.annualBudget, 0));
      const actualExpenses = round2(ccRows.reduce((s, c) => s + c.actualExpenses, 0));
      const remainingBudget = round2(budget - actualExpenses);
      const utilizationPct = budget > 0 ? round2((actualExpenses / budget) * 100) : 0;

      return {
        department: dept,
        costCentreCount: ccs.length,
        budget,
        annualBudget,
        actualExpenses,
        remainingBudget,
        variance: remainingBudget,
        utilizationPct,
        costCentres: ccRows,
      };
    });

    const coTotalsBudget = round2(departments.reduce((s, d) => s + d.budget, 0));
    const coTotalsAnnual = round2(departments.reduce((s, d) => s + d.annualBudget, 0));
    const coTotalsActual = round2(departments.reduce((s, d) => s + d.actualExpenses, 0));
    const coTotalsRemaining = round2(coTotalsBudget - coTotalsActual);
    const coTotalsUtil =
      coTotalsBudget > 0 ? round2((coTotalsActual / coTotalsBudget) * 100) : 0;

    // 5. Balance Sheet as of safeTo (derived from closing balances of tbRows)
    const bsAssetLines: AccountBalanceSummary[] = [];
    const bsLiabLines: AccountBalanceSummary[] = [];
    const bsEquityLines: AccountBalanceSummary[] = [];

    let bsTotalAssets = 0;
    let bsTotalLiab = 0;
    let bsTotalEqBase = 0;
    let bsCumRev = 0;
    let bsCumExp = 0;

    for (const row of tbRows) {
      const signed = round2(row.closingDebit - row.closingCredit);
      const totalDr = round2(row.openingDebit + row.periodDebit);
      const totalCr = round2(row.openingCredit + row.periodCredit);
      if (row.account.type === 'Revenue') {
        bsCumRev = round2(bsCumRev - signed);
        continue;
      }
      if (row.account.type === 'Expenses') {
        bsCumExp = round2(bsCumExp + signed);
        continue;
      }
      if (Math.abs(signed) < 0.01 && totalDr === 0 && totalCr === 0) continue;

      const summaryItem: AccountBalanceSummary = {
        account: row.account,
        totalDebit: totalDr,
        totalCredit: totalCr,
        netBalance: row.account.normalBalance === 'Debit' ? signed : round2(-signed),
        signedBalance: signed,
      };

      if (row.account.type === 'Assets') {
        bsAssetLines.push(summaryItem);
        bsTotalAssets = round2(bsTotalAssets + signed);
      } else if (row.account.type === 'Liabilities') {
        bsLiabLines.push(summaryItem);
        bsTotalLiab = round2(bsTotalLiab - signed);
      } else if (row.account.type === 'Equity') {
        bsEquityLines.push(summaryItem);
        bsTotalEqBase = round2(bsTotalEqBase - signed);
      }
    }

    const bsRetainedProfit = round2(bsCumRev - bsCumExp);
    const bsTotalEquity = round2(bsTotalEqBase + bsRetainedProfit);
    const balanceSheet = {
      assetLines: bsAssetLines,
      liabilityLines: bsLiabLines,
      equityLines: bsEquityLines,
      totalAssets: bsTotalAssets,
      totalLiabilities: bsTotalLiab,
      totalEquityBase: bsTotalEqBase,
      retainedCurrentProfit: bsRetainedProfit,
      totalEquity: bsTotalEquity,
      totalLiabilitiesAndEquity: round2(bsTotalLiab + bsTotalEquity),
    };

    // 6. Automated Management Decision Support Observations (Calculated dynamically)
    const observations: FinancialObservation[] = [];

    // 6a. Departments exceeding or nearing budgets
    const overBudgetDepts = departments.filter((d) => d.utilizationPct > 100);
    if (overBudgetDepts.length > 0) {
      for (const d of overBudgetDepts) {
        const overrun = round2(d.actualExpenses - d.budget);
        observations.push({
          id: `obs-budget-over-${d.department}`,
          severity: 'critical',
          category: 'Budget',
          title: `${d.department} Exceeded Controlling Budget`,
          detail: `${d.department} recorded ₹${d.actualExpenses.toLocaleString('en-IN')} against a ₹${d.budget.toLocaleString('en-IN')} budget (${d.utilizationPct.toFixed(1)}% utilization; overrun of ₹${overrun.toLocaleString('en-IN')}).`,
          targetReport: 'cost-centre',
        });
      }
    } else {
      const sortedDepts = [...departments]
        .filter((d) => d.budget > 0)
        .sort((a, b) => b.utilizationPct - a.utilizationPct);
      const highest = sortedDepts[0];
      if (highest && highest.utilizationPct >= 80) {
        observations.push({
          id: 'obs-budget-high',
          severity: 'warning',
          category: 'Budget',
          title: `${highest.department} Approaching Budget Ceiling`,
          detail: `${highest.department} has utilized ${highest.utilizationPct.toFixed(1)}% of its YTD budget, with ₹${highest.remainingBudget.toLocaleString('en-IN')} remaining.`,
          targetReport: 'cost-centre',
        });
      } else if (highest) {
        observations.push({
          id: 'obs-budget-ok',
          severity: 'positive',
          category: 'Budget',
          title: 'All Departments Within Controlling Budgets',
          detail: `Aggregate utilization stands at ${coTotalsUtil.toFixed(1)}% (₹${coTotalsActual.toLocaleString('en-IN')} spent of ₹${coTotalsBudget.toLocaleString('en-IN')} YTD budget). Highest: ${highest.department} (${highest.utilizationPct.toFixed(1)}%).`,
          targetReport: 'cost-centre',
        });
      }
    }

    // 6b. Overdue Vendor Payments
    if (apAgeing.summary.overdueAmount > 0) {
      const overdueVendors = apAgeing.byEntity
        .filter((v) => v.overdueAmount > 0)
        .sort((a, b) => b.overdueAmount - a.overdueAmount);
      const topVendor = overdueVendors[0];
      const overdueCount = apAgeing.invoices.filter((i) => i.isOverdue).length;
      observations.push({
        id: 'obs-ap-overdue',
        severity: 'warning',
        category: 'Payables',
        title: 'Overdue Vendor Payments Require Settlement',
        detail: `₹${apAgeing.summary.overdueAmount.toLocaleString('en-IN')} is past due across ${overdueCount} vendor invoice(s), led by ${topVendor?.entityName || 'Vendor'} (₹${(topVendor?.overdueAmount || 0).toLocaleString('en-IN')}).`,
        targetReport: 'ap-ageing',
      });
    }

    // 6c. Overdue Customer Receivables
    if (arAgeing.summary.overdueAmount > 0) {
      const overdueCusts = arAgeing.byEntity
        .filter((c) => c.overdueAmount > 0)
        .sort((a, b) => b.overdueAmount - a.overdueAmount);
      const topCust = overdueCusts[0];
      const overdueCount = arAgeing.invoices.filter((i) => i.isOverdue).length;
      observations.push({
        id: 'obs-ar-overdue',
        severity: 'warning',
        category: 'Receivables',
        title: 'Overdue Customer Receivables Identified',
        detail: `₹${arAgeing.summary.overdueAmount.toLocaleString('en-IN')} is overdue across ${overdueCount} customer invoice(s), with highest exposure from ${topCust?.entityName || 'Customer'} (₹${(topCust?.overdueAmount || 0).toLocaleString('en-IN')}).`,
        targetReport: 'ar-ageing',
      });
    }

    // 6d. Profitability / Margin Trend (compare latest two active months up to safeTo)
    const activeMonths = Array.from(monthlyProfitMap.keys())
      .filter((ym) => {
        const m = monthlyProfitMap.get(ym);
        return m && (m.revenue > 0 || m.expenses > 0);
      })
      .sort();

    if (activeMonths.length >= 2) {
      const currYm = activeMonths[activeMonths.length - 1];
      const prevYm = activeMonths[activeMonths.length - 2];
      const curr = monthlyProfitMap.get(currYm)!;
      const prev = monthlyProfitMap.get(prevYm)!;
      const currProfit = round2(curr.revenue - curr.expenses);
      const prevProfit = round2(prev.revenue - prev.expenses);
      const currMargin = curr.revenue > 0 ? round2((currProfit / curr.revenue) * 100) : 0;
      const prevMargin = prev.revenue > 0 ? round2((prevProfit / prev.revenue) * 100) : 0;

      if (currProfit < prevProfit || currMargin < prevMargin - 2) {
        observations.push({
          id: 'obs-profit-decline',
          severity: 'warning',
          category: 'Profitability',
          title: `Monthly Profitability Softened in ${currYm}`,
          detail: `Net profit moved from ₹${prevProfit.toLocaleString('en-IN')} (${prevMargin.toFixed(1)}% margin) in ${prevYm} to ₹${currProfit.toLocaleString('en-IN')} (${currMargin.toFixed(1)}% margin) in ${currYm}.`,
          targetReport: 'profit-loss',
        });
      } else {
        observations.push({
          id: 'obs-profit-healthy',
          severity: 'positive',
          category: 'Profitability',
          title: `Positive Profitability Trend in ${currYm}`,
          detail: `Period Net Profit Before Tax is ₹${netProfitBeforeTax.toLocaleString('en-IN')} (${netMarginPct.toFixed(1)}% net margin), with ${currYm} profit at ₹${currProfit.toLocaleString('en-IN')} vs ₹${prevProfit.toLocaleString('en-IN')} in ${prevYm}.`,
          targetReport: 'profit-loss',
        });
      }

      // 6e. Significant Increases in Expense Accounts (comparing last active month vs previous month, or vs prior-month average)
      const currExpMap = monthlyAccountExpMap.get(currYm) || new Map<string, number>();
      const prevExpMap = monthlyAccountExpMap.get(prevYm) || new Map<string, number>();

      let biggestSpike: {
        code: string;
        name: string;
        currAmt: number;
        prevAmt: number;
        pctIncrease: number;
      } | null = null;

      for (const [code, currAmt] of currExpMap.entries()) {
        const prevAmt = prevExpMap.get(code) || 0;
        if (prevAmt > 0 && currAmt - prevAmt >= 50000) {
          const pctIncrease = round2(((currAmt - prevAmt) / prevAmt) * 100);
          if (pctIncrease >= 20 && (!biggestSpike || pctIncrease > biggestSpike.pctIncrease)) {
            biggestSpike = {
              code,
              name: accountMap.get(code)?.name || code,
              currAmt,
              prevAmt,
              pctIncrease,
            };
          }
        }
      }

      if (biggestSpike) {
        observations.push({
          id: 'obs-expense-spike',
          severity: 'info',
          category: 'Expenses',
          title: `Significant Increase in ${biggestSpike.name} (${biggestSpike.code})`,
          detail: `${biggestSpike.name} rose by +${biggestSpike.pctIncrease.toFixed(1)}% in ${currYm} (₹${biggestSpike.currAmt.toLocaleString('en-IN')} vs ₹${biggestSpike.prevAmt.toLocaleString('en-IN')} in ${prevYm}).`,
          targetReport: 'profit-loss',
        });
      }
    }

    return {
      fromDate: safeFrom,
      toDate: safeTo,
      asOfDate: safeAsOf,
      trialBalance: {
        rows: tbRows,
        totals: tbTotals,
        isOpeningBalanced:
          Math.round(tbTotals.openingDebit * 100) === Math.round(tbTotals.openingCredit * 100),
        isPeriodBalanced:
          Math.round(tbTotals.periodDebit * 100) === Math.round(tbTotals.periodCredit * 100),
        isClosingBalanced:
          Math.round(tbTotals.closingDebit * 100) === Math.round(tbTotals.closingCredit * 100),
      },
      profitAndLoss,
      apAgeing,
      arAgeing,
      costCentreBudgetReport: {
        departments,
        totals: {
          budget: coTotalsBudget,
          annualBudget: coTotalsAnnual,
          actualExpenses: coTotalsActual,
          remainingBudget: coTotalsRemaining,
          variance: coTotalsRemaining,
          utilizationPct: coTotalsUtil,
        },
      },
      balanceSheet,
      observations,
    };
  }
}

export const accountingEngine = new CentralizedAccountingEngine();
