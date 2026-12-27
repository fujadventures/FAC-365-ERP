'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { DECISION_TARGET_DAYS, num, REPORT_GROUPS, REPORT_TYPES, SCHEDULES, text, type Rec } from '@/lib/org-rules';
import { downloadReportTable } from '@/lib/report-export';
import { Bars, CardsView, dayText, Panel, plural, stampText, type Saved, type Values } from '../projects/shared';
import { facts, HOME, listOf, useOrganization } from './useOrganization';

/* Organization · Reports (01-Organization--reports.html). A report is made from live records when it runs. */

const TONE: Record<string, Tone> = { Ready: 'ok', Scheduled: 'in' };
interface Figures { budget: number; taken: number; kpis: number; onTarget: number; speed: { average: number | null; count: number }; done: number; onTime: number; escalations: number }

export default function ReportsV2() {
  const page = useOrganization('reports');
  const { data, save, people, person } = page;
  const rows = useMemo(() => listOf(data.reports), [data]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const own = (r: Rec) => page.org || (!text(r.id).startsWith('std:') && page.isMe(r.createdBy));
    const owner = (r: Rec) => r.owner ? person(r.owner) : '—';
    const last = (r: Rec) => r.lastRun ? dayText(r.lastRun) : 'Not yet';
    const managers = people.all.filter(name => data.people.some(user => user.id === people.id(name) && /manager|director|admin/i.test(text(user.role))));
    const download = async (r: Rec, format: 'pdf' | 'xlsx' = 'pdf'): Promise<Saved> => {
      try {
        const { table } = await apiJson<{ table: { title: string; subtitle: string; headers: string[]; rows: (string | number)[][] } }>(`/api/org/pages?page=reports&run=${encodeURIComponent(text(r.id))}`);
        if (!table.rows.length) return { error: `There is nothing to report yet for ${text(r.name)}.` };
        await downloadReportTable({ title: text(r.name), subtitle: table.subtitle, orientation: 'landscape', headers: table.headers, rows: table.rows.map(row => row.map(cell => typeof cell === 'number' ? cell.toLocaleString('en-US') : cell)) }, format, 'Organization');
        return { message: 'Report downloaded' };
      } catch (cause) { return { error: cause instanceof Error ? cause.message : 'The report could not be created. Please try again.' }; }
    };
    const plan: FormField[] = [{ name: 'owner', label: 'Owner', kind: 'select', options: managers }, { name: 'schedule', label: 'Schedule', kind: 'select', options: SCHEDULES, required: true }];
    const names = REPORT_TYPES.map(type => type.name);
    const store = (v: Values, more: Rec) => save('reports', { ...v, owner: people.id(v.owner), ...more, action: 'save' }, 'Report saved');
    return {
      title: 'Reports', purpose: 'Organization · reports for the General Manager, made from live data', crumb: 'Reports', home: HOME, icon: 'chart', titleFirst: true, onRefresh: page.reload,
      idOf: r => text(r.id), detailRef: r => text(r.group), detailTitle: r => text(r.name), statusOf: r => text(r.status), statusTone: TONE, dateOf: () => undefined, searchText: r => [r.name, r.about, r.group, owner(r)].map(text).join(' '), listTitle: 'Reports',
      columns: [{ key: 'name', label: 'Report' }, { key: 'owner', label: 'Owner', kind: 'person', value: owner }, { key: 'lastRun', label: 'Last run', kind: 'date', value: last }, { key: 'schedule', label: 'Schedule' }, { key: 'status', label: 'Status', kind: 'status', value: r => text(r.status) }],
      kpis: list => {
        const f = data.figures as Figures | undefined;
        const share = (part = 0, whole = 0) => whole ? `${Math.round(part / whole * 100)}%` : '—';
        const pace = f?.speed.average ?? null;
        const planned = list.filter(r => r.status === 'Scheduled').length;
        return [
          { label: 'Budget used', value: share(f?.taken, f?.budget), note: f?.budget ? 'Spent and committed' : 'No active budget', tone: !f?.budget ? 'nu' : f.taken > f.budget ? 'cr' : 'ok', icon: 'wallet' },
          { label: 'KPIs on target', value: share(f?.onTarget, f?.kpis), note: f?.kpis ? `${f.onTarget} of ${f.kpis} with a reading` : 'No reading yet', tone: !f?.kpis ? 'nu' : f.onTarget / f.kpis >= 0.75 ? 'ok' : 'at', icon: 'chart' },
          { label: 'Average decision time', value: pace === null ? '—' : `${pace.toFixed(1)} days`, note: pace === null ? 'No decision in 30 days' : `Target ${DECISION_TARGET_DAYS} days`, tone: pace === null ? 'nu' : pace <= DECISION_TARGET_DAYS ? 'ok' : 'at', icon: 'clock' },
          { label: 'Requests on time', value: share(f?.onTime, f?.done), note: f?.done ? `${f.onTime} of ${f.done} in 30 days` : 'None finished in 30 days', tone: !f?.done ? 'nu' : f.onTime / f.done >= 0.9 ? 'ok' : 'at', icon: 'check' },
          { label: 'Escalations · 30 days', value: String(f?.escalations ?? 0), note: f?.escalations ? 'Moved up to the next person' : 'None', tone: f?.escalations ? 'at' : 'ok', icon: 'right' },
          { label: 'Scheduled reports', value: String(planned), note: planned ? 'Run by themselves' : 'None yet', tone: 'ok', icon: 'mail' },
        ];
      },
      tabs: REPORT_GROUPS.map(label => ({ label, match: (r: Rec) => r.group === label })), filters: [{ key: 'owner', label: 'Owner', value: owner }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={r => ({ id: text(r.id), title: text(r.name), ref: text(r.about), status: text(r.status), tone: TONE[text(r.status)], lines: [['Owner', owner(r)], ['Last run', last(r)], ['Schedule', text(r.schedule)]] })} /> }],
      panelColumns: 1,
      panels: () => {
        const speeds = listOf(data.speeds).slice().sort((a, b) => num(b.average) - num(a.average));
        const top = Math.max(...speeds.map(s => num(s.average)), DECISION_TARGET_DAYS);
        return <Panel title="Average days to decide, by department" sub="Last 30 days" icon="clock" empty={!speeds.length && 'No decision was taken in the last 30 days.'}><Bars items={speeds.map(s => ({ label: text(s.dept), share: num(s.average) / top, text: num(s.average).toFixed(1), tone: num(s.average) > DECISION_TARGET_DAYS ? 'at' : 'ok' }))} /></Panel>;
      },
      createLabel: 'New report', onCreate: () => undefined,
      form: {
        title: 'New report', submit: 'Submit', sections: [{ legend: 'Report', fields: [{ name: 'type', label: 'Report', kind: 'select', options: names, required: true }, { name: 'name', label: 'Name', required: true }, ...plan] }], onValue: (name, v) => name === 'type' && !v.name ? { name: v.type } : ({} as Record<string, string>),
        hint: v => { const type = REPORT_TYPES.find(item => item.name === v.type); return type ? <p className="fnote">{`${type.about}. ${v.schedule && v.schedule !== SCHEDULES[0] ? 'It runs by itself and the owner gets a message.' : 'Run it whenever you need it.'}`}</p> : null; }, onSubmit: v => store(v, { type: REPORT_TYPES.find(item => item.name === v.type)?.id }),
      },
      edit: { title: 'Edit report', submit: 'Save', sections: [{ legend: 'Report', fields: [{ name: 'name', label: 'Name', required: true }, ...plan] }], values: r => ({ name: text(r.name), owner: people.label(r.owner), schedule: text(r.schedule) }), onSave: (r, v) => store(v, { id: r.id }) }, canEdit: own,
      onDelete: r => save('reports', { action: 'delete', id: r.id }, 'Report deleted'), canDelete: r => text(r.id).startsWith('std:') ? 'This standard report stays. Set it to On demand instead.' : own(r), downloadRow: r => download(r),
      actions: [
        { label: 'Run now', tone: 'primary', run: async r => { const made = await download(r); return made.error ? made : save('reports', { action: 'ran', id: r.id }, 'Report run and downloaded'); } },
        { label: 'Schedule', show: own, ask: { title: 'Schedule report', submit: 'Save schedule', note: 'It runs by itself on the day and the owner gets a message.', fields: plan, initial: r => ({ owner: people.label(r.owner), schedule: text(r.schedule) }) }, run: (r, v = {}) => store(v, { id: r.id, name: r.name }) },
        { label: 'Download Excel', run: r => download(r, 'xlsx') }, { label: 'Download PDF', run: r => download(r) },
      ],
      ...page.extras<Rec>('reports'),
      more: r => facts([['About', r.about], ['Group', r.group], ['Covers', page.org ? 'All departments' : data.dept], ['Last run', r.lastRun ? `${stampText(r.lastRun)}${r.lastBy ? ` · ${text(r.lastBy)}` : ''}` : 'Not yet'], ['Runs next', r.next ? dayText(r.next) : 'When somebody runs it'], ['Decisions in 30 days', r.type === 'approvals' ? plural(num((data.figures as Figures | undefined)?.speed.count), 'decision') : '']]),
    };
  }, [page, data, save, people, person]);

  return <ProtoV2 label="Reports"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
