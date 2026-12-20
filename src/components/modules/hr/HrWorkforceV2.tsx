'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { Employee } from '@/types';

type Row = { id: string; position: string; code: string; department: string; grade: string; holder: string; budgeted: string; status: string };
const TONE: Record<string, Tone> = { Active: 'ok', Vacant: 'at', Frozen: 'nu', Inactive: 'nu' };

export default function HrWorkforceV2({ employees }: { employees: Employee[] }) {
  const rows = useMemo<Row[]>(() => (employees || []).map((e, i) => ({
    id: String(e.id || i),
    position: e.role || (e as any).designation || '—',
    code: `POS-${String(i + 1).padStart(3, '0')}`,
    department: e.dept || '—',
    grade: (e as any).grade || '—',
    holder: e.name || '—',
    budgeted: (e as any).budgeted ? 'Yes' : '—',
    status: e.status === 'Active' ? 'Active' : (e.status || 'Vacant'),
  })), [employees]);

  const config: PageConfig<Row> = {
    title: 'Workforce & Pay Planning',
    purpose: 'Positions, salary review and succession planning.',
    crumb: 'Workforce & Pay Planning',
    home: { label: 'HR', href: '/hr' },
    icon: 'user',
    listTitle: 'Positions',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'position', label: 'Position', kind: 'ref' },
      { key: 'code', label: 'Code' },
      { key: 'department', label: 'Department' },
      { key: 'grade', label: 'Grade' },
      { key: 'holder', label: 'Holder', kind: 'person' },
      { key: 'budgeted', label: 'Budgeted' },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    statusTone: TONE,
    kpis: rs => [
      { label: 'Approved positions', value: String(rs.length), note: 'Total positions', tone: 'ok' as const, icon: 'check' as const },
      { label: 'Vacant', value: String(rs.filter(r => r.status === 'Vacant').length), note: 'No holder', tone: 'at' as const, icon: 'alert' as const },
      { label: 'Salary review pool', value: 'Not set', note: 'Configure in settings', tone: 'nu' as const, icon: 'wallet' as const },
      { label: 'Key roles with a ready successor', value: '0', note: 'Not tracked', tone: 'at' as const, icon: 'user' as const },
    ],
    tabs: [
      { label: 'Positions', match: () => true },
      { label: 'Salary review', match: () => false },
      { label: 'Succession', match: () => false },
    ],
    panels: rs => [
      <article key="pos" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="8" cy="7" r="3"/><path d="M2 17c0-3 2.5-5 6-5s6 2 6 5"/></svg></span><div><h3>Positions</h3><p>Approved positions</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.length} position(s)</div></article>,
      <article key="merit" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 17l6-6 4 4 8-8"/></svg></span><div><h3>Suggested raise by rating (merit guide)</h3><p>Merit guide</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Not configured</div></article>,
      <article key="prop" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 2v20M2 12h20"/></svg></span><div><h3>Proposals waiting</h3><p>Salary review proposals</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>No proposals</div></article>,
      <article key="succ" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/></svg></span><div><h3>Key roles</h3><p>Succession coverage</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Not tracked</div></article>,
    ],
    idOf: r => r.id,
    statusOf: r => r.status,
    searchText: r => [r.position, r.holder, r.department, r.code].join(' '),
  };
  return <ProtoV2 label="Workforce & Pay Planning"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
