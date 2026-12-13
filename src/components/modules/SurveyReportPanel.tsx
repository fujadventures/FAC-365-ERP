'use client';

import { useCallback, useEffect, useMemo, useState, useRef, type ReactNode, type CSSProperties } from 'react';
import type { Survey, SurveyResponse } from '@/types/survey';
import type { ReportFilters, ReportMode, ReportData } from '@/lib/survey-report';
import { buildReportData, fmtDateTime } from '@/lib/survey-report';
import SurveyReportPreview, { reportToPdf } from '@/components/modules/SurveyReportPreview';

const STATUSES = ['All', 'Draft', 'Scheduled', 'Review', 'Published', 'Paused', 'Closed', 'Archived'];
const RESP_ST = ['All', 'Complete', 'Partial', 'Abandoned'];
const USER_TYPES = [{ value: 'All', label: 'All respondents' }, { value: 'Named', label: 'Named respondents' }, { value: 'Anonymous', label: 'Anonymous respondents' }];

const DEFAULT_FILTERS: ReportFilters = {
  surveyId: '', dateFrom: '', dateTo: '', surveyStatus: 'All', responseStatus: 'All',
  location: 'All', service: 'All', userType: 'All', confidential: false, includeAppendix: true,
};

export default function SurveyReportPanel({ surveys, responses }: { surveys: Survey[]; responses: SurveyResponse[] }) {
  const [filters, setFilters] = useState<ReportFilters>(DEFAULT_FILTERS);
  const [data, setData] = useState<ReportData | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [building, setBuilding] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [scale, setScale] = useState(0.8);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const scalerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => setScale(Math.min(1, (window.innerWidth - 40) / 794));
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const locations = useMemo(() => {
    const set = new Set<string>(['All']);
    surveys.forEach(s => { if (s.destination) set.add(s.destination); if (s.event) set.add(s.event); });
    responses.forEach(r => { if (r.tab) set.add(r.tab); });
    return Array.from(set).filter(Boolean);
  }, [surveys, responses]);

  const services = useMemo(() => {
    const set = new Set<string>(['All']);
    surveys.forEach(s => { if (s.service) set.add(s.service); });
    responses.forEach(r => { if (r.service) set.add(r.service); });
    return Array.from(set).filter(Boolean);
  }, [surveys, responses]);

  const set = (k: keyof ReportFilters, v: string | boolean) => setFilters(prev => ({ ...prev, [k]: v }));

  const fileNameFor = (mode: ReportMode) => {
    const slug = (filters.surveyId ? surveys.find(s => s.id === filters.surveyId)?.slug || 'survey' : 'all-surveys').replace(/[^\w-]+/g, '-');
    const m = mode === 'exec' ? 'Executive-Summary' : mode === 'detailed' ? 'Detailed-Analytics' : mode === 'single' ? 'Single-Survey' : 'Full-Report';
    return `Fujairah-Adventure-${m}-${slug}-${new Date().toISOString().slice(0, 10)}.pdf`;
  };

  const nextFrame = () => new Promise<void>(r => setTimeout(r, 80));

  const openReport = useCallback(async (mode: ReportMode, doDownload: boolean) => {
    setBuilding(true);
    try {
      const d = buildReportData(surveys, responses, filters, mode);
      setData(d);
      setPreviewOpen(true);
      await nextFrame();
      if (doDownload) {
        setDownloading(true);
        try {
          await reportToPdf(hostRef.current as HTMLElement, fileNameFor(mode), () => scalerRef.current);
        } finally {
          setDownloading(false);
        }
      }
    } finally {
      setBuilding(false);
    }
  }, [surveys, responses, filters]);

  const downloadVariant = (mode: ReportMode, label: string, icon: string, desc: string) => (
    <button
      onClick={() => openReport(mode, true)}
      disabled={building || downloading}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 14, border: '1px solid var(--border)', background: '#fff', cursor: 'pointer', textAlign: 'left', transition: 'all .15s', width: '100%', boxShadow: '0 1px 3px rgba(0,0,0,.04)' }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = '#005172'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.transform = 'none'; }}
    >
      <div style={{ width: 42, height: 42, borderRadius: 10, background: 'linear-gradient(150deg,#005172,#0B6E90)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, flex: 'none' }}>{icon}</div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-main)' }}>{label}</div>
        <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 2 }}>{desc}</div>
      </div>
      <div style={{ fontSize: 12, color: 'var(--fac-primary)', fontWeight: 700 }}>PDF ⤓</div>
    </button>
  );

  const field = (label: string, children: ReactNode) => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: '1 1 220px' }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)' }}>{label}</span>
      {children}
    </label>
  );
  const inputStyle: CSSProperties = {
    padding: '9px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--card)',
    fontSize: 13, color: 'var(--text-main)', outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box',
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--fac-primary)', letterSpacing: '-.3px' }}>Premium PDF Report Studio</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 2 }}>Generate executive, branded PDF reports from live survey submissions.</div>
        </div>
        <button
          onClick={() => openReport(data?.mode === 'detailed' || data?.mode === 'exec' ? data.mode : 'full', false)}
          disabled={building || downloading}
          style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 22px', borderRadius: 14, border: 'none', cursor: 'pointer', color: '#fff', fontWeight: 800, fontSize: 13, fontFamily: 'inherit', background: 'linear-gradient(135deg,#005172,#0B6E90)', boxShadow: '0 6px 18px rgba(0,81,114,.35)' }}
        >
          {building ? '⏳ Generating…' : downloading ? '📄 Building PDF…' : '✨ Generate Report'}
        </button>
      </div>

      {/* ── Filters ── */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 16, marginBottom: 16, background: 'var(--card)' }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: .5, marginBottom: 12 }}>Report Filters</div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {field('Survey', (
            <select value={filters.surveyId} onChange={e => set('surveyId', e.target.value)} style={inputStyle}>
              <option value="">All surveys</option>
              {surveys.map(s => <option key={s.id} value={s.id}>{s.name} {s.surveyType ? `(${s.surveyType})` : ''}</option>)}
            </select>
          ))}
          {field('From date', <input type="date" value={filters.dateFrom} onChange={e => set('dateFrom', e.target.value)} style={inputStyle} />)}
          {field('To date', <input type="date" value={filters.dateTo} onChange={e => set('dateTo', e.target.value)} style={inputStyle} />)}
          {field('Survey status', (
            <select value={filters.surveyStatus} onChange={e => set('surveyStatus', e.target.value)} style={inputStyle}>
              {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          ))}
          {field('Response status', (
            <select value={filters.responseStatus} onChange={e => set('responseStatus', e.target.value)} style={inputStyle}>
              {RESP_ST.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          ))}
          {field('Location / Tab', (
            <select value={filters.location} onChange={e => set('location', e.target.value)} style={inputStyle}>
              {locations.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
          ))}
          {field('Service', (
            <select value={filters.service} onChange={e => set('service', e.target.value)} style={inputStyle}>
              {services.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          ))}
          {field('User type', (
            <select value={filters.userType} onChange={e => set('userType', e.target.value)} style={inputStyle}>
              {USER_TYPES.map(u => <option key={u.value} value={u.value}>{u.label}</option>)}
            </select>
          ))}
          <div style={{ display: 'flex', gap: 18, alignItems: 'center', padding: '4px 2px', flex: '1 1 260px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
              <input type="checkbox" checked={filters.confidential} onChange={e => set('confidential', e.target.checked)} style={{ width: 16, height: 16 }} />
              🔒 Confidential / Internal use
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
              <input type="checkbox" checked={filters.includeAppendix} onChange={e => set('includeAppendix', e.target.checked)} style={{ width: 16, height: 16 }} />
              📑 Include detailed appendix
            </label>
          </div>
        </div>
      </div>

      {/* ── Download options ── */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 16, background: 'var(--card)' }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: .5, marginBottom: 12 }}>Download Options</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 10 }}>
          {downloadVariant('full', 'Download Full Report (PDF)', '📑', 'Cover, executive summary, analytics, satisfaction, feedback, AI insights & appendix.')}
          {downloadVariant('exec', 'Download Executive Summary (PDF)', '📊', 'Cover page and executive summary only — for quick management review.')}
          {downloadVariant('detailed', 'Download Detailed Analytics (PDF)', '📈', 'All analysis sections without the response appendix.')}
          {downloadVariant('single', 'Download Individual Survey Report (PDF)', '📋', 'Full branded report for a single selected survey.')}
          {downloadVariant('filtered', 'Download Filtered Report (PDF)', '🔍', 'Full report generated with the current filter selections.')}
        </div>
        <div style={{ marginTop: 14, fontSize: 12, color: 'var(--text-sub)', display: 'flex', gap: 18, flexWrap: 'wrap' }}>
          <span>🖨️ Output: A4 portrait · branded header/footer · page numbers</span>
          <span>📅 Generated {fmtDateTime(new Date().toISOString())}</span>
          <span>{responses.length} response{responses.length === 1 ? '' : 's'} available in the dataset</span>
        </div>
      </div>

      {/* ── Preview modal ── */}
      {previewOpen && data && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 2000, display: 'flex', flexDirection: 'column', background: 'rgba(8,18,28,.82)', backdropFilter: 'blur(3px)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 20px', background: '#0B1E2E', color: '#fff', borderBottom: '1px solid rgba(255,255,255,.12)' }}>
            <div style={{ fontSize: 14, fontWeight: 800 }}>📄 Report Preview — {data.surveyName}</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,.6)' }}>{data.periodLabel} · {fmtDateTime(data.generatedAt)}</div>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
              <button
                onClick={() => { setDownloading(true); reportToPdf(hostRef.current as HTMLElement, fileNameFor(data.mode), () => scalerRef.current).finally(() => setDownloading(false)); }}
                disabled={downloading}
                style={{ padding: '8px 16px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#006B97,#007A6E)', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}
              >
                {downloading ? '⏳ Building PDF…' : '⬇ Download PDF'}
              </button>
              <button onClick={() => setPreviewOpen(false)} style={{ padding: '8px 16px', borderRadius: 10, border: '1px solid rgba(255,255,255,.25)', background: 'transparent', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}>✕ Close</button>
            </div>
          </div>
          <div ref={hostRef} style={{ flex: 1, overflow: 'auto', padding: 32, display: 'flex', justifyContent: 'center' }}>
            <div style={{ overflow: 'hidden', width: 794 * scale + 4, height: 1123 * scale + 4, boxShadow: '0 20px 60px rgba(0,0,0,.5)', borderRadius: 6 }}>
              <div ref={scalerRef} data-rp-scale style={{ width: 794, transform: 'scale(' + scale + ')', transformOrigin: 'top left' }}>
                <SurveyReportPreview data={data} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}