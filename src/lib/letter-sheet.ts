import { sanitizeRichHtml } from '@/lib/crypto';
import type { AdvancedLetter } from '@/types';

/*
 * One letter on the Fujairah Adventures letterhead. The writer, the preview and the printer all use
 * this, so the paper is the same everywhere. An A4 page is 794 x 1123 px.
 */
export const PAGE = { w: 794, h: 1123, top: 268, side: 76, last: 600, full: 756 };

export interface Marks { signature: string; stamp: string; code: string; address: string; pay: Record<string, string> }
export const NO_MARKS: Marks = { signature: '', stamp: '', code: '', address: '', pay: {} };
type Paper = Pick<AdvancedLetter, 'letterNo' | 'date' | 'body'> & Partial<AdvancedLetter>;

export const sheetCss = `
.lp{position:relative;width:794px;height:1123px;background:#fff url(/letterhead.png) 0 0/794px 1123px no-repeat;overflow:hidden;color:#222;font:16px/1.65 "Times New Roman","Noto Naskh Arabic",serif;text-align:start;break-after:page;page-break-after:always;box-sizing:border-box}
.lp *{box-sizing:border-box}
.lp .rf{position:absolute;font:700 15px/1.2 "Times New Roman",serif;color:#333;white-space:nowrap}
.lp .lbd{position:absolute;top:268px;left:76px;right:76px;overflow-wrap:anywhere}
.lp .lbd p{margin:0 0 12px}.lp .lbd ul,.lp .lbd ol{margin:0 0 12px;padding-inline-start:26px}.lp .lbd table{width:100%;border-collapse:collapse;margin:0 0 12px}.lp .lbd td,.lp .lbd th{border:1px solid #999;padding:5px 8px}.lp .lbd img{max-width:100%}
.lp .lbd [contenteditable]{outline:none}
.lp .sg{position:absolute;top:882px;width:300px;height:158px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;text-align:center;line-height:1.35}
.lp .sg img{position:absolute;object-fit:contain}.lp .sg .s{height:84px;max-width:190px;bottom:44px;inset-inline-start:24px}.lp .sg .st{width:118px;height:118px;bottom:32px;inset-inline-end:14px;opacity:.9}
.lp .sg b{position:relative;font-size:15px}.lp .sg span{position:relative;font-size:14px}
.lp .qr{position:absolute;top:916px;width:112px;text-align:center;font:12px/1.2 Arial,sans-serif;color:#333}.lp .qr img{width:98px;height:98px;display:block;margin:0 auto 3px}
.lp .pg{position:absolute;top:1026px;left:0;right:0;text-align:center;font:12px Arial,sans-serif;color:#555}
`;

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
export const isArabic = (letter: Partial<AdvancedLetter>) => (letter.tags ?? []).includes('lang:Arabic') || (!(letter.tags ?? []).some(t => t.startsWith('lang:')) && /[\u0600-\u06FF]/.test((letter.body || '').replace(/<[^>]*>/g, '').slice(0, 200)));
export const dashDate = (iso: unknown) => { const [y, m, d] = String(iso || '').slice(0, 10).split('-'); return d ? `${d}-${m}-${y}` : ''; };

/** The text as it is printed: safe, without empty template fields, with the salary for the person who signs. */
export function bodyOf(letter: Partial<AdvancedLetter>, pay: Record<string, string> = {}): string {
  const raw = letter.body || letter.description || '';
  // One line typed in the editor has no tag, only entities such as &nbsp;.
  const html = /<[a-z][^>]*>|&(?:nbsp|amp|lt|gt|quot|#\d+);/i.test(raw) ? raw : esc(raw).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  const told = html.replace(/\{\{salary(?:\.ar)?:[^}]+\}\}/g, token => (pay[token] ? esc(pay[token]) : /\.ar:/.test(token) ? '[الراتب: يضاف عند التوقيع]' : '[salary: added when signed]'));
  return sanitizeRichHtml(told.replace(/\{\{[^}]*\}\}/g, ''));
}

/** Splits the text over pages; the last page keeps room for the signature. Needs a browser. */
export function pagesOf(html: string): string[] {
  if (typeof document === 'undefined') return [html];
  const box = document.createElement('div');
  box.className = 'lp';
  box.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;height:auto;background:none';
  const style = document.createElement('style');
  style.textContent = sheetCss;
  const body = document.createElement('div');
  body.className = 'bd';
  body.innerHTML = html;
  box.append(style, body);
  document.body.append(box);
  try {
    const parts = [...body.childNodes].filter(n => n.nodeType === 1 || n.textContent?.trim());
    if (body.offsetHeight <= PAGE.last || parts.length < 2) return [html];
    const pages: string[] = [];
    let held: Node[] = [];
    const page = document.createElement('div');
    page.className = 'bd';
    box.append(page);
    const high = (list: Node[]) => { page.replaceChildren(...list.map(n => n.cloneNode(true))); return page.offsetHeight; };
    const text = (list: Node[]) => { page.replaceChildren(...list.map(n => n.cloneNode(true))); return page.innerHTML; };
    for (const part of parts) {
      if (held.length && high([...held, part]) > PAGE.full) { pages.push(text(held)); held = []; }
      held.push(part);
    }
    if (high(held) > PAGE.last && held.length > 1) { const tail = held.pop() as Node; pages.push(text(held)); held = [tail]; }
    pages.push(text(held));
    return pages;
  } finally { box.remove(); }
}

/** The pages as HTML. `empty` leaves the text out, for the page somebody writes on. */
export function sheetHtml(letter: Paper, marks: Marks = NO_MARKS, qr = '', empty = false): string {
  const ar = isArabic(letter);
  const pages = empty ? [''] : pagesOf(bodyOf(letter, marks.pay) + (letter.closing ? `<p>${esc(letter.closing)}</p>` : ''));
  const ref = letter.letterNo ? esc(letter.letterNo) : '';
  const refs = ar
    ? `<div class="rf" style="top:189px;right:166px" dir="ltr">${ref}</div><div class="rf" style="top:234px;right:166px" dir="ltr">${dashDate(letter.arDate || letter.date)}</div>`
    : `<div class="rf" style="top:189px;left:128px">${ref}</div><div class="rf" style="top:234px;left:128px">${dashDate(letter.date)}</div>`;
  const signed = letter.signatures?.[letter.signatures.length - 1];
  const name = letter.signatoryName || signed?.userName || '';
  const job = letter.signatoryPosition || (name ? ar ? 'المدير العام' : 'General Manager' : '');
  const sign = `<div class="sg" style="${ar ? 'left' : 'right'}:76px">${marks.signature ? `<img class="s" src="${esc(marks.signature)}" alt="">` : ''}${marks.stamp ? `<img class="st" src="${esc(marks.stamp)}" alt="">` : ''}<b>${esc(name)}</b><span>${esc(job)}</span></div>`;
  const check = qr ? `<div class="qr" style="${ar ? 'right' : 'left'}:76px"><img src="${esc(qr)}" alt=""><span>${ar ? 'امسح للتحقق' : 'Scan to check'}</span></div>` : '';
  return pages.map((html, i) => `<div class="lp" dir="${ar ? 'rtl' : 'ltr'}">${refs}<div class="lbd">${html}</div>${i === pages.length - 1 ? sign + check : ''}${pages.length > 1 ? `<div class="pg">${i + 1} / ${pages.length}</div>` : ''}</div>`).join('');
}

/** Opens the printer with exactly the pages on screen; "Save as PDF" is one of its choices. */
export function printSheets(html: string, title: string): boolean {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><base href="${esc(window.location.origin)}/"><style>@page{size:A4;margin:0}html,body{margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}${sheetCss}</style></head><body>${html}</body></html>`);
  win.document.close();
  const images = [...win.document.images].map(img => (img.complete ? null : new Promise(done => { img.onload = img.onerror = done; })));
  const paper = win.document.createElement('img');
  const ready = new Promise(done => { paper.onload = paper.onerror = done; paper.src = '/letterhead.png'; });
  void Promise.all([ready, ...images]).then(() => { win.focus(); win.print(); });
  return true;
}

/* ── The five letters of the old editor ─────────────────────────────────── */

export interface LetterStart { id: string; name: string; subject: string; body: string }
/** Saved by the server under this page's own templates, or one of these. `{{name}}` marks what the writer fills in. */
export const LETTER_STARTS: LetterStart[] = [
  { id: 'TMPL-00', name: 'Official letter', subject: '', body: '<p>Dear {{recipient}},</p><p>{{text}}</p><p>Sincerely,</p>' },
  { id: 'TMPL-01', name: 'Leave approval', subject: 'Annual Leave Approval Request', body: '<p>Dear {{recipient}},</p><p>I am writing to request annual leave approval for the period {{start date}} to {{end date}}.</p><p>Thank you for your consideration.</p>' },
  { id: 'TMPL-02', name: 'Procurement request', subject: 'Office Equipment Procurement Request', body: '<p>Dear {{recipient}},</p><p>We request approval for procurement of the following items:</p><ul><li>{{item 1}}</li><li>{{item 2}}</li></ul><p>Total estimated cost: {{amount}} AED.</p>' },
  { id: 'TMPL-03', name: 'Partnership letter', subject: 'Partnership Agreement', body: '<p>Dear {{recipient}},</p><p>We are pleased to propose a partnership agreement for {{purpose}}.</p><p>We look forward to your positive response.</p>' },
  { id: 'TMPL-04', name: 'Meeting minutes', subject: 'Meeting Minutes', body: '<p><strong>Meeting:</strong> {{meeting}}</p><p><strong>Date:</strong> {{date}}</p><p><strong>Attendees:</strong> {{attendees}}</p><ol><li>{{agenda item 1}}</li><li>{{agenda item 2}}</li></ol><p><strong>Action Items:</strong></p><ul><li>{{action 1}}</li></ul>' },
];
/** Fields nobody has filled in yet. The salary is not one of them: the server adds it. */
export const openFields = (html: string) => [...new Set([...html.matchAll(/\{\{(?!salary)([^}]+)\}\}/g)].map(m => m[1].trim()))];

/* ── Letters about an employee, filled from Human Resources ─────────────── */

export interface Staff { id: string; name: string; number: string; job: string; dept: string; joined: string; nationality: string; hasSalary: boolean }
export const STAFF_LETTERS = ['Salary certificate', 'NOC to travel', 'Experience letter', 'To whom it may concern'] as const;
export type StaffLetter = typeof STAFF_LETTERS[number];
export type LetterLanguage = 'English' | 'Arabic' | 'Both';
const AR_NAMES: Record<StaffLetter, string> = { 'Salary certificate': 'شهادة راتب', 'NOC to travel': 'شهادة عدم ممانعة للسفر', 'Experience letter': 'شهادة خبرة', 'To whom it may concern': 'إلى من يهمه الأمر' };

/** Words from the employee's file only. An empty detail is left out, never guessed. */
export function staffLetter(kind: StaffLetter, staff: Staff, to: string, language: LetterLanguage): { subject: string; body: string } {
  const e = (v: string) => esc(v);
  const since = staff.joined ? ` since ${dashDate(staff.joined)}` : '';
  const en = () => {
    const as = `${staff.job ? ` as ${e(staff.job)}` : ''}${staff.dept ? ` in the ${e(staff.dept)} department` : ''}`;
    const last = {
      'Salary certificate': `<p>Monthly salary: {{salary:${e(staff.id)}}}.</p>`,
      'NOC to travel': '<p>Fujairah Adventures Center has no objection to this employee travelling. The employee will return to work after the approved leave.</p>',
      'Experience letter': '<p>We thank the employee for the work done for the centre.</p>',
      'To whom it may concern': '',
    }[kind];
    return `<p>To: ${e(to)}</p><p><strong>Subject: ${kind}</strong></p><p>This is to certify that ${e(staff.name)}, employee number ${e(staff.number)}, works at Fujairah Adventures Center${as}${since}.</p>${last}<p>This letter is given at the employee's request, without any liability on the centre.</p>`;
  };
  const ar = () => {
    const as = `${staff.job ? ` بوظيفة ${e(staff.job)}` : ''}${staff.dept ? ` في إدارة ${e(staff.dept)}` : ''}${staff.joined ? ` منذ ${dashDate(staff.joined)}` : ''}`;
    const last = {
      'Salary certificate': `<p>الراتب الشهري: {{salary.ar:${e(staff.id)}}}.</p>`,
      'NOC to travel': '<p>ولا مانع لدى المركز من سفر الموظف، على أن يعود إلى عمله بعد انتهاء الإجازة المعتمدة.</p>',
      'Experience letter': '<p>ويشكر المركز الموظف على عمله.</p>',
      'To whom it may concern': '',
    }[kind];
    return `<p>السادة / ${e(to)} المحترمين</p><p><strong>الموضوع: ${AR_NAMES[kind]}</strong></p><p>يشهد مركز الفجيرة للمغامرات بأن ${e(staff.name)}، الرقم الوظيفي ${e(staff.number)}، يعمل لدى المركز${as}.</p>${last}<p>أعطيت هذه الشهادة بناءً على طلب الموظف دون أدنى مسؤولية على المركز.</p>`;
  };
  const body = language === 'English' ? en() : language === 'Arabic' ? ar() : `<div dir="rtl">${ar()}</div><div dir="ltr">${en()}</div>`;
  return { subject: `${language === 'Arabic' ? AR_NAMES[kind] : kind} · ${staff.name}`, body };
}
