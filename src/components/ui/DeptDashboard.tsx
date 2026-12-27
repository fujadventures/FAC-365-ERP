'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { modulePath, navigateTo } from '@/lib/erp-routes';
import { CALENDARS, canOpen } from '@/lib/can-open';
import { periodKey } from '@/lib/dept-dash/period';
import { deltaText, deptReport, reportTitle } from '@/lib/dept-dash/report';
import { money, openAt, type DeptData, type DeptKpi, type DeptPanel, type L } from '@/lib/dept-dash/core';
import { keepNames } from '@/i18n/sentence-case';
import type { ModuleId } from '@/types';
import DecisionDialog, { RESULT_AR, type Deciding } from './DecisionDialog';
import { daysText, Icon, KpiCard, RowText, type IconName } from './DeptParts';
import { OwnWork, UnitRow } from './DeptRoles';
import { reqGroup, isOverdue, lastTouch, holderOf, catName } from './requestModel';

/**
 * Department dashboard in the Home dashboard's design (home-dashboard-apple.html,
 * signed off 19 Dec 2026). Every department uses this one template; the
 * figures come from /api/dashboard/dept/<id>, built from that department's
 * own tables. My work comes from the request store, as on Home. A decision that
 * needs only a yes or a reason is taken here; everything else opens its record.
 */
const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export interface QuickAction { label: L; icon: IconName; go: string }

export interface DeptDashboardProps {
  /** Registry id: /api/dashboard/dept/<dept>. */
  dept: string;
  actions: QuickAction[];
  /** Request records addressed to this department carry one of these targetDept codes. */
  requestDepts?: string[];
  /** Where "All approvals" opens. */
  approvalsGo?: string;
}

export default function DeptDashboard({ dept, actions, requestDepts = [], approvalsGo = 'approvals-inbox' }: DeptDashboardProps) {
  const { currentUser, requests, lang, setActiveModule } = useERP() as any;
  const ar = lang === 'ar';
  const t = (en: string, a: string) => (ar ? a : en);
  const tl = (x: L | null | undefined) => (x ? (ar ? x.ar : x.en) : '');
  const me = currentUser?.username || '';
  const myName = currentUser?.name || '';
  useMemo(() => keepNames([myName]), [myName]); // a person's name keeps its capitals in headings

  const [now, setNow] = useState(() => new Date());
  const [data, setData] = useState<DeptData | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [alertOpen, setAlertOpen] = useState(true);
  /** '' = the running month; otherwise '2026-11', '2026-Q4' or '2026'. */
  const [period, setPeriod] = useState('');
  const [making, setMaking] = useState(false);
  const [savedError, setSavedError] = useState('');
  const [deciding, setDeciding] = useState<Deciding | null>(null);
  const [said, setSaid] = useState('');
  /** null: the view that belongs to the reader's role. */
  const [chosen, setChosen] = useState<'unit' | 'mine' | null>(null);
  const hasSaved = !!data?.saved;
  // The alert about a new report links straight to the list.
  useEffect(() => { if (hasSaved && window.location.hash === '#saved-reports') document.getElementById('saved-reports')?.scrollIntoView({ block: 'center' }); }, [hasSaved]);

  useEffect(() => { const id = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(id); }, []);
  useEffect(() => {
    let alive = true;
    setError('');
    fetch(`/api/dashboard/dept/${encodeURIComponent(dept)}${period ? `?period=${period}` : ''}`, { credentials: 'same-origin', cache: 'no-store' })
      .then(async r => (r.ok ? r.json() : Promise.reject((await r.json().catch(() => ({})))?.error || r.status)))
      .then(d => { if (alive) setData(d); })
      .catch(e => { if (alive) setError(typeof e === 'string' ? e : t('Dashboard figures could not be loaded.', 'تعذّر تحميل أرقام لوحة المتابعة.')); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dept, reload, period]);
  const refresh = useCallback(() => { setNow(new Date()); setReload(x => x + 1); }, []);
  /** After a change: this page and the lists the module keeps loaded behind it. */
  const changed = () => { refresh(); window.dispatchEvent(new Event(`${dept}-records-changed`)); };
  const go = (to: string) => { if (to.startsWith('/')) navigateTo(to); else setActiveModule(to); };
  const opener = (to?: string) => (to && canOpen(currentUser, to, dept) ? () => go(to) : undefined);

  // Older requests to this department, which are not in the approval inbox.
  const w = useMemo(() => {
    const codes = requestDepts.map(c => c.toLowerCase());
    const toDept = ((requests || []) as any[]).filter(r => codes.includes(String(r.targetDept || '').toLowerCase()));
    // Only the person asked, a manager of the department or the organisation may answer. A catalogue request is in the approval inbox already.
    const toAnswer = toDept.filter(r => reqGroup(r) === 'pending' && !r.serviceId && r.submittedBy !== me && (data?.manages || r.assignedTo === me || r.assignedOfficer === me));
    return { toAnswer, lateDept: toDept.filter(r => isOverdue(r, now)) };
  }, [requests, requestDepts, me, data?.manages, now]);

  const decisions = useMemo(() => {
    const ageDays = (d: string) => { const ts = Date.parse(d); return Number.isFinite(ts) ? Math.floor((now.getTime() - ts) / 864e5) : 0; };
    const fromReq = w.toAnswer.map(r => ({
      key: 'r' + r.id, late: isOverdue(r, now), date: String(r.date || '').slice(0, 10),
      title: `${catName(r.category || r.type || '', ar) || t('Request', 'طلب')} · ${r.id}`,
      meta: `${isOverdue(r, now) ? t('Overdue', 'متأخر') + ' · ' : ''}${holderOf(r)} · ${ageDays(r.date)} ${t('days', 'يوم')}`,
      go: openAt('/requests', r.id), action: t('Review', 'مراجعة'), tone: isOverdue(r, now) ? 'red' : 'amb', decide: undefined,
    }));
    const fromSrv = (data?.decisions || []).map(d => ({ key: d.key, late: d.late, date: d.date, title: tl(d.title), meta: d.meta, go: d.go, action: tl(d.action), tone: d.tone, decide: d.decide }));
    return [...fromReq, ...fromSrv].sort((a, b) => Number(b.late) - Number(a.late) || a.date.localeCompare(b.date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w.toAnswer, data, now, ar]);

  if (!currentUser) return null;

  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Dubai' }).format(now));
  const greet = ar ? (hour < 12 ? 'صباح الخير' : 'مساء الخير') : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const dateLine = ar ? `${DAY_AR[now.getDay()]} ${now.getDate()} ${MONTH_AR[now.getMonth()]} ${now.getFullYear()}` : `${DAY_EN[now.getDay()]} ${now.getDate()} ${MONTH_LONG[now.getMonth()]} ${now.getFullYear()}`;
  const nDec = decisions.length;
  const work = data?.work;
  // Before the figures arrive the role on the account already says which view comes.
  const usual = data ? (data.manages || !data.member ? 'unit' : 'mine') : /manager|admin|supervisor/i.test(String(currentUser.role || '')) ? 'unit' : 'mine';
  const view = data && !work ? 'unit' : chosen || usual;
  const n = (count: number, one: string, many: string) => count === 0 ? `no ${many}` : `${count} ${count === 1 ? one : many}`;
  const role = !data ? '' : data.manages ? t('Manager view', 'عرض المدير') : data.member ? t('Officer view', 'عرض الموظف المختص') : '';
  const summary = [role, !data ? '' : view === 'mine' && work
    ? t(`${n(work.mine.open, 'job is', 'jobs are')} yours, ${work.mine.today} to finish today`, `أعمالك: ${work.mine.open}، يُنجز اليوم: ${work.mine.today}`)
    : [t(nDec ? `${nDec} ${nDec === 1 ? 'decision waits' : 'decisions wait'} for you` : 'no decision waits for you', nDec ? `قرارات بانتظارك: ${nDec}` : 'لا قرار بانتظارك'), work?.unit ? t(n(work.unit.late, 'job is', 'jobs are') + ' late', `أعمال متأخرة: ${work.unit.late}`) : ''].filter(Boolean).join(t(', ', '، '))].filter(Boolean).join(' · ');
  const asOf = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const deadlines = data?.deadlines || [];
  const soon = deadlines.filter(d => d.days >= 0 && d.days <= 3);
  const alertText = [tl(data?.alert), w.lateDept.length ? (ar ? `${w.lateDept.length} طلب متأخر` : `${w.lateDept.length} ${w.lateDept.length === 1 ? 'request' : 'requests'} overdue`) : '', soon.length ? (ar ? `${soon.length} مواعيد خلال 3 أيام` : `${soon.length} ${soon.length === 1 ? 'deadline' : 'deadlines'} within 3 days`) : ''].filter(Boolean);

  const alertCount = alertText.join(' · ').split(' · ').length;

  // Panels: charts and lists in rows of three; tables full width below.
  // A panel with nothing to show is named in one line at the end instead of taking an empty card.
  const isEmpty = (p: DeptPanel) => (p.kind === 'list' ? !p.items.length : p.kind === 'cols' ? p.cols.every(c => !c.a && !c.b) : !p.rows.length);
  const bare = (data?.panels || []).filter(isEmpty);
  // Panels of a similar height share a row, so no card is left with a large blank area.
  const tall = (p: DeptPanel) => (p.kind === 'cols' ? 4 : p.kind === 'bars' ? (p.rows.length + (p.extra?.rows.length ? p.extra.rows.length + 1 : 0)) / 2 : p.kind === 'list' ? Math.min(5, p.items.length) : 0);
  const flow = (data?.panels || []).filter(p => p.kind !== 'table' && !isEmpty(p)).sort((a, b) => tall(b) - tall(a));
  const tables = (data?.panels || []).filter(p => p.kind === 'table' && !isEmpty(p));
  const decisionCard = (
        <article key="decisions" className="h-card" id={`dd-${dept}-dec`}>
          <header className="h-nh"><h2>{t('Needs your decision', 'يحتاج قرارك')}</h2><span className="h-pill h-amb">{ar ? `${nDec} مفتوح` : `${nDec} open`}</span>{canOpen(currentUser, approvalsGo, dept) && <button type="button" className="h-link" onClick={() => go(approvalsGo)}>{t('All approvals', 'كل الاعتمادات')}</button>}</header>
          {nDec === 0 ? (!data ? <p className="h-mute">{t('Loading…', 'جارٍ التحميل…')}</p> : (
            <div className="h-clear">
              <div className="h-clear-ok"><span className="h-clear-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.2 4.2L19 7" /></svg></span><div><b>{t('All clear', 'لا شيء معلق')}</b><em>{t('Nothing here is waiting for your decision.', 'لا يوجد هنا ما ينتظر قرارك.')}</em></div></div>
              {deadlines.length > 0 && <>
                <p className="h-clear-h">{deadlines[0].days < 0 ? t('Late and coming up', 'المتأخر والقادم') : t('Coming up next', 'القادم')}</p>
                <ul className="h-dl">{deadlines.slice(0, 3).map((d, i) => (
                  <li key={d.date + i}><span className={`h-dot h-d-${d.days <= 3 ? 'red' : d.days <= 7 ? 'amb' : 'gry'}`} aria-hidden="true" /><RowText title={d.title} meta={`${tl(d.source)} · ${d.date}`} open={opener(d.go)} /><span className="h-mute">{daysText(d.days, ar)}</span></li>
                ))}</ul>
              </>}
            </div>
          )) : (
            <ul className="h-dl">{decisions.slice(0, 5).map(d => (
              <li key={d.key}><span className={`h-dot h-d-${d.tone}`} aria-hidden="true" /><RowText title={d.title} meta={d.meta} open={d.decide ? opener(d.go) : undefined} /><button type="button" className="h-wb" aria-label={`${d.action}: ${d.title}`} onClick={() => { const { decide } = d; if (decide) { setSaid(''); setDeciding({ title: d.title, meta: d.meta, go: d.go, decide }); } else go(d.go); }}>{d.action}</button></li>
            ))}</ul>
          )}
        </article>
  );
  const cards: React.ReactNode[] = flow.map(p => <PanelCard key={p.key} p={p} ar={ar} go={go} opener={opener} />);
  cards.push(<DeadlinesCard key="deadlines" deadlines={deadlines} now={now} ar={ar} go={go} opener={opener} calendarGo={CALENDARS[dept]} />);
  const noBudget = data?.budget?.status === 'none';
  if (data?.budget && !noBudget) cards.push(<BudgetCard key="budget" b={data.budget} ar={ar} go={go} canOpenBudget={canOpen(currentUser, data.budget.go, dept)} />);
  cards.push(
        <article key="quick" className="h-card">
          <h2 className="h-h2">{t('Quick actions', 'إجراءات سريعة')}</h2>
          <div className="h-qa">{actions.slice(0, 6).map(a => (
            <button type="button" key={a.go + a.label.en} onClick={() => go(a.go)}><span><Icon name={a.icon} /></span>{tl(a.label)}</button>
          ))}</div>
        </article>
  );
  // Without the row of the manager above, a decision the reader still has to take leads the overview.
  if (nDec > 0 && !work?.unit) cards.unshift(decisionCard);
  // Rows of three; a lone last card would leave a wide empty row, so the last four split 2 + 2.
  const rows: React.ReactNode[][] = [];
  const cut = cards.length % 3 === 1 && cards.length >= 4 ? cards.length - 4 : cards.length;
  for (let i = 0; i < cut; i += 3) rows.push(cards.slice(i, i + 3));
  if (cut < cards.length) rows.push(cards.slice(cut, cut + 2), cards.slice(cut + 2));

  const either = (x: string | L) => typeof x === 'string' ? x : tl(x);
  const today = data?.today || '';
  const shown = data?.period;
  const pickGrain = (grain: 'month' | 'quarter' | 'year') => setPeriod(grain === 'month' ? '' : periodKey(grain, today));
  const shortDay = (iso: string, arabic: boolean) => `${Number(iso.slice(8, 10))} ${(arabic ? MONTH_AR : MONTH_EN)[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
  const firstReport = (() => { const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))]; const day = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`; return { en: shortDay(day, false), ar: shortDay(day, true) }; })();
  const report = async () => {
    if (!data?.period || making) return;
    setMaking(true); setError('');
    try {
      const { exportToPdf } = await import('@/lib/pdf-export');
      await exportToPdf(deptReport(data, ar, myName || me, decisions.map(d => ({ title: d.title, meta: d.meta }))));
    } catch { setError(t('The report could not be made. Please try again.', 'تعذّر إنشاء التقرير. حاول مرة أخرى.')); }
    setMaking(false);
  };
  /** A report the ERP kept: printed from its own figures, never from today's. */
  const savedPdf = async (month: string) => {
    if (making) return;
    setMaking(true); setSavedError('');
    try {
      const answer = await fetch(`/api/dashboard/dept/${encodeURIComponent(dept)}?saved=${month}`, { credentials: 'same-origin', cache: 'no-store' });
      if (!answer.ok) throw new Error();
      const kept = await answer.json() as DeptData;
      const { exportToPdf } = await import('@/lib/pdf-export');
      await exportToPdf(deptReport(kept, ar, myName || me, kept.decisions.map(d => ({ title: tl(d.title), meta: d.meta }))));
    } catch { setSavedError(t('The report could not be opened. Please try again.', 'تعذّر فتح التقرير. حاول مرة أخرى.')); }
    setMaking(false);
  };
  const exportCsv = () => {
    if (!data) return;
    const q = (c: unknown) => `"${String(c ?? '').replace(/"/g, '""')}"`;
    if (view === 'mine' && work) {
      const jobs = [[t('Job', 'العمل'), t('Kind', 'النوع'), t('Finish by', 'الموعد'), t('State', 'الحالة')], ...work.mine.jobs.map(j => [j.title, tl(j.kind), j.due, j.late ? t('Late', 'متأخر') : t('On time', 'في الوقت')]), ...work.mine.waiting.map(j => [j.title, tl(j.kind), j.due, tl(j.withWho)])];
      return download(jobs.map(line => line.map(q).join(',')));
    }
    const lines = [[t('Figure', 'المؤشر'), t('Value', 'القيمة'), t('Detail', 'التفاصيل'), t('Change', 'التغيير')].map(q).join(',')];
    if (data.period) lines.unshift([t('Period', 'الفترة'), tl(data.period.name)].map(q).join(','));
    for (const k of data.kpis) lines.push([tl(k.label), `${k.unit ? k.unit + ' ' : ''}${k.value ?? '—'}`, tl(k.meta), deltaText(k, ar)].map(q).join(','));
    for (const p of data.panels) {
      lines.push('', q(tl(p.title)));
      if (p.kind === 'table') { lines.push(p.head.map(h => q(tl(h))).join(',')); for (const r of p.rows) lines.push(r.map(q).join(',')); }
      if (p.kind === 'bars') for (const r of p.rows) lines.push([tl(r.label), r.display, tl(r.note)].map(q).join(','));
      if (p.kind === 'cols') for (const c of p.cols) lines.push([tl(c.label), c.a, c.b ?? ''].map(q).join(','));
      if (p.kind === 'list') for (const it of p.items) lines.push([either(it.title), either(it.meta), tl(it.pill)].map(q).join(','));
    }
    download(lines);
  };
  const download = (lines: string[]) => {
    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${dept}-dashboard-${now.toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  const shared = { ar, opener, onDone: (result: string) => { setSaid(result); changed(); } };
  const blank = (count: number) => Array.from({ length: count }, (_, i) => <div className="h-kpi" key={i} aria-hidden="true"><span className="h-kl">&nbsp;</span><b className="h-kv">—</b><span className="h-km">{t('Loading…', 'جارٍ التحميل…')}</span></div>);

  return (
    <div className="h360" dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'} data-dept={dept}>
      <header className="h-head">
        <div>
          <h1>{data ? tl(data.title) : '\u00a0'}</h1>
          <p className="h-sub">{greet}{myName ? (ar ? '، ' : ', ') + myName : ''} · {dateLine}{summary && ` · ${summary}`}</p>
        </div>
        <p className="h-asof">{t(`Data as of today ${asOf}, from records in the system`, `البيانات حتى اليوم ${asOf}، من سجلات النظام`)}</p>
      </header>
      <div className="h-ctl" role="toolbar" aria-label={t('Dashboard actions', 'إجراءات لوحة المتابعة')}>
        {work && <div className="h-seg" role="group" aria-label={t('View', 'العرض')}>
          {(['unit', 'mine'] as const).map(v => <button type="button" key={v} aria-pressed={view === v} onClick={() => setChosen(v)}>{v === 'unit' ? t('Whole unit', 'الوحدة كاملة') : t('My work', 'عملي')}</button>)}
        </div>}
        {view === 'unit' && <><div className="h-seg" role="group" aria-label={t('Period', 'الفترة')}>
          {(['month', 'quarter', 'year'] as const).map(g => <button type="button" key={g} aria-pressed={(shown?.grain || 'month') === g} disabled={!data} onClick={() => pickGrain(g)}>{g === 'month' ? t('Month', 'شهر') : g === 'quarter' ? t('Quarter', 'ربع') : t('Year', 'سنة')}</button>)}
        </div>
        {shown && <select className="h-btn" aria-label={t('Choose the period', 'اختر الفترة')} value={shown.key} onChange={ev => setPeriod(ev.target.value)}>{shown.choices.map(c => <option key={c.key} value={c.key}>{tl(c.name)}</option>)}</select>}</>}
        <span className="h-grow" />
        <button type="button" className="h-btn" onClick={refresh}><Icon name="refresh" />{t('Refresh', 'تحديث')}</button>
        <button type="button" className="h-btn h-xls" onClick={exportCsv} disabled={!data}><Icon name="file" />Excel</button>
        <button type="button" className="h-btn h-pdf" onClick={() => window.print()}><Icon name="file" />PDF</button>
        {view === 'unit' && <button type="button" className="h-btn h-report" onClick={report} disabled={!shown || making}><Icon name="file" />{making ? t('Preparing…', 'جارٍ الإعداد…') : tl(reportTitle(shown?.grain || 'month'))}</button>}
      </div>

      {error && <p className="h-err" role="alert">{error} <button type="button" className="h-link" onClick={refresh}>{t('Retry', 'إعادة المحاولة')}</button></p>}
      {said && <p className="h-past" role="status">{said}</p>}
      {deciding && <DecisionDialog key={deciding.go} item={deciding} ar={ar} onClose={() => setDeciding(null)} onOpen={go}
        onDone={result => { setSaid(`${t(result, RESULT_AR[result])}: ${deciding.title}`); setDeciding(null); changed(); }} />}
      {view === 'mine' ? <>
        {nDec > 0 && <section className="h-r1">{decisionCard}</section>}
        {work ? <OwnWork work={work} {...shared} /> : <section className="h-kpis h-k4" aria-label={t('My figures', 'أرقامي')}>{blank(4)}</section>}
      </> : <>
      {shown && !shown.running && <p className="h-past" role="status">{t(`Showing ${shown.name.en}. Cards marked Today, the lists, deadlines and budget show today's position.`, `تعرض ${shown.name.ar}. البطاقات المشار إليها بـ«اليوم» والقوائم والمواعيد والميزانية تعرض وضع اليوم.`)}</p>}
      {work?.unit && <UnitRow unit={work.unit} decisions={decisionCard} {...shared} />}
      {alertText.length > 0 && alertOpen && (
        <div className="h-alert" role="status">
          <span className="h-aic"><Icon name="alert" /></span>
          <p><b>{ar ? `${alertCount} عناصر تحتاج الانتباه` : `${alertCount} ${alertCount === 1 ? 'item needs' : 'items need'} attention`}</b> · {alertText.join(' · ')}</p>
          {decisions.length > 0 && <button type="button" className="h-rv" onClick={() => document.getElementById(`dd-${dept}-dec`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>{t('Review', 'مراجعة')}</button>}
          <button type="button" className="h-ax" aria-label={t('Dismiss', 'إغلاق')} onClick={() => setAlertOpen(false)}><Icon name="x" /></button>
        </div>
      )}
      {data?.note && <div className="h-card h-note h-dnote"><span className="h-nic"><Icon name="info" size={22} /></span><p className="h-def">{tl(data.note)}</p></div>}

      <section className="h-kpis" aria-label={t('Key figures', 'الأرقام الرئيسية')}>
        {data ? data.kpis.map(k => (
          <KpiCard key={k.key} k={k} ar={ar} open={k.go && canOpen(currentUser, k.go, dept) ? () => go(k.go!) : undefined} />
        )) : blank(7)}
      </section>

      <h2 className="h-sec">{data ? (ar ? `نظرة على ${data.title.ar}` : `${data.title.en} overview`) : '\u00a0'} <small>{t('Every figure from department records', 'كل رقم من سجلات الوحدة')}</small></h2>
      {rows.map((r, i) => <section key={i} className={r.length === 3 ? 'h-r3' : r.length === 2 ? 'h-r2' : 'h-r1'}>{r}</section>)}
      {tables.map(p => <PanelCard key={p.key} p={p} ar={ar} go={go} opener={opener} />)}
      {data?.saved && (
        <article className="h-card" id="saved-reports">
          <header className="h-ch"><div><h2>{t('Saved monthly reports', 'التقارير الشهرية المحفوظة')}</h2><p>{t('The ERP makes one in the first days of each month. Its figures stay as they were.', 'يُعدّ النظام تقريرًا في الأيام الأولى من كل شهر، وتبقى أرقامه كما كانت.')}</p></div></header>
          {savedError && <p className="h-err" role="alert">{savedError}</p>}
          {data.saved.length === 0 ? <p className="h-mute">{t(`The first report is made on ${firstReport.en}.`, `يُعدّ أول تقرير في ${firstReport.ar}.`)}</p> : (
            <ul className="h-dl h-saved">{data.saved.map(r => (
              <li key={r.key}><span className="h-dot h-d-grn" aria-hidden="true" /><div><b>{tl(r.name)}</b><em>{t(`Made on ${shortDay(r.madeOn, false)}`, `أُعدّ في ${shortDay(r.madeOn, true)}`)}</em></div><button type="button" className="h-wb" disabled={making} aria-label={`PDF: ${tl(r.name)}`} onClick={() => void savedPdf(r.key)}>PDF</button></li>
            ))}</ul>
          )}
        </article>
      )}
      {data && (bare.length > 0 || noBudget) && (
        <article className="h-card h-bare">
          <h2 className="h-h2">{t('Nothing to show yet', 'لا شيء لعرضه بعد')}</h2>
          <ul>{bare.map(p => <li key={p.key} data-panel={p.key}>{p.go ? <button type="button" className="h-link" onClick={() => go(p.go!)}>{tl(p.title)}</button> : <b>{tl(p.title)}</b>}<span>{tl(p.empty)}</span></li>)}
            {noBudget && <li data-panel="budget"><b>{t('Budget snapshot', 'لمحة الميزانية')}</b><span>{t('No approved budget line for this fiscal year yet.', 'لا يوجد بند ميزانية معتمد لهذه السنة المالية بعد.')}</span></li>}</ul>
        </article>
      )}
      </>}
    </div>
  );
}

type Opener = (to?: string) => (() => void) | undefined;
const pagePath = (to: string) => (to.startsWith('/') ? to : modulePath(to as ModuleId));

function PanelCard({ p, ar, go, opener }: { p: DeptPanel; ar: boolean; go: (to: string) => void; opener: Opener }) {
  const either = (x: string | L) => typeof x === 'string' ? x : ar ? x.ar : x.en;
  const tl = (x: L | null | undefined) => (x ? (ar ? x.ar : x.en) : '');
  const t = (en: string, a: string) => (ar ? a : en);
  const head = (
    <header className="h-ch"><div><h2>{tl(p.title)}</h2><p>{tl(p.sub)}</p></div>{p.go && <button type="button" className="h-link" onClick={() => go(p.go!)}>{t('Open', 'افتح')}</button>}</header>
  );
  let body: React.ReactNode = null;
  if (p.kind === 'bars') {
    const rowsOf = (rows: typeof p.rows) => { const max = p.max || Math.max(1, ...rows.map(r => r.value)); return rows.map(r => (
      <div key={r.label.en} className="h-brow h-brow4"><span title={tl(r.label)}>{tl(r.label)}</span><span className="h-track"><i style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, ...(r.tone === 'red' ? { background: 'var(--crit)' } : {}) }} /></span><b>{r.display}</b><em className="h-mute">{tl(r.note)}</em></div>
    )); };
    body = p.rows.length === 0 ? <p className="h-mute">{tl(p.empty)}</p> : (<>{rowsOf(p.rows)}{p.extra && p.extra.rows.length > 0 && <><h2 className="h-h2 h-mt">{tl(p.extra.title)}</h2>{rowsOf(p.extra.rows)}</>}</>);
  } else if (p.kind === 'cols') {
    const max = Math.max(1, ...p.cols.map(c => Math.max(c.a, c.b || 0)));
    const total = p.cols.reduce((s, c) => s + c.a + (c.b || 0), 0);
    body = total === 0 ? <p className="h-mute">{tl(p.empty)}</p> : (<>
      <span className="h-leg"><span><i style={{ background: '#4B471A' }} />{tl(p.legend[0])}</span>{p.legend[1] && <span><i style={{ background: '#C9C0A3' }} />{tl(p.legend[1])}</span>}</span>
      <div className="h-cols" role="img" aria-label={p.cols.map(c => `${tl(c.label)} ${c.a}${c.b !== undefined ? '/' + c.b : ''}`).join(', ')}>
        {p.cols.map(c => (
          <div className="h-col" key={c.label.en}>
            <span style={{ height: `${Math.max(3, (c.a / max) * 100)}%`, background: c.a ? '#4B471A' : '#E6E2D8' }}>{c.a > 0 && c.a === max && <em>{c.a}</em>}</span>
            {c.b !== undefined && <span style={{ height: `${Math.max(3, (c.b / max) * 100)}%`, background: '#C9C0A3' }} />}
          </div>
        ))}
      </div>
      <div className="h-xl">{p.cols.map(c => <span key={c.label.en}>{tl(c.label)}</span>)}</div>
    </>);
  } else if (p.kind === 'list') {
    body = p.items.length === 0 ? <p className="h-mute">{tl(p.empty)}</p> : (
      <ul className="h-dl">{p.items.slice(0, 5).map(it => (
        <li key={it.key}><span className={`h-dot h-d-${it.tone === 'red' ? 'red' : it.tone === 'amb' ? 'amb' : 'gry'}`} aria-hidden="true" /><RowText title={either(it.title)} meta={either(it.meta)} open={opener(it.go || (p.go && openAt(pagePath(p.go), it.key)))} />{it.pill && <span className={`h-pill h-${it.tone === 'red' ? 'redp' : it.tone === 'grn' ? 'ok' : it.tone === 'blu' ? 'blu' : it.tone === 'amb' ? 'amb' : 'gry'}`}>{tl(it.pill)}</span>}</li>
      ))}</ul>
    );
  } else if (p.kind === 'table') {
    body = p.rows.length === 0 ? <p className="h-mute">{tl(p.empty)}</p> : (
      <div className="h-scroll"><table className="h-table">
        <thead><tr>{p.head.map(h => <th scope="col" key={h.en}>{tl(h)}</th>)}</tr></thead>
        <tbody>{p.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{j === 0 ? <bdi className="h-ref">{c}</bdi> : c}</td>)}</tr>)}</tbody>
      </table></div>
    );
  }
  return <article className="h-card" data-panel={p.key}>{head}{body}{p.note && <p className="h-def">{tl(p.note)}</p>}</article>;
}

function DeadlinesCard({ deadlines, now, ar, go, opener, calendarGo }: { deadlines: DeptData['deadlines']; now: Date; ar: boolean; go: (to: string) => void; opener: Opener; calendarGo?: string }) {
  const t = (en: string, a: string) => (ar ? a : en);
  const late = deadlines.filter(d => d.days < 0), next = deadlines.filter(d => d.days >= 0);
  // Late work comes first, but never hides everything that is still ahead.
  const shown = [...late.slice(0, Math.max(2, 4 - next.length)), ...next].slice(0, 4);
  const marks = new Map<string, number>();
  for (const d of deadlines) marks.set(d.date, (marks.get(d.date) || 0) + 1);
  const s0 = new Date(now); s0.setDate(now.getDate() - now.getDay() - 7);
  const days = Array.from({ length: 21 }, (_, i) => { const d = new Date(s0); d.setDate(s0.getDate() + i); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return { d, iso, n: marks.get(iso) || 0, today: d.toDateString() === now.toDateString() }; });
  return (
    <article className="h-card">
      <header className="h-ch"><div><h2>{t('Upcoming deadlines', 'المواعيد القادمة')}</h2><p>{t('Late first, then the next 30 days', 'المتأخر أولًا ثم الأيام الـ30 القادمة')}</p></div>{late.length > 0 && <span className="h-pill h-redp">{t(`${late.length} late`, `${late.length} متأخرة`)}</span>}{calendarGo && <button type="button" className="h-link" onClick={() => go(calendarGo)}>{t('Calendar', 'التقويم')}</button>}</header>
      <div className="h-cal">
        {(ar ? ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']).map(d => <span key={d} className="h-cw">{d}</span>)}
        {days.map(c => <span key={c.iso} className={`h-cd ${c.today ? 'h-ctoday' : ''} ${c.n ? (c.n > 1 ? 'h-chot' : 'h-cone') : ''}`}>{c.d.getDate()}{c.n > 0 && <em>{c.n}</em>}</span>)}
      </div>
      {deadlines.length === 0 ? <p className="h-mute">{t('No deadlines in the next 30 days.', 'لا مواعيد في الأيام الـ30 القادمة.')}</p> : (
        <ul className="h-dls">{shown.map((d, i) => (
          <li key={i + d.date + d.title}><span className="h-dd">{ar ? MONTH_AR[Number(d.date.slice(5, 7)) - 1] : MONTH_EN[Number(d.date.slice(5, 7)) - 1].toUpperCase()}<b>{Number(d.date.slice(8))}</b></span><RowText title={d.title} meta={ar ? d.source.ar : d.source.en} open={opener(d.go)} /><span className={`h-pill ${d.days < 0 ? 'h-redp' : d.days <= 1 ? 'h-amb' : ''}`}>{daysText(d.days, ar)}</span></li>
        ))}</ul>
      )}
    </article>
  );
}

function BudgetCard({ b, ar, go, canOpenBudget }: { b: NonNullable<DeptData['budget']>; ar: boolean; go: (to: string) => void; canOpenBudget: boolean }) {
  const t = (en: string, a: string) => (ar ? a : en);
  const aed = (n: number) => `${t('AED', 'د.إ')} ${n < 0 ? '−' : ''}${money(Math.abs(n))}`;
  const pill = b.status === 'over' ? <span className="h-pill h-redp">{t('Over budget', 'تجاوز الميزانية')}</span>
    : b.status === 'watch' ? <span className="h-pill h-amb">{t('Watch', 'مراقبة')}</span>
    : b.status === 'ok' ? <span className="h-pill h-ok">{t('On track', 'ضمن الخطة')}</span> : null;
  const head = (
    <header className="h-ch"><div><h2>{t('Budget snapshot', 'لمحة الميزانية')}</h2><p>{ar ? b.scope.ar : b.scope.en}</p></div>{pill}</header>
  );
  if (b.status === 'none') {
    return (
      <article className="h-card" data-panel="budget-snapshot">{head}
        <p className="h-mute">{t('No approved budget line for this fiscal year yet. Figures appear here once Finance approves the budget.', 'لا يوجد بند ميزانية معتمد لهذه السنة المالية بعد. تظهر الأرقام هنا بعد اعتماد المالية للميزانية.')}</p>
        <div className="h-bs-ft"><span />{canOpenBudget && <button type="button" className="h-link" onClick={() => go(b.go)}>{t('Open budget', 'افتح الميزانية')}</button>}</div>
      </article>
    );
  }
  const w = (n: number) => `${Math.min(100, Math.max(0, (n / b.approved) * 100))}%`;
  const spentPct = (b.spent / b.approved) * 100;
  const pctText = spentPct > 0 && spentPct < 0.1 ? '<0.1%' : `${spentPct.toFixed(spentPct > 0 && spentPct < 10 ? 1 : 0)}%`;
  return (
    <article className="h-card" data-panel="budget-snapshot">{head}
      <div className="h-bs-big">{aed(b.spent)} <small>{t(`spent of ${aed(b.approved)} approved`, `مصروف من ${aed(b.approved)} معتمد`)}</small></div>
      <div className="h-bs-bar" role="img" aria-label={t(`Spent ${pctText}, committed ${aed(b.committed)}, available ${aed(b.available)}`, `المصروف ${pctText}، الملتزم ${aed(b.committed)}، المتاح ${aed(b.available)}`)}>
        <i style={{ width: w(b.spent), background: '#004D72' }} /><i style={{ width: w(Math.min(b.committed, Math.max(0, b.approved - b.spent))), background: '#A9C4D2' }} />
      </div>
      <div className="h-bs-k">
        <div><small><i style={{ background: '#004D72' }} />{t('Spent', 'المصروف')}</small><b>{pctText}</b></div>
        <div><small><i style={{ background: '#A9C4D2' }} />{t('Committed', 'الملتزم')}</small><b>{aed(b.committed)}</b></div>
        <div><small><i style={{ background: '#ECEAE2' }} />{t('Available', 'المتاح')}</small><b className={b.available < 0 ? 'h-red' : undefined}>{aed(b.available)}</b></div>
      </div>
      {b.topLines.length > 0 && <ul className="h-bs-lines" aria-label={t('Budget lines', 'بنود الميزانية')}>{b.topLines.map((l, i) => (
        <li key={l.label + i}><span title={l.label}>{l.label}</span><span className="h-track"><i style={{ width: `${Math.max(2, Math.min(100, l.usedPct))}%`, ...(l.usedPct > 100 ? { background: 'var(--crit)' } : {}) }} /></span><b>{aed(l.allocated)}</b><em>{Math.round(l.usedPct)}%</em></li>
      ))}</ul>}
      <div className="h-bs-ft">
        <span>{t(`${b.lines} approved budget ${b.lines === 1 ? 'line' : 'lines'}`, `${b.lines} بند ميزانية معتمد`)}</span>
        {canOpenBudget && <button type="button" className="h-link" onClick={() => go(b.go)}>{t('Open budget', 'افتح الميزانية')}</button>}
      </div>
    </article>
  );
}
