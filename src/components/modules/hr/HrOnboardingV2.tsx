'use client';
import { useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import type { ExitCheck } from '@/lib/hr-lifecycle';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { Employee, HRServiceRequest } from '@/types';

type Row = { id: string; name: string; department: string; role: string; joinDate: string; status: string; kind: 'Joining' | 'Leaving' };
const TONE: Record<string, Tone> = { Active: 'ok', Joining: 'in', Leaving: 'at', Completed: 'ok', Pending: 'at' };

type Say = (en: string, ar: string) => string;
const PART: Record<string, [string, string, string, string]> = {
  Documents: ['Documents', 'المستندات', 'Human Resources', 'الموارد البشرية'],
  IT: ['Accounts and access', 'الحسابات والصلاحيات', 'Information Technology', 'تقنية المعلومات'],
  Assets: ['Assets to return', 'الأصول المطلوب إعادتها', 'Asset Management', 'إدارة الأصول'],
  Finance: ['Advances and last payment', 'السلف والمستحقات الأخيرة', 'Finance', 'المالية'],
};
const LOOK = { ok: ['#ECEBE0', '#3c3625'], at: ['#F6EAE2', '#8a4519'], cr: ['#F5E4E2', '#8E2A22'] } as const;
const small = { fontSize: 12, color: '#5A5750' };

/** Who leaves, and which of the four parts HR still waits for. null: not read yet. */
function ExitList({ exits, L }: { exits: ExitCheck[] | null | string; L: Say }) {
  if (typeof exits === 'string') return <div role="alert" style={{ fontSize: 13, color: LOOK.cr[1] }}>{exits}</div>;
  if (!exits) return <div style={small}>{L('Loading…', 'جارٍ التحميل…')}</div>;
  if (!exits.length) return <div style={{ fontSize: 13, color: '#5A5750' }}>{L('Nobody is leaving now', 'لا يوجد من يغادر الآن')}</div>;
  return (
    <div data-no-translate="1" style={{ maxHeight: 420, overflowY: 'auto' }} tabIndex={exits.length > 1 ? 0 : undefined}>
      {exits.map(exit => (
        <section key={exit.id} style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14, margin: '4px 0 10px' }}>
            <b><bdi>{exit.name}</bdi> · <bdi>{exit.dept}</bdi></b>
            <span style={small}>{L(`${exit.parts.filter(p => p.done).length} of 4 done`, `أُنجز ${exit.parts.filter(p => p.done).length} من 4`)}</span>
          </div>
          {exit.parts.map(p => {
            const [en, ar, team, teamAr] = PART[p.part], [bg, fg] = LOOK[p.done ? 'ok' : p.late ? 'cr' : 'at'];
            const days = `${p.days} ${p.days === 1 ? 'day' : 'days'}`;
            return (
              <div key={p.part} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: '1px solid #E6E2D6' }}>
                <div style={{ flex: 1, minWidth: 0, fontSize: 13 }}><b>{L(en, ar)}{p.held ? `: ${p.held}` : ''}</b><div style={small}>{L(team, teamAr)}</div></div>
                <span style={{ fontSize: 12, fontWeight: 700, borderRadius: 20, padding: '4px 11px', whiteSpace: 'nowrap', background: bg, color: fg }}>
                  {p.done ? L('Done', 'تم') : p.late ? L(`Late, ${days}`, `متأخر، الأيام: ${p.days}`) : p.days ? L(`Waiting ${days}`, `بالانتظار، الأيام: ${p.days}`) : L('Waiting', 'بالانتظار')}
                </span>
              </div>
            );
          })}
        </section>
      ))}
      <a href="/hr/onboarding?legacy=1" style={{ fontSize: 13, fontWeight: 700, color: '#005172' }}>{L('Record a finished part', 'سجّل جزءًا منجزًا')}</a>
    </div>
  );
}

export default function HrOnboardingV2({ employees, requests }: { employees: Employee[]; requests: HRServiceRequest[] }) {
  const { lang } = useERP();
  const L: Say = (en, ar) => lang === 'ar' ? ar : en;
  const [exits, setExits] = useState<ExitCheck[] | null | string>(null);
  useEffect(() => {
    let live = true;
    apiJson<{ exits: ExitCheck[] }>('/api/hr/lifecycle').then(data => { if (live) setExits(data.exits || []); })
      .catch(cause => { if (live) setExits(cause instanceof Error ? cause.message : 'The checklist could not be read.'); });
    return () => { live = false; };
  }, [requests]);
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
      <article key="chk" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 11l2 2 4-5"/><circle cx="12" cy="12" r="9"/></svg></span><div><h3>Exit checklist</h3><p>{L('What must be finished before the last day', 'ما يجب إنجازه قبل آخر يوم عمل')}</p></div></header><ExitList exits={exits} L={L} /></article>,
    ],
    idOf: r => r.id,
    statusOf: r => r.status,
    searchText: r => [r.name,r.department,r.role,r.status].join(' '),
  };
  return <ProtoV2 label="Onboarding & Exit"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
