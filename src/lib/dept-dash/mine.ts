import type { Database as SqlJsDatabase } from 'sql.js';
import { ORGANIZATION_AR } from '@/i18n/organization-ar';
import { queryAll } from '@/lib/db';
import { assetsHeldBy } from '@/lib/asset-holders';
import { profileReach, profileSnapshot, WITHDRAWN } from '@/lib/hr-profile';
import { kbState } from '@/lib/it-service-desk';
import { staffGuides, staffServices, type StaffGuide, type StaffService } from '@/lib/it-staff-help';
import { isItAsset } from '@/lib/it-workflow';
import { isManagerRole, isPerson, orgRecords, requestRows } from '@/lib/org-records';
import { departmentOf, ORG_DEPARTMENTS, requestDoneOn, requestStage, serviceOpen } from '@/lib/org-rules';
import { hrPage } from '@/lib/workspace-hr';
import { requestsOf } from '@/lib/workspace-home';
import type { Me } from '@/lib/workspace-server';
import { updateRows } from '@/lib/workspace-updates';
import { CLOSED, day, daysBetween, is, L, live, str, unpack, type Row } from './core';

/*
 * What a person of another department sees behind a department's address: the
 * things they asked that department for, the ways to ask it something, and what
 * it wrote for everybody. No figure and no record of anybody else.
 */
export interface MineRow { key: string; title: string; meta: L; tone: 'red' | 'amb' | 'gry'; go?: string; needs: '' | 'answer' | 'correct' | 'rate'; body?: string }
export interface DeptMine {
  dept: string; name: string; today: string;
  open: number; answered: number; needs: number; doneMonth: number;
  /** Equipment in the person's name, for the departments that hand it out. Null when no employee record is linked. */
  devices?: { count: number | null; names: string[] };
  /** IT only: is each service working, and the guides for everybody. */
  help?: { services: StaffService[]; guides: StaffGuide[] };
  requests: MineRow[]; ask: { id: string; name: L }[]; notes: MineRow[];
}

/** What people sent straight into a department's own register, before or beside the catalogue: table, who asked, what, when. */
const NATIVE: Record<string, { table: string; who: string[]; title: string[]; on: string; done: string[] }[]> = {
  it: [{ table: 'tickets', who: ['requester', 'createdBy'], title: ['title'], on: 'createdDate', done: ['resolvedDate', 'closedDate'] }, { table: 'it_requests', who: ['requester', 'createdBy'], title: ['requiredItem', 'type'], on: 'createdDate', done: ['updatedDate'] }],
  assets: [{ table: 'asset_requests', who: ['empName', 'submittedBy'], title: ['tripName', 'assetType', 'assetCat'], on: 'submittedDate', done: ['returnedDate'] }, { table: 'work_orders', who: ['requestedBy'], title: ['title', 'assetName'], on: 'requestedDate', done: ['completedDate'] }],
  marketing: [{ table: 'marketing_requests', who: ['requester', 'createdBy'], title: ['title'], on: 'createdAt', done: ['completedAt'] }],
  events: [{ table: 'event_requests', who: ['requestedBy', 'createdBy'], title: ['title'], on: 'createdDate', done: ['reviewedDate'] }],
  finance: [{ table: 'purchase_requests', who: ['requester'], title: ['item', 'desc'], on: 'date', done: [] }],
};
const KEEP_DAYS = 14, ROWS = 20;
const STATUS_AR: Record<string, string> = { New: 'جديد', Assigned: 'مُسند', 'In Progress': 'قيد التنفيذ', Submitted: 'مُرسل', Pending: 'قيد الانتظار', Approved: 'معتمد', Issued: 'مُسلّم', Resolved: 'تم الحل', Closed: 'مغلق', Completed: 'مكتمل', Rejected: 'مرفوض', Returned: 'أُعيد', 'Pending User': 'بانتظار ردك', 'Under Review': 'قيد المراجعة' };
const words = (locale: string) => (iso: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
const date = words('en-GB'), dateAr = words('ar-AE-u-nu-latn');

export async function deptMine(db: SqlJsDatabase, dept: string, me: Me, today: string): Promise<DeptMine> {
  const reach = await profileReach(db, me);
  const empId = reach.own[0] || '';
  // Leave and letters are asked for in HR's own page, so they belong to HR's view.
  const snapshot = dept === 'hr' && empId ? profileSnapshot(db, empId, reach.can(empId), reach) : null;
  const papers = snapshot ? hrPage(snapshot, WITHDRAWN).items : [];
  const sent = await requestsOf(db, me, papers, today, dept);
  const rows: (MineRow & { open: boolean; doneOn: string; rank: number })[] = sent.map(r => {
    const finished = !r.end && r.at === r.steps.length - 1;
    const due = r.due ? r.late ? L(` · late since ${date(r.due)}`, ` · متأخر منذ ${dateAr(r.due)}`) : L(` · expected ${date(r.due)}`, ` · متوقع ${dateAr(r.due)}`) : L('', '');
    const where = r.needs === 'answer' ? L('The team asks you something', 'لدى الفريق سؤال لك') : r.needs === 'correct' ? L('Sent back to you', 'أُعيد إليك') : r.needs === 'rate' ? L('Done · how was it?', 'اكتمل · كيف كانت الخدمة؟') : r.end ? L(r.end, STATUS_AR[r.end] || r.end) : finished ? L('Done', 'اكتمل') : r.holder ? L(`With ${r.holder}`, `لدى ${r.holder}`) : L('Sent', 'مُرسل');
    return { key: r.id, title: r.title, meta: r.needs ? where : L(where.en + due.en, where.ar + due.ar), tone: r.needs === 'answer' || r.needs === 'correct' || r.late ? 'red' : finished || r.end ? 'gry' : 'amb', go: r.url, needs: r.needs, open: !finished && !r.end, doneOn: '', rank: r.needs && r.needs !== 'rate' ? 0 : finished || r.end ? 2 : 1 };
  });
  /** The day each finished thing was finished, for the two counts. */
  const own = [
    ...requestRows(db).filter(r => isPerson(me, r.submittedBy) && departmentOf(r.targetDept)?.module === dept && requestStage(r) === 'Done').map(requestDoneOn),
    ...papers.filter(item => (item.kind === 'Leave' || item.id.startsWith('ask:')) && !item.pending && item.status !== 'Withdrawn').map(item => day(item.steps.at(-1)?.at)),
  ];
  for (const source of NATIVE[dept] || []) for (const r of unpack(queryAll(db, source.table) as Row[])) {
    if (!live(r) || !source.who.some(field => isPerson(me, r[field]) || (field === 'empName' && !!empId && str(r.empId) === empId))) continue;
    const status = str(r.status) || 'New', closed = CLOSED.test(status.trim()) && !is(status, /^approved$/i);
    if (is(status, /^(draft|cancel+ed|withdrawn)$/i)) continue;
    const doneOn = closed ? day(source.done.map(field => r[field]).find(Boolean)) : '';
    if (closed) own.push(doneOn);
    if (closed && !(doneOn && daysBetween(doneOn, today) <= KEEP_DAYS)) continue;
    const asked = day(r[source.on]), when = asked ? L(` · asked ${date(asked)}`, ` · طُلب ${dateAr(asked)}`) : L('', '');
    const waiting = is(status, /^pending user$/i);
    rows.push({ key: `${source.table}:${r.id}`, title: str(source.title.map(field => r[field]).find(Boolean)) || str(r.id), meta: waiting ? L('Waits for your answer · speak to the team', 'بانتظار ردك · تواصل مع الفريق') : L(status + when.en, (STATUS_AR[status] || status) + when.ar), tone: waiting ? 'red' : closed ? 'gry' : 'amb', needs: '', open: !closed, doneOn, rank: waiting ? 0 : closed ? 2 : 1 });
  }
  rows.sort((a, b) => a.rank - b.rank);
  const services = orgRecords(db, 'service').filter(s => serviceOpen(s) && !s.link && departmentOf(s.dept)?.module === dept && (s.who !== 'Managers' || isManagerRole(me)));
  // The general help service first; the others in the order of the catalogue.
  services.sort((a, b) => Number(/support|help/i.test(str(b.name))) - Number(/support|help/i.test(str(a.name))));
  const guides: MineRow[] = dept === 'it' ? unpack(queryAll(db, 'it_kb_articles') as Row[]).filter(a => kbState(a, today) === 'Published' && (!a.audience || a.audience === 'Everyone') && a.body)
    .sort((a, b) => day(b.updatedDate).localeCompare(day(a.updatedDate))).map(a => ({ key: str(a.id), title: str(a.title), meta: L('Guide', 'دليل'), tone: 'gry', needs: '', body: str(a.body) })) : [];
  const notices: MineRow[] = (await updateRows(db, me)).filter(row => row.notice).map(row => ({ key: row.id, title: row.title, meta: L(`Notice from ${row.from} · ${date(day(row.at))}`, `إعلان من الموارد البشرية · ${dateAr(day(row.at))}`), tone: row.status === 'Must confirm' ? 'amb' : 'gry', needs: '', go: '/notifications' }));
  const devices = dept === 'it' || dept === 'assets' ? (empId ? assetsHeldBy(db, empId).filter(asset => dept === 'assets' || isItAsset(asset)) : null) : undefined;
  return {
    dept, name: ORG_DEPARTMENTS.find(d => d.module === dept)?.name || dept, today,
    open: rows.filter(r => r.open).length, answered: own.filter(on => on === today).length, needs: rows.filter(r => r.rank === 0).length, doneMonth: own.filter(on => on.startsWith(today.slice(0, 7))).length,
    ...(devices === undefined ? {} : { devices: { count: devices ? devices.length : null, names: (devices || []).slice(0, 2).map(asset => str(asset.name)) } }),
    ...(dept === 'it' ? { help: { services: staffServices(db, new Date().toISOString()), guides: staffGuides(db, me.username, today) } } : {}),
    requests: rows.slice(0, ROWS).map(({ open: _open, doneOn: _doneOn, rank: _rank, ...row }) => row),
    ask: services.slice(0, 6).map(s => ({ id: str(s.id), name: L(str(s.name), ORGANIZATION_AR[str(s.name)] || str(s.name)) })),
    notes: [...notices.slice(0, guides.length ? 3 : 5), ...guides].slice(0, 5),
  };
}
