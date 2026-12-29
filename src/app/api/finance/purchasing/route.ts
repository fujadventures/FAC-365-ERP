import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { bumpDataStamp } from '@/app/api/sync/store';
import { POST as purchaseStep } from '@/app/api/finance/purchase-requests/route';
import { POST as workflowStep } from '@/app/api/finance/workflow/route';
import { hasOrganizationAccess, normalizeAccess } from '@/lib/access-policy';
import { accountList, managersOf } from '@/lib/asset-server';
import { writeAudit } from '@/lib/audit-store';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, queryAll, queryById, saveDb, upsert } from '@/lib/db';
import { dubaiDate } from '@/lib/department-kpis';
import { issueDocumentNumber } from '@/lib/document-number';
import { isFinanceStaff } from '@/lib/finance-access';
import { budgetCodec, purchaseCodec } from '@/lib/finance-datasets';
import { rows as tableRows } from '@/lib/finance-store';
import { writeWorkflow, type WorkflowKind, type WorkflowRecord } from '@/lib/finance-workflow-storage';
import { addReceipt, planReceipt, readReceipt, saveFinanceFiles } from '@/lib/goods-receipt';
import { fileResponse, parseData } from '@/lib/marketing-server';
import { addNotification } from '@/lib/notification-store';
import { checkedFiles, clean, dateField, ProjectRecordError, refuse } from '@/lib/project-records';
import { quotesMissing, REQUEST_TYPES, type Purchase, type Quote } from '@/lib/purchasing-rules';
import { actionsFor, asPurchase, decides, isPerson, markSplits, readPurchases, sees, givenTo, standsFor, type Found, type Me } from '@/lib/purchasing-server';
import type { PurchaseRequest } from '@/types';

/*
 * The Purchasing page. It reads the three registers as one list. A step that
 * decides something is passed on to the route that owns the record, so every
 * rule about who may approve stays in one place.
 */

export const dynamic = 'force-dynamic';
type Row = Record<string, unknown>;
const two = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const list = <T,>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];
const aed = (value: number) => 'AED ' + value.toLocaleString('en', { maximumFractionDigits: 2 });
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const kindOf = (row: Purchase): WorkflowKind => row.way === 'request' ? 'requests' : 'procurement';

function managerLimit(db: Awaited<ReturnType<typeof getDb>>): number {
  try { return Number(db.exec("SELECT value FROM finance_settings WHERE key = 'managerLimit'")[0]?.values[0]?.[0]) || 0; }
  catch { return 0; } // the settings were never saved, so there is no limit yet
}
const activeSuppliers = (db: Awaited<ReturnType<typeof getDb>>) => queryAll(db, 'suppliers').filter(s => s.status !== 'Inactive' && String(s.name || '').trim());

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const me: Me = { ...auth.user, username: auth.username }, finance = isFinanceStaff(me);
  const db = await getDb(), stands = await standsFor(me), today = dubaiDate();
  const all = (await readPurchases(db, today)).filter(found => sees(me, stands, found.row));

  const of = req.nextUrl.searchParams.get('of');
  if (of) {
    const doc = req.nextUrl.searchParams.get('doc') || '', found = all.find(item => item.row.key === of);
    if (!found?.row.papers.some(paper => paper.doc === doc)) return fail('File not found.', 404);
    const show = req.nextUrl.searchParams.has('show'), stored = queryById(db, 'finance_files', doc);
    if (stored?.content instanceof Uint8Array) return fileResponse(stored, show);
    // Files of the older screens are kept inside the record.
    const { record } = found, [kind, at] = doc.split(/-(.*)/);
    const old = kind === 'att' ? list<Row>(record.attachments)[Number(at)] : kind === 'quote' ? list<Quote>(record.quotations).filter(q => q.id === at).map(q => ({ name: q.attachmentName, data: q.attachmentData }))[0]
      : kind === 'invoice' ? { name: record.invoiceAttachmentName, data: record.invoiceAttachment } : { name: found.row.lpo?.fileName || 'Signed LPO.pdf', data: parseData(found.lpoRow?.data).attachmentData || record.lpoAttachment };
    // The older request screen could keep three files in one field.
    const content = Buffer.from(String(old?.data || '').split('|')[0].split(',')[1] || '', 'base64');
    return content.length ? fileResponse({ name: String(old?.name || 'File').split('|')[0], content: new Uint8Array(content) }, show) : fail('File not found.', 404);
  }

  const rows = all.map(found => ({ ...found.row, can: actionsFor(me, stands, found) }));
  const limit = managerLimit(db);
  if (finance || rows.some(row => row.can.includes('approve'))) markSplits(rows, limit);
  return NextResponse.json({
    rows, today, finance, limit: finance ? limit : 0,
    suppliers: finance ? activeSuppliers(db).map(s => String(s.name)).sort() : [],
    officers: finance ? (await accountList()).filter(user => isFinanceStaff(user) && !hasOrganizationAccess(user)).map(user => ({ username: user.username, name: user.name || user.username })) : [],
    budgets: finance ? budgetsOf(db).map(({ id, label }) => ({ id, label })) : [],
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

const budgetsOf = (db: Awaited<ReturnType<typeof getDb>>) => queryAll(db, 'finance_budgets')
  .filter(row => !Number(row.isDeleted || 0) && budgetCodec.owns?.(row) !== false).map(budgetCodec.fromRow).filter(b => b.status === 'Active')
  .map(b => {
    const available = two(Number(b.totalAllocated || 0) - Number(b.usedAmount || 0) - Number(b.pendingAmount || 0));
    return { id: b.id, budget: b, available, label: `${b.department} ${b.fiscalYear}${b.fiscalMonth ? `/${b.fiscalMonth}` : ''}${b.description ? ` · ${b.description}` : ''} · ${aed(available)} free · ${b.id.slice(-6)}` };
  });

/**
 * Runs a step through the route that owns the record, and gives its refusal back as it is.
 * A department purchase keeps this page's path: `actionsFor` has checked the department, and a
 * manager outside Finance is stopped at the door of the purchase route.
 */
async function pass(handler: (req: NextRequest) => Promise<Response>, req: NextRequest, path: string, body: Row): Promise<Row> {
  const answer = await handler(new NextRequest(new URL(path, req.url), { method: 'POST', headers: req.headers, body: JSON.stringify(body) }));
  const data = await answer.json().catch(() => ({})) as Row;
  return answer.ok ? data : refuse(String(data.error || 'The change was refused.'), answer.status);
}

const running = new Set<string>();

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  let body: Row;
  try { body = await req.json(); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error(); }
  catch { return fail('Invalid request body.', 400); }
  const op = clean(body.operationId, 60), action = clean(body.action, 30);
  if (!/^[a-f0-9-]{36}$/i.test(op)) return fail('Missing operation reference.', 400);
  const me: Me = { ...auth.user, username: auth.username };
  const db = await getDb();
  if (running.has(op)) return fail('This is still being saved.', 409);
  if (db.exec("SELECT 1 FROM admin_audit_logs WHERE module = 'Finance' AND details LIKE ? LIMIT 1", [`%(op:${op})%`]).length) return NextResponse.json({ ok: true, replay: true });
  running.add(op);
  try {
    const done = action === 'create' ? await create(req, me, body, op) : await change(req, me, body, op, action);
    if (!done.logged) await writeAudit({ action: 'finance.purchasing.' + action, actor: me.username, module: 'Finance', target: done.id, details: `${done.words.slice(0, 400)} (op:${op})` });
    // Only Finance can open this page. A manager elsewhere decides on the Approvals page.
    const inFinance = done.tell?.length ? new Set((await accountList()).filter(user => isFinanceStaff(user)).map(user => user.username)) : new Set();
    for (const user of new Set(done.tell || [])) if (user && normalizeAccess(user) !== normalizeAccess(me.username)) {
      await addNotification({ user, type: 'finance', title: 'Purchasing', message: `${done.title}: ${done.words}`.slice(0, 600), link: inFinance.has(user) ? `/finance/requests?open=${encodeURIComponent(done.key)}` : '/approvals-inbox', dedupeKey: `buy:${op}:${user}` }, me.username).catch(cause => console.error('[purchasing notice]', cause));
    }
    return NextResponse.json({ ok: true, key: done.key, number: done.number });
  } catch (cause) {
    if (cause instanceof ProjectRecordError) return fail(cause.message, cause.status);
    if (cause instanceof Error && /another session/.test(cause.message)) return fail(cause.message, 409);
    console.error('[purchasing]', cause);
    return fail('Could not save this change.', 500);
  } finally { running.delete(op); }
}

/** `logged`: the owning route wrote the audit line already. */
interface Done { id: string; key: string; number: string; title: string; words: string; tell?: (string | undefined)[]; logged?: boolean }

const amountField = (value: unknown, label: string, zero = false) => {
  const amount = Number(value);
  return Number.isFinite(amount) && (amount > 0 || (zero && amount === 0 && String(value ?? '').trim() !== '')) && amount < 1e10 ? two(amount) : refuse(`Enter ${label}.`);
};
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const priorityOf = (value: unknown) => PRIORITIES.includes(String(value)) ? String(value) : 'Medium';

/** The fields a person types, for a new record and for a correction. */
function typed(way: string, body: Row): Row {
  const base = { priority: priorityOf(body.priority), requiredDate: dateField(body.requiredDate, 'needed date') };
  if (way === 'request') {
    const type = REQUEST_TYPES.find(t => t.id === body.type || t.label === body.type)?.id || refuse('Choose what this request is for.');
    return { ...base, type, title: clean(body.title, 200) || refuse('Enter what you need.'), description: clean(body.description), estimatedAmount: amountField(body.amount, 'the amount'), vendorName: clean(body.supplier, 200) };
  }
  if (way === 'requisition') {
    let items = body.items;
    if (typeof items === 'string') try { items = JSON.parse(items); } catch { items = []; }
    const lines = list<Row>(items).slice(0, 100).filter(i => clean(i.name, 200)).map(i => ({ name: clean(i.name, 200), description: clean(i.description, 500), qty: amountField(i.qty, 'how many of each item'), unitPrice: amountField(i.unitPrice, 'the price of each item', true) }));
    if (!lines.length) refuse('Add at least one item.');
    return { ...base, items: lines, totalEstimated: two(lines.reduce((sum, i) => sum + i.qty * i.unitPrice, 0)), justification: clean(body.title, 500) || refuse('Enter why it is needed.') };
  }
  const quantity = amountField(body.quantity, 'how many'), estimatedCost = amountField(body.price, 'the price of one');
  return { priority: base.priority, itemName: clean(body.title, 300) || refuse('Enter what you need.'), description: clean(body.description), quantity, estimatedCost, totalCost: two(quantity * estimatedCost), notes: clean(body.notes) };
}

async function financeTeam() {
  const accounts = await accountList(), team = accounts.filter(user => isFinanceStaff(user) && !hasOrganizationAccess(user));
  return (team.length ? team : managersOf(accounts)).map(user => user.username);
}
/** The managers whose yes this row waits for: the closest ones, otherwise the management. */
async function deciders(row: Purchase) {
  const accounts = (await accountList()).filter(user => decides(user as Me, row) && !isPerson(user as Me, row.requester));
  const near = accounts.filter(user => !hasOrganizationAccess(user));
  return (near.length ? near : accounts).map(user => user.username);
}
const accountOf = async (who: unknown) => (await accountList()).find(user => isPerson(user as Me, who))?.username;

async function create(req: NextRequest, me: Me, body: Row, op: string): Promise<Done> {
  const db = await getDb(), way = String(body.way), today = dubaiDate(), by = me.name || me.username, files = checkedFiles(body.files);
  if (!['request', 'requisition', 'purchase'].includes(way)) refuse('Choose what you want to buy with.');
  const fields = typed(way, body);
  if (way === 'purchase') {
    const id = 'PR-' + op;
    if (!queryById(db, 'purchase_requests', id)) {
      const purchase = { ...fields, id, department: isFinanceStaff(me) && clean(body.dept, 80) || me.dept || '', status: 'Pending Manager Approval', requestedBy: by, requestedDate: today, approvedBy: '', approvedDate: '', attachments: [],
        papers: saveFinanceFiles(db, files, id, by).map(file => ({ ...file, by, at: today })) } as unknown as PurchaseRequest;
      if (!upsert(db, 'purchase_requests', purchaseCodec.toRow(purchase))) throw new Error('Purchase write failed');
      saveDb(); bumpDataStamp('purchase_requests');
    }
    const row = (await readPurchases(db, today)).find(found => found.row.key === `purchase:${id}`)!.row;
    return { id, key: row.key, number: row.number, title: row.title, words: `new department purchase from ${by}, ${aed(row.amount)}`, tell: await deciders(row) };
  }
  const kind: WorkflowKind = way === 'request' ? 'requests' : 'procurement';
  const who = kind === 'requests' ? { submittedBy: me.username, submittedName: by, managerApproval: 'Pending', status: 'Assigned' } : { requester: me.username, requesterName: by, mgrApproval: 'Pending', finApproval: 'Pending', quotations: [], singleSourceJustification: '', status: 'Draft' };
  const saved = await pass(workflowStep, req, `/api/finance/workflow?kind=${kind}`, { version: 0, data: { id: 'new', ...fields, ...who, dept: me.dept || '', date: today, history: [{ action: 'Sent', userName: by, user: me.username, date: new Date().toISOString(), details: '' }], comments: [], attachments: [], _clientToken: op } }) as WorkflowRecord;
  if (files.length && !saved.papers) await writeWorkflow(kind, { ...saved, papers: saveFinanceFiles(db, files, saved.id, by).map(file => ({ ...file, by, at: today })) }, me.username, Number(saved._version));
  const title = String(fields.title || fields.justification);
  return { id: saved.id, key: `${way}:${saved.id}`, number: saved.id, title, words: kind === 'requests' ? `new Finance request from ${by}` : `new requisition from ${by}`, tell: kind === 'requests' ? await financeTeam() : [] };
}

async function change(req: NextRequest, me: Me, body: Row, op: string, action: string): Promise<Done> {
  const db = await getDb(), stands = [...await standsFor(me), ...(['approve', 'return', 'reject'].includes(action) ? await givenTo(me, String(body.key || '')) : [])], today = dubaiDate(), now = new Date().toISOString(), by = me.name || me.username;
  const found = (await readPurchases(db, today)).find(item => item.row.key === String(body.key || ''));
  if (!found || !sees(me, stands, found.row)) return refuse('This purchase was not found.', 404);
  const { row, record } = found, workflow = row.way === 'request' || row.way === 'requisition';
  if (!actionsFor(me, stands, found).includes(action)) refuse('This step is not open to you now. Refresh the page.', 409);
  if (workflow && action !== 'comment' && Number(body.version) !== row.version) refuse('Somebody changed this purchase. Refresh first.', 409);
  const reason = clean(body.reason), needReason = () => reason || refuse('Write the reason.');
  const requester = await accountOf(row.requester);
  const done = (words: string, tell: (string | undefined)[] = [], logged = false): Done => ({ id: row.id, key: row.key, number: row.number, title: row.title, words, tell, logged });
  const line = (words: string, details = '') => ({ action: words, user: me.username, userName: by, date: now, details });

  /** Saves fields that do not decide anything, on whichever register holds the row. */
  const write = async (patch: Row, words: string, details = '') => {
    const next = { ...record, ...patch, history: [line(words, details), ...list(record.history)] };
    if (workflow) { await writeWorkflow(kindOf(row), next as unknown as WorkflowRecord, String(record.submittedBy || record.requester || ''), row.version); bumpDataStamp('finance_workflow_records'); return; }
    // Read again without waiting: the row may have moved on in the meantime.
    const stored = queryById(db, 'purchase_requests', row.id), current = stored && purchaseCodec.fromRow(stored) as unknown as Row;
    if (!current || current.status !== record.status) return refuse('Somebody changed this purchase. Refresh first.', 409);
    if (!upsert(db, 'purchase_requests', purchaseCodec.toRow({ ...current, ...patch, history: [line(words, details), ...list(current.history)] } as unknown as PurchaseRequest))) throw new Error('Purchase write failed');
    saveDb(); bumpDataStamp('purchase_requests');
  };
  /** Moves the record to another status through its own route. */
  const step = async (status: string, patch: Row = {}) => workflow
    ? pass(workflowStep, req, `/api/finance/workflow?kind=${kindOf(row)}`, { version: row.version, data: { ...record, ...patch, status } })
    : pass(purchaseStep, req, '/api/finance/purchasing', { id: row.id, status });
  const patchLpo = (columns: Row, blob: Row = {}) => {
    const lpo = queryAll(db, 'lpos').find(l => l.id === found.lpoRow?.id || parseData(l.data).requestId === row.id);
    if (!lpo) return;
    if (!upsert(db, 'lpos', { ...lpo, ...columns, data: JSON.stringify({ ...parseData(lpo.data), ...blob }) })) throw new Error('LPO write failed');
    saveDb(); bumpDataStamp('lpos');
  };
  const quotes = list<Quote>(record.quotations);

  switch (action) {
    case 'comment': {
      const words = clean(body.text) || refuse('Write a comment.');
      // The workflow version may be newer than the page: a comment never overwrites, it is added to what is stored now.
      await write({ comments: [...list(record.comments), { id: op, user: me.username, userName: by, date: now, text: words }] }, 'Comment', words);
      return done(`comment from ${by}: ${words}`, [requester, row.assignedTo]);
    }
    case 'attach': {
      const files = checkedFiles(body.files);
      if (!files.length) refuse('Choose a file.');
      await write({ papers: [...list(record.papers), ...saveFinanceFiles(db, files, row.id, by).map(file => ({ ...file, by, at: today }))] }, 'File added', files.map(file => file.name).join(', '));
      return done(`${files.length} file(s) added by ${by}`);
    }
    case 'assign': {
      const officer = (await accountList()).find(user => user.username === body.to && isFinanceStaff(user)) || refuse('Choose a person from Finance.');
      const patch = { assignedTo: officer.username, assignedToName: officer.name || officer.username, assignedBy: by, assignedDate: now };
      if (record.status === 'Submitted') await step('Assigned', patch); else await write(patch, `Assigned to ${patch.assignedToName}`);
      return done(`assigned to ${patch.assignedToName}`, [officer.username]);
    }
    case 'edit': {
      await write(typed(row.way, body), 'Corrected');
      return done(`corrected by ${by}`);
    }
    case 'quotes': {
      await step('Quotations Pending');
      return done('quotations are needed', await financeTeam());
    }
    case 'send': {
      if (row.way === 'request') { await step('Assigned', { returnedForCorrectionComment: '' }); return done(`sent by ${by}`, row.assignedTo ? [row.assignedTo] : await financeTeam()); }
      if (row.way === 'requisition') { const missing = quotesMissing(quotes, String(record.singleSourceJustification || '')); if (missing) refuse(missing); await step('Manager Approval'); }
      else await step('Pending Manager Approval');
      return done('waits for your approval', await deciders(row));
    }
    case 'quote': return quotation();
    case 'review': {
      await step('Under Finance Review', { financeReviewedBy: me.username, financeReviewDate: now, assignedTo: row.assignedTo || me.username, assignedToName: row.assignedToName || by });
      return done(`Finance review started by ${by}`, [requester]);
    }
    case 'forward': {
      const budgets = budgetsOf(db), picked = budgets.find(b => b.id === body.budgetId);
      if (budgets.length && !picked) refuse('Choose the budget that pays for it.');
      if (picked && row.amount > picked.available) refuse(`This budget has only ${aed(picked.available)} free.`, 409);
      await step('Pending Manager Approval', { financeReviewedBy: me.username, financeReviewDate: now, ...(picked ? { budgetChoice: { budgetId: picked.id, department: picked.budget.department, fiscalYear: picked.budget.fiscalYear, ...(picked.budget.fiscalMonth ? { fiscalMonth: picked.budget.fiscalMonth } : {}), description: picked.budget.description || '', availableAtSelection: picked.available, selectedAt: now, selectedBy: by } } : {}) });
      return done('waits for your approval', [...await deciders(row), requester]);
    }
    case 'approve': {
      if (row.way === 'request') await step('Approved', { managerApproval: 'Approved', managerApprovedBy: me.username, managerApprovalDate: now, managerComment: '' });
      else if (row.way === 'requisition') {
        const chosen = quotes.find(q => q.id === (body.quoteId || quotes.find(x => x.selected)?.id));
        if (quotes.length && !chosen) refuse('Choose one quotation first.');
        await step('Finance Review', { mgrApproval: 'Approved', mgrApprovedBy: me.username, mgrComment: '', ...(chosen ? { quotations: quotes.map(q => ({ ...q, selected: q.id === chosen.id })), selectedVendor: chosen.vendor } : {}) });
      } else await step('Approved');
      return done(`approved by ${by}`, [requester, ...(row.assignedTo ? [row.assignedTo] : await financeTeam())]);
    }
    case 'return': {
      needReason();
      if (row.way === 'requisition') { await step('Manager Approval', { finComment: reason }); return done(`sent back to the manager: ${reason}`, await deciders(row)); }
      if (record.status === 'Under Finance Review') await step('Returned for Correction', { returnedForCorrectionBy: by, returnedForCorrectionDate: now, returnedForCorrectionComment: reason });
      else await step('Returned by Manager', { managerApproval: 'Returned', managerComment: reason, managerApprovedBy: me.username, managerApprovalDate: now });
      return done(`returned: ${reason}`, [requester, row.assignedTo]);
    }
    case 'reject': {
      needReason();
      const manager = row.stage === 'With the manager';
      await step('Rejected', row.way === 'request' ? manager ? { managerApproval: 'Rejected', managerComment: reason, managerApprovedBy: me.username, managerApprovalDate: now } : { returnedForCorrectionComment: reason }
        : manager ? { mgrApproval: 'Rejected', mgrComment: reason } : { finApproval: 'Rejected', finComment: reason });
      // A department purchase has no field for the reason, so it goes into the history.
      if (!workflow) { record.status = 'Rejected'; await write({}, 'Rejected', reason); }
      return done(`rejected: ${reason}`, [requester, row.assignedTo]);
    }
    case 'order': {
      await step('Ordered');
      return done('ordered without an LPO', [requester]);
    }
    case 'lpo': return makeLpo();
    case 'receive': return receive();
    case 'hold': {
      needReason();
      await write({ hold: { by: me.username, at: now, reason } }, 'Put on hold', reason);
      return done(`on hold: ${reason}`, [requester, row.assignedTo]);
    }
    case 'release': {
      await write({ hold: workflow ? null : undefined }, 'Released from hold');
      return done(`released from hold by ${by}`, [requester, row.assignedTo]);
    }
    case 'cancel': {
      needReason();
      if (row.lpo) {
        const key = normalizeAccess(row.lpo.number);
        if (['project_finance_lpos', 'event_finance_lpos'].some(table => queryAll(db, table).some(link => normalizeAccess(link.lpoKey) === key))) refuse('This LPO is linked to a project or an event. Remove the link there first.', 409);
        if (row.lpo.sentAt && body.told !== 'Yes') refuse('This LPO was already sent. Tell the supplier first, then confirm it here.', 409);
      }
      await write({ status: 'Cancelled', cancelledBy: { by: me.username, at: now, reason } }, 'Cancelled', reason);
      if (row.lpo) patchLpo({ status: 'Cancelled' }, { status: 'Cancelled', docStatus: 'Cancelled' });
      return done(`cancelled: ${reason}`, [requester, row.assignedTo]);
    }
  }
  return refuse('Unknown step.');

  async function quotation(): Promise<Done> {
    let next = quotes, words: string;
    const id = clean(body.quoteId, 80), why = clean(body.why);
    if (body.do === 'choose') {
      const chosen = quotes.find(q => q.id === id) || refuse('Choose a quotation.');
      next = quotes.map(q => ({ ...q, selected: q.id === id })); words = `Quotation of ${chosen.vendor} chosen`;
    } else if (body.do === 'remove') {
      const gone = quotes.find(q => q.id === id) || refuse('Choose a quotation.');
      next = quotes.filter(q => q.id !== id); words = `Quotation of ${gone.vendor} removed`;
    } else if (body.do === 'why') {
      if (why.length < 10) refuse('Write why there are fewer than three quotations.');
      words = 'Reason for fewer quotations';
    } else {
      const vendor = clean(body.vendor, 200) || refuse('Enter the supplier.'), price = amountField(body.price, 'the price with VAT'), files = checkedFiles(body.files);
      if (quotes.length >= 10) refuse('There are already ten quotations.');
      if (quotes.some(q => normalizeAccess(q.vendor) === normalizeAccess(vendor))) refuse('This supplier already gave a quotation. Remove it first.', 409);
      const [file] = saveFinanceFiles(db, files.slice(0, 1), row.id, by);
      next = [...quotes, { id: randomUUID(), vendor, price, deliveryDays: Math.max(0, Math.round(Number(body.deliveryDays) || 0)), warranty: clean(body.warranty, 200), selected: false, attachmentName: file?.name || '', attachmentData: '', ...(file ? { fileId: file.id } : {}) }];
      words = `Quotation of ${vendor}, ${aed(price)}`;
    }
    const chosen = next.find(q => q.selected);
    await write({ quotations: next, ...(body.do === 'why' ? { singleSourceJustification: why } : {}), ...(row.way === 'request' ? (chosen ? { vendorName: chosen.vendor } : {}) : row.way === 'requisition' ? { selectedVendor: chosen?.vendor || '' } : { supplier: chosen?.vendor || '' }) }, words, body.do === 'why' ? why : '');
    return done(words.toLowerCase());
  }

  async function makeLpo(): Promise<Done> {
    const chosen = quotes.find(q => q.selected), wanted = clean(body.supplier, 200) || chosen?.vendor || '';
    const matches = activeSuppliers(db).filter(s => normalizeAccess(s.name) === normalizeAccess(wanted));
    if (!wanted) refuse('Choose the supplier.');
    if (matches.length !== 1) refuse(matches.length ? `${wanted} is registered more than once in Suppliers. Keep one.` : `Register ${wanted} in Suppliers first. The LPO email and the bill use that name.`, 409);
    const supplier = String(matches[0].name).trim();
    if (chosen && normalizeAccess(chosen.vendor) !== normalizeAccess(supplier)) refuse(`The chosen quotation is from ${chosen.vendor}.`, 409);
    const deliveryDate = dateField(body.deliveryDate, 'delivery date', true), paymentTerms = clean(body.paymentTerms, 200);
    if (deliveryDate < today) refuse('The delivery date has passed.');
    // A requisition and a department purchase are approved without VAT.
    const approved = row.way === 'request' ? row.amount : two(row.amount * 1.05), total = chosen ? chosen.price : approved;
    if (row.way !== 'requisition' && total > approved + 0.005) refuse(`The quotation is ${aed(total)}. Only ${aed(approved)} was approved.`, 409);
    if (!(total > 0)) refuse('This purchase has no amount.');
    let number: string;
    if (row.way === 'request') {
      number = String((await step('LPO Created', { vendorName: supplier, lpoTotal: total, lpoCreatedBy: by, lpoCreatedDate: now, deliveryDate, paymentTerms })).lpoNumber);
    } else if (row.way === 'requisition') {
      number = String((await step('LPO Generated', { selectedVendor: supplier, lpoDate: today, lpoTotal: total, finApproval: 'Approved', finApprovedBy: me.username, deliveryDate, paymentTerms })).lpoNumber);
    } else {
      await step('Ordered');
      // No waiting from here on: the order, its number and its document belong together.
      number = issueDocumentNumber(db, 'LPO', today, 'purchase-lpo:' + row.id);
      const stored = purchaseCodec.fromRow(tableRows<Row>(db, 'purchase_requests').find(r => r.id === row.id)!);
      const lpo = { requestId: row.id, requestTitle: row.title, lpoNumber: number, supplier, amount: total, date: today, dept: row.dept, status: 'Generated', docStatus: 'Generated', attachments: [], files: [], managerApproval: 'Approved', financeApproval: 'Approved', paymentStatus: 'Pending', createdBy: me.username, requestSubmittedBy: requester || row.requester, attachmentData: '', attachmentName: '' };
      const ok = upsert(db, 'purchase_requests', purchaseCodec.toRow({ ...stored, supplier, lpoNumber: number, deliveryDate, paymentTerms, history: [line('LPO made', number), ...(stored.history || [])] }))
        && upsert(db, 'lpos', { id: 'WF-LPO:purchase:' + row.id, lpoNo: number, desc: row.title, supplier, amount: total, date: today, dept: row.dept, reqBy: row.requester, managerApproval: 'Approved', paymentStatus: 'Pending', invoiceNo: '', status: 'Generated', data: JSON.stringify(lpo) });
      if (!ok) throw new Error('LPO write failed');
      saveDb(); bumpDataStamp('purchase_requests', 'lpos');
    }
    patchLpo({ deliveryDate, paymentTerms }, { deliveryDate, paymentTerms });
    return { ...done(`LPO ${number} made for ${supplier}, ${aed(total)}`, [requester]), number };
  }

  async function receive(): Promise<Done> {
    const receipt = { operationId: op, quantity: Number(body.quantity || 0), date: body.date, note: body.note, last: body.last === true || body.last === 'Yes', assets: body.assets === true || body.assets === 'Yes', files: body.files };
    const input = readReceipt(receipt, today);
    if (row.way === 'purchase') {
      await pass(purchaseStep, req, '/api/finance/purchasing', { id: row.id, status: 'Received', receipt });
      if (String(queryById(db, 'purchase_requests', row.id)?.status) === 'Received') patchLpo({ status: 'Received' });
      return done(`${input.quantity} arrived`, [requester], true);
    }
    const purchase = asPurchase(row), plan = planReceipt(db, purchase, input), all = plan.status === 'Received';
    if (input.assets && row.items.length > 1) refuse('This requisition has different items. Add them in the Asset register one by one.');
    addReceipt(db, purchase, input, { username: me.username, name: by });
    await write({ receipts: purchase.receipts, ...(all ? { goodsClosed: true, ...(row.way === 'requisition' ? { status: 'Goods Received', deliveryNote: input.note, grnRef: input.note, goodsStatus: 'Received' } : {}) } : {}) },
      input.quantity ? `${input.quantity} of ${row.ordered} arrived` : 'Nothing more will come', input.note);
    if (all) patchLpo({ status: 'Received' });
    if (input.assets) bumpDataStamp('asset_records');
    return done(all ? 'the goods arrived' : `${input.quantity} of ${row.ordered} arrived`, [requester]);
  }
}
