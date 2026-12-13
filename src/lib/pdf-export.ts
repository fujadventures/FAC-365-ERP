import { jsPDF } from 'jspdf';

export interface PdfColumn { header: string; key: string; width?: number; align?: 'left' | 'center' | 'right' }
export interface PdfMeta { label: string; value: string }

const COLORS = {
  ocean: [0, 81, 114] as [number, number, number],
  oceanLight: [228, 238, 243] as [number, number, number],
  sand: [244, 243, 238] as [number, number, number],
  sandDark: [231, 228, 218] as [number, number, number],
  text: [19, 38, 45] as [number, number, number],
  muted: [108, 123, 128] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

/**
 * Professional FAC report: brand band, metadata, summary strip, detailed
 * table with repeated headers and totals, notes, signature blocks and a
 * confidential footer with page numbering.
 */
export async function exportToPdf(options: {
  title: string;
  subtitle?: string;
  columns: PdfColumn[];
  rows: Record<string, unknown>[];
  totals?: Record<string, unknown>;
  meta?: PdfMeta[];
  summary?: PdfMeta[];
  notes?: string[];
  signatures?: string[];
  orientation?: 'portrait' | 'landscape';
  generatedBy?: string;
  section?: string;
  language?: 'en' | 'ar';
  filename?: string;
  multilingual?: boolean;
  timeZone?: string;
}) {
  const { title, subtitle, columns, rows, totals, meta, summary, notes, signatures } = options;
  const arabic = options.language === 'ar';
  const dashboardTitle = arabic ? 'ملخص التقرير' : 'Report Dashboard';
  const recordLabel = arabic ? 'السجلات المصدرة' : 'Exported records';
  const cards = [
    { label: recordLabel, value: rows.length.toLocaleString('en-AE') },
    ...(summary ?? []),
  ];
  const statusColumn = columns.find(column => /^(status|الحالة)$/i.test(column.header.trim()));
  const statusCounts = new Map<string, { label: string; count: number }>();
  if (statusColumn) {
    for (const row of rows) {
      const status = String(row[statusColumn.key] ?? '').trim();
      if (!status) continue;
      const key = status.toLowerCase();
      const existing = statusCounts.get(key);
      if (existing) existing.count++;
      else statusCounts.set(key, { label: status, count: 1 });
    }
  }
  const statuses = [...statusCounts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const statusBreakdown = statuses.slice(0, 4);
  if (statuses.length > 4) {
    statusBreakdown.push({
      label: arabic ? 'حالات أخرى' : 'Other statuses',
      count: statuses.slice(4).reduce((total, status) => total + status.count, 0),
    });
  }

  const doc = new jsPDF({ orientation: options.orientation ?? 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  const generated = new Date().toLocaleString(undefined, { timeZone: options.timeZone });

  /* ── Multilingual text writer (canvas fallback for non-Latin values) ── */
  const canvas = options.multilingual && typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const context = canvas?.getContext('2d');
  const unicode = (value: string) => !!context && /[^\u0000-\u00ff]/.test(value);
  const split = (value: string, width: number): string[] => {
    if (!unicode(value) || !context) return doc.splitTextToSize(value, width);
    context.font = '18px Arial, sans-serif';
    const lines: string[] = [];
    for (const paragraph of value.split('\n')) {
      let line = '';
      for (const char of paragraph) {
        if (line && context.measureText(line + char).width > width * 2) { lines.push(line); line = ''; }
        line += char;
      }
      lines.push(line);
    }
    return lines;
  };
  const write = (line: string, x: number, yPos: number, width: number, align: 'left' | 'center' | 'right', color = COLORS.text) => {
    if (unicode(line) && canvas && context) {
      canvas.width = Math.ceil(width * 2);
      canvas.height = 24;
      context.font = '18px Arial, sans-serif';
      context.textBaseline = 'alphabetic';
      context.textAlign = align;
      context.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
      context.fillText(line, align === 'right' ? canvas.width : align === 'center' ? canvas.width / 2 : 0, 19, canvas.width);
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', x, yPos - 9.5, width, 12);
      return;
    }
    doc.setTextColor(color[0], color[1], color[2]);
    const origin = align === 'right' ? x + width : align === 'center' ? x + width / 2 : x;
    doc.text(line, origin, yPos, { align });
  };

  /* ── Brand band ────────────────────────────────────────────────────── */
  const drawBand = (compact = false) => {
    const height = compact ? 30 : 46;
    doc.setFillColor(COLORS.ocean[0], COLORS.ocean[1], COLORS.ocean[2]);
    doc.rect(0, 0, pageWidth, height, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(compact ? 11 : 14);
    doc.text('Fujairah Adventures Centre', margin, compact ? 19 : 24);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compact ? 7 : 8);
    doc.setTextColor(216, 232, 238);
    doc.text(compact ? title : 'Enterprise Resource Planning · ' + (options.section || 'Finance'), margin, compact ? 26 : 38);
    if (!compact) {
      doc.setTextColor(216, 232, 238);
      doc.text(`Generated ${generated}`, pageWidth - margin, 24, { align: 'right' });
      doc.text(options.generatedBy ? `Prepared by ${options.generatedBy}` : 'Confidential', pageWidth - margin, 38, { align: 'right' });
    }
    return height;
  };

  /* ── First page title + metadata + summary ─────────────────────────── */
  y = drawBand() + 20;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(COLORS.text[0], COLORS.text[1], COLORS.text[2]);
  write(title, margin, y, contentWidth, 'left');
  y += 16;
  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
    doc.text(subtitle, margin, y);
    y += 14;
  }
  doc.setDrawColor(COLORS.sandDark[0], COLORS.sandDark[1], COLORS.sandDark[2]);
  doc.setLineWidth(0.8);
  doc.line(margin, y, pageWidth - margin, y);
  y += 16;

  if (meta?.length) {
    const pairsPerRow = 3;
    const colWidth = contentWidth / pairsPerRow;
    meta.forEach((item, index) => {
      const col = index % pairsPerRow;
      if (col === 0 && index > 0) y += 20;
      const x = margin + col * colWidth;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
      doc.text(item.label.toUpperCase(), x, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(COLORS.text[0], COLORS.text[1], COLORS.text[2]);
      doc.text(doc.splitTextToSize(item.value || '—', colWidth - 10), x, y + 10);
    });
    y += 22;
  }

  const ensureDashboardSpace = (height: number) => {
    if (y + height <= pageHeight - 44) return;
    doc.addPage();
    y = drawBand(true) + 18;
  };

  ensureDashboardSpace(64);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  write(dashboardTitle, margin, y, contentWidth, 'left', COLORS.ocean);
  y += 10;

  const gap = 8;
  for (let offset = 0; offset < cards.length; offset += 4) {
    const group = cards.slice(offset, offset + 4);
    const boxWidth = (contentWidth - gap * (group.length - 1)) / group.length;
    ensureDashboardSpace(48);
    group.forEach((item, index) => {
      const x = margin + index * (boxWidth + gap);
      const textWidth = boxWidth - 16;
      doc.setFillColor(...COLORS.sand);
      doc.setDrawColor(...COLORS.sandDark);
      doc.roundedRect(x, y, boxWidth, 38, 4, 4, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      write(split(item.label, textWidth)[0], x + 8, y + 13, textWidth, 'left', COLORS.muted);
      doc.setFontSize(11);
      const valueLines = split(item.value || '—', textWidth).slice(0, 2);
      valueLines.forEach((line, i) => write(line, x + 8, y + 25 + i * 10, textWidth, 'left'));
    });
    y += 46;
  }

  if (statusBreakdown.length > 1) {
    const maxCount = Math.max(...statusBreakdown.map(status => status.count));
    const labelWidth = Math.min(160, contentWidth * 0.33);
    const barWidth = contentWidth - labelWidth - 55;
    ensureDashboardSpace(29 + statusBreakdown.length * 15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    write(arabic ? 'السجلات حسب الحالة' : 'Records by status', margin, y + 8, contentWidth, 'left', COLORS.ocean);
    y += 17;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    for (const { label, count } of statusBreakdown) {
      const labelText = split(label, labelWidth - 8)[0];
      write(labelText, margin, y + 8, labelWidth - 8, 'left');
      doc.setFillColor(...COLORS.oceanLight);
      doc.rect(margin + labelWidth, y + 1, barWidth, 8, 'F');
      doc.setFillColor(...COLORS.ocean);
      doc.rect(margin + labelWidth, y + 1, barWidth * count / maxCount, 8, 'F');
      write(count.toLocaleString('en-AE'), pageWidth - margin - 46, y + 8, 46, 'right');
      y += 15;
    }
    y += 8;
  }

  /* ── Table geometry ────────────────────────────────────────────────── */
  const widths = columns.map(c => c.width || 10);
  const sumW = widths.reduce((a, b) => a + b, 0) || 1;
  const scaledWidths = widths.map(w => (w / sumW) * contentWidth);
  const headerHeight = 18;
  const lineHeight = 10;
  const cellPad = 4;

  const drawTableHeader = () => {
    doc.setFillColor(COLORS.ocean[0], COLORS.ocean[1], COLORS.ocean[2]);
    doc.rect(margin, y, contentWidth, headerHeight, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(255, 255, 255);
    let x = margin;
    columns.forEach((column, index) => {
      const w = scaledWidths[index];
      const align = column.align || 'left';
      write(column.header.toUpperCase(), x + cellPad, y + 12, w - 2 * cellPad, align, COLORS.white);
      x += w;
    });
    y += headerHeight;
  };

  const ensure = (space: number) => {
    if (y + space <= pageHeight - 44) return;
    doc.addPage();
    drawBand(true);
    y = 44;
    drawTableHeader();
  };

  ensureDashboardSpace(headerHeight + 24);
  drawTableHeader();

  rows.forEach((row, index) => {
    const cells = columns.map((column, i) => {
      const raw = String(row[column.key] ?? '');
      return raw ? split(raw, scaledWidths[i] - cellPad * 2) : [''];
    });
    const maxLines = Math.max(1, ...cells.map(lines => lines.length));
    const rowHeight = Math.max(16, maxLines * lineHeight + 5);
    ensure(rowHeight);
    if (index % 2 === 1) {
      doc.setFillColor(248, 247, 242);
      doc.rect(margin, y, contentWidth, rowHeight, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    let x = margin;
    columns.forEach((column, i) => {
      const align = column.align || 'left';
      cells[i].forEach((line, lineIndex) =>
        write(line, x + cellPad, y + 12 + lineIndex * lineHeight, scaledWidths[i] - cellPad * 2, align)
      );
      x += scaledWidths[i];
    });
    y += rowHeight;
    doc.setDrawColor(COLORS.sandDark[0], COLORS.sandDark[1], COLORS.sandDark[2]);
    doc.setLineWidth(0.4);
    doc.line(margin, y, pageWidth - margin, y);
  });

  if (!rows.length) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
    doc.text('No records for the selected period.', margin + cellPad, y + 14);
    y += 24;
  }

  /* ── Totals row ────────────────────────────────────────────────────── */
  if (totals) {
    ensure(24);
    doc.setFillColor(COLORS.oceanLight[0], COLORS.oceanLight[1], COLORS.oceanLight[2]);
    doc.rect(margin, y, contentWidth, 22, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    let x = margin;
    columns.forEach((column, i) => {
      const value = String(totals[column.key] ?? '');
      const align = column.align || 'left';
      if (value) write(value, x + cellPad, y + 14, scaledWidths[i] - cellPad * 2, align);
      x += scaledWidths[i];
    });
    y += 26;
  }

  /* ── Notes ─────────────────────────────────────────────────────────── */
  if (notes?.length) {
    ensure(30);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
    doc.text('NOTES', margin, y);
    y += 11;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
    for (const note of notes) {
      const lines = doc.splitTextToSize('• ' + note, contentWidth);
      ensure(lines.length * 10 + 4);
      doc.text(lines, margin, y);
      y += lines.length * 10 + 2;
    }
    y += 6;
  }

  /* ── Signature blocks ──────────────────────────────────────────────── */
  if (signatures?.length) {
    const boxHeight = 34;
    ensure(boxHeight + 14);
    const gap = 14;
    const boxWidth = (contentWidth - gap * (signatures.length - 1)) / signatures.length;
    signatures.forEach((label, index) => {
      const x = margin + index * (boxWidth + gap);
      doc.setDrawColor(COLORS.sandDark[0], COLORS.sandDark[1], COLORS.sandDark[2]);
      doc.setLineWidth(0.6);
      doc.line(x, y + 22, x + boxWidth, y + 22);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
      doc.text(label, x, y + 32);
    });
    y += boxHeight;
  }

  /* ── Footer on every page ──────────────────────────────────────────── */
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(COLORS.sandDark[0], COLORS.sandDark[1], COLORS.sandDark[2]);
    doc.setLineWidth(0.5);
    doc.line(margin, pageHeight - 30, pageWidth - margin, pageHeight - 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
    doc.text('Confidential — Fujairah Adventures Centre · Enterprise ERP', margin, pageHeight - 18);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageHeight - 18, { align: 'right' });
    if (i === 1) {
      doc.text(`Source: ${options.section || 'Finance'}`, pageWidth / 2, pageHeight - 18, { align: 'center' });
    }
  }

  doc.save(options.filename || `${title.replace(/\s+/g, '-').toLowerCase()}.pdf`);
}
