'use client';

/**
 * Advanced filter toolbar for the Incoming / Outgoing letters tables.
 *
 * Controlled component: it never owns filter state, it only renders the
 * toolbar and reports changes upward. That keeps duplicate/redundant API or
 * re-render work out of the table and makes the two views behave identically.
 */

import { useMemo, useState } from 'react';
import {
  type LetterFilters,
  type DatePreset,
  type LetterDirection,
  EMPTY_FILTERS,
  isFilterActive,
  activeFilterCount,
  LETTER_STATUSES,
  LETTER_PRIORITIES,
  LETTER_TYPES,
} from '@/lib/letter-filters';

const DATE_PRESETS: { id: DatePreset; label: string; ar: string }[] = [
  { id: 'any', label: 'Any date', ar: 'أي تاريخ' },
  { id: 'today', label: 'Today', ar: 'اليوم' },
  { id: 'week', label: 'This Week', ar: 'هذا الأسبوع' },
  { id: 'month', label: 'This Month', ar: 'هذا الشهر' },
  { id: 'year', label: 'This Year', ar: 'هذه السنة' },
  { id: 'custom', label: 'Custom Range', ar: 'نطاق مخصص' },
];

export interface FilterToolbarProps {
  filters: LetterFilters;
  onChange: (next: LetterFilters) => void;
  /** Department options (labels). */
  departments: string[];
  /** Assignable employees (labels). */
  employees: string[];
  /** Letter authors, as { value: username, label: display name }. */
  authors?: { value: string; label: string }[];
  /** Hide the direction control when the view is already direction-specific. */
  showDirection?: boolean;
  /** Extra controls rendered on the right (page size, export buttons, etc.). */
  rightSlot?: React.ReactNode;
  /** Result count to display in the summary line. */
  resultCount: number;
  totalCount: number;
  /** Arabic mode. */
  isAr?: boolean;
}

export default function FilterToolbar({
  filters,
  onChange,
  departments,
  employees,
  authors = [],
  showDirection = false,
  rightSlot,
  resultCount,
  totalCount,
  isAr = false,
}: FilterToolbarProps) {
  const [expanded, setExpanded] = useState(false);
  const set = <K extends keyof LetterFilters>(key: K, value: LetterFilters[K]) =>
    onChange({ ...filters, [key]: value });

  const activeCount = useMemo(() => activeFilterCount(filters), [filters]);
  const anyActive = useMemo(() => isFilterActive(filters), [filters]);

  const lbl: React.CSSProperties = {
    fontSize: 9.5, fontWeight: 700, color: 'var(--text-sub)',
    textTransform: 'uppercase', letterSpacing: '.04em',
    display: 'block', marginBottom: 3,
  };
  const field: React.CSSProperties = { fontSize: 11, padding: '7px 10px', height: 34, boxSizing: 'border-box' };

  return (
    <div className="card" style={{ padding: '12px 14px', marginBottom: 14 }}>
      {/* ── Row 1: search + primary controls ── */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {/* Search */}
        <div style={{ flex: '1 1 260px', minWidth: 220 }}>
          <span style={lbl}>{isAr ? 'بحث' : 'Search'}</span>
          <div style={{ position: 'relative' }}>
            <input
              className="form-input"
              style={{ ...field, paddingRight: filters.q ? 30 : undefined }}
              placeholder={isAr ? 'رقم الخطاب، الموضوع، المرسل، المستلم، كلمات…' : 'Letter no, subject, sender, recipient, keywords…'}              value={filters.q}
              aria-label="Search letters"
              onChange={(e) => set('q', e.target.value)}
            />
            {filters.q && (
              <button
                type="button"
                aria-label="Clear search"
                title="Clear search"
                onClick={() => set('q', '')}
                style={{
                  position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                  border: 'none', background: 'transparent', cursor: 'pointer',
                  fontSize: 14, lineHeight: 1, color: 'var(--text-sub)', padding: 2,
                }}
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {showDirection && (
          <div style={{ flex: '0 0 130px' }}>
            <span style={lbl}>{isAr ? 'نوع الخطاب' : 'Letter type'}</span>
            <select
              className="form-select" style={field} value={filters.direction}
              aria-label="Letter type"
              onChange={(e) => set('direction', e.target.value as LetterDirection)}
            >
              <option value="All">{isAr ? 'الكل' : 'All'}</option>
              <option value="Incoming">{isAr ? 'وارد' : 'Incoming'}</option>
              <option value="Outgoing">{isAr ? 'صادر' : 'Outgoing'}</option>
            </select>
          </div>
        )}

        <div style={{ flex: '0 0 150px' }}>
          <span style={lbl}>{isAr ? 'نطاق التاريخ' : 'Date range'}</span>
          <select
            className="form-select" style={field} value={filters.datePreset}
            aria-label="Date range"
            onChange={(e) => set('datePreset', e.target.value as DatePreset)}
          >
            {DATE_PRESETS.map((p) => <option key={p.id} value={p.id}>{isAr ? p.ar : p.label}</option>)}
          </select>
        </div>

        <div style={{ flex: '0 0 150px' }}>
          <span style={lbl}>{isAr ? 'الحالة' : 'Status'}</span>
          <select
            className="form-select" style={field} value={filters.status}
            aria-label="Status"
            onChange={(e) => set('status', e.target.value)}
          >
            <option value="">{isAr ? 'كل الحالات' : 'All statuses'}</option>
            {LETTER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        <div style={{ flex: '0 0 auto', display: 'flex', gap: 6, alignItems: 'flex-end' }}>
          <button
            type="button"
            className="btn-sm"
            style={{ background: expanded ? '#005172' : 'var(--bg2,#eee)', color: expanded ? '#fff' : 'var(--text-main)', whiteSpace: 'nowrap' }}
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
          >
            ⚙ {isAr ? 'فلاتر إضافية' : 'More filters'}{activeCount ? ` (${activeCount})` : ''}
          </button>
          {anyActive && (
            <button
              type="button"
              className="btn-sm"
              style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-main)', whiteSpace: 'nowrap' }}
              onClick={() => onChange({ ...EMPTY_FILTERS, direction: filters.direction })}
            >
              ↺ {isAr ? 'إعادة تعيين' : 'Reset'}
            </button>
          )}
        </div>
      </div>

      {/* ── Row 2: expanded secondary filters ── */}
      {expanded && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          <div style={{ flex: '0 0 160px' }}>
            <span style={lbl}>{isAr ? 'القسم' : 'Department'}</span>
            <select className="form-select" style={field} value={filters.dept} aria-label="Department" onChange={(e) => set('dept', e.target.value)}>
              <option value="">{isAr ? 'كل الأقسام' : 'All departments'}</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>

          <div style={{ flex: '0 0 160px' }}>
            <span style={lbl}>{isAr ? 'الموظف المكلّف' : 'Assigned employee'}</span>
            <select className="form-select" style={field} value={filters.assignTo} aria-label="Assigned employee" onChange={(e) => set('assignTo', e.target.value)}>
              <option value="">{isAr ? 'الكل' : 'Anyone'}</option>
              {employees.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>

          <div style={{ flex: '0 0 130px' }}>
            <span style={lbl}>{isAr ? 'الأولوية' : 'Priority'}</span>
            <select className="form-select" style={field} value={filters.priority} aria-label="Priority" onChange={(e) => set('priority', e.target.value)}>
              <option value="">{isAr ? 'كل الأولويات' : 'All priorities'}</option>
              {LETTER_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          <div style={{ flex: '0 0 150px' }}>
            <span style={lbl}>{isAr ? 'السرية' : 'Confidentiality'}</span>
            <select
              className="form-select" style={field} value={filters.confidential}
              aria-label="Confidentiality"
              onChange={(e) => set('confidential', e.target.value as LetterFilters['confidential'])}
            >
              <option value="any">{isAr ? 'الكل' : 'Any'}</option>
              <option value="yes">🔒 {isAr ? 'سري' : 'Confidential'}</option>
              <option value="no">{isAr ? 'غير سري' : 'Not confidential'}</option>
            </select>
          </div>

          <div style={{ flex: '0 0 130px' }}>
            <span style={lbl}>{isAr ? 'نوع الخطاب' : 'Letter type'}</span>
            <select className="form-select" style={field} value={filters.letterType} aria-label="Letter type field" onChange={(e) => set('letterType', e.target.value)}>
              <option value="">{isAr ? 'داخلي وخارجي' : 'Internal & External'}</option>
              {LETTER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>

          {authors.length > 0 && (
            <div style={{ flex: '0 0 160px' }}>
              <span style={lbl}>{isAr ? 'أنشأه' : 'Created by'}</span>
              <select className="form-select" style={field} value={filters.createdBy} aria-label="Created by" onChange={(e) => set('createdBy', e.target.value)}>
                <option value="">{isAr ? 'الكل' : 'Anyone'}</option>
                {authors.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </div>
          )}

          <div style={{ flex: '0 0 140px' }}>
            <span style={lbl}>{isAr ? 'المرفقات' : 'Attachments'}</span>
            <select className="form-select" style={field} value={filters.hasAttachment} aria-label="Attachments" onChange={(e) => set('hasAttachment', e.target.value as LetterFilters['hasAttachment'])}>
              <option value="any">{isAr ? 'الكل' : 'Any'}</option>
              <option value="yes">📎 {isAr ? 'يحتوي على مرفقات' : 'Has attachments'}</option>
              <option value="no">{isAr ? 'بدون مرفقات' : 'No attachments'}</option>
            </select>
          </div>

          <div style={{ flex: '0 0 130px' }}>
            <span style={lbl}>{isAr ? 'التوقيع' : 'Signature'}</span>
            <select className="form-select" style={field} value={filters.signed} aria-label="Signature" onChange={(e) => set('signed', e.target.value as LetterFilters['signed'])}>
              <option value="any">{isAr ? 'الكل' : 'Any'}</option>
              <option value="yes">✍ {isAr ? 'موقّع' : 'Signed'}</option>
              <option value="no">{isAr ? 'غير موقّع' : 'Unsigned'}</option>
            </select>
          </div>

          <div style={{ flex: '0 0 130px' }}>
            <span style={lbl}>{isAr ? 'تاريخ الاستحقاق' : 'Due date'}</span>
            <select className="form-select" style={field} value={filters.hasDueDate} aria-label="Due date" onChange={(e) => set('hasDueDate', e.target.value as LetterFilters['hasDueDate'])}>
              <option value="any">{isAr ? 'الكل' : 'Any'}</option>
              <option value="yes">{isAr ? 'يحتوي على تاريخ استحقاق' : 'Has a due date'}</option>
              <option value="no">{isAr ? 'بدون تاريخ استحقاق' : 'No due date'}</option>
            </select>
          </div>

          <div style={{ flex: '0 0 140px' }}>
            <span style={lbl}>{isAr ? 'متأخر' : 'Overdue'}</span>
            <select className="form-select" style={field} value={filters.overdue} aria-label="Overdue" onChange={(e) => set('overdue', e.target.value as LetterFilters['overdue'])}>
              <option value="any">{isAr ? 'الكل' : 'Any'}</option>
              <option value="yes">⚠ {isAr ? 'متأخر فقط' : 'Overdue only'}</option>
              <option value="no">{isAr ? 'غير متأخر' : 'Not overdue'}</option>
            </select>
          </div>

          <div style={{ flex: '0 0 130px' }}>
            <span style={lbl}>{isAr ? 'الأرشيف' : 'Archive'}</span>
            <select className="form-select" style={field} value={filters.archived} aria-label="Archive state" onChange={(e) => set('archived', e.target.value as LetterFilters['archived'])}>
              <option value="any">{isAr ? 'نشط ومأرشف' : 'Active & archived'}</option>
              <option value="no">{isAr ? 'نشط فقط' : 'Active only'}</option>
              <option value="yes">📦 {isAr ? 'مأرشف فقط' : 'Archived only'}</option>
            </select>
          </div>

          {filters.datePreset === 'custom' && (
            <>
              <div style={{ flex: '0 0 140px' }}>
                <span style={lbl}>{isAr ? 'من' : 'From'}</span>
                <input type="date" className="form-input" style={field} value={filters.dateFrom} aria-label="Date from" onChange={(e) => set('dateFrom', e.target.value)} />
              </div>
              <div style={{ flex: '0 0 140px' }}>
                <span style={lbl}>{isAr ? 'إلى' : 'To'}</span>
                <input type="date" className="form-input" style={field} value={filters.dateTo} aria-label="Date to" onChange={(e) => set('dateTo', e.target.value)} />
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Row 3: summary + caller-provided controls ── */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
        <span style={{ fontSize: 10.5, color: 'var(--text-sub)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {isAr ? 'عرض' : 'Showing'} <strong style={{ color: 'var(--text-main)' }}>{resultCount}</strong> {isAr ? 'من' : 'of'} {totalCount} {isAr ? 'خطاب' : `letter${totalCount !== 1 ? 's' : ''}`}
          {anyActive && <span style={{ color: '#005172', fontWeight: 600 }}> · {isAr ? 'مفلتر' : 'filtered'}</span>}
        </span>
        <span style={{ flex: 1 }} />
        {rightSlot}
      </div>
    </div>
  );
}
