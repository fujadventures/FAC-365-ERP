'use client';

import { useEffect, useRef, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import { Bar, Card, Lines, Nothing, Switch } from '@/components/proto-v2/desk';
import type { PageConfig } from '@/components/proto-v2/types';
import { headOfOffice, RULES, ruleOn, text, type OfficeRow } from '@/lib/office-rules';
import { LETTER_STARTS } from '@/lib/letter-sheet';
import { apiJson } from '@/lib/api-client';
import type { AdvancedLetter } from '@/types';
import { AskWindow, AutoStrip, CodeCard, go, ListTab, openLetter, OpenTab, Paper, shortCode, useSay, type Ask } from './shared';
import { useLetterWork } from './letterWork';
import { count, historyOf, initials, sixMonths, stepsOf, useOffice } from './useOffice';

/* Templates and contacts; codes and automation. */

type MarkInfo = { at: string; may: boolean };
export function TemplatesContacts() {
  const work = useLetterWork(), office = useOffice(), { say, toast } = useSay();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [marks, setMarks] = useState<{ signature: MarkInfo; stamp: MarkInfo } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<'signature' | 'stamp'>('signature');
  const look = () => apiJson<{ signature: MarkInfo; stamp: MarkInfo }>('/api/letters/marks').then(setMarks).catch(() => undefined);
  useEffect(() => { void look(); }, []);
  const upload = (file?: File) => {
    if (!file) return;
    if (file.type !== 'image/png') { say({ error: 'Choose a PNG picture with a clear background.' }); return; }
    const reader = new FileReader();
    reader.onload = () => void apiJson('/api/letters/marks', { method: 'POST', body: JSON.stringify({ kind, image: reader.result }) }).then(() => { say({ message: 'Saved on the server' }); void look(); void office.reload(); }).catch(e => say({ error: e instanceof Error ? e.message : 'The picture was not saved.' }));
    reader.readAsDataURL(file);
  };
  const signed = work.mail.filter(l => l.signatures?.length).sort((a, b) => b.signatures[0].signedAt.localeCompare(a.signatures[0].signedAt));
  const used = (id: string) => work.mail.filter(l => l.templateId === id).length;
  const saved = office.records.template;
  const all = [...LETTER_STARTS.map(t => ({ id: t.id, name: t.name, own: false, body: t.body })), ...saved.map(t => ({ id: t.id, name: text(t.name), own: true, body: text(t.body) }))];
  const [shown, setShown] = useState(LETTER_STARTS[0].id);
  const one = all.find(t => t.id === shown) ?? all[0];
  const write = () => setAsk({
    title: 'Save a letter as a template', note: 'The text of the letter becomes a new start for everybody in Administration.', submit: 'Save template', fields: [{ name: 'name', label: 'Name', required: true }, { name: 'letter', label: 'Letter', kind: 'select', required: true, options: work.mail.filter(l => l.direction !== 'Incoming' && l.body && !/\{\{salary/.test(l.body) && !l.isConfidential).slice(0, 60).map(l => `${l.letterNo} · ${l.subject}`) }],
    run: async v => { const l = work.mail.find(x => v.letter.startsWith(x.letterNo + ' ·')); const r = await office.act('template.save', { name: v.name, subject: l?.subject, body: l?.body }, 'Template saved'); if (!r.error) say(r); return r; },
  });
  const rows = office.records.contact;
  const lettersOf = (c: OfficeRow) => work.mail.filter(l => [l.recipient, l.senderName].some(n => n && [text(c.org).toLowerCase(), text(c.name).toLowerCase()].includes(n.toLowerCase()))).length;
  const known = new Set(rows.flatMap(c => [text(c.org).toLowerCase(), text(c.name).toLowerCase()]));
  const unknown = Object.entries(work.mail.reduce<Record<string, number>>((m, l) => { const n = (l.direction === 'Incoming' ? l.senderName : l.recipient) || ''; if (n && !known.has(n.toLowerCase())) m[n] = (m[n] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const kinds = ['Government', 'Bank', 'Company', 'School', 'Media', 'Person', 'Other'];
  const sections = [{ legend: 'Contact', fields: [{ name: 'org', label: 'Organisation', required: true }, { name: 'name', label: 'Person', required: true }, { name: 'job', label: 'Job title' }, { name: 'kind', label: 'Kind', kind: 'select' as const, options: kinds }, { name: 'phone', label: 'Phone' }, { name: 'email', label: 'Email' }, { name: 'address', label: 'Address', kind: 'textarea' as const, wide: true }] }];
  const config: PageConfig<OfficeRow> = {
    title: 'Contacts', purpose: 'Administration · the offices we write to', crumb: 'Templates and contacts', home: { label: 'Administration', href: '/administration' }, icon: 'users', idOf: r => r.id, detailRef: r => r.code, detailTitle: r => text(r.org),
    columns: [{ key: 'code', label: 'Code', kind: 'ref' }, { key: 'org', label: 'Organisation' }, { key: 'name', label: 'Person', kind: 'person' }, { key: 'job', label: 'Job title', value: r => text(r.job) || '—' }, { key: 'phone', label: 'Phone', value: r => text(r.phone) || '—' }, { key: 'email', label: 'Email', value: r => text(r.email) || '—' }, { key: 'letters', label: 'Letters', kind: 'num', value: r => String(lettersOf(r)) }, { key: 'kind', label: 'Kind', kind: 'status', value: r => text(r.kind) || 'Other' }],
    statusOf: r => text(r.kind) || 'Other', statusTone: Object.fromEntries(kinds.map(k => [k, 'nu' as const])), emptyText: 'No contacts yet', listTitle: 'Contacts', listSub: 'The writer offers these names while you type',
    kpis: () => [
      { label: 'Templates', value: String(all.length), note: `${saved.length} of our own`, tone: 'ok', icon: 'file' }, { label: 'Contacts', value: String(rows.length), note: 'Offices and people', tone: 'in', icon: 'users' }, { label: 'Not in contacts', value: String(unknown.length), note: 'Names from letters', tone: unknown.length ? 'at' : 'ok', icon: 'user' },
      { label: 'Letters signed', value: String(signed.length), note: 'Since the start', tone: 'ok', icon: 'edit' }, { label: 'Signature', value: office.signer?.signature ? 'On file' : 'Missing', note: 'Of the General Manager', tone: office.signer?.signature ? 'ok' : 'at', icon: 'lock' }, { label: 'Stamp', value: office.signer?.stamp ? 'On file' : 'Missing', note: 'Used on signed letters only', tone: office.signer?.stamp ? 'ok' : 'at', icon: 'award' },
    ],
    filters: [{ key: 'kind', label: 'Kind', value: r => text(r.kind) || 'Other' }], history: historyOf, more: r => [['Address', text(r.address) || '—']],
    createLabel: 'New contact', ...(work.handles ? { onCreate: () => {}, form: { title: 'New contact', sections, submit: 'Save contact', onSubmit: (v: Record<string, string>) => office.act('contact.save', v, 'Contact saved') }, edit: { title: 'Change contact', submit: 'Save', values: (r: OfficeRow) => Object.fromEntries(['org', 'name', 'job', 'kind', 'phone', 'email', 'address'].map(k => [k, text(r[k])])), onSave: (r: OfficeRow, v: Record<string, string>) => office.act('contact.save', { id: r.id, ...v }) }, canDelete: () => true, onDelete: (r: OfficeRow) => office.act('contact.remove', { id: r.id }) } : {}),
  };
  const mark = (k: 'signature' | 'stamp', title: string, on: boolean) => ({ key: k, icon: k === 'stamp' ? 'award' as const : 'edit' as const, tone: on ? 'ok' as const : 'at' as const, title, text: on ? 'Kept on the server, never a public file' : 'Letters print without it until it is uploaded', ...(marks?.[k].may ? { action: on ? 'Replace' : 'Upload', onAction: () => { setKind(k); setTimeout(() => picker.current?.click(), 0); } } : { pill: on ? 'On file' : 'Missing', pillTone: on ? 'ok' as const : 'at' as const }) });
  const panels = (
    <div className="dk-g">
      <Card icon="file" span="s4" title="Templates" sub="Every one opens on the letterhead" side={work.handles ? <button type="button" className="btn btn-secondary btn-xs" onClick={write}>New</button> : undefined}>
        {all.map(t => <button key={t.id} type="button" aria-pressed={t.id === one.id} className={`dk-start${t.id === one.id ? ' on' : ''}`} onClick={() => setShown(t.id)}><Icon name={t.own ? 'star' : 'file'} size={18} /><span>{t.name}<small>{used(t.id) ? `Used in ${count(used(t.id), 'letter')}` : 'Not used yet'}</small></span></button>)}
      </Card>
      <Card icon="eye" span="s4" title={one.name} sub="As it opens in the writer">
        <Paper letter={{ id: one.id, letterNo: '', date: office.today, subject: one.name, body: one.body.replace(/\{\{([^}]+)\}\}/g, '[$1]'), tags: ['lang:' + (/[\u0600-\u06FF]/.test(one.body) ? 'Arabic' : 'English')], signatures: [], status: 'Draft' } as unknown as AdvancedLetter} height={330} />
        <div className="dk-r" style={{ marginTop: 'auto' }}>{one.own && work.handles ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => void office.act('template.remove', { id: one.id }, 'Template removed').then(say)}>Remove</button> : null}<span className="sp" /><button type="button" className="btn btn-primary btn-xs" disabled={!work.handles} onClick={() => go('write', { template: one.id })}>Write with it</button></div>
      </Card>
      <div className="dk-col s4">
        <Card icon="lock" title="Signature and stamp" sub="Only the General Manager can change them" span="">
          <Lines items={[mark('signature', office.signer?.name ? `Signature of ${office.signer.name}` : 'Signature', !!office.signer?.signature), mark('stamp', 'Stamp of the centre', !!office.signer?.stamp)]} />
          <input ref={picker} type="file" accept="image/png" hidden onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
        </Card>
        <Card icon="history" title="Stamp log" sub="Every signed letter, the newest first" span="">
          {signed.length ? <Lines items={signed.slice(0, 5).map(l => ({ key: l.id, mark: initials(l.signatures[0].userName), title: `${shortCode(l.letterNo)} · ${l.subject}`, text: `${l.signatures[0].userName} · ${l.signatures[0].signedAt}`, run: () => openLetter(l.id) }))} /> : <Nothing icon="award" title="Nothing signed yet" text="Each signature is written here by the server: who, when and which letter." />}
        </Card>
      </div>
      {unknown.length && work.handles ? <Card icon="plus" span="s12" title="Add these to the contacts" sub="Names found in letters that are not in the list"><div className="dk-r">{unknown.slice(0, 12).map(([n, k]) => <button key={n} type="button" className="dk-ch" onClick={() => setAsk({ title: `Add ${n}`, submit: 'Save contact', fields: [{ name: 'org', label: 'Organisation', required: true, value: n }, { name: 'name', label: 'Person', required: true }, { name: 'job', label: 'Job title' }, { name: 'kind', label: 'Kind', kind: 'select', options: kinds }, { name: 'phone', label: 'Phone' }, { name: 'email', label: 'Email' }], run: async v => { const r = await office.act('contact.save', v, 'Contact saved'); if (!r.error) say(r); return r; } })}>{n} · {k}</button>)}</div></Card> : null}
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </div>
  );
  return <ListTab view="templates" panels={panels} trend={{ 'Letters signed': { spark: sixMonths(signed.map(l => l.signatures[0].signedAt), office.today) } }}><ProtoV2 label="Templates and contacts"><PageV2 config={config} rows={rows} loading={office.loading} error={office.error} /></ProtoV2></ListTab>;
}

const SERIES: Record<string, string> = { 'LTR-IN': 'Incoming letters', 'LTR-OUT': 'Outgoing letters', DIR: 'Directives', CIR: 'Circulars', DEC: 'Decisions', COM: 'Committees', ROM: 'Rooms', BKG: 'Room bookings', APT: 'Visitors', INV: 'Invitations and travel', GFT: 'Gifts', CTR: 'Contracts and licences', CON: 'Contacts', DSP: 'Disposals', TPL: 'Templates' };
export function CodesAutomation() {
  const office = useOffice(), work = useLetterWork(), { say, toast } = useSay();
  const may = headOfOffice(office.me);
  const [text1, setText1] = useState('');
  const newest = [...work.mail].filter(l => l.letterNo).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  const code = text1.trim().toUpperCase();
  const hit = code ? work.mail.find(l => (l.letterNo || '').toUpperCase() === code) ?? work.mail.find(l => (l.letterNo || '').toUpperCase().endsWith(code)) : undefined;
  const year = office.today.slice(0, 4);
  const lastOf = (key: string) => Math.max(0, ...office.series.filter(s => s.series.toUpperCase().includes(key) && s.series.includes(year)).map(s => s.last));
  const series = Object.entries(SERIES).map(([key, name]) => ({ key, name, last: lastOf(key) }));
  const week = office.auto.filter(a => text(a.day) > new Date(Date.parse(office.today) - 7 * 864e5).toISOString().slice(0, 10));
  const did = (key: string, day?: string) => (day ? office.auto.filter(a => text(a.day) === day) : week).filter(a => a.rule === key).reduce((n, a) => n + Number(a.n || 0), 0);
  const total = week.reduce((n, a) => n + Number(a.n || 0), 0), on = RULES.filter(r => ruleOn(office.records.rule, r.key)).length;
  const last = office.records.directive.concat(office.records.paper, office.records.contract, office.records.visit, office.records.trip, office.records.contact).flatMap(r => stepsOf(r).slice(0, 1).map(h => ({ r, h }))).sort((a, b) => b.h.at.localeCompare(a.h.at)).slice(0, 5);
  return (
    <OpenTab view="codes" strip={<AutoStrip keys={RULES.map(r => r.key)} />} trend={{ 'Rules on': { share: (on / RULES.length) * 100 } }} kpis={[
      { label: 'Letters with a code', value: String(work.mail.filter(l => l.letterNo).length), note: 'One number, never used twice', tone: 'ok', icon: 'qr' }, { label: 'Incoming this year', value: String(lastOf('LTR-IN')), note: `Next: IN-${year}-${String(lastOf('LTR-IN') + 1).padStart(5, '0')}`, tone: 'in', icon: 'inbox' }, { label: 'Outgoing this year', value: String(lastOf('LTR-OUT')), note: `Next: OUT-${year}-${String(lastOf('LTR-OUT') + 1).padStart(5, '0')}`, tone: 'at', icon: 'send' },
      { label: 'Rules on', value: `${on} of ${RULES.length}`, note: 'Work the ERP does by itself', tone: 'ok', icon: 'cpu' }, { label: 'Done this week', value: String(total), note: 'Steps without a click', tone: 'ok', icon: 'check' }, { label: 'Signed letters', value: String(work.mail.filter(l => l.checkCode).length), note: 'Can be checked by QR', tone: 'ok', icon: 'shield' },
    ]}>
      <div className="dk-g">
        <Card icon="cpu" span="s8" title="What the ERP does by itself" sub={may ? 'Switch a rule off when you want to do it by hand' : 'The Administration manager switches the rules'}>
          <table className="dk-tb"><thead><tr><th>When</th><th>The ERP does this</th><th className="n">7 days</th><th className="n">On</th></tr></thead><tbody>{RULES.map(r => { const live = ruleOn(office.records.rule, r.key); return <tr key={r.key}><td><b>{r.when}</b></td><td>{r.does}</td><td className="n">{did(r.key)}</td><td className="n"><Switch on={live} label={r.when} disabled={!may} onChange={next => void office.act('rule.set', { key: r.key, on: next }, next ? 'Rule switched on' : 'Rule switched off').then(say)} /></td></tr>; })}</tbody></table>
        </Card>
        <div className="dk-col s4">
          <Card icon="qr" title="Check a code" sub="Scan the barcode or type the number" span="">
            <input className="dk-in" aria-label="Letter code" placeholder={`OUT-${year}-00001`} value={text1} onChange={e => setText1(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && hit) go('letters', { open: hit.id }); }} />
            {hit ?? newest ? <CodeCard code={(hit ?? newest)!.letterNo} label={hit ? 'This is our letter' : 'The newest letter'} note={(hit ?? newest)!.subject} /> : <Nothing icon="qr" title="No letter yet" text="The first letter gets the first code of the year." />}
            <div className="dk-r"><small>{code && !hit ? 'No letter with this code' : hit ? work.face(hit) : 'The QR opens the letter inside the ERP'}</small><span className="sp" /><button type="button" className="btn btn-secondary btn-xs" disabled={!(hit ?? newest)} onClick={() => go('letters', { open: (hit ?? newest)!.id })}>Open</button></div>
          </Card>
          <Card icon="shield" title="Two codes on a signed letter" span="" spread>
            <Lines items={[{ key: 'a', icon: 'qr', title: 'Its number', text: `FAC, the kind, the year and the count. The barcode carries it.` }, { key: 'b', icon: 'lock', tone: 'ok', title: 'Its check code', text: 'A random code in the QR on the paper. It shows that the letter is real, and nothing else.' }, { key: 'c', icon: 'refresh', tone: 'at', title: 'Every 1 January', text: 'The counting starts again from 00001 with the new year in the number.' }]} />
          </Card>
        </div>
        <Card icon="list" span="s7" title={`Numbers in ${year}`} sub="Every kind of record has its own series"><div className="dk-3">{series.map(s => <div key={s.key} className={`dk-t ${s.last ? 'in' : 'nu'}`}><div><b>{s.name}</b><small>FAC-{s.key}-{year}-{String(s.last || 0).padStart(5, '0')}</small></div></div>)}</div></Card>
        <Card icon="history" span="s5" title="Latest steps in the registers" sub="Written by the server">{last.length ? <Lines items={last.map(({ r, h }) => ({ key: r.id + h.at, mark: initials(h.by), title: `${r.code} · ${h.what}`, text: `${h.by}${h.note ? ` · ${h.note}` : ''}` }))} /> : RULES.slice(0, 5).map(r => <Bar key={r.key} label={r.when} value={String(did(r.key))} share={0} />)}</Card>
      </div>{toast}
    </OpenTab>
  );
}
