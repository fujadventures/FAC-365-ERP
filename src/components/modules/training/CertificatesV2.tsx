'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { certStage, day, HEAD, num, OPEN_ENROLMENT, SAFETY_DUTIES, type Rec } from '@/lib/training-rules';
import { downloadCertificate } from '@/lib/training-certificate';
import { openMail } from '../events/useEvents';
import { REASON, saveFile, text } from '../marketing/useMarketing';
import { CardsView, dayText, plural, sum, type Saved } from '../projects/shared';
import { endAfter } from './parts';
import { fileHref, HOME, NO_ADDRESS, useTraining, webBase } from './useTraining';

/* Training · Certificates (14-Training--certificates.html). */

const TONE: Record<string, Tone> = { Valid: 'ok', 'Expiring soon': 'at', Expired: 'cr', Renewed: 'nu', Revoked: 'nu' };
const checkUrl = (address: unknown, cert: Rec) => { const base = webBase(address); return base ? `${base}/verify/${text(cert.code)}` : ''; };
/** The paper itself: our own certificate as a PDF, an outside one as the file that was uploaded. */
export async function certificateFile(cert: Rec, address: unknown, files: Rec[]): Promise<Saved> {
  if (cert.type === 'Outside') {
    const file = files.find(item => item.recordId === cert.id);
    if (!file) return { error: 'The file of this outside certificate is missing.' };
    saveFile(fileHref(file.id), text(file.name));
    return { message: 'Certificate downloaded' };
  }
  const url = checkUrl(address, cert);
  try {
    await downloadCertificate({ name: text(cert.studentName), course: text(cert.courseName), number: text(cert.number), issued: dayText(cert.issueDate), expires: day(cert.expiryDate) ? dayText(cert.expiryDate) : '', signedBy: text(cert.signedBy), trainer: text(cert.trainerName), checkUrl: url });
    return { message: url ? 'Certificate downloaded' : 'Downloaded without a QR code: save the web address in Training settings first.' };
  } catch { return { error: 'The certificate could not be created. Please try again.' }; }
}

export default function CertificatesV2() {
  const page = useTraining();
  const { data, today, year, month, save, head, everybody, courses } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const soon = data.settings.remindDays;
    const stage = (c: Rec) => certStage(c, today, soon);
    const next = (c: Rec) => data.enrollments.find(e => e.studentId === c.studentId && e.courseId === c.courseId && OPEN_ENROLMENT.includes(text(e.status)) && text(e.createdDate) > text(c.createdDate));
    const renewal = (c: Rec) => {
      const e = next(c);
      if (e && ['Expiring soon', 'Expired', 'Valid'].includes(stage(c))) return e.status === 'Enrolled' ? `Enrolled ${text(e.batchName) || 'online'}` : e.status === 'Waitlisted' ? 'Waitlisted' : text(e.status);
      if (stage(c) === 'Renewed') return 'Renewed';
      return c.type === 'Outside' ? 'Outside certificate · uploaded' : '—';
    };
    // Passed, and the certificate still has to be signed.
    const ready = data.enrollments.filter(e => e.status === 'Passed' && num(e.certMonths) && !data.certificates.some(c => c.enrollmentId === e.id));
    const readyLabel = (e: Rec) => `${text(e.studentName)} · ${text(e.courseName)} · passed ${dayText(e.passedAt, false)}${text(e.batchName) ? ` · ${text(e.batchName)}` : ''}`;
    const ALL = `Everyone who passed (${ready.length})`;
    const mail = async (c: Rec): Promise<Saved> => {
      const to = page.emailOf(c.studentId);
      if (!to) return { error: `No email is saved for ${text(c.studentName)}.` };
      const url = checkUrl(data.settings.address, c);
      if (c.type !== 'Outside' && !url) return { error: NO_ADDRESS };
      const made = await certificateFile(c, data.settings.address, data.files);
      if (made.error) return made;
      const opened = await openMail([to], `Your certificate · ${text(c.courseName)}`, `Dear ${text(c.studentName)},\n\nYour certificate ${text(c.number)} for ${text(c.courseName)} is attached (the file is in your downloads).${day(c.expiryDate) ? ` It is valid until ${dayText(c.expiryDate)}.` : ''}${c.type !== 'Outside' ? `\n\nAnyone can check it here:\n${url}` : ''}\n\nFujairah Adventures Centre · Training`);
      if (!opened.error) await save('certificates', { action: 'sent', id: c.id });
      return opened.error ? opened : { message: 'Your mail app is open. Attach the downloaded certificate and press Send there.' };
    };
    const upload: FormField[] = [
      { name: 'who', label: 'Holder', kind: 'select', options: everybody.all, required: true }, { name: 'course', label: 'Certificate', kind: 'select', options: data.courses.filter(c => c.status !== 'Archived').map(c => courses.label(c.id)), required: true }, { name: 'number', label: 'Certificate number', required: true }, { name: 'issuer', label: 'Who issued it', required: true },
      { name: 'issued', label: 'Issued', kind: 'date', required: true }, { name: 'expires', label: 'Expires', kind: 'date' }, { name: 'files', label: 'Certificate file', kind: 'file', required: true, wide: true },
    ];
    return {
      title: 'Certificates', purpose: `Training · every certificate with expiry. Renewal enrolment starts ${soon} days before expiry; a QR code lets anyone check it is real`, crumb: 'Certificates', home: HOME, icon: 'award', titleFirst: true, onRefresh: page.reload,
      note: `An expired ${SAFETY_DUTIES.slice(0, -1).join(', ')} or ${SAFETY_DUTIES[SAFETY_DUTIES.length - 1]} certificate removes the person from that task on the roster until renewed.`,
      notes: ready.length ? [{ text: `${plural(ready.length, 'person').replace('persons', 'people')} passed and ${ready.length === 1 ? 'waits' : 'wait'} for a certificate: ${ready.slice(0, 3).map(e => text(e.studentName)).join(', ')}${ready.length > 3 ? '…' : ''}. The ${page.seatName(HEAD)} issues it.`, tone: 'at' }] : [],
      idOf: c => text(c.id), detailRef: c => text(c.number), detailTitle: c => text(c.studentName), statusOf: c => text(c.status), stageOf: stage, statusTone: TONE, dateOf: c => text(c.issueDate), searchText: c => `${text(c.studentName)} ${text(c.courseName)} ${text(c.number)} ${text(c.group)}`,
      listTitle: 'Certificates', emptyText: 'No certificate yet.',
      columns: [
        { key: 'studentName', label: 'Holder', kind: 'person' }, { key: 'courseName', label: 'Certificate' }, { key: 'number', label: 'Number', kind: 'ref' }, { key: 'issueDate', label: 'Issued', kind: 'date', value: c => dayText(c.issueDate) },
        { key: 'expiryDate', label: 'Expires', kind: 'date', value: c => day(c.expiryDate) ? dayText(c.expiryDate) : 'No expiry' }, { key: 'renewal', label: 'Renewal', value: renewal }, { key: 'status', label: 'Status', kind: 'status', value: stage, tone: c => TONE[stage(c)] },
      ],
      kpis: () => {
        const valid = data.certificates.filter(c => ['Valid', 'Expiring soon'].includes(stage(c)));
        const ending = data.certificates.filter(c => stage(c) === 'Expiring soon');
        const old = data.certificates.filter(c => stage(c) === 'Expired');
        const made = data.certificates.filter(c => c.type !== 'Outside' && day(c.issueDate).startsWith(month));
        const outside = valid.filter(c => c.type === 'Outside').length;
        const checks = sum(data.checks.filter(c => day(c.date).startsWith(year)), c => num(c.count));
        return [
          { label: 'Valid certificates', value: String(valid.length), note: plural(new Set(valid.map(c => c.studentId)).size, 'trainee'), tone: valid.length ? 'ok' : 'nu', icon: 'award', tab: 'Valid' },
          { label: `Expiring in ${soon} days`, value: String(ending.length), note: `${ending.filter(next).length} enrolled already`, tone: ending.length ? 'at' : 'ok', icon: 'clock', tab: 'Expiring soon' },
          { label: 'Expired', value: String(old.length), note: old.length ? 'Staff cannot work that task' : 'None', tone: old.length ? 'cr' : 'ok', icon: 'alert', tab: 'Expired' },
          { label: 'Issued this month', value: String(made.length), note: `${made.filter(c => c.sentAt).length} sent by email`, tone: made.length ? 'in' : 'nu', icon: 'mail' },
          { label: 'Outside certificates', value: String(outside), note: 'Uploaded and valid', tone: outside ? 'in' : 'nu', icon: 'file' },
          { label: `Checked by QR · ${year}`, value: String(checks), note: checks ? 'Times somebody checked' : 'Nobody checked yet', tone: checks ? 'in' : 'nu', icon: 'qr' },
        ];
      },
      tabs: ['Valid', 'Expiring soon', 'Expired'].map(label => ({ label, match: (c: Rec) => stage(c) === label })),
      views: [{ label: 'Cards', render: (rows, open) => <CardsView rows={rows} open={open} face={c => ({ id: text(c.id), title: text(c.studentName), ref: text(c.number), status: stage(c), tone: TONE[stage(c)], lines: [['Certificate', text(c.courseName)], ['Issued', dayText(c.issueDate)], ['Expires', day(c.expiryDate) ? dayText(c.expiryDate) : 'No expiry'], ['Renewal', renewal(c)]] })} /> }],
      filters: [{ key: 'course', label: 'Certificate', value: c => text(c.courseName) }, { key: 'group', label: 'Department', value: c => text(c.group) || '—' }],
      flow: ['Passed', 'Certificate issued', `Reminder at ${soon} days`, 'Renewed'], flowStage: c => stage(c) === 'Renewed' ? 'Renewed' : stage(c) === 'Revoked' ? '' : ['Expiring soon', 'Expired'].includes(stage(c)) ? `Reminder at ${soon} days` : 'Certificate issued',
      extraButtons: [
        { label: 'Upload outside certificate', icon: 'upload', form: { title: 'Upload outside certificate', submit: 'Upload', sections: [{ legend: 'Certificate', fields: upload }], onValue: (name, v) => { const until = name === 'course' || name === 'issued' ? endAfter(v.issued || '', page.course(courses.id(v.course))?.validMonths) : ''; return until && !v.expires ? { expires: until } : {} as Record<string, string>; }, hint: () => <p className="fnote">Look at the paper before you upload it. A newer certificate of the same kind replaces the old one.</p>, onSubmit: v => save('certificates', { ...v, action: 'upload', studentId: everybody.id(v.who), courseId: courses.id(v.course) }, 'Certificate uploaded') } },
        { label: 'Send renewal reminders', icon: 'bell', run: () => save('certificates', { action: 'remind' }) },
      ],
      ...(head ? { createLabel: 'Issue certificate', onCreate: () => undefined } : {}),
      form: {
        title: 'Issue certificate', submit: 'Issue', flowNote: 'Passed → Certificate issued → Reminder → Renewed', sections: [{ legend: 'Certificate', fields: [{ name: 'who', label: 'Holder and course', kind: 'select', options: [...(ready.length > 1 ? [ALL] : []), ...ready.map(readyLabel)], required: true, wide: true }, { name: 'issued', label: 'Issued', kind: 'date', required: true }] }],
        hint: v => { const e = ready.find(item => readyLabel(item) === v.who); const until = e ? endAfter(v.issued || '', page.course(e.courseId)?.validMonths) : ''; return <p className="fnote">{!ready.length ? 'Nobody waits for a certificate. Only people who passed, came to enough days and paid are listed.' : until ? `Valid until ${dayText(until)}. The number and the QR code are made by the ERP.` : 'The expiry date, the number and the QR code are made by the ERP.'}</p>; },
        onSubmit: v => save('certificates', { action: 'issue', issued: v.issued, ids: v.who === ALL ? ready.map(e => e.id) : ready.filter(e => readyLabel(e) === v.who).map(e => e.id) }),
      },
      downloadRow: c => certificateFile(c, data.settings.address, data.files),
      actions: [
        { label: 'Download PDF', tone: 'primary', show: c => stage(c) !== 'Revoked', run: c => certificateFile(c, data.settings.address, data.files) },
        { label: 'Send by email', show: c => stage(c) !== 'Revoked', run: mail },
        { label: 'Remind the holder', show: c => ['Expiring soon', 'Expired'].includes(stage(c)), run: c => save('certificates', { action: 'remind', ids: [c.id] }) },
        { label: 'Revoke', tone: 'danger', show: c => head && stage(c) !== 'Revoked', ask: { title: 'Revoke certificate', submit: 'Revoke', note: 'The check page will say that this certificate is no longer valid.', fields: REASON }, run: (c, v) => save('certificates', { ...v, action: 'revoke', id: c.id }, 'Certificate revoked') },
      ],
      ...page.extras(),
      more: c => [
        ['Verify', c.type === 'Outside' ? 'Checked by the Training team from the uploaded paper' : checkUrl(data.settings.address, c) ? 'QR on the certificate opens a check page' : NO_ADDRESS], ['Signed by', text(c.signedBy) || '—'], ...(text(c.trainerName) ? [['Trainer', text(c.trainerName)] as [string, string]] : []),
        ['Department / company', text(c.group) || '—'], ['Duty', text(c.duty) || '—'], ...(c.sentAt ? [['Email opened', dayText(c.sentAt)] as [string, string]] : []), ...(c.remindedAt ? [['Last reminder', dayText(c.remindedAt)] as [string, string]] : []), ...(text(c.revokedReason) ? [['Revoked', `${text(c.revokedReason)} · ${dayText(c.revokedDate)}`] as [string, string]] : []),
      ],
    };
  }, [page, data, today, year, month, save, head, everybody, courses]);

  return <ProtoV2 label="Certificates"><PageV2 config={config} rows={data.certificates} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
