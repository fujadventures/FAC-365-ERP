import { describe, it, expect } from 'vitest';
import {
  allowedMomActions, buildMomText, canReviewMom, emptyMom, ensureMom,
  isActionOverdue, momMeetingStatus, nextMomRefNo, outstandingActions,
  transitionMom,
} from '@/lib/mom';
import type { AdminActionItem, AdminMeeting, MeetingMinutes } from '@/types';

/* ── fixtures ── */

const mkMeeting = (over: Partial<AdminMeeting> = {}): AdminMeeting => ({
  id: 'M-001',
  title: 'Weekly Operations Meeting',
  date: '2026-02-10',
  time: '10:00',
  location: 'Main Hall',
  organizer: 'A. Saleh',
  participants: ['A. Saleh', 'M. Faraj', 'K. Omran'],
  agenda: '1. Budget review\n2. Staff schedule',
  attachments: [],
  status: 'Minutes Pending',
  attendance: [
    { name: 'A. Saleh', status: 'Present' },
    { name: 'M. Faraj', status: 'Present' },
    { name: 'K. Omran', status: 'Apologies' },
  ],
  reminderSent: false,
  ...over,
});

const draftMom = (over: Partial<MeetingMinutes> = {}): MeetingMinutes => ({
  ...emptyMom(),
  status: 'Draft',
  summary: 'Met and discussed quarterly operations.',
  history: [],
  ...over,
});

const mkAction = (over: Partial<AdminActionItem> = {}): AdminActionItem => ({
  id: 'AI-001',
  meetingId: 'M-001',
  description: 'Circulate revised roster',
  assignee: 'M. Faraj',
  dueDate: '2026-02-28',
  priority: 'Medium',
  status: 'Pending',
  ...over,
});

/* ── reference numbers ── */

describe('nextMomRefNo', () => {
  it('starts the sequence at 001 for a fresh year', () => {
    expect(nextMomRefNo([], new Date('2026-02-01'))).toBe('MOM-2026-001');
  });

  it('continues the sequence from the highest existing ref of the same year', () => {
    const meetings = [
      mkMeeting({ refNo: 'MOM-2026-004' }),
      mkMeeting({ id: 'M-002', refNo: 'MOM-2026-011' }),
      mkMeeting({ id: 'M-003', refNo: 'MOM-2025-099' }),
    ];
    expect(nextMomRefNo(meetings, new Date('2026-02-01'))).toBe('MOM-2026-012');
  });

  it('rolls to the next year when the ref date is in a new year', () => {
    const meetings = [mkMeeting({ refNo: 'MOM-2025-007' })];
    expect(nextMomRefNo(meetings, new Date('2026-01-05'))).toBe('MOM-2026-001');
  });

  it('ignores malformed ref numbers', () => {
    const meetings = [mkMeeting({ refNo: 'NOT-A-REF' }), mkMeeting({ id: 'M-2' })];
    expect(nextMomRefNo(meetings, new Date('2026-03-03'))).toBe('MOM-2026-001');
  });
});

/* ── defaults ── */

describe('ensureMom', () => {
  it('creates an empty minutes document when absent', () => {
    const mom = ensureMom(mkMeeting());
    expect(mom.status).toBe('None');
    expect(mom.decisions).toEqual([]);
    expect(mom.history).toEqual([]);
  });

  it('keeps existing content and normalises history', () => {
    const mom = ensureMom(mkMeeting({ mom: { ...draftMom(), history: undefined as never } }));
    expect(mom.status).toBe('Draft');
    expect(mom.summary).toContain('quarterly');
    expect(mom.history).toEqual([]);
  });
});

/* ── reviewer permission ── */

describe('canReviewMom', () => {
  it('allows the chairperson even without a manager role', () => {
    expect(canReviewMom('Staff', 'A. Saleh', 'a. saleh ')).toBe(true);
  });

  it('allows managers by role regardless of chairperson', () => {
    expect(canReviewMom('Manager', 'Someone Else', 'M. Faraj')).toBe(true);
    expect(canReviewMom('Super Admin', undefined, '')).toBe(true);
  });

  it('denies when neither the role nor the chairperson name matches', () => {
    expect(canReviewMom('Staff', 'A. Saleh', 'M. Faraj')).toBe(false);
    expect(canReviewMom(undefined, 'A. Saleh', 'M. Faraj')).toBe(false);
  });
});

/* ── allowed actions per state/role ── */

describe('allowedMomActions', () => {
  it('lets the recorder save and submit a non-empty draft', () => {
    const acts = allowedMomActions(draftMom(), { role: 'Staff', userName: 'A. Saleh', chairperson: 'A. Saleh' });
    expect(acts).toContain('save-draft');
    expect(acts).toContain('submit');
    expect(acts).not.toContain('approve');
  });

  it('blocks submit for an empty minutes body', () => {
    const acts = allowedMomActions({ ...draftMom(), summary: '' }, { role: 'Manager', userName: 'Mgr' });
    expect(acts).not.toContain('submit');
  });

  it('offers approve/return only to reviewers on submitted minutes', () => {
    const submitted = draftMom({ status: 'Submitted for Approval' });
    expect(allowedMomActions(submitted, { role: 'Manager', userName: 'Mgr' })).toEqual(['approve', 'return']);
    expect(allowedMomActions(submitted, { role: 'Staff', userName: 'Recorder' })).toEqual([]);
  });

  it('offers finalize/return on approved minutes for reviewers', () => {
    const approved = draftMom({ status: 'Approved' });
    expect(allowedMomActions(approved, { role: 'Manager', userName: 'Mgr' })).toEqual(['finalize', 'return']);
    expect(allowedMomActions(approved, { role: 'Staff', userName: 'R' })).toEqual([]);
  });

  it('locks finalized minutes except for a controlled revision by Super Admin', () => {
    const finalized = draftMom({ status: 'Finalized' });
    expect(allowedMomActions(finalized, { role: 'Manager', userName: 'Mgr' })).toEqual([]);
    expect(allowedMomActions(finalized, { role: 'Super Admin', userName: 'SA' })).toEqual(['revise']);
  });
});

/* ── transitions ── */

describe('transitionMom', () => {
  it('draft → submitted records submitter and timestamp', () => {
    const next = transitionMom(draftMom(), 'submit', 'A. Saleh', 'first submission');
    expect(next.status).toBe('Submitted for Approval');
    expect(next.submittedBy).toBe('A. Saleh');
    expect(next.history.at(-1)?.action).toBe('Submitted for Approval');
    expect(next.history.at(-1)?.comment).toBe('first submission');
  });

  it('submitted → approved records reviewer and state', () => {
    const next = transitionMom(draftMom({ status: 'Submitted for Approval' }), 'approve', 'Chair');
    expect(next.status).toBe('Approved');
    expect(next.reviewedBy).toBe('Chair');
    expect(next.reviewedAt).toBeTruthy();
  });

  it('approve from draft throws', () => {
    expect(() => transitionMom(draftMom(), 'approve', 'Chair')).toThrow();
  });

  it('return requires a comment', () => {
    const submitted = draftMom({ status: 'Submitted for Approval' });
    expect(() => transitionMom(submitted, 'return', 'Chair')).toThrow(/comment/i);
    const next = transitionMom(submitted, 'return', 'Chair', 'Add attendance list');
    expect(next.status).toBe('Returned for Correction');
    expect(next.reviewComment).toBe('Add attendance list');
  });

  it('returned minutes can be re-submitted (lock-safe revision loop)', () => {
    const returned = draftMom({ status: 'Returned for Correction' });
    const next = transitionMom(returned, 'submit', 'A. Saleh');
    expect(next.status).toBe('Submitted for Approval');
  });

  it('finalize only from approved, then the document is locked', () => {
    const approved = draftMom({ status: 'Approved' });
    const next = transitionMom(approved, 'finalize', 'Manager');
    expect(next.status).toBe('Finalized');
    expect(() => transitionMom(next, 'submit', 'x')).toThrow();
    expect(() => transitionMom(next, 'approve', 'x')).toThrow();
    // controlled revision resets to Returned for Correction
    const revised = transitionMom(next, 'revise', 'Super Admin');
    expect(revised.status).toBe('Returned for Correction');
    expect(revised.history.at(-1)?.action).toBe('Revision Opened');
  });

  it('appends history without mutating the input document', () => {
    const before = draftMom();
    const snapshot = JSON.stringify(before);
    transitionMom(before, 'submit', 'A. Saleh');
    expect(JSON.stringify(before)).toBe(snapshot);
  });
});

/* ── status mapping to the legacy meeting flow ── */

describe('momMeetingStatus', () => {
  it('maps each MoM state to the legacy calendar status', () => {
    expect(momMeetingStatus('Draft', 'Confirmed')).toBe('Minutes Pending');
    expect(momMeetingStatus('Returned for Correction', 'Submitted')).toBe('Minutes Pending');
    expect(momMeetingStatus('Submitted for Approval', 'Minutes Pending')).toBe('Submitted');
    expect(momMeetingStatus('Approved', 'Submitted')).toBe('Closed');
    expect(momMeetingStatus('Finalized', 'Submitted')).toBe('Closed');
    expect(momMeetingStatus('None', 'Scheduled')).toBe('Scheduled');
  });
});

/* ── action items: overdue + outstanding ── */

describe('isActionOverdue / outstandingActions', () => {
  const ref = new Date('2026-03-05');

  it('flags open items past their due date, ignoring closed ones', () => {
    expect(isActionOverdue(mkAction({ dueDate: '2026-03-01' }), ref)).toBe(true);
    expect(isActionOverdue(mkAction({ dueDate: '2026-03-01', status: 'Completed' }), ref)).toBe(false);
    expect(isActionOverdue(mkAction({ dueDate: '2026-03-01', status: 'Cancelled' }), ref)).toBe(false);
    expect(isActionOverdue(mkAction({ dueDate: '2026-03-10' }), ref)).toBe(false);
    expect(isActionOverdue(mkAction({ dueDate: '' }), ref)).toBe(false);
  });

  it('lists outstanding actions with the most urgent (overdue) first', () => {
    const items = [
      mkAction({ id: 'AI-1', dueDate: '2026-03-20' }),
      mkAction({ id: 'AI-2', dueDate: '2026-03-01' }),
      mkAction({ id: 'AI-3', dueDate: '2026-03-10', status: 'Completed' }),
      mkAction({ id: 'AI-4', dueDate: '2026-03-12' }),
    ];
    const out = outstandingActions(items, ref);
    // overdue first, then by earliest due date
    expect(out.map(a => a.id)).toEqual(['AI-2', 'AI-4', 'AI-1']);
  });
});

/* ── auto-generated text ── */

describe('buildMomText', () => {
  it('renders attendance, agenda and all required sections', () => {
    const text = buildMomText(mkMeeting(), 'A. Saleh');
    expect(text).toContain('Title: Weekly Operations Meeting');
    expect(text).toContain('ATTENDANCE');
    expect(text).toContain('Present (2/3)');
    expect(text).toContain('Apologies: K. Omran');
    expect(text).toContain('1. Budget review');
    expect(text).toContain('2. Staff schedule');
    expect(text).toContain('KEY POINTS & OBSERVATIONS');
    expect(text).toContain('DECISIONS');
    expect(text).toContain('ACTION ITEMS');
    expect(text).toContain('PENDING MATTERS / NEXT MEETING');
    expect(text).toContain('Recorded by: A. Saleh');
  });

  it('falls back to the plain agenda text when no structured items exist', () => {
    const text = buildMomText(mkMeeting(), '');
    expect(text).toContain('AGENDA & DISCUSSION');
    expect(text).toContain('Budget review');
  });

  it('lists external participants when present', () => {
    const text = buildMomText(mkMeeting({ externalParticipants: ['Gulf Consult WLL'] }), '');
    expect(text).toContain('External participants: Gulf Consult WLL');
  });
});
