import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { listModules } from '@/lib/module-registry';
import { listRoles } from '@/lib/role-store';
import { queryAudit } from '@/lib/audit-store';

export const dynamic = 'force-dynamic';

async function count(db: Awaited<ReturnType<typeof getDb>>, table: string): Promise<number> {
  try {
    const r = db.exec(`SELECT COUNT(*) FROM "${table}"`);
    return r.length ? Number(r[0].values[0][0]) : 0;
  } catch { return 0; }
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req, ['Super Admin', 'Manager']);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const employees = await count(db, 'employees');
  const accounts = await count(db, 'erp_users');
  const permits = await count(db, 'permits');
  const requests = await count(db, 'requests');
  const modules = await listModules();
  const roles = await listRoles();
  const enabledModules = modules.filter(m => m.enabled).length;

  let pendingRequests = 0;
  try {
    const r = db.exec('SELECT data FROM requests');
    if (r.length) {
      for (const v of r[0].values) {
        try {
          const d = JSON.parse(String(v[0]));
          const s = String(d.status || '').toLowerCase();
          if (s.includes('pending') || s.includes('submitted') || s.includes('awaiting')) pendingRequests++;
        } catch { /* ignore malformed row */ }
      }
    }
  } catch { /* table absent */ }

  const audit = await queryAudit({ limit: 8 });

  return NextResponse.json({
    ok: true,
    counts: {
      employees,
      accounts,
      permits,
      requests,
      pendingRequests,
      roles: roles.length,
      modules: modules.length,
      enabledModules,
      auditEvents: audit.total,
    },
    recentAudit: audit.rows,
    modules: modules.map(m => ({ id: m.id, label: m.label, enabled: m.enabled, icon: m.icon, color: m.color, componentKey: m.componentKey })),
  });
}