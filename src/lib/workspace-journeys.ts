import type { Database as SqlJsDatabase } from 'sql.js';
import { addDaysISO } from '@/lib/attendance';
import { normalizeAccess } from '@/lib/access-policy';
import { queryAll } from '@/lib/db';
import { accountList, type Account } from '@/lib/exploration-server';
import { profileReach, profileSnapshot, WITHDRAWN } from '@/lib/hr-profile';
import { announcementVisible, hrAnnouncements } from '@/lib/hr-relations-store';
import type { HrRelationActor } from '@/lib/hr-relations-types';
import { approvedLeave } from '@/lib/leave-days';
import { dubaiToday, parseData, tableRows } from '@/lib/marketing-server';
import { isPerson, orgRecords, requestRows } from '@/lib/org-records';
import { day, departmentName, serviceOpen, text } from '@/lib/org-rules';
import { clean, dateField, putRow, refuse, type Row } from '@/lib/project-records';
import { getAllReports } from '@/lib/work-report-store';
import { hrPage } from '@/lib/workspace-hr';
import { saveWorkspaceRecord, workspaceRecords } from '@/lib/workspace-records';
import { DETAIL_GROUPS, journeyState, JOURNEY_FOR, JOURNEY_STARTS, LONG_LEAVE, STEP_KINDS, STEP_PAGES, stepName, type JourneyStep } from '@/lib/workspace-rules';
import type { Me } from '@/lib/workspace-server';

/*
 * My Journeys: guides that HR writes. A started journey keeps its own copy of
 * the steps, so a later change to the guide does not move anybody's work.
 * A step that the ERP can see is never stored as done: it is read again from the
 * register that owns it (Training, HR, work reports, requests).
 */

const SHELF = '#hr'; // No account can have this name.
const TEMPLATE = 'journey-template';
const JOURNEY = 'journey';
export const MAX_STEPS = 30;

export interface TemplateStep { id: string; title: string; kind: string; target: string; days: number | null; required: boolean }
interface SavedStep extends TemplateStep { due: string }
interface SavedJourney extends Row { id: string; owner: string; templateId: string; title: string; audience: string; about: string; startedOn: string; startedBy: string; startedByName: string; helper: string; helperName: string; steps: SavedStep[]; ticks: Record<string, { at: string; skipped?: boolean }>; stoppedAt?: string }
export interface StepView extends JourneyStep { name: string; kind: string; auto: boolean; on: string; late: boolean }
export interface JourneyRow {
  id: string; title: string; audience: string; about: string; startedOn: string; startedBy: string; helper: string; mine: boolean;
  status: string; done: number; total: number; overdue: number; next: string; nextUrl: string; due: string; steps: StepView[];
}
export interface TemplateRow {
  id: string; title: string; audience: string; start: string; about: string; open: boolean; steps: TemplateStep[]; updated: string; by: string;
  people: { id: string; username: string; name: string; status: string; done: number; total: number; due: string }[];
}

const steps = <T>(value: unknown) => (Array.isArray(value) ? value : []) as T[];
export const templates = (db: SqlJsDatabase) => workspaceRecords(db, SHELF, TEMPLATE);
const savedJourneys = (db: SqlJsDatabase): SavedJourney[] => (db.exec('SELECT id, owner, data FROM workspace_records WHERE kind = ? ORDER BY createdAt, rowid', [JOURNEY])[0]?.values || [])
  .map(([id, owner, data]) => ({ ...parseData(data), id, owner }) as SavedJourney).filter(journey => !journey.stoppedAt);

/* ── What the registers know ──────────────────────────────────────────── */

/** For one person: is this step done, when, and can the ERP see it at all? */
async function checker(db: SqlJsDatabase, me: Me, needsHr: boolean) {
  const reach = needsHr ? await profileReach(db, me) : null;
  const empId = reach?.own[0] || '';
  const snapshot = reach && empId ? profileSnapshot(db, empId, reach.can(empId), reach) : null;
  const groups = new Map((snapshot ? hrPage(snapshot, WITHDRAWN).items : []).filter(item => item.id.startsWith('group:')).map(item => [item.title, item.status]));
  const reports = (await getAllReports()).filter(report => report.empId === me.username);
  const actor = me as unknown as HrRelationActor;
  const notices = hrAnnouncements(db); // Also makes the table of receipts when it is not there yet.
  return (step: SavedStep, since: string): { seen: boolean; done: boolean; on: string } => {
    const answer = (seen: boolean, dates: string[] = []) => { const found = dates.sort()[0]; return { seen: seen || found !== undefined, done: found !== undefined, on: day(found) }; };
    if (step.kind === 'Pass a course') {
      const passed = [
        ...tableRows(db, 'training_enrollments').filter(row => text(row.studentId) === empId && row.courseId === step.target && row.status === 'Passed').map(row => day(row.passedAt)),
        ...tableRows(db, 'training_certificates').filter(row => text(row.studentId) === empId && row.courseId === step.target && row.status !== 'Revoked' && (!day(row.expiryDate) || day(row.expiryDate) >= since)).map(row => day(row.issueDate)),
      ];
      return answer(!!empId && tableRows(db, 'training_courses').some(row => row.id === step.target && row.status !== 'Archived'), empId ? passed : []);
    }
    if (step.kind === 'Confirm a notice') {
      const at = db.exec('SELECT acknowledgedAt FROM hr_announcement_receipts WHERE id = ?', [`${step.target}:${me.username}`])[0]?.values[0]?.[0];
      const notice = notices.find(row => row.id === step.target);
      return answer(!!notice && notice.requiresAcknowledgement && announcementVisible(actor, notice), at ? [text(at)] : []);
    }
    if (step.kind === 'Fill in my details') return answer(groups.has(step.target), groups.get(step.target) === 'On record' ? [''] : []);
    if (step.kind === 'Send a work report') return answer(true, reports.map(report => day(report.firstSubmittedAt || report.submittedAt)).filter(at => at && at >= since));
    if (step.kind === 'Ask for a service') return answer(orgRecords(db, 'service').some(row => row.id === step.target && serviceOpen(row)), requestRows(db).filter(row => row.serviceId === step.target && isPerson(me, row.submittedBy) && row.status !== 'Draft').map(row => day(row.sentAt) || day(row.date)).filter(at => at >= since));
    return answer(false);
  };
}
type Check = Awaited<ReturnType<typeof checker>>;
const HR_KINDS = ['Pass a course', 'Fill in my details'];
const checkerFor = (db: SqlJsDatabase, me: Me, list: SavedJourney[]) => checker(db, me, list.some(journey => journey.steps.some(step => HR_KINDS.includes(step.kind))));

const URLS: Record<string, string> = { 'Pass a course': '/my-training', 'Confirm a notice': '/notifications', 'Fill in my details': '/hr/self-service', 'Send a work report': '/my-work-reports', 'Ask for a service': '/services-catalogue' };
const urlOf = (step: TemplateStep) => URLS[step.kind] || STEP_PAGES.find(page => page.label === step.target)?.url || '';

function view(journey: SavedJourney, check: Check, today: string): JourneyRow {
  const list = steps<SavedStep>(journey.steps).map((step, i): StepView => {
    const [found, tick] = [check(step, journey.startedOn), journey.ticks?.[step.id]];
    const doneOn = found.done ? found.on || today : tick && !tick.skipped ? tick.at : '';
    const skipped = !doneOn && !!tick?.skipped && !step.required;
    return { id: step.id, title: step.title, name: stepName(i, step.title), kind: step.kind, url: urlOf(step), required: step.required, due: step.due, doneOn, skipped, auto: found.seen, on: found.done ? found.on : doneOn, late: !doneOn && !skipped && !!step.due && step.due < today };
  });
  const { next, ...state } = journeyState(list, today);
  const at = next as StepView | null;
  return {
    id: journey.id, title: journey.title, audience: journey.audience, about: journey.about || '', startedOn: journey.startedOn, startedBy: journey.startedByName, helper: journey.helperName || '', mine: journey.startedBy === journey.owner,
    ...state, next: at?.title || '', nextUrl: at?.url || '', due: at?.due || '', steps: list,
  };
}

export async function journeysFor(db: SqlJsDatabase, me: Me, today = dubaiToday()): Promise<JourneyRow[]> {
  const list = savedJourneys(db).filter(journey => journey.owner === me.username);
  if (!list.length) return [];
  const check = await checkerFor(db, me, list);
  const rank = ['Overdue step', 'In progress', 'Not started', 'Done'];
  return list.map(journey => view(journey, check, today)).sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status) || (a.due || '9').localeCompare(b.due || '9') || b.startedOn.localeCompare(a.startedOn));
}

/** Every running journey with its person. Accounts that were closed are left out. */
async function everybody(db: SqlJsDatabase, accounts: Account[], today: string): Promise<{ journey: SavedJourney; account: Account; row: JourneyRow }[]> {
  const list = savedJourneys(db);
  const found = [];
  for (const account of accounts) {
    const own = list.filter(journey => journey.owner === account.username);
    if (!own.length) continue;
    const check = await checkerFor(db, account, own);
    found.push(...own.map(journey => ({ journey, account, row: view(journey, check, today) })));
  }
  return found;
}

/* ── The two screens ──────────────────────────────────────────────────── */

/** Accounts to choose from. Two people with one name are told apart by their username. */
function peopleOf(accounts: Account[]) {
  const label = (user: Account) => [user.name, departmentName(user.dept)].filter(Boolean).join(' · ');
  const times = new Map<string, number>();
  for (const user of accounts) times.set(label(user), (times.get(label(user)) || 0) + 1);
  return accounts.map(user => ({ username: user.username, label: times.get(label(user))! > 1 ? `${label(user)} (${user.username})` : label(user) })).sort((a, b) => a.label.localeCompare(b.label));
}

export async function journeysOf(db: SqlJsDatabase, me: Me): Promise<Row> {
  const today = dubaiToday();
  return {
    today, hr: (await profileReach(db, me)).hr, items: await journeysFor(db, me, today) as unknown as Row[], people: peopleOf(await accountList()).filter(person => person.username !== me.username),
    templates: templates(db).filter(row => row.open === true).map(row => ({ id: row.id, title: row.title, audience: row.audience, about: row.about, steps: steps(row.steps).length })),
  };
}

/** For HR: the guides, who follows them, and what a step can point to. Null for everybody else. */
export async function templatesOf(db: SqlJsDatabase, me: Me): Promise<Row | null> {
  if (!(await profileReach(db, me)).hr) return null;
  const today = dubaiToday();
  const running = await everybody(db, await accountList(), today);
  return {
    today,
    items: templates(db).map((row): TemplateRow => ({
      id: text(row.id), title: text(row.title), audience: text(row.audience), start: text(row.start), about: text(row.about), open: row.open === true, steps: steps<TemplateStep>(row.steps), updated: text(row.updatedAt), by: text(row.updatedBy),
      people: running.filter(one => one.journey.templateId === row.id).map(({ account, row: found }) => ({ id: found.id, username: account.username, name: account.name, status: found.status, done: found.done, total: found.total, due: found.due })),
    })) as unknown as Row[],
    targets: targetsOf(db),
  };
}

type Target = { id: string; label: string };
function targetsOf(db: SqlJsDatabase): Record<string, Target[]> {
  const now = new Date().toISOString();
  return {
    'Open a page': STEP_PAGES.map(page => ({ id: page.label, label: page.label })),
    'Pass a course': tableRows(db, 'training_courses').filter(row => row.status === 'Published').map(row => ({ id: text(row.id), label: text(row.name) })),
    'Confirm a notice': hrAnnouncements(db).filter(notice => notice.status === 'Published' && notice.requiresAcknowledgement && (!notice.expiresAt || notice.expiresAt > now)).map(notice => ({ id: notice.id, label: `${notice.title} (${notice.reference})` })),
    'Fill in my details': DETAIL_GROUPS.map(name => ({ id: name, label: name })),
    'Send a work report': [],
    'Ask for a service': orgRecords(db, 'service').filter(row => serviceOpen(row)).map(row => ({ id: text(row.id), label: `${text(row.name)} · ${departmentName(row.dept)}` })).sort((a, b) => a.label.localeCompare(b.label)),
  };
}

/* ── Commands ─────────────────────────────────────────────────────────── */

export interface Notice { user: string; title: string; message: string; link: string; key?: string }
/** What a command needs and can only be read before its transaction starts. */
export interface JourneyDesk { today: string; hr: boolean; accounts: Account[]; person: Account | null; rows: JourneyRow[]; notices: Notice[] }
export interface Order { db: SqlJsDatabase; username: string; actorName: string; now: string; body: Row; action: string }

/** Nobody but HR can point a command at another person. */
export async function journeyDesk(db: SqlJsDatabase, me: Me, body: Row): Promise<JourneyDesk> {
  const accounts = await accountList();
  const hr = (await profileReach(db, me)).hr;
  const asked = clean(body.person, 120);
  const person = !asked || asked === me.username ? { ...me } as Account : hr ? accounts.find(user => user.username === asked) || null : null;
  return { today: dubaiToday(), hr, accounts, person, rows: person ? await journeysFor(db, person) : [], notices: [] };
}

function begin(db: SqlJsDatabase, template: Row, to: { id: string; owner: string; from: string; by: string; byName: string; helper?: Account | null }, now: string): SavedJourney {
  const journey: SavedJourney = {
    id: to.id, owner: to.owner, templateId: text(template.id), title: text(template.title), audience: text(template.audience), about: text(template.about), startedOn: to.from, startedBy: to.by, startedByName: to.byName, helper: to.helper?.username || '', helperName: to.helper?.name || '',
    steps: steps<TemplateStep>(template.steps).map(step => ({ ...step, due: step.days === null ? '' : addDaysISO(to.from, step.days) })), ticks: {},
  };
  save(db, journey, now);
  return journey;
}
function save(db: SqlJsDatabase, journey: SavedJourney, now: string) {
  const { id, owner, ...data } = journey;
  saveWorkspaceRecord(db, owner, JOURNEY, id, data, now);
}

type Done = { target: string; details: string; body?: Row };
const hrOnly = (desk: JourneyDesk) => { if (!desk.hr) refuse('Only HR can write journeys.', 403); };

function templateInput(db: SqlJsDatabase, body: Row, old: Row | undefined): Row {
  const title = clean(body.title, 120) || refuse('Enter a title.');
  const [audience, start] = [clean(body.audience, 40), clean(body.start, 60)];
  if (!JOURNEY_FOR.includes(audience)) refuse('Choose who it is for.');
  if (!JOURNEY_STARTS.includes(start)) refuse('Choose how it starts.');
  if (templates(db).some(row => row.id !== old?.id && normalizeAccess(row.title) === normalizeAccess(title))) refuse('There is already a journey with this title.', 409);
  let given: unknown = body.steps;
  if (typeof given === 'string') try { given = JSON.parse(given); } catch { given = []; }
  const list = steps<Row>(given);
  if (!list.length) refuse('Add at least one step.');
  if (list.length > MAX_STEPS) refuse('A journey can have up to 30 steps.');
  const targets = targetsOf(db);
  const before = new Map(steps<TemplateStep>(old?.steps).map(step => [step.id, step]));
  const used = new Set<string>();
  const checked = list.map((step, i): TemplateStep => {
    const name = clean(step?.title, 160) || refuse('Give every step a title.');
    const kind = clean(step.kind, 40);
    if (!STEP_KINDS.includes(kind)) refuse('Choose what every step does.');
    const target = clean(step.target, 200);
    const known = before.get(clean(step.id, 20));
    // A course or notice that has closed since may stay in a step that already had it.
    if (kind !== 'Send a work report' && !(kind === 'Open a page' && !target) && !targets[kind].some(one => one.id === target) && !(known?.kind === kind && known.target === target)) refuse('Choose the course, notice, page or service of every step.');
    const typed = step.days === null || step.days === undefined || step.days === '' ? null : Number(step.days);
    if (typed !== null && (!Number.isInteger(typed) || typed < 0 || typed > 365)) refuse('Enter the days as a number from 0 to 365.');
    let id = known && !used.has(known.id) ? known.id : '';
    for (let n = i + 1; !id; n++) if (!before.has(`s${n}`) && !used.has(`s${n}`)) id = `s${n}`;
    used.add(id);
    return { id, title: name, kind, target: kind === 'Send a work report' ? '' : target, days: typed, required: step.required !== false };
  });
  return { title, audience, start, about: clean(body.about, 1000), steps: checked };
}

const ownRow = (cmd: Order, desk: JourneyDesk) => {
  const row = desk.rows.find(item => item.id === clean(cmd.body.id, 200)) || refuse('This journey is not yours.', 404);
  const saved = savedJourneys(cmd.db).find(journey => journey.id === row.id) || refuse('This journey was stopped.', 409);
  return { row, saved };
};

export const JOURNEY_ACTIONS: Record<string, (cmd: Order, desk: JourneyDesk, newId: string) => Done> = {
  'journey-start': (cmd, desk, newId) => {
    const person = desk.person || refuse(desk.hr ? 'Choose a person from the list.' : 'Only HR can start a journey for somebody else.', desk.hr ? 400 : 403);
    const template = templates(cmd.db).find(row => row.id === clean(cmd.body.template, 80) && row.open === true) || refuse('Choose a journey from the list.');
    const from = dateField(cmd.body.from, 'first day', false) || desk.today;
    if (from < addDaysISO(desk.today, -31) || from > addDaysISO(desk.today, 92)) refuse('The first day can be up to 1 month back or 3 months ahead.');
    const running = new Set(desk.rows.filter(row => row.status !== 'Done').map(row => row.id));
    if (savedJourneys(cmd.db).some(journey => journey.templateId === template.id && journey.owner === person.username && running.has(journey.id))) refuse('This journey is already running.', 409);
    const helperName = clean(cmd.body.helper, 120);
    const helper = helperName ? desk.accounts.find(user => user.username === helperName) || refuse('Choose a helper from the list.') : null;
    if (helper?.username === person.username) refuse('Choose somebody else as the helper.');
    const journey = begin(cmd.db, template, { id: `JRN-${newId}`, owner: person.username, from, by: cmd.username, byName: cmd.actorName, helper }, cmd.now);
    if (person.username !== cmd.username) desk.notices.push({ user: person.username, title: 'A journey started for you', message: journey.title, link: '/journeys' });
    if (helper && helper.username !== cmd.username) desk.notices.push({ user: helper.username, title: 'You are the helper', message: `${person.name}, ${journey.title}`, link: '' });
    return { target: journey.id, details: `Started ${journey.title} for ${person.username}`, body: { id: journey.id } };
  },
  'journey-step': (cmd, desk) => {
    const { row, saved } = ownRow(cmd, { ...desk, rows: desk.person?.username === cmd.username ? desk.rows : [] });
    const step = row.steps.find(item => item.id === clean(cmd.body.step, 20)) || refuse('Choose a step.');
    const state = clean(cmd.body.state, 10);
    const ticks = { ...saved.ticks };
    if (state === 'done') {
      if (step.auto) refuse('This step ticks itself when it is done on its own page.', 409);
      ticks[step.id] = { at: desk.today };
    } else if (state === 'skipped') {
      if (step.required) refuse('This step cannot be skipped.', 409);
      if (step.doneOn) refuse('This step is done already.', 409);
      ticks[step.id] = { at: desk.today, skipped: true };
    } else if (state === 'open') {
      if (!ticks[step.id]) refuse('There is nothing to take back in this step.', 409);
      delete ticks[step.id];
    } else refuse('Choose what to do with the step.');
    save(cmd.db, { ...saved, ticks }, cmd.now);
    return { target: saved.id, details: `${step.name}: ${state}` };
  },
  'journey-stop': (cmd, desk) => {
    const { row, saved } = ownRow(cmd, desk);
    if (!desk.hr && !row.mine) refuse('HR started this journey. Ask HR to stop it.', 403);
    save(cmd.db, { ...saved, stoppedAt: cmd.now, stoppedBy: cmd.username }, cmd.now);
    return { target: saved.id, details: `Stopped ${saved.title} of ${saved.owner}` };
  },
  'template-save': (cmd, desk, newId) => {
    hrOnly(desk);
    const id = clean(cmd.body.id, 80);
    const old = id ? templates(cmd.db).find(row => row.id === id) || refuse('This journey was not found.', 404) : undefined;
    const values = templateInput(cmd.db, cmd.body, old);
    const key = id || `JTP-${newId}`;
    saveWorkspaceRecord(cmd.db, SHELF, TEMPLATE, key, { open: true, openedOn: desk.today, ...old, ...values, updatedAt: cmd.now, updatedBy: cmd.actorName }, cmd.now);
    return { target: key, details: `${old ? 'Changed' : 'Added'} ${values.title}`, body: { id: key } };
  },
  'template-open': (cmd, desk) => {
    hrOnly(desk);
    const old = templates(cmd.db).find(row => row.id === clean(cmd.body.id, 80)) || refuse('This journey was not found.', 404);
    const open = cmd.body.open === true;
    saveWorkspaceRecord(cmd.db, SHELF, TEMPLATE, text(old.id), { ...old, open, ...(open && !old.open ? { openedOn: desk.today } : {}), updatedAt: cmd.now, updatedBy: cmd.actorName }, cmd.now);
    return { target: text(old.id), details: `${open ? 'Opened' : 'Closed'} ${old.title}` };
  },
  'template-delete': (cmd, desk) => {
    hrOnly(desk);
    const old = templates(cmd.db).find(row => row.id === clean(cmd.body.id, 80)) || refuse('This journey was not found.', 404);
    const used = (cmd.db.exec('SELECT data FROM workspace_records WHERE kind = ?', [JOURNEY])[0]?.values || []).some(([data]) => parseData(data).templateId === old.id);
    if (used) refuse('Somebody has used this journey. Close it instead.', 409);
    cmd.db.run('DELETE FROM workspace_records WHERE id = ? AND owner = ? AND kind = ?', [text(old.id), SHELF, TEMPLATE]);
    return { target: text(old.id), details: `Deleted ${old.title}` };
  },
};

/* ── Every day ────────────────────────────────────────────────────────── */

const WINDOW = 30;
const logRow = (db: SqlJsDatabase, id: string, action: string, target: string, details: string, now: string) => putRow(db, 'workspace_audit_log', { id, action, entity: 'my-workspace', entityId: target, user: 'system', date: now, details });

/**
 * Starts journeys for people who joined, became a manager or came back from a
 * long leave, and tells people once about a step that is late. Only what happens
 * after HR opened the guide counts, so nobody gets a journey about the past.
 */
export async function runJourneys(db: SqlJsDatabase, today = dubaiToday()): Promise<{ started: number; notices: Notice[] }> {
  const now = new Date().toISOString();
  const accounts = await accountList();
  const notices: Notice[] = [];
  let started = 0;

  const managers = accounts.filter(user => normalizeAccess(user.role) === 'manager').map(user => user.username);
  const seen = workspaceRecords(db, SHELF, 'journey-managers')[0];
  const known = new Set(steps<string>(seen?.usernames));
  // The first run only learns who is a manager today.
  const fresh = seen ? managers.filter(username => !known.has(username)) : [];

  const open = templates(db).filter(row => row.open === true && row.start !== JOURNEY_STARTS[0]);
  const staff = open.length ? queryAll(db, 'employees').filter(row => !/^(inactive|resigned|terminated|left)$/i.test(text(row.status))) : [];
  const accountOf = (person: Row) => accounts.find(user => (!!text(person.email) && normalizeAccess(person.email) === normalizeAccess(user.email)) || normalizeAccess(person.employeeId) === normalizeAccess(user.username));
  for (const template of open) {
    const since = [day(template.openedOn), addDaysISO(today, -WINDOW)].sort()[1];
    const due: { user: Account; event: string }[] = [];
    const add = (user: Account | undefined, event: string) => { if (user && event >= since && event <= today) due.push({ user, event }); };
    if (template.start === JOURNEY_STARTS[1]) for (const person of staff) add(accountOf(person), day(person.joinDate) || day(person.join));
    if (template.start === JOURNEY_STARTS[2]) for (const username of fresh) add(accounts.find(user => user.username === username), today);
    if (template.start === JOURNEY_STARTS[3]) for (const person of staff) for (const leave of approvedLeave(db, person, addDaysISO(since, -1), today)) {
      if ((Date.parse(leave.to) - Date.parse(leave.from)) / 86400000 + 1 >= LONG_LEAVE) add(accountOf(person), addDaysISO(leave.to, 1));
    }
    for (const { user, event } of due) {
      const id = `JRN:${template.id}:${user.username}:${event}`;
      if (db.exec('SELECT 1 FROM workspace_records WHERE id = ?', [id]).length || savedJourneys(db).some(journey => journey.owner === user.username && journey.templateId === template.id && journey.startedOn >= since)) continue;
      begin(db, template, { id, owner: user.username, from: today, by: 'system', byName: 'ERP' }, now);
      logRow(db, `WAUD-${id}`, 'journey-start', id, `Started ${template.title} for ${user.username}`, now);
      notices.push({ user: user.username, title: 'A journey started for you', message: text(template.title), link: '/journeys', key: `journey-start:${id}` });
      started++;
    }
  }
  if (!seen || fresh.length || known.size !== managers.length) saveWorkspaceRecord(db, SHELF, 'journey-managers', 'journey-managers', { usernames: managers }, now);

  for (const { account, row } of await everybody(db, accounts, today)) for (const step of row.steps) {
    if (step.late) notices.push({ user: account.username, title: 'A journey step is late', message: `${step.title} (${row.title})`, link: '/journeys', key: `journey-late:${row.id}:${step.id}` });
  }
  return { started, notices };
}
