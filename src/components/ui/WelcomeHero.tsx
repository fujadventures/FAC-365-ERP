'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import styles from './WelcomeHero.module.css';

/**
 * Welcome band for the home dashboard, built on the website's homepage glass:
 * dark glass (glass/dark #1F1C1461, border/on-dark #FFFFFF29) and light glass
 * pills (glass/light #FFFFFF24, border/glass #FFFFFF52), blur 12px, over a
 * Fujairah scene. Every number comes from the user's own requests — nothing
 * is invented; with no records the band says so.
 */
const DONE = new Set(['Completed', 'Approved', 'Rejected', 'Resolved', 'Closed', 'Cancelled', 'Done']);

function weekStart(d: Date) {
  const x = new Date(d); const day = (x.getDay() + 6) % 7; // Monday = 0
  x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - day); return x;
}

export default function WelcomeHero() {
  const { currentUser, requests, lang, setActiveModule } = useERP() as any;
  const ar = lang === 'ar';
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);

  const me = currentUser?.username || '';
  const myName = currentUser?.name || '';
  const stats = useMemo(() => {
    const mine = (requests || []).filter((r: any) =>
      r.assignedTo === me || r.assignedOfficer === me ||
      (r.managerApproval === 'Pending' && myName && r.managerName === myName));
    const open = mine.filter((r: any) => !DONE.has(r.status));
    const ws = weekStart(now).getTime();
    const doneWeek = mine.filter((r: any) => {
      if (!DONE.has(r.status)) return false;
      const d = r.resolvedDate || (r.history && r.history.length ? r.history[r.history.length - 1].date : null);
      return d ? new Date(d).getTime() >= ws : false;
    });
    const today = now.toISOString().slice(0, 10);
    const dueToday = open.filter((r: any) => r.dueDate && String(r.dueDate).slice(0, 10) <= today).length;
    const total = open.length + doneWeek.length;
    return { open: open.length, doneWeek: doneWeek.length, dueToday, pct: total ? Math.round((doneWeek.length / total) * 100) : null };
  }, [requests, me, myName, now]);

  /* Celebrate when the last open item is finished, once per day. */
  const [party, setParty] = useState(false);
  const prevOpen = useRef<number | null>(null);
  useEffect(() => {
    const key = 'fac_celebrated_' + now.toISOString().slice(0, 10) + '_' + me;
    let seen = false; try { seen = !!localStorage.getItem(key); } catch {}
    const allClear = stats.open === 0 && stats.doneWeek > 0;
    if (allClear && !seen) {
      setParty(true); try { localStorage.setItem(key, '1'); } catch {}
      const t = setTimeout(() => setParty(false), 2600); prevOpen.current = stats.open; return () => clearTimeout(t);
    }
    prevOpen.current = stats.open;
  }, [stats.open, stats.doneWeek, me, now]);

  if (!currentUser) return null;
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Dubai' }).format(now));
  const first = /^super\b/i.test(myName) ? myName : (myName.split(' ')[0] || myName);
  const greet = ar ? (hour < 12 ? 'صباح الخير' : 'مساء الخير') : (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');
  const dateStr = new Intl.DateTimeFormat(ar ? 'ar-AE-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Dubai' }).format(now);
  const line = stats.open > 0
    ? (ar ? `لديك ${stats.open} ${stats.open === 1 ? 'طلب ينتظرك' : 'طلبات تنتظرك'}${stats.dueToday ? ` — ${stats.dueToday} مستحق اليوم` : ''}.` : `${stats.open} ${stats.open === 1 ? 'request is' : 'requests are'} waiting for you${stats.dueToday ? ` — ${stats.dueToday} due today` : ''}.`)
    : stats.doneWeek > 0
      ? (ar ? 'أنهيت كل ما عليك. أحسنت.' : 'You have cleared everything on your list. Well done.')
      : (ar ? 'لا طلبات بانتظارك الآن.' : 'Nothing is waiting for you right now.');
  const pct = stats.pct;
  const C = 2 * Math.PI * 34;

  return (
    <section className={styles.hero} dir={ar ? 'rtl' : 'ltr'} aria-label={ar ? 'ملخص يومك' : 'Your day'}>
      <div className={styles.scene} aria-hidden="true" />
      <div className={styles.inner}>
        <div className={`${styles.glassDark} ${styles.greet}`}>
          <p className={styles.date}>{dateStr}</p>
          <h2 className={styles.title}>{greet}{first ? (ar ? `، ${first}` : `, ${first}`) : ''}</h2>
          <p className={styles.line}>{line}</p>
          <div className={styles.pills}>
            <button type="button" className={styles.pill} onClick={() => setActiveModule('requests')}>
              <b>{stats.open}</b><span>{ar ? 'مفتوحة' : 'Open'}</span>
            </button>
            <button type="button" className={styles.pill} onClick={() => setActiveModule('requests')}>
              <b>{stats.dueToday}</b><span>{ar ? 'مستحقة اليوم' : 'Due today'}</span>
            </button>
            <span className={styles.pill}>
              <b>{stats.doneWeek}</b><span>{ar ? 'أُنجزت هذا الأسبوع' : 'Done this week'}</span>
            </span>
          </div>
        </div>
        <div className={`${styles.glassDark} ${styles.progress}`}>
          <svg viewBox="0 0 80 80" width="88" height="88" role="img" aria-label={ar ? `تقدّم الأسبوع ${pct ?? 0}%` : `Week progress ${pct ?? 0}%`}>
            <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="8" />
            <circle cx="40" cy="40" r="34" fill="none" stroke="#E0894A" strokeWidth="8" strokeLinecap="round"
              strokeDasharray={C} strokeDashoffset={C * (1 - (pct ?? 0) / 100)} transform="rotate(-90 40 40)" className={styles.ring} />
            <text x="40" y="46" textAnchor="middle" className={styles.ringText}>{pct === null ? '—' : `${pct}%`}</text>
          </svg>
          <div>
            <p className={styles.progTitle}>{ar ? 'تقدّم الأسبوع' : 'This week'}</p>
            <p className={styles.progSub}>{pct === null
              ? (ar ? 'يبدأ العدّ مع أول طلب يصلك' : 'Starts counting with your first request')
              : (ar ? `${stats.doneWeek} من ${stats.doneWeek + stats.open} منجزة` : `${stats.doneWeek} of ${stats.doneWeek + stats.open} finished`)}</p>
          </div>
        </div>
      </div>
      {party && (
        <div className={styles.party} aria-live="polite">
          <span className={styles.partyMsg}>{ar ? 'أنهيت كل مهامك' : 'All done'}</span>
          {Array.from({ length: 28 }).map((_, i) => <i key={i} style={{ ['--i' as any]: i }} />)}
        </div>
      )}
    </section>
  );
}
