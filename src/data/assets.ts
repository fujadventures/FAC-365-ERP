import type { Asset, InventoryTransaction, Supplier, AssetRequest, AssetIssueRecord, AssetInspection, AssetHistoryEntry } from '@/types';
import officeAssets from './office-assets.json';

export const INITIAL_ASSETS: Asset[] = officeAssets as Asset[];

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
