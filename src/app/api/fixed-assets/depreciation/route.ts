import { NextRequest, NextResponse } from 'next/server';
import { isFinancePostingLocked } from '@/lib/finance-close';
import {authenticateFinance as authenticate,authenticateFinanceCsrf as authenticateCsrf} from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { round2 } from '@/lib/accounting';
import {
  rows, num, str, newId, nowIso, periodDepreciation,
  type SqlJsDatabase, type FixedAssetRow,
  type DepreciationRunRow, type DepreciationLineRow,
} from '@/lib/finance-store';

interface RunWithLines extends DepreciationRunRow {
  lines: DepreciationLineRow[];
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const runs = rows<DepreciationRunRow>(db, 'depreciation_runs');
  const allLines = rows<DepreciationLineRow>(db, 'depreciation_lines');

  const result: RunWithLines[] = runs.map(r => {
    const runId = str(r.id);
    return { ...r, lines: allLines.filter(l => str(l.runId) === runId) };
  });

  result.sort((a, b) => str(b.runDate).localeCompare(str(a.runDate)));
  return NextResponse.json(result);
}

function findRun(db: SqlJsDatabase, runId: string): DepreciationRunRow | null {
  return rows<DepreciationRunRow>(db, 'depreciation_runs').find(r => str(r.id) === runId) || null;
}

/** Draft run for the same period already exists → block duplicate work. */
function findExistingRun(
  db: SqlJsDatabase, periodStart: string, periodEnd: string,
): DepreciationRunRow | null {
  return rows<DepreciationRunRow>(db, 'depreciation_runs')
    .find(r => str(r.periodStart) === periodStart && str(r.periodEnd) === periodEnd) || null;
}

function runDepreciation(db: SqlJsDatabase, periodStart: string, periodEnd: string, assetIds?: string[]) {
  const filter = assetIds?.length ? new Set(assetIds) : null;
  const assets = rows<FixedAssetRow>(db, 'fixed_assets')
    .filter(a => str(a.status) === 'Active')
    .filter(a => !filter || filter.has(str(a.id)));

  const computed: { asset: FixedAssetRow; amount: number }[] = [];
  for (const asset of assets) {
    const amount = periodDepreciation(asset, periodStart, periodEnd);
    if (amount > 0) computed.push({ asset, amount });
  }
  return computed;
}

function executeRun(db: SqlJsDatabase, periodStart: string, periodEnd: string, assetIds?: string[], createdBy = 'system') {
  const computed = runDepreciation(db, periodStart, periodEnd, assetIds);
  if (!computed.length) return null;

  const now = nowIso();
  const runId = newId('DEPRUN');
  let totalDep = 0;

  const run = {
    id: runId,
    runDate: now,
    periodStart,
    periodEnd,
    totalDepreciation: 0,
    status: 'Draft',
    journalEntryId: '',
    createdBy: createdBy,
    createdAt: now,
  };

  for (const { asset, amount } of computed) {
    const accum = round2(num(asset.accumulatedDepreciation) + amount);
    const nbv = round2(Math.max(0, num(asset.purchaseCost) - accum));

    upsert(db, 'depreciation_lines', {
      id: newId('DEPL'),
      runId,
      assetId: str(asset.id),
      depreciationAmount: amount,
      accumulatedDepreciation: accum,
      netBookValue: nbv,
    });

    db.run(
      `UPDATE fixed_assets SET accumulatedDepreciation = ?, netBookValue = ?, updatedAt = ? WHERE id = ?`,
      [accum, nbv, now, str(asset.id)],
    );
    totalDep = round2(totalDep + amount);
  }

  run.totalDepreciation = totalDep;
  upsert(db, 'depreciation_runs', run);
  return { run, assetCount: computed.length };
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const action = String(body.action || '');
    const db = await getDb();

    /* ── run: compute & stage depreciation for a period ─────────────────────── */
    if (action === 'run') {
      const periodStart = String(body.periodStart || '');
      const periodEnd = String(body.periodEnd || '');
      if (!periodStart || !periodEnd || periodEnd < periodStart) {
        return NextResponse.json({ error: 'Valid periodStart and periodEnd required' }, { status: 400 });
      }

      const existing = findExistingRun(db, periodStart, periodEnd);
      if (existing) {
        return NextResponse.json(
          { error: `A depreciation run for ${periodStart} → ${periodEnd} already exists (${str(existing.status)})` },
          { status: 409 },
        );
      }

      const assetIds: string[] | undefined = Array.isArray(body.assetIds)
        ? body.assetIds.map((v: unknown) => String(v))
        : undefined;

      const result = executeRun(db, periodStart, periodEnd, assetIds, auth.user.username);
      if (!result) {
        return NextResponse.json(
          { error: 'No active assets with depreciation due in this period' }, { status: 400 },
        );
      }

      saveDb();
      return NextResponse.json({
        success: true,
        runId: result.run.id,
        totalDepreciation: result.run.totalDepreciation,
        assetCount: result.assetCount,
      }, { status: 201 });
    }

    /* ── post: turn a draft run into a balanced journal entry ───────────────── */
    if (action === 'post') {
      const runId = String(body.runId || '');
      if (!runId) return NextResponse.json({ error: 'runId required' }, { status: 400 });

      const run = findRun(db, runId);
      if (!run) return NextResponse.json({ error: 'Run not found' }, { status: 404 });
      if (str(run.status) !== 'Draft') {
        return NextResponse.json({ error: 'Only Draft runs can be posted' }, { status: 409 });
      }
      /* Two-person rule: the preparer of a depreciation run may not post it. */
      const preparer = str(run.createdBy);
      if (preparer && preparer !== 'system' && preparer === auth.user.username) {
        return NextResponse.json(
          { error: 'A depreciation run must be posted by a different Finance user than the one who prepared it.' },
          { status: 403 },
        );
      }

      const lines = rows<DepreciationLineRow>(db, 'depreciation_lines')
        .filter(l => str(l.runId) === runId);
      if (!lines.length) {
        return NextResponse.json({ error: 'No depreciation lines to post' }, { status: 400 });
      }

      // Aggregate debits/credits per GL account.
      const debitByAccount = new Map<string, number>();
      const creditByAccount = new Map<string, number>();
      const missing: string[] = [];

      for (const line of lines) {
        const asset = rows<FixedAssetRow>(db, 'fixed_assets')
          .find(a => str(a.id) === str(line.assetId));
        if (!asset) continue;
        const depAcct = str(asset.glDepreciationAccountId);
        const accumAcct = str(asset.glAccumDepAccountId);
        if (!depAcct || !accumAcct) {
          missing.push(str(asset.assetNo));
          continue;
        }
        const amount = num(line.depreciationAmount);
        debitByAccount.set(depAcct, round2((debitByAccount.get(depAcct) || 0) + amount));
        creditByAccount.set(accumAcct, round2((creditByAccount.get(accumAcct) || 0) + amount));
      }

      if (missing.length) {
        return NextResponse.json(
          { error: `Assets missing GL depreciation accounts: ${missing.join(', ')}` },
          { status: 400 },
        );
      }

      const journalLines = [
        ...Array.from(debitByAccount.entries()).map(([accountId, debit]) => ({
          accountId, debit, credit: 0,
          description: `Depreciation expense (${str(run.periodStart)} → ${str(run.periodEnd)})`,
        })),
        ...Array.from(creditByAccount.entries()).map(([accountId, credit]) => ({
          accountId, debit: 0, credit,
          description: `Accumulated depreciation (${str(run.periodStart)} → ${str(run.periodEnd)})`,
        })),
      ];

      const totalDebit = round2(journalLines.reduce((s, l) => s + l.debit, 0));
      const totalCredit = round2(journalLines.reduce((s, l) => s + l.credit, 0));
      if (totalDebit !== totalCredit || totalDebit === 0) {
        return NextResponse.json(
          { error: 'Depreciation journal not balanced', details: { totalDebit, totalCredit } },
          { status: 400 },
        );
      }

      const now = nowIso();
      const entry = {
        id: newId('JE'),
        entryNo: `JE-DEP-${Date.now().toString(36).toUpperCase()}`,
        date: now.slice(0, 10),
        reference: `Depreciation run ${str(run.id)}`,
        description: `Depreciation for period ${str(run.periodStart)} → ${str(run.periodEnd)}`,
        lines: JSON.stringify(journalLines),
        status: 'Posted',
        reversalOf: '',
        createdBy: auth.user.username,
        createdAt: now,
        postedAt: now,
        totalDebit,
        totalCredit,
      };

      if (isFinancePostingLocked(db, entry.date)) {
        return NextResponse.json({ error: 'Posting date is in a locked fiscal period.' }, { status: 409 });
      }
      const saved = upsert(db, 'journal_entries', entry);
      if (!saved) {
        return NextResponse.json({ error: 'Failed to save journal entry' }, { status: 500 });
      }

      db.run(
        `UPDATE depreciation_runs SET status = 'Posted', journalEntryId = ? WHERE id = ?`,
        [entry.id, runId],
      );
      saveDb();

      return NextResponse.json({ success: true, journalEntryId: entry.id, entryNo: entry.entryNo });
    }

    /* ── delete: discard a Draft run and roll back the asset balances ───────── */
    if (action === 'delete') {
      const runId = String(body.runId || '');
      if (!runId) return NextResponse.json({ error: 'runId required' }, { status: 400 });

      const run = findRun(db, runId);
      if (!run) return NextResponse.json({ error: 'Run not found' }, { status: 404 });
      if (str(run.status) !== 'Draft') {
        return NextResponse.json({ error: 'Posted runs cannot be deleted' }, { status: 409 });
      }

      const now = nowIso();
      const lines = rows<DepreciationLineRow>(db, 'depreciation_lines')
        .filter(l => str(l.runId) === runId);

      for (const line of lines) {
        const assetId = str(line.assetId);
        const asset = rows<FixedAssetRow>(db, 'fixed_assets').find(a => str(a.id) === assetId);
        if (!asset) continue;
        const accum = round2(Math.max(0, num(asset.accumulatedDepreciation) - num(line.depreciationAmount)));
        const nbv = round2(Math.max(0, num(asset.purchaseCost) - accum));
        db.run(
          `UPDATE fixed_assets SET accumulatedDepreciation = ?, netBookValue = ?, updatedAt = ? WHERE id = ?`,
          [accum, nbv, now, assetId],
        );
      }

      db.run(`DELETE FROM depreciation_lines WHERE runId = ?`, [runId]);
      db.run(`DELETE FROM depreciation_runs WHERE id = ?`, [runId]);
      saveDb();

      return NextResponse.json({ success: true, reverted: lines.length });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
