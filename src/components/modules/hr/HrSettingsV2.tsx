'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig } from '@/components/proto-v2/types';

type Row = { id: string; name: string; value: string; status: string };

export default function HrSettingsV2({ departments, requestTypes, leavePolicy }: { departments: { name?: string; departmentName?: string }[]; requestTypes: string[]; leavePolicy: any }) {
  const rows = useMemo<Row[]>(() => (departments || []).map((d: any, i) => ({ id: String(i+1), name: d.name || d.departmentName || 'Department', value: 'Active', status: 'Active' })), [departments]);
  const config: PageConfig<Row> = {
    title: 'HR Module Settings',
    purpose: 'Departments, request types, references and leave policy.',
    crumb: 'Settings',
    home: { label: 'HR', href: '/hr' },
    icon: 'settings',
    listTitle: 'Departments',
    listSub: 'Configured departments',
    columns: [
      { key: 'name', label: 'Department', kind: 'ref' },
      { key: 'value', label: 'Status', kind: 'status' },
    ],
    statusTone: { Active: 'ok' },
    kpis: () => [
      { label: 'Departments', value: String((departments||[]).length), note: 'Configured', tone: 'ok' as const, icon: 'grid' as const },
      { label: 'Request types', value: String((requestTypes||[]).length), note: 'Available', tone: 'in' as const, icon: 'file' as const },
      { label: 'Leave policy', value: leavePolicy ? 'Set' : 'Not set', note: leavePolicy ? 'Configured' : 'Needs setup', tone: leavePolicy ? 'ok' as const : 'at' as const, icon: 'check' as const },
    ],
    panels: () => [
      <article key="dep" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg></span><div><h3>Departments</h3><p>Active departments</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{(departments||[]).map((d:any)=>d.name||d.departmentName).filter(Boolean).join(', ') || 'No departments'}</div></article>,
      <article key="req" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/></svg></span><div><h3>Service Request Types</h3><p>Configured types</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{(requestTypes||[]).join(', ') || 'No types'}</div></article>,
      <article key="ref" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 7h16M4 12h16M4 17h10"/></svg></span><div><h3>Reference Formats</h3><p>Document/request numbering</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Managed in system settings</div></article>,
      <article key="leave" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg></span><div><h3>Default Leave Policy</h3><p>Entitlement rules</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{leavePolicy ? 'Leave policy configured' : 'No leave policy set'}</div></article>,
    ],
    idOf: r => r.id,
    statusOf: r => r.status,
    searchText: r => r.name,
  };
  return <ProtoV2 label="HR Module Settings"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
