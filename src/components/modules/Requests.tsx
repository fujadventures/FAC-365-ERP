'use client';

import { useState, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import { USERS, getManager, getDeptHead } from '@/data/users';
import { DEPT_TO_MODULE } from '@/data/constants';
import type { ERPRequest } from '@/types';
import CalendarView from '@/components/ui/CalendarView';
import { ApprovalChainWidget } from '@/components/approval/ApprovalChain';

const EQUIP_CATS: { icon: string; label: string; items: string[] }[] = [
  { icon: '', label: 'Climbing Equipment', items: ['Helmets', 'Harnesses', 'Ropes (Static / Dynamic)', 'Carabiners', 'Belay Devices', 'Quickdraws', 'Climbing Shoes', 'Chalk Bags'] },
  { icon: '', label: 'Trekking & Outdoor Gear', items: ['Backpacks', 'Tents', 'Sleeping Bags', 'Mats', 'Trekking Poles', 'Torches / Headlamps'] },
  { icon: '', label: 'Safety Equipment', items: ['First Aid Kits', 'Safety Locks', 'Emergency Ropes', 'Rescue Kits', 'Reflective Jackets'] },
  { icon: '', label: 'Communication & Tracking', items: ['Walkie Talkies', 'GPS Devices', 'Radio Units', 'Emergency Beacons'] },
  { icon: '', label: 'Support Equipment', items: ['Tool Kits', 'Repair Kits', 'Batteries / Power Banks', 'Water Containers'] },
];

const STOCK_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  Available: { label: 'In Stock', color: '#166534', bg: '#dcfce7' },
  'Low Stock': { label: 'Low Stock', color: '#92400e', bg: '#fef3c7' },
  'Out of Stock': { label: 'Out of Stock', color: '#b83030', bg: '#fee2e2' },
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
  'Pending Final Approval', 'Completed', 'Closed',
  'Rejected', 'On Hold', 'Under Review', 'Reopened',
];

const priorityColor = (p: string) => {
  const m: Record<string, string> = { Low: '#6E6A28', Medium: '#C8960A', High: '#EA580C', Urgent: '#B83030' };
  return m[p] || '#888';
};

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    'Pending Department Approval': 'tag-pending', 'Pending GM Approval': 'tag-pending',
    Assigned: 'tag-progress',
    'In Progress': 'tag-progress', 'Pending Final Approval': 'tag-pending',
    Completed: 'tag-completed', Closed: 'tag-draft', Rejected: 'tag-rejected',
    'On Hold': 'tag-draft', 'Under Review': 'tag-pending', Reopened: 'tag-pending',
  };
  return <span className={`status-tag ${m[s] || 'tag-draft'}`}>{s}</span>;
};

export default function Requests() {
  const {
    currentUser, requests, notifications, openReqModal,
    updateRequest, addComment, addNotification, addAuditLog,
    markNotifRead, markAllNotifRead, lang,
  } = useERP();

  const [tab, setTab] = useState<'mine' | 'assigned' | 'approvals' | 'dept' | 'progress' | 'onhold' | 'completed' | 'closed' | 'reports' | 'calendar'>('mine');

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
  const [filterPriority, setFilterPriority] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [commentText, setCommentText] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [actionFile, setActionFile] = useState('');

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
  const assignedToMe = requests.filter(r => r.assignedOfficer === currentUser?.username && r.submittedBy !== currentUser?.username);
  const pendingApprovals = requests.filter(r => {
    if (!currentUser) return false;
    const isDeptApproval = r.status === 'Pending Department Approval';
    const isFinalApproval = r.status === 'Pending Final Approval';
    const isMgr = currentUser.role === 'Manager' || currentUser.role === 'Super Admin';
    const isDeptMgr = isMgr && DEPT_TO_MODULE[currentUser.dept] === r.targetDept;
    const submitterUser = USERS.find(u => u.username === r.submittedBy);
    const isSubmitterMgr = submitterUser ? getManager(submitterUser)?.username === currentUser.username : false;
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

  const myNotifs = notifications.filter(n => n.user === currentUser?.username && !n.read);
  const userList = USERS.filter(u => u.username !== currentUser?.username);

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
      <div className="section-header">
        <div className="section-title">Request Management</div>
        <div className="section-sub">Full lifecycle approval workflow system</div>
      </div>
      <div style={{ display: 'flex', gap: 20 }}>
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
                {t.id === 'reports' && <><path d="M4 16V8M9 16V4M14 16v-5M19 16H2" /></>}
                {t.id === 'calendar' && <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></>}
              </svg>
              <span>{t.l}</span>
              {(t as any).c > 0 && <span className="mn-count">{(t as any).c}</span>}
            </div>
          ))}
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
              <button className="btn-sm btn-success" style={{ fontSize: 10, padding: '4px 10px' }}
                onClick={e => { e.stopPropagation(); handleCreateEquipRequest(); }}>
                📨 Create Request
              </button>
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
                  style={{ width: '100%', padding: '8px 12px 8px 32px', fontSize: 12, borderRadius: 8, border: '1px solid var(--border)' }} />
                <span style={{ position: 'absolute', left: 10, top: 8, fontSize: 12, opacity: 0.5 }}>🔍</span>
              </div>
              <select className="form-input" value={equipPriority} onChange={e => setEquipPriority(e.target.value as typeof equipPriority)}
                style={{ padding: '8px 12px', fontSize: 12, borderRadius: 8, minWidth: 110 }}>
                <option value="Low">🟢 Low</option>
                <option value="Medium">🟡 Medium</option>
                <option value="High">🟠 High</option>
                <option value="Urgent">🔴 Urgent</option>
              </select>
              <input className="form-input" placeholder="Purpose / Trip name..." value={equipPurpose}
                onChange={e => setEquipPurpose(e.target.value)} style={{ flex: 1, minWidth: 150, padding: '8px 12px', fontSize: 12, borderRadius: 8 }} />
              {!equipAttach ? (
                <>
                  <input type="file" id="equipAttachInput" style={{ display: 'none' }} onChange={handleEquipAttach} />
                  <button className="btn-sm" style={{ fontSize: 10, padding: '6px 10px' }}
                    onClick={() => document.getElementById('equipAttachInput')?.click()}>📎 Attach</button>
                </>
              ) : (
                <span style={{ fontSize: 11, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 6 }}>
                  📎 {equipAttach.name}
                  <span style={{ cursor: 'pointer', color: '#C53030', marginLeft: 4 }} onClick={() => setEquipAttach(null)}>✕</span>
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
                      display: 'flex', alignItems: 'center', gap: 5, padding: '6px 12px', borderRadius: 20, fontSize: 11, fontWeight: 600,
                      border: `2px solid ${activeEquipCat === cat.label ? '#0D9488' : 'var(--border)'}`,
                      background: activeEquipCat === cat.label ? 'rgba(13,148,136,0.1)' : catSelected ? 'rgba(13,148,136,0.06)' : 'transparent',
                      color: activeEquipCat === cat.label ? '#0D9488' : 'var(--text-sub)', cursor: 'pointer', transition: 'all 0.15s',
                    }}>
                    <span>{cat.icon}</span>
                    <span>{cat.label}</span>
                    {catSelected && <span style={{ background: '#0D9488', color: '#fff', fontSize: 9, borderRadius: '50%', width: 16, height: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{cat.items.filter(i => selectedEquip[i]).length}</span>}
                  </button>
                );
              })}
            </div>

            {/* Expanded categories / items */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {equipFilteredCats.map(cat => (
                <div key={cat.label} className="card-sm" style={{ padding: 0, overflow: 'hidden', border: activeEquipCat && activeEquipCat !== cat.label ? '1px solid var(--border)' : '1px solid rgba(13,148,136,0.2)' }}>
                  {/* Category header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', cursor: 'pointer', background: expandedCats.has(cat.label) ? 'rgba(13,148,136,0.04)' : 'transparent' }}
                    onClick={() => toggleCat(cat.label)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 14 }}>{cat.icon}</span>
                      <span style={{ fontWeight: 700, fontSize: 12 }}>{cat.label}</span>
                      <span style={{ fontSize: 10, color: 'var(--muted)' }}>({cat.items.length})</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button className="btn-sm" style={{ fontSize: 9, padding: '2px 8px' }}
                        onClick={e => { e.stopPropagation(); toggleSelectAll(cat.label, cat.items); }}>
                        {cat.items.filter(i => !equipSearch || i.toLowerCase().includes(equipSearch.toLowerCase())).every(i => selectedEquip[i]) ? 'Deselect All' : 'Select All'}
                      </button>
                      <span style={{ fontSize: 10, color: 'var(--muted)', transition: 'transform 0.2s', transform: expandedCats.has(cat.label) ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</span>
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
                            borderRadius: 8, cursor: 'pointer', fontSize: 11,
                            background: sel ? 'rgba(13,148,136,0.06)' : 'var(--input-bg)',
                            border: sel ? '1px solid rgba(13,148,136,0.3)' : '1px solid transparent',
                            transition: 'all 0.12s',
                          }} onClick={() => toggleItem(item)}>
                            <input type="checkbox" checked={!!sel} onChange={() => toggleItem(item)}
                              style={{ accentColor: '#0D9488', marginTop: 2, flexShrink: 0 }} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-main)' }}>{item}</div>
                              <span style={{ fontSize: 9, padding: '1px 6px', borderRadius: 8, fontWeight: 600, color: st.color, background: st.bg, display: 'inline-block', marginTop: 1 }}>
                                {st.label}
                              </span>
                              {sel && (
                                <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 3 }} onClick={e => e.stopPropagation()}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                    <span style={{ fontSize: 9, color: 'var(--muted)' }}>Qty:</span>
                                    <input type="number" min={1} max={99} value={sel.qty}
                                      onChange={e => updateItemQty(item, Number(e.target.value))}
                                      style={{ width: 50, padding: '2px 4px', fontSize: 10, borderRadius: 4, border: '1px solid var(--border)', background: 'var(--card)' }} />
                                  </div>
                                  <input placeholder="Notes..." value={sel.notes}
                                    onChange={e => updateItemNotes(item, e.target.value)}
                                    style={{ width: '100%', padding: '2px 6px', fontSize: 9, borderRadius: 4, border: '1px solid var(--border)', background: 'var(--card)' }} />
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

      

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
        <button className="btn-primary" onClick={openReqModal}>+ New Request</button>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <select className="form-input" value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={{ flex: 1, minWidth: 130, padding: '8px 10px', fontSize: 12 }}>
          <option value="">All Statuses</option>
          {STATUS_FLOW.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="form-input" value={filterPriority} onChange={e => setFilterPriority(e.target.value)} style={{ flex: 1, minWidth: 110, padding: '8px 10px', fontSize: 12 }}>
          <option value="">All Priorities</option>
          {['Low', 'Medium', 'High', 'Urgent'].map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className="form-input" value={filterDept} onChange={e => setFilterDept(e.target.value)} style={{ flex: 1, minWidth: 150, padding: '8px 10px', fontSize: 12 }}>
          <option value="">All Departments</option>
          {Object.entries(DEPT_MAP).map(([k, v]) => <option key={k} value={v}>{v}</option>)}
        </select>
        {(filterStatus || filterPriority || filterDept) && (
          <button className="btn-sm" style={{ background: '#fee2e2', color: '#C53030', padding: '8px 12px', alignSelf: 'flex-end' }} onClick={() => { setFilterStatus(''); setFilterPriority(''); setFilterDept(''); }}>Clear</button>
        )}
      </div>

      {filtered.length === 0 ? (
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
          {filtered.map(req => (
            <div key={req.id} className="card-sm" style={{ cursor: 'pointer' }} onClick={() => openViewReq(req)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 160 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3, flexWrap: 'wrap' }}>
                    <span className="td-mono" style={{ fontSize: 10 }}>{req.id}</span>
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-main)' }}>{req.title}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 700, color: priorityColor(req.priority), padding: '1px 6px', borderRadius: 4, background: `${priorityColor(req.priority)}18` }}>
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
                  <div style={{ fontSize: 11, color: 'var(--text-sub)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <span>{req.submittedName}</span>
                    <span>→ {DEPT_MAP[req.targetDept] || req.targetDept}</span>
                    <span>{req.date}</span>
                    {req.dueDate && <span style={{ color: '#C53030' }}> {req.dueDate}</span>}
                  </div>
                  <div style={{ marginTop: 4 }}>{statusBadge(req.status)}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, flexWrap: 'wrap' }} onClick={e => e.stopPropagation()}>
                  <button className="btn-sm" style={{ background: '#f0f0f0', color: 'var(--text-main)' }} onClick={() => openViewReq(req)}>👁 View</button>
                  {req.status === 'Pending Department Approval' && (
                    (() => {
                      const isDeptMgr = (currentUser?.role === 'Manager' || currentUser?.role === 'Super Admin') &&
                        (currentUser?.role === 'Super Admin' || DEPT_TO_MODULE[currentUser?.dept || ''] === req.targetDept);
                      if (!isDeptMgr) return null;
                      const deptUsers = USERS.filter(u =>
                        DEPT_TO_MODULE[u.dept] === req.targetDept && u.role !== 'Super Admin'
                      );
                      return (
                        <>
                          {req.deptHeadApproval !== 'Approved' && (
                            <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A' }} onClick={() => { handleDeptHeadApprove(req); setViewReq(null); }}>Dept Head Approve</button>
                          )}
                          <select className="form-input" style={{ padding: '4px 6px', fontSize: 11, width: 130 }}
                            value={assignOfficer} onChange={e => setAssignOfficer(e.target.value)}>
                            <option value="">Select officer…</option>
                            {deptUsers.map(u => <option key={u.username} value={u.username}>{u.name}</option>)}
                          </select>
                          <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A' }} onClick={() => { handleDeptApprove(req); setViewReq(null); }} disabled={!assignOfficer}>Approve & Assign</button>
                          <button className="btn-sm" style={{ background: '#fee2e2', color: '#C53030' }} onClick={() => { openRejectModal(req, 'dept'); }}>Reject</button>
                        </>
                      );
                    })()
                  )}
                  {req.deptHeadApproval === 'Approved' && (req.managerApproval === null || req.managerApproval === 'Pending') && currentUser?.role === 'Super Admin' && (
                    <>
                      <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A' }} onClick={() => { handleGMApprove(req); setViewReq(null); }}>GM Approve</button>
                      <button className="btn-sm" style={{ background: '#fee2e2', color: '#C53030' }} onClick={() => { handleGMReject(req); setViewReq(null); }}>GM Reject</button>
                    </>
                  )}
                  {req.status === 'Assigned' && req.assignedOfficer === currentUser?.username && (
                    <>
                      <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A' }} onClick={() => { handleOfficerAccept(req); setViewReq(null); }}>Accept</button>
                      <button className="btn-sm" style={{ background: '#fee2e2', color: '#C53030' }} onClick={() => { openRejectModal(req, 'officer'); }}>Reject</button>
                    </>
                  )}
                  {req.status === 'In Progress' && req.assignedOfficer === currentUser?.username && (
                    <>
                      <select className="form-input" style={{ padding: '4px 6px', fontSize: 11, width: 130 }}
                        value={finalApprover} onChange={e => setFinalApprover(e.target.value)} onClick={e => e.stopPropagation()}>
                        <option value="">Send to…</option>
                        {USERS.filter(u => (u.role === 'Manager' || u.role === 'Super Admin') && u.username !== currentUser?.username).map(u =>
                          <option key={u.username} value={u.username}>{u.name}</option>
                        )}
                      </select>
                      <button className="btn-sm" style={{ background: '#0D9488', color: '#fff' }} onClick={() => { handleSubmitForApproval(req); setViewReq(null); }} disabled={!finalApprover}>Submit for Approval</button>
                      <button className="btn-sm" style={{ background: '#E0EFF5', color: '#7A3B15' }} onClick={() => { handlePutOnHold(req); setViewReq(null); }}>Hold</button>
                      <button className="btn-sm" style={{ background: '#E0EFF5', color: '#005172' }} onClick={() => { handleMarkUnderReview(req); setViewReq(null); }}>Review</button>
                      <button className="btn-sm" style={{ background: '#E0EFF5', color: '#C8960A' }} onClick={() => { handlePendingAddApproval(req); setViewReq(null); }}>Add Approval</button>
                    </>
                  )}
                  {req.status === 'Under Review' && req.assignedOfficer === currentUser?.username && (
                    <>
                      <select className="form-input" style={{ padding: '4px 6px', fontSize: 11, width: 130 }}
                        value={finalApprover} onChange={e => setFinalApprover(e.target.value)} onClick={e => e.stopPropagation()}>
                        <option value="">Send to…</option>
                        {USERS.filter(u => (u.role === 'Manager' || u.role === 'Super Admin') && u.username !== currentUser?.username).map(u =>
                          <option key={u.username} value={u.username}>{u.name}</option>
                        )}
                      </select>
                      <button className="btn-sm" style={{ background: '#0D9488', color: '#fff' }} onClick={() => { handleSubmitForApproval(req); setViewReq(null); }} disabled={!finalApprover}>Submit for Approval</button>
                      <button className="btn-sm" style={{ background: '#E0EFF5', color: '#7A3B15' }} onClick={() => { handlePutOnHold(req); setViewReq(null); }}>Hold</button>
                      <button className="btn-sm" style={{ background: '#E0EFF5', color: '#C8960A' }} onClick={() => { handlePendingAddApproval(req); setViewReq(null); }}>Add Approval</button>
                    </>
                  )}
                  {req.status === 'On Hold' && req.assignedOfficer === currentUser?.username && (
                    <button className="btn-sm" style={{ background: '#E0EFF5', color: '#005172' }} onClick={() => { handleResume(req); setViewReq(null); }}>Resume</button>
                  )}
                  {req.status === 'Pending Additional Approval' && (currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager') && (
                    <>
                      <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A' }} onClick={() => { handleApproveAdditional(req); setViewReq(null); }}>Approve</button>
                      <button className="btn-sm" style={{ background: '#fee2e2', color: '#C53030' }} onClick={() => { openRejectModal(req, 'additional'); }}>Reject</button>
                    </>
                  )}
                  {req.status === 'Pending Final Approval' && (() => { const u = USERS.find(x => x.username === req.submittedBy); return u ? getManager(u)?.username === currentUser?.username : false; })() && (
                    <>
                      <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A' }} onClick={() => { handleApproveFinal(req); setViewReq(null); }}>Approve</button>
                      <button className="btn-sm" style={{ background: '#fee2e2', color: '#C53030' }} onClick={() => { openRejectModal(req, 'final'); }}>Reject</button>
                    </>
                  )}
                  {req.status === 'Completed' && req.submittedBy === currentUser?.username && (
                    <>
                      <button className="btn-sm" onClick={() => { handleCloseReq(req); setViewReq(null); }}>Close</button>
                      <button className="btn-sm" style={{ background: '#fef3c7', color: '#7A3B15' }} onClick={() => { handleReopen(req); setViewReq(null); }}>Reopen</button>
                    </>
                  )}
                  {req.status === 'Closed' && req.submittedBy === currentUser?.username && (
                    <button className="btn-sm" style={{ background: '#fef3c7', color: '#7A3B15' }} onClick={() => { handleReopen(req); setViewReq(null); }}>Reopen</button>
                  )}
                  {req.status === 'Rejected' && req.submittedBy === currentUser?.username && (
                    <button className="btn-sm" style={{ background: '#fef3c7', color: '#7A3B15' }} onClick={() => { handleReopen(req); setViewReq(null); }}>Reopen</button>
                  )}
                  {req.status === 'Reopened' && req.submittedBy === currentUser?.username && (
                    <button className="btn-sm" style={{ background: '#fef3c7', color: '#7A3B15' }} onClick={() => { handleEditRequest(req); }}>Edit</button>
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
                <div><span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Status</span><div style={{ marginTop: 2 }}>{statusBadge(viewReq.status)}</div></div>
                <div><span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Priority</span><div style={{ fontSize: 12, fontWeight: 700, color: priorityColor(viewReq.priority), marginTop: 2 }}>{viewReq.priority}</div></div>
                <div><span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Date</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.date}</div></div>
                <div><span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Submitted By</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.submittedName}</div></div>
                <div><span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Department</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.submittedDept}</div></div>
                <div><span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Employee ID</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.submittedId}</div></div>
                <div><span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Manager</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.managerName}</div></div>
                <div><span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Target Dept</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{DEPT_MAP[viewReq.targetDept] || viewReq.targetDept}</div></div>
                <div><span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Category</span><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginTop: 2 }}>{viewReq.category}</div></div>
                {viewReq.dueDate && <div><span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Due Date</span><div style={{ fontSize: 12, fontWeight: 600, color: '#C53030', marginTop: 2 }}> {viewReq.dueDate}</div></div>}
              </div>

              {/* Approval Chain */}
              <div style={{ background: 'var(--row-hover)', borderRadius: 8, padding: '8px 12px', marginBottom: 12 }}>
                <ApprovalChainWidget approval={{
                  deptHead: { status: viewReq.deptHeadApproval || 'Not Required' },
                  gm: { status: viewReq.managerApproval || 'Not Required' },
                }} targetDept={viewReq.targetDept} />
                {viewReq.assignedOfficer && <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 6 }}><strong>Assigned To:</strong> {viewReq.officerName}</div>}
                {viewReq.resolvedDate && <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 2 }}><strong>Resolved:</strong> {viewReq.resolvedDate}</div>}
              </div>

              {/* Description */}
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Description</span>
                {editMode ? (
                  <textarea className="form-input" rows={4} value={editDesc} onChange={e => setEditDesc(e.target.value)} style={{ marginTop: 4, width: '100%' }} />
                ) : viewReq.description ? (
                  <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{viewReq.description}</div>
                ) : <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>No description</div>}
              </div>
              {viewReq.attachments?.length ? (
                <div style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Attachments</span>
                  {viewReq.attachments.map((att, i) => (
                    <div key={i} style={{ fontSize: 12, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      📎 <a href={att.data} target="_blank" rel="noopener noreferrer" style={{ color: '#0D9488', textDecoration: 'underline', cursor: 'pointer' }}>{att.name}</a>
                      <a href={att.data} download={att.name} style={{ color: 'var(--muted)', fontSize: 11, cursor: 'pointer' }}>⬇ Download</a>
                    </div>
                  ))}
                </div>
              ) : viewReq.attachmentData ? (
                <div style={{ marginBottom: 12, fontSize: 12, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  📎 <a href={viewReq.attachmentData} target="_blank" rel="noopener noreferrer" style={{ color: '#0D9488', textDecoration: 'underline', cursor: 'pointer' }}>{viewReq.attachmentName}</a>
                  <a href={viewReq.attachmentData} download={viewReq.attachmentName} style={{ color: 'var(--muted)', fontSize: 11, cursor: 'pointer' }}>⬇ Download</a>
                </div>
              ) : viewReq.attachmentName ? (
                <div style={{ marginBottom: 12, fontSize: 12, color: 'var(--text-main)' }}>📎 {viewReq.attachmentName}</div>
              ) : null}

              {/* History Timeline */}
              {viewReq.history && viewReq.history.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>History</span>
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 160, overflowY: 'auto' }}>
                    {viewReq.history.map((h, i) => (
                      <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '5px 8px', background: 'var(--input-bg)', borderRadius: 6, fontSize: 11 }}>
                        <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#0D9488', marginTop: 4, flexShrink: 0 }} />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{h.action}{h.details ? <span style={{ fontWeight: 400, color: 'var(--text-sub)' }}> — {h.details}</span> : ''}</div>
                          <div style={{ color: 'var(--muted)', fontSize: 10 }}>{h.userName} · {h.date}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Comments */}
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Comments ({viewReq.comments?.length || 0})</span>
                <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 140, overflowY: 'auto' }}>
                  {(viewReq.comments || []).map(c => (
                    <div key={c.id} style={{ padding: '6px 10px', background: 'var(--input-bg)', borderRadius: 6, fontSize: 11 }}>
                      <strong>{c.userName}</strong> <span style={{ color: 'var(--muted)', fontSize: 10 }}>{c.date}</span>
                      <div style={{ marginTop: 2, color: 'var(--text-main)' }}>{c.message}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Add comment */}
              <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                <input className="form-input" placeholder="Add a comment..." value={commentText}
                  onChange={e => setCommentText(e.target.value)} onKeyDown={e => e.key === 'Enter' && addReqComment()} />
                <button className="btn-sm" onClick={addReqComment} disabled={!commentText.trim()}>Send</button>
              </div>

              {/* Action note + file */}
              <div style={{ display: 'flex', gap: 6, marginBottom: 10, alignItems: 'center' }}>
                <input className="form-input" placeholder="Add a note to this action..." value={actionNote}
                  onChange={e => setActionNote(e.target.value)} style={{ flex: 1 }} />
                <input type="file" id="actionFileInput" style={{ display: 'none' }}
                  onChange={e => { const f = e.target.files?.[0]; setActionFile(f?.name || ''); e.target.value = ''; }} />
                <button className="btn-sm" style={{ background: '#E0EFF5', color: '#005172' }} onClick={() => document.getElementById('actionFileInput')?.click()}>
                  📎 {actionFile ? 'Change File' : 'Attach File'}
                </button>
                {actionFile && <span style={{ fontSize: 11, color: 'var(--muted)' }}>{actionFile}</span>}
              </div>

              {/* Progress bar (In Progress only) */}
              {viewReq.status === 'In Progress' && viewReq.assignedOfficer === currentUser?.username && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Progress</span>
                    <span>{viewReq.progress || 0}%</span>
                  </div>
                  <input type="range" min={0} max={100} value={viewReq.progress || 0}
                    onChange={e => handleUpdateProgress(viewReq, Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#0D9488' }} />
                </div>
              )}

              {/* Transfer Department (officer only) */}
              {(viewReq.status === 'In Progress' || viewReq.status === 'Under Review' || viewReq.status === 'On Hold') && viewReq.assignedOfficer === currentUser?.username && (
                <div style={{ display: 'flex', gap: 6, marginBottom: 10, alignItems: 'center' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)' }}>Transfer to:</span>
                  <select className="form-input" value={transferDept} onChange={e => setTransferDept(e.target.value)} style={{ flex: 1, padding: '6px 8px', fontSize: 11 }}>
                    <option value="">Select department…</option>
                    {Object.keys(DEPT_MAP).filter(id => id !== viewReq.targetDept).map(id => <option key={id} value={id}>{DEPT_MAP[id]}</option>)}
                  </select>
                  <button className="btn-sm" style={{ background: '#E0EFF5', color: '#005172' }} onClick={() => { handleTransferDept(viewReq); setViewReq(null); }} disabled={!transferDept}>Transfer</button>
                </div>
              )}

              {/* Action buttons */}
              <div className="form-actions">
                {viewReq.status === 'Pending Department Approval' && (
                  (() => {
                    const isDeptMgr = (currentUser?.role === 'Manager' || currentUser?.role === 'Super Admin') &&
                      (currentUser?.role === 'Super Admin' || DEPT_TO_MODULE[currentUser?.dept || ''] === viewReq.targetDept);
                    if (!isDeptMgr) return null;
                    const deptUsers = USERS.filter(u =>
                      DEPT_TO_MODULE[u.dept] === viewReq.targetDept && u.role !== 'Super Admin'
                    );
                    return (
                      <>
                        {viewReq.deptHeadApproval !== 'Approved' && (
                          <button className="btn-submit" style={{ background: '#0D9488' }} onClick={() => { handleDeptHeadApprove(viewReq); setViewReq(null); }}> Dept Head Approve</button>
                        )}
                        <select className="form-input" value={assignOfficer} onChange={e => setAssignOfficer(e.target.value)} style={{ flex: 1, padding: '8px', fontSize: 12 }}>
                          <option value="">Select officer…</option>
                          {deptUsers.map(u => <option key={u.username} value={u.username}>{u.name}</option>)}
                        </select>
                        <button className="btn-submit" style={{ background: '#1A6B4A' }} onClick={() => { handleDeptApprove(viewReq); setViewReq(null); }} disabled={!assignOfficer}> Approve & Assign</button>
                        <button className="btn-danger" onClick={() => { openRejectModal(viewReq, 'dept'); }}>❌ Reject</button>
                      </>
                    );
                  })()
                )}
                {viewReq.deptHeadApproval === 'Approved' && (viewReq.managerApproval === null || viewReq.managerApproval === 'Pending') && currentUser?.role === 'Super Admin' && (
                  <>
                    <button className="btn-submit" style={{ background: '#0D9488' }} onClick={() => { handleGMApprove(viewReq); setViewReq(null); }}> GM Approve</button>
                    <button className="btn-danger" onClick={() => { handleGMReject(viewReq); setViewReq(null); }}>❌ GM Reject</button>
                  </>
                )}
                {viewReq.status === 'Assigned' && viewReq.assignedOfficer === currentUser?.username && (
                  <>
                    <button className="btn-submit" style={{ background: '#1A6B4A' }} onClick={() => { handleOfficerAccept(viewReq); setViewReq(null); }}> Accept</button>
                    <button className="btn-danger" onClick={() => { openRejectModal(viewReq, 'officer'); }}>❌ Reject</button>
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
                    <button className="btn-submit" style={{ background: '#0D9488' }} onClick={() => { handleSubmitForApproval(viewReq); setViewReq(null); }} disabled={!finalApprover}>📨 Submit for Approval</button>
                    <button className="btn-submit" style={{ background: '#7A3B15' }} onClick={() => { handlePutOnHold(viewReq); setViewReq(null); }}>⏸ Hold</button>
                    <button className="btn-submit" style={{ background: '#005172' }} onClick={() => { handleMarkUnderReview(viewReq); setViewReq(null); }}>🔍 Review</button>
                    <button className="btn-submit" style={{ background: '#C8960A' }} onClick={() => { handlePendingAddApproval(viewReq); setViewReq(null); }}>➕ Add Approval</button>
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
                    <button className="btn-submit" style={{ background: '#0D9488' }} onClick={() => { handleSubmitForApproval(viewReq); setViewReq(null); }} disabled={!finalApprover}>📨 Submit for Approval</button>
                    <button className="btn-submit" style={{ background: '#7A3B15' }} onClick={() => { handlePutOnHold(viewReq); setViewReq(null); }}>⏸ Hold</button>
                    <button className="btn-submit" style={{ background: '#C8960A' }} onClick={() => { handlePendingAddApproval(viewReq); setViewReq(null); }}>➕ Add Approval</button>
                  </>
                )}
                {viewReq.status === 'On Hold' && viewReq.assignedOfficer === currentUser?.username && (
                  <button className="btn-submit" style={{ background: '#0D9488' }} onClick={() => { handleResume(viewReq); setViewReq(null); }}>▶ Resume</button>
                )}
                {viewReq.status === 'Pending Additional Approval' && (currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager') && (
                  <>
                    <button className="btn-submit" style={{ background: '#1A6B4A' }} onClick={() => { handleApproveAdditional(viewReq); setViewReq(null); }}> Approve</button>
                    <button className="btn-danger" onClick={() => { openRejectModal(viewReq, 'additional'); }}>❌ Reject</button>
                  </>
                )}
                {viewReq.status === 'Pending Final Approval' && (() => { const u = USERS.find(x => x.username === viewReq.submittedBy); return u ? getManager(u)?.username === currentUser?.username : false; })() && (
                  <>
                    <button className="btn-submit" style={{ background: '#1A6B4A' }} onClick={() => { handleApproveFinal(viewReq); setViewReq(null); }}> Approve</button>
                    <button className="btn-danger" onClick={() => { openRejectModal(viewReq, 'final'); }}>❌ Reject</button>
                  </>
                )}
                {viewReq.status === 'Completed' && viewReq.submittedBy === currentUser?.username && (
                  <>
                    <button className="btn-submit" style={{ background: '#C8960A' }} onClick={() => { handleCloseReq(viewReq); setViewReq(null); }}>🔒 Close Request</button>
                    <button className="btn-submit" style={{ background: '#fef3c7', color: '#7A3B15' }} onClick={() => { handleReopen(viewReq); setViewReq(null); }}>🔄 Reopen</button>
                  </>
                )}
                {viewReq.status === 'Closed' && viewReq.submittedBy === currentUser?.username && (
                  <button className="btn-submit" style={{ background: '#fef3c7', color: '#7A3B15' }} onClick={() => { handleReopen(viewReq); setViewReq(null); }}>🔄 Reopen</button>
                )}
                {viewReq.status === 'Rejected' && viewReq.submittedBy === currentUser?.username && (
                  <button className="btn-submit" style={{ background: '#fef3c7', color: '#7A3B15' }} onClick={() => { handleReopen(viewReq); setViewReq(null); }}>🔄 Reopen</button>
                )}
                {viewReq.status === 'Reopened' && viewReq.submittedBy === currentUser?.username && !editMode && (
                  <button className="btn-submit" style={{ background: '#0D9488' }} onClick={() => handleEditRequest(viewReq)}>✏️ Edit</button>
                )}
                {editMode && (
                  <>
                    <button className="btn-submit" style={{ background: '#1A6B4A' }} onClick={() => { handleSaveEdit(viewReq); setViewReq(null); }}>💾 Save</button>
                    <button className="btn-cancel" onClick={() => setEditMode(false)}>Cancel</button>
                  </>
                )}
                {/* Manual status override for Super Admin */}
                {currentUser?.role === 'Super Admin' && !editMode && (
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginLeft: 'auto' }}>
                    <select className="form-input" value={statusUpdate} onChange={e => setStatusUpdate(e.target.value)} style={{ padding: '6px 8px', fontSize: 11, width: 140 }}>
                      <option value="">Change status…</option>
                      {STATUS_FLOW.filter(s => s !== viewReq.status).map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <button className="btn-sm" style={{ background: '#E0EFF5', color: '#005172' }} onClick={() => handleStatusOverride(viewReq)} disabled={!statusUpdate}>Apply</button>
                  </div>
                )}
                <button className="btn-cancel" onClick={() => { setEditMode(false); setViewReq(null); }}>Close</button>
              </div>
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
                  <div key={p} style={{ flex: 1, minWidth: 120, background: 'var(--input-bg)', borderRadius: 8, padding: 12, textAlign: 'center' }}>
                    <div style={{ fontSize: 20, fontWeight: 700, color: priorityColor(p) }}>{count}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{p} ({pct}%)</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'calendar' && (
        <CalendarView moduleName="Requests" lsKey="req_calendar" eventTypes={[
          { type: 'Submission', color: '#0D9488', icon: '' },
          { type: 'Approval', color: '#A85622', icon: '' },
          { type: 'Deadline', color: '#C53030', icon: '⏰' },
          { type: 'Meeting', color: '#005172', icon: '' },
          { type: 'Review', color: '#6E6A28', icon: '' },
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
                <button className="btn-cancel" onClick={() => setRejectTarget(null)}>Cancel</button>
                <button
                  className="btn-danger"
                  onClick={confirmReject}
                  disabled={!rejectRemarks.trim()}
                >Reject</button>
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
