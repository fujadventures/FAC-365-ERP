import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinanceCsrf } from '@/lib/finance-access';
import { extractInvoiceFields } from '@/lib/invoice-parse';
import { checkRateLimit } from '@/lib/rate-limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface PdfTextItem { str?: string; transform?: number[]; hasEOL?: boolean }
interface PdfTextContent { items: PdfTextItem[] }
interface PdfPage { getTextContent: () => Promise<PdfTextContent> }
interface PdfDocument { numPages: number; getPage: (page: number) => Promise<PdfPage> }
interface PdfModule {
  getDocument: (options: { data: Uint8Array; useSystemFonts?: boolean; disableFontFace?: boolean; isEvalSupported?: boolean }) => { promise: Promise<PdfDocument> };
}

function textFromItems(content: PdfTextContent): string {
  let text = '';
  let currentY: number | null = null;
  let line = '';
  for (const item of content.items) {
    if (typeof item.str !== 'string') continue;
    const y = Math.round(Number(item.transform?.[5] ?? 0));
    if (currentY !== null && Math.abs(y - currentY) > 2 && line.trim()) {
      text += line.trim() + '\n';
      line = '';
    }
    currentY = y;
    line += (line ? ' ' : '') + item.str;
    if (item.hasEOL && line.trim()) {
      text += line.trim() + '\n';
      line = '';
      currentY = null;
    }
  }
  if (line.trim()) text += line.trim() + '\n';
  return text;
}

export async function POST(req: NextRequest) {
  const auth = await authenticateFinanceCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(`extract-document:${auth.username.toLowerCase()}:${ip}`, 20, 60000)) {
    return NextResponse.json({ error: 'Too many extraction requests. Try again in 1 minute.' }, { status: 429 });
  }

  let body: { name?: string; type?: string; dataUrl?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }

  const name = String(body.name || '').toLowerCase();
  const dataUrl = String(body.dataUrl || '');
  const isPdf = body.type === 'application/pdf' || name.endsWith('.pdf') || dataUrl.startsWith('data:application/pdf');
  if (!isPdf) return NextResponse.json({ error: 'Only PDF extraction is handled by this endpoint.' }, { status: 415 });

  const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : '';
  if (!base64) return NextResponse.json({ error: 'The PDF file is empty.' }, { status: 400 });
  let buffer: Buffer;
  try { buffer = Buffer.from(base64, 'base64'); } catch { return NextResponse.json({ error: 'The PDF file could not be decoded.' }, { status: 400 }); }
  if (!buffer.length) return NextResponse.json({ error: 'The PDF file is empty.' }, { status: 400 });
  if (buffer.length > 8 * 1024 * 1024) return NextResponse.json({ error: 'PDF is larger than 8 MB.' }, { status: 413 });

  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as PdfModule;
    // In Node the fake-worker loader cannot resolve pdf.worker.mjs after
    // bundling, so expose the worker module on globalThis (the documented
    // pdfjs fake-worker hook) before opening the document.
    const worker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
    const pdf = await pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: false,
      disableFontFace: true,
      isEvalSupported: false,
    }).promise;
    let text = '';
    const pages = Math.min(pdf.numPages, 3);
    for (let pageNumber = 1; pageNumber <= pages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      text += textFromItems(await page.getTextContent());
    }
    if (!text.trim()) return NextResponse.json({ ok: true, empty: true });
    const parsed = extractInvoiceFields(text, 'pdf-text');
    return NextResponse.json({ ok: true, ...parsed });
  } catch (error) {
    return NextResponse.json({
      error: 'The PDF text layer could not be read. It may be a scanned document.',
      detail: error instanceof Error ? error.message : '',
    }, { status: 422 });
  }
}
