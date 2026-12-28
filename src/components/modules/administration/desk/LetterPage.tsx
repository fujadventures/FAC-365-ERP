'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { pickedFiles, FileField } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import { Card, Lines, Nothing, Steps, Switch } from '@/components/proto-v2/desk';
import { letterStage } from '@/lib/letter-rules';
import { bodyOf, LETTER_STARTS, openFields, pagesOf, sheetHtml } from '@/lib/letter-sheet';
import { sanitizeRichHtml } from '@/lib/sanitize';
import { saveLetter } from '@/lib/letter-client';
import { text } from '@/lib/office-rules';
import type { AdvancedLetter } from '@/types';
import { AskWindow, CodeCard, go, kindOf, OpenTab, openIn, openLetter, Paper, Scaled, shortCode, uid, useAdmin, useSay, viewOf, type Ask } from './shared';
import { faceTone, useLetterWork } from './letterWork';
import { count, initials, short, useOffice } from './useOffice';

/* One letter: written straight on the letterhead, or read with its code, its path and its story. */

const params = () => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);

export function LetterPage() {
  const { letters } = useAdmin();
  const query = params();
  const id = query.get('letter') || '';
  const letter = id ? letters.find(l => l.id === id) : undefined;
  const work = useLetterWork();
  if (id && !letter) return <OpenTab view="write"><div className="dk-g"><Card icon="search" title="This letter is not here" span="s12"><Nothing icon="lock" title="The letter was not found" text="It was removed, or it is confidential." action="All letters" run={() => go('letters')} /></Card></div></OpenTab>;
  const writes = work.handles && (!letter || (letter.direction !== 'Incoming' && ['draft', 'returned', 'review'].includes(letterStage(letter)) && !(work.decides(letter) && query.get('edit') !== '1')));
  return writes ? <Writer key={letter ? `${letter.id}` : `new:${query.get('reply') || ''}:${query.get('template') || ''}`} letter={letter} /> : letter ? <Reader key={letter.id} letter={letter} /> : <OpenTab view="write"><div className="dk-g"><Card icon="edit" title="Letters are written by Administration" span="s12"><Nothing icon="lock" title="You can read, not write" text="Ask Administration to write the letter for you." action="All letters" run={() => go('letters')} /></Card></div></OpenTab>;
}

/* ── Reading and signing ───────────────────────────────────────────────── */

function Reader({ letter }: { letter: AdvancedLetter }) {
  const work = useLetterWork(), office = useOffice(), { say, toast } = useSay();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [words, setWords] = useState('');
  const stage = letterStage(letter), face = work.face(letter), story = work.thread(letter);
  const signed = letter.signatures?.[letter.signatures.length - 1];
  const at = { draft: 0, returned: 0, review: 1, sign: 1, ready: 2, sent: letter.delivery ? 4 : 3, closed: 4 }[stage];
  const steps = [
    { label: 'Written', text: `${letter.createdByName || letter.createdBy || '—'} · ${short(letter.date)}` }, { label: 'Signature', text: signed ? `${signed.userName} · ${signed.signedAt}` : work.holder(letter) },
    { label: 'Dispatch', text: letter.sentDate ? 'Done' : 'Administration' }, { label: 'Sent', text: letter.sentDate ? short(letter.sentDate) : '—' }, { label: 'Received', text: letter.delivery ? `${letter.delivery.receivedBy} · ${short(letter.delivery.date)}` : '—' },
  ].map((s, i) => ({ ...s, state: (i < at || (i === 4 && !!letter.delivery) ? 'd' : i === at ? 'c' : '') as 'd' | 'c' | '' }));
  const pages = useMemo(() => pagesOf(bodyOf(letter)).length, [letter]);
  const missing = openFields(letter.body || '');
  const known = office.records.contact.some(c => text(c.org).toLowerCase() === (letter.recipient || '').toLowerCase() || text(c.name).toLowerCase() === (letter.recipient || '').toLowerCase());
  const act = work.outActions.filter(a => a.label !== 'Open the letter' && (a.show?.(letter) ?? true));
  const run = (a: (typeof act)[number]) => {
    if (!a.ask) { void Promise.resolve(a.run(letter) as { error?: string } | void).then(r => say(r ?? { message: a.label === 'Print' ? 'The printer window is open' : 'Done' })); return; }
    const start = a.ask.initial?.(letter) ?? {}, fields = typeof a.ask.fields === 'function' ? a.ask.fields(letter) : a.ask.fields;
    setAsk({ title: a.ask.title, submit: a.ask.submit, fields: fields.map(f => ({ name: f.name, label: f.label, options: f.options, required: f.required, value: start[f.name], kind: f.kind === 'file' || f.kind === 'money' ? 'text' : f.kind })), run: async v => { a.run(letter, v); say({ message: 'Saved' }); return {}; } });
  };
  const events = [
    ...(story.first && story.first.id !== letter.id ? [{ key: 'in', title: `Letter received · ${shortCode(story.first.letterNo)}`, text: `${story.first.senderName || '—'} · ${short(story.first.date)}`, done: true, run: () => openIn('incoming', story.first!.id) }] : []),
    ...(story.first?.instruction ? [{ key: 'ins', title: story.first.instruction, text: `${story.first.instructionBy || '—'} · ${short(story.first.instructionAt)}`, done: true }] : []),
    ...story.directives.map(d => ({ key: d.id, title: `Directive · ${shortCode(d.code)}`, text: `${text(d.title)} · ${office.nameOf(d.owner)}`, done: ['Closed', 'Done'].includes(text(d.status)), run: () => openIn('directives', d.id) })),
    ...[...(letter.auditTrail ?? [])].reverse().map(t => ({ key: t.id, title: `${t.action} · ${t.userName || '—'}`, text: [t.details, t.date].filter(Boolean).join(' · '), done: true })),
    ...(face === 'Received' ? [] : [{ key: 'now', title: { Review: 'Waits for the signature', Signature: 'Waits for the signature', Dispatch: 'Waits to be sent', Sent: 'Waits for the proof of receipt', Draft: 'Not sent for approval yet', Returned: 'Waits for the correction' }[face] ?? face, text: work.holder(letter) === '—' ? 'Administration' : work.holder(letter), done: false }]),
  ];
  return (
    <OpenTab view="write" buttons={[{ label: 'All letters', icon: 'left', run: () => go(viewOf(letter)) }]}>
      <section className="pn dk-tools" style={{ padding: '13px 16px', gap: 9 }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}><b style={{ fontSize: 17 }}>{letter.subject}</b><br /><small>{letter.recipient} · {letter.letterNo}</small></div>
        <span className="pill nu">{kindOf(letter)}</span><span className={`pill ${faceTone(letter, face)}`}>{face}</span>{['High', 'Urgent'].includes(letter.priority) ? <span className="pill at">{letter.priority}</span> : null}{letter.isConfidential ? <span className="pill cr">Confidential</span> : null}
        {work.decides(letter) && work.handles ? <button type="button" className="btn btn-secondary" onClick={() => go('write', { letter: letter.id, edit: '1' })}><Icon name="edit" />Change the text</button> : null}
        {[...act].reverse().map(a => <button key={a.label} type="button" className={`btn ${a.tone === 'primary' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => run(a)}>{a.label}</button>)}
      </section>
      <section className="pn" style={{ padding: '17px 12px' }}><Steps items={steps} /></section>
      <div className="dk-g">
        <div className="dk-col s8"><div className="dk-pw" style={{ flex: '0 0 auto' }}><Paper letter={letter} /></div>
          <Card icon="msg" title="Comments" sub="For the people who work on this letter" span="">
            {(letter.comments ?? []).length ? <Lines items={(letter.comments ?? []).map(c => ({ key: c.id, mark: initials(c.userName || c.user), title: c.userName || c.user, text: `${c.text} · ${c.date}` }))} /> : null}
            <form className="dk-r" onSubmit={e => { e.preventDefault(); if (words.trim()) { work.comment(letter, words.trim()); setWords(''); say({ message: 'Comment added' }); } }}><input className="dk-in" style={{ flex: 1, width: 'auto' }} aria-label="Comment" placeholder="Write a comment" value={words} onChange={e => setWords(e.target.value)} /><button className="btn btn-secondary" disabled={!words.trim()}>Add</button></form>
          </Card></div>
        <div className="dk-col s4">
          <Card icon="qr" title="Letter code" sub="Made by the ERP. It never changes and is never used twice" span="">
            <CodeCard code={letter.letterNo || letter.id} note={letter.checkCode ? `Check code ${letter.checkCode.slice(0, 4).toUpperCase()}-${letter.checkCode.slice(4, 8).toUpperCase()}` : 'The check code is made at the signature'} />
          </Card>
          <Card icon="checks" title="Checked for you" sub="Before the signature" span="">
            <Lines items={[
              { key: 'who', icon: known ? 'check' : 'user', tone: known ? 'ok' : 'at', title: 'Who receives it', text: known ? 'In the contacts' : `${letter.recipient || 'Nobody'} is not in the contacts`, pill: known ? 'Good' : 'Look', pillTone: known ? 'ok' : 'at' },
              { key: 'fill', icon: missing.length ? 'alert' : 'check', tone: missing.length ? 'cr' : 'ok', title: 'Everything is filled in', text: missing.length ? `Still empty: ${missing.join(', ')}` : 'No empty field', pill: missing.length ? 'Look' : 'Good', pillTone: missing.length ? 'cr' : 'ok' },
              { key: 'pages', icon: 'file', tone: 'ok', title: 'Pages', text: 'A4 letterhead', pill: String(pages), pillTone: 'nu' },
              { key: 'files', icon: 'clip', tone: 'in', title: 'Files', text: (letter.attachments ?? []).map(a => a.name).join(', ') || 'Nothing attached', pill: String(letter.attachments?.length ?? 0), pillTone: 'nu' },
              { key: 'mark', icon: 'edit', tone: office.signer?.signature ? 'ok' : 'at', title: 'Signature and stamp', text: office.signer?.signature ? 'On file' : 'No signature picture on file yet', pill: office.signer?.signature ? 'Good' : 'Look', pillTone: office.signer?.signature ? 'ok' : 'at' },
            ]} />
          </Card>
          <Card icon="history" title="The whole story" sub="Everything about this subject" span=""><ul className="dk-tl">{events.map(e => <li key={e.key} className={e.done ? '' : 'w'}><b>{'run' in e && e.run ? <button type="button" className="dk-tap" style={{ all: 'unset', cursor: 'pointer', color: 'var(--ocean)' }} onClick={e.run}>{e.title}</button> : e.title}</b><small>{e.text}</small></li>)}</ul></Card>
        </div>
      </div>
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </OpenTab>
  );
}

/* ── Writing ───────────────────────────────────────────────────────────── */

const READY: Record<string, string[]> = {
  English: ['With reference to your letter, ', 'Please find attached ', 'We hope for your kind approval.', 'Thank you for your cooperation.', 'Yours sincerely,'],
  Arabic: ['تحية طيبة وبعد،', 'بالإشارة إلى كتابكم، ', 'نرفق لكم طيه ', 'نأمل موافقتنا بردكم الكريم.', 'وتفضلوا بقبول فائق الاحترام والتقدير.'],
};
const esc = (v: string) => v.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

function Writer({ letter }: { letter?: AdvancedLetter }) {
  const { letters, setLetters } = useAdmin();
  const work = useLetterWork(), office = useOffice(), { say, toast } = useSay();
  const query = params();
  const reply = letters.find(l => l.id === query.get('reply'));
  const [held, setHeld] = useState<AdvancedLetter | undefined>(letter);
  const [d, setD] = useState(() => ({
    subject: letter?.subject ?? (reply ? `Re: ${reply.subject}` : ''), recipient: letter?.recipient ?? reply?.senderName ?? '', date: letter?.date ?? office.today, priority: letter?.priority ?? reply?.priority ?? 'Medium',
    language: (letter?.tags ?? []).find(t => t.startsWith('lang:'))?.slice(5) ?? (/[\u0600-\u06FF]/.test(reply?.subject || '') ? 'Arabic' : 'English'), confidential: letter?.isConfidential ?? reply?.isConfidential ?? false,
    answers: letter?.threadId ?? reply?.letterNo ?? '', name: letter?.signatoryName ?? '', job: letter?.signatoryPosition ?? '', fac: letter ? (letter.tags ?? []).includes('FAC') : query.get('folder') === 'fac', files: '[]',
  }));
  const [start, setStart] = useState(letter?.templateId ?? query.get('template') ?? 'TMPL-00');
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(!letter);
  const [savedAt, setSavedAt] = useState('');
  const [info, setInfo] = useState({ pages: 1, missing: [] as string[], empty: true });
  const [ask, setAsk] = useState<Ask | null>(null);
  const editor = useRef<HTMLDivElement>(null);
  const range = useRef<Range | null>(null);
  const newId = useRef(letter?.id ?? (d.fac ? 'FAC-' : 'ADV-') + uid());
  const starts = [...LETTER_STARTS, ...office.records.template.map(t => ({ id: t.id, name: text(t.name), subject: text(t.subject), body: text(t.body) }))];
  const ar = d.language === 'Arabic';
  const set = (patch: Partial<typeof d>) => { setD(v => ({ ...v, ...patch })); setChanged(true); };
  /* A filled field turns into plain words as soon as the writer types who it is for. */
  const html = () => editor.current?.innerHTML ?? '';
  const look = () => { const body = html(); setInfo({ pages: pagesOf(sanitizeRichHtml(body)).length, missing: openFields(body), empty: !(editor.current?.textContent || '').trim() }); };
  const fill = (body: string, to = d.recipient) => body.replace(/\{\{recipient\}\}/g, to ? esc(to) : '{{recipient}}').replace(/\{\{date\}\}/g, short(d.date));
  useEffect(() => {
    const first = letter ? letter.body || (letter.description ? `<p>${esc(letter.description)}</p>` : '<p><br></p>') : fill(starts.find(s => s.id === start)?.body ?? LETTER_STARTS[0].body, d.recipient);
    if (editor.current) editor.current.innerHTML = sanitizeRichHtml(first);
    document.execCommand?.('defaultParagraphSeparator', false, 'p');
    look();
    if (!letter && !d.subject) setD(v => ({ ...v, subject: starts.find(s => s.id === start)?.subject ?? '' }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* Leaving with words that are not saved asks first. */
  useEffect(() => {
    if (!changed || info.empty) return;
    const stop = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', stop);
    return () => window.removeEventListener('beforeunload', stop);
  }, [changed, info.empty]);

  const selection = () => { const root = editor.current?.getRootNode() as (ShadowRoot & { getSelection?: () => Selection | null }) | undefined; return root?.getSelection?.() ?? window.getSelection(); };
  const keep = () => { const s = selection(); if (s?.rangeCount && editor.current?.contains(s.getRangeAt(0).commonAncestorContainer)) range.current = s.getRangeAt(0).cloneRange(); };
  const cmd = (name: string, value?: string) => {
    editor.current?.focus();
    const s = selection();
    if (range.current && s && !s.rangeCount) { s.removeAllRanges(); s.addRange(range.current); }
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(name, false, value);
    setChanged(true); keep(); look();
  };
  const pick = (id: string) => {
    const one = starts.find(s => s.id === id);
    if (!one) return;
    const use = async () => { setStart(id); if (editor.current) editor.current.innerHTML = sanitizeRichHtml(fill(one.body)); if (one.subject && !reply) set({ subject: one.subject }); setChanged(true); look(); return {}; };
    if (savedAt || letter || (changed && start !== id && html() && sanitizeRichHtml(html()) !== sanitizeRichHtml(fill(starts.find(s => s.id === start)?.body ?? '')))) setAsk({ title: `Start again from "${one.name}"?`, note: 'The text on the paper is replaced.', submit: 'Replace the text', fields: [], run: use }); else void use();
  };
  const save = async (send: boolean): Promise<boolean> => {
    if (busy) return false;
    if (!d.subject.trim() || (send && !d.recipient.trim())) { say({ error: !d.subject.trim() ? 'Write the subject.' : 'Write who the letter goes to.' }); return false; }
    if (send && (info.empty || info.missing.length)) { say({ error: info.empty ? 'The letter is empty.' : `Fill in first: ${info.missing.join(', ')}` }); return false; }
    setBusy(true);
    const id = held?.id ?? newId.current;
    const tags = [...(held?.tags ?? []).filter(t => !t.startsWith('lang:') && t !== 'FAC' && t !== 'OUTGOING'), d.fac ? 'FAC' : 'OUTGOING', 'lang:' + d.language];
    const files = pickedFiles(d.files).map(f => ({ name: f.name, size: f.size, type: f.data.slice(5, f.data.indexOf(';')), url: f.data }));
    const next = {
      ...(held ?? { id, letterNo: '', type: 'External', createdBy: work.me?.username || '', createdByName: work.me?.name || '', comments: [], attachments: [], direction: 'Outgoing', signatures: [], qrData: '', cc: [], bcc: [], auditTrail: [] }),
      subject: d.subject.trim(), recipient: d.recipient.trim(), date: d.date, priority: d.priority, body: sanitizeRichHtml(html()), description: d.subject.trim(), tags, templateId: start, isConfidential: d.confidential, threadId: d.answers || undefined, signatoryName: d.name.trim() || undefined, signatoryPosition: d.job.trim() || undefined,
      attachments: [...(held?.attachments ?? []), ...files], status: send ? 'Pending Manager Approval' : held && letterStage(held) === 'returned' ? held.status : 'Draft', auditTrail: [work.line(id, send ? 'Submitted' : held ? 'Changed' : 'Written', send ? 'Sent to the General Manager' : ''), ...(held?.auditTrail ?? [])],
    } as unknown as AdvancedLetter;
    const answer = await saveLetter(next);
    setBusy(false);
    if ('error' in answer) { say(answer); return false; }
    setHeld(answer.letter); setChanged(false); setD(v => ({ ...v, files: '[]' }));
    setSavedAt(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }));
    if (reply && reply.status !== 'Approved' && !held && work.open(reply)) work.update(reply, { status: 'Approved' }, 'Reply started', answer.letter.letterNo);
    setLetters(prev => [answer.letter, ...prev.filter(l => l.id !== answer.letter.id)]);
    say({ message: send ? `${answer.letter.letterNo} sent to the General Manager` : `Draft saved · ${answer.letter.letterNo}` });
    if (send) setTimeout(() => openLetter(answer.letter.id), 900);
    return true;
  };
  const code = held?.letterNo || '';
  const qr = '';
  const empty = sheetHtml({ letterNo: code || (ar ? 'يُعطى عند الحفظ' : 'Given when saved'), date: d.date, body: '', tags: ['lang:' + d.language], signatoryName: d.name || office.signer?.name, signatoryPosition: d.job } as AdvancedLetter, undefined, qr, true);
  const waiting = letters.filter(l => l.direction === 'Incoming' && !l.archivedAt && l.letterNo && (work.open(l) || l.letterNo === d.answers));
  const offices = [...new Set([...office.records.contact.flatMap(c => [text(c.org), text(c.name)]), ...letters.map(l => (l.direction === 'Incoming' ? l.senderName : l.recipient) || '')])].filter(Boolean).sort();
  const tool = (label: string, name: string, show: React.ReactNode, value?: string) => <button key={label} type="button" className="dk-tl1" title={label} aria-label={label} onMouseDown={e => e.preventDefault()} onClick={() => cmd(name, value)}>{show}</button>;
  return (
    <OpenTab view="write" buttons={[{ label: 'All letters', icon: 'left', run: () => go(d.fac ? 'fac-official' : 'outgoing-letters') }]}>
      {held?.revisionComment && letterStage(held) === 'returned' ? <div className="dk-tip cr" role="note"><b><Icon name="undo" size={16} />Returned for correction</b>{held.revisionComment}</div> : null}
      <section className="pn dk-tools" role="toolbar" aria-label="Text">
        {tool('Undo', 'undo', <Icon name="undo" size={17} />)}{tool('Bold', 'bold', <b>B</b>)}{tool('Italic', 'italic', <i>I</i>)}{tool('Underline', 'underline', <u>U</u>)}
        {tool('Start of the line', ar ? 'justifyRight' : 'justifyLeft', 'Start')}{tool('Centre', 'justifyCenter', 'Centre')}{tool('End of the line', ar ? 'justifyLeft' : 'justifyRight', 'End')}
        {tool('List', 'insertUnorderedList', <Icon name="list" size={17} />)}{tool('Numbered list', 'insertOrderedList', '1.')}
        {tool('Table', 'insertHTML', <Icon name="grid" size={17} />, `<table>${'<tr><td><br></td><td><br></td><td><br></td></tr>'.repeat(3)}</table><p><br></p>`)}{tool('Clear the look', 'removeFormat', 'Plain')}
        <span className="dk-seg" role="group" aria-label="Language">{['English', 'Arabic'].map(l => <button key={l} type="button" aria-pressed={d.language === l} className={d.language === l ? 'on' : ''} onClick={() => set({ language: l })}>{l}</button>)}</span>
        <span className="sp" style={{ flex: 1 }} /><small role="status">{busy ? 'Saving' : changed ? savedAt ? 'Changes not saved' : 'Not saved yet' : savedAt ? `Saved ${savedAt}` : 'Saved'}{info.pages > 1 ? ` · ${info.pages} pages` : ''}</small>
        <button type="button" className="btn btn-secondary btn-xs" onClick={() => void work.print({ ...(held ?? {}), id: held?.id ?? '', letterNo: code, date: d.date, subject: d.subject, body: sanitizeRichHtml(html()), tags: ['lang:' + d.language], signatoryName: d.name || undefined, signatoryPosition: d.job || undefined, signatures: [] } as unknown as AdvancedLetter).then(r => { if (r.error) say(held ? r : { error: 'Save the draft first, then print it.' }); })}><Icon name="printer" />Print</button>
      </section>
      <div className="dk-write">
        <div className="dk-col">
          <Card icon="file" title="Start from" span="">{starts.map(s => <button key={s.id} type="button" aria-pressed={start === s.id} className={`dk-start${start === s.id ? ' on' : ''}`} onClick={() => pick(s.id)}><Icon name={s.id.startsWith('TMPL') ? 'file' : 'star'} size={18} />{s.name}</button>)}</Card>
          <Card icon="clip" title="Ready sentences" sub="Click to add" span="">{READY[ar ? 'Arabic' : 'English'].map(s => <button key={s} type="button" className="dk-start" dir={ar ? 'rtl' : 'ltr'} style={{ fontWeight: 400 }} onMouseDown={e => e.preventDefault()} onClick={() => cmd('insertText', s)}><span data-no-translate>{s.trim()}</span></button>)}</Card>
          <Card icon="checks" title="Before you send" sub="Checked while you write" span=""><Lines items={([
            ['to', 'Who receives it', !!d.recipient.trim(), d.recipient.trim() || 'Write the name on the right'],
            ['subject', 'Subject', !!d.subject.trim(), d.subject.trim() ? 'Written' : 'Write it on the right'],
            ['text', 'Text', !info.empty && !info.missing.length, info.empty ? 'The page is empty' : info.missing.length ? 'Some places are still open' : count(info.pages, 'page')],
            ['sign', 'Signature', !!office.signer?.signature, office.signer?.signature ? 'Ready to be added' : 'The General Manager adds it once'],
          ] as [string, string, boolean, string][]).map(([key, title, ok, text]) => ({ key, icon: ok ? 'check' as const : 'alert' as const, tone: ok ? 'ok' as const : 'at' as const, title, text }))} /></Card>
        </div>
        <div className="dk-pw">
          <Scaled label="The letter"><div style={{ position: 'relative' }}>
            <div data-no-translate dangerouslySetInnerHTML={{ __html: empty }} />
            <div className="lp" dir={ar ? 'rtl' : 'ltr'} style={{ position: 'absolute', inset: 0, background: 'none', pointerEvents: 'none', height: 1123 }}>
              <div className="lbd" style={{ height: 600, overflowY: 'auto', pointerEvents: 'auto' }}>
                <div ref={editor} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Text of the letter" data-no-translate spellCheck style={{ minHeight: 590 }}
                  onInput={() => { setChanged(true); look(); }} onKeyUp={keep} onMouseUp={keep} onBlur={keep}
                  onPaste={e => { const rich = e.clipboardData.getData('text/html'); if (rich) { e.preventDefault(); cmd('insertHTML', sanitizeRichHtml(rich)); } }} />
              </div>
            </div>
          </div></Scaled>
          <p style={{ margin: '12px 4px 0', fontSize: 13, color: 'var(--mu)', textAlign: 'center' }}>{info.missing.length ? `Fill in: ${info.missing.join(', ')}` : info.pages > 1 ? `This letter prints on ${info.pages} pages` : 'The signature, the stamp and the QR code are added when it is signed'}</p>
        </div>
        <div className="dk-col">
          <Card icon="info" title="Letter details" span="">
            <label className="dk-f">To<input className="dk-in" list="dk-to" value={d.recipient} onChange={e => set({ recipient: e.target.value })} onBlur={() => { if (editor.current && d.recipient.trim() && html().includes('{{recipient}}')) { editor.current.innerHTML = html().replace(/\{\{recipient\}\}/g, esc(d.recipient.trim())); look(); } }} /><datalist id="dk-to">{offices.map(o => <option key={o} value={o} />)}</datalist></label>
            <label className="dk-f">Subject<input className="dk-in" value={d.subject} onChange={e => set({ subject: e.target.value })} /></label>
            <label className="dk-f">Answers letter<select className="dk-in" value={d.answers} onChange={e => set({ answers: e.target.value })}><option value="">Not an answer</option>{waiting.map(l => <option key={l.id} value={l.letterNo}>{shortCode(l.letterNo)} · {l.subject}</option>)}</select></label>
            <label className="dk-f">Date<input type="date" className="dk-in" value={d.date} onChange={e => e.target.value && set({ date: e.target.value })} /></label>
            <div className="dk-f">Priority<div className="dk-r">{(['Medium', 'High', 'Urgent'] as const).map(p => <button key={p} type="button" aria-pressed={d.priority === p} className={`dk-ch${d.priority === p ? ' on' : ''}`} onClick={() => set({ priority: p })}>{p}</button>)}</div></div>
            <div className="dk-r"><Switch on={d.confidential} label="Confidential" onChange={on => set({ confidential: on })} /><small>Confidential</small><span className="sp" /><Switch on={d.fac} label="FAC official letter" onChange={on => set({ fac: on })} /><small>FAC official</small></div>
            <div className="dk-f">Files{(held?.attachments ?? []).map(a => <small key={a.name}>{a.name}</small>)}<FileField id="letter-files" value={d.files === '[]' ? '' : d.files} onChange={files => set({ files })} onTooBig={names => say({ error: `Too large (10 MB at most): ${names.join(', ')}` })} /></div>
          </Card>
          <Card icon="route" title="Path and code" span="">
            <Lines items={[{ key: 'gm', mark: initials(office.signer?.name), title: office.signer?.name || 'No General Manager account yet', text: 'Reads, approves and signs', pill: 'Signs', pillTone: 'at' }, { key: 'adm', icon: 'send', title: 'Administration', text: 'Sends it and keeps the proof', pill: 'Sends', pillTone: 'in' }]} />
            {code ? <CodeCard code={code} note={held?.status} /> : <div className="dk-tip in"><b><Icon name="qr" size={16} />The code comes by itself</b>The letter gets its own number, barcode and QR code when it is saved.</div>}
            <div className="dk-r" style={{ marginTop: 'auto' }}><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void save(false)}>Save draft</button><span className="sp" /><button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save(true)}><Icon name="send" />Send for approval</button></div>
          </Card>
        </div>
      </div>
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </OpenTab>
  );
}
