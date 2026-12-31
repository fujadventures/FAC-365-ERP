'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { daysFrom, inspectionStage, inspectionWaiting, isSafety, list, num, plusDays, text, type Answer, type Row } from '@/lib/asset-rules';
import { PanelButtons, useAsk } from '../events/useEvents';
import { percent, REASON } from '../marketing/useMarketing';
import { average, Bars, dayText, Panel, plural, type Values } from '../projects/shared';
import { checksField, pickAsset } from './parts';
import { HOME, useAssets } from './useAssets';

/* Assets · Inspections (07-Assets--inspections.html). The server works out the result from the answers. */

const TONE: Record<string, Tone> = { Scheduled: 'nu', 'In progress': 'in', Overdue: 'cr', Failed: 'cr', Passed: 'ok', Missed: 'at', Cancelled: 'nu' };

export default function InspectionsV2({ start }: { start?: PageConfig<Row>['start'] } = {}) {
  const page = useAssets();
  const { data, today, save, asset, staff, checklists } = page;
  const { ask, node } = useAsk();

  const config = useMemo<PageConfig<Row>>(() => {
    const stage = (i: Row) => inspectionStage(i, today);
    const finished = (i: Row) => ['Passed', 'Failed'].includes(stage(i));
    const listOf = (i: Row) => checklists.find(c => c.id === (i.checklistId || i.templateId));
    const listName = (i: Row) => listOf(i)?.name || text(i.checklist) || 'No checklist';
    const nameOf = (i: Row) => page.nameOf(i.assetId, i.assetName);
    const safety = (i: Row) => { const row = asset(i.assetId); return !!row && isSafety(row); };
    const ending = (i: Row) => text(i.date).slice(0, 10);
    const may = (i: Row) => staff && inspectionWaiting(i);
    const names = checklists.map(c => c.name);
    const idOf = (name: string) => checklists.find(c => c.name === name)?.id;
    const PLAN: FormField[] = [
      { name: 'assetId', label: 'Asset (scan QR)', required: true, wide: true, render: pickAsset(page.usable) }, { name: 'checklist', label: 'Checklist', kind: 'select', options: names, required: true }, { name: 'date', label: 'Date', kind: 'date', required: true },
      { name: 'inspector', label: 'Inspector', kind: 'select', options: page.people, required: true }, { name: 'findings', label: 'Findings', kind: 'textarea', wide: true },
    ];
    const act = (action: string, message: string) => (i: Row, v?: Values) => save('inspections', { action, id: i.id, ...v }, message);
    const editList = (id?: string) => {
      const found = checklists.find(c => c.id === id);
      ask({
        title: found ? `Change ${found.name}` : 'New checklist', submit: 'Save checklist', initial: found ? { name: found.name, days: String(found.days), items: found.items.join('\n') } : undefined, note: 'Check that the lines match the maker’s manual before you use them.',
        fields: [{ name: 'name', label: 'Checklist name', required: true }, { name: 'days', label: 'Repeat every (days)', kind: 'number', required: true }, { name: 'items', label: 'Lines, one check each', kind: 'textarea', required: true }], onSave: v => save('inspections', { action: 'save-checklist', ...(found ? { id: found.id } : {}), ...v }, 'Checklist saved'),
      });
    };
    const recent = data.inspections.filter(i => finished(i) && daysFrom(ending(i), today) <= 90);
    return {
      title: 'Inspections', purpose: 'Assets · checklist on the phone, a photo of every fail; a fail quarantines the asset and opens a work order', crumb: 'Inspections', home: HOME, icon: 'shield', titleFirst: true, onRefresh: page.reload, ...(start ? { start } : {}),
      idOf: i => text(i.id), detailRef: i => text(i.ref) || text(i.id), detailTitle: nameOf, statusOf: stage, statusTone: TONE, dateOf: ending, listTitle: 'Inspections', emptyText: 'No inspection yet. Start with Start inspection.',
      searchText: i => [nameOf(i), i.ref, listName(i), i.inspector].map(text).join(' '),
      columns: [
        { key: 'asset', label: 'Asset', value: nameOf, clamp: true }, { key: 'ref', label: 'Inspection', kind: 'ref', value: i => text(i.ref) || text(i.id) }, { key: 'checklist', label: 'Checklist', value: listName }, { key: 'inspector', label: 'Inspector', kind: 'person', value: i => text(i.inspector) || '—' }, { key: 'date', label: 'Date', kind: 'date', value: i => dayText(i.date) },
        { key: 'result', label: 'Result', value: i => text(i.result) || (finished(i) ? 'No checklist kept' : '—') }, { key: 'nextInspection', label: 'Next', kind: 'date', value: i => i.nextInspection ? dayText(i.nextInspection) : '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: all => {
        const week = all.filter(i => inspectionWaiting(i) && ending(i) >= today && ending(i) <= plusDays(today, 6));
        const passed = recent.filter(i => stage(i) === 'Passed').length;
        const failed = all.filter(i => stage(i) === 'Failed' && ending(i).startsWith(today.slice(0, 7))).length;
        const late = all.filter(i => stage(i) === 'Overdue');
        const proof = all.filter(finished);
        const photos = proof.filter(i => page.filesOf(i.id).length).length;
        const times = proof.map(i => i.startedAt && i.finishedAt ? (Date.parse(text(i.finishedAt)) - Date.parse(text(i.startedAt))) / 60000 : 0).filter(n => n > 0 && n < 480);
        return [
          { label: 'Due this week', value: String(week.length), note: `${week.filter(safety).length} life-safety`, tone: week.length ? 'in' : 'nu', icon: 'cal', tab: 'Scheduled' },
          { label: 'Passed', value: percent(passed, recent.length), note: recent.length ? `${passed} of ${recent.length} in 90 days` : 'None finished in 90 days', tone: !recent.length ? 'nu' : passed / recent.length >= 0.9 ? 'ok' : 'at', icon: 'check', tab: 'Passed' },
          { label: 'Failed this month', value: String(failed), note: failed ? 'Quarantined automatically' : 'None', tone: failed ? 'cr' : 'ok', icon: 'x', tab: 'Failed' },
          { label: 'Overdue', value: String(late.length), note: late.length ? `${late.filter(safety).length} life-safety · cannot be issued` : 'None late', tone: late.length ? 'cr' : 'ok', icon: 'clock', tab: 'Overdue' },
          { label: 'Photo proof', value: percent(photos, proof.length), note: proof.length ? `${photos} of ${proof.length} finished` : 'None finished yet', tone: !proof.length ? 'nu' : photos === proof.length ? 'ok' : 'at', icon: 'camera' },
          { label: 'Average time', value: times.length ? `${Math.round(average(times))} min` : '—', note: 'Per inspection', tone: 'nu', icon: 'clock' },
        ];
      },
      panels: () => {
        const rates = [...new Set(recent.map(listName))].map(name => { const own = recent.filter(i => listName(i) === name); return { name, n: own.length, share: own.filter(i => stage(i) === 'Passed').length / own.length }; }).sort((a, b) => b.share - a.share);
        return <>
          <Panel title="Checklist templates" sub="Used on the phone; each fail needs a photo" icon="list">
            {checklists.map(c => <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--line)' }}><span style={{ flex: 1 }}><b>{c.name}</b><small style={{ display: 'block', fontSize: 12, color: 'var(--mute)' }}>{plural(c.items.length, 'line')} · every {c.days} days</small></span>{staff ? <button type="button" className="btn btn-secondary btn-xs" aria-label={`Change ${c.name}`} onClick={() => editList(c.id)}>Change</button> : null}</div>)}
            {staff ? <PanelButtons items={[{ label: 'New checklist', run: () => editList() }]} /> : null}
          </Panel>
          <Panel title="Pass rate by checklist · last 90 days" sub="% passed" icon="chart" empty={!rates.length && 'No inspection was finished in 90 days.'}><Bars items={rates.map(r => ({ label: `${r.name} · ${r.n}`, share: r.share, text: `${Math.round(r.share * 100)}%`, tone: r.share >= 0.9 ? 'ok' : r.share >= 0.75 ? 'at' : 'cr' }))} /></Panel>
        </>;
      },
      tabs: ['Scheduled', 'Overdue', 'Failed', 'Passed', ...['Missed', 'Cancelled'].filter(label => data.inspections.some(i => stage(i) === label))].map(label => ({ label, match: (i: Row) => stage(i) === label || (label === 'Scheduled' && stage(i) === 'In progress') })),
      filters: [{ key: 'checklist', label: 'Checklist', value: listName }, { key: 'inspector', label: 'Inspector', value: i => text(i.inspector) }],
      flow: ['Scheduled', 'In progress', 'Passed or failed'], flowStage: i => finished(i) ? 'Passed or failed' : text(i.status) === 'In progress' ? 'In progress' : 'Scheduled',
      extraButtons: [{ label: 'Checklist templates', icon: 'list', ...(staff ? {} : { disabledReason: 'The Assets team changes the checklists.' }), form: {
        title: 'Checklist templates', submit: 'Save checklist',
        sections: [{ legend: 'Checklist', fields: [{ name: 'list', label: 'Change (empty: a new one)', kind: 'select', options: names }, { name: 'name', label: 'Checklist name', required: true }, { name: 'days', label: 'Repeat every (days)', kind: 'number', required: true }, { name: 'items', label: 'Lines, one check each', kind: 'textarea', required: true, wide: true }] }],
        onValue: (name, v): Values => { const found = name === 'list' ? checklists.find(c => c.name === v.list) : undefined; return found ? { name: found.name, days: String(found.days), items: found.items.join('\n') } : {}; },
        onSubmit: v => save('inspections', { action: 'save-checklist', ...(v.list ? { id: idOf(v.list) } : {}), name: v.name, days: v.days, items: v.items }, 'Checklist saved'),
      } }],
      createLabel: 'Start inspection', onCreate: staff ? () => undefined : undefined,
      form: {
        title: 'Start inspection', submit: 'Start checklist', flowNote: 'Scheduled → In progress → Passed or failed', sections: [{ legend: 'Inspection', fields: PLAN }],
        hint: v => { const c = checklists.find(one => one.name === v.checklist); return c ? <p className="fnote">{plural(c.items.length, 'line')}. Then open the inspection and press Answer checklist; photos are added there. The next one is planned after {c.days} days.</p> : null; },
        onSubmit: v => save('inspections', { ...v, action: 'schedule', checklistId: idOf(v.checklist) }, 'Planned. Open it and press Answer checklist'),
      },
      edit: { title: 'Edit inspection', submit: 'Save', sections: [{ legend: 'Inspection', fields: PLAN }], values: i => ({ assetId: text(i.assetId), checklist: listOf(i)?.name || '', date: ending(i), inspector: text(i.inspector), findings: text(i.findings) }), onSave: (i, v) => save('inspections', { ...v, action: 'schedule', id: i.id, checklistId: idOf(v.checklist) }, 'Saved') },
      canEdit: may,
      actions: [
        { label: 'Start', show: i => may(i) && text(i.status) !== 'In progress', run: i => act('start', 'Started')(i) },
        { label: 'Answer checklist', tone: 'primary', show: i => may(i) && !!listOf(i), ask: {
          title: 'Answer checklist', submit: 'Finish inspection', note: 'One Fail puts the asset in quarantine and opens a work order. Not used means the asset does not have that part.',
          fields: i => [checksField(listOf(i)?.items || []), { name: 'photos', label: 'Photo of the asset', kind: 'file', required: !page.filesOf(i.id).length }, { name: 'findings', label: 'Findings', kind: 'textarea' }], initial: i => ({ findings: text(i.findings) }),
        }, run: async (i, v) => { const r = await act('finish', '')(i, v); return r.error ? r : { message: r.data?.ok ? r.data.kept ? `Passed, but it stays in quarantine. ${text(r.data.kept)}` : `Passed. Next check ${dayText(r.data.next)}` : `Failed. In quarantine, ${text(r.data?.job)} made` }; } },
        { label: 'Cancel inspection', tone: 'danger', show: may, ask: { title: 'Cancel inspection', submit: 'Cancel inspection', fields: REASON }, run: act('cancel', 'Cancelled') },
      ],
      ...page.extras(),
      more: i => {
        const answers = list<Answer>(i.items);
        return [
          ...(answers.length ? [['Failed lines', answers.filter(a => a.result === 'Fail').map(a => `${a.item}${a.note ? `: ${a.note}` : ''}`).join('; ') || 'None'], ['Not used', answers.filter(a => a.result === 'Not used').map(a => a.item).join('; ') || 'None'], ['Score', `${num(i.score)}%`]] as [string, string][] : []), ['Findings', text(i.findings) || '—'],
          ...(i.planned ? [['Was planned for', dayText(i.planned)] as [string, string]] : []), ...(may(i) && !listOf(i) ? [['Next step', 'Choose a checklist with Edit first.'] as [string, string]] : []),
        ];
      },
    };
  }, [page, data, today, save, asset, staff, checklists, ask, start]);

  const rows = useMemo(() => [...data.inspections].sort((a, b) => Number(inspectionWaiting(b)) - Number(inspectionWaiting(a)) || (inspectionWaiting(a) ? text(a.date).localeCompare(text(b.date)) : text(b.date).localeCompare(text(a.date)))), [data.inspections]);
  return <ProtoV2 label="Asset inspections"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
