'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { projectHealth, projectMetrics } from '@/lib/project-health';
import { downloadReportTable } from '@/lib/report-export';
import type { ProjectTask } from '@/types';
import { CHANGE_FIELDS, changeBody, isLocked } from './ChangesV2';
import { Bars, CardsView, CLOSED, dayText, Facts, HOME, iso, money, Panel, plural, short, sum, todayIso, useProjects, type Prj, type Rec, type Values } from './shared';

/*
 * Projects · Budget & Cost (06-Projects--budget.html), over /api/projects/costs.
 * These are the project's control figures; Finance owns the real LPOs and payments.
 */

interface Line {
  id: string; projectId: string; description: string; category: string; budget: number; committed: number; paid: number; retentionHeld: number; retentionPct: number;
  retentionReleased: number; vatPct: number; supplier: string; poRef: string; invoiceRef: string; createdAt: string; date?: string; enteredBy: string;
}
interface Data { costs: Line[]; projects: Prj[]; tasks: ProjectTask[] }
const EMPTY: Data = { costs: [], projects: [], tasks: [] };
const load = () => apiJson<Data>('/api/projects/costs');
const ownList = (data: Data) => data.projects;

const TONE: Record<string, Tone> = { 'On track': 'ok', 'Near limit': 'at', 'Over budget': 'cr', Closed: 'nu' };
const CATEGORIES = ['Contractor', 'Materials', 'Consultancy', 'Software', 'Permits', 'Labour'];
/** What the line will cost at least: the LPO, or what is paid when it is more. */
const taken = (l: Line) => Math.max(l.committed, l.paid);
const stage = (l: Line) => taken(l) > l.budget ? 'Over budget' : l.committed > 0 && l.paid >= l.committed && !l.retentionHeld ? 'Closed' : l.budget && taken(l) >= l.budget * 0.9 ? 'Near limit' : 'On track';
const used = (l: Line) => l.budget ? Math.round(taken(l) / l.budget * 100) : 0;
const budgetOf = (p: Prj) => Number(p.approvedBudget ?? p.budgetBaseline ?? p.estimatedBudget ?? p.budget ?? 0) || 0;

export default function BudgetV2() {
  const page = useProjects(load, EMPTY, ownList);
  const { data, projects, projectLabel, openLabels, projectId, save, staff, runs } = page;
  const today = todayIso();

  const config = useMemo<PageConfig<Line>>(() => {
    const active = projects.filter(p => !CLOSED.includes(p.status));
    const evm = new Map(active.map(p => [p.id, projectMetrics(p, data.tasks, data.costs, today)]));
    const projectOf = (l: Line) => projects.find(p => p.id === l.projectId);
    const mayRun = (l: Line) => staff && runs(l.projectId) && !CLOSED.includes(projectOf(l)?.status || '');
    const mine = staff ? openLabels.filter(label => runs(projectId(label))) : [];
    const lineLabel = (l: Line) => `${l.description} · ${projectLabel(l.projectId)}`;
    const certified = data.costs.filter(l => l.paid > 0);
    const fields = (v: Values): Rec => ({ description: v.description, category: v.category, budget: v.budget, supplier: v.supplier, retentionPct: v.retentionPct, vatPct: v.vatPct, files: v.files });
    const form: FormField[] = [
      { name: 'project', label: 'Project', kind: 'select', options: mine, required: true }, { name: 'description', label: 'Description', required: true, wide: true },
      { name: 'category', label: 'Category', kind: 'select', options: CATEGORIES, required: true }, { name: 'budget', label: 'Budget (AED)', kind: 'money', required: true },
      { name: 'supplier', label: 'Supplier' }, { name: 'retentionPct', label: 'Retention %', kind: 'select', options: ['0', '5', '10'] }, { name: 'vatPct', label: 'VAT %', kind: 'select', options: ['5', '0'] },
      { name: 'files', label: 'Quotation', kind: 'file', wide: true },
    ];
    const certificate = async (l: Line) => {
      const vat = l.paid * (Number(l.vatPct) || 0) / 100;
      try {
        await downloadReportTable({
          title: `Payment certificate ${l.poRef || l.description}`, subtitle: `${l.description} · ${projectLabel(l.projectId)}`, orientation: 'portrait', headers: ['Item', 'AED'], aligns: ['left', 'right'],
          meta: [{ label: 'Contractor', value: l.supplier || '—' }, { label: 'LPO', value: l.poRef || '—' }, { label: 'Invoices', value: l.invoiceRef || '—' }, { label: 'Date', value: dayText(today) }],
          rows: [['LPO value', money(l.committed)], ['Work certified to date', money(l.paid)], [`Less retention (${Number(l.retentionPct) || 0}%)`, money(l.retentionHeld)], ['Net certified', money(l.paid - l.retentionHeld)],
            [`VAT (${Number(l.vatPct) || 0}%)`, money(vat)], ['Balance on the LPO', money(l.committed - l.paid)]],
          signatures: ['Project manager', 'Department manager', 'Finance'],
        }, 'pdf', 'Projects');
        return { message: 'Payment certificate downloaded' };
      } catch { return { error: 'The certificate could not be created. Please try again.' }; }
    };
    const toFinance = () => void downloadReportTable({
      title: 'Project costs for Finance', subtitle: `Cost lines on ${dayText(today)}`, headers: ['Project', 'Cost line', 'Category', 'Supplier', 'LPO', 'Invoices', 'Budget', 'Committed', 'Paid', 'Retention held', 'VAT %', 'Status'],
      rows: data.costs.map(l => [projectLabel(l.projectId), l.description, l.category, l.supplier || '', l.poRef || '', l.invoiceRef || '', l.budget, l.committed, l.paid, l.retentionHeld, Number(l.vatPct) || 0, stage(l)]),
    }, 'xlsx', 'Projects');

    return {
      title: 'Budget & Cost',
      purpose: 'Projects · budget, LPOs, payments and retention per cost line, with earned value so overspend shows early',
      crumb: 'Budget & Cost', home: HOME, icon: 'wallet', titleFirst: true,
      idOf: l => l.id, detailRef: l => l.poRef || projectLabel(l.projectId), detailTitle: l => l.description, statusOf: stage, statusTone: TONE, dateOf: l => iso(l.createdAt || l.date),
      searchText: l => [l.description, projectLabel(l.projectId), l.category, l.supplier, l.poRef, l.invoiceRef, stage(l)].join(' '),
      listTitle: 'Cost lines', emptyText: 'No cost lines yet. Add the first one with Add cost line.', onRefresh: page.reload,
      columns: [
        { key: 'description', label: 'Cost line' }, { key: 'projectId', label: 'Project', value: l => projectLabel(l.projectId) }, { key: 'budget', label: 'Budget', kind: 'money' },
        { key: 'committed', label: 'Committed (LPO)', kind: 'money' }, { key: 'paid', label: 'Paid', kind: 'money' }, { key: 'used', label: 'Used', kind: 'progress', value: l => `${used(l)}%` }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const funded = active.filter(p => isLocked(p) || Number(p.approvedBudget) > 0);
        const budget = sum(funded, budgetOf);
        const paid = sum(list, l => l.paid);
        const planned = sum(list, l => l.budget);
        const over = list.filter(l => stage(l) === 'Over budget');
        const forecast = sum([...evm.values()].filter(m => m.ac > 0), m => Math.max(0, m.eac - m.bac));
        const held = sum(list, l => l.retentionHeld);
        return [
          { label: 'Approved budget', value: funded.length ? short(budget) : '—', note: funded.length ? plural(funded.length, 'project') : 'No approved project yet', tone: 'in', icon: 'wallet' },
          { label: 'Committed', value: list.length ? short(sum(list, l => l.committed)) : '—', note: 'Open LPOs and contracts', tone: 'at', icon: 'clip' },
          { label: 'Paid', value: list.length ? short(paid) : '—', note: planned ? `${Math.round(paid / planned * 100)}% of budget` : 'Nothing paid', tone: 'ok', icon: 'coins' },
          { label: 'Retention held', value: held ? short(held) : '—', note: 'Released at handover', tone: 'nu', icon: 'lock' },
          { label: 'Over budget lines', value: String(over.length), note: over.length ? `${short(sum(over, l => taken(l) - l.budget))} over` : 'All within budget', tone: over.length ? 'cr' : 'ok', icon: 'alert', tab: 'Over budget' },
          { label: 'Forecast overspend', value: forecast ? short(forecast) : '—', note: forecast ? 'At the present cost rate' : 'None forecast', tone: forecast ? 'cr' : 'ok', icon: 'chart' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: l => stage(l) === label })),
      filters: [{ key: 'project', label: 'Project', value: l => projectLabel(l.projectId) }, { key: 'category', label: 'Category', value: l => l.category }],
      panels: () => {
        const plans = active.map(p => ({ p, m: evm.get(p.id)! })).filter(({ p, m }) => m.bac > 0 && !['In approval'].includes(projectHealth(p, m, 10, today)));
        const running = plans.filter(({ m }) => m.ac > 0).sort((a, b) => b.m.bac - a.m.bac);
        const top = running[0];
        const most = Math.max(1, ...plans.map(({ m }) => Math.max(m.eac, m.bac)));
        return <>
          <Panel title="Budget vs forecast at finish" sub="Forecast by project, against its approved budget" icon="chart" empty={!plans.length && 'Appears when an approved project has a budget.'}>
            <Bars items={plans.sort((a, b) => b.m.bac - a.m.bac).slice(0, 6).map(({ p, m }) => { const at = m.ac > 0 ? m.eac : m.bac; return { key: p.id, label: p.name, share: at / most, text: `${short(at)} of ${short(m.bac)}`, tone: at > m.bac * 1.05 ? 'cr' : at > m.bac ? 'at' : 'ok' }; })} />
          </Panel>
          <Panel title={`Earned value${top ? ` · ${top.p.name}` : ''}`} sub="How money and work compare" icon="coins" empty={!top && 'Appears when the first payment is recorded on a running project.'}>
            {top ? <Facts items={[
              ['Planned value (PV)', money(top.m.pv)], ['Earned value (EV)', money(top.m.ev)], ['Actual cost (AC)', money(top.m.ac)],
              ['Cost health (CPI)', `${top.m.cpi.toFixed(2)} · AED ${top.m.cpi.toFixed(2)} of work per AED 1`], ['Time health (SPI)', top.m.spi.toFixed(2)],
              ['Forecast at finish (EAC)', `${money(top.m.eac)}${top.m.eac > top.m.bac ? ` · ${short(top.m.eac - top.m.bac)} over` : ''}`],
            ]} /> : null}
          </Panel>
        </>;
      },
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={l => ({ id: l.id, title: l.description, ref: projectLabel(l.projectId), status: stage(l), tone: TONE[stage(l)], progress: Math.min(100, used(l)),
        lines: [['Budget', money(l.budget)], ['Committed', money(l.committed)], ['Paid', money(l.paid)], ['Supplier', l.supplier || '—']] })} /> }],
      flow: ['Draft', 'LPO issued', 'Invoice', 'Paid'],
      flowStage: l => l.committed > 0 && l.paid >= l.committed ? 'Paid' : l.paid > 0 ? 'Invoice' : l.committed > 0 ? 'LPO issued' : 'Draft',
      ...(staff ? { createLabel: 'Add cost line', onCreate: () => undefined } : {}),
      extraButtons: [
        { label: 'Contractor payment certificate', icon: 'receipt', disabledReason: certified.length ? undefined : 'No invoice has been recorded yet.', form: {
          title: 'Contractor payment certificate', submit: 'Download certificate', sections: [{ legend: 'Certificate', fields: [{ name: 'line', label: 'Cost line', kind: 'select', required: true, wide: true, options: certified.map(lineLabel) }] }],
          onSubmit: v => { const l = certified.find(x => lineLabel(x) === v.line); return l ? certificate(l) : { error: 'Choose a cost line.' }; },
        } },
        { label: 'Export to Finance', icon: 'download', run: toFinance, disabledReason: data.costs.length ? undefined : 'There are no cost lines to export.' },
      ],
      form: { title: 'Add cost line', sections: [{ legend: 'Cost line', fields: form }], submit: 'Save cost line', flowNote: 'Draft → LPO issued → Invoice → Paid',
        hint: () => mine.length ? null : <p className="fnote">You can add cost lines to projects you manage. There are none open now.</p>,
        onSubmit: v => save('costs', { action: 'create', projectId: projectId(v.project), ...fields(v) }, 'Cost line saved') },
      edit: {
        title: 'Edit cost line', submit: 'Save changes', sections: [{ legend: 'Cost line', fields: form.filter(f => !['project', 'files'].includes(f.name)) }],
        values: l => ({ description: l.description, category: l.category || '', budget: String(l.budget), supplier: l.supplier || '', retentionPct: String(Number(l.retentionPct) || 0), vatPct: String(Number(l.vatPct) || 0) }),
        onSave: (l, v) => save('costs', { action: 'update', id: l.id, ...fields(v) }, 'Cost line saved'),
      },
      canEdit: mayRun,
      actions: [
        { label: 'Raise LPO', tone: 'primary', show: l => mayRun(l) && !l.paid, ask: { title: 'Record the LPO', submit: 'Save LPO', note: 'Finance issues the LPO. Enter its number and amount here.', initial: l => ({ poRef: l.poRef || '', amount: String(l.committed || l.budget), supplier: l.supplier || '' }),
          fields: [{ name: 'poRef', label: 'LPO number', required: true }, { name: 'amount', label: 'LPO amount (AED)', kind: 'money', required: true }, { name: 'supplier', label: 'Supplier', required: true }] },
          run: (l, v) => save('costs', { action: 'lpo', id: l.id, ...v }, 'LPO recorded') },
        { label: 'Record invoice', tone: 'primary', show: l => mayRun(l) && l.committed > l.paid, ask: { title: 'Record invoice', submit: 'Save invoice', initial: l => ({ amount: String(l.committed - l.paid) }),
          fields: [{ name: 'invoiceRef', label: 'Invoice number', required: true }, { name: 'amount', label: 'Invoice amount (AED)', kind: 'money', required: true }] },
          run: (l, v) => save('costs', { action: 'invoice', id: l.id, ...v }, 'Invoice recorded') },
        { label: 'Release retention', show: l => mayRun(l) && l.retentionHeld > 0 && l.paid >= l.committed, run: l => save('costs', { action: 'release', id: l.id }, 'Retention released') },
        { label: 'Raise change request', show: l => mayRun(l) && !!projectOf(l) && isLocked(projectOf(l)!), ask: { title: 'Raise change request', submit: 'Submit change', fields: CHANGE_FIELDS,
          initial: l => ({ type: 'Budget', title: `More budget for ${l.description}`, cost: String(Math.max(0, taken(l) - l.budget)), days: '0' }) },
          run: (l, v = {}) => save('change-request', { action: 'create', projectId: l.projectId, ...changeBody(v) }, 'Change submitted for review') },
      ],
      ...(staff ? page.extras<Line>(l => l.id, l => l.projectId) : {}),
      more: l => [['Category', l.category || '—'], ['Supplier', l.supplier || '—'], ['LPO', l.poRef || '—'], ['Invoices', l.invoiceRef || '—'], ['Left on the LPO', money(Math.max(0, l.committed - l.paid))],
        ['Retention', `${Number(l.retentionPct) || 0}% · ${l.retentionReleased ? 'released' : `${money(l.retentionHeld)} held`}`], ['VAT', `${Number(l.vatPct) || 0}%`]],
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, today]);

  return <ProtoV2 label="Budget & Cost"><PageV2 config={config} rows={data.costs} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
