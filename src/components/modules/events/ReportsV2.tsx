'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { checkedIn, deliverablesOf, eventStage, forecastOf, FORMATS, guestStage, lastDay, moneyStatus, num, partyOf, placesTaken, reportDue, REPORTS, SCHEDULES, surveyStage, unpaid, type Rec } from '@/lib/events-rules';
import { downloadReportTable, type ReportCell } from '@/lib/report-export';
import { percent, text } from '../marketing/useMarketing';
import { average, Bars, dayText, Facts, iso, money, Panel, plural, sum, type Saved } from '../projects/shared';
import { FIN_REPORTS, financeReport, type FinanceEvent } from './finance-reports';
import { eventDates, HOME, openMail, stars, useEvents } from './useEvents';

/*
 * Events · Reports & Feedback (10-Events--reports.html). Reports are built from
 * live records when they are downloaded. A survey runs in an outside form or on
 * paper; its replies are added here.
 */

const TONE: Record<string, Tone> = { Ready: 'ok', Collecting: 'in', Scheduled: 'nu', 'Report due': 'at' };
interface Row { id: string; kind: 'standing' | 'post' | 'survey'; name: string; event?: Rec; raw: Rec }
const MARKS = ['1', '2', '3', '4', '5'];

export default function ReportsV2() {
  const page = useEvents();
  const { data, today, year, save, events, eventOf, moneyOf, person, runs, mayChange } = page;

  const rows = useMemo<Row[]>(() => {
    const kept = (id: string) => data.reports.find(r => r.id === id) || {};
    const past = data.events.filter(e => eventStage(e) === 'Completed').sort((a, b) => lastDay(b).localeCompare(lastDay(a)));
    return [
      ...REPORTS.map((name): Row => ({ id: name, kind: 'standing', name, raw: kept(name) })),
      ...past.map((event): Row => ({ id: `EVA-${event.id}`, kind: 'post', name: 'Post-event report', event, raw: { ...data.evaluations.find(v => v.eventId === event.id), ...kept(`EVA-${event.id}`), id: `EVA-${event.id}` } })),
      ...data.surveys.map((s): Row => ({ id: text(s.id), kind: 'survey', name: text(s.name), event: eventOf(s.eventId), raw: s })),
    ];
  }, [data, eventOf]);

  const config = useMemo<PageConfig<Row>>(() => {
    const guests = (id: unknown) => data.attendees.filter(g => g.eventId === id);
    const came = (id: unknown) => sum(guests(id).filter(checkedIn), partyOf);
    const replies = (id: unknown) => data.feedback.filter(f => f.eventId === id);
    const written = (r: Row) => !!(r.raw.objectivesAchieved || r.raw.lessonsLearned || r.raw.recommendations);
    const sent = (r: Row) => iso(r.raw.submittedAt || (written(r) ? r.raw.createdDate : ''));
    const stage = (r: Row) => r.kind === 'survey' ? surveyStage(r.raw, today) : r.kind === 'post' && !written(r) ? 'Report due' : 'Ready';
    const mine = (r: Row) => data.feedback.filter(f => f.surveyId === r.id);
    const eventText = (r: Row) => r.event ? text(r.event.title) : 'All events';
    const owner = (r: Row) => r.kind === 'survey' ? person(r.raw.owner) : r.kind === 'post' ? person(r.event?.eventManager) : 'Events';
    const lastRun = (r: Row) => iso(r.kind === 'survey' ? mine(r).map(f => iso(f.createdDate)).sort().reverse()[0] : r.raw.lastRun || (r.kind === 'post' ? sent(r) : ''));
    const repliesText = (r: Row) => r.kind === 'standing' ? '—' : r.kind === 'post' ? `${replies(r.event?.id).length} feedback` : stage(r) === 'Scheduled' ? `Opens ${dayText(r.raw.opensOn, false)}` : `${mine(r).length} of ${came(r.event?.id) || placesTaken(guests(r.event?.id))}`;
    const format = (r: Row) => r.kind === 'survey' ? text(r.raw.format) : r.kind === 'post' || r.name === 'Sponsor report' ? 'PDF' : 'Excel';
    const top = (r: Row) => { const list = (r.kind === 'survey' ? mine(r) : r.event ? replies(r.event.id) : data.feedback).filter(f => text(f.comments)); return text([...list].sort((a, b) => num(b.rating) - num(a.rating))[0]?.comments); };

    const build = (r: Row): { headers: string[]; rows: ReportCell[][]; portrait?: boolean } => {
      if (r.kind === 'survey') return { headers: ['Date', 'Name', 'Mark', 'Would come again', 'Asked for', 'Comment'], rows: mine(r).map(f => [dayText(f.createdDate), text(f.respondentName) || 'No name', num(f.rating), f.again === true || f.again === 1 ? 'Yes' : 'No', text(f.askedFor), text(f.comments)]) };
      if (r.kind === 'post') {
        const e = r.event as Rec;
        const m = moneyOf(e.id);
        const [list, answers] = [guests(e.id), replies(e.id)];
        return { portrait: true, headers: ['Part', 'Detail'], rows: [
          ['Event', text(e.title)], ['Dates', eventDates(e)], ['Venue', text(e.venue)], ['Lead', person(e.eventManager)], ['Registered', placesTaken(list)], ['Came', came(e.id)], ['No-show', sum(list.filter(g => guestStage(g, e, today) === 'No-show'), partyOf)],
          ['Budget (AED)', m?.budget || 0], ['Spent (AED)', m?.spent || 0], ['Sponsor money (AED)', sum(data.sponsorships.filter(s => s.eventId === e.id), s => num(s.cashContribution))], ['Ticket money (AED)', sum(list, g => num(g.paidAmount))],
          ['Satisfaction', answers.length ? `${stars(answers).toFixed(1)} of 5 from ${plural(answers.length, 'reply').replace('replys', 'replies')}` : 'No replies'], ['Incidents', data.incidents.filter(i => i.eventId === e.id).length],
          ['What worked', text(r.raw.objectivesAchieved) || 'Not written yet'], ['Lessons', text(r.raw.lessonsLearned) || 'Not written yet'], ['Next time', text(r.raw.recommendations) || 'Not written yet'],
        ] };
      }
      const list = data.events.filter(e => eventStage(e) !== 'Cancelled').sort((a, b) => iso(a.startDate).localeCompare(iso(b.startDate)));
      if (r.name === REPORTS[0]) return { headers: ['Event', 'Dates', 'Budget', 'Committed', 'Spent', 'Forecast', 'Difference', 'Status'], rows: list.flatMap(e => { const m = moneyOf(e.id); return m ? [[text(e.title), eventDates(e), m.budget, m.committed, m.spent, forecastOf(m), m.budget - forecastOf(m), moneyStatus(m)]] : []; }) };
      if (r.name === REPORTS[1]) return { headers: ['Event', 'Dates', 'Registered', 'Waitlist', 'Came', 'No-show', 'No-show rate', 'Paid (AED)', 'Unpaid (AED)'], rows: list.map(e => {
        const all = guests(e.id);
        const at = (name: string) => sum(all.filter(g => guestStage(g, e, today) === name), partyOf);
        return [text(e.title), eventDates(e), placesTaken(all), at('Waitlist'), at('Checked in'), at('No-show'), percent(at('No-show'), at('No-show') + at('Checked in')), sum(all, g => num(g.paidAmount)), sum(all, unpaid)];
      }) };
      return { headers: ['Sponsor', 'Event', 'Level', 'Cash promised', 'Cash received', 'Goods or services', 'Promises kept', 'Still open'], rows: data.sponsorships.map(s => [text(s.sponsorName), events.label(s.eventId), text(s.tier), num(s.proposedContribution), num(s.cashContribution), num(s.inKindContribution), `${deliverablesOf(s).filter(d => d.done).length} of ${deliverablesOf(s).length}`, deliverablesOf(s).filter(d => !d.done).map(d => d.text).join('; ')]) };
    };
    const download = async (r: Row, kind: 'xlsx' | 'pdf' = format(r) === 'PDF' ? 'pdf' : 'xlsx'): Promise<Saved> => {
      const { portrait, ...table } = build(r);
      if (!table.rows.length) return { error: `There is nothing to report yet for ${r.name}.` };
      try {
        await downloadReportTable({ title: r.name, subtitle: `${eventText(r)} · ${dayText(today)}`, orientation: portrait ? 'portrait' : 'landscape', ...table }, kind, 'Events');
        return { message: 'Report downloaded' };
      } catch { return { error: 'The report could not be created. Please try again.' }; }
    };
    const run = async (r: Row) => { const made = await download(r); return made.error ? made : save('reports', { action: 'run', id: r.id }, 'Report run and downloaded'); };
    const label = (r: Row) => `${r.name} · ${eventText(r)}`;
    const mailable = rows.filter(r => r.kind !== 'survey');
    const post: FormField[] = [{ name: 'worked', label: 'What worked', kind: 'textarea', required: true }, { name: 'lessons', label: 'Lessons', kind: 'textarea', required: true }, { name: 'next', label: 'Changes for next time', kind: 'textarea', required: true }];
    return {
      title: 'Reports & Feedback', purpose: 'Events · results, guest feedback and post-event reports', crumb: 'Reports & Feedback', home: HOME, icon: 'chart', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => r.kind === 'survey' ? r.id : eventText(r), detailTitle: r => r.name, statusOf: stage, statusTone: TONE, dateOf: r => iso(r.event?.startDate) || undefined,
      searchText: r => [r.name, eventText(r), owner(r), format(r)].join(' '), listTitle: 'Reports and surveys',
      columns: [
        { key: 'name', label: 'Report' }, { key: 'event', label: 'Event', value: eventText }, { key: 'owner', label: 'Owner', kind: 'person', value: owner }, { key: 'lastRun', label: 'Last run', kind: 'date', value: r => lastRun(r) ? dayText(lastRun(r)) : '—' },
        { key: 'replies', label: 'Replies', value: repliesText }, { key: 'format', label: 'Format', value: format }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: () => {
        const rated = data.events.filter(e => replies(e.id).some(f => num(f.rating))).sort((a, b) => lastDay(b).localeCompare(lastDay(a))).slice(0, 5);
        const marks = rated.flatMap(e => replies(e.id));
        const answered = data.feedback.filter(f => f.again !== undefined && f.again !== null && f.again !== '');
        const again = answered.filter(f => f.again === true || f.again === 1).length;
        const asked = data.events.filter(e => data.surveys.some(s => s.eventId === e.id));
        const base = sum(asked, e => came(e.id) || placesTaken(guests(e.id)));
        const got = sum(asked, e => replies(e.id).length);
        const now = data.events.filter(e => ['Live', 'Completed'].includes(eventStage(e)) && iso(e.startDate).startsWith(year));
        const people = sum(now, e => came(e.id) || placesTaken(guests(e.id)));
        const costed = now.filter(e => moneyOf(e.id)?.spent && (came(e.id) || placesTaken(guests(e.id))));
        const heads = sum(costed, e => came(e.id) || placesTaken(guests(e.id)));
        const closed = rows.filter(r => r.kind === 'post' && r.event && (written(r) || reportDue(r.event) < today));
        const inTime = closed.filter(r => written(r) && sent(r) <= reportDue(r.event as Rec)).length;
        return [
          { label: 'Satisfaction', value: marks.length ? `${stars(marks).toFixed(1)} / 5` : '—', note: rated.length ? `Last ${plural(rated.length, 'event')}` : 'No replies yet', tone: !marks.length ? 'nu' : stars(marks) >= 4 ? 'ok' : 'at', icon: 'star' },
          { label: 'Would come again', value: percent(again, answered.length), note: answered.length ? `${again} of ${answered.length} guests` : 'No replies yet', tone: !answered.length ? 'nu' : again / answered.length >= 0.8 ? 'ok' : 'at', icon: 'heart' },
          { label: 'Feedback reply rate', value: percent(got, base), note: asked.length ? `${got} of ${base} guests` : 'No survey yet', tone: !base ? 'nu' : got / base >= 0.5 ? 'ok' : 'at', icon: 'msg' },
          { label: 'Events this year', value: String(now.length), note: people ? `${people.toLocaleString('en-US')} people` : 'No guests recorded', tone: 'in', icon: 'cal' },
          { label: 'Cost per person', value: heads ? money(sum(costed, e => moneyOf(e.id)?.spent || 0) / heads) : '—', note: heads ? `From ${plural(costed.length, 'event')}` : 'Needs guests and spending', tone: 'nu', icon: 'wallet' },
          { label: 'Reports on time', value: percent(inTime, closed.length), note: 'Due 7 days after the event', tone: !closed.length ? 'nu' : inTime === closed.length ? 'ok' : 'at', icon: 'file', tab: 'Report due' },
        ];
      },
      tabs: Object.keys(TONE).map(name => ({ label: name, match: (r: Row) => stage(r) === name })),
      filters: [{ key: 'event', label: 'Event', value: eventText }, { key: 'format', label: 'Format', value: format }],
      panelColumns: 3,
      panels: () => {
        const rated = data.events.filter(e => iso(e.startDate).startsWith(year) && replies(e.id).some(f => num(f.rating))).map(e => ({ e, mark: stars(replies(e.id)) })).sort((a, b) => b.mark - a.mark).slice(0, 6);
        const wishes = new Map<string, [string, number]>();
        data.feedback.map(f => text(f.askedFor)).filter(Boolean).forEach(w => wishes.set(w.toLowerCase(), [wishes.get(w.toLowerCase())?.[0] || w, (wishes.get(w.toLowerCase())?.[1] || 0) + 1]));
        const types = new Map<string, number>();
        data.events.filter(e => iso(e.startDate).startsWith(year)).forEach(e => { const n = came(e.id) || placesTaken(guests(e.id)); if (n) types.set(text(e.type) || 'Other', (types.get(text(e.type) || 'Other') || 0) + n); });
        const byType = [...types].sort((a, b) => b[1] - a[1]);
        return <>
          <Panel title={`Satisfaction by event · ${year}`} sub="Average out of 5" icon="star" empty={!rated.length && 'No replies yet. Make a survey and add the replies.'}><Bars items={rated.map(({ e, mark }) => ({ key: text(e.id), label: text(e.title), share: mark / 5, text: mark.toFixed(1), tone: mark >= 4 ? 'ok' : 'at' }))} /></Panel>
          <Panel title="What people asked for" sub="Most common in comments" icon="msg" empty={!wishes.size && 'Nothing asked for yet.'}><Facts items={[...wishes.values()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([wish, n]) => [wish, plural(n, 'comment')])} /></Panel>
          <Panel title={`People by event type · ${year}`} sub="Attendees" icon="users" empty={!byType.length && 'No guests recorded this year.'}><Bars items={byType.map(([type, n]) => ({ label: type, share: n / byType[0][1], text: n.toLocaleString('en-US'), tone: 'in' }))} /></Panel>
        </>;
      },
      extraButtons: [
        { label: 'Finance reports', icon: 'bank', form: {
          title: 'Finance reports', submit: 'Download', sections: [{ legend: 'Report', fields: [{ name: 'report', label: 'Report', kind: 'select', options: FIN_REPORTS.map(r => r.label), required: true }, { name: 'format', label: 'Format', kind: 'select', options: ['Excel', 'PDF'], required: true }] }],
          hint: () => <p className="fnote">These use the same figures Finance works from.</p>,
          onSubmit: async v => {
            const report = FIN_REPORTS.find(r => r.label === v.report);
            if (!report) return { error: 'Choose a report.' };
            try {
              const live = await apiJson<{ events: FinanceEvent[] }>('/api/finance/event-finance');
              const table = financeReport(report.id, live.events || []);
              if (!table.rows.length) return { error: table.note };
              await downloadReportTable({ title: report.label, subtitle: dayText(today), orientation: 'landscape', headers: table.columns, rows: table.rows }, v.format === 'PDF' ? 'pdf' : 'xlsx', 'Events');
              return { message: 'Report downloaded' };
            } catch (cause) { return { error: cause instanceof Error ? cause.message : 'The report could not be created.' }; }
          },
        } },
        { label: 'Schedule by email', icon: 'mail', form: {
          title: 'Schedule by email', submit: 'Save schedule', sections: [{ legend: 'Schedule', fields: [{ name: 'report', label: 'Report', kind: 'select', options: mailable.map(label), required: true, wide: true }, { name: 'schedule', label: 'How often', kind: 'select', options: SCHEDULES, required: true }, { name: 'sendTo', label: 'Send to (email addresses, with commas)', required: true }] }],
          hint: () => <p className="fnote">The ERP keeps the plan but does not send email by itself. When it is time, open the report and press Email it.</p>,
          onSubmit: v => save('reports', { action: 'schedule', id: mailable.find(r => label(r) === v.report)?.id, schedule: v.schedule, sendTo: v.sendTo }, 'Schedule saved'),
        } },
      ],
      createLabel: 'New survey', onCreate: () => undefined,
      form: {
        title: 'New survey', submit: 'Submit', sections: [{ legend: 'Details', fields: [{ name: 'name', label: 'Report', required: true }, { name: 'event', label: 'Event', kind: 'select', options: page.eventLabels(['Approved', 'Live', 'Completed']), required: true }, { name: 'owner', label: 'Owner', kind: 'select', options: page.leads, required: true }, { name: 'format', label: 'Format', kind: 'select', options: FORMATS, required: true }, { name: 'opensOn', label: 'First day', kind: 'date', required: true }, { name: 'closesOn', label: 'Last day', kind: 'date', required: true }, { name: 'link', label: 'Link of the online form', wide: true }] }],
        hint: () => <p className="fnote">Guests answer in your online form, on paper or by phone. Add each reply here with Add reply.</p>, onSubmit: v => save('reports', { action: 'survey', ...v, eventId: events.id(v.event) }, 'Survey added'),
      },
      canDelete: r => r.kind !== 'survey' || !mayChange(r.raw, r.raw.owner) ? false : !mine(r).length || 'This survey already has replies.', onDelete: r => save('reports', { action: 'delete', id: r.id }, 'Survey deleted'),
      downloadRow: r => download(r),
      actions: [
        { label: 'Write report', tone: 'primary', show: r => r.kind === 'post' && runs(r.event), ask: { title: 'Post-event report', submit: 'Save report', fields: post, initial: r => ({ worked: text(r.raw.objectivesAchieved), lessons: text(r.raw.lessonsLearned), next: text(r.raw.recommendations) }) }, run: (r, v) => save('reports', { action: 'post-event', eventId: r.event?.id, ...v }, 'Report saved') },
        { label: 'Add reply', tone: 'primary', show: r => r.kind === 'survey' && stage(r) === 'Collecting', ask: { title: 'Add reply', submit: 'Add reply', fields: [{ name: 'rating', label: 'Mark (5 is excellent)', kind: 'select', options: MARKS, required: true }, { name: 'again', label: 'Would come again', kind: 'select', options: ['Yes', 'No'], required: true }, { name: 'asked', label: 'What they asked for, for example more shade' }, { name: 'comment', label: 'Comment', kind: 'textarea' }, { name: 'name', label: 'Name' }] }, run: (r, v) => save('reports', { action: 'reply', id: r.id, ...v }, 'Reply added') },
        { label: 'Email the survey', show: r => r.kind === 'survey' && stage(r) === 'Collecting' && !!text(r.raw.link), run: r => {
          const to = guests(r.event?.id).filter(g => checkedIn(g) || guestStage(g, r.event, today) === 'Registered').map(g => text(g.email)).filter(Boolean);
          return to.length ? openMail(to, `${eventText(r)}: how was it?`, `Dear guest,\n\nThank you for joining ${eventText(r)}. Please tell us how it was:\n${text(r.raw.link)}\n\nFujairah Adventures Centre`) : { error: 'No guest of this event has an email address.' };
        } },
        { label: 'Close survey', show: r => r.kind === 'survey' && stage(r) === 'Collecting' && mayChange(r.raw, r.raw.owner), run: r => save('reports', { action: 'close', id: r.id }, 'Survey closed') },
        { label: 'Run now', show: r => r.kind !== 'survey', run },
        { label: 'Email it', show: r => r.kind !== 'survey' && !!text(r.raw.sendTo), run: async r => { const made = await download(r); return made.error ? made : openMail(text(r.raw.sendTo).split(/[,;\s]+/), `${r.name} · ${eventText(r)}`, `Dear colleague,\n\nPlease find ${r.name} attached (the file is in your downloads).\n\nEvents`); } },
        { label: 'Download PDF', run: r => download(r, 'pdf') }, { label: 'Download Excel', run: r => download(r, 'xlsx') },
      ],
      ...page.extras() as unknown as Partial<PageConfig<Row>>,
      more: r => [
        ['Top comment', top(r) || '—'], ...(r.kind === 'post' && r.event ? [['Due', `${dayText(reportDue(r.event))}${!written(r) && reportDue(r.event) < today ? ' · late' : ''}`], ['What worked', text(r.raw.objectivesAchieved) || '—'], ['Lessons', text(r.raw.lessonsLearned) || '—'], ['Next time', text(r.raw.recommendations) || '—']] as [string, string][] : []),
        ...(r.kind === 'survey' ? [['Open', `${dayText(r.raw.opensOn)} – ${dayText(r.raw.closesOn)}`], ['Average mark', mine(r).length ? `${average(mine(r).map(f => num(f.rating))).toFixed(1)} of 5` : '—'], ['Link', text(r.raw.link) || '—']] as [string, string][] : [['Schedule', [r.raw.schedule || 'On demand', r.raw.sendTo].map(text).filter(Boolean).join(' · ')]] as [string, string][]),
      ],
    };
  }, [page, rows, data, today, year, save, events, moneyOf, person, runs, mayChange]);

  return <ProtoV2 label="Event reports and feedback"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
