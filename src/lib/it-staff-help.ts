import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById } from '@/lib/db';
import { day, str, unpack, type Row } from '@/lib/dept-dash/core';
import { kbState, stampMs } from '@/lib/it-service-desk';
import { clean, refuse, type CommandResult, type ProjectCommand } from '@/lib/project-records';

/*
 * What every employee sees of IT: is a service working, and the guides written
 * for everybody. Only the name, the state and the note IT wrote for people
 * leave the department; never the owner, the supplier or the title of a change.
 */

export type ServiceState = 'Down' | 'Slow' | 'Maintenance' | 'Planned' | 'Working';
/** `since` is a moment; `from` and `to` are clock times as IT wrote them. */
export interface StaffService { id: string; name: string; state: ServiceState; note: string; since: string; from?: string; to?: string }
export interface StaffGuide { id: string; title: string; category: string; body: string; tags: string; status: string; yes: number; votes: number; voted: boolean }

const STATE: Record<string, ServiceState> = { Down: 'Down', Degraded: 'Slow', 'Under Maintenance': 'Maintenance' };
const ORDER: ServiceState[] = ['Down', 'Slow', 'Maintenance', 'Planned', 'Working'];
const DAYS = 14;
const wall = (value: unknown) => str(value).replace(' ', 'T').slice(0, 16);

export function staffServices(db: SqlJsDatabase, now: string): StaffService[] {
  // The planned times are clock times here, four hours ahead of the stamps.
  const here = (days: number) => new Date(Date.parse(now) + 4 * 3600000 + days * 86400000).toISOString().slice(0, 16);
  const work = (queryAll(db, 'it_change_requests') as Row[]).filter(row => ['Scheduled', 'Implementation'].includes(str(row.status)) && wall(row.plannedStart) && wall(row.plannedStart) <= here(DAYS) && (wall(row.plannedEnd) || wall(row.plannedStart)) >= here(0))
    .sort((a, b) => wall(a.plannedStart).localeCompare(wall(b.plannedStart)));
  return (queryAll(db, 'it_applications') as Row[])
    .filter(row => str(row.name).trim() && !['Retired', 'Planned'].includes(str(row.serviceStatus)) && (!str(row.environment) || /^prod/i.test(str(row.environment))))
    .map((row): StaffService => {
      const name = str(row.name).trim(), state = STATE[str(row.serviceStatus)] || 'Working', at = stampMs(str(row.statusAt));
      const next = state === 'Working' ? work.find(item => str(item.systems).split(',').some(part => part.trim().toLowerCase() === name.toLowerCase())) : undefined;
      if (next) return { id: str(row.id), name, state: 'Planned', note: '', since: '', from: wall(next.plannedStart), to: wall(next.plannedEnd) };
      return { id: str(row.id), name, state, note: state === 'Working' ? '' : str(row.statusNote), since: state === 'Working' || Number.isNaN(at) ? '' : new Date(at).toISOString() };
    })
    .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.name.localeCompare(b.name));
}

const items = (value: unknown): string[] => { try { const list = JSON.parse(str(value) || '[]'); return Array.isArray(list) ? list.map(String) : []; } catch { return []; } };
const forStaff = (row: Row, today: string) => kbState(row, today) === 'Published' && (!row.audience || row.audience === 'Everyone') && !!str(row.body).trim();

/** The guides for everybody, the most helpful first. */
export function staffGuides(db: SqlJsDatabase, username: string, today: string): StaffGuide[] {
  return unpack(queryAll(db, 'it_kb_articles') as Row[]).filter(row => forStaff(row, today))
    .sort((a, b) => Number(b.helpful || 0) - Number(a.helpful || 0) || day(b.updatedDate).localeCompare(day(a.updatedDate)))
    .map(row => ({ id: str(row.id), title: str(row.title), category: str(row.category), body: str(row.body), tags: str(row.tags), status: 'Published', yes: Number(row.helpful || 0), votes: Number(row.helpful || 0) + Number(row.notHelpful || 0), voted: items(row.voters).includes(username) }));
}

/** An employee opened a guide, or says whether it solved the problem. One answer for each person and guide. */
export function guideCommand(cmd: ProjectCommand, today: string): CommandResult {
  if (!['open', 'vote'].includes(cmd.action)) refuse('Unknown action.');
  const id = clean(cmd.body.id, 140), row = queryById(cmd.db, 'it_kb_articles', id) as Row | null;
  if (!row || !forStaff(row, today)) return refuse('This guide is no longer there.', 404);
  const result = (details: string): CommandResult => ({ target: id, details: `${str(row.title)} · ${details}`, stamps: ['it_kb_articles'], body: { id } });
  if (cmd.action === 'open') {
    cmd.db.run('UPDATE it_kb_articles SET views = COALESCE(views, 0) + 1, viewLog = ? WHERE id = ?', [JSON.stringify([...items(row.viewLog), cmd.now].slice(-500)), id]);
    return result('guide opened');
  }
  const voters = items(row.voters);
  if (voters.includes(cmd.username)) refuse('You already answered for this guide.', 409);
  const field = cmd.body.solved === true ? 'helpful' : 'notHelpful';
  cmd.db.run(`UPDATE it_kb_articles SET ${field} = COALESCE(${field}, 0) + 1, voters = ? WHERE id = ?`, [JSON.stringify([...voters, cmd.username]), id]);
  return result(field === 'helpful' ? 'the guide solved it' : 'the guide did not solve it');
}
