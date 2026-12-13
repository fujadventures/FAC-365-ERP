'use client';

import { useState, useMemo } from 'react';
import { computeCpm } from '@/lib/project-cpm';
import type { ProjectMilestoneRecord } from '@/lib/project-workspace';
import type { Project, ProjectTask } from '@/types';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const PROJECT_COLORS = ['#2563EB','#16A34A','#D4A017','#9333EA','#A32A22','#C46A35','#006B97','#0A3E56','#A32A22','#005172','#6B7280','#7C3AED'];

function getProjectColor(index: number): string {
  return PROJECT_COLORS[index % PROJECT_COLORS.length];
}

type ZoomLevel = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export default function ProjectGantt({
  projects, tasks, milestones = [], filterDept, filterStatus, filterPriority,
}: {
  projects: Project[]; tasks: ProjectTask[]; milestones?: ProjectMilestoneRecord[];
  filterDept: string; filterStatus: string; filterPriority: string;
}) {
  const criticalByProject = useMemo(() => new Map(projects.map(project => {
    const schedule = computeCpm(tasks.filter(task => task.projectId === project.id));
    return [project.id, { critical: new Set(schedule.criticalIds), hasCycle: schedule.hasCycle }];
  })), [projects, tasks]);
  const [zoom, setZoom] = useState<ZoomLevel>('weekly');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const today = new Date();

  const minDate = useMemo(() => {
    if (!projects.length) return today.toISOString().slice(0, 10);
    return projects.reduce((a, b) => new Date(a.startDate) < new Date(b.startDate) ? a : b).startDate;
  }, [projects]);

  const maxDate = useMemo(() => {
    if (!projects.length) return today.toISOString().slice(0, 10);
    return projects.reduce((a, b) => new Date(a.endDate) > new Date(b.endDate) ? a : b).endDate;
  }, [projects]);

  const filtered = useMemo(() => {
    return projects.filter(p => {
      if (filterDept && p.dept !== filterDept) return false;
      if (filterStatus && p.status !== filterStatus) return false;
      if (filterPriority && p.priority !== filterPriority) return false;
      return true;
    }).map((p, i) => ({ ...p, color: getProjectColor(i) }));
  }, [projects, filterDept, filterStatus, filterPriority]);

  const dayWidth = zoom === 'daily' ? 40 : zoom === 'weekly' ? 20 : zoom === 'monthly' ? 8 : zoom === 'quarterly' ? 3 : 1;

  const daysDiff = (a: string, b: string) => {
    return Math.ceil((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
  };

  const totalDays = daysDiff(minDate, maxDate) + 60;

  const headerCells = useMemo(() => {
    const cells: { label: string; start: number; width: number }[] = [];
    if (zoom === 'daily') {
      for (let i = 0; i < totalDays; i++) {
        const d = new Date(new Date(minDate).getTime() + i * 86400000);
        cells.push({ label: `${d.getDate()}`, start: i * dayWidth, width: dayWidth });
      }
    } else if (zoom === 'weekly') {
      let weekStart = 0;
      for (let i = 0; i < totalDays; i += 7) {
        const d = new Date(new Date(minDate).getTime() + i * 86400000);
        cells.push({ label: `${d.getDate()} ${MONTHS[d.getMonth()]}`, start: weekStart, width: 7 * dayWidth });
        weekStart += 7 * dayWidth;
      }
    } else if (zoom === 'monthly') {
      let monthStart = 0;
      const monthSet = new Set<string>();
      for (let i = 0; i < totalDays; i++) {
        const d = new Date(new Date(minDate).getTime() + i * 86400000);
        const key = `${d.getFullYear()}-${d.getMonth()}`;
        if (!monthSet.has(key)) {
          monthSet.add(key);
          const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
          cells.push({ label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, start: monthStart, width: daysInMonth * dayWidth });
          monthStart += daysInMonth * dayWidth;
        }
      }
    } else {
      cells.push({ label: `${new Date(minDate).getFullYear()}`, start: 0, width: totalDays * dayWidth });
    }
    return cells;
  }, [zoom, totalDays, dayWidth, minDate]);

  const getBarPosition = (start: string, end: string) => {
    const s = daysDiff(minDate, start);
    const e = daysDiff(start, end) || 1;
    return { left: s * dayWidth, width: Math.max(e * dayWidth, dayWidth) };
  };

  const toggleExpand = (id: string) => setExpanded(prev => ({ ...prev, [id]: !prev[id] }));

  const statusColor = (s: string) => ({
    Draft: '#6B7280', 'Pending Approval': '#D4A017', Approved: '#2563EB',
    Planning: '#006B97', 'In Progress': '#16A34A', 'On Hold': '#C46A35',
    Delayed: '#A32A22', Completed: '#059669', Cancelled: '#6B7280',
  }[s] || '#6B7280');

  return (
    <div>
      {/* Toolbar */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)' }}>Zoom:</span>
        {(['daily', 'weekly', 'monthly', 'quarterly', 'yearly'] as ZoomLevel[]).map(z => (
          <button key={z} className={zoom === z ? 'btn-primary' : 'btn-sm'} style={{ fontSize: 12, padding: '3px 10px' }}
            onClick={() => setZoom(z)}>
            {z.charAt(0).toUpperCase() + z.slice(1)}
          </button>
        ))}
        <span style={{ fontSize: 12, color: 'var(--text-sub)', marginLeft: 12 }}>
          {filtered.length} projects · {totalDays} days span
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="placeholder"><div className="ph-title">No projects match the current filters</div></div>
      ) : (
        <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--card)' }}>
          <div style={{ minWidth: Math.max(totalDays * dayWidth + 320, 800), position: 'relative' }}>
            {/* Header */}
            <div style={{ display: 'flex', position: 'sticky', top: 0, zIndex: 5, background: 'var(--card)' }}>
              <div style={{ width: 320, flexShrink: 0, borderRight: '1px solid var(--border)' }}>
                <div style={{ padding: '8px 12px', fontWeight: 700, fontSize: 12, borderBottom: '1px solid var(--border)', background: 'var(--fac-surface-2)' }}>Project</div>
              </div>
              <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: 'var(--fac-surface-2)' }}>
                  {headerCells.map((c, i) => (
                    <div key={i} style={{ width: c.width, minWidth: c.width, padding: '8px 0', textAlign: 'center', fontSize: zoom === 'yearly' ? 12 : 9, fontWeight: 600, color: 'var(--text-sub)', borderRight: '1px solid var(--border)' }}>
                      {c.label}
                    </div>
                  ))}
                </div>
                {/* Today line */}
                    <div style={{ position: 'absolute', top: 0, bottom: 0, left: daysDiff(minDate, today.toISOString ? today.toISOString().slice(0, 10) : String(today)) * dayWidth, width: 2, background: 'var(--fac-danger)', zIndex: 3, pointerEvents: 'none' }} />
              </div>
            </div>

            {/* Rows */}
            {filtered.map((project, idx) => {
              const bar = getBarPosition(project.startDate, project.endDate);
              const projTasks = tasks.filter(t => t.projectId === project.id && !t.isSubtask);
              const isExpanded = expanded[project.id];
              return (
                <div key={project.id}>
                  {/* Project row */}
                  <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: idx % 2 === 0 ? 'var(--card)' : 'var(--row-hover)' }}>
                    <div style={{ width: 320, flexShrink: 0, borderRight: '1px solid var(--border)', padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button className="btn-sm" style={{ fontSize: 12, padding: '1px 5px', border: 'none', cursor: 'pointer' }}
                        onClick={() => toggleExpand(project.id)}>
                        {isExpanded ? '▼' : '▶'}
                      </button>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: project.color, display: 'inline-block', flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{project.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{project.code || project.id} · {project.pm}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                        <span className="badge" style={{ background: statusColor(project.status), color: '#fff', fontSize: 12, padding: '1px 6px' }}>{project.status}</span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-main)' }}>{project.completion || project.progress || 0}%</span>
                      </div>
                    </div>
                    {/* Gantt bar area */}
                    <div style={{ flex: 1, position: 'relative', minHeight: 36 }}>
                      <div style={{
                        position: 'absolute', top: 6, left: bar.left, width: bar.width, height: 24,
                        borderRadius: 6, background: project.color, opacity: 0.85,
                        display: 'flex', alignItems: 'center', padding: '0 8px',
                        cursor: 'pointer', transition: 'all .1s', zIndex: 2,
                        boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
                      }}
                        title={`${project.name}: ${project.startDate} → ${project.endDate} (${project.completion || project.progress || 0}%)`}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {project.name} ({project.completion || project.progress || 0}%)
                        </span>
                      </div>
                      {/* Milestones */}
                      {milestones.filter(milestone => milestone.projectId === project.id && milestone.dueDate).map(milestone => {
                        const msPos = daysDiff(minDate, milestone.dueDate) * dayWidth;
                        return (
                          <div key={milestone.id} style={{
                            position: 'absolute', top: 8, left: msPos - 5, width: 0, height: 0,
                            borderLeft: '6px solid transparent', borderRight: '6px solid transparent',
                            borderBottom: milestone.status === 'Completed' ? '10px solid #2E6B4F' : '10px solid #D4A017', zIndex: 3,
                          }} title={milestone.name + ' · ' + milestone.dueDate} />
                        );
                      })}
                    </div>
                  </div>
                  {/* Expanded tasks */}
                  {isExpanded && projTasks.map((task, ti) => {
                    const tBar = getBarPosition(task.startDate || project.startDate, task.dueDate || project.endDate);
                    const critical = criticalByProject.get(project.id);
                    const isCritical = critical && !critical.hasCycle && critical.critical.has(task.id);
                    const predecessors = (task.dependencies || []).map(link => tasks.find(item => item.id === link.taskId))
                      .filter(item => item != null).map(item => item.task || item.title);
                    const tColors = ['#93C5FD', '#86EFAC', '#FDE68A', '#C4B5FD', '#FCA5A5', '#FDBA74'];
                    return (
                      <div key={task.id} style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: '#FAFBFC' }}>
                        <div style={{ width: 320, flexShrink: 0, borderRight: '1px solid var(--border)', padding: '4px 12px 4px 32px', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 12, fontWeight: 500, flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{task.title || task.task}</span>
                          {isCritical && <span className="badge badge-red">Critical</span>}
                          {predecessors.length > 0 && <span title={'Predecessors: ' + predecessors.join(', ')} aria-label={'Predecessors: ' + predecessors.join(', ')}>↳ {predecessors.length}</span>}
                          <span className="badge" style={{ background: statusColor(task.status), color: '#fff', fontSize: 12, padding: '1px 5px' }}>{task.status}</span>
                          <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{task.progress || 0}%</span>
                        </div>
                        <div style={{ flex: 1, position: 'relative', minHeight: 28 }}>
                          <div style={{
                            position: 'absolute', top: 4, left: tBar.left, width: tBar.width, height: 18,
                            borderRadius: 6, background: tColors[ti % tColors.length], opacity: 0.8,
                            display: 'flex', alignItems: 'center', padding: '0 6px', cursor: 'pointer',
                          }} title={`${task.title || task.task}: ${task.startDate || project.startDate} → ${task.dueDate || project.endDate}`}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: '#1a1a1a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {task.progress || 0}%
                            </span>
                          </div>
                          {/* Progress fill */}
                          <div style={{
                            position: 'absolute', top: 4, left: tBar.left, width: tBar.width * ((task.progress || 0) / 100), height: 18,
                            borderRadius: 6, background: tColors[ti % tColors.length], opacity: 0.4, pointerEvents: 'none',
                          }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Legend */}
      <div style={{ display: 'flex', gap: 16, marginTop: 12, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-sub)' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 12, height: 3, background: 'var(--fac-danger)', display: 'inline-block' }} /> Today</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 0, height: 0, borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderBottom: '8px solid #D4A017', display: 'inline-block' }} /> Milestone</span>
      </div>
    </div>
  );
}
