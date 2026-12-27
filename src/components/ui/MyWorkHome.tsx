'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/proto-v2/icons';
import { useERP } from '@/context/ERPContext';
import { keepNames } from '@/i18n/sentence-case';
import { canOpen } from '@/lib/can-open';
import type { DayLine, HomeData, HomeRequest } from '@/lib/workspace-home';
import type { FeedItem } from '@/lib/workspace-server';
import { workStage } from '@/lib/workspace-rules';
import { daysBetween, todayIso } from '../modules/projects/shared';
import { useWorkspace } from '../modules/workspace/useWorkspace';
import { deptName, plural } from './requestModel';
import s from './MyWorkHome.module.css';

/**
 * My work: the Home of every employee (approved 27 Dec 2026). One sentence for
 * the day, then today, the work, the person's own HR facts and their requests.
 * All of it comes from /api/workspace/pages?page=home. A part without a record
 * says so; nothing is invented.
 */
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
/** Words the server sends in English. */
const WORDS_AR: Record<string, string> = {
  Sent: 'أُرسل', Approval: 'الاعتماد', Manager: 'المدير', 'Department head': 'رئيس الإدارة', HR: 'الموارد البشرية', 'In progress': 'قيد التنفيذ', Done: 'تم', Rejected: 'مرفوض', Withdrawn: 'مسحوب',
  'My own': 'مهمتي الخاصة', 'My team': 'فريقي', 'Work report': 'تقرير العمل', Organization: 'المركز', 'Asks for more time': 'يطلب وقتًا إضافيًا', 'Answer the question': 'أجب عن السؤال', 'Correct and send again': 'صحّح وأرسل من جديد', 'Rate the service': 'قيّم الخدمة',
};
const EMPTY: HomeData = {
  today: todayIso(), linked: true, items: [], day: [], leave: null, nextLeave: null, papers: [], notices: [], month: { done: 0, before: 0, onTime: null, training: 0 }, journey: null, requests: [], openRequests: 0, help: '',
};
const TABS = ['all', 'late', 'today', 'approval'] as const;
type Tab = typeof TABS[number];
const [ROWS, CARD_ROWS, REQUESTS] = [5, 3, 4];
const REFRESH = 5 * 60_000;
/** What a finished task goes back to when the person takes it back. */
const BACK: Record<string, string> = { 'To do': 'Not Started', 'In progress': 'In Progress', Waiting: 'On Hold' };

export default function MyWorkHome({ showOverviewLink = false }: { showOverviewLink?: boolean }) {
  const { currentUser, lang } = useERP();
  const { data, loading, error, reload, send } = useWorkspace<HomeData>('home', EMPTY);
  const [now, setNow] = useState(() => new Date());
  const [tab, setTab] = useState<Tab>('all');
  const [busy, setBusy] = useState('');
  const [said, setSaid] = useState<{ text: string; bad?: boolean; undo?: FeedItem } | null>(null);
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(timer); }, []);
  // The page keeps itself up to date while somebody looks at it, and when they come back to it.
  useEffect(() => {
    const again = () => { if (!document.hidden) void reload(); };
    const timer = setInterval(again, REFRESH);
    document.addEventListener('visibilitychange', again);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', again); };
  }, [reload]);
  const name = currentUser?.name || currentUser?.username || '';
  useMemo(() => keepNames([name]), [name]); // a person's name keeps its capitals in headings
  if (!currentUser) return null;

  const ar = lang === 'ar';
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const word = (value: string) => ar ? WORDS_AR[value] || deptName(value, true) : value;
  const { today } = data;
  const ready = !loading && !(error && data === EMPTY);
  const date = (iso: string, long = false) => {
    const at = new Date(iso + 'T00:00:00Z');
    if (ar) return `${long ? at.toLocaleDateString('ar', { weekday: 'long', timeZone: 'UTC' }) + ' ' : ''}${at.getUTCDate()} ${MONTHS_AR[at.getUTCMonth()]}${long ? ' ' + at.getUTCFullYear() : ''}`;
    return at.toLocaleDateString('en-GB', { day: 'numeric', month: long ? 'long' : 'short', timeZone: 'UTC', ...(long ? { weekday: 'long', year: 'numeric' } : {}) }).replace(',', '');
  };
  const days = (n: number) => plural(n, ar ? 'ar' : 'en', 'يوم واحد', 'يومان', 'أيام', 'يومًا', 'day', 'days');

  // ── The sentence of the day ──
  const [hour, clock] = [Number(now.toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Dubai' })), now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' })];
  const greeting = hour < 12 ? t('Good morning', 'صباح الخير') : hour < 18 ? t('Good afternoon', 'مساء الخير') : t('Good evening', 'مساء الخير');
  const lists: Record<Tab, FeedItem[]> = {
    all: data.items, late: data.items.filter(item => workStage(item, today) === 'Overdue'), today: data.items.filter(item => workStage(item, today) === 'Due today'), approval: data.items.filter(item => item.approval),
  };
  const [late, due, open] = [lists.late.length, lists.today.length, lists.all.length];
  const meeting = data.day.find(line => line.kind === 'Meeting' && line.time > clock);
  const arTasks = (n: number) => plural(n, 'ar', 'مهمة واحدة', 'مهمتان', 'مهام', 'مهمة');
  const work = ar
    ? [late ? `${arTasks(late)} ${late === 2 ? 'متأخرتان' : 'متأخرة'}` : '', due ? `${arTasks(due)} ${due === 2 ? 'مطلوبتان' : 'مطلوبة'} اليوم` : ''].filter(Boolean).join('، و')
    : [late ? `${late} ${late === 1 ? 'task is' : 'tasks are'} late` : '', due ? `${due} ${late ? '' : due === 1 ? 'task ' : 'tasks '}${due === 1 ? 'is' : 'are'} due today` : ''].filter(Boolean).join(', ');
  const sentence = [
    work ? work + '.' : open ? t(`Nothing is late. You have ${open} open ${open === 1 ? 'task' : 'tasks'}.`, `لا شيء متأخر. لديك ${arTasks(open)} ${open === 2 ? 'مفتوحتان' : 'مفتوحة'}.`) : t('Nothing waits for you today.', 'لا شيء بانتظارك اليوم.'),
    meeting ? t(`Your next meeting is at ${meeting.time}.`, `اجتماعك القادم الساعة ${meeting.time}.`) : '',
  ].filter(Boolean).join(' ');

  // ── Changes ──
  const change = async (item: FeedItem, status: string, message: string, undo?: FeedItem) => {
    setBusy(item.id); setSaid(null);
    const saved = await send('/api/my-tasks/' + encodeURIComponent(item.id), 'PATCH', { status });
    setBusy('');
    setSaid(saved.error ? { text: saved.error, bad: true } : { text: message, undo });
  };

  const quick: [string, IconName, string][] = [
    [t('Apply for leave', 'طلب إجازة'), 'cal', '/hr/self-service?new=leave'],
    [t('IT help', 'مساعدة تقنية'), 'monitor', !canOpen(currentUser, 'it') ? '/it' : data.help ? `/requests?mine=1&service=${encodeURIComponent(data.help)}` : '/services-catalogue'],
    [t('Salary certificate', 'شهادة راتب'), 'file', '/hr/self-service?new=letter'],
    [t('Report a fault', 'الإبلاغ عن عطل'), 'tool', '/assets/report-fault'],
    [t('Add my own task', 'إضافة مهمة خاصة'), 'plus', '/planner?new=1'],
  ];
  const link = (label: string, href: string, about?: string, main = false) => <a className={`${s.btn} ${main ? s.main : ''}`} href={href} aria-label={about ? `${label}: ${about}` : undefined}>{label}</a>;
  const none = (words: string, more?: ReactNode) => <p className={s.none}>{words}{more}</p>;

  const dayRow = (line: DayLine) => {
    const dueTask = line.kind === 'due';
    const title = line.kind === 'check-in' ? t('Checked in', 'تسجيل الحضور') : line.title;
    const note = line.kind === 'check-in' ? line.late ? t('Late', 'متأخر') : t('On time', 'في الوقت') : dueTask ? t('Task due today', 'مهمة مطلوبة اليوم') : [line.place, line.end ? t(`until ${line.end}`, `حتى ${line.end}`) : ''].filter(Boolean).join(' · ') || line.kind;
    const passed = line.kind === 'check-in' || (!!line.time && (line.end || line.time) <= clock);
    return <li key={line.id} className={`${passed ? s.past : ''} ${dueTask ? s.dueLine : ''}`}>
      <span className={s.time}>{line.time || (dueTask ? t('Due', 'مطلوب') : t('All day', 'كل اليوم'))}</span><i aria-hidden="true" />
      <div><b>{title}</b><span>{note}</span></div>
    </li>;
  };
  const workRow = (item: FeedItem) => {
    const stage = workStage(item, today);
    const isLate = stage === 'Overdue';
    const when = isLate ? t(`${days(daysBetween(item.due, today))} late`, `متأخرة ${days(daysBetween(item.due, today))}`) : stage === 'Due today' ? t('due today', 'مطلوبة اليوم') : item.state === 'Waiting' ? t('waits for others', 'بانتظار الآخرين') : item.due ? t(`due ${date(item.due)}`, `الموعد ${date(item.due)}`) : '';
    const reach = canOpen(currentUser, item.url);
    return <li key={item.id} className={s.row}>
      <span className={`${s.dot} ${isLate ? s.dRed : stage === 'Due today' ? s.dAmb : item.approval ? s.dBlu : ''}`} aria-hidden="true" />
      <div className={s.grow}><b>{item.title}</b><span className={`${s.meta} ${isLate ? s.red : ''}`}>{[item.more ? word(item.more) : '', word(item.from), when].filter(Boolean).join(' · ')}</span></div>
      {item.task ? <button type="button" className={s.btn} disabled={!!busy} aria-label={`${t('Done', 'تم')}: ${item.title}`} onClick={() => void change(item, 'Completed', t(`Done: ${item.title}`, `تم: ${item.title}`), item)}><Icon name="check" size={15} />{t('Done', 'تم')}</button>
        : item.approval ? link(t('Review', 'راجِع'), item.url, item.title, true)
          : link(t('Open', 'افتح'), reach ? item.url : `/planner?open=${encodeURIComponent(item.id)}`, item.title)}
    </li>;
  };
  const NEEDS = { answer: t('Answer', 'أجب'), correct: t('Correct', 'صحّح'), rate: t('Rate', 'قيّم') };
  const requestRow = (r: HomeRequest) => {
    const finished = !r.end && r.at === r.steps.length - 1;
    const where = r.end ? word(r.end) : r.needs === 'answer' ? t('The team asks you something', 'لدى الفريق سؤال لك') : r.needs === 'correct' ? t('Sent back to you', 'أُعيد إليك') : finished ? t('Finished', 'اكتمل') : r.holder ? t(`With: ${r.holder}`, `عند: ${word(r.holder)}`) : '';
    return <li key={r.id} className={s.request}>
      <div className={s.grow}><b>{r.title}</b><span className={`${s.meta} ${r.late || r.end === 'Rejected' ? s.red : ''}`}>{r.ref && <><bdi>{r.ref}</bdi> · </>}{[where, r.due ? r.late ? t(`late since ${date(r.due)}`, `متأخر منذ ${date(r.due)}`) : t(`expected ${date(r.due)}`, `متوقع ${date(r.due)}`) : ''].filter(Boolean).join(' · ')}</span></div>
      {r.end ? <span className={s.stopped} /> : <ol className={s.steps} style={{ gridTemplateColumns: `repeat(${r.steps.length}, minmax(0, 1fr))` }} aria-label={t('Steps', 'الخطوات')}>
        {r.steps.map((step, i) => <li key={step + i} className={i < r.at || finished ? s.passed : i === r.at ? s.here : ''} aria-current={i === r.at ? 'step' : undefined}>{word(step)}</li>)}
      </ol>}
      {link(r.needs ? NEEDS[r.needs] : t('Open', 'افتح'), r.url, r.title, r.needs === 'answer' || r.needs === 'correct')}
    </li>;
  };
  const unlinked = t('Your account is not linked to an employee record. Ask HR to put your work email on it.', 'حسابك غير مرتبط بسجل موظف. اطلب من الموارد البشرية إضافة بريد عملك إليه.');
  const card = (id: string, title: string, body: ReactNode, more?: [string, string]) => <section className={s.box} aria-labelledby={id}>
    <h2 id={id}>{title}</h2>{body}{more && <a className={`${s.link} ${s.end}`} href={more[1]}>{more[0]}</a>}
  </section>;
  const labels: Record<Tab, string> = { all: t('All', 'الكل'), late: t('Late', 'متأخر'), today: t('Today', 'اليوم'), approval: t('Waiting for me', 'بانتظاري') };
  const shown = lists[tab];
  const { month, leave, journey } = data;

  return <div className={s.wrap} dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'} aria-busy={loading}>
    <header className={s.top}>
      <div><h1>{greeting}{t(', ', '، ')}{name}</h1>{ready && <p className={s.sentence}>{sentence}</p>}<p className={s.meta}>{date(today, true)}</p></div>
      {showOverviewLink && <a href="#overview" className={s.quick}>{t('Overview', 'لوحة المتابعة')}</a>}
    </header>
    <nav className={s.quicks} aria-label={t('Quick actions', 'إجراءات سريعة')}>{quick.map(([label, icon, href]) => <a key={icon} className={s.quick} href={href}><Icon name={icon} size={18} />{label}</a>)}</nav>
    {error && <p className={s.error} role="alert">{error} <button type="button" className={s.link} onClick={() => void reload()}>{t('Try again', 'أعد المحاولة')}</button></p>}
    {!ready ? !error && <p className={`${s.box} ${s.none}`} role="status">{t('Loading your day…', 'جارٍ تحميل يومك…')}</p> : <>
      <div className={s.first}>
        <section className={`${s.box} ${s.hero}`} aria-labelledby="mw-day">
          <h2 id="mw-day">{t('Today', 'اليوم')}</h2>
          {data.day.length ? <ol className={s.day}>{data.day.slice(0, 7).map(dayRow)}</ol> : <p className={s.free}>{t('Nothing is planned for today.', 'لا شيء مخطط لليوم.')}</p>}
          <a className={`${s.heroBtn} ${s.end}`} href="/calendar">{t('Open my calendar', 'افتح تقويمي')}</a>
        </section>
        <section className={s.box} aria-labelledby="mw-work">
          <div className={s.head}><h2 id="mw-work">{t('My work', 'عملي')}</h2><a className={s.link} href="/planner">{t('All my tasks', 'كل مهامي')}</a></div>
          <div className={s.tabs} role="group" aria-label={t('Filter my work', 'تصفية عملي')}>{TABS.map(key => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{labels[key]} <span>{lists[key].length}</span></button>)}</div>
          <div aria-live="polite" className={s.live}>{said && <p className={said.bad ? s.error : s.said}>{said.text}{said.undo && <button type="button" className={s.link} onClick={() => void change(said.undo!, BACK[said.undo!.state] || 'Not Started', t('Taken back', 'أُعيدت المهمة'))}>{t('Undo', 'تراجع')}</button>}</p>}</div>
          {shown.length ? <ul className={s.list}>{shown.slice(0, ROWS).map(workRow)}</ul>
            : none(tab === 'all' ? t('No open work. Add your own task to plan your day.', 'لا عمل مفتوح. أضف مهمتك الخاصة لتخطط يومك.') : t('Nothing here.', 'لا شيء هنا.'))}
          {shown.length > ROWS && <a className={`${s.link} ${s.end}`} href="/planner">{t(`Show all ${open} tasks`, `عرض كل المهام (${open})`)}</a>}
        </section>
      </div>
      {!showOverviewLink && <>
        <div className={s.facts}>
          {card('mw-leave', t('Leave left', 'رصيد الإجازة'), leave ? <>
            <p><strong className={s.big}>{leave.left}</strong> {t(leave.left === 1 ? 'day' : 'days', 'يومًا')} <span className={s.meta}>{t(`of ${leave.total} for ${today.slice(0, 4)}`, `من ${leave.total} لعام ${today.slice(0, 4)}`)}</span></p>
            <div className={s.bar}><i style={{ width: `${Math.min(100, leave.left / leave.total * 100)}%` }} /></div>
            <p className={s.meta}>{data.nextLeave ? t(`Next leave: ${date(data.nextLeave.from)} to ${date(data.nextLeave.to)}`, `الإجازة القادمة: ${date(data.nextLeave.from)} إلى ${date(data.nextLeave.to)}`) : t('No leave planned', 'لا إجازة مخططة')}</p>
          </> : none(data.linked ? t(`HR has not set your leave for ${today.slice(0, 4)} yet.`, `لم تحدد الموارد البشرية رصيد إجازتك لعام ${today.slice(0, 4)} بعد.`) : unlinked), [t('My HR & pay', 'موارد بشرية وراتبي'), '/hr/self-service'])}
          {card('mw-papers', t('Expiring soon', 'تنتهي قريبًا'), data.papers.length ? <ul className={s.list}>{data.papers.slice(0, CARD_ROWS).map(p => <li key={p.id} className={s.row}><div className={s.grow}><b>{word(p.title)}</b></div><span className={`${s.chip} ${p.days <= 30 ? s.cRed : s.cAmb}`}>{p.days < 0 ? t('Expired', 'منتهٍ') : p.days === 0 ? t('Today', 'اليوم') : days(p.days)}</span></li>)}</ul>
            : none(data.linked ? t('No paper runs out in the next 60 days.', 'لا وثيقة تنتهي خلال 60 يومًا.') : t('Shown when HR links your account.', 'يظهر بعد ربط حسابك.')), data.papers.length ? [t('Update my papers', 'حدّث وثائقي'), '/hr/self-service'] : undefined)}
          {card('mw-read', t('To read', 'للقراءة'), data.notices.length ? <ul className={s.list}>{data.notices.slice(0, CARD_ROWS).map(n => <li key={n.id} className={s.row}><div className={s.grow}><b>{n.title}</b><span className={s.meta}>{word(n.from)} · {n.must ? t('must confirm', 'يلزم التأكيد') : t('new', 'جديد')}</span></div>
            <a className={s.btn} href={`/notifications?open=${encodeURIComponent(n.id)}`} aria-label={`${n.must ? t('Read and confirm', 'اقرأ وأكّد') : t('Read', 'اقرأ')}: ${n.title}`}>{n.must ? t('Confirm', 'أكّد') : t('Read', 'اقرأ')}</a></li>)}</ul>
            : none(t('You have read everything.', 'قرأت كل شيء.')), [t('All announcements', 'كل الإعلانات'), '/notifications'])}
          {card('mw-month', t('My month', 'شهري'), <>
            <dl className={s.month}><div><dt>{t('tasks done', 'مهام منجزة')}</dt><dd>{month.done}</dd></div><div><dt>{t('on time', 'في الموعد')}</dt><dd>{month.onTime === null ? '—' : `${month.onTime}%`}</dd></div><div><dt>{t('training', 'تدريب')}</dt><dd>{month.training ? t(`${month.training} h`, `${month.training} س`) : '—'}</dd></div></dl>
            <p className={s.meta}>{t(`Last month: ${month.before} done`, `الشهر الماضي: ${month.before} منجزة`)}</p>
            {journey && <a className={s.journey} href="/journeys"><span className={s.head}><b>{journey.title}</b><span className={`${s.meta} ${journey.late ? s.red : ''}`}>{t(`${journey.done} of ${journey.total} steps`, `${journey.done} من ${journey.total} خطوات`)}</span></span><span className={s.bar}><i className={s.moss} style={{ width: `${journey.total ? journey.done / journey.total * 100 : 0}%` }} /></span></a>}
          </>)}
        </div>
        <section className={s.box} aria-labelledby="mw-requests">
          <div className={s.head}><h2 id="mw-requests">{t('My requests', 'طلباتي')}</h2><a className={s.link} href="/requests?mine=1">{data.openRequests > REQUESTS ? t(`All my requests (${data.openRequests} open)`, `كل طلباتي (${data.openRequests} مفتوحة)`) : t('All my requests', 'كل طلباتي')}</a></div>
          {data.requests.length ? <ul className={s.list}>{data.requests.slice(0, REQUESTS).map(requestRow)}</ul> : none(t('You have no open request. When you send one, you see here where it is.', 'لا طلب مفتوح لديك. عند إرسال طلب سترى هنا أين وصل.'))}
        </section>
      </>}
    </>}
  </div>;
}
