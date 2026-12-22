import { getDb, saveDb } from '@/lib/db';
import { DEFAULT_LEAVE_POLICY, LEAVE_POLICY_KEYS } from '@/lib/leave-policy';

/**
 * Centralized, database-backed system settings (erp_settings key/value).
 * Values are stored as TEXT. Secrets must NOT be stored here in plaintext;
 * only non-sensitive configuration is kept in this table.
 */
const TABLE = 'erp_settings';

export type SettingsMap = Record<string, string>;

export const DEFAULT_SETTINGS: SettingsMap = {
  orgName: 'Fujairah Adventures Centre',
  appName: 'FAC 360 ERP',
  loginHeading: 'Welcome Back',
  currency: 'AED',
  timezone: 'Asia/Dubai',
  language: 'en',
  dateFormat: 'dd/MM/yyyy',
  fiscalYear: '',
  maintenanceMode: 'false',
  sessionTimeoutMin: '60',
  passwordMinLength: '8',
  paginationSize: '25',
  tableDensity: 'comfortable',
  emailNotifications: 'true',
  inAppNotifications: 'true',
  auditRetentionDays: '365',
  // ---- Project costing (Enter Price) ----
  projectDefaultVatPct: '5',
  projectExpenseCategories: 'Materials,Equipment,Labour,Subcontract,Travel,Permits,Consulting,Software,Logistics,Other',
  projectUomOptions: 'Unit,Hour,Day,kg,Litre,Metre,Sqm,Set,Package,Trip',
  projectBudgetWarnPct: '80',
  projectApprovalThreshold: '0',
  // ---- Project approval workflow (JSON string; see src/lib/project-workflow.ts) ----
  projectWorkflowConfig: '',
  // F2: approval SLA in calendar days used to compute approver due dates.
  projectApprovalSlaDays: '5',
  // Health rules (Projects > Settings).
  projectAtRiskPct: '10',
  projectEscalateDays: '3',
  // ---- Attendance policy (HR Attendance module; see src/lib/attendance.ts) ----
  attendWorkStart: '08:00',
  attendWorkEnd: '16:00',
  attendGraceMinutes: '15',
  attendWeekendDays: 'Sat,Sun',
  attendHalfDayMinutes: '240',
  attendStandardMinutes: '480',
  attendPublicHolidays: '',
  attendAbsentAfterMinutes: '30', // absence only once the workday end + buffer has passed
  // ---- Leave policy (HR Settings; default days granted per employee per year) ----
  leaveAnnualDays: String(DEFAULT_LEAVE_POLICY.annual),
  leaveSickDays: String(DEFAULT_LEAVE_POLICY.sick),
  leaveEmergencyDays: String(DEFAULT_LEAVE_POLICY.emergency),
  leaveUnpaidDays: String(DEFAULT_LEAVE_POLICY.unpaid),
};

/**
 * Settings safe to expose to any authenticated user (no admin role needed).
 * Used by the Project Management / Enter Price UI to avoid hardcoding
 * categories, VAT rates and budget thresholds.
 */
export const PUBLIC_SETTING_KEYS: (keyof SettingsMap)[] = [
  'currency',
  'projectDefaultVatPct',
  'projectExpenseCategories',
  'projectUomOptions',
  'projectBudgetWarnPct',
  'projectApprovalThreshold',
  'projectWorkflowConfig',
  'projectApprovalSlaDays',
  'projectAtRiskPct',
  'projectEscalateDays',
  // Attendance policy (read by the HR Attendance module for calculations)
  'attendWorkStart', 'attendWorkEnd', 'attendGraceMinutes', 'attendWeekendDays',
  'attendHalfDayMinutes', 'attendStandardMinutes', 'attendPublicHolidays',
  'attendAbsentAfterMinutes',
  // Leave policy (read by HR Settings and the entitlement form)
  ...Object.values(LEAVE_POLICY_KEYS),
];

export async function getPublicSettings(): Promise<SettingsMap> {
  const all = await getSettings();
  const out: SettingsMap = {};
  for (const k of PUBLIC_SETTING_KEYS) {
    if (k in all) out[k] = all[k];
  }
  return out;
}

export async function getSettings(): Promise<SettingsMap> {
  const db = await getDb();
  const out: SettingsMap = { ...DEFAULT_SETTINGS };
  try {
    const res = db.exec(`SELECT key, value FROM ${TABLE}`);
    if (res.length) {
      for (const row of res[0].values) {
        const k = String(row[0]);
        out[k] = row[1] == null ? '' : String(row[1]);
      }
    }
  } catch { /* table may not exist yet */ }
  return out;
}

export async function getSetting(key: string): Promise<string | null> {
  const all = await getSettings();
  return key in all ? all[key] : null;
}

export async function setSettings(entries: SettingsMap, by = 'system'): Promise<boolean> {
  const db = await getDb();
  try {
    const now = new Date().toISOString();
    for (const [key, value] of Object.entries(entries)) {
      if (!key || typeof key !== 'string') continue;
      // Guard against prototype pollution via crafted keys.
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      db.run(
        `INSERT INTO ${TABLE} (key, value, updatedAt, updatedBy) VALUES (?,?,?,?)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value, updatedAt=excluded.updatedAt, updatedBy=excluded.updatedBy`,
        [key, String(value == null ? '' : value), now, by]
      );
    }
    saveDb();
    return true;
  } catch (e) {
    console.error('[settings-store] save failed', e);
    return false;
  }
}

export async function setSetting(key: string, value: string, by = 'system'): Promise<boolean> {
  return setSettings({ [key]: value }, by);
}