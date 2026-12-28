'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import type { HomeData } from '@/lib/home-dashboard';
import { navigateTo } from '@/lib/erp-routes';
import { CALENDARS, canOpen } from '@/lib/can-open';
import { DEPT_HOME } from './DeptHome';
import { HeadMenu, Icon as PartIcon, ICONS, type IconName } from './DeptParts';
import CentreToday from './CentreToday';
import { centreCsv } from '@/lib/dept-dash/centre-csv';
import type { CentreData } from '@/lib/dept-dash/centre';
import DecisionDialog, { RESULT_AR, type Deciding } from './DecisionDialog';
import { keepNames } from '@/i18n/sentence-case';
import type { FeedItem } from '@/lib/workspace-server';
import { workCounts } from '@/lib/workspace-rules';
import { useWorkspace } from '../modules/workspace/useWorkspace';
import { reqGroup, isOverdue, holderOf, lastTouch, fmtAge, STATUS_LABEL, deptName, catName, type ReqGroup } from './requestModel';

/**
 * Home dashboard (design: design-previews/home-dashboard-apple.html, signed
 * off 19 Dec 2026). Every figure comes from records in the system: requests
 * from the client store, budgets / purchase orders / deadlines / HR and asset
 * approvals from /api/dashboard/home. A decision that needs only a yes or a
 * reason is taken here; other buttons open the module where the work is done.
 */
const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const NO_WORK = { today: '', items: [] as FeedItem[] };
const PART_C: Record<string, string> = { pending: '#9A6B0F', returned: '#005172', progress: '#4B471A' };

const money = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : n.toLocaleString('en-US');
/** Unfilled template fields such as {{subjectLine}} are hidden, not shown raw. */
const clean = (x: unknown) => String(x ?? '').replace(/\{\{[^}]*\}\}/g, '').replace(/[\s:·-]+$/, '').trim();
/** Unit label: request records use ids ("finance"), budgets use names ("Finance"). */
const unitName = (c: string, ar: boolean) => { const a = deptName(c, true); const a2 = deptName(c.toLowerCase(), true); return ar ? (a !== c ? a : a2 !== c.toLowerCase() ? a2 : c) : c.charAt(0).toUpperCase() + c.slice(1); };
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
const pctLabel = (a: number, b: number) => { const p = pct(a, b); return b <= 0 ? '—' : p > 0 && p < 0.1 ? '<0.1%' : `${p.toFixed(p < 10 && p > 0 ? 1 : 0)}%`; };

function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
const I = {
  cal: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',
  file: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5zM14 3v5h5',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  inbox: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6l2-8z',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  swap: 'M7 7h13l-4-4M17 17H4l4 4',
  chart: 'M5 20V10M12 20V4M19 20v-7',
  check: 'M5 12l5 5 9-10',
  info: 'M12 8v4M12 16h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
};

export default function HomeDashboard({ canSeeCentre }: { canSeeCentre: boolean }) {
  const { currentUser, requests, lang, setActiveModule, erpSettings } = useERP() as any;
  const ar = lang === 'ar';
  const t = (en: string, a: string) => (ar ? a : en);
  const me = currentUser?.username || '';
  const myName = currentUser?.name || '';
  useMemo(() => keepNames([myName, 'Fujairah Adventures']), [myName]); // a person's name keeps its capitals in headings
  const myDept = currentUser?.dept || '';

  const work = useWorkspace('planner', NO_WORK);
  const [now, setNow] = useState(() => new Date());
  const [scope, setScope] = useState<'unit' | 'centre'>(canSeeCentre ? 'centre' : 'unit');
  const [period, setPeriod] = useState<'month' | 'quarter'>('month');
  const [filter, setFilter] = useState<ReqGroup | 'late' | null>(null);
  const [alertOpen, setAlertOpen] = useState(true);
  const [home, setHome] = useState<HomeData | null>(null);
  const [homeError, setHomeError] = useState('');
  const [deciding, setDeciding] = useState<Deciding | null>(null);
  const [said, setSaid] = useState('');
  const [reload, setReload] = useState(0);
  // The whole centre today. While it cannot be read, the page keeps its older top.
  const [centre, setCentre] = useState<CentreData | null>(null);
  const [centreError, setCentreError] = useState(false);
  const [details, setDetails] = useState(false);

  useEffect(() => { const id = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(id); }, []);
  useEffect(() => {
    let live = true;
    setHomeError('');
    fetch('/api/dashboard/home', { credentials: 'same-origin', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(d => { if (live) setHome(d); })
      .catch(() => { if (live) setHomeError(t('Budget, deadline and approval figures could not be loaded.', 'تعذّر تحميل أرقام الميزانية والمواعيد والاعتمادات.')); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload]);
  useEffect(() => {
    if (!canSeeCentre) return;
    let live = true;
    fetch('/api/dashboard/centre', { credentials: 'same-origin', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(d => { if (!Array.isArray(d?.depts)) throw new Error('No centre data'); if (live) { setCentre(d); setCentreError(false); } })
      .catch(() => { if (live) setCentreError(true); });
    return () => { live = false; };
  }, [reload, canSeeCentre]);
  // The page may stand open on a desk all day.
  useEffect(() => { if (!canSeeCentre) return; const id = setInterval(() => { if (!document.hidden) setReload(x => x + 1); }, 5 * 60000); return () => clearInterval(id); }, [canSeeCentre]);
  const refresh = useCallback(() => { setNow(new Date()); setReload(x => x + 1); void work.reload(); }, [work.reload]);

  const v = useMemo(() => {
    const allReq = (requests || []) as any[];
    const all = allReq.filter(r => scope === 'centre' || r.targetDept === myDept || r.submittedDept === myDept);
    const open = all.filter(r => reqGroup(r) !== 'done');
    const parts = { pending: 0, returned: 0, progress: 0 } as Record<string, number>;
    for (const r of open) parts[reqGroup(r)]++;
    const late = open.filter(r => isOverdue(r, now));

    const mine = allReq.filter(r => r.submittedBy === me).sort((a, b) => lastTouch(b) - lastTouch(a));
    const today = now.toISOString().slice(0, 10);
    const submittedToday = mine.filter(r => String(r.date).slice(0, 10) === today).length;
    // Period charts
    const spanDays = period === 'month' ? 30 : 91;
    const from = now.getTime() - spanDays * 864e5;
    const approvalDays: number[] = [];
    for (const r of all) {
      const start = Date.parse(r.date || '');
      const done = (r.history || []).find((h: any) => /approv/i.test(h.action));
      const end = done ? Date.parse(done.date) : NaN;
      if (Number.isFinite(start) && Number.isFinite(end) && end >= from) approvalDays.push((end - start) / 864e5);
    }
    const avg = approvalDays.length ? approvalDays.reduce((a, b) => a + b, 0) / approvalDays.length : null;
    const buckets: { label: string; lo: number; hi: number; sub: number; done: number }[] = [];
    if (period === 'month') {
      for (let i = 7; i >= 0; i--) { const hi = now.getTime() - i * 7 * 864e5, lo = hi - 7 * 864e5, d = new Date(lo); buckets.push({ label: `${d.getDate()} ${(ar ? MONTH_AR : MONTH_EN)[d.getMonth()]}`, lo, hi, sub: 0, done: 0 }); }
    } else {
      for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1), e = new Date(now.getFullYear(), now.getMonth() - i + 1, 1); buckets.push({ label: (ar ? MONTH_AR : MONTH_EN)[d.getMonth()], lo: d.getTime(), hi: e.getTime(), sub: 0, done: 0 }); }
    }
    for (const r of all) { const ts = Date.parse(r.date || ''), rd = Date.parse(r.resolvedDate || ''); for (const b of buckets) { if (ts >= b.lo && ts < b.hi) b.sub++; if (rd >= b.lo && rd < b.hi) b.done++; } }
    const mx = Math.max(1, ...buckets.map(b => Math.max(b.sub, b.done)));
    const best = buckets.reduce((m, b) => (b.done > m.done ? b : m), buckets[0]);

    const loadMap = new Map<string, { open: number; late: number }>();
    for (const r of open) { const k = scope === 'centre' ? (r.targetDept || '—') : holderOf(r); const x = loadMap.get(k) || { open: 0, late: 0 }; x.open++; if (isOverdue(r, now)) x.late++; loadMap.set(k, x); }
    const load = [...loadMap.entries()].sort((a, b) => b[1].open - a[1].open).slice(0, 6);
    const typeMap = new Map<string, number>();
    for (const r of all) if (Date.parse(r.date || '') >= from) { const k = r.category || r.type || '—'; typeMap.set(k, (typeMap.get(k) || 0) + 1); }
    const types = [...typeMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const items = open.filter(r => !filter || (filter === 'late' ? isOverdue(r, now) : reqGroup(r) === filter)).sort((a, b) => lastTouch(a) - lastTouch(b));
    return { all, open, parts, late, mine, submittedToday, avg, buckets, mx, best, load, types, items };
  }, [requests, scope, period, filter, me, myName, myDept, now, ar]);

  // What waits for this person: the same list as Approvals and its badge, so the numbers cannot differ.
  const { today } = work.data;
  const counts = workCounts(work.data.items, today);
  const waiting = work.data.items.filter(item => item.approval && item.state !== 'Done');
  const decisions = waiting.filter(item => item.id.startsWith('approval:'));
  // A colleague who asks for more time, or an older request: decided on its own page, not in Approvals.
  const others = waiting.filter(item => !decisions.includes(item));
  const decidedToday = work.data.items.filter(item => item.approval && item.doneOn === today).length;
  const known = !work.loading && !work.error;
  const figure = (n: number) => known ? n : '—';

  if (!currentUser) return null;

  // ---------- derived text ----------
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Dubai' }).format(now));
  const greet = ar ? (hour < 12 ? 'صباح الخير' : 'مساء الخير') : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const dateLine = ar ? `${DAY_AR[now.getDay()]} ${now.getDate()} ${MONTH_AR[now.getMonth()]} ${now.getFullYear()}` : `${DAY_EN[now.getDay()]} ${now.getDate()} ${MONTH_LONG[now.getMonth()]} ${now.getFullYear()}`;
  const nMe = decisions.length;
  const summary = !known ? '' : nMe === 0 ? t('Nothing is waiting for your decision right now.', 'لا يوجد ما ينتظر قرارك الآن.') : ar ? `لديك ${nMe} بانتظار قرارك.` : `${nMe} ${nMe === 1 ? 'item waits' : 'items wait'} for your decision.`;
  const asOf = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const fy = home?.fiscalYear || Number(erpSettings?.fiscalYear) || now.getFullYear();
  const budget = home?.budget;
  const deadlines = home?.deadlines || [];
  const soon = deadlines.filter(d => d.days <= 3);
  const lateByDept = [...new Set(v.late.map(r => r.targetDept).filter(Boolean))];
  const urgent = v.late.length + (soon.length ? 1 : 0);
  const openMine = v.mine.filter(r => reqGroup(r) !== 'done');
  const returnedMine = openMine.filter(r => reqGroup(r) === 'returned').length;
  const stLabel = (g: ReqGroup) => (ar ? STATUS_LABEL[g].ar : STATUS_LABEL[g].en);
  const go = (m: string) => { if (m.startsWith('/')) navigateTo(m); else setActiveModule(m); };
  /* Quick actions: only pages this person can open, topped up to six from their own department. */
  const deptIds = Object.keys(DEPT_HOME).filter(id => canOpen(currentUser, id));
  const myUnit = canSeeCentre ? undefined : deptIds[0];
  const calendarGo = canSeeCentre ? CALENDARS.administration : myUnit && CALENDARS[myUnit];
  const quick = [
    { en: 'New request', ar: 'طلب جديد', go: '/requests?new=1', icon: I.plus },
    { en: 'Approvals', ar: 'الاعتمادات', go: 'approvals-inbox', icon: I.inbox },
    { en: 'Official letter', ar: 'خطاب رسمي', go: '/administration/outgoing', icon: I.mail },
    { en: 'Budget transfer', ar: 'مناقلة ميزانية', go: 'budget-management', icon: I.swap },
    { en: 'Reports', ar: 'التقارير', go: 'reports', icon: I.chart },
    ...(calendarGo ? [{ en: 'Calendar', ar: 'التقويم', go: calendarGo, icon: I.cal }] : []),
    ...(myUnit ? DEPT_HOME[myUnit].actions.map(a => ({ en: a.label.en, ar: a.label.ar, go: a.go, icon: ICONS[a.icon] })) : []),
  ].filter((q, i, all) => canOpen(currentUser, q.go) && all.findIndex(x => x.go === q.go) === i).slice(0, 6);
  /* On the centre page the actions of the whole centre; the older ones stay below, under Show. */
  const centreQuick = ([
    [t('Approvals', 'الاعتمادات'), 'ticket', 'approvals-inbox'], [t('Incidents', 'الحوادث'), 'alert', '/destination/incidents'], [t('Events', 'الفعاليات'), 'cal', '/events/all'],
    [t('Budget', 'الميزانية'), 'cash', 'budget-management'], [t('Official letter', 'خطاب رسمي'), 'mail', '/administration/outgoing'], [t('Reports', 'التقارير'), 'chart', 'reports'],
  ] as [string, IconName, string][]).filter(q => canOpen(currentUser, q[2])).map(([label, icon, to]) => ({ label, icon, run: () => go(to) }));
  const toTable = (f: ReqGroup | 'late' | null) => { setFilter(f); document.getElementById('home-oldest')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  // Departments at a glance: open / overdue requests per unit + budget.
  const deptRows = (() => {
    if (!canSeeCentre || scope !== 'centre') return [];
    // Requests carry a unit id ("finance"), budgets a unit name ("Finance"): one key for both.
    const m = new Map<string, { name: string; open: number; late: number; allocated: number; spent: number }>();
    const get = (k: string) => { const key = k.trim().toLowerCase(); const x = m.get(key) || { name: k, open: 0, late: 0, allocated: 0, spent: 0 }; if (/^[A-Z]/.test(k)) x.name = k; m.set(key, x); return x; };
    for (const r of v.open) if (r.targetDept) { const x = get(r.targetDept); x.open++; if (isOverdue(r, now)) x.late++; }
    for (const b of budget?.byDept || []) { const x = get(b.dept); x.allocated += b.allocated; x.spent += b.spent; }
    return [...m.values()].sort((a, b) => b.late - a.late || b.open - a.open || b.allocated - a.allocated).slice(0, 5);
  })();
  const atRisk = deptRows.filter(d => d.late > 0 || pct(d.spent, d.allocated) > 90).length;

  // Runway: open requests from submission to today + deadlines ahead.
  const runway = (() => {
    const start = new Date(now.getFullYear(), now.getMonth() - 5, 1).getTime();
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 15).getTime();
    const x = (ts: number) => Math.min(100, Math.max(0, ((ts - start) / (end - start)) * 100));
    const months = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 5 + i, 1));
    const rows = v.open.slice().sort((a, b) => Date.parse(a.date || '') - Date.parse(b.date || '')).slice(0, 4).map(r => {
      const s0 = Date.parse(r.date || ''); const late = isOverdue(r, now);
      return { key: r.id, title: r.id, sub: `${clean(r.title)} · ${holderOf(r)}`, l: x(s0), w: x(now.getTime()) - x(s0), late, kind: 'bar' as const, label: `${late ? t('Overdue', 'متأخر') : t('Waiting', 'بانتظار')} · ${Math.floor((now.getTime() - s0) / 864e5)} ${t('d', 'ي')}` };
    });
    const dl = deadlines.slice(0, 4).map(d => ({ key: d.date + d.source + d.title, title: d.source || d.title, sub: `${d.title}${d.dept ? ' · ' + d.dept : ''}`, l: x(Date.parse(d.date + 'T12:00:00')), w: 0, late: false, kind: 'dot' as const, label: `${t('Due', 'الاستحقاق')} ${Number(d.date.slice(8))} ${(ar ? MONTH_AR : MONTH_EN)[Number(d.date.slice(5, 7)) - 1]}` }));
    return { months, x, rows: [...rows, ...dl], today: x(now.getTime()) };
  })();

  // Calendar: 3 weeks starting on the Sunday of last week.
  const calDays = (() => {
    const s0 = new Date(now); s0.setDate(now.getDate() - now.getDay() - 7);
    const marks = new Map((home?.calendar || []).map(c => [c.date, c]));
    return Array.from({ length: 21 }, (_, i) => { const d = new Date(s0); d.setDate(s0.getDate() + i); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return { d, iso, mark: marks.get(iso), today: d.toDateString() === now.toDateString(), past: d < now && d.toDateString() !== now.toDateString() }; });
  })();

  const save = (text: string, name: string) => {
    const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}-${now.toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const exportCsv = () => {
    const head = ['Reference', 'Request', 'With', 'Status', 'Last action'];
    const lines = v.items.map(r => [r.id, clean(r.title), holderOf(r), stLabel(reqGroup(r)), fmtAge(lastTouch(r), now, false)].map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','));
    save([head.join(','), ...lines].join('\n'), 'open-requests');
  };

  const totalOpen = v.open.length;
  const C = 2 * Math.PI * 60; let acc = 0;
  const poMax = Math.max(1, ...(home?.pos.monthly || [0]));

  const answered = (<>
    {said && <p className="h-past" role="status">{said}</p>}
    {deciding && <DecisionDialog key={deciding.go} item={deciding} ar={ar} onClose={() => setDeciding(null)} onOpen={go}
      onDone={result => { setSaid(`${t(result, RESULT_AR[result])}: ${deciding.title}`); setDeciding(null); refresh(); }} />}
    {others.length > 0 && <button type="button" className="h-link" onClick={() => go('/planner')}>{ar ? `و${others.length} في مهامي (طلب وقت إضافي أو طلب قديم)` : `${others.length} more in My tasks (more time, or an older request)`}</button>}
  </>);
  const lines = decisions.map(item => {
    const title = clean(item.title), meta = [item.more, item.from, item.asked].filter(Boolean).join(' · ');
    return { key: item.id, title, meta, ...(item.decide ? { action: t('Decide', 'قرّر'), run: () => { setSaid(''); setDeciding({ title, meta, go: item.url, decide: item.decide! }); } } : { action: t('Review', 'مراجعة'), run: () => go(item.url) }) };
  });
  const whole = canSeeCentre && scope === 'centre';
  const top = whole && !!centre;
  const clock = centre ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }).format(new Date(centre.at)) : '';
  const head = top || (whole && !centreError);

  return (
    <div className="h360" dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'}>
      {head && (
        <header className="h-head g-head">
          <div>
            <h1>{t('Fujairah Adventures today', 'الفجيرة للمغامرات اليوم')}</h1>
            <p className="h-sub">{dateLine}{centre && <> · {t(`Updated ${clock}`, `آخر تحديث ${clock}`)}</>}</p>
          </div>
          <div className="h-ctl" role="toolbar" aria-label={t('Dashboard actions', 'إجراءات لوحة المتابعة')}>
            {centre && <HeadMenu icon="cal" text={t('Next 7 days', 'الأيام السبعة القادمة')}>{close => (
              centre.week.length === 0 ? <p className="h-mute">{t('No date in the next 7 days.', 'لا مواعيد في الأيام السبعة القادمة.')}</p>
                : <div className="h-get g-days">{centre.week.map(x => <button type="button" key={x.key} disabled={!x.go} onClick={() => { close(); go(x.go!); }}><b className={x.tone === 'red' ? 'h-red' : ''}>{ar ? x.title.ar : x.title.en}</b><em>{ar ? x.meta.ar : x.meta.en}</em></button>)}</div>
            )}</HeadMenu>}
            {centre && <HeadMenu icon="download" text={t('Download', 'تنزيل')}>{close => <div className="h-get">
              <a href={`/api/dashboard/morning?lang=${ar ? 'ar' : 'en'}`} target="_blank" rel="noopener" onClick={close}><b>{t('Morning report', 'تقرير الصباح')}</b><em>{t('What the General Manager gets each working day', 'ما يصل المدير العام كل يوم عمل')}</em></a>
              <button type="button" onClick={() => { close(); save(centreCsv(centre, ar), 'fujairah-adventures-today'); }}><b>Excel</b><em>{t('All figures as a table', 'كل الأرقام في جدول')}</em></button>
              <button type="button" onClick={() => { close(); window.print(); }}><b>PDF</b><em>{t('This page as you see it', 'هذه الصفحة كما تراها')}</em></button>
            </div>}</HeadMenu>}
            <button type="button" className="h-btn h-sq" aria-label={t('Refresh', 'تحديث')} title={t('Refresh', 'تحديث')} onClick={refresh}><PartIcon name="refresh" /></button>
          </div>
        </header>
      )}
      {head && !centre && <p className="h-mute" role="status">{t('Loading the departments…', 'جارٍ تحميل الوحدات…')}</p>}
      {top && centreError && <p className="h-err" role="alert">{t(`The figures could not be updated. These are from ${clock}.`, `تعذّر تحديث الأرقام. هذه من ${clock}.`)} <button type="button" className="h-link" onClick={refresh}>{t('Retry', 'إعادة المحاولة')}</button></p>}
      {top && work.error && <p className="h-err" role="alert">{work.error} <button type="button" className="h-link" onClick={refresh}>{t('Retry', 'إعادة المحاولة')}</button></p>}
      {top && <CentreToday data={centre} ar={ar} go={go} waiting={known ? lines : null} said={answered} quick={centreQuick} calendar={calendarGo && canOpen(currentUser, calendarGo) ? () => go(calendarGo) : undefined} onAll={canOpen(currentUser, 'approvals-inbox') ? () => go('approvals-inbox') : undefined} />}
      {top && (
        <article className="h-card h-bare"><header className="h-nh"><h2>{t('Requests, budget and orders', 'الطلبات والميزانية والأوامر')}</h2>
          {v.late.length > 0 && <span className="h-pill h-redp g-late">{t(`${v.late.length} overdue`, `${v.late.length} متأخر`)}</span>}
          <span className="h-mute">{t('My work and quick actions, requests by week, time to approve, orders by month, budget by department', 'عملي والإجراءات السريعة، الطلبات حسب الأسبوع، زمن الاعتماد، الأوامر حسب الشهر، الميزانية حسب الوحدة')}</span>
          <button type="button" className="h-link" aria-expanded={details} onClick={() => setDetails(x => !x)}>{details ? t('Hide', 'إخفاء') : t('Show', 'عرض')}</button></header></article>
      )}
      {(!head || (top && details)) && (<>
      {/* Greeting */}
      {!top && (
      <header className="h-head">
        <div>
          <h1>{t('Welcome back', 'مرحبًا بعودتك')}{myName ? (ar ? '، ' : ', ') + myName : ''}</h1>
          <p className="h-sub">{greet} · {dateLine} · {summary}</p>
        </div>
        <p className="h-asof">{t(`Data as of today ${asOf}, from records in the system`, `البيانات حتى اليوم ${asOf}، من سجلات النظام`)}</p>
      </header>
      )}
      <div className="h-ctl" role="toolbar" aria-label={t('Dashboard filters and actions', 'عوامل التصفية والإجراءات')}>
        <label className="h-fld"><span>{t('Reporting period', 'فترة التقرير')}</span>
          <select className="h-btn" value={period} onChange={e => setPeriod(e.target.value as any)}>
            <option value="month">{t('Last 30 days', 'آخر 30 يومًا')}</option><option value="quarter">{t('Last 3 months', 'آخر 3 أشهر')}</option>
          </select></label>
        <label className="h-fld"><span>{t('Fiscal year', 'السنة المالية')}</span><span className="h-btn h-static"><Icon d={I.layers} />{fy}</span></label>
        {canSeeCentre && (
          <div className="h-seg" role="group" aria-label={t('Scope', 'النطاق')}>
            <button type="button" aria-pressed={scope === 'unit'} onClick={() => { setScope('unit'); setFilter(null); }}>{t('My unit', 'وحدتي')}</button>
            <button type="button" aria-pressed={scope === 'centre'} onClick={() => { setScope('centre'); setFilter(null); }}>{t('Whole Centre', 'المركز كاملًا')}</button>
          </div>
        )}
        <span className="h-grow" />
        <a className="h-btn" href="#home-overview">{t('Overview', 'لوحة المتابعة')}</a>
        <button type="button" className="h-btn" onClick={refresh}><Icon d={I.refresh} />{t('Refresh', 'تحديث')}</button>
        <button type="button" className="h-btn h-xls" onClick={exportCsv}><Icon d={I.file} />Excel</button>
        <button type="button" className="h-btn h-pdf" onClick={() => window.print()}><Icon d={I.file} />PDF</button>
      </div>

      {urgent > 0 && alertOpen && (
        <div className="h-alert" role="status">
          <span className="h-aic"><Icon d={I.alert} /></span>
          <p><b>{ar ? `${urgent} عناصر عاجلة` : `${urgent} urgent ${urgent === 1 ? 'item' : 'items'} across departments`}</b>
            {v.late.length > 0 && ` · ${ar ? `${v.late.length} طلب متأخر` : `${v.late.length} ${v.late.length === 1 ? 'request' : 'requests'} overdue`}${lateByDept.length ? ` (${lateByDept.map(d => unitName(d, ar)).join(', ')})` : ''}`}
            {soon.length > 0 && ` · ${ar ? `${soon.length} مواعيد خلال 3 أيام` : `${soon.length} ${soon.length === 1 ? 'deadline' : 'deadlines'} due by ${Number(soon[soon.length - 1].date.slice(8))} ${MONTH_EN[Number(soon[soon.length - 1].date.slice(5, 7)) - 1]}`}`}</p>
          <button type="button" className="h-rv" onClick={() => toTable('late')}>{t('Review', 'مراجعة')}</button>
          <button type="button" className="h-ax" aria-label={t('Dismiss', 'إغلاق')} onClick={() => setAlertOpen(false)}><Icon d={I.x} /></button>
        </div>
      )}
      {(homeError || work.error) && <p className="h-err" role="alert">{homeError || work.error} <button type="button" className="h-link" onClick={refresh}>{t('Retry', 'إعادة المحاولة')}</button></p>}

      {/* KPI strip */}
      <section className="h-kpis" aria-label={t('Key figures', 'الأرقام الرئيسية')}>
        <div className="h-kpi"><span className="h-kl"><i style={{ background: '#005172' }} />{t('Annual budget', 'الميزانية السنوية')}</span><b className="h-kv"><small>AED</small> {budget ? money(budget.total) : '—'}</b><span className="h-km">{budget ? t(`${budget.lines} budget lines · FY ${fy}`, `${budget.lines} بنود · ${fy}`) : t('Loading…', 'جارٍ التحميل…')}</span></div>
        <div className="h-kpi"><span className="h-kl"><i style={{ background: '#A85622' }} />{t('Spent to date', 'المصروف حتى الآن')}</span><b className="h-kv"><small>AED</small> {budget ? money(budget.spent) : '—'}</b><span className="h-km">{budget ? t(`${pctLabel(budget.spent, budget.total)} of budget used`, `${pctLabel(budget.spent, budget.total)} من الميزانية`) : ''}</span></div>
        <div className="h-kpi"><span className="h-kl"><i style={{ background: '#9A6B0F' }} />{t('My approvals', 'اعتماداتي')}</span><b className="h-kv">{figure(nMe)}</b><span className="h-km">{t('Waiting for your decision', 'بانتظار قرارك')}</span></div>
        <div className="h-kpi"><span className="h-kl"><i style={{ background: '#4B471A' }} />{t('Active projects', 'مشاريع نشطة')}</span><b className="h-kv">{home ? home.projects.active : '—'}</b><span className="h-km">{home ? t(`${home.projects.draft} in draft`, `${home.projects.draft} مسودة`) : ''}</span></div>
        <div className="h-kpi"><span className="h-kl"><i style={{ background: '#8E2A22' }} />{t('Overdue requests', 'طلبات متأخرة')}</span><b className={`h-kv ${v.late.length ? 'h-red' : ''}`}>{v.late.length}</b><span className="h-km">{v.late.length > 0 ? <button type="button" className="h-link" onClick={() => toTable('late')}>{t('Show overdue', 'اعرض المتأخرة')}</button> : t('Past SLA or due date', 'تجاوزت الموعد')}</span></div>
        <div className="h-kpi"><span className="h-kl"><i style={{ background: '#2F6B3A' }} />{t('Departments at risk', 'وحدات معرّضة للخطر')}</span><b className="h-kv">{canSeeCentre ? atRisk : '—'}{canSeeCentre && atRisk === 0 && <em className="h-pill h-ok">{t('All on track', 'الكل على المسار')}</em>}</b><span className="h-km">{t('From budget use and open work', 'من استخدام الميزانية والعمل المفتوح')}</span></div>
        <div className="h-kpi"><span className="h-kl"><i style={{ background: '#5A5750' }} />{t('KPIs on target', 'مؤشرات على المستهدف')}</span><b className="h-kv">—</b><span className="h-km">{t('Shown once Strategy approves the cards', 'تظهر بعد اعتماد مكتب الاستراتيجية')}</span></div>
      </section>

      {/* My work · decisions · quick actions */}
      <section className="h-work">
        <div className="h-hero">
          <div className="h-box">
            <span className="h-bl">{t('Waiting for your action', 'بانتظار إجرائك')}</span>
            <b className="h-bn">{figure(nMe)}</b>
            <button type="button" className="h-hb" disabled={nMe === 0} onClick={() => go('approvals-inbox')}>{nMe === 0 ? t('Nothing to review', 'لا يوجد ما يُراجَع') : t('Start reviewing', 'ابدأ المراجعة')}</button>
          </div>
          <div className="h-box">
            <span className="h-bl">{t('My open requests', 'طلباتي المفتوحة')}</span>
            <em className="h-chip">{ar ? `${returnedMine} معاد إليك` : `${returnedMine} back with you`}</em>
            <b className="h-bn">{openMine.length}</b>
            <button type="button" className="h-hl" onClick={() => go('requests')}>{t('Track your requests →', 'تابِع طلباتك ←')}</button>
          </div>
          <div className="h-box h-wide">
            <span className="h-bl">{t('This week', 'هذا الأسبوع')}</span>
            <div className="h-wchips">
              <span><b>{figure(counts.open)}</b> {t('Open tasks', 'مهام مفتوحة')}</span>
              <span><b>{figure(counts.dueToday)}</b> {t('Due today', 'مستحق اليوم')}</span>
              <span><b>{figure(counts.doneThisWeek)}</b> {t('Done this week', 'أُنجز هذا الأسبوع')}</span>
              <span><b>{figure(decidedToday)}</b> {t('Decided today', 'قُرّر اليوم')}</span>
              <span><b>{figure(counts.overdue)}</b> {t('Overdue tasks', 'مهام متأخرة')}</span>
              <span><b>{v.submittedToday}</b> {t('Submitted today', 'قُدّم اليوم')}</span>
            </div>
          </div>
        </div>

        <article className="h-card">
          <header className="h-nh"><h2>{t('Needs your decision', 'يحتاج قرارك')}</h2>{known && <span className="h-pill h-amb">{ar ? `${nMe} بانتظارك` : `${nMe} waiting`}</span>}{canOpen(currentUser, 'approvals-inbox') && <button type="button" className="h-link" onClick={() => go('approvals-inbox')}>{t('All approvals', 'كل الاعتمادات')}</button>}</header>
          {decisions.length === 0 ? <p className="h-mute">{known ? t('Nothing is waiting for a decision.', 'لا يوجد ما ينتظر قرارًا.') : work.error ? '—' : t('Loading…', 'جارٍ التحميل…')}</p> : (
            <ul className="h-dl">{lines.slice(0, 5).map(item => (
              <li key={item.key}><span className="h-dot h-d-amb" aria-hidden="true" /><div><b>{item.title}</b><em>{item.meta}</em></div><button type="button" className="h-wb" aria-label={`${item.action}: ${item.title}`} onClick={item.run}>{item.action}</button></li>
            ))}</ul>
          )}
          {!top && answered}
        </article>

        <article className="h-card">
          <h2 className="h-h2">{t('Quick actions', 'إجراءات سريعة')}</h2>
          <div className="h-qa">
            {quick.map(q => (
              <button type="button" key={q.go} onClick={() => go(q.go)}><span><Icon d={q.icon} /></span>{t(q.en, q.ar)}{q.go === 'approvals-inbox' && decisions.length > 0 && <em className="h-pill h-amb">{decisions.length}</em>}</button>
            ))}
          </div>
        </article>
      </section>

      {/* Runway */}
      {runway.rows.length > 0 && (
        <article className="h-card">
          <header className="h-ch"><div><h2>{t('Open work runway', 'مسار العمل المفتوح')}</h2><p>{t('From submission to today, with deadlines ahead', 'من التقديم حتى اليوم، مع المواعيد القادمة')}</p></div>
            <span className="h-leg"><span><i style={{ background: '#C9C0A3' }} />{t('Open time', 'مدة الفتح')}</span><span><i style={{ background: '#8E2A22' }} />{t('Overdue', 'متأخر')}</span><span><i className="h-ring" />{t('Deadline', 'موعد')}</span></span></header>
          <div className="h-run">
            <div className="h-rax"><span />{<div className="h-rmonths">{runway.months.map(m => <span key={m.getTime()} style={{ insetInlineStart: `${runway.x(m.getTime())}%` }}>{(ar ? MONTH_AR : MONTH_EN)[m.getMonth()]}</span>)}</div>}<span /></div>
            {runway.rows.map(r => (
              <div className="h-rrow" key={r.key}>
                <div className="h-rn"><b>{r.title}</b><em>{r.sub}</em></div>
                <div className="h-rt"><i className="h-today" style={{ insetInlineStart: `${runway.today}%` }} />
                  {r.kind === 'bar' ? <span className={`h-rbar ${r.late ? 'h-late' : ''}`} style={{ insetInlineStart: `${r.l}%`, width: `${Math.max(1, r.w)}%` }} /> : <span className="h-rdot" style={{ insetInlineStart: `${r.l}%` }} />}
                </div>
                <span className={`h-rl ${r.late ? 'h-red' : r.kind === 'bar' ? 'h-amb-t' : ''}`}>{r.label}</span>
              </div>
            ))}
          </div>
        </article>
      )}

      {/* Centre overview */}
      <h2 className="h-sec" id="home-overview">{scope === 'centre' ? t('Centre overview', 'نظرة على المركز') : t('Unit overview', 'نظرة على الوحدة')} <small>{t('Every figure from request records, with its definition', 'كل رقم من سجلات الطلبات مع تعريفه')}</small></h2>
      <section className="h-r3">
        <article className="h-card">
          <header className="h-ch"><div><h2>{t('Submitted and completed', 'المقدَّمة والمنجزة')}</h2><p>{period === 'month' ? t('Last 8 weeks', 'آخر 8 أسابيع') : t('Last 6 months', 'آخر 6 أشهر')}</p></div></header>
          <span className="h-leg"><span><i style={{ background: '#C9C0A3' }} />{t('Submitted', 'مقدَّمة')}</span><span><i style={{ background: '#4B471A' }} />{t('Completed', 'منجزة')}</span><span><i style={{ background: '#A85622' }} />{t('Best week', 'أفضل أسبوع')}</span></span>
          <div className="h-cols" role="img" aria-label={t(`Submitted ${v.buckets.reduce((a, b) => a + b.sub, 0)}, completed ${v.buckets.reduce((a, b) => a + b.done, 0)}`, `مقدَّمة ${v.buckets.reduce((a, b) => a + b.sub, 0)}، منجزة ${v.buckets.reduce((a, b) => a + b.done, 0)}`)}>
            {v.buckets.map(b => (
              <div className="h-col" key={b.label}>
                <span style={{ height: `${Math.max(3, (b.sub / v.mx) * 100)}%`, background: '#C9C0A3' }}>{b.sub > 0 && b.sub === v.mx && <em>{b.sub}</em>}</span>
                <span style={{ height: `${Math.max(3, (b.done / v.mx) * 100)}%`, background: b === v.best && b.done > 0 ? '#A85622' : '#4B471A' }} />
              </div>
            ))}
          </div>
          <div className="h-xl">{v.buckets.map(b => <span key={b.label}>{b.label}</span>)}</div>
          {v.best.done === 0 && <p className="h-def">{t('Best week is the week with the most completed requests. None was completed in this period, so none is highlighted.', 'أفضل أسبوع هو الأسبوع الأكثر إنجازًا. لم يُنجز أي طلب في هذه الفترة.')}</p>}
        </article>
        <article className="h-card">
          <header className="h-ch"><div><h2>{t('Requests open now', 'الطلبات المفتوحة الآن')}</h2><p>{t('Select a status to filter the table', 'اختر حالة لتصفية الجدول')}</p></div></header>
          <div className="h-donut">
            <svg width="120" height="120" viewBox="0 0 160 160" aria-hidden="true">
              <circle cx="80" cy="80" r="60" fill="none" stroke="#F0EDE6" strokeWidth="22" />
              <g transform="rotate(-90 80 80)">{totalOpen > 0 && (['pending', 'returned', 'progress'] as ReqGroup[]).map(k => { const len = (v.parts[k] / totalOpen) * C; const off = -acc; acc += len; return <circle key={k} cx="80" cy="80" r="60" fill="none" stroke={PART_C[k]} strokeWidth="22" strokeDasharray={`${len} ${C}`} strokeDashoffset={off} />; })}</g>
              <text x="80" y="90" textAnchor="middle" fontSize="34" fontWeight="800" fill="#27251F">{totalOpen}</text>
            </svg>
            <div className="h-lgb">{(['pending', 'returned', 'progress'] as ReqGroup[]).map(k => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => toTable(filter === k ? null : k)}><i style={{ background: PART_C[k] }} />{stLabel(k)}<b>{v.parts[k]}</b></button>
            ))}</div>
          </div>
        </article>
        <article className="h-card">
          <h2 className="h-h2">{t('Average time to approve', 'متوسط زمن الاعتماد')}</h2>
          <b className="h-big">{v.avg === null ? '—' : `${v.avg.toFixed(1)} ${t('days', 'يوم')}`}</b>
          <p className="h-def">{v.avg === null ? t('From submission to first approval. None approved in this period; no approved target yet.', 'من التقديم إلى أول اعتماد. لا اعتمادات في هذه الفترة.') : t('From submission to first approval. No approved target yet.', 'من التقديم إلى أول اعتماد. لا يوجد مستهدف معتمد بعد.')}</p>
          <hr className="h-hr" />
          <div className="h-row"><h2 className="h-h2">{t('Overdue requests', 'طلبات متأخرة')}</h2>{v.late.length > 0 && <button type="button" className="h-link" onClick={() => toTable('late')}>{t('Show overdue', 'اعرض المتأخرة')}</button>}</div>
          <b className={`h-big ${v.late.length ? 'h-red' : 'h-grn'}`}>{v.late.length}</b>
          <p className="h-def">{t('Past the SLA or due date set on the request.', 'تجاوزت الموعد المحدد في الطلب.')}</p>
        </article>
      </section>

      {/* Budget & deadlines */}
      <h2 className="h-sec">{t('Budget and deadlines', 'الميزانية والمواعيد')} <small>{t(`Fiscal year ${fy} · finance budgets, purchase orders and events`, `السنة المالية ${fy} · الميزانيات وأوامر الشراء والفعاليات`)}</small></h2>
      <section className="h-r3">
        <article className="h-card">
          <header className="h-ch"><div><h2>{t('Purchase orders issued', 'أوامر الشراء الصادرة')}</h2><p>{t('Monthly, AED', 'شهريًا، درهم')}</p></div></header>
          <div className="h-cols h-cols-tall">{(home?.pos.monthly || Array(12).fill(0)).map((a, i) => (
            <div className="h-col" key={i}><span style={{ height: `${Math.max(3, (a / poMax) * 100)}%`, background: a ? '#A85622' : '#E6E2D8' }}>{a > 0 && a === poMax && <em>{money(a)}</em>}</span></div>
          ))}</div>
          <div className="h-xl">{(ar ? MONTH_AR : MONTH_EN).map(m => <span key={m}>{ar ? m.slice(0, 3) : m.charAt(0)}</span>)}</div>
          <p className="h-def">{budget && home ? t(`AED ${money(budget.spent)} spent of AED ${money(budget.total)}. ${home.pos.count} purchase orders issued, AED ${home.pos.amount.toLocaleString('en-US')}${home.pos.depts.length ? ', ' + home.pos.depts.join(', ') : ''}.`, `صُرف ${money(budget.spent)} من ${money(budget.total)} درهم. ${home.pos.count} أوامر شراء بقيمة ${home.pos.amount.toLocaleString('en-US')} درهم.`) : ''}</p>
        </article>
        <article className="h-card">
          <header className="h-ch"><div><h2>{t('Budget by department', 'الميزانية حسب الوحدة')}</h2><p>{t('Allocated · used', 'المخصص · المستخدم')}</p></div></header>
          {!budget || budget.byDept.length === 0 ? <p className="h-mute">{t('No budget lines for this fiscal year.', 'لا توجد بنود ميزانية لهذه السنة.')}</p> : (
            <ul className="h-bl2">{budget.byDept.slice(0, 5).map(b => (
              <li key={b.dept}><div><span>{unitName(b.dept, ar)}</span><b>AED {money(b.allocated)}</b></div><span className="h-track"><i style={{ width: `${Math.min(100, Math.max(0, pct(b.spent, b.allocated)))}%`, ...(b.spent > b.allocated ? { background: 'var(--crit)' } : {}) }} /></span><em>{pctLabel(b.spent, b.allocated)} {t('used', 'مستخدم')}</em></li>
            ))}</ul>
          )}
          {budget && <p className="h-def">{t(`Total AED ${money(budget.total)} across ${budget.lines} budget lines.`, `الإجمالي ${money(budget.total)} درهم في ${budget.lines} بنود.`)}</p>}
        </article>
        <article className="h-card">
          <header className="h-ch"><div><h2>{t('Upcoming deadlines', 'المواعيد القادمة')}</h2><p>{t('Next 14 days · calendar for 3 weeks', 'الأيام الـ14 القادمة · تقويم 3 أسابيع')}</p></div>{calendarGo && <button type="button" className="h-link" onClick={() => go(calendarGo)}>{t('Calendar', 'التقويم')}</button>}</header>
          <div className="h-cal">
            {(ar ? ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']).map(d => <span key={d} className="h-cw">{d}</span>)}
            {calDays.map(c => <span key={c.iso} className={`h-cd ${c.today ? 'h-ctoday' : ''} ${c.mark ? (c.mark.kind === 'finance' ? 'h-cfin' : c.mark.count > 1 ? 'h-chot' : 'h-cone') : ''}`} title={c.mark ? `${c.mark.count}` : undefined}>{c.d.getDate()}{c.mark && c.mark.kind === 'deadline' && <em>{c.mark.count}</em>}</span>)}
          </div>
          {deadlines.length === 0 ? <p className="h-mute">{t('No deadlines in the next 14 days.', 'لا مواعيد في الأيام الـ14 القادمة.')}</p> : (
            <ul className="h-dls">{deadlines.slice(0, 4).map(d => (
              <li key={d.date + d.source + d.title}><span className="h-dd">{ar ? MONTH_AR[Number(d.date.slice(5, 7)) - 1] : MONTH_EN[Number(d.date.slice(5, 7)) - 1].toUpperCase()}<b>{Number(d.date.slice(8))}</b></span><div><b>{d.title}</b><em>{[d.source, d.dept].filter(Boolean).join(' · ')}</em></div><span className={`h-pill ${d.days <= 1 ? 'h-amb' : ''}`}>{d.days === 0 ? t('Today', 'اليوم') : ar ? `${d.days} يوم` : `${d.days} ${d.days === 1 ? 'day' : 'days'}`}</span></li>
            ))}</ul>
          )}
        </article>
      </section>

      {/* Departments */}
      {deptRows.length > 0 && (
        <article className="h-card">
          <header className="h-ch"><div><h2>{t('Departments at a glance', 'الوحدات بلمحة')}</h2><p>{t('Ranked by items needing attention', 'مرتبة حسب ما يحتاج الانتباه')}</p></div></header>
          <div className="h-dgrid">{deptRows.map(d => { const watch = d.late > 0; return (
            <div key={d.name} className={`h-dt ${watch ? 'h-watch' : ''}`}>
              <div className="h-row"><b className="h-dn">{unitName(d.name, ar)}</b><span className={`h-pill ${watch ? 'h-amb' : 'h-ok'}`}>{watch ? t('Watch', 'متابعة') : t('On track', 'على المسار')}</span></div>
              <div className="h-d3"><span><b>{d.open}</b>{t('Open', 'مفتوح')}</span><span><b className={d.late ? 'h-red' : ''}>{d.late}</b>{t('Overdue', 'متأخر')}</span><span><b>{pctLabel(d.spent, d.allocated)}</b>{t('Used', 'مستخدم')}</span></div>
              <em className="h-mute">{d.allocated ? `${t('Budget', 'الميزانية')} AED ${money(d.allocated)}` : d.name.toLowerCase() === 'administration' && home ? t(`${home.letters.total} letters · ${home.letters.approved} approved`, `${home.letters.total} خطابات · ${home.letters.approved} معتمد`) : t('No budget line', 'لا بند ميزانية')}</em>
            </div>); })}</div>
        </article>
      )}

      {/* Oldest open requests */}
      <article className="h-card" id="home-oldest">
        <header className="h-ch"><div><h2>{t('Oldest open requests', 'أقدم الطلبات المفتوحة')}</h2><p>{ar ? `يعرض ${Math.min(8, v.items.length)} من ${v.items.length}` : `Showing ${Math.min(8, v.items.length)} of ${v.items.length}`}</p></div>
          {filter && <span className="h-fchip">{filter === 'late' ? t('Overdue only', 'المتأخرة فقط') : stLabel(filter)}<button type="button" className="h-link" onClick={() => setFilter(null)}>{t('Clear filter', 'إلغاء التصفية')}</button></span>}</header>
        {v.items.length === 0 ? <p className="h-mute">{t('No open requests with this status.', 'لا توجد طلبات مفتوحة بهذه الحالة.')}</p> : (
          <div className="h-scroll"><table className="h-table">
            <thead><tr><th scope="col">{t('Reference', 'الرقم المرجعي')}</th><th scope="col">{t('Request', 'الطلب')}</th><th scope="col">{t('With', 'عند')}</th><th scope="col">{t('Status', 'الحالة')}</th><th scope="col">{t('Last action', 'آخر حركة')}</th><th scope="col"><span className="h-sr">{t('Action', 'إجراء')}</span></th></tr></thead>
            <tbody>{v.items.slice(0, 8).map(r => { const g = reqGroup(r), late = isOverdue(r, now); return (
              <tr key={r.id}><td><bdi className="h-ref">{r.id}</bdi></td><td>{clean(r.title)}</td><td>{holderOf(r)}</td><td><span className={`h-pill h-${STATUS_LABEL[g].cls}`}>{stLabel(g)}</span></td><td className={late ? 'h-red' : ''}>{fmtAge(lastTouch(r), now, ar)}{late ? t(' · overdue', ' · متأخر') : ''}</td><td><button type="button" className="h-wb" onClick={() => go('requests')}>{t('Open', 'افتح')}</button></td></tr>
            ); })}</tbody>
          </table></div>
        )}
      </article>

      <section className="h-r3">
        <article className="h-card">
          <h2 className="h-h2">{scope === 'centre' ? t('Open requests by unit', 'الطلبات المفتوحة حسب الوحدة') : t('Open requests by holder', 'الطلبات المفتوحة حسب المسؤول')}</h2>
          {v.load.length === 0 ? <p className="h-mute">{t('No open requests.', 'لا توجد طلبات مفتوحة.')}</p> : v.load.map(([name, x]) => (
            <div key={name} className="h-brow"><span>{scope === 'centre' ? unitName(name, ar) : name}</span><span className="h-track"><i style={{ width: `${(x.open / Math.max(1, v.load[0][1].open)) * 100}%` }} /></span><b>{x.open}</b><em className={`h-pill ${x.late ? 'h-redp' : 'h-ok'}`}>{x.late ? t(`${x.late} overdue`, `${x.late} متأخر`) : t('None overdue', 'لا متأخر')}</em></div>
          ))}
          <h2 className="h-h2 h-mt">{t('Requests submitted by type', 'الطلبات المقدَّمة حسب النوع')}</h2>
          {v.types.length === 0 ? <p className="h-mute">{t('No requests were submitted in this period.', 'لم يُقدَّم أي طلب في هذه الفترة.')}</p> : v.types.map(([name, n]) => (
            <div key={name} className="h-brow"><span>{catName(name, ar)}</span><span className="h-track"><i style={{ width: `${(n / Math.max(1, v.types[0][1])) * 100}%`, background: '#4B471A' }} /></span><b>{n}</b></div>
          ))}
        </article>
        <article className="h-card">
          <header className="h-ch"><div><h2>{t('My requests', 'طلباتي')}</h2></div><button type="button" className="h-link" onClick={() => go('requests')}>{t('All', 'الكل')}</button></header>
          {v.mine.length === 0 ? <p className="h-mute">{t('You have not submitted any requests.', 'لم تقدّم أي طلب.')}</p> : (
            <ul className="h-dl">{v.mine.slice(0, 4).map(r => (
              <li key={r.id}><span className={`h-dot h-d-${reqGroup(r) === 'done' ? 'gry' : 'amb'}`} aria-hidden="true" /><div><b>{clean(r.title)}</b><em>{t('With', 'عند')}: {holderOf(r)}</em></div><span className={`h-pill h-${STATUS_LABEL[reqGroup(r)].cls}`}>{stLabel(reqGroup(r))}</span></li>
            ))}</ul>
          )}
        </article>
        <article className="h-card h-note">
          <span className="h-nic"><Icon d={I.info} size={22} /></span>
          <div><h2 className="h-h2">{t('Strategic performance indicators', 'مؤشرات الأداء الاستراتيجية')}</h2>
            <p className="h-def">{t('Indicator cards are not approved yet. They appear here with real figures once the Strategic Planning & Performance Office approves them. No figure is shown before then.', 'لم تُعتمد بطاقات المؤشرات بعد. تظهر هنا بأرقامها الفعلية فور اعتمادها من مكتب التخطيط الاستراتيجي والأداء، ولا يُعرض أي رقم قبل ذلك.')}</p></div>
        </article>
      </section>
      </>)}
    </div>
  );
}
