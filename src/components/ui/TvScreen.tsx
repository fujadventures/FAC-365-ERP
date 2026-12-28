'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import { canOpen } from '@/lib/can-open';
import { DEPT_NAMES } from '@/lib/dept-dash/names';
import type { TvData, TvPanel } from '@/lib/dept-dash/tv';
import { TV_DEPTS, TV_PATH } from '@/lib/dept-dash/tv-list';
import { modulePath, navigateTo } from '@/lib/erp-routes';
import type { ModuleId } from '@/types';

/*
 * One department in large type, for a TV on the wall. The server sends figures
 * only (dept-dash/tv.ts). The pages change by themselves and nothing here can
 * be pressed except the small bar that comes when the mouse moves.
 */

const TURN = 30_000;
const REFRESH = 60_000;
const BAR = 4_000;
const TONES: Record<string, string> = { red: 'var(--crit)', amb: 'var(--sun)', grn: 'var(--moss)' };

export default function TvScreen({ dept }: { dept: string }) {
  const { currentUser, lang } = useERP();
  const ar = lang === 'ar';
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const w = (words: { en: string; ar: string }) => ar ? words.ar : words.en;
  const choices = TV_DEPTS.filter(id => canOpen(currentUser, id));
  const id = dept || choices[0] || '';
  const [got, setGot] = useState<{ dept: string; data: TvData; at: number } | null>(null);
  const [problem, setProblem] = useState<{ dept: string; text: string } | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [turn, setTurn] = useState(0);
  const [bar, setBar] = useState(true);
  const [full, setFull] = useState(false);
  const hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const response = await apiFetch(`/api/dashboard/dept/${encodeURIComponent(id)}?view=tv`);
      const body = await response.json();
      if (response.ok) { setGot({ dept: id, data: body, at: Date.now() }); setProblem(null); }
      // What was shown stays on the wall with its age. A refused screen has nothing to keep.
      else { if (response.status === 403 || response.status === 404) setGot(null); setProblem({ dept: id, text: String(body.error || '') }); }
    } catch { setProblem({ dept: id, text: '' }); }
  }, [id]);
  useEffect(() => { void load(); const timer = setInterval(() => void load(), REFRESH); return () => clearInterval(timer); }, [load]);
  useEffect(() => { setNow(new Date()); const timer = setInterval(() => setNow(new Date()), 5_000); return () => clearInterval(timer); }, []);
  useEffect(() => { setTurn(0); const timer = setInterval(() => setTurn(n => n + 1), TURN); return () => clearInterval(timer); }, [id]);
  const wake = useCallback(() => { setBar(true); clearTimeout(hide.current); hide.current = setTimeout(() => setBar(false), BAR); }, []);
  useEffect(() => {
    wake();
    const change = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', change);
    // The page under the TV must not scroll or show its bar.
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { clearTimeout(hide.current); document.removeEventListener('fullscreenchange', change); document.body.style.overflow = before; };
  }, [wake]);

  const close = () => { if (document.fullscreenElement) void document.exitFullscreen(); navigateTo(id ? modulePath(id as ModuleId) : '/'); };
  if (typeof document === 'undefined') return null;

  const data = got?.dept === id ? got.data : null;
  const at = data ? turn % Math.max(1, data.pages.length) : 0;
  const page = data?.pages[at];
  const zone = { timeZone: 'Asia/Dubai' } as const;
  const minutes = got && now ? Math.max(0, Math.floor((now.getTime() - got.at) / 60_000)) : 0;
  const old = minutes >= 3;
  const age = minutes < 1 ? t('Updated just now', 'حُدّث الآن') : minutes === 1 ? t('Updated a minute ago', 'حُدّث قبل دقيقة') : t(`Updated ${minutes} minutes ago`, `حُدّث قبل ${minutes} دقائق`);
  const wrong = !id ? t('Your account has no department with a TV screen.', 'لا توجد لحسابك إدارة لها شاشة عرض.')
    : !data && problem?.dept === id ? (ar ? 'تعذّر عرض هذه الشاشة.' : problem.text || 'The figures could not be loaded. The screen tries again every minute.') : '';

  return createPortal(
    <div className={`tv${bar ? '' : ' still'}`} dir={ar ? 'rtl' : 'ltr'} lang={lang} data-no-translate onPointerMove={wake} onKeyDown={wake} onFocus={wake}>
      <header>
        <div><h1>{data ? w(data.title) : DEPT_NAMES[id] ? w(DEPT_NAMES[id].title) : t('TV screen', 'شاشة العرض')}</h1>
          <p>{now ? now.toLocaleDateString(ar ? 'ar-AE-u-nu-latn' : 'en-GB', { ...zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(',', '') : ''}</p></div>
        <div><time>{now ? now.toLocaleTimeString('en-GB', { ...zone, hour: '2-digit', minute: '2-digit' }) : ''}</time>{got && data ? <p className={old ? 'old' : undefined}>{age}</p> : null}</div>
      </header>
      {data?.alert ? <p className="tv-alert" role="status">{w(data.alert)}</p> : null}
      {wrong ? <p className="tv-none" role="status">{wrong}</p> : !page ? <p className="tv-none" role="status">{t('Loading…', 'جارٍ التحميل…')}</p> : <>
        {page.cards.length ? <div className="tv-cards">{page.cards.map(card => (
          <section key={card.key}><h2><i aria-hidden="true" style={{ background: card.color }} />{w(card.label)}</h2><b style={card.tone ? { color: TONES[card.tone] } : undefined}>{w(card.value)}</b><p>{card.meta ? w(card.meta) : ''}</p></section>
        ))}</div> : null}
        {page.panels.length ? <div className="tv-panels">{page.panels.map(panel => <Panel key={panel.key} panel={panel} w={w} ar={ar} />)}</div> : null}
      </>}
      <footer>
        <span>{t('No names, money or requests on this screen', 'لا أسماء ولا مبالغ ولا طلبات على هذه الشاشة')}</span>
        {data && data.pages.length > 1 ? <span>{t(`${at + 1} of ${data.pages.length} · changes every 30 seconds`, `${at + 1} من ${data.pages.length} · تتغير كل 30 ثانية`)}</span> : null}
      </footer>
      <div className="tv-bar" role="group" aria-label={t('Screen controls', 'أدوات الشاشة')}>
        {choices.length > 1 ? <select aria-label={t('Department', 'الإدارة')} value={id} onChange={e => navigateTo(`${TV_PATH}/${e.target.value}`, true)}>{choices.map(item => <option key={item} value={item}>{w(DEPT_NAMES[item].title)}</option>)}</select> : null}
        {data && data.pages.length > 1 ? <button type="button" onClick={() => setTurn(n => n + 1)}>{t('Next page', 'الصفحة التالية')}</button> : null}
        <button type="button" onClick={() => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => undefined); }}>{full ? t('Leave full screen', 'إنهاء ملء الشاشة') : t('Full screen', 'ملء الشاشة')}</button>
        <button type="button" onClick={close}>{t('Close', 'إغلاق')}</button>
      </div>
    </div>, document.body);
}

function Panel({ panel, w, ar }: { panel: TvPanel; w: (words: { en: string; ar: string }) => string; ar: boolean }) {
  const of = (display: string) => ar ? display.replace(' of ', ' من ') : display;
  const empty = panel.kind === 'bars' ? !panel.rows.length : panel.kind === 'list' ? !panel.items.length : !panel.cols.some(col => col.a || col.b);
  const top = panel.kind === 'cols' ? Math.max(1, ...panel.cols.flatMap(col => [col.a, col.b || 0])) : 1;
  return (
    <section>
      <h2>{w(panel.title)}</h2>
      {empty ? <p className="tv-empty">{w(panel.empty)}</p>
        : panel.kind === 'bars' ? <ul className="tv-bars">{panel.rows.map((row, i) => <li key={i}><span><b dir="auto">{w(row.label)}</b><span>{of(row.display)}{row.note ? ` ${w(row.note)}` : ''}</span></span><i aria-hidden="true"><i style={{ width: `${Math.min(100, row.value / panel.max * 100)}%`, background: TONES[row.tone || 'grn'] }} /></i></li>)}</ul>
          : panel.kind === 'list' ? <ul className="tv-list">{panel.items.map((item, i) => <li key={i}><i aria-hidden="true" style={{ background: item.color }} /><b dir="auto">{w(item.title)}</b><span>{w(item.meta)}</span></li>)}</ul>
            : <><div className="tv-cols">{panel.cols.map((col, i) => <div key={i}><div>{[col.a, ...(col.b === undefined ? [] : [col.b])].map((n, j) => <span key={j}><b>{n}</b><i aria-hidden="true" style={{ height: `${n / top * 78}%`, background: j ? 'var(--sun)' : 'var(--ocean)' }} /></span>)}</div><p>{w(col.label)}</p></div>)}</div>
              {panel.legend.length > 1 ? <p className="tv-legend">{panel.legend.map((name, j) => <span key={j}><i aria-hidden="true" style={{ background: j ? 'var(--sun)' : 'var(--ocean)' }} />{w(name)}</span>)}</p> : null}</>}
    </section>
  );
}
