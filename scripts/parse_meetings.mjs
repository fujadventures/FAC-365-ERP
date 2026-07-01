import XLSX from 'xlsx';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const filePath = path.resolve('C:\\Users\\Arshed\\Downloads\\جدول اعمال المدير.xlsx');

const wb = XLSX.readFile(filePath);
const ws = wb.Sheets[wb.SheetNames[0]];
const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

function serialToDate(s) {
  if (typeof s !== 'number') return '';
  const d = new Date((s - 25569) * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function parseTime(t) {
  if (typeof t === 'number') {
    const totalMin = Math.round(t * 24 * 60);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }
  if (typeof t === 'string' && t.trim()) {
    let s = t.trim().toLowerCase();
    if (s.includes('pm') || s.includes('am')) {
      s = s.replace(/(\d+):(\d+)\s*(am|pm)/gi, (_, h, m, ap) => {
        h = parseInt(h);
        if (ap === 'pm' && h !== 12) h += 12;
        if (ap === 'am' && h === 12) h = 0;
        return String(h).padStart(2, '0') + ':' + m;
      });
      const parts = s.split('-');
      let st = parts[0].trim().replace(/[^0-9:]/g, '');
      return st || '';
    }
    s = s.replace(/\s*-\s*/g, '-');
    const parts = s.split('-');
    if (parts.length >= 2) {
      let st = parts[0].trim();
      if (/^\d+$/.test(st)) st = st + ':00';
      return st;
    }
    return '';
  }
  return '';
}

const out = [];
let monthLabel = '';
for (let i = 2; i < raw.length; i++) {
  const row = raw[i];
  const no = row[0];
  const dateSerial = row[1];
  const day = row[2];
  const timeRaw = row[3];
  const entity = String(row[4] || '').trim();
  const topic = String(row[5] || '').trim();

  if (typeof no === 'string' && no.includes('شهر')) {
    monthLabel = no;
    continue;
  }
  if (!dateSerial && !entity) continue;
  if (no === 'No.') continue;

  const dateStr = serialToDate(dateSerial);
  if (!dateStr) continue;
  const timeStr = parseTime(timeRaw);
  let title = entity;
  if (topic && !entity.includes(topic)) title += ' | ' + topic;
  out.push({ title, date: dateStr, time: timeStr, notes: monthLabel });
}

let ts = 'export const INITIAL_MEETINGS: AdminMeeting[] = [\n';
for (const m of out) {
  const t = m.title.replace(/'/g, "\\'").replace(/\n/g, ' ');
  const n = (m.notes || '').replace(/'/g, "\\'");
  ts += `  { id: "ADM-MTG-${Math.random().toString(36).slice(2, 8).toUpperCase()}", title: '${t}', date: '${m.date}', time: '${m.time}', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: '${n}' },\n`;
}
ts += '];\n';
console.log(ts);
