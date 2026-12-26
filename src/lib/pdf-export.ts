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

/* ── Almarai embedded (16 Dec 2026): real, selectable Arabic and English text ── */
let fontCache: Promise<{ regular: string; bold: string } | null> | null = null;
const toBase64 = (buffer: ArrayBuffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};
export function loadFonts(): Promise<{ regular: string; bold: string } | null> {
  if (fontCache) return fontCache;
  fontCache = (async () => {
    try {
      const [r, b] = await Promise.all(['/fonts/pdf/almarai-400.ttf', '/fonts/pdf/almarai-700.ttf'].map(async url => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(url);
        return toBase64(await res.arrayBuffer());
      }));
      return { regular: r, bold: b };
    } catch { fontCache = null; return null; }
  })();
  return fontCache;
}
let logoCache: Promise<string | null> | null = null;
export function loadLogo(): Promise<string | null> {
  if (logoCache) return logoCache;
  logoCache = (async () => {
    try {
      const res = await fetch('/brand/fac-logo-light.png');
      if (!res.ok) return null;
      return 'data:image/png;base64,' + toBase64(await res.arrayBuffer());
    } catch { return null; }
  })();
  return logoCache;
}

const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
const LTR_RUN = /[A-Za-z0-9À-ɏ](?:[A-Za-z0-9À-ɏ.,:\/\-_%@#&+()'’ ]*[A-Za-z0-9À-ɏ%)])?/g;
/** Split a line into visual runs: Latin/digit runs stay left-to-right, the rest is Arabic. */
export function bidiRuns(line: string): { text: string; rtl: boolean }[] {
  if (!ARABIC.test(line)) return [{ text: line, rtl: false }];
  const runs: { text: string; rtl: boolean }[] = [];
  let last = 0;
  for (const m of line.matchAll(LTR_RUN)) {
    const start = m.index ?? 0;
    if (start > last) runs.push({ text: line.slice(last, start), rtl: true });
    runs.push({ text: m[0], rtl: false });
    last = start + m[0].length;
  }
  if (last < line.length) runs.push({ text: line.slice(last), rtl: true });
  return runs.filter(r => r.text.length);
}
/**
 * An Arabic run in three parts, in reading order. jsPDF puts the spaces and dots
 * at the ends of a run on the wrong side, so they are drawn on their own.
 */
export function rtlParts(text: string): string[] {
  const m = /^([\s·•—–\-:،,.|/]*)([\s\S]*?)([\s·•—–\-:،,.|/]*)$/.exec(text)!;
  return [[...m[1]].reverse().join(''), m[2], [...m[3]].reverse().join('')].filter(Boolean);
}
/** A line whose first strong letter is Arabic reads right to left. */
export const startsRtl = (line: string) => {
  const m = /[A-Za-zÀ-ɏ]|[؀-ۿﭐ-﷿ﹰ-﻿]/.exec(line);
  return !!m && ARABIC.test(m[0]);
};
/** Short reference printed on every report, e.g. FAC-RPT-20261216-1542-7Q3K. */
export function reportReference(now = new Date()) {
  const d = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const v = (t: string) => d.find(p => p.type === t)?.value ?? '';
  return `FAC-RPT-${v('year')}${v('month')}${v('day')}-${v('hour')}${v('minute')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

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
  /** More tables after the first one, each under its own heading. */
  sections?: { title: string; subtitle?: string; columns: PdfColumn[]; rows: Record<string, unknown>[] }[];
  /** Heading of the first table; with it, the "Exported records" card is left out. */
  tableTitle?: string;
  orientation?: 'portrait' | 'landscape';
  generatedBy?: string;
  section?: string;
  language?: 'en' | 'ar';
  filename?: string;
  multilingual?: boolean;
  timeZone?: string;
  /** Printed in the band and footer. Defaults to Internal. */
  classification?: string;
}) {
  const { title, subtitle, rows, totals, meta, summary, notes, signatures } = options;
  const arabic = options.language === 'ar';
  /* Arabic reports read right to left: first column on the right, text right-aligned. */
  const ordered = (list: PdfColumn[]) => arabic ? [...list].reverse().map(c => ({ ...c, align: c.align === 'left' || !c.align ? 'right' as const : c.align })) : list;
  let columns = ordered(options.columns);
  const dashboardTitle = arabic ? 'ملخص التقرير' : 'Summary';
  const recordLabel = arabic ? 'السجلات المصدرة' : 'Exported records';
  const cards = [
    ...(options.tableTitle ? [] : [{ label: recordLabel, value: rows.length.toLocaleString('en-AE') }]),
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

  const generated = new Date().toLocaleString('en-GB', { timeZone: options.timeZone ?? 'Asia/Dubai', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const reference = reportReference();
  const classification = options.classification ?? (arabic ? 'للاستخدام الداخلي' : 'Internal');
  const fonts = await loadFonts();
  const logo = await loadLogo();
  if (fonts) {
    doc.addFileToVFS('Almarai-Regular.ttf', fonts.regular);
    doc.addFont('Almarai-Regular.ttf', 'Almarai', 'normal');
    doc.addFileToVFS('Almarai-Bold.ttf', fonts.bold);
    doc.addFont('Almarai-Bold.ttf', 'Almarai', 'bold');
  }
  /** Brand font when embedded; Helvetica otherwise (then Arabic falls back to images). */
  const font = (style: 'normal' | 'bold' | 'italic') => {
    if (fonts) doc.setFont('Almarai', style === 'bold' ? 'bold' : 'normal');
    else doc.setFont('helvetica', style);
  };

  /* ── Multilingual text writer (canvas fallback for non-Latin values) ── */
  const canvas = (options.multilingual || arabic) && typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const context = canvas?.getContext('2d');
  const unicode = (value: string) => !fonts && !!context && /[^\u0000-\u00ff]/.test(value);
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
  const write = (line: string, x: number, yPos: number, width: number, align: 'left' | 'center' | 'right', color: [number, number, number] = COLORS.text) => {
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
    if (!fonts || !ARABIC.test(line)) { doc.text(line, origin, yPos, { align }); return; }
    /* Arabic text in a left-aligned cell reads from the right edge of that cell. */
    if (align === 'left' && startsRtl(line)) align = 'right';
    /* Mixed Arabic / Latin: place each run in reading order ourselves; jsPDF shapes each Arabic run. */
    const drawRun = (r: { text: string; rtl: boolean }, at: number, wide: number) => {
      if (!r.rtl) { doc.text(r.text, at, yPos); return; }
      let edge = at + wide;
      for (const part of rtlParts(r.text)) { edge -= doc.getTextWidth(part); if (part.trim()) doc.text(part, edge, yPos); }
    };
    const runs = bidiRuns(line);
    const widthsOf = runs.map(r => doc.getTextWidth(r.text));
    const total = widthsOf.reduce((a, b) => a + b, 0);
    const left = align === 'right' ? x + width - total : align === 'center' ? x + (width - total) / 2 : x;
    if (startsRtl(line)) {
      let cursor = left + total;
      runs.forEach((r, i) => { cursor -= widthsOf[i]; drawRun(r, cursor, widthsOf[i]); });
    } else {
      let cursor = left;
      runs.forEach((r, i) => { drawRun(r, cursor, widthsOf[i]); cursor += widthsOf[i]; });
    }
  };

  /* ── Brand band ────────────────────────────────────────────────────── */
  const drawBand = (compact = false) => {
    const height = compact ? 30 : 52;
    doc.setFillColor(COLORS.ocean[0], COLORS.ocean[1], COLORS.ocean[2]);
    doc.rect(0, 0, pageWidth, height, 'F');
    let textX = margin;
    if (logo && !compact) { try { doc.addImage(logo, 'PNG', margin, 7, 87, 38); textX = margin + 100; } catch { /* logo optional */ } }
    // On an upright page the name must stop before the reference on the other side.
    const nameWidth = Math.min(300, pageWidth - margin - 180 - textX);
    font('bold');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(compact ? 11 : 13);
    write(arabic ? 'مركز الفجيرة للمغامرات' : 'Fujairah Adventures Centre', textX, compact ? 14 : 25, nameWidth, 'left', COLORS.white);
    font('normal');
    doc.setFontSize(compact ? 7 : 8);
    write(compact ? title : (arabic ? 'نظام تخطيط الموارد · ' : 'Enterprise Resource Planning · ') + (options.section || 'Finance'), textX, compact ? 24 : 39, compact ? 320 : nameWidth, 'left', [216, 232, 238]);
    if (!compact) {
      write((arabic ? 'المرجع ' : 'Reference ') + reference, pageWidth - margin - 260, 18, 260, 'right', [216, 232, 238]);
      write((arabic ? 'تاريخ الإنشاء ' : 'Generated ') + generated, pageWidth - margin - 260, 30, 260, 'right', [216, 232, 238]);
      write(options.generatedBy ? (arabic ? 'أعدّه ' : 'Prepared by ') + options.generatedBy : classification, pageWidth - margin - 260, 42, 260, 'right', [216, 232, 238]);
    }
    return height;
  };

  /* ── First page title + metadata + summary ─────────────────────────── */
  y = drawBand() + 20;
  font('bold');
  doc.setFontSize(16);
  doc.setTextColor(COLORS.text[0], COLORS.text[1], COLORS.text[2]);
  write(title, margin, y, contentWidth, arabic ? 'right' : 'left');
  y += 16;
  if (subtitle) {
    font('normal');
    doc.setFontSize(9);
    write(subtitle, margin, y, contentWidth, arabic ? 'right' : 'left', COLORS.muted);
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
      if (col === 0 && index > 0) y += 24;
      const x = margin + col * colWidth;
      font('bold');
      doc.setFontSize(6.8);
      write(item.label, x, y, colWidth - 10, 'left', COLORS.muted);
      font('normal');
      doc.setFontSize(9);
      write(split(item.value || '—', colWidth - 10)[0], x, y + 10, colWidth - 10, 'left');
    });
    y += 32;
  }

  const ensureDashboardSpace = (height: number) => {
    if (y + height <= pageHeight - 44) return;
    doc.addPage();
    y = drawBand(true) + 18;
  };

  ensureDashboardSpace(64);
  font('bold');
  doc.setFontSize(12);
  write(dashboardTitle, margin, y, contentWidth, 'left', COLORS.ocean);
  y += 10;

  const gap = 8;
  for (let offset = 0; offset < cards.length; offset += 4) {
    const group = cards.slice(offset, offset + 4);
    const boxWidth = (contentWidth - gap * (group.length - 1)) / group.length;
    ensureDashboardSpace(48);
    group.forEach((item, index) => {
      const x = margin + (arabic ? group.length - 1 - index : index) * (boxWidth + gap);
      const textWidth = boxWidth - 16;
      doc.setFillColor(...COLORS.sand);
      doc.setDrawColor(...COLORS.sandDark);
      doc.roundedRect(x, y, boxWidth, 38, 4, 4, 'FD');
      font('bold');
      doc.setFontSize(7);
      write(split(item.label, textWidth)[0], x + 8, y + 13, textWidth, 'left', COLORS.muted);
      doc.setFontSize(11);
      const valueLines = split(item.value || '—', textWidth).slice(0, 2);
      valueLines.forEach((line, i) => write(line, x + 8, y + 25 + i * 10, textWidth, arabic ? 'right' : 'left'));
    });
    y += 46;
  }

  if (statusBreakdown.length > 1) {
    const maxCount = Math.max(...statusBreakdown.map(status => status.count));
    const labelWidth = Math.min(160, contentWidth * 0.33);
    const barWidth = contentWidth - labelWidth - 55;
    ensureDashboardSpace(29 + statusBreakdown.length * 15);
    font('bold');
    doc.setFontSize(9);
    write(arabic ? 'السجلات حسب الحالة' : 'Records by status', margin, y + 8, contentWidth, 'left', COLORS.ocean);
    y += 17;
    font('normal');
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
  const scale = (list: PdfColumn[]) => { const sum = list.reduce((a, c) => a + (c.width || 10), 0) || 1; return list.map(c => ((c.width || 10) / sum) * contentWidth); };
  let scaledWidths = scale(columns);
  const headerHeight = 18;
  const lineHeight = 10;
  const cellPad = 4;

  const drawTableHeader = () => {
    doc.setFillColor(COLORS.ocean[0], COLORS.ocean[1], COLORS.ocean[2]);
    doc.rect(margin, y, contentWidth, headerHeight, 'F');
    font('bold');
    doc.setFontSize(7.6);
    doc.setTextColor(255, 255, 255);
    let x = margin;
    columns.forEach((column, index) => {
      const w = scaledWidths[index];
      const align = column.align || 'left';
      write(column.header, x + cellPad, y + 12, w - 2 * cellPad, align, COLORS.white);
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

  const heading = (name: string, sub?: string) => {
    ensureDashboardSpace(headerHeight + 60);
    y += 8;
    font('bold');
    doc.setFontSize(12);
    write(name, margin, y, contentWidth, arabic ? 'right' : 'left', COLORS.ocean);
    y += 5;
    if (sub) {
      font('normal');
      doc.setFontSize(8);
      write(split(sub, contentWidth)[0], margin, y + 7, contentWidth, arabic ? 'right' : 'left', COLORS.muted);
      y += 11;
    }
    y += 5;
  };
  if (options.tableTitle) heading(options.tableTitle); else ensureDashboardSpace(headerHeight + 24);
  drawTableHeader();

  const drawRow = (row: Record<string, unknown>, index: number) => {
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
    font('normal');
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
  };
  rows.forEach(drawRow);

  if (!rows.length) {
    font('italic');
    doc.setFontSize(8.5);
    doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
    write(arabic ? 'لا توجد سجلات للفترة المحددة.' : 'No records for the selected filters.', margin + cellPad, y + 14, contentWidth, arabic ? 'right' : 'left', COLORS.muted);
    y += 24;
  }

  /* ── Totals row ────────────────────────────────────────────────────── */
  if (totals) {
    ensure(24);
    doc.setFillColor(COLORS.oceanLight[0], COLORS.oceanLight[1], COLORS.oceanLight[2]);
    doc.rect(margin, y, contentWidth, 22, 'F');
    font('bold');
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

  for (const part of options.sections ?? []) {
    columns = ordered(part.columns);
    scaledWidths = scale(columns);
    y += 12;
    heading(part.title, part.subtitle);
    drawTableHeader();
    part.rows.forEach(drawRow);
  }
  if (options.sections?.length) y += 16;
  const room = options.sections?.length ? ensureDashboardSpace : ensure;

  /* ── Notes ─────────────────────────────────────────────────────────── */
  if (notes?.length) {
    room(30);
    font('bold');
    doc.setFontSize(7.4);
    doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
    write(arabic ? 'ملاحظات' : 'Notes', margin, y, contentWidth, arabic ? 'right' : 'left', COLORS.muted);
    y += 11;
    font('normal');
    doc.setFontSize(8);
    doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
    for (const note of notes) {
      const lines = split('• ' + note, contentWidth) as string[];
      room(lines.length * 10 + 4);
      lines.forEach((line, i) => write(line, margin, y + i * 10, contentWidth, arabic ? 'right' : 'left', COLORS.muted));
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
      font('normal');
      doc.setFontSize(7.4);
      doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
      write(label, x, y + 32, boxWidth, 'left', COLORS.muted);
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
    font('normal');
    doc.setFontSize(7);
    doc.setTextColor(COLORS.muted[0], COLORS.muted[1], COLORS.muted[2]);
    write(`${classification} — ${arabic ? 'مركز الفجيرة للمغامرات' : 'Fujairah Adventures Centre'} · ${reference}`, margin, pageHeight - 18, contentWidth / 2, 'left', COLORS.muted);
    write(arabic ? `صفحة ${i} من ${pageCount}` : `Page ${i} of ${pageCount}`, pageWidth - margin - 120, pageHeight - 18, 120, 'right', COLORS.muted);
    // An upright page has no room for the source here; its header names it already.
    if (pageWidth > pageHeight) write((arabic ? 'المصدر: ' : 'Source: ') + (options.section || 'Finance'), pageWidth / 2 - 100, pageHeight - 18, 200, 'center', COLORS.muted);
  }

  doc.save(options.filename || `${title.replace(/\s+/g, '-').toLowerCase()}.pdf`);
}
