'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { JobPosting } from '@/types';

const TONE: Record<string, Tone> = { Open: 'ok', Closed: 'nu', 'On Hold': 'at' };

export default function HrRecruitmentV2({ rows, onNew, onEdit }: { rows: JobPosting[]; onNew: () => void; onEdit: (r: JobPosting) => void }) {
  const data = useMemo(() => rows || [], [rows]);
  const config: PageConfig<JobPosting> = {
    title: 'Recruitment',
    purpose: 'Open roles and hiring progress.',
    crumb: 'Recruitment',
    home: { label: 'HR', href: '/hr' },
    icon: 'user',
    listTitle: 'Job Openings',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'title', label: 'Job Title', kind: 'ref' },
      { key: 'department', label: 'Department' },
      { key: 'type', label: 'Employment Type', value: r => String((r as any).type || (r as any).employmentType || '—') },
      { key: 'openings', label: 'Openings', kind: 'num', value: r => String((r as any).openings ?? 0) },
      { key: 'status', label: 'Status', kind: 'status' },
      { key: 'postedDate', label: 'Posted Date', kind: 'date', value: r => String((r as any).postedDate || '') },
      { key: 'candidates', label: 'Candidates', kind: 'num', value: r => String((r as any).candidates ?? (r as any).applicants ?? 0) },
      { key: 'experience', label: 'Experience', value: r => String((r as any).experience || '—') },
      { key: 'salaryRange', label: 'Salary Range', value: r => String((r as any).salaryRange || '—') },
      { key: 'description', label: 'Description', value: r => String((r as any).description || '—') },
      { key: 'skills', label: 'Required Skills', value: r => Array.isArray((r as any).requiredSkills) ? (r as any).requiredSkills.join(', ') : String((r as any).skills || '—') },
    ],
    statusTone: TONE,
    kpis: rs => [
      { label: 'Open jobs', value: String(rs.filter(r => r.status === 'Open').length), note: 'Currently hiring', tone: 'ok' as Tone, icon: 'user' as const },
      { label: 'Openings', value: String(rs.reduce((s, r) => s + Number((r as any).openings || 0), 0)), note: 'Total openings', tone: 'in' as Tone, icon: 'grid' as const },
      { label: 'On hold', value: String(rs.filter(r => r.status === 'On Hold').length), note: 'Paused', tone: 'at' as Tone, icon: 'clock' as const },
      { label: 'Closed', value: String(rs.filter(r => r.status === 'Closed').length), note: 'Closed roles', tone: 'nu' as Tone, icon: 'check' as const },
    ],
    tabs: [
      { label: 'Open', match: r => r.status === 'Open' },
      { label: 'Closed', match: r => r.status === 'Closed' },
      { label: 'On Hold', match: r => r.status === 'On Hold' },
    ],
    panels: rs => [
      <article key="fill" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 17l6-6 4 4 8-8"/></svg></span><div><h3>Open places filled</h3><p>Hiring progress</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.filter(r=>r.status==='Open').length} open roles</div></article>,
      <article key="jobs" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10" cy="10" r="7"/><path d="M10 6v8M6 10h8"/></svg></span><div><h3>Job Openings</h3><p>All postings</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.length} total postings</div></article>,
      <article key="cands" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="8" cy="7" r="3"/><path d="M2 17c0-3 2.5-5 6-5s6 2 6 5"/></svg></span><div><h3>Candidates</h3><p>Applications</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>See candidate list in legacy view</div></article>,
    ],
    actions: [{ label: 'Edit', tone: 'secondary', run: r => onEdit(r) }],
    onCreate: onNew,
    createLabel: 'New Job',
    idOf: r => String((r as any).id),
    statusOf: r => String(r.status || 'Open'),
    searchText: r => [r.title, r.department, (r as any).type, r.status].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Recruitment"><PageV2 config={config} rows={data} /></ProtoV2>;
}
