'use client';

import { useEffect, useState } from 'react';
import { guideAnswer, helpedText, useGuides } from './useGuides';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { suggestArticles } from '@/lib/it-service-desk';
import type { StaffGuide } from '@/lib/it-staff-help';

const line = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 12px', borderTop: '1px solid var(--line)', padding: '10px 0' } as const;

/** IT's guides that fit the words of a request to IT. The value is the titles somebody tried without success. */
export default function GuideBox({ title, value, onChange }: { title: string; value: string; onChange: (value: string) => void }) {
  const { lang } = useERP();
  const ar = lang === 'ar', L = (en: string, a: string) => ar ? a : en;
  const [guides, setGuides] = useState<StaffGuide[]>([]);
  const { reading, answers, toggle, answer } = useGuides();
  // Without the guides the form works as before.
  useEffect(() => { let on = true; apiJson<{ guides: StaffGuide[] }>('/api/it/guides').then(got => { if (on) setGuides(got.guides); }, () => undefined); return () => { on = false; }; }, []);
  // The guide somebody is reading stays while they change the words.
  const fit = suggestArticles(title, guides), open = guides.find(g => g.id === reading);
  const shown = open && !fit.includes(open) ? [...fit, open] : fit;
  if (!shown.length && !value) return null;
  const no = (guide: StaffGuide) => { void answer(guide, false); if (!value.split('; ').includes(guide.title)) onChange([value, guide.title].filter(Boolean).join('; ')); };
  return (
    <div className="ff wide"><div data-no-translate="1" role="group" aria-label={L('Guides from IT', 'أدلة تقنية المعلومات')} style={{ background: 'color-mix(in srgb, var(--ocean) 9%, #fff)', borderRadius: 16, padding: '12px 14px 4px', fontSize: 13 }}>
      {shown.length ? <b style={{ display: 'block', color: 'var(--ocean)', paddingBottom: 10 }}>{L('These guides may solve it now', 'قد تحل هذه الأدلة المشكلة الآن')}</b> : null}
      {shown.map(g => {
        const on = reading === g.id, solved = answers[g.id];
        return (
          <div key={g.id} style={line}>
            <div style={{ flex: '1 1 150px', minWidth: 0 }}><b><bdi>{g.title}</bdi></b><div style={{ fontSize: 12, color: 'var(--mute)', marginTop: 2 }}>{helpedText(g, ar).replace(/^h/, 'H').replace(/^n/, 'N')}</div></div>
            <button type="button" className="btn btn-secondary btn-xs" aria-expanded={on} aria-label={`${on ? L('Close', 'إغلاق') : L('Read', 'اقرأ')}: ${g.title}`} onClick={() => toggle(g)}>{on ? L('Close', 'إغلاق') : L('Read', 'اقرأ')}</button>
            {on ? <div style={{ flexBasis: '100%' }}>
              <p dir="auto" style={{ margin: '0 0 8px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.6 }}>{g.body}</p>
              <p role="status" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, margin: 0 }}>{solved ? L('Good. You can close this form.', 'جيد. يمكنك إغلاق هذا النموذج.') : guideAnswer(solved, ar)}
                {solved === undefined ? <><button type="button" className="btn btn-secondary btn-xs" onClick={() => void answer(g, true)}>{L('Yes', 'نعم')}</button><button type="button" className="btn btn-secondary btn-xs" onClick={() => no(g)}>{L('No', 'لا')}</button></> : null}</p>
            </div> : null}
          </div>
        );
      })}
      {value ? <p style={{ ...line, margin: 0, ...(shown.length ? {} : { borderTop: 0, paddingTop: 0 }) }}><span>{L('Your request will say you tried: ', 'سيذكر طلبك أنك جرّبت: ')}<b><bdi>{value}</bdi></b></span></p> : null}
    </div></div>
  );
}
