'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { PerformanceReview } from '@/types';

const TONE: Record<string, Tone> = { Excellent: 'ok', Good: 'in', Average: 'at', 'Needs Improvement': 'cr' };

export default function HrPerformanceV2({ rows, onNew }: { rows: PerformanceReview[]; onNew: () => void }) {
  const data = useMemo(() => rows || [], [rows]);
  const config: PageConfig<PerformanceReview> = {
    title: 'Performance',
    purpose: 'Performance reviews and ratings.',
    crumb: 'Performance',
    home: { label: 'HR', href: '/hr' },
    icon: 'chart',
    listTitle: 'Performance Reviews',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'empName', label: 'Employee', kind: 'person' },
      { key: 'dept', label: 'Department' },
      { key: 'reviewPeriod', label: 'Review Period', value: r => String((r as any).reviewPeriod || (r as any).period || '—') },
      { key: 'score', label: 'Score %', kind: 'num', value: r => String((r as any).score ?? '—') },
      { key: 'rating', label: 'Rating', kind: 'status', value: r => String((r as any).rating || '—') },
      { key: 'achieved', label: 'Achieved', value: r => String((r as any).achieved ?? (r as any).achievements ?? '—') },
      { key: 'targets', label: 'Targets', value: r => String((r as any).targets ?? (r as any).goals ?? '—') },
      { key: 'reviewedBy', label: 'Reviewed By', value: r => String((r as any).reviewedBy || (r as any).reviewer || '—') },
      { key: 'reviewDate', label: 'Review Date', kind: 'date', value: r => String((r as any).reviewDate || (r as any).date || '') },
      { key: 'feedback', label: 'Feedback', value: r => String((r as any).feedback || '—') },
      { key: 'notes', label: 'Notes', value: r => String((r as any).notes || (r as any).comments || '—') },
    ],
    statusTone: TONE,
    kpis: rs => [
      { label: 'Excellent', value: String(rs.filter(r => (r as any).rating === 'Excellent').length), note: 'Top rating', tone: 'ok' as Tone, icon: 'star' as const },
      { label: 'Good', value: String(rs.filter(r => (r as any).rating === 'Good').length), note: 'Good rating', tone: 'in' as Tone, icon: 'check' as const },
      { label: 'Average', value: String(rs.filter(r => (r as any).rating === 'Average').length), note: 'Average', tone: 'at' as Tone, icon: 'chart' as const },
      { label: 'Needs Improv.', value: String(rs.filter(r => (r as any).rating === 'Needs Improvement').length), note: 'Needs support', tone: 'cr' as Tone, icon: 'alert' as const },
    ],
    panels: rs => [
      <article key="guide" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 17l6-6 4 4 8-8"/></svg></span><div><h3>Ratings so far vs the guide</h3><p>Current distribution</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.length} review(s) recorded</div></article>,
      <article key="list" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 2l2.5 5 5.5.8-4 3.9.9 5.6-4.9-2.6L7.1 17.3 8 11.7 4 7.8 9.5 7z"/></svg></span><div><h3>Performance Reviews</h3><p>All reviews</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.filter(r=>String((r as any).rating||'')).length} rated</div></article>,
    ],
    onCreate: onNew,
    createLabel: 'New Review',
    idOf: r => String((r as any).id),
    statusOf: r => String((r as any).rating || '—'),
    searchText: r => [(r as any).empName,(r as any).dept,(r as any).rating,(r as any).reviewPeriod].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Performance"><PageV2 config={config} rows={data} /></ProtoV2>;
}
