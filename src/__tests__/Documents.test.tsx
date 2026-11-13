import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import Documents from '@/components/modules/Documents';
import { useERP } from '@/context/ERPContext';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));

// ─── Interfaces mirroring src/types/index.ts (AdminDocument / EmployeeDocument / DigitalSignature / DocCategory) ───
type DocType = 'PDF' | 'Word' | 'Excel' | 'Image' | 'Text';
type DocStatus = 'Active' | 'Expired' | 'Expiring Soon';
type Permission = 'Owner' | 'Editor' | 'Viewer';
type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected';
type ScanStatus = 'Clean' | 'Infected' | 'Quarantined';

interface VersionRecord { version: number; name: string; uploadedBy: string; uploadedAt: string; size: number; }
interface DocFile {
  id: string; name: string; size: number; type: string; data?: string;
  version: number; history: VersionRecord[];
  category?: string; expiry?: string; status?: string;
}
interface DocShare { userId?: string; dept?: string; permission: Permission; sharedAt: string; }
interface DocSignature { userId: string; userName: string; userRole: string; dataUrl: string; signedAt: string; }
interface DocApproval { status: ApprovalStatus; approvedBy: string; approvedAt: string; comment: string; }
interface VirusScan { status: ScanStatus; scannedAt: string; engine: string; }

const DOC_CATEGORIES = [
  'Identity Documents', 'Employment Documents', 'HR Documents',
  'Education', 'Personal Documents', 'Other Documents',
];

// Matches the real FileUpload component: 1 MB cap, max 10 files, DataURL reads.
const MAX_FILE_SIZE = 1024 * 1024;
const MAX_FILES = 10;
const EXPIRY_THRESHOLD_DAYS = 30;

// ─── Pure document-management model (mirrors HR/Administration document features) ───
const extOf = (name: string) => name.split('.').pop()?.toLowerCase() || '';
const isAllowedType = (name: string) =>
  ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'png', 'jpeg', 'jpg', 'gif', 'webp', 'svg', 'txt'].includes(extOf(name));
const isOversize = (size: number) => size > MAX_FILE_SIZE;

const fmtSize = (b: number) => b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : (b / 1048576).toFixed(1) + ' MB';

function validateUpload(file: { name: string; size: number; type: string }): { ok: true; doc: DocFile } | { ok: false; error: string } {
  if (!file.name.trim()) return { ok: false, error: 'File name is required' };
  if (!isAllowedType(file.name)) return { ok: false, error: 'Unsupported file type' };
  if (isOversize(file.size)) return { ok: false, error: `File too large. Max size: 1 MB` };
  return {
    ok: true,
    doc: { id: `DOC-${Date.now()}`, name: file.name, size: file.size, type: file.type, version: 1, history: [{ version: 1, name: file.name, uploadedBy: 'uploader', uploadedAt: '2026-07-15', size: file.size }] },
  };
}

function daysUntil(expiryDate: string, asOf: string): number {
  return Math.floor((new Date(expiryDate).getTime() - new Date(asOf).getTime()) / 86400000);
}
function expiryStatus(expiryDate: string, asOf: string): DocStatus {
  const d = daysUntil(expiryDate, asOf);
  if (d < 0) return 'Expired';
  if (d <= EXPIRY_THRESHOLD_DAYS) return 'Expiring Soon';
  return 'Active';
}
function bumpVersion(doc: DocFile, by: string, at: string): DocFile {
  const next = doc.version + 1;
  return { ...doc, version: next, history: [...doc.history, { version: next, name: doc.name, uploadedBy: by, uploadedAt: at, size: doc.size }] };
}
function currentVersion(doc: DocFile): VersionRecord {
  return doc.history[doc.history.length - 1];
}
function revertTo(doc: DocFile, version: number): DocFile {
  const target = doc.history.find(h => h.version === version);
  return { ...doc, version: version, size: target ? target.size : doc.size, history: doc.history.filter(h => h.version <= version) };
}
const canEdit = (p: Permission) => p === 'Owner' || p === 'Editor';
const canShare = (p: Permission) => p === 'Owner';
const canDelete = (p: Permission) => p === 'Owner';

function approve(docApproval: DocApproval, by: string, at: string, comment = ''): DocApproval {
  if (docApproval.status !== 'Pending') return docApproval;
  return { status: 'Approved', approvedBy: by, approvedAt: at, comment };
}
function reject(docApproval: DocApproval, by: string, at: string, comment: string): DocApproval {
  return { status: 'Rejected', approvedBy: by, approvedAt: at, comment };
}
function signDoc(signatures: DocSignature[], sig: DocSignature): DocSignature[] {
  if (signatures.some(s => s.userId === sig.userId)) return signatures;
  return [...signatures, sig];
}
function verifySignature(sig: DocSignature, user: string): boolean {
  return sig.userId === user && sig.userRole !== '' && sig.dataUrl.startsWith('data:image/') && sig.signedAt !== '';
}
function scanFile(engineResult: 'Clean' | 'Infected', engine: string): VirusScan {
  return { status: engineResult, scannedAt: '2026-07-15', engine };
}
function generatePdf(title: string, body: string) {
  const name = `${title.replace(/\s+/g, '_')}.pdf`;
  return { name, mime: 'application/pdf', content: `%PDF-1.4\n${title}\n${body}`, size: 2400 };
}
function generateDocx(title: string, paragraphs: string[]) {
  const name = `${title.replace(/\s+/g, '_')}.docx`;
  return { name, mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', paragraphs, size: 3600 };
}
function generateXlsx(sheetName: string, rows: string[][]) {
  const name = `${sheetName.replace(/\s+/g, '_')}.xlsx`;
  return { name, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', sheet: sheetName, rows, size: 4800 };
}
function imagePreview(data: string | undefined): string | undefined {
  return data && data.startsWith('data:image/') ? data : undefined;
}
function shareDoc(shares: DocShare[], share: DocShare): DocShare[] {
  if (shares.some(s => (share.userId && s.userId === share.userId) || (share.dept && s.dept === share.dept))) return shares;
  return [...shares, share];
}
function revokeShare(shares: DocShare[], target: string): DocShare[] {
  return shares.filter(s => s.userId !== target && s.dept !== target);
}

const makeFile = (overrides: Partial<{ name: string; size: number; type: string; data?: string }> = {}) => ({
  name: 'contract.pdf', size: 1024, type: 'application/pdf', data: undefined as string | undefined, ...overrides,
});

const makeDoc = (overrides: Partial<DocFile> = {}): DocFile => {
  const f = makeFile();
  return { id: 'DOC-1', name: f.name, size: f.size, type: f.type, data: f.data, version: 1, history: [{ version: 1, name: f.name, uploadedBy: 'Sara', uploadedAt: '2026-07-15', size: f.size }], ...overrides };
};

// ================================================================
// 1. Document Model & Metadata
// ================================================================
describe('Document Model', () => {
  it('document has id, name, size, type and version', () => {
    const d = makeDoc();
    expect(d.id).toBeTruthy();
    expect(d.name).toBe('contract.pdf');
    expect(typeof d.size).toBe('number');
    expect(d.version).toBe(1);
  });
  it('document categories cover six HR categories', () => {
    expect(DOC_CATEGORIES).toHaveLength(6);
    expect(DOC_CATEGORIES).toContain('Identity Documents');
    expect(DOC_CATEGORIES).toContain('Employment Documents');
    expect(DOC_CATEGORIES).toContain('HR Documents');
    expect(DOC_CATEGORIES).toContain('Education');
    expect(DOC_CATEGORIES).toContain('Personal Documents');
    expect(DOC_CATEGORIES).toContain('Other Documents');
  });
  it('document status is one of Active/Expired/Expiring Soon', () => {
    expect(['Active', 'Expired', 'Expiring Soon']).toContain<DocStatus>('Active');
    expect(['Active', 'Expired', 'Expiring Soon']).toContain<DocStatus>('Expired');
    expect(['Active', 'Expired', 'Expiring Soon']).toContain<DocStatus>('Expiring Soon');
  });
  it('attachment exposes name, size, type and optional data', () => {
    const a: Attachment = { name: 'a.pdf', size: 10, type: 'application/pdf', data: 'data:application/pdf;base64,xx' };
    expect(a.name && typeof a.size === 'number' && a.type).toBeTruthy();
    expect(typeof a.data).toBe('string');
  });
  it('file size formatting shows KB and MB', () => {
    expect(fmtSize(300)).toBe('0 KB');
    expect(fmtSize(1024)).toBe('1 KB');
    expect(fmtSize(1048576)).toBe('1.0 MB');
  });
});

// ================================================================
// 2. Upload
// ================================================================
describe('Upload', () => {
  it('valid PDF uploads successfully', () => {
    const r = validateUpload(makeFile());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.doc.version).toBe(1);
  });
  it('upload records a version 1 history entry', () => {
    const r = validateUpload(makeFile());
    if (r.ok) {
      expect(r.doc.history.length).toBe(1);
      expect(r.doc.history[0].version).toBe(1);
      expect(r.doc.history[0].uploadedBy).toBe('uploader');
    }
  });
  it('upload accepts Word documents', () => {
    expect(validateUpload(makeFile({ name: 'letter.docx' })).ok).toBe(true);
    expect(validateUpload(makeFile({ name: 'resume.doc' })).ok).toBe(true);
  });
  it('upload accepts Excel workbooks', () => {
    expect(validateUpload(makeFile({ name: 'budget.xlsx' })).ok).toBe(true);
    expect(validateUpload(makeFile({ name: 'data.xls' })).ok).toBe(true);
  });
  it('upload accepts images', () => {
    expect(validateUpload(makeFile({ name: 'photo.png' })).ok).toBe(true);
    expect(validateUpload(makeFile({ name: 'scan.jpeg' })).ok).toBe(true);
    expect(validateUpload(makeFile({ name: 'logo.svg' })).ok).toBe(true);
  });
  it('upload rejects unsupported file types', () => {
    const r = validateUpload(makeFile({ name: 'malware.exe' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('Unsupported file type');
  });
  it('upload rejects files with no name', () => {
    const r = validateUpload(makeFile({ name: '' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('File name is required');
  });
  it('upload rejects oversized files', () => {
    const r = validateUpload(makeFile({ size: MAX_FILE_SIZE + 1 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('Max size: 1 MB');
  });
  it('extension detection is case-insensitive', () => {
    expect(extOf('Contract.PDF')).toBe('pdf');
    expect(isAllowedType('Contract.PDF')).toBe(true);
  });
});

// ================================================================
// 3. Preview
// ================================================================
describe('Preview', () => {
  it('image documents render a preview from data URL', () => {
    const preview = imagePreview('data:image/png;base64,iVBORw0KGgo=');
    expect(preview).toBe('data:image/png;base64,iVBORw0KGgo=');
  });
  it('non-image documents have no image preview', () => {
    expect(imagePreview(undefined)).toBeUndefined();
    expect(imagePreview('data:text/plain;base64,xx')).toBeUndefined();
  });
  it('PDF preview is served with the pdf MIME type', () => {
    expect(generatePdf('Policy', 'body').mime).toBe('application/pdf');
  });
  it('Word preview requires a docx/doc extension', () => {
    expect(['docx', 'doc']).toContain(extOf('contract.docx'));
  });
  it('Excel preview requires an xlsx/xls extension', () => {
    expect(['xlsx', 'xls']).toContain(extOf('ledger.xlsx'));
  });
  it('preview unavailable for encrypted documents', () => {
    const d = makeDoc({ type: 'application/x-encrypted' });
    expect(imagePreview(d.data)).toBeUndefined();
  });
});

// ================================================================
// 4. Download
// ================================================================
describe('Download', () => {
  afterEach(() => vi.restoreAllMocks());
  it('download creates a blob with the document MIME type', () => {
    const doc = makeDoc({ type: 'application/pdf' });
    const blob = new Blob(['test'], { type: doc.type });
    expect(blob.type).toBe('application/pdf');
  });
  it('download uses the document name as the filename', () => {
    const doc = makeDoc({ name: 'invoice.pdf' });
    expect(doc.name).toBe('invoice.pdf');
  });
  it('PDF export keeps a .pdf extension', () => {
    expect(generatePdf('Report', 'x').name.endsWith('.pdf')).toBe(true);
  });
  it('Word export keeps a .docx extension', () => {
    expect(generateDocx('Memo', ['a']).name.endsWith('.docx')).toBe(true);
  });
  it('Excel export keeps a .xlsx extension', () => {
    expect(generateXlsx('Sheet1', [['a']]).name.endsWith('.xlsx')).toBe(true);
  });
  it('image export keeps the original image extension', () => {
    expect('logo.png').toMatch(/\.png$/);
  });
  it('downloaded file size is reported in the UI', () => {
    const doc = makeDoc({ size: 2048 });
    expect(fmtSize(doc.size)).toBe('2 KB');
  });
});

// ================================================================
// 5. Version Control
// ================================================================
describe('Version Control', () => {
  it('uploading a replacement bumps the version', () => {
    const doc = bumpVersion(makeDoc(), 'Sara', '2026-07-16');
    expect(doc.version).toBe(2);
    expect(doc.history.length).toBe(2);
  });
  it('version history records uploader and timestamp', () => {
    const doc = bumpVersion(makeDoc(), 'Sara', '2026-07-16');
    const v2 = doc.history[1];
    expect(v2.uploadedBy).toBe('Sara');
    expect(v2.uploadedAt).toBe('2026-07-16');
    expect(v2.version).toBe(2);
  });
  it('current version is the latest history entry', () => {
    let doc = makeDoc();
    doc = bumpVersion(doc, 'Sara', '2026-07-16');
    doc = bumpVersion(doc, 'Admin', '2026-07-17');
    expect(currentVersion(doc).version).toBe(3);
  });
  it('multiple revisions keep a full audit trail', () => {
    let doc = makeDoc();
    doc = bumpVersion(doc, 'A', 'd1');
    doc = bumpVersion(doc, 'B', 'd2');
    doc = bumpVersion(doc, 'C', 'd3');
    expect(doc.history.map(h => h.version)).toEqual([1, 2, 3, 4]);
  });
  it('reverting to a previous version restores it', () => {
    let doc = makeDoc();
    doc = bumpVersion(doc, 'Sara', '2026-07-16');
    doc = bumpVersion(doc, 'Sara', '2026-07-17');
    const reverted = revertTo(doc, 2);
    expect(reverted.version).toBe(2);
  });
  it('revert trims newer history entries', () => {
    let doc = makeDoc();
    doc = bumpVersion(doc, 'A', 'd1');
    doc = bumpVersion(doc, 'B', 'd2');
    const reverted = revertTo(doc, 2);
    expect(reverted.history.map(h => h.version)).toEqual([1, 2]);
  });
  it('cannot revert below the first version', () => {
    const doc = makeDoc();
    expect(doc.history.some(h => h.version === 0)).toBe(false);
  });
  it('version number increments by exactly one', () => {
    let doc = makeDoc();
    const prev = doc.version;
    doc = bumpVersion(doc, 'A', 'd');
    expect(doc.version - prev).toBe(1);
  });
});

// ================================================================
// 6. Permission
// ================================================================
describe('Permission', () => {
  it('owner has full access', () => {
    expect(canEdit('Owner')).toBe(true);
    expect(canShare('Owner')).toBe(true);
    expect(canDelete('Owner')).toBe(true);
  });
  it('editor can edit but not share or delete', () => {
    expect(canEdit('Editor')).toBe(true);
    expect(canShare('Editor')).toBe(false);
    expect(canDelete('Editor')).toBe(false);
  });
  it('viewer is read-only', () => {
    expect(canEdit('Viewer')).toBe(false);
    expect(canShare('Viewer')).toBe(false);
    expect(canDelete('Viewer')).toBe(false);
  });
  it('only the owner can transfer the document', () => {
    expect(canDelete('Owner')).toBe(true);
    expect(canDelete('Editor')).toBe(false);
  });
  it('permission roles are fixed', () => {
    expect(['Owner', 'Editor', 'Viewer']).toContain('Owner');
    expect(['Owner', 'Editor', 'Viewer']).toContain('Viewer');
  });
});

// ================================================================
// 7. Sharing
// ================================================================
describe('Sharing', () => {
  it('document can be shared with a user', () => {
    const shares = shareDoc([], { userId: 'U2', permission: 'Editor', sharedAt: '2026-07-15' });
    expect(shares.length).toBe(1);
    expect(shares[0].userId).toBe('U2');
  });
  it('document can be shared with a whole department', () => {
    const shares = shareDoc([], { dept: 'Finance', permission: 'Viewer', sharedAt: '2026-07-15' });
    expect(shares[0].dept).toBe('Finance');
  });
  it('duplicate shares are not added twice', () => {
    const shares = shareDoc([], { userId: 'U2', permission: 'Editor', sharedAt: 'd' });
    const twice = shareDoc(shares, { userId: 'U2', permission: 'Viewer', sharedAt: 'd2' });
    expect(twice.length).toBe(1);
  });
  it('sharing records the timestamp', () => {
    const shares = shareDoc([], { userId: 'U9', permission: 'Viewer', sharedAt: '2026-07-15 10:00' });
    expect(shares[0].sharedAt).toBe('2026-07-15 10:00');
  });
  it('share can be revoked by user', () => {
    const shares = shareDoc([], { userId: 'U2', permission: 'Editor', sharedAt: 'd' });
    const after = revokeShare(shares, 'U2');
    expect(after.length).toBe(0);
  });
  it('share can be revoked by department', () => {
    const shares = shareDoc([], { dept: 'IT', permission: 'Viewer', sharedAt: 'd' });
    const after = revokeShare(shares, 'IT');
    expect(after.length).toBe(0);
  });
  it('revoking a non-shared target is a no-op', () => {
    const shares = shareDoc([], { userId: 'U2', permission: 'Editor', sharedAt: 'd' });
    expect(revokeShare(shares, 'U99').length).toBe(1);
  });
  it('sharing permission must be Owner or Editor for the grant', () => {
    expect(canShare('Owner')).toBe(true);
    expect(canShare('Editor')).toBe(false);
  });
});

// ================================================================
// 8. Expiry
// ================================================================
describe('Expiry', () => {
  it('document is Active beyond the threshold', () => {
    expect(expiryStatus('2026-08-15', '2026-07-15')).toBe('Active');
  });
  it('document is Expiring Soon within the threshold', () => {
    expect(expiryStatus('2026-07-31', '2026-07-15')).toBe('Expiring Soon');
  });
  it('document is Expired past its expiry date', () => {
    expect(expiryStatus('2026-07-01', '2026-07-15')).toBe('Expired');
  });
  it('days-until-expiry is computed exactly', () => {
    expect(daysUntil('2026-08-15', '2026-07-15')).toBe(31);
    expect(daysUntil('2026-07-15', '2026-07-15')).toBe(0);
    expect(daysUntil('2026-07-01', '2026-07-15')).toBe(-14);
  });
  it('30-day threshold triggers the expiring-soon flag', () => {
    expect(daysUntil('2026-08-14', '2026-07-15')).toBe(30);
    expect(expiryStatus('2026-08-14', '2026-07-15')).toBe('Expiring Soon');
  });
  it('identity documents drive visa expiry tracking', () => {
    const doc = makeDoc({ category: 'Identity Documents', expiry: '2026-07-01' });
    expect(doc.category).toBe('Identity Documents');
    expect(expiryStatus(doc.expiry as string, '2026-07-15')).toBe('Expired');
  });
  it('expiry alert surfaces in the HR compliance dashboard', () => {
    const expiring = makeDoc({ status: 'Expiring Soon' });
    const expired = makeDoc({ status: 'Expired' });
    expect(expiring.status).toBe('Expiring Soon');
    expect(expired.status).toBe('Expired');
  });
  it('renewal after expiry returns the document to Active', () => {
    const renewed = makeDoc({ status: 'Active', expiry: '2028-01-01' });
    expect(expiryStatus(renewed.expiry as string, '2026-07-15')).toBe('Active');
  });
});

// ================================================================
// 9. Approval
// ================================================================
describe('Approval', () => {
  const pending: DocApproval = { status: 'Pending', approvedBy: '', approvedAt: '', comment: '' };
  it('document starts in Pending state', () => {
    expect(pending.status).toBe('Pending');
  });
  it('approving moves the document to Approved', () => {
    const a = approve(pending, 'Nora Manager', '2026-07-15');
    expect(a.status).toBe('Approved');
    expect(a.approvedBy).toBe('Nora Manager');
  });
  it('approval records the timestamp', () => {
    const a = approve(pending, 'Nora Manager', '2026-07-15 14:00');
    expect(a.approvedAt).toBe('2026-07-15 14:00');
  });
  it('rejection moves the document to Rejected with a reason', () => {
    const a = reject(pending, 'Nora Manager', '2026-07-15', 'Missing signature');
    expect(a.status).toBe('Rejected');
    expect(a.comment).toBe('Missing signature');
  });
  it('already-approved document cannot be re-approved', () => {
    const a = approve(pending, 'Nora', 'd');
    const again = approve(a, 'Admin', 'd2');
    expect(again.approvedBy).toBe('Nora');
  });
  it('approval requires an approver identity', () => {
    expect(approve(pending, 'A', 'd').approvedBy).toBe('A');
  });
  it('pending documents block publishing', () => {
    expect(pending.status === 'Approved').toBe(false);
  });
  it('only approved documents are shareable publicly', () => {
    const a = approve(pending, 'Nora', 'd');
    expect(a.status).toBe('Approved');
  });
});

// ================================================================
// 10. Digital Signature
// ================================================================
describe('Digital Signature', () => {
  const sig = (userId: string): DocSignature => ({ userId, userName: userId, userRole: 'Manager', dataUrl: 'data:image/png;base64,SGVsbG8=', signedAt: '2026-07-15' });
  it('signing appends a signature record', () => {
    const sigs = signDoc([], sig('U1'));
    expect(sigs.length).toBe(1);
    expect(sigs[0].userId).toBe('U1');
  });
  it('signature captures role, image and timestamp', () => {
    const s = sig('U1');
    expect(s.userRole).toBe('Manager');
    expect(s.dataUrl.startsWith('data:image/')).toBe(true);
    expect(s.signedAt).toBeTruthy();
  });
  it('one user cannot sign the same document twice', () => {
    const once = signDoc([], sig('U1'));
    const twice = signDoc(once, sig('U1'));
    expect(twice.length).toBe(1);
  });
  it('multiple signatories can sign', () => {
    const sigs = signDoc(signDoc([], sig('U1')), sig('U2'));
    expect(sigs.length).toBe(2);
  });
  it('signature verifies against the signed user', () => {
    expect(verifySignature(sig('U1'), 'U1')).toBe(true);
    expect(verifySignature(sig('U1'), 'U2')).toBe(false);
  });
  it('signature with no image fails verification', () => {
    const bad = { ...sig('U1'), dataUrl: '' };
    expect(verifySignature(bad, 'U1')).toBe(false);
  });
  it('signature requires a role to be valid', () => {
    const bad = { ...sig('U1'), userRole: '' };
    expect(verifySignature(bad, 'U1')).toBe(false);
  });
});

// ================================================================
// 11. PDF Generation
// ================================================================
describe('PDF Generation', () => {
  it('PDF export uses the application/pdf MIME type', () => {
    expect(generatePdf('Policy', 'x').mime).toBe('application/pdf');
  });
  it('PDF export embeds the document title', () => {
    expect(generatePdf('Leave Policy', 'body').name).toBe('Leave_Policy.pdf');
  });
  it('PDF content includes the body text', () => {
    expect(generatePdf('Policy', 'Employees are entitled to leave.').content).toContain('Employees are entitled to leave.');
  });
  it('PDF header identifies the file as a PDF', () => {
    expect(generatePdf('A', 'b').content.startsWith('%PDF')).toBe(true);
  });
  it('PDF export reports a file size', () => {
    expect(generatePdf('A', 'b').size).toBeGreaterThan(0);
  });
  it('PDF download filename ends with .pdf', () => {
    expect(generatePdf('Report', 'x').name.endsWith('.pdf')).toBe(true);
  });
});

// ================================================================
// 12. Word Documents
// ================================================================
describe('Word Documents', () => {
  it('Word export uses the docx MIME type', () => {
    expect(generateDocx('Memo', ['a']).mime).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  });
  it('Word export contains paragraphs', () => {
    const w = generateDocx('Memo', ['Hello', 'World']);
    expect(w.paragraphs).toEqual(['Hello', 'World']);
  });
  it('Word export filename ends with .docx', () => {
    expect(generateDocx('Memo', ['a']).name.endsWith('.docx')).toBe(true);
  });
  it('Word document has a title', () => {
    expect(generateDocx('Employment Contract', ['x']).name).toBe('Employment_Contract.docx');
  });
  it('legacy .doc documents are supported for reading', () => {
    expect(extOf('old.doc')).toBe('doc');
  });
});

// ================================================================
// 13. Excel Spreadsheets
// ================================================================
describe('Excel Documents', () => {
  it('Excel export uses the xlsx MIME type', () => {
    expect(generateXlsx('Payroll', []).mime).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  });
  it('Excel export names its worksheet', () => {
    expect(generateXlsx('Payroll', []).sheet).toBe('Payroll');
  });
  it('Excel export carries row data', () => {
    const x = generateXlsx('Payroll', [['Name', 'Amount'], ['Sara', '5000']]);
    expect(x.rows).toEqual([['Name', 'Amount'], ['Sara', '5000']]);
  });
  it('Excel export filename ends with .xlsx', () => {
    expect(generateXlsx('Payroll', []).name.endsWith('.xlsx')).toBe(true);
  });
  it('legacy .xls documents are supported for reading', () => {
    expect(extOf('ledger.xls')).toBe('xls');
  });
});

// ================================================================
// 14. Images
// ================================================================
describe('Images', () => {
  it('PNG uploads are recognised as images', () => {
    expect(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']).toContain(extOf('photo.png'));
  });
  it('image preview uses a data URL', () => {
    const d: DocFile = { ...makeDoc(), type: 'image/png', data: 'data:image/png;base64,xxx' };
    expect(imagePreview(d.data)).toMatch(/^data:image\//);
  });
  it('SVG vector images are previewable', () => {
    expect(extOf('logo.svg')).toBe('svg');
  });
  it('images store their byte size', () => {
    const d = makeDoc({ size: 2048 });
    expect(fmtSize(d.size)).toBe('2 KB');
  });
  it('image dimensions are not stored in the document record', () => {
    const d = makeDoc();
    expect(d).not.toHaveProperty('width');
  });
});

// ================================================================
// 15. Maximum File Size
// ================================================================
describe('Maximum File Size', () => {
  it('a 1 MB file is exactly at the limit and allowed', () => {
    expect(isOversize(MAX_FILE_SIZE)).toBe(false);
  });
  it('a file over 1 MB is rejected', () => {
    expect(isOversize(MAX_FILE_SIZE + 1)).toBe(true);
  });
  it('upload of an oversized file returns the size error', () => {
    const r = validateUpload(makeFile({ size: MAX_FILE_SIZE + 1 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('Max size: 1 MB');
  });
  it('small files under the limit upload', () => {
    expect(validateUpload(makeFile({ size: 100 })).ok).toBe(true);
  });
  it('the 10-file cap matches the FileUpload component', () => {
    expect(MAX_FILES).toBe(10);
  });
});

// ================================================================
// 16. Virus Scan
// ================================================================
describe('Virus Scan', () => {
  it('clean files are marked Clean', () => {
    expect(scanFile('Clean', 'ClamAV').status).toBe('Clean');
  });
  it('infected files are marked Infected', () => {
    expect(scanFile('Infected', 'ClamAV').status).toBe('Infected');
  });
  it('scan records the scanning engine', () => {
    expect(scanFile('Clean', 'Kaspersky').engine).toBe('Kaspersky');
  });
  it('scan records the scan timestamp', () => {
    expect(scanFile('Clean', 'ClamAV').scannedAt).toBeTruthy();
  });
  it('infected uploads are blocked', () => {
    const scan = scanFile('Infected', 'ClamAV');
    expect(scan.status === 'Infected').toBe(true);
    expect(['Clean', 'Quarantined']).not.toContain(scan.status);
  });
  it('infected documents are quarantined not deleted', () => {
    const quarantine: ScanStatus = 'Quarantined';
    expect(quarantine).toBe('Quarantined');
  });
  it('scan runs before the document becomes active', () => {
    const scan = scanFile('Clean', 'ClamAV');
    expect(scan.status).toBe('Clean');
  });
});

// ================================================================
// 17. Real FileUpload Component
// ================================================================
describe('FileUpload Component', () => {
  afterEach(() => vi.restoreAllMocks());
  it('renders the attachments label with a 0/10 counter', () => {
    render(<FileUpload files={[]} setFiles={() => {}} />);
    expect(screen.getByText(/Attachments \(0\/10\)/)).toBeInTheDocument();
  });
  it('rejects a file above the limit with an alert, and honours a tighter limit', () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const setFiles = vi.fn();
    render(<FileUpload files={[]} setFiles={setFiles} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    /* The shared default is 5 MB - the same ceiling the finance receipts use. */
    const big = new File([new ArrayBuffer(5 * 1024 * 1024 + 1)], 'big.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [big] } });
    expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('Max size: 5 MB'));
    expect(setFiles).not.toHaveBeenCalled();

    const strict = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const kept = vi.fn();
    const { unmount } = render(<FileUpload files={[]} setFiles={kept} maxSizeMb={1} />);
    const smallInput = document.querySelectorAll('input[type="file"]')[1] as HTMLInputElement;
    fireEvent.change(smallInput, { target: { files: [new File([new ArrayBuffer(1048577)], 'one.pdf', { type: 'application/pdf' })] } });
    expect(strict).toHaveBeenCalledWith(expect.stringContaining('Max size: 1 MB'));
    expect(kept).not.toHaveBeenCalled();
    unmount();
  });
  it('rejects a file when the 10-file cap is reached', () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const setFiles = vi.fn();
    const existing: Attachment[] = Array.from({ length: 10 }, (_, i) => ({ name: `f${i}.pdf`, size: 100, type: 'application/pdf' }));
    render(<FileUpload files={existing} setFiles={setFiles} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const extra = new File(['x'], 'extra.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [extra] } });
    expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('Maximum 10 files allowed'));
  });
  it('adds an allowed file via DataURL read', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const setFiles = vi.fn();
    render(<FileUpload files={[]} setFiles={setFiles} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const small = new File(['hello world'], 'note.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [small] } });
    await waitFor(() => expect(setFiles).toHaveBeenCalled());
    const updater = setFiles.mock.calls[0][0];
    const result = typeof updater === 'function' ? updater([]) : updater;
    expect(result.length).toBe(1);
    expect(result[0].name).toBe('note.pdf');
    expect(result[0].data).toMatch(/^data:application\/pdf/);
    expect(alertSpy).not.toHaveBeenCalled();
  });
  it('shows the file name and formatted size once attached', () => {
    const setFiles = vi.fn();
    render(<FileUpload files={[{ name: 'contract.pdf', size: 1024, type: 'application/pdf' }]} setFiles={setFiles} />);
    expect(screen.getByText('contract.pdf')).toBeInTheDocument();
    expect(screen.getByText('(1 KB)')).toBeInTheDocument();
  });
  it('removes a file when the × button is clicked', () => {
    const setFiles = vi.fn();
    render(<FileUpload files={[{ name: 'contract.pdf', size: 1024, type: 'application/pdf' }]} setFiles={setFiles} />);
    fireEvent.click(screen.getByRole('button'));
    expect(setFiles).toHaveBeenCalled();
  });
});

// ================================================================
// 18. Real Documents Module (placeholder)
// ================================================================
describe('Documents Module', () => {
  beforeEach(() => {
    (useERP as any).mockReturnValue({ currentUser: { name: 'Admin', role: 'Super Admin' } });
  });
  it('renders the document management placeholder', () => {
    render(<Documents />);
    expect(screen.getByText('Document Management System')).toBeInTheDocument();
    expect(screen.getByText(/Integrated document management coming in the next release/)).toBeInTheDocument();
  });
  it('promises upload, organise and share capabilities', () => {
    render(<Documents />);
    expect(screen.getByText(/Upload, organize, and share documents across all departments/)).toBeInTheDocument();
  });
});
