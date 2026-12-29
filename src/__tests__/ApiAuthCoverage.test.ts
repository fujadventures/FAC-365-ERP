import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const API_DIR = path.join(ROOT, 'src', 'app', 'api');

// Public routes that intentionally do not require authenticate/authenticateCsrf.
// Any new public route must be reviewed and added here explicitly.
const PUBLIC_ALLOWLIST = new Set([
  'src/app/api/auth/check-creds/route.ts',
  'src/app/api/auth/login/route.ts',
  'src/app/api/auth/login-users/route.ts',
  'src/app/api/auth/logout/route.ts',
  'src/app/api/auth/refresh/route.ts',
  'src/app/api/auth/token/route.ts',
  'src/app/api/health/route.ts',
  // Training: a certificate's QR check answers only for a random 24-character code.
  'src/app/api/training/verify/route.ts',
  // Administration: a letter's QR check, by a random 24-character code; it never says what the letter is about.
  'src/app/api/letters/verify/route.ts',
  // Services: the QR check of a permit or a guide card, by the same kind of code.
  'src/app/api/services/verify/route.ts',
]);

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile() && entry.name === 'route.ts') out.push(full);
  }
  return out;
}

describe('API auth coverage', () => {
  it('every non-public API route calls authenticate/authenticateCsrf', () => {
    const routes = walk(API_DIR)
      .map((full) => path.relative(ROOT, full).replace(/\\/g, '/'))
      .sort();

    const missing: string[] = [];
    for (const rel of routes) {
      if (PUBLIC_ALLOWLIST.has(rel)) continue;
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      // The Projects, Marketing, Events, Destinations, Assets and Training registers log in through these helpers (checked below).
      if (!/authenticate(Csrf|Finance|FinanceCsrf)?\s*\(|authenticateRequest\s*\(|(project|marketing|events|destination|asset|training|exploration|strategy|services|plan|reports|links|org|workspace|office)(Read|Command)\(req[,)]|await assetWriter\(req\);|^export const (POST|PUT|PATCH|DELETE) = closedWrite;$/m.test(src)) {
        missing.push(rel);
      }
    }

    expect(missing).toEqual([]);
  });

  it('the Projects helpers authenticate before doing anything', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/project-records.ts'), 'utf8');
    expect(src).toMatch(/function projectRead\([^\n]*\n\s*const auth = await authenticate\(req\);\s*if \(auth instanceof NextResponse\) return auth;/);
    expect(src).toMatch(/function projectCommand\([^\n]*\n\s*const auth = await authenticateCsrf\(req\);\s*if \(auth instanceof NextResponse\) return auth;/);
  });

  it('the IT plan report helpers go through the Projects ones', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/it-plan-report-server.ts'), 'utf8');
    expect(src).toMatch(/function reportsRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(src).toMatch(/function reportsCommand\([\s\S]{0,250}?const response = await projectCommand\(req,/);
  });

  it('the plan connections go through the Projects helpers', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/it-plan-links.ts'), 'utf8');
    expect(src).toMatch(/function linksRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(src).toMatch(/function linksCommand\([^\n]*\n(?:\s*let [^\n]*\n){0,3}\s*return projectCommand\(req,/);
  });

  it('the IT plan helpers go through the Projects ones', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/it-plan-server.ts'), 'utf8');
    expect(src).toMatch(/function planRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(src).toMatch(/function planCommand\([^\n]*\n\s*return projectCommand\(req,/);
  });

  it('the Marketing helpers go through the Projects ones', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/marketing-server.ts'), 'utf8');
    expect(src).toMatch(/function marketingRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(src).toMatch(/function marketingCommand\([^\n]*\n(?:[^\n]*\n){0,3}?\s*const response = await projectCommand\(req,/);
  });

  it('the Events helpers go through the Projects ones', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/events-server.ts'), 'utf8');
    expect(src).toMatch(/function eventsRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(src).toMatch(/function eventsCommand\([^\n]*\n[^\n]*\n[^\n]*\n\s*return projectCommand\(req,/);
  });

  it('the Destinations helpers go through the Projects ones', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/destination-server.ts'), 'utf8');
    expect(src).toMatch(/function destinationRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(src).toMatch(/function destinationCommand\((?:[^\n]*\n){6,7}\s*const response = await projectCommand\(req,/);
  });

  it('the Training helpers go through the Projects ones', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/training-server.ts'), 'utf8');
    expect(src).toMatch(/function trainingRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(src).toMatch(/function trainingCommand\((?:[^\n]*\n){3}\s*const response = await projectCommand\(req,/);
  });
  it('the Strategy helpers go through the same check', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/strategy-server.ts'), 'utf8');
    expect(src).toMatch(/function strategyRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(src).toMatch(/function strategyCommand\([^\n]*\n(?:[^\n]*\n){0,8}?\s*const response = await projectCommand\(req,/);
  });
  it('the Services helpers go through the same check', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/services-server.ts'), 'utf8');
    expect(src).toMatch(/function servicesRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(src).toMatch(/function servicesCommand\([^\n]*\n(?:[^\n]*\n){0,8}?\s*const response = await projectCommand\(req,/);
  });
  it('the My workspace helper goes through the same check', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/workspace-server.ts'), 'utf8');
    expect(src).toMatch(/function workspaceRead\([^\n]*\n\s*return projectRead\(req,/);
  });
  it('the Administration office helpers go through the same check', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/office-server.ts'), 'utf8');
    expect(src).toMatch(/function officeRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(src).toMatch(/function officeCommand\([^\n]*\n(?:[^\n]*\n){0,8}?\s*const response = await projectCommand\(req,/);
  });
  it('the Exploration helpers go through the same check', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/exploration-server.ts'), 'utf8');
    expect(src).toMatch(/function explorationRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(src).toMatch(/function explorationCommand\([^\n]*\n(?:[^\n]*\n){0,8}?\s*const response = await projectCommand\(req,/);
  });

  it('the Assets helpers log in before doing anything', () => {
    const server = fs.readFileSync(path.join(ROOT, 'src/lib/asset-server.ts'), 'utf8');
    expect(server).toMatch(/function assetRead\([^\n]*\n\s*return projectRead\(req,/);
    expect(server).toMatch(/function assetCommand\((?:[^\n]*\n){3}\s*const response = await projectCommand\(req,/);
    const api = fs.readFileSync(path.join(ROOT, 'src/lib/asset-api.ts'), 'utf8');
    expect(api).toMatch(/function closedWrite\([^\n]*\n\s*const auth = await authenticateCsrf\(req\);\s*return auth instanceof NextResponse \? auth : moved\(\);/);
    expect(api).toMatch(/function assetWriter\([^\n]*\n\s*const auth = await authenticateCsrf\(req\);\s*if \(auth instanceof NextResponse\) return \{ error: auth \};/);
  });

  it('public allowlist entries still exist', () => {
    const stale = [...PUBLIC_ALLOWLIST].filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
    expect(stale).toEqual([]);
  });
});
