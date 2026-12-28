import { chainOf, fieldsOf, MANAGER, num, requestOpen, text, type Rec } from '@/lib/org-rules';

/*
 * The rules of the New request form, with plain values in and out: what a
 * service asks, what is still empty, whether the same request is open already
 * and who will say yes. The server and the form share them.
 */

export const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
export const URGENT = 'Urgent';
export const DETAILS_MAX = 2000;

/* ── The questions of a service ────────────────────────────────────────── */

/**
 * First questions for the services people ask for most. A star marks one that
 * must be answered. They count until the department saves its own form fields.
 */
export const STARTERS: Record<string, string> = {
  'Administration|Vehicle Request': 'Trip date*, Start time*, Destination*, Passengers*, Return time, Driver needed',
  'Administration|Meeting Request': 'Meeting date*, Start time*, How many people*, End time, Place',
  'Administration|Maintenance Request': 'Place*, What is broken*, Safe to use now',
  'Administration|Supply Request': 'Items*, Quantity*, Deliver to',
  'Human Resources|Salary Certificate': 'Addressed to*, Letter language*',
  'Human Resources|Employment Letter': 'Addressed to*, Letter language*',
  'IT|Technical Support': 'Device or system*, Can you still work*, Since when',
  'IT|Hardware Request': 'Device*, Quantity*, Who will use it*',
  'IT|Software Request': 'Software name*, Who will use it*, Number of users',
  'IT|System Access Request': 'System*, Who needs access*, Access until',
  'IT|New User Account': 'Full name*, Job title*, Start date*',
  'Marketing|Design Request': 'Where it is used*, Size*, Text to show',
  'Marketing|Printing Request': 'What to print*, Quantity*, Size',
  'Marketing|Photo Shoot Request': 'Shoot date*, Place*, Start time',
};
const YES_NO = ['Yes', 'No'];
/** Questions with their own kind of answer; every other one is a line of text. */
const KINDS: Record<string, { kind: Question['kind']; options?: string[] }> = {
  ...Object.fromEntries(['Trip date', 'Meeting date', 'Shoot date', 'Start date', 'Access until', 'Since when'].map(name => [name, { kind: 'date' as const }])),
  ...Object.fromEntries(['Start time', 'End time', 'Return time'].map(name => [name, { kind: 'time' as const }])),
  ...Object.fromEntries(['Passengers', 'How many people', 'Quantity', 'Number of users'].map(name => [name, { kind: 'number' as const }])),
  ...Object.fromEntries(['Driver needed', 'Safe to use now', 'Can you still work'].map(name => [name, { kind: 'choice' as const, options: YES_NO }])),
  'Letter language': { kind: 'choice', options: ['Arabic', 'English', 'Arabic and English'] },
};
export interface Question { name: string; required: boolean; kind: 'text' | 'date' | 'time' | 'number' | 'choice'; options?: string[] }

/** The form fields in force: the department's own, or the starter ones of a service nobody has changed yet. */
export function fieldsText(service: Rec): string {
  const own = fieldsOf(service);
  const untouched = !!service.seeded && !service.fieldsSet && !service.link && own.every(name => name === 'Details');
  const starter = untouched ? STARTERS[`${text(service.dept)}|${text(service.name)}`] : '';
  return starter ? `${starter}, Details` : own.join(', ');
}
export function questionsOf(service: Rec): Question[] {
  if (service.link) return [];
  const seen = new Set<string>();
  return fieldsOf({ fields: fieldsText(service) }).flatMap((field): Question[] => {
    const name = field.replace(/\s*\*+$/, '').trim();
    if (!name || name === 'Details' || seen.has(name)) return [];
    seen.add(name);
    return [{ name, required: field.endsWith('*'), ...(KINDS[name] || { kind: 'text' }) }];
  });
}
export const missingAnswers = (service: Rec, answers: Rec) => questionsOf(service).filter(q => q.required && !text(answers[q.name])).map(q => q.name);

/* ── Help with the details ─────────────────────────────────────────────── */

const OUTLINES: [RegExp, string[], string[]][] = [
  [/^(Vehicle Request)$/, ['Reason for the trip', 'What you carry', 'Stops on the way', 'Contact number'], ['سبب الرحلة', 'ما ستنقله', 'محطات التوقف', 'رقم التواصل']],
  [/^(Meeting Request|Workshop Booking)$/, ['Subject', 'Who comes', 'What the room needs', 'Contact number'], ['الموضوع', 'الحضور', 'ما تحتاج إليه القاعة', 'رقم التواصل']],
  [/^(Technical Support|Maintenance Request|Asset Maintenance|Issue Report|Trail Maintenance)$/, ['What happens', 'When it started', 'What you tried', 'Where it is'], ['ما الذي يحدث', 'متى بدأ', 'ما الذي جرّبته', 'أين يقع']],
];
const OUTLINE: [string[], string[]] = [['What you need', 'Why', 'Where', 'Contact number'], ['ما تحتاج إليه', 'السبب', 'المكان', 'رقم التواصل']];
/** Headings to write under. It goes into the text itself, so it is written in the language of the page. */
export function outlineFor(service: Rec | undefined, arabic: boolean): string {
  const [, en, ar] = OUTLINES.find(([name]) => name.test(text(service?.name))) || ['', ...OUTLINE];
  return (arabic ? ar : en).map(line => `${line}:\n`).join('');
}

/* ── The same request twice ────────────────────────────────────────────── */

const wordsOf = (value: unknown) => new Set(text(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(Boolean));
/** Nearly the same title: most of the words are in both. */
export function alike(a: unknown, b: unknown): boolean {
  const [one, two] = [wordsOf(a), wordsOf(b)];
  if (!one.size || !two.size) return false;
  const both = [...one].filter(word => two.has(word)).length;
  return both / (one.size + two.size - both) >= 0.7;
}
/** A request of the same person that is still open, for the same service and with nearly the same title. */
export const sameRequest = (mine: Rec[], next: { id?: string; serviceId: unknown; title: unknown }): Rec | undefined =>
  mine.find(r => !!next.serviceId && r.id !== next.id && r.serviceId === next.serviceId && requestOpen(r) && alike(r.title, next.title));

/* ── Who says yes ──────────────────────────────────────────────────────── */

/** Somebody who can take a step; `standIn` decides for them until that day, or they are away without one. */
export interface Approver { name: string; standIn?: string; until?: string }
export interface Approvers { manager: Approver[]; heads: Record<string, Approver[]> }
export interface RouteStep { kind: 'send' | 'manager' | 'head' | 'work' | 'rate'; people: Approver[] }
export function routeOf(service: Rec, who: Approvers): RouteStep[] {
  const heads = who.heads[text(service.dept)] || [];
  const steps = chainOf(service.approval).map((step): RouteStep => step === MANAGER ? { kind: 'manager', people: who.manager } : { kind: 'head', people: heads });
  // A person who said yes as the manager is not asked again as the department head.
  const once = who.manager.length > 0 && who.manager.every(person => heads.some(head => head.name === person.name));
  return [{ kind: 'send', people: [] }, ...steps.filter((step, i) => !(once && i > 0 && step.kind === 'head')), { kind: 'work', people: [] }, { kind: 'rate', people: [] }];
}

/** The services somebody asked for most often, at most four. */
export function topServices<T extends Rec>(services: T[], asked: Rec[]): T[] {
  const count = (service: T) => num(asked.filter(r => r.serviceId === service.id).length);
  return services.filter(count).sort((a, b) => count(b) - count(a)).slice(0, 4);
}
