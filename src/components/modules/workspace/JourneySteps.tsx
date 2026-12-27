'use client';

import Icon from '@/components/proto-v2/icons';
import { STEP_KINDS } from '@/lib/workspace-rules';

/* The steps of a journey, written by HR inside the page's form window. The value is JSON, so the form keeps one text per field. */

export interface StepDraft { id: string; title: string; kind: string; target: string; days: string; required: boolean }
export type Targets = Record<string, { id: string; label: string }[]>;
export const emptyStep = (): StepDraft => ({ id: '', title: '', kind: STEP_KINDS[0], target: '', days: '', required: true });
export const readSteps = (value: string): StepDraft[] => { try { const found = JSON.parse(value || '[]'); return Array.isArray(found) ? found : []; } catch { return []; } };
const ASK: Record<string, string> = { 'Open a page': 'Page', 'Pass a course': 'Course', 'Confirm a notice': 'Notice', 'Fill in my details': 'Details', 'Ask for a service': 'Service' };
const NONE: Record<string, string> = { 'Pass a course': 'Training has no published course yet.', 'Confirm a notice': 'There is no published notice that must be confirmed.', 'Ask for a service': 'The service catalogue has no open service.' };

export default function JourneySteps({ id, value, onChange, targets }: { id: string; value: string; onChange: (value: string) => void; targets: Targets }) {
  const list = readSteps(value);
  const write = (next: StepDraft[]) => onChange(JSON.stringify(next));
  const set = (at: number, patch: Partial<StepDraft>) => write(list.map((step, i) => i === at ? { ...step, ...patch } : step));
  const move = (at: number, by: number) => { const next = [...list]; [next[at], next[at + by]] = [next[at + by], next[at]]; write(next); };
  return (
    <div id={id} style={{ display: 'grid', gap: 12 }}>
      {list.map((step, i) => {
        const ask = ASK[step.kind];
        const options = targets[step.kind] || [];
        const lost = !!step.target && !options.some(one => one.id === step.target);
        const field = (name: string) => `${id}-${i}-${name}`;
        return (
          <fieldset key={i} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 14, margin: 0, minWidth: 0 }}>
            <legend style={{ padding: '0 6px', fontSize: 13, fontWeight: 700 }}>{`Step ${i + 1}`}</legend>
            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))' }}>
              <div className="ff" style={{ gridColumn: '1 / -1' }}><label htmlFor={field('title')}>What to do</label><input id={field('title')} value={step.title} maxLength={160} onChange={e => set(i, { title: e.target.value })} /></div>
              <div className="ff"><label htmlFor={field('kind')}>Kind of step</label><select id={field('kind')} value={step.kind} onChange={e => set(i, { kind: e.target.value, target: '' })}>{STEP_KINDS.map(kind => <option key={kind} value={kind}>{kind}</option>)}</select></div>
              {ask ? (
                <div className="ff"><label htmlFor={field('target')}>{ask}</label>
                  {options.length || lost ? <select id={field('target')} value={step.target} onChange={e => set(i, { target: e.target.value })}><option value="">{step.kind === STEP_KINDS[0] ? 'No page' : 'Select…'}</option>{lost ? <option value={step.target}>Closed since</option> : null}{options.map(one => <option key={one.id} value={one.id}>{one.label}</option>)}</select> : <p className="muted" id={field('target')}>{NONE[step.kind]}</p>}
                </div>
              ) : null}
              <div className="ff"><label htmlFor={field('days')}>Due after (days)</label><input id={field('days')} type="number" min={0} max={365} inputMode="numeric" value={step.days} onChange={e => set(i, { days: e.target.value })} /></div>
              <div className="ff"><label htmlFor={field('must')}>Can it be skipped?</label><select id={field('must')} value={step.required ? 'No' : 'Yes'} onChange={e => set(i, { required: e.target.value === 'No' })}><option value="No">No</option><option value="Yes">Yes</option></select></div>
            </div>
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 10 }}>
              <button type="button" className="btn btn-secondary btn-xs" disabled={i === 0} onClick={() => move(i, -1)}>Move up</button>
              <button type="button" className="btn btn-secondary btn-xs" disabled={i === list.length - 1} onClick={() => move(i, 1)}>Move down</button>
              <button type="button" className="btn btn-secondary btn-xs" disabled={list.length === 1} onClick={() => write(list.filter((_, at) => at !== i))}><Icon name="trash" size={14} />Remove</button>
            </div>
          </fieldset>
        );
      })}
      <button type="button" className="btn btn-secondary btn-xs" style={{ justifySelf: 'start' }} disabled={list.length >= 30} onClick={() => write([...list, emptyStep()])}><Icon name="plus" size={14} />Add a step</button>
    </div>
  );
}
