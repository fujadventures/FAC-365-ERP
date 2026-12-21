#!/usr/bin/env node
/**
 * One-time move of the built-in account password hashes out of source control.
 *
 *   node scripts/extract-legacy-hashes.mjs [git-revision]
 *
 * Until December 2026 the bcrypt hashes for the built-in accounts were kept in
 * src/lib/legacy-users.ts. They now live in
 * <ERP_DATA_DIR or ./data>/legacy-password-hashes.json, which is git-ignored.
 * Run this once on the server, before starting the new build, so built-in
 * accounts without their own erp_users row keep signing in. It reads the old
 * file from the given revision (default d65d2db) and only adds usernames that
 * are not already in the JSON file, so it never overwrites a rotated password.
 *
 * Those old hashes were public. Rotate them afterwards with
 * scripts/set-legacy-password.mjs, or through the user admin panel.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rev = process.argv[2] || 'd65d2db';
if (!/^[A-Za-z0-9._\/-]+$/.test(rev)) { console.error('Invalid revision'); process.exit(1); }

let source;
try {
  source = execFileSync('git', ['show', `${rev}:src/lib/legacy-users.ts`], { encoding: 'utf8' });
} catch {
  console.error(`Could not read src/lib/legacy-users.ts at ${rev}. Run this inside the repository clone.`);
  process.exit(1);
}

const found = {};
for (const m of source.matchAll(/^\s*'?([A-Za-z0-9._@-]+)'?\s*:\s*'(\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53})'/gm)) {
  found[m[1]] = m[2];
}
if (!Object.keys(found).length) { console.error('No hashes found at that revision.'); process.exit(1); }

const dataDir = process.env.ERP_DATA_DIR ? path.resolve(process.env.ERP_DATA_DIR) : path.join(process.cwd(), 'data');
const file = path.join(dataDir, 'legacy-password-hashes.json');
let hashes = {};
try { hashes = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* new file */ }
let added = 0;
for (const [u, h] of Object.entries(found)) {
  if (!hashes[u]) { hashes[u] = h; added++; }
}
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(file, JSON.stringify(hashes, null, 2) + '\n', { mode: 0o600 });
console.log(`Added ${added} hash(es) to ${file} (${Object.keys(hashes).length} in total).`);
