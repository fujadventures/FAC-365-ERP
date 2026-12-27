import type { Database as SqlJsDatabase } from 'sql.js';
import { getAllowedModules } from '@/data/constants';
import { queryAll } from '@/lib/db';
import { requestRows } from '@/lib/org-records';
import { requestStage, text } from '@/lib/org-rules';
import type { Row } from '@/lib/project-records';
import { requestVisibility } from '@/lib/request-delegation';
import { tableAccessDenial } from '@/lib/table-access';
import { getAllReports } from '@/lib/work-report-store';
import { calendarOf } from '@/lib/workspace-calendar';
import { journeysFor } from '@/lib/workspace-journeys';
import { workFeed, type Me } from '@/lib/workspace-server';
import { updateRows } from '@/lib/workspace-updates';

/*
 * The search in the header. A person finds their own work, the requests they may
 * see, and the registers of their department. Only the title, the number and the
 * line under it are searched, so a hidden field can never be guessed from a match.
 */

export interface SearchResult { id: string; title: string; module: string; type: string; subtitle?: string; url: string }

interface Register { module: string; label: string; table: string; url: string; title: string[]; ref: string[]; sub: string[] }
const REGISTERS: Register[] = [
  { module: 'hr', label: 'Human Resources', table: 'employees', url: '/hr/employees', title: ['name'], ref: ['employeeId'], sub: ['dept'] },
  { module: 'it', label: 'IT', table: 'tickets', url: '/it/tickets', title: ['title'], ref: ['id'], sub: ['status'] },
  { module: 'it', label: 'IT', table: 'it_requests', url: '/it/requests', title: ['type'], ref: ['requestNo', 'id'], sub: ['status'] },
  { module: 'projects', label: 'Projects', table: 'projects', url: '/projects/projects', title: ['name'], ref: ['code', 'projectNumber'], sub: ['status'] },
  { module: 'assets', label: 'Assets', table: 'assets', url: '/assets/register', title: ['name'], ref: ['id'], sub: ['status'] },
  { module: 'events', label: 'Events', table: 'events', url: '/events/all', title: ['title'], ref: ['eventNo'], sub: ['status'] },
  { module: 'marketing', label: 'Marketing', table: 'campaigns', url: '/marketing/campaigns', title: ['name'], ref: ['ref'], sub: ['status'] },
  { module: 'training', label: 'Training', table: 'training_courses', url: '/training/courses', title: ['name'], ref: ['code'], sub: ['status'] },
  { module: 'destination', label: 'Destination', table: 'destinations', url: '/destination/sites', title: ['name'], ref: ['destNo'], sub: ['status'] },
];
const EACH = 8;
const gone = (row: Row) => [row.isDeleted, row.softDeleted, row.archived].some(value => /^(1|true)$/i.test(String(value ?? '')));
const first = (row: Row, keys: string[]) => keys.map(key => text(row[key])).find(Boolean) || '';
const opening = (url: string, id: string) => `${url}${url.includes('?') ? '&' : '?'}open=${encodeURIComponent(id)}`;

export async function searchErp(db: SqlJsDatabase, me: Me, asked: string): Promise<SearchResult[]> {
  const wanted = asked.trim().toLowerCase();
  if (wanted.length < 2) return [];
  const results: SearchResult[] = [];
  /** At most EACH lines of one kind, so one long register does not hide the others. */
  const add = (module: string, type: string, url: string, rows: { id: string; title: string; ref?: string; sub?: string }[]) => {
    const found = rows.filter(row => row.title && [row.title, row.ref, row.sub].some(value => value?.toLowerCase().includes(wanted))).slice(0, EACH);
    results.push(...found.map(row => ({ id: `${type}:${row.id}`, title: row.title, module, type, subtitle: [row.ref, row.sub].filter(Boolean).join(' · ') || undefined, url: opening(url, row.id) })));
  };

  add('My Tasks', 'task', '/planner', (await workFeed(db, me)).map(item => ({ id: item.id, title: item.title, ref: item.ref, sub: item.from })));
  const sees = await requestVisibility(me);
  const requests = requestRows(db).filter(row => !gone(row));
  const line = (row: Row) => ({ id: text(row.id), title: text(row.title) || text(row.id), ref: text(row.id), sub: row.serviceId ? requestStage(row) : text(row.status) });
  const own = (row: Row) => text(row.submittedBy).toLowerCase() === me.username.toLowerCase();
  add('My Requests', 'own-request', '/requests?mine=1', requests.filter(own).map(line));
  add('Requests', 'request', '/requests', requests.filter(row => !own(row) && sees(row)).map(line));
  add('My Journeys', 'journey', '/journeys', (await journeysFor(db, me)).map(row => ({ id: row.id, title: row.title, sub: row.status })));
  add('My Work Reports', 'report', '/my-work-reports', (await getAllReports()).filter(report => report.empId === me.username).map(report => ({ id: report.id, title: report.periodLabel, ref: report.reportNo, sub: report.status })));
  add('My Calendar', 'calendar', '/calendar', ((await calendarOf(db, me)).items as Row[]).map(row => ({ id: text(row.id), title: text(row.title), ref: new Date(text(row.from) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), sub: text(row.kind) })));
  add('Announcements & Alerts', 'update', '/notifications', (await updateRows(db, me)).map(row => ({ id: row.id, title: row.title, ref: row.ref, sub: row.from })));

  const allowed: string[] = getAllowedModules(text(me.dept), text(me.role));
  for (const register of REGISTERS) {
    if (!allowed.includes(register.module) || tableAccessDenial({ ...me, role: text(me.role), dept: text(me.dept) }, register.table, 'read')) continue;
    add(register.label, register.table, register.url, queryAll(db, register.table).filter(row => !gone(row)).map(row => ({ id: text(row.id), title: first(row, register.title), ref: first(row, register.ref), sub: first(row, register.sub) })));
  }
  return results;
}
