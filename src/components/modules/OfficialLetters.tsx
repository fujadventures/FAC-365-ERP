'use client';
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import { INITIAL_LETTERS, generateLetterNo, ORG_DEPARTMENTS } from '@/data/administration';
import type { AdvancedLetter, LetterTemplate, DigitalSignature, LetterAuditEntry, AdminAttachment } from '@/types';

const LS = { LETTERS: 'adv_letters', TEMPLATES: 'adv_templates', SEQ: 'adv_letter_seq', SIGS: 'adv_sigs' };
const load = <T,>(k: string, fb: T): T => { if (typeof window === 'undefined') return fb; try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : fb; } catch { return fb; } };
const save = (k: string, d: any) => { try { localStorage.setItem(k, JSON.stringify(d)); } catch {} };
const today = () => new Date().toISOString().slice(0, 10);
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const pColor = (p: string) => ({ Low: '#6B7280', Medium: '#6E6A28', High: '#EA580C', Urgent: '#B83030' }[p] || '#888');
const sBadge = (s: string) => ({ Draft: 'badge-gray', 'Pending Manager Approval': 'badge-gold', Approved: 'badge-green', Sent: 'badge-blue', Archived: 'badge-gray', Rejected: 'badge-red', 'Returned for Correction': 'badge-gold', Resubmitted: 'badge-blue' }[s] || 'badge-gray');

type SubView = 'compose' | 'outgoing' | 'incoming' | 'templates' | 'archive' | 'search';

const SUB_VIEWS: { id: SubView; label: string; icon: string }[] = [
  { id: 'compose', label: 'Compose', icon: '' },
  { id: 'outgoing', label: 'Outgoing', icon: '' },
  { id: 'incoming', label: 'Incoming', icon: '' },
  { id: 'templates', label: 'Templates', icon: '' },
  { id: 'archive', label: 'Archive', icon: '' },
  { id: 'search', label: 'Search', icon: '' },
];

const LETTERHEAD = {
  orgEn: 'FUJAIRAH ADVENTURES CENTRE',
  orgAr: 'مركز الفجيرة للمغامرات',
  dept: 'Administration Department',
  address: 'P.O. Box 4567, Fujairah, UAE',
  phone: '+971 9 222 1234',
  email: 'admin@fujairahadventures.ae',
  logo: '',
};

export default function OfficialLetters() {
  const ctx = useERP();
  const { currentUser, uploadFile, sharedFiles } = ctx;
  const [sub, setSub] = useState<SubView>('compose');
  const [letters, setLetters] = useState<AdvancedLetter[]>(() => load(LS.LETTERS, INITIAL_LETTERS.map(l => ({ ...l, body: '', signatures: [], qrData: '', auditTrail: [], tags: [], cc: [], bcc: [] }))));
  const [templates, setTemplates] = useState<LetterTemplate[]>(() => load(LS.TEMPLATES, [
    { id: 'TMPL-00', name: ' Official Letter (Default)', category: 'General', subject: 'Official Letter — {{subjectLine}}', body: `<p><strong>Ref:</strong> {{letterNo}}</p><p><strong>Date:</strong> {{date}}</p><p>Dear {{recipient}},</p><p>{{bodyText}}</p><p>Sincerely,</p><p>{{authorName}}<br/>{{authorTitle}}</p>`, variables: ['subjectLine', 'letterNo', 'date', 'recipient', 'bodyText', 'authorName', 'authorTitle'], createdBy: 'System', createdAt: '2026-06-01' },
    { id: 'TMPL-01', name: 'Leave Approval Request', category: 'HR', subject: 'Annual Leave Approval Request', body: '<p>Dear {{recipient}},</p><p>I am writing to request annual leave approval for the period {{startDate}} to {{endDate}}.</p><p>Thank you for your consideration.</p>', variables: ['recipient', 'startDate', 'endDate'], createdBy: 'System', createdAt: '2026-06-01' },
    { id: 'TMPL-02', name: 'Procurement Request', category: 'Finance', subject: 'Office Equipment Procurement Request', body: '<p>Dear {{recipient}},</p><p>We request approval for procurement of the following items:</p><ul><li>{{item1}}</li><li>{{item2}}</li></ul><p>Total estimated cost: {{amount}} AED.</p>', variables: ['recipient', 'item1', 'item2', 'amount'], createdBy: 'System', createdAt: '2026-06-01' },
    { id: 'TMPL-03', name: 'Partnership Letter', category: 'External', subject: 'Partnership Agreement — {{partner}}', body: '<p>Dear {{recipient}},</p><p>We are pleased to propose a partnership agreement for {{purpose}}.</p><p>We look forward to your positive response.</p>', variables: ['recipient', 'partner', 'purpose'], createdBy: 'System', createdAt: '2026-06-01' },
    { id: 'TMPL-04', name: 'Meeting Minutes', category: 'Meetings', subject: 'Meeting Minutes — {{meetingTitle}}', body: '<p><strong>Meeting:</strong> {{meetingTitle}}</p><p><strong>Date:</strong> {{date}}</p><p><strong>Attendees:</strong> {{attendees}}</p><ol><li>{{agendaItem1}}</li><li>{{agendaItem2}}</li></ol><p><strong>Action Items:</strong></p><ul><li>{{action1}}</li></ul>', variables: ['meetingTitle', 'date', 'attendees', 'agendaItem1', 'agendaItem2', 'action1'], createdBy: 'System', createdAt: '2026-06-01' },
  ]));
  const [seq, setSeq] = useState(() => load(LS.SEQ, 100));
  const [editId, setEditId] = useState<string | null>(null);
  const [viewLetter, setViewLetter] = useState<AdvancedLetter | null>(null);
  const [filter, setFilter] = useState({ status: '', priority: '', q: '', dateFrom: '', dateTo: '' });
  const [letterheadLogo, setLetterheadLogo] = useState<string>(() => { try { localStorage.removeItem('adv_letterhead_logo'); return ''; } catch { return ''; } });
  const editorRef = useRef<HTMLDivElement>(null);

  const handleLogoUpload = () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = (e: any) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { const d = reader.result as string; setLetterheadLogo(d); try { localStorage.setItem('adv_letterhead_logo', d); } catch {} };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  useEffect(() => { save(LS.LETTERS, letters); }, [letters]);
  useEffect(() => { save(LS.TEMPLATES, templates); }, [templates]);
  useEffect(() => { save(LS.SEQ, seq); }, [seq]);

  const advLetters = letters.filter(l => l.direction === 'Outgoing' && !l.archivedAt);
  const incLetters = letters.filter(l => l.direction === 'Incoming' && !l.archivedAt);
  const archLetters = letters.filter(l => l.archivedAt);
  const pendingApprovals = letters.filter(l => l.status === 'Pending Manager Approval');
  const isMgr = currentUser?.role === 'manager' || currentUser?.role === 'admin' || currentUser?.role === 'Super Admin';

  const nextSeq = () => { const n = seq + 1; setSeq(n); return n; };

  const addAudit = (letterId: string, action: string, details: string) => {
    setLetters(prev => prev.map(l => l.id === letterId ? { ...l, auditTrail: [{ id: uid(), letterId, action, user: currentUser?.username || '', userName: currentUser?.name || '', date: now(), details }, ...(l.auditTrail || [])] } : l));
  };

  const saveLetter = (l: AdvancedLetter) => {
    if (editId) {
      setLetters(prev => prev.map(x => x.id === editId ? l : x));
      addAudit(editId, 'Updated', `Letter "${l.subject}" updated`);
    } else {
      setLetters(prev => [{ ...l, id: `ADV-${uid()}` }, ...prev]);
      addAudit(l.id, 'Created', `Letter "${l.subject}" created`);
    }
    setEditId(null);
  };

  // ─── Rich text editor formatting ───
  const execCmd = (cmd: string, val?: string) => { document.execCommand(cmd, false, val); editorRef.current?.focus(); };
  const insertHR = () => { execCmd('insertHorizontalRule'); };
  const insertTable = () => {
    const rows = prompt('Rows:', '3'); const cols = prompt('Columns:', '3');
    if (!rows || !cols) return;
    let t = '<table border="1" cellpadding="4" style="width:100%;border-collapse:collapse">';
    for (let r = 0; r < +rows; r++) { t += '<tr>'; for (let c = 0; c < +cols; c++) t += `<td style="border:1px solid #ccc;padding:4px">&nbsp;</td>`; t += '</tr>'; }
    t += '</table><br>';
    document.execCommand('insertHTML', false, t);
  };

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
    const sigHtml = l.signatures?.filter(s => s.dataUrl).map(s => `<div style="display:inline-block;text-align:center;margin:10px"><img src="${s.dataUrl}" style="height:50px;display:block;margin:0 auto" alt="Sig"/><div style="font-size:11px;color:#666">${s.userName}<br/>${s.userRole}</div></div>`).join('') || '';
    const win = window.open('', '_blank');
    if (!win) return;
    const lhHtml = letterheadLogo
      ? `<div style="text-align:center"><img src="${letterheadLogo}" style="width:100%;display:block"/></div>`
      : `<div class="lh" style="text-align:center;border-bottom:2px solid #005172;padding-bottom:16px;margin-bottom:8px"><div style="font-size:42px;margin-bottom:8px"></div><h1 style="font-size:20pt;color:#005172;margin:0;letter-spacing:2px">${LETTERHEAD.orgEn}</h1><h2 style="font-size:14pt;color:#A85622;margin:4px 0;font-weight:400">${LETTERHEAD.orgAr}</h2><div style="font-size:11pt;color:#4B471A;margin-top:6px">${LETTERHEAD.dept}</div><div style="font-size:9pt;color:#888;margin-top:6px">${LETTERHEAD.address} · ${LETTERHEAD.phone} · ${LETTERHEAD.email}</div></div>`;
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${l.letterNo}</title>
    <style>
      @page { size: A4; margin: 20mm 15mm; }
      body { font-family: 'Times New Roman', serif; font-size: 12pt; color: #222; line-height: 1.6; margin: 0; padding: 40px; }
      .refdate { font-size: 11pt; font-weight: 700; color: #333; font-family: monospace; text-align: right; margin-bottom: 16px; }
      .qr-section { text-align: right; margin-bottom: 10px; }
      .qr-section img { width: 80px; height: 80px; }
      .subject-line { font-size: 13pt; font-weight: 700; margin-bottom: 15px; color: #005172; }
      .body-text { margin-bottom: 20px; }
      .body-text table { width: 100%; border-collapse: collapse; margin: 10px 0; }
      .body-text td, .body-text th { border: 1px solid #ccc; padding: 6px; font-size: 11pt; }
      .sig-section { margin-top: 30px; padding-top: 15px; border-top: 1px solid #ddd; }
      .footer { margin-top: 30px; font-size: 9pt; color: #aaa; text-align: center; border-top: 1px solid #ddd; padding-top: 12px; }
    </style></head><body>
    ${lhHtml}
    <div class="refdate"><div>Date: ${l.date}</div><div style="margin-top:2px">Ref: ${l.letterNo}</div></div>
    <div class="qr-section"><img src="${qrDataUrl}" alt="QR"/></div>
    <div style="margin-bottom:8px"><strong>To:</strong> ${l.recipient}</div>
    <div class="subject-line">Subject: ${l.subject}</div>
    <div class="body-text">${l.body || l.description || ''}</div>
    ${l.cc?.length ? `<div style="margin:10px 0;font-size:10pt;color:#888"><strong>CC:</strong> ${l.cc.join(', ')}</div>` : ''}
    ${sigHtml ? `<div class="sig-section"><strong>Signatures:</strong><div style="margin-top:8px">${sigHtml}</div></div>` : ''}
    <div class="footer">${LETTERHEAD.orgEn} · Official Letter · ${l.letterNo} · Page 1 of 1</div>
    </body></html>`);
    win.document.close();
    setTimeout(() => { win.print(); }, 500);
  };

  // ─── Sign letter ───
  const signLetter = (letterId: string) => {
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
    setLetters(prev => prev.map(l => l.id === letterId ? { ...l, signatures: [...(l.signatures || []), sig], status: l.status === 'Pending Manager Approval' ? 'Approved' : l.status } : l));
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
    const [subject, setSubject] = useState('');
    const [recipient, setRecipient] = useState('');
    const [type, setType] = useState<'Internal' | 'External'>('Internal');
    const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');
    const [desc, setDesc] = useState('');
    const [cc, setCc] = useState('');
    const [attachments, setAttachments] = useState<AdminAttachment[]>([]);
    const [selTemplate, setSelTemplate] = useState('');
    const [templateName, setTemplateName] = useState('');
    const [showSaveTmpl, setShowSaveTmpl] = useState(false);
    const [previewLetter, setPreviewLetter] = useState<AdvancedLetter | null>(null);
    const [letterDate, setLetterDate] = useState(today());
    const [letterNo, setLetterNo] = useState(`FAC/LTR/${new Date().getFullYear()}/${String(seq + 1).padStart(3, '0')}`);

    // Auto-load first template on mount
    const initLoaded = useRef(false);
    useEffect(() => {
      if (initLoaded.current || templates.length === 0) return;
      initLoaded.current = true;
      const first = templates[0];
      setSubject(first.subject);
      if (editorRef.current) {
        let body = first.body;
        body = body.replace(/\{\{letterNo\}\}/g, letterNo);
        body = body.replace(/\{\{date\}\}/g, letterDate);
        body = body.replace(/\{\{recipient\}\}/g, '');
        body = body.replace(/\{\{bodyText\}\}/g, '');
        body = body.replace(/\{\{subjectLine\}\}/g, first.subject);
        body = body.replace(/\{\{authorName\}\}/g, currentUser?.name || '');
        body = body.replace(/\{\{authorTitle\}\}/g, currentUser?.role || '');
        editorRef.current.innerHTML = body;
      }
    }, []);

    useEffect(() => {
      if (selTemplate && initLoaded.current) {
        const t = templates.find(t => t.id === selTemplate);
        if (t) { setSubject(t.subject); if (editorRef.current) editorRef.current.innerHTML = t.body; }
      }
    }, [selTemplate]);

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
      if (!subject.trim() || !recipient.trim()) return;
      const finalNo = letterNo || `FAC/LTR/${new Date().getFullYear()}/${String(seq + 1).padStart(3, '0')}`;
      const l: AdvancedLetter = {
        id: uid(), letterNo: finalNo, date: letterDate, subject, type, recipient, description: desc || subject,
        priority, status: status as any, createdBy: currentUser?.username || '', createdByName: currentUser?.name || '',
        attachments, comments: [], direction: 'Outgoing', body: editorRef.current?.innerHTML || desc || '',
        signatures: [], qrData: '', auditTrail: [], tags: [], cc: cc ? cc.split(',').map(s => s.trim()) : [], bcc: [],
      };
      const qr = generateQR(l);
      l.qrData = qr;
      const n = nextSeq();
      setLetters(prev => [{ ...l, id: `ADV-${uid()}` }, ...prev]);
      addAudit(l.id, status === 'Draft' ? 'Draft Saved' : 'Submitted', `Letter "${subject}" ${status === 'Draft' ? 'saved as draft' : 'submitted for approval'}`);
      setSubject(''); setRecipient(''); setDesc(''); setCc(''); setAttachments([]); setSelTemplate('');
      setLetterDate(today());
      setLetterNo(`FAC/LTR/${new Date().getFullYear()}/${String(n + 1).padStart(3, '0')}`);
      initLoaded.current = false;
      if (editorRef.current) editorRef.current.innerHTML = '';
    };

    const getBodyHtml = () => editorRef.current?.innerHTML || '';
    const handleEmail = () => {
      const subj = encodeURIComponent(subject);
      const txt = (getBodyHtml() || '').replace(/<[^>]*>/g, '');
      window.open(`mailto:${recipient}?subject=${subj}&body=${encodeURIComponent(txt)}`, '_blank');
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
        id: uid(), letterNo, date: letterDate, subject, type, recipient, description: desc || subject,
        priority, status: 'Pending Manager Approval', createdBy: currentUser?.username || '', createdByName: currentUser?.name || '',
        attachments, comments: [], direction: 'Outgoing', body: currentBody || desc || '',
        signatures: [sig], qrData: '', auditTrail: [], tags: [], cc: cc ? cc.split(',').map(s => s.trim()) : [], bcc: [],
      };
      setPreviewLetter(l);
    };
    return <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      {/* ─── Meta fields card ─── */}
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#005172' }}> Official Letter Editor</span>
          <select className="form-select" style={{ width: 180, padding: '4px 8px', fontSize: 10 }} value={selTemplate} onChange={e => setSelTemplate(e.target.value)}>
            <option value="">Load Template...</option>
            {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button className="btn-sm" onClick={() => setShowSaveTmpl(true)}> Save Template</button>
          <button className="btn-sm" style={{ marginLeft: 'auto' }} onClick={handleMailMerge}>📊 Mail Merge</button>
        </div>
        <div className="form-row">
          <div className="form-group" style={{ flex: 1 }}><label className="form-label"> Letter No.</label><input className="form-input" value={letterNo} onChange={e => setLetterNo(e.target.value)} style={{ fontSize: 12, fontFamily: 'monospace' }} /></div>
          <div className="form-group" style={{ flex: 1 }}><label className="form-label"> Date</label><input type="date" className="form-input" value={letterDate} onChange={e => setLetterDate(e.target.value)} style={{ fontSize: 12 }} /></div>
        </div>
        <div className="form-row">
          <div className="form-group" style={{ flex: 2 }}><label className="form-label">Subject *</label><input className="form-input" value={subject} onChange={e => setSubject(e.target.value)} placeholder="Letter subject" style={{ fontSize: 12 }} /></div>
          <div className="form-group" style={{ flex: 1 }}><label className="form-label">Recipient *</label><input className="form-input" value={recipient} onChange={e => setRecipient(e.target.value)} placeholder="To" style={{ fontSize: 12 }} /></div>
        </div>
        <div className="form-row">
          <div className="form-group"><label className="form-label">Type</label><select className="form-select" value={type} onChange={e => setType(e.target.value as any)} style={{ fontSize: 12 }}><option value="Internal">Internal</option><option value="External">External</option></select></div>
          <div className="form-group"><label className="form-label">Priority</label><select className="form-select" value={priority} onChange={e => setPriority(e.target.value as any)} style={{ fontSize: 12 }}><option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option></select></div>
          <div className="form-group"><label className="form-label">CC</label><input className="form-input" value={cc} onChange={e => setCc(e.target.value)} placeholder="Comma separated" style={{ fontSize: 12 }} /></div>
        </div>
      </div>

      {/* ─── Formatting toolbar ─── */}
      <div className="card" style={{ padding: '6px 12px', marginBottom: 0, display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }}>
        <button className="btn-sm" style={{ fontSize: 11 }} onClick={() => execCmd('bold')} title="Bold"><strong>B</strong></button>
        <button className="btn-sm" style={{ fontSize: 11 }} onClick={() => execCmd('italic')} title="Italic"><em>I</em></button>
        <button className="btn-sm" style={{ fontSize: 11 }} onClick={() => execCmd('underline')} title="Underline"><u>U</u></button>
        <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        <button className="btn-sm" style={{ fontSize: 10 }} onClick={() => execCmd('justifyLeft')} title="Align Left">≡◁</button>
        <button className="btn-sm" style={{ fontSize: 10 }} onClick={() => execCmd('justifyCenter')} title="Center">≡≡</button>
        <button className="btn-sm" style={{ fontSize: 10 }} onClick={() => execCmd('justifyRight')} title="Align Right">▷≡</button>
        <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        <button className="btn-sm" style={{ fontSize: 11 }} onClick={() => execCmd('insertOrderedList')}>1.</button>
        <button className="btn-sm" style={{ fontSize: 11 }} onClick={() => execCmd('insertUnorderedList')}>•</button>
        <button className="btn-sm" style={{ fontSize: 11 }} onClick={insertTable}>⊞</button>
        <button className="btn-sm" style={{ fontSize: 11 }} onClick={insertHR}>—</button>
        <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
        <select className="form-select" style={{ width: 90, padding: '2px 4px', fontSize: 10 }} onChange={e => execCmd('fontSize', e.target.value)}>
          <option value="">Size</option>
          <option value="3">Normal</option><option value="4">Large</option><option value="5">X-Large</option><option value="1">Small</option>
        </select>
        <input type="color" style={{ width: 24, height: 22, padding: 0, border: 'none', cursor: 'pointer' }} onChange={e => execCmd('foreColor', e.target.value)} title="Text color" />
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 9, color: 'var(--text-sub)' }}> A4 · WYSIWYG · Letterhead background</span>
      </div>

      {/* ─── A4 Paper — letterhead as fixed background, content overlaid ─── */}
      <div style={{
        background: '#fff', boxShadow: '0 4px 24px rgba(0,0,0,0.12)', marginBottom: 14,
        width: '100%', maxWidth: 794, margin: '0 auto 14px',
      }}>
        {letterheadLogo ? (
          /* Letterhead image as full-width background cover */
          <div style={{
            backgroundImage: `url(${letterheadLogo})`,
            backgroundSize: '100% auto',
            backgroundRepeat: 'no-repeat',
            backgroundPosition: 'top center',
            backgroundOrigin: 'content-box',
            position: 'relative',
          }}>
            {/* Ref/Date bar — bold 11px, date then ref below */}
            <div style={{ position: 'absolute', top: 140, left: 40, fontSize: 11, fontWeight: 700, color: '#333', fontFamily: 'monospace' }}>
              <div>Date: {letterDate}</div>
              <div style={{ marginTop: 2 }}>Ref: {letterNo}</div>
            </div>
            {/* Editable body on the letterhead paper */}
            <div ref={editorRef} contentEditable suppressContentEditableWarning
              style={{ minHeight: 500, padding: '190px 40px 28px', fontSize: 12, lineHeight: 1.8, color: '#222', outline: 'none', fontFamily: "'Times New Roman',serif", background: 'transparent' }}
              onInput={() => setDesc(editorRef.current?.innerText || '')} />
          </div>
        ) : (
          /* Fallback text-based letterhead */
          <div>
            <div style={{ padding: '36px 40px 16px', textAlign: 'center', borderBottom: '2px solid #005172' }}>
              <div style={{ marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 70 }}>
                <span style={{ fontSize: 42 }}></span>
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#005172', letterSpacing: 1.5 }}>{LETTERHEAD.orgEn}</div>
              <div style={{ fontSize: 15, color: '#A85622', fontWeight: 600, marginTop: 2 }}>{LETTERHEAD.orgAr}</div>
              <div style={{ fontSize: 12, color: '#4B471A', marginTop: 6 }}>{LETTERHEAD.dept}</div>
              <div style={{ fontSize: 9, color: '#888', marginTop: 6 }}>{LETTERHEAD.address} · {LETTERHEAD.phone} · {LETTERHEAD.email}</div>
            </div>
            <div style={{ padding: '8px 40px 4px', fontSize: 11, fontWeight: 700, color: '#333', fontFamily: 'monospace' }}>
              <div>Date: {letterDate}</div>
              <div style={{ marginTop: 2 }}>Ref: {letterNo}</div>
            </div>
            <div ref={editorRef} contentEditable suppressContentEditableWarning
              style={{ minHeight: 400, padding: '16px 40px 28px', fontSize: 12, lineHeight: 1.8, color: '#222', outline: 'none', fontFamily: "'Times New Roman',serif", background: '#fff' }}
              onInput={() => setDesc(editorRef.current?.innerText || '')} />
          </div>
        )}
      </div>

      {/* ─── Actions bar ─── */}
      <div className="card" style={{ padding: '10px 16px', display: 'flex', gap: 8, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', borderTopLeftRadius: 0, borderTopRightRadius: 0 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-cancel" onClick={() => { setSubject(''); setRecipient(''); setDesc(''); setCc(''); setAttachments([]); if (editorRef.current) editorRef.current.innerHTML = ''; }}> Clear</button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn-sm" style={{ borderColor: '#6B7280' }} onClick={() => {
            const currentBody = getBodyHtml();
            const l: AdvancedLetter = {
              id: uid(), letterNo, date: letterDate, subject, type, recipient, description: desc || subject,
              priority, status: 'Draft', createdBy: currentUser?.username || '', createdByName: currentUser?.name || '',
              attachments, comments: [], direction: 'Outgoing', body: currentBody || desc || '',
              signatures: [], qrData: '', auditTrail: [], tags: [], cc: cc ? cc.split(',').map(s => s.trim()) : [], bcc: [],
            };
            setPreviewLetter(l);
          }}> Print Preview</button>
          <button className="btn-sm" style={{ borderColor: '#6B7280' }} onClick={() => {
            const currentBody = getBodyHtml();
            const l: AdvancedLetter = {
              id: uid(), letterNo, date: letterDate, subject, type, recipient, description: desc || subject,
              priority, status: 'Draft', createdBy: currentUser?.username || '', createdByName: currentUser?.name || '',
              attachments, comments: [], direction: 'Outgoing', body: currentBody || desc || '',
              signatures: [], qrData: '', auditTrail: [], tags: [], cc: cc ? cc.split(',').map(s => s.trim()) : [], bcc: [],
            };
            printLetter(l);
          }}> Print / PDF</button>
          <button className="btn-sm" style={{ borderColor: '#6B7280' }} onClick={handleSign}> Sign</button>
          <button className="btn-sm" style={{ borderColor: '#6B7280' }} onClick={handleEmail}> Email</button>
          <button className="btn-sm" style={{ borderColor: '#6B7280' }} onClick={() => handleSave('Draft')}> Save Draft</button>
          <button className="btn-sm" style={{ borderColor: '#005172', color: '#005172' }} onClick={() => handleSave('Archived')}> Archive</button>
          <button className="btn-primary" onClick={() => handleSave('Pending Manager Approval')}> Submit for Approval</button>
        </div>
      </div>

      {/* Attachments bar */}
      <div className="card" style={{ padding: 12, marginTop: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <span style={{ fontSize: 11, fontWeight: 700 }}> Attachments</span>
          <button className="btn-sm" style={{ fontSize: 10 }} onClick={() => {
            const input = document.createElement('input'); input.type = 'file'; input.multiple = true;
            input.onchange = (e: any) => { Array.from(e.target.files || []).forEach((f: any) => setAttachments(prev => [...prev, { name: f.name, type: f.type, size: f.size }])); };
            input.click();
          }}>+ Add Files</button>
        </div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {attachments.map((a, i) => <span key={i} className="badge" style={{ background: '#00517215', color: '#005172', fontSize: 9, display: 'flex', alignItems: 'center', gap: 4 }}>
             {a.name} <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#B83030', fontSize: 10 }} onClick={() => setAttachments(prev => prev.filter((_, j) => j !== i))}>✕</button>
          </span>)}
        </div>
      </div>
      {/* Save Template Dialog */}
      {showSaveTmpl && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }} onClick={() => setShowSaveTmpl(false)}>
        <div className="card" style={{ padding: 20, width: 360 }} onClick={e => e.stopPropagation()}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}> Save as Template</div>
          <input className="form-input" value={templateName} onChange={e => setTemplateName(e.target.value)} placeholder="Template name" style={{ fontSize: 12, marginBottom: 12 }} autoFocus />
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 12 }}>Saves current subject + body as a reusable template.</div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button className="btn-cancel" onClick={() => setShowSaveTmpl(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleSaveTemplate} disabled={!templateName.trim()}>Save Template</button>
          </div>
        </div>
      </div>}

      {/* Print Preview Modal (exact WYSIWYG match) */}
      {previewLetter && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }} onClick={() => setPreviewLetter(null)}>
        <div style={{ width: 820, maxHeight: '92vh', overflow: 'auto', background: '#fff', borderRadius: 12, boxShadow: '0 8px 40px rgba(0,0,0,0.2)' }} onClick={e => e.stopPropagation()}>
          <div style={{ position: 'sticky', top: 0, background: '#fff', padding: '12px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 10 }}>
            <span style={{ fontWeight: 700, fontSize: 12 }}> Print Preview — {previewLetter.letterNo}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn-sm" onClick={() => { printLetter(previewLetter); setPreviewLetter(null); }}> Print</button>
              <button className="btn-sm" onClick={() => { printLetter(previewLetter); setPreviewLetter(null); }}> PDF</button>
              <button className="btn-cancel" onClick={() => setPreviewLetter(null)}>✕ Close</button>
            </div>
          </div>
          <div style={{ padding: '40px 48px', fontFamily: "'Times New Roman',serif", fontSize: 12, lineHeight: 1.6, color: '#222' }}>
            {/* Letterhead image (full width) */}
            {letterheadLogo ? (
              <div style={{ textAlign: 'center', borderBottom: '2px solid #005172', marginBottom: 16 }}>
                <img src={letterheadLogo} style={{ width: '100%', display: 'block' }} alt="Letterhead" />
              </div>
            ) : (
              <div style={{ textAlign: 'center', borderBottom: '2px solid #005172', paddingBottom: 16, marginBottom: 16 }}>
                <div style={{ marginBottom: 8 }}><span style={{ fontSize: 42 }}></span></div>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#005172' }}>{LETTERHEAD.orgEn}</div>
                <div style={{ fontSize: 14, color: '#A85622', fontWeight: 600 }}>{LETTERHEAD.orgAr}</div>
                <div style={{ fontSize: 11, color: '#4B471A', marginTop: 4 }}>{LETTERHEAD.dept}</div>
                <div style={{ fontSize: 9, color: '#888', marginTop: 6 }}>{LETTERHEAD.address} · {LETTERHEAD.phone} · {LETTERHEAD.email}</div>
              </div>
            )}
            {/* Ref/Date */}
            <div style={{ fontSize: 11, fontWeight: 700, color: '#333', fontFamily: 'monospace', textAlign: 'right', marginBottom: 16 }}>
              <div>Date: {previewLetter.date}</div>
              <div style={{ marginTop: 2 }}>Ref: {previewLetter.letterNo}</div>
            </div>
            {/* Body */}
            <div style={{ marginBottom: 8 }}><strong>To:</strong> {previewLetter.recipient}</div>
            {previewLetter.subject && <div style={{ fontSize: 13, fontWeight: 700, color: '#005172', marginBottom: 14 }}>{previewLetter.subject}</div>}
            <div dangerouslySetInnerHTML={{ __html: previewLetter.body }} />
            {previewLetter.cc?.length > 0 && <div style={{ marginTop: 16, fontSize: 10, color: '#888' }}><strong>CC:</strong> {previewLetter.cc.join(', ')}</div>}
            {/* Footer */}
            <div style={{ marginTop: 30, fontSize: 9, color: '#aaa', textAlign: 'center', borderTop: '1px solid #ddd', paddingTop: 12 }}>
              {LETTERHEAD.orgEn} · Official Letter · {previewLetter.letterNo} · Page 1 of 1
            </div>
          </div>
        </div>
      </div>}
    </div>;
  }

  // ─── Letter List ───
  function LetterListView({ items, isIncoming }: { items: AdvancedLetter[]; isIncoming?: boolean }) {
    const filtered = items.filter(l => {
      if (filter.status && l.status !== filter.status) return false;
      if (filter.priority && l.priority !== filter.priority) return false;
      if (filter.q) { const q = filter.q.toLowerCase(); if (!l.subject.toLowerCase().includes(q) && !l.letterNo.toLowerCase().includes(q) && !l.recipient.toLowerCase().includes(q)) return false; }
      if (filter.dateFrom && l.date < filter.dateFrom) return false;
      if (filter.dateTo && l.date > filter.dateTo) return false;
      return true;
    });
    return <div>
      {/* Filters */}
      <div className="card" style={{ padding: '10px 14px', marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="form-input" style={{ width: 200, fontSize: 11, padding: '6px 10px' }} placeholder=" Search subject, ref, recipient..." value={filter.q} onChange={e => setFilter(p => ({ ...p, q: e.target.value }))} />
        <select className="form-select" style={{ width: 120, fontSize: 11 }} value={filter.status} onChange={e => setFilter(p => ({ ...p, status: e.target.value }))}>
          <option value="">All Status</option>
          <option value="Draft">Draft</option><option value="Pending Manager Approval">Pending</option><option value="Approved">Approved</option>
          <option value="Sent">Sent</option><option value="Rejected">Rejected</option><option value="Archived">Archived</option>
        </select>
        <select className="form-select" style={{ width: 100, fontSize: 11 }} value={filter.priority} onChange={e => setFilter(p => ({ ...p, priority: e.target.value }))}>
          <option value="">All Priority</option><option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option>
        </select>
        <input className="form-input" type="date" style={{ width: 130, fontSize: 11 }} value={filter.dateFrom} onChange={e => setFilter(p => ({ ...p, dateFrom: e.target.value }))} placeholder="From" />
        <input className="form-input" type="date" style={{ width: 130, fontSize: 11 }} value={filter.dateTo} onChange={e => setFilter(p => ({ ...p, dateTo: e.target.value }))} placeholder="To" />
        <button className="btn-sm" style={{ fontSize: 10 }} onClick={() => setFilter({ status: '', priority: '', q: '', dateFrom: '', dateTo: '' })}>Clear</button>
        <span style={{ fontSize: 10, color: 'var(--text-sub)', marginLeft: 'auto' }}>{filtered.length} letter{filtered.length !== 1 ? 's' : ''}</span>
      </div>

      {filtered.length === 0 ? <div className="placeholder"><div className="ph-title">No letters found</div></div> :
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map(l => (
            <div key={l.id} className="card" style={{ borderLeft: `4px solid ${pColor(l.priority)}`, cursor: 'pointer' }} onClick={() => setViewLetter(viewLetter?.id === l.id ? null : l)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 700 }}>{l.subject}</span>
                    {l.signatures?.length > 0 && <span style={{ fontSize: 10, color: '#1A6B4A' }}> {l.signatures.length}</span>}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{l.letterNo} · {l.date} · {l.type}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>
                    {isIncoming ? `From: ${l.senderName || 'Unknown'}` : `By: ${l.createdByName}`} → To: {l.recipient}
                  </div>
                  {l.tags?.length > 0 && <div style={{ display: 'flex', gap: 3, marginTop: 4 }}>{l.tags.map(t => <span key={t} className="badge" style={{ background: '#6366F115', color: '#6366F1', fontSize: 8 }}>{t}</span>)}</div>}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end', marginLeft: 10 }}>
                  <span className={`badge ${sBadge(l.status)}`} style={{ fontSize: 9 }}>{l.status}</span>
                  <span className="badge" style={{ background: pColor(l.priority), color: '#fff', fontSize: 8 }}>{l.priority}</span>
                </div>
              </div>

              {/* Expanded details */}
              {viewLetter?.id === l.id && <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                  <div style={{ fontSize: 10 }}><strong>Body:</strong><div style={{ marginTop: 4, padding: 8, background: 'var(--input-bg)', borderRadius: 6, maxHeight: 150, overflow: 'auto', fontSize: 11, lineHeight: 1.5 }} dangerouslySetInnerHTML={{ __html: l.body || l.description || '' }} /></div>
                  <div>
                    {l.qrData && <div style={{ textAlign: 'center', marginBottom: 8 }}><img src={l.qrData} alt="QR" style={{ width: 80, height: 80 }} /><div style={{ fontSize: 8, color: 'var(--text-sub)' }}>Scan to verify</div></div>}
                    {l.attachments?.length > 0 && <div><div style={{ fontSize: 10, fontWeight: 600, marginBottom: 4 }}> Attachments</div>{l.attachments.map((a, i) => <div key={i} style={{ fontSize: 9, padding: '2px 0' }}> {a.name}</div>)}</div>}
                    {l.cc?.length > 0 && <div style={{ marginTop: 6, fontSize: 10 }}><strong>CC:</strong> {l.cc.join(', ')}</div>}
                  </div>
                </div>

                {/* Signatures */}
                {l.signatures?.length > 0 && <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 10, fontWeight: 600, marginBottom: 4 }}> Signatures</div>
                  <div style={{ display: 'flex', gap: 12 }}>{l.signatures.filter(s => s.dataUrl).map(s => <div key={s.id} style={{ textAlign: 'center' }}><img src={s.dataUrl} style={{ height: 36 }} alt="" /><div style={{ fontSize: 8, color: 'var(--text-sub)' }}>{s.userName} ({s.userRole})<br/>{s.signedAt}</div></div>)}</div>
                </div>}

                {/* Audit trail */}
                {l.auditTrail?.length > 0 && <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 10, fontWeight: 600, marginBottom: 4 }}> Audit Trail</div>
                  <div style={{ maxHeight: 120, overflow: 'auto', fontSize: 9 }}>
                    {l.auditTrail.map((a, i) => <div key={a.id || i} style={{ padding: '2px 0', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8 }}>
                      <span style={{ color: '#005172', fontWeight: 600 }}>{a.action}</span>
                      <span style={{ color: 'var(--text-sub)' }}>{a.userName}</span>
                      <span style={{ color: 'var(--muted)' }}>{a.date}</span>
                    </div>)}
                  </div>
                </div>}

                {/* Actions */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => printLetter(l)}> Print / PDF</button>
                  {!isIncoming && l.status === 'Pending Manager Approval' && isMgr && <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff' }} onClick={() => signLetter(l.id)}> Sign & Approve</button>}
                  {!isIncoming && l.status === 'Approved' && <button className="btn-sm" style={{ background: '#006B97', color: '#fff' }} onClick={() => { setLetters(prev => prev.map(x => x.id === l.id ? { ...x, status: 'Sent', sentDate: today() } : x)); addAudit(l.id, 'Marked Sent', 'Letter marked as sent'); }}> Mark Sent</button>}
                  {isMgr && l.status === 'Pending Manager Approval' && <button className="btn-sm" style={{ background: '#C53030', color: '#fff' }} onClick={() => { setLetters(prev => prev.map(x => x.id === l.id ? { ...x, status: 'Rejected' } : x)); addAudit(l.id, 'Rejected', 'Letter rejected'); }}> Reject</button>}
                  <button className="btn-sm" onClick={() => { setLetters(prev => prev.map(x => x.id === l.id ? { ...x, archivedAt: now() } : x)); addAudit(l.id, 'Archived', 'Letter archived'); }}> Archive</button>
                  <button className="btn-sm" onClick={() => { setEditId(l.id); setSub('compose'); }}> Edit</button>
                </div>
              </div>}
            </div>
          ))}
        </div>}
    </div>;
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
              <div style={{ fontSize: 12, fontWeight: 700, color: '#005172' }}>{t.name}</div>
              <div style={{ fontSize: 10, color: 'var(--text-sub)', margin: '4px 0' }}>{t.category} · {t.subject.slice(0, 50)}</div>
              <div style={{ fontSize: 9, color: 'var(--muted)' }}>By {t.createdBy} · {t.createdAt}</div>
            </div>)}
          </div>}
      </div>
      <div className="card" style={{ width: 320, padding: 16, alignSelf: 'flex-start' }}>
        <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 10 }}>{editTpl ? ' Edit Template' : ' New Template'}</div>
        <div className="form-group"><label className="form-label">Name</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} style={{ fontSize: 12 }} /></div>
        <div className="form-group"><label className="form-label">Category</label><input className="form-input" value={cat} onChange={e => setCat(e.target.value)} style={{ fontSize: 12 }} /></div>
        <div className="form-group"><label className="form-label">Default Subject</label><input className="form-input" value={tplSubject} onChange={e => setTplSubject(e.target.value)} style={{ fontSize: 12 }} /></div>
        <div className="form-group"><label className="form-label">Body (HTML)</label><textarea className="form-input" value={body} onChange={e => setBody(e.target.value)} rows={5} style={{ fontSize: 11, fontFamily: 'monospace' }} /></div>
        <div style={{ fontSize: 9, color: 'var(--text-sub)', marginBottom: 8 }}>Use {'{{variable}}'} placeholders for mail merge</div>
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
      setResults(letters.filter(l => l.subject.toLowerCase().includes(q) || l.letterNo.toLowerCase().includes(q) || l.recipient.toLowerCase().includes(q) || l.createdByName.toLowerCase().includes(q) || (l.body || '').toLowerCase().includes(q) || (l.description || '').toLowerCase().includes(q)));
    };
    return <div>
      <div className="card" style={{ padding: 14, marginBottom: 14, display: 'flex', gap: 8, alignItems: 'center' }}>
        <input className="form-input" style={{ flex: 1, fontSize: 12 }} placeholder="Search across all letters (subject, body, ref, recipient, author)..." value={sq} onChange={e => setSq(e.target.value)} onKeyDown={e => e.key === 'Enter' && doSearch()} />
        <button className="btn-primary" onClick={doSearch}> Search</button>
      </div>
      {results.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{results.length} result{results.length !== 1 ? 's' : ''}</div>
        {results.map(l => <div key={l.id} className="card-sm" style={{ cursor: 'pointer' }} onClick={() => setViewLetter(viewLetter?.id === l.id ? null : l)}>
          <div style={{ fontSize: 12, fontWeight: 600 }}>{l.subject}</div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{l.letterNo} · {l.date} · {l.direction} · {l.status}</div>
        </div>)}
      </div>}
      {results.length === 0 && sq && <div className="placeholder"><div className="ph-title">No results for "{sq}"</div></div>}
    </div>;
  }

  return <div>
    {/* Sub-navigation */}
    <div className="card" style={{ padding: '8px 14px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
      {SUB_VIEWS.map(v => (
        <button key={v.id} onClick={() => setSub(v.id)} style={{
          padding: '6px 12px', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 11, fontWeight: sub === v.id ? 700 : 500, fontFamily: 'inherit',
          background: sub === v.id ? 'var(--burnt-lt)' : 'transparent', color: sub === v.id ? 'var(--burnt)' : 'var(--text-sub)',
          display: 'flex', alignItems: 'center', gap: 5, transition: 'all .15s',
        }}><span>{v.icon}</span><span>{v.label}</span></button>
      ))}
      {pendingApprovals.length > 0 && <span className="badge" style={{ background: '#EA580C', color: '#fff', fontSize: 9, marginLeft: 8 }}>{pendingApprovals.length} pending</span>}
      <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--text-sub)' }}> {letters.length} total · {advLetters.length} outgoing · {incLetters.length} incoming</span>
    </div>

    {/* Content */}
    {sub === 'compose' && <ComposeView />}
    {sub === 'outgoing' && <LetterListView items={advLetters} />}
    {sub === 'incoming' && <LetterListView items={incLetters} isIncoming />}
    {sub === 'templates' && <TemplatesView />}
    {sub === 'archive' && <LetterListView items={archLetters} />}
    {sub === 'search' && <SearchView />}
  </div>;
}
