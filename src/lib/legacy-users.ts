import 'server-only';
import fs from 'fs';
import path from 'path';
import { DATA_DIR } from '@/lib/data-paths';

/**
 * Legacy (bootstrap) account credentials.
 *
 * These bcrypt hashes used to live in this source file, so anyone who could
 * read the repository could copy them and try to crack them offline. They now
 * live outside source control, in a private file next to the database:
 *
 *   <ERP_DATA_DIR or ./data>/legacy-password-hashes.json
 *
 * The file is a JSON object of `{ "username": "<bcrypt hash>" }`. `/data/` is
 * git-ignored, so it is never committed. When the file is missing, a built-in
 * account without its own `erp_users` row cannot sign in, except `admin`
 * through `ERP_ADMIN_PASSWORD`.
 *
 * `node scripts/set-legacy-password.mjs <username>` writes a new hash into the
 * file, which is how a built-in password is rotated without touching source.
 */
export const LEGACY_HASHES_FILE = path.join(DATA_DIR, 'legacy-password-hashes.json');

const BCRYPT = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

interface HashCache { mtime: number; hashes: Record<string, string> }
const _global = globalThis as unknown as { __erpLegacyHashes?: HashCache };

function loadHashes(): Record<string, string> {
  let mtime = 0;
  try { mtime = fs.statSync(LEGACY_HASHES_FILE).mtimeMs; } catch { return {}; }
  const cached = _global.__erpLegacyHashes;
  if (cached && cached.mtime === mtime) return cached.hashes;
  const hashes: Record<string, string> = {};
  try {
    const raw = JSON.parse(fs.readFileSync(LEGACY_HASHES_FILE, 'utf8')) as unknown;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [username, hash] of Object.entries(raw as Record<string, unknown>)) {
        // Only bcrypt hashes are accepted, so a plaintext password can never be
        // put in this file and used as-is.
        if (typeof hash === 'string' && BCRYPT.test(hash)) hashes[username] = hash;
      }
    }
  } catch (err) {
    console.error('[legacy-users] could not read', LEGACY_HASHES_FILE, err instanceof Error ? err.message : err);
  }
  _global.__erpLegacyHashes = { mtime, hashes };
  return hashes;
}

/** The stored bcrypt hash for a built-in account, or '' when none is configured. */
export function legacyPasswordHash(username: string): string {
  return loadHashes()[username] || '';
}

/**
 * Environment override for the bootstrap administrator password.
 * Returns null when no override is configured so the stored hash is used.
 */
export function adminPasswordOverride(): string | null {
  const value = process.env.ERP_ADMIN_PASSWORD;
  return value && value.length >= 8 ? value : null;
}
