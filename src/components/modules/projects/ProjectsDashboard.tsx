'use client';
/* Projects dashboard — the markup of design-mockups/prototype/06-Projects.html, filled with real records.
   Where the prototype shows a figure the ERP does not keep (year-on-year deltas, tasks finished per week),
   the same slot carries a real figure: tasks are counted by the week they fall due. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, BarChart3, CalendarClock, CalendarDays, CheckCheck, Clock, Coins, FileWarning, Flag, FolderKanban, LayoutGrid,
  ClipboardList, RefreshCw, TrendingUp, Wallet,
} from 'lucide-react';
import type { FinanceBudget } from '@/types';
import {
  averageElapsed, nextMilestones, overdueTasks, portfolioBudget, projectTimeline, taskDeadlines, tasksByDueWeek, timelineWindow,
  type DashMilestone, type DashProject, type DashTask, type Tone,
} from '@/lib/projects-dashboard';
import { Empty, Kpi, Link, Panel, Select, aed, plural, type HrAction } from '@/components/modules/hr/HrDashboard';
import ViewExport from '@/components/ui/ViewExport';
import '../hr/hr-prototype.css';
import './projects-prototype.css';

export type ProjectsAction = HrAction;
export type ProjectsTarget = 'projects' | 'tasks' | 'board' | 'gantt' | 'calendar' | 'approvals' | 'finance' | 'milestones';

type Props = {
  projects: readonly DashProject[];
  tasks: readonly DashTask[];
  milestones: readonly DashMilestone[];
  budgets: readonly FinanceBudget[];
  actions: ProjectsAction[];
  today: string;
  onOpen: (target: ProjectsTarget) => void;
  onOpenProject: (id: string) => void;
  onRefresh: () => void;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BAR: Record<Tone, { fill: string; track: string }> = {
  cr: { fill: '#8E2A22', track: 'rgba(142,42,34,.14)' },
  at: { fill: '#A85622', track: 'rgba(168,86,34,.16)' },
  ok: { fill: '#005172', track: 'rgba(0,81,114,.14)' },
  in: { fill: '#5A5750', track: '#EEEDE6' },
  nu: { fill: '#5A5750', track: '#EEEDE6' },
};
const PANELS_KEY = 'fac_projects_dashboard_hidden_v1';
const shortDate = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

function WeeklyChart({ rows }: { rows: ReturnType<typeof tasksByDueWeek> }) {
  const L = 46, R = 626, T = 18, B = 210;
  const top = Math.max(4, ...rows.map(r => Math.max(r.due, r.done, r.overdue)));
  const step = Math.max(1, Math.ceil(top / 4));
  const ticks = Array.from({ length: 5 }, (_, i) => i * step);
  const max = ticks[4];
  const y = (v: number) => B - (v / max) * (B - T);
  const gw = (R - L) / rows.length;
  const bw = Math.max(5, Math.min(16, gw / 2 - 6));
  const cx = (i: number) => L + gw * i + gw / 2;
  const bar = (x: number, v: number) => {
    if (!v) return '';
    const h = B - y(v), r = Math.min(6, bw / 2, h);
    return `M${x},${B} V${B - h + r} Q${x},${B - h} ${x + r},${B - h} H${x + bw - r} Q${x + bw},${B - h} ${x + bw},${B - h + r} V${B} Z`;
  };
  const line = rows.map((r, i) => `${i ? 'L' : 'M'}${cx(i)},${y(r.overdue)}`).join(' ');
  const total = rows.reduce((n, r) => n + r.due, 0), finished = rows.reduce((n, r) => n + r.done, 0);
  return (
    <svg className="ch" viewBox="0 0 640 240" role="img" aria-label={`Tasks due per week over ${rows.length} weeks: ${total} due, ${finished} done`}>
      {ticks.map((t, i) => (
        <g key={t}>
          <line x1={L} x2={R} y1={y(t)} y2={y(t)} className={i === 0 ? 'gl base' : 'gl'} />
          <text x={36} y={y(t) + 4} textAnchor="end" className="ax">{t}</text>
        </g>
      ))}
      {rows.map((r, i) => (
        <g key={r.from}>
          <text x={cx(i)} y={232} textAnchor="middle" className="ax">{r.label}</text>
          <path d={bar(cx(i) - bw - 2, r.due)} fill="#AAC4D3" />
          <path d={bar(cx(i) + 2, r.done)} fill="#005172" />
        </g>
      ))}
      <path d={line} fill="none" stroke="#A85622" strokeWidth="2.4" strokeLinejoin="round" />
      {rows.map((r, i) => <circle key={r.from} cx={cx(i)} cy={y(r.overdue)} r="4" fill="#fff" stroke="#A85622" strokeWidth="2.2" />)}
      {rows.map((r, i) => (
        <rect key={r.from} x={L + gw * i} y={T} width={gw} height={B - T} fill="transparent">
          <title>{`${r.label} (${shortDate(r.from)} – ${shortDate(r.to)}): ${r.due} due, ${r.done} done, ${r.overdue} overdue`}</title>
        </rect>
      ))}
    </svg>
  );
}

type Range = '8' | '13';
const RANGES: { value: Range; label: string }[] = [{ value: '8', label: 'Last 8 weeks' }, { value: '13', label: 'Last 13 weeks' }];

export default function ProjectsDashboard({ projects, tasks, milestones, budgets, actions, today, onOpen, onOpenProject, onRefresh }: Props) {
  const year = Number(today.slice(0, 4));
  const [range, setRange] = useState<Range>('8');
  const [fy, setFy] = useState(year);
  const [editing, setEditing] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(PANELS_KEY) || '[]'); if (Array.isArray(s)) setHidden(s.filter(x => typeof x === 'string')); } catch { /* keep all panels */ }
  }, []);
  const toggle = (id: string) => setHidden(h => (h.includes(id) ? h.filter(x => x !== id) : [...h, id]));
  const finishEditing = () => { setEditing(false); try { localStorage.setItem(PANELS_KEY, JSON.stringify(hidden)); } catch { /* not persisted */ } };
  const panelProps = (id: string) => ({ id, hidden: hidden.includes(id), editing, onToggle: toggle });

  const active = projects.filter(p => /progress|active|delay/i.test(p.status)).length;
  const doneTasks = tasks.filter(t => /^(completed|done)$/i.test(t.status)).length;
  const overdue = useMemo(() => overdueTasks(tasks, today), [tasks, today]);
  const overdueProjects = new Set(overdue.map(t => t.projectId)).size;
  const openMilestones = milestones.filter(m => !/^(completed|cancelled)$/i.test(m.status));
  const portfolio = useMemo(() => portfolioBudget(projects), [projects]);
  const elapsed = useMemo(() => averageElapsed(projects, today), [projects, today]);

  const win = useMemo(() => timelineWindow(today), [today]);
  const timeline = useMemo(() => projectTimeline(projects, today), [projects, today]);
  const weekly = useMemo(() => tasksByDueWeek(tasks, today, Number(range)), [tasks, today, range]);
  const nextMs = useMemo(() => nextMilestones(milestones, projects, today), [milestones, projects, today]);
  const deadlines = useMemo(() => taskDeadlines(tasks, projects, today), [tasks, projects, today]);

  const years = useMemo(() => {
    const ys = new Set<number>([year, year - 1]);
    budgets.forEach(b => { if (b.department === 'Projects' && b.fiscalYear) ys.add(Number(b.fiscalYear)); });
    return [...ys].sort((a, b) => b - a);
  }, [budgets, year]);
  const deptBudget = useMemo(() => {
    const rows = budgets.filter(b => b.department === 'Projects' && Number(b.fiscalYear) === fy && b.status !== 'Rejected');
    if (!rows.length) return null;
    const sum = (k: 'totalAllocated' | 'usedAmount' | 'pendingAmount') => rows.reduce((n, b) => n + (Number(b[k]) || 0), 0);
    return { approved: sum('totalAllocated'), spent: sum('usedAmount'), committed: sum('pendingAmount') };
  }, [budgets, fy]);
  const budget = deptBudget ?? (portfolio ? { approved: portfolio.approved, spent: portfolio.spent, committed: 0 } : null);
  const budgetSub = deptBudget ? `Projects department · fiscal year ${fy}` : 'Budgets of the projects listed';

  return (
    <div className={`hrp prj ${editing ? 'edit' : ''}`} ref={rootRef} data-kpi-preserve>
      <section className="head">
        <div className="ht">
          <span className="hic" aria-hidden="true"><BarChart3 size={26} /></span>
          <div><h1>Project portfolio</h1><p>Timeline, delivery and budget for {plural(active, 'active project')}</p></div>
        </div>
        <div className="hf">
          <Select label="Reporting period" value={range} onChange={v => setRange(v as Range)} options={RANGES} icon={<CalendarDays size={16} aria-hidden="true" />} />
          <Select label="Fiscal year" value={String(fy)} onChange={v => setFy(Number(v))} options={years.map(y => ({ value: String(y), label: String(y) }))} icon={<CalendarClock size={16} aria-hidden="true" />} />
          <button type="button" className="hb hb-s" aria-pressed={editing} onClick={() => (editing ? finishEditing() : setEditing(true))}><LayoutGrid aria-hidden="true" />Customize</button>
          <button type="button" className="hb hb-s" onClick={onRefresh}><RefreshCw aria-hidden="true" />Refresh</button>
          <div className="hexp"><ViewExport getRoot={() => rootRef.current} title="Project portfolio" section="Projects" /></div>
        </div>
      </section>

      {editing && (
        <div className="cbar" role="status">
          <strong>Customize dashboard</strong><span>Select a panel to hide or show it.</span>
          <div className="ab">
            <button type="button" className="hb hb-s hb-xs" onClick={() => setHidden([])}>Show all</button>
            <button type="button" className="hb hb-p hb-xs" onClick={finishEditing}>Done</button>
          </div>
        </div>
      )}

      <section className="row r6" aria-label="Key indicators">
        <Kpi label="Active projects" value={String(active)} note={`${plural(projects.length, 'project')} in total`} icon={<FolderKanban size={16} />} state="ok" />
        <Kpi label="Tasks done" value={String(doneTasks)} note={`of ${plural(tasks.length, 'task')}`} icon={<CheckCheck size={16} />} state="ok" />
        <Kpi label="Overdue tasks" value={String(overdue.length)} note={overdue.length ? `In ${plural(overdueProjects, 'project')}` : 'Nothing past due'} icon={<AlertTriangle size={16} />} state={overdue.length ? 'cr' : 'ok'} />
        <Kpi label="Milestones" value={String(openMilestones.length)} note={`${milestones.length - openMilestones.length} completed`} icon={<Flag size={16} />} state="ok" />
        <Kpi label="Budget used" value={portfolio ? `${portfolio.pct}%` : '—'} note={portfolio ? `${aed(portfolio.spent)} of ${aed(portfolio.approved)}` : 'No project budgets set'} icon={<Coins size={16} />} state={portfolio && portfolio.pct > 100 ? 'cr' : portfolio && portfolio.pct > 90 ? 'at' : 'ok'} />
        <Kpi label="Time elapsed" value={elapsed === null ? '—' : `${elapsed}%`} note={elapsed === null ? 'No project dates set' : 'Average of open projects'} icon={<Clock size={16} />} state="ok" />
      </section>

      {actions.length > 0 && (
        <div className="pn act">
          <div className="ah">
            <strong>Needs my action</strong>
            <small>{`${plural(actions.length, 'item')} waiting for you`}</small>
            <Link label="All my tasks" onClick={() => onOpen('approvals')} />
          </div>
          <div className="grid">
            {actions.slice(0, 4).map(a => (
              <div className="ai2" key={a.id}>
                <span className={`li ${a.tone}`} style={{ width: 32, height: 32 }} aria-hidden="true">
                  {a.tone === 'cr' ? <FileWarning size={16} /> : a.tone === 'at' ? <Flag size={16} /> : <ClipboardList size={16} />}
                </span>
                <div><b title={a.title}>{a.title}</b><small>{a.detail}</small></div>
                <button type="button" className={`hb ${a.primary ? 'hb-p' : 'hb-s'} hb-xs`} onClick={a.onClick}>{a.button}</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <section className="row r1">
        <Panel {...panelProps('timeline')} title="Project timeline" sub={`Progress against plan, ${win.months[0]} to ${win.months[5]}`} icon={<CalendarDays size={18} />}
          action={
            <div className="seg" role="group" aria-label="Project view" onClick={e => e.stopPropagation()}>
              <button type="button" className="on" aria-pressed="true">Timeline</button>
              <button type="button" aria-pressed="false" onClick={() => onOpen('board')}>Board</button>
              <button type="button" aria-pressed="false" onClick={() => onOpen('projects')}>List</button>
            </div>
          }>
          {timeline.length ? (
            <div className="tl" style={{ '--p': win.todayPct / 100 } as React.CSSProperties}>
              <div className="rw hd"><div /><div className="mo">{win.months.map(m => <span key={m}>{m}</span>)}</div><div /></div>
              {timeline.map(r => (
                <div className="rw" key={r.id}>
                  <button type="button" className="nm" title={r.name} onClick={e => { e.stopPropagation(); onOpenProject(r.id); }}>{r.name}</button>
                  <div className="tr" role="img" aria-label={`${r.name}: ${r.pct}% complete, ${r.label}`}>
                    <div className="bar" style={{ left: `${r.left}%`, width: `${r.width}%`, background: BAR[r.tone].track }}>
                      <i style={{ width: `${r.pct}%`, background: BAR[r.tone].fill }} />
                    </div>
                    <span className="pc" style={r.left + r.width <= 90 || r.left < 10
                      ? { left: `min(calc(${r.left + r.width}% + 8px), calc(100% - 34px))` }
                      : { left: `calc(${r.left}% - 8px)`, transform: 'translateX(-100%)' }}>{r.pct}%</span>
                  </div>
                  <span><span className={`tg ${r.tone}`}>{r.label}</span></span>
                </div>
              ))}
              <div className="now" aria-hidden="true"><span>Today</span></div>
            </div>
          ) : <Empty text={`No open projects with dates between ${win.months[0]} and ${win.months[5]}.`} />}
        </Panel>
      </section>

      <section className="row r14">
        <Panel {...panelProps('weekly')} title="Tasks due vs done" sub="Per week, by due date" icon={<TrendingUp size={18} />}>
          {weekly.some(w => w.due) ? (
            <>
              <div className="lg">
                <span><i className="sq" style={{ '--c': '#005172' } as React.CSSProperties} />Done</span>
                <span><i className="sq" style={{ '--c': '#AAC4D3' } as React.CSSProperties} />Due</span>
                <span><i className="ln" style={{ '--c': '#A85622' } as React.CSSProperties} />Overdue</span>
              </div>
              <WeeklyChart rows={weekly} />
            </>
          ) : <Empty text={`No tasks fell due in the ${RANGES.find(r => r.value === range)!.label.toLowerCase()}.`} />}
        </Panel>

        <Panel {...panelProps('milestones')} title="Next milestones" sub="Late, or due in the next 3 weeks" icon={<Flag size={18} />} action={<Link label="View all" onClick={() => onOpen('milestones')} />}>
          {nextMs.length ? (
            <ul className="ls">
              {nextMs.slice(0, 4).map(m => {
                const t: Tone = m.daysLeft < 0 || m.daysLeft <= 2 ? 'cr' : m.daysLeft <= 7 ? 'at' : 'nu';
                return (
                  <li key={m.id}>
                    <span className={`li ${t === 'nu' ? '' : t}`} aria-hidden="true"><Flag size={17} /></span>
                    <div className="lt"><strong title={`${m.name} · ${m.project}`}>{m.name} · {m.project}</strong><small>{m.daysLeft < 0 ? `${plural(-m.daysLeft, 'day')} late` : `${Math.round(Number(m.progress) || 0)}% done`}</small></div>
                    <span className={`tg ${t}`}>{m.daysLeft === 0 ? 'Today' : shortDate(m.dueDate)}</span>
                  </li>
                );
              })}
            </ul>
          ) : <Empty text="No milestones due in the next 3 weeks." />}
        </Panel>
      </section>

      <section className="row r12">
        <Panel {...panelProps('deadlines')} title="Upcoming deadlines" sub="Tasks due in the next 14 days" icon={<CalendarClock size={18} />} action={<Link label="Calendar" onClick={() => onOpen('calendar')} />}>
          {deadlines.length ? (
            <ul className="dlx">
              {deadlines.slice(0, 4).map(d => {
                const t = d.daysLeft <= 2 ? 'cr' : d.daysLeft <= 7 ? 'at' : '';
                return (
                  <li key={d.id}>
                    <span className={`dd ${t}`}><small>{MONTHS[Number(d.date.slice(5, 7)) - 1]}</small><b>{Number(d.date.slice(8, 10))}</b></span>
                    <div className="tx"><b>{d.title}</b><small>{d.project || '—'}</small></div>
                    <span className={`tg ${t || 'nu'}`}>{d.daysLeft === 0 ? 'Today' : plural(d.daysLeft, 'day')}</span>
                  </li>
                );
              })}
            </ul>
          ) : <Empty text="Nothing due in the next 14 days." />}
        </Panel>

        <Panel {...panelProps('budget')} className="bs" title="Budget snapshot" sub={budgetSub} icon={<Wallet size={18} />}
          action={budget && budget.approved > 0 ? (() => { const u = ((budget.spent + budget.committed) / budget.approved) * 100; return <span className={`tg ${u > 100 ? 'cr' : u > 90 ? 'at' : 'ok'}`}>{u > 100 ? 'Over budget' : u > 90 ? 'Near limit' : 'On track'}</span>; })() : undefined}>
          {budget && budget.approved > 0 ? (() => {
            const spentPct = Math.min(100, (budget.spent / budget.approved) * 100);
            const commitPct = Math.min(100 - spentPct, (budget.committed / budget.approved) * 100);
            const available = budget.approved - budget.spent - budget.committed;
            return (
              <>
                <div className="big">{aed(budget.spent)} <small>spent of {aed(budget.approved)} approved</small></div>
                <div className="bar" role="img" aria-label={`${Math.round(spentPct)}% spent, ${Math.round(commitPct)}% committed`}>
                  <i style={{ width: `${spentPct}%`, background: '#005172' }} />
                  <i style={{ width: `${commitPct}%`, background: '#AAC4D3' }} />
                </div>
                <div className="k">
                  <div><small><i style={{ background: '#005172' }} />Spent</small><b>{Math.round(spentPct)}%</b></div>
                  <div><small><i style={{ background: '#AAC4D3' }} />Committed</small><b>{deptBudget ? aed(budget.committed) : '—'}</b></div>
                  <div><small><i style={{ background: '#ECEAE2' }} />Available</small><b style={{ color: available < 0 ? 'var(--crit)' : 'inherit' }}>{aed(available)}</b></div>
                </div>
                <div className="ft">
                  <span>{portfolio?.largest ? `${portfolio.largest} has spent the most` : `${Math.round(spentPct + commitPct)}% spent or committed`}</span>
                  <Link label="Open in Finance" onClick={() => onOpen('finance')} />
                </div>
              </>
            );
          })() : (
            <>
              <Empty text={`No Projects budget set for ${fy}, and no project has a budget.`} />
              <div style={{ marginTop: 10 }}><Link label="Open in Finance" onClick={() => onOpen('finance')} /></div>
            </>
          )}
        </Panel>
      </section>
    </div>
  );
}
