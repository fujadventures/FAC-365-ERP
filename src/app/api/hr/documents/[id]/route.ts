import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, queryById } from '@/lib/db';
import { createOrUpdate, bumpDataStamp } from '@/app/api/sync/store';
import { writeAudit } from '@/lib/audit-store';
import { readEmployeeFile, removeEmployeeFile } from '@/lib/employee-storage';
import { resolveDocScope } from '@/lib/employee-doc-access';
import { canManageEmployeeDocs, canViewEmployeeDoc, fileExtension } from '@/lib/employee-docs';

/**
 * One employee document.
 *
 * GET    ?mode=preview|download  — streams the file after a permission check.
 * DELETE                         — HR admin only; removes bytes + soft-deletes
 *                                  the register row so history is preserved.
 *
 * There is deliberately no public path: bytes are only reachable through this
 * authenticated handler.
 */

const AUDIT_MODULE = 'hr.documents';
const INLINE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain'];

function contentDisposition(kind: 'inline' | 'attachment', name: string): string {
  const ascii = name.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

function legacyDataUrl(data: unknown): { buffer: Buffer; mime: string } | null {
  const s = String(data || '');
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(s);
  if (!m) return null;
  try {
    const mime = m[1] || 'application/octet-stream';
    const buffer = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
    return { buffer, mime };
  } catch {
    return null;
  }
}

async function loadDoc(id: string) {
  const db = await getDb();
  return queryById(db, 'employee_documents', id);
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  const doc = await loadDoc(id);
  if (!doc || doc.deletedAt) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
  }

  const scope = await resolveDocScope(auth.user);
  const employee = scope.employees.find(e => String(e.id) === String(doc.empId)) || {};
  const allowed = canViewEmployeeDoc(auth.user, {
    empId: String(doc.empId),
    empEmail: String(employee.email || ''),
    empDept: String(employee.dept || ''),
    category: String(doc.category || ''),
  }, scope);

  if (!allowed) {
    await writeAudit({
      action: 'employee-document.denied',
      actor: auth.username,
      module: AUDIT_MODULE,
      target: id,
      details: `Blocked access to "${String(doc.name || '')}" (${String(doc.category || '')}) for ${String(doc.empId || '')}`,
    });
    return NextResponse.json({ error: 'You do not have permission to open this document.' }, { status: 403 });
  }

  const mode = (new URL(req.url).searchParams.get('mode') || 'download') === 'preview' ? 'preview' : 'download';

  let buffer: Buffer | null = null;
  let mime = String(doc.fileType || '');
  let downloadName = String(doc.fileName || doc.name || 'document');

  if (doc.filePath) {
    try {
      buffer = await readEmployeeFile(String(doc.filePath));
    } catch {
      return NextResponse.json({ error: 'The stored file is missing on disk.' }, { status: 410 });
    }
  } else if (doc.data) {
    const legacy = legacyDataUrl(doc.data);
    if (legacy) {
      buffer = legacy.buffer;
      mime = legacy.mime;
      downloadName = `${String(doc.name || 'document')}.${fileExtension(String(doc.fileName || doc.name)) || 'dat'}`;
    }
  }

  if (!buffer) {
    return NextResponse.json({ error: 'No file is attached to this document record.' }, { status: 404 });
  }
  if (!mime) mime = 'application/octet-stream';

  await writeAudit({
    action: mode === 'preview' ? 'employee-document.preview' : 'employee-document.download',
    actor: auth.username,
    module: AUDIT_MODULE,
    target: id,
    details: `${mode === 'preview' ? 'Previewed' : 'Downloaded'} "${String(doc.name || '')}" for ${String(doc.empId || '')} — ${downloadName}`,
  });

  const inline = mode === 'preview' && INLINE_TYPES.includes(mime);
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Content-Length': String(buffer.length),
      'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', downloadName),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store, max-age=0',
    },
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canManageEmployeeDocs(auth.user)) {
    return NextResponse.json({ error: 'Only HR administrators can delete employee documents.' }, { status: 403 });
  }

  const { id } = await params;
  const doc = await loadDoc(id);
  if (!doc || doc.deletedAt) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
  }

  if (doc.filePath) await removeEmployeeFile(String(doc.filePath));

  await createOrUpdate('employee_documents', {
    ...doc,
    status: 'Deleted',
    deletedAt: new Date().toISOString(),
    data: '', // drop any legacy inline payload
  });
  bumpDataStamp('employee_documents');

  await writeAudit({
    action: 'employee-document.delete',
    actor: auth.username,
    module: AUDIT_MODULE,
    target: id,
    details: `Deleted "${String(doc.name || '')}" (${String(doc.category || '')}) for ${String(doc.empId || '')} — ${String(doc.fileName || 'no file')}`,
  });

  return NextResponse.json({ success: true });
}
