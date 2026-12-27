import { getDb, saveDb } from '@/lib/db';
import { NAV_ITEMS } from '@/data/constants';

/**
 * Centralized module registry. Single source of truth for which ERP modules
 * exist, whether they are enabled, how they are labelled/ordered, and who may
 * access them. Seeded once from NAV_ITEMS, then managed via the Admin Panel.
 * Disabling a module NEVER deletes its data.
 */
const TABLE = 'module_registry';

// Which React view renders each module id (advisory metadata for the panel).
const COMPONENT_MAP: Record<string, string> = {
  dashboard: 'ManagerDashboard',
  administration: 'Administration',
  strategy: 'StrategyPlatform',
  finance: 'Finance',
  hr: 'HR',
  assets: 'Assets',
  adventure: 'Adventure',
  marketing: 'Marketing',
  events: 'EventManagement',
  it: 'IT',
  exploration: 'Exploration',
  destination: 'Destination',
  training: 'Training',
  projects: 'Projects',
  services: 'Services',
  requests: 'Organization',
  'employee-strategy': 'EmployeeStrategy',
  'employee-grievances': 'HrEmployeeRelations',
  'hr-announcements': 'HrEmployeeRelations',
  designers: 'Designers',
  photographers: 'Photographers',
  kpi: 'Organization',
  'work-report': 'WorkReport',
  'my-work-reports': 'MyWorkReports',
  'my-job': 'MyJobPage',
  'my-training': 'MyTraining',
  'my-budget': 'BudgetPage',
  'approvals-inbox': 'Organization',
  delegations: 'Organization',
  'services-catalogue': 'Organization',
  'department-status': 'Organization',
  planner: 'My Tasks & Daily Work',
  journeys: 'MyJourneysPage',
  calendar: 'MyCalendarPage',
  notifications: 'UpdatesPage',
  procurement: 'Procurement',
  accounting: 'Accounting',
  'lpo-system': 'LPOSystem',
  'client-experience': 'SurveyBuilder',
  reports: 'Organization',
  'budget-management': 'Organization',
  'document-management': 'Documents',
  'official-letters': 'OfficialLetters',
  'admin-panel': 'AdminPanel',
  vat: 'VATCompliance',
  payroll: 'PayrollWPS',
  crm: 'CRMPipeline',
};

// Modules that must never be disabled (essential operations / dependencies).
export const CORE_MODULES = ['dashboard', 'administration', 'it', 'finance', 'hr'];

export interface ModuleRow {
  id: string;
  label: string;
  labelAr: string;
  icon: string;
  color: string;
  groupName: string;
  orderIdx: number;
  enabled: boolean;
  accessRoles: string[];
  accessDepts: string[];
  componentKey: string;
  isCore: boolean;
}

export const EDITABLE_MODULE_FIELDS = [
  'label', 'labelAr', 'icon', 'color', 'groupName', 'orderIdx',
  'enabled', 'accessRoles', 'accessDepts',
] as const;

function parseList(s: unknown): string[] {
  try {
    const a = JSON.parse(String(s || '[]'));
    return Array.isArray(a) ? a.map(String) : [];
  } catch { return []; }
}

function toRow(o: Record<string, unknown>): ModuleRow {
  return {
    id: String(o.id || ''),
    label: String(o.label || ''),
    labelAr: String(o.labelAr || ''),
    icon: String(o.icon || ''),
    color: String(o.color || '#005172'),
    groupName: String(o.groupName || 'main'),
    orderIdx: Number(o.orderIdx ?? 0),
    enabled: Number(o.enabled) === 1 || o.enabled === true,
    accessRoles: parseList(o.accessRoles),
    accessDepts: parseList(o.accessDepts),
    componentKey: String(o.componentKey || ''),
    isCore: Number(o.isCore) === 1 || o.isCore === true,
  };
}

async function ensureSeeded(): Promise<void> {
  const db = await getDb();
  let count = 0;
  try {
    const r = db.exec(`SELECT COUNT(*) FROM ${TABLE}`);
    count = r.length ? Number(r[0].values[0][0]) : 0;
  } catch { return; }
  // Always run INSERT OR IGNORE below so modules added to NAV_ITEMS later are
  // picked up without overwriting admin edits (existing rows are untouched).

  const now = new Date().toISOString();
  let idx = 0;
  for (const item of NAV_ITEMS) {
    const entries: { id: string; label: string; labelAr: string; icon: string; color: string }[] = [
      { id: item.id, label: item.label, labelAr: item.labelAr, icon: item.icon, color: item.color },
      ...(item.children || []).map(c => ({ id: c.id, label: c.label, labelAr: c.labelAr, icon: c.icon, color: item.color })),
    ];
    for (const e of entries) {
      const comp = COMPONENT_MAP[e.id] || '';
      // Modules with no rendering component are disabled so navigation never
      // exposes a control that does nothing.
      const enabled = comp ? 1 : 0;
      const isCore = CORE_MODULES.includes(e.id) ? 1 : 0;
      try {
        db.run(
          `INSERT OR IGNORE INTO ${TABLE}
           (id,label,labelAr,icon,color,groupName,orderIdx,enabled,accessRoles,accessDepts,componentKey,isCore,updatedAt)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [e.id, e.label, e.labelAr, e.icon, e.color, item.group, idx, enabled, '[]', '[]', comp, isCore, now]
        );
        // Old installations registered some working routes as empty placeholders.
        // Keep the enabled setting for rows that already had a component.
        if (comp) {
          db.run(`UPDATE ${TABLE} SET componentKey = ?, enabled = 1, updatedAt = ?
            WHERE id = ? AND COALESCE(componentKey, '') = ''`, [comp, now, e.id]);
        }
      } catch (err) { console.error('[module-registry] seed row failed', e.id, err); }
      idx += 1;
    }
  }
  saveDb();
}

export async function listModules(): Promise<ModuleRow[]> {
  await ensureSeeded();
  const db = await getDb();
  const rows: ModuleRow[] = [];
  try {
    const res = db.exec(`SELECT * FROM ${TABLE} ORDER BY orderIdx ASC`);
    if (res.length) {
      const cols = res[0].columns;
      for (const v of res[0].values) {
        const o: Record<string, unknown> = {};
        cols.forEach((c, i) => { o[c] = v[i]; });
        rows.push(toRow(o));
      }
    }
  } catch (e) { console.error('[module-registry] list failed', e); }
  return rows;
}

export async function getModule(id: string): Promise<ModuleRow | null> {
  const all = await listModules();
  return all.find(m => m.id === id) || null;
}

export async function getEnabledModuleIds(): Promise<string[]> {
  const all = await listModules();
  return all.filter(m => m.enabled).map(m => m.id);
}

export interface ModuleUpdateResult { ok: boolean; error?: string; module?: ModuleRow }

export async function updateModule(id: string, patch: Record<string, unknown>): Promise<ModuleUpdateResult> {
  await ensureSeeded();
  const current = await getModule(id);
  if (!current) return { ok: false, error: 'Module not found' };

  const clean: Record<string, unknown> = {};
  for (const f of EDITABLE_MODULE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(patch, f)) clean[f] = patch[f];
  }
  if (!Object.keys(clean).length) return { ok: false, error: 'No editable fields provided' };

  // Never silently disable a critical module.
  if ('enabled' in clean && (clean.enabled === false || clean.enabled === 0 || clean.enabled === 'false')) {
    if (current.isCore) return { ok: false, error: `${current.label} is a core module and cannot be disabled.` };
  }

  const db = await getDb();
  const sets: string[] = [];
  const params: (string | number)[] = [];
  for (const [k, v] of Object.entries(clean)) {
    sets.push(`"${k}" = ?`);
    if (k === 'enabled') params.push(v === true || v === 1 || v === 'true' || v === '1' ? 1 : 0);
    else if (k === 'orderIdx') params.push(Number(v) || 0);
    else if (k === 'accessRoles' || k === 'accessDepts') params.push(JSON.stringify(Array.isArray(v) ? v.map(String) : []));
    else params.push(String(v == null ? '' : v));
  }
  sets.push('"updatedAt" = ?');
  params.push(new Date().toISOString());
  params.push(id);

  try {
    db.run(`UPDATE ${TABLE} SET ${sets.join(', ')} WHERE id = ?`, params);
    saveDb();
    return { ok: true, module: (await getModule(id)) || undefined };
  } catch (e) {
    console.error('[module-registry] update failed', e);
    return { ok: false, error: 'Update failed' };
  }
}
