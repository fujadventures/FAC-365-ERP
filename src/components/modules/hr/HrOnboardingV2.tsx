'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { Employee, HRServiceRequest } from '@/types';

type Row = { id: string; name: string; department: string; role: string; joinDate: string; status: string; kind: 'Joining' | 'Leaving' };
const TONE: Record<string, Tone> = { Active: 'ok', Joining: 'in', Leaving: 'at', Completed: 'ok', Pending: 'at' };

export default function HrOnboardingV2({ employees, requests }: { employees: Employee[]; requests: HRServiceRequest[] }) {
  const rows = useMemo<Row[]>(() => {
    const now = Date.now();
    const recent = (employees || []).filter(e => {
      const jd = Date.parse((e as any).joinDate || (e as any).hireDate || '');
      return Number.isFinite(jd) && (now - jd) < 90 * 86400000;
    }).map(e => ({ id: String(e.id), name: e.name, department: e.dept || '—', role: e.role || '—', joinDate: String((e as any).joinDate || (e as any).hireDate || ''), status: 'Joining', kind: 'Joining' as const }));
    const exits = (requests || []).filter(r => /resign|exit|offboard|termination/i.test(String(r.type || ''))).map(r => ({ id: String(r.id), name: r.empName, department: r.dept || '—', role: String(r.type || 'Exit'), joinDate: String(r.submittedDate || ''), status: r.status || 'Pending', kind: 'Leaving' as const }));
    return [...recent, ...exits];
  }, [employees, requests]);

  const config: PageConfig<Row> = {
    title: 'Onboarding & Exit',
    purpose: 'Joining and leaving checklists and requests.',
    crumb: 'Onboarding & Exit',
    home: { label: 'HR', href: '/hr' },
    icon: 'user',
    listTitle: 'Onboarding & Exit',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'name', label: 'Employee', kind: 'person' },
      { key: 'department', label: 'Department' },
      { key: 'role', label: 'Role / Type' },
      { key: 'joinDate', label: 'Date', kind: 'date' },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    statusTone: TONE,
    kpis: rs => [
      { label: 'Joiners (90 Days)', value: String(rs.filter(r => r.kind === 'Joining').length), note: 'Recent joiners', tone: 'ok' as const, icon: 'user' as const },
      { label: 'Onboarding Open', value: String(rs.filter(r => r.kind === 'Joining').length), note: 'In progress', tone: 'in' as const, icon: 'clock' as const },
      { label: 'Onboarding Requests', value: String((requests || []).filter(r => /onboard/i.test(String(r.type||''))).length), note: 'Requests', tone: 'at' as const, icon: 'file' as const },
    ],
    tabs: [
      { label: 'Joining', match: r => r.kind === 'Joining' },
      { label: 'Leaving', match: r => r.kind === 'Leaving' },
    ],
    panels: rs => [
      <article key="join" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10" cy="8" r="3"/><path d="M4 18c0-3 2.7-5 6-5s6 2 6 5"/></svg></span><div><h3>New Joiners</h3><p>Last 90 days</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.filter(r=>r.kind==='Joining').length} joiner(s)</div></article>,
      <article key="req" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/></svg></span><div><h3>Onboarding Requests</h3><p>Service requests</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{(requests||[]).filter(r=>/onboard/i.test(String(r.type||''))).length} request(s)</div></article>,
      <article key="exit" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M15 3h4v18h-4M10 17l5-5-5-5M15 12H3"/></svg></span><div><h3>Exits</h3><p>Leaving employees</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.filter(r=>r.kind==='Leaving').length} exit(s)</div></article>,
      <article key="chk" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 11l2 2 4-5"/><circle cx="12" cy="12" r="9"/></svg></span><div><h3>Exit checklist</h3><p>Offboarding steps</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>No active exit checklist</div></article>,
    ],
    idOf: r => r.id,
    statusOf: r => r.status,
    searchText: r => [r.name,r.department,r.role,r.status].join(' '),
  };
  return <ProtoV2 label="Onboarding & Exit"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
