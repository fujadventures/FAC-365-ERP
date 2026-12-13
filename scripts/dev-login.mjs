/**
 * Dev-only: mint a session cookie for a local screenshot run.
 * Reads TOKEN_SECRET / CSRF_SECRET from .env.local and prints the cookie
 * values as JSON. Used by scripts/app-shot.mjs; never part of the app.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const envPath = path.join(process.cwd(), '.env.local');
const env = {};
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const username = process.argv[2] || 'admin';
if (process.env.NODE_ENV === 'production') {
  throw new Error('dev-login is a local screenshot helper and refuses to run in production.');
}
const tokenSecret = process.env.TOKEN_SECRET || env.TOKEN_SECRET;
const csrfSecret = process.env.CSRF_SECRET || env.CSRF_SECRET;
if (!tokenSecret) throw new Error('TOKEN_SECRET missing (check .env.local)');

const ACCESS_MS = 15 * 60 * 1000;
const expiresAt = Date.now() + ACCESS_MS;
const nonce = crypto.randomBytes(12).toString('hex');
const payload = `${username}:${expiresAt}:${nonce}`;
const sig = crypto.createHmac('sha256', tokenSecret).update(payload).digest('hex');
const token = Buffer.from(`${payload}:${sig}`).toString('base64');

let csrf = '';
if (csrfSecret) {
  const ts = Date.now();
  const cp = `${ts}:${Buffer.from(username, 'utf-8').toString('base64url')}:${crypto.randomBytes(16).toString('hex')}`;
  csrf = Buffer.from(`${cp}:${crypto.createHmac('sha256', csrfSecret).update(cp).digest('hex')}`).toString('base64url');
}

console.log(JSON.stringify({ username, token, csrf, accessMs: ACCESS_MS }));
