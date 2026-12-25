import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { bumpDataStamp } from '@/app/api/sync/store';
import { writeAudit } from '@/lib/audit-store';
import { readBackupMail, sender, type BackupMail } from '@/lib/backup-mail';
import { getDb, saveDb } from '@/lib/db';
import { caseKey, KINDS, MONTH_REPORT, OUTAGE, periodFor, type PlanKpi } from '@/lib/it-plan-rules';
import { closedMonths, planKpis, refsOf } from '@/lib/it-plan-server';
import { isItStaff } from '@/lib/it-workflow';
import { dubaiToday, parseData, sqlRows } from '@/lib/marketing-server';
import { clean, dateField, isManager, projectCommand, ProjectRecordError, projectRead, putRow, refuse, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';
import { chip, gap, para, table, title, WordFile } from '@/lib/word-file';
import { coverage, Zabbix, ZabbixError, zabbixUrl, type SystemMonth, type Watch, type ZOutage } from '@/lib/zabbix';

/*
 * Results of the operational plan that arrive by themselves: outages and the
 * monthly monitoring report from Zabbix, backup results from the Veeam emails
 * in a folder. Both only add entries. A cancelled entry stays cancelled, an entry
 * somebody changed keeps the change, and a month in a sent report is not touched.
 */

const text = (value: unknown) => value === null || value === undefined ? '' : String(value).trim();
export const WATCHED = ['network', 'servers', 'website', 'field'] as const;
/** Below this share of watched hours a report would claim more than Zabbix knows. */
export const ENOUGH = 0.99;
const HOUR = 3600;

/* ── The connections ───────────────────────────────────────────────────── */

interface ZabbixLink { url: string; since: string; watch: Record<string, Watch[]>; version?: string }
interface MailLink { folder: string; from: string }
const link = (db: SqlJsDatabase, id: 'zabbix' | 'backup') => sqlRows(db, 'SELECT id, data, secret, state FROM it_plan_links').find(row => row.id === id);
const zabbixLink = (db: SqlJsDatabase) => { const row = link(db, 'zabbix'); return row ? { ...{ url: '', since: '', watch: {} }, ...parseData(row.data) } as unknown as ZabbixLink : null; };
const mailLink = (db: SqlJsDatabase) => { const row = link(db, 'backup'); return row ? parseData(row.data) as unknown as MailLink : null; };

const key = () => createHash('sha256').update(`it-plan-links:${process.env.TOKEN_SECRET || refuse('TOKEN_SECRET is not set on the server, so the token cannot be kept safely.', 500)}`).digest();
function lock(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(part => part.toString('base64')).join('.');
}
function unlock(value: string): string {
  try {
    const [iv, tag, body] = value.split('.').map(part => Buffer.from(part, 'base64'));
    const open = createDecipheriv('aes-256-gcm', key(), iv);
    open.setAuthTag(tag);
    return Buffer.concat([open.update(body), open.final()]).toString('utf8');
  } catch { throw new ZabbixError('The saved token cannot be read any more. Enter it again.'); }
}
const client = (db: SqlJsDatabase) => { const row = link(db, 'zabbix'); const saved = zabbixLink(db); return row && saved?.url ? new Zabbix(saved.url, unlock(text(row.secret))) : null; };
function putLink(cmd: ProjectCommand, id: string, data: object, secret?: string) {
  const old = sqlRows(cmd.db, 'SELECT id, secret, state FROM it_plan_links').find(row => row.id === id);
  cmd.db.run('INSERT OR REPLACE INTO it_plan_links (id, data, secret, state, updatedAt, updatedBy) VALUES (?,?,?,?,?,?)', [id, JSON.stringify(data), secret ?? text(old?.secret), text(old?.state) || '{}', cmd.now, cmd.actorName]);
}

/* ── Reading Zabbix and the folder ─────────────────────────────────────── */

const clockOf = (day: string) => Date.parse(`${day}T00:00:00+04:00`) / 1000;
/** Dubai wall time, to the minute. An outage never gets shorter by rounding. */
const stamp = (clock: number, up = false) => new Date(((up ? Math.ceil(clock / 60) : Math.floor(clock / 60)) * 60 + 4 * HOUR) * 1000).toISOString().slice(0, 16);

interface Month { kind: string; period: { key: string; from: string; to: string }; systems: SystemMonth[]; outages: ZOutage[] }
interface Facts {
  zabbix?: { version: string; outages: Record<string, ZOutage[]>; months: Month[] }; zabbixError?: string;
  mails?: { mail: BackupMail; hash: string; name: string; bytes: Uint8Array }[]; unread?: number; mailError?: string;
}
const allRecords = (db: SqlJsDatabase, kpi: PlanKpi) => sqlRows(db, 'SELECT id, kpiId, ref, period, data, proofId, voidedAt FROM it_plan_records').filter(row => row.kpiId === kpi.id).map(row => ({ id: text(row.id), ref: text(row.ref), period: text(row.period), proofId: text(row.proofId) || text(row.id), voided: !!row.voidedAt, data: parseData(row.data) }));
const kpisOf = (db: SqlJsDatabase, kind: string) => planKpis(db).filter(kpi => kpi.kind === kind);

/** Finished periods that still need their monitoring report. */
function owed(db: SqlJsDatabase, kpi: PlanKpi, since: string, now: number) {
  const have = new Set(allRecords(db, kpi).filter(row => row.data.entry === MONTH_REPORT && (!row.voided || row.data.auto)).map(row => row.period));
  const closed = closedMonths(db);
  const periods = new Map(Array.from({ length: 12 }, (_, i) => `${kpi.year}-${String(i + 1).padStart(2, '0')}`).map(month => periodFor(month, kpi.frequency)).map(period => [period.key, period]));
  // Zabbix writes the hourly figures of the last hour a little later.
  return [...periods.values()].filter(period => !have.has(period.key) && period.from >= since && clockOf(period.to) + 27 * HOUR <= now && !closed.has(period.to.slice(0, 7)));
}

async function readZabbix(db: SqlJsDatabase, saved: ZabbixLink, now: number): Promise<NonNullable<Facts['zabbix']>> {
  const zabbix = client(db)!;
  const version = await zabbix.open();
  const outages: Record<string, ZOutage[]> = {};
  const months: Month[] = [];
  const start = Math.max(clockOf(saved.since), now - 70 * 24 * HOUR);
  for (const kind of WATCHED) {
    const watches = saved.watch[kind] || [];
    if (!watches.length) continue;
    const ids = watches.map(watch => watch.triggerId);
    outages[kind] = await zabbix.outages(ids, start, now);
    const periods = new Map(kpisOf(db, kind).flatMap(kpi => owed(db, kpi, saved.since, now)).map(period => [period.key, period]));
    for (const period of periods.values()) {
      const [from, to] = [clockOf(period.from), clockOf(period.to) + 24 * HOUR];
      const found = await zabbix.outages(ids, from, to);
      months.push({ kind, period, outages: found, systems: coverage(watches, found, await zabbix.measured(ids, from, to), from, to) });
    }
  }
  return { version, outages, months };
}

async function readFolder(saved: MailLink): Promise<Pick<Facts, 'mails' | 'unread'>> {
  const names = (await readdir(saved.folder)).filter(name => /\.eml$/i.test(name));
  const recent = (await Promise.all(names.map(async name => ({ name, info: await stat(path.join(saved.folder, name)) })))).filter(({ info }) => info.isFile() && info.size <= 10 * 1024 * 1024 && info.mtimeMs > Date.now() - 62 * 24 * HOUR * 1000);
  const mails: NonNullable<Facts['mails']> = [];
  let unread = 0;
  for (const { name } of recent.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs).slice(0, 500)) {
    const bytes = new Uint8Array(await readFile(path.join(saved.folder, name)));
    // Only the address that sends the backup results is believed.
    const mail = sender(bytes) === saved.from ? readBackupMail(bytes) : null;
    if (mail) mails.push({ mail, name, bytes, hash: createHash('sha256').update(bytes).digest('hex').slice(0, 24) }); else unread++;
  }
  return { mails: mails.sort((a, b) => `${a.mail.date}${a.mail.start}`.localeCompare(`${b.mail.date}${b.mail.start}`)), unread };
}

async function collect(db: SqlJsDatabase, now = Date.now() / 1000): Promise<Facts> {
  const facts: Facts = {};
  const [zabbix, mail] = [zabbixLink(db), mailLink(db)];
  if (zabbix?.url && Object.values(zabbix.watch).some(list => list.length)) {
    try { facts.zabbix = await readZabbix(db, zabbix, now); } catch (cause) { facts.zabbixError = cause instanceof ZabbixError ? cause.message : 'Zabbix could not be read.'; if (!(cause instanceof ZabbixError)) console.error('[it-plan] Zabbix:', cause); }
  }
  if (mail?.folder) {
    try { Object.assign(facts, await readFolder(mail)); } catch { facts.mailError = 'The folder of the backup emails cannot be opened on the ERP computer.'; }
  }
  return facts;
}

/* ── The monitoring report, as a file ──────────────────────────────────── */

const KIND_AR: Record<string, string> = { network: 'الشبكة', servers: 'الخوادم', website: 'الموقع الإلكتروني', field: 'الأنظمة الميدانية' };
const round = (n: number) => Math.round(n * 100) / 100;
const share = (part: number, whole: number) => `${Math.floor(part / whole * 10000) / 100}%`;
function reportFile({ kind, period, systems, outages }: Month, version: string, at: string): Uint8Array {
  const name = `تقرير الرصد: ${KIND_AR[kind]}`;
  const when = (clock: number, up = false) => { const [d, t] = stamp(clock, up).split('T'); return `${d.split('-').reverse().join('/')} ${t}`; };
  const host = new Map(systems.map(({ watch }) => [watch.triggerId, watch.host]));
  const mid = (value: string | number) => ({ text: value, center: true });
  return new WordFile({ title: name, top: `${name}، ${period.key}`, foot: 'من نظام Zabbix، صفحة' }).build([
    title(name), para(`الفترة: من ${period.from.split('-').reverse().join('/')} إلى ${period.to.split('-').reverse().join('/')}`), para(`المصدر: Zabbix ${version}، قُرئ آليًا في ${when(Date.parse(at) / 1000)}`), gap(120),
    table(['النظام', 'التنبيه المعتمد', 'ساعات الفترة', 'ساعات مرصودة', 'ساعات التوقف', 'التوافر'], systems.map(item => [item.watch.host, item.watch.trigger, mid(item.hours), mid(`${item.watched} (${share(item.watched, item.hours)})`), mid(round(item.stopped)), { inner: chip(share(item.hours - item.stopped, item.hours), item.stopped ? 'A85622' : '4B471A', item.stopped ? 'F6E9E0' : 'EDEDE2') }]), [24, 28, 11, 14, 11, 12]), gap(200),
    ...(outages.length ? [table(['النظام', 'توقف في', 'عاد في', 'المدة بالساعات', 'رقم الحدث'], outages.map(item => [host.get(item.triggerId) || '', mid(when(item.from)), mid(item.to ? when(item.to, true) : 'ما زال متوقفًا'), mid(item.to ? round((item.to - item.from) / HOUR) : '—'), mid(item.eventId)]), [30, 20, 20, 15, 15])] : [para('لم يُسجل أي توقف خلال الفترة.')]),
  ]);
}

/* ── Writing ───────────────────────────────────────────────────────────── */

const ACTOR = { zabbix: 'Zabbix', backup: 'Backup email' };
/** Adds what is new. Called inside a transaction; returns one line for each change. */
export function apply(db: SqlJsDatabase, facts: Facts, now: string): string[] {
  const changes: string[] = [];
  const closed = closedMonths(db);
  const months = (from: string, to: string) => { const out: string[] = []; for (let at = from.slice(0, 7); at <= to.slice(0, 7);) { out.push(at); const [y, m] = at.split('-').map(Number); at = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; } return out; };
  const insert = (kpi: PlanKpi, ref: string, data: Row, by: string, period = '') => {
    const id = randomUUID();
    db.run('INSERT INTO it_plan_records (id, ref, kpiId, kind, period, data, proofId, createdBy, createdAt) VALUES (?,?,?,?,?,?,?,?,?)', [id, ref, kpi.id, kpi.kind, period, JSON.stringify(data), id, by, now]);
    return id;
  };
  const file = (recordId: string, name: string, bytes: Uint8Array, by: string) => db.run('INSERT INTO it_plan_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)', [randomUUID(), recordId, name, bytes.length, by, now, bytes]);
  const state = (id: 'zabbix' | 'backup', error: string | undefined, more: Row) => {
    const old = parseData(link(db, id)?.state);
    db.run('UPDATE it_plan_links SET state = ? WHERE id = ?', [JSON.stringify({ ...old, ...more, tried: now, error: error || '', ...(error ? {} : { read: now }) }), id]);
  };

  if (facts.zabbix) {
    const saved = zabbixLink(db)!;
    const waiting: string[] = [];
    let locked = 0;
    for (const kind of WATCHED) {
      const names = new Map((saved.watch[kind] || []).map(watch => [watch.triggerId, watch]));
      for (const kpi of kpisOf(db, kind)) {
        const rows = new Map(allRecords(db, kpi).map(row => [text(row.data.auto), row]));
        const next = refsOf(db, kpi);
        for (const item of facts.zabbix.outages[kind] || []) {
          const [from, to] = [stamp(item.from), item.to ? stamp(item.to, true) : ''];
          const watch = names.get(item.triggerId);
          // The plan of a year holds the outages that touch that year.
          if (!watch || from.slice(0, 4) > String(kpi.year) || (to || now).slice(0, 4) < String(kpi.year)) continue;
          const old = rows.get(`zabbix:${item.eventId}`);
          if (old && (old.voided || old.data.to || !to)) continue;
          if (months(from, to || now).some(month => closed.has(month))) { locked++; continue; }
          if (old) {
            db.run('UPDATE it_plan_records SET data = ? WHERE id = ?', [JSON.stringify({ ...old.data, to }), old.id]);
            changes.push(`${old.ref} works again at ${to.replace('T', ' ')}`);
            continue;
          }
          const ref = next();
          insert(kpi, ref, { entry: OUTAGE, what: watch.host, from, ...(to ? { to } : {}), proofRef: `Zabbix event ${item.eventId}`, auto: `zabbix:${item.eventId}` }, ACTOR.zabbix);
          changes.push(`${ref} ${watch.host} stopped at ${from.replace('T', ' ')}`);
        }
        for (const month of facts.zabbix.months.filter(item => item.kind === kind && owed(db, kpi, saved.since, Date.parse(now) / 1000).some(period => period.key === item.period.key))) {
          const thin = month.systems.filter(item => item.watched / item.hours < ENOUGH);
          if (thin.length) { waiting.push(`${KINDS[kind].label} ${month.period.key}: ${thin.map(item => `${item.watch.host} ${share(item.watched, item.hours)}`).join(', ')}`); continue; }
          const ref = next();
          const id = insert(kpi, ref, { entry: MONTH_REPORT, systems: month.systems.length, auto: `zabbix-report:${month.period.key}` }, ACTOR.zabbix, month.period.key);
          file(id, `zabbix-${kind}-${month.period.key}.docx`, reportFile(month, facts.zabbix.version, now), ACTOR.zabbix);
          changes.push(`${ref} monitoring report ${month.period.key}`);
        }
      }
    }
    state('zabbix', undefined, { version: facts.zabbix.version, waiting, locked });
  } else if (facts.zabbixError) state('zabbix', facts.zabbixError, {});

  if (facts.mails) {
    let [locked, unplaced] = [0, 0];
    for (const { mail, hash, name, bytes } of facts.mails) {
      const kpi = kpisOf(db, 'backup').find(item => String(item.year) === mail.date.slice(0, 4));
      if (!kpi) { unplaced++; continue; }
      const rows = allRecords(db, kpi);
      if (rows.some(row => Array.isArray(row.data.mails) && row.data.mails.includes(hash))) continue;
      const old = rows.find(row => !row.voided && row.data.date === mail.date && caseKey(text(row.data.system), '') === caseKey(mail.job, ''));
      // A result typed by hand stays; so does one that was cancelled for that job and day.
      if (old ? !old.data.auto : rows.some(row => row.voided && row.data.auto === `mail:${mail.date}:${mail.job}`)) continue;
      if (closed.has(mail.date.slice(0, 7))) { locked++; continue; }
      const found = mail.result === 'Success' ? '' : `${mail.result === 'Warning' ? 'Finished with a warning' : 'Failed'}: ${mail.notes || 'see the email'}`;
      const data = { result: mail.result === 'Failed' ? 'Failed' : 'Success', start: mail.start, end: mail.end, found };
      if (old) {
        // A second run on the same day: the last one counts, and both emails stay as proof.
        const later = !old.data.edited && mail.start >= text(old.data.start);
        const before = text(old.data.found);
        db.run('UPDATE it_plan_records SET data = ? WHERE id = ?', [JSON.stringify({ ...old.data, ...(later ? { ...data, found: [found, before && `Earlier run at ${text(old.data.start)}: ${before}`].filter(Boolean).join('\n') } : {}), mails: [...old.data.mails as string[], hash] }), old.id]);
        file(old.proofId, name, bytes, ACTOR.backup);
        changes.push(`${old.ref} ${mail.job} ${mail.date}: another run, ${mail.result}`);
        continue;
      }
      const ref = refsOf(db, kpi)();
      file(insert(kpi, ref, { system: mail.job, date: mail.date, ...data, auto: `mail:${mail.date}:${mail.job}`, mails: [hash] }, ACTOR.backup), name, bytes, ACTOR.backup);
      changes.push(`${ref} ${mail.job} ${mail.date}: ${mail.result}`);
    }
    const last = facts.mails.at(-1)?.mail;
    state('backup', undefined, { count: facts.mails.length, unread: facts.unread, locked, unplaced, last: last ? `${last.job}, ${last.date}: ${last.result}` : '' });
  } else if (facts.mailError) state('backup', facts.mailError, {});
  if (changes.length) putRow(db, 'it_audit_log', { id: `ITAUD-${randomUUID()}`, action: 'Plan automatic', entity: 'it_plan', entityId: 'links', user: facts.mails && !facts.zabbix ? ACTOR.backup : ACTOR.zabbix, date: now.slice(0, 16).replace('T', ' '), details: `${changes.length} changes: ${changes.join('; ')}`.slice(0, 500) });
  return changes;
}

let busy = false;
/** The hourly run. */
export async function runPlanLinks(): Promise<number> {
  if (busy) return 0;
  busy = true;
  try {
    const db = await getDb();
    if (!zabbixLink(db) && !mailLink(db)) return 0;
    const facts = await collect(db);
    let changes: string[];
    db.run('BEGIN');
    try { changes = apply(db, facts, new Date().toISOString()); db.run('COMMIT'); } catch (cause) { db.run('ROLLBACK'); throw cause; }
    if (changes.length) {
      saveDb();
      await writeAudit({ action: 'automatic', actor: 'system', module: 'it-plan', target: 'links', details: changes.join('; ').slice(0, 400) });
      bumpDataStamp('it_plan_records', 'it_audit_log');
    }
    return changes.length;
  } finally { busy = false; }
}
let started = false;
/** Inside the ERP server: three minutes after it starts, then every hour. */
export function startPlanLinks(every = HOUR * 1000) {
  if (started) return;
  started = true;
  const tick = () => runPlanLinks().catch(cause => console.error('[it-plan] automatic results failed:', cause));
  setTimeout(tick, 3 * 60 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}

/* ── The settings ──────────────────────────────────────────────────────── */

const failed = (cause: unknown) => { if (cause instanceof ZabbixError || cause instanceof ProjectRecordError) return NextResponse.json({ error: cause.message }, { status: 400 }); throw cause; };

/** The connections, never the token. `?devices` lists what Zabbix watches, `?device=<id>` the alerts of one device. */
export async function linksRead(req: NextRequest) {
  return projectRead(req, async (db, { user }) => {
    if (!isItStaff(user)) return NextResponse.json({ error: 'IT access required.' }, { status: 403 });
    const ask = req.nextUrl.searchParams;
    if (ask.has('devices') || ask.has('device')) {
      if (!isManager(user)) return NextResponse.json({ error: 'Only the IT manager can change the connections.' }, { status: 403 });
      try {
        const zabbix = client(db);
        if (!zabbix) return NextResponse.json({ error: 'Connect Zabbix first.' }, { status: 409 });
        return ask.has('devices') ? { devices: await zabbix.hosts() } : { alerts: await zabbix.triggers(text(ask.get('device')).slice(0, 20)) };
      } catch (cause) { return failed(cause); }
    }
    const [zabbix, mail] = [zabbixLink(db), mailLink(db)];
    const kinds = new Set(planKpis(db).map(kpi => kpi.kind));
    return {
      manager: isManager(user), today: dubaiToday(), kinds: WATCHED.filter(kind => kinds.has(kind)),
      zabbix: zabbix ? { url: zabbix.url.replace(/\/api_jsonrpc\.php$/, ''), since: zabbix.since, watch: zabbix.watch, state: parseData(link(db, 'zabbix')?.state) } : null,
      backup: mail ? { ...mail, state: parseData(link(db, 'backup')?.state) } : null,
    };
  });
}

function watchList(value: unknown): Record<string, Watch[]> {
  const given = (value && typeof value === 'object' ? value : {}) as Row;
  return Object.fromEntries(WATCHED.map(kind => {
    const list = (Array.isArray(given[kind]) ? given[kind] as Row[] : []).map((row): Watch => ({ hostId: clean(row?.hostId, 20), host: clean(row?.host, 200), triggerId: clean(row?.triggerId, 20), trigger: clean(row?.trigger, 400) }));
    if (list.length > 200 || list.some(row => !/^\d+$/.test(row.hostId) || !/^\d+$/.test(row.triggerId) || !row.host)) refuse('Choose the device and its alert from the lists.');
    if (new Set(list.map(row => row.hostId)).size !== list.length) refuse('Choose each device once. Two alerts of one device would count the same outage twice.');
    return [kind, list];
  }));
}

export async function linksCommand(req: NextRequest) {
  let facts: Facts = {};
  let version = '';
  return projectCommand(req, 'it-plan', (cmd): CommandResult => {
    if (!isItStaff(cmd.user)) refuse('IT access required.', 403);
    if (!isManager(cmd.user)) refuse('Only the IT manager can change the connections.', 403);
    const done = (target: string, details: string, message: string): CommandResult => {
      putRow(cmd.db, 'it_audit_log', { id: `ITAUD-${randomUUID()}`, action: `Plan ${cmd.action}`, entity: 'it_plan', entityId: target, user: cmd.actorName, date: cmd.now.slice(0, 16).replace('T', ' '), details: details.slice(0, 500) });
      return { target, details, stamps: ['it_plan_records', 'it_audit_log'], body: { message } };
    };
    const old = zabbixLink(cmd.db);
    switch (cmd.action) {
      case 'connect': {
        const url = zabbixUrl(clean(cmd.body.url, 500));
        const token = clean(cmd.body.token, 500);
        const same = old?.url === url;
        putLink(cmd, 'zabbix', { since: `${dubaiToday().slice(0, 7)}-01`, ...old, url, watch: same ? old?.watch || {} : {} }, token ? lock(token) : undefined);
        cmd.db.run("UPDATE it_plan_links SET state = ? WHERE id = 'zabbix'", [JSON.stringify({ version })]);
        return done('zabbix', `Zabbix ${version} connected at ${new URL(url).host}`, `Connected to Zabbix ${version}`);
      }
      case 'watch': {
        if (!old?.url) refuse('Connect Zabbix first.', 409);
        const watch = watchList(cmd.body.watch);
        const since = dateField(cmd.body.since, 'first day to count', true);
        if (since > dubaiToday()) refuse('The first day cannot be in the future.');
        putLink(cmd, 'zabbix', { ...old, watch, since });
        return done('zabbix', `Watched from ${since}: ${WATCHED.map(kind => `${kind} ${watch[kind].map(row => row.host).join(', ') || 'none'}`).join('; ')}`, 'Saved');
      }
      case 'mail': {
        const folder = clean(cmd.body.folder, 400);
        const from = clean(cmd.body.from, 200).toLowerCase();
        // A network path would make the server sign in to another computer.
        if (!path.isAbsolute(folder) || /^[\\/]{2}/.test(folder)) refuse('Enter the full path of a folder on the ERP computer, for example D:\\Backup emails.');
        if (!/^[^\s@<>]+@[^\s@<>]+$/.test(from)) refuse('Enter the address that sends the backup emails.');
        putLink(cmd, 'backup', { folder, from });
        return done('backup', `Backup emails from ${from} in ${folder}`, 'Saved');
      }
      case 'off': {
        const id = clean(cmd.body.id, 20);
        if (!link(cmd.db, id as 'zabbix')) refuse('This connection is already off.', 404);
        cmd.db.run('DELETE FROM it_plan_links WHERE id = ?', [id]);
        return done(id, `${id} connection removed. Its entries stay.`, 'Connection removed. The entries stay.');
      }
      case 'read': {
        const changes = apply(cmd.db, facts, cmd.now);
        const errors = [facts.zabbixError, facts.mailError].filter(Boolean);
        return { target: 'links', details: `Read now: ${changes.length} changes${errors.length ? `; ${errors.join(' ')}` : ''}`, stamps: ['it_plan_records', 'it_audit_log'], body: { message: errors.length ? errors.join(' ') : `Read. New or changed entries: ${changes.length}` } };
      }
      default: return refuse('Unknown action.');
    }
  }, async cmd => {
    // The network and the disk are read before the transaction starts.
    if (!isItStaff(cmd.user) || !isManager(cmd.user)) return;
    if (cmd.action === 'read') facts = await collect(cmd.db);
    if (cmd.action === 'connect') {
      const url = zabbixUrl(clean(cmd.body.url, 500));
      const token = clean(cmd.body.token, 500);
      const row = link(cmd.db, 'zabbix');
      // The saved token is never sent to another address.
      if (!token && (!row?.secret || zabbixLink(cmd.db)?.url !== url)) throw new ZabbixError('Enter the token of this Zabbix.');
      const zabbix = new Zabbix(url, token || unlock(text(row!.secret)));
      version = await zabbix.open();
      if (!(await zabbix.hosts()).length) throw new ZabbixError('The token works, but it may not see any device. Give its user read access in Zabbix.');
    }
  }).catch(failed);
}
