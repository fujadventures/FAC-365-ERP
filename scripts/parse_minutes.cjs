const XLSX = require('xlsx');
const fs = require('fs');

const wb = XLSX.readFile('C:/Users/Arshed/Downloads/محاضر الاجتماعات.xlsx');
const ws = wb.Sheets[wb.SheetNames[0]];
const data = XLSX.utils.sheet_to_json(ws, { defval: '', header: 1 });
const rows = data.slice(2);
let out = [];

function parseDate(v) {
  if (!v) return '';
  if (typeof v === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30 + Math.floor(v)));
    return d.toISOString().split('T')[0];
  }
  const s = String(v).trim();
  const m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s;
}

for (const r of rows) {
  const no = r[0];
  const dateRaw = r[1];
  const entity = (r[2] || '').toString().trim();
  const subject = (r[3] || '').toString().trim();
  const link = (r[4] || '').toString().trim();

  if (!no && !subject) continue;
  if (typeof no === 'string') continue;
  if (!subject) continue;

  const dateStr = parseDate(dateRaw);
  const id = 'ADM-MTG-' + Math.random().toString(36).substring(2, 8).toUpperCase();

  const attachments = [];
  if (link) {
    const fname = link.split(/[\\/]/).pop() || 'document.pdf';
    attachments.push({ name: fname, type: 'application/pdf', size: 0, url: link.startsWith('http') ? link : link });
  }

  const rec = {
    id,
    title: subject,
    date: dateStr,
    time: '',
    location: '',
    organizer: entity,
    participants: [],
    agenda: '',
    attachments,
    status: 'Completed',
    minutes: 'الرجاء مراجعة المرفق',
    attendance: [],
    reminderSent: false,
    notes: subject,
  };
  out.push(JSON.stringify(rec, null, 2));
}

const code = `export const INITIAL_MEETING_MINUTES: AdminMeeting[] = [\n${out.join(',\n')}\n];`;
fs.writeFileSync('C:/Users/Arshed/AppData/Local/Temp/opencode/minutes_output.txt', code, 'utf8');
console.log('Total minutes records:', out.length);
