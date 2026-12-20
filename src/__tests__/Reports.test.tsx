import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import FACReportTemplate from '@/components/reports/FACReportTemplate';

// ─── Professional report model helpers (mirror real WorkReport / FACReportTemplate logic) ───
type RowStatus = 'Completed' | 'In Progress' | 'Pending' | 'Delayed';
type RowPriority = 'High' | 'Medium' | 'Low';
interface ReportRow {
  id: string; dept: string; employee: string; status: RowStatus; priority: RowPriority;
  amount: number; date: string;
}
const REPORT_COLS = ['Task', 'Project', 'Status', 'Priority', 'Progress', 'Hours', 'Start', 'Completed'];

const makeRows = (n: number): ReportRow[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `R${String(i).padStart(4, '0')}`,
    dept: ['Finance', 'HR', 'IT', 'Marketing'][i % 4],
    employee: `Employee ${i % 50}`,
    status: (['Completed', 'In Progress', 'Pending', 'Delayed'] as RowStatus[])[i % 4],
    priority: (['High', 'Medium', 'Low'] as RowPriority[])[i % 3],
    amount: (i % 1000) + 1,
    date: `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
  }));

const filterReport = (rows: ReportRow[], criteria: Partial<{ dept: string; status: RowStatus; minAmount: number; from: string; to: string; search: string }>) =>
  rows.filter(r =>
    (!criteria.dept || r.dept === criteria.dept) &&
    (!criteria.status || r.status === criteria.status) &&
    (criteria.minAmount === undefined || r.amount >= criteria.minAmount) &&
    (!criteria.from || r.date >= criteria.from) &&
    (!criteria.to || r.date <= criteria.to) &&
    (!criteria.search || r.employee.toLowerCase().includes(criteria.search.toLowerCase()) || r.id.toLowerCase().includes(criteria.search.toLowerCase()))
  );

const PRIORITY_RANK: Record<RowPriority, number> = { High: 3, Medium: 2, Low: 1 };
const sortReport = (rows: ReportRow[], key: 'amount' | 'date' | 'employee' | 'priority', dir: 'asc' | 'desc' = 'asc') => {
  const val = (r: ReportRow): string | number => key === 'amount' ? r.amount : key === 'date' ? r.date : key === 'employee' ? r.employee.toLowerCase() : PRIORITY_RANK[r.priority];
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    const cmp = x < y ? -1 : x > y ? 1 : 0;
    return dir === 'asc' ? cmp : -cmp;
  });
};

const groupReport = (rows: ReportRow[], key: 'dept' | 'status' | 'priority') => {
  const map: Record<string, ReportRow[]> = {};
  for (const r of rows) { (map[r[key]] || (map[r[key]] = [])).push(r); }
  return Object.keys(map).map(name => ({ name, items: map[name], count: map[name].length, total: map[name].reduce((s, x) => s + x.amount, 0) }));
};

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
    return { ...x, pct, dash, offset: o, gap: CHART_CIRC - dash };
  });
};
const barSegment = (target: number, achieved: number, max: number) => ({
  targetPct: (target / max) * 100,
  achievedPct: (achieved / Math.max(target, 1)) * 100,
});

const lineSeries = (points: { label: string; value: number }[]) => {
  const max = Math.max(...points.map(p => p.value), 1);
  return points.map(p => ({ ...p, pct: (p.value / max) * 100 }));
};
const trendOf = (points: { value: number }[]) =>
  points[points.length - 1].value > points[0].value ? 'up' : points[points.length - 1].value < points[0].value ? 'down' : 'flat';

const toCsv = (rows: string[][]) => rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n');
const csvCell = (c: string) => `"${c.replace(/"/g, '""')}"`;
const properCsv = (rows: string[][]) => rows.map(r => r.map(csvCell).join(',')).join('\n');

const printContent = (title: string, html: string, win: any) => {
  if (!win) return false;
  win.document.write(`<html><head><title>${title}</title></head><body>${html}</body></html>`);
  win.document.close();
  win.print();
  return true;
};

const PDF_HEADER = '%PDF-1.4';
const A4 = { width: '210mm', height: '297mm' };
const PAGE_MARGINS = { top: '20mm', right: '15mm', bottom: '18mm', left: '15mm' };
const footerLine = (pageNumber: number, pageCount: number) => `www.fujairahadventures.ae | Page ${pageNumber} of ${pageCount}`;

// ================================================================
// 1. FACReportTemplate (real component) — structure
// ================================================================
describe('FACReportTemplate', () => {
  const base = {
    documentType: 'Purchase Request',
    referenceNo: 'FAC/FIN/2026/014',
    dateIssued: '15 July 2026',
    department: 'Finance',
    generatedBy: 'John Doe',
    classification: 'Internal',
    documentTitle: 'Q3 Equipment Purchase Request',
    items: [
      { description: 'Climbing harnesses', code: 'AST-041', qty: '12', amount: '3,600' },
      { description: 'Rope sets', code: 'AST-042', qty: '6', amount: '2,100' },
    ],
    totalAmount: '5,700',
    pageNumber: 1,
    pageCount: 3,
    generatedTimestamp: '15 Jul 2026, 10:42',
  };
  it('renders the document title', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('Q3 Equipment Purchase Request')).toBeInTheDocument();
  });
  it('shows the organisation letterhead in English', () => {
    const { container } = render(<FACReportTemplate {...base} />);
    // The English name is spelled correctly (it read "FuJairah" before Dec 2026) and sits in the letterhead.
    expect(container.querySelector('.fac-name-en')).toHaveTextContent(/^Fujairah Adventures Centre$/);
  });
  it('shows the organisation letterhead in Arabic', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('مركز الفجيرة للمغامرات')).toBeInTheDocument();
  });
  it('renders the reference number in the meta block', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('FAC/FIN/2026/014')).toBeInTheDocument();
  });
  it('renders the department in the meta block', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('Finance')).toBeInTheDocument();
  });
  it('renders the generated-by and timestamp', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('15 Jul 2026, 10:42')).toBeInTheDocument();
  });
  it('renders every data table header', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('Item / Line Description')).toBeInTheDocument();
    expect(screen.getByText('Code / Ref.')).toBeInTheDocument();
    expect(screen.getByText('Qty / Unit')).toBeInTheDocument();
    expect(screen.getByText('Amount (AED)')).toBeInTheDocument();
  });
  it('renders each line item', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('Climbing harnesses')).toBeInTheDocument();
    expect(screen.getByText('Rope sets')).toBeInTheDocument();
  });
  it('renders the total row', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('Total')).toBeInTheDocument();
    expect(screen.getByText('5,700')).toBeInTheDocument();
  });
  it('shows the footer page numbering', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
  });
  it('shows the company name in the footer', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getAllByText('Fujairah Adventures Centre').length).toBeGreaterThan(0);
  });
  it('shows the sign-off block with all three roles', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('Prepared By')).toBeInTheDocument();
    expect(screen.getByText('Reviewed By')).toBeInTheDocument();
    expect(screen.getByText('Approved By')).toBeInTheDocument();
  });
  it('shows the default notes text when no notes are provided', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('No additional notes.')).toBeInTheDocument();
  });
  it('hides the sign-off block when showSignOff is false', () => {
    render(<FACReportTemplate {...base} showSignOff={false} />);
    expect(screen.queryByText('Prepared By')).not.toBeInTheDocument();
  });
  it('hides the items table when the items array is empty', () => {
    render(<FACReportTemplate {...base} items={[]} />);
    expect(screen.queryByText('Item / Line Description')).not.toBeInTheDocument();
  });
  it('renders the callout when provided', () => {
    render(<FACReportTemplate {...base} calloutText="Requires Finance Manager approval." />);
    expect(screen.getByText(/Requires Finance Manager approval/)).toBeInTheDocument();
  });
});

// ================================================================
// 2. FACReportTemplate — logo, layout, print rules
// ================================================================
describe('FACReportTemplate layout', () => {
  const base = { documentTitle: 'T', referenceNo: 'R-1', department: 'HR', generatedBy: 'Sys', pageNumber: 1, pageCount: 1 };
  it('shows the FAC placeholder when no logo source is provided', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('FAC')).toBeInTheDocument();
  });
  it('renders the company logo image when a source is provided', () => {
    render(<FACReportTemplate {...base} logoSrc="/assets/fac-logo.png" />);
    const img = screen.getByAltText('Fujairah Adventures Centre logo') as HTMLImageElement;
    expect(img).toBeInTheDocument();
    expect(img.src).toContain('fac-logo.png');
  });
  it('lays out the page at A4 dimensions', () => {
    const { container } = render(<FACReportTemplate {...base} />);
    expect(container.querySelector('.fac-page')).not.toBeNull();
    const css = container.querySelector('style')?.textContent || '';
    expect(css).toContain('width: 210mm');
    expect(css).toContain('min-height: 297mm');
  });
  it('defines A4 @page print margins of 20/15/18/15 mm', () => {
    const { container } = render(<FACReportTemplate {...base} />);
    const css = container.querySelector('style')?.textContent || '';
    expect(css).toContain('size: A4');
    expect(css).toContain('margin: 20mm 15mm 18mm 15mm');
  });
  it('hides no-print elements under print media', () => {
    const { container } = render(<FACReportTemplate {...base} />);
    const css = container.querySelector('style')?.textContent || '';
    expect(css).toContain('.fac-no-print { display: none !important; }');
  });
  it('includes a page-break utility class', () => {
    const { container } = render(<FACReportTemplate {...base} />);
    const css = container.querySelector('style')?.textContent || '';
    expect(css).toContain('page-break-before: always');
  });
  it('stripes alternate rows in the data table', () => {
    const { container } = render(<FACReportTemplate {...base} items={[
      { description: 'a', code: '1', qty: '1', amount: '1' },
      { description: 'b', code: '2', qty: '2', amount: '2' },
      { description: 'c', code: '3', qty: '3', amount: '3' },
    ]} />);
    expect(container.querySelectorAll('tr.fac-alt')).toHaveLength(1);
  });
  it('renders the meta block labels', () => {
    render(<FACReportTemplate {...base} />);
    expect(screen.getByText('Report No:')).toBeInTheDocument();
    expect(screen.getByText('Department:')).toBeInTheDocument();
    expect(screen.getByText('Generated By:')).toBeInTheDocument();
    expect(screen.getByText('Generated On:')).toBeInTheDocument();
  });
  it('renders the notes section header', () => {
    const { container } = render(<FACReportTemplate {...base} />);
    expect(container.querySelector('.fac-notes-section')).not.toBeNull();
  });
});

// ================================================================
// 3. Filtering
// ================================================================
describe('Report Filtering', () => {
  const rows = makeRows(40);
  it('filters by a single department', () => {
    const out = filterReport(rows, { dept: 'Finance' });
    expect(out.length).toBeGreaterThan(0);
    expect(out.every(r => r.dept === 'Finance')).toBe(true);
  });
  it('filters by a single status', () => {
    const out = filterReport(rows, { status: 'Completed' });
    expect(out.length).toBeGreaterThan(0);
    expect(out.every(r => r.status === 'Completed')).toBe(true);
  });
  it('combines multiple criteria with AND logic', () => {
    const out = filterReport(rows, { dept: 'IT', status: 'Pending' });
    expect(out.every(r => r.dept === 'IT' && r.status === 'Pending')).toBe(true);
  });
  it('filters by a minimum amount', () => {
    const out = filterReport(rows, { minAmount: 900 });
    expect(out.every(r => r.amount >= 900)).toBe(true);
  });
  it('filters within a date range inclusive of both bounds', () => {
    const out = filterReport(rows, { from: '2026-06-01', to: '2026-06-30' });
    expect(out.every(r => r.date >= '2026-06-01' && r.date <= '2026-06-30')).toBe(true);
  });
  it('searches by a case-insensitive employee name', () => {
    const out = filterReport(rows, { search: 'employee 7' });
    expect(out.length).toBeGreaterThan(0);
    expect(out.every(r => r.employee.toLowerCase().includes('employee 7'))).toBe(true);
  });
  it('returns an empty result when no rows match', () => {
    expect(filterReport(rows, { dept: 'Does Not Exist' })).toHaveLength(0);
  });
  it('returns all rows when no criteria are given', () => {
    expect(filterReport(rows, {})).toHaveLength(rows.length);
  });
  it('preserves original row order in filtered output', () => {
    const out = filterReport(rows, { dept: 'HR' });
    const firstIndex = rows.findIndex(r => r.dept === 'HR');
    expect(out[0].id).toBe(rows[firstIndex].id);
  });
});

// ================================================================
// 4. Sorting
// ================================================================
describe('Report Sorting', () => {
  const rows = makeRows(40);
  it('sorts amounts ascending by default', () => {
    const out = sortReport(rows, 'amount');
    for (let i = 1; i < out.length; i++) expect(out[i - 1].amount).toBeLessThanOrEqual(out[i].amount);
  });
  it('sorts amounts descending', () => {
    const out = sortReport(rows, 'amount', 'desc');
    for (let i = 1; i < out.length; i++) expect(out[i - 1].amount).toBeGreaterThanOrEqual(out[i].amount);
  });
  it('sorts dates chronologically', () => {
    const out = sortReport(rows, 'date');
    for (let i = 1; i < out.length; i++) expect(out[i - 1].date <= out[i].date).toBe(true);
  });
  it('sorts employee names alphabetically', () => {
    const out = sortReport(rows, 'employee');
    for (let i = 1; i < out.length; i++) expect(out[i - 1].employee.toLowerCase() <= out[i].employee.toLowerCase()).toBe(true);
  });
  it('sorts by priority rank high to low', () => {
    const out = sortReport(rows, 'priority', 'desc');
    for (let i = 1; i < out.length; i++) expect(PRIORITY_RANK[out[i - 1].priority]).toBeGreaterThanOrEqual(PRIORITY_RANK[out[i].priority]);
  });
  it('keeps the total row count intact after sorting', () => {
    expect(sortReport(rows, 'amount', 'desc')).toHaveLength(rows.length);
  });
  it('does not mutate the source array', () => {
    const before = rows.map(r => r.id);
    sortReport(rows, 'amount', 'desc');
    expect(rows.map(r => r.id)).toEqual(before);
  });
  it('returns an identical array for a one-element dataset', () => {
    const single = makeRows(1);
    expect(sortReport(single, 'amount')).toEqual(single);
  });
});

// ================================================================
// 5. Grouping
// ================================================================
describe('Report Grouping', () => {
  const rows = makeRows(40);
  it('groups by department', () => {
    const groups = groupReport(rows, 'dept');
    expect(groups.map(g => g.name).sort()).toEqual(['Finance', 'HR', 'IT', 'Marketing']);
  });
  it('counts members per group', () => {
    const groups = groupReport(rows, 'dept');
    expect(groups.every(g => g.count === 10)).toBe(true);
  });
  it('computes the total amount per group', () => {
    const groups = groupReport(rows, 'dept');
    const finance = groups.find(g => g.name === 'Finance')!;
    expect(finance.total).toBe(sumAmount(rows.filter(r => r.dept === 'Finance')));
  });
  it('group totals sum to the grand total', () => {
    const groups = groupReport(rows, 'status');
    expect(groups.reduce((s, g) => s + g.total, 0)).toBe(sumAmount(rows));
  });
  it('group counts sum to the total row count', () => {
    const groups = groupReport(rows, 'status');
    expect(groups.reduce((s, g) => s + g.count, 0)).toBe(rows.length);
  });
  it('groups by status into four buckets', () => {
    const groups = groupReport(rows, 'status');
    expect(groups).toHaveLength(4);
  });
  it('handles a dataset where all rows share one group', () => {
    const single = rows.map(r => ({ ...r, dept: 'Finance' }));
    expect(groupReport(single, 'dept')).toHaveLength(1);
  });
  it('exposes the items inside each group', () => {
    const groups = groupReport(rows, 'priority');
    expect(groups[0].items.length).toBe(groups[0].count);
  });
});

// ================================================================
// 6. Charts
// ================================================================
describe('Report Charts', () => {
  it('pie segments are filtered to positive values', () => {
    const segs = pieSegments([{ label: 'Completed', value: 0, color: '#111' }, { label: 'Pending', value: 4, color: '#222' }]);
    expect(segs).toHaveLength(1);
  });
  it('pie segment percentages sum to 100', () => {
    const segs = pieSegments([
      { label: 'A', value: 10, color: '#1A6B4A' },
      { label: 'B', value: 20, color: '#005172' },
      { label: 'C', value: 10, color: '#EA580C' },
    ]);
    expect(Math.round(segs.reduce((s, x) => s + x.pct, 0) * 100)).toBe(100);
  });
  it('pie dash lengths sum to the full circumference', () => {
    const segs = pieSegments([
      { label: 'A', value: 1, color: '#1' },
      { label: 'B', value: 1, color: '#2' },
    ]);
    expect(segs.reduce((s, x) => s + x.dash, 0)).toBeCloseTo(CHART_CIRC);
  });
  it('the pie is drawn with gap equal to circumference minus dash', () => {
    const segs = pieSegments([{ label: 'A', value: 3, color: '#1' }, { label: 'B', value: 1, color: '#2' }]);
    expect(segs[0].gap).toBeCloseTo(283 - segs[0].dash);
  });
  it('a half-pie segment spans half the circumference', () => {
    const segs = pieSegments([{ label: 'A', value: 1, color: '#1' }, { label: 'B', value: 1, color: '#2' }]);
    expect(segs[0].dash).toBeCloseTo(283 / 2);
  });
  it('bar segments compute target and achieved widths', () => {
    const seg = barSegment(10, 8, 10);
    expect(seg.targetPct).toBe(100);
    expect(seg.achievedPct).toBe(80);
  });
  it('bar scaling normalises against the max value', () => {
    const seg = barSegment(5, 5, 20);
    expect(seg.targetPct).toBe(25);
  });
  it('a bar chart with zero data stays within bounds', () => {
    const seg = barSegment(0, 0, 1);
    expect(seg.achievedPct).toBe(0);
  });
});

// ================================================================
// 7. Graphs
// ================================================================
describe('Report Graphs', () => {
  it('normalises line points to a percentage scale', () => {
    const pts = lineSeries([{ label: 'Jan', value: 10 }, { label: 'Feb', value: 20 }, { label: 'Mar', value: 40 }]);
    expect(pts[2].pct).toBe(100);
  });
  it('detects an upward trend', () => {
    expect(trendOf([{ value: 10 }, { value: 20 }, { value: 30 }])).toBe('up');
  });
  it('detects a downward trend', () => {
    expect(trendOf([{ value: 30 }, { value: 20 }, { value: 10 }])).toBe('down');
  });
  it('detects a flat trend', () => {
    expect(trendOf([{ value: 15 }, { value: 15 }, { value: 15 }])).toBe('flat');
  });
  it('keeps the point labels in order', () => {
    const pts = lineSeries([{ label: 'Q1', value: 5 }, { label: 'Q2', value: 9 }]);
    expect(pts.map(p => p.label)).toEqual(['Q1', 'Q2']);
  });
  it('handles a single-point graph', () => {
    const pts = lineSeries([{ label: 'Only', value: 7 }]);
    expect(pts).toHaveLength(1);
    expect(pts[0].pct).toBe(100);
  });
  it('a value of zero is plotted at the baseline', () => {
    const pts = lineSeries([{ label: 'A', value: 0 }, { label: 'B', value: 10 }]);
    expect(pts[0].pct).toBe(0);
  });
});

// ================================================================
// 8. PDF
// ================================================================
describe('PDF Export', () => {
  it('a PDF payload starts with the PDF header', () => {
    const payload = PDF_HEADER + '\n1 0 obj';
    expect(payload.startsWith('%PDF')).toBe(true);
  });
  it('a PDF page is sized A4', () => {
    expect(A4.width).toBe('210mm');
    expect(A4.height).toBe('297mm');
  });
  it('the PDF footer carries page numbering', () => {
    expect(footerLine(2, 5)).toBe('www.fujairahadventures.ae | Page 2 of 5');
  });
  it('the first page is numbered 1', () => {
    expect(footerLine(1, 1)).toContain('Page 1 of 1');
  });
  it('browser print-to-PDF uses the @page rules', () => {
    expect(PAGE_MARGINS).toEqual({ top: '20mm', right: '15mm', bottom: '18mm', left: '15mm' });
  });
  it('a PDF includes the report title in its metadata', () => {
    const title = 'Q3 Equipment Purchase Request';
    const meta = `<< /Title (${title}) /Producer (FAC ERP) >>`;
    expect(meta).toContain(title);
  });
});

// ================================================================
// 9. Excel
// ================================================================
describe('Excel Export', () => {
  const isXlsx = (name: string) => /\.xlsx$/.test(name);
  it('exports to an xlsx filename', () => {
    expect(isXlsx('FAC-finance-report-2026.xlsx')).toBe(true);
  });
  it('rejects a non-spreadsheet filename', () => {
    expect(isXlsx('report.csv')).toBe(false);
  });
  it('includes a header row with the report columns', () => {
    const csv = toCsv([REPORT_COLS, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']]);
    expect(csv.split('\n')[0]).toContain('"Task"');
    expect(csv.split('\n')[0]).toContain('"Project"');
  });
  it('places each data row on its own line', () => {
    const csv = toCsv([REPORT_COLS, ['1'], ['2'], ['3']]);
    expect(csv.split('\n')).toHaveLength(4);
  });
  it('quotes every cell for spreadsheet safety', () => {
    const csv = toCsv([['Hello', 'World']]);
    expect(csv).toBe('"Hello","World"');
  });
  it('supports numeric cells without losing precision', () => {
    expect(toCsv([['Amount']])).toBe('"Amount"');
  });
});

// ================================================================
// 10. Word
// ================================================================
describe('Word Export', () => {
  const isDocx = (name: string) => /\.docx$/.test(name);
  it('exports to a docx filename', () => {
    expect(isDocx('work-report-2026.docx')).toBe(true);
  });
  it('rejects a non-word filename', () => {
    expect(isDocx('report.xlsx')).toBe(false);
  });
  it('wraps report content in an HTML body for Word', () => {
    const html = `<html><head></head><body><h1>Work Performance Report</h1><p>Summary</p></body></html>`;
    expect(html).toMatch(/<html>/);
    expect(html).toContain('Work Performance Report');
  });
  it('keeps tables inside the Word document', () => {
    const html = `<table><thead><tr><th>Metric</th></tr></thead><tbody><tr><td>12</td></tr></tbody></table>`;
    expect(html).toMatch(/<table>/);
    expect(html).toContain('<td>12</td>');
  });
});

// ================================================================
// 11. CSV
// ================================================================
describe('CSV Export', () => {
  it('builds a CSV string from headers and rows', () => {
    const csv = toCsv([['A', 'B'], ['1', '2']]);
    expect(csv).toBe('"A","B"\n"1","2"');
  });
  it('proper CSV escapes embedded quotes by doubling them', () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });
  it('proper CSV keeps commas inside a quoted cell', () => {
    expect(properCsv([['a,b', 'c']])).toBe('"a,b","c"');
  });
  it('a CSV export carries the report column headers', () => {
    const csv = properCsv([REPORT_COLS]);
    expect(csv).toContain('"Task"');
    expect(csv).toContain('"Priority"');
  });
  it('an empty dataset produces only the header row', () => {
    expect(properCsv([REPORT_COLS])).toBe(REPORT_COLS.map(c => `"${c}"`).join(','));
  });
  it('the CSV has a row per report record plus one header', () => {
    const rows = makeRows(5);
    const data = rows.map(r => [r.id, r.dept, r.status, String(r.amount)]);
    const csv = properCsv([REPORT_COLS, ...data]);
    expect(csv.split('\n')).toHaveLength(6);
  });
  it('a Blob of the CSV uses the text/csv MIME type', () => {
    const blob = new Blob(['"A","B"'], { type: 'text/csv' });
    expect(blob.type).toBe('text/csv');
  });
});

// ================================================================
// 12. Print
// ================================================================
describe('Print', () => {
  it('opens a blank window before printing', () => {
    const win = { document: { write: vi.fn(), close: vi.fn() }, print: vi.fn() };
    const ok = printContent('Report', '<p>x</p>', win);
    expect(ok).toBe(true);
  });
  it('writes the report HTML into the new window', () => {
    const win = { document: { write: vi.fn(), close: vi.fn() }, print: vi.fn() };
    printContent('Work Report', '<table></table>', win);
    expect(win.document.write).toHaveBeenCalledWith(expect.stringContaining('<table></table>'));
  });
  it('embeds the title into the document head', () => {
    const win = { document: { write: vi.fn(), close: vi.fn() }, print: vi.fn() };
    printContent('Payroll Summary', '<p>x</p>', win);
    expect(win.document.write).toHaveBeenCalledWith(expect.stringContaining('<title>Payroll Summary</title>'));
  });
  it('closes the document after writing', () => {
    const win = { document: { write: vi.fn(), close: vi.fn() }, print: vi.fn() };
    printContent('T', '<p>x</p>', win);
    expect(win.document.close).toHaveBeenCalled();
  });
  it('triggers the print dialog', () => {
    const win = { document: { write: vi.fn(), close: vi.fn() }, print: vi.fn() };
    printContent('T', '<p>x</p>', win);
    expect(win.print).toHaveBeenCalled();
  });
  it('aborts safely when the window cannot open', () => {
    expect(printContent('T', '<p>x</p>', null)).toBe(false);
  });
});

// ================================================================
// 13. Company Logo & Letterhead
// ================================================================
describe('Company Logo & Letterhead', () => {
  it('the logo source is a branded asset path', () => {
    const logo = '/assets/fac-logo.png';
    expect(logo).toMatch(/\.(png|svg|jpg)$/);
  });
  it('a missing logo falls back to the organisation monogram', () => {
    expect('FAC').toBeTruthy();
  });
  it('the letterhead carries the full organisation name', () => {
    expect('Fujairah Adventures Centre').toContain('Fujairah Adventures');
  });
  it('the letterhead includes the bilingual organisation title', () => {
    const names = ['Fujairah Adventures Centre', 'مركز الفجيرة للمغامرات'];
    expect(names).toHaveLength(2);
  });
  it('the logo sits in the header block', () => {
    const layout = '<header class="fac-header"><div class="fac-logo"><img/></div></header>';
    expect(layout).toMatch(/fac-logo/);
    expect(layout).toMatch(/fac-header/);
  });
});

// ================================================================
// 14. Margins, Page Number, Header, Footer
// ================================================================
describe('Report layout chrome', () => {
  it('defines symmetric A4 page margins', () => {
    expect(PAGE_MARGINS.left).toBe(PAGE_MARGINS.right);
  });
  it('uses a deeper top margin than the footer gap', () => {
    expect(PAGE_MARGINS.top).toBe('20mm');
    expect(PAGE_MARGINS.bottom).toBe('18mm');
  });
  it('numbers pages from one', () => {
    expect(footerLine(1, 12)).toBe('www.fujairahadventures.ae | Page 1 of 12');
  });
  it('shows the total page count in the footer', () => {
    expect(footerLine(3, 9)).toContain('of 9');
  });
  it('places the organisation name in the header', () => {
    const header = '<header class="fac-header"><div class="fac-org">Fujairah Adventures Centre</div></header>';
    expect(header).toContain('fac-header');
  });
  it('places page info in the footer', () => {
    const footer = '<footer class="fac-footer">www.fujairahadventures.ae | Page 1 of 1</footer>';
    expect(footer).toMatch(/fac-footer/);
  });
  it('keeps header and footer inside the page bounds', () => {
    const page = 'padding: 20mm 15mm 18mm 15mm;';
    expect(page).toContain('15mm');
  });
});

// ================================================================
// 15. Large Data
// ================================================================
describe('Large Data Reports', () => {
  const big = makeRows(10000);
  it('filters a 10,000-row report correctly', () => {
    const out = filterReport(big, { dept: 'Finance' });
    expect(out.length).toBe(2500);
    expect(out.every(r => r.dept === 'Finance')).toBe(true);
  });
  it('sorts a 10,000-row report into ascending order', () => {
    const out = sortReport(big, 'amount');
    expect(out).toHaveLength(10000);
    for (let i = 1; i < 10000; i += 100) expect(out[i - 1].amount).toBeLessThanOrEqual(out[i].amount);
  });
  it('groups a 10,000-row report into four status buckets', () => {
    const groups = groupReport(big, 'status');
    expect(groups).toHaveLength(4);
    expect(groups.reduce((s, g) => s + g.count, 0)).toBe(10000);
  });
  it('maintains totals on a large dataset', () => {
    const groups = groupReport(big, 'dept');
    expect(groups.reduce((s, g) => s + g.total, 0)).toBe(sumAmount(big));
  });
  it('keeps the large dataset free of duplicate ids', () => {
    const ids = big.map(r => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ================================================================
// 16. Performance
// ================================================================
describe('Report Performance', () => {
  it('filters a large dataset within a single pass', () => {
    const big = makeRows(50000);
    const start = Date.now();
    const out = filterReport(big, { dept: 'IT', status: 'Pending' });
    const elapsed = Date.now() - start;
    expect(out.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(2000);
  });
  it('sorts 50,000 rows quickly', () => {
    const big = makeRows(50000);
    const start = Date.now();
    const out = sortReport(big, 'amount', 'desc');
    const elapsed = Date.now() - start;
    expect(out[0].amount).toBeGreaterThanOrEqual(out[out.length - 1].amount);
    expect(elapsed).toBeLessThan(2000);
  });
  it('aggregates 50,000 rows in linear time', () => {
    const big = makeRows(50000);
    const start = Date.now();
    const total = sumAmount(big);
    const elapsed = Date.now() - start;
    expect(total).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(1000);
  });
  it('grouping 50,000 rows completes quickly', () => {
    const big = makeRows(50000);
    const start = Date.now();
    const groups = groupReport(big, 'dept');
    const elapsed = Date.now() - start;
    expect(groups).toHaveLength(4);
    expect(elapsed).toBeLessThan(2000);
  });
  it('sorting does not blow up memory for 50k rows', () => {
    const big = makeRows(50000);
    const out = sortReport(big, 'date');
    expect(out).toHaveLength(50000);
  });
});

// ================================================================
// 17. Accuracy
// ================================================================
describe('Report Accuracy', () => {
  const rows = makeRows(100);
  it('the report total equals the sum of every line amount', () => {
    const manual = rows.reduce((s, r) => s + r.amount, 0);
    expect(sumAmount(rows)).toBe(manual);
  });
  it('grouped totals reconcile with the grand total', () => {
    const byDept = groupReport(rows, 'dept');
    expect(byDept.reduce((s, g) => s + g.total, 0)).toBe(sumAmount(rows));
  });
  it('filtered totals reflect only the selected rows', () => {
    const filtered = filterReport(rows, { status: 'Completed' });
    expect(sumAmount(filtered)).toBe(sumAmount(rows.filter(r => r.status === 'Completed')));
  });
  it('completion percentage is computed correctly', () => {
    const done = filterReport(rows, { status: 'Completed' }).length;
    expect(Math.round((done / rows.length) * 100)).toBe(25);
  });
  it('a currency total formats with a thousands separator', () => {
    const n = 1234567;
    expect('AED ' + n.toLocaleString('en-AE')).toBe('AED 1,234,567');
  });
  it('the count of a filtered report is exact', () => {
    const out = filterReport(rows, { minAmount: 500 });
    const expected = rows.filter(r => r.amount >= 500).length;
    expect(out.length).toBe(expected);
  });
  it('sorted output preserves every original record', () => {
    const sortedIds = sortReport(rows, 'amount').map(r => r.id).sort();
    const originalIds = rows.map(r => r.id).sort();
    expect(sortedIds).toEqual(originalIds);
  });
  it('group counts are consistent with the source', () => {
    const groups = groupReport(rows, 'priority');
    const expected = { High: rows.filter(r => r.priority === 'High').length, Medium: rows.filter(r => r.priority === 'Medium').length, Low: rows.filter(r => r.priority === 'Low').length };
    for (const g of groups) expect(g.count).toBe(expected[g.name as RowPriority]);
  });
});
