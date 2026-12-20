import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById, upsert } from '@/lib/db';
import { newId, nowIso, num, str, today } from '@/lib/finance-store';
import jobDescriptions from '@/data/job-descriptions.json';
import {
  achievementPct, isValidPeriod, kpiCode, normalizeKpiText, pillarForKpi, ragOf, trendOf,
  type RagTone, type StrategyPillar,
} from '@/lib/strategy-kpi-rules';

/*
 * Strategy KPI catalogue.
 *
 * The official KPIs come from the CFA-HR job-description cards. The Strategy
 * office owns targets and reviews readings; departments submit readings with
 * evidence. Every mutation is kept in strategy_kpi_readings, so a KPI's value
 * is always the last reviewed reading.
 */

export interface StrategyActor {
  username: string;
  name?: string;
  role?: string;
  dept?: string;
}

export type Row = Record<string, unknown>;

const parseJson = <T,>(value: unknown, fallback: T): T => {
  if (typeof value === 'string' && value) {
    try { return JSON.parse(value) as T; } catch { return fallback; }
  }
  return (value as T) ?? fallback;
};

/** The Strategy office or the organisation's administrators set targets and review. */
export function canManageStrategy(actor?: StrategyActor | null): boolean {
  if (!actor) return false;
  const role = String(actor.role || '').toLowerCase();
  const dept = String(actor.dept || '').toLowerCase();
  if (['super admin', 'admin'].includes(role)) return true;
  if (role === 'manager' && dept === 'management') return true;
  return ['strategy', 'strategy & innovation'].includes(dept);
}

export interface SeedResult { inserted: number; skipped: number; total: number }

/**
 * Copies the official KPI list into the catalogue. Idempotent: a KPI already
 * in the catalogue (same normalised text) is never duplicated, and its target
 * and readings are left untouched.
 */
export function seedKpisFromJobDescriptions(db: SqlJsDatabase, actor: StrategyActor): SeedResult {
  const existing = new Set(queryAll(db, 'strategy_kpis').map(row => str(row.code)));
  const seen = new Map<string, { text: string; units: Set<string>; refs: Set<string>; owner: string }>();
  for (const doc of jobDescriptions.documents) {
    for (const kpi of doc.kpis) {
      const text = normalizeKpiText(kpi);
      if (!text) continue;
      const code = kpiCode(text);
      if (!seen.has(code)) seen.set(code, { text, units: new Set(), refs: new Set(), owner: doc.title });
      const entry = seen.get(code)!;
      entry.units.add(doc.unit);
      entry.refs.add(doc.code);
    }
  }

  let inserted = 0;
  let skipped = 0;
  for (const [code, entry] of seen) {
    if (existing.has(code)) { skipped += 1; continue; }
    const unit = [...entry.units][0] || '';
    const pillar: StrategyPillar = pillarForKpi(entry.text, unit);
    const row: Row = {
      id: newId('SKP'),
      code,
      name: entry.text,
      goalId: '',
      targetValue: 0,
      currentValue: 0,
      unit: '%',
      owner: entry.owner,
      ownerDept: unit,
      unitName: unit,
      frequency: 'Quarterly',
      trend: 'stable',
      achievementPct: 0,
      monthlyValues: '[]',
      months: '[]',
      year: new Date().getFullYear(),
      pillar,
      direction: 'higher',
      source: 'manual',
      jdRef: [...entry.refs].sort().join(','),
      description: '',
      status: 'active',
      lastReading: '',
      updatedAt: nowIso(),
    };
    if (upsert(db, 'strategy_kpis', row)) inserted += 1;
    else skipped += 1;
  }
  return { inserted, skipped, total: inserted + skipped };
}

const kpiById = (db: SqlJsDatabase, id: string): Row => {
  const row = queryById(db, 'strategy_kpis', id);
  if (!row) throw new Error('KPI not found.');
  return row;
};

export function setKpiTarget(
  db: SqlJsDatabase,
  input: { id: string; targetValue: number; direction?: string; frequency?: string; owner?: string; pillar?: string; unit?: string },
  actor: StrategyActor,
): Row {
  const kpi = kpiById(db, input.id);
  const target = Number(input.targetValue);
  if (!Number.isFinite(target) || target <= 0) throw new Error('A target must be a number above zero.');
  const direction = input.direction === 'lower' ? 'lower' : 'higher';
  const next: Row = {
    ...kpi,
    targetValue: target,
    direction,
    frequency: input.frequency || str(kpi.frequency) || 'Quarterly',
    owner: input.owner !== undefined ? input.owner : str(kpi.owner),
    pillar: input.pillar || str(kpi.pillar),
    unit: input.unit !== undefined ? input.unit : str(kpi.unit),
    achievementPct: achievementPct(num(kpi.currentValue), target, direction),
    updatedAt: nowIso(),
  };
  if (!upsert(db, 'strategy_kpis', next)) throw new Error('KPI save failed.');
  return next;
}

export function readingsOf(db: SqlJsDatabase, kpiId: string): Row[] {
  return queryAll(db, 'strategy_kpi_readings')
    .filter(reading => str(reading.kpiId) === kpiId)
    .sort((a, b) => str(b.period).localeCompare(str(a.period)) || str(b.enteredAt).localeCompare(str(a.enteredAt)));
}

/** A department (any signed-in user) submits a reading with evidence. */
export function addReading(
  db: SqlJsDatabase,
  input: { kpiId: string; period: string; value: number; evidence?: unknown[]; note?: string },
  actor: StrategyActor,
): Row {
  const kpi = kpiById(db, input.kpiId);
  if (num(kpi.targetValue) <= 0) throw new Error('Set a target before recording readings.');
  const period = String(input.period || today().slice(0, 7));
  if (!isValidPeriod(period)) throw new Error('Use a month (2026-12) or a date (2026-12-14).');
  const value = Number(input.value);
  if (!Number.isFinite(value) || value < 0) throw new Error('Enter a reading of zero or more.');
  const readings = readingsOf(db, input.kpiId);
  const reading: Row = {
    id: newId('SKR'),
    kpiId: input.kpiId,
    period,
    value,
    evidence: JSON.stringify(Array.isArray(input.evidence) ? input.evidence : []),
    note: String(input.note || ''),
    enteredBy: actor.username || actor.name || '',
    enteredAt: nowIso(),
    status: 'submitted',
    reviewedBy: '', reviewedAt: '', reviewNote: '',
  };
  if (!upsert(db, 'strategy_kpi_readings', reading)) throw new Error('Reading save failed.');
  return reading;
}

/**
 * The Strategy office decides. Approval makes the reading the KPI's value;
 * a returned reading keeps its note for the department to correct.
 */
export function reviewReading(
  db: SqlJsDatabase,
  readingId: string,
  decision: 'approve' | 'return',
  actor: StrategyActor,
  note = '',
): { reading: Row; kpi?: Row } {
  if (!canManageStrategy(actor)) throw new Error('Only the Strategy office can review readings.');
  const reading = queryById(db, 'strategy_kpi_readings', readingId);
  if (!reading) throw new Error('Reading not found.');
  if (str(reading.status) !== 'submitted') throw new Error('This reading was already reviewed.');
  const next: Row = {
    ...reading,
    status: decision === 'approve' ? 'approved' : 'returned',
    reviewedBy: actor.username || actor.name || '',
    reviewedAt: nowIso(),
    reviewNote: note,
  };
  if (!upsert(db, 'strategy_kpi_readings', next)) throw new Error('Reading save failed.');
  if (decision !== 'approve') return { reading: next };

  const kpi = kpiById(db, str(reading.kpiId));
  const approved = readingsOf(db, str(reading.kpiId))
    .filter(row => str(row.status) === 'approved' && str(row.id) !== str(reading.id))
    .sort((a, b) => str(b.period).localeCompare(str(a.period)));
  const previous = approved[0] ? num(approved[0].value) : num(kpi.currentValue);
  const updated: Row = {
    ...kpi,
    currentValue: num(reading.value),
    achievementPct: achievementPct(num(reading.value), num(kpi.targetValue), str(kpi.direction) === 'lower' ? 'lower' : 'higher'),
    trend: trendOf(previous, num(reading.value)),
    lastReading: str(reading.period),
    updatedAt: nowIso(),
  };
  if (!upsert(db, 'strategy_kpis', updated)) throw new Error('KPI save failed.');
  return { reading: next, kpi: updated };
}

export interface CatalogueEntry extends Row {
  latestReading: Row | null;
  pending: number;
  rag: RagTone;
}

/** Every KPI with its latest reviewed reading and how many readings wait. */
export function catalogue(db: SqlJsDatabase): { items: CatalogueEntry[]; summary: Row } {
  const kpis = queryAll(db, 'strategy_kpis');
  const readings = queryAll(db, 'strategy_kpi_readings');
  const items: CatalogueEntry[] = kpis.map(kpi => {
    const own = readings.filter(reading => str(reading.kpiId) === str(kpi.id));
    const latestReading = own
      .filter(reading => str(reading.status) === 'approved')
      .sort((a, b) => str(b.period).localeCompare(str(a.period)))[0] || null;
    const achievement = latestReading
      ? achievementPct(num(latestReading.value), num(kpi.targetValue), str(kpi.direction) === 'lower' ? 'lower' : 'higher')
      : (num(kpi.targetValue) > 0 && num(kpi.lastReading) ? num(kpi.achievementPct) : null);
    return {
      ...kpi,
      latestReading,
      pending: own.filter(reading => str(reading.status) === 'submitted').length,
      rag: ragOf(achievement),
    };
  });

  const withTarget = items.filter(item => num(item.targetValue) > 0);
  const tones = items.map(item => item.rag);
  const summary = {
    total: items.length,
    withTarget: withTarget.length,
    onTarget: tones.filter(tone => tone === 'ok').length,
    atRisk: tones.filter(tone => tone === 'at').length,
    offTarget: tones.filter(tone => tone === 'cr').length,
    noReading: tones.filter(tone => tone === 'nu').length,
    pending: items.reduce((sum, item) => sum + item.pending, 0),
    units: [...new Set(items.map(item => str(item.unitName)).filter(Boolean))].length,
    avgAchievement: items.length
      ? Math.round(items.filter(item => item.rag !== 'nu').reduce((sum, item) => sum + num(item.achievementPct), 0) / (items.filter(item => item.rag !== 'nu').length || 1))
      : 0,
  };
  return { items, summary };
}

export const evidenceOf = (reading: Row): unknown[] => parseJson<unknown[]>(reading.evidence, []);
