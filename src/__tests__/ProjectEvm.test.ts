import { describe, it, expect } from 'vitest';
import { computeEvm, evmHealth, portfolioEvm } from '@/lib/project-evm';

type TasksArg = Parameters<typeof computeEvm>[1];

describe('project EVM', () => {
  const today = '2026-10-27';
  // 100k budget project, perfectly linear plan, started 100 days ago, 200-day window
  const base = {
    id: 'P1',
    budget: 100_000,
    startDate: '2026-07-19',
    endDate: '2027-02-04',
  };

  it('perfect project: PV=EV=AC halfway ⇒ CPI=SPI=1', () => {
    const tasks: TasksArg = [{ id: 't1', estimatedHrs: 50, progress: 50, status: '' }];
    // Actual cost is never inferred from progress: supply the recorded spend.
    const m = computeEvm({ ...base, spent: 50_000 }, tasks, [], '2026-10-27');
    // window = 2026-07-19 → 2027-02-04 = 200 days; elapsed = 100 days ⇒ PV = 50k
    expect(m.pv).toBe(50_000);
    expect(m.ev).toBe(50_000);
    expect(m.ac).toBe(50_000);
    expect(m.cpi).toBe(1);
    expect(m.spi).toBe(1);
    expect(m.health).toBe('on-track');
    expect(m.eac).toBe(100_000);
    expect(m.vac).toBe(0);
  });

  it('over cost, behind schedule ⇒ reflects in CPI/SPI and EAC', () => {
    const tasks: TasksArg = [{ id: 't1', estimatedHrs: 50, progress: 30, status: '' }];
    const m = computeEvm({ ...base, spent: 60_000 }, tasks, [], '2026-10-27');
    expect(m.cv).toBe(30_000 - 60_000);
    expect(m.sv).toBe(30_000 - 50_000);
    expect(m.cpi).toBe(0.5);
    expect(m.spi).toBe(0.6);
    expect(m.health).toBe('at-risk');
    expect(m.eac).toBe(200_000); // 100k / 0.5
    expect(m.vac).toBe(-100_000);
  });

  it('AC prefers governance chain (actualFinalCost > actualBudget), else approved cost lines', () => {
    const lines = [
      { total: 12_000, approvalStatus: 'Approved' },
      { total: 3_000, approvalStatus: 'Rejected' },
    ];
    const m1 = computeEvm({ ...base, spent: 0 }, [], lines as never, today);
    expect(m1.ac).toBe(12_000);
    const m2 = computeEvm({ ...base, actualBudget: 40_000 }, [], lines as never, today);
    expect(m2.ac).toBe(40_000);
  });

  it('no dates ⇒ PV falls back to 0 (no invented plan)', () => {
    const m = computeEvm({ id: 'P2', budget: 10_000 }, [], [], today);
    expect(m.pv).toBe(0);
    expect(m.elapsedDays).toBe(0);
  });

  it('task-weighted progress drives EV, not an arbitrary project %', () => {
    const tasks: TasksArg = [
      { id: 'a', estimatedHrs: 90, progress: 100, status: 'Done' },
      { id: 'b', estimatedHrs: 10, progress: 0, status: '' },
    ];
    const m = computeEvm(base, tasks, [], today);
    // 90% earned ⇒ EV = 90_000 regardless of the elapsed calendar
    expect(m.ev).toBe(90_000);
  });

  describe('evmHealth bands', () => {
    it('on-track ≥ 0.95, watch ≥ 0.85, at-risk below', () => {
      expect(evmHealth(0.96, 0.99)).toBe('on-track');
      expect(evmHealth(0.99, 0.86)).toBe('watch');
      expect(evmHealth(0.84, 0.99)).toBe('at-risk');
    });
  });

  describe('portfolio roll-up', () => {
    it('money adds; efficiency recomputed from totals', () => {
      const a = computeEvm({ ...base, budget: 100_000 }, [{ id: 't', realized: true } as never] as TasksArg, [], '2026-10-27');
      // give a manually-constructed second project to avoid coupling
      const b: Parameters<typeof portfolioEvm>[0][number] = {
        ...a, bac: 50_000, pv: 25_000, ev: 20_000, ac: 40_000, progress: 0, elapsedDays: 0, totalDays: 10,
      };
      const p = portfolioEvm([a, b]);
      expect(p.bac).toBe(a.bac + 50_000);
      expect(p.ev).toBe(a.ev + 20_000);
      expect(p.ac).toBe(a.ac + 40_000);
      expect(p.cpi).toBe(Math.round(((a.ev + 20_000) / (a.ac + 40_000)) * 100) / 100);
    });
  });
});
