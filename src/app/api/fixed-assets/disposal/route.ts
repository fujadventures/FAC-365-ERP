import { NextRequest, NextResponse } from 'next/server';
import { isFinancePostingLocked } from '@/lib/finance-close';
import { authenticateCsrf } from '@/lib/auth';
import { getDb, upsert, saveDb } from '@/lib/db';
import { round2 } from '@/lib/accounting';
import { rows, num, str, newId, today, nowIso, type FixedAssetRow } from '@/lib/finance-store';

/** Default GL accounts used when the request does not override them. */
const DEFAULT_PROCEEDS_ACCOUNT = '1000';   // Cash & Bank
const DEFAULT_GAIN_ACCOUNT = '4200';        // Gain on disposal
const DEFAULT_LOSS_ACCOUNT = '5400';        // Loss on disposal

interface JournalLineInput {
  accountId: string;
  debit: number;
  credit: number;
  description: string;
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const action = String(body.action || '');

    if (action !== 'dispose') {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

    const assetId = String(body.assetId || '');
    if (!assetId) {
      return NextResponse.json({ error: 'assetId required' }, { status: 400 });
    }

    const db = await getDb();
    const now = nowIso();

    const asset = rows<FixedAssetRow>(db, 'fixed_assets').find(a => str(a.id) === assetId);
    if (!asset) return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    if (str(asset.status) !== 'Active') {
      return NextResponse.json({ error: 'Only active assets can be disposed' }, { status: 409 });
    }

    const assetAccount = str(asset.glAssetAccountId);
    const accumAccount = str(asset.glAccumDepAccountId);
    if (!assetAccount || !accumAccount) {
      return NextResponse.json(
        { error: 'Asset is missing GL accounts — set the asset and accumulated-depreciation accounts first' },
        { status: 400 },
      );
    }

    const proceedsAccount = String(body.proceedsAccountId || DEFAULT_PROCEEDS_ACCOUNT);
    const gainAccount = String(body.gainAccountId || DEFAULT_GAIN_ACCOUNT);
    const lossAccount = String(body.lossAccountId || DEFAULT_LOSS_ACCOUNT);
    if (!proceedsAccount || !gainAccount || !lossAccount) {
      return NextResponse.json({ error: 'Invalid GL account mapping' }, { status: 400 });
    }

    const disposalDate = String(body.disposalDate || today());
    const proceeds = Math.round((Number(body.disposalValue) || 0) * 100) / 100;
    const cost = num(asset.purchaseCost);
    const accumDep = num(asset.accumulatedDepreciation);
    const nbv = round2(cost - accumDep);
    const gainLoss = round2(proceeds - nbv);
    const assetNo = str(asset.assetNo);
    const assetName = str(asset.name);

    const lines: JournalLineInput[] = [
      // Remove the asset's cost from the books.
      { accountId: assetAccount, debit: 0, credit: cost, description: `Disposal of asset ${assetNo}: ${assetName}` },
      // Remove its accumulated depreciation.
      { accountId: accumAccount, debit: accumDep, credit: 0, description: `Reverse accumulated depreciation for ${assetNo}` },
    ];

    if (proceeds > 0) {
      lines.push({
        accountId: proceedsAccount, debit: proceeds, credit: 0,
        description: `Proceeds from disposal of ${assetNo}`,
      });
    }

    if (gainLoss > 0) {
      lines.push({
        accountId: gainAccount, debit: 0, credit: gainLoss,
        description: `Gain on disposal of ${assetNo}`,
      });
    } else if (gainLoss < 0) {
      lines.push({
        accountId: lossAccount, debit: Math.abs(gainLoss), credit: 0,
        description: `Loss on disposal of ${assetNo}`,
      });
    }

    const totalDebit = round2(lines.reduce((s, l) => s + l.debit, 0));
    const totalCredit = round2(lines.reduce((s, l) => s + l.credit, 0));
    if (totalDebit !== totalCredit) {
      return NextResponse.json(
        { error: 'Disposal journal not balanced', details: { totalDebit, totalCredit } },
        { status: 400 },
      );
    }

    const entry = {
      id: newId('JE'),
      entryNo: `JE-DISP-${Date.now().toString(36).toUpperCase()}`,
      date: disposalDate,
      reference: `Disposal of asset ${assetNo}`,
      description: `Disposal of asset ${assetNo}: ${assetName}`,
      lines: JSON.stringify(lines),
      status: 'Posted',
      reversalOf: '',
      createdBy: auth.user.username,
      createdAt: now,
      postedAt: now,
      totalDebit,
      totalCredit,
    };

    if (isFinancePostingLocked(db, disposalDate)) {
      return NextResponse.json({ error: 'Posting date is in a locked fiscal period.' }, { status: 409 });
    }
    const saved = upsert(db, 'journal_entries', entry);
    if (!saved) {
      return NextResponse.json({ error: 'Failed to save disposal journal entry' }, { status: 500 });
    }

    db.run(
      `UPDATE fixed_assets SET status = 'Disposed', netBookValue = ?, updatedAt = ? WHERE id = ?`,
      [nbv, now, assetId],
    );
    saveDb();

    return NextResponse.json({
      success: true,
      journalEntryId: entry.id,
      entryNo: entry.entryNo,
      gainLoss,
      netBookValue: nbv,
      disposalValue: proceeds,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
