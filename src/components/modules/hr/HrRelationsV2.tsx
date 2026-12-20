'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

type Row = { id: string; title: string; employee: string; department: string; status: string; submitted: string; detail: string; category?: string; kind: string };

const TONE: Record<string, Tone> = { Draft: 'nu', Submitted: 'at', Acknowledged: 'in', Investigating: 'in', 'Resolution Proposed': 'at', Closed: 'ok', Resolved: 'ok', Open: 'at' };

export default function HrRelationsV2({ rows }: { rows: Row[] }) {
  const data = useMemo(() => rows || [], [rows]);
  const config: PageConfig<Row> = {
    title: 'Employee Relations',
    purpose: 'Grievances, announcements and pulse survey follow-up.',
    crumb: 'Employee Relations',
    home: { label: 'HR', href: '/hr' },
    icon: 'user',
    listTitle: 'Employee Grievances',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'id', label: 'Reference', kind: 'ref' },
      { key: 'employee', label: 'Employee', kind: 'person' },
      { key: 'department', label: 'Department' },
      { key: 'title', label: 'Subject' },
      { key: 'category', label: 'Category', value: r => r.category || '—' },
      { key: 'submitted', label: 'Submitted', kind: 'date' },
      { key: 'status', label: 'Status', kind: 'status' },
      { key: 'detail', label: 'Details', value: r => r.detail || '—' },
    ],
    statusTone: TONE,
    kpis: rs => [
      { label: 'Open', value: String(rs.filter(r => r.status !== 'Closed' && r.status !== 'Resolved').length), note: 'Needs attention', tone: 'at' as Tone, icon: 'alert' as const },
      { label: 'Investigating', value: String(rs.filter(r => r.status === 'Investigating').length), note: 'In progress', tone: 'in' as Tone, icon: 'clock' as const },
      { label: 'Closed', value: String(rs.filter(r => r.status === 'Closed' || r.status === 'Resolved').length), note: 'Resolved', tone: 'ok' as Tone, icon: 'check' as const },
    ],
    tabs: [
      { label: 'Grievances', match: r => r.kind === 'grievance' || true },
      { label: 'Announcements', match: r => r.kind === 'announcement' },
      { label: 'Pulse survey', match: r => r.kind === 'pulse' },
    ],
    panels: rs => [
      <article key="g" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 3h16v10H8l-4 4z"/></svg></span><div><h3>Employee Grievances</h3><p>Cases</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.length} record(s)</div></article>,
      <article key="a" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 7h4l9-4v14l-9-4H3z"/></svg></span><div><h3>HR Announcements</h3><p>Read rate — live announcements</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>No announcements tracked</div></article>,
      <article key="p" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M8 12h8M12 8v8"/></svg></span><div><h3>December pulse — score out of 10</h3><p>Anonymous pulse survey</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>No pulse data</div></article>,
      <article key="t" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8"/></svg></span><div><h3>Teams to follow up</h3><p>Low-score teams</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>No follow-ups</div></article>,
    ],
    flow: ['Draft', 'Submitted', 'Acknowledged', 'Investigating', 'Resolution Proposed', 'Closed'],
    idOf: r => r.id,
    statusOf: r => r.status || 'Submitted',
    searchText: r => [r.id, r.employee, r.title, r.department, r.status].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Employee Relations"><PageV2 config={config} rows={data} /></ProtoV2>;
}
