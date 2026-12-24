import { NextResponse, type NextRequest } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { dubaiToday, tableRows } from '@/lib/marketing-server';
import { checkRateLimit } from '@/lib/rate-limiter';
import { certStage, day, num, text } from '@/lib/training-rules';
import { saveTrainingRecord, trainingRecords } from '@/lib/training-server';

export const dynamic = 'force-dynamic';

const HOUR = 60 * 60 * 1000;
/**
 * Public: whether a certificate is real. Only the random code printed in its QR
 * finds it, so nobody can list the certificates or guess the next number.
 */
export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  if (!checkRateLimit('verify:' + ip, 30)) return NextResponse.json({ error: 'Too many checks. Please wait a minute.' }, { status: 429 });
  const code = req.nextUrl.searchParams.get('code') || '';
  const db = await getDb();
  const cert = /^[a-f0-9]{24}$/.test(code) ? tableRows(db, 'training_certificates').find(row => row.code === code) : undefined;
  if (!cert) return NextResponse.json({ error: 'This certificate is not in our register.' }, { status: 404 });
  const today = dubaiToday();
  // One count per certificate and hour, because every saved count rewrites the database file.
  if (checkRateLimit('verify-count:' + code, 1, HOUR)) {
    const id = `qr:${cert.id}:${today}`;
    saveTrainingRecord(db, 'qr-check', id, { certificateId: cert.id, date: today, count: num(trainingRecords(db, 'qr-check').find(row => row.id === id)?.count) + 1 }, new Date().toISOString());
    saveDb();
  }
  return NextResponse.json({ name: text(cert.studentName), course: text(cert.courseName), number: text(cert.number), issued: day(cert.issueDate), expires: day(cert.expiryDate), signedBy: text(cert.signedBy), outside: cert.type === 'Outside', status: certStage(cert, today) }, { headers: { 'Cache-Control': 'no-store' } });
}
