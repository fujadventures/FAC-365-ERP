'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { ProgressBar } from '@/components/ui/Progress';

const num = (n: number) => n.toLocaleString();
const today = new Date().toISOString().slice(0, 10);

const COURSE_TYPES = ['Outdoor Skills', 'Safety', 'Sports', 'Professional', 'Water Sports'];
const COURSE_STATUSES = ['Active', 'Completed', 'Cancelled', 'Upcoming'];

const typeColor = (t: string) => {
  const map: Record<string, string> = {
    'Outdoor Skills': '#4B471A',
    Safety: '#C53030',
    Sports: '#006B97',
    Professional: '#005172',
    'Water Sports': '#0D9488',
  };
  return map[t] || '#888';
};

const statusColor = (s: string) =>
  s === 'Active' ? '#1A6B4A' : s === 'Completed' ? '#005172' : s === 'Upcoming' ? '#6E6A28' : '#888';

interface CourseForm {
  name: string;
  type: string;
  instructor: string;
  duration: string;
  capacity: string;
  price: string;
  status: string;
  startDate: string;
  endDate: string;
  location: string;
}

const EMPTY_FORM: CourseForm = {
  name: '', type: 'Outdoor Skills', instructor: '', duration: '', capacity: '',
  price: '', status: 'Active', startDate: today, endDate: today, location: '',
};

export default function Training() {
  const { courses, employees, addCourse, updateCourse, currentUser } = useERP();
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<CourseForm>(EMPTY_FORM);

  const isSuperAdmin = currentUser?.role === 'Super Admin';
  const deptEmployees = currentUser && !isSuperAdmin ? employees.filter(e => e.dept === currentUser.dept) : employees;
  const totalCourses = courses.length;
  const activeCourses = courses.filter(c => c.status === 'Active').length;
  const totalEnrolled = courses.reduce((s, c) => s + c.enrolled, 0);
  const totalRevenue = courses.reduce((s, c) => s + c.revenue, 0);

  const openAdd = () => { setEditId(null); setForm(EMPTY_FORM); setModalOpen(true); };
  const openEdit = (id: string) => {
    const c = courses.find(x => x.id === id);
    if (!c) return;
    setEditId(id);
    setForm({
      name: c.name, type: c.type, instructor: c.instructor, duration: c.duration,
      capacity: String(c.capacity), price: String(c.price), status: c.status,
      startDate: c.startDate, endDate: c.endDate, location: c.location,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: form.name,
      type: form.type,
      instructor: form.instructor,
      duration: form.duration,
      capacity: Number(form.capacity),
      enrolled: editId ? (courses.find(c => c.id === editId)?.enrolled || 0) : 0,
      status: form.status,
      startDate: form.startDate,
      endDate: form.endDate,
      price: Number(form.price),
      revenue: editId ? (courses.find(c => c.id === editId)?.revenue || 0) : 0,
      completion: 0,
      location: form.location,
    };
    if (editId) {
      updateCourse(editId, payload);
    } else {
      addCourse(payload);
    }
    setModalOpen(false);
  };

  return (
    <div>
      {/* Hero */}
      <div className="dept-hero" style={{ background: 'linear-gradient(135deg,#005172,#003A52)' }}>
        <div>
          <div className="dept-hero-title">Training Management</div>
          <div className="dept-hero-sub">Courses, Certifications &amp; Outdoor Programs</div>
        </div>
        <div className="dept-hero-stats">
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{totalCourses}</div>
            <div className="dept-hero-stat-lbl">Total Courses</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{activeCourses}</div>
            <div className="dept-hero-stat-lbl">Active</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{num(totalEnrolled)}</div>
            <div className="dept-hero-stat-lbl">Total Enrolled</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">AED {num(totalRevenue)}</div>
            <div className="dept-hero-stat-lbl">Total Revenue</div>
          </div>
        </div>
      </div>

      {/* Add button */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
        <button className="btn-primary" onClick={openAdd}>+ Add Course</button>
      </div>

      {/* Course Cards — 3 per row */}
      <div className="charts-row-3">
        {courses.map(c => {
          const enrollPct = c.capacity > 0 ? Math.round((c.enrolled / c.capacity) * 100) : 0;
          return (
            <div className="card" key={c.id} style={{ borderTop: `3px solid ${typeColor(c.type)}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                <span className="badge" style={{ background: typeColor(c.type), color: '#fff', fontSize: 11 }}>{c.type}</span>
                <span className="badge" style={{ background: statusColor(c.status), color: '#fff', fontSize: 11 }}>{c.status}</span>
              </div>
              <div className="card-title" style={{ marginBottom: 4 }}>{c.name}</div>
              <div style={{ fontSize: 12, color: '#888', marginBottom: 8 }}>
                👤 {c.instructor} · ⏱ {c.duration} · 📍 {c.location}
              </div>
              <div style={{ marginBottom: 6 }}>
                <ProgressBar label={`Enrolled: ${c.enrolled}/${c.capacity}`} value={enrollPct} color={typeColor(c.type)} />
              </div>
              {c.completion > 0 && (
                <div style={{ marginBottom: 6 }}>
                  <ProgressBar label="Completion" value={c.completion} color="#1A6B4A" />
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#888', marginTop: 8 }}>
                <span>{c.startDate} → {c.endDate}</span>
                <span style={{ fontWeight: 700, color: '#1A6B4A' }}>AED {num(c.price)}/person</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>Revenue: AED {num(c.revenue)}</span>
                <button className="btn-sm" onClick={() => openEdit(c.id)}>Edit</button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{editId ? 'Edit Course' : '+ Add Course'}</span>
              <button className="form-close" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={handleSubmit}>
              <div className="form-group">
                <label className="form-label">Course Name</label>
                <input className="form-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Type</label>
                  <select className="form-select" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                    {COURSE_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-select" value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
                    {COURSE_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Instructor</label>
                <select className="form-select" value={form.instructor} onChange={e => setForm(f => ({ ...f, instructor: e.target.value }))}>
                  <option value="">Select Instructor</option>
                  {deptEmployees.map(emp => <option key={emp.id} value={emp.name}>{emp.name}</option>)}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Duration</label>
                  <input className="form-input" value={form.duration} onChange={e => setForm(f => ({ ...f, duration: e.target.value }))} placeholder="e.g. 2 days" required />
                </div>
                <div className="form-group">
                  <label className="form-label">Capacity</label>
                  <input type="number" className="form-input" value={form.capacity} onChange={e => setForm(f => ({ ...f, capacity: e.target.value }))} required />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Price (AED)</label>
                  <input type="number" className="form-input" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Location</label>
                  <input className="form-input" value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Start Date</label>
                  <input type="date" className="form-input" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">End Date</label>
                  <input type="date" className="form-input" value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} />
                </div>
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{editId ? 'Save Changes' : 'Add Course'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
