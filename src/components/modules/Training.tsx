'use client';

import { useState, useEffect, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import { ProgressBar } from '@/components/ui/Progress';
import ModuleHeader from '@/components/ui/ModuleHeader';
import CalendarView from '@/components/ui/CalendarView';
import DeptEmployees from '@/components/ui/DeptEmployees';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import type { CalEventType } from '@/components/ui/CalendarView';
import {
  Trainer, Student, TrainingProgram, AttendanceRecord, Assessment, AssessmentResult,
  Certificate, TrainingMaterial, TrainingInvoice, EmployeeTrainingRecord, AdventureSkill,
  TRAINING_CATEGORIES, TRAINING_LEVELS, TRAINING_STATUSES,
  ASSESSMENT_TYPES, RESULT_STATUSES, CERTIFICATE_TYPES,
  loadData, saveData, uid, today, num, MONTHS,
} from '@/data/training-data';
import type { TrainingLevel, TrainingStatus, TrainingMode, CertificateType, AssessmentType, ResultStatus } from '@/data/training-data';

type Tab = 'dashboard' | 'programs' | 'trainers' | 'students' | 'attendance' | 'assessments' | 'certificates' | 'materials' | 'revenue' | 'reports' | 'calendar';

const VIEWS: { id: Tab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' }, { id: 'programs', label: 'Programs' },
  { id: 'trainers', label: 'Trainers' }, { id: 'students', label: 'Students' },
  { id: 'attendance', label: 'Attendance' }, { id: 'assessments', label: 'Assessments' },
  { id: 'certificates', label: 'Certificates' }, { id: 'materials', label: 'Materials' },
  { id: 'revenue', label: 'Revenue' }, { id: 'reports', label: 'Reports' },
  { id: 'calendar', label: 'Calendar' },
];

const BADGE_COLORS: Record<string, string> = {
  Pass: '#1A6B4A', Fail: '#C53030', Distinction: '#005172', Merit: '#A85622',
  Paid: '#1A6B4A', Partial: '#A85622', Unpaid: '#C53030', Refunded: '#64748B',
  'On Leave': '#A85622', Inactive: '#64748B',
};
const progColor = (s: string) => {
  const m: Record<string, string> = { Draft: '#64748B', Submitted: '#005172', 'Under Review': '#A85622', Approved: '#1A6B4A', Scheduled: '#6E6A28', Active: '#0D9488', Completed: '#005172', Archived: '#64748B' };
  return m[s] || '#64748B';
};
const certColor = (s: string) => {
  const m: Record<string, string> = { Active: '#1A6B4A', Expired: '#C53030', Revoked: '#64748B' };
  return m[s] || '#64748B';
};

const DEPARTMENTS = ['Administration','Finance','HR','Marketing','IT','Projects','Destination','Exploration','Training','Adventure','Services'];

/* ─── Stat Card ─── */
function StatCard({ label, value, color, onClick }: { label: string; value: string | number; color: string; onClick?: () => void }) {
  return (
    <div className="stat-tile" onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default', borderTop: `3px solid ${color}` }}>
      <div className="stat-icon"></div>
      <div className="stat-val" style={{ color }}>{value}</div>
      <div className="stat-lbl">{label}</div>
    </div>
  );
}

/* ─── Badge ─── */
function Badge({ status, map }: { status: string; map: Record<string, string> }) {
  const c = map[status] || '#64748B';
  return <span className="badge" style={{ background: c + '18', color: c, border: `1px solid ${c}30`, fontWeight: 600, fontSize: 10 }}>{status}</span>;
}

/* ══════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ══════════════════════════════════════════════════════════════ */
export default function Training() {
  const { courses, employees, addCourse, updateCourse, currentUser } = useERP();
  const [tab, setTab] = useState<Tab>('dashboard');

  /* ─── Course Modal (existing) ─── */
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', type: 'Outdoor Skills', instructor: '', duration: '', capacity: '', price: '', status: 'Active', startDate: today(), endDate: today(), location: '' });
  const isSuperAdmin = currentUser?.role === 'Super Admin';
  const deptEmployees = currentUser && !isSuperAdmin ? employees.filter(e => e.dept === currentUser.dept) : employees;

  /* ─── New Data State ─── */
  const [trainers, setTrainers] = useState<Trainer[]>(() => loadData('trainers', []));
  const [students, setStudents] = useState<Student[]>(() => loadData('students', []));
  const [programs, setPrograms] = useState<TrainingProgram[]>(() => loadData('programs', []));
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(() => loadData('attendance', []));
  const [assessments, setAssessments] = useState<Assessment[]>(() => loadData('assessments', []));
  const [certificates, setCertificates] = useState<Certificate[]>(() => loadData('certs', []));
  const [materials, setMaterials] = useState<TrainingMaterial[]>(() => loadData('materials', []));
  const [invoices, setInvoices] = useState<TrainingInvoice[]>(() => loadData('invoices', []));
  const [empRecords, setEmpRecords] = useState<EmployeeTrainingRecord[]>(() => loadData('emp_records', []));
  const [skills, setSkills] = useState<AdventureSkill[]>(() => loadData('skills', []));

  /* ─── Program Form ─── */
  const [progForm, setProgForm] = useState({ name: '', category: 'Hiking Guide Training', description: '', level: 'Beginner' as TrainingLevel, duration: '', startDate: today(), endDate: today(), mode: 'Offline' as TrainingMode, venue: '', maxParticipants: 20, registrationDeadline: today(), fee: 0, trainerId: '', riskAssessment: '', equipment: '' });
  const [progModal, setProgModal] = useState(false);
  const [progEdit, setProgEdit] = useState<string | null>(null);

  /* ─── Trainer Form ─── */
  const [trForm, setTrForm] = useState({ name: '', nationality: '', contact: '', email: '', qualifications: '', certifications: '', expertise: '', experience: 0, status: 'Active' as Trainer['status'], rating: 0 });
  const [trModal, setTrModal] = useState(false);
  const [trEdit, setTrEdit] = useState<string | null>(null);

  /* ─── Student Form ─── */
  const [stForm, setStForm] = useState({ name: '', gender: 'Male' as Student['gender'], nationality: '', idNumber: '', mobile: '', email: '', company: '', emergencyContact: '', address: '' });
  const [stModal, setStModal] = useState(false);
  const [stEdit, setStEdit] = useState<string | null>(null);

  /* ─── Attendance ─── */
  const [attProg, setAttProg] = useState('');
  const [attSession, setAttSession] = useState(1);
  const [attDate, setAttDate] = useState(today());

  /* ─── Assessment ─── */
  const [asForm, setAsForm] = useState({ programId: '', name: '', type: 'Quiz' as AssessmentType, totalMarks: 100, passingMarks: 50, date: today() });
  const [asModal, setAsModal] = useState(false);
  const [asEdit, setAsEdit] = useState<string | null>(null);

  /* ─── Certificate ─── */
  const [certStudentId, setCertStudentId] = useState('');
  const [certProgramId, setCertProgramId] = useState('');
  const [certType, setCertType] = useState<CertificateType>('Completion');
  const [certExpiry, setCertExpiry] = useState('');

  /* ─── Filters ─── */
  const [progFilter, setProgFilter] = useState<string>('all');
  const [progSearch, setProgSearch] = useState('');

  /* ─── Persist ─── */
  useEffect(() => { saveData('trainers', trainers); }, [trainers]);
  useEffect(() => { saveData('students', students); }, [students]);
  useEffect(() => { saveData('programs', programs); }, [programs]);
  useEffect(() => { saveData('attendance', attendance); }, [attendance]);
  useEffect(() => { saveData('assessments', assessments); }, [assessments]);
  useEffect(() => { saveData('certs', certificates); }, [certificates]);
  useEffect(() => { saveData('materials', materials); }, [materials]);
  useEffect(() => { saveData('invoices', invoices); }, [invoices]);
  useEffect(() => { saveData('emp_records', empRecords); }, [empRecords]);
  useEffect(() => { saveData('skills', skills); }, [skills]);

  /* ─── Derived ─── */
  const activePrograms = programs.filter(p => p.status === 'Active' || p.status === 'Scheduled');
  const upcomingPrograms = programs.filter(p => p.status === 'Approved' || p.status === 'Scheduled');
  const completedPrograms = programs.filter(p => p.status === 'Completed');
  const totalStudents = students.length;
  const totalTrainers = trainers.length;
  const totalRevenue = programs.reduce((s, p) => s + p.revenue, 0);
  const totalCerts = certificates.length;
  const activeCerts = certificates.filter(c => c.status === 'Active');
  const expiringCerts = certificates.filter(c => c.status === 'Active' && c.expiryDate && c.expiryDate < today());
  const totalAttendance = attendance.length;
  const presentCount = attendance.filter(a => a.status === 'Present').length;
  const attendanceRate = totalAttendance > 0 ? Math.round((presentCount / totalAttendance) * 100) : 0;
  const successRate = completedPrograms.length > 0 ? Math.round(completedPrograms.reduce((s, p) => s + p.completionRate, 0) / completedPrograms.length) : 0;
  const totalMaterials = materials.length;
  const totalInvoices = invoices.length;
  const totalOutstanding = invoices.reduce((s, i) => s + i.outstanding, 0);

  const filteredPrograms = useMemo(() => {
    let items = programs;
    if (progFilter !== 'all') items = items.filter(p => p.status === progFilter);
    if (progSearch) items = items.filter(p => p.name.toLowerCase().includes(progSearch.toLowerCase()));
    return items;
  }, [programs, progFilter, progSearch]);

  /* ─── Handlers ─── */
  const openAdd = () => { setEditId(null); setForm({ name: '', type: 'Outdoor Skills', instructor: '', duration: '', capacity: '', price: '', status: 'Active', startDate: today(), endDate: today(), location: '' }); setModalOpen(true); };
  const openEdit = (id: string) => {
    const c = courses.find(x => x.id === id); if (!c) return;
    setEditId(id); setForm({ name: c.name, type: c.type, instructor: c.instructor, duration: c.duration, capacity: String(c.capacity), price: String(c.price), status: c.status, startDate: c.startDate, endDate: c.endDate, location: c.location }); setModalOpen(true);
  };
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { name: form.name, type: form.type, instructor: form.instructor, duration: form.duration, capacity: Number(form.capacity), enrolled: editId ? (courses.find(c => c.id === editId)?.enrolled || 0) : 0, status: form.status, startDate: form.startDate, endDate: form.endDate, price: Number(form.price), revenue: editId ? (courses.find(c => c.id === editId)?.revenue || 0) : 0, completion: 0, location: form.location };
    editId ? updateCourse(editId, payload) : addCourse(payload); setModalOpen(false);
  };

  const submitProgram = (e: React.FormEvent) => {
    e.preventDefault();
    if (progEdit) { setPrograms(prev => prev.map(p => p.id === progEdit ? { ...p, ...progForm } : p)); }
    else { setPrograms(prev => [{ id: uid(), status: 'Draft', enrolledCount: 0, revenue: 0, completionRate: 0, materials: [], ...progForm }, ...prev]); }
    setProgModal(false);
  };
  const updateProgStatus = (id: string, st: TrainingStatus) => setPrograms(p => p.map(x => x.id === id ? { ...x, status: st } : x));

  const submitTrainer = (e: React.FormEvent) => {
    e.preventDefault();
    const expertise = trForm.expertise.split(',').map(s => s.trim());
    if (trEdit) { setTrainers(prev => prev.map(t => t.id === trEdit ? { ...t, ...trForm, expertise } : t)); }
    else { setTrainers(prev => [{ id: uid(), sessionsCompleted: 0, ...trForm, expertise }, ...prev]); }
    setTrModal(false);
  };

  const submitStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (stEdit) { setStudents(prev => prev.map(s => s.id === stEdit ? { ...s, ...stForm } : s)); }
    else { setStudents(prev => [{ id: uid(), registrationDate: today(), ...stForm }, ...prev]); }
    setStModal(false);
  };

  const markAttendance = (studentId: string, status: AttendanceRecord['status']) => {
    setAttendance(prev => {
      const existing = prev.findIndex(a => a.programId === attProg && a.studentId === studentId && a.session === attSession && a.date === attDate);
      if (existing >= 0) { const n = [...prev]; n[existing] = { ...n[existing], status }; return n; }
      return [{ id: uid(), programId: attProg, studentId, date: attDate, session: attSession, status, verifiedBy: currentUser?.name || '', gpsLocation: '' }, ...prev];
    });
  };

  const getAttendance = (studentId: string): AttendanceRecord['status'] | undefined => {
    return attendance.find(a => a.programId === attProg && a.studentId === studentId && a.session === attSession && a.date === attDate)?.status;
  };

  const submitAssessment = (e: React.FormEvent) => {
    e.preventDefault();
    if (asEdit) { setAssessments(prev => prev.map(a => a.id === asEdit ? { ...a, ...asForm } : a)); }
    else { setAssessments(prev => [{ id: uid(), results: [], ...asForm }, ...prev]); }
    setAsModal(false);
  };

  const setResult = (assessmentId: string, studentId: string, marks: number, status: ResultStatus, trainerComments: string) => {
    setAssessments(prev => prev.map(a => a.id === assessmentId ? { ...a, results: [...a.results.filter(r => r.studentId !== studentId), { studentId, marks, status, trainerComments }] } : a));
  };

  const generateCertificate = () => {
    if (!certStudentId || !certProgramId) return;
    const numStr = `CERT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    const p = programs.find(x => x.id === certProgramId);
    setCertificates(prev => [{ id: uid(), number: numStr, programId: certProgramId, studentId: certStudentId, trainerId: p?.trainerId || '', type: certType, issueDate: today(), expiryDate: certExpiry, status: 'Active', qrCode: '' }, ...prev]);
    setCertStudentId(''); setCertProgramId(''); setCertType('Completion'); setCertExpiry('');
  };

  /* ══════════════════════════════════════════════════════════════
     RENDER
     ══════════════════════════════════════════════════════════════ */
  return (
    <div>
      <ModuleHeader moduleId="training">
        {activePrograms.length > 0 && <span className="badge badge-green">{activePrograms.length} Active</span>}
        {upcomingPrograms.length > 0 && <span className="badge badge-gold">{upcomingPrograms.length} Upcoming</span>}
      </ModuleHeader>

      <div style={{ display: 'flex', gap: 20 }}>
        <nav className="module-nav">
          <div className="mn-label">Training</div>
          {VIEWS.map(v => (
            <div key={v.id} className={`mn-item${tab === v.id ? ' active' : ''}`} onClick={() => setTab(v.id)}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
                {v.id === 'dashboard' && <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>}
                {v.id === 'programs' && <><path d="M4 3h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M10 7v6M7 9l3-2 3 2" /></>}
                {v.id === 'trainers' && <><circle cx="10" cy="7" r="3" /><path d="M5 17c0-3 2-6 5-6s5 3 5 6" /></>}
                {v.id === 'students' && <><circle cx="10" cy="7" r="3" /><path d="M5 17c0-3 2-6 5-6s5 3 5 6" /></>}
                {v.id === 'attendance' && <><rect x="5" y="3" width="10" height="14" rx="1" /><path d="M8 3V2a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1" /><path d="M7 8h6M7 11h6M7 14h6" /></>}
                {v.id === 'assessments' && <><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M11 3v5h5" /><path d="M7 11l2 2 4-4" /></>}
                {v.id === 'certificates' && <><circle cx="10" cy="8" r="5" /><path d="M7 12l-2 5 5-2 5 2-2-5" /></>}
                {v.id === 'materials' && <><path d="M3 7h5l1-2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7z" /></>}
                {v.id === 'revenue' && <><rect x="3" y="7" width="14" height="10" rx="1" /><circle cx="10" cy="11" r="2" /><path d="M3 7V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v2" /></>}
                {v.id === 'reports' && <><path d="M4 16V8M9 16V4M14 16v-5M19 16H2" /></>}
                {v.id === 'calendar' && <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></>}
              </svg>
              <span>{v.label}</span>
            </div>
          ))}
        </nav>

        <div style={{ flex: 1, minWidth: 0 }}>

          {/* ═══ DASHBOARD ═══ */}
          {tab === 'dashboard' && (
            <div>
              {/* Warm header */}
              <div style={{background:'linear-gradient(135deg,#0D3B4A,#1A6B4A,#0D9488)',borderRadius:16,padding:'20px 24px',color:'#fff',position:'relative',overflow:'hidden',marginBottom:20}}>
                <div style={{position:'absolute',top:0,right:0,width:200,height:200,background:'rgba(255,255,255,0.05)',borderRadius:'50%',transform:'translate(40%,-40%)'}} />
                <div style={{position:'absolute',bottom:0,left:0,width:150,height:150,background:'rgba(255,255,255,0.04)',borderRadius:'50%',transform:'translate(-30%,30%)'}} />
                <div style={{fontSize:22,fontWeight:800,fontFamily:'Poppins,sans-serif',marginBottom:4}}>Training Dashboard</div>
                <div style={{fontSize:12,opacity:0.85,marginBottom:12}}>{today()} · {activePrograms.length} active programs · {totalStudents} students · {totalTrainers} trainers</div>
                <div style={{display:'flex',gap:8}}>
                  <button onClick={()=>setTab('programs')} style={{background:'rgba(255,255,255,0.22)',border:'1px solid rgba(255,255,255,0.25)',borderRadius:20,padding:'6px 16px',color:'#fff',fontSize:11,fontWeight:600,cursor:'pointer',backdropFilter:'blur(4px)',WebkitBackdropFilter:'blur(4px)'}}>+ New Program</button>
                  <button onClick={()=>setTab('students')} style={{background:'rgba(255,255,255,0.12)',border:'1px solid rgba(255,255,255,0.25)',borderRadius:20,padding:'6px 16px',color:'#fff',fontSize:11,fontWeight:600,cursor:'pointer',backdropFilter:'blur(4px)',WebkitBackdropFilter:'blur(4px)'}}>Register Student</button>
                  <button onClick={()=>setTab('attendance')} style={{background:'rgba(255,255,255,0.12)',border:'1px solid rgba(255,255,255,0.25)',borderRadius:20,padding:'6px 16px',color:'#fff',fontSize:11,fontWeight:600,cursor:'pointer',backdropFilter:'blur(4px)',WebkitBackdropFilter:'blur(4px)'}}>Mark Attendance</button>
                  <button onClick={()=>setTab('certificates')} style={{background:'rgba(255,255,255,0.12)',border:'1px solid rgba(255,255,255,0.25)',borderRadius:20,padding:'6px 16px',color:'#fff',fontSize:11,fontWeight:600,cursor:'pointer',backdropFilter:'blur(4px)',WebkitBackdropFilter:'blur(4px)'}}>Issue Certificate</button>
                </div>
              </div>

              {/* Glass KPI cards */}
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(170px,1fr))',gap:12,marginBottom:20}}>
                {[
                  {icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>,bg:'#DFEEF3',clr:'#005172',val:programs.length,lbl:'Total Programs',trend:`${activePrograms.length} active`,on:()=>setTab('programs')},
                  {icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>,bg:'#E4F2EA',clr:'#0D9488',val:activePrograms.length,lbl:'Active Programs',trend:`${completedPrograms.length} completed`},
                  {icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/></svg>,bg:'#F3E3DC',clr:'#A85622',val:totalStudents,lbl:'Total Students',trend:'registered',on:()=>setTab('students')},
                  {icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M3 12h18"/><path d="M14 16h4"/></svg>,bg:'#F7EFDD',clr:'#4B471A',val:'AED '+num(totalRevenue),lbl:'Total Revenue',trend:`${invoices.filter(i=>i.status==='Paid').length} paid`,on:()=>setTab('revenue')},
                  {icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10" cy="7" r="3"/><path d="M5 17c0-3 2-6 5-6s5 3 5 6"/></svg>,bg:'#E4EEF0',clr:'#6366F1',val:totalTrainers,lbl:'Total Trainers',trend:`${trainers.filter(t=>t.status==='Active').length} active`,on:()=>setTab('trainers')},
                  {icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10" cy="8" r="5"/><path d="M7 12l-2 5 5-2 5 2-2-5"/></svg>,bg:'#E4F2EA',clr:'#1A6B4A',val:totalCerts,lbl:'Certificates Issued',trend:`${activeCerts.length} active`,on:()=>setTab('certificates')},
                  {icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 4v16M4 12h16"/></svg>,bg:'#F7EFDD',clr:'#EA580C',val:attendanceRate+'%',lbl:'Attendance Rate',trend:`${presentCount}/${totalAttendance} present`},
                  {icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M11 3v5h5"/><path d="M7 11l2 2 4-4"/></svg>,bg:'#E4F2EA',clr:'#1A6B4A',val:successRate+'%',lbl:'Success Rate',trend:`${completedPrograms.length} completed`},
                ].map((k,i)=>(
                  <div key={i} onClick={k.on} style={{cursor:k.on?'pointer':'default',background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)'}}>
                    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:8}}>
                      <div style={{width:28,height:28,borderRadius:7,background:k.bg,display:'flex',alignItems:'center',justifyContent:'center',color:k.clr}}>{k.icon}</div>
                      <span style={{fontSize:10.5,fontWeight:600,color:k.clr}}>{k.trend}</span>
                    </div>
                    <div style={{fontSize:20,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.2,letterSpacing:'-0.4px'}}>{k.val}</div>
                    <div style={{fontSize:11,fontWeight:500,color:'#8A8670',marginTop:4}}>{k.lbl}</div>
                  </div>
                ))}
              <BudgetSummaryCard dept="Training" />
              </div>

              {/* ── Programs & Attendance ── */}
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginTop:4,marginBottom:12}}>
                <div>
                  <div style={{fontSize:14,fontWeight:700,color:'#3C3625',fontFamily:"'Poppins',sans-serif"}}>Programs &amp; Attendance</div>
                  <div style={{fontSize:10,color:'#8A8670',marginTop:1}}>Program status distribution, upcoming schedule and attendance stats</div>
                </div>
              </div>
              <div className="panel-row" style={{marginBottom:18}}>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
                  <div style={{marginBottom:12}}>
                    <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:2}}>Programs by Status</div>
                    <div style={{fontSize:9,color:'#8A8670'}}>Distribution of training programs</div>
                  </div>
                  <div style={{display:'flex',flexDirection:'column',gap:5}}>
                    {[
                      {l:'Draft',v:programs.filter(p=>p.status==='Draft').length,c:'#64748B'},
                      {l:'Active',v:programs.filter(p=>p.status==='Active').length,c:'#0D9488'},
                      {l:'Completed',v:programs.filter(p=>p.status==='Completed').length,c:'#005172'},
                      {l:'Archived',v:programs.filter(p=>p.status==='Archived').length,c:'#64748B'},
                    ].map(s=>(
                      <div key={s.l} style={{display:'flex',alignItems:'center',gap:8}}>
                        <span style={{fontSize:10,fontWeight:600,color:'#5A5640',minWidth:60}}>{s.l}</span>
                        <div className="bar-track" style={{flex:1,height:4,background:'rgba(161,92,47,0.08)',borderRadius:2,overflow:'hidden'}}>
                          <div className="bar-fill" style={{width:programs.length>0?(s.v/programs.length)*100+'%':'0%',height:'100%',background:s.c,borderRadius:2}} />
                        </div>
                        <span style={{fontSize:11,fontWeight:700,color:'#3C3625',minWidth:18,textAlign:'right'}}>{s.v}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
                  <div style={{marginBottom:10}}>
                    <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:2}}>Upcoming Schedule</div>
                    <div style={{fontSize:9,color:'#8A8670'}}>Scheduled and approved programs</div>
                  </div>
                  {upcomingPrograms.length>0 ? upcomingPrograms.slice(0,5).map(p=>(
                    <div key={p.id} className="list-item" style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 0',borderBottom:'1px solid rgba(161,92,47,0.08)',fontSize:11}}>
                      <span style={{fontWeight:600,color:'#3C3625'}}>{p.name}</span>
                      <span style={{color:'#8A8670',fontSize:10}}>{p.startDate}</span>
                    </div>
                  )) : (
                    <div style={{fontSize:10,color:'#8A8670',textAlign:'center',padding:10}}>No upcoming programs</div>
                  )}
                </div>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
                  <div style={{marginBottom:10}}>
                    <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:2}}>Attendance Rate</div>
                    <div style={{fontSize:9,color:'#8A8670'}}>Current attendance statistics</div>
                  </div>
                  <div style={{display:'flex',gap:5,marginBottom:10}}>
                    {[
                      {label:'Present',count:presentCount,color:'#1A6B4A'},
                      {label:'Absent',count:totalAttendance-presentCount,color:'#C53030'},
                      {label:'Late',count:attendance.filter(a=>a.status==='Late').length,color:'#EA580C'},
                      {label:'Excused',count:attendance.filter(a=>a.status==='Excused').length,color:'#6E6A28'},
                    ].map(s=>(
                      <div key={s.label} style={{flex:1,textAlign:'center',padding:'7px 2px',borderRadius:8,background:s.color+'0D'}}>
                        <div style={{fontSize:15,fontWeight:700,color:s.color,fontFamily:"'Poppins',sans-serif"}}>{s.count}</div>
                        <div style={{fontSize:7,color:'#8A8670',marginTop:1}}>{s.label}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{display:'flex',height:3,borderRadius:2,overflow:'hidden',gap:1}}>
                    <div style={{flex:presentCount||0.01,background:'#1A6B4A'}} />
                    <div style={{flex:totalAttendance-presentCount||0.01,background:'#C53030'}} />
                    <div style={{flex:attendance.filter(a=>a.status==='Late').length||0.01,background:'#EA580C'}} />
                    <div style={{flex:attendance.filter(a=>a.status==='Excused').length||0.01,background:'#6E6A28'}} />
                  </div>
                  <div style={{fontSize:9,color:'#8A8670',marginTop:6,textAlign:'center'}}>{totalAttendance} total records · {attendanceRate}% attendance rate</div>
                </div>
              </div>

              {/* ── Certificates & Finance ── */}
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginTop:0,marginBottom:12}}>
                <div>
                  <div style={{fontSize:14,fontWeight:700,color:'#3C3625',fontFamily:"'Poppins',sans-serif"}}>Certificates &amp; Finance</div>
                  <div style={{fontSize:10,color:'#8A8670',marginTop:1}}>Active certifications, expirations and revenue overview</div>
                </div>
              </div>
              <div className="panel-row" style={{marginBottom:0}}>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
                  <div className="panel-head" style={{padding:0,marginBottom:10}}>
                    <div>
                      <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:2}}>Active Certificates</div>
                      <div style={{fontSize:9,color:'#8A8670'}}>Currently valid certifications</div>
                    </div>
                  </div>
                  {activeCerts.length>0 ? activeCerts.slice(0,5).map(c=>{
                    const st = students.find(s=>s.id===c.studentId);
                    return (
                      <div key={c.id} className="list-item" style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 0',borderBottom:'1px solid rgba(161,92,47,0.08)',fontSize:11}}>
                        <div>
                          <div style={{fontWeight:600,color:'#3C3625'}}>{st?.name||'Unknown'}</div>
                          <div style={{fontSize:9,color:'#8A8670'}}>{c.number} · {c.type}</div>
                        </div>
                        <span className="badge" style={{background:'#1A6B4A18',color:'#1A6B4A',border:'1px solid #1A6B4A30',fontWeight:600,fontSize:9}}>Active</span>
                      </div>
                    );
                  }) : (
                    <div style={{fontSize:10,color:'#8A8670',textAlign:'center',padding:10}}>No active certificates</div>
                  )}
                </div>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
                  <div className="panel-head" style={{padding:0,marginBottom:10}}>
                    <div>
                      <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:2}}>Expiring Soon</div>
                      <div style={{fontSize:9,color:'#8A8670'}}>Certificates nearing expiration</div>
                    </div>
                  </div>
                  {expiringCerts.length>0 ? expiringCerts.slice(0,5).map(c=>{
                    const st = students.find(s=>s.id===c.studentId);
                    return (
                      <div key={c.id} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 10px',marginBottom:4,borderRadius:8,background:'rgba(197,48,48,0.06)',border:'1px solid rgba(197,48,48,0.15)',fontSize:11}}>
                        <div>
                          <div style={{fontWeight:600,color:'#3C3625'}}>{st?.name||'Unknown'}</div>
                          <div style={{fontSize:9,color:'#C53030'}}>Expires: {c.expiryDate}</div>
                        </div>
                        <span style={{fontSize:9,fontWeight:700,color:'#C53030'}}>{c.number}</span>
                      </div>
                    );
                  }) : (
                    <div style={{fontSize:10,color:'#8A8670',textAlign:'center',padding:10}}>No certificates expiring soon</div>
                  )}
                </div>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
                  <div className="panel-head" style={{padding:0,marginBottom:10}}>
                    <div>
                      <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:2}}>Revenue Overview</div>
                      <div style={{fontSize:9,color:'#8A8670'}}>Recent invoices and payments</div>
                    </div>
                  </div>
                  {invoices.length>0 ? invoices.slice(0,5).map(inv=>{
                    const st = students.find(s=>s.id===inv.studentId);
                    return (
                      <div key={inv.id} className="list-item" style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 0',borderBottom:'1px solid rgba(161,92,47,0.08)',fontSize:11}}>
                        <div style={{flex:1,minWidth:0}}>
                          <div style={{fontWeight:600,color:'#3C3625',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{st?.name||'Unknown'}</div>
                          <div style={{fontSize:9,color:'#8A8670'}}>{inv.id} · {inv.issueDate}</div>
                        </div>
                        <div style={{textAlign:'right'}}>
                          <div style={{fontSize:11,fontWeight:700,color:'#3C3625'}}>AED {num(inv.amount)}</div>
                          <span className="badge" style={{background:(inv.status==='Paid'?'#1A6B4A':inv.status==='Partial'?'#A85622':inv.status==='Unpaid'?'#C53030':'#64748B')+'18',color:inv.status==='Paid'?'#1A6B4A':inv.status==='Partial'?'#A85622':inv.status==='Unpaid'?'#C53030':'#64748B',border:'1px solid '+(inv.status==='Paid'?'#1A6B4A':inv.status==='Partial'?'#A85622':inv.status==='Unpaid'?'#C53030':'#64748B')+'30',fontWeight:600,fontSize:9}}>{inv.status}</span>
                        </div>
                      </div>
                    );
                  }) : (
                    <div style={{fontSize:10,color:'#8A8670',textAlign:'center',padding:10}}>No invoices yet</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ═══ PROGRAMS ═══ */}
          {tab === 'programs' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12, marginBottom: 18 }}>
                <StatCard label="Total" value={programs.length} color="#005172" />
                <StatCard label="Active" value={activePrograms.length} color="#0D9488" />
                <StatCard label="Completed" value={completedPrograms.length} color="#1A6B4A" />
                <StatCard label="Enrolled" value={programs.reduce((s, p) => s + p.enrolledCount, 0)} color="#A85622" />
                <StatCard label="Revenue" value={'AED ' + num(totalRevenue)} color="#4B471A" />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <div className="section-label">Training Programs</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="form-input" placeholder="Search..." value={progSearch} onChange={e => setProgSearch(e.target.value)} style={{ width: 160, padding: '6px 10px', fontSize: 11 }} />
                  <select className="form-select" value={progFilter} onChange={e => setProgFilter(e.target.value)} style={{ width: 120, padding: '6px 10px', fontSize: 11 }}>
                    <option value="all">All</option>
                    {TRAINING_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                  <button className="btn-primary" style={{ fontSize: 11, padding: '6px 14px' }} onClick={() => { setProgEdit(null); setProgForm({ name: '', category: 'Hiking Guide Training', description: '', level: 'Beginner', duration: '', startDate: today(), endDate: today(), mode: 'Offline', venue: '', maxParticipants: 20, registrationDeadline: today(), fee: 0, trainerId: '', riskAssessment: '', equipment: '' }); setProgModal(true); }}>+ New Program</button>
                </div>
              </div>

              <div className="table-wrap">
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr className="table-header">
                      <th style={{ padding: '8px 10px', textAlign: 'left' }}>Program</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Category</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Level</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Dates</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Enrolled</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Status</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right' }}>Fee</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPrograms.length === 0 ? (
                      <tr><td colSpan={8} style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>No programs</td></tr>
                    ) : filteredPrograms.map(p => (
                      <tr key={p.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '8px 10px', fontWeight: 500 }}>{p.name}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{p.category}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}><Badge status={p.level} map={{ Beginner: '#1A6B4A', Intermediate: '#A85622', Advanced: '#C53030' }} /></td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{p.startDate} → {p.endDate}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{p.enrolledCount}/{p.maxParticipants}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <select value={p.status} onChange={e => updateProgStatus(p.id, e.target.value as TrainingStatus)}
                            style={{ padding: '4px 6px', borderRadius: 4, border: `1px solid ${progColor(p.status)}30`, background: progColor(p.status) + '10', color: progColor(p.status), fontSize: 10, fontWeight: 600, cursor: 'pointer' }}>
                            {TRAINING_STATUSES.map(s => <option key={s}>{s}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontSize: 11 }}>AED {num(p.fee)}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <button className="btn-sm" style={{ fontSize: 10, padding: '4px 8px' }} onClick={() => { setProgEdit(p.id); setProgForm(p); setProgModal(true); }}>Edit</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ═══ TRAINERS ═══ */}
          {tab === 'trainers' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label">Trainer Management ({totalTrainers})</div>
                <button className="btn-primary" style={{ fontSize: 11, padding: '6px 14px' }} onClick={() => { setTrEdit(null); setTrForm({ name: '', nationality: '', contact: '', email: '', qualifications: '', certifications: '', expertise: '', experience: 0, status: 'Active', rating: 0 }); setTrModal(true); }}>+ Add Trainer</button>
              </div>
              {trainers.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>No trainers registered</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
                  {trainers.map(t => (
                    <div key={t.id} className="card" style={{ borderLeft: `4px solid ${t.status === 'Active' ? '#1A6B4A' : t.status === 'On Leave' ? '#A85622' : '#64748B'}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                        <div>
                          <div className="card-title" style={{ marginBottom: 2 }}>{t.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>{t.nationality} · {t.experience} yrs exp</div>
                        </div>
                        <Badge status={t.status} map={BADGE_COLORS} />
                      </div>
                      <div style={{ fontSize: 11, marginBottom: 4 }}><strong>Expertise:</strong> {t.expertise.join(', ')}</div>
                      <div style={{ fontSize: 11, marginBottom: 4 }}><strong>Rating:</strong> {'★'.repeat(Math.round(t.rating))} ({t.rating})</div>
                      <div style={{ fontSize: 11 }}><strong>Sessions:</strong> {t.sessionsCompleted}</div>
                      <button className="btn-sm" style={{ marginTop: 8, fontSize: 10 }} onClick={() => { setTrEdit(t.id); setTrForm({ name: t.name, nationality: t.nationality, contact: t.contact, email: t.email, qualifications: t.qualifications, certifications: t.certifications, expertise: t.expertise.join(', '), experience: t.experience, status: t.status, rating: t.rating }); setTrModal(true); }}>Edit</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ═══ STUDENTS ═══ */}
          {tab === 'students' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label">Student Management ({totalStudents})</div>
                <button className="btn-primary" style={{ fontSize: 11, padding: '6px 14px' }} onClick={() => { setStEdit(null); setStForm({ name: '', gender: 'Male', nationality: '', idNumber: '', mobile: '', email: '', company: '', emergencyContact: '', address: '' }); setStModal(true); }}>+ Register Student</button>
              </div>
              {students.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>No students registered</div>
              ) : (
                <div className="table-wrap">
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr className="table-header">
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>ID</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Name</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Nationality</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Mobile</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Company</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Registered</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {students.map(s => (
                        <tr key={s.id} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td style={{ padding: '8px 10px', fontSize: 10, color: 'var(--muted)' }}>{s.id.slice(-8)}</td>
                          <td style={{ padding: '8px 10px', fontWeight: 500 }}>{s.name}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{s.nationality}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{s.mobile}</td>
                          <td style={{ padding: '8px 10px', fontSize: 11 }}>{s.company}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{s.registrationDate}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                            <button className="btn-sm" style={{ fontSize: 10, padding: '4px 8px' }} onClick={() => { setStEdit(s.id); setStForm(s); setStModal(true); }}>Edit</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ═══ ATTENDANCE ═══ */}
          {tab === 'attendance' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label">Attendance Tracking</div>
              </div>
              <div className="card" style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
                  <div>
                    <label style={{ fontSize: 10, display: 'block', marginBottom: 2, color: 'var(--muted)' }}>Program</label>
                    <select className="form-select" value={attProg} onChange={e => setAttProg(e.target.value)} style={{ padding: '6px 10px', fontSize: 11, width: 200 }}>
                      <option value="">Select Program</option>
                      {programs.filter(p => p.status === 'Active' || p.status === 'Scheduled').map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 10, display: 'block', marginBottom: 2, color: 'var(--muted)' }}>Session</label>
                    <input type="number" className="form-input" min={1} value={attSession} onChange={e => setAttSession(Number(e.target.value))} style={{ width: 60, padding: '6px 10px', fontSize: 11 }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 10, display: 'block', marginBottom: 2, color: 'var(--muted)' }}>Date</label>
                    <input type="date" className="form-input" value={attDate} onChange={e => setAttDate(e.target.value)} style={{ width: 140, padding: '6px 10px', fontSize: 11 }} />
                  </div>
                </div>
                {!attProg ? (
                  <div style={{ textAlign: 'center', padding: 20, color: 'var(--muted)', fontSize: 12 }}>Select a program to mark attendance</div>
                ) : (
                  <div className="table-wrap">
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr className="table-header">
                          <th style={{ padding: '8px 10px', textAlign: 'left' }}>Student</th>
                          <th style={{ padding: '8px 10px', textAlign: 'center' }}>Present</th>
                          <th style={{ padding: '8px 10px', textAlign: 'center' }}>Absent</th>
                          <th style={{ padding: '8px 10px', textAlign: 'center' }}>Late</th>
                          <th style={{ padding: '8px 10px', textAlign: 'center' }}>Excused</th>
                        </tr>
                      </thead>
                      <tbody>
                        {students.map(s => {
                          const current = getAttendance(s.id);
                          const enrolled = programs.find(p => p.id === attProg)?.enrolledCount || 0;
                          return (
                            <tr key={s.id} style={{ borderBottom: '1px solid var(--border)' }}>
                              <td style={{ padding: '8px 10px', fontWeight: 500 }}>{s.name}</td>
                              {(['Present', 'Absent', 'Late', 'Excused'] as const).map(st => (
                                <td key={st} style={{ padding: '8px 10px', textAlign: 'center' }}>
                                  <input type="radio" name={'att_' + s.id} checked={current === st} onChange={() => markAttendance(s.id, st)} style={{ cursor: 'pointer', accentColor: `#${st === 'Present' ? '1A6B4A' : st === 'Absent' ? 'C53030' : st === 'Late' ? 'EA580C' : '6E6A28'}` }} />
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              {attProg && (
                <div className="card">
                  <div className="card-title">Summary</div>
                  <div style={{ display: 'flex', gap: 20, fontSize: 12 }}>
                    <div>Present: <strong style={{ color: '#1A6B4A' }}>{attendance.filter(a => a.programId === attProg && a.session === attSession && a.date === attDate && a.status === 'Present').length}</strong></div>
                    <div>Absent: <strong style={{ color: '#C53030' }}>{attendance.filter(a => a.programId === attProg && a.session === attSession && a.date === attDate && a.status === 'Absent').length}</strong></div>
                    <div>Late: <strong style={{ color: '#EA580C' }}>{attendance.filter(a => a.programId === attProg && a.session === attSession && a.date === attDate && a.status === 'Late').length}</strong></div>
                    <div>Excused: <strong style={{ color: '#6E6A28' }}>{attendance.filter(a => a.programId === attProg && a.session === attSession && a.date === attDate && a.status === 'Excused').length}</strong></div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ═══ ASSESSMENTS ═══ */}
          {tab === 'assessments' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label">Assessments &amp; Examinations</div>
                <button className="btn-primary" style={{ fontSize: 11, padding: '6px 14px' }} onClick={() => { setAsEdit(null); setAsForm({ programId: '', name: '', type: 'Quiz', totalMarks: 100, passingMarks: 50, date: today() }); setAsModal(true); }}>+ New Assessment</button>
              </div>
              {assessments.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>No assessments created</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {assessments.map(a => {
                    const avg = a.results.length > 0 ? Math.round(a.results.reduce((s, r) => s + r.marks, 0) / a.results.length) : 0;
                    return (
                      <div key={a.id} className="card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <div>
                            <div className="card-title" style={{ marginBottom: 2 }}>{a.name}</div>
                            <div style={{ fontSize: 11, color: 'var(--muted)' }}>{a.type} · {a.date} · {a.results.length}/{students.length} students graded</div>
                          </div>
                          <div style={{ fontSize: 11 }}>Avg: <strong>{avg}/{a.totalMarks}</strong> · Pass: {a.passingMarks}</div>
                        </div>
                        {a.results.length > 0 && (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 6 }}>
                            {a.results.map(r => {
                              const st = students.find(s => s.id === r.studentId);
                              return (
                                <div key={r.studentId} style={{ padding: '8px 10px', background: 'var(--row-hover)', borderRadius: 6, fontSize: 11 }}>
                                  <div style={{ fontWeight: 600 }}>{st?.name || r.studentId.slice(-8)}</div>
                                  <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                                    <span>Marks: <strong>{r.marks}</strong></span>
                                    <Badge status={r.status} map={BADGE_COLORS} />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 10, color: 'var(--muted)' }}>Add result:</span>
                          <select className="form-select" style={{ width: 120, padding: '4px 8px', fontSize: 10 }} defaultValue=""
                            onChange={e => { if (e.target.value) { setResult(a.id, e.target.value, 0, 'Pass', ''); } }}>
                            <option value="" disabled>Student</option>
                            {students.filter(s => !a.results.some(r => r.studentId === s.id)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ═══ CERTIFICATES ═══ */}
          {tab === 'certificates' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 18 }}>
                <StatCard label="Total Issued" value={totalCerts} color="#005172" />
                <StatCard label="Active" value={activeCerts.length} color="#1A6B4A" />
                <StatCard label="Expiring" value={expiringCerts.length} color="#EA580C" />
                <StatCard label="Expired" value={certificates.filter(c => c.status === 'Expired').length} color="#C53030" />
              </div>

              <div className="card" style={{ marginBottom: 16 }}>
                <div className="card-title">Generate Certificate</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <div>
                    <label style={{ fontSize: 10, display: 'block', marginBottom: 2, color: 'var(--muted)' }}>Student</label>
                    <select className="form-select" value={certStudentId} onChange={e => setCertStudentId(e.target.value)} style={{ padding: '6px 10px', fontSize: 11, width: 180 }}>
                      <option value="">Select Student</option>
                      {students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 10, display: 'block', marginBottom: 2, color: 'var(--muted)' }}>Program</label>
                    <select className="form-select" value={certProgramId} onChange={e => setCertProgramId(e.target.value)} style={{ padding: '6px 10px', fontSize: 11, width: 180 }}>
                      <option value="">Select Program</option>
                      {programs.filter(p => p.status === 'Completed').map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 10, display: 'block', marginBottom: 2, color: 'var(--muted)' }}>Type</label>
                    <select className="form-select" value={certType} onChange={e => setCertType(e.target.value as CertificateType)} style={{ padding: '6px 10px', fontSize: 11, width: 160 }}>
                      {CERTIFICATE_TYPES.map(t => <option key={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 10, display: 'block', marginBottom: 2, color: 'var(--muted)' }}>Expiry Date</label>
                    <input type="date" className="form-input" value={certExpiry} onChange={e => setCertExpiry(e.target.value)} style={{ width: 140, padding: '6px 10px', fontSize: 11 }} />
                  </div>
                  <button className="btn-primary" style={{ fontSize: 11, padding: '6px 14px' }} onClick={generateCertificate}>Generate</button>
                </div>
              </div>

              {certificates.length > 0 && (
                <div className="table-wrap">
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr className="table-header">
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Number</th>
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Student</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Type</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Issue</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Expiry</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {certificates.map(c => {
                        const st = students.find(s => s.id === c.studentId);
                        return (
                          <tr key={c.id} style={{ borderBottom: '1px solid var(--border)' }}>
                            <td style={{ padding: '8px 10px', fontSize: 11, fontWeight: 600 }}>{c.number}</td>
                            <td style={{ padding: '8px 10px', fontWeight: 500 }}>{st?.name || 'Unknown'}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{c.type}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{c.issueDate}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11, color: c.expiryDate && c.expiryDate < today() ? '#C53030' : 'inherit' }}>{c.expiryDate || '—'}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'center' }}><span className="badge" style={{ background: certColor(c.status) + '18', color: certColor(c.status), border: `1px solid ${certColor(c.status)}30`, fontWeight: 600, fontSize: 10 }}>{c.status}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ═══ MATERIALS ═══ */}
          {tab === 'materials' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 18 }}>
                <StatCard label="Total Materials" value={totalMaterials} color="#005172" />
                <StatCard label="PDFs" value={materials.filter(m => m.type === 'PDF').length} color="#C53030" />
                <StatCard label="Videos" value={materials.filter(m => m.type === 'Video').length} color="#EA580C" />
                <StatCard label="Manuals" value={materials.filter(m => m.type === 'Manual').length} color="#1A6B4A" />
              </div>
              {materials.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>
                  <div style={{ fontSize: 14, marginBottom: 8 }}>Training Material Library</div>
                  <div style={{ fontSize: 12 }}>Upload training materials, manuals, and guides for students and trainers.</div>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
                  {materials.map(m => (
                    <div key={m.id} className="card" style={{ padding: 14 }}>
                      <div style={{ fontSize: 24, marginBottom: 8 }}>
                        {m.type === 'PDF' ? '' : m.type === 'Video' ? '' : m.type === 'Presentation' ? '' : ''}
                      </div>
                      <div className="card-title" style={{ marginBottom: 4, fontSize: 13 }}>{m.title}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>{m.type} · v{m.version} · {m.downloads} downloads</div>
                      <ProgressBar label="" value={Math.min(100, (m.downloads / 50) * 100)} color="#005172" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ═══ REVENUE ═══ */}
          {tab === 'revenue' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 18 }}>
                <StatCard label="Total Revenue" value={'AED ' + num(totalRevenue)} color="#1A6B4A" />
                <StatCard label="Invoices" value={totalInvoices} color="#005172" />
                <StatCard label="Outstanding" value={'AED ' + num(totalOutstanding)} color="#C53030" />
                <StatCard label="Collected" value={'AED ' + num(invoices.reduce((s, i) => s + i.paid, 0))} color="#0D9488" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                <div className="card">
                  <div className="card-title">Revenue by Program</div>
                  {programs.filter(p => p.revenue > 0).slice(0, 6).map(p => (
                    <div key={p.id} style={{ marginBottom: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                        <span>{p.name}</span><span>AED {num(p.revenue)}</span>
                      </div>
                      <div style={{ height: 6, background: 'var(--input-bg)', borderRadius: 4, overflow: 'hidden' }}>
                        <div style={{ width: totalRevenue > 0 ? (p.revenue / totalRevenue) * 100 + '%' : '0%', height: '100%', background: '#A85622', borderRadius: 4 }} />
                      </div>
                    </div>
                  ))}
                  {programs.filter(p => p.revenue > 0).length === 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}>No revenue data</span>}
                </div>
                <div className="card">
                  <div className="card-title">Invoice Status</div>
                  {[{ l: 'Paid', v: invoices.filter(i => i.status === 'Paid').length, c: '#1A6B4A' },
                    { l: 'Partial', v: invoices.filter(i => i.status === 'Partial').length, c: '#A85622' },
                    { l: 'Unpaid', v: invoices.filter(i => i.status === 'Unpaid').length, c: '#C53030' },
                    { l: 'Refunded', v: invoices.filter(i => i.status === 'Refunded').length, c: '#64748B' },
                  ].map(s => (
                    <div key={s.l} style={{ marginBottom: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                        <span>{s.l}</span><span>{s.v}</span>
                      </div>
                      <div style={{ height: 6, background: 'var(--input-bg)', borderRadius: 4, overflow: 'hidden' }}>
                        <div style={{ width: totalInvoices > 0 ? (s.v / totalInvoices) * 100 + '%' : '0%', height: '100%', background: s.c, borderRadius: 4 }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ═══ REPORTS ═══ */}
          {tab === 'reports' && (
            <div>
              <div className="section-label" style={{ marginBottom: 14 }}>Training Reports &amp; Analytics</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                <div className="card">
                  <div className="card-title">Training Performance</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {[{ l: 'Completion Rate', v: successRate, c: '#1A6B4A' },
                      { l: 'Attendance Rate', v: attendanceRate, c: '#0D9488' },
                      { l: 'Certification Rate', v: totalCerts > 0 ? Math.round((activeCerts.length / totalCerts) * 100) : 0, c: '#005172' },
                      { l: 'Revenue Growth', v: programs.length > 0 ? Math.round((totalRevenue / programs.length) / 100) : 0, c: '#A85622' },
                    ].map(s => (
                      <div key={s.l}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                          <span>{s.l}</span><span>{s.v}%</span>
                        </div>
                        <div style={{ height: 8, background: 'var(--input-bg)', borderRadius: 4, overflow: 'hidden' }}>
                          <div style={{ width: Math.min(100, s.v) + '%', height: '100%', background: s.c, borderRadius: 4 }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="card">
                  <div className="card-title">Monthly Program Activity</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 120, padding: '10px 0' }}>
                    {MONTHS.map((m, i) => {
                      const count = programs.filter(p => new Date(p.startDate).getMonth() === i && new Date(p.startDate).getFullYear() === new Date().getFullYear()).length;
                      const monthCounts = programs.filter(p => new Date(p.startDate).getFullYear() === new Date().getFullYear()).reduce((acc, p) => { const mo = new Date(p.startDate).getMonth(); acc[mo] = (acc[mo] || 0) + 1; return acc; }, {} as Record<number, number>);
                      const max = Math.max(1, ...Object.values(monthCounts));
                      const h = count > 0 ? Math.max(20, (count / max) * 100) : 8;
                      return (
                        <div key={m} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                          <div style={{ width: '100%', background: 'linear-gradient(180deg,#005172,#005172cc)', borderRadius: '4px 4px 0 0', height: h, minHeight: 8 }} />
                          <div style={{ fontSize: 8, color: 'var(--muted)', transform: 'rotate(-45deg)', whiteSpace: 'nowrap' }}>{m}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-title">Quick Summary</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, fontSize: 12 }}>
                  <div>
                    <div style={{ fontWeight: 700, color: '#005172', marginBottom: 4 }}>Programs</div>
                    <div>Total: {programs.length}</div>
                    <div>Active: {activePrograms.length}</div>
                    <div>Completed: {completedPrograms.length}</div>
                    <div>Avg Duration: {programs.length > 0 ? Math.round(programs.reduce((s, p) => s + parseInt(p.duration) || 0, 0) / programs.length) : 0} days</div>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, color: '#A85622', marginBottom: 4 }}>Students &amp; Trainers</div>
                    <div>Students: {totalStudents}</div>
                    <div>Trainers: {totalTrainers}</div>
                    <div>Avg Rating: {trainers.length > 0 ? (trainers.reduce((s, t) => s + t.rating, 0) / trainers.length).toFixed(1) : 0}</div>
                    <div>Student/Trainer: {totalTrainers > 0 ? Math.round(totalStudents / totalTrainers) : 0}:1</div>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, color: '#4B471A', marginBottom: 4 }}>Financial</div>
                    <div>Revenue: AED {num(totalRevenue)}</div>
                    <div>Outstanding: AED {num(totalOutstanding)}</div>
                    <div>Certs Issued: {totalCerts}</div>
                    <div>Attendance: {attendanceRate}%</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ═══ CALENDAR ═══ */}
          {tab === 'calendar' && (
            <CalendarView
              moduleName="Training"
              lsKey="trn_calendar"
              eventTypes={[
                { type: 'Course', color: '#005172', icon: '' },
                { type: 'Assessment', color: '#A85622', icon: '' },
                { type: 'Certification', color: '#1A6B4A', icon: '' },
                { type: 'Workshop', color: '#6366F1', icon: '' },
              ]}
            />
          )}
        </div>
      </div>

      {/* ═══ Course Modal (legacy) ═══ */}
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
                    {['Outdoor Skills', 'Safety', 'Sports', 'Professional', 'Water Sports'].map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-select" value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
                    {['Active', 'Completed', 'Cancelled', 'Upcoming'].map(s => <option key={s}>{s}</option>)}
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

      {/* ═══ Program Modal ═══ */}
      {progModal && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{progEdit ? 'Edit Program' : '+ New Training Program'}</span>
              <button className="form-close" onClick={() => setProgModal(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={submitProgram}>
              <div className="form-group">
                <label className="form-label">Program Name</label>
                <input className="form-input" value={progForm.name} onChange={e => setProgForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Category</label>
                  <select className="form-select" value={progForm.category} onChange={e => setProgForm(f => ({ ...f, category: e.target.value }))}>
                    {TRAINING_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Level</label>
                  <select className="form-select" value={progForm.level} onChange={e => setProgForm(f => ({ ...f, level: e.target.value as TrainingLevel }))}>
                    {TRAINING_LEVELS.map(l => <option key={l}>{l}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-input" rows={3} value={progForm.description} onChange={e => setProgForm(f => ({ ...f, description: e.target.value }))} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Duration</label>
                  <input className="form-input" value={progForm.duration} onChange={e => setProgForm(f => ({ ...f, duration: e.target.value }))} placeholder="e.g. 3 days" />
                </div>
                <div className="form-group">
                  <label className="form-label">Mode</label>
                  <select className="form-select" value={progForm.mode} onChange={e => setProgForm(f => ({ ...f, mode: e.target.value as TrainingMode }))}>
                    <option value="Offline">Offline</option>
                    <option value="Online">Online</option>
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Venue</label>
                  <input className="form-input" value={progForm.venue} onChange={e => setProgForm(f => ({ ...f, venue: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Fee (AED)</label>
                  <input type="number" className="form-input" value={progForm.fee} onChange={e => setProgForm(f => ({ ...f, fee: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Start Date</label>
                  <input type="date" className="form-input" value={progForm.startDate} onChange={e => setProgForm(f => ({ ...f, startDate: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">End Date</label>
                  <input type="date" className="form-input" value={progForm.endDate} onChange={e => setProgForm(f => ({ ...f, endDate: e.target.value }))} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Max Participants</label>
                  <input type="number" className="form-input" value={progForm.maxParticipants} onChange={e => setProgForm(f => ({ ...f, maxParticipants: Number(e.target.value) }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Registration Deadline</label>
                  <input type="date" className="form-input" value={progForm.registrationDeadline} onChange={e => setProgForm(f => ({ ...f, registrationDeadline: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Equipment Requirements</label>
                <textarea className="form-input" rows={2} value={progForm.equipment} onChange={e => setProgForm(f => ({ ...f, equipment: e.target.value }))} />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setProgModal(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{progEdit ? 'Save Changes' : 'Create Program'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ Trainer Modal ═══ */}
      {trModal && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{trEdit ? 'Edit Trainer' : '+ Add Trainer'}</span>
              <button className="form-close" onClick={() => setTrModal(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={submitTrainer}>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input className="form-input" value={trForm.name} onChange={e => setTrForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Nationality</label>
                  <input className="form-input" value={trForm.nationality} onChange={e => setTrForm(f => ({ ...f, nationality: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Experience (years)</label>
                  <input type="number" className="form-input" value={trForm.experience} onChange={e => setTrForm(f => ({ ...f, experience: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Contact</label>
                <input className="form-input" value={trForm.contact} onChange={e => setTrForm(f => ({ ...f, contact: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Email</label>
                <input type="email" className="form-input" value={trForm.email} onChange={e => setTrForm(f => ({ ...f, email: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Qualifications</label>
                <textarea className="form-input" rows={2} value={trForm.qualifications} onChange={e => setTrForm(f => ({ ...f, qualifications: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Certifications</label>
                <textarea className="form-input" rows={2} value={trForm.certifications} onChange={e => setTrForm(f => ({ ...f, certifications: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Areas of Expertise (comma separated)</label>
                <input className="form-input" value={trForm.expertise} onChange={e => setTrForm(f => ({ ...f, expertise: e.target.value }))} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-select" value={trForm.status} onChange={e => setTrForm(f => ({ ...f, status: e.target.value as Trainer['status'] }))}>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                    <option value="On Leave">On Leave</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Rating</label>
                  <input type="number" className="form-input" min={0} max={5} step={0.1} value={trForm.rating} onChange={e => setTrForm(f => ({ ...f, rating: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setTrModal(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{trEdit ? 'Save Changes' : 'Add Trainer'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ Student Modal ═══ */}
      {stModal && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{stEdit ? 'Edit Student' : '+ Register Student'}</span>
              <button className="form-close" onClick={() => setStModal(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={submitStudent}>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input className="form-input" value={stForm.name} onChange={e => setStForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Gender</label>
                  <select className="form-select" value={stForm.gender} onChange={e => setStForm(f => ({ ...f, gender: e.target.value as Student['gender'] }))}>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Nationality</label>
                  <input className="form-input" value={stForm.nationality} onChange={e => setStForm(f => ({ ...f, nationality: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Emirates ID / Passport</label>
                <input className="form-input" value={stForm.idNumber} onChange={e => setStForm(f => ({ ...f, idNumber: e.target.value }))} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Mobile</label>
                  <input className="form-input" value={stForm.mobile} onChange={e => setStForm(f => ({ ...f, mobile: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Email</label>
                  <input type="email" className="form-input" value={stForm.email} onChange={e => setStForm(f => ({ ...f, email: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Company</label>
                <input className="form-input" value={stForm.company} onChange={e => setStForm(f => ({ ...f, company: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Emergency Contact</label>
                <input className="form-input" value={stForm.emergencyContact} onChange={e => setStForm(f => ({ ...f, emergencyContact: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Address</label>
                <textarea className="form-input" rows={2} value={stForm.address} onChange={e => setStForm(f => ({ ...f, address: e.target.value }))} />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setStModal(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{stEdit ? 'Save Changes' : 'Register'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ Assessment Modal ═══ */}
      {asModal && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{asEdit ? 'Edit Assessment' : '+ New Assessment'}</span>
              <button className="form-close" onClick={() => setAsModal(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={submitAssessment}>
              <div className="form-group">
                <label className="form-label">Assessment Name</label>
                <input className="form-input" value={asForm.name} onChange={e => setAsForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Program</label>
                  <select className="form-select" value={asForm.programId} onChange={e => setAsForm(f => ({ ...f, programId: e.target.value }))}>
                    <option value="">Select Program</option>
                    {programs.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Type</label>
                  <select className="form-select" value={asForm.type} onChange={e => setAsForm(f => ({ ...f, type: e.target.value as AssessmentType }))}>
                    {ASSESSMENT_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Total Marks</label>
                  <input type="number" className="form-input" value={asForm.totalMarks} onChange={e => setAsForm(f => ({ ...f, totalMarks: Number(e.target.value) }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Passing Marks</label>
                  <input type="number" className="form-input" value={asForm.passingMarks} onChange={e => setAsForm(f => ({ ...f, passingMarks: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Date</label>
                <input type="date" className="form-input" value={asForm.date} onChange={e => setAsForm(f => ({ ...f, date: e.target.value }))} />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setAsModal(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{asEdit ? 'Save Changes' : 'Create Assessment'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
