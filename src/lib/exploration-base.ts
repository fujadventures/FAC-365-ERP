import { randomUUID } from 'node:crypto';
import { queryById } from '@/lib/db';
import { FINANCE, HEAD, linesOf, num, text } from '@/lib/exploration-rules';
import { alertPeople, expRecords, memberRows, saveExpRecord, type ExplorationCommand } from '@/lib/exploration-server';
import { amountField, refuseOwnDecision, tableRows, unpack } from '@/lib/marketing-server';
import { clean, dateField, isActor, refuse, type CommandResult, type Row } from '@/lib/project-records';

/* Small helpers every Exploration handler uses. */

export type Handler = (cmd: ExplorationCommand) => CommandResult;
export const done = (target: string, details: string, stamps: string[] = [], body: Row = {}): CommandResult => ({ target, details, stamps, body: { id: target, ...body } });
export const DECIDE = ['approve', 'return', 'reject'];
export const aed = (n: unknown) => 'AED ' + num(n).toLocaleString('en-US');
export const newId = (prefix: string) => `${prefix}-${randomUUID()}`;
export const idOf = (cmd: ExplorationCommand) => clean(cmd.body.id, 140) || refuse('Select a record.');
export const reasonOf = (cmd: ExplorationCommand) => clean(cmd.body.reason, 1000) || refuse('Enter the reason.');
export const unknown = () => refuse('Unknown action.');
export const yes = (value: unknown) => value === true || /^(yes|true|1)$/i.test(String(value ?? ''));
export const isHead = (cmd: ExplorationCommand) => cmd.seats.includes(HEAD);
export const mustStaff = (cmd: ExplorationCommand) => { if (!cmd.staff) refuse('Exploration access is required.', 403); };
export const mustHead = (cmd: ExplorationCommand, what: string) => { if (!isHead(cmd)) refuse(`Only the ${HEAD} can ${what}.`, 403); };
export const mayChange = (cmd: ExplorationCommand, item: Row, ...people: unknown[]) => {
  if (!isHead(cmd) && ![item.createdBy, ...people].some(who => isActor(cmd, who))) refuse(`Only its owner or the ${HEAD} can change this.`, 403);
};
export const words = (value: unknown) => text(value).split(',').map(item => item.trim()).filter(Boolean);

export const countField = (value: unknown, label: string, { optional = false, min = 1, max = 1e6 } = {}) => {
  const n = amountField(value, label, { optional, max });
  return (optional && !text(value)) || (Number.isInteger(n) && n >= min) ? n : refuse(`Enter a valid ${label}.`);
};
/** A Dubai day and time as a moment, not later than now. Without both it is now. */
export const momentField = (cmd: ExplorationCommand, date: unknown, time: unknown, label: string) => {
  const clock = clean(time, 5);
  if (!clean(date, 10) && !clock) return cmd.now;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) refuse(`Enter the ${label} as HH:MM, for example 07:30.`);
  const at = Date.parse(`${dateField(date, 'day') || cmd.today}T${clock}:00+04:00`);
  return at > Date.parse(cmd.now) + 60000 ? refuse(`The ${label} is in the future.`) : new Date(Math.min(at, Date.parse(cmd.now))).toISOString();
};
export const row = (cmd: ExplorationCommand, table: string, key: string, name: string): Row => {
  const found = queryById(cmd.db, table, key);
  return found ? unpack(found) : refuse(`${name} not found.`, 404);
};
export const record = (cmd: ExplorationCommand, kind: string, key: string, name: string): Row => expRecords(cmd.db, kind).find(item => item.id === key) || refuse(`${name} not found.`, 404);
export const siteOf = (cmd: ExplorationCommand, value: unknown = cmd.body.siteId) => row(cmd, 'exploration_sites', clean(value, 140) || refuse('Choose the route.'), 'Route');
export const missionOf = (cmd: ExplorationCommand, value: unknown = cmd.body.missionId) => row(cmd, 'exploration_missions', clean(value, 140) || refuse('Choose the mission.'), 'Mission');
export const members = (cmd: ExplorationCommand) => memberRows(cmd.db, cmd.today);
export const missionsNow = (cmd: ExplorationCommand) => tableRows(cmd.db, 'exploration_missions');
export const lines = linesOf;
export const removeFiles = (cmd: ExplorationCommand, key: string) => cmd.db.run('DELETE FROM exploration_files WHERE recordId = ?', [key]);
export const removeRecord = (cmd: ExplorationCommand, key: string) => { cmd.db.run('DELETE FROM exploration_records WHERE id = ?', [key]); removeFiles(cmd, key); };

/** Checks that this account may decide, keeps the decision, and tells the person who asked. */
export function decide(cmd: ExplorationCommand, seat: string, item: Row, type: string, title: string, owners: unknown[], { quiet = false, amount = num(item.amount) } = {}): { decision: string; reason: string; text: string } {
  if (!cmd.seats.includes(seat)) refuse(`This waits for ${seat === FINANCE ? 'Finance' : `the ${seat}`}.`, 403);
  refuseOwnDecision(cmd, owners);
  const decision = cmd.action === 'approve' ? 'Approved' : cmd.action === 'return' ? 'Returned' : 'Rejected';
  const reason = decision === 'Approved' ? clean(cmd.body.reason, 1000) : reasonOf(cmd);
  saveExpRecord(cmd.db, 'decision', newId('XDEC'), { refId: item.id, type, title, amount, requester: owners.find(Boolean) || '', stage: seat, decision, actor: cmd.actorName, reason, since: item.waitingSince || item.createdAt || '', date: cmd.now }, cmd.now);
  if (!quiet) alertPeople(cmd, owners, `${type} ${decision.toLowerCase()}`, [title, reason].filter(Boolean).join(': '));
  return { decision, reason, text: `${decision}${reason ? `: ${reason}` : ''}` };
}
