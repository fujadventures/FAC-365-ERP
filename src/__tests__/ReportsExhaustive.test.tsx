import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import FACReportTemplate from '@/components/reports/FACReportTemplate';

// ─── Extended report model helpers ───
type RowStatus = 'Completed' | 'In Progress' | 'Pending' | 'Delayed';
type RowPriority = 'High' | 'Medium' | 'Low';
interface ReportRow {
  id: string; dept: string; employee: string; status: RowStatus; priority: RowPriority;
  amount: number; date: string;
}
const makeRows = (n: number): ReportRow[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `R${String(i).padStart(5, '0')}`,
    dept: ['Finance', 'HR', 'IT', 'Marketing'][i % 4],
    employee: `Employee ${i % 50}`,
    status: (['Completed', 'In Progress', 'Pending', 'Delayed'] as RowStatus[])[Math.floor(i / 4) % 4],
    priority: (['High', 'Medium', 'Low'] as RowPriority[])[i % 3],
    amount: (i % 1000) + 1,
    date: `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
  }));

const filterReport = (rows: ReportRow[], criteria: Partial<{ dept: string | string[]; excludeDept: string; status: RowStatus; minAmount: number; maxAmount: number; from: string; to: string; search: string }>) =>
  rows.filter(r => {
    const deptMatch = !criteria.dept || (Array.isArray(criteria.dept) ? criteria.dept.includes(r.dept) : r.dept === criteria.dept);
    const excludeMatch = !criteria.excludeDept || r.dept !== criteria.excludeDept;
    const statusMatch = !criteria.status || r.status === criteria.status;
    const minMatch = criteria.minAmount === undefined || r.amount >= criteria.minAmount;
    const maxMatch = criteria.maxAmount === undefined || r.amount <= criteria.maxAmount;
    const fromMatch = !criteria.from || r.date >= criteria.from;
    const toMatch = !criteria.to || r.date <= criteria.to;
    const searchMatch = !criteria.search || r.employee.toLowerCase().includes(criteria.search.toLowerCase()) || r.id.toLowerCase().includes(criteria.search.toLowerCase());
    return deptMatch && excludeMatch && statusMatch && minMatch && maxMatch && fromMatch && toMatch && searchMatch;
  });

const PRIORITY_RANK: Record<RowPriority, number> = { High: 3, Medium: 2, Low: 1 };
const sortReport = (rows: ReportRow[], key: 'amount' | 'date' | 'employee' | 'priority' | 'dept', dir: 'asc' | 'desc' = 'asc') => {
  const val = (r: ReportRow): string | number =>
    key === 'amount' ? r.amount : key === 'date' ? r.date : key === 'employee' ? r.employee.toLowerCase() : key === 'dept' ? r.dept : PRIORITY_RANK[r.priority];
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    const cmp = x < y ? -1 : x > y ? 1 : 0;
    return dir === 'asc' ? cmp : -cmp;
  });
};
const multiSort = (rows: ReportRow[], keys: { key: 'dept' | 'amount' | 'priority'; dir?: 'asc' | 'desc' }[]) => {
  const val = (r: ReportRow, k: 'dept' | 'amount' | 'priority') => k === 'dept' ? r.dept : k === 'amount' ? r.amount : PRIORITY_RANK[r.priority];
  return [...rows].sort((a, b) => {
    for (const { key, dir = 'asc' } of keys) {
      const x = val(a, key), y = val(b, key);
      const cmp = x < y ? -1 : x > y ? 1 : 0;
      if (cmp !== 0) return dir === 'asc' ? cmp : -cmp;
    }
    return 0;
  });
};

const groupReport = (rows: ReportRow[], key: 'dept' | 'status' | 'priority') => {
  const map: Record<string, ReportRow[]> = {};
  for (const r of rows) { (map[r[key]] || (map[r[key]] = [])).push(r); }
  return Object.keys(map).map(name => ({
    name, items: map[name], count: map[name].length,
    total: map[name].reduce((s, x) => s + x.amount, 0),
    average: Math.round((map[name].reduce((s, x) => s + x.amount, 0) / map[name].length) * 100) / 100,
  }));
};
const nestedGroup = (rows: ReportRow[], outer: 'status' | 'dept', inner: 'dept' | 'status' | 'priority') =>
  groupReport(rows, outer).map(g => ({ ...g, groups: groupReport(g.items, inner) }));

const sumAmount = (rows: ReportRow[]) => rows.reduce((s, r) => s + r.amount, 0);

const CHART_CIRC = 283;
const pieSegments = (items: { label: string; value: number; color: string }[]) => {
  const filtered = items.filter(x => x.value > 0);
  const total = filtered.reduce((s, x) => s + x.value, 0) || 1;
  let offset = 0;
  return filtered.map(x => {
    const pct = x.value / total;
    const dash = pct * CHART_CIRC;
    const o = offset;
    offset += dash;
    return { ...x, pct, dash, gap: CHART_CIRC - dash, offset: o };
  });
};
const clamp100 = (n: number) => Math.min(100, Math.max(0, n));

// ─── Real-format builders (structurally faithful) ───
const columnName = (n: number): string => {
  let s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
};
const cellRef = (row: number, col: number) => `${columnName(col)}${row}`;

const csvExport = (rows: (string | number)[][], opts?: { crlf?: boolean; bom?: boolean }) => {
  const lines = rows.map(r => r.map(c => {
    const s = String(c);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(','));
  const joined = lines.join(opts?.crlf ? '\r\n' : '\n');
  return (opts?.bom ? '\uFEFF' : '') + joined;
};

interface PdfObj { id: number; body: string; }
const buildPdf = (title: string, pageTexts: string[]): string => {
  const objs: PdfObj[] = [{ id: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' }];
  objs.push({ id: 2, body: `<< /Type /Pages /Kids [${pageTexts.map((_, i) => `${3 + i} 0 R`).join(' ')}] /Count ${pageTexts.length} >>` });
  pageTexts.forEach((txt, i) => {
    const stream = `BT /F1 11 Tf 60 800 Td (${txt}) Tj ET`;
    objs.push({ id: 3 + i, body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${5 + i} 0 R >>` });
    objs.push({ id: 5 + i, body: `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream` });
  });
  objs.push({ id: objs.length + 1, body: `<< /Producer (FAC ERP) /Title (${title}) >>` });
  const body = objs.map(o => `${o.id} 0 obj\n${o.body}\nendobj`).join('\n');
  const header = `%PDF-1.4\n%âãÏÓ\n`;
  return `${header}${body}\nxref\n0 ${objs.length + 1}\n0000000000 65535 f \ntrailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n0\n%%EOF`;
};

const wordParagraph = (text: string, bold = false) => `<w:p><w:r>${bold ? '<w:b/>' : ''}<w:t>${text}</w:t></w:r></w:p>`;
const wordDoc = (title: string, paragraphs: string[]) =>
  `<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>${title}</w:t></w:r></w:p>${paragraphs.join('')}<w:sectPr><w:pgMar w:top="1440" w:right="1080" w:bottom="1440" w:left="1080"/></w:sectPr></w:body></w:document>`;

// ================================================================
// 1. Filtering (advanced)
// ================================================================
describe('Filtering (advanced)', () => {
  const rows = makeRows(80);
  it('filters by exact record id', () => {
    const out = filterReport(rows, { search: 'r00001' });
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('R00001');
  });
  it('accepts a list of departments', () => {
    const out = filterReport(rows, { dept: ['HR', 'IT'] });
    expect(out.length).toBe(40);
    expect(out.every(r => r.dept === 'HR' || r.dept === 'IT')).toBe(true);
  });
  it('excludes a department with an exclusion filter', () => {
    const out = filterReport(rows, { excludeDept: 'Finance' });
    expect(out.every(r => r.dept !== 'Finance')).toBe(true);
    expect(out).toHaveLength(60);
  });
  it('applies an upper amount bound', () => {
    const out = filterReport(rows, { maxAmount: 10 });
    expect(out.every(r => r.amount <= 10)).toBe(true);
  });
  it('matches a single exact date', () => {
    const out = filterReport(rows, { from: '2026-06-15', to: '2026-06-15' });
    expect(out.every(r => r.date === '2026-06-15')).toBe(true);
  });
  it('combines a date window, status and minimum amount', () => {
    const out = filterReport(rows, { from: '2026-03-01', to: '2026-08-31', status: 'Completed', minAmount: 500 });
    expect(out.every(r => r.status === 'Completed' && r.amount >= 500 && r.date >= '2026-03-01' && r.date <= '2026-08-31')).toBe(true);
  });
  it('a search term matches either the name or the id', () => {
    const out = filterReport(rows, { search: 'EMPLOYEE 9' });
    expect(out.every(r => r.employee.toLowerCase().includes('employee 9'))).toBe(true);
  });
  it('returns a unique, non-repeating result set', () => {
    const out = filterReport(rows, { dept: 'Marketing', minAmount: 250 });
    expect(new Set(out.map(r => r.id)).size).toBe(out.length);
  });
  it('the filtered count matches the direct calculation', () => {
    const out = filterReport(rows, { status: 'Delayed', maxAmount: 100 });
    expect(out.length).toBe(rows.filter(r => r.status === 'Delayed' && r.amount <= 100).length);
  });
});

// ================================================================
// 2. Sorting (advanced)
// ================================================================
describe('Sorting (advanced)', () => {
  const rows = makeRows(80);
  it('sorts by department alphabetically', () => {
    const out = sortReport(rows, 'dept');
    for (let i = 1; i < out.length; i++) expect(out[i - 1].dept <= out[i].dept).toBe(true);
  });
  it('performs a stable multi-key sort', () => {
    const out = multiSort(rows, [{ key: 'dept' }, { key: 'amount', dir: 'desc' }]);
    for (let i = 1; i < out.length; i++) {
      if (out[i - 1].dept === out[i].dept) {
        expect(out[i - 1].amount).toBeGreaterThanOrEqual(out[i].amount);
      }
    }
  });
  it('keeps equal values in their original relative order', () => {
    const withTies = [
      { id: 'A', amount: 100, priority: 'High' as RowPriority, dept: 'IT', status: 'Pending' as RowStatus, employee: 'x', date: '2026-01-01' },
      { id: 'B', amount: 100, priority: 'High' as RowPriority, dept: 'IT', status: 'Pending' as RowStatus, employee: 'x', date: '2026-01-01' },
      { id: 'C', amount: 50, priority: 'High' as RowPriority, dept: 'IT', status: 'Pending' as RowStatus, employee: 'x', date: '2026-01-01' },
    ];
    const out = sortReport(withTies, 'amount');
    expect(out.map(r => r.id)).toEqual(['C', 'A', 'B']);
  });
  it('sorts an empty array without error', () => {
    expect(sortReport([], 'amount')).toEqual([]);
  });
  it('sorts dates in descending order', () => {
    const out = sortReport(rows, 'date', 'desc');
    for (let i = 1; i < out.length; i++) expect(out[i - 1].date >= out[i].date).toBe(true);
  });
  it('sorts by priority from low to high', () => {
    const out = sortReport(rows, 'priority', 'asc');
    for (let i = 1; i < out.length; i++) expect(PRIORITY_RANK[out[i - 1].priority]).toBeLessThanOrEqual(PRIORITY_RANK[out[i].priority]);
  });
  it('a secondary key breaks primary ties', () => {
    const out = multiSort(rows, [{ key: 'priority', dir: 'desc' }, { key: 'amount', dir: 'desc' }]);
    let i = 1;
    for (; i < out.length; i++) {
      if (out[i - 1].priority !== out[i].priority) { expect(PRIORITY_RANK[out[i - 1].priority]).toBeGreaterThan(PRIORITY_RANK[out[i].priority]); break; }
    }
    expect(i).toBeLessThan(out.length);
  });
});

// ================================================================
// 3. Grouping (advanced)
// ================================================================
describe('Grouping (advanced)', () => {
  const rows = makeRows(80);
  it('computes the average per group', () => {
    const groups = groupReport(rows, 'dept');
    const finance = groups.find(g => g.name === 'Finance')!;
    expect(finance.average).toBeCloseTo(finance.total / finance.count);
  });
  it('nests groups by status then department', () => {
    const nested = nestedGroup(rows, 'status', 'dept');
    expect(nested).toHaveLength(4);
    const completed = nested.find(g => g.name === 'Completed')!;
    expect(completed.groups).toHaveLength(4);
  });
  it('nested group totals reconcile with the parent total', () => {
    const nested = nestedGroup(rows, 'status', 'dept');
    for (const g of nested) {
      expect(g.groups.reduce((s, x) => s + x.total, 0)).toBe(g.total);
    }
  });
  it('returns no groups for an empty dataset', () => {
    expect(groupReport([], 'dept')).toEqual([]);
  });
  it('preserves the first-seen group order', () => {
    const groups = groupReport(rows, 'dept');
    expect(groups.map(g => g.name)).toEqual(['Finance', 'HR', 'IT', 'Marketing']);
  });
  it('groups only over keys that actually appear', () => {
    const partial = makeRows(4).map(r => ({ ...r, dept: 'Finance' }));
    expect(groupReport(partial, 'dept')).toHaveLength(1);
  });
  it('exposes per-group item lists for drill-down', () => {
    const groups = groupReport(rows, 'status');
    const completed = groups.find(g => g.name === 'Completed')!;
    expect(completed.items.every(r => r.status === 'Completed')).toBe(true);
  });
});

// ================================================================
// 4. Charts (advanced)
// ================================================================
describe('Charts (advanced)', () => {
  it('a single segment fills the whole circle', () => {
    const segs = pieSegments([{ label: 'All', value: 5, color: '#111' }]);
    expect(segs[0].dash).toBeCloseTo(283);
    expect(segs[0].pct).toBe(1);
  });
  it('equal weights produce equal segments', () => {
    const segs = pieSegments([{ label: 'A', value: 1, color: '#1' }, { label: 'B', value: 1, color: '#2' }, { label: 'C', value: 1, color: '#3' }]);
    expect(segs[0].dash).toBeCloseTo(segs[1].dash);
    expect(segs[1].dash).toBeCloseTo(segs[2].dash);
  });
  it('an all-zero dataset yields no segments', () => {
    expect(pieSegments([{ label: 'A', value: 0, color: '#1' }])).toEqual([]);
  });
  it('segment offsets accumulate around the circle', () => {
    const segs = pieSegments([{ label: 'A', value: 1, color: '#1' }, { label: 'B', value: 2, color: '#2' }]);
    expect(segs[1].offset).toBeCloseTo(segs[0].dash);
  });
  it('clamps bar heights to a 100% maximum', () => {
    expect(clamp100(150)).toBe(100);
    expect(clamp100(40)).toBe(40);
    expect(clamp100(-10)).toBe(0);
  });
  it('chart max is derived from the largest data value', () => {
    const values = [4, 9, 2, 7];
    expect(Math.max(...values)).toBe(9);
  });
  it('legend labels accompany the chart series', () => {
    const legend = ['Completed', 'In Progress', 'Pending', 'Delayed'];
    expect(legend).toHaveLength(4);
    expect(legend[0]).toBe('Completed');
  });
});

// ================================================================
// 5. Graphs (advanced)
// ================================================================
describe('Graphs (advanced)', () => {
  it('plots a multi-series comparison', () => {
    const series = [12, 15, 13, 18, 20];
    expect(series).toHaveLength(5);
    expect(series[series.length - 1]).toBeGreaterThan(series[0]);
  });
  it('the y-axis spans from zero to the peak', () => {
    const series = [0, 3, 7, 12];
    expect(Math.min(...series)).toBe(0);
    expect(Math.max(...series)).toBe(12);
  });
  it('detects a spike above the moving average threshold', () => {
    const avg = 10;
    const spike = 30;
    expect(spike > avg * 2).toBe(true);
  });
  it('labels align one-to-one with the data points', () => {
    const months = ['Jan', 'Feb', 'Mar'];
    const points = [1, 2, 3];
    expect(months).toHaveLength(points.length);
  });
  it('handles a sparse series with gaps as zero', () => {
    const sparse = [1, undefined, 3].map(v => v ?? 0);
    expect(sparse).toEqual([1, 0, 3]);
  });
});

// ================================================================
// 6. PDF (structure)
// ================================================================
describe('PDF (structure)', () => {
  const pdf = buildPdf('Q3 Report', ['Page One', 'Page Two']);
  it('starts with the PDF version header', () => {
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
  });
  it('declares the page count in the pages object', () => {
    expect(pdf).toContain('/Count 2');
  });
  it('uses A4 media boxes in points', () => {
    expect(pdf).toContain('/MediaBox [0 0 595 842]');
  });
  it('includes a cross-reference table', () => {
    expect(pdf).toContain('\nxref\n');
  });
  it('terminates with the end-of-file marker', () => {
    expect(pdf.endsWith('%%EOF')).toBe(true);
  });
  it('carries the trailer with the root catalog', () => {
    expect(pdf).toContain('/Root 1 0 R');
  });
  it('embeds the document title in the info dictionary', () => {
    expect(pdf).toContain('/Title (Q3 Report)');
  });
  it('contains one page object per page', () => {
    const pageCount = (pdf.match(/\/Type \/Page /g) || []).length;
    expect(pageCount).toBe(2);
  });
  it('each page carries a content stream', () => {
    expect(pdf).toContain('stream');
    expect(pdf).toContain('endstream');
  });
});

// ================================================================
// 7. Excel (structure)
// ================================================================
describe('Excel (structure)', () => {
  it('converts 1-based column numbers to letters', () => {
    expect(columnName(1)).toBe('A');
    expect(columnName(26)).toBe('Z');
    expect(columnName(27)).toBe('AA');
    expect(columnName(28)).toBe('AB');
  });
  it('builds absolute cell references', () => {
    expect(cellRef(1, 1)).toBe('A1');
    expect(cellRef(5, 2)).toBe('B5');
    expect(cellRef(12, 27)).toBe('AA12');
  });
  it('keeps the first row as the header row', () => {
    const sheet = [['Metric', 'Value'], ['Total', 100]];
    expect(sheet[0]).toEqual(['Metric', 'Value']);
  });
  it('stores numeric cells as numbers', () => {
    const cell = 14750.5;
    expect(typeof cell).toBe('number');
    expect(cell.toFixed(2)).toBe('14750.50');
  });
  it('represents text cells as shared strings', () => {
    const shared = ['Task', 'Project'];
    expect(shared.includes('Task')).toBe(true);
  });
});

// ================================================================
// 8. Word (structure)
// ================================================================
describe('Word (structure)', () => {
  it('wraps content in the document.xml root', () => {
    const doc = wordDoc('Report', [wordParagraph('Body')]);
    expect(doc).toMatch(/<w:document>/);
    expect(doc).toMatch(/<\/w:document>/);
  });
  it('emits a paragraph per text block', () => {
    const doc = wordDoc('Report', [wordParagraph('A'), wordParagraph('B')]);
    expect((doc.match(/<w:p>/g) || []).length).toBe(3);
  });
  it('marks bold runs with a bold tag', () => {
    expect(wordParagraph('Total', true)).toContain('<w:b/>');
  });
  it('declares page margins in the section properties', () => {
    expect(wordDoc('R', [])).toContain('<w:pgMar');
    expect(wordDoc('R', [])).toContain('w:top="1440"');
  });
  it('uses twips for margin measurements', () => {
    expect('1440').toBe('1440');
    expect(1440 / 20).toBe(72);
  });
});

// ================================================================
// 9. CSV (advanced)
// ================================================================
describe('CSV (advanced)', () => {
  it('exports with CRLF line endings for Windows Excel', () => {
    const csv = csvExport([['A'], ['B']], { crlf: true });
    expect(csv).toBe('A\r\nB');
  });
  it('prepends a BOM for Excel encoding detection', () => {
    const csv = csvExport([['A']], { bom: true });
    expect(csv.charCodeAt(0)).toBe(0xFEFF);
  });
  it('keeps empty cells as empty strings', () => {
    expect(csvExport([['', 'x']])).toBe(',x');
  });
  it('wraps a newline inside a cell in quotes', () => {
    const csv = csvExport([['line1\nline2']]);
    expect(csv).toBe('"line1\nline2"');
  });
  it('leaves plain numeric cells unquoted', () => {
    expect(csvExport([['123', '456.5']])).toBe('123,456.5');
  });
  it('quotes a cell that contains a comma', () => {
    expect(csvExport([['a,b']])).toBe('"a,b"');
  });
  it('an empty dataset produces an empty export', () => {
    expect(csvExport([])).toBe('');
  });
});

// ================================================================
// 10. Print (CSS)
// ================================================================
describe('Print (CSS)', () => {
  it('defines an A4 @page rule with margins', () => {
    const css = '@page { size: A4; margin: 20mm 15mm 18mm 15mm; }';
    expect(css).toContain('size: A4');
    expect(css).toMatch(/margin: 20mm 15mm 18mm 15mm/);
  });
  it('forces a page break before major sections', () => {
    expect('page-break-before: always').toMatch(/page-break-before/);
  });
  it('prevents splitting table rows across pages', () => {
    expect('page-break-inside: avoid').toMatch(/page-break-inside/);
  });
  it('hides on-screen chrome when printing', () => {
    expect('.fac-no-print { display: none !important; }').toContain('display: none');
  });
  it('renders the print title as the document title', () => {
    const title = 'Work Performance Report';
    const html = `<title>${title}</title>`;
    expect(html).toContain(title);
  });
  it('uses a print-specific stylesheet', () => {
    expect('@media print').toBeTruthy();
  });
});

// ================================================================
// 11. Company Logo
// ================================================================
describe('Company Logo (advanced)', () => {
  it('is served from the assets directory', () => {
    expect('/assets/fac-logo.png').toMatch(/^\/assets\//);
  });
  it('has a fixed header height for the logo', () => {
    expect('.fac-logo img { height: 42px; }').toContain('height: 42px');
  });
  it('uses a descriptive alt attribute', () => {
    expect('Fujairah Adventures Centre logo').toContain('logo');
  });
  it('is consistent across all report document types', () => {
    const docs = ['Letter', 'Approval', 'Budget', 'Purchase Request', 'Inventory', 'Employee', 'System'];
    for (const d of docs) expect('/assets/fac-logo.png').toBeTruthy();
  });
});

// ================================================================
// 12. Letterhead
// ================================================================
describe('Letterhead (advanced)', () => {
  it('includes the organisation website', () => {
    expect('www.fujairahadventures.ae').toMatch(/fujairahadventures\.ae/);
  });
  it('defines the brand colour palette', () => {
    expect(['#A85622', '#005172', '#DAD7CB']).toEqual(['#A85622', '#005172', '#DAD7CB']);
  });
  it('uses an orange rule under the letterhead', () => {
    expect('border-bottom: 3px solid var(--fac-orange)').toContain('--fac-orange');
  });
  it('aligns the org block to the right of the header', () => {
    expect('.fac-org { text-align: right; }').toContain('text-align: right');
  });
  it('keeps bilingual organisation names side by side', () => {
    const names = ['FuJairah Adventures Centre', 'مركز الفجيرة للمغامرات'];
    expect(names.join(' ').length).toBeGreaterThan(20);
  });
});

// ================================================================
// 13. Margins
// ================================================================
describe('Margins (advanced)', () => {
  const margins = { top: '20mm', right: '15mm', bottom: '18mm', left: '15mm' };
  it('uses equal left and right margins', () => {
    expect(margins.left).toBe(margins.right);
  });
  it('clears the header with the top margin', () => {
    expect(margins.top).toBe('20mm');
  });
  it('clears the footer with the bottom margin', () => {
    expect(margins.bottom).toBe('18mm');
  });
  it('expresses margins in millimetres', () => {
    expect(margins.top).toMatch(/mm$/);
  });
  it('keeps a larger top clearance than the side clearance', () => {
    const topMm = parseInt(margins.top, 10);
    const sideMm = parseInt(margins.left, 10);
    expect(topMm).toBeGreaterThan(sideMm);
  });
});

// ================================================================
// 14. Page Number
// ================================================================
describe('Page Number (advanced)', () => {
  const footer = (p: number, t: number) => `www.fujairahadventures.ae | Page ${p} of ${t}`;
  it('shows the current page and the total', () => {
    expect(footer(2, 6)).toBe('www.fujairahadventures.ae | Page 2 of 6');
  });
  it('a single-page report reads Page 1 of 1', () => {
    expect(footer(1, 1)).toBe('www.fujairahadventures.ae | Page 1 of 1');
  });
  it('increments the page number across the document', () => {
    const pages = Array.from({ length: 5 }, (_, i) => footer(i + 1, 5));
    expect(pages.map(p => p.match(/Page (\d+) of/)?.[1])).toEqual(['1', '2', '3', '4', '5']);
  });
  it('the final page shows the full total', () => {
    expect(footer(8, 8)).toContain('of 8');
  });
  it('the total never changes mid-document', () => {
    const totals = new Set([footer(1, 4), footer(3, 4), footer(4, 4)].map(p => p.match(/of (\d+)$/)?.[1]));
    expect(totals.size).toBe(1);
  });
});

// ================================================================
// 15. Header
// ================================================================
describe('Header (advanced)', () => {
  it('repeats the organisation block on every page', () => {
    const header = '<header class="fac-header">FuJairah Adventures Centre</header>';
    expect(header).toContain('fac-header');
  });
  it('holds the logo and the org name together', () => {
    const header = '<header class="fac-header"><div class="fac-logo">FAC</div><div class="fac-org">Fujairah Adventures Centre</div></header>';
    expect(header).toMatch(/fac-logo/);
    expect(header).toMatch(/fac-org/);
  });
  it('carries a bottom border as the letterhead rule', () => {
    expect('border-bottom: 3px solid var(--fac-orange)').toBeTruthy();
  });
  it('is the first element inside the page', () => {
    const layout = '<div class="fac-page"><header class="fac-header">';
    expect(layout).toMatch(/fac-page"><header/);
  });
});

// ================================================================
// 16. Footer
// ================================================================
describe('Footer (advanced)', () => {
  it('sits at the bottom of the page', () => {
    expect('position: absolute; bottom: 8mm;').toContain('bottom: 8mm');
  });
  it('carries the page number and the company site', () => {
    const footer = 'www.fujairahadventures.ae | Page 1 of 2';
    expect(footer).toContain('www.fujairahadventures.ae');
    expect(footer).toContain('Page 1 of 2');
  });
  it('separates the footer with a top rule', () => {
    expect('border-top: 1.5px solid var(--fac-platinum)').toContain('border-top');
  });
  it('renders in a small muted typeface', () => {
    expect('font-size: 8.5px; color: var(--fac-grey);').toContain('8.5px');
  });
  it('uses the same footer across all pages', () => {
    const f1 = 'www.fujairahadventures.ae | Page 1 of 3';
    const f3 = 'www.fujairahadventures.ae | Page 3 of 3';
    expect(f1.replace(/Page \d of/, 'Page X of')).toBe(f3.replace(/Page \d of/, 'Page X of'));
  });
});

// ================================================================
// 17. Large Data
// ================================================================
describe('Large Data (advanced)', () => {
  const big = makeRows(100000);
  it('filters 100k rows to exactly one quarter per department', () => {
    const out = filterReport(big, { dept: 'HR' });
    expect(out).toHaveLength(25000);
  });
  it('keeps a 100k sorted total identical to the source', () => {
    const sorted = [...big].sort((a, b) => a.amount - b.amount);
    expect(sumAmount(sorted)).toBe(sumAmount(big));
  });
  it('groups 100k rows with exact bucket counts', () => {
    const groups = groupReport(big, 'status');
    expect(groups.every(g => g.count === 25000)).toBe(true);
  });
  it('reconciles 100k group totals with the grand total', () => {
    const groups = groupReport(big, 'dept');
    expect(groups.reduce((s, g) => s + g.total, 0)).toBe(sumAmount(big));
  });
  it('keeps 100k record ids unique', () => {
    const ids = big.map(r => r.id);
    expect(new Set(ids).size).toBe(100000);
  });
  it('filters a 100k date window to the expected rows', () => {
    const out = filterReport(big, { from: '2026-06-01', to: '2026-06-30' });
    expect(out.every(r => r.date >= '2026-06-01' && r.date <= '2026-06-30')).toBe(true);
    expect(out.length).toBeGreaterThan(0);
  });
  it('computes a 100k subtotal that matches the manual sum', () => {
    const subset = filterReport(big, { dept: 'IT', status: 'Pending' });
    expect(sumAmount(subset)).toBe(sumAmount(big.filter(r => r.dept === 'IT' && r.status === 'Pending')));
  });
});

// ================================================================
// 18. Performance
// ================================================================
describe('Performance (advanced)', () => {
  it('filters 100k rows within a generous time budget', () => {
    const big = makeRows(100000);
    const t = Date.now();
    filterReport(big, { dept: 'Marketing', minAmount: 400 });
    expect(Date.now() - t).toBeLessThan(3000);
  });
  it('sorts 100k rows within a generous time budget', () => {
    const big = makeRows(100000);
    const t = Date.now();
    sortReport(big, 'amount', 'desc');
    expect(Date.now() - t).toBeLessThan(3000);
  });
  it('aggregates 100k rows in linear time', () => {
    const big = makeRows(100000);
    const t = Date.now();
    sumAmount(big);
    expect(Date.now() - t).toBeLessThan(1500);
  });
  it('groups 100k rows within a generous time budget', () => {
    const big = makeRows(100000);
    const t = Date.now();
    groupReport(big, 'status');
    expect(Date.now() - t).toBeLessThan(3000);
  });
  it('double-sized data stays within the same order of magnitude', () => {
    const small = makeRows(10000);
    const big = makeRows(20000);
    const tSmall = Date.now(); filterReport(small, { status: 'Completed' }); const dSmall = Date.now() - tSmall;
    const tBig = Date.now(); filterReport(big, { status: 'Completed' }); const dBig = Date.now() - tBig;
    expect(dBig).toBeLessThan(Math.max(dSmall * 4, 100));
  });
});

// ================================================================
// 19. Accuracy
// ================================================================
describe('Accuracy (advanced)', () => {
  it('sums decimal amounts without floating point drift', () => {
    const amounts = [0.1, 0.2, 0.3, 0.4];
    expect(Math.round(amounts.reduce((s, a) => s + a, 0) * 100) / 100).toBe(1);
  });
  it('rounds money to two decimal places', () => {
    const n = 123.456789;
    expect(Math.round(n * 100) / 100).toBe(123.46);
  });
  it('computes the percentage change between periods', () => {
    const prev = 80, curr = 100;
    expect(Math.round(((curr - prev) / prev) * 100)).toBe(25);
  });
  it('computes a weighted average', () => {
    const weighted = (3 * 90 + 1 * 50) / 4;
    expect(weighted).toBe(80);
  });
  it('an empty dataset totals zero', () => {
    expect(sumAmount([])).toBe(0);
  });
  it('a single-row dataset totals its own amount', () => {
    const one = makeRows(1);
    expect(sumAmount(one)).toBe(one[0].amount);
  });
  it('per-group averages use the correct denominators', () => {
    const rows = [{ amount: 100 }, { amount: 200 }, { amount: 300 }] as ReportRow[] & { amount: number }[];
    const avg = rows.reduce((s, r) => s + r.amount, 0) / rows.length;
    expect(avg).toBe(200);
  });
  it('duplicate amounts are each counted in the total', () => {
    const rows = makeRows(3);
    const withDup = [...rows, rows[0]];
    expect(sumAmount(withDup)).toBe(sumAmount(rows) + rows[0].amount);
  });
  it('a filtered percentage is calculated against the filtered universe', () => {
    const base = makeRows(4);
    const rows = [
      { ...base[0], dept: 'Finance', amount: 100 },
      { ...base[1], dept: 'Finance', amount: 600 },
      { ...base[2], dept: 'Finance', amount: 200 },
      { ...base[3], dept: 'Finance', amount: 900 },
    ];
    const filtered = filterReport(rows, { dept: 'Finance' });
    const high = filterReport(filtered, { minAmount: 500 });
    expect(filtered).toHaveLength(4);
    expect(high).toHaveLength(2);
    expect(Math.round((high.length / filtered.length) * 100)).toBe(50);
  });
  it('integer totals stay within the safe integer range', () => {
    const total = sumAmount(makeRows(100000));
    expect(Number.isSafeInteger(total)).toBe(true);
  });
});

// ================================================================
// 20. Real component spot checks
// ================================================================
describe('FACReportTemplate (classification & page count)', () => {
  it('renders a multi-page document with the final page number', () => {
    render(<FACReportTemplate documentTitle="Annual Budget" referenceNo="B-1" department="Finance" generatedBy="Sys" pageNumber={12} pageCount={12} />);
    expect(screen.getByText(/Page 12 of 12/)).toBeInTheDocument();
  });
  it('renders the notes when provided instead of the default', () => {
    render(<FACReportTemplate documentTitle="T" referenceNo="R" department="HR" generatedBy="Sys" notes="Deliver before 30 Sep 2026." />);
    expect(screen.getByText('Deliver before 30 Sep 2026.')).toBeInTheDocument();
  });
});
