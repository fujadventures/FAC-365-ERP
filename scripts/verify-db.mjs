// Opens a saved erp.db copy read-only and reports whether it is a usable
// database. Used by the backup and restore tooling; never writes to the file.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const initSqlJs = require('sql.js');

const target = process.argv[2];
if (!target) {
  console.error('usage: node scripts/verify-db.mjs <path-to-erp.db>');
  process.exit(2);
}
const file = path.resolve(target);
if (!fs.existsSync(file)) {
  console.error(`FAIL  not found: ${file}`);
  process.exit(1);
}

const bytes = fs.statSync(file).size;
const SQL = await initSqlJs();
let db;
try {
  db = new SQL.Database(fs.readFileSync(file));
} catch (cause) {
  console.error(`FAIL  cannot open database: ${cause.message}`);
  process.exit(1);
}

const scalar = sql => {
  const rows = db.exec(sql);
  return rows.length && rows[0].values.length ? rows[0].values[0][0] : null;
};

const tables = Number(scalar("SELECT COUNT(*) FROM sqlite_master WHERE type='table'"));
const integrity = db.exec('PRAGMA integrity_check')[0].values[0][0];
const counts = ['erp_users', 'employees', 'projects', 'finance_budgets', 'finance_purchase_postings', 'event_finance_allocations', 'project_finance_allocations']
  .map(table => {
    const exists = db.exec(`SELECT name FROM sqlite_master WHERE type='table' AND name='${table}'`).length > 0;
    return `${table}=${exists ? Number(scalar(`SELECT COUNT(*) FROM ${table}`)) : 'absent'}`;
  });

db.close();
console.log(`OK    ${path.basename(file)}  ${(bytes / 1048576).toFixed(2)} MB  integrity=${integrity}  tables=${tables}`);
console.log(`      ${counts.join('  ')}`);
if (String(integrity) !== 'ok') process.exit(1);
