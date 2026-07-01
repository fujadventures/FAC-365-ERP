import type { Asset, InventoryTransaction, Supplier, AssetRequest, AssetIssueRecord, AssetInspection, AssetHistoryEntry } from '@/types';
import officeAssets from './office-assets.json';

function normalizeAsset(a: any): Asset {
  return {
    ...a,
    purchaseYear: a.purchaseYear ? String(a.purchaseYear) : undefined,
    expectedLife: a.expectedLife ? Number(a.expectedLife) : undefined,
    ageYears: a.ageYears ? Number(a.ageYears) : undefined,
    netBookValue: a.netBookValue ? Number(a.netBookValue) : 0,
    purchaseCost: Number(a.purchaseCost) || 0,
    value: Number(a.value) || 0,
    qty: Number(a.qty) || 1,
    minStock: Number(a.minStock) || 0,
    maintInterval: Number(a.maintInterval) || 0,
  };
}

export const INITIAL_ASSETS: Asset[] = (officeAssets as any[]).map(normalizeAsset);

export const INITIAL_INVENTORY_TRANSACTIONS: InventoryTransaction[] = [];

export const INITIAL_ASSET_REQUESTS: AssetRequest[] = [];

export const INITIAL_ASSET_HISTORY: AssetHistoryEntry[] = [];

export const INITIAL_ASSET_INSPECTIONS: AssetInspection[] = [];

export const SUPPLIERS: Supplier[] = [];

export const ASSET_CATS: { cat: string; subcats: string[] }[] = [
  { cat: 'Furniture & Fixtures', subcats: ['Furniture', 'Office Furniture', 'Desks', 'Chairs', 'Tables', 'Cabinets', 'Storage'] },
  { cat: 'IT Equipment', subcats: ['Workstations', 'Laptops', 'Printers', 'Peripherals', 'Networking', 'Servers', 'Accessories'] },
  { cat: 'Tools & Equipment', subcats: ['Tools', 'Equipment', 'Other'] },
];
