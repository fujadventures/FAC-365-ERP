'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { costStage, day, list, num, sessionEnd, shiftDays, TRAINER_KINDS, trainerClash, trainersOf, trainerStage, type Rec } from '@/lib/training-rules';
import { ticks } from '../assets/parts';
import { text } from '../marketing/useMarketing';
import { CardsView, dayText, money, plural, sum, type Values } from '../projects/shared';
import { RENEW_FIELDS, sessionForm, yesNo } from './parts';
import { HOME, useTraining } from './useTraining';

/* Training · Trainers (14-Training--trainers.html). */

const TONE: Record<string, Tone> = { Available: 'ok', Booked: 'in', 'Qualification expiring': 'at', Inactive: 'nu' };

export default function TrainersV2() {
  const page = useTraining();
  const { data, today, year, month, save, employees, courses } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (t: Rec) => trainerStage(t, data.sessions, today, data.settings.remindDays);
    const teaches = (t: Rec) => list<string>(t.teaches).map(id => text(page.course(id)?.name)).filter(Boolean);
    const classes = (t: Rec) => data.sessions.filter(s => s.status !== 'Cancelled' && trainersOf(s).includes(text(t.id)));
    /** The calendar days a trainer teaches between two dates. */
    const booked = (t: Rec, from: string, to: string) => {
      const days = new Set<string>();
      for (const s of classes(t)) for (let d = day(s.startDate) < from ? from : day(s.startDate); d <= sessionEnd(s) && d <= to; d = shiftDays(d, 1)) days.add(d);
      return days;
    };
    const rating = (t: Rec) => page.ratingOf(f => f.trainerId === t.id);
    const quarter = Math.floor((Number(month.slice(5)) - 1) / 3);
    const monthOf = (n: number) => `${year}-${String(n).padStart(2, '0')}`;
    const lastDay = (key: string) => new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5)), 0)).toISOString().slice(0, 10);
    const [qFrom, qTo] = [`${monthOf(quarter * 3 + 1)}-01`, lastDay(monthOf(quarter * 3 + 3))];
    const freeDays = (t: Rec) => { const taken = booked(t, today, lastDay(month)); let free = 0; for (let d = today; d <= lastDay(month); d = shiftDays(d, 1)) if (![0, 6].includes(new Date(d).getUTCDay()) && !taken.has(d)) free++; return free; };
    const fields = (own?: Rec): FormField[] => [
      { name: 'kind', label: 'Kind', kind: 'select', options: TRAINER_KINDS, required: true },
      { name: 'employee', label: 'Employee (staff trainer)', kind: 'select', options: employees.all }, { name: 'name', label: 'Name (outside trainer)' },
      { name: 'teaches', label: 'Teaches', required: true, wide: true, render: ticks(data.courses.filter(c => c.status !== 'Archived').map(c => ({ key: text(c.id), label: text(c.name) }))) },
      { name: 'qualification', label: 'Own qualification', required: true }, { name: 'expiry', label: 'Qualification expiry', kind: 'date', required: true }, { name: 'dayRate', label: 'Day rate (AED)', kind: 'money' },
      { name: 'signs', label: 'Can sign off practical', kind: 'select', options: ['No', 'Yes'], required: true }, { name: 'email', label: 'Email' }, { name: 'contact', label: 'Phone' }, { name: 'files', label: 'Qualification file', kind: 'file', required: !own, wide: true },
    ];
    const body = (v: Values) => ({ ...v, empId: v.kind === 'Staff' ? employees.id(v.employee) : '', teaches: list(v.teaches) });
    const clashes = data.trainers.flatMap(t => classes(t).filter(s => trainerClash(s, data.sessions, text(t.id), today)));
    return {
      title: 'Trainers', purpose: 'Training · staff and outside trainers with what they teach, their own qualification expiry, free days and rating', crumb: 'Trainers', home: HOME, icon: 'award', titleFirst: true, onRefresh: page.reload,
      idOf: t => text(t.id), detailRef: t => `${text(t.kind)} trainer`, detailTitle: t => text(t.name), statusOf: t => text(t.status), stageOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: t => `${text(t.name)} ${teaches(t).join(' ')} ${text(t.qualifications)}`,
      listTitle: 'Trainers', emptyText: 'No trainer yet. Start with Add trainer.',
      columns: [
        { key: 'name', label: 'Trainer', kind: 'person' }, { key: 'kind', label: 'Kind' }, { key: 'teaches', label: 'Teaches', value: t => teaches(t).join(', ') || '—', clamp: true }, { key: 'qualification', label: 'Own qualification', value: t => `${text(t.qualifications)} · ${dayText(t.qualificationExpiry)}` },
        { key: 'rating', label: 'Rating', value: t => rating(t).text }, { key: 'dayRate', label: 'Day rate', kind: 'money', value: t => text(num(t.dayRate)) }, { key: 'status', label: 'Status', kind: 'status', value: stage, tone: t => TONE[stage(t)] },
      ],
      kpis: () => {
        const active = data.trainers.filter(t => t.status !== 'Inactive');
        const days = sum(active, t => booked(t, qFrom, qTo).size);
        const ending = active.filter(t => stage(t) === 'Qualification expiring').sort((a, b) => text(a.qualificationExpiry).localeCompare(text(b.qualificationExpiry)));
        const all = page.ratingOf(f => !!f.trainerId);
        const cost = sum(data.costs.filter(c => c.category === 'External trainers' && ['Approved', 'Paid'].includes(costStage(c)) && day(c.date).startsWith(year)), c => num(c.paidAmount) || num(c.amount));
        const staff = active.filter(t => t.kind === 'Staff').length;
        return [
          { label: 'Trainers', value: String(active.length), note: `${staff} staff · ${active.length - staff} outside`, tone: active.length ? 'in' : 'nu', icon: 'users' },
          { label: `Days booked · Q${quarter + 1}`, value: String(days), note: 'All trainers together', tone: days ? 'in' : 'nu', icon: 'cal' },
          { label: 'Qualification expiring', value: String(ending.length), note: ending.length ? `${text(ending[0].name).split(' ')[0]} · ${dayText(ending[0].qualificationExpiry)}` : 'All are valid', tone: ending.length ? 'at' : 'ok', icon: 'alert', tab: 'Qualification expiring' },
          { label: 'Average rating', value: all.text, note: all.n ? 'From the feedback forms' : 'No feedback yet', tone: !all.n ? 'nu' : all.mark >= 4 ? 'ok' : 'at', icon: 'star' },
          { label: `Outside trainer cost · ${year}`, value: money(cost), note: 'Approved and paid', tone: cost ? 'in' : 'nu', icon: 'coins' },
          { label: 'Double bookings', value: String(clashes.length), note: 'Checked on save', tone: clashes.length ? 'cr' : 'ok', icon: 'check' },
        ];
      },
      tabs: [...TRAINER_KINDS.map(kind => ({ label: kind, match: (t: Rec) => t.kind === kind })), { label: 'Qualification expiring', match: t => stage(t) === 'Qualification expiring' }],
      views: [{ label: 'Cards', render: (rows, open) => <CardsView rows={rows} open={open} face={t => ({ id: text(t.id), title: text(t.name), ref: text(t.kind), status: stage(t), tone: TONE[stage(t)], lines: [['Teaches', teaches(t).join(', ') || '—'], ['Own qualification', `${text(t.qualifications)} · ${dayText(t.qualificationExpiry)}`], ['Rating', rating(t).text], ['Day rate', money(num(t.dayRate))]] })} /> }],
      filters: [{ key: 'teaches', label: 'Teaches', value: teaches }],
      createLabel: 'Add trainer', onCreate: () => undefined,
      form: { title: 'Add trainer', submit: 'Add trainer', sections: [{ legend: 'Trainer', fields: fields() }], hint: v => <p className="fnote">{v.kind === 'Staff' ? 'Choose the employee. Their email and phone come from HR.' : v.kind === 'Outside' ? 'Write the name and an email or phone.' : 'A trainer cannot be booked after the qualification ends.'}</p>, onSubmit: v => save('trainers', { ...body(v), action: 'create' }, 'Trainer added') },
      edit: { title: 'Change trainer', submit: 'Save changes', sections: [{ legend: 'Trainer', fields: fields({}) }], values: t => ({ kind: text(t.kind), employee: employees.label(t.empId), name: text(t.name), teaches: list(t.teaches).length ? JSON.stringify(t.teaches) : '', qualification: text(t.qualifications), expiry: day(t.qualificationExpiry), dayRate: text(t.dayRate), signs: yesNo(t.practicalAuthorized), email: text(t.email), contact: text(t.contact) }), onSave: (t, v) => save('trainers', { ...body(v), action: 'edit', id: t.id }, 'Trainer changed') },
      canEdit: t => t.status !== 'Inactive',
      actions: [
        { label: 'Book', tone: 'primary', show: t => t.status !== 'Inactive' && teaches(t).length > 0, ask: { title: 'Book trainer', submit: 'Schedule session', note: 'The class is refused when the trainer already teaches on those days.',
          fields: t => sessionForm(page).fields.filter(f => f.name !== 'trainer').map(f => f.name === 'course' ? { ...f, options: page.published.filter(c => c.category !== 'Online' && list<unknown>(t.teaches).includes(c.id)).map(c => courses.label(c.id)) } : f), initial: t => ({ ...sessionForm(page).initial, trainer: page.trainers.label(t.id) }), onValue: (name, v) => { const next = sessionForm(page).onValue(name, v); delete next.trainer; return next; } },
          run: (t, v = {}) => save('sessions', { ...sessionForm(page).body(v), trainerId: t.id, action: 'create' }) },
        { label: 'Renew qualification', show: t => t.status !== 'Inactive', ask: { title: 'Renew qualification', submit: 'Save', fields: RENEW_FIELDS(today) }, run: (t, v) => save('trainers', { ...v, action: 'renew', id: t.id }, 'Qualification renewed') },
        { label: 'Mark inactive', tone: 'danger', show: t => t.status !== 'Inactive', run: t => save('trainers', { action: 'inactive', id: t.id }, 'Marked inactive') },
        { label: 'Mark active', show: t => t.status === 'Inactive', run: t => save('trainers', { action: 'active', id: t.id }, 'Marked active') },
      ],
      ...page.extras(),
      more: t => {
        const next = classes(t).filter(s => sessionEnd(s) >= today).sort((a, b) => text(a.startDate).localeCompare(text(b.startDate)));
        return [
          [`Sessions · ${year}`, String(classes(t).filter(s => day(s.startDate).startsWith(year)).length)], [`Free days in ${new Date(`${month}-01`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })}`, plural(freeDays(t), 'working day')], ['Can sign off practical', yesNo(t.practicalAuthorized)],
          ['Next classes', next.slice(0, 4).map(s => `${text(s.code)} ${dayText(s.startDate, false)}`).join(' · ') || 'None'], ...(list(t.leave).length ? [['On approved leave', list(t.leave).slice(0, 4).map(time => `${dayText(time.from, false)} to ${dayText(time.to, false)}`).join(' · ')] as [string, string]] : []), ['Email', text(t.email) || '—'], ['Phone', text(t.contact) || '—'],
        ];
      },
    };
  }, [page, data, today, year, month, save, employees, courses]);

  return <ProtoV2 label="Trainers"><PageV2 config={config} rows={data.trainers} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
