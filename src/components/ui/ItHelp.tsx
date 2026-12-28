'use client';

import { useState } from 'react';
import type { DeptMine } from '@/lib/dept-dash/mine';
import { navigateTo } from '@/lib/erp-routes';
import type { StaffService } from '@/lib/it-staff-help';
import { suggestArticles } from '@/lib/it-service-desk';
import { Icon, RowText } from './DeptParts';
import { guideAnswer, helpedText, useGuides } from './useGuides';

/* The two cards every employee gets on the IT page: is it working now, and solve it yourself. */

const SERVICES = 5, GUIDES = 4;
export const STATE_WORDS: Record<StaffService['state'], [string, string]> = { Down: ['Down', 'متوقفة'], Slow: ['Slow', 'بطيئة'], Maintenance: ['Maintenance', 'صيانة'], Planned: ['Planned', 'مخطط'], Working: ['Working', 'تعمل'] };
const PILL: Record<StaffService['state'], string> = { Down: 'h-redp', Slow: 'h-sunp', Maintenance: '', Planned: 'h-gryp', Working: 'h-mossp' };
const DOT: Record<StaffService['state'], string> = { Down: 'red', Slow: 'amb', Maintenance: 'blu', Planned: 'blu', Working: 'grn' };

export function serviceNote(service: StaffService, today: string, ar: boolean): string {
  const show = (date: Date, zone: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(ar ? 'ar-AE-u-nu-latn' : 'en-GB', { timeZone: zone, ...options }).format(date);
  const day = { day: 'numeric', month: 'short' } as const;
  if (service.state === 'Working') return ar ? 'لا مشكلة معروفة' : 'No problem known';
  if (service.state === 'Planned') {
    const [from, to] = [service.from || '', service.to || ''], d = (value: string) => show(new Date(`${value.slice(0, 10)}T12:00:00Z`), 'UTC', day), t = (value: string) => value.slice(11, 16);
    const end = !to ? '' : to.slice(0, 10) === from.slice(0, 10) ? t(to) : `${d(to)}${t(to) ? `، ${t(to)}`.replace('،', ar ? '،' : ',') : ''}`;
    return ar ? `عمل مخطط يوم ${d(from)}${t(from) ? `، ${t(from)}` : ''}${end ? ` إلى ${end}` : ''}` : `Planned work on ${d(from)}${t(from) ? `, ${t(from)}` : ''}${end ? ` to ${end}` : ''}`;
  }
  const at = service.since ? new Date(service.since) : null, same = at && at.toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' }) === today;
  const since = at ? `${ar ? 'منذ' : 'since'} ${show(at, 'Asia/Dubai', same ? { hour: '2-digit', minute: '2-digit', hour12: false } : day)}` : '';
  return [service.note || (ar ? 'يعمل فريق تقنية المعلومات عليها' : 'IT is working on it'), since].filter(Boolean).join(' · ');
}

export default function ItHelp({ help, support, today, ar }: { help: NonNullable<DeptMine['help']>; /** The catalogue service a request to IT starts with. */ support?: string; today: string; ar: boolean }) {
  const t = (en: string, a: string) => (ar ? a : en);
  const { services, guides } = help;
  const [all, setAll] = useState(false);
  const [find, setFind] = useState('');
  const { reading, answers, failed, toggle, answer } = useGuides();
  const count = (state: StaffService['state']) => services.filter(s => s.state === state).length;
  const down = count('Down'), slow = count('Slow'), asked = find.trim().toLowerCase();
  // A word of two letters is too short for the word search, so the titles are read too.
  const found = !asked ? guides : [...new Set([...suggestArticles(find, guides, 20), ...guides.filter(g => `${g.title} ${g.category} ${g.tags}`.toLowerCase().includes(asked))])];
  const tried = guides.filter(g => answers[g.id] === false).map(g => g.title);
  const go = () => navigateTo(`/requests?mine=1${support ? `&service=${encodeURIComponent(support)}` : '&new=1'}${tried.length ? `&tried=${encodeURIComponent(tried.join('; '))}` : ''}`);
  return <section className="h-r2 h-help" aria-label={t('Help from IT', 'مساعدة تقنية المعلومات')}>
    <article className="h-card">
      <header className="h-nh"><h2>{t('Is it working now?', 'هل تعمل الآن؟')}</h2>
        {services.length > 0 && <span className={`h-pill ${down ? 'h-redp' : slow ? 'h-sunp' : 'h-mossp'}`}>{down ? t(`${down} down`, `متوقفة: ${down}`) : slow ? t(`${slow} slow`, `بطيئة: ${slow}`) : t('No problem', 'لا مشكلة')}</span>}</header>
      {services.length ? <ul className={`h-dl ${all ? 'h-all' : ''}`}>{(all ? services : services.slice(0, SERVICES)).map(s => <li key={s.id}><span className={`h-dot h-d-${DOT[s.state]}`} aria-hidden="true" /><RowText title={s.name} meta={serviceNote(s, today, ar)} /><span className={`h-pill ${PILL[s.state]}`}>{t(...STATE_WORDS[s.state])}</span></li>)}</ul>
        : <p className="h-mute">{t('IT has not listed its services yet.', 'لم تُدرج تقنية المعلومات خدماتها بعد.')}</p>}
      {services.length > SERVICES && <button type="button" className="h-link" onClick={() => setAll(!all)}>{all ? t('Show less', 'عرض أقل') : t(`All ${services.length} services`, `كل الخدمات (${services.length})`)}</button>}
    </article>
    <article className="h-card">
      <header className="h-nh"><h2>{t('Solve it yourself', 'حلّها بنفسك')}</h2></header>
      {guides.length ? <>
        <label className="h-find"><Icon name="search" size={16} /><input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder={t('What is the problem?', 'ما المشكلة؟')} aria-label={t('Search the guides', 'البحث في الأدلة')} /></label>
        {found.length ? <ul className="h-dl h-all">{found.slice(0, GUIDES).map(g => {
          const open = reading === g.id, solved = answers[g.id];
          return <li key={g.id}><span className="h-dot h-d-blu" aria-hidden="true" /><RowText title={g.title} meta={[g.category, helpedText(g, ar)].filter(Boolean).join(' · ')} />
            <button type="button" className="h-wb" aria-expanded={open} aria-label={`${open ? t('Close', 'إغلاق') : t('Read', 'اقرأ')}: ${g.title}`} onClick={() => toggle(g)}>{open ? t('Close', 'إغلاق') : t('Read', 'اقرأ')}</button>
            {open && <div className="h-guide"><p className="h-body" dir="auto">{g.body}</p><p className="h-ask" role="status">{guideAnswer(solved, ar)}{failed === g.id ? ` ${t('Your answer could not be saved.', 'تعذّر حفظ إجابتك.')}` : ''}
              {solved === undefined && <><button type="button" className="h-wb" onClick={() => void answer(g, true)}>{t('Yes', 'نعم')}</button><button type="button" className="h-wb" onClick={() => void answer(g, false)}>{t('No', 'لا')}</button></>}</p></div>}</li>;
        })}</ul> : <p className="h-mute" role="status">{t('No guide for this yet. Ask IT.', 'لا يوجد دليل لهذا بعد. اسأل تقنية المعلومات.')}</p>}
        {found.length > GUIDES && <p className="h-mute">{t(`${found.length - GUIDES} more. Write a word to find them.`, `المزيد: ${found.length - GUIDES}. اكتب كلمة للبحث.`)}</p>}
      </> : <p className="h-mute">{t('IT has not written a guide for everybody yet.', 'لم تكتب تقنية المعلومات دليلًا للجميع بعد.')}</p>}
      <footer className="h-askit"><span className="h-mute">{t('Not solved? Your request to IT says which guide you tried.', 'لم تُحل؟ سيذكر طلبك الدليل الذي جرّبته.')}</span><button type="button" className="h-btn" onClick={go}>{t('Ask IT', 'اطلب من تقنية المعلومات')}</button></footer>
    </article>
  </section>;
}
