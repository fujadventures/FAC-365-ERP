import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { listDelegations, isActiveOn } from '@/lib/approval-engine';
import { adminDocumentCodec, adminMeetingCodec } from '@/lib/admin-datasets';
import { queryAll, queryById } from '@/lib/db';
import { officeRecords } from '@/lib/office-store';
import { accountList } from '@/lib/exploration-server';
import { leaveOf } from '@/lib/leave-days';
import { markOf } from '@/lib/letter-print';
import { dubaiToday, fileResponse } from '@/lib/marketing-server';
import { closesDirective, EVERYBODY, headOfOffice, hosts, inOffice, isFor, isManager, isMe, MANAGERS, mayReadPaper, meetingSlot, recordSlot, text, worksOnDirective, type OfficeKind, type OfficeRow, type Person, type Slot } from '@/lib/office-rules';
import { sendAlerts, type Alert } from '@/lib/org-server';
import { checkedFiles, projectCommand, projectRead, refuse, type CommandResult, type ProjectCommand } from '@/lib/project-records';
import { workPolicy } from '@/lib/services-server';
import type { AttendancePolicy } from '@/lib/attendance';

/* The Administration registers: reading, saving, files, and the one snapshot the pages load. */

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

/** The documents Administration published for all staff or for the managers, as this person may read them. */
function library(db: SqlJsDatabase, me: Person, today: string) {
  type Doc = ReturnType<typeof adminDocumentCodec.fromRow> & { audience?: string; validUntil?: string; version?: number };
  return queryAll(db, 'admin_documents').filter(row => !row.isDeleted).map(row => adminDocumentCodec.fromRow(row) as Doc)
    .filter(d => ['Published', 'Approved'].includes(d.status) && [EVERYBODY, MANAGERS].includes(text(d.audience)) && isFor(d.audience, me) && !(text(d.validUntil) && text(d.validUntil) < today))
    .sort((a, b) => text(b.uploadDate).localeCompare(text(a.uploadDate)));
}

const KINDS: OfficeKind[] = ['directive', 'paper', 'committee', 'room', 'booking', 'visit', 'trip', 'gift', 'contract', 'contact', 'disposal', 'rule', 'search', 'template'];

/** The one snapshot of the Administration pages, or one file with `?file=`. */
export async function officeRead(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const me: Person = { ...user, username, name: text(user.name) || username };
    const today = dubaiToday();
    const seen = Object.fromEntries(KINDS.map(kind => [kind, officeRecords(db, kind).filter(row => row.archived !== true && visible(kind, row, me))])) as Record<OfficeKind, OfficeRow[]>;
    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'office_files', fileId);
      const mine = file && KINDS.some(kind => seen[kind].some(row => row.id === file.recordId));
      return mine && file.content instanceof Uint8Array ? fileResponse(file, req.nextUrl.searchParams.has('show')) : NextResponse.json({ error: 'File not found.' }, { status: 404 });
    }
    const shelf = library(db, me, today);
    const docId = req.nextUrl.searchParams.get('doc');
    if (docId) {
      const file = shelf.find(d => d.id === docId)?.attachments?.at(-1);
      const data = /^data:[^,]*;base64,([\s\S]+)$/.exec(text(file?.url));
      return file && data ? fileResponse({ id: docId, name: file.name, content: new Uint8Array(Buffer.from(data[1], 'base64')) }, false) : NextResponse.json({ error: 'File not found.' }, { status: 404 });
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
      library: shelf.map(d => ({ id: d.id, name: d.name, folder: text(d.category), version: d.version || 1, day: text(d.uploadDate), file: text(d.attachments?.at(-1)?.url).startsWith('data:') })),
      signer: signer ? { name: signer.name, username: signer.username, signature: !!markOf(db, 'signature', signer.username), stamp: !!markOf(db, 'stamp', '') } : null,
    };
  });
}

/** The Administration pages are for its own people; everybody else finds the same thing on the Approvals page. */
export const forReader = (alerts: Alert[], accounts: Person[]): Alert[] => alerts.flatMap(alert => {
  const own = alert.users.filter(user => inOffice(accounts.find(p => p.username === user)));
  const others = alert.users.filter(user => !own.includes(user));
  return [...(own.length ? [{ ...alert, users: own }] : []), ...(others.length ? [{ ...alert, users: others, link: '/approvals-inbox' }] : [])];
});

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
  if (response.ok) await sendAlerts(forReader(alerts, accounts), by);
  return response;
}
export const oneOf = (cmd: OfficeCommand, kind: OfficeKind, id: unknown, name = 'record'): OfficeRow =>
  officeRecords(cmd.db, kind).find(row => row.id === text(id)) || refuse(`This ${name} was not found.`, 404);
