import { randomUUID } from 'node:crypto';
import type { Database as SqlJsDatabase } from 'sql.js';
import { adminLetterCodec, toAdvancedLetter } from '@/lib/admin-datasets';
import { issueDocumentNumber } from '@/lib/document-number';
import { putRow, type Row } from '@/lib/project-records';
import type { AdminLetter } from '@/types';

const escape = (line: string) => line.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/\n/g, '<br>');

/** Puts a draft outgoing letter in Administration, where it is signed and sent. The caller owns the transaction. */
export function draftLetter(db: SqlJsDatabase, by: { username: string; name: string }, input: { date: string; department: string; subject: string; recipient: string; paragraphs: string[]; referenceNo: string; priority?: AdminLetter['priority'] }): { id: string; letterNo: string } {
  const id = 'LTR-' + randomUUID();
  // The same key the table's own numbering uses, so the letter keeps one number.
  const letterNo = issueDocumentNumber(db, 'LTR-OUT', input.date, `admin_letters:${id}`);
  const letter: AdminLetter = {
    id, letterNo, date: input.date, subject: input.subject, type: 'External', recipient: input.recipient, description: input.paragraphs.join('\n'), priority: input.priority || 'Medium', status: 'Draft',
    createdBy: by.username, createdByName: by.name, attachments: [], comments: [], direction: 'Outgoing', referenceNo: input.referenceNo, senderDept: input.department,
  };
  putRow(db, 'admin_letters', adminLetterCodec.toRow({ ...toAdvancedLetter(letter), body: input.paragraphs.map(line => `<p>${escape(line)}</p>`).join('') }) as Row);
  return { id, letterNo };
}
