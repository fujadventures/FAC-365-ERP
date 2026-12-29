'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { pickedFiles } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import { Bar, Board, Card, Facts, Lines, Nothing, type BoardCard } from '@/components/proto-v2/desk';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { letterStage, mayInstruct } from '@/lib/letter-rules';
import { staffLetter, STAFF_LETTERS, type LetterLanguage, type Staff, type StaffLetter } from '@/lib/letter-sheet';
import { text } from '@/lib/office-rules';
import { apiJson } from '@/lib/api-client';
import { saveLetter } from '@/lib/letter-client';
import { openOutOfOffice } from '@/lib/approval-ui';
import type { AdvancedLetter } from '@/types';
import { AutoStrip, CodeCard, go, kindOf, languageOf, ListTab, openIn, openLetter, Paper, shortCode, uid, useAdmin, useSay, viewOf } from './shared';
import { DEPARTMENT_NAMES, faceTone, IN_TONE, INSTRUCTIONS, OUT_TONE, overLimit, spell, useLetterWork, waited, type LetterWork } from './letterWork';
import { count, dueText, dueTone, initials, percent, short, sixMonths, useOffice } from './useOffice';

/* Letters: every letter, received, sent and official, with its own code. */

const KIND_TONE: Record<string, Tone> = { Incoming: 'in', Outgoing: 'at', 'FAC official': 'ok' };
const partyOf = (l: AdvancedLetter) => (l.direction === 'Incoming' ? l.senderName : l.recipient) || '—';
const newButton = { label: 'New letter', icon: 'plus' as const, primary: true, run: () => go('write') };
const HOME = { label: 'Administration', href: '/administration' };

/** What every letter list shows in the drawer. */
function drawer(work: LetterWork): Partial<PageConfig<AdvancedLetter>> {
  return {
    detailRef: l => l.letterNo || l.id, detailTitle: l => l.subject || l.letterNo,
    detailTop: l => <div className="dk-b">{l.letterNo ? <CodeCard code={l.letterNo} note={kindOf(l)} /> : null}{l.instruction ? <div className="dk-tip"><b><Icon name="flag" size={16} />{l.instruction}</b>{l.instructionBy} · {short(l.instructionAt)}</div> : null}</div>,
    comments: l => (l.comments ?? []).map(c => ({ who: c.userName || c.user || '—', when: c.date, text: c.text })), onComment: work.comment,
    history: l => (l.auditTrail ?? []).map(t => ({ title: `${t.action}${t.userName ? ' · ' + t.userName : ''}`, meta: [t.details, t.date].filter(Boolean).join(' · ') })),
    documents: l => (l.attachments ?? []).map(a => ({ name: a.name, meta: l.direction === 'Incoming' ? 'Scanned copy' : 'Attached to the letter', href: a.url })),
    canDelete: l => (l.direction === 'Incoming' ? (work.inFace(l) !== 'Registered' ? 'Letters being handled stay on file. Close the letter instead.' : work.handles) : work.removable(l)),
    onDelete: l => work.update(l, { archivedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') }, 'Deleted', 'Taken off the list; kept in the archive'),
    home: HOME, idOf: l => l.id, listSub: 'Click a row to open it',
  };
}
const detailsOf = (work: LetterWork, l: AdvancedLetter): [string, string][] => (l.direction === 'Incoming' ? [
  ['Their number', l.referenceNo || '—'], ...(l.issuedNo ? [['Number given by mistake', l.issuedNo] as [string, string]] : []), ['Department that answers', l.respDept || '—'], ['Copies to', (l.copyTo ?? []).join(', ') || '—'], ['Notes', l.description || '—'],
] : [
  ['Written by', l.createdByName || l.createdBy || '—'], ['Answers letter', l.threadId || '—'], ['Date', short(l.date)], ['Language', languageOf(l)], ['Signed by', l.signatures?.length ? l.signatures[l.signatures.length - 1].userName : '—'],
  ['Received by', l.delivery ? `${l.delivery.receivedBy} · ${l.delivery.method} · ${short(l.delivery.date)}` : '—'], ['Files', String(l.attachments?.length ?? 0)],
]);

/* ── All letters ───────────────────────────────────────────────────────── */

export function AllLetters() {
  const work = useLetterWork(), office = useOffice();
  const [code, setCode] = useState('');
  const rows = useMemo(() => [...work.mail].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.letterNo || '').localeCompare(a.letterNo || '')), [work.mail]);
  const find = (typed: string) => { const want = typed.trim().toUpperCase(); return want ? rows.find(l => (l.letterNo || '').toUpperCase() === want) ?? rows.find(l => (l.letterNo || '').toUpperCase().endsWith(want)) : undefined; };
  /* A scanned QR opens /administration/letters?code=… */
  const asked = typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('code') || '';
  useEffect(() => { const hit = asked ? find(asked) : undefined; if (hit) openIn('letters', hit.id); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [asked, rows.length]);
  const mine = rows.filter(work.mine), next = mine[0] ?? rows.find(l => l.direction === 'Outgoing') ?? rows[0];
  const month = office.today.slice(0, 7);
  const sent = rows.filter(l => l.direction === 'Outgoing' && letterStage(l) === 'sent');
  const signed = rows.filter(l => l.signatures?.length);
  const config: PageConfig<AdvancedLetter> = {
    ...drawer(work), idOf: l => l.id, title: 'All letters', purpose: 'Administration · every letter in one register', crumb: 'Letters', icon: 'mail', home: HOME,
    columns: [
      { key: 'letterNo', label: 'Letter code', kind: 'ref', value: l => l.letterNo || l.id }, { key: 'subject', label: 'Subject', clamp: true }, { key: 'kind', label: 'Type', value: kindOf },
      { key: 'party', label: 'From or to', value: partyOf }, { key: 'holder', label: 'Waiting on', kind: 'person', value: work.holder }, { key: 'date', label: 'Date', kind: 'date' }, { key: 'status', label: 'Status', kind: 'status', value: work.face, tone: l => faceTone(l, work.face(l)) },
    ],
    statusOf: work.face, statusTone: { ...OUT_TONE, ...IN_TONE },
    searchText: l => [l.letterNo, l.issuedNo, l.subject, partyOf(l), l.referenceNo, l.createdByName, work.holder(l), work.face(l)].join(' '), emptyText: 'No letters yet',
    kpis: list => {
      const took = list.filter(l => l.direction === 'Outgoing' && l.approvalDate && l.submittedAt).map(l => Math.max(0, (Date.parse(l.approvalDate!) - Date.parse(l.submittedAt!.slice(0, 10))) / 864e5));
      return [
        { label: 'Waiting on me', value: String(list.filter(work.mine).length), note: 'Read, sign or send', tone: 'at', icon: 'checks', tab: 'Waiting on me' },
        { label: 'Late', value: String(list.filter(work.late).length), note: 'Past the time to answer', tone: list.some(work.late) ? 'cr' : 'ok', icon: 'alert', tab: 'Late' },
        { label: 'Received this month', value: String(list.filter(l => l.direction === 'Incoming' && (l.date || '').startsWith(month)).length), note: 'All registered', tone: 'in', icon: 'inbox' },
        { label: 'Sent this month', value: String(list.filter(l => l.direction === 'Outgoing' && (l.sentDate || '').startsWith(month)).length), note: `${sent.filter(l => !l.delivery).length} without proof of receipt`, tone: 'ok', icon: 'send' },
        { label: 'Average approval', value: took.length ? `${(took.reduce((a, b) => a + b, 0) / took.length).toFixed(1)} days` : '—', note: 'Target 2 days', tone: 'ok', icon: 'clock' },
        { label: 'Checked by QR', value: signed.length ? `${percent(signed.filter(l => l.checkCode).length, signed.length)}%` : '—', note: signed.length ? 'Signed letters with a check code' : 'No signed letter yet', tone: 'ok', icon: 'qr' },
      ];
    },
    tabs: [{ label: 'Waiting on me', match: work.mine }, { label: 'Late', match: work.late }, { label: 'Confidential', match: l => !!l.isConfidential }, { label: 'Closed', match: l => !work.open(l) && letterStage(l) !== 'draft' }],
    filters: [{ key: 'kind', label: 'Type', value: kindOf }, { key: 'party', label: 'Office', value: partyOf }, { key: 'priority', label: 'Priority', value: l => l.priority || '—' }],
    views: [
      { label: 'Board', render: (list, open) => <Board max={5} columns={[['Waiting on me', 'at', work.mine], ['With others', 'in', (l: AdvancedLetter) => work.open(l) && !work.mine(l)], ['Drafts', 'nu', (l: AdvancedLetter) => letterStage(l) === 'draft' && l.direction !== 'Incoming'], ['Finished', 'ok', (l: AdvancedLetter) => !work.open(l) && letterStage(l) !== 'draft']].map(([label, tone, match]) => ({ label: label as string, tone: tone as Tone, empty: 'Nothing here', cards: list.filter(match as (l: AdvancedLetter) => boolean).map(l => card(work, l, office.today, () => open(l))) }))} /> },
      { label: 'By office', render: list => <OfficeBars list={list} /> },
    ],
    actions: [...work.outActions, ...work.inActions], more: l => detailsOf(work, l), listTitle: 'All letters', listSub: 'Received, sent and official together', flow: l => (l.direction === 'Incoming' ? ['Registered', 'Assigned', 'In progress', 'Replied'] : ['Draft', 'Review', 'Dispatch', 'Sent', 'Received']),
  };
  const aside = (
    <div className="dk-g">
      {next ? (
        <Card icon={next.direction === 'Incoming' ? 'inbox' : 'send'} title={next.subject || 'Letter'} sub={`${mine.length ? 'Next for you' : 'Newest letter'} · ${kindOf(next)}`} span="s8">
          <div className="dk-2">
            <div className="dk-b">{next.letterNo ? <CodeCard code={next.letterNo} /> : null}<Facts rows={[[next.direction === 'Incoming' ? 'From' : 'To', partyOf(next)], ['Waiting on', work.holder(next)], ['Status', work.face(next)]]} /></div>
            {next.direction === 'Incoming' ? <div className="dk-tip in"><b><Icon name="flag" size={16} />{next.instruction || 'Waits for an instruction'}</b>{next.description || (partyOf(next) !== '—' ? partyOf(next) : 'Choose what must be done, who answers and who gets a copy.')}</div> : <div className="dk-pw m"><Paper letter={next} height={260} /></div>}
          </div>
          <div className="dk-r"><button type="button" className="btn btn-secondary" onClick={() => (next.direction === 'Incoming' ? openIn('letters', next.id) : openLetter(next.id))}>Open</button><span className="sp" />
            {work.decides(next) ? <button type="button" className="btn btn-primary" onClick={() => work.sign(next)}><Icon name="edit" />Sign</button> : null}</div>
        </Card>
      ) : <Card icon="mail" title="First letter" sub="The newest letter is shown here" span="s8"><Nothing icon="edit" title="No letters yet" text="Write one on the letterhead or register one you received." action="Write a letter" run={() => go('write')} /></Card>}
      <Card icon="qr" title="Find by code" sub="Scan the barcode, or type the number" span="s4">
        <form className="dk-r" onSubmit={e => { e.preventDefault(); const hit = find(code); if (hit) { setCode(''); openIn('letters', hit.id); } else setCode(code); }}>
          <input className="dk-in" aria-label="Letter code" value={code} onChange={e => setCode(e.target.value)} placeholder="OUT-2026-00001" />
          <button type="submit" className="btn btn-secondary" disabled={!find(code)}>Open</button><small>{code.trim() && !find(code) ? 'No letter with this code' : ''}</small>
        </form>
        <Lines items={(['Incoming', 'Outgoing', 'FAC official'] as const).map(kind => { const last = rows.find(l => kindOf(l) === kind); return { key: kind, icon: kind === 'Incoming' ? 'inbox' as const : kind === 'Outgoing' ? 'send' as const : 'award' as const, tone: KIND_TONE[kind], title: last ? shortCode(last.letterNo || '—') : 'No letter yet', text: `Last ${kind === 'FAC official' ? 'official' : kind.toLowerCase()} letter`, ...(last ? { run: () => openIn('letters', last.id) } : {}) }; })} />
      </Card>
    </div>
  );
  return (
    <ListTab view="letters" buttons={[newButton]} strip={<AutoStrip keys={['reply-date', 'letter-remind', 'link-reply', 'proof']} />} aside={aside}
      trend={{ 'Received this month': { spark: sixMonths(rows.filter(l => l.direction === 'Incoming').map(l => l.date), office.today) }, 'Sent this month': { spark: sixMonths(sent.map(l => l.sentDate), office.today) }, ...(signed.length ? { 'Checked by QR': { share: percent(signed.filter(l => l.checkCode).length, signed.length) ?? 0 } } : {}) }}>
      <ProtoV2 label="Letters"><PageV2 config={config} rows={rows} /></ProtoV2>
    </ListTab>
  );
}
const card = (work: LetterWork, l: AdvancedLetter, today: string, run: () => void): BoardCard => ({
  key: l.id, code: shortCode(l.letterNo || l.id), title: l.subject || '—', text: partyOf(l), mark: work.holder(l) === '—' ? undefined : initials(work.holder(l)),
  pill: work.late(l) ? 'Late' : l.direction === 'Incoming' && work.open(l) && l.dueDate ? dueText(l.dueDate, today) : work.face(l), tone: work.late(l) ? 'cr' : l.direction === 'Incoming' && work.open(l) && l.dueDate ? dueTone(l.dueDate, today) : faceTone(l, work.face(l)), run,
});
function OfficeBars({ list }: { list: AdvancedLetter[] }) {
  const sums = Object.entries(list.reduce<Record<string, number>>((m, l) => { const k = partyOf(l); m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 12);
  return <div className="dk-b" style={{ padding: '6px 2px' }}>{sums.map(([k, n]) => <Bar key={k} label={k} value={count(n, 'letter')} share={(n / sums[0][1]) * 100} tone="in" />)}</div>;
}

/* ── Incoming ──────────────────────────────────────────────────────────── */

export function IncomingLetters() {
  const { setLetters } = useAdmin();
  const work = useLetterWork(), office = useOffice(), { say, toast } = useSay();
  const rows = useMemo(() => work.mail.filter(l => l.direction === 'Incoming').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.letterNo || '').localeCompare(a.letterNo || '')), [work.mail]);
  const waiting = rows.filter(work.needsWord);
  const [at, setAt] = useState('');
  const one = waiting.find(l => l.id === at) ?? waiting[0];
  const [v, setV] = useState<Record<string, string>>({});
  useEffect(() => { setV({ kind: INSTRUCTIONS[0], due: one?.dueDate?.slice(0, 10) ?? '', assign: one?.assignTo ? office.labelOf(one.assignTo) : '', dept: one?.respDept ?? '', copies: (one?.copyTo ?? []).join(', '), note: '', follow: 'No' }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [one?.id]);
  const copies = (v.copies || '').split(',').map(c => c.trim()).filter(Boolean);
  const may = mayInstruct(work.me);
  const month = office.today.slice(0, 7);
  const closed = rows.filter(l => ['Replied', 'Closed'].includes(work.inFace(l)));
  const onTime = closed.filter(l => !l.dueDate || !l.sentDate || l.sentDate <= l.dueDate.slice(0, 10));
  const linked = rows.filter(l => work.thread(l).answers.length);
  const senders = Object.entries(rows.reduce<Record<string, number>>((m, l) => { m[partyOf(l)] = (m[partyOf(l)] || 0) + 1; return m; }, {})).filter(([name]) => name && name !== '—').sort((a, b) => b[1] - a[1]).slice(0, 5);
  const knownOffices = [...new Set([...office.records.contact.map(c => text(c.org)), ...rows.map(partyOf)])].filter(o => o && o !== '—').sort();

  const fields = (edit: boolean): NonNullable<PageConfig<AdvancedLetter>['form']>['sections'] => [{
    legend: 'Letter', fields: [
      { name: 'from', label: 'From', required: true, render: ({ id, value, onChange }) => <><input id={id} list="dk-offices" value={value} onChange={e => onChange(e.target.value)} /><datalist id="dk-offices">{knownOffices.map(o => <option key={o} value={o} />)}</datalist></> },
      { name: 'senderRef', label: 'Their number' }, { name: 'subject', label: 'Subject', required: true, wide: true },
      ...(edit ? [] : [{ name: 'received', label: 'Date received', kind: 'date' as const, required: true }]),
      { name: 'priority', label: 'Priority', kind: 'select', options: ['Low', 'Medium', 'High', 'Urgent'], required: true }, { name: 'confidential', label: 'Confidential', kind: 'select', options: ['No', 'Yes'] },
      { name: 'dept', label: 'Department that answers', kind: 'select', options: DEPARTMENT_NAMES }, { name: 'assign', label: 'Person who answers', kind: 'select', options: office.names }, { name: 'copies', label: 'Copies to', kind: 'select', multiple: true, options: DEPARTMENT_NAMES, wide: true },
      { name: 'notes', label: 'Notes', kind: 'textarea', wide: true }, { name: 'scan', label: edit ? 'More scanned pages' : 'Scanned copy', kind: 'file', wide: true },
    ],
  }];
  const scans = (value: string) => pickedFiles(value).map(f => ({ name: f.name, size: f.size, type: f.data.slice(5, f.data.indexOf(';')), url: f.data }));
  const common = (x: Record<string, string>): Partial<AdvancedLetter> => ({ senderName: x.from.trim(), referenceNo: x.senderRef?.trim() || undefined, subject: x.subject.trim(), priority: (x.priority || 'Medium') as AdvancedLetter['priority'], isConfidential: x.confidential === 'Yes', respDept: x.dept || undefined, assignTo: x.assign ? office.handleOf(x.assign) : undefined, copyTo: x.copies ? x.copies.split(',').map(c => c.trim()).filter(Boolean) : [], description: x.notes?.trim() || x.subject.trim() });

  const config: PageConfig<AdvancedLetter> = {
    ...drawer(work), idOf: l => l.id, title: 'Incoming letters', purpose: 'Administration · register, instruct, answer on time', crumb: 'Incoming', icon: 'inbox', home: HOME,
    columns: [
      { key: 'letterNo', label: 'Letter code', kind: 'ref', value: l => l.letterNo || l.id }, { key: 'subject', label: 'Subject', clamp: true }, { key: 'senderName', label: 'From', value: partyOf },
      { key: 'instruction', label: 'Instruction', clamp: true, value: l => l.instruction || (work.open(l) ? 'Waiting' : '—') }, { key: 'assignTo', label: 'Answers', kind: 'person', value: l => (l.assignTo ? office.nameOf(l.assignTo) : l.respDept || '—') },
      { key: 'copyTo', label: 'Copies', value: l => (l.copyTo ?? []).join(', ') || '—' }, { key: 'dueDate', label: 'Reply due', value: l => (l.dueDate ? work.open(l) ? `${short(l.dueDate)} · ${dueText(l.dueDate, office.today)}` : short(l.dueDate) : '—') }, { key: 'status', label: 'Status', kind: 'status', value: work.inFace },
    ],
    statusOf: work.inFace, statusTone: IN_TONE, emptyText: 'No incoming letters yet', dateOf: l => l.date,
    searchText: l => [l.letterNo, l.issuedNo, l.subject, l.senderName, l.referenceNo, l.assignTo, l.respDept, l.instruction, work.inFace(l)].join(' '),
    kpis: list => [
      { label: 'Waiting on me', value: String(list.filter(work.mine).length), note: 'Instruct, accept or reply', tone: 'at', icon: 'checks' },
      { label: 'Reply late', value: String(list.filter(work.late).length), note: 'Past the due date', tone: list.some(work.late) ? 'cr' : 'ok', icon: 'alert', tab: 'Late' },
      { label: 'Received this month', value: String(list.filter(l => (l.date || '').startsWith(month)).length), note: 'Registered letters', tone: 'in', icon: 'inbox' },
      { label: 'Replied on time', value: closed.length ? `${percent(onTime.length, closed.length)}%` : '—', note: closed.length ? 'Target 95%' : 'No answered letter yet', tone: 'ok', icon: 'clock' },
      { label: 'Need instruction', value: String(list.filter(work.needsWord).length), note: 'From the General Manager', tone: 'at', icon: 'flag', tab: 'Needs instruction' },
      { label: 'Linked to a reply', value: String(linked.length), note: 'Reply on file', tone: 'ok', icon: 'share' },
    ],
    tabs: [{ label: 'Needs instruction', match: work.needsWord }, { label: 'Assigned to me', match: l => work.mine(l) && !!l.assignTo }, { label: 'Late', match: work.late }, { label: 'Open', match: work.open }, { label: 'Closed', match: l => !work.open(l) }],
    filters: [{ key: 'from', label: 'From', value: partyOf }, { key: 'dept', label: 'Department', value: l => l.respDept || '—' }, { key: 'priority', label: 'Priority', value: l => l.priority || '—' }],
    actions: work.inActions, more: l => detailsOf(work, l), listTitle: 'Letters received', flow: ['Registered', 'Assigned', 'In progress', 'Replied'],
    createLabel: 'Register letter', createPreset: { received: office.today, priority: 'Medium', confidential: 'No' }, onCreate: work.handles ? () => {} : undefined,
    form: {
      title: 'Register a letter', sections: fields(false), submit: 'Register and give code', flowNote: 'The letter gets its code and its reply date when it is saved',
      onSubmit: x => { const id = 'INC-' + uid(); setLetters(prev => [{ id, letterNo: '', date: x.received, type: 'External', recipient: 'FAC', status: 'New', createdBy: work.me?.username || '', createdByName: work.me?.name || '', comments: [], direction: 'Incoming', attachments: scans(x.scan), body: '', signatures: [], qrData: '', tags: ['INCOMING'], cc: [], bcc: [], auditTrail: [work.line(id, 'Registered', x.from)], ...common(x) } as unknown as AdvancedLetter, ...prev]); return { message: 'Letter registered' }; },
    },
    ...(work.handles ? {
      canEdit: work.open,
      edit: { title: 'Correct the letter', submit: 'Save', sections: fields(true), values: (l: AdvancedLetter) => ({ from: l.senderName || '', senderRef: l.referenceNo || '', subject: l.subject, priority: l.priority || 'Medium', confidential: l.isConfidential ? 'Yes' : 'No', dept: l.respDept || '', assign: l.assignTo ? office.labelOf(l.assignTo) : '', copies: (l.copyTo ?? []).join(', '), notes: l.description || '' }),
        onSave: (l: AdvancedLetter, x: Record<string, string>) => { work.update(l, { ...common(x), attachments: [...(l.attachments ?? []), ...scans(x.scan)] }, 'Changed'); return { message: 'Saved' }; } },
    } : {}),
  };
  const columns = (['Registered', 'Assigned', 'In progress', 'Replied', 'Closed'] as const).map(label => ({ label, tone: IN_TONE[label], empty: { Registered: 'Everything has an owner', Assigned: 'Nobody has a new letter', 'In progress': 'No reply is being written', Replied: 'Replies appear here', Closed: 'Letters without a reply' }[label], cards: rows.filter(l => work.inFace(l) === label).map(l => card(work, l, office.today, () => openIn('incoming', l.id))) }));
  // Without a letter to instruct, the two cards stand side by side under it, so nothing is stretched.
  const answerFirst = (
    <Card icon="clock" title="Answer first" sub="The closest dates" span={one ? '' : 's7'}>
          {rows.some(work.open) ? <Lines items={rows.filter(work.open).sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9')).slice(0, 4).map(l => ({ key: l.id, mark: initials(work.holder(l)), title: l.subject, text: `${partyOf(l)} · ${work.holder(l)}`, pill: dueText(l.dueDate, office.today), pillTone: dueTone(l.dueDate, office.today), run: () => openIn('incoming', l.id) }))} /> : <Nothing icon="check" title="Every letter is answered" text="Open letters are listed here with the days left." />}
        </Card>
  );
  const writers = <Card icon="bars" title="Who writes to us" sub="Number of letters" span={one ? '' : 's5'}>{senders.length ? senders.map(([k, n]) => <Bar key={k} label={k} value={String(n)} share={(n / senders[0][1]) * 100} tone="in" />) : <Nothing icon="inbox" title="No letters yet" text="The offices that write to us most are shown here." />}</Card>;
  const panels = (
    <div className="dk-g">
      <Card icon="flag" span={one ? 's7' : 's12'} title="The General Manager's instruction" sub={one ? `${shortCode(one.letterNo)} · ${one.subject}` : 'What to do with a letter we received'} side={waiting.length > 1 ? <button type="button" className="pill at" style={{ border: 0, cursor: 'pointer', font: 'inherit', fontSize: 12 }} onClick={() => setAt(waiting[(waiting.indexOf(one!) + 1) % waiting.length].id)}>{waiting.length} waiting · next</button> : undefined}>
        {one ? <>
          <div className="dk-r">{INSTRUCTIONS.map(i => <button key={i} type="button" disabled={!may} aria-pressed={v.kind === i} className={`dk-ch${v.kind === i ? ' on' : ''}`} onClick={() => setV({ ...v, kind: i })}>{i}</button>)}</div>
          <div className="dk-3">
            <label className="dk-f">Department that answers<select className="dk-in" disabled={!may} value={v.dept || ''} onChange={e => setV({ ...v, dept: e.target.value })}><option value="">Choose</option>{DEPARTMENT_NAMES.map(d => <option key={d}>{d}</option>)}</select></label>
            <label className="dk-f">Person<select className="dk-in" disabled={!may} value={v.assign || ''} onChange={e => setV({ ...v, assign: e.target.value })}><option value="">Its manager</option>{office.names.map(n => <option key={n}>{n}</option>)}</select></label>
            <label className="dk-f">Answer by<input type="date" className="dk-in" disabled={!may} min={office.today} value={v.due || ''} onChange={e => setV({ ...v, due: e.target.value })} /></label>
          </div>
          <label className="dk-f grow">In your words<textarea className="dk-in" rows={2} disabled={!may} value={v.note || ''} onChange={e => setV({ ...v, note: e.target.value })} placeholder="What you want to happen" /></label>
          <div className="dk-r"><small>Copies to</small>{DEPARTMENT_NAMES.filter(d => d !== v.dept).slice(0, 13).map(d => <button key={d} type="button" disabled={!may} aria-pressed={copies.includes(d)} className={`dk-ch${copies.includes(d) ? ' on' : ''}`} style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setV({ ...v, copies: (copies.includes(d) ? copies.filter(c => c !== d) : [...copies, d]).join(', ') })}>{d}</button>)}</div>
          <div className="dk-r"><label className="dk-r" style={{ fontSize: 14, fontWeight: 600 }}><input type="checkbox" disabled={!may || !v.assign} checked={v.follow === 'Yes'} onChange={e => setV({ ...v, follow: e.target.checked ? 'Yes' : 'No' })} />Follow it up as a directive</label><span className="sp" />
            <button type="button" className="btn btn-secondary" onClick={() => openIn('incoming', one.id)}>Read</button>
            <button type="button" className="btn btn-primary" disabled={!may || !(v.dept || v.assign)} title={!may ? 'Only the General Manager or the Administration manager writes the instruction' : !(v.dept || v.assign) ? 'Choose who answers' : undefined} onClick={() => void Promise.resolve(work.instruct(one, v)).then(say)}><Icon name="send" />Send</button></div>
        </> : <Nothing icon="check" title="No letter waits for an instruction" text="A new letter comes here as soon as it is registered. Choose what must be done, who answers and who gets a copy." />}
      </Card>
      {one ? <div className="dk-col s5">{answerFirst}{writers}</div> : <>{answerFirst}{writers}</>}
      <Card icon="kanban" span="s12" title="Where the letters are" sub="The colour shows the time left">{<Board columns={columns} max={2} />}</Card>
      {toast}
    </div>
  );
  return (
    <ListTab view="incoming" panels={panels} buttons={[]} trend={{ 'Received this month': { spark: sixMonths(rows.map(l => l.date), office.today) }, ...(closed.length ? { 'Replied on time': { share: percent(onTime.length, closed.length) ?? 0 } } : {}) }}>
      <ProtoV2 label="Incoming letters"><PageV2 config={config} rows={rows} /></ProtoV2>
    </ListTab>
  );
}

/* ── Outgoing ──────────────────────────────────────────────────────────── */

export function OutgoingLetters() {
  const work = useLetterWork(), office = useOffice(), { say, toast } = useSay();
  const rows = useMemo(() => work.mail.filter(l => l.direction !== 'Incoming').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.letterNo || '').localeCompare(a.letterNo || '')), [work.mail]);
  const month = office.today.slice(0, 7);
  const ready = rows.filter(l => ['review', 'sign'].includes(letterStage(l))).sort((a, b) => waited(b) - waited(a));
  const mine = ready.filter(work.decides);
  const [only, setOnly] = useState('');
  const steps: [string, Tone][] = [['Draft', 'nu'], ['Review', 'at'], ['Dispatch', 'in'], ['Sent', 'in'], ['Received', 'ok'], ['Returned', 'cr']];
  const inStep = (l: AdvancedLetter, s: string) => (s === 'Review' ? ['Review', 'Signature'].includes(work.face(l)) : work.face(l) === s);
  const noProof = rows.filter(l => letterStage(l) === 'sent' && !l.delivery).sort((a, b) => (a.sentDate || '').localeCompare(b.sentDate || ''));
  const signed = rows.filter(l => l.signatures?.length);
  const config: PageConfig<AdvancedLetter> = {
    ...drawer(work), idOf: l => l.id, title: 'Outgoing letters', purpose: 'Administration · write, sign, send and prove every letter', crumb: 'Outgoing', icon: 'send', home: HOME,
    columns: [
      { key: 'letterNo', label: 'Letter code', kind: 'ref', value: l => l.letterNo || l.id }, { key: 'subject', label: 'Subject', clamp: true }, { key: 'recipient', label: 'To', value: partyOf }, { key: 'holder', label: 'Waiting on', kind: 'person', value: work.holder },
      { key: 'waiting', label: 'Waiting', value: l => (work.open(l) ? spell(waited(l)) : '—') }, { key: 'priority', label: 'Priority', value: l => l.priority || '—' }, { key: 'proof', label: 'Received', value: l => l.delivery?.method || (letterStage(l) === 'sent' ? 'No proof yet' : '—') }, { key: 'status', label: 'Status', kind: 'status', value: work.face },
    ],
    statusOf: work.face, statusTone: OUT_TONE, emptyText: 'No outgoing letters yet', dateOf: l => l.date,
    searchText: l => [l.letterNo, l.subject, l.recipient, l.createdByName, l.referenceNo, l.threadId, work.face(l)].join(' '),
    kpis: list => {
      const took = list.filter(l => l.approvalDate && l.submittedAt).map(l => Math.max(0, (Date.parse(l.approvalDate!) - Date.parse(l.submittedAt!.slice(0, 10))) / 864e5));
      return [
        { label: 'Waiting on me', value: String(list.filter(work.mine).length), note: 'Sign, send or correct', tone: 'at', icon: 'checks' },
        { label: 'Over the limit', value: String(list.filter(overLimit).length), note: '5 days, 2 when it is urgent', tone: list.some(overLimit) ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Sent this month', value: String(list.filter(l => (l.sentDate || '').startsWith(month)).length), note: 'Signed and sent', tone: 'ok', icon: 'send', tab: 'Sent' },
        { label: 'Average approval', value: took.length ? `${(took.reduce((a, b) => a + b, 0) / took.length).toFixed(1)} days` : '—', note: 'Target 2 days', tone: 'ok', icon: 'clock' },
        { label: 'Returned', value: String(list.filter(l => letterStage(l) === 'returned').length), note: 'Needs correction', tone: list.some(l => letterStage(l) === 'returned') ? 'cr' : 'ok', icon: 'undo', tab: 'Returned' },
        { label: 'QR verified', value: signed.length ? `${percent(signed.filter(l => l.checkCode).length, signed.length)}%` : '—', note: signed.length ? 'Signed letters with a check code' : 'No signed letter yet', tone: 'ok', icon: 'qr' },
      ];
    },
    tabs: ['Draft', 'Review', 'Dispatch', 'Sent', 'Received', 'Returned'].map(label => ({ label, match: (l: AdvancedLetter) => (label === 'Sent' ? letterStage(l) === 'sent' : inStep(l, label)) })),
    ...(only ? { firstTab: only } : {}),
    filters: [{ key: 'to', label: 'To', value: partyOf }, { key: 'priority', label: 'Priority', value: l => l.priority || '—' }, { key: 'by', label: 'Written by', value: l => l.createdByName || '—' }],
    extraButtons: [{ label: 'Templates', icon: 'file', run: () => go('templates') }, { label: 'Out of office', icon: 'users', run: () => openOutOfOffice() }],
    actions: work.outActions, more: l => detailsOf(work, l), listTitle: 'Letters sent and in work', flow: ['Draft', 'Review', 'Dispatch', 'Sent', 'Received'], flowStage: l => (work.face(l) === 'Signature' ? 'Review' : work.face(l)),
    onEdit: l => openLetter(l.id), canEdit: l => work.handles && ['draft', 'returned', 'review'].includes(letterStage(l)),
  };
  const panels = (
    <div className="dk-g">
      <Card icon="edit" span="s8" title={mine.length || !ready.length ? 'Ready to sign' : 'With the General Manager'} sub="Read it, then sign. The server adds the signature, the stamp and the QR code" side={mine.length > 1 ? <button type="button" className="btn btn-primary btn-xs" onClick={() => { if (window.confirm(`Sign all ${mine.length} letters?`)) { mine.forEach(work.sign); say({ message: `${mine.length} letters signed` }); } }}>Sign all {mine.length}</button> : undefined}>
        {ready.length ? <div className="dk-2">{ready.slice(0, 2).map(l => (
          <article key={l.id} className="dk-lpv">
            <Paper letter={l} height={168} />
            <div className="dk-b" style={{ gap: 6, height: '100%' }}><small>{shortCode(l.letterNo)}</small><b>{l.subject}</b><small>{partyOf(l)} · {l.createdByName}</small><span><span className={`pill ${overLimit(l) ? 'cr' : 'at'}`}>{spell(waited(l))}</span></span>
              <div className="dk-r" style={{ marginTop: 'auto' }}><button type="button" className="btn btn-secondary btn-xs" onClick={() => openLetter(l.id)}>Read</button>{work.decides(l) ? <button type="button" className="btn btn-primary btn-xs" onClick={() => { work.sign(l); say({ message: 'Signed' }); }}>Sign</button> : null}</div></div>
          </article>))}
          {ready.length === 1 ? <Nothing icon="check" title="One letter only" text="The next letter that is sent for approval stands here." action="Write a letter" run={() => go('write')} /> : null}
        </div> : <Nothing icon="edit" title="No letter waits for a signature" text="A letter comes here when Administration sends it for approval. It opens on the letterhead, exactly as it will be printed." action="Write a letter" run={() => go('write')} />}
      </Card>
      <Card icon="shield" span="s4" title="Who signs" sub="The General Manager signs every letter">
        <Lines items={[
          { key: 'gm', mark: initials(office.signer?.name), title: office.signer?.name || 'No General Manager account yet', text: office.signer ? 'Reads, approves and signs' : 'Add it in the user accounts', pill: office.away.some(a => a.username === office.signer?.username) ? 'Away' : office.signer ? 'Here' : 'Missing', pillTone: office.signer ? 'ok' : 'cr' },
          { key: 'sig', icon: 'edit', title: 'Signature', text: office.signer?.signature ? 'On file, kept on the server' : 'Not on file: letters print without it', pill: office.signer?.signature ? 'On file' : 'Missing', pillTone: office.signer?.signature ? 'ok' : 'at' },
          { key: 'stamp', icon: 'award', title: 'Stamp', text: `${signed.filter(l => (l.signatures?.[0]?.signedAt || '').startsWith(month)).length} letters signed this month`, action: 'Log', onAction: () => go('templates') },
        ]} />
      </Card>
      <Card icon="route" span="s7" title="From draft to received" sub="Click a step to see its letters"><div className="dk-arrow">{steps.map(([s, tone]) => { const n = rows.filter(l => inStep(l, s)).length; return <button key={s} type="button" className={tone} onClick={() => setOnly(s)}><b>{n}</b><span>{s}</span></button>; })}</div></Card>
      <Card icon="receipt" span="s5" title="Sent, no proof yet" sub="The ERP asks again after 3 days">
        {noProof.length ? <Lines items={noProof.slice(0, 2).map(l => ({ key: l.id, icon: 'mail', tone: 'at', title: partyOf(l), text: `${shortCode(l.letterNo)} · sent ${short(l.sentDate)}`, action: 'Record', onAction: () => openIn('outgoing-letters', l.id) }))} /> : <Nothing icon="check" title="Every sent letter has its proof" text="Letters without a stamped copy or an answer are listed here." />}
      </Card>
      {toast}
    </div>
  );
  return (
    <ListTab view="outgoing-letters" buttons={[newButton]} panels={panels} trend={{ 'Sent this month': { spark: sixMonths(rows.map(l => l.sentDate), office.today) }, ...(signed.length ? { 'QR verified': { share: percent(signed.filter(l => l.checkCode).length, signed.length) ?? 0 } } : {}) }}>
      <ProtoV2 label="Outgoing letters"><PageV2 key={only} config={config} rows={rows} /></ProtoV2>
    </ListTab>
  );
}

/* ── FAC official letters ──────────────────────────────────────────────── */

const STAFF_ICON = { 'Salary certificate': 'wallet', 'NOC to travel': 'globe', 'Experience letter': 'award', 'To whom it may concern': 'file' } as const;
export function OfficialFacLetters() {
  const { setLetters } = useAdmin();
  const work = useLetterWork(), office = useOffice(), { say, toast } = useSay();
  const rows = useMemo(() => work.mail.filter(l => (l.tags ?? []).includes('FAC')).sort((a, b) => (b.date || '').localeCompare(a.date || '')), [work.mail]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [staffError, setStaffError] = useState('');
  const [kind, setKind] = useState<StaffLetter>('Salary certificate');
  const [who, setWho] = useState('');
  const [to, setTo] = useState('');
  const [language, setLanguage] = useState<LetterLanguage>('English');
  const [busy, setBusy] = useState(false);
  const made = useRef(false);
  useEffect(() => { if (work.handles) apiJson<Staff[]>('/api/letters/employees').then(setStaff).catch(e => setStaffError(e instanceof Error ? e.message : 'The staff list could not be read.')); }, [work.handles]);
  const person = staff.find(p => p.id === who);
  const month = office.today.slice(0, 7);
  const draft = useMemo(() => (person ? staffLetter(kind, person, to.trim() || (language === 'Arabic' ? 'من يهمه الأمر' : 'Whom it may concern'), language) : null), [person, kind, to, language]);
  const noPay = kind === 'Salary certificate' && !!person && !person.hasSalary;
  const shown = useMemo(() => (draft ? { id: 'new', letterNo: '', date: office.today, subject: draft.subject, body: draft.body, recipient: to, tags: ['FAC', 'lang:' + language], status: 'Draft', signatures: [] } as unknown as AdvancedLetter : null), [draft, to, language, office.today]);
  const make = async () => {
    if (!draft || made.current) return;
    made.current = true; setBusy(true);
    const id = 'FAC-' + uid();
    const answer = await saveLetter({ id, letterNo: '', date: office.today, subject: draft.subject, recipient: to.trim() || 'Whom it may concern', description: draft.subject, type: kind, priority: 'Medium', status: 'Pending Manager Approval', createdBy: '', createdByName: '', comments: [], attachments: [], direction: 'Outgoing', body: draft.body, signatures: [], qrData: '', tags: ['FAC', 'lang:' + language, 'staff:' + person!.name], cc: [], bcc: [], auditTrail: [work.line(id, 'Submitted', `${kind} · ${person!.name}`)], templateId: kind } as unknown as AdvancedLetter);
    made.current = false; setBusy(false);
    if ('error' in answer) { say(answer); return; }
    setLetters(prev => [answer.letter, ...prev.filter(l => l.id !== id)]);
    setWho(''); setTo('');
    say({ message: `${answer.letter.letterNo} sent to the General Manager` });
  };
  const subject = (l: AdvancedLetter) => (l.tags ?? []).find(t => t.startsWith('staff:'))?.slice(6) || l.createdByName || '—';
  const FAC: Record<string, string> = { Draft: 'Requested', Review: 'Signature', Dispatch: 'Issued', Sent: 'Issued', Received: 'Issued' };
  const face = (l: AdvancedLetter) => FAC[work.face(l)] ?? work.face(l);
  const issued = rows.filter(l => face(l) === 'Issued');
  const auto = rows.filter(l => (l.tags ?? []).some(t => t.startsWith('staff:')));
  const config: PageConfig<AdvancedLetter> = {
    ...drawer(work), idOf: l => l.id, title: 'FAC official letters', purpose: 'Administration · letters for staff and partners, checked by QR', crumb: 'FAC official', icon: 'award', home: HOME,
    columns: [
      { key: 'letterNo', label: 'Letter code', kind: 'ref', value: l => l.letterNo || l.id }, { key: 'subject', label: 'Letter', clamp: true }, { key: 'staff', label: 'For', kind: 'person', value: subject }, { key: 'recipient', label: 'Addressed to', value: partyOf },
      { key: 'holder', label: 'Waiting on', kind: 'person', value: work.holder }, { key: 'waiting', label: 'Waiting', value: l => (work.open(l) ? spell(waited(l)) : '—') }, { key: 'language', label: 'Language', value: languageOf }, { key: 'status', label: 'Status', kind: 'status', value: face },
    ],
    statusOf: face, statusTone: { Requested: 'nu', Signature: 'at', Issued: 'ok', Returned: 'cr', Filed: 'nu' }, emptyText: 'No FAC official letters yet', dateOf: l => l.date, searchText: l => [l.letterNo, l.subject, l.recipient, subject(l), l.type].join(' '),
    kpis: list => {
      const took = list.filter(l => l.signatures?.length && l.submittedAt).map(l => Math.max(0, (Date.parse(l.signatures[0].signedAt.replace(' ', 'T')) - Date.parse(l.submittedAt!.replace(' ', 'T'))) / 36e5)).filter(Number.isFinite);
      return [
        { label: 'Waiting on me', value: String(list.filter(work.mine).length), note: 'Read, sign or send', tone: 'at', icon: 'checks' }, { label: 'Over the limit', value: String(list.filter(overLimit).length), note: 'Past the reply limit', tone: list.some(overLimit) ? 'cr' : 'ok', icon: 'alert' },
        { label: 'Issued this month', value: String(issued.filter(l => (l.signatures?.[0]?.signedAt || l.date || '').startsWith(month)).length), note: 'Signed letters', tone: 'ok', icon: 'file', tab: 'Issued' }, { label: 'Made automatically', value: String(auto.length), note: 'Filled from the staff file', tone: 'ok', icon: 'cpu' },
        { label: 'Average time', value: took.length ? spell(Math.round(took.reduce((a, b) => a + b, 0) / took.length)) : '—', note: took.length ? 'Request to signature' : 'No signed letter yet', tone: 'ok', icon: 'clock' }, { label: 'With a check code', value: String(list.filter(l => l.checkCode).length), note: 'Can be checked by QR', tone: 'ok', icon: 'qr' },
      ];
    },
    tabs: ['Requested', 'Signature', 'Issued', 'Returned'].map(label => ({ label, match: (l: AdvancedLetter) => face(l) === label })), filters: [{ key: 'type', label: 'Type', value: l => l.type || '—' }, { key: 'for', label: 'For', value: subject }],
    actions: work.outActions, more: l => detailsOf(work, l), listTitle: 'Official letters', flow: ['Requested', 'Signature', 'Issued'], onEdit: l => openLetter(l.id), canEdit: l => work.handles && ['draft', 'returned', 'review'].includes(letterStage(l)),
  };
  const panels = (
    <div className="dk-g">
      <Card icon="award" span="s7" title="Make an official letter" sub="The details come from the employee's file in Human Resources" spread>
        <div className="dk-3" style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }}>{STAFF_LETTERS.map(k => <button key={k} type="button" aria-pressed={kind === k} className={`dk-start${kind === k ? ' on' : ''}`} style={{ flexDirection: 'column', alignItems: 'flex-start' }} onClick={() => setKind(k)}><Icon name={STAFF_ICON[k]} size={20} />{k}</button>)}</div>
        <div className="dk-2">
          <label className="dk-f">Employee<select className="dk-in" value={who} disabled={!staff.length} onChange={e => setWho(e.target.value)}><option value="">{staffError || (staff.length ? 'Choose an employee' : 'No employees to show')}</option>{staff.map(p => <option key={p.id} value={p.id}>{p.name} · {p.number}</option>)}</select></label>
          <label className="dk-f">Addressed to<input className="dk-in" value={to} onChange={e => setTo(e.target.value)} placeholder="Name of the bank, embassy or office" /></label>
        </div>
        <div className="dk-3">{([['Job', person?.job], ['Department', person?.dept], ['Joined', person?.joined ? short(person.joined) : ''], ['Employee number', person?.number], ['Nationality', person?.nationality], ['Salary', person ? person.hasSalary ? 'Added when it is signed' : 'Not on file' : '']] as const).map(([k, x]) => <div key={k} className="dk-t nu" style={{ padding: '9px 12px' }}><div><small>{k}</small><b>{x || '—'}</b></div></div>)}</div>
        {noPay ? <div className="dk-tip cr"><b><Icon name="alert" size={16} />No salary on file</b>Human Resources must add the salary of this employee first.</div> : null}
        <div className="dk-r">{(['English', 'Arabic', 'Both'] as const).map(l => <button key={l} type="button" aria-pressed={language === l} className={`dk-ch${language === l ? ' on' : ''}`} onClick={() => setLanguage(l)}>{l}</button>)}<span className="sp" /><small>The General Manager signs it</small>
          <button type="button" className="btn btn-primary" disabled={!draft || noPay || busy || !work.handles} title={!work.handles ? 'Only Administration writes these letters' : !person ? 'Choose an employee' : undefined} onClick={() => void make()}><Icon name="send" />Make the letter</button></div>
      </Card>
      <Card icon="eye" span="s5" title={shown ? 'The letter' : issued[0] ? 'The last one issued' : 'The letterhead'} sub={shown ? shown.subject : issued[0]?.subject || 'Choose an employee to see the letter here'}>
        <Paper letter={shown ?? issued[0] ?? ({ id: 'blank', letterNo: '', date: '', subject: '', body: '<p></p>', tags: ['lang:English'], signatures: [], status: 'Draft' } as unknown as AdvancedLetter)} height={430} />
      </Card>
      {toast}
    </div>
  );
  return (
    <ListTab view="fac-official" buttons={[{ ...newButton, run: () => go('write', { folder: 'fac' }) }]} panels={panels} trend={{ 'Issued this month': { spark: sixMonths(issued.map(l => l.signatures?.[0]?.signedAt || l.date), office.today) }, ...(rows.length ? { 'Made automatically': { share: percent(auto.length, rows.length) ?? 0 } } : {}) }}>
      <ProtoV2 label="FAC official letters"><PageV2 config={config} rows={rows} /></ProtoV2>
    </ListTab>
  );
}
