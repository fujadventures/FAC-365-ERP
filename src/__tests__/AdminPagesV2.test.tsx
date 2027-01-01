import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AdminActionItem, AdminDocument, AdminMeeting, AdminRecordClass, AdvancedLetter } from '@/types';

/* Render the pages straight into the document (no shadow root) so the queries can see them. */
vi.mock('@/components/proto-v2/ProtoV2', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import AdminIncomingV2 from '@/components/modules/administration/AdminIncomingV2';
import AdminFacLettersV2 from '@/components/modules/administration/AdminFacLettersV2';
import AdminApprovalsV2 from '@/components/modules/administration/AdminApprovalsV2';
import AdminMeetingsV2 from '@/components/modules/administration/AdminMeetingsV2';
import AdminDocumentsV2 from '@/components/modules/administration/AdminDocumentsV2';
import AdminSearchV2 from '@/components/modules/administration/AdminSearchV2';
import AdminCalendarV2 from '@/components/modules/administration/AdminCalendarV2';
import AdminRecordsV2 from '@/components/modules/administration/AdminRecordsV2';

const user = { name: 'Halima', username: 'halima', role: 'Manager', dept: 'Administration' };
/** Every letter is decided and signed by the General Manager. */
const head = { name: 'Omar', username: 'omar.z', role: 'Manager', dept: 'Management' };
const staff = { name: 'Rashid', username: 'rashid.s', role: 'Employee', dept: 'Administration' };

const letter = (over: Partial<AdvancedLetter>): AdvancedLetter => ({
  id: 'L1', letterNo: 'IN-1', date: '2026-12-10', subject: 'Site permit', type: 'External',
  recipient: 'Administration', description: '', priority: 'Medium', status: 'New', createdBy: 'rashid',
  createdByName: 'Rashid Noor', attachments: [], comments: [], direction: 'Incoming', body: '',
  signatures: [], qrData: '', auditTrail: [], tags: [], cc: [], bcc: [], ...over,
} as AdvancedLetter);

const meeting = (over: Partial<AdminMeeting>): AdminMeeting => ({
  id: 'M1', title: 'Weekly management meeting', date: '2026-12-12', time: '09:00', location: 'Board room',
  organizer: 'Halima', participants: ['A', 'B'], agenda: 'Budget', attachments: [], status: 'Scheduled',
  attendance: [], reminderSent: false, ...over,
} as AdminMeeting);

const doc = (over: Partial<AdminDocument>): AdminDocument => ({
  id: 'D1', name: 'Trade licence 2026', type: 'PDF', category: 'Licences', uploadedBy: 'Halima',
  uploadDate: '2026-12-01', size: 2048, status: 'Pending', description: '', tags: [], ...over,
} as AdminDocument);

function action(setter: ReturnType<typeof vi.fn>, row: unknown, index = 0) {
  const next = setter.mock.calls[index][0];
  return Array.isArray(next) ? next : next([row]);
}

describe('Administration · Incoming Letters (approved layout)', () => {
  it('shows only incoming letters and keeps the ERP status', () => {
    render(<AdminIncomingV2 letters={[
      letter({ id: 'L1', subject: 'Incoming one', letterNo: 'IN-1' }),
      letter({ id: 'L2', subject: 'Outgoing one', letterNo: 'OUT-1', direction: 'Outgoing' }),
    ]} setLetters={vi.fn()} currentUser={user} isManager isAdmin={false} onNew={vi.fn()} onEdit={vi.fn()} />);
    expect(screen.getByText('Incoming one')).toBeTruthy();
    expect(screen.queryByText('Outgoing one')).toBeNull();
    expect(screen.getAllByText('Incoming Letters').length).toBeGreaterThan(0);
  });

  it('a manager accepts a letter and the history is written', () => {
    const setLetters = vi.fn();
    render(<AdminIncomingV2 letters={[letter({ id: 'L1', subject: 'Incoming one' })]} setLetters={setLetters}
      currentUser={user} isManager isAdmin={false} onNew={vi.fn()} onEdit={vi.fn()} />);
    fireEvent.click(screen.getByText('Incoming one'));
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    const next = action(setLetters, letter({ id: 'L1' }));
    expect(next[0].status).toBe('Approved');
    expect(next[0].auditTrail[0].action).toBe('Accepted');
  });

  it('staff cannot accept; Edit asks for the editor', () => {
    const onEdit = vi.fn();
    render(<AdminIncomingV2 letters={[letter({ subject: 'Incoming one' })]} setLetters={vi.fn()}
      currentUser={staff} isManager={false} isAdmin={false} onNew={vi.fn()} onEdit={onEdit} />);
    fireEvent.click(screen.getByText('Incoming one'));
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalledWith('L1');
  });
});

describe('Administration · FAC Official Letters (approved layout)', () => {
  it('shows only letters in the FAC folder', () => {
    render(<AdminFacLettersV2 letters={[
      letter({ id: 'F1', letterNo: 'OFF-1', subject: 'Salary certificate', tags: ['FAC'], status: 'Approved', signatures: [] }),
      letter({ id: 'F2', letterNo: 'OUT-9', subject: 'General letter', tags: ['OUTGOING'] }),
    ]} setLetters={vi.fn()} currentUser={user} isManager isAdmin={false} onNew={vi.fn()} onEdit={vi.fn()} />);
    expect(screen.getByText('Salary certificate')).toBeTruthy();
    expect(screen.queryByText('General letter')).toBeNull();
  });

  it('the General Manager signs an approved FAC letter and a signature is stored', () => {
    const setLetters = vi.fn();
    render(<AdminFacLettersV2 letters={[letter({ id: 'F1', direction: 'Outgoing', subject: 'Salary certificate', tags: ['FAC'], status: 'Approved', signatures: [] })]}
      setLetters={setLetters} currentUser={head} isManager isAdmin={false} onNew={vi.fn()} onEdit={vi.fn()} />);
    fireEvent.click(screen.getByText('Salary certificate'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign' }));
    const next = action(setLetters, letter({ id: 'F1' }));
    expect(next[0].signatures).toHaveLength(1);
    expect(next[0].auditTrail[0].action).toBe('Signed');
  });

  it('staff cannot sign', () => {
    render(<AdminFacLettersV2 letters={[letter({ id: 'F1', direction: 'Outgoing', subject: 'Salary certificate', tags: ['FAC'], status: 'Approved' })]}
      setLetters={vi.fn()} currentUser={staff} isManager={false} isAdmin={false} onNew={vi.fn()} onEdit={vi.fn()} />);
    fireEvent.click(screen.getByText('Salary certificate'));
    expect(screen.queryByRole('button', { name: 'Sign' })).toBeNull();
  });
});

describe('Administration · Pending Approvals (approved layout)', () => {
  const pending = letter({
    id: 'L1', letterNo: 'OUT-1', direction: 'Outgoing', subject: 'Letter for review',
    status: 'Pending Manager Approval', tags: [],
  });

  it('lists a pending letter and a pending document in one page', () => {
    render(<AdminApprovalsV2 letters={[pending]} setLetters={vi.fn()} documents={[doc({ name: 'Trade licence 2026', status: 'Pending' })]}
      setDocuments={vi.fn()} currentUser={user} isManager isAdmin={false} onOpenLetter={vi.fn()} onOpenDocument={vi.fn()} />);
    expect(screen.getByText('Letter for review')).toBeTruthy();
    expect(screen.getAllByText('Trade licence 2026').some(el => el.closest('tr'))).toBe(true);
  });

  it('the General Manager approves a waiting letter and the status is written', () => {
    const setLetters = vi.fn();
    render(<AdminApprovalsV2 letters={[pending]} setLetters={setLetters} documents={[]} setDocuments={vi.fn()}
      currentUser={head} isManager isAdmin={false} onOpenLetter={vi.fn()} onOpenDocument={vi.fn()} />);
    fireEvent.click(screen.getByText('Letter for review'));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    const next = action(setLetters, pending);
    expect(next[0].status).toBe('Approved');
    expect(next[0].auditTrail[0].action).toBe('Approved');
  });

  it('staff see no decision buttons', () => {
    render(<AdminApprovalsV2 letters={[pending]} setLetters={vi.fn()} documents={[]} setDocuments={vi.fn()}
      currentUser={staff} isManager={false} isAdmin={false} onOpenLetter={vi.fn()} onOpenDocument={vi.fn()} />);
    fireEvent.click(screen.getByText('Letter for review'));
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });
});

describe('Administration · Meetings (approved layout)', () => {
  it('shows the real meetings and the open action count', () => {
    const items: AdminActionItem[] = [{
      id: 'A1', meetingId: 'M1', description: 'Send visa list', assignee: 'Rashid',
      dueDate: '2026-01-01', priority: 'High', status: 'Pending',
    }];
    render(<AdminMeetingsV2 meetings={[meeting({ title: 'Weekly management meeting' })]} setMeetings={vi.fn()}
      actionItems={items} setActionItems={vi.fn()} currentUser={user} isManager isAdmin onNew={vi.fn()} onEdit={vi.fn()} onMinutes={vi.fn()} />);
    expect(screen.getByText('Weekly management meeting')).toBeTruthy();
    expect(screen.getByText('1 open · 1 late')).toBeTruthy();
  });

  it('an admin sends the agenda and the status becomes Confirmed', () => {
    const setMeetings = vi.fn();
    render(<AdminMeetingsV2 meetings={[meeting({})]} setMeetings={setMeetings} actionItems={[]} setActionItems={vi.fn()}
      currentUser={user} isManager isAdmin onNew={vi.fn()} onEdit={vi.fn()} onMinutes={vi.fn()} />);
    fireEvent.click(screen.getByText('Weekly management meeting'));
    fireEvent.click(screen.getByRole('button', { name: 'Send agenda' }));
    const next = action(setMeetings, meeting({}));
    expect(next[0].status).toBe('Confirmed');
    expect(next[0].history[0].action).toBe('Agenda sent');
  });

  it('Write minutes asks for the existing minutes editor', () => {
    const onMinutes = vi.fn();
    render(<AdminMeetingsV2 meetings={[meeting({ status: 'Completed' })]} setMeetings={vi.fn()} actionItems={[]} setActionItems={vi.fn()}
      currentUser={user} isManager isAdmin onNew={vi.fn()} onEdit={vi.fn()} onMinutes={onMinutes} />);
    fireEvent.click(screen.getByText('Weekly management meeting'));
    fireEvent.click(screen.getByRole('button', { name: 'Write minutes' }));
    expect(onMinutes).toHaveBeenCalledWith('M1');
  });
});

describe('Administration · Documents (approved layout)', () => {
  it('lists the real documents with their folder and status', () => {
    render(<AdminDocumentsV2 documents={[doc({})]} setDocuments={vi.fn()} currentUser={user} isManager isAdmin onNew={vi.fn()} />);
    expect(screen.getAllByText('Trade licence 2026').some(el => el.closest('tr'))).toBe(true);
    expect(screen.getAllByText('Licences').length).toBeGreaterThan(0);
  });

  it('an admin publishes a document in review', () => {
    const setDocuments = vi.fn();
    render(<AdminDocumentsV2 documents={[doc({})]} setDocuments={setDocuments} currentUser={user} isManager isAdmin onNew={vi.fn()} />);
    fireEvent.click(screen.getAllByText('Trade licence 2026').find(el => el.closest('tr'))!);
    fireEvent.click(screen.getByRole('button', { name: 'Approve and publish' }));
    const next = action(setDocuments, doc({}));
    expect(next[0].status).toBe('Approved');
  });

  it('staff cannot publish', () => {
    render(<AdminDocumentsV2 documents={[doc({})]} setDocuments={vi.fn()} currentUser={staff} isManager={false} isAdmin={false} onNew={vi.fn()} />);
    fireEvent.click(screen.getAllByText('Trade licence 2026').find(el => el.closest('tr'))!);
    expect(screen.queryByRole('button', { name: 'Approve and publish' })).toBeNull();
  });
});

describe('Administration · Search & Reports (approved layout)', () => {
  it('searches letters, meetings and documents in one list', () => {
    render(<AdminSearchV2 letters={[letter({ subject: 'Customs holds kayaks' })]}
      meetings={[meeting({ title: 'Customs clearance' })]} documents={[doc({ name: 'Public liability insurance' })]}
      onOpenLetter={vi.fn()} onOpenMeeting={vi.fn()} onOpenDocument={vi.fn()} onReport={vi.fn()} />);
    expect(screen.getByText('Customs holds kayaks')).toBeTruthy();
    expect(screen.getByText('Customs clearance')).toBeTruthy();
    expect(screen.getByText('Public liability insurance')).toBeTruthy();
  });

  it('Open record asks for the right screen', () => {
    const onOpenLetter = vi.fn();
    render(<AdminSearchV2 letters={[letter({ id: 'L1', letterNo: 'IN-1', subject: 'Customs holds kayaks' })]}
      meetings={[]} documents={[]} onOpenLetter={onOpenLetter} onOpenMeeting={vi.fn()} onOpenDocument={vi.fn()} onReport={vi.fn()} />);
    fireEvent.click(screen.getByText('Customs holds kayaks'));
    const openButtons = screen.getAllByRole('button', { name: 'Open record' });
    fireEvent.click(openButtons[openButtons.length - 1]);
    expect(onOpenLetter).toHaveBeenCalledWith('L1');
  });

  it('a standard report button calls the existing export', () => {
    const onReport = vi.fn();
    render(<AdminSearchV2 letters={[]} meetings={[]} documents={[]}
      onOpenLetter={vi.fn()} onOpenMeeting={vi.fn()} onOpenDocument={vi.fn()} onReport={onReport} />);
    const buttons = screen.getAllByRole('button', { name: 'Excel' });
    fireEvent.click(buttons[1]);
    expect(onReport).toHaveBeenCalled();
  });
});

describe('Administration · Admin Calendar (approved layout)', () => {
  it('shows the month grid with the real meetings', () => {
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-12`;
    render(<AdminCalendarV2 meetings={[meeting({ date: day, title: 'Weekly management meeting' })]}
      letters={[]} onNewMeeting={vi.fn()} onOpenMeeting={vi.fn()} />);
    // Before the 12th the meeting is also listed under "Coming up", so the grid cell is found by its own title.
    expect(screen.getByTitle('Meeting · Weekly management meeting · 09:00')).toBeTruthy();
    expect(screen.getByText('Coming up')).toBeTruthy();
  });

  it('shows a reply due date from a real incoming letter', () => {
    const soon = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    render(<AdminCalendarV2 meetings={[]} letters={[letter({ subject: 'Police safety rules', dueDate: soon })]}
      onNewMeeting={vi.fn()} onOpenMeeting={vi.fn()} />);
    expect(screen.getAllByText(/Reply due · Police safety rules/).length).toBeGreaterThan(0);
  });

  it('Coming up opens a meeting from the list (as in the design; new meetings are made on Meetings)', () => {
    const onOpenMeeting = vi.fn();
    const soon = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    render(<AdminCalendarV2 meetings={[meeting({ date: soon, title: 'Budget review' })]} letters={[]} onNewMeeting={vi.fn()} onOpenMeeting={onOpenMeeting} />);
    expect(screen.getByRole('heading', { name: 'Coming up' })).toBeTruthy();
    fireEvent.click(screen.getAllByText('Budget review').find(el => el.closest('li'))!);
    expect(onOpenMeeting).toHaveBeenCalledWith('M1');
  });
});

describe('Administration · Records & Retention (new page)', () => {
  const cls: AdminRecordClass = {
    id: 'RC-1', code: 'RC-01', name: 'Official letters', examples: 'Outgoing and incoming letters',
    keepFor: '10 years', keepThen: 'Archive', itemsDue: 0, owner: 'Halima', status: 'Active',
  };

  it('an empty file plan says so and offers the form', () => {
    render(<AdminRecordsV2 classes={[]} setClasses={vi.fn()} currentUser={user} isManager isAdmin />);
    expect(screen.getByText('The file plan is empty. Add the first record class.')).toBeTruthy();
  });

  it('a class on legal hold cannot be approved for disposal', () => {
    render(<AdminRecordsV2 classes={[{ ...cls, status: 'On legal hold' }]} setClasses={vi.fn()} currentUser={user} isManager isAdmin />);
    fireEvent.click(screen.getByText('Official letters'));
    expect(screen.queryByRole('button', { name: 'Approve disposal' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Lift legal hold' })).toBeTruthy();
  });

  it('an admin places a legal hold and the history is written', () => {
    const setClasses = vi.fn();
    render(<AdminRecordsV2 classes={[cls]} setClasses={setClasses} currentUser={user} isManager isAdmin />);
    fireEvent.click(screen.getByText('Official letters'));
    /* The toolbar has a disabled "Place legal hold" too; use the drawer's. */
    fireEvent.click(screen.getAllByRole('button', { name: 'Place legal hold' }).find(b => !(b as HTMLButtonElement).disabled)!);
    const next = action(setClasses, cls);
    expect(next[0].status).toBe('On legal hold');
    expect(next[0].history[0].action).toBe('Legal hold placed');
  });
});
