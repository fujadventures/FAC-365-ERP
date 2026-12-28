import type { L } from '@/lib/dept-dash/core';
import type { Morning, MorningTone } from '@/lib/dept-dash/morning';

/*
 * The morning report as one HTML page, for a mailbox and for the browser. Mail
 * programs know tables and inline styles only, so there is no style sheet, no
 * script and no picture except the logo.
 */
export const LOGO_CID = 'fac-logo';
const C = { ink: '#27251F', mute: '#5F5A4C', soft: '#F7F6F2', line: '#E6E3DA', moss: '#4B471A', sun: '#A85622', ocean: '#005172', crit: '#8E2A22', amber: '#7A5200', ok: '#2F6B3A' };
const TONE: Record<MorningTone, string> = { red: C.crit, amb: C.amber, grn: C.ok, '': C.mute };
const FONT = "Almarai,'Segoe UI',Tahoma,Arial,sans-serif";
const NEEDS_SHOWN = 8;
const safe = (value: string) => value.replace(/[&<>"']/g, mark => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[mark]!);

/** `link` makes the address of an ERP page; '' leaves the button out. */
export function morningEmail(m: Morning, lang: 'en' | 'ar', link: (path: string) => string, logo = `cid:${LOGO_CID}`): string {
  const ar = lang === 'ar', t = (en: string, arabic: string) => (ar ? arabic : en), tl = (x: L) => safe(ar ? x.ar : x.en);
  const [start, end] = ar ? ['right', 'left'] : ['left', 'right'];
  const table = (rows: string, style = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;${style}">${rows}</table>`;
  const h2 = (text: string, count = 0) => `<h2 style="margin:26px 0 10px;font-size:18px;line-height:1.4;color:${C.ink}">${text}${count ? ` <span style="display:inline-block;background:${C.crit};color:#ffffff;font-size:13px;line-height:1.5;border-radius:99px;padding:0 9px">${count}</span>` : ''}</h2>`;
  const button = (path: string, text: string, style: string) => { const href = link(path); return href ? `<a href="${safe(href)}" style="display:inline-block;color:#ffffff;text-decoration:none;font-weight:700;border-radius:99px;${style}">${text}</a>` : ''; };

  const needs = m.needs.slice(0, NEEDS_SHOWN).map(x => table(`<tr><td style="background:#FCF3F0;border-radius:12px;padding:12px 14px">${table(`<tr>
<td align="${start}" style="font-size:15px;line-height:1.45;font-weight:700;color:${C.ink}">${tl(x.title)}<br><span style="font-size:13px;font-weight:400;color:${C.mute}">${tl(x.meta)}</span></td>
<td width="96" align="${end}" style="white-space:nowrap">${button(x.go, x.decide ? t('Decide', 'قرّر') : t('Open', 'افتح'), `background:${C.sun};font-size:13px;padding:9px 18px`)}</td></tr>`)}</td></tr>`, 'margin-bottom:8px')).join('');
  const over = m.needs.length - NEEDS_SHOWN;

  // Two in a row: that fits a phone as well as a desk.
  const cell = (x?: Morning['figures'][number]) => x ? `<td width="50%" valign="top" align="${start}" style="background:${C.soft};border-radius:12px;padding:12px 14px"><span style="font-size:20px;line-height:1.35;font-weight:700;color:${C.ink}">${tl(x.value)}</span><br><span style="font-size:13px;font-weight:700;color:${C.ink}">${tl(x.label)}</span><br><span style="font-size:12px;line-height:1.5;color:${TONE[x.tone]}">${tl(x.note)}</span></td>` : '<td width="50%"></td>';
  const figures = Array.from({ length: Math.ceil(m.figures.length / 2) }, (_, i) => table(`<tr>${cell(m.figures[i * 2])}<td width="8" style="font-size:0">&nbsp;</td>${cell(m.figures[i * 2 + 1])}</tr>`, 'margin-bottom:8px;table-layout:fixed')).join('');

  const most = Math.max(1, ...(m.visitors || []).map(x => x.value || 0));
  const bar = (x: { value: number | null }, i: number) => `<td valign="bottom" align="center" style="padding:0 3px;font-size:12px;line-height:1.6;font-weight:700;color:${C.ink}">${x.value === null ? '—' : x.value.toLocaleString('en-US')}<div style="height:${x.value ? Math.max(3, Math.round((x.value / most) * 72)) : 0}px;font-size:0;line-height:0;background:${i === 6 ? C.ocean : '#A9C6D3'};border-radius:4px 4px 0 0">&nbsp;</div></td>`;
  const chart = m.visitors ? `<p style="margin:16px 0 6px;font-size:13px;font-weight:700;color:${C.mute}">${t('Visitors, last 7 days', 'الزوار، آخر 7 أيام')}</p>${table(`<tr>${m.visitors.map(bar).join('')}</tr><tr>${m.visitors.map(x => `<td align="center" style="font-size:12px;line-height:1.8;color:${C.mute}">${tl(x.label)}</td>`).join('')}</tr>`, 'table-layout:fixed')}` : '';

  const rule = `border-top:1px solid ${C.line};padding:9px 0;`;
  const pill = (state: 'act' | 'watch') => `<span style="display:inline-block;white-space:nowrap;font-size:12px;font-weight:700;border-radius:99px;padding:3px 11px;${state === 'act' ? `color:${C.crit};background:#F7E3DF` : `color:${C.amber};background:#F6EBD3`}">${state === 'act' ? t('Act now', 'تصرّف الآن') : t('Watch', 'متابعة')}</span>`;
  const names = (label: string, list: L[]) => list.length ? `<tr><td colspan="2" align="${start}" style="${rule}font-size:14px;line-height:1.55;color:${C.ink}"><strong>${label}</strong><br>${list.map(tl).join(ar ? '، ' : ', ')}</td></tr>` : '';
  const depts = table(`${m.depts.map(x => `<tr><td align="${start}" style="${rule}font-size:14px;line-height:1.55;color:${C.ink}"><strong>${tl(x.name)}</strong><br>${tl(x.line)}</td><td width="110" valign="top" align="${end}" style="${rule}">${pill(x.state)}</td></tr>`).join('')}${names(t('On track', 'على المسار'), m.calm)}${names(tl(m.silent.label), m.silent.names)}`);

  const plan = m.plan.length ? table(m.plan.slice(0, 10).map(x => `<tr><td width="70" valign="top" align="${start}" style="padding:6px 0;font-size:14px;line-height:1.55;font-weight:700;color:${C.ocean}">${x.time || t('Today', 'اليوم')}</td><td align="${start}" style="padding:6px 0;font-size:14px;line-height:1.55;color:${C.ink}">${tl(x.title)}<br><span style="font-size:12px;color:${C.mute}">${tl(x.meta)}</span></td></tr>`).join('')) : `<p style="margin:0;font-size:14px;color:${C.mute}">${t('Nothing is dated today.', 'لا شيء مؤرخ اليوم.')}</p>`;

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t('Morning report', 'تقرير الصباح')}</title></head>
<body dir="${ar ? 'rtl' : 'ltr'}" style="margin:0;padding:0;background:#ECEAE4;font-family:${FONT};color:${C.ink}">
${table(`<tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;border-collapse:separate;background:#ffffff;border-radius:18px;overflow:hidden;font-family:${FONT}">
<tr><td align="${start}" bgcolor="${C.moss}" style="background:${C.moss};padding:26px 24px;border-radius:18px 18px 0 0;color:#ffffff">
<img src="${logo}" alt="Fujairah Adventures" height="42" style="display:block;height:42px;width:auto;border:0;color:#ffffff">
<p style="margin:20px 0 0;font-size:13px;color:#E9E4CF">${tl(m.date)}</p>
<h1 style="margin:2px 0 8px;font-size:28px;line-height:1.3;color:#ffffff">${t('Good morning', 'صباح الخير')}</h1>
<p style="margin:0;font-size:16px;line-height:1.55;color:#ffffff">${tl(m.summary)}</p></td></tr>
<tr><td align="${start}" style="padding:4px 24px 28px">
${m.needs.length ? h2(t('Needs you today', 'يحتاج إليك اليوم'), m.needs.length) + needs : ''}${over > 0 ? `<p style="margin:4px 0;font-size:13px;color:${C.mute}">${t(`And ${over} more on the dashboard.`, `و${over} غيرها في لوحة المتابعة.`)}</p>` : ''}
${figures || chart ? h2(t('Yesterday', 'أمس')) + figures + chart : ''}
${h2(t('Departments', 'الوحدات'))}${depts}
${h2(t('Today', 'اليوم'))}${plan}
<div style="text-align:center;margin-top:24px">${button('/dashboard', t('Open the dashboard', 'افتح لوحة المتابعة'), `background:${C.ocean};font-size:15px;padding:13px 34px`)}</div>
</td></tr>
<tr><td align="center" style="background:${C.soft};padding:16px 24px;font-size:12px;line-height:1.6;color:${C.mute};border-radius:0 0 18px 18px">${t('Sent to the General Manager every working day from 07:00. Mute "Morning report" under My Workspace, Announcements &amp; Alerts, to stop it.', 'يُرسل إلى المدير العام كل يوم عمل من الساعة 07:00. لإيقافه اكتم «تقرير الصباح» في مساحة عملي، الإعلانات والتنبيهات.')}</td></tr>
</table></td></tr>`)}
</body></html>`;
}
export const morningSubject = (m: Morning, lang: 'en' | 'ar') => lang === 'ar'
  ? (m.needs.length ? `تقرير الصباح: أمور تحتاج إليك اليوم ${m.needs.length}` : 'تقرير الصباح')
  : m.needs.length ? `Morning report: ${m.needs.length} ${m.needs.length === 1 ? 'matter needs' : 'matters need'} you today` : 'Morning report';
