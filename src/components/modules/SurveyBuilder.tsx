'use client';

import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import EnterpriseDashboard, { type DashboardAction, type PendingItem } from '@/components/ui/EnterpriseDashboard';
import { useState, useEffect, useMemo, useCallback } from 'react';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { ModuleTabs } from '@/components/ui/ModuleTabs';
import { LayoutDashboard, ClipboardList, Plus, FileText, Inbox, CheckCircle, TrendingUp, Gauge, Building2, AlertCircle, Award } from 'lucide-react';
import { Badge as SharedBadge } from '@/components/ui/Badge';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { generateQRDataURL } from '@/lib/qr';
import SurveyReportPanel from '@/components/modules/SurveyReportPanel';
import { SURVEY_PATTERN_OPTIONS, patternSwatchStyle, patternBackground, hexToRgba, type SurveyPatternKey } from '@/lib/survey-patterns';
import type {
  Survey, SurveyQuestion, SurveyResponse, QuestionLibraryItem, SurveyTemplate,
  QuestionType, PlatformTab, SurveyStatus, TriggerType, SurveyCategory, SurveyType,
  ConditionOperator, DepartmentSurveyStats, SurveySection, AuditEntry, QuestionCategory,
} from '@/types/survey';
import {
  SURVEY_STATUS_COLORS, QUESTION_TYPE_LABELS, QUESTION_TYPE_ICONS,
  PLATFORM_TABS, TRIGGER_OPTIONS, SURVEY_TYPE_OPTIONS, QUESTION_CATEGORIES,
  DEPARTMENTS_LIST, LIKERT_DEFAULTS, LIKERT_DEFAULTS_AR,
  EMOJI_OPTIONS, EMOJI_LABELS, EMOJI_LABELS_AR,
  SURVEY_CATEGORIES, ROLES, OPTION_TYPES, SCALED_TYPES, STRUCTURAL_TYPES,
} from '@/types/survey';
import {
  LS_SURVEYS, LS_RESPONSES, LS_LIBRARY, LS_TEMPLATES, LS_AUDIT,
  INITIAL_SURVEYS, INITIAL_RESPONSES, INITIAL_LIBRARY, INITIAL_TEMPLATES,
  sampleDeparmentStats, buildAnalytics,
defaultQuestion, defaultSettings, defaultAppearance,
  makeSurvey, uid, num, loadData, saveData, today,
  normalizeSurvey, normalizeTemplate,
} from '@/data/survey-data';
import { DashboardMetric, DashboardMetricGrid, DashboardPanel, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";


type Tab = 'dashboard' | 'all' | 'create' | 'library' | 'templates' | 'responses' | 'analytics' | 'departments' | 'reports';

const WIZARD_STEPS = ['Basic Info', 'Questions', 'Logic', 'Appearance', 'Settings', 'Preview', 'Publish'];

const QUESTION_GROUPS = [
  { label: 'Text & Input', types: ['short_text', 'long_text', 'email', 'phone', 'number'] as QuestionType[] },
  { label: 'Choice', types: ['single_choice', 'multiple_choice', 'dropdown'] as QuestionType[] },
  { label: 'Rating & Scale', types: ['rating_1_5', 'rating_1_10', 'star_rating', 'emoji', 'likert', 'yes_no'] as QuestionType[] },
  { label: 'Scoring Metrics', types: ['nps', 'csat', 'ces'] as QuestionType[] },
  { label: 'Date & Time', types: ['date', 'time'] as QuestionType[] },
  { label: 'Advanced', types: ['matrix', 'ranking', 'file_upload'] as QuestionType[] },
  { label: 'Layout', types: ['section', 'heading', 'information_text'] as QuestionType[] },
];

/* ─── Tiny helper components ─── */

/** Emoji → Lucide migration map (FAC 360 standardization P0). */
const CX_ICONS: Record<string, React.ReactNode> = {
  '📋': <ClipboardList size={22} />, '📊': <Gauge size={22} />, '✅': <CheckCircle size={22} />,
  '💬': <Inbox size={22} />, '📈': <TrendingUp size={22} />, '📝': <FileText size={22} />,
  '📚': <Building2 size={22} />, '❓': <FileText size={22} />, '📑': <FileText size={22} />,
  '⚡': <AlertCircle size={22} />, '📱': <LayoutDashboard size={22} />, '🔢': <Inbox size={22} />,
  '⭐': <Award size={22} />,
};

function StatCard({ label, value, color, icon, sub, onClick }: {
  label: string; value: string | number; color: string; icon?: string; sub?: string; onClick?: () => void;
}) {
  const c = color;
  return (
    <DashboardMetric onClick={onClick} style={{ flex: '1 1 180px', background: 'var(--card)', borderRadius: 14, padding: '18px 20px', borderTop: `3px solid ${c}`, boxShadow: 'var(--shadow-sm)', cursor: onClick ? 'pointer' : 'default', transition: 'transform .15s' }}
      onMouseEnter={e => { if (onClick) (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)'; }}
      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = ''; }}>
      <div style={{ color: c, display: 'flex' }}>{typeof icon === 'string' ? (CX_ICONS[icon] ?? null) : null}</div>
      <div data-metric-value style={{ fontSize: 28, fontWeight: 800, color: c, margin: '4px 0' }}>{value}</div>
      <div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)', fontWeight: 600 }}>{label}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 2 }}>{sub}</div>}
    </DashboardMetric>
  );
}

function Badge({ color, children }: { color: string; children: React.ReactNode }) {
  return <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700, background: color + '18', color, border: `1px solid ${color}30` }}>{children}</span>;
}

function StatusBadge({ status }: { status: SurveyStatus }) {
  return <SharedBadge status={status} />;
}

function Btn({ onClick, color, children, small, disabled, style: ex }: {
  onClick?: () => void; color: string; children: React.ReactNode; small?: boolean; disabled?: boolean; style?: React.CSSProperties;
}) {
  return <button onClick={onClick} disabled={disabled} style={{ background: disabled ? '#9998' : color, color: '#fff', border: 'none', borderRadius: 10, padding: small ? '6px 14px' : '10px 22px', fontSize: small ? 12 : 14, fontWeight: 700, cursor: disabled ? 'not-allowed' : 'pointer', transition: 'opacity .15s', ...ex }}>{children}</button>;
}

function Input({ label, value, onChange, placeholder, required, type, style: ex }: {
  label?: string; value: string; onChange: (v: string) => void; placeholder?: string; required?: boolean; type?: string; style?: React.CSSProperties;
}) {
  return (
    <div style={{ flex: '1 1 220px', ...ex }}>
      {label && <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', marginBottom: 4 }}>{label}{required && ' *'}</label>}
      <input type={type || 'text'} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} required={required}
        style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--bg)', fontSize: 14, color: 'var(--text-main)', outline: 'none', boxSizing: 'border-box' }} />
    </div>
  );
}

function TextArea({ label, value, onChange, placeholder, rows }: {
  label?: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number;
}) {
  return (
    <div style={{ flex: '1 1 100%' }}>
      {label && <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', marginBottom: 4 }}>{label}</label>}
      <textarea value={value} placeholder={placeholder} rows={rows || 3} onChange={e => onChange(e.target.value)}
        style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--bg)', fontSize: 14, color: 'var(--text-main)', outline: 'none', resize: 'vertical', boxSizing: 'border-box' }} />
    </div>
  );
}

function Select({ label, value, onChange, options, style: ex }: {
  label?: string; value: string; onChange: (v: string) => void; options: { label: string; value: string }[]; style?: React.CSSProperties;
}) {
  return (
    <div style={{ flex: '1 1 200px', ...ex }}>
      {label && <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', marginBottom: 4 }}>{label}</label>}
      <select value={value} onChange={e => onChange(e.target.value)}
        style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--bg)', fontSize: 14, color: 'var(--text-main)', outline: 'none', boxSizing: 'border-box' }}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
      <div onClick={() => onChange(!checked)} style={{ width: 40, height: 22, borderRadius: 10, position: 'relative', background: checked ? 'var(--accent, #005172)' : '#ccc', transition: 'background .2s' }}>
        <div style={{ width: 18, height: 18, borderRadius: '50%', background: '#fff', position: 'absolute', top: 2, left: checked ? 20 : 2, transition: 'left .2s', boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
      </div>
      {label}
    </label>
  );
}

function SectionCard({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <DashboardPanel style={{ background: 'var(--card)', borderRadius: 14, padding: 22, boxShadow: 'var(--shadow-sm)', marginBottom: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--text-main)' }}>{title}</h3>
        {actions}
      </div>
      {children}
    </DashboardPanel>
  );
}

function NPSCell({ responses, surveyId }: { responses: SurveyResponse[]; surveyId: string }) {
  const npsR = responses.filter(r => r.surveyId === surveyId && r.answers.some(a => a.questionType === 'nps'));
  if (npsR.length === 0) return <span style={{ color: 'var(--text-sub)' }}>—</span>;
  const p = npsR.filter(r => { const n = r.answers.find(a => a.questionType === 'nps'); return n && Number(n.value) >= 9; }).length;
  const d = npsR.filter(r => { const n = r.answers.find(a => a.questionType === 'nps'); return n && Number(n.value) <= 6; }).length;
  const score = Math.round(((p - d) / npsR.length) * 100);
  return <span style={{ fontWeight: 800, color: score >= 50 ? '#1F6E43' : score >= 0 ? '#DA7C44' : '#B44237' }}>{score}</span>;
}

function QuestionPreview({ q, showNum }: { q: SurveyQuestion; showNum: boolean }) {
  const idx = 0;
  return (
    <div style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>
        {showNum && <span style={{ color: 'var(--text-sub)' }}>{idx + 1}. </span>}
        {q.text || 'Untitled question'}{q.required && <span style={{ color: 'var(--fac-danger)' }}> *</span>}
      </div>
      {q.description && <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 6 }}>{q.description}</div>}
      {['short_text', 'email', 'phone', 'number'].includes(q.type) && <input disabled placeholder={q.placeholder || 'Type here...'} style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12 }} />}
      {q.type === 'long_text' && <textarea disabled placeholder={q.placeholder || 'Type here...'} rows={2} style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12 }} />}
      {(q.type === 'single_choice' || q.type === 'dropdown') && q.options.map((o, j) => <label key={j} style={{ display: 'flex', gap: 6, padding: '3px 0', fontSize: 12 }}><input type="radio" disabled /> {o}</label>)}
      {q.type === 'multiple_choice' && q.options.map((o, j) => <label key={j} style={{ display: 'flex', gap: 6, padding: '3px 0', fontSize: 12 }}><input type="checkbox" disabled /> {o}</label>)}
      {SCALED_TYPES.includes(q.type) && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>{Array.from({ length: (q.maxRating || 5) - (q.minRating || 0) + 1 }, (_, n) => (q.minRating || 0) + n).map(n => <div key={n} style={{ width: 32, height: 32, borderRadius: 6, border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: 'var(--text-sub)' }}>{n}</div>)}</div>}
      {q.type === 'yes_no' && <div style={{ display: 'flex', gap: 10, marginTop: 4 }}><span style={{ padding: '6px 16px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12 }}>Yes</span><span style={{ padding: '6px 16px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12 }}>No</span></div>}
      {q.type === 'emoji' && <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>{q.emojiOptions.map((em, j) => <span key={j} style={{ fontSize: 24 }}>{em}</span>)}</div>}
      {q.type === 'likert' && q.likertScale.map((pt, i) => <div key={i} style={{ padding: '4px 0', fontSize: 12 }}>{i + 1}. {pt}</div>)}
    </div>
  );
}

/* ─── Condition Row ─── */
function ConditionRow({ cond, onChange, onRemove, questions }: {
  cond: any; onChange: (c: any) => void; onRemove: () => void; questions: SurveyQuestion[];
}) {
  const ops = [
    { value: 'equals', label: 'Equals' }, { value: 'not_equals', label: 'Not equals' },
    { value: 'greater_than', label: 'Greater than' }, { value: 'less_than', label: 'Less than' },
    { value: 'contains', label: 'Contains' }, { value: 'not_contains', label: 'Not contains' },
  ];
  const acts = [
    { value: 'show', label: 'Show' }, { value: 'hide', label: 'Hide' },
    { value: 'skip_to', label: 'Skip to' }, { value: 'go_to_section', label: 'Go to section' },
    { value: 'end_survey', label: 'End survey' },
  ];
  const sel: React.CSSProperties = { padding: '5px 8px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12, background: 'var(--card)' };
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6, padding: '8px 10px', background: 'var(--bg)', borderRadius: 10 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)' }}>IF</span>
      <select value={cond.sourceQuestionId} onChange={e => onChange({ ...cond, sourceQuestionId: e.target.value })} style={sel}>
        <option value="">Select question...</option>
        {questions.filter(q => !STRUCTURAL_TYPES.includes(q.type)).map(q => <option key={q.id} value={q.id}>{q.text || q.type}</option>)}
      </select>
      <select value={cond.operator} onChange={e => onChange({ ...cond, operator: e.target.value })} style={sel}>
        {ops.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <input value={cond.value} onChange={e => onChange({ ...cond, value: e.target.value })} placeholder="Value" style={{ ...sel, width: 90 }} />
      <span style={{ fontSize: 12, fontWeight: 700 }}>THEN</span>
      <select value={cond.action} onChange={e => onChange({ ...cond, action: e.target.value })} style={sel}>
        {acts.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
      </select>
      {cond.action !== 'end_survey' && (
        <select value={cond.targetId} onChange={e => onChange({ ...cond, targetId: e.target.value })} style={sel}>
          <option value="">Target...</option>
          {questions.filter(q => q.id !== cond.sourceQuestionId).map(q => <option key={q.id} value={q.id}>{q.text || q.type}</option>)}
        </select>
      )}
      <button onClick={onRemove} style={{ background: 'var(--fac-danger)', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 8px', cursor: 'pointer', fontSize: 12 }}>✕</button>
    </div>
  );
}

/* ─── Question Editor ─── */
function QuestionEditor({ q, onChange, onClose, allQuestions }: {
  q: SurveyQuestion; onChange: (q: SurveyQuestion) => void; onClose: () => void; allQuestions: SurveyQuestion[];
}) {
  const [tab, setTab] = useState<'general' | 'options' | 'validation' | 'logic' | 'preview'>('general');
  const update = (patch: Partial<SurveyQuestion>) => onChange({ ...q, ...patch });
  const pill = (t: typeof tab, label: string) => (
    <button key={t} onClick={() => setTab(t)} style={{ padding: '6px 14px', borderRadius: 10, border: 'none', fontSize: 12, fontWeight: 700, background: tab === t ? '#005172' : 'var(--bg)', color: tab === t ? '#fff' : 'var(--text-main)', cursor: 'pointer' }}>{label}</button>
  );

  return (
    <div style={{ background: 'var(--card)', borderRadius: 14, padding: 24, border: '2px solid var(--fac-primary)', boxShadow: 'var(--shadow-md)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 24 }}>{QUESTION_TYPE_ICONS[q.type]}</span>
          <div><h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Edit Question</h3><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{QUESTION_TYPE_LABELS[q.type]}</div></div>
        </div>
        <button onClick={onClose} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 10, padding: '6px 14px', cursor: 'pointer', fontWeight: 700, fontSize: 14 }}>Done</button>
      </div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 16, borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
        {pill('general', 'General')}{pill('options', 'Options')}{pill('validation', 'Validation')}{pill('logic', 'Logic')}{pill('preview', 'Preview')}
      </div>

      {tab === 'general' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Input label="Text (EN)" value={q.text} onChange={v => update({ text: v })} placeholder="Enter question..." style={{ flex: '1 1 300px' }} />
            <Input label="Text (AR)" value={q.textAr} onChange={v => update({ textAr: v })} placeholder="أدخل السؤال..." style={{ flex: '1 1 300px' }} />
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Input label="Desc (EN)" value={q.description} onChange={v => update({ description: v })} style={{ flex: '1 1 300px' }} />
            <Input label="Desc (AR)" value={q.descriptionAr} onChange={v => update({ descriptionAr: v })} style={{ flex: '1 1 300px' }} />
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <Toggle checked={q.required} onChange={v => update({ required: v })} label="Required" />
            <Toggle checked={q.allowOther} onChange={v => update({ allowOther: v })} label="Allow 'Other'" />
            <Toggle checked={q.randomizeOptions} onChange={v => update({ randomizeOptions: v })} label="Randomize" />
            <Input label="Code" value={q.code} onChange={v => update({ code: v })} style={{ width: 100, flex: 'none' }} />
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Input label="Placeholder (EN)" value={q.placeholder} onChange={v => update({ placeholder: v })} style={{ flex: '1 1 200px' }} />
            <Input label="Placeholder (AR)" value={q.placeholderAr} onChange={v => update({ placeholderAr: v })} style={{ flex: '1 1 200px' }} />
          </div>
          {SCALED_TYPES.includes(q.type) && (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Input label="Min" value={String(q.minRating)} onChange={v => update({ minRating: Number(v) || 0 })} type="number" style={{ width: 80, flex: 'none' }} />
              <Input label="Max" value={String(q.maxRating)} onChange={v => update({ maxRating: Number(v) || 5 })} type="number" style={{ width: 80, flex: 'none' }} />
            </div>
          )}
          {q.type === 'emoji' && (
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: 'var(--text-sub)' }}>Emoji Options</div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                {q.emojiOptions.map((em, i) => (
                  <div key={i} style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 28 }}>{em}</div>
                    <input value={q.emojiLabels[i] || ''} onChange={e => { const l = [...q.emojiLabels]; l[i] = e.target.value; update({ emojiLabels: l }); }} style={{ width: 70, padding: '3px 6px', fontSize: 12, borderRadius: 6, border: '1px solid var(--border)', textAlign: 'center' }} placeholder="Label" />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'options' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {['single_choice', 'multiple_choice', 'dropdown', 'ranking'].includes(q.type) && (
            <>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Options (EN)</div>
                {q.options.map((opt, i) => (
                  <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center' }}>
                    <span style={{ fontSize: 12, color: 'var(--text-sub)', width: 20 }}>{i + 1}.</span>
                    <input value={opt} onChange={e => { const o = [...q.options]; o[i] = e.target.value; update({ options: o }); }} style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 14 }} />
                    <button onClick={() => update({ options: q.options.filter((_, j) => j !== i), optionsAr: q.optionsAr.filter((_, j) => j !== i) })} style={{ background: 'var(--fac-danger)', color: '#fff', border: 'none', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', fontSize: 12 }}>✕</button>
                  </div>
                ))}
                <button onClick={() => update({ options: [...q.options, `Option ${q.options.length + 1}`], optionsAr: [...q.optionsAr, ''] })} style={{ background: '#00517220', color: 'var(--fac-primary)', border: '1px dashed var(--fac-primary)', borderRadius: 10, padding: '8px 16px', cursor: 'pointer', fontSize: 12, fontWeight: 700, marginTop: 4 }}>+ Add Option</button>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Options (AR)</div>
                {q.optionsAr.map((opt, i) => (
                  <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center' }}>
                    <span style={{ fontSize: 12, color: 'var(--text-sub)', width: 20 }}>{i + 1}.</span>
                    <input value={opt} dir="rtl" onChange={e => { const o = [...q.optionsAr]; o[i] = e.target.value; update({ optionsAr: o }); }} style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 14 }} />
                  </div>
                ))}
              </div>
            </>
          )}
          {q.type === 'likert' && (
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Likert Scale Points</div>
              {q.likertScale.map((pt, i) => (
                <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-sub)', width: 20 }}>{i + 1}.</span>
                  <input value={pt} onChange={e => { const s = [...q.likertScale]; s[i] = e.target.value; update({ likertScale: s }); }} style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 14 }} />
                  <input value={q.likertScaleAr[i] || ''} dir="rtl" onChange={e => { const s = [...q.likertScaleAr]; s[i] = e.target.value; update({ likertScaleAr: s }); }} style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 14 }} />
                </div>
              ))}
              <button onClick={() => update({ likertScale: [...q.likertScale, 'New point'], likertScaleAr: [...q.likertScaleAr, ''] })} style={{ background: '#00517220', color: 'var(--fac-primary)', border: '1px dashed var(--fac-primary)', borderRadius: 10, padding: '8px 16px', cursor: 'pointer', fontSize: 12, fontWeight: 700, marginTop: 4 }}>+ Add Point</button>
            </div>
          )}
          {q.type === 'matrix' && (
            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 300px' }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Rows</div>
                {q.matrixRows.map((r, i) => (
                  <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                    <input value={r} onChange={e => { const rr = [...q.matrixRows]; rr[i] = e.target.value; update({ matrixRows: rr }); }} style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 14 }} />
                    <button onClick={() => update({ matrixRows: q.matrixRows.filter((_, j) => j !== i) })} style={{ background: 'var(--fac-danger)', color: '#fff', border: 'none', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', fontSize: 12 }}>✕</button>
                  </div>
                ))}
                <button onClick={() => update({ matrixRows: [...q.matrixRows, `Row ${q.matrixRows.length + 1}`] })} style={{ background: '#00517220', color: 'var(--fac-primary)', border: '1px dashed var(--fac-primary)', borderRadius: 10, padding: '6px 12px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>+ Row</button>
              </div>
              <div style={{ flex: '1 1 300px' }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Columns</div>
                {q.matrixCols.map((c, i) => (
                  <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                    <input value={c} onChange={e => { const cc = [...q.matrixCols]; cc[i] = e.target.value; update({ matrixCols: cc }); }} style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 14 }} />
                    <button onClick={() => update({ matrixCols: q.matrixCols.filter((_, j) => j !== i) })} style={{ background: 'var(--fac-danger)', color: '#fff', border: 'none', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', fontSize: 12 }}>✕</button>
                  </div>
                ))}
                <button onClick={() => update({ matrixCols: [...q.matrixCols, `Col ${q.matrixCols.length + 1}`] })} style={{ background: '#00517220', color: 'var(--fac-primary)', border: '1px dashed var(--fac-primary)', borderRadius: 10, padding: '6px 12px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>+ Column</button>
              </div>
            </div>
          )}
          {!OPTION_TYPES.includes(q.type) && q.type !== 'likert' && q.type !== 'matrix' && (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-sub)', fontSize: 14 }}>This question type does not have configurable options.</div>
          )}
        </div>
      )}

      {tab === 'validation' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Input label="Min Characters" value={String(q.minChars)} onChange={v => update({ minChars: Number(v) || 0 })} type="number" style={{ width: 120, flex: 'none' }} />
            <Input label="Max Characters" value={String(q.maxChars)} onChange={v => update({ maxChars: Number(v) || 0 })} type="number" style={{ width: 120, flex: 'none' }} />
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Input label="Min Value" value={String(q.minValue)} onChange={v => update({ minValue: Number(v) || 0 })} type="number" style={{ width: 120, flex: 'none' }} />
            <Input label="Max Value" value={String(q.maxValue)} onChange={v => update({ maxValue: Number(v) || 0 })} type="number" style={{ width: 120, flex: 'none' }} />
          </div>
          {['multiple_choice', 'ranking'].includes(q.type) && (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Input label="Min Selections" value={String(q.minSelections)} onChange={v => update({ minSelections: Number(v) || 0 })} type="number" style={{ width: 120, flex: 'none' }} />
              <Input label="Max Selections" value={String(q.maxSelections)} onChange={v => update({ maxSelections: Number(v) || 0 })} type="number" style={{ width: 120, flex: 'none' }} />
            </div>
          )}
          <Input label="Validation Regex" value={q.validationRegex} onChange={v => update({ validationRegex: v })} placeholder="e.g. ^[A-Za-z]+$" />
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Input label="Message (EN)" value={q.validationMessage} onChange={v => update({ validationMessage: v })} style={{ flex: '1 1 300px' }} />
            <Input label="Message (AR)" value={q.validationMessageAr} onChange={v => update({ validationMessageAr: v })} style={{ flex: '1 1 300px' }} />
          </div>
        </div>
      )}

      {tab === 'logic' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)' }}>Add conditional logic rules. When the condition is met, the specified action will be triggered.</div>
          {q.conditions.map((cond, i) => (
            <ConditionRow key={cond.id} cond={cond} questions={allQuestions}
              onChange={c => { const cc = [...q.conditions]; cc[i] = c; update({ conditions: cc }); }}
              onRemove={() => update({ conditions: q.conditions.filter((_, j) => j !== i) })} />
          ))}
          <button onClick={() => update({ conditions: [...q.conditions, { id: uid(), sourceQuestionId: '', operator: 'equals' as ConditionOperator, value: '', action: 'show' as any, targetId: '' }] })}
            style={{ background: '#00517220', color: 'var(--fac-primary)', border: '1px dashed var(--fac-primary)', borderRadius: 10, padding: '10px 16px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>+ Add Logic Rule</button>
        </div>
      )}

      {tab === 'preview' && (
        <div style={{ padding: 20, background: 'var(--bg)', borderRadius: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', marginBottom: 12 }}>Question Preview</div>
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{q.text || 'Untitled question'}{q.required && <span style={{ color: 'var(--fac-danger)' }}> *</span>}</div>
          {q.description && <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 10 }}>{q.description}</div>}
          {['short_text', 'email', 'phone', 'number'].includes(q.type) && <input disabled placeholder={q.placeholder || 'Short answer...'} style={{ width: '100%', padding: '10px', borderRadius: 10, border: '1px solid var(--border)', fontSize: 14 }} />}
          {q.type === 'long_text' && <textarea disabled placeholder={q.placeholder || 'Long answer...'} rows={3} style={{ width: '100%', padding: '10px', borderRadius: 10, border: '1px solid var(--border)', fontSize: 14 }} />}
          {(q.type === 'single_choice' || q.type === 'dropdown') && q.options.map((o, i) => <label key={i} style={{ display: 'flex', gap: 8, padding: '6px 0', fontSize: 14, alignItems: 'center' }}><input type="radio" disabled name={`p-${q.id}`} /> {o}</label>)}
          {q.type === 'multiple_choice' && q.options.map((o, i) => <label key={i} style={{ display: 'flex', gap: 8, padding: '6px 0', fontSize: 14, alignItems: 'center' }}><input type="checkbox" disabled /> {o}</label>)}
          {SCALED_TYPES.includes(q.type) && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>{Array.from({ length: (q.maxRating || 5) - (q.minRating || 0) + 1 }, (_, i) => (q.minRating || 0) + i).map(n => <div key={n} style={{ width: 36, height: 36, borderRadius: 10, border: '1.5px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, color: 'var(--text-sub)' }}>{n}</div>)}</div>}
          {q.type === 'yes_no' && <div style={{ display: 'flex', gap: 12 }}><span style={{ padding: '8px 20px', borderRadius: 10, border: '1.5px solid var(--border)', fontSize: 14 }}>Yes</span><span style={{ padding: '8px 20px', borderRadius: 10, border: '1.5px solid var(--border)', fontSize: 14 }}>No</span></div>}
          {q.type === 'emoji' && <div style={{ display: 'flex', gap: 12 }}>{q.emojiOptions.map((em, i) => <span key={i} style={{ fontSize: 28, cursor: 'default' }}>{em}</span>)}</div>}
          {q.type === 'likert' && q.likertScale.map((pt, i) => <div key={i} style={{ padding: '6px 0', fontSize: 14 }}>{i + 1}. {pt}</div>)}
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════════════════════ */

export default function SurveyBuilder() {
  const { currentUser, addNotification, addAuditLog } = useERP();
  const [tab, setTab] = useState<Tab>('dashboard');
  const [surveys, setSurveys] = useState<Survey[]>(() => loadData<Survey[]>(LS_SURVEYS, INITIAL_SURVEYS).map(s => normalizeSurvey(s)));
  const [responses, setResponses] = useState<SurveyResponse[]>(() => loadData<SurveyResponse[]>(LS_RESPONSES, INITIAL_RESPONSES));
  const [library, setLibrary] = useState<QuestionLibraryItem[]>(() => loadData<QuestionLibraryItem[]>(LS_LIBRARY, INITIAL_LIBRARY));
  const [templates, setTemplates] = useState<SurveyTemplate[]>(() => loadData<SurveyTemplate[]>(LS_TEMPLATES, INITIAL_TEMPLATES).map(t => normalizeTemplate(t)));
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(() => loadData<AuditEntry[]>(LS_AUDIT, []));
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SurveyStatus | 'All'>('All');
  const [catFilter, setCatFilter] = useState<string>('All');
  const [qrModal, setQrModal] = useState<string | null>(null);
  const [qrImage, setQrImage] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editingSurvey, setEditingSurvey] = useState<Survey | null>(null);
  const [editStep, setEditStep] = useState(0);
  const [editingQ, setEditingQ] = useState<SurveyQuestion | null>(null);
  const [showQTypeMenu, setShowQTypeMenu] = useState(false);
  const [newSection, setNewSection] = useState('');
  const [viewResponseId, setViewResponseId] = useState<string | null>(null);
  const [editingLib, setEditingLib] = useState<QuestionLibraryItem | null>(null);
  const [editingTpl, setEditingTpl] = useState<SurveyTemplate | null>(null);

  useEffect(() => { saveData(LS_SURVEYS, surveys); }, [surveys]);
  useEffect(() => { saveData(LS_RESPONSES, responses); }, [responses]);
  useEffect(() => { saveData(LS_LIBRARY, library); }, [library]);
  useEffect(() => { saveData(LS_TEMPLATES, templates); }, [templates]);
  useEffect(() => { saveData(LS_AUDIT, auditLog); }, [auditLog]);

  const uname = currentUser?.username || 'Admin';
  const dept = currentUser?.dept || 'Destinations';

  const audit = useCallback((action: string, surveyId: string, details: string) => {
    setAuditLog(prev => [...prev, { id: uid(), surveyId, user: uname, action, date: new Date().toISOString(), details }]);
    addAuditLog({ user: uname, action: `Survey: ${action}`, module: 'Survey & Feedback', ip: '' });
  }, [uname, addAuditLog]);

  const notify = useCallback((message: string) => {
    addNotification({ message, user: uname, read: false, date: new Date().toISOString(), type: 'survey', requestId: '' });
  }, [uname, addNotification]);

  const filtered = useMemo(() => {
    return surveys.filter(s => {
      if (statusFilter !== 'All' && s.status !== statusFilter) return false;
      if (catFilter !== 'All' && s.category !== catFilter) return false;
      if (search) { const q = search.toLowerCase(); return s.name.toLowerCase().includes(q) || s.nameAr.includes(q) || s.department.toLowerCase().includes(q); }
      return true;
    });
  }, [surveys, statusFilter, catFilter, search]);
  /* The register downloads exactly the rows passing the bar's search and filters. */
  useFinanceReport(() => financeReport('Surveys', filtered, [
    ['Survey', 'name'], ['Department', 'department'], ['Category', 'category'], ['Type', 'surveyType'],
    ['Status', 'status'], ['Questions', s => s.questions.length], ['Responses', 'responseCount'],
    ['Average score', s => s.averageScore || '—'], ['Created', s => (s.createdAt || '').slice(0, 10)],
  ]), tab === 'all');

  const deptStats = useMemo(() => sampleDeparmentStats(), []);

const showQR = useCallback(async (survey: Survey) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/survey/${survey.slug || survey.id}`;
    setQrModal(url);
    const img = await generateQRDataURL(url, 260);
    setQrImage(img);
  }, []);

  const createNew = useCallback(() => {
    setEditingSurvey(makeSurvey({ createdBy: uname, department: dept }));
    setEditStep(0); setEditingQ(null); setTab('create');
  }, [uname, dept]);

  const startEdit = useCallback((s: Survey) => {
    setEditingSurvey({ ...s }); setEditStep(0); setEditingQ(null); setTab('create');
  }, []);

  const duplicateSurvey = useCallback((s: Survey) => {
    const dup = { ...s, id: uid(), slug: 'survey-' + Math.random().toString(36).slice(2, 8), name: s.name + ' (Copy)', nameAr: s.nameAr + ' (نسخة)', status: 'Draft' as SurveyStatus, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), responseCount: 0, averageScore: 0, completionRate: 0, version: 1, responseSeq: 0, archivedAt: '', questions: s.questions.map(q => ({ ...q, id: uid(), conditions: q.conditions.map(c => ({ ...c, id: uid() })) })), sections: s.sections.map(sec => ({ ...sec, id: uid() })) };
    setSurveys(prev => [...prev, dup]);
    audit('Duplicate', s.id, `Duplicated "${s.name}"`);
    notify(`Survey duplicated: ${dup.name}`);
  }, [audit, notify]);

  const archiveSurvey = useCallback((id: string) => {
    setSurveys(prev => prev.map(s => s.id === id ? { ...s, status: 'Archived' as SurveyStatus, archivedAt: new Date().toISOString() } : s));
    audit('Archive', id, 'Survey archived');
  }, [audit]);

  const changeStatus = useCallback((id: string, status: SurveyStatus) => {
    setSurveys(prev => prev.map(s => s.id === id ? { ...s, status, updatedAt: new Date().toISOString() } : s));
    audit('Status Change', id, `Status changed to ${status}`);
    notify(`Survey status updated to ${status}`);
  }, [audit, notify]);

const deleteSurvey = useCallback((id: string) => {
    if (!confirm('Delete this survey?')) return;
    setSurveys(prev => prev.filter(s => s.id !== id));
    audit('Delete', id, 'Survey deleted');
  }, [audit]);

  const deleteAllSurveys = useCallback(() => {
    if (!confirm('Delete ALL surveys and responses? This cannot be undone.')) return;
    setSurveys([]);
    setResponses([]);
    audit('Delete All', '', 'All surveys and responses deleted');
    notify('All surveys deleted');
  }, [audit, notify]);

  const saveSurvey = useCallback(() => {
    if (!editingSurvey) return;
    const now = new Date().toISOString();
    setSurveys(prev => {
      const idx = prev.findIndex(s => s.id === editingSurvey.id);
      if (idx >= 0) { const updated = [...prev]; updated[idx] = { ...editingSurvey, updatedAt: now }; return updated; }
      return [...prev, { ...editingSurvey, createdAt: now, updatedAt: now }];
    });
    audit(editingSurvey.createdAt ? 'Update' : 'Create', editingSurvey.id, editingSurvey.name || 'Untitled');
    notify(editingSurvey.createdAt ? 'Survey updated' : 'Survey created');
    setEditingSurvey(null); setTab('all');
  }, [editingSurvey, audit, notify]);

  const addQuestion = useCallback((type: QuestionType) => {
    if (!editingSurvey) return;
    const q = defaultQuestion(type, editingSurvey.questions.length + 1);
    setEditingSurvey({ ...editingSurvey, questions: [...editingSurvey.questions, q] });
    setEditingQ(q); setShowQTypeMenu(false);
  }, [editingSurvey]);

  const updateQuestion = useCallback((updated: SurveyQuestion) => {
    if (!editingSurvey) return;
    setEditingSurvey({ ...editingSurvey, questions: editingSurvey.questions.map(q => q.id === updated.id ? updated : q) });
    setEditingQ(updated);
  }, [editingSurvey]);

  const deleteQuestion = useCallback((id: string) => {
    if (!editingSurvey) return;
    setEditingSurvey({ ...editingSurvey, questions: editingSurvey.questions.filter(q => q.id !== id) });
    if (editingQ?.id === id) setEditingQ(null);
  }, [editingSurvey, editingQ]);

  const moveQuestion = useCallback((from: number, to: number) => {
    if (!editingSurvey) return;
    const qs = [...editingSurvey.questions];
    const [item] = qs.splice(from, 1);
    qs.splice(to, 0, item);
    setEditingSurvey({ ...editingSurvey, questions: qs.map((q, i) => ({ ...q, order: i + 1 })) });
  }, [editingSurvey]);

  const addSection = useCallback(() => {
    if (!editingSurvey || !newSection.trim()) return;
    const sec: SurveySection = { id: uid(), title: newSection.trim(), titleAr: '', description: '', descriptionAr: '', order: editingSurvey.sections.length + 1 };
    setEditingSurvey({ ...editingSurvey, sections: [...editingSurvey.sections, sec] });
    setNewSection('');
  }, [editingSurvey, newSection]);

  const deleteSection = useCallback((id: string) => {
    if (!editingSurvey) return;
    setEditingSurvey({ ...editingSurvey, sections: editingSurvey.sections.filter(s => s.id !== id), questions: editingSurvey.questions.map(q => q.sectionId === id ? { ...q, sectionId: '' } : q) });
  }, [editingSurvey]);

  const exportCSV = useCallback((list: SurveyResponse[], name: string) => {
    if (!list.length) return;
    const headers = ['Response #', 'Survey', 'Customer', 'Nationality', 'Channel', 'Language', 'Date', 'Score %', 'Sentiment', 'Status'];
    const rows = list.map(r => [r.responseNo, r.surveyName, r.customerName, r.nationality, r.channel, r.language, r.submittedAt.slice(0, 10), r.percentageScore, r.sentiment, r.status]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.csv`; a.click();
  }, []);

  const exportJSON = useCallback((list: SurveyResponse[], name: string) => {
    const blob = new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.json`; a.click();
  }, []);

  const nextStep = useCallback(() => setEditStep(s => Math.min(WIZARD_STEPS.length - 1, s + 1)), []);
  const prevStep = useCallback(() => setEditStep(s => Math.max(0, s - 1)), []);

  const updateLibrary = useCallback((patch: Partial<QuestionLibraryItem>) => {
    if (!editingLib) return;
    const updated = { ...editingLib, ...patch };
    setEditingLib(updated);
    setLibrary(prev => prev.map(l => l.id === updated.id ? updated : l));
    notify('Question library item updated');
  }, [editingLib, notify]);

  const updateTemplate = useCallback((patch: Partial<SurveyTemplate>) => {
    if (!editingTpl) return;
    const updated = { ...editingTpl, ...patch };
    setEditingTpl(updated);
    setTemplates(prev => prev.map(t => t.id === updated.id ? updated : t));
    notify('Template updated');
  }, [editingTpl, notify]);

  const toggleFlag = useCallback((id: string) => {
    setResponses(prev => prev.map(r => r.id === id ? { ...r, flagged: !r.flagged } : r));
    notify('Response flag toggled');
  }, [notify]);

  const deleteResponse = useCallback((id: string) => {
    if (!confirm('Delete this response?')) return;
    setResponses(prev => prev.filter(r => r.id !== id));
    notify('Response deleted');
  }, [notify]);

  const detail = detailId ? surveys.find(s => s.id === detailId) : null;
  const detailResponses = detail ? responses.filter(r => r.surveyId === detail.id) : [];

  const navigateTab = useCallback((t: Tab) => { setTab(t); setDetailId(null); setEditingSurvey(null); setEditingQ(null); }, []);

  /* Dashboard shell needs-attention items: flagged/detractor feedback and drafts. */
  const cxFlagged = responses.filter(r => r.flagged);
  const cxDetractors = responses.filter(r => r.answers.some(a => a.questionType === 'nps' && a.value !== '' && Number.isFinite(Number(a.value)) && Number(a.value) <= 6));
  const cxDrafts = surveys.filter(s => s.status === 'Draft');
  const openResponse = (id: string) => { setViewResponseId(id); setTab('responses'); setDetailId(null); };

  const cxPending: PendingItem[] = [
    ...cxFlagged.slice(0, 2).map(r => ({
      id: `flag-${r.id}`,
      title: `Flagged response — ${r.customerName}`,
      refNo: String(r.responseNo),
      owner: r.surveyName,
      submitted: r.submittedAt.slice(0, 10),
      priority: 'High',
      status: 'Flagged',
      onClick: () => openResponse(r.id),
    })),
    ...cxDetractors.slice(0, 2).map(r => ({
      id: `nps-${r.id}`,
      title: `Low NPS — ${r.customerName}`,
      refNo: String(r.responseNo),
      owner: r.surveyName,
      submitted: r.submittedAt.slice(0, 10),
      priority: 'Critical',
      status: 'Detractor',
      onClick: () => openResponse(r.id),
    })),
    ...cxDrafts.slice(0, 1).map(s => ({
      id: `draft-${s.id}`,
      title: `${s.name} — not published`,
      refNo: s.category,
      owner: s.department,
      submitted: s.createdAt.slice(0, 10),
      status: s.status,
      onClick: () => startEdit(s),
    })),
  ].slice(0, 5);

  const cxActions: DashboardAction[] = [
    { label: 'New survey', icon: '＋', tone: 'teal', primary: true, onClick: createNew },
    { label: 'All surveys', icon: '≡', tone: 'ghost', onClick: () => navigateTab('all') },
    { label: 'Responses', icon: '💬', tone: 'teal', onClick: () => navigateTab('responses') },
    { label: 'Analytics', icon: '📈', tone: 'green', onClick: () => navigateTab('analytics') },
    { label: 'Templates', icon: '▤', tone: 'orange', onClick: () => navigateTab('templates') },
    { label: 'Question library', icon: '◈', tone: 'ghost', onClick: () => navigateTab('library') },
  ];

  const navTab: Tab =
    tab === 'templates' ? 'all'
    : tab === 'reports' || tab === 'departments' ? 'analytics'
    : tab;
  const groupTabs: { id: Tab; label: string }[] =
    navTab === 'all' ? [{ id: 'all', label: 'All Surveys' }, { id: 'templates', label: 'Templates' }]
    : navTab === 'analytics' ? [{ id: 'analytics', label: 'Analytics' }, { id: 'reports', label: 'PDF Reports' }, { id: 'departments', label: 'By Department' }]
    : [];

  return (
    <div>
      <ModuleHeader moduleId="client-experience" />
      {/* One action line: the section nav, then search plus that tab's commands. */}
      <PageActionBar>
        <ModuleTabs
          inline
          active={tab}
          onChange={(id) => { if (id === 'create') createNew(); else navigateTab(id as Tab); }}
          ariaLabel="Customer experience sections"
          tabs={[
            { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={14} /> },
            { id: 'all', label: 'All Surveys', icon: <ClipboardList size={14} /> },
            { id: 'create', label: 'Create Survey', icon: <Plus size={14} /> },
            { id: 'templates', label: 'Templates', icon: <ClipboardList size={14} /> },
            { id: 'library', label: 'Question Library', icon: <Inbox size={14} /> },
            { id: 'responses', label: 'Responses', icon: <CheckCircle size={14} /> },
            { id: 'analytics', label: 'Analytics', icon: <TrendingUp size={14} /> },
            { id: 'reports', label: 'PDF Reports', icon: <ClipboardList size={14} /> },
            { id: 'departments', label: 'By Department', icon: <LayoutDashboard size={14} /> },
          ]}
        />
        <ActionSearch value={search} onChange={setSearch} placeholder="Search surveys…" />
        {tab === 'all' && <>
          <Select value={statusFilter} onChange={v => setStatusFilter(v as SurveyStatus | 'All')} options={[{ label: 'All Statuses', value: 'All' }, ...Object.keys(SURVEY_STATUS_COLORS).map(s => ({ label: s, value: s }))]} style={{ width: 160, flex: 'none' }} />
          <Select value={catFilter} onChange={v => setCatFilter(v)} options={[{ label: 'All Categories', value: 'All' }, ...SURVEY_CATEGORIES.map(c => ({ label: c, value: c }))]} style={{ width: 200, flex: 'none' }} />
          <button className="btn-danger btn-sm" onClick={deleteAllSurveys}>Delete All</button>
          <button className="btn-primary btn-sm" onClick={createNew}>+ New Survey</button>
        </>}
      </PageActionBar>

      

      {/* ═══ DASHBOARD ═══ */}
      {tab === 'dashboard' && (
        <DashboardSurface><div>
          <EnterpriseDashboard
            department="CustomerExperience"
            sources={{surveys,responses,promoterResponses:responses.filter(r=>r.answers.some(a=>a.questionType==='nps'&&Number.isFinite(Number(a.value))&&Number(a.value)>=9&&Number(a.value)<=10)),flaggedResponses:responses.filter(r=>r.flagged),detractorResponses:responses.filter(r=>r.answers.some(a=>a.questionType==='nps'&&a.value!==''&&Number.isFinite(Number(a.value))&&Number(a.value)<=6))}}
            description="Monitor your surveys, responses and NPS signals in one place, with flagged feedback, detractors and unpublished drafts surfaced for follow-up."
            pending={cxPending}
            quickActions={cxActions}
          />
          {(surveys.length > 0 || deptStats.length > 0) && <MoreAnalysis>
          {surveys.length > 0 && <SectionCard title="Recent Surveys" actions={<Btn color="#005172" small onClick={() => setTab('all')}>View All</Btn>}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead><tr style={{ borderBottom: '2px solid var(--border)', textAlign: 'left' }}>
                  <th style={{ padding: '8px 10px', fontWeight: 700 }}>Survey</th><th style={{ padding: '8px 10px', fontWeight: 700 }}>Status</th><th style={{ padding: '8px 10px', fontWeight: 700 }}>Responses</th><th style={{ padding: '8px 10px', fontWeight: 700 }}>Avg Score</th><th style={{ padding: '8px 10px', fontWeight: 700 }}>NPS</th><th style={{ padding: '8px 10px', fontWeight: 700 }}>Actions</th>
                </tr></thead>
                <tbody>
                  {surveys.slice(0, 5).map(s => (
                    <tr key={s.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '8px 10px' }}><div style={{ fontWeight: 700 }}>{s.name}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{s.category} • {s.department}</div></td>
                      <td style={{ padding: '8px 10px' }}><StatusBadge status={s.status} /></td>
                      <td style={{ padding: '8px 10px', fontWeight: 700 }}>{num(s.responseCount)}</td>
                      <td style={{ padding: '8px 10px', fontWeight: 700 }}>{s.averageScore > 0 ? s.averageScore + '/10' : '—'}</td>
                      <td style={{ padding: '8px 10px' }}><NPSCell responses={responses} surveyId={s.id} /></td>
                      <td style={{ padding: '8px 10px' }}><div style={{ display: 'flex', gap: 4 }}><Btn color="#005172" small onClick={() => setDetailId(s.id)}>View</Btn><Btn color="#282313" small onClick={() => showQR(s)}>QR</Btn></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>}
          {deptStats.length > 0 && <SectionCard title="Department Performance">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead><tr style={{ borderBottom: '2px solid var(--border)', textAlign: 'left' }}>
                  <th style={{ padding: '8px 10px', fontWeight: 700 }}>Department</th><th style={{ padding: '8px 10px', fontWeight: 700 }}>Active</th><th style={{ padding: '8px 10px', fontWeight: 700 }}>Responses</th><th style={{ padding: '8px 10px', fontWeight: 700 }}>Satisfaction</th><th style={{ padding: '8px 10px', fontWeight: 700 }}>NPS</th><th style={{ padding: '8px 10px', fontWeight: 700 }}>Trend</th>
                </tr></thead>
                <tbody>
                  {deptStats.map(d => (
                    <tr key={d.department} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '8px 10px', fontWeight: 700 }}>{d.department}</td>
                      <td style={{ padding: '8px 10px' }}>{d.activeSurveys}</td>
                      <td style={{ padding: '8px 10px' }}>{num(d.totalResponses)}</td>
                      <td style={{ padding: '8px 10px' }}><div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><div style={{ width: 60, height: 6, borderRadius: 3, background: 'var(--fac-line)', overflow: 'hidden' }}><div style={{ width: d.satisfactionRate + '%', height: '100%', borderRadius: 3, background: d.satisfactionRate >= 85 ? '#1F6E43' : d.satisfactionRate >= 70 ? '#DA7C44' : '#B44237' }} /></div><span style={{ fontWeight: 700 }}>{d.satisfactionRate}%</span></div></td>
                      <td style={{ padding: '8px 10px', fontWeight: 800, color: d.npsScore >= 50 ? '#1F6E43' : d.npsScore >= 0 ? '#DA7C44' : '#B44237' }}>{d.npsScore}</td>
                      <td style={{ padding: '8px 10px' }}><span style={{ color: d.trend === 'up' ? '#1F6E43' : d.trend === 'down' ? '#B44237' : '#DA7C44', fontWeight: 700 }}>{d.trend === 'up' ? '↑' : d.trend === 'down' ? '↓' : '→'} {d.trend}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>}
          </MoreAnalysis>}
        </div></DashboardSurface>
      )}

      {/* ═══ ALL SURVEYS ═══ */}
      {tab === 'all' && !detailId && (
        <div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead><tr style={{ borderBottom: '2px solid var(--border)', textAlign: 'left' }}>
                <th style={{ padding: '10px', fontWeight: 700 }}>Survey</th><th style={{ padding: '10px', fontWeight: 700 }}>Type</th><th style={{ padding: '10px', fontWeight: 700 }}>Status</th><th style={{ padding: '10px', fontWeight: 700 }}>Questions</th><th style={{ padding: '10px', fontWeight: 700 }}>Responses</th><th style={{ padding: '10px', fontWeight: 700 }}>Score</th><th style={{ padding: '10px', fontWeight: 700 }}>NPS</th><th style={{ padding: '10px', fontWeight: 700 }}>Actions</th>
              </tr></thead>
              <tbody>
                {filtered.map(s => (
                  <tr key={s.id} style={{ borderBottom: '1px solid var(--border)' }} onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg)')} onMouseLeave={e => (e.currentTarget.style.background = '')}>
                    <td style={{ padding: '10px' }}><div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{s.name}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{s.nameAr}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{s.department} • Created {s.createdAt.slice(0, 10)}</div></td>
                    <td style={{ padding: '10px' }}><Badge color="#282313">{s.surveyType}</Badge></td>
                    <td style={{ padding: '10px' }}><StatusBadge status={s.status} /></td>
                    <td style={{ padding: '10px', fontWeight: 700 }}>{s.questions.length}</td>
                    <td style={{ padding: '10px', fontWeight: 700 }}>{num(s.responseCount)}</td>
                    <td style={{ padding: '10px', fontWeight: 700 }}>{s.averageScore > 0 ? s.averageScore : '—'}</td>
                    <td style={{ padding: '10px' }}><NPSCell responses={responses} surveyId={s.id} /></td>
                    <td style={{ padding: '10px' }}>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        <Btn color="#005172" small onClick={() => setDetailId(s.id)}>View</Btn>
                        <Btn color="#282313" small onClick={() => startEdit(s)}>Edit</Btn>
                        <Btn color="#005172" small onClick={() => duplicateSurvey(s)}>Copy</Btn>
                        <Btn color="#DA7C44" small onClick={() => showQR(s)}>QR</Btn>
                        {s.status !== 'Archived' && <Btn color="#B44237" small onClick={() => archiveSurvey(s.id)}>Archive</Btn>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 && <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-sub)' }}>No surveys found.</div>}
          </div>
        </div>
      )}

      {/* ═══ DETAIL VIEW ═══ */}
      {tab === 'all' && detail && (
        <div>
          <Breadcrumbs
            ariaLabel="Survey navigation"
            items={[
              { label: 'All Surveys', onClick: () => setDetailId(null) },
              { label: detail.name },
            ]}
          />
          <div style={{ background: 'var(--card)', borderRadius: 14, padding: 24, boxShadow: 'var(--shadow-sm)', marginBottom: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>{detail.name}</h2>
                <div style={{ fontSize: 14, color: 'var(--text-sub)', marginTop: 4 }}>{detail.nameAr}</div>
                <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}><StatusBadge status={detail.status} /><Badge color="#282313">{detail.surveyType}</Badge><Badge color="#005172">{detail.category}</Badge><Badge color="#767266">{detail.department}</Badge></div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {detail.status === 'Draft' && <Btn color="#1F6E43" onClick={() => changeStatus(detail.id, 'Published')}>Publish</Btn>}
                {detail.status === 'Published' && <Btn color="#DA7C44" onClick={() => changeStatus(detail.id, 'Paused')}>Pause</Btn>}
                {detail.status === 'Paused' && <Btn color="#1F6E43" onClick={() => changeStatus(detail.id, 'Published')}>Resume</Btn>}
                {detail.status !== 'Closed' && detail.status !== 'Archived' && detail.responseCount > 0 && <Btn color="#B44237" onClick={() => changeStatus(detail.id, 'Closed')}>Close</Btn>}
                <Btn color="#282313" onClick={() => showQR(detail)}>QR Code</Btn>
                <Btn color="#005172" onClick={() => startEdit(detail)}>Edit</Btn>
                <Btn color="#005172" onClick={() => duplicateSurvey(detail)}>Duplicate</Btn>
              </div>
            </div>
            <div style={{ marginTop: 14, display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: 14, color: 'var(--text-sub)' }}>
              <span>📅 {detail.startDate || 'No start'} → {detail.endDate || 'No end'}</span><span>👤 {detail.createdBy}</span><span>🔄 v{detail.version}</span><span>💬 {detail.triggers.join(', ')}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
            <StatCard label="Responses" value={num(detail.responseCount)} color="#282313" icon="💬" />
            <StatCard label="Completion Rate" value={detail.completionRate + '%'} color="#1F6E43" icon="✅" />
            <StatCard label="Avg Score" value={detail.averageScore > 0 ? detail.averageScore + '/10' : '—'} color="#005172" icon="📊" />
            <StatCard label="Questions" value={detail.questions.length} color="#DA7C44" icon="❓" />
          </div>
          <SectionCard title={`Questions (${detail.questions.length})`}>
            {detail.questions.length === 0 ? <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-sub)' }}>No questions yet.</div> : detail.questions.map((q, i) => (
              <div key={q.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'var(--bg)', borderRadius: 10, marginBottom: 6 }}>
                <span>{QUESTION_TYPE_ICONS[q.type]}</span>
                <div style={{ flex: 1 }}><div style={{ fontSize: 14, fontWeight: 700 }}>{i + 1}. {q.text || 'Untitled'}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{QUESTION_TYPE_LABELS[q.type]} {q.required && '• Required'}</div></div>
              </div>
            ))}
          </SectionCard>
          <SectionCard title={`Responses (${detailResponses.length})`} actions={<div style={{ display: 'flex', gap: 6 }}><Btn color="#1F6E43" small onClick={() => exportCSV(detailResponses, `${detail.name}-responses`)}>CSV</Btn><Btn color="#282313" small onClick={() => exportJSON(detailResponses, `${detail.name}-responses`)}>JSON</Btn></div>}>
            {detailResponses.length === 0 ? <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-sub)' }}>No responses yet.</div> : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
<thead><tr style={{ borderBottom: '2px solid var(--border)', textAlign: 'left' }}><th style={{ padding: '8px 10px' }}>#</th><th style={{ padding: '8px 10px' }}>Customer</th><th style={{ padding: '8px 10px' }}>Channel</th><th style={{ padding: '8px 10px' }}>Date</th><th style={{ padding: '8px 10px' }}>Score</th><th style={{ padding: '8px 10px' }}>Sentiment</th><th style={{ padding: '8px 10px' }}>Actions</th></tr></thead>
                    <tbody>{detailResponses.map(r => <tr key={r.id} style={{ borderBottom: '1px solid var(--border)' }}><td style={{ padding: '8px 10px' }}>{r.responseNo}</td><td style={{ padding: '8px 10px', fontWeight: 700 }}>{r.customerName}</td><td style={{ padding: '8px 10px' }}>{r.channel}</td><td style={{ padding: '8px 10px' }}>{r.submittedAt.slice(0, 10)}</td><td style={{ padding: '8px 10px', fontWeight: 700 }}>{r.percentageScore}%</td><td style={{ padding: '8px 10px' }}><Badge color={r.sentiment === 'Positive' ? '#1F6E43' : r.sentiment === 'Negative' ? '#B44237' : '#DA7C44'}>{r.sentiment}</Badge></td><td style={{ padding: '8px 10px' }}><Btn color="#005172" small onClick={() => { setViewResponseId(r.id); setTab('responses'); setDetailId(null); }}>View</Btn></td></tr>)}</tbody>
                </table>
              </div>
            )}
          </SectionCard>
          <SectionCard title="Audit Log">
            {auditLog.filter(a => a.surveyId === detail.id).length === 0 ? <div style={{ padding: 10, color: 'var(--text-sub)', fontSize: 14 }}>No audit entries.</div> : auditLog.filter(a => a.surveyId === detail.id).slice().reverse().map(a => (
              <div key={a.id} style={{ display: 'flex', gap: 10, padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}><span style={{ color: 'var(--text-sub)', whiteSpace: 'nowrap' }}>{a.date.slice(0, 16).replace('T', ' ')}</span><span style={{ fontWeight: 700 }}>{a.user}</span><span>{a.action}</span><span style={{ color: 'var(--text-sub)' }}>{a.details}</span></div>
            ))}
          </SectionCard>
        </div>
      )}

      {/* ═══ CREATE / EDIT WIZARD ═══ */}
      {tab === 'create' && editingSurvey && (
        <div>
          <div style={{ display: 'flex', gap: 4, marginBottom: 18, overflowX: 'auto', paddingBottom: 4 }}>
            {WIZARD_STEPS.map((step, i) => (
              <button key={i} onClick={() => setEditStep(i)} style={{ padding: '8px 16px', borderRadius: 10, border: 'none', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', background: editStep === i ? '#005172' : editStep > i ? '#1F6E4320' : 'var(--card)', color: editStep === i ? '#fff' : editStep > i ? '#1F6E43' : 'var(--text-sub)', cursor: 'pointer' }}>
                {editStep > i ? '✓ ' : ''}{i + 1}. {step}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <Btn color="#1F6E43" onClick={saveSurvey}>💾 Save Survey</Btn>
            <Btn color="#B44237" onClick={() => { setEditingSurvey(null); setTab('all'); }}>Cancel</Btn>
          </div>

          {/* Step 1: Basic Info */}
          {editStep === 0 && (
            <SectionCard title="Step 1: Basic Information">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Input label="Survey Name (EN)" value={editingSurvey.name} onChange={v => setEditingSurvey({ ...editingSurvey, name: v })} placeholder="Enter survey name" style={{ flex: '1 1 300px' }} />
                  <Input label="Survey Name (AR)" value={editingSurvey.nameAr} onChange={v => setEditingSurvey({ ...editingSurvey, nameAr: v })} placeholder="أدخل اسم الاستبيان" style={{ flex: '1 1 300px' }} />
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <TextArea label="Description (EN)" value={editingSurvey.description} onChange={v => setEditingSurvey({ ...editingSurvey, description: v })} placeholder="Describe the survey purpose" />
                  <TextArea label="Description (AR)" value={editingSurvey.descriptionAr} onChange={v => setEditingSurvey({ ...editingSurvey, descriptionAr: v })} placeholder="وصف الهدف من الاستبيان" />
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Select label="Category" value={editingSurvey.category} onChange={v => setEditingSurvey({ ...editingSurvey, category: v as SurveyCategory })} options={SURVEY_CATEGORIES.map(c => ({ label: c, value: c }))} />
                  <Select label="Survey Type" value={editingSurvey.surveyType} onChange={v => setEditingSurvey({ ...editingSurvey, surveyType: v as any })} options={SURVEY_TYPE_OPTIONS.map(t => ({ label: t, value: t }))} />
                  <Select label="Department" value={editingSurvey.department} onChange={v => setEditingSurvey({ ...editingSurvey, department: v })} options={DEPARTMENTS_LIST.map(d => ({ label: d, value: d }))} />
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Input label="Service" value={editingSurvey.service} onChange={v => setEditingSurvey({ ...editingSurvey, service: v })} style={{ flex: '1 1 200px' }} />
                  <Input label="Destination" value={editingSurvey.destination} onChange={v => setEditingSurvey({ ...editingSurvey, destination: v })} style={{ flex: '1 1 200px' }} />
                  <Input label="Event" value={editingSurvey.event} onChange={v => setEditingSurvey({ ...editingSurvey, event: v })} style={{ flex: '1 1 200px' }} />
                  <Input label="Training" value={editingSurvey.training} onChange={v => setEditingSurvey({ ...editingSurvey, training: v })} style={{ flex: '1 1 200px' }} />
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Input label="Start Date" value={editingSurvey.startDate} onChange={v => setEditingSurvey({ ...editingSurvey, startDate: v })} type="date" style={{ width: 180, flex: 'none' }} />
                  <Input label="End Date" value={editingSurvey.endDate} onChange={v => setEditingSurvey({ ...editingSurvey, endDate: v })} type="date" style={{ width: 180, flex: 'none' }} />
                </div>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: 'var(--text-sub)' }}>Assign to Platform Tabs</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {PLATFORM_TABS.map(t => (
                      <label key={t} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 10, border: '1px solid var(--border)', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: editingSurvey.assignment.tabs.includes(t) ? '#00517210' : 'transparent' }}>
                        <input type="checkbox" checked={editingSurvey.assignment.tabs.includes(t)} onChange={e => { const tabs = e.target.checked ? [...editingSurvey.assignment.tabs, t] : editingSurvey.assignment.tabs.filter(x => x !== t); setEditingSurvey({ ...editingSurvey, assignment: { ...editingSurvey.assignment, tabs } }); }} />{t}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: 'var(--text-sub)' }}>Triggers</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {TRIGGER_OPTIONS.map(tr => (
                      <label key={tr.value} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 10, border: '1px solid var(--border)', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: editingSurvey.triggers.includes(tr.value) ? '#00517210' : 'transparent' }}>
                        <input type="checkbox" checked={editingSurvey.triggers.includes(tr.value)} onChange={e => { const triggers = e.target.checked ? [...editingSurvey.triggers, tr.value] : editingSurvey.triggers.filter(x => x !== tr.value); setEditingSurvey({ ...editingSurvey, triggers }); }} /><span>{tr.icon}</span> {tr.label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </SectionCard>
          )}

          {/* Step 2: Questions */}
          {editStep === 1 && (
            <SectionCard title="Step 2: Build Questions">
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 400px' }}>
                  <div style={{ marginBottom: 12, position: 'relative' }}>
                    <Btn color="#005172" onClick={() => setShowQTypeMenu(!showQTypeMenu)}>+ Add Question</Btn>
                    {showQTypeMenu && (
                      <div style={{ position: 'absolute', top: 40, left: 0, zIndex: 100, background: 'var(--card)', borderRadius: 14, padding: 16, boxShadow: 'var(--shadow-lg)', border: '1px solid var(--border)', maxHeight: 400, overflowY: 'auto', minWidth: 300 }}>
                        {QUESTION_GROUPS.map(g => (
                          <div key={g.label} style={{ marginBottom: 12 }}>
                            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-sub)', marginBottom: 6, textTransform: 'uppercase' }}>{g.label}</div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {g.types.map(t => (
                                <button key={t} onClick={() => addQuestion(t)} style={{ padding: '6px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg)', cursor: 'pointer', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}><span>{QUESTION_TYPE_ICONS[t]}</span> {QUESTION_TYPE_LABELS[t]}</button>
                              ))}
                            </div>
                          </div>
                        ))}
                        <button onClick={() => setShowQTypeMenu(false)} style={{ width: '100%', padding: 6, borderRadius: 6, border: 'none', background: '#B4423720', color: 'var(--fac-danger)', cursor: 'pointer', fontSize: 12, fontWeight: 700, marginTop: 4 }}>Close</button>
                      </div>
                    )}
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                      <input value={newSection} onChange={e => setNewSection(e.target.value)} placeholder="New section name..." onKeyDown={e => { if (e.key === 'Enter') addSection(); }} style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: 12 }} />
                      <Btn color="#282313" small onClick={addSection}>+ Section</Btn>
                    </div>
                    {editingSurvey.sections.map(sec => (
                      <div key={sec.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', background: '#28231310', borderRadius: 6, marginBottom: 4, fontSize: 12 }}>
                        <span style={{ fontWeight: 700 }}>📑 {sec.title}</span>
                        <button onClick={() => deleteSection(sec.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--fac-danger)', fontSize: 14 }}>✕</button>
                      </div>
                    ))}
                  </div>
                  {editingSurvey.questions.length === 0 ? (
                    <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-sub)', border: '2px dashed var(--border)', borderRadius: 10 }}>No questions yet. Click "+ Add Question" to start.</div>
                  ) : editingSurvey.questions.map((q, i) => (
                    <div key={q.id} style={{ padding: '8px 10px', borderRadius: 10, marginBottom: 4, background: editingQ?.id === q.id ? '#00517210' : 'var(--bg)', border: editingQ?.id === q.id ? '2px solid #005172' : '1px solid transparent', cursor: 'pointer' }} onClick={() => setEditingQ(q)}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 14 }}>{QUESTION_TYPE_ICONS[q.type]}</span>
                        <div style={{ flex: 1 }}><div style={{ fontSize: 12, fontWeight: 700 }}>{i + 1}. {q.text || 'Untitled'}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{QUESTION_TYPE_LABELS[q.type]} {q.required && '• Required'} {q.conditions.length > 0 && '• Logic'}</div></div>
                        <div style={{ display: 'flex', gap: 3 }}>
                          {i > 0 && <button onClick={e => { e.stopPropagation(); moveQuestion(i, i - 1); }} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12 }}>↑</button>}
                          {i < editingSurvey.questions.length - 1 && <button onClick={e => { e.stopPropagation(); moveQuestion(i, i + 1); }} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12 }}>↓</button>}
                          <button onClick={e => { e.stopPropagation(); deleteQuestion(q.id); }} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--fac-danger)' }}>✕</button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{ flex: '1 1 420px' }}>
                  {editingQ ? <QuestionEditor q={editingQ} onChange={updateQuestion} onClose={() => setEditingQ(null)} allQuestions={editingSurvey.questions} /> : <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-sub)', background: 'var(--card)', borderRadius: 14 }}><div style={{ fontSize: 40, marginBottom: 10 }}>📝</div>Select a question to edit or add a new one.</div>}
                </div>
              </div>
            </SectionCard>
          )}

          {/* Step 3: Logic */}
          {editStep === 2 && (
            <SectionCard title="Step 3: Conditional Logic">
              <div style={{ fontSize: 14, color: 'var(--text-sub)', marginBottom: 14 }}>Define logic rules for each question. Conditions evaluate in order; first match triggers the action.</div>
              {editingSurvey.questions.filter(q => !STRUCTURAL_TYPES.includes(q.type)).map(q => (
                <div key={q.id} style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 8 }}><span>{QUESTION_TYPE_ICONS[q.type]}</span> {q.text || 'Untitled'}</div>
                  {q.conditions.map((cond, i) => (
                    <ConditionRow key={cond.id} cond={cond} questions={editingSurvey.questions}
                      onChange={c => { const qs = editingSurvey.questions.map(qq => qq.id !== q.id ? qq : { ...qq, conditions: qq.conditions.map((cc, j) => j === i ? c : cc) }); setEditingSurvey({ ...editingSurvey, questions: qs }); }}
                      onRemove={() => { const qs = editingSurvey.questions.map(qq => qq.id !== q.id ? qq : { ...qq, conditions: qq.conditions.filter((_, j) => j !== i) }); setEditingSurvey({ ...editingSurvey, questions: qs }); }} />
                  ))}
                  <button onClick={() => { const qs = editingSurvey.questions.map(qq => qq.id !== q.id ? qq : { ...qq, conditions: [...qq.conditions, { id: uid(), sourceQuestionId: '', operator: 'equals' as ConditionOperator, value: '', action: 'show' as any, targetId: '' }] }); setEditingSurvey({ ...editingSurvey, questions: qs }); }}
                    style={{ background: '#00517215', color: 'var(--fac-primary)', border: '1px dashed var(--fac-primary)', borderRadius: 6, padding: '5px 12px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>+ Add Rule</button>
                </div>
              ))}
            </SectionCard>
          )}

          {/* Step 4: Appearance */}
          {editStep === 3 && (
            <SectionCard title="Step 4: Appearance & Branding">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4, color: 'var(--text-sub)' }}>Theme Color</label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="color" value={editingSurvey.appearance.themeColor} onChange={e => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, themeColor: e.target.value } })} style={{ width: 40, height: 36, borderRadius: 10, border: 'none', cursor: 'pointer' }} /><span style={{ fontSize: 14, fontWeight: 700 }}>{editingSurvey.appearance.themeColor}</span></div>
                  </div>
                  <Select label="Font" value={editingSurvey.appearance.fontFamily} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, fontFamily: v } })} options={[{ label: 'Poppins', value: 'Poppins' }, { label: 'Arial', value: 'Arial' }, { label: 'Inter', value: 'Inter' }, { label: 'Cairo (AR)', value: 'Cairo' }]} />
                  <Select label="Layout" value={editingSurvey.appearance.layout} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, layout: v as 'single' | 'paginated' } })} options={[{ label: 'Paginated', value: 'paginated' }, { label: 'Single Page', value: 'single' }]} />
<Select label="Progress" value={editingSurvey.appearance.progressStyle} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, progressStyle: v as 'bar' | 'steps' | 'none' } })} options={[{ label: 'Bar', value: 'bar' }, { label: 'Steps', value: 'steps' }, { label: 'None', value: 'none' }]} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 8, color: 'var(--text-sub)' }}>Background Pattern</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
                    {SURVEY_PATTERN_OPTIONS.map(p => {
                      const selected = editingSurvey.appearance.backgroundPattern === p.key;
                      return (
                        <button
                          key={p.key}
                          onClick={() => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, backgroundPattern: p.key as SurveyPatternKey } })}
                          style={{ border: selected ? '2px solid #005172' : '1.5px solid var(--border)', borderRadius: 14, padding: 10, cursor: 'pointer', background: '#fff', textAlign: 'left', fontFamily: 'inherit', boxShadow: selected ? '0 4px 14px rgba(0,81,114,.2)' : 'none' }}
                        >
                          <div style={{ height: 52, borderRadius: 10, overflow: 'hidden', border: '1px solid #f2f1ed', ...patternSwatchStyle(p.key as SurveyPatternKey, editingSurvey.appearance.themeColor) }} />
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 12, fontWeight: 800, color: selected ? '#005172' : 'var(--text-main)' }}>
                            <span>{p.icon}</span>{p.label}
                            {selected && <span style={{ marginLeft: 'auto', fontSize: 12 }}>✓</span>}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 3, lineHeight: 1.4 }}>{p.description}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                  <Toggle checked={editingSurvey.appearance.showLogo} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, showLogo: v } })} label="Show Logo" />
                  <Toggle checked={editingSurvey.appearance.showQuestionNumber} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, showQuestionNumber: v } })} label="Show Question Numbers" />
                  <Toggle checked={editingSurvey.appearance.showRespondentInfo} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, showRespondentInfo: v } })} label="Show Respondent Info" />
                </div>
                <Input label="Header Image URL" value={editingSurvey.appearance.headerImage} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, headerImage: v } })} placeholder="https://..." />
                <div style={{ padding: 16, background: 'var(--bg)', borderRadius: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}><div style={{ fontSize: 14, fontWeight: 800 }}>Thank You Page</div><Toggle checked={editingSurvey.appearance.thankYouPage.enabled} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, thankYouPage: { ...editingSurvey.appearance.thankYouPage, enabled: v } } })} /></div>
                  {editingSurvey.appearance.thankYouPage.enabled && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <TextArea label="Message (EN)" value={editingSurvey.appearance.thankYouPage.message} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, thankYouPage: { ...editingSurvey.appearance.thankYouPage, message: v } } })} />
                      <TextArea label="Message (AR)" value={editingSurvey.appearance.thankYouPage.messageAr} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, thankYouPage: { ...editingSurvey.appearance.thankYouPage, messageAr: v } } })} />
                      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                        <Toggle checked={editingSurvey.appearance.thankYouPage.showResponseNumber} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, thankYouPage: { ...editingSurvey.appearance.thankYouPage, showResponseNumber: v } } })} label="Show Response #" />
                        <Toggle checked={editingSurvey.appearance.thankYouPage.showQrCode} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, thankYouPage: { ...editingSurvey.appearance.thankYouPage, showQrCode: v } } })} label="Show QR Code" />
                      </div>
                      <Input label="Redirect URL" value={editingSurvey.appearance.thankYouPage.redirectUrl} onChange={v => setEditingSurvey({ ...editingSurvey, appearance: { ...editingSurvey.appearance, thankYouPage: { ...editingSurvey.appearance.thankYouPage, redirectUrl: v } } })} placeholder="https://..." />
                    </div>
                  )}
                </div>
              </div>
            </SectionCard>
          )}

          {/* Step 5: Settings */}
          {editStep === 4 && (
            <SectionCard title="Step 5: Response Settings">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                  <Toggle checked={editingSurvey.settings.acceptResponses} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, acceptResponses: v } })} label="Accept Responses" />
                  <Toggle checked={editingSurvey.settings.allowAnonymous} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, allowAnonymous: v } })} label="Allow Anonymous" />
                  <Toggle checked={editingSurvey.settings.requireLogin} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, requireLogin: v } })} label="Require Login" />
                  <Toggle checked={editingSurvey.settings.oneResponsePerUser} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, oneResponsePerUser: v } })} label="One Response Per User" />
                  <Toggle checked={editingSurvey.settings.allowEditResponse} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, allowEditResponse: v } })} label="Allow Edit" />
                  <Toggle checked={editingSurvey.settings.allowIncomplete} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, allowIncomplete: v } })} label="Allow Incomplete" />
                  <Toggle checked={editingSurvey.settings.saveProgress} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, saveProgress: v } })} label="Save Progress" />
                  <Toggle checked={editingSurvey.settings.showProgressBar} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, showProgressBar: v } })} label="Show Progress Bar" />
                  <Toggle checked={editingSurvey.settings.shuffleQuestions} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, shuffleQuestions: v } })} label="Shuffle Questions" />
                  <Toggle checked={editingSurvey.settings.shuffleOptions} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, shuffleOptions: v } })} label="Shuffle Options" />
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Select label="Access Type" value={editingSurvey.settings.accessType} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, accessType: v as any } })} options={[{ label: 'Public', value: 'public' }, { label: 'Logged In', value: 'logged_in' }, { label: 'Department', value: 'department' }, { label: 'User Group', value: 'user_group' }, { label: 'QR Code', value: 'qr_code' }, { label: 'Direct URL', value: 'direct_url' }]} />
                  <Input label="Max Responses (0=unlimited)" value={String(editingSurvey.settings.maxResponses)} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, maxResponses: Number(v) || 0 } })} type="number" style={{ width: 200, flex: 'none' }} />
                  <Input label="Access Department" value={editingSurvey.settings.accessDepartment} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, accessDepartment: v } })} />
                  <Input label="Access User Group" value={editingSurvey.settings.accessUserGroup} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, accessUserGroup: v } })} />
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Input label="Response Start" value={editingSurvey.settings.startDate} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, startDate: v } })} type="date" style={{ width: 180, flex: 'none' }} />
                  <Input label="Response End" value={editingSurvey.settings.endDate} onChange={v => setEditingSurvey({ ...editingSurvey, settings: { ...editingSurvey.settings, endDate: v } })} type="date" style={{ width: 180, flex: 'none' }} />
                </div>
              </div>
            </SectionCard>
          )}

          {/* Step 6: Preview */}
          {editStep === 5 && (
            <SectionCard title="Step 6: Preview Survey">
<div style={{ background: 'var(--bg)', borderRadius: 14, padding: 24, maxWidth: 600, margin: '0 auto' }}>
                <div style={{ textAlign: 'center', marginBottom: 20, padding: 20, borderRadius: 14, background: editingSurvey.appearance.themeColor, color: '#fff', position: 'relative', overflow: 'hidden' }}>
                  <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', ...patternBackground(editingSurvey.appearance.backgroundPattern as SurveyPatternKey, hexToRgba('#ffffff', 0.14)) }} />
                  <div style={{ position: 'relative', zIndex: 1 }}>
                    {editingSurvey.appearance.showLogo && <div style={{ fontSize: 28, marginBottom: 8 }}>🏔️</div>}
                    <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>{editingSurvey.name || 'Untitled Survey'}</h2>
                    <div style={{ fontSize: 14, opacity: 0.9, marginTop: 4 }}>{editingSurvey.nameAr}</div>
                    {editingSurvey.description && <div style={{ fontSize: 14, opacity: 0.9, marginTop: 8 }}>{editingSurvey.description}</div>}
                  </div>
                </div>
                {editingSurvey.settings.showProgressBar && <div style={{ height: 6, borderRadius: 3, background: 'var(--fac-line)', marginBottom: 20, overflow: 'hidden' }}><div style={{ width: '0%', height: '100%', borderRadius: 3, background: editingSurvey.appearance.themeColor }} /></div>}
                {editingSurvey.sections.map(sec => (
                  <div key={sec.id} style={{ marginBottom: 16 }}>
                    <h3 style={{ fontSize: 16, fontWeight: 800, marginBottom: 8, paddingBottom: 4, borderBottom: `2px solid ${editingSurvey.appearance.themeColor}` }}>{sec.title}</h3>
                    {sec.description && <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 8 }}>{sec.description}</div>}
                    {editingSurvey.questions.filter(q => q.sectionId === sec.id).map((q, i) => <QuestionPreview key={q.id} q={{ ...q, text: editingSurvey.appearance.showQuestionNumber ? `${i + 1}. ${q.text}` : q.text }} showNum={false} />)}
                  </div>
                ))}
                {editingSurvey.questions.filter(q => !q.sectionId).map((q, i) => <QuestionPreview key={q.id} q={{ ...q, text: editingSurvey.appearance.showQuestionNumber ? `${i + 1}. ${q.text}` : q.text }} showNum={false} />)}
                {editingSurvey.appearance.thankYouPage.enabled && <div style={{ marginTop: 20, padding: 16, background: '#1F6E4310', borderRadius: 10, textAlign: 'center' }}><div style={{ fontSize: 20, marginBottom: 6 }}>✅</div><div style={{ fontSize: 14, fontWeight: 700 }}>{editingSurvey.appearance.thankYouPage.message}</div></div>}
              </div>
            </SectionCard>
          )}

          {/* Step 7: Publish */}
          {editStep === 6 && (
            <SectionCard title="Step 7: Review & Publish">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ padding: 16, background: 'var(--bg)', borderRadius: 10 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>Pre-publish Checklist</div>
                  {[{ label: 'Survey name is set', ok: !!editingSurvey.name }, { label: 'At least 1 question', ok: editingSurvey.questions.length > 0 }, { label: 'All required fields filled', ok: editingSurvey.questions.filter(q => q.required).every(q => q.text) }, { label: 'Start/end dates configured', ok: !!editingSurvey.startDate }, { label: 'Platform tabs assigned', ok: editingSurvey.assignment.tabs.length > 0 }].map(item => (
                    <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: 14 }}><span style={{ color: item.ok ? '#1F6E43' : '#B44237', fontSize: 16 }}>{item.ok ? '✅' : '⚠️'}</span><span style={{ fontWeight: 600 }}>{item.label}</span></div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                  <StatCard label="Questions" value={editingSurvey.questions.length} color="#005172" icon="❓" />
                  <StatCard label="Sections" value={editingSurvey.sections.length} color="#282313" icon="📑" />
                  <StatCard label="Triggers" value={editingSurvey.triggers.length} color="#DA7C44" icon="⚡" />
                  <StatCard label="Platform Tabs" value={editingSurvey.assignment.tabs.length} color="#005172" icon="📱" />
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <Btn color="#1F6E43" onClick={() => { changeStatus(editingSurvey.id, 'Published'); saveSurvey(); }}>🚀 Publish Now</Btn>
                  <Btn color="#DA7C44" onClick={() => { changeStatus(editingSurvey.id, 'Review'); saveSurvey(); }}>📋 Send for Review</Btn>
                  <Btn color="#005172" onClick={() => { changeStatus(editingSurvey.id, 'Scheduled'); saveSurvey(); }}>📅 Schedule</Btn>
                  <Btn color="#767266" onClick={saveSurvey}>💾 Save as Draft</Btn>
                </div>
              </div>
            </SectionCard>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
            <Btn color="#767266" onClick={prevStep} disabled={editStep === 0}>← Previous</Btn>
            <div style={{ fontSize: 12, color: 'var(--text-sub)', fontWeight: 700 }}>Step {editStep + 1} of {WIZARD_STEPS.length}</div>
            <Btn color="#005172" onClick={nextStep} disabled={editStep === WIZARD_STEPS.length - 1}>Next →</Btn>
          </div>
        </div>
      )}

      {/* ═══ QUESTION LIBRARY ═══ */}
      {tab === 'library' && (
        <div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            <Btn color="#005172" onClick={() => { const item: QuestionLibraryItem = { id: uid(), text: '', textAr: '', type: 'short_text', category: 'General Satisfaction', department: dept, tags: [], options: [], optionsAr: [], usageCount: 0, averageScore: 0, createdBy: uname, createdAt: today(), status: 'Active' }; setLibrary(prev => [...prev, item]); }}>+ Add to Library</Btn>
          </div>
          <SectionCard title={`Question Library (${library.length})`}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead><tr style={{ borderBottom: '2px solid var(--border)', textAlign: 'left' }}>
                  <th style={{ padding: '8px 10px' }}>Question</th><th style={{ padding: '8px 10px' }}>Type</th><th style={{ padding: '8px 10px' }}>Category</th><th style={{ padding: '8px 10px' }}>Dept</th><th style={{ padding: '8px 10px' }}>Usage</th><th style={{ padding: '8px 10px' }}>Score</th><th style={{ padding: '8px 10px' }}>Status</th><th style={{ padding: '8px 10px' }}>Actions</th>
                </tr></thead>
                <tbody>
                  {library.map(item => (
                    <tr key={item.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '8px 10px' }}><div style={{ fontWeight: 700 }}>{item.text}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{item.textAr}</div></td>
                      <td style={{ padding: '8px 10px' }}><Badge color="#282313">{QUESTION_TYPE_LABELS[item.type]}</Badge></td>
                      <td style={{ padding: '8px 10px' }}>{item.category}</td>
                      <td style={{ padding: '8px 10px' }}>{item.department}</td>
                      <td style={{ padding: '8px 10px', fontWeight: 700 }}>{item.usageCount}</td>
                      <td style={{ padding: '8px 10px', fontWeight: 700 }}>{item.averageScore}</td>
                      <td style={{ padding: '8px 10px' }}><Badge color={item.status === 'Active' ? '#1F6E43' : '#B44237'}>{item.status}</Badge></td>
                      <td style={{ padding: '8px 10px' }}><div style={{ display: 'flex', gap: 4 }}>
                        <Btn color="#005172" small onClick={() => { if (!editingSurvey) { setEditingSurvey(makeSurvey({ createdBy: uname, department: dept })); setTab('create'); } const q = defaultQuestion(item.type, (editingSurvey?.questions.length || 0) + 1); q.text = item.text; q.textAr = item.textAr; q.options = [...item.options]; q.optionsAr = [...item.optionsAr]; q.libraryId = item.id; setEditingSurvey(prev => prev ? { ...prev, questions: [...prev.questions, q] } : prev); notify(`Question added from library: ${item.text}`); }}>Use</Btn>
                        <Btn color="#005172" small onClick={() => setEditingLib(item)}>Edit</Btn>
                        <Btn color="#B44237" small onClick={() => confirm('Delete this library item?') && setLibrary(prev => prev.filter(l => l.id !== item.id))}>Delete</Btn>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {library.length === 0 && <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-sub)' }}>Library is empty.</div>}
            </div>
          </SectionCard>
          {editingLib && (
            <SectionCard title="Edit Library Question" actions={<Btn color="#B44237" small onClick={() => setEditingLib(null)}>Close</Btn>}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <Input label="Question Text (EN)" value={editingLib.text} onChange={v => updateLibrary({ text: v })} />
                <Input label="Question Text (AR)" value={editingLib.textAr} onChange={v => updateLibrary({ textAr: v })} />
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Select label="Type" value={editingLib.type} onChange={v => updateLibrary({ type: v as QuestionType })} options={QUESTION_GROUPS.flatMap(g => g.types).map(t => ({ label: QUESTION_TYPE_LABELS[t], value: t }))} />
                  <Select label="Category" value={editingLib.category} onChange={v => updateLibrary({ category: v as QuestionCategory })} options={QUESTION_CATEGORIES.map(c => ({ label: c, value: c }))} />
                  <Select label="Department" value={editingLib.department} onChange={v => updateLibrary({ department: v })} options={DEPARTMENTS_LIST.map(d => ({ label: d, value: d }))} />
                  <Select label="Status" value={editingLib.status} onChange={v => updateLibrary({ status: v as 'Active' | 'Inactive' })} options={[{ label: 'Active', value: 'Active' }, { label: 'Inactive', value: 'Inactive' }]} />
                </div>
                <Input label="Tags (comma separated)" value={editingLib.tags.join(', ')} onChange={v => updateLibrary({ tags: v.split(',').map(t => t.trim()).filter(Boolean) })} placeholder="e.g. NPS, Service, Cleanliness" />
                {(editingLib.type === 'single_choice' || editingLib.type === 'multiple_choice' || editingLib.type === 'dropdown') && (
                  <Input label="Options (comma separated)" value={editingLib.options.join(', ')} onChange={v => updateLibrary({ options: v.split(',').map(t => t.trim()).filter(Boolean), optionsAr: v.split(',').map(t => t.trim()).filter(Boolean) })} />
                )}
              </div>
            </SectionCard>
          )}
        </div>
      )}

      {/* ═══ TEMPLATES ═══ */}
      {tab === 'templates' && (
        <div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <Btn color="#005172" onClick={() => { const tpl: SurveyTemplate = { id: uid(), name: 'New Template', nameAr: 'قالب جديد', description: '', descriptionAr: '', category: 'General', surveyType: 'General Feedback', questions: [], usageCount: 0, createdBy: uname, createdAt: today(), isSystem: false }; setTemplates(prev => [...prev, tpl]); }}>+ Create Template</Btn>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 14 }}>
            {templates.map(tpl => (
              <div key={tpl.id} style={{ background: 'var(--card)', borderRadius: 14, padding: 20, boxShadow: 'var(--shadow-sm)', border: tpl.isSystem ? '2px solid #005172' : '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                  <div><div style={{ fontSize: 16, fontWeight: 800 }}>{tpl.name}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{tpl.nameAr}</div></div>
                  {tpl.isSystem && <Badge color="#005172">System</Badge>}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 10 }}>{tpl.description || 'No description'}</div>
                <div style={{ display: 'flex', gap: 14, marginBottom: 10, fontSize: 12 }}><span>📝 {tpl.questions.length} questions</span><span>📊 Used {tpl.usageCount}x</span></div>
<div style={{ display: 'flex', gap: 6 }}>
                  <Btn color="#1F6E43" small onClick={() => { const ns = makeSurvey({ name: tpl.name, nameAr: tpl.nameAr, description: tpl.description, descriptionAr: tpl.descriptionAr, surveyType: tpl.surveyType, category: tpl.category as any, questions: tpl.questions.map(q => ({ ...q, id: uid(), conditions: [] })), createdBy: uname }); setSurveys(prev => [...prev, ns]); notify(`Survey created from template: ${tpl.name}`); }}>Use Template</Btn>
                  {!tpl.isSystem && <Btn color="#005172" small onClick={() => setEditingTpl(tpl)}>Edit</Btn>}
                  {!tpl.isSystem && <Btn color="#B44237" small onClick={() => { if (confirm('Delete this template?')) setTemplates(prev => prev.filter(t => t.id !== tpl.id)); }}>Delete</Btn>}
</div>
              </div>
            ))}
          </div>
          {editingTpl && (
            <SectionCard title="Edit Template" actions={<Btn color="#B44237" small onClick={() => setEditingTpl(null)}>Close</Btn>}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Input label="Template Name (EN)" value={editingTpl.name} onChange={v => updateTemplate({ name: v })} style={{ flex: '1 1 300px' }} />
                  <Input label="Template Name (AR)" value={editingTpl.nameAr} onChange={v => updateTemplate({ nameAr: v })} style={{ flex: '1 1 300px' }} />
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Input label="Description (EN)" value={editingTpl.description} onChange={v => updateTemplate({ description: v })} style={{ flex: '1 1 300px' }} />
                  <Input label="Description (AR)" value={editingTpl.descriptionAr} onChange={v => updateTemplate({ descriptionAr: v })} style={{ flex: '1 1 300px' }} />
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Select label="Category" value={editingTpl.category} onChange={v => updateTemplate({ category: v })} options={SURVEY_CATEGORIES.map(c => ({ label: c, value: c }))} />
                  <Select label="Survey Type" value={editingTpl.surveyType} onChange={v => updateTemplate({ surveyType: v as SurveyType })} options={SURVEY_TYPE_OPTIONS.map(t => ({ label: t, value: t }))} />
                </div>
                {editingTpl.questions.length > 0 && (
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: 'var(--text-sub)' }}>Questions ({editingTpl.questions.length})</div>
                    {editingTpl.questions.map((q, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', background: 'var(--bg)', borderRadius: 6, marginBottom: 4, fontSize: 12 }}>
                        <span>{QUESTION_TYPE_ICONS[q.type]}</span><span style={{ fontWeight: 700, flex: 1 }}>{q.text || 'Untitled'}</span><span style={{ color: 'var(--text-sub)' }}>{QUESTION_TYPE_LABELS[q.type]}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </SectionCard>
          )}
        </div>
      )}

      {/* ═══ RESPONSES ═══ */}
      {tab === 'responses' && (
        <div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            <Btn color="#1F6E43" onClick={() => exportCSV(responses, 'survey-responses')}>📥 Export CSV</Btn>
            <Btn color="#282313" onClick={() => exportJSON(responses, 'survey-responses')}>📥 Export JSON</Btn>
            <span style={{ marginLeft: 'auto', fontSize: 14, color: 'var(--text-sub)', alignSelf: 'center' }}>Showing {responses.length} responses across all surveys</span>
          </div>
          <SectionCard title="All Responses">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead><tr style={{ borderBottom: '2px solid var(--border)', textAlign: 'left' }}>
<th style={{ padding: '8px 10px' }}>#</th><th style={{ padding: '8px 10px' }}>Survey</th><th style={{ padding: '8px 10px' }}>Customer</th><th style={{ padding: '8px 10px' }}>Nationality</th><th style={{ padding: '8px 10px' }}>Channel</th><th style={{ padding: '8px 10px' }}>Language</th><th style={{ padding: '8px 10px' }}>Date</th><th style={{ padding: '8px 10px' }}>Score</th><th style={{ padding: '8px 10px' }}>Sentiment</th><th style={{ padding: '8px 10px' }}>Status</th><th style={{ padding: '8px 10px' }}>Actions</th>
                </tr></thead>
                <tbody>
                  {responses.map(r => (
                    <tr key={r.id} style={{ borderBottom: '1px solid var(--border)', background: r.flagged ? '#B442370d' : '' }}>
                      <td style={{ padding: '8px 10px' }}>{r.responseNo}</td>
                      <td style={{ padding: '8px 10px', fontWeight: 700, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.surveyName}</td>
                      <td style={{ padding: '8px 10px' }}>{r.customerName} {r.flagged && <span title="Flagged">🚩</span>}</td>
                      <td style={{ padding: '8px 10px' }}>{r.nationality}</td>
                      <td style={{ padding: '8px 10px' }}>{r.channel}</td>
                      <td style={{ padding: '8px 10px' }}>{r.language}</td>
                      <td style={{ padding: '8px 10px' }}>{r.submittedAt.slice(0, 10)}</td>
                      <td style={{ padding: '8px 10px', fontWeight: 700 }}>{r.percentageScore}%</td>
                      <td style={{ padding: '8px 10px' }}><Badge color={r.sentiment === 'Positive' ? '#1F6E43' : r.sentiment === 'Negative' ? '#B44237' : '#DA7C44'}>{r.sentiment}</Badge></td>
                      <td style={{ padding: '8px 10px' }}><Badge color={r.status === 'Complete' ? '#1F6E43' : r.status === 'Partial' ? '#DA7C44' : '#B44237'}>{r.status}</Badge></td>
                      <td style={{ padding: '8px 10px' }}><div style={{ display: 'flex', gap: 4 }}>
                        <Btn color="#005172" small onClick={() => setViewResponseId(r.id)}>View</Btn>
                        <Btn color="#DA7C44" small onClick={() => toggleFlag(r.id)}>{r.flagged ? 'Unflag' : 'Flag'}</Btn>
                        <Btn color="#B44237" small onClick={() => deleteResponse(r.id)}>Delete</Btn>
                      </div></td>
                    </tr>
                  ))}
</tbody>
              </table>
            </div>
          </SectionCard>
          {viewResponseId && (() => {
            const vr = responses.find(x => x.id === viewResponseId);
            if (!vr) return null;
            return (
              <SectionCard title={`Response Detail — ${vr.customerName}`} actions={<div style={{ display: 'flex', gap: 6 }}><Btn color="#005172" small onClick={() => exportJSON([vr], `${vr.customerName}-response`)}>Export</Btn><Btn color="#B44237" small onClick={() => setViewResponseId(null)}>Close</Btn></div>}>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 14 }}>
                  <StatCard label="Response #" value={vr.responseNo} color="#005172" icon="🔢" />
                  <StatCard label="Score" value={vr.percentageScore + '%'} color="#1F6E43" icon="📊" />
                  <StatCard label="Sentiment" value={vr.sentiment} color="#282313" icon="💬" />
                  <StatCard label="Status" value={vr.status} color="#DA7C44" icon="✅" />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10, marginBottom: 14, fontSize: 14 }}>
                  <div style={{ padding: '8px 12px', background: 'var(--bg)', borderRadius: 10 }}><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Survey</div><div style={{ fontWeight: 700 }}>{vr.surveyName}</div></div>
                  <div style={{ padding: '8px 12px', background: 'var(--bg)', borderRadius: 10 }}><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Customer</div><div style={{ fontWeight: 700 }}>{vr.customerName}</div></div>
                  <div style={{ padding: '8px 12px', background: 'var(--bg)', borderRadius: 10 }}><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Nationality</div><div style={{ fontWeight: 700 }}>{vr.nationality}</div></div>
                  <div style={{ padding: '8px 12px', background: 'var(--bg)', borderRadius: 10 }}><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Channel</div><div style={{ fontWeight: 700 }}>{vr.channel}</div></div>
                  <div style={{ padding: '8px 12px', background: 'var(--bg)', borderRadius: 10 }}><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Language</div><div style={{ fontWeight: 700 }}>{vr.language}</div></div>
                  <div style={{ padding: '8px 12px', background: 'var(--bg)', borderRadius: 10 }}><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Submitted</div><div style={{ fontWeight: 700 }}>{vr.submittedAt.slice(0, 16).replace('T', ' ')}</div></div>
                  <div style={{ padding: '8px 12px', background: 'var(--bg)', borderRadius: 10 }}><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Completion Time</div><div style={{ fontWeight: 700 }}>{vr.completionTime}s</div></div>
                  <div style={{ padding: '8px 12px', background: 'var(--bg)', borderRadius: 10 }}><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Device / IP</div><div style={{ fontWeight: 700 }}>{vr.deviceInfo} • {vr.ipAddress}</div></div>
                </div>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: 'var(--text-sub)' }}>Answers ({vr.answers.length})</div>
                  {vr.answers.map((a, i) => (
                    <div key={i} style={{ display: 'flex', gap: 10, padding: '8px 12px', background: 'var(--bg)', borderRadius: 10, marginBottom: 6, fontSize: 14 }}>
                      <span>{QUESTION_TYPE_ICONS[a.questionType]}</span>
                      <div style={{ flex: 1 }}><div style={{ fontWeight: 700 }}>{a.questionText}</div>
                        <div style={{ color: 'var(--text-sub)', fontSize: 12 }}>{Array.isArray(a.value) ? a.value.join(', ') : String(a.value)}{a.textResponse ? ` — ${a.textResponse}` : ''} {a.score > 0 ? `• Score ${a.score}/${a.maxScore}` : ''}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </SectionCard>
            );
          })()}
        </div>
      )}

      {/* ═══ ANALYTICS & REPORTS ═══ */}
      {tab === 'analytics' && (
        <div>
          {surveys.filter(s => s.responseCount > 0).length === 0 ? (
            <SectionCard title="Analytics & Reports"><div style={{ padding: 40, textAlign: 'center', color: 'var(--text-sub)' }}>No published surveys with data. Publish a survey and collect responses to see analytics.</div></SectionCard>
          ) : surveys.filter(s => s.responseCount > 0).map(survey => {
            const analytics = buildAnalytics(survey, responses.filter(r => r.surveyId === survey.id));
            return (
              <SectionCard key={survey.id} title={`${survey.name} — Analytics`} actions={<Btn color="#005172" small onClick={() => { const blob = new Blob([JSON.stringify(analytics, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${survey.name}-analytics.json`; a.click(); }}>📥 Export</Btn>}>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
                  <StatCard label="Responses" value={analytics.totalResponses} color="#282313" icon="💬" />
                  <StatCard label="Completion" value={analytics.completionRate + '%'} color="#1F6E43" icon="✅" />
                  <StatCard label="Avg Score" value={analytics.averageScore + '%'} color="#005172" icon="📊" />
                  <StatCard label="NPS" value={analytics.npsScore} color={analytics.npsScore >= 50 ? '#1F6E43' : analytics.npsScore >= 0 ? '#DA7C44' : '#B44237'} icon="📈" />
                  <StatCard label="CSAT" value={analytics.csatScore + '%'} color="#DA7C44" icon="⭐" />
                  <StatCard label="CES" value={analytics.cesScore} color="#005172" icon="📊" />
                </div>
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8 }}>Sentiment Breakdown</div>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <Badge color="#1F6E43">👍 Positive: {analytics.sentimentBreakdown.positive}</Badge>
                    <Badge color="#DA7C44">😐 Neutral: {analytics.sentimentBreakdown.neutral}</Badge>
                    <Badge color="#B44237">👎 Negative: {analytics.sentimentBreakdown.negative}</Badge>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 18, marginBottom: 18, flexWrap: 'wrap' }}>
                  <div><div style={{ fontSize: 14, fontWeight: 800, marginBottom: 6 }}>By Channel</div>{Object.entries(analytics.responseByChannel).map(([ch, n]) => <div key={ch} style={{ display: 'flex', gap: 8, padding: '3px 0', fontSize: 12 }}><span style={{ fontWeight: 600, minWidth: 80 }}>{ch}</span><span style={{ fontWeight: 800 }}>{n}</span></div>)}</div>
                  <div><div style={{ fontSize: 14, fontWeight: 800, marginBottom: 6 }}>By Language</div>{Object.entries(analytics.responseByLanguage).map(([l, n]) => <div key={l} style={{ display: 'flex', gap: 8, padding: '3px 0', fontSize: 12 }}><span style={{ fontWeight: 600, minWidth: 80 }}>{l}</span><span style={{ fontWeight: 800 }}>{n}</span></div>)}</div>
                </div>
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8 }}>Question Breakdown</div>
                  {analytics.questionAnalytics.map(qa => (
                    <div key={qa.questionId} style={{ padding: '8px 10px', background: 'var(--bg)', borderRadius: 10, marginBottom: 6 }}>
                      <div style={{ fontSize: 12, fontWeight: 700 }}>{qa.questionText}</div>
                      <div style={{ display: 'flex', gap: 10, fontSize: 12, marginTop: 4 }}><span>Responses: {qa.totalResponses}</span><span>Avg: {qa.averageScore}</span><Badge color={qa.sentiment === 'Positive' ? '#1F6E43' : qa.sentiment === 'Negative' ? '#B44237' : '#DA7C44'}>{qa.sentiment}</Badge></div>
                      {qa.comments.length > 0 && <div style={{ marginTop: 4 }}>{qa.comments.slice(0, 2).map((c, i) => <div key={i} style={{ fontSize: 12, color: 'var(--text-sub)', fontStyle: 'italic' }}>"{c}"</div>)}</div>}
                    </div>
                  ))}
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8 }}>🤖 AI Insights</div>
                  {analytics.aiInsights.map(insight => (
                    <div key={insight.id} style={{ padding: '10px 14px', borderRadius: 10, marginBottom: 6, background: insight.type === 'issue' ? '#B4423710' : insight.type === 'recommendation' ? '#00517210' : '#DA7C4410', borderLeft: `3px solid ${insight.type === 'issue' ? '#4B471A' : insight.type === 'recommendation' ? '#C6BC89' : '#3C3625'}` }}>
                      <div style={{ fontSize: 12, fontWeight: 800 }}>{insight.title}</div>
                      <div style={{ fontSize: 12, marginTop: 4 }}>{insight.description}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>Confidence: {Math.round(insight.confidence * 100)}%</div>
                    </div>
                  ))}
                </div>
              </SectionCard>
            );
          })}
        </div>
      )}

      {/* ═══ PDF REPORTS ═══ */}
      {tab === 'reports' && (
        <SurveyReportPanel surveys={surveys} responses={responses} />
      )}

      {/* ═══ DEPARTMENTS ═══ */}
      {tab === 'departments' && (
        <div>
          <SectionCard title="Department Survey Performance">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead><tr style={{ borderBottom: '2px solid var(--border)', textAlign: 'left' }}>
                  <th style={{ padding: '10px' }}>Department</th><th style={{ padding: '10px' }}>Active</th><th style={{ padding: '10px' }}>Responses</th><th style={{ padding: '10px' }}>Satisfaction</th><th style={{ padding: '10px' }}>NPS</th><th style={{ padding: '10px' }}>Avg Score</th><th style={{ padding: '10px' }}>Response Rate</th><th style={{ padding: '10px' }}>Top Issue</th><th style={{ padding: '10px' }}>Top Positive</th><th style={{ padding: '10px' }}>Trend</th>
                </tr></thead>
                <tbody>
                  {deptStats.map(d => (
                    <tr key={d.department} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '10px', fontWeight: 800 }}>{d.department}</td>
                      <td style={{ padding: '10px' }}>{d.activeSurveys}</td>
                      <td style={{ padding: '10px', fontWeight: 700 }}>{num(d.totalResponses)}</td>
                      <td style={{ padding: '10px' }}><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div style={{ width: 80, height: 6, borderRadius: 3, background: 'var(--fac-line)', overflow: 'hidden' }}><div style={{ width: d.satisfactionRate + '%', height: '100%', borderRadius: 3, background: d.satisfactionRate >= 85 ? '#1F6E43' : d.satisfactionRate >= 70 ? '#DA7C44' : '#B44237' }} /></div><span style={{ fontWeight: 800 }}>{d.satisfactionRate}%</span></div></td>
                      <td style={{ padding: '10px', fontWeight: 800, color: d.npsScore >= 50 ? '#1F6E43' : d.npsScore >= 0 ? '#DA7C44' : '#B44237' }}>{d.npsScore}</td>
                      <td style={{ padding: '10px', fontWeight: 700 }}>{d.averageScore}/10</td>
                      <td style={{ padding: '10px' }}>{d.responseRate}%</td>
                      <td style={{ padding: '10px' }}><Badge color="#B44237">{d.topIssue}</Badge></td>
                      <td style={{ padding: '10px' }}><Badge color="#1F6E43">{d.topPositive}</Badge></td>
                      <td style={{ padding: '10px' }}><span style={{ color: d.trend === 'up' ? '#1F6E43' : d.trend === 'down' ? '#B44237' : '#DA7C44', fontWeight: 800 }}>{d.trend === 'up' ? '↑' : d.trend === 'down' ? '↓' : '→'} {d.trend}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>
      )}

      {/* ═══ QR MODAL ═══ */}
      {qrModal && (
        <div onClick={() => { setQrModal(null); setQrImage(''); }} style={{ position: 'fixed', inset: 0, background: '#00000060', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--card)', borderRadius: 14, padding: 30, minWidth: 320, boxShadow: 'var(--shadow-lg)', textAlign: 'center' }}>
            <h3 style={{ margin: '0 0 10px' }}>Survey QR Code</h3>
            <p style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 16 }}>Scan to open the survey</p>
            {qrImage ? <img src={qrImage} alt="QR Code" style={{ width: 260, height: 260, borderRadius: 10 }} /> : <div style={{ width: 260, height: 260, borderRadius: 10, background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: 'var(--text-sub)' }}>Generating...</div>}
<div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 12, wordBreak: 'break-all' }}>{qrModal}</div>
            <div style={{ marginTop: 14, display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Btn color="#1F6E43" small onClick={() => { if (qrModal) { navigator.clipboard?.writeText(qrModal); notify('Survey link copied to clipboard'); } }}>🔗 Copy Link</Btn>
              <Btn color="#005172" small onClick={() => { if (qrImage) { const a = document.createElement('a'); a.href = qrImage; a.download = 'survey-qr.png'; a.click(); } }}>Download QR</Btn>
              <button onClick={() => { setQrModal(null); setQrImage(''); }} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 10, padding: '6px 14px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
