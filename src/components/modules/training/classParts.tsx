'use client';

import { useState } from 'react';
import { FileField } from '@/components/proto-v2/PageV2';
import type { FormField } from '@/components/proto-v2/types';
import { ageOn, childMissing, day, INJURY_LEVELS, invoiceStage, invoicesFor, isChild, list, MAX_STUDENTS, num, sessionEnd, shiftDays, shortDays, STUDENT_COLUMNS, stepScore, type Rec } from '@/lib/training-rules';
import { LogTable, RowButtons, Small, Switch, timeField } from '../assets/careParts';
import { Window, type Ask } from '../events/useEvents';
import { REASON, text } from '../marketing/useMarketing';
import { dayText, money, plural, type Saved, type Values } from '../projects/shared';
import { fileHref, type TrainingPageData } from './useTraining';

/* What staff write about a class and its students: the list from Excel, the day, an injury, the steps of a test, the feedback, and a whole school. */

type Save = (area: string, body: Rec, message?: string) => Promise<Saved>;

/* ── Students from Excel ───────────────────────────────────────────────── */

/** Excel drops the first 0 of a phone and may give a date as a Date, or as 25/03/2014. */
const phone = (value: unknown) => { const words = text(value); return /^5\d{8}$/.test(words) ? `0${words}` : words; };
function birthDay(value: unknown): string {
  if (value instanceof Date) return new Date(value.getTime() - value.getTimezoneOffset() * 60000 + 1000).toISOString().slice(0, 10);
  const words = text(value);
  const parts = words.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  return parts ? `${parts[3]}-${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}` : words;
}
async function readStudents(file: File): Promise<Rec[]> {
  const { read, utils } = await import('xlsx');
  const book = read(await file.arrayBuffer(), { cellDates: true, raw: true });
  return utils.sheet_to_json<Rec>(book.Sheets[book.SheetNames[0]], { defval: '', blankrows: true }).map((line, i) => {
    const row: Rec = { row: i + 2 };
    for (const [key, label] of STUDENT_COLUMNS) {
      const column = Object.keys(line).find(name => name.trim().toLowerCase() === label.toLowerCase());
      const value = column ? line[column] : '';
      row[key] = key === 'birthDate' ? birthDay(value) : ['mobile', 'guardianPhone'].includes(key) ? phone(value) : text(value);
    }
    return row;
  }).filter(row => STUDENT_COLUMNS.some(([key]) => row[key]));
}
async function emptyStudents() {
  const { utils, writeFile } = await import('xlsx');
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([STUDENT_COLUMNS.map(([, label]) => label)]), 'Students');
  utils.book_append_sheet(book, utils.aoa_to_sheet([['How to fill in the first sheet'], ['Name is needed for everybody'], ['Date of birth like 25/03/2014, or the Emirates ID for an adult'], ['Guardian and guardian phone for everybody under 18'], ['The other columns may stay empty'], [`Up to ${MAX_STUDENTS} students in one file`]]), 'Help');
  writeFile(book, 'students.xlsx');
}
function StudentList({ id, value, onChange, today }: { id: string; value: string; onChange: (value: string) => void; today: string }) {
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const rows = list(value);
  const noGuardian = rows.filter(row => isChild(row, today) && !(text(row.guardian) && text(row.guardianPhone))).length;
  async function pick(file?: File) {
    setError(''); setName(file?.name || '');
    if (!file) { onChange(''); return; }
    try {
      const found = await readStudents(file);
      if (!found.length) { onChange(''); setError('No student was found. Use the columns of the empty file.'); } else onChange(JSON.stringify(found));
    } catch { onChange(''); setError('This file could not be read. Save it as Excel (.xlsx) and try again.'); }
  }
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div><button type="button" className="btn btn-secondary btn-xs" onClick={() => void emptyStudents()}>Download empty file</button></div>
      <input id={id} type="file" accept=".xlsx,.xls,.csv" onChange={e => void pick(e.target.files?.[0])} />
      {error ? <p className="rnote cr" role="alert"><span>{error}</span></p> : null}
      {rows.length ? <>
        <p className="fnote" role="status">{name ? `${name}: ` : ''}{plural(rows.length, 'student')}{noGuardian ? ` · ${noGuardian} under 18 without a guardian` : ''}</p>
        <LogTable empty="" head={['Name', 'Date of birth', 'Guardian']} rows={rows.slice(0, 5).map(row => ({ key: text(row.row), cells: [text(row.name) || '—', text(row.birthDate) || text(row.idNumber) || '—', [text(row.guardian), text(row.guardianPhone)].filter(Boolean).join(' · ') || '—'] }))} />
        {rows.length > 5 ? <Small>and {rows.length - 5} more</Small> : null}
      </> : null}
    </div>
  );
}
export const studentsField = (today: string): FormField => ({ name: 'rows', label: 'Students (Excel file)', required: true, wide: true, render: ({ id, value, onChange }) => <StudentList id={id} value={value} onChange={onChange} today={today} /> });

/* ── Children ──────────────────────────────────────────────────────────── */

/** What a trainer must know about a child, in one line; '' for an adult. */
export function childLine(person: Rec | undefined, enrolment: Rec | undefined, today: string): string {
  if (!isChild(person, today)) return '';
  const missing = childMissing(person, enrolment, today);
  return [`Age ${ageOn(person?.birthDate, today)}`, [text(person?.guardian), text(person?.guardianPhone)].filter(Boolean).join(' '), missing.length ? `no ${missing.join(', no ')}` : ''].filter(Boolean).join(' · ');
}

/* ── Results ───────────────────────────────────────────────────────────── */

const PASS = [{ key: 'pass', label: 'Pass' }, { key: 'fail', label: 'Fail' }];
/** The score of a test: typed in, or worked out from the steps the trainer marks. */
export const scoreField = (stepsFor: (values: Values) => string[]): FormField => ({
  name: 'score', label: 'Score', required: true, wide: true, render: ({ id, value, onChange, values }) => {
    const steps = stepsFor(values);
    const marks = list(value);
    if (!steps.length) return <input id={id} type="number" min={0} max={100} aria-label="Score %" placeholder="%" value={marks.length ? '' : value} onChange={e => onChange(e.target.value)} />;
    const state = steps.map(name => marks.find(mark => mark.text === name) || { text: name });
    const left = state.filter(mark => typeof mark.pass !== 'boolean').length;
    return <div id={id} tabIndex={-1}>
      <LogTable empty="" head={['Step', 'Result']} rows={state.map(mark => ({ key: text(mark.text), cells: [text(mark.text), <Switch key="s" label={text(mark.text)} options={PASS} value={typeof mark.pass === 'boolean' ? mark.pass ? 'pass' : 'fail' : ''} onChange={key => onChange(JSON.stringify([...marks.filter(other => steps.includes(text(other.text)) && other.text !== mark.text), { text: mark.text, pass: key === 'pass' }]))} />] }))} />
      <p className="fnote" role="status">{left ? `${plural(left, 'step')} still to mark` : `Score ${stepScore(state)}%`}</p>
    </div>;
  },
});
/** The answer of `scoreField` as the server wants it. */
export const scoreBody = (v: Values): Rec => list(v.score).length ? { ...v, score: '', steps: list(v.score) } : v;

/* ── The day of a class ────────────────────────────────────────────────── */

const classDays = (session: Rec, today: string) => {
  const last = sessionEnd(session) < today ? sessionEnd(session) : today;
  const days: string[] = [];
  for (let at = day(session.startDate); at && at <= last && days.length < 366; at = shiftDays(at, 1)) if (!list<string>(session.offDays).includes(at)) days.push(at);
  return days;
};
/** One report for each day of a class; choosing a written day opens it again. */
export function DailyWindow({ session, daily, attendance, files, today, onSave, onClose }: { session: Rec; daily: Rec[]; attendance: Rec[]; files: Rec[]; today: string; onSave: (body: Rec) => Promise<Saved>; onClose: () => void }) {
  const days = classDays(session, today);
  const of = (at: string) => daily.find(row => row.sessionId === session.id && row.day === at);
  const start = (at: string): Values => { const row = of(at); const last = daily.filter(item => item.sessionId === session.id).sort((a, b) => text(b.day).localeCompare(text(a.day)))[0]; return { topics: text(row?.topics), from: text((row || last)?.from), to: text((row || last)?.to), place: text((row || last)?.place) || text(session.venue), problems: text(row?.problems), photos: '' }; };
  const [at, setAt] = useState(() => [...days].reverse().find(value => !of(value)) || days[days.length - 1] || '');
  const [values, setValues] = useState<Values>(() => start(at));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Saved>({});
  const set = (name: string) => (value: string) => { setValues(now => ({ ...now, [name]: value })); setNote({}); };
  const written = days.filter(of);
  const photos = files.filter(file => file.recordId === text(of(at)?.id));
  const came = attendance.filter(row => row.sessionId === session.id && day(row.date) === at && row.status !== 'Absent').length;
  async function submit() {
    setBusy(true);
    const result = await onSave({ ...values, action: 'daily', id: session.id, day: at });
    setBusy(false); setNote(result);
    if (!result.error) setValues(now => ({ ...now, photos: '' }));
  }
  const area = (name: string, label: string, needed: boolean) => <div className="ff wide"><label htmlFor={`dr-${name}`}>{label}{needed ? <em aria-hidden="true">*</em> : null}</label><textarea id={`dr-${name}`} rows={3} value={values[name]} onChange={e => set(name)(e.target.value)} /></div>;
  return (
    <Window title={`Daily report · ${text(session.code)}`} wide onClose={onClose} footer={<button type="button" className="btn btn-primary" disabled={!at || busy} aria-busy={busy} onClick={() => void submit()}>{busy ? 'Saving…' : 'Save report'}</button>}>
      {!at ? <p className="muted">The class has not started yet.</p> : <>
        <div className="fg">
          <div className="ff"><label htmlFor="dr-day">Day</label><select id="dr-day" value={at} onChange={e => { setAt(e.target.value); setValues(start(e.target.value)); setNote({}); }}>{days.map(value => <option key={value} value={value}>{dayText(value)}{of(value) ? ' · written' : ''}</option>)}</select></div>
          <div className="ff"><label htmlFor="dr-place">Place<em aria-hidden="true">*</em></label><input id="dr-place" value={values.place} onChange={e => set('place')(e.target.value)} /></div>
          <div className="ff"><label htmlFor="dr-from">From<em aria-hidden="true">*</em></label><input id="dr-from" type="time" value={values.from} onChange={e => set('from')(e.target.value)} /></div>
          <div className="ff"><label htmlFor="dr-to">To<em aria-hidden="true">*</em></label><input id="dr-to" type="time" value={values.to} onChange={e => set('to')(e.target.value)} /></div>
          {area('topics', 'What was taught', true)}
          {area('problems', 'Problems (empty when all went well)', false)}
          <div className="ff wide"><label htmlFor="dr-photos">Photos</label><FileField id="dr-photos" value={values.photos} onChange={set('photos')} onTooBig={names => setNote({ error: `${names.join(', ')} is over 10 MB and was not added.` })} /></div>
        </div>
        {photos.length ? <p className="fnote">Saved photos: {photos.map((file, i) => <span key={text(file.id)}>{i ? ', ' : ''}<a href={`${fileHref(file.id)}&show=1`} target="_blank" rel="noreferrer">{text(file.name)}</a></span>)}</p> : null}
        <p className="fnote">{came ? `${came} ${came === 1 ? 'person' : 'people'} came on this day.` : 'Attendance of this day is not marked yet.'} {written.length < days.length ? `Not written: ${shortDays(days.filter(value => !of(value)))}.` : 'Every day is written.'}</p>
        {note.error ? <p className="rnote cr" role="alert"><span>{note.error}</span></p> : note.message ? <p className="fnote" role="status">{note.message}</p> : null}
      </>}
    </Window>
  );
}

/* ── Injuries ──────────────────────────────────────────────────────────── */

const OTHER = 'Somebody else';
const TOLD: FormField = { name: 'told', label: 'Family or guardian told', kind: 'select', options: ['Yes', 'Not yet'], required: true };
export function injuryAsk(session: Rec, people: Rec[], today: string, save: Save): Ask {
  const names = new Map<string, Rec>();
  for (const person of people) { const name = text(person.studentName); names.set(names.has(name) ? `${name} (${text(person.studentId).slice(-6)})` : name, person); }
  const days = classDays(session, today);
  return {
    title: `Record injury · ${text(session.code)}`, submit: 'Save record', note: 'Training is told at once. The alert has no name and no health detail.',
    fields: [
      { name: 'day', label: 'Day', kind: 'date', required: true }, timeField('time', 'Time', true), { name: 'person', label: 'Who was hurt', kind: 'select', options: [...names.keys(), OTHER], required: true }, { name: 'who', label: 'Name (only for somebody else)' },
      { name: 'level', label: 'How serious', kind: 'select', options: INJURY_LEVELS, required: true }, { name: 'what', label: 'What happened', kind: 'textarea', required: true }, { name: 'injury', label: 'Injury (for example a cut on the left hand)', required: true }, { name: 'aid', label: 'What was done', kind: 'textarea', required: true }, TOLD, { name: 'files', label: 'Photo or paper', kind: 'file' },
    ],
    initial: { day: days[days.length - 1] || today },
    onSave: v => save('sessions', { ...v, action: 'injury', id: session.id, enrolmentId: text(names.get(v.person)?.id), who: v.person === OTHER ? v.who : '' }),
  };
}
export const closeInjuryAsk = (item: Rec, save: Save): Ask => ({
  title: `Close ${text(item.ref)}`, submit: 'Close record', initial: { told: text(item.told) },
  fields: [{ name: 'outcome', label: 'How it ended', kind: 'textarea', required: true }, { name: 'prevention', label: 'What changes so it does not happen again', kind: 'textarea', required: true }, TOLD, { name: 'files', label: 'Medical paper', kind: 'file' }],
  onSave: v => save('sessions', { ...v, action: 'injury-close', id: item.sessionId, injuryId: item.id }),
});
export function InjuryWindow({ injuries, files, codeOf, close, onClose }: { injuries: Rec[]; files: Rec[]; codeOf: (sessionId: unknown) => string; close?: (item: Rec) => void; onClose: () => void }) {
  const sorted = [...injuries].sort((a, b) => Number(a.status !== 'Open') - Number(b.status !== 'Open') || text(b.day).localeCompare(text(a.day)));
  return (
    <Window title="Injury records" wide onClose={onClose}>
      <LogTable empty="No injury is recorded." head={['Record', 'Who', 'What happened', 'What was done', 'Status', '']} rows={sorted.map(item => ({ key: text(item.id), cells: [
        <><b>{text(item.ref)}</b><Small>{dayText(item.day)} {text(item.time)} · {codeOf(item.sessionId)}</Small></>, <>{text(item.who)}<Small>{text(item.level)}</Small></>, <>{text(item.what)}<Small>{text(item.injury)}</Small></>,
        <>{text(item.aid)}{files.filter(file => file.recordId === item.id).map(file => <Small key={text(file.id)}><a href={`${fileHref(file.id)}&show=1`} target="_blank" rel="noreferrer">{text(file.name)}</a></Small>)}</>,
        <>{text(item.status)}<Small>{item.status === 'Closed' ? text(item.outcome) : `Family told: ${text(item.told)}`}</Small></>, close && item.status === 'Open' ? <RowButtons items={[{ label: `Close ${text(item.ref)}`, run: () => close(item) }]} /> : '',
      ] }))} />
    </Window>
  );
}

/* ── Feedback ──────────────────────────────────────────────────────────── */

const MARKS_5 = ['1', '2', '3', '4', '5'].map(key => ({ key, label: key }));
/** Outside students have no login, so staff write what each one said. */
export function FeedbackWindow({ session, people, attendance, onSave, onClose }: { session: Rec; people: Rec[]; attendance: Rec[]; onSave: (body: Rec) => Promise<Saved>; onClose: () => void }) {
  const [marks, setMarks] = useState<Values>({});
  const [words, setWords] = useState<Values>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Saved>({});
  const here = people.filter(item => item.kind === 'Outside' && attendance.some(row => row.sessionId === session.id && row.studentId === item.studentId && row.status !== 'Absent'));
  const answers = here.filter(item => !item.answered && marks[text(item.id)]).map(item => ({ id: item.id, rating: marks[text(item.id)], text: words[text(item.id)] || '' }));
  async function submit() {
    setBusy(true);
    const result = await onSave({ action: 'class-feedback', sessionId: session.id, answers });
    setBusy(false); setNote(result);
    if (!result.error) { setMarks({}); setWords({}); }
  }
  return (
    <Window title={`Student feedback · ${text(session.code)}`} wide onClose={onClose} footer={<button type="button" className="btn btn-primary" disabled={!answers.length || busy} aria-busy={busy} onClick={() => void submit()}>{busy ? 'Saving…' : 'Save feedback'}</button>}>
      <p className="fnote">Ask each student and write the mark, 5 is best. The reports show the marks and the words without names. Employees answer in My training.</p>
      <LogTable empty="No outside student came to this class yet." head={['Student', 'Mark', 'What the student said']} rows={here.map(item => { const id = text(item.id); return { key: id, cells: [
        <b key="n">{text(item.studentName)}</b>, item.answered ? 'Written' : <Switch key="m" label={`Mark of ${text(item.studentName)}`} options={MARKS_5} value={marks[id] || ''} onChange={key => setMarks(now => ({ ...now, [id]: key }))} />,
        item.answered ? '—' : <div className="ff" key="w"><input aria-label={`Words of ${text(item.studentName)}`} value={words[id] || ''} onChange={e => setWords(now => ({ ...now, [id]: e.target.value }))} /></div>,
      ] }; })} />
      {note.error ? <p className="rnote cr" role="alert"><span>{note.error}</span></p> : note.message ? <p className="fnote" role="status">{note.message}</p> : null}
    </Window>
  );
}

/* ── Schools and groups ────────────────────────────────────────────────── */

export const CONTACT_FIELDS: FormField[] = [{ name: 'school', label: 'School or company', required: true }, { name: 'contact', label: 'Teacher or contact', required: true }, { name: 'phone', label: 'Phone', required: true }, { name: 'email', label: 'Email', required: true }];
export function GroupsWindow({ page, ask, onClose }: { page: TrainingPageData; ask: (question: Ask) => void; onClose: () => void }) {
  const { data, today, save } = page;
  const [find, setFind] = useState('');
  const shown = [...data.bookings].sort((a, b) => text(b.ref).localeCompare(text(a.ref))).filter(item => `${text(item.ref)} ${text(item.school)} ${text(item.contact)} ${text(item.courseName)}`.toLowerCase().includes(find.trim().toLowerCase()));
  const line = (item: Rec) => {
    const members = data.enrollments.filter(row => row.bookingId === item.id && !['Cancelled', 'Rejected'].includes(text(row.status)));
    const session = page.session(item.sessionId);
    const open = item.status !== 'Cancelled';
    const before = open && (!session || day(session.startDate) > today);
    const classes = page.openClasses(item.courseId, true).filter(row => row.id !== item.sessionId);
    const invoices = [...new Set(members.flatMap(member => invoicesFor(member, data.invoices)))];
    const noForm = members.filter(member => childMissing(page.guest(member.studentId), member, today).includes('consent form'));
    const title = `${text(item.ref)} · ${text(item.school)}`;
    return { key: text(item.id), cells: [
      <><b>{text(item.school)}</b><Small>{text(item.ref)} · {text(item.contact)} · {text(item.phone)}</Small></>, <>{text(item.courseName)}<Small>{!open ? `Cancelled: ${text(item.cancelReason) || 'all students left'}` : session ? page.sessions.label(session.id) : 'Waits for a new class'}</Small></>,
      <>{String(members.length)}<Small>{noForm.length ? `${noForm.length} without a consent form` : members.length ? 'Forms are complete' : ''}</Small></>, invoices.length ? invoices.map(invoice => <Small key={text(invoice.id)}>{text(invoice.invoiceNo)} · {money(num(invoice.amount))} · {invoiceStage(invoice, today)}</Small>) : num(item.fee) ? '—' : 'No fee',
      open ? <RowButtons items={[
        before && !!session && { label: 'Add students', run: () => ask({ title: `Add students · ${title}`, submit: 'Add students', note: 'An invoice that is not paid yet is replaced. After a payment the new students get their own invoice.', fields: [studentsField(today)], onSave: v => save('groups', { action: 'add', id: item.id, rows: list(v.rows) }) }) },
        before && classes.length > 0 && { label: 'Move group', run: () => ask({ title: `Move group · ${title}`, submit: 'Move group', fields: [{ name: 'session', label: 'Class', kind: 'select', options: classes.map(row => page.sessions.label(row.id)), required: true }], onSave: v => save('groups', { action: 'move', id: item.id, sessionId: page.sessions.id(v.session) }) }) },
        members.length > 0 && { label: 'Consent form', run: () => ask({ title: `Consent form · ${title}`, submit: 'Save form', note: 'One scan for the whole group, with every guardian who signed.', fields: [{ name: 'who', label: 'For', kind: 'select', options: ['All students', ...members.map(member => text(member.studentName))], required: true }, { name: 'files', label: 'Signed form', kind: 'file', required: true }], initial: { who: 'All students' }, onSave: v => save('groups', { action: 'consent', id: item.id, files: v.files, ids: members.filter(member => text(member.studentName) === v.who).map(member => member.id) }) }) },
        { label: 'Change contact', run: () => ask({ title: `Change contact · ${title}`, submit: 'Save changes', fields: [...CONTACT_FIELDS, { name: 'note', label: 'Note', kind: 'textarea' }], initial: { school: text(item.school), contact: text(item.contact), phone: text(item.phone), email: text(item.email), note: text(item.note) }, onSave: v => save('groups', { ...v, action: 'edit', id: item.id }, 'Contact changed') }) },
        before && { label: 'Cancel group', run: () => ask({ title: `Cancel group · ${title}`, submit: 'Cancel group', note: 'All students lose their seat and an unpaid invoice is cancelled.', fields: REASON, onSave: v => save('groups', { ...v, action: 'cancel', id: item.id }) }) },
      ]} /> : '',
    ] };
  };
  return (
    <Window title="Groups and schools" wide onClose={onClose}>
      {data.bookings.length > 5 ? <div className="ff" style={{ marginBottom: 12 }}><label htmlFor="grp-find">Find a school</label><input id="grp-find" autoComplete="off" value={find} onChange={e => setFind(e.target.value)} /></div> : null}
      <LogTable empty={data.bookings.length ? 'No group has this name.' : 'No group is booked yet. Press Book a group.'} head={['School', 'Course and class', 'Students', 'Invoice', '']} rows={shown.map(line)} />
    </Window>
  );
}
/** The people of a class with what the trainer must know about each child. */
export const withStudents = (people: Rec[], guest: (id: unknown) => Rec | undefined): Rec[] => people.map(item => { const one = item.kind === 'Outside' ? guest(item.studentId) : undefined; return one ? { ...item, birthDate: one.birthDate, guardian: one.guardian, guardianPhone: one.guardianPhone } : item; });
