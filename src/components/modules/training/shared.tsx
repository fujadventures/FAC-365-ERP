'use client';
import React, { useState, useEffect, useCallback, useContext, useMemo } from 'react';
import { apiFetch } from '@/lib/api-client';
import { uid, today, nowStr, decodeRows, toNum, formatMoney } from '@/data/training-data';
import type { Asset, Employee } from '@/types';
import type {
  Trainer, Student, TrainingCourse, TrainingBatch, Enrollment, ClassroomSession,
  PracticalSession, AttendanceRecord, LogbookEntry, Assessment, AssessmentResult,
  Competency, StudentCompetency, Certificate, TrainingMaterial, TrainingInvoice,
  TrainingPayment, TrainingExpense, TrainingBudget, TrainingNotification,
  TrainingAuditEntry, TrainingSettings,
} from '@/data/training-data';

export * from '@/data/training-data';

/* ─── Views ─── */
export type View =
  | 'dashboard' | 'courses' | 'batches' | 'students' | 'enrollments' | 'trainers'
  | 'classroom' | 'practical' | 'attendance' | 'logbook' | 'assessments'
  | 'competencies' | 'certificates' | 'materials' | 'finance' | 'budget'
  | 'reports' | 'notifications' | 'settings';

export const VIEW_MAP: Record<string, View> = {
  training: 'dashboard',
};

export const ICONS = {
  dashboard: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/></svg>',
};

export const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: ICONS.dashboard },
  { id: 'courses', label: 'Courses & Programs', icon: ICONS.dashboard },
  { id: 'batches', label: 'Batches', icon: ICONS.dashboard },
  { id: 'students', label: 'Students', icon: ICONS.dashboard },
  { id: 'enrollments', label: 'Enrollments', icon: ICONS.dashboard },
  { id: 'trainers', label: 'Trainers', icon: ICONS.dashboard },
  { id: 'classroom', label: 'Classroom Sessions', icon: ICONS.dashboard },
  { id: 'practical', label: 'Practical / Outdoor', icon: ICONS.dashboard },
  { id: 'attendance', label: 'Attendance', icon: ICONS.dashboard },
  { id: 'logbook', label: 'Digital Logbook', icon: ICONS.dashboard },
  { id: 'assessments', label: 'Assessments', icon: ICONS.dashboard },
  { id: 'competencies', label: 'Competencies', icon: ICONS.dashboard },
  { id: 'certificates', label: 'Certificates', icon: ICONS.dashboard },
  { id: 'materials', label: 'Materials', icon: ICONS.dashboard },
  { id: 'finance', label: 'Finance & Invoices', icon: ICONS.dashboard },
  { id: 'budget', label: 'Budget & Expenses', icon: ICONS.dashboard },
  { id: 'reports', label: 'Reports', icon: ICONS.dashboard },
  { id: 'notifications', label: 'Notifications', icon: ICONS.dashboard },
  { id: 'settings', label: 'Settings', icon: ICONS.dashboard },
];

/* Views grouped under one sidebar entry become tabs above the content. */
export const VIEW_GROUPS: { parent: View; tabs: { id: View; label: string }[] }[] = [
  { parent: 'courses', tabs: [{ id: 'courses', label: 'Courses & Programs' }, { id: 'batches', label: 'Batches' }] },
  { parent: 'students', tabs: [{ id: 'students', label: 'Students' }, { id: 'enrollments', label: 'Enrollments' }, { id: 'trainers', label: 'Trainers' }] },
  { parent: 'classroom', tabs: [{ id: 'classroom', label: 'Classroom' }, { id: 'practical', label: 'Practical / Outdoor' }, { id: 'attendance', label: 'Attendance' }, { id: 'logbook', label: 'Digital Logbook' }] },
  { parent: 'assessments', tabs: [{ id: 'assessments', label: 'Assessments' }, { id: 'competencies', label: 'Competencies' }, { id: 'certificates', label: 'Certificates' }] },
  { parent: 'finance', tabs: [{ id: 'finance', label: 'Invoices & Payments' }, { id: 'budget', label: 'Budget & Expenses' }] },
  { parent: 'reports', tabs: [{ id: 'reports', label: 'Reports' }, { id: 'notifications', label: 'Notifications' }] },
];

export const GROUPED_VIEW_PARENT: Partial<Record<View, View>> = Object.fromEntries(
  VIEW_GROUPS.flatMap(g => g.tabs.map(t => [t.id, g.parent])),
) as Partial<Record<View, View>>;

/* ─── Server persistence (reuse destination pattern) ─── */
export function useTrainingDataset<T extends { id: string }>(table: string, initial: T[] = []) {
  const [rows, setRows] = useState<T[]>(initial);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = (attempt = 0): void => {
      apiFetch(`/api/data?table=${encodeURIComponent(table)}`)
        .then(r => {
          if (r.status === 401 && attempt < 3) { setTimeout(() => load(attempt + 1), 1500); return null; }
          return r.ok ? r.json() : null;
        })
        .then((d: unknown) => {
          if (cancelled) return;
          if (Array.isArray(d)) setRows(decodeRows<T>(d as Record<string, unknown>[]));
          else if (d && typeof d === 'object' && 'error' in (d as Record<string, unknown>)) setError(String((d as Record<string, unknown>).error));
          setHydrated(true);
        })
        .catch(() => { if (!cancelled) { setError('Could not reach the data service'); setHydrated(true); } });
    };
    load();
    return () => { cancelled = true; };
  }, [table]);
  const pushRow = useCallback((row: T) => {
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table, data: row }) }).catch(() => {});
  }, [table]);
  return { rows, setRows, hydrated, error, pushRow, table };
}

export interface Dataset<T extends { id: string }> {
  rows: T[];
  setRows: React.Dispatch<React.SetStateAction<T[]>>;
  pushRow: (row: T) => void;
  mutateField: (id: string, patch: Partial<T>) => void;
  deleteRow: (id: string) => Promise<boolean>;
}

export function makeDataset<T extends { id: string }>(table: string): Dataset<T> {
  const ds = useTrainingDataset<T>(table, []);
  const mutateField = useCallback((id: string, patch: Partial<T>) => {
    ds.setRows(prev => prev.map(r => (r as { id: string }).id === id ? { ...r, ...patch } : r));
    const row = ds.rows.find(r => (r as { id: string }).id === id);
    if (row) ds.pushRow({ ...row, ...patch });
  }, [ds]);
  const deleteRow = useCallback(async (id: string) => {
    const res = await apiFetch(`/api/data?table=${encodeURIComponent(table)}&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) ds.setRows(prev => prev.filter(r => (r as { id: string }).id !== id));
    return res.ok;
  }, [table, ds]);
  return { rows: ds.rows, setRows: ds.setRows, pushRow: ds.pushRow, mutateField, deleteRow };
}

/* ─── Datasets aggregate ─── */
export interface TrainingDatasets {
  courses: Dataset<TrainingCourse>;
  batches: Dataset<TrainingBatch>;
  students: Dataset<Student>;
  trainers: Dataset<Trainer>;
  enrollments: Dataset<Enrollment>;
  classroom: Dataset<ClassroomSession>;
  practical: Dataset<PracticalSession>;
  attendance: Dataset<AttendanceRecord>;
  logbook: Dataset<LogbookEntry>;
  assessments: Dataset<Assessment>;
  assessmentResults: Dataset<AssessmentResult>;
  competencies: Dataset<Competency>;
  studentCompetencies: Dataset<StudentCompetency>;
  certificates: Dataset<Certificate>;
  materials: Dataset<TrainingMaterial>;
  invoices: Dataset<TrainingInvoice>;
  payments: Dataset<TrainingPayment>;
  expenses: Dataset<TrainingExpense>;
  budgets: Dataset<TrainingBudget>;
  notifications: Dataset<TrainingNotification>;
  auditLog: Dataset<TrainingAuditEntry>;
  settings: Dataset<TrainingSettings>;
}

/* ─── Context ─── */
export interface TrainingCtx {
  currentUser: { username?: string; name?: string; role?: string; dept?: string } | null;
  isAdmin: boolean;
  isTrainer: boolean;
  isFinance: boolean;
  isManagement: boolean;
  isStudent: boolean;
  canEdit: boolean;
  canApprove: boolean;
  canFinance: boolean;
}
export const TrainingContext = React.createContext<TrainingCtx | null>(null);
export const useTraining = (): TrainingCtx => {
  const ctx = useContext(TrainingContext);
  if (!ctx) throw new Error('useTraining must be used within TrainingProvider');
  return ctx;
};

/* ─── Audit / notification helpers ─── */
export function auditEntry(entityType: string, entityId: string, action: string, actor: string, details: string): TrainingAuditEntry {
  return { id: uid(), entityType, entityId, action, actor, details, createdDate: nowStr() };
}
export function notify(recipientId: string, recipientType: string, category: string, title: string, message: string, link = ''): TrainingNotification {
  return { id: uid(), recipientId, recipientType, category, title, message, link, read: 0, createdDate: nowStr() };
}

/* ─── Permission helpers ─── */
export function canManageTraining(role?: string, dept?: string): boolean {
  return role === 'Super Admin' || role === 'Manager' || dept === 'Training';
}
export function canFinanceTraining(role?: string, dept?: string): boolean {
  return role === 'Super Admin' || role === 'Manager' || dept === 'Finance';
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="form-group"><label className="form-label">{label}</label>{children}</div>;
}
export function downloadCsv(name: string, rows: (string | number)[][]): void {
  if (typeof document === 'undefined') return;
  const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

/* ─── UI primitives (re-export from destination shared) ─── */
export {
  Modal, Panel, Kpi, Toolbar, EmptyRow, Pager, usePaged, EvBadge, thStyle, tdStyle, sum,
} from '@/components/modules/destination/shared';

/* ─── Register table (shared ERP DataTable) ─── */
export { DataTable } from '@/components/ui/DataTable';
export type { DataTableColumn } from '@/components/ui/DataTable';

/* ─── countPending ─── */
export function countPendingApprovals(d: TrainingDatasets): number {
  return d.logbook.rows.filter(l => l.status === 'Submitted' || l.status === 'In Review').length
    + d.certificates.rows.filter(c => c.status === 'Pending').length
    + d.enrollments.rows.filter(e => e.status === 'Pending').length
    + d.assessments.rows.filter(a => a.status === 'Scheduled').length;
}
