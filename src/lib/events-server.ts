import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById } from '@/lib/db';
import { hasOrganizationAccess, inDepartment, isMarketingManager, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { pickApprover } from '@/lib/approval-engine';
import { eventFinanceSnapshot, isFinanceManager, isMainManager, money as dirhams, nextApprover, type ApprovalStage } from '@/lib/event-finance';
import { num, purchaseStage, SETTINGS, type EventMoney, type EventSettings } from '@/lib/events-rules';
import { dubaiToday, fileResponse, financeSeat, managerSeat, parseData, sqlRows, tableRows } from '@/lib/marketing-server';
import { checkedFiles, isActor, nextRef, projectCommand, projectRead, putRow, refuse, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';
import { listResolvedUsernames, resolveSystemUser } from '@/lib/user-auth';

/*
 * What every Events register shares: who may read and decide, the newer records
 * (event_records) and files (event_files), the money taken from Event Finance,
 * and the one snapshot the pages load. Approvals of an event, its budget, LPOs
 * and cash advances stay with the routes that already run them.
 */

export const SETTINGS_KEY = 'events_v2';
const EVENT_DEPTS = ['Events', 'Event Management', 'Event'];
/** The Events team, the Marketing Manager who signs for events, and the organisation's managers. */
export const isEventsStaff = (user: AccessActor) => hasOrganizationAccess(user) || inDepartment(user, ...EVENT_DEPTS) || isMarketingManager(user);

/* ── Records and files ─────────────────────────────────────────────────── */

export const eventRecords = (db: SqlJsDatabase, kind: string): Row[] =>
  (db.exec('SELECT id, data, createdAt FROM event_records WHERE kind = ? ORDER BY createdAt, rowid', [kind])[0]?.values || [])
    .map(([id, data, createdAt]) => ({ createdAt, ...parseData(data), id }));

export function saveEventRecord(db: SqlJsDatabase, kind: string, id: string, patch: Row, now: string) {
  const stored = db.exec('SELECT data FROM event_records WHERE id = ? AND kind = ?', [id, kind])[0]?.values[0]?.[0];
  db.run('INSERT INTO event_records (id, kind, data, createdAt) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    [id, kind, JSON.stringify({ ...parseData(stored), ...patch }), now]);
}

/** The next number of a series; the history is read too, so a deleted record's number never comes back. */
export const nextEventNumber = (db: SqlJsDatabase, kind: string, prefix: string) => nextRef([
  ...eventRecords(db, kind).map(row => row.id),
  ...(db.exec('SELECT DISTINCT entityId FROM event_audit_log WHERE entityId LIKE ?', [prefix + '%'])[0]?.values.flat() || []),
], prefix);

export function saveEventFiles(cmd: ProjectCommand, files: unknown, recordId: string) {
  const list = checkedFiles(files);
  for (const { name, bytes } of list) {
    cmd.db.run('INSERT INTO event_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)',
      [randomUUID(), recordId, name, bytes.length, cmd.actorName, cmd.now, bytes]);
  }
  return list.length;
}

export function eventSettings(db: SqlJsDatabase): EventSettings {
  const saved = parseData(queryAll(db, 'event_settings').find(row => row.key === SETTINGS_KEY)?.value);
  return { ...SETTINGS, ...Object.fromEntries(Object.keys(SETTINGS).filter(key => saved[key] !== undefined && saved[key] !== null).map(key => [key, saved[key]])) } as EventSettings;
}

export const liveEvents = (db: SqlJsDatabase) => tableRows(db, 'events').filter(row => !Number(row.softDeleted || 0));

/* ── Money, read from Event Finance only ───────────────────────────────── */

const QUOTE_TAG = /^Quotes (EPQ-\d+)/;
export const quoteTag = (id: unknown) => `Quotes ${id}`;

/** Each purchase with the requisition Finance received for it, plus requisitions made straight in Event Finance. */
function purchaseRows(db: SqlJsDatabase, orders: Map<string, Row>): Row[] {
  const requests = queryAll(db, 'event_purchase_requests');
  const orderOf = (request?: Row) => request?.poRef ? orders.get(normalizeAccess(request.poRef)) : undefined;
  const linked = new Map(requests.flatMap(row => { const tag = QUOTE_TAG.exec(String(row.notes || '')); return tag ? [[tag[1], row] as const] : []; }));
  const known = eventRecords(db, 'purchase');
  const ids = new Set(known.map(row => String(row.id)));
  const face = (row: Row, request?: Row): Row => {
    const order = orderOf(request);
    const { status, stage } = purchaseStage(row, request, order);
    return { ...row, status, step: stage, stored: row.status || '', requestNo: request?.prNo || '', lpo: order?.number || request?.poRef || '', sent: !!request };
  };
  return [
    ...known.map(row => face(row, linked.get(String(row.id)))),
    ...requests.filter(row => { const tag = QUOTE_TAG.exec(String(row.notes || '')); return !tag || !ids.has(tag[1]); }).map(row => face({
      id: row.id, ref: row.prNo, direct: true, eventId: row.eventId, item: row.description, service: row.category, chosen: row.supplier, amount: num(row.estimatedCost),
      createdBy: row.createdBy || row.requestedBy, createdAt: row.createdDate || row.requestedDate, why: row.justification,
    }, row)),
  ];
}

export function eventFinances(db: SqlJsDatabase) {
  const snapshot = eventFinanceSnapshot(db);
  const events = liveEvents(db);
  const details = new Map(events.map(event => [String(event.id), snapshot.detail(String(event.id))]));
  const orders = new Map<string, Row>([...details.values()].flatMap(detail => detail.lpos.map(order => [order.key, {
    number: order.number, paymentStatus: order.paymentStatus, voided: order.voided, amount: order.amount, supplier: order.supplier, invoiced: order.actual > 0 || order.bills.length > 0,
  } as Row] as const)));
  const purchases = purchaseRows(db, orders);
  const money = events.map((event): EventMoney => {
    const { allocation, revision, totals, settlement } = details.get(String(event.id))!;
    const released = allocation?.status === 'Approved';
    return {
      eventId: String(event.id), budget: allocation ? totals.budget : num(event.budget), allocated: !!allocation, released, closed: settlement.closed,
      waitingRelease: !!revision || allocation?.status === 'Pending', spent: totals.actual, committed: totals.committed, reserved: totals.reserved, available: totals.available,
      lpoFree: totals.split ? totals.lpo.available : totals.available, blockers: settlement.blockers,
      // Asked for and not yet an LPO.
      open: purchases.filter(row => row.eventId === event.id && row.status === 'Waiting approval').reduce((sum, row) => sum + num(row.amount), 0),
    };
  });
  return { events, details, purchases, money };
}

/* ── Reading ───────────────────────────────────────────────────────────── */

const DENIED = 'Event workspace access is required.';

async function peopleNames() {
  const users = await Promise.all((await listResolvedUsernames()).map(resolveSystemUser));
  return Object.fromEntries(users.flatMap(person => person?.name ? [[person.username, person.name]] : []));
}

/** The older event routes stamp UTC as "2026-12-22 19:36", which a browser reads as local time. */
const utcStamps = (rows: Row[]) => rows.map((row): Row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(value) ? value.replace(' ', 'T') + ':00.000Z' : value])));

/** Everything the Events pages show, or one stored file with `?file=`. Other departments see their own proposals only. */
export async function eventsRead(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const staff = isEventsStaff(user);
    const finance = !staff && inDepartment(user, 'Finance', 'Accounting');
    const mine = (row: Row) => [row.createdBy, row.requestedBy].some(who => isActor({ user, username }, who));
    const requests = utcStamps(tableRows(db, 'event_requests').filter(row => staff || mine(row)));
    const own = new Set(requests.map(row => String(row.id)));
    const today = dubaiToday();

    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'event_files', fileId);
      if (!(file?.content instanceof Uint8Array)) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
      const key = String(file.recordId);
      // Finance prices a purchase from its quotes and a budget from its request.
      const forFinance = finance && ['purchase', 'budget-request'].some(kind => eventRecords(db, kind).some(row => row.id === key));
      if (!staff && !own.has(key) && !forFinance) return NextResponse.json({ error: DENIED }, { status: 403 });
      return fileResponse(file, req.nextUrl.searchParams.has('show'));
    }

    const names = await peopleNames();
    const files = sqlRows(db, 'SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM event_files ORDER BY uploadedAt DESC');
    const comments = eventRecords(db, 'comment');
    const history = utcStamps(sqlRows(db, 'SELECT entityId AS recordId, entity, action, user AS actor, details, date FROM event_audit_log ORDER BY date DESC LIMIT 4000'));
    const only = (rows: Row[], ids: Set<string>) => rows.filter(row => ids.has(String(row.recordId)));
    const base = { today, settings: eventSettings(db), names, requests };
    if (!staff && !financeSeat(user) && !finance) return { ...base, files: only(files, own), comments: only(comments, own), history: only(history, own) };

    const { events, details, purchases, money } = eventFinances(db);
    const advances = [...details].flatMap(([eventId, detail]) => detail.eventAdvances.map((row): Row => ({
      id: row.id, eventId, ref: row.facRef || row.id, purpose: row.purpose, requester: row.requester, amount: dirhams(row.amount), status: row.status, date: row.date, reason: row.reason,
      decisionBy: row.decisionBy, decisionDate: row.decisionDate, settlementDue: row.settlementDue, overdue: row.overdue,
    })));
    const releases = [...details].flatMap(([eventId, detail]) => detail.history.map((row): Row => ({
      id: row.id, eventId, no: row.revisionNo, amount: dirhams(row.amount), lpo: dirhams(row.lpoAllocation), advance: dirhams(row.advanceAllocation), status: row.status,
      createdBy: row.createdBy, createdDate: row.createdDate, reviewedBy: row.reviewedBy, reviewDate: row.reviewDate, reason: row.reason, remarks: row.remarks,
    })));
    const money2 = { ...base, events: utcStamps(events), purchases, money, advances, releases, budgetRequests: eventRecords(db, 'budget-request'), decisions: eventRecords(db, 'decision'), approvals: utcStamps(queryAll(db, 'event_approvals') as Row[]) };
    if (!staff) {
      const seen = new Set([...own, ...purchases.map(row => String(row.id)), ...money2.budgetRequests.map(row => String(row.id))]);
      return { ...money2, files: only(files, seen), comments: only(comments, seen), history: only(history, seen) };
    }
    return {
      ...money2, files, comments, history,
      tasks: tableRows(db, 'event_tasks'), milestones: tableRows(db, 'event_milestones'), programme: tableRows(db, 'event_run_sheets'),
      functions: eventRecords(db, 'function'), weather: eventRecords(db, 'weather'),
      attendees: tableRows(db, 'event_attendees'), ticketTypes: eventRecords(db, 'ticket-type'), slots: eventRecords(db, 'slot'),
      venues: tableRows(db, 'venues'), bookings: tableRows(db, 'venue_bookings'), clashes: eventRecords(db, 'clash'),
      vendors: tableRows(db, 'event_vendors'), ratings: eventRecords(db, 'rating'), booths: eventRecords(db, 'booth'),
      sponsors: tableRows(db, 'event_sponsors'), sponsorships: tableRows(db, 'event_sponsorships'),
      permits: tableRows(db, 'event_permits'), risks: tableRows(db, 'event_risks'), incidents: tableRows(db, 'event_incidents'), briefings: eventRecords(db, 'briefing'),
      surveys: eventRecords(db, 'survey'), feedback: tableRows(db, 'event_feedback'), evaluations: tableRows(db, 'event_evaluations'), reports: eventRecords(db, 'report'),
      documents: queryAll(db, 'event_documents').map(({ filePath: _path, ...row }): Row => row),
    };
  });
}

/* ── One change ────────────────────────────────────────────────────────── */

export interface EventCommand extends ProjectCommand {
  settings: EventSettings;
  today: string;
  staff: boolean;
  /** The approval seats this account holds, in person or out of office for someone. */
  seats: string[];
  covering: string[];
}

const DECISIONS = ['approve', 'return', 'reject'];
const HOLDS: [string, (user: AccessActor) => boolean][] = [['Marketing Manager', managerSeat], ['Finance Manager', user => isFinanceManager(user) || financeSeat(user)], ['Main Manager', isMainManager]];

/** One change to an Events register: one transaction, one audit line and one line in the event history. */
export async function eventsCommand(req: NextRequest, area: string, run: (cmd: EventCommand) => CommandResult) {
  const seats: string[] = [];
  const covering: string[] = [];
  return projectCommand(req, 'events-' + area, base => {
    const staff = isEventsStaff(base.user);
    const cmd: EventCommand = { ...base, seats, covering, staff, settings: eventSettings(base.db), today: dubaiToday() };
    // A proposal may come from any department; everything else belongs to the event team and its approvers.
    if (!staff && area !== 'requests' && !(area === 'notes' && base.body.area === 'requests') && !(DECISIONS.includes(cmd.action) && seats.length)) refuse(DENIED, 403);
    const result = run(cmd);
    putRow(cmd.db, 'event_audit_log', { id: `EAUD-${randomUUID()}`, action: cmd.action, entity: area, entityId: result.target, user: cmd.actorName, date: cmd.now, details: result.details.slice(0, 500) });
    return { ...result, stamps: [...result.stamps, 'event_audit_log'] };
  }, async cmd => {
    const me = { ...cmd.user, username: cmd.username, name: cmd.user.name || undefined };
    for (const [seat, holds] of HOLDS) {
      if (holds(me)) { seats.push(seat); continue; }
      if (!DECISIONS.includes(cmd.action)) continue;
      const pick = await pickApprover(me, holds, [], { module: 'Events', id: cmd.body.id });
      if (!pick?.onBehalfOf) continue;
      seats.push(seat);
      covering.push(pick.onBehalfOf, String(pick.profile.name || ''));
    }
  });
}

/** An in-app alert to the person who must act next, or to a named person. */
export function alertPerson(cmd: EventCommand, to: { seat?: string; person?: unknown }, title: string, message: string, recordRef: string) {
  const recipient = to.seat ? nextApprover(cmd.db, to.seat as ApprovalStage, [cmd.username]) : String(to.person || '');
  if (!recipient && !to.seat) return;
  const id = `EN-${randomUUID()}`;
  putRow(cmd.db, 'event_notifications', {
    id, dedupeKey: id, category: 'Approvals', title, message: message.slice(0, 500), recordRef, recordType: 'events', priority: 'Normal', read: 0, channel: 'in-app',
    createdDate: cmd.now, createdBy: cmd.username, recipient, recipientRole: to.seat || '',
  });
}
