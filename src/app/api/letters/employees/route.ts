import { NextResponse, type NextRequest } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb, queryAll } from '@/lib/db';
import { payText } from '@/lib/letter-print';
import { handlesLetters } from '@/lib/letter-rules';
import { dubaiToday } from '@/lib/marketing-server';

export const dynamic = 'force-dynamic';

/** The staff details a letter may name. It says whether HR has a salary on file, never the figure. */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  if (!handlesLetters(auth.user)) return NextResponse.json({ error: 'Only Administration writes these letters.' }, { status: 403 });
  const db = await getDb();
  const today = dubaiToday();
  const people = queryAll(db, 'employees').filter(row => !row.isDeleted && !/^(terminated|resigned|left|inactive)$/i.test(String(row.status || ''))).map(row => ({
    id: String(row.id), name: String(row.name || ''), number: String(row.employeeId || row.id), job: String(row.designation || row.role || ''),
    dept: String(row.dept || ''), joined: String(row.joinDate || '').slice(0, 10), nationality: String(row.nationality || ''), hasSalary: !!payText(db, String(row.id), false, today),
  })).sort((a, b) => a.name.localeCompare(b.name));
  return NextResponse.json(people, { headers: { 'Cache-Control': 'no-store' } });
}
