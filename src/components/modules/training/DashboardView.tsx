'use client';
import EnterpriseDashboard, { type DashboardAction, type PendingItem } from '@/components/ui/EnterpriseDashboard';
import React from 'react';
import * as Sh from '../training/shared';
import { DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";
import { Button } from '@/components/ui/FAC360Buttons';


export default function DashboardView({ datasets, setTab }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const d = datasets;
  const hasCourses = d.courses.rows.length > 0;
  const hasLogbook = d.logbook.rows.length > 0;
  const hasStudents = d.students.rows.length > 0;
  const nationalityCounts = d.students.rows.reduce<Record<string, number>>((counts, student) => {
    const group = Sh.nationalityGroup(student.nationality);
    counts[group] = (counts[group] || 0) + 1;
    return counts;
  }, {});
  const nationalityTotal = d.students.rows.length;

  /* ─── Shell attention list + navigation from live records ─── */
  const pendingItems: PendingItem[] = [
    ...d.logbook.rows.filter(l => l.status === 'Submitted' || l.status === 'In Review').slice(0, 2).map(l => ({
      id: `lb-${l.id}`, title: `${l.studentName} · ${l.courseName}`, refNo: l.id,
      owner: l.studentName, submitted: l.activityDate, status: l.status,
      onClick: () => setTab('logbook'),
    })),
    ...d.certificates.rows.filter(c => c.status === 'Pending').slice(0, 2).map(c => ({
      id: `cert-${c.id}`, title: `${c.studentName} · ${c.courseName}`, refNo: c.number,
      owner: c.studentName, due: c.expiryDate, status: c.status,
      onClick: () => setTab('certificates'),
    })),
    ...d.invoices.rows.filter(i => i.outstanding > 0).slice(0, 1).map(i => ({
      id: `inv-${i.id}`, title: `${i.invoiceNo} · ${i.studentName}`, refNo: i.invoiceNo,
      owner: i.studentName, due: i.dueDate, status: i.status,
      onClick: () => setTab('finance'),
    })),
  ];

  const quickActions: DashboardAction[] = [
    { label: 'Courses', onClick: () => setTab('courses'), primary: true, tone: 'teal' },
    { label: 'Students', onClick: () => setTab('students') },
    { label: 'Logbook', onClick: () => setTab('logbook'), tone: 'orange' },
    { label: 'Assessments', onClick: () => setTab('assessments'), tone: 'green' },
    { label: 'Certificates', onClick: () => setTab('certificates') },
    { label: 'Reports', onClick: () => setTab('reports') },
  ];

  return (
    <DashboardSurface><div>
      <EnterpriseDashboard
        department="Training"
        sources={{courses:d.courses.rows,students:d.students.rows,logbook:d.logbook.rows,sessions:[...d.classroom.rows,...d.practical.rows],assessments:d.assessments.rows,invoices:d.invoices.rows,certificates:d.certificates.rows}}
        scope="Current module records"
        description="Training manages courses, learners, practical logbooks, assessments and certifications. All figures come from the live training datasets."
        pending={pendingItems}
        quickActions={quickActions}
      />
      {(hasCourses || hasLogbook || hasStudents) && <MoreAnalysis>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,320px),1fr))', gap: 12 }}>
        {hasStudents && <Sh.Panel title="Student nationalities" action={<Button size="sm" onClick={() => setTab('reports')}>Full report →</Button>}>
          {([
            ['Emirati', 'UAE nationals (Emirati)', '#005172'],
            ['GCC', 'GCC nationals', '#006B97'],
            ['Arab', 'Other Arab nationals', '#A85622'],
            ['Other', 'Other nationalities', '#6B7280'],
            ['Not recorded', 'Not recorded', '#C53030'],
          ] as const).filter(([key]) => key !== 'Not recorded' || nationalityCounts[key]).map(([key, label, color]) => {
            const value = nationalityCounts[key] || 0;
            const pct = nationalityTotal ? Math.round((value / nationalityTotal) * 100) : 0;
            return (
              <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: 12 }}>
                <span style={{ flex: 1 }}>{label}</span>
                <div style={{ width: 70, height: 5, background: 'rgba(0,0,0,0.06)', borderRadius: 3, overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: color }} />
                </div>
                <b style={{ width: 24, textAlign: 'right', color }}>{value}</b>
              </div>
            );
          })}
          <div style={{ borderTop: '1px dashed var(--border)', marginTop: 4, paddingTop: 4, fontSize: 12, color: 'var(--text-sub)' }}>
            {nationalityTotal} registered students
          </div>
        </Sh.Panel>}
        {hasCourses && <Sh.Panel title="Recent Courses">
          <Sh.DataTable
            rows={d.courses.rows.slice(0, 8)}
            ariaLabel="Recent courses"
            toolbar={false}
            searchable={false}
            columnControl={false}
            densityToggle={false}
            pageSize={0}
            defaultDense
            emptyMessage="No courses."
            columns={[
              { key: 'code', label: 'Code', width: 110 },
              { key: 'name', label: 'Name' },
              { key: 'status', label: 'Status', width: 110, render: (_, c) => <span style={{ color: Sh.statusColor(String(c.status)) }}>{String(c.status)}</span> },
              { key: 'enrolledCount', label: 'Enrolled', width: 110, align: 'right', render: (_, c) => `${c.enrolledCount}/${c.capacity}` },
            ]}
          />
        </Sh.Panel>}
        {hasLogbook && <Sh.Panel title="Recent Logbook Submissions">
          <Sh.DataTable
            rows={d.logbook.rows.slice(0, 8)}
            ariaLabel="Recent logbook submissions"
            toolbar={false}
            searchable={false}
            columnControl={false}
            densityToggle={false}
            pageSize={0}
            defaultDense
            emptyMessage="No logbook entries."
            columns={[
              { key: 'studentName', label: 'Student' },
              { key: 'courseName', label: 'Course' },
              { key: 'hours', label: 'Hours', width: 90, align: 'right', numeric: true },
              { key: 'status', label: 'Status', width: 120, render: (_, l) => <span style={{ color: Sh.statusColor(String(l.status)) }}>{String(l.status)}</span> },
            ]}
          />
        </Sh.Panel>}
      </div>
      </MoreAnalysis>}
    </div></DashboardSurface>
  );
}

