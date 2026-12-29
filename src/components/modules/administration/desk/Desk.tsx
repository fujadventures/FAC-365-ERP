'use client';

import { useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import Icon, { type IconName } from '@/components/proto-v2/icons';
import { Card, DeskHead, Facts, Lines, Nothing, Ring, Steps, Tile } from '@/components/proto-v2/desk';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import DeptHome from '@/components/ui/DeptHome';
import { openOutOfOffice } from '@/lib/approval-ui';
import { answeredLetter, decidesLetter, letterStage, mayInstruct, replyDays } from '@/lib/letter-rules';
import { directiveFace, directiveOpen, isFor, isMe, listOf, paperFace, signsPapers, text, timeText, worksOnDirective } from '@/lib/office-rules';
import { num, transferChain } from '@/lib/org-rules';
import type { AdvancedLetter } from '@/types';
import { useBudget, useSpending } from './Budget';
import { useDiary, type DayItem } from './Calendar';
import { directiveSections, addDirective, paperLetter } from './Directives';
import { useDocuments } from './Documents';
import { INSTRUCTIONS, overLimit, spell, useLetterWork, waited } from './letterWork';
import { useMeetingWork } from './Meetings';
import { AskWindow, AutoStrip, go, ListTab, openIn, openLetter, Paper, shortCode, useAdmin, useDeskSetup, useSay, type Ask } from './shared';
import { count, dueText, dueTone, initials, percent, shift, short, sixMonths, stepsOf, useOffice } from './useOffice';

/* The manager's desk: what waits, what to decide, and what was asked for. Nothing is stored here;
   each decision is written on the record itself by the same rules as on its own page. */

const HOME = { label: 'Administration', href: '/administration' };
type Answer = { error?: string; message?: string };
type Kind = 'Letter' | 'Spending' | 'Document' | 'Minutes' | 'Circular' | 'Decision' | 'Transfer';
const ICON: Record<Kind, IconName> = { Letter: 'mail', Spending: 'wallet', Document: 'file', Minutes: 'users', Circular: 'mega', Decision: 'shield', Transfer: 'refresh' };
const aed = (n: number) => 'AED ' + Math.round(n).toLocaleString('en-US');
const hoursSince = (at: string) => { const t = Date.parse(at.length > 10 ? at.replace(' ', 'T') + (/[Z+]/.test(at.slice(10)) ? '' : 'Z') : at); return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((Date.now() - t) / 36e5)); };

/** One thing that waits for a yes or a no, whatever register it lives in. */
export interface Decision {
  id: string; kind: Kind; code: string; title: string; from: string; dept: string; amount: number; since: string; due: string; decided: string;
  state: 'Waiting' | 'Covering' | 'With somebody else' | 'Approved' | 'Rejected' | 'Returned';
  /** Why to look twice, or '' when nothing is wrong. */
  warning: string; why: string; checks: { title: string; text: string; pill: string; tone: Tone }[]; facts: [string, string][];
  steps: { label: string; text?: string; state: 'd' | 'c' | '' }[]; letter?: AdvancedLetter;
  open: () => void; yes?: (note: string) => unknown; back?: (reason: string) => unknown; no?: (reason: string) => unknown;
}
const STATE_TONE: Record<string, Tone> = { Waiting: 'at', Covering: 'in', 'With somebody else': 'nu', Approved: 'ok', Rejected: 'cr', Returned: 'cr' };
const steps = (labels: string[], at: number, texts: string[] = []) => labels.map((label, i) => ({ label, text: texts[i], state: i < at ? 'd' as const : i === at ? 'c' as const : '' as const }));

export function useDecisions() {
  const { letters, currentUser, covering, isManager } = useAdmin(), office = useOffice();
  const work = useLetterWork(), docs = useDocuments(), meet = useMeetingWork(), spend = useSpending(), budget = useBudget();
  const items = useMemo<Decision[]>(() => {
    const list: Decision[] = [];
    for (const l of letters) {
      if (l.archivedAt || l.direction === 'Incoming') continue;
      const stage = letterStage(l), trail = (l.auditTrail ?? []).find(t => ['Signed', 'Approved', 'Returned', 'Rejected'].includes(t.action));
      const waiting = ['review', 'sign'].includes(stage);
      if (!waiting && !trail && !['Rejected', 'Returned for Correction'].includes(l.status)) continue;
      const mine = waiting && work.decides(l), cover = mine && !decidesLetter(l, currentUser, []);
      const since = (l.submittedAt || l.date || '').slice(0, 16), answers = answeredLetter(l, letters), noText = !(l.body || l.description || '').replace(/<[^>]+>/g, '').trim();
      const checks: Decision['checks'] = [
        { title: 'Recipient', text: l.recipient || 'Nobody is named', pill: l.recipient ? 'Complete' : 'Missing', tone: l.recipient ? 'ok' : 'cr' }, { title: 'Text of the letter', text: noText ? 'The page is empty' : 'On the letterhead', pill: noText ? 'Missing' : 'Complete', tone: noText ? 'cr' : 'ok' },
        { title: 'Time', text: `Waiting ${spell(waited(l))}`, pill: overLimit(l) ? 'Too long' : 'In time', tone: overLimit(l) ? 'at' : 'ok' }, { title: 'Answers a letter', text: answers ? answers.subject : 'Not a reply', pill: answers ? shortCode(answers.letterNo) : 'New', tone: answers ? 'in' : 'nu' },
      ];
      list.push({
        id: 'letter:' + l.id, kind: 'Letter', code: l.letterNo, title: l.subject, from: l.createdByName || office.nameOf(l.createdBy), dept: l.senderDept || office.deptOf(l.createdBy) || 'Administration', amount: 0, since, due: since ? shift(since.slice(0, 10), replyDays(l.priority)) : '', decided: waiting ? '' : (trail?.date || '').slice(0, 10),
        state: waiting ? (cover ? 'Covering' : mine ? 'Waiting' : 'With somebody else') : l.status === 'Rejected' ? 'Rejected' : stage === 'returned' ? 'Returned' : 'Approved', warning: !waiting ? '' : !l.recipient ? 'No recipient' : noText ? 'No text' : overLimit(l) ? 'Waiting too long' : '', checks,
        why: cover ? `You cover for ${covering.find(p => decidesLetter(l, p, []))?.name || 'the approver'}` : 'You approve and sign letters', facts: [['To', l.recipient || '—'], ['Priority', l.priority], ['Answer', answers ? answers.letterNo : '—']], letter: l,
        steps: steps(['Written', 'Your decision', 'Sent'], stage === 'returned' ? 0 : waiting ? 1 : stage === 'ready' ? 2 : 3, [short(l.date?.slice(0, 10)), waiting ? 'Now' : '', '']), open: () => openLetter(l.id),
        ...(mine ? { yes: () => work.sign(l), back: (reason: string) => work.back(l, reason), no: (reason: string) => work.update(l, { status: 'Rejected', revisionComment: reason }, 'Rejected', reason, reason) } : {}),
      });
    }
    for (const d of docs.rows) if (docs.face(d) === 'Review') { const file = !!d.attachments?.length; list.push({
      id: 'document:' + d.id, kind: 'Document', code: d.id, title: d.name, from: office.nameOf(d.uploadedBy), dept: office.deptOf(d.uploadedBy) || 'Administration', amount: 0, since: d.uploadDate || '', due: d.uploadDate ? shift(d.uploadDate.slice(0, 10), 5) : '', decided: '', state: isManager ? 'Waiting' : 'With somebody else', warning: file ? '' : 'No file attached', why: 'Managers publish documents',
      checks: [{ title: 'File', text: d.attachments?.at(-1)?.name || 'Nothing is attached', pill: file ? 'Complete' : 'Missing', tone: file ? 'ok' : 'cr' }, { title: 'End date', text: d.validUntil ? short(d.validUntil) : 'No end date', pill: d.validUntil ? 'Reminder on' : 'None', tone: d.validUntil ? 'ok' : 'nu' }, { title: 'Who can see it', text: d.audience || 'All staff', pill: d.audience && d.audience !== 'All staff' ? 'Restricted' : 'Open', tone: 'in' }, { title: 'Version', text: (d.version || 1) > 1 ? 'Replaces the earlier one' : 'The first one', pill: `v${d.version || 1}`, tone: 'nu' }],
      facts: [['Folder', d.category || '—'], ['Owner', office.nameOf(d.owner || d.uploadedBy)], ['Description', d.description || '—']], steps: steps(['Added', 'Your decision', 'Published'], 1, [short(d.uploadDate), 'Now']), open: () => openIn('documents', d.id),
      ...(isManager ? { yes: () => docs.update(d, { status: 'Approved' }, 'Approved and published'), back: (reason: string) => docs.update(d, { status: 'Draft' }, `Returned: ${reason}`), no: (reason: string) => docs.update(d, { status: 'Archived' }, `Rejected: ${reason}`) } : {}),
    }); }
    for (const m of meet.meetings) if (m.status === 'Submitted') { const said = m.mom?.decisions?.length ?? 0, acts = meet.actionsOf(m), came = m.attendance?.length ?? 0; list.push({
      id: 'minutes:' + m.id, kind: 'Minutes', code: m.refNo || m.id, title: m.title, from: office.nameOf(m.organizer), dept: office.deptOf(m.organizer) || 'Administration', amount: 0, since: m.date || '', due: m.date ? shift(m.date.slice(0, 10), 5) : '', decided: '', state: isManager ? 'Waiting' : 'With somebody else', warning: m.mom?.summary || m.minutes || said ? '' : 'The minutes are empty', why: 'Managers approve minutes',
      checks: [{ title: 'Decisions', text: m.mom?.decisions?.[0]?.text || 'None written', pill: String(said), tone: said ? 'ok' : 'nu' }, { title: 'Actions', text: acts[0]?.description || 'None given', pill: String(acts.length), tone: acts.length ? 'ok' : 'nu' }, { title: 'Attendance', text: `${came} of ${m.participants?.length ?? 0} came`, pill: came ? 'Written' : 'Missing', tone: came ? 'ok' : 'at' }, { title: 'Without a person', text: 'Actions nobody holds', pill: String(acts.filter(a => !a.assignee).length), tone: acts.some(a => !a.assignee) ? 'at' : 'ok' }],
      facts: [['Meeting', `${short(m.date)} ${m.time || ''}`], ['Place', m.location || '—'], ['Summary', m.mom?.summary || m.minutes || '—']], steps: steps(['Held', 'Written', 'Your decision', 'Closed'], 2, [short(m.date), '', 'Now']), open: () => go('meeting-record', { meeting: m.id }),
      ...(isManager ? { yes: () => meet.approve(m), back: (reason: string) => meet.back(m, reason) } : {}),
    }); }
    for (const p of office.records.paper) {
      const face = paperFace(p, office.today), signs = signsPapers(office.me);
      if (text(p.status) !== 'Signature' && !text(p.signedAt)) continue;
      const waiting = text(p.status) === 'Signature', kind: Kind = p.type === 'Circular' ? 'Circular' : 'Decision', empty = !text(p.body);
      list.push({
        id: 'paper:' + p.id, kind, code: p.code, title: text(p.title), from: office.nameOf(p.createdBy), dept: office.deptOf(p.createdBy) || 'Administration', amount: 0, since: text(p.updatedAt) || text(p.createdAt), due: text(p.from), decided: text(p.signedAt).slice(0, 10), state: waiting ? (signs ? 'Waiting' : 'With somebody else') : 'Approved', warning: waiting && empty ? 'No text' : '', why: 'The General Manager signs',
        checks: [{ title: 'Text', text: empty ? 'The page is empty' : 'On the letterhead', pill: empty ? 'Missing' : 'Complete', tone: empty ? 'cr' : 'ok' }, { title: 'In force from', text: short(p.from), pill: text(p.from) && text(p.from) < office.today ? 'In the past' : 'Fine', tone: text(p.from) && text(p.from) < office.today ? 'at' : 'ok' }, { title: 'Who gets it', text: listOf(p.audience).map(a => office.nameOf(a)).join(', ') || 'Nobody', pill: count(office.people.filter(w => isFor(p.audience, w)).length, 'person', 'people'), tone: 'in' }, { title: 'Until', text: text(p.until) ? short(p.until) : 'No end date', pill: text(p.until) ? 'Ends' : 'Open', tone: 'nu' }], letter: paperLetter(p), facts: [['Type', text(p.type)], ['Status', face]], steps: steps(['Written', 'Your signature', 'Sent and read'], waiting ? 1 : 2, ['', waiting ? 'Now' : '']), open: () => openIn(kind === 'Circular' ? 'circulars' : 'decisions', p.id),
        ...(waiting && signs ? { yes: () => office.act('paper.sign', { id: p.id }, 'Signed and sent'), back: (reason: string) => office.act('paper.back', { id: p.id, reason }, 'Returned') } : {}),
      });
    }
    for (const r of spend.rows) {
      const decides = spend.decides(r), last = r.history?.find(h => ['Approved', 'Rejected', 'Returned'].includes(h.action)), waiting = r.status === 'Pending Manager Approval';
      if (!waiting && !last) continue;
      const line = budget.lines.find(l => l.name === (r.budgetChoice?.description || r.budgetLine)), amount = num(r.estimatedAmount), short_ = !!line && amount > line.left, twin = spend.rows.some(x => x.id !== r.id && x.title.trim().toLowerCase() === r.title.trim().toLowerCase());
      list.push({
        id: 'spending:' + r.id, kind: 'Spending', code: r.id, title: r.title, from: r.submittedName, dept: r.dept, amount, since: r.date, due: r.date ? shift(r.date.slice(0, 10), 5) : '', decided: waiting ? '' : (last?.date || '').slice(0, 10), state: waiting ? (decides ? 'Waiting' : 'With somebody else') : last!.action === 'Rejected' ? 'Rejected' : last!.action === 'Returned' ? 'Returned' : 'Approved', warning: !waiting ? '' : short_ ? 'Not enough left' : twin ? 'Asked twice?' : r.attachments?.length ? '' : 'No quotation', why: 'The General Manager approves spending',
        checks: [{ title: 'Budget line', text: line ? `${aed(line.left)} left on ${line.name}` : 'No line is chosen', pill: line ? `${line.used}%` : 'None', tone: short_ ? 'cr' : line ? 'ok' : 'at' }, { title: 'Quotations', text: r.vendorName || 'No supplier named', pill: r.attachments?.length ? `${r.attachments.length} attached` : 'Missing', tone: r.attachments?.length ? 'ok' : 'at' }, { title: 'Same request twice', text: twin ? 'One with the same name exists' : 'No other with this name', pill: twin ? 'Look' : 'Clear', tone: twin ? 'at' : 'ok' }, { title: 'Finance', text: 'The figures and papers', pill: 'Checked', tone: 'ok' }],
        facts: [['Amount', aed(amount)], ['Supplier', r.vendorName || '—'], ['Why', r.purpose || '—']], steps: steps(['Asked', 'Finance', 'Your decision', 'Ordered'], waiting ? 2 : 3, [short(r.date?.slice(0, 10)), '', waiting ? 'Now' : '']), open: () => openIn('budget-requests', r.id),
        ...(decides ? { yes: () => spend.approve(r), back: (reason: string) => spend.back(r, reason), no: (reason: string) => spend.reject(r, reason) } : {}),
      });
    }
    for (const t of budget.transfers) if (['Waiting', 'Applied', 'Rejected'].includes(text(t.status))) {
      const wait = budget.page.waitsFor(t.id), waiting = t.status === 'Waiting', act = (action: string, reason = '') => budget.page.save('transfers', { id: t.id, action, reason }, 'Saved');
      const from = budget.lines.find(l => l.id === text(t.fromLine)), low = !!from && num(t.amount) > from.left;
      list.push({
        id: 'transfer:' + text(t.id), kind: 'Transfer', code: text(t.id), title: `${aed(num(t.amount))} to ${text(t.toName)}`, from: budget.page.person(t.createdBy), dept: text(t.fromDept), amount: num(t.amount), since: text(t.sentAt), due: '', decided: waiting ? '' : text(t.updatedAt).slice(0, 10), state: waiting ? (wait?.mine ? 'Waiting' : 'With somebody else') : t.status === 'Applied' ? 'Approved' : 'Rejected', warning: waiting && low ? 'Not enough left' : '', why: wait?.step ? `You are the ${wait.step} step` : '—',
        checks: [{ title: 'Taken from', text: text(t.fromName), pill: from ? `${aed(from.left)} left` : text(t.fromDept), tone: low ? 'cr' : 'ok' }, { title: 'Given to', text: text(t.toName), pill: text(t.toDept), tone: 'in' }], facts: [['Amount', aed(num(t.amount))], ['Reason', text(t.reason) || '—'], ['Way', transferChain(t.fromDept === t.toDept, num(t.amount), budget.page.settings).join(', then ')]], steps: steps(['Asked', wait?.step || 'Decided', 'Applied'], waiting ? 1 : 3, ['', waiting ? 'Now' : '']), open: () => openIn('transfers', text(t.id)),
        ...(wait?.mine ? { yes: (note: string) => act('approve', note), back: (reason: string) => act('return', reason), no: (reason: string) => act('reject', reason) } : {}),
      });
    }
    return list.sort((a, b) => Number(!a.yes) - Number(!b.yes) || (a.yes ? (a.due || '9').localeCompare(b.due || '9') : (b.decided || b.since).localeCompare(a.decided || a.since)));
  }, [letters, currentUser, covering, isManager, office, work, docs, meet, spend, budget]);
  return { items, mine: items.filter(i => i.yes), office, work, meet };
}

const settle = async (run: (words: string) => unknown, words: string, done: string): Promise<Answer> => { const r = await run(words) as Answer | undefined; return r?.error ? { error: r.error } : { message: r?.message || done }; };
const yesWord = (d: Decision) => (['Letter', 'Circular', 'Decision'].includes(d.kind) ? 'Approve and sign' : 'Approve');

/* ── Approvals ─────────────────────────────────────────────────────────── */

export function ApprovalsTab() {
  const { items, mine, office } = useDecisions(), { covering } = useAdmin(), { say, toast } = useSay();
  const [at, setAt] = useState(''), [note, setNote] = useState(''), [need, setNeed] = useState(false), [busy, setBusy] = useState(false), [ask, setAsk] = useState<Ask | null>(null);
  const one = items.find(i => i.id === at && i.yes) ?? mine[0];
  const pick = (id: string) => { setAt(id); setNote(''); setNeed(false); };
  const decide = async (run: ((words: string) => unknown) | undefined, done: string, words: boolean) => {
    if (!run || busy) return;
    if (words && !note.trim()) { setNeed(true); return; }
    setBusy(true);
    const answer = await settle(run, note.trim(), done);
    setBusy(false); say(answer);
    if (!answer.error) pick('');
  };
  const waiting = items.filter(i => ['Waiting', 'Covering', 'With somebody else'].includes(i.state)), clean = mine.filter(i => !i.warning), slow = waiting.filter(i => hoursSince(i.since) >= 168), week = shift(office.today, -7), decided = items.filter(i => i.decided >= week && i.decided), value = mine.reduce((n, i) => n + i.amount, 0);
  const config: PageConfig<Decision> = {
    title: 'Approvals', purpose: 'Administration · everything that waits for a yes or a no', crumb: 'Approvals', home: HOME, icon: 'checks', idOf: i => i.id, detailRef: i => i.code, detailTitle: i => i.title, statusOf: i => i.state, statusTone: STATE_TONE, emptyText: 'Nothing waits for a decision', listTitle: 'All decisions', listSub: 'Click a row to open it', searchText: i => [i.code, i.title, i.kind, i.from, i.dept, i.warning].join(' '), dateOf: i => i.since.slice(0, 10) || undefined,
    columns: [{ key: 'code', label: 'Code', kind: 'ref', value: i => shortCode(i.code) }, { key: 'title', label: 'Request', clamp: true }, { key: 'kind', label: 'Type' }, { key: 'from', label: 'From', kind: 'person' }, { key: 'amount', label: 'Amount', kind: 'money', value: i => (i.amount ? aed(i.amount) : '—') }, { key: 'check', label: 'Check', value: i => (i.decided ? '—' : i.warning || 'No problem') }, { key: 'waiting', label: 'Waiting', value: i => (i.decided ? '—' : spell(hoursSince(i.since))) }, { key: 'due', label: 'Due', value: i => (i.decided ? short(i.decided) : i.due ? dueText(i.due, office.today) : '—') }, { key: 'state', label: 'Status', kind: 'status', value: i => i.state }],
    kpis: () => [
      { label: 'Waiting on me', value: String(mine.length), note: mine.length ? `${mine.filter(i => i.due && i.due <= office.today).length} are due` : 'Nothing waits', tone: 'at', icon: 'checks', tab: 'Waiting' }, { label: 'Covering', value: String(mine.filter(i => i.state === 'Covering').length), note: covering.length ? `For ${covering.map(p => p.name).join(', ')}` : 'You cover for nobody', tone: 'in', icon: 'users', tab: 'Covering' }, { label: 'With a warning', value: String(mine.filter(i => i.warning).length), note: 'Look before approving', tone: mine.some(i => i.warning) ? 'cr' : 'ok', icon: 'alert' },
      { label: 'Escalated', value: String(slow.length), note: 'Longer than a week', tone: slow.length ? 'cr' : 'ok', icon: 'clock' }, { label: 'Value waiting', value: value ? aed(value) : '—', note: value ? count(mine.filter(i => i.amount).length, 'request') : 'No money waits for you', tone: 'at', icon: 'coins' }, { label: 'Decided this week', value: String(decided.length), note: 'Approved, returned, rejected', tone: 'ok', icon: 'check' },
    ],
    tabs: [{ label: 'Waiting', match: i => !!i.yes && i.state === 'Waiting' }, ...['Covering', 'With somebody else', 'Approved', 'Returned', 'Rejected'].map(label => ({ label, match: (i: Decision) => i.state === label }))], filters: [{ key: 'kind', label: 'Type', value: i => i.kind }, { key: 'dept', label: 'Department', value: i => i.dept || '—' }],
    more: i => [['Why you', i.yes ? i.why : '—'], ...i.checks.map((c): [string, string] => [c.title, `${c.text} · ${c.pill}`]), ...i.facts],
    actions: [
      { label: 'Approve', tone: 'primary', show: i => !!i.yes, run: i => settle(i.yes!, '', 'Approved') }, { label: 'Return', show: i => !!i.back, ask: { title: 'Return it', submit: 'Return', fields: [{ name: 'reason', label: 'What must change', kind: 'textarea', required: true, wide: true }] }, run: (i, v) => settle(i.back!, v!.reason, 'Returned') },
      { label: 'Reject', tone: 'danger', show: i => !!i.no, ask: { title: 'Reject it', submit: 'Reject', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }] }, run: (i, v) => settle(i.no!, v!.reason, 'Rejected') }, { label: 'Open the record', run: i => i.open() },
    ],
  };
  const all = () => setAsk({
    title: `Approve ${count(clean.length, 'item')} without a warning`, note: clean.slice(0, 6).map(i => i.title).join(' · ') + (clean.length > 6 ? ` and ${clean.length - 6} more` : ''), submit: 'Approve all', fields: [],
    run: async () => { const bad: string[] = []; for (const i of clean) { const r = await settle(i.yes!, '', ''); if (r.error) bad.push(`${i.title}: ${r.error}`); } if (bad.length) return { error: bad.join(' ') }; say({ message: `${clean.length} approved` }); return {}; },
  });
  const panels = (
    <div className="dk-g">
      <Card icon="list" span="s4" title="Waiting for me" sub={mine.length ? 'Due first' : 'Nothing at the moment'}>
        {mine.length ? <div className="dk-wait">{mine.slice(0, 4).map(i => <button key={i.id} type="button" aria-pressed={one?.id === i.id} onClick={() => pick(i.id)}><span><b>{i.title}</b><small className={i.due && i.due < office.today ? 'cr' : ''}>{i.due ? dueText(i.due, office.today) : ''}</small></span><small>{i.kind} · {i.amount ? aed(i.amount) : i.from}</small><i className={`pill ${i.warning ? 'cr' : 'ok'}`}>{i.warning || 'No problem'}</i></button>)}{mine.length > 4 ? <small>+ {mine.length - 4} more in the list below</small> : null}</div>
          : <><Nothing icon="check" title="Everything is decided" text="Letters, circulars, documents, minutes and money come here when they need you." />{waiting.length ? <Lines items={waiting.slice(0, 4).map(i => ({ key: i.id, icon: ICON[i.kind], tone: 'nu', title: i.title, text: 'With somebody else', run: i.open }))} /> : null}</>}
      </Card>
      <Card icon={one ? ICON[one.kind] : 'checks'} span="s8" title={one ? one.title : 'Your decision'} sub={one ? `${one.code} · ${one.from} · ${one.dept}` : 'The checks of the ERP stand beside each request'} side={one ? <button type="button" className="btn btn-secondary btn-xs" onClick={one.open}><Icon name="eye" />Open</button> : undefined} spread>
        {one ? <>
          <Steps items={one.steps} />
          <div className="dk-2">{one.checks.map(c => <Tile key={c.title} title={c.title} text={c.text} pill={c.pill} tone={c.tone} />)}</div>
          <div className={one.letter ? 'dk-2' : ''}><Facts rows={[...one.facts, ['You decide because', one.why]]} />{one.letter ? <div className="dk-pw m"><Paper letter={one.letter} height={280} /></div> : null}</div>
          <label className="dk-f"><span className="sr">Note</span><textarea className="dk-in" rows={2} aria-label="Note" aria-invalid={need || undefined} placeholder="Write a note. It is needed to return or reject." value={note} onChange={e => { setNote(e.target.value); setNeed(false); }} />{need ? <small className="dk-bad" role="alert">Write the reason first</small> : null}</label>
          <div className="dk-r"><span className="sp" />{one.no ? <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void decide(one.no, 'Rejected', true)}>Reject</button> : null}<button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void decide(one.back, 'Returned', true)}>Return</button><button type="button" className="btn btn-primary" disabled={busy} onClick={() => void decide(one.yes, 'Approved', false)}><Icon name="check" />{yesWord(one)}</button></div>
        </> : <><Steps items={steps(['Somebody asks', 'The ERP checks', 'You decide', 'It is done'], 0)} /><div className="dk-2">{([['Letters', 'Recipient, text, time and the letter it answers', 'mail'], ['Money', 'What is left on the line, quotations, asked twice', 'wallet'], ['Documents', 'The file, its end date and who can see it', 'file'], ['Minutes and circulars', 'Decisions, actions, attendance and text', 'users']] as [string, string, IconName][]).map(([title, t]) => <Tile key={title} title={title} text={t} tone="in" />)}</div></>}
      </Card>
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </div>
  );
  return <ListTab view="approvals" panels={panels} buttons={[{ label: 'Out of office', icon: 'users', run: openOutOfOffice }, { label: 'Approve all without warnings', icon: 'check', primary: true, run: all, disabledReason: clean.length ? undefined : 'Nothing without a warning waits for you' }]} trend={{ 'Decided this week': { spark: sixMonths(items.map(i => i.decided), office.today) } }}><ProtoV2 label="Approvals"><PageV2 config={config} rows={items} loading={office.loading && !items.length} /></ProtoV2></ListTab>;
}

/* ── Today ─────────────────────────────────────────────────────────────── */

interface Job { id: string; code: string; title: string; type: 'Decide' | 'Sign' | 'Instruct' | 'Follow up' | 'Meeting' | 'Visitor' | 'My work'; from: string; dept: string; due: string; since: string; status: string; tone: Tone; open: () => void }

export function TodayTab() {
  const { mine, office, work, meet } = useDecisions(), { letters, meetings, actions, currentUser } = useAdmin(), { say, toast } = useSay(), diary = useDiary();
  const [ask, setAsk] = useState<Ask | null>(null), today = office.today;
  const signing = mine.filter(i => ['Letter', 'Circular', 'Decision'].includes(i.kind)), other = mine.filter(i => !signing.includes(i));
  const words = letters.filter(l => !l.archivedAt && work.needsWord(l)), told = mayInstruct(currentUser) ? words : [];
  const held = letters.filter(l => !l.archivedAt && work.mine(l) && !work.decides(l) && !told.includes(l));
  const directives = office.records.directive.filter(directiveOpen), late = directives.filter(d => directiveFace(d, today) === 'Late');
  const asked = office.records.directive.filter(d => isMe(office.me, d.asker) && text(d.status) !== 'Cancelled');
  /* Somebody who gave none sees the ones given to them. */
  const given = asked.length ? asked : office.records.directive.filter(d => worksOnDirective(d, office.me) && text(d.status) !== 'Cancelled'), over = given.filter(d => directiveFace(d, today) === 'Closed');
  const followed = directives.filter(d => isMe(office.me, d.asker) || worksOnDirective(d, office.me));
  const acts = actions.filter(a => !['Completed', 'Cancelled'].includes(a.status) && isMe(currentUser, a.assignee));
  const day = diary.filter(i => i.date === today && i.from !== null), meets = day.filter(i => i.kind === 'Meeting'), visits = day.filter(i => i.kind === 'Visitor');
  const instruct = (l: AdvancedLetter) => setAsk({ title: 'What must be done', note: `${l.senderName || '—'}: ${l.subject}`, submit: 'Send', fields: [{ name: 'kind', label: 'Instruction', kind: 'select', required: true, options: INSTRUCTIONS }, { name: 'assign', label: 'Person who answers', kind: 'select', options: office.names }, { name: 'due', label: 'Answer by', kind: 'date', value: l.dueDate?.slice(0, 10) }, { name: 'note', label: 'In your words', kind: 'textarea' }], run: async v => { const r = await work.instruct(l, v) as Answer; if (!r.error) say(r); return r; } });
  const direct = () => setAsk({ title: 'Give a directive', submit: 'Send', note: 'The ERP follows it and reminds the person.', fields: directiveSections(office).flatMap(s => s.fields).filter(f => ['asker', 'title', 'owner', 'due', 'note', 'priority'].includes(f.name)).map(f => ({ name: f.name, label: f.label, kind: f.kind as 'text' | 'select' | 'date' | 'textarea' | undefined, options: f.options as string[] | undefined, required: f.required })), run: async v => { const r = await addDirective(office, v); if (!r.error) say(r); return r; } });

  const jobs: Job[] = [
    ...mine.map((i): Job => ({ id: i.id, code: shortCode(i.code), title: i.title, type: signing.includes(i) ? 'Sign' : 'Decide', from: i.from, dept: i.dept, due: i.due, since: i.since, status: i.state, tone: STATE_TONE[i.state], open: () => (i.kind === 'Letter' ? i.open() : go('approvals')) })),
    ...told.map((l): Job => ({ id: 'word:' + l.id, code: shortCode(l.letterNo), title: l.subject, type: 'Instruct', from: l.senderName || '—', dept: l.senderDept || '—', due: l.dueDate?.slice(0, 10) || '', since: l.date || '', status: 'Waiting', tone: 'at', open: () => openIn('incoming', l.id) })),
    ...held.map((l): Job => ({ id: 'mine:' + l.id, code: shortCode(l.letterNo), title: l.subject, type: 'My work', from: l.direction === 'Incoming' ? l.senderName || '—' : l.createdByName || '—', dept: l.respDept || 'Administration', due: l.dueDate?.slice(0, 10) || '', since: l.date || '', status: work.face(l), tone: work.late(l) ? 'cr' : 'in', open: () => (l.direction === 'Incoming' ? openIn('incoming', l.id) : openLetter(l.id)) })),
    ...followed.map((d): Job => ({ id: 'dir:' + d.id, code: d.code, title: text(d.title), type: 'Follow up', from: office.nameOf(isMe(office.me, d.asker) ? d.owner : d.asker), dept: office.deptOf(d.owner) || '—', due: text(d.due), since: text(d.createdAt), status: directiveFace(d, today), tone: directiveFace(d, today) === 'Late' ? 'cr' : 'in', open: () => openIn('my-directives', d.id) })),
    ...acts.map((a): Job => ({ id: 'act:' + a.id, code: a.id, title: a.description, type: 'My work', from: meetings.find(m => m.id === a.meetingId)?.title || 'Meeting', dept: 'Meetings', due: a.dueDate?.slice(0, 10) || '', since: '', status: meet.late(a) ? 'Late' : a.status, tone: meet.late(a) ? 'cr' : 'in', open: () => openIn('actions', a.id) })),
    ...day.map((i): Job => ({ id: 'day:' + i.id, code: i.from === null ? '—' : timeText(i.from), title: i.title, type: i.kind === 'Visitor' ? 'Visitor' : 'Meeting', from: i.place || '—', dept: '—', due: today, since: '', status: i.from !== null && i.to < (new Date().getUTCHours() + 4) % 24 * 60 ? 'Finished' : 'Today', tone: 'ok', open: i.run })),
  ].sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));

  const next = [...signing].sort((a, b) => (a.due || '9').localeCompare(b.due || '9'))[0], away = office.away.filter(a => !a.cover);
  const now0 = jobs.find(j => j.due > today && ['My work', 'Follow up'].includes(j.type));
  const behind = jobs.find(j => j.due && j.due < today && ['My work', 'Follow up'].includes(j.type) && !late.some(d => 'dir:' + d.id === j.id));
  const unread = office.records.paper.filter(r => paperFace(r, today) === 'In force' && isFor(r.audience, office.me) && !office.reads.some(x => x.recordId === r.id && x.username === office.me.username));
  const brief: { key: string; head: string; line: string; run: () => void; tone: Tone; icon: IconName }[] = [
    ...(next ? [{ key: 'sign', head: 'Sign first', line: `${next.title}. ${next.due ? dueText(next.due, today) : `Waiting ${spell(hoursSince(next.since))}`}`, run: next.open, tone: 'at' as Tone, icon: 'edit' as IconName }] : []),
    ...(visits[0] ?? meets[0] ? [{ key: 'ready', head: 'Be ready', line: `${(visits[0] ?? meets[0]).title} at ${timeText((visits[0] ?? meets[0]).from!)}${(visits[0] ?? meets[0]).place ? `, ${(visits[0] ?? meets[0]).place}` : ''}`, run: (visits[0] ?? meets[0]).run, tone: 'in' as Tone, icon: 'cal' as IconName }] : []),
    ...(late[0] ? [{ key: 'late', head: 'Watch', line: `${office.nameOf(late[0].owner)} is late with ${text(late[0].title)}. ${dueText(late[0].due, today)}`, run: () => openIn('directives', late[0].id), tone: 'cr' as Tone, icon: 'alert' as IconName }] : []),
    ...(behind ? [{ key: 'behind', head: 'Finish first', line: `${behind.title}. ${dueText(behind.due, today)}`, run: behind.open, tone: 'cr' as Tone, icon: 'flag' as IconName }] : []),
    ...(told[0] ? [{ key: 'word', head: 'Give a word', line: `${count(told.length, 'new letter')} without an instruction${told[0].senderName ? `. The first is from ${told[0].senderName}` : ''}`, run: () => openIn('incoming', told[0].id), tone: 'in' as Tone, icon: 'inbox' as IconName }] : []),
    ...(away[0] ? [{ key: 'away', head: 'Choose a cover', line: `${away[0].name} is away until ${short(away[0].until)} and nobody decides for them`, run: openOutOfOffice, tone: 'at' as Tone, icon: 'users' as IconName }] : []),
    ...(unread[0] ? [{ key: 'read', head: 'Read this', line: `${text(unread[0].title)}${unread.length > 1 ? ` and ${unread.length - 1} more` : ''}`, run: () => openIn(text(unread[0].type) === 'Circular' ? 'circulars' : 'decisions', unread[0].id), tone: 'in' as Tone, icon: 'mega' as IconName }] : []),
    ...(now0 ? [{ key: 'next', head: 'Next for you', line: `${now0.title}. ${dueText(now0.due, today)}`, run: now0.open, tone: 'ok' as Tone, icon: 'clock' as IconName }] : []),
  ];
  const now: { key: string; icon: IconName; tone: Tone; kind: string; title: string; text: string; pill: string; pillTone: Tone; label: string; act: () => void; open: () => void }[] = [
    ...mine.map(i => ({ key: i.id, icon: ICON[i.kind], tone: (i.due && i.due <= today ? 'cr' : 'at') as Tone, kind: signing.includes(i) ? 'Sign' : 'Approve', title: i.title, text: `${i.amount ? aed(i.amount) : i.from}${i.due ? ` · ${dueText(i.due, today)}` : ''}`, pill: i.warning || 'No problem found', pillTone: (i.warning ? 'cr' : 'ok') as Tone, label: signing.includes(i) ? 'Sign' : 'Approve', act: () => setAsk({ title: `${yesWord(i)}: ${i.title}`, note: i.warning ? `Look first: ${i.warning}.` : `${i.code} · ${i.from}`, submit: yesWord(i), fields: [], run: async () => { const r = await settle(i.yes!, '', 'Approved'); if (!r.error) say(r); return r; } }), open: i.open })),
    ...told.map(l => ({ key: l.id, icon: 'inbox' as IconName, tone: 'in' as Tone, kind: 'Instruct', title: l.subject, text: `${l.senderName || '—'}${l.dueDate ? ` · ${dueText(l.dueDate, today)}` : ''}`, pill: l.respDept ? `Suggested: ${l.respDept}` : 'New letter', pillTone: 'in' as Tone, label: 'Instruct', act: () => instruct(l), open: () => openIn('incoming', l.id) })),
  ];
  const config: PageConfig<Job> = {
    title: 'Today', purpose: 'Administration · everything on your desk', crumb: 'Today', home: HOME, icon: 'sun', idOf: j => j.id, detailRef: j => j.code, detailTitle: j => j.title, statusOf: j => j.status, statusTone: {}, emptyText: 'Your desk is empty', listTitle: 'All my work', listSub: 'Click a row to open it', searchText: j => [j.code, j.title, j.type, j.from, j.dept, j.status].join(' '), dateOf: j => j.due || undefined,
    columns: [{ key: 'code', label: 'Code', kind: 'ref' }, { key: 'title', label: 'Work', clamp: true }, { key: 'type', label: 'Type' }, { key: 'from', label: 'With or from' }, { key: 'due', label: 'Due', value: j => (j.due ? dueText(j.due, today) : '—') }, { key: 'since', label: 'Waiting', value: j => (j.since ? spell(hoursSince(j.since)) : '—') }, { key: 'status', label: 'Status', kind: 'status', tone: j => j.tone }],
    kpis: () => [
      { label: 'To decide', value: String(other.length), note: other.length ? `${other.filter(i => i.due && i.due <= today).length} are due` : 'Nothing waits', tone: 'at', icon: 'checks', tab: 'Decide' }, { label: 'To sign', value: String(signing.length), note: signing.length ? 'Ready for your signature' : 'No paper waits', tone: 'at', icon: 'edit', tab: 'Sign' }, { label: 'Meetings today', value: String(meets.length), note: meets[0] ? `First at ${timeText(meets[0].from!)}` : 'A free day', tone: 'ok', icon: 'cal', tab: 'Today' },
      { label: 'Late follow-ups', value: String(late.length), note: late.length ? `In ${count(new Set(late.map(d => office.deptOf(d.owner))).size, 'department')}` : 'Everything is in time', tone: late.length ? 'cr' : 'ok', icon: 'alert' }, { label: 'New letters', value: String(words.length), note: 'Need an instruction', tone: 'in', icon: 'mail', tab: 'Instruct' }, { label: 'Visitors today', value: String(visits.length), note: visits[0] ? visits[0].title : 'Nobody is expected', tone: 'ok', icon: 'user' },
    ],
    tabs: [...(['Decide', 'Sign', 'Instruct', 'Follow up', 'My work'] as const).map(label => ({ label, match: (j: Job) => j.type === label })), { label: 'Today', match: j => ['Meeting', 'Visitor'].includes(j.type) }], filters: [{ key: 'type', label: 'Type', value: j => j.type }, { key: 'dept', label: 'Department', value: j => j.dept }], actions: [{ label: 'Open the record', tone: 'primary', run: j => j.open() }], onOpen: j => j.open(),
  };
  /** The day with its free time between two things. */
  const slots: (DayItem | { id: string; free: number; from: number })[] = [];
  let end = 480;
  for (const i of day) { if (i.from! - end >= 30) slots.push({ id: 'f' + i.id, free: i.from! - end, from: end }); slots.push(i); end = Math.max(end, i.to); }
  const panels = (
    <div className="dk-g">
      <div className="dk-col s8">
        <Card icon="sparkle" title="Morning brief" sub="Written by the ERP from the letters, meetings and dates of today" span="dk-brief">
          {brief.length ? <ul>{brief.slice(0, 4).map(b => <li key={b.key}><i className={`dk-ic ${b.tone}`}><Icon name={b.icon} size={17} /></i><button type="button" className="dk-tap" onClick={b.run}><b>{b.head}</b><small>{b.line}</small></button></li>)}</ul> : <Nothing icon="sun" title="A quiet morning" text="No paper, visitor or late work needs you. The brief changes by itself when something comes." />}
        </Card>
        <Card icon="check" title="Decide now" sub="The most urgent first" span="" side={mine.length ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => go('approvals')}><Icon name="check" />One by one</button> : undefined}>
          {now.length ? <div className="dk-now" style={{ '--n': Math.min(3, now.length) } as React.CSSProperties}>{now.slice(0, now.length > 5 && slots.length > 3 ? 6 : 3).map(c => <article key={c.key} className={c.tone}><header><i className={`dk-ic ${c.tone}`}><Icon name={c.icon} size={17} /></i><small>{c.kind}</small></header><b>{c.title}</b><small>{c.text}</small><div><span className={`pill ${c.pillTone}`}>{c.pill}</span></div><footer><button type="button" className="btn btn-primary btn-xs" onClick={c.act}>{c.label}</button><button type="button" className="btn btn-secondary btn-xs" onClick={c.open}>Open</button></footer></article>)}</div>
            : <div className="dk-3">{([['Write a letter', 'It opens on the letterhead', 'edit', () => go('write')], ['Plan a meeting', 'The ERP checks the room and the people', 'cal', () => go('meetings', { add: '1' })], ['Write a circular', 'You see who read it', 'mega', () => go('circulars', { add: '1' })]] as [string, string, IconName, () => void][]).map(([title, t, icon, run]) => <button key={title} type="button" className="dk-quick" onClick={run}><i className="dk-ic in"><Icon name={icon} size={17} /></i><b>{title}</b><small>{t}</small></button>)}</div>}
        </Card>
      </div>
      <div className="dk-col s4">
      <Card icon="cal" span="" title="My day" sub={new Date(today + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })} side={<button type="button" className="btn btn-secondary btn-xs" onClick={() => go('calendar')}>Calendar</button>}>
        {slots.length ? <div className="dk-hours">{slots.slice(0, 7).map(s => ('free' in s ? <div key={s.id} className="f"><time>{timeText(s.from)}</time><span><b>Free</b><small>{s.free >= 60 ? `${Math.floor(s.free / 60)} h${s.free % 60 ? ` ${s.free % 60} min` : ''}` : `${s.free} min`}</small></span></div> : <div key={s.id} className={s.kind === 'Visitor' ? 'ok' : 'in'}><time>{timeText(s.from!)}</time><button type="button" onClick={s.run}><b>{s.title}</b><small>{[s.place, s.who.length ? count(s.who.length, 'person', 'people') : ''].filter(Boolean).join(' · ')}</small></button></div>))}</div> : <><Nothing icon="cal" title="Nothing is planned today" text="Meetings and visitors stand here with their time and room." action="Plan a meeting" run={() => go('meetings', { add: '1' })} />{diary.filter(i => i.date > today && ['Meeting', 'Visitor'].includes(i.kind)).length ? <Lines items={diary.filter(i => i.date > today && ['Meeting', 'Visitor'].includes(i.kind)).slice(0, 3).map(i => ({ key: i.id, icon: i.kind === 'Visitor' ? 'user' : 'users', title: i.title, text: `${short(i.date)} ${i.from === null ? '' : timeText(i.from)}`, run: i.run }))} /> : null}</>}
      </Card>
      <Card icon="users" title="Who is away" sub="Their work goes to the cover by itself" span="">{office.away.length ? <Lines items={office.away.slice(0, 5).map(a => ({ key: a.username, mark: initials(a.name), title: a.name, text: `Until ${short(a.until)} · cover: ${a.cover || 'not chosen'}`, ...(a.cover ? { pill: 'Away', pillTone: 'at' as Tone } : { action: 'Choose', primary: true, onAction: openOutOfOffice }) }))} /> : <Nothing icon="users" title="Everybody is here" text="People on leave are shown here with the person who decides for them." />}</Card>
      </div>
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </div>
  );
  const aside = (
    <div className="dk-g">
      <Card icon="flag" title="My directives" sub={asked.length ? 'What I asked for' : 'Asked from me'} span="s5" side={<button type="button" className="btn btn-secondary btn-xs" onClick={() => go('my-directives')}>All</button>}>
        <div className="dk-r" style={{ flexWrap: 'nowrap', gap: 14 }}><Ring big share={percent(over.length, given.length) ?? 0}>{given.length ? `${percent(over.length, given.length)}%` : '—'}</Ring><div><b>{over.length} of {given.length} finished</b><br /><small>{given.filter(d => directiveFace(d, today) === 'Late').length} late</small></div></div>
        {followed.length ? <Lines items={[...followed].sort((a, b) => text(a.due).localeCompare(text(b.due))).slice(0, 3).map(d => ({ key: d.id, mark: initials(office.nameOf(d.owner)), title: text(d.title), text: `${office.nameOf(d.owner)} · ${num(d.progress)}%`, pill: dueText(d.due, today), pillTone: dueTone(d.due, today), run: () => openIn('my-directives', d.id) }))} /> : <Nothing icon="flag" title="No open directive" text="Give one with a person and a date. The ERP follows it for you." action="Give a directive" run={direct} />}
      </Card>
      <Card icon="history" title="Last on my desk" sub="The newest steps on letters and directives" span="s7">{(() => { const lines = [...letters.flatMap(l => (l.auditTrail ?? []).slice(0, 2).map(t => ({ key: l.id + t.id, at: t.date, title: l.subject, text: `${t.action} · ${t.userName}`, run: () => (l.direction === 'Incoming' ? openIn('incoming', l.id) : openLetter(l.id)) }))), ...office.records.directive.flatMap(d => stepsOf(d).slice(0, 1).map(h => ({ key: d.id, at: h.at, title: text(d.title), text: `${h.what} · ${h.by}`, run: () => openIn('directives', d.id) })))].sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 4); return lines.length ? <Lines items={lines.map(l => ({ key: l.key, icon: 'history', title: l.title, text: `${l.text} · ${short(l.at.slice(0, 10))}`, run: l.run }))} /> : <Nothing icon="history" title="No activity yet" text="The last steps on letters and directives are shown here." />; })()}</Card>
    </div>
  );
  return <ListTab view="desk" strip={<AutoStrip keys={['letter-remind', 'directive-remind', 'circular-remind', 'action-remind']} />} panels={panels} aside={aside} buttons={[{ label: 'Out of office', icon: 'users', run: openOutOfOffice }, { label: 'Give a directive', icon: 'flag', primary: true, run: direct }]} trend={{ 'New letters': { spark: sixMonths(letters.filter(l => l.direction === 'Incoming').map(l => l.date), today) } }}><ProtoV2 label="Today"><PageV2 config={config} rows={jobs} loading={office.loading && !jobs.length} /></ProtoV2></ListTab>;
}

/* ── The dashboard as it was ───────────────────────────────────────────── */

export function DashboardTab() {
  const desk = useDeskSetup('dashboard', { buttons: [{ label: 'Official KPIs', icon: 'target', href: '/administration/official-kpis' }] });
  return <><ProtoV2 label="Manager's desk"><div className="v2g dk-only"><DeskHead desk={desk} /></div></ProtoV2><DeptHome id="administration" /></>;
}
