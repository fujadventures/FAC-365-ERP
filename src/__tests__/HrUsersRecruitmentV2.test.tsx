import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/proto-v2/ProtoV2', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import HrRecruitmentV2 from '@/components/modules/hr/HrRecruitmentV2';
import HrUsersV2 from '@/components/modules/hr/HrUsersV2';
import { getDb, queryById, upsert } from '@/lib/db';
import type { Candidate, Employee, JobPosting } from '@/types';

const job = { id: 'J1', title: 'Dive Guide', department: 'Marine', type: 'Full-time', openings: 2, status: 'Open', postedDate: '2026-12-01', requiredSkills: ['PADI'], experience: '', salaryRange: '', postedBy: '', description: '' } as JobPosting;
const cand = (id: string, name: string, interviewStatus: Candidate['interviewStatus']) => ({ id, jobId: 'J1', name, email: `${id}@example.test`, phone: '', cvName: '', cvData: '', interviewDate: '', interviewStatus, feedback: '', rating: 0, appliedDate: '2026-12-02' }) as Candidate;
const people = [cand('C1', 'Asha One', 'New'), cand('C2', 'Bilal Two', 'Offer Made'), cand('C3', 'Chen Three', 'Hired')];
const tab = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));

describe('HrRecruitmentV2', () => {
  it('counts the real candidates of a job and the places filled', () => {
    render(<HrRecruitmentV2 rows={[job]} candidates={people} />);
    const row = screen.getByRole('cell', { name: 'Dive Guide' }).closest('tr')!;
    expect(within(row).getByRole('cell', { name: '3' })).toBeInTheDocument();
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    fireEvent.click(row);
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'Dive Guide' })).toBeInTheDocument();
  });

  it('offers hiring only after an offer and closes finished candidates', () => {
    const onHire = vi.fn(), onEditCandidate = vi.fn();
    render(<HrRecruitmentV2 rows={[job]} candidates={people} onNew={() => {}} onEdit={() => {}} onAddCandidate={() => {}} onEditCandidate={onEditCandidate} onHire={onHire} />);
    tab(/Candidates/);
    expect(screen.getAllByRole('button', { name: /^Hire & start onboarding/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Hire & start onboarding: Bilal Two' }));
    expect(onHire).toHaveBeenCalledWith(people[1]);
    expect(screen.queryByRole('button', { name: 'Edit candidate: Chen Three' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit candidate: Asha One' }));
    expect(onEditCandidate).toHaveBeenCalledWith(people[0]);
  });

  it('is read-only outside HR administration', () => {
    render(<HrRecruitmentV2 rows={[job]} candidates={people} />);
    expect(screen.queryByRole('button', { name: /New Job/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
    tab(/Candidates/);
    expect(screen.queryByRole('button', { name: /^(Add|Edit) candidate/i })).toBeNull();
  });
});

describe('HrUsersV2', () => {
  const staff = [{ id: 'E1', name: 'Asha One', email: 'asha@example.test', dept: 'Marine', status: 'Active' }, { id: 'E2', name: 'Bilal Two', email: 'bilal@example.test', dept: 'Marine', status: 'Active' }] as Employee[];
  const accounts = [{ username: 'asha', name: 'Asha One', role: 'Employee', dept: 'Marine', email: 'ASHA@example.test', status: 'Active', lastLogin: null }];
  const page = (more: Partial<React.ComponentProps<typeof HrUsersV2>> = {}) => render(<HrUsersV2 accounts={accounts} canManage employees={staff} onRetry={() => {}} onManage={() => {}} onOpenEmployee={() => {}} {...more} />);

  it('links an account to its employee record and names staff without one', () => {
    page();
    const row = screen.getByRole('cell', { name: /Asha One/ }).closest('tr')!;
    expect(row).toHaveTextContent('E1');
    expect(screen.getByText('Bilal Two')).toBeInTheDocument();
  });

  it('shows departments but no account to someone who does not manage accounts', () => {
    page({ canManage: false });
    expect(screen.getByText(/Only a Super Admin can see who can sign in/)).toBeInTheDocument();
    expect(screen.queryByText('asha')).toBeNull();
    expect(screen.queryByRole('button', { name: /Manage accounts/ })).toBeNull();
    expect(screen.getByRole('cell', { name: 'Marine' })).toBeInTheDocument();
  });

  it('says when the accounts could not be read', () => {
    page({ accounts: null, error: 'The account register could not be read from the server.' });
    expect(screen.getByText('The account register could not be read from the server.')).toBeInTheDocument();
  });
});

it('stores the feedback and rating of a candidate', async () => {
  const db = await getDb();
  upsert(db, 'candidates', { id: 'CAN-T1', name: 'Test', feedback: 'Good', rating: 4 });
  expect(queryById(db, 'candidates', 'CAN-T1')).toMatchObject({ feedback: 'Good', rating: 4 });
});
