import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { bumpDataStamp } from '@/app/api/sync/store';
import { hasOrganizationAccess, inDepartment, isSystemAdministrator, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { findProfile, getSettings, isActiveOn, listDelegations, pickApprover, workingDaysBetween, type Delegation } from '@/lib/approval-engine';
import { inboxFor, type InboxItem } from '@/lib/approval-inbox';
import type { AttendancePolicy } from '@/lib/attendance';
import { queryAll, queryById, saveDb } from '@/lib/db';
import { accountList, type Account } from '@/lib/exploration-server';
import { dubaiToday, fileResponse, financeSeat, sqlRows, tableRows } from '@/lib/marketing-server';
import { addNotification } from '@/lib/notification-store';
import { decisionDays, ledgerNow, openRiskCount, type Ledger } from '@/lib/org-ledger';
import {
  budgetLineRows, departmentBudgets, headsOf, isManagerRole, isPerson, orgRecords, orgSettings, orgSteps, requestRows, same, seedCatalogue, topManagers, type OrgWaiting,
} from '@/lib/org-records';
import { REPORT_BUILDERS } from '@/lib/org-reports';
import {
  day, delegationStage, departmentName, departmentStatus, nextRun, num, ORG_DEPARTMENTS, REPORT_TYPES, requestLate, requestOwner, requestStage, serviceFigures, serviceOpen, text, type OrgSettings,
} from '@/lib/org-rules';
import { projectCommand, projectRead, putRow, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';
import { approversFor, linkChoices } from '@/lib/request-server';
import { requestVisibility } from '@/lib/request-delegation';
import { workPolicy } from '@/lib/services-server';
import { KPI_STATES, measure } from '@/lib/strategy-rules';
import { strategyRows } from '@/lib/strategy-server';

/*
 * The seven Organization pages: who sees what, the one snapshot each page
 * loads and the frame every change runs in. The numbers belong to the
 * departments; these pages only read them.
 */

const back = (today: string, days: number) => new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
export type Me = AccessActor & { username: string; name: string };
export const isHr = (user: AccessActor) => inDepartment(user, 'HR', 'Human Resources') && isManagerRole(user);
const ownDept = (me: Me, dept: unknown) => !!text(me.dept) && departmentName(me.dept) === departmentName(dept);
/** Department numbers are for managers: their own department, or all of them for the organization and Finance. */
export const seesNumbers = (me: Me) => hasOrganizationAccess(me) || isManagerRole(me);

/* ── The parts of a snapshot ───────────────────────────────────────────── */

export interface DepartmentRow extends Row { name: string; status: string }
export function departmentRows(db: SqlJsDatabase, accounts: Account[], ledger: Ledger, today: string): DepartmentRow[] {
  const settings = orgSettings(db);
  const strategy = strategyRows(db, today);
  const { faces } = measure(strategy, today);
  const budgets = new Map(departmentBudgets(db, today).map(row => [row.department, row]));
  const requests = requestRows(db);
  return ORG_DEPARTMENTS.map(({ name, href }): DepartmentRow => {
    const kpis = strategy.kpis.filter(kpi => kpi.status !== 'retired' && departmentName(kpi.ownerDept) === name).map(kpi => {
      const face = faces.get(text(kpi.id));
      return { id: kpi.id, name: kpi.name, status: face?.status || KPI_STATES[3], actual: face?.actual ?? null, target: kpi.targetValue, unit: kpi.unit || '' };
    });
    const measured = kpis.filter(kpi => kpi.status !== KPI_STATES[3]);
    const onTarget = measured.filter(kpi => kpi.status === KPI_STATES[0]).length;
    const budget = budgets.get(name);
    const used = budget && budget.budget > 0 ? budget.used : null;
    const late = requests.filter(r => departmentName(r.targetDept) === name && requestLate(r, today)).length;
    const own = headsOf(accounts, name);
    return {
      id: name, name, href, head: own.map(user => user.name).join(', '), headUser: own[0]?.username || '', budgetUsed: used, budget: budget?.budget || 0, spent: budget?.spent || 0, committed: budget?.committed || 0,
      kpis: measured.length, kpisTotal: kpis.length, onTarget, kpiList: kpis, waiting: ledger.live.filter(item => item.dept === name).length, late, risks: openRiskCount(db, name), ...departmentStatus({ budgetUsed: used, kpis: measured.length, onTarget, late }, settings),
    };
  });
}
/** Whether this account sees an approval: it decides it, asked for it, or it moved up to it. */
const seesItem = (me: Me, item: Row) => hasOrganizationAccess(me) || [item.raisedTo, item.decidedBy, (item.raised as { to?: string } | null)?.to].some(who => isPerson(me, who)) || isPerson(me, item.submittedBy || item.by) || (Array.isArray(item.holders) && item.holders.some(who => same(who, me.username)));
const findItem = async (db: SqlJsDatabase, accounts: Account[], key: string): Promise<Row | undefined> => { const ledger = await ledgerNow(db, accounts); return ledger.live.map((item): Row => ({ ...item })).find(item => item.key === key) || ledger.rows.find(row => row.key === key); };
/** Approved leave of people who decide things, with nobody named to cover it. */
export function uncovered(db: SqlJsDatabase, accounts: Account[], ledger: Ledger, delegations: Delegation[], today: string): Row[] {
  const deciders = new Set(ledger.live.flatMap(item => item.holders).map(normalizeAccess));
  return tableRows(db, 'leave_requests').filter(leave => leave.status === 'Approved' && day(leave.to) >= today).flatMap((leave): Row[] => {
    const user = accounts.find(person => same(person.name, leave.empName) || (!!text(leave.email) && same(person.email, leave.email)));
    if (!user || isSystemAdministrator(user) || (!isManagerRole(user) && !deciders.has(normalizeAccess(user.username)))) return [];
    if (delegations.some(d => same(d.delegator, user.username) && !d.revokedAt && d.startDate <= day(leave.to) && d.endDate >= day(leave.from))) return [];
    return [{ id: `LEAVE:${leave.id}`, leaveId: leave.id, delegator: user.username, startDate: day(leave.from), endDate: day(leave.to), kind: /sick/i.test(text(leave.type)) ? 'Sick leave' : 'Planned leave', status: 'No delegate' }];
  });
}
/** Requests this account may see: its own, its department's, those it decides, and the older ones the old rules allow. */
async function requestsFor(db: SqlJsDatabase, me: Me, steps: OrgWaiting[], accounts: Account[]): Promise<Row[]> {
  const old = await requestVisibility(me);
  const mine = new Set(steps.filter(step => step.area === 'requests' && step.holders.some(user => same(user.username, me.username))).map(step => step.id));
  return requestRows(db).filter(r => r.serviceId
    ? hasOrganizationAccess(me) || isPerson(me, r.submittedBy) || isPerson(me, r.assignedTo) || mine.has(text(r.id)) || (requestStage(r) !== 'Draft' && ((Array.isArray(r.watchers) && r.watchers.some(who => isPerson(me, who))) || ownDept(me, r.targetDept) || (isManagerRole(me) && ownDept(me, accounts.find(user => isPerson(user, r.submittedBy))?.dept))))
    : old(r)).filter(r => requestStage(r) !== 'Draft' || isPerson(me, r.submittedBy)).map((r): Row => ({ ...r, attachments: undefined, files: undefined, toDept: departmentName(r.targetDept), fromDept: departmentName(r.submittedDept), owner: requestOwner(r) }));
}
export function serviceRows(db: SqlJsDatabase, today: string): Row[] {
  const requests = requestRows(db);
  return orgRecords(db, 'service').map((s): Row => ({ ...s, ...serviceFigures(requests, text(s.id), back(today, 30)) }));
}
/** The list of reports with the last run and the day each runs next. */
export function reportRows(db: SqlJsDatabase): Row[] {
  const saved = orgRecords(db, 'report');
  const runs = new Map(orgRecords(db, 'report-run').map(row => [text(row.id).replace(/^RUN:/, ''), row]));
  const face = (row: Row): Row => {
    const type = REPORT_TYPES.find(item => item.id === row.type);
    const run = runs.get(text(row.id));
    return { ...row, about: type?.about || '', group: type?.group || '', lastRun: text(run?.at), lastBy: text(run?.by), next: nextRun(row.schedule, day(run?.at), day(row.since) || day(row.createdAt)), status: row.schedule && row.schedule !== 'On demand' ? 'Scheduled' : 'Ready' };
  };
  const standard = REPORT_TYPES.map((type): Row => ({ id: `std:${type.id}`, type: type.id, name: type.name, schedule: type.schedule, owner: '', createdAt: '', ...saved.find(row => row.id === `std:${type.id}`) }));
  return [...standard, ...saved.filter(row => !text(row.id).startsWith('std:'))].map(face);
}

/* ── Reading ───────────────────────────────────────────────────────────── */

const DENIED = 'Your account cannot open this page.';
const HISTORY = 'SELECT entityId AS recordId, entity, action, user AS actor, details, date FROM org_audit_log ORDER BY date DESC, rowid DESC LIMIT 4000';
const PAGES = ['approvals', 'delegations', 'catalogue', 'requests', 'budget', 'departments', 'reports'];

/** GET /api/org/pages?page=<name>, or one stored file with `?file=`. */
export async function orgRead(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const me: Me = { ...user, username, name: text(user.name) || username };
    const org = hasOrganizationAccess(me);
    const today = dubaiToday();
    const year = today.slice(0, 4);
    if (seedCatalogue(db, new Date().toISOString())) saveDb();
    const accounts = await accountList();
    const steps = orgSteps(db, accounts);
    const decides = new Set(steps.filter(step => step.holders.some(person => same(person.username, username))).map(step => step.id));

    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'org_files', fileId);
      if (!(file?.content instanceof Uint8Array)) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
      const id = text(file.recordId);
      const allowed = org || decides.has(id) || (await requestsFor(db, me, steps, accounts)).some(r => r.id === id) || transfersFor(db, me, decides).some(t => t.id === id) || (orgRecords(db, 'service').some(s => s.id === id && (serviceOpen(s) || ownDept(me, s.dept))))
        || (seesNumbers(me) && (departmentName(me.dept) === id || id.startsWith('std:') || id.startsWith('RPT-')));
      const item = !allowed && id.includes('|') ? await findItem(db, accounts, id) : undefined;
      return allowed || (item && (seesItem(me, item) || (await inboxFor({ username, name: me.name, role: text(me.role), dept: text(me.dept) })).some(own => own.key === id))) ? fileResponse(file, req.nextUrl.searchParams.has('show')) : NextResponse.json({ error: DENIED }, { status: 403 });
    }

    const page = text(req.nextUrl.searchParams.get('page'));
    if (!PAGES.includes(page)) return NextResponse.json({ error: 'Unknown page.' }, { status: 400 });
    if (['departments', 'budget', 'reports'].includes(page) && !seesNumbers(me)) return NextResponse.json({ error: DENIED }, { status: 403 });
    const settings = orgSettings(db);
    const base = {
      page, today, now: new Date().toISOString(), org, hr: isHr(me), manager: isManagerRole(me), finance: financeSeat(me), dept: departmentName(me.dept), settings,
      names: Object.fromEntries(accounts.map(person => [person.username, person.name])),
      people: accounts.filter(person => !isSystemAdministrator(person)).map((person): Row => ({ id: person.username, name: person.name, dept: departmentName(person.dept), role: person.role })),
      departments: ORG_DEPARTMENTS.map(item => item.name),
    };
    /** Files, comments and history of the rows this page shows, and nothing else. */
    const about = (ids: Set<string>) => {
      const own = (rows: Row[]) => rows.filter(row => ids.has(text(row.recordId)));
      return {
        files: own(sqlRows(db, 'SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM org_files ORDER BY uploadedAt DESC')), comments: own(orgRecords(db, 'comment')), history: own(sqlRows(db, HISTORY)),
      };
    };
    const idsOf = (...lists: Row[][]) => new Set(lists.flat().map(row => text(row.id)));

    if (page === 'approvals') {
      const ledger = await ledgerNow(db, accounts);
      const own = await inboxFor({ username, name: me.name, role: text(me.role), dept: text(me.dept) });
      const face = new Map(ledger.live.map(item => [item.key, item]));
      const withDays = (item: InboxItem): Row => ({ ...item, days: workingDaysBetween(item.submittedAt, new Date()), raised: face.get(text(item.key))?.raised || null, holders: face.get(text(item.key))?.holders || [], dept: face.get(text(item.key))?.dept || departmentName(item.dept || item.module) });
      const keys = new Set(own.map(item => item.key));
      const raised = ledger.live.filter(item => item.raised && same(item.raised.to, username) && !keys.has(item.key));
      const raisedKeys = new Set(raised.map(item => item.key));
      const others = ledger.live.filter(item => !keys.has(item.key) && !raisedKeys.has(item.key) && (org || isPerson(me, item.submittedBy)));
      const decided = ledger.rows.filter(row => row.endedAt && (org || same(row.decidedBy, username) || isPerson(me, row.by))).sort((a, b) => text(b.endedAt).localeCompare(text(a.endedAt))).slice(0, 500);
      const from = back(today, 30);
      const ownDecisions = ledger.rows.filter(row => same(row.decidedBy, username));
      return {
        ...base, escalationDays: (await getSettings()).escalationDays, mine: own.map(withDays), raised: raised.map((item): Row => ({ ...item })), others: others.map((item): Row => ({ ...item, decide: undefined })), decided,
        speed: { mine: decisionDays(ownDecisions, from), all: decisionDays(ledger.rows, from) }, decidedThisMonth: ownDecisions.filter(row => text(row.endedAt).startsWith(today.slice(0, 7))).length,
        // A record of these pages keeps its own notes; any other approval keeps them under its key.
        ...about(new Set([...own, ...raised, ...others].flatMap(item => [text(item.key), ...(item.module === 'Organization' ? [item.id] : [])]).concat(decided.flatMap(row => [text(row.key), ...(row.module === 'Organization' ? [text(row.refId)] : [])])))),
      };
    }
    if (page === 'delegations') {
      const all = await listDelegations({ all: true });
      const wide = org || isHr(me);
      const ledger = await ledgerNow(db, accounts);
      const list = all.filter(d => wide || same(d.delegator, username) || same(d.delegate, username)).map((d): Row => ({ ...d, status: delegationStage(d, today) }));
      const missing = uncovered(db, accounts, ledger, all, today).filter(row => wide || same(row.delegator, username));
      const ended = ledger.rows.filter(row => row.byDelegate && text(row.endedAt).startsWith(year) && (wide || same(row.decidedBy, username) || (Array.isArray(row.holders) && row.holders.some(holder => same(holder, username)))));
      return { ...base, delegations: [...missing, ...list], handled: ended, overLimit: ledger.rows.filter(row => row.raised === 'limit' && text(row.raisedAt).startsWith(year) && (wide || (Array.isArray(row.holders) && row.holders.some(holder => same(holder, username))))), ...about(idsOf(list)) };
    }
    if (page === 'catalogue') {
      const services = serviceRows(db, today).filter(s => serviceOpen(s) || org || ownDept(me, s.dept) || isPerson(me, s.createdBy) || decides.has(text(s.id)));
      return { ...base, services, waiting: steps.filter(step => step.area === 'services').map(({ holders, ...step }): Row => ({ ...step, holders: holders.map(person => person.username) })), ...about(idsOf(services)) };
    }
    if (page === 'requests') {
      const requests = await requestsFor(db, me, steps, accounts);
      const services = orgRecords(db, 'service').filter(serviceOpen);
      return {
        ...base, requests, services, approvers: approversFor(db, me, accounts, services, await listDelegations({ all: true }), today), links: linkChoices(db, me), waiting: steps.filter(step => step.area === 'requests').map(({ holders, ...step }): Row => ({ ...step, holders: holders.map(person => person.username) })), ...about(idsOf(requests)),
      };
    }
    const everything = org || inDepartment(me, 'Finance', 'Accounting');
    if (page === 'budget') {
      const rows = departmentBudgets(db, today).filter(row => everything || ownDept(me, row.department)).map((row): Row => ({ ...row, id: row.department, used: Number.isFinite(row.used) ? row.used : null }));
      const transfers = transfersFor(db, me, decides);
      const lines = budgetLineRows(db).filter(line => line.status === 'Active' && line.year === year);
      const seen = new Set(rows.map(row => text(row.id)));
      return {
        ...base, year, budgets: rows, transfers, waiting: steps.filter(step => step.area === 'transfers').map(({ holders, ...step }): Row => ({ ...step, holders: holders.map(person => person.username) })),
        // A transfer names a line of another department; its amounts stay with that department.
        lines: lines.map((line): Row => ({ id: line.id, department: line.department, line: line.line, ...(seen.has(line.department) ? { available: Math.round((line.budget - line.committed - line.spent) * 100) / 100 } : {}) })),
        budgetHistory: queryAll(db, 'finance_budget_history').filter(row => seen.has(departmentName(row.department))).map((row): Row => ({ id: row.id, date: row.date, department: departmentName(row.department), action: row.action, amount: num(row.amount), description: row.description, by: row.approvedBy })).sort((a, b) => text(b.date).localeCompare(text(a.date))).slice(0, 500),
        ...about(new Set([...idsOf(rows), ...idsOf(transfers)])),
      };
    }
    const ledger = await ledgerNow(db, accounts);
    const departments = departmentRows(db, accounts, ledger, today);
    if (page === 'departments') {
      const visible = departments.filter(row => org || ownDept(me, row.name));
      const names = new Set(visible.map(row => row.name));
      const last = orgRecords(db, 'status').filter(row => text(row.month) < today.slice(0, 7)).sort((a, b) => text(b.month).localeCompare(text(a.month)))[0];
      return { ...base, rows: visible, lastMonth: last ? { month: last.month, rows: (Array.isArray(last.rows) ? last.rows as Row[] : []).filter(row => names.has(text(row.name))) } : null, ...about(names) };
    }
    // Reports: the numbers on top, the list, and one built report with ?run=.
    const reports = reportRows(db);
    const from = back(today, 30);
    const only = org ? '' : departmentName(me.dept);
    const run = text(req.nextUrl.searchParams.get('run'));
    if (run) {
      const report = reports.find(row => row.id === run);
      if (!report) return NextResponse.json({ error: 'Report not found.' }, { status: 404 });
      const saved = req.nextUrl.searchParams.has('last') && org ? orgRecords(db, 'report-run').find(row => row.id === `RUN:${run}`) : null;
      return { ...base, report, table: saved?.table || REPORT_BUILDERS[text(report.type)]({ db, today, accounts, ledger, departments: departments.filter(row => !only || row.name === only), only, services: serviceRows(db, today), delegations: await listDelegations({ all: true }) }) };
    }
    const shown = departments.filter(row => !only || row.name === only);
    const total = (key: string) => shown.reduce((sum, row) => sum + num(row[key]), 0);
    const done = requestRows(db).filter(r => r.serviceId && requestStage(r) === 'Done' && day(r.doneAt) >= from && (!only || departmentName(r.targetDept) === only));
    const speeds = [...new Set(ledger.rows.map(row => text(row.dept)))].filter(dept => dept && (!only || dept === only)).map((dept): Row => ({ dept, ...decisionDays(ledger.rows, from, dept) })).filter(row => row.count);
    return {
      ...base, reports, speeds, figures: {
        budget: total('budget'), taken: total('spent') + total('committed'), kpis: total('kpis'), onTarget: total('onTarget'), speed: decisionDays(ledger.rows, from, only || undefined),
        done: done.length, onTime: done.filter(r => day(r.doneAt) <= day(r.dueDate)).length, escalations: ledger.rows.filter(row => row.raised && text(row.raisedAt) >= from && (!only || row.dept === only)).length,
      }, ...about(idsOf(reports)),
    };
  });
}
export const transfersFor = (db: SqlJsDatabase, me: Me, decides: Set<string>): Row[] => orgRecords(db, 'transfer').filter(t =>
  t.status === 'Draft' ? isPerson(me, t.createdBy) : hasOrganizationAccess(me) || inDepartment(me, 'Finance', 'Accounting') || isPerson(me, t.createdBy) || decides.has(text(t.id)) || (isManagerRole(me) && (ownDept(me, t.fromDept) || ownDept(me, t.toDept))));

/* ── One change ────────────────────────────────────────────────────────── */

export interface Alert { users: string[]; title: string; message: string; link?: string; dedupeKey?: string }
export async function sendAlerts(alerts: Alert[], by: string) {
  for (const alert of alerts) for (const user of new Set(alert.users)) {
    try {
      await addNotification({ user, type: 'organization', title: alert.title, message: `${alert.title}: ${alert.message}`.slice(0, 600), ...(alert.link ? { link: alert.link } : {}), ...(alert.dedupeKey ? { dedupeKey: `${alert.dedupeKey}:${user}` } : {}) }, by);
    } catch (cause) { console.error('[organization alert]', cause); }
  }
}
export interface OrgCommand extends ProjectCommand {
  today: string;
  me: Me;
  org: boolean;
  settings: OrgSettings;
  policy: AttendancePolicy;
  accounts: Account[];
  /** This account may take the step the record waits for, in person or for somebody. */
  mayDecide: boolean;
  covering: string[];
  alerts: Alert[];
}
export const DECISIONS = ['approve', 'return', 'reject'];

/** One change on an Organization page: one transaction, one audit line and one line in the record's history. */
export async function orgCommand(req: NextRequest, area: string, run: (cmd: OrgCommand) => CommandResult) {
  const accounts: Account[] = [];
  const covering: string[] = [];
  const alerts: Alert[] = [];
  let mayDecide = false;
  let by = '';
  const response = await projectCommand(req, 'org-' + area, base => {
    seedCatalogue(base.db, base.now);
    const me: Me = { ...base.user, username: base.username, name: base.actorName };
    const cmd: OrgCommand = { ...base, me, org: hasOrganizationAccess(me), accounts, covering, alerts, mayDecide, today: dubaiToday(), settings: orgSettings(base.db), policy: workPolicy(base.db) };
    const result = run(cmd);
    putRow(cmd.db, 'org_audit_log', { id: `OAUD-${randomUUID()}`, action: cmd.action, entity: area, entityId: result.target, user: cmd.actorName, date: cmd.now, details: result.details.slice(0, 500) });
    return { ...result, stamps: [...new Set([...result.stamps, 'org_records', 'org_audit_log'])] };
  }, async cmd => {
    by = cmd.username;
    accounts.push(...await accountList());
    if (area === 'notes' && cmd.body.area === 'approvals') {
      const me: Me = { ...cmd.user, username: cmd.username, name: text(cmd.user.name) || cmd.username };
      const key = text(cmd.body.id);
      const item = await findItem(cmd.db, accounts, key);
      mayDecide = !!item && (seesItem(me, item) || (await inboxFor({ username: me.username, name: me.name, role: text(me.role), dept: text(me.dept) })).some(own => own.key === key));
      return;
    }
    if (!DECISIONS.includes(cmd.action) || !['requests', 'transfers', 'services'].includes(area)) return;
    const step = orgSteps(cmd.db, accounts).find(item => item.area === area && item.id === text(cmd.body.id));
    if (!step) return;
    const holds = (who: { username?: string }) => step.holders.some(person => same(person.username, who.username));
    const me = { ...cmd.user, username: cmd.username, name: cmd.user.name || undefined };
    if (holds(me) || isSystemAdministrator(cmd.user)) { mayDecide = true; return; }
    const pick = await pickApprover(me, holds, [step.requester], { module: 'Organization', kind: step.kind, id: step.id, money: step.kind === 'Budget transfer', amount: step.amount });
    if (!pick?.onBehalfOf) return;
    mayDecide = true;
    covering.push(pick.onBehalfOf, text((await findProfile(pick.onBehalfOf) as { name?: string } | null)?.name));
  });
  if (response.ok && alerts.length) await sendAlerts(alerts, by);
  if (response.ok) bumpDataStamp('requests');
  return response;
}
