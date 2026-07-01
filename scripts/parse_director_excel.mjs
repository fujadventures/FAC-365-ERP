import XLSX from 'xlsx';
import { readFileSync, writeFileSync } from 'fs';

const buf = readFileSync("C:\\Users\\Arshed\\Downloads\\جدول اعمال المدير.xlsx");
const wb = XLSX.read(buf, { type: 'buffer', cellDates: false });

const rows = XLSX.utils.sheet_to_json(wb.Sheets['Sheet1'], { header: 1, raw: true, defval: '' });

// Excel serial date to YYYY-MM-DD
function serialToDate(s) {
  if (typeof s !== 'number') return null;
  const d = new Date((s - 25569) * 86400 * 1000);
  return d.toISOString().slice(0,10);
}

// Convert time value (decimal Excel time or string) to HH:MM
function parseTime(v) {
  if (typeof v === 'number') {
    // Excel time as fraction of day
    const totalMinutes = Math.round(v * 24 * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
  }
  if (typeof v === 'string') {
    const t = v.trim();
    // Pattern like "9:00 - 10:00" or "9:00-2:00" -> take start time
    const m = t.match(/(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)?/);
    if (m) {
      let h = parseInt(m[1]);
      const min = m[2];
      const ampm = (m[3] || '').toLowerCase();
      if (ampm === 'pm' && h !== 12) h += 12;
      if (ampm === 'am' && h === 12) h = 0;
      return `${String(h).padStart(2,'0')}:${min}`;
    }
  }
  return '';
}

let meetings = [];
let currentMonth = '';

for (let i = 2; i < rows.length; i++) {
  const row = rows[i];
  const seq = row[0];
  const dateVal = row[1];
  const dayName = row[2];
  const timeVal = row[3];
  const entity = (row[4] || '').trim();
  const subject = (row[5] || '').trim();

  // Check if this is a month header (seq is a string like "شهر يناير 2026")
  if (typeof seq === 'string' && seq.includes('شهر')) {
    currentMonth = seq;
    continue;
  }

  // Skip empty rows or header rows
  if (!dateVal && !entity) continue;
  if (i === 1) continue; // column header row

  const dateStr = serialToDate(dateVal);
  if (!dateStr) continue;

  // Build time
  const time = parseTime(timeVal);

  // Combine entity + subject as title, joined by " | "
  let title = entity;
  if (subject && subject !== entity) {
    title = entity + ' | ' + subject;
  }

  // Clean up any corrupted characters
  title = title.replace(/}ت/g, 'ؤ').replace(/}م/g, 'ء').trim();

  meetings.push({
    id: `ADM-MTG-${Math.random().toString(36).slice(2,8).toUpperCase()}`,
    title,
    date: dateStr,
    time,
    location: '',
    organizer: "Director's Office",
    participants: [],
    agenda: '',
    attachments: [],
    status: 'Scheduled',
    attendance: [],
    reminderSent: false,
    notes: currentMonth || '',
  });
}

// Generate TypeScript file content
let tsContent = `import type { AdminMeeting } from '@/types';\n\n`;
tsContent += `export const INITIAL_MEETINGS: AdminMeeting[] = [\n`;
meetings.forEach(m => {
  const title = m.title.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const notes = m.notes.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  tsContent += `  { id: '${m.id}', title: '${title}', date: '${m.date}', time: '${m.time}', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: '${notes}' },\n`;
});
tsContent += `];\n`;

writeFileSync('scripts/director_meetings_output.ts', tsContent, 'utf8');
console.log(`Generated ${meetings.length} meetings`);
console.log(tsContent);
