import { dubaiDate } from '@/lib/department-kpis';

export type ReportCell = string | number | boolean | null;
export type ReportMeta = { label: string; value: string };
export type ReportTable = {
  title: string;
  headers: string[];
  rows: ReportCell[][];
  /** Optional professional-report sections. */
  subtitle?: string;
  meta?: ReportMeta[];
  summary?: ReportMeta[];
  totals?: ReportCell[];
  notes?: string[];
  signatures?: string[];
  orientation?: 'portrait' | 'landscape';
  columnWidths?: number[];
  aligns?: ('left' | 'center' | 'right')[];
  generatedBy?: string;
};

function filenameFor(title: string) {
  return 'fac-report-' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '') + '-' + dubaiDate();
}

/** The one place a table on screen becomes a downloadable file, so every
    register exports in the same two formats with the same naming. */
export async function downloadReportTable(report: ReportTable, format: 'xlsx' | 'pdf', section = 'Finance'): Promise<void> {
  const filename = filenameFor(report.title);
  if (format === 'xlsx') {
    const XLSX = await import('xlsx');
    const matrix: ReportCell[][] = [];
    if (report.meta?.length) matrix.push(...report.meta.map(item => [item.label, item.value]));
    if (report.summary?.length) matrix.push(...report.summary.map(item => [item.label, item.value]));
    matrix.push(report.headers, ...report.rows);
    if (report.totals?.length) matrix.push(report.totals);
    const sheet = XLSX.utils.aoa_to_sheet(matrix);
    sheet['!cols'] = report.headers.map((header, i) => ({
      wch: Math.min(50, Math.max(header.length, ...report.rows.slice(0, 100).map(row => String(row[i] ?? '').length)) + 2),
    }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Report');
    XLSX.writeFile(workbook, filename + '.xlsx');
    return;
  }
  const { exportToPdf } = await import('@/lib/pdf-export');
  await exportToPdf({
    title: report.title,
    subtitle: report.subtitle ?? `Fujairah Adventures Centre · ${section} · ` + dubaiDate(),
    columns: report.headers.map((header, index) => ({
      header,
      key: String(index),
      width: report.columnWidths?.[index],
      align: report.aligns?.[index],
    })),
    rows: report.rows.map(row => Object.fromEntries(row.map((cell, index) => [String(index), cell]))),
    totals: report.totals ? Object.fromEntries(report.totals.map((cell, index) => [String(index), cell])) : undefined,
    meta: report.meta,
    summary: report.summary,
    notes: report.notes,
    signatures: report.signatures,
    orientation: report.orientation ?? 'landscape',
    generatedBy: report.generatedBy,
    section,
    filename: filename + '.pdf',
    multilingual: true,
    timeZone: 'Asia/Dubai',
  });
}
