import {getAllowedModules} from '@/data/constants';
import { NextResponse, NextRequest } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb, queryAll } from '@/lib/db';
import { getAllRequests } from '@/app/api/sync/store';
import { requestVisibility } from '@/lib/request-delegation';
import { stripSecretColumns, tableAccessDenial } from '@/lib/table-access';
import { isHrAdmin } from '@/lib/hr-roles';
import { resolveHrScope, scopeHrRows } from '@/lib/hr-access';

type Row = Record<string, unknown>;

/** Directory fields every account may see on an employee (same list as /api/data). */
const EMPLOYEE_DIRECTORY_FIELDS = ['id', 'employeeId', 'name', 'email', 'dept', 'department', 'position', 'designation', 'status', 'avatar', 'managerUsername'];

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/** Most tables keep real columns; a few older ones keep the record as JSON in `data`. */
function expand(row: Row): Row {
  if (typeof row.data !== 'string') return row;
  try {
    const parsed = JSON.parse(row.data);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const { data: _data, ...rest } = row;
      return { ...rest, ...parsed };
    }
  } catch { /* not JSON: keep the column as it is */ }
  return row;
}

export async function GET(req: NextRequest) {
  const user = await authenticate(req);
  if(user instanceof NextResponse)return user;
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  if (q.length < 2) return NextResponse.json({ results: [] });

  const MODULES: { module: string; table: string; title: (r: Row) => unknown; subtitle?: (r: Row) => unknown }[] = [
    { module: 'hr', table: 'employees', title: r => r.name || r.fullName || r.id, subtitle: r => r.department || r.dept || r.position },
    { module: 'it', table: 'tickets', title: r => r.title || r.subject || r.id, subtitle: r => r.status },
    { module: 'it', table: 'it_requests', title: r => r.title || r.subject || r.id, subtitle: r => r.status },
    { module: 'projects', table: 'projects', title: r => r.name || r.title || r.id, subtitle: r => r.status },
    { module: 'assets', table: 'assets', title: r => r.name || r.assetName || r.id, subtitle: r => r.status },
    { module: 'requests', table: 'requests', title: r => r.title || r.subject || r.id, subtitle: r => r.status },
    { module: 'events', table: 'events', title: r => r.name || r.title || r.id, subtitle: r => r.status },
    { module: 'marketing', table: 'campaigns', title: r => r.name || r.title || r.id, subtitle: r => r.status },
    { module: 'training', table: 'courses', title: r => r.name || r.title || r.id, subtitle: r => r.status },
    { module: 'destination', table: 'destinations', title: r => r.name || r.title || r.id, subtitle: r => r.status },
  ];

  const account = user.user;
  const actor = { ...account, username: user.username };
  const tableActor = { username: user.username, role: user.user.role, dept: user.user.dept };

  /* Each table is read with the same rules /api/data and /api/sync/requests
     apply, so search never shows a row the account could not open. */
  async function visibleRows(table: string): Promise<Row[]> {
    if (table === 'requests') {
      const canSee = await requestVisibility(actor);
      return (await getAllRequests()).filter(row => canSee(row));
    }
    if (tableAccessDenial(tableActor, table, 'read')) return [];
    const rows = queryAll(await getDb(), table).map(expand).map(stripSecretColumns)
      .filter(r => !r.isDeleted && !r.softDeleted);
    if (table === 'employees') {
      if (!isHrAdmin(account)) {
        return rows.map(r => Object.fromEntries(Object.entries(r).filter(([k]) => EMPLOYEE_DIRECTORY_FIELDS.includes(k))));
      }
      return scopeHrRows(table, rows, await resolveHrScope(actor));
    }
    return rows;
  }

  const results: { id: string; title: string; module: string; type: string; subtitle?: string }[] = [];
  const allowed=getAllowedModules(user.user.dept,user.user.role);
  for (const m of MODULES.filter(m=>allowed.includes(m.module))) {
    let rows: Row[];
    try { rows = await visibleRows(m.table); } catch (error) {
      console.error(`[search] ${m.table} could not be searched:`, error);
      continue;
    }
    for (const row of rows) {
      const haystack = Object.values(row).map(text).join(' ').toLowerCase();
      if (!haystack.includes(q)) continue;
      const title = text(m.title(row));
      if (!title) continue;
      const subtitle = m.subtitle ? text(m.subtitle(row)) : '';
      results.push({ id: text(row.id), title, module: m.module, type: m.table, subtitle: subtitle || undefined });
      if (results.length >= 40) break;
    }
    if (results.length >= 40) break;
  }

  return NextResponse.json({ results: results.slice(0, 40) });
}
