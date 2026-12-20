'use client';
import { useState, useEffect, useCallback } from 'react';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const KPI_MONTH_KEYS = ['2026-01','2026-02','2026-03','2026-04','2026-05','2026-06','2026-07','2026-08','2026-09','2026-10','2026-11','2026-12'];

interface MayKPI {
  name: string; owner: string; achievement: number; evidence: string; sheet: string;
  remarks: string; fileUrl: string; fileName: string;
}
const MAY_2026_KPIS: MayKPI[] = [
  { name: 'نسبة توفر الأنظمة والمنصة الرقمية للمركز', owner: 'أرشد', achievement: 1, evidence: 'الموقع الإلكتروني متاح', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بتجديد التصاريح ضمن الوقت المحدد', owner: 'محمد ابو بكر', achievement: 1, evidence: 'لم يتم تجديد أي تصريح في شهر مايو', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بإلغاء التصاريح ضمن الوقت المحدد', owner: 'محمد ابو بكر', achievement: 1, evidence: 'لا يوجد طلبات لإلغاء التصاريح', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بتنفيذ خطة التفتيش السنوية', owner: 'مصطفى', achievement: 1, evidence: 'تم تنفيذ خطة التفتيش', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة التزام الشركات بمتطلبات أنشطة المغامرات', owner: 'محمد ابو بكر', achievement: 1, evidence: 'جميع الشركات المسجلة ملتزمة', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة التزام المواقع بمعايير الأمن والسلامة', owner: 'مصطفى', achievement: 1, evidence: 'جميع المسارات سليمة وجاهزة', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'عدد الشركات المحققة للحد الأدنى من المعايير', owner: 'محمد ابو بكر', achievement: 1, evidence: 'جميع الشركات الحاصلة على تصريح محققة للحد الأدنى', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بتسجيل أصول المركز', owner: 'عايشة', achievement: 1, evidence: 'يتم تحديث أصول المركز بشكل يومي', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'عدد حالات الصيانة التي تم تنفيذها لمناطق التخييم', owner: 'مصطفى', achievement: 0, evidence: 'لم يتم عمل أي حالة صيانة في شهر 5', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بالتسجيل بالدورة التدريبية', owner: 'هيثم', achievement: 0, evidence: 'لم يتم عمل أي دورة تدريبية في شهر 5', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بالوقت المحدد لإصدار التصاريح', owner: 'محمد ابو بكر', achievement: 1, evidence: 'لم يتم إصدار تصاريح جديدة', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'متوسط نسبة الإنجاز الفعلي لمحفظة المشاريع (شهري)', owner: 'عبدالرحمن', achievement: 0, evidence: 'لم يتم اعتماد موازنة المشاريع', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بإعداد الخطة التسويقية السنوية', owner: 'رامي', achievement: 1, evidence: 'تم إعداد خطة تسويق سنوية ضمن الوقت المحدد', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة إصدار بطاقات العضوية', owner: 'هيثم', achievement: 0, evidence: 'لم يتم إصدار بطاقات العضوية في شهر 5', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'معدل رصد المخالفات التفتيشية', owner: 'مصطفى - ابو بكر', achievement: 1, evidence: 'تم رصد المخالفات التفتيشية', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة رضا المتدربين', owner: 'هيثم', achievement: 0, evidence: 'لم يتم عمل دورة تدريبية في شهر 5', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة المتدربين حسب الخطة', owner: 'هيثم', achievement: 0, evidence: 'لم يتم عمل دورة تدريبية في شهر 5', sheet: '1', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة المسارات الجبلية التي تم صيانتها ضمن البعد الزمني المحدد', owner: 'مصطفى', achievement: 0, evidence: 'لم يتم عمل صيانة للمسارات في شهر مايو', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة مواقع التشغيل الجبلية التي تم صيانتها ضمن البعد الزمني المحدد', owner: 'مصطفى', achievement: 0, evidence: 'لم يتم صيانة المواقع التشغيلية في شهر مايو', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'إجمالي عدد الشركات المشغلة', owner: 'ابو بكر', achievement: 1, evidence: 'يوجد 18 شركة مسجلة', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'معدل التطوير على المسارات الجبلية القائمة', owner: 'مصطفى', achievement: 0, evidence: 'لم يتم التطوير على أي مسارات في شهر مايو', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة إصدار تصاريح جديدة', owner: 'ابو بكر', achievement: 0, evidence: 'لم يتم إصدار تصاريح جديدة', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة إصدار التصاريح المؤقتة', owner: 'ابو بكر', achievement: 0, evidence: 'لم يتم إصدار تصاريح مؤقتة جديدة', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بإنشاء المسارات الجبلية الجديدة حسب الخطة', owner: 'مصطفى', achievement: 0, evidence: 'لم يتم إنشاء مسارات جديدة في شهر مايو', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بإنشاء مواقع التشغيل الجديدة حسب الخطة المعتمدة', owner: 'عبدالرحمن', achievement: 0, evidence: 'لم يتم إنشاء مواقع تشغيل جديدة في شهر مايو', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بتنفيذ الحملات التسويقية حسب الخطة', owner: 'رامي', achievement: 1, evidence: 'تم تنفيذ الحملات التسويقية حسب الخطة', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بخطة الفعاليات السنوية', owner: 'عبدالباسط', achievement: 1, evidence: 'تم الالتزام بخطة الفعاليات السنوية', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام بخطة نشر الأخبار الصحفية للترويج', owner: 'رامي', achievement: 0, evidence: 'لم يتم نشر أخبار صحفية في شهر مايو', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة الالتزام برفع التقارير التفتيشية', owner: 'مصطفى', achievement: 1, evidence: 'يتم عمل تقارير شهرية من المفتشين', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة إلغاء تصاريح التشغيل', owner: 'ابو بكر', achievement: 1, evidence: 'لا يوجد طلب جديد لإلغاء تصاريح في شهر مايو', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة تجديد التصاريح', owner: 'ابو بكر', achievement: 1, evidence: 'لا يوجد طلب جديد لتجديد تصاريح في شهر مايو', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة تنفيذ الخطة التدريبية', owner: 'هيثم', achievement: 0, evidence: 'لم يتم عمل دورة تدريبية في شهر مايو', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة معالجة حالات عدم المطابقة', owner: 'الاستراتيجية', achievement: 1, evidence: 'تم معالجة حالات عدم المطابقة', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
  { name: 'نسبة التصاريح المؤقتة الصادرة ضمن الوقت', owner: 'ابو بكر', achievement: 1, evidence: 'لم يتم إصدار تصاريح مؤقتة في شهر مايو', sheet: '2', remarks: '', fileUrl: '', fileName: '' },
];

interface Props { employees: { name: string; dept?: string }[]; }

export default function KPIReport({ employees }: Props) {
  const buildKpiMonthly = (): Record<string, MayKPI[]> => {
    if (typeof window === 'undefined') return { '2026-06': MAY_2026_KPIS };
    try { const saved = localStorage.getItem('proj_kpi_monthly'); if (saved) return JSON.parse(saved) as Record<string, MayKPI[]>; } catch {}
    return { '2026-06': MAY_2026_KPIS.map(kpi => ({ ...kpi })) };
  };
  const [kpiMonthly, setKpiMonthly] = useState<Record<string, MayKPI[]>>(() => buildKpiMonthly());
  const [kpiMonth, setKpiMonth] = useState('2026-06');
  const kpiData = kpiMonthly[kpiMonth] || [];
  const [showAddKpi, setShowAddKpi] = useState(false);
  const [newKpiName, setNewKpiName] = useState('');
  const [newKpiOwner, setNewKpiOwner] = useState('');
  const [newKpiAchievement, setNewKpiAchievement] = useState(0);
  const [newKpiEvidence, setNewKpiEvidence] = useState('');
  const [newKpiSheet, setNewKpiSheet] = useState('1');
  const [kpiMonthlyFiles, setKpiMonthlyFiles] = useState<Record<string, { name: string; url: string }[]>>(() => {
    if (typeof window === 'undefined') return {};
    try { const s = localStorage.getItem('proj_kpi_monthly_files'); return s ? JSON.parse(s) : {}; } catch { return {}; }
  });
  const [editModal, setEditModal] = useState<MayKPI | null>(null);
  const [editName, setEditName] = useState('');
  const [editOwner, setEditOwner] = useState('');
  const [editAchievement, setEditAchievement] = useState(0);
  const [editEvidence, setEditEvidence] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [editFileUrl, setEditFileUrl] = useState('');
  const [editFileName, setEditFileName] = useState('');
  const [editFileInput, setEditFileInput] = useState<File | null>(null);

  useEffect(() => { try { localStorage.setItem('proj_kpi_monthly', JSON.stringify(kpiMonthly)); } catch {} }, [kpiMonthly]);
  useEffect(() => { try { localStorage.setItem('proj_kpi_monthly_files', JSON.stringify(kpiMonthlyFiles)); } catch {} }, [kpiMonthlyFiles]);

  const exportKpiCsv = useCallback(() => {
    const rows = [['#','KPI Name','Responsible','Achievement','Evidence','Remarks']];
    kpiData.forEach((k, i) => { rows.push([String(i+1), k.name, k.owner, `${k.achievement*100}%`, k.evidence, k.remarks]); });
    const csv = rows.map(r => r.map(c => `"${c.replace(/"/g,'""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `FAC_KPI_${kpiMonth}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }, [kpiData, kpiMonth]);

  const addKpiEntry = () => {
    if (!newKpiName.trim()) return;
    const entry: MayKPI = { name: newKpiName.trim(), owner: newKpiOwner || '-', achievement: newKpiAchievement, evidence: newKpiEvidence, sheet: newKpiSheet, remarks: '', fileUrl: '', fileName: '' };
    setKpiMonthly(prev => ({ ...prev, [kpiMonth]: [...(prev[kpiMonth] || []), entry] }));
    setNewKpiName(''); setNewKpiOwner(''); setNewKpiAchievement(0); setNewKpiEvidence(''); setShowAddKpi(false);
  };
  const currentMonthFiles = kpiMonthlyFiles[kpiMonth] || [];

  const filtered = kpiData;
  const total = filtered.length;
  const achieved = filtered.filter(k => k.achievement >= 1).length;
  const notAchieved = filtered.filter(k => k.achievement < 1).length;
  const rate = total ? Math.round(achieved / total * 100) : 0;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--fac-primary)' }}>
          FAC KPI — {MONTH_NAMES[parseInt(kpiMonth.split('-')[1]) - 1]} {kpiMonth.split('-')[0]}
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 10 }}>
          {KPI_MONTH_KEYS.map(mk => (
            <button key={mk}
              style={{ padding: '4px 10px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: kpiMonth === mk ? 700 : 500,
                background: kpiMonth === mk ? '#005172' : 'transparent', color: kpiMonth === mk ? '#fff' : 'var(--text-main)' }}
              onClick={() => setKpiMonth(mk)}>{MONTHS[parseInt(mk.split('-')[1]) - 1]}</button>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <button onClick={() => setShowAddKpi(true)}
          style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--card-border)', cursor: 'pointer', fontSize: 12, background: 'transparent', color: 'var(--text-main)', fontWeight: 600 }}>+ Add KPI</button>
        <button onClick={exportKpiCsv}
          style={{ padding: '5px 12px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, background: '#C46A34', color: '#fff' }}>Export CSV</button>
        <label style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--card-border)', cursor: 'pointer', fontSize: 12, background: 'transparent', color: 'var(--text-main)', fontWeight: 600 }}>
          + Upload File
          <input type="file" style={{ display: 'none' }} accept=".pdf,.jpg,.png,.doc,.docx,.xlsx,.xls,.csv"
            onChange={async e => {
              const file = e.target.files?.[0];
              if (!file) return;
              const isExcel = /\.(xlsx|xls)$/i.test(file.name);
              const isCsv = /\.csv$/i.test(file.name);
              const reader = new FileReader();
              reader.onload = async ev => {
                const url = ev.target?.result as string || '';
                setKpiMonthlyFiles(prev => ({ ...prev, [kpiMonth]: [...(prev[kpiMonth] || []), { name: file.name, url }] }));
                if (isExcel || isCsv) {
                  try {
                    const XLSX = await import('xlsx');
                    let rows: Record<string, unknown>[] = [];
                    if (isCsv) { const text = await file.text(); rows = XLSX.utils.sheet_to_json(XLSX.read(text, { type: 'string' }).Sheets.Sheet1); }
                    else { const buf = await file.arrayBuffer(); rows = XLSX.utils.sheet_to_json(XLSX.read(buf, { type: 'array' }).Sheets[XLSX.read(buf, { type: 'array' }).SheetNames[0]]); }
                    const mapped: MayKPI[] = rows.map((r: Record<string, unknown>) => {
                      const v = (k: string) => r[k] ?? r[Object.keys(r).find(o => o.includes(k)) ?? ''];
                      const name = String(v('name') || v('Name') || v('NAME') || v('المؤشر') || v('KPI') || '');
                      const owner = String(v('owner') || v('Owner') || v('المسؤول') || v('responsible') || v('Responsible') || '');
                      const rawAchievement = v('achievement') || v('Achievement') || v('الإنجاز') || v('%') || 0;
                      const achievement = typeof rawAchievement === 'number' ? rawAchievement : parseFloat(String(rawAchievement).replace('%', '')) / 100 || 0;
                      const evidence = String(v('evidence') || v('Evidence') || v('الدليل') || '');
                      const sheet = String(v('sheet') || v('Sheet') || v('ورقة') || '1');
                      return { name, owner, achievement, evidence, sheet: sheet === '2' ? '2' : '1', remarks: '', fileUrl: '', fileName: '' };
                    }).filter(k => k.name);
                    if (mapped.length) setKpiMonthly(prev => ({ ...prev, [kpiMonth]: [...(prev[kpiMonth] || []), ...mapped] }));
                  } catch (err) { console.warn('Parse failed:', err); }
                }
              };
              reader.readAsDataURL(file);
            }} />
        </label>
      </div>
      {showAddKpi && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 14, padding: 16, marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>Add KPI Entry</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <input value={newKpiName} onChange={e => setNewKpiName(e.target.value)} placeholder="KPI Name *"
              style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--card-border)', fontSize: 12, gridColumn: '1 / -1' }} />
            <select value={newKpiOwner} onChange={e => setNewKpiOwner(e.target.value)}
              style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--card-border)', fontSize: 12 }}>
              <option value="">Responsible...</option>
              {employees.map((emp, ei) => <option key={ei} value={emp.name}>{emp.name} — {emp.dept || '-'}</option>)}
            </select>
            <select value={newKpiAchievement} onChange={e => setNewKpiAchievement(Number(e.target.value))}
              style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--card-border)', fontSize: 12 }}>
              <option value={0}>0%</option><option value={0.25}>25%</option><option value={0.5}>50%</option><option value={0.75}>75%</option><option value={1}>100%</option>
            </select>
            <input value={newKpiEvidence} onChange={e => setNewKpiEvidence(e.target.value)} placeholder="Evidence"
              style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--card-border)', fontSize: 12, gridColumn: '1 / -1' }} />
            <select value={newKpiSheet} onChange={e => setNewKpiSheet(e.target.value)}
              style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--card-border)', fontSize: 12 }}>
              <option value="1">Sheet 1</option><option value="2">Sheet 2</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button onClick={addKpiEntry} style={{ padding: '6px 16px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, background: 'var(--fac-primary)', color: '#fff' }}>Add</button>
            <button onClick={() => setShowAddKpi(false)} style={{ padding: '6px 16px', borderRadius: 6, border: '1px solid var(--card-border)', cursor: 'pointer', fontSize: 12, background: 'transparent', color: 'var(--text-main)' }}>Cancel</button>
          </div>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
        {[
          { label: 'Total KPIs', value: total, color: '#005172' },
          { label: 'Achieved', value: achieved, color: '#1F6E43' },
          { label: 'Not Achieved', value: notAchieved, color: '#C4332A' },
          { label: 'Achievement Rate', value: `${rate}%`, color: '#A85622' },
        ].map(k => (
          <div key={k.label} className="stat-tile" style={{ borderTop: `3px solid ${k.color}`, padding: '12px 16px' }}>
            <div className="stat-value" style={{ color: k.color, fontSize: 24 }}>{k.value}</div>
            <div className="stat-label" style={{ fontSize: 12 }}>{k.label}</div>
          </div>
        ))}
      </div>
      <div style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 14, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
                <th style={{ width: 36, textAlign: 'center', padding: '10px 6px', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>#</th>
                <th style={{ textAlign: 'left', padding: '10px 8px', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>KPI Name</th>
                <th style={{ width: 100, textAlign: 'center', padding: '10px 6px', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Responsible</th>
                <th style={{ width: 90, textAlign: 'center', padding: '10px 6px', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Achievement</th>
                <th style={{ textAlign: 'left', padding: '10px 8px', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Evidence</th>
                <th style={{ width: 140, textAlign: 'center', padding: '10px 6px', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Remarks</th>
                <th style={{ width: 70, textAlign: 'center', padding: '10px 6px', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>File</th>
                <th style={{ width: 60, textAlign: 'center', padding: '10px 6px', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((k, i) => {
                const achieved = k.achievement >= 1;
                return (
                  <tr key={kpiData.indexOf(k)}
                    style={{ borderBottom: '1px solid var(--border)', background: achieved ? 'transparent' : 'rgba(196,51,42,0.04)', cursor: 'pointer' }}
                    onClick={() => {
                      setEditModal(k);
                      setEditName(k.name);
                      setEditOwner(k.owner);
                      setEditAchievement(k.achievement);
                      setEditEvidence(k.evidence);
                      setEditRemarks(k.remarks);
                      setEditFileUrl(k.fileUrl);
                      setEditFileName(k.fileName);
                      setEditFileInput(null);
                    }}>
                    <td style={{ textAlign: 'center', padding: '8px 6px', fontSize: 12, color: 'var(--text-sub)' }}>{kpiData.indexOf(k) + 1}</td>
                    <td style={{ padding: '8px 8px', fontSize: 12, fontWeight: 600 }}>{k.name}</td>
                    <td style={{ textAlign: 'center', padding: '8px 6px', fontSize: 12 }}>{k.owner}</td>
                    <td style={{ textAlign: 'center', padding: '8px 6px', fontSize: 12, fontWeight: 700, color: achieved ? '#1F6E43' : '#C4332A' }}>{`${k.achievement * 100}%`}</td>
                    <td style={{ padding: '8px 8px', fontSize: 12, color: 'var(--text-sub)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k.evidence}</td>
                    <td style={{ textAlign: 'center', padding: '8px 6px', fontSize: 12 }}><span style={{ color: k.remarks ? 'var(--text-main)' : 'var(--text-sub)', fontSize: 12 }}>{k.remarks || '-'}</span></td>
                    <td style={{ textAlign: 'center', padding: '8px 6px' }}>
                      {k.fileUrl ? (
                        <a href={k.fileUrl} download={k.fileName || 'file'} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--fac-primary)', textDecoration: 'underline' }}>{k.fileName || 'View'}</a>
                      ) : <span style={{ color: 'var(--text-sub)', fontSize: 12 }}>-</span>}
                    </td>
                    <td style={{ textAlign: 'center', padding: '8px 6px' }}>
                      <button onClick={e => { e.stopPropagation(); const idx = kpiData.indexOf(k); const updated = [...kpiData]; updated.splice(idx, 1); setKpiMonthly(prev => ({ ...prev, [kpiMonth]: updated })); }}
                        style={{ padding: '4px 10px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, background: 'var(--fac-danger)', color: '#fff' }}>×</button>
                    </td>
                  </tr>);})}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ marginTop: 12, fontSize: 12, color: 'var(--text-sub)', textAlign: 'center' }}>
        Showing {filtered.length} of {kpiData.length} KPIs  |  Achieved: {achieved}  |  Not Achieved: {notAchieved}  |  Rate: {rate}%
      </div>
      {kpiMonth === '2026-06' && (
        <div style={{ marginTop: 16, background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 14, padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>Monthly Files — {MONTH_NAMES[parseInt(kpiMonth.split('-')[1]) - 1]}</div>
            <div style={{ flex: 1 }} />
          </div>
          {currentMonthFiles.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-sub)', textAlign: 'center', padding: 8 }}>No files uploaded for this month.</div>
          ) : (
            currentMonthFiles.map((f, fi) => (
              <div key={fi} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                <span style={{ fontSize: 12, color: 'var(--fac-primary)', textDecoration: 'underline', cursor: 'pointer' }}>{f.name}</span>
                <div style={{ flex: 1 }} />
                <a href={f.url} download={f.name} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--fac-primary)', textDecoration: 'underline' }}>Download</a>
                <button onClick={() => setKpiMonthlyFiles(prev => ({ ...prev, [kpiMonth]: (prev[kpiMonth] || []).filter((_, j) => j !== fi) }))}
                  style={{ background: 'transparent', border: 'none', color: 'var(--fac-danger)', cursor: 'pointer', fontSize: 14, fontWeight: 700, padding: '0 4px', lineHeight: 1 }}>×</button>
              </div>
            ))
          )}
        </div>
      )}

      {/* KPI Edit Modal */}
      {editModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(2px)' }} onClick={() => setEditModal(null)}>
          <div style={{ background: '#DAD7CB', borderRadius: 14, padding: 24, width: '90%', maxWidth: 520, boxShadow: '0 20px 60px rgba(0,0,0,0.15)', maxHeight: '90vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--fac-primary)', marginBottom: 16 }}>Edit KPI Entry</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                <label className="form-label" style={{ fontSize: 12, marginBottom: 4 }}>KPI Name</label>
                <input className="form-input" value={editName} onChange={e => setEditName(e.target.value)} style={{ fontSize: 12 }} />
              </div>
              <div className="form-group">
                <label className="form-label" style={{ fontSize: 12, marginBottom: 4 }}>Responsible</label>
                <select className="form-select" value={editOwner} onChange={e => setEditOwner(e.target.value)} style={{ fontSize: 12, width: '100%' }}>
                  <option value="">Select...</option>
                  {employees.map((emp, ei) => <option key={ei} value={emp.name}>{emp.name} — {emp.dept || '-'}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label" style={{ fontSize: 12, marginBottom: 4 }}>Achievement</label>
                <select className="form-select" value={editAchievement} onChange={e => setEditAchievement(Number(e.target.value))} style={{ fontSize: 12, width: '100%' }}>
                  <option value={0}>0%</option><option value={0.25}>25%</option><option value={0.5}>50%</option><option value={0.75}>75%</option><option value={1}>100%</option>
                </select>
              </div>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                <label className="form-label" style={{ fontSize: 12, marginBottom: 4 }}>Evidence</label>
                <input className="form-input" value={editEvidence} onChange={e => setEditEvidence(e.target.value)} style={{ fontSize: 12 }} />
              </div>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                <label className="form-label" style={{ fontSize: 12, marginBottom: 4 }}>Remarks</label>
                <input className="form-input" value={editRemarks} onChange={e => setEditRemarks(e.target.value)} style={{ fontSize: 12 }} />
              </div>
              <div className="form-group">
                <label className="form-label" style={{ fontSize: 12, marginBottom: 4 }}>Attach File</label>
                <label style={{ display: 'inline-block', padding: '6px 14px', borderRadius: 6, border: '1px solid var(--card-border)', cursor: 'pointer', fontSize: 12, background: 'transparent', color: 'var(--text-main)' }}>
                  {editFileName || 'Browse...'}
                  <input type="file" style={{ display: 'none' }} accept=".pdf,.jpg,.png,.doc,.docx,.xlsx"
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (file) { setEditFileName(file.name); setEditFileInput(file); const reader = new FileReader(); reader.onload = ev => setEditFileUrl(ev.target?.result as string || ''); reader.readAsDataURL(file); }
                    }} />
                </label>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button onClick={() => setEditModal(null)} style={{ padding: '6px 16px', borderRadius: 6, border: '1px solid var(--card-border)', cursor: 'pointer', fontSize: 12, background: 'transparent', color: 'var(--text-sub)' }}>Cancel</button>
              <button onClick={() => {
                if (!editModal) return;
                const idx = kpiData.indexOf(editModal);
                if (idx === -1) return;
                const updated = [...kpiData];
                updated[idx] = { ...updated[idx], name: editName, owner: editOwner, achievement: editAchievement, evidence: editEvidence, remarks: editRemarks, fileUrl: editFileUrl, fileName: editFileName };
                setKpiMonthly(prev => ({ ...prev, [kpiMonth]: updated }));
                setEditModal(null);
              }} style={{ padding: '6px 16px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, background: 'var(--fac-primary)', color: '#fff' }}>Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
