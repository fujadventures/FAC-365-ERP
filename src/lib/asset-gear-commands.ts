import { normalizeAccess } from '@/lib/access-policy';
import { queryAll, queryById } from '@/lib/db';
import { CATEGORIES, MATERIALS, METERS, placeOf, placeText, SAFETY, storedCategory, text, list, type Row } from '@/lib/asset-rules';
import { assetSettings, logAsset, nextAssetRef, saveAssetFiles, type AssetCommand } from '@/lib/asset-server';
import { qrAddress, saveQr } from '@/lib/asset-qr';
import { heldBy, PREFIX } from '@/lib/asset-commands';
import { countField, done, newId, oneOf, row, tagOf, unknown, type Handler } from '@/lib/asset-command-kit';
import { amountField, saveRow, tableRows, textFields } from '@/lib/marketing-server';
import { clean, dateField, putRow, refuse } from '@/lib/project-records';
import { ACTIVITIES, MAX_BATCH, parseSizes, serialsFrom } from '@/lib/asset-gear-rules';

export { ACTIVITIES, MAX_BATCH };

/*
 * Assets & Gear (31 Dec 2026): register a whole delivery in one go, give every
 * item its own QR code, and join an asset to its Finance fixed asset.
 */

/** Tags in a row for one category: the next free number, then one by one. */
function tagsFor(cmd: AssetCommand, category: string, count: number): string[] {
  const prefix = PREFIX[category] || 'TL-';
  const first = nextAssetRef(cmd.db, queryAll(cmd.db, 'assets').map(asset => asset.assetTag), prefix);
  const start = Number(first.slice(prefix.length));
  const taken = new Set(queryAll(cmd.db, 'assets').flatMap(asset => [asset.assetTag, asset.id]).map(normalizeAccess).filter(Boolean));
  const tags: string[] = [];
  for (let n = start; tags.length < count; n++) {
    const tag = prefix + String(n).padStart(4, '0');
    if (!taken.has(normalizeAccess(tag))) tags.push(tag);
  }
  return tags;
}

function bulk(cmd: AssetCommand): ReturnType<Handler> {
  const { body } = cmd;
  const category = oneOf(body.category, CATEGORIES, 'category');
  const values = textFields(body, {
    name: { label: 'name of the gear' }, location: { label: 'place' }, activity: { label: 'activity', options: ACTIVITIES, optional: true },
    maker: { label: 'maker', optional: true, limit: 120 }, model: { label: 'model', optional: true, limit: 120 }, lot: { label: 'maker lot', optional: true, limit: 120 },
    supplier: { label: 'supplier', optional: true, limit: 200 }, invoiceNo: { label: 'invoice number', optional: true, limit: 80 }, grnRef: { label: 'goods received note', optional: true, limit: 80 },
    custodian: { label: 'responsible officer', optional: true }, notes: { label: 'notes', optional: true, limit: 2000 }, material: { label: 'material', options: MATERIALS, optional: true },
  });
  const parsed = parseSizes(body.sizes);
  if (parsed.error) refuse(parsed.error);
  const given = parsed.sizes;
  const sizes = given.length ? given : [{ size: '', count: countField(body.qty, 'number of items', { max: MAX_BATCH }) }];
  const total = sizes.reduce((sum, item) => sum + item.count, 0);
  if (!total) refuse('Say how many items came.');
  if (total > MAX_BATCH) refuse(`Register up to ${MAX_BATCH} items in one go. This delivery has ${total}.`);
  const bought = dateField(body.purchaseDate, 'purchase date', true);
  if (bought > cmd.today) refuse('The purchase date is in the future.');
  const made = dateField(body.madeOn, 'made-on date');
  if (made > cmd.today) refuse('The made-on date is in the future.');
  const retireBy = dateField(body.retireBy, 'retire-by date') || null;
  const unitCost = amountField(body.unitCost, 'price of one item');
  const useLimit = countField(body.useLimit, 'use limit', { optional: true }) || null;
  const usefulLife = countField(body.usefulLife, 'useful life in years', { optional: true, max: 100 }) || null;
  const serials = serialsFrom(clean(body.serialFrom, 120), total);
  if (serials[0]) {
    const known = new Set(queryAll(cmd.db, 'assets').map(asset => normalizeAccess(asset.serialNo)).filter(Boolean));
    const twice = serials.find(serial => known.has(normalizeAccess(serial)));
    if (twice) refuse(`Serial number ${twice} is already in the register.`, 409);
  }
  const place = placeText(placeOf(values.location));
  const address = qrAddress(assetSettings(cmd.db).address, body.address);
  const batchId = newId('BAT');
  const ref = nextAssetRef(cmd.db, tableRows(cmd.db, 'asset_batches').map(batch => batch.ref), 'BAT-');
  const tags = tagsFor(cmd, category, total);
  const holder = heldBy(cmd, values.custodian);
  saveRow(cmd.db, 'asset_batches', batchId, {
    ref, name: values.name, category, activity: values.activity || null, maker: values.maker || null, model: values.model || null, lot: values.lot || null, qty: total,
    sizes: JSON.stringify(sizes), supplier: values.supplier || null, invoiceNo: values.invoiceNo || null, grnRef: values.grnRef || null, purchaseDate: bought, unitCost, totalCost: Math.round(unitCost * total * 100) / 100,
    madeOn: made || null, retireBy, useLimit, location: place, notes: values.notes || null, createdBy: cmd.username, createdAt: cmd.now, updatedAt: cmd.now,
  });
  saveAssetFiles(cmd, body.photos, batchId);
  let at = 0;
  const items: Row[] = [];
  for (const { size, count } of sizes) for (let i = 0; i < count; i++, at++) {
    const id = newId('AST');
    const asset: Row = {
      id, name: values.name, group: category, cat: storedCategory(category), isLifeSafety: category === SAFETY ? 1 : 0, meterType: METERS[category] || null, assetTag: tags[at],
      manufacturer: values.maker || null, model: values.model || null, serialNo: serials[at] || null, size: size || null, batchId, activity: values.activity || null,
      supplier: values.supplier || null, invoiceNo: values.invoiceNo || null, location: place, ...holder, purchaseDate: bought, purchaseCost: unitCost, value: unitCost,
      madeOn: made || null, retireBy, useLimit, usefulLife, material: values.material || null, dept: 'Asset Management', status: 'Active', condition: 'New', conditionAt: cmd.now, usageCount: 0, meterValue: 0, qty: 1, unit: 'pcs', notes: values.notes || null, createdAt: cmd.now, updatedAt: cmd.now,
    };
    saveRow(cmd.db, 'assets', id, asset);
    logAsset(cmd, { entity: 'asset', id, ref: tags[at], action: 'Registered', reason: `${values.name}${size ? ` · size ${size}` : ''} · batch ${ref}`, group: batchId });
    putRow(cmd.db, 'asset_history', { id: newId('HST'), assetId: id, assetName: values.name, action: 'Registered', user: cmd.actorName, date: cmd.now, details: `Batch ${ref}` });
    saveQr(cmd, asset, address);
    items.push({ id, tag: tags[at], size });
  }
  logAsset(cmd, { entity: 'asset_batch', id: batchId, ref, action: 'Registered', reason: `${total} × ${values.name}`, group: batchId });
  return done(batchId, `${ref} · ${total} × ${values.name} registered`, ['assets', 'asset_batches', 'asset_qr_codes', 'asset_history'], { ref, count: total, assets: items });
}

/** A Finance fixed asset may stand for one asset only. */
function link(cmd: AssetCommand): ReturnType<Handler> {
  const asset = row(cmd, 'assets', clean(cmd.body.id, 140), 'Asset');
  const wanted = clean(cmd.body.fixedAssetId, 140);
  if (cmd.action === 'unlink-finance') {
    if (!text(asset.fixedAssetId)) refuse('This asset is not joined to a Finance asset.', 409);
    saveRow(cmd.db, 'assets', text(asset.id), { fixedAssetId: null, updatedAt: cmd.now });
    logAsset(cmd, { entity: 'asset', id: text(asset.id), ref: asset.assetTag, action: 'Finance link removed', field: 'fixedAssetId', from: asset.fixedAssetId, to: null });
    return done(text(asset.id), `${text(asset.name)} · Finance link removed`, ['assets']);
  }
  const fixed = (wanted && (queryById(cmd.db, 'fixed_assets', wanted) || queryAll(cmd.db, 'fixed_assets').find(item => normalizeAccess(item.assetNo) === normalizeAccess(wanted)))) || refuse('Finance asset not found.', 404);
  const other = queryAll(cmd.db, 'assets').find(item => item.id !== asset.id && item.fixedAssetId === fixed.id);
  if (other) refuse(`${text(fixed.assetNo) || text(fixed.id)} is already joined to ${text(other.name)} (${text(other.assetTag) || text(other.id)}).`, 409);
  saveRow(cmd.db, 'assets', text(asset.id), { fixedAssetId: text(fixed.id), updatedAt: cmd.now });
  logAsset(cmd, { entity: 'asset', id: text(asset.id), ref: asset.assetTag, action: 'Joined to Finance', field: 'fixedAssetId', from: asset.fixedAssetId, to: fixed.id, reason: text(fixed.assetNo) });
  return done(text(asset.id), `${text(asset.name)} · joined to ${text(fixed.assetNo) || text(fixed.id)}`, ['assets']);
}

/** Codes for assets that were saved before every asset had one (the imported register). */
function codes(cmd: AssetCommand): ReturnType<Handler> {
  const ids = [...new Set(list<string>(cmd.body.ids).map(String))].slice(0, MAX_BATCH);
  if (!ids.length) refuse('Choose the assets.');
  const address = qrAddress(assetSettings(cmd.db).address, cmd.body.address);
  for (const id of ids) saveQr(cmd, row(cmd, 'assets', id, 'Asset'), address);
  return done('qr', `${ids.length} QR code(s) made`, ['asset_qr_codes', 'assets'], { count: ids.length, tags: ids.map(id => tagOf(row(cmd, 'assets', id, 'Asset'))) });
}

export const gear: Handler = cmd => {
  if (cmd.action === 'bulk') return bulk(cmd);
  if (cmd.action === 'link-finance' || cmd.action === 'unlink-finance') return link(cmd);
  if (cmd.action === 'qr') return codes(cmd);
  return unknown();
};
