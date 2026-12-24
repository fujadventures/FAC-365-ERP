import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Tests never touch the live data folder. Every run gets its own temporary
 * folder with a copy of the database, which is removed when the run ends.
 * setup.ts refuses to start a test file without it.
 */
export default function useDatabaseCopy() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-test-data-'));
  const live = path.join(process.cwd(), 'data', 'erp.db');
  if (fs.existsSync(live)) fs.copyFileSync(live, path.join(dir, 'erp.db'));
  // Workers start after this and inherit the environment.
  process.env.ERP_DATA_DIR = dir;
  return () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
