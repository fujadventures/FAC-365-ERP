'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { PerformanceReview } from '@/types';

const TONE: Record<string, Tone> = { Excellent: 'ok', Good: 'in', Average: 'at', 'Needs Improvement': 'cr' };

/** The month the review is about, not the day it was written. */
const periodOf = (r: PerformanceReview) => (r.year && r.month ? `${r.year}-${String(r.month).padStart(2, '0')}` : '—');

export default function HrPerformanceV2({ rows, onNew, onEdit }: { rows: PerformanceReview[]; onNew?: () => void; onEdit?: (review: PerformanceReview) => void }) {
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
      { key: 'reviewPeriod', label: 'Review Period', value: periodOf },
      { key: 'kpiScore', label: 'Score %', kind: 'num' },
      { key: 'rating', label: 'Rating', kind: 'status' },
      { key: 'targetsAchieved', label: 'Achieved', kind: 'num' },
      { key: 'targetsTotal', label: 'Targets', kind: 'num' },
      { key: 'reviewedBy', label: 'Reviewed By' },
      { key: 'reviewDate', label: 'Review Date', kind: 'date' },
      { key: 'managerFeedback', label: 'Feedback', value: r => r.managerFeedback || '—' },
      { key: 'description', label: 'Notes', value: r => r.description || '—' },
    ],
    statusTone: TONE,
    kpis: rs => [
      { label: 'Excellent', value: String(rs.filter(r => r.rating === 'Excellent').length), note: 'Top rating', tone: 'ok' as Tone, icon: 'star' as const },
      { label: 'Good', value: String(rs.filter(r => r.rating === 'Good').length), note: 'Good rating', tone: 'in' as Tone, icon: 'check' as const },
      { label: 'Average', value: String(rs.filter(r => r.rating === 'Average').length), note: 'Average', tone: 'at' as Tone, icon: 'chart' as const },
      { label: 'Needs Improv.', value: String(rs.filter(r => r.rating === 'Needs Improvement').length), note: 'Needs support', tone: 'cr' as Tone, icon: 'alert' as const },
    ],
    panels: rs => [
      <article key="guide" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 17l6-6 4 4 8-8"/></svg></span><div><h3>Ratings so far vs the guide</h3><p>Current distribution</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.length} review(s) recorded</div></article>,
      <article key="list" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 2l2.5 5 5.5.8-4 3.9.9 5.6-4.9-2.6L7.1 17.3 8 11.7 4 7.8 9.5 7z"/></svg></span><div><h3>Performance Reviews</h3><p>All reviews</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.filter(r=>String(r.rating||'')).length} rated</div></article>,
    ],
    onCreate: onNew,
    onEdit,
    createLabel: 'New Review',
    idOf: r => String(r.id),
    statusOf: r => String(r.rating || '—'),
    searchText: r => [r.empName, r.dept, r.rating, periodOf(r)].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Performance"><PageV2 config={config} rows={data} /></ProtoV2>;
}
