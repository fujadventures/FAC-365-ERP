import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import type { Database as SqlJsDatabase } from 'sql.js';
import { text, type Row } from '@/lib/asset-rules';
import { putRow } from '@/lib/project-records';

/*
 * Every asset gets its own QR code when it is saved (Assets & Gear, 31 Dec 2026).
 * The code is drawn here as a small SVG and kept in `asset_qr_codes`, so the page,
 * the printed tag and the asset file all show the same code. A new code is kept
 * only when the tag or the address in it changes; the old one stays as history.
 */

/** The address a phone opens after scanning: the ERP's own address, never this computer's. */
export function qrAddress(saved: unknown, asked: unknown): string {
  const pick = (value: unknown) => {
    const word = text(value).replace(/\/+$/, '');
    return /^https?:\/\/[^\s/]+/i.test(word) && word.length <= 300 && !/^https?:\/\/(localhost|127\.|\[?::1|0\.0\.0\.0)/i.test(word) ? word : '';
  };
  const own = pick(saved) || pick(asked);
  return !own ? '' : own.endsWith('/assets/view') ? own : `${own}/assets/view`;
}

export const qrPayload = (tag: string, address: string) => address ? `${address}/${encodeURIComponent(tag)}` : tag;

/** The code as an SVG: dark squares on white, with the usual quiet border of 2 squares. */
export function qrSvg(payload: string): string {
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const edge = size + 4;
  let path = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.modules.get(y, x)) path += `M${x + 2} ${y + 2}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${edge} ${edge}" shape-rendering="crispEdges"><rect width="${edge}" height="${edge}" fill="#fff"/><path fill="#221c0c" d="${path}"/></svg>`;
}

/** The newest code of one asset, or undefined. */
export function qrOf(db: SqlJsDatabase, assetId: string): Row | undefined {
  const found = db.exec('SELECT id, assetId, assetTag, payload, svg, createdAt FROM asset_qr_codes WHERE assetId = ? ORDER BY createdAt DESC, rowid DESC LIMIT 1', [assetId])[0];
  return found ? Object.fromEntries(found.columns.map((column, i) => [column, found.values[0][i]])) : undefined;
}

/** Makes the code of an asset now, unless the newest one already says the same. Returns the payload. */
export function saveQr(cmd: { db: SqlJsDatabase; actorName: string; now: string }, asset: Row, address: string): string {
  const tag = text(asset.assetTag) || text(asset.id);
  const payload = qrPayload(tag, address);
  const last = qrOf(cmd.db, text(asset.id));
  if (last && text(last.payload) === payload) return payload;
  putRow(cmd.db, 'asset_qr_codes', { id: `AQR-${randomUUID()}`, assetId: text(asset.id), assetTag: tag, payload, svg: qrSvg(payload), createdBy: cmd.actorName, createdAt: cmd.now });
  cmd.db.run('UPDATE assets SET qrData = ? WHERE id = ?', [payload, text(asset.id)]);
  return payload;
}
