'use client';

/**
 * Shared print-window helper.
 *
 * Opens a styled print preview window; the browser print dialog provides
 * Preview, Printing and "Save as PDF". Extracted from Administration.tsx so
 * the Meetings Minutes-of-Meeting module can reuse the same document look
 * without circular imports. Body HTML is sanitised before it is written.
 */

import { sanitizeRichHtml } from '@/lib/crypto';
import { withPrintReportDashboard } from '@/lib/print-report-dashboard';

export const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
export const today = () => new Date().toISOString().slice(0, 10);

export const printContent = (title: string, bodyHtml: string) => {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; padding: 30px 40px; color: #1a1a1a; line-height: 1.5; }
      h1 { font-size: 22px; margin-bottom: 6px; color: #005172; }
      .header { text-align: center; margin-bottom: 24px; border-bottom: 3px solid #005172; padding-bottom: 14px; }
      .header h1 { margin-bottom: 2px; }
      .header .sub { font-size: 13px; color: #666; }
      .meta { display: flex; gap: 20px; font-size: 12px; color: #555; margin-bottom: 18px; flex-wrap: wrap; }
      .meta span { background: #f5f5f5; padding: 4px 12px; border-radius: 4px; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
      th, td { padding: 8px 12px; text-align: left; border-bottom: 1px solid #ddd; }
      th { background: #005172; color: #fff; font-weight: 600; font-size: 12px; }
      tr:nth-child(even) { background: #f9f9f9; }
      .section { margin: 18px 0; }
      .section h3 { font-size: 15px; color: #005172; margin-bottom: 8px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
      .badge { display: inline-block; padding: 2px 10px; border-radius: 10px; font-size: 11px; font-weight: 600; }
      .badge-gold { background: #FEF3C7; color: #92400E; }
      .badge-green { background: #D1FAE5; color: #065F46; }
      .badge-red { background: #FEE2E2; color: #991B1B; }
      .badge-blue { background: #DBEAFE; color: #1E40AF; }
      .badge-gray { background: #F3F4F6; color: #374151; }
      .footer { margin-top: 30px; padding-top: 12px; border-top: 1px solid #ccc; font-size: 11px; color: #888; text-align: center; }
      @page { size: A4; margin: 16mm; }
      @media print {
        body { padding: 8px 16px; }
        .no-print { display: none !important; }
        table { page-break-inside: auto; }
        tr { page-break-inside: avoid; }
        .section { page-break-inside: avoid; }
      }
    </style></head><body>
    <div class="header"><h1>Fujairah Adventures Centre</h1><div class="sub">${title}</div></div>
    ${withPrintReportDashboard(sanitizeRichHtml(bodyHtml), title)}
    <div class="footer">Generated on ${now()} · Fujairah Adventures Centre ERP System</div>
    <script>window.print();</script>
    </body></html>`);
  w.document.close();
};
