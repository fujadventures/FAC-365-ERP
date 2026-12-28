'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import type { Tone } from '@/components/proto-v2/types';
import type { SafetyGap } from '@/lib/training-safety';
import type { departmentCover } from '@/lib/training-rules';
import { dayText, type Saved } from '../projects/shared';

/** Under this share a department is shown in red. */
export const COVER_GOAL = 0.8;
const tone = (share: number): Tone => share >= 1 ? 'ok' : share >= COVER_GOAL ? 'at' : 'cr';
const small = { fontSize: 12, color: 'var(--mute)' } as const;
const line = { display: 'flex', alignItems: 'center', gap: 12, padding: '11px 0', borderTop: '1px solid var(--line)', fontSize: 13 } as const;

/** The "Departments" view of Compliance & skills: who has every required certificate, and who does safety work without one. */
export default function DepartmentsView({ cover, safety, book }: { cover: ReturnType<typeof departmentCover>; safety: SafetyGap[]; book: (gap: SafetyGap) => Promise<Saved> }) {
  const { lang } = useERP();
  const L = (en: string, ar: string) => lang === 'ar' ? ar : en;
  const [busy, setBusy] = useState('');
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null);
  const date = (value: string) => lang === 'ar' ? new Date(value).toLocaleDateString('ar-AE-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : dayText(value, false);
  const DUTY: Record<SafetyGap['duty'], [string, string]> = { 'First aid': ['First aid', 'الإسعافات الأولية'], 'Rope access': ['Rope access', 'العمل بالحبال'], Driving: ['Driving', 'القيادة'] };
  const WORK: Record<SafetyGap['work'], [string, string]> = { shift: ['shift', 'مناوبة'], mission: ['mission', 'مهمة'], vehicle: ['vehicle', 'مركبة'] };
  const STATE = { Ended: [L('Ended', 'انتهت'), 'cr'], Missing: [L('Missing', 'غير موجودة'), 'cr'], 'Ends before': [L('Ends before', 'تنتهي قبلها'), 'at'] } as const;
  const why = (gap: SafetyGap) => {
    const duty = L(...DUTY[gap.duty]);
    const first = gap.state === 'Missing' ? L(`No ${duty.toLowerCase()} certificate`, `لا توجد شهادة: ${duty}`) : gap.state === 'Ended' ? L(`${duty} ended ${date(gap.until)}`, `${duty}: انتهت ${date(gap.until)}`) : L(`${duty} ends ${date(gap.until)}`, `${duty}: تنتهي ${date(gap.until)}`);
    return `${first} · ${L(...WORK[gap.work])} ${date(gap.date)}`;
  };
  const send = async (gap: SafetyGap) => {
    if (busy) return;
    setBusy(`${gap.empId}:${gap.duty}`); setSaid(null);
    const result = await book(gap);
    setBusy('');
    setSaid(result.error ? { text: result.error, bad: true } : { text: L(`${gap.name}: sent for this course`, `${gap.name}: أُرسل طلب الدورة`) });
  };
  return (
    <div data-no-translate="1" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,340px),1fr))', gap: 28, padding: '10px 0 6px' }}>
      <section>
        <h4 style={{ margin: 0, fontSize: 14 }}>{L('Mandatory training by department', 'التدريب الإلزامي حسب الإدارة')}</h4>
        <p style={{ ...small, margin: '3px 0 10px' }}>{L('People with every required certificate. Under 80% is shown in red.', 'من لديهم كل الشهادات المطلوبة. أقل من 80% باللون الأحمر.')}</p>
        {cover.length ? cover.map(row => {
          const share = row.done / row.all, percent = Math.floor(share * 100);
          return (
            <div key={row.dept} style={line}>
              <b style={{ flex: '0 1 34%', minWidth: 0, overflowWrap: 'anywhere' }}>{row.dept === 'No department' ? L('No department', 'بلا إدارة') : <bdi>{row.dept}</bdi>}</b>
              <div className="hbar" style={{ flex: 1, display: 'block', margin: 0 }}><div><i className={tone(share)} style={{ width: `${percent}%` }} /></div></div>
              <span style={{ whiteSpace: 'nowrap' }}>{L(`${row.done} of ${row.all}`, `${row.done} من ${row.all}`)}</span>
              <b style={{ width: 44, textAlign: 'end', color: tone(share) === 'cr' ? 'var(--crit)' : undefined }}>{percent}%</b>
            </div>
          );
        }) : <p className="muted">{L('No course is required from anybody yet. Start with Add role rule.', 'لا توجد دورة مطلوبة من أحد بعد. ابدأ بإضافة قاعدة للدور.')}</p>}
      </section>
      <section>
        <h4 style={{ margin: 0, fontSize: 14 }}>{L('Safety work without a certificate', 'عمل يتعلق بالسلامة بلا شهادة')}</h4>
        <p style={{ ...small, margin: '3px 0 10px' }}>{L('People on a shift, a mission or with a vehicle in the next 14 days', 'من لديهم مناوبة أو مهمة أو مركبة خلال 14 يومًا')}</p>
        {safety.length ? safety.map(gap => {
          const key = `${gap.empId}:${gap.duty}`, [words, colour] = STATE[gap.state];
          return (
            <div key={key} style={line}>
              <div style={{ flex: 1, minWidth: 0 }}><b><bdi>{gap.name}</bdi></b><div style={{ ...small, marginTop: 2 }}>{why(gap)}</div></div>
              <span className={`pill ${colour}`}>{words}</span>
              {gap.booked ? <span style={small}>{L('On the course', 'مسجل في الدورة')}</span>
                : <button type="button" className="btn btn-secondary btn-xs" disabled={!gap.courseId || !!busy} aria-label={`${L('Book', 'حجز')}: ${gap.name}, ${L(...DUTY[gap.duty])}`} onClick={() => void send(gap)}
                  title={gap.courseId ? undefined : L('No published course gives this certificate yet', 'لا توجد دورة منشورة تمنح هذه الشهادة بعد')}>{busy === key ? L('Sending…', 'جارٍ الإرسال…') : L('Book', 'حجز')}</button>}
            </div>
          );
        }) : <p className="muted">{L('Everybody has a certificate that is good on the day', 'لدى الجميع شهادة سارية في يوم العمل')}</p>}
        {said ? <p className={`rnote${said.bad ? ' cr' : ''}`} role={said.bad ? 'alert' : 'status'}><span>{said.text}</span></p> : null}
      </section>
    </div>
  );
}
