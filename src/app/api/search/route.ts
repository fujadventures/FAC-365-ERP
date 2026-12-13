import {getAllowedModules} from '@/data/constants';
import { NextResponse, NextRequest } from 'next/server';
import { authenticate } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const user = await authenticate(req);
  if(user instanceof NextResponse)return user;
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  if (q.length < 2) return NextResponse.json({ results: [] });

  const MODULES: { module: string; table: string; title: (r: any) => string; subtitle?: (r: any) => string }[] = [
    { module: 'hr', table: 'employees', title: r => r.name || r.fullName || r.id, subtitle: r => r.department || r.dept || r.position },
    { module: 'hr', table: 'hr_requests', title: r => r.title || r.subject || r.id, subtitle: r => r.status },
    { module: 'it', table: 'tickets', title: r => r.title || r.subject || r.id, subtitle: r => r.status },
    { module: 'it', table: 'it_requests', title: r => r.title || r.subject || r.id, subtitle: r => r.status },
    { module: 'projects', table: 'projects', title: r => r.name || r.title || r.id, subtitle: r => r.status },
    { module: 'assets', table: 'assets', title: r => r.name || r.assetName || r.id, subtitle: r => r.status },
    { module: 'procurement', table: 'procurement_requests', title: r => r.title || r.subject || r.id, subtitle: r => r.status },
    { module: 'requests', table: 'requests', title: r => r.title || r.subject || r.id, subtitle: r => r.status },
    { module: 'events', table: 'events', title: r => r.name || r.title || r.id, subtitle: r => r.status },
    { module: 'marketing', table: 'campaigns', title: r => r.name || r.title || r.id, subtitle: r => r.status },
    { module: 'training', table: 'courses', title: r => r.name || r.title || r.id, subtitle: r => r.status },
    { module: 'destination', table: 'destinations', title: r => r.name || r.title || r.id, subtitle: r => r.status },
  ];

  const { getDb } = await import('@/lib/db');
  const db = await getDb();
  const results: { id: string; title: string; module: string; type: string; subtitle?: string }[] = [];

  const allowed=getAllowedModules(user.user.dept,user.user.role);
  for (const m of MODULES.filter(m=>allowed.includes(m.module))) {
    try {
      const stmt = db.prepare(`SELECT data FROM ${m.table}`);
      const rows: { data: string }[] = [];
      while (stmt.step()) {
        const vals = stmt.get();
        rows.push({ data: String(vals[0]) });
      }
      stmt.free();
      for (const row of rows) {
        let obj: any;
        try { obj = JSON.parse(row.data); } catch { continue; }
        const haystack = JSON.stringify(obj).toLowerCase();
        if (!haystack.includes(q)) continue;
        const title = m.title(obj);
        if (!title) continue;
        results.push({ id: String(obj.id || ''), title: String(title), module: m.module, type: m.table, subtitle: m.subtitle ? m.subtitle(obj) : undefined });
        if (results.length >= 40) break;
      }
    } catch {
      // Table may not exist yet; skip silently.
    }
    if (results.length >= 40) break;
  }

  return NextResponse.json({ results: results.slice(0, 40) });
}