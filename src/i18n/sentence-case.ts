import { EN_COMMON } from './en-words';
import { OFFICIAL_EN } from './shell-ar';

/**
 * Sentence case for English headings, buttons, tabs and labels (BV-01 §7.1:
 * "Sentence case in headings, buttons and signage. No all caps, no title case.").
 * Display only. A word is lower-cased only when it is a common English word, so
 * names of people and places keep their capitals; if a capitalised word is not a
 * common word, the whole label is left as written.
 */
const PROTECTED = [
  'Fujairah Adventures Centre', 'Government of Fujairah', 'Microsoft 365', 'UAE PASS',
  'Regulation & Control Department', 'Infrastructure Development Department', 'Support Services Department',
  'Financial & Administrative Resources Unit', 'Inspection Unit', 'Sites Maintenance Unit',
  ...Object.values(OFFICIAL_EN),
].sort((a, b) => b.length - a.length);

/** Names from the records on screen (companies, guides) whose words are common English ("Navy Land Adventures"): they stay as saved. */
let recordNames: string[] = [];
export function keepNames(names: string[]) {
  recordNames = [...new Set([...recordNames, ...names.map(name => name.trim()).filter(name => /\s/.test(name))])].sort((a, b) => b.length - a.length);
}

const WORD = /^[A-Z][a-z]+(?:[-'’][A-Za-z]+)*$/;
/* Team names used as names keep their capital ("Open in Finance"). */
const NAMES = new Set(['Finance', 'Marketing', 'Administration', 'Exploration', 'Strategy', 'Centre', 'Fujairah', 'Emirati', 'Arabic', 'English']);

export function sentenceCase(text: string): string | null {
  if (!/\s[("“‘]?[A-Z][a-z]/.test(text)) return null;          // nothing title-cased after the first word
  let s = text;
  const held: string[] = [];
  for (const p of [...recordNames, ...PROTECTED]) {
    if (s.includes(p)) s = s.split(p).join(`\u0000${held.push(p) - 1}\u0000`);
  }
  // A label that starts with a name ("Dibba Heritage Watchtower") is a proper name: leave it.
  const first = s.replace(/\u0000\d+\u0000/g, ' ').match(/[A-Za-z][A-Za-z'’-]*/);
  if (first && /^[A-Z][a-z]/.test(first[0]) && !NAMES.has(first[0]) && !EN_COMMON.has(first[0].toLowerCase()) && !EN_COMMON.has(first[0].toLowerCase().replace(/[-'’].*$/, ''))) return null;
  // Segment starts keep their capital: start of text, after ": ", ". ", " — ", " · ", "(", "/ ".
  const parts = s.split(/(\s+|\u0000\d+\u0000)/);
  let segStart = true;
  let changed = false;
  for (let i = 0; i < parts.length; i++) {
    const tok = parts[i];
    if (!tok || /^\s+$/.test(tok)) continue;
    if (/^\u0000\d+\u0000$/.test(tok)) { segStart = false; continue; }
    const m = tok.match(/^([("“‘]*)(.*?)([)"”’:,.;!?]*)$/);
    const core = m ? m[2] : tok;
    if (segStart) { segStart = /[:.!?]["”’)]*$/.test(tok) || !/[A-Za-z0-9]/.test(tok); continue; }
    if (NAMES.has(core)) { continue; }
    if (WORD.test(core)) {
      const low = core.toLowerCase();
      const base = low.replace(/[-'’].*$/, '');
      if (!EN_COMMON.has(low) && !EN_COMMON.has(base)) return null;  // a name: leave the label alone
      parts[i] = (m ? m[1] : '') + low + (m ? m[3] : '');
      changed = true;
    }
    if (/[:.!?]["”’)]*$/.test(tok) || tok === '—' || tok === '·' || tok === '/' || tok === '|') segStart = true;
  }
  if (!changed) return null;
  let out = parts.join('');
  out = out.replace(/\u0000(\d+)\u0000/g, (_, n) => held[Number(n)]);
  return out;
}
