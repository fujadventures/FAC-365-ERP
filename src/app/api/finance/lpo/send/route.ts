import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinanceCsrf } from '@/lib/finance-access';
import { getDb, queryById, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { findSupplierContact, lpoBlocked, markLpoSent } from '@/lib/lpo-document';
import { sendEmail, isEmailConfigured } from '@/lib/email';
import { writeAudit } from '@/lib/audit-store';
import { dubaiDate } from '@/lib/department-kpis';
import { addNotification } from '@/lib/notification-store';
import { checkRateLimit } from '@/lib/rate-limiter';

export const dynamic = 'force-dynamic';

const money = (value: unknown) => 'AED ' + (Number(value) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });

/**
 * POST — send the signed purchase order to the supplier.
 *
 * Finance, not the requester, issues orders to vendors, so this is a Finance
 * action. Nothing is sent unless the signed document exists and the supplier
 * has one clear email in Payables; guessing a vendor address with a purchase
 * order is worse than refusing.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateFinanceCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(`lpo-send:${auth.username.toLowerCase()}:${ip}`, 15, 60000)) {
    return NextResponse.json({ error: 'Too many send requests. Try again in 1 minute.' }, { status: 429 });
  }

  let body: { lpoId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const lpoId = String(body.lpoId || '').trim().slice(0, 120);
  if (!lpoId) return NextResponse.json({ error: 'LPO id is required.' }, { status: 400 });

  const blocked = await lpoBlocked(lpoId, true);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });

  const db = await getDb();
  const row = queryById(db, 'lpos', lpoId);
  if (!row) return NextResponse.json({ error: 'LPO not found.' }, { status: 404 });
  let blob: Record<string, unknown> = {};
  try { blob = JSON.parse(String(row.data || '{}')); } catch { blob = {}; }

  const lpoNumber = String(blob.lpoNumber || row.lpoNo || lpoId);
  const attachment = String(blob.attachmentData || '');
  if (!attachment) {
    return NextResponse.json({ error: 'Upload the signed LPO before sending it to the supplier.' }, { status: 409 });
  }

  const supplierName = String(blob.supplier || row.supplier || '');
  const contact = await findSupplierContact(supplierName);
  if ('error' in contact) return NextResponse.json({ error: contact.error }, { status: 409 });

  if (!isEmailConfigured()) {
    return NextResponse.json({ error: 'Email is not configured on this server, so the LPO cannot be sent. Set the SMTP settings and try again.' }, { status: 502 });
  }

  const requestedBy = String(blob.requestSubmittedBy || blob.createdBy || '');
  const sent = await sendEmail({
    to: [contact.email],
    subject: `Purchase Order ${lpoNumber} — Fujairah Adventures Centre`,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1c1a14">
      <p>Dear ${contact.name},</p>
      <p>Please find attached purchase order <strong>${lpoNumber}</strong> from Fujairah Adventures Centre.</p>
      <table cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:14px">
        <tr><td style="color:#666">Supplier</td><td><strong>${contact.name}</strong></td></tr>
        <tr><td style="color:#666">Description</td><td>${String(blob.requestTitle || blob.description || '')}</td></tr>
        <tr><td style="color:#666">Value</td><td><strong>${money(blob.amount || row.amount)}</strong></td></tr>
        <tr><td style="color:#666">Department</td><td>${String(blob.dept || row.dept || '')}</td></tr>
        <tr><td style="color:#666">Date</td><td>${String(blob.date || row.date || '')}</td></tr>
      </table>
      <p>Please quote this purchase order number on your invoice and delivery note.</p>
      <p style="color:#666">Issued by ${String(auth.user.name || auth.username)} on behalf of Fujairah Adventures Centre${requestedBy ? `. Requested by ${requestedBy}.` : '.'}</p>
    </div>`,
    attachments: [{
      filename: String(blob.attachmentName || `${lpoNumber}.pdf`),
      content: attachment,
      contentType: String(blob.attachmentType || 'application/pdf'),
    }],
  });

  if (!sent.success) {
    return NextResponse.json({ error: `The supplier email could not be sent: ${sent.error || 'unknown error'}` }, { status: 502 });
  }

  const recorded = await markLpoSent({
    actor: { ...auth.user, username: auth.username },
    lpoId,
    supplierEmail: contact.email,
    supplierName: contact.name,
  });
  if (!recorded.ok) return NextResponse.json({ error: recorded.error }, { status: recorded.status || 409 });

  /* The requester is told their order went out, with the address it went to -
     so nobody has to ask Finance whether the vendor was actually informed. */
  if (requestedBy) {
    await addNotification({
      id: `NOTIF-${Date.now()}-LPO`,
      dedupeKey: `lpo-sent-${lpoId}-${contact.email}`,
      user: requestedBy,
      message: `Purchase order ${lpoNumber} was sent to ${contact.name} (${contact.email}) by ${String(auth.user.name || auth.username)}.`,
      read: false,
      date: new Date().toISOString(),
      requestId: String(blob.requestId || ''),
    });
  }
  await writeAudit({
    actor: auth.username,
    action: 'LPO sent to supplier',
    module: 'Finance',
    target: lpoId,
    details: `${lpoNumber} sent to ${contact.name} <${contact.email}>`,
  });
  saveDb();
  bumpDataStamp('lpos', 'finance_workflow_records');

  return NextResponse.json({ ok: true, lpoNumber, sentTo: contact.email, sentAt: dubaiDate() });
}
