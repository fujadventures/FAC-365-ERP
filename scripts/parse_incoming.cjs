const XLSX = require('xlsx');
const fs = require('fs');

const wb = XLSX.readFile('C:/Users/Arshed/Downloads/وارد 2026.xlsx');
const ws = wb.Sheets[wb.SheetNames[0]];
const data = XLSX.utils.sheet_to_json(ws, { defval: '', header: 1 });
const rows = data.slice(1);
let out = [];

const esc = (s) => {
  if (!s) return '';
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, ' ');
};

let seq = 0;
for (const r of rows) {
  const no = r[0];
  const dateSerial = r[1];
  const subject = (r[2] || '').toString().trim();
  const sender = (r[3] || '').toString().trim();
  const ref = (r[4] || '').toString().trim();
  const link1 = (r[5] || '').toString().trim();
  const link2 = (r[6] || '').toString().trim();

  // Skip header row and empty rows
  if (typeof no === 'string' || (!subject && !sender && !ref)) continue;

  seq++;
  let dateStr = '';
  if (typeof dateSerial === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30 + Math.floor(dateSerial)));
    dateStr = d.toISOString().split('T')[0];
  }

  const id = 'ADM-LTR-' + Math.random().toString(36).substring(2, 8).toUpperCase();

  const attachments = [];
  const refSafe = ref.replace(/[\/\\]/g, '_');
  if (link1) attachments.push({ name: 'Scan_' + (refSafe || seq) + '.pdf', type: 'application/pdf', size: 0, url: link1 });
  if (link2) attachments.push({ name: 'Scan_' + (refSafe || seq) + '_b.pdf', type: 'application/pdf', size: 0, url: link2 });

  out.push(`  { id: '${id}', letterNo: 'IN/${String(no).padStart(3, '0')}/2026', date: '${dateStr}', subject: '${esc(subject)}', type: 'External', recipient: 'Administration', description: '${esc(subject)}', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: ${JSON.stringify(attachments)}, comments: [], sentDate: '${dateStr}', direction: 'Incoming', senderName: '${esc(sender)}', senderDept: '${esc(sender)}', referenceNo: '${esc(ref)}' }`);
}

const code = `export const INITIAL_LETTERS: AdminLetter[] = [\n${out.join(',\n')}\n];`;
fs.writeFileSync('C:/Users/Arshed/AppData/Local/Temp/opencode/letters_output.txt', code);
console.log('Total valid letters:', out.length);
