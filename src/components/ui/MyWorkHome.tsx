'use client';

import { useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { reqGroup, isOverdue, holderOf, lastTouch, fmtAge, plural, STATUS_LABEL, catName } from './requestModel';
import s from './MyWorkHome.module.css';

/**
 * "My work today" — the personal home (research §C4, journey stages 1, 2, 7).
 * Answers three questions in order: what needs me, where are my own requests,
 * what did I finish. Every figure is computed from the user's real requests;
 * nothing is invented, and nothing here changes how a request moves — the
 * Review buttons open the existing Requests module.
 */
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function MyWorkHome({ showOverviewLink }: { showOverviewLink?: boolean }) {
  const { currentUser, requests, lang, setActiveModule } = useERP() as any;
  const ar = lang === 'ar';
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);

  const me = currentUser?.username || '';
  const myName = currentUser?.name || '';
  const first = (myName || me).split(' ')[0];

  const data = useMemo(() => {
    const all = (requests || []) as any[];
    const needsMe = all.filter(r => {
      const g = reqGroup(r);
      if (g === 'done') return false;
      if (r.managerApproval === 'Pending' && myName && r.managerName === myName) return true;
      return (r.assignedTo === me || r.assignedOfficer === me) && r.submittedBy !== me;
    });
    const rank = (r: any) => (isOverdue(r, now) ? 0 : (r.dueDate && String(r.dueDate).slice(0, 10) <= now.toISOString().slice(0, 10) ? 1 : 2));
    needsMe.sort((a, b) => rank(a) - rank(b) || lastTouch(a) - lastTouch(b));
    const mine = all.filter(r => r.submittedBy === me).sort((a, b) => lastTouch(b) - lastTouch(a));
    const today = now.toISOString().slice(0, 10);
    let approved = 0, returned = 0;
    for (const r of all) for (const h of (r.history || [])) {
      if (h.user !== me || String(h.date).slice(0, 10) !== today) continue;
      if (/approv|complet|resolv/i.test(h.action)) approved++;
      else if (/return|reject|correction/i.test(h.action)) returned++;
    }
    const submitted = mine.filter(r => String(r.date).slice(0, 10) === today).length;
    return { needsMe, rank, mine, approved, returned, submitted, late: needsMe.filter(r => isOverdue(r, now)).length };
  }, [requests, me, myName, now]);

  if (!currentUser) return null;

  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Dubai' }).format(now));
  const greet = ar ? (hour < 12 ? 'صباح الخير' : 'مساء الخير') : (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');
  const dateLine = ar
    ? `${DAYS_AR[now.getDay()]} ${now.getDate()} ${MONTHS_AR[now.getMonth()]} ${now.getFullYear()}`
    : `${DAYS_EN[now.getDay()]} ${now.getDate()} ${MONTHS_EN[now.getMonth()]} ${now.getFullYear()}`;
  const n = data.needsMe.length;
  const summary = n === 0
    ? (ar ? 'لا يوجد ما ينتظر إجراءك الآن.' : 'Nothing is waiting for your action right now.')
    : ar
      ? `لديك ${plural(n, 'ar', 'طلب واحد', 'طلبان', 'طلبات', 'طلبًا')} بانتظار إجرائك${data.late ? (data.late === 1 ? '، أحدها متأخر.' : data.late === 2 ? '، منها طلبان متأخران.' : `، منها ${plural(data.late, 'ar', '', '', 'طلبات متأخرة', 'طلبًا متأخرًا')}.`) : '.'}`
      : `${n} ${n === 1 ? 'request needs' : 'requests need'} your action${data.late ? `. ${data.late} ${data.late === 1 ? 'is' : 'are'} overdue.` : '.'}`;
  const openMine = data.mine.filter(r => reqGroup(r) !== 'done').length;
  const openReq = () => setActiveModule('requests');
  const urg = (r: any) => {
    const k = data.rank(r);
    return k === 0 ? { cls: s.dRed, t: ar ? 'متأخر' : 'Overdue' } : k === 1 ? { cls: s.dAmb, t: ar ? 'مطلوب اليوم' : 'Due today' } : { cls: s.dGry, t: ar ? 'جديد' : 'New' };
  };

  const initials = (name: string) => (name || '?').trim().charAt(0);
  const avatars = Array.from(new Set(data.needsMe.map(r => r.submittedName || r.submittedBy))).slice(0, 3);
  const extra = Math.max(0, new Set(data.needsMe.map(r => r.submittedName || r.submittedBy)).size - 3);
  const returnedMine = data.mine.filter(r => reqGroup(r) === 'returned').length;
  const AV = ['#A85622', '#005172', '#C6BC89'];
  const delay = (i: number) => ({ animationDelay: `${i * 60}ms` });

  return (
    <div className={s.wrap} dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'}>
      <div className={s.top}>
        <div className={s.titles}>
          <h1 className={s.greet}>{ar ? 'مرحبًا بعودتك' : 'Welcome back'}{first ? (ar ? '، ' : ', ') + first : ''}</h1>
          <p className={s.sub}>{greet} · {dateLine} · {summary}</p>
        </div>
        <div className={s.actions}>
          {showOverviewLink && <a href="#overview" className={s.pillGhost}>{ar ? 'لوحة المتابعة' : 'Overview'}</a>}
          <button type="button" className={s.pillPrimary} onClick={openReq}>{ar ? 'طلب جديد' : 'New request'}</button>
        </div>
      </div>

      <div className={s.grid}>
        <div className={s.col}>
          <section className={`${s.cd} ${s.hero}`} style={delay(0)} aria-labelledby="mw-h">
            <div className={s.rowBetween}>
              <h2 id="mw-h" className={s.heroLabel}>{ar ? 'بانتظار إجرائك' : 'Waiting for your action'}</h2>
              {data.late > 0 && <span className={`${s.chip} ${s.red}`}>{ar ? `${data.late} متأخر` : `${data.late} overdue`}</span>}
            </div>
            <span className={s.heroNum}>{n}</span>
            {avatars.length > 0 && (
              <div className={s.avatars} aria-label={ar ? 'مقدّمو الطلبات' : 'Requesters'}>
                {avatars.map((a, i) => <span key={a} className={s.av} style={{ background: AV[i % 3], color: i === 2 ? '#22201A' : '#fff' }} title={a}>{initials(a)}</span>)}
                {extra > 0 && <span className={s.av} style={{ background: '#fff', color: '#22201A' }}>+{extra}</span>}
              </div>
            )}
            <button type="button" className={s.heroBtn} onClick={openReq} disabled={n === 0}>{n === 0 ? (ar ? 'لا يوجد ما يُراجَع' : 'Nothing to review') : (ar ? 'ابدأ المراجعة' : 'Start reviewing')}</button>
          </section>
          <section className={s.cd} style={delay(1)} aria-labelledby="mw-o">
            <h2 id="mw-o" className={s.label}>{ar ? 'طلباتي المفتوحة' : 'My open requests'}</h2>
            <div className={s.bigLine}><span className={s.big}>{openMine}</span>{returnedMine > 0 && <span className={`${s.chip} ${s.blu}`}>{ar ? `${returnedMine} معاد إليك` : `${returnedMine} back with you`}</span>}</div>
            <button type="button" className={s.link} onClick={openReq}>{ar ? 'تابِع طلباتك' : 'Track your requests'}</button>
          </section>
        </div>

        <section className={s.cd} style={delay(2)} aria-labelledby="mw-q">
          <div className={s.rowBetween}>
            <h2 id="mw-q" className={s.h2}>{ar ? 'يحتاج إجراءك' : 'Needs your action'}</h2>
            <span className={s.hint}>{ar ? 'المتأخر أولًا' : 'Overdue first'}</span>
          </div>
          {n === 0 ? (
            <div className={s.empty}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#4B471A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8 12l3 3 5-6" /></svg>
              <strong>{ar ? 'لا يوجد ما ينتظر إجراءك الآن' : 'Nothing needs your action right now'}</strong>
              <p>{ar ? 'ستظهر هنا الطلبات التي تحتاج اعتمادك أو تنفيذك فور وصولها.' : 'Requests that need your approval or action appear here as soon as they arrive.'}</p>
            </div>
          ) : (
            <ul className={s.list}>
              {data.needsMe.slice(0, 6).map(r => {
                const u = urg(r);
                return (
                  <li key={r.id} className={s.row}>
                    <span className={`${s.dot} ${u.cls}`} aria-hidden="true" />
                    <div className={s.rowMain}>
                      <span className={s.rowTitle}>{r.title}</span>
                      <span className={s.meta}><span className={s.urg}>{u.t}</span> · {catName(r.category || r.type, ar)} · <bdi>{r.id}</bdi> · {r.submittedName} · {fmtAge(lastTouch(r), now, ar)}</span>
                    </div>
                    <button type="button" className={s.btn} onClick={openReq}>{ar ? 'راجِع' : 'Review'}</button>
                  </li>
                );
              })}
              {n > 6 && <li className={s.more}><button type="button" className={s.link} onClick={openReq}>{ar ? `عرض كل الطلبات (${n})` : `Show all ${n} requests`}</button></li>}
            </ul>
          )}
        </section>

        <div className={s.bottom}>
          <section className={s.cd} style={delay(3)} aria-labelledby="mw-m">
            <div className={s.rowBetween}>
              <h2 id="mw-m" className={s.h2}>{ar ? 'طلباتي' : 'My requests'}</h2>
              <button type="button" className={s.link} onClick={openReq}>{ar ? 'الكل' : 'All'}</button>
            </div>
            {data.mine.length === 0 ? (
              <p className={s.hint}>{ar ? 'لم تقدّم أي طلب بعد. تظهر طلباتك هنا مع حالة كل منها وعند من هو.' : 'You have not submitted a request yet. Your requests appear here with their status and who has them.'}</p>
            ) : (
              <ul className={s.list}>
                {data.mine.slice(0, 3).map(r => {
                  const g = reqGroup(r);
                  return (
                    <li key={r.id} className={s.mineRow}>
                      <span className={s.rowTitleSm}>{r.title}</span>
                      <span className={s.meta}>{g === 'done' ? (ar ? 'اكتمل' : 'Complete') : (ar ? 'عند: ' : 'With: ') + holderOf(r)}</span>
                      <span className={`${s.chip} ${s[STATUS_LABEL[g].cls]}`}>{ar ? STATUS_LABEL[g].ar : STATUS_LABEL[g].en}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section className={s.cd} style={delay(4)} aria-labelledby="mw-d">
            <h2 id="mw-d" className={s.h2}>{ar ? 'ما أنجزته اليوم' : 'Done today'}</h2>
            <div className={s.done}>
              <div><b>{data.approved}</b><span>{ar ? 'اعتمدتها' : 'Approved'}</span></div>
              <div><b>{data.returned}</b><span>{ar ? 'أعدتها' : 'Returned'}</span></div>
              <div><b>{data.submitted}</b><span>{ar ? 'قدّمتها' : 'Submitted'}</span></div>
            </div>
            <span className={s.hint}>{ar ? 'من سجل إجراءاتك اليوم.' : 'From your actions today.'}</span>
          </section>
        </div>
      </div>
    </div>
  );
}
