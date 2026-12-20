'use client';

import { useState, useRef, useMemo, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import { USERS, REQ_CATEGORIES, getManager } from '@/data/users';
import { DEPT_TO_MODULE } from '@/data/constants';
import { SUPPLIERS } from '@/data/finance';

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

export default function RequestFormModal() {
  const {
    currentUser, reqModalOpen, closeReqModal,
    addRequest, addNotification, addAuditLog,
  } = useERP();
  const fileRef = useRef<HTMLInputElement>(null);
  const [attachments, setAttachments] = useState<{ name: string; data: string; type: string }[]>([]);

  const [form, setForm] = useState({
    title: '',
    description: '',
    targetDept: 'finance' as string,
    category: '',
    priority: 'Medium' as 'Low' | 'Medium' | 'High' | 'Urgent',
    dueDate: '',
  });

  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedOfficer, setSelectedOfficer] = useState('');

  const categories = REQ_CATEGORIES[form.targetDept] || [];

  const deptUsers = USERS.filter(u =>
    DEPT_TO_MODULE[u.dept] === form.targetDept && u.role !== 'Super Admin'
  );

  const getDeptManager = (deptId: string) => {
    return USERS.find(u => DEPT_TO_MODULE[u.dept] === deptId && u.role === 'Manager') || null;
  };

  const handleDeptChange = (deptId: string) => {
    setForm(f => ({ ...f, targetDept: deptId, category: '' }));
    setSelectedOfficer('');
  };

  const makeFileHandler = (setter: typeof setAttachments) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    Array.from(files).forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        setter(prev => [...prev, { name: file.name, data: reader.result as string, type: file.type }]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = makeFileHandler(setAttachments);

  const resetForm = () => {
    setForm({ title: '', description: '', targetDept: 'finance', category: '', priority: 'Medium', dueDate: '' });
    setAttachments([]);
    setSelectedOfficer('');
    setSubmitError('');
    if (fileRef.current) fileRef.current.value = '';
  };

  useEffect(() => {
    if (reqModalOpen) {
      setForm(f => ({ ...f, targetDept: f.targetDept }));
    }
  }, [reqModalOpen]);

  const handleSubmit = async () => {
    setSubmitError('');
    try {
      if (!currentUser) throw new Error('Sign in before submitting a request.');
      if (!form.title) throw new Error('Enter a subject for the request.');
      if (!form.category) throw new Error('Choose a request category.');
      if (!form.description) throw new Error('Describe what you need in the detailed description.');
      if (!selectedOfficer) throw new Error('Select the employee this request should be assigned to.');
      const deptManager = getDeptManager(form.targetDept);
      const officerUser = USERS.find(u => u.username === selectedOfficer) || null;
      setSubmitting(true);
      const seq = Date.now();
      const isAssigned = !!officerUser;
    await addRequest({
      title: form.title,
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
      attachments: attachments.length ? attachments : undefined,
      attachmentName: attachments[0]?.name || undefined,
      attachmentData: attachments[0]?.data || undefined,
      attachmentType: attachments[0]?.type || undefined,
      comments: [],
      history: isAssigned
        ? [{ action: 'Assigned', user: currentUser.username, userName: currentUser.name, date: now(), details: `Pre-assigned to ${officerUser!.name}` }]
        : [],
      dueDate: form.dueDate || undefined,
      slaDeadline: null,
    });
    if (isAssigned) {
      addNotification({
        message: `Request "${form.title}" assigned to you`,
        user: officerUser!.username,
        read: false,
        date: now(),
        requestId: `REQ-${seq}`,
      });
    }
    if (deptManager && !isAssigned) {
      addNotification({
        message: `New request "${form.title}" needs your approval`,
        user: deptManager.username,
        read: false,
        date: now(),
        requestId: `REQ-${seq}`,
      });
    } else if (!isAssigned && !deptManager) {
      const notifyList = USERS.filter(u =>
        DEPT_TO_MODULE[u.dept] === form.targetDept &&
        u.role !== 'Super Admin' &&
        u.username !== currentUser.username
      );
      notifyList.forEach(u => {
        addNotification({
          message: `New request "${form.title}" for your department`,
          user: u.username,
          read: false,
          date: now(),
          requestId: `REQ-${seq}`,
        });
      });
    }
    addNotification({
      message: `Request "${form.title}" submitted successfully`,
      user: currentUser.username,
      read: false,
      date: now(),
      requestId: `REQ-${seq}`,
    });
    addAuditLog({ user: currentUser.username, action: 'Submit Request', module: 'Requests', ip: '127.0.0.1' });
    resetForm();
    closeReqModal();
    } catch (e: any) { setSubmitError(e?.message || 'Submission failed'); }
    finally { setSubmitting(false); }
  };

  const handleClose = () => { resetForm(); closeReqModal(); };
  if (!reqModalOpen) return null;

  return (
    <div className="modal-overlay" style={{ cursor: 'default' }}>
      <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 'min(640px,94vw)', maxHeight: '92vh' }}>
        <div className="form-head">
          <div className="form-title">📨 New Request</div>
          <button className="form-close" onClick={handleClose}>✕</button>
        </div>
        <div className="form-body">
          <div className="form-group">
            <label className="form-label">Subject *</label>
            <input className="form-input" placeholder="Enter request subject" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Target Department *</label>
              <select className="form-select" value={form.targetDept} onChange={e => handleDeptChange(e.target.value)}>
                {DEPT_LIST.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Category *</label>
              <select className="form-select" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                <option value="">— Select —</option>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Priority</label>
              <select className="form-select" value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value as 'Low' | 'Medium' | 'High' | 'Urgent' }))}>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Due Date</label>
              <input type="date" className="form-input" style={{ padding: 8 }} value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} />
            </div>
          </div>
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 4 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)', marginBottom: 6 }}>Attachments</div>
            <div className="form-group">
              <label className="form-label">Attachments</label>
              <input ref={fileRef} type="file" multiple className="form-input" style={{ padding: 8 }} onChange={handleFileChange} />
              {attachments.length > 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
                {attachments.map((a, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>📎 {a.name}</span>
                  <button type="button" onClick={() => setAttachments(prev => prev.filter((_, j) => j !== i))} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--fac-danger)', fontSize: 12, padding: 0 }}>✕</button>
                </div>)}
              </div>}
            </div>
          </div>
          <div className="form-group">
              <label className="form-label">Assign To *</label>
              <select className="form-select" value={selectedOfficer} onChange={e => setSelectedOfficer(e.target.value)} disabled={!deptUsers.length}>
                <option value="">{deptUsers.length ? '— Select employee —' : '— No employees in this department —'}</option>
                {deptUsers.map(u => <option key={u.username} value={u.username}>{u.name} ({u.role})</option>)}
              </select>
              {!deptUsers.length && (
                <div role="alert" style={{ fontSize: 12, color: 'var(--fac-danger)', marginTop: 4 }}>
                  This department has no assignable employees, so the request cannot be submitted. Choose another target department.
                </div>
              )}
          </div>
          <div className="form-group">
            <label className="form-label">Detailed Description *</label>
            <textarea className="form-input" rows={4} placeholder="Describe your request in detail..." value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </div>
          <div style={{ background: 'var(--row-hover)', borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 12, color: 'var(--text-sub)' }}>
            <strong>Note:</strong> Your request will be assigned directly to the selected employee.
          </div>
          {submitError && <div style={{ background: '#fee3de', color: 'var(--fac-danger)', borderRadius: 6, padding: '8px 12px', marginBottom: 10, fontSize: 12 }}>{submitError}</div>}
          <div className="form-actions">
            <button className="btn-cancel" onClick={handleClose}>Cancel</button>
            <button className="btn-submit" onClick={handleSubmit} disabled={submitting}>{submitting ? 'Submitting…' : 'Submit'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
