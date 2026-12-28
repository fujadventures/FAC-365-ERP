'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { Candidate, JobPosting } from '@/types';
import { addDaysISO, todayISO } from '@/lib/attendance';
import { Bars, dayText, Panel } from '../projects/shared';
import TabTable from './TabTable';

const TONE: Record<string, Tone> = { Open: 'ok', Closed: 'nu', 'On Hold': 'at' };
const STAGES: [Candidate['interviewStatus'], Tone][] = [['New', 'nu'], ['Shortlisted', 'in'], ['Interviewed', 'in'], ['Offer Made', 'at'], ['Hired', 'ok'], ['Rejected', 'cr']];
const STAGE_TONE = Object.fromEntries(STAGES) as Record<string, Tone>;
const stageOf = (c: Candidate) => c.interviewStatus || 'New';
const running = (c: Candidate) => !['Hired', 'Rejected'].includes(stageOf(c));

type CandidateRow = Candidate & { dept: string; job: string };

export default function HrRecruitmentV2({ rows, candidates = [], onNew, onEdit, onAddCandidate, onEditCandidate, onHire }: {
  rows: JobPosting[]; candidates?: Candidate[];
  /** HR administration only; without them the page is read-only. */
  onNew?: () => void; onEdit?: (r: JobPosting) => void; onAddCandidate?: (jobId: string) => void; onEditCandidate?: (c: Candidate) => void; onHire?: (c: Candidate) => void;
}) {
  const data = useMemo(() => rows || [], [rows]);
  const people = useMemo<CandidateRow[]>(() => {
    const jobs = new Map(data.map(j => [j.id, j]));
    return candidates.map(c => ({ ...c, dept: jobs.get(c.jobId)?.department || '', job: jobs.get(c.jobId)?.title || 'Job no longer listed' }))
      .sort((a, b) => String(b.appliedDate || '').localeCompare(String(a.appliedDate || '')));
  }, [candidates, data]);
  const of = (j: JobPosting) => people.filter(c => c.jobId === j.id);
  const hired = (j: JobPosting) => of(j).filter(c => stageOf(c) === 'Hired').length;
  const stage = (s: string) => people.filter(c => stageOf(c) === s).length;
  const today = todayISO(), week = addDaysISO(today, 7);
  const interviews = people.filter(c => running(c) && c.interviewDate >= today && c.interviewDate <= week).length;
  const open = data.filter(j => j.status === 'Open');

  const candidateTab = () => (
    <TabTable title="Candidates" who="Candidate" sub="Everyone who applied, newest first" file="candidates" rows={people} empty="No candidate has been added yet."
      tools={onAddCandidate ? <button type="button" className="btn btn-primary btn-xs" disabled={!data.length} title={data.length ? undefined : 'Add a job first'} onClick={() => onAddCandidate('')}>Add candidate</button> : null}
      columns={[
        { label: 'Job Title', value: c => c.job },
        { label: 'Contact', value: c => [c.email, c.phone].filter(Boolean).join(' · ') || '—' },
        { label: 'Applied Date', value: c => dayText(c.appliedDate) },
        { label: 'Interview Date', value: c => dayText(c.interviewDate) },
        { label: 'Stage', value: stageOf, tone: c => STAGE_TONE[stageOf(c)] ?? 'nu' },
        { label: 'Rating', num: true, value: c => (Number(c.rating) ? `${c.rating} / 5` : '—') },
        { label: 'Feedback', value: c => c.feedback || '—' },
      ]}
      actions={onEditCandidate ? [
        { label: 'Hire & start onboarding', icon: 'check', show: c => !!onHire && stageOf(c) === 'Offer Made', run: c => onHire?.(candidates.find(x => x.id === c.id) ?? c) },
        { label: 'Edit candidate', show: running, run: c => onEditCandidate(candidates.find(x => x.id === c.id) ?? c) },
      ] : undefined} />
  );

  const config: PageConfig<JobPosting> = {
    title: 'Recruitment',
    purpose: 'Job openings, candidates and offers',
    crumb: 'Recruitment',
    home: { label: 'HR', href: '/hr' },
    icon: 'user',
    detailTitle: r => r.title,
    note: onNew ? undefined : 'Recruitment records are open to HR administration only.',
    listTitle: 'Job Openings',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'title', label: 'Job Title', kind: 'ref' },
      { key: 'department', label: 'Department' },
      { key: 'type', label: 'Employment Type' },
      { key: 'openings', label: 'Openings', kind: 'num', value: r => String(Number(r.openings) || 0) },
      { key: 'status', label: 'Status', kind: 'status' },
      { key: 'postedDate', label: 'Posted Date', kind: 'date' },
      { key: 'candidates', label: 'Candidates', kind: 'num', value: r => String(of(r).length) },
      { key: 'experience', label: 'Experience' },
      { key: 'salaryRange', label: 'Salary Range' },
      { key: 'description', label: 'Description', clamp: true },
      { key: 'skills', label: 'Required Skills', value: r => (Array.isArray(r.requiredSkills) && r.requiredSkills.length ? r.requiredSkills.join(', ') : '—') },
    ],
    filters: [
      { key: 'dept', label: 'Department', value: r => r.department || '' },
      { key: 'type', label: 'Employment Type', value: r => r.type || '' },
    ],
    statusTone: TONE,
    kpis: () => [
      { label: 'Open jobs', value: String(open.length), note: 'Currently hiring', tone: 'ok', icon: 'user', tab: 'Open' },
      { label: 'Openings', value: String(open.reduce((s, r) => s + (Number(r.openings) || 0), 0)), note: 'Places in open jobs', tone: 'in', icon: 'grid' },
      { label: 'Candidates', value: String(people.filter(running).length), note: `In progress, ${people.length} in total`, tone: 'in', icon: 'users', tab: 'Candidates' },
      { label: 'Interviews', value: String(interviews), note: 'Next 7 days', tone: 'at', icon: 'cal' },
      { label: 'Offers made', value: String(stage('Offer Made')), note: 'Waiting for the answer', tone: 'at', icon: 'mail' },
      { label: 'Hired', value: String(stage('Hired')), note: 'All jobs', tone: 'ok', icon: 'check' },
    ],
    tabs: [
      { label: 'Open', match: r => r.status === 'Open' },
      { label: 'Closed', match: r => r.status === 'Closed' },
      { label: 'On Hold', match: r => r.status === 'On Hold' },
      { label: 'Candidates', render: candidateTab },
    ],
    panels: () => [
      <Panel key="fill" title="Open places filled" sub="Hired out of the places in each open job" icon="chart" empty={!open.length && 'No job is open.'}>
        <Bars items={open.map(j => ({ key: j.id, label: j.title, share: hired(j) / (Number(j.openings) || 1), text: `${hired(j)} of ${Number(j.openings) || 0}` }))} />
      </Panel>,
      <Panel key="cands" title="Candidates" sub="By stage" icon="users" empty={!people.length && 'No candidate has been added yet.'}>
        <Bars items={STAGES.map(([s, tone]) => ({ label: s, share: stage(s) / (people.length || 1), text: String(stage(s)), tone }))} />
      </Panel>,
    ],
    actions: onAddCandidate ? [{ label: 'Add candidate', tone: 'primary', show: r => r.status === 'Open', run: r => onAddCandidate(r.id) }] : [],
    more: r => of(r).map(c => [c.name, stageOf(c)]),
    onEdit: onEdit ? r => onEdit(r) : undefined,
    onCreate: onNew,
    createLabel: 'New Job',
    extraButtons: [{ label: 'Offer letter templates', icon: 'mail', disabledReason: 'No offer letter template is stored in the ERP yet.' }],
    idOf: r => String(r.id),
    statusOf: r => String(r.status || 'Open'),
    searchText: r => [r.title, r.department, r.type, r.status].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Recruitment"><PageV2 config={config} rows={data} /></ProtoV2>;
}
