'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { day, happyShare, METER_CHANNELS, meterSince, num, permitStage, SERVICES, text, type Rec, type ServiceResult } from '@/lib/services-rules';
import { esc, htmlTable, printPage } from '../events/useEvents';
import { percent } from '../marketing/useMarketing';
import { average, Bars, CardsView, dayText, goto, Panel, plural, type Values } from '../projects/shared';
import { HOME, useServices } from './useServices';

/* Services · Service Performance (16-Services--performance.html). */

const TONE: Record<string, Tone> = { 'Meets standard': 'ok', 'Below standard': 'at', Failing: 'cr', 'Not measured': 'nu' };
const days = (n: number) => plural(Math.round(n * 10) / 10, 'working day');

export default function PerformanceV2() {
  const page = useServices();
  const { data, today, year, save, head, people } = page;

  const config = useMemo<PageConfig<ServiceResult>>(() => {
    const faces = meterSince(data.meter, today);
    const all = happyShare(faces);
    const visitsOf = (s: ServiceResult) => data.mystery.filter(m => m.service === s.name && day(m.date).startsWith(year));
    const base = page.extras<ServiceResult>(s => s.id);
    return {
      title: 'Service Performance', purpose: 'Services · how fast and how well each service is given, against its published standard and the happiness meter', crumb: 'Service Performance', home: HOME, icon: 'chart', titleFirst: true, onRefresh: page.reload,
      idOf: s => s.id, detailRef: () => `Standard ${year}`, detailTitle: s => s.name, statusOf: s => s.status, statusTone: TONE, dateOf: () => undefined, searchText: s => s.name, listTitle: 'Services',
      columns: [
        { key: 'name', label: 'Service' }, { key: 'target', label: 'Target time', value: s => days(s.target) }, { key: 'actual', label: 'Actual time', value: s => s.actual === null ? '—' : days(s.actual) }, { key: 'onTime', label: 'On time', kind: 'progress', value: s => s.onTime === null ? '—' : `${Math.round(s.onTime * 100)}%` },
        { key: 'happy', label: 'Happiness', value: s => s.happy === null ? '—' : percent(s.happy, 1) }, { key: 'online', label: 'Online share', value: () => '—' }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const measured = list.filter(s => s.count);
        const good = list.filter(s => s.status === 'Meets standard').length;
        const issue = data.services.find(s => s.id === 'permit');
        const scores = data.mystery.filter(m => day(m.date).startsWith(year)).map(m => num(m.score));
        const applied = data.permits.filter(p => permitStage(p, today) !== 'Draft' && day(p.submittedDate).startsWith(year)).length + data.guides.filter(g => day(g.registeredDate).startsWith(year)).length;
        return [
          { label: 'Services on standard', value: `${good} / ${list.length}`, note: measured.length ? `${measured.length} measured this year` : 'None measured yet', tone: !measured.length ? 'nu' : good === measured.length ? 'ok' : 'at', icon: 'target', tab: 'Meets standard' },
          { label: 'Happiness meter', value: all === null ? '—' : percent(all, 1), note: all === null ? 'No reading in 30 days' : 'Happy faces · 30 days', tone: all === null ? 'nu' : all >= 0.9 ? 'ok' : 'at', icon: 'heart' },
          { label: 'Online applications', value: '—', note: 'No online portal yet', tone: 'nu', icon: 'globe' },
          { label: 'Average issue time', value: issue?.actual == null ? '—' : `${Math.round(issue.actual * 10) / 10} days`, note: `Target ${days(issue?.target || 5)}`, tone: issue?.actual == null ? 'nu' : issue.actual <= issue.target ? 'ok' : 'at', icon: 'clock' },
          { label: 'Mystery shopper', value: scores.length ? `${(Math.round(average(scores) * 10) / 10).toFixed(1)} / 5` : '—', note: scores.length ? plural(scores.length, 'visit') : 'No visit this year', tone: !scores.length ? 'nu' : average(scores) >= 4 ? 'ok' : 'at', icon: 'eye' },
          { label: `Applications · ${year}`, value: String(applied), note: 'Permits and guides', tone: applied ? 'in' : 'nu', icon: 'inbox' },
        ];
      },
      panelColumns: 1,
      panels: () => <Panel title="Happiness meter by channel" sub="% happy · 30 days" icon="heart" empty={!faces.length && 'No reading in the last 30 days. Add one with Happiness meter on the Complaints page.'}>
        <Bars items={METER_CHANNELS.map(channel => { const share = happyShare(faces.filter(m => m.channel === channel)); return { label: channel, share: share || 0, text: share === null ? '—' : percent(share, 1), tone: share !== null && share < 0.7 ? 'cr' as const : share !== null && share < 0.9 ? 'at' as const : 'ok' as const }; })} />
      </Panel>,
      tabs: ['Meets standard', 'Below standard', 'Failing'].map(label => ({ label, match: s => s.status === label })),
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={s => ({ id: s.id, title: s.name, status: s.status, tone: TONE[s.status], ...(s.onTime === null ? {} : { progress: Math.round(s.onTime * 100) }), lines: [['Target', days(s.target)], ['Actual', s.actual === null ? '—' : days(s.actual)]] })} /> }],
      extraButtons: [{ label: 'Service charter', icon: 'file', run: () => {
        printPage(`Service charter ${year}`, `<h1>Service charter</h1><p>${esc('What you can expect from Fujairah Adventures Centre, Services. The time starts when your documents are complete and does not count the days until you pay.')}</p>${htmlTable(['Service', 'Our promise'], data.services.map(s => [s.name, days(s.target)]))}`);
        return { message: 'Print window opened' };
      } }],
      actions: [
        { label: 'Open service', tone: 'primary', run: s => { goto(s.page); return {}; } },
        { label: 'Change standard', show: () => head, ask: { title: 'Standard and fix', submit: 'Save standard', initial: s => ({ target: String(s.target), fix: s.fix, fixOwner: s.fixOwner, fixDue: s.fixDue }), fields: [{ name: 'target', label: 'Target in working days', kind: 'number', required: true }, { name: 'fix', label: 'What will be fixed', kind: 'textarea' }, { name: 'fixOwner', label: 'Who makes the fix?', kind: 'select', options: people }, { name: 'fixDue', label: 'By when', kind: 'date' }] }, run: (s, v: Values = {}) => save('performance', { ...v, action: 'standard', id: s.id }) },
        { label: 'Add mystery shopper visit', show: () => page.staff, ask: { title: 'Mystery shopper visit', submit: 'Save visit', initial: () => ({ date: today }), fields: [{ name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'score', label: 'Score from 1 to 5', kind: 'number', required: true }, { name: 'note', label: 'What the visitor saw', kind: 'textarea', required: true }] }, run: (s, v) => save('performance', { ...v, action: 'mystery', id: s.id }) },
        { label: 'Delete a visit', tone: 'danger', show: s => visitsOf(s).some(m => page.mayChange(m)), ask: { title: 'Delete a visit', submit: 'Delete', fields: s => [{ name: 'visit', label: 'Visit', kind: 'select', options: visitsOf(s).filter(m => page.mayChange(m)).map((m, i) => `${i + 1}. ${dayText(m.date)}, ${text(m.score)} / 5`), required: true }] }, run: (s, v = {}) => save('performance', { action: 'mystery-delete', id: visitsOf(s).filter((m: Rec) => page.mayChange(m))[Number.parseInt(v.visit, 10) - 1]?.id }, 'Visit deleted') },
      ],
      ...base,
      more: s => {
        const list: [string, unknown][] = [
          ['Fix', s.fix ? `${s.fix} · ${s.fixOwner} · by ${dayText(s.fixDue)}` : s.status === 'Below standard' || s.status === 'Failing' ? 'No fix written yet' : ''], ['Mystery shopper', s.mystery === null ? 'No visit this year' : `${(Math.round(s.mystery * 10) / 10).toFixed(1)} / 5 from ${plural(visitsOf(s).length, 'visit')}`],
          ...visitsOf(s).slice(-3).map((m): [string, unknown] => [`Visit ${dayText(m.date)}`, `${text(m.score)} / 5 · ${text(m.note)}`]), ['Cases this year', s.count ? String(s.count) : 'None finished yet'], ['How it is counted', SERVICES.find(x => x.id === s.id)?.id === 'complaint' ? 'Working days from the complaint to the reply' : 'Working days from a complete application to the paper, without the days until payment'],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, year, save, head, people]);

  return <ProtoV2 label="Service performance"><PageV2 config={config} rows={data.services} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
