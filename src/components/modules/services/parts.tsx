'use client';

import type { FormField, PageForm } from '@/components/proto-v2/types';
import { generateQRDataURL } from '@/lib/qr';
import { CATEGORIES, day, documentsFor, feeRule, HEAD, listOf, num, PERMIT_TYPES, permitRef, permitTitle, sitesOf, text, VAT_CHOICES, withVat, type Rec } from '@/lib/services-rules';
import { downloadCertificate } from '@/lib/training-certificate';
import { esc, printPage } from '../events/useEvents';
import { dayText, money, type Saved, type Values } from '../projects/shared';
import { webBase } from '../training/useTraining';
import type { ServicesPageData } from './useServices';

/* The permit form, the permit certificate and the guide card. */

export const NO_ADDRESS = 'No phone can open this ERP by its present address, so the paper has no QR code yet. The Training Manager can save the web address in Training settings.';
const checkUrl = (page: ServicesPageData, code: unknown) => { const base = webBase(page.data.webAddress); return base && text(code) ? `${base}/permit/${text(code)}` : ''; };

/** The approved "New permit" window. */
export function permitFields(page: ServicesPageData, filesRequired: boolean): { applicant: FormField[]; permit: FormField[] } {
  return {
    applicant: [
      { name: 'company', label: 'Company', required: true }, { name: 'tradeLicense', label: 'Trade licence no.', required: true }, { name: 'contact', label: 'Contact person', required: true },
      { name: 'mobile', label: 'Mobile', required: true }, { name: 'email', label: 'Email', required: true },
    ],
    permit: [
      { name: 'type', label: 'Type', kind: 'select', options: PERMIT_TYPES, required: true }, { name: 'category', label: 'Category', kind: 'select', options: CATEGORIES, required: true }, page.siteField(),
      { name: 'startDate', label: 'From', kind: 'date', required: true }, { name: 'expiryDate', label: 'To', kind: 'date', required: true }, { name: 'subject', label: 'Short description, for example the event name' },
      { name: 'files', label: 'Documents (every page)', kind: 'file', required: filesRequired, wide: true },
    ],
  };
}
export const permitValues = (p: Rec): Values => ({
  ...Object.fromEntries(['company', 'tradeLicense', 'contact', 'mobile', 'email', 'category', 'subject'].map(name => [name, text(p[name])])),
  type: PERMIT_TYPES.includes(text(p.type)) ? text(p.type) : '', ...(CATEGORIES.includes(text(p.category)) ? {} : { category: '' }), sites: listOf(p.sites).join(', '), startDate: day(p.startDate), expiryDate: day(p.expiryDate), files: '',
});
export const papersHint = (rules: Rec[], v: Values) => {
  const papers = documentsFor(rules, v.type);
  return papers.length ? <p className="fnote">Documents for this type: {papers.join(', ')}.</p> : null;
};

/** The "Fee schedule" button of the Permits and the Fees page: one rule for each type, or for one category of it. */
export function feeSchedule(page: ServicesPageData): { label: string; icon: 'coins'; disabledReason?: string; form: PageForm } {
  const { rules } = page.data;
  return { label: 'Fee schedule', icon: 'coins', ...(page.head ? {} : { disabledReason: `Only the ${page.seatName(HEAD)} can change fees. Each fee shows on its permit.` }), form: {
    title: 'Fee schedule', submit: 'Save fee', sections: [{ legend: 'Fee', fields: [
      { name: 'type', label: 'Type', kind: 'select', options: PERMIT_TYPES, required: true }, { name: 'category', label: 'Category (leave empty for all)', kind: 'select', options: CATEGORIES }, { name: 'amount', label: 'Fee before VAT (AED)', kind: 'money', required: true },
      { name: 'vat', label: 'VAT treatment', kind: 'select', options: VAT_CHOICES, required: true }, { name: 'documents', label: 'Documents to ask for, one per line (for all categories of this type)', kind: 'textarea', wide: true },
    ] }],
    onValue: (name, v): Values => {
      if (!['type', 'category'].includes(name)) return {};
      const own = feeRule(rules, v.type, v.category);
      return { ...(own ? { amount: text(own.amount), vat: text(own.vat) } : {}), documents: documentsFor(rules, v.type).join('\n') };
    },
    hint: v => <p className="fnote">{rules.length ? `Saved: ${rules.map(r => `${text(r.type)}${r.category ? ` ${text(r.category)}` : ''} ${money(num(r.amount))}`).join('; ')}.` : 'No fee is saved yet.'}{num(v.amount) && v.vat ? ` The holder pays ${money(withVat(num(v.amount), v.vat))}.` : ''}</p>,
    onSubmit: v => page.save('fees', { ...v, action: 'rule' }),
  } };
}

/** The certificate as a PDF. The code in its QR opens a page that shows the live status. */
export async function permitCertificate(page: ServicesPageData, permit: Rec): Promise<Saved> {
  const ready = await page.save('permits', { action: 'certificate', id: permit.id });
  if (ready.error) return ready;
  const url = checkUrl(page, ready.data?.code);
  try {
    await downloadCertificate({
      name: text(permit.company), course: permitTitle(permit), number: permitRef(permit), issued: dayText(permit.issuedDate), expires: day(permit.expiryDate) ? dayText(permit.expiryDate) : '', signedBy: text(permit.approvedBy), trainer: sitesOf(permit), checkUrl: url,
      words: { title: 'Permit', above: 'Fujairah Adventures Centre gives this permit to', below: 'for', number: 'Permit number', right: 'Sites', scan: 'Scan to see if this permit is valid now' },
    });
  } catch { return { error: 'The certificate could not be made. Please try again.' }; }
  return { message: url ? 'Certificate downloaded' : NO_ADDRESS };
}

/** One card to print for a licensed guide. */
export async function guideCard(page: ServicesPageData, guide: Rec): Promise<Saved> {
  const ready = await page.save('guides', { action: 'card', id: guide.id });
  if (ready.error) return ready;
  const url = checkUrl(page, ready.data?.code);
  const qr = url ? await generateQRDataURL(url, 260) : '';
  printPage(`Guide card ${text(guide.licenceNo)}`, `<h1>Guide card</h1><div class="cards"><div class="card">${qr ? `<img src="${qr}" alt="QR code">` : ''}<b>${esc(guide.name)}</b><div>${esc(guide.licenceNo)}</div><div>${esc(guide.company)}</div><div>Licensed until ${esc(dayText(guide.expiryDate))}</div><div>${esc(listOf(guide.languages).join(', '))}</div>${qr ? '<small>Scan to see if this licence is valid now</small>' : ''}</div></div>`);
  return { message: url ? 'Print window opened' : NO_ADDRESS };
}
