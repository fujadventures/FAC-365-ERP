import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '@/lib/db';
import { holderOf, isGone, text, type Row } from '@/lib/asset-rules';
import { sameName } from '@/lib/hr-profile-rules';

/*
 * Who holds what. The imported register writes its holders in Arabic and the
 * employees are written in English, so a name counts as a person when it is the
 * employee's name, the Arabic name HR keeps in the profile, or a name the
 * Assets team linked by hand (one person may be written in two ways).
 */

const parse = (value: unknown): Row => { try { const found = JSON.parse(text(value) || '{}'); return found && typeof found === 'object' ? found : {}; } catch { return {}; } };
const rowsOf = (db: SqlJsDatabase, table: string, sql: string): unknown[][] =>
  db.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [table])[0] ? db.exec(sql)[0]?.values || [] : [];

export const isArabic = (value: unknown) => /[\u0600-\u06FF]/.test(text(value));
/** The register's names that the Assets team linked to an employee. */
export const holderLinks = (db: SqlJsDatabase): { name: string; empId: string }[] =>
  rowsOf(db, 'asset_records', "SELECT data FROM asset_records WHERE kind = 'holder-link'").map(([data]) => parse(data)).filter(link => text(link.empId)).map(link => ({ name: text(link.name), empId: text(link.empId) }));

export interface Known { id: string; name: string; names: string[] }
/** Every employee with all the names the register may use for them. */
export function knownNames(db: SqlJsDatabase): Known[] {
  const profiles = new Map(rowsOf(db, 'hr_employee_profiles', 'SELECT empId, data FROM hr_employee_profiles').map(([id, data]) => [String(id), text(parse(data).nameAr)]));
  const links = holderLinks(db);
  return queryAll(db, 'employees').map(row => {
    const id = text(row.id);
    return { id, name: text(row.name), names: [text(row.name), profiles.get(id) || '', ...links.filter(link => link.empId === id).map(link => link.name)].filter(Boolean) };
  });
}
export const holds = (asset: Row, person: Known) => [asset.custodian, asset.assignedTo, asset.assignedEmp].some(value => person.names.some(name => sameName(name, value)) || (!!text(value) && text(value) === person.id));
export const holderPerson = (people: Known[], name: unknown) => people.find(person => person.names.some(one => sameName(one, name)));

/** The live assets in one person's name. */
export function assetsHeldBy(db: SqlJsDatabase, empId: string): Row[] {
  const person = knownNames(db).find(row => row.id === empId);
  return person ? queryAll(db, 'assets').filter(asset => !Number(asset.isDeleted || 0) && !isGone(asset) && holds(asset, person)) : [];
}
/** Why HR cannot say yet that this person returned everything, or ''. */
export function returnBlock(db: SqlJsDatabase, empId: string): string {
  const held = assetsHeldBy(db, empId);
  if (held.length) {
    const names = held.slice(0, 5).map(asset => `${text(asset.name) || 'Asset'} (${text(asset.assetTag) || text(asset.id)})`).join(', ');
    return `Assets are still assigned to this employee: ${names}${held.length > 5 ? ` and ${held.length - 5} more` : ''}. Return or reassign them in Asset Management first.`;
  }
  const people = knownNames(db);
  if (people.find(row => row.id === empId)?.names.some(isArabic)) return '';
  const unknown = queryAll(db, 'assets').some(asset => { const name = holderOf(asset); return !isGone(asset) && isArabic(name) && !holderPerson(people, name); });
  return unknown ? 'The asset register writes its holders in Arabic and this employee has no Arabic name. Add it in the employee profile first, or assets in their name could be missed.' : '';
}

export interface Leaver { empId: string; name: string; why: string }
/** People who are leaving: an approved resignation, or no longer active. A resignation that still waits for the manager is private. */
export function leaversOf(db: SqlJsDatabase): Leaver[] {
  const resigned = new Set(rowsOf(db, 'hr_service_requests', "SELECT empId FROM hr_service_requests WHERE type = 'Resignation' AND status IN ('Manager Approved', 'HR Processing', 'Completed')").map(([id]) => String(id)));
  return queryAll(db, 'employees').flatMap(row => {
    const gone = /inactive|\bleft\b|terminated|resigned/i.test(text(row.status));
    return gone || resigned.has(text(row.id)) ? [{ empId: text(row.id), name: text(row.name), why: gone ? 'No longer active' : 'Resignation approved' }] : [];
  });
}
