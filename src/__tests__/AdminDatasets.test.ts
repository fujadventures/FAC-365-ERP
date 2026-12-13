import { describe, expect, it } from 'vitest';
import {
  ADMIN_TABLES,
  adminDocumentCodec,
  adminLetterCodec,
  adminMeetingCodec,
} from '@/lib/admin-datasets';
import type { AdminDocument, AdminMeeting, AdvancedLetter } from '@/types';

/*
 * Phase 1 — Administration data lives on the server.
 *
 * These pin the codec contract the `/api/data` bridge relies on: the headline
 * columns stay readable by the registers, the whole record round-trips through
 * the `data` column (including Urgent priority and the rich letter fields), and
 * a letter written by the Finance route (columns only, no `data`) still reads
 * back as a usable record instead of vanishing.
 */

const letter: AdvancedLetter = {
  id: 'L1',
  letterNo: 'OUT/1/2026',
  date: '2026-01-02',
  subject: 'Hello',
  type: 'External',
  recipient: 'Recipient',
  description: 'A description',
  priority: 'Urgent',
  status: 'Pending Manager Approval',
  createdBy: 'u1',
  createdByName: 'User One',
  attachments: [{ name: 'a.pdf', type: 'application/pdf', size: 12 }],
  comments: [{ id: 'c1', user: 'u1', userName: 'User One', text: 'note', date: '2026-01-02' }],
  direction: 'Outgoing',
  body: '<p>Body</p>',
  signatures: [],
  qrData: '',
  auditTrail: [],
  tags: ['FAC', 'OUTGOING'],
  cc: [],
  bcc: [],
};

describe('Administration server datasets', () => {
  it('uses the shared server tables', () => {
    expect(ADMIN_TABLES.LETTERS).toBe('admin_letters');
    expect(ADMIN_TABLES.MEETINGS).toBe('admin_meetings');
    expect(ADMIN_TABLES.DOCUMENTS).toBe('admin_documents');
  });

  it('round-trips a letter, keeping status, Urgent priority and rich fields', () => {
    const row = adminLetterCodec.toRow(letter);
    expect(row).toMatchObject({
      id: 'L1',
      letterNo: 'OUT/1/2026',
      subject: 'Hello',
      status: 'Pending Manager Approval',
      date: '2026-01-02',
      createdBy: 'u1',
    });
    expect(row.data).toBe(JSON.stringify(letter));

    const back = adminLetterCodec.fromRow(row as Record<string, unknown>);
    expect(back.body).toBe('<p>Body</p>');
    expect(back.priority).toBe('Urgent');
    expect(back.status).toBe('Pending Manager Approval');
    expect(back.comments).toHaveLength(1);
    expect(back.attachments[0]?.name).toBe('a.pdf');
    expect(back.tags).toContain('FAC');
  });

  it('reconstructs a Finance-issued letter that has columns but no data blob', () => {
    const back = adminLetterCodec.fromRow({
      id: 'L2',
      letterNo: 'FAC-LTR-OUT-2026-00001',
      subject: 'Fees',
      recipient: 'Bank',
      body: 'Dear Bank',
      status: 'Draft',
      date: '2026-02-01',
      createdBy: 'fin',
      refNo: 'req-1',
      notes: 'req-1',
      attachments: '[]',
      comments: '[]',
    });
    expect(back.status).toBe('Draft');
    expect(back.body).toBe('Dear Bank');
    expect(back.referenceNo).toBe('req-1');
    expect(back.direction).toBe('Outgoing');
    expect(back.priority).toBe('Medium');
    expect(back.attachments).toEqual([]);
  });

  it('round-trips a meeting, keeping participants and the full record', () => {
    const meeting: AdminMeeting = {
      id: 'M1',
      title: 'Standup',
      date: '2026-01-01',
      time: '09:00',
      location: 'Room 1',
      organizer: 'Boss',
      participants: ['A', 'B'],
      agenda: 'Agenda',
      attachments: [],
      status: 'Completed',
      attendance: [{ name: 'A', status: 'Present' }],
      reminderSent: true,
      minutes: 'Minutes text',
    };
    const row = adminMeetingCodec.toRow(meeting);
    expect(row).toMatchObject({ id: 'M1', title: 'Standup', attendees: JSON.stringify(['A', 'B']) });
    const back = adminMeetingCodec.fromRow(row as Record<string, unknown>);
    expect(back.participants).toEqual(['A', 'B']);
    expect(back.status).toBe('Completed');
    expect(back.attendance).toEqual([{ name: 'A', status: 'Present' }]);
    expect(back.reminderSent).toBe(true);
  });

  it('round-trips a document, keeping tags and size', () => {
    const doc: AdminDocument = {
      id: 'D1',
      name: 'Policy',
      type: 'PDF',
      category: 'HR',
      uploadedBy: 'u1',
      uploadDate: '2026-01-01',
      size: 100,
      status: 'Approved',
      description: 'A policy',
      tags: ['hr', 'policy'],
    };
    const row = adminDocumentCodec.toRow(doc);
    expect(row).toMatchObject({ id: 'D1', title: 'Policy', dept: 'HR', createdBy: 'u1', date: '2026-01-01' });
    const back = adminDocumentCodec.fromRow(row as Record<string, unknown>);
    expect(back.name).toBe('Policy');
    expect(back.category).toBe('HR');
    expect(back.size).toBe(100);
    expect(back.tags).toEqual(['hr', 'policy']);
  });
});
