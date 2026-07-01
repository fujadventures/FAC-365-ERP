const XLSX = require('xlsx');
const fs = require('fs');

const wb = XLSX.readFile('C:/Users/Arshed/Downloads/صادر 2026.xlsx');
const ws = wb.Sheets[wb.SheetNames[0]];
const data = XLSX.utils.sheet_to_json(ws, { defval: '', header: 1 });
// Row 0 = title, Row 1 = header, data starts at row 2
const rows = data.slice(2);
let out = [];

const esc = (s) => {
  if (!s) return '';
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, ' ');
};

let seq = 0;
for (const r of rows) {
  const no = r[0];
  const dateSerial = r[1];
  const refNo = (r[2] || '').toString().trim();
  const deptConcerned = (r[3] || '').toString().trim();
  const orgUnit = (r[4] || '').toString().trim();
  const recipient = (r[5] || '').toString().trim();
  const subject = (r[6] || '').toString().trim();
  const link = (r[7] || '').toString().trim();

  if (!no && !subject) continue;
  seq++;

  let dateStr = '';
  if (typeof dateSerial === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30 + Math.floor(dateSerial)));
    dateStr = d.toISOString().split('T')[0];
  }

  const id = 'ADM-LTR-' + Math.random().toString(36).substring(2, 8).toUpperCase();

  const attachments = [];
  if (link) attachments.push({ name: 'Scan_' + refNo.replace(/[\/\\]/g, '_') + '.pdf', type: 'application/pdf', size: 0, url: link });

  out.push(`  { id: '${id}', letterNo: 'OUT/${String(no).padStart(3, '0')}/2026', date: '${dateStr}', subject: '${esc(subject)}', type: 'External', recipient: '${esc(recipient)}', description: '${esc(subject)}', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: ${JSON.stringify(attachments)}, comments: [], sentDate: '${dateStr}', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '${esc(refNo)}' }`);
}

const code = `export const INITIAL_LETTERS_OUTGOING: AdminLetter[] = [\n${out.join(',\n')}\n];`;
fs.writeFileSync('C:/Users/Arshed/AppData/Local/Temp/opencode/outgoing_output.txt', code);
console.log('Total outgoing letters:', out.length);
console.log('First 5 refs:', out.slice(0,5).map(x => x.match(/referenceNo: '([^']+)'/)?.[1]).join(', '));
