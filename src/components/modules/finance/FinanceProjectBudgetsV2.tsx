'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, RowAction, Tone } from '@/components/proto-v2/types';

/*
 * Finance · Project Budgets — the approved design, running the old project
 * budget queue (ProjectFinanceQueue and its ProjectFinanceGate, still at
 * ?legacy). The same /api/projects/finance engine: Finance proposes a ceiling
 * against a Finance budget, a Finance manager verifies it, the General Manager
 * releases it, LPOs are linked and unlinked, and the project is closed
 * financially once every commitment is settled. Each action is offered only
 * to the roles the server reports, exactly as before.
 */

const url = '/api/projects/finance';
const money = (n: unknown) => 'AED ' + (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (v: string) => (v ? v.slice(0, 10) : '—');

type Roles = { financeStaff: boolean; financeManager: boolean; mainManager: boolean };
interface ListRow {
  id: string; name: string; dept: string; status: string; workflowStage?: string; budget: number;
  allocation: { status: string; amount: number; settlementStatus: string } | null;
  awaitingFinance?: boolean; blockers?: string[];
}
interface LpoOption { key: string; number: string; supplier: string; amount: number }
interface ProjectLpo extends LpoOption { status: string; paymentStatus: string; committed: number; actual: number }
interface Gate {
  roles: Roles;
  allocation: {
    budgetId: string; amount: number; status: string; remarks: string;
    verifiedBy: string; verifiedDate: string; releasedBy: string; releasedDate: string;
    settlementStatus: string; closedBy: string; closedDate: string;
  } | null;
  history: { revisionNo: number; budgetId: string; amount: number; status: string; reason: string; createdBy: string; createdDate: string; verifiedBy: string; releasedBy: string }[];
  totals: { ceiling: number; actual: number; committed: number; available: number };
  settlement: { closed: boolean; blockers: string[]; openCommitments: number; unpostedLpos: number; unpaidLpos: number };
  lpos: ProjectLpo[];
  budgets: { id: string; label: string; unallocated: number }[];
  availableLpos: LpoOption[];
}

type Project = { kind: 'project'; key: string; row: ListRow; gate?: Gate; gateError?: string };
type Lpo = { kind: 'lpo'; key: string; project: Project; lpo: ProjectLpo };
type Row = Project | Lpo;

const STATE_COPY: Record<string, string> = {
  '': 'No Finance budget has been checked against this project.',
  Proposed: 'Finance has proposed a ceiling. It awaits verification.',
  Verified: 'Finance verified the ceiling. It awaits the release that approves the project to start.',
  Released: 'Finance released the ceiling. The project is approved to spend it.',
  Returned: 'Finance returned this budget for revision.',
};

const TONE: Record<string, Tone> = {
  'Not proposed': 'nu', Proposed: 'at', Verified: 'in', Released: 'ok', Returned: 'cr', Closed: 'nu',
};

const uuid = () => {
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
};

const stateOf = (p: Project) => {
  const a = p.gate?.allocation ?? (p.row.allocation ? { status: p.row.allocation.status, settlementStatus: p.row.allocation.settlementStatus } : null);
  if (!a) return 'Not proposed';
  if (a.settlementStatus === 'Closed') return 'Closed';
  return a.status || 'Not proposed';
};
const waiting = (p: Project) => !p.row.allocation || p.row.allocation.status === 'Proposed' || p.row.allocation.status === 'Returned';

export default function FinanceProjectBudgetsV2() {
  const [list, setList] = useState<ListRow[]>([]);
  const [roles, setRoles] = useState<Roles>({ financeStaff: false, financeManager: false, mainManager: false });
  const [gates, setGates] = useState<Record<string, Gate | string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiJson<{ projects: ListRow[]; roles: Roles }>(url);
      const projects = Array.isArray(data?.projects) ? data.projects : [];
      setList(projects);
      if (data?.roles) setRoles(data.roles);
      setError('');
      const details = await Promise.all(projects.map(p =>
        apiJson<Gate>(`${url}?project=${encodeURIComponent(p.id)}`)
          .then(g => [p.id, g] as const)
          .catch(e => [p.id, e instanceof Error ? e.message : 'Could not load the project budget gate.'] as const)));
      setGates(Object.fromEntries(details));
    } catch {
      setError('The project budgets could not be loaded.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo<Row[]>(() => {
    const projects: Project[] = list.map(row => {
      const g = gates[row.id];
      return { kind: 'project', key: 'P-' + row.id, row, gate: typeof g === 'object' ? g : undefined, gateError: typeof g === 'string' ? g : undefined };
    });
    const lpos: Lpo[] = projects.flatMap(p => (p.gate?.lpos || []).map(lpo => ({ kind: 'lpo' as const, key: `L-${p.row.id}-${lpo.key}`, project: p, lpo })));
    return [...projects, ...lpos];
  }, [list, gates]);

  const send = async (p: Project, action: string, extra: Record<string, string>) => {
    await apiJson(url, {
      method: 'POST',
      body: JSON.stringify({ projectId: p.row.id, action, operationId: uuid(), budgetId: '', amount: '', remarks: '', reason: '', lpoKey: '', ...extra }),
    });
    await load();
  };

  const released = (p: Project) => p.gate?.allocation?.status === 'Released' && p.gate.allocation.settlementStatus !== 'Closed';
  const status = (p: Project) => p.gate?.allocation?.status || '';
  const isProject = (r: Row): r is Project => r.kind === 'project';

  const confirmRun = (title: string, hint: string, action: string, done: string): RowAction<Row> => ({
    label: title,
    tone: action === 'close' ? 'danger' : 'primary',
    run: async r => {
      if (!isProject(r)) return;
      if (!window.confirm(`${title} for ${r.row.name}? ${hint}`)) return;
      await send(r, action, {});
      return done;
    },
  });

  const verify = confirmRun('Verify budget', 'Confirms the funds are still available.', 'verify', 'Budget verified.');
  const release = confirmRun('Release & approve start', 'The project may pass Finance review and start once released.', 'release', 'Ceiling released. The project is approved to start.');
  const close = confirmRun('Close financially', 'Freezes the project finances once every commitment is settled.', 'close', 'Project closed financially.');

  const projects = rows.filter(isProject);
  const sum = (f: (p: Project) => number) => projects.filter(p => stateOf(p) === 'Released').reduce((s, p) => s + f(p), 0);

  const config: PageConfig<Row> = {
    title: 'Project Budgets',
    purpose: 'Finance reviews the estimate, proposes a ceiling against a Finance budget, and the General Manager releases it before the project may commit money',
    crumb: 'Project Budgets',
    icon: 'target',
    listTitle: 'Project budget requests',
    listSub: 'The same budget gate the project sees, from the Finance side.',
    idOf: r => r.key,
    refOf: r => (r.kind === 'project' ? r.row.name : r.lpo.number),
    detailTitle: r => (r.kind === 'project' ? r.row.name : `${r.lpo.number} · ${r.lpo.supplier}`),
    statusOf: r => (r.kind === 'project' ? stateOf(r) : r.lpo.status || '—'),
    statusTone: TONE,
    searchText: r => (r.kind === 'project'
      ? [r.row.name, r.row.dept, r.row.status, stateOf(r)].join(' ')
      : [r.lpo.number, r.lpo.supplier, r.project.row.name, r.lpo.status].join(' ')),
    allMatch: r => r.kind === 'project',
    onRefresh: load,
    columns: [
      { key: 'name', label: 'Project', value: r => (r.kind === 'project' ? r.row.name : `${r.lpo.number} · ${r.project.row.name}`) },
      { key: 'dept', label: 'Department', value: r => (r.kind === 'project' ? r.row.dept : r.lpo.supplier) },
      { key: 'pstatus', label: 'Project status', value: r => (r.kind === 'project' ? r.row.status : r.lpo.paymentStatus || '—') },
      { key: 'estimate', label: 'Estimated', kind: 'money', value: r => money(r.kind === 'project' ? r.row.budget : r.lpo.amount) },
      { key: 'ceiling', label: 'Finance budget', kind: 'money', value: r => (r.kind === 'project' ? (r.row.allocation ? money(r.row.allocation.amount) : 'Not allocated') : money(r.lpo.committed)) },
      { key: 'status', label: 'Budget status', kind: 'status', value: r => (r.kind === 'project' ? stateOf(r) : r.lpo.status || '—') },
      {
        key: 'next', label: 'Next step', value: r => {
          if (r.kind === 'lpo') return `Invoice actual ${money(r.lpo.actual)}`;
          if (!roles.financeStaff && !roles.financeManager && !roles.mainManager) return '—';
          if (!r.row.allocation) return 'Finance to propose';
          if (['Proposed', 'Returned', 'Verified'].includes(r.row.allocation.status)) return 'General Manager to release';
          if (r.row.blockers?.length) return r.row.blockers[0];
          return 'Committed against the ceiling';
        },
      },
    ],
    tabs: [
      { label: 'Awaiting Finance', match: r => r.kind === 'project' && waiting(r) },
      { label: 'Released', match: r => r.kind === 'project' && stateOf(r) === 'Released' },
      { label: 'Closed', match: r => r.kind === 'project' && stateOf(r) === 'Closed' },
      { label: 'Committed LPOs', match: r => r.kind === 'lpo' },
    ],
    chips: ['Department'],
    kpis: () => [
      { label: 'Awaiting Finance', icon: 'clock', tab: 'Awaiting Finance', value: String(projects.filter(waiting).length), note: 'Not proposed, proposed or returned', tone: projects.some(waiting) ? 'at' : 'ok' },
      { label: 'Released ceilings', icon: 'wallet', value: money(sum(p => p.gate?.totals.ceiling || 0)), note: `${projects.filter(p => stateOf(p) === 'Released').length} project(s) released`, tab: 'Released' },
      { label: 'Committed', icon: 'receipt', value: money(sum(p => p.gate?.totals.committed || 0)), note: `Posted and reconciled ${money(sum(p => p.gate?.totals.actual || 0))}`, tab: 'Committed LPOs' },
      { label: 'Available', icon: 'coins', value: money(sum(p => p.gate?.totals.available || 0)), note: 'Left under released ceilings' },
    ],
    panels: () => {
      const byDept = new Map<string, number>();
      projects.forEach(p => byDept.set(p.row.dept || 'Other', (byDept.get(p.row.dept || 'Other') || 0) + (Number(p.row.budget) || 0)));
      const items = [...byDept.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value: Math.round(value) }));
      return <BarsPanel title="Estimated budget by department" sub="AED, projects in view" icon="target"
        items={items.length ? items : [{ label: 'No projects yet', value: 0 }]} />;
    },
    notes: error ? [{ text: error, tone: 'cr' }] : [],
    flowFor: r => (r.kind === 'project' ? ['Not proposed', 'Proposed', 'Verified', 'Released', 'Closed'] : undefined),
    rowNotes: r => {
      if (r.kind === 'lpo') return [{ text: `Committed against ${r.project.row.name}.`, tone: 'in' }];
      if (r.gateError) return [{ text: r.gateError, tone: 'cr' }];
      const notes: { text: string; tone?: Tone }[] = [];
      const a = r.gate?.allocation;
      notes.push({ text: `${STATE_COPY[a?.status || '']} Current status: ${a?.status || 'Not proposed'}.`, tone: a?.status === 'Returned' ? 'cr' : 'in' });
      if (a?.remarks) notes.push({ text: `Finance remarks: ${a.remarks}` });
      if (r.gate?.settlement.blockers.length) notes.push({ text: `Settlement is incomplete: ${r.gate.settlement.blockers.join('; ')}.`, tone: 'at' });
      if (a?.settlementStatus === 'Closed') notes.push({ text: `Financially closed by ${a.closedBy} on ${short(a.closedDate)}. No further money may move.`, tone: 'nu' });
      if (r.gate && !actionsFor(r).length) notes.push({ text: 'No Finance action is available to you at this stage.', tone: 'nu' });
      return notes;
    },
    more: r => {
      if (r.kind === 'lpo') return [
        ['Project', r.project.row.name], ['LPO amount', money(r.lpo.amount)], ['Committed', money(r.lpo.committed)],
        ['Invoice actual', money(r.lpo.actual)], ['Payment', r.lpo.paymentStatus || '—'],
      ];
      const g = r.gate;
      const a = g?.allocation;
      return [
        ['Workflow stage', r.row.workflowStage || '—'],
        ['Released ceiling', money(g?.totals.ceiling)],
        ['Committed', money(g?.totals.committed)],
        ['Posted & reconciled', money(g?.totals.actual)],
        ['Available', money(g?.totals.available)],
        ['Finance budget', g?.budgets.find(b => b.id === a?.budgetId)?.label || a?.budgetId || '—'],
        ['Verified by', a?.verifiedBy ? `${a.verifiedBy} ${short(a.verifiedDate)}` : '—'],
        ['Released by', a?.releasedBy ? `${a.releasedBy} ${short(a.releasedDate)}` : '—'],
        ['Linked LPOs', String(g?.lpos.length ?? 0)],
      ];
    },
    history: r => (r.kind === 'project' ? (r.gate?.history || []).map(h => ({
      title: `Revision ${h.revisionNo} · ${h.status} · ${money(h.amount / 100)}`,
      meta: [`Proposed by ${h.createdBy || '—'}`, short(h.createdDate), h.verifiedBy ? `verified by ${h.verifiedBy}` : '', h.releasedBy ? `released by ${h.releasedBy}` : '', h.reason ? `returned: ${h.reason}` : ''].filter(Boolean).join(' · '),
    })) : []),
    actions: [
      {
        label: 'Propose budget', tone: 'primary', title: 'Propose budget', submit: 'Propose budget',
        intro: 'The ceiling is reserved against the Finance budget you choose.',
        show: r => isProject(r) && !!r.gate?.roles.financeStaff,
        fields: r => [
          {
            name: 'budget', label: 'Finance budget', kind: 'select', required: true, wide: true,
            options: (isProject(r) ? r.gate?.budgets || [] : []).map(b => `${b.label} · ${money(b.unallocated)} unallocated`),
          },
          { name: 'amount', label: 'Ceiling (AED)', kind: 'money', required: true },
          { name: 'remarks', label: 'Remarks for Finance', kind: 'textarea', wide: true },
        ],
        run: async (r, v) => {
          if (!isProject(r) || !r.gate) return;
          const budget = r.gate.budgets.find(b => `${b.label} · ${money(b.unallocated)} unallocated` === v.budget);
          if (!budget) throw new Error('Choose a budget.');
          if (!(Number(v.amount) >= 0.01)) throw new Error('Enter a ceiling of at least AED 0.01.');
          await send(r, 'allocate', { budgetId: budget.id, amount: String(v.amount), remarks: String(v.remarks || '').slice(0, 500) });
          return `Ceiling of ${money(v.amount)} proposed for ${r.row.name}.`;
        },
      },
      { ...verify, show: r => isProject(r) && !!r.gate?.roles.financeManager && status(r) === 'Proposed' },
      { ...release, show: r => isProject(r) && !!r.gate?.roles.mainManager && status(r) === 'Verified' },
      {
        label: 'Return for revision', tone: 'danger', title: 'Return for revision', submit: 'Return for revision',
        intro: 'Sends the proposal back with a reason.',
        show: r => isProject(r) && !!r.gate && (r.gate.roles.financeManager || r.gate.roles.mainManager) && ['Proposed', 'Verified'].includes(status(r)),
        fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }],
        run: async (r, v) => {
          if (!isProject(r)) return;
          if (!String(v.reason || '').trim()) throw new Error('Give the reason.');
          await send(r, 'return', { reason: String(v.reason).slice(0, 500) });
          return 'Returned for revision.';
        },
      },
      {
        label: 'Link LPO', tone: 'secondary', title: 'Link LPO', submit: 'Link LPO',
        intro: 'Commits an existing LPO against this project.',
        show: r => isProject(r) && !!r.gate?.roles.financeStaff && released(r),
        fields: r => {
          const g = isProject(r) ? r.gate : undefined;
          const linked = new Set((g?.lpos || []).map(l => l.key));
          return [{
            name: 'lpo', label: 'LPO', kind: 'select', required: true, wide: true,
            options: (g?.availableLpos || []).filter(l => !linked.has(l.key)).map(l => `${l.number} · ${l.supplier} · ${money(l.amount)}`),
          }];
        },
        run: async (r, v) => {
          if (!isProject(r) || !r.gate) return;
          const lpo = r.gate.availableLpos.find(l => `${l.number} · ${l.supplier} · ${money(l.amount)}` === v.lpo);
          if (!lpo) throw new Error('Choose an LPO.');
          await send(r, 'linkLpo', { lpoKey: lpo.key });
          return `${lpo.number} linked to ${r.row.name}.`;
        },
      },
      { ...close, show: r => isProject(r) && !!r.gate?.roles.financeManager && released(r) && !r.gate.settlement.closed },
      {
        label: 'Unlink LPO', tone: 'danger', title: 'Unlink LPO', submit: 'Unlink LPO',
        intro: 'Removes the commitment from this project.',
        show: r => r.kind === 'lpo' && !!r.project.gate?.roles.financeStaff && released(r.project),
        fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }],
        run: async (r, v) => {
          if (r.kind !== 'lpo') return;
          if (!String(v.reason || '').trim()) throw new Error('Give the reason.');
          await send(r.project, 'unlinkLpo', { lpoKey: r.lpo.key, reason: String(v.reason).slice(0, 500) });
          return `${r.lpo.number} unlinked.`;
        },
      },
    ],
    emptyText: 'No project has reached Finance for a budget yet.',
  };

  function actionsFor(r: Row) { return (config.actions || []).filter(a => !a.show || a.show(r)); }

  return (
    <ProtoV2 label="Finance Project Budgets">
      <PageV2 config={config} rows={rows} loading={loading && !list.length} />
    </ProtoV2>
  );
}
