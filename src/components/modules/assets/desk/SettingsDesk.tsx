'use client';

import { useMemo, useState } from 'react';
import { Card, Facts } from '@/components/proto-v2/desk';
import type { Kpi } from '@/components/proto-v2/types';
import { licenceState, partToBuy } from '@/lib/asset-care-rules';
import {
  assetStage, CATEGORIES, CHECKLISTS, CONDITIONS, COVER_TYPES, DISPOSAL_METHODS, DISPOSAL_REASONS, ENDING_DAYS, EXPIRY_STAGES, expiryStage, groupOf, holderOf, inspectionWaiting, isSafety, jobLate,
  MANAGER, METERS, num, PRIORITIES, REPAIR_LIMIT, requestStage, SAFETY, SAFETY_DAYS, safetyWarnings, STAGES, SUPERVISOR, TEXTILE_YEARS, text, USE_STAGES, type Row,
} from '@/lib/asset-rules';
import { modulePath, navigateTo } from '@/lib/erp-routes';
import { money, plural, stampText } from '../../projects/shared';
import { Actions, Btn, DeskPage, Grid, List, MiniTable, Pill, Section, Tip, useDesk, type ListItem, type Report } from './shared';

/* Assets · Settings & Automation: how tag numbers are made, who says yes, what the ERP does by itself and who may do what.
   Everything here is read from the rules the ERP runs today and the live register; the QR address is the one value the Assets manager changes here. */

type Desk = ReturnType<typeof useDesk>;

/** The tag prefix of each group, the same list the server numbers new items with. */
const PREFIX: Record<string, string> = { [SAFETY]: 'LS-', Boats: 'BT-', Vehicles: 'VH-', Generators: 'GN-', Radios: 'RD-', IT: 'IT-', Camping: 'CP-', Furniture: 'FN-' };
const prefixOf = (group: string) => PREFIX[group] || 'TL-';
/** The next tag of a group: the highest number in use plus one, four digits. */
function nextTag(assets: Row[], group: string) {
  const prefix = prefixOf(group);
  const top = assets.reduce((max, a) => { const tag = text(a.assetTag); const n = tag.startsWith(prefix) ? Number(tag.slice(prefix.length)) : NaN; return Number.isInteger(n) ? Math.max(max, n) : max; }, 0);
  return { prefix, number: String(top + 1).padStart(4, '0') };
}
const CHECKS_BY_GROUP: Record<string, string> = { [SAFETY]: 'CHK-SAFETY', Boats: 'CHK-BOAT', Vehicles: 'CHK-VEHICLE', Generators: 'CHK-GENERATOR' };

/** Who says yes, as the approval engine decides it today. */
interface Path { kind: string; when: string; steps: { label: string; tone?: string }[] }
const PATHS: Path[] = [
  { kind: 'Borrow gear', when: 'Any amount', steps: [{ label: 'Line manager' }, { label: MANAGER }] },
  { kind: 'Borrow life-safety gear', when: 'Any amount', steps: [{ label: 'Line manager' }, { label: MANAGER }, { label: 'Check in date needed', tone: 'cr' }] },
  { kind: 'Repair', when: `Up to ${money(REPAIR_LIMIT)}`, steps: [{ label: 'No approval: the Assets team goes ahead' }] },
  { kind: 'Repair', when: `Over ${money(REPAIR_LIMIT)}`, steps: [{ label: 'Line manager' }, { label: MANAGER }] },
  { kind: 'Move to another site', when: 'Any amount', steps: [{ label: 'Line manager' }, { label: MANAGER }] },
  { kind: 'Sell, scrap or give away', when: 'Any amount', steps: [{ label: MANAGER }] },
  { kind: 'Close a damage record', when: 'Any amount', steps: [{ label: MANAGER }] },
];
const Ladder = ({ paths }: { paths: Path[] }) => (
  <div className="zz-lad">
    {paths.map(p => <div key={`${p.kind}${p.when}`}><em>{p.kind}<small>{p.when}</small></em><ol>{p.steps.map(s => <li key={s.label} className={s.tone ?? ''}>{s.label}</li>)}</ol></div>)}
  </div>
);

export default function SettingsDesk({ tab }: { tab: string }) {
  const desk = useDesk('settings');
  const { assets: page } = desk;
  const { data, today, live } = page;
  const month = today.slice(0, 7);

  const kpis = useMemo((): Kpi[] | undefined => {
    if (tab !== 'categories') return undefined;
    const used = new Set(live.map(groupOf));
    const changes = data.history.filter(h => text(h.date).startsWith(month));
    const waiting = data.approvals.filter(a => a.status === 'Waiting').length;
    return [
      { label: 'Groups', value: String(CATEGORIES.length), note: `${used.size} in use · 1 life-safety`, tone: 'ok', icon: 'layers' },
      { label: 'Rules the ERP runs', value: String(AUTOMATIONS), note: 'Every day, by itself', tone: 'ok', icon: 'settings' },
      { label: 'Approval paths', value: String(PATHS.length), note: waiting ? `${plural(waiting, 'request')} waiting now` : 'Nothing waiting now', tone: waiting ? 'at' : 'ok', icon: 'route' },
      { label: 'Changes this month', value: changes.length.toLocaleString('en-US'), note: 'Each with who and when', tone: 'nu', icon: 'history' },
    ];
  }, [tab, live, data.history, data.approvals, month]);

  const report: Report = {
    title: 'Asset groups and their rules', headers: ['Group', 'Tag prefix', 'Items', 'Measured by', 'Regular check'],
    rows: CATEGORIES.map(g => [g, prefixOf(g), live.filter(a => groupOf(a) === g).length, METERS[g] || '—', CHECKLISTS.find(c => c.id === CHECKS_BY_GROUP[g])?.name || '—']),
  };
  const buttons = [{ label: 'See the audit trail', icon: 'history' as const, run: () => navigateTo('/assets/reports?tab=audit') }];
  return (
    <DeskPage page="settings" tab={tab} assets={page} kpis={kpis} report={report} buttons={buttons} windows={desk.windows}>
      {tab === 'approvals' ? <ApprovalsTab desk={desk} /> : tab === 'automation' ? <AutomationTab desk={desk} /> : tab === 'roles' ? <RolesTab desk={desk} /> : <CategoriesTab desk={desk} />}
    </DeskPage>
  );
}

/* ── Categories & numbering ────────────────────────────────────────────── */

function CategoriesTab({ desk }: { desk: Desk }) {
  const { assets: page, ask } = desk;
  const { data, live } = page;
  const [group, setGroup] = useState<string>(SAFETY);
  const next = nextTag(data.assets, group);
  const address = text(data.settings?.address);
  const qr = new Set(data.qrCodes.map(q => text(q.assetId)));
  const changeAddress = () => ask({
    title: 'Change the QR address', submit: 'Save the address',
    note: 'The QR code on each tag opens this address with the tag number. Print the tags again after a change.',
    fields: [{ name: 'address', label: 'Address (starts with https://)', required: true }], initial: { address },
    onSave: async v => { const kept = await page.save('settings', { action: 'save', address: v.address }); return kept.error ? kept : { message: 'Address saved' }; },
  });
  const rows = CATEGORIES.map(g => {
    const items = live.filter(a => groupOf(a) === g);
    const check = CHECKLISTS.find(c => c.id === CHECKS_BY_GROUP[g]);
    const tags = items.filter(a => text(a.assetTag).startsWith(prefixOf(g))).length;
    return { key: g, words: g, cells: [<b key="g">{g}</b>, prefixOf(g), items.length, METERS[g] || '—', check ? `${check.name} · every ${plural(check.days, 'day')}` : '—', `${tags} of ${items.length}`, g === SAFETY ? <Pill key="p" tone="cr">Life-safety</Pill> : <Pill key="p">Normal</Pill>] };
  });
  return <>
    <Section>Numbering</Section>
    <Grid>
      <Card icon="tag" title="How a tag number is made" sub="Every new item gets its number from this pattern" span="s7">
        <div className="zz-fmt"><span>{next.prefix.replace('-', '')}<small>Group</small></span><em>-</em><span>{next.number}<small>Next number</small></span></div>
        <div className="zz-out">{next.prefix}{next.number}</div>
        <div className="zz-sim" style={{ marginTop: 12, maxWidth: 380 }}>
          <label>Test with a new item in<select value={group} onChange={e => setGroup(e.target.value)}>{CATEGORIES.map(g => <option key={g}>{g}</option>)}</select></label>
        </div>
        <Tip title="The ERP counts on from the highest tag">A new item in {group} gets {next.prefix}{next.number}. A number used before, even by an item that is gone, is never given again.</Tip>
      </Card>
      <Card icon="qr" title="Where the QR code on a tag leads" sub="Scanning a tag opens the item's page at this address" span="s5">
        <Facts rows={[['Address', address || 'Not set: the ERP uses its own address'], ['Tags with a QR picture', `${live.filter(a => qr.has(text(a.id))).length} of ${live.length}`], ['Who changes it', MANAGER]]} />
        {page.manager ? <Actions><Btn label="Change the address" primary run={changeAddress} /></Actions> : <Tip title={`Only the ${MANAGER} changes it`} />}
      </Card>
    </Grid>
    <Section>Groups</Section>
    <Grid>
      <Card icon="layers" title="Groups and their rules" sub="Each group brings its tag, what is measured and its regular check" span="s12">
        <MiniTable head={[{ label: 'Group' }, { label: 'Tag' }, { label: 'Items', num: true }, { label: 'Measured by' }, { label: 'Regular check' }, { label: 'Tagged this way' }, { label: 'Kind' }]} rows={rows} empty="No group." />
      </Card>
      <Card icon="shield" title="Life-safety gear rules" sub="Fixed for every harness, rope, helmet and lifejacket" span="s6">
        <Facts rows={[
          ['Regular check', `At least every ${SAFETY_DAYS / 365 === 1 ? '12 months' : plural(SAFETY_DAYS, 'day')}`],
          ['Textile or plastic gear', `Retired ${TEXTILE_YEARS} years after it was made`],
          ['Use limit', 'Locked when the uses reach the maker’s limit'],
          ['Warnings', `At ${USE_STAGES.map(s => `${Math.round(s * 100)}%`).join(' and ')} of the uses, and ${EXPIRY_STAGES.join(', ')} days before a date`],
          ['Handing out', 'Only with the last check in date'],
        ]} />
      </Card>
      <Card icon="list" title="The choices on every form" sub="The same words on every Assets page and report" span="s6">
        <Facts rows={[['Stages', STAGES.join(', ')], ['Condition', CONDITIONS.join(', ')], ['Priority', PRIORITIES.join(', ')], ['Papers kept', COVER_TYPES.join(', ')], ['Leaving reasons', DISPOSAL_REASONS.join(', ')], ['Ways to let go', DISPOSAL_METHODS.join(', ')]]} />
      </Card>
    </Grid>
  </>;
}

/* ── Approvals & workflow ──────────────────────────────────────────────── */

const KINDS = ['Borrow gear', 'Repair', 'Move to another site', 'Sell, scrap or give away'];
function pathFor(kind: string, amount: number, safety: boolean): Path {
  const when = amount ? money(amount) : 'Any amount';
  if (kind === 'Repair') return amount > REPAIR_LIMIT ? { kind, when, steps: [{ label: 'Line manager' }, { label: MANAGER }] } : { kind, when, steps: [{ label: 'No approval: the Assets team goes ahead' }] };
  if (kind === KINDS[3]) return { kind, when, steps: [{ label: MANAGER }] };
  return { kind, when, steps: [{ label: 'Line manager' }, { label: MANAGER }, ...(safety && kind === KINDS[0] ? [{ label: 'Check in date needed', tone: 'cr' }] : [])] };
}

function ApprovalsTab({ desk }: { desk: Desk }) {
  const { assets: page } = desk;
  const { data } = page;
  const [kind, setKind] = useState(KINDS[1]);
  const [amount, setAmount] = useState('6200');
  const [safety, setSafety] = useState(false);
  const shown = pathFor(kind, num(amount.replace(/,/g, '')), safety);
  const waiting = data.approvals.filter(a => a.status === 'Waiting');
  const decided = data.approvals.filter(a => a.decidedAt);
  const hours = decided.length ? Math.round(decided.reduce((s, a) => s + Math.max(0, Date.parse(text(a.decidedAt)) - Date.parse(text(a.createdAt))), 0) / decided.length / 3_600_000) : 0;
  return <>
    <Section>Approval matrix</Section>
    <Grid>
      <Card icon="route" title="Who says yes, by kind and amount" sub="The ERP picks the path. Nobody approves their own request" span="s7">
        <Ladder paths={PATHS} />
        <Tip title="When there is no line manager">A request goes straight to the {MANAGER} when the person has no line manager in HR, or when the line manager is the one who asks.</Tip>
      </Card>
      <Card icon="search" title="Try a request" sub="See who will be asked before anyone sends it" span="s5">
        <div className="zz-sim">
          <label>Kind<select value={kind} onChange={e => setKind(e.target.value)}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
          <label>Amount (AED)<input inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} /></label>
          <label>Life-safety gear<select value={safety ? 'Yes' : 'No'} onChange={e => setSafety(e.target.value === 'Yes')}><option>No</option><option>Yes</option></select></label>
        </div>
        <Ladder paths={[shown]} />
      </Card>
    </Grid>
    <Section>How a request moves</Section>
    <Grid>
      <Card icon="list" title="From asking to handing out" sub="The steps a gear request goes through" span="s12">
        <div className="zz-flow">
          <div><b>Request</b><small>Any employee</small></div><span />
          <div><b>Line manager</b><small>First yes</small></div><span />
          <div className="if"><b>If life-safety gear</b><small>Check in date?</small></div><span />
          <div><b>{MANAGER}</b><small>Final yes</small></div><span />
          <div className="if"><b>If booked by someone else</b><small>Sent back to choose again</small></div><span />
          <div><b>Ready to collect</b><small>Assets team hands it out</small></div>
        </div>
        <div className="zz-sw">
          <article><div className="hd"><b>Nobody approves their own request</b><Pill tone="ok">Always on</Pill></div><small>The person who asks, issues or inspects cannot be the one who approves.</small></article>
          <article><div className="hd"><b>Out of office cover</b><Pill tone="ok">Always on</Pill></div><small>When an approver is away, the person named in Delegations decides for them.</small></article>
          <article><div className="hd"><b>The approver is told</b><Pill tone="ok">Always on</Pill></div><small>Each step sends an ERP notice to the next approver, and the answer goes back to the person who asked.</small></article>
        </div>
        <Actions><Btn label="Open Delegations" icon="users" run={() => navigateTo(modulePath('delegations'))} /><Btn label="Open Approvals" run={() => navigateTo('/assets/approvals')} /></Actions>
      </Card>
      <Card icon="clock" title="How the paths are used now" sub="From the approvals in the ERP" span="s12">
        <Facts rows={[
          ['Waiting for a line manager', String(waiting.filter(a => a.stage === SUPERVISOR).length)],
          [`Waiting for the ${MANAGER}`, String(waiting.filter(a => a.stage === MANAGER).length)],
          ['Decided so far', String(decided.length)],
          ['Average time to decide', decided.length ? (hours < 24 ? plural(Math.max(1, hours), 'hour') : plural(Math.round(hours / 24), 'day')) : '—'],
          ['Oldest waiting', waiting.length ? stampText(waiting[0].createdAt) : 'Nothing waits'],
        ]} />
      </Card>
    </Grid>
  </>;
}

/* ── Automation & notifications ────────────────────────────────────────── */

const AUTOMATIONS = 10;
const TOPICS = ['All events', 'Safety', 'Money', 'Dates'] as const;

function AutomationTab({ desk }: { desk: Desk }) {
  const { assets: page } = desk;
  const { data, today, live } = page;
  const [topic, setTopic] = useState<typeof TOPICS[number]>('All events');
  const safety = live.filter(isSafety);
  const locked = safety.filter(a => assetStage(a) === 'Quarantined');
  const warned = safety.filter(a => safetyWarnings(a, today).length);
  const ending = data.covers.filter(c => !/ended|expired|cancel/i.test(text(c.status)) && expiryStage(c.endDate, today));
  const late = data.jobs.filter(j => jobLate(j, today));
  const overdue = data.requests.filter(r => requestStage(r, today) === 'Overdue');
  const checks = data.inspections.filter(c => inspectionWaiting(c) && text(c.date).slice(0, 10) <= today);
  const leavers = data.leavers.filter(l => live.some(a => holderOf(a) === text(l.name)));
  const licences = data.drivers.filter(d => ['Ending soon', 'Ended'].includes(licenceState(d, today)));
  const parts = data.parts.filter(partToBuy);
  const out = data.vehicleLog.filter(e => e.type === 'Trip' && e.status === 'Out' && text(e.backBy) < today);
  const covered = data.jobs.filter(j => j.coverId);
  const scheduled = data.schedules.filter(s => s.status === 'Scheduled');
  const rule = (key: string, icon: ListItem['icon'], title: string, what: string, count: number, word: string): ListItem => ({ key, icon, tone: count ? 'at' : 'ok', title, text: what, pill: count ? `${count} ${word}` : 'Nothing now', pillTone: count ? 'at' : 'ok' });
  const rules: ListItem[] = [
    rule('lock', 'lock', 'Lock life-safety gear at its limit', 'Use limit reached, past its last day or the 12-month check missed. Nobody can book it', locked.length, 'locked now'),
    rule('warn', 'shield', 'Warn before a life-safety limit', `${EXPIRY_STAGES.join(', ')} days before a date, and at ${USE_STAGES.map(s => `${Math.round(s * 100)}%`).join(' and ')} of the uses`, warned.length, 'to act on'),
    rule('cover', 'award', 'Warn before a warranty, contract or licence ends', `${EXPIRY_STAGES.join(', ')} days before, and on the day it ends`, ending.length, 'ending'),
    rule('covered', 'receipt', 'Check the warranty when a job is raised', 'A covered job says “Covered: claim, do not pay”', covered.length, 'covered jobs'),
    rule('return', 'clock', 'Remind when gear is not back', 'The holder every day after the return date, and the Assets team', overdue.length, 'late'),
    rule('checks', 'checks', 'Tell the inspector a check is due', 'On the day the check is planned', checks.length, 'due'),
    rule('jobs', 'tool', 'Tell about late work orders', 'Each week to the managers and to the technician', late.length, 'late'),
    rule('leaver', 'users', 'Tell when someone leaves with assets', 'Each week, until the assets are taken back', leavers.length, 'people'),
    rule('parts', 'box', 'Tell when spare parts run low', 'When the stock reaches its minimum', parts.length, 'to order'),
    rule('licence', 'truck', 'Watch driving licences and vehicle trips', 'Licences before they end, and vehicles not back on time', licences.length + out.length, 'to act on'),
  ];
  type Event = { title: string; to: string; topic: typeof TOPICS[number] };
  const EVENTS: Event[] = [
    { title: 'Life-safety gear near a limit', to: 'The Assets team and its managers', topic: 'Safety' },
    { title: 'Life-safety gear locked', to: 'Written in the item’s history', topic: 'Safety' },
    { title: 'A request waits for your yes', to: 'The next approver, at each step', topic: 'Money' },
    { title: 'Your request is decided', to: 'The person who asked', topic: 'Money' },
    { title: 'A repair over the limit', to: `The line manager, then the ${MANAGER}`, topic: 'Money' },
    { title: 'Gear not back on time', to: 'The holder, and the Assets team', topic: 'Dates' },
    { title: 'A warranty, contract or licence ends', to: 'The Assets team and its managers', topic: 'Dates' },
    { title: 'A work order is late', to: 'The managers, and the technician it is given to', topic: 'Dates' },
    { title: 'A driving licence ends', to: 'The Assets team, and the driver', topic: 'Dates' },
    { title: 'A scheduled report is ready', to: `The person it is sent to${scheduled.length ? ` (${plural(scheduled.length, 'report')} now)` : ''}`, topic: 'Dates' },
  ];
  const events = EVENTS.filter(e => topic === 'All events' || e.topic === topic);
  return <>
    <Section>Automation rules</Section>
    <Grid>
      <Card icon="settings" title="What the ERP does by itself" sub="What the ERP does without anyone pressing a button" span="s7">
        <List empty="No rule." items={rules} />
      </Card>
      <Card icon="info" title="How the daily run works" sub="The same rules as a person, with nobody typing" span="s5">
        <Facts rows={[['When', 'Once a day'], ['Runs as', 'System'], ['Told twice?', 'No: each notice is sent once, a renewal is watched again'], ['Dates warned', `${EXPIRY_STAGES.join(', ')} days before`], ['Ending soon means', `Within ${ENDING_DAYS} days`]]} />
        <Tip title="Rules are fixed in the ERP">These rules cannot be switched off here. Ask IT to change one, so every page keeps the same rule.</Tip>
      </Card>
    </Grid>
    <Section>Notifications</Section>
    <Grid>
      <Card icon="bell" title="Who hears about what" sub="Every notice arrives in the ERP bell. Scheduled reports also go by email" span="s12">
        <div className="zz-flt"><div className="zz-chips">{TOPICS.map(t => <button key={t} type="button" className={t === topic ? 'on' : ''} aria-pressed={t === topic} onClick={() => setTopic(t)}>{t}</button>)}</div></div>
        <div className="zz-nt">
          {events.map(e => <div key={e.title}><div><b>{e.title}</b><small>{e.to}</small></div><div className="zz-chips"><span className="on">In the ERP</span><span className={e.title.startsWith('A scheduled report') ? 'on' : ''}>Email</span></div></div>)}
        </div>
      </Card>
    </Grid>
  </>;
}

/* ── Roles & permissions ───────────────────────────────────────────────── */

const ROLE_COLUMNS = ['See', 'Ask for gear', 'Hand out and take back', 'Approve', 'Close damage, clean the register', 'Let go of items', 'QR address'];
const ROLES: [string, string[]][] = [
  ['Employee', ['Own items', 'Yes', 'No', 'No', 'No', 'No', 'No']],
  ['Line manager', ['Own items and the team’s requests', 'Yes', 'No', 'First yes, own team', 'No', 'No', 'No']],
  ['Assets team', ['All', 'Yes', 'Yes', 'No', 'No', 'Propose', 'No']],
  [MANAGER, ['All', 'Yes', 'Yes', 'Final yes', 'Yes', 'Approve', 'Yes']],
  ['Organization admin', ['All', 'Yes', 'Yes', 'Final yes', 'Yes', 'Approve', 'Yes']],
];
const cellTone = (v: string) => v === 'No' ? 'nu' : 'ok';

function RolesTab({ desk }: { desk: Desk }) {
  const { assets: page } = desk;
  const mine = page.manager ? MANAGER : page.staff ? 'Assets team' : 'Employee';
  const grid = `minmax(0,1.3fr) repeat(${ROLE_COLUMNS.length},minmax(0,1fr))`;
  return <>
    <Section>Who can do what</Section>
    <Grid>
      <Card icon="key" title="Who can do what" sub="Uses the ERP roles: the department and role on each login" span="s12">
        <div className="zz-scroll"><div className="zz-mx" style={{ minWidth: 820 }}>
          <div style={{ ['--c' as string]: grid }}><b>Role</b>{ROLE_COLUMNS.map(c => <b key={c}>{c}</b>)}</div>
          {ROLES.map(([role, cells]) => <div key={role} style={{ ['--c' as string]: grid }}><span className="h">{role}{role === mine ? ' · you' : ''}</span>{cells.map((v, i) => <span key={ROLE_COLUMNS[i]} className={cellTone(v)}>{v}</span>)}</div>)}
        </div></div>
        <Tip tone="at" title="Nobody approves their own request">The person who asks, issues or inspects cannot be the one who approves.</Tip>
      </Card>
      <Card icon="users" title="How a login gets its role" sub="Nothing to set here: the role follows the login" span="s6">
        <Facts rows={[
          ['Assets team', 'A login in the Assets department, or an employee whose job title says Assets'],
          [MANAGER, 'A manager in the Assets department, or an organization admin'],
          ['Line manager', 'The manager named on the employee card in HR'],
          ['Employee', 'Everyone else with an ERP login'],
        ]} />
        <Tip title="Change a role in the user accounts">A role changes when the login’s department or role changes in the ERP user accounts, by IT.</Tip>
      </Card>
      <Card icon="user" title="Your access" sub="What this login can do on the Assets pages" span="s6">
        <Facts rows={[['Your role here', mine], ['Change the register', page.staff ? 'Yes' : 'No'], ['Final yes', page.manager ? 'Yes' : 'No'], ['You decide for', page.data.covered.length ? page.data.covered.map(c => page.data.names[c] || c).join(', ') : 'Nobody']]} />
        {!page.staff ? <Tip title="You can read, the Assets team changes">Ask the Assets team when something in the register is wrong.</Tip> : null}
      </Card>
    </Grid>
  </>;
}
