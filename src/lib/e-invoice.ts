import { createHash } from 'node:crypto';
import type { Database } from 'sql.js';
import { queryAll, upsert } from '@/lib/db';
import { ensureVATStore, readVATMeta, vatAudit } from '@/lib/vat-metadata';
import { vatSettings } from '@/lib/vat-workpapers';
import { POSTED_CREDIT_STATUSES } from '@/lib/credit-note-posting';

/*
 * UAE e-invoices (audit ENT-01). Builds a tax invoice (380) or credit note (381)
 * in the PINT AE structure (UBL 2.1, specification urn:peppol:pint:billing-1@ae-1)
 * and keeps a status log in the existing vat_outbox table. Nothing is transmitted:
 * sending needs an accredited service provider, which FAC has not chosen yet.
 */

export const PINT_AE = { customizationId: 'urn:peppol:pint:billing-1@ae-1', profileId: 'urn:peppol:bis:billing', endpointScheme: '0235' } as const;
type Row = Record<string, unknown>;
const s = (v: unknown) => String(v ?? '');
const n = (v: unknown) => Number(v) || 0;
const amt = (v: number) => (Math.round(v * 100) / 100).toFixed(2);
const esc = (v: unknown) => s(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const category = (code: string, rate: number) => code === 'ZERO' ? 'Z' : code === 'EXEMPT' ? 'E' : code === 'OUTSIDE' ? 'O' : rate === 0 ? 'Z' : 'S';
/** A UAE participant is addressed by its tax identification number, the first 10 digits of the 15-digit TRN. */
const endpointOf = (trn: string) => /^\d{15}$/.test(trn) ? trn.slice(0, 10) : '';

export type EInvoiceKind = 'invoice' | 'credit';
export interface EInvoiceResult {
  kind: EInvoiceKind; sourceId: string; number: string; fileName: string; xml: string; hash: string;
  problems: string[]; notes: string[];
}

interface Line { id: string; name: string; quantity: number; price: number; net: number; rate: number; cat: string }

export function buildEInvoice(db: Database, kind: EInvoiceKind, sourceId: string): EInvoiceResult {
  ensureVATStore(db);
  const problems: string[] = [];
  const credit = kind === 'credit' ? queryAll(db, 'credit_notes').find(c => s(c.id) === sourceId) : undefined;
  if (kind === 'credit' && !credit) throw new Error('Credit note not found.');
  if (credit && !POSTED_CREDIT_STATUSES.includes(s(credit.status))) throw new Error('Post the credit note before preparing its e-invoice.');
  const invoice = queryAll(db, 'customer_invoices').find(i => s(i.id) === (credit ? s(credit.invoiceId) : sourceId));
  if (!invoice) throw new Error('Invoice not found.');
  if (!credit && ['Draft', 'Cancelled'].includes(s(invoice.status))) throw new Error('Send the invoice (post it) before preparing its e-invoice.');
  const customer = queryAll(db, 'customers').find(c => s(c.id) === s(invoice.customerId)) || {};
  const seller = vatSettings(db) as unknown as Row;

  const source = queryAll(db, 'invoice_lines').filter(l => s(l.invoiceId) === s(invoice.id));
  let lines: Line[] = source.map(l => {
    const rate = l.vatRate == null ? 5 : n(l.vatRate);
    const meta = readVATMeta(db, 'SOURCE:customer_invoices:' + s(l.id));
    const net = Math.round(n(l.quantity) * n(l.unitPrice) * 100) / 100;
    return { id: s(l.id), name: s(l.description) || 'Service', quantity: n(l.quantity), price: n(l.unitPrice), net, rate, cat: category(s(meta.taxCode), rate) };
  });
  if (credit) {
    // A credit note carries the credited part of each line, split as the posting split it.
    const ratio = n(credit.amount) / (n(invoice.totalAmount) || 1);
    lines = lines.map(l => ({ ...l, quantity: 1, net: Math.round(l.net * ratio * 100) / 100, price: Math.round(l.net * ratio * 100) / 100 }));
    const vatRows = queryAll(db, 'vat_transactions').filter(t => s(t.id).startsWith('VAT-CN-' + s(credit.id) + '-'));
    const posted = -vatRows.reduce((sum, t) => sum + n(t.totalAmount), 0);
    const built = lines.reduce((sum, l) => sum + l.net + Math.round(l.net * l.rate) / 100, 0);
    if (vatRows.length && Math.abs(posted - built) > 0.01) lines[lines.length - 1].net = Math.round((lines[lines.length - 1].net + posted - built) * 100) / 100;
  }
  const groups = new Map<string, { cat: string; rate: number; net: number; tax: number }>();
  for (const l of lines) {
    const key = l.cat + '|' + l.rate;
    const g = groups.get(key) || { cat: l.cat, rate: l.rate, net: 0, tax: 0 };
    g.net += l.net; g.tax += Math.round(l.net * (['E', 'O'].includes(l.cat) ? 0 : l.rate)) / 100;
    groups.set(key, g);
  }
  const net = lines.reduce((sum, l) => sum + l.net, 0);
  const tax = [...groups.values()].reduce((sum, g) => sum + g.tax, 0);

  const sellerTrn = s(seller.trn), buyerTrn = s(customer.trn).replace(/\s/g, '');
  if (!seller.registrationConfirmed) problems.push('Confirm the company\'s VAT registration in VAT settings.');
  if (!/^\d{15}$/.test(sellerTrn)) problems.push('The company TRN must be 15 digits.');
  if (!s(seller.tradeLicence)) problems.push('Add the company trade licence number (legal registration) in VAT settings.');
  if (!s(customer.name)) problems.push('The customer has no name.');
  if (buyerTrn && !/^\d{15}$/.test(buyerTrn)) problems.push('The customer TRN must be 15 digits.');
  if (!buyerTrn) problems.push('The customer has no TRN. If they are VAT-registered in the UAE, add it; otherwise your provider uses the address for buyers outside e-invoicing.');
  if (!s(customer.address)) problems.push('Add the customer\'s address.');
  if (s(invoice.currency || 'AED') !== 'AED') problems.push('Foreign-currency invoices also need the AED tax amount.');
  if (!lines.length) problems.push('The invoice has no lines.');

  const isCredit = kind === 'credit';
  const root = isCredit ? 'CreditNote' : 'Invoice';
  const number = isCredit ? s(credit!.creditNo || credit!.id) : s(invoice.invoiceNo);
  const issueDate = isCredit ? s(credit!.date) : s(invoice.date);
  const party = (p: { name: string; trn: string; address: string; licence?: string; emirate?: string }) => `
    <cac:Party>
      <cbc:EndpointID schemeID="${PINT_AE.endpointScheme}">${esc(endpointOf(p.trn))}</cbc:EndpointID>
      <cac:PostalAddress>
        <cbc:StreetName>${esc(p.address)}</cbc:StreetName>${p.emirate ? `
        <cbc:CountrySubentity>${esc(p.emirate)}</cbc:CountrySubentity>` : ''}
        <cac:Country><cbc:IdentificationCode>AE</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>${p.trn ? `
      <cac:PartyTaxScheme>
        <cbc:CompanyID>${esc(p.trn)}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:PartyTaxScheme>` : ''}
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${esc(p.name)}</cbc:RegistrationName>${p.licence ? `
        <cbc:CompanyID schemeAgencyID="TL" schemeAgencyName="Trade License issuing Authority">${esc(p.licence)}</cbc:CompanyID>` : ''}
      </cac:PartyLegalEntity>
    </cac:Party>`;
  const emirate = s(readVATMeta(db, 'SOURCE:customer_invoices:' + s(source[0]?.id)).emirate) || 'Fujairah';
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<${root} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${root}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>${PINT_AE.customizationId}</cbc:CustomizationID>
  <cbc:ProfileID>${PINT_AE.profileId}</cbc:ProfileID>
  <cbc:ProfileExecutionID>00000000</cbc:ProfileExecutionID>
  <cbc:ID>${esc(number)}</cbc:ID>
  <cbc:IssueDate>${esc(issueDate)}</cbc:IssueDate>${!isCredit && s(invoice.dueDate) ? `
  <cbc:DueDate>${esc(invoice.dueDate)}</cbc:DueDate>` : ''}
  <cbc:${root}TypeCode>${isCredit ? '381' : '380'}</cbc:${root}TypeCode>${isCredit && s(credit!.reason) ? `
  <cbc:Note>${esc(credit!.reason)}</cbc:Note>` : ''}
  <cbc:DocumentCurrencyCode>${esc(invoice.currency || 'AED')}</cbc:DocumentCurrencyCode>${isCredit ? `
  <cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${esc(invoice.invoiceNo)}</cbc:ID><cbc:IssueDate>${esc(invoice.date)}</cbc:IssueDate></cac:InvoiceDocumentReference></cac:BillingReference>` : ''}
  <cac:AccountingSupplierParty>${party({ name: s(seller.legalName), trn: sellerTrn, address: s(seller.address) || 'Fujairah', licence: s(seller.tradeLicence), emirate: 'Fujairah' })}
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>${party({ name: s(customer.name), trn: buyerTrn, address: s(customer.address), emirate })}
  </cac:AccountingCustomerParty>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="AED">${amt(tax)}</cbc:TaxAmount>${[...groups.values()].map(g => `
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="AED">${amt(g.net)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="AED">${amt(g.tax)}</cbc:TaxAmount>
      <cac:TaxCategory><cbc:ID>${g.cat}</cbc:ID>${['E', 'O'].includes(g.cat) ? '' : `<cbc:Percent>${g.rate}</cbc:Percent>`}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>`).join('')}
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="AED">${amt(net)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="AED">${amt(net)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="AED">${amt(net + tax)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="AED">${amt(net + tax)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>${lines.map((l, i) => `
  <cac:${root}Line>
    <cbc:ID>${i + 1}</cbc:ID>
    <cbc:${isCredit ? 'CreditedQuantity' : 'InvoicedQuantity'} unitCode="C62">${l.quantity}</cbc:${isCredit ? 'CreditedQuantity' : 'InvoicedQuantity'}>
    <cbc:LineExtensionAmount currencyID="AED">${amt(l.net)}</cbc:LineExtensionAmount>
    <cac:Item>
      <cbc:Name>${esc(l.name)}</cbc:Name>
      <cac:ClassifiedTaxCategory><cbc:ID>${l.cat}</cbc:ID>${['E', 'O'].includes(l.cat) ? '' : `<cbc:Percent>${l.rate}</cbc:Percent>`}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="AED">${amt(l.price)}</cbc:PriceAmount></cac:Price>
  </cac:${root}Line>`).join('')}
</${root}>
`;
  const hash = createHash('sha256').update(xml).digest('hex');
  return {
    kind, sourceId, number, fileName: `${number}.xml`, xml, hash, problems,
    notes: [
      'Built in the PINT AE structure. Your accredited service provider validates it against the official rules before anything is sent.',
      'Endpoint IDs use the first 10 digits of each TRN; your provider confirms them.',
      'Nothing is sent: sending needs an accredited service provider.',
    ],
  };
}

export interface EInvoiceLogEntry { id: string; sourceId: string; kind: EInvoiceKind; number: string; status: string; problems: string[]; preparedBy: string; createdAt: string; hash: string }

/** Saves the prepared file in the e-invoice status log (the existing vat_outbox table). Transmits nothing. */
export function prepareEInvoice(db: Database, kind: EInvoiceKind, sourceId: string, actor: string) {
  const built = buildEInvoice(db, kind, sourceId);
  const status = built.problems.length ? 'Needs data' : 'Ready for provider';
  const id = 'EINV:' + kind + ':' + sourceId + ':' + built.hash.slice(0, 16);
  const data = { kind, number: built.number, status, problems: built.problems, preparedBy: actor, hash: built.hash, xml: built.xml };
  if (!upsert(db, 'vat_outbox', { id, sourceId, data: JSON.stringify(data), status, createdAt: new Date().toISOString() })) throw new Error('The e-invoice could not be saved.');
  vatAudit(db, actor, 'prepare-e-invoice', id, `${built.number}: ${status}. Not transmitted; no provider connected.`);
  return { ...built, status, logId: id };
}

export function eInvoiceLog(db: Database, sourceId?: string): EInvoiceLogEntry[] {
  return queryAll(db, 'vat_outbox')
    .filter(r => s(r.id).startsWith('EINV:') && (!sourceId || s(r.sourceId) === sourceId))
    .map(r => {
      let d: Row = {};
      try { d = JSON.parse(s(r.data)); } catch { /* an unreadable row still shows its status */ }
      return { id: s(r.id), sourceId: s(r.sourceId), kind: s(d.kind) as EInvoiceKind, number: s(d.number), status: s(r.status), problems: Array.isArray(d.problems) ? d.problems.map(String) : [], preparedBy: s(d.preparedBy), createdAt: s(r.createdAt), hash: s(d.hash) };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
