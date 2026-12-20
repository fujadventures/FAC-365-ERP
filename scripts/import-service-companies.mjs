/**
 * One-time import of FAC's permit holders (18 companies) into the ERP database.
 *
 * Writes through the running server's /api/data, as admin, so the server's own
 * table rules and audit apply. Only rows whose id is not already in the table
 * are added; an existing row is never overwritten. Safe to run twice.
 *
 *   node scripts/import-service-companies.mjs [baseUrl] [--dry-run]
 *   baseUrl defaults to http://127.0.0.1:3404
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const base = (args.find(a => !a.startsWith('--')) || 'http://127.0.0.1:3404').replace(/\/$/, '');
const data = JSON.parse(fs.readFileSync(new URL('./data/service-companies.json', import.meta.url), 'utf8'));

const auth = JSON.parse(execFileSync('node', ['scripts/dev-login.mjs', 'admin'], { encoding: 'utf8' }));
const cookie = `erp_token=${auth.token}; erp_csrf=${auth.csrf}`;

let failed = false;
for (const table of ['permits', 'service_tourism_companies']) {
  const rows = data[table];
  const res = await fetch(`${base}/api/data?table=${table}`, { headers: { cookie } });
  if (!res.ok) { console.error(`${table}: could not read (${res.status}) ${await res.text()}`); failed = true; continue; }
  const body = await res.json();
  const existing = new Set((Array.isArray(body) ? body : body.data || body.rows || []).map(r => String(r.id)));
  const missing = rows.filter(r => !existing.has(String(r.id)));
  console.log(`${table}: ${rows.length} in list, ${rows.length - missing.length} already there, ${missing.length} to add`);
  if (dryRun || !missing.length) continue;
  const post = await fetch(`${base}/api/data`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json', 'x-csrf-token': auth.csrf },
    body: JSON.stringify({ table, data: missing }),
  });
  const result = await post.json().catch(() => ({}));
  if (!post.ok || result.success === false || result.saved !== missing.length) {
    console.error(`${table}: save refused (${post.status})`, result); failed = true;
  } else console.log(`${table}: saved ${result.saved}`);
}
process.exit(failed ? 1 : 0);
