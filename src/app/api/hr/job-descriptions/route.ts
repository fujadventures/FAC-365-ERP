import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import jobDescriptions from '@/data/job-descriptions.json';

/**
 * GET /api/hr/job-descriptions
 * The approved role cards (38 documents, 7 units) as structured data. Read-only:
 * the cards are maintained by HR on the source documents, not edited per request.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { searchParams } = new URL(req.url);
  const unit = searchParams.get('unit');
  const q = (searchParams.get('q') || '').toLowerCase();
  let documents = jobDescriptions.documents;
  if (unit) documents = documents.filter(doc => doc.unit === unit);
  if (q) documents = documents.filter(doc => `${doc.title} ${doc.code} ${doc.unit} ${doc.summary}`.toLowerCase().includes(q));
  return NextResponse.json({ ...jobDescriptions, documents });
}
