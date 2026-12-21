'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiFetch } from '@/lib/api-client';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';
import { IT_PROJECT_STATUSES } from '@/lib/it-workflow';
import { useIt, today, formatMoney } from './shared';

/*
 * IT · IT Projects in the approved design (08-IT--projects.html).
 * Rows are IT projects in the shared projects register, read through
 * /api/it?action=projects (IT staff cannot read the whole register). Changes go
 * through the IT workflow (kind 'project'): progress, risk and, for projects
 * outside the Projects approval flow, status. Projects with an approval flow
 * keep their status in the Projects department.
 */

interface Prj {
  id: string; name: string; code?: string; status: string; workflowStage?: string;
  progress?: number; completion?: number; approvedBudget?: number; budget?: number; actualBudget?: number; spent?: number;
  startDate?: string; endDate?: string; riskLevel?: string; pm?: string; team?: unknown; priority?: string;
  phase?: string; desc?: string; lastNote?: string; createdDate?: string;
}

const DONE = ['Completed', 'Closed'];
const stageOf = (p: Prj) => {
  if (DONE.includes(p.status)) return 'Done';
  if (p.status === 'Cancelled' || p.status === 'Rejected') return 'Cancelled';
  if (p.status === 'On Hold') return 'On hold';
  if (['High', 'Critical'].includes(String(p.riskLevel))) return 'At risk';
  if (['Planning', 'Draft', 'Pending Approval', 'Submitted'].includes(p.status)) return 'Planning';
  return 'In progress';
};
const TONE: Record<string, Tone> = { Planning: 'nu', 'In progress': 'in', 'At risk': 'cr', Done: 'ok', 'On hold': 'at', Cancelled: 'nu' };
const pct = (p: Prj) => Math.max(0, Math.min(100, Math.round(Number(p.progress ?? p.completion ?? 0) || 0)));
const money = (p: Prj) => Number(p.approvedBudget || p.budget || 0);
const spentOf = (p: Prj) => Number(p.actualBudget || p.spent || 0);
const teamOf = (p: Prj): string[] => {
  const t = p.team;
  if (Array.isArray(t)) return t.map(String);
  if (typeof t === 'string') { try { const l = JSON.parse(t); return Array.isArray(l) ? l.map(String) : []; } catch { return t.split(',').map(s => s.trim()).filter(Boolean); } }
  return [];
};
const dayText = (d?: string) => (d ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
const shortDay = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const short = (n: number) => (n >= 1_000_000 ? `AED ${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 2).replace(/\.?0+$/, '')}M` : n >= 1000 ? `AED ${Math.round(n / 1000)}K` : `AED ${n}`);

export default function ProjectsV2() {
  const it = useIt();
  const [rows, setRows] = useState<Prj[]>([]);
  const [error, setError] = useState('');
  const canOpenProjects = hasOrganizationAccess(it.currentUser) || inDepartment(it.currentUser, 'Projects', 'Project Management');

  const load = useCallback(() => {
    apiFetch('/api/it?action=projects')
      .then(async r => { if (!r.ok) { setError('Could not load IT projects.'); return []; } return r.json(); })
      .then((d: unknown) => { if (Array.isArray(d)) { setRows(d as Prj[]); setError(''); } })
      .catch(() => setError('Could not reach the IT service.'));
  }, []);
  useEffect(() => { load(); }, [load]);

  const leads = useMemo(() => [...new Set([...it.technicians.filter(t => t !== 'IT Support'), it.currentUser?.name || ''].filter(Boolean))].sort(), [it.technicians, it.currentUser?.name]);

  /* The server writes the audit line for every project action. */
  async function act(p: Prj, action: string, fields: Record<string, unknown>) {
    const record = await it.workflow({ kind: 'project', id: p.id, expected: p.status, action, fields });
    if (!record) return;
    setRows(prev => prev.map(x => (x.id === p.id ? { ...x, ...(record as Partial<Prj>) } : x)));
  }

  const config = useMemo<PageConfig<Prj>>(() => ({
    title: 'IT Projects',
    purpose: 'IT · technology projects. Big ones are also tracked in the Projects department',
    titleFirst: true,
    crumb: 'IT Projects',
    home: { label: 'IT', href: '/it' },
    icon: 'brief',
    idOf: p => p.id,
    detailRef: p => p.code || p.id,
    detailTitle: p => p.name,
    statusOf: p => p.status,
    stageOf,
    statusTone: TONE,
    searchText: p => [p.name, p.code, p.pm, p.status, p.desc].join(' '),
    listTitle: 'IT projects',
    listSub: 'Click a row to open it',
    emptyText: 'No IT projects yet',
    columns: [
      { key: 'name', label: 'Project' },
      { key: 'code', label: 'Code', kind: 'ref', value: p => p.code || '—' },
      { key: 'pm', label: 'Lead', kind: 'person', value: p => p.pm || '—' },
      { key: 'progress', label: 'Progress', value: p => `${pct(p)}%` },
      { key: 'endDate', label: 'Due', value: p => dayText(p.endDate) },
      { key: 'budget', label: 'Budget', kind: 'money', value: p => (money(p) ? formatMoney(money(p)) : '—') },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf },
    ],
    kpis: list => {
      const year = today().slice(0, 4);
      const active = list.filter(p => ['In progress', 'At risk', 'Planning', 'On hold'].includes(stageOf(p)));
      const risk = list.filter(p => stageOf(p) === 'At risk');
      const budget = active.reduce((s, p) => s + money(p), 0);
      const spent = active.reduce((s, p) => s + spentOf(p), 0);
      const done = list.filter(p => stageOf(p) === 'Done' && String(p.endDate || p.createdDate || '').startsWith(year));
      const next = active.filter(p => p.endDate && p.endDate >= today()).sort((a, b) => String(a.endDate).localeCompare(String(b.endDate)))[0];
      const staff = it.technicians.filter(n => n !== 'IT Support');
      const onProjects = staff.filter(n => active.some(p => p.pm === n || teamOf(p).includes(n)));
      const share = staff.length ? Math.round((onProjects.length / staff.length) * 100) : NaN;
      return [
        { label: 'Active', value: String(active.length), note: active.length ? `${list.length} in total` : 'No active projects', tone: 'in', icon: 'brief' },
        { label: 'At risk', value: String(risk.length), note: risk[0] ? risk[0].name : 'None at risk', tone: risk.length ? 'cr' : 'ok', icon: 'alert', tab: 'At risk' },
        { label: 'Budget', value: budget ? short(budget) : '—', note: budget ? `${short(spent)} spent${active.some(p => money(p) && !Number(p.approvedBudget)) ? ' · some are estimates' : ''}` : 'No budget on active projects', tone: budget && spent > budget ? 'cr' : 'nu', icon: 'wallet' },
        { label: `Done · ${year}`, value: String(done.length), note: done[0] ? done[0].name : 'None finished this year', tone: 'ok', icon: 'check', tab: 'Done' },
        { label: 'Next milestone', value: next ? shortDay(String(next.endDate)) : '—', note: next ? next.name : 'No due dates set', tone: 'nu', icon: 'flag' },
        { label: 'IT staff on projects', value: Number.isNaN(share) ? '—' : `${share}%`, note: Number.isNaN(share) ? 'No IT staff found' : 'Rest on support', tone: 'nu', icon: 'users' },
      ];
    },
    tabs: ['Planning', 'In progress', 'At risk', 'Done'].map(s => ({ label: s, match: (p: Prj) => stageOf(p) === s })),
    filters: [{ key: 'lead', label: 'Lead', value: p => p.pm || '—' }],
    flow: ['Planning', 'In progress', 'Testing', 'Done'],
    actions: [
      { label: 'Update progress', tone: 'primary', show: p => it.isItAdmin && !['Done', 'Cancelled'].includes(stageOf(p)),
        ask: {
          title: 'Update progress', submit: 'Save',
          fields: [
            { name: 'progress', label: 'Progress %', kind: 'number', required: true },
            { name: 'note', label: 'What changed', kind: 'textarea', required: true },
          ],
          initial: p => ({ progress: String(pct(p)) }),
        },
        run: (p, v) => {
          const n = Number(v?.progress);
          if (!Number.isInteger(n) || n < 0 || n > 100) { it.toast('Progress is a whole number from 0 to 100.'); return; }
          void act(p, 'Update progress', { progress: n, note: v?.note || '' });
        } },
      { label: 'Set status', show: p => it.isItAdmin && !p.workflowStage && !['Done', 'Cancelled'].includes(stageOf(p)),
        ask: {
          title: 'Set status', submit: 'Save',
          fields: [
            { name: 'status', label: 'Status', kind: 'select', options: [...IT_PROJECT_STATUSES], required: true },
            { name: 'note', label: 'Reason', kind: 'textarea', required: true },
          ],
          initial: p => ({ status: p.status }),
        },
        run: (p, v) => void act(p, 'Set status', { status: v?.status, note: v?.note || '' }) },
      { label: 'Set risk', show: p => it.isItAdmin && !p.workflowStage && !['Done', 'Cancelled'].includes(stageOf(p)),
        ask: {
          title: 'Set risk', submit: 'Save',
          fields: [
            { name: 'riskLevel', label: 'Risk', kind: 'select', options: ['Low', 'Medium', 'High', 'Critical'], required: true },
            { name: 'note', label: 'Reason', kind: 'textarea', required: true },
          ],
          initial: p => ({ riskLevel: p.riskLevel || 'Medium' }),
        },
        run: (p, v) => void act(p, 'Set risk', { riskLevel: v?.riskLevel, note: v?.note || '' }) },
      { label: 'Open in Projects', show: () => canOpenProjects,
        run: p => { window.location.href = `/projects/projects?project=${encodeURIComponent(p.id)}`; } },
    ],
    canEdit: () => false,
    canDelete: () => 'Projects are removed in the Projects department.',
    history: p => [
      ...(p.lastNote ? [{ title: p.lastNote, meta: 'Latest note' }] : []),
      { title: 'Created', meta: p.createdDate || p.startDate || '—' },
    ],
    more: p => [
      ['Approval flow', p.workflowStage ? `In Projects · ${p.workflowStage}` : 'IT only'],
      ['Start', dayText(p.startDate)], ['Due', dayText(p.endDate)],
      ['Budget', money(p) ? formatMoney(money(p)) + (Number(p.approvedBudget) ? '' : ' (estimate, not approved)') : '—'],
      ['Approved budget', Number(p.approvedBudget) ? formatMoney(Number(p.approvedBudget)) : 'Not approved'], ['Spent', spentOf(p) ? formatMoney(spentOf(p)) : '—'],
      ['Risk', p.riskLevel || '—'], ['Priority', p.priority || '—'], ['Phase', p.phase || '—'],
      ['Team', teamOf(p).join(', ') || '—'], ['Register status', p.status],
    ],
    createLabel: 'New IT project',
    ...(it.isItAdmin ? {
      onCreate: () => {},
      form: {
        title: 'New IT project',
        sections: [{
          legend: 'Details',
          fields: [
            { name: 'name', label: 'Project', required: true, wide: true },
            { name: 'code', label: 'Code' },
            { name: 'pm', label: 'Lead', kind: 'select' as const, options: leads },
            { name: 'progress', label: 'Progress', kind: 'number' as const },
            { name: 'endDate', label: 'Due', kind: 'date' as const },
            { name: 'budget', label: 'Budget', kind: 'money' as const },
          ],
        }],
        submit: 'Submit',
        onSubmit: (v: Record<string, string>) => {
          void (async () => {
            const record = await it.workflow({ kind: 'project', action: 'Create IT project', fields: v });
            if (!record) return;
            setRows(prev => [record as unknown as Prj, ...prev]);
          })();
        },
      },
    } : {}),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, it, leads, canOpenProjects]);

  return (
    <ProtoV2 label="IT Projects">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
