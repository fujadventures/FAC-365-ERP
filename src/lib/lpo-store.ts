/**
 * The single LPO record used by the Finance LPO screens.
 *
 * LPO documents live in one server-backed store — the ERPContext `lpos` table
 * — so the document screen and the ledger can never disagree. This module
 * adapts between that store's `LPO` shape (which older screens and reports
 * read) and the document fields the LPO screen edits.
 */

import type { LPO } from '@/types';

export type LPODocStatus = 'Draft' | 'Generated' | 'Uploaded';

export interface LPORecord {
  budgetChoice?: import('@/components/modules/RequestBudgetChoice').RequestBudgetChoice;
  id: string;
  lpoNumber: string;
  requestId: string;
  requestTitle: string;
  supplier: string;
  amount: number;
  vat: number;
  totalAmount: number;
  status: LPODocStatus;
  attachmentName: string;
  attachmentData: string;
  attachmentType: string;
  createdBy: string;
  createdByName: string;
  createdDate: string;
  generatedBy: string;
  generatedDate: string;
  uploadedBy: string;
  sentTo: string;
  sentAt: string;
  sentBy: string;
  uploadedDate: string;
  notes: string;
  dept: string;
  requestSubmittedBy: string;
}

/** Ledger rows predate the document status, so it is read off the approvals. */
const docStatusFrom = (l: LPO): LPODocStatus => {
  if (l.docStatus) return l.docStatus;
  if (l.paymentStatus === 'Paid') return 'Uploaded';
  if (l.attachmentName || l.attachments?.[0]?.dataUrl || l.files?.[0]?.name) return 'Uploaded';
  return l.status === 'Rejected' ? 'Draft' : 'Generated';
};

export function lpoToRecord(l: LPO): LPORecord {
  return {
    id: l.id,
    lpoNumber: l.lpoNumber || l.id,
    budgetChoice: l.budgetChoice,
    requestId: l.requestId || '',
    requestTitle: l.requestTitle || l.description || l.category || l.id,
    supplier: l.supplier || '',
    amount: l.amount || 0,
    vat: l.vat ?? 0,
    totalAmount: l.totalAmount ?? l.amount ?? 0,
    status: docStatusFrom(l),
    attachmentName: l.attachmentName ?? l.attachments?.[0]?.name ?? l.files?.[0]?.name ?? '',
    attachmentData: l.attachmentData ?? l.attachments?.[0]?.dataUrl ?? '',
    attachmentType: l.attachmentType ?? '',
    createdBy: l.createdBy || '',
    createdByName: l.createdByName || l.createdBy || '',
    createdDate: l.createdDate || l.date || '',
    generatedBy: l.generatedBy || l.approvedByManager || '',
    generatedDate: l.generatedDate || '',
    uploadedBy: l.uploadedBy || l.approvedByFinance || '',
    uploadedDate: l.uploadedDate || l.closedDate || '',
    /* When the order actually went to the supplier, and to which address. */
    sentTo: l.sentTo || l.lpoSentTo || '',
    sentAt: l.sentAt || l.lpoSentAt || '',
    sentBy: l.sentBy || l.lpoSentBy || '',
    notes: l.notes ?? `Manager: ${l.managerApproval} | Finance: ${l.financeApproval} | Payment: ${l.paymentStatus}`,
    dept: l.dept || '',
    requestSubmittedBy: l.requestSubmittedBy || '',
  };
}

/**
 * Writes the document fields back onto the store row. Anything the LPO screen
 * does not own — approvals, invoice no, payment status — is inherited from the
 * row it started from, so an ERP/Requests-authored LPO keeps its ledger data.
 */
export function recordToLPO(r: LPORecord, existing?: LPO): LPO {
  const base: LPO = existing ?? {
    id: r.id,
    supplier: r.supplier,
    description: r.requestTitle,
    amount: r.amount,
    status: r.status,
    date: r.createdDate,
    dept: r.dept,
    category: 'Procurement',
    invoiceNo: '',
    priority: 'Medium',
    attachments: [],
    createdBy: r.createdBy,
    approvedByManager: '',
    approvedByFinance: '',
    managerApproval: 'Pending',
    financeApproval: 'Pending',
    paymentStatus: 'Pending',
    closedDate: '',
  };
  return {
    ...base,
    supplier: r.supplier || base.supplier,
    amount: r.amount || base.amount,
    dept: r.dept || base.dept,
    date: r.createdDate || base.date,
    description: r.requestTitle || base.description,
    lpoNumber: r.lpoNumber,
    budgetChoice: r.budgetChoice ?? base.budgetChoice,
    requestId: r.requestId,
    requestTitle: r.requestTitle,
    docStatus: r.status,
    vat: r.vat,
    totalAmount: r.totalAmount,
    attachmentName: r.attachmentName,
    attachmentData: r.attachmentData,
    attachmentType: r.attachmentType,
    createdByName: r.createdByName,
    createdDate: r.createdDate,
    generatedBy: r.generatedBy,
    generatedDate: r.generatedDate,
    uploadedBy: r.uploadedBy,
    uploadedDate: r.uploadedDate,
    notes: r.notes,
    requestSubmittedBy: r.requestSubmittedBy,
  };
}
