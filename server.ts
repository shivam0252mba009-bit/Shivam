import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { accountingEngine, AccountingError } from './src/server/accountingEngine.ts';
import { UserRole } from './src/types/fico.ts';

const PORT = 3000;

function extractRole(req: Request): UserRole {
  const headerRole = req.headers['x-fico-role'];
  const validRoles: UserRole[] = [
    'Finance Manager',
    'Accountant',
    'Accounts Payable Executive',
    'Accounts Receivable Executive',
    'Management Accountant',
  ];
  if (typeof headerRole === 'string' && validRoles.includes(headerRole as UserRole)) {
    return headerRole as UserRole;
  }
  return 'Finance Manager';
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '2mb' }));

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, companyCode: 'OR01', system: 'Orane FICO Simulation' });
  });

  // Central FICO state (all modules read from this single GL-derived source)
  app.get('/api/fico/state', (_req: Request, res: Response) => {
    res.json(accountingEngine.getState());
  });

  // Post manual GL Journal Document
  app.post('/api/fico/journal', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const doc = accountingEngine.postJournalEntry({
        ...req.body,
        postedByRole: req.body.postedByRole || role,
      });
      res.status(201).json({ document: doc, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Save Draft GL Journal Document
  app.post('/api/fico/journal/drafts', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const draft = accountingEngine.saveDraftJournal({
        ...req.body,
        postedByRole: req.body.postedByRole || role,
      });
      res.status(201).json({ document: draft, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Update Draft GL Journal Document
  app.patch('/api/fico/journal/drafts/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const draft = accountingEngine.updateDraftJournal(String(req.params.id), {
        ...req.body,
        postedByRole: req.body.postedByRole || role,
      });
      res.json({ document: draft, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Post Draft GL Journal Document to General Ledger
  app.post('/api/fico/journal/drafts/:id/post', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const doc = accountingEngine.postDraftJournal(String(req.params.id), role);
      res.status(201).json({ document: doc, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Discard Draft GL Journal Document
  app.delete('/api/fico/journal/drafts/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      accountingEngine.deleteDraftJournal(String(req.params.id), role);
      res.json({ state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Reverse GL Journal Document
  app.post('/api/fico/journal/:id/reverse', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const reversalDoc = accountingEngine.reverseJournalDocument(
        String(req.params.id),
        role,
        req.body?.reason
      );
      res.status(201).json({ document: reversalDoc, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Create & Post AP Vendor Invoice (posts KR document to GL)
  app.post('/api/fico/ap/invoices', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const invoice = accountingEngine.createAPInvoice({
        ...req.body,
        actorRole: role,
      });
      res.status(201).json({ invoice, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Pay / Clear AP Vendor Invoice (posts KZ document to GL)
  app.post('/api/fico/ap/payments', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const result = accountingEngine.payAPInvoice({
        ...req.body,
        actorRole: role,
      });
      res.status(201).json({ ...result, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Create Vendor Master Record
  app.post('/api/fico/vendors', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const vendor = accountingEngine.createVendor(req.body, role);
      res.status(201).json({ vendor, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Update Vendor Master Record or Active Status
  app.patch('/api/fico/vendors/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const vendor = accountingEngine.updateVendor(String(req.params.id), req.body, role);
      res.json({ vendor, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Create & Post AR Customer Invoice (posts DR document to GL)
  app.post('/api/fico/ar/invoices', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const invoice = accountingEngine.createARInvoice({
        ...req.body,
        actorRole: role,
      });
      res.status(201).json({ invoice, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Record AR Customer Receipt (posts DZ document to GL)
  app.post('/api/fico/ar/receipts', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const result = accountingEngine.receiveARPayment({
        ...req.body,
        actorRole: role,
      });
      res.status(201).json({ ...result, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Create Customer Master Record
  app.post('/api/fico/customers', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const customer = accountingEngine.createCustomer(req.body, role);
      res.status(201).json({ customer, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Update Customer Master Record or Active Status
  app.patch('/api/fico/customers/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const customer = accountingEngine.updateCustomer(String(req.params.id), req.body, role);
      res.json({ customer, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Date-range filtered Dashboard Analytics
  app.get('/api/fico/dashboard', (req: Request, res: Response, next: NextFunction) => {
    try {
      const from = typeof req.query.from === 'string' ? req.query.from : '2026-04-01';
      const to = typeof req.query.to === 'string' ? req.query.to : '2027-03-31';
      const analytics = accountingEngine.getDashboardAnalytics(from, to);
      res.json(analytics);
    } catch (err) {
      next(err);
    }
  });

  // Dynamic Financial Reporting Suite (Trial Balance, P&L, AP/AR Ageing, Cost Centre Budget, Observations)
  app.get('/api/fico/reports', (req: Request, res: Response, next: NextFunction) => {
    try {
      const from = typeof req.query.from === 'string' ? req.query.from : '2026-04-01';
      const to = typeof req.query.to === 'string' ? req.query.to : '2027-03-31';
      const asOf = typeof req.query.asOf === 'string' ? req.query.asOf : undefined;
      const reports = accountingEngine.getFinancialReports(from, to, asOf);
      res.json(reports);
    } catch (err) {
      next(err);
    }
  });

  // Create GL Account in Chart of Accounts
  app.post('/api/fico/accounts', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const account = accountingEngine.createGLAccount(req.body, role);
      res.status(201).json({ account, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Update GL Account or Toggle Active/Inactive Status
  app.patch('/api/fico/accounts/:code', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const account = accountingEngine.updateGLAccount(String(req.params.code), req.body, role);
      res.json({ account, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Inspect Single Account Ledger Movements
  app.get('/api/fico/accounts/:code/ledger', (req: Request, res: Response, next: NextFunction) => {
    try {
      const detail = accountingEngine.getAccountLedgerDetails(String(req.params.code));
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  // Create or Update Cost Centre & Budget
  app.post('/api/fico/cost-centres', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const costCentre = accountingEngine.upsertCostCentre(req.body, role);
      res.status(201).json({ costCentre, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Record Cost Centre Expense (posts SA document to GL)
  app.post('/api/fico/cost-centres/expenses', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const result = accountingEngine.recordCostCentreExpense({
        ...req.body,
        actorRole: role,
      });
      res.status(201).json({ ...result, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Update System & Fiscal Period Settings
  app.patch('/api/fico/settings', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      const settings = accountingEngine.updateSettings(req.body, role);
      res.json({ settings, state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Reset Demo Dataset
  app.post('/api/fico/reset', (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = extractRole(req);
      accountingEngine.resetDemoData(role);
      res.json({ state: accountingEngine.getState() });
    } catch (err) {
      next(err);
    }
  });

  // Error handler for AccountingError & unexpected errors
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AccountingError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Internal financial engine error occurred.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Orane FICO Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
