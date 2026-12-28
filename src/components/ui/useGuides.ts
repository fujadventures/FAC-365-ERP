import { useRef, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import type { StaffGuide } from '@/lib/it-staff-help';

const send = (body: object) => apiJson('/api/it/guides', { method: 'POST', body: JSON.stringify({ operationId: crypto.randomUUID(), ...body }) });

/** Reading IT's guides: which one is open, what the person answered, and which ones they tried without success. */
export function useGuides() {
  const [reading, setReading] = useState('');
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState('');
  const seen = useRef(new Set<string>());
  return {
    reading, answers, failed,
    /** Counts one opening for each visit. A lost count is no reason to stop somebody reading. */
    toggle: (guide: StaffGuide) => {
      setReading(reading === guide.id ? '' : guide.id); setFailed('');
      if (!seen.current.has(guide.id)) { seen.current.add(guide.id); void send({ action: 'open', id: guide.id }).catch(() => undefined); }
    },
    answer: async (guide: StaffGuide, solved: boolean) => {
      if (guide.id in answers) return;
      setAnswers(now => ({ ...now, [guide.id]: solved })); setFailed('');
      if (guide.voted) return;
      // Still kept on the screen when it fails: it is what the request will say.
      try { await send({ action: 'vote', id: guide.id, solved }); } catch { setFailed(guide.id); }
    },
  };
}
export const helpedText = (guide: StaffGuide, ar: boolean) => !guide.votes ? (ar ? 'لا تقييم بعد' : 'not rated yet') : ar ? `أفاد ${guide.yes} من ${guide.votes}` : `helped ${guide.yes} of ${guide.votes} ${guide.votes === 1 ? 'person' : 'people'}`;
export const guideAnswer = (solved: boolean | undefined, ar: boolean) => solved === undefined ? (ar ? 'هل حُلّت المشكلة؟' : 'Did this solve it?') : solved ? (ar ? 'جيد. شكرًا لك.' : 'Good. Thank you.') : ar ? 'حسنًا. سيذكر طلبك هذا الدليل.' : 'All right. Your request will name this guide.';
