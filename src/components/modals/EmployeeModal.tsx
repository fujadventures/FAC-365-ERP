'use client';

import { useState, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import { DEPT_COLORS, MODULE_ICONS, MODULE_LABELS, ACCESS_LVLS } from '@/data/constants';
import { Badge } from '@/components/ui/Badge';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';

function initials(name: string) {
  return name.split(' ').slice(0, 2).map(w => w[0]).join('');
}

export function EmployeeModal() {
  const { employees, empModalOpen, empModalId, empEditModalOpen, empEditModalId, closeEmpModal, openEmpEditModal, closeEmpEditModal, updateEmployee, empDocuments } = useERP();
  const [tab, setTab] = useState<'details' | 'documents'>('details');

  const emp = empModalOpen && empModalId ? employees.find(e => e.id === empModalId) : null;
  const editEmp = empEditModalOpen && empEditModalId ? employees.find(e => e.id === empEditModalId) : null;

  const empDocs = emp ? empDocuments.filter(d => d.empId === emp.id) : [];

  const [form, setForm] = useState<Record<string, string>>({});
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const [filesD, setFilesD] = useState<Attachment[]>([]);

  useEffect(() => {
    if (editEmp) {
      setDescription(editEmp.description || '');
      const f = editEmp.files || [];
      setFiles(f.slice(0, 1));
      setFilesB(f.slice(1, 2));
      setFilesC(f.slice(2, 3));
      setFilesD(f.slice(3, 4));
    }
  }, [editEmp?.id]);

  function openEdit() {
    if (!emp) return;
    setForm({
      name: emp.name, dept: emp.dept, status: emp.status, role: emp.role,
      email: emp.email || '', phone: emp.phone || '', nationality: emp.nationality || '',
      visa: emp.visa || '', join: emp.join || '', perf: String(emp.perf || 0),
    });
    setDescription(emp.description || '');
    const f = emp.files || [];
    setFiles(f.slice(0, 1));
    setFilesB(f.slice(1, 2));
    setFilesC(f.slice(2, 3));
    setFilesD(f.slice(3, 4));
    openEmpEditModal(emp.id);
  }

  function saveEdit() {
    if (!editEmp) return;
    updateEmployee(editEmp.id, {
      name: form.name || editEmp.name,
      dept: form.dept,
      status: form.status,
      role: form.role || editEmp.role,
      email: form.email,
      phone: form.phone,
      nationality: form.nationality,
      visa: form.visa as 'Citizen' | 'Residence' | 'Visit',
      join: form.join,
      perf: parseInt(form.perf) || 0,
      description,
      files: [...files, ...filesB, ...filesC, ...filesD].filter(f => f.name),
    });
    closeEmpEditModal();
    closeEmpModal();
  }

  if (empEditModalOpen && editEmp) {
    const depts = Object.keys(DEPT_COLORS);
    return (
      <div className="modal-overlay" onClick={closeEmpEditModal}>
        <div className="modal-dialog" onClick={e => e.stopPropagation()} style={{ maxWidth: 1100, width: '90vw' }}>
          <div className="modal-content" style={{ borderRadius: 14, background: 'var(--card-bg)', boxShadow: '0 24px 64px rgba(0,0,0,.35)', border: '1px solid var(--card-border)' }}>
            <div className="form-head" style={{ padding: '16px 24px' }}>
              <span className="form-title" style={{ fontSize: 16, fontWeight: 700 }}>Edit Employee — {editEmp.id}</span>
              <button className="form-close" onClick={closeEmpEditModal}>✕</button>
            </div>
            <div className="modal-body" style={{ padding: 24, overflow: 'visible' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '16px 20px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Full Name</label>
                  <input className="form-input" style={{ height: 44 }} value={form.name || ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Employee ID</label>
                  <input className="form-input" style={{ height: 44 }} value={editEmp.id} disabled />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Email</label>
                  <input className="form-input" style={{ height: 44 }} value={form.email || ''} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Phone</label>
                  <input className="form-input" style={{ height: 44 }} value={form.phone || ''} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Department</label>
                  <select className="form-select" style={{ height: 44 }} value={form.dept || ''} onChange={e => setForm(f => ({ ...f, dept: e.target.value }))}>
                    <option value="">Select</option>
                    {depts.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Designation</label>
                  <input className="form-input" style={{ height: 44 }} value={form.role || ''} onChange={e => setForm(f => ({ ...f, role: e.target.value }))} />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Nationality</label>
                  <input className="form-input" style={{ height: 44 }} value={form.nationality || ''} onChange={e => setForm(f => ({ ...f, nationality: e.target.value }))} />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Visa</label>
                  <select className="form-select" style={{ height: 44 }} value={form.visa || ''} onChange={e => setForm(f => ({ ...f, visa: e.target.value }))}>
                    <option>Citizen</option><option>Residence</option><option>Visit</option>
                  </select>
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Join Date</label>
                  <input className="form-input" style={{ height: 44 }} type="date" value={form.join || ''} onChange={e => setForm(f => ({ ...f, join: e.target.value }))} />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Status</label>
                  <select className="form-select" style={{ height: 44 }} value={form.status || ''} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
                    {['Active', 'Inactive', 'On Leave', 'Terminated'].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ margin: 0, gridColumn: '1 / -1' }}>
                  <label className="form-label">Description</label>
                  <textarea className="form-input" style={{ minHeight: 100, resize: 'vertical' }} value={description} onChange={e => setDescription(e.target.value)} placeholder="Employee description..." />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Attachment 1</label>
                  <FileUpload files={files} setFiles={setFiles} color="#005172" />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Attachment 2</label>
                  <FileUpload files={filesB} setFiles={setFilesB} color="#005172" />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Attachment 3</label>
                  <FileUpload files={filesC} setFiles={setFilesC} color="#005172" />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Attachment 4</label>
                  <FileUpload files={filesD} setFiles={setFilesD} color="#005172" />
                </div>
              </div>
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, padding: '16px 24px', borderTop: '1px solid var(--border)' }}>
              <button className="btn-cancel" onClick={closeEmpEditModal} style={{ height: 44, padding: '0 24px', borderRadius: 10, fontSize: 14, fontWeight: 600 }}>Cancel</button>
              <button className="btn-submit" onClick={saveEdit} style={{ height: 44, padding: '0 24px', borderRadius: 10, fontSize: 14, fontWeight: 600 }}>Update</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!empModalOpen || !emp) return null;

  const col = DEPT_COLORS[emp.dept] || '#A85622';
  const perfColor = emp.perf >= 90 ? '#13262D' : emp.perf >= 80 ? '#7A3B15' : emp.perf >= 70 ? '#A85622' : '#C53030';

  const docStatusBadge = (s: string) => {
    const m: Record<string, string> = { Active: '#166534', Expired: '#A32A22', 'Expiring Soon': '#92400e' };
    const b: Record<string, string> = { Active: '#dcfce7', Expired: '#fee2e2', 'Expiring Soon': '#fef3c7' };
    return <span style={{ background: b[s] || '#f1f5f9', color: m[s] || '#475569', padding: '2px 8px', borderRadius: 10, fontSize: 12, fontWeight: 600 }}>{s}</span>;
  };

  return (
    <div className="modal-overlay" onClick={closeEmpModal}>
      <div className="emp-modal-window" onClick={e => e.stopPropagation()}>
        <div className="emp-modal-head">
          <div className="emp-modal-avatar" style={{ background: `linear-gradient(135deg,${col},${col}99)` }}>
            {initials(emp.name)}
          </div>
          <div className="emp-modal-info">
            <div className="emp-modal-name">{emp.name}</div>
            <div className="emp-modal-role">{emp.role}</div>
            <div className="emp-modal-meta">
              <span>{emp.dept}</span>
              <span>{emp.email || '—'}</span>
              <span>{emp.phone || '—'}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
            <button className="btn-sm" onClick={openEdit} style={{ background: col, color: '#fff', border: 'none', padding: '6px 12px' }}> Edit</button>
            <button className="emp-modal-close" onClick={closeEmpModal}>✕</button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--border)', padding: '0 20px' }}>
          <button onClick={() => setTab('details')} style={{ padding: '10px 16px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: tab === 'details' ? 700 : 500, color: tab === 'details' ? col : 'var(--muted)', borderBottom: tab === 'details' ? `2px solid ${col}` : '2px solid transparent', fontSize: 13 }}>Details</button>
          <button onClick={() => setTab('documents')} style={{ padding: '10px 16px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: tab === 'documents' ? 700 : 500, color: tab === 'documents' ? col : 'var(--muted)', borderBottom: tab === 'documents' ? `2px solid ${col}` : '2px solid transparent', fontSize: 13 }}>Documents {empDocs.length > 0 && <span style={{ background: col, color: '#fff', borderRadius: 10, padding: '1px 6px', fontSize: 12, marginLeft: 4 }}>{empDocs.length}</span>}</button>
        </div>
        <div className="emp-modal-body">
          {tab === 'details' && (
            <>
              <div className="emp-modal-section">
                <div className="emp-modal-section-title">Employee Details</div>
                <div className="emp-modal-details">
                  {[
                    ['Employee ID', emp.id],
                    ['Department', <span style={{ color: col }}>{emp.dept}</span>],
                    ['Nationality', emp.nationality || '—'],
                    ['Visa Type', emp.visa || '—'],
                    ['Status', <Badge status={emp.status || 'Active'} />],
                    ['Joined', emp.join || '—'],
                    ['Tasks', `${emp.tasks || 0} active`],
                    ['Performance', <span style={{ color: perfColor, fontWeight: 800 }}>{emp.perf || 0}%</span>],
                    ['Email', emp.email || '—'],
                    ['Phone', emp.phone || '—'],
                  ].map(([label, value], i) => (
                    <div key={i} className="emp-detail-item">
                      <span className="emp-detail-label">{label as string}</span>
                      <span className="emp-detail-value">{value as React.ReactNode}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="emp-modal-section">
                <div className="emp-modal-section-title">System Access</div>
                <div className="access-grid">
                  {Object.keys(emp.access || {}).length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>No access permissions configured.</div>
                  ) : (
                    Object.entries(emp.access).map(([module, lvl]) => (
                      <div key={module} className="access-item">
                        <div className="access-module">
                          <span>{MODULE_ICONS[module] || ''}</span>
                          {MODULE_LABELS[module] || module}
                        </div>
                        <span className={`access-lvl access-${lvl}`}>{ACCESS_LVLS[lvl] || lvl}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
          {tab === 'documents' && (
            <div className="emp-modal-section">
              <div className="emp-modal-section-title">HR Documents</div>
              {empDocs.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--muted)', padding: '20px 0', textAlign: 'center' }}>No documents on file for this employee.</div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid var(--border)' }}>
                        <th style={{ textAlign: 'left', padding: '8px 6px', fontWeight: 600, color: 'var(--muted)' }}>Document</th>
                        <th style={{ textAlign: 'left', padding: '8px 6px', fontWeight: 600, color: 'var(--muted)' }}>Category</th>
                        <th style={{ textAlign: 'left', padding: '8px 6px', fontWeight: 600, color: 'var(--muted)' }}>Doc No.</th>
                        <th style={{ textAlign: 'left', padding: '8px 6px', fontWeight: 600, color: 'var(--muted)' }}>Issue Date</th>
                        <th style={{ textAlign: 'left', padding: '8px 6px', fontWeight: 600, color: 'var(--muted)' }}>Expiry Date</th>
                        <th style={{ textAlign: 'left', padding: '8px 6px', fontWeight: 600, color: 'var(--muted)' }}>Status</th>
                        <th style={{ textAlign: 'left', padding: '8px 6px', fontWeight: 600, color: 'var(--muted)' }}>Version</th>
                      </tr>
                    </thead>
                    <tbody>
                      {empDocs.map(doc => (
                        <tr key={doc.id} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td style={{ padding: '8px 6px', fontWeight: 600 }}>{doc.name}</td>
                          <td style={{ padding: '8px 6px' }}>{doc.category}</td>
                          <td style={{ padding: '8px 6px', fontFamily: 'monospace' }}>{doc.docNumber || '—'}</td>
                          <td style={{ padding: '8px 6px' }}>{doc.issueDate || '—'}</td>
                          <td style={{ padding: '8px 6px', color: doc.status === 'Expired' || doc.status === 'Expiring Soon' ? '#A32A22' : 'inherit', fontWeight: doc.status === 'Expiring Soon' ? 600 : 400 }}>{doc.expiryDate || '—'}</td>
                          <td style={{ padding: '8px 6px' }}>{docStatusBadge(doc.status)}</td>
                          <td style={{ padding: '8px 6px' }}>v{doc.version || 1}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
