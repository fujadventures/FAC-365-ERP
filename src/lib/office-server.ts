import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { bumpDataStamp } from '@/app/api/sync/store';
import { listDelegations, isActiveOn } from '@/lib/approval-engine';
import { adminMeetingCodec } from '@/lib/admin-datasets';
import { queryAll, queryById } from '@/lib/db';
import { issueDocumentNumber } from '@/lib/document-number';
import { accountList } from '@/lib/exploration-server';
import { leaveOf } from '@/lib/leave-days';
import { markOf } from '@/lib/letter-print';
import { dubaiToday, fileResponse, parseData } from '@/lib/marketing-server';
import { closesDirective, headOfOffice, hosts, inOffice, isManager, isMe, mayReadPaper, meetingSlot, recordSlot, text, worksOnDirective, type OfficeKind, type OfficeRow, type Person, type Slot } from '@/lib/office-rules';
import { sendAlerts, type Alert } from '@/lib/org-server';
import { checkedFiles, projectCommand, projectRead, refuse, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';
import { workPolicy } from '@/lib/services-server';
import type { AttendancePolicy } from '@/lib/attendance';

/* The Administration registers: reading, saving, files, and the one snapshot the pages load. */

export const officeRecords = (db: SqlJsDatabase, kind: OfficeKind): OfficeRow[] =>
  (db.exec('SELECT id, code, data, createdAt FROM office_records WHERE kind = ? ORDER BY createdAt DESC, rowid DESC', [kind])[0]?.values || [])
    .map(([id, code, data, createdAt]) => ({ ...parseData(data), id: String(id), code: text(code), createdAt: text(createdAt) }));

/** Saves a record; a new one in a series gets its code here, once and for ever. */
export function saveOffice(db: SqlJsDatabase, kind: OfficeKind, id: string, patch: Row, now: string, series = ''): string {
  const held = db.exec('SELECT code, data FROM office_records WHERE id = ? AND kind = ?', [id, kind])[0]?.values[0];
  const code = held ? text(held[0]) : series ? issueDocumentNumber(db, series, dubaiToday(), `office:${id}`) : '';
  db.run('INSERT INTO office_records (id, kind, code, data, createdAt) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    [id, kind, code, JSON.stringify({ ...parseData(held?.[1]), ...patch }), now]);
  return code;
}
/** Counts what the ERP did by itself today, for the line on the pages. */
export function countAuto(db: SqlJsDatabase, rule: string, n: number, today: string, now: string) {
  if (!n) return;
  const id = `auto:${today}:${rule}`;
  const before = officeRecords(db, 'auto').find(row => row.id === id);
  saveOffice(db, 'auto', id, { rule, day: today, n: (Number(before?.n) || 0) + n }, now);
}

export interface OfficeCommand extends ProjectCommand {
  me: Person; today: string; accounts: Person[]; policy: AttendancePolicy; alerts: Alert[];
}
export function saveOfficeFiles(cmd: ProjectCommand, files: unknown, recordId: string): number {
  const list = checkedFiles(files);
  for (const { name, bytes } of list) cmd.db.run('INSERT INTO office_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)', [randomUUID(), recordId, name, bytes.length, cmd.actorName, cmd.now, bytes]);
  return list.length;
}

/** Everything that holds a room, with the visitors and the bookings. */
export const roomSlots = (db: SqlJsDatabase): Slot[] => [
  ...queryAll(db, 'admin_meetings').filter(row => !row.isDeleted).map(row => meetingSlot(adminMeetingCodec.fromRow(row))),
  ...officeRecords(db, 'booking').map(row => recordSlot(row, 'booking')), ...officeRecords(db, 'visit').map(row => recordSlot(row, 'visit')),
].filter((slot): slot is Slot => !!slot);

/** Which records of a kind this person sees. */
function visible(kind: OfficeKind, row: OfficeRow, me: Person): boolean {
  if (kind === 'search') return isMe(me, row.owner) || (row.shared === true && inOffice(me));
  if (inOffice(me)) return true;
  if (kind === 'directive') return worksOnDirective(row, me) || closesDirective(row, me);
  if (kind === 'paper') return mayReadPaper(row, me);
  if (kind === 'visit') return hosts(row, me) || isMe(me, row.createdBy);
  if (kind === 'trip') return isMe(me, row.person) || isMe(me, row.cover);
  if (kind === 'committee') return [row.chair, ...(Array.isArray(row.members) ? row.members : [])].some(one => isMe(me, one));
  return kind === 'room' || (kind === 'booking' && isMe(me, row.createdBy)) || (kind === 'contract' && isMe(me, row.owner));
}

const KINDS: OfficeKind[] = ['directive', 'paper', 'committee', 'room', 'booking', 'visit', 'trip', 'gift', 'contract', 'contact', 'hold', 'disposal', 'rule', 'search', 'template'];

/** The one snapshot of the Administration pages, or one file with `?file=`. */
export async function officeRead(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const me: Person = { ...user, username, name: text(user.name) || username };
    const today = dubaiToday();
    const seen = Object.fromEntries(KINDS.map(kind => [kind, officeRecords(db, kind).filter(row => visible(kind, row, me))])) as Record<OfficeKind, OfficeRow[]>;
    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'office_files', fileId);
      const mine = file && KINDS.some(kind => seen[kind].some(row => row.id === file.recordId));
      return mine && file.content instanceof Uint8Array ? fileResponse(file, req.nextUrl.searchParams.has('show')) : NextResponse.json({ error: 'File not found.' }, { status: 404 });
    }
    const accounts = await accountList();
    const office = inOffice(me);
    const known = new Set(KINDS.flatMap(kind => seen[kind].map(row => row.id)));
    const reads = (db.exec('SELECT recordId, username, at FROM office_reads')[0]?.values || []).map(([recordId, who, at]) => ({ recordId: text(recordId), username: text(who), at: text(at) })).filter(r => known.has(r.recordId) && (office || r.username === username));
    const files = (db.exec('SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM office_files ORDER BY uploadedAt DESC')[0]?.values || [])
      .map(([id, recordId, name, size, by, at]) => ({ id: text(id), recordId: text(recordId), name: text(name), size: Number(size), by: text(by), at: text(at) })).filter(f => known.has(f.recordId));
    const people = accounts.map(p => ({ username: p.username, name: p.name, role: text(p.role), dept: text(p.dept) }));
    const managers = accounts.filter(p => isManager(p));
    const delegations = office || isManager(me) ? (await listDelegations({ all: true })).filter(d => isActiveOn(d, today)) : [];
    const cards = queryAll(db, 'employees').filter(card => !card.isDeleted);
    const away = !office && !isManager(me) ? [] : managers.flatMap(p => {
      const card = cards.find(c => (text(c.email) && 'email' in p && text(c.email).toLowerCase() === text((p as { email?: string }).email).toLowerCase()) || isMe(p, c.name));
      const leave = card ? leaveOf(db, card, today, today)[0] : undefined;
      const cover = delegations.find(d => isMe(p, d.delegator));
      return leave || cover ? [{ username: p.username, name: p.name, until: text(leave?.to || cover?.endDate), cover: text(cover && (accounts.find(a => a.username === cover.delegate)?.name || cover.delegate)) }] : [];
    });
    const year = today.slice(0, 4);
    const series = office ? (db.exec('SELECT series, value FROM fac_document_sequences WHERE series LIKE ?', [`%-${year}`])[0]?.values || []).map(([name, value]) => ({ series: text(name), last: Number(value) })) : [];
    const auto = office ? officeRecords(db, 'auto').filter(row => text(row.day) >= `${year}-01-01`) : [];
    const signer = managers.find(p => p.dept === 'Management' && text(p.role).toLowerCase() === 'manager');
    return {
      me: { ...people.find(p => p.username === username), username, name: me.name, role: text(me.role), dept: text(me.dept) }, today, office, head: headOfOffice(me),
      records: seen, reads, files, people, away, series, auto,
      slots: roomSlots(db).filter(s => s.date >= today.slice(0, 8) + '01').map(s => (office || seen.booking.some(b => b.id === s.id) || seen.visit.some(v => v.id === s.id) ? s : { ...s, title: 'Busy' })),
      signer: signer ? { name: signer.name, username: signer.username, signature: !!markOf(db, 'signature', signer.username), stamp: !!markOf(db, 'stamp', '') } : null,
    };
  });
}

/** One change: one transaction, one audit line, one line in the record's own history. */
export async function officeCommand(req: NextRequest, run: (cmd: OfficeCommand) => CommandResult) {
  const accounts: Person[] = [];
  const alerts: Alert[] = [];
  let by = '';
  const response = await projectCommand(req, 'office', base => {
    const me: Person = { ...base.user, username: base.username, name: base.actorName };
    const result = run({ ...base, me, today: dubaiToday(), accounts, policy: workPolicy(base.db), alerts });
    return { ...result, stamps: [...new Set([...result.stamps, 'office_records'])] };
  }, async cmd => { by = cmd.username; accounts.push(...(await accountList()) as Person[]); });
  if (response.ok) await sendAlerts(alerts, by);
  return response;
}
export const oneOf = (cmd: OfficeCommand, kind: OfficeKind, id: unknown, name = 'record'): OfficeRow =>
  officeRecords(cmd.db, kind).find(row => row.id === text(id)) || refuse(`This ${name} was not found.`, 404);
export const stampOffice = () => bumpDataStamp('office_records');
