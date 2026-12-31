import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';
import fs from 'fs';
import path from 'path';
import { issueDocumentNumber, backfillDocumentNumbers } from '@/lib/document-number';
import { operationalNumbers, operationalSeries, operationalDocumentDate } from '@/lib/operational-numbering';
import { ensureMyTasksSchema } from '@/lib/my-task-store';
import { DATA_DIR, DB_PATH } from '@/lib/data-paths';
import { recordChanges, shouldRecord } from '@/lib/change-log';

const DB_DIR = DATA_DIR;

/*
 * One database instance per Node process, shared by every route bundle.
 *
 * Next bundles each route separately, so module-level state used to be
 * duplicated: each bundle loaded its own copy of erp.db and the last writer
 * won. Hanging the state off globalThis gives all routes one instance.
 */
interface DbState {
  db: SqlJsDatabase | null;
  promise: Promise<SqlJsDatabase> | null;
  SQL: import('sql.js').SqlJsStatic | null;
  mtime: number;
  lastBackup: number;
}

const _global = globalThis as unknown as { __erpDbState?: DbState };
const _state: DbState = (_global.__erpDbState ??= {
  db: null,
  promise: null,
  SQL: null,
  mtime: 0,
  lastBackup: 0,
});

const dbFileMtime = (): number => {
  try { return fs.statSync(DB_PATH).mtimeMs; } catch { return 0; }
};

function ensureDir() {
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
}

function resolveSqlJsDist(): string {
  // Resolve the sql.js dist directory using real filesystem paths only.
  // Avoid require.resolve('sql.js'), which Turbopack may rewrite to a
  // virtual '[project]/...' path that does not exist on disk at runtime.
  const candidates = [
    path.join(process.cwd(), 'node_modules', 'sql.js', 'dist'),
    path.join(process.cwd(), '..', 'node_modules', 'sql.js', 'dist'),
    path.resolve(__dirname, '..', '..', 'node_modules', 'sql.js', 'dist'),
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(path.join(c, 'sql-wasm.wasm'))) return c;
    } catch {}
  }
  // Last resort: let sql.js try to require itself.
  try {
    return path.dirname(require.resolve('sql.js'));
  } catch {
    return candidates[0];
  }
}

export function getDb(): Promise<SqlJsDatabase> {
  if (_state.db) {
    // Next bundles each route separately, so a module-level sql.js instance is
    // cached per route. Without this check a GET route would keep serving the
    // database snapshot it first loaded and never see writes made by another
    // route (e.g. a reply saved through the requests route).
    const mtime = dbFileMtime();
    if (mtime > _state.mtime && _state.SQL) {
      try {
        _state.db = new _state.SQL.Database(fs.readFileSync(DB_PATH));
        _state.mtime = mtime;
      } catch { /* keep the current instance if the file is mid-write */ }
    }
    return Promise.resolve(_state.db);
  }
  if (!_state.promise) {
    // Memoize the init promise so concurrent callers share ONE database
    // instance instead of each constructing a separate in-memory sql.js DB
    // (the previous pattern corrupted the first request after a restart).
    _state.promise = (async (): Promise<SqlJsDatabase> => {
      try {
        ensureDir();
        const sqlJsPath = resolveSqlJsDist();
        const SQL = await initSqlJs({
          locateFile: (file: string) => path.join(sqlJsPath, file),
        });
        _state.SQL = SQL;
        try {
          if (fs.existsSync(DB_PATH)) {
            const buf = fs.readFileSync(DB_PATH);
            _state.db = new SQL.Database(buf);
            // Legacy core tables (employees, users, projects, assets, leave_requests,
            // attendance, payroll, ...) are only ever created by runMigrations(),
            // which historically ran on fresh Databases ONLY — databases created
            // before those tables existed ended up without them (server-side
            // persistence silently failing; the app fell back to localStorage).
            // runMigrations() is pure idempotent DDL (CREATE IF NOT EXISTS +
            // guarded ALTERs, no DML), so it is safe to run on every open.
            try { runMigrations(_state.db); } catch (e) { console.error('[db] core migrations failed', e); }
            try { _state.db.run(`CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, data TEXT)`); } catch {}
            try { ensureAdminSchema(_state.db); } catch (e) { console.error('[db] admin schema migration failed', e); }
            try { ensureProjectSchema(_state.db); } catch (e) { console.error('[db] project schema migration failed', e); }
            try { ensureAccountingSchema(_state.db); } catch (e) { console.error('[db] accounting schema migration failed', e); }
            try { ensureVATSchema(_state.db); } catch (e) { console.error('[db] VAT schema migration failed', e); }
            try { ensurePayrollSchema(_state.db); } catch (e) { console.error('[db] payroll schema migration failed', e); }
            try { ensureCRMSchema(_state.db); } catch (e) { console.error('[db] CRM schema migration failed', e); }
            try { ensureWorkReportsSchema(_state.db); } catch (e) { console.error('[db] work-reports schema migration failed', e); }
            try { ensureMyTasksSchema(_state.db); } catch (e) { console.error('[db] my-tasks schema migration failed', e); }
            try { ensureARBankFASchema(_state.db); } catch (e) { console.error('[db] AR/Bank/FA schema migration failed', e); }
            try { ensureFinancePhase2Schema(_state.db); } catch (e) { console.error('[db] finance phase-2 schema migration failed', e); }
            try { ensureAssetWorkflowSchema(_state.db); } catch (e) { console.error('[db] asset workflow schema migration failed', e); }
            try { ensureMarketingSchema(_state.db); } catch (e) { console.error('[db] marketing schema migration failed', e); }
            try { ensureHRSchema(_state.db); } catch (e) { console.error('[db] HR schema migration failed', e); }
            try { ensureITSchema(_state.db); } catch (e) { console.error('[db] IT schema migration failed', e); }
            try { ensureEventsSchema(_state.db); } catch (e) { console.error("[db] Events schema migration failed", e); }
            try { addColumnIfMissing(_state.db, 'event_finance_advances', 'facRef', 'TEXT'); } catch {}
            try { addColumnIfMissing(_state.db, 'event_finance_bills', 'facRef', 'TEXT'); } catch {}
            try { addColumnIfMissing(_state.db, 'purchase_requests', 'facRef', 'TEXT'); } catch {}
            try { backfillDocumentNumbers(_state.db); } catch (e) { console.error('[db] document reference backfill failed', e); }
            try { ensureDestinationSchema(_state.db); } catch (e) { console.error("[db] Destination schema migration failed", e); }
            try { ensureTrainingSchema(_state.db); } catch (e) { console.error("[db] Training schema migration failed", e); }
            saveDb();
          } else {
            _state.db = new SQL.Database();
            runMigrations(_state.db); ensureAdminSchema(_state.db); ensureProjectSchema(_state.db);
            ensureAccountingSchema(_state.db); ensureVATSchema(_state.db); ensurePayrollSchema(_state.db); ensureCRMSchema(_state.db);
            ensureWorkReportsSchema(_state.db); ensureARBankFASchema(_state.db); ensureFinancePhase2Schema(_state.db);
            ensureMyTasksSchema(_state.db);
            ensureAssetWorkflowSchema(_state.db); ensureMarketingSchema(_state.db); ensureHRSchema(_state.db);
            ensureITSchema(_state.db);
            ensureITSchema(_state.db);
            ensureITSchema(_state.db);
            ensureEventsSchema(_state.db);
            ensureDestinationSchema(_state.db);
            ensureTrainingSchema(_state.db);
          }
        } catch {
          _state.db = new SQL.Database();
          runMigrations(_state.db); ensureAdminSchema(_state.db); ensureProjectSchema(_state.db);
          ensureAccountingSchema(_state.db); ensureVATSchema(_state.db); ensurePayrollSchema(_state.db); ensureCRMSchema(_state.db);
          ensureWorkReportsSchema(_state.db); ensureARBankFASchema(_state.db); ensureFinancePhase2Schema(_state.db);
          ensureMyTasksSchema(_state.db);
          ensureAssetWorkflowSchema(_state.db); ensureMarketingSchema(_state.db); ensureHRSchema(_state.db);
            ensureAssetWorkflowSchema(_state.db); ensureMarketingSchema(_state.db); ensureHRSchema(_state.db); ensureEventsSchema(_state.db);
            ensureDestinationSchema(_state.db);
            ensureTrainingSchema(_state.db);
        }
        _state.mtime = dbFileMtime();
        return _state.db;
      } catch (err) {
        // Allow the next caller to retry initialization.
        _state.promise = null;
        throw err;
      }
    })();
  }
  return _state.promise;
}

/**
 * Persist the in-memory database atomically.
 *
 * A direct write to erp.db can leave a truncated file if the process dies
 * mid-write. Write a sibling temp file, fsync it, keep a recent generation as
 * `.bak`, then rename over the live file (atomic on NTFS/POSIX). Any reader
 * therefore sees either the old complete database or the new complete one.
 */
export function saveDb() {
  const db = _state.db;
  if (!db) return;
  ensureDir();
  const buffer = Buffer.from(db.export());
  const tmp = `${DB_PATH}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, buffer);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  // Keep one rolling backup, at most every 10 minutes, so a bad migration can
  // be rolled back without copying on every single write.
  try {
    if (fs.existsSync(DB_PATH) && Date.now() - _state.lastBackup > 10 * 60 * 1000) {
      fs.copyFileSync(DB_PATH, `${DB_PATH}.bak`);
      _state.lastBackup = Date.now();
    }
  } catch { /* backup is best-effort; never block the write */ }
  fs.renameSync(tmp, DB_PATH);
  _state.mtime = dbFileMtime();
}

/*
 * Centralized Admin Panel schema. Idempotent and additive: safe to run on
 * every startup and against existing databases. It never drops or rewrites
 * business data. This is the ONLY place admin schema is defined.
 */
function ensureAdminSchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS erp_settings (
      key TEXT PRIMARY KEY, value TEXT, updatedAt TEXT, updatedBy TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS erp_roles (
      id TEXT PRIMARY KEY, name TEXT UNIQUE, description TEXT,
      permissions TEXT, isSystem INTEGER DEFAULT 0, updatedAt TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS module_registry (
      id TEXT PRIMARY KEY, label TEXT, labelAr TEXT, icon TEXT, color TEXT,
      groupName TEXT, orderIdx INTEGER, enabled INTEGER DEFAULT 1,
      accessRoles TEXT, accessDepts TEXT, componentKey TEXT, isCore INTEGER DEFAULT 0,
      updatedAt TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT,
      details TEXT, ip TEXT, date TEXT
    );`,
    /* The signatures and the stamp for official letters. Every upload is a new row, so an old letter keeps the
       signature it was signed with. Never readable through /api/data. */
    `CREATE TABLE IF NOT EXISTS letter_marks (
      id TEXT PRIMARY KEY, kind TEXT, owner TEXT, image TEXT, at TEXT, by TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_admin_audit_date ON admin_audit_logs(date);`,
    `CREATE INDEX IF NOT EXISTS idx_admin_audit_module ON admin_audit_logs(module);`,
    `CREATE INDEX IF NOT EXISTS idx_module_registry_order ON module_registry(orderIdx);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] admin schema DDL failed:', e); }
  }
}
/*
 * Employee weekly & monthly reporting ("My Work Reports"). Additive &
 * idempotent: the report row keeps the full JSON in `data`, mirrored scalar
 * columns support server-side scoping, duplicate checks, and overdue queries.
 */
function ensureWorkReportsSchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS work_reports (
      id TEXT PRIMARY KEY,
      reportNo TEXT,
      empId TEXT,
      dept TEXT,
      status TEXT,
      periodType TEXT,
      periodKey TEXT,
      periodStart TEXT,
      submittedAt TEXT,
      forwardedAt TEXT,
      decidedAt TEXT,
      managerUsername TEXT,
      updatedAt TEXT,
      data TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_wr_emp ON work_reports(empId);`,
    `CREATE INDEX IF NOT EXISTS idx_wr_status ON work_reports(status);`,
    `CREATE INDEX IF NOT EXISTS idx_wr_period ON work_reports(periodType, periodKey);`,
    `CREATE INDEX IF NOT EXISTS idx_wr_dept ON work_reports(dept);`,
    `CREATE INDEX IF NOT EXISTS idx_wr_manager ON work_reports(managerUsername);`,
    `CREATE TABLE IF NOT EXISTS work_report_config (
      id TEXT PRIMARY KEY, data TEXT, updatedAt TEXT, updatedBy TEXT
    );`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] work-reports schema DDL failed:', e); }
  }
}

/*
 * Marketing module schema. Additive & idempotent: creates the marketing
 * workflow tables and back-fills missing columns on campaigns/social_posts.
 * Never drops business data.
 */
export function ensureMarketingSchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS marketing_requests (
      id TEXT PRIMARY KEY, title TEXT, type TEXT, requester TEXT, dept TEXT,
      purpose TEXT, deliverables TEXT, priority TEXT, requiredDate TEXT,
      estimate REAL, assignedTo TEXT, status TEXT, attachments TEXT,
      comments TEXT, history TEXT, createdAt TEXT, createdBy TEXT, notes TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_mkt_requests_status ON marketing_requests(status);`,
    `CREATE TABLE IF NOT EXISTS marketing_expenses (
      id TEXT PRIMARY KEY, date TEXT, campaignId TEXT, campaignName TEXT,
      category TEXT, vendor TEXT, poRef TEXT, invoiceNo TEXT, description TEXT,
      amount REAL, taxPct REAL, total REAL, currency TEXT, attachments TEXT,
      status TEXT, paymentStatus TEXT, submittedBy TEXT, approver TEXT,
      decisionReason TEXT, budgetId TEXT, history TEXT, createdAt TEXT, notes TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_mkt_expenses_status ON marketing_expenses(status);`,
    `CREATE TABLE IF NOT EXISTS marketing_budgets (
      id TEXT PRIMARY KEY, year TEXT, period TEXT, category TEXT, campaignId TEXT,
      campaignName TEXT, requested REAL, approved REAL, committed REAL, spent REAL,
      type TEXT, justification TEXT, requestedBy TEXT, approvedBy TEXT, status TEXT,
      attachments TEXT, history TEXT, createdAt TEXT, notes TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_mkt_budgets_status ON marketing_budgets(status);`,
    `CREATE TABLE IF NOT EXISTS marketing_media (
      id TEXT PRIMARY KEY, name TEXT, category TEXT, kind TEXT, fileType TEXT,
      size INTEGER, tags TEXT, campaignId TEXT, campaignName TEXT, platform TEXT,
      rights TEXT, copyrightInfo TEXT, expiry TEXT, access TEXT, uploadedBy TEXT,
      uploadDate TEXT, fileData TEXT, archived INTEGER, notes TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS marketing_vendors (
      id TEXT PRIMARY KEY, name TEXT, category TEXT, contactPerson TEXT, email TEXT,
      phone TEXT, services TEXT, contractStatus TEXT, contractExpiry TEXT, notes TEXT, createdAt TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS social_accounts (
      id TEXT PRIMARY KEY, platform TEXT, handle TEXT, status TEXT, notes TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS marketing_approvals (
      id TEXT PRIMARY KEY, refType TEXT, refId TEXT, refTitle TEXT, requester TEXT,
      amount REAL, stage TEXT, decision TEXT, actor TEXT, reason TEXT, date TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_mkt_approvals_ref ON marketing_approvals(refId);`,
    `CREATE TABLE IF NOT EXISTS marketing_activity (
      id TEXT PRIMARY KEY, refType TEXT, refId TEXT, user TEXT, action TEXT, details TEXT, date TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_mkt_activity_ref ON marketing_activity(refId);`,
    `CREATE TABLE IF NOT EXISTS marketing_settings (
      id TEXT PRIMARY KEY, data TEXT
    );`,
    // Marketing V2 (09-Marketing): messages, audiences, contacts, consent, bookings,
    // partner jobs, transfers, reports, comments and monthly figures, one JSON row each.
    `CREATE TABLE IF NOT EXISTS marketing_records (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL, createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_mkt_records_kind ON marketing_records(kind);`,
    `CREATE TABLE IF NOT EXISTS marketing_files (
      id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT, size INTEGER,
      uploadedBy TEXT, uploadedAt TEXT, content BLOB
    );`,
    `CREATE INDEX IF NOT EXISTS idx_mkt_files_record ON marketing_files(recordId);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] marketing schema DDL failed:', e); }
  }
  // The base ERP schema may not have created these on every init path
  // (e.g. legacy DB files) — create them idempotently so the Marketing
  // module's own tables always come with their foundations.
  try {
    db.run(`CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY, name TEXT, type TEXT, dept TEXT, budget REAL,
      spent REAL, startDate TEXT, endDate TEXT, status TEXT, desc TEXT,
      roi REAL, notes TEXT
    );`);
    db.run(`CREATE TABLE IF NOT EXISTS social_posts (
      id TEXT PRIMARY KEY, platform TEXT, content TEXT, scheduledDate TEXT,
      postedDate TEXT, status TEXT, engagement INTEGER, notes TEXT
    );`);
  } catch (e) {
    console.error('[db] marketing base tables creation failed:', e);
  }
  // Extend campaigns with workflow columns (owned by the Marketing module).
  addColumnIfMissing(db, 'campaigns', 'owner', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'priority', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'category', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'channel', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'channels', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'team', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'targets', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'objectives', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'audience', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'market', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'plannedBudget', 'REAL');
  addColumnIfMissing(db, 'campaigns', 'approvedBudget', 'REAL');
  addColumnIfMissing(db, 'campaigns', 'leads', 'INTEGER');
  addColumnIfMissing(db, 'campaigns', 'attachments', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'history', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'archived', 'INTEGER');
  addColumnIfMissing(db, 'campaigns', 'createdBy', 'TEXT');
  addColumnIfMissing(db, 'campaigns', 'updatedAt', 'TEXT');
  // Extend social_posts with the composer/workflow columns.
  addColumnIfMissing(db, 'social_posts', 'title', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'campaignId', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'campaignName', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'account', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'owner', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'reviewer', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'scheduledTime', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'hashtags', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'cta', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'destinationUrl', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'metrics', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'attachments', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'history', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'createdBy', 'TEXT');
  addColumnIfMissing(db, 'social_posts', 'updatedAt', 'TEXT');
  // The V2 pages keep the fields these tables have no column for in one JSON column.
  for (const table of ['campaigns', 'social_posts', 'marketing_requests', 'marketing_expenses', 'marketing_budgets', 'marketing_media', 'marketing_vendors']) {
    addColumnIfMissing(db, table, 'data', 'TEXT');
  }
  addColumnIfMissing(db, 'marketing_media', 'status', 'TEXT');
  addColumnIfMissing(db, 'marketing_vendors', 'status', 'TEXT');
}

/*
 * Odoo-style project costing schema. Additive & idempotent: creates the
 * cost/approval/activity tables and back-fills any missing columns on the
 * existing projects / project_tasks tables. Never drops business data.
 */
function addColumnIfMissing(db: SqlJsDatabase, table: string, column: string, type: string) {
  try {
    const info = db.exec(`PRAGMA table_info("${table}")`);
    const cols = info.length ? info[0].values.map(r => String(r[1])) : [];
    if (!cols.includes(column)) db.run(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${type}`);
  } catch (e) {
    console.error(`[db] add column ${table}.${column} failed`, e);
  }
}

/** The Strategy registers. Additive, so older databases keep their rows. */
export function ensureStrategySchema(db: SqlJsDatabase) {
  db.run(`CREATE TABLE IF NOT EXISTS strategy_goals (
    id TEXT PRIMARY KEY, title TEXT, desc TEXT, owner TEXT, ownerDept TEXT,
    startDate TEXT, endDate TEXT, status TEXT, progress INTEGER, priority TEXT,
    createdAt TEXT, updatedAt TEXT, departmentId TEXT, alignment TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS strategy_initiatives (
    id TEXT PRIMARY KEY, goalId TEXT, name TEXT, desc TEXT, lead TEXT,
    department TEXT, budget REAL, spent REAL, startDate TEXT, endDate TEXT,
    status TEXT, progress INTEGER, priority TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS strategy_kpis (
    id TEXT PRIMARY KEY, name TEXT, goalId TEXT, targetValue REAL,
    currentValue REAL, unit TEXT, owner TEXT, ownerDept TEXT, frequency TEXT,
    trend TEXT, achievementPct REAL, monthlyValues TEXT, months TEXT, year INTEGER
  );`);

  /* KPI catalogue (additive): one record per official indicator, with the
     pillar it serves, its owning unit and the readings it is measured by. */
  const strategyKpiColumns: [string, string][] = [
    ['code', 'TEXT'], ['pillar', 'TEXT'], ['unitName', 'TEXT'], ['direction', 'TEXT'],
    ['source', 'TEXT'], ['jdRef', 'TEXT'], ['description', 'TEXT'], ['status', 'TEXT'],
    ['lastReading', 'TEXT'], ['updatedAt', 'TEXT'],
  ];
  for (const [column, type] of strategyKpiColumns) addColumnIfMissing(db, 'strategy_kpis', column, type);
  db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_skpi_code ON strategy_kpis(code);`);

  db.run(`CREATE TABLE IF NOT EXISTS strategy_kpi_readings (
    id TEXT PRIMARY KEY, kpiId TEXT, period TEXT, value REAL, evidence TEXT, note TEXT,
    enteredBy TEXT, enteredAt TEXT, status TEXT, reviewedBy TEXT, reviewedAt TEXT, reviewNote TEXT
  );`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_skpir_kpi ON strategy_kpi_readings(kpiId);`);

  // Strategy local types
  db.run(`CREATE TABLE IF NOT EXISTS biz_processes (
    id TEXT PRIMARY KEY, name TEXT, dept TEXT, owner TEXT, desc TEXT,
    inputs TEXT, outputs TEXT, status TEXT, efficiency REAL, sla REAL,
    slaCompliance REAL, cycleTime REAL, updated TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS improvements (
    id TEXT PRIMARY KEY, title TEXT, currentSituation TEXT, proposedImprovement TEXT,
    expectedBenefits TEXT, dept TEXT, costSaving REAL, status TEXT, created TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS risks (
    id TEXT PRIMARY KEY, name TEXT, category TEXT, level TEXT,
    probability INTEGER, impact INTEGER, owner TEXT, mitigation TEXT, status TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS innovations (
    id TEXT PRIMARY KEY, title TEXT, idea TEXT, submitter TEXT, dept TEXT,
    benefits TEXT, status TEXT, created TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS op_plans (
    id TEXT PRIMARY KEY, dept TEXT, activity TEXT, planned INTEGER,
    completed INTEGER, delayed INTEGER, cancelled INTEGER, month TEXT
  );`);
  // Fields the Strategy screens save that the first tables did not hold (Dec 2026).
  addColumnIfMissing(db, 'strategy_goals', 'description', 'TEXT');
  addColumnIfMissing(db, 'strategy_initiatives', 'description', 'TEXT');
  addColumnIfMissing(db, 'risks', 'impactDesc', 'TEXT');
  addColumnIfMissing(db, 'risks', 'procedures', 'TEXT');
  addColumnIfMissing(db, 'risks', 'followUp', 'TEXT');
  // The Strategy V2 pages (24 Dec 2026): actions, reviews, criteria and targets are records; fields without a column go to `data`.
  db.run(`CREATE TABLE IF NOT EXISTS strategy_records (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', createdAt TEXT NOT NULL DEFAULT ''
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_strategy_records_kind ON strategy_records(kind);');
  db.run(`CREATE TABLE IF NOT EXISTS strategy_files (
    id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0,
    uploadedBy TEXT, uploadedAt TEXT, content BLOB NOT NULL
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_strategy_files_record ON strategy_files(recordId);');
  db.run(`CREATE TABLE IF NOT EXISTS strategy_audit_log (
    id TEXT PRIMARY KEY, action TEXT, entity TEXT, entityId TEXT, user TEXT, date TEXT, details TEXT
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_strategy_audit_entity ON strategy_audit_log(entityId);');
  for (const table of ['strategy_goals', 'strategy_initiatives', 'strategy_kpis', 'strategy_kpi_readings', 'risks', 'biz_processes']) addColumnIfMissing(db, table, 'data', 'TEXT');
}

/** The Services registers. Fields without a column of their own go to `data` (V2 pages, 24 Dec 2026). */
export function ensureServicesSchema(db: SqlJsDatabase) {
  db.run(`CREATE TABLE IF NOT EXISTS permits (
    id TEXT PRIMARY KEY, type TEXT, category TEXT, company TEXT, tradeLicense TEXT,
    permitNo TEXT, contact TEXT, email TEXT, mobile TEXT, activities TEXT,
    expiryDate TEXT, attachments TEXT, status TEXT, submittedDate TEXT,
    issuedDate TEXT, paymentDate TEXT, notes TEXT, revenue REAL, invoice TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS service_event_permits (
    id TEXT PRIMARY KEY, eventName TEXT, eventDate TEXT, location TEXT, organizer TEXT,
    participants INTEGER, emergencyContact TEXT, attachments TEXT, status TEXT,
    submittedDate TEXT, issuedDate TEXT, notes TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS service_guides (
    id TEXT PRIMARY KEY, name TEXT, emiratesId TEXT, nationality TEXT, mobile TEXT,
    specialization TEXT, experience REAL, attachments TEXT, status TEXT,
    registeredDate TEXT, expiryDate TEXT, notes TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS service_tourism_companies (
    id TEXT PRIMARY KEY, name TEXT, licenseNo TEXT, contact TEXT, email TEXT, status TEXT,
    registeredDate TEXT, permits INTEGER, guides INTEGER
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS service_gov_requests (
    id TEXT PRIMARY KEY, entity TEXT, contactPerson TEXT, email TEXT, requestType TEXT,
    description TEXT, status TEXT, submittedDate TEXT, completedDate TEXT,
    assignedTo TEXT, response TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS service_complaints (
    id TEXT PRIMARY KEY, name TEXT, mobile TEXT, email TEXT, category TEXT,
    description TEXT, location TEXT, attachment TEXT, status TEXT, assignedDept TEXT,
    investigation TEXT, response TEXT, submittedDate TEXT, closedDate TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS services_records (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', createdAt TEXT NOT NULL DEFAULT ''
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_services_records_kind ON services_records(kind);');
  db.run(`CREATE TABLE IF NOT EXISTS services_files (
    id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0,
    uploadedBy TEXT, uploadedAt TEXT, content BLOB NOT NULL
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_services_files_record ON services_files(recordId);');
  db.run(`CREATE TABLE IF NOT EXISTS services_audit_log (
    id TEXT PRIMARY KEY, action TEXT, entity TEXT, entityId TEXT, user TEXT, date TEXT, details TEXT
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_services_audit_entity ON services_audit_log(entityId);');
  for (const table of ['permits', 'service_event_permits', 'service_guides', 'service_tourism_companies', 'service_gov_requests', 'service_complaints']) addColumnIfMissing(db, table, 'data', 'TEXT');
}

/** Administration: directives, decisions, circulars, committees, rooms, visitors, travel, gifts, contracts, contacts and the automation rules. */
export function ensureOfficeSchema(db: SqlJsDatabase) {
  db.run(`CREATE TABLE IF NOT EXISTS office_records (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, code TEXT NOT NULL DEFAULT '', data TEXT NOT NULL DEFAULT '{}', createdAt TEXT NOT NULL DEFAULT ''
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_office_records_kind ON office_records(kind);');
  db.run(`CREATE TABLE IF NOT EXISTS office_reads (
    id TEXT PRIMARY KEY, recordId TEXT NOT NULL, username TEXT NOT NULL, at TEXT NOT NULL DEFAULT ''
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_office_reads_record ON office_reads(recordId);');
  db.run(`CREATE TABLE IF NOT EXISTS office_files (
    id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0,
    uploadedBy TEXT, uploadedAt TEXT, content BLOB NOT NULL
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_office_files_record ON office_files(recordId);');
}

/** Organization: catalogue services, budget transfers, the approval ledger and report plans. Requests stay in `requests`. */
export function ensureOrgSchema(db: SqlJsDatabase) {
  db.run(`CREATE TABLE IF NOT EXISTS org_records (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', createdAt TEXT NOT NULL DEFAULT ''
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_org_records_kind ON org_records(kind);');
  db.run(`CREATE TABLE IF NOT EXISTS org_files (
    id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0,
    uploadedBy TEXT, uploadedAt TEXT, content BLOB NOT NULL
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_org_files_record ON org_files(recordId);');
  db.run(`CREATE TABLE IF NOT EXISTS org_audit_log (
    id TEXT PRIMARY KEY, action TEXT, entity TEXT, entityId TEXT, user TEXT, date TEXT, details TEXT
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_org_audit_entity ON org_audit_log(entityId);');
  // The Finance page reads and writes this register, but no database had it yet.
  db.run(`CREATE TABLE IF NOT EXISTS finance_budget_history (
    id TEXT PRIMARY KEY, budgetId TEXT, date TEXT, requestId TEXT, amount REAL, department TEXT, action TEXT, description TEXT, approvedBy TEXT, data TEXT
  );`);
}

/** My workspace: a person's own calendar entries and alert settings. The work itself stays in the registers. */
export function ensureWorkspaceSchema(db: SqlJsDatabase) {
  db.run(`CREATE TABLE IF NOT EXISTS workspace_records (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, owner TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', createdAt TEXT NOT NULL DEFAULT ''
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_workspace_records_owner ON workspace_records(owner, kind);');
  db.run(`CREATE TABLE IF NOT EXISTS workspace_audit_log (
    id TEXT PRIMARY KEY, action TEXT, entity TEXT, entityId TEXT, user TEXT, date TEXT, details TEXT
  );`);
}

export function ensureExplorationSchema(db: SqlJsDatabase) {
  db.run(`CREATE TABLE IF NOT EXISTS exploration_missions (
    id TEXT PRIMARY KEY, title TEXT, type TEXT, teamLead TEXT, teamMembers TEXT,
    goals TEXT, targetArea TEXT, status TEXT, progress REAL, startDate TEXT, endDate TEXT,
    budget REAL, actualCost REAL, notes TEXT, findings TEXT, description TEXT, files TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS exploration_sites (
    id TEXT PRIMARY KEY, missionId TEXT, name TEXT, type TEXT, gpsLat REAL, gpsLng REAL,
    difficulty TEXT, distance REAL, elevation REAL, terrain TEXT, safetyRisk TEXT,
    description TEXT, flora TEXT, fauna TEXT, culturalSignificance TEXT, protection TEXT,
    status TEXT, submittedAt TEXT, approvedAt TEXT, waterAccess INTEGER,
    emergencyAccess TEXT, seasonality TEXT, restrictions TEXT, files TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS exploration_petroglyphs (
    id TEXT PRIMARY KEY, siteId TEXT, name TEXT, image TEXT, description TEXT,
    eraEstimate TEXT, significance TEXT, condition TEXT, dimensions TEXT, material TEXT,
    discoveredAt TEXT, researcher TEXT, files TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS exploration_reports (
    id TEXT PRIMARY KEY, missionId TEXT, author TEXT, date TEXT, content TEXT,
    gpsLat REAL, gpsLng REAL, hazards TEXT, weather TEXT, visibility TEXT,
    photos TEXT, notes TEXT, files TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS exploration_media (
    id TEXT PRIMARY KEY, siteId TEXT, type TEXT, dataUrl TEXT, caption TEXT, tags TEXT,
    uploadedAt TEXT, photographer TEXT, resolution TEXT, size REAL, description TEXT, files TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS exploration_team (
    id TEXT PRIMARY KEY, name TEXT, role TEXT, expertise TEXT, phone TEXT, active INTEGER,
    missions INTEGER, certs TEXT, description TEXT, files TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS exploration_warnings (
    id TEXT PRIMARY KEY, title TEXT, person TEXT, date TEXT, reason TEXT, issuedBy TEXT,
    file TEXT, fileName TEXT
  );`);
  db.run(`CREATE TABLE IF NOT EXISTS exploration_fines (
    id TEXT PRIMARY KEY, title TEXT, person TEXT, date TEXT, amount REAL, reason TEXT,
    issuedBy TEXT, file TEXT, fileName TEXT
  );`);
  // The V2 pages (24 Dec 2026): check-ins, checks, incidents, kit and budget are records; fields without a column go to `data`.
  db.run(`CREATE TABLE IF NOT EXISTS exploration_records (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', createdAt TEXT NOT NULL DEFAULT ''
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_exploration_records_kind ON exploration_records(kind);');
  db.run(`CREATE TABLE IF NOT EXISTS exploration_files (
    id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0,
    uploadedBy TEXT, uploadedAt TEXT, content BLOB NOT NULL
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_exploration_files_record ON exploration_files(recordId);');
  db.run(`CREATE TABLE IF NOT EXISTS exploration_audit_log (
    id TEXT PRIMARY KEY, action TEXT, entity TEXT, entityId TEXT, user TEXT, date TEXT, details TEXT
  );`);
  db.run('CREATE INDEX IF NOT EXISTS idx_exploration_audit_entity ON exploration_audit_log(entityId);');
  for (const table of ['exploration_missions', 'exploration_sites', 'exploration_petroglyphs', 'exploration_reports', 'exploration_media', 'exploration_team', 'exploration_warnings', 'exploration_fines']) addColumnIfMissing(db, table, 'data', 'TEXT');
}

export function ensureProjectSchema(db: SqlJsDatabase) {
  // The dashboard cards of each department at the end of each day (lib/dept-dash/daily.ts).
  db.run(`CREATE TABLE IF NOT EXISTS dept_daily_figures (
    date TEXT NOT NULL, dept TEXT NOT NULL, fiscalYear INTEGER NOT NULL, figures TEXT NOT NULL, updatedAt TEXT NOT NULL, PRIMARY KEY (date, dept)
  )`);
  // The monthly report of each department, written once (lib/dept-dash/monthly.ts).
  db.run(`CREATE TABLE IF NOT EXISTS dept_monthly_reports (
    month TEXT NOT NULL, dept TEXT NOT NULL, data TEXT NOT NULL, createdAt TEXT NOT NULL, PRIMARY KEY (month, dept)
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS project_workspace_records (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, recordId TEXT NOT NULL, projectId TEXT NOT NULL, data TEXT NOT NULL, version INTEGER NOT NULL
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS project_workspace_files (
    id TEXT PRIMARY KEY, projectId TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL,
    uploadedBy TEXT, uploadedAt TEXT, content BLOB
  )`);
  db.run('CREATE INDEX IF NOT EXISTS project_workspace_records_project ON project_workspace_records(projectId)');
  db.run('CREATE INDEX IF NOT EXISTS project_workspace_files_project ON project_workspace_files(projectId)');
  const ddl = [
    `CREATE TABLE IF NOT EXISTS project_costs (
      id TEXT PRIMARY KEY, projectId TEXT, description TEXT, category TEXT,
      qty REAL, uom TEXT, unitPrice REAL, discountPct REAL, discountAmount REAL,
      vatPct REAL, vatAmount REAL, subtotal REAL, taxable REAL, total REAL,
      supplier TEXT, poRef TEXT, invoiceRef TEXT, expenseDate TEXT,
      paymentStatus TEXT, attachmentRef TEXT, notes TEXT, approvalStatus TEXT,
      enteredBy TEXT, createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_project_costs_project ON project_costs(projectId);`,
    `CREATE TABLE IF NOT EXISTS project_approvals (
      id TEXT PRIMARY KEY, projectId TEXT, refType TEXT, refId TEXT, action TEXT,
      actor TEXT, actorRole TEXT, reason TEXT, date TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_project_approvals_project ON project_approvals(projectId);`,
    `CREATE TABLE IF NOT EXISTS project_activity (
      id TEXT PRIMARY KEY, projectId TEXT, user TEXT, action TEXT, details TEXT, date TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_project_activity_project ON project_activity(projectId);`,
    `CREATE TABLE IF NOT EXISTS project_reviews (
      id TEXT PRIMARY KEY, projectId TEXT, stageId TEXT, stageName TEXT, action TEXT,
      actor TEXT, actorRole TEXT, reason TEXT, comment TEXT, fromStage TEXT,
      toStage TEXT, fromStatus TEXT, toStatus TEXT, date TEXT,
      prevValue TEXT, newValue TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_project_reviews_project ON project_reviews(projectId);`,
    `CREATE TABLE IF NOT EXISTS project_change_requests (
      id TEXT PRIMARY KEY, projectId TEXT, type TEXT, title TEXT, description TEXT,
      requestedBy TEXT, requestedAt TEXT, impactScope TEXT, impactSchedule TEXT,
      impactBudget TEXT, impactRisk TEXT, proposedStartDate TEXT, proposedEndDate TEXT,
      proposedBudget REAL, originalValues TEXT, newValues TEXT, status TEXT,
      decidedBy TEXT, decidedAt TEXT, decisionReason TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_project_change_requests_project ON project_change_requests(projectId);`,
    // Project finance gate: Finance proposes, verifies and releases a ceiling taken
    // from a real finance_budgets row. Amounts are whole cents, like event finance.
    `CREATE TABLE IF NOT EXISTS project_finance_allocations (
      projectId TEXT PRIMARY KEY NOT NULL, budgetId TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0),
      status TEXT NOT NULL DEFAULT 'Proposed', remarks TEXT NOT NULL DEFAULT '',
      verifiedBy TEXT NOT NULL DEFAULT '', verifiedDate TEXT NOT NULL DEFAULT '',
      releasedBy TEXT NOT NULL DEFAULT '', releasedDate TEXT NOT NULL DEFAULT '',
      settlementStatus TEXT NOT NULL DEFAULT 'Open', closedBy TEXT NOT NULL DEFAULT '',
      closedDate TEXT NOT NULL DEFAULT ''
    );`,
    `CREATE TABLE IF NOT EXISTS project_finance_allocation_versions (
      id TEXT PRIMARY KEY NOT NULL, projectId TEXT NOT NULL, revisionNo INTEGER NOT NULL,
      budgetId TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Proposed', remarks TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL DEFAULT '', createdBy TEXT NOT NULL DEFAULT '', createdDate TEXT NOT NULL DEFAULT '',
      verifiedBy TEXT NOT NULL DEFAULT '', releasedBy TEXT NOT NULL DEFAULT '', releasedDate TEXT NOT NULL DEFAULT ''
    );`,
    `CREATE INDEX IF NOT EXISTS idx_pfav_project ON project_finance_allocation_versions(projectId);`,
    // An LPO belongs to one module: the key is shared with event_finance_lpos, so a
    // purchase can never be counted against both an event and a project.
    `CREATE TABLE IF NOT EXISTS project_finance_lpos (
      lpoKey TEXT PRIMARY KEY NOT NULL, projectId TEXT NOT NULL, linkedBy TEXT NOT NULL DEFAULT '', linkedAt TEXT NOT NULL DEFAULT ''
    );`,
    `CREATE INDEX IF NOT EXISTS idx_pflpo_project ON project_finance_lpos(projectId);`,
    // Projects V2 phase 1: scored project requests and the risk/issue register.
    // Both are additive; existing project tables are untouched.
    `CREATE TABLE IF NOT EXISTS project_requests (
      id TEXT PRIMARY KEY, ref TEXT, title TEXT, description TEXT, dept TEXT, requestedBy TEXT,
      estimate REAL, fitScore INTEGER, valueScore INTEGER, riskScore INTEGER, urgencyScore INTEGER,
      totalScore INTEGER, rank INTEGER, status TEXT, submittedAt TEXT, decidedAt TEXT, decidedBy TEXT,
      decisionReason TEXT, projectId TEXT, isDeleted INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_preq_status ON project_requests(status);`,
    `CREATE TABLE IF NOT EXISTS project_risks (
      id TEXT PRIMARY KEY, ref TEXT, projectId TEXT, type TEXT, title TEXT, description TEXT,
      likelihood TEXT, impact TEXT, score INTEGER, owner TEXT, plan TEXT, reviewDate TEXT,
      escalated INTEGER DEFAULT 0, escalatedAt TEXT, escalatedBy TEXT, status TEXT, decisions TEXT,
      createdBy TEXT, createdDate TEXT, closedDate TEXT, isDeleted INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_prisk_project ON project_risks(projectId);`,
    `CREATE INDEX IF NOT EXISTS idx_prisk_status ON project_risks(status);`,
    // Projects V2 phase 2: milestones (baseline vs forecast, slip days) and
    // weekly timesheets (hours flow to project_tasks.actualHrs on approve).
    // Both are additive; existing project tables are untouched.
    `CREATE TABLE IF NOT EXISTS project_milestones (
      id TEXT PRIMARY KEY, ref TEXT, projectId TEXT, name TEXT, phase TEXT,
      baselineDate TEXT, forecastDate TEXT, actualDate TEXT, owner TEXT,
      status TEXT, critical INTEGER DEFAULT 0, isDeleted INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_pms_project ON project_milestones(projectId);`,
    `CREATE INDEX IF NOT EXISTS idx_pms_status ON project_milestones(status);`,
    `CREATE TABLE IF NOT EXISTS project_timesheets (
      id TEXT PRIMARY KEY, ref TEXT, projectId TEXT, taskId TEXT, person TEXT,
      weekStart TEXT, hours REAL, description TEXT, status TEXT,
      approvedBy TEXT, approvedAt TEXT, isDeleted INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS pts_project ON project_timesheets(projectId);`,
    `CREATE INDEX IF NOT EXISTS pts_status ON project_timesheets(status);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] project schema DDL failed:', e); }
  }
  // Projects V2: form fields the design asks for (additive).
  addColumnIfMissing(db, 'project_requests', 'benefit', 'TEXT');
  addColumnIfMissing(db, 'project_requests', 'months', 'REAL');
  addColumnIfMissing(db, 'project_requests', 'teamNeeded', 'TEXT');
  addColumnIfMissing(db, 'project_requests', 'createdDate', 'TEXT');
  addColumnIfMissing(db, 'project_risks', 'resolution', 'TEXT');
  addColumnIfMissing(db, 'project_milestones', 'dependsOn', 'TEXT');
  addColumnIfMissing(db, 'project_milestones', 'paymentLink', 'TEXT');
  addColumnIfMissing(db, 'project_timesheets', 'reason', 'TEXT');
  addColumnIfMissing(db, 'project_workspace_files', 'recordId', 'TEXT');
  addColumnIfMissing(db, 'project_costs', 'budget', 'REAL');
  addColumnIfMissing(db, 'project_costs', 'committed', 'REAL');
  addColumnIfMissing(db, 'project_costs', 'paidAmount', 'REAL');
  addColumnIfMissing(db, 'project_costs', 'retentionPct', 'REAL');
  addColumnIfMissing(db, 'project_costs', 'retentionReleased', 'INTEGER');
  // Extend projects with Odoo budgeting columns.
  addColumnIfMissing(db, 'projects', 'estimatedBudget', 'REAL');
  addColumnIfMissing(db, 'projects', 'approvedBudget', 'REAL');
  addColumnIfMissing(db, 'projects', 'currency', 'TEXT');
  addColumnIfMissing(db, 'projects', 'owner', 'TEXT');
  addColumnIfMissing(db, 'projects', 'actualStartDate', 'TEXT');
  addColumnIfMissing(db, 'projects', 'actualEndDate', 'TEXT');
  addColumnIfMissing(db, 'projects', 'approvalStatus', 'TEXT');
  addColumnIfMissing(db, 'projects', 'createdBy', 'TEXT');
  addColumnIfMissing(db, 'projects', 'updatedBy', 'TEXT');
  // Base projects table predates several fields the UI edits; back-fill them so
  // project edits (PM, category, client, team, ...) survive server persistence.
  addColumnIfMissing(db, 'projects', 'code', 'TEXT');
  addColumnIfMissing(db, 'projects', 'pm', 'TEXT');
  addColumnIfMissing(db, 'projects', 'category', 'TEXT');
  addColumnIfMissing(db, 'projects', 'client', 'TEXT');
  addColumnIfMissing(db, 'projects', 'riskLevel', 'TEXT');
  addColumnIfMissing(db, 'projects', 'team', 'TEXT');
  addColumnIfMissing(db, 'projects', 'objectives', 'TEXT');
  addColumnIfMissing(db, 'projects', 'deliverables', 'TEXT');
  addColumnIfMissing(db, 'projects', 'completion', 'REAL');
  addColumnIfMissing(db, 'projects', 'color', 'TEXT');
  addColumnIfMissing(db, 'projects', 'actualBudget', 'REAL');
  addColumnIfMissing(db, 'projects', 'phase', 'TEXT');
  addColumnIfMissing(db, 'projects', 'phaseProgress', 'TEXT');
  // Phase 1: project record + approval workflow columns.
  addColumnIfMissing(db, 'projects', 'projectNumber', 'TEXT');
  addColumnIfMissing(db, 'projects', 'justification', 'TEXT');
  addColumnIfMissing(db, 'projects', 'scope', 'TEXT');
  addColumnIfMissing(db, 'projects', 'successCriteria', 'TEXT');
  addColumnIfMissing(db, 'projects', 'sponsor', 'TEXT');
  addColumnIfMissing(db, 'projects', 'baselineStartDate', 'TEXT');
  addColumnIfMissing(db, 'projects', 'baselineEndDate', 'TEXT');
  addColumnIfMissing(db, 'projects', 'strategicRef', 'TEXT');
  addColumnIfMissing(db, 'projects', 'risks', 'TEXT');
  addColumnIfMissing(db, 'projects', 'workflowStage', 'TEXT');
  addColumnIfMissing(db, 'projects', 'workflowHistory', 'TEXT');
  addColumnIfMissing(db, 'projects', 'currentApprover', 'TEXT');
  addColumnIfMissing(db, 'projects', 'submittedBy', 'TEXT');
  addColumnIfMissing(db, 'projects', 'submittedAt', 'TEXT');
  addColumnIfMissing(db, 'projects', 'returnedReason', 'TEXT');
  addColumnIfMissing(db, 'projects', 'returnedBy', 'TEXT');
  addColumnIfMissing(db, 'projects', 'rejectionReason', 'TEXT');
  addColumnIfMissing(db, 'projects', 'cancelledReason', 'TEXT');
  addColumnIfMissing(db, 'projects', 'holdReason', 'TEXT');
  addColumnIfMissing(db, 'projects', 'closureNote', 'TEXT');
  addColumnIfMissing(db, 'projects', 'closureApprovedBy', 'TEXT');
  addColumnIfMissing(db, 'projects', 'closureApprovedAt', 'TEXT');
  addColumnIfMissing(db, 'projects', 'sentBackCount', 'INTEGER');
  // F1–F7: governance columns for the extended project record.
  addColumnIfMissing(db, 'projects', 'strategicAlignment', 'TEXT');
  addColumnIfMissing(db, 'projects', 'approverDueDate', 'TEXT');
  addColumnIfMissing(db, 'projects', 'assignedApprover', 'TEXT');
  addColumnIfMissing(db, 'projects', 'delegatedTo', 'TEXT');
  addColumnIfMissing(db, 'projects', 'delegatedBy', 'TEXT');
  addColumnIfMissing(db, 'projects', 'delegatedUntil', 'TEXT');
  addColumnIfMissing(db, 'projects', 'escalationLevel', 'INTEGER');
  addColumnIfMissing(db, 'projects', 'reassignmentReason', 'TEXT');
  addColumnIfMissing(db, 'projects', 'lastReassignedAt', 'TEXT');
  addColumnIfMissing(db, 'projects', 'slaBreachCount', 'INTEGER');
  addColumnIfMissing(db, 'projects', 'escalatedBy', 'TEXT');
  addColumnIfMissing(db, 'projects', 'escalatedAt', 'TEXT');
  addColumnIfMissing(db, 'projects', 'escalationReason', 'TEXT');
  addColumnIfMissing(db, 'projects', 'fundingSource', 'TEXT');
  addColumnIfMissing(db, 'projects', 'costType', 'TEXT');
  addColumnIfMissing(db, 'projects', 'budgetBreakdown', 'TEXT');
  addColumnIfMissing(db, 'projects', 'procurementRequired', 'TEXT');
  addColumnIfMissing(db, 'projects', 'procurementNotes', 'TEXT');
  addColumnIfMissing(db, 'projects', 'budgetBaseline', 'REAL');
  addColumnIfMissing(db, 'projects', 'baselineLocked', 'TEXT');
  addColumnIfMissing(db, 'projects', 'pendingBudgetIncrease', 'TEXT');
  addColumnIfMissing(db, 'projects', 'baselineScope', 'TEXT');
  addColumnIfMissing(db, 'projects', 'baselineMilestones', 'TEXT');
  addColumnIfMissing(db, 'projects', 'baselineKpis', 'TEXT');
  addColumnIfMissing(db, 'projects', 'baselineSetAt', 'TEXT');
  addColumnIfMissing(db, 'projects', 'scheduleSetAt', 'TEXT');
  addColumnIfMissing(db, 'projects', 'changeRequestCount', 'INTEGER');
  addColumnIfMissing(db, 'projects', 'kpiTargets', 'TEXT');
  addColumnIfMissing(db, 'projects', 'kpiActuals', 'TEXT');
  addColumnIfMissing(db, 'projects', 'forecastCost', 'REAL');
  addColumnIfMissing(db, 'projects', 'finalDeliverables', 'TEXT');
  addColumnIfMissing(db, 'projects', 'acceptanceEvidence', 'TEXT');
  addColumnIfMissing(db, 'projects', 'actualFinalCost', 'REAL');
  addColumnIfMissing(db, 'projects', 'lessonsLearned', 'TEXT');
  addColumnIfMissing(db, 'projects', 'outstandingIssues', 'TEXT');
  addColumnIfMissing(db, 'projects', 'sponsorSignOff', 'TEXT');
  addColumnIfMissing(db, 'projects', 'sponsorSignedAt', 'TEXT');
  addColumnIfMissing(db, 'projects', 'benefitsAchieved', 'TEXT');
  addColumnIfMissing(db, 'projects', 'benefitsReviewedAt', 'TEXT');
  // Extend project_tasks so rich task fields survive server persistence.
  addColumnIfMissing(db, 'project_tasks', 'title', 'TEXT');
  addColumnIfMissing(db, 'project_tasks', 'description', 'TEXT');
  addColumnIfMissing(db, 'project_tasks', 'dueDate', 'TEXT');
  addColumnIfMissing(db, 'project_tasks', 'assigneeUsername', 'TEXT');
  addColumnIfMissing(db, 'project_tasks', 'assigneeEmployeeId', 'TEXT');
  addColumnIfMissing(db, 'project_tasks', 'assignmentVersion', 'INTEGER DEFAULT 0');
  addColumnIfMissing(db, 'project_tasks', 'isDeleted', 'INTEGER DEFAULT 0');
  addColumnIfMissing(db, 'project_tasks', 'deliverableId', 'TEXT');
  // The back-fill needs both columns; a database without project_tasks must still
  // receive the columns and finance-gate tables below.
  const taskColumns = tableColumns(db, 'project_tasks');
  if (taskColumns.includes('dueDate') && taskColumns.includes('endDate')) {
    db.run("UPDATE project_tasks SET dueDate = endDate WHERE dueDate IS NULL AND endDate IS NOT NULL");
  }
  addColumnIfMissing(db, 'project_tasks', 'task', 'TEXT');
  addColumnIfMissing(db, 'project_tasks', 'estimatedHrs', 'REAL');
  addColumnIfMissing(db, 'project_tasks', 'actualHrs', 'REAL');
  addColumnIfMissing(db, 'project_tasks', 'estCost', 'REAL');
  addColumnIfMissing(db, 'project_tasks', 'actualCost', 'REAL');
  addColumnIfMissing(db, 'project_tasks', 'phase', 'TEXT');
  addColumnIfMissing(db, 'project_tasks', 'parentTaskId', 'TEXT');
  addColumnIfMissing(db, 'project_tasks', 'isSubtask', 'INTEGER');
  addColumnIfMissing(db, 'project_tasks', 'dependencies', 'TEXT');
  addColumnIfMissing(db, 'project_tasks', 'attachments', 'TEXT');
  addColumnIfMissing(db, 'project_tasks', 'comments', 'TEXT');
  // F6: audit trail columns. The table predates prev/new value capture, so the
  // CREATE IF NOT EXISTS above does not add them — back-fill on existing DBs.
  addColumnIfMissing(db, 'project_reviews', 'prevValue', 'TEXT');
  addColumnIfMissing(db, 'project_reviews', 'newValue', 'TEXT');
  // F4 change-request columns that may be missing on older databases.
  addColumnIfMissing(db, 'project_change_requests', 'originalValues', 'TEXT');
  addColumnIfMissing(db, 'project_change_requests', 'newValues', 'TEXT');
  addColumnIfMissing(db, 'project_change_requests', 'decidedBy', 'TEXT');
  addColumnIfMissing(db, 'project_change_requests', 'decidedAt', 'TEXT');
  addColumnIfMissing(db, 'project_change_requests', 'decisionReason', 'TEXT');
}

function runMigrations(db: SqlJsDatabase) {
  // Enable WAL mode for better performance
  db.run("PRAGMA journal_mode=WAL;");

  // Core tables
  db.run(`CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY, name TEXT, email TEXT, phone TEXT, dept TEXT, role TEXT,
    employeeId TEXT, designation TEXT, joinDate TEXT, status TEXT, avatar TEXT,
    accessLevel TEXT, skills TEXT, emergencyContact TEXT, nationality TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, username TEXT UNIQUE, name TEXT, email TEXT, role TEXT,
    avatar TEXT, dept TEXT, password TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS assets (
    id TEXT PRIMARY KEY, name TEXT, cat TEXT, subcat TEXT, dept TEXT, location TEXT,
    status TEXT, condition TEXT, value REAL, purchaseDate TEXT, purchaseCost REAL,
    supplier TEXT, warranty TEXT, assignedTo TEXT, assignedEmp TEXT, qty INTEGER,
    unit TEXT, minStock INTEGER, lastMaint TEXT, nextMaint TEXT, maintInterval INTEGER,
    notes TEXT, image TEXT, qrData TEXT, usageCount INTEGER DEFAULT 0,
    lastInspected TEXT, safetyExpiry TEXT, safetyCertStatus TEXT,
    -- Unified register fields (additive)
    assetTag TEXT UNIQUE, manufacturer TEXT, model TEXT, serialNo TEXT,
    warrantyEnd TEXT, criticality TEXT, riskLevel TEXT, customFields TEXT,
    companyId TEXT, costCenter TEXT, custodian TEXT, departmentId TEXT,
    projectId TEXT, leaseEnd TEXT, contractRef TEXT, disposalDate TEXT,
    disposalMethod TEXT, disposalProceeds REAL, depreciationMethod TEXT,
    usefulLife INTEGER, salvageValue REAL, accumulatedDepreciation REAL DEFAULT 0,
    netBookValue REAL, glAssetAccountId TEXT, glDepreciationAccountId TEXT,
    glAccumDepAccountId TEXT, createdAt TEXT, updatedAt TEXT, files TEXT
  );`);

  // Add missing columns to existing assets table (additive migrations)
  const tryAlterAsset = (sql: string) => { try { db.run(sql); } catch { /* duplicate column */ } };
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN invoiceNo TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN expectedLife REAL;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN purchaseYear TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN depreciationRate TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN depreciationExpense REAL;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN assetAccount TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN account TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN netBookValue REAL;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN ageYears TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN createdAt TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN files TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN assetTag TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN manufacturer TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN model TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN serialNo TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN warrantyEnd TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN criticality TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN riskLevel TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN customFields TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN companyId TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN costCenter TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN custodian TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN departmentId TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN projectId TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN leaseEnd TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN contractRef TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN disposalDate TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN disposalMethod TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN disposalProceeds REAL;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN depreciationMethod TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN usefulLife INTEGER;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN salvageValue REAL;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN accumulatedDepreciation REAL DEFAULT 0;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN glAssetAccountId TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN glDepreciationAccountId TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN glAccumDepAccountId TEXT;`);
  tryAlterAsset(`ALTER TABLE assets ADD COLUMN updatedAt TEXT;`);
  // Index for assetTag uniqueness
  try { db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_assets_assetTag ON assets(assetTag);`); } catch {}
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_assets_company ON assets(companyId);`); } catch {}
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_assets_custodian ON assets(custodian);`); } catch {}
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status);`); } catch {}

  db.run(`CREATE TABLE IF NOT EXISTS asset_requests (
    id TEXT PRIMARY KEY, empId TEXT, empName TEXT, dept TEXT, assetCat TEXT,
    assetType TEXT, quantity INTEGER, purpose TEXT, requiredDate TEXT, returnDate TEXT,
    priority TEXT, attachment TEXT, tripName TEXT, status TEXT,
    submittedBy TEXT, submittedDate TEXT, issuedDate TEXT, returnedDate TEXT,
    managerApproval TEXT, assetAdminApproval TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS asset_inspections (
    id TEXT PRIMARY KEY, assetId TEXT, assetName TEXT, inspector TEXT, date TEXT,
    condition TEXT, findings TEXT, action TEXT, nextInspection TEXT, status TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS asset_history (
    id TEXT PRIMARY KEY, assetId TEXT, assetName TEXT, action TEXT, user TEXT,
    date TEXT, details TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS inventory_transactions (
    id TEXT PRIMARY KEY, assetId TEXT, type TEXT, qty INTEGER, fromLoc TEXT,
    toLoc TEXT, byPerson TEXT, date TEXT, notes TEXT,
    workOrderId TEXT, referenceType TEXT, referenceId TEXT
  );`);

  // Work Orders (Maintenance)
  db.run(`CREATE TABLE IF NOT EXISTS work_orders (
    id TEXT PRIMARY KEY, woNo TEXT UNIQUE, assetId TEXT, assetTag TEXT, assetName TEXT,
    type TEXT, priority TEXT, status TEXT, title TEXT, description TEXT,
    requestedBy TEXT, assignedTo TEXT, assignedRole TEXT,
    requestedDate TEXT, scheduledDate TEXT, startedDate TEXT, completedDate TEXT,
    dueDate TEXT, estimatedHours REAL, actualHours REAL,
    estimatedCost REAL, actualCost REAL, partsCost REAL, laborCost REAL,
    vendorId TEXT, vendorName TEXT, notes TEXT, resolution TEXT,
    downtimeHours REAL, impactDescription TEXT, createdAt TEXT, updatedAt TEXT
  );`);
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_wo_asset ON work_orders(assetId);`); } catch {}
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_wo_status ON destination_work_orders(status);`); } catch {}
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_wo_assigned ON destination_work_orders(assignedTo);`); } catch {}

  // Inspection Templates & Checklists
  db.run(`CREATE TABLE IF NOT EXISTS inspection_templates (
    id TEXT PRIMARY KEY, name TEXT, description TEXT, category TEXT,
    items TEXT, -- JSON array of checklist items
    frequencyDays INTEGER, isActive INTEGER DEFAULT 1, createdBy TEXT,
    createdAt TEXT, updatedAt TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS inspection_schedules (
    id TEXT PRIMARY KEY, templateId TEXT, assetId TEXT, assetTag TEXT,
    assignedTo TEXT, frequencyDays INTEGER, nextDueDate TEXT,
    lastCompletedDate TEXT, status TEXT, createdAt TEXT, updatedAt TEXT
  );`);
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_is_asset ON inspection_schedules(assetId);`); } catch {}
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_is_due ON inspection_schedules(nextDueDate);`); } catch {}

  // Warranties & Contracts
  db.run(`CREATE TABLE IF NOT EXISTS warranties (
    id TEXT PRIMARY KEY, assetId TEXT, assetTag TEXT, assetName TEXT,
    provider TEXT, vendorId TEXT, warrantyType TEXT, -- 'manufacturer' | 'extended' | 'service'
    startDate TEXT, endDate TEXT, terms TEXT, coverageDetails TEXT,
    contractRef TEXT, cost REAL, currency TEXT DEFAULT 'AED',
    status TEXT, -- 'active' | 'expired' | 'expiring' | 'cancelled'
    renewalReminderDays INTEGER DEFAULT 30, autoRenew INTEGER DEFAULT 0,
    createdAt TEXT, updatedAt TEXT
  );`);
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_war_asset ON warranties(assetId);`); } catch {}
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_war_end ON warranties(endDate);`); } catch {}

  // Service Contracts
  db.run(`CREATE TABLE IF NOT EXISTS service_contracts (
    id TEXT PRIMARY KEY, name TEXT, vendorId TEXT, vendorName TEXT,
    contractType TEXT, -- 'maintenance' | 'calibration' | 'support' | 'warranty'
    assetIds TEXT, -- JSON array
    startDate TEXT, endDate TEXT, renewalDate TEXT,
    slaDetails TEXT, cost REAL, currency TEXT DEFAULT 'AED',
    paymentTerms TEXT, status TEXT, autoRenew INTEGER DEFAULT 0,
    reminderDays INTEGER DEFAULT 60, contactPerson TEXT, contactEmail TEXT,
    createdAt TEXT, updatedAt TEXT
  );`);

  // Asset Lifecycle Events (unified history)
  db.run(`CREATE TABLE IF NOT EXISTS asset_lifecycle_events (
    id TEXT PRIMARY KEY, assetId TEXT, assetTag TEXT, assetName TEXT,
    eventType TEXT, -- 'created' | 'assigned' | 'transferred' | 'maintenance' | 'inspected' | 'revalued' | 'disposed' | 'returned'
    fromStatus TEXT, toStatus TEXT,
    fromLocation TEXT, toLocation TEXT,
    fromCustodian TEXT, toCustodian TEXT,
    fromDepartment TEXT, toDepartment TEXT,
    performedBy TEXT, performedAt TEXT, details TEXT,
    referenceType TEXT, referenceId TEXT, -- links to WO, inspection, transfer, etc.
    createdAt TEXT
  );`);
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_ale_asset ON asset_lifecycle_events(assetId);`); } catch {}
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_ale_date ON asset_lifecycle_events(performedAt);`); } catch {}

  // Asset Tags/QR Codes
  db.run(`CREATE TABLE IF NOT EXISTS asset_tags (
    id TEXT PRIMARY KEY, assetId TEXT UNIQUE, tagValue TEXT UNIQUE,
    qrCodeData TEXT, labelFormat TEXT, -- 'standard' | 'compact' | 'detailed'
    printedAt TEXT, printedBy TEXT, isActive INTEGER DEFAULT 1
  );`);

  // Finance
  db.run(`CREATE TABLE IF NOT EXISTS finance_budgets (
    id TEXT PRIMARY KEY, fiscalYear TEXT, dept TEXT, category TEXT,
    allocated REAL, spent REAL, remaining REAL, status TEXT, notes TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS finance_activities (
    id TEXT PRIMARY KEY, date TEXT, type TEXT, category TEXT, amount REAL,
    dept TEXT, description TEXT, paidBy TEXT, notes TEXT, status TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS lpos (
    id TEXT PRIMARY KEY, lpoNo TEXT, desc TEXT, supplier TEXT, amount REAL,
    dept TEXT, reqBy TEXT, date TEXT, status TEXT, notes TEXT, attachment TEXT,
    category TEXT, paymentTerms TEXT, deliveryDate TEXT, budgetRef TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS purchase_requests (
    id TEXT PRIMARY KEY, item TEXT, desc TEXT, category TEXT, qty INTEGER,
    estCost REAL, dept TEXT, requester TEXT, date TEXT, priority TEXT,
    status TEXT, budgetRef TEXT, notes TEXT, attachments TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS finance_purchase_postings (
    id TEXT PRIMARY KEY, requestId TEXT UNIQUE NOT NULL, budgetId TEXT NOT NULL,
    date TEXT, amount REAL, department TEXT, action TEXT, description TEXT, approvedBy TEXT
  );`);

  // Delivery notes and supplier bills. Read only through the Finance routes, never through /api/data.
  db.run(`CREATE TABLE IF NOT EXISTS finance_files (
    id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT, size INTEGER,
    uploadedBy TEXT, uploadedAt TEXT, content BLOB
  );`);
  addColumnIfMissing(db, 'finance_purchase_postings', 'projectId', 'TEXT');
  addColumnIfMissing(db, 'finance_purchase_postings', 'projectLinkedBy', 'TEXT');
  addColumnIfMissing(db, 'finance_purchase_postings', 'projectLinkedAt', 'TEXT');
  addColumnIfMissing(db, 'finance_purchase_postings', 'actualInvoiceId', 'TEXT');
  addColumnIfMissing(db, 'finance_purchase_postings', 'actualInvoiceNo', 'TEXT');
  addColumnIfMissing(db, 'finance_purchase_postings', 'actualAmount', 'REAL');
  addColumnIfMissing(db, 'finance_purchase_postings', 'actualDate', 'TEXT');
  addColumnIfMissing(db, 'finance_purchase_postings', 'actualBy', 'TEXT');
  db.run('CREATE UNIQUE INDEX IF NOT EXISTS finance_purchase_actual_invoice ON finance_purchase_postings(actualInvoiceId)');

  db.run(`CREATE TABLE IF NOT EXISTS finance_petty_cash (
    id TEXT PRIMARY KEY, type TEXT, amount REAL, description TEXT, date TEXT,
    category TEXT, receiptNo TEXT, dept TEXT, files TEXT, createdBy TEXT,
    isDeleted INTEGER DEFAULT 0
  );`);
  // Approval state, custodian, source and sign-off travel in the JSON blob.
  addColumnIfMissing(db, 'finance_petty_cash', 'data', 'TEXT');

  db.run(`CREATE TABLE IF NOT EXISTS finance_petty_reconciliations (
    id TEXT PRIMARY KEY, month TEXT UNIQUE, countedCash REAL, systemBalance REAL,
    difference REAL, signedOffBy TEXT, signedOffDate TEXT, notes TEXT,
    isDeleted INTEGER DEFAULT 0
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS finance_calendar (
    id TEXT PRIMARY KEY, title TEXT, date TEXT, type TEXT, dept TEXT,
    amount REAL, status TEXT, isDeleted INTEGER DEFAULT 0
  );`);

  // The ERP screens carry more fields than these tables have columns, so the
  // full record travels as JSON alongside the headline columns the Admin Panel
  // and cross-module readers (department pulse, reports) query directly.
  addColumnIfMissing(db, 'finance_calendar', 'description', 'TEXT');
  addColumnIfMissing(db, 'finance_budgets', 'data', 'TEXT');
  db.run("CREATE TABLE IF NOT EXISTS finance_workflow_records (id TEXT PRIMARY KEY, kind TEXT NOT NULL, owner TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, data TEXT NOT NULL, updatedAt TEXT NOT NULL)");

  addColumnIfMissing(db, 'finance_budgets', 'isDeleted', 'INTEGER DEFAULT 0');
  addColumnIfMissing(db, 'purchase_requests', 'data', 'TEXT');
  addColumnIfMissing(db, 'purchase_requests', 'isDeleted', 'INTEGER DEFAULT 0');
  addColumnIfMissing(db, 'finance_activities', 'isDeleted', 'INTEGER DEFAULT 0');
  db.run("CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, receiptNo TEXT UNIQUE, customerId TEXT, date TEXT, amount REAL, currency TEXT DEFAULT 'AED', paymentMethod TEXT, reference TEXT, allocatedAmount REAL DEFAULT 0, status TEXT DEFAULT 'Unallocated', createdBy TEXT, createdAt TEXT)");
  addColumnIfMissing(db, 'receipts', 'bankAccountId', 'TEXT');
  addColumnIfMissing(db, 'lpos', 'data', 'TEXT');
  addColumnIfMissing(db, 'lpos', 'isDeleted', 'INTEGER DEFAULT 0');
  // Columns the LPO ledger screens and the manager dashboards read directly.
  addColumnIfMissing(db, 'lpos', 'managerApproval', 'TEXT');
  addColumnIfMissing(db, 'lpos', 'invoiceNo', 'TEXT');
  addColumnIfMissing(db, 'lpos', 'paymentStatus', 'TEXT');
  addColumnIfMissing(db, 'lpos', 'priority', 'TEXT');
  addColumnIfMissing(db, 'lpos', 'closedDate', 'TEXT');

  // HR
  db.run(`CREATE TABLE IF NOT EXISTS leave_requests (
    id TEXT PRIMARY KEY, empId TEXT, empName TEXT, type TEXT, startDate TEXT,
    endDate TEXT, days REAL, reason TEXT, status TEXT, appliedDate TEXT,
    approvedBy TEXT, approvedDate TEXT, notes TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS attendance (
    id TEXT PRIMARY KEY, empId TEXT, empName TEXT, date TEXT, checkIn TEXT,
    checkOut TEXT, status TEXT, notes TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS payroll (
    id TEXT PRIMARY KEY, empId TEXT, empName TEXT, month TEXT, year INTEGER,
    basic REAL, allowances REAL, deductions REAL, netPay REAL, status TEXT,
    paidDate TEXT, notes TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS performance_reviews (
    id TEXT PRIMARY KEY, empId TEXT, empName TEXT, reviewer TEXT, reviewDate TEXT,
    rating INTEGER, goals TEXT, achievements TEXT, improvements TEXT,
    overall TEXT, status TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS job_postings (
    id TEXT PRIMARY KEY, title TEXT, dept TEXT, type TEXT, location TEXT,
    desc TEXT, requirements TEXT, salaryRange TEXT, postedDate TEXT,
    closingDate TEXT, status TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS candidates (
    id TEXT PRIMARY KEY, name TEXT, email TEXT, phone TEXT, position TEXT,
    experience TEXT, qualifications TEXT, status TEXT, appliedDate TEXT,
    interviewDate TEXT, notes TEXT
  );`);

  // Strategy
  ensureStrategySchema(db);

  /* Personal KPI scorecard: one row per employee, job-card KPI and quarter. */
  db.run(`CREATE TABLE IF NOT EXISTS employee_kpi_scores (
    id TEXT PRIMARY KEY, empId TEXT, jobCode TEXT, kpiIndex INTEGER, kpiText TEXT, period TEXT,
    target REAL, direction TEXT, actual REAL, note TEXT, status TEXT,
    enteredBy TEXT, enteredAt TEXT, reviewedBy TEXT, reviewedAt TEXT, reviewNote TEXT
  );`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_eks_emp ON employee_kpi_scores(empId, period);`);

  db.run(`CREATE TABLE IF NOT EXISTS strategy_notifications (
    id TEXT PRIMARY KEY, type TEXT, message TEXT, date TEXT, read INTEGER DEFAULT 0,
    goalId TEXT, kpiId TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY, action TEXT, user TEXT, date TEXT, details TEXT, module TEXT
  );`);

  // Projects
  db.run(`CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY, name TEXT, desc TEXT, dept TEXT, lead TEXT,
    startDate TEXT, endDate TEXT, status TEXT, priority TEXT, budget REAL,
    spent REAL, progress INTEGER, notes TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS project_tasks (
    id TEXT PRIMARY KEY, projectId TEXT, name TEXT, assignee TEXT,
    startDate TEXT, endDate TEXT, status TEXT, priority TEXT, progress INTEGER,
    notes TEXT
  );`);

  // Training
  db.run(`CREATE TABLE IF NOT EXISTS courses (
    id TEXT PRIMARY KEY, title TEXT, provider TEXT, type TEXT, dept TEXT,
    desc TEXT, duration TEXT, cost REAL, status TEXT, startDate TEXT,
    endDate TEXT, instructor TEXT, location TEXT, capacity INTEGER,
    enrolled INTEGER, notes TEXT
  );`);

  // IT
  db.run(`CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY, title TEXT, desc TEXT, category TEXT, priority TEXT,
    status TEXT, requester TEXT, assignee TEXT, dept TEXT, createdDate TEXT,
    resolvedDate TEXT, notes TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS integrations (
    id TEXT PRIMARY KEY, name TEXT, type TEXT, status TEXT, apiKey TEXT,
    endpoint TEXT, lastSync TEXT, notes TEXT
  );`);

  // Marketing
  db.run(`CREATE TABLE IF NOT EXISTS campaigns (
    id TEXT PRIMARY KEY, name TEXT, type TEXT, dept TEXT, budget REAL,
    spent REAL, startDate TEXT, endDate TEXT, status TEXT, desc TEXT,
    roi REAL, notes TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS social_posts (
    id TEXT PRIMARY KEY, platform TEXT, content TEXT, scheduledDate TEXT,
    postedDate TEXT, status TEXT, engagement INTEGER, notes TEXT
  );`);

  // Destination
  db.run(`CREATE TABLE IF NOT EXISTS trails (
    id TEXT PRIMARY KEY, name TEXT, location TEXT, difficulty TEXT,
    length REAL, duration TEXT, elevation REAL, desc TEXT, status TEXT,
    lastMaintained TEXT, notes TEXT
  );`);

  // Services (Permits Unit) registers. Until 19 Dec 2026 these lived only in
  // each browser's localStorage, so nobody else saw them.
  ensureServicesSchema(db);

  // Exploration Unit registers (same history as the Services ones above).
  ensureExplorationSchema(db);
  ensureOrgSchema(db);
  ensureOfficeSchema(db);
  ensureWorkspaceSchema(db);

  // Administration
  db.run(`CREATE TABLE IF NOT EXISTS admin_letters (
    id TEXT PRIMARY KEY, refNo TEXT, letterNo TEXT, subject TEXT, recipient TEXT,
    body TEXT, category TEXT, status TEXT, date TEXT, createdBy TEXT,
    signature TEXT, notes TEXT, attachments TEXT, comments TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS admin_meetings (
    id TEXT PRIMARY KEY, title TEXT, date TEXT, time TEXT, location TEXT,
    organizer TEXT, attendees TEXT, agenda TEXT, minutes TEXT, status TEXT,
    notes TEXT, attachments TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS admin_documents (
    id TEXT PRIMARY KEY, title TEXT, type TEXT, dept TEXT, desc TEXT,
    file TEXT, status TEXT, createdBy TEXT, date TEXT, version INTEGER,
    notes TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS admin_tasks (
    id TEXT PRIMARY KEY, title TEXT, assignee TEXT, dept TEXT, dueDate TEXT,
    priority TEXT, status TEXT, desc TEXT, notes TEXT
  );`);

  // Meeting action items and the Records & Retention file plan. Both were
  // browser-only (action items) or did not exist yet (file plan). Additive.
  db.run(`CREATE TABLE IF NOT EXISTS admin_action_items (
    id TEXT PRIMARY KEY, meetingId TEXT, description TEXT, assignee TEXT,
    dueDate TEXT, priority TEXT, status TEXT, notes TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS admin_record_classes (
    id TEXT PRIMARY KEY, code TEXT, name TEXT, examples TEXT, keepFor TEXT,
    keepThen TEXT, itemsDue INTEGER, owner TEXT, status TEXT
  );`);

  // The Administration registers carry more fields than these tables have
  // columns, so the whole record travels as JSON in `data` beside the headline
  // columns the registers, dashboards and cross-module readers query directly.
  // Additive and idempotent: existing rows keep working, nothing is rewritten.
  addColumnIfMissing(db, 'admin_letters', 'data', 'TEXT');
  /* Supplier fields the approved Suppliers page shows and edits. Additive. */
  addColumnIfMissing(db, 'suppliers', 'category', 'TEXT');
  addColumnIfMissing(db, 'suppliers', 'documents', 'TEXT');
  addColumnIfMissing(db, 'suppliers', 'eInvoiceId', 'TEXT');
  addColumnIfMissing(db, 'suppliers', 'comments', 'TEXT');
  addColumnIfMissing(db, 'supplier_invoices', 'comments', 'TEXT');
  addColumnIfMissing(db, 'admin_meetings', 'data', 'TEXT');
  addColumnIfMissing(db, 'admin_documents', 'data', 'TEXT');
  addColumnIfMissing(db, 'admin_action_items', 'data', 'TEXT');
  addColumnIfMissing(db, 'admin_record_classes', 'data', 'TEXT');

  // Attachments (generic)
  db.run(`CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY, refKey TEXT, name TEXT, type TEXT, data TEXT, date TEXT
  );`);

  // Generic requests storage (id + JSON data for flexible schema)
  db.run(`CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY, data TEXT
  );`);

  // ── Survey & Feedback Management (relational) ──
  db.run(`CREATE TABLE IF NOT EXISTS surveys (
    id TEXT PRIMARY KEY, slug TEXT UNIQUE, name TEXT, nameAr TEXT,
    description TEXT, descriptionAr TEXT, category TEXT, department TEXT,
    service TEXT, destination TEXT, event TEXT, training TEXT,
    startDate TEXT, endDate TEXT, status TEXT, createdBy TEXT,
    createdAt TEXT, updatedAt TEXT, settings TEXT, appearance TEXT,
    thankYouMessage TEXT, thankYouMessageAr TEXT, responseCount INTEGER DEFAULT 0
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS survey_sections (
    id TEXT PRIMARY KEY, surveyId TEXT, title TEXT, titleAr TEXT,
    description TEXT, descriptionAr TEXT, orderIdx INTEGER,
    FOREIGN KEY(surveyId) REFERENCES surveys(id)
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS survey_questions (
    id TEXT PRIMARY KEY, surveyId TEXT, sectionId TEXT, type TEXT,
    textEn TEXT, textAr TEXT, description TEXT, descriptionAr TEXT,
    required INTEGER DEFAULT 0, orderIdx INTEGER, code TEXT,
    minValue INTEGER, maxValue INTEGER, minChars INTEGER, maxChars INTEGER,
    minSelections INTEGER, maxSelections INTEGER, randomizeOptions INTEGER DEFAULT 0,
    allowOther INTEGER DEFAULT 0, allowMultiple INTEGER DEFAULT 0,
    placeholder TEXT, placeholderAr TEXT, defaultValue TEXT,
    validationRule TEXT, errorMessage TEXT, settings TEXT,
    FOREIGN KEY(surveyId) REFERENCES surveys(id)
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS survey_question_options (
    id TEXT PRIMARY KEY, questionId TEXT, textEn TEXT, textAr TEXT,
    orderIdx INTEGER, isOther INTEGER DEFAULT 0, score REAL DEFAULT 0,
    FOREIGN KEY(questionId) REFERENCES survey_questions(id)
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS survey_logic_rules (
    id TEXT PRIMARY KEY, surveyId TEXT, sourceQuestionId TEXT,
    operator TEXT, value TEXT, action TEXT, targetType TEXT,
    targetId TEXT, orderIdx INTEGER,
    FOREIGN KEY(surveyId) REFERENCES surveys(id)
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS survey_responses (
    id TEXT PRIMARY KEY, surveyId TEXT, responseNo INTEGER, date TEXT,
    user TEXT, nationality TEXT, completionPct INTEGER, status TEXT,
    score REAL, rating REAL, nps INTEGER, submittedAt TEXT,
    completionTime INTEGER, deviceInfo TEXT, ipAddress TEXT, flagged INTEGER DEFAULT 0
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS survey_response_answers (
    id TEXT PRIMARY KEY, responseId TEXT, questionId TEXT, value TEXT,
    score REAL, FOREIGN KEY(responseId) REFERENCES survey_responses(id)
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS survey_templates (
    id TEXT PRIMARY KEY, name TEXT, nameAr TEXT, description TEXT,
    descriptionAr TEXT, category TEXT, surveyType TEXT, usageCount INTEGER DEFAULT 0,
    createdBy TEXT, createdAt TEXT, isSystem INTEGER DEFAULT 0, data TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS question_bank (
    id TEXT PRIMARY KEY, textEn TEXT, textAr TEXT, type TEXT, category TEXT,
    department TEXT, tags TEXT, createdBy TEXT, createdAt TEXT, status TEXT,
    options TEXT, usageCount INTEGER DEFAULT 0
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS survey_audit_logs (
    id TEXT PRIMARY KEY, surveyId TEXT, user TEXT, action TEXT,
    date TEXT, details TEXT
  );`);

  saveDb();
}

export function queryAll(db: SqlJsDatabase, table: string): Record<string, unknown>[] {
  try {
    const stmt = db.exec(`SELECT * FROM "${table}" ORDER BY rowid DESC`);
    if (!stmt.length) return [];
    const { columns, values } = stmt[0];
    return values.map(row => {
      const obj: Record<string, unknown> = {};
      columns.forEach((col, i) => { obj[col] = row[i]; });
      return obj;
    });
  } catch { return []; }
}

export function queryById(db: SqlJsDatabase, table: string, id: string): Record<string, unknown> | null {
  try {
    const stmt = db.prepare(`SELECT * FROM "${table}" WHERE id = ?`);
    stmt.bind([id]);
    if (!stmt.step()) { stmt.free(); return null; }
    const cols = stmt.getColumnNames();
    const vals = stmt.get();
    stmt.free();
    const obj: Record<string, unknown> = {};
    cols.forEach((col, i) => { obj[col] = vals[i]; });
    return obj;
  } catch { return null; }
}

export function tableColumns(db: SqlJsDatabase, table: string): string[] {
  try {
    const stmt = db.exec(`PRAGMA table_info("${table}")`);
    if (!stmt.length) return [];
    const { values } = stmt[0];
    return values.map(row => String(row[1]));
  } catch { return []; }
}

export function upsert(db: SqlJsDatabase, table: string, data: Record<string, unknown>): boolean {
  let numbering = false;
  try {
    if (!data || data.id === undefined || data.id === null || data.id === '') return false;
    const cols = tableColumns(db, table);
    if (!cols.length) return false;
    const rule = operationalNumbers[table];
    if (rule) {
      const [series, column = 'facRef'] = rule;
      const existing = queryById(db, table, String(data.id));
      if (existing && existing[column]) {
        data = { ...data, [column]: existing[column] };
      } else if (!existing) {
        db.run('SAVEPOINT operational_number');
        numbering = true;
        if (!cols.includes(column)) {
          db.run(`ALTER TABLE "${table}" ADD COLUMN "${column}" TEXT`);
          cols.push(column);
        }
        const number = issueDocumentNumber(db, operationalSeries(table, series, data),
          operationalDocumentDate(data), table + ':' + data.id);
        data = { ...data, [column]: number };
      } else if (column === 'facRef') {
        data = { ...data, facRef: null };
      }
    }
    // Keep only real columns: one field the table does not have used to fail the
    // whole INSERT, which the sync bridge silently swallowed.
    const keys = Object.keys(data).filter(k => data[k] !== undefined && cols.includes(k));
    if (!keys.length) return false;
    // sql.js binds primitives only, so nested values are stored as JSON text.
    const values = keys.map(k => {
      const v = data[k];
      if (v === null) return null;
      const t = typeof v;
      if (t === 'string' || t === 'number') return v as string | number;
      if (t === 'boolean') return v ? 1 : 0;
      if (v instanceof Uint8Array) return v;
      return JSON.stringify(v);
    }) as (string | number | null | Uint8Array)[];
    const placeholders = keys.map(() => '?').join(',');
    const updates = keys.map(k => `"${k}"=excluded."${k}"`).join(',');
    // Field-level history (B4b): read the record as it was, only when the write
    // happens inside a signed-in request and the table is a business table.
    const recording = shouldRecord(table);
    const before = recording ? queryById(db, table, String(data.id)) : null;

    db.run(`INSERT INTO "${table}" (${keys.map(k => `"${k}"`).join(',')}) VALUES (${placeholders})
      ON CONFLICT(id) DO UPDATE SET ${updates}`, values);
    if (numbering) db.run('RELEASE operational_number');
    if (recording) recordChanges(db, table, String(data.id), before, Object.fromEntries(keys.map(k => [k, data[k]])));
    return true;
  } catch {
    if (numbering) db.run('ROLLBACK TO operational_number; RELEASE operational_number');
    return false;
  }
}

export function remove(db: SqlJsDatabase, table: string, id: string): boolean {
  try {
    const before = shouldRecord(table) ? queryById(db, table, id) : null;
    db.run(`DELETE FROM "${table}" WHERE id = ?`, [id]);
    if (before) recordChanges(db, table, id, before, null);
    return true;
  } catch { return false;
  }
}

/* ════════════════════════════════════════════════════════════════════════════════
   DOUBLE-ENTRY ACCOUNTING SCHEMA
══════════════════════════════════════════════════════════════════════════════════ */

function ensureAccountingSchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS chart_of_accounts (
      id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, nameAr TEXT, type TEXT,
      parentId TEXT, currency TEXT, description TEXT,
      openingBalance REAL DEFAULT 0, isControlAccount INTEGER DEFAULT 0,
      isActive INTEGER DEFAULT 1, createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_coa_code ON chart_of_accounts(code);`,
    `CREATE INDEX IF NOT EXISTS idx_coa_type ON chart_of_accounts(type);`,
    // Operational ledgers are what receive journal postings. Every ledger links
    // to one chart-of-accounts classification; the chart itself is a list only.
    `CREATE TABLE IF NOT EXISTS ledgers (
      id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, nameAr TEXT, type TEXT,
      chartOfAccountId TEXT, currency TEXT, description TEXT,
      openingBalance REAL DEFAULT 0, isActive INTEGER DEFAULT 1,
      createdBy TEXT, createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ledger_code ON ledgers(code);`,
    `CREATE INDEX IF NOT EXISTS idx_ledger_coa ON ledgers(chartOfAccountId);`,
    `CREATE TABLE IF NOT EXISTS journal_entries (
      id TEXT PRIMARY KEY, entryNo TEXT UNIQUE, date TEXT, reference TEXT,
      description TEXT, lines TEXT, status TEXT, reversalOf TEXT,
      createdBy TEXT, createdAt TEXT, postedAt TEXT,
      totalDebit REAL DEFAULT 0, totalCredit REAL DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_je_date ON journal_entries(date);`,
    `CREATE INDEX IF NOT EXISTS idx_je_status ON journal_entries(status);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] accounting DDL failed:', e); }
  }
  addColumnIfMissing(db, 'journal_entries', 'attachments', "TEXT DEFAULT '[]'");
  addColumnIfMissing(db, 'journal_entries', 'postedBy', 'TEXT');
  addColumnIfMissing(db, 'journal_entries', 'voucherKind', 'TEXT');
  // Ledger account classification and provenance. Posting accounts receive
  // journal lines; group accounts only organise the hierarchy.
  addColumnIfMissing(db, 'chart_of_accounts', 'usageType', "TEXT DEFAULT 'Posting'");
  addColumnIfMissing(db, 'chart_of_accounts', 'createdBy', 'TEXT');
  addColumnIfMissing(db, 'chart_of_accounts', 'nameAr', 'TEXT');
  try {
    db.run("UPDATE chart_of_accounts SET usageType = 'Posting' WHERE usageType IS NULL OR usageType = ''");
    // Any legacy account already used as a parent is a group account by definition.
    db.run(`UPDATE chart_of_accounts SET usageType = 'Group'
      WHERE id IN (SELECT DISTINCT parentId FROM chart_of_accounts WHERE parentId IS NOT NULL AND parentId <> '')`);
  } catch (e) { console.error('[db] accounting account classification failed:', e); }
  seedChartOfAccounts(db);
  seedLedgers(db);
}

/**
 * Back-fill the operational ledger list from existing posting accounts.
 *
 * Before ledgers existed the chart-of-accounts rows themselves received
 * postings. Reusing their ids keeps every historical journal line valid while
 * the chart becomes a pure classification list. New ledgers get their own id
 * and link back through chartOfAccountId.
 */
function seedLedgers(db: SqlJsDatabase) {
  const now = new Date().toISOString();
  let accounts: Record<string, unknown>[] = [];
  try {
    const result = db.exec('SELECT id, code, name, nameAr, type, parentId, usageType, description, openingBalance, isActive FROM chart_of_accounts');
    if (!result.length) return;
    const { columns, values } = result[0];
    accounts = values.map(row => Object.fromEntries(columns.map((column, index) => [column, row[index]])));
  } catch (e) {
    console.error('[db] ledger source lookup failed:', e);
    return;
  }
  const parentIds = new Set(accounts.map(account => String(account.parentId || '')).filter(Boolean));
  for (const account of accounts) {
    const id = String(account.id || '');
    const code = String(account.code || '');
    if (!id || !code) continue;
    // Group accounts organise the chart; only posting leaves become ledgers.
    if (String(account.usageType || 'Posting') === 'Group') continue;
    if (parentIds.has(id)) continue;
    try {
      db.run(
        `INSERT INTO ledgers (id, code, name, nameAr, type, chartOfAccountId, currency, description, openingBalance, isActive, createdBy, createdAt, updatedAt)
         SELECT ?, ?, ?, ?, ?, ?, 'AED', ?, ?, ?, '', ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM ledgers WHERE chartOfAccountId = ? OR code = ?)`,
        [
          id, code, String(account.name || ''), String(account.nameAr || ''),
          String(account.type || 'Asset'), id, String(account.description || ''),
          Number(account.openingBalance) || 0, Number(account.isActive ?? 1) || 1,
          now, now, id, code,
        ],
      );
    } catch (e) { console.error('[db] Ledger seed failed for', code, e); }
  }
}

/**
 * Default chart of accounts. id === code so that journal lines posted with raw
 * account codes as accountId (AR/AP fallbacks, FA depreciation, period close)
 * always resolve when computing balances. Inserted per-code only when the code
 * is absent — additive and idempotent, never overwrites user-maintained rows.
 */
const DEFAULT_COA: [code: string, name: string, type: string][] = [
  ['1000', 'Cash & Bank', 'Asset'],
  ['1010', 'Bank Account', 'Asset'],
  ['1050', 'Petty Cash', 'Asset'],
  ['1100', 'Accounts Receivable', 'Asset'],
  ['1200', 'Inventory', 'Asset'],
  ['1300', 'Fixed Assets', 'Asset'],
  ['1310', 'VAT Input (Recoverable)', 'Asset'],
  ['1500', 'Plant & Equipment', 'Asset'],
  ['1590', 'Accumulated Depreciation', 'Asset'],
  ['2000', 'Accounts Payable', 'Liability'],
  ['2100', 'Accrued Expenses', 'Liability'],
  ['2210', 'VAT Output (Payable)', 'Liability'],
  ['3000', 'Retained Earnings', 'Equity'],
  ['3100', 'Owner Capital', 'Equity'],
  ['4000', 'Sales Revenue', 'Revenue'],
  ['4100', 'Service Revenue', 'Revenue'],
  ['4200', 'Gain on Disposal', 'Revenue'],
  ['5000', 'Salaries & Wages', 'Expense'],
  ['5100', 'Office Supplies', 'Expense'],
  ['5200', 'Utilities', 'Expense'],
  ['5300', 'Travel & Transport', 'Expense'],
  ['5400', 'Depreciation & Other Losses', 'Expense'],
  ['5450', 'Bad Debts', 'Expense'],
  ['5600', 'Depreciation Expense', 'Expense'],
];

function seedChartOfAccounts(db: SqlJsDatabase) {
  const now = new Date().toISOString();
  for (const [code, name, type] of DEFAULT_COA) {
    try {
      db.run(
        `INSERT INTO chart_of_accounts (id, code, name, type, parentId, currency, description, openingBalance, isControlAccount, isActive, createdAt, updatedAt)
         SELECT ?, ?, ?, ?, '', 'AED', '', 0, 0, 1, ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM chart_of_accounts WHERE code = ?)`,
        [code, code, name, type, now, now, code],
      );
    } catch (e) { console.error('[db] CoA seed failed for', code, e); }
  }
}

/* ═════════════════════════════════════════════════════════════════════════════════
   VAT SCHEMA
══════════════════════════════════════════════════════════════════════════════════ */

function ensureVATSchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS vat_transactions (
      id TEXT PRIMARY KEY, date TEXT, type TEXT, reference TEXT,
      customerSupplier TEXT, taxableAmount REAL, vatRate INTEGER, vatAmount REAL,
      totalAmount REAL, journalEntryId TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_vat_tx_date ON vat_transactions(date);`,
    `CREATE INDEX IF NOT EXISTS idx_vat_tx_type ON vat_transactions(type);`,
    `CREATE TABLE IF NOT EXISTS vat_returns (
      id TEXT PRIMARY KEY, periodStart TEXT, periodEnd TEXT,
      standardRatedSales REAL, zeroRatedSales REAL, exemptSales REAL, totalSales REAL,
      standardRatedPurchases REAL, zeroRatedPurchases REAL, exemptPurchases REAL, totalPurchases REAL,
      outputVAT REAL, inputVAT REAL, netVAT REAL,
      status TEXT, filedAt TEXT, filedBy TEXT, trn TEXT,
      createdAt TEXT, updatedAt TEXT
    );`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] VAT DDL failed:', e); }
  }
}

/* ═════════════════════════════════════════════════════════════════════════════════
   HRMS SCHEMA
   Additive & idempotent: aligns the legacy HR tables with the current TypeScript
   domain types (extra columns only, back-fills nothing), and creates the
   self-service documents / document-requests / service-requests tables.
   `managerApproval` / `hrReview` columns hold JSON text ({ by, date }).
 ═════════════════════════════════════════════════════════════════════════════════ */

export function ensureHRSchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS employee_documents (
      id TEXT PRIMARY KEY, empId TEXT, name TEXT, category TEXT, type TEXT,
      docNumber TEXT, issueDate TEXT, expiryDate TEXT, uploadedBy TEXT,
      uploadDate TEXT, fileSize INTEGER, version INTEGER DEFAULT 1,
      status TEXT DEFAULT 'Active', notes TEXT, data TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_empdocs_emp ON employee_documents(empId);`,
    `CREATE INDEX IF NOT EXISTS idx_empdocs_expiry ON employee_documents(expiryDate);`,

    `CREATE TABLE IF NOT EXISTS hr_doc_requests (
      id TEXT PRIMARY KEY, reqNo TEXT, empId TEXT, empName TEXT, dept TEXT,
      designation TEXT, type TEXT, subject TEXT, description TEXT,
      priority TEXT, requiredDate TEXT, attachments TEXT, remarks TEXT,
      status TEXT, rejectionReason TEXT, hrReview TEXT, managerApproval TEXT,
      submittedBy TEXT, submittedDate TEXT, completedDate TEXT, comments TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_hrdoc_emp ON hr_doc_requests(empId);`,
    `CREATE INDEX IF NOT EXISTS idx_hrdoc_status ON hr_doc_requests(status);`,

    `CREATE TABLE IF NOT EXISTS hr_service_requests (
      id TEXT PRIMARY KEY, empId TEXT, empName TEXT, dept TEXT, type TEXT,
      details TEXT, status TEXT, requiresManager INTEGER DEFAULT 1,
      managerApproval TEXT, hrApproval TEXT, submittedBy TEXT,
      submittedDate TEXT, completedDate TEXT, files TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_hrsr_emp ON hr_service_requests(empId);`,
    `CREATE INDEX IF NOT EXISTS idx_hrsr_status ON hr_service_requests(status);`,

    `CREATE INDEX IF NOT EXISTS idx_attendance_emp_date ON attendance(empId, date);`,
    `CREATE INDEX IF NOT EXISTS idx_leave_emp ON leave_requests(empId);`,

    /* Entitlement ledger, HR activity feed and HR calendar. These three lived
       only in one browser's localStorage, so two HR desks — or the same person
       on another machine — saw different remaining leave. One row per employee,
       with the four buckets as JSON text ({ total, used, pending }). */
    `CREATE TABLE IF NOT EXISTS leave_balances (
      id TEXT PRIMARY KEY, empId TEXT, empName TEXT, dept TEXT, year TEXT,
      annual TEXT, sick TEXT, emergency TEXT, unpaid TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_leavebal_emp ON leave_balances(empId);`,

    `CREATE TABLE IF NOT EXISTS hr_activities (
      id TEXT PRIMARY KEY, type TEXT, description TEXT, user TEXT,
      details TEXT, date TEXT, empId TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_hract_date ON hr_activities(date);`,

    /* Employee profile (23 Dec 2026). Every signed-in account may read the
       `employees` register, so private details are kept apart from it and leave
       the server only through /api/hr/employee-profile. */
    `CREATE TABLE IF NOT EXISTS hr_employee_profiles (
      empId TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL,
      updatedBy TEXT, updatedAt TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS hr_employee_records (
      id TEXT PRIMARY KEY, empId TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL,
      createdBy TEXT, createdAt TEXT, removedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_hr_emp_records ON hr_employee_records(empId, kind);`,

    `CREATE TABLE IF NOT EXISTS hr_calendar_events (
      id TEXT PRIMARY KEY, title TEXT, date TEXT, type TEXT,
      empId TEXT, empName TEXT, details TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_hrcal_date ON hr_calendar_events(date);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] HR DDL failed:', e); }
  }

  /* ── Employee file management (additive; legacy rows keep working) ── */
  addColumnIfMissing(db, 'employee_documents', 'fileName', 'TEXT');      // original upload name
  addColumnIfMissing(db, 'employee_documents', 'fileType', 'TEXT');      // canonical MIME
  addColumnIfMissing(db, 'employee_documents', 'filePath', 'TEXT');      // private storage, relative
  addColumnIfMissing(db, 'employee_documents', 'description', 'TEXT');
  addColumnIfMissing(db, 'employee_documents', 'employeeName', 'TEXT');
  addColumnIfMissing(db, 'employee_documents', 'uploadedById', 'TEXT');
  addColumnIfMissing(db, 'employee_documents', 'previousId', 'TEXT');    // replaced document id
  addColumnIfMissing(db, 'employee_documents', 'replacedBy', 'TEXT');    // superseded by document id
  addColumnIfMissing(db, 'employee_documents', 'deletedAt', 'TEXT');     // soft delete marker

  /* ── Column alignment (additive — legacy names stay in place) ── */
  // employees: align with the Employee domain type
  addColumnIfMissing(db, 'employees', 'visa', 'TEXT');
  addColumnIfMissing(db, 'employees', 'join', 'TEXT');
  addColumnIfMissing(db, 'employees', 'tasks', 'INTEGER');
  addColumnIfMissing(db, 'employees', 'perf', 'REAL');
  addColumnIfMissing(db, 'employees', 'color', 'TEXT');
  addColumnIfMissing(db, 'employees', 'access', 'TEXT');   // JSON: Record<moduleId, AccessLevel>
  addColumnIfMissing(db, 'employees', 'files', 'TEXT');    // JSON: { name,size,type }[]
  addColumnIfMissing(db, 'employees', 'description', 'TEXT');
  // leave_requests: align with the LeaveRequest domain type
  addColumnIfMissing(db, 'leave_requests', 'dept', 'TEXT');
  addColumnIfMissing(db, 'leave_requests', 'from', 'TEXT');  // quoted — SQL keyword
  addColumnIfMissing(db, 'leave_requests', 'to', 'TEXT');    // quoted — SQL keyword
  addColumnIfMissing(db, 'employees', 'probationEnd', 'TEXT');
  addColumnIfMissing(db, 'employees', 'jobCode', 'TEXT'); // CFA-HR-JD card of the role
  addColumnIfMissing(db, 'leave_requests', 'description', 'TEXT');
  addColumnIfMissing(db, 'leave_requests', 'managerApproval', 'TEXT'); // JSON { by, date }
  addColumnIfMissing(db, 'leave_requests', 'hrReview', 'TEXT');        // JSON { by, date }
  addColumnIfMissing(db, 'leave_requests', 'gmApproval', 'TEXT');      // JSON { by, date }, peak season only
  addColumnIfMissing(db, 'leave_requests', 'submittedBy', 'TEXT');
  addColumnIfMissing(db, 'leave_requests', 'submittedDate', 'TEXT');
  addColumnIfMissing(db, 'leave_requests', 'files', 'TEXT');
  // attendance: align with the AttendanceRecord domain type
  addColumnIfMissing(db, 'attendance', 'totalHours', 'REAL');
  addColumnIfMissing(db, 'attendance', 'late', 'INTEGER');
  addColumnIfMissing(db, 'attendance', 'early', 'INTEGER');
  addColumnIfMissing(db, 'attendance', 'overtime', 'REAL');
  addColumnIfMissing(db, 'attendance', 'source', 'TEXT'); // zk-direct | biocloud | manual
  // payroll: align with the MonthlyPayroll domain type
  addColumnIfMissing(db, 'payroll', 'overtime', 'REAL');
  addColumnIfMissing(db, 'payroll', 'bonus', 'REAL');
  addColumnIfMissing(db, 'payroll', 'paymentDate', 'TEXT');
  addColumnIfMissing(db, 'payroll', 'slipData', 'TEXT');
  addColumnIfMissing(db, 'payroll', 'description', 'TEXT');
  addColumnIfMissing(db, 'payroll', 'files', 'TEXT');
  // performance_reviews: align with the PerformanceReview domain type
  addColumnIfMissing(db, 'performance_reviews', 'dept', 'TEXT');
  addColumnIfMissing(db, 'performance_reviews', 'month', 'INTEGER');
  addColumnIfMissing(db, 'performance_reviews', 'year', 'INTEGER');
  addColumnIfMissing(db, 'performance_reviews', 'kpiScore', 'REAL');
  addColumnIfMissing(db, 'performance_reviews', 'managerFeedback', 'TEXT');
  addColumnIfMissing(db, 'performance_reviews', 'targetsAchieved', 'INTEGER');
  addColumnIfMissing(db, 'performance_reviews', 'targetsTotal', 'INTEGER');
  addColumnIfMissing(db, 'performance_reviews', 'reviewedBy', 'TEXT');
  // job_postings: align with the JobPosting domain type
  addColumnIfMissing(db, 'job_postings', 'requiredSkills', 'TEXT'); // JSON: string[]
  addColumnIfMissing(db, 'job_postings', 'experience', 'TEXT');
  addColumnIfMissing(db, 'job_postings', 'openings', 'INTEGER');
  addColumnIfMissing(db, 'job_postings', 'postedBy', 'TEXT');
  // The original DDL used dept/desc; the domain type (and every form) writes
  // department/description, so those writes were being dropped silently.
  addColumnIfMissing(db, 'job_postings', 'department', 'TEXT');
  addColumnIfMissing(db, 'job_postings', 'description', 'TEXT');
  addColumnIfMissing(db, 'job_postings', 'files', 'TEXT'); // JSON: Attachment[]
  // candidates: align with the Candidate domain type
  addColumnIfMissing(db, 'candidates', 'jobId', 'TEXT');
  addColumnIfMissing(db, 'candidates', 'cvName', 'TEXT');
  addColumnIfMissing(db, 'candidates', 'cvData', 'TEXT');
  addColumnIfMissing(db, 'candidates', 'interviewStatus', 'TEXT');
  addColumnIfMissing(db, 'candidates', 'description', 'TEXT');
  // The candidate form always sent these three; without a column they were dropped silently.
  addColumnIfMissing(db, 'candidates', 'feedback', 'TEXT');
  addColumnIfMissing(db, 'candidates', 'rating', 'REAL');
  addColumnIfMissing(db, 'candidates', 'files', 'TEXT'); // JSON: Attachment[]
}

/* ═════════════════════════════════════════════════════════════════════════════════
   IT MANAGEMENT SCHEMA
   Service desk (tickets detail + SLA), problems, knowledge base, service
   catalogue, change/release management, digital applications, licences,
   security (incidents/vulns/access/backups/certs/policies), IT requests,
   notifications, settings and audit. Existing `tickets`, `assets`,
   `integrations` tables are reused & aligned — never duplicated.
   ═════════════════════════════════════════════════════════════════════════════════ */

export function ensureITSchema(db: SqlJsDatabase) {
  const ddl = [
    /* ── Service desk detail ── */
    `CREATE TABLE IF NOT EXISTS it_ticket_comments (
      id TEXT PRIMARY KEY, ticketId TEXT, author TEXT, role TEXT DEFAULT 'internal',
      body TEXT, date TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itcmt_ticket ON it_ticket_comments(ticketId);`,
    `CREATE TABLE IF NOT EXISTS it_work_logs (
      id TEXT PRIMARY KEY, ticketId TEXT, technician TEXT, date TEXT,
      hours REAL, description TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itwl_ticket ON it_work_logs(ticketId);`,
    `CREATE TABLE IF NOT EXISTS it_sla_policies (
      id TEXT PRIMARY KEY, name TEXT, priority TEXT, responseHours REAL,
      resolutionHours REAL, businessHoursOnly INTEGER DEFAULT 0,
      warningPct REAL DEFAULT 75, active INTEGER DEFAULT 1
    );`,
    `CREATE TABLE IF NOT EXISTS it_sla_events (
      id TEXT PRIMARY KEY, ticketId TEXT, event TEXT, date TEXT, details TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itsla_ticket ON it_sla_events(ticketId);`,
    `CREATE TABLE IF NOT EXISTS it_problems (
      id TEXT PRIMARY KEY, problemNo TEXT, title TEXT, rootCause TEXT,
      impactedServices TEXT, owner TEXT, workaround TEXT, permanentFix TEXT,
      knownError INTEGER DEFAULT 0, prevention TEXT, status TEXT,
      relatedTickets TEXT, createdDate TEXT, resolutionDate TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS it_kb_articles (
      id TEXT PRIMARY KEY, articleNo TEXT, title TEXT, category TEXT,
      type TEXT, body TEXT, tags TEXT, status TEXT DEFAULT 'Draft',
      version INTEGER DEFAULT 1, reviewDate TEXT, author TEXT, updatedDate TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS it_service_items (
      id TEXT PRIMARY KEY, catalogueNo TEXT, name TEXT, description TEXT,
      owner TEXT, eligibility TEXT, workflow TEXT, active INTEGER DEFAULT 1
    );`,

    /* ── Change management ── */
    `CREATE TABLE IF NOT EXISTS it_change_requests (
      id TEXT PRIMARY KEY, changeNo TEXT, title TEXT, type TEXT, owner TEXT,
      systems TEXT, justification TEXT, riskAssessment TEXT, impactAssessment TEXT,
      plannedStart TEXT, plannedEnd TEXT, implementationPlan TEXT, testingPlan TEXT,
      backoutPlan TEXT, status TEXT DEFAULT 'Draft', relatedTickets TEXT,
      releaseRef TEXT, approvals TEXT, approvedBy TEXT, approvedDate TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT, review TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itcr_status ON it_change_requests(status);`,
    `CREATE INDEX IF NOT EXISTS idx_itcr_planned ON it_change_requests(plannedStart);`,

    /* ── Digital / applications ── */
    `CREATE TABLE IF NOT EXISTS it_applications (
      id TEXT PRIMARY KEY, appNo TEXT, name TEXT, appType TEXT, businessOwner TEXT,
      technicalOwner TEXT, dept TEXT, environment TEXT, hosting TEXT, supplier TEXT,
      criticality TEXT, dataClassification TEXT, serviceStatus TEXT,
      contractExpiry TEXT, supportInfo TEXT, relatedAssets TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT, notes TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS it_releases (
      id TEXT PRIMARY KEY, releaseNo TEXT, appRef TEXT, version TEXT, env TEXT,
      deployWindow TEXT, notes TEXT, evidence TEXT, rollbackPlan TEXT,
      changeRef TEXT, status TEXT DEFAULT 'Draft', approvedBy TEXT,
      deployedBy TEXT, deployedDate TEXT, createdDate TEXT
    );`,

    /* ── Licences / CMDB ── */
    `CREATE TABLE IF NOT EXISTS it_licences (
      id TEXT PRIMARY KEY, name TEXT, licenceType TEXT, qtyPurchased INTEGER,
      qtyAllocated INTEGER, vendor TEXT, contractRef TEXT, renewalDate TEXT,
      subscriptionCost REAL, complianceStatus TEXT, notes TEXT,
      createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itlic_renewal ON it_licences(renewalDate);`,
    `CREATE TABLE IF NOT EXISTS it_cmdb_items (
      id TEXT PRIMARY KEY, ciNo TEXT, name TEXT, ciType TEXT, notes TEXT, status TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS it_cmdb_relations (
      id TEXT PRIMARY KEY, sourceId TEXT, targetId TEXT, relType TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_cirel_src ON it_cmdb_relations(sourceId);`,

    /* ── Security ── */
    `CREATE TABLE IF NOT EXISTS it_security_incidents (
      id TEXT PRIMARY KEY, incidentNo TEXT, type TEXT, severity TEXT,
      source TEXT, reportedBy TEXT, owner TEXT, affectedSystems TEXT,
      detectionTime TEXT, status TEXT DEFAULT 'Reported', businessImpact TEXT,
      evidence TEXT, containment TEXT, recovery TEXT, rootCause TEXT,
      closureSummary TEXT, timeline TEXT, restricted INTEGER DEFAULT 1,
      relatedTickets TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itsec_status ON it_security_incidents(status);`,
    `CREATE TABLE IF NOT EXISTS it_vulnerabilities (
      id TEXT PRIMARY KEY, vulnNo TEXT, assetRef TEXT, severity TEXT, source TEXT,
      discoveredDate TEXT, owner TEXT, dueDate TEXT, mitigation TEXT,
      status TEXT DEFAULT 'Open', evidence TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itvuln_status ON it_vulnerabilities(status);`,
    `CREATE TABLE IF NOT EXISTS it_access_requests (
      id TEXT PRIMARY KEY, requestNo TEXT, userName TEXT, system TEXT,
      requestedRole TEXT, justification TEXT, approver TEXT, effectiveDate TEXT,
      expiryDate TEXT, tempAccess INTEGER DEFAULT 0, provisioningStatus TEXT DEFAULT 'Not Provisioned',
      approvedBy TEXT, approvedDate TEXT, reviews TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS it_access_reviews (
      id TEXT PRIMARY KEY, reviewNo TEXT, userAccount TEXT, system TEXT,
      lastReviewDate TEXT, nextReviewDate TEXT, reviewer TEXT, status TEXT,
      findings TEXT, createdDate TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS it_backup_records (
      id TEXT PRIMARY KEY, system TEXT, policy TEXT, lastSuccess TEXT,
      lastFailed TEXT, retention TEXT, rpo TEXT, rto TEXT,
      restoreTestDate TEXT, restoreTestResult TEXT, owner TEXT, status TEXT,
      notes TEXT, createdDate TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS it_certificates (
      id TEXT PRIMARY KEY, name TEXT, owner TEXT, appRef TEXT, expiryDate TEXT,
      renewalStatus TEXT, changeRef TEXT, notes TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itcert_expiry ON it_certificates(expiryDate);`,
    `CREATE TABLE IF NOT EXISTS it_security_policies (
      id TEXT PRIMARY KEY, title TEXT, category TEXT, owner TEXT,
      reviewDate TEXT, status TEXT DEFAULT 'Active', ackRequired INTEGER DEFAULT 0,
      summary TEXT, createdDate TEXT
    );`,

    /* ── Requests, operations, notifications ── */
    `CREATE TABLE IF NOT EXISTS it_requests (
      id TEXT PRIMARY KEY, requestNo TEXT, requester TEXT, dept TEXT, type TEXT,
      justification TEXT, requiredDate TEXT, relatedApp TEXT, relatedAsset TEXT,
      requiredItem TEXT, estimatedCost REAL, status TEXT DEFAULT 'Submitted',
      managerApproval TEXT, managerBy TEXT, managerDate TEXT,
      itApproval TEXT, itBy TEXT, files TEXT, fulfilmentRef TEXT, fulfilmentType TEXT,
      dueDate TEXT, notes TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itreq_status ON it_requests(status);`,
    `CREATE TABLE IF NOT EXISTS it_events (
      id TEXT PRIMARY KEY, title TEXT, date TEXT, type TEXT, description TEXT,
      sourceRef TEXT, files TEXT, createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itevt_date ON it_events(date);`,
    `CREATE TABLE IF NOT EXISTS it_notifications (
      id TEXT PRIMARY KEY, dedupeKey TEXT UNIQUE, category TEXT, title TEXT,
      message TEXT, recordRef TEXT, recordType TEXT, priority TEXT DEFAULT 'Normal',
      read INTEGER DEFAULT 0, channel TEXT DEFAULT 'in-app', createdDate TEXT, createdBy TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itnotif_read ON it_notifications(read);`,
    `CREATE TABLE IF NOT EXISTS it_settings (
      id TEXT PRIMARY KEY, key TEXT UNIQUE, value TEXT, updatedBy TEXT, updatedDate TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS it_audit_log (
      id TEXT PRIMARY KEY, action TEXT, entity TEXT, entityId TEXT,
      user TEXT, date TEXT, details TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itaudit_entity ON it_audit_log(entity, entityId);`,

    /* ── Operational plan (Dec 2026): KPIs from the imported workbook, each piece of work, and its proof ── */
    `CREATE TABLE IF NOT EXISTS it_plan_kpis (
      id TEXT PRIMARY KEY, year INTEGER NOT NULL, no INTEGER NOT NULL, data TEXT NOT NULL DEFAULT '{}', updatedAt TEXT
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_itplan_no ON it_plan_kpis(year, no);`,
    `CREATE TABLE IF NOT EXISTS it_plan_records (
      id TEXT PRIMARY KEY, ref TEXT NOT NULL DEFAULT '', kpiId TEXT NOT NULL, kind TEXT NOT NULL, period TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL DEFAULT '{}', proofId TEXT, createdBy TEXT, createdAt TEXT, voidedAt TEXT, voidReason TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itplan_records ON it_plan_records(kpiId);`,
    `CREATE TABLE IF NOT EXISTS it_plan_files (
      id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0,
      uploadedBy TEXT, uploadedAt TEXT, content BLOB NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itplan_files ON it_plan_files(recordId);`,
    // The reports made from the plan. `data` is the frozen copy of the figures, `docx` the approved Word file.
    `CREATE TABLE IF NOT EXISTS it_plan_reports (
      id TEXT PRIMARY KEY, period TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL, words TEXT NOT NULL DEFAULT '{}', data TEXT,
      preparedBy TEXT, preparedName TEXT, createdAt TEXT, sentAt TEXT, approver TEXT, approverName TEXT, decidedBy TEXT, decidedAt TEXT, note TEXT, updatedAt TEXT, docx BLOB
    );`,
    `CREATE INDEX IF NOT EXISTS idx_itplan_reports ON it_plan_reports(period);`,
    // Where results come from by themselves (Zabbix, backup emails). `secret` is encrypted; this table is never served by the data bridge.
    `CREATE TABLE IF NOT EXISTS it_plan_links (
      id TEXT PRIMARY KEY, data TEXT NOT NULL DEFAULT '{}', secret TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '{}', updatedAt TEXT, updatedBy TEXT
    );`,
    // Pages of a proof as pictures, so the Word report can show them.
    `CREATE TABLE IF NOT EXISTS it_plan_pages (
      fileId TEXT NOT NULL, page INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, content BLOB NOT NULL, PRIMARY KEY (fileId, page)
    );`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] IT DDL failed:', e); }
  }

  /* ── Alignment: existing shared tables get the IT detail columns (additive) ── */
  addColumnIfMissing(db, 'it_change_requests', 'projectRef', 'TEXT');
  // tickets (legacy core table): SLA + detail fields for the service desk
  addColumnIfMissing(db, 'tickets', 'subcategory', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'impact', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'urgency', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'requesterDept', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'location', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'assetRef', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'projectRef', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'problemRef', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'files', 'TEXT');         // JSON attachments
  addColumnIfMissing(db, 'tickets', 'dueDate', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'responseDue', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'resolutionDue', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'slaStatus', 'TEXT');     // 'On Track' | 'Warning' | 'Breached' | 'Met'
  addColumnIfMissing(db, 'tickets', 'firstResponded', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'reopenedCount', 'INTEGER');
  addColumnIfMissing(db, 'tickets', 'rootCause', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'resolutionNotes', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'closedDate', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'createdBy', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'updatedDate', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'updatedBy', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'createdDateFallback', 'TEXT');
  // service desk v2 (Dec 2026): requester rating, major incident, SLA pause
  addColumnIfMissing(db, 'tickets', 'rating', 'INTEGER');
  addColumnIfMissing(db, 'tickets', 'ratingComment', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'ratedAt', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'majorIncident', 'INTEGER');
  addColumnIfMissing(db, 'tickets', 'pausedAt', 'TEXT');
  addColumnIfMissing(db, 'tickets', 'pausedMinutes', 'INTEGER');
  // knowledge base v2: who it is for, usage and feedback, source ticket
  addColumnIfMissing(db, 'it_kb_articles', 'audience', 'TEXT');
  addColumnIfMissing(db, 'it_kb_articles', 'views', 'INTEGER');
  addColumnIfMissing(db, 'it_kb_articles', 'helpful', 'INTEGER');
  addColumnIfMissing(db, 'it_kb_articles', 'notHelpful', 'INTEGER');
  addColumnIfMissing(db, 'it_kb_articles', 'sourceTicket', 'TEXT');
  addColumnIfMissing(db, 'it_kb_articles', 'createdDate', 'TEXT');
  addColumnIfMissing(db, 'it_problems', 'system', 'TEXT');
  addColumnIfMissing(db, 'it_problems', 'summary', 'TEXT');
  addColumnIfMissing(db, 'it_problems', 'rootCauseDate', 'TEXT');
  addColumnIfMissing(db, 'it_problems', 'kbRef', 'TEXT');
  addColumnIfMissing(db, 'it_kb_articles', 'viewLog', 'TEXT');
  addColumnIfMissing(db, 'it_kb_articles', 'voters', 'TEXT');
  /* IT Projects page (Phase 3): the last progress note IT recorded. */
  addColumnIfMissing(db, 'projects', 'lastNote', 'TEXT');
  /* IT Services & Status page (Phase 2): dependencies, users, uptime from the monitoring report, status note. */
  for (const col of ['dependsOn', 'usersCount', 'targetUptime', 'uptime30', 'statusNote', 'statusAt']) addColumnIfMissing(db, 'it_applications', col, 'TEXT');
  /* IT Security & Compliance page (Phase 2): one title, severity and due date on every security item. */
  addColumnIfMissing(db, 'it_vulnerabilities', 'title', 'TEXT');
  addColumnIfMissing(db, 'it_security_incidents', 'title', 'TEXT');
  addColumnIfMissing(db, 'it_security_incidents', 'dueDate', 'TEXT');
  addColumnIfMissing(db, 'it_access_reviews', 'severity', 'TEXT');
  addColumnIfMissing(db, 'it_access_reviews', 'evidence', 'TEXT');
  addColumnIfMissing(db, 'it_backup_records', 'severity', 'TEXT');
  addColumnIfMissing(db, 'it_security_policies', 'severity', 'TEXT');
  addColumnIfMissing(db, 'it_kb_articles', 'files', 'TEXT');
  // requests v2: who the request is for (new starter, leaver) and their checklist
  addColumnIfMissing(db, 'it_requests', 'forEmployee', 'TEXT');
  addColumnIfMissing(db, 'it_requests', 'checklist', 'TEXT');
  // integrations (existing table): integration-management detail (never expose apiKey)
  addColumnIfMissing(db, 'integrations', 'owner', 'TEXT');
  addColumnIfMissing(db, 'integrations', 'authMethod', 'TEXT');
  addColumnIfMissing(db, 'integrations', 'lastError', 'TEXT');
  addColumnIfMissing(db, 'integrations', 'retryPolicy', 'TEXT');
  addColumnIfMissing(db, 'integrations', 'monitoringStatus', 'TEXT');
  addColumnIfMissing(db, 'integrations', 'sourceSystem', 'TEXT');
  addColumnIfMissing(db, 'integrations', 'destSystem', 'TEXT');
  addColumnIfMissing(db, 'integrations', 'createdBy', 'TEXT');
  addColumnIfMissing(db, 'integrations', 'createdDate', 'TEXT');

  /* ── Default SLA policies (seed-once via PK ids it-sla-*) ── */
  try {
    const seeded = db.exec(`SELECT COUNT(*) FROM it_sla_policies`);
    if (!seeded.length || Number(seeded[0].values[0][0]) === 0) {
      const now = new Date().toISOString();
      const base = `INSERT OR IGNORE INTO it_sla_policies (id, name, priority, responseHours, resolutionHours, businessHoursOnly, warningPct, active) VALUES `;
      const values = [
        `('it-sla-critical','Critical SLA','Critical',0.5,4,1,75,1)`,
        `('it-sla-high','High SLA','High',2,8,1,75,1)`,
        `('it-sla-medium','Medium SLA','Medium',8,48,1,75,1)`,
        `('it-sla-low','Low SLA','Low',24,120,1,75,1)`,
      ];
      db.run(base + values.join(','));
    }
  } catch (e) { console.error('[db] IT SLA seed failed:', e); }
}

/* ═════════════════════════════════════════════════════════════════════════════════
   EVENT MANAGEMENT SCHEMA
   Events, venues, bookings, attendees, tickets, check-ins, vendors, contracts,
   resources, allocations, logistics, budget, expenses, purchase requests,
   sponsorships, risks, permits, incidents, safety checklists, documents,
   feedback, evaluations, approvals, audit trail, notifications, settings.
   ═════════════════════════════════════════════════════════════════════════════════ */

export function ensureEventsSchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS event_finance_allocations (
      eventId TEXT PRIMARY KEY NOT NULL, budgetId TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0),
      lpoAllocation INTEGER NOT NULL DEFAULT 0, advanceAllocation INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Approved', remarks TEXT NOT NULL DEFAULT '',
      reviewedBy TEXT NOT NULL DEFAULT '', reviewDate TEXT NOT NULL DEFAULT '',
      settlementStatus TEXT NOT NULL DEFAULT 'Open', closedBy TEXT NOT NULL DEFAULT '',
      closedDate TEXT NOT NULL DEFAULT ''
    );`,
    `CREATE TABLE IF NOT EXISTS event_finance_allocation_versions (
      id TEXT PRIMARY KEY NOT NULL, eventId TEXT NOT NULL, revisionNo INTEGER NOT NULL,
      budgetId TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL DEFAULT 0,
      lpoAllocation INTEGER NOT NULL DEFAULT 0, advanceAllocation INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Pending', remarks TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '',
      createdBy TEXT NOT NULL DEFAULT '', createdDate TEXT NOT NULL DEFAULT '',
      reviewedBy TEXT NOT NULL DEFAULT '', reviewDate TEXT NOT NULL DEFAULT ''
    );`,
    `CREATE TABLE IF NOT EXISTS event_finance_lpos (
      lpoKey TEXT PRIMARY KEY NOT NULL, eventId TEXT NOT NULL
    );`,
    `CREATE TABLE IF NOT EXISTS event_finance_advances (
      id TEXT PRIMARY KEY NOT NULL, eventId TEXT NOT NULL, requester TEXT NOT NULL,
      purpose TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0), status TEXT NOT NULL,
      returned INTEGER NOT NULL DEFAULT 0, cashAccount TEXT NOT NULL DEFAULT '', advanceAccount TEXT NOT NULL DEFAULT ''
    );`,
    `CREATE TABLE IF NOT EXISTS event_finance_bills (
      id TEXT PRIMARY KEY NOT NULL, advanceId TEXT NOT NULL, description TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount > 0), status TEXT NOT NULL,
      fileName TEXT NOT NULL, mime TEXT NOT NULL, fileData TEXT NOT NULL
    );`,
    `CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY, eventNo TEXT, title TEXT, code TEXT, type TEXT,
      category TEXT, description TEXT, objectives TEXT, organizer TEXT, owner TEXT,
      dept TEXT, priority TEXT, confidentiality TEXT, tags TEXT, template TEXT,
      status TEXT DEFAULT 'Draft', approvalStatus TEXT DEFAULT 'Not Submitted',
      startDate TEXT, startTime TEXT, endDate TEXT, endTime TEXT, timezone TEXT,
      venue TEXT, venueBooking TEXT, indoorOutdoor TEXT, format TEXT,
      expectedCapacity INTEGER DEFAULT 0, maxCapacity INTEGER DEFAULT 0,
      setupPeriod TEXT, dismantlingPeriod TEXT, backupVenue TEXT,
      eventManager TEXT, coordinators TEXT, responsibleTeams TEXT, milestones TEXT,
      agenda TEXT, operationalSchedule TEXT, dependencies TEXT,
      budget REAL DEFAULT 0, budgetCategory TEXT, costCenter TEXT, fundingSource TEXT,
      sponsorshipIncome REAL DEFAULT 0, expectedRevenue REAL DEFAULT 0, budgetOwner TEXT,
      staffRequirements TEXT, equipment TEXT, furniture TEXT, avEquipment TEXT,
      transport TEXT, catering TEXT, accommodation TEXT, security TEXT, medicalSupport TEXT,
      vendors TEXT, requiredPermits TEXT, safetyPlan TEXT, riskAssessment TEXT,
      insuranceRequirements TEXT, accessibilityRequirements TEXT, securityRequirements TEXT,
      requiredApprovals TEXT, supportingDocuments TEXT, recurrence TEXT, multiDay INTEGER DEFAULT 0,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT, updatedBy TEXT, softDeleted INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_events_status ON events(status);`,
    `CREATE INDEX IF NOT EXISTS idx_events_startDate ON events(startDate);`,
    `CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);`,
    `CREATE INDEX IF NOT EXISTS idx_events_dept ON events(dept);`,
    `CREATE TABLE IF NOT EXISTS event_milestones (
      id TEXT PRIMARY KEY, eventId TEXT, title TEXT, dueDate TEXT,
      status TEXT, owner TEXT, notes TEXT, createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_em_event ON event_milestones(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_tasks (
      id TEXT PRIMARY KEY, eventId TEXT, title TEXT, description TEXT,
      assignee TEXT, team TEXT, priority TEXT, status TEXT DEFAULT 'Open',
      startDate TEXT, dueDate TEXT, estimatedHrs REAL, actualHrs REAL,
      progress INTEGER DEFAULT 0, dependencies TEXT, attachments TEXT,
      comments TEXT, checklist TEXT, createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_et_event ON event_tasks(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_run_sheets (
      id TEXT PRIMARY KEY, eventId TEXT, date TEXT, startTime TEXT, endTime TEXT,
      activity TEXT, location TEXT, responsible TEXT, supportingTeam TEXT,
      requiredEquipment TEXT, preparationInstructions TEXT, notes TEXT, status TEXT,
      emergencyContact TEXT, version INTEGER DEFAULT 1, updatedBy TEXT, updatedDate TEXT,
      createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ers_event ON event_run_sheets(eventId);`,
    `CREATE TABLE IF NOT EXISTS venues (
      id TEXT PRIMARY KEY, venueNo TEXT, name TEXT, address TEXT, type TEXT,
      indoorOutdoor TEXT, maxCapacity INTEGER DEFAULT 0, facilities TEXT,
      accessibility TEXT, parking TEXT, powerAvailability TEXT, avFacilities TEXT,
      setupRequirements TEXT, contactPerson TEXT, internalExternal TEXT,
      rentalCost REAL DEFAULT 0, bookingConditions TEXT, requiredPermits TEXT,
      maintenanceDates TEXT, blackoutDates TEXT, documents TEXT, status TEXT DEFAULT 'Active',
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_venue_status ON venues(status);`,
    `CREATE TABLE IF NOT EXISTS venue_bookings (
      id TEXT PRIMARY KEY, bookingNo TEXT, venueId TEXT, venueName TEXT,
      eventId TEXT, eventTitle TEXT, startDate TEXT, startTime TEXT, endDate TEXT,
      endTime TEXT, setupStart TEXT, dismantlingEnd TEXT, status TEXT DEFAULT 'Requested',
      approvedBy TEXT, notes TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_vb_venue ON venue_bookings(venueId);`,
    `CREATE INDEX IF NOT EXISTS idx_vb_event ON venue_bookings(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_attendees (
      id TEXT PRIMARY KEY, registrationNo TEXT, eventId TEXT, fullName TEXT,
      organization TEXT, email TEXT, contactNumber TEXT, category TEXT,
      registrationStatus TEXT DEFAULT 'Registered', dietaryRequirements TEXT,
      accessibilityRequirements TEXT, invitationStatus TEXT, attendanceStatus TEXT,
      checkInTime TEXT, checkOutTime TEXT, badgeId TEXT, ticketId TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ea_event ON event_attendees(eventId);`,
    `CREATE INDEX IF NOT EXISTS idx_ea_email ON event_attendees(email);`,
    `CREATE TABLE IF NOT EXISTS event_tickets (
      id TEXT PRIMARY KEY, ticketNo TEXT, eventId TEXT, attendeeId TEXT,
      category TEXT, type TEXT, price REAL DEFAULT 0, qrCode TEXT,
      status TEXT DEFAULT 'Issued', issuedDate TEXT, usedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_et_event ON event_tickets(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_checkins (
      id TEXT PRIMARY KEY, eventId TEXT, attendeeId TEXT, timestamp TEXT,
      method TEXT, checkedBy TEXT, duplicate INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ec_event ON event_checkins(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_vendors (
      id TEXT PRIMARY KEY, vendorNo TEXT, name TEXT, serviceCategory TEXT,
      contactPerson TEXT, email TEXT, phone TEXT, status TEXT DEFAULT 'Active',
      approvedVendor INTEGER DEFAULT 0, serviceHistory TEXT, performanceRating REAL,
      contractDocuments TEXT, insuranceExpiry TEXT, complianceDocuments TEXT,
      documentExpiry TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ev_status ON event_vendors(status);`,
    `CREATE TABLE IF NOT EXISTS event_contracts (
      id TEXT PRIMARY KEY, contractNo TEXT, vendorId TEXT, vendorName TEXT,
      eventId TEXT, eventTitle TEXT, deliverables TEXT, startDate TEXT, endDate TEXT,
      renewalDate TEXT, paymentMilestones TEXT, value REAL DEFAULT 0, status TEXT DEFAULT 'Draft',
      documents TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ec_vendor ON event_contracts(vendorId);`,
    `CREATE INDEX IF NOT EXISTS idx_ec_event ON event_contracts(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_quotations (
      id TEXT PRIMARY KEY, quotationNo TEXT, vendorId TEXT, vendorName TEXT,
      eventId TEXT, eventTitle TEXT, description TEXT, amount REAL DEFAULT 0,
      validUntil TEXT, status TEXT DEFAULT 'Pending', createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_eq_event ON event_quotations(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_resources (
      id TEXT PRIMARY KEY, resourceNo TEXT, name TEXT, category TEXT, type TEXT,
      status TEXT DEFAULT 'Available', condition TEXT, quantity INTEGER DEFAULT 0,
      availableQuantity INTEGER DEFAULT 0, location TEXT, assetRef TEXT, notes TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_er_status ON event_resources(status);`,
    `CREATE TABLE IF NOT EXISTS event_resource_allocations (
      id TEXT PRIMARY KEY, allocationNo TEXT, eventId TEXT, eventTitle TEXT,
      resourceId TEXT, resourceName TEXT, quantity INTEGER DEFAULT 0,
      startDate TEXT, endDate TEXT, status TEXT DEFAULT 'Requested',
      approvedBy TEXT, issuedBy TEXT, issuedDate TEXT, returnedBy TEXT,
      returnedDate TEXT, conditionOnReturn TEXT, notes TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_era_event ON event_resource_allocations(eventId);`,
    `CREATE INDEX IF NOT EXISTS idx_era_resource ON event_resource_allocations(resourceId);`,
    `CREATE TABLE IF NOT EXISTS event_logistics (
      id TEXT PRIMARY KEY, logisticsNo TEXT, eventId TEXT, eventTitle TEXT,
      type TEXT, description TEXT, scheduledDate TEXT, scheduledTime TEXT,
      contactPerson TEXT, contactPhone TEXT, status TEXT DEFAULT 'Pending',
      notes TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_el_event ON event_logistics(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_budgets (
      id TEXT PRIMARY KEY, budgetNo TEXT, eventId TEXT, eventTitle TEXT,
      category TEXT, planned REAL DEFAULT 0, revised REAL DEFAULT 0,
      committed REAL DEFAULT 0, actual REAL DEFAULT 0, paid REAL DEFAULT 0,
      outstanding REAL DEFAULT 0, budgetOwner TEXT, status TEXT DEFAULT 'Draft',
      approvedBy TEXT, approvedDate TEXT, revisionReason TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_eb_event ON event_budgets(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_expenses (
      id TEXT PRIMARY KEY, expenseNo TEXT, eventId TEXT, eventTitle TEXT,
      category TEXT, description TEXT, amount REAL DEFAULT 0, vendorId TEXT,
      vendorName TEXT, invoiceRef TEXT, paymentStatus TEXT DEFAULT 'Pending',
      paidAmount REAL DEFAULT 0, paymentDate TEXT, approvedBy TEXT, approvedDate TEXT,
      attachments TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ee_event ON event_expenses(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_purchase_requests (
      id TEXT PRIMARY KEY, prNo TEXT, eventId TEXT, eventTitle TEXT,
      description TEXT, category TEXT, estimatedCost REAL DEFAULT 0,
      budgetAvailable REAL DEFAULT 0, status TEXT DEFAULT 'Draft',
      requestedBy TEXT, requestedDate TEXT, approvedBy TEXT, approvedDate TEXT,
      poRef TEXT, notes TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_epr_event ON event_purchase_requests(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_sponsors (
      id TEXT PRIMARY KEY, sponsorNo TEXT, name TEXT, contactPerson TEXT,
      email TEXT, phone TEXT, tier TEXT, status TEXT DEFAULT 'Prospect',
      proposedContribution REAL DEFAULT 0, cashContribution REAL DEFAULT 0,
      inKindContribution REAL DEFAULT 0, agreementStatus TEXT, contractDocuments TEXT,
      deliverables TEXT, brandingCommitments TEXT, exhibitionSpace TEXT,
      logoPlacement TEXT, paymentMilestones TEXT, outstandingContributions REAL DEFAULT 0,
      fulfillmentStatus TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_es_status ON event_sponsors(status);`,
    `CREATE TABLE IF NOT EXISTS event_sponsorships (
      id TEXT PRIMARY KEY, sponsorshipNo TEXT, eventId TEXT, eventTitle TEXT,
      sponsorId TEXT, sponsorName TEXT, tier TEXT, proposedContribution REAL DEFAULT 0,
      cashContribution REAL DEFAULT 0, inKindContribution REAL DEFAULT 0,
      agreementStatus TEXT, status TEXT DEFAULT 'Prospect',
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_esp_event ON event_sponsorships(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_risks (
      id TEXT PRIMARY KEY, riskNo TEXT, eventId TEXT, eventTitle TEXT,
      category TEXT, description TEXT, likelihood TEXT, impact TEXT,
      riskScore INTEGER DEFAULT 0, severity TEXT, preventiveControls TEXT,
      mitigationActions TEXT, owner TEXT, targetDate TEXT, status TEXT DEFAULT 'Open',
      residualRisk TEXT, reviewHistory TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_er_event ON event_risks(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_permits (
      id TEXT PRIMARY KEY, permitNo TEXT, eventId TEXT, eventTitle TEXT,
      permitType TEXT, issuingAuthority TEXT, applicationRef TEXT, applicationDate TEXT,
      submissionStatus TEXT, approvalStatus TEXT, expiryDate TEXT, renewalDate TEXT,
      responsibleEmployee TEXT, conditions TEXT, documents TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ep_event ON event_permits(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_incidents (
      id TEXT PRIMARY KEY, incidentNo TEXT, eventId TEXT, eventTitle TEXT,
      type TEXT, severity TEXT, description TEXT, reportedBy TEXT, reportedDate TEXT,
      correctiveActions TEXT, responsiblePerson TEXT, closureEvidence TEXT,
      status TEXT DEFAULT 'Open', createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ei_event ON event_incidents(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_safety_checklists (
      id TEXT PRIMARY KEY, eventId TEXT, eventTitle TEXT, category TEXT,
      items TEXT, status TEXT DEFAULT 'Pending', createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_esc_event ON event_safety_checklists(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_documents (
      id TEXT PRIMARY KEY, documentNo TEXT, eventId TEXT, eventTitle TEXT,
      name TEXT, category TEXT, filePath TEXT, fileSize INTEGER DEFAULT 0,
      fileType TEXT, version INTEGER DEFAULT 1, approvalStatus TEXT,
      expiryDate TEXT, uploadedBy TEXT, uploadedDate TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ed_event ON event_documents(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_feedback (
      id TEXT PRIMARY KEY, feedbackNo TEXT, eventId TEXT, eventTitle TEXT,
      type TEXT, respondentName TEXT, respondentEmail TEXT, rating INTEGER DEFAULT 0,
      comments TEXT, surveyResponses TEXT, createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ef_event ON event_feedback(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_evaluations (
      id TEXT PRIMARY KEY, evaluationNo TEXT, eventId TEXT, eventTitle TEXT,
      attendanceVsRegistration REAL, plannedVsActualBudget REAL, objectivesAchieved INTEGER,
      operationalIssues TEXT, incidents TEXT, lessonsLearned TEXT, recommendations TEXT,
      finalReport TEXT, status TEXT DEFAULT 'Draft', approvedBy TEXT, approvedDate TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_eev_event ON event_evaluations(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_approvals (
      id TEXT PRIMARY KEY, approvalNo TEXT, eventId TEXT, eventTitle TEXT,
      approver TEXT, approverRole TEXT, decision TEXT DEFAULT 'Pending',
      comments TEXT, timestamp TEXT, previousStatus TEXT, newStatus TEXT,
      createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ea_event ON event_approvals(eventId);`,
    `CREATE TABLE IF NOT EXISTS event_audit_log (
      id TEXT PRIMARY KEY, action TEXT, entity TEXT, entityId TEXT,
      user TEXT, date TEXT, details TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_eaudit_entity ON event_audit_log(entity, entityId);`,
    `CREATE TABLE IF NOT EXISTS event_notifications (
      id TEXT PRIMARY KEY, dedupeKey TEXT UNIQUE, category TEXT, title TEXT,
      message TEXT, recordRef TEXT, recordType TEXT, priority TEXT DEFAULT 'Normal',
      read INTEGER DEFAULT 0, channel TEXT DEFAULT 'in-app', createdDate TEXT, createdBy TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_enotif_read ON event_notifications(read);`,
    `CREATE TABLE IF NOT EXISTS event_requests (
      id TEXT PRIMARY KEY, requestNo TEXT, title TEXT, description TEXT, type TEXT,
      category TEXT, requestedBy TEXT, requesterEmail TEXT, dept TEXT, preferredDate TEXT,
      expectedAttendees INTEGER DEFAULT 0, estimatedBudget REAL DEFAULT 0, priority TEXT,
      status TEXT DEFAULT 'Submitted', reviewedBy TEXT, reviewedDate TEXT, decision TEXT,
      comments TEXT, convertedEventId TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ereq_status ON event_requests(status);`,

    `CREATE TABLE IF NOT EXISTS event_settings (
      id TEXT PRIMARY KEY, key TEXT UNIQUE, value TEXT, updatedBy TEXT, updatedDate TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS event_records (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', createdAt TEXT NOT NULL DEFAULT ''
    );`,
    `CREATE INDEX IF NOT EXISTS idx_event_records_kind ON event_records(kind);`,
    `CREATE TABLE IF NOT EXISTS event_files (
      id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0,
      uploadedBy TEXT, uploadedAt TEXT, content BLOB NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_event_files_record ON event_files(recordId);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] Events DDL failed:', e); }
  }
  // Public document references for event money movements.
  addColumnIfMissing(db, 'event_finance_advances', 'facRef', 'TEXT');
  addColumnIfMissing(db, 'event_finance_bills', 'facRef', 'TEXT');
  // Category pools (Workflow D) and the released / closed state of the event budget.
  addColumnIfMissing(db, 'event_finance_allocations', 'lpoAllocation', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'event_finance_allocations', 'advanceAllocation', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'event_finance_allocations', 'status', `TEXT NOT NULL DEFAULT 'Approved'`);
  addColumnIfMissing(db, 'event_finance_allocations', 'settlementStatus', `TEXT NOT NULL DEFAULT 'Open'`);
  addColumnIfMissing(db, 'event_finance_allocations', 'remarks', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_allocations', 'reviewedBy', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_allocations', 'reviewDate', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_allocations', 'closedBy', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_allocations', 'closedDate', `TEXT NOT NULL DEFAULT ''`);
  // Section 12: alerts name the account that must act next, and every
  // rejection or return carries the reason it was decided on.
  addColumnIfMissing(db, 'event_notifications', 'recipient', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_notifications', 'recipientRole', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_advances', 'reason', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_advances', 'decisionBy', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_advances', 'decisionDate', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_bills', 'reason', `TEXT NOT NULL DEFAULT ''`);
  /* Event approval is a chain, not a switch: Marketing reviews the event,
     Finance prepares the budget from the department plan, the General Manager
     releases it. The stage records who has signed off, while approvalStatus
     keeps its coarse meaning for every existing screen. An invoice names the
     person who uploaded it and the person who verified it, and operational
     completion is recorded apart from financial closure. */
  addColumnIfMissing(db, 'events', 'approvalStage', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'events', 'operationalStatus', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_bills', 'invoiceNo', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_bills', 'lpoKey', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_bills', 'uploadedBy', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_bills', 'uploadedAt', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_bills', 'verifiedBy', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_bills', 'verifiedAt', `TEXT NOT NULL DEFAULT ''`);
  /* The LPO threshold is judged on the total transaction value, so the tax is
     kept apart from the net commitment instead of being folded into it, and a
     requisition names the supplier it is asking for. */
  addColumnIfMissing(db, 'event_finance_advances', 'vat', `REAL NOT NULL DEFAULT 0`);
  addColumnIfMissing(db, 'event_finance_advances', 'category', `TEXT NOT NULL DEFAULT ''`);
  /* The request date was never kept, so a purchase could not be compared with
     the others raised around it. Split detection needs it. */
  addColumnIfMissing(db, 'event_finance_advances', 'date', `TEXT NOT NULL DEFAULT ''`);
  /* An advance is borrowed money: it needs the date by which the receipts and
     the remaining cash are due back, or nothing ever makes it overdue. */
  addColumnIfMissing(db, 'event_finance_advances', 'settlementDue', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_purchase_requests', 'vat', `REAL NOT NULL DEFAULT 0`);
  addColumnIfMissing(db, 'event_purchase_requests', 'supplier', `TEXT NOT NULL DEFAULT ''`);
  /* The requisition carries the procurement detail Finance needs to raise the
     LPO without asking the event team for it again by email. */
  addColumnIfMissing(db, 'event_purchase_requests', 'quantity', `REAL NOT NULL DEFAULT 0`);
  addColumnIfMissing(db, 'event_purchase_requests', 'unitPrice', `REAL NOT NULL DEFAULT 0`);
  addColumnIfMissing(db, 'event_purchase_requests', 'deliveryDate', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_purchase_requests', 'justification', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_purchase_requests', 'budgetId', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_purchase_requests', 'attachments', `TEXT NOT NULL DEFAULT '[]'`);
  /* A supplier invoice is an accounting document: who issued it, on what date,
     under which TRN and with how much tax in it. */
  addColumnIfMissing(db, 'event_finance_bills', 'supplier', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_bills', 'supplierTrn', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_bills', 'invoiceDate', `TEXT NOT NULL DEFAULT ''`);
  addColumnIfMissing(db, 'event_finance_bills', 'vat', `REAL NOT NULL DEFAULT 0`);
  addColumnIfMissing(db, 'event_finance_bills', 'category', `TEXT NOT NULL DEFAULT ''`);
  /* One supplier invoice is often several pages, and a purchase has quotation,
     comparison and delivery notes with it. */
  addColumnIfMissing(db, 'event_finance_bills', 'attachments', `TEXT NOT NULL DEFAULT '[]'`);
  /* Fields the design's pages keep beside the original columns. */
  for (const table of ['events', 'event_tasks', 'event_requests', 'event_attendees', 'event_run_sheets', 'event_milestones', 'venues', 'venue_bookings',
    'event_vendors', 'event_sponsors', 'event_sponsorships', 'event_permits', 'event_risks', 'event_incidents', 'event_feedback', 'event_evaluations']) {
    addColumnIfMissing(db, table, 'data', 'TEXT');
  }
}


/* ═════════════════════════════════════════════════════════════════════════════════

/* ══════════════════════════════════════════════════════════════════════════════════
   DESTINATION ADMINISTRATION SCHEMA
   ══════════════════════════════════════════════════════════════════════════════════ */
export function ensureDestinationSchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS destinations (
      id TEXT PRIMARY KEY, destNo TEXT, name TEXT, category TEXT, type TEXT,
      description TEXT, region TEXT, address TEXT, latitude TEXT, longitude TEXT,
      manager TEXT, rangerTeam TEXT, operatingHours TEXT, status TEXT DEFAULT 'Active',
      visitorCapacity INTEGER DEFAULT 0, publicAccess INTEGER DEFAULT 1,
      seasonalAvailability TEXT, accessInstructions TEXT, safetyRequirements TEXT,
      accessibilityInfo TEXT, emergencyContact TEXT, permits TEXT, insurance TEXT,
      photographs TEXT, statusText TEXT, condition TEXT DEFAULT 'Good',
      lastInspection TEXT, nextMaintenance TEXT, openRisks INTEGER DEFAULT 0,
      operationalRestrictions TEXT, cumulativeCosts REAL DEFAULT 0,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT, updatedBy TEXT,
      softDeleted INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_dest_status ON destinations(status);`,
    `CREATE INDEX IF NOT EXISTS idx_dest_region ON destinations(region);`,
    `CREATE INDEX IF NOT EXISTS idx_dest_category ON destinations(category);`,
    `CREATE INDEX IF NOT EXISTS idx_dest_manager ON destinations(manager);`,
    `CREATE INDEX IF NOT EXISTS idx_dest_softDeleted ON destinations(softDeleted);`,

    `CREATE TABLE IF NOT EXISTS destination_zones (
      id TEXT PRIMARY KEY, zoneNo TEXT, destId TEXT, destName TEXT, name TEXT,
      type TEXT, description TEXT, capacity INTEGER DEFAULT 0, status TEXT DEFAULT 'Active',
      accessInstructions TEXT, safetyRequirements TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_dz_dest ON destination_zones(destId);`,

    `CREATE TABLE IF NOT EXISTS destination_facilities (
      id TEXT PRIMARY KEY, facilityNo TEXT, destId TEXT, destName TEXT, zoneId TEXT,
      zoneName TEXT, name TEXT, type TEXT, description TEXT, condition TEXT DEFAULT 'Good',
      status TEXT DEFAULT 'Active', installedDate TEXT, nextService TEXT, responsible TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_df_dest ON destination_facilities(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_df_zone ON destination_facilities(zoneId);`,

    `CREATE TABLE IF NOT EXISTS destination_assets (
      id TEXT PRIMARY KEY, assetNo TEXT, destId TEXT, destName TEXT, zoneId TEXT,
      facilityId TEXT, erpAssetId TEXT, name TEXT, category TEXT, subCategory TEXT, description TEXT,
      manufacturer TEXT, model TEXT, serialNumber TEXT, purchaseDate TEXT,
      installationDate TEXT, warrantyExpiry TEXT, expectedLifeYears INTEGER DEFAULT 0,
      condition TEXT DEFAULT 'Good', status TEXT DEFAULT 'Active', replacementValue REAL DEFAULT 0,
      maintenanceSchedule TEXT, lastMaintenance TEXT, nextMaintenance TEXT,
      responsiblePerson TEXT, photographs TEXT, documents TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT, softDeleted INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_da_dest ON destination_assets(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_da_zone ON destination_assets(zoneId);`,
    `CREATE INDEX IF NOT EXISTS idx_da_status ON destination_assets(status);`,

    `CREATE TABLE IF NOT EXISTS maintenance_requests (
      id TEXT PRIMARY KEY, requestNo TEXT, destId TEXT, destName TEXT, zoneId TEXT,
      facilityId TEXT, assetId TEXT, requestDate TEXT, reportedBy TEXT,
      category TEXT, description TEXT, priority TEXT DEFAULT 'Medium', severity TEXT,
      safetyImpact TEXT, operationalImpact TEXT, attachments TEXT,
      requestedCompletionDate TEXT, estimatedCost REAL DEFAULT 0,
      suggestedAction TEXT, assignedManager TEXT, status TEXT DEFAULT 'Draft',
      comments TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_mr_dest ON maintenance_requests(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_mr_status ON maintenance_requests(status);`,
    `CREATE INDEX IF NOT EXISTS idx_mr_category ON maintenance_requests(category);`,

    `CREATE TABLE IF NOT EXISTS destination_work_orders (
      id TEXT PRIMARY KEY, workOrderNo TEXT, requestId TEXT, requestNo TEXT,
      destId TEXT, destName TEXT, zoneId TEXT, facilityId TEXT, assetId TEXT,
      scopeOfWork TEXT, assignedTo TEXT, assignedRole TEXT, priority TEXT, maintenanceType TEXT,
      scheduledStart TEXT, scheduledEnd TEXT, actualStart TEXT, actualEnd TEXT,
      labourHours REAL DEFAULT 0, materials TEXT, equipment TEXT,
      contractorCharges REAL DEFAULT 0, transportCosts REAL DEFAULT 0,
      estimatedCost REAL DEFAULT 0, approvedCost REAL DEFAULT 0, actualCost REAL DEFAULT 0,
      beforePhotos TEXT, afterPhotos TEXT, completionChecklist TEXT,
      technicalNotes TEXT, inspectionResults TEXT, supervisorApproval TEXT,
      safetyVerification TEXT, poRef TEXT, invoiceRef TEXT,
      completionReport TEXT, status TEXT DEFAULT 'Draft',
      createdBy TEXT, createdDate TEXT, updatedDate TEXT, updatedBy TEXT,
      softDeleted INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_wo_dest ON destination_work_orders(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_wo_request ON destination_work_orders(requestId);`,
    `CREATE INDEX IF NOT EXISTS idx_wo_status ON destination_work_orders(status);`,
    `CREATE INDEX IF NOT EXISTS idx_wo_assigned ON destination_work_orders(assignedTo);`,

    `CREATE TABLE IF NOT EXISTS maintenance_schedules (
      id TEXT PRIMARY KEY, scheduleNo TEXT, destId TEXT, destName TEXT, assetId TEXT,
      facilityId TEXT, zoneId TEXT, checklist TEXT, frequency TEXT,
      lastCompletion TEXT, nextDue TEXT, responsibleTeam TEXT,
      estimatedCost REAL DEFAULT 0, requiredMaterials TEXT,
      overdue INTEGER DEFAULT 0, completionEvidence TEXT, status TEXT DEFAULT 'Active',
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ms_dest ON maintenance_schedules(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_ms_nextDue ON maintenance_schedules(nextDue);`,
    `CREATE INDEX IF NOT EXISTS idx_ms_status ON maintenance_schedules(status);`,

    `CREATE TABLE IF NOT EXISTS inspections (
      id TEXT PRIMARY KEY, inspectionNo TEXT, destId TEXT, destName TEXT,
      zoneId TEXT, facilityId TEXT, assetId TEXT, inspectionType TEXT,
      inspector TEXT, inspectionDate TEXT, checklist TEXT,
      result TEXT DEFAULT 'Pass', severity TEXT, observations TEXT,
      photographs TEXT, correctiveActions TEXT, linkedRequestId TEXT,
      reviewer TEXT, signoff TEXT, nextInspectionDate TEXT,
      status TEXT DEFAULT 'Completed', createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ins_dest ON inspections(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_ins_type ON inspections(inspectionType);`,
    `CREATE INDEX IF NOT EXISTS idx_ins_result ON inspections(result);`,

    `CREATE TABLE IF NOT EXISTS modifications (
      id TEXT PRIMARY KEY, modNo TEXT, destId TEXT, destName TEXT, zoneId TEXT,
      facilityId TEXT, existingCondition TEXT, reasonForModification TEXT,
      proposedWork TEXT, expectedBenefits TEXT, technicalDrawings TEXT,
      beforePhotos TEXT, estimatedBudget REAL DEFAULT 0, fundingSource TEXT,
      projectManager TEXT, contractor TEXT, projectSchedule TEXT,
      requiredPermits TEXT, safetyAssessment TEXT, environmentalAssessment TEXT,
      supportingDocuments TEXT, status TEXT DEFAULT 'Draft',
      actualCost REAL DEFAULT 0, progress INTEGER DEFAULT 0,
      completionDate TEXT, handoverDate TEXT, assetUpdated INTEGER DEFAULT 0,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT, updatedBy TEXT,
      softDeleted INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_mod_dest ON modifications(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_mod_status ON modifications(status);`,
    `CREATE INDEX IF NOT EXISTS idx_mod_pm ON modifications(projectManager);`,

    `CREATE TABLE IF NOT EXISTS modification_milestones (
      id TEXT PRIMARY KEY, modId TEXT, modNo TEXT, title TEXT,
      dueDate TEXT, status TEXT DEFAULT 'Pending', owner TEXT,
      completionEvidence TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_mm_mod ON modification_milestones(modId);`,

    `CREATE TABLE IF NOT EXISTS destination_budgets (
      id TEXT PRIMARY KEY, budgetNo TEXT, destId TEXT, destName TEXT,
      category TEXT, planned REAL DEFAULT 0, revised REAL DEFAULT 0,
      committed REAL DEFAULT 0, actual REAL DEFAULT 0, paid REAL DEFAULT 0,
      outstanding REAL DEFAULT 0, budgetOwner TEXT, status TEXT DEFAULT 'Draft',
      approvedBy TEXT, approvedDate TEXT, costCenter TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_db_dest ON destination_budgets(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_db_status ON destination_budgets(status);`,

    `CREATE TABLE IF NOT EXISTS destination_costs (
      id TEXT PRIMARY KEY, costNo TEXT, destId TEXT, destName TEXT,
      workOrderId TEXT, workOrderNo TEXT, category TEXT, description TEXT,
      amount REAL DEFAULT 0, vendorId TEXT, vendorName TEXT, invoiceRef TEXT,
      poRef TEXT, paymentStatus TEXT DEFAULT 'Pending', paidAmount REAL DEFAULT 0,
      paymentDate TEXT, approvedBy TEXT, approvedDate TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_dc_dest ON destination_costs(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_dc_wo ON destination_costs(workOrderId);`,

    `CREATE TABLE IF NOT EXISTS destination_invoices (
      id TEXT PRIMARY KEY, invoiceNo TEXT, destId TEXT, destName TEXT,
      vendor TEXT, amount REAL DEFAULT 0, date TEXT, category TEXT,
      description TEXT, status TEXT DEFAULT 'Pending', workOrderId TEXT,
      poRef TEXT, paidAmount REAL DEFAULT 0, paymentDate TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_dinv_dest ON destination_invoices(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_dinv_status ON destination_invoices(status);`,

    `CREATE TABLE IF NOT EXISTS contractor_assignments (
      id TEXT PRIMARY KEY, assignmentNo TEXT, destId TEXT, destName TEXT,
      workOrderId TEXT, workOrderNo TEXT, contractorId TEXT, contractorName TEXT,
      serviceCategory TEXT, assignedDate TEXT, startDate TEXT, endDate TEXT,
      agreedRate REAL DEFAULT 0, status TEXT DEFAULT 'Assigned',
      completionTime TEXT, qualityRating INTEGER, complianceStatus TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ca_dest ON contractor_assignments(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_ca_contractor ON contractor_assignments(contractorId);`,

    `CREATE TABLE IF NOT EXISTS inventory_usage (
      id TEXT PRIMARY KEY, usageNo TEXT, destId TEXT, destName TEXT,
      workOrderId TEXT, workOrderNo TEXT, itemId TEXT, itemName TEXT,
      category TEXT, unitOfMeasure TEXT, quantity REAL DEFAULT 0,
      unitCost REAL DEFAULT 0, totalCost REAL DEFAULT 0,
      storageLocation TEXT, issuedBy TEXT, issuedDate TEXT,
      status TEXT DEFAULT 'Issued', returnedQty REAL DEFAULT 0,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_iu_dest ON inventory_usage(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_iu_wo ON inventory_usage(workOrderId);`,

    /* Rangers */
    `CREATE TABLE IF NOT EXISTS destination_rangers (
      id TEXT PRIMARY KEY, rangerNo TEXT, empId TEXT, name TEXT, designation TEXT,
      qualifications TEXT, certificationExpiry TEXT, region TEXT, destinations TEXT,
      workSchedule TEXT, availability TEXT DEFAULT 'Available', assignedEquipment TEXT,
      trainingRecords TEXT, status TEXT DEFAULT 'Active',
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_dr_emp ON destination_rangers(empId);`,
    `CREATE INDEX IF NOT EXISTS idx_dr_status ON destination_rangers(status);`,

    /* Ranger field assignments */
    `CREATE TABLE IF NOT EXISTS destination_assignments (
      id TEXT PRIMARY KEY, assignmentNo TEXT, rangerId TEXT, rangerName TEXT,
      destId TEXT, destName TEXT, type TEXT, refId TEXT, refType TEXT,
      scheduledDate TEXT, startTime TEXT, completionTime TEXT, status TEXT DEFAULT 'Assigned',
      findings TEXT, photographs TEXT, materials TEXT, labourHours REAL DEFAULT 0,
      followUp TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_dasg_ranger ON destination_assignments(rangerId);`,
    `CREATE INDEX IF NOT EXISTS idx_dasg_dest ON destination_assignments(destId);`,

    `CREATE TABLE IF NOT EXISTS warnings (
      id TEXT PRIMARY KEY, warningNo TEXT, destId TEXT, destName TEXT,
      zoneId TEXT, location TEXT, riskDescription TEXT, severity TEXT,
      dateIdentified TEXT, reportedBy TEXT, photographs TEXT,
      immediateControls TEXT, responsibleManager TEXT,
      linkedRequestId TEXT, accessRestriction TEXT, reviewDate TEXT,
      resolutionEvidence TEXT, closureApproval TEXT,
      status TEXT DEFAULT 'Reported', createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_warn_dest ON warnings(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_warn_status ON warnings(status);`,
    `CREATE INDEX IF NOT EXISTS idx_warn_severity ON warnings(severity);`,

    `CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY, incidentNo TEXT, destId TEXT, destName TEXT,
      zoneId TEXT, location TEXT, type TEXT, severity TEXT,
      description TEXT, dateTime TEXT, reportedBy TEXT, evidence TEXT,
      investigationFindings TEXT, correctiveActions TEXT, preventiveActions TEXT,
      linkedWorkOrderId TEXT, closureApproval TEXT,
      status TEXT DEFAULT 'Open', createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_inc_dest ON incidents(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_inc_status ON incidents(status);`,
    `CREATE INDEX IF NOT EXISTS idx_inc_severity ON incidents(severity);`,

    `CREATE TABLE IF NOT EXISTS fines (
      id TEXT PRIMARY KEY, fineNo TEXT, destId TEXT, destName TEXT,
      incidentId TEXT, violationCategory TEXT, dateTime TEXT,
      evidence TEXT, policyReference TEXT, amount REAL DEFAULT 0, currency TEXT DEFAULT 'AED',
      issuingOfficer TEXT, status TEXT DEFAULT 'Draft', appealStatus TEXT,
      paymentStatus TEXT DEFAULT 'Unpaid', paidAmount REAL DEFAULT 0,
      paymentDate TEXT, resolutionDetails TEXT, documents TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_fine_dest ON fines(destId);`,
    `CREATE INDEX IF NOT EXISTS idx_fine_status ON fines(status);`,

    `CREATE TABLE IF NOT EXISTS destination_documents (
      id TEXT PRIMARY KEY, documentNo TEXT, destId TEXT, destName TEXT,
      name TEXT, category TEXT, filePath TEXT, fileSize INTEGER DEFAULT 0,
      fileType TEXT, version INTEGER DEFAULT 1, expiryDate TEXT,
      uploadedBy TEXT, uploadedDate TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ddoc_dest ON destination_documents(destId);`,

    `CREATE TABLE IF NOT EXISTS destination_approvals (
      id TEXT PRIMARY KEY, approvalNo TEXT, destId TEXT, destName TEXT,
      approver TEXT, approverRole TEXT, decision TEXT DEFAULT 'Pending',
      comments TEXT, timestamp TEXT, previousStatus TEXT, newStatus TEXT,
      createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_dappr_dest ON destination_approvals(destId);`,

    `CREATE TABLE IF NOT EXISTS destination_audit_log (
      id TEXT PRIMARY KEY, action TEXT, entity TEXT, entityId TEXT,
      user TEXT, date TEXT, details TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_daudit_entity ON destination_audit_log(entity, entityId);`,

    `CREATE TABLE IF NOT EXISTS destination_notifications (
      id TEXT PRIMARY KEY, dedupeKey TEXT UNIQUE, category TEXT, title TEXT,
      message TEXT, recordRef TEXT, recordType TEXT, priority TEXT DEFAULT 'Normal',
      read INTEGER DEFAULT 0, channel TEXT DEFAULT 'in-app', createdDate TEXT, createdBy TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_dnotif_read ON destination_notifications(read);`,

    `CREATE TABLE IF NOT EXISTS destination_settings (
      id TEXT PRIMARY KEY, key TEXT UNIQUE, value TEXT, updatedBy TEXT, updatedDate TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS destination_records (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', createdAt TEXT NOT NULL DEFAULT ''
    );`,
    `CREATE INDEX IF NOT EXISTS idx_destination_records_kind ON destination_records(kind);`,
    `CREATE TABLE IF NOT EXISTS destination_files (
      id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0,
      uploadedBy TEXT, uploadedAt TEXT, content BLOB NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_destination_files_record ON destination_files(recordId);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] Destination DDL failed:', e); }
  }
  try { addColumnIfMissing(db, 'destination_work_orders', 'maintenanceType', 'TEXT'); } catch { /* table not created yet */ }
  try { addColumnIfMissing(db, 'destination_assets', 'erpAssetId', 'TEXT'); } catch { /* table not created yet */ }
  try { addColumnIfMissing(db, 'inventory_usage', 'status', "TEXT DEFAULT 'Issued'"); } catch { /* table not created yet */ }
  try { addColumnIfMissing(db, 'inventory_usage', 'returnedQty', 'REAL DEFAULT 0'); } catch { /* table not created yet */ }
  // The V2 pages keep the fields these tables have no column for here.
  for (const table of ['destinations', 'warnings', 'destination_rangers', 'destination_assignments', 'inspections', 'incidents', 'fines', 'destination_work_orders', 'destination_facilities', 'destination_budgets', 'destination_costs']) {
    try { addColumnIfMissing(db, table, 'data', 'TEXT'); } catch { /* table not created yet */ }
  }
}

export function ensureTrainingSchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS training_courses (
      id TEXT PRIMARY KEY, code TEXT, name TEXT, category TEXT, description TEXT, syllabus TEXT,
      level TEXT, mode TEXT, duration TEXT, classroomHours REAL DEFAULT 0, practicalHours REAL DEFAULT 0,
      capacity INTEGER DEFAULT 0, price REAL DEFAULT 0, registrationFee REAL DEFAULT 0, classroomFee REAL DEFAULT 0,
      practicalFee REAL DEFAULT 0, materialsFee REAL DEFAULT 0, assessmentFee REAL DEFAULT 0, certificateFee REAL DEFAULT 0,
      discount REAL DEFAULT 0, discountType TEXT, tax REAL DEFAULT 0, status TEXT DEFAULT 'Draft',
      trainerId TEXT, trainerName TEXT, prerequisites TEXT, competencies TEXT, assessmentRequirements TEXT,
      certificationRules TEXT, startDate TEXT, endDate TEXT, registrationDeadline TEXT, venue TEXT,
      riskAssessment TEXT, equipment TEXT, materials TEXT, enrolledCount INTEGER DEFAULT 0,
      revenue REAL DEFAULT 0, completionRate REAL DEFAULT 0, createdBy TEXT, createdDate TEXT,
      updatedDate TEXT, updatedBy TEXT, softDeleted INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_tc_status ON training_courses(status);`,
    `CREATE INDEX IF NOT EXISTS idx_tc_category ON training_courses(category);`,

    `CREATE TABLE IF NOT EXISTS training_batches (
      id TEXT PRIMARY KEY, courseId TEXT, courseName TEXT, name TEXT, code TEXT,
      startDate TEXT, endDate TEXT, capacity INTEGER DEFAULT 0, enrolledCount INTEGER DEFAULT 0,
      trainerId TEXT, trainerName TEXT, venue TEXT, status TEXT DEFAULT 'Planned', notes TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_tb_course ON training_batches(courseId);`,

    `CREATE TABLE IF NOT EXISTS training_students (
      id TEXT PRIMARY KEY, name TEXT, gender TEXT, nationality TEXT, idNumber TEXT, mobile TEXT,
      email TEXT, company TEXT, emergencyContact TEXT, address TEXT, registrationDate TEXT,
      status TEXT DEFAULT 'Active', notes TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT,
      softDeleted INTEGER DEFAULT 0
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ts_status ON training_students(status);`,

    `CREATE TABLE IF NOT EXISTS training_trainers (
      id TEXT PRIMARY KEY, name TEXT, nationality TEXT, contact TEXT, email TEXT,
      qualifications TEXT, certifications TEXT, expertise TEXT, experience INTEGER DEFAULT 0,
      status TEXT DEFAULT 'Active', rating REAL DEFAULT 0, sessionsCompleted INTEGER DEFAULT 0,
      competencyAreas TEXT, availability TEXT, qualificationExpiry TEXT, practicalAuthorized INTEGER DEFAULT 0,
      notes TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT, softDeleted INTEGER DEFAULT 0
    );`,

    `CREATE TABLE IF NOT EXISTS training_enrollments (
      id TEXT PRIMARY KEY, studentId TEXT, studentName TEXT, courseId TEXT, courseName TEXT,
      batchId TEXT, batchName TEXT, enrollDate TEXT, status TEXT DEFAULT 'Pending',
      priceBreakdown TEXT, discount REAL DEFAULT 0, total REAL DEFAULT 0, paid REAL DEFAULT 0,
      outstanding REAL DEFAULT 0, paymentStatus TEXT DEFAULT 'Unpaid', notes TEXT,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_te_student ON training_enrollments(studentId);`,
    `CREATE INDEX IF NOT EXISTS idx_te_course ON training_enrollments(courseId);`,
    `CREATE INDEX IF NOT EXISTS idx_te_batch ON training_enrollments(batchId);`,

    `CREATE TABLE IF NOT EXISTS training_classroom_sessions (
      id TEXT PRIMARY KEY, sessionId TEXT, courseId TEXT, courseName TEXT, batchId TEXT,
      trainerId TEXT, trainerName TEXT, roomId TEXT, title TEXT, date TEXT, startTime TEXT, endTime TEXT,
      duration REAL DEFAULT 0, capacity INTEGER DEFAULT 0, status TEXT DEFAULT 'Scheduled',
      topic TEXT, notes TEXT, materials TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_tcs_course ON training_classroom_sessions(courseId);`,
    `CREATE INDEX IF NOT EXISTS idx_tcs_date ON training_classroom_sessions(date);`,

    `CREATE TABLE IF NOT EXISTS training_practical_sessions (
      id TEXT PRIMARY KEY, sessionId TEXT, courseId TEXT, courseName TEXT, batchId TEXT,
      trainerId TEXT, trainerName TEXT, location TEXT, route TEXT, date TEXT, startTime TEXT, endTime TEXT,
      duration REAL DEFAULT 0, capacity INTEGER DEFAULT 0, status TEXT DEFAULT 'Scheduled',
      safetyChecklist TEXT, safetyApprovedBy TEXT, safetyApprovedDate TEXT, weather TEXT,
      emergencyContacts TEXT, equipment TEXT, notes TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_tps_course ON training_practical_sessions(courseId);`,
    `CREATE INDEX IF NOT EXISTS idx_tps_date ON training_practical_sessions(date);`,

    `CREATE TABLE IF NOT EXISTS training_attendance (
      id TEXT PRIMARY KEY, sessionId TEXT, sessionType TEXT, studentId TEXT, studentName TEXT,
      date TEXT, status TEXT DEFAULT 'Present', checkIn TEXT, notes TEXT, verifiedBy TEXT,
      gpsLocation TEXT, createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ta_session ON training_attendance(sessionId);`,
    `CREATE INDEX IF NOT EXISTS idx_ta_student ON training_attendance(studentId);`,

    `CREATE TABLE IF NOT EXISTS training_logbook_entries (
      id TEXT PRIMARY KEY, studentId TEXT, studentName TEXT, courseId TEXT, courseName TEXT,
      activityDate TEXT, location TEXT, startTime TEXT, endTime TEXT, hours REAL DEFAULT 0,
      description TEXT, outcomes TEXT, measurements TEXT, attachments TEXT, competencies TEXT,
      status TEXT DEFAULT 'Draft', trainerComments TEXT, reviewedBy TEXT, reviewedDate TEXT,
      approvedHours REAL DEFAULT 0, auditTrail TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_tle_student ON training_logbook_entries(studentId);`,
    `CREATE INDEX IF NOT EXISTS idx_tle_status ON training_logbook_entries(status);`,

    `CREATE TABLE IF NOT EXISTS training_assessments (
      id TEXT PRIMARY KEY, courseId TEXT, courseName TEXT, batchId TEXT, name TEXT, type TEXT,
      totalMarks REAL DEFAULT 100, passingMarks REAL DEFAULT 50, date TEXT, trainerId TEXT,
      trainerName TEXT, status TEXT DEFAULT 'Scheduled', instructions TEXT, weight REAL DEFAULT 1,
      createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_tasm_course ON training_assessments(courseId);`,

    `CREATE TABLE IF NOT EXISTS training_assessment_results (
      id TEXT PRIMARY KEY, assessmentId TEXT, studentId TEXT, studentName TEXT, marks REAL DEFAULT 0,
      status TEXT DEFAULT 'Not Attempted', trainerComments TEXT, date TEXT,
      createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_tar_assessment ON training_assessment_results(assessmentId);`,
    `CREATE INDEX IF NOT EXISTS idx_tar_student ON training_assessment_results(studentId);`,

    `CREATE TABLE IF NOT EXISTS training_competencies (
      id TEXT PRIMARY KEY, code TEXT, name TEXT, description TEXT, courseId TEXT, courseName TEXT,
      required INTEGER DEFAULT 1, category TEXT, createdBy TEXT, createdDate TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS training_student_competencies (
      id TEXT PRIMARY KEY, studentId TEXT, competencyId TEXT, competencyName TEXT,
      status TEXT DEFAULT 'Not Started', achievedDate TEXT, evidence TEXT, verifiedBy TEXT
    );`,

    `CREATE TABLE IF NOT EXISTS training_certificates (
      id TEXT PRIMARY KEY, number TEXT, studentId TEXT, studentName TEXT, courseId TEXT, courseName TEXT,
      batchId TEXT, trainerId TEXT, trainerName TEXT, type TEXT, issueDate TEXT, expiryDate TEXT,
      status TEXT DEFAULT 'Pending', qrCode TEXT, verificationUrl TEXT, revokedReason TEXT,
      revokedBy TEXT, revokedDate TEXT, createdBy TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_tcert_student ON training_certificates(studentId);`,
    `CREATE INDEX IF NOT EXISTS idx_tcert_status ON training_certificates(status);`,

    `CREATE TABLE IF NOT EXISTS training_materials (
      id TEXT PRIMARY KEY, courseId TEXT, courseName TEXT, batchId TEXT, title TEXT, type TEXT,
      url TEXT, uploadedBy TEXT, uploadedAt TEXT, version INTEGER DEFAULT 1, downloads INTEGER DEFAULT 0,
      accessRoles TEXT, description TEXT
    );`,

    `CREATE TABLE IF NOT EXISTS training_invoices (
      id TEXT PRIMARY KEY, invoiceNo TEXT, studentId TEXT, studentName TEXT, courseId TEXT, courseName TEXT,
      enrollmentId TEXT, amount REAL DEFAULT 0, paid REAL DEFAULT 0, outstanding REAL DEFAULT 0,
      status TEXT DEFAULT 'Unpaid', issueDate TEXT, dueDate TEXT, discount REAL DEFAULT 0, tax REAL DEFAULT 0,
      lineItems TEXT, notes TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_tinv_student ON training_invoices(studentId);`,
    `CREATE INDEX IF NOT EXISTS idx_tinv_status ON training_invoices(status);`,

    `CREATE TABLE IF NOT EXISTS training_payments (
      id TEXT PRIMARY KEY, invoiceId TEXT, amount REAL DEFAULT 0, method TEXT, date TEXT,
      reference TEXT, status TEXT DEFAULT 'Completed', createdBy TEXT, createdDate TEXT
    );`,

    `CREATE TABLE IF NOT EXISTS training_expenses (
      id TEXT PRIMARY KEY, courseId TEXT, courseName TEXT, batchId TEXT, category TEXT,
      description TEXT, amount REAL DEFAULT 0, date TEXT, vendor TEXT, approvedBy TEXT,
      createdBy TEXT, createdDate TEXT
    );`,

    `CREATE TABLE IF NOT EXISTS training_budgets (
      id TEXT PRIMARY KEY, courseId TEXT, courseName TEXT, fiscalYear TEXT, planned REAL DEFAULT 0,
      committed REAL DEFAULT 0, actual REAL DEFAULT 0, notes TEXT, createdBy TEXT, createdDate TEXT, updatedDate TEXT
    );`,

    `CREATE TABLE IF NOT EXISTS training_notifications (
      id TEXT PRIMARY KEY, recipientId TEXT, recipientType TEXT, category TEXT, title TEXT,
      message TEXT, link TEXT, read INTEGER DEFAULT 0, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_tnotif_recipient ON training_notifications(recipientId);`,

    `CREATE TABLE IF NOT EXISTS training_audit_log (
      id TEXT PRIMARY KEY, entityType TEXT, entityId TEXT, action TEXT, actor TEXT, details TEXT, createdDate TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_taudit_entity ON training_audit_log(entityType, entityId);`,

    `CREATE TABLE IF NOT EXISTS training_settings (
      id TEXT PRIMARY KEY, key TEXT UNIQUE, value TEXT, updatedBy TEXT, updatedDate TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS training_records (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', createdAt TEXT NOT NULL DEFAULT ''
    );`,
    `CREATE INDEX IF NOT EXISTS idx_training_records_kind ON training_records(kind);`,
    `CREATE TABLE IF NOT EXISTS training_files (
      id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0,
      uploadedBy TEXT, uploadedAt TEXT, content BLOB NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_training_files_record ON training_files(recordId);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] Training DDL failed:', e); }
  }
  // The V2 pages keep the fields these tables have no column for here.
  for (const table of ['training_courses', 'training_batches', 'training_students', 'training_trainers', 'training_enrollments', 'training_attendance', 'training_assessment_results', 'training_certificates', 'training_materials', 'training_invoices', 'training_payments', 'training_expenses', 'training_budgets']) {
    try { addColumnIfMissing(db, table, 'data', 'TEXT'); } catch { /* table not created yet */ }
  }
}


/* ═════════════════════════════════════════════════════════════════════════
   PAYROLL SCHEMA
══════════════════════════════════════════════════════════════════════════════════ */

function ensurePayrollSchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS salary_structures (
      id TEXT PRIMARY KEY, empId TEXT, basic REAL, housing REAL, transport REAL,
      otherAllowances REAL, deductions REAL, netSalary REAL, frequency TEXT,
      effectiveFrom TEXT, effectiveTo TEXT, currency TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_sal_struct_emp ON salary_structures(empId);`,
    `CREATE TABLE IF NOT EXISTS payroll_runs (
      id TEXT PRIMARY KEY, runNo TEXT, periodStart TEXT, periodEnd TEXT,
      payDate TEXT, frequency TEXT, status TEXT, totalGross REAL,
      totalDeductions REAL, totalNet REAL, employeeCount INTEGER,
      wpsFileGenerated INTEGER DEFAULT 0, createdBy TEXT, createdAt TEXT,
      approvedBy TEXT, approvedAt TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS payslips (
      id TEXT PRIMARY KEY, runId TEXT, empId TEXT, empName TEXT,
      periodStart TEXT, periodEnd TEXT, basic REAL, housing REAL, transport REAL,
      otherAllowances REAL, grossSalary REAL, totalDeductions REAL, netSalary REAL,
      currency TEXT, paymentMethod TEXT, bankAccount TEXT, wageProtectionSystemRef TEXT,
      status TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_payslip_run ON payslips(runId);`,
    `CREATE INDEX IF NOT EXISTS idx_payslip_emp ON payslips(empId);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] payroll DDL failed:', e); }
  }
}

/* ═════════════════════════════════════════════════════════════════════════════════
   ACCOUNTS RECEIVABLE / BANK RECONCILIATION / FIXED ASSETS SCHEMA
═════════════════════════════════════════════════════════════════════════════════ */

export function ensureARBankFASchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, nameAr TEXT,
      email TEXT, phone TEXT, address TEXT, trn TEXT,
      creditLimit REAL DEFAULT 0, paymentTerms TEXT, currency TEXT DEFAULT 'AED',
      status TEXT DEFAULT 'Active', createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_cust_code ON customers(code);`,
    `CREATE INDEX IF NOT EXISTS idx_cust_status ON customers(status);`,

    `CREATE TABLE IF NOT EXISTS customer_invoices (
      id TEXT PRIMARY KEY, invoiceNo TEXT UNIQUE, customerId TEXT,
      date TEXT, dueDate TEXT, currency TEXT DEFAULT 'AED',
      subtotal REAL, vatAmount REAL, totalAmount REAL,
      status TEXT DEFAULT 'Draft', reference TEXT, notes TEXT, createdBy TEXT, createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_inv_customer ON customer_invoices(customerId);`,
    `CREATE INDEX IF NOT EXISTS idx_inv_status ON customer_invoices(status);`,
    `CREATE INDEX IF NOT EXISTS idx_inv_date ON customer_invoices(date);`,

    `CREATE TABLE IF NOT EXISTS invoice_lines (
      id TEXT PRIMARY KEY, invoiceId TEXT, description TEXT,
      quantity REAL, unitPrice REAL, vatRate INTEGER DEFAULT 5,
      lineTotal REAL, accountId TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_invline_inv ON invoice_lines(invoiceId);`,

    `CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY, receiptNo TEXT UNIQUE, customerId TEXT,
      date TEXT, amount REAL, currency TEXT DEFAULT 'AED',
      paymentMethod TEXT, bankAccountId TEXT, reference TEXT, allocatedAmount REAL DEFAULT 0,
      status TEXT DEFAULT 'Unallocated', createdBy TEXT, createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_rcpt_customer ON receipts(customerId);`,
    `CREATE INDEX IF NOT EXISTS idx_rcpt_date ON receipts(date);`,

    `CREATE TABLE IF NOT EXISTS receipt_allocations (
      id TEXT PRIMARY KEY, receiptId TEXT, invoiceId TEXT, amount REAL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_rcptalloc_rcpt ON receipt_allocations(receiptId);`,
    `CREATE INDEX IF NOT EXISTS idx_rcptalloc_inv ON receipt_allocations(invoiceId);`,

    `CREATE TABLE IF NOT EXISTS credit_notes (
      id TEXT PRIMARY KEY, creditNo TEXT UNIQUE, customerId TEXT,
      invoiceId TEXT, date TEXT, amount REAL, reason TEXT,
      status TEXT DEFAULT 'Draft', createdBy TEXT, createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_cn_customer ON credit_notes(customerId);`,

    `CREATE TABLE IF NOT EXISTS bank_accounts (
      id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, bankName TEXT,
      accountNumber TEXT, iban TEXT, currency TEXT DEFAULT 'AED',
      glAccountId TEXT, openingBalance REAL DEFAULT 0, currentBalance REAL DEFAULT 0,
      isActive INTEGER DEFAULT 1, createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_bankacct_code ON bank_accounts(code);`,

    `CREATE TABLE IF NOT EXISTS bank_statements (
      id TEXT PRIMARY KEY, bankAccountId TEXT, statementDate TEXT,
      openingBalance REAL, closingBalance REAL, fileReference TEXT,
      uploadedBy TEXT, uploadedAt TEXT, status TEXT DEFAULT 'Imported'
    );`,
    `CREATE INDEX IF NOT EXISTS idx_bankstmt_acct ON bank_statements(bankAccountId);`,

    `CREATE TABLE IF NOT EXISTS statement_lines (
      id TEXT PRIMARY KEY, statementId TEXT, date TEXT, description TEXT,
      debit REAL, credit REAL, balance REAL, reference TEXT,
      reconciled INTEGER DEFAULT 0, matchedEntryId TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_stmtline_stmt ON statement_lines(statementId);`,

    `CREATE TABLE IF NOT EXISTS fixed_assets (
      id TEXT PRIMARY KEY, assetNo TEXT UNIQUE, name TEXT, category TEXT,
      costCenter TEXT, purchaseDate TEXT, purchaseCost REAL, salvageValue REAL,
      usefulLife INTEGER, depreciationMethod TEXT DEFAULT 'StraightLine',
      depreciationRate REAL, accumulatedDepreciation REAL DEFAULT 0,
      netBookValue REAL, location TEXT, custodian TEXT, status TEXT DEFAULT 'Active',
      glAssetAccountId TEXT, glDepreciationAccountId TEXT, glAccumDepAccountId TEXT,
      createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_fasset_no ON fixed_assets(assetNo);`,

    `CREATE TABLE IF NOT EXISTS depreciation_runs (
      id TEXT PRIMARY KEY, runDate TEXT, periodStart TEXT, periodEnd TEXT,
      totalDepreciation REAL, status TEXT DEFAULT 'Draft',
      journalEntryId TEXT, createdBy TEXT, createdAt TEXT
    );`,

    `CREATE TABLE IF NOT EXISTS depreciation_lines (
      id TEXT PRIMARY KEY, runId TEXT, assetId TEXT, depreciationAmount REAL,
      accumulatedDepreciation REAL, netBookValue REAL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_depline_run ON depreciation_lines(runId);`,
    `CREATE INDEX IF NOT EXISTS idx_depline_asset ON depreciation_lines(assetId);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] AR/Bank/FA schema DDL failed:', e); }
  }
}

/* =====================================================================================
   ASSET WORKFLOW / AUDIT / NOTIFICATIONS SCHEMA (additive, idempotent)
   Persists the approval-engine transactions from src/lib/asset-workflow.ts,
   the field-level audit trail required by the enterprise security spec, and
   the notification feed from src/lib/asset-notifications.ts.
 ===================================================================================== */

export function ensureAssetWorkflowSchema(db: SqlJsDatabase) {
  const ddl = [
    /* -- Asset workflow transactions (approval engine records) ------------- */
    `CREATE TABLE IF NOT EXISTS asset_transactions (
      id TEXT PRIMARY KEY, ref TEXT UNIQUE, type TEXT, status TEXT,
      stage TEXT, currentApprover TEXT, assignedApprover TEXT, delegatedTo TEXT,
      slaDueDate TEXT, escalationLevel INTEGER DEFAULT 0,
      assetId TEXT, assetNo TEXT, assetName TEXT, transactionValue REAL,
      companyId TEXT, departmentId TEXT, categoryId TEXT,
      payload TEXT, createdBy TEXT, createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_axt_type ON asset_transactions(type);`,
    `CREATE INDEX IF NOT EXISTS idx_axt_stage ON asset_transactions(stage);`,
    `CREATE INDEX IF NOT EXISTS idx_axt_asset ON asset_transactions(assetId);`,

    /* -- Approval history steps (immutable append-only history) ----------- */
    `CREATE TABLE IF NOT EXISTS asset_transaction_steps (
      id TEXT PRIMARY KEY, transactionId TEXT, stage TEXT, stageName TEXT,
      action TEXT, actor TEXT, actorRole TEXT, reason TEXT, comment TEXT,
      fromStatus TEXT, toStatus TEXT, date TEXT,
      delegateTo TEXT, delegatedBy TEXT, delegatedUntil TEXT,
      reassignmentReason TEXT, escalationLevel INTEGER
    );`,
    `CREATE INDEX IF NOT EXISTS idx_axs_txn ON asset_transaction_steps(transactionId);`,

    /* -- Field-level audit trail (append-only; app must never edit/delete) - */
    `CREATE TABLE IF NOT EXISTS asset_audit_log (
      id TEXT PRIMARY KEY, entity TEXT, entityId TEXT, assetNo TEXT,
      action TEXT, field TEXT, oldValue TEXT, newValue TEXT,
      actor TEXT, actorRole TEXT, reason TEXT, correlationId TEXT,
      createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_aal_entity ON asset_audit_log(entityId);`,
    `CREATE INDEX IF NOT EXISTS idx_aal_asset ON asset_audit_log(assetNo);`,

    /* -- Asset notifications feed ------------------------------------------ */
    `CREATE TABLE IF NOT EXISTS asset_notifications (
      id TEXT PRIMARY KEY, ruleId TEXT, type TEXT, priority TEXT,
      title TEXT, message TEXT, recipientUser TEXT, recipientRole TEXT,
      assetId TEXT, assetNo TEXT, transactionId TEXT, referenceType TEXT,
      channels TEXT, emailSent INTEGER DEFAULT 0, read INTEGER DEFAULT 0,
      dismissed INTEGER DEFAULT 0, dedupeKey TEXT, metadata TEXT,
      createdAt TEXT, readAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_anot_recipient ON asset_notifications(recipientUser);`,
    `CREATE INDEX IF NOT EXISTS idx_anot_dedupe ON asset_notifications(dedupeKey);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] asset workflow schema DDL failed:', e); }
  }

  /* ── Asset operations: columns and tables (Phase 1, additive only) ────── */
  const assetColumns: [string, string][] = [
    ['parentAssetId', 'TEXT'], ['healthScore', 'INTEGER'], ['healthUpdatedAt', 'TEXT'],
    ['useLimit', 'INTEGER'], ['meterType', 'TEXT'], ['meterValue', 'REAL'],
    ['retireBy', 'TEXT'], ['lastScannedAt', 'TEXT'], ['isLifeSafety', 'INTEGER'],
    ['serviceEvery', 'TEXT'],
    ['quarantineStatus', 'TEXT'], ['quarantineReason', 'TEXT'], ['quarantinedAt', 'TEXT'],
    ['quarantinedBy', 'TEXT'], ['repairsCost', 'REAL'], ['replaceSuggested', 'INTEGER'],
    /* IT-recorded device checks (IT service desk Phase 2). */
    ['patchStatus', 'TEXT'], ['patchedDate', 'TEXT'], ['lastSeen', 'TEXT'],
  ];
  for (const [column, type] of assetColumns) addColumnIfMissing(db, 'assets', column, type);

  const requestColumns: [string, string][] = [
    ['signature', 'TEXT'], ['photos', 'TEXT'], ['conditionOut', 'TEXT'], ['conditionIn', 'TEXT'],
    ['issuedBy', 'TEXT'], ['issuedAt', 'TEXT'], ['returnedCondition', 'TEXT'], ['returnedAt', 'TEXT'],
    ['overdueDays', 'INTEGER'], ['clashStatus', 'TEXT'], ['clashNote', 'TEXT'], ['kitId', 'TEXT'],
    ['people', 'INTEGER'], ['items', 'TEXT'], ['workOrderId', 'TEXT'], ['data', 'TEXT'], ['assetId', 'TEXT'],
  ];
  for (const [column, type] of requestColumns) addColumnIfMissing(db, 'asset_requests', column, type);

  const inspectionColumns: [string, string][] = [
    ['items', 'TEXT'], ['photos', 'TEXT'], ['score', 'INTEGER'],
    ['missed', 'INTEGER'], ['templateId', 'TEXT'],
  ];
  for (const [column, type] of inspectionColumns) addColumnIfMissing(db, 'asset_inspections', column, type);

  const opsDdl = [
    `CREATE TABLE IF NOT EXISTS asset_kits (
      id TEXT PRIMARY KEY, name TEXT, description TEXT, status TEXT,
      createdBy TEXT, createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS asset_kit_items (
      id TEXT PRIMARY KEY, kitId TEXT, assetId TEXT, qty INTEGER
    );`,
    `CREATE INDEX IF NOT EXISTS idx_akit_kit ON asset_kit_items(kitId);`,
    `CREATE TABLE IF NOT EXISTS asset_bookings (
      id TEXT PRIMARY KEY, assetId TEXT, requestId TEXT, fromDate TEXT, toDate TEXT,
      status TEXT, createdBy TEXT, createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_abook_asset ON asset_bookings(assetId, fromDate, toDate);`,
    `CREATE TABLE IF NOT EXISTS asset_meter_readings (
      id TEXT PRIMARY KEY, assetId TEXT, type TEXT, value REAL, date TEXT,
      byPerson TEXT, notes TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_ameter_asset ON asset_meter_readings(assetId);`,
    `CREATE TABLE IF NOT EXISTS maintenance_plans (
      id TEXT PRIMARY KEY, name TEXT, appliesTo TEXT, triggerType TEXT, interval INTEGER,
      warnBefore INTEGER, checklistId TEXT, assignedTo TEXT, status TEXT,
      lastDone TEXT, nextDue TEXT, createdBy TEXT, createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS maintenance_plan_assets (
      id TEXT PRIMARY KEY, planId TEXT, assetId TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_mplan_assets ON maintenance_plan_assets(planId);`,
    `CREATE TABLE IF NOT EXISTS warranty_claims (
      id TEXT PRIMARY KEY, warrantyId TEXT, assetId TEXT, workOrderId TEXT,
      amount REAL, savedAmount REAL, status TEXT, filedAt TEXT, decidedAt TEXT,
      notes TEXT, createdBy TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_wclaim_asset ON warranty_claims(assetId);`,
    `CREATE TABLE IF NOT EXISTS asset_comments (
      id TEXT PRIMARY KEY, entity TEXT, entityId TEXT, author TEXT, text TEXT, createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_acomment_entity ON asset_comments(entityId);`,
    `CREATE TABLE IF NOT EXISTS asset_stock_counts (
      id TEXT PRIMARY KEY, sites TEXT, counters TEXT, startDate TEXT, finishBy TEXT,
      status TEXT, notes TEXT, createdBy TEXT, createdAt TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS asset_stock_count_lines (
      id TEXT PRIMARY KEY, countId TEXT, assetId TEXT, foundAt TEXT, status TEXT,
      tagCondition TEXT, countedBy TEXT, countedAt TEXT, photos TEXT, notes TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_scount_lines ON asset_stock_count_lines(countId);`,
    `CREATE TABLE IF NOT EXISTS asset_disposals (
      id TEXT PRIMARY KEY, assetId TEXT, reason TEXT, method TEXT, saleValue REAL,
      explanation TEXT, photos TEXT, status TEXT, stage TEXT, requestedBy TEXT,
      approvedBy TEXT, approvedAt TEXT, disposedAt TEXT, createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_adisp_status ON asset_disposals(status);`,
    `CREATE TABLE IF NOT EXISTS asset_report_schedules (
      id TEXT PRIMARY KEY, report TEXT, owner TEXT, schedule TEXT, format TEXT,
      lastRun TEXT, status TEXT, createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS asset_providers (
      id TEXT PRIMARY KEY, name TEXT, slaScore INTEGER, responseHours REAL,
      firstTimeFix REAL, notes TEXT, createdAt TEXT, updatedAt TEXT
    );`,
  ];
  for (const sql of opsDdl) {
    try { db.run(sql); } catch (e) { console.error('[db] asset operations DDL failed:', e); }
  }

  /* Assets V2 (2026-12-23): files, small JSON records, and the extra fields of each register. */
  const v2Ddl = [
    `CREATE TABLE IF NOT EXISTS asset_records (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL, createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_arec_kind ON asset_records(kind);`,
    `CREATE TABLE IF NOT EXISTS asset_files (
      id TEXT PRIMARY KEY, recordId TEXT NOT NULL, name TEXT, size INTEGER,
      uploadedBy TEXT, uploadedAt TEXT, content BLOB
    );`,
    `CREATE INDEX IF NOT EXISTS idx_afile_record ON asset_files(recordId);`,
  ];
  for (const sql of v2Ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] assets V2 DDL failed:', e); }
  }
  for (const table of ['assets', 'work_orders', 'asset_inspections', 'asset_disposals', 'warranties', 'service_contracts',
    'warranty_claims', 'maintenance_plans', 'asset_stock_counts', 'asset_stock_count_lines', 'asset_kits', 'asset_report_schedules', 'inspection_templates']) {
    addColumnIfMissing(db, table, 'data', 'TEXT');
  }
  for (const [column, type] of [['lastDone', 'TEXT'], ['lastMeter', 'REAL'], ['openWorkOrderId', 'TEXT']]) {
    addColumnIfMissing(db, 'maintenance_plan_assets', column, type);
  }

  // Multi-company support (additive): companyId on the financial register so
  // one database can hold per-company registers, searched and reported
  // independently. Transaction rows already carry companyId.
  try { db.run(`ALTER TABLE fixed_assets ADD COLUMN companyId TEXT`); } catch { }
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_fasset_company ON fixed_assets(companyId);`); } catch { }

  /* Assets & Gear (31 Dec 2026, additive only): gear bought together is one batch, every
     item keeps its own QR code made when it is saved, and an asset can point to its
     Finance fixed asset. Nothing existing is changed or removed. */
  const gearDdl = [
    `CREATE TABLE IF NOT EXISTS asset_batches (
      id TEXT PRIMARY KEY, ref TEXT, name TEXT, category TEXT, activity TEXT,
      maker TEXT, model TEXT, lot TEXT, qty INTEGER, sizes TEXT, supplier TEXT,
      invoiceNo TEXT, grnRef TEXT, purchaseDate TEXT, unitCost REAL, totalCost REAL,
      madeOn TEXT, retireBy TEXT, useLimit INTEGER, location TEXT, notes TEXT,
      createdBy TEXT, createdAt TEXT, updatedAt TEXT, data TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_abatch_ref ON asset_batches(ref);`,
    `CREATE TABLE IF NOT EXISTS asset_qr_codes (
      id TEXT PRIMARY KEY, assetId TEXT NOT NULL, assetTag TEXT, payload TEXT,
      svg TEXT, createdBy TEXT, createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_aqr_asset ON asset_qr_codes(assetId);`,
  ];
  for (const sql of gearDdl) {
    try { db.run(sql); } catch (e) { console.error('[db] assets gear DDL failed:', e); }
  }
  for (const [column, type] of [['batchId', 'TEXT'], ['size', 'TEXT'], ['activity', 'TEXT'], ['fixedAssetId', 'TEXT']]) {
    addColumnIfMissing(db, 'assets', column, type);
  }
  try { db.run(`CREATE INDEX IF NOT EXISTS idx_assets_batch ON assets(batchId);`); } catch { }
}

/* =====================================================================================
   FINANCE PHASE 2 - ACCOUNTS PAYABLE / FX / COST CENTERS / PERIODS / DUNNING
===================================================================================== */

export function ensureFinancePhase2Schema(db: SqlJsDatabase) {
  const ddl = [
    /* -- Accounts Payable ------------------------------------------------- */
    `CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, nameAr TEXT,
      email TEXT, phone TEXT, address TEXT, trn TEXT,
      iban TEXT, bankName TEXT, paymentTerms TEXT, currency TEXT DEFAULT 'AED',
      glAccountId TEXT, status TEXT DEFAULT 'Active', createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_supp_code ON suppliers(code);`,
    `CREATE INDEX IF NOT EXISTS idx_supp_status ON suppliers(status);`,

    `CREATE TABLE IF NOT EXISTS supplier_invoices (
      id TEXT PRIMARY KEY, invoiceNo TEXT UNIQUE, supplierId TEXT,
      date TEXT, dueDate TEXT, currency TEXT DEFAULT 'AED',
      subtotal REAL, vatAmount REAL, totalAmount REAL, paidAmount REAL DEFAULT 0,
      status TEXT DEFAULT 'Draft', reference TEXT, notes TEXT, supplierInvoiceNo TEXT,
      createdBy TEXT, createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_sinv_supplier ON supplier_invoices(supplierId);`,
    `CREATE INDEX IF NOT EXISTS idx_sinv_status ON supplier_invoices(status);`,
    `CREATE INDEX IF NOT EXISTS idx_sinv_date ON supplier_invoices(date);`,

    `CREATE TABLE IF NOT EXISTS supplier_invoice_lines (
      id TEXT PRIMARY KEY, invoiceId TEXT, description TEXT,
      quantity REAL, unitPrice REAL, vatRate REAL DEFAULT 5,
      lineTotal REAL, accountId TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_sinvline_inv ON supplier_invoice_lines(invoiceId);`,

    `CREATE TABLE IF NOT EXISTS supplier_payments (
      id TEXT PRIMARY KEY, paymentNo TEXT UNIQUE, supplierId TEXT,
      date TEXT, amount REAL, currency TEXT DEFAULT 'AED',
      paymentMethod TEXT, bankAccountId TEXT, reference TEXT,
      allocatedAmount REAL DEFAULT 0, status TEXT DEFAULT 'Unallocated',
      createdBy TEXT, createdAt TEXT, approvedBy TEXT, approvedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_spay_supplier ON supplier_payments(supplierId);`,
    `CREATE INDEX IF NOT EXISTS idx_spay_date ON supplier_payments(date);`,

    `CREATE TABLE IF NOT EXISTS supplier_payment_allocations (
      id TEXT PRIMARY KEY, paymentId TEXT, invoiceId TEXT, amount REAL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_spayalloc_pay ON supplier_payment_allocations(paymentId);`,
    `CREATE INDEX IF NOT EXISTS idx_spayalloc_inv ON supplier_payment_allocations(invoiceId);`,

    /* -- Multi-currency ---------------------------------------------------- */
    `CREATE TABLE IF NOT EXISTS exchange_rates (
      id TEXT PRIMARY KEY, baseCurrency TEXT, quoteCurrency TEXT,
      rate REAL, rateDate TEXT, source TEXT, createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_fx_pair ON exchange_rates(baseCurrency, quoteCurrency);`,
    `CREATE INDEX IF NOT EXISTS idx_fx_date ON exchange_rates(rateDate);`,

    /* -- Cost centers ------------------------------------------------------ */
    `CREATE TABLE IF NOT EXISTS cost_centers (
      id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, department TEXT,
      manager TEXT, status TEXT DEFAULT 'Active', createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_cc_code ON cost_centers(code);`,

    /* -- Fiscal periods (close control) ------------------------------------ */
    `CREATE TABLE IF NOT EXISTS fiscal_periods (
      id TEXT PRIMARY KEY, name TEXT, periodType TEXT,
      startDate TEXT, endDate TEXT, status TEXT DEFAULT 'Open',
      closedAt TEXT, closedBy TEXT, journalEntryId TEXT, createdAt TEXT
    );`,
    `CREATE TABLE IF NOT EXISTS finance_close_checklist (
      id TEXT PRIMARY KEY, periodId TEXT NOT NULL, task TEXT NOT NULL, checkedBy TEXT, checkedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_fp_status ON fiscal_periods(status);`,
    /* A journal that comes back every month. The ERP only makes the draft; `lastMonth` is the last month looked at. */
    `CREATE TABLE IF NOT EXISTS finance_repeating_journals (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, dayOfMonth INTEGER NOT NULL, lines TEXT NOT NULL,
      startMonth TEXT NOT NULL, endMonth TEXT, lastMonth TEXT, status TEXT DEFAULT 'Active',
      createdBy TEXT, createdAt TEXT, updatedBy TEXT, updatedAt TEXT
    );`,

    /* -- Dunning ----------------------------------------------------------- */
    `CREATE TABLE IF NOT EXISTS dunning_letters (
      id TEXT PRIMARY KEY, letterNo TEXT, customerId TEXT, invoiceId TEXT,
      level INTEGER, sentDate TEXT, status TEXT DEFAULT 'Draft',
      notes TEXT, createdBy TEXT, createdAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_dun_customer ON dunning_letters(customerId);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] finance phase-2 schema DDL failed:', e); }
  }
  addColumnIfMissing(db, 'supplier_invoices', 'supplierInvoiceNo', 'TEXT');
  // Two-person rule for supplier payments: preparer creates, a second
  // Finance manager approves before the GL money movement.
  addColumnIfMissing(db, 'supplier_payments', 'approvedBy', 'TEXT');
  addColumnIfMissing(db, 'supplier_payments', 'approvedAt', 'TEXT');
}
/* ═════════════════════════════════════════════════════════════════════════════════
   CRM SCHEMA
══════════════════════════════════════════════════════════════════════════════════ */

export function ensureCRMSchema(db: SqlJsDatabase) {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS crm_leads (
      id TEXT PRIMARY KEY, leadNo TEXT UNIQUE, firstName TEXT, lastName TEXT,
      email TEXT, phone TEXT, company TEXT, source TEXT, status TEXT,
      owner TEXT, estimatedValue REAL, probability INTEGER, notes TEXT,
      createdAt TEXT, updatedAt TEXT, lastContacted TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_lead_status ON crm_leads(status);`,
    `CREATE INDEX IF NOT EXISTS idx_lead_owner ON crm_leads(owner);`,
    `CREATE TABLE IF NOT EXISTS crm_opportunities (
      id TEXT PRIMARY KEY, oppNo TEXT UNIQUE, leadId TEXT, customerName TEXT,
      customerCompany TEXT, contactEmail TEXT, contactPhone TEXT, stage TEXT,
      amount REAL, probability INTEGER, expectedCloseDate TEXT, owner TEXT,
      description TEXT, createdAt TEXT, updatedAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_opp_stage ON crm_opportunities(stage);`,
    `CREATE INDEX IF NOT EXISTS idx_opp_owner ON crm_opportunities(owner);`,
    `CREATE TABLE IF NOT EXISTS crm_quotes (
      id TEXT PRIMARY KEY, quoteNo TEXT UNIQUE, opportunityId TEXT,
      customerName TEXT, customerCompany TEXT, items TEXT, subtotal REAL,
      taxAmount REAL, total REAL, currency TEXT, status TEXT, validUntil TEXT,
      createdBy TEXT, createdAt TEXT, sentAt TEXT
    );`,
    `CREATE INDEX IF NOT EXISTS idx_quote_status ON crm_quotes(status);`,
  ];
  for (const sql of ddl) {
    try { db.run(sql); } catch (e) { console.error('[db] CRM DDL failed:', e); }
  }
  addColumnIfMissing(db, 'crm_leads', 'data', 'TEXT');
}
