import { getDb, queryAll, queryById, saveDb, upsert } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { readWorkflow, writeWorkflow, type WorkflowKind, type WorkflowRecord } from '@/lib/finance-workflow-storage';
import { dubaiDate } from '@/lib/department-kpis';
import { normalizeAccess, type AccessActor } from '@/lib/access-policy';

/**
 * The signed LPO document, recorded once and shared by everyone who needs it.
 *
 * Uploading used to touch only the LPO row: the requisition the purchase came
 * from kept saying "no LPO attached", the requester had nothing to download,
 * and a document that Finance had clearly approved still read "Finance:
 * Pending". The three records are one fact, so they are written together here
 * and both screens read the same result.
 */

export interface LpoFile { name: string; data: string; type: string }

export type LpoDocumentResult =
  | { ok: true; lpoId: string; lpoNumber: string; requisition: { kind: WorkflowKind; id: string } | null; financeApproval: string }
  | { ok: false; error: string; status: number };

const asText = (value: unknown) => String(value ?? '');

/** Reads the LPO row and its JSON payload together. */
function readLpo(db: Awaited<ReturnType<typeof getDb>>, lpoId: string) {
  const row = queryById(db, 'lpos', lpoId);
  if (!row) return null;
  let blob: Record<string, unknown> = {};
  try { blob = JSON.parse(String(row.data || '{}')); } catch { blob = {}; }
  return { row, blob };
}

/**
 * Finds the requisition behind an LPO. Purchase orders reach Finance from two
 * workflows - the general Request Management queue and Procurement
 * requisitions - and an LPO belongs to whichever raised it.
 */
async function findRequisition(requestId: string): Promise<{ kind: WorkflowKind; record: WorkflowRecord; version: number } | null> {
  if (!requestId) return null;
  for (const kind of ['requests', 'procurement'] as WorkflowKind[]) {
    const record = (await readWorkflow(kind)).find(row => String(row.id) === requestId);
    if (record) return { kind, record, version: Number((record as { _version?: number })._version || 0) };
  }
  return null;
}

/** Why this order may not be changed or sent now, or ''. */
export async function lpoBlocked(lpoId: string, sending: boolean): Promise<string> {
  const db = await getDb();
  const found = readLpo(db, lpoId);
  if (!found) return '';
  if (asText(found.row.status) === 'Cancelled') return 'This LPO is cancelled.';
  if (!sending) return '';
  const id = asText(found.blob.requestId);
  const purchase = id ? queryById(db, 'purchase_requests', id) : null;
  let held: unknown = (await findRequisition(id))?.record.hold;
  if (!held && purchase) try { held = JSON.parse(asText(purchase.data) || '{}').hold; } catch { /* an old row without data */ }
  return held ? 'This purchase is on hold. Release it before the LPO is sent.' : '';
}

/**
 * Attaches the signed document to the LPO and to its requisition, and brings
 * the Finance approval stamp onto the document when the requisition already
 * carries one.
 */
export async function attachLpoDocument(input: {
  actor: AccessActor & { name?: string };
  lpoId: string;
  file: LpoFile;
}): Promise<LpoDocumentResult> {
  const db = await getDb();
  const found = readLpo(db, input.lpoId);
  if (!found) return { ok: false, error: 'LPO not found.', status: 404 };
  const { row, blob } = found;

  const name = asText(input.file.name).slice(0, 160);
  const data = asText(input.file.data);
  if (!name || !data) return { ok: false, error: 'Choose the signed LPO document first.', status: 400 };
  /* The same magic-byte rule the upload screen applies, enforced here as well
     so no caller can store a document the preview would refuse to open. */
  const match = /^data:(application\/pdf|image\/jpeg|image\/png|application\/msword|application\/vnd\.openxmlformats-officedocument\.[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if (!match) {
    return { ok: false, error: 'The signed LPO must be a PDF, Word document or image.', status: 400 };
  }
  if (data.length > 7 * 1024 * 1024) return { ok: false, error: 'The signed LPO is larger than 5 MB.', status: 400 };
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) return { ok: false, error: 'The signed LPO is larger than 5 MB.', status: 400 };
  const sig = bytes.subarray(0, 8).toString('hex');
  const mime = match[1];
  const okSig = mime === 'application/pdf' ? sig.startsWith('25504446')
    : mime === 'image/jpeg' ? sig.startsWith('ffd8ff')
    : mime === 'image/png' ? sig.startsWith('89504e470d0a1a0a')
    : mime === 'application/msword' ? sig.startsWith('d0cf11e0a1b11ae1')
    : sig.startsWith('504b0304'); // docx/xlsx-like OOXML zip container
  if (!okSig) return { ok: false, error: 'The uploaded file content does not match its type.', status: 400 };

  const requestId = asText(blob.requestId);
  const requisition = await findRequisition(requestId);
  const stamp = dubaiDate();
  const actorName = asText(input.actor.name || input.actor.username);

  /* Finance approval is only ever copied from a stamp the server already put
     on the requisition - never assumed. */
  const approvedByFinance = requisition
    ? [requisition.record.finApprovedBy, requisition.record.financeApprovedBy, requisition.record.approvedByFinance]
      .some(value => !!asText(value))
    : false;

  const updatedBlob = {
    ...blob,
    attachmentName: name,
    attachmentData: data,
    attachmentType: asText(input.file.type).slice(0, 80),
    docStatus: 'Uploaded',
    uploadedBy: actorName,
    uploadedDate: stamp,
    financeApproval: approvedByFinance ? 'Approved' : asText(blob.financeApproval || 'Pending'),
  };

  /* The order and its requisition are two stores with two concurrency rules,
     and sql.js will not hold an outer transaction across the workflow helper -
     it commits on its own. So the document is written first, and if the
     requisition refuses (someone edited it in another session) the order is put
     back exactly as it was rather than left half-uploaded. */
  const before = { ...row, data: JSON.stringify(blob) };
  if (!upsert(db, 'lpos', { ...row, status: 'Uploaded', invoiceNo: asText(blob.invoiceNo || row.invoiceNo), data: JSON.stringify(updatedBlob) })) {
    return { ok: false, error: 'The LPO document could not be saved.', status: 500 };
  }

  if (requisition) {
    /* The request keeps the same document, so the person who raised it can
       open it without going through Finance. The stage only moves where the
       workflow allows it: Request Management has a "ready to download" step,
       Procurement tracks goods receipt instead. */
    const next: WorkflowRecord = {
      ...requisition.record,
      lpoAttachment: data,
      lpoAttachmentName: name,
      lpoUploadedBy: actorName,
      lpoUploadedDate: stamp,
    };
    const from = asText(requisition.record.status);
    if (requisition.kind === 'requests' && ['LPO Created', 'LPO Uploaded'].includes(from)) {
      next.status = 'LPO Available for Download';
    }
    try {
      await writeWorkflow(requisition.kind, next, asText(requisition.record.requester || requisition.record.submittedBy), requisition.version);
    } catch (error) {
      upsert(db, 'lpos', before);
      saveDb();
      const message = error instanceof Error ? error.message : 'The requisition could not be updated.';
      return { ok: false, error: message, status: 409 };
    }
  }

  saveDb();
  bumpDataStamp('lpos', 'finance_workflow_records');
  return {
    ok: true,
    lpoId: input.lpoId,
    lpoNumber: asText(blob.lpoNumber || row.lpoNo || input.lpoId),
    requisition: requisition ? { kind: requisition.kind, id: asText(requisition.record.id) } : null,
    financeApproval: updatedBlob.financeApproval,
  };
}

/** Records that the document was sent to the supplier, on both records. */
export async function markLpoSent(input: {
  actor: AccessActor & { name?: string };
  lpoId: string;
  supplierEmail: string;
  supplierName: string;
}): Promise<{ ok: boolean; error?: string; status?: number }> {
  const db = await getDb();
  const found = readLpo(db, input.lpoId);
  if (!found) return { ok: false, error: 'LPO not found.', status: 404 };
  const { row, blob } = found;
  const stamp = dubaiDate();
  const actorName = asText(input.actor.name || input.actor.username);
  const requestId = asText(blob.requestId);
  const requisition = await findRequisition(requestId);

  const sentBlob = { ...blob, lpoSentTo: input.supplierEmail, lpoSentAt: stamp, lpoSentBy: actorName };
  if (!upsert(db, 'lpos', { ...row, data: JSON.stringify(sentBlob) })) {
    return { ok: false, error: 'The LPO could not be updated.', status: 500 };
  }
  if (requisition) {
    try {
      await writeWorkflow(requisition.kind, {
        ...requisition.record,
        lpoSentTo: input.supplierEmail,
        lpoSentAt: stamp,
        lpoSentBy: actorName,
      }, asText(requisition.record.requester || requisition.record.submittedBy), requisition.version);
    } catch (error) {
      upsert(db, 'lpos', { ...row, data: JSON.stringify(blob) });
      saveDb();
      return { ok: false, error: error instanceof Error ? error.message : 'The requisition could not be updated.', status: 409 };
    }
  }
  saveDb();
  bumpDataStamp('lpos', 'finance_workflow_records');
  return { ok: true };
}

/**
 * The supplier's contact, matched by the name already on the LPO.
 *
 * Matching is by name because that is all an LPO carries. Two suppliers with
 * the same name, or one with no email, is refused with the reason rather than
 * guessing an address and sending a purchase order to the wrong company.
 */
export async function findSupplierContact(supplierName: string):
  Promise<{ email: string; name: string; code: string } | { error: string }> {
  const wanted = normalizeAccess(supplierName);
  if (!wanted) return { error: 'This LPO has no supplier recorded. Add the supplier before sending.' };
  const db = await getDb();
  const matches = queryAll(db, 'suppliers')
    .filter(s => normalizeAccess(s.name) === wanted && String(s.status || 'Active') !== 'Inactive');
  if (!matches.length) return { error: `Register ${supplierName} in Finance → Payables with an email before sending the LPO.` };
  const withoutEmail = matches.filter(s => !asText(s.email));
  if (withoutEmail.length === matches.length) return { error: `${supplierName} has no email on file in Payables. Add the supplier contact first.` };
  const supplier = matches.find(s => !!asText(s.email));
  return { email: asText(supplier?.email), name: asText(supplier?.name), code: asText(supplier?.code) };
}
