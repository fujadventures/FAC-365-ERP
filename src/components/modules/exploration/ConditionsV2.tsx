'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { day, FLOOD, HEAT_CAUTION, num, text, WARNING_TYPES, warningActive, WEATHER, type Rec } from '@/lib/exploration-rules';
import { clockText, PlaceMap } from '../destination/useDestination';
import { dayText, stampText, type Values } from '../projects/shared';
import { choices, HOME, useExploration } from './useExploration';

/* Exploration · Route Conditions (12-Exploration--conditions.html): today's check and the warnings of every route. */

const TONE: Record<string, Tone> = { Open: 'ok', Caution: 'at', Closed: 'cr' };
const WARNING: FormField[] = [{ name: 'type', label: 'Type', kind: 'select', options: WARNING_TYPES, required: true }, { name: 'message', label: 'Message', kind: 'textarea', required: true, wide: true }, { name: 'until', label: 'Until', kind: 'date' }];

export default function ConditionsV2() {
  const page = useExploration();
  const { data, today, save, sites, siteOf, head, checkToday, openToday, spot } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = openToday;
    const active = data.warnings.filter(w => warningActive(w, today));
    const mine = (s: Rec) => active.filter(w => w.siteId === s.id);
    const named = (list: Rec[]) => choices(list, w => `${text(w.id)} · ${text(w.siteName)}: ${text(w.type)}`);
    const short = (list: Rec[]) => choices(list, w => `${text(w.id)} · ${text(w.type)}`);
    const toShare = (list: Rec[]) => list.filter(w => !w.sharedId && siteOf(w.siteId)?.destId);
    const send = (action: string, idOf: (v: Values) => string, message?: string) => (_: Rec, v: Values = {}) => save('conditions', { ...v, action, id: idOf(v) }, message);
    const pick = (list: Rec[]): FormField => ({ name: 'warning', label: 'Warning', kind: 'select', options: short(list).all, required: true });
    const first = (list: Rec[]): Values => list.length === 1 ? { warning: short(list).all[0] } : {};
    const last = (s: Rec) => data.checks.filter(c => c.siteId === s.id).sort((a, b) => text(b.at).localeCompare(text(a.at)))[0];
    const shareable = toShare(active);
    return {
      title: 'Route Conditions', purpose: 'Exploration · is each route safe to walk today', crumb: 'Route Conditions', home: HOME, icon: 'sun', titleFirst: true, onRefresh: page.reload,
      idOf: s => text(s.id), detailRef: s => text(s.id), detailTitle: s => text(s.name), statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: s => [s.name, s.type, ...mine(s).map(w => w.message)].map(text).join(' '), listTitle: 'Routes', emptyText: 'No route yet. Add one on the Sites & Trails page.',
      columns: [
        { key: 'name', label: 'Route' }, { key: 'weather', label: 'Weather', value: s => text(checkToday(s.id)?.weather) || '—' }, { key: 'heat', label: 'Heat', value: s => { const c = checkToday(s.id); return c ? `${num(c.heat)} °C` : '—'; } },
        { key: 'flood', label: 'Flood risk', kind: 'status', value: s => text(checkToday(s.id)?.flood) || '—', tone: s => { const f = checkToday(s.id)?.flood; return f === 'High' ? 'cr' : f === 'Medium' ? 'at' : f ? 'ok' : 'nu'; } }, { key: 'warning', label: 'Warning', clamp: true, value: s => mine(s).map(w => `${text(w.type)}: ${text(w.message)}`).join('; ') || 'None' },
        { key: 'checked', label: 'Checked', value: s => { const c = checkToday(s.id); return c ? `Today ${clockText(c.at)}` : last(s) ? dayText(last(s)?.date) : 'Not yet'; } }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const count = (name: string) => list.filter(s => stage(s) === name).length;
        const checked = list.filter(s => checkToday(s.id));
        const heats = checked.map(s => num(checkToday(s.id)?.heat));
        const top = heats.length ? Math.max(...heats) : null;
        return [
          { label: 'Routes open', value: String(count('Open')), note: `of ${list.length}`, tone: 'ok', icon: 'check', tab: 'Open' },
          { label: 'Caution', value: String(count('Caution')), note: count('Caution') ? 'Read the warning first' : 'None', tone: count('Caution') ? 'at' : 'ok', icon: 'alert', tab: 'Caution' },
          { label: 'Closed', value: String(count('Closed')), note: count('Closed') ? 'No team may leave' : 'None', tone: count('Closed') ? 'cr' : 'ok', icon: 'lock', tab: 'Closed' },
          { label: 'Active warnings', value: String(active.length), note: `${active.filter(w => w.sharedId).length} shared with Destinations`, tone: active.length ? 'at' : 'ok', icon: 'bell' },
          { label: 'Checked today', value: list.length ? `${checked.length} of ${list.length}` : '—', note: checked.length < list.length ? `${list.length - checked.length} still to check` : 'All checked', tone: !list.length ? 'nu' : checked.length === list.length ? 'ok' : 'at', icon: 'cal' },
          { label: 'Max today', value: top === null ? '—' : `${top} °C`, note: top === null ? 'No check today' : top >= HEAT_CAUTION ? `Caution from ${HEAT_CAUTION} °C` : 'Below the caution limit', tone: top === null ? 'nu' : top >= HEAT_CAUTION ? 'at' : 'ok', icon: 'sun' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: (s: Rec) => stage(s) === label })), filters: [{ key: 'route', label: 'Route', value: s => text(s.name) }],
      views: [{ label: 'Map', render: (rows, open) => <PlaceMap help="Add a GPX track on the Sites & Trails page." points={rows.map(s => ({ id: text(s.id), site: spot(s.id), label: text(s.name), note: stage(s), tone: TONE[stage(s)], open: () => open(s) }))} /> }],
      flow: ['Issued', 'Shared with Destinations', 'Lifted'], flowStage: s => { const w = mine(s)[0]; return w ? w.sharedId ? 'Shared with Destinations' : 'Issued' : data.warnings.some(x => x.siteId === s.id) ? 'Lifted' : ''; },
      extraButtons: [{ label: 'Share with Destinations', icon: 'share', ...(shareable.length ? {} : { disabledReason: 'No open warning on a handed-over route is waiting to be shared.' }), form: { title: 'Share with Destinations', submit: 'Share warning', sections: [{ legend: 'Warning', fields: [{ name: 'warning', label: 'Warning', kind: 'select', options: named(shareable).all, required: true, wide: true }] }], hint: () => <p className="fnote">Destinations gets it as a warning on its site. Only Destinations can close the site for visitors.</p>, onSubmit: v => save('conditions', { action: 'share', id: named(shareable).id(v.warning) }) } }],
      createLabel: 'Issue warning', onCreate: () => undefined,
      form: { title: 'Issue warning', submit: 'Issue', flowNote: 'Issued → Shared with Destinations → Lifted', sections: [{ legend: 'Warning', fields: [{ name: 'route', label: 'Route', kind: 'select', options: data.sites.map(s => sites.label(s.id)), required: true }, ...WARNING, { name: 'share', label: 'Share with Destinations', kind: 'select', options: ['Yes', 'No'] }] }],
        hint: v => <p className="fnote">{v.type === 'Closure' ? 'A closure keeps the route closed until it is lifted, also after the Until day.' : 'Leaders of open missions on this route are told at once.'}{v.share === 'Yes' && !siteOf(sites.id(v.route))?.destId ? ' This route is not handed over to Destinations, so it cannot be shared.' : ''}</p>, onSubmit: v => save('conditions', { ...v, action: 'issue', siteId: sites.id(v.route) }) },
      actions: [
        { label: "Record today's check", tone: 'primary', ask: { title: "Today's check", submit: 'Save check', note: 'High flood risk or a storm closes the route for today.', fields: [{ name: 'weather', label: 'Weather', kind: 'select', options: WEATHER, required: true }, { name: 'heat', label: 'Temperature in the shade (°C)', kind: 'number', required: true }, { name: 'flood', label: 'Flood risk', kind: 'select', options: FLOOD, required: true }, { name: 'source', label: 'Source (for example NCM, or seen on site)', required: true }, { name: 'note', label: 'Note', kind: 'textarea' }] }, run: (s, v) => save('conditions', { ...v, action: 'check', siteId: s.id }) },
        { label: 'Lift warning', show: s => mine(s).some(w => head || w.type !== 'Closure'), ask: { title: 'Lift warning', submit: 'Lift warning', initial: s => first(mine(s)), fields: s => [pick(mine(s)), { name: 'reason', label: 'Why is it safe again?', kind: 'textarea', required: true }] }, run: send('lift', v => short(active).id(v.warning)) },
        { label: 'Share', show: s => toShare(mine(s)).length > 0, ask: { title: 'Share with Destinations', submit: 'Share', initial: s => first(toShare(mine(s))), fields: s => [pick(toShare(mine(s)))] }, run: send('share', v => short(active).id(v.warning)) },
        { label: 'Change warning', show: s => mine(s).length > 0, ask: { title: 'Change warning', submit: 'Save warning', initial: s => { const w = mine(s)[0]; return { warning: short([w]).all[0], type: text(w.type), message: text(w.message), until: day(w.until) }; }, fields: s => [pick(mine(s)), ...WARNING],
          onValue: (name, v) => { const w = name === 'warning' && active.find(x => x.id === short(active).id(v.warning)); return w ? { type: text(w.type), message: text(w.message), until: day(w.until) } : {} as Values; } }, run: send('update', v => short(active).id(v.warning), 'Warning saved') },
      ],
      ...page.extras<Rec>(),
      more: s => {
        const c = checkToday(s.id) || last(s);
        const list: [string, unknown][] = [
          ['Source', c ? `${text(c.source)} · ${text(c.by)} · ${stampText(c.at)}` : 'No check yet'], ['Note', c?.note], ['No-go rule', `Closed on high flood risk, a storm or a closure. Caution from ${HEAT_CAUTION} °C, with medium flood risk, heavy rain or any warning.`],
          ['Closed because', s.status === 'Closed' ? s.closedReason : ''], ['Destinations', s.destId ? data.closedThere.includes(text(s.destId)) ? 'Closed there' : 'Open there' : 'Not handed over'],
          ...data.warnings.filter(w => w.siteId === s.id).slice(-5).reverse().map((w): [string, unknown] => [`${text(w.id)} ${text(w.type)}`, `${text(w.message)} · ${warningActive(w, today) ? `active${w.until ? ` until ${dayText(w.until)}` : ''}` : w.status === 'Lifted' ? `lifted ${dayText(w.liftedAt)}` : `ended ${dayText(w.until)}`}${w.sharedId ? ' · shared' : ''}`]),
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, save, sites, siteOf, head, checkToday, openToday, spot]);

  const rows = useMemo(() => { const order = ['Closed', 'Caution', 'Open']; return [...data.sites].sort((a, b) => order.indexOf(openToday(a)) - order.indexOf(openToday(b)) || text(a.name).localeCompare(text(b.name))); }, [data.sites, openToday]);
  return <ProtoV2 label="Route conditions"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
