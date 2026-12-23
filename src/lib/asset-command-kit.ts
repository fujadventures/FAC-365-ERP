import { randomUUID } from 'node:crypto';
import { queryAll, queryById } from '@/lib/db';
import { isGone, MANAGER, num, text, type Row } from '@/lib/asset-rules';
import { findAsset, logAsset, type AssetCommand } from '@/lib/asset-server';
import { amountField, unpack } from '@/lib/marketing-server';
import { clean, dateField, refuse, type CommandResult } from '@/lib/project-records';

/* The small tools every Assets handler uses to read a form and to answer. */

export type Handler = (cmd: AssetCommand) => CommandResult;
export const done = (target: string, details: string, stamps: string[], body: Row = {}): CommandResult => ({ target, details, stamps, body: { id: target, ...body } });
export const unknown = () => refuse('Unknown action.');
export const newId = (prefix: string) => `${prefix}-${randomUUID()}`;
export const idOf = (cmd: AssetCommand) => clean(cmd.body.id, 140) || refuse('Select a record.');
export const reasonOf = (cmd: AssetCommand) => clean(cmd.body.reason, 1000) || refuse('Enter the reason.');
export const yes = (value: unknown) => value === true || /^(yes|true|1)/i.test(String(value ?? ''));
export const oneOf = (value: unknown, options: string[], label: string) => { const word = clean(value, 120); return options.includes(word) ? word : refuse(`Choose the ${label}.`); };
export const countField = (value: unknown, label: string, { optional = false, min = 1, max = 1e6 } = {}) => {
  const n = amountField(value, label, { optional, max });
  return (optional && !n) || (Number.isInteger(n) && n >= min) ? n : refuse(`Enter a valid ${label}.`);
};
export const row = (cmd: AssetCommand, table: string, key: string, name: string): Row => { const found = key && queryById(cmd.db, table, key); return found && !Number(found.isDeleted || 0) ? unpack(found) : refuse(`${name} not found.`, 404); };
export const assetOf = (cmd: AssetCommand, value: unknown = cmd.body.assetId): Row => {
  const asset = findAsset(cmd.db, value) || refuse('Asset not found.', 404);
  return isGone(asset) ? refuse('This asset has left the register.', 409) : asset;
};
export const tagOf = (asset: Row) => text(asset.assetTag) || text(asset.id);
export const aed = (n: unknown) => 'AED ' + num(n).toLocaleString('en-US');
export const mustManage = (cmd: AssetCommand, what: string) => { if (!cmd.manager) refuse(`Only the ${MANAGER} can ${what}.`, 403); };
export const log = (cmd: AssetCommand, entity: string, id: string, ref: unknown, action: string, reason = '') => logAsset(cmd, { entity, id, ref, action, reason });
export const staffName = (cmd: AssetCommand, value: unknown) => {
  const name = clean(value, 160);
  if (!name || /^contractor/i.test(name)) return name;
  return queryAll(cmd.db, 'employees').some(person => text(person.name) === name) ? name : refuse('Choose a person from the list.');
};
/** A day and a time in the UAE. Both empty means now; the future is refused. */
export const momentField = (cmd: AssetCommand, date: unknown, time: unknown, label: string) => {
  if (!clean(date, 10) && !clean(time, 5)) return cmd.now;
  const clock = clean(time, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) refuse(`Enter the ${label} time.`);
  const at = Date.parse(`${dateField(date, `${label} date`) || cmd.today}T${clock}:00+04:00`);
  return at > Date.parse(cmd.now) + 60000 ? refuse(`The ${label} time is in the future.`) : new Date(at).toISOString();
};
