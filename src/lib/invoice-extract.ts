'use client';

/**
 * Client-side invoice/receipt capture.
 *
 * Digital PDFs are sent to the local Next.js route, which reads their text
 * layer with pdfjs-dist. Scanned PDFs and photos fall back to Tesseract.js OCR
 * in the browser. Parsing is shared with the server through invoice-parse.
 */

import { apiJson } from '@/lib/api-client';
import { extractInvoiceFields, type ExtractedInvoice } from '@/lib/invoice-parse';

export { extractInvoiceFields, parseInvoiceDate, parseMoney } from '@/lib/invoice-parse';
export type { ExtractedInvoice, ExtractionSource } from '@/lib/invoice-parse';

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

async function renderPdfFirstPage(file: File): Promise<HTMLCanvasElement> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the PDF for OCR.');
  await page.render({ canvasContext: context, viewport, canvas }).promise;
  return canvas;
}

async function runOcr(
  input: File | HTMLCanvasElement,
  onProgress?: (message: string) => void,
): Promise<{ text: string; confidence: number }> {
  const { createWorker } = await import('tesseract.js');
  onProgress?.('Preparing OCR engine…');
  const worker = await createWorker('eng', 1, {
    logger: message => {
      if (message.status === 'recognizing text') {
        onProgress?.(`Reading text… ${Math.round((message.progress || 0) * 100)}%`);
      }
    },
  });
  try {
    const result = await worker.recognize(input);
    return { text: result.data.text || '', confidence: Number(result.data.confidence) || 0 };
  } finally {
    await worker.terminate();
  }
}

async function extractPdfOnServer(file: File): Promise<ExtractedInvoice | null> {
  const dataUrl = await fileToDataUrl(file);
  const result = await apiJson<({ ok?: boolean; empty?: boolean } & ExtractedInvoice) | null>('/api/finance/extract-document', {
    method: 'POST',
    body: JSON.stringify({ name: file.name, type: file.type, dataUrl }),
  });
  if (!result || result.empty) return null;
  return result;
}

/** Read a voucher attachment and return the detected invoice fields. */
export async function extractDocument(
  file: File,
  onProgress?: (message: string) => void,
): Promise<ExtractedInvoice> {
  const name = String(file.name || '').toLowerCase();
  const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|tiff?)$/.test(name);
  if (!isPdf && !isImage) throw new Error('Upload a PDF or an image (JPG, PNG, WEBP) of the invoice or receipt.');

  if (isPdf) {
    onProgress?.('Reading PDF…');
    try {
      const parsed = await extractPdfOnServer(file);
      if (parsed) return parsed;
    } catch {
      // Fall back to local OCR for scanned PDFs.
    }
    onProgress?.('Scanned PDF detected — running OCR…');
    const canvas = await renderPdfFirstPage(file);
    const ocr = await runOcr(canvas, onProgress);
    const parsed = extractInvoiceFields(ocr.text, 'pdf-ocr');
    parsed.confidence = Math.min(parsed.confidence, Math.round(ocr.confidence) || parsed.confidence);
    return parsed;
  }

  onProgress?.('Running OCR on the image…');
  const ocr = await runOcr(file, onProgress);
  const parsed = extractInvoiceFields(ocr.text, 'ocr');
  parsed.confidence = Math.min(parsed.confidence, Math.round(ocr.confidence) || parsed.confidence);
  return parsed;
}
