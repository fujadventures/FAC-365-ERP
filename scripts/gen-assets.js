const fs = require('fs');
const XLSX = require('xlsx');
const wb = XLSX.readFile('C:/Users/Arshed/Downloads/تقرير الاصول شهر 4 2026.xlsx');
const ws = wb.Sheets[wb.SheetNames[0]];
const data = XLSX.utils.sheet_to_json(ws, { header: 1 });

const CAT_MAP = {
  'أثاث': { cat: 'Furniture & Fixtures', sub: 'Furniture' },
  'مكاتب': { cat: 'Furniture & Fixtures', sub: 'Desks' },
  'عدد وأدوات': { cat: 'Adventure - Support', sub: 'Tool Kits' },
  'عدد ادوات آلات': { cat: 'Adventure - Support', sub: 'Tool Kits' },
  'أجهزة كمبيوتر': { cat: 'IT Equipment', sub: 'Workstations' },
  'محمولة': { cat: 'IT Equipment', sub: 'Laptops' },
  'مكتبية': { cat: 'Office Furniture', sub: 'Furniture' },
  'ملحقات أخرى': { cat: 'IT Equipment', sub: 'Peripherals' },
  'وسائل نقل': { cat: 'Vehicles', sub: '4x4' },
  'طابعات': { cat: 'IT Equipment', sub: 'Peripherals' },
  'سيارات خفيفة': { cat: 'Vehicles', sub: '4x4' },
  'سيارات ثقيلة': { cat: 'Vehicles', sub: '4x4' },
  'حافلة خفيفة': { cat: 'Vehicles', sub: 'Bus' },
  'منازل': { cat: 'Office Furniture', sub: 'Furniture' },
  'دراجات نارية': { cat: 'Vehicles', sub: 'ATV' },
  'قوارب': { cat: 'Vehicles', sub: 'Boat' },
  'قوارب 1': { cat: 'Vehicles', sub: 'Boat' },
  'م شبكات واتصالات': { cat: 'IT Equipment', sub: 'Networking' },
  'برامج': { cat: 'IT Equipment', sub: 'Workstations' },
  'خوادم': { cat: 'IT Equipment', sub: 'Servers' },
  'آبار': { cat: 'Adventure - Support', sub: 'Tool Kits' },
  'طلمبات ومضخات': { cat: 'Adventure - Support', sub: 'Tool Kits' },
  'مباني وإنشاءات': { cat: 'Office Furniture', sub: 'Furniture' },
  'اخرى': { cat: 'Adventure - Support', sub: 'Tool Kits' },
  'أخرى': { cat: 'Adventure - Support', sub: 'Tool Kits' },
  'خاصة': { cat: 'Adventure - Support', sub: 'Tool Kits' },
};

function toDate(v) {
  if (v == null || v === '' || v === 0) return '';
  if (typeof v === 'number') {
    const d = new Date((v - 25569) * 86400000);
    return d.toISOString().split('T')[0];
  }
  return String(v);
}

const assets = [];
for (let i = 1; i < data.length; i++) {
  const r = data[i];
  const desc = r[1] != null ? String(r[1]).trim() : '';
  const arabicCat = r[2] != null ? String(r[2]).trim() : '';
  const assetNo = r[0] != null ? String(r[0]) : '';
  const invoiceNo = r[3] != null ? String(r[3]).trim() : '';
  const supplier = r[4] != null ? String(r[4]).trim() : '';
  const assignedEmp = r[5] != null ? String(r[5]).trim() : '';
  const qty = r[6] != null ? Number(r[6]) || 1 : 1;
  const ageYears = r[7] != null ? String(r[7]).trim() : '';
  const expectedLife = r[8] != null ? Number(r[8]) || 0 : 0;
  const assignedTo = r[9] != null ? String(r[9]).trim() : '';
  const serviceDate = toDate(r[10]);
  const netBookValue = r[11] != null ? Number(r[11]) || 0 : 0;
  const purchaseCost = r[12] != null ? Number(r[12]) || 0 : 0;
  const assetAccount = r[13] != null ? String(r[13]).trim() : '';
  const depreciationRate = r[14] != null ? String(r[14]).trim() : '';
  const location = r[15] != null ? String(r[15]).trim() : '';
  const account = r[16] != null ? String(r[16]).trim() : '';
  const depExpense = r[17] != null ? String(r[17]).trim() : '';
  const createdAt = toDate(r[18]);

  if (!arabicCat || arabicCat === '2' || arabicCat === '4') continue;
  if (!desc && !assetNo && !supplier && !location) continue;

  const mapping = CAT_MAP[arabicCat] || { cat: 'Adventure - Support', sub: 'Tool Kits' };
  const name = desc || (supplier || 'Unnamed Asset');

  assets.push({
    id: assetNo || ('AST-' + String(i).padStart(5, '0')),
    name,
    cat: mapping.cat,
    subcat: mapping.sub,
    dept: 'Asset Management',
    location,
    status: 'Active',
    condition: 'Good',
    value: netBookValue,
    purchaseDate: serviceDate,
    purchaseCost,
    supplier,
    warranty: '',
    assignedTo,
    assignedEmp,
    qty,
    unit: 'unit',
    minStock: 0,
    lastMaint: '',
    nextMaint: '',
    maintInterval: 0,
    notes: '',
    image: '',
    invoiceNo,
    expectedLife,
    depreciationRate,
    depreciationExpense: depExpense ? Number(depExpense) || 0 : 0,
    assetAccount,
    account,
    netBookValue,
    ageYears,
    createdAt,
  });
}

// Deduplicate IDs
const seen = {};
assets.forEach((a, i) => {
  if (seen[a.id] !== undefined) {
    a.id = a.id + '-' + String(i).slice(-4);
  }
  seen[a.id] = i;
});

const jsonStr = JSON.stringify(assets, null, 2);
const output = "import type { Asset } from '@/types';\n\n";
const output2 = 'export const EXCEL_ASSETS: Asset[] = ' + jsonStr + ';\n';

fs.writeFileSync('src/data/asset-seed.ts', output + output2, 'utf8');
console.log('Written ' + assets.length + ' assets to src/data/asset-seed.ts');
console.log('File size: ' + fs.statSync('src/data/asset-seed.ts').size + ' bytes');
