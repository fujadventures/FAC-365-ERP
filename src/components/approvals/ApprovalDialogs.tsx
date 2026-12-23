'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import { OPEN_APPROVAL_RULES, OPEN_OUT_OF_OFFICE } from '@/lib/approval-ui';
import s from './ApprovalDialogs.module.css';

/**
 * Out of office and Reminder rules (B4, Dec 2026). Both read and write the
 * shared approval engine (/api/approvals/*). Mounted once; any page opens them
 * with openOutOfOffice() / openApprovalRules() from '@/lib/approval-ui'.
 */

type Person = { username: string; name: string; dept: string; role: string };
type Delegation = { id: string; delegator: string; delegate: string; startDate: string; endDate: string; reason: string; active: boolean; revokedAt?: string | null };
type Limit = { module: string; amount: number; approverRole: string };
type Settings = { reminderDays: number | null; secondReminderDays: number | null; escalationDays: number | null; escalateTo: string; highPriorityHalf: boolean; workingDays?: boolean; amountLimits: Limit[]; updatedBy?: string; updatedAt?: string };

const T = {
  en: {
    ooo: 'Out of office', oooLede: 'While you are away, the person you choose can take your approval decisions, including those already waiting: requests, purchases, leave and HR requests, events, event finance, finance requests, supplier bills, project changes, asset requests and disposals, and work reports. It ends by itself after the last day.',
    away: 'Who is away', me: 'Me', from: 'First day away', to: 'Last day away', delegate: 'Who covers', choose: 'Choose a person', reason: 'Note (optional)',
    turnOn: 'Turn on', cancel: 'Cancel', close: 'Close', end: 'End now', saved: 'Out of office is on.', ended: 'Out of office ended.',
    nowOn: 'Your out of office is on', until: 'until', covers: 'covers your approvals', upcoming: 'Planned', covering: 'You are covering approvals for',
    notDelegated: 'Not delegated: letters and signatures, budgets, petty cash, fixed-asset approvals, period closing, VAT and payroll. Your delegate cannot decide your own records. Every change they make records their name and yours.',
    rules: 'Reminder rules', rulesLede: 'What happens when an item waits too long at one person. Leave a box empty to switch that rule off.',
    first: 'First reminder after (days)', second: 'Second reminder after (days)', esc: 'Escalate after (days)', escTo: 'Escalate to', working: 'Count working days only (Monday to Friday)',
    lineMgr: 'Their line manager', director: 'The Director', half: 'High and urgent items: half the time', off: 'Leave empty to switch off',
    limits: 'Amount limits', limitsLede: 'Purchases above an amount also need a named approver. None are set until FAC agrees them.',
    module: 'Applies to', procurement: 'Purchase requests', above: 'Above (AED)', needs: 'Needs approval by', financeMgr: 'Finance manager', add: 'Add limit', remove: 'Remove',
    save: 'Save rules', rulesSaved: 'Reminder rules saved.', readOnly: 'Only an ERP administrator can change these rules.',
    lastRun: 'Last check', runNow: 'Run check now', rulesOff: 'rules are off', sent: (r: number, e: number) => `${r} reminders and ${e} escalations sent.`,
    lastSaved: 'Last changed by', loading: 'Loading…', failed: 'Could not load. Check the connection and try again.',
  },
  ar: {
    ooo: 'خارج المكتب', oooLede: 'أثناء غيابك يستطيع الشخص الذي تختاره اتخاذ قرارات الاعتماد الخاصة بك، ومنها ما ينتظر الآن: الطلبات، والمشتريات، والإجازات وطلبات الموارد البشرية، والفعاليات وماليتها، والطلبات المالية، وفواتير الموردين، وتغييرات المشاريع، وطلبات الأصول واستبعادها، وتقارير العمل. ينتهي تلقائيًا بعد آخر يوم.',
    away: 'الغائب', me: 'أنا', from: 'أول يوم غياب', to: 'آخر يوم غياب', delegate: 'من ينوب', choose: 'اختر شخصًا', reason: 'ملاحظة (اختياري)',
    turnOn: 'تفعيل', cancel: 'إلغاء', close: 'إغلاق', end: 'إنهاء الآن', saved: 'تم تفعيل خارج المكتب.', ended: 'تم إنهاء خارج المكتب.',
    nowOn: 'خارج المكتب مفعّل', until: 'حتى', covers: 'ينوب عنك في الاعتمادات', upcoming: 'مخطط', covering: 'تنوب في الاعتمادات عن',
    notDelegated: 'لا يُفوَّض: الخطابات والتوقيعات، والميزانيات، والعهد النقدية، واعتمادات الأصول الثابتة، وإقفال الفترات، وضريبة القيمة المضافة، والرواتب. لا يستطيع من ينوب عنك البت في سجلاتك أنت. كل تغيير يجريه يُسجَّل باسمه واسمك.',
    rules: 'قواعد التذكير', rulesLede: 'ما يحدث عندما ينتظر بند طويلًا لدى شخص واحد. اترك الخانة فارغة لإيقاف القاعدة.',
    first: 'التذكير الأول بعد (أيام)', second: 'التذكير الثاني بعد (أيام)', esc: 'التصعيد بعد (أيام)', escTo: 'التصعيد إلى', working: 'احتساب أيام العمل فقط (من الاثنين إلى الجمعة)',
    lineMgr: 'المدير المباشر', director: 'المدير العام', half: 'البنود العاجلة: نصف المدة', off: 'اتركه فارغًا لإيقافه',
    limits: 'حدود المبالغ', limitsLede: 'المشتريات فوق مبلغ معيّن تحتاج اعتمادًا إضافيًا. لا توجد حدود حتى يعتمدها المركز.',
    module: 'ينطبق على', procurement: 'طلبات الشراء', above: 'أعلى من (درهم)', needs: 'يعتمدها', financeMgr: 'مدير المالية', add: 'أضف حدًا', remove: 'احذف',
    save: 'احفظ القواعد', rulesSaved: 'تم حفظ قواعد التذكير.', readOnly: 'تعديل هذه القواعد لمسؤول النظام فقط.',
    lastRun: 'آخر فحص', runNow: 'افحص الآن', rulesOff: 'القواعد متوقفة', sent: (r: number, e: number) => `أُرسل ${r} تذكير و${e} تصعيد.`,
    lastSaved: 'آخر تعديل بواسطة', loading: 'جارٍ التحميل…', failed: 'تعذّر التحميل. تحقّق من الاتصال وحاول مجددًا.',
  },
};

const today = () => new Date().toISOString().slice(0, 10);
const errorOf = async (r: Response) => ((await r.json().catch(() => null)) as { error?: string } | null)?.error || `Error ${r.status}`;

function useDialog(eventName: string) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(eventName, on);
    return () => window.removeEventListener(eventName, on);
  }, [eventName]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);
  return [open, setOpen] as const;
}

function Shell({ title, onClose, children, dir }: { title: string; onClose: () => void; children: React.ReactNode; dir: 'rtl' | 'ltr' }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.querySelector<HTMLElement>('input,select,button')?.focus(); }, []);
  return (
    <div className={s.scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className={s.box} role="dialog" aria-modal="true" aria-label={title} dir={dir} data-no-translate="">
        {children}
      </div>
    </div>
  );
}

function usePeople(open: boolean) {
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    if (!open || people.length) return;
    apiFetch('/api/auth/users').then(r => r.ok ? r.json() : []).then((d: Person[] | { users?: Person[] }) => {
      const list = Array.isArray(d) ? d : d.users || [];
      setPeople(list.sort((a, b) => a.name.localeCompare(b.name)));
    }).catch(() => {});
  }, [open, people.length]);
  return people;
}

function OutOfOfficeDialog() {
  const { currentUser, lang } = useERP();
  const t = T[lang === 'ar' ? 'ar' : 'en'];
  const [open, setOpen] = useDialog(OPEN_OUT_OF_OFFICE);
  const people = usePeople(open);
  const isAdmin = ['admin', 'super admin'].includes(String(currentUser?.role || '').toLowerCase());
  const [data, setData] = useState<{ delegations: Delegation[]; coveringFor: string[]; myActive: Delegation | null } | null>(null);
  const [form, setForm] = useState({ delegator: '', delegate: '', startDate: today(), endDate: today(), reason: '' });
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    apiFetch('/api/approvals/delegations').then(async r => {
      if (!r.ok) throw new Error(await errorOf(r));
      setData(await r.json());
    }).catch(() => setMsg({ err: t.failed }));
  }, [t.failed]);

  useEffect(() => { if (open) { setMsg({}); load(); } }, [open, load]);
  if (!open || !currentUser) return null;

  const me = currentUser.username;
  const nameOf = (u: string) => people.find(p => p.username === u)?.name || u;
  const mine = (data?.delegations || []).filter(d => d.delegator === me && !d.revokedAt && d.endDate >= today());

  const save = async () => {
    setBusy(true); setMsg({});
    const r = await apiFetch('/api/approvals/delegations', { method: 'POST', body: JSON.stringify({ ...form, delegator: form.delegator || undefined }) });
    setBusy(false);
    if (!r.ok) { setMsg({ err: await errorOf(r) }); return; }
    setMsg({ ok: t.saved }); load();
  };
  const end = async (id: string) => {
    setBusy(true);
    const r = await apiFetch(`/api/approvals/delegations?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    setBusy(false);
    if (!r.ok) { setMsg({ err: await errorOf(r) }); return; }
    setMsg({ ok: t.ended }); load();
  };

  return (
    <Shell title={t.ooo} onClose={() => setOpen(false)} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <h2>{t.ooo}</h2>
      <p className={s.lede}>{t.oooLede}</p>
      {msg.err ? <div className={s.error} role="alert">{msg.err}</div> : null}
      {msg.ok ? <div className={s.ok} role="status">{msg.ok}</div> : null}
      {mine.length || data?.coveringFor.length ? (
        <div className={s.status}>
          {mine.map(d => (
            <div className={s.row} key={d.id}>
              <span>{d.active ? <strong>{t.nowOn}</strong> : <strong>{t.upcoming}</strong>}: {d.startDate} – {d.endDate}. {nameOf(d.delegate)} {t.covers}.</span>
              <button type="button" className={s.link} disabled={busy} onClick={() => end(d.id)}>{t.end}</button>
            </div>
          ))}
          {data?.coveringFor.length ? <div className={s.row}><span>{t.covering} <strong>{data.coveringFor.map(nameOf).join(', ')}</strong>.</span></div> : null}
        </div>
      ) : null}
      {isAdmin ? (
        <div className={s.field}>
          <label htmlFor="ooo-away">{t.away}</label>
          <select id="ooo-away" value={form.delegator} onChange={e => setForm(f => ({ ...f, delegator: e.target.value }))}>
            <option value="">{t.me}</option>
            {people.filter(p => p.username !== me).map(p => <option key={p.username} value={p.username}>{p.name}</option>)}
          </select>
        </div>
      ) : null}
      <div className={s.grid2}>
        <div className={s.field}><label htmlFor="ooo-from">{t.from}</label><input id="ooo-from" type="date" value={form.startDate} min={today()} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} /></div>
        <div className={s.field}><label htmlFor="ooo-to">{t.to}</label><input id="ooo-to" type="date" value={form.endDate} min={form.startDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} /></div>
      </div>
      <div className={s.field}>
        <label htmlFor="ooo-delegate">{t.delegate}</label>
        <select id="ooo-delegate" value={form.delegate} onChange={e => setForm(f => ({ ...f, delegate: e.target.value }))}>
          <option value="">{t.choose}</option>
          {people.filter(p => p.username !== (form.delegator || me)).map(p => <option key={p.username} value={p.username}>{p.name}{p.dept ? ` · ${p.dept}` : ''}</option>)}
        </select>
      </div>
      <div className={s.field}><label htmlFor="ooo-reason">{t.reason}</label><input id="ooo-reason" value={form.reason} maxLength={300} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} /></div>
      <p className={s.hint}>{t.notDelegated}</p>
      <div className={s.foot}>
        <button type="button" className={s.btn} onClick={() => setOpen(false)}>{t.close}</button>
        <button type="button" className={`${s.btn} ${s.primary}`} disabled={busy || !form.delegate} aria-busy={busy} onClick={save}>{t.turnOn}</button>
      </div>
    </Shell>
  );
}

const numOrEmpty = (v: number | null) => (v === null || v === undefined ? '' : String(v));

function ApprovalRulesDialog() {
  const { currentUser, lang } = useERP();
  const t = T[lang === 'ar' ? 'ar' : 'en'];
  const [open, setOpen] = useDialog(OPEN_APPROVAL_RULES);
  const people = usePeople(open);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [lastRun, setLastRun] = useState<Record<string, unknown> | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    apiFetch('/api/approvals/settings').then(async r => {
      if (!r.ok) throw new Error(await errorOf(r));
      const d = await r.json();
      setSettings(d.settings); setLastRun(d.lastRun); setCanEdit(!!d.canEdit);
    }).catch(() => setMsg({ err: t.failed }));
  }, [t.failed]);
  useEffect(() => { if (open) { setMsg({}); load(); } }, [open, load]);
  if (!open || !currentUser) return null;

  const set = (patch: Partial<Settings>) => setSettings(v => (v ? { ...v, ...patch } : v));
  const days = (v: string) => (v.trim() === '' ? null : Number(v));
  const save = async () => {
    if (!settings) return;
    setBusy(true); setMsg({});
    const r = await apiFetch('/api/approvals/settings', { method: 'PUT', body: JSON.stringify(settings) });
    setBusy(false);
    if (!r.ok) { setMsg({ err: await errorOf(r) }); return; }
    setSettings((await r.json()).settings); setMsg({ ok: t.rulesSaved });
  };
  const runNow = async () => {
    setBusy(true); setMsg({});
    const r = await apiFetch('/api/approvals/reminders', { method: 'POST' });
    setBusy(false);
    if (!r.ok) { setMsg({ err: await errorOf(r) }); return; }
    const d = await r.json();
    setMsg({ ok: d.off ? t.rulesOff : t.sent(d.reminders, d.escalations) }); load();
  };
  const dis = !canEdit || busy;

  return (
    <Shell title={t.rules} onClose={() => setOpen(false)} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <h2>{t.rules}</h2>
      <p className={s.lede}>{t.rulesLede}</p>
      {msg.err ? <div className={s.error} role="alert">{msg.err}</div> : null}
      {msg.ok ? <div className={s.ok} role="status">{msg.ok}</div> : null}
      {!settings ? <p className={s.hint}>{t.loading}</p> : (
        <>
          {!canEdit ? <div className={s.status}>{t.readOnly}</div> : null}
          <div className={s.grid2}>
            <div className={s.field}><label htmlFor="r-first">{t.first}</label><input id="r-first" type="number" min={1} max={365} placeholder={t.off} disabled={dis} value={numOrEmpty(settings.reminderDays)} onChange={e => set({ reminderDays: days(e.target.value) })} /></div>
            <div className={s.field}><label htmlFor="r-second">{t.second}</label><input id="r-second" type="number" min={1} max={365} placeholder={t.off} disabled={dis} value={numOrEmpty(settings.secondReminderDays)} onChange={e => set({ secondReminderDays: days(e.target.value) })} /></div>
          </div>
          <div className={s.grid2}>
            <div className={s.field}><label htmlFor="r-esc">{t.esc}</label><input id="r-esc" type="number" min={1} max={365} placeholder={t.off} disabled={dis} value={numOrEmpty(settings.escalationDays)} onChange={e => set({ escalationDays: days(e.target.value) })} /></div>
            <div className={s.field}><label htmlFor="r-to">{t.escTo}</label>
              <select id="r-to" disabled={dis} value={settings.escalateTo} onChange={e => set({ escalateTo: e.target.value })}>
                <option value="manager">{t.lineMgr}</option>
                <option value="director">{t.director}</option>
                {people.map(p => <option key={p.username} value={p.username}>{p.name}</option>)}
              </select>
            </div>
          </div>
          <label className={s.check}><input type="checkbox" disabled={dis} checked={settings.highPriorityHalf} onChange={e => set({ highPriorityHalf: e.target.checked })} />{t.half}</label>
          <label className={s.check}><input type="checkbox" disabled={dis} checked={settings.workingDays !== false} onChange={e => set({ workingDays: e.target.checked })} />{t.working}</label>

          <div className={s.section}>{t.limits}</div>
          <p className={s.hint} style={{ marginTop: 0 }}>{t.limitsLede}</p>
          {settings.amountLimits.map((l, i) => (
            <div className={s.limit} key={i}>
              <div className={s.field}><label>{t.module}</label><select disabled={dis} value={l.module} onChange={e => set({ amountLimits: settings.amountLimits.map((x, j) => j === i ? { ...x, module: e.target.value } : x) })}><option value="procurement">{t.procurement}</option></select></div>
              <div className={s.field}><label>{t.above}</label><input type="number" min={1} disabled={dis} value={l.amount || ''} onChange={e => set({ amountLimits: settings.amountLimits.map((x, j) => j === i ? { ...x, amount: Number(e.target.value) } : x) })} /></div>
              <div className={s.field}><label>{t.needs}</label><select disabled={dis} value={l.approverRole} onChange={e => set({ amountLimits: settings.amountLimits.map((x, j) => j === i ? { ...x, approverRole: e.target.value } : x) })}><option value="Director">{t.director}</option><option value="Finance manager">{t.financeMgr}</option></select></div>
              <button type="button" className={s.link} disabled={dis} onClick={() => set({ amountLimits: settings.amountLimits.filter((_, j) => j !== i) })}>{t.remove}</button>
            </div>
          ))}
          {canEdit ? <button type="button" className={s.link} disabled={busy} onClick={() => set({ amountLimits: [...settings.amountLimits, { module: 'procurement', amount: 0, approverRole: 'Director' }] })}>+ {t.add}</button> : null}

          <p className={s.hint}>
            {settings.updatedBy ? `${t.lastSaved} ${settings.updatedBy}, ${String(settings.updatedAt || '').slice(0, 16).replace('T', ' ')}. ` : ''}
            {lastRun ? `${t.lastRun}: ${String(lastRun.ran_at || '').slice(0, 16).replace('T', ' ')}${lastRun.note ? ` (${t.rulesOff})` : ''}.` : ''}
          </p>
        </>
      )}
      <div className={s.foot}>
        {canEdit ? <button type="button" className={s.btn} disabled={busy} onClick={runNow}>{t.runNow}</button> : null}
        <button type="button" className={s.btn} onClick={() => setOpen(false)}>{t.close}</button>
        {canEdit ? <button type="button" className={`${s.btn} ${s.primary}`} disabled={busy || !settings} aria-busy={busy} onClick={save}>{t.save}</button> : null}
      </div>
    </Shell>
  );
}

export function ApprovalDialogs() {
  return (<><OutOfOfficeDialog /><ApprovalRulesDialog /></>);
}
