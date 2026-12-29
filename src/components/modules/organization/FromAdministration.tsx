'use client';

import { useState, type ReactNode } from 'react';
import { Card, Lines, type Line } from '@/components/proto-v2/desk';
import { directiveOpen, isFor, isMe, paperFace, text, worksOnDirective, type OfficeRow } from '@/lib/office-rules';
import { paperLetter } from '../administration/desk/Directives';
import { AskWindow, Paper, useSay, type Ask } from '../administration/desk/shared';
import { count, dueText, dueTone, initials, short, useOffice } from '../administration/desk/useOffice';

/* What Administration sends to the other departments: circulars to read, work asked for, visitors to answer
   and the published documents. Shown on the Approvals page, and only while there is something in it. */

export function useFromAdministration(): (() => ReactNode) | undefined {
  const office = useOffice();
  const { say, toast } = useSay();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [open, setOpen] = useState('');
  const { me, today, records } = office;
  // The people of Administration have all of this on their own pages.
  if (office.office || !me.username) return undefined;

  const read = new Set(office.reads.filter(r => r.username === me.username).map(r => r.recordId));
  const papers = records.paper.filter(r => paperFace(r, today) === 'In force' && isFor(r.audience, me)).sort((a, b) => Number(read.has(a.id)) - Number(read.has(b.id)) || text(b.signedAt).localeCompare(text(a.signedAt)));
  const work = records.directive.filter(r => directiveOpen(r) && worksOnDirective(r, me)).sort((a, b) => text(a.due).localeCompare(text(b.due)));
  const visits = records.visit.filter(r => text(r.status) === 'Waiting' && isMe(me, r.host) && text(r.date) >= today);
  const trips = records.trip.filter(r => text(r.status) === 'To answer' && isMe(me, r.person));
  const one = papers.find(r => r.id === open) ?? papers.find(r => !read.has(r.id));
  if (!papers.length && !work.length && !visits.length && !trips.length && !office.library.length) return undefined;

  const act = (action: string, body: Record<string, unknown>, message: string) => office.act(action, body, message).then(r => { say(r); return r; });
  const report = (r: OfficeRow): Ask => ({
    title: 'Report progress', note: text(r.title), submit: 'Save',
    fields: [{ name: 'progress', label: 'Done, from 0 to 95', kind: 'number', required: true, value: String(Number(r.progress) || 0) }, { name: 'note', label: 'What happened', kind: 'textarea' }],
    run: v => act('directive.progress', { id: r.id, ...v }, 'Progress saved'),
  });
  const finish = (r: OfficeRow): Ask => ({ title: 'Finish the directive', note: text(r.title), submit: 'Finish', fields: [{ name: 'note', label: 'What was done', kind: 'textarea', required: true }], run: v => act('directive.done', { id: r.id, ...v }, 'Sent to who asked') });

  const answers: Line[] = [
    ...visits.map(r => ({ key: r.id, icon: 'user' as const, title: text(r.guest), text: `${text(r.subject)} · ${short(r.date)}, ${text(r.start)}`, action: 'Answer', primary: true, onAction: () => setAsk({ title: text(r.guest), note: `${text(r.subject)} · ${short(r.date)}, ${text(r.start)}`, submit: 'Send', fields: [{ name: 'answer', label: 'Your answer', kind: 'select', options: ['Yes', 'No'], required: true, value: 'Yes' }, { name: 'reason', label: 'Reason, when you say no', kind: 'textarea' }], run: async v => v.answer === 'Yes' ? act('visit.confirm', { id: r.id }, 'Visitor confirmed') : v.reason.trim() ? act('visit.decline', { id: r.id, reason: v.reason }, 'Answer sent') : { error: 'Write the reason.' } }) })),
    ...trips.map(r => ({ key: r.id, icon: 'pin' as const, title: text(r.title), text: `${text(r.place)} · ${short(r.from)}`, action: 'Answer', primary: true, onAction: () => setAsk({ title: text(r.title), note: `${text(r.place)} · ${short(r.from)}`, submit: 'Send', fields: [{ name: 'answer', label: 'Your answer', kind: 'select', options: ['Yes', 'No'], required: true, value: 'Yes' }, { name: 'reason', label: 'Reason, when you say no', kind: 'textarea' }], run: async v => v.answer === 'Yes' ? act('trip.accept', { id: r.id }, 'Answer sent') : v.reason.trim() ? act('trip.decline', { id: r.id, reason: v.reason }, 'Answer sent') : { error: 'Write the reason.' } }) })),
  ];
  const cards: { key: string; node: (span: string) => ReactNode }[] = [];
  if (one) cards.push({ key: 'read', node: span => (
    <Card key="read" icon="mega" span={span} title={text(one.title)} sub={`${one.code} · ${short(one.signedAt || one.from)}`} side={read.has(one.id) ? <span className="pill ok">Read</span> : <span className="pill at">Not read yet</span>}>
      <div className="dk-pw m"><Paper letter={paperLetter(one)} height={260} /></div>
      <div className="dk-r"><button type="button" className="btn btn-secondary" onClick={() => setAsk({ title: text(one.title), note: text(one.body), submit: read.has(one.id) ? 'Close' : 'I have read it', fields: [], run: async () => (read.has(one.id) ? {} : act('paper.read', { id: one.id }, 'Thank you')) })}>Read all of it</button><span className="sp" />
        {read.has(one.id) ? null : <button type="button" className="btn btn-primary" onClick={() => void act('paper.read', { id: one.id }, 'Thank you')}>I have read it</button>}</div>
    </Card>) });
  if (papers.length > 1 || (papers.length && !one)) cards.push({ key: 'papers', node: span => (
    <Card key="papers" icon="layers" span={span} title="Circulars and decisions" sub={`${count(papers.filter(r => !read.has(r.id)).length, 'paper')} to read`}>
      <Lines items={papers.slice(0, 5).map(r => ({ key: r.id, icon: 'mega', title: text(r.title), text: `${r.code} · ${short(r.signedAt || r.from)}`, pill: read.has(r.id) ? 'Read' : 'Not read yet', pillTone: read.has(r.id) ? 'ok' : 'at', run: () => setOpen(r.id) }))} />
    </Card>) });
  if (work.length) cards.push({ key: 'work', node: span => (
    <Card key="work" icon="flag" span={span} title="Asked from me" sub="Report the progress, or say that it is finished">
      <ul className="dk-l">{work.slice(0, 5).map(r => (
        <li key={r.id}><i className="dk-ic in">{initials(office.nameOf(r.asker))}</i><div><b>{text(r.title)}</b><small>{`Asked by ${office.nameOf(r.asker)}`} · {`${Number(r.progress) || 0}%`}</small></div>
          <span className={`pill ${dueTone(r.due, today)}`}>{dueText(r.due, today)}</span>
          {text(r.status) === 'Finished' ? <span className="pill in">Waiting for closing</span> : <><button type="button" className="btn btn-xs btn-secondary" onClick={() => setAsk(report(r))}>Report</button><button type="button" className="btn btn-xs btn-primary" onClick={() => setAsk(finish(r))}>Finish</button></>}</li>))}</ul>
    </Card>) });
  if (answers.length) cards.push({ key: 'answers', node: span => <Card key="answers" icon="cal" span={span} title="Waits for your answer" sub="Visitors and invitations"><Lines items={answers.slice(0, 5)} /></Card> });
  if (office.library.length) cards.push({ key: 'library', node: span => (
    <Card key="library" icon="folder" span={span} title="Documents for staff" sub="Published by Administration">
      <Lines items={office.library.slice(0, 5).map(d => ({ key: d.id, icon: 'file', title: d.name, text: [d.folder, `Version ${d.version}`].filter(Boolean).join(' · '), ...(d.file ? { action: 'Download', onAction: () => { window.location.href = `/api/office?doc=${encodeURIComponent(d.id)}`; } } : { pill: 'No file' }) }))} />
    </Card>) });
  // The paper to read stands beside a column of the other cards, so every row is full whatever their number is.
  const rest = one ? cards.slice(1) : cards, beside = one ? rest.slice(0, rest.length === 3 ? 3 : 2) : [], below = one ? rest.slice(beside.length) : rest;
  const wide = below.length === 1 ? 's12' : below.length === 3 ? 's4' : 's6';
  return () => <div className="v2g" style={{ gridColumn: '1/-1', zIndex: ask ? 60 : undefined }}><div className="dk-g">
    {one ? cards[0].node(beside.length ? 's6' : 's12') : null}
    {beside.length ? <div className="dk-col s6">{beside.map(c => c.node(''))}</div> : null}
    {below.map(c => c.node(wide))}
    {ask ? <AskWindow key={ask.title} ask={ask} close={() => setAsk(null)} /> : null}{toast}</div></div>;
}
