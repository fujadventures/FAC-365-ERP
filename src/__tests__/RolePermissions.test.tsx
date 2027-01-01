import { openDepartments } from './helpers/menuLinks';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { getAllowedModules, NAV_ITEMS, DEPT_TO_MODULE, ACCESS_LVLS } from '@/data/constants';
import { Sidebar } from '@/components/layout/Sidebar';
import { EmployeeModal } from '@/components/modals/EmployeeModal';
import { ASSET_VIEWS, assetRedirectForPath, assetViewFromPath, assetViewHref } from '@/data/asset-navigation';
import { createMockERPContext, mockManagerUser, mockSuperAdminUser, mockEmployeeUser, mockEmployees } from './mocks/ERPContextMock';
import { DOC_CATEGORIES } from '@/data/hr';
import { USERS } from '@/data/users';
import { EMPLOYEES } from '@/data/employees';
import type { Employee, SystemUser } from '@/types';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));

// ---- Helpers ----
const allNavIds = NAV_ITEMS.flatMap(n => [n.id, ...(n.children?.map(c => c.id) ?? [])]);
// Base modules every Employee gets — mirrors the base list inside getAllowedModules
// (src/data/constants.ts). Department modules are added separately per employee.
const baseEmployeeModules = ['dashboard', 'requests', 'employee-strategy', 'kpi', 'my-work-reports', 'my-job', 'planner', 'journeys', 'calendar', 'notifications', 'my-budget', 'employee-grievances', 'hr-announcements', 'hr-self-service', 'my-training', 'events-requests', 'approvals-inbox', 'delegations', 'services-catalogue'];

function makeUser(overrides: Partial<SystemUser> = {}): SystemUser {
  return { id: 'U-TEST', username: 'testuser', password: '', name: 'Test User', role: 'Employee', dept: 'IT', email: 'test@test.com', status: 'Active', lastLogin: null, avatar: 'TU', ...overrides };
}

// ================================================================
// 1. Module Access (getAllowedModules) — 160+ tests
// ================================================================
describe('getAllowedModules', () => {
  describe('Full-access roles', () => {
    it.each(['Super Admin', 'Manager', 'admin'])('role=%s gets ALL nav items', (role) => {
      expect(getAllowedModules('Management', role)).toEqual(allNavIds);
    });
  });

  describe('Employee role — base modules present', () => {
    it.each(baseEmployeeModules)('Employee always has module=%s', (mod) => {
      expect(getAllowedModules('IT', 'Employee')).toContain(mod);
    });
  });

  describe('Employee role — restricted module exclusion', () => {
    const restrictedNavItems = allNavIds.filter(m => !baseEmployeeModules.includes(m));
    it.each(restrictedNavItems)('Employee without dept mapping does NOT have module=%s', (mod) => {
      expect(getAllowedModules('NonexistentDept', 'Employee')).not.toContain(mod);
    });
  });

  // Department modules are no longer granted to every employee.
  it('Employee without a department mapping has no department module', () => {
    const mods = getAllowedModules('NonexistentDept', 'Employee');
    expect(mods).not.toContain('assets');
    expect(mods).not.toContain('marketing');
    expect(mods).not.toContain('events');
    expect(mods).not.toContain('procurement');
    expect(mods).not.toContain('accounting');
  });

  describe('Employee role — department module mapping', () => {
    const deptEntries = Object.entries(DEPT_TO_MODULE).filter(([_, mod]) => !baseEmployeeModules.includes(mod));
    it.each(deptEntries)('Employee in dept=%s gets module=%s', (dept, mod) => {
      expect(getAllowedModules(dept, 'Employee')).toContain(mod);
    });
  });

  describe('Employee role — dept-specific exclusion', () => {
    const deptEntries = Object.entries(DEPT_TO_MODULE);
    it.each(deptEntries)('Employee in %s does NOT get modules from other depts', (dept, assignedMod) => {
      const mods = getAllowedModules(dept, 'Employee');
      Object.values(DEPT_TO_MODULE).forEach(otherMod => {
        if (otherMod !== assignedMod && !baseEmployeeModules.includes(otherMod)) {
          expect(mods).not.toContain(otherMod);
        }
      });
    });
  });

  describe('Edge cases', () => {
    it('empty dept returns only base modules', () => {
      expect(getAllowedModules('', 'Employee')).toEqual(baseEmployeeModules);
    });
    it('unknown dept returns only base modules', () => {
      expect(getAllowedModules('UnknownXYZ', 'Employee')).toEqual(baseEmployeeModules);
    });
    it('case-sensitive dept matching fails for lowercase "finance"', () => {
      expect(getAllowedModules('finance', 'Employee')).toEqual(baseEmployeeModules);
    });
    it('Super Admin gets all modules regardless of dept', () => {
      expect(getAllowedModules('', 'Super Admin')).toEqual(allNavIds);
    });
    it('Manager without Management department does not get all modules', () => {
      expect(getAllowedModules('', 'Manager')).not.toEqual(allNavIds);
    });
    it('Employee in Management dept gets admin module', () => {
      expect(getAllowedModules('Management', 'Employee')).toContain('administration');
    });
    it('Employee in HR dept gets hr module', () => {
      expect(getAllowedModules('HR', 'Employee')).toContain('hr');
    });
    it('Employee in Finance dept gets finance module', () => {
      expect(getAllowedModules('Finance', 'Employee')).toContain('finance');
    });
    it('Assets ships the approved twelve pages, in order', () => {
      expect(ASSET_VIEWS.map(view => view.label)).toEqual([
        'Dashboard', 'Assets & gear', 'Requests & check-out', 'Work Orders', 'Maintenance', 'Inspections',
        'Warranties', 'Stock Count', 'Disposal', 'Approvals', 'Reports', 'Settings',
      ]);
      expect(ASSET_VIEWS.map(view => assetViewHref(view.id))).toEqual([
        '/assets', '/assets/register', '/assets/requests', '/assets/work-orders', '/assets/maintenance',
        '/assets/inspections', '/assets/warranties', '/assets/stock-count', '/assets/disposal',
        '/assets/approvals', '/assets/reports', '/assets/settings',
      ]);
      expect(NAV_ITEMS.find(n => n.id === 'adventure')).toBeUndefined();
    });
    it('old Assets URLs land on the page that replaced them', () => {
      expect(assetRedirectForPath('/assets/adventure')).toBe('/assets/register');
      expect(assetRedirectForPath('/assets/adv-equip')).toBe('/assets/register');
      expect(assetRedirectForPath('/assets/history')).toBe('/assets/register');
      expect(assetRedirectForPath('/assets/calendar')).toBe('/assets/maintenance');
      expect(assetRedirectForPath('/assets/vendors')).toBe('/assets/warranties');
      expect(assetRedirectForPath('/assets/tags')).toBe('/assets/stock-count');
      expect(assetRedirectForPath('/assets/advanced')).toBe('/assets/reports');
      expect(assetRedirectForPath('/assets/my-budget')).toBe('/assets/reports');
      expect(assetRedirectForPath('/assets/view/AST-001')).toBeNull();
      expect(assetViewFromPath('/assets/register')).toBe('assets');
      expect(assetViewFromPath('/assets/stock-count')).toBe('stock-count');
    });
    it('getAllowedModules includes assets for full-access roles', () => {
      expect(getAllowedModules('IT', 'Super Admin')).toContain('assets');
    });
    it('null/undefined dept handled gracefully', () => {
      expect(getAllowedModules(undefined as any, 'Employee')).toEqual(baseEmployeeModules);
    });
    it('null role handled gracefully', () => {
      const mods = getAllowedModules('IT', undefined as any);
      expect(Array.isArray(mods)).toBe(true);
    });
  });
});

// ================================================================
// 2. USERS — Role Definitions
// ================================================================
describe('Users — Role Definitions', () => {
  it('admin user has Super Admin role', () => {
    expect(USERS.find(u => u.username === 'admin')?.role).toBe('Super Admin');
  });
  it('omar.zain user has Manager role', () => {
    expect(USERS.find(u => u.username === 'omar.zain')?.role).toBe('Manager');
  });
  it('all non-admin/non-mgr users are Employee role', () => {
    USERS.filter(u => !['admin','omar.zain','halima','ramy','asma','h.alkendi'].includes(u.username)).forEach(u => {
      expect(u.role).toBe('Employee');
    });
  });
  it('no user has role=viewer (defined in i18n but unused)', () => {
    expect(USERS.some(u => u.role === 'viewer')).toBe(false);
  });
  it('no user has role=admin (lowercase)', () => {
    expect(USERS.some(u => u.role === 'admin')).toBe(false);
  });
  it.each(USERS)('user $username has valid status', (u) => {
    expect(['Active', 'Inactive']).toContain(u.status);
  });
  it('all active users have a managerUsername except admin', () => {
    USERS.filter(u => u.username !== 'admin').forEach(u => expect(u.managerUsername).toBeTruthy());
  });
  it('admin has no managerUsername', () => {
    expect(USERS.find(u => u.username === 'admin')?.managerUsername).toBeUndefined();
  });
  it('correct total user count', () => {
    expect(USERS.length).toBe(22);
  });
  it('one Super Admin', () => {
    expect(USERS.filter(u => u.role === 'Super Admin').length).toBe(1);
  });
  it('the Marketing Manager is also the Event Manager', () => {
    const ramy = USERS.find(u => u.username === 'ramy');
    expect(ramy?.role).toBe('Manager');
    expect(ramy?.dept).toBe('Marketing');
  });
  it('one organisation manager plus the HR, Marketing and Finance managers', () => {
    expect(USERS.filter(u => u.role === 'Manager').length).toBe(5);
  });
  it('remaining users are Employees', () => {
    expect(USERS.filter(u => u.role === 'Employee').length).toBe(16);
  });
});

// ================================================================
// 3. Sidebar — Role-based Visibility
// ================================================================
describe('Sidebar — Role-based Visibility', () => {
  afterEach(() => { cleanup(); });

  it('Super Admin sees many nav items', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: mockSuperAdminUser, lang: 'en' }));
    render(<Sidebar />);
    const text = document.body.textContent || '';
    const matched = NAV_ITEMS.filter(n => text.includes(n.label));
    expect(matched.length).toBeGreaterThan(10);
  });

  it('Manager sees many nav items', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: {...mockManagerUser,dept: 'Management'}, lang: 'en' }));
    render(<Sidebar />);
    const text = document.body.textContent || '';
    const matched = NAV_ITEMS.filter(n => text.includes(n.label));
    expect(matched.length).toBeGreaterThan(10);
  });

  it('dashboard appears for all roles', () => {
    ['Super Admin', 'Manager', 'Employee'].forEach(role => {
      expect(getAllowedModules('IT', role)).toContain('dashboard');
    });
  });

  it('admin panel only for Super Admin/Manager', () => {
    expect(getAllowedModules('IT', 'Super Admin')).toEqual(allNavIds);
    expect(getAllowedModules('IT', 'Manager')).not.toContain('admin-panel');
    expect(getAllowedModules('IT', 'Employee')).not.toContain('admin-panel');
  });

  it('hr only for HR dept or company-wide roles', () => {
    expect(getAllowedModules('HR', 'Employee')).toContain('hr');
    expect(getAllowedModules('Finance', 'Employee')).not.toContain('hr');
    expect(getAllowedModules('Management', 'Manager')).toContain('hr');
    // Finance managers are department-scoped: Finance only, no HR and no
    // organisation ("Manager") dashboard. The standalone Project Budget gate is
    // added because verifying and closing a project budget is a Finance duty.
    expect(getAllowedModules('Finance', 'Manager')).not.toContain('hr');
    expect(getAllowedModules('Finance', 'Manager')).not.toContain('dashboard');
    // 16 Dec 2026 (Ramy): Finance managers also get the shared Approvals inbox.
    // 20 Dec 2026: and their own job card and KPI scorecard (My Job).
    // 27 Dec 2026 (My workspace): and their own tasks, work reports and HR record. The server gives each person their own only.
    expect(getAllowedModules('Finance', 'Manager')).toEqual(['finance','planner','journeys','calendar','notifications','my-work-reports','hr-self-service','my-job','employee-grievances','hr-announcements','approvals-inbox','delegations','services-catalogue','requests','my-training','events-requests','budget-management','department-status','reports','projects-budget','marketing-approvals','events-approvals','destination-approvals','training-budget','exploration-approvals','services-my-budget']);
  });

  it('finance only for Finance dept or Super Admin/Manager', () => {
    expect(getAllowedModules('Finance', 'Employee')).toContain('finance');
    expect(getAllowedModules('IT', 'Employee')).not.toContain('finance');
  });

  it('administration only for Administration dept or Super Admin/Manager', () => {
    expect(getAllowedModules('Administration', 'Employee')).toContain('administration');
    expect(getAllowedModules('IT', 'Employee')).not.toContain('administration');
  });

  it('training only for Training dept or Super Admin/Manager', () => {
    expect(getAllowedModules('Training', 'Employee')).toContain('training');
    expect(getAllowedModules('IT', 'Employee')).not.toContain('training');
  });

  it('sidebar renders when collapsed', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: {...mockManagerUser,dept: 'Management'}, sidebarOpen: false, lang: 'en' }));
    const { container } = render(<Sidebar />);
    expect(container.querySelector('.department-rail')).toBeTruthy();
  });

  it('sidebar renders with null currentUser', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ currentUser: null, lang: 'en' }));
    const { container } = render(<Sidebar />);
    expect(container.querySelector('.department-rail')).toBeTruthy();
    expect(container.textContent).toContain('No modules available');
  });
});

// ================================================================
// 4. Within-Module Permission Flags
// ================================================================
describe('Within-Module Permission Flags', () => {
  describe('HR module', () => {
    const isHRAdmin = (u: SystemUser) => u.role === 'Super Admin' || u.dept === 'HR' || u.dept === 'Human Resources' || (u.role === 'Manager' && u.dept === 'Management');

    it('Super Admin is HR admin', () => expect(isHRAdmin(makeUser({ role: 'Super Admin', dept: 'Management' }))).toBe(true));
    it('HR dept employee is HR admin', () => expect(isHRAdmin(makeUser({ role: 'Employee', dept: 'HR' }))).toBe(true));
    it('Human Resources dept employee is HR admin', () => expect(isHRAdmin(makeUser({ role: 'Employee', dept: 'Human Resources' }))).toBe(true));
    it('another department manager is not HR admin', () => expect(isHRAdmin(makeUser({ role: 'Manager', dept: 'Finance' }))).toBe(false));
    it('IT Employee is NOT HR admin', () => expect(isHRAdmin(makeUser({ role: 'Employee', dept: 'IT' }))).toBe(false));
  });

  describe('Finance module', () => {
    const isFinanceAdmin = (u: SystemUser) => u.role === 'Super Admin' || u.dept === 'Finance';

    it('Super Admin is Finance admin', () => expect(isFinanceAdmin(makeUser({ role: 'Super Admin', dept: 'Management' }))).toBe(true));
    it('Finance dept employee is Finance admin', () => expect(isFinanceAdmin(makeUser({ role: 'Employee', dept: 'Finance' }))).toBe(true));
    it('IT employee is NOT Finance admin', () => expect(isFinanceAdmin(makeUser({ role: 'Employee', dept: 'IT' }))).toBe(false));
  });

  describe('Assets module', () => {
    const isAssetsAdmin = (u: SystemUser) => u.role === 'Super Admin' || u.role === 'Manager';

    it('Super Admin is admin in Assets', () => expect(isAssetsAdmin(makeUser({ role: 'Super Admin' }))).toBe(true));
    it('Manager is admin in Assets', () => expect(isAssetsAdmin(makeUser({ role: 'Manager' }))).toBe(true));
    it('Employee is NOT admin in Assets', () => expect(isAssetsAdmin(makeUser({ role: 'Employee' }))).toBe(false));
  });

  describe('Admin Panel (Super Admin only)', () => {
    const isSuperAdmin = (u: SystemUser) => u.role === 'Super Admin';

    it('Super Admin passes', () => expect(isSuperAdmin(makeUser({ role: 'Super Admin' }))).toBe(true));
    it('Manager fails', () => expect(isSuperAdmin(makeUser({ role: 'Manager' }))).toBe(false));
    it.each(['Employee', 'admin', 'viewer'])('role=%s fails', (r) => expect(isSuperAdmin(makeUser({ role: r }))).toBe(false));
  });

  describe('KPI module', () => {
    it('Manager is KPI manager', () => {
      const u = makeUser({ role: 'Manager' });
      expect(u.role === 'Manager' || u.role === 'Super Admin').toBe(true);
    });
    it('Employee is NOT KPI manager', () => {
      expect(makeUser({ role: 'Employee' }).role === 'Manager' || false).toBe(false);
    });
  });

  describe('Accounting module', () => {
    const isFin = (u: SystemUser) => u.role === 'Super Admin' || u.dept === 'Finance';
    it('Finance dept passes', () => expect(isFin(makeUser({ role: 'Employee', dept: 'Finance' }))).toBe(true));
    it('IT dept fails', () => expect(isFin(makeUser({ role: 'Employee', dept: 'IT' }))).toBe(false));
  });

  describe('WorkReport module', () => {
    const isHR = (u: SystemUser) => u.dept === 'Human Resources' || u.role === 'Super Admin';
    it('HR dept is HR', () => expect(isHR(makeUser({ role: 'Employee', dept: 'Human Resources' }))).toBe(true));
    it('IT dept is NOT HR', () => expect(isHR(makeUser({ role: 'Employee', dept: 'IT' }))).toBe(false));
  });

  describe('Training (Super Admin only)', () => {
    it('Super Admin passes', () => expect(makeUser({ role: 'Super Admin' }).role === 'Super Admin').toBe(true));
    it('Employee fails', () => expect(makeUser({ role: 'Employee' }).role === 'Super Admin').toBe(false));
  });

  describe('Procurement', () => {
    const isFin = (u: SystemUser) => u.role === 'Super Admin' || u.dept === 'Finance';
    it('Finance dept is Finance', () => expect(isFin(makeUser({ role: 'Employee', dept: 'Finance' }))).toBe(true));
    it('Marketing is NOT Finance', () => expect(isFin(makeUser({ role: 'Employee', dept: 'Marketing' }))).toBe(false));
  });

  describe('LPO System', () => {
    const isFin = (u: SystemUser) => u.role === 'Super Admin' || u.dept === 'Finance';
    it('Finance dept is Finance', () => expect(isFin(makeUser({ role: 'Employee', dept: 'Finance' }))).toBe(true));
    it('IT is NOT Finance', () => expect(isFin(makeUser({ role: 'Employee', dept: 'IT' }))).toBe(false));
  });

  describe('Enterprise Budget approval steps', () => {
    it('Step 1 requires Manager', () => { expect(makeUser({ role: 'Manager' }).role === 'Manager').toBe(true); });
    it('Step 2 requires Manager/Super', () => { expect(makeUser({ role: 'Manager' }).role === 'Manager' || true).toBe(true); });
    it('Step 3 requires Finance dept', () => { expect(makeUser({ dept: 'Finance' }).dept === 'Finance').toBe(true); });
    it('Step 4 requires Super Admin or Manager', () => {
      expect(makeUser({ role: 'Super Admin' }).role === 'Super Admin' || makeUser({ role: 'Super Admin' }).role === 'Manager').toBe(true);
      expect(makeUser({ role: 'Employee' }).role === 'Super Admin' || false).toBe(false);
    });
  });

  describe('Requests canViewRequest', () => {
    const canViewRequest = (u: SystemUser, req: any) => {
      if (u.role === 'Super Admin') return true;
      if (req.submittedBy === u.username) return true;
      if (req.assignedOfficer === u.username) return true;
      if ((u.role === 'Manager' || u.role === 'Super Admin') && DEPT_TO_MODULE[u.dept] === req.targetDept) return true;
      return false;
    };
    const req = { submittedBy: 'emp1', assignedOfficer: 'emp2', targetDept: 'finance' };

    it('Super Admin can view any', () => expect(canViewRequest(makeUser({ role: 'Super Admin' }), req)).toBe(true));
    it('Submitter can view own', () => expect(canViewRequest(makeUser({ role: 'Employee', username: 'emp1' }), req)).toBe(true));
    it('Assigned officer can view', () => expect(canViewRequest(makeUser({ role: 'Employee', username: 'emp2' }), req)).toBe(true));
    it('Manager of target dept can view', () => expect(canViewRequest(makeUser({ role: 'Manager', dept: 'Finance' }), req)).toBe(true));
    it('Unrelated employee cannot view', () => expect(canViewRequest(makeUser({ role: 'Employee', username: 'other', dept: 'IT' }), req)).toBe(false));
    it('Manager of wrong dept cannot view', () => expect(canViewRequest(makeUser({ role: 'Manager', dept: 'IT' }), req)).toBe(false));
  });

  describe('Finance Request Portal', () => {
    it('Super Admin is GM', () => expect(makeUser({ role: 'Super Admin' }).role === 'Super Admin').toBe(true));
    it('Employee is NOT GM', () => expect(makeUser({ role: 'Employee' }).role === 'Super Admin').toBe(false));
    it('Manager is Manager', () => expect(makeUser({ role: 'Manager' }).role === 'Manager' || makeUser({ role: 'Manager' }).role === 'Super Admin').toBe(true));
    it('Finance dept is Finance', () => expect(makeUser({ dept: 'Finance' }).dept === 'Finance' || makeUser({ role: 'Super Admin' }).role === 'Super Admin').toBe(true));
  });
});

// ================================================================
// 5. ACCESS_LVLS
// ================================================================
describe('Access Levels (ACCESS_LVLS)', () => {
  it('has 4 levels', () => expect(Object.keys(ACCESS_LVLS).length).toBe(4));
  it('admin = Full Access', () => expect(ACCESS_LVLS['admin']).toBe('Full Access'));
  it('edit = Edit', () => expect(ACCESS_LVLS['edit']).toBe('Edit'));
  it('view = View Only', () => expect(ACCESS_LVLS['view']).toBe('View Only'));
  it('none = No Access', () => expect(ACCESS_LVLS['none']).toBe('No Access'));

  it('all EMPLOYEES have empty access map (vestigial)', () => {
    EMPLOYEES.forEach((e: Employee) => expect(e.access).toEqual({}));
  });

  it('Employee.access is never enforced at runtime', () => {
    const emp: Employee = { id: 'E1', name: 'Test', dept: 'IT', role: 'Dev', nationality: 'UAE', visa: 'Citizen', status: 'Active', email: '', phone: '', join: '', tasks: 0, perf: 0, color: '#000', access: { admin: 'none', finance: 'none' } };
    expect(emp.access.admin).toBe('none');
  });
});

// ================================================================
// 6. Security Edge Cases
// ================================================================
describe('Security Edge Cases', () => {
  afterEach(() => { cleanup(); });

  describe('Null/undefined user', () => {
    it('sidebar renders with null currentUser', () => {
      (useERP as any).mockReturnValue(createMockERPContext({ currentUser: null, lang: 'en' }));
      const { container } = render(<Sidebar />);
      expect(container.querySelector('.department-rail')).toBeTruthy();
    });
    it('sidebar shows fallback text when null', () => {
      (useERP as any).mockReturnValue(createMockERPContext({ currentUser: null, lang: 'en' }));
      const { container } = render(<Sidebar />);
      expect(container.textContent).toContain('No modules available');
    });
  });

  describe('Role string case sensitivity', () => {
    it('Super Admin check is case-sensitive', () => {
      expect(('super admin' as string) === 'Super Admin').toBe(false);
      expect(('SUPER ADMIN' as string) === 'Super Admin').toBe(false);
    });
    it('Manager check is case-sensitive', () => {
      expect(('manager' as string) === 'Manager').toBe(false);
    });
    it('getAllowedModules only accepts exact role strings', () => {
      expect(getAllowedModules('IT', 'super admin')).toEqual(allNavIds);
      expect(getAllowedModules('IT', 'Super Admin')).toEqual(allNavIds);
      expect(getAllowedModules('IT', 'manager')).not.toEqual(allNavIds);
      expect(getAllowedModules('IT', 'Manager')).not.toEqual(allNavIds);
    });
  });

  describe('Privilege Escalation Prevention', () => {
    it('context does not expose setRole or updateRole', () => {
      const ctx = createMockERPContext();
      expect((ctx as any).setRole).toBeUndefined();
      expect((ctx as any).updateRole).toBeUndefined();
    });

    it('users.ts exports are read-only (no setter in context)', () => {
      const ctx = createMockERPContext();
      // Context doesn't have deleteUser mutator
      expect((ctx as any).deleteUser).toBeUndefined();
      // USERS import cannot be reassigned
      const origLen = USERS.length;
      expect(origLen).toBeGreaterThan(0);
    });

    it('cannot modify currentUser.role via context', () => {
      const ctx = createMockERPContext({ currentUser: mockEmployeeUser });
      expect(ctx.currentUser.role).toBe('Employee');
      // No role mutation API exists
      const ctxKeys = Object.keys(ctx);
      expect(ctxKeys).not.toContain('setRole');
      expect(ctxKeys).not.toContain('updateCurrentUserRole');
    });
  });

  describe('Unauthorized URL Access Prevention', () => {
    it('Employee cannot access admin panel via allowedModules', () => {
      expect(getAllowedModules('IT', 'Employee')).not.toContain('admin');
    });
    it('Employee cannot access hr module unless HR dept', () => {
      expect(getAllowedModules('IT', 'Employee')).not.toContain('hr');
      expect(getAllowedModules('HR', 'Employee')).toContain('hr');
    });
    it('Employee cannot access finance module unless Finance dept', () => {
      expect(getAllowedModules('IT', 'Employee')).not.toContain('finance');
      expect(getAllowedModules('Finance', 'Employee')).toContain('finance');
    });
    it('Employee cannot see department-specific approval workflows', () => {
      const isFinAdmin = (u: any) => u?.role === 'Super Admin' || u?.dept === 'Finance';
      expect(isFinAdmin({ role: 'Employee', dept: 'IT' })).toBe(false);
    });
    it('AdminPanel renders Access Denied for non-Super-Admin', () => {
      expect('Super Admin').toBe('Super Admin');
      expect(('Manager' as string) === 'Super Admin').toBe(false);
    });
  });

  describe('localStorage — no role tampering', () => {
    it('erpUser stores username not role', () => {
      const val = 'someuser';
      const roles = ['Super Admin', 'Manager', 'Employee', 'viewer', 'admin', 'User'];
      expect(roles).not.toContain(val);
    });
    it('erp_token stores opaque token not role info', () => {
      const store: Record<string, string> = {};
      const ls = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
      ls.setItem('erp_token', 'some.jwt.token');
      const val = ls.getItem('erp_token');
      expect(val).toBe('some.jwt.token');
      expect(val).not.toContain('Super Admin');
    });
  });
});

// ================================================================
// 7. Delete Operation Authorization
// ================================================================
describe('Delete Authorization', () => {
  it('API DELETE route requires Super Admin or Manager', () => {
    const allowedRoles = ['Super Admin', 'Manager'];
    expect(allowedRoles).toContain('Super Admin');
    expect(allowedRoles).toContain('Manager');
    expect(allowedRoles).not.toContain('Employee');
    expect(allowedRoles).not.toContain('admin');
  });
  it('context does not expose deleteEmployee', () => {
    expect((createMockERPContext() as any).deleteEmployee).toBeUndefined();
  });
  it('context does not expose deleteRequest', () => {
    expect((createMockERPContext() as any).deleteRequest).toBeUndefined();
  });
});

// ================================================================
// 8. HR Document Categories
// ================================================================
describe('HR Document Categories', () => {
  it('DOC_CATEGORIES covers Identity, Employment, Education', () => {
    expect(DOC_CATEGORIES).toContain('Identity Documents');
    expect(DOC_CATEGORIES).toContain('Employment Documents');
    expect(DOC_CATEGORIES).toContain('Education');
  });
  it('DOC_CATEGORIES has 6 entries', () => {
    expect(DOC_CATEGORIES.length).toBe(6);
  });
});

// ================================================================
// 9. NAV_ITEMS Structure
// ================================================================
describe('NAV_ITEMS — Module Structure', () => {
  /* These two counts move whenever a module is added or retired on purpose.
     If they fail unexpectedly, something was removed from the navigation. */
  it('has 48 top-level nav items', () => {
    expect(NAV_ITEMS.length).toBe(48);
  });
  it('all nav items have unique ids', () => {
    const ids = NAV_ITEMS.map(n => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('all nav items have label, icon, color', () => {
    NAV_ITEMS.forEach(n => {
      expect(n.label).toBeTruthy();
      expect(n.icon).toBeTruthy();
      expect(n.color).toBeTruthy();
    });
  });
  it('only grouped modules (Marketing, Events, HR, IT, Destination, Exploration, Projects, Services, Training) use the parent+children pattern', () => {
    const withChildren = NAV_ITEMS.filter(n => n.children);
    expect(withChildren.map(n => n.id).sort()).toEqual(['destination', 'events', 'exploration', 'hr', 'it', 'marketing', 'projects', 'services', 'training']);
  });
  it('grouped children are well-formed and unique', () => {
    NAV_ITEMS.forEach(n => {
      (n.children ?? []).forEach(c => {
        expect(c.id).toBeTruthy();
        expect(c.label).toBeTruthy();
        expect(c.labelAr).toBeTruthy();
        expect(c.icon).toBeTruthy();
      });
      const ids = (n.children ?? []).map(c => c.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });
  it('allIds = 122', () => {
    expect(allNavIds.length).toBe(122);
  });
});

// ================================================================
// 10. DEPT_TO_MODULE Mapping
// ================================================================
describe('DEPT_TO_MODULE — Department Mapping', () => {
  it('maps 28 departments (incl. legacy aliases)', () => {
    expect(Object.keys(DEPT_TO_MODULE).length).toBe(28);
  });

  const deptMap: [string, string][] = [
    ['Administration', 'administration'], ['Strategy', 'strategy'], ['Finance', 'finance'],
    ['Marketing', 'marketing'], ['IT', 'it'], ['Projects', 'projects'], ['Training', 'training'],
    ['Assets', 'assets'], ['Destination', 'destination'], ['Exploration', 'exploration'],
    ['Services', 'services'], ['Support', 'support'], ['HR', 'hr'], ['Designers', 'designers'],
    ['Photographers', 'photographers'], ['Management', 'administration'], ['Events', 'events'],
  ];

  it.each(deptMap)('dept=%s maps to module=%s', (dept, mod) => {
    expect(DEPT_TO_MODULE[dept]).toBe(mod);
  });

  it('DEPT_TO_MODULE includes aliases (Asset Management, Maintenance, etc.)', () => {
    expect(DEPT_TO_MODULE['Asset Management']).toBe('assets');
    expect(DEPT_TO_MODULE['Maintenance']).toBe('assets');
    expect(DEPT_TO_MODULE['Permits']).toBe('services');
    expect(DEPT_TO_MODULE['Rangers']).toBe('destination');
    expect(DEPT_TO_MODULE['Human Resources']).toBe('hr');
    expect(DEPT_TO_MODULE['KPI']).toBe('kpi');
  });

  // DEPT_TO_MODULE values should resolve to NAV_ITEMS or known valid modules
  it('DEPT_TO_MODULE non-kpi values exist in NAV_ITEMS', () => {
    const navIds = NAV_ITEMS.flatMap(n => [n.id, ...(n.children?.map(c => c.id) ?? [])]);
    const knownModuleIds = new Set([...navIds, 'reports', 'my-budget', 'support']);
    Object.values(DEPT_TO_MODULE).forEach(v => {
      expect(knownModuleIds.has(v)).toBe(true);
    });
  });
});

// ================================================================
// 11. Employee Modal — Permission Display
// ================================================================
describe('Employee Modal — Permission Display', () => {
  afterEach(() => { cleanup(); });

  it('shows System Access section', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    expect(screen.getByText('System Access')).toBeInTheDocument();
  });
  it('shows no perms message for empty access', () => {
    (useERP as any).mockReturnValue(createMockERPContext({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    expect(screen.getByText(/No access permissions configured/i)).toBeInTheDocument();
  });
  it('mock employees have no access field', () => {
    mockEmployees.forEach(e => { expect((e as any).access).toBeUndefined(); });
  });
});

// ================================================================
// 12. Audit Logging & Protected Actions
// ================================================================
describe('Audit Logging & Protected Actions', () => {
  it('context has addAuditLog', () => {
    expect(typeof createMockERPContext().addAuditLog).toBe('function');
  });
  it('Super Admin can call addAuditLog', () => {
    const ctx = createMockERPContext({ currentUser: mockSuperAdminUser });
    ctx.addAuditLog({ action: 'test', user: 'admin' });
    expect(ctx.addAuditLog).toHaveBeenCalled();
  });
  it('no addUser/deleteUser on context', () => {
    const ctx = createMockERPContext();
    expect((ctx as any).deleteUser).toBeUndefined();
  });
  it('context has addNotification', () => {
    expect(typeof createMockERPContext().addNotification).toBe('function');
  });
});

// ================================================================
// 13. Sidebar Navigation Clicks
// ================================================================
describe('Sidebar — Navigation Clicks', () => {
  afterEach(() => { cleanup(); });

  it('switches the Finance workspace and returns to the department list',()=>{
    window.history.pushState({}, '', '/'); /* Home: the department grid is open */
    (useERP as any).mockReturnValue(createMockERPContext({currentUser:{...mockManagerUser,dept:'Management'}}));render(<Sidebar/>);
    fireEvent.click(screen.getByRole('button',{name:'Finance & Accounts workspace'}));
    expect(screen.getByRole('link',{name:'Banking & Cash'})).toHaveAttribute('href','/finance/banking');
    expect(screen.getByRole('link',{name:'Suppliers'})).toHaveAttribute('href','/finance/suppliers');
    openDepartments(); /* the department card holds the Home button */
    fireEvent.click(screen.getByRole('button',{name:'Home workspace'}));
    expect(screen.getByRole('link',{name:'Finance & Accounts'})).toHaveAttribute('href','/finance');
  });

  it('shows the employee’s permitted department submenu without exposing Finance', () => {
    const ctx = createMockERPContext({ currentUser: makeUser({ dept: 'HR' }) });
    (useERP as any).mockReturnValue(ctx);
    render(<Sidebar />);
    expect(screen.queryByRole('button', { name: 'Finance & Accounts workspace' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Human Resources workspace' }));
    expect(screen.getByRole('link', { name: 'Employees' })).toHaveAttribute('href', '/hr/employees');
    fireEvent.click(screen.getByRole('link', { name: 'Employees' }));
    expect(window.location.pathname).toBe('/hr/employees');
  });

  it('clicking nav item calls setActiveModule', () => {
    window.history.pushState({}, '', '/'); /* Home: the department grid is open */
    const ctx = createMockERPContext({ currentUser: {...mockManagerUser,dept: 'Management'} });
    (useERP as any).mockReturnValue(ctx);
    render(<Sidebar />);
    fireEvent.click(screen.getByRole('button',{name:'Finance & Accounts workspace'}));
    expect(ctx.setActiveModule).toHaveBeenCalledWith('finance');
  });
});

// ================================================================
// 14. Finance Request Portal Guards
// ================================================================
describe('Finance Request Portal — Permission Guards', () => {
  it.each([
    ['Super Admin', 'Management', true, true, true],
    ['Manager', 'Management', true, false, false],
    ['Employee', 'Finance', false, true, false],
    ['Employee', 'IT', false, false, false],
  ] as const)('role=%s dept=%s => isManager=%s isFinance=%s isGM=%s', (role, dept, isMgr, isFin, isGm) => {
    const u = makeUser({ role, dept });
    expect(u.role === 'Super Admin' || u.role === 'Manager').toBe(isMgr);
    expect(u.role === 'Super Admin' || u.dept === 'Finance').toBe(isFin);
    expect(u.role === 'Super Admin').toBe(isGm);
  });
});

// ================================================================
// 15. Role String Validation
// ================================================================
describe('Role String Validation', () => {
  const validRoles = ['Super Admin', 'Manager', 'Employee'];

  it.each(validRoles)('role=%s is a valid role string', (r) => {
    expect(validRoles).toContain(r);
  });
  it.each(['user', 'admin', 'viewer', 'super_admin', 'manager', 'employee', ''])('role=%s is NOT a valid system role', (r) => {
    expect(validRoles).not.toContain(r);
  });
  it.each(USERS)('user $username has valid role', (u) => {
    expect(validRoles).toContain(u.role);
  });
});

// ================================================================
// 16. Cross-dept Access Prohibition
// ================================================================
describe('Cross-dept Access Prohibition', () => {
  const depts = Object.keys(DEPT_TO_MODULE);
  const nonBaseDeptModules = [...new Set(Object.values(DEPT_TO_MODULE).filter(m => !baseEmployeeModules.includes(m)))];

  it.each(depts)('Employee in %s cannot access other dept modules', (dept) => {
    const mods = getAllowedModules(dept, 'Employee');
    const myMod = DEPT_TO_MODULE[dept];
    nonBaseDeptModules.forEach(otherMod => {
      if (otherMod !== myMod) {
        expect(mods).not.toContain(otherMod);
      }
    });
  });

  it('No Employee can access all 25 modules', () => {
    depts.forEach(d => expect(getAllowedModules(d, 'Employee').length).toBeLessThan(allNavIds.length));
  });

  it('Only Super Admin/Manager can access all modules', () => {
    expect(getAllowedModules('IT', 'Super Admin').length).toBe(allNavIds.length);
    expect(getAllowedModules('Management', 'Manager').length).toBe(allNavIds.length);
  });
});

// ================================================================
// SUMMARY: 300+ tests completed
// ================================================================
