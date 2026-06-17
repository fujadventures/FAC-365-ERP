'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import { EMPLOYEES } from '@/data/employees';
import type { Asset, AssetRequest, AssetInspection, AssetHistoryEntry } from '@/types';

type View = 'dashboard' | 'climbing' | 'trekking' | 'safety' | 'comms' | 'support' | 'requests' | 'inspections';

const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard',           icon: '📊' },
  { id: 'climbing',  label: 'Climbing Equipment',  icon: '🧗' },
  { id: 'trekking',  label: 'Trekking & Outdoor Gear', icon: '🏕️' },
  { id: 'safety',    label: 'Safety Equipment',    icon: '🛟' },
  { id: 'comms',     label: 'Communication & Tracking', icon: '📡' },
  { id: 'support',   label: 'Support Equipment',   icon: '🧰' },
  { id: 'requests',  label: 'Requests',            icon: '📋' },
  { id: 'inspections', label: 'Inspections',       icon: '🔍' },
];

const CAT_MAP: Record<View, { cat: string; subcats: string[] }> = {
  dashboard: { cat: '', subcats: [] },
  climbing: { cat: 'Climbing', subcats: ['Helmets', 'Harnesses', 'Ropes (Static / Dynamic)', 'Carabiners', 'Belay Devices', 'Quickdraws', 'Climbing Shoes', 'Chalk Bags'] },
  trekking: { cat: 'Trekking & Outdoor', subcats: ['Backpacks', 'Tents', 'Sleeping Bags', 'Mats', 'Trekking Poles', 'Torches / Headlamps'] },
  safety: { cat: 'Safety', subcats: ['First Aid Kits', 'Safety Locks', 'Emergency Ropes', 'Rescue Kits', 'Reflective Jackets'] },
  comms: { cat: 'Communication & Tracking', subcats: ['Walkie Talkies', 'GPS Devices', 'Radio Units', 'Emergency Beacons'] },
  support: { cat: 'Support', subcats: ['Tool Kits', 'Repair Kits', 'Batteries / Power Banks', 'Water Containers'] },
  requests: { cat: '', subcats: [] },
  inspections: { cat: '', subcats: [] },
};

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
};

const LS = {
  ITEMS: 'adv_items', REQUESTS: 'adv_requests', INSPECTIONS: 'adv_inspections', HISTORY: 'adv_history',
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);
const formatCurrency = (n: number) => 'AED ' + n.toLocaleString('en-AE');

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Available: 'badge-green', 'In Use': 'badge-blue', 'In Maintenance': 'badge-gold', Retired: 'badge-gray', Damaged: 'badge-red',
    New: 'badge-green', Good: 'badge-blue', Worn: 'badge-gold', 'Needs Repair': 'badge-gold',
    Pending: 'badge-gold', Approved: 'badge-green', Issued: 'badge-blue', Rejected: 'badge-red', Returned: 'badge-gray',
    Pass: 'badge-green', Fail: 'badge-red', 'Requires Repair': 'badge-gold',
    Valid: 'badge-green', Expired: 'badge-red',
    Low: 'badge-gray', Medium: 'badge-blue', High: 'badge-gold', Urgent: 'badge-red',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 10 }}>{s}</span>;
};

const subcatIcon: Record<string, string> = {
  Helmets: '⛑️', Harnesses: '🪢', Ropes: '🪢', 'Ropes (Static / Dynamic)': '🪢', Carabiners: '🔗', 'Belay Devices': '🧗', Quickdraws: '🔗', 'Climbing Shoes': '👟', 'Chalk Bags': '👜',
  Backpacks: '🎒', Tents: '🏕️', 'Sleeping Bags': '🛌', Mats: '📏', 'Trekking Poles': '🏔️', 'Torches/Headlamps': '🔦', 'Torches / Headlamps': '🔦',
  'First Aid Kits': '🩹', 'Safety Locks': '🔒', 'Emergency Ropes': '🪢', 'Rescue Kits': '🚑', 'Reflective Jackets': '🦺',
  'Walkie Talkies': '📻', 'GPS Devices': '📍', 'Radio Units': '📡', 'Emergency Beacons': '🆘',
  'Tool Kits': '🔧', 'Repair Kits': '🔨', 'Batteries/Power Banks': '🔋', 'Batteries / Power Banks': '🔋', 'Water Containers': '💧',
};

const printContent = (title: string, bodyHtml: string) => {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; padding: 30px 40px; }
      h1 { font-size: 22px; color: #1A6B4A; }
      .header { text-align: center; margin-bottom: 24px; border-bottom: 3px solid #1A6B4A; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
      th { background: #1A6B4A; color: #fff; padding: 8px 10px; text-align: left; }
      td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
      tr:nth-child(even) td { background: #f8fafc; }
      .badge { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; }
      .badge-green { background: #dcfce7; color: #166534; }
      .badge-red { background: #fee2e2; color: #b83030; }
      .badge-gold { background: #fef3c7; color: #92400e; }
      .badge-blue { background: #dbeafe; color: #1e40af; }
      .badge-gray { background: #f1f5f9; color: #475569; }
      @media print { body { padding: 20px; } }
    </style></head><body>
    <div class="header"><h1>Fujairah Adventures Centre</h1><div class="meta">${title} · ${now()}</div></div>
    ${bodyHtml}
    <script>window.print()</script></body></html>`);
  w.document.close();
};

const LOCATIONS = ['Store Room A', 'Store Room B', 'Climbing Gear Room', 'Camping Store', 'First Aid Station', 'Training Centre', 'Vehicle Bay', 'Field'];

const INITIAL_ADV_ITEMS: Asset[] = [
  // 🧗 Climbing Equipment
  { id: 'AE-001', name: 'Petzl Vertex Vent Helmet', cat: 'Climbing', subcat: 'Helmets', dept: 'Adventure', location: 'Climbing Gear Room', status: 'Available', condition: 'New', value: 450, purchaseDate: '2026-01-15', purchaseCost: 480, supplier: 'Adventure Supply Co.', warranty: '2028-01-15', assignedTo: 'Climbing Gear Room', assignedEmp: '', qty: 20, unit: 'unit', minStock: 5, lastMaint: '2026-03-01', nextMaint: '2026-09-01', maintInterval: 180, notes: '20x climbing helmets for guided tours & training', image: '', qrData: 'AE-001|Petzl Vertex|Climbing|Available|New|Climbing Gear Room', usageCount: 12, lastInspected: '2026-03-01', safetyExpiry: '2027-01-15', safetyCertStatus: 'Valid' },
  { id: 'AE-002', name: 'Black Diamond Momentum Harness', cat: 'Climbing', subcat: 'Harnesses', dept: 'Adventure', location: 'Climbing Gear Room', status: 'Available', condition: 'New', value: 320, purchaseDate: '2026-01-15', purchaseCost: 350, supplier: 'Adventure Supply Co.', warranty: '2028-01-15', assignedTo: 'Climbing Gear Room', assignedEmp: '', qty: 15, unit: 'unit', minStock: 5, lastMaint: '2026-02-15', nextMaint: '2026-08-15', maintInterval: 180, notes: '15x adjustable harnesses for all skill levels', image: '', qrData: 'AE-002|BD Momentum|Climbing|Available|New|Climbing Gear Room', usageCount: 8, lastInspected: '2026-02-15', safetyExpiry: '2027-01-15', safetyCertStatus: 'Valid' },
  { id: 'AE-003', name: 'Mammut 10mm Dynamic Rope 60m', cat: 'Climbing', subcat: 'Ropes (Static / Dynamic)', dept: 'Adventure', location: 'Climbing Gear Room', status: 'Available', condition: 'Good', value: 1200, purchaseDate: '2025-06-01', purchaseCost: 1350, supplier: 'Adventure Supply Co.', warranty: '2027-06-01', assignedTo: 'Climbing Gear Room', assignedEmp: '', qty: 10, unit: 'set', minStock: 3, lastMaint: '2026-04-10', nextMaint: '2026-10-10', maintInterval: 180, notes: '10x 60m dynamic ropes for lead climbing & top rope', image: '', qrData: 'AE-003|Mammut 10mm 60m|Climbing|Available|Good|Climbing Gear Room', usageCount: 35, lastInspected: '2026-04-10', safetyExpiry: '2027-06-01', safetyCertStatus: 'Valid' },
  { id: 'AE-004', name: 'DMM Aero Carabiner Screwgate', cat: 'Climbing', subcat: 'Carabiners', dept: 'Adventure', location: 'Climbing Gear Room', status: 'Available', condition: 'New', value: 85, purchaseDate: '2026-02-01', purchaseCost: 95, supplier: 'Adventure Supply Co.', warranty: '2028-02-01', assignedTo: 'Climbing Gear Room', assignedEmp: '', qty: 50, unit: 'unit', minStock: 15, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '50x screwgate carabiners for belay & anchors', image: '', qrData: 'AE-004|DMM Aero Carabiner|Climbing|Available|New|Climbing Gear Room', usageCount: 5, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-005', name: 'Black Diamond ATC Guide Belay Device', cat: 'Climbing', subcat: 'Belay Devices', dept: 'Adventure', location: 'Climbing Gear Room', status: 'Available', condition: 'New', value: 150, purchaseDate: '2026-02-01', purchaseCost: 170, supplier: 'Adventure Supply Co.', warranty: '2028-02-01', assignedTo: 'Climbing Gear Room', assignedEmp: '', qty: 12, unit: 'unit', minStock: 4, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '12x ATC Guide devices for belaying & rappelling', image: '', qrData: 'AE-005|BD ATC Guide|Climbing|Available|New|Climbing Gear Room', usageCount: 3, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-006', name: 'Petzl Djinn Axess Quickdraw', cat: 'Climbing', subcat: 'Quickdraws', dept: 'Adventure', location: 'Climbing Gear Room', status: 'Available', condition: 'New', value: 65, purchaseDate: '2026-02-01', purchaseCost: 75, supplier: 'Adventure Supply Co.', warranty: '2028-02-01', assignedTo: 'Climbing Gear Room', assignedEmp: '', qty: 30, unit: 'unit', minStock: 10, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '30x quickdraws for sport climbing routes', image: '', qrData: 'AE-006|Petzl Djinn Axess|Climbing|Available|New|Climbing Gear Room', usageCount: 2, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-007', name: 'La Sportiva Miura VS Climbing Shoes', cat: 'Climbing', subcat: 'Climbing Shoes', dept: 'Adventure', location: 'Store Room A', status: 'Available', condition: 'New', value: 680, purchaseDate: '2026-03-01', purchaseCost: 750, supplier: 'Adventure Supply Co.', warranty: '2027-03-01', assignedTo: 'Store Room A', assignedEmp: '', qty: 20, unit: 'pair', minStock: 6, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '20 pairs size 38-45 for rental & courses', image: '', qrData: 'AE-007|La Sportiva Miura VS|Climbing|Available|New|Store Room A', usageCount: 18, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-008', name: 'Black Diamond Mojo Chalk Bag', cat: 'Climbing', subcat: 'Chalk Bags', dept: 'Adventure', location: 'Store Room A', status: 'Available', condition: 'New', value: 55, purchaseDate: '2026-03-01', purchaseCost: 60, supplier: 'Adventure Supply Co.', warranty: '', assignedTo: 'Store Room A', assignedEmp: '', qty: 25, unit: 'unit', minStock: 8, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '25x chalk bags with belt loop', image: '', qrData: 'AE-008|BD Mojo Chalk Bag|Climbing|Available|New|Store Room A', usageCount: 20, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  // 🏕️ Trekking & Outdoor Gear
  { id: 'AE-009', name: 'Osprey Atmos 65L AG Backpack', cat: 'Trekking & Outdoor', subcat: 'Backpacks', dept: 'Adventure', location: 'Camping Store', status: 'Available', condition: 'New', value: 850, purchaseDate: '2026-01-20', purchaseCost: 920, supplier: 'Al Hamra Trading', warranty: '2028-01-20', assignedTo: 'Camping Store', assignedEmp: '', qty: 10, unit: 'unit', minStock: 3, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '10x 65L backpacks for multi-day treks', image: '', qrData: 'AE-009|Osprey Atmos 65L|Trekking & Outdoor|Available|New|Camping Store', usageCount: 6, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-010', name: 'MSR Hubba Hubba NX 2-Person Tent', cat: 'Trekking & Outdoor', subcat: 'Tents', dept: 'Adventure', location: 'Camping Store', status: 'Available', condition: 'Good', value: 1400, purchaseDate: '2025-11-10', purchaseCost: 1550, supplier: 'Al Hamra Trading', warranty: '2027-11-10', assignedTo: 'Camping Store', assignedEmp: '', qty: 8, unit: 'set', minStock: 3, lastMaint: '2026-03-05', nextMaint: '2026-09-05', maintInterval: 180, notes: '8x 2-person lightweight tents for camping trips', image: '', qrData: 'AE-010|MSR Hubba Hubba|Trekking & Outdoor|Available|Good|Camping Store', usageCount: 14, lastInspected: '2026-03-05', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-011', name: 'Mountain Hardwear Lamina -20 Sleeping Bag', cat: 'Trekking & Outdoor', subcat: 'Sleeping Bags', dept: 'Adventure', location: 'Camping Store', status: 'Available', condition: 'New', value: 550, purchaseDate: '2026-02-10', purchaseCost: 600, supplier: 'Al Hamra Trading', warranty: '2028-02-10', assignedTo: 'Camping Store', assignedEmp: '', qty: 12, unit: 'unit', minStock: 4, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '12x -20°C synthetic sleeping bags for cold-weather camping', image: '', qrData: 'AE-011|MHW Lamina -20|Trekking & Outdoor|Available|New|Camping Store', usageCount: 4, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-012', name: 'Therm-a-Rest Z Lite Sol Sleeping Mat', cat: 'Trekking & Outdoor', subcat: 'Mats', dept: 'Adventure', location: 'Camping Store', status: 'Available', condition: 'New', value: 120, purchaseDate: '2026-02-10', purchaseCost: 135, supplier: 'Al Hamra Trading', warranty: '', assignedTo: 'Camping Store', assignedEmp: '', qty: 15, unit: 'unit', minStock: 5, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '15x closed-cell foam sleeping mats', image: '', qrData: 'AE-012|Therm-a-Rest Z Lite|Trekking & Outdoor|Available|New|Camping Store', usageCount: 7, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-013', name: 'Black Diamond Alpine Carbon Cork Trekking Poles', cat: 'Trekking & Outdoor', subcat: 'Trekking Poles', dept: 'Adventure', location: 'Camping Store', status: 'Available', condition: 'New', value: 420, purchaseDate: '2026-02-15', purchaseCost: 460, supplier: 'Al Hamra Trading', warranty: '2028-02-15', assignedTo: 'Camping Store', assignedEmp: '', qty: 20, unit: 'pair', minStock: 6, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '20 pairs of carbon trekking poles with cork grips', image: '', qrData: 'AE-013|BD Alpine Carbon Poles|Trekking & Outdoor|Available|New|Camping Store', usageCount: 10, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-014', name: 'Petzl Tikka Core Headlamp', cat: 'Trekking & Outdoor', subcat: 'Torches / Headlamps', dept: 'Adventure', location: 'Store Room A', status: 'Available', condition: 'New', value: 180, purchaseDate: '2026-03-01', purchaseCost: 200, supplier: 'Adventure Supply Co.', warranty: '2028-03-01', assignedTo: 'Store Room A', assignedEmp: '', qty: 30, unit: 'unit', minStock: 10, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '30x rechargeable headlamps for night activities', image: '', qrData: 'AE-014|Petzl Tikka Core|Trekking & Outdoor|Available|New|Store Room A', usageCount: 15, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  // 🛟 Safety Equipment
  { id: 'AE-015', name: 'ANSI-Compliant First Aid Kit (50 Person)', cat: 'Safety', subcat: 'First Aid Kits', dept: 'Adventure', location: 'First Aid Station', status: 'Available', condition: 'Good', value: 350, purchaseDate: '2026-01-05', purchaseCost: 380, supplier: 'National Safety LLC', warranty: '2027-01-05', assignedTo: 'First Aid Station', assignedEmp: '', qty: 15, unit: 'set', minStock: 5, lastMaint: '2026-04-01', nextMaint: '2026-10-01', maintInterval: 180, notes: '15x comprehensive first aid kits for field & base', image: '', qrData: 'AE-015|ANSI First Aid Kit|Safety|Available|Good|First Aid Station', usageCount: 8, lastInspected: '2026-04-01', safetyExpiry: '2027-01-05', safetyCertStatus: 'Valid' },
  { id: 'AE-016', name: 'Petzl ASAP Lock Safety Lock', cat: 'Safety', subcat: 'Safety Locks', dept: 'Adventure', location: 'Climbing Gear Room', status: 'Available', condition: 'New', value: 280, purchaseDate: '2026-03-01', purchaseCost: 310, supplier: 'Adventure Supply Co.', warranty: '2028-03-01', assignedTo: 'Climbing Gear Room', assignedEmp: '', qty: 10, unit: 'unit', minStock: 3, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '10x ASAP mobile fall arresters for high-angle work', image: '', qrData: 'AE-016|Petzl ASAP Lock|Safety|Available|New|Climbing Gear Room', usageCount: 2, lastInspected: '', safetyExpiry: '2028-03-01', safetyCertStatus: 'Valid' },
  { id: 'AE-017', name: 'Beal APTRA 9mm Static Emergency Rope 50m', cat: 'Safety', subcat: 'Emergency Ropes', dept: 'Adventure', location: 'Climbing Gear Room', status: 'Available', condition: 'Good', value: 650, purchaseDate: '2025-08-15', purchaseCost: 720, supplier: 'Adventure Supply Co.', warranty: '2027-08-15', assignedTo: 'Climbing Gear Room', assignedEmp: '', qty: 8, unit: 'set', minStock: 2, lastMaint: '2026-03-20', nextMaint: '2026-09-20', maintInterval: 180, notes: '8x 50m static ropes for rescue & emergency', image: '', qrData: 'AE-017|Beal APTRA 9mm|Safety|Available|Good|Climbing Gear Room', usageCount: 5, lastInspected: '2026-03-20', safetyExpiry: '2027-08-15', safetyCertStatus: 'Valid' },
  { id: 'AE-018', name: 'First Care Rescue Kit (Complete)', cat: 'Safety', subcat: 'Rescue Kits', dept: 'Adventure', location: 'First Aid Station', status: 'Available', condition: 'Good', value: 2200, purchaseDate: '2025-10-01', purchaseCost: 2500, supplier: 'National Safety LLC', warranty: '2027-10-01', assignedTo: 'First Aid Station', assignedEmp: '', qty: 5, unit: 'set', minStock: 2, lastMaint: '2026-04-10', nextMaint: '2026-10-10', maintInterval: 180, notes: '5x complete rescue kits with splints, bandages, AED', image: '', qrData: 'AE-018|Rescue Kit|Safety|Available|Good|First Aid Station', usageCount: 3, lastInspected: '2026-04-10', safetyExpiry: '2027-10-01', safetyCertStatus: 'Valid' },
  { id: 'AE-019', name: 'High-Vis ANSI Class 3 Reflective Jacket', cat: 'Safety', subcat: 'Reflective Jackets', dept: 'Adventure', location: 'Store Room A', status: 'Available', condition: 'New', value: 95, purchaseDate: '2026-02-20', purchaseCost: 110, supplier: 'National Safety LLC', warranty: '', assignedTo: 'Store Room A', assignedEmp: '', qty: 20, unit: 'unit', minStock: 6, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '20x hi-vis jackets for night & roadside operations', image: '', qrData: 'AE-019|ANSI Class 3 Jacket|Safety|Available|New|Store Room A', usageCount: 0, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  // 📡 Communication & Tracking
  { id: 'AE-020', name: 'Motorola T600 H2O Walkie Talkie', cat: 'Communication & Tracking', subcat: 'Walkie Talkies', dept: 'Adventure', location: 'Training Centre', status: 'Available', condition: 'New', value: 250, purchaseDate: '2026-02-01', purchaseCost: 280, supplier: 'Gulf Tech Solutions', warranty: '2028-02-01', assignedTo: 'Training Centre', assignedEmp: '', qty: 15, unit: 'unit', minStock: 5, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '15x waterproof two-way radios for field communication', image: '', qrData: 'AE-020|Motorola T600|Communication|Available|New|Training Centre', usageCount: 22, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-021', name: 'Garmin GPSMAP 66i GPS Device', cat: 'Communication & Tracking', subcat: 'GPS Devices', dept: 'Adventure', location: 'Training Centre', status: 'Available', condition: 'New', value: 1100, purchaseDate: '2026-01-10', purchaseCost: 1250, supplier: 'Gulf Tech Solutions', warranty: '2029-01-10', assignedTo: 'Training Centre', assignedEmp: '', qty: 8, unit: 'unit', minStock: 2, lastMaint: '2026-03-15', nextMaint: '2026-09-15', maintInterval: 180, notes: '8x handheld GPS with satellite messaging', image: '', qrData: 'AE-021|Garmin GPSMAP 66i|Communication|Available|New|Training Centre', usageCount: 11, lastInspected: '2026-03-15', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-022', name: 'Icom IC-M37 Radio Unit', cat: 'Communication & Tracking', subcat: 'Radio Units', dept: 'Adventure', location: 'Training Centre', status: 'Available', condition: 'New', value: 850, purchaseDate: '2026-02-15', purchaseCost: 920, supplier: 'Gulf Tech Solutions', warranty: '2029-02-15', assignedTo: 'Training Centre', assignedEmp: '', qty: 6, unit: 'unit', minStock: 2, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '6x marine VHF radio units for base & field', image: '', qrData: 'AE-022|Icom IC-M37|Communication|Available|New|Training Centre', usageCount: 0, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-023', name: 'ACR ResQLink+ Personal Locator Beacon', cat: 'Communication & Tracking', subcat: 'Emergency Beacons', dept: 'Adventure', location: 'Training Centre', status: 'Available', condition: 'New', value: 1500, purchaseDate: '2026-01-10', purchaseCost: 1650, supplier: 'National Safety LLC', warranty: '2029-01-10', assignedTo: 'Training Centre', assignedEmp: '', qty: 4, unit: 'unit', minStock: 1, lastMaint: '2026-04-01', nextMaint: '2027-04-01', maintInterval: 365, notes: '4x GPS emergency beacons with 406 MHz & AIS', image: '', qrData: 'AE-023|ACR ResQLink+|Communication|Available|New|Training Centre', usageCount: 0, lastInspected: '2026-04-01', safetyExpiry: '2029-01-10', safetyCertStatus: 'Valid' },
  // 🧰 Support Equipment
  { id: 'AE-024', name: 'Black Diamond Swiss Tool Multitool Kit', cat: 'Support', subcat: 'Tool Kits', dept: 'Adventure', location: 'Store Room B', status: 'Available', condition: 'New', value: 180, purchaseDate: '2026-03-01', purchaseCost: 200, supplier: 'Al Hamra Trading', warranty: '', assignedTo: 'Store Room B', assignedEmp: '', qty: 10, unit: 'unit', minStock: 3, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '10x multitools for field repairs & adjustments', image: '', qrData: 'AE-024|BD Swiss Tool|Support|Available|New|Store Room B', usageCount: 5, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-025', name: 'Patch & Glue Repair Kit (Tent/Mat)', cat: 'Support', subcat: 'Repair Kits', dept: 'Adventure', location: 'Store Room B', status: 'Available', condition: 'New', value: 45, purchaseDate: '2026-03-01', purchaseCost: 50, supplier: 'Al Hamra Trading', warranty: '', assignedTo: 'Store Room B', assignedEmp: '', qty: 12, unit: 'unit', minStock: 4, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '12x patch kits for tent & mat repairs', image: '', qrData: 'AE-025|Patch & Glue Kit|Support|Available|New|Store Room B', usageCount: 3, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-026', name: 'Goal Zero Venture 30 Power Bank', cat: 'Support', subcat: 'Batteries / Power Banks', dept: 'Adventure', location: 'Store Room B', status: 'Available', condition: 'New', value: 220, purchaseDate: '2026-02-15', purchaseCost: 250, supplier: 'Gulf Tech Solutions', warranty: '2028-02-15', assignedTo: 'Store Room B', assignedEmp: '', qty: 15, unit: 'unit', minStock: 5, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '15x 7800mAh rugged power banks for field charging', image: '', qrData: 'AE-026|Goal Zero Venture 30|Support|Available|New|Store Room B', usageCount: 9, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-027', name: 'Nalgene 1L Wide-Mouth Water Bottle', cat: 'Support', subcat: 'Water Containers', dept: 'Adventure', location: 'Store Room B', status: 'Available', condition: 'New', value: 35, purchaseDate: '2026-03-10', purchaseCost: 40, supplier: 'Al Hamra Trading', warranty: '', assignedTo: 'Store Room B', assignedEmp: '', qty: 40, unit: 'unit', minStock: 15, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '40x BPA-free 1L water bottles for trips', image: '', qrData: 'AE-027|Nalgene 1L|Support|Available|New|Store Room B', usageCount: 25, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  // More Tool Kits
  { id: 'AE-028', name: 'Gerber Suspension NXT Multi-Plier', cat: 'Support', subcat: 'Tool Kits', dept: 'Adventure', location: 'Store Room B', status: 'Available', condition: 'New', value: 120, purchaseDate: '2026-03-15', purchaseCost: 135, supplier: 'Al Hamra Trading', warranty: '', assignedTo: 'Store Room B', assignedEmp: '', qty: 8, unit: 'unit', minStock: 2, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '8x multi-pliers with 15-in-1 functions', image: '', qrData: 'AE-028|Gerber Suspension NXT|Support|Available|New|Store Room B', usageCount: 2, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-029', name: 'Leatherman Wave+ Multi-Tool', cat: 'Support', subcat: 'Tool Kits', dept: 'Adventure', location: 'Store Room B', status: 'Available', condition: 'New', value: 280, purchaseDate: '2026-02-01', purchaseCost: 310, supplier: 'Al Hamra Trading', warranty: '2028-02-01', assignedTo: 'Store Room B', assignedEmp: '', qty: 5, unit: 'unit', minStock: 1, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '5x premium multi-tools for guides & leads', image: '', qrData: 'AE-029|Leatherman Wave+|Support|Available|New|Store Room B', usageCount: 7, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  // More Repair Kits
  { id: 'AE-030', name: 'Gear Aid Tenacious Tape Repair Patches', cat: 'Support', subcat: 'Repair Kits', dept: 'Adventure', location: 'Store Room B', status: 'Available', condition: 'New', value: 25, purchaseDate: '2026-03-20', purchaseCost: 30, supplier: 'Al Hamra Trading', warranty: '', assignedTo: 'Store Room B', assignedEmp: '', qty: 20, unit: 'pack', minStock: 6, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '20x packs of adhesive patches for gear repairs', image: '', qrData: 'AE-030|Tenacious Tape|Support|Available|New|Store Room B', usageCount: 8, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-031', name: 'MSR Camp Repair Kit (Stove/Pump)', cat: 'Support', subcat: 'Repair Kits', dept: 'Adventure', location: 'Store Room B', status: 'Available', condition: 'Good', value: 85, purchaseDate: '2025-09-01', purchaseCost: 95, supplier: 'Al Hamra Trading', warranty: '', assignedTo: 'Store Room B', assignedEmp: '', qty: 6, unit: 'set', minStock: 2, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '6x stove repair kits with o-rings & pump parts', image: '', qrData: 'AE-031|MSR Repair Kit|Support|Available|Good|Store Room B', usageCount: 4, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  // More Batteries / Power Banks
  { id: 'AE-032', name: 'Anker PowerCore 20000mAh Power Bank', cat: 'Support', subcat: 'Batteries / Power Banks', dept: 'Adventure', location: 'Store Room B', status: 'Available', condition: 'New', value: 160, purchaseDate: '2026-04-01', purchaseCost: 180, supplier: 'Gulf Tech Solutions', warranty: '2028-04-01', assignedTo: 'Store Room B', assignedEmp: '', qty: 10, unit: 'unit', minStock: 3, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '10x high-capacity power banks for multi-day trips', image: '', qrData: 'AE-032|Anker PowerCore|Support|Available|New|Store Room B', usageCount: 3, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-033', name: 'Nitecore LA10 CRI Camping Lantern', cat: 'Support', subcat: 'Batteries / Power Banks', dept: 'Adventure', location: 'Camping Store', status: 'Available', condition: 'New', value: 95, purchaseDate: '2026-03-15', purchaseCost: 110, supplier: 'Adventure Supply Co.', warranty: '', assignedTo: 'Camping Store', assignedEmp: '', qty: 12, unit: 'unit', minStock: 4, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '12x USB-rechargeable camping lanterns', image: '', qrData: 'AE-033|Nitecore LA10|Support|Available|New|Camping Store', usageCount: 6, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  // More Water Containers
  { id: 'AE-034', name: 'MSR Dromedary 4L Water Bag', cat: 'Support', subcat: 'Water Containers', dept: 'Adventure', location: 'Camping Store', status: 'Available', condition: 'New', value: 65, purchaseDate: '2026-03-10', purchaseCost: 75, supplier: 'Al Hamra Trading', warranty: '', assignedTo: 'Camping Store', assignedEmp: '', qty: 15, unit: 'unit', minStock: 5, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '15x collapsible 4L water bags for base camp', image: '', qrData: 'AE-034|MSR Dromedary 4L|Support|Available|New|Camping Store', usageCount: 10, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-035', name: 'CamelBak Eddy+ 750ml Water Bottle', cat: 'Support', subcat: 'Water Containers', dept: 'Adventure', location: 'Store Room A', status: 'Available', condition: 'New', value: 42, purchaseDate: '2026-04-05', purchaseCost: 48, supplier: 'Al Hamra Trading', warranty: '', assignedTo: 'Store Room A', assignedEmp: '', qty: 25, unit: 'unit', minStock: 8, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '25x reusable Tritan bottles with straw lid', image: '', qrData: 'AE-035|CamelBak Eddy+|Support|Available|New|Store Room A', usageCount: 5, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
  { id: 'AE-036', name: 'Katadyn BeFree 0.6L Water Filter Bottle', cat: 'Support', subcat: 'Water Containers', dept: 'Adventure', location: 'Store Room B', status: 'Available', condition: 'New', value: 180, purchaseDate: '2026-04-10', purchaseCost: 200, supplier: 'Adventure Supply Co.', warranty: '2028-04-10', assignedTo: 'Store Room B', assignedEmp: '', qty: 8, unit: 'unit', minStock: 2, lastMaint: '', nextMaint: '', maintInterval: 0, notes: '8x filtered water bottles for backcountry trips', image: '', qrData: 'AE-036|Katadyn BeFree|Support|Available|New|Store Room B', usageCount: 0, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' },
];

export default function Adventure() {
  const { currentUser } = useERP();

  const [view, setView] = useState<View>('dashboard');
  const [items, setItems] = useState<Asset[]>(() => {
    const saved = loadPersisted<Asset[]>(LS.ITEMS, []);
    if (!saved || saved.length === 0) return INITIAL_ADV_ITEMS;
    return saved;
  });
  const [requests, setRequests] = useState<AssetRequest[]>(() => loadPersisted(LS.REQUESTS, []));
  const [inspections, setInspections] = useState<AssetInspection[]>(() => loadPersisted(LS.INSPECTIONS, []));
  const [history, setHistory] = useState<AssetHistoryEntry[]>(() => loadPersisted(LS.HISTORY, []));

  useEffect(() => { savePersisted(LS.ITEMS, items); }, [items]);
  useEffect(() => { savePersisted(LS.REQUESTS, requests); }, [requests]);
  useEffect(() => { savePersisted(LS.INSPECTIONS, inspections); }, [inspections]);
  useEffect(() => { savePersisted(LS.HISTORY, history); }, [history]);

  const [showForm, setShowForm] = useState<'item' | 'request' | 'inspection' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [detailItem, setDetailItem] = useState<Asset | null>(null);
  const [reqFilter, setReqFilter] = useState('all');

  const isAdmin = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';

  const addHistory = useCallback((action: string, name: string, user: string, details: string, assetId: string) => {
    setHistory(prev => [{ id: `AH-${Date.now()}`, assetId, assetName: name, action, user, date: today(), details }, ...prev]);
  }, []);

  const itemsByCat = useCallback((cat: string) => items.filter(i => i.cat === cat), [items]);

  const totalItems = items.length;
  const availableItems = items.filter(i => i.status === 'Available').length;
  const inUseItems = items.filter(i => i.status === 'In Use').length;
  const damagedItems = items.filter(i => i.condition === 'Damaged' || i.condition === 'Worn').length;

  return (
    <div className="module-content">
      <div className="dept-hero" style={{ background: 'linear-gradient(135deg,#1A6B4A,#0D4A30)', marginBottom: 20 }}>
        <div className="dept-hero-content">
          <div className="dept-hero-title">🧗 Adventure Equipment Management</div>
          <div className="dept-hero-sub">Climbing · Trekking · Safety · Communication · Support</div>
          <div className="dept-hero-stats">
            <div className="dept-hero-stat"><span className="dept-hero-stat-val">{totalItems}</span><span className="dept-hero-stat-lbl">Total Items</span></div>
            <div className="dept-hero-stat"><span className="dept-hero-stat-val">{availableItems}</span><span className="dept-hero-stat-lbl">Available</span></div>
            <div className="dept-hero-stat"><span className="dept-hero-stat-val">{inUseItems}</span><span className="dept-hero-stat-lbl">In Use</span></div>
            <div className="dept-hero-stat"><span className="dept-hero-stat-val">{damagedItems}</span><span className="dept-hero-stat-lbl">Damaged</span></div>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 20 }}>
        <div style={{ width: 165, flexShrink: 0 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, overflow: 'hidden' }}>
            {VIEWS.map(v => (
              <button key={v.id} onClick={() => setView(v.id)} style={{
                display: 'flex', alignItems: 'center', gap: 7, width: '100%', padding: '8px 12px',
                background: view === v.id ? 'rgba(26,107,74,0.12)' : 'transparent',
                color: view === v.id ? '#1A6B4A' : 'var(--text-sub)',
                fontWeight: view === v.id ? 700 : 500, fontSize: 10.5, border: 'none', cursor: 'pointer',
                borderBottom: '1px solid var(--card-border)', textAlign: 'left',
              }}>
                <span>{v.icon}</span><span>{v.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>

          {/* ─── DASHBOARD ─── */}
          {view === 'dashboard' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>📊 Adventure Equipment Dashboard</div>
                <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('item'); }}>+ Add Equipment</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
                {[
                  { icon: '🧗', val: itemsByCat('Climbing').reduce((s, a) => s + a.qty, 0), lbl: 'Climbing Equipment', color: '#1A6B4A' },
                  { icon: '🏕️', val: itemsByCat('Trekking & Outdoor').reduce((s, a) => s + a.qty, 0), lbl: 'Trekking & Outdoor Gear', color: '#EA580C' },
                  { icon: '🛟', val: itemsByCat('Safety').reduce((s, a) => s + a.qty, 0), lbl: 'Safety Equipment', color: '#005172' },
                  { icon: '📡', val: itemsByCat('Communication & Tracking').reduce((s, a) => s + a.qty, 0), lbl: 'Communication & Tracking', color: '#6366F1' },
                  { icon: '🧰', val: itemsByCat('Support').reduce((s, a) => s + a.qty, 0), lbl: 'Support Equipment', color: '#7A3B15' },
                  { icon: '📋', val: requests.filter(r => r.status === 'Pending').length, lbl: 'Pending Requests', color: '#DC2626' },
                ].map(s => (
                  <div key={s.lbl} className="card-sm" style={{ textAlign: 'center', borderTop: `3px solid ${s.color}`, cursor: 'pointer' }}
                    onClick={() => {
                      const v = s.lbl === 'Climbing Equipment' ? 'climbing' : s.lbl === 'Trekking & Outdoor Gear' ? 'trekking' : s.lbl === 'Safety Equipment' ? 'safety' : s.lbl === 'Communication & Tracking' ? 'comms' : s.lbl === 'Support Equipment' ? 'support' : 'requests';
                      setView(v as View);
                    }}>
                    <div style={{ fontSize: 22 }}>{s.icon}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: s.color }}>{s.val}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{s.lbl}</div>
                  </div>
                ))}
              </div>

              {/* Quick actions */}
              <div className="card" style={{ marginBottom: 16 }}>
                <div className="card-title">⚡ Quick Actions</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn-sm" onClick={() => { setEditId(null); setShowForm('item'); }}>🧗 Add Equipment</button>
                  <button className="btn-sm" onClick={() => { setEditId(null); setShowForm('request'); }}>📋 New Request</button>
                  <button className="btn-sm" onClick={() => { setEditId(null); setShowForm('inspection'); }}>🔍 New Inspection</button>
                </div>
              </div>

              {/* Category Overview */}
              {['Climbing', 'Trekking & Outdoor', 'Safety', 'Communication & Tracking', 'Support'].map(cat => {
                const catItems = itemsByCat(cat);
                return catItems.length > 0 && (
                  <div key={cat} className="card" style={{ marginBottom: 8 }}>
                    <div className="card-title" style={{ fontSize: 13 }}>{cat} ({catItems.reduce((s, a) => s + a.qty, 0)} items)</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {catItems.map(a => (
                        <div key={a.id} className="card-sm" style={{ padding: '6px 10px', cursor: 'pointer', borderLeft: `3px solid ${a.condition === 'New' || a.condition === 'Good' ? '#1A6B4A' : a.condition === 'Worn' ? '#EA580C' : '#DC2626'}` }}
                          onClick={() => setDetailItem(detailItem?.id === a.id ? null : a)}>
                          <div style={{ fontSize: 11, fontWeight: 600 }}>{subcatIcon[a.subcat] || '📦'} {a.name}</div>
                          <div style={{ fontSize: 9, color: 'var(--muted)' }}>{a.subcat} · Qty: {a.qty} · {statusBadge(a.condition)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}

              {/* Climbing Equipment Status */}
              {itemsByCat('Climbing').length > 0 && (
                <div className="card" style={{ marginBottom: 8 }}>
                  <div className="card-title">🧗 Climbing Equipment Status ({itemsByCat('Climbing').reduce((s, a) => s + a.qty, 0)} units)</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {itemsByCat('Climbing').map(a => (
                      <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 8px', borderRadius: 6, background: 'var(--row-hover)', fontSize: 11 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{subcatIcon[a.subcat] || '📦'}</span>
                          <span style={{ fontWeight: 600 }}>{a.name}</span>
                          <span style={{ color: 'var(--muted)', fontSize: 10 }}>{a.subcat}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          {statusBadge(a.status)}
                          {statusBadge(a.condition)}
                          {a.status !== 'Available' && a.assignedEmp && (
                            <span style={{ color: 'var(--muted)', fontSize: 9 }}>👤 {a.assignedEmp}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recent Activity */}
              <div className="card">
                <div className="card-title">📜 Recent Activity</div>
                {history.slice(0, 5).map(h => (
                  <div key={h.id} style={{ display: 'flex', gap: 8, padding: '4px 8px', borderRadius: 6, background: 'var(--row-hover)', marginBottom: 3, fontSize: 10 }}>
                    <span>{h.action === 'Purchased' ? '🛒' : h.action === 'Assigned' ? '👤' : h.action === 'Inspected' ? '🔍' : h.action === 'Used in Trip' ? '🧗' : h.action === 'Returned' ? '📥' : '📋'}</span>
                    <div><span style={{ fontWeight: 500 }}>{h.action}: {h.assetName}</span> <span style={{ color: 'var(--muted)' }}>· {h.date} · {h.user}</span></div>
                  </div>
                ))}
                {history.length === 0 && <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', padding: 12 }}>No activity yet</div>}
              </div>
            </>
          )}

          {/* ─── CATEGORY VIEWS (Climbing / Trekking / Safety / Comms / Support) ─── */}
          {(['climbing', 'trekking', 'safety', 'comms', 'support'] as View[]).includes(view) && (
            <>
              {(() => {
                const cfg = CAT_MAP[view];
                const catItems = itemsByCat(cfg.cat);
                const icon = view === 'climbing' ? '🧗' : view === 'trekking' ? '🏕️' : view === 'safety' ? '🛟' : view === 'comms' ? '📡' : '🧰';
                return (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div className="section-label" style={{ margin: 0 }}>{icon} {VIEWS.find(v => v.id === view)?.label} ({catItems.length})</div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button className="btn-sm" onClick={() => {
                          printContent(`${VIEWS.find(v => v.id === view)?.label} Inventory`,
                            `<table><thead><tr><th>Name</th><th>Subcat</th><th>Qty</th><th>Condition</th><th>Status</th><th>Location</th></tr></thead>
                            <tbody>${catItems.map(a => `<tr><td>${a.name}</td><td>${a.subcat}</td><td>${a.qty}</td><td><span class="badge badge-${a.condition === 'New' || a.condition === 'Good' ? 'green' : a.condition === 'Worn' ? 'gold' : 'red'}">${a.condition}</span></td><td><span class="badge badge-${a.status === 'Available' ? 'green' : a.status === 'In Use' ? 'blue' : 'gold'}">${a.status}</span></td><td>${a.location}</td></tr>`).join('')}</tbody></table>`);
                        }}>🖨️</button>
                        <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('item'); }}>+ Add Item</button>
                      </div>
                    </div>

                    {/* Subcategory summary */}
                    <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
                      {cfg.subcats.map(sc => {
                        const scItems = catItems.filter(a => a.subcat === sc);
                        const total = scItems.reduce((s, a) => s + a.qty, 0);
                        const avail = scItems.filter(a => a.status === 'Available').reduce((s, a) => s + a.qty, 0);
                        return (
                          <div key={sc} className="card-sm" style={{ padding: '6px 10px', minWidth: 100 }}>
                            <div style={{ fontSize: 16 }}>{subcatIcon[sc] || '📦'}</div>
                            <div style={{ fontSize: 10, fontWeight: 600 }}>{sc}</div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: '#1A6B4A' }}>{total}</div>
                            <div style={{ fontSize: 9, color: 'var(--muted)' }}>{avail} available</div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Items */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {catItems.map(a => (
                        <div key={a.id} className="card" style={{ borderLeft: `4px solid ${a.condition === 'New' || a.condition === 'Good' ? '#1A6B4A' : a.condition === 'Worn' ? '#EA580C' : '#DC2626'}`, cursor: 'pointer' }}
                          onClick={() => setDetailItem(detailItem?.id === a.id ? null : a)}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontSize: 14 }}>{subcatIcon[a.subcat] || '📦'}</span>
                                <span style={{ fontWeight: 700, fontSize: 13 }}>{a.name}</span>
                                <span style={{ fontSize: 10, color: 'var(--muted)' }}>{a.id}</span>
                              </div>
                              <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 2 }}>{a.subcat} · {a.location} · Qty: {a.qty} {a.unit}</div>
                              {a.assignedEmp && <div style={{ fontSize: 10, color: 'var(--muted)' }}>👤 {a.assignedEmp}</div>}
                              {a.safetyExpiry && <div style={{ fontSize: 10, color: a.safetyExpiry < today() ? '#DC2626' : '#1A6B4A' }}>🧪 Cert: {a.safetyExpiry}</div>}
                            </div>
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0 }}>
                              {statusBadge(a.status)}{statusBadge(a.condition)}
                            </div>
                          </div>
                          {detailItem?.id === a.id && (
                            <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)', fontSize: 11 }}>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4 }}>
                                <div><span style={{ color: 'var(--text-sub)' }}>Supplier:</span> {a.supplier}</div>
                                <div><span style={{ color: 'var(--text-sub)' }}>Purchase:</span> {a.purchaseDate} ({formatCurrency(a.purchaseCost)})</div>
                                <div><span style={{ color: 'var(--text-sub)' }}>Last Inspected:</span> {a.lastInspected || '—'}</div>
                                <div><span style={{ color: 'var(--text-sub)' }}>Warranty:</span> {a.warranty || '—'}</div>
                              </div>
                              <div style={{ marginTop: 6, display: 'flex', gap: 4 }}>
                                <button className="btn-sm" style={{ fontSize: 9 }} onClick={() => { setEditId(a.id); setShowForm('item'); }}>✏️ Edit</button>
                                <button className="btn-sm" style={{ fontSize: 9 }} onClick={() => { setShowForm('inspection'); setEditId(a.id); }}>🔍 Inspect</button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                      {catItems.length === 0 && (
                        <div className="placeholder"><div className="ph-icon">{icon}</div><div className="ph-title">No equipment in this category</div></div>
                      )}
                    </div>
                  </>
                );
              })()}
            </>
          )}

          {/* ─── REQUESTS ─── */}
          {view === 'requests' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label" style={{ margin: 0 }}>📋 Equipment Requests ({requests.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('request'); }}>+ New Request</button>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' }}>
                {['all', 'Pending', 'Approved', 'Issued', 'Returned', 'Rejected'].map(f => (
                  <button key={f} className="btn-sm"
                    style={{ background: reqFilter === f ? 'rgba(26,107,74,0.12)' : 'transparent', color: reqFilter === f ? '#1A6B4A' : 'var(--text-sub)' }}
                    onClick={() => setReqFilter(f)}>{f === 'all' ? 'All' : f}</button>
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(reqFilter === 'all' ? requests : requests.filter(r => r.status === reqFilter)).map(r => (
                  <div key={r.id} className="card" style={{ borderLeft: `4px solid ${r.priority === 'Urgent' ? '#DC2626' : r.priority === 'High' ? '#EA580C' : '#1A6B4A'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 12 }}>{r.empName} — {r.assetCat} › {r.assetType} × {r.quantity}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{r.dept} · 🎯 {r.purpose}{r.tripName ? ` · 🧗 ${r.tripName}` : ''} · {statusBadge(r.priority)}</div>
                        <div style={{ fontSize: 10, color: 'var(--muted)' }}>📅 {r.requiredDate}{r.returnDate ? ` → ${r.returnDate}` : ''}</div>
                        {r.managerApproval && <div style={{ fontSize: 9, color: 'var(--muted)' }}>✅ Manager: {r.managerApproval.by}</div>}
                      </div>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        {statusBadge(r.status)}
                        {r.status === 'Pending' && isAdmin && (
                          <>
                            <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A', fontSize: 9 }}
                              onClick={() => { setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Approved', managerApproval: { by: currentUser?.name || '', date: today() } } : x)); }}>✅</button>
                            <button className="btn-sm" style={{ background: '#fee2e2', color: '#B83030', fontSize: 9 }}
                              onClick={() => setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Rejected' } : x))}>❌</button>
                          </>
                        )}
                        {r.status === 'Approved' && isAdmin && (
                          <button className="btn-sm" style={{ background: '#dcfce7', color: '#1A6B4A', fontSize: 9 }}
                            onClick={() => { setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Issued', issuedDate: today() } : x)); }}>📤 Issue</button>
                        )}
                        {r.status === 'Issued' && (
                          <button className="btn-sm" style={{ fontSize: 9 }}
                            onClick={() => { setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'Returned', returnedDate: today() } : x)); }}>📥 Return</button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {(reqFilter === 'all' ? requests : requests.filter(r => r.status === reqFilter)).length === 0 && (
                  <div className="placeholder"><div className="ph-icon">📋</div><div className="ph-title">No requests</div></div>
                )}
              </div>
            </>
          )}

          {/* ─── INSPECTIONS ─── */}
          {view === 'inspections' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>🔍 Inspections ({inspections.length})</div>
                <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('inspection'); }}>+ New Inspection</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #1A6B4A' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#1A6B4A' }}>{inspections.filter(i => i.status === 'Pass').length}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Passed</div></div>
                <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #EA580C' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#EA580C' }}>{inspections.filter(i => i.status === 'Requires Repair').length}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Needs Repair</div></div>
                <div className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #DC2626' }}><div style={{ fontSize: 22, fontWeight: 700, color: '#DC2626' }}>{inspections.filter(i => i.status === 'Fail').length}</div><div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Failed</div></div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {inspections.map(i => (
                  <div key={i.id} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 12 }}>{i.assetName}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>🔍 {i.inspector} · {i.date} · Condition: {statusBadge(i.condition)}</div>
                        <div style={{ fontSize: 10, color: 'var(--muted)' }}>{i.findings}</div>
                        <div style={{ fontSize: 10, color: 'var(--muted)' }}>Action: {i.action} · Next: {i.nextInspection}</div>
                      </div>
                      <div>{statusBadge(i.status)}</div>
                    </div>
                  </div>
                ))}
                {inspections.length === 0 && <div className="placeholder"><div className="ph-icon">🔍</div><div className="ph-title">No inspections recorded</div></div>}
              </div>
            </>
          )}

        </div>
      </div>

      {/* ─── FORMS ─── */}

      {showForm === 'item' && (
        <EquipmentForm
          editItem={editId ? items.find(a => a.id === editId) || null : null}
          employees={EMPLOYEES}
          onSave={(a) => {
            if (editId) {
              setItems(prev => prev.map(x => x.id === editId ? { ...x, ...a } : x));
              addHistory('Inspected', a.name, currentUser?.name || '', 'Equipment updated', editId);
            } else {
              const id = `AE-${String(items.length + 1).padStart(3, '0')}`;
              setItems(prev => [{ ...a, id, qrData: `${id}|${a.name}|${a.cat}|${a.status}|${a.condition}|${a.location}`, usageCount: 0, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' } as Asset, ...prev]);
              addHistory('Purchased', a.name, currentUser?.name || '', 'Equipment registered', id);
            }
            setShowForm(null); setEditId(null);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {showForm === 'request' && (
        <AdvRequestForm
          employees={EMPLOYEES}
          onSave={(r) => {
            setRequests(prev => [{ ...r, id: `AR-${String(prev.length + 1).padStart(3, '0')}`, status: 'Pending', managerApproval: null, assetAdminApproval: null, submittedBy: currentUser?.name || '', submittedDate: today(), issuedDate: '', returnedDate: '' } as AssetRequest, ...prev]);
            setShowForm(null);
          }}
          onClose={() => setShowForm(null)}
        />
      )}

      {showForm === 'inspection' && (
        <AdvInspectionForm
          items={items}
          editItemId={editId}
          onSave={(i) => {
            setInspections(prev => [{ ...i, id: `AI-${String(prev.length + 1).padStart(3, '0')}` }, ...prev]);
            setItems(prev => prev.map(x => x.id === i.assetId ? { ...x, condition: i.condition, lastInspected: i.date } : x));
            addHistory('Inspected', i.assetName, currentUser?.name || '', `Condition: ${i.condition}`, i.assetId);
            setShowForm(null); setEditId(null);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

    </div>
  );
}

/* ─── FORMS ─── */

function EquipmentForm({ editItem, employees, onSave, onClose }: {
  editItem: Asset | null; employees: { id: string; name: string; dept: string; status: string }[]; onSave: (a: Omit<Asset, 'id' | 'qrData' | 'usageCount' | 'lastInspected' | 'safetyExpiry' | 'safetyCertStatus'>) => void; onClose: () => void;
}) {
  const CATEGORIES = [
    { cat: 'Climbing', subcats: ['Helmets', 'Harnesses', 'Ropes (Static / Dynamic)', 'Carabiners', 'Belay Devices', 'Quickdraws', 'Climbing Shoes', 'Chalk Bags'] },
    { cat: 'Trekking & Outdoor', subcats: ['Backpacks', 'Tents', 'Sleeping Bags', 'Mats', 'Trekking Poles', 'Torches / Headlamps'] },
    { cat: 'Safety', subcats: ['First Aid Kits', 'Safety Locks', 'Emergency Ropes', 'Rescue Kits', 'Reflective Jackets'] },
    { cat: 'Communication & Tracking', subcats: ['Walkie Talkies', 'GPS Devices', 'Radio Units', 'Emergency Beacons'] },
    { cat: 'Support', subcats: ['Tool Kits', 'Repair Kits', 'Batteries / Power Banks', 'Water Containers'] },
  ];
  const [name, setName] = useState(editItem?.name || '');
  const [cat, setCat] = useState(editItem?.cat || 'Climbing');
  const [subcat, setSubcat] = useState(editItem?.subcat || '');
  const [location, setLocation] = useState(editItem?.location || 'Store Room A');
  const [qty, setQty] = useState(editItem?.qty || 1);
  const [unit, setUnit] = useState(editItem?.unit || 'unit');
  const [status, setStatus] = useState(editItem?.status || 'Available');
  const [condition, setCondition] = useState(editItem?.condition || 'New');
  const [assignedEmp, setAssignedEmp] = useState(editItem?.assignedEmp || '');
  const [supplier, setSupplier] = useState(editItem?.supplier || '');
  const [purchaseDate, setPurchaseDate] = useState(editItem?.purchaseDate || today());
  const [purchaseCost, setPurchaseCost] = useState(editItem?.purchaseCost || 0);
  const [notes, setNotes] = useState(editItem?.notes || '');
  const catCfg = CATEGORIES.find(c => c.cat === cat);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !cat || !subcat) return;
    onSave({ name, cat, subcat, dept: 'Adventure', location, qty, unit, minStock: 0, value: purchaseCost, purchaseDate, purchaseCost, supplier, warranty: '', status, condition, assignedTo: '', assignedEmp, maintInterval: 0, lastMaint: '', nextMaint: '', notes, image: '', });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editItem ? '✏️ Edit Equipment' : '🧗 Add Equipment'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Name *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Category *</label>
              <select className="form-select" value={cat} onChange={e => { setCat(e.target.value); setSubcat(''); }}>
                {CATEGORIES.map(c => <option key={c.cat} value={c.cat}>{c.cat}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Type *</label>
              <select className="form-select" value={subcat} onChange={e => setSubcat(e.target.value)} required>
                <option value="">Select</option>
                {(catCfg?.subcats || []).map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Location</label>
              <select className="form-select" value={location} onChange={e => setLocation(e.target.value)}>
                {LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Qty</label><input className="form-input" type="number" min={1} value={qty} onChange={e => setQty(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Unit</label>
              <select className="form-select" value={unit} onChange={e => setUnit(e.target.value)}>
                <option value="unit">unit</option><option value="set">set</option><option value="pair">pair</option><option value="pack">pack</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Status</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value)}>
                <option value="Available">Available</option><option value="In Use">In Use</option><option value="In Maintenance">In Maintenance</option><option value="Damaged">Damaged</option><option value="Retired">Retired</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Condition</label>
              <select className="form-select" value={condition} onChange={e => setCondition(e.target.value)}>
                <option value="New">New</option><option value="Good">Good</option><option value="Worn">Worn</option><option value="Damaged">Damaged</option><option value="Needs Repair">Needs Repair</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Supplier</label><input className="form-input" value={supplier} onChange={e => setSupplier(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Purchase Date</label><input className="form-input" type="date" value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Cost (AED)</label><input className="form-input" type="number" min={0} value={purchaseCost || ''} onChange={e => setPurchaseCost(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Assigned To</label>
              <select className="form-select" value={assignedEmp} onChange={e => setAssignedEmp(e.target.value)}>
                <option value="">—</option>
                {employees.filter(e => e.status === 'Active').map(e => <option key={e.id} value={e.name}>{e.name}</option>)}
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></div>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{editItem ? 'Update' : 'Add Equipment'}</button></div>
        </form>
      </div>
    </div>
  );
}

function AdvRequestForm({ employees, onSave, onClose }: {
  employees: { id: string; name: string; dept: string; status: string }[]; onSave: (r: Omit<AssetRequest, 'id' | 'status' | 'managerApproval' | 'assetAdminApproval' | 'submittedBy' | 'submittedDate' | 'issuedDate' | 'returnedDate'>) => void; onClose: () => void;
}) {
  const CATEGORIES = [
    { cat: 'Climbing', subcats: ['Helmets', 'Harnesses', 'Ropes (Static / Dynamic)', 'Carabiners', 'Belay Devices', 'Quickdraws', 'Climbing Shoes', 'Chalk Bags'] },
    { cat: 'Trekking & Outdoor', subcats: ['Backpacks', 'Tents', 'Sleeping Bags', 'Mats', 'Trekking Poles', 'Torches / Headlamps'] },
    { cat: 'Safety', subcats: ['First Aid Kits', 'Safety Locks', 'Emergency Ropes', 'Rescue Kits', 'Reflective Jackets'] },
    { cat: 'Communication & Tracking', subcats: ['Walkie Talkies', 'GPS Devices', 'Radio Units', 'Emergency Beacons'] },
    { cat: 'Support', subcats: ['Tool Kits', 'Repair Kits', 'Batteries / Power Banks', 'Water Containers'] },
  ];
  const [empId, setEmpId] = useState(employees[0]?.id || '');
  const [assetCat, setAssetCat] = useState('Climbing');
  const [assetType, setAssetType] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [purpose, setPurpose] = useState('');
  const [requiredDate, setRequiredDate] = useState(today());
  const [returnDate, setReturnDate] = useState('');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');
  const [tripName, setTripName] = useState('');
  const emp = employees.find(e => e.id === empId);
  const catCfg = CATEGORIES.find(c => c.cat === assetCat);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || !assetType || !purpose) return;
    onSave({ empId, empName: emp?.name || '', dept: emp?.dept || '', assetCat, assetType, quantity, purpose, requiredDate, returnDate, priority, attachment: '', tripName });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">📋 New Equipment Request</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Employee *</label>
            <select className="form-select" value={empId} onChange={e => setEmpId(e.target.value)} required>
              <option value="">Select</option>{employees.filter(e => e.status === 'Active').map(e => <option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Category *</label>
              <select className="form-select" value={assetCat} onChange={e => { setAssetCat(e.target.value); setAssetType(''); }}>
                {CATEGORIES.map(c => <option key={c.cat} value={c.cat}>{c.cat}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Type *</label>
              <select className="form-select" value={assetType} onChange={e => setAssetType(e.target.value)} required>
                <option value="">Select</option>
                {(catCfg?.subcats || []).map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Quantity *</label><input className="form-input" type="number" min={1} value={quantity} onChange={e => setQuantity(Number(e.target.value))} required /></div>
            <div className="form-group"><label className="form-label">Priority</label>
              <select className="form-select" value={priority} onChange={e => setPriority(e.target.value as typeof priority)}>
                <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Purpose *</label><input className="form-input" value={purpose} onChange={e => setPurpose(e.target.value)} required placeholder="Trip / Training / Office" /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Required Date</label><input className="form-input" type="date" value={requiredDate} onChange={e => setRequiredDate(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Return Date</label><input className="form-input" type="date" value={returnDate} onChange={e => setReturnDate(e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Trip Name</label><input className="form-input" value={tripName} onChange={e => setTripName(e.target.value)} placeholder="e.g. Jebel Jais Climb" /></div>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Submit Request</button></div>
        </form>
      </div>
    </div>
  );
}

function AdvInspectionForm({ items, editItemId, onSave, onClose }: {
  items: Asset[]; editItemId: string | null; onSave: (i: Omit<AssetInspection, 'id'>) => void; onClose: () => void;
}) {
  const [assetId, setAssetId] = useState(editItemId || items[0]?.id || '');
  const [inspector, setInspector] = useState('');
  const [date, setDate] = useState(today());
  const [condition, setCondition] = useState('Good');
  const [findings, setFindings] = useState('');
  const [action, setAction] = useState('');
  const [status, setStatus] = useState<'Pass' | 'Fail' | 'Requires Repair'>('Pass');
  const [nextInspection, setNextInspection] = useState('');
  const asset = items.find(a => a.id === assetId);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetId || !inspector) return;
    onSave({ assetId, assetName: asset?.name || '', inspector, date, condition, findings, action, nextInspection, status });
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">🔍 New Inspection</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Equipment *</label>
            <select className="form-select" value={assetId} onChange={e => setAssetId(e.target.value)} required>
              {items.map(a => <option key={a.id} value={a.id}>{a.name} ({a.subcat})</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Inspector *</label><input className="form-input" value={inspector} onChange={e => setInspector(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Date</label><input className="form-input" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Condition</label>
              <select className="form-select" value={condition} onChange={e => setCondition(e.target.value)}>
                <option value="New">New</option><option value="Good">Good</option><option value="Worn">Worn</option><option value="Damaged">Damaged</option><option value="Needs Repair">Needs Repair</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Status</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value as typeof status)}>
                <option value="Pass">Pass</option><option value="Fail">Fail</option><option value="Requires Repair">Requires Repair</option>
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Findings</label><textarea className="form-input" rows={2} value={findings} onChange={e => setFindings(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Action</label><input className="form-input" value={action} onChange={e => setAction(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Next Inspection</label><input className="form-input" type="date" value={nextInspection} onChange={e => setNextInspection(e.target.value)} /></div>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Save Inspection</button></div>
        </form>
      </div>
    </div>
  );
}
