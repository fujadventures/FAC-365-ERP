'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { canOpen } from '@/lib/can-open';
import { openAt, type L } from '@/lib/dept-dash/core';
import type { DeptMine, MineRow } from '@/lib/dept-dash/mine';
import type { Job, UnitWork, WorkAct } from '@/lib/dept-dash/work';
import { navigateTo } from '@/lib/erp-routes';
import { daysText, Icon, KpiCard, RowText, type IconName } from './DeptParts';
import { DEPT_NAMES } from '@/lib/dept-dash/names';
import ItHelp from './ItHelp';
import { deptName } from './requestModel';

/*
 * The three views of a department's address: the manager sees the unit, the
 * officer sees their own jobs, and a person of another department sees what they
 * asked for. Taking a job or reminding somebody is the owning module's own call,
 * so that module still decides who may do it.
 */
const SHORT = 4;
const DATE = (iso: string, ar: boolean) => new Intl.DateTimeFormat(ar ? 'ar-AE-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
type Opener = (to?: string) => (() => void) | undefined;
interface Shared { ar: boolean; opener: Opener; onDone: (said: string) => void }

const whenOf = (job: Job, ar: boolean) => {
  if (!job.due || job.days === null) return ar ? 'بلا موعد' : 'No date';
  if (job.late) return job.days === 0 ? (ar ? 'متأخر منذ اليوم' : 'Late since today') : daysText(job.days, ar);
  return job.days === 0 ? (ar ? 'يُنجز اليوم' : 'Finish today') : ar ? `حتى ${DATE(job.due, ar)}` : `Finish by ${DATE(job.due, ar)}`;
};
const PRIORITY_AR: Record<string, string> = { Critical: 'حرجة', Urgent: 'عاجلة', High: 'عالية', Medium: 'متوسطة', Low: 'منخفضة' };
const toneOf = (job: Job) => job.late ? 'red' : job.days !== null && job.days <= 1 ? 'amb' : 'gry';

export function Card({ title, pill, tone = '', more, children, focusRef }: { title: string; pill?: string; tone?: string; more?: { label: string; run: () => void }; children: ReactNode; focusRef?: React.Ref<HTMLHeadingElement> }) {
  return <article className="h-card">
    <header className="h-nh"><h2 ref={focusRef} tabIndex={focusRef ? -1 : undefined}>{title}</h2>{pill && <span className={`h-pill ${tone}`}>{pill}</span>}{more && <button type="button" className="h-link" onClick={more.run}>{more.label}</button>}</header>
    {children}
  </article>;
}

/** A list of jobs; the first ones, or all of them after "See all". */
function Jobs({ jobs, meta, label, acts, empty, ar, opener, onDone, all }: Shared & { jobs: Job[]; meta: (job: Job) => string; label: (job: Job) => string; acts: WorkAct['kind'][]; empty: string; all: boolean }) {
  const t = (en: string, a: string) => (ar ? a : en);
  const [busy, setBusy] = useState('');
  const sending = useRef(false);
  const [error, setError] = useState('');
  const run = async (job: Job, act: WorkAct) => {
    if (sending.current) return;
    sending.current = true; setBusy(job.key); setError('');
    try {
      await apiJson(act.url, { method: act.method || 'POST', body: JSON.stringify({ operationId: crypto.randomUUID(), ...act.body }) });
      onDone(`${act.kind === 'take' ? t('Now on your list', 'أصبح في قائمتك') : t('Reminder sent', 'أُرسل التذكير')}: ${job.title}`);
    } catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : t('This could not be saved. Please try again.', 'تعذّر الحفظ. حاول مرة أخرى.')); }
    sending.current = false; setBusy('');
  };
  if (!jobs.length) return <p className="h-mute">{empty}</p>;
  return <>
    {error && <p className="h-err" role="alert">{error}</p>}
    <ul className={`h-dl ${all ? 'h-all' : ''}`}>{(all ? jobs : jobs.slice(0, SHORT)).map(job => {
      const act = job.act && acts.includes(job.act.kind) ? job.act : undefined;
      const open = opener(job.go);
      const word = act ? act.kind === 'take' ? t('Take', 'استلم') : t('Remind', 'ذكّر') : label(job);
      return <li key={job.key}><span className={`h-dot h-d-${toneOf(job)}`} aria-hidden="true" /><RowText title={job.title} meta={meta(job)} open={act ? open : undefined} />
        {(act || open) && <button type="button" className="h-wb" aria-label={`${word}: ${job.title}`} disabled={!!busy} aria-busy={busy === job.key} onClick={act ? () => void run(job, act) : open}>{word}</button>}</li>;
    })}</ul>
  </>;
}
const join = (...parts: string[]) => parts.filter(Boolean).join(' · ');

/** The unit for its manager: what is late, and how much work each person has. */
export function UnitRow({ unit, ...shared }: Shared & { unit: NonNullable<UnitWork['unit']> }) {
  const { ar } = shared;
  const t = (en: string, a: string) => (ar ? a : en);
  /** null: the late jobs of everybody. '' : the jobs without an owner. */
  const [who, setWho] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [team, setTeam] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const pick = (name: string | null) => { setWho(name); setAll(name !== null); requestAnimationFrame(() => heading.current?.focus()); };
  const jobs = unit.jobs.filter(job => who === null ? job.late : job.owner === who && (who || job.state !== 'waiting'));
  const max = Math.max(1, unit.unassigned, ...unit.people.map(p => p.open));
  const people = team ? unit.people : unit.people.slice(0, 5);
  const bar = (name: string, label: string, open: number, late: number, note: string) => <div className="h-brow h-brow4" key={label}>
    <button type="button" className="h-row h-who" aria-pressed={who === name} title={label} onClick={() => pick(who === name ? null : name)}>{label}</button>
    <span className="h-track"><i style={{ width: `${(open / max) * 100}%`, ...(late ? { background: 'var(--crit)' } : {}) }} /></span><b>{open}</b><em className={late ? 'h-red' : 'h-mute'}>{note}</em></div>;
  const away = unit.away || [];
  return <section className="h-r3" aria-label={t('The team', 'الفريق')}>
    <Card title={t('Away today', 'غائبون اليوم')} pill={t(`${away.length} ${away.length === 1 ? 'person' : 'people'}`, `الأشخاص: ${away.length}`)} more={shared.opener('/hr/leave') ? { label: t('Leave', 'الإجازات'), run: shared.opener('/hr/leave')! } : undefined}>
      {away.length === 0 ? <p className="h-mute">{t('Nobody is on approved leave today.', 'لا أحد في إجازة معتمدة اليوم.')}</p> : (
        <ul className={`h-dl ${away.length > 5 ? 'h-all' : ''}`}>{away.map(person => { const open = shared.opener(openAt('/hr/leave', person.id)); return (
          <li key={person.id}><span className="h-dot h-d-gry" aria-hidden="true" /><RowText title={person.name} meta={t(`On leave until ${DATE(person.to, ar)}`, `في إجازة حتى ${DATE(person.to, ar)}`)} />{open && <button type="button" className="h-wb" aria-label={`${t('Open', 'افتح')}: ${person.name}`} onClick={open}>{t('Open', 'افتح')}</button>}</li>); })}</ul>
      )}
    </Card>
    <Card focusRef={heading} title={who === null ? t('Late in the unit', 'متأخر في الوحدة') : who ? t(`Jobs of ${who}`, `أعمال ${who}`) : t('Not assigned', 'غير مُسند')}
      pill={who === null ? t(`${unit.late} late`, `${unit.late} متأخر`) : t(`${jobs.length} open`, `${jobs.length} مفتوح`)} tone={who !== null ? 'h-amb' : unit.late ? 'h-redp' : ''}
      more={who !== null ? { label: t('Back to late', 'عودة إلى المتأخر'), run: () => pick(null) } : jobs.length > SHORT ? { label: all ? t('Show less', 'عرض أقل') : t('See all', 'عرض الكل'), run: () => setAll(!all) } : undefined}>
      <Jobs {...shared} jobs={jobs} all={all} acts={['remind']} empty={who === null ? t('Nothing is late in the unit.', 'لا شيء متأخر في الوحدة.') : t('No open jobs.', 'لا أعمال مفتوحة.')}
        meta={job => join(job.owner || (job.state === 'waiting' && job.withWho ? (ar ? job.withWho.ar : job.withWho.en) : t('No owner', 'بلا مسؤول')), whenOf(job, ar), ar ? job.kind.ar : job.kind.en)} label={job => job.owner || job.state === 'waiting' ? t('Open', 'افتح') : t('Assign', 'أسنِد')} />
    </Card>
    <Card title={t('Team workload', 'أعباء الفريق')} pill={t(`${unit.people.length} ${unit.people.length === 1 ? 'person' : 'people'}`, `الأشخاص: ${unit.people.length}`)}
      more={unit.people.length > 5 ? { label: team ? t('Show less', 'عرض أقل') : t('See all', 'عرض الكل'), run: () => setTeam(!team) } : undefined}>
      <div className="h-team">{people.map(p => bar(p.name, p.name, p.open, p.late, p.late ? t(`${p.late} late`, `${p.late} متأخر`) : p.open ? t('on time', 'في الوقت') : t('free', 'متاح')))}
        {bar('', t('Not assigned', 'غير مُسند'), unit.unassigned, 0, unit.unassigned ? t('give to someone', 'أسنِدها لأحد') : t('none', 'لا شيء'))}</div>
      <p className="h-mute">{t('Open jobs per person. Click a name to see or move the work.', 'الأعمال المفتوحة لكل شخص. اضغط على الاسم لعرض العمل أو نقله.')}</p>
    </Card>
  </section>;
}

/** The jobs in the reader's name, in the order to do them. */
export function MyJobs({ mine, ...shared }: Shared & { mine: UnitWork['mine'] }) {
  const { ar } = shared;
  const t = (en: string, a: string) => (ar ? a : en);
  const [all, setAll] = useState(false);
  return <Card title={t('My jobs, in order', 'أعمالي بالترتيب')} pill={mine.late ? t(`${mine.late} late`, `${mine.late} متأخر`) : t(`${mine.open} open`, `${mine.open} مفتوح`)} tone={mine.late ? 'h-redp' : ''} more={mine.jobs.length > SHORT ? { label: all ? t('Show less', 'عرض أقل') : t('All my jobs', 'كل أعمالي'), run: () => setAll(!all) } : undefined}>
    <Jobs {...shared} jobs={mine.jobs} all={all} acts={[]} empty={t('No job is in your name.', 'لا يوجد عمل باسمك.')} meta={job => join(ar ? PRIORITY_AR[job.priority] || job.priority : job.priority, whenOf(job, ar), ar ? job.kind.ar : job.kind.en)} label={job => job.state === 'doing' ? t('Continue', 'تابع') : t('Start', 'ابدأ')} />
  </Card>;
}

/** What is around the reader's own jobs. With `coming` the jobs themselves stand higher on the page, so the next dates take their place here. */
export function OwnWork({ work, coming, ...shared }: Shared & { work: UnitWork; coming?: ReactNode }) {
  const { ar } = shared;
  const t = (en: string, a: string) => (ar ? a : en);
  const [open, setOpen] = useState<'' | 'free' | 'waiting'>('');
  const { mine, free, freeCount } = work;
  const firstLate = mine.jobs.find(job => job.late);
  const canTake = free.some(job => job.act?.kind === 'take');
  const more = (key: 'free' | 'waiting', count: number, label: string) => count > SHORT ? { label: open === key ? t('Show less', 'عرض أقل') : label, run: () => setOpen(open === key ? '' : key) } : undefined;
  const figures: { key: string; label: L; value: number; meta: L; color: string; red?: boolean }[] = [
    { key: 'open', label: L2('My open jobs', 'أعمالي المفتوحة'), value: mine.open, meta: L2(`${mine.today} to finish today`, `يُنجز اليوم: ${mine.today}`), color: 'var(--ocean)' },
    { key: 'late', label: L2('My late jobs', 'أعمالي المتأخرة'), value: mine.late, meta: firstLate ? L2(firstLate.title, firstLate.title) : L2('Nothing is late', 'لا شيء متأخر'), color: 'var(--crit)', red: mine.late > 0 },
    { key: 'free', label: L2('Not assigned yet', 'غير مُسند بعد'), value: freeCount, meta: !freeCount ? L2('Everything has an owner', 'لكل عمل مسؤول') : canTake ? L2('You can take one', 'يمكنك استلام عمل') : L2('No person named yet', 'لم يُحدد شخص بعد'), color: 'var(--sun)' },
    { key: 'done', label: L2('Done this week', 'أُنجز هذا الأسبوع'), value: mine.doneWeek, meta: L2(`${mine.doneLast} last week`, `الأسبوع الماضي: ${mine.doneLast}`), color: 'var(--moss)' },
  ];
  return <>
    {!coming && <section className="h-kpis h-k4" aria-label={t('My figures', 'أرقامي')}>{figures.map(f => <KpiCard key={f.key} ar={ar} k={{ key: `my-${f.key}`, label: f.label, value: String(f.value), meta: f.meta, color: f.color, ...(f.red ? { tone: 'red' as const } : {}) }} />)}</section>}
    <section className="h-r3" aria-label={t('My work', 'عملي')}>
      {!coming && <MyJobs mine={mine} {...shared} />}
      <Card title={t('Not assigned yet', 'غير مُسند بعد')} pill={t(`${freeCount} open`, `${freeCount} مفتوح`)} tone={freeCount ? 'h-amb' : ''} more={more('free', free.length, t('See all', 'عرض الكل'))}>
        <Jobs {...shared} jobs={free} all={open === 'free'} acts={['take']} empty={t('Every open job has an owner.', 'لكل عمل مفتوح مسؤول.')} meta={job => join(ar ? job.kind.ar : job.kind.en, job.due ? whenOf(job, ar) : job.since ? t(`asked ${DATE(job.since, ar)}`, `طُلب ${DATE(job.since, ar)}`) : '')} label={() => t('Open', 'افتح')} />
        {canTake && <p className="h-mute">{t('Take a job and it moves to your list.', 'استلم عملًا فينتقل إلى قائمتك.')}</p>}
      </Card>
      <Card title={t('Waiting for others', 'بانتظار الآخرين')} pill={String(mine.waiting.length)} more={more('waiting', mine.waiting.length, t('See all', 'عرض الكل'))}>
        <Jobs {...shared} jobs={mine.waiting} all={open === 'waiting'} acts={['remind']} empty={t('Nothing waits for somebody else.', 'لا شيء بانتظار شخص آخر.')} meta={job => join(job.withWho ? (ar ? job.withWho.ar : job.withWho.en) : '', job.late ? whenOf(job, ar) : ar ? job.kind.ar : job.kind.en)} label={() => t('Open', 'افتح')} />
      </Card>
      {coming}
    </section>
  </>;
}
const L2 = (en: string, ar: string): L => ({ en, ar });

/* ── A person of another department ────────────────────────────────────── */

const OWN_DOORS: Record<string, { label: L; icon: IconName; go: string }[]> = {
  hr: [{ label: L2('Apply for leave', 'طلب إجازة'), icon: 'cal', go: '/hr/self-service?new=leave' }, { label: L2('Ask for a letter', 'طلب خطاب'), icon: 'file', go: '/hr/self-service?new=letter' }],
  assets: [{ label: L2('Report a fault', 'الإبلاغ عن عطل'), icon: 'wrench', go: '/assets/report-fault' }],
};
/** Catalogue services HR's own page already does. */
const IN_HR = /^(leave request|salary certificate|employment letter)$/i;

export function DeptStaff({ dept }: { dept: string }) {
  const { currentUser, lang } = useERP();
  const ar = lang === 'ar';
  const t = (en: string, a: string) => (ar ? a : en);
  const tl = (x: L) => (ar ? x.ar : x.en);
  const [data, setData] = useState<DeptMine | null>(null);
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  const [reading, setReading] = useState('');
  const load = useCallback(() => {
    setError('');
    return apiJson<DeptMine>(`/api/dashboard/dept/${encodeURIComponent(dept)}/mine`).then(setData, () => setError('failed'));
  }, [dept]);
  useEffect(() => { setData(null); void load(); }, [load]);

  const name = data ? deptName(data.name, ar) : '', named = DEPT_NAMES[dept];
  const words: Record<MineRow['needs'], string> = { answer: t('Answer', 'أجب'), correct: t('Correct', 'صحّح'), rate: t('Rate', 'قيّم'), '': t('Open', 'افتح') };
  const row = (r: MineRow, label: string) => <li key={r.key}><span className={`h-dot h-d-${r.tone}`} aria-hidden="true" /><RowText title={r.title} meta={tl(r.meta)} />
    {r.go ? <button type="button" className="h-wb" aria-label={`${label}: ${r.title}`} onClick={() => navigateTo(r.go!)}>{label}</button>
      : r.body ? <button type="button" className="h-wb" aria-expanded={reading === r.key} aria-label={`${t('Read', 'اقرأ')}: ${r.title}`} onClick={() => setReading(reading === r.key ? '' : r.key)}>{reading === r.key ? t('Close', 'إغلاق') : t('Read', 'اقرأ')}</button> : null}
    {r.body && reading === r.key && <p className="h-body">{r.body}</p>}</li>;
  if (!currentUser) return null;
  const card = (key: string, label: L, value: string | null, meta: L, color: string) => <KpiCard key={key} ar={ar} k={{ key, label, value, meta, color }} />;
  const ask = data ? [...(OWN_DOORS[dept] || []), ...data.ask.filter(s => dept !== 'hr' || !IN_HR.test(s.name.en)).map(s => ({ label: s.name, icon: 'plus' as IconName, go: `/requests?mine=1&service=${encodeURIComponent(s.id)}` }))].slice(0, 6) : [];
  return <div className="h360" dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'} data-dept={dept}>
    <header className="h-head"><div><h1>{named ? tl(named.title) : name || '\u00a0'}</h1>
      <p className="h-sub">{named?.office && `${tl(named.office)} · `}{t('My view', 'عرضي')}{data ? ` · ${!data.needs ? t('nothing needs you now', 'لا شيء يحتاجك الآن') : t(`${data.needs} ${data.needs === 1 ? 'thing needs' : 'things need'} you`, `يحتاجك: ${data.needs}`)}` : ''}</p></div></header>
    {error && <p className="h-err" role="alert">{t('Your requests could not be loaded.', 'تعذّر تحميل طلباتك.')} <button type="button" className="h-link" onClick={() => void load()}>{t('Retry', 'إعادة المحاولة')}</button></p>}
    {!data ? !error && <p className="h-mute" role="status">{t('Loading…', 'جارٍ التحميل…')}</p> : <>
      <section className="h-kpis h-k3" aria-label={t('My figures', 'أرقامي')}>
        {card('mine-open', L2('My open requests', 'طلباتي المفتوحة'), String(data.open), data.answered ? L2(`${data.answered} answered today`, `أُجيب اليوم: ${data.answered}`) : L2('None answered today', 'لم يُجب شيء اليوم'), 'var(--ocean)')}
        {card('mine-needs', L2('Needs my answer', 'يحتاج إجابتي'), String(data.needs), data.needs ? L2(`${data.name} waits for you`, `${deptName(data.name, true)} بانتظارك`) : L2('No question for you', 'لا سؤال لك'), 'var(--sun)')}
        {data.devices ? card('mine-devices', dept === 'it' ? L2('My devices', 'أجهزتي') : L2('Assets in my name', 'أصول باسمي'), data.devices.count === null ? null : String(data.devices.count), data.devices.count === null ? L2('Your account has no employee record yet. Ask HR.', 'حسابك غير مرتبط بسجل موظف. راجع الموارد البشرية.') : data.devices.count ? L2(data.devices.names.join(', '), data.devices.names.join('، ')) : L2('Nothing is in your name', 'لا شيء باسمك'), 'var(--moss)')
          : card('mine-done', L2('Done for me this month', 'أُنجز لي هذا الشهر'), String(data.doneMonth), L2('Finished requests', 'طلبات مكتملة'), 'var(--moss)')}
      </section>
      <section className="h-r3" aria-label={t('My requests and help', 'طلباتي والمساعدة')}>
        <Card title={t('Where my requests are', 'أين وصلت طلباتي')} pill={t(`${data.open} open`, `${data.open} مفتوح`)} tone={data.open ? 'h-amb' : ''} more={canOpen(currentUser, 'requests') ? { label: t('All my requests', 'كل طلباتي'), run: () => navigateTo('/requests?mine=1') } : undefined}>
          {data.requests.length ? <ul className={`h-dl ${all ? 'h-all' : ''}`}>{(all ? data.requests : data.requests.slice(0, 5)).map(r => row(r, words[r.needs]))}</ul> : <p className="h-mute">{t(`You have not asked ${data.name} for anything lately.`, `لم تطلب شيئًا من ${name} مؤخرًا.`)}</p>}
          {data.requests.length > 5 && <button type="button" className="h-link" onClick={() => setAll(!all)}>{all ? t('Show less', 'عرض أقل') : t('Show more', 'عرض المزيد')}</button>}
        </Card>
        <Card title={t(`Ask ${data.name}`, `اطلب من ${name}`)}>
          {ask.length ? <div className="h-qa">{ask.map(a => <button type="button" key={a.go} onClick={() => navigateTo(a.go)}><span><Icon name={a.icon} /></span>{tl(a.label)}</button>)}</div>
            : <p className="h-mute">{t('No service of this department is open in the catalogue yet.', 'لا توجد خدمة مفتوحة لهذه الوحدة في الدليل بعد.')}</p>}
        </Card>
        <Card title={t('Good to know', 'معلومات مفيدة')}>
          {data.notes.length ? <ul className="h-dl">{data.notes.map(n => row(n, t('Open', 'افتح')))}</ul> : <p className="h-mute">{t('No notice for you now.', 'لا إعلانات لك الآن.')}</p>}
        </Card>
      </section>
      {data.help && <ItHelp help={data.help} support={data.ask.find(s => /support|help/i.test(s.name.en))?.id} today={data.today} ar={ar} />}
    </>}
  </div>;
}
