'use client';

import { useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { useFinanceWorkflow } from '@/lib/use-finance-workflow';
import { nextFacRequestNo } from '@/lib/request-number';
import { USERS } from '@/data/users';
import { SUPPLIERS } from '@/data/finance';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { FormField, PageConfig, RowAction, Tone } from '@/components/proto-v2/types';
import {
  INITIAL_REQ, MANAGER_USERNAME, REQ_TYPES,
  type FinWfRequest, type ReqType, type WfStatus,
} from '@/components/modules/FinanceRequestWorkflow';

/*
 * Finance · Requests — the approved design (03-Finance--requests-new.html)
 * running the ERP's own request workflow, step for step the same as the
 * earlier Requests screen (FinanceRequestWorkflow, still at ?legacy):
 *
 *   Submit (auto-assigned to the least busy Finance officer) → Start review →
 *   Forward to the Manager → Manager approves → Create LPO → Upload LPO →
 *   requester submits the invoice → invoice review → payment → complete.
 *
 * Return, reject, request information, letters, notifications and the audit
 * trail behave as before. Records are the same server records
 * (/api/finance/workflow?kind=requests), so both screens show the same data.
 */

type Req = FinWfRequest;

const TYPE_LABEL: Record<ReqType, string> = {
  'purchase-requisition': 'Purchase',
  lpo: 'LPO',
  'supplier-invoice': 'Invoice',
  'petty-cash': 'Petty cash',
  'payment-request': 'Payment',
  'asset-purchase': 'Asset',
  'service-purchase': 'Service',
  other: 'Other',
};
const typeByLabel = (label: string) => REQ_TYPES.find(t => t.label === label)?.id ?? 'purchase-requisition';
const typeLabelLong = (t: ReqType) => REQ_TYPES.find(r => r.id === t)?.label ?? t;

/* Where the request stands, in a few words for the design's pills and stage strip. */
const STAGE: Record<WfStatus, string> = {
  Draft: 'Draft',
  Submitted: 'Finance review',
  Assigned: 'Finance review',
  'Under Finance Review': 'Finance review',
  'Pending Manager Approval': 'Manager approval',
  Approved: 'LPO',
  'LPO Created': 'LPO',
  'LPO Uploaded': 'Invoice',
  'LPO Available for Download': 'Invoice',
  'LPO Downloaded': 'Invoice',
  'Invoice Submitted': 'Invoice',
  'Invoice Under Review': 'Invoice',
  'Invoice Returned': 'Invoice',
  'Invoice Approved': 'Payment',
  'Payment Processing': 'Payment',
  'Payment Completed': 'Payment',
  Completed: 'Done',
  'Returned for Correction': 'Returned',
  'Returned by Manager': 'Returned',
  Rejected: 'Rejected',
};
const stageOf = (r: Req) => STAGE[r.status] ?? r.status;

const STAGE_TONE: Record<string, Tone> = {
  Draft: 'nu',
  'Finance review': 'at',
  'Manager approval': 'in',
  LPO: 'in',
  Invoice: 'in',
  Payment: 'in',
  Done: 'ok',
  Returned: 'cr',
  Rejected: 'cr',
};

const OPEN = (r: Req) => !['Completed', 'Rejected'].includes(r.status);
const LPO_READY: WfStatus[] = ['LPO Uploaded', 'LPO Available for Download', 'LPO Downloaded'];
/* The statuses at which the requester may send the supplier invoice (as before). */
const INVOICE_FROM: WfStatus[] = [...LPO_READY, 'Returned for Correction', 'Invoice Returned', 'Returned by Manager'];

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);
const time = (v: string) => Date.parse((v || '').replace(' ', 'T')) || 0;
const money = (n: number) => 'AED ' + Math.round(n || 0).toLocaleString('en-US');
const fc = (n: number) => 'AED ' + n.toLocaleString('en-AE');
const files = (v: string | undefined) => {
  try { return JSON.parse(v || '[]') as { name: string; size?: number; type?: string; data?: string }[]; } catch { return []; }
};
const need = (v: string | undefined, msg: string) => {
  if (!String(v ?? '').trim()) throw new Error(msg);
  return String(v).trim();
};

/** "1 d 6 h" — how long the record has waited where it is. */
const waited = (r: Req) => {
  const since = r.history?.[0]?.date || r.date;
  const h = (Date.now() - time(since)) / 36e5;
  if (!since || !Number.isFinite(h)) return '—';
  if (h < 1) return 'Just now';
  if (h < 24) return `${Math.round(h)} h`;
  return `${Math.floor(h / 24)} d ${Math.round(h % 24)} h`;
};

const managerName = USERS.find(u => u.username === MANAGER_USERNAME)?.name || 'Manager';

/** Who holds the request now. */
const waitingOn = (r: Req) => {
  switch (r.status) {
    case 'Draft':
    case 'Returned for Correction':
    case 'Returned by Manager':
    case 'Invoice Returned':
    case 'LPO Uploaded':
    case 'LPO Available for Download':
    case 'LPO Downloaded':
      return r.submittedName || '—';
    case 'Pending Manager Approval':
      return managerName;
    case 'Completed':
    case 'Rejected':
      return '—';
    default:
      return r.assignedToName || 'Finance';
  }
};

const budgetCheck = (r: Req) => {
  const c = r.budgetChoice;
  if (!c) return 'No budget';
  if (typeof c.availableAtSelection !== 'number') return c.description || c.budgetId;
  const left = c.availableAtSelection - (r.estimatedAmount || 0);
  return left >= 0 ? `OK · ${money(left)} left` : `Over by ${money(-left)}`;
};

/** Days from submission to the Manager's approval, for the average tile. */
const approvalDays = (r: Req) => {
  if (!r.managerApprovalDate || !r.date) return null;
  const d = (time(r.managerApprovalDate) - time(r.date)) / 864e5;
  return d > 0 ? d : null;
};

const reasonField = (label: string, name = 'reason'): FormField =>
  ({ name, label, kind: 'textarea', required: true, wide: true });

interface BankAccount { id: string; name: string; glAccountId: string; isActive: number }

export function useRequestWorkflow() {
  const { currentUser, deptBudgets, addNotification, addAuditLog } = useERP();
  const { rows, setRows, error, refresh } = useFinanceWorkflow<Req>('requests', 'fin_wf_reqs_v2');

  /* The same roles the earlier screen used. */
  const isFinance = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const isManager = currentUser?.username === MANAGER_USERNAME || currentUser?.role === 'Super Admin'
    || (currentUser?.role === 'Manager' && currentUser?.dept === 'Finance');
  const me = currentUser?.username || '';
  const myName = currentUser?.name || '';
  const isRequester = (r: Req) => r.submittedBy === me;

  const financeUsers = useMemo(() => USERS.filter(u => u.dept === 'Finance' || u.role === 'Super Admin'), []);

  const [banks, setBanks] = useState<BankAccount[]>([]);
  useEffect(() => {
    if (isFinance) apiJson<BankAccount[]>('/api/bank/accounts').then(setBanks).catch(() => {});
  }, [isFinance]);
  const payBanks = banks.filter(b => b.glAccountId && Number(b.isActive) === 1);

  /* ── Same helpers as the earlier screen ── */
  const addHistory = (r: Req, action: string, details: string): Req => ({
    ...r,
    history: [{ action, user: me, userName: myName, date: now(), details }, ...(r.history || [])],
    lastUpdated: now(),
  });
  const save = (r: Req, updated: Req) => setRows(list => list.map(x => x.id === r.id ? updated : x));
  const notifyUser = (message: string, user: string, requestId: string) =>
    addNotification({ message, user, read: false, date: now(), requestId });
  const notifyFinance = (message: string, requestId: string) => {
    USERS.filter(u => (u.dept === 'Finance' || u.role === 'Super Admin') && u.username !== me)
      .forEach(u => addNotification({ message, user: u.username, read: false, date: now(), requestId }));
  };
  const notifyManager = (message: string, requestId: string) => notifyUser(message, MANAGER_USERNAME, requestId);

  /* New requests go to the Finance officer with the fewest open requests. */
  const autoAssign = () => {
    const active = rows.filter(r => !['Completed', 'Paid', 'Rejected'].includes(r.status));
    return financeUsers
      .map(user => ({ user, count: active.filter(r => r.assignedTo === user.username).length }))
      .sort((a, b) => a.count - b.count)[0] || null;
  };

  /* ── The form: create, edit a draft, or correct and resubmit ── */
  const saveRequest = (values: Record<string, string>, row: Req | undefined, draft: boolean) => {
    if (!currentUser) throw new Error('Sign in again to send a request.');
    if (draft && row && row.status !== 'Draft') throw new Error('Only a draft can be saved as a draft. Use the main button to resubmit.');
    const title = (values.title || '').trim();
    if (!title) throw new Error('Enter a request title.');
    const amount = Number(values.estimatedAmount || 0);
    if (!Number.isFinite(amount) || amount < 0) throw new Error('Estimated amount must be zero or greater.');
    const type = typeByLabel(values.type);
    if (!draft && !(values.purpose || '').trim()) throw new Error('Explain why this request is needed.');
    if (!draft && type !== 'other' && amount <= 0) throw new Error('Enter a positive estimated amount before submitting.');

    const id = row?.id || nextFacRequestNo(rows, 'FAC-REQ');
    const assigned = draft ? null : autoAssign();
    const status: WfStatus = draft ? 'Draft' : 'Assigned';
    const action = draft ? 'Draft Saved' : 'Submitted & Assigned';
    const details = draft ? 'Draft saved' : `Request submitted and assigned to ${assigned?.user.name || 'Finance'}`;
    const docs = files(values.attachments).map(f => ({ name: f.name, size: f.size || 0, type: f.type || '', data: f.data || '' }));
    const base = row ?? ({ ...INITIAL_REQ } as unknown as Req);
    const req: Req = {
      ...base,
      id,
      type,
      priority: values.priority || 'Medium',
      title,
      purpose: (values.purpose || '').trim(),
      description: (values.description || '').trim(),
      vendorName: values.vendorName || '',
      requiredDate: values.requiredDate || '',
      estimatedAmount: amount,
      status,
      submittedBy: currentUser.username,
      submittedName: currentUser.name,
      dept: currentUser.dept,
      date: row?.date || now(),
      lastUpdated: now(),
      assignedTo: assigned?.user.username || '',
      assignedToName: assigned?.user.name || '',
      returnedForCorrectionComment: draft ? base.returnedForCorrectionComment || '' : '',
      attachments: docs as Req['attachments'],
      history: [{ action, user: currentUser.username, userName: currentUser.name, date: now(), details }, ...(row?.history || [])],
    };
    setRows(list => row ? list.map(r => r.id === id ? req : r) : [req, ...list]);
    if (!draft) {
      const officer = assigned?.user.name || 'Finance team';
      notifyUser(`Request "${req.title}" submitted and routed to ${officer}`, currentUser.username, req.id);
      if (assigned) notifyUser(`New request "${req.title}" assigned to you`, assigned.user.username, req.id);
      notifyFinance(`New finance request "${req.title}" from ${currentUser.name} — assigned to ${officer}`, req.id);
      addAuditLog({ user: currentUser.username, action: 'Submit Finance Request', module: 'Finance', ip: '127.0.0.1' });
      return `Sent — assigned to ${officer}`;
    }
    return 'Saved as draft';
  };

  /* ── Official letter, filed in Administration → Outgoing Letters ── */
  const createLetter = async (r: Req) => {
    const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const body = `<div>
<p>${today()}</p>
<h2>Official Letter</h2>
<p><strong>Ref:</strong> {{LETTER_NO}}</p>
<p><strong>To:</strong> ${r.vendorName || r.submittedName}</p>
<p><strong>Subject:</strong> ${r.title}</p>
<p>Dear ${r.vendorName || 'Sir/Madam'},</p>
<p>We are pleased to issue this official letter in reference to the request <strong>${r.id}</strong> submitted by <strong>${r.submittedName}</strong>.</p>
<table>
<tr><td><strong>Request ID</strong></td><td>${r.id}</td></tr>
<tr><td><strong>Type</strong></td><td>${r.type}</td></tr>
<tr><td><strong>Title</strong></td><td>${r.title}</td></tr>
<tr><td><strong>Vendor</strong></td><td>${r.vendorName || '—'}</td></tr>
<tr><td><strong>Amount</strong></td><td>AED ${fmt(r.estimatedAmount)}</td></tr>
<tr><td><strong>Department</strong></td><td>${r.dept}</td></tr>
</table>
<p>${r.description || ''}</p>
<p>This letter serves as an official confirmation of the above request. Please process accordingly.</p>
<p>Thank you for your continued cooperation.</p>
<br/>
<div><strong>${currentUser?.name || 'Finance Department'}</strong><br/><span>${currentUser?.role || 'Finance Officer'}</span><br/><span>Finance Department</span></div>
</div>`;
    const saved = await apiJson<{ letter: { letterNo: string } }>('/api/finance/letters', {
      method: 'POST',
      body: JSON.stringify({ requestId: r.id, subject: r.title, recipient: r.vendorName || r.submittedName, body, date: today() }),
    });
    addNotification({ message: `Official letter ${saved.letter.letterNo} created from request ${r.id}`, user: me, read: false, date: now(), requestId: r.id, type: 'letters' });
    return `Letter ${saved.letter.letterNo} saved in Administration → Outgoing Letters`;
  };

  /* The LPO counts as downloaded the first time its requester opens it. */
  const lpoOpened = (r: Req) => {
    if (r.lpoDownloadedBy || r.submittedBy !== me) return;
    save(r, addHistory({ ...r, status: 'LPO Downloaded', lpoDownloadedBy: myName, lpoDownloadedDate: now() }, 'LPO Downloaded', `LPO downloaded by ${myName}`));
  };

  const budgetLabel = (b: { id: string; department: string; fiscalYear: number; description: string; remainingAmount: number }) =>
    `${b.department} ${b.fiscalYear} · ${b.description || b.id} · ${money(b.remainingAmount)} available`;
  const activeBudgets = (deptBudgets || []).filter(b => b.status === 'Active' && Number.isFinite(b.remainingAmount));

  /* ── Every action of the earlier screen, at the same status and for the same people ── */
  const actions: RowAction<Req>[] = [
    // Finance: a request that arrived without an officer
    {
      label: 'Assign', show: r => isFinance && r.status === 'Submitted',
      fields: [{ name: 'officer', label: 'Finance officer', kind: 'select', required: true, options: financeUsers.filter(u => u.username !== me).map(u => `${u.name} (${u.dept})`) }],
      run: (r, v) => {
        const officer = financeUsers.find(u => `${u.name} (${u.dept})` === v.officer);
        if (!officer) throw new Error('Choose a Finance officer.');
        save(r, addHistory({ ...r, status: 'Assigned', assignedTo: officer.username, assignedToName: officer.name, assignedBy: myName, assignedDate: now() }, 'Assigned', `Assigned to ${officer.name}`));
        notifyUser(`Your request "${r.title}" assigned to ${officer.name}`, r.submittedBy, r.id);
        notifyFinance(`Request "${r.title}" assigned to ${officer.name}`, r.id);
        if (officer.username !== me) notifyUser(`Request "${r.title}" assigned to you`, officer.username, r.id);
        return `Assigned to ${officer.name}`;
      },
    },
    {
      label: 'Assign to me', show: r => isFinance && r.status === 'Submitted',
      run: r => {
        save(r, addHistory({ ...r, status: 'Assigned', assignedTo: me, assignedToName: myName, assignedBy: myName, assignedDate: now() }, 'Assigned', `Assigned to ${myName}`));
        notifyUser(`Your request "${r.title}" assigned to ${myName}`, r.submittedBy, r.id);
        notifyFinance(`Request "${r.title}" assigned to ${myName}`, r.id);
        return 'Assigned to you';
      },
    },
    // Finance officer it is assigned to
    {
      label: 'Start review', tone: 'primary', show: r => isFinance && r.status === 'Assigned' && r.assignedTo === me,
      run: r => { save(r, addHistory({ ...r, status: 'Under Finance Review', assignedTo: me, assignedToName: myName }, 'Under Finance Review', `Review started by ${myName}`)); return 'Review started'; },
    },
    {
      label: 'Budget line', title: 'Charge to budget', submit: 'Save budget line',
      intro: 'Records the funding source for the Manager. It does not reserve funds or change the approval.',
      show: r => isFinance && r.status === 'Under Finance Review',
      keepOpen: true,
      fields: r => [{
        name: 'budget', label: 'Budget line', kind: 'select', required: true, wide: true,
        options: activeBudgets.map(budgetLabel),
        value: r.budgetChoice ? activeBudgets.filter(b => b.id === r.budgetChoice?.budgetId).map(budgetLabel)[0] : undefined,
        hint: activeBudgets.length ? `Requested: ${money(r.estimatedAmount)}` : 'No active budget lines yet.',
      }],
      run: (r, v) => {
        const b = activeBudgets.find(x => budgetLabel(x) === v.budget);
        if (!b) throw new Error('Choose a budget line.');
        const budgetChoice = {
          budgetId: b.id, department: b.department, fiscalYear: b.fiscalYear, fiscalMonth: b.fiscalMonth,
          description: b.description, availableAtSelection: b.remainingAmount, selectedAt: new Date().toISOString(), selectedBy: myName || me,
        };
        save(r, addHistory({ ...r, budgetChoice }, 'Budget Reference Selected', `${b.department} · ${b.fiscalYear} · ${b.id} (reference only)`));
        return b.remainingAmount < r.estimatedAmount
          ? 'Saved — the request is more than this budget has left'
          : 'Budget line saved';
      },
    },
    {
      label: 'Forward to Manager', tone: 'primary', show: r => isFinance && r.status === 'Under Finance Review',
      run: r => {
        save(r, addHistory({ ...r, status: 'Pending Manager Approval', financeReviewedBy: myName, financeReviewDate: now() }, 'Forwarded to Manager', 'Request verified and forwarded to Manager'));
        notifyUser(`Request "${r.title}" forwarded to Manager for approval`, r.submittedBy, r.id);
        notifyManager(`Request "${r.title}" requires your approval`, r.id);
        return 'Sent to the Manager';
      },
    },
    {
      label: 'Request info', show: r => isFinance && r.status === 'Under Finance Review',
      intro: 'The requester is notified and can answer from the request.',
      fields: [reasonField('What information is needed')], keepOpen: true,
      run: (r, v) => {
        const text = need(v.reason, 'Write what is needed.');
        save(r, addHistory(r, 'Additional Information Requested', text));
        notifyUser(`Additional information requested for "${r.title}": ${text}`, r.submittedBy, r.id);
        return 'Request for information sent';
      },
    },
    {
      label: 'Return for correction', show: r => isFinance && r.status === 'Under Finance Review',
      fields: [reasonField('What needs correcting')],
      run: (r, v) => {
        const text = need(v.reason, 'Write what needs correcting.');
        save(r, addHistory({ ...r, status: 'Returned for Correction', returnedForCorrectionBy: myName, returnedForCorrectionDate: now(), returnedForCorrectionComment: text }, 'Returned for Correction', text));
        notifyUser(`Request "${r.title}" returned for correction: ${text}`, r.submittedBy, r.id);
        return 'Returned to the requester';
      },
    },
    {
      label: 'Reject', tone: 'danger', show: r => isFinance && (r.status === 'Submitted' || r.status === 'Under Finance Review'),
      fields: [reasonField('Reason for rejecting')],
      run: (r, v) => {
        const text = need(v.reason, 'Write the reason.');
        save(r, addHistory({ ...r, status: 'Rejected' }, 'Rejected', text));
        notifyUser(`Request "${r.title}" was rejected: ${text}`, r.submittedBy, r.id);
        return 'Request rejected';
      },
    },
    // Requester
    {
      label: 'Add information', show: r => isRequester(r) && r.status === 'Under Finance Review',
      fields: [reasonField('Information for Finance', 'info')], keepOpen: true,
      run: (r, v) => {
        const text = need(v.info, 'Write the information.');
        save(r, addHistory(r, 'Additional Information Provided', text));
        notifyUser(`Info response submitted for "${r.title}"`, r.submittedBy, r.id);
        if (r.assignedTo) notifyUser(`${myName} provided additional info for "${r.title}"`, r.assignedTo, r.id);
        return 'Information sent to Finance';
      },
    },
    {
      label: 'Resubmit as is', tone: 'primary', show: r => isRequester(r) && r.status === 'Returned for Correction',
      run: r => {
        const updated = addHistory({ ...r, status: 'Assigned', returnedForCorrectionComment: '' }, 'Resubmitted', 'Request corrected and resubmitted');
        const a = autoAssign();
        save(r, a ? { ...updated, assignedTo: a.user.username, assignedToName: a.user.name, assignedBy: myName, assignedDate: now() } : updated);
        notifyUser(`Request "${r.title}" resubmitted successfully`, r.submittedBy, r.id);
        if (a) notifyUser(`Corrected request "${r.title}" assigned to you`, a.user.username, r.id);
        notifyFinance(`Request "${r.title}" has been corrected and resubmitted — assigned to ${a?.user.name || 'Finance'}`, r.id);
        return 'Resubmitted';
      },
    },
    // Manager
    {
      label: 'Approve', tone: 'primary', show: r => isManager && r.status === 'Pending Manager Approval',
      run: r => {
        save(r, addHistory({ ...r, status: 'Approved', managerApproval: 'Approved', managerApprovedBy: myName, managerApprovalDate: now(), managerComment: '' }, 'Manager Approved', 'Request approved by Manager'));
        notifyUser(`Request "${r.title}" approved by Manager`, r.submittedBy, r.id);
        notifyFinance(`Request "${r.title}" approved by Manager — proceed with LPO`, r.id);
        return 'Approved';
      },
    },
    {
      label: 'Return for changes', show: r => isManager && r.status === 'Pending Manager Approval',
      fields: [reasonField('Comment')],
      run: (r, v) => {
        const text = need(v.reason, 'Write a comment.');
        save(r, addHistory({ ...r, status: 'Returned by Manager', managerApproval: 'Returned', managerComment: text, managerApprovedBy: myName, managerApprovalDate: now() }, 'Returned by Manager', text));
        notifyUser(`Request "${r.title}" returned by Manager: ${text}`, r.submittedBy, r.id);
        notifyFinance(`Request "${r.title}" returned by Manager: ${text}`, r.id);
        return 'Returned';
      },
    },
    {
      label: 'Reject', tone: 'danger', show: r => isManager && r.status === 'Pending Manager Approval',
      title: 'Reject request', fields: [reasonField('Reason for rejecting')],
      run: (r, v) => {
        const text = need(v.reason, 'Write the reason.');
        save(r, addHistory({ ...r, status: 'Rejected', managerApproval: 'Rejected', managerComment: text, managerApprovedBy: myName, managerApprovalDate: now() }, 'Manager Rejected', text));
        notifyUser(`Request "${r.title}" rejected by Manager: ${text}`, r.submittedBy, r.id);
        return 'Request rejected';
      },
    },
    // Finance: LPO
    {
      label: 'Create LPO', tone: 'primary', show: r => isFinance && r.status === 'Approved' && !r.lpoNumber,
      keepOpen: true,
      run: r => {
        const lpo = nextFacRequestNo(rows.map(x => ({ id: x.lpoNumber || '' })), 'FAC-LPO');
        /* The server issues the official LPO number on save (FAC-LPO-…). */
        save(r, addHistory({ ...r, status: 'LPO Created', lpoNumber: lpo, lpoCreatedBy: myName, lpoCreatedDate: now() }, 'LPO Created', 'LPO created'));
        return 'LPO created. Its number shows once it saves.';
      },
    },
    {
      label: 'Upload LPO', tone: 'primary', show: r => isFinance && r.status === 'LPO Created',
      intro: 'The requester is told the LPO is ready to download.',
      fields: [{ name: 'lpo', label: 'LPO documents', kind: 'file', required: true, wide: true, maxFiles: 3 }],
      run: (r, v) => {
        const lpo = files(v.lpo);
        if (!lpo.length) throw new Error('Add the LPO document.');
        if (lpo.length > 3) throw new Error('Maximum 3 LPO files allowed.');
        save(r, addHistory({
          ...r, status: 'LPO Available for Download',
          lpoAttachment: lpo.map(f => f.data).join('|'),
          lpoAttachmentName: lpo.map(f => f.name).join('|'),
          lpoUploadedBy: myName, lpoUploadedDate: now(),
        }, 'LPO Uploaded', `${lpo.length} LPO file(s) uploaded`));
        notifyUser(`LPO for "${r.title}" is ready for download`, r.submittedBy, r.id);
        return 'LPO uploaded';
      },
    },
    // Requester: supplier invoice
    {
      label: 'Submit invoice', tone: 'primary',
      show: r => isRequester(r) && INVOICE_FROM.includes(r.status) && (!r.invoiceAttachment || r.status === 'Invoice Returned'),
      intro: 'Upload the supplier invoice: number, amount, VAT and the document.',
      fields: r => [
        { name: 'number', label: 'Invoice no', kind: 'text' },
        { name: 'amount', label: 'Amount (AED)', kind: 'money', value: r.estimatedAmount ? String(r.estimatedAmount) : undefined },
        { name: 'vat', label: 'VAT (AED)', kind: 'money' },
        { name: 'doc', label: 'Invoice document', kind: 'file', required: true, wide: true, maxFiles: 1 },
      ],
      run: (r, v) => {
        const doc = files(v.doc)[0];
        if (!doc) throw new Error('Add the invoice document.');
        const amount = Number(v.amount) || r.estimatedAmount;
        save(r, addHistory({
          ...r, status: 'Invoice Submitted',
          invoiceNumber: (v.number || '').trim() || nextFacRequestNo(rows.map(x => ({ id: x.invoiceNumber || '' })), 'FAC-INV'),
          invoiceAmount: amount, invoiceVat: Number(v.vat) || 0,
          invoiceAttachment: doc.data || '', invoiceAttachmentName: doc.name,
          invoiceUploadedBy: myName, invoiceUploadedDate: now(),
        }, 'Invoice Submitted', `Invoice "${doc.name}" uploaded, ${fc(amount)}`));
        notifyFinance(`Invoice uploaded for "${r.title}" by ${myName}`, r.id);
        notifyUser(`Invoice uploaded for "${r.title}"`, r.submittedBy, r.id);
        return 'Invoice sent to Finance';
      },
    },
    // Finance: invoice and payment
    {
      label: 'Start invoice review', tone: 'primary', show: r => isFinance && r.status === 'Invoice Submitted', keepOpen: true,
      run: r => { save(r, addHistory({ ...r, status: 'Invoice Under Review' }, 'Invoice Under Review', 'Invoice review started')); return 'Invoice review started'; },
    },
    {
      label: 'Approve invoice', tone: 'primary', show: r => isFinance && r.status === 'Invoice Under Review',
      run: r => {
        save(r, addHistory({ ...r, status: 'Invoice Approved', invoiceReviewedBy: myName, invoiceReviewDate: now(), invoiceApprovedBy: myName, invoiceApprovedDate: now() }, 'Invoice Approved', 'Invoice verified and approved for payment'));
        notifyUser(`Invoice for "${r.title}" approved — payment will be processed`, r.submittedBy, r.id);
        return 'Invoice approved';
      },
    },
    {
      label: 'Return invoice', show: r => isFinance && r.status === 'Invoice Under Review',
      fields: [reasonField('Return reason')],
      run: (r, v) => {
        const text = need(v.reason, 'Write the reason.');
        save(r, addHistory({ ...r, status: 'Invoice Returned', invoiceReviewedBy: myName, invoiceReviewDate: now(), invoiceReturnedBy: myName, invoiceReturnedDate: now(), invoiceReturnedComment: text }, 'Invoice Returned', text));
        notifyUser(`Invoice for "${r.title}" returned: ${text}`, r.submittedBy, r.id);
        return 'Invoice returned';
      },
    },
    {
      label: 'Process payment', tone: 'primary', show: r => isFinance && r.status === 'Invoice Approved', keepOpen: true,
      run: r => { save(r, addHistory({ ...r, status: 'Payment Processing' }, 'Payment Processing', 'Payment initiated')); return 'Payment started'; },
    },
    {
      label: 'Mark paid', tone: 'primary', show: r => isFinance && r.status === 'Payment Processing',
      intro: 'A bank account is needed unless the payment is in cash.',
      fields: [
        { name: 'date', label: 'Payment date', kind: 'date', required: true, value: today() },
        { name: 'ref', label: 'Reference number', kind: 'text', required: true },
        { name: 'method', label: 'Method', kind: 'select', required: true, options: ['Bank Transfer', 'Cheque', 'Cash', 'Credit Card'], value: 'Bank Transfer' },
        { name: 'bank', label: 'Payment bank account', kind: 'select', options: payBanks.map(b => b.name), hint: payBanks.length ? undefined : 'No active bank accounts with a ledger account.' },
      ],
      run: (r, v) => {
        const ref = need(v.ref, 'Enter the payment reference.');
        const method = v.method || 'Bank Transfer';
        const bank = payBanks.find(b => b.name === v.bank);
        if (method !== 'Cash' && !bank) throw new Error('Choose the bank account the payment was made from.');
        save(r, addHistory({ ...r, status: 'Payment Completed', paymentDate: v.date || today(), paymentRef: ref, paymentMethod: method, bankAccountId: bank?.id || '', paidBy: myName }, 'Payment Completed', `Paid ${fc(r.invoiceAmount || r.estimatedAmount)} via ${method}, ref: ${ref}`));
        notifyUser(`Payment completed for "${r.title}" — ref: ${ref}`, r.submittedBy, r.id);
        return 'Marked as paid';
      },
    },
    {
      label: 'Complete request', tone: 'primary', show: r => isFinance && r.status === 'Payment Completed',
      run: r => {
        save(r, addHistory({ ...r, status: 'Completed' }, 'Completed', 'Request completed'));
        notifyUser(`Request "${r.title}" has been completed`, r.submittedBy, r.id);
        return 'Request completed';
      },
    },
    // Letters: Finance or the requester, once the request is sent
    {
      label: 'Official letter', show: r => (isFinance || isRequester(r)) && r.status !== 'Draft', keepOpen: true,
      run: r => createLetter(r),
    },
  ];
  const isMyStep = (r: Req) => actions.some(a => a.label !== 'Official letter' && (a.show?.(r) ?? false));
  return { rows, setRows, error, refresh, actions, isMyStep, isRequester, saveRequest, lpoOpened, save, me, myName };
}

export default function FinanceRequestsV2() {
  const { rows, setRows, error, refresh, actions, isMyStep, isRequester, saveRequest, lpoOpened, save, me, myName } = useRequestWorkflow();
  const { currentUser } = useERP();
  const canSeeLpos = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';

  const formFields: FormField[] = [
    { name: 'type', label: 'Request type', kind: 'select', required: true, options: REQ_TYPES.map(t => t.label), value: REQ_TYPES[0].label },
    { name: 'priority', label: 'Priority', kind: 'select', options: ['Low', 'Medium', 'High', 'Urgent'], value: 'Medium' },
    { name: 'title', label: 'Title', kind: 'text', required: true, wide: true },
    { name: 'purpose', label: 'Purpose', kind: 'text', required: true, wide: true, hint: 'Why is this request needed?' },
    { name: 'description', label: 'Description', kind: 'textarea', wide: true },
    { name: 'vendorName', label: 'Vendor', kind: 'select', options: SUPPLIERS },
    { name: 'requiredDate', label: 'Required date', kind: 'date' },
    { name: 'estimatedAmount', label: 'Estimated amount (AED)', kind: 'money', required: true },
    { name: 'attachments', label: 'Supporting documents', kind: 'file', wide: true },
  ];

  const config: PageConfig<Req> = {
    title: 'Requests',
    purpose: 'Finance · purchases, payments, petty cash and assets, from the request to the payment',
    crumb: 'Requests',
    icon: 'inbox',
    idOf: r => r.id,
    detailTitle: r => r.title,
    statusOf: r => r.status,
    stageOf,
    statusTone: STAGE_TONE,
    searchText: r => [r.id, r.title, r.submittedName, r.dept, r.vendorName, r.lpoNumber, r.invoiceNumber, r.status].join(' '),
    emptyText: 'No requests yet',
    listTitle: 'All requests',
    listSub: 'Click a row to open it',
    createLabel: 'New request',
    onCreate: () => {},
    columns: [
      { key: 'id', label: 'Ref', kind: 'ref' },
      { key: 'title', label: 'Request' },
      { key: 'type', label: 'Type', value: r => TYPE_LABEL[r.type] || r.type },
      { key: 'submittedName', label: 'Requester', kind: 'person', value: r => r.submittedName || '—' },
      { key: 'estimatedAmount', label: 'Amount', kind: 'money', value: r => (r.estimatedAmount ? money(r.estimatedAmount) : '—') },
      { key: 'budget', label: 'Budget check', value: budgetCheck },
      { key: 'waitingOn', label: 'Waiting on', kind: 'person', value: waitingOn },
      { key: 'waiting', label: 'Waiting', value: waited },
      { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => STAGE_TONE[stageOf(r)] ?? 'nu' },
    ],
    kpis: list => {
      const open = list.filter(r => OPEN(r) && r.status !== 'Draft');
      const over = list.filter(r => typeof r.budgetChoice?.availableAtSelection === 'number'
        && r.budgetChoice.availableAtSelection - (r.estimatedAmount || 0) < 0);
      const mine = list.filter(isMyStep);
      const days = list.map(approvalDays).filter((d): d is number => d !== null);
      const average = days.length ? days.reduce((s, d) => s + d, 0) / days.length : null;
      const month = new Date().toISOString().slice(0, 7);
      const petty = list.filter(r => r.type === 'petty-cash' && (r.date || '').startsWith(month));
      const toPay = list.filter(r => ['Invoice Approved', 'Payment Processing'].includes(r.status));
      return [
        { label: 'Open requests', value: String(open.length), note: 'Not finished yet', tone: 'at', icon: 'inbox' },
        { label: 'Over budget', value: String(over.length), note: 'More than the budget line has left', tone: 'cr', icon: 'alert' },
        { label: 'Waiting on me', value: String(mine.length), note: 'A step is yours', tone: 'at', icon: 'checks', tab: 'Waiting on me' },
        { label: 'Average approval', value: average === null ? '—' : `${average.toFixed(1)} days`, note: 'Submitted to Manager approval', tone: 'ok', icon: 'clock' },
        { label: 'Petty cash this month', value: money(petty.reduce((s, r) => s + (r.estimatedAmount || 0), 0)), note: `${petty.length} requests`, tone: 'ok', icon: 'wallet' },
        { label: 'To pay', value: money(toPay.reduce((s, r) => s + (r.invoiceAmount || r.estimatedAmount || 0), 0)), note: `${toPay.length} approved invoices`, tone: 'in', icon: 'bank' },
      ];
    },
    tabs: [
      { label: 'Waiting on me', match: isMyStep },
      { label: 'My requests', match: r => isRequester(r) },
      ...['Finance review', 'Manager approval', 'LPO', 'Invoice', 'Payment', 'Returned', 'Done']
        .map(label => ({ label, match: (r: Req) => stageOf(r) === label })),
    ],
    chips: [
      'Type',
      { label: 'Department', of: (r: Req) => r.dept || '' },
      { label: 'Budget', of: (r: Req) => (r.budgetChoice ? `${r.budgetChoice.department} ${r.budgetChoice.fiscalYear}` : 'Not chosen') },
    ],
    dateOf: (r: Req) => r.date,
    onRefresh: () => refresh(),
    note: 'New requests go to the Finance officer with the fewest open requests. Each step is saved on the server with the user and the time.',
    panels: list => {
      const items = (Object.keys(TYPE_LABEL) as ReqType[])
        .map(t => ({ label: TYPE_LABEL[t], value: list.filter(r => r.type === t).length }))
        .filter(i => i.value > 0)
        .sort((a, b) => b.value - a.value);
      return (
        <>
          <BarsPanel title="Requests by type" sub="Number of requests" icon="chart" items={items} />
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="route" size={19} /></span>
              <div><h3>How a request moves</h3><p>Who does each step</p></div>
            </header>
            <dl className="dlg rdl">
              <dt>Finance review</dt><dd>The assigned Finance officer</dd>
              <dt>Approval</dt><dd>{managerName}</dd>
              <dt>LPO</dt><dd>Finance creates and uploads it</dd>
              <dt>Invoice</dt><dd>The requester uploads it; Finance reviews</dd>
              <dt>Payment</dt><dd>Finance pays and completes</dd>
            </dl>
          </article>
        </>
      );
    },
    flow: ['Finance review', 'Manager approval', 'LPO', 'Invoice', 'Payment', 'Done'],
    actions,
    rowNotes: r => [
      ...(r.returnedForCorrectionComment && ['Returned for Correction', 'Returned by Manager'].includes(r.status)
        ? [{ text: <><b>Finance asked for a correction:</b> {r.returnedForCorrectionComment}</>, tone: 'cr' as Tone }] : []),
      ...(r.managerComment && r.status === 'Returned by Manager'
        ? [{ text: <><b>Manager&apos;s comment:</b> {r.managerComment}</>, tone: 'cr' as Tone }] : []),
      ...(r.invoiceReturnedComment && r.status === 'Invoice Returned'
        ? [{ text: <><b>Finance returned the invoice:</b> {r.invoiceReturnedComment}</>, tone: 'cr' as Tone }] : []),
      ...(r.status === 'Rejected' && r.history?.[0]
        ? [{ text: <><b>Rejected:</b> {r.history[0].details}</>, tone: 'cr' as Tone }] : []),
    ],
    editForm: {
      label: 'Edit',
      show: r => isRequester(r) && (r.status === 'Draft' || r.status === 'Returned for Correction'),
      values: r => ({
        type: typeLabelLong(r.type),
        priority: r.priority || 'Medium',
        title: r.title,
        purpose: r.purpose,
        description: r.description,
        vendorName: r.vendorName,
        requiredDate: r.requiredDate,
        estimatedAmount: r.estimatedAmount ? String(r.estimatedAmount) : '',
        attachments: JSON.stringify(r.attachments || []),
      }),
    },
    history: r => (r.history || []).map(h => ({ title: h.action, meta: `${h.userName || 'System'} · ${h.date}${h.details ? ' · ' + h.details : ''}` })),
    documents: r => [
      ...(r.attachments || []).map(a => ({ name: a.name, meta: 'Supporting document', href: a.data })),
      ...(r.lpoAttachment ? r.lpoAttachment.split('|').map((data, i) => ({
        name: (r.lpoAttachmentName || '').split('|')[i] || `lpo_${i + 1}`,
        meta: `LPO ${r.lpoNumber} · uploaded by ${r.lpoUploadedBy} on ${r.lpoUploadedDate}`,
        href: data,
        onOpen: () => lpoOpened(r),
      })) : []),
      ...(r.invoiceAttachment ? [{
        name: r.invoiceAttachmentName || 'invoice',
        meta: `Invoice ${r.invoiceNumber} · ${fc(r.invoiceAmount || 0)} · uploaded by ${r.invoiceUploadedBy}`,
        href: r.invoiceAttachment,
      }] : []),
    ],
    comments: r => (r.comments || []).map(c => ({ who: c.userName || '—', when: c.date, text: c.text })),
    onComment: (r, text) => save(r, {
      ...r,
      comments: [...(r.comments || []), { id: crypto.randomUUID(), user: me, userName: myName, date: now(), text }],
      lastUpdated: now(),
    }),
    more: r => [
      ['Type', typeLabelLong(r.type)],
      ['Priority', r.priority || '—'],
      ['Department', r.dept || '—'],
      ['Purpose', r.purpose || '—'],
      ['Description', r.description || '—'],
      ['Vendor', r.vendorName || '—'],
      ['Required date', r.requiredDate || '—'],
      ['Submitted', r.date || '—'],
      ['Finance officer', r.assignedToName || '—'],
      ['Budget line', r.budgetChoice ? `${r.budgetChoice.department} ${r.budgetChoice.fiscalYear} · ${r.budgetChoice.description || r.budgetChoice.budgetId}` : 'Not chosen'],
      ...(typeof r.budgetChoice?.availableAtSelection === 'number'
        ? [['Projected balance', money(r.budgetChoice.availableAtSelection - (r.estimatedAmount || 0))] as [string, string]] : []),
      ['Manager approval', r.managerApproval ? `${r.managerApproval}${r.managerApprovedBy ? ` · ${r.managerApprovedBy}` : ''}` : 'Pending'],
      ['LPO', r.lpoNumber ? `${r.lpoNumber}${r.lpoDownloadedBy ? ` · downloaded by ${r.lpoDownloadedBy}` : ''}` : '—'],
      ['Invoice', r.invoiceNumber ? `${r.invoiceNumber} · ${fc(r.invoiceAmount || 0)}${r.invoiceVat ? ` + VAT ${fc(r.invoiceVat)}` : ''}` : '—'],
      ['Payment', r.paymentRef ? `${r.paymentDate} · ${r.paymentMethod} · ref ${r.paymentRef} · ${r.paidBy}` : '—'],
      ['Last updated', r.lastUpdated || '—'],
    ],
    extraButtons: canSeeLpos
      ? [{ label: 'LPO documents', icon: 'file', run: () => { window.location.assign('/finance/lpos'); } }]
      : [],
    form: {
      title: 'New finance request',
      sections: [{ legend: 'Request', fields: formFields }],
      submit: 'Submit request',
      allowDraft: true,
      onSubmit: (values, ctx) => saveRequest(values, ctx.row, ctx.draft),
    },
  };

  return (
    <ProtoV2 label="Finance requests">
      <PageV2 config={config} rows={rows} error={error || undefined} />
    </ProtoV2>
  );
}
