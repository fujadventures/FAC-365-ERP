import { jsPDF } from 'jspdf';

export interface PdfColumn { header: string; key: string; width?: number; align?: 'left' | 'center' | 'right' }

export function exportToPdf(options: {
  title: string;
  subtitle?: string;
  columns: PdfColumn[];
  rows: Record<string, unknown>[];
  filename?: string;
}) {
  const { title, subtitle, columns, rows, filename } = options;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 40;
  let y = 40;

  doc.setFontSize(16);
  doc.setTextColor(19, 38, 45);
  doc.text(title, margin, y);
  y += 16;
  if (subtitle) {
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(subtitle, margin, y);
    y += 14;
  }
  y += 6;

  // Column widths
  const totalWidth = pageWidth - margin * 2;
  const widths = columns.map(c => c.width || Math.floor(totalWidth / columns.length));
  const sumW = widths.reduce((a, b) => a + b, 0);
  const scale = totalWidth / sumW;
  const scaledWidths = widths.map(w => w * scale);

  const drawHeader = () => {
    doc.setFillColor(0, 81, 114);
    doc.rect(margin, y, totalWidth, 20, 'F');
    doc.setFontSize(9);
    doc.setTextColor(255);
    doc.setFont('helvetica', 'bold');
    let x = margin;
    columns.forEach((c, i) => {
      const w = scaledWidths[i];
      if (c.align === 'right') doc.text(c.header, x + w - 4, y + 13, { align: 'right' });
      else if (c.align === 'center') doc.text(c.header, x + w / 2, y + 13, { align: 'center' });
      else doc.text(c.header, x + 4, y + 13);
      x += w;
    });
    y += 20;
  };

  const drawRow = (row: Record<string, unknown>, isAlt: boolean) => {
    if (isAlt) {
      doc.setFillColor(244, 243, 238);
      doc.rect(margin, y, totalWidth, 16, 'F');
    }
    doc.setFontSize(9);
    doc.setTextColor(19, 38, 45);
    doc.setFont('helvetica', 'normal');
    let x = margin;
    let maxLines = 1;
    const cellTexts = columns.map((c, i) => {
      const v = row[c.key];
      const text = v === null || v === undefined ? '' : String(v);
      const lines = doc.splitTextToSize(text, scaledWidths[i] - 8);
      if (lines.length > maxLines) maxLines = lines.length;
      return lines;
    });
    const rowHeight = Math.max(16, maxLines * 11 + 4);
    columns.forEach((c, i) => {
      const w = scaledWidths[i];
      const lines = cellTexts[i];
      let ty = y + 11;
      lines.forEach((line: string) => {
        if (c.align === 'right') doc.text(line, x + w - 4, ty, { align: 'right' });
        else if (c.align === 'center') doc.text(line, x + w / 2, ty, { align: 'center' });
        else doc.text(line, x + 4, ty);
        ty += 11;
      });
      x += w;
    });
    y += rowHeight;
    // bottom border
    doc.setDrawColor(231, 228, 218);
    doc.line(margin, y, margin + totalWidth, y);
  };

  drawHeader();
  rows.forEach((r, i) => {
    if (y + 20 > pageHeight - 40) {
      // footer
      doc.setFontSize(8);
      doc.setTextColor(120);
      doc.text(`Page ${doc.getNumberOfPages()}`, pageWidth - 80, pageHeight - 20);
      doc.addPage();
      y = 40;
      drawHeader();
    }
    drawRow(r, i % 2 === 1);
  });

  // Footer on all pages
  const pageCount = doc.getNumberOfPages();
  const footer = `Generated ${new Date().toLocaleString()} · Fujairah Adventures ERP`;
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(footer, margin, pageHeight - 20);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 80, pageHeight - 20);
  }

  doc.save(filename || `${title.replace(/\s+/g, '-').toLowerCase()}.pdf`);
}