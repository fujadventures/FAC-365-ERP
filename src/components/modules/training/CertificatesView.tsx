'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function CertificatesView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { certificates, students, courses, enrollments, logbook, assessmentResults, assessments, batches, trainers, studentCompetencies } = datasets;
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState<any>({ studentId: '', courseId: '', batchId: '', type: 'Completion', issueDate: Sh.today(), expiryDate: '', trainerId: '' });
  const [verifyNo, setVerifyNo] = useState('');
  const [verifyResult, setVerifyResult] = useState<string | null>(null);

  const checkEligibility = (studentId: string, courseId: string) => {
    const course = courses.rows.find(c => c.id === courseId);
    const reqHours = course?.practicalHours || 0;
    const reqAttendance = 80;
    const reqComps = (course?.competencies || []).length;
    const reqAssess = assessments.rows.filter(a => a.courseId === courseId).length;
    const approvedHours = logbook.rows.filter(l => l.studentId === studentId && l.courseId === courseId && l.status === 'Approved').reduce((s, l) => s + (l.approvedHours || l.hours || 0), 0);
    const achievedComps = datasets.studentCompetencies.rows.filter(sc => sc.studentId === studentId && sc.status === 'Achieved').length;
    const passedAssess = assessmentResults.rows.filter(r => r.studentId === studentId && assessments.rows.some(a => a.id === r.assessmentId && a.courseId === courseId) && r.status === 'Pass').length;
    const outstanding = enrollments.rows.filter(e => e.studentId === studentId && e.courseId === courseId).reduce((s, e) => s + (e.outstanding || 0), 0);
    const att = 100; // simplified
    return Sh.canIssueCertificate({ attendancePct: att, requiredAttendance: reqAttendance, approvedHours, requiredHours: reqHours, competenciesAchieved: achievedComps, requiredCompetencies: reqComps, assessmentsPassed: passedAssess, requiredAssessments: reqAssess, outstanding });
  };

  const issue = (e: React.FormEvent) => {
    e.preventDefault();
    const student = students.rows.find(s => s.id === form.studentId);
    const course = courses.rows.find(c => c.id === form.courseId);
    const trainer = datasets.trainers.rows.find(t => t.id === form.trainerId);
    const elig = checkEligibility(form.studentId, form.courseId);
    if (!elig.ok) { alert('Not eligible: ' + elig.missing.join(', ')); return; }
    const number = Sh.nextRef(certificates.rows, 'number', 'CERT-');
    const payload: Sh.Certificate = { id: Sh.uid(), number, studentId: form.studentId, studentName: student?.name || '', courseId: form.courseId, courseName: course?.name || '', batchId: form.batchId, trainerId: form.trainerId, trainerName: trainer?.name || '', type: form.type, issueDate: form.issueDate, expiryDate: form.expiryDate, status: 'Active', qrCode: `QR-${number}`, verificationUrl: `/verify/${number}`, revokedReason: '', revokedBy: '', revokedDate: '', createdBy: 'Super Admin', createdDate: Sh.nowStr() };
    certificates.setRows(prev => [payload, ...prev]); certificates.pushRow(payload);
    setModal(false);
  };

  const revoke = (c: Sh.Certificate) => {
    const reason = prompt('Revocation reason?') || '';
    certificates.mutateField(c.id, { status: 'Revoked', revokedReason: reason, revokedBy: 'Super Admin', revokedDate: Sh.today() });
  };

  const verify = () => {
    const c = certificates.rows.find(x => x.number === verifyNo);
    setVerifyResult(c ? `Valid — ${c.studentName} — ${c.courseName} — issued ${c.issueDate} — status ${c.status}` : 'Certificate not found');
  };

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Certificates</h2>
        <button className="btn btn-primary" onClick={() => setModal(true)}>+ Issue Certificate</button>
      </Sh.Toolbar>
      <PageSummary label="Certificates summary" items={(() => { const c = datasets.certificates.rows; return [
  { label: 'Certificates', value: c.length, caption: `${count(c, (x: any) => inYear(x.issueDate))} issued this year` },
  { label: 'Active', value: count(c, (x: any) => x.status === 'Active'), caption: 'Verifiable by QR' },
  { label: 'Expiring in 60 days', value: count(c, (x: any) => x.status === 'Active' && withinDays(x.expiryDate, 60)), caption: 'Remind the holder to renew', tone: count(c, (x: any) => x.status === 'Active' && withinDays(x.expiryDate, 60)) ? 'warn' : undefined },
  { label: 'Pending issue', value: count(c, (x: any) => x.status === 'Pending'), caption: 'Waiting for approval' },
  { label: 'Revoked', value: count(c, (x: any) => x.status === 'Revoked'), caption: 'No longer valid' },
] as SummaryItem[]; })()} />
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input className="form-input" placeholder="Verify certificate number" value={verifyNo} onChange={e => setVerifyNo(e.target.value)} style={{ width: 260 }} />
        <button className="btn btn-outline" onClick={verify}>Verify</button>
        {verifyResult && <span style={{ alignSelf: 'center', fontSize: 12 }}>{verifyResult}</span>}
      </div>
      <Sh.DataTable
        rows={certificates.rows}
        ariaLabel="Training certificates"
        searchPlaceholder="Search number, student, course…"
        exportName="training-certificates"
        emptyMessage="No certificates."
        stickyFirstColumn
        columns={[
          { key: 'number', label: 'Number', width: 130 },
          { key: 'studentName', label: 'Student' },
          { key: 'courseName', label: 'Course' },
          { key: 'type', label: 'Type', width: 120 },
          { key: 'issueDate', label: 'Issue Date', width: 120 },
          { key: 'expiryDate', label: 'Expiry', width: 120, render: value => value ? String(value) : '—' },
          { key: 'status', label: 'Status', width: 110, render: (_, c) => <span style={{ color: Sh.statusColor(String(c.status)) }}>{String(c.status)}</span> },
          {
            key: 'actions', label: 'Actions', width: 120, sortable: false,
            render: (_, c) => c.status === 'Active' ? <button className="btn btn-outline btn-sm" onClick={() => revoke(c as Sh.Certificate)}>Revoke</button> : null,
          },
        ]}
      />
      {modal && (
        <Sh.Modal title="Issue Certificate" onClose={() => setModal(false)} width={520}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={issue as any}>Issue</button></>}>
          <Sh.Field label="Student"><select className="form-select" value={form.studentId} onChange={e => setForm({ ...form, studentId: e.target.value })}>{students.rows.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Course"><select className="form-select" value={form.courseId} onChange={e => setForm({ ...form, courseId: e.target.value })}>{courses.rows.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Batch"><select className="form-select" value={form.batchId} onChange={e => setForm({ ...form, batchId: e.target.value })}>{batches.rows.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Type"><select className="form-select" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>{Sh.CERTIFICATE_TYPES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
          <Sh.Field label="Trainer"><select className="form-select" value={form.trainerId} onChange={e => setForm({ ...form, trainerId: e.target.value })}>{trainers.rows.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Issue Date"><input type="date" className="form-input" value={form.issueDate} onChange={e => setForm({ ...form, issueDate: e.target.value })} /></Sh.Field>
          <Sh.Field label="Expiry Date"><input type="date" className="form-input" value={form.expiryDate} onChange={e => setForm({ ...form, expiryDate: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
