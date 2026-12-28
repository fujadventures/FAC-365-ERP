import type { Database as SqlJsDatabase } from 'sql.js';
import { clean, dateField, refuse, type Row } from '@/lib/project-records';
import { parseData } from '@/lib/marketing-server';
import { clock, OWN_KINDS } from '@/lib/workspace-rules';

/*
 * What a person keeps in My workspace: own calendar entries, the notices they
 * read, and which alerts they want. Every read and write names the owner, so
 * one person's record never reaches another.
 */

export const workspaceRecords = (db: SqlJsDatabase, owner: string, kind: string): Row[] =>
  (db.exec('SELECT id, data, createdAt FROM workspace_records WHERE owner = ? AND kind = ? ORDER BY createdAt, rowid', [owner, kind])[0]?.values || [])
    .map(([id, data, createdAt]): Row => ({ createdAt, ...parseData(data), id }));

export function saveWorkspaceRecord(db: SqlJsDatabase, owner: string, kind: string, id: string, data: Row, now: string) {
  db.run('INSERT INTO workspace_records (id, kind, owner, data, createdAt) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data WHERE owner = excluded.owner', [id, kind, owner, JSON.stringify(data), now]);
}

export interface AlertSettings { muted: string[]; email: boolean; emailedAt: string; /** The language of the morning report. */ reportLang?: 'en' | 'ar' }
export const settingsId = (username: string) => `alerts:${username}`;
export function alertSettings(db: SqlJsDatabase, username: string): AlertSettings {
  const row = workspaceRecords(db, username, 'alerts')[0] || {};
  return { muted: Array.isArray(row.muted) ? row.muted.map(String) : [], email: row.email === true, emailedAt: String(row.emailedAt || ''), reportLang: row.reportLang === 'ar' ? 'ar' : 'en' };
}

/** The checked fields of an own calendar entry. */
export function entryInput(body: Row): Row {
  const title = clean(body.title, 160) || refuse('Enter a title.');
  const kind = clean(body.kind, 40);
  if (!OWN_KINDS.includes(kind)) refuse('Choose a kind from the list.');
  const from = dateField(body.from, 'first day', true);
  const to = dateField(body.to, 'last day', false) || from;
  if (to < from) refuse('The last day is before the first day.');
  if (Date.parse(to) - Date.parse(from) > 92 * 86400000) refuse('An entry can be up to 3 months long.');
  const time = (value: unknown, label: string) => { const typed = clean(value, 10); return !typed ? '' : clock(typed) || refuse(`Enter the ${label} like 09:30.`); };
  const [start, end] = [time(body.start, 'start'), time(body.end, 'end')];
  if (!start !== !end) refuse('Enter both a start and an end time, or none for the whole day.');
  if (start && end <= start) refuse('The end time must be after the start time.');
  return { title, kind, from, to, start, end, place: clean(body.place, 160), people: clean(body.people, 300), notes: clean(body.notes, 1000) };
}
