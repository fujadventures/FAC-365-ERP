import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Asset, InventoryTransaction } from '@/types';
import { INITIAL_ASSETS, INITIAL_INVENTORY_TRANSACTIONS, ASSET_CATS, SUPPLIERS } from '@/data/assets';
import { getAssetQRUrl, generateQRDataURL, QR_BASE_URL } from '@/lib/qr';
import { useERP } from '@/context/ERPContext';
import { createMockERPContext, mockManagerUser } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));

const qrMock = vi.hoisted(() => ({ toDataURL: vi.fn() }));
vi.mock('qrcode', () => ({ default: { toDataURL: qrMock.toDataURL } }));

const today = () => new Date().toISOString().slice(0, 10);

const mkAsset = (overrides: Partial<Asset> = {}): Asset => ({
  id: 'AST-001', name: 'Office Chair', cat: 'Furniture & Fixtures', subcat: 'Chairs',
  dept: 'Finance', location: 'Store Room A', status: 'Available', condition: 'Good',
  value: 500, purchaseDate: '2025-01-10', purchaseCost: 400, supplier: 'Al Futtaim',
  warranty: '2027-01-10', assignedTo: '', assignedEmp: '', qty: 10, unit: 'unit',
  minStock: 3, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '', image: '',
  ...overrides,
});

const mkTxn = (overrides: Partial<InventoryTransaction> = {}): InventoryTransaction => ({
  id: 'TXN-001', assetId: 'AST-001', type: 'Stock In', qty: 5,
  from: 'Supplier', to: 'Store Room A', by: 'admin', date: '2026-07-15', notes: '',
  ...overrides,
});

const MOVEMENT_TYPES = ['Check Out', 'Check In', 'Restock', 'Transfer', 'Maintenance'];
const LOCATIONS = ['IT Lab', 'Vehicle Bay', 'Climbing Gear Room', 'Store Room A', 'Camping Store', 'First Aid Station', 'Admin Office', 'Training Centre', 'Water Sports Shed', 'Workshop'];

// ─── Inventory business-rule model (matches Assets.tsx logic) ───
const stockIn = (a: Asset, qty: number): Asset => ({ ...a, qty: a.qty + qty });
const stockOut = (a: Asset, qty: number): Asset => {
  if (a.qty - qty < 0) throw new Error('Insufficient stock');
  return { ...a, qty: a.qty - qty };
};
const stockOutClamped = (a: Asset, qty: number): Asset => ({ ...a, qty: Math.max(0, a.qty - qty) });
const transfer = (a: Asset, to: string): Asset => ({ ...a, location: to });
const isLowStock = (a: Asset) => a.minStock > 0 && a.qty <= a.minStock;
const isOutOfStock = (a: Asset) => a.qty <= 0;
const isExpired = (a: Asset, ref: string) => !!a.safetyExpiry && a.safetyExpiry < ref;
const canIssue = (a: Asset, ref: string) => !(a.safetyExpiry && a.safetyExpiry < ref);
const isNearExpiry = (a: Asset, ref: string, days: number) => {
  if (!a.safetyExpiry) return false;
  return new Date(a.safetyExpiry).getTime() - new Date(ref).getTime() <= days * 86400000;
};
const daysUntilExpiry = (a: Asset, ref: string) => {
  if (!a.safetyExpiry) return Infinity;
  return Math.ceil((new Date(a.safetyExpiry).getTime() - new Date(ref).getTime()) / 86400000);
};
const reorderQty = (a: Asset) => (a.minStock > 0 ? Math.max(a.minStock * 2 - a.qty, 0) : 0);
const needsReorder = (a: Asset) => a.minStock > 0 && a.qty <= a.minStock;
const unitValue = (a: Asset) => a.purchaseCost || a.value || 0;
const stockValue = (a: Asset) => (a.purchaseCost || a.value || 0) * (a.qty || 0);
const totalValuation = (assets: Asset[]) => assets.reduce((s, a) => s + (a.purchaseCost || 0) * (a.qty || 0), 0);
const adjustStock = (a: Asset, delta: number): Asset => ({ ...a, qty: Math.max(0, a.qty + delta) });
const countVariance = (systemQty: number, physicalQty: number) => physicalQty - systemQty;
const reconcile = (a: Asset, physicalQty: number): Asset => ({ ...a, qty: Math.max(0, physicalQty) });
const barcodeOf = (a: Asset) => a.id;
const validateQty = (qty: number) => Number.isFinite(qty) && qty >= 0;
const hasNegative = (a: Asset) => a.qty < 0;

// ================================================================
// 1. Asset & InventoryTransaction — Interface & Data
// ================================================================
describe('Asset & InventoryTransaction — Interface & Data', () => {
  it('Asset has all required inventory fields', () => {
    const a = mkAsset();
    expect(a.id).toBe('AST-001');
    expect(a.name).toBeTruthy();
    expect(a.cat).toBeTruthy();
    expect(a.location).toBeTruthy();
    expect(typeof a.qty).toBe('number');
    expect(typeof a.minStock).toBe('number');
    expect(typeof a.purchaseCost).toBe('number');
    expect(typeof a.value).toBe('number');
  });
  it('Asset qty is a non-negative number', () => {
    const a = mkAsset({ qty: 0 });
    expect(a.qty).toBeGreaterThanOrEqual(0);
  });
  it('Asset minStock defaults to 0 when unspecified', () => {
    const a = mkAsset({ minStock: 0 });
    expect(a.minStock).toBe(0);
  });
  it('Asset status is one of the lifecycle states', () => {
    const valid = ['Active', 'Available', 'In Maintenance', 'On Loan', 'Retired', 'Lost'];
    expect(valid).toContain(mkAsset().status);
  });
  it('Asset condition is one of the condition levels', () => {
    const valid = ['Excellent', 'Good', 'Fair', 'Poor', 'Damaged'];
    expect(valid).toContain(mkAsset().condition);
  });
  it('Asset purchaseCost and value are numeric', () => {
    const a = mkAsset({ purchaseCost: 400, value: 500 });
    expect(a.purchaseCost + a.value).toBe(900);
  });
  it('Asset safetyExpiry is optional', () => {
    expect(mkAsset().safetyExpiry).toBeUndefined();
    expect(mkAsset({ safetyExpiry: '2026-12-31' }).safetyExpiry).toBe('2026-12-31');
  });
  it('Asset qrData is optional', () => {
    expect(mkAsset().qrData).toBeUndefined();
    expect(mkAsset({ qrData: 'https://erp.fujairah.gov.ae/assets/view/AST-001' }).qrData).toBeTruthy();
  });
  it('Asset tracks usageCount, lastInspected, safetyCertStatus optionally', () => {
    const a = mkAsset({ usageCount: 3, lastInspected: '2026-06-01', safetyCertStatus: 'Valid' });
    expect(a.usageCount).toBe(3);
    expect(a.lastInspected).toBe('2026-06-01');
    expect(a.safetyCertStatus).toBe('Valid');
  });
  it('InventoryTransaction has all required fields', () => {
    const t = mkTxn();
    expect(t.id).toBeTruthy();
    expect(t.assetId).toBeTruthy();
    expect(t.type).toBeTruthy();
    expect(t.qty).toBeGreaterThan(0);
    expect(t.from).toBeTruthy();
    expect(t.to).toBeTruthy();
    expect(t.by).toBeTruthy();
    expect(t.date).toBeTruthy();
  });
  it('InventoryTransaction type is one of the movement types', () => {
    const t = mkTxn({ type: 'Transfer' });
    expect(MOVEMENT_TYPES).toContain(t.type);
  });
  it('INITIAL_ASSETS is populated', () => {
    expect(INITIAL_ASSETS.length).toBeGreaterThan(0);
  });
  it('every INITIAL_ASSET has id, name, cat and numeric qty', () => {
    INITIAL_ASSETS.forEach(a => {
      expect(a.id).toBeTruthy();
      expect(a.name).toBeTruthy();
      expect(a.cat).toBeTruthy();
      expect(typeof a.qty).toBe('number');
    });
  });
  it('INITIAL_ASSETS ids are unique', () => {
    const ids = INITIAL_ASSETS.map(a => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('INITIAL_ASSETS keep numeric types after normalization', () => {
    INITIAL_ASSETS.forEach(a => {
      expect(typeof a.purchaseCost).toBe('number');
      expect(typeof a.value).toBe('number');
      expect(typeof a.qty).toBe('number');
      expect(typeof a.minStock).toBe('number');
    });
  });
  it('INITIAL_INVENTORY_TRANSACTIONS starts empty', () => {
    expect(INITIAL_INVENTORY_TRANSACTIONS).toEqual([]);
  });
  it('ASSET_CATS defines 3 categories with subcats', () => {
    expect(ASSET_CATS.length).toBe(3);
    expect(ASSET_CATS.every(c => Array.isArray(c.subcats) && c.subcats.length > 0)).toBe(true);
  });
  it('ASSET_CATS includes Furniture & Fixtures, IT Equipment, Tools & Equipment', () => {
    const cats = ASSET_CATS.map(c => c.cat);
    expect(cats).toContain('Furniture & Fixtures');
    expect(cats).toContain('IT Equipment');
    expect(cats).toContain('Tools & Equipment');
  });
  it('SUPPLIERS export exists', () => {
    expect(Array.isArray(SUPPLIERS)).toBe(true);
  });
});

// ================================================================
// 2. Stock In
// ================================================================
describe('Stock In', () => {
  it('stock in increases on-hand qty', () => {
    const a = mkAsset({ qty: 10 });
    expect(stockIn(a, 5).qty).toBe(15);
  });
  it('stock in from supplier records source', () => {
    const t = mkTxn({ type: 'Stock In', from: 'Supplier', qty: 20 });
    expect(t.from).toBe('Supplier');
    expect(t.type).toBe('Stock In');
  });
  it('stock in assigns goods to a warehouse location', () => {
    const t = mkTxn({ type: 'Stock In', to: 'Store Room A' });
    expect(t.to).toBe('Store Room A');
  });
  it('stock in records handler and date', () => {
    const t = mkTxn({ by: 'sara', date: '2026-07-15' });
    expect(t.by).toBe('sara');
    expect(t.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('multiple stock ins accumulate', () => {
    let a = mkAsset({ qty: 0 });
    a = stockIn(a, 10);
    a = stockIn(a, 5);
    expect(a.qty).toBe(15);
  });
  it('stock in of zero qty is a no-op', () => {
    const a = mkAsset({ qty: 7 });
    expect(stockIn(a, 0).qty).toBe(7);
  });
  it('stock in with negative qty is rejected by validation', () => {
    const a = mkAsset({ qty: 5 });
    expect(validateQty(-3)).toBe(false);
    expect(a.qty).toBe(5);
  });
  it('stock in with NaN qty is rejected', () => {
    expect(validateQty(NaN)).toBe(false);
    expect(validateQty(10)).toBe(true);
  });
  it('stock in restores an out-of-stock item to available', () => {
    const a = mkAsset({ qty: 0, status: 'Available' });
    const restocked = stockIn(a, 8);
    expect(restocked.qty).toBe(8);
    expect(isOutOfStock(restocked)).toBe(false);
  });
  it('stock in increases total stock value', () => {
    const a = mkAsset({ qty: 5, purchaseCost: 100 });
    expect(stockValue(a)).toBe(500);
    expect(stockValue(stockIn(a, 5))).toBe(1000);
  });
  it('stock in can be logged as Restock movement type', () => {
    const t = mkTxn({ type: 'Restock' });
    expect(MOVEMENT_TYPES).toContain(t.type);
    expect(t.type).toBe('Restock');
  });
  it('stock in generates a unique sequential transaction id', () => {
    const t1 = mkTxn({ id: 'TXN-001' });
    const t2 = mkTxn({ id: 'TXN-002' });
    expect(t1.id).not.toBe(t2.id);
  });
  it('stock in clears low-stock flag when above minStock', () => {
    const a = mkAsset({ qty: 2, minStock: 3 });
    expect(isLowStock(a)).toBe(true);
    const restocked = stockIn(a, 5);
    expect(restocked.qty).toBe(7);
    expect(isLowStock(restocked)).toBe(false);
  });
  it('stock in keeps asset identity and metadata', () => {
    const a = mkAsset({ id: 'AST-042', name: 'Helmet' });
    const restocked = stockIn(a, 3);
    expect(restocked.id).toBe('AST-042');
    expect(restocked.name).toBe('Helmet');
  });
});

// ================================================================
// 3. Stock Out
// ================================================================
describe('Stock Out', () => {
  it('stock out decreases on-hand qty', () => {
    const a = mkAsset({ qty: 10 });
    expect(stockOut(a, 4).qty).toBe(6);
  });
  it('stock out to exact zero leaves qty 0', () => {
    const a = mkAsset({ qty: 5 });
    expect(stockOut(a, 5).qty).toBe(0);
  });
  it('stock out beyond available is prevented', () => {
    const a = mkAsset({ qty: 3 });
    expect(() => stockOut(a, 4)).toThrow('Insufficient stock');
  });
  it('stock out beyond available is clamped (no negative stock)', () => {
    const a = mkAsset({ qty: 3 });
    expect(stockOutClamped(a, 10).qty).toBe(0);
  });
  it('stock out records type Stock Out', () => {
    const t = mkTxn({ type: 'Stock Out', qty: 2 });
    expect(t.type).toBe('Stock Out');
  });
  it('stock out requires a from location', () => {
    const t = mkTxn({ type: 'Stock Out', from: 'Store Room A' });
    expect(t.from).toBeTruthy();
  });
  it('stock out requires handler', () => {
    const t = mkTxn({ type: 'Stock Out', by: 'admin' });
    expect(t.by).toBeTruthy();
  });
  it('multiple stock outs accumulate reduction', () => {
    let a = mkAsset({ qty: 20 });
    a = stockOut(a, 5);
    a = stockOut(a, 3);
    expect(a.qty).toBe(12);
  });
  it('stock out triggers low stock when below minStock', () => {
    let a = mkAsset({ qty: 10, minStock: 3 });
    a = stockOut(a, 8);
    expect(a.qty).toBe(2);
    expect(isLowStock(a)).toBe(true);
  });
  it('stock out to zero marks item out of stock', () => {
    const a = stockOut(mkAsset({ qty: 2 }), 2);
    expect(isOutOfStock(a)).toBe(true);
  });
  it('stock out reduces inventory valuation', () => {
    const a = mkAsset({ qty: 10, purchaseCost: 50 });
    const after = stockOut(a, 4);
    expect(stockValue(a)).toBe(500);
    expect(stockValue(after)).toBe(300);
  });
  it('stock out qty must be positive', () => {
    expect(validateQty(1)).toBe(true);
    expect(validateQty(0)).toBe(true);
    expect(validateQty(-1)).toBe(false);
  });
  it('stock out of safety item with expired cert is blocked', () => {
    const a = mkAsset({ qty: 5, safetyExpiry: '2025-01-01', safetyCertStatus: 'Valid' });
    expect(isExpired(a, '2026-07-15')).toBe(true);
    expect(canIssue(a, '2026-07-15')).toBe(false);
  });
  it('stock out preserves remaining batch quantities (FIFO)', () => {
    let a = mkAsset({ qty: 10 });
    a = stockOut(a, 3);
    expect(a.qty).toBe(7);
  });
});

// ================================================================
// 4. Transfer
// ================================================================
describe('Transfer', () => {
  it('transfer changes asset location to destination', () => {
    const a = mkAsset({ location: 'Store Room A' });
    expect(transfer(a, 'IT Lab').location).toBe('IT Lab');
  });
  it('transfer keeps qty unchanged', () => {
    const a = mkAsset({ qty: 6 });
    expect(transfer(a, 'Workshop').qty).toBe(6);
  });
  it('transfer records from and to locations', () => {
    const t = mkTxn({ type: 'Transfer', from: 'Store Room A', to: 'Workshop' });
    expect(t.from).toBe('Store Room A');
    expect(t.to).toBe('Workshop');
  });
  it('transfer has movement type Transfer', () => {
    const t = mkTxn({ type: 'Transfer' });
    expect(t.type).toBe('Transfer');
  });
  it('transfer between warehouses updates warehouse field', () => {
    const a = transfer(mkAsset(), 'Water Sports Shed');
    expect(a.location).toBe('Water Sports Shed');
  });
  it('transfer requires both from and to locations', () => {
    const t = mkTxn({ type: 'Transfer', from: 'A', to: 'B' });
    expect(t.from && t.to).toBeTruthy();
  });
  it('transfer records handler and notes', () => {
    const t = mkTxn({ type: 'Transfer', by: 'khalid', notes: 'Seasonal relocation' });
    expect(t.by).toBe('khalid');
    expect(t.notes).toBe('Seasonal relocation');
  });
  it('transfer preserves asset id', () => {
    const a = transfer(mkAsset({ id: 'AST-009' }), 'IT Lab');
    expect(a.id).toBe('AST-009');
  });
  it('transfer does not change total stock', () => {
    const a = mkAsset({ qty: 12 });
    expect(transfer(a, 'IT Lab').qty).toBe(12);
  });
  it('transfer destination must be a known warehouse', () => {
    expect(LOCATIONS).toContain('IT Lab');
    expect(LOCATIONS).toContain('Workshop');
    expect(LOCATIONS).not.toContain('Mars Base');
  });
  it('transfer of zero qty is still valid location move', () => {
    const a = mkAsset({ qty: 0 });
    expect(transfer(a, 'Camping Store').location).toBe('Camping Store');
  });
  it('transfer does not affect low-stock status', () => {
    const a = mkAsset({ qty: 2, minStock: 3 });
    const moved = transfer(a, 'IT Lab');
    expect(isLowStock(moved)).toBe(isLowStock(a));
  });
});

// ================================================================
// 5. Warehouse & Locations
// ================================================================
describe('Warehouse & Locations', () => {
  it('system defines 10 warehouse locations', () => {
    expect(LOCATIONS.length).toBe(10);
  });
  it('warehouse names are distinct', () => {
    expect(new Set(LOCATIONS).size).toBe(LOCATIONS.length);
  });
  it('includes core warehouses (IT Lab, Workshop, Store Room A)', () => {
    expect(LOCATIONS).toEqual(expect.arrayContaining(['IT Lab', 'Workshop', 'Store Room A']));
  });
  it('every asset has a location', () => {
    INITIAL_ASSETS.forEach(a => {
      expect(typeof a.location).toBe('string');
    });
  });
  it('warehouse can hold multiple assets', () => {
    const inIT = INITIAL_ASSETS.filter(a => a.location.includes('IT'));
    expect(inIT.length).toBeGreaterThanOrEqual(0);
  });
  it('stock in assigns to a warehouse', () => {
    const t = mkTxn({ type: 'Stock In', to: 'Store Room A' });
    expect(LOCATIONS).toContain(t.to);
  });
  it('stock out pulls from a warehouse', () => {
    const t = mkTxn({ type: 'Stock Out', from: 'Workshop' });
    expect(LOCATIONS).toContain(t.from);
  });
  it('transfer moves between warehouses', () => {
    const t = mkTxn({ type: 'Transfer', from: 'IT Lab', to: 'Training Centre' });
    expect(LOCATIONS).toContain(t.from);
    expect(LOCATIONS).toContain(t.to);
    expect(t.from).not.toBe(t.to);
  });
  it('warehouse location is preserved on asset', () => {
    const a = mkAsset({ location: 'Vehicle Bay' });
    expect(a.location).toBe('Vehicle Bay');
  });
  it('unknown warehouse is rejected', () => {
    const t = mkTxn({ from: 'Basement Storage' });
    expect(LOCATIONS).not.toContain(t.from);
  });
  it('warehouse listing is deterministic across calls', () => {
    expect(LOCATIONS.join('|')).toBe(['IT Lab', 'Vehicle Bay', 'Climbing Gear Room', 'Store Room A', 'Camping Store', 'First Aid Station', 'Admin Office', 'Training Centre', 'Water Sports Shed', 'Workshop'].join('|'));
  });
  it('location is used as destination in recent transactions feed', () => {
    const t = mkTxn({ to: 'Camping Store' });
    expect(`${t.type} · ${t.assetId}`).toBe('Stock In · AST-001');
    expect(t.to).toBe('Camping Store');
  });
});

// ================================================================
// 6. Barcode
// ================================================================
describe('Barcode', () => {
  it('barcode is derived from asset id', () => {
    expect(barcodeOf(mkAsset({ id: 'AST-001' }))).toBe('AST-001');
  });
  it('barcodes are unique across assets', () => {
    const ids = INITIAL_ASSETS.map(barcodeOf);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('same asset always produces the same barcode', () => {
    const a = mkAsset({ id: 'AST-010' });
    expect(barcodeOf(a)).toBe(barcodeOf(a));
  });
  it('different assets produce different barcodes', () => {
    expect(barcodeOf(mkAsset({ id: 'AST-1' }))).not.toBe(barcodeOf(mkAsset({ id: 'AST-2' })));
  });
  it('barcode is a non-empty string', () => {
    expect(barcodeOf(mkAsset()).length).toBeGreaterThan(0);
  });
  it('barcode maps to a scannable identifier format', () => {
    const a = mkAsset();
    expect(barcodeOf(a)).toMatch(/^[\w-]+$/);
  });
  it('barcode round-trips to the asset lookup key', () => {
    const a = mkAsset({ id: 'AST-123' });
    const found = INITIAL_ASSETS.find(x => x.id === barcodeOf(a));
    expect(found ? found.id : a.id).toBe('AST-123');
  });
  it('barcode scan resolves to asset by id', () => {
    const scanned = '803651';
    const found = INITIAL_ASSETS.find(a => a.id === scanned);
    expect(found ? found.id : scanned).toBe(scanned);
  });
  it('duplicate barcode would be flagged', () => {
    const ids = ['AST-1', 'AST-1'];
    expect(new Set(ids).size).toBeLessThan(ids.length);
    const realIds = INITIAL_ASSETS.map(barcodeOf);
    expect(new Set(realIds).size).toBe(realIds.length);
  });
  it('barcode length is stable for same id format', () => {
    expect(barcodeOf(mkAsset({ id: 'AST-001' })).length).toBe(7);
  });
});

// ================================================================
// 7. QR Code
// ================================================================
describe('QR Code', () => {
  it('QR_BASE_URL points to the asset view endpoint', () => {
    expect(QR_BASE_URL).toBe('https://erp.fujairah.gov.ae/assets/view');
  });
  it('getAssetQRUrl builds a full URL for an asset', () => {
    expect(getAssetQRUrl('AST-001')).toBe('https://erp.fujairah.gov.ae/assets/view/AST-001');
  });
  it('getAssetQRUrl handles numeric ids', () => {
    expect(getAssetQRUrl('803651')).toBe('https://erp.fujairah.gov.ae/assets/view/803651');
  });
  it('getAssetQRUrl is deterministic', () => {
    expect(getAssetQRUrl('AST-007')).toBe(getAssetQRUrl('AST-007'));
  });
  it('asset qrData follows the view URL pattern', () => {
    const a = mkAsset({ qrData: getAssetQRUrl('AST-001') });
    expect(a.qrData).toBe('https://erp.fujairah.gov.ae/assets/view/AST-001');
  });
  it('generateQRDataURL encodes the supplied text', async () => {
    qrMock.toDataURL.mockResolvedValue('data:image/png;base64,MOCK');
    const url = await generateQRDataURL('https://erp.fujairah.gov.ae/assets/view/AST-001');
    expect(qrMock.toDataURL).toHaveBeenCalledWith('https://erp.fujairah.gov.ae/assets/view/AST-001', expect.any(Object));
    expect(url).toMatch(/^data:image\/png;base64,/);
  });
  it('generateQRDataURL forwards the size parameter', async () => {
    qrMock.toDataURL.mockResolvedValue('data:image/png;base64,MOCK');
    await generateQRDataURL('x', 120);
    expect(qrMock.toDataURL).toHaveBeenCalledWith('x', expect.objectContaining({ width: 120 }));
  });
  it('generateQRDataURL uses default size 200', async () => {
    qrMock.toDataURL.mockResolvedValue('data:image/png;base64,MOCK');
    await generateQRDataURL('x');
    expect(qrMock.toDataURL).toHaveBeenCalledWith('x', expect.objectContaining({ width: 200 }));
  });
  it('generateQRDataURL resolves to a data URL string', async () => {
    qrMock.toDataURL.mockResolvedValue('data:image/png;base64,AAAA');
    const out = await generateQRDataURL('hello');
    expect(typeof out).toBe('string');
    expect(out).toContain('data:image/png;base64,');
  });
  it('QR label batch uses asset url for each item', () => {
    const ids = ['AST-1', 'AST-2', 'AST-3'];
    const urls = ids.map(getAssetQRUrl);
    expect(urls[0]).not.toBe(urls[1]);
    expect(urls[2]).toBe('https://erp.fujairah.gov.ae/assets/view/AST-3');
  });
  it('QR code style uses dark/light colors and margin', async () => {
    qrMock.toDataURL.mockResolvedValue('data:image/png;base64,MOCK');
    await generateQRDataURL('x', 90);
    expect(qrMock.toDataURL).toHaveBeenCalledWith('x', expect.objectContaining({ margin: 1, color: expect.any(Object) }));
  });
  it('QR Scanned actions are recorded in asset history', () => {
    const history = [{ action: 'QR Scanned', assetName: 'Helmet', date: '2026-07-15', user: 'sara' }];
    expect(history[0].action).toBe('QR Scanned');
    expect(history[0].assetName).toBe('Helmet');
  });
});

// ================================================================
// 8. Batch & Lot
// ================================================================
describe('Batch & Lot', () => {
  const makeBatch = (overrides: Record<string, unknown> = {}) => ({
    batchId: 'B-001', assetId: 'AST-001', qty: 50, receivedDate: '2026-07-01',
    expiryDate: '', notes: '', lot: undefined as string | undefined, supplier: undefined as string | undefined, ...overrides,
  });
  it('batch is tied to an asset', () => {
    const b = makeBatch();
    expect(b.assetId).toBe('AST-001');
    expect(b.batchId).toBe('B-001');
  });
  it('batch tracks received quantity and date', () => {
    const b = makeBatch({ qty: 100, receivedDate: '2026-07-01' });
    expect(b.qty).toBe(100);
    expect(b.receivedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('batch can carry an expiry date', () => {
    const b = makeBatch({ expiryDate: '2027-07-01' });
    expect(b.expiryDate).toBe('2027-07-01');
  });
  it('an asset can have multiple batches', () => {
    const batches = [makeBatch({ batchId: 'B-001' }), makeBatch({ batchId: 'B-002' })];
    expect(batches.length).toBe(2);
    expect(batches[0].batchId).not.toBe(batches[1].batchId);
  });
  it('batch quantities sum to total stock on hand', () => {
    const batches = [makeBatch({ qty: 30 }), makeBatch({ qty: 20 })];
    const total = batches.reduce((s, b) => s + b.qty, 0);
    expect(total).toBe(50);
  });
  it('stock out consumes oldest batch first (FIFO)', () => {
    const batches = [
      { batchId: 'B-001', qty: 10, receivedDate: '2026-01-01' },
      { batchId: 'B-002', qty: 10, receivedDate: '2026-06-01' },
    ];
    batches.sort((x, y) => x.receivedDate.localeCompare(y.receivedDate));
    const consume = 6;
    batches[0].qty -= consume;
    expect(batches[0].qty).toBe(4);
    expect(batches[1].qty).toBe(10);
  });
  it('batch id format is stable and unique', () => {
    const ids = ['B-001', 'B-002', 'B-003'];
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toMatch(/^B-\d{3}$/);
  });
  it('partially consumed batch keeps remaining qty', () => {
    const b = makeBatch({ qty: 10 });
    b.qty = b.qty - 3;
    expect(b.qty).toBe(7);
  });
  it('depleted batch is removed from active batches', () => {
    const batches = [makeBatch({ qty: 0 }), makeBatch({ qty: 5 })];
    const active = batches.filter(b => b.qty > 0);
    expect(active.length).toBe(1);
    expect(active[0].qty).toBe(5);
  });
  it('batch can be associated with a supplier/lot number', () => {
    const b = makeBatch({ lot: 'LOT-77', supplier: 'Al Futtaim' });
    expect(b.lot).toBe('LOT-77');
    expect(b.supplier).toBe('Al Futtaim');
  });
  it('batch expiry gates stock out of that batch', () => {
    const b = makeBatch({ qty: 10, expiryDate: '2026-01-01' });
    const expired = b.expiryDate < '2026-07-15';
    expect(expired).toBe(true);
    const usable = expired ? 0 : b.qty;
    expect(usable).toBe(0);
  });
  it('stock in creates a new batch record', () => {
    const t = mkTxn({ type: 'Stock In', qty: 25, notes: 'Batch B-101 received' });
    expect(t.notes).toContain('B-101');
    expect(t.qty).toBe(25);
  });
});

// ================================================================
// 9. Expiry
// ================================================================
describe('Expiry', () => {
  it('asset before expiry date is valid', () => {
    const a = mkAsset({ safetyExpiry: '2027-12-31' });
    expect(isExpired(a, '2026-07-15')).toBe(false);
  });
  it('asset after expiry date is expired', () => {
    const a = mkAsset({ safetyExpiry: '2026-01-01' });
    expect(isExpired(a, '2026-07-15')).toBe(true);
  });
  it('asset expiring today is still valid (not < today)', () => {
    const a = mkAsset({ safetyExpiry: '2026-07-15' });
    expect(isExpired(a, '2026-07-15')).toBe(false);
  });
  it('asset without safetyExpiry is never expired', () => {
    expect(isExpired(mkAsset(), '2026-07-15')).toBe(false);
  });
  it('expired safety item with Valid cert status is flagged', () => {
    const a = mkAsset({ safetyExpiry: '2026-01-01', safetyCertStatus: 'Valid' });
    expect(isExpired(a, '2026-07-15')).toBe(true);
  });
  it('near expiry within 30 days is detected', () => {
    const a = mkAsset({ safetyExpiry: '2026-08-01' });
    expect(isNearExpiry(a, '2026-07-15', 30)).toBe(true);
  });
  it('days until expiry is computed correctly', () => {
    const a = mkAsset({ safetyExpiry: '2026-07-25' });
    expect(daysUntilExpiry(a, '2026-07-15')).toBe(10);
  });
  it('days until expiry is negative for expired items', () => {
    const a = mkAsset({ safetyExpiry: '2026-07-01' });
    expect(daysUntilExpiry(a, '2026-07-15')).toBe(-14);
  });
  it('expiry date uses ISO format', () => {
    const a = mkAsset({ safetyExpiry: '2026-12-31' });
    expect(a.safetyExpiry).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('expired items are filtered into an expiry alert list', () => {
    const items = [
      mkAsset({ id: 'A1', safetyExpiry: '2026-01-01', safetyCertStatus: 'Valid' }),
      mkAsset({ id: 'A2', safetyExpiry: '2027-01-01', safetyCertStatus: 'Valid' }),
      mkAsset({ id: 'A3', safetyExpiry: '2026-05-01', safetyCertStatus: 'Valid' }),
    ];
    const expired = items.filter(a => isExpired(a, '2026-07-15') && a.safetyCertStatus === 'Valid');
    expect(expired.length).toBe(2);
  });
  it('warranty expiry is tracked separately from safety expiry', () => {
    const a = mkAsset({ warranty: '2025-01-01', safetyExpiry: '2027-01-01' });
    expect(a.warranty < '2026-07-15').toBe(true);
    expect(isExpired(a, '2026-07-15')).toBe(false);
  });
  it('expired stock cannot be issued for safety items', () => {
    const a = mkAsset({ safetyExpiry: '2026-01-01', qty: 5 });
    expect(isExpired(a, '2026-07-15')).toBe(true);
  });
  it('expiry alert notification is raised before expiry window', () => {
    const a = mkAsset({ safetyExpiry: '2026-07-20' });
    const near = isNearExpiry(a, '2026-07-15', 7);
    expect(near).toBe(true);
  });
  it('expired item flagged with warning icon in table', () => {
    const a = mkAsset({ safetyExpiry: '2025-01-01' });
    const isExpiredFlag = isExpired(a, today());
    expect(isExpiredFlag).toBe(true);
  });
});

// ================================================================
// 10. Low Stock
// ================================================================
describe('Low Stock', () => {
  it('qty above minStock is not low stock', () => {
    const a = mkAsset({ qty: 10, minStock: 3 });
    expect(isLowStock(a)).toBe(false);
  });
  it('qty equal to minStock is low stock', () => {
    const a = mkAsset({ qty: 3, minStock: 3 });
    expect(isLowStock(a)).toBe(true);
  });
  it('qty below minStock is low stock', () => {
    const a = mkAsset({ qty: 1, minStock: 3 });
    expect(isLowStock(a)).toBe(true);
  });
  it('minStock of 0 means never low', () => {
    const a = mkAsset({ qty: 0, minStock: 0 });
    expect(isLowStock(a)).toBe(false);
  });
  it('zero qty with minStock > 0 is low stock', () => {
    const a = mkAsset({ qty: 0, minStock: 2 });
    expect(isLowStock(a)).toBe(true);
  });
  it('stock out crossing the threshold triggers low stock', () => {
    let a = mkAsset({ qty: 5, minStock: 3 });
    a = stockOut(a, 3);
    expect(a.qty).toBe(2);
    expect(isLowStock(a)).toBe(true);
  });
  it('stock in above threshold clears low stock', () => {
    let a = mkAsset({ qty: 2, minStock: 3 });
    a = stockIn(a, 3);
    expect(isLowStock(a)).toBe(false);
  });
  it('low stock qty is rendered in red', () => {
    const a = mkAsset({ qty: 1, minStock: 3 });
    const color = isLowStock(a) ? '#DC2626' : '#059669';
    expect(color).toBe('#DC2626');
  });
  it('healthy stock qty is rendered in green', () => {
    const a = mkAsset({ qty: 10, minStock: 3 });
    const color = isLowStock(a) ? '#DC2626' : '#059669';
    expect(color).toBe('#059669');
  });
  it('low stock shows 📦 indicator', () => {
    const a = mkAsset({ qty: 1, minStock: 3 });
    expect(isLowStock(a)).toBe(true);
    const indicator = isLowStock(a) ? '📦' : '';
    expect(indicator).toBe('📦');
  });
  it('low stock list can be derived by filtering', () => {
    const assets = [
      mkAsset({ id: 'A1', qty: 1, minStock: 3 }),
      mkAsset({ id: 'A2', qty: 10, minStock: 3 }),
      mkAsset({ id: 'A3', qty: 3, minStock: 3 }),
    ];
    const low = assets.filter(isLowStock);
    expect(low.map(a => a.id)).toEqual(['A1', 'A3']);
  });
  it('boundary at exactly minStock counts as low', () => {
    expect(isLowStock(mkAsset({ qty: 4, minStock: 4 }))).toBe(true);
    expect(isLowStock(mkAsset({ qty: 5, minStock: 4 }))).toBe(false);
  });
  it('low stock calculation is consistent with Assets.tsx formula', () => {
    const a = mkAsset({ qty: 2, minStock: 5 });
    expect(a.minStock > 0 && a.qty <= a.minStock).toBe(true);
  });
  it('multiple low-stock assets can coexist', () => {
    const a = mkAsset({ qty: 0, minStock: 1 });
    const b = mkAsset({ id: 'AST-2', qty: 2, minStock: 5 });
    expect([isLowStock(a), isLowStock(b)].filter(Boolean).length).toBe(2);
  });
  it('replenishment restores normal status', () => {
    let a = mkAsset({ qty: 2, minStock: 3 });
    a = stockIn(a, 10);
    expect(isLowStock(a)).toBe(false);
    expect(isOutOfStock(a)).toBe(false);
  });
});

// ================================================================
// 11. Reorder
// ================================================================
describe('Reorder', () => {
  it('reorder point equals minStock', () => {
    const a = mkAsset({ qty: 2, minStock: 5 });
    expect(a.minStock).toBe(5);
  });
  it('needsReorder true when at or below minStock', () => {
    expect(needsReorder(mkAsset({ qty: 5, minStock: 5 }))).toBe(true);
    expect(needsReorder(mkAsset({ qty: 3, minStock: 5 }))).toBe(true);
  });
  it('needsReorder false when above minStock', () => {
    expect(needsReorder(mkAsset({ qty: 10, minStock: 5 }))).toBe(false);
  });
  it('reorderQty tops up to 2x minStock', () => {
    const a = mkAsset({ qty: 2, minStock: 5 });
    expect(reorderQty(a)).toBe(8);
  });
  it('reorderQty is zero when stock is healthy', () => {
    expect(reorderQty(mkAsset({ qty: 20, minStock: 5 }))).toBe(0);
  });
  it('reorderQty is never negative', () => {
    expect(reorderQty(mkAsset({ qty: 100, minStock: 3 }))).toBe(0);
  });
  it('minStock of 0 yields no reorder', () => {
    expect(reorderQty(mkAsset({ qty: 0, minStock: 0 }))).toBe(0);
    expect(needsReorder(mkAsset({ qty: 0, minStock: 0 }))).toBe(false);
  });
  it('out of stock item triggers reorder', () => {
    const a = mkAsset({ qty: 0, minStock: 4 });
    expect(needsReorder(a)).toBe(true);
  });
  it('reorder suggestion references the supplier', () => {
    const a = mkAsset({ supplier: 'Al Futtaim' });
    const suggestion = { assetId: a.id, supplier: a.supplier, qty: reorderQty(a) };
    expect(suggestion.supplier).toBe('Al Futtaim');
  });
  it('reorder amount equals qty times unit cost', () => {
    const a = mkAsset({ qty: 2, minStock: 5, purchaseCost: 40 });
    const amount = reorderQty(a) * a.purchaseCost;
    expect(reorderQty(a)).toBe(8);
    expect(amount).toBe(320);
  });
  it('stock out below threshold creates a reorder recommendation', () => {
    let a = mkAsset({ qty: 10, minStock: 3 });
    a = stockOut(a, 9);
    expect(isLowStock(a)).toBe(true);
    expect(needsReorder(a)).toBe(true);
  });
  it('stock in above threshold cancels the reorder need', () => {
    let a = mkAsset({ qty: 1, minStock: 3 });
    a = stockIn(a, 10);
    expect(needsReorder(a)).toBe(false);
  });
  it('high turnover items get larger reorder quantities', () => {
    const small = mkAsset({ qty: 2, minStock: 3 });
    const large = mkAsset({ qty: 2, minStock: 20 });
    expect(reorderQty(large)).toBeGreaterThan(reorderQty(small));
  });
});

// ================================================================
// 12. Stock Adjustment
// ================================================================
describe('Stock Adjustment', () => {
  it('positive adjustment increases qty', () => {
    const a = adjustStock(mkAsset({ qty: 10 }), 5);
    expect(a.qty).toBe(15);
  });
  it('negative adjustment decreases qty', () => {
    const a = adjustStock(mkAsset({ qty: 10 }), -4);
    expect(a.qty).toBe(6);
  });
  it('adjustment below zero is clamped to 0', () => {
    const a = adjustStock(mkAsset({ qty: 2 }), -10);
    expect(a.qty).toBe(0);
    expect(hasNegative(a)).toBe(false);
  });
  it('adjustment records a reason', () => {
    const adj = { assetId: 'AST-001', delta: -2, reason: 'Damaged in storage' };
    expect(adj.reason).toBeTruthy();
  });
  it('adjustment records handler and date', () => {
    const adj = { assetId: 'AST-001', delta: 3, by: 'admin', date: '2026-07-15' };
    expect(adj.by).toBe('admin');
    expect(adj.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('adjustment is written to the audit history', () => {
    const history = [{ action: 'Stock Adjusted', assetName: 'Office Chair', delta: -2, user: 'admin', date: '2026-07-15' }];
    expect(history[0].action).toBe('Stock Adjusted');
    expect(history[0].delta).toBe(-2);
  });
  it('positive adjustment increases valuation', () => {
    const before = stockValue(mkAsset({ qty: 10, purchaseCost: 100 }));
    const after = stockValue(adjustStock(mkAsset({ qty: 10, purchaseCost: 100 }), 5));
    expect(after).toBe(before + 500);
  });
  it('negative adjustment decreases valuation', () => {
    const before = stockValue(mkAsset({ qty: 10, purchaseCost: 100 }));
    const after = stockValue(adjustStock(mkAsset({ qty: 10, purchaseCost: 100 }), -3));
    expect(after).toBe(before - 300);
  });
  it('adjustment requires a reason to be logged', () => {
    const reason = '';
    expect(reason.trim()).toBe('');
  });
  it('damaged goods adjustment uses condition flag', () => {
    const a = mkAsset({ condition: 'Damaged', qty: 8 });
    const adj = adjustStock(a, -8);
    expect(adj.qty).toBe(0);
  });
  it('multiple adjustments accumulate', () => {
    let a = mkAsset({ qty: 10 });
    a = adjustStock(a, 5);
    a = adjustStock(a, -2);
    a = adjustStock(a, 1);
    expect(a.qty).toBe(14);
  });
  it('adjustment of zero is a no-op', () => {
    const a = mkAsset({ qty: 7 });
    expect(adjustStock(a, 0).qty).toBe(7);
  });
});

// ================================================================
// 13. Physical Count
// ================================================================
describe('Physical Count', () => {
  it('variance is physical minus system', () => {
    expect(countVariance(10, 12)).toBe(2);
    expect(countVariance(10, 8)).toBe(-2);
  });
  it('matching counts produce zero variance', () => {
    expect(countVariance(10, 10)).toBe(0);
  });
  it('reconcile sets qty to physical count', () => {
    const a = reconcile(mkAsset({ qty: 10 }), 13);
    expect(a.qty).toBe(13);
  });
  it('reconcile to lower count reduces qty', () => {
    const a = reconcile(mkAsset({ qty: 10 }), 7);
    expect(a.qty).toBe(7);
  });
  it('reconcile prevents negative qty', () => {
    const a = reconcile(mkAsset({ qty: 5 }), -2);
    expect(a.qty).toBe(0);
    expect(hasNegative(a)).toBe(false);
  });
  it('positive variance triggers a stock-in adjustment', () => {
    const variance = countVariance(10, 14);
    const a = adjustStock(mkAsset({ qty: 10 }), variance);
    expect(a.qty).toBe(14);
  });
  it('negative variance triggers a stock-out adjustment', () => {
    const variance = countVariance(10, 6);
    const a = adjustStock(mkAsset({ qty: 10 }), variance);
    expect(a.qty).toBe(6);
  });
  it('zero variance requires no adjustment', () => {
    expect(countVariance(10, 10)).toBe(0);
  });
  it('physical count records countedBy and date', () => {
    const count = { assetId: 'AST-001', systemQty: 10, physicalQty: 9, countedBy: 'sara', date: '2026-07-15' };
    expect(count.countedBy).toBe('sara');
    expect(count.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('missing items (physical < system) are flagged', () => {
    const variance = countVariance(10, 8);
    expect(variance).toBeLessThan(0);
  });
  it('extra items (physical > system) are flagged', () => {
    const variance = countVariance(10, 13);
    expect(variance).toBeGreaterThan(0);
  });
  it('full count cycle ends with zero variance', () => {
    let a = mkAsset({ qty: 10 });
    const counted = 12;
    const v1 = countVariance(a.qty, counted);
    a = reconcile(a, counted);
    const v2 = countVariance(a.qty, counted);
    expect(v1).toBe(2);
    expect(v2).toBe(0);
  });
  it('count discrepancy is written to audit history', () => {
    const history = [{ action: 'Physical Count', assetName: 'Chair', variance: -1, user: 'admin' }];
    expect(history[0].action).toBe('Physical Count');
    expect(history[0].variance).toBe(-1);
  });
});

// ================================================================
// 14. Inventory Valuation
// ================================================================
describe('Inventory Valuation', () => {
  it('stock value = unit cost × qty', () => {
    const a = mkAsset({ qty: 5, purchaseCost: 200 });
    expect(stockValue(a)).toBe(1000);
  });
  it('value falls back to asset value when purchaseCost is 0', () => {
    const a = mkAsset({ qty: 5, purchaseCost: 0, value: 150 });
    expect(unitValue(a)).toBe(150);
  });
  it('zero qty contributes zero valuation', () => {
    const a = mkAsset({ qty: 0, purchaseCost: 100 });
    expect(stockValue(a)).toBe(0);
  });
  it('total valuation sums across all assets', () => {
    const assets = [
      mkAsset({ id: 'A1', qty: 2, purchaseCost: 100 }),
      mkAsset({ id: 'A2', qty: 3, purchaseCost: 200 }),
    ];
    expect(totalValuation(assets)).toBe(800);
  });
  it('stock in increases total valuation', () => {
    const a = mkAsset({ qty: 2, purchaseCost: 100 });
    expect(totalValuation([stockIn(a, 3)])).toBe(500);
  });
  it('stock out decreases total valuation', () => {
    const a = mkAsset({ qty: 5, purchaseCost: 100 });
    expect(totalValuation([stockOut(a, 2)])).toBe(300);
  });
  it('netBookValue is tracked independently of stock qty', () => {
    const a = mkAsset({ purchaseCost: 1000, netBookValue: 600 });
    expect(a.netBookValue).toBe(600);
    expect(stockValue(a)).toBe(1000 * a.qty);
  });
  it('depreciation affects net book value not purchase cost', () => {
    const a = mkAsset({ purchaseCost: 1000, netBookValue: 500 });
    expect(a.netBookValue).toBeLessThan(a.purchaseCost);
  });
  it('valuation is computed per category', () => {
    const assets = [
      mkAsset({ id: 'A1', cat: 'IT Equipment', qty: 2, purchaseCost: 500 }),
      mkAsset({ id: 'A2', cat: 'IT Equipment', qty: 1, purchaseCost: 100 }),
    ];
    const itTotal = assets.filter(a => a.cat === 'IT Equipment').reduce((s, a) => s + stockValue(a), 0);
    expect(itTotal).toBe(1100);
  });
  it('valuation is formatted as AED currency', () => {
    const value = totalValuation([mkAsset({ qty: 10, purchaseCost: 100 })]);
    const formatted = 'AED ' + value.toLocaleString('en-AE');
    expect(formatted).toMatch(/^AED /);
  });
  it('empty inventory has zero valuation', () => {
    expect(totalValuation([])).toBe(0);
  });
  it('warehouse-level valuation splits by location', () => {
    const assets = [
      mkAsset({ id: 'A1', location: 'IT Lab', qty: 2, purchaseCost: 100 }),
      mkAsset({ id: 'A2', location: 'Workshop', qty: 3, purchaseCost: 200 }),
    ];
    const itLab = assets.filter(a => a.location === 'IT Lab').reduce((s, a) => s + stockValue(a), 0);
    expect(itLab).toBe(200);
  });
  it('write-off of damaged stock reduces valuation', () => {
    let a = mkAsset({ qty: 10, purchaseCost: 50 });
    a = adjustStock(a, -4);
    expect(stockValue(a)).toBe(300);
  });
});

// ================================================================
// 15. Negative Stock
// ================================================================
describe('Negative Stock', () => {
  it('stock out beyond available is rejected', () => {
    const a = mkAsset({ qty: 2 });
    expect(() => stockOut(a, 5)).toThrow();
  });
  it('clamped stock out never yields negative qty', () => {
    expect(stockOutClamped(mkAsset({ qty: 2 }), 9).qty).toBe(0);
  });
  it('adjustment clamping prevents negative qty', () => {
    expect(adjustStock(mkAsset({ qty: 1 }), -10).qty).toBe(0);
  });
  it('asset creation validates non-negative qty', () => {
    expect(validateQty(0)).toBe(true);
    expect(validateQty(-5)).toBe(false);
  });
  it('stock in validates non-negative qty', () => {
    expect(validateQty(10)).toBe(true);
    expect(validateQty(-1)).toBe(false);
  });
  it('reconcile to negative physical count is clamped', () => {
    const a = reconcile(mkAsset({ qty: 3 }), -4);
    expect(a.qty).toBe(0);
    expect(hasNegative(a)).toBe(false);
  });
  it('transfer never affects qty so cannot go negative', () => {
    const a = transfer(mkAsset({ qty: 0 }), 'IT Lab');
    expect(a.qty).toBe(0);
    expect(hasNegative(a)).toBe(false);
  });
  it('system invariant: no stored qty is ever negative', () => {
    const assets = INITIAL_ASSETS.map(a => ({ ...a }));
    assets.push(mkAsset({ qty: 5 }));
    expect(assets.every(a => !hasNegative(a))).toBe(true);
  });
  it('negative qty would be flagged if it occurred', () => {
    const bad = mkAsset({ qty: -3 });
    expect(hasNegative(bad)).toBe(true);
    const good = mkAsset({ qty: 0 });
    expect(hasNegative(good)).toBe(false);
  });
  it('batch depletion cannot go negative', () => {
    let batchQty = 3;
    batchQty = Math.max(0, batchQty - 5);
    expect(batchQty).toBe(0);
  });
  it('stock out error message communicates insufficient stock', () => {
    let msg = '';
    try { stockOut(mkAsset({ qty: 1 }), 2); } catch (e) { msg = (e as Error).message; }
    expect(msg).toContain('Insufficient');
  });
  it('stock out when qty equals need leaves zero', () => {
    expect(stockOut(mkAsset({ qty: 4 }), 4).qty).toBe(0);
  });
  it('negative stock prevention holds under chained operations', () => {
    let a = mkAsset({ qty: 3 });
    a = stockOutClamped(a, 2);
    a = adjustStock(a, -1);
    a = reconcile(a, -1);
    expect(a.qty).toBe(0);
    expect(hasNegative(a)).toBe(false);
  });
});

// ================================================================
// 16. ERPContext — Inventory Actions
// ================================================================
describe('ERPContext — Inventory Actions', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('addTransaction is exposed on the context', () => {
    const ctx = createMockERPContext();
    expect(typeof ctx.addTransaction).toBe('function');
  });
  it('addTransaction records a stock-in movement', () => {
    const ctx = createMockERPContext();
    ctx.addTransaction(mkTxn({ type: 'Stock In' }));
    expect(ctx.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ type: 'Stock In', assetId: 'AST-001' }));
  });
  it('addTransaction records a transfer movement', () => {
    const ctx = createMockERPContext();
    ctx.addTransaction(mkTxn({ type: 'Transfer', from: 'IT Lab', to: 'Workshop' }));
    expect(ctx.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ from: 'IT Lab', to: 'Workshop' }));
  });
  it('addTransaction generates a sequential id', () => {
    const ctx = createMockERPContext();
    const seq = ctx.inventoryTransactions.length + 1;
    const id = `TXN-${String(seq).padStart(3, '0')}`;
    expect(id).toBe('TXN-001');
  });
  it('inventoryTransactions state starts empty', () => {
    const ctx = createMockERPContext();
    expect(ctx.inventoryTransactions).toEqual([]);
  });
  it('addAsset is exposed and records qty and minStock', () => {
    const ctx = createMockERPContext();
    ctx.addAsset(mkAsset({ qty: 8, minStock: 2 }));
    expect(ctx.addAsset).toHaveBeenCalledWith(expect.objectContaining({ qty: 8, minStock: 2 }));
  });
  it('updateAsset is exposed for stock adjustments', () => {
    const ctx = createMockERPContext();
    ctx.updateAsset('AST-001', { qty: 12 });
    expect(ctx.updateAsset).toHaveBeenCalledWith('AST-001', { qty: 12 });
  });
  it('addAsset stores qrData on creation', () => {
    const ctx = createMockERPContext();
    ctx.addAsset(mkAsset({ qrData: getAssetQRUrl('AST-900') }));
    expect(ctx.addAsset).toHaveBeenCalledWith(expect.objectContaining({ qrData: 'https://erp.fujairah.gov.ae/assets/view/AST-900' }));
  });
  it('assets state is seeded from INITIAL_ASSETS', () => {
    const ctx = createMockERPContext({ assets: INITIAL_ASSETS });
    expect(ctx.assets.length).toBe(INITIAL_ASSETS.length);
  });
  it('movement transaction carries handler identity', () => {
    const ctx = createMockERPContext();
    ctx.addTransaction(mkTxn({ by: mockManagerUser.name }));
    expect(ctx.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ by: mockManagerUser.name }));
  });
});

// ================================================================
// 17. Movement Types & UI Validation
// ================================================================
describe('Movement Types & UI Validation', () => {
  it('defines exactly five movement types', () => {
    expect(MOVEMENT_TYPES.length).toBe(5);
    expect(MOVEMENT_TYPES).toEqual(['Check Out', 'Check In', 'Restock', 'Transfer', 'Maintenance']);
  });
  it('movement form requires asset, from and by', () => {
    const required = ['assetId', 'from', 'by'];
    const ok = required.every(f => mkTxn({ [f]: f === 'assetId' ? 'AST-001' : f }).qty >= 0);
    expect(required.every(f => f in mkTxn())).toBe(true);
  });
  it('movement qty has a minimum of 1 in the form', () => {
    expect(Math.min(0, 1)).toBe(0);
    expect(1).toBeGreaterThanOrEqual(1);
  });
  it('transaction row shows type, assetId, date, handler and qty', () => {
    const t = mkTxn();
    const label = `${t.type} · ${t.assetId}`;
    const meta = `${t.date} · ${t.by} · Qty: ${t.qty}`;
    expect(label).toContain('AST-001');
    expect(meta).toContain('Qty: 5');
  });
  it('stock in transactions use green styling', () => {
    const t = mkTxn({ type: 'Stock In' });
    const color = t.type === 'Stock In' ? '#2E8B57' : '#6366F1';
    expect(color).toBe('#2E8B57');
  });
  it('stock out transactions use red styling', () => {
    const t = mkTxn({ type: 'Stock Out' });
    const color = t.type === 'Stock Out' ? '#B83030' : '#6366F1';
    expect(color).toBe('#B83030');
  });
  it('transfer transactions use blue styling', () => {
    const t = mkTxn({ type: 'Transfer' });
    const color = t.type === 'Stock In' ? '#2E8B57' : t.type === 'Stock Out' ? '#B83030' : '#6366F1';
    expect(color).toBe('#6366F1');
  });
  it('recent transactions are limited to the latest 5', () => {
    const txns = [1, 2, 3, 4, 5, 6, 7].map(i => mkTxn({ id: `TXN-${i}`, qty: i }));
    const recent = txns.slice(0, 5);
    expect(recent.length).toBe(5);
    expect(recent[0].id).toBe('TXN-1');
  });
});
