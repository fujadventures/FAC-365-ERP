import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { authenticateCsrf } from '@/lib/auth';
import { LEGACY_PASSWORD_HASHES } from '@/lib/legacy-users';

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin']);
  if (auth instanceof NextResponse) return auth;
  // Seeding writes demo rows and is destructive on a populated database.
  // It is opt-in only and never runnable on production by accident.
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED_IN_PRODUCTION !== '1') {
    return NextResponse.json({ error: 'Seeding is disabled in production.' }, { status: 403 });
  }
  if (process.env.ALLOW_SEED !== '1') {
    return NextResponse.json(
      { error: 'Seeding is disabled. Set ALLOW_SEED=1 in the server environment to enable it.' },
      { status: 403 },
    );
  }
  try {
    const db = await getDb();
    if (process.env.ALLOW_SEED_FORCE !== '1') {
      const probe = db.exec('SELECT COUNT(*) AS n FROM employees');
      const existing = Number(probe[0]?.values?.[0]?.[0] ?? 0);
      if (existing > 0) {
        return NextResponse.json(
          { error: 'Database already contains employees. Seeding refused; set ALLOW_SEED_FORCE=1 to overwrite demo data.' },
          { status: 409 },
        );
      }
    }

    // Employees
    const { EMPLOYEES } = await import('@/data/employees');
    for (const e of EMPLOYEES) {
      const accessLevel = e.access && typeof e.access === 'object' ? JSON.stringify(e.access) : '';
      db.run(`INSERT OR REPLACE INTO employees (id, name, email, phone, dept, role, employeeId, designation, joinDate, status, avatar, accessLevel, skills, emergencyContact, nationality)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [e.id, e.name, e.email, e.phone, e.dept, e.role, e.id, e.role, e.join, e.status, '', accessLevel, '', '', e.nationality]);
    }

    // Users
    const { USERS } = await import('@/data/users');
    for (const u of USERS) {
      // Never seed plaintext passwords. Reuse the server-only bcrypt hashes
      // so the demo accounts can still sign in after a fresh seed.
      db.run(`INSERT OR REPLACE INTO users (id, username, name, email, role, avatar, dept, password) VALUES (?,?,?,?,?,?,?,?)`,
        [u.id, u.username, u.name, u.email, u.role, u.avatar, u.dept || '', LEGACY_PASSWORD_HASHES[u.username] || '']);
    }

    // Permits
    const { INITIAL_PERMITS } = await import('@/data/permits');
    for (const p of INITIAL_PERMITS) {
      db.run(`INSERT OR REPLACE INTO permits (id, type, category, company, status, expiryDate, revenue, invoice)
        VALUES (?,?,?,?,?,?,?,?)`,
        [p.id, p.type, p.cat, p.company, p.status, p.expiry, p.revenue, p.invoice]);
    }

    // Assets
    const { INITIAL_ASSETS } = await import('@/data/assets');
    for (const a of INITIAL_ASSETS) {
      db.run(`INSERT OR REPLACE INTO assets (id, name, cat, subcat, dept, location, status, condition, value, purchaseDate, purchaseCost, supplier, warranty, assignedTo, assignedEmp, qty, unit, minStock, lastMaint, nextMaint, maintInterval, notes, image, qrData, usageCount, lastInspected, safetyExpiry, safetyCertStatus)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [a.id, a.name, a.cat, a.subcat || '', a.dept || '', a.location || '', a.status, a.condition, a.value || 0, a.purchaseDate || '', a.purchaseCost || 0, a.supplier || '', a.warranty || '', a.assignedTo || '', a.assignedEmp || '', a.qty || 1, a.unit || 'unit', a.minStock || 0, a.lastMaint || '', a.nextMaint || '', a.maintInterval || 0, a.notes || '', a.image || '', a.qrData || '', a.usageCount || 0, a.lastInspected || '', a.safetyExpiry || '', a.safetyCertStatus || '']);
    }

    // Strategy
    const { STRATEGY_GOALS, STRATEGY_INITIATIVES, STRATEGY_KPIS } = await import('@/data/strategy');
    for (const g of STRATEGY_GOALS) {
      db.run(`INSERT OR REPLACE INTO strategy_goals (id, title, desc, owner, ownerDept, startDate, endDate, status, progress, priority, createdAt, updatedAt, departmentId, alignment)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [g.id, g.title, g.description || '', g.owner, g.ownerDept || '', g.startDate, g.endDate, g.status, g.progress || 0, g.priority || 'Medium', g.createdAt || '', g.updatedAt || '', g.departmentId || '', g.alignment || '']);
    }
    for (const i of STRATEGY_INITIATIVES) {
      db.run(`INSERT OR REPLACE INTO strategy_initiatives (id, goalId, name, desc, lead, department, budget, spent, startDate, endDate, status, progress, priority)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [i.id, i.goalId || '', i.name, i.description || '', i.lead, i.department || '', i.budget || 0, i.spent || 0, i.startDate || '', i.endDate || '', i.status, i.progress || 0, i.priority || 'Medium']);
    }
    for (const k of STRATEGY_KPIS) {
      db.run(`INSERT OR REPLACE INTO strategy_kpis (id, name, goalId, targetValue, currentValue, unit, owner, ownerDept, frequency, trend, achievementPct, monthlyValues, months, year)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [k.id, k.name, k.goalId || '', k.targetValue || 0, k.currentValue || 0, k.unit || '', k.owner, k.ownerDept || '', k.frequency || 'Monthly', k.trend || 'stable', k.achievementPct || 0, JSON.stringify(k.monthlyValues || []), JSON.stringify(k.months || []), k.year || 2026]);
    }

    saveDb();
    return NextResponse.json({ success: true, message: 'Database seeded' });
  } catch (err) {
    console.error('Seed error:', err);
    return NextResponse.json({ success: false, message: 'Seed failed' }, { status: 500 });
  }
}
