'use client';

import { useState, useRef, useMemo, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import { USERS, REQ_CATEGORIES, DEPARTMENTS } from '@/data/users';
import { DEPT_TO_MODULE } from '@/data/constants';
import { officialEn } from '@/i18n/shell-ar';
import { typicalDays, openLoad, isoWorkingDay, requestGuide, withOutline } from '@/lib/request-form';
import type { ERPRequest } from '@/types';
import './RequestFormModal.css';

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

const DEPT_LIST = [
  { id: 'hr', label: 'Human Resources' },
  { id: 'administration', label: 'Administration' },
  { id: 'finance', label: 'Finance & Accounts' },
  { id: 'it', label: 'IT & System Admin' },
  { id: 'marketing', label: 'Marketing & Events' },
  { id: 'training', label: 'Training Management' },
  { id: 'assets', label: 'Asset Management' },
  { id: 'projects', label: 'Project Management' },
  { id: 'strategy', label: 'Strategy & Innovation' },
  { id: 'destination', label: 'Destination Admin' },
  { id: 'exploration', label: 'Exploration Office' },
  { id: 'documents', label: 'Document Management' },
  { id: 'oracle', label: 'Oracle ERP Sync' },
  { id: 'support', label: 'Support' },
  { id: 'management', label: 'Management' },
];

type Priority = 'Low' | 'Medium' | 'High' | 'Urgent';
type Attachment = { name: string; data: string; type: string; size?: number };
type LinkRef = NonNullable<ERPRequest['links']>[number];
type Draft = { title: string; description: string; targetDept: string; category: string; priority: Priority; dueDate: string; mode: 'person' | 'manager'; officer: string; watchers: string[]; links: LinkRef[]; savedAt: string };

const PRIORITIES: { id: Priority; ar: string }[] = [
  { id: 'Low', ar: 'منخفضة' }, { id: 'Medium', ar: 'متوسطة' }, { id: 'High', ar: 'عالية' }, { id: 'Urgent', ar: 'عاجلة' },
];
const MAX_DESC = 2000;
const draftKey = (u?: string) => `fac_request_draft_${u || 'anon'}`;

function Icon({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {d.split('|').map((p, i) => <path key={i} d={p} />)}
    </svg>
  );
}
const I = {
  send: 'M22 2 11 13|M22 2 15 22l-4-9-9-4 20-7z',
  close: 'M18 6 6 18|M6 6l12 12',
  clock: 'M12 7v5l3 2|M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  warn: 'M12 9v4|M12 17h.01|M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z|M4 21a8 8 0 0 1 16 0',
  list: 'M8 6h13|M8 12h13|M8 18h13|M3 6h.01|M3 12h.01|M3 18h.01',
  upload: 'M12 16V4|M7 9l5-5 5 5|M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7|M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z|M17 21v-8H7v8|M7 3v5h8',
  check: 'M20 6 9 17l-5-5',
  arrow: 'M5 12h14|M13 6l6 6-6 6',
};

function sizeLabel(b?: number) {
  if (!b) return '';
  return b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
}
function initials(name: string) {
  return name.split(/\s+/).filter(w => w && !/^al-?$/i.test(w)).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

export default function RequestFormModal() {
  const {
    currentUser, reqModalOpen, closeReqModal, lang,
    addRequest, addNotification, addAuditLog,
    requests, projects, assets,
  } = useERP();
  const ar = lang === 'ar';
  const L = (en: string, arText: string) => (ar ? arText : en);
  const fileRef = useRef<HTMLInputElement>(null);

  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [form, setForm] = useState({
    title: '', description: '', targetDept: '' as string, category: '',
    priority: 'Medium' as Priority, dueDate: '',
  });
  const [mode, setMode] = useState<'person' | 'manager'>('person');
  const [selectedOfficer, setSelectedOfficer] = useState('');
  const [watchers, setWatchers] = useState<string[]>([]);
  const [links, setLinks] = useState<LinkRef[]>([]);
  const [drag, setDrag] = useState(false);
  const [draftAt, setDraftAt] = useState('');
  const [showErr, setShowErr] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const deptLabel = (id: string) => {
    const base = DEPT_LIST.find(d => d.id === id)?.label || id;
    if (ar) return DEPARTMENTS.find(d => d.id === id)?.labelAr || base;
    return officialEn(base) || base;
  };

  const typeGroups = useMemo(() => DEPT_LIST
    .map(d => ({ id: d.id, label: deptLabel(d.id), items: REQ_CATEGORIES[d.id] || [] }))
    .filter(g => g.items.length), [lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const deptUsers = USERS.filter(u => DEPT_TO_MODULE[u.dept] === form.targetDept && u.role !== 'Super Admin');
  const deptManager = USERS.find(u => DEPT_TO_MODULE[u.dept] === form.targetDept && u.role === 'Manager') || null;
  const officerUser = USERS.find(u => u.username === selectedOfficer) || null;
  const loads = useMemo(() => Object.fromEntries(deptUsers.map(u => [u.username, openLoad(requests, u.username)])), [requests, form.targetDept]); // eslint-disable-line react-hooks/exhaustive-deps
  const minLoad = deptUsers.length ? Math.min(...deptUsers.map(u => loads[u.username] ?? 0)) : 0;
  const typical = useMemo(() => typicalDays(requests, form.targetDept, form.category), [requests, form.targetDept, form.category]);
  const guide = requestGuide(form.category);
  const dueTooSoon = !!(typical && form.dueDate && form.dueDate < isoWorkingDay(typical.days));

  const okSubject = form.title.trim().length > 2;
  const okType = !!form.category;
  const okWho = mode === 'manager' ? !!form.targetDept : !!officerUser;
  const okDesc = form.description.trim().length >= 20;
  const ready = [okSubject, okType, okWho, okDesc].filter(Boolean).length;

  const watcherOptions = USERS.filter(u => u.role !== 'Super Admin' && u.username !== currentUser?.username && !watchers.includes(u.username) && u.username !== selectedOfficer);
  const linkOptions = useMemo(() => ([
    { kind: 'project' as const, label: L('Projects', 'المشاريع'), items: (projects || []).slice(0, 40).map(p => ({ id: String(p.id), label: [p.code, p.name].filter(Boolean).join(' · ') })) },
    { kind: 'asset' as const, label: L('Assets', 'الأصول'), items: (assets || []).slice(0, 40).map(a => ({ id: String(a.id), label: [a.id, a.name].filter(Boolean).join(' · ') })) },
    { kind: 'request' as const, label: L('My earlier requests', 'طلباتي السابقة'), items: requests.filter(r => r.submittedBy === currentUser?.username).slice(-20).reverse().map(r => ({ id: r.id, label: `${r.id} · ${r.title}` })) },
  ].map(g => ({ ...g, items: g.items.filter(o => !links.some(l => l.kind === g.kind && l.id === o.id)) })).filter(g => g.items.length)), [projects, assets, requests, links, lang, currentUser?.username]); // eslint-disable-line react-hooks/exhaustive-deps

  const resetForm = () => {
    setForm({ title: '', description: '', targetDept: '', category: '', priority: 'Medium', dueDate: '' });
    setAttachments([]); setSelectedOfficer(''); setMode('person'); setWatchers([]); setLinks([]);
    setSubmitError(''); setShowErr(false); setDraftAt('');
    if (fileRef.current) fileRef.current.value = '';
  };

  /* Restore a saved draft when the form opens. */
  useEffect(() => {
    if (!reqModalOpen || !currentUser) return;
    try {
      const raw = localStorage.getItem(draftKey(currentUser.username));
      if (!raw) return;
      const d = JSON.parse(raw) as Draft;
      setForm({ title: d.title || '', description: d.description || '', targetDept: d.targetDept || '', category: d.category || '', priority: d.priority || 'Medium', dueDate: d.dueDate || '' });
      setMode(d.mode || 'person'); setSelectedOfficer(d.officer || ''); setWatchers(d.watchers || []); setLinks(d.links || []); setDraftAt(d.savedAt || '');
    } catch { /* a broken draft is ignored */ }
  }, [reqModalOpen, currentUser]);

  const saveDraft = () => {
    if (!currentUser) return;
    const savedAt = new Date().toTimeString().slice(0, 5);
    const d: Draft = { ...form, mode, officer: selectedOfficer, watchers, links, savedAt };
    try { localStorage.setItem(draftKey(currentUser.username), JSON.stringify(d)); setDraftAt(savedAt); } catch { setSubmitError(L('The draft could not be saved on this device.', 'تعذّر حفظ المسودة على هذا الجهاز.')); }
  };
  const clearDraft = () => { try { if (currentUser) localStorage.removeItem(draftKey(currentUser.username)); } catch { /* ignore */ } };

  const setType = (key: string) => {
    if (!key) { setForm(f => ({ ...f, category: '' })); return; }
    const [dept, ...rest] = key.split('|');
    const category = rest.join('|');
    if (dept !== form.targetDept) setSelectedOfficer('');
    setForm(f => ({ ...f, targetDept: dept, category }));
  };

  const addFiles = (files: FileList | null) => {
    if (!files || !files.length) return;
    Array.from(files).forEach(file => {
      const reader = new FileReader();
      reader.onload = () => setAttachments(prev => [...prev, { name: file.name, data: reader.result as string, type: file.type, size: file.size }]);
      reader.readAsDataURL(file);
    });
  };

  const handleSubmit = async () => {
    setSubmitError('');
    try {
      if (!currentUser) throw new Error(L('Sign in before submitting a request.', 'سجّل الدخول قبل تقديم الطلب.'));
      if (ready < 4) { setShowErr(true); return; }
      const isAssigned = mode === 'person' && !!officerUser;
      setSubmitting(true);
      const seq = Date.now();
      const watchList = watchers.filter(w => w !== currentUser.username);
      await addRequest({
        title: form.title.trim(),
        description: form.description,
        category: form.category,
        targetDept: form.targetDept,
        priority: form.priority,
        status: isAssigned ? 'Assigned' : 'Pending Department Approval',
        submittedBy: currentUser.username,
        submittedName: currentUser.name,
        submittedDept: currentUser.dept,
        submittedId: currentUser.id,
        managerName: deptManager?.name || '—',
        managerApproval: isAssigned ? 'Approved' : null,
        assignedTo: isAssigned ? officerUser!.username : null,
        assignedName: isAssigned ? officerUser!.name : '',
        assignedOfficer: isAssigned ? officerUser!.username : null,
        officerName: isAssigned ? officerUser!.name : '',
        deptHeadApproval: isAssigned ? 'Approved' : 'Not Required',
        date: now(),
        resolvedDate: null,
        notes: '',
        type: 'request',
        attachments: attachments.length ? attachments.map(({ name, data, type }) => ({ name, data, type })) : undefined,
        attachmentName: attachments[0]?.name || undefined,
        attachmentData: attachments[0]?.data || undefined,
        attachmentType: attachments[0]?.type || undefined,
        comments: [],
        history: isAssigned
          ? [{ action: 'Assigned', user: currentUser.username, userName: currentUser.name, date: now(), details: `Pre-assigned to ${officerUser!.name}` }]
          : [],
        dueDate: form.dueDate || undefined,
        slaDeadline: null,
        watchers: watchList.length ? watchList : undefined,
        links: links.length ? links : undefined,
      });
      if (isAssigned) {
        addNotification({ message: `Request "${form.title}" assigned to you`, user: officerUser!.username, read: false, date: now(), requestId: `REQ-${seq}` });
      } else if (deptManager) {
        addNotification({ message: `New request "${form.title}" needs your approval`, user: deptManager.username, read: false, date: now(), requestId: `REQ-${seq}` });
      } else {
        USERS.filter(u => DEPT_TO_MODULE[u.dept] === form.targetDept && u.role !== 'Super Admin' && u.username !== currentUser.username)
          .forEach(u => addNotification({ message: `New request "${form.title}" for your department`, user: u.username, read: false, date: now(), requestId: `REQ-${seq}` }));
      }
      watchList.forEach(w => addNotification({ message: `${currentUser.name} copied you on request "${form.title}"`, user: w, read: false, date: now(), requestId: `REQ-${seq}` }));
      addNotification({ message: `Request "${form.title}" submitted successfully`, user: currentUser.username, read: false, date: now(), requestId: `REQ-${seq}` });
      addAuditLog({ user: currentUser.username, action: 'Submit Request', module: 'Requests', ip: '127.0.0.1' });
      clearDraft();
      resetForm();
      closeReqModal();
    } catch (e: any) { setSubmitError(e?.message || L('Submission failed', 'تعذّر التقديم')); }
    finally { setSubmitting(false); }
  };

  const handleClose = () => { resetForm(); closeReqModal(); };
  if (!reqModalOpen) return null;

  const handler = mode === 'manager' ? (deptManager?.name || (form.targetDept ? deptLabel(form.targetDept) : L('Not chosen yet', 'لم يُحدد بعد'))) : (officerUser?.name || L('Not chosen yet', 'لم يُحدد بعد'));
  const route: { who: string; what: string; done?: boolean }[] = [{ who: L('You', 'أنت'), what: L('Submit the request', 'تقديم الطلب'), done: true }];
  if (mode === 'manager') route.push({ who: deptManager?.name || (form.targetDept ? deptLabel(form.targetDept) : L('Department manager', 'مدير القسم')), what: L('Reviews it and picks who handles it', 'يراجع الطلب ويكلّف موظفًا') });
  else route.push({ who: officerUser?.name || L('Choose an employee', 'اختر موظفًا'), what: L('Works on it and replies', 'يعمل على الطلب ويرد') });
  route.push({ who: L('You', 'أنت'), what: L('Confirm it is done', 'تأكيد إنجاز الطلب') });

  const pTone = (p: Priority) => `rqf-p-${p.toLowerCase()}`;
  const checks: [string, boolean][] = [
    [L('Subject', 'الموضوع'), okSubject], [L('Request type', 'نوع الطلب'), okType],
    [L('Who handles it', 'من يتولى الطلب'), okWho], [L('Description, 20+ characters', 'وصف من 20 حرفًا على الأقل'), okDesc],
  ];
  const typeKey = form.category ? `${form.targetDept}|${form.category}` : '';
  const dueFmt = form.dueDate ? new Date(`${form.dueDate}T00:00:00`).toLocaleDateString(ar ? 'ar-AE' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : L('No due date', 'بدون تاريخ');

  return (
    <div className="modal-overlay" style={{ cursor: 'default' }}>
      <div className="rqf" role="dialog" aria-modal="true" aria-labelledby="rqf-title" onClick={e => e.stopPropagation()} dir={ar ? 'rtl' : 'ltr'}>
        <div className="rqf-head">
          <div className="rqf-head-l">
            <span className="rqf-badge"><Icon d={I.send} size={20} /></span>
            <div>
              <h2 id="rqf-title" className="rqf-title">{L('New request', 'طلب جديد')}</h2>
              <div className="rqf-sub">{L('Sent straight to the team that handles it', 'يُرسل مباشرة إلى الفريق المختص')}</div>
            </div>
          </div>
          <button type="button" className="rqf-x" aria-label={L('Close', 'إغلاق')} onClick={handleClose}><Icon d={I.close} size={18} /></button>
        </div>

        <div className="rqf-body">
          <div className="rqf-main">
            <section className="rqf-sec">
              <p className="rqf-sec-t">{L('The request', 'الطلب')}</p>
              <div className="rqf-row">
                <div>
                  <label className="rqf-lbl" htmlFor="rqf-type">{L('Request type', 'نوع الطلب')} <b aria-hidden="true">*</b></label>
                  <select id="rqf-type" className={`rqf-inp rqf-strong${showErr && !okType ? ' rqf-bad' : ''}`} value={typeKey} onChange={e => setType(e.target.value)} aria-invalid={showErr && !okType}>
                    <option value="">{L('Choose what you need…', 'اختر ما تحتاجه…')}</option>
                    {typeGroups.map(g => (
                      <optgroup key={g.id} label={g.label}>
                        {g.items.map(c => <option key={c} value={`${g.id}|${c}`}>{c}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  {form.targetDept && <div className="rqf-hint"><span className="rqf-dot" />{L('Goes to ', 'يُرسل إلى ')}{deptLabel(form.targetDept)}</div>}
                </div>
                <div>
                  <label className="rqf-lbl" htmlFor="rqf-subject">{L('Subject', 'الموضوع')} <b aria-hidden="true">*</b></label>
                  <input id="rqf-subject" className={`rqf-inp${showErr && !okSubject ? ' rqf-bad' : ''}`} maxLength={120} placeholder={L('A short title, e.g. LPO for trail signage', 'عنوان قصير، مثل: أمر شراء للوحات المسارات')} value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} aria-invalid={showErr && !okSubject} />
                </div>
              </div>
              <div className="rqf-row rqf-row-pd">
                <div>
                  <span className="rqf-lbl" id="rqf-pr">{L('Priority', 'الأولوية')}</span>
                  <div className="rqf-seg" role="group" aria-labelledby="rqf-pr">
                    {PRIORITIES.map(p => (
                      <button key={p.id} type="button" aria-pressed={form.priority === p.id} className={`rqf-seg-b${form.priority === p.id ? ` on ${pTone(p.id)}` : ''}`} onClick={() => setForm(f => ({ ...f, priority: p.id }))}>{ar ? p.ar : p.id}</button>
                    ))}
                  </div>
                  {typical && (
                    <div className="rqf-hint"><Icon d={I.clock} size={14} />{L(`Requests like this usually take about ${typical.days} day${typical.days === 1 ? '' : 's'} (from ${typical.count} past requests)`, `تستغرق الطلبات المشابهة عادةً نحو ${typical.days} يوم (من ${typical.count} طلبات سابقة)`)}</div>
                  )}
                </div>
                <div>
                  <label className="rqf-lbl" htmlFor="rqf-due">{L('Due date', 'تاريخ الاستحقاق')}</label>
                  <input id="rqf-due" type="date" className="rqf-inp" value={form.dueDate} min={isoWorkingDay(0)} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} />
                  <div className="rqf-quick">
                    {([[L('Tomorrow', 'غدًا'), 1], [L('In 3 days', 'بعد 3 أيام'), 3], [L('Next week', 'الأسبوع القادم'), 7]] as [string, number][]).map(([label, d]) => (
                      <button key={d} type="button" className="rqf-chip" onClick={() => setForm(f => ({ ...f, dueDate: isoWorkingDay(d) }))}>{label}</button>
                    ))}
                  </div>
                </div>
              </div>
              {dueTooSoon && (
                <div className="rqf-warn" role="status"><Icon d={I.warn} />{L('This due date is sooner than requests like this usually take. Consider raising the priority or explaining the deadline.', 'هذا التاريخ أقرب من المدة المعتادة لطلبات مشابهة. فكّر في رفع الأولوية أو شرح سبب الموعد.')}</div>
              )}
            </section>

            <section className="rqf-sec">
              <p className="rqf-sec-t">{L('Who handles it', 'من يتولى الطلب')}</p>
              <div className="rqf-mode" role="group">
                <button type="button" aria-pressed={mode === 'person'} className={mode === 'person' ? 'on' : ''} onClick={() => setMode('person')}>{L('Choose an employee', 'اختر موظفًا')}</button>
                <button type="button" aria-pressed={mode === 'manager'} className={mode === 'manager' ? 'on' : ''} onClick={() => setMode('manager')}>{L('Let the manager assign', 'دع المدير يحدد')}</button>
              </div>
              {mode === 'person' && (!form.targetDept ? (
                <div className="rqf-empty">{L('Choose a request type first to see who can handle it.', 'اختر نوع الطلب أولًا لعرض الموظفين.')}</div>
              ) : deptUsers.length ? (
                <div className="rqf-people">
                  {deptUsers.map(u => {
                    const on = selectedOfficer === u.username; const n = loads[u.username] ?? 0; const least = deptUsers.length > 1 && n === minLoad;
                    return (
                      <button key={u.username} type="button" aria-pressed={on} className={`rqf-person${on ? ' on' : ''}`} onClick={() => setSelectedOfficer(u.username)}>
                        <span className="rqf-av">{initials(u.name)}</span>
                        <span className="rqf-pi">
                          <span className="rqf-pn">{u.name}</span>
                          <span className="rqf-pr">{u.role}</span>
                          <span className={`rqf-pl${least ? ' least' : ''}`}>{least ? L('Least busy · ', 'الأقل انشغالًا · ') : ''}{L(`${n} open`, `${n} مفتوحة`)}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rqf-warn" role="alert"><Icon d={I.warn} />{L('This department has no assignable employees. Let the manager assign it, or choose another request type.', 'لا يوجد موظفون متاحون في هذا القسم. دع المدير يحدد أو اختر نوع طلب آخر.')}</div>
              ))}
              {mode === 'person' && showErr && !okWho && deptUsers.length > 0 && <div className="rqf-err">{L('Choose who should handle this request.', 'اختر من سيتولى هذا الطلب.')}</div>}
              {mode === 'manager' && (
                <div className="rqf-info"><Icon d={I.user} size={18} />{form.targetDept
                  ? L(`The request goes to ${deptManager?.name || deptLabel(form.targetDept)}, who picks the right person in the team.`, `يذهب الطلب إلى ${deptManager?.name || deptLabel(form.targetDept)}، الذي يختار الموظف المناسب.`)
                  : L('Choose a request type first.', 'اختر نوع الطلب أولًا.')}</div>
              )}
            </section>

            <section className="rqf-sec">
              <p className="rqf-sec-t">{L('Details', 'التفاصيل')}</p>
              <div>
                <div className="rqf-lbl-row">
                  <label className="rqf-lbl" htmlFor="rqf-desc">{L('Detailed description', 'الوصف التفصيلي')} <b aria-hidden="true">*</b></label>
                  <button type="button" className="rqf-chip" onClick={() => setForm(f => ({ ...f, description: withOutline(f.description, f.category).slice(0, MAX_DESC) }))}><Icon d={I.list} size={14} />{L('Insert outline', 'إدراج هيكل')}</button>
                </div>
                <textarea id="rqf-desc" className={`rqf-inp rqf-ta${showErr && !okDesc ? ' rqf-bad' : ''}`} rows={5} maxLength={MAX_DESC} placeholder={L('Describe your request in detail…', 'صف طلبك بالتفصيل…')} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} aria-invalid={showErr && !okDesc} />
                <div className="rqf-desc-foot"><span>{ar ? guide.ar : guide.en}</span><span className={form.description.length > MAX_DESC * 0.9 ? 'rqf-over' : ''}>{form.description.length} / {MAX_DESC}</span></div>
              </div>
              <div>
                <span className="rqf-lbl">{L('Attachments', 'المرفقات')}</span>
                <label htmlFor="rqf-files" className={`rqf-drop${drag ? ' on' : ''}`}
                  onDragOver={e => { e.preventDefault(); if (!drag) setDrag(true); }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={e => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}>
                  <span className="rqf-drop-i"><Icon d={I.upload} size={20} /></span>
                  <span className="rqf-pi">
                    <span className="rqf-pn">{L('Drop files here, or browse', 'أفلت الملفات هنا أو تصفّح')}</span>
                    <span className="rqf-pr">{L('PDF, images, Word or Excel', 'PDF أو صور أو Word أو Excel')}</span>
                  </span>
                </label>
                <input id="rqf-files" ref={fileRef} type="file" multiple className="rqf-file" onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />
                {attachments.length > 0 && (
                  <div className="rqf-files">
                    {attachments.map((a, i) => {
                      const ext = (a.name.split('.').pop() || 'file').slice(0, 4).toUpperCase();
                      const kind = ext === 'PDF' ? 'pdf' : /PNG|JPG|JPEG|WEBP|GIF/.test(ext) ? 'img' : 'doc';
                      return (
                        <div key={i} className="rqf-fc">
                          <span className={`rqf-ext ${kind}`}>{ext}</span>
                          <span className="rqf-pi"><span className="rqf-pn">{a.name}</span><span className="rqf-pr">{sizeLabel(a.size)}</span></span>
                          <button type="button" className="rqf-rm" aria-label={L(`Remove ${a.name}`, `إزالة ${a.name}`)} onClick={() => setAttachments(prev => prev.filter((_, j) => j !== i))}><Icon d={I.close} /></button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            <section className="rqf-sec">
              <p className="rqf-sec-t">{L('More options', 'خيارات إضافية')}</p>
              <div className="rqf-row">
                <div>
                  <label className="rqf-lbl" htmlFor="rqf-cc">{L('Keep informed (CC)', 'إبقاء على اطلاع (نسخة)')}</label>
                  <select id="rqf-cc" className="rqf-inp" value="" onChange={e => { const v = e.target.value; if (v) setWatchers(w => [...w, v]); }}>
                    <option value="">{L('Add a person…', 'أضف شخصًا…')}</option>
                    {watcherOptions.map(u => <option key={u.username} value={u.username}>{u.name} · {u.dept}</option>)}
                  </select>
                  {watchers.length > 0 && (
                    <div className="rqf-tags">
                      {watchers.map(w => { const u = USERS.find(x => x.username === w); return (
                        <span key={w} className="rqf-tag">{u?.name || w}<button type="button" aria-label={L(`Remove ${u?.name || w}`, `إزالة ${u?.name || w}`)} onClick={() => setWatchers(ws => ws.filter(x => x !== w))}><Icon d={I.close} size={12} /></button></span>
                      ); })}
                    </div>
                  )}
                </div>
                <div>
                  <label className="rqf-lbl" htmlFor="rqf-link">{L('Link to', 'ربط بـ')}</label>
                  <select id="rqf-link" className="rqf-inp" value="" disabled={!linkOptions.length} onChange={e => {
                    const [kind, ...rest] = e.target.value.split('|'); const id = rest.join('|'); if (!id) return;
                    const label = linkOptions.find(g => g.kind === kind)?.items.find(o => o.id === id)?.label || id;
                    setLinks(ls => [...ls, { kind: kind as LinkRef['kind'], id, label }]);
                  }}>
                    <option value="">{linkOptions.length ? L('Project, asset or earlier request…', 'مشروع أو أصل أو طلب سابق…') : L('Nothing to link yet', 'لا يوجد ما يمكن ربطه')}</option>
                    {linkOptions.map(g => (
                      <optgroup key={g.kind} label={g.label}>
                        {g.items.map(o => <option key={o.id} value={`${g.kind}|${o.id}`}>{o.label}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  {links.length > 0 && (
                    <div className="rqf-tags">
                      {links.map(l => (
                        <span key={`${l.kind}-${l.id}`} className="rqf-tag alt"><Icon d={I.link} size={12} />{l.label}<button type="button" aria-label={L(`Remove ${l.label}`, `إزالة ${l.label}`)} onClick={() => setLinks(ls => ls.filter(x => !(x.kind === l.kind && x.id === l.id)))}><Icon d={I.close} size={12} /></button></span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>

          <aside className="rqf-side" aria-label={L('Request summary', 'ملخص الطلب')}>
            <div className="rqf-card">
              <p className="rqf-sec-t">{L('Summary', 'الملخص')}</p>
              <div className={`rqf-sum-t${form.title.trim() ? '' : ' empty'}`}>{form.title.trim() || L('Untitled request', 'طلب بدون عنوان')}</div>
              <div className="rqf-tags">
                {form.targetDept && <span className="rqf-pill">{deptLabel(form.targetDept)}</span>}
                <span className={`rqf-pill ${pTone(form.priority)}`}>{ar ? PRIORITIES.find(p => p.id === form.priority)?.ar : form.priority}</span>
              </div>
              <dl className="rqf-facts">
                <div><dt>{L('Request type', 'نوع الطلب')}</dt><dd>{form.category || L('Not set', 'غير محدد')}</dd></div>
                <div><dt>{L('Due', 'الاستحقاق')}</dt><dd>{dueFmt}</dd></div>
                <div><dt>{L('Handled by', 'المكلّف')}</dt><dd>{handler}</dd></div>
                <div><dt>{L('Attachments', 'المرفقات')}</dt><dd>{attachments.length}</dd></div>
              </dl>
            </div>
            <div className="rqf-card">
              <p className="rqf-sec-t">{L('Approval route', 'مسار الموافقة')}</p>
              <ol className="rqf-route">
                {route.map((r, i) => (
                  <li key={i}>
                    <span className="rqf-rail"><span className={`rqf-n${r.done ? ' done' : ''}`}>{i + 1}</span>{i < route.length - 1 && <span className="rqf-line" />}</span>
                    <span className="rqf-pi"><span className="rqf-pn">{r.who}</span><span className="rqf-pr">{r.what}</span></span>
                  </li>
                ))}
              </ol>
              {watchers.length > 0 && <div className="rqf-pr">{L(`${watchers.length} ${watchers.length === 1 ? 'person' : 'people'} kept informed`, `${watchers.length} على اطلاع`)}</div>}
            </div>
            <div className="rqf-card">
              <div className="rqf-ready-h"><p className="rqf-sec-t">{L('Ready to send', 'جاهز للإرسال')}</p><span>{ready} / 4</span></div>
              <div className="rqf-bar" role="progressbar" aria-label={L('Ready to send', 'جاهز للإرسال')} aria-valuemin={0} aria-valuemax={4} aria-valuenow={ready}><span style={{ width: `${ready * 25}%` }} /></div>
              <ul className="rqf-checks">
                {checks.map(([label, ok]) => <li key={label} className={ok ? 'ok' : ''}><span className="rqf-ck"><Icon d={I.check} size={10} /></span>{label}</li>)}
              </ul>
            </div>
          </aside>
        </div>

        <div className="rqf-foot">
          <div className="rqf-draft">
            <Icon d={I.save} size={14} />
            <span>{draftAt ? L(`Draft saved at ${draftAt}`, `حُفظت المسودة الساعة ${draftAt}`) : L('Not saved yet', 'لم تُحفظ بعد')}</span>
            {showErr && ready < 4 && <span className="rqf-err">{L('Fill in the fields marked in red.', 'أكمل الحقول المحددة باللون الأحمر.')}</span>}
            {submitError && <span className="rqf-err" role="alert">{submitError}</span>}
          </div>
          <div className="rqf-actions">
            <button type="button" className="rqf-btn ghost" onClick={handleClose}>{L('Cancel', 'إلغاء')}</button>
            <button type="button" className="rqf-btn line" onClick={saveDraft}>{L('Save draft', 'حفظ كمسودة')}</button>
            <button type="button" className="rqf-btn solid" onClick={handleSubmit} disabled={submitting}>
              {submitting ? L('Submitting…', 'جارٍ التقديم…') : L('Submit request', 'قدّم الطلب')}
              <span className="rqf-arrow"><Icon d={I.arrow} /></span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
