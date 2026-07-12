import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';
import fs from 'fs';
import path from 'path';

const DB_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'erp.db');

let _db: SqlJsDatabase | null = null;

function ensureDir() {
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
}

export async function getDb(): Promise<SqlJsDatabase> {
  if (_db) return _db;
  ensureDir();
  let sqlJsPath: string;
  try {
    sqlJsPath = path.dirname(require.resolve('sql.js'));
  } catch {
    sqlJsPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist');
  }
  const SQL = await initSqlJs({
    locateFile: (file: string) => path.join(sqlJsPath, file),
  });
  try {
    if (fs.existsSync(DB_PATH)) {
      const buf = fs.readFileSync(DB_PATH);
      _db = new SQL.Database(buf);
      // Ensure new tables from recent migrations exist
      try { _db.run(`CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, data TEXT)`); } catch {}
      saveDb();
    } else {
      _db = new SQL.Database();
      runMigrations(_db);
    }
  } catch {
    _db = new SQL.Database();
    runMigrations(_db);
  }
  return _db;
}

export function saveDb() {
  if (!_db) return;
  const data = _db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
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

  db.run(`CREATE TABLE IF NOT EXISTS permits (
    id TEXT PRIMARY KEY, type TEXT, category TEXT, company TEXT, tradeLicense TEXT,
    permitNo TEXT, contact TEXT, email TEXT, mobile TEXT, activities TEXT,
    expiryDate TEXT, attachments TEXT, status TEXT, submittedDate TEXT,
    issuedDate TEXT, paymentDate TEXT, notes TEXT, revenue REAL, invoice TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS assets (
    id TEXT PRIMARY KEY, name TEXT, cat TEXT, subcat TEXT, dept TEXT, location TEXT,
    status TEXT, condition TEXT, value REAL, purchaseDate TEXT, purchaseCost REAL,
    supplier TEXT, warranty TEXT, assignedTo TEXT, assignedEmp TEXT, qty INTEGER,
    unit TEXT, minStock INTEGER, lastMaint TEXT, nextMaint TEXT, maintInterval INTEGER,
    notes TEXT, image TEXT, qrData TEXT, usageCount INTEGER DEFAULT 0,
    lastInspected TEXT, safetyExpiry TEXT, safetyCertStatus TEXT
  );`);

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
    toLoc TEXT, byPerson TEXT, date TEXT, notes TEXT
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

  // Attachments (generic)
  db.run(`CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY, refKey TEXT, name TEXT, type TEXT, data TEXT, date TEXT
  );`);

  // Generic requests storage (id + JSON data for flexible schema)
  db.run(`CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY, data TEXT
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

export function upsert(db: SqlJsDatabase, table: string, data: Record<string, unknown>): boolean {
  try {
    const keys = Object.keys(data);
    const values = keys.map(k => data[k]) as (string | number | null | Uint8Array)[];
    const placeholders = keys.map(() => '?').join(',');
    const updates = keys.map(k => `"${k}"=excluded."${k}"`).join(',');

    db.run(`INSERT INTO "${table}" (${keys.map(k => `"${k}"`).join(',')}) VALUES (${placeholders})
      ON CONFLICT(id) DO UPDATE SET ${updates}`, values);
    return true;
  } catch { return false; }
}

export function remove(db: SqlJsDatabase, table: string, id: string): boolean {
  try {
    db.run(`DELETE FROM "${table}" WHERE id = ?`, [id]);
    return true;
  } catch { return false; }
}
