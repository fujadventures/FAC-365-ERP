'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, FormSection, PageConfig } from '@/components/proto-v2/types';
import { apiFetch } from '@/lib/api-client';
import { CHANGE_FIELDS, LEAVE_TYPES, LETTERS, MARITAL, RELATIONS } from '@/lib/hr-profile-rules';
import { inPeakSeason } from '@/lib/leave-policy';
import { navigateTo } from '@/lib/erp-routes';
import { useRouteSegment } from '@/lib/use-module-view';
import type { HrItem, HrPage } from '@/lib/workspace-hr';
import { Bars, dayText, daysBetween, money, Panel, plural, todayIso, type Values } from '../projects/shared';
import { HOME, useWorkspace } from './useWorkspace';

/* My workspace · My HR & Pay (02-My-workspace--my-hr.html), the same page as HR › My HR. It shows the signed-in person's own record only. */

const EMPTY: HrPage = {
  today: todayIso(), linked: true, id: '', name: '', items: [], balance: [], year: todayIso().slice(0, 4), counts: { lettersOpen: 0, ready: 0, toUpdate: 0, leaveWaiting: 0 }, lastPay: null, details: {}, changeOpen: false,
};
const API = '/api/hr/employee-profile';
const field = (name: string, more: Partial<FormField> = {}): FormField => ({ name, label: CHANGE_FIELDS[name], ...more });
const DETAILS: FormSection[] = [
  { legend: 'Contact', fields: [field('phone'), field('personalPhone'), field('personalEmail'), field('address', { wide: true })] },
  { legend: 'Emergency contact', fields: [field('emergencyName'), field('emergencyRelation', { kind: 'select', options: RELATIONS }), field('emergencyPhone')] },
  { legend: 'Papers', fields: [field('emiratesId'), field('emiratesIdExpiry', { kind: 'date' }), field('passportNo'), field('passportExpiry', { kind: 'date' }), field('visaNo'), field('visaExpiry', { kind: 'date' }), field('labourCardNo'), field('labourCardExpiry', { kind: 'date' }), field('insuranceNo'), field('insuranceExpiry', { kind: 'date' })] },
  { legend: 'Family', fields: [field('maritalStatus', { kind: 'select', options: MARITAL }), field('dependants', { kind: 'number' })] },
  { legend: 'Bank account', fields: [field('bankName'), field('iban')] },
];
const monthText = (month = '') => /^\d{4}-\d\d$/.test(month) ? new Date(month + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : month || '—';
const period = (row: HrItem) => row.month ? monthText(row.month) : row.from && row.to ? `${dayText(row.from)} to ${dayText(row.to)}` : row.to ? `Until ${dayText(row.to)}` : row.from ? dayText(row.from) : '—';
const amount = (row: HrItem) => row.days !== undefined ? plural(row.days, 'day') : row.pay !== undefined ? money(row.pay) : row.value || '—';

async function download(row: HrItem) {
  const answer = await apiFetch('/api/hr/documents/' + encodeURIComponent(row.docId || ''));
  if (!answer.ok) return { error: 'This document could not be opened.' };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await answer.blob());
  link.download = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(answer.headers.get('Content-Disposition') || '')?.[1] ?? encodeURIComponent(row.title));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return {};
}

export default function MyHrV2() {
  const page = useWorkspace('hr', EMPTY);
  const { data, send } = page;
  const { path, params } = useRouteSegment('hr');
  const wants = params.get('new');

  const config = useMemo<PageConfig<HrItem>>(() => {
    const { today, linked, balance, counts, lastPay, details, year } = data;
    const annual = balance.find(b => b.key === 'annual');
    const sick = balance.find(b => b.key === 'sick');
    const save = (body: object, message: string) => send(API, 'POST', { id: data.id, ...body }, message);
    const off = !linked ? 'Your account is not linked to an employee record.' : undefined;
    const bucketOf = (type: string) => balance.find(b => type.toLowerCase().startsWith(b.key));
    const leaveHint = (v: Values) => {
      if (!v.type || !v.from || !v.to || v.to < v.from) return null;
      const days = daysBetween(v.from, v.to) + 1;
      const left = bucketOf(v.type)?.left;
      if (left === undefined) return <p className="rnote at"><span>{`HR has not set your leave for ${year} yet. Ask HR first.`}</span></p>;
      return <><p className={`rnote${days > left ? ' cr' : ''}`}><span>{days > left ? `${plural(days, 'day')} asked, only ${left} left.` : `${plural(days, 'day')} asked, ${left - days} left after this.`}</span></p>{inPeakSeason(v.from, v.to) && <p className="rnote at"><span>{'15 Dec – 15 Jan is peak season. After HR, the General Manager must approve too.'}</span></p>}</>;
    };
    const kind = (name: string) => (row: HrItem) => row.kind === name;
    return {
      title: 'My HR & Pay', purpose: 'My workspace · my leave balance, payslips, letters and my own details in one place', crumb: 'My HR & Pay', home: HOME, icon: 'user', titleFirst: true, onRefresh: page.reload,
      idOf: row => row.id, detailRef: row => row.ref || row.kind, detailTitle: row => row.title, statusOf: row => row.status, dateOf: row => row.updated || row.from || (row.month ? row.month + '-01' : ''),
      searchText: row => [row.title, row.kind, row.ref, row.status, period(row), ...row.lines.flat()].join(' '),
      listTitle: 'My HR items', emptyText: linked ? 'Nothing here yet. Apply for leave or ask for a letter to start.' : 'Nothing to show until HR links your account.',
      columns: [
        { key: 'title', label: 'Item' }, { key: 'kind', label: 'Kind' }, { key: 'period', label: 'Period', value: period }, { key: 'amount', label: 'Amount or days', value: amount },
        { key: 'updated', label: 'Updated', value: row => row.updated ? dayText(row.updated) : '—' }, { key: 'status', label: 'Status', kind: 'status', tone: row => row.tone },
      ],
      kpis: () => [
        { label: 'Annual leave left', value: annual ? String(annual.left) : '—', note: annual ? `Of ${plural(annual.total, 'day')}` : 'Not set by HR yet', tone: annual ? 'ok' : 'nu', icon: 'cal', tab: 'Leave' },
        { label: 'Sick leave used', value: sick ? String(sick.used) : '—', note: sick ? `Of ${plural(sick.total, 'day')}` : 'Not set by HR yet', tone: sick ? 'in' : 'nu', icon: 'heart', tab: 'Leave' },
        { label: 'Leave pending', value: String(counts.leaveWaiting), note: counts.leaveWaiting ? 'Waiting for a decision' : 'None', tone: counts.leaveWaiting ? 'at' : 'ok', icon: 'clock', tab: 'Pending' },
        { label: 'Last net pay', value: lastPay ? money(lastPay.net) : '—', note: lastPay ? monthText(lastPay.month) : 'No payslip yet', tone: lastPay ? 'ok' : 'nu', icon: 'wallet', tab: 'Payslip' },
        { label: 'Documents ready', value: String(counts.ready), note: counts.lettersOpen ? `${plural(counts.lettersOpen, 'letter')} in progress` : 'Ready to download', tone: counts.ready ? 'ok' : 'nu', icon: 'file', tab: 'Document' },
        { label: 'Details to update', value: String(counts.toUpdate), note: counts.toUpdate ? 'Missing or expiring' : 'All up to date', tone: counts.toUpdate ? 'at' : 'ok', icon: 'edit', tab: 'My details' },
      ],
      notes: [
        ...(linked ? [] : [{ text: 'Your account is not linked to an employee record. Ask HR to put your work email on it.', tone: 'at' as const }]),
        ...(data.changeOpen ? [{ text: 'HR is checking the change you asked for. Your record stays as it is until HR approves it.', tone: 'in' as const }] : []),
      ],
      panels: () => <Panel title={`Leave balance ${year}`} sub="Days left, after used and waiting days" icon="cal" empty={!balance.length && 'HR has not set your leave for this year yet.'}>
        <Bars items={balance.map(b => ({ key: b.key, label: b.label, share: b.total ? b.left / b.total : 0, text: `${b.left} of ${b.total}`, tone: b.total && b.left / b.total < 0.2 ? 'at' : 'ok' }))} />
      </Panel>, panelColumns: 1,
      tabs: [...['Leave', 'Payslip', 'Document', 'My details'].map(label => ({ label, match: kind(label) })), { label: 'Pending', match: (row: HrItem) => row.pending }],
      filters: [{ key: 'kind', label: 'Kind', value: row => row.kind }],
      flow: row => row.kind === 'Leave' ? inPeakSeason(row.from, row.to) ? ['Pending', 'Manager Approved', 'HR Reviewed', 'Approved'] : ['Pending', 'Manager Approved', 'Approved'] : [], flowStage: row => row.status === 'HR Reviewed' && !inPeakSeason(row.from, row.to) ? 'Manager Approved' : row.status,
      extraButtons: [
        { label: 'Ask for a letter', icon: 'file', disabledReason: off, form: { title: 'Ask for a letter', submit: 'Send request', sections: [{ legend: 'Letter', fields: [
          { name: 'type', label: 'What do you need?', kind: 'select', options: LETTERS.filter(letter => letter !== 'Data Update'), required: true }, { name: 'details', label: 'Details', kind: 'textarea', required: true, wide: true },
        ] }], onSubmit: v => save({ action: 'letter', ...v }, 'Sent to HR') } },
        { label: 'Change my details', icon: 'edit', disabledReason: off ?? (data.changeOpen ? 'HR still has your last change. Wait until it is decided.' : undefined), preset: details, form: {
          title: 'Change my details', submit: 'Send to HR', flowNote: 'HR approves every change. Your record changes only after that. For a bank change, give HR the bank letter too.', sections: DETAILS,
          onSubmit: v => save({ action: 'change', changes: Object.fromEntries(Object.keys(CHANGE_FIELDS).filter(key => (v[key] ?? '') !== (details[key] ?? '')).map(key => [key, v[key] ?? ''])) }, 'Sent to HR'),
        } },
      ],
      // Home opens the leave form or the letter form directly.
      start: !linked || !wants ? undefined : { key: wants, done: () => navigateTo(path, true), ...(wants === 'letter' ? { button: 'Ask for a letter', form: { type: LETTERS[0] } } : { form: { type: LEAVE_TYPES[0], from: today, to: today } as Values }) },
      createLabel: 'Apply for leave', onCreate: () => undefined, createPreset: { type: LEAVE_TYPES[0], from: today, to: today },
      form: {
        title: 'Apply for leave', submit: 'Send request', flowNote: 'Your manager approves first, then HR.', hint: leaveHint,
        sections: [{ legend: 'Leave', fields: [
          { name: 'type', label: 'Leave type', kind: 'select', options: LEAVE_TYPES, required: true, wide: true }, { name: 'from', label: 'First day', kind: 'date', required: true }, { name: 'to', label: 'Last day', kind: 'date', required: true },
          { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true },
        ] }],
        onSubmit: v => linked ? save({ action: 'leave', ...v }, 'Sent to your manager') : { error: 'Your account is not linked to an employee record.' },
      },
      actions: [
        { label: 'Download', tone: 'primary', show: row => !!row.docId, run: download },
        { label: 'Withdraw', tone: 'danger', show: row => !!row.leaveId, ask: { title: 'Withdraw this leave request', submit: 'Withdraw', fields: [], note: 'The days go back to your balance.' }, run: row => save({ action: 'withdraw-leave', leaveId: row.leaveId }, 'Request withdrawn') },
      ],
      history: row => row.steps.map(step => ({ title: step.title, meta: [step.by, step.at ? dayText(step.at) : ''].filter(Boolean).join(' · ') })),
      more: row => row.lines.map(([label, value]): [string, string] => [label, /^\d{4}-\d\d-\d\d$/.test(value) ? dayText(value) : value]),
    };
  }, [data, send, page.reload, wants, path]);

  return <ProtoV2 label="My HR & Pay"><PageV2 config={config} rows={data.items} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
