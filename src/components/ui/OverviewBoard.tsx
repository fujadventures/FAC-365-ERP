'use client';

import { useEffect, useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { reqGroup, isOverdue, holderOf, lastTouch, fmtAge, STATUS_LABEL, deptName, catName, type ReqGroup } from './requestModel';
import s from './OverviewBoard.module.css';

/**
 * Overview for heads of unit and the Director General (research §C10, "Insight
 * page"). Every number is computed from request records in the system, with
 * its definition beside it. Strategic indicators are NOT shown until the
 * Strategic Planning & Performance Office approves their cards — no figure is
 * invented to fill the space. Read-only: it changes no workflow.
 */
const PART_C: Record<string, string> = { pending: '#9A6A0A', returned: '#005172', progress: '#4B471A' };
const MONTH_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function OverviewBoard({ canSeeCentre }: { canSeeCentre: boolean }) {
  const { currentUser, requests, lang, setActiveModule } = useERP() as any;
  const ar = lang === 'ar';
  const myDept = currentUser?.dept || '';
  const [scope, setScope] = useState<'unit' | 'centre'>(canSeeCentre ? 'centre' : 'unit');
  const [period, setPeriod] = useState<'month' | 'quarter'>('month');
  const [filter, setFilter] = useState<ReqGroup | 'late' | null>(null);
  const now = useMemo(() => new Date(), []);
  const [grown, setGrown] = useState(false);
  useEffect(() => { const t = setTimeout(() => setGrown(true), 120); return () => clearTimeout(t); }, []);

  const v = useMemo(() => {
    const all = ((requests || []) as any[]).filter(r =>
      scope === 'centre' || r.targetDept === myDept || r.submittedDept === myDept);
    const open = all.filter(r => reqGroup(r) !== 'done');
    const parts = { pending: 0, returned: 0, progress: 0 } as Record<string, number>;
    for (const r of open) parts[reqGroup(r)]++;
    const late = open.filter(r => isOverdue(r, now));

    const spanDays = period === 'month' ? 30 : 91;
    const from = now.getTime() - spanDays * 864e5, prevFrom = from - spanDays * 864e5;
    const approvalDays = (lo: number, hi: number) => {
      const xs: number[] = [];
      for (const r of all) {
        const start = Date.parse(r.date || '');
        const done = (r.history || []).find((h: any) => /approv/i.test(h.action));
        const end = done ? Date.parse(done.date) : NaN;
        if (Number.isFinite(start) && Number.isFinite(end) && end >= lo && end < hi) xs.push((end - start) / 864e5);
      }
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    };
    const avg = approvalDays(from, now.getTime() + 1), prevAvg = approvalDays(prevFrom, from);

    // Submitted vs completed — 8 weeks (month view) or 6 months (quarter view).
    const buckets: { label: string; lo: number; hi: number; sub: number; done: number }[] = [];
    if (period === 'month') {
      for (let i = 7; i >= 0; i--) {
        const hi = now.getTime() - i * 7 * 864e5, lo = hi - 7 * 864e5, d = new Date(lo);
        buckets.push({ label: `${d.getDate()}/${d.getMonth() + 1}`, lo, hi, sub: 0, done: 0 });
      }
    } else {
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1), e = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        buckets.push({ label: (ar ? MONTH_AR : MONTH_EN)[d.getMonth()], lo: d.getTime(), hi: e.getTime(), sub: 0, done: 0 });
      }
    }
    for (const r of all) {
      const t = Date.parse(r.date || ''), rd = Date.parse(r.resolvedDate || '');
      for (const b of buckets) {
        if (t >= b.lo && t < b.hi) b.sub++;
        if (rd >= b.lo && rd < b.hi) b.done++;
      }
    }
    const mx = Math.max(1, ...buckets.map(b => Math.max(b.sub, b.done)));
    const topDone = buckets.reduce((m, b) => (b.done > m.done ? b : m), buckets[0]);

    // Workload: open requests by who holds them (unit) or by target unit (centre).
    const loadMap = new Map<string, { open: number; late: number }>();
    for (const r of open) {
      const k = scope === 'centre' ? (r.targetDept || '—') : holderOf(r);
      const x = loadMap.get(k) || { open: 0, late: 0 };
      x.open++; if (isOverdue(r, now)) x.late++;
      loadMap.set(k, x);
    }
    const load = [...loadMap.entries()].sort((a, b) => b[1].open - a[1].open).slice(0, 6);
    const lmax = Math.max(1, ...load.map(x => x[1].open));

    const typeMap = new Map<string, number>();
    for (const r of all) { const t = Date.parse(r.date || ''); if (t >= from) typeMap.set(r.category || r.type || '—', (typeMap.get(r.category || r.type || '—') || 0) + 1); }
    const types = [...typeMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const tmax = Math.max(1, ...types.map(x => x[1]));
    const ttot = [...typeMap.values()].reduce((a, b) => a + b, 0);

    const items = open
      .filter(r => !filter || (filter === 'late' ? isOverdue(r, now) : reqGroup(r) === filter))
      .sort((a, b) => lastTouch(a) - lastTouch(b));

    return { all, open, parts, late, avg, prevAvg, buckets, mx, topDone, load, lmax, types, tmax, ttot, items };
  }, [requests, scope, period, filter, myDept, now, ar]);

  const stLabel = (g: ReqGroup) => (ar ? STATUS_LABEL[g].ar : STATUS_LABEL[g].en);
  const days = (x: number) => (ar ? `${x.toFixed(1)} يوم` : `${x.toFixed(1)} days`);
  const title = scope === 'centre' ? (ar ? 'لوحة متابعة المركز' : 'Centre overview') : (ar ? `لوحة متابعة ${deptName(myDept, true)}` : `${myDept} overview`);
  const periodName = period === 'month' ? (ar ? 'آخر 30 يومًا' : 'Last 30 days') : (ar ? 'آخر 3 أشهر' : 'Last 3 months');
  const asOf = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const totalOpen = v.open.length;
  const openReq = () => setActiveModule('requests');

  return (
    <section id="overview" className={s.wrap} dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'} aria-labelledby="ov-title">
      <div className={s.top}>
        <div className={s.titles}>
          <h2 id="ov-title" className={s.title}>{title}</h2>
          <p className={s.muted}>{ar ? `البيانات حتى اليوم ${asOf}، من سجلات الطلبات في النظام.` : `Data as of today ${asOf}, from request records in the system.`}</p>
        </div>
        <div className={s.controls}>
          {canSeeCentre && (
            <div className={s.seg} role="group" aria-label={ar ? 'النطاق' : 'Scope'}>
              <button type="button" aria-pressed={scope === 'unit'} onClick={() => { setScope('unit'); setFilter(null); }}>{ar ? 'وحدتي' : 'My unit'}</button>
              <button type="button" aria-pressed={scope === 'centre'} onClick={() => { setScope('centre'); setFilter(null); }}>{ar ? 'المركز كاملًا' : 'Whole Centre'}</button>
            </div>
          )}
          <div className={s.seg} role="group" aria-label={ar ? 'الفترة' : 'Period'}>
            <button type="button" aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>{ar ? 'آخر 30 يومًا' : 'Last 30 days'}</button>
            <button type="button" aria-pressed={period === 'quarter'} onClick={() => setPeriod('quarter')}>{ar ? 'آخر 3 أشهر' : 'Last 3 months'}</button>
          </div>
        </div>
      </div>

      <div className={s.row3}>
        <div className={s.card}>
          <h3 className={s.h3}>{ar ? 'الطلبات المفتوحة الآن' : 'Requests open now'}</h3>
          <div className={s.donutRow}>
          {totalOpen > 0 && (() => {
            const C = 2 * Math.PI * 60; let acc = 0;
            return (
              <svg className={s.donut} width="140" height="140" viewBox="0 0 160 160" aria-hidden="true">
                <circle cx="80" cy="80" r="60" fill="none" stroke="#F0EDE6" strokeWidth="22" />
                <g transform="rotate(-90 80 80)">
                  {(['pending', 'returned', 'progress'] as ReqGroup[]).map(k => {
                    const len = (v.parts[k] / totalOpen) * C; const off = -acc; acc += len;
                    return <circle key={k} cx="80" cy="80" r="60" fill="none" stroke={PART_C[k]} strokeWidth="22"
                      strokeDasharray={`${grown ? len : 0} ${C}`} strokeDashoffset={off} style={{ transition: 'stroke-dasharray .7s cubic-bezier(.2,.7,.2,1)' }} />;
                  })}
                </g>
                <text x="80" y="76" textAnchor="middle" fontSize="30" fontWeight="800" fill="currentColor">{totalOpen}</text>
                <text x="80" y="100" textAnchor="middle" fontSize="12" fill="#5F5B51">{ar ? 'مفتوح' : 'open'}</text>
              </svg>
            );
          })()}
          <div className={s.legendCol}>
            {(['pending', 'returned', 'progress'] as ReqGroup[]).map(k => (
              <button key={k} type="button" className={s.lgb} aria-pressed={filter === k} onClick={() => setFilter(filter === k ? null : k)}>
                <span className={s.dot} style={{ background: PART_C[k] }} />{stLabel(k)} · {v.parts[k]}
              </button>
            ))}
          </div>
          </div>
          <span className={s.muted}>{ar ? 'اختر حالة لعرض طلباتها في الجدول أدناه.' : 'Select a status to list its requests in the table below.'}</span>
        </div>
        <div className={s.card}>
          <h3 className={s.h3}>{ar ? 'متوسط زمن الاعتماد' : 'Average time to approve'}</h3>
          <span className={s.big}>{v.avg === null ? '—' : days(v.avg)}</span>
          <span className={s.muted}>
            {v.avg === null
              ? (ar ? `لا توجد طلبات معتمدة في ${periodName} بعد.` : `No requests approved in the ${periodName.toLowerCase()} yet.`)
              : v.prevAvg === null ? (ar ? 'لا توجد بيانات للفترة السابقة.' : 'No data for the previous period.')
              : (ar ? `في الفترة السابقة: ${days(v.prevAvg)}` : `Previous period: ${days(v.prevAvg)}`)}
          </span>
          <span className={s.muted}>{ar ? 'من تاريخ التقديم إلى أول اعتماد. لا يوجد مستهدف معتمد لهذا المؤشر بعد.' : 'From submission to first approval. No approved target for this indicator yet.'}</span>
        </div>
        <div className={s.card}>
          <h3 className={s.h3}>{ar ? 'طلبات متأخرة' : 'Overdue requests'}</h3>
          <span className={s.big} style={{ color: v.late.length ? '#A32A22' : '#1F6E43' }}>{v.late.length}</span>
          <span className={s.muted}>{ar ? 'تجاوزت الموعد المحدد في الطلب (SLA أو تاريخ الاستحقاق).' : 'Past the deadline set on the request (SLA or due date).'}</span>
          {v.late.length > 0 && <button type="button" className={s.link} onClick={() => setFilter('late')}>{ar ? 'اعرض المتأخرة' : 'Show overdue'}</button>}
        </div>
      </div>

      <div className={s.row2}>
        <div className={s.card}>
          <div className={s.head}>
            <h3 className={s.h3}>{ar ? 'المقدَّمة والمنجزة' : 'Submitted and completed'} · {period === 'month' ? (ar ? 'آخر 8 أسابيع' : 'last 8 weeks') : (ar ? 'آخر 6 أشهر' : 'last 6 months')}</h3>
            <div className={s.legendStatic}>
              <span><i className={s.dot} style={{ background: '#C9C0A3' }} />{ar ? 'مقدَّمة' : 'Submitted'}</span>
              <span><i className={s.dot} style={{ background: '#4B471A' }} />{ar ? 'منجزة' : 'Completed'}</span>
            </div>
          </div>
          <div className={s.cols} role="img" aria-label={ar ? `مقدَّمة ${v.buckets.reduce((a, b) => a + b.sub, 0)}، ومنجزة ${v.buckets.reduce((a, b) => a + b.done, 0)}` : `Submitted ${v.buckets.reduce((a, b) => a + b.sub, 0)}, completed ${v.buckets.reduce((a, b) => a + b.done, 0)}`}>
            {v.buckets.map(b => (
              <div key={b.label} className={s.col}>
                <div className={s.pair}>
                  <span style={{ height: grown ? `${(b.sub / v.mx) * 86}%` : '3%', background: '#C9C0A3' }} />
                  <span style={{ height: grown ? `${(b.done / v.mx) * 86}%` : '3%', background: b === v.topDone ? '#A85622' : '#4B471A' }}>
                    {b === v.topDone && b.done > 0 && <em className={s.tip}>{b.done}</em>}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div className={s.colLabels}>{v.buckets.map(b => <span key={b.label}>{b.label}</span>)}</div>
        </div>

        <div className={s.card}>
          <h3 className={s.h3}>{scope === 'centre' ? (ar ? 'الطلبات المفتوحة حسب الوحدة' : 'Open requests by unit') : (ar ? 'الطلبات المفتوحة حسب المسؤول' : 'Open requests by holder')}</h3>
          {v.load.length === 0 ? <p className={s.muted}>{ar ? 'لا توجد طلبات مفتوحة.' : 'No open requests.'}</p> : v.load.map(([name, x]) => (
            <div key={name} className={s.barRow}>
              <span className={s.barName}>{scope === 'centre' ? deptName(name, ar) : name}</span>
              <div className={s.barTrack}><span style={{ width: grown ? `${(x.open / v.lmax) * 100}%` : '0%' }} /></div>
              <span className={s.num}>{x.open}</span>
              <span className={`${s.pill} ${x.late ? s.red : s.grn}`}>{x.late ? (ar ? `${x.late} متأخر` : `${x.late} overdue`) : (ar ? 'لا متأخر' : 'None overdue')}</span>
            </div>
          ))}
        </div>

        <div className={s.card}>
          <h3 className={s.h3}>{ar ? 'الطلبات المقدَّمة حسب النوع' : 'Requests submitted by type'} · {periodName}</h3>
          {v.types.length === 0 ? <p className={s.muted}>{ar ? 'لم يُقدَّم أي طلب في هذه الفترة.' : 'No requests were submitted in this period.'}</p> : v.types.map(([name, n]) => (
            <div key={name} className={s.barRow} style={{ gridTemplateColumns: 'minmax(120px,1.2fr) minmax(0,2fr) 32px' }}>
              <span className={s.barName}>{catName(name, ar)}</span>
              <div className={s.barTrack}><span style={{ width: grown ? `${(n / v.tmax) * 100}%` : '0%', background: '#4B471A' }} /></div>
              <span className={s.num}>{n}</span>
            </div>
          ))}
          {v.ttot > 0 && <span className={s.muted}>{ar ? `المجموع ${v.ttot}` : `Total ${v.ttot}`}</span>}
        </div>
      </div>

      <div className={s.card}>
        <div className={s.head}>
          <h3 className={s.h3}>{ar ? 'أقدم الطلبات المفتوحة' : 'Oldest open requests'}</h3>
          <div className={s.filterLine}>
            {filter && <span className={`${s.pill} ${s.blu}`}>{filter === 'late' ? (ar ? 'المتأخرة فقط' : 'Overdue only') : stLabel(filter as ReqGroup)}</span>}
            {filter && <button type="button" className={s.link} onClick={() => setFilter(null)}>{ar ? 'إلغاء التصفية' : 'Clear filter'}</button>}
            <span className={s.muted}>{ar ? `يعرض ${Math.min(8, v.items.length)} من ${v.items.length}` : `Showing ${Math.min(8, v.items.length)} of ${v.items.length}`}</span>
          </div>
        </div>
        {v.items.length === 0 ? <p className={s.muted}>{ar ? 'لا توجد طلبات مفتوحة بهذه الحالة.' : 'No open requests with this status.'}</p> : (
          <div className={s.scroll}>
            <table className={s.table}>
              <thead><tr>
                <th scope="col">{ar ? 'الرقم المرجعي' : 'Reference'}</th><th scope="col">{ar ? 'الطلب' : 'Request'}</th>
                <th scope="col">{ar ? 'عند' : 'With'}</th><th scope="col">{ar ? 'الحالة' : 'Status'}</th><th scope="col">{ar ? 'آخر حركة' : 'Last action'}</th><th scope="col"><span className={s.sr}>{ar ? 'إجراء' : 'Action'}</span></th>
              </tr></thead>
              <tbody>
                {v.items.slice(0, 8).map(r => {
                  const g = reqGroup(r), late = isOverdue(r, now);
                  return (
                    <tr key={r.id}>
                      <td><bdi className={s.ref}>{r.id}</bdi></td>
                      <td>{r.title}</td>
                      <td>{holderOf(r)}</td>
                      <td><span className={`${s.pill} ${s[STATUS_LABEL[g].cls]}`}>{stLabel(g)}</span></td>
                      <td style={late ? { color: '#A32A22', fontWeight: 700 } : undefined}>{fmtAge(lastTouch(r), now, ar)}{late ? (ar ? ' · متأخر' : ' · overdue') : ''}</td>
                      <td><button type="button" className={s.btn} onClick={openReq}>{ar ? 'افتح' : 'Open'}</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className={`${s.card} ${s.note}`}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#005172" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
        <div>
          <h3 className={s.h3}>{ar ? 'مؤشرات الأداء الاستراتيجية' : 'Strategic performance indicators'}</h3>
          <p className={s.muted}>{ar
            ? 'لم تُعتمد بطاقات المؤشرات بعد. تظهر هنا بأرقامها الفعلية فور اعتمادها من مكتب التخطيط الاستراتيجي والأداء، ولا يُعرض أي رقم قبل ذلك.'
            : 'Indicator cards are not approved yet. They appear here with real figures once the Strategic Planning & Performance Office approves them. No figure is shown before then.'}</p>
        </div>
      </div>
    </section>
  );
}
