import { randomUUID } from 'node:crypto';
import { queryById } from '@/lib/db';
import { accountList } from '@/lib/exploration-server';
import { purchaseCodec } from '@/lib/finance-datasets';
import {
  AUDIENCE_SOURCES, BUDGET_LINES, campaignReserve, campaignStage, CAMPAIGN_CHANNELS, contactsFrom, emailOf, feelingOf, FEELINGS, GOALS,
  LANGUAGES, LEAD_ACTIVITIES, LEAD_TYPES, leadStage, MEDIA_RIGHTS, mediaStage, MEDIA_TYPES, membersOf, MESSAGE_SOURCES, num, parseContacts, parseRules,
  PARTNER_KINDS, PASTED_SOURCES, POST_CHANNELS, POST_RIGHTS, postStage, REFRESHES, REPORT_SOURCES, REQUEST_TYPES, SCHEDULES, TEAMS, TOPICS, trackingLink,
} from '@/lib/marketing-rules';
import {
  amountField, expenseRows, financeBudget, hasFiles, linesNow, nextNumber, records, refuseOwnDecision, saveMarketingFiles, saveRecord, saveRow, tableRows,
  textFields, unpack, type FieldRule, type MarketingCommand,
} from '@/lib/marketing-server';
import { clean, dateField, isActor, putRow, refuse, type CommandResult, type Row } from '@/lib/project-records';
import { handOver, sendAlerts, SERVICES_TEAM, servicesPeople } from '@/lib/services-server';
import type { PurchaseRequest } from '@/types';

/*
 * Every change a Marketing page can make, one handler per register. A handler
 * refuses with `refuse(...)`; whatever it wrote is then rolled back. The stored
 * status words stay the ones the dashboards already count (Pending Approval,
 * Approved, Active, Completed); the pages show the design's words for them.
 */

type Handler = (cmd: MarketingCommand) => CommandResult;
type Stored = { table?: string; kind?: string; name: string };

const id = (cmd: MarketingCommand) => clean(cmd.body.id, 140) || refuse('Select a record.');
const reasonOf = (cmd: MarketingCommand) => clean(cmd.body.reason, 1000) || refuse('Enter the reason.');
const done = (target: string, details: string, stamps: string[]): CommandResult => ({ target, details, stamps, body: { id: target } });
const aed = (n: unknown) => 'AED ' + num(n).toLocaleString('en-US');
const managerOnly = (cmd: MarketingCommand) => { if (!cmd.manager) refuse('Only the Marketing Manager can do this.', 403); };

const read = (cmd: MarketingCommand, store: Stored, key: string): Row => {
  const row = store.table ? queryById(cmd.db, store.table, key) : records(cmd.db, store.kind!).find(item => item.id === key);
  return row ? (store.table ? unpack(row) : row) : refuse(`${store.name} not found.`, 404);
};
const write = (cmd: MarketingCommand, store: Stored, key: string, patch: Row) => store.table
  ? saveRow(cmd.db, store.table, key, patch) : saveRecord(cmd.db, store.kind!, key, patch, cmd.now);
const stampsOf = (store: Stored) => [store.table || 'marketing_records'];
const all = (cmd: MarketingCommand, store: Stored) => store.table ? tableRows(cmd.db, store.table) : records(cmd.db, store.kind!);

const CAMPAIGN: Stored = { table: 'campaigns', name: 'Campaign' };
const POST: Stored = { table: 'social_posts', name: 'Post' };
const MESSAGE: Stored = { kind: 'message', name: 'Message' };
const AUDIENCE: Stored = { kind: 'audience', name: 'Audience' };
const LEAD: Stored = { table: 'crm_leads', name: 'Lead' };
const REQUEST: Stored = { table: 'marketing_requests', name: 'Request' };
const MEDIA: Stored = { table: 'marketing_media', name: 'Asset' };
const EXPENSE: Stored = { table: 'marketing_expenses', name: 'Expense' };
const TRANSFER: Stored = { kind: 'transfer', name: 'Budget transfer' };
const PARTNER: Stored = { table: 'marketing_vendors', name: 'Partner' };
const STORES = [CAMPAIGN, POST, MESSAGE, AUDIENCE, LEAD, REQUEST, MEDIA, EXPENSE, TRANSFER, PARTNER];

const newRef = (cmd: MarketingCommand, store: Stored, prefix: string) => nextNumber(cmd.db, all(cmd, store).flatMap(row => [row.id, row.ref]), prefix);
const anyFiles = (cmd: MarketingCommand) => !!cmd.body.files && String(cmd.body.files) !== '[]';

/** The person who made the record, or the Marketing Manager. */
function mayChange(cmd: MarketingCommand, row: Row, ...people: unknown[]) {
  if (!cmd.manager && ![row.createdBy, row.owner, ...people].some(who => isActor(cmd, who))) refuse('Only its owner or the Marketing Manager can change this.', 403);
}
function remove(cmd: MarketingCommand, store: Stored, row: Row, open: boolean, why: string): CommandResult {
  mayChange(cmd, row);
  if (!open) refuse(why, 409);
  const key = String(row.id);
  cmd.db.run(`DELETE FROM "${store.table || 'marketing_records'}" WHERE id = ?`, [key]);
  cmd.db.run('DELETE FROM marketing_files WHERE recordId = ?', [key]);
  return done(key, `Deleted: ${row.name || row.title || row.company || row.vendor || key}`, stampsOf(store));
}

/* ── Approvals: one log line per decision ──────────────────────────────── */

const DECISIONS = ['approve', 'return', 'reject'];
const approvedStamps = (store: Stored) => [...stampsOf(store), 'marketing_approvals'];

interface Decision { store: Stored; type: string; title: string; amount?: number; row: Row; stage?: string; owners?: unknown[]; returned?: Row; rejected?: Row }
/** Checks the seat, saves a return or a rejection, and logs it. Answers null when it is an approval for the caller to finish. */
function decide(cmd: MarketingCommand, { store, type, title, amount = 0, row, stage = 'Marketing Manager', owners = [], returned = { status: 'Draft' }, rejected = { status: 'Rejected' } }: Decision): CommandResult | null {
  const finance = stage === 'Finance';
  if (!(finance ? cmd.finance : cmd.manager)) refuse(finance ? 'This waits for the Finance Manager.' : 'Only the Marketing Manager can decide this.', 403);
  refuseOwnDecision(cmd, [row.createdBy, ...owners]);
  const back = cmd.action === 'return';
  const decision = cmd.action === 'approve' ? 'Approved' : back ? 'Returned' : 'Rejected';
  const reason = decision === 'Approved' ? '' : reasonOf(cmd);
  putRow(cmd.db, 'marketing_approvals', { id: randomUUID(), refType: type, refId: row.id, refTitle: title, requester: String(row.createdBy || row.owner || ''), amount, stage, decision, actor: cmd.actorName, reason, date: cmd.now });
  if (decision === 'Approved') return null;
  write(cmd, store, String(row.id), { ...(back ? returned : rejected), stage: '', decisionReason: reason });
  return done(String(row.id), `${decision}: ${reason}`, approvedStamps(store));
}

/* ── Campaigns ─────────────────────────────────────────────────────────── */

const CAMPAIGN_FIELDS: Record<string, FieldRule> = {
  name: { label: 'campaign name', limit: 200 }, goal: { label: 'goal', options: GOALS }, eventId: { label: 'linked event', optional: true },
  audience: { label: 'audience' }, line: { label: 'budget line', options: BUDGET_LINES }, brief: { label: 'brief', limit: 4000 }, owner: { label: 'owner', optional: true },
};
const listOf = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(String);
  const text = String(value || '');
  if (text.startsWith('[')) { try { return (JSON.parse(text) as unknown[]).map(String); } catch { return []; } }
  return text.split(',').map(part => part.trim()).filter(Boolean);
};
function campaignInput(cmd: MarketingCommand, body: Row, draft: boolean): Row {
  const text = textFields(body, CAMPAIGN_FIELDS, draft);
  if (!text.name) refuse('Enter the campaign name.');
  const channels = listOf(body.channels);
  if (channels.some(channel => !CAMPAIGN_CHANNELS.includes(channel))) refuse('Choose a valid channel.');
  if (!channels.length && !draft) refuse('Choose at least one channel.');
  const startDate = dateField(body.startDate, 'start date', !draft);
  const endDate = dateField(body.endDate, 'end date', !draft);
  if (startDate && endDate && endDate < startDate) refuse('The end date is before the start date.');
  if (text.eventId && !queryById(cmd.db, 'events', text.eventId)) refuse('Choose an existing event.');
  return {
    ...text, objectives: text.brief, desc: text.brief, channels: JSON.stringify(channels), channel: channels[0] || '',
    target: amountField(body.target, 'target number', { optional: draft }), plannedBudget: amountField(body.budget, 'budget', { optional: draft }), startDate, endDate, owner: text.owner || cmd.actorName,
  };
}
/** Refuses when the budget line cannot pay. `keep` is money already reserved for this same work. */
function fundCheck(cmd: MarketingCommand, line: unknown, amount: number, keep = 0, date = cmd.today) {
  const money = linesNow(cmd.db, date.slice(0, 4), cmd.today).find(item => item.line === line);
  if (!money) return refuse('Choose the budget line first.', 409);
  const free = Math.max(0, money.free) + keep;
  if (amount > free) refuse(`${line} has ${aed(free)} free, and this needs ${aed(amount)}. Request a budget transfer first.`, 409);
}
/** Sends a complete campaign to the manager; anything missing is refused by name. */
const submitCampaign = (cmd: MarketingCommand, key: string) => {
  const row = read(cmd, CAMPAIGN, key);
  campaignInput(cmd, { ...row, budget: row.plannedBudget ?? '', brief: row.brief || row.objectives }, false);
  write(cmd, CAMPAIGN, key, { status: 'Pending Approval', stage: 'Marketing Manager', submittedAt: cmd.now, decisionReason: '' });
};

const campaigns: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = stampsOf(CAMPAIGN);
  if (action === 'create' || action === 'draft') {
    const input = campaignInput(cmd, body, action === 'draft');
    const key = newRef(cmd, CAMPAIGN, 'CMP-');
    write(cmd, CAMPAIGN, key, { ...input, ref: key, status: 'Draft', dept: 'Marketing', budget: 0, approvedBudget: 0, spent: 0, archived: 0, createdBy: cmd.username, createdAt: cmd.now, updatedAt: cmd.now });
    saveMarketingFiles(cmd, body.files, key);
    if (action === 'create') submitCampaign(cmd, key);
    return done(key, String(input.name), stamps);
  }
  const key = id(cmd);
  const row = read(cmd, CAMPAIGN, key);
  const stage = campaignStage(row, cmd.today);
  const pending = stage === 'In approval';
  const running = ['Approved', 'Live', 'Paused'].includes(stage);
  if (action === 'update') {
    mayChange(cmd, row);
    if (['Completed', 'Cancelled'].includes(stage)) refuse('A closed campaign cannot be changed.', 409);
    const input = campaignInput(cmd, body, stage === 'Draft');
    // Approved money stays as approved: a new amount, line, goal or target needs a new approval.
    if (running && (num(input.plannedBudget) !== num(row.plannedBudget) || input.line !== row.line || input.goal !== row.goal || num(input.target) !== num(row.target))) {
      refuse('The goal, target, budget and budget line were approved and cannot change. Copy the campaign instead.', 409);
    }
    write(cmd, CAMPAIGN, key, { ...input, updatedAt: cmd.now, ...(pending ? { stage: 'Marketing Manager' } : {}) });
    saveMarketingFiles(cmd, body.files, key);
    return done(key, String(input.name), stamps);
  }
  if (action === 'submit') {
    mayChange(cmd, row);
    if (stage !== 'Draft') refuse('Only a draft can be sent for approval.', 409);
    submitCampaign(cmd, key);
    return done(key, 'Sent for approval', stamps);
  }
  if (DECISIONS.includes(action)) {
    if (!pending) refuse('This campaign is not waiting for approval.', 409);
    const at = String(row.stage || 'Marketing Manager');
    const amount = num(row.plannedBudget);
    const stop = decide(cmd, { store: CAMPAIGN, type: 'Campaign', title: String(row.name), amount, row, stage: at, owners: [row.owner], rejected: { status: 'Cancelled' } });
    if (stop) return stop;
    // Checked after the seat, so nobody else learns the balance; a refusal rolls the log line back.
    fundCheck(cmd, row.line, amount, 0, String(row.startDate || cmd.today));
    if (at !== 'Finance' && amount > cmd.settings.financeAbove) {
      write(cmd, CAMPAIGN, key, { stage: 'Finance' });
      return done(key, 'Approved by Marketing, sent to Finance', approvedStamps(CAMPAIGN));
    }
    write(cmd, CAMPAIGN, key, { status: 'Approved', stage: '', approvedBudget: amount, budget: amount, trackingLink: trackingLink(row), approvedAt: cmd.now, updatedAt: cmd.now });
    return done(key, `Approved · ${aed(amount)} reserved on ${row.line}`, approvedStamps(CAMPAIGN));
  }
  if (action === 'copy') {
    const copy = newRef(cmd, CAMPAIGN, 'CMP-');
    const nextYear = (value: unknown) => {
      const date = clean(value, 10);
      return date && body.year ? `${Number(date.slice(0, 4)) + 1}${date.slice(4).replace('-02-29', '-02-28')}` : date;
    };
    const kept = Object.fromEntries(['goal', 'eventId', 'audience', 'line', 'brief', 'objectives', 'desc', 'channels', 'channel', 'target', 'plannedBudget'].map(field => [field, row[field] ?? null]));
    write(cmd, CAMPAIGN, copy, { ...kept, ref: copy, name: clean(body.name, 200) || `${row.name} (copy)`, status: 'Draft', dept: 'Marketing', budget: 0, approvedBudget: 0, spent: 0, archived: 0,
      startDate: nextYear(row.startDate), endDate: nextYear(row.endDate), createdBy: cmd.username, owner: cmd.actorName, createdAt: cmd.now, updatedAt: cmd.now });
    return done(copy, `Copied from ${row.ref || key}`, stamps);
  }
  if (action === 'delete') return remove(cmd, CAMPAIGN, row, stage === 'Draft', 'Only a draft can be deleted.');
  if (!running && !(action === 'results' && stage === 'Completed')) refuse('This campaign is not running.', 409);
  mayChange(cmd, row);
  if (action === 'pause') {
    if (stage !== 'Live') refuse('Only a live campaign can be paused.', 409);
    write(cmd, CAMPAIGN, key, { status: 'Paused', updatedAt: cmd.now });
    return done(key, 'Paused', stamps);
  }
  if (action === 'resume') {
    if (stage !== 'Paused') refuse('This campaign is not paused.', 409);
    write(cmd, CAMPAIGN, key, { status: 'Approved', updatedAt: cmd.now });
    return done(key, 'Running again', stamps);
  }
  if (action === 'results') {
    const count = amountField(body.count, 'number of bookings', { max: 1e6 });
    if (!count || !Number.isInteger(count)) refuse('Enter how many bookings came in, as a whole number.');
    const text = textFields(body, { channel: { label: 'last channel', options: CAMPAIGN_CHANNELS }, firstChannel: { label: 'first channel', options: CAMPAIGN_CHANNELS, optional: true } });
    const date = dateField(body.date, 'date', true);
    if (date > cmd.today) refuse('The date is in the future.');
    saveRecord(db, 'booking', randomUUID(), { channel: text.channel, firstChannel: text.firstChannel || text.channel, campaignId: key, count, value: amountField(body.value, 'booking value', { optional: true }), date, by: cmd.username, source: 'Tracking link' }, cmd.now);
    return done(key, `${count} booking(s) from ${text.channel}`, ['marketing_records']);
  }
  if (action === 'close') {
    const report = textFields(body, { worked: { label: 'part that worked', limit: 2000 }, change: { label: 'part to change next time', limit: 2000 } });
    write(cmd, CAMPAIGN, key, { status: 'Completed', report, closedAt: cmd.now, updatedAt: cmd.now });
    return done(key, 'Closed with a results report', stamps);
  }
  return refuse('Unknown action.');
};

/* ── Content ───────────────────────────────────────────────────────────── */

const POST_FIELDS: Record<string, FieldRule> = {
  platform: { label: 'channel', options: POST_CHANNELS }, campaignId: { label: 'campaign', optional: true }, content: { label: 'English caption', limit: 4000 },
  captionAr: { label: 'Arabic caption', limit: 4000 }, rights: { label: 'media rights', options: POST_RIGHTS },
};
function postInput(cmd: MarketingCommand, body: Row, draft: boolean): Row {
  const text = textFields(body, POST_FIELDS, draft);
  if (!text.content && !text.captionAr && !text.platform) refuse('Write a caption or choose a channel first.');
  if (text.captionAr && !/[؀-ۿ]/.test(text.captionAr)) refuse('Write the Arabic caption in Arabic.');
  const campaign = text.campaignId ? read(cmd, CAMPAIGN, text.campaignId) : null;
  return { ...text, campaignName: campaign?.name || '', title: (text.content || text.captionAr || `${text.platform} post`).split('\n')[0].slice(0, 90), scheduledDate: dateField(body.scheduledDate, 'publish date', !draft) };
}
/** A post may leave Drafting only with both captions, a date, media and its rights. */
function submitPost(cmd: MarketingCommand, key: string) {
  postInput(cmd, read(cmd, POST, key), false);
  if (!hasFiles(cmd.db, key)) refuse('Add the media of this post before sending it.');
  write(cmd, POST, key, cmd.settings.postsNeedApproval ? { status: 'Pending Approval', submittedAt: cmd.now, decisionReason: '' } : { status: 'Scheduled', decisionReason: '' });
}

const content: Handler = cmd => {
  const { action, body } = cmd;
  const stamps = stampsOf(POST);
  if (action === 'create' || action === 'draft') {
    const input = postInput(cmd, body, action === 'draft');
    const key = newRef(cmd, POST, 'POST-');
    write(cmd, POST, key, { ...input, ref: key, status: input.content && input.captionAr ? 'Draft' : 'Idea', owner: cmd.actorName, createdBy: cmd.username, createdAt: cmd.now, updatedAt: cmd.now });
    saveMarketingFiles(cmd, body.files, key, true);
    if (action === 'create') submitPost(cmd, key);
    return done(key, String(input.title), stamps);
  }
  const key = id(cmd);
  const row = read(cmd, POST, key);
  const stage = postStage(row);
  const open = ['Idea', 'Drafting'].includes(stage);
  if (action === 'update') {
    mayChange(cmd, row);
    if (stage === 'Published') refuse('A published post cannot be changed.', 409);
    const input = postInput(cmd, body, open);
    // A changed caption, channel or picture needs the manager's eyes again.
    const changed = anyFiles(cmd) || ['content', 'captionAr', 'platform', 'rights'].some(field => String(input[field] || '') !== String(row[field] || ''));
    write(cmd, POST, key, { ...input, updatedAt: cmd.now, ...(open ? { status: input.content && input.captionAr ? 'Draft' : 'Idea' } : {}) });
    saveMarketingFiles(cmd, body.files, key, true);
    if (stage === 'Scheduled' && changed) submitPost(cmd, key);
    return done(key, String(input.title), stamps);
  }
  if (action === 'submit') {
    mayChange(cmd, row);
    if (!open) refuse('This post was already sent.', 409);
    submitPost(cmd, key);
    return done(key, 'Sent for approval', stamps);
  }
  if (action === 'delete') return remove(cmd, POST, row, open, 'Only an idea or a draft can be deleted.');
  if (DECISIONS.includes(action)) {
    // A scheduled post can still be pulled back.
    if (stage !== 'Needs approval' && !(action === 'return' && stage === 'Scheduled')) refuse('This post is not waiting for approval.', 409);
    const stop = decide(cmd, { store: POST, type: 'Content', title: String(row.title || key), row, owners: [row.owner] });
    if (stop) return stop;
    write(cmd, POST, key, { status: 'Scheduled', reviewer: cmd.actorName, approvedAt: cmd.now });
    return done(key, `Approved for ${row.scheduledDate}`, approvedStamps(POST));
  }
  mayChange(cmd, row);
  if (action === 'schedule') {
    if (stage !== 'Scheduled') refuse('Only an approved post can be scheduled.', 409);
    const date = dateField(body.date, 'publish date', true);
    if (date < cmd.today) refuse('Choose today or a later date.');
    const time = clean(body.time, 5);
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) refuse('Enter the time as HH:MM.');
    write(cmd, POST, key, { scheduledDate: date, scheduledTime: time, updatedAt: cmd.now });
    return done(key, `Scheduled for ${date} ${time}`.trim(), stamps);
  }
  if (action === 'publish') {
    if (stage !== 'Scheduled') refuse('Only an approved post can be published.', 409);
    const link = clean(body.link, 500);
    if (link && !/^https?:\/\//i.test(link)) refuse('The link must start with https://');
    write(cmd, POST, key, { status: 'Published', postedDate: cmd.today, publishedAt: cmd.now, destinationUrl: link });
    return done(key, 'Published', stamps);
  }
  if (action === 'results') {
    if (stage !== 'Published') refuse('Results are saved after the post is published.', 409);
    const reach = amountField(body.reach, 'reach');
    const engagement = amountField(body.engagement, 'number of interactions');
    if (engagement > reach) refuse('Interactions cannot be more than the reach.');
    write(cmd, POST, key, { reach, engagement, resultsAt: cmd.now });
    return done(key, `Reach ${reach.toLocaleString('en-US')}`, stamps);
  }
  return refuse('Unknown action.');
};

/* ── Inbox and reviews ─────────────────────────────────────────────────── */

function messageInput(body: Row): Row {
  const text = textFields(body, { source: { label: 'source', options: MESSAGE_SOURCES }, from: { label: 'name of the guest' }, message: { label: 'message', limit: 4000 }, feeling: { label: 'feeling', options: FEELINGS, optional: true } });
  const rating = amountField(body.rating, 'rating', { optional: true, max: 5 });
  if (rating && (rating < 1 || !Number.isInteger(rating))) refuse('Enter a rating from 1 to 5.');
  return { ...text, rating, feeling: text.feeling || feelingOf(text.message, rating) };
}

const inbox: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = stampsOf(MESSAGE);
  if (action === 'create') {
    const key = newRef(cmd, MESSAGE, 'MSG-');
    const input = messageInput(body);
    write(cmd, MESSAGE, key, { ...input, ref: key, status: 'New', assigned: '', receivedAt: cmd.now, createdBy: cmd.username });
    return done(key, `${input.source} · ${input.from}`, stamps);
  }
  if (action === 'saved-reply') {
    const text = textFields(body, { title: { label: 'name of the reply' }, text: { label: 'reply', limit: 3000 } });
    const old = records(db, 'saved-reply').find(item => String(item.title).toLowerCase() === text.title.toLowerCase());
    const key = String(old?.id || randomUUID());
    saveRecord(db, 'saved-reply', key, text, cmd.now);
    return done(key, `Saved reply: ${text.title}`, stamps);
  }
  if (action === 'ask-review') {
    const text = textFields(body, { guest: { label: 'name of the guest' }, email: { label: 'email' } });
    const email = emailOf(text.email) || refuse('Enter a valid email address.');
    if (contactsNow(cmd).some(c => c.email === email && c.unsubscribedAt)) refuse('This guest asked us not to write to them.', 409);
    const key = randomUUID();
    saveRecord(db, 'review-ask', key, { ...text, email, by: cmd.username, date: cmd.today }, cmd.now);
    return done(key, `Asked ${text.guest} for a review`, stamps);
  }
  const key = id(cmd);
  const row = read(cmd, MESSAGE, key);
  if (row.status === 'Closed') refuse('This message is closed.', 409);
  if (action === 'update') {
    write(cmd, MESSAGE, key, messageInput(body));
    return done(key, 'Message updated', stamps);
  }
  if (action === 'assign') {
    const { assigned } = textFields(body, { assigned: { label: 'person' } });
    write(cmd, MESSAGE, key, { assigned });
    return done(key, `Assigned to ${assigned}`, stamps);
  }
  if (action === 'reply') {
    const reply = clean(body.reply, 3000) || refuse('Write the reply.');
    write(cmd, MESSAGE, key, { reply, repliedAt: row.repliedAt || cmd.now, repliedBy: cmd.actorName, status: 'Replied', assigned: row.assigned || cmd.actorName });
    return done(key, 'Replied', stamps);
  }
  if (action === 'team') {
    if (row.teamRef) refuse(`This was already sent as ${row.teamRef}.`, 409);
    const { team, note } = textFields(body, { team: { label: 'team', options: Object.keys(TEAMS) }, note: { label: 'work the team should do', limit: 1500 } });
    // Services works on this same message, so one complaint never becomes two.
    if (team === SERVICES_TEAM) {
      const given = handOver(db, cmd.now, row.feeling);
      write(cmd, MESSAGE, key, { ...given, team, teamNote: note, ...(row.status === 'Replied' ? {} : { status: 'Sent to team' }) });
      cmd.later.push(async () => sendAlerts([{ users: servicesPeople(await accountList()), title: 'Guest message for Services', message: `${given.teamRef}: ${note}` }], cmd.username));
      return done(key, `Sent to ${team} as ${given.teamRef}`, [...stamps, 'services_records']);
    }
    const title = `Guest message: ${String(row.message).slice(0, 80)}`;
    const description = `${note}\n\n${row.source} · ${row.from}${row.rating ? ` · ${row.rating}/5` : ''}\n${row.message}\n\nMarketing ref ${key}`;
    const teamRef = (team === 'IT' ? 'TKT-' : 'REQ-') + Date.now();
    const priority = row.feeling === 'Negative' ? 'High' : 'Medium';
    if (team === 'IT') {
      putRow(db, 'tickets', { id: teamRef, title, desc: description, category: 'Website', priority, status: 'New', requester: cmd.actorName, dept: 'Marketing', requesterDept: 'Marketing', createdDate: cmd.today });
    } else {
      // The same record the Requests page makes, so the other department works on it there.
      const request = {
        id: teamRef, title, description, category: 'Guest feedback', targetDept: TEAMS[team], priority, status: 'Pending Department Approval', submittedBy: cmd.username, submittedName: cmd.actorName, submittedDept: 'Marketing', submittedId: '',
        managerName: '—', managerApproval: null, assignedTo: null, assignedName: '', assignedOfficer: null, officerName: '', deptHeadApproval: 'Not Required', date: cmd.now, resolvedDate: null, notes: '', type: 'request', comments: [], slaDeadline: null,
        history: [{ action: 'Created', user: cmd.username, userName: cmd.actorName, date: cmd.now, details: `Sent from the Marketing inbox (${key})` }],
      };
      db.run('INSERT INTO requests (id, data) VALUES (?, ?)', [teamRef, JSON.stringify(request)]);
    }
    write(cmd, MESSAGE, key, { team, teamRef, teamNote: note, ...(row.status === 'Replied' ? {} : { status: 'Sent to team' }) });
    return done(key, `Sent to ${team} as ${teamRef}`, [...stamps, team === 'IT' ? 'tickets' : 'requests']);
  }
  if (action === 'close') {
    write(cmd, MESSAGE, key, { status: 'Closed', closedAt: cmd.now });
    return done(key, 'Closed', stamps);
  }
  return refuse('Unknown action.');
};

/* ── Audiences and consent ─────────────────────────────────────────────── */

const AUDIENCE_FIELDS: Record<string, FieldRule> = {
  name: { label: 'audience name' }, builtFrom: { label: 'source', options: AUDIENCE_SOURCES }, rules: { label: 'rules', limit: 2000 }, language: { label: 'language', options: LANGUAGES, optional: true },
  topic: { label: 'consent topic', options: TOPICS }, refresh: { label: 'refresh', options: REFRESHES, optional: true },
};
function audienceInput(body: Row, draft: boolean): Row {
  const text = textFields(body, AUDIENCE_FIELDS, draft);
  if (!text.name) refuse('Enter the audience name.');
  const { error } = parseRules(text.rules);
  if (error && !draft) refuse(error);
  return { ...text, refresh: text.refresh || 'Every night' };
}
function addContacts(cmd: MarketingCommand, input: Row): number {
  const list = clean(cmd.body.contacts, 500000);
  if (!list) return 0;
  if (!PASTED_SOURCES.includes(String(input.builtFrom))) refuse('Contacts are pasted in only for Website form, Survey and Imported file. The other sources come from saved records.');
  const { contacts, bad } = parseContacts(list);
  if (bad.length) refuse(`${bad.length} line(s) have no valid email address, starting with "${bad[0].slice(0, 60)}".`);
  if (!contacts.length) refuse('No email address was found in the list.');
  const proof = clean(cmd.body.proof, 500);
  if (proof && !input.topic) refuse('Choose the consent topic this proof is for.');
  const known = new Map(records(cmd.db, 'contact').filter(c => c.source === input.builtFrom).map(c => [String(c.email), String(c.id)]));
  for (const contact of contacts) {
    const email = String(contact.email);
    const key = known.get(email) || randomUUID();
    saveRecord(cmd.db, 'contact', key, { ...contact, source: input.builtFrom, createdBy: cmd.username }, cmd.now);
    // Proof is saved per topic; it never lifts an earlier unsubscribe by itself.
    if (proof) saveRecord(cmd.db, 'consent', randomUUID(), { email, topic: input.topic, given: true, listed: true, proof, by: cmd.username, at: cmd.now }, cmd.now);
    known.set(email, key);
  }
  return contacts.length;
}
const contactsNow = (cmd: MarketingCommand) => contactsFrom(all(cmd, LEAD), all(cmd, PARTNER), records(cmd.db, 'contact'), records(cmd.db, 'consent'));

const audiences: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = stampsOf(AUDIENCE);
  if (action === 'create' || action === 'draft') {
    const input = audienceInput(body, action === 'draft');
    const key = newRef(cmd, AUDIENCE, 'AUD-');
    const added = addContacts(cmd, input);
    write(cmd, AUDIENCE, key, { ...input, ref: key, status: action === 'draft' ? 'Draft' : 'Pending Approval', owner: cmd.actorName, createdBy: cmd.username, refreshedAt: cmd.now, submittedAt: cmd.now });
    return done(key, `${input.name}${added ? ` · ${added} contact(s) added` : ''}`, stamps);
  }
  if (action === 'unsubscribe') {
    const email = emailOf(body.email) || refuse('Enter a valid email address.');
    saveRecord(db, 'consent', randomUUID(), { email, unsubscribed: true, by: cmd.username, at: cmd.now }, cmd.now);
    return done('unsubscribe', 'One contact unsubscribed from everything', stamps);
  }
  if (action === 'consent') {
    const email = emailOf(body.email) || refuse('Enter a valid email address.');
    const text = textFields(body, { topic: { label: 'topic', options: TOPICS }, answer: { label: 'answer', options: ['Yes, may write', 'No, stop this topic'] }, proof: { label: 'proof of consent', optional: true, limit: 500 } });
    const given = text.answer.startsWith('Yes');
    if (given && !text.proof) refuse('Write where the consent was given, for example "booking form, 3 Dec".');
    saveRecord(db, 'consent', randomUUID(), { email, topic: text.topic, given, proof: text.proof, by: cmd.username, at: cmd.now }, cmd.now);
    return done('consent', `${text.topic}: ${given ? 'consent saved' : 'stopped'} for one contact`, stamps);
  }
  const key = id(cmd);
  const row = read(cmd, AUDIENCE, key);
  const live = row.status === 'Live';
  if (action === 'update') {
    mayChange(cmd, row);
    const input = audienceInput(body, row.status === 'Draft');
    addContacts(cmd, input);
    // New rules or a new topic change who is written to, so a live audience goes back to the manager.
    const changed = ['builtFrom', 'rules', 'topic', 'language'].some(field => String(input[field] || '') !== String(row[field] || ''));
    write(cmd, AUDIENCE, key, { ...input, ...(live && changed ? { status: 'Pending Approval', submittedAt: cmd.now } : {}) });
    return done(key, String(input.name), stamps);
  }
  if (action === 'submit') {
    mayChange(cmd, row);
    if (!['Draft', 'Needs review'].includes(String(row.status))) refuse('This audience was already sent.', 409);
    audienceInput(row, false);
    write(cmd, AUDIENCE, key, { status: 'Pending Approval', submittedAt: cmd.now, decisionReason: '' });
    return done(key, 'Sent for approval', stamps);
  }
  if (DECISIONS.includes(action)) {
    if (row.status !== 'Pending Approval') refuse('This audience is not waiting for approval.', 409);
    const stop = decide(cmd, { store: AUDIENCE, type: 'Audience', title: String(row.name), row, owners: [row.owner], rejected: { status: 'Needs review' } });
    if (stop) return stop;
    const unproven = membersOf(row, contactsNow(cmd), cmd.today).filter(c => !c.proof).length;
    if (unproven) refuse(`${unproven} contact(s) have no proof of consent. Save the proof first.`, 409);
    write(cmd, AUDIENCE, key, { status: 'Live', approvedBy: cmd.actorName });
    return done(key, 'Approved and live', approvedStamps(AUDIENCE));
  }
  if (action === 'delete') return remove(cmd, AUDIENCE, row, row.status === 'Draft', 'Only a draft can be deleted.');
  if (action === 'refresh') {
    write(cmd, AUDIENCE, key, { refreshedAt: cmd.now });
    return done(key, 'Refreshed', stamps);
  }
  if (action === 'block') {
    mayChange(cmd, row);
    if (row.status === 'Needs review') refuse('This audience is already blocked.', 409);
    const reason = reasonOf(cmd);
    write(cmd, AUDIENCE, key, { status: 'Needs review', decisionReason: reason });
    return done(key, `Blocked: ${reason}`, stamps);
  }
  if (!live) refuse('Only a live audience can be used.', 409);
  if (action === 'use') {
    const campaign = read(cmd, CAMPAIGN, clean(body.campaignId, 140));
    if (['Completed', 'Cancelled'].includes(campaignStage(campaign, cmd.today))) refuse('This campaign is closed.', 409);
    write(cmd, CAMPAIGN, String(campaign.id), { audience: row.name });
    write(cmd, AUDIENCE, key, { lastUsed: cmd.today });
    return done(key, `Used in ${campaign.name}`, [...stamps, 'campaigns']);
  }
  if (action === 'exported') return done(key, 'Contact list exported', stamps);
  return refuse('Unknown action.');
};

/* ── Leads ─────────────────────────────────────────────────────────────── */

function leadInput(cmd: MarketingCommand, draft: boolean): Row {
  const { body } = cmd;
  const text = textFields(body, {
    company: { label: 'organisation' }, type: { label: 'type', options: LEAD_TYPES }, contact: { label: 'contact name' }, phone: { label: 'phone', limit: 40 }, email: { label: 'email', optional: true },
    interest: { label: 'interest' }, campaignId: { label: 'campaign', optional: true }, source: { label: 'source', optional: true },
  }, draft);
  if (!text.company) refuse('Enter the organisation.');
  if (text.email && !emailOf(text.email)) refuse('Enter a valid email address.');
  if (text.campaignId) read(cmd, CAMPAIGN, text.campaignId);
  const [firstName, ...rest] = text.contact.split(/\s+/);
  return {
    ...text, firstName, lastName: rest.join(' '), people: amountField(body.people, 'number of people', { optional: draft, max: 100000 }),
    estimatedValue: amountField(body.value, 'value', { optional: true }), preferredDate: dateField(body.preferredDate, 'preferred date'),
  };
}

const leads: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = stampsOf(LEAD);
  if (action === 'create' || action === 'draft') {
    const input = leadInput(cmd, action === 'draft');
    const key = randomUUID();
    write(cmd, LEAD, key, { ...input, status: 'New', owner: cmd.actorName, probability: 0, createdAt: cmd.now, updatedAt: cmd.now, createdBy: cmd.username, nextStep: 'Make the first contact', activity: [] });
    return done(key, String(input.company), stamps);
  }
  const key = id(cmd);
  const row = read(cmd, LEAD, key);
  const stage = leadStage(row);
  const closed = ['Won', 'Lost'].includes(stage);
  const patch = (data: Row) => write(cmd, LEAD, key, { ...data, updatedAt: cmd.now });
  const contacted = { lastContacted: cmd.now, firstContactAt: row.firstContactAt || cmd.now };
  if (action === 'update') { patch(leadInput(cmd, false)); return done(key, 'Lead updated', stamps); }
  if (action === 'delete') return remove(cmd, LEAD, row, stage === 'New', 'Only a new lead can be deleted. Mark it as lost instead.');
  if (action === 'won') {
    if (stage !== 'Quote sent') refuse('Send a quote before marking the lead as won.', 409);
    patch({ status: 'Closed Won', probability: 100, wonAt: cmd.now, nextStep: 'Create the booking' });
    if (row.quoteId) db.run("UPDATE crm_quotes SET status = 'Accepted' WHERE id = ?", [String(row.quoteId)]);
    return done(key, 'Won', [...stamps, 'crm_quotes']);
  }
  if (action === 'book') {
    if (stage !== 'Won') refuse('Only a won lead can be booked.', 409);
    if (row.bookedAt) refuse('This lead already has a booking.', 409);
    const date = dateField(body.date, 'visit date', true);
    const value = amountField(body.value, 'booking value');
    const campaign = row.campaignId ? queryById(db, 'campaigns', String(row.campaignId)) : null;
    const channel = campaign?.channel || 'Leads';
    saveRecord(db, 'booking', randomUUID(), { leadId: key, campaignId: row.campaignId || '', channel, firstChannel: channel, count: 1, people: row.people, value, date: cmd.today, visitDate: date, by: cmd.username, source: 'Lead' }, cmd.now);
    patch({ bookedAt: cmd.now, visitDate: date, nextStep: 'Booked' });
    return done(key, `Booked for ${date}`, [...stamps, 'marketing_records']);
  }
  if (closed) refuse('This lead is closed.', 409);
  if (action === 'log') {
    const text = textFields(body, { kind: { label: 'contact', options: LEAD_ACTIVITIES }, note: { label: 'note', optional: true, limit: 1000 }, nextStep: { label: 'next step', optional: true } });
    const ours = ['Call', 'Email', 'Visit'].includes(text.kind);
    patch({ activity: [...(Array.isArray(row.activity) ? row.activity : []), { kind: text.kind, note: text.note, date: cmd.now, by: cmd.username }], ...(text.nextStep ? { nextStep: text.nextStep } : {}),
      ...(ours ? { ...contacted, ...(stage === 'New' ? { status: 'Contacted', probability: 10 } : {}) } : {}) });
    return done(key, [text.kind, text.note].filter(Boolean).join(': '), stamps);
  }
  if (action === 'quote') {
    const total = amountField(body.amount, 'quote amount') || refuse('Enter the quote amount.');
    const validUntil = dateField(body.validUntil, 'valid until date', true);
    if (validUntil < cmd.today) refuse('The quote must stay valid until today or later.');
    const { note } = textFields(body, { note: { label: 'offer details', limit: 1500 } });
    // The amount the guest pays includes 5% VAT.
    const subtotal = Math.round(total / 1.05 * 100) / 100;
    const quoteId = randomUUID();
    putRow(db, 'crm_quotes', {
      id: quoteId, opportunityId: key, customerName: row.contact || [row.firstName, row.lastName].filter(Boolean).join(' '), customerCompany: row.company, items: JSON.stringify([{ description: note, quantity: 1, unitPrice: subtotal, total: subtotal }]),
      subtotal, taxAmount: Math.round((total - subtotal) * 100) / 100, total, currency: 'AED', status: 'Sent', validUntil, createdBy: cmd.username, createdAt: cmd.now, sentAt: cmd.now,
    });
    patch({ status: 'Proposal', probability: 50, estimatedValue: total, quoteId, quotedAt: cmd.now, nextStep: 'Follow up on the quote', ...contacted });
    return done(key, `Quote for ${aed(total)} sent`, [...stamps, 'crm_quotes']);
  }
  if (action === 'lost') {
    const lostReason = reasonOf(cmd);
    patch({ status: 'Closed Lost', probability: 0, lostReason, lostAt: cmd.now, nextStep: '' });
    if (row.quoteId) db.run("UPDATE crm_quotes SET status = 'Declined' WHERE id = ?", [String(row.quoteId)]);
    return done(key, `Lost: ${lostReason}`, [...stamps, 'crm_quotes']);
  }
  return refuse('Unknown action.');
};

/* ── Marketing requests ────────────────────────────────────────────────── */

const requests: Handler = cmd => {
  const { action, body } = cmd;
  const stamps = stampsOf(REQUEST);
  const input = (from: Row, draft: boolean): Row => {
    const text = textFields(from, { type: { label: 'type', options: REQUEST_TYPES }, title: { label: 'title' }, dept: { label: 'department', optional: true }, sizes: { label: 'sizes', optional: true }, brief: { label: 'brief', limit: 4000 } }, draft);
    if (!text.title) refuse('Enter the title.');
    return { ...text, dept: text.dept || 'Marketing', purpose: text.brief, deliverables: text.sizes, requiredDate: dateField(from.requiredDate, 'needed by date', !draft) };
  };
  if (action === 'create' || action === 'draft') {
    const fields = input(body, action === 'draft');
    const key = newRef(cmd, REQUEST, 'MR-');
    write(cmd, REQUEST, key, { ...fields, ref: key, status: action === 'draft' ? 'Draft' : 'Submitted', requester: cmd.actorName, priority: 'Medium', version: 0, hours: 0, createdBy: cmd.username, createdAt: cmd.now });
    saveMarketingFiles(cmd, body.files, key);
    return done(key, String(fields.title), stamps);
  }
  const key = id(cmd);
  const row = read(cmd, REQUEST, key);
  const status = String(row.status);
  if (['Completed', 'Rejected'].includes(status)) refuse('This request is closed.', 409);
  if (action === 'update') {
    mayChange(cmd, row, row.assignedTo);
    const fields = input(body, status === 'Draft');
    write(cmd, REQUEST, key, fields);
    saveMarketingFiles(cmd, body.files, key);
    return done(key, String(fields.title), stamps);
  }
  if (action === 'submit') {
    if (status !== 'Draft') refuse('This request was already sent.', 409);
    mayChange(cmd, row);
    input({ ...row, brief: row.brief || row.purpose }, false);
    write(cmd, REQUEST, key, { status: 'Submitted' });
    return done(key, 'Submitted', stamps);
  }
  if (action === 'delete') return remove(cmd, REQUEST, row, status === 'Draft', 'Only a draft can be deleted.');
  if (action === 'accept') {
    if (!['Submitted', 'Under Review', 'Approved'].includes(status)) refuse('Only a submitted request can be accepted.', 409);
    const { assignedTo } = textFields(body, { assignedTo: { label: 'designer' } });
    write(cmd, REQUEST, key, { status: 'In Progress', assignedTo, acceptedAt: cmd.now });
    return done(key, `Accepted for ${assignedTo}`, stamps);
  }
  if (action === 'reject') {
    managerOnly(cmd);
    const reason = reasonOf(cmd);
    write(cmd, REQUEST, key, { status: 'Rejected', decisionReason: reason, closedAt: cmd.now });
    return done(key, `Rejected: ${reason}`, stamps);
  }
  if (!['In Progress', 'Assigned', 'Waiting for feedback'].includes(status)) refuse('Accept the request first.', 409);
  mayChange(cmd, row, row.assignedTo);
  if (action === 'version') {
    const version = num(row.version) + 1;
    if (!saveMarketingFiles(cmd, body.files, key)) refuse('Choose the file of this version.');
    write(cmd, REQUEST, key, { status: 'Waiting for feedback', version, hours: num(row.hours) + amountField(body.hours, 'hours spent', { optional: true, max: 1000 }) });
    return done(key, `Version ${version} uploaded`, stamps);
  }
  if (action === 'feedback') {
    if (status !== 'Waiting for feedback') refuse('Upload a version first.', 409);
    const feedback = clean(body.feedback, 2000) || refuse('Write the feedback.');
    write(cmd, REQUEST, key, { status: 'In Progress', feedback });
    return done(key, `Feedback: ${feedback}`, stamps);
  }
  if (action === 'finish') {
    if (!num(row.version)) refuse('Upload a version before marking it done.', 409);
    write(cmd, REQUEST, key, { status: 'Completed', completedAt: cmd.now, closedAt: cmd.now });
    return done(key, 'Done', stamps);
  }
  return refuse('Unknown action.');
};

/* ── Media library ─────────────────────────────────────────────────────── */

const media: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = stampsOf(MEDIA);
  const input = (from: Row, draft = false): Row => {
    const text = textFields(from, {
      name: { label: 'title' }, kind: { label: 'type', options: MEDIA_TYPES }, place: { label: 'place', optional: true }, tags: { label: 'tags', optional: true, limit: 500 },
      rights: { label: 'rights', options: MEDIA_RIGHTS }, people: { label: 'people in it', optional: true },
    }, draft);
    if (!text.name) refuse('Enter the title.');
    const expiry = dateField(from.expiry, 'rights end date');
    if (text.rights === 'Licensed' && !expiry && !draft) refuse('Enter when the licence ends.');
    return { ...text, expiry };
  };
  const create = (fields: Row, status: string) => {
    const key = newRef(cmd, MEDIA, 'AST-');
    write(cmd, MEDIA, key, { ...fields, ref: key, status, archived: 0, uploadedBy: cmd.actorName, uploadDate: cmd.today, createdBy: cmd.username, usedIn: [] });
    if (!saveMarketingFiles(cmd, body.files, key, true) && status !== 'Draft') refuse('Choose the file.');
    return done(key, String(fields.name), stamps);
  };
  if (action === 'create') return create(input(body), 'Waiting approval');
  if (action === 'draft') return create(input(body, true), 'Draft');
  if (action === 'ask') {
    const text = textFields(body, { name: { label: 'photo title' }, guest: { label: 'name of the guest' }, contact: { label: 'email or phone' } });
    return create({ ...text, kind: 'Photo', people: text.guest }, 'Permission asked');
  }
  const key = id(cmd);
  const row = read(cmd, MEDIA, key);
  const status = mediaStage(row, cmd.today);
  const approved = ['Approved', 'Rights expiring', 'Expired'].includes(status);
  if (action === 'download') {
    saveRecord(db, 'download', randomUUID(), { mediaId: key, by: cmd.username, date: cmd.today }, cmd.now);
    return done(key, 'Downloaded', ['marketing_records']);
  }
  if (action === 'update') {
    mayChange(cmd, row, row.uploadedBy);
    if (status === 'Archived') refuse('An archived asset cannot be changed.', 409);
    const fields = input(body, ['Draft', 'Permission asked'].includes(status));
    // Changed rights or a new file are checked by the manager again.
    const again = approved && (anyFiles(cmd) || fields.rights !== row.rights || String(fields.expiry || '') !== String(row.expiry || ''));
    write(cmd, MEDIA, key, { ...fields, ...(again ? { status: 'Waiting approval' } : {}) });
    saveMarketingFiles(cmd, body.files, key, true);
    return done(key, String(fields.name), stamps);
  }
  if (action === 'submit') {
    mayChange(cmd, row, row.uploadedBy);
    if (status !== 'Draft') refuse('This asset was already sent.', 409);
    input(row);
    if (!hasFiles(db, key)) refuse('Add the file first.', 409);
    write(cmd, MEDIA, key, { status: 'Waiting approval' });
    return done(key, 'Sent for approval', stamps);
  }
  if (action === 'permission') {
    if (status !== 'Permission asked') refuse('No permission is waiting for this photo.', 409);
    const { proof } = textFields(body, { proof: { label: 'way the guest agreed', limit: 500 } });
    write(cmd, MEDIA, key, { status: 'Waiting approval', rights: 'Guest permission saved', copyrightInfo: proof });
    return done(key, `Guest permission saved: ${proof}`, stamps);
  }
  if (DECISIONS.includes(action)) {
    if (status !== 'Waiting approval') refuse('This asset is not waiting for approval.', 409);
    const stop = decide(cmd, { store: MEDIA, type: 'Media', title: String(row.name), row, owners: [row.uploadedBy], rejected: { archived: 1 } });
    if (stop) return stop;
    write(cmd, MEDIA, key, { status: 'Approved', approvedBy: cmd.actorName });
    return done(key, 'Approved', approvedStamps(MEDIA));
  }
  if (action === 'delete') return remove(cmd, MEDIA, row, ['Draft', 'Permission asked'].includes(status), 'Archive this asset instead of deleting it.');
  if (!approved) refuse('Approve the asset first.', 409);
  if (action === 'archive') {
    mayChange(cmd, row, row.uploadedBy);
    write(cmd, MEDIA, key, { archived: 1 });
    return done(key, 'Archived', stamps);
  }
  if (action === 'use') {
    if (status === 'Expired') refuse('The rights of this asset have ended. Renew them first.', 409);
    const campaign = read(cmd, CAMPAIGN, clean(body.campaignId, 140));
    const usedIn = Array.isArray(row.usedIn) ? row.usedIn : [];
    if (!usedIn.includes(campaign.id)) write(cmd, MEDIA, key, { usedIn: [...usedIn, campaign.id] });
    return done(key, `Used in ${campaign.name}`, stamps);
  }
  if (action === 'renew') {
    managerOnly(cmd);
    const expiry = dateField(body.expiry, 'new end date', true);
    if (expiry <= cmd.today) refuse('The new end date must be in the future.');
    const { proof } = textFields(body, { proof: { label: 'proof of the renewal', limit: 500 } });
    write(cmd, MEDIA, key, { expiry, copyrightInfo: proof });
    return done(key, `Rights renewed until ${expiry}`, stamps);
  }
  return refuse('Unknown action.');
};

/* ── Spend and budget transfers ────────────────────────────────────────── */

const spend: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = stampsOf(EXPENSE);
  const input = (from: Row, draft: boolean): Row => {
    const text = textFields(from, { campaignId: { label: 'campaign' }, category: { label: 'budget line', options: BUDGET_LINES }, vendor: { label: 'supplier' }, description: { label: 'description', optional: true, limit: 1500 } }, draft);
    const campaign = text.campaignId ? read(cmd, CAMPAIGN, text.campaignId) : null;
    if (campaign && !['Approved', 'Live', 'Paused', 'Completed'].includes(campaignStage(campaign, cmd.today))) refuse('This campaign is not approved yet.', 409);
    const amount = amountField(from.amount, 'amount', { optional: draft });
    if (!amount && !draft) refuse('Enter an amount above zero.');
    return { ...text, campaignName: campaign?.name || '', amount, total: amount, currency: 'AED', date: dateField(from.date, 'date', !draft) };
  };
  const label = (fields: Row) => [fields.vendor, aed(fields.amount)].filter(Boolean).join(' · ');
  if (action === 'create' || action === 'draft') {
    const fields = input(body, action === 'draft');
    const key = newRef(cmd, EXPENSE, 'MEX-');
    write(cmd, EXPENSE, key, { ...fields, ref: key, status: action === 'draft' ? 'Draft' : 'Submitted', paymentStatus: 'Unpaid', submittedBy: cmd.actorName, createdBy: cmd.username, createdAt: cmd.now });
    if (!saveMarketingFiles(cmd, body.files, key) && action === 'create') refuse('Attach the quotation or invoice.');
    return done(key, label(fields), stamps);
  }
  const key = id(cmd);
  const row = expenseRows(db).find(item => item.id === key) || refuse('Expense not found.', 404);
  const stage = String(row.stage);
  if (action === 'update') {
    mayChange(cmd, row);
    if (!['Draft', 'Submitted'].includes(stage)) refuse('An approved expense cannot be changed.', 409);
    const fields = input(body, stage === 'Draft');
    write(cmd, EXPENSE, key, fields);
    saveMarketingFiles(cmd, body.files, key);
    return done(key, label(fields), stamps);
  }
  if (action === 'submit') {
    mayChange(cmd, row);
    if (stage !== 'Draft') refuse('This expense was already sent.', 409);
    input(row, false);
    if (!hasFiles(db, key)) refuse('Attach the quotation or invoice first.', 409);
    write(cmd, EXPENSE, key, { status: 'Submitted', decisionReason: '' });
    return done(key, 'Submitted', stamps);
  }
  if (action === 'delete') return remove(cmd, EXPENSE, row, stage === 'Draft', 'Only a draft can be deleted.');
  if (DECISIONS.includes(action)) {
    if (stage !== 'Submitted') refuse('This expense is not waiting for approval.', 409);
    const amount = num(row.amount);
    const stop = decide(cmd, { store: EXPENSE, type: 'Expense', title: `${row.vendor}: ${row.description || row.campaignName}`, amount, row, owners: [row.submittedBy] });
    if (stop) return stop;
    // Money an approved campaign already keeps on this line pays its own expenses first.
    const campaign = tableRows(db, 'campaigns').find(item => item.id === row.campaignId);
    fundCheck(cmd, row.category, amount, campaign?.line === row.category && campaign ? campaignReserve(campaign, expenseRows(db), cmd.today) : 0, String(row.date));
    write(cmd, EXPENSE, key, { status: 'Approved', approver: cmd.actorName, approvedAt: cmd.now });
    return done(key, `Approved · ${aed(amount)} reserved`, approvedStamps(EXPENSE));
  }
  if (action === 'lpo') {
    if (stage !== 'Approved') refuse('Only an approved expense can go to Finance for its LPO.', 409);
    const amount = num(row.amount);
    const purchaseId = 'PR-' + randomUUID();
    // Finance approves the purchase against its own Marketing budget, orders it and pays it in its own screens.
    const purchase: PurchaseRequest = {
      id: purchaseId, itemName: `${row.vendor}: ${row.campaignName}`, description: String(row.description || row.campaignName || ''), quantity: 1, estimatedCost: amount, totalCost: amount,
      department: 'Marketing', priority: 'Medium', status: 'Pending Manager Approval', requestedBy: cmd.actorName, requestedDate: cmd.today, approvedBy: '', approvedDate: '', attachments: [], notes: `Marketing expense ${key}, approved by ${row.approver}`,
    };
    putRow(db, 'purchase_requests', purchaseCodec.toRow(purchase) as Row);
    write(cmd, EXPENSE, key, { purchaseId });
    return done(key, 'Sent to Finance for the LPO', [...stamps, 'purchase_requests']);
  }
  if (action === 'invoice') {
    if (!['LPO issued', 'Paid'].includes(stage)) refuse('The invoice is recorded after Finance issues the LPO.', 409);
    const { invoiceNo } = textFields(body, { invoiceNo: { label: 'invoice number', limit: 80 } });
    const invoiceDate = dateField(body.date, 'invoice date', true);
    if (!saveMarketingFiles(cmd, body.files, key) && !row.invoiceNo) refuse('Attach the invoice.');
    write(cmd, EXPENSE, key, { invoiceNo, invoiceDate });
    return done(key, `Invoice ${invoiceNo} recorded`, stamps);
  }
  return refuse('Unknown action.');
};

const FROM_FINANCE = 'Finance budget';
const transfers: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['marketing_records', 'marketing_budgets'];
  const year = cmd.today.slice(0, 4);
  /** New money may not pass what Finance gave Marketing; a move may not pass the free money of its line. */
  const check = (from: string, amount: number) => {
    if (from !== FROM_FINANCE) return fundCheck(cmd, from, amount);
    const given = financeBudget(db, year);
    if (!given) refuse(`Finance has no active Marketing budget for ${year}. Finance must add it first.`, 409);
    const left = given - linesNow(db, year, cmd.today).reduce((sum, line) => sum + line.approved, 0);
    if (amount > left) refuse(`The Marketing budget in Finance has ${aed(Math.max(0, left))} left to give.`, 409);
  };
  if (action === 'create') {
    const text = textFields(body, { from: { label: 'budget to take from', options: [FROM_FINANCE, ...BUDGET_LINES] }, to: { label: 'budget line', options: BUDGET_LINES }, reason: { label: 'reason', limit: 1000 } });
    if (text.from === text.to) refuse('Choose two different budget lines.');
    const amount = amountField(body.amount, 'amount') || refuse('Enter an amount above zero.');
    check(text.from, amount);
    const key = newRef(cmd, TRANSFER, 'MBT-');
    write(cmd, TRANSFER, key, { ...text, ref: key, amount, status: 'Pending Approval', stage: text.from === FROM_FINANCE ? 'Finance' : 'Marketing Manager', createdBy: cmd.username, submittedAt: cmd.now });
    return done(key, `${aed(amount)} from ${text.from} to ${text.to}`, stamps);
  }
  const key = id(cmd);
  const row = read(cmd, TRANSFER, key);
  if (!DECISIONS.includes(action)) refuse('Unknown action.');
  if (row.status !== 'Pending Approval') refuse('This transfer was already decided.', 409);
  const amount = num(row.amount);
  const stop = decide(cmd, { store: TRANSFER, type: 'Budget transfer', title: `${row.from} to ${row.to}`, amount, row, stage: String(row.stage), returned: { status: 'Returned' } });
  if (stop) return stop;
  check(String(row.from), amount);
  const lines = tableRows(db, 'marketing_budgets').filter(item => String(item.year) === year && item.status === 'Approved');
  const move = (line: string, change: number) => {
    const old = lines.find(item => item.category === line);
    saveRow(db, 'marketing_budgets', String(old?.id || randomUUID()), {
      year, category: line, status: 'Approved', type: 'Line', approved: num(old?.approved) + change, requestedBy: old?.requestedBy || row.createdBy, approvedBy: cmd.actorName, createdAt: old?.createdAt || cmd.now,
    });
  };
  if (row.from !== FROM_FINANCE) move(String(row.from), -amount);
  move(String(row.to), amount);
  write(cmd, TRANSFER, key, { status: 'Approved', stage: '', approvedBy: cmd.actorName, approvedAt: cmd.now });
  return done(key, `${aed(amount)} moved to ${row.to}`, [...stamps, 'marketing_approvals']);
};

/* ── Partners ──────────────────────────────────────────────────────────── */

const partners: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = stampsOf(PARTNER);
  const input = (from: Row, draft: boolean): Row => {
    const text = textFields(from, { name: { label: 'partner name' }, category: { label: 'kind', options: PARTNER_KINDS }, services: { label: 'service', limit: 500 }, contactPerson: { label: 'contact' }, email: { label: 'email', optional: true } }, draft);
    if (!text.name) refuse('Enter the partner name.');
    if (text.email && !emailOf(text.email)) refuse('Enter a valid email address.');
    return { ...text, followers: amountField(from.followers, 'followers', { optional: true }), contractExpiry: dateField(from.contractExpiry, 'contract end date') };
  };
  if (action === 'create' || action === 'draft') {
    const fields = input(body, action === 'draft');
    if (all(cmd, PARTNER).some(p => String(p.name).toLowerCase() === String(fields.name).toLowerCase())) refuse('This partner is already in the list.', 409);
    const key = newRef(cmd, PARTNER, 'PTN-');
    write(cmd, PARTNER, key, { ...fields, ref: key, status: action === 'draft' ? 'Draft' : 'Under review', createdBy: cmd.username, createdAt: cmd.now });
    saveMarketingFiles(cmd, body.files, key);
    return done(key, String(fields.name), stamps);
  }
  const key = id(cmd);
  const row = read(cmd, PARTNER, key);
  const status = String(row.status || 'Under review');
  if (action === 'update') {
    mayChange(cmd, row);
    const fields = input(body, status === 'Draft');
    write(cmd, PARTNER, key, fields);
    saveMarketingFiles(cmd, body.files, key);
    return done(key, String(fields.name), stamps);
  }
  if (action === 'submit') {
    mayChange(cmd, row);
    if (status !== 'Draft') refuse('This partner was already sent.', 409);
    input(row, false);
    write(cmd, PARTNER, key, { status: 'Under review' });
    return done(key, 'Sent for review', stamps);
  }
  if (action === 'delete') return remove(cmd, PARTNER, row, status === 'Draft', 'Only a draft can be deleted. Make the partner inactive instead.');
  if (DECISIONS.includes(action)) {
    if (status !== 'Under review') refuse('This partner is not under review.', 409);
    const stop = decide(cmd, { store: PARTNER, type: 'Partner', title: String(row.name), row, rejected: { status: 'Inactive' } });
    if (stop) return stop;
    write(cmd, PARTNER, key, { status: 'Approved', approvedBy: cmd.actorName });
    return done(key, 'Approved', approvedStamps(PARTNER));
  }
  if (action === 'active') {
    managerOnly(cmd);
    const next = status === 'Inactive' ? 'Under review' : 'Inactive';
    write(cmd, PARTNER, key, { status: next });
    return done(key, next, stamps);
  }
  if (action === 'renew') {
    managerOnly(cmd);
    const contractExpiry = dateField(body.expiry, 'new end date', true);
    if (contractExpiry <= cmd.today) refuse('The new end date must be in the future.');
    write(cmd, PARTNER, key, { contractExpiry });
    saveMarketingFiles(cmd, body.files, key);
    return done(key, `Contract renewed until ${contractExpiry}`, stamps);
  }
  if (action === 'job') {
    if (status !== 'Approved') refuse('Only an approved partner can be booked.', 409);
    if (row.contractExpiry && String(row.contractExpiry) < cmd.today) refuse('The contract of this partner has ended. Renew it first.', 409);
    const text = textFields(body, { work: { label: 'work', limit: 500 }, campaignId: { label: 'campaign', optional: true } });
    if (text.campaignId) read(cmd, CAMPAIGN, text.campaignId);
    const date = dateField(body.date, 'date', true);
    const jobId = nextNumber(db, records(db, 'job').map(job => job.id), 'JOB-');
    saveRecord(db, 'job', jobId, { ...text, partnerId: key, date, cost: amountField(body.cost, 'cost', { optional: true }), status: 'Booked', by: cmd.username }, cmd.now);
    return done(key, `${jobId} booked: ${text.work}`, ['marketing_records']);
  }
  if (action === 'rate') {
    const job = records(db, 'job').find(item => item.id === clean(body.jobId, 60) && item.partnerId === key) || refuse('Choose the job.');
    const rating = amountField(body.rating, 'rating', { max: 5 });
    if (rating < 1 || !Number.isInteger(rating)) refuse('Enter a rating from 1 to 5.');
    const disclosure = clean(body.disclosure, 20);
    if (row.category === 'Influencer' && !['Yes', 'No'].includes(disclosure)) refuse('Say whether the posts carried the #ad label.');
    saveRecord(db, 'job', String(job.id), { rating, bookings: amountField(body.bookings, 'bookings', { optional: true, max: 1e6 }), disclosure, status: 'Done', ratedBy: cmd.username }, cmd.now);
    return done(key, `${job.id} rated ${rating} of 5`, ['marketing_records']);
  }
  return refuse('Unknown action.');
};

/* ── Reports, monthly figures, settings, documents and comments ────────── */

const reports: Handler = cmd => {
  const { action, body, db } = cmd;
  const stamps = ['marketing_records'];
  if (action === 'figure') {
    const text = textFields(body, { figure: { label: 'figure', limit: 60 }, month: { label: 'month', limit: 7 } });
    if (!/^(Google|TripAdvisor) rating$|^Followers · [A-Za-z]+$/.test(text.figure)) refuse('Choose a valid figure.');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(text.month) || text.month > cmd.today.slice(0, 7)) refuse('Enter the month as YYYY-MM, not in the future.');
    const value = amountField(body.value, 'value', { max: text.figure.endsWith('rating') ? 5 : 1e9 });
    const key = `figure:${text.figure}:${text.month}`;
    saveRecord(db, 'figure', key, { ...text, value, by: cmd.username }, cmd.now);
    return done(key, `${text.figure} ${text.month}: ${value}`, stamps);
  }
  if (action === 'create' || action === 'draft') {
    const input = textFields(body, { name: { label: 'report name' }, source: { label: 'subject', options: REPORT_SOURCES }, owner: { label: 'owner', optional: true }, schedule: { label: 'schedule', options: SCHEDULES, optional: true } });
    const key = nextNumber(db, records(db, 'report').map(row => row.id), 'MRP-');
    saveRecord(db, 'report', key, { ...input, owner: input.owner || cmd.actorName, schedule: input.schedule || 'On demand', draft: action === 'draft', createdBy: cmd.username }, cmd.now);
    return done(key, input.name, stamps);
  }
  const key = id(cmd);
  const own = key.startsWith('MRP-');
  const saved = records(db, 'report').find(row => row.id === key);
  if (!saved && !REPORT_SOURCES.includes(key)) refuse('Report not found.', 404);
  if (action === 'run') {
    saveRecord(db, 'report', key, { lastRun: cmd.now, lastRunBy: cmd.actorName, draft: false }, cmd.now);
    return done(key, 'Report run', stamps);
  }
  if (!cmd.manager && !(own && saved && (isActor(cmd, saved.createdBy) || isActor(cmd, saved.owner)))) refuse('Only the report owner or the Marketing Manager can change this report.', 403);
  if (action === 'update' || action === 'schedule') {
    const rules: Record<string, FieldRule> = { schedule: { label: 'schedule', options: SCHEDULES } };
    if (action === 'update') rules.owner = { label: 'owner', optional: true };
    if (action === 'update' && own) rules.name = { label: 'report name' };
    const text = textFields(body, rules);
    saveRecord(db, 'report', key, text, cmd.now);
    return done(key, `Schedule: ${text.schedule}`, stamps);
  }
  if (action === 'delete') {
    if (!own) refuse('A standing report cannot be deleted.', 409);
    db.run("DELETE FROM marketing_records WHERE id = ? AND kind = 'report'", [key]);
    return done(key, `Deleted: ${saved?.name}`, stamps);
  }
  return refuse('Unknown action.');
};

const LOGO = 'settings:logo';
const settings: Handler = cmd => {
  managerOnly(cmd);
  const { body, db } = cmd;
  if (cmd.action !== 'save') refuse('Unknown action.');
  const primaryColour = clean(body.primaryColour, 7);
  if (!/^#[0-9a-f]{6}$/i.test(primaryColour)) refuse('Enter the colour as #RRGGBB.');
  let stored: Row = {};
  try { stored = JSON.parse(String(queryById(db, 'marketing_settings', 'default')?.data || '{}')) || {}; } catch { /* start again */ }
  const next: Row = {
    primaryColour, hashtags: clean(body.hashtags, 500), campaignApprover: 'Marketing manager', financeAbove: amountField(body.financeAbove, 'Finance review amount'),
    postsNeedApproval: String(body.postsNeedApproval) === 'true',
  };
  putRow(db, 'marketing_settings', { id: 'default', data: JSON.stringify({ ...stored, ...next }) });
  if (anyFiles(cmd)) {
    db.run('DELETE FROM marketing_files WHERE recordId = ?', [LOGO]);
    saveMarketingFiles(cmd, body.files, LOGO);
  }
  return done('settings', Object.entries(next).filter(([key, value]) => stored[key] !== value).map(([key, value]) => `${key}: ${value}`).join(', ') || (anyFiles(cmd) ? 'New logo' : 'No change'), ['marketing_settings']);
};

const notes: Handler = cmd => {
  const recordId = clean(cmd.body.recordId, 140) || refuse('Select a record.');
  const known = REPORT_SOURCES.includes(recordId) || records(cmd.db, 'report').some(row => row.id === recordId)
    || STORES.some(store => store.table ? queryById(cmd.db, store.table, recordId) : records(cmd.db, store.kind!).some(row => row.id === recordId));
  if (!known) refuse('Record not found.', 404);
  if (cmd.action === 'comment') {
    const text = clean(cmd.body.text, 2000) || refuse('Write a comment.');
    saveRecord(cmd.db, 'comment', randomUUID(), { recordId, text, who: cmd.actorName, date: cmd.now }, cmd.now);
    return done(recordId, 'Comment added', ['marketing_records']);
  }
  if (cmd.action === 'attach') {
    const count = saveMarketingFiles(cmd, cmd.body.files, recordId, true) || refuse('Choose a file.');
    return done(recordId, `${count} file(s) added`, ['marketing_records']);
  }
  return refuse('Unknown action.');
};

export const MARKETING_HANDLERS: Record<string, Handler> = { campaigns, content, inbox, audiences, leads, requests, media, spend, transfers, partners, reports, settings, notes };
