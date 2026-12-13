/**
 * Pure invoice/receipt text parser. Shared by the browser extractor and the
 * server-side PDF route — no DOM, no OCR, no external service.
 */

export type ExtractionSource = 'pdf-text' | 'ocr' | 'pdf-ocr';

export interface ExtractedInvoice {
  supplierName: string;
  invoiceNumber: string;
  date: string;
  currency: string;
  subtotal: number | null;
  vatRate: number | null;
  vatAmount: number | null;
  total: number | null;
  trn: string;
  confidence: number;
  source: ExtractionSource;
  rawText: string;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

const cleanLine = (value: string) => value.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim();

export function parseMoney(value: string): number | null {
  let text = String(value || '').replace(/[^\d.,-]/g, '');
  if (!text) return null;
  if (text.includes(',') && text.includes('.')) {
    text = text.replace(/,/g, '');
  } else if (text.includes(',')) {
    const parts = text.split(',');
    // "1,050" is a thousands separator; "10,50" is a decimal comma.
    text = parts[parts.length - 1].length === 3 ? text.replace(/,/g, '') : text.replace(',', '.');
  }
  const amount = Number(text);
  return Number.isFinite(amount) ? amount : null;
}

function normalizeDate(year: number, month: number, day: number): string {
  if (!year || !month || !day) return '';
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (candidate.getUTCFullYear() !== year || candidate.getUTCMonth() !== month - 1 || candidate.getUTCDate() !== day) return '';
  return candidate.toISOString().slice(0, 10);
}

export function parseInvoiceDate(text: string): string {
  const value = String(text || '');
  let match = value.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (match) return normalizeDate(Number(match[1]), Number(match[2]), Number(match[3]));
  match = value.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (match) return normalizeDate(Number(match[3]), Number(match[2]), Number(match[1]));
  match = value.match(/(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{2,4})/);
  if (match) return normalizeDate(Number(match[3]), MONTHS[match[2].toLowerCase()] || 0, Number(match[1]));
  match = value.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{2,4})/);
  if (match) return normalizeDate(Number(match[3]), MONTHS[match[1].toLowerCase()] || 0, Number(match[2]));
  return '';
}

function monetaryTokens(line: string): number[] {
  const tokens: number[] = [];
  for (const match of line.matchAll(/(?:AED|DHS|\$|USD|OMR|SAR|EUR)?\s*(\d[\d,]*(?:\.\d{1,2})?)/gi)) {
    const raw = match[1];
    const after = line.slice((match.index || 0) + match[0].length).trimStart();
    if (after.startsWith('%')) continue; // rate, not an amount
    if (raw.replace(/[^\d]/g, '').length > 12) continue; // TRN, phone, long number
    const amount = parseMoney(raw);
    if (amount !== null && amount > 0) tokens.push(amount);
  }
  return tokens;
}

const AMOUNT_LABEL = /(?:sub\s*[- ]?total|\bvat\b|\btax\b|\bgst\b|\btotal\b|amount\s*(?:paid|due)|balance\s*due|discount|shipping|freight|rounding)/i;

/**
 * Some PDFs place labels in one column and amounts in the next, e.g.
 *   Subtotal
 *   VAT (5%)
 *   7,400.00
 *   370.00
 * Pair the label's position with the amount at the same position.
 */
function stackedAmount(lines: string[], index: number): number | null {
  if (!AMOUNT_LABEL.test(lines[index]) || monetaryTokens(lines[index]).length) return null;
  let start = index;
  let end = index;
  while (start > 0 && AMOUNT_LABEL.test(lines[start - 1]) && monetaryTokens(lines[start - 1]).length === 0) start -= 1;
  while (end + 1 < lines.length && AMOUNT_LABEL.test(lines[end + 1]) && monetaryTokens(lines[end + 1]).length === 0) end += 1;
  const labels = end - start + 1;
  const values: number[] = [];
  for (let next = end + 1; next < lines.length && values.length < labels; next += 1) {
    const tokens = monetaryTokens(lines[next]);
    if (tokens.length) values.push(tokens[tokens.length - 1]);
    else if (values.length) break;
  }
  const offset = index - start;
  return values.length > offset ? values[offset] : null;
}

/** Pick the best labelled amount in the document. Higher score wins. */
function bestAmount(lines: string[], score: (line: string) => number): number | null {
  const hits: { amount: number; score: number; index: number }[] = [];
  lines.forEach((line, index) => {
    const lineScore = score(line);
    if (!lineScore) return;
    const tokens = monetaryTokens(line);
    let amount = tokens.length ? tokens[tokens.length - 1] : stackedAmount(lines, index);
    if (amount === null) {
      for (let next = index + 1; next < Math.min(index + 3, lines.length); next += 1) {
        const nextTokens = monetaryTokens(lines[next]);
        if (nextTokens.length) { amount = nextTokens[nextTokens.length - 1]; break; }
      }
    }
    if (amount !== null) hits.push({ amount, score: lineScore, index });
  });
  if (!hits.length) return null;
  hits.sort((a, b) => b.score - a.score || b.index - a.index);
  return hits[0].amount;
}

function totalScore(line: string): number {
  if (/sub\s*[- ]?total/i.test(line)) return 0;
  if (/(?:discount|qty|quantity|items|trn|registration|phone|tel)\b/i.test(line)) return 0;
  const hasVat = /\b(?:vat|tax|gst)\b/i.test(line);
  const includesVat = /\b(?:incl|including|inclusive)\b/i.test(line);
  const excludesVat = /\b(?:excl|excluding|exclusive|before)\b/i.test(line);
  // "Total VAT", "VAT Total", "Total Tax" are tax lines, not the invoice total.
  if (hasVat && !includesVat && !excludesVat) return 0;
  if (/grand\s*total/i.test(line)) return 100;
  if (/total\s*(?:amount|amt)?[^a-z0-9]{0,4}(?:incl|including|inclusive)/i.test(line)) return 96;
  if (/(?:invoice|net)\s*total/i.test(line)) return 92;
  if (/(?:amount|balance)\s*due/i.test(line)) return 90;
  if (/total\s*(?:amount|amt)/i.test(line)) return 85;
  if (hasVat && excludesVat) return 70;
  if (/(?:^|[:=])\s*total\b/i.test(line) || /\btotal\s*[:=]/i.test(line)) return 60;
  if (/\btotal\b/i.test(line)) return 40;
  return 0;
}

function subtotalScore(line: string): number {
  if (/sub\s*[- ]?total/i.test(line)) return 90;
  if (/(?:net|taxable)\s*amount/i.test(line)) return 80;
  if (/amount\s*(?:before|excl|excluding)\s*(?:vat|tax)/i.test(line)) return 75;
  if (/total\s*(?:amount|amt)?[^a-z0-9]{0,4}(?:excl|excluding|exclusive|before)/i.test(line) && /(?:vat|tax)/i.test(line)) return 75;
  if (/total\s*(?:excl|excluding|before)\s*(?:vat|tax)/i.test(line)) return 70;
  return 0;
}

function vatScore(line: string): number {
  if (/(?:trn|registration|number|phone|tel)\b/i.test(line)) return 0;
  if (/sub\s*[- ]?total/i.test(line)) return 0;
  // Gross/net total lines mention VAT only as a qualifier, not as the tax amount.
  if (/\b(?:incl|including|inclusive|excl|excluding|exclusive)\b/i.test(line)) return 0;
  if (/total\s*(?:amount|amt)/i.test(line)) return 0;
  if (!/\d/.test(line)) return 0;
  if (/\b(?:vat|tax|gst)\b/i.test(line)) return 80;
  return 0;
}

function detectSupplier(lines: string[]): string {
  // Explicit labels first (Supplier: ..., Vendor: ..., From: ...).
  const labelled = lines.find(line => /^(?:supplier|seller|vendor|company|from|billed\s*by|merchant)\s*[:\-]/i.test(line));
  if (labelled) {
    const value = labelled.replace(/^(?:supplier|seller|vendor|company|from|billed\s*by|merchant)\s*[:\-]\s*/i, '').trim();
    if (value.length >= 2) return value;
  }
  const rejected = /(tax\s*invoice|invoice|receipt|statement|vat|total|subtotal|trn|tax\s*registration|po\s*box|tel|phone|email|www\.|date|bill\s*to|ship\s*to)/i;
  for (const line of lines.slice(0, 10)) {
    if (line.length < 3 || line.length > 90) continue;
    if (rejected.test(line)) continue;
    if (!/[A-Za-z\u0600-\u06FF]/.test(line)) continue;
    if ((line.match(/\d/g) || []).length > line.length / 2) continue;
    return line;
  }
  return '';
}

function detectInvoiceNumber(text: string): string {
  const patterns = [
    /(?:tax\s*invoice|invoice|inv|receipt|bill)\s*(?:no\.?|number|#)\s*[:#\-]?\s*([A-Z0-9][A-Z0-9/_-]{2,})/i,
    /(?:tax\s*invoice|invoice|inv|receipt|bill)\s*[:#\-]\s*([A-Z0-9][A-Z0-9/_-]{2,})/i,
    /(?:doc(?:ument)?\s*(?:no|number)|ref(?:erence)?)\s*[:#\-]\s*([A-Z0-9][A-Z0-9/_-]{2,})/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const value = match[1].replace(/[.,;:]+$/, '');
      if (/\d/.test(value) && !/^(?:NO|NUMBER|DATE|INVOICE|RECEIPT|BILL|TAX|TOTAL)$/i.test(value)) return value;
    }
  }
  return '';
}

function detectTrn(text: string): string {
  const labelled = text.match(/(?:trn|tax\s*registration\s*(?:no|number)?)\s*[:#\-]?\s*(\d{10,15})/i);
  if (labelled) return labelled[1];
  const generic = text.match(/\b(\d{15})\b/);
  return generic ? generic[1] : '';
}

function detectCurrency(text: string): string {
  const upper = text.toUpperCase();
  for (const code of ['AED', 'USD', 'OMR', 'SAR', 'EUR', 'GBP']) {
    if (new RegExp(`\\b${code}\\b`).test(upper)) return code;
  }
  if (/DHS|DIRHAM/.test(upper)) return 'AED';
  return 'AED';
}

/** Parse the text layer of an invoice/receipt into voucher fields. */
export function extractInvoiceFields(rawText: string, source: ExtractionSource = 'pdf-text'): ExtractedInvoice {
  const text = String(rawText || '');
  const lines = text.split(/\r?\n/).map(cleanLine).filter(Boolean);

  let subtotal = bestAmount(lines, subtotalScore);
  const vatAmount = bestAmount(lines, vatScore);
  let total = bestAmount(lines, totalScore);

  const vatRateMatch = text.match(/(?:vat|tax)[^\d%]{0,12}(\d{1,2}(?:\.\d+)?)\s*%/i)
    || text.match(/(\d{1,2}(?:\.\d+)?)\s*%[^\n]{0,20}(?:vat|tax)/i);
  let vatRate = vatRateMatch ? Number(vatRateMatch[1]) : null;

  let resolvedVat = vatAmount;
  if (resolvedVat === null && subtotal !== null && vatRate !== null) {
    resolvedVat = Math.round(subtotal * vatRate) / 100;
  }
  if (subtotal === null && total !== null && resolvedVat !== null) {
    const net = Math.round((total - resolvedVat) * 100) / 100;
    if (net > 0) subtotal = net;
  }
  if (vatRate === null && subtotal && resolvedVat !== null) {
    const rate = Math.round((resolvedVat / subtotal) * 10000) / 100;
    if (rate > 0 && rate <= 30) vatRate = rate;
  }
  if (subtotal !== null && resolvedVat !== null) {
    const sum = Math.round((subtotal + resolvedVat) * 100) / 100;
    // Guard against a "Total VAT" or subtotal being read as the grand total.
    if (total === null || total <= subtotal || Math.abs(total - resolvedVat) < 0.01) total = sum;
  }
  if (resolvedVat === null && subtotal !== null && total !== null && total > subtotal) {
    resolvedVat = Math.round((total - subtotal) * 100) / 100;
  }
  return finish(subtotal, vatRate, resolvedVat, total, text, source);
}

function finish(
  subtotal: number | null,
  vatRate: number | null,
  vatAmount: number | null,
  total: number | null,
  text: string,
  source: ExtractionSource,
): ExtractedInvoice {
  const lines = text.split(/\r?\n/).map(cleanLine).filter(Boolean);
  const supplierName = detectSupplier(lines);
  const invoiceNumber = detectInvoiceNumber(text);
  const date = parseInvoiceDate(text);
  const trn = detectTrn(text);
  const found = [supplierName, invoiceNumber, date, subtotal, vatAmount, total].filter(Boolean).length;
  const confidence = source === 'pdf-text'
    ? Math.min(99, 55 + found * 7)
    : Math.min(99, 35 + found * 8);
  return {
    supplierName,
    invoiceNumber,
    date,
    currency: detectCurrency(text),
    subtotal,
    vatRate,
    vatAmount,
    total,
    trn,
    confidence,
    source,
    rawText: text,
  };
}
