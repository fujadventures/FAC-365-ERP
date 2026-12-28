import type { Database as SqlJsDatabase } from 'sql.js';
import { adminMeetingCodec } from '@/lib/admin-datasets';
import { queryAll, queryById } from '@/lib/db';
import type { LetterPerson } from '@/lib/letter-rules';
import { clashWith, mayReadMeeting, meetingSlot, recordSlot, timeText } from '@/lib/office-rules';
import { officeRecords } from '@/lib/office-store';

type Row = Record<string, unknown>;

/** The meetings, or the actions of the meetings, this person may read. */
export function openMeetings(db: SqlJsDatabase, table: string, rows: Row[], who: LetterPerson): Row[] {
  if (table === 'admin_meetings') return rows.filter(row => mayReadMeeting(adminMeetingCodec.fromRow(row), who));
  const closed = new Set(queryAll(db, 'admin_meetings').filter(row => !mayReadMeeting(adminMeetingCodec.fromRow(row), who)).map(row => String(row.id)));
  return rows.filter(row => !closed.has(String(row.meetingId)) || [who.username, who.name].includes(String(row.assignee)));
}

/** Leaves out a meeting this person may not read, and one whose room is taken at that time. */
export function checkedMeetings(db: SqlJsDatabase, rows: Row[], who: LetterPerson): { list: Row[]; roomTaken: string } {
  let roomTaken = '';
  const taken = [...officeRecords(db, 'booking').map(row => recordSlot(row, 'booking')), ...officeRecords(db, 'visit').map(row => recordSlot(row, 'visit'))].flatMap(slot => (slot ? [slot] : []));
  const slots = new Map(queryAll(db, 'admin_meetings').filter(row => !row.isDeleted).flatMap(row => { const slot = meetingSlot(adminMeetingCodec.fromRow(row)); return slot ? [[slot.id, slot] as const] : []; }));
  const rooms = new Set(officeRecords(db, 'room').filter(row => row.archived !== true).map(row => String(row.name).toLowerCase()));
  const list = rows.filter(row => {
    const held = row?.id ? queryById(db, 'admin_meetings', String(row.id)) : null;
    if (held && !mayReadMeeting(adminMeetingCodec.fromRow(held), who)) return false;
    if (row?.isDeleted) { slots.delete(String(row.id)); return true; }
    const next = meetingSlot(adminMeetingCodec.fromRow({ ...held, ...row }));
    const before = next && slots.get(next.id);
    // Only a room of the list is checked, and only when the time or the place is new.
    if (next && rooms.has(next.room.toLowerCase()) && !(before && before.room === next.room && before.date === next.date && before.from === next.from && before.to === next.to)) {
      const clash = clashWith([...slots.values(), ...taken], next);
      if (clash) { roomTaken = `${next.room} is taken from ${timeText(clash.from)} to ${timeText(clash.to)}. Choose another room or time.`; return false; }
    }
    if (next) slots.set(next.id, next);
    return true;
  });
  return { list, roomTaken };
}
