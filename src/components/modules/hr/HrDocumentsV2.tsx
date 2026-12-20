'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

type Doc = any;
const TONE: Record<string, Tone> = { Valid: 'ok', 'Expiring Soon': 'at', Expired: 'cr', 'No Expiry': 'nu' };

function daysLeft(d?: string) {
  if (!d) return '—';
  const t = Date.parse(d);
  if (!Number.isFinite(t)) return '—';
  const days = Math.ceil((t - Date.now()) / 86400000);
  if (days < 0) return `${Math.abs(days)} days overdue`;
  return `${days} days`;
}

export default function HrDocumentsV2({ documents, onNew }: { documents: Doc[]; onNew: () => void }) {
  const rows = useMemo(() => (documents || []) as Doc[], [documents]);
  const config: PageConfig<Doc> = {
    title: 'Documents & Compliance',
    purpose: 'Employee documents, expiries and renewals.',
    crumb: 'Documents',
    home: { label: 'HR', href: '/hr' },
    icon: 'file',
    listTitle: 'Employee Documents',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'empName', label: 'Employee', kind: 'person', value: r => String(r.empName || r.employeeName || '—') },
      { key: 'name', label: 'Document', kind: 'ref', value: r => String(r.name || r.type || r.documentType || '—') },
      { key: 'number', label: 'Number', value: r => String(r.number || r.documentNumber || '—') },
      { key: 'expires', label: 'Expires', kind: 'date', value: r => String(r.expires || r.expiryDate || '') },
      { key: 'timeLeft', label: 'Time Left', value: r => daysLeft(r.expires || r.expiryDate) },
      { key: 'fee', label: 'Fee', value: r => r.fee ? `AED ${Number(r.fee).toLocaleString('en-US')}` : '—' },
      { key: 'status', label: 'Status', kind: 'status', value: r => String(r.status || 'Valid') },
      { key: 'effect', label: 'Effect if expired', value: r => String(r.effect || r.impact || '—') },
    ],
    statusTone: TONE,
    kpis: rs => [
      { label: 'Documents on File', value: String(rs.length), note: 'All documents', tone: 'ok' as const, icon: 'file' as const },
      { label: 'Employees With Files', value: String(new Set(rs.map(r => r.empId || r.empName)).size), note: 'Have documents', tone: 'in' as const, icon: 'user' as const },
      { label: 'Valid', value: String(rs.filter(r => r.status === 'Valid').length), note: 'Current', tone: 'ok' as const, icon: 'check' as const },
      { label: 'Expiring Soon', value: String(rs.filter(r => r.status === 'Expiring Soon').length), note: 'Needs renewal', tone: 'at' as const, icon: 'clock' as const },
      { label: 'Expired', value: String(rs.filter(r => r.status === 'Expired').length), note: 'Action needed', tone: 'cr' as const, icon: 'alert' as const },
      { label: 'No Expiry', value: String(rs.filter(r => r.status === 'No Expiry' || !r.expires).length), note: 'No expiry date', tone: 'nu' as const, icon: 'file' as const },
    ],
    tabs: [
      { label: 'Expiring', match: r => r.status === 'Expiring Soon' || r.status === 'Expired' },
      { label: 'All Documents', match: () => true },
    ],
    panels: rs => [
      <article key="renew" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span><div><h3>Renewals due</h3><p>Expiring and expired</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.filter(r=>r.status==='Expiring Soon'||r.status==='Expired').length} need attention</div></article>,
      <article key="folders" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 7h7l2 2h9v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg></span><div><h3>Employee Document Folders</h3><p>By employee</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{new Set(rs.map(r=>r.empId||r.empName)).size} employee(s)</div></article>,
    ],
    onCreate: onNew,
    createLabel: 'Add Document',
    idOf: r => String(r.id || Math.random()),
    statusOf: r => String(r.status || 'Valid'),
    searchText: r => [r.empName,r.name,r.number,r.status].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Documents & Compliance"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
