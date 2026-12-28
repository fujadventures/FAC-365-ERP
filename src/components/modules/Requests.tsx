'use client';

import { canReviewOfficialLetter, canViewConfidential } from '@/lib/letter-filters';
import { useState, useMemo, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import { USERS, getManager, getDeptHead } from '@/data/users';
import { DEPT_TO_MODULE } from '@/data/constants';
import { SUPPLIERS } from '@/data/finance';
import type { ERPRequest } from '@/types';
import CalendarView from '@/components/ui/CalendarView';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { filterByQuery } from '@/lib/search-filter';
import { sanitizeRichHtml } from '@/lib/crypto';
import { ApprovalChainWidget } from '@/components/approval/ApprovalChain';
import FinanceRequestWorkflow from '@/components/modules/FinanceRequestWorkflow';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import { ChangeHistory } from '@/components/approvals/ChangeHistory';
import { openOutOfOffice } from '@/lib/approval-ui';

const EQUIP_CATS: { icon: string; label: string; items: string[] }[] = [
  { icon: '', label: 'Climbing Equipment', items: ['Helmets', 'Harnesses', 'Ropes (Static / Dynamic)', 'Carabiners', 'Belay Devices', 'Quickdraws', 'Climbing Shoes', 'Chalk Bags'] },
  { icon: '', label: 'Trekking & Outdoor Gear', items: ['Backpacks', 'Tents', 'Sleeping Bags', 'Mats', 'Trekking Poles', 'Torches / Headlamps'] },
  { icon: '', label: 'Safety Equipment', items: ['First Aid Kits', 'Safety Locks', 'Emergency Ropes', 'Rescue Kits', 'Reflective Jackets'] },
  { icon: '', label: 'Communication & Tracking', items: ['Walkie Talkies', 'GPS Devices', 'Radio Units', 'Emergency Beacons'] },
  { icon: '', label: 'Support Equipment', items: ['Tool Kits', 'Repair Kits', 'Batteries / Power Banks', 'Water Containers'] },
];

const STOCK_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  Available: { label: 'In Stock', color: '#1F6E43', bg: '#ddfce6' },
  'Low Stock': { label: 'Low Stock', color: '#914103', bg: '#fcf4c7' },
  'Out of Stock': { label: 'Out of Stock', color: '#A32A22', bg: '#fee3de' },
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

const DEPT_MAP: Record<string, string> = {
  administration: 'Administration', strategy: 'Strategy & Innovation',
  finance: 'Finance & Accounts', hr: 'Human Resources',
  assets: 'Asset Management', permits: 'Permit Management',
  marketing: 'Marketing & Events', it: 'IT & System Admin',
  destination: 'Destination Admin', rangers: 'Ranger Operations',
  exploration: 'Exploration Office', training: 'Training Management',
  projects: 'Project Management', documents: 'Document Management',
  oracle: 'Oracle ERP Sync', support: 'Support', management: 'Management',
};

const STATUS_FLOW = [
  'Pending Department Approval', 'Pending GM Approval', 'Assigned', 'In Progress',
  'Pending Final Approval', 'Completed', 'Invoice Approved', 'Closed',
  'Rejected', 'On Hold', 'Under Review', 'Reopened',
];

const priorityColor = (p: string) => {
  const m: Record<string, string> = { Low: '#7A3B13', Medium: '#B8AD72', High: '#C46A34', Urgent: '#A32A22' };
  return m[p] || '#888';
};

  const statusBadge = (s: string) => {
    const m: Record<string, string> = {
      'Pending Department Approval': 'tag-pending', 'Pending GM Approval': 'tag-pending',
      Assigned: 'tag-progress',
      'In Progress': 'tag-progress', 'Pending Final Approval': 'tag-pending',
      Completed: 'tag-completed', 'Invoice Approved': 'tag-completed', Closed: 'tag-draft', Rejected: 'tag-rejected',
      'On Hold': 'tag-draft', 'Under Review': 'tag-pending', Reopened: 'tag-pending',
      'Payment Completed': 'tag-completed',
    };
    return <span className={`status-tag ${m[s] || 'tag-draft'}`}>{s}</span>;
  };

export default function Requests() {
  const {
    currentUser, requests, notifications, openReqModal,
    updateRequest, addComment, addNotification, addAuditLog,
    markNotifRead, markAllNotifRead, lang, focusRequestId, setFocusRequestId, setActiveModule,
  } = useERP();

  const [tab, setTab] = useState<'mine' | 'assigned' | 'approvals' | 'dept' | 'progress' | 'onhold' | 'completed' | 'closed' | 'finance' | 'reports' | 'calendar'>('mine');

  const canViewRequest = (req: ERPRequest) => {
    if (!currentUser) return false;
    if (currentUser.role === 'Super Admin') return true;
    if (req.submittedBy === currentUser.username) return true;
    if (req.assignedOfficer === currentUser.username) return true;
    if (currentUser.role === 'Manager' || currentUser.role === 'Super Admin') {
      if (DEPT_TO_MODULE[currentUser.dept] === req.targetDept) return true;
    }
    return false;
  };

  const [viewReq, setViewReq] = useState<ERPRequest | null>(null);

  const openViewReq = (req: ERPRequest) => {
    if (canViewRequest(req)) setViewReq(req);
  };
  const [filterStatus, setFilterStatus] = useState('');
  const [query, setQuery] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [commentText, setCommentText] = useState('');
  const [linkedLetter, setLinkedLetter] = useState<any | null>(null);
  const [letterheadLogo, setLetterheadLogo] = useState('');
  const [actionComment, setActionComment] = useState('');
  const [letterRejectReason, setLetterRejectReason] = useState('');
  const [letterChangeComment, setLetterChangeComment] = useState('');

  // Load linked letter for Letter Approval requests
  useEffect(() => {
    if (viewReq?.category === 'Letter Approval') {
      const letterId = viewReq.notes?.replace('LINKED_LETTER:', '');
      if (letterId) {
        try {
          const letters = JSON.parse(localStorage.getItem('adv_letters') || '[]');
          const found = letters.find((l: any) => l.id === letterId);
          setLinkedLetter(found && (!found.isConfidential || canViewConfidential(currentUser?.role)) ? found : null);
        } catch { setLinkedLetter(null); }
      } else setLinkedLetter(null);
    } else setLinkedLetter(null);
  }, [viewReq, currentUser?.role]);
  useEffect(() => {
    const cached = (() => { try { return localStorage.getItem('adv_letterhead_logo') || ''; } catch { return ''; } })();
    if (cached) { setLetterheadLogo(cached); return; }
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
  }, []);
  const [editMode, setEditMode] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [actionFile, setActionFile] = useState('');
  const [lpoFile, setLpoFile] = useState<{ name: string; data: string } | null>(null);

  // Open request from notification
  useEffect(() => {
    if (focusRequestId) {
      let req = requests.find(r => r.id === focusRequestId);
      // If not found by direct ID, check if it's a linked letter ID
      if (!req) req = requests.find(r => r.notes === `LINKED_LETTER:${focusRequestId}`);
      if (req) { setTab('mine'); setViewReq(req); }
      setFocusRequestId('');
    }
  }, [focusRequestId]);

  // ─── LPO Workflow state ───
  const [showLpoForm, setShowLpoForm] = useState(false);
  const [lpoSupplier, setLpoSupplier] = useState('');
  const [lpoDate, setLpoDate] = useState('');
  const [lpoItems, setLpoItems] = useState<{ description: string; qty: number; unitPrice: number }[]>([{ description: '', qty: 1, unitPrice: 0 }]);
  const [lpoSignedDoc, setLpoSignedDoc] = useState<{ name: string; data: string } | null>(null);
  const [lpoSupportDocs, setLpoSupportDocs] = useState<{ name: string; data: string }[]>([]);
  // Generic finance document form state (for non-LPO types)
  const [showFinDocForm, setShowFinDocForm] = useState(false);
  const [finDocFormSupplier, setFinDocFormSupplier] = useState('');
  const [finDocFormAmount, setFinDocFormAmount] = useState(0);
  const [finDocFormItems, setFinDocFormItems] = useState<{ description: string; qty: number; unitPrice: number }[]>([{ description: '', qty: 1, unitPrice: 0 }]);
  const [finDocFormReceipt, setFinDocFormReceipt] = useState<{ name: string; data: string } | null>(null);
  const [finDocFormJustification, setFinDocFormJustification] = useState('');
  const [finDocFormCategory, setFinDocFormCategory] = useState('');
  // Invoice form state
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);
  const [invNumber, setInvNumber] = useState('');
  const [invDate, setInvDate] = useState('');
  const [invSupplier, setInvSupplier] = useState('');
  const [invAmount, setInvAmount] = useState(0);
  const [invDoc, setInvDoc] = useState<{ name: string; data: string } | null>(null);
  // Finance invoice review state
  const [showInvReview, setShowInvReview] = useState(false);
  const [invReviewComment, setInvReviewComment] = useState('');
  const [previewDoc, setPreviewDoc] = useState<{ src: string; name: string } | null>(null);
  const [paymentRef, setPaymentRef] = useState('');

  // Equipment Categories state
  const [showEquipCats, setShowEquipCats] = useState(false);
  const [equipSearch, setEquipSearch] = useState('');
  const [activeEquipCat, setActiveEquipCat] = useState<string | null>(null);
  const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set(EQUIP_CATS.map(c => c.label)));
  const [selectedEquip, setSelectedEquip] = useState<Record<string, { qty: number; notes: string }>>({});
  const [equipPriority, setEquipPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');
  const [equipPurpose, setEquipPurpose] = useState('');
  const [equipTripName, setEquipTripName] = useState('');
  const [equipAttach, setEquipAttach] = useState<{ name: string; data: string } | null>(null);
  const [categoryStock, setCategoryStock] = useState<Record<string, string>>(() => {
    const stock: Record<string, string> = {};
    EQUIP_CATS.forEach(cat => cat.items.forEach(item => { stock[item] = Math.random() > 0.2 ? 'Available' : Math.random() > 0.5 ? 'Low Stock' : 'Out of Stock'; }));
    return stock;
  });

  const toggleCat = (label: string) => {
    setExpandedCats(prev => { const n = new Set(prev); n.has(label) ? n.delete(label) : n.add(label); return n; });
  };

  const toggleSelectAll = (catLabel: string, items: string[]) => {
    const catItems = items.filter(i => !equipSearch || i.toLowerCase().includes(equipSearch.toLowerCase()));
    const allSelected = catItems.every(i => selectedEquip[i]);
    setSelectedEquip(prev => {
      const n = { ...prev };
      if (allSelected) catItems.forEach(i => delete n[i]);
      else catItems.forEach(i => { if (!n[i]) n[i] = { qty: 1, notes: '' }; });
      return n;
    });
  };

  const toggleItem = (item: string) => {
    setSelectedEquip(prev => {
      const n = { ...prev };
      if (n[item]) delete n[item];
      else n[item] = { qty: 1, notes: '' };
      return n;
    });
  };

  const updateItemQty = (item: string, qty: number) => {
    setSelectedEquip(prev => prev[item] ? { ...prev, [item]: { ...prev[item], qty: Math.max(1, qty) } } : prev);
  };

  const updateItemNotes = (item: string, notes: string) => {
    setSelectedEquip(prev => prev[item] ? { ...prev, [item]: { ...prev[item], notes } } : prev);
  };

  const selectedCount = Object.keys(selectedEquip).length;
  const selectedTotalQty = Object.values(selectedEquip).reduce((s, v) => s + v.qty, 0);
  const equipFilteredCats = useMemo(() => EQUIP_CATS.map(cat => ({
    ...cat,
    items: cat.items.filter(i => !equipSearch || i.toLowerCase().includes(equipSearch.toLowerCase())),
  })).filter(cat => !equipSearch || cat.items.length > 0), [equipSearch]);

  const handleCreateEquipRequest = () => {
    if (selectedCount === 0 || !currentUser) return;
    openReqModal();
    setShowEquipCats(false);
    setSelectedEquip({});
    setEquipPurpose('');
    setEquipTripName('');
    setEquipAttach(null);
  };

  const handleEquipAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setEquipAttach({ name: f.name, data: reader.result as string });
    reader.readAsDataURL(f);
  };

  const myRequests = requests.filter(r => r.submittedBy === currentUser?.username);
  const assignedToMe = requests.filter(r => r.assignedOfficer === currentUser?.username && r.submittedBy !== currentUser?.username && !['Completed', 'Closed', 'Rejected'].includes(r.status));
  // Out of office (B4): the people whose approvals I cover today.
  const coveringFor = useCoveringFor(currentUser?.username);
  const actingAs = currentUser ? [currentUser, ...coveringFor] : [];
  /** Department-manager approval of `targetDept`, for me or someone I cover for. */
  const canDeptApprove = (targetDept: string) => actingAs.some(u =>
    (u.role === 'Manager' || u.role === 'Super Admin') && (u.role === 'Super Admin' || DEPT_TO_MODULE[u.dept || ''] === targetDept));
  const pendingApprovals = requests.filter(r => {
    if (!currentUser) return false;
    // No self-approval: your own request waits for someone else.
    if (r.submittedBy === currentUser.username && currentUser.role !== 'Super Admin') return false;
    const isDeptApproval = r.status === 'Pending Department Approval';
    const isFinalApproval = r.status === 'Pending Final Approval';
    const isDeptMgr = actingAs.some(u => (u.role === 'Manager' || u.role === 'Super Admin') && DEPT_TO_MODULE[u.dept] === r.targetDept);
    const submitterUser = USERS.find(u => u.username === r.submittedBy);
    const isSubmitterMgr = submitterUser ? actingAs.some(u => getManager(submitterUser)?.username === u.username) : false;
    const isSuperAdmin = currentUser.role === 'Super Admin';
    const needsDeptHead = r.deptHeadApproval === 'Pending' && (isDeptMgr || isSuperAdmin);
    const needsGM = (r.managerApproval === 'Pending' || r.managerApproval === null) && r.deptHeadApproval === 'Approved' && isSuperAdmin;
    return (isDeptApproval && (isDeptMgr || isSuperAdmin)) || (isFinalApproval && (isSubmitterMgr || isSuperAdmin)) || needsDeptHead || needsGM;
  });
  const deptRequests = requests.filter(r => {
    if (!currentUser) return false;
    if (currentUser.role === 'Super Admin') return true;
    return DEPT_TO_MODULE[currentUser.dept || ''] === r.targetDept;
  });
  const inProgressReqs = requests.filter(r =>
    r.status === 'In Progress' && (r.submittedBy === currentUser?.username || r.assignedOfficer === currentUser?.username)
  );
  const onHoldReqs = requests.filter(r =>
    r.status === 'On Hold' && (r.submittedBy === currentUser?.username || r.assignedOfficer === currentUser?.username)
  );
  const completedReqs = requests.filter(r =>
    r.status === 'Completed' && (r.submittedBy === currentUser?.username || r.assignedOfficer === currentUser?.username)
  );
  const closedReqs = requests.filter(r =>
    r.status === 'Closed' && (r.submittedBy === currentUser?.username || r.assignedOfficer === currentUser?.username)
  );

  const addHistoryEntry = (action: string, details?: string) => ({
    action, user: currentUser!.username, userName: currentUser!.name,
    date: now(), details: actionNote ? `${details} — ${actionNote}` : details,
  });

  const clearAction = () => { setActionNote(''); setActionFile(''); };
  const baseFiltered = tab === 'mine' ? myRequests : tab === 'assigned' ? assignedToMe : tab === 'approvals' ? pendingApprovals : tab === 'dept' ? deptRequests : tab === 'progress' ? inProgressReqs : tab === 'onhold' ? onHoldReqs : tab === 'completed' ? completedReqs : tab === 'closed' ? closedReqs : [];
  const filtered = baseFiltered.filter(r => {
    if (filterStatus && r.status !== filterStatus) return false;
    if (filterPriority && r.priority !== filterPriority) return false;
    if (filterDept) {
      const deptLabel = DEPT_MAP[r.targetDept] || r.targetDept;
      if (!deptLabel.toLowerCase().includes(filterDept.toLowerCase())) return false;
    }
    return true;
  });
  /* The bar's search drives the list on screen and its download. The finance
     tab owns its own register, so it keeps the download it already registers. */
  const shown = filterByQuery(filtered, query);
  useFinanceReport(() => financeReport('Requests', shown, [
    ['Reference', 'id'], ['Title', 'title'], ['Category', 'category'], ['Priority', 'priority'],
    ['Status', 'status'], ['Requester', 'submittedName'], ['Department', r => DEPT_MAP[r.targetDept] || r.targetDept],
    ['Submitted', 'date'], ['Due', 'dueDate'],
  ]), tab !== 'finance');

  const myNotifs = notifications.filter(n => n.user === currentUser?.username && !n.read);
  const userList = USERS.filter(u => u.username !== currentUser?.username);
  const finSummary = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('fin_summary_v1') || '{}'); } catch { return {}; }
  }, [tab]);
  const finLpos = useMemo(() => {
    const fromReqs = requests.filter(r => r.targetDept === 'finance' && ((r as any).lpoNumber || (r as any).finDocType));
    const fromLegacy = (() => { try { return JSON.parse(localStorage.getItem('fin_lpos_v2') || '[]'); } catch { return []; } })();
    return { fromReqs, fromLegacy };
  }, [tab, requests]);

  const [assignOfficer, setAssignOfficer] = useState('');
  const [finalApprover, setFinalApprover] = useState('');
  const [transferDept, setTransferDept] = useState('');
  const [rejectTarget, setRejectTarget] = useState<ERPRequest | null>(null);
  const [rejectAction, setRejectAction] = useState<'dept' | 'officer' | 'additional' | 'final'>('dept');
  const [rejectRemarks, setRejectRemarks] = useState('');
  const openRejectModal = (req: ERPRequest, action: 'dept' | 'officer' | 'additional' | 'final') => {
    setRejectTarget(req);
    setRejectAction(action);
    setRejectRemarks('');
  };
  const confirmReject = () => {
    if (!rejectTarget) return;
    const remarks = rejectRemarks.trim() || 'No remarks provided';
    switch (rejectAction) {
      case 'dept': handleDeptReject(rejectTarget, remarks); break;
      case 'officer': handleOfficerReject(rejectTarget, remarks); break;
      case 'additional': handleRejectAdditional(rejectTarget, remarks); break;
      case 'final': handleRejectFinal(rejectTarget, remarks); break;
    }
    setRejectTarget(null);
    setViewReq(null);
  };

  // ─── Letter Approval handlers ───
  const approveLinkedLetter = (req: ERPRequest) => {
    const letterId = req.notes?.replace('LINKED_LETTER:', '');
    if (!letterId) return;
    try {
      const allLetters = JSON.parse(localStorage.getItem('adv_letters') || '[]');
      const idx = allLetters.findIndex((l: any) => l.id === letterId);
      if (idx === -1 || !canReviewOfficialLetter(allLetters[idx], currentUser)) return;
      allLetters[idx] = { ...allLetters[idx], status: 'Approved', approvedBy: currentUser?.name, approvalDate: now() };
      localStorage.setItem('adv_letters', JSON.stringify(allLetters));
      updateRequest(req.id, { status: 'Approved', managerApproval: 'Approved', deptHeadApproval: 'Approved', resolvedDate: now() } as any);
      addNotification({ message: `Letter "${allLetters[idx].subject || 'Untitled'}" (${allLetters[idx].letterNo}) approved by ${currentUser?.name}`, user: allLetters[idx].createdBy, read: false, date: now(), requestId: letterId, type: 'letters' });
      const adminUsers = USERS.filter(u => ['admin', 'Super Admin'].includes(u.role));
      adminUsers.forEach(au => addNotification({ message: `Letter "${allLetters[idx].subject || 'Untitled'}" (${allLetters[idx].letterNo}) approved — ready for processing`, user: au.username, read: false, date: now(), requestId: letterId, type: 'letters' }));
      setLinkedLetter(allLetters[idx]);
      setViewReq(null);
    } catch (e) { console.warn('Failed to approve letter', e); }
  };

  const rejectLinkedLetter = (req: ERPRequest, reason: string) => {
    const letterId = req.notes?.replace('LINKED_LETTER:', '');
    if (!letterId || !reason.trim()) return;
    try {
      const allLetters = JSON.parse(localStorage.getItem('adv_letters') || '[]');
      const idx = allLetters.findIndex((l: any) => l.id === letterId);
      if (idx === -1 || !canReviewOfficialLetter(allLetters[idx], currentUser)) return;
      allLetters[idx] = { ...allLetters[idx], status: 'Rejected', rejectionReason: reason.trim() };
      localStorage.setItem('adv_letters', JSON.stringify(allLetters));
      updateRequest(req.id, { status: 'Rejected', managerApproval: 'Rejected', resolvedDate: now() } as any);
      addNotification({ message: `Letter "${allLetters[idx].subject || 'Untitled'}" (${allLetters[idx].letterNo}) was rejected. Reason: ${reason.trim()}`, user: allLetters[idx].createdBy, read: false, date: now(), requestId: letterId, type: 'letters' });
      setLinkedLetter(null);
      setViewReq(null);
    } catch (e) { console.warn('Failed to reject letter', e); }
  };

  const requestLetterChanges = (req: ERPRequest, comment: string) => {
    const letterId = req.notes?.replace('LINKED_LETTER:', '');
    if (!letterId || !comment.trim()) return;
    try {
      const allLetters = JSON.parse(localStorage.getItem('adv_letters') || '[]');
      const idx = allLetters.findIndex((l: any) => l.id === letterId);
      if (idx === -1 || !canReviewOfficialLetter(allLetters[idx], currentUser)) return;
      allLetters[idx] = { ...allLetters[idx], status: 'Returned for Correction', revisionComment: comment.trim(), requestedBy: currentUser?.name };
      localStorage.setItem('adv_letters', JSON.stringify(allLetters));
      updateRequest(req.id, { status: 'Returned for Correction' } as any);
      addNotification({ message: `Letter "${allLetters[idx].subject || 'Untitled'}" (${allLetters[idx].letterNo}) needs changes. Comment: ${comment.trim()}`, user: allLetters[idx].createdBy, read: false, date: now(), requestId: letterId, type: 'letters' });
      setLinkedLetter(null);
      setViewReq(null);
    } catch (e) { console.warn('Failed to request changes', e); }
  };

  const handleDeptApprove = (req: ERPRequest) => {
    const officer = assignOfficer || req.assignedOfficer || currentUser?.username;
    if (!officer) return;
    const officerUser = USERS.find(u => u.username === officer);
    if (!officerUser) return;
    const details = `Approved by ${currentUser!.name}, assigned to ${officerUser.name}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Assigned', details)];
    updateRequest(req.id, { status: 'Assigned', assignedOfficer: officer, officerName: officerUser.name, assignedTo: officer, assignedName: officerUser.name, deptHeadApproval: 'Approved', managerApproval: 'Approved', history });
    addNotification({ message: `Request "${req.title}" assigned to you`, user: officer, read: false, date: now(), requestId: req.id });
    addNotification({ message: `Your request "${req.title}" was approved and assigned`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'Department Approved & Assigned', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
    setAssignOfficer('');
  };

  const handleDeptReject = (req: ERPRequest, remarks: string) => {
    const details = `Rejected by department manager ${currentUser!.name}. Remarks: ${remarks}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Rejected', details)];
    updateRequest(req.id, { status: 'Rejected', managerApproval: 'Rejected', resolvedDate: now(), history });
    addNotification({ message: `Your request "${req.title}" was rejected. Remarks: ${remarks}`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'Department Rejected', module: 'Requests', ip: '127.0.0.1' });
    if (remarks) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: `Rejection remarks: ${remarks}`, date: now() });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handleOfficerAccept = (req: ERPRequest) => {
    const details = `${currentUser!.name} accepted the assignment` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('In Progress', details)];
    updateRequest(req.id, { status: 'In Progress', history });
    addNotification({ message: `${currentUser!.name} accepted request "${req.title}"`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'Accepted Assignment', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handleOfficerReject = (req: ERPRequest, remarks: string) => {
    const details = `${currentUser!.name} rejected the assignment. Remarks: ${remarks}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Rejected', details)];
    updateRequest(req.id, { status: 'Pending Department Approval', assignedOfficer: null, officerName: '', assignedTo: null, assignedName: '', history });
    addNotification({ message: `${currentUser!.name} rejected assignment for "${req.title}". Remarks: ${remarks}`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    // Notify department manager
    const deptMgr = USERS.find(u => DEPT_TO_MODULE[u.dept] === req.targetDept && (u.role === 'Manager' || u.role === 'Super Admin'));
    if (deptMgr) addNotification({ message: `Assignment rejected for "${req.title}" by ${currentUser!.name}. Remarks: ${remarks}`, user: deptMgr.username, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'Rejected Assignment', module: 'Requests', ip: '127.0.0.1' });
    if (remarks) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: `Rejection remarks: ${remarks}`, date: now() });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handleEditRequest = (req: ERPRequest) => {
    setEditTitle(req.title);
    setEditDesc(req.description || '');
    setEditMode(true);
  };

  const handleSaveEdit = (req: ERPRequest) => {
    const history = [...(req.history || []), addHistoryEntry('Edited', 'Request title/description updated')];
    updateRequest(req.id, { title: editTitle, description: editDesc, history });
    setEditMode(false);
    addAuditLog({ user: currentUser!.username, action: 'Edited Request', module: 'Requests', ip: '127.0.0.1' });
  };

  const handleMarkUnderReview = (req: ERPRequest) => {
    const details = `${currentUser!.name} marked as under review` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Under Review', details)];
    updateRequest(req.id, { status: 'Under Review', history });
    addAuditLog({ user: currentUser!.username, action: 'Marked Under Review', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handlePutOnHold = (req: ERPRequest) => {
    const details = `${currentUser!.name} put request on hold` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('On Hold', details)];
    updateRequest(req.id, { status: 'On Hold', history });
    addAuditLog({ user: currentUser!.username, action: 'Request On Hold', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handleResume = (req: ERPRequest) => {
    const details = `${currentUser!.name} resumed the request` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('In Progress', details)];
    updateRequest(req.id, { status: 'In Progress', history });
    addAuditLog({ user: currentUser!.username, action: 'Resumed Request', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handlePendingAddApproval = (req: ERPRequest) => {
    const details = `${currentUser!.name} requested additional approval` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Pending Additional Approval', details)];
    updateRequest(req.id, { status: 'Pending Additional Approval', history });
    addAuditLog({ user: currentUser!.username, action: 'Requested Additional Approval', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handleApproveAdditional = (req: ERPRequest) => {
    const details = `${currentUser!.name} approved additional approval` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('In Progress', details)];
    updateRequest(req.id, { status: 'In Progress', history });
    addAuditLog({ user: currentUser!.username, action: 'Approved Additional', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handleRejectAdditional = (req: ERPRequest, remarks: string) => {
    const details = `${currentUser!.name} rejected additional approval. Remarks: ${remarks}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Rejected', details)];
    updateRequest(req.id, { status: 'Rejected', resolvedDate: now(), history });
    addNotification({ message: `Request "${req.title}" was rejected. Remarks: ${remarks}`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'Rejected Additional', module: 'Requests', ip: '127.0.0.1' });
    if (remarks) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: `Rejection remarks: ${remarks}`, date: now() });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handleUpdateProgress = (req: ERPRequest, pct: number) => {
    const details = `Progress updated to ${pct}%` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Progress Update', details)];
    updateRequest(req.id, { progress: pct, history });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handleTransferDept = (req: ERPRequest) => {
    if (!transferDept) return;
    const newManager = USERS.find(u => DEPT_TO_MODULE[u.dept] === transferDept && u.role === 'Manager');
    const details = `Transferred to ${transferDept} by ${currentUser!.name}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Department Transfer', details)];
    updateRequest(req.id, { targetDept: transferDept, managerName: newManager?.name || '—', status: 'Pending Department Approval', assignedOfficer: null, officerName: '', assignedTo: null, assignedName: '', history });
    addNotification({ message: `Request "${req.title}" transferred to ${transferDept}`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    if (newManager) addNotification({ message: `Request "${req.title}" needs your approval`, user: newManager.username, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'Transferred Department', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
    setTransferDept('');
  };

  const handleSubmitForApproval = (req: ERPRequest, targetUser?: string) => {
    const target = targetUser || finalApprover || getManager(USERS.find(u => u.username === req.submittedBy)!)?.username || '';
    const targetName = USERS.find(u => u.username === target)?.name || target;
    const details = `${currentUser!.name} submitted for final approval to ${targetName}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Pending Final Approval', details)];
    updateRequest(req.id, { status: 'Pending Final Approval', history });
    if (target) addNotification({ message: `Request "${req.title}" is ready for your approval`, user: target, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'Submitted for Final Approval', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
    setFinalApprover('');
  };

  const handleApproveFinal = (req: ERPRequest) => {
    const details = `${currentUser!.name} approved final` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Completed', details)];
    updateRequest(req.id, { status: 'Completed', managerApproval: 'Approved', resolvedDate: now(), history });
    addNotification({ message: `Your request "${req.title}" has been approved and completed`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'Final Approval', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    routeFinanceRequest(req);
    clearAction();
  };

  const handleRejectFinal = (req: ERPRequest, remarks: string) => {
    const details = `${currentUser!.name} rejected final approval. Remarks: ${remarks}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('In Progress', details)];
    updateRequest(req.id, { status: 'In Progress', history });
    addNotification({ message: `Request "${req.title}" needs more work. Remarks: ${remarks}`, user: req.assignedOfficer || req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'Rejected Final Approval', module: 'Requests', ip: '127.0.0.1' });
    if (remarks) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: `Rejection remarks: ${remarks}`, date: now() });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  /* Finance acts on the request itself, in its own registers.
   *
   * This function used to fabricate an empty LPO, purchase requisition, petty
   * cash entry, budget line or supplier invoice in this browser's localStorage
   * whenever a request was approved. Those records had no amount, were visible
   * only to the person who approved, and duplicated the real documents Finance
   * raises in Procurement, LPO Documents, Petty Cash and Budgets. Deleting the
   * fabrication changes nothing a user could see working; it stops a second,
   * invisible set of finance records from being created.
   *
   * Raising the document automatically from here is deliberately NOT done yet:
   * the Requests screen still keeps its own LPO form (handleSaveLpo), and the
   * two must be merged in one reviewed change rather than half-migrated in the
   * dark. See docs/erp-professional-audit.md, item R-1.
   */
  const routeFinanceRequest = (_req: ERPRequest) => {};

  // ─── Finance Workflow Handlers ───
  const isFinance = currentUser?.dept === 'Finance' || currentUser?.role === 'Super Admin';
  const finDocType = useMemo(() => {
    const cat = viewReq?.category || '';
    if (cat === 'LPO Request') return 'LPO';
    if (['Purchase Requisition', 'Service Purchase Request', 'Asset Purchase Request'].includes(cat)) return 'Purchase';
    if (['Payment Request', 'Expense Reimbursement', 'Advance Payment Request'].includes(cat)) return 'Payment';
    if (['Budget Request', 'Budget Transfer', 'Budget Approval'].includes(cat)) return 'Budget';
    if (cat === 'Supplier Invoice') return 'Invoice';
    if (cat === 'Petty Cash Request') return 'Petty Cash';
    return 'Document';
  }, [viewReq?.category]);
  const finDocLabels: Record<string, string> = { LPO: 'LPO', Purchase: 'Purchase Request', Payment: 'Payment Voucher', Budget: 'Budget Entry', Invoice: 'Supplier Invoice', 'Petty Cash': 'Petty Cash Voucher', Document: 'Finance Document' };
  const finDocLabel = finDocLabels[finDocType] || 'Finance Document';
  const lpoInfo = (req: ERPRequest) => (req as any);
  const addLpoHistory = (req: ERPRequest, action: string, details: string) => {
    const h = (req as any).lpoHistory || [];
    return [...h, { action, user: currentUser!.username, userName: currentUser!.name, date: now(), details }];
  };

  const handleSaveLpo = (req: ERPRequest) => {
    if (!currentUser || !lpoSupplier || !lpoItems.some(i => i.description)) return;
    const items = lpoItems.filter(i => i.description).map(i => ({ ...i, total: i.qty * i.unitPrice }));
    const total = items.reduce((s, i) => s + i.total, 0);
    const lpoDt = new Date().toLocaleString();
    // Find existing fin_lpos_v2 entry (created by routeFinanceRequest) and reuse its ID
    let existingLpoId = '';
    try {
      const lpos = JSON.parse(localStorage.getItem('fin_lpos_v2') || '[]');
      const existing = lpos.find((l: any) => l.description === req.title);
      if (existing) existingLpoId = existing.id;
    } catch {}
    const lpoNum = existingLpoId || `LPO-${Date.now()}`;
    const history = addLpoHistory(req, 'LPO Created', `LPO ${lpoNum} created for ${lpoSupplier}, total AED ${total}`);
    const lpoHistory = [...(req.history || []), ...history];
    const updates: any = {
      lpoNumber: lpoNum, lpoSupplier, lpoDate: lpoDt, lpoItems: items, lpoTotal: total,
      lpoSignedDoc: lpoSignedDoc?.data || '', lpoSignedDocName: lpoSignedDoc?.name || '',
      lpoSupportingDocs: lpoSupportDocs || [],
      lpoStatus: 'Created', lpoCreatedBy: currentUser.name, lpoCreatedDate: now(),
      lpoHistory: history, lpoDownloadedBy: '', lpoDownloadedDate: '',
      invStatus: 'None',
      history: lpoHistory,
    };
    updateRequest(req.id, updates);
    setViewReq({ ...req, ...updates, history: lpoHistory } as any);
    // Sync to fin_lpos_v2 for LPO Management visibility — update existing entry or create new
    try {
      const lpos = JSON.parse(localStorage.getItem('fin_lpos_v2') || '[]');
      const existingIdx = lpos.findIndex((l: any) => l.description === req.title);
      const lpoEntry: any = {
        id: lpoNum, supplier: lpoSupplier, description: req.title, amount: total,
        status: 'LPO Created', date: now().slice(0, 10), dept: req.submittedDept || '',
        category: req.category || 'Procurement', invoiceNo: '', priority: req.priority || 'Medium',
        attachments: lpoSupportDocs.map(d => ({ name: d.name, size: 0, category: 'Supporting', dataUrl: d.data })),
        createdBy: currentUser.name, approvedByManager: '', approvedByFinance: '',
        managerApproval: 'Pending', financeApproval: 'Pending', paymentStatus: 'Pending',
        closedDate: '', files: [{ name: lpoSignedDoc?.name || '', size: 0, type: 'pdf' }],
        invDoc: '', invDocName: '', invoiceStatus: '', invoiceApprovedBy: '', invoiceApprovedDate: '',
        finDocType: 'LPO',
      };
      if (existingIdx >= 0) {
        lpos[existingIdx] = { ...lpos[existingIdx], ...lpoEntry };
      } else {
        lpos.unshift(lpoEntry);
      }
      localStorage.setItem('fin_lpos_v2', JSON.stringify(lpos));
    } catch {}
    addNotification({ message: `LPO ${lpoNum} created for "${req.title}"`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser.username, action: 'Create LPO', module: 'Requests', ip: '127.0.0.1' });
    recalcFinSummary();
    setShowLpoForm(false); setLpoSupplier(''); setLpoDate(''); setLpoItems([{ description: '', qty: 1, unitPrice: 0 }]); setLpoSignedDoc(null); setLpoSupportDocs([]);
  };

  const handleSaveFinDoc = (req: ERPRequest) => {
    if (!currentUser) return;
    const items = finDocFormItems.filter(i => i.description).map(i => ({ ...i, total: i.qty * i.unitPrice }));
    const total = finDocFormAmount || items.reduce((s, i) => s + i.total, 0);
    const docNum = `${finDocType}-${Date.now()}`;
    let existingId = '';
    try {
      const lpos = JSON.parse(localStorage.getItem('fin_lpos_v2') || '[]');
      const existing = lpos.find((l: any) => l.description === req.title);
      if (existing) existingId = existing.id;
    } catch {}
    const finalDocNum = existingId || docNum;
    const history = addLpoHistory(req, `${finDocLabel} Created`, `${finDocLabel} ${finalDocNum} created, total AED ${total}`);
    const lpoHistory = [...(req.history || []), ...history];
    const updates: any = {
      lpoNumber: finalDocNum, lpoSupplier: finDocFormSupplier, lpoDate: new Date().toLocaleString(),
      lpoItems: items, lpoTotal: total,
      lpoSignedDoc: finDocFormReceipt?.data || '', lpoSignedDocName: finDocFormReceipt?.name || '',
      lpoSupportingDocs: [],
      lpoStatus: 'Created', lpoCreatedBy: currentUser.name, lpoCreatedDate: now(),
      lpoHistory: history, lpoDownloadedBy: '', lpoDownloadedDate: '',
      invStatus: 'None', finDocType, finDocJustification: finDocFormJustification, finDocCategory: finDocFormCategory,
      history: lpoHistory,
    };
    updateRequest(req.id, updates);
    setViewReq({ ...req, ...updates, history: lpoHistory } as any);
    try {
      const lpos = JSON.parse(localStorage.getItem('fin_lpos_v2') || '[]');
      const existingIdx = lpos.findIndex((l: any) => l.description === req.title);
      const entry: any = {
        id: finalDocNum, supplier: finDocFormSupplier, description: req.title, amount: total,
        status: 'Document Created', date: now().slice(0, 10), dept: req.submittedDept || '',
        category: finDocType, invoiceNo: '', priority: req.priority || 'Medium',
        attachments: [], createdBy: currentUser.name, approvedByManager: '', approvedByFinance: '',
        managerApproval: 'Pending', financeApproval: 'Pending', paymentStatus: 'Pending',
        closedDate: '', files: [{ name: finDocFormReceipt?.name || '', size: 0, type: 'pdf' }],
        invDoc: '', invDocName: '', invoiceStatus: '', invoiceApprovedBy: '', invoiceApprovedDate: '',
        finDocType, finDocJustification: finDocFormJustification, finDocCategory: finDocFormCategory,
      };
      if (existingIdx >= 0) {
        lpos[existingIdx] = { ...lpos[existingIdx], ...entry };
      } else {
        lpos.unshift(entry);
      }
      localStorage.setItem('fin_lpos_v2', JSON.stringify(lpos));
    } catch {}
    addNotification({ message: `${finDocLabel} ${finalDocNum} created for "${req.title}"`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser.username, action: `Create ${finDocLabel}`, module: 'Requests', ip: '127.0.0.1' });
    recalcFinSummary();
    setShowFinDocForm(false); setFinDocFormSupplier(''); setFinDocFormItems([{ description: '', qty: 1, unitPrice: 0 }]); setFinDocFormAmount(0); setFinDocFormReceipt(null); setFinDocFormJustification(''); setFinDocFormCategory('');
  };

  const handleUploadSignedLpo = (req: ERPRequest) => {
    if (!currentUser || !lpoFile) return;
    const history = addLpoHistory(req, 'LPO Uploaded', `Signed LPO "${lpoFile.name}" uploaded`);
    const lpoHistory = [...(req.history || []), ...history];
    const updates: any = {
      lpoSignedDoc: lpoFile.data, lpoSignedDocName: lpoFile.name,
      lpoStatus: 'Uploaded', lpoUploadedBy: currentUser.name, lpoUploadedDate: now(),
      lpoHistory: history, history: lpoHistory,
    };
    updateRequest(req.id, updates);
    setViewReq({ ...req, ...updates, history: lpoHistory } as any);
    // Sync status to fin_lpos_v2
    try {
      const lpos = JSON.parse(localStorage.getItem('fin_lpos_v2') || '[]');
      const idx = lpos.findIndex((l: any) => l.id === lpoInfo(req).lpoNumber);
      if (idx >= 0) { lpos[idx].status = 'LPO Uploaded'; lpos[idx].files = [{ name: lpoInfo(req).lpoSignedDocName || '', size: 0, type: 'pdf' }]; localStorage.setItem('fin_lpos_v2', JSON.stringify(lpos)); }
    } catch {}
    setLpoFile(null);
    addNotification({ message: `Signed LPO for "${req.title}" uploaded`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser.username, action: 'Upload Signed LPO', module: 'Requests', ip: '127.0.0.1' });
  };

  const handleSubmitLpo = (req: ERPRequest) => {
    if (!currentUser) return;
    const history = addLpoHistory(req, 'LPO Submitted', `LPO submitted by ${currentUser.name}`);
    const lpoHistory = [...(req.history || []), ...history];
    const updates: any = {
      lpoStatus: 'Submitted', lpoSubmittedBy: currentUser.name, lpoSubmittedDate: now(),
      lpoHistory: history, history: lpoHistory,
    };
    updateRequest(req.id, updates);
    setViewReq({ ...req, ...updates, history: lpoHistory } as any);
    // Sync status to fin_lpos_v2
    try {
      const lpos = JSON.parse(localStorage.getItem('fin_lpos_v2') || '[]');
      const idx = lpos.findIndex((l: any) => l.id === lpoInfo(req).lpoNumber);
      if (idx >= 0) { lpos[idx].status = 'LPO Available for Download'; localStorage.setItem('fin_lpos_v2', JSON.stringify(lpos)); }
    } catch {}
    addNotification({ message: `LPO for "${req.title}" has been submitted and is ready for download`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser.username, action: 'Submit LPO', module: 'Requests', ip: '127.0.0.1' });
  };

  const handleDownloadLpo = (req: ERPRequest) => {
    if (!currentUser || lpoInfo(req).lpoDownloadedBy) return;
    const history = addLpoHistory(req, 'LPO Downloaded', `LPO downloaded by ${currentUser.name}`);
    const lpoHistory = [...(req.history || []), ...history];
    const updates: any = {
      lpoDownloadedBy: currentUser.name, lpoDownloadedDate: now(),
      lpoHistory: history, history: lpoHistory,
    };
    updateRequest(req.id, updates);
    setViewReq({ ...req, ...updates, history: lpoHistory } as any);
    addAuditLog({ user: currentUser.username, action: 'Download LPO', module: 'Requests', ip: '127.0.0.1' });
  };

  // ─── Finance Summary Helpers ───
  const getFinSummary = () => {
    try { return JSON.parse(localStorage.getItem('fin_summary_v1') || '{}'); } catch { return {}; }
  };
  const updateFinSummary = (updates: Record<string, any>) => {
    try {
      const cur = getFinSummary();
      const next = { ...cur, ...updates, lastUpdated: now() };
      localStorage.setItem('fin_summary_v1', JSON.stringify(next));
    } catch {}
  };
  const recalcFinSummary = () => {
    try {
      const finReqs = requests.filter(r => r.targetDept === 'finance');
      let totalLpos = 0, totalLpoValue = 0, approvedInvoices = 0, rejectedInvoices = 0, pendingInvoices = 0;
      let invoiceValue = 0, paidCount = 0, pendingPayCount = 0, paidAmount = 0, outstandingAmount = 0;
      let totalFinReqs = finReqs.length, pendingFinDocs = 0;
      finReqs.forEach(r => {
        const info = lpoInfo(r);
        if (info.lpoNumber) { totalLpos++; totalLpoValue += Number(info.lpoTotal) || 0; }
        if (!info.lpoNumber && r.status === 'Completed') { pendingFinDocs++; }
        if (info.invNumber) {
          invoiceValue += Number(info.invAmount) || 0;
          if (info.invStatus === 'Approved' || info.invStatus === 'Payment Completed') approvedInvoices++;
          else if (info.invStatus === 'Rejected') rejectedInvoices++;
          else if (info.invStatus === 'Submitted' || info.invStatus === 'Under Review') pendingInvoices++;
        }
        if (r.status === 'Completed' && info.paymentRef) { paidCount++; paidAmount += Number(info.invAmount) || 0; }
        if (r.status === 'Invoice Approved') { pendingPayCount++; outstandingAmount += Number(info.invAmount) || 0; }
      });
      updateFinSummary({
        totalLpos, totalLpoValue, totalApprovedInvoices: approvedInvoices,
        totalRejectedInvoices: rejectedInvoices, pendingInvoiceApprovals: pendingInvoices,
        totalInvoiceValue: invoiceValue, pendingPayments: pendingPayCount,
        completedPayments: paidCount, totalAmountPaid: paidAmount,
        outstandingPaymentAmount: outstandingAmount,
        totalFinanceRequests: totalFinReqs,
      });
    } catch {}
  };

  // ─── Invoice Handlers ───
  const autoInvNumber = () => `INV-${new Date().toISOString().slice(0,19).replace(/[T:-]/g, '')}`;
  const autoInvDate = () => new Date().toISOString().slice(0, 10);

  const handleUploadInvoice = (req: ERPRequest) => {
    if (!currentUser || !invAmount || !invDoc) return;
    const num = invNumber || autoInvNumber();
    const dt = invDate || autoInvDate();
    const history = [...(req.history || []), { action: 'Invoice Uploaded', user: currentUser.username, userName: currentUser.name, date: now(), details: `Invoice ${num} uploaded` }];
    const invHistory = [{ action: 'Invoice Uploaded', user: currentUser.username, userName: currentUser.name, date: now(), details: `Invoice ${num} uploaded` }];
    const updates: any = {
      invNumber: num, invDate: dt, invAmount, invDoc: invDoc.data, invDocName: invDoc.name,
      invStatus: 'Not Submitted', invSubmittedBy: currentUser.name, invSubmittedDate: now(),
      invHistory, history,
    };
    updateRequest(req.id, updates);
    setViewReq({ ...req, ...updates, history } as any);
    addNotification({ message: `Invoice ${num} uploaded for "${req.title}"`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser.username, action: 'Upload Invoice', module: 'Requests', ip: '127.0.0.1' });
    setShowInvoiceForm(false); setInvNumber(''); setInvDate(''); setInvAmount(0); setInvDoc(null);
  };

  const handleSubmitInvoice = (req: ERPRequest) => {
    if (!currentUser) return;
    const history = [...(req.history || []), { action: 'Invoice Submitted', user: currentUser.username, userName: currentUser.name, date: now(), details: `Invoice ${lpoInfo(req).invNumber} submitted to Finance` }];
    const invHistory = [...(lpoInfo(req).invHistory || []), { action: 'Submitted', user: currentUser.username, userName: currentUser.name, date: now(), details: 'Submitted for Finance verification' }];
    const updates: any = { invStatus: 'Submitted', invHistory, history };
    updateRequest(req.id, updates);
    setViewReq({ ...req, ...updates, history } as any);
    // Notify all finance users
    USERS.filter(u => u.dept === 'Finance' || u.role === 'Super Admin').forEach(u =>
      addNotification({ message: `Invoice ${lpoInfo(req).invNumber} needs verification for "${req.title}"`, user: u.username, read: false, date: now(), requestId: req.id })
    );
    addAuditLog({ user: currentUser.username, action: 'Submit Invoice', module: 'Requests', ip: '127.0.0.1' });
  };

  const handleStartInvoiceReview = (req: ERPRequest) => {
    if (!currentUser) return;
    const history = [...(req.history || []), { action: 'Invoice Under Review', user: currentUser.username, userName: currentUser.name, date: now(), details: 'Invoice review started by Finance' }];
    const invHistory = [...(lpoInfo(req).invHistory || []), { action: 'Under Review', user: currentUser.username, userName: currentUser.name, date: now(), details: 'Finance review started' }];
    const updates: any = { invStatus: 'Under Review', invReviewedBy: currentUser.name, invReviewDate: now(), invReviewComment: '', invHistory, history };
    updateRequest(req.id, updates);
    setViewReq({ ...req, ...updates, history } as any);
    addAuditLog({ user: currentUser.username, action: 'Start Invoice Review', module: 'Requests', ip: '127.0.0.1' });
  };

  const handleApproveInvoice = (req: ERPRequest) => {
    if (!currentUser) return;
    const history = [...(req.history || []), { action: 'Invoice Approved', user: currentUser.username, userName: currentUser.name, date: now(), details: `Invoice approved by ${currentUser.name}. Comment: ${invReviewComment || '—'}.` }];
    const invHistory = [...(lpoInfo(req).invHistory || []), { action: 'Approved', user: currentUser.username, userName: currentUser.name, date: now(), details: invReviewComment || 'Approved' }];
    const updates: any = { status: 'Invoice Approved', resolvedDate: now(), invStatus: 'Approved', invApprovedBy: currentUser.name, invApprovedDate: now(), invReviewComment, invHistory, history };
    updateRequest(req.id, updates);
    setViewReq({ ...req, ...updates, history } as any);
    // Update LPO record in localStorage (fin_lpos_v2)
    try {
      const lpos = JSON.parse(localStorage.getItem('fin_lpos_v2') || '[]');
      const lpoIdx = lpos.findIndex((l: any) => l.id === lpoInfo(req).lpoNumber || l.description === req.title);
      if (lpoIdx >= 0) {
        lpos[lpoIdx] = { ...lpos[lpoIdx], invoiceNo: lpoInfo(req).invNumber, invoiceDate: lpoInfo(req).invDate, invoiceAmount: lpoInfo(req).invAmount, invoiceStatus: 'Approved', invoiceApprovedBy: currentUser.name, invoiceApprovedDate: now(), invDoc: lpoInfo(req).invDoc, invDocName: lpoInfo(req).invDocName };
        localStorage.setItem('fin_lpos_v2', JSON.stringify(lpos));
      } else {
        lpos.unshift({ id: `LPO-${Date.now()}`, supplier: lpoInfo(req).lpoSupplier, description: req.title, amount: lpoInfo(req).lpoTotal, status: 'Invoice Approved', date: now().slice(0,10), dept: req.submittedDept, category: 'Procurement', invoiceNo: lpoInfo(req).invNumber, invoiceDate: lpoInfo(req).invDate, invoiceAmount: lpoInfo(req).invAmount, invoiceStatus: 'Approved', invoiceApprovedBy: currentUser.name, invoiceApprovedDate: now(), invDoc: lpoInfo(req).invDoc, invDocName: lpoInfo(req).invDocName, priority: 'Medium', attachments: [], createdBy: lpoInfo(req).lpoCreatedBy, approvedByManager: '', approvedByFinance: currentUser.name, managerApproval: 'Approved', financeApproval: 'Approved', paymentStatus: 'Pending', closedDate: '', files: [] });
        localStorage.setItem('fin_lpos_v2', JSON.stringify(lpos));
      }
    } catch {}
    recalcFinSummary();
    addNotification({ message: `Invoice ${lpoInfo(req).invNumber} approved for "${req.title}"`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser.username, action: 'Invoice Approved', module: 'Requests', ip: '127.0.0.1' });
    setShowInvReview(false); setInvReviewComment('');
  };

  const handleRejectInvoice = (req: ERPRequest) => {
    if (!currentUser || !invReviewComment.trim()) return;
    const history = [...(req.history || []), { action: 'Invoice Rejected', user: currentUser.username, userName: currentUser.name, date: now(), details: `Invoice rejected by ${currentUser.name}. Reason: ${invReviewComment}` }];
    const invHistory = [...(lpoInfo(req).invHistory || []), { action: 'Rejected', user: currentUser.username, userName: currentUser.name, date: now(), details: invReviewComment }];
    const updates: any = { invStatus: 'Rejected', invRejectedBy: currentUser.name, invRejectedDate: now(), invRejectReason: invReviewComment, invHistory, history };
    updateRequest(req.id, updates);
    setViewReq({ ...req, ...updates, history } as any);
    recalcFinSummary();
    addNotification({ message: `Invoice ${lpoInfo(req).invNumber} rejected for "${req.title}". Reason: ${invReviewComment}`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser.username, action: 'Invoice Rejected', module: 'Requests', ip: '127.0.0.1' });
    setShowInvReview(false); setInvReviewComment('');
  };

  const handleMarkPaymentTransferred = (req: ERPRequest) => {
    if (!currentUser || !paymentRef.trim()) return;
    const ref = paymentRef.trim();
    const history = [...(req.history || []), { action: 'Payment Transferred', user: currentUser.username, userName: currentUser.name, date: now(), details: `Payment transferred. Ref: ${ref}` }, { action: 'Completed', user: currentUser.username, userName: currentUser.name, date: now(), details: 'Request completed after payment' }];
    const invHistory = [...(lpoInfo(req).invHistory || []), { action: 'Payment Transferred', user: currentUser.username, userName: currentUser.name, date: now(), details: `Payment ref: ${ref}` }];
    const updates: any = {
      status: 'Completed', paymentRef: ref, paymentDate: now(), paymentBy: currentUser.name, resolvedDate: now(),
      invStatus: 'Payment Completed', invHistory, history,
    };
    updateRequest(req.id, updates);
    setViewReq({ ...req, ...updates, history } as any);
    // Sync to fin_lpos_v2
    try {
      const lpos = JSON.parse(localStorage.getItem('fin_lpos_v2') || '[]');
      const idx = lpos.findIndex((l: any) => l.id === lpoInfo(req).lpoNumber || l.description === req.title);
      if (idx >= 0) {
        lpos[idx].paymentStatus = 'Paid';
        lpos[idx].status = 'Payment Completed';
        lpos[idx].paymentRef = ref;
        lpos[idx].paymentDate = now();
        lpos[idx].paidBy = currentUser.name;
      } else {
        lpos.unshift({
          id: lpoInfo(req).lpoNumber || `LPO-${Date.now()}`,
          supplier: lpoInfo(req).lpoSupplier || '',
          description: req.title,
          amount: lpoInfo(req).lpoTotal || 0,
          status: 'Payment Completed',
          date: now().slice(0, 10),
          dept: req.submittedDept || '',
          category: 'Procurement',
          invoiceNo: lpoInfo(req).invNumber || '',
          priority: 'Medium',
          attachments: [],
          createdBy: lpoInfo(req).lpoCreatedBy || currentUser.name,
          approvedByManager: '',
          approvedByFinance: currentUser.name,
          managerApproval: 'Approved',
          financeApproval: 'Approved',
          paymentStatus: 'Paid',
          paymentRef: ref,
          paymentDate: now(),
          paidBy: currentUser.name,
          closedDate: '',
          files: [],
          invDoc: lpoInfo(req).invDoc || '',
          invDocName: lpoInfo(req).invDocName || '',
        });
      }
      localStorage.setItem('fin_lpos_v2', JSON.stringify(lpos));
    } catch {}
    recalcFinSummary();
    addNotification({ message: `Payment transferred for "${req.title}". Ref: ${ref}`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser.username, action: 'Payment Transferred', module: 'Requests', ip: '127.0.0.1' });
    setPaymentRef('');
  };

  const handleCloseReq = (req: ERPRequest) => {
    const details = `${currentUser!.name} closed the request` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Closed', details)];
    updateRequest(req.id, { status: 'Closed', history });
    addAuditLog({ user: currentUser!.username, action: 'Closed Request', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handleReopen = (req: ERPRequest) => {
    const details = `${currentUser!.name} reopened the request` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Reopened', details)];
    updateRequest(req.id, { status: 'Reopened', resolvedDate: null, history });
    addAuditLog({ user: currentUser!.username, action: 'Reopened Request', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const [statusUpdate, setStatusUpdate] = useState('');
  const handleDeptHeadApprove = (req: ERPRequest) => {
    const details = `Approved by Dept Head — ${currentUser!.name}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Dept Head Approved', details)];
    updateRequest(req.id, { deptHeadApproval: 'Approved', history });
    addNotification({ message: `Request "${req.title}" approved by Dept Head`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'Dept Head Approved', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const handleDeptHeadReject = (req: ERPRequest) => {
    const details = `Rejected by Dept Head — ${currentUser!.name}. Remarks: ${actionNote || 'No remarks'}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('Dept Head Rejected', details)];
    updateRequest(req.id, { deptHeadApproval: 'Rejected', history });
    addNotification({ message: `Request "${req.title}" rejected by Dept Head.`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'Dept Head Rejected', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: `Rejection: ${actionNote}`, date: now() });
    clearAction();
  };

  const handleGMApprove = (req: ERPRequest) => {
    const details = `Approved by General Manager — ${currentUser!.name}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('GM Approved', details)];
    updateRequest(req.id, { managerApproval: 'Approved', history });
    addNotification({ message: `Request "${req.title}" approved by General Manager`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'GM Approved', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
    if (req.deptHeadApproval === 'Approved' && req.managerApproval !== 'Approved') {
      updateRequest(req.id, { status: 'Completed', resolvedDate: now(), history: [...history, addHistoryEntry('Completed', 'Both approvals obtained')] });
    }
  };

  const handleGMReject = (req: ERPRequest) => {
    const details = `Rejected by General Manager — ${currentUser!.name}. Remarks: ${actionNote || 'No remarks'}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry('GM Rejected', details)];
    updateRequest(req.id, { managerApproval: 'Rejected', status: 'Rejected', resolvedDate: now(), history });
    addNotification({ message: `Request "${req.title}" rejected by General Manager.`, user: req.submittedBy, read: false, date: now(), requestId: req.id });
    addAuditLog({ user: currentUser!.username, action: 'GM Rejected', module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: `Rejection: ${actionNote}`, date: now() });
    clearAction();
  };

  const handleStatusOverride = (req: ERPRequest) => {
    if (!statusUpdate) return;
    const details = `Status changed by ${currentUser!.name}` + (actionFile ? ` [${actionFile}]` : '');
    const history = [...(req.history || []), addHistoryEntry(statusUpdate, details)];
    updateRequest(req.id, { status: statusUpdate, history });
    setStatusUpdate('');
    addAuditLog({ user: currentUser!.username, action: `Status Override: ${statusUpdate}`, module: 'Requests', ip: '127.0.0.1' });
    if (actionNote) addComment(req.id, { requestId: req.id, user: currentUser!.username, userName: currentUser!.name, message: actionNote, date: now() });
    clearAction();
  };

  const addReqComment = () => {
    if (!viewReq || !commentText.trim() || !currentUser) return;
    addComment(viewReq.id, { requestId: viewReq.id, user: currentUser.username, userName: currentUser.name, message: commentText.trim(), date: now() });
    setCommentText('');
  };

  return (
    <div>
      <ModuleHeader
        moduleId="requests"
        title="Request Management"
        subtitle="Full lifecycle approval workflow system"
      />
      <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
        <nav className="module-nav">
          <div className="mn-label">Requests</div>
          {([
            {id:'mine',l:'My Requests'},
            {id:'assigned',l:'Assigned',c:assignedToMe.length},
            {id:'approvals',l:'Approvals',c:pendingApprovals.length},
            {id:'dept',l:'Dept'},
            {id:'progress',l:'In Progress',c:inProgressReqs.length},
            {id:'onhold',l:'On Hold',c:onHoldReqs.length},
            {id:'completed',l:'Completed',c:completedReqs.length},
            {id:'closed',l:'Closed',c:closedReqs.length},
            {id:'finance',l:'Finance'},
            {id:'reports',l:'Reports'},
            {id:'calendar',l:'Calendar'},
          ] as const).map(t => (
            <div key={t.id} className={`mn-item${tab === t.id ? ' active' : ''}`} onClick={() => setTab(t.id)}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
                {t.id === 'mine' && <><path d="M3 5h14M3 10h14M3 15h10" /></>}
                {t.id === 'assigned' && <><path d="M10 2l8 5H2l8-5z" /><rect x="4" y="7" width="12" height="10" rx="1" /></>}
                {t.id === 'approvals' && <><circle cx="10" cy="10" r="7" /><path d="M6 10l3 3 5-5" /></>}
                {t.id === 'dept' && <><rect x="3" y="5" width="14" height="12" rx="1" /><path d="M3 9h14M10 5v3" /></>}
                {t.id === 'progress' && <><circle cx="10" cy="10" r="7" /><path d="M10 6v4l3 2" /></>}
                {t.id === 'onhold' && <><circle cx="10" cy="10" r="7" /><rect x="7" y="8" width="6" height="4" rx="1" /></>}
                {t.id === 'completed' && <><path d="M5 3h10a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M7 10l2 2 4-4" /></>}
                {t.id === 'closed' && <><path d="M3 7h5l1-2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7z" /></>}
                {t.id === 'finance' && <><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h6"/></>}
                {t.id === 'reports' && <><path d="M4 16V8M9 16V4M14 16v-5M19 16H2" /></>}
                {t.id === 'calendar' && <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></>}
              </svg>
              <span>{t.l}</span>
              {(t as any).c > 0 && <span className="mn-count">{(t as any).c}</span>}
            </div>
          ))}
          <div className="mn-item" role="button" tabIndex={0} onClick={openOutOfOffice}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openOutOfOffice(); } }}>
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3M8 12l4 0" /></svg>
            <span>Out of office</span>
            {coveringFor.length > 0 && <span className="mn-count" title={`Covering for ${coveringFor.map(u => u.name).join(', ')}`}>{coveringFor.length}</span>}
          </div>
        </nav>
        <div style={{ flex: 1, minWidth: 0 }}>

      {/* ─── Equipment Categories Section ─── */}
      <div className="panel" style={{ marginBottom: 14 }}>
        <div className="panel-head" style={{ cursor: 'pointer' }}
          onClick={() => setShowEquipCats(!showEquipCats)}>
          <div>
            <div className="panel-title">Equipment Categories</div>
            <div className="panel-sub">{selectedCount > 0 ? `${selectedCount} items (${selectedTotalQty} units) selected` : 'Browse and select equipment'}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {selectedCount > 0 && (
              <Button variant="success" size="sm" style={{ fontSize: 12, padding: '4px 10px' }}
                onClick={e => { e.stopPropagation(); handleCreateEquipRequest(); }}>
                📨 Create Request
              </Button>
            )}
            <span style={{ fontSize: 12, color: 'var(--muted)', transition: 'transform 0.2s', transform: showEquipCats ? 'rotate(180deg)' : 'rotate(0deg)' }}>
              ▼
            </span>
          </div>
        </div>

        {showEquipCats && (
          <div style={{ padding: '12px 14px' }}>
            {/* Search and Priority row */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ flex: 1, minWidth: 180, position: 'relative' }}>
                <input className="form-input" placeholder="🔍 Search equipment..." value={equipSearch}
                  onChange={e => setEquipSearch(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px 8px 32px', fontSize: 12, borderRadius: 10, border: '1px solid var(--border)' }} />
                <span style={{ position: 'absolute', left: 10, top: 8, fontSize: 12, opacity: 0.5 }}>🔍</span>
              </div>
              <select className="form-input" value={equipPriority} onChange={e => setEquipPriority(e.target.value as typeof equipPriority)}
                style={{ padding: '8px 12px', fontSize: 12, borderRadius: 10, minWidth: 110 }}>
                <option value="Low">🟢 Low</option>
                <option value="Medium">🟡 Medium</option>
                <option value="High">🟠 High</option>
                <option value="Urgent">🔴 Urgent</option>
              </select>
              <input className="form-input" placeholder="Purpose / Trip name..." value={equipPurpose}
                onChange={e => setEquipPurpose(e.target.value)} style={{ flex: 1, minWidth: 150, padding: '8px 12px', fontSize: 12, borderRadius: 10 }} />
              {!equipAttach ? (
                <>
                  <input type="file" id="equipAttachInput" style={{ display: 'none' }} onChange={handleEquipAttach} />
                  <Button size="sm" style={{ fontSize: 12, padding: '6px 10px' }}
                    onClick={() => document.getElementById('equipAttachInput')?.click()}>📎 Attach</Button>
                </>
              ) : (
                <span style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 6 }}>
                  📎 {equipAttach.name}
                  <span style={{ cursor: 'pointer', color: 'var(--fac-danger)', marginLeft: 4 }} onClick={() => setEquipAttach(null)}>✕</span>
                </span>
              )}
            </div>

            {/* Category pill buttons */}
            <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
              {EQUIP_CATS.map(cat => {
                const catSelected = cat.items.some(i => selectedEquip[i]);
                return (
                  <button key={cat.label}
                    onClick={() => setActiveEquipCat(activeEquipCat === cat.label ? null : cat.label)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 5, padding: '6px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600,
                      border: `2px solid ${activeEquipCat === cat.label ? '#126B93' : 'var(--border)'}`,
                      background: activeEquipCat === cat.label ? 'rgba(58,137,179,0.1)' : catSelected ? 'rgba(58,137,179,0.06)' : 'transparent',
                      color: activeEquipCat === cat.label ? '#126B93' : 'var(--text-sub)', cursor: 'pointer', transition: 'all 0.15s',
                    }}>
                    <span>{cat.icon}</span>
                    <span>{cat.label}</span>
                    {catSelected && <span style={{ background: '#126B93', color: '#fff', fontSize: 12, borderRadius: '50%', width: 16, height: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{cat.items.filter(i => selectedEquip[i]).length}</span>}
                  </button>
                );
              })}
            </div>

            {/* Expanded categories / items */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {equipFilteredCats.map(cat => (
                <div key={cat.label} className="card-sm" style={{ padding: 0, overflow: 'hidden', border: activeEquipCat && activeEquipCat !== cat.label ? '1px solid var(--border)' : '1px solid rgba(58,137,179,0.2)' }}>
                  {/* Category header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', cursor: 'pointer', background: expandedCats.has(cat.label) ? 'rgba(58,137,179,0.04)' : 'transparent' }}
                    onClick={() => toggleCat(cat.label)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 14 }}>{cat.icon}</span>
                      <span style={{ fontWeight: 700, fontSize: 12 }}>{cat.label}</span>
                      <span style={{ fontSize: 12, color: 'var(--muted)' }}>({cat.items.length})</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Button size="sm" style={{ fontSize: 12, padding: '2px 8px' }}
                        onClick={e => { e.stopPropagation(); toggleSelectAll(cat.label, cat.items); }}>
                        {cat.items.filter(i => !equipSearch || i.toLowerCase().includes(equipSearch.toLowerCase())).every(i => selectedEquip[i]) ? 'Deselect All' : 'Select All'}
                      </Button>
                      <span style={{ fontSize: 12, color: 'var(--muted)', transition: 'transform 0.2s', transform: expandedCats.has(cat.label) ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</span>
                    </div>
                  </div>
                  {/* Items grid */}
                  {expandedCats.has(cat.label) && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 6, padding: '6px 12px 10px' }}>
                      {cat.items.map(item => {
                        const sel = selectedEquip[item];
                        const stock = categoryStock[item] || 'Available';
                        const st = STOCK_STATUS[stock];
                        return (
                          <div key={item} style={{
                            display: 'flex', alignItems: 'flex-start', gap: 6, padding: '6px 8px',
                            borderRadius: 10, cursor: 'pointer', fontSize: 12,
                            background: sel ? 'rgba(58,137,179,0.06)' : 'var(--input-bg)',
                            border: sel ? '1px solid rgba(58,137,179,0.3)' : '1px solid transparent',
                            transition: 'all 0.12s',
                          }} onClick={() => toggleItem(item)}>
                            <input type="checkbox" checked={!!sel} onChange={() => toggleItem(item)}
                              style={{ accentColor: '#126B93', marginTop: 2, flexShrink: 0 }} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-main)' }}>{item}</div>
                              <span style={{ fontSize: 12, padding: '1px 6px', borderRadius: 10, fontWeight: 600, color: st.color, background: st.bg, display: 'inline-block', marginTop: 1 }}>
                                {st.label}
                              </span>
                              {sel && (
                                <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 3 }} onClick={e => e.stopPropagation()}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>Qty:</span>
                                    <input type="number" min={1} max={99} value={sel.qty}
                                      onChange={e => updateItemQty(item, Number(e.target.value))}
                                      style={{ width: 50, padding: '2px 4px', fontSize: 12, borderRadius: 6, border: '1px solid var(--border)', background: 'var(--card)' }} />
                                  </div>
                                  <input placeholder="Notes..." value={sel.notes}
                                    onChange={e => updateItemNotes(item, e.target.value)}
                                    style={{ width: '100%', padding: '2px 6px', fontSize: 12, borderRadius: 6, border: '1px solid var(--border)', background: 'var(--card)' }} />
                                </div>
      )}
      {/* ─── Generic Finance Document Creation Modal ─── */}
      {showFinDocForm && viewReq && (
        <div className="modal-overlay" onClick={() => setShowFinDocForm(false)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 'min(600px,94vw)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="form-head">
              <div className="form-title">📋 Create {finDocLabel}</div>
              <button className="form-close" onClick={() => setShowFinDocForm(false)}>✕</button>
            </div>
            <div className="form-body">
              {finDocType === 'Purchase' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Supplier / Vendor *</label>
                    <input className="form-input" placeholder="Type supplier name..." value={finDocFormSupplier} onChange={e => setFinDocFormSupplier(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Items / Services *</label>
                    {finDocFormItems.map((item, i) => (
                      <div key={i} style={{ display: 'flex', gap: 4, marginBottom: 4, alignItems: 'center' }}>
                        <input className="form-input" placeholder="Description" value={item.description} onChange={e => { const n = [...finDocFormItems]; n[i] = { ...n[i], description: e.target.value }; setFinDocFormItems(n); }} style={{ flex: 2, fontSize: 12, padding: '4px 8px' }} />
                        <input className="form-input" type="number" placeholder="Qty" min={1} value={item.qty} onChange={e => { const n = [...finDocFormItems]; n[i] = { ...n[i], qty: Math.max(1, Number(e.target.value)) }; setFinDocFormItems(n); }} style={{ flex: 0.5, fontSize: 12, padding: '4px 8px', width: 50 }} />
                        <input className="form-input" type="number" placeholder="Unit Price" min={0} step={0.01} value={item.unitPrice || ''} onChange={e => { const n = [...finDocFormItems]; n[i] = { ...n[i], unitPrice: Number(e.target.value) || 0 }; setFinDocFormItems(n); }} style={{ flex: 0.8, fontSize: 12, padding: '4px 8px' }} />
                        <span style={{ fontSize: 12, fontWeight: 600, minWidth: 50, textAlign: 'right' }}>AED {(item.qty * item.unitPrice).toFixed(2)}</span>
                        {finDocFormItems.length > 1 && <Button size="sm" style={{ background: '#fee3de', color: 'var(--fac-danger)', padding: '2px 6px' }} onClick={() => setFinDocFormItems(finDocFormItems.filter((_, idx) => idx !== i))}>✕</Button>}
                      </div>
                    ))}
                    <Button size="sm" style={{ fontSize: 12, padding: '2px 8px' }} onClick={() => setFinDocFormItems([...finDocFormItems, { description: '', qty: 1, unitPrice: 0 }])}>+ Add Item</Button>
                    <div style={{ marginTop: 6, fontWeight: 700, textAlign: 'right', fontSize: 14 }}>Total: AED {finDocFormItems.reduce((s, i) => s + (i.qty * i.unitPrice), 0).toFixed(2)}</div>
                  </div>
                </>
              )}
              {(finDocType === 'Payment' || finDocType === 'Petty Cash') && (
                <>
                  <div className="form-group">
                    <label className="form-label">Payee / Supplier</label>
                    <input className="form-input" placeholder="Payee name..." value={finDocFormSupplier} onChange={e => setFinDocFormSupplier(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Amount (AED) *</label>
                    <input className="form-input" type="number" min={0} step={0.01} placeholder="0.00" value={finDocFormAmount || ''} onChange={e => setFinDocFormAmount(Number(e.target.value))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Justification / Description *</label>
                    <textarea className="form-input" rows={3} placeholder="Purpose or justification..." value={finDocFormJustification} onChange={e => setFinDocFormJustification(e.target.value)} style={{ fontSize: 12 }} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Receipt / Supporting Document</label>
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={e => { const f = e.target.files?.[0]; if (f) { const reader = new FileReader(); reader.onload = () => setFinDocFormReceipt({ name: f.name, data: reader.result as string }); reader.readAsDataURL(f); } }} style={{ fontSize: 12 }} />
                    {finDocFormReceipt && <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>✓ {finDocFormReceipt.name}</span>}
                  </div>
                </>
              )}
              {finDocType === 'Budget' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Amount (AED) *</label>
                    <input className="form-input" type="number" min={0} step={0.01} placeholder="0.00" value={finDocFormAmount || ''} onChange={e => setFinDocFormAmount(Number(e.target.value))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Justification / Description *</label>
                    <textarea className="form-input" rows={3} placeholder="Budget justification..." value={finDocFormJustification} onChange={e => setFinDocFormJustification(e.target.value)} style={{ fontSize: 12 }} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Supporting Document</label>
                    <input type="file" accept=".pdf,.xlsx,.xls,.doc,.docx" onChange={e => { const f = e.target.files?.[0]; if (f) { const reader = new FileReader(); reader.onload = () => setFinDocFormReceipt({ name: f.name, data: reader.result as string }); reader.readAsDataURL(f); } }} style={{ fontSize: 12 }} />
                    {finDocFormReceipt && <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>✓ {finDocFormReceipt.name}</span>}
                  </div>
                </>
              )}
              {finDocType === 'Invoice' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Supplier *</label>
                    <input className="form-input" placeholder="Supplier name..." value={finDocFormSupplier} onChange={e => setFinDocFormSupplier(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Invoice Amount (AED) *</label>
                    <input className="form-input" type="number" min={0} step={0.01} placeholder="0.00" value={finDocFormAmount || ''} onChange={e => setFinDocFormAmount(Number(e.target.value))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Invoice Document *</label>
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={e => { const f = e.target.files?.[0]; if (f) { const reader = new FileReader(); reader.onload = () => setFinDocFormReceipt({ name: f.name, data: reader.result as string }); reader.readAsDataURL(f); } }} style={{ fontSize: 12 }} />
                    {finDocFormReceipt && <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>✓ {finDocFormReceipt.name}</span>}
                  </div>
                </>
              )}
              <div className="form-actions">
                <Button variant="secondary" onClick={() => setShowFinDocForm(false)}>Cancel</Button>
                <Button variant="primary" onClick={() => handleSaveFinDoc(viewReq)} disabled={
                  (finDocType === 'Purchase' && !finDocFormItems.some(i => i.description)) ||
                  (finDocType === 'Invoice' && !finDocFormSupplier) ||
                  ((finDocType === 'Payment' || finDocType === 'Petty Cash' || finDocType === 'Budget') && !finDocFormAmount)
                } style={{ background: 'var(--fac-primary)' }}>💾 Save {finDocLabel}</Button>
              </div>
            </div>
          </div>
        </div>
      )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      

      <PageActionBar>
        <ActionSearch value={query} onChange={setQuery} placeholder="Search reference, title, requester…" />
        <select className="form-select pa-filter" value={filterStatus} onChange={e => setFilterStatus(e.target.value)} aria-label="Filter requests by status">
          <option value="">All Statuses</option>
          {STATUS_FLOW.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="form-select pa-filter" value={filterPriority} onChange={e => setFilterPriority(e.target.value)} aria-label="Filter requests by priority">
          <option value="">All Priorities</option>
          {['Low', 'Medium', 'High', 'Urgent'].map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className="form-select pa-filter" value={filterDept} onChange={e => setFilterDept(e.target.value)} aria-label="Filter requests by department">
          <option value="">All Departments</option>
          {Object.entries(DEPT_MAP).map(([k, v]) => <option key={k} value={v}>{v}</option>)}
        </select>
        {(filterStatus || filterPriority || filterDept) && (
          <Button variant="outline-premium" size="sm" onClick={() => { setFilterStatus(''); setFilterPriority(''); setFilterDept(''); }}>Clear</Button>
        )}
        <Button variant="primary" size="sm" onClick={openReqModal}>+ New Request</Button>
      </PageActionBar>

      {shown.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">📭</div>
          <div className="empty-title">
            {tab === 'mine' ? 'No requests yet' :
             tab === 'assigned' ? 'No requests assigned' :
             tab === 'approvals' ? 'No pending approvals' :
             tab === 'dept' ? 'No department requests' :
             tab === 'progress' ? 'No requests in progress' :
             tab === 'onhold' ? 'No requests on hold' :
             tab === 'completed' ? 'No completed requests' :
             tab === 'closed' ? 'No closed requests' : 'No data available'}
          </div>
          <div className="empty-desc">
            {tab === 'mine' ? 'Click "+ New Request" to create one.' : ''}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {shown.map(req => (
            <div key={req.id} className="card-sm" style={{ cursor: 'pointer' }} onClick={() => openViewReq(req)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 160 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3, flexWrap: 'wrap' }}>
                    <span className="td-mono" style={{ fontSize: 12 }}>{req.id}</span>
                    <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-main)' }}>{req.title}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12, fontWeight: 700, color: priorityColor(req.priority), padding: '1px 6px', borderRadius: 6, background: `${priorityColor(req.priority)}18` }}>
                      {req.priority}
                    </span>
                    {req.attachments?.length ? (
                      <span style={{ fontSize: 12, cursor: 'pointer', display: 'inline-flex', gap: 2 }} title={`${req.attachments.length} file(s)`} onClick={e => e.stopPropagation()}>
                        {req.attachments.map((_, i) => <span key={i}>📎</span>)}
                      </span>
                    ) : req.attachmentData ? (
                      <a href={req.attachmentData} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} style={{ fontSize: 12, textDecoration: 'none' }}>📎</a>
                    ) : req.attachmentName ? <span style={{ fontSize: 12 }}>📎</span> : null}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <span>{req.submittedName}</span>
                    <span>→ {DEPT_MAP[req.targetDept] || req.targetDept}</span>
                    <span>{req.date}</span>
                    {req.dueDate && <span style={{ color: 'var(--fac-danger)' }}> {req.dueDate}</span>}
                  </div>
                  <div style={{ marginTop: 4 }}>{statusBadge(req.status)}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, flexWrap: 'wrap' }} onClick={e => e.stopPropagation()}>
                  <Button size="sm" style={{ background: '#f2f0ec', color: 'var(--text-main)' }} onClick={() => openViewReq(req)}>👁 View</Button>
                  {req.category === 'Letter Approval' && (req.status === 'Pending Department Approval' || req.status === 'Pending Final Approval') && (
                    <Button size="sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={() => {
                      const letterId = req.notes?.replace('LINKED_LETTER:', '');
                      if (letterId) { setActiveModule('administration' as any); setFocusRequestId(letterId); }
                    }}>📄 Open Letter</Button>
                  )}
                  {req.status === 'Pending Department Approval' && (
                    (() => {
                      const isDeptMgr = canDeptApprove(req.targetDept) && (req.submittedBy !== currentUser?.username || currentUser?.role === 'Super Admin');
                      if (!isDeptMgr) return null;
                      const deptUsers = USERS.filter(u =>
                        DEPT_TO_MODULE[u.dept] === req.targetDept && u.role !== 'Super Admin'
                      );
                      return (
                        <>
                          {req.deptHeadApproval !== 'Approved' && (
                            <Button size="sm" style={{ background: '#ddfce6', color: '#1F6E43' }} onClick={() => { handleDeptHeadApprove(req); setViewReq(null); }}>Dept Head Approve</Button>
                          )}
                          <span style={{ fontSize: 12, color: 'var(--text-sub)', whiteSpace: 'nowrap' }}>Assign To *</span>
                          <select className="form-input" style={{ padding: '4px 6px', fontSize: 12, width: 130 }}
                            value={assignOfficer} onChange={e => setAssignOfficer(e.target.value)}>
                            <option value="">Select officer…</option>
                            {deptUsers.map(u => <option key={u.username} value={u.username}>{u.name}</option>)}
                          </select>
                          <Button size="sm" style={{ background: '#ddfce6', color: '#1F6E43' }} onClick={() => { handleDeptApprove(req); setViewReq(null); }} disabled={!assignOfficer}>Approve & Assign</Button>
                          <Button size="sm" style={{ background: '#fee3de', color: 'var(--fac-danger)' }} onClick={() => { openRejectModal(req, 'dept'); }}>Reject</Button>
                        </>
                      );
                    })()
                  )}
                  {req.deptHeadApproval === 'Approved' && (req.managerApproval === null || req.managerApproval === 'Pending') && currentUser?.role === 'Super Admin' && (
                    <>
                      <Button size="sm" style={{ background: '#ddfce6', color: '#1F6E43' }} onClick={() => { handleGMApprove(req); setViewReq(null); }}>GM Approve</Button>
                      <Button size="sm" style={{ background: '#fee3de', color: 'var(--fac-danger)' }} onClick={() => { handleGMReject(req); setViewReq(null); }}>GM Reject</Button>
                    </>
                  )}
                  {req.status === 'Assigned' && req.assignedOfficer === currentUser?.username && (
                    <>
                      <Button size="sm" style={{ background: '#ddfce6', color: '#1F6E43' }} onClick={() => { handleOfficerAccept(req); setViewReq(null); }}>Accept</Button>
                      <Button size="sm" style={{ background: '#fee3de', color: 'var(--fac-danger)' }} onClick={() => { openRejectModal(req, 'officer'); }}>Reject</Button>
                    </>
                  )}
                  {req.status === 'In Progress' && req.assignedOfficer === currentUser?.username && (
                    <>
                      <select className="form-input" style={{ padding: '4px 6px', fontSize: 12, width: 130 }}
                        value={finalApprover} onChange={e => setFinalApprover(e.target.value)} onClick={e => e.stopPropagation()}>
                        <option value="">Send to…</option>
                        {USERS.filter(u => (u.role === 'Manager' || u.role === 'Super Admin') && u.username !== currentUser?.username).map(u =>
                          <option key={u.username} value={u.username}>{u.name}</option>
                        )}
                      </select>
                      <Button size="sm" style={{ background: '#126B93', color: '#fff' }} onClick={() => { handleSubmitForApproval(req); setViewReq(null); }} disabled={!finalApprover}>Submit for Approval</Button>
                      <Button size="sm" style={{ background: '#E1EEF7', color: '#7A3B13' }} onClick={() => { handlePutOnHold(req); setViewReq(null); }}>Hold</Button>
                      <Button size="sm" style={{ background: '#E1EEF7', color: 'var(--fac-primary)' }} onClick={() => { handleMarkUnderReview(req); setViewReq(null); }}>Review</Button>
                      <Button size="sm" style={{ background: '#E1EEF7', color: '#B8AD72' }} onClick={() => { handlePendingAddApproval(req); setViewReq(null); }}>Add Approval</Button>
                    </>
                  )}
                  {req.status === 'Under Review' && req.assignedOfficer === currentUser?.username && (
                    <>
                      <select className="form-input" style={{ padding: '4px 6px', fontSize: 12, width: 130 }}
                        value={finalApprover} onChange={e => setFinalApprover(e.target.value)} onClick={e => e.stopPropagation()}>
                        <option value="">Send to…</option>
                        {USERS.filter(u => (u.role === 'Manager' || u.role === 'Super Admin') && u.username !== currentUser?.username).map(u =>
                          <option key={u.username} value={u.username}>{u.name}</option>
                        )}
                      </select>
                      <Button size="sm" style={{ background: '#126B93', color: '#fff' }} onClick={() => { handleSubmitForApproval(req); setViewReq(null); }} disabled={!finalApprover}>Submit for Approval</Button>
                      <Button size="sm" style={{ background: '#E1EEF7', color: '#7A3B13' }} onClick={() => { handlePutOnHold(req); setViewReq(null); }}>Hold</Button>
                      <Button size="sm" style={{ background: '#E1EEF7', color: '#B8AD72' }} onClick={() => { handlePendingAddApproval(req); setViewReq(null); }}>Add Approval</Button>
                    </>
                  )}
                  {req.status === 'On Hold' && req.assignedOfficer === currentUser?.username && (
                    <Button size="sm" style={{ background: '#E1EEF7', color: 'var(--fac-primary)' }} onClick={() => { handleResume(req); setViewReq(null); }}>Resume</Button>
                  )}
                  {req.status === 'Pending Additional Approval' && (currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager') && (
                    <>
                      <Button size="sm" style={{ background: '#ddfce6', color: '#1F6E43' }} onClick={() => { handleApproveAdditional(req); setViewReq(null); }}>Approve</Button>
                      <Button size="sm" style={{ background: '#fee3de', color: 'var(--fac-danger)' }} onClick={() => { openRejectModal(req, 'additional'); }}>Reject</Button>
                    </>
                  )}
                  {req.status === 'Pending Final Approval' && (() => { const u = USERS.find(x => x.username === req.submittedBy); return u ? actingAs.some(a => getManager(u)?.username === a.username) : false; })() && (
                    <>
                      <Button size="sm" style={{ background: '#ddfce6', color: '#1F6E43' }} onClick={() => { handleApproveFinal(req); setViewReq(null); }}>Approve</Button>
                      <Button size="sm" style={{ background: '#fee3de', color: 'var(--fac-danger)' }} onClick={() => { openRejectModal(req, 'final'); }}>Reject</Button>
                    </>
                  )}
                  {req.status === 'Completed' && req.submittedBy === currentUser?.username && (
                    <>
                      <Button size="sm" onClick={() => { handleCloseReq(req); setViewReq(null); }}>Close</Button>
                      <Button size="sm" style={{ background: '#fcf4c7', color: '#7A3B13' }} onClick={() => { handleReopen(req); setViewReq(null); }}>Reopen</Button>
                    </>
                  )}
                  {req.status === 'Closed' && req.submittedBy === currentUser?.username && (
                    <Button size="sm" style={{ background: '#fcf4c7', color: '#7A3B13' }} onClick={() => { handleReopen(req); setViewReq(null); }}>Reopen</Button>
                  )}
                  {req.status === 'Rejected' && req.submittedBy === currentUser?.username && (
                    <Button size="sm" style={{ background: '#fcf4c7', color: '#7A3B13' }} onClick={() => { handleReopen(req); setViewReq(null); }}>Reopen</Button>
                  )}
                  {req.status === 'Reopened' && req.submittedBy === currentUser?.username && (
                    <Button size="sm" style={{ background: '#fcf4c7', color: '#7A3B13' }} onClick={() => { handleEditRequest(req); }}>Edit</Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Detail Modal */}
      {viewReq && (
        <div className="modal-overlay" onClick={() => setViewReq(null)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 'min(640px,94vw)', maxHeight: '92vh' }}>
            <div className="form-head">
              <div className="form-title">📄 {viewReq.id}: {editMode ? (
                <input className="form-input" value={editTitle} onChange={e => setEditTitle(e.target.value)} style={{ width: '70%', display: 'inline', fontSize: 14, padding: '4px 8px', marginLeft: 8 }} />
              ) : viewReq.title}</div>
              <button className="form-close" onClick={() => { setEditMode(false); setViewReq(null); }}>✕</button>
            </div>
            <div className="form-body">
              {/* Info grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 14 }}>
                <div><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Status</span><div style={{ marginTop: 2 }}>{statusBadge(viewReq.status)}</div></div>
                <div><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Priority</span><div style={{ fontSize: 12, fontWeight: 700, color: priorityColor(viewReq.priority), marginTop: 2 }}>{viewReq.priority}</div></div>
                <div><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Date</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.date}</div></div>
                <div><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Submitted By</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.submittedName}</div></div>
                <div><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Department</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.submittedDept}</div></div>
                <div><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Employee ID</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.submittedId}</div></div>
                <div><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Manager</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.managerName}</div></div>
                <div><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Target Dept</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{DEPT_MAP[viewReq.targetDept] || viewReq.targetDept}</div></div>
                <div><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Category</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.category}</div></div>
                {viewReq.dueDate && <div><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Due Date</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-danger)', marginTop: 2 }}> {viewReq.dueDate}</div></div>}
              </div>

              {/* Approval Chain */}
              <div style={{ background: 'var(--row-hover)', borderRadius: 10, padding: '8px 12px', marginBottom: 12 }}>
                <ApprovalChainWidget approval={{
                  deptHead: { status: viewReq.deptHeadApproval || 'Not Required' },
                  gm: { status: viewReq.managerApproval || 'Not Required' },
                }} targetDept={viewReq.targetDept} />
                {viewReq.assignedOfficer && <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 6 }}><strong>Assigned To:</strong> {viewReq.officerName}</div>}
                {viewReq.resolvedDate && <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 2 }}><strong>Resolved:</strong> {viewReq.resolvedDate}</div>}
              </div>

              {/* Description */}
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Description</span>
                {editMode ? (
                  <textarea className="form-input" rows={4} value={editDesc} onChange={e => setEditDesc(e.target.value)} style={{ marginTop: 4, width: '100%' }} />
                ) : viewReq.description ? (
                  <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{viewReq.description}</div>
                ) : <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>No description</div>}
              </div>
              {(viewReq.watchers?.length || viewReq.links?.length) ? (
                <div style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {viewReq.watchers?.length ? (
                    <div>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Kept informed</span>
                      <div style={{ fontSize: 12, color: 'var(--text-main)', marginTop: 4 }}>{viewReq.watchers.map(w => USERS.find(u => u.username === w)?.name || w).join(', ')}</div>
                    </div>
                  ) : null}
                  {viewReq.links?.length ? (
                    <div>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Linked to</span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                        {viewReq.links.map(l => <span key={`${l.kind}-${l.id}`} style={{ fontSize: 12, padding: '2px 10px', borderRadius: 999, background: 'var(--input-bg)', border: '1px solid var(--border)', color: 'var(--text-main)' }}>{l.label}</span>)}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {viewReq.attachments?.length ? (
                <div style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Attachments</span>
                  {viewReq.attachments.map((att, i) => (
                    <div key={i} style={{ fontSize: 12, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      📎 <a href={att.data} target="_blank" rel="noopener noreferrer" style={{ color: '#126B93', textDecoration: 'underline', cursor: 'pointer' }}>{att.name}</a>
                      <a href={att.data} download={att.name} style={{ color: 'var(--muted)', fontSize: 12, cursor: 'pointer' }}>⬇ Download</a>
                    </div>
                  ))}
                </div>
              ) : viewReq.attachmentData ? (
                <div style={{ marginBottom: 12, fontSize: 12, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  📎 <a href={viewReq.attachmentData} target="_blank" rel="noopener noreferrer" style={{ color: '#126B93', textDecoration: 'underline', cursor: 'pointer' }}>{viewReq.attachmentName}</a>
                  <a href={viewReq.attachmentData} download={viewReq.attachmentName} style={{ color: 'var(--muted)', fontSize: 12, cursor: 'pointer' }}>⬇ Download</a>
                </div>
              ) : viewReq.attachmentName ? (
                <div style={{ marginBottom: 12, fontSize: 12, color: 'var(--text-main)' }}>📎 {viewReq.attachmentName}</div>
              ) : null}

              {/* ─── Finance Document Workflow Section (finance requests only) ─── */}
              {viewReq.targetDept === 'finance' && (
                <div style={{ marginBottom: 12, padding: 10, background: 'var(--input-bg)', borderRadius: 10, border: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>{finDocLabel} Workflow</span>
                    {lpoInfo(viewReq).lpoStatus && lpoInfo(viewReq).lpoStatus !== 'None' && (
                      <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 10, background: lpoInfo(viewReq).lpoStatus === 'Submitted' ? '#ddfce6' : '#fcf4c7', color: lpoInfo(viewReq).lpoStatus === 'Submitted' ? '#1F6E43' : '#914103', fontWeight: 600 }}>{(lpoInfo(viewReq) as any).lpoStatus}</span>
                    )}
                  </div>

                  {/* LPO Details Display (hidden after invoice workflow starts) */}
                  {(!lpoInfo(viewReq).invStatus || lpoInfo(viewReq).invStatus === 'None') && lpoInfo(viewReq).lpoNumber ? (
                    <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div><strong>LPO Number:</strong> {lpoInfo(viewReq).lpoNumber}</div>
                      <div><strong>Supplier:</strong> {lpoInfo(viewReq).lpoSupplier}</div>
                      <div><strong>LPO Date:</strong> {lpoInfo(viewReq).lpoDate}</div>
                      <div><strong>Total Amount:</strong> AED {(lpoInfo(viewReq).lpoTotal || 0).toFixed(2)}</div>
                      <div><strong>Created By:</strong> {lpoInfo(viewReq).lpoCreatedBy} on {lpoInfo(viewReq).lpoCreatedDate}</div>
                      {lpoInfo(viewReq).lpoSubmittedBy && <div><strong>Submitted By:</strong> {lpoInfo(viewReq).lpoSubmittedBy} on {lpoInfo(viewReq).lpoSubmittedDate}</div>}
                      {lpoInfo(viewReq).lpoDownloadedBy && <div><strong>Downloaded By:</strong> {lpoInfo(viewReq).lpoDownloadedBy} on {lpoInfo(viewReq).lpoDownloadedDate}</div>}
                    </div>
                  ) : null}

                  {/* LPO Items Table (hidden after invoice workflow starts) */}
                  {(!lpoInfo(viewReq).invStatus || lpoInfo(viewReq).invStatus === 'None') && lpoInfo(viewReq).lpoItems && lpoInfo(viewReq).lpoItems.length > 0 && (
                    <div style={{ marginTop: 6, fontSize: 12 }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead><tr style={{ background: 'var(--row-hover)', fontWeight: 600 }}><td style={{ padding: '3px 6px' }}>Item</td><td style={{ padding: '3px 6px', textAlign: 'center' }}>Qty</td><td style={{ padding: '3px 6px', textAlign: 'right' }}>Unit Price</td><td style={{ padding: '3px 6px', textAlign: 'right' }}>Total</td></tr></thead>
                        <tbody>{lpoInfo(viewReq).lpoItems.map((item: any, i: number) => (
                          <tr key={i}><td style={{ padding: '2px 6px' }}>{item.description}</td><td style={{ padding: '2px 6px', textAlign: 'center' }}>{item.qty}</td><td style={{ padding: '2px 6px', textAlign: 'right' }}>AED {(item.unitPrice || 0).toFixed(2)}</td><td style={{ padding: '2px 6px', textAlign: 'right' }}>AED {(item.total || 0).toFixed(2)}</td></tr>
                        ))}</tbody>
                        <tfoot><tr style={{ fontWeight: 700, borderTop: '1px solid var(--border)' }}><td colSpan={3} style={{ padding: '3px 6px', textAlign: 'right' }}>Total:</td><td style={{ padding: '3px 6px', textAlign: 'right' }}>AED {(lpoInfo(viewReq).lpoTotal || 0).toFixed(2)}</td></tr></tfoot>
                      </table>
                    </div>
                  )}

                  {/* Signed LPO Display/Download (hidden after invoice workflow starts) */}
                  {(!lpoInfo(viewReq).invStatus || lpoInfo(viewReq).invStatus === 'None') && lpoInfo(viewReq).lpoSignedDoc && (
                    <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>Signed LPO:</span>
                      <a href={lpoInfo(viewReq).lpoSignedDoc} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: '#126B93', textDecoration: 'underline' }}>📄 {lpoInfo(viewReq).lpoSignedDocName || 'Signed LPO'}</a>
                      <a href={lpoInfo(viewReq).lpoSignedDoc} download={lpoInfo(viewReq).lpoSignedDocName || 'signed_lpo.pdf'} style={{ fontSize: 12, color: 'var(--muted)', cursor: 'pointer' }}>⬇ Download</a>
                    </div>
                  )}

                  {/* LPO History */}
                  {lpoInfo(viewReq).lpoHistory && lpoInfo(viewReq).lpoHistory.length > 0 && (
                    <div style={{ marginTop: 6, maxHeight: 80, overflowY: 'auto', fontSize: 12 }}>
                      {lpoInfo(viewReq).lpoHistory.map((h: any, i: number) => (
                        <div key={i} style={{ padding: '2px 0', display: 'flex', gap: 4 }}>
                          <span style={{ color: 'var(--muted)', flexShrink: 0 }}>•</span>
                          <span style={{ color: 'var(--text-sub)' }}><strong>{h.action}</strong> — {h.details}</span>
                          <span style={{ color: 'var(--muted)', marginLeft: 'auto', flexShrink: 0 }}>{h.userName} · {h.date}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* ─── Action Buttons ─── */}
                  {/* 1. Create Document (Finance only, after manager approval) */}
                  {isFinance && !lpoInfo(viewReq).lpoNumber && viewReq.managerApproval === 'Approved' && (
                    <div style={{ marginTop: 8 }}>
                      {finDocType === 'LPO' ? (
                        <Button size="sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={() => setShowLpoForm(true)}>📋 Create {finDocLabel}</Button>
                      ) : (
                        <Button size="sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={() => setShowFinDocForm(true)}>📋 Create {finDocLabel}</Button>
                      )}
                    </div>
                  )}

                  {/* 2. Upload signed LPO document (Finance, after LPO created, before invoice workflow) */}
                  {isFinance && (!lpoInfo(viewReq).invStatus || lpoInfo(viewReq).invStatus === 'None') && lpoInfo(viewReq).lpoNumber && lpoInfo(viewReq).lpoStatus !== 'Uploaded' && lpoInfo(viewReq).lpoStatus !== 'Submitted' && (
                    <div style={{ marginTop: 8, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <input type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" style={{ fontSize: 12, flex: 1, minWidth: 120 }}
                        onChange={e => { const f = e.target.files?.[0]; if (f) { const reader = new FileReader(); reader.onload = () => setLpoFile({ name: f.name, data: reader.result as string }); reader.readAsDataURL(f); } }} />
                      <Button size="sm" disabled={!lpoFile} onClick={() => handleUploadSignedLpo(viewReq)} style={{ background: '#126B93', color: '#fff' }}>📤 Upload Signed {finDocLabel}</Button>
                    </div>
                  )}

                  {/* 3. Submit LPO (Finance, after upload, before invoice workflow) */}
                  {isFinance && (!lpoInfo(viewReq).invStatus || lpoInfo(viewReq).invStatus === 'None') && lpoInfo(viewReq).lpoStatus === 'Uploaded' && (
                    <div style={{ marginTop: 8 }}>
                      <Button size="sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={() => handleSubmitLpo(viewReq)}>📨 Submit {finDocLabel}</Button>
                    </div>
                  )}

                  {/* 4. Download + Confirm (Requester, after submitted) */}
                  {currentUser && currentUser.username === viewReq.submittedBy && lpoInfo(viewReq).lpoStatus === 'Submitted' && (
                    <div style={{ marginTop: 8 }}>
                      {!lpoInfo(viewReq).lpoDownloadedBy ? (
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <a href={lpoInfo(viewReq).lpoSignedDoc} download={lpoInfo(viewReq).lpoSignedDocName || 'document.pdf'} style={{ fontSize: 12, color: '#126B93', textDecoration: 'underline', cursor: 'pointer' }}>⬇ Download {finDocLabel} Document</a>
                          <Button size="sm" style={{ background: '#126B93', color: '#fff' }} onClick={() => handleDownloadLpo(viewReq)}> Confirm Download</Button>
                        </div>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>LPO downloaded on {lpoInfo(viewReq).lpoDownloadedDate}</span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ─── Invoice Section (LPO exists or invoice data present) ─── */}
              {viewReq.targetDept === 'finance' && (lpoInfo(viewReq).lpoNumber || lpoInfo(viewReq).invStatus) && (
                <div style={{ marginBottom: 12, padding: 10, background: 'var(--input-bg)', borderRadius: 10, border: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Supplier Invoice</span>
                    {lpoInfo(viewReq).invStatus && lpoInfo(viewReq).invStatus !== 'None' && (
                      <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 10, background: lpoInfo(viewReq).invStatus === 'Approved' ? '#ddfce6' : lpoInfo(viewReq).invStatus === 'Rejected' ? '#fee3de' : '#fcf4c7', color: lpoInfo(viewReq).invStatus === 'Approved' ? '#1F6E43' : lpoInfo(viewReq).invStatus === 'Rejected' ? '#A32A22' : '#914103', fontWeight: 600 }}>{lpoInfo(viewReq).invStatus}</span>
                    )}
                  </div>

                  {/* Display invoice data if uploaded */}
                  {lpoInfo(viewReq).invNumber && (
                    <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div><strong>Invoice #:</strong> {lpoInfo(viewReq).invNumber}</div>
                      <div><strong>Date:</strong> {lpoInfo(viewReq).invDate}</div>
                      <div><strong>Supplier:</strong> {lpoInfo(viewReq).invSupplier}</div>
                      <div><strong>Amount:</strong> AED {(lpoInfo(viewReq).invAmount || 0).toFixed(2)}</div>
                      {lpoInfo(viewReq).invDoc && (
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 2, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 12, color: '#126B93', textDecoration: 'underline', cursor: 'pointer' }} onClick={() => setPreviewDoc({ src: lpoInfo(viewReq).invDoc, name: lpoInfo(viewReq).invDocName || 'Invoice' })}>📄 {lpoInfo(viewReq).invDocName || 'Invoice Document'}</span>
                          <Button size="sm" style={{ fontSize: 12, padding: '2px 8px' }} onClick={() => setPreviewDoc({ src: lpoInfo(viewReq).invDoc, name: lpoInfo(viewReq).invDocName || 'Invoice' })}>🔍 Preview</Button>
                          <a href={lpoInfo(viewReq).invDoc} download={lpoInfo(viewReq).invDocName || 'invoice.pdf'} style={{ fontSize: 12, color: 'var(--muted)', cursor: 'pointer' }}>⬇ Download</a>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Invoice History */}
                  {lpoInfo(viewReq).invHistory && lpoInfo(viewReq).invHistory.length > 0 && (
                    <div style={{ marginTop: 6, maxHeight: 60, overflowY: 'auto', fontSize: 12 }}>
                      {lpoInfo(viewReq).invHistory.map((h: any, i: number) => (
                        <div key={i} style={{ padding: '1px 0', display: 'flex', gap: 4 }}>
                          <span style={{ color: 'var(--muted)' }}>•</span>
                          <span style={{ color: 'var(--text-sub)' }}><strong>{h.action}</strong> — {h.details}</span>
                          <span style={{ color: 'var(--muted)', marginLeft: 'auto', flexShrink: 0 }}>{h.userName}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Rejection reason */}
                  {lpoInfo(viewReq).invStatus === 'Rejected' && lpoInfo(viewReq).invRejectReason && (
                    <div style={{ marginTop: 4, fontSize: 12, color: 'var(--fac-danger)', background: '#fee3de', padding: '4px 8px', borderRadius: 6 }}>
                      Rejected: {lpoInfo(viewReq).invRejectReason} {lpoInfo(viewReq).invRejectedBy && `by ${lpoInfo(viewReq).invRejectedBy}`}
                    </div>
                  )}

                  {/* 1. Upload Invoice form (Requester, after LPO submitted) */}
                  {currentUser && currentUser.username === viewReq.submittedBy && (!lpoInfo(viewReq).invNumber || lpoInfo(viewReq).invStatus === 'Rejected') && (
                    <div style={{ marginTop: 8 }}>
                      {!showInvoiceForm ? (
                        <Button size="sm" style={{ background: '#7A3B13', color: '#fff' }} onClick={() => setShowInvoiceForm(true)}>📄 Upload Supplier Invoice</Button>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                          <div style={{ fontSize: 12, color: 'var(--text-sub)', display: 'flex', gap: 4, alignItems: 'center' }}><span>Invoice #:</span><strong>{autoInvNumber()}</strong></div>
                          <div style={{ fontSize: 12, color: 'var(--text-sub)', display: 'flex', gap: 4, alignItems: 'center' }}><span>Date:</span><strong>{autoInvDate()}</strong></div>
                          <input className="form-input" type="number" placeholder="Invoice Amount *" value={invAmount || ''} onChange={e => setInvAmount(Number(e.target.value))} style={{ padding: '4px 8px', fontSize: 12 }} />
                          <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={e => { const f = e.target.files?.[0]; if (f) { const reader = new FileReader(); reader.onload = () => setInvDoc({ name: f.name, data: reader.result as string }); reader.readAsDataURL(f); } }} style={{ fontSize: 12 }} />
                          <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                            <Button size="sm" style={{ background: '#126B93', color: '#fff' }} onClick={() => handleUploadInvoice(viewReq)} disabled={!invAmount || !invDoc}>💾 Save Invoice</Button>
                            <Button size="sm" onClick={() => setShowInvoiceForm(false)}>Cancel</Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 2. Submit Invoice (Requester, after invoice uploaded) */}
                  {currentUser && currentUser.username === viewReq.submittedBy && lpoInfo(viewReq).invNumber && lpoInfo(viewReq).invStatus === 'Not Submitted' && (
                    <div style={{ marginTop: 8 }}>
                      <Button size="sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={() => handleSubmitInvoice(viewReq)}>📨 Submit Invoice to Finance</Button>
                    </div>
                  )}

                  {/* 3. Finance Invoice Review */}
                  {isFinance && lpoInfo(viewReq).invStatus === 'Submitted' && !showInvReview && (
                    <div style={{ marginTop: 8 }}>
                      <Button size="sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={() => setShowInvReview(true)}>🔍 Review Invoice</Button>
                    </div>
                  )}
                  {isFinance && showInvReview && (
                    <div style={{ marginTop: 8, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <textarea className="form-input" rows={2} placeholder="Review comment (required for rejection)…" value={invReviewComment} onChange={e => setInvReviewComment(e.target.value)} style={{ fontSize: 12, padding: '4px 8px' }} />
                      <div style={{ display: 'flex', gap: 4 }}>
                        <Button size="sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={() => handleApproveInvoice(viewReq)}> Approve Invoice</Button>
                        <Button size="sm" style={{ background: 'var(--fac-danger)', color: '#fff' }} onClick={() => handleRejectInvoice(viewReq)} disabled={!invReviewComment.trim()}>❌ Reject Invoice</Button>
                        <Button size="sm" onClick={() => setShowInvReview(false)}>Cancel</Button>
                      </div>
                    </div>
                  )}
                  {/* Payment Transfer (Finance, visible after invoice is Approved) */}
                  {isFinance && lpoInfo(viewReq).invStatus === 'Approved' && (
                    <div style={{ marginTop: 10, padding: '8px 10px', background: '#f0fdf4', borderRadius: 6, border: '1px solid #bcf7cf' }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#1F6E43', marginBottom: 6 }}> Next: Mark Payment as Transferred</div>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <input className="form-input" placeholder="Enter Payment Reference *" value={paymentRef} onChange={e => setPaymentRef(e.target.value)} style={{ flex: 1, padding: '6px 8px', fontSize: 12 }} />
                        <Button size="sm" style={{ background: 'var(--fac-primary)', color: '#fff', whiteSpace: 'nowrap' }} onClick={() => handleMarkPaymentTransferred(viewReq)} disabled={!paymentRef.trim()}>💰 Transfer Payment</Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* History Timeline */}
              {viewReq.history && viewReq.history.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>History</span>
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 160, overflowY: 'auto' }}>
                    {viewReq.history.map((h, i) => (
                      <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '5px 8px', background: 'var(--input-bg)', borderRadius: 6, fontSize: 12 }}>
                        <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#126B93', marginTop: 4, flexShrink: 0 }} />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{h.action}{h.details ? <span style={{ fontWeight: 400, color: 'var(--text-sub)' }}> — {h.details}</span> : ''}</div>
                          <div style={{ color: 'var(--muted)', fontSize: 12 }}>{h.userName} · {h.date}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Field-level changes (B4b): opened on demand */}
              <details style={{ marginBottom: 14 }}>
                <summary style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', cursor: 'pointer' }}>Changes to this request</summary>
                <div style={{ marginTop: 8 }}><ChangeHistory entity="requests" recordId={viewReq.id} /></div>
              </details>

              {/* Comments */}
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Comments ({viewReq.comments?.length || 0})</span>
                <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 140, overflowY: 'auto' }}>
                  {(viewReq.comments || []).map(c => (
                    <div key={c.id} style={{ padding: '6px 10px', background: 'var(--input-bg)', borderRadius: 6, fontSize: 12 }}>
                      <strong>{c.userName}</strong> <span style={{ color: 'var(--muted)', fontSize: 12 }}>{c.date}</span>
                      <div style={{ marginTop: 2, color: 'var(--text-main)' }}>{c.message}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Add comment */}
              <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                <input className="form-input" placeholder="Add a comment..." value={commentText}
                  onChange={e => setCommentText(e.target.value)} onKeyDown={e => e.key === 'Enter' && addReqComment()} />
                <Button size="sm" onClick={addReqComment} disabled={!commentText.trim()}>Send</Button>
              </div>

              {/* Action note + file */}
              <div style={{ display: 'flex', gap: 6, marginBottom: 10, alignItems: 'center' }}>
                <input className="form-input" placeholder="Add a note to this action..." value={actionNote}
                  onChange={e => setActionNote(e.target.value)} style={{ flex: 1 }} />
                <input type="file" id="actionFileInput" style={{ display: 'none' }}
                  onChange={e => { const f = e.target.files?.[0]; setActionFile(f?.name || ''); e.target.value = ''; }} />
                <Button size="sm" style={{ background: '#E1EEF7', color: 'var(--fac-primary)' }} onClick={() => document.getElementById('actionFileInput')?.click()}>
                  📎 {actionFile ? 'Change File' : 'Attach File'}
                </Button>
                {actionFile && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{actionFile}</span>}
              </div>

              {/* Progress bar (In Progress only) */}
              {viewReq.status === 'In Progress' && viewReq.assignedOfficer === currentUser?.username && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Progress</span>
                    <span>{viewReq.progress || 0}%</span>
                  </div>
                  <input type="range" min={0} max={100} value={viewReq.progress || 0}
                    onChange={e => handleUpdateProgress(viewReq, Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#126B93' }} />
                </div>
              )}

              {/* Transfer Department (officer only) */}
              {(viewReq.status === 'In Progress' || viewReq.status === 'Under Review' || viewReq.status === 'On Hold') && viewReq.assignedOfficer === currentUser?.username && (
                <div style={{ display: 'flex', gap: 6, marginBottom: 10, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>Transfer to:</span>
                  <select className="form-input" value={transferDept} onChange={e => setTransferDept(e.target.value)} style={{ flex: 1, padding: '6px 8px', fontSize: 12 }}>
                    <option value="">Select department…</option>
                    {Object.keys(DEPT_MAP).filter(id => id !== viewReq.targetDept).map(id => <option key={id} value={id}>{DEPT_MAP[id]}</option>)}
                  </select>
                  <Button size="sm" style={{ background: '#E1EEF7', color: 'var(--fac-primary)' }} onClick={() => { handleTransferDept(viewReq); setViewReq(null); }} disabled={!transferDept}>Transfer</Button>
                </div>
              )}

              {/* ─── Letter Preview (Letter Approval requests) ─── */}
              {viewReq.category === 'Letter Approval' && (() => {
                const letterId = viewReq.notes?.replace('LINKED_LETTER:', '');
                let ll: any = null;
                if (letterId) { try { const all = JSON.parse(localStorage.getItem('adv_letters') || '[]'); ll = all.find((a: any) => a.id === letterId); } catch {} }
                if (!ll || (ll.isConfidential && !canViewConfidential(currentUser?.role))) return <div style={{ marginBottom: 14, padding: 12, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 12, color: 'var(--muted)' }}>📄 Letter preview not available (ID: {letterId})</div>;
                /* Same defaults and same saved layout as the letter editor (adv_field_pos). */
                const dp = { enRef: { top: 188, left: 140, width: 200 }, enDate: { top: 233, left: 140, width: 140 }, arRef: { top: 188, right: 170, width: 200 }, arDate: { top: 233, right: 170, width: 200 }, body: { top: 260, left: 30, right: 30 } };
                const fp: Record<string, any> = (() => { try { const s = JSON.parse(localStorage.getItem('adv_field_pos') || 'null')?.pos; return s ? { ...dp, ...s } : dp; } catch { return dp; } })();
                const isArabic = !!ll.arRef || !!ll.arDate;
                const scale = 0.65;
                const s = (v: number) => Math.round(v * scale);
                const openFullLetter = () => {
                  try {
                    const lhHtml = letterheadLogo ? `<img src="${letterheadLogo}" style="width:100%;display:block"/>` : '';
                    const win = window.open('', '_blank');
                    if (!win) return;
                    const px2mm = (px: number) => (px / 794) * 210;
                    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${ll.letterNo}</title>
                    <style>
                      @page { size: A4; margin: 0; }
                      body { font-family: 'Times New Roman', serif; font-size: 12pt; color: #222; line-height: 1.6; margin: 0; padding: 0; }
                      .page { width: 210mm; min-height: 297mm; position: relative; margin: 0 auto; overflow: hidden; }
                      .field { position: absolute; font-family: 'Times New Roman', serif; }
                      .field-en { font-size: 13pt; font-weight: 700; color: #333; font-family: monospace; }
                      .field-ar { font-size: 13pt; font-weight: 700; color: #333; font-family: monospace; direction: rtl; }
                      .field-body { font-size: 12pt; line-height: 1.6; color: #222; }
                    </style></head><body>
                    <div class="page" dir="${isArabic ? 'rtl' : 'ltr'}">
                    ${lhHtml}
                    ${isArabic ? `
                    <div class="field field-ar" style="top:${px2mm(fp.arRef.top)}mm;right:${px2mm(fp.arRef.right)}mm">${ll.arRef || ll.letterNo}</div>
                    <div class="field field-ar" style="top:${px2mm(fp.arDate.top)}mm;right:${px2mm(fp.arDate.right)}mm">${ll.arDate || ll.date}</div>
                    ` : `
                    <div class="field field-en" style="top:${px2mm(fp.enRef.top)}mm;left:${px2mm(fp.enRef.left)}mm">${ll.letterNo}</div>
                    <div class="field field-en" style="top:${px2mm(fp.enDate.top)}mm;left:${px2mm(fp.enDate.left)}mm"><strong>${ll.date}</strong></div>
                    `}
                    <div class="field field-body" dir="${isArabic ? 'rtl' : 'ltr'}" style="top:${px2mm(fp.body.top)}mm;left:${px2mm(fp.body.left)}mm;${fp.body.width ? `width:${px2mm(fp.body.width)}mm` : `right:${px2mm(fp.body.right || 30)}mm`};text-align:${isArabic ? 'right' : 'left'};font-family:${isArabic ? "'Noto Naskh Arabic','Traditional Arabic','Times New Roman',serif" : "'Times New Roman',serif'"}">
                    ${ll.body || ll.description || ''}
                    </div>
                    </div></body></html>`);
                    win.document.close();
                  } catch (e) { console.warn(e); }
                };
                const downloadLetter = () => {
                  try {
                    const lhHtml = letterheadLogo ? `<img src="${letterheadLogo}" style="width:100%;display:block"/>` : '';
                    const px2mm = (px: number) => (px / 794) * 210;
                    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${ll.letterNo}</title>
                    <style>
                      @page { size: A4; margin: 0; }
                      body { font-family: 'Times New Roman', serif; font-size: 12pt; color: #222; line-height: 1.6; margin: 0; padding: 0; }
                      .page { width: 210mm; min-height: 297mm; position: relative; margin: 0 auto; overflow: hidden; }
                      .field { position: absolute; }
                      .field-en { font-size: 13pt; font-weight: 700; color: #333; font-family: monospace; }
                      .field-ar { font-size: 13pt; font-weight: 700; color: #333; font-family: monospace; direction: rtl; }
                      .field-body { font-size: 12pt; line-height: 1.6; color: #222; }
                    </style></head><body>
                    <div class="page" dir="${isArabic ? 'rtl' : 'ltr'}">
                    ${lhHtml}
                    ${isArabic ? `
                    <div class="field field-ar" style="top:${px2mm(fp.arRef.top)}mm;right:${px2mm(fp.arRef.right)}mm">${ll.arRef || ll.letterNo}</div>
                    <div class="field field-ar" style="top:${px2mm(fp.arDate.top)}mm;right:${px2mm(fp.arDate.right)}mm">${ll.arDate || ll.date}</div>
                    ` : `
                    <div class="field field-en" style="top:${px2mm(fp.enRef.top)}mm;left:${px2mm(fp.enRef.left)}mm">${ll.letterNo}</div>
                    <div class="field field-en" style="top:${px2mm(fp.enDate.top)}mm;left:${px2mm(fp.enDate.left)}mm"><strong>${ll.date}</strong></div>
                    `}
                    <div class="field field-body" dir="${isArabic ? 'rtl' : 'ltr'}" style="top:${px2mm(fp.body.top)}mm;left:${px2mm(fp.body.left)}mm;${fp.body.width ? `width:${px2mm(fp.body.width)}mm` : `right:${px2mm(fp.body.right || 30)}mm`};text-align:${isArabic ? 'right' : 'left'};font-family:${isArabic ? "'Noto Naskh Arabic','Traditional Arabic','Times New Roman',serif" : "'Times New Roman',serif'"};overflow:hidden">
                    ${ll.body || ll.description || ''}
                    ${ll.signatures?.length ? `<div style="margin-top:4mm">${ll.signatures.filter((s: any) => s.dataUrl).map((s: any) => `<div style="display:inline-block;text-align:center;margin:5px 10px"><img src="${s.dataUrl}" style="height:40px;display:block;margin:0 auto"/><div style="font-size:12px;color:#888">${s.userName}<br/>${s.userRole}</div></div>`).join('')}</div>` : ''}
                    </div>
                    </div></body></html>`;
                    const blob = new Blob([html], { type: 'text/html' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url; a.download = `${ll.letterNo || 'letter'}.html`;
                    a.click(); URL.revokeObjectURL(url);
                  } catch (e) { console.warn(e); }
                };
                const isManager = !!currentUser && currentUser.username === (ll.managerAssignedTo || USERS.find((u: any) => u.name === viewReq.managerName)?.username);
                return (
                <div style={{ marginBottom: 14, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--hover-bg)', borderBottom: '1px solid var(--border)' }}>
                    <span>📄 Official Letter — {ll.letterNo || 'Untitled'}</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Button size="sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={openFullLetter}>🖨 Print Preview</Button>
                      <Button size="sm" style={{ background: '#31434E', color: '#fff' }} onClick={downloadLetter}>📥 Download</Button>
                    </div>
                  </div>
                  <div style={{ padding: '16px 24px', fontFamily: "'Times New Roman',serif", fontSize: 12, lineHeight: 1.6, color: '#222', overflow: 'auto' }}>
                    {letterheadLogo ? (
                      <div style={{ position: 'relative', maxWidth: Math.round(794 * scale), margin: '0 auto' }}>
                        <img src={letterheadLogo} style={{ width: '100%', display: 'block', pointerEvents: 'none' }} alt="Letterhead" />
                        {isArabic ? (
                          <>
                            <div style={{ position: 'absolute', top: s(fp.arRef.top), right: s(fp.arRef.right), fontSize: Math.round(13 * scale), fontWeight: 700, color: '#333', fontFamily: 'monospace', direction: 'rtl' }}>{ll.arRef || ll.letterNo}</div>
                            <div style={{ position: 'absolute', top: s(fp.arDate.top), right: s(fp.arDate.right), fontSize: Math.round(13 * scale), fontWeight: 700, color: '#333', fontFamily: 'monospace', direction: 'rtl' }}>{ll.arDate || ll.date}</div>
                          </>
                        ) : (
                          <>
                            <div style={{ position: 'absolute', top: s(fp.enRef.top), left: s(fp.enRef.left), fontSize: Math.round(13 * scale), fontWeight: 700, color: '#333', fontFamily: 'monospace' }}>{ll.letterNo}</div>
                            <div style={{ position: 'absolute', top: s(fp.enDate.top), left: s(fp.enDate.left), fontSize: Math.round(13 * scale), fontWeight: 700, color: '#333', fontFamily: 'monospace' }}><strong>{ll.date}</strong></div>
                          </>
                        )}
                        <div style={{ position: 'absolute', top: s(fp.body.top), left: s(fp.body.left), width: s(fp.body.width), overflow: 'auto', fontSize: Math.round(12 * scale), lineHeight: 1.6, direction: isArabic ? 'rtl' : 'ltr', textAlign: isArabic ? 'right' : 'left', fontFamily: isArabic ? "'Noto Naskh Arabic','Traditional Arabic','Times New Roman',serif" : "'Times New Roman',serif'" }}>
                          <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(ll.body || ll.description || '') }} />
                        </div>
                      </div>
                    ) : (
                      <div style={{ padding: 60, textAlign: 'center', color: '#aaa', fontSize: 12 }}>
                        Letterhead template not loaded — <Button size="sm" onClick={openFullLetter}>view in new window</Button>
                      </div>
                    )}
                    {ll.attachments?.length > 0 && (
                      <div style={{ marginTop: 12, fontSize: 12, borderTop: '1px solid var(--border)', paddingTop: 8 }}>{ll.attachments.map((a: any, i: number) => <div key={i}>📎 {a.name}</div>)}</div>
                    )}
                    {canReviewOfficialLetter(ll, currentUser) && (
                      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
                        <Button variant="primary" style={{ background: '#1F6E43', padding: '8px 24px' }} onClick={() => { if (confirm('Approve this letter?')) approveLinkedLetter(viewReq); }}>✓ Approve</Button>
                        <Button variant="danger" style={{ padding: '8px 24px' }} onClick={() => { const r = window.prompt('Reason for rejection (required):'); if (r) rejectLinkedLetter(viewReq, r); }}>✕ Reject</Button>
                        <Button variant="primary" style={{ background: '#7A3B13', padding: '8px 24px' }} onClick={() => { const c = window.prompt('Comments for changes (required):'); if (c) requestLetterChanges(viewReq, c); }}>↩ Request Changes</Button>
                      </div>
                    )}
                    {ll.status === 'Pending Manager Approval' && !canReviewOfficialLetter(ll, currentUser) && (
                      <div style={{ marginTop: 14, fontSize: 12, color: 'var(--muted)', fontStyle: 'italic', textAlign: 'center' }}>⏳ Awaiting manager's review</div>
                    )}
                    {ll.status !== 'Pending Manager Approval' && (
                      <div style={{ marginTop: 14, fontSize: 12, color: '#666', textAlign: 'center' }}>Status: <strong>{ll.status}</strong></div>
                    )}
                  </div>
                </div>
                );
              })()}

              {/* Action buttons */}
              <div className="form-actions">
                {viewReq.category !== 'Letter Approval' && viewReq.status === 'Pending Department Approval' && (
                  (() => {
                    const isDeptMgr = canDeptApprove(viewReq.targetDept) && (viewReq.submittedBy !== currentUser?.username || currentUser?.role === 'Super Admin');
                    if (!isDeptMgr) return null;
                    const deptUsers = USERS.filter(u =>
                      DEPT_TO_MODULE[u.dept] === viewReq.targetDept && u.role !== 'Super Admin'
                    );
                    return (
                      <>
                        {viewReq.deptHeadApproval !== 'Approved' && (
                          <Button variant="primary" style={{ background: '#126B93' }} onClick={() => { handleDeptHeadApprove(viewReq); setViewReq(null); }}> Dept Head Approve</Button>
                        )}
                        <span style={{ fontSize: 12, color: 'var(--text-sub)', fontWeight: 600 }}>Assign To *</span>
                        <select className="form-input" value={assignOfficer} onChange={e => setAssignOfficer(e.target.value)} style={{ flex: 1, padding: '8px', fontSize: 12 }}>
                          <option value="">Select officer…</option>
                          {deptUsers.map(u => <option key={u.username} value={u.username}>{u.name}</option>)}
                        </select>
                        <Button variant="primary" style={{ background: '#1F6E43' }} onClick={() => { handleDeptApprove(viewReq); setViewReq(null); }} disabled={!assignOfficer}> Approve & Assign</Button>
                        <Button variant="danger" onClick={() => { openRejectModal(viewReq, 'dept'); }}>❌ Reject</Button>
                      </>
                    );
                  })()
                )}
                {viewReq.deptHeadApproval === 'Approved' && (viewReq.managerApproval === null || viewReq.managerApproval === 'Pending') && currentUser?.role === 'Super Admin' && (
                  <>
                    <Button variant="primary" style={{ background: '#126B93' }} onClick={() => { handleGMApprove(viewReq); setViewReq(null); }}> GM Approve</Button>
                    <Button variant="danger" onClick={() => { handleGMReject(viewReq); setViewReq(null); }}>❌ GM Reject</Button>
                  </>
                )}
                {viewReq.status === 'Assigned' && viewReq.assignedOfficer === currentUser?.username && (
                  <>
                    <Button variant="primary" style={{ background: '#1F6E43' }} onClick={() => { handleOfficerAccept(viewReq); setViewReq(null); }}> Accept</Button>
                    <Button variant="danger" onClick={() => { openRejectModal(viewReq, 'officer'); }}>❌ Reject</Button>
                  </>
                )}
                {viewReq.status === 'In Progress' && viewReq.assignedOfficer === currentUser?.username && (
                  <>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', width: '100%', marginBottom: 8 }}>
                      <select className="form-input" value={finalApprover} onChange={e => setFinalApprover(e.target.value)} style={{ flex: 1, padding: '8px', fontSize: 12 }}>
                        <option value="">Select final approver…</option>
                        {USERS.filter(u => (u.role === 'Manager' || u.role === 'Super Admin') && u.username !== currentUser?.username).map(u =>
                          <option key={u.username} value={u.username}>{u.name} ({u.dept})</option>
                        )}
                      </select>
                    </div>
                    <Button variant="primary" style={{ background: '#126B93' }} onClick={() => { handleSubmitForApproval(viewReq); setViewReq(null); }} disabled={!finalApprover}>📨 Submit for Approval</Button>
                    <Button variant="primary" style={{ background: '#7A3B13' }} onClick={() => { handlePutOnHold(viewReq); setViewReq(null); }}>⏸ Hold</Button>
                    <Button variant="primary" style={{ background: 'var(--fac-primary)' }} onClick={() => { handleMarkUnderReview(viewReq); setViewReq(null); }}>🔍 Review</Button>
                    <Button variant="primary" style={{ background: '#B8AD72' }} onClick={() => { handlePendingAddApproval(viewReq); setViewReq(null); }}>➕ Add Approval</Button>
                  </>
                )}
                {viewReq.status === 'Under Review' && viewReq.assignedOfficer === currentUser?.username && (
                  <>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', width: '100%', marginBottom: 8 }}>
                      <select className="form-input" value={finalApprover} onChange={e => setFinalApprover(e.target.value)} style={{ flex: 1, padding: '8px', fontSize: 12 }}>
                        <option value="">Select final approver…</option>
                        {USERS.filter(u => (u.role === 'Manager' || u.role === 'Super Admin') && u.username !== currentUser?.username).map(u =>
                          <option key={u.username} value={u.username}>{u.name} ({u.dept})</option>
                        )}
                      </select>
                    </div>
                    <Button variant="primary" style={{ background: '#126B93' }} onClick={() => { handleSubmitForApproval(viewReq); setViewReq(null); }} disabled={!finalApprover}>📨 Submit for Approval</Button>
                    <Button variant="primary" style={{ background: '#7A3B13' }} onClick={() => { handlePutOnHold(viewReq); setViewReq(null); }}>⏸ Hold</Button>
                    <Button variant="primary" style={{ background: '#B8AD72' }} onClick={() => { handlePendingAddApproval(viewReq); setViewReq(null); }}>➕ Add Approval</Button>
                  </>
                )}
                {viewReq.status === 'On Hold' && viewReq.assignedOfficer === currentUser?.username && (
                  <Button variant="primary" style={{ background: '#126B93' }} onClick={() => { handleResume(viewReq); setViewReq(null); }}>▶ Resume</Button>
                )}
                {viewReq.status === 'Pending Additional Approval' && (currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager') && (
                  <>
                    <Button variant="primary" style={{ background: '#1F6E43' }} onClick={() => { handleApproveAdditional(viewReq); setViewReq(null); }}> Approve</Button>
                    <Button variant="danger" onClick={() => { openRejectModal(viewReq, 'additional'); }}>❌ Reject</Button>
                  </>
                )}
                {viewReq.status === 'Pending Final Approval' && (() => { const u = USERS.find(x => x.username === viewReq.submittedBy); return u ? actingAs.some(a => getManager(u)?.username === a.username) : false; })() && (
                  <>
                    <Button variant="primary" style={{ background: '#1F6E43' }} onClick={() => { handleApproveFinal(viewReq); setViewReq(null); }}> Approve</Button>
                    <Button variant="danger" onClick={() => { openRejectModal(viewReq, 'final'); }}>❌ Reject</Button>
                  </>
                )}
                {/* Payment Transfer (Finance, after Invoice Approved) */}
                {viewReq.status === 'Invoice Approved' && isFinance && (
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center', width: '100%', marginBottom: 8 }}>
                    <input className="form-input" placeholder="Payment Reference *" value={paymentRef} onChange={e => setPaymentRef(e.target.value)} style={{ flex: 1, padding: '8px', fontSize: 12 }} />
                    <Button variant="primary" style={{ background: 'var(--fac-primary)', color: '#fff', whiteSpace: 'nowrap' }} onClick={() => handleMarkPaymentTransferred(viewReq)} disabled={!paymentRef.trim()}>💰 Mark Payment Transferred</Button>
                  </div>
                )}
                {viewReq.status === 'Completed' && viewReq.submittedBy === currentUser?.username && (
                  <>
                    <Button variant="primary" style={{ background: '#B8AD72' }} onClick={() => { handleCloseReq(viewReq); setViewReq(null); }}>🔒 Close Request</Button>
                    <Button variant="primary" style={{ background: '#fcf4c7', color: '#7A3B13' }} onClick={() => { handleReopen(viewReq); setViewReq(null); }}>🔄 Reopen</Button>
                  </>
                )}
                {viewReq.status === 'Closed' && viewReq.submittedBy === currentUser?.username && (
                  <Button variant="primary" style={{ background: '#fcf4c7', color: '#7A3B13' }} onClick={() => { handleReopen(viewReq); setViewReq(null); }}>🔄 Reopen</Button>
                )}
                {viewReq.status === 'Rejected' && viewReq.submittedBy === currentUser?.username && (
                  <Button variant="primary" style={{ background: '#fcf4c7', color: '#7A3B13' }} onClick={() => { handleReopen(viewReq); setViewReq(null); }}>🔄 Reopen</Button>
                )}
                {viewReq.status === 'Reopened' && viewReq.submittedBy === currentUser?.username && !editMode && (
                  <Button variant="primary" style={{ background: '#126B93' }} onClick={() => handleEditRequest(viewReq)}>✏️ Edit</Button>
                )}
                {editMode && (
                  <>
                    <Button variant="primary" style={{ background: '#1F6E43' }} onClick={() => { handleSaveEdit(viewReq); setViewReq(null); }}>💾 Save</Button>
                    <Button variant="secondary" onClick={() => setEditMode(false)}>Cancel</Button>
                  </>
                )}
                {/* Manual status override for Super Admin */}
                {currentUser?.role === 'Super Admin' && !editMode && (
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginLeft: 'auto' }}>
                    <select className="form-input" value={statusUpdate} onChange={e => setStatusUpdate(e.target.value)} style={{ padding: '6px 8px', fontSize: 12, width: 140 }}>
                      <option value="">Change status…</option>
                      {STATUS_FLOW.filter(s => s !== viewReq.status).map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <Button size="sm" style={{ background: '#E1EEF7', color: 'var(--fac-primary)' }} onClick={() => handleStatusOverride(viewReq)} disabled={!statusUpdate}>Apply</Button>
                  </div>
                )}
                <Button variant="secondary" onClick={() => { setEditMode(false); setViewReq(null); }}>Close</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Finance Dashboard */}
      {tab === 'finance' && (
        <div>
          {/* Summary Cards */}
          <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', marginBottom: 14 }}>
            {[
              { label: 'Total LPOs', value: (finSummary as any).totalLpos ?? finLpos.fromReqs.length + finLpos.fromLegacy.length, icon: '📋', color: '#126B93' },
              { label: 'Total LPO Value', value: `AED ${((finSummary as any).totalLpoValue || 0).toFixed(2)}`, icon: '💰', color: '#005172' },
              { label: 'Approved Invoices', value: (finSummary as any).totalApprovedInvoices || 0, icon: '✅', color: '#1F6E43' },
              { label: 'Rejected Invoices', value: (finSummary as any).totalRejectedInvoices || 0, icon: '❌', color: '#A32A22' },
              { label: 'Pending Approvals', value: (finSummary as any).pendingInvoiceApprovals || 0, icon: '⏳', color: '#B8AD72' },
              { label: 'Total Invoice Value', value: `AED ${((finSummary as any).totalInvoiceValue || 0).toFixed(2)}`, icon: '📄', color: '#7A3B13' },
              { label: 'Pending Payments', value: (finSummary as any).pendingPayments || 0, icon: '⏳', color: '#A32A22' },
              { label: 'Amount Paid', value: `AED ${((finSummary as any).totalAmountPaid || 0).toFixed(2)}`, icon: '✅', color: '#1F6E43' },
              { label: 'Outstanding', value: `AED ${((finSummary as any).outstandingPaymentAmount || 0).toFixed(2)}`, icon: '🔴', color: '#A32A22' },
              { label: 'Completed Payments', value: (finSummary as any).completedPayments || 0, icon: '🏁', color: '#0A3E56' },
            ].map((stat, idx) => (
              <div key={stat.label} className={`kpi-card k${idx + 1}`} style={{ borderTop: `3px solid ${stat.color}` }}>
                <div className="kpi-top"><div className="kpi-icon">{stat.icon}</div></div>
                <div className="kpi-label">{stat.label}</div>
                <div className="kpi-value" style={{ fontSize: stat.label.includes('Value') || stat.label === 'Outstanding' ? 14 : 22 }}>{stat.value}</div>
              </div>
            ))}
          </div>
          {/* Finance Records Table */}
          <div className="panel" style={{ marginBottom: 14 }}>
            <div className="panel-head">
              <div>
                <div className="panel-title">Finance Records</div>
                <div className="panel-sub">{finLpos.fromReqs.length + finLpos.fromLegacy.length} total records</div>
              </div>
            </div>
            <div style={{ overflowX: 'auto', fontSize: 12 }}>
              <table className="dash-table" style={{ width: '100%', minWidth: 1000 }}>
                <thead><tr>
                  {['Doc No', 'Type', 'Request ID', 'Title', 'Vendor', 'Dept', 'Requester', 'Date', 'Amount (AED)', 'Invoice', 'Payment', 'Status'].map(h => <th key={h} style={{ padding: '6px 8px', textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {finLpos.fromReqs.map(r => {
                    const info = lpoInfo(r);
                    const payStatus = info.paymentRef ? `Paid (${info.paymentRef})` : info.status === 'Completed' ? 'Paid' : info.status === 'Invoice Approved' ? 'Pending' : '—';
                    const docType = info.finDocType || 'LPO';
                    return (
                      <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => { setTab('mine'); setViewReq(r); }}>
                        <td style={{ padding: '6px 8px', fontWeight: 600 }}>{info.lpoNumber || '—'}</td>
                        <td style={{ padding: '6px 8px' }}><span style={{ fontSize: 12, padding: '2px 6px', borderRadius: 10, fontWeight: 600, background: docType === 'LPO' ? '#e0f2fe' : docType === 'Purchase' ? '#fcf4c7' : docType === 'Payment' ? '#ddfce6' : docType === 'Budget' ? '#fee8dd' : docType === 'Invoice' ? '#fee3de' : '#f2f0ec', color: docType === 'LPO' ? '#126b93' : docType === 'Purchase' ? '#914103' : docType === 'Payment' ? '#1F6E43' : docType === 'Budget' ? '#005172' : docType === 'Invoice' ? '#A32A22' : '#666' }}>{docType}</span></td>
                        <td style={{ padding: '6px 8px', fontSize: 12, color: 'var(--muted)' }}>{r.id}</td>
                        <td style={{ padding: '6px 8px', maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</td>
                        <td style={{ padding: '6px 8px' }}>{info.lpoSupplier || '—'}</td>
                        <td style={{ padding: '6px 8px' }}>{r.submittedDept || '—'}</td>
                        <td style={{ padding: '6px 8px' }}>{r.submittedName}</td>
                        <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>{info.lpoDate ? info.lpoDate.slice(0, 10) : r.date}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 600 }}>{(info.lpoTotal || 0).toFixed(2)}</td>
                        <td style={{ padding: '6px 8px' }}>
                          {info.invNumber ? <span><div style={{ fontWeight: 600 }}>{info.invNumber}</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>AED {(info.invAmount || 0).toFixed(2)}</div></span> : '—'}
                        </td>
                        <td style={{ padding: '6px 8px' }}>
                          <span style={{ color: payStatus === 'Paid' ? '#1F6E43' : payStatus === 'Pending' ? '#B8AD72' : 'var(--muted)', fontWeight: payStatus === 'Paid' ? 600 : 400 }}>{payStatus}</span>
                        </td>
                        <td style={{ padding: '6px 8px' }}>{statusBadge(r.status)}</td>
                      </tr>
                    );
                  })}
                  {finLpos.fromLegacy.map((l: any) => (
                    <tr key={l.id} style={{ color: 'var(--text-sub)', fontStyle: 'italic' }}>
                      <td style={{ padding: '6px 8px' }}>{l.id}</td>
                      <td style={{ padding: '6px 8px' }}><span style={{ fontSize: 12, padding: '2px 6px', borderRadius: 10, background: '#e0f2fe', color: '#126b93', fontWeight: 600 }}>{l.category || 'LPO'}</span></td>
                      <td style={{ padding: '6px 8px', fontSize: 12 }}>—</td>
                      <td style={{ padding: '6px 8px', maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.description}</td>
                      <td style={{ padding: '6px 8px' }}>{l.supplier}</td>
                      <td style={{ padding: '6px 8px' }}>{l.dept || '—'}</td>
                      <td style={{ padding: '6px 8px' }}>{l.createdBy || '—'}</td>
                      <td style={{ padding: '6px 8px' }}>{l.date}</td>
                      <td style={{ padding: '6px 8px' }}>{(l.amount || 0).toFixed(2)}</td>
                      <td style={{ padding: '6px 8px' }}>{l.invoiceNo || '—'}</td>
                      <td style={{ padding: '6px 8px' }}>{l.paymentStatus || l.status}</td>
                      <td style={{ padding: '6px 8px' }}>{l.status}</td>
                    </tr>
                  ))}
                  {finLpos.fromReqs.length === 0 && finLpos.fromLegacy.length === 0 && (
                    <tr><td colSpan={12} style={{ padding: '20px', textAlign: 'center', color: 'var(--muted)' }}>No finance records found</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          {/* Finance Requests Workflow (legacy) */}
          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">Finance Requests Workflow</div>
                <div className="panel-sub">Legacy finance request system</div>
              </div>
            </div>
            <div style={{ padding: '12px 14px' }}>
              <FinanceRequestWorkflow />
            </div>
          </div>
        </div>
      )}

      {/* Reports & Analytics */}
      {tab === 'reports' && (
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Reports & Analytics</div>
              <div className="panel-sub">Request statistics and metrics</div>
            </div>
          </div>
          <div>
            <div className="section-header">
              <div className="section-title">Request Status Overview</div>
              <div className="section-sub">Current distribution across statuses</div>
            </div>
            <div className="kpi-grid" style={{gridTemplateColumns:'repeat(auto-fill, minmax(180px, 1fr))'}}>
              {[
                { label: 'Total Requests', value: requests.length, trend: 'All time' },
                { label: 'Pending Dept Approval', value: requests.filter(r => r.status === 'Pending Department Approval').length, trend: 'Awaiting dept' },
                { label: 'Pending GM Approval', value: requests.filter(r => r.status === 'Pending GM Approval' || (r.deptHeadApproval === 'Approved' && r.managerApproval !== 'Approved' && r.managerApproval !== 'Rejected')).length, trend: 'Awaiting GM' },
                { label: 'In Progress', value: requests.filter(r => r.status === 'In Progress').length, trend: 'Active' },
                { label: 'Completed', value: requests.filter(r => r.status === 'Completed').length, trend: 'Done' },
                { label: 'Closed', value: requests.filter(r => r.status === 'Closed').length, trend: 'Archived' },
                { label: 'Rejected', value: requests.filter(r => r.status === 'Rejected').length, trend: 'Declined' },
                { label: 'On Hold', value: requests.filter(r => r.status === 'On Hold').length, trend: 'Paused' },
                { label: 'Overdue', value: requests.filter(r => r.dueDate && r.dueDate < now().slice(0, 10) && r.status !== 'Completed' && r.status !== 'Closed').length, trend: 'Past due' },
              ].map((stat, idx) => (
                <div key={stat.label} className={`kpi-card k${idx + 1}`}>
                  <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" width="18" height="18"><circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2"/></svg></div></div>
                  <div className="kpi-label">{stat.label}</div>
                  <div className="kpi-value">{stat.value}</div>
                  <div className="kpi-trend trend-up">{stat.trend}</div>
                </div>
              ))}
            </div>
            <div className="section-header" style={{marginTop:20}}>
              <div className="section-title">Requests by Priority</div>
              <div className="section-sub">Priority distribution breakdown</div>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {['Urgent', 'High', 'Medium', 'Low'].map(p => {
                const count = requests.filter(r => r.priority === p).length;
                const pct = requests.length ? Math.round(count / requests.length * 100) : 0;
                return (
                  <div key={p} style={{ flex: 1, minWidth: 120, background: 'var(--input-bg)', borderRadius: 10, padding: 12, textAlign: 'center' }}>
                    <div style={{ fontSize: 20, fontWeight: 700, color: priorityColor(p) }}>{count}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{p} ({pct}%)</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'calendar' && (
        <CalendarView moduleName="Requests" lsKey="req_calendar" eventTypes={[
          { type: 'Submission', color: '#126B93', icon: '' },
          { type: 'Approval', color: '#A85622', icon: '' },
          { type: 'Deadline', color: '#C4332A', icon: '⏰' },
          { type: 'Meeting', color: '#005172', icon: '' },
          { type: 'Review', color: '#7A3B13', icon: '' },
        ]} />
      )}

      {/* Reject confirmation modal */}
      {rejectTarget && (
        <div className="modal-overlay" onClick={() => setRejectTarget(null)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 'min(400px,94vw)' }}>
            <div className="form-head">
              <div className="form-title">❌ Reject Request</div>
              <button className="form-close" onClick={() => setRejectTarget(null)}>✕</button>
            </div>
            <div className="form-body">
              <div className="form-group">
                <label className="form-label">Remarks *</label>
                <textarea
                  className="form-input"
                  rows={4}
                  placeholder="Enter reason for rejection..."
                  value={rejectRemarks}
                  onChange={e => setRejectRemarks(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="form-actions">
                <Button variant="secondary" onClick={() => setRejectTarget(null)}>Cancel</Button>
                <Button
                  variant="danger"
                  onClick={confirmReject}
                  disabled={!rejectRemarks.trim()}
                >Reject</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Document Preview Modal ─── */}
      {previewDoc && (
        <div className="modal-overlay" onClick={() => setPreviewDoc(null)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 'min(800px,94vw)', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
            <div className="form-head">
              <div className="form-title">📄 {previewDoc.name}</div>
              <button className="form-close" onClick={() => setPreviewDoc(null)}>✕</button>
            </div>
            <div style={{ flex: 1, overflow: 'auto', padding: 12, display: 'flex', justifyContent: 'center', background: '#f7f5f1' }}>
              {previewDoc.src.startsWith('data:image/') ? (
                <img src={previewDoc.src} alt={previewDoc.name} style={{ maxWidth: '100%', maxHeight: '80vh', objectFit: 'contain', borderRadius: 6 }} />
              ) : (
                <iframe src={previewDoc.src} style={{ width: '100%', height: '80vh', border: 'none', borderRadius: 6 }} title={previewDoc.name} />
              )}
            </div>
            <div style={{ padding: '8px 12px', display: 'flex', gap: 6, justifyContent: 'flex-end', borderTop: '1px solid var(--border)' }}>
              <a href={previewDoc.src} download={previewDoc.name} style={{ fontSize: 12, color: '#126B93', textDecoration: 'underline', cursor: 'pointer' }}>⬇ Download</a>
              <Button size="sm" onClick={() => setPreviewDoc(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── LPO Creation Modal ─── */}
      {showLpoForm && viewReq && (
        <div className="modal-overlay" onClick={() => setShowLpoForm(false)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 'min(600px,94vw)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="form-head">
              <div className="form-title">📋 Create LPO</div>
              <button className="form-close" onClick={() => setShowLpoForm(false)}>✕</button>
            </div>
            <div className="form-body">
              <div className="form-group">
                <label className="form-label">Supplier *</label>
                <input className="form-input" placeholder="Type supplier name..." value={lpoSupplier} onChange={e => setLpoSupplier(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">LPO Date</label>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', padding: '6px 0' }}>{new Date().toLocaleString()}</div>
              </div>
              <div className="form-group">
                <label className="form-label">Items / Services *</label>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>Add at least one item</div>
                {lpoItems.map((item, i) => (
                  <div key={i} style={{ display: 'flex', gap: 4, marginBottom: 4, alignItems: 'center' }}>
                    <input className="form-input" placeholder="Description" value={item.description} onChange={e => { const n = [...lpoItems]; n[i] = { ...n[i], description: e.target.value }; setLpoItems(n); }} style={{ flex: 2, fontSize: 12, padding: '4px 8px' }} />
                    <input className="form-input" type="number" placeholder="Qty" min={1} value={item.qty} onChange={e => { const n = [...lpoItems]; n[i] = { ...n[i], qty: Math.max(1, Number(e.target.value)) }; setLpoItems(n); }} style={{ flex: 0.5, fontSize: 12, padding: '4px 8px', width: 50 }} />
                    <input className="form-input" type="number" placeholder="Unit Price" min={0} step={0.01} value={item.unitPrice || ''} onChange={e => { const n = [...lpoItems]; n[i] = { ...n[i], unitPrice: Number(e.target.value) || 0 }; setLpoItems(n); }} style={{ flex: 0.8, fontSize: 12, padding: '4px 8px' }} />
                    <span style={{ fontSize: 12, fontWeight: 600, minWidth: 50, textAlign: 'right' }}>AED {(item.qty * item.unitPrice).toFixed(2)}</span>
                    {lpoItems.length > 1 && <Button size="sm" style={{ background: '#fee3de', color: 'var(--fac-danger)', padding: '2px 6px' }} onClick={() => setLpoItems(lpoItems.filter((_, idx) => idx !== i))}>✕</Button>}
                  </div>
                ))}
                <Button size="sm" style={{ fontSize: 12, padding: '2px 8px' }} onClick={() => setLpoItems([...lpoItems, { description: '', qty: 1, unitPrice: 0 }])}>+ Add Item</Button>
                <div style={{ marginTop: 6, fontWeight: 700, textAlign: 'right', fontSize: 14 }}>Total: AED {lpoItems.reduce((s, i) => s + (i.qty * i.unitPrice), 0).toFixed(2)}</div>
              </div>

              <div className="form-group">
                <label className="form-label">Signed LPO Document (PDF/Word)</label>
                <input type="file" accept=".pdf,.doc,.docx" onChange={e => {
                  const f = e.target.files?.[0];
                  if (f) { const reader = new FileReader(); reader.onload = () => setLpoSignedDoc({ name: f.name, data: reader.result as string }); reader.readAsDataURL(f); }
                }} style={{ fontSize: 12 }} />
                {lpoSignedDoc && <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>✓ {lpoSignedDoc.name}</span>}
              </div>
              <div className="form-actions">
                <Button variant="secondary" onClick={() => setShowLpoForm(false)}>Cancel</Button>
                <Button variant="primary" onClick={() => handleSaveLpo(viewReq)} disabled={!lpoSupplier || !lpoItems.some(i => i.description)} style={{ background: 'var(--fac-primary)' }}>💾 Save LPO</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Generic Finance Document Creation Modal ─── */}
      {showFinDocForm && viewReq && (
        <div className="modal-overlay" onClick={() => setShowFinDocForm(false)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 'min(600px,94vw)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="form-head">
              <div className="form-title">📋 Create {finDocLabel}</div>
              <button className="form-close" onClick={() => setShowFinDocForm(false)}>✕</button>
            </div>
            <div className="form-body">
              {(finDocType === 'Payment' || finDocType === 'Petty Cash') && (
                <>
                  <div className="form-group">
                    <label className="form-label">Payee / Supplier</label>
                    <input className="form-input" placeholder="Payee name..." value={finDocFormSupplier} onChange={e => setFinDocFormSupplier(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Amount (AED) *</label>
                    <input className="form-input" type="number" min={0} step={0.01} placeholder="0.00" value={finDocFormAmount || ''} onChange={e => setFinDocFormAmount(Number(e.target.value))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Justification / Description *</label>
                    <textarea className="form-input" rows={3} placeholder="Purpose or justification..." value={finDocFormJustification} onChange={e => setFinDocFormJustification(e.target.value)} style={{ fontSize: 12 }} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Receipt / Supporting Document</label>
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={e => { const f = e.target.files?.[0]; if (f) { const reader = new FileReader(); reader.onload = () => setFinDocFormReceipt({ name: f.name, data: reader.result as string }); reader.readAsDataURL(f); } }} style={{ fontSize: 12 }} />
                    {finDocFormReceipt && <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>✓ {finDocFormReceipt.name}</span>}
                  </div>
                </>
              )}
              {finDocType === 'Budget' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Amount (AED) *</label>
                    <input className="form-input" type="number" min={0} step={0.01} placeholder="0.00" value={finDocFormAmount || ''} onChange={e => setFinDocFormAmount(Number(e.target.value))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Justification / Description *</label>
                    <textarea className="form-input" rows={3} placeholder="Budget justification..." value={finDocFormJustification} onChange={e => setFinDocFormJustification(e.target.value)} style={{ fontSize: 12 }} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Supporting Document</label>
                    <input type="file" accept=".pdf,.xlsx,.xls,.doc,.docx" onChange={e => { const f = e.target.files?.[0]; if (f) { const reader = new FileReader(); reader.onload = () => setFinDocFormReceipt({ name: f.name, data: reader.result as string }); reader.readAsDataURL(f); } }} style={{ fontSize: 12 }} />
                    {finDocFormReceipt && <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>✓ {finDocFormReceipt.name}</span>}
                  </div>
                </>
              )}
              {finDocType === 'Invoice' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Supplier *</label>
                    <input className="form-input" placeholder="Supplier name..." value={finDocFormSupplier} onChange={e => setFinDocFormSupplier(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Invoice Amount (AED) *</label>
                    <input className="form-input" type="number" min={0} step={0.01} placeholder="0.00" value={finDocFormAmount || ''} onChange={e => setFinDocFormAmount(Number(e.target.value))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Invoice Document *</label>
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={e => { const f = e.target.files?.[0]; if (f) { const reader = new FileReader(); reader.onload = () => setFinDocFormReceipt({ name: f.name, data: reader.result as string }); reader.readAsDataURL(f); } }} style={{ fontSize: 12 }} />
                    {finDocFormReceipt && <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>✓ {finDocFormReceipt.name}</span>}
                  </div>
                </>
              )}
              <div className="form-actions">
                <Button variant="secondary" onClick={() => setShowFinDocForm(false)}>Cancel</Button>
                <Button variant="primary" onClick={() => handleSaveFinDoc(viewReq)} disabled={
                  (finDocType === 'Payment' || finDocType === 'Petty Cash' || finDocType === 'Budget') && !finDocFormAmount
                } style={{ background: 'var(--fac-primary)' }}>💾 Save {finDocLabel}</Button>
              </div>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  </div>
  );
}
