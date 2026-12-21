#!/usr/bin/env node
/**
 * Set a new password for a built-in (legacy) ERP account.
 *
 *   node scripts/set-legacy-password.mjs <username>
 *
 * Prompts for the new password without echoing it, hashes it with bcrypt
 * (12 rounds) and writes the hash into
 * <ERP_DATA_DIR or ./data>/legacy-password-hashes.json, which is git-ignored.
 * The running server picks up the change on the next sign-in, no restart needed.
 *
 * This only affects built-in accounts that have no row of their own in the
 * erp_users table. Accounts edited in the user admin panel have their own row;
 * change those passwords in the panel instead.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import bcrypt from 'bcryptjs';

const username = process.argv[2];
if (!username || !/^[A-Za-z0-9._@-]+$/.test(username)) {
  console.error('Usage: node scripts/set-legacy-password.mjs <username>');
  process.exit(1);
}

const dataDir = process.env.ERP_DATA_DIR ? path.resolve(process.env.ERP_DATA_DIR) : path.join(process.cwd(), 'data');
const file = path.join(dataDir, 'legacy-password-hashes.json');

function ask(prompt) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = s => { if (!muted) rl.output.write(s); };
    rl.question(prompt, answer => { rl.output.write('\n'); rl.close(); resolve(answer); });
    muted = true;
  });
}

const first = await ask(`New password for ${username}: `);
const second = await ask('Type it again: ');
if (first !== second) { console.error('The two passwords do not match. Nothing was changed.'); process.exit(1); }
if (first.length < 10) { console.error('Use at least 10 characters. Nothing was changed.'); process.exit(1); }

let hashes = {};
try { hashes = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* new file */ }
hashes[username] = await bcrypt.hash(first, 12);
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(file, JSON.stringify(hashes, null, 2) + '\n', { mode: 0o600 });
console.log(`Saved a new password hash for ${username} in ${file}`);
