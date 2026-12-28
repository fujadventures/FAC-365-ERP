'use client';

import { CheckRow, ProgressLine, type CheckLine } from '@/components/proto-v2/CheckList';
import type { Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import type { eventReadiness, PartId, ReadyPart } from '@/lib/event-readiness';

const NAME: Record<PartId, [string, string]> = {
  approval: ['Approval', 'الاعتماد'], budget: ['Budget', 'الميزانية'], venue: ['Venue', 'المكان'], permits: ['Permits', 'التصاريح'], safety: ['Safety', 'السلامة'], team: ['Team and tasks', 'الفريق والمهام'],
};
/** What each state of a part means, as "part:state". */
const WORDS: Record<string, [string, string]> = {
  'approval:done': ['Approved by everyone', 'اعتمدها الجميع'], 'approval:not sent': ['Not sent for approval yet', 'لم تُرسل للاعتماد بعد'],
  'budget:none': ['No money was asked for', 'لم تُطلب ميزانية'], 'budget:not released': ['Finance has not released the budget yet', 'لم تفرج المالية عن الميزانية بعد'],
  'venue:done': ['Booked for the day', 'محجوز ليوم الفعالية'], 'venue:none': ['No venue is booked', 'لا يوجد مكان محجوز'], 'venue:other days or not confirmed': ['The booking is not confirmed for every day of the event', 'الحجز غير مؤكد لكل أيام الفعالية'],
  'permits:done': ['All approved', 'جميعها معتمدة'], 'permits:none': ['No permit is recorded', 'لا يوجد تصريح مسجل'],
  'safety:done': ['Weather is Go and every high risk has its control', 'الطقس مناسب ولكل خطر عالٍ إجراء'], 'safety:no weather check': ['Weather check is not recorded', 'لم يُسجَّل فحص الطقس'], 'safety:no-go': ['The last weather check says No-go', 'آخر فحص للطقس يمنع الإقامة'],
  'team:done': ['Everything before the event is done', 'أُنجز كل ما يسبق الفعالية'], 'team:no lead': ['Nobody leads this event yet', 'لا يوجد مسؤول للفعالية بعد'], 'team:no tasks': ['No task is written yet', 'لم تُكتب أي مهمة بعد'],
};

/** "Ready for the day" at the top of an event: the same six parts the bell counts. */
export default function ReadyBox({ ready, seat, budget, person, go }: {
  ready: ReturnType<typeof eventReadiness>; seat: string; budget: string; person: (who: string) => string; go: (part: PartId) => void;
}) {
  const { lang } = useERP();
  const L = (en: string, ar: string) => lang === 'ar' ? ar : en;
  const some = (list: string[]) => list.length > 2 ? `${list.slice(0, 2).join(L(', ', '، '))} +${list.length - 2}` : list.join(L(', ', '، '));
  const detail = (part: ReadyPart) => {
    const people = some(part.who.map(person));
    const known = WORDS[`${part.id}:${part.state}`];
    if (part.id === 'budget' && part.state === 'done') return L(`${budget} released`, `أُفرج عن ${budget}`);
    if (part.id === 'approval' && part.state === 'waiting') return L(`Waiting for the ${seat}`, `بانتظار: ${seat}`);
    if (part.id === 'permits' && part.state === 'missing') return [some(part.items), people].filter(Boolean).join(' · ');
    if (part.id === 'safety' && part.state === 'risks') return L(`No written control: ${some(part.items)}`, `بلا إجراء مكتوب: ${some(part.items)}`);
    if (part.id === 'team' && part.state === 'open') return [L(`${part.count} still to finish`, `المتبقي: ${part.count}`), people || some(part.items)].filter(Boolean).join(' · ');
    return known ? L(...known) : '';
  };
  const chip = (part: ReadyPart): [string, Tone] => {
    if (part.done) return part.state === 'none' ? [L('Not needed', 'غير مطلوب'), 'nu'] : [L('Done', 'تم'), 'ok'];
    if (part.id === 'permits') return [L(`${part.count} missing`, `ناقص: ${part.count}`), 'cr'];
    if (part.id === 'team' && part.count) return [L(`${part.count} open`, `مفتوح: ${part.count}`), 'at'];
    return part.state === 'no-go' ? [L('No-go', 'ممنوع'), 'cr'] : part.state === 'waiting' ? [L('Waiting', 'بالانتظار'), 'at'] : [L('To do', 'مطلوب'), 'at'];
  };
  const lines = ready.parts.map((part): CheckLine & { id: PartId } => {
    const [words, tone] = chip(part);
    return { id: part.id, done: part.done, name: L(...NAME[part.id]), detail: <bdi>{detail(part)}</bdi>, chip: words, tone, open: part.done ? undefined : { label: L('Open', 'فتح'), run: () => go(part.id) } };
  });
  const title = L('Ready for the day', 'الجاهزية ليوم الفعالية');
  return (
    <section data-no-translate="1" aria-label={title} style={{ background: 'color-mix(in srgb, var(--line) 38%, transparent)', borderRadius: 16, padding: '14px 16px 6px', marginBottom: 16 }}>
      <ProgressLine before={title} label={title} share={ready.share} text={`${ready.share}%`} tone={ready.open ? ready.share < 50 ? 'cr' : 'at' : 'ok'} />
      {lines.map(({ id, ...line }) => <CheckRow key={id} {...line} />)}
    </section>
  );
}
