'use client';

import { useEffect, useRef, useState, type DragEvent } from 'react';
import Icon from '@/components/proto-v2/icons';
import { pickedFiles, readPicked } from '@/components/proto-v2/PageV2';
import type { FormKit } from '@/components/proto-v2/types';
import GuideBox from '@/components/ui/GuideBox';
import { useERP } from '@/context/ERPContext';
import { sentenceCase } from '@/i18n/sentence-case';
import { orgWordAr } from '@/i18n/organization-ar';
import { pageWordAr } from '@/i18n/services-ar';
import { day, departmentOf, levelText, text, type Rec } from '@/lib/org-rules';
import { DETAILS_MAX, missingAnswers, outlineFor, PRIORITIES, questionsOf, routeOf, sameRequest, topServices, URGENT, type Approver, type Approvers, type Question } from '@/lib/request-form';
import { addDays, dayText, goto, type Values } from '../projects/shared';
import { forgetDraft, hasText, keepDraft, olderDraft, type KeptDraft } from './request-drafts';
import { listOf, type useOrganization } from './useOrganization';

/* The New request window: the form on the left; summary, approval route and what is missing on the right. */

type Page = ReturnType<typeof useOrganization>;
interface Labels { all: string[]; id: (label: unknown) => string; label: (id: unknown) => string }
export const answersOf = (value: unknown): Record<string, string> => { try { return typeof value === 'string' ? JSON.parse(value || '{}') : (value as Record<string, string>) || {}; } catch { return {}; } };
export const watchersOf = (value: unknown): string[] => { try { const list = typeof value === 'string' ? JSON.parse(value || '[]') : value; return Array.isArray(list) ? list.map(text) : []; } catch { return []; } };

const DAYS: [string, number][] = [['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7]];
const LINKS: [string, string][] = [['Project', 'My projects'], ['Asset', 'My assets'], ['Request', 'Earlier requests']];
const size = (n: number) => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
/** "Vehicle request": the way the rest of the page writes it, also where the text changes while somebody types. */
const nameOf = (s: Rec) => sentenceCase(text(s.name)) || text(s.name);
const clock = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** What an earlier request gives to a new one. The day and the files are asked again; urgent was urgent then. */
export const copyOf = (r: Rec, names: Labels): Values => ({
  service: names.label(r.serviceId), title: text(r.title), details: text(r.description), answers: JSON.stringify(r.answers || {}), priority: r.priority === URGENT || !PRIORITIES.includes(text(r.priority)) ? 'Medium' : text(r.priority),
  watchers: JSON.stringify(watchersOf(r.watchers)), link: '', urgentReason: '', same: '', needed: '', files: '',
});
/** Everything the server also asks for, beside the plain fields. */
export const stillEmpty = (v: Values, service: Rec | undefined, mine: Rec[]): string[] => [
  ...(service && missingAnswers(service, answersOf(v.answers)).length ? ['answers'] : []), ...(v.priority === URGENT && !text(v.urgentReason) ? ['urgentReason'] : []),
  ...(service && !v.sent && !v.same && sameRequest(mine, { id: v.id, serviceId: service.id, title: v.title }) ? ['same'] : []),
];

function ServicePicker({ services, asked, names, chosen, onPick }: { services: Rec[]; asked: Rec[]; names: Labels; chosen: string; onPick: (service: Rec) => void }) {
  const [words, setWords] = useState('');
  const [dept, setDept] = useState('');
  const depts = [...new Set(services.map(s => text(s.dept)))].sort();
  const find = words.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const { lang } = useERP();
  // Found by its Arabic name too.
  const ar = (word: unknown) => lang === 'ar' ? orgWordAr(text(word), pageWordAr) || '' : '';
  const shown = services.filter(s => (!dept || s.dept === dept) && find.every(word => `${s.name} ${s.dept} ${ar(s.name)} ${ar(s.dept)}`.toLowerCase().includes(word)));
  const top = !find.length && !dept ? topServices(services, asked) : [];
  const item = (s: Rec, where = false) => (
    <button key={text(s.id)} type="button" className={`rq-it${chosen === s.id ? ' on' : ''}`} aria-pressed={chosen === s.id} onClick={() => onPick(s)}>
      <span>{nameOf(s)}</span>{s.link ? <small>Has its own form</small> : where ? <small>{text(s.dept)}</small> : null}
    </button>
  );
  return (
    <div className="rq-pan wide" id="rq-services">
      <div className="ff"><input type="search" aria-label="Search services" placeholder="Search services" autoFocus value={words} onChange={e => setWords(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (shown.length === 1) onPick(shown[0]); } }} /></div>
      <div className="rq-row" role="group" aria-label="Department">
        {['', ...depts].map(name => <button key={name} type="button" className={`rq-ch${dept === name ? ' on' : ''}`} aria-pressed={dept === name} onClick={() => setDept(name)}>{name || 'All departments'}</button>)}
      </div>
      <div className="rq-ls">
        {top.length ? <div><h4><span>You use these most</span></h4><div className="rq-its">{top.map(s => item(s, true))}</div></div> : null}
        {depts.filter(name => shown.some(s => s.dept === name)).map(name => (
          <div key={name}><h4><span>{name}</span><span>{shown.filter(s => s.dept === name).length}</span></h4><div className="rq-its">{shown.filter(s => s.dept === name).map(s => item(s))}</div></div>
        ))}
        {shown.length ? null : <p className="rq-hp">No service fits these words.</p>}
      </div>
    </div>
  );
}

function Answer({ q, id, value, onChange }: { q: Question; id: string; value: string; onChange: (value: string) => void }) {
  if (q.kind === 'choice') return <select id={id} value={value} onChange={e => onChange(e.target.value)}><option value="">Select…</option>{q.options?.map(o => <option key={o} value={o}>{o}</option>)}</select>;
  return <input id={id} type={q.kind} min={q.kind === 'number' ? 0 : undefined} maxLength={q.kind === 'text' ? 500 : undefined} value={value} onChange={e => onChange(e.target.value)} />;
}

const People = ({ list, none }: { list: Approver[]; none: string }) => (
  <>
    <b>{list.length ? <>{list.slice(0, 2).map((p, i) => <span key={p.name}>{i ? <> <span>or</span> </> : null}<bdi data-no-translate="1">{p.name}</bdi></span>)}{list.length > 2 ? <bdi> +{list.length - 2}</bdi> : null}</> : none}</b>
    {list.slice(0, 2).filter(p => p.until).map(p => (
      <small key={p.name} className="aw">{p.standIn ? <><span>Stand-in</span>: <bdi data-no-translate="1">{p.standIn}</bdi> · <span>until</span> </> : <><span>Away until</span> </>}<bdi>{dayText(p.until)}</bdi></small>
    ))}
  </>
);

export default function RequestForm({ kit, page, services, names, mine }: { kit: FormKit; page: Page; services: Rec[]; names: Labels; mine: Rec[] }) {
  const { values: v, fill, errors, editing } = kit;
  const { lang } = useERP();
  const root = useRef<HTMLDivElement>(null);
  const [picking, setPicking] = useState(false);
  const [copying, setCopying] = useState(false);
  const [over, setOver] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [old, setOld] = useState<KeptDraft | undefined>();
  const user = page.username;
  const service = services.find(s => s.id === names.id(v.service));
  const { data, today, people, person } = page;

  /* What is typed is kept in this browser until it is sent, so closing the window or the page loses nothing. */
  useEffect(() => {
    if (editing) return;
    setOld(olderDraft(user));
    fill({ draftId: `${Date.now()}` });
    root.current?.querySelector<HTMLElement>('#f-service')?.focus();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (!editing && v.draftId && hasText(v) && keepDraft(user, v)) setSavedAt(clock()); }, [editing, user, v]);
  useEffect(() => { if (Object.keys(errors).length) root.current?.querySelector<HTMLElement>('.bad input,.bad select,.bad textarea,.bad button')?.focus(); }, [errors]);
  useEffect(() => { if (kit.error) root.current?.querySelector('[role=alert]')?.scrollIntoView?.({ block: 'nearest' }); }, [kit.error]);

  const leave = () => { if (!editing && hasText(v)) kit.say('Your text is kept. Open New request to go on.'); kit.close(); };
  const shut = () => { setPicking(false); root.current?.querySelector<HTMLElement>('#f-service')?.focus(); };
  const choose = (s: Rec) => { fill({ service: names.label(s.id), answers: s.id === service?.id ? v.answers || '' : '', same: '' }); shut(); };
  const blank = (): Values => Object.fromEntries(Object.keys(v).map(key => [key, '']));
  /** What was typed before stays among the kept texts, so copying never loses it. */
  const copy = (from: Rec) => { const draftId = `${Date.now()}`; if (hasText(v)) setOld(olderDraft(user, draftId)); fill({ ...blank(), ...copyOf(from, names), draftId }); setCopying(false); setPicking(false); };
  const answers = answersOf(v.answers);
  const questions = service ? questionsOf(service) : [];
  const empty = service ? missingAnswers(service, answers) : [];
  const urgent = v.priority === URGENT;
  const files = pickedFiles(v.files);
  const add = async (picked: File[]) => {
    const good = picked.filter(f => /\.(pdf|jpe?g|png)$/i.test(f.name));
    const { files: read, tooBig } = await readPicked(good);
    if (good.length < picked.length) kit.say('Only PDF, JPG and PNG files can be added.'); else if (tooBig.length) kit.say(`Too large (over 10 MB): ${tooBig.join(', ')}`);
    if (read.length) fill({ files: JSON.stringify([...files, ...read]) });
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); void add(Array.from(e.dataTransfer.files)); };
  const watchers = watchersOf(v.watchers);
  const links = listOf(data.links);
  const link = links.find(l => l.id === v.link);
  const twin = service && !service.link && !v.sent ? sameRequest(mine, { id: v.id, serviceId: service.id, title: v.title }) : undefined;
  const earlier = mine.filter(r => r.serviceId && r.status !== 'Draft' && names.label(r.serviceId)).sort((a, b) => text(b.sentAt).localeCompare(text(a.sentAt))).slice(0, 12);
  const checks: [string, boolean][] = [
    ['Service', !!service && !service.link], ['Title', !!text(v.title)], ['Needed by', !!v.needed], ...(questions.some(q => q.required) ? [['Questions of the service', !empty.length] as [string, boolean]] : []),
    ...(urgent ? [['Why it is urgent', !!text(v.urgentReason)] as [string, boolean]] : []), ['Details', !!text(v.details)],
  ];
  const ready = checks.filter(([, ok]) => ok).length;
  const route = service && !service.link ? routeOf(service, (data.approvers as Approvers | undefined) || { manager: [], heads: {} }) : [];
  const bad = (name: string) => errors[name] && !text(v[name]);
  const err = (name: string, words = 'This field is required') => bad(name) ? <small className="err" role="alert">{words}</small> : null;
  const star = <em aria-hidden="true">*</em>;

  return (
    <>
      <header>
        <span className="rq-ic"><Icon name="send" size={19} /></span>
        <div><h2 id="mdlh">{kit.title}</h2><small>It goes to the department that does the work</small></div>
        {!editing && earlier.length ? <button type="button" className="btn btn-secondary btn-xs" aria-expanded={copying} onClick={() => setCopying(!copying)}><Icon name="history" size={15} />Copy an earlier request</button> : null}
        <button type="button" className="xb" aria-label="Close" onClick={leave}><Icon name="x" size={18} /></button>
      </header>
      <div className="rq-b" ref={root} onKeyDown={e => { if (e.key !== "Escape") return; e.stopPropagation(); if (picking) shut(); else if (copying) setCopying(false); else leave(); }}>
        <div className="rq-m">
          {copying ? (
            <div className="rq-pan" role="group" aria-label="Copy an earlier request">
              <p className="rq-hp">The text is copied. The date and the files are asked again.</p>
              <div className="rq-ls">{earlier.map(r => <button key={text(r.id)} type="button" className="rq-it" onClick={() => copy(r)}><bdi data-no-translate="1">{text(r.title)}</bdi><small><span>{text(r.serviceName)}</span> · <bdi>{dayText(r.sentAt || r.date)}</bdi></small></button>)}</div>
            </div>
          ) : null}
          {old ? (
            <div className="rnote in" role="status"><Icon name="history" /><span><b>You have a request you did not send</b>{text(old.values.title) ? <>: <bdi data-no-translate="1">{text(old.values.title)}</bdi></> : null} · <bdi>{dayText(old.at)}</bdi>{old.files ? <> · <span>Add its files again</span></> : null}</span>
              <button type="button" className="btn btn-secondary btn-xs" onClick={() => { fill({ ...blank(), ...old.values }); setOld(undefined); }}>Continue it</button>
              <button type="button" className="btn btn-secondary btn-xs" onClick={() => { forgetDraft(user, old.values.draftId); setOld(undefined); }}>Throw it away</button>
            </div>
          ) : null}
          {kit.error ? <p className="rnote cr" role="alert"><Icon name="alert" /><span>{kit.error}</span></p> : null}

          <h3>The request</h3>
          <div className="rq-g">
            <div className={`ff${bad('service') ? ' bad' : ''}`}>
              <label htmlFor="f-service">Service{star}</label>
              <button id="f-service" type="button" className={`rq-pk${service ? '' : ' e'}`} aria-expanded={picking} aria-controls="rq-services" onClick={() => setPicking(!picking)}><span key={text(service?.id)}>{service ? nameOf(service) : 'Choose a service'}</span><Icon name="down" size={16} /></button>
              {service ? <p className="rq-hp"><i /><span>Goes to</span> <b key={text(service.dept)}>{text(service.dept)}</b></p> : null}{err('service')}
            </div>
            <div className={`ff${bad('title') ? ' bad' : ''}`}><label htmlFor="f-title">Title{star}</label><input id="f-title" maxLength={160} value={v.title || ''} onChange={e => fill({ title: e.target.value })} />{err('title')}</div>
            {picking ? <ServicePicker services={services} asked={mine} names={names} chosen={text(service?.id)} onPick={choose} /> : null}
            {service?.link ? <div className="rnote in wide"><Icon name="info" /><span>This service has its own form.</span><button type="button" className="btn btn-secondary btn-xs" onClick={() => goto(text(service.link))}>Open its form</button></div> : null}
            {twin ? (
              <div className={`rnote at wide${errors.same && !v.same ? ' bad' : ''}`} role="alert"><Icon name="alert" /><span><b>You sent this already and it is still open</b>: <bdi data-no-translate="1">{text(twin.id)} · {text(twin.title)}</bdi></span>
                <label><input type="checkbox" checked={!!v.same} onChange={e => fill({ same: e.target.checked ? '1' : '' })} /><span>This is a different request</span></label>
              </div>
            ) : null}
            {service && departmentOf(service.dept)?.module === 'it' && !editing ? <GuideBox title={v.title || ''} value={v.tried || ''} onChange={tried => fill({ tried })} /> : null}
            <div className={`ff${bad('urgentReason') ? ' bad' : ''}`}>
              <label id="rq-pr">Priority</label>
              <div className="rq-seg" role="radiogroup" aria-labelledby="rq-pr">{PRIORITIES.map(name => <label key={name}><input type="radio" name="rq-priority" checked={(v.priority || 'Medium') === name} onChange={() => fill({ priority: name })} /><span>{name}</span></label>)}</div>
              {urgent ? <><label htmlFor="f-urgent">Why is it urgent?{star}</label><input id="f-urgent" maxLength={300} value={v.urgentReason || ''} onChange={e => fill({ urgentReason: e.target.value })} />{err('urgentReason')}</> : <p className="rq-hp">Urgent needs a reason</p>}
            </div>
            <div className={`ff${bad('needed') ? ' bad' : ''}`}>
              <label htmlFor="f-needed">Needed by{star}</label><input id="f-needed" type="date" min={today} value={v.needed || ''} onChange={e => fill({ needed: e.target.value })} />
              <div className="rq-row">{DAYS.map(([name, n]) => <button key={name} type="button" className={`rq-ch${v.needed === addDays(today, n) ? ' on' : ''}`} aria-pressed={v.needed === addDays(today, n)} onClick={() => fill({ needed: addDays(today, n) })}>{name}</button>)}</div>{err('needed')}
            </div>
          </div>
          {questions.length ? <div className="rq-g t">{questions.map((q, i) => {
            const wrong = errors.answers && empty.includes(q.name);
            return <div key={`${text(service?.id)}-${q.name}`} className={`ff${wrong ? ' bad' : ''}`}><label htmlFor={`f-q${i}`}>{q.name}{q.required ? star : null}</label><Answer q={q} id={`f-q${i}`} value={answers[q.name] || ''} onChange={value => fill({ answers: JSON.stringify({ ...answers, [q.name]: value }) })} />{wrong ? <small className="err" role="alert">This field is required</small> : null}</div>;
          })}</div> : null}

          <hr /><h3>Details</h3>
          <div className={`ff${bad('details') ? ' bad' : ''}`}>
            <div className="rq-l"><label htmlFor="f-details">Details{star}</label><button type="button" className="btn btn-secondary btn-xs" onClick={() => fill({ details: [text(v.details), outlineFor(service, lang === 'ar')].filter(Boolean).join('\n\n').slice(0, DETAILS_MAX) })}><Icon name="list" size={15} />Insert outline</button></div>
            <textarea id="f-details" rows={5} dir="auto" maxLength={DETAILS_MAX} value={v.details || ''} onChange={e => fill({ details: e.target.value })} />
            <p className="rq-hp"><span>Say what you need, why and where.</span><span><bdi>{(v.details || '').length} / {DETAILS_MAX}</bdi></span></p>{err('details')}
          </div>
          <div className="ff"><label htmlFor="f-files">Files</label>
            <div className="rq-fs">
              <label className={`drop${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}><span className="rq-ic"><Icon name="upload" size={19} /></span><span><b>Drop files or browse</b><small>PDF, JPG, PNG · up to 10 MB</small></span><input id="f-files" type="file" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={e => { const picked = Array.from(e.target.files ?? []); e.target.value = ''; void add(picked); }} /></label>
              {files.map((f, i) => <div className="rq-f" key={`${f.name}-${i}`}><i>{f.name.split('.').pop()?.toUpperCase()}</i><div><b><bdi data-no-translate="1">{f.name}</bdi></b><small><bdi>{size(f.size)}</bdi></small></div><button type="button" className="xb" aria-label={`Remove ${f.name}`} onClick={() => fill({ files: files.length > 1 ? JSON.stringify(files.filter((_, n) => n !== i)) : '' })}><Icon name="x" size={16} /></button></div>)}
            </div>
          </div>

          <hr /><h3>More options</h3>
          <div className="rq-g">
            <div className="ff"><label htmlFor="f-watchers">Keep informed</label>
              <div className="rq-in">
                {watchers.map(who => <button key={who} type="button" className="rq-ch on" aria-label={`Remove ${person(who)}`} onClick={() => fill({ watchers: JSON.stringify(watchers.filter(one => one !== who)) })}><bdi data-no-translate="1">{person(who)}</bdi><Icon name="x" size={13} /></button>)}
                {watchers.length < 10 ? <select id="f-watchers" value="" onChange={e => { if (e.target.value) fill({ watchers: JSON.stringify([...watchers, people.id(e.target.value)]) }); }}><option value="">Add a person…</option>{people.all.filter(name => !page.isMe(people.id(name)) && !watchers.includes(people.id(name))).map(name => <option key={name} value={name} data-no-translate="1">{name}</option>)}</select> : null}
              </div><p className="rq-hp">They can read it and hear when it is done</p>
            </div>
            <div className="ff"><label htmlFor="f-link">Link to</label>
              <select id="f-link" value={v.link || ''} onChange={e => fill({ link: e.target.value })}><option value="">Project, asset or earlier request…</option>
                {v.link && !link ? <option value={v.link}>{v.linkLabel || v.link}</option> : null}
                {LINKS.map(([kind, title]) => links.some(l => l.kind === kind) ? <optgroup key={kind} label={title}>{links.filter(l => l.kind === kind && l.id !== `request:${v.id}`).map(l => <option key={text(l.id)} value={text(l.id)} data-no-translate="1">{text(l.label)}</option>)}</optgroup> : null)}
              </select>
            </div>
          </div>
        </div>

        <aside className="rq-s" aria-label="Summary">
          <section>
            <h3>Summary</h3><b className="rq-t">{text(v.title) ? <bdi data-no-translate="1">{v.title}</bdi> : 'No title yet'}</b>
            <div className="rq-row">{service ? <span key={text(service.dept)} className="rq-ch on">{text(service.dept)}</span> : null}<span key={v.priority || 'Medium'} className="rq-ch">{v.priority || 'Medium'}</span></div>
            <div style={{ marginTop: 8 }}>
              <div className="rq-kv"><span>Service</span><b key={text(service?.id)}>{service ? nameOf(service) : '—'}</b></div>
              <div className="rq-kv"><span>Needed by</span><b><bdi>{day(v.needed) ? dayText(v.needed) : '—'}</bdi></b></div>
              {service && levelText(service) !== 'Not set' ? <div className="rq-kv"><span>Service level</span><b>{levelText(service)}</b></div> : null}
              <div className="rq-kv"><span>Files</span><b>{files.length}</b></div>
              {watchers.length ? <div className="rq-kv"><span>Keep informed</span><b>{watchers.length}</b></div> : null}
            </div>
          </section>
          <section>
            <h3>Approval route</h3>
            {route.length ? <ol className="rq-rt">{route.map((step, i) => (
              <li key={`${text(service?.id)}-${step.kind}`}><i><u>{i + 1}</u></i><div>
                {step.kind === 'send' ? <><b>You</b><small>Send the request</small></> : step.kind === 'rate' ? <><b>You</b><small>Rate it when it is done</small></>
                  : step.kind === 'work' ? <><b>{service?.doneBy ? <bdi data-no-translate="1">{person(service.doneBy)}</bdi> : text(service?.dept)}</b><small>Does the work</small></>
                    : step.kind === 'manager' ? <><People list={step.people} none="Your manager" /><small>Approves first</small></> : <><People list={step.people} none="Department head" /><small>Approves and assigns it</small></>}
              </div></li>
            ))}</ol> : <p className="rq-hp" style={{ marginTop: 8 }}>{service ? 'It has its own form and approvals.' : 'Choose a service to see who approves it.'}</p>}
          </section>
          <section aria-live="polite">
            <div className="rq-l"><h3>Ready to send</h3><b style={{ fontSize: 12, color: 'var(--ocean)' }}><bdi>{ready} / {checks.length}</bdi></b></div>
            <div className="rq-bar"><b style={{ width: `${Math.round(ready / checks.length * 100)}%` }} /></div>
            {checks.map(([name, ok]) => <div key={name} className={`rq-ck${ok ? ' y' : ''}`}><u aria-hidden="true">{ok ? <Icon name="check" size={11} sw={3.5} /> : null}</u><span>{name}</span></div>)}
          </section>
        </aside>
      </div>
      <footer>
        <p className="rq-hp" role="status">{savedAt ? <><Icon name="history" size={15} /><span>Text kept at</span> <bdi>{savedAt}</bdi></> : null}</p>
        {kit.draft ? <button type="button" className="btn btn-secondary" disabled={kit.saving || !service || !!service.link} title={service ? undefined : 'Choose a service first.'} onClick={kit.draft}>Save as draft</button> : <button type="button" className="btn btn-secondary" onClick={leave}>Cancel</button>}
        <button type="submit" className="btn btn-primary" disabled={kit.saving || !!service?.link} aria-busy={kit.saving}><Icon name="send" />{kit.saving ? 'Saving…' : kit.submit}</button>
      </footer>
    </>
  );
}
