/**
 * Private storage for employee file attachments.
 *
 * Files live under `<project>/data/employee-files/<empId>/` — outside `public/`
 * so Next.js never serves them directly. Every byte is fetched through an
 * authenticated API route that streams the file after a permission check.
 *
 * Naming: `<docId>-<slug>.<ext>`; the original name is kept in the database for
 * display / download, so user-supplied names never touch the filesystem.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ALLOWED_FILE_TYPES, MAX_EMPLOYEE_FILE_BYTES, fileExtension } from '@/lib/employee-docs';
import { DATA_DIR } from '@/lib/data-paths';

const ROOT = path.join(DATA_DIR, 'employee-files');

export interface StoredEmployeeFile {
  fileName: string;
  fileType: string;
  fileSize: number;
  filePath: string; // relative to ROOT, always with forward slashes
}

function safeSegment(value: string): string {
  return String(value || '').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120) || 'file';
}

/** Browsers send MIME with parameters sometimes; compare the bare type. */
function bareType(t: string): string {
  return String(t || '').split(';')[0].trim().toLowerCase();
}

/** Reject things that are executable or script-bearing regardless of extension. */
function looksExecutable(buf: Buffer): boolean {
  if (buf.length < 2) return false;
  // MZ (Windows PE), ELF, Mach-O, shell shebang
  const head = buf.subarray(0, 4);
  if (head[0] === 0x4d && head[1] === 0x5a) return true;
  if (head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46) return true;
  if (buf.subarray(0, 2).toString('latin1') === '#!') return true;
  return false;
}

/**
 * Validate + persist one uploaded file. Throws an Error with a user-safe
 * message when validation fails; the API route maps that to HTTP 400.
 */
export async function saveEmployeeFile(params: {
  docId: string;
  empId: string;
  originalName: string;
  declaredType: string;
  buffer: Buffer;
}): Promise<StoredEmployeeFile> {
  const { docId, empId, originalName, declaredType, buffer } = params;

  if (!buffer.length) throw new Error('The uploaded file is empty.');
  if (buffer.length > MAX_EMPLOYEE_FILE_BYTES) {
    throw new Error(`File is too large. Maximum size is ${MAX_EMPLOYEE_FILE_BYTES / (1024 * 1024)} MB.`);
  }

  const ext = fileExtension(originalName);
  const expected = ALLOWED_FILE_TYPES[ext];
  if (!expected) {
    throw new Error('Unsupported file type. Allowed: PDF, JPG, PNG, WEBP, DOC/DOCX, XLS/XLSX, CSV, TXT.');
  }
  const declared = bareType(declaredType);
  if (declared && declared !== 'application/octet-stream' && declared !== expected) {
    throw new Error('The file content type does not match its extension.');
  }
  if (looksExecutable(buffer)) {
    throw new Error('The file appears to contain executable content and was rejected.');
  }
  // HTML/SVG masquerading as text can execute script when previewed.
  if (ext === 'txt' || ext === 'csv') {
    const text = buffer.subarray(0, 512).toString('utf8').trim().toLowerCase();
    if (text.startsWith('<!doctype html') || text.startsWith('<html') || text.includes('<script')) {
      throw new Error('The file appears to contain HTML/script content and was rejected.');
    }
  }

  const dir = path.join(ROOT, safeSegment(empId));
  await fs.mkdir(dir, { recursive: true });
  const fileName = `${safeSegment(docId)}-${safeSegment(path.basename(originalName, path.extname(originalName))).slice(0, 60)}.${ext}`;
  const abs = path.join(dir, fileName);
  await fs.writeFile(abs, buffer, { flag: 'wx' });

  return {
    fileName: originalName.slice(0, 200),
    fileType: expected,
    fileSize: buffer.length,
    filePath: `${safeSegment(empId)}/${fileName}`,
  };
}

/** Resolve a stored relative path, refusing anything that escapes ROOT. */
export function resolveEmployeeFile(relPath: string): string {
  const rel = String(relPath || '').replace(/\\/g, '/');
  if (!rel || rel.includes('..')) throw new Error('Invalid file reference.');
  const abs = path.resolve(ROOT, rel);
  if (!abs.startsWith(path.resolve(ROOT) + path.sep)) throw new Error('Invalid file reference.');
  return abs;
}

export async function readEmployeeFile(relPath: string): Promise<Buffer> {
  return fs.readFile(resolveEmployeeFile(relPath));
}

export async function removeEmployeeFile(relPath: string): Promise<void> {
  try {
    await fs.unlink(resolveEmployeeFile(relPath));
  } catch {
    /* already gone — deletion must not fail the record operation */
  }
}

/** Server-side opaque id for a document row. */
export function newDocId(): string {
  return `DOC-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}
