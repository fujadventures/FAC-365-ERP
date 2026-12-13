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
  /** Folder/scope chips rendered in the main filter row. */
  chips?: React.ReactNode;
  /** Export buttons rendered in the main filter row. */
  rightSlot?: React.ReactNode;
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
  chips,
  rightSlot,
  isAr = false,
}: FilterToolbarProps) {
  const [expanded, setExpanded] = useState(false);
  const set = <K extends keyof LetterFilters>(key: K, value: LetterFilters[K]) =>
    onChange({ ...filters, [key]: value });

  const activeCount = useMemo(() => activeFilterCount(filters), [filters]);
  const anyActive = useMemo(() => isFilterActive(filters), [filters]);

  const lblCls = 'oc-flab';
  const fldCls = 'oc-fld';

  return (
    <div className="oc-filtercard" role="group" aria-label={isAr ? 'فلاتر' : 'Filters'}>
      <div className="oc-frow oc-frow-primary">
        {chips && <div className="oc-fscope">{chips}</div>}
        {/* Search */}
        <div className="oc-fld oc-fsearch">
          <span className={lblCls}>{isAr ? 'بحث' : 'Search'}</span>
          <div className="oc-searchwrap">
            <input
              placeholder={isAr ? 'رقم الخطاب، الموضوع، المرسل، المستلم، كلمات…' : 'Letter no, subject, sender, recipient, keywords…'}
              value={filters.q}
              aria-label="Search letters"
              onChange={(e) => set('q', e.target.value)}
            />
            {filters.q && (
              <button
                type="button"
                className="oc-clear"
                aria-label="Clear search"
                title="Clear search"
                onClick={() => set('q', '')}
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {showDirection && (
          <div className={fldCls}>
            <span className={lblCls}>{isAr ? 'الاتجاه' : 'Direction'}</span>
            <select
              value={filters.direction}
              aria-label="Letter direction"
              onChange={(e) => set('direction', e.target.value as LetterDirection)}
            >
              <option value="All">{isAr ? 'الكل' : 'All'}</option>
              <option value="Incoming">{isAr ? 'وارد' : 'Incoming'}</option>
              <option value="Outgoing">{isAr ? 'صادر' : 'Outgoing'}</option>
            </select>
          </div>
        )}

        <div className={fldCls}>
          <span className={lblCls}>{isAr ? 'التاريخ' : 'Date'}</span>
          <select
            value={filters.datePreset}
            aria-label="Date range"
            onChange={(e) => set('datePreset', e.target.value as DatePreset)}
          >
            {DATE_PRESETS.map((p) => <option key={p.id} value={p.id}>{isAr ? p.ar : p.label}</option>)}
          </select>
        </div>

        <div className={fldCls}>
          <span className={lblCls}>{isAr ? 'الحالة' : 'Status'}</span>
          <select
            value={filters.status}
            aria-label="Status"
            onChange={(e) => set('status', e.target.value)}
          >
            <option value="">{isAr ? 'كل الحالات' : 'All statuses'}</option>
            {LETTER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        <div className="oc-factions">
          <button
            type="button"
            className={`oc-more${expanded ? ' on' : ''}`}
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46" /></svg>
            {isAr ? 'فلاتر إضافية' : 'More filters'}{activeCount ? ` (${activeCount})` : ''}
          </button>
          {anyActive && (
            <button
              type="button"
              className="oc-reset"
              onClick={() => onChange({ ...EMPTY_FILTERS, direction: filters.direction })}
            >
              ↺ {isAr ? 'إعادة تعيين' : 'Reset'}
            </button>
          )}
          {rightSlot}
        </div>
      </div>

      {filters.datePreset === 'custom' && (
        <div className="oc-frow oc-frow-more">
          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'من' : 'From'}</span>
            <input type="date" className="oc-inp" value={filters.dateFrom} aria-label="Date from" onChange={(e) => set('dateFrom', e.target.value)} />
          </div>
          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'إلى' : 'To'}</span>
            <input type="date" className="oc-inp" value={filters.dateTo} aria-label="Date to" onChange={(e) => set('dateTo', e.target.value)} />
          </div>
        </div>
      )}

      {/* ── Secondary filters, only when expanded ── */}
      {expanded && (
        <div className="oc-frow oc-frow-more">
          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'القسم' : 'Department'}</span>
            <select className="oc-sel" value={filters.dept} aria-label="Department" onChange={(e) => set('dept', e.target.value)}>
              <option value="">{isAr ? 'كل الأقسام' : 'All departments'}</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>

          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'موظف' : 'Assigned'}</span>
            <select className="oc-sel" value={filters.assignTo} aria-label="Assigned employee" onChange={(e) => set('assignTo', e.target.value)}>
              <option value="">{isAr ? 'الكل' : 'Anyone'}</option>
              {employees.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>

          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'الأولوية' : 'Priority'}</span>
            <select className="oc-sel" value={filters.priority} aria-label="Priority" onChange={(e) => set('priority', e.target.value)}>
              <option value="">{isAr ? 'كل الأولويات' : 'All priorities'}</option>
              {LETTER_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'السرية' : 'Confidential'}</span>
            <select
              className="oc-sel" value={filters.confidential}
              aria-label="Confidentiality"
              onChange={(e) => set('confidential', e.target.value as LetterFilters['confidential'])}
            >
              <option value="any">{isAr ? 'الكل' : 'Any'}</option>
              <option value="yes">🔒 {isAr ? 'سري' : 'Confidential'}</option>
              <option value="no">{isAr ? 'غير سري' : 'Not confidential'}</option>
            </select>
          </div>

          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'النوع' : 'Kind'}</span>
            <select className="oc-sel" value={filters.letterType} aria-label="Letter type field" onChange={(e) => set('letterType', e.target.value)}>
              <option value="">{isAr ? 'داخلي وخارجي' : 'Internal & External'}</option>
              {LETTER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>

          {authors.length > 0 && (
            <div className="oc-fld">
              <span className={lblCls}>{isAr ? 'أنشأه' : 'Created by'}</span>
              <select className="oc-sel" value={filters.createdBy} aria-label="Created by" onChange={(e) => set('createdBy', e.target.value)}>
                <option value="">{isAr ? 'الكل' : 'Anyone'}</option>
                {authors.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </div>
          )}

          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'مرفقات' : 'Attach.'}</span>
            <select className="oc-sel" value={filters.hasAttachment} aria-label="Attachments" onChange={(e) => set('hasAttachment', e.target.value as LetterFilters['hasAttachment'])}>
              <option value="any">{isAr ? 'الكل' : 'Any'}</option>
              <option value="yes">📎 {isAr ? 'مرفق' : 'Has attachments'}</option>
              <option value="no">{isAr ? 'بدون مرفق' : 'No attachments'}</option>
            </select>
          </div>

          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'التوقيع' : 'Signed'}</span>
            <select className="oc-sel" value={filters.signed} aria-label="Signature" onChange={(e) => set('signed', e.target.value as LetterFilters['signed'])}>
              <option value="any">{isAr ? 'الكل' : 'Any'}</option>
              <option value="yes">✍ {isAr ? 'موقّع' : 'Signed'}</option>
              <option value="no">{isAr ? 'غير موقّع' : 'Unsigned'}</option>
            </select>
          </div>

          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'الاستحقاق' : 'Due date'}</span>
            <select className="oc-sel" value={filters.hasDueDate} aria-label="Due date" onChange={(e) => set('hasDueDate', e.target.value as LetterFilters['hasDueDate'])}>
              <option value="any">{isAr ? 'الكل' : 'Any'}</option>
              <option value="yes">{isAr ? 'له استحقاق' : 'Has a due date'}</option>
              <option value="no">{isAr ? 'بدون استحقاق' : 'No due date'}</option>
            </select>
          </div>

          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'متأخر' : 'Overdue'}</span>
            <select className="oc-sel" value={filters.overdue} aria-label="Overdue" onChange={(e) => set('overdue', e.target.value as LetterFilters['overdue'])}>
              <option value="any">{isAr ? 'الكل' : 'Any'}</option>
              <option value="yes">⚠ {isAr ? 'متأخر فقط' : 'Overdue only'}</option>
              <option value="no">{isAr ? 'غير متأخر' : 'Not overdue'}</option>
            </select>
          </div>

          <div className="oc-fld">
            <span className={lblCls}>{isAr ? 'الأرشيف' : 'Archive'}</span>
            <select className="oc-sel" value={filters.archived} aria-label="Archive state" onChange={(e) => set('archived', e.target.value as LetterFilters['archived'])}>
              <option value="any">{isAr ? 'نشط ومأرشف' : 'Active & archived'}</option>
              <option value="no">{isAr ? 'نشط فقط' : 'Active only'}</option>
              <option value="yes">📦 {isAr ? 'مأرشف فقط' : 'Archived only'}</option>
            </select>
          </div>

        </div>
      )}
    </div>
  );
}
