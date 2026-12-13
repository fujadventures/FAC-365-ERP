'use client';

import { downloadReportTable, type ReportTable } from '@/lib/report-export';
import ProjectApprovalPanel from './ProjectApprovalPanel';
import { currentStageId, SUBMISSION_REQUIRED_FIELDS, type WorkflowAction } from '@/lib/project-workflow';
import { ProjectFinanceGate } from './ProjectFinanceGate';
import type { ProjectReconciledCost } from '@/lib/project-finance';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useERP } from '@/context/ERPContext';
import type { Project } from '@/types';
import { DataTable } from '@/components/ui/DataTable';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { apiFetch, apiJson } from '@/lib/api-client';
import type { ProjectTaskUpdate, ProjectWorkspaceData } from '@/lib/project-workspace';

export const projectWorkspaceUrl = '/api/projects/workspace';
const money = (amount: number) => new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED' }).format(amount);

export async function downloadProjectDocument(id: string, name: string) {
  const response = await apiFetch(projectWorkspaceUrl + '?file=' + encodeURIComponent(id));
  if (!response.ok) throw new Error('This file is unavailable.');
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type TaskAction = 'start' | 'block' | 'clear-blocker' | 'progress' | 'note' | 'time' | 'comment' | 'approve' | 'return';

export function ProjectTaskEditor({ task, update, canReview, onSaved }: {
  task: { id: string; status: string; progress: number; actualHrs: number };
  update?: ProjectTaskUpdate;
  canReview?: boolean;
  onSaved: (task: Partial<ProjectWorkspaceData['tasks'][number]>, update: ProjectTaskUpdate) => void;
}) {
  const [progress, setProgress] = useState(update?.progress ?? task.progress ?? 0);
  const [note, setNote] = useState('');
  const [hours, setHours] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const complete = ['Completed', 'Done'].includes(task.status);
  useEffect(() => { setProgress(update?.progress ?? task.progress ?? 0); }, [update?.progress, task.progress]);

  const act = async (action: TaskAction) => {
    setBusy(true);
    setFailed(false);
    setMessage('');
    try {
      const result = await apiJson<{ task: Partial<ProjectWorkspaceData['tasks'][number]>; update: ProjectTaskUpdate }>(projectWorkspaceUrl, {
        method: 'POST', body: JSON.stringify({ kind: 'task', id: task.id, action, progress, text: note, hours, nextStep }),
      });
      onSaved(result.task, result.update);
      setNote('');
      if (action === 'time') setHours('');
      if (action === 'note') setNextStep('');
      setMessage('Update saved.');
    } catch (cause) {
      setFailed(true);
      setMessage(cause instanceof Error ? cause.message : 'Could not save the update.');
    } finally { setBusy(false); }
  };

  const canUpdate = !busy && !complete && task.status !== 'Under Review';
  return (
    <div style={{ display: 'grid', gap: 10, marginBlock: 12 }}>
      {update?.startedAt && <div>Started {new Date(update.startedAt).toLocaleDateString()}</div>}
      {update?.completedAt && <div>Completed {new Date(update.completedAt).toLocaleDateString()}</div>}
      {update?.blocker && <p role="status"><strong>Blocked</strong> · {update.blocker}</p>}
      <div style={{ display: 'flex', alignItems: 'end', gap: 8, flexWrap: 'wrap' }}>
        {canUpdate && !update?.startedAt && !['In Progress', 'Delayed'].includes(task.status) &&
          <button type="button" className="btn-sm btn-primary" onClick={() => void act('start')}>Start Task</button>}
        <label>Progress (%)<input className="form-input" type="number" min={0} max={100} value={progress} disabled={busy || complete}
          onChange={event => setProgress(Number(event.target.value))} /></label>
        <button className="btn-sm btn-primary" disabled={busy || complete || task.status === 'Under Review'} onClick={() => void act('progress')}>
          {progress === 100 ? 'Submit for Review' : 'Save Progress'}
        </button>
        <label>Hours worked<input className="form-input" type="number" min="0.01" max={24} step="0.01" value={hours}
          onChange={event => setHours(event.target.value)} /></label>
        <button className="btn-sm" disabled={busy || !(Number(hours) > 0)} onClick={() => void act('time')}>Log Time</button>
      </div>
      <label>Work update, blocker, or rework reason<textarea className="form-input" rows={2} value={note} onChange={event => setNote(event.target.value)} /></label>
      <label>Next step<input className="form-input" value={nextStep} onChange={event => setNextStep(event.target.value)} maxLength={1000} /></label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn-sm" disabled={busy || !note.trim()} onClick={() => void act('note')}>Post Update</button>
        {canUpdate && (update?.blocker
          ? <button className="btn-sm" onClick={() => void act('clear-blocker')}>Clear Blocker</button>
          : <button className="btn-sm" disabled={!note.trim()} onClick={() => void act('block')}>Flag Blocker</button>)}
        <button className="btn-sm" disabled={busy || !note.trim()} onClick={() => void act('comment')}>Post Comment</button>
        {canReview && task.status === 'Under Review' && <>
          <button className="btn-sm btn-primary" disabled={busy} onClick={() => void act('approve')}>Approve Completion</button>
          <button className="btn-sm" disabled={busy || !note.trim()} onClick={() => void act('return')}>Return for Rework</button>
        </>}
      </div>
      {message && <div role={failed ? 'alert' : 'status'}>{message}</div>}
      {update?.returnedForRework && <p>Rework requested · {update.reworkNote}</p>}
      <div>Actual hours · {task.actualHrs || 0}</div>
      {!!update?.timeEntries.length && <DataTable title="Time Entries" rows={update.timeEntries} columns={[
        { key: 'date', label: 'Logged At' }, { key: 'user', label: 'Team Member' }, { key: 'hours', label: 'Hours', numeric: true }, { key: 'note', label: 'Work Done' },
      ]} defaultDense pageSize={10} exportSection="Projects" />}
      {(!!update?.comments.length || !!update?.dailyUpdates.length) && <details>
        <summary>Task updates and comments</summary>
        <ul>
          {update?.dailyUpdates.slice().reverse().map((entry, index) => <li key={index}>{entry.date.slice(0, 10)} · {entry.text}</li>)}
          {update?.comments.slice().reverse().map(entry => <li key={entry.id}>{entry.user} · {entry.text}</li>)}
        </ul>
      </details>}
    </div>
  );
}

export function ProjectPersonalTasks() {
  const { employees } = useERP();
  const [draft, setDraft] = useState<Partial<Project> | null>(null);
  const [addingTask, setAddingTask] = useState(false);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState<ProjectWorkspaceData | null>(null);
  const [taskId, setTaskId] = useState('');
  const [ownedId, setOwnedId] = useState('');
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setError('');
    try { setData(await apiJson<ProjectWorkspaceData>(projectWorkspaceUrl + '?mine=1')); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load your tasks.'); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const task = data?.tasks.find(row => row.id === taskId);
  const owned = data?.ownedProjects?.find(project => project.id === ownedId);
  const ownerActions: Record<string, WorkflowAction[]> = {
    draft: ['Submit'], returned: ['Resubmit'], rejected: ['Resubmit'],
    approved: ['Start Planning'], planned: ['Start Execution'], 'in-progress': ['Submit Closure'],
  };
  const submit = async (event: FormEvent<HTMLFormElement>, kind: 'owned-project' | 'assignment') => {
    event.preventDefault();
    if (saving) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const self = fields.assigneeId === 'self';
    const payload = kind === 'owned-project' ? { ...fields, id: draft?.id } : {
      ...fields, id: 'TSK-' + crypto.randomUUID(), projectId: owned?.id, assign: !self, assignSelf: self, addToTeam: !self,
    };
    setSaving(true);
    setError('');
    try {
      const result = await apiJson<{ id?: string }>(projectWorkspaceUrl, {
        method: 'POST', body: JSON.stringify({ kind, ...payload }),
      });
      if (result.id) setOwnedId(result.id);
      setDraft(null);
      setAddingTask(false);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save your work.'); }
    finally { setSaving(false); }
  };

  const attachEvidence = async (file: File, projectId: string) => {
    setSaving(true);
    setError('');
    try {
      const form = new FormData();
      form.set('projectId', projectId);
      form.set('file', file);
      form.set('type', 'Evidence');
      await apiJson(projectWorkspaceUrl, { method: 'POST', body: form });
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not upload evidence.'); }
    finally { setSaving(false); }
  };

  return (
    <section>
      <div className="page-action-bar">
        <button type="button" className="btn-primary" onClick={() => { setAddingTask(false); setDraft({}); }}>New Project</button>
      </div>
      {draft && <form className="card" style={{ padding: 16 }} onSubmit={event => void submit(event, 'owned-project')}>
        <h3>{draft.id ? 'Edit project brief' : 'New project'}</h3>
        <label className="form-group">Project name<input className="form-input" name="name" defaultValue={draft.name} required maxLength={200} /></label>
        <label className="form-group">Planned start<input className="form-input" name="startDate" type="date" defaultValue={draft.startDate} required /></label>
        <label className="form-group">Planned finish<input className="form-input" name="endDate" type="date" defaultValue={draft.endDate} required /></label>
        <label className="form-group">Team members (optional, comma-separated names)<input className="form-input" name="team"
          defaultValue={Array.isArray(draft.team) ? draft.team.join(', ') : draft.team} /></label>
        {SUBMISSION_REQUIRED_FIELDS.map(({ key, label }) => <label key={key} className="form-group">
          {label}<textarea className="form-input" name={key} rows={2} maxLength={4000} defaultValue={String(draft[key] || '')} />
        </label>)}
        <details open={Number(draft.estimatedBudget || 0) > 0 || undefined}>
          <summary>Budget details (if funding is needed)</summary>
          <label className="form-group">Estimated budget (AED)<input name="estimatedBudget" type="number" min="0" step="0.01" className="form-input" defaultValue={draft.estimatedBudget || 0} /></label>
          <label className="form-group">Funding source<input name="fundingSource" className="form-input" defaultValue={draft.fundingSource} /></label>
          <label className="form-group">Cost type<select name="costType" className="form-input" defaultValue={draft.costType || ''}>
            <option value="">Select</option><option value="Operating">Operating</option><option value="Capital">Capital</option>
          </select></label>
          <label className="form-group">Budget breakdown<textarea name="budgetBreakdown" className="form-input" defaultValue={String(draft.budgetBreakdown || '')} /></label>
        </details>
        <div className="form-actions"><button type="button" className="btn-cancel" onClick={() => setDraft(null)}>Cancel</button>
          <button className="btn-submit" disabled={saving}>Save Project Brief</button></div>
      </form>}
      {!!data?.ownedProjects?.length && <DataTable title="Projects I Lead" rows={data.ownedProjects} columns={[
        { key: 'name', label: 'Project', render: (_, project) =>
          <button type="button" className="btn-sm btn-ghost" onClick={() => { setAddingTask(false); setDraft(null); setOwnedId(ownedId === project.id ? '' : project.id); }}>{project.name}</button> },
        { key: 'status', label: 'Status' }, { key: 'endDate', label: 'Planned Finish' },
        { key: 'progress', label: 'Tasks Completed', value: project => {
          const tasks = data.tasks.filter(task => task.projectId === project.id);
          return tasks.filter(task => ['Done', 'Completed'].includes(task.status)).length + ' / ' + tasks.length;
        } },
      ]} defaultDense exportSection="Projects" />}
      {owned && <div>
        {!['Completed', 'Cancelled'].includes(owned.status) && <label className="form-group">
          Upload project evidence<input type="file" className="form-input" disabled={saving} onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void attachEvidence(file, owned.id);
          }} />
        </label>}
        {['draft', 'returned', 'rejected'].includes(currentStageId(owned)) && <button type="button" className="btn-sm" onClick={() => setDraft(owned)}>Edit Project Brief</button>}
        {['Draft', 'Approved', 'Planning', 'In Progress'].includes(owned.status) &&
          <button type="button" className="btn-sm" onClick={() => setAddingTask(value => !value)}>Add Task</button>}
        {addingTask && <form className="card" style={{ padding: 12 }} onSubmit={event => void submit(event, 'assignment')}>
          <label className="form-group">Task name<input className="form-input" name="name" required maxLength={200} /></label>
          <label className="form-group">Due date<input className="form-input" name="dueDate" type="date" required /></label>
          <label className="form-group">Assign to<select className="form-input" name="assigneeId" defaultValue="self">
            <option value="self">Myself</option>
            {(employees || []).filter(employee => employee.status === 'Active').map(employee =>
              <option key={employee.id} value={employee.id}>{employee.name} · {employee.dept}</option>)}
          </select></label>
          <button className="btn-submit" disabled={saving}>Save Task</button>
        </form>}
        <ProjectApprovalPanel key={owned.id} project={owned}
          reviewActions={ownerActions[currentStageId(owned)] || []} onUpdated={() => void refresh()} />
      </div>}
      <DataTable title="My Project Tasks" rows={data?.tasks || []} loading={!data && !error} columns={[
        { key: 'title', label: 'Task', value: row => row.task || row.title, render: (_, row) => (
          <button className="btn-sm btn-ghost" onClick={() => setTaskId(row.id)}>{row.task || row.title}</button>
        ) },
        { key: 'projectName', label: 'Project' }, { key: 'dueDate', label: 'Due Date' }, { key: 'status', label: 'Status' },
        { key: 'progress', label: 'Progress (%)', numeric: true }, { key: 'actualHrs', label: 'Actual Hours', numeric: true },
        { key: 'blocker', label: 'Blocker', value: row => data?.taskUpdates.find(update => update.taskId === row.id)?.blocker || '' },
      ]} toolbarExtra={<button className="btn-sm" onClick={() => void refresh()}>Refresh</button>} defaultDense exportSection="Projects" />
      {error && <p role="alert">{error}</p>}
      {!!data?.documents.length && <DataTable title="Team Project Documents" rows={data.documents} columns={[
        { key: 'name', label: 'File' }, { key: 'type', label: 'Type' }, { key: 'uploadedAt', label: 'Uploaded At' },
        { key: 'actions', label: 'Actions', sortable: false, render: (_, document) => document.hasFile ?
          <button className="btn-sm" onClick={() => void downloadProjectDocument(document.id, document.name).catch(cause => setError(cause.message))}>Download</button> :
          <span>Original file required</span> },
      ]} defaultDense exportSection="Projects" />}
      {task && <div className="modal-overlay" onClick={() => setTaskId('')}>
        <div className="form-window" role="dialog" aria-label="Update task" onClick={event => event.stopPropagation()} style={{ width: 640 }}>
          <div className="form-head"><h3 className="form-title">{task.task || task.title}</h3>
            <button type="button" className="form-close" aria-label="Close" onClick={() => setTaskId('')}>×</button></div>
          <div className="form-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
            {task.description && <p style={{ whiteSpace: 'pre-wrap' }}>{task.description}</p>}
            <ProjectTaskEditor key={task.id} task={task} update={data?.taskUpdates.find(row => row.taskId === task.id)}
              canReview={task.canReview} onSaved={(patch, update) => {
              setData(current => current && ({ ...current, tasks: current.tasks.map(row => row.id === task.id ? { ...row, ...patch } : row),
                taskUpdates: [...current.taskUpdates.filter(row => row.taskId !== task.id), update] }));
            }} />
          </div>
        </div>
      </div>}
    </section>
  );
}

type BudgetData = {
  canLink: boolean;
  financeCloseout?: { canSign: boolean; required: boolean; committed: number; total: number; fingerprint: string; signoff: { by: string; at: string } | null } | null;
  costs: ProjectReconciledCost[];
  projects: { id: string; name: string; dept: string; currency: string; status: string; baseline: number | null; estimated: number | null }[];
  purchases: { id: string; requestId: string; description: string; department: string; amount: number }[];
  lines: { id: string; requestId: string; description: string; date: string; committed: number; actual: number; actualInvoiceNo?: string }[];
};

export function ProjectFinancePanel({ initialProject = '', standalone = false }: { initialProject?: string; standalone?: boolean }) {
  const [projectId, setProjectId] = useState(initialProject);
  const [postingId, setPostingId] = useState('');
  const emptyCost = { reference: '', category: 'Labor', description: '', date: new Date().toISOString().slice(0, 10), amount: '' };
  const [cost, setCost] = useState(emptyCost);
  const [showCost, setShowCost] = useState(false);
  const [data, setData] = useState<BudgetData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = '/api/projects/budget';
  const refresh = useCallback(async () => {
    setError('');
    try { setData(await apiJson<BudgetData>(url + '?project=' + encodeURIComponent(projectId))); }
    catch (cause) { setData(null); setError(cause instanceof Error ? cause.message : 'Could not load the project budget.'); }
  }, [projectId]);
  useEffect(() => { setData(null); void refresh(); }, [refresh]);

  const link = async () => {
    setBusy(true);
    setError('');
    try {
      await apiJson(url, { method: 'POST', body: JSON.stringify({ projectId, postingId }) });
      setPostingId('');
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not link the purchase.'); }
    finally { setBusy(false); }
  };
  const saveCost = async (payload: object) => {
    setBusy(true);
    setError('');
    try {
      await apiJson(url, { method: 'POST', body: JSON.stringify({ projectId, ...payload }) });
      setCost(emptyCost);
      setShowCost(false);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save the reconciled cost.'); }
    finally { setBusy(false); }
  };
  const project = data?.projects.find(row => row.id === projectId);
  const closeout = data?.financeCloseout;
  const downloadFinal = async () => {
    setBusy(true);
    setError('');
    try {
      const report = await apiJson<ReportTable>(projectWorkspaceUrl + '?closeoutReport=' + encodeURIComponent(projectId));
      await downloadReportTable(report, 'pdf', 'Projects');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not download the report.'); }
    finally { setBusy(false); }
  };
  const canReconcile = data?.canLink && project && !['Completed', 'Cancelled'].includes(project.status);
  const reconciled = data?.costs.reduce((sum, item) => sum + (item.voidedAt ? 0 : item.amount), 0) || 0;
  const projectMoney = (value: number) => `${project?.currency || 'AED'} ${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const committed = data?.lines.reduce((sum, line) => sum + Number(line.committed), 0) || 0;
  const actual = data?.lines.reduce((sum, line) => sum + Number(line.actual), 0) || 0;
  return (
    <section>
      {standalone && <ModuleHeader moduleId="projects-budget" />}
      <div className="page-action-bar">
        <label>Project <select className="form-select" value={projectId} onChange={event => { setProjectId(event.target.value); setPostingId(''); setShowCost(false); setCost(emptyCost); }}>
          <option value="">Choose a project</option>
          {data?.projects.map(row => <option key={row.id} value={row.id}>{row.name} · {row.dept}</option>)}
        </select></label>
        {data?.canLink && project && project.currency === 'AED' && !['Completed', 'Cancelled'].includes(project.status) && <>
          <label>Finance purchase <select className="form-select" value={postingId} onChange={event => setPostingId(event.target.value)}>
            <option value="">Choose an unlinked purchase</option>
            {data.purchases.map(row => <option key={row.id} value={row.id}>{row.requestId} · {row.description || row.department} · {money(row.amount)}</option>)}
          </select></label>
          <button className="btn-sm btn-primary" disabled={busy || !postingId} onClick={() => void link()}>Link Purchase</button>
        </>}
      </div>
      {error && <p role="alert">{error}</p>}
      {project && <>
        <ProjectFinanceGate projectId={projectId} />
        {project.status === 'Completed' && <button className="btn-sm btn-primary" disabled={busy} onClick={() => void downloadFinal()}>Download Final Report</button>}
        {closeout && <div className="card" style={{ padding: 12 }}>
          <strong>Finance closeout</strong>
          <p>{!closeout.required ? 'Not applicable' : closeout.signoff
            ? 'Signed by ' + closeout.signoff.by + ' on ' + closeout.signoff.at.slice(0, 10)
            : closeout.committed > 0 ? 'Resolve open purchase commitments before signing off.'
            : 'Verified cost for closure: ' + projectMoney(closeout.total)}</p>
          {closeout.canSign && closeout.required && !closeout.signoff && !closeout.committed &&
            <button className="btn-sm btn-primary" disabled={busy} onClick={() => void saveCost({
              action: 'sign-closeout', fingerprint: closeout.fingerprint,
            })}>Sign Off Finance Closeout</button>}
        </div>}
        <dl style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBlock: 12 }}>
          <div><dt>Approved Budget</dt><dd>{project.baseline == null ? 'Pending baseline' : project.currency + ' ' + Number(project.baseline).toLocaleString()}</dd></div>
          <div><dt>Open Commitments</dt><dd>{money(committed)}</dd></div>
          <div><dt>Posted Purchase Costs</dt><dd>{money(actual)}</dd></div>
          <div><dt>Finance-Reconciled Costs</dt><dd>{projectMoney(reconciled)}</dd></div>
          <div><dt>Remaining After Costs and Commitments</dt><dd>{project.baseline == null ? '—' : projectMoney(project.baseline - committed - actual - reconciled)}</dd></div>
        </dl>
        <DataTable title="Linked Finance Purchases" rows={data?.lines || []} columns={[
          { key: 'requestId', label: 'Purchase Reference' }, { key: 'description', label: 'Description' }, { key: 'date', label: 'Date' },
          { key: 'actualInvoiceNo', label: 'Supplier Invoice' },
          { key: 'committed', label: 'Committed (AED)', numeric: true, align: 'right' },
          { key: 'actual', label: 'Posted Cost (AED)', numeric: true, align: 'right' },
        ]} emptyMessage="No Finance purchases are linked to this project." defaultDense exportSection="Projects" />
        <DataTable title="Finance-Reconciled Labor & Other Costs" rows={data?.costs || []} columns={[
          { key: 'reference', label: 'Source Reference' }, { key: 'date', label: 'Date' }, { key: 'category', label: 'Category' },
          { key: 'description', label: 'Description' }, { key: 'amount', label: 'Amount', numeric: true, align: 'right', render: value => projectMoney(Number(value)) },
          { key: 'confirmedBy', label: 'Confirmed By' }, { key: 'status', label: 'Status', value: row => row.voidedAt ? 'Voided' : 'Confirmed' },
          { key: 'voidReason', label: 'Void Reason' },
          ...(canReconcile ? [{ key: 'actions', label: 'Actions', render: (_: unknown, row: ProjectReconciledCost) => !row.voidedAt &&
            <button className="btn-sm btn-outline" disabled={busy} onClick={() => {
              const reason = prompt('Why are you voiding this cost?')?.trim();
              if (reason) void saveCost({ action: 'void-cost', id: row.id, reason });
            }}>Void</button> }] : []),
        ]} toolbarExtra={canReconcile && <button className="btn-sm btn-primary" onClick={() => setShowCost(value => !value)}>+ Reconcile Cost</button>}
          emptyMessage="No labor or other costs have been reconciled." defaultDense exportSection="Projects" />
        {canReconcile && showCost && <form className="card" onSubmit={event => { event.preventDefault(); void saveCost({ ...cost, action: 'confirm-cost' }); }}>
          <p>Use the original payroll allocation or expense reference. This updates the project budget only.</p>
          <div className="form-row">
            <label>Source reference <input className="form-input" required value={cost.reference} onChange={event => setCost({ ...cost, reference: event.target.value })} /></label>
            <label>Category <select className="form-select" value={cost.category} onChange={event => setCost({ ...cost, category: event.target.value })}><option>Labor</option><option>Other</option></select></label>
            <label>Cost date <input className="form-input" type="date" required value={cost.date} onChange={event => setCost({ ...cost, date: event.target.value })} /></label>
            <label>Amount ({project.currency}) <input className="form-input" type="number" required min="0.01" step="0.01" value={cost.amount} onChange={event => setCost({ ...cost, amount: event.target.value })} /></label>
          </div>
          <label>Description <input className="form-input" required value={cost.description} onChange={event => setCost({ ...cost, description: event.target.value })} /></label>
          <div className="form-actions"><button type="button" className="btn-sm" onClick={() => setShowCost(false)}>Cancel</button><button className="btn-sm btn-primary" disabled={busy}>Confirm Cost</button></div>
        </form>}

      </>}
    </section>
  );
}

