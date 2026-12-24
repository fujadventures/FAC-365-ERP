import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { canReadFinance } from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { issueDocumentNumber } from '@/lib/document-number';
import { bumpDataStamp } from '@/app/api/sync/store';
import { newId, nowIso } from '@/lib/finance-store';

/**
 * POST — issue an official Finance letter for a request.
 *
 * The reference (`FAC-LTR-OUT-<year>-<nnnnn>`) is allocated by the shared
 * document-number engine inside the database transaction, so two browsers can
 * never mint the same letter number. The letter is stored in `admin_letters`,
 * which also feeds the Administration register.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canReadFinance(auth.user)) {
    return NextResponse.json({ error: 'Finance access is required.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const subject = String(body.subject || '').trim();
    if (!subject) return NextResponse.json({ error: 'A subject is required.' }, { status: 400 });

    const requestId = String(body.requestId || '');
    const date = String(body.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const id = newId('LTR');
    const db = await getDb();
    // The same key the table's own numbering uses, so the letter keeps one number.
    const letterNo = issueDocumentNumber(db, 'LTR-OUT', date, `admin_letters:${id}`);

    const letter = {
      id,
      refNo: requestId,
      letterNo,
      subject,
      recipient: String(body.recipient || ''),
      body: String(body.body || '').replace(/\{\{LETTER_NO\}\}/g, letterNo),
      category: 'Finance',
      status: 'Draft',
      date,
      createdBy: auth.username,
      notes: requestId,
      attachments: '[]',
      comments: '[]',
      updatedAt: nowIso(),
    };

    if (!upsert(db, 'admin_letters', letter)) {
      return NextResponse.json({ error: 'The letter could not be saved.' }, { status: 500 });
    }
    saveDb();
    bumpDataStamp('admin_letters');
    return NextResponse.json({ success: true, letter }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'The letter could not be issued.' }, { status: 400 });
  }
}
