'use client';
import { useState, useEffect, useMemo, useRef, useCallback, Fragment } from 'react';
import { useERP } from '@/context/ERPContext';
import { generateLetterNo, ORG_DEPARTMENTS } from '@/data/administration';
import type { AdvancedLetter, LetterTemplate, DigitalSignature, LetterAuditEntry, AdminAttachment } from '@/types';
import { USERS } from '@/data/users';
import { sanitizeRichHtml } from '@/lib/crypto';
import { useServerDataset } from '@/lib/use-server-dataset';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import { isGeneralManager } from '@/lib/access-policy';
import { canApproveLetters, decidesLetter, letterErrorText, letterStage, mayReadLetter, wroteLetter } from '@/lib/letter-rules';
import { ADMIN_TABLES, ADMIN_LS, adminLetterCodec, seedAdvancedLetters } from '@/lib/admin-datasets';
import { jsPDF } from 'jspdf';
import { getM365Config, saveM365Config, signInToMicrosoft365, getSavedAccount, createDraftWithAttachment, isM365Configured } from '@/lib/microsoft365';
import '@/components/modules/OfficialLetters.css';
import FilterToolbar from './letters/FilterToolbar';
import ModuleHeader from '@/components/ui/ModuleHeader';
import {
  applyLetterFilters, sortLetters, paginate, isOverdue,
  type LetterFilters, type SortKey, type SortState,
  EMPTY_FILTERS, DEFAULT_SORT, isFilterActive, canViewConfidential, canReviewOfficialLetter,
} from '@/lib/letter-filters';

const LS = { LETTERS: 'adv_letters', TEMPLATES: 'adv_templates', SEQ: 'adv_letter_seq', SIGS: 'adv_sigs' };
/**
 * Version of the letter layout stored in `adv_field_pos`.
 * Bump it when a default position changes: a layout saved by an older version
 * is then replaced by the new defaults. A layout saved by the same version is kept.
 */
const FIELD_LAYOUT_VERSION = 1;
const load = <T,>(k: string, fb: T): T => { if (typeof window === 'undefined') return fb; try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : fb; } catch { return fb; } };
const save = (k: string, d: any) => { try { localStorage.setItem(k, JSON.stringify(d)); } catch {} };
const today = () => new Date().toISOString().slice(0, 10);
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const pColor = (p: string) => ({ Low: '#767266', Medium: '#7A3B13', High: '#C46A34', Urgent: '#A32A22' }[p] || '#888');
const sBadge = (s: string) => ({ Draft: 'badge-gray', 'Pending Manager Approval': 'badge-gold', Approved: 'badge-green', Sent: 'badge-blue', Archived: 'badge-gray', Rejected: 'badge-red', 'Returned for Correction': 'badge-gold', Resubmitted: 'badge-blue', New: 'badge-blue', Completed: 'badge-green' }[s] || 'badge-gray');

/* ── Correspondence register (سجل المراسلات) helpers ── */
/** Arabic label for a letter status. */
const corrStatusLabel = (s: string, isAr = false) => {
  if (!isAr) return s || '—';
  return ({
    Draft: 'مسودة', 'Pending Manager Approval': 'قيد الاعتماد', Approved: 'معتمد',
    Rejected: 'مرفوض', Sent: 'مُرسل', Received: 'مُستلم', Completed: 'مكتمل',
    'Returned for Correction': 'معاد للتصحيح', Resubmitted: 'أُعيد تقديمه',
    New: 'جديد', Archived: 'مؤرشف',
  }[s] || s || '—');
};

/** CSS class for a status badge. */
const corrStatusClass = (s: string) => ({
  Approved: 'corr-st-approved', Completed: 'corr-st-approved',
  'Pending Manager Approval': 'corr-st-pending', 'Returned for Correction': 'corr-st-pending', Draft: 'corr-st-draft',
  Rejected: 'corr-st-rejected',
  Sent: 'corr-st-sent', Received: 'corr-st-sent', New: 'corr-st-sent', Resubmitted: 'corr-st-sent',
  Archived: 'corr-st-archived',
}[s] || 'corr-st-draft');

/** Priority label (bilingual). */
const corrPriorityLabel = (p: string, isAr = false) => {
  if (!isAr) return p || '—';
  return ({ Low: 'منخفضة', Medium: 'متوسطة', High: 'عالية', Urgent: 'عاجلة' }[p] || p || '—');
};

/** CSS class for a priority badge. */
const corrPriorityClass = (p: string) => ({
  Low: 'corr-pri-low', Medium: 'corr-pri-medium', High: 'corr-pri-high', Urgent: 'corr-pri-urgent',
}[p] || 'corr-pri-medium');

/**
 * Builds a compact window of page numbers around the current page, with -1
 * marking an ellipsis. Keeps the pagination bar short for large result sets.
 */
function pageWindow(current: number, count: number, span = 2): number[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const out: number[] = [];
  const from = Math.max(2, current - span);
  const to = Math.min(count - 1, current + span);
  out.push(1);
  if (from > 2) out.push(-1);
  for (let p = from; p <= to; p++) out.push(p);
  if (to < count - 1) out.push(-1);
  out.push(count);
  return out;
}

type SubView = 'compose' | 'outgoing' | 'incoming' | 'templates' | 'archive' | 'search' | 'dashboard' | 'manager' | 'history' | 'register' | 'approved' | 'fac';

// The letter type and the dashboard are chosen from the sidebar; repeating them
// as tabs gave two routes to the same screen and pushed the utility tabs off
// the edge of the page.
const SUB_VIEWS: { id: SubView; label: string; icon: string }[] = [
  { id: 'compose', label: 'Compose', icon: '' },
  { id: 'approved', label: 'Approved', icon: '' },
  { id: 'manager', label: 'Manager', icon: '' },
  { id: 'register', label: 'Register', icon: '' },
  { id: 'history', label: 'History', icon: '' },
  { id: 'templates', label: 'Templates', icon: '' },
  { id: 'archive', label: 'Archive', icon: '' },
  { id: 'search', label: 'Search', icon: '' },
];

/** Concept A splits the 12 destinations into a primary tab row and a quieter link row. */
const PRIMARY_VIEWS = SUB_VIEWS.slice(0, 9);
const SECONDARY_VIEWS = SUB_VIEWS.slice(9);

/** Line icons for the secondary links — no emoji in this skin. */
function OcLinkIcon({ id }: { id: string }) {
  const p: Record<string, React.ReactNode> = {
    templates: <><rect x="3" y="3" width="18" height="18" rx="2" /><line x1="9" y1="3" x2="9" y2="21" /></>,
    archive: <><path d="M21 8v13H3V8M1 3h22v5H1zM10 12h4" /></>,
    search: <><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></>,
  };
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      {p[id]}
    </svg>
  );
}

export default function OfficialLetters({ mode, embedded, heading, reviewOnly, openLetterId, newLetter }: { reviewOnly?: boolean; mode?: 'fac' | 'outgoing' | 'incoming'; embedded?: boolean; heading?: { title: string; subtitle?: string }; openLetterId?: string; newLetter?: 'fac' | 'general' | 'outgoing_view' } = {}) {
  const ctx = useERP();
  const { currentUser, uploadFile, sharedFiles, addNotification, focusRequestId, setFocusRequestId, updateRequest, lang } = ctx;
  const isAr = lang === 'ar';
  const [sub, setSub] = useState<SubView>(() => { if (reviewOnly) return 'manager'; if (newLetter) return 'compose'; if (openLetterId) return 'compose'; try { const t = localStorage.getItem('adv_tab'); if (t) { localStorage.removeItem('adv_tab'); return t as SubView; } } catch {} return mode === 'outgoing' ? 'outgoing' : mode === 'fac' ? 'fac' : mode === 'incoming' ? 'incoming' : 'compose'; });
  // One server-backed letter store shared with the Administration register.
  // Legacy browser copies (adv_letters / admin_letters) are folded into the
  // seed and uploaded, so nothing a user already saved is lost.
  const letterSeed = useMemo(() => seedAdvancedLetters(), []);
  const { rows: allLetters, setRows: setLetters, syncError: letterError, clearSyncError: clearLetterError } = useServerDataset<AdvancedLetter>(
    ADMIN_TABLES.LETTERS, ADMIN_LS.LETTERS, letterSeed, adminLetterCodec, { live: sub !== 'compose' });
  const covering = useCoveringFor(currentUser?.username);
  /* The server already leaves out confidential letters; this also covers a copy this browser still holds. */
  const letters = useMemo(() => allLetters.filter(letter => mayReadLetter(letter, currentUser) || decidesLetter(letter, currentUser, covering)), [allLetters, currentUser, covering]);
  const [templates, setTemplates] = useState<LetterTemplate[]>(() => load(LS.TEMPLATES, [
    { id: 'TMPL-00', name: ' Official Letter (Default)', category: 'General', subject: '{{subjectLine}}', body: `<p><strong>Ref:</strong> {{letterNo}}</p><p><strong>Date:</strong> {{date}}</p><p>Dear {{recipient}},</p><p>{{bodyText}}</p><p>Sincerely,</p><p>{{authorName}}<br/>{{authorTitle}}</p>`, variables: ['subjectLine', 'letterNo', 'date', 'recipient', 'bodyText', 'authorName', 'authorTitle'], createdBy: 'System', createdAt: '2026-06-01' },
    { id: 'TMPL-01', name: 'Leave Approval Request', category: 'HR', subject: 'Annual Leave Approval Request', body: '<p>Dear {{recipient}},</p><p>I am writing to request annual leave approval for the period {{startDate}} to {{endDate}}.</p><p>Thank you for your consideration.</p>', variables: ['recipient', 'startDate', 'endDate'], createdBy: 'System', createdAt: '2026-06-01' },
    { id: 'TMPL-02', name: 'Procurement Request', category: 'Finance', subject: 'Office Equipment Procurement Request', body: '<p>Dear {{recipient}},</p><p>We request approval for procurement of the following items:</p><ul><li>{{item1}}</li><li>{{item2}}</li></ul><p>Total estimated cost: {{amount}} AED.</p>', variables: ['recipient', 'item1', 'item2', 'amount'], createdBy: 'System', createdAt: '2026-06-01' },
    { id: 'TMPL-03', name: 'Partnership Letter', category: 'External', subject: 'Partnership Agreement — {{partner}}', body: '<p>Dear {{recipient}},</p><p>We are pleased to propose a partnership agreement for {{purpose}}.</p><p>We look forward to your positive response.</p>', variables: ['recipient', 'partner', 'purpose'], createdBy: 'System', createdAt: '2026-06-01' },
    { id: 'TMPL-04', name: 'Meeting Minutes', category: 'Meetings', subject: 'Meeting Minutes — {{meetingTitle}}', body: '<p><strong>Meeting:</strong> {{meetingTitle}}</p><p><strong>Date:</strong> {{date}}</p><p><strong>Attendees:</strong> {{attendees}}</p><ol><li>{{agendaItem1}}</li><li>{{agendaItem2}}</li></ol><p><strong>Action Items:</strong></p><ul><li>{{action1}}</li></ul>', variables: ['meetingTitle', 'date', 'attendees', 'agendaItem1', 'agendaItem2', 'action1'], createdBy: 'System', createdAt: '2026-06-01' },
  ]));
  const [editId, setEditId] = useState<string | null>(openLetterId || null);
  const [viewLetter, setViewLetter] = useState<AdvancedLetter | null>(null);
  const [filter, setFilter] = useState({ status: '', priority: '', q: '', dateFrom: '', dateTo: '', recipient: '', fac: '' });
  const [printDest, setPrintDest] = useState<'fac' | 'general'>('general');
  const [printPreviewLetter, setPrintPreviewLetter] = useState<AdvancedLetter | null>(null);
  const [defaultFolder, setDefaultFolder] = useState<'fac' | 'general' | 'outgoing_view'>(() => newLetter ?? 'general');
  const [letterheadLogo, setLetterheadLogo] = useState<string>(() => { try { return localStorage.getItem('adv_letterhead_logo') || ''; } catch { return ''; } });
  const [letterheadOffset, setLetterheadOffset] = useState<number>(() => { try { return Number(localStorage.getItem('adv_letterhead_offset')) || 180; } catch { return 180; } });
  const [lhScale, setLhScale] = useState<number>(() => { try { return Number(localStorage.getItem('adv_letterhead_scale')) || 1; } catch { return 1; } });
  const defaultFieldPos: Record<string, { top: number; left?: number; right?: number; width?: number; height?: number }> = {
    /* The ref and the date sit on the printed "Ref.:" and "Date :" lines of the letterhead. */
    enRef: { top: 188, left: 140, width: 200 },
    enDate: { top: 233, left: 140, width: 140 },
    /* The Arabic values end 30 px left of the printed "المرجع :" and "التاريخ :" labels. */
    arRef: { top: 188, right: 170, width: 200 },
    arDate: { top: 233, right: 170, width: 200 },
    /* The text area fills the page from under the date line down to the signature. */
    body: { top: 260, left: 30, right: 30 },
  };
  const [fieldPos, setFieldPos] = useState<Record<string, any>>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('adv_field_pos') || 'null');
      /* A layout saved by this version is used as it is; an older one is replaced. */
      if (stored?.v === FIELD_LAYOUT_VERSION && stored.pos) return { ...defaultFieldPos, ...stored.pos };
      return defaultFieldPos;
    } catch { return defaultFieldPos; }
  });
  const editorRef = useRef<HTMLDivElement>(null);
  const [isArabic, setIsArabic] = useState(false);
  const [showLetterhead, setShowLetterhead] = useState(true);
  const [m365Setup, setM365Setup] = useState(false);

  const fmtDate = (d: string) => { try { const x = new Date(d); return `${String(x.getDate()).padStart(2,'0')}-${String(x.getMonth()+1).padStart(2,'0')}-${x.getFullYear()}`; } catch { return d; } };
  const fmtDateAr = (d: string) => { try { return new Date(d).toLocaleDateString('ar-AE', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return d; } };

  const handleLogoUpload = () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*,.pdf';
    input.onchange = async (e: any) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        const page = await pdf.getPage(1);
        const viewport = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d')!;
        const renderCtx = { canvasContext: ctx, viewport, canvas };
        await page.render(renderCtx).promise;
        const d = canvas.toDataURL('image/png');
        setLetterheadLogo(d); try { localStorage.setItem('adv_letterhead_logo', d); } catch {}
      } else {
        const reader = new FileReader();
        reader.onload = () => { const d = reader.result as string; setLetterheadLogo(d); try { localStorage.setItem('adv_letterhead_logo', d); } catch {} };
        reader.readAsDataURL(file);
      }
    };
    input.click();
  };

  useEffect(() => { save(LS.TEMPLATES, templates); }, [templates]);
  useEffect(() => { try { localStorage.setItem('adv_letterhead_offset', String(letterheadOffset)); } catch {} }, [letterheadOffset]);
  useEffect(() => { try { localStorage.setItem('adv_letterhead_scale', String(lhScale)); } catch {} }, [lhScale]);
  useEffect(() => { try { localStorage.setItem('adv_field_pos', JSON.stringify({ v: FIELD_LAYOUT_VERSION, pos: fieldPos })); } catch {} }, [fieldPos]);

  useEffect(() => {
    if (!letterheadLogo) {
      (async () => {
        try {
          const pdfjsLib = await import('pdfjs-dist');
          pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
          const res = await fetch('/letterhead.pdf');
          if (!res.ok) return;
          const arrayBuffer = await res.arrayBuffer();
          const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
          const page = await pdf.getPage(1);
          const viewport = page.getViewport({ scale: 2 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext('2d')!;
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          const d = canvas.toDataURL('image/png');
          setLetterheadLogo(d);
          try { localStorage.setItem('adv_letterhead_logo', d); } catch {}
        } catch {}
      })();
    }
  }, []);

  const isMgr = canViewConfidential(currentUser?.role);
  const visibleLetters = letters;
  const canReview = (letter: AdvancedLetter) => canReviewOfficialLetter(letter, currentUser, covering);
  /** Archiving is for letters that are finished or not yet sent for approval; the server checks the same rule. */
  const mayArchive = (letter: AdvancedLetter) => !letter.archivedAt && (letter.direction === 'Incoming' || !['review', 'sign', 'ready'].includes(letterStage(letter)));
  const archive = (letter: AdvancedLetter) => { setLetters(prev => prev.map(x => x.id === letter.id ? { ...x, archivedAt: now() } : x)); addAudit(letter.id, 'Archived', 'Letter archived'); };
  const advLetters = visibleLetters.filter(l => l.direction === 'Outgoing');
  const facLetters = visibleLetters.filter(l => (l.tags || []).includes('FAC'));
  const incLetters = visibleLetters.filter(l => l.direction === 'Incoming' && !l.archivedAt);
  const archLetters = visibleLetters.filter(l => l.archivedAt);
  const approvedLetters = visibleLetters.filter(l => l.status === 'Approved' && !l.archivedAt);
  const pendingApprovals = visibleLetters.filter(canReview);
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'Super Admin';

  const [rejectLetter, setRejectLetter] = useState<AdvancedLetter | null>(null);
  const [rejectComment, setRejectComment] = useState('');
  const [reviseLetter, setReviseLetter] = useState<AdvancedLetter | null>(null);
  const [reviseComment, setReviseComment] = useState('');
  const [regIncLetter, setRegIncLetter] = useState(false);
  const [incForm, setIncForm] = useState({ sender: '', subject: '', dept: '', desc: '', priority: 'Medium' as string, assignTo: '', dueDate: '' });

  // Navigate to letter when notification clicked
  useEffect(() => {
    if (reviewOnly || !focusRequestId) return;
    const found = letters.find(l => l.id === focusRequestId && (isMgr || !l.isConfidential));
    if (found) {
      setViewLetter(found);
      setSub(found.direction === 'Incoming' ? 'incoming' : 'outgoing');
      setFocusRequestId('');
    }
  }, [focusRequestId, letters, setFocusRequestId, reviewOnly, isMgr]);


  const addAudit = (letterId: string, action: string, details: string) => {
    setLetters(prev => prev.map(l => l.id === letterId ? { ...l, auditTrail: [{ id: uid(), letterId, action, user: currentUser?.username || '', userName: currentUser?.name || '', date: now(), details }, ...(l.auditTrail || [])] } : l));
  };

  // ─── Rich text editor formatting ───
  const execCmd = (cmd: string, val?: string) => { document.execCommand(cmd, false, val); editorRef.current?.focus(); };
  const insertHR = () => { execCmd('insertHorizontalRule'); };
  const insertTable = () => {
    const rows = prompt('Rows?', '3'); if (!rows) return;
    const cols = prompt('Columns?', '3'); if (!cols) return;
    let html = '<table border="1" cellpadding="4" cellspacing="0" style="width:100%;border-collapse:collapse;margin:8px 0">';
    for (let r = 0; r < +rows; r++) { html += '<tr>'; for (let c = 0; c < +cols; c++) html += '<td style="border:1px solid #999;padding:6px;min-width:40px">&nbsp;</td>'; html += '</tr>'; }
    html += '</table>';
    execCmd('insertHTML', html);
  };
  const insertImage = () => {
    const url = prompt('Image URL:', 'https://'); if (!url) return;
    execCmd('insertImage', url);
  };
  const insertLink = () => {
    const url = prompt('URL:', 'https://'); if (!url) return;
    const text = prompt('Display text:', url) || url;
    execCmd('insertHTML', `<a href="${url}" target="_blank">${text}</a>`);
  };
  const toggleDir = () => {
    if (!editorRef.current) return;
    const cur = editorRef.current.style.direction || 'ltr';
    editorRef.current.style.direction = cur === 'ltr' ? 'rtl' : 'ltr';
    editorRef.current.focus();
  };
  const findReplace = () => {
    const find = prompt('Find:'); if (!find) return;
    const replace = prompt('Replace with:') || '';
    if (!editorRef.current) return;
    const html = editorRef.current.innerHTML;
    const idx = html.indexOf(find);
    if (idx === -1) { alert('Not found'); return; }
    editorRef.current.innerHTML = html.split(find).join(replace);
  };
  const clearFmt = () => { execCmd('removeFormat'); };
  const setLineHeight = (val: string) => {
    if (!editorRef.current) return;
    document.execCommand('insertHTML', false, `<span style="line-height:${val}">${window.getSelection()?.toString() || '&nbsp;'}</span>`);
  };
  const fonts = [
    { label: 'Arial', value: 'Arial,sans-serif' },
    { label: 'Calibri', value: 'Calibri,sans-serif' },
    { label: 'Times New Roman', value: "'Times New Roman',serif" },
    { label: 'Verdana', value: 'Verdana,sans-serif' },
    { label: 'Tahoma', value: 'Tahoma,sans-serif' },
    { label: 'Georgia', value: 'Georgia,serif' },
    { label: 'Helvetica', value: 'Helvetica,sans-serif' },
    { label: 'Courier New', value: "'Courier New',monospace" },
    { label: 'Traditional Arabic', value: "'Traditional Arabic',serif" },
    { label: 'Simplified Arabic', value: "'Simplified Arabic',sans-serif" },
    { label: 'Arabic Typesetting', value: "'Arabic Typesetting',serif" },
    { label: 'Noto Naskh Arabic', value: "'Noto Naskh Arabic',serif" },
    { label: 'Noto Kufi Arabic', value: "'Noto Kufi Arabic',sans-serif" },
    { label: 'Amiri', value: 'Amiri,serif' },
    { label: 'Cairo', value: 'Cairo,sans-serif' },
    { label: 'Tajawal', value: 'Tajawal,sans-serif' },
  ];

  // ─── QR Code generation ───
  const generateQR = (letter: AdvancedLetter): string => {
    const data = `FAC-LETTER:${letter.letterNo}|${letter.date}|${letter.subject}|${letter.status}`;
    const canvas = document.createElement('canvas');
    canvas.width = 120; canvas.height = 120;
    const ctx2 = canvas.getContext('2d');
    if (!ctx2) return '';
    ctx2.fillStyle = '#fff'; ctx2.fillRect(0, 0, 120, 120);
    ctx2.fillStyle = '#005172';
    const s = 10; const gap = 2;
    const bits = data.split('').flatMap(c => c.charCodeAt(0).toString(2).padStart(8, '0').split('').map(Number));
    for (let row = 0; row < 10; row++) {
      for (let col = 0; col < 10; col++) {
        const idx = row * 10 + col;
        if (idx < bits.length && bits[idx]) ctx2.fillRect(col * (s + gap) + 10, row * (s + gap) + 10, s, s);
      }
    }
    ctx2.fillStyle = '#005172'; ctx2.font = '6px sans-serif'; ctx2.fillText('FAC', 40, 115);
    return canvas.toDataURL();
  };

  // ─── Print / PDF export ───
  const printLetter = (l: AdvancedLetter) => {
    const qrDataUrl = generateQR(l);
    const sigHtml = l.signatures?.filter(s => s.dataUrl).map(s => `<div style="display:inline-block;text-align:center;margin:10px"><img src="${s.dataUrl}" style="height:50px;display:block;margin:0 auto" alt="Sig"/><div style="font-size:12px;color:#666">${s.userName}<br/>${s.userRole}</div></div>`).join('') || '';
    const win = window.open('', '_blank');
    if (!win) return;
    /* The letterhead page on screen is 794 px wide (210 mm at 96 dpi) and keeps the
       A4 shape. The print uses the same pixel grid, so the ref and the date land on
       the printed "Ref.:" and "Date :" lines exactly as they do on screen. */
    const fp = (field: string, sub?: string) => fieldPos[field] ? fieldPos[field][sub || 'top'] || 0 : 0;
    const enRef = l.letterNo;
    const enDate = l.date;
    const arRefText = l.arRef || l.letterNo;
    const arDateText = l.arDate || l.date;
    /* An unfilled template field such as {{subjectLine}} must not print. */
    const letterBody = (l.body || l.description || '').replace(/\{\{[^}]*\}\}/g, '');
    const lhHtml = showLetterhead && letterheadLogo
      ? `<img class="lh" src="${letterheadLogo}" style="width:${Math.round(lhScale * 100)}%"/>`
      : '';
    const bodyBox = (fp('body', 'width') ? `width:${fp('body', 'width')}px;` : `right:${fp('body', 'right') || 30}px;`)
      + (fp('body', 'height') ? `height:${fp('body', 'height')}px;` : `bottom:${fp('body', 'bottom') || 28}px;`);
    const printHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${l.letterNo}</title>
    <style>
      @page { size: A4; margin: 0; }
      html, body { margin: 0; padding: 0; }
      body { font-family: 'Times New Roman', serif; font-size: 12pt; color: #222; line-height: 1.6; }
      .page { width: 210mm; height: 297mm; position: relative; overflow: hidden; page-break-after: always; }
      .paper { position: absolute; top: 0; left: 0; width: 794px; height: 1123px; overflow: hidden; }
      .lh { display: block; margin: 0 auto; }
      .field { position: absolute; font-family: 'Times New Roman', serif; }
      .field-en { font-size: 13pt; font-weight: 700; color: #333; font-family: monospace; }
      .field-ar { font-size: 13pt; font-weight: 700; color: #333; font-family: monospace; direction: rtl; }
      .field-body { font-size: 12pt; line-height: 1.6; color: #222; overflow: hidden; }
    </style></head><body dir="${isArabic ? 'rtl' : 'ltr'}">
    <div class="page" dir="${isArabic ? 'rtl' : 'ltr'}">
    <div class="paper">
    ${lhHtml}
    ${isArabic ? `
    <div class="field field-ar" style="top:${fp('arRef','top')}px;right:${fp('arRef','right')}px;${fp('arRef','width') ? `width:${fp('arRef','width')}px;` : ''}text-align:right">${arRefText}</div>
    <div class="field field-ar" style="top:${fp('arDate','top')}px;right:${fp('arDate','right')}px;${fp('arDate','width') ? `width:${fp('arDate','width')}px;` : ''}text-align:right">${fmtDateAr(arDateText)}</div>
    ` : `
    <div class="field field-en" style="top:${fp('enRef','top')}px;left:${fp('enRef','left')}px">${enRef}</div>
    <div class="field field-en" style="top:${fp('enDate','top')}px;left:${fp('enDate','left')}px">${fmtDate(enDate)}</div>
    `}
    <!-- Body -->
    <div class="field field-body" dir="${isArabic ? 'rtl' : 'ltr'}" style="top:${fp('body','top')}px;left:${fp('body','left')}px;${bodyBox}text-align:${isArabic ? 'right' : 'left'};font-family:${isArabic ? "'Noto Naskh Arabic','Traditional Arabic','Times New Roman',serif" : "'Times New Roman',serif"}">
    ${letterBody}
    ${sigHtml ? `<div style="margin-top:4mm">${sigHtml}</div>` : ''}
    </div>
    </div>
    </div></body></html>`;
    win.document.write(printHtml);
    setTimeout(() => { win.print(); }, 500);
  };

  // ─── Sign letter ───
  const signLetter = (letterId: string) => {
    const letter = letters.find(record => record.id === letterId && canReview(record));
    if (!letter) return;
    const c = document.createElement('canvas');
    c.width = 200; c.height = 60;
    const cx = c.getContext('2d');
    if (!cx) return;
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, 200, 60);
    cx.strokeStyle = '#005172'; cx.lineWidth = 2;
    cx.beginPath(); cx.moveTo(10, 45);
    cx.bezierCurveTo(30, 20, 50, 50, 80, 30);
    cx.bezierCurveTo(100, 10, 130, 50, 190, 25);
    cx.stroke();
    cx.fillStyle = '#005172'; cx.font = 'bold 10px sans-serif';
    cx.fillText(currentUser?.name || '', 10, 55);
    cx.font = '8px sans-serif'; cx.fillStyle = '#888';
    cx.fillText(currentUser?.role || '', 10, 10);
    const sig: DigitalSignature = { id: uid(), userId: currentUser?.username || '', userName: currentUser?.name || '', userRole: currentUser?.role || '', dataUrl: c.toDataURL(), signedAt: now() };
    const updated: AdvancedLetter = {
      ...letter, signatures: [...(letter.signatures || []), sig],
      status: 'Approved', approvedBy: currentUser?.name, approvalDate: now(),
    };
    setLetters(prev => prev.map(record => record.id === letterId && canReview(record) ? updated : record));
    addNotification({ message: `Letter "${updated.subject || 'Untitled'}" (${updated.letterNo}) has been approved by ${currentUser?.name}`, user: updated.createdBy, read: false, date: now(), requestId: updated.id, type: 'letters' });
    const adminUsers = USERS.filter(u => ['admin', 'Super Admin'].includes(u.role));
    adminUsers.forEach(au => addNotification({ message: `Letter "${updated.subject || 'Untitled'}" (${updated.letterNo}) approved — ready for processing`, user: au.username, read: false, date: now(), requestId: updated.id, type: 'letters' }));
    const linkedReq = ctx.requests?.find(request => request.notes === 'LINKED_LETTER:' + updated.id);
    if (linkedReq) updateRequest(linkedReq.id, { status: 'Approved', managerApproval: 'Approved', deptHeadApproval: 'Approved', resolvedDate: now() });
    addAudit(letterId, 'Signed', `${currentUser?.name} signed the letter`);
  };

  // ─── Mail merge from Excel ───
  const handleMailMerge = async () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.xlsx,.xls,.csv';
    input.onchange = async (e: any) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (!['xlsx', 'xls', 'csv'].includes(ext)) { alert('Please select an Excel file (.xlsx, .xls, or .csv) for mail merge.'); return; }
      try {
        const XLSX = await import('xlsx');
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const data = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]) as Record<string, string>[];
        if (data.length && editorRef.current) {
          let html = editorRef.current.innerHTML;
          Object.keys(data[0]).forEach(k => { html = html.replace(new RegExp(`{{${k}}}`, 'g'), data[0][k] || ''); });
          editorRef.current.innerHTML = html;
        }
      } catch (err) { console.error('Mail merge failed:', err); alert('Could not parse the Excel file. Please ensure it is a valid .xlsx file.'); }
    };
    input.click();
  };

  // ─── Compose View ───
  function ComposeView() {
    const editing = editId ? letters.find(letter => letter.id === editId) : undefined;
    const [subject, setSubject] = useState(editing?.subject || '');
    const [recipient, setRecipient] = useState(editing?.recipient || '');
    const [desc, setDesc] = useState(editing?.description || '');
    const [attachments, setAttachments] = useState<AdminAttachment[]>(editing?.attachments || []);
    const [selTemplate, setSelTemplate] = useState('');
    const [templateName, setTemplateName] = useState('');
    const [showSaveTmpl, setShowSaveTmpl] = useState(false);
    const [previewLetter, setPreviewLetter] = useState<AdvancedLetter | null>(null);
    const [letterDate, setLetterDate] = useState(editing?.date || today());
    const [letterNo, setLetterNo] = useState(editing?.letterNo || '');
    /* Once a letter is approved its text is fixed: it can be read and printed here, not saved. */
    const locked = !!editing && !['draft', 'returned', 'review'].includes(letterStage(editing));
    const lockedNote = isAr ? 'لا يمكن تغيير خطاب معتمد. يعيده المعتمِد للتصحيح أولًا.' : 'An approved letter cannot be changed. The approver can return it first.';
    const [selectedField, setSelectedField] = useState<string | null>(null);
    const dragFieldRef = useRef<string | null>(null);
    const [closing, setClosing] = useState(editing?.closing || '');
    const [signatoryName, setSignatoryName] = useState(editing?.signatoryName || '');
    const [signatoryPosition, setSignatoryPosition] = useState(editing?.signatoryPosition || '');
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
    const managers = USERS.filter(u => canApproveLetters(u) && (!wroteLetter({ createdBy: editing?.createdBy || currentUser?.username }, u) || isGeneralManager(u)) || u.username === editing?.managerAssignedTo);
    const [selectedManager, setSelectedManager] = useState(editing?.managerAssignedTo || managers.find(m => m.username === currentUser?.managerUsername)?.username || managers.find(isGeneralManager)?.username || managers[0]?.username || '');
    const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
      setToast({ message, type });
      setTimeout(() => setToast(null), 3000);
    };
    const designContainerRef = useRef<HTMLDivElement>(null);

    // Auto-load first template subject on mount only (body stays empty)
    const initLoaded = useRef(false);
    useEffect(() => {
      if (initLoaded.current) return;
      initLoaded.current = true;
      if (editing) {
        if (editorRef.current) editorRef.current.innerHTML = sanitizeRichHtml(editing.body || '');
      } else if (templates[0] && !/\{\{/.test(templates[0].subject)) {
        /* A template subject such as {{subjectLine}} is not a letter name. */
        setSubject(templates[0].subject);
      }
    }, []);

    useEffect(() => {
      if (selTemplate && initLoaded.current) {
        const t = templates.find(t => t.id === selTemplate);
        if (t) { setSubject(t.subject); if (editorRef.current) editorRef.current.innerHTML = t.body; }
      }
    }, [selTemplate]);

    // ─── Drag to position fields ───
    const handlePointerDown = (field: string, e: React.PointerEvent) => {
      const pos = fieldPos[field];
      if (!pos) return;
      if (field !== 'body') e.preventDefault();
      setSelectedField(field);
      dragFieldRef.current = field;
      const startX = e.clientX;
      const startY = e.clientY;
      const startTop = pos.top;
      const startLeft = pos.left || 0;
      const startRight = pos.right || 30;

      const onMove = (ev: PointerEvent) => {
        const f = dragFieldRef.current;
        if (!f) return;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        setFieldPos((prev: Record<string, any>) => {
          const fp = prev[f];
          if (!fp) return prev;
          const upd: any = { ...fp, top: Math.max(0, startTop + dy) };
          if (fp.left !== undefined) upd.left = Math.max(0, startLeft + dx);
          if (fp.right !== undefined) upd.right = Math.max(0, startRight - dx);
          return { ...prev, [f]: upd };
        });
      };

      const onUp = () => {
        const f = dragFieldRef.current;
        if (f) setSelectedField(f);
        dragFieldRef.current = null;
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
      };

      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
    };

    const resizeFieldRef = useRef<string | null>(null);

    const handleResizePointerDown = (field: string, e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const pos = fieldPos[field];
      if (!pos) return;
      setSelectedField(field);
      resizeFieldRef.current = field;
      const startX = e.clientX;
      const startY = e.clientY;
      const startW = pos.width || 200;
      const startH = pos.height || 30;

      const onMove = (ev: PointerEvent) => {
        const f = resizeFieldRef.current;
        if (!f) return;
        const dw = ev.clientX - startX;
        const dh = ev.clientY - startY;
        setFieldPos((prev: Record<string, any>) => {
          const fp = prev[f];
          if (!fp) return prev;
          return { ...prev, [f]: { ...fp, width: Math.max(40, startW + dw), height: Math.max(20, startH + dh) } };
        });
      };

      const onUp = () => {
        resizeFieldRef.current = null;
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
      };

      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
    };

    // ─── Arrow key nudge when a field is selected ───
    useEffect(() => {
      if (!selectedField) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        setFieldPos((prev: Record<string, any>) => {
          const f = prev[selectedField];
          if (!f) return prev;
          const upd: any = { ...f };
          if (e.key === 'ArrowUp') upd.top = Math.max(0, (f.top || 0) - step);
          if (e.key === 'ArrowDown') upd.top = (f.top || 0) + step;
          if (e.key === 'ArrowLeft') {
            if (f.left !== undefined) upd.left = Math.max(0, (f.left || 0) - step);
            if (f.right !== undefined) upd.right = Math.max(0, (f.right || 0) + step);
          }
          if (e.key === 'ArrowRight') {
            if (f.left !== undefined) upd.left = (f.left || 0) + step;
            if (f.right !== undefined) upd.right = Math.max(0, (f.right || 0) - step);
          }
          return { ...prev, [selectedField]: upd };
        });
      };
      document.addEventListener('keydown', onKeyDown);
      return () => document.removeEventListener('keydown', onKeyDown);
    }, [selectedField]);

    const handleSaveTemplate = () => {
      if (!templateName.trim()) return;
      const t: LetterTemplate = {
        id: uid(), name: templateName.trim(), category: 'Custom', subject, body: editorRef.current?.innerHTML || desc || '',
        variables: subject.match(/\{\{(\w+)\}\}/g)?.map(v => v.slice(2, -2)) || [], createdBy: currentUser?.name || 'User', createdAt: today(),
      };
      setTemplates(prev => [t, ...prev]);
      setTemplateName(''); setShowSaveTmpl(false);
    };

    const handleSave = (status: string) => {
      if (locked) return;
      /* The server gives a new letter its number when it is saved. */
      const finalNo = letterNo;
      const finalId = editing?.id || 'ADV-' + uid();
      const l: AdvancedLetter = {
        type: 'Internal', priority: 'Medium', createdBy: currentUser?.username || '',
        createdByName: currentUser?.name || '', comments: [], direction: 'Outgoing',
        signatures: [], qrData: '', auditTrail: [],
        tags: defaultFolder === 'fac' ? ['FAC'] : defaultFolder === 'outgoing_view' ? ['OUTGOING'] : [],
        cc: [], bcc: [], ...editing,
        id: finalId, letterNo: finalNo, date: letterDate, subject, recipient,
        description: desc || subject, status: status as AdvancedLetter['status'], attachments,
        body: editorRef.current?.innerHTML ?? (editing?.body || desc), closing, signatoryName, signatoryPosition,
        archivedAt: status === 'Archived' ? now() : undefined,
        submittedAt: status === 'Pending Manager Approval' ? now() : editing?.submittedAt,
        managerAssignedTo: status === 'Pending Manager Approval' ? selectedManager : editing?.managerAssignedTo,
      };
      l.qrData = generateQR(l);
      setLetters(prev => editing ? prev.map(letter => letter.id === finalId ? l : letter) : [l, ...prev]);
      addAudit(finalId, status === 'Pending Manager Approval' ? 'Submitted' : editing ? 'Updated' : 'Created',
        'Letter "' + (subject || 'Untitled') + '" saved as ' + status);
      if (status === 'Pending Manager Approval') {
        addNotification({ message: `Letter "${subject || 'Untitled'}" submitted for approval by ${currentUser?.name}`, user: selectedManager, read: false, date: now(), requestId: finalId, type: 'letters' });
        // Create linked request in Request Management
        try {
          const { addRequest } = ctx;
          const reqDept = currentUser?.dept || 'Administration';
          const managerUser = USERS.find(u => u.username === selectedManager);
          const linked = ctx.requests?.find(request => request.notes === 'LINKED_LETTER:' + finalId);
          if (linked) {
            updateRequest(linked.id, {
              title: 'Letter Approval: ' + (subject || 'Untitled'),
              status: 'Pending Department Approval', managerApproval: 'Pending',
              deptHeadApproval: 'Pending', managerName: managerUser?.name || selectedManager,
              resolvedDate: null,
            });
          } else addRequest({
            title: `Letter Approval: ${subject || 'Untitled'}`,
            description: `Official letter "${subject || 'Untitled'}"${finalNo ? ` (Ref: ${finalNo})` : ''} requires your approval.\n\nLetter ID: ${finalId}`,
            category: 'Letter Approval',
            targetDept: 'administration',
            priority: 'Medium',
            status: 'Pending Department Approval',
            submittedBy: currentUser?.username || '',
            submittedName: currentUser?.name || '',
            submittedDept: reqDept,
            submittedId: currentUser?.id || '',
            managerName: managerUser?.name || selectedManager,
            managerApproval: 'Pending',
            assignedTo: null,
            assignedName: '',
            assignedOfficer: null,
            officerName: '',
            deptHeadApproval: 'Pending',
            date: now(),
            resolvedDate: null,
            notes: `LINKED_LETTER:${finalId}`,
            type: 'request',
            comments: [],
            history: [{ action: 'Created', user: currentUser?.username || '', userName: currentUser?.name || '', date: now(), details: 'Letter approval request created' }],
            slaDeadline: null,
            attachments: [],
          });
        } catch (e) { console.warn('Could not create linked request', e); }
      }
      setSubject(''); setRecipient(''); setDesc(''); setAttachments([]); setSelTemplate('');
      setLetterDate(today());
      setLetterNo('');
      initLoaded.current = false;
      if (editorRef.current) editorRef.current.innerHTML = '';
      setEditId(null);
      if (editing) setSub(l.tags?.includes('FAC') ? 'fac' : 'outgoing');
      else if (defaultFolder === 'fac') setSub('fac');
      if (defaultFolder === 'outgoing_view') setSub('outgoing');
    };

    const handleEmail = () => {
      if (!recipient) { showToast('Please enter a recipient email address', 'error'); return; }
      const subj = encodeURIComponent(subject);
      const txt = (getBodyHtml() || '').replace(/<[^>]*>/g, '');
      window.open(`mailto:${recipient}?subject=${subj}&body=${encodeURIComponent(txt)}`, '_blank');
      showToast('Email client opened', 'info');
    };
    const getBodyHtml = () => editorRef.current?.innerHTML || '';

    const renderFieldOverlay = (key: string, label: string, value: string, onChange: (v: string) => void, isBody: boolean, isAr: boolean) => {
      const pos = fieldPos[key];
      if (!pos) return null;
      const isSelected = selectedField === key;
      const baseStyle: React.CSSProperties = {
        position: 'absolute',
        top: pos.top,
        ...(pos.left !== undefined ? { left: pos.left } : {}),
        ...(pos.right !== undefined ? { right: pos.right } : {}),
        ...(pos.width !== undefined ? { width: pos.width } : {}),
        ...(pos.height !== undefined ? { height: pos.height } : {}),
        minWidth: 40,
        minHeight: 20,
        fontSize: isBody ? 12 : (key === 'enRef' || key === 'enDate' || key === 'arRef' || key === 'arDate') ? 13 : 10,
        fontWeight: isBody ? 400 : 700,
        textAlign: key === 'subject' ? 'center' : isAr ? 'right' : undefined,
        color: '#333',
        fontFamily: isBody ? "'Times New Roman',serif" : 'monospace',
        lineHeight: isBody ? 1.8 : 1.4,
        background: isBody ? 'rgba(0,0,0,0.02)' : isSelected ? 'rgba(0,81,114,0.08)' : 'transparent',
        border: isBody ? '1px dashed #ddd' : isSelected ? '1px dashed #005172' : 'none',
        padding: isSelected ? '2px 4px' : 0,
        borderRadius: 2,
        cursor: 'move',
        userSelect: 'none',
        outline: 'none',
        overflow: isBody || pos.height ? 'auto' : undefined,
        bottom: isBody && !pos.height ? 28 : undefined,
      };
      if (isBody) {
        const isEmpty = !editorRef.current?.innerText?.trim();
        return <div key={key} style={baseStyle} tabIndex={0}
          onPointerDown={(e) => handlePointerDown(key, e)}>
          {isEmpty && <div style={{ position: 'absolute', top: 8, left: 8, fontSize: 12, color: '#bbb', pointerEvents: 'none', fontFamily: "'Times New Roman',serif" }}>Click here to write letter content...</div>}
          <div ref={editorRef} contentEditable suppressContentEditableWarning dir={isArabic ? 'rtl' : 'ltr'}
            style={{ minHeight: 200, fontSize: 12, lineHeight: 1.8, color: '#222', outline: 'none', fontFamily: isArabic ? "'Noto Naskh Arabic','Traditional Arabic','Times New Roman',serif" : "'Times New Roman',serif", background: 'transparent', padding: 4, textAlign: isArabic ? 'right' : 'left' }}
            onInput={() => setDesc(editorRef.current?.innerText || '')} />
          <div style={{ position: 'absolute', bottom: 0, right: 0, width: 12, height: 12, cursor: 'nwse-resize', background: 'rgba(0,81,114,0.3)', clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }}
            onPointerDown={(e) => handleResizePointerDown(key, e)} />
        </div>;
      }
      const showTypedValue = false;
      return <div key={key} style={baseStyle} tabIndex={0}
        onPointerDown={(e) => handlePointerDown(key, e)}>
        <span>
          {key === 'enRef' && <>{letterNo}</>}
          {key === 'enDate' && <strong>{fmtDate(letterDate)}</strong>}
          {key === 'arRef' && <>{letterNo}</>}
          {key === 'arDate' && <>{fmtDateAr(letterDate)}</>}
        </span>
        <div style={{ position: 'absolute', bottom: 0, right: 0, width: 10, height: 10, cursor: 'nwse-resize', background: 'rgba(0,81,114,0.3)', clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }}
          onPointerDown={(e) => handleResizePointerDown(key, e)} />
      </div>;
    };

    const handleSign = () => {
      const c = document.createElement('canvas');
      c.width = 200; c.height = 60;
      const cx = c.getContext('2d');
      if (!cx) return;
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, 200, 60);
      cx.strokeStyle = '#005172'; cx.lineWidth = 2;
      cx.beginPath(); cx.moveTo(10, 45);
      cx.bezierCurveTo(30, 20, 50, 50, 80, 30);
      cx.bezierCurveTo(100, 15, 130, 45, 160, 30);
      cx.bezierCurveTo(170, 25, 185, 35, 190, 40);
      cx.stroke();
      cx.fillStyle = '#005172'; cx.font = '10px sans-serif';
      cx.fillText(currentUser?.name || 'User', 10, 14);
      cx.fillText(currentUser?.role || '', 10, 25);
      const sigDataUrl = c.toDataURL();
      const sig: DigitalSignature = {
        id: uid(), userId: currentUser?.username || '', userName: currentUser?.name || '',
        userRole: currentUser?.role || '', dataUrl: sigDataUrl, signedAt: now(),
      };
      // Add signature to a temporary letter for preview
      const currentBody = getBodyHtml();
      const l: AdvancedLetter = {
        id: uid(), letterNo, date: letterDate, subject, type: 'Internal', recipient, description: desc || subject,
        priority: 'Medium', status: 'Pending Manager Approval', createdBy: currentUser?.username || '', createdByName: currentUser?.name || '',
        attachments, comments: [], direction: 'Outgoing', body: currentBody || desc || '',
        signatures: [sig], qrData: '', auditTrail: [], tags: [], cc: [], bcc: [],
        closing, signatoryName, signatoryPosition,
      };
      setPreviewLetter(l);
    };
    return <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      {/* ─── Full Rich Text Toolbar ─── */}
      <div className="card" style={{ padding: '4px 8px', marginBottom: 0, display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'center', borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }}>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('undo')} title="Undo">↩</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('redo')} title="Redo">↪</button>
        <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        <select className="form-select" style={{ width: 130, padding: '1px 3px', fontSize: 12 }} onChange={e => execCmd('fontName', e.target.value)} title="Font">
          <option value="">Font</option>
          {fonts.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
        <select className="form-select" style={{ width: 58, padding: '1px 3px', fontSize: 12 }} onChange={e => execCmd('fontSize', e.target.value)} title="Size">
          <option value="">Sz</option>
          {[8,9,10,11,12,13,14,15,16,18,20,22,24,28,32,36,42,48].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className="btn-sm" style={{ fontSize: 12, fontWeight: 700 }} onClick={() => execCmd('bold')} title="Bold">B</button>
        <button className="btn-sm" style={{ fontSize: 12, fontStyle: 'italic' }} onClick={() => execCmd('italic')} title="Italic">I</button>
        <button className="btn-sm" style={{ fontSize: 12, textDecoration: 'underline' }} onClick={() => execCmd('underline')} title="Underline">U</button>
        <button className="btn-sm" style={{ fontSize: 12, textDecoration: 'line-through' }} onClick={() => execCmd('strikeThrough')} title="Strikethrough">S</button>
        <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        <input type="color" style={{ width: 20, height: 20, padding: 0, border: 'none', cursor: 'pointer', verticalAlign: 'middle' }} onChange={e => execCmd('foreColor', e.target.value)} title="Text color" />
        <input type="color" style={{ width: 20, height: 20, padding: 0, border: 'none', cursor: 'pointer', verticalAlign: 'middle' }} onChange={e => execCmd('hiliteColor', e.target.value)} title="Highlight" />
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('superscript')} title="Superscript">x²</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('subscript')} title="Subscript">x₂</button>
        <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('justifyLeft')} title="Align Left">≡◁</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('justifyCenter')} title="Center">≡≡</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('justifyRight')} title="Align Right">▷≡</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('justifyFull')} title="Justify">≡↔</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('insertUnorderedList')} title="Bulleted">•</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('insertOrderedList')} title="Numbered">1.</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('outdent')} title="Decrease Indent">⇤</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => execCmd('indent')} title="Increase Indent">⇥</button>
        <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        <button className="btn-sm" style={{ fontSize: 12, fontWeight: isArabic ? 700 : 400 }} onClick={() => { setIsArabic(true); if (editorRef.current) editorRef.current.style.direction = 'rtl'; }} title="Arabic RTL">ع</button>
        <button className="btn-sm" style={{ fontSize: 12, fontWeight: !isArabic ? 700 : 400 }} onClick={() => { setIsArabic(false); if (editorRef.current) editorRef.current.style.direction = 'ltr'; }} title="English LTR">EN</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={toggleDir} title="Toggle Direction">↔</button>
        <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={insertTable} title="Table">⊞</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={insertImage} title="Image">🖼</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={insertLink} title="Link">🔗</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={insertHR} title="Horizontal Rule">—</button>
        <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={findReplace} title="Find & Replace">🔍</button>
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={clearFmt} title="Clear Formatting">✕</button>
        <span style={{ flex: 1 }} />
        {letterheadLogo && <>
          <span style={{ fontSize: 12, color: 'var(--text-sub)', marginRight: 2 }}>O:</span>
          <input type="range" min={80} max={350} value={letterheadOffset}
            onChange={e => setLetterheadOffset(Number(e.target.value))}
            style={{ width: 50, verticalAlign: 'middle', cursor: 'pointer' }} title="Adjust letterhead offset" />
          <span style={{ fontSize: 12, color: 'var(--text-sub)', minWidth: 24 }}>{letterheadOffset}</span>
          <span style={{ fontSize: 12, color: 'var(--text-sub)', marginRight: 2 }}>S:</span>
          <input type="range" min={50} max={150} value={Math.round(lhScale * 100)}
            onChange={e => setLhScale(Number(e.target.value) / 100)}
            style={{ width: 50, verticalAlign: 'middle', cursor: 'pointer' }} title="Adjust letterhead scale %" />
          <span style={{ fontSize: 12, color: 'var(--text-sub)', minWidth: 24 }}>{Math.round(lhScale * 100)}%</span>
        </>}
      </div>

      {/* ─── Letter Name (internal, does not print) ─── */}
      <div className="card" style={{ padding: '8px 14px', marginBottom: 6, display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
        <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{isArabic ? 'اسم الرسالة' : 'Letter Name'}</span>
        <input className="form-input" style={{ flex: 1, fontSize: 12, padding: '3px 6px' }} value={subject} onChange={e => setSubject(e.target.value)} placeholder="Internal name — shown in tables & notifications only" dir={isArabic ? 'rtl' : 'ltr'} />
        <span style={{ fontSize: 12, color: 'var(--muted)', fontStyle: 'italic' }}>for internal use</span>
      </div>

      {/* ─── Ref No & Date (auto-generated) ─── */}
      <div className="card" style={{ padding: '8px 14px', marginBottom: 10, display: 'flex', gap: 12, alignItems: 'center', borderBottomLeftRadius: 0, borderBottomRightRadius: 0, fontSize: 12 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ fontWeight: 600 }}>{isArabic ? 'المرجع' : 'Ref No:'}</span>
          <input className="form-input" style={{ width: 220, fontSize: 12, padding: '3px 6px' }} value={letterNo} readOnly placeholder={isAr ? 'يُعطى الرقم عند الحفظ' : 'Given when you save'} title={isAr ? 'يعطي النظام الرقم عند حفظ الخطاب' : 'The ERP gives the number when the letter is saved'} dir={isArabic ? 'rtl' : 'ltr'} />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ fontWeight: 600 }}>{isArabic ? 'التاريخ' : 'Date:'}</span>
          <span style={{ fontSize: 12, fontWeight: 600, color: '#333' }}>{letterDate}</span>
        </label>
        <span style={{ flex: 1 }} />
        <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => setShowLetterhead(!showLetterhead)} title={showLetterhead ? 'Hide letterhead' : 'Show letterhead'}>{showLetterhead ? '👁' : '👁‍🗨'}</button>
      </div>

      {/* ─── A4 Paper — letterhead with field-positioned overlays ─── */}
      <div ref={designContainerRef} style={{
        background: showLetterhead ? '#fff' : '#fbf9f5', boxShadow: '0 4px 24px rgba(0,0,0,0.12)', marginBottom: 14,
        width: '100%', maxWidth: 794, margin: '0 auto 14px', touchAction: 'none', aspectRatio: '210 / 297',
      }}>
        <div style={{ position: 'relative', width: '100%', height: '100%' }}>
            {showLetterhead && letterheadLogo && <img src={letterheadLogo} alt="Letterhead"
              style={{ width: `${Math.round(lhScale * 100)}%`, display: 'block', margin: '0 auto', pointerEvents: 'none' }} />}
              {isArabic ? (
                renderFieldOverlay('arRef', 'المرجع', letterNo, () => {}, false, true)
              ) : (
                renderFieldOverlay('enRef', 'Ref', letterNo, () => {}, false, false)
              )}
              {isArabic ? (
                renderFieldOverlay('arDate', 'التاريخ', letterDate, (v) => setLetterDate(v), false, true)
              ) : (
                renderFieldOverlay('enDate', 'Date', letterDate, (v) => setLetterDate(v), false, false)
              )}
              {renderFieldOverlay('body', 'Body', '', () => {}, true, false)}
          </div>
      </div>

      {/* ─── Workflow Pipeline ─── */}
      <div className="card" style={{ padding: '10px 16px', marginBottom: 0, display: 'flex', gap: 12, alignItems: 'center', fontSize: 12, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }}>
        <span style={{ fontWeight: 700, color: 'var(--fac-primary)', whiteSpace: 'nowrap' }}>📋 Workflow:</span>
        {['Draft', 'Pending Manager Approval', 'Approved', 'Archived'].map((step, i) => (
          <div key={step} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ padding: '2px 8px', borderRadius: 10, background: i === 0 ? '#005172' : '#eee', color: i === 0 ? '#fff' : '#666', fontWeight: i === 0 ? 700 : 400, fontSize: 12 }}>{step.replace(/([A-Z])/g, ' $1').trim()}</span>
            {i < 3 && <span style={{ color: '#ccc', fontSize: 12 }}>→</span>}
          </div>
        ))}
        <span style={{ flex: 1 }} />
        <span style={{ color: '#888', fontSize: 12 }}>{letters.filter(l => l.status === 'Draft').length} Drafts · {letters.filter(l => l.status === 'Pending Manager Approval').length} Pending</span>
      </div>

      {/* ─── Actions bar ─── */}
      <div className="card" style={{ padding: '10px 16px', display: 'flex', gap: 8, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', borderTopLeftRadius: 0, borderTopRightRadius: 0 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-cancel" onClick={() => { setSubject(''); setRecipient(''); setDesc(''); setAttachments([]); if (editorRef.current) editorRef.current.innerHTML = ''; }}> Clear</button>
        </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn-sm" style={{ borderColor: '#767266' }} onClick={() => {
            const currentBody = getBodyHtml();
            const l: AdvancedLetter = {
              id: uid(), letterNo, date: letterDate, subject, type: 'Internal', recipient, description: desc || subject,
              priority: 'Medium', status: 'Draft', createdBy: currentUser?.username || '', createdByName: currentUser?.name || '',
              attachments, comments: [], direction: 'Outgoing', body: currentBody || desc || '',
              signatures: [], qrData: '', auditTrail: [], tags: [], cc: [], bcc: [],
              closing, signatoryName, signatoryPosition,
            };
            setPreviewLetter(l);
            showToast('Print preview ready', 'info');
          }}> Print Preview</button>
          <button className="btn-sm" style={{ borderColor: '#767266' }} onClick={() => {
            const currentBody = getBodyHtml();
            const l: AdvancedLetter = {
              id: uid(), letterNo, date: letterDate, subject, type: 'Internal', recipient, description: desc || subject,
              priority: 'Medium', status: 'Draft', createdBy: currentUser?.username || '', createdByName: currentUser?.name || '',
              attachments, comments: [], direction: 'Outgoing', body: currentBody || desc || '',
              signatures: [], qrData: '', auditTrail: [], tags: [], cc: [], bcc: [],
              closing, signatoryName, signatoryPosition,
            };
            printLetter(l);
            showToast('Print / PDF sent to printer', 'info');
          }}> Print / PDF</button>
          <button className="btn-sm" style={{ borderColor: '#767266' }} onClick={() => {
            handleSign();
            showToast('Digital signature generated', 'success');
          }}> Sign</button>
          <button className="btn-sm" style={{ borderColor: '#767266' }} onClick={() => {
            handleEmail();
          }}> Email</button>
          <button className="btn-sm" style={{ borderColor: '#767266' }} disabled={locked} title={locked ? lockedNote : undefined} onClick={() => { handleSave('Draft'); }}> Save Draft</button>
          <button className="btn-sm" style={{ borderColor: 'var(--fac-primary)', color: 'var(--fac-primary)' }} disabled={locked || (!!editing && !mayArchive(editing))} title={locked ? lockedNote : undefined} onClick={() => { handleSave('Archived'); }}> Archive</button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <select className="form-select" style={{ fontSize: 12, padding: '3px 6px', width: 140 }} value={selectedManager} onChange={e => setSelectedManager(e.target.value)} title="Select manager to approve">
              {managers.map(m => <option key={m.username} value={m.username}>{m.name} ({m.role})</option>)}
            </select>
            <button className="btn-primary" disabled={locked} title={locked ? lockedNote : undefined} onClick={() => { handleSave('Pending Manager Approval'); }}> Submit for Approval</button>
          </div>
        </div>
      </div>

      {/* Attachments bar */}
      <div className="card" style={{ padding: 12, marginTop: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 700 }}> Attachments</span>
          <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => {
            const input = document.createElement('input'); input.type = 'file'; input.multiple = true;
            input.onchange = (e: any) => { Array.from(e.target.files || []).forEach((f: any) => setAttachments(prev => [...prev, { name: f.name, type: f.type, size: f.size }])); };
            input.click();
          }}>+ Add Files</button>
        </div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {attachments.map((a, i) => <span key={i} className="badge" style={{ background: '#00517215', color: 'var(--fac-primary)', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
             {a.name} <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--fac-danger)', fontSize: 12 }} onClick={() => setAttachments(prev => prev.filter((_, j) => j !== i))}>✕</button>
          </span>)}
        </div>
      </div>
      {/* Save Template Dialog */}
      {showSaveTmpl && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }} onClick={() => setShowSaveTmpl(false)}>
        <div className="card" style={{ padding: 20, width: 360 }} onClick={e => e.stopPropagation()}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}> Save as Template</div>
          <input className="form-input" value={templateName} onChange={e => setTemplateName(e.target.value)} placeholder="Template name" style={{ fontSize: 12, marginBottom: 12 }} autoFocus />
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 12 }}>Saves current subject + body as a reusable template.</div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button className="btn-cancel" onClick={() => setShowSaveTmpl(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleSaveTemplate} disabled={!templateName.trim()}>Save Template</button>
          </div>
        </div>
      </div>}

      {/* Print Preview Modal (matches letterhead field layout) */}
      {previewLetter && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }} onClick={() => setPreviewLetter(null)}>
        <div style={{ width: 820, maxHeight: '92vh', overflow: 'auto', background: '#fff', borderRadius: 14, boxShadow: '0 8px 40px rgba(0,0,0,0.2)' }} onClick={e => e.stopPropagation()}>
          <div style={{ position: 'sticky', top: 0, background: '#fff', padding: '12px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 10 }}>
            <span style={{ fontWeight: 700, fontSize: 12 }}> Print Preview — {previewLetter.letterNo}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn-sm" onClick={() => { printLetter(previewLetter); setPreviewLetter(null); }}> Print</button>
              <button className="btn-sm" onClick={() => { printLetter(previewLetter); setPreviewLetter(null); }}> PDF</button>
              <button className="btn-cancel" onClick={() => setPreviewLetter(null)}>✕ Close</button>
            </div>
          </div>
          <div style={{ padding: '40px 48px', fontFamily: "'Times New Roman',serif", fontSize: 12, lineHeight: 1.6, color: '#222' }}>
            {letterheadLogo ? (
            <div style={{ position: 'relative', minHeight: showLetterhead ? 'auto' : '900px' }}>
                {showLetterhead && <img src={letterheadLogo} style={{ width: `${Math.round(lhScale * 100)}%`, display: 'block', margin: '0 auto', pointerEvents: 'none' }} alt="Letterhead" />}
                {isArabic ? (
                  <>
                    <div style={{ position: 'absolute', top: fieldPos.arRef.top, right: fieldPos.arRef.right, fontSize: 14, fontWeight: 700, color: '#333', fontFamily: 'monospace', direction: 'rtl' }}>{previewLetter.arRef || previewLetter.letterNo}</div>
                    <div style={{ position: 'absolute', top: fieldPos.arDate.top, right: fieldPos.arDate.right, fontSize: 14, fontWeight: 700, color: '#333', fontFamily: 'monospace', direction: 'rtl' }}>{fmtDateAr(previewLetter.arDate || previewLetter.date)}</div>
                  </>
                ) : (
                  <>
                    <div style={{ position: 'absolute', top: fieldPos.enRef.top, left: fieldPos.enRef.left, fontSize: 14, fontWeight: 700, color: '#333', fontFamily: 'monospace' }}>{previewLetter.letterNo}</div>
                    <div style={{ position: 'absolute', top: fieldPos.enDate.top, left: fieldPos.enDate.left, fontSize: 14, fontWeight: 700, color: '#333', fontFamily: 'monospace' }}><strong>{fmtDate(previewLetter.date)}</strong></div>
                  </>
                )}
                <div style={{ position: 'absolute', top: fieldPos.body.top, left: fieldPos.body.left, width: fieldPos.body.width || undefined, right: !fieldPos.body.width ? (fieldPos.body.right || 30) : undefined, height: fieldPos.body.height || undefined, bottom: !fieldPos.body.height ? 28 : undefined, overflow: 'auto', fontSize: 12, lineHeight: 1.6, direction: isArabic ? 'rtl' : 'ltr', textAlign: isArabic ? 'right' : 'left', fontFamily: isArabic ? "'Noto Naskh Arabic','Traditional Arabic','Times New Roman',serif" : "'Times New Roman',serif" }}>
                  <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(previewLetter.body) }} />
                  {previewLetter.cc?.length > 0 && <div style={{ marginTop: 16, fontSize: 12, color: '#888' }}><strong>CC:</strong> {previewLetter.cc.join(', ')}</div>}
                </div>
              </div>
            ) : (
              <div style={{ padding: 60, textAlign: 'center', color: '#aaa', fontSize: 12 }}>
                Letterhead template not uploaded
              </div>
            )}
          </div>
        </div>
      </div>}
      {toast && <div style={{ position: 'fixed', bottom: 24, right: 24, padding: '12px 20px', borderRadius: 10, color: '#fff', fontSize: 16, fontWeight: 600, zIndex: 99999, boxShadow: '0 4px 20px rgba(0,0,0,.2)', background: toast.type === 'success' ? '#59B37D' : toast.type === 'error' ? '#E55446' : '#4190BA' }}>{toast.message}</div>}
    </div>;
  }

  // ─── Letter List ───
  function LetterListView({ items, isIncoming, facMode }: { items: AdvancedLetter[]; isIncoming?: boolean; facMode?: boolean }) {
    // ── Advanced filters (shared engine) ──
    const [advFilters, setAdvFilters] = useState<LetterFilters>(() => ({ ...EMPTY_FILTERS }));
    const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(25);
    const [busy, setBusy] = useState(false);
    const [exportError, setExportError] = useState('');

    const toggleSort = (key: SortKey) => {
      setSort(prev => prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'date' ? 'desc' : 'asc' });
      setPage(1);
    };
    const onFiltersChange = (next: LetterFilters) => { setAdvFilters(next); setPage(1); };

    // Dropdown options derived from the real records, not hardcoded lists.
    const deptOptions = useMemo(() => {
      const s = new Set<string>();
      items.forEach(l => { if (l.senderDept) s.add(l.senderDept); });
      return Array.from(s).sort();
    }, [items]);
    const empOptions = useMemo(() => {
      const s = new Set<string>();
      items.forEach(l => { if (l.assignTo) s.add(l.assignTo); });
      return Array.from(s).sort();
    }, [items]);
    const authorOptions = useMemo(() => {
      const m = new Map<string, string>();
      items.forEach(l => { if (l.createdBy) m.set(l.createdBy, l.createdByName || l.createdBy); });
      return Array.from(m, ([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    }, [items]);

    const canSeeConfidential = useMemo(() => canViewConfidential(currentUser?.role), [currentUser?.role]);

    // Role-scoped base set: confidential letters are removed entirely for
    // unauthorised roles before any other filtering happens.
    const baseFiltered = useMemo(() => {
      const facScoped = filter.fac === 'fac' ? items.filter(l => (l.tags || []).includes('FAC')) : filter.fac === 'general' ? items.filter(l => !(l.tags || []).includes('FAC')) : items;
      return facScoped.filter(l => !(l.isConfidential && !canSeeConfidential));
    }, [items, filter.fac, canSeeConfidential]);

    // Apply the advanced filters against the real stored records.
    const filtered = useMemo(
      () => applyLetterFilters(baseFiltered, advFilters, { role: currentUser?.role }),
      [baseFiltered, advFilters, currentUser?.role],
    );

    const sorted = useMemo(() => sortLetters(filtered, sort), [filtered, sort]);
    const { rows, total, pageCount } = useMemo(() => paginate(sorted, page, pageSize), [sorted, page, pageSize]);
    const safePage = Math.min(page, pageCount);

    // KPI tiles, computed over the whole authorised + filtered set.
    const stats = useMemo(() => ({
      total: filtered.length,
      approved: filtered.filter(l => l.status === 'Approved').length,
      pending: filtered.filter(l => l.status === 'Draft' || l.status === 'Pending Manager Approval').length,
      high: filtered.filter(l => l.priority === 'High' || l.priority === 'Urgent').length,
    }), [filtered]);

    // ── Filtered exports (same RBAC + filter set as the table) ──
    const exportData = () => sorted;

    const exportExcel = async () => {
      setExportError('');
      const data = exportData();
      if (!data.length) { setExportError(isAr ? 'لا يوجد ما يمكن تصديره — لا توجد خطابات مطابقة للفلاتر الحالية.' : 'Nothing to export — no letters match the current filters.'); return; }
      setBusy(true);
      try {
        const XLSX = await import('xlsx');
        const aoa = [
          isAr
            ? ['#', 'رقم المرجع', 'الموضوع', 'الاتجاه', 'النوع', 'التاريخ', isIncoming ? 'من' : 'بواسطة', 'إلى', 'القسم', 'المكلّف', 'الأولوية', 'الحالة', 'سري']
            : ['#', 'Reference No.', 'Subject', 'Direction', 'Type', 'Date', isIncoming ? 'From' : 'By', 'To', 'Department', 'Assigned', 'Priority', 'Status', 'Confidential'],
          ...data.map((l, i) => [
            i + 1, l.letterNo, l.subject, l.direction, l.type, l.date,
            isIncoming ? (l.senderName || '') : (l.createdByName || ''),
            l.recipient || '', l.senderDept || '', l.assignTo || '',
            l.priority, l.status, l.isConfidential ? (isAr ? 'نعم' : 'Yes') : (isAr ? 'لا' : 'No'),
          ]),
        ];
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws['!cols'] = [{ wch: 4 }, { wch: 14 }, { wch: 44 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 20 }, { wch: 20 }, { wch: 18 }, { wch: 18 }, { wch: 10 }, { wch: 20 }, { wch: 8 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, isIncoming ? 'Incoming Letters' : 'Outgoing Letters');
        XLSX.writeFile(wb, `${isIncoming ? 'incoming' : 'outgoing'}-letters-filtered-${new Date().toISOString().slice(0, 10)}.xlsx`);
      } catch { setExportError(isAr ? 'تعذّر إنشاء ملف Excel.' : 'Failed to create Excel file.'); }
      finally { setBusy(false); }
    };

    const exportPdf = async () => {
      setExportError('');
      const data = exportData();
      if (!data.length) { setExportError(isAr ? 'لا يوجد ما يمكن تصديره — لا توجد خطابات مطابقة للفلاتر الحالية.' : 'Nothing to export — no letters match the current filters.'); return; }
      setBusy(true);
      try {
        const { exportToPdf } = await import('@/lib/pdf-export');
        await exportToPdf({
          title: isAr ? (isIncoming ? 'الخطابات الواردة' : 'الخطابات الصادرة') : (isIncoming ? 'Incoming' : 'Outgoing') + ' Letters',
          subtitle: isFilterActive(advFilters) ? (isAr ? 'النتائج المفلترة' : 'Filtered results') : undefined,
          section: 'Administration',
          language: isAr ? 'ar' : 'en',
          multilingual: true,
          timeZone: 'Asia/Dubai',
          filename: (isIncoming ? 'incoming' : 'outgoing') + '-letters-filtered-' + new Date().toISOString().slice(0, 10) + '.pdf',
          columns: [
            { header: '#', key: 'index', width: 3 },
            { header: isAr ? 'المرجع' : 'Reference', key: 'reference', width: 11 },
            { header: isAr ? 'الموضوع' : 'Subject', key: 'subject', width: 28 },
            { header: isAr ? 'من' : 'From / By', key: 'party', width: 13 },
            { header: isAr ? 'إلى' : 'To', key: 'contact', width: 13 },
            { header: isAr ? 'التاريخ' : 'Date', key: 'date', width: 10 },
            { header: isAr ? 'الحالة' : 'Status', key: 'status', width: 15 },
            { header: isAr ? 'الأولوية' : 'Priority', key: 'priority', width: 8 },
          ],
          rows: data.map((l, index) => ({
            index: index + 1, reference: l.letterNo || l.referenceNo, subject: l.subject,
            party: isIncoming ? l.senderName : l.createdByName || l.senderName, contact: l.recipient, date: l.date, status: l.status, priority: l.priority,
          })),
        });
      } catch { setExportError(isAr ? 'تعذّر إنشاء ملف PDF.' : 'Failed to create PDF file.'); }
      finally { setBusy(false); }
    };

    return <div>
      {/* Filters, scope, and exports share the same toolbar. */}
      <FilterToolbar
        filters={advFilters}
        onChange={onFiltersChange}
        departments={deptOptions}
        employees={empOptions}
        authors={authorOptions}
        showDirection={(!isIncoming || filter.fac !== 'fac') && !facMode}
        isAr={isAr}
        chips={!isIncoming ? <>
          {[{ id: 'general', label: isAr ? 'صادر' : 'Outgoing', n: items.filter(l => !(l.tags || []).includes('FAC')).length }, { id: '', label: isAr ? 'الكل' : 'All', n: items.length }].map(t => (
            <button key={t.id} className={`oc-chip${filter.fac === t.id ? ' on' : ''}`} onClick={() => setFilter(p => ({ ...p, fac: t.id }))}>
              {t.label}<span className="n">{t.n}</span>
            </button>
          ))}
          {sub === 'archive' && <span style={{ fontSize: 12, color: 'var(--oc-mut)' }}>{isAr ? 'المؤرشفة' : 'Archived'}</span>}
        </> : undefined}
        rightSlot={<div className="oc-expgrp">
          <button className="oc-exp xls" disabled={busy} onClick={exportExcel}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
            Excel
          </button>
          <button className="oc-exp pdf" disabled={busy} onClick={exportPdf}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
            PDF
          </button>
        </div>}
      />

      {exportError && <div style={{ marginBottom: 10, padding: '8px 12px', borderRadius: 6, background: '#A32A2215', color: 'var(--fac-danger)', fontSize: 12 }}>{exportError}</div>}
      {busy && <div style={{ marginBottom: 10, fontSize: 12, color: 'var(--text-sub)' }}>{isAr ? 'جارٍ تحضير الملف…' : 'Preparing file…'}</div>}

      {total === 0 ? (
        <div className="placeholder">
          <div className="ph-title">{isFilterActive(advFilters) ? (isAr ? 'لا توجد نتائج مطابقة' : 'No letters match your filters') : (facMode ? (isAr ? 'لا توجد خطابات FAC' : 'No FAC letters yet') : (isAr ? 'لا توجد خطابات' : 'No letters found'))}</div>
          {isFilterActive(advFilters) && <div className="ph-sub">{isAr ? 'جرّب تعديل الفلاتر أو إعادة تعيينها.' : 'Try adjusting or resetting the filters.'}</div>}
        </div>
      ) : (
        <div className={isAr ? 'corr rtl' : 'corr ltr'}>
          {/* KPI tiles */}
          <div className="oc-stats">
            {[
              { label: isAr ? 'الإجمالي' : 'Total', value: stats.total, rail: 'var(--oc-ocean)' },
              { label: isAr ? 'معتمدة' : 'Approved', value: stats.approved, rail: 'var(--oc-green)' },
              { label: isAr ? 'قيد المراجعة / مسودة' : 'Pending / Draft', value: stats.pending, rail: 'var(--oc-sunset)' },
              { label: isAr ? 'أولوية عالية' : 'High priority', value: stats.high, rail: 'var(--oc-ink)' },
            ].map(k => (
              <div key={k.label} className="oc-stat" style={{ ['--oc-rail' as any]: k.rail }}>
                <div className="lab">{k.label}</div>
                <div className="val">{k.value}</div>
              </div>
            ))}
          </div>

          <div className="oc-tblwrap">
            <div className="corr-scroll">
              <table className="corr-table">
                <thead>
                  <tr>
                    <th style={{ width: 36, textAlign: 'center' }}>#</th>
                    <CorrTh label={isAr ? 'الموضوع' : 'Subject'} k="subject" sort={sort} onSort={toggleSort} style={{ width: 'auto' }} />
                    <th style={{ width: 46, textAlign: 'center' }}>{isAr ? 'مرفق' : 'Attach.'}</th>
                    <CorrTh label={isIncoming ? (isAr ? 'المرسل' : 'Sender') : (isAr ? 'المستلم' : 'Recipient')} k={isIncoming ? 'sender' : 'recipient'} sort={sort} onSort={toggleSort} style={{ width: 110 }} />
                    <CorrTh label={isAr ? 'رقم المرجع' : 'Reference No.'} k="letterNo" sort={sort} onSort={toggleSort} style={{ width: 100, textAlign: 'center' }} />
                    <CorrTh label={isAr ? 'التاريخ' : 'Date'} k="date" sort={sort} onSort={toggleSort} style={{ width: 86, textAlign: 'center' }} />
                    <CorrTh label={isAr ? 'الأولوية' : 'Priority'} k="priority" sort={sort} onSort={toggleSort} style={{ width: 76, textAlign: 'center' }} />
                    <CorrTh label={isAr ? 'الحالة' : 'Status'} k="status" sort={sort} onSort={toggleSort} style={{ width: 86, textAlign: 'center' }} />
                    <th style={{ width: 96, textAlign: 'center' }}>{isAr ? 'الإجراءات' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l, idx) => {
                    const late = isOverdue(l);
                    return (
                      <Fragment key={l.id}>
                        <tr
                          className={viewLetter?.id === l.id ? 'corr-open' : undefined}
                          style={{ cursor: 'pointer' }}
                          onClick={() => setViewLetter(viewLetter?.id === l.id ? null : l)}
                        >
                          <td className="corr-n" style={{ textAlign: 'center' }}>{(safePage - 1) * pageSize + idx + 1}</td>

                          <td className="corr-subj">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              {l.isConfidential && <span title={isAr ? 'سري' : 'Confidential'}>🔒</span>}
                              <span>{l.subject || (isAr ? 'بدون موضوع' : 'Untitled')}</span>
                              {l.signatures?.length > 0 && <span title={isAr ? 'موقّع' : 'Signed'} style={{ fontSize: 12, color: '#1F6E43' }}>✍</span>}
                              {(l.tags || []).includes('FAC') && <span className="corr-badge corr-pri-high" style={{ fontSize: 12 }}>FAC</span>}
                              {!(l.tags || []).includes('FAC') && l.archivedAt && <span className="corr-badge corr-st-archived" style={{ fontSize: 12 }}>{isAr ? 'صادر' : 'Outgoing'}</span>}
                            </div>
                          </td>

                          <td style={{ textAlign: 'center' }}>
                            {l.attachments?.length > 0
                              ? <button type="button" className="corr-clip" title={`${l.attachments.length} ${isAr ? 'مرفق' : 'attachment(s)'}`} onClick={e => { e.stopPropagation(); setViewLetter(l); }}>📎</button>
                              : <span className="corr-muted">—</span>}
                          </td>

                          <td className="corr-org">{isIncoming ? (l.senderName || '—') : (l.recipient || '—')}</td>

                          <td style={{ textAlign: 'center' }}><span className="corr-ref">{l.letterNo || '—'}</span></td>

                          <td style={{ textAlign: 'center' }}>
                            <span className="corr-date">{l.date || '—'}</span>
                            {l.dueDate && (
                              <div className={late ? 'corr-due-late' : 'corr-muted'} style={{ fontSize: 12, marginTop: 2 }}>
                                {late ? '⚠ ' : ''}{isAr ? 'استحقاق' : 'Due'} {l.dueDate}
                              </div>
                            )}
                          </td>

                          <td style={{ textAlign: 'center' }}><span className={`corr-badge ${corrPriorityClass(l.priority)}`}>{corrPriorityLabel(l.priority, isAr)}</span></td>
                          <td style={{ textAlign: 'center' }}><span className={`corr-badge ${corrStatusClass(l.status)}`}>{corrStatusLabel(l.status, isAr)}</span></td>

                          <td style={{ textAlign: 'center' }}>
                            <div className="corr-acts">
                              <button type="button" className="corr-ic" title={isAr ? 'عرض' : 'View'} onClick={e => { e.stopPropagation(); setViewLetter(viewLetter?.id === l.id ? null : l); }}>👁</button>
                              <button type="button" className="corr-ic" title={isAr ? 'طباعة' : 'Print'} onClick={e => { e.stopPropagation(); printLetter(l); }}>🖨</button>
                              <button type="button" className="corr-ic corr-danger" title={mayArchive(l) ? (isAr ? 'أرشفة' : 'Archive') : (isAr ? 'لا يُؤرشف قبل اكتمال الاعتماد والإرسال' : 'It stays here until it is approved and sent')} disabled={!mayArchive(l)} onClick={e => { e.stopPropagation(); if (confirm(isAr ? 'نقل هذا الخطاب إلى الأرشيف؟' : 'Move this letter to the archive?')) archive(l); }}>🗑</button>
                            </div>
                          </td>
                        </tr>

                        {viewLetter?.id === l.id && (
                          <tr>
                            <td colSpan={9} style={{ padding: 0, background: 'var(--bg2, #fafafa)', borderBottom: '1px solid var(--border)' }}>
                              <div style={{ padding: '12px 14px' }}>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                                  <div style={{ fontSize: 12 }}>
                                    <strong>{isAr ? 'النص:' : 'Body:'}</strong>
                                    <div style={{ marginTop: 4, padding: 8, background: 'var(--input-bg)', borderRadius: 6, maxHeight: 150, overflow: 'auto', fontSize: 12, lineHeight: 1.6 }} dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(l.body || l.description || '') }} />
                                  </div>
                                  <div>
                                    {l.qrData && <div style={{ textAlign: 'center', marginBottom: 8 }}><img src={l.qrData} alt="QR" style={{ width: 80, height: 80 }} /><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{isAr ? 'امسح للتحقق' : 'Scan to verify'}</div></div>}
                                    {l.attachments?.length > 0 && <div><div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{isAr ? 'المرفقات' : 'Attachments'}</div>{l.attachments.map((a, i) => <div key={i} style={{ fontSize: 12, padding: '2px 0' }}>📎 {a.name}</div>)}</div>}
                                    {l.cc?.length > 0 && <div style={{ marginTop: 6, fontSize: 12 }}><strong>{isAr ? 'نسخة إلى:' : 'CC:'}</strong> {l.cc.join(isAr ? '، ' : ', ')}</div>}
                                  </div>
                                </div>

                                {l.signatures?.length > 0 && <div style={{ marginBottom: 10 }}>
                                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{isAr ? 'التوقيعات' : 'Signatures'}</div>
                                  <div style={{ display: 'flex', gap: 12 }}>{l.signatures.filter(s => s.dataUrl).map(s => <div key={s.id} style={{ textAlign: 'center' }}><img src={s.dataUrl} style={{ height: 36 }} alt="" /><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{s.userName} ({s.userRole})<br/>{s.signedAt}</div></div>)}</div>
                                </div>}

                                {l.auditTrail?.length > 0 && <div style={{ marginBottom: 10 }}>
                                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{isAr ? 'سجل الإجراءات' : 'Audit Trail'}</div>
                                  <div style={{ maxHeight: 120, overflow: 'auto', fontSize: 12 }}>
                                    {l.auditTrail.map((a, i) => <div key={a.id || i} style={{ padding: '2px 0', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8 }}>
                                      <span style={{ color: 'var(--fac-primary)', fontWeight: 600 }}>{a.action}</span>
                                      <span style={{ color: 'var(--text-sub)' }}>{a.userName}</span>
                                      <span style={{ color: 'var(--muted)' }}>{a.date}</span>
                                    </div>)}
                                  </div>
                                </div>}

                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  <button className="btn-sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={e => { e.stopPropagation(); printLetter(l); }}>🖨 {isAr ? 'طباعة PDF' : 'Print PDF'}</button>
                                  <button className="btn-sm" style={{ background: '#126B93', color: '#fff' }} onClick={e => { e.stopPropagation(); sendLetterByEmail(l); }}>📧 {isAr ? 'إرسال بالبريد' : 'Email'}</button>
                                  {!isIncoming && canReview(l) && <button className="btn-sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={e => { e.stopPropagation(); signLetter(l.id); }}>✍ {isAr ? 'توقيع واعتماد' : 'Sign & Approve'}</button>}
                                  {canReview(l) && <button className="btn-sm" style={{ background: 'var(--fac-danger)', color: '#fff' }} onClick={e => { e.stopPropagation(); setRejectLetter(l); setRejectComment(''); }}>{isAr ? 'رفض' : 'Reject'}</button>}
                                  {canReview(l) && <button className="btn-sm" style={{ background: '#7A3B13', color: '#fff' }} onClick={e => { e.stopPropagation(); setReviseLetter(l); setReviseComment(''); }}>{isAr ? 'طلب تعديل' : 'Request Changes'}</button>}
                                  <button className="btn-sm" disabled={!mayArchive(l)} title={mayArchive(l) ? undefined : (isAr ? 'لا يُؤرشف قبل اكتمال الاعتماد والإرسال' : 'It stays here until it is approved and sent')} onClick={e => { e.stopPropagation(); archive(l); }}>{isAr ? 'أرشفة' : 'Archive'}</button>
                                  {!isIncoming && (l.status === 'Draft' || l.status === 'Returned for Correction') && <button className="btn-sm" onClick={e => { e.stopPropagation(); setEditId(l.id); setSub('compose'); }}>✎ {isAr ? 'تعديل' : 'Edit'}</button>}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Footer: count + rows per page + numbered pagination */}
            <div className="corr-foot">
              <span>{isAr ? 'عرض' : 'Showing'} <strong style={{ color: 'var(--text-main)' }}>{rows.length}</strong> {isAr ? 'من' : 'of'} <strong style={{ color: 'var(--text-main)' }}>{total}</strong> {isAr ? 'معاملة' : 'letters'}{total !== items.length ? ` (${isAr ? 'من إجمالي' : 'of'} ${items.length})` : ''}</span>
              <span className="oc-rows">
                {isAr ? 'صفوف' : 'Rows'}
                <select value={pageSize} aria-label="Page size" onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>
                  {[10, 25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </span>
              {pageCount > 1 && (
                <div className="corr-pg">
                  <button disabled={safePage <= 1} onClick={() => setPage(1)} aria-label="الصفحة الأولى">«</button>
                  <button disabled={safePage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} aria-label="السابقة">‹</button>
                  {pageWindow(safePage, pageCount).map((p, i) => (
                    p === -1
                      ? <span key={`gap${i}`} style={{ alignSelf: 'center', color: 'var(--text-sub)', padding: '0 2px' }}>…</span>
                      : <button key={p} className={p === safePage ? 'on' : undefined} onClick={() => setPage(p)} aria-label={`صفحة ${p}`}>{p}</button>
                  ))}
                  <button disabled={safePage >= pageCount} onClick={() => setPage(p => Math.min(pageCount, p + 1))} aria-label="التالية">›</button>
                  <button disabled={safePage >= pageCount} onClick={() => setPage(pageCount)} aria-label="الصفحة الأخيرة">»</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>;
  }

  /** Sortable RTL header cell for the correspondence register. */
  function CorrTh({ label, k, sort, onSort, style }: { label: string; k: SortKey; sort: SortState; onSort: (k: SortKey) => void; style?: React.CSSProperties }) {
    const active = sort.key === k;
    return (
      <th
        className={`sortable${active ? ' on' : ''}`}
        onClick={() => onSort(k)}
        aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
        title={`ترتيب حسب ${label}`}
        style={style}
      >
        {label}
        <span className="corr-arrow">{active ? (sort.dir === 'asc' ? '▲' : '▼') : '▲'}</span>
      </th>
    );
  }

  // ─── Templates View ───
  function TemplatesView() {
    const [name, setName] = useState('');
    const [cat, setCat] = useState('');
    const [tplSubject, setTplSubject] = useState('');
    const [body, setBody] = useState('');
    const [editTpl, setEditTpl] = useState<string | null>(null);

    const handleSaveTpl = () => {
      if (!name.trim()) return;
      if (editTpl) { setTemplates(prev => prev.map(t => t.id === editTpl ? { ...t, name, category: cat, subject: tplSubject, body } : t)); setEditTpl(null); }
      else setTemplates(prev => [{ id: uid(), name, category: cat, subject: tplSubject, body, variables: [], createdBy: currentUser?.name || '', createdAt: now() }, ...prev]);
      setName(''); setCat(''); setTplSubject(''); setBody('');
    };

    return <div style={{ display: 'flex', gap: 16 }}>
      <div style={{ flex: 1 }}>
        <div className="section-label" style={{ margin: '0 0 12px' }}> Letter Templates ({templates.length})</div>
        {templates.length === 0 ? <div className="placeholder"><div className="ph-title">No templates yet</div></div> :
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
            {templates.map(t => <div key={t.id} className="card-sm" style={{ cursor: 'pointer' }} onClick={() => { setName(t.name); setCat(t.category); setTplSubject(t.subject); setBody(t.body); setEditTpl(t.id); }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-primary)' }}>{t.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-sub)', margin: '4px 0' }}>{t.category} · {t.subject.slice(0, 50)}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>By {t.createdBy} · {t.createdAt}</div>
            </div>)}
          </div>}
      </div>
      <div className="card" style={{ width: 320, padding: 16, alignSelf: 'flex-start' }}>
        <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 10 }}>{editTpl ? ' Edit Template' : ' New Template'}</div>
        <div className="form-group"><label className="form-label">Name</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} style={{ fontSize: 12 }} /></div>
        <div className="form-group"><label className="form-label">Category</label><input className="form-input" value={cat} onChange={e => setCat(e.target.value)} style={{ fontSize: 12 }} /></div>
        <div className="form-group"><label className="form-label">Default Subject</label><input className="form-input" value={tplSubject} onChange={e => setTplSubject(e.target.value)} style={{ fontSize: 12 }} /></div>
        <div className="form-group"><label className="form-label">Body (HTML)</label><textarea className="form-input" value={body} onChange={e => setBody(e.target.value)} rows={5} style={{ fontSize: 12, fontFamily: 'monospace' }} /></div>
        <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 8 }}>Use {'{{variable}}'} placeholders for mail merge</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-primary" onClick={handleSaveTpl}>{editTpl ? 'Update' : 'Save'}</button>
          <button className="btn-cancel" onClick={() => { setName(''); setCat(''); setTplSubject(''); setBody(''); setEditTpl(null); }}>Cancel</button>
        </div>
      </div>
    </div>;
  }

  // ─── Search / Reports View ───
  function SearchView() {
    const [sq, setSq] = useState('');
    const [results, setResults] = useState<AdvancedLetter[]>([]);
    const doSearch = () => {
      const q = sq.toLowerCase();
      setResults(visibleLetters.filter(l => l.subject.toLowerCase().includes(q) || l.letterNo.toLowerCase().includes(q) || l.recipient.toLowerCase().includes(q) || l.createdByName.toLowerCase().includes(q) || (l.body || '').toLowerCase().includes(q) || (l.description || '').toLowerCase().includes(q)));
    };
    return <div>
      <div className="card" style={{ padding: 14, marginBottom: 14, display: 'flex', gap: 8, alignItems: 'center' }}>
        <input className="form-input" style={{ flex: 1, fontSize: 12 }} placeholder="Search across all letters (subject, body, ref, recipient, author)..." value={sq} onChange={e => setSq(e.target.value)} onKeyDown={e => e.key === 'Enter' && doSearch()} />
        <button className="btn-primary" onClick={doSearch}> Search</button>
      </div>
      {results.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{results.length} result{results.length !== 1 ? 's' : ''}</div>
        {results.map(l => <div key={l.id} className="card-sm" style={{ cursor: 'pointer' }} onClick={() => setViewLetter(viewLetter?.id === l.id ? null : l)}>
          <div style={{ fontSize: 12, fontWeight: 600 }}>{l.subject}</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{l.letterNo} · {l.date} · {l.direction} · {l.status}</div>
        </div>)}
      </div>}
      {results.length === 0 && sq && <div className="placeholder"><div className="ph-title">No results for "{sq}"</div></div>}
    </div>;
  }

  // ─── Manager Dashboard ───
  function ManagerDashboard() {
    const pending = pendingApprovals;
    return <div>
      <div className="card" style={{ padding: '16px 20px', marginBottom: 16, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <div data-inner-kpi style={{ flex: 1, minWidth: 140, textAlign: 'center', padding: 12, background: '#FCF4C7', borderRadius: 10 }}><div data-metric-value style={{ fontSize: 28, fontWeight: 700, color: '#914103' }}>{pending.length}</div><div data-metric-label style={{ fontSize: 12, color: '#914103' }}>Pending Approvals</div></div>
        <div data-inner-kpi style={{ flex: 1, minWidth: 140, textAlign: 'center', padding: 12, background: '#D5F9E0', borderRadius: 10 }}><div data-metric-value style={{ fontSize: 28, fontWeight: 700, color: '#005172' }}>{letters.filter(l => l.status === 'Approved' && l.approvalDate?.startsWith(today().slice(0, 10))).length}</div><div data-metric-label style={{ fontSize: 12, color: '#005172' }}>Approved Today</div></div>
        <div data-inner-kpi style={{ flex: 1, minWidth: 140, textAlign: 'center', padding: 12, background: '#FEE3DE', borderRadius: 10 }}><div data-metric-value style={{ fontSize: 28, fontWeight: 700, color: '#A32A22' }}>{letters.filter(l => l.status === 'Rejected' && l.auditTrail.some(a => a.action === 'Rejected' && a.date.startsWith(today().slice(0, 10)))).length}</div><div data-metric-label style={{ fontSize: 12, color: '#A32A22' }}>Rejected Today</div></div>
      </div>
      {pending.length === 0 ? <div className="placeholder"><div className="ph-title">No pending approvals</div><div className="ph-desc">All caught up!</div></div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {pending.map(l => <div key={l.id} className="card-sm" onClick={() => setViewLetter(viewLetter?.id === l.id ? null : l)} style={{ cursor: 'pointer', borderLeft: `4px solid ${pColor(l.priority)}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>{l.subject || 'Untitled'}</span>
              <span className={`badge ${sBadge(l.status)}`} style={{ fontSize: 12 }}>{l.status}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <span>Ref: {l.letterNo}</span>
              <span>Date: {l.date}</span>
              <span>From: {l.createdByName || l.createdBy}</span>
              <span>Dept: {l.senderDept || '-'}</span>
              <span>Submitted: {l.submittedAt || l.date}</span>
            </div>
            {l.attachments?.length > 0 && <div style={{ fontSize: 12, color: 'var(--fac-primary)', marginTop: 4 }}>📎 {l.attachments.length} file(s)</div>}
            {viewLetter?.id === l.id && <div style={{ marginTop: 8, fontSize: 12, maxHeight: 100, overflow: 'auto', padding: 8, background: 'var(--fac-surface-2)', borderRadius: 6 }}>
              <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(l.body || '') }} />
              {l.attachments?.map((a, i) => <div key={i} style={{ padding: '2px 0', fontSize: 12 }}>📎 {a.name}</div>)}
              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <button className="btn-sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={() => { signLetter(l.id); setViewLetter(null); }}>✓ Approve</button>
                <button className="btn-sm" style={{ background: 'var(--fac-danger)', color: '#fff' }} onClick={() => { setRejectLetter(l); setViewLetter(null); }}>✕ Reject</button>
                <button className="btn-sm" style={{ background: '#7A3B13', color: '#fff' }} onClick={() => { setReviseLetter(l); setViewLetter(null); }}>↩ Request Changes</button>
                <button className="btn-sm" onClick={() => printLetter(l)}>🖨 Print</button>
              </div>
            </div>}
          </div>)}
        </div>
      )}
    </div>;
  }

  // ─── Admin Dashboard ───
  function Dashboard() {
    const all = letters.filter(l => l.direction === 'Outgoing');
    const incoming = letters.filter(l => l.direction === 'Incoming');
    const todayLetters = letters.filter(l => l.date === today());
    const draft = all.filter(l => l.status === 'Draft');
    const pending = all.filter(l => l.status === 'Pending Manager Approval');
    const approved = all.filter(l => l.status === 'Approved');
    const rejected = all.filter(l => l.status === 'Rejected');
    const revised = all.filter(l => l.status === 'Returned for Correction');
    const thisMonth = letters.filter(l => l.date >= new Date().toISOString().slice(0, 7) + '-01');
    const myPending = letters.filter(l => l.status === 'Pending Manager Approval' && (!l.managerAssignedTo || l.managerAssignedTo === currentUser?.username));
    return <div>
      <div className="card" style={{ padding: '16px 20px', marginBottom: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>📊 Administration Dashboard</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 12 }}>
          {[
            { label: 'Draft Letters', count: draft.length, color: '#767266', bg: '#F5F4F0' },
            { label: 'Pending Approval', count: pending.length, color: '#914103', bg: '#FCF4C7' },
            { label: 'Approved', count: approved.length, color: '#005172', bg: '#D5F9E0' },
            { label: 'Rejected', count: rejected.length, color: '#A32A22', bg: '#FEE3DE' },
            { label: 'Revision Required', count: revised.length, color: '#2578A0', bg: '#DBF0FD' },
            { label: 'Incoming', count: incoming.length, color: '#005172', bg: '#D5EDFB' },
            { label: 'Outgoing', count: all.length, color: '#005172', bg: '#E0F2FE' },
            { label: "Today's Letters", count: todayLetters.length, color: '#1F6E43', bg: '#DDFCE6' },
            { label: 'This Month', count: thisMonth.length, color: '#A32A22', bg: '#FFE8E4' },
            { label: 'Total Letters', count: letters.length, color: '#2E2817', bg: '#E8E7E3' },
          ].map(s => <div data-inner-kpi key={s.label} style={{ textAlign: 'center', padding: '16px 8px', background: s.bg, borderRadius: 10 }}>
            <div data-metric-value style={{ fontSize: 28, fontWeight: 700, color: s.color }}>{s.count}</div>
            <div data-metric-label style={{ fontSize: 12, color: s.color, marginTop: 4 }}>{s.label}</div>
          </div>)}
        </div>
      </div>
      {myPending.length > 0 && <div className="card" style={{ padding: '14px 18px', marginBottom: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: '#914103' }}>⏳ Pending Approvals ({myPending.length})</div>
        {myPending.map(l => <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600 }}>{l.subject || 'Untitled'}</div>
            <div style={{ color: 'var(--text-sub)', marginTop: 2 }}>{l.letterNo} · {l.createdByName} · Submitted: {l.submittedAt || l.date}</div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn-sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={() => signLetter(l.id)}>✓ Sign &amp; Approve</button>
            <button className="btn-sm" style={{ background: 'var(--fac-danger)', color: '#fff' }} onClick={() => { setRejectLetter(l); }}>✕ Reject</button>
            <button className="btn-sm" style={{ background: '#7A3B13', color: '#fff' }} onClick={() => { setReviseLetter(l); }}>↩ Request Changes</button>
          </div>
        </div>)}
      </div>}
      <div className="card" style={{ padding: '14px 18px' }}>
        <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>📈 Monthly Statistics</div>
        <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Total letters this month: {thisMonth.length} · Outgoing: {thisMonth.filter(l => l.direction === 'Outgoing').length} · Incoming: {thisMonth.filter(l => l.direction === 'Incoming').length}</div>
      </div>
    </div>;
  }

  // ─── Letter History ───
  function LetterHistory() {
    const [hFilter, setHFilter] = useState({ q: '', status: '', dateFrom: '', dateTo: '' });
    const allLetters = [...letters].sort((a, b) => (b.submittedAt || b.date)?.localeCompare(a.submittedAt || a.date) || 0);
    const filtered = allLetters.filter(l => {
      if (hFilter.q && !l.subject.toLowerCase().includes(hFilter.q.toLowerCase()) && !l.letterNo.toLowerCase().includes(hFilter.q.toLowerCase()) && !l.createdByName?.toLowerCase().includes(hFilter.q.toLowerCase())) return false;
      if (hFilter.status && l.status !== hFilter.status) return false;
      if (hFilter.dateFrom && l.date < hFilter.dateFrom) return false;
      if (hFilter.dateTo && l.date > hFilter.dateTo) return false;
      return true;
    });
    return <div>
      <div className="card" style={{ padding: '12px 16px', marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 12 }}>
        <input className="form-input" style={{ flex: 1, minWidth: 160, fontSize: 12, padding: '4px 8px' }} placeholder="Search ref, subject, author..." value={hFilter.q} onChange={e => setHFilter(p => ({ ...p, q: e.target.value }))} />
        <select className="form-select" style={{ fontSize: 12, padding: '4px 8px' }} value={hFilter.status} onChange={e => setHFilter(p => ({ ...p, status: e.target.value }))}>
          <option value="">All Statuses</option>
          <option value="Draft">Draft</option>
          <option value="Pending Manager Approval">Pending Approval</option>
          <option value="Approved">Approved</option>
          <option value="Sent">Sent</option>
          <option value="Rejected">Rejected</option>
          <option value="Returned for Correction">Revision Required</option>
          <option value="Archived">Archived</option>
        </select>
        <input type="date" className="form-input" style={{ fontSize: 12, padding: '4px 8px' }} value={hFilter.dateFrom} onChange={e => setHFilter(p => ({ ...p, dateFrom: e.target.value }))} title="From date" />
        <input type="date" className="form-input" style={{ fontSize: 12, padding: '4px 8px' }} value={hFilter.dateTo} onChange={e => setHFilter(p => ({ ...p, dateTo: e.target.value }))} title="To date" />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {filtered.length === 0 ? <div className="placeholder"><div className="ph-title">No letters found</div></div> : filtered.map(l => <div key={l.id} className="card-sm" onClick={() => setViewLetter(viewLetter?.id === l.id ? null : l)} style={{ cursor: 'pointer' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
            <div><span style={{ fontWeight: 700, fontSize: 12 }}>{l.subject || 'Untitled'}</span> <span style={{ color: 'var(--text-sub)' }}>· {l.letterNo} · {l.date}</span></div>
            <span className={`badge ${sBadge(l.status)}`} style={{ fontSize: 12 }}>{l.status}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 2, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <span>Created by: {l.createdByName || l.createdBy}</span>
            {l.approvedBy && <span>Approved by: {l.approvedBy}</span>}
            {l.approvalDate && <span>Approved at: {l.approvalDate}</span>}
            <span>Recipient: {l.recipient}</span>
          </div>
          {viewLetter?.id === l.id && <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 12, maxHeight: 80, overflow: 'auto', padding: 8, background: 'var(--fac-surface-2)', borderRadius: 6, marginBottom: 8 }}>
              <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(l.body || '') }} />
            </div>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>⏱ Approval Timeline</div>
            <div style={{ maxHeight: 100, overflow: 'auto', fontSize: 12 }}>
              {(l.auditTrail || []).slice().reverse().map((a, i) => <div key={a.id || i} style={{ display: 'flex', gap: 8, padding: '2px 0', borderBottom: '1px solid var(--border)' }}>
                <span style={{ color: 'var(--fac-primary)', fontWeight: 600, minWidth: 80 }}>{a.action}</span>
                <span style={{ color: 'var(--text-sub)' }}>{a.userName}</span>
                <span style={{ color: 'var(--muted)' }}>{a.date}</span>
                <span style={{ color: '#666' }}>{a.details}</span>
              </div>)}
            </div>
          </div>}
        </div>)}
      </div>
    </div>;
  }

  // ─── Incoming Letter Registration ───
  function IncomingRegistration() {
    const [form, setForm] = useState({ sender: '', subject: '', dept: '', desc: '', priority: 'Medium' as string, assignTo: '', dueDate: '' });
    const [incList, setIncList] = useState<AdvancedLetter[]>(() => load('adv_incoming', []));
    useEffect(() => { save('adv_incoming', incList); }, [incList]);
    return <div>
      <div className="card" style={{ padding: '16px 20px', marginBottom: 14 }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>📨 Register Incoming Letter</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 12 }}>
          <div className="form-group"><label className="form-label">Sender / Organization</label><input className="form-input" value={form.sender} onChange={e => setForm(p => ({ ...p, sender: e.target.value }))} /></div>
          <div className="form-group"><label className="form-label">Subject</label><input className="form-input" value={form.subject} onChange={e => setForm(p => ({ ...p, subject: e.target.value }))} /></div>
          <div className="form-group"><label className="form-label">Department</label><select className="form-select" value={form.dept} onChange={e => setForm(p => ({ ...p, dept: e.target.value }))}><option value="">Select</option>{ORG_DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}</select></div>
          <div className="form-group"><label className="form-label">Priority</label><select className="form-select" value={form.priority} onChange={e => setForm(p => ({ ...p, priority: e.target.value }))}><option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option></select></div>
          <div className="form-group"><label className="form-label">Assign To (username)</label><input className="form-input" value={form.assignTo} onChange={e => setForm(p => ({ ...p, assignTo: e.target.value }))} /></div>
          <div className="form-group"><label className="form-label">Due Date</label><input type="date" className="form-input" value={form.dueDate} onChange={e => setForm(p => ({ ...p, dueDate: e.target.value }))} /></div>
        </div>
        <div className="form-group" style={{ marginTop: 8 }}><label className="form-label">Description</label><textarea className="form-input" rows={2} value={form.desc} onChange={e => setForm(p => ({ ...p, desc: e.target.value }))} /></div>
        <button className="btn-primary" style={{ marginTop: 10, fontSize: 12 }} onClick={() => {
          if (!form.sender || !form.subject) return;
          const l: AdvancedLetter = {
            id: `INC-${uid()}`, letterNo: '', date: today(), subject: form.subject,
            type: 'External', recipient: '', description: form.desc, priority: form.priority as any, status: 'New',
            createdBy: currentUser?.username || '', createdByName: currentUser?.name || '', attachments: [], comments: [],
            direction: 'Incoming', senderName: form.sender, senderDept: form.dept, assignTo: form.assignTo, dueDate: form.dueDate,
            body: form.desc, signatures: [], qrData: '', auditTrail: [{ id: uid(), letterId: '', action: 'Registered', user: currentUser?.username || '', userName: currentUser?.name || '', date: now(), details: `Incoming letter registered from ${form.sender}` }], tags: [], cc: [], bcc: [],
          };
          setLetters(prev => [l, ...prev]);
          if (form.assignTo) addNotification({ message: `Incoming letter "${form.subject}" assigned to you`, user: form.assignTo, read: false, date: now(), requestId: l.id, type: 'letters' });
          setForm({ sender: '', subject: '', dept: '', desc: '', priority: 'Medium', assignTo: '', dueDate: '' });
        }}>Register Incoming Letter</button>
      </div>
      <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Registered Incoming Letters</div>
      {letters.filter(l => l.direction === 'Incoming').map(l => <div key={l.id} className="card-sm" style={{ fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px' }}>
        <div><span style={{ fontWeight: 600 }}>{l.subject}</span><span style={{ color: 'var(--text-sub)', marginLeft: 8 }}>{l.letterNo} · {l.senderName} · {l.date}</span></div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span className={`badge ${sBadge(l.status)}`} style={{ fontSize: 12 }}>{l.status || 'New'}</span>
          {l.assignTo && <span style={{ fontSize: 12, color: 'var(--fac-primary)' }}>→ {l.assignTo}</span>}
        </div>
      </div>)}
    </div>;
  }

  function downloadEml(l: AdvancedLetter, toAddr: string, ccAddr: string, bccAddr: string, pdfBase64: string, subject: string, txtBody: string) {
    const boundary = '---boundary_' + Date.now() + '---';
    const emlParts = [
      `From: ${l.createdByName || ''}`,
      `To: ${toAddr || l.recipient || ''}`,
      ccAddr ? `Cc: ${ccAddr}` : '',
      bccAddr ? `Bcc: ${bccAddr}` : '',
      subject ? `Subject: ${subject}` : '',
      'MIME-Version: 1.0',
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: application/pdf; name="letter.pdf"',
      'Content-Transfer-Encoding: base64',
      'Content-Disposition: attachment; filename="letter.pdf"',
      '',
      pdfBase64.match(/.{1,76}/g)?.join('\n') || pdfBase64,
      '',
      `--${boundary}--`
    ];
    const emlContent = emlParts.filter(Boolean).join('\n');
    const blob = new Blob([emlContent], { type: 'message/rfc822' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `${l.letterNo}.eml`; a.click();
    URL.revokeObjectURL(url);
  }

  function generatePdfBase64(l: AdvancedLetter, callback: (pdfBase64: string, subject: string, txtBody: string) => void) {
    try {
      const doc = new jsPDF({ format: 'a4', unit: 'mm' });
      const px2mm = (px: number) => (px / 794) * 210;
      const gfp = (field: string, sub?: string) => { const p = fieldPos[field]; return p ? (p[sub || 'top'] || 0) : 0; };
      const stripHtml = (h: string) => h.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
      const finish = (d: any) => {
        const bodyText = stripHtml(l.body || l.description || '');
        const lines = d.splitTextToSize(bodyText, 170);
        d.setFont('Times', 'Roman'); d.setFontSize(10);
        d.text(l.letterNo, px2mm(gfp('enRef','left')), px2mm(gfp('enRef','top')), { baseline: 'top' });
        d.text(fmtDate(l.date), px2mm(gfp('enDate','left')), px2mm(gfp('enDate','top')), { baseline: 'top' });
        d.setFontSize(11);
        d.text(lines, px2mm(gfp('body','left')), px2mm(gfp('body','top')), { baseline: 'top', maxWidth: 170 });
        if (l.signatures?.length) { l.signatures.forEach((s: any, i: number) => { d.text(`${s.userName} — ${s.userRole}`, px2mm(gfp('body','left')), d.internal.pageSize.height - 30 - i * 6); }); }
        const pdfBase64 = d.output('datauristring').split(',')[1];
        callback(pdfBase64, '', '');
      };
      if (letterheadLogo) {
        const img = new Image();
        img.onload = () => { try { doc.addImage(img, 'PNG', 0, 0, 210, 297); } catch {} finish(doc); };
        img.onerror = () => finish(doc);
        img.src = letterheadLogo;
      } else { finish(doc); }
    } catch {}
  }

  function sendLetterByEmail(l: AdvancedLetter) {
    const to = l.recipient || '';
    const win = window.open('', '_blank');
    if (!win) { alert('Please allow popups for this site to open Outlook.'); return; }
    const cfg = getM365Config();
    if (cfg.enabled && cfg.clientId) {
      const acct = getSavedAccount();
      if (acct) {
        win.document.write('<div style="font-family:sans-serif;padding:40px;text-align:center"><h2>Generating PDF & creating Outlook draft...</h2><p style="color:#666">Please wait a moment.</p></div>');
        generatePdfBase64(l, (pdfBase64, subject, txtBody) => {
          createDraftWithAttachment(to, '', '', subject, txtBody, pdfBase64, `${l.letterNo}.pdf`).then(draftId => {
            win.location.href = draftId
              ? `https://outlook.cloud.microsoft/mail/deeplink/compose/draft/${draftId}`
              : `https://outlook.cloud.microsoft/mail/deeplink/compose?to=${encodeURIComponent(to)}`;
          });
        });
      } else {
        signInToMicrosoft365().then(acct => {
          if (acct) {
            generatePdfBase64(l, (pdfBase64, subject, txtBody) => {
              createDraftWithAttachment(to, '', '', subject, txtBody, pdfBase64, `${l.letterNo}.pdf`).then(draftId => {
                win.location.href = draftId
                  ? `https://outlook.cloud.microsoft/mail/deeplink/compose/draft/${draftId}`
                  : `https://outlook.cloud.microsoft/mail/deeplink/compose?to=${encodeURIComponent(to)}`;
              });
            });
          } else {
            win.location.href = `https://outlook.cloud.microsoft/mail/deeplink/compose?to=${encodeURIComponent(to)}`;
          }
        });
      }
    } else {
      setM365Setup(true);
    }
  }

  // ─── FAC Official Letter View ───
  function FACView() {
    const facLetters = letters.filter(l => (l.tags || []).includes('FAC'));
    const [facFilter, setFacFilter] = useState({ q: '', status: '' });
    const [showCal, setShowCal] = useState(false);
    const [calDate, setCalDate] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; });
    const [selDate, setSelDate] = useState('');
    const filtered = facLetters.filter(l => {
      if (facFilter.status && l.status !== facFilter.status) return false;
      if (facFilter.q && !l.subject.toLowerCase().includes(facFilter.q.toLowerCase()) && !l.letterNo.toLowerCase().includes(facFilter.q.toLowerCase())) return false;
      if (selDate) { try { const d = new Date(l.date); const sd = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; if (sd !== selDate) return false; } catch {} }
      return true;
    });
    return <div>
      <div className="card" style={{ padding: '12px 16px', marginBottom: 14, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 700, fontSize: 14 }}>📁 FAC Official Letters</span>
        <span style={{ flex: 1 }} />
        <button className="btn-sm" style={{ background: '#D97639', color: '#fff', fontWeight: 700 }} onClick={() => { setDefaultFolder('fac'); setSub('compose'); }}>+ Create FAC Letter</button>
        <input className="form-input" style={{ width: 160, fontSize: 12, padding: '4px 8px' }} placeholder=" Search FAC letters..." value={facFilter.q} onChange={e => setFacFilter(p => ({ ...p, q: e.target.value }))} />
        <select className="form-select" style={{ width: 100, fontSize: 12, padding: '4px 8px' }} value={facFilter.status} onChange={e => setFacFilter(p => ({ ...p, status: e.target.value }))}>
          <option value="">All</option><option value="Draft">Draft</option><option value="Pending Manager Approval">Pending</option><option value="Approved">Approved</option><option value="Completed">Completed</option>
        </select>
        <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{filtered.length} letters</span>
        <div style={{ position: 'relative' }}>
          <button className="btn-sm" style={{ background: selDate ? '#005172' : 'var(--bg2,#eee)', color: selDate ? '#fff' : 'var(--text-main)', fontSize: 12, padding: '2px 8px', cursor: 'pointer', border: 'none', borderRadius: 6 }} onClick={() => setShowCal(p => !p)}>📅 {selDate ? new Date(selDate).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date'}</button>
          {showCal && <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: 4, background: '#fff', border: '1px solid #ddd', borderRadius: 10, boxShadow: '0 4px 20px rgba(0,0,0,0.15)', zIndex: 100, padding: 10, width: 240 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <button className="btn-sm" style={{ fontSize: 12, padding: '1px 6px', cursor: 'pointer', border: '1px solid #ccc', background: '#f7f5f1', borderRadius: 3 }} onClick={() => { const [y,m] = calDate.split('-').map(Number); const d = new Date(y, m-2, 1); setCalDate(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`); }}>◀</button>
              <span style={{ fontSize: 12, fontWeight: 700, flex: 1, textAlign: 'center' }}>{new Date(calDate + '-01').toLocaleDateString('en', { month: 'long', year: 'numeric' })}</span>
              <button className="btn-sm" style={{ fontSize: 12, padding: '1px 6px', cursor: 'pointer', border: '1px solid #ccc', background: '#f7f5f1', borderRadius: 3 }} onClick={() => { const [y,m] = calDate.split('-').map(Number); const d = new Date(y, m, 1); setCalDate(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`); }}>▶</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 1, fontSize: 12, textAlign: 'center' }}>
              {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => <div key={d} style={{ fontWeight: 700, padding: '2px 0', color: '#999', fontSize: 12 }}>{d}</div>)}
              {(() => {
                const [cy, cm] = calDate.split('-').map(Number);
                const first = new Date(cy, cm-1, 1).getDay();
                const daysInMonth = new Date(cy, cm, 0).getDate();
                const cells = [];
                for (let i = 0; i < first; i++) cells.push(<div key={`b${i}`} />);
                for (let d = 1; d <= daysInMonth; d++) {
                  const ds = `${cy}-${String(cm).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
                  const isSel = selDate === ds;
                  cells.push(<div key={d} style={{ padding: '3px 0', borderRadius: 6, cursor: 'pointer', background: isSel ? '#005172' : 'transparent', color: isSel ? '#fff' : '#333', fontWeight: isSel ? 700 : 400 }} onClick={() => { setSelDate(isSel ? '' : ds); setShowCal(false); }}>{d}</div>);
                }
                return cells;
              })()}
            </div>
            {selDate && <div style={{ textAlign: 'center', marginTop: 4 }}><button className="btn-sm" style={{ fontSize: 12, padding: '1px 6px', background: 'none', border: '1px solid #ccc', borderRadius: 3, cursor: 'pointer' }} onClick={() => { setSelDate(''); setShowCal(false); }}>Clear</button></div>}
          </div>}
        </div>
      </div>
      {filtered.length === 0 ? <div className="placeholder"><div className="ph-title">No FAC letters yet</div><div className="ph-sub">Click "+ Create FAC Letter" to create one</div></div> :
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: 'var(--bg2, #f7f5f1)', textAlign: 'center' }}>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 30 }}>#</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 60 }}>مرفق</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center' }}>الجهة</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 90 }}>رقم المرجع</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 80 }}>التاريخ</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 70 }}>الأولوية</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 80 }}>الحالة</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 80 }}>الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((l, i) => <tr key={l.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '7px 6px', textAlign: 'center', color: 'var(--text-sub)' }}>{i + 1}</td>
              <td style={{ padding: '7px 6px', textAlign: 'center' }}>{l.attachments?.length ? <span style={{ color: 'var(--fac-primary)' }}>📎</span> : '—'}</td>
              <td style={{ padding: '7px 6px', textAlign: 'center' }}>{l.recipient || '—'}</td>
              <td style={{ padding: '7px 6px', textAlign: 'center', color: 'var(--text-sub)', fontSize: 12 }}>{l.letterNo}</td>
              <td style={{ padding: '7px 6px', textAlign: 'center', color: 'var(--text-sub)', fontSize: 12 }}>{l.date}</td>
              <td style={{ padding: '7px 6px', textAlign: 'center' }}><span className={`badge ${l.priority === 'Urgent' ? 'badge-red' : l.priority === 'High' ? 'badge-gold' : 'badge-blue'}`} style={{ fontSize: 12 }}>{l.priority}</span></td>
              <td style={{ padding: '7px 6px', textAlign: 'center' }}><span className={`badge ${sBadge(l.status)}`} style={{ fontSize: 12 }}>{l.status}</span></td>
              <td style={{ padding: '7px 6px', textAlign: 'center' }}>
                <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                  <button className="btn-sm" style={{ background: 'var(--fac-primary)', color: '#fff', fontSize: 12, padding: '2px 8px' }} onClick={() => setPrintPreviewLetter(l)}>🖨 Print</button>
                  <button className="btn-sm" style={{ background: '#126B93', color: '#fff', fontSize: 12, padding: '2px 8px' }} onClick={() => sendLetterByEmail(l)}>📧 Email</button>
                </div>
              </td>
            </tr>)}
          </tbody>
        </table>}
    </div>;
  }

  function OutgoingView() {
    const outLetters = letters.filter(l => !(l.tags || []).includes('FAC'));
    const [outFilter, setOutFilter] = useState({ q: '', status: '' });
    const [showCal, setShowCal] = useState(false);
    const [calDate, setCalDate] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; });
    const [selDate, setSelDate] = useState('');
    const filtered = outLetters.filter(l => {
      if (outFilter.status && l.status !== outFilter.status) return false;
      if (outFilter.q && !l.subject.toLowerCase().includes(outFilter.q.toLowerCase()) && !l.letterNo.toLowerCase().includes(outFilter.q.toLowerCase())) return false;
      if (selDate) { try { const d = new Date(l.date); const sd = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; if (sd !== selDate) return false; } catch {} }
      return true;
    });
    return <div>
      <div className="card" style={{ padding: '12px 16px', marginBottom: 14, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 700, fontSize: 14 }}>📨 Outgoing Letters</span>
        <span style={{ flex: 1 }} />
        <button className="btn-sm" style={{ background: '#D97639', color: '#fff', fontWeight: 700 }} onClick={() => { setDefaultFolder('outgoing_view'); setSub('compose'); }}>+ Create Outgoing Letter</button>
        <input className="form-input" style={{ width: 160, fontSize: 12, padding: '4px 8px' }} placeholder=" Search outgoing letters..." value={outFilter.q} onChange={e => setOutFilter(p => ({ ...p, q: e.target.value }))} />
        <select className="form-select" style={{ width: 100, fontSize: 12, padding: '4px 8px' }} value={outFilter.status} onChange={e => setOutFilter(p => ({ ...p, status: e.target.value }))}>
          <option value="">All</option><option value="Draft">Draft</option><option value="Pending Manager Approval">Pending</option><option value="Approved">Approved</option><option value="Completed">Completed</option>
        </select>
        <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{filtered.length} letters</span>
        <div style={{ position: 'relative' }}>
          <button className="btn-sm" style={{ background: selDate ? '#005172' : 'var(--bg2,#eee)', color: selDate ? '#fff' : 'var(--text-main)', fontSize: 12, padding: '2px 8px', cursor: 'pointer', border: 'none', borderRadius: 6 }} onClick={() => setShowCal(p => !p)}>📅 {selDate ? new Date(selDate).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date'}</button>
          {showCal && <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: 4, background: '#fff', border: '1px solid #ddd', borderRadius: 10, boxShadow: '0 4px 20px rgba(0,0,0,0.15)', zIndex: 100, padding: 10, width: 240 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <button className="btn-sm" style={{ fontSize: 12, padding: '1px 6px', cursor: 'pointer', border: '1px solid #ccc', background: '#f7f5f1', borderRadius: 3 }} onClick={() => { const [y,m] = calDate.split('-').map(Number); const d = new Date(y, m-2, 1); setCalDate(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`); }}>◀</button>
              <span style={{ fontSize: 12, fontWeight: 700, flex: 1, textAlign: 'center' }}>{new Date(calDate + '-01').toLocaleDateString('en', { month: 'long', year: 'numeric' })}</span>
              <button className="btn-sm" style={{ fontSize: 12, padding: '1px 6px', cursor: 'pointer', border: '1px solid #ccc', background: '#f7f5f1', borderRadius: 3 }} onClick={() => { const [y,m] = calDate.split('-').map(Number); const d = new Date(y, m, 1); setCalDate(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`); }}>▶</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 1, fontSize: 12, textAlign: 'center' }}>
              {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => <div key={d} style={{ fontWeight: 700, padding: '2px 0', color: '#999', fontSize: 12 }}>{d}</div>)}
              {(() => {
                const [cy, cm] = calDate.split('-').map(Number);
                const first = new Date(cy, cm-1, 1).getDay();
                const daysInMonth = new Date(cy, cm, 0).getDate();
                const cells = [];
                for (let i = 0; i < first; i++) cells.push(<div key={`b${i}`} />);
                for (let d = 1; d <= daysInMonth; d++) {
                  const ds = `${cy}-${String(cm).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
                  const isSel = selDate === ds;
                  cells.push(<div key={d} style={{ padding: '3px 0', borderRadius: 6, cursor: 'pointer', background: isSel ? '#005172' : 'transparent', color: isSel ? '#fff' : '#333', fontWeight: isSel ? 700 : 400 }} onClick={() => { setSelDate(isSel ? '' : ds); setShowCal(false); }}>{d}</div>);
                }
                return cells;
              })()}
            </div>
            {selDate && <div style={{ textAlign: 'center', marginTop: 4 }}><button className="btn-sm" style={{ fontSize: 12, padding: '1px 6px', background: 'none', border: '1px solid #ccc', borderRadius: 3, cursor: 'pointer' }} onClick={() => { setSelDate(''); setShowCal(false); }}>Clear</button></div>}
          </div>}
        </div>
      </div>
      {filtered.length === 0 ? <div className="placeholder"><div className="ph-title">لا توجد خطابات صادرة بعد</div><div className="ph-sub">انقر على "+ إنشاء خطاب صادر" لإنشاء واحد</div></div> :
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: 'var(--bg2, #f7f5f1)', textAlign: 'center' }}>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 30 }}>#</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center' }}>الموضوع</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 60 }}>مرفق</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center' }}>الجهة</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 90 }}>رقم المرجع</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 80 }}>التاريخ</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 70 }}>الأولوية</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 80 }}>الحالة</th>
              <th style={{ padding: '7px 6px', borderBottom: '2px solid var(--border)', fontWeight: 600, textAlign: 'center', width: 80 }}>الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((l, i) => <tr key={l.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '7px 6px', textAlign: 'center', color: 'var(--text-sub)' }}>{i + 1}</td>
              <td style={{ padding: '7px 6px', textAlign: 'center', fontWeight: 500 }}>{l.subject || 'Untitled'}</td>
              <td style={{ padding: '7px 6px', textAlign: 'center' }}>{l.attachments?.length ? <span style={{ color: 'var(--fac-primary)' }}>📎</span> : '—'}</td>
              <td style={{ padding: '7px 6px', textAlign: 'center' }}>{l.recipient || '—'}</td>
              <td style={{ padding: '7px 6px', textAlign: 'center', color: 'var(--text-sub)', fontSize: 12 }}>{l.letterNo}</td>
              <td style={{ padding: '7px 6px', textAlign: 'center', color: 'var(--text-sub)', fontSize: 12 }}>{l.date}</td>
              <td style={{ padding: '7px 6px', textAlign: 'center' }}><span className={`badge ${l.priority === 'Urgent' ? 'badge-red' : l.priority === 'High' ? 'badge-gold' : 'badge-blue'}`} style={{ fontSize: 12 }}>{l.priority}</span></td>
              <td style={{ padding: '7px 6px', textAlign: 'center' }}><span className={`badge ${sBadge(l.status)}`} style={{ fontSize: 12 }}>{l.status}</span></td>
              <td style={{ padding: '7px 6px', textAlign: 'center' }}>
                <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                  <button className="btn-sm" style={{ background: 'var(--fac-primary)', color: '#fff', fontSize: 12, padding: '2px 8px' }} onClick={() => setPrintPreviewLetter(l)}>🖨 Print</button>
                  <button className="btn-sm" style={{ background: '#126B93', color: '#fff', fontSize: 12, padding: '2px 8px' }} onClick={() => sendLetterByEmail(l)}>📧 Email</button>
                </div>
              </td>
            </tr>)}
          </tbody>
        </table>}
    </div>;
  }

  return <div className="ol-oc">
    {!embedded && !reviewOnly && <ModuleHeader moduleId="official-letters" />}
    {/* Sub-navigation: primary tab row + quieter link row, on one sheet */}
    <div className="oc-sheet">
      {reviewOnly ? (isMgr && <ManagerDashboard />) : <>
      {/* Head: title + subtitle left, totals + the one action right */}
      <div className="oc-hd">
        {heading && (
          <div className="oc-hd-tt">
            <h2 className="oc-hd-t">{heading.title}</h2>
            {heading.subtitle && <p className="oc-hd-s">{heading.subtitle}</p>}
          </div>
        )}
        <div className="oc-hd-a">
          {/* The counts live in the status strip below and in the filter chips;
              repeating them here was a third copy of the same numbers. */}
          {sub !== 'compose' && (
            <button className="oc-btn-pri" onClick={() => { setDefaultFolder(sub === 'fac' ? 'fac' : 'general'); setSub('compose'); }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
              {isAr ? 'إنشاء خطاب رسمي' : 'Create Official Letter'}
            </button>
          )}
        </div>
      </div>
      {/* Sub-navigation: primary tabs, then the quieter utility links, on one row */}
      <div className="oc-tabs">
        {PRIMARY_VIEWS.filter(v => v.id !== 'manager' || isMgr).map(v => (
          <button key={v.id} className={`oc-tab${sub === v.id ? ' on' : ''}`} onClick={() => setSub(v.id)}>
            <span>{v.label}</span>
            {v.id === 'incoming' && incLetters.length > 0 && <span className="oc-cnt">{incLetters.length}</span>}
            {v.id === 'manager' && pendingApprovals.length > 0 && <span className="oc-cnt">{pendingApprovals.length}</span>}
          </button>
        ))}
        <span className="oc-vsep" aria-hidden="true" />
        {SECONDARY_VIEWS.map(v => (
          <button key={v.id} className={`oc-tlink${sub === v.id ? ' on' : ''}`} onClick={() => setSub(v.id)}>
            <OcLinkIcon id={v.id} />{v.label}
          </button>
        ))}
      </div>

      {/* Content */}
      {letterError && (
        <div role="alert" className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', marginBottom: 12, borderColor: 'var(--fac-danger)', fontSize: 13 }}>
          <span><strong>{isAr ? 'لم يُحفظ التغيير: ' : 'Not saved: '}</strong>{letterErrorText(letterError, isAr)}</span>
          <button className="btn-cancel" onClick={clearLetterError}>{isAr ? 'إغلاق' : 'Close'}</button>
        </div>
      )}
      {sub === 'compose' && <ComposeView />}
      {sub === 'fac' && <LetterListView items={facLetters} facMode />}
      {sub === 'approved' && <LetterListView items={approvedLetters} />}
      {sub === 'outgoing' && <LetterListView items={advLetters} />}
      {sub === 'incoming' && <LetterListView items={incLetters} isIncoming />}
      {sub === 'manager' && isMgr && <ManagerDashboard />}
      {sub === 'dashboard' && <Dashboard />}
      {sub === 'history' && <LetterHistory />}
      {sub === 'register' && <IncomingRegistration />}
      {sub === 'templates' && <TemplatesView />}
      {sub === 'archive' && <LetterListView items={archLetters} />}
      {sub === 'search' && <SearchView />}
      </>}
    </div>

    {/* Print Preview Modal (for approved letters) */}
    {printPreviewLetter && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }} onClick={() => setPrintPreviewLetter(null)}>
      <div style={{ width: 820, maxHeight: '92vh', overflow: 'auto', background: '#fff', borderRadius: 14, boxShadow: '0 8px 40px rgba(0,0,0,0.2)' }} onClick={e => e.stopPropagation()}>
        <div style={{ position: 'sticky', top: 0, background: '#fff', padding: '12px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 10 }}>
          <span style={{ fontWeight: 700, fontSize: 12 }}> Print Preview — {printPreviewLetter.letterNo}</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', userSelect: 'none' }}>
              <input type="checkbox" checked={!showLetterhead} onChange={() => setShowLetterhead(p => !p)} style={{ margin: 0 }} />
              Hide Letterhead
            </label>
            <select className="form-select" style={{ width: 110, fontSize: 12, padding: '4px 6px' }} value={printDest} onChange={e => setPrintDest(e.target.value as any)}>
              <option value="general">Outgoing</option>
              <option value="fac">FAC Official Letter</option>
            </select>
            <button className="btn-sm" style={{ background: '#126B93', color: '#fff' }} onClick={() => { const l = printPreviewLetter; if (l) sendLetterByEmail(l); }}>📧 Email</button>
            <button className="btn-sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={() => {
              const l = printPreviewLetter;
              try {
                const doc = new jsPDF({ format: 'a4', unit: 'mm' });
                const px2mm = (px: number) => (px / 794) * 210;
                const gfp = (field: string, sub?: string) => { const p = fieldPos[field]; return p ? (p[sub || 'top'] || 0) : 0; };
                const afterAdd = () => {
                  const stripHtml = (h: string) => h.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
                  const bodyText = stripHtml(l.body || l.description || '');
                  const lines = doc.splitTextToSize(bodyText, 170);
                  doc.setFont('Times', 'Roman'); doc.setFontSize(10);
                  doc.text(l.letterNo, px2mm(gfp('enRef','left')), px2mm(gfp('enRef','top')), { baseline: 'top' });
                  doc.text(fmtDate(l.date), px2mm(gfp('enDate','left')), px2mm(gfp('enDate','top')), { baseline: 'top' });
                  doc.setFontSize(11);
                  doc.text(lines, px2mm(gfp('body','left')), px2mm(gfp('body','top')), { baseline: 'top', maxWidth: 170 });
                  if (l.signatures?.length) { l.signatures.forEach((s: any, i: number) => { doc.text(`${s.userName} — ${s.userRole}`, px2mm(gfp('body','left')), doc.internal.pageSize.height - 30 - i * 6); }); }
                  doc.save(`${l.letterNo}.pdf`);
                };
                if (letterheadLogo) { const img = new Image(); img.onload = () => { try { doc.addImage(img, 'PNG', 0, 0, 210, 297); } catch {} afterAdd(); }; img.onerror = afterAdd; img.src = letterheadLogo; } else { afterAdd(); }
              } catch {}
            }}>⬇ Download PDF</button>
            <button className="btn-sm" style={{ background: '#126B93', color: '#fff' }} disabled={letterStage(printPreviewLetter) !== 'ready'} title={letterStage(printPreviewLetter) === 'ready' ? undefined : (isAr ? 'يُرسل الخطاب ويُؤرشف بعد اعتماده وتوقيعه' : 'A letter is sent and archived after it is approved and signed. Use Download PDF for a copy.')} onClick={() => {
              const l = printPreviewLetter;
              printLetter(l);
              setTimeout(() => {
                setLetters(prev => prev.map(x => x.id === l.id ? { ...x, status: printDest === 'fac' ? 'Completed' : 'Sent', sentDate: today(), archivedAt: now(), tags: (x.tags || []).includes('FAC') ? x.tags : [...(x.tags || []), 'FAC'] } : x));
                addAudit(l.id, 'Printed & Archived', `Letter printed, sent to ${printDest === 'fac' ? 'FAC Official Letter' : 'Outgoing'}, and archived`);
                addNotification({ message: `Letter "${l.subject || 'Untitled'}" (${l.letterNo}) printed and archived`, user: l.createdBy, read: false, date: now(), requestId: l.id, type: 'letters' });
                setPrintPreviewLetter(null);
              }, 300);
            }}> Print & Archive</button>
            <button className="btn-cancel" onClick={() => setPrintPreviewLetter(null)}>✕</button>
          </div>
        </div>
        <div style={{ padding: '40px 48px', fontFamily: "'Times New Roman',serif", fontSize: 12, lineHeight: 1.6, color: '#222' }}>
          {letterheadLogo ? (
            <div style={{ position: 'relative', minHeight: showLetterhead ? 'auto' : '900px' }}>
              {showLetterhead && <img src={letterheadLogo} style={{ width: `${Math.round(lhScale * 100)}%`, display: 'block', margin: '0 auto', pointerEvents: 'none' }} alt="Letterhead" />}
              {(() => {
                const ll = printPreviewLetter;
                const isAr = !!ll.arRef || !!ll.arDate;
                const fp2 = fieldPos;
                return isAr ? (
                  <>
                    <div style={{ position: 'absolute', top: fp2.arRef.top, right: fp2.arRef.right, fontSize: 14, fontWeight: 700, color: '#333', fontFamily: 'monospace', direction: 'rtl' }}>{ll.arRef || ll.letterNo}</div>
                    <div style={{ position: 'absolute', top: fp2.arDate.top, right: fp2.arDate.right, fontSize: 14, fontWeight: 700, color: '#333', fontFamily: 'monospace', direction: 'rtl' }}>{fmtDateAr(ll.arDate || ll.date)}</div>
                  </>
                ) : (
                  <>
                    <div style={{ position: 'absolute', top: fp2.enRef.top, left: fp2.enRef.left, fontSize: 14, fontWeight: 700, color: '#333', fontFamily: 'monospace' }}>{ll.letterNo}</div>
                    <div style={{ position: 'absolute', top: fp2.enDate.top, left: fp2.enDate.left, fontSize: 14, fontWeight: 700, color: '#333', fontFamily: 'monospace' }}><strong>{fmtDate(ll.date)}</strong></div>
                  </>
                );
              })()}
              <div style={{ position: 'absolute', top: fieldPos.body.top, left: fieldPos.body.left, width: fieldPos.body.width || undefined, right: !fieldPos.body.width ? (fieldPos.body.right || 30) : undefined, height: fieldPos.body.height || undefined, bottom: !fieldPos.body.height ? 28 : undefined, overflow: 'auto', fontSize: 12, lineHeight: 1.6, direction: 'ltr', textAlign: 'left', fontFamily: "'Times New Roman',serif" }}>
                <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(printPreviewLetter.body) }} />
                {printPreviewLetter.signatures?.length > 0 && <div style={{ marginTop: 16 }}>{printPreviewLetter.signatures.filter(s => s.dataUrl).map(s => <div key={s.id} style={{ display: 'inline-block', textAlign: 'center', marginRight: 20 }}><img src={s.dataUrl} style={{ height: 40 }} alt="" /><div style={{ fontSize: 12, color: '#888' }}>{s.userName}<br/>{s.userRole}</div></div>)}</div>}
              </div>
            </div>
          ) : (
            <div style={{ padding: 60, textAlign: 'center', color: '#aaa', fontSize: 12 }}>Letterhead template not loaded</div>
          )}
        </div>
      </div>
    </div>}

    {/* Reject Modal */}
    {rejectLetter && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }} onClick={() => setRejectLetter(null)}>
      <div className="card" style={{ padding: 20, width: 400 }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12, color: 'var(--fac-danger)' }}>✕ Reject Letter</div>
        <div style={{ fontSize: 12, marginBottom: 8 }}>Letter: <strong>{rejectLetter.subject || 'Untitled'}</strong> ({rejectLetter.letterNo})</div>
        <div className="form-group"><label className="form-label">Rejection Reason <span style={{ color: 'var(--fac-danger)' }}>*</span></label>
          <textarea className="form-input" rows={3} value={rejectComment} onChange={e => setRejectComment(e.target.value)} placeholder="Mandatory: explain why this letter is rejected..." style={{ fontSize: 12 }} />
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
          <button className="btn-cancel" onClick={() => setRejectLetter(null)}>Cancel</button>
          <button className="btn-primary" style={{ background: 'var(--fac-danger)', borderColor: 'var(--fac-danger)' }} disabled={!rejectComment.trim()} onClick={() => {
            if (!letters.some(letter => letter.id === rejectLetter.id && canReview(letter))) return;
            setLetters(prev => prev.map(x => x.id === rejectLetter.id ? { ...x, status: 'Rejected', rejectionReason: rejectComment.trim() } : x));
            addAudit(rejectLetter.id, 'Rejected', `Letter rejected by ${currentUser?.name}. Reason: ${rejectComment.trim()}`);
            addNotification({ message: `Letter "${rejectLetter.subject || 'Untitled'}" (${rejectLetter.letterNo}) was rejected. Reason: ${rejectComment.trim()}`, user: rejectLetter.createdBy, read: false, date: now(), requestId: rejectLetter.id, type: 'letters' });
            // Update linked request
            const linkedReq = ctx.requests?.find((r: any) => r.notes === `LINKED_LETTER:${rejectLetter.id}`);
            if (linkedReq) updateRequest(linkedReq.id, { status: 'Rejected', managerApproval: 'Rejected', resolvedDate: now() } as any);
            setRejectLetter(null); setRejectComment('');
          }}>Confirm Reject</button>
        </div>
      </div>
    </div>}

    {/* Revision Request Modal */}
    {reviseLetter && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }} onClick={() => setReviseLetter(null)}>
      <div className="card" style={{ padding: 20, width: 400 }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12, color: '#2578A0' }}>↩ Request Changes</div>
        <div style={{ fontSize: 12, marginBottom: 8 }}>Letter: <strong>{reviseLetter.subject || 'Untitled'}</strong> ({reviseLetter.letterNo})</div>
        <div className="form-group"><label className="form-label">Revision Comments <span style={{ color: 'var(--fac-danger)' }}>*</span></label>
          <textarea className="form-input" rows={3} value={reviseComment} onChange={e => setReviseComment(e.target.value)} placeholder="Describe what changes are needed..." style={{ fontSize: 12 }} />
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
          <button className="btn-cancel" onClick={() => setReviseLetter(null)}>Cancel</button>
          <button className="btn-primary" style={{ background: '#2578A0', borderColor: '#2578A0' }} disabled={!reviseComment.trim()} onClick={() => {
            if (!letters.some(letter => letter.id === reviseLetter.id && canReview(letter))) return;
            setLetters(prev => prev.map(x => x.id === reviseLetter.id ? { ...x, status: 'Returned for Correction', revisionComment: reviseComment.trim(), requestedBy: currentUser?.name } : x));
            addAudit(reviseLetter.id, 'Returned for Correction', `Changes requested by ${currentUser?.name}: ${reviseComment.trim()}`);
            addNotification({ message: `Letter "${reviseLetter.subject || 'Untitled'}" (${reviseLetter.letterNo}) needs changes. Comment: ${reviseComment.trim()}`, user: reviseLetter.createdBy, read: false, date: now(), requestId: reviseLetter.id, type: 'letters' });
            const linkedReq = ctx.requests?.find(request => request.notes === 'LINKED_LETTER:' + reviseLetter.id);
            if (linkedReq) updateRequest(linkedReq.id, { status: 'Returned for Correction' });
            setReviseLetter(null); setReviseComment('');
          }}>Send Request</button>
        </div>
      </div>
    </div>}
    {m365Setup && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10000 }} onClick={() => setM365Setup(false)}>
      <div className="card" style={{ padding: 24, maxWidth: 520, width: '90%' }} onClick={e => e.stopPropagation()}>
        <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>Microsoft 365 Setup</h3>
        <p style={{ fontSize: 12, color: '#666', margin: '0 0 16px', lineHeight: 1.4 }}>
          To attach the PDF letterhead automatically in Outlook Web, enter your Azure AD app details below.
          <br/>Need help? Go to <strong>Azure Portal → App Registrations → New Registration</strong> — use <code style={{ background: '#f2f0ec', padding: '1px 4px', borderRadius: 3 }}>http://localhost:3000</code> as Redirect URI, grant <strong>Mail.ReadWrite</strong> (delegated), then copy the Client ID.
        </p>
        <SetupM365Form onDone={() => { setM365Setup(false); }} />
      </div>
    </div>}
  </div>;
}

function SetupM365Form({ onDone }: { onDone: () => void }) {
  const [cfg, setCfg] = useState(() => getM365Config());
  const [signing, setSigning] = useState(false);
  const [err, setErr] = useState('');
  return <div>
    <div style={{ marginBottom: 12 }}>
      <label style={{ display: 'block', fontSize: 12, marginBottom: 4, fontWeight: 600 }}>Client ID</label>
      <input style={{ width: '100%', padding: '7px 10px', border: '1px solid #ddd', borderRadius: 6, fontSize: 14, fontFamily: 'monospace' }} value={cfg.clientId} onChange={e => setCfg(p => ({ ...p, clientId: e.target.value }))} placeholder="00000000-0000-0000-0000-000000000000" />
    </div>
    <div style={{ marginBottom: 12 }}>
      <label style={{ display: 'block', fontSize: 12, marginBottom: 4, fontWeight: 600 }}>Tenant ID <span style={{ fontWeight: 400, color: '#999' }}>(or 'common')</span></label>
      <input style={{ width: '100%', padding: '7px 10px', border: '1px solid #ddd', borderRadius: 6, fontSize: 14, fontFamily: 'monospace' }} value={cfg.tenantId} onChange={e => setCfg(p => ({ ...p, tenantId: e.target.value }))} placeholder="common" />
    </div>
    <div style={{ marginBottom: 16 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
        <input type="checkbox" checked={cfg.enabled} onChange={e => setCfg(p => ({ ...p, enabled: e.target.checked }))} />
        Enable Microsoft 365 Integration
      </label>
    </div>
    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
      {cfg.enabled && cfg.clientId && !getSavedAccount() && (
        <button style={{ fontSize: 12, color: '#126B93', border: '1px solid #126B93', background: 'none', padding: '6px 14px', borderRadius: 6, cursor: 'pointer' }} onClick={async () => { setSigning(true); setErr(''); const a = await signInToMicrosoft365(); if (!a) setErr('Sign in failed. Check your Client ID and try again.'); setSigning(false); }}>
          {signing ? 'Signing in...' : 'Sign in with Microsoft'}
        </button>
      )}
      <button className="btn-cancel" onClick={onDone}>Cancel</button>
      <button className="btn-primary" style={{ background: '#126B93', borderColor: '#126B93' }} onClick={() => { saveM365Config({ ...cfg, enabled: true }); onDone(); }}>Save & Continue</button>
    </div>
    {err && <div style={{ marginTop: 12, fontSize: 12, color: 'var(--fac-danger)' }}>{err}</div>}
  </div>;
}
