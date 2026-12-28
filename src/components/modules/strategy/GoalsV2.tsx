'use client';

import { useMemo, useState } from 'react';
import Icon from '@/components/proto-v2/icons';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { peopleLinked } from '@/lib/strategy-reports';
import { canServe, childrenOf, day, GOAL_FLOW, goalLinked, goalLive, goalStage, LEVELS, NOT_MEASURED, num, OPEN, PILLARS, RUNNING, text, WAITING, type Rec } from '@/lib/strategy-rules';
import { labelsOf } from '../marketing/useMarketing';
import { Bars, dayText, Panel, plural, stampText, type Values } from '../projects/shared';
import { StrategyMap } from './StrategyMap';
import { facts, HOME, share, useStrategy } from './useStrategy';

/* Strategy · Goals & Alignment (13-Strategy--goals.html). */

const TONE: Record<string, Tone> = { Draft: 'nu', [WAITING]: 'at', Returned: 'at', Rejected: 'cr', [NOT_MEASURED]: 'nu', 'On track': 'ok', 'At risk': 'at', Behind: 'cr', Achieved: 'ok', Closed: 'nu' };
const PEOPLE_TARGET = 0.9;

export default function GoalsV2() {
  const page = useStrategy();
  const { data, today, save, staff, progress, people, person } = page;
  const [shut, setShut] = useState<string[]>([]);
  const rows = data.goals;

  const config = useMemo<PageConfig<Rec>>(() => {
    const done = (g: Rec) => progress.get(text(g.id)) ?? null;
    const stage = (g: Rec) => goalStage(g, done(g), today);
    const pct = (g: Rec) => done(g) === null ? '—' : String(done(g));
    const kpisOf = (g: Rec) => data.kpis.filter(k => k.goalId === g.id && k.status !== 'retired');
    const initiativesOf = (g: Rec) => data.initiatives.filter(i => i.goalId === g.id && [...RUNNING, 'Completed'].includes(text(i.status)));
    const waiting = (g: Rec) => g.status === WAITING ? g : page.changeOf(g.id);
    const loose = (g: Rec) => g.status !== 'Closed' && g.status !== 'Rejected' && !goalLinked(g, rows);
    const parents = labelsOf(rows.filter(goalLive), g => `${text(g.id)} · ${text(g.title)}`);
    const parentsFor = (level: string) => rows.filter(g => canServe(level, g)).map(g => parents.label(g.id));
    const upText = (g: Rec) => g.level === 'Strategic' ? 'The vision' : page.goalName(g.parentId) || 'No link yet';
    const body = (v: Values, action: string, extra: Rec = {}) => ({ ...v, action, parentId: v.level === 'Strategic' ? '' : parents.id(v.parentId), ...extra });
    const fields: FormField[] = [
      { name: 'title', label: 'Title', required: true, wide: true }, { name: 'level', label: 'Level', kind: 'select', options: LEVELS, required: true }, { name: 'pillar', label: 'Pillar', kind: 'select', options: PILLARS, required: true },
      { name: 'parentId', label: 'Serves (parent goal)', kind: 'select', wide: true, optionsOf: v => parentsFor(v.level) }, { name: 'owner', label: 'Owner', kind: 'select', options: people, required: true }, { name: 'startDate', label: 'Start', kind: 'date', required: true }, { name: 'endDate', label: 'End', kind: 'date', required: true },
      { name: 'measures', label: 'How we will know (KPIs)', kind: 'textarea', wide: true }, { name: 'description', label: 'Description', kind: 'textarea', wide: true },
    ];
    const vision = text(data.vision.vision);
    const visionForm = {
      title: 'Vision and mission', submit: 'Save', sections: [{ legend: 'Vision', fields: [{ name: 'vision', label: 'Vision', kind: 'textarea', required: true, wide: true }, { name: 'mission', label: 'Mission', kind: 'textarea', wide: true }, { name: 'values', label: 'Values', kind: 'textarea', wide: true }] as FormField[] }],
      onSubmit: (v: Values) => save('goals', { ...v, action: 'vision' }, 'Vision saved'),
    };
    const tree = (list: Rec[], open: (row: Rec) => void) => {
      const shown = new Set(list.map(g => g.id));
      const hasShown = (g: Rec): boolean => shown.has(g.id) || childrenOf(g.id, rows).some(hasShown);
      const lines: { goal: Rec; depth: number; kids: number }[] = [];
      const walk = (g: Rec, depth: number) => {
        const kids = childrenOf(g.id, rows).filter(hasShown);
        lines.push({ goal: g, depth, kids: kids.length });
        if (!shut.includes(text(g.id)) && depth < 5) kids.forEach(kid => walk(kid, depth + 1));
      };
      const roots = rows.filter(g => (g.level === 'Strategic' || !rows.some(up => up.id === g.parentId)) && hasShown(g));
      roots.sort((a, b) => LEVELS.indexOf(text(a.level)) - LEVELS.indexOf(text(b.level)) || text(a.id).localeCompare(text(b.id))).forEach(g => walk(g, 0));
      return (
        <div className="tw"><table className="t">
          <thead><tr>{['Goal', 'Code', 'Level', 'Owner', 'KPIs', 'Progress', 'Status'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>
            <tr><td colSpan={7}><b>Vision</b><br /><span className="muted">{vision || 'Not written yet.'}</span></td></tr>
            {lines.map(({ goal, depth, kids }) => {
              const id = text(goal.id);
              const closed = shut.includes(id);
              return (
                <tr key={id} onClick={() => open(goal)}>
                  <td><div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingInlineStart: depth * 24 }}>
                    {kids ? <button type="button" className="rbtn" aria-label={`${closed ? 'Show' : 'Hide'} the goals under ${id}`} aria-expanded={!closed} onClick={e => { e.stopPropagation(); setShut(now => closed ? now.filter(x => x !== id) : [...now, id]); }}><Icon name={closed ? 'right' : 'down'} size={15} /></button> : <span style={{ width: 30, flex: 'none' }} />}
                    <button type="button" className="pv-lab" onClick={e => { e.stopPropagation(); open(goal); }}><b style={{ whiteSpace: 'normal' }}>{text(goal.title)}</b></button>
                  </div></td>
                  <td className="ref">{id}</td><td>{text(goal.level)}</td><td>{person(goal.owner)}</td><td>{kpisOf(goal).length}</td>
                  <td>{done(goal) === null ? '—' : <><span className="pgb"><i style={{ width: `${done(goal)}%` }} /></span><span className="pgv">{done(goal)}%</span></>}</td>
                  <td><span className={`pill ${TONE[stage(goal)] || 'nu'}`}>{stage(goal)}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      );
    };
    return {
      title: 'Goals & Alignment', purpose: 'Strategy · strategic, department and people goals in one tree, so every goal shows what it serves and what serves it', crumb: 'Goals & Alignment', home: HOME, icon: 'target', titleFirst: true, onRefresh: page.reload,
      idOf: g => text(g.id), detailTitle: g => text(g.title), statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: g => [g.title, g.id, g.owner, g.pillar, g.ownerDept].map(text).join(' '), listTitle: 'Goals', emptyText: staff ? 'No goal yet. Start with the strategic goals, then the department goals that serve them.' : 'No goal is yours yet.',
      columns: [
        { key: 'title', label: 'Goal', clamp: true }, { key: 'id', label: 'Code', kind: 'ref' }, { key: 'level', label: 'Level' }, { key: 'pillar', label: 'Pillar' }, { key: 'owner', label: 'Owner', kind: 'person', value: g => person(g.owner) },
        { key: 'kpis', label: 'KPIs', kind: 'num', value: g => String(kpisOf(g).length) }, { key: 'progress', label: 'Progress', kind: 'progress', value: pct }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const live = list.filter(goalLive);
        const on = live.filter(g => ['On track', 'Achieved'].includes(stage(g))).length;
        const behind = live.filter(g => stage(g) === 'Behind').length;
        const risk = live.filter(g => stage(g) === 'At risk').length;
        const free = list.filter(loose).length;
        const strategic = live.filter(g => g.level === 'Strategic');
        const ends = strategic.map(g => day(g.endDate).slice(0, 4)).sort();
        const starts = strategic.map(g => day(g.startDate).slice(0, 4)).sort();
        const cover = peopleLinked(rows, data.officers);
        const all = cover.linked.length + cover.missing.length;
        return [
          { label: 'Strategic goals', value: String(strategic.length), note: strategic.length ? `${starts[0]}–${ends[ends.length - 1]}` : 'None approved yet', tone: 'in', icon: 'target', tab: 'Strategic' },
          { label: 'Department goals', value: String(live.filter(g => g.level === 'Department').length), note: plural(new Set(live.filter(g => g.level === 'Department').map(g => g.ownerDept)).size, 'department'), tone: 'in', icon: 'org', tab: 'Department' },
          { label: 'People goals linked', value: staff ? share(cover.linked.length, all) : '—', note: staff ? `Target ${PEOPLE_TARGET * 100}%` : 'Shown to Strategy', tone: !staff || !all ? 'nu' : cover.linked.length / all >= PEOPLE_TARGET ? 'ok' : 'at', icon: 'users', tab: 'Individual' },
          { label: 'On track', value: String(on), note: `Of ${plural(live.length, 'active goal')}`, tone: on ? 'ok' : 'nu', icon: 'check' },
          { label: 'At risk or behind', value: String(risk + behind), note: behind ? `${behind} behind` : risk ? 'None behind' : 'None', tone: behind ? 'cr' : risk ? 'at' : 'ok', icon: 'alert', tab: behind ? 'Behind' : 'At risk' },
          { label: 'Goals with no link', value: String(free), note: free ? 'Not serving any strategic goal' : 'Every goal is linked', tone: free ? 'cr' : 'ok', icon: 'share', tab: 'No link' },
        ];
      },
      tabs: [...LEVELS.map(level => ({ label: level, match: (g: Rec) => g.level === level })), ...['At risk', 'Behind'].map(label => ({ label, match: (g: Rec) => stage(g) === label })), { label: 'Waiting', match: g => !!waiting(g) }, { label: 'No link', match: loose }],
      filters: [{ key: 'pillar', label: 'Pillar', value: g => text(g.pillar) }, { key: 'owner', label: 'Owner', value: g => person(g.owner) }, { key: 'dept', label: 'Department', value: g => text(g.ownerDept) || 'None' }],
      firstView: 'Tree', viewOrder: ['Tree', 'Strategy map', 'Table'], views: [
        { label: 'Tree', render: tree },
        { label: 'Strategy map', always: true, render: (list, open) => <StrategyMap goals={rows} rows={list} open={open} staff={staff} tone={TONE} face={g => ({ stage: stage(g), done: done(g), kpis: kpisOf(g).length })} save={(change, message) => save('goals', change, message)} /> },
      ], panelColumns: 1,
      panels: list => {
        const items = PILLARS.map(label => { const values = list.filter(g => g.pillar === label && goalLive(g)).map(done).filter((value): value is number => value !== null); return { label, value: values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null }; });
        return <Panel title="Pillars · progress to 2030" sub="Average of the goals under each pillar" icon="layers" empty={!items.some(item => item.value !== null) && 'No goal is measured yet. Link KPIs or initiatives to the goals to see progress here.'}>
          <Bars items={items.map(item => ({ label: item.label, share: (item.value ?? 0) / 100, text: item.value === null ? '—' : `${item.value}%`, tone: item.value === null ? 'nu' : 'in' }))} />
        </Panel>;
      },
      flow: g => GOAL_FLOW.filter(step => step === 'Draft' || step === 'Active' || step === 'Achieved' || !Array.isArray(g.chain) || (g.chain as string[]).includes(step)),
      flowStage: g => g.status === WAITING ? text(g.waitingFor) : goalLive(g) ? text(g.status) : 'Draft',
      extraButtons: [
        { label: 'Alignment map', icon: 'org', view: 'Tree', tab: 'All' }, { label: 'Goals with no link', icon: 'share', tab: 'No link' },
        ...(staff ? [{ label: vision ? 'Edit vision' : 'Write vision', icon: 'edit' as const, form: visionForm, preset: { vision, mission: text(data.vision.mission), values: text(data.vision.values) } }] : []),
      ],
      ...(staff ? {
        createLabel: 'New goal', onCreate: () => undefined,
        form: {
          title: 'New goal', submit: 'Send for review', flowNote: 'Draft → Strategy review → General Manager → Active → Achieved', sections: [{ legend: 'Goal', fields }], onValue: (name: string) => name === 'level' ? { parentId: '' } : {} as Values,
          hint: (v: Values) => <p className="fnote">{v.level === 'Strategic' ? 'A strategic goal serves the vision directly.' : v.level && !parentsFor(v.level).length ? `There is no approved goal for a ${v.level.toLowerCase()} goal to serve yet. Save it as a draft for now.` : 'Every goal needs a parent goal and at least one way to measure it before it can be sent.'}</p>,
          onSubmit: (v: Values) => save('goals', body(v, 'create'), 'Goal sent'), onDraft: (v: Values) => save('goals', body(v, 'create', { draft: true }), 'Draft saved'),
        },
      } : {}),
      edit: { title: 'Edit goal', submit: 'Save changes', values: g => ({ title: text(g.title), level: text(g.level), pillar: text(g.pillar), parentId: parents.label(g.parentId), owner: person(g.owner), startDate: day(g.startDate), endDate: day(g.endDate), measures: text(g.measures), description: text(g.description) }), onSave: (g, v) => save('goals', body(v, 'update', { id: g.id, draft: OPEN.includes(text(g.status)) }), 'Goal saved') },
      canEdit: g => staff && (OPEN.includes(text(g.status)) || g.status === 'Active') && !page.changeOf(g.id),
      onDelete: g => save('goals', { action: 'delete', id: g.id }, 'Goal deleted'), canDelete: g => !staff ? false : OPEN.includes(text(g.status)) || 'An approved goal stays on record. Close it instead.',
      actions: [
        ...page.approvals<Rec>('goals', waiting),
        { label: 'Send for review', tone: 'primary', show: g => staff && OPEN.includes(text(g.status)), run: g => save('goals', { action: 'send', id: g.id }, 'Goal sent') },
        { label: 'Link to goal', show: g => staff && g.level !== 'Strategic' && (OPEN.includes(text(g.status)) || g.status === 'Active') && !waiting(g), ask: { title: 'Link to goal', submit: 'Save link', note: 'For a goal in force, the new link starts after approval.', initial: g => ({ parentId: parents.label(g.parentId) }), fields: g => [{ name: 'parentId', label: 'Serves (parent goal)', kind: 'select', options: parentsFor(text(g.level)).filter(label => parents.id(label) !== g.id), required: true, wide: true }] }, run: (g, v = {}) => save('goals', { action: 'link', id: g.id, parentId: parents.id(v.parentId) }, 'Link saved') },
        { label: 'Add KPI', show: g => staff && g.status === 'Active', ask: { title: 'Add KPI', submit: 'Link KPI', note: 'Choose a KPI from the scorecard. A new one is added in KPIs & Scorecard.', fields: [{ name: 'kpi', label: 'KPI', kind: 'select', options: page.kpis.all, required: true, wide: true }] }, run: (g, v = {}) => save('scorecard', { action: 'link', id: page.kpis.id(v.kpi), goalId: g.id }, 'KPI linked') },
        { label: 'Mark achieved', show: g => staff && g.status === 'Active' && num(done(g)) >= 100, ask: { title: 'Mark achieved', submit: 'Mark achieved', fields: [{ name: 'reason', label: 'What was reached', kind: 'textarea', required: true }] }, run: (g, v) => save('goals', { ...v, action: 'achieve', id: g.id }, 'Goal achieved') },
        { label: 'Close', tone: 'danger', show: g => staff && g.status === 'Active', ask: { title: 'Close goal', submit: 'Close goal', note: 'The goal stays on record but no longer counts.', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: (g, v) => save('goals', { ...v, action: 'close', id: g.id }, 'Goal closed') },
      ],
      ...page.extras<Rec>(),
      more: g => {
        const below = childrenOf(g.id, rows).filter(item => item.status !== 'Closed');
        const change = page.changeOf(g.id);
        return facts([
          ['Links up to', upText(g)], ['Links down to', `${plural(below.length, 'goal')} · ${plural(initiativesOf(g).length, 'initiative')}`], ['Period', `${dayText(g.startDate)} to ${dayText(g.endDate)}`], ['Department', g.ownerDept], ['How we will know', g.measures], ['Description', g.description],
          ...kpisOf(g).map((k): [string, unknown] => ['KPI', `${text(k.name)} · ${page.faces.get(text(k.id))?.status}`]), ...initiativesOf(g).map((i): [string, unknown] => ['Initiative', `${text(i.id)} ${text(i.name)} · ${num(i.done)}%`]),
          ['People goal score', g.level === 'Individual' ? 'Scored in HR Performance' : ''], ['Waits for', page.waitsFor(waiting(g))], ['Change asked', change?.words], ['Returned because', OPEN.includes(text(g.status)) ? g.returnReason : ''], ...page.trail(g.id), ['Finished', g.finishedAt ? `${stampText(g.finishedAt)} · ${text(g.finishReason)}` : ''],
        ]);
      },
    };
  }, [page, data, rows, today, save, staff, progress, people, person, shut]);

  return <ProtoV2 label="Goals and alignment"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
