'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormField } from '@/components/proto-v2/types';
import { generateQRDataURL } from '@/lib/qr';
import { addMonths, AUDIENCES, COURSE_TYPES, day, DUTIES, FITNESS, heldDays, shortDays, unmarkedDays, lengthText, list, MARKS, num, PLACES, sessionEnd, shiftDays, VAT, type Rec } from '@/lib/training-rules';
import { suggest, ticks } from '../assets/parts';
import { LogTable, Small, Switch } from '../assets/careParts';
import { Window } from '../events/useEvents';
import { text } from '../marketing/useMarketing';
import { dayText, type Saved, type Values } from '../projects/shared';
import { childLine } from './classParts';
import { NO_ADDRESS, webBase, type TrainingPageData } from './useTraining';

/* Forms and windows that more than one Training page uses. */

const YES_NO = ['Yes', 'No'];
export const yesNo = (value: unknown) => value === true || num(value) === 1 ? 'Yes' : 'No';

/* ── Courses ───────────────────────────────────────────────────────────── */

export function courseForm(page: TrainingPageData, own?: Rec) {
  const { data, courses } = page;
  const needs = ['None', ...FITNESS, ...data.courses.filter(row => row.status !== 'Archived' && row.id !== own?.id).map(row => courses.label(row.id))];
  const sections: { legend: string; fields: FormField[] }[] = [
    { legend: 'Course', fields: [
      { name: 'name', label: 'Name', required: true }, { name: 'type', label: 'Type', kind: 'select', options: COURSE_TYPES, required: true },
      { name: 'hours', label: 'Length (hours, 8 = 1 day)', kind: 'number', required: true }, { name: 'capacity', label: 'Capacity per session', kind: 'number', required: true },
      { name: 'fee', label: 'Fee for outside trainees (AED)', kind: 'money' }, { name: 'validMonths', label: 'Certificate valid for (months)', kind: 'number' }, { name: 'needs', label: 'Needs first', kind: 'select', options: needs },
    ] },
    { legend: 'Content', fields: [
      { name: 'outline', label: 'Outline', kind: 'textarea', required: true, wide: true }, { name: 'passMark', label: 'Pass mark %', kind: 'number', required: true }, { name: 'practicalSignoff', label: 'Practical sign-off needed', kind: 'select', options: YES_NO },
      { name: 'checklist', label: 'Practical checklist (one step on each line, each gets Pass or Fail)', kind: 'textarea', wide: true },
      { name: 'logbookHours', label: 'Logbook hours to sign', kind: 'number' }, { name: 'audience', label: 'Who must take it', kind: 'select', options: AUDIENCES },
      { name: 'duty', label: 'Duty the certificate allows', kind: 'select', options: ['None', ...DUTIES] }, { name: 'ratio', label: 'Trainees per trainer (most)', kind: 'number' },
      ...(own ? [] : [{ name: 'files', label: 'Materials', kind: 'file', wide: true } as FormField, { name: 'reviewBy', label: 'Check the materials again by', kind: 'date' } as FormField]),
    ] },
  ];
  const values = (row: Rec): Values => {
    const from = (row.pending as Rec | undefined) || row;
    const need = text(from.prerequisites);
    return {
      name: text(from.name), type: text(from.category), hours: text(from.hours), capacity: text(from.capacity), fee: text(from.price), validMonths: text(from.validMonths), needs: !need || need === 'None' ? 'None' : courses.label(need) || need, outline: text(from.syllabus),
      passMark: text(from.passMark), practicalSignoff: yesNo(from.practicalSignoff), checklist: list<string>(from.checklist).join('\n'), logbookHours: text(from.practicalHours), audience: text(from.audience) || AUDIENCES[0], duty: text(from.duty) || 'None', ratio: text(from.ratio),
    };
  };
  const body = (v: Values): Rec => ({ ...v, needs: v.needs === 'None' ? '' : courses.id(v.needs) || v.needs, duty: v.duty === 'None' ? '' : v.duty });
  return { sections, fields: sections.flatMap(section => section.fields), values, body };
}

/* ── Classes ───────────────────────────────────────────────────────────── */

/** The class form. With `fixed` the course is already chosen. */
export function sessionForm(page: TrainingPageData, fixed?: Rec, editing = false) {
  const { courses, trainer, published, today, data } = page;
  const classroom = published.filter(row => row.category !== 'Online');
  const courseId = (v: Values) => fixed ? text(fixed.id) : courses.id(v.course);
  const teachers = (v: Values) => page.teachersOf(courseId(v));
  const nameOf = (id: unknown) => page.trainers.label(id);
  const fields: FormField[] = [
    ...(fixed ? [] : [{ name: 'course', label: 'Course', kind: 'select', options: classroom.map(row => courses.label(row.id)), required: true } as FormField]),
    { name: 'trainer', label: 'Trainer', kind: 'select', optionsOf: v => teachers(v).map(row => nameOf(row.id)), required: true },
    { name: 'start', label: 'Start', kind: 'date', required: true }, { name: 'end', label: 'End', kind: 'date', required: true },
    { name: 'place', label: 'Place', required: true, render: suggest([...new Set([...PLACES, ...data.sessions.map(row => text(row.venue)).filter(Boolean)])]) }, { name: 'seats', label: 'Seats', kind: 'number', required: true },
    { name: 'outside', label: 'Open to outside trainees', kind: 'select', options: YES_NO, required: true }, { name: 'weather', label: 'Weather check needed', kind: 'select', options: ['No', 'Yes'], required: true },
    { name: 'helpers', label: 'Extra trainers', wide: true, render: field => { const others = teachers(field.values).filter(row => nameOf(row.id) !== field.values.trainer); return others.length ? ticks(others.map(row => ({ key: text(row.id), label: text(row.name) })))(field) : <p className="muted" id={field.id}>No other trainer teaches this course.</p>; } },
    ...(editing ? [] : [{ name: 'openNow', label: 'Open for booking now', kind: 'select', options: YES_NO } as FormField, { name: 'kit', label: 'Equipment kit from Assets', kind: 'select', options: data.kits.map(row => text(row.name)) } as FormField]),
    { name: 'notes', label: 'Notes', kind: 'textarea', wide: true },
  ];
  const endOf = (id: string, start: string) => { const hours = num(page.course(id)?.hours); return start ? shiftDays(start, Math.max(0, Math.ceil(hours / 8) - 1)) : ''; };
  const soon = fixed ? shiftDays(today, 7) : '';
  return {
    fields,
    initial: { seats: text(fixed?.capacity), outside: 'No', weather: 'No', openNow: 'Yes', start: soon, end: fixed ? endOf(text(fixed.id), soon) : '' } as Values,
    onValue: (name: string, v: Values): Values => {
      if (name === 'course') return { seats: text(page.course(courseId(v))?.capacity), trainer: '', helpers: '', ...(v.start ? { end: endOf(courseId(v), v.start) } : {}) };
      if (name === 'start' && v.start) return { end: endOf(courseId(v), v.start) };
      return {};
    },
    /** What the server will check, said while typing. */
    hint: (v: Values) => {
      const chosen = page.course(courseId(v));
      const ratio = num(chosen?.ratio) || data.settings.traineesPerTrainer;
      const hands = 1 + list(v.helpers).filter(id => trainer(id)).length;
      const short = ratio && num(v.seats) > ratio * hands;
      const away = [page.trainers.id(v.trainer), ...list<string>(v.helpers)].map(id => trainer(id)).filter((row): row is Rec => !!row && !!v.start && list(row.leave).some(time => text(time.from) <= (v.end || v.start) && text(time.to) >= v.start)).map(row => text(row.name));
      return <p className="fnote">{away.length ? `${away.join(', ')} ${away.length === 1 ? 'is' : 'are'} on approved leave on these days. ` : ''}{chosen ? `${text(chosen.name)} takes ${lengthText(chosen.hours)}.` : 'The end date and the seats are filled in from the course.'}{ratio && num(v.seats) ? short ? ` ${num(v.seats)} seats need ${Math.ceil(num(v.seats) / ratio)} trainers. Add an extra trainer.` : ` One trainer for every ${ratio} trainees: ${hands} is enough.` : ''} A trainer who is already teaching on these days, who is on leave, or whose qualification ends before the class, is refused.</p>;
    },
    values: (row: Rec): Values => ({ course: courses.label(row.courseId), trainer: nameOf(row.trainerId), start: day(row.startDate), end: sessionEnd(row), place: text(row.venue), seats: text(row.capacity), outside: yesNo(row.outside), weather: yesNo(row.weatherCheck), helpers: list(row.helperIds).length ? JSON.stringify(list(row.helperIds)) : '', notes: text(row.notes) }),
    body: (v: Values): Rec => ({ courseId: courseId(v), trainerId: page.trainers.id(v.trainer), helperIds: list(v.helpers), start: v.start, end: v.end, place: v.place, seats: v.seats, outside: v.outside, weather: v.weather, notes: v.notes, openNow: v.openNow, kitId: text(data.kits.find(row => row.name === v.kit)?.id) }),
  };
}

/* ── Enrolling ─────────────────────────────────────────────────────────── */

const ANY = 'First free class';
export const classField = (page: TrainingPageData, courseOf: (v: Values) => unknown, outside = false): FormField => ({
  name: 'session', label: 'Session', kind: 'select', optionsOf: v => [ANY, ...page.openClasses(courseOf(v), outside).map(row => page.sessions.label(row.id))],
});
export const classId = (page: TrainingPageData, v: Values) => v.session === ANY ? '' : page.sessions.id(v.session);
/** Seats and "needs first", said before the form is sent. */
export function enrolHint(page: TrainingPageData, courseId: unknown, personId: unknown, v: Values) {
  const row = page.course(courseId);
  if (!row) return null;
  const missing = text(personId) ? page.missingFirst(courseId, personId) : '';
  const chosen = page.session(classId(page, v));
  const open = chosen ? [chosen] : page.openClasses(courseId).filter(item => item.status === 'Open');
  const free = open.reduce((sum, item) => sum + Math.max(0, num(item.capacity) - page.taken(item.id)), 0);
  return <p className="fnote">{missing ? `Cannot be enrolled yet: "${missing}" is needed first.` : page.online(courseId) ? 'This is an online course: it starts as soon as it is approved.' : !open.length ? 'No class is open now, so the person goes on the waiting list.' : free ? `${free} free seat${free === 1 ? '' : 's'}.` : 'Full: the person goes on the waiting list and moves up when someone cancels.'}</p>;
}
export const payFields = (today: string): FormField[] => [{ name: 'discount', label: 'Discount %', kind: 'number' }, { name: 'vat', label: 'VAT %', kind: 'select', options: VAT, required: true }, { name: 'due', label: `Due date (from ${dayText(today, false)})`, kind: 'date', required: true }];
/** The same fields where the course may be free. */
export const maybePayFields = (today: string): FormField[] => payFields(today).map(f => f.name === 'discount' ? f : { ...f, required: false, label: `${f.name === 'vat' ? 'VAT %' : 'Due date'} (needed for a paid course)` });
export const GUEST_FIELDS: FormField[] = [
  { name: 'name', label: 'Full name', required: true }, { name: 'birthDate', label: 'Date of birth', kind: 'date' }, { name: 'idNumber', label: 'Emirates ID' }, { name: 'nationality', label: 'Nationality', kind: 'select', optionsOf: v => [...new Set(['UAE', 'Other', v.nationality].filter(Boolean))], required: true },
  { name: 'mobile', label: 'Mobile' }, { name: 'email', label: 'Email' }, { name: 'company', label: 'School or company' }, { name: 'emergencyContact', label: 'Emergency contact' }, { name: 'guardian', label: 'Guardian (under 18)' }, { name: 'guardianPhone', label: 'Phone of the guardian' },
];
export const GUEST_NOTE = 'An adult needs an Emirates ID, mobile, email and emergency contact. A child under 18 needs a date of birth, a guardian and the guardian\'s phone.';
export const RENEW_FIELDS = (today: string): FormField[] => [{ name: 'expiry', label: `New expiry date (after ${dayText(today)})`, kind: 'date', required: true }, { name: 'files', label: 'New qualification file', kind: 'file', required: true }];
export const endAfter = (from: string, months: unknown) => num(months) && from ? addMonths(from, num(months)) : '';

/* ── Attendance ────────────────────────────────────────────────────────── */

const MARK_OPTIONS = MARKS.map(key => ({ key, label: key }));
/** One day of one class: Present, Late or Absent for everyone with a seat. */
export function AttendanceWindow({ session, people, attendance, today, onSave, onClose }: { session: Rec; people: Rec[]; attendance: Rec[]; today: string; onSave: (body: Rec) => Promise<Saved>; onClose: () => void }) {
  const last = sessionEnd(session) < today ? sessionEnd(session) : today;
  const [date, setDate] = useState(last < day(session.startDate) ? day(session.startDate) : last);
  const [edits, setEdits] = useState<Values>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Saved>({});
  const saved = (item: Rec) => text(attendance.find(row => row.sessionId === session.id && row.studentId === item.studentId && day(row.date) === date)?.status);
  const marks = people.map(item => ({ id: text(item.id), status: edits[text(item.id)] || saved(item) })).filter(item => item.status);
  const open = unmarkedDays(session, attendance, today);
  async function submit(extra: Rec = { marks }) {
    setBusy(true);
    const result = await onSave({ action: 'attendance', id: session.id, date, ...extra });
    setBusy(false);
    setNote(result);
    if (!result.error) setEdits({});
  }
  return (
    <Window title={`Attendance · ${text(session.code)}`} wide onClose={onClose} footer={<>
      <button type="button" className="btn btn-secondary" disabled={!people.length || busy} onClick={() => setEdits(Object.fromEntries(people.map(item => [text(item.id), edits[text(item.id)] || saved(item) || 'Present'])))}>Mark the rest present</button>
      <button type="button" className="btn btn-primary" disabled={!marks.length || busy} aria-busy={busy} onClick={() => void submit()}>{busy ? 'Saving…' : 'Save attendance'}</button>
    </>}>
      <div className="ff"><label htmlFor="att-day">Day</label><input id="att-day" type="date" min={day(session.startDate)} max={last} value={date} onChange={e => { setDate(e.target.value); setEdits({}); setNote({}); }} /></div>
      <LogTable head={['Trainee', 'Department / company', 'Came']} empty="Nobody has a seat in this class yet." rows={people.map(item => ({ key: text(item.id), cells: [
        <div key="n"><b>{text(item.studentName)}</b>{childLine(item, item, today) ? <Small>{childLine(item, item, today)}</Small> : null}</div>, text(item.group) || '—', <Switch key="s" label={`Attendance of ${text(item.studentName)}`} options={MARK_OPTIONS} value={edits[text(item.id)] || saved(item)} onChange={key => setEdits(now => ({ ...now, [text(item.id)]: key }))} />,
      ] }))} />
      <p className="fnote">{heldDays(attendance, session.id).length ? `Marked days: ${heldDays(attendance, session.id).map(value => dayText(value, false)).join(', ')}.` : 'No day is marked yet.'}{open.length ? ` Not marked: ${shortDays(open)}. Nobody gets a result before every day is marked.` : ''}</p>
      {open.includes(date) ? <div className="pact" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void submit({ noClass: true })}>No class on this day</button>
        {open.length > 1 ? <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void submit({ noClass: true, days: open })}>No class on all {open.length} unmarked days</button> : null}
      </div> : null}
      {note.error ? <p className="rnote cr" role="alert"><span>{note.error}</span></p> : note.message ? <p className="fnote" role="status">{note.message}</p> : null}
    </Window>
  );
}

/** The QR code trainees scan with their own phone; the list fills as they arrive. */
export function CheckInWindow({ session, people, attendance, today, address, start, reload, onClose }: { session: Rec; people: Rec[]; attendance: Rec[]; today: string; address: unknown; start: () => Promise<Saved>; reload: () => Promise<void>; onClose: () => void }) {
  const [code, setCode] = useState('');
  const [image, setImage] = useState('');
  const [error, setError] = useState('');
  const tools = useRef({ start, reload });
  tools.current = { start, reload };
  const base = webBase(address);
  useEffect(() => {
    let open = true;
    void tools.current.start().then(async result => {
      const secret = text(result.data?.code);
      if (!open) return;
      if (result.error || !secret) { setError(result.error || 'Check-in could not be opened. Please try again.'); return; }
      setCode(secret);
      if (base) { const picture = await generateQRDataURL(`${base}/training/check-in/${secret}`, 320); if (open) setImage(picture); }
    });
    const timer = setInterval(() => { void tools.current.reload(); }, 10000);
    return () => { open = false; clearInterval(timer); };
  }, [base]);
  const here = people.map(item => ({ item, mark: attendance.find(row => row.sessionId === session.id && row.studentId === item.studentId && day(row.date) === today) }));
  const came = here.filter(({ mark }) => ['Present', 'Late'].includes(text(mark?.status)));
  return (
    <Window title={`Check-in · ${text(session.code)} · ${dayText(today)}`} wide onClose={onClose}>
      {error ? <p className="rnote cr" role="alert"><span>{error}</span></p> : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
          <div style={{ textAlign: 'center', flex: '0 0 auto', maxWidth: 320 }}>
            {image ? <img src={image} width={280} height={280} alt="QR code for check-in" style={{ maxWidth: '100%', height: 'auto' }} /> : <p className="muted">{!code ? 'Opening check-in…' : NO_ADDRESS}</p>}
            {image ? <p className="fnote">Scan with the phone camera and sign in to the ERP. The code works only today.</p> : null}
          </div>
          <div style={{ flex: '1 1 260px' }}>
            <p><b>{came.length} of {people.length} checked in</b></p>
            <LogTable head={['Trainee', 'Checked in']} empty="Nobody has a seat in this class yet." rows={here.map(({ item, mark }) => ({ key: text(item.id), cells: [text(item.studentName), ['Present', 'Late'].includes(text(mark?.status)) ? text(mark?.checkIn) ? new Date(text(mark?.checkIn)).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }) : 'Yes' : item.kind === 'Outside' ? 'No ERP login: use Mark attendance' : 'Not yet'] }))} />
          </div>
        </div>
      )}
    </Window>
  );
}
export const WEATHER_FIELDS = (today: string, session?: Rec): FormField[] => [
  { name: 'day', label: 'Day', kind: 'date', required: true }, { name: 'result', label: 'Decision', kind: 'select', options: ['Go', 'No-go'], required: true }, { name: 'note', label: 'What you saw (wind, sea, heat, rain)', kind: 'textarea', required: true },
].map(field => field.name === 'day' && session ? { ...field, label: `Day (${dayText(day(session.startDate) > today ? session.startDate : today, false)} to ${dayText(sessionEnd(session), false)})` } : field) as FormField[];
