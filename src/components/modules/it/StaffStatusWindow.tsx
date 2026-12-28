'use client';

import { useEffect, useState } from 'react';
import { serviceNote, STATE_WORDS } from '@/components/ui/ItHelp';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import type { DeptMine } from '@/lib/dept-dash/mine';
import type { StaffService } from '@/lib/it-staff-help';
import { Window } from '../events/useEvents';

const TONE: Record<StaffService['state'], string> = { Down: 'cr', Slow: 'at', Maintenance: 'in', Planned: 'in', Working: 'ok' };

/** What every employee sees of the services on the IT page, for IT to check. */
export default function StaffStatusWindow({ onClose }: { onClose: () => void }) {
  const ar = useERP().lang === 'ar', L = (en: string, a: string) => ar ? a : en;
  const [data, setData] = useState<DeptMine | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { apiJson<DeptMine>('/api/dashboard/dept/it/mine').then(setData, () => setFailed(true)); }, []);
  const list = data?.help?.services || [];
  return (
    <Window title="Staff status page" onClose={onClose}>
      <div data-no-translate="1">
        <p className="fnote" style={{ marginBottom: 10 }}>{L('Every employee sees this on the IT page: the name, the status and your note. Nothing else.', 'يرى كل موظف هذا في صفحة تقنية المعلومات: الاسم والحالة وملاحظتك فقط.')}</p>
        {failed ? <p className="rnote cr" role="alert"><span>{L('This could not be loaded. Close it and try again.', 'تعذّر التحميل. أغلق النافذة وحاول مرة أخرى.')}</span></p> : !data ? <p className="muted" role="status">{L('Loading…', 'جارٍ التحميل…')}</p>
          : list.length ? list.map(s => <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)', fontSize: 13 }}><div style={{ flex: 1, minWidth: 0 }}><b><bdi>{s.name}</bdi></b><div style={{ fontSize: 12, color: 'var(--mute)', marginTop: 2 }}>{serviceNote(s, data.today, ar)}</div></div><span className={`pill ${TONE[s.state]}`}>{L(...STATE_WORDS[s.state])}</span></div>)
          : <p className="muted">{L('No services yet', 'لا خدمات بعد')}</p>}
      </div>
    </Window>
  );
}
