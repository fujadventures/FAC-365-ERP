import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { checkRateLimit } from '@/lib/rate-limiter';
import { getDb, queryAll, queryById } from '@/lib/db';
import { createOrUpdate, bumpDataStamp } from '@/app/api/sync/store';
import { writeAudit } from '@/lib/audit-store';
import { newDocId, saveEmployeeFile } from '@/lib/employee-storage';
import { resolveDocScope } from '@/lib/employee-doc-access';
import { EMPLOYEES } from '@/data/employees';
import {
  ALL_DOC_CATEGORIES,
  canManageEmployeeDocs,
  canViewEmployeeDoc,
  docStatus,
  fileExtension,
  isSensitiveCategory,
} from '@/lib/employee-docs';

/**
 * Employee File Management — document register.
 *
 * GET  list documents visible to the signed-in user (optionally filtered by
 *      empId/search; sensitive categories are filtered server-side).
 * POST multipart upload: file + metadata. HR admin / HR officers only.
 *
 * File bytes never travel through this route's GET; downloads are streamed by
 * /api/hr/documents/[id] after the same permission check.
 */

const AUDIT_MODULE = 'hr.documents';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface DocRow extends Record<string, unknown> {
  id: string;
  empId: string;
  category: string;
  expiryDate?: string;
}

function publicRow(row: Record<string, unknown>): Record<string, unknown> {
  const out = { ...row };
  delete out.filePath; // private storage path never leaves the server
  delete out.data;     // legacy inline base64 payload (if any)
  const stored = String(row.status || '');
  // Lifecycle states win over the derived expiry state; everything else is
  // recomputed from expiryDate so the badge is never stale.
  out.status = stored === 'Replaced' || stored === 'Deleted' ? stored : docStatus(out.expiryDate as string);
  out.hasFile = !!(row.filePath || row.data);
  return out;
}

function isValidDate(v: unknown): boolean {
  if (v === undefined || v === null || v === '') return true;
  const s = String(v).slice(0, 10);
  return DATE_RE.test(s) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime());
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const empId = (searchParams.get('empId') || '').trim();
  const category = (searchParams.get('category') || '').trim();
  const status = (searchParams.get('status') || '').trim();
  const q = (searchParams.get('q') || '').trim().toLowerCase();
  const expiryDays = Number(searchParams.get('expiryDays') || 0);
  const includeReplaced = searchParams.get('includeReplaced') === '1';

  const db = await getDb();
  const scope = await resolveDocScope(auth.user);
  const employeesById = new Map(scope.employees.map(e => [String(e.id), e]));
  const rows = queryAll(db, 'employee_documents') as DocRow[];

  const visible = rows
    .filter(r => !r.deletedAt)
    .filter(r => includeReplaced || String(r.status || '') !== 'Replaced')
    .filter(r => {
      const emp = employeesById.get(String(r.empId)) || {};
      return canViewEmployeeDoc(auth.user, {
        empId: String(r.empId),
        empEmail: String(emp.email || ''),
        empDept: String(emp.dept || ''),
        category: String(r.category || ''),
      }, scope);
    })
    .filter(r => {
      if (empId && String(r.empId) !== empId) return false;
      if (category && String(r.category) !== category) return false;
      if (status) {
        if (docStatus(r.expiryDate) !== status) return false;
      }
      if (expiryDays > 0) {
        const exp = String(r.expiryDate || '');
        if (!exp) return false;
        const days = Math.round((new Date(`${exp.slice(0, 10)}T00:00:00Z`).getTime() - new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`).getTime()) / 86400000);
        if (days < 0 || days > expiryDays) return false;
      }
      if (q) {
        const emp = employeesById.get(String(r.empId)) || {};
        const hay = [
          r.title, r.name, r.docNumber, r.category, r.description, r.notes,
          r.employeeName, emp.name, emp.id,
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map(publicRow);

  return NextResponse.json(visible, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(`hr-doc-upload:${auth.username.toLowerCase()}:${ip}`, 30, 60000)) {
    return NextResponse.json({ error: 'Too many upload requests. Try again in 1 minute.' }, { status: 429 });
  }
  if (!canManageEmployeeDocs(auth.user)) {
    return NextResponse.json(
      { error: 'Only HR administrators and authorised HR officers can add employee documents.' },
      { status: 403 },
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Upload must be sent as multipart/form-data.' }, { status: 400 });
  }

  const field = (name: string): string => String(form.get(name) ?? '').trim();
  const empId = field('empId');
  const category = field('category');
  const replaceId = field('replaceId');
  const rf = form.get('file');

  if (!empId) return NextResponse.json({ error: 'Select the employee this document belongs to.' }, { status: 400 });
  if (!category || !ALL_DOC_CATEGORIES.includes(category)) {
    return NextResponse.json({ error: 'Select a valid document category.' }, { status: 400 });
  }
  if (!rf || typeof rf === 'string') {
    return NextResponse.json({ error: 'Attach the document file.' }, { status: 400 });
  }
  const file = rf as File;

  const issueDate = field('issueDate').slice(0, 10);
  const expiryDate = field('expiryDate').slice(0, 10);
  if (!isValidDate(issueDate)) return NextResponse.json({ error: 'Issue date must be YYYY-MM-DD.' }, { status: 400 });
  if (!isValidDate(expiryDate)) return NextResponse.json({ error: 'Expiry date must be YYYY-MM-DD.' }, { status: 400 });
  if (issueDate && expiryDate && expiryDate < issueDate) {
    return NextResponse.json({ error: 'Expiry date cannot be earlier than the issue date.' }, { status: 400 });
  }

  const db = await getDb();
  let employee = queryById(db, 'employees', empId);
  if (!employee) {
    // Core-table fallback: HR runs on the canonical employee list, which is
    // mirrored to the DB on first use. Documents still link by the same id.
    const canonical = EMPLOYEES.find(e => e.id === empId);
    if (!canonical) return NextResponse.json({ error: 'Unknown employee id.' }, { status: 404 });
    employee = { ...canonical } as unknown as Record<string, unknown>;
  }

  // Sensitive files (medical, disciplinary, personal, salary) additionally
  // require the managing role, which is checked above — but keep the guard
  // explicit so future role changes cannot silently widen access.
  if (isSensitiveCategory(category) && !canManageEmployeeDocs(auth.user)) {
    return NextResponse.json({ error: 'This document category is restricted.' }, { status: 403 });
  }

  let previous: Record<string, unknown> | null = null;
  if (replaceId) {
    previous = queryById(db, 'employee_documents', replaceId);
    if (!previous || String(previous.empId) !== empId) {
      return NextResponse.json({ error: 'The document being replaced was not found for this employee.' }, { status: 404 });
    }
  }

  const id = newDocId();
  let stored;
  try {
    stored = await saveEmployeeFile({
      docId: id,
      empId,
      originalName: file.name || `${category.replace(/\s+/g, '-')}.${fileExtension(file.name) || 'dat'}`,
      declaredType: file.type,
      buffer: Buffer.from(await file.arrayBuffer()),
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || 'File rejected.' }, { status: 400 });
  }

  const title = field('name') || stored.fileName;
  const version = previous ? Number(previous.version || 1) + 1 : 1;
  const now = new Date().toISOString();
  const record: Record<string, unknown> = {
    id,
    empId,
    employeeName: String(employee.name || ''),
    name: title.slice(0, 200),
    category,
    type: fileExtension(stored.fileName).toUpperCase() || 'FILE',
    docNumber: field('docNumber').slice(0, 120),
    issueDate,
    expiryDate,
    uploadedBy: auth.user.name || auth.username,
    uploadedById: auth.username,
    uploadDate: now,
    fileSize: stored.fileSize,
    version,
    status: docStatus(expiryDate),
    notes: field('notes').slice(0, 2000),
    description: field('description').slice(0, 2000),
    fileName: stored.fileName,
    fileType: stored.fileType,
    filePath: stored.filePath,
    previousId: previous ? String(previous.id) : '',
    replacedBy: '',
    data: '',
  };

  const ok = await createOrUpdate('employee_documents', record);
  if (!ok) {
    return NextResponse.json({ error: 'Could not save the document record.' }, { status: 500 });
  }

  if (previous) {
    await createOrUpdate('employee_documents', {
      ...previous,
      status: 'Replaced',
      replacedBy: id,
    });
    await writeAudit({
      action: 'employee-document.replace',
      actor: auth.username,
      module: AUDIT_MODULE,
      target: id,
      details: `Replaced ${String(previous.id)} (v${Number(previous.version || 1)}) with v${version} for ${empId} — ${title}`,
    });
  } else {
    await writeAudit({
      action: 'employee-document.upload',
      actor: auth.username,
      module: AUDIT_MODULE,
      target: id,
      details: `Uploaded "${title}" (${category}) for ${empId} — ${stored.fileName}, ${stored.fileSize} bytes`,
    });
  }

  bumpDataStamp('employee_documents');
  return NextResponse.json({ success: true, document: publicRow(record) }, { status: 201 });
}
