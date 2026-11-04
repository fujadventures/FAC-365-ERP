'use client';
import { useEffect, useMemo, useState } from 'react';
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
export default function AttendanceCenter({ attendance, hrEmployees, leaveRequests, deptNames, isHRAdmin, currentUser, onRecordsChanged }: {
  attendance: AttendanceRecord[];
  hrEmployees: Employee[];
  leaveRequests: LeaveRequest[];
  deptNames: string[];
  isHRAdmin: boolean;
  currentUser: { id?: string; name?: string; role?: string; dept?: string } | null;
  onRecordsChanged: () => void;   // bumps the shared reload key in HR.tsx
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

  /* Self-service scoping: admins/managers see all; regular employees see their own. */
  const ownEmpId = useMemo(() => {
    if (isHRAdmin) return undefined;   // includes Super Admin / HR department / Manager
    const cu = hrEmployees.find(e => e.id === currentUser?.id || e.name === currentUser?.name);
    return cu ? cu.id : undefined;
  }, [isHRAdmin, hrEmployees, currentUser]);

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
    if (t === 'dashboard') {
      return <DashboardView rows={attendance} employees={hrEmployees} leaves={leaveRequests} policy={policy} today={today} />;
    }
    if (t === 'daily') {
      return <DailyView
        rows={attendance} employees={hrEmployees} leaves={leaveRequests} policy={policy}
        date={dailyDate} onDateChange={setDailyDate} deptNames={deptNames}
        isHRAdmin={isHRAdmin} canCorrect={isHRAdmin} onRowsChanged={onRecordsChanged} />;
    }
    if (t === 'weekly') {
      return <WeeklyView
        rows={attendance} employees={hrEmployees} leaves={leaveRequests} policy={policy}
        weekOf={weekOf} onWeekOfChange={setWeekOf} deptNames={deptNames} canCorrect={isHRAdmin} />;
    }
    if (t === 'monthly') {
      return <MonthlyView
        rows={attendance} employees={hrEmployees} leaves={leaveRequests} policy={policy}
        month={month} onMonthChange={setMonth} deptNames={deptNames} canCorrect={isHRAdmin} />;
    }
    if (t === 'yearly') {
      return <YearlyView
        rows={attendance} employees={hrEmployees} leaves={leaveRequests} policy={policy}
        year={year} onYearChange={setYear} deptNames={deptNames} canCorrect={isHRAdmin} />;
    }
    return <CalendarView
      rows={attendance} employees={hrEmployees} leaves={leaveRequests} policy={policy}
      cursor={calendarCursor} onCursorChange={setCalendarCursor} deptNames={deptNames}
      isHRAdmin={isHRAdmin} canCorrect={isHRAdmin} ownEmpId={ownEmpId} />;
  };

  const syncSource = sync?.device?.ok ? 'device + cloud' : sync?.last?.ok ? 'cloud' : 'never';

  return (
    <>
      {/* header: tabs + sync status */}
      <ViewFrame>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div style={{ display: 'flex', gap: 0, flexWrap: 'wrap' }}>
            {TABS.map((t, i) => (
              <button key={t.id} className="btn-outline" onClick={() => setTab(t.id)}
                style={{
                  fontSize: 11, padding: '5px 14px',
                  borderRadius: i === 0 ? '8px 0 0 8px' : i === TABS.length - 1 ? '0 8px 8px 0' : 0,
                  borderRight: i < TABS.length - 1 ? 'none' : undefined,
                  background: tab === t.id ? '#005172' : undefined,
                  color: tab === t.id ? '#fff' : undefined,
                }}>
                {t.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 10, color: 'var(--text-sub)' }}>
              sync {syncSource}
              {!isHRAdmin && ownEmpId ? ' · own records' : ''}
            </span>
            {isHRAdmin && (
              <button className="btn-outline" style={{ fontSize: 11, padding: '4px 10px' }} disabled={syncBusy} onClick={runSync}>
                ⟳ {syncBusy ? 'Syncing…' : 'Sync BioCloud + Device'}
              </button>
            )}
          </div>
        </div>
        {syncMsg && (
          <div style={{ fontSize: 11, padding: '6px 12px', borderRadius: 8, marginBottom: 10,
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
    </>
  );
}

/* A compact header wrapper so the tabs bar sits on the card skin. */
function ViewFrame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="card" style={{ padding: '12px 16px', marginBottom: 12 }}>{children}</div>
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
      <button className="btn-outline" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => setOpen(!open)}>
        {open ? '▲' : '▼'} Attendance policy
      </button>
      {open && (
        <div className="card" style={{ padding: 12, marginTop: 6 }}>
          <div className="card-title">Configured attendance policy</div>
          <table style={{ fontSize: 11, borderCollapse: 'collapse' }}>
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '4px 16px 4px 0', fontWeight: 600 }}>{k}</td>
                  <td style={{ padding: '4px 0' }}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 9, color: 'var(--text-sub)', marginTop: 6 }}>
            Values are managed in Settings by administrators (keys attend*); all five views recalculate from them.
          </div>
        </div>
      )}
    </div>
  );
}
