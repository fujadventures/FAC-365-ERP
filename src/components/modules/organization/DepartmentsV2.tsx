'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { num, text, type Rec } from '@/lib/org-rules';
import { Window } from '../events/useEvents';
import { CardsView, goto, money, plural, sum } from '../projects/shared';
import { facts, HOME, listOf, useOrganization } from './useOrganization';

/* Organization · Department Status (01-Organization--department-status.html). Every number comes from the department's own records. */

const TONE: Record<string, Tone> = { 'On track': 'ok', Watch: 'at', 'At risk': 'cr' };
const KPI_TONE = (status: string): Tone => /on target/i.test(status) ? 'ok' : /near/i.test(status) ? 'at' : /off/i.test(status) ? 'cr' : 'nu';
const used = (d: Rec) => d.budgetUsed === null || d.budgetUsed === undefined ? '—' : String(Math.round(num(d.budgetUsed) * 100));
const onTarget = (d: Rec) => num(d.kpis) ? `${num(d.onTarget)} / ${num(d.kpis)}` : '—';

export default function DepartmentsV2() {
  const page = useOrganization('departments');
  const [compare, setCompare] = useState(false);
  const [kpis, setKpis] = useState<Rec | null>(null);
  const { data, settings } = page;
  const rows = useMemo(() => listOf(data.rows), [data]);
  const last = data.lastMonth as { month: string; rows: Rec[] } | null | undefined;

  const config = useMemo<PageConfig<Rec>>(() => {
    const at = (label: string) => (d: Rec) => d.status === label;
    return {
      title: 'Department Status', purpose: 'Organization · the health of every department on one screen: money, KPIs, waiting approvals, late requests and risks', crumb: 'Department Status', home: HOME, icon: 'grid', titleFirst: true, onRefresh: page.reload,
      idOf: d => text(d.id), detailRef: () => 'Department', detailTitle: d => text(d.name), statusOf: d => text(d.status), statusTone: TONE, dateOf: () => undefined, searchText: d => `${text(d.name)} ${text(d.head)}`, listTitle: 'Departments',
      note: `Status is worked out from the numbers, not typed: at risk when over budget or under half the KPIs on target; watch when budget is above ${settings.watchAt}% or requests are late.`,
      columns: [
        { key: 'name', label: 'Department' }, { key: 'head', label: 'Head', kind: 'person', value: d => text(d.head) || '—' }, { key: 'budgetUsed', label: 'Budget used', kind: 'progress', value: used }, { key: 'onTarget', label: 'KPIs on target', value: onTarget },
        { key: 'waiting', label: 'Approvals waiting', kind: 'num', value: d => String(num(d.waiting)) }, { key: 'late', label: 'Requests late', kind: 'num', value: d => String(num(d.late)) }, { key: 'risks', label: 'Open risks', kind: 'num', value: d => String(num(d.risks)) }, { key: 'status', label: 'Status', kind: 'status', value: d => text(d.status) },
      ],
      kpis: list => {
        const count = (label: string) => list.filter(at(label));
        const total = sum(list, d => num(d.kpis));
        const good = sum(list, d => num(d.onTarget));
        const late = sum(list, d => num(d.late));
        const risk = count('At risk');
        return [
          { label: 'Departments', value: String(list.length), note: 'With their own numbers', tone: 'ok', icon: 'grid' }, { label: 'On track', value: String(count('On track').length), note: `of ${list.length}`, tone: 'ok', icon: 'check', tab: 'On track' },
          { label: 'Watch', value: String(count('Watch').length), note: count('Watch').map(d => text(d.name)).join(', ') || 'None', tone: count('Watch').length ? 'at' : 'ok', icon: 'eye', tab: 'Watch' }, { label: 'At risk', value: String(risk.length), note: risk.map(d => text(d.name)).join(', ') || 'None', tone: risk.length ? 'cr' : 'ok', icon: 'alert', tab: 'At risk' },
          { label: 'KPIs on target', value: total ? `${Math.round(good / total * 100)}%` : '—', note: total ? `${good} of ${total} with a reading` : 'No reading yet', tone: !total ? 'nu' : good / total >= 0.75 ? 'ok' : 'at', icon: 'chart' }, { label: 'Late requests', value: String(late), note: late ? 'Past the due date' : 'None', tone: late ? 'at' : 'ok', icon: 'clock' },
        ];
      },
      tabs: ['On track', 'Watch', 'At risk'].map(label => ({ label, match: at(label) })), filters: [{ key: 'head', label: 'Head', value: d => text(d.head) }], viewOrder: ['Cards', 'Table'],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={d => ({ id: text(d.id), title: text(d.name), ref: text(d.head) || 'No head set', status: text(d.status), tone: TONE[text(d.status)], ...(used(d) === '—' ? {} : { progress: Number(used(d)) }), lines: [['Budget', num(d.budget) ? money(num(d.budget)) : 'No budget'], ['KPIs on target', onTarget(d)], ['Approvals waiting', String(num(d.waiting))], ['Requests late', String(num(d.late))], ['Open risks', String(num(d.risks))]] })} /> }],
      extraButtons: [{ label: 'Compare with last month', icon: 'chart', disabledReason: last ? undefined : 'The first month is kept at the end of this month. You can compare after that.', run: () => setCompare(true) }],
      actions: [{ label: 'Open its KPIs', run: d => setKpis(d) }, { label: 'Open department', tone: 'primary', run: d => goto(text(d.href)) }],
      ...page.extras<Rec>('departments'),
      more: d => facts([
        ['Why', listOf(d.why).map(text).join(', ')], ['Budget', num(d.budget) ? `${money(num(d.budget))} · committed ${money(num(d.committed))} · spent ${money(num(d.spent))}` : 'No active budget this year'],
        ['KPI detail', num(d.kpisTotal) ? `${plural(num(d.kpisTotal), 'KPI')} · ${num(d.kpis)} with a target and a reading` : 'No KPI in the strategy scorecard'], ...listOf(d.kpiList).filter(k => /off|near/i.test(text(k.status))).slice(0, 8).map((k): [string, unknown] => [text(k.name), `${text(k.status)} · ${text(k.actual)} of ${text(k.target)} ${text(k.unit)}`]),
      ]),
    };
  }, [page, settings, last]);

  const before = (name: unknown) => last?.rows.find(row => row.name === name);
  const list = listOf(kpis?.kpiList);
  return (
    <ProtoV2 label="Department status">
      <PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />
      {compare && last ? <Window title={`Now and ${new Date(`${last.month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`} wide onClose={() => setCompare(false)}>
        <div className="tw"><table className="t"><thead><tr>{['Department', 'Status then', 'Status now', 'Budget used', 'KPIs on target', 'Requests late'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{rows.map(d => {
          const old = before(d.name);
          const pair = (of: (row: Rec) => string) => old ? `${of(old)} → ${of(d)}` : of(d);
          return <tr key={text(d.id)}><td>{text(d.name)}</td><td>{old ? <span className={`pill ${TONE[text(old.status)] || 'nu'}`}>{text(old.status)}</span> : '—'}</td><td><span className={`pill ${TONE[text(d.status)]}`}>{text(d.status)}</span></td><td>{pair(row => used(row) === '—' ? '—' : `${used(row)}%`)}</td><td>{pair(onTarget)}</td><td>{pair(row => String(num(row.late)))}</td></tr>;
        })}</tbody></table></div>
      </Window> : null}
      {kpis ? <Window title={`KPIs · ${text(kpis.name)}`} wide onClose={() => setKpis(null)}>
        {list.length ? <div className="tw"><table className="t"><thead><tr>{['KPI', 'Actual', 'Target', 'Status'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{list.map(k => <tr key={text(k.id)}><td>{text(k.name)}</td><td>{text(k.actual) || '—'}</td><td>{[text(k.target) || '—', text(k.unit)].filter(Boolean).join(' ')}</td><td><span className={`pill ${KPI_TONE(text(k.status))}`}>{text(k.status)}</span></td></tr>)}</tbody></table></div> : <p className="muted">Strategy has no KPI for this department yet.</p>}
      </Window> : null}
    </ProtoV2>
  );
}
