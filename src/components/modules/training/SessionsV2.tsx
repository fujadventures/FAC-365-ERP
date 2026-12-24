'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { CANCEL_REASONS, day, heldDays, list, num, sessionAttendance, sessionEnd, sessionStage, shiftDays, shortDays, trainerClash, trainersOf, waitlistOf, weatherOf, type Rec } from '@/lib/training-rules';
import { datesText, useAsk } from '../events/useEvents';
import { percent, text } from '../marketing/useMarketing';
import { average, Bars, dayText, MonthView, Panel, Steps } from '../projects/shared';
import { closeInjuryAsk, DailyWindow, FeedbackWindow, injuryAsk, InjuryWindow, withStudents } from './classParts';
import { AttendanceWindow, CheckInWindow, sessionForm, WEATHER_FIELDS, yesNo } from './parts';
import { HOME, useTraining } from './useTraining';

/* Training · Sessions & Attendance (14-Training--sessions.html). */

const TONE: Record<string, Tone> = { Planned: 'nu', Open: 'in', Full: 'at', Running: 'in', Completed: 'ok', Cancelled: 'cr' };
type Kind = 'attendance' | 'check-in' | 'daily' | 'feedback' | 'injuries';

export default function SessionsV2() {
  const page = useTraining();
  const { data, today, year, month, save, sessions } = page;
  const { ask, say, node } = useAsk();
  const [open, setOpen] = useState<{ kind: Kind; id: string } | null>(null);
  const shown = open ? data.sessions.find(s => s.id === open.id) : undefined;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (s: Rec) => sessionStage(s, page.taken(s.id), today);
    const active = (s: Rec) => ['Planned', 'Open', 'Full', 'Running'].includes(stage(s));
    const dates = (s: Rec) => datesText(day(s.startDate), sessionEnd(s));
    const waiting = (s: Rec) => waitlistOf(data.enrollments, s.id).length;
    const came = (s: Rec) => sessionAttendance(data.attendance, data.enrollments, s.id);
    const started = (s: Rec) => stage(s) !== 'Cancelled' && day(s.startDate) <= today;
    const markable = data.sessions.filter(s => started(s) && sessionEnd(s) >= shiftDays(today, -60)).sort((a, b) => text(b.startDate).localeCompare(text(a.startDate)));
    const running = data.sessions.filter(s => stage(s) === 'Running');
    const form = sessionForm(page);
    /** Straight to the window when only one class fits, else ask which one. */
    const pick = (from: Rec[], title: string, none: string, then: (s: Rec) => void) => {
      if (!from.length) { say(none); return; }
      if (from.length === 1) { then(from[0]); return; }
      ask({ title, submit: 'Open', fields: [{ name: 'session', label: 'Session', kind: 'select', options: from.map(s => sessions.label(s.id)), required: true }], onSave: async v => { const s = from.find(one => sessions.label(one.id) === v.session); if (s) setTimeout(() => then(s)); return { message: 'Opened' }; } });
    };
    const show = (kind: Kind) => (s: Rec) => setOpen({ kind, id: text(s.id) });
    const injured = (s: Rec) => ask(injuryAsk(s, page.inClass(s.id), today, save));
    const reports = (s: Rec) => data.daily.filter(row => row.sessionId === s.id);
    const unwritten = (s: Rec) => heldDays(data.attendance, s.id).filter(at => !reports(s).some(row => row.day === at));
    const guests = (s: Rec) => page.inClass(s.id).filter(e => e.kind === 'Outside' && data.attendance.some(a => a.sessionId === s.id && a.studentId === e.studentId && a.status !== 'Absent'));
    const hurt = (s: Rec) => data.injuries.filter(row => row.sessionId === s.id);
    const openInjuries = data.injuries.filter(row => row.status === 'Open').length;
    const away = (s: Rec) => trainersOf(s).map(id => page.trainer(id)).filter((t): t is Rec => !!t && list(t.leave).some(time => text(time.from) <= sessionEnd(s) && text(time.to) >= day(s.startDate)));
    const weather = (s: Rec) => { const last = weatherOf(data.weather, s.id); return yesNo(s.weatherCheck) === 'No' ? 'Indoor, not needed' : last ? `${text(last.result)} for ${dayText(last.day, false)} · ${text(last.note)} · ${text(last.by)}` : 'Not checked yet'; };
    const gear = (s: Rec) => text(s.gearRequest) ? `${text(data.kits.find(k => k.id === s.gearKit)?.name) || 'Kit'} · ${text(s.gearStatus)}` : 'None';
    return {
      title: 'Sessions & Attendance', purpose: 'Training · every class on a calendar with seats, waitlist and attendance. Check-in by QR; outdoor sessions get a weather check', crumb: 'Sessions & Attendance', home: HOME, icon: 'cal', titleFirst: true, onRefresh: page.reload,
      idOf: s => text(s.id), detailRef: s => text(s.courseName), detailTitle: s => text(s.code), statusOf: s => text(s.status), stageOf: stage, statusTone: TONE, dateOf: s => text(s.startDate), searchText: s => `${text(s.code)} ${text(s.courseName)} ${page.trainerNames(s).join(' ')} ${text(s.venue)}`,
      listTitle: 'Sessions', emptyText: 'No class yet. Start with Schedule session.',
      columns: [
        { key: 'code', label: 'Session' }, { key: 'courseName', label: 'Course' }, { key: 'trainer', label: 'Trainer', kind: 'person', value: s => page.trainerNames(s)[0] || '—' }, { key: 'startDate', label: 'Date', value: dates },
        { key: 'seats', label: 'Seats', value: s => `${page.taken(s.id)} / ${num(s.capacity)}` }, { key: 'attendance', label: 'Attendance', kind: 'progress', value: s => String(came(s) ?? 0) }, { key: 'status', label: 'Status', kind: 'status', value: stage, tone: s => TONE[stage(s)] },
      ],
      kpis: () => {
        const soon = data.sessions.filter(s => active(s) && day(s.startDate) <= shiftDays(today, 30));
        const [taken, seats] = [soon.reduce((n, s) => n + page.taken(s.id), 0), soon.reduce((n, s) => n + num(s.capacity), 0)];
        const line = data.enrollments.filter(e => e.status === 'Waitlisted');
        const counts = new Map<string, number>(); line.forEach(e => counts.set(text(e.courseName), (counts.get(text(e.courseName)) || 0) + 1));
        const most = [...counts].sort((a, b) => b[1] - a[1])[0];
        const pct = data.sessions.filter(s => day(s.startDate).startsWith(year)).map(came).filter((n): n is number => n !== null);
        const absent = data.attendance.filter(a => a.status === 'Absent' && day(a.date).startsWith(month)).length;
        const rain = data.sessions.filter(s => s.status === 'Cancelled' && s.cancelReason === 'Weather' && day(s.startDate).startsWith(year)).length;
        const full = soon.filter(s => stage(s) === 'Full').length;
        return [
          { label: 'Sessions next 30 days', value: String(soon.length), note: full ? `${full} ${full === 1 ? 'is' : 'are'} full` : soon.length ? 'Seats free in all' : 'No class is planned', tone: soon.length ? 'in' : 'nu', icon: 'cal', tab: 'Open' },
          { label: 'Seats filled', value: percent(taken, seats), note: `${taken} of ${seats}`, tone: !seats ? 'nu' : taken / seats >= 0.7 ? 'ok' : 'at', icon: 'users' },
          { label: 'On waitlist', value: String(line.length), note: most ? `${most[0]} needs a new session` : 'Nobody waits', tone: line.length ? 'at' : 'ok', icon: 'clock' },
          { label: `Attendance · ${year}`, value: pct.length ? `${Math.round(average(pct))}%` : '—', note: `Target ${data.settings.minAttendance}%`, tone: !pct.length ? 'nu' : average(pct) >= data.settings.minAttendance ? 'ok' : 'at', icon: 'check' },
          { label: 'No-shows this month', value: String(absent), note: absent ? 'Days marked absent' : 'Nobody was absent', tone: absent ? 'at' : 'ok', icon: 'user' },
          { label: 'Cancelled · weather', value: String(rain), note: `In ${year}`, tone: rain ? 'at' : 'ok', icon: 'sun', tab: 'Cancelled' },
        ];
      },
      tabs: ['Open', 'Full', 'Running', 'Completed', 'Cancelled'].map(label => ({ label, match: (s: Rec) => stage(s) === label })),
      filters: [{ key: 'course', label: 'Course', value: s => text(s.courseName) }, { key: 'trainer', label: 'Trainer', value: s => page.trainerNames(s) }, { key: 'place', label: 'Place', value: s => text(s.venue) }],
      panels: () => {
        const next = data.sessions.filter(s => active(s) && day(s.startDate) <= shiftDays(today, 30)).sort((a, b) => text(a.startDate).localeCompare(text(b.startDate)));
        const seats = data.sessions.filter(active).sort((a, b) => text(a.startDate).localeCompare(text(b.startDate))).slice(0, 6);
        return <>
          <Panel title="Next 30 days" sub="Sessions and trainers" icon="cal" empty={!next.length && 'No class in the next 30 days.'}><Steps items={next.slice(0, 7).map(s => ({ key: text(s.id), date: dates(s).replace(/ \d{4}$/, ''), text: `${text(s.courseName)} · ${page.trainerNames(s).join(', ')} · ${stage(s) === 'Full' ? `full, ${waiting(s)} waiting` : stage(s) === 'Planned' ? 'not open yet' : `${Math.max(0, num(s.capacity) - page.taken(s.id))} seats left`}`, tone: TONE[stage(s)] }))} /></Panel>
          <Panel title="Seats taken" sub="Waitlist moves up when someone cancels" icon="users" empty={!seats.length && 'No class is planned.'}><Bars items={seats.map(s => ({ key: text(s.id), label: `${text(s.courseName)} · ${dayText(s.startDate, false)}`, share: page.taken(s.id) / (num(s.capacity) || 1), text: `${page.taken(s.id)} / ${num(s.capacity)}${waiting(s) ? ` + ${waiting(s)} waiting` : ''}`, tone: stage(s) === 'Full' ? 'at' : 'ok' }))} /></Panel>
        </>;
      },
      views: [{ label: 'Calendar', render: (rows, show) => <MonthView items={rows.flatMap(s => Array.from({ length: Math.min(31, Math.round((Date.parse(sessionEnd(s)) - Date.parse(day(s.startDate))) / 86400000) + 1) || 1 }, (_, i) => ({ id: `${text(s.id)}:${i}`, date: shiftDays(day(s.startDate), i), title: `${text(s.code)} · ${text(s.courseName)}`, tone: TONE[stage(s)], open: () => show(s) })))} /> }],
      firstView: 'Calendar', viewOrder: ['Calendar', 'Table'],
      flow: ['Planned', 'Open', 'Full', 'Running', 'Completed'], flowStage: s => stage(s) === 'Cancelled' ? '' : stage(s),
      extraButtons: [
        { label: 'Mark attendance', icon: 'check', run: () => pick(markable, 'Mark attendance', 'No class has started yet.', show('attendance')) },
        { label: 'Check-in mode (scan QR)', icon: 'qr', run: () => pick(running, 'Check-in mode', 'No class is running today.', show('check-in')) },
        { label: 'Daily report', icon: 'edit', run: () => pick(markable, 'Daily report', 'No class has started yet.', show('daily')) },
        { label: `Injury records${openInjuries ? ` (${openInjuries} open)` : ''}`, icon: 'alert', run: () => setOpen({ kind: 'injuries', id: '' }) },
      ],
      createLabel: 'Schedule session', onCreate: () => undefined,
      form: { title: 'Schedule session', submit: 'Schedule session', sections: [{ legend: 'Session', fields: form.fields }], hint: form.hint, onValue: form.onValue, flowNote: 'Planned → Open → Full → Running → Completed', onSubmit: v => save('sessions', { ...form.body(v), action: 'create' }) },
      edit: { title: 'Change session', submit: 'Save changes', sections: [{ legend: 'Session', fields: sessionForm(page, undefined, true).fields.filter(f => f.name !== 'course') }], values: form.values, onSave: (s, v) => save('sessions', { ...form.body(v), action: 'edit', id: s.id }, 'Session changed') },
      canEdit: active,
      actions: [
        { label: 'Open for booking', tone: 'primary', show: s => stage(s) === 'Planned', run: s => save('sessions', { action: 'open', id: s.id }) },
        { label: 'Mark attendance', tone: 'primary', show: s => started(s), run: show('attendance') },
        { label: 'Check-in mode', show: s => stage(s) === 'Running', run: show('check-in') },
        { label: 'Finish class', show: s => stage(s) === 'Running' && sessionEnd(s) === today && s.status === 'Open', ask: { title: 'Finish class', submit: 'Finish class', note: 'Every day of the class must be marked. Each person then gets a result, and certificates can be issued today.', fields: [] }, run: s => save('sessions', { action: 'finish', id: s.id }) },
        { label: 'Daily report', show: started, run: show('daily') },
        { label: 'Record injury', show: started, run: injured },
        { label: 'Student feedback', show: s => started(s) && sessionEnd(s) <= today && guests(s).some(e => !e.answered), run: show('feedback') },
        { label: 'Weather check', show: s => active(s) && yesNo(s.weatherCheck) === 'Yes', ask: { title: 'Weather check', submit: 'Save decision', note: 'With No-go everyone in the class is told and check-in stays closed that day.', fields: s => WEATHER_FIELDS(today, s), initial: s => ({ day: day(s.startDate) > today ? day(s.startDate) : today }) }, run: (s, v) => save('sessions', { ...v, action: 'weather', id: s.id }, 'Weather decision saved') },
        { label: 'Book equipment', show: s => active(s) && !['Approved', 'Issued', 'Part returned', 'Returned'].includes(text(s.gearStatus)), ask: { title: 'Book equipment', submit: 'Send to Assets', note: data.kits.length ? 'Assets approves the kit, hands it out and takes it back.' : 'Assets has no equipment kit yet. Ask them to make one first.', fields: [{ name: 'kit', label: 'Kit', kind: 'select', options: data.kits.map(k => text(k.name)), required: true }, { name: 'note', label: 'Note for Assets', kind: 'textarea' }] }, run: (s, v = {}) => save('sessions', { action: 'gear', id: s.id, kitId: data.kits.find(k => k.name === v.kit)?.id, note: v.note }) },
        { label: 'Copy session', ask: { title: 'Copy session', submit: 'Copy', note: 'Same trainer, place and seats on new days.', fields: [{ name: 'start', label: 'New start date', kind: 'date', required: true }] }, run: (s, v) => save('sessions', { ...v, action: 'copy', sessionId: s.id, id: s.id }) },
        { label: 'Cancel session', tone: 'danger', show: active, ask: { title: 'Cancel session', submit: 'Cancel session', note: 'Everyone is told. They move to the next open class or to the waiting list.', fields: [{ name: 'why', label: 'Reason', kind: 'select', options: CANCEL_REASONS, required: true }, { name: 'note', label: 'What happened', kind: 'textarea' }] }, run: (s, v) => save('sessions', { ...v, action: 'cancel', id: s.id }) },
      ],
      ...page.extras(),
      more: s => {
        const clash = trainersOf(s).map(id => active(s) ? trainerClash(s, data.sessions, id, today) : undefined).find(Boolean);
        return [
          ['Waitlist', String(waiting(s))], ['Place', text(s.venue)], ['Check-in', stage(s) === 'Running' ? 'QR code at the door, new code every day' : 'Opens on the days of the class'], ['Weather check', weather(s)], ['Trainer clash', clash ? `Also teaches ${text(clash.code)}` : 'None'],
          ...(page.trainerNames(s).length > 1 ? [['Extra trainers', page.trainerNames(s).slice(1).join(', ')] as [string, string]] : []), ['Open to outside trainees', yesNo(s.outside)], ['Equipment', gear(s)],
          ['Trainees', page.inClass(s.id).map(e => text(e.studentName)).join(', ') || 'Nobody yet'], ['Days marked', heldDays(data.attendance, s.id).map(d => dayText(d, false)).join(', ') || 'None'],
          ...(away(s).length && active(s) ? [['Trainer on leave', away(s).map(t => text(t.name)).join(', ')] as [string, string]] : []),
          ...(started(s) ? [['Daily reports', `${reports(s).length} written${unwritten(s).length ? ` · missing: ${shortDays(unwritten(s))}` : ''}`], ['Injuries', hurt(s).map(row => `${text(row.ref)} (${text(row.status).toLowerCase()})`).join(', ') || 'None']] as [string, string][] : []),
          ...(started(s) && guests(s).length ? [['Student feedback', `${guests(s).filter(e => e.answered).length} of ${guests(s).length} written`] as [string, string]] : []),
          ...(text(s.notes) ? [['Notes', text(s.notes)] as [string, string]] : []), ...(s.status === 'Cancelled' ? [['Cancelled', [text(s.cancelReason), text(s.cancelNote)].filter(Boolean).join(': ')] as [string, string]] : []),
        ];
      },
    };
  }, [page, data, today, year, month, save, sessions, ask, say]);

  return (
    <ProtoV2 label="Sessions and attendance">
      <PageV2 config={config} rows={data.sessions} loading={page.loading} error={page.error || undefined} />
      {open?.kind === 'injuries' ? <InjuryWindow injuries={data.injuries} files={data.files} codeOf={id => text(page.session(id)?.code)} close={item => ask(closeInjuryAsk(item, save))} onClose={() => setOpen(null)} /> : null}
      {shown && open?.kind === 'daily' ? <DailyWindow key={text(shown.id)} session={shown} daily={data.daily} attendance={data.attendance} files={data.files} today={today} onSave={body => save('sessions', body)} onClose={() => setOpen(null)} /> : null}
      {shown && open?.kind === 'feedback' ? <FeedbackWindow session={shown} people={page.inClass(shown.id)} attendance={data.attendance} onSave={body => save('evaluation', body)} onClose={() => setOpen(null)} /> : null}
      {node}
      {shown && open?.kind === 'attendance' ? <AttendanceWindow session={shown} people={withStudents(page.inClass(shown.id), page.guest)} attendance={data.attendance} today={today} onSave={body => save('sessions', body)} onClose={() => setOpen(null)} /> : null}
      {shown && open?.kind === 'check-in' ? <CheckInWindow session={shown} people={page.inClass(shown.id)} attendance={data.attendance} today={today} address={data.settings.address} start={() => save('sessions', { action: 'check-in-mode', id: shown.id })} reload={page.reload} onClose={() => setOpen(null)} /> : null}
    </ProtoV2>
  );
}
