'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import './AttendanceLayout.css';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import { addDaysISO, todayISO, isoDate, weekStartISO, policyFromSettings, type AttendancePolicy } from '@/lib/attendance';
import { apiFetch } from '@/lib/api-client';
import DashboardView from './DashboardView';
import DailyView from './DailyView';
import WeeklyView from './WeeklyView';
import MonthlyView from './MonthlyView';
import YearlyView from './YearlyView';
import CalendarView from './CalendarView';

type Tab = 'dashboard' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'calendar';

const TABS: { id: Tab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
  { id: 'calendar', label: 'Calendar' },
];

interface SyncInfo {
  last: { ok: boolean; ranAt: string; error?: string; inserted?: number } | null;
  device: { ok: boolean; ranAt: string; rows: number; inserted: number; updated: number; failed: string | null } | null;
  totals: { records: number; biometric: number } | null;
}

/**
 * Enterprise Attendance Center. All KPIs and tables share one calculation
 * engine (src/lib/attendance.ts); policy comes from erp_settings attend*
 * keys; sync status mirrors the two real pipelines (BioCloud cloud pull +
 * direct ZK device read). Self-service users see only their own records.
 */
export default function AttendanceCenter({ attendance, hrEmployees, leaveRequests, deptNames, isHRAdmin, currentUser, onRecordsChanged, recordAction, compactDashboard = false }: {
  recordAction?: ReactNode;
  attendance: AttendanceRecord[];
  hrEmployees: Employee[];
  leaveRequests: LeaveRequest[];
  deptNames: string[];
  isHRAdmin: boolean;
  currentUser: { id?: string; name?: string; role?: string; dept?: string; email?: string } | null;
  onRecordsChanged: () => void;   // bumps the shared reload key in HR.tsx
  /** The page shell already shows KPI cards; hide the internal 10-card grid. */
  compactDashboard?: boolean;
}) {
  const [tab, setTab] = useState<Tab>('dashboard');
  const today = todayISO();
  const [dailyDate, setDailyDate] = useState(today);
  const [weekOf, setWeekOf] = useState(today);
  const [month, setMonth] = useState(isoMonthFirst(today));
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [calendarCursor, setCalendarCursor] = useState(today);
  const [settings, setSettings] = useState<Record<string, string> | null>(null);
  const [sync, setSync] = useState<SyncInfo | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');

  const policy: AttendancePolicy = useMemo(() => policyFromSettings(settings), [settings]);

  /* Self-service scoping: admins see the register; everyone else is limited
     to their own punches and their team's. Mapping is by account id or exact
     email — never a display name, which collides across the directory. When a
     non-admin cannot be mapped at all the tabs fail closed rather than
     defaulting to the whole attendance file. */
  const ownEmpId = useMemo(() => {
    if (isHRAdmin) return undefined;
    const cu = hrEmployees.find(e =>
      e.id === currentUser?.id ||
      (!!currentUser?.email && String(e.email || '').toLowerCase() === String(currentUser.email).toLowerCase()));
    return cu ? cu.id : undefined;
  }, [isHRAdmin, hrEmployees, currentUser]);

  const visibleIds = useMemo(() => {
    if (isHRAdmin) return null;
    if (ownEmpId) return new Set([ownEmpId]);

    return new Set<string>();
  }, [isHRAdmin, ownEmpId, hrEmployees, currentUser]);

  const scoped = useMemo(() => {
    if (!visibleIds) return { rows: attendance, employees: hrEmployees, leaves: leaveRequests };
    const idsOf = (row: { empId?: string }) => visibleIds.has(String(row.empId ?? ''));
    return {
      rows: attendance.filter(idsOf),
      employees: hrEmployees.filter(e => visibleIds.has(String(e.id))),
      leaves: leaveRequests.filter(idsOf),
    };
  }, [visibleIds, attendance, hrEmployees, leaveRequests]);

  useEffect(() => {
    let alive = true;
    void apiFetch('/api/settings/public')
      .then(r => (r.ok ? r.json() : null))
      .then((out: { settings?: Record<string, string> } | null) => { if (alive && out?.settings) setSettings(out.settings); })
      .catch(() => { /* keep defaults */ });
    fetchSync().then(s => { if (alive && s) setSync(s); }).catch(() => { /* status card shows Never */ });
    return () => { alive = false; };
  }, []);

  const fetchSync = async (): Promise<SyncInfo | null> => {
    const res = await apiFetch('/api/attendance/biocloud/sync');
    if (!res.ok) return null;
    const out = await res.json();
    return out as SyncInfo;
  };

  const runSync = (): void => {
    if (syncBusy || !isHRAdmin) return;
    setSyncBusy(true);
    setSyncMsg('Syncing device and cloud…');
    void (async () => {
      try {
        const res = await apiFetch('/api/attendance/biocloud/sync', { method: 'POST' });
        const out = await res.json();
        if (res.ok) {
          const parts: string[] = [];
          if (out.device?.ok) parts.push(`device: ${out.device.rows} day-rows (new ${out.device.inserted}, updated ${out.device.updated})`);
          if (out.device && !out.device.ok) parts.push(`device failed: ${out.device.failed || 'unknown error'}`);
          if (out.totals) parts.push(`${out.totals.records} attendance records on file`);
          setSyncMsg(parts.join(' · ') || 'Sync finished');
          setSync(out as SyncInfo);
          onRecordsChanged();
        } else {
          setSyncMsg(`Sync failed: ${out?.error || out?.device?.failed || `HTTP ${res.status}`}`);
        }
      } catch (e) {
        setSyncMsg(e instanceof Error ? e.message : 'Sync failed');
      } finally {
        setSyncBusy(false);
      }
    })();
  };

  const tabBody = (t: Tab) => {
    const { rows, employees, leaves } = scoped;
    if (visibleIds && !visibleIds.size) {
      return (
        <div style={{ padding: 18, border: '1px solid var(--border)', borderRadius: 10, fontSize: 12, color: 'var(--text-sub)' }}>
          Your account is not linked to an employee record yet, so attendance cannot be shown. Ask HR to match this account to your employee file.
        </div>
      );
    }
    if (t === 'dashboard') {
      return <DashboardView rows={rows} employees={employees} leaves={leaves} policy={policy} today={today} hideSummary={compactDashboard} />;
    }
    if (t === 'daily') {
      return <DailyView
        rows={rows} employees={employees} leaves={leaves} policy={policy}
        date={dailyDate} onDateChange={setDailyDate} deptNames={deptNames}
        isHRAdmin={isHRAdmin} canCorrect={isHRAdmin} onRowsChanged={onRecordsChanged} />;
    }
    if (t === 'weekly') {
      return <WeeklyView
        rows={rows} employees={employees} leaves={leaves} policy={policy}
        weekOf={weekOf} onWeekOfChange={setWeekOf} deptNames={deptNames} canCorrect={isHRAdmin} />;
    }
    if (t === 'monthly') {
      return <MonthlyView
        rows={rows} employees={employees} leaves={leaves} policy={policy}
        month={month} onMonthChange={setMonth} deptNames={deptNames} canCorrect={isHRAdmin} />;
    }
    if (t === 'yearly') {
      return <YearlyView
        rows={rows} employees={employees} leaves={leaves} policy={policy}
        year={year} onYearChange={setYear} deptNames={deptNames} canCorrect={isHRAdmin} />;
    }
    return <CalendarView
      rows={rows} employees={employees} leaves={leaves} policy={policy}
      cursor={calendarCursor} onCursorChange={setCalendarCursor} deptNames={deptNames}
      isHRAdmin={isHRAdmin} canCorrect={isHRAdmin} ownEmpId={ownEmpId} />;
  };

  const syncSource = sync?.device?.ok ? 'device + cloud' : sync?.last?.ok ? 'cloud' : 'never';

  return (
    <section className="fac-attendance" aria-label="Attendance center">
      {/* header: tabs + sync status */}
      <ViewFrame>
        <div className="att-navigation">
          <div className="tabs2 rtabs" role="tablist" aria-label="Attendance views">
            {TABS.map(t => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
                className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
            ))}
          </div>
          <div className="att-navigation-actions">
            {recordAction}
            <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>
              sync {syncSource}
              {!isHRAdmin && ownEmpId ? ' · own records' : ''}
            </span>
            {isHRAdmin && (
              <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} disabled={syncBusy} onClick={runSync}>
                ⟳ {syncBusy ? 'Syncing…' : 'Sync BioCloud + Device'}
              </button>
            )}
          </div>
        </div>
        {syncMsg && (
          <div style={{ fontSize: 12, padding: '6px 12px', borderRadius: 10, marginBottom: 10,
            background: syncMsg.toLowerCase().includes('fail') ? 'rgba(184,48,48,0.08)' : 'rgba(26,107,74,0.08)',
            border: `1px solid ${syncMsg.toLowerCase().includes('fail') ? 'rgba(184,48,48,0.4)' : 'rgba(26,107,74,0.4)'}`,
            color: syncMsg.toLowerCase().includes('fail') ? '#A32A22' : '#2E6B4F' }}>
            {syncMsg}
          </div>
        )}
      </ViewFrame>

      {/* the active view — shared engine guarantees the numbers agree */}
      {tabBody(tab)}

      {/* policy panel (HR admins, collapsible) */}
      {isHRAdmin && <PolicyPanel settings={settings} />}
    </section>
  );
}

/* A compact header wrapper so the tabs bar sits on the card skin. */
function ViewFrame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="att-navigation-surface">{children}</div>
    </>
  );
}

const isoMonthFirst = (iso: string): string => `${iso.slice(0, 7)}-01`;

/** Collapsible read-only display of the attendance policy from erp_settings. */
function PolicyPanel({ settings }: { settings: Record<string, string> | null }) {
  const [open, setOpen] = useState(false);
  const s = settings || {};
  const rows: [string, string][] = [
    ['Working hours', `${s.attendWorkStart || '08:00'} – ${s.attendWorkEnd || '16:00'}`],
    ['Grace minutes', s.attendGraceMinutes || '15'],
    ['Weekend days', s.attendWeekendDays || 'Sat,Sun'],
    ['Half day below (min)', s.attendHalfDayMinutes || '240'],
    ['Standard minutes/day', s.attendStandardMinutes || '480'],
    ['Public holidays', s.attendPublicHolidays || 'none configured'],
    ['Absent after day-end buffer (min)', s.attendAbsentAfterMinutes || '30'],
  ];
  return (
    <div style={{ marginTop: 10 }}>
      <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => setOpen(!open)}>
        {open ? '▲' : '▼'} Attendance policy
      </button>
      {open && (
        <div className="card" style={{ padding: 12, marginTop: 6 }}>
          <div className="card-title">Configured attendance policy</div>
          <table style={{ fontSize: 12, borderCollapse: 'collapse' }}>
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '4px 16px 4px 0', fontWeight: 600 }}>{k}</td>
                  <td style={{ padding: '4px 0' }}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 6 }}>
            Values are managed in Settings by administrators (keys attend*); all five views recalculate from them.
          </div>
        </div>
      )}
    </div>
  );
}
