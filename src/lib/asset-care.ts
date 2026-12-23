import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '@/lib/db';
import { averageCost, tripOpen } from '@/lib/asset-care-rules';
import { aed, newId, tagOf } from '@/lib/asset-command-kit';
import { holderPerson, knownNames } from '@/lib/asset-holders';
import { list, meterNow, meterOf, num, text, type Row, type UsedPart } from '@/lib/asset-rules';
import { alertTeam, alertUsers, assetRecords, changeAsset, logAsset, nextAssetRef, saveAssetFiles, saveAssetRecord, type AssetCommand } from '@/lib/asset-server';
import { amountField } from '@/lib/marketing-server';
import { clean, putRow, refuse } from '@/lib/project-records';

/* What several Assets registers do together: km readings, stock movements, damage records. */

export const vehicleLog = (db: SqlJsDatabase) => assetRecords(db, 'vehicle-log');
export const openTripOf = (db: SqlJsDatabase, assetId: unknown) => tripOpen(vehicleLog(db), assetId);

/** The word in the field history of a reading that came from the vehicle log; the pages show the log itself instead. */
export const LOG_READING = 'Vehicle log';
export function saveReading(cmd: AssetCommand, asset: Row, typed: unknown, note = '', action = 'Meter reading'): number {
  const unit = meterOf(asset);
  const value = amountField(typed, 'reading', { max: 1e8 });
  if (value < meterNow(asset)) refuse(`The reading cannot be below the last one (${meterNow(asset).toLocaleString('en-US')} ${unit}).`);
  if (action === LOG_READING && value === meterNow(asset)) return value;
  writeReading(cmd, asset, value, action === LOG_READING ? LOG_READING : note, action);
  return value;
}
const UNDONE = 'A wrong entry was cancelled';
/**
 * A cancelled line of the vehicle log gives up the reading it made. The highest
 * other one stays: the one before it, another line, or one typed on the asset.
 * This is the only way a reading goes down.
 */
export function undoReading(cmd: AssetCommand, asset: Row, entry: Row) {
  const set = num(entry.endKm) || num(entry.startKm) || num(entry.km);
  if (!set || set !== meterNow(asset)) return;
  const others = vehicleLog(cmd.db).filter(line => line.assetId === asset.id && line.id !== entry.id && line.status !== 'Cancelled').flatMap(line => [num(line.startKm), num(line.endKm), num(line.km)]);
  const typed = queryAll(cmd.db, 'asset_meter_readings').filter(row => row.assetId === asset.id && ![LOG_READING, UNDONE].includes(text(row.notes))).map(row => num(row.value));
  const value = Math.max(num(entry.before), ...others, ...typed);
  if (value < set) writeReading(cmd, asset, value, UNDONE, 'Reading corrected');
}
function writeReading(cmd: AssetCommand, asset: Row, value: number, note: string, action: string) {
  const unit = meterOf(asset);
  putRow(cmd.db, 'asset_meter_readings', { id: newId('MTR'), assetId: asset.id, type: unit, value, date: cmd.now, byPerson: cmd.actorName, notes: note });
  changeAsset(cmd, asset, { meterValue: value, meterType: unit }, action, `${value.toLocaleString('en-US')} ${unit}`);
}

/* ── Spare parts ───────────────────────────────────────────────────────── */

export const partOf = (cmd: AssetCommand, id: unknown): Row => assetRecords(cmd.db, 'part').find(part => part.id === clean(id, 140)) || refuse('Part not found.', 404);
export const qtyField = (value: unknown) => amountField(value, 'quantity', { max: 1e6 }) || refuse('Enter the quantity.');
const round = (n: number) => Math.round(n * 100) / 100;

interface Move { type: 'In' | 'Used' | 'Back' | 'Count'; qty: number; price?: number; note?: string; job?: Row }
/** One line in the stock book, with what is left after it. */
export function movePart(cmd: AssetCommand, part: Row, { type, qty, price, note = '', job }: Move): string {
  const before = num(part.qty);
  const after = round(before + qty);
  if (after < 0) refuse(`Only ${before} ${text(part.unit).toLowerCase()} of ${text(part.name)} in stock.`, 409);
  const id = newId('move');
  const cost = price ?? num(part.cost);
  saveAssetRecord(cmd.db, 'part-move', id, { partId: part.id, type, qty, after, cost, note, at: cmd.now, by: cmd.actorName, ...(job ? { jobId: job.id, jobRef: text(job.ref) || text(job.woNo), assetName: job.assetName } : {}) }, cmd.now);
  const patch = { qty: after, ...(qty > 0 ? { upAt: cmd.now } : {}), ...(qty > 0 && type !== 'Count' ? { cost: averageCost(before, num(part.cost), qty, cost) } : {}) };
  saveAssetRecord(cmd.db, 'part', text(part.id), patch, cmd.now);
  Object.assign(part, patch);
  return id;
}
export function usePart(cmd: AssetCommand, job: Row): { used: UsedPart[]; words: string } {
  const part = partOf(cmd, cmd.body.partId);
  if (part.status === 'Stopped') refuse('This part is no longer kept.', 409);
  const qty = qtyField(cmd.body.qty);
  const cost = num(part.cost);
  const moveId = movePart(cmd, part, { type: 'Used', qty: -qty, job });
  return { used: [...list<UsedPart>(job.partsUsed), { moveId, partId: text(part.id), name: text(part.name), unit: text(part.unit), qty, cost }], words: `${qty} × ${text(part.name)} · ${aed(round(qty * cost))}` };
}
/** Goes back at the price it left with, so the job and the stock agree. */
export function putBackPart(cmd: AssetCommand, job: Row): { used: UsedPart[]; words: string } {
  const used = list<UsedPart>(job.partsUsed);
  const line = used.find(one => one.moveId === clean(cmd.body.moveId, 140)) || refuse('This part is not on the job.', 404);
  const qty = qtyField(cmd.body.qty);
  if (qty > line.qty) refuse(`Only ${line.qty} went to this job.`, 409);
  movePart(cmd, partOf(cmd, line.partId), { type: 'Back', qty, price: line.cost, job });
  return { used: used.map(one => one === line ? { ...one, qty: round(one.qty - qty) } : one).filter(one => one.qty > 0), words: `${qty} × ${line.name}` };
}

/* ── Damage records ────────────────────────────────────────────────────── */

export const damages = (db: SqlJsDatabase) => assetRecords(db, 'damage');
interface NewDamage { asset: Row; kind: string; what: string; person?: string; on?: string; job?: Row | null; extra?: Row; files?: unknown }
export function openDamage(cmd: AssetCommand, { asset, kind, what, person: name = '', on = cmd.today, job, extra, files }: NewDamage): Row {
  // The register may know the person by an Arabic name; the employee is written when that is known.
  const person = holderPerson(knownNames(cmd.db), name)?.name || name;
  const id = newId('damage');
  const ref = nextAssetRef(cmd.db, damages(cmd.db).map(item => item.ref), 'DM-');
  const value: Row = { ref, assetId: asset.id, assetName: asset.name, tag: tagOf(asset), kind, what: what.slice(0, 1000), person, on, jobId: job?.id || '', status: 'Open', cost: 0, by: cmd.actorName, ...extra };
  saveAssetRecord(cmd.db, 'damage', id, value, cmd.now);
  saveAssetFiles(cmd, files, id);
  logAsset(cmd, { entity: 'damage', id, ref, action: `${kind} recorded`, reason: `${text(asset.name)}${person ? ` · ${person}` : ''}` });
  alertTeam(cmd, `${kind} recorded`, `${ref} · ${text(asset.name)} (${tagOf(asset)})${person ? ` · ${person}` : ''}`);
  if (person) alertUsers(cmd, [person], 'A damage record has your name', `${ref} · ${text(asset.name)} · ${on}. Tell the Assets team if something is not right.`);
  return { id, ...value };
}
