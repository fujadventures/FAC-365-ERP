import { randomUUID } from 'node:crypto';
import { queryById } from '@/lib/db';
import { isSystemAdministrator } from '@/lib/access-policy';
import { amountField, refuseOwnDecision, unpack } from '@/lib/marketing-server';
import { clean, dateField, isActor, refuse, type CommandResult, type Row } from '@/lib/project-records';
import { FINANCE, GM, listOf, num, OWNER, STRATEGY, text, WAITING } from '@/lib/strategy-rules';
import { alertPeople, alertSeat, chainFor, isGm, saveStRecord, stRecords, type StrategyCommand } from '@/lib/strategy-server';

/* Small helpers every Strategy handler uses. */

export type Handler = (cmd: StrategyCommand) => CommandResult;
export const done = (target: string, details: string, stamps: string[] = [], body: Row = {}): CommandResult => ({ target, details, stamps, body: { id: target, ...body } });
export const DECIDE = ['approve', 'return', 'reject'];
export const aed = (n: unknown) => 'AED ' + num(n).toLocaleString('en-US');
export const newId = (prefix: string) => `${prefix}-${randomUUID()}`;
export const idOf = (cmd: StrategyCommand) => clean(cmd.body.id, 180) || refuse('Select a record.');
export const reasonOf = (cmd: StrategyCommand) => clean(cmd.body.reason, 1000) || refuse('Enter the reason.');
export const unknown = () => refuse('Unknown action.');
export const yes = (value: unknown) => value === true || /^(yes|true|1)$/i.test(String(value ?? ''));
export const mustStaff = (cmd: StrategyCommand) => { if (!cmd.staff) refuse('Only the Strategy office can do this.', 403); };
/** The office, or one of the named people. */
export const mustOwn = (cmd: StrategyCommand, ...people: unknown[]) => { if (!cmd.staff && !people.some(who => text(who) && isActor(cmd, who))) refuse('Only its owner or the Strategy office can do this.', 403); };
export const personField = (cmd: StrategyCommand, value: unknown, label: string) => {
  const name = clean(value, 180) || refuse(`Choose the ${label}.`);
  return cmd.accounts.find(user => user.name === name || user.username === name)?.name || refuse(`Choose the ${label} from the list, so the ERP can tell them.`);
};
export const countField = (value: unknown, label: string, { optional = false, min = 1, max = 1e6 } = {}) => {
  const n = amountField(value, label, { optional, max });
  return (optional && !text(value)) || (Number.isInteger(n) && n >= min) ? n : refuse(`Enter a valid ${label}.`);
};
export const futureDay = (cmd: StrategyCommand, value: unknown, label: string) => { const at = dateField(value, label, true); return at < cmd.today ? refuse(`The ${label} has passed.`) : at; };
export const row = (cmd: StrategyCommand, table: string, key: string, name: string): Row => {
  const found = queryById(cmd.db, table, key);
  return found && !found.isDeleted ? unpack(found) : refuse(`${name} not found.`, 404);
};
export const record = (cmd: StrategyCommand, kind: string, key: string, name: string): Row => stRecords(cmd.db, kind).find(item => item.id === key) || refuse(`${name} not found.`, 404);
export const removeRecord = (cmd: StrategyCommand, key: string) => { cmd.db.run('DELETE FROM strategy_records WHERE id = ?', [key]); cmd.db.run('DELETE FROM strategy_files WHERE recordId = ?', [key]); };
export const removeRow = (cmd: StrategyCommand, table: 'strategy_goals' | 'strategy_initiatives' | 'risks' | 'biz_processes' | 'strategy_kpis', key: string) => { cmd.db.run(`DELETE FROM ${table} WHERE id = ?`, [key]); cmd.db.run('DELETE FROM strategy_files WHERE recordId = ?', [key]); };
const seatText = (seat: string) => seat === FINANCE ? 'Finance' : seat === STRATEGY ? 'the Strategy review' : seat === OWNER ? 'its owner' : `the ${seat}`;

/* ── Approval ──────────────────────────────────────────────────────────── */

export interface Case { what: string; title: string; amount?: number; owner?: unknown }
/** Sends a record to the first seat of its chain. The sender's own seats are left out. */
export function startChain(cmd: StrategyCommand, seats: string[], about: Case, save: (patch: Row) => void): string {
  const real = seats.filter(seat => seat !== OWNER);
  const chain = [...(seats.includes(OWNER) && !isActor(cmd, about.owner) ? [OWNER] : []), ...(real.length ? chainFor(cmd.accounts, real, cmd.username) : [])];
  save({ status: WAITING, chain, waitingFor: chain[0], waitingSince: cmd.now, signed: [], gmSigned: false, sentBy: cmd.username, sentAt: cmd.now, returnReason: '' });
  alertSeat(cmd, chain[0], `${about.what} waiting for you`, [about.title, about.amount ? aed(about.amount) : ''].filter(Boolean).join(', '), about.owner);
  return `Sent to ${seatText(chain[0])}`;
}
/** One step of the chain. `finish` runs after the last approval, a return or a rejection. */
export function signStep(cmd: StrategyCommand, item: Row, about: Case, save: (patch: Row) => void, finish: (decision: string, reason: string) => void): { words: string; message?: string } {
  if (item.status !== WAITING) refuse('This is no longer waiting for a decision.', 409);
  const seat = text(item.waitingFor);
  const admin = isSystemAdministrator(cmd.user);
  if (seat === OWNER ? !admin && !isActor(cmd, about.owner) : !cmd.seats.includes(seat)) refuse(`This waits for ${seatText(seat)}.`, 403);
  refuseOwnDecision(cmd, [item.sentBy]);
  const signed = listOf(item.signed);
  if (cmd.action === 'approve' && signed.includes(cmd.username) && !admin && seat !== OWNER) refuse('You already approved an earlier step. Another approver must decide this one.', 403);
  const decision = cmd.action === 'approve' ? 'Approved' : cmd.action === 'return' ? 'Returned' : 'Rejected';
  const reason = decision === 'Approved' ? clean(cmd.body.reason, 1000) : reasonOf(cmd);
  saveStRecord(cmd.db, 'decision', newId('SDEC'), { refId: item.key || item.id, type: about.what, title: about.title, amount: about.amount || 0, requester: item.sentBy, stage: seat, decision, actor: cmd.actorName, reason, since: item.waitingSince || '', date: cmd.now }, cmd.now);
  const chain = listOf(item.chain);
  // The General Manager who signs in the office's place has also given the last signature.
  const gmSigned = item.gmSigned === true || (isGm(cmd.user) && seat !== OWNER);
  const next = decision === 'Approved' ? chain.slice(chain.indexOf(seat) + 1).filter(step => !(step === GM && gmSigned))[0] : '';
  const words = `${seat}: ${decision}${reason ? `: ${reason}` : ''}`;
  if (next) {
    save({ waitingFor: next, waitingSince: cmd.now, signed: [...signed, cmd.username], gmSigned });
    alertSeat(cmd, next, `${about.what} waiting for you`, [about.title, about.amount ? aed(about.amount) : ''].filter(Boolean).join(', '), about.owner);
    return { words, message: `Approved. Next is ${seatText(next)}.` };
  }
  save({ waitingFor: '', signed: [...signed, cmd.username], decidedAt: cmd.now, returnReason: decision === 'Approved' ? '' : reason });
  finish(decision, reason);
  alertPeople(cmd, [item.sentBy, about.owner], `${about.what} ${decision.toLowerCase()}`, [about.title, reason].filter(Boolean).join(': '));
  return { words };
}
