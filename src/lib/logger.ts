import fs from 'node:fs';
import path from 'node:path';

/**
 * Minimal structured server logger.
 *
 * Next.js prints errors to stdout, but there was no durable record once the
 * console scrolled away. Errors are appended as one JSON object per line to
 * logs/app.log so an operator can see what failed and when. The file rotates
 * at 10 MB and keeps five generations.
 */

const LOG_DIR = path.join(process.cwd(), 'logs');
const APP_LOG = path.join(LOG_DIR, 'app.log');
const MAX_BYTES = 10 * 1024 * 1024;

function ensureLogDir(): void {
  try { fs.mkdirSync(LOG_DIR, { recursive: true }); } catch { /* ignore */ }
}

function rotateIfNeeded(): void {
  try {
    if (!fs.existsSync(APP_LOG)) return;
    if (fs.statSync(APP_LOG).size < MAX_BYTES) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.renameSync(APP_LOG, path.join(LOG_DIR, `app.${stamp}.log`));
    const archives = fs.readdirSync(LOG_DIR)
      .filter(f => /^app\..+\.log$/.test(f))
      .map(f => ({ f, t: fs.statSync(path.join(LOG_DIR, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .slice(5);
    for (const a of archives) fs.unlinkSync(path.join(LOG_DIR, a.f));
  } catch { /* logging must never throw */ }
}

function write(level: 'info' | 'warn' | 'error', scope: string, message: string, meta?: unknown): void {
  ensureLogDir();
  rotateIfNeeded();
  const entry = {
    time: new Date().toISOString(),
    level,
    scope,
    message,
    ...(meta === undefined ? {} : { meta }),
  };
  try {
    fs.appendFileSync(APP_LOG, JSON.stringify(entry) + '\n', 'utf8');
  } catch { /* ignore disk errors */ }
}

export function logInfo(scope: string, message: string, meta?: unknown): void {
  write('info', scope, message, meta);
}

export function logWarn(scope: string, message: string, meta?: unknown): void {
  write('warn', scope, message, meta);
}

export function logError(scope: string, err: unknown, meta?: unknown): void {
  const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  write('error', scope, message, {
    ...(meta && typeof meta === 'object' ? meta as Record<string, unknown> : {}),
    ...(err instanceof Error && err.stack ? { stack: err.stack.split('\n').slice(0, 12).join('\n') } : {}),
  });
}

/**
 * Install process-level handlers once per Node process. Called from
 * instrumentation.ts so unhandled rejections and crashes leave a trace.
 */
export function installProcessErrorLogging(): void {
  const g = globalThis as unknown as { __erpErrorLogging?: boolean };
  if (g.__erpErrorLogging) return;
  g.__erpErrorLogging = true;

  process.on('unhandledRejection', (reason) => {
    logError('process.unhandledRejection', reason);
  });
  process.on('uncaughtException', (err) => {
    logError('process.uncaughtException', err);
  });
  logInfo('process', 'ERP server process started', {
    pid: process.pid,
    node: process.version,
    env: process.env.NODE_ENV || 'development',
  });
}
