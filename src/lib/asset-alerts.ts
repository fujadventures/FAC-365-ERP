import { normalizeAccess } from '@/lib/access-policy';
import { queryAll } from '@/lib/db';
import { coverType, COVER_TYPES, daysFrom, expiryStage, isGone, isLost, jobLate, plusDays, safetyWarnings, text, type Row } from '@/lib/asset-rules';
import { partToBuy } from '@/lib/asset-care-rules';
import { assetsHeldBy, leaversOf } from '@/lib/asset-holders';
import { alertUsers, assetRecords, coverRows, jobRows, managersOf, saveAssetRecord, teamAndManagers, type AssetCommand } from '@/lib/asset-server';
import { tableRows } from '@/lib/marketing-server';

/*
 * What the team must hear about before it is too late: a cover that ends, a
 * safety item near its limit, a late job, and somebody who leaves with assets.
 * The keys already told are kept, so nothing is said twice; a renewal has a new
 * end date, so it is watched again.
 */

export interface Notice { key: string; to: string; title: string; line: string }
const MANAGERS = '*managers';
const TEAM = '*team';
const tag = (asset: Row) => text(asset.assetTag) || text(asset.id);

/** Everything worth telling today, also what was told before. */
export function noticesOf({ today, assets, covers, jobs, leavers, log = [], drivers = [], parts = [] }: { today: string; assets: Row[]; covers: Row[]; jobs: Row[]; leavers: { empId: string; name: string; count: number }[]; log?: Row[]; drivers?: Row[]; parts?: Row[] }): Notice[] {
  const byId = new Map(assets.map(asset => [text(asset.id), asset]));
  const left = (end: string) => { const days = daysFrom(today, end); return days < 0 ? `ended ${end}` : days ? `ends ${end}, ${days} day${days === 1 ? '' : 's'} left` : `ends today`; };
  const running = covers.filter(cover => !/ended|expired|cancel/i.test(text(cover.status)));
  const ending = running.flatMap((cover): Notice[] => {
    const end = text(cover.endDate).slice(0, 10);
    const stage = expiryStage(end, today);
    const asset = byId.get(text(cover.assetId));
    // Something that ended long before it was typed in is history, not news.
    if (stage === null || (stage === 0 && end < plusDays(today, -30)) || (cover.assetId && (!asset || isGone(asset)))) return [];
    return [{ key: `cover:${cover.id}:${end}:${stage}`, to: TEAM, title: stage ? 'Ending soon: warranty, contract or licence' : 'Ended: warranty, contract or licence', line: `${coverType(cover)} of ${asset ? `${text(asset.name)} (${tag(asset)})` : text(cover.group) || text(cover.name)} ${left(end)}` }];
  });
  const typed = assets.filter(asset => asset.warrantyEnd && !isGone(asset) && !isLost(asset) && !covers.some(cover => cover.assetId === asset.id && coverType(cover) === COVER_TYPES[0])).flatMap((asset): Notice[] => {
    const end = text(asset.warrantyEnd).slice(0, 10);
    const stage = expiryStage(end, today);
    return stage ? [{ key: `warranty:${asset.id}:${end}:${stage}`, to: TEAM, title: 'Ending soon: warranty, contract or licence', line: `Warranty of ${text(asset.name)} (${tag(asset)}) ${left(end)}` }] : [];
  });
  const safety = assets.flatMap(asset => safetyWarnings(asset, today).map((warning): Notice => ({ key: `safety:${asset.id}:${warning.key}`, to: TEAM, title: 'Life-safety gear: act before the limit', line: `${text(asset.name)} (${tag(asset)}): ${warning.text}` })));
  const late = jobs.filter(job => jobLate(job, today)).flatMap((job): Notice[] => {
    const days = daysFrom(job.dueDate, today);
    const key = `job:${job.id}:${text(job.dueDate).slice(0, 10)}:${Math.floor((days - 1) / 7)}`;
    const line = `${text(job.ref) || text(job.woNo)} · ${text(job.title)} · ${days} day${days === 1 ? '' : 's'} late${text(job.assignedTo) ? ` · ${text(job.assignedTo)}` : ' · nobody assigned'}`;
    return [{ key, to: MANAGERS, title: 'Work orders are late', line }, ...(text(job.assignedTo) ? [{ key: `${key}:own`, to: text(job.assignedTo), title: 'Your work order is late', line }] : [])];
  });
  const week = Math.floor(Date.parse(today) / 604_800_000);
  const leaving = leavers.filter(person => person.count).map((person): Notice => ({ key: `leaver:${person.empId}:${week}`, to: TEAM, title: 'Leaving with assets', line: `${person.name} still holds ${person.count} asset${person.count === 1 ? '' : 's'}. Take them back in All Assets, Custody.` }));
  const licences = drivers.flatMap((driver): Notice[] => {
    const until = text(driver.until);
    const stage = expiryStage(until, today);
    if (stage === null || (stage === 0 && until < plusDays(today, -30))) return [];
    const key = `licence:${driver.empId}:${until}:${stage}`;
    const title = stage ? 'Driving licence ending soon' : 'Driving licence ended';
    return [{ key, to: TEAM, title, line: `${text(driver.name)} ${left(until)}` }, ...(driver.login ? [{ key: `${key}:own`, to: text(driver.login), title: `Your ${title.toLowerCase()}`, line: `It ${left(until)}. Give the new date to the Assets team` }] : [])];
  });
  const buy = parts.filter(partToBuy).map((part): Notice => ({ key: `part:${part.id}:${text(part.upAt)}`, to: TEAM, title: 'Spare parts to order', line: `${text(part.name)}: ${text(part.qty)} left, minimum ${text(part.minimum)}` }));
  const out = log.filter(entry => entry.type === 'Trip' && entry.status === 'Out' && text(entry.backBy) < today).map((trip): Notice => ({ key: `trip:${trip.id}`, to: TEAM, title: 'Vehicle not back yet', line: `${text(trip.assetName)} with ${text(trip.driver)}, back by ${text(trip.backBy)}` }));
  return [...ending, ...typed, ...safety, ...late, ...leaving, ...licences, ...buy, ...out];
}

const LEDGER = 'assets-alerts';
/** Sends what was not sent yet, one message for each subject and person. Returns how many things were new. */
export function sendNotices(cmd: AssetCommand): number {
  const { db, today } = cmd;
  const told = (assetRecords(db, 'alerts').find(row => row.id === LEDGER)?.told || {}) as Record<string, string>;
  // A driver who left is no news, and a notice goes to the login with the employee's email.
  const drivers = assetRecords(db, 'driver').flatMap((driver): Row[] => {
    const person = queryAll(db, 'employees').find(one => one.id === driver.empId);
    if (!person || /inactive/i.test(text(person.status))) return [];
    return [{ ...driver, login: cmd.accounts.find(user => !!text(person.email) && normalizeAccess(user.email) === normalizeAccess(person.email))?.username }];
  });
  const fresh = noticesOf({
    drivers, log: assetRecords(db, 'vehicle-log'), parts: assetRecords(db, 'part'),
    today, assets: tableRows(db, 'assets'), covers: coverRows(db), jobs: jobRows(db), leavers: leaversOf(db).map(person => ({ ...person, count: assetsHeldBy(db, person.empId).length })),
  }).filter(notice => !told[notice.key]);
  if (!fresh.length) return 0;
  const groups = new Map<string, Notice[]>();
  for (const notice of fresh) { const key = `${notice.to}|${notice.title}`; groups.set(key, [...(groups.get(key) || []), notice]); }
  for (const list of groups.values()) {
    const words = `${list.slice(0, 4).map(notice => notice.line).join('; ')}${list.length > 4 ? `; and ${list.length - 4} more` : ''}`;
    alertUsers(cmd, list[0].to === TEAM ? teamAndManagers(cmd) : list[0].to === MANAGERS ? managersOf(cmd.accounts).map(user => user.username) : [list[0].to], list[0].title, words);
  }
  const old = plusDays(today, -400);
  saveAssetRecord(db, 'alerts', LEDGER, { told: { ...Object.fromEntries(Object.entries(told).filter(([, day]) => day > old)), ...Object.fromEntries(fresh.map(notice => [notice.key, today])) } }, cmd.now);
  return fresh.length;
}
