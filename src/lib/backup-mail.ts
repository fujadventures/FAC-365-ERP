/* Reads the result email of Veeam Backup & Replication, saved as an .eml file. */

export interface BackupMail { from: string; job: string; result: 'Success' | 'Warning' | 'Failed'; date: string; start: string; end: string; notes: string }

interface Part { type: string; charset: string; body: string }
const latin = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

function part(raw: string, depth = 0): Part[] {
  const cut = /\r?\n\r?\n/.exec(raw);
  const head = (cut ? raw.slice(0, cut.index) : raw).replace(/\r?\n[ \t]+/g, ' ');
  const body = cut ? raw.slice(cut.index + cut[0].length) : '';
  const field = (name: string) => new RegExp(`^${name}:[ \\t]*(.*)$`, 'im').exec(head)?.[1].trim() || '';
  const type = field('content-type') || 'text/plain';
  const edge = /boundary="?([^";]+)"?/i.exec(type)?.[1];
  if (/^multipart\//i.test(type) && edge && depth < 6) {
    const pieces = body.split(`--${edge.trim()}`).slice(1);
    const end = pieces.findIndex(piece => piece.startsWith('--'));
    return (end < 0 ? pieces : pieces.slice(0, end)).flatMap(piece => part(piece.replace(/^\r?\n/, ''), depth + 1));
  }
  const how = field('content-transfer-encoding').toLowerCase();
  const bytes = how === 'base64' ? Buffer.from(body, 'base64')
    : Buffer.from(how === 'quoted-printable' ? body.replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))) : body, 'latin1');
  const charset = /charset="?([^";\s]+)"?/i.exec(type)?.[1] || 'utf-8';
  let words: string;
  try { words = new TextDecoder(charset).decode(bytes); } catch { words = bytes.toString('utf8'); }
  return [{ type: type.split(';')[0].trim().toLowerCase(), charset, body: words }];
}

const plain = (html: string) => html.replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, '').replace(/\s*\r?\n\s*/g, ' ').replace(/<\/t[dh]>/gi, '\t').replace(/<\/?(?:tr|p|div|br|table|h\d|li)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&nbsp;|&#160;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#(\d+);/g, (_, n: string) => Number(n) < 0x110000 ? String.fromCodePoint(Number(n)) : '').replace(/&amp;/gi, '&');

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const clock = (value = '') => {
  const [, h, m, half] = /^(\d{1,2}):(\d\d)(?::\d\d)?\s*([ap]m)?$/i.exec(value.trim()) || [];
  if (!h) return '';
  const hour = half ? Number(h) % 12 + (/p/i.test(half) ? 12 : 0) : Number(h);
  return hour < 24 ? `${String(hour).padStart(2, '0')}:${m}` : '';
};

export const sender = (bytes: Uint8Array) => {
  const line = /^from:[ \t]*(.*)$/im.exec(latin(bytes.subarray(0, 65536)).split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' '))?.[1] || '';
  return (/<([^<>]+)>\s*$/.exec(line)?.[1] || line).trim().toLowerCase();
};

/** The result in one email, or null when it is not a Veeam job result. */
export function readBackupMail(bytes: Uint8Array): BackupMail | null {
  const parts = part(latin(bytes));
  const best = parts.find(item => item.type === 'text/html') || parts.find(item => item.type === 'text/plain');
  if (!best) return null;
  const rows = (best.type === 'text/html' ? plain(best.body) : best.body).split(/\r?\n/).map(row => row.split('\t').map(cell => cell.replace(/[\s\u00a0]+/g, ' ').trim()).filter(Boolean)).filter(row => row.length);
  const cells = rows.flat();
  const job = cells.map(cell => /^[\w ]*\bjob:\s*(.+)$/i.exec(cell)?.[1]).find(Boolean)?.replace(/\s*\((?:retry|full|incremental)[^)]*\)\s*$/i, '').trim();
  const at = job ? cells.findIndex(cell => /\bjob:/i.test(cell)) : -1;
  // The state of the whole job stands alone, before the table that repeats the word for each machine.
  const result = cells.slice(at + 1).find(cell => /^(success|warning|failed|error)$/i.test(cell))?.toLowerCase();
  const stamp = cells.map(cell => /^(?:\w+day,?\s+)?([a-z]+)\s+(\d{1,2}),?\s+(\d{4})\s+(\d{1,2}:\d\d(?::\d\d)?\s*(?:[ap]m)?)$/i.exec(cell) || /^(?:\w+day,?\s+)?(\d{1,2})\s+([a-z]+)\s+(\d{4})\s+(\d{1,2}:\d\d(?::\d\d)?\s*(?:[ap]m)?)$/i.exec(cell)).find(Boolean);
  if (!job || !result || !stamp) return null;
  const [name, number] = /^\d/.test(stamp[1]) ? [stamp[2], stamp[1]] : [stamp[1], stamp[2]];
  const month = MONTHS.indexOf(name.toLowerCase()) + 1;
  const date = `${stamp[3]}-${String(month).padStart(2, '0')}-${number.padStart(2, '0')}`;
  if (!month || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return null;
  const after = (label: RegExp) => clock(cells[cells.findIndex(cell => label.test(cell)) + 1]);
  // Rows of the table that are not a success, with what the program says about them.
  const table = rows.findIndex(row => /^name$/i.test(row[0]) && /^status$/i.test(row[1] || ''));
  const bad = table < 0 ? [] : rows.slice(table + 1).filter(row => /^(warning|failed|error)$/i.test(row[1] || '')).map(row => { const why = row.at(-1)!; return `${row[0]}: ${row.length > 3 && !/^[\d.:]+(?: [KMGT]?B)?$/.test(why) ? why : row[1]}`; });
  return { from: sender(bytes), job: job.slice(0, 200), result: result === 'success' ? 'Success' : result === 'warning' ? 'Warning' : 'Failed', date, start: after(/^start time$/i) || clock(stamp[4]), end: after(/^end time$/i), notes: bad.join('; ').slice(0, 1500) };
}
