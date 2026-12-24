/*
 * The Marketing rules the server enforces and the screens show: stage names,
 * budget lines and the money on them, lead score, audience rules and consent,
 * review feeling and topics. Pure functions, used by both sides.
 */

export type Rec = Record<string, unknown>;

export const GOALS = ['Bookings', 'Event sign-ups', 'Leads', 'Awareness'];
export const CAMPAIGN_CHANNELS = ['Instagram', 'TikTok', 'Google', 'Email', 'Radio', 'Outdoor'];
export const BUDGET_LINES = ['Digital ads', 'Radio and outdoor', 'Influencers', 'Production', 'Print'];
export const POST_CHANNELS = ['Instagram', 'TikTok', 'X', 'Facebook', 'LinkedIn', 'YouTube', 'Email', 'Website'];
export const POST_RIGHTS = ['Own', 'Licensed', 'Guest permission saved'];
export const MESSAGE_SOURCES = ['Google review', 'TripAdvisor', 'Instagram', 'Facebook', 'TikTok', 'Email', 'Phone'];
export const FEELINGS = ['Positive', 'Mixed', 'Negative', 'Question'];
export const AUDIENCE_SOURCES = ['Bookings', 'Leads', 'Partners', 'Website form', 'Survey', 'Imported file'];
/** Sources whose contacts are typed or pasted in; the others come from saved records. */
export const PASTED_SOURCES = ['Website form', 'Survey', 'Imported file'];
export const TOPICS = ['Offers', 'Events', 'Newsletter', 'Business contact'];
export const LANGUAGES = ['EN', 'AR', 'EN + AR'];
export const REFRESHES = ['Every night', 'When data changes', 'Never'];
export const LEAD_TYPES = ['School', 'Corporate', 'Club', 'Hotel partner', 'Government'];
export const LEAD_ACTIVITIES = ['Call', 'Email', 'Visit', 'Opened our email', 'Visited the pricing page'];
export const REQUEST_TYPES = ['Design', 'Photography', 'Video', 'Press release', 'Social post', 'Printing'];
export const MEDIA_TYPES = ['Photo', 'Video', 'Brand', 'Brochure'];
export const MEDIA_RIGHTS = ['Own', 'Licensed', 'Guest permission saved', 'Model release on file'];
export const PARTNER_KINDS = ['Agency', 'Influencer', 'Media', 'Printer', 'Production'];
export const REPORT_SOURCES = ['Campaign results', 'Channel performance', 'Spend vs budget', 'Reviews and feeling', 'Visitor survey', 'Marketing audit trail'];
export const SCHEDULES = ['On demand', 'Weekly', 'Monthly', 'Quarterly'];
/** Figures typed in once a month, because no review or social site is connected. */
export const FIGURES = ['Google rating', 'TripAdvisor rating', 'Followers · Instagram', 'Followers · TikTok', 'Followers · X', 'Followers · Facebook', 'Followers · LinkedIn', 'Followers · YouTube'];
/** Departments a guest message can be handed to, as the Requests module names them. */
export const TEAMS: Record<string, string> = { Destinations: 'destination', IT: 'it', Administration: 'administration', Assets: 'assets', Training: 'training', Events: 'marketing', Services: 'services' };

export const SETTINGS = {
  primaryColour: '#005172', hashtags: '', campaignApprover: 'Marketing manager', financeAbove: 50000, postsNeedApproval: true,
  scorePeople: 30, scoreValue: 10000,
};
export type MarketingSettings = typeof SETTINGS;

export const num = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
const text = (value: unknown) => String(value ?? '').trim();
const day = (value: unknown) => text(value).slice(0, 10);
const same = (a: unknown, b: unknown) => text(a).toLowerCase() === text(b).toLowerCase();
export const daysTo = (from: string, to: string) => Math.round((Date.parse(day(to)) - Date.parse(day(from))) / 86400000);

/* ── Stage names: the database keeps the words other dashboards count ──── */

/** The design's word for a campaign's stored status. An approved campaign is live from its start date. */
export function campaignStage(row: Rec, today: string): string {
  const status = text(row.status);
  if (status === 'Pending Approval') return 'In approval';
  if (status === 'Active' || (status === 'Approved' && !!day(row.startDate) && day(row.startDate) <= today)) return 'Live';
  return status || 'Draft';
}
export function postStage(row: Rec): string {
  const status = text(row.status);
  return ({ Draft: 'Drafting', 'Pending Approval': 'Needs approval', Approved: 'Scheduled', Rejected: 'Drafting' } as Record<string, string>)[status] || status || 'Idea';
}
export function leadStage(row: Rec): string {
  const status = text(row.status);
  return ({ Qualified: 'Contacted', Nurturing: 'Contacted', Proposal: 'Quote sent', Negotiation: 'Quote sent', 'Closed Won': 'Won', 'Closed Lost': 'Lost' } as Record<string, string>)[status] || status || 'New';
}
export function mediaStage(row: Rec, today: string): string {
  if (num(row.archived)) return 'Archived';
  const status = text(row.status) || 'Approved';
  if (status !== 'Approved') return status;
  const end = day(row.expiry);
  if (!end) return 'Approved';
  return end < today ? 'Expired' : daysTo(today, end) <= 60 ? 'Rights expiring' : 'Approved';
}
export function partnerStage(row: Rec, today: string): string {
  const status = text(row.status) || 'Under review';
  const end = day(row.contractExpiry);
  return status === 'Approved' && end && daysTo(today, end) <= 30 ? 'Contract ending' : status;
}

/* ── Money: reserved → committed → spent ─────────────────────────────── */

/** Where an expense stands, read from the Finance purchase it became after the manager's yes. */
export function expenseStage(expense: Rec, purchase?: Rec | null, invoicePaid = false): string {
  const status = text(expense.status) || 'Draft';
  if (!expense.purchaseId) return status;
  if (invoicePaid) return 'Paid';
  const at = text(purchase?.status);
  if (at === 'Ordered' || at === 'Received') return 'LPO issued';
  return at === 'Rejected' ? 'Rejected' : 'With Finance';
}
export const moneyStage = (stage: string) =>
  stage === 'Paid' ? 'Spent' : stage === 'LPO issued' ? 'Committed' : ['Approved', 'With Finance'].includes(stage) ? 'Reserved' : 'Not reserved yet';

export interface LineMoney { line: string; approved: number; reserved: number; committed: number; spent: number; free: number }

const HOLDS = ['Approved', 'Live', 'Paused'];
/** What an approved campaign still keeps aside: its budget less what its own expenses already took on the same line. */
export function campaignReserve(campaign: Rec, expenses: Rec[], today: string): number {
  if (!HOLDS.includes(campaignStage(campaign, today))) return 0;
  const used = expenses.filter(e => e.campaignId === campaign.id && e.line === campaign.line && moneyStage(text(e.stage)) !== 'Not reserved yet')
    .reduce((sum, e) => sum + num(e.paidAmount ?? e.amount), 0);
  return Math.max(0, num(campaign.approvedBudget) - used);
}

/** `budgets`: approved amounts per line. `expenses` carry their `stage` and `line`. */
export function lineMoney(budgets: Rec[], campaigns: Rec[], expenses: Rec[], year: string, today: string): LineMoney[] {
  return BUDGET_LINES.map(line => {
    const mine = expenses.filter(e => e.line === line && day(e.date).startsWith(year));
    const total = (stage: string) => mine.filter(e => moneyStage(text(e.stage)) === stage).reduce((sum, e) => sum + num(e.paidAmount ?? e.amount), 0);
    const approved = budgets.filter(b => b.category === line && text(b.year) === year && b.status === 'Approved').reduce((sum, b) => sum + num(b.approved), 0);
    const reserved = total('Reserved') + campaigns.filter(c => c.line === line).reduce((sum, c) => sum + campaignReserve(c, expenses, today), 0);
    const committed = total('Committed');
    const spent = total('Spent');
    return { line, approved, reserved, committed, spent, free: Math.round((approved - reserved - committed - spent) * 100) / 100 };
  });
}

/* ── Lead score ───────────────────────────────────────────────────────── */

export function leadScore(lead: Rec, settings: MarketingSettings): { score: number; band: 'Hot' | 'Warm' | 'Cold'; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  const add = (points: number, reason: string) => { score += points; reasons.push(reason); };
  if (['School', 'Corporate', 'Hotel partner'].includes(text(lead.type))) add(25, `${text(lead.type)} group fits the ideal profile`);
  if (num(lead.people) >= settings.scorePeople) add(20, `${num(lead.people)} people`);
  if (num(lead.estimatedValue) >= settings.scoreValue) add(15, 'High value');
  if (text(lead.email) && text(lead.phone)) add(5, 'Email and phone known');
  const activity = Array.isArray(lead.activity) ? lead.activity as Rec[] : [];
  const opened = activity.filter(a => a.kind === 'Opened our email').length;
  if (opened) add(Math.min(15, opened * 5), `Opened ${opened} email${opened === 1 ? '' : 's'}`);
  if (activity.some(a => a.kind === 'Visited the pricing page')) add(15, 'Visited the pricing page');
  if (activity.some(a => ['Call', 'Email', 'Visit'].includes(text(a.kind)))) add(5, 'Spoke with us');
  if (['Quote sent', 'Won'].includes(leadStage(lead))) add(15, 'Asked for a quote');
  score = Math.min(100, score);
  return { score, band: score >= 80 ? 'Hot' : score >= 60 ? 'Warm' : 'Cold', reasons };
}

/* ── Contacts, consent and audiences ─────────────────────────────────── */

export interface Contact {
  email: string; name: string; phone: string; language: string; sources: string[]; type: string; status: string; interest: string; addedAt: string;
  topics: string[]; proof: boolean; unsubscribedAt: string;
}
export const emailOf = (value: unknown) => { const mail = text(value).toLowerCase(); return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(mail) ? mail : ''; };

/** One contact per email, from leads, partners and pasted lists, with the consent saved for that email. */
export function contactsFrom(leads: Rec[], partners: Rec[], pasted: Rec[], consents: Rec[]): Contact[] {
  const all = new Map<string, Contact>();
  const put = (row: Rec, source: string, more: Partial<Contact> = {}) => {
    const email = emailOf(row.email);
    if (!email) return;
    const now = all.get(email) || { email, name: '', phone: '', language: '', sources: [], type: '', status: '', interest: '', addedAt: day(row.createdAt), topics: [], proof: false, unsubscribedAt: '' };
    if (!now.sources.includes(source)) now.sources.push(source);
    all.set(email, { ...now, name: now.name || text(row.name), phone: now.phone || text(row.phone), language: now.language || text(row.language),
      type: more.type || now.type, status: more.status || now.status, interest: more.interest || now.interest,
      topics: [...new Set([...now.topics, ...(more.topics || [])])], proof: now.proof || !!more.proof });
  };
  // Someone who asked us for a quote, or works with us, may be written to about that business.
  const business = { topics: ['Business contact'], proof: true };
  leads.forEach(l => {
    const more = { ...business, type: text(l.type), status: leadStage(l), interest: text(l.interest) };
    put({ ...l, name: l.contact || [l.firstName, l.lastName].filter(Boolean).join(' ') }, 'Leads', more);
    if (l.bookedAt) put({ ...l, name: l.contact }, 'Bookings', more);
  });
  partners.forEach(p => put({ ...p, name: p.contactPerson || p.name }, 'Partners', { ...business, type: text(p.category) }));
  pasted.forEach(p => put(p, text(p.source)));
  consents.forEach(c => {
    const email = emailOf(c.email);
    if (!all.has(email)) put({ email, name: c.name, createdAt: c.at }, 'Website form');
    const contact = all.get(email);
    if (!contact) return;
    if (c.unsubscribed) { contact.unsubscribedAt = text(c.at); contact.topics = []; return; }
    // A new list cannot undo an unsubscribe; only consent the person gives again does.
    if (contact.unsubscribedAt && c.listed) return;
    if (c.given) contact.unsubscribedAt = '';
    const topic = text(c.topic);
    contact.topics = c.given ? [...new Set([...contact.topics, topic])] : contact.topics.filter(t => t !== topic);
    if (c.given) contact.proof = true;
  });
  return [...all.values()];
}

export const RULE_HELP = 'Write one rule per line: type = School, status = Won, interest = Kayak, language = AR, added in the last 12 months. Leave one line "everyone" for the whole source.';
type Test = (contact: Contact, today: string) => boolean;
/** Reads the written rules. A line it cannot follow comes back as `error`. */
export function parseRules(rules: string): { tests: Test[]; error?: string } {
  const tests: Test[] = [];
  for (const line of rules.split(/\n|\s+and\s+/i).map(part => part.trim()).filter(Boolean)) {
    if (/^everyone$/i.test(line)) continue;
    const added = /^added in the last (\d{1,3}) (day|month)s?$/i.exec(line);
    const field = /^(type|status|interest|language)\s*(?:=|is)\s*(.+)$/i.exec(line);
    if (added) {
      const days = Number(added[1]) * (added[2].toLowerCase() === 'month' ? 30.4 : 1);
      tests.push((c, today) => !!c.addedAt && daysTo(c.addedAt, today) <= days);
    } else if (field) {
      const key = field[1].toLowerCase() as 'type' | 'status' | 'interest' | 'language';
      const wanted = field[2].trim();
      tests.push(c => key === 'interest' ? c.interest.toLowerCase().includes(wanted.toLowerCase()) : same(c[key], wanted));
    } else return { tests, error: `"${line}" is not a rule the ERP can follow. ${RULE_HELP}` };
  }
  return { tests };
}

/** The last day whose new contacts the audience has taken in, by its refresh setting. */
function includedUntil(audience: Rec, today: string): string {
  if (audience.refresh === 'When data changes') return today;
  const last = day(audience.refreshedAt) || day(audience.createdAt);
  if (audience.refresh !== 'Every night') return last;
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  return last > yesterday ? last : yesterday;
}

/** People in the audience. Anyone who unsubscribed is out of every audience at once. */
export function membersOf(audience: Rec, contacts: Contact[], today: string): Contact[] {
  const { tests } = parseRules(text(audience.rules));
  const until = includedUntil(audience, today);
  const language = text(audience.language);
  return contacts.filter(c => !c.unsubscribedAt && c.addedAt <= until && c.sources.includes(text(audience.builtFrom))
    && (!language || language === 'EN + AR' || !c.language || c.language === language || c.language === 'EN + AR')
    && tests.every(test => test(c, today)));
}
export const mayWrite = (contact: Contact, topic: unknown) => !contact.unsubscribedAt && contact.proof && contact.topics.includes(text(topic));

/** "email, name, phone, language" per line, or a list of emails. */
export function parseContacts(list: string): { contacts: Rec[]; bad: string[] } {
  const contacts: Rec[] = [];
  const bad: string[] = [];
  for (const line of list.split(/[\n;]/).map(part => part.trim()).filter(Boolean)) {
    const parts = line.split(/[,\t]/).map(part => part.trim());
    const at = parts.findIndex(part => emailOf(part));
    if (at < 0) { if (!/^(name|email)/i.test(line)) bad.push(line); continue; }
    const rest = parts.filter((part, i) => i !== at && part);
    const language = rest.find(part => /^(EN|AR|EN \+ AR)$/i.test(part)) || '';
    const phone = rest.find(part => /^[+\d][\d\s()-]{5,}$/.test(part)) || '';
    contacts.push({ email: emailOf(parts[at]), name: rest.find(part => part !== language && part !== phone) || '', phone, language: language.toUpperCase() });
  }
  return { contacts, bad };
}

/* ── Messages and reviews ────────────────────────────────────────────── */

export function feelingOf(message: string, rating: number): string {
  if (rating) return rating <= 2 ? 'Negative' : rating === 3 ? 'Mixed' : 'Positive';
  return /[?؟]/.test(message) ? 'Question' : 'Mixed';
}
const TOPIC_WORDS: [string, RegExp][] = [
  ['Guides and staff', /guide|staff|ranger|team|instructor|مرشد|موظف|فريق/i],
  ['Views and nature', /view|nature|beach|wadi|mountain|island|sea|waterfall|منظر|طبيعة|شاطئ|وادي|جبل|جزيرة/i],
  ['Parking', /park(ing)?\b|car park|مواقف|موقف/i],
  ['Toilets and cleaning', /toilet|clean|dirty|bathroom|rubbish|حمام|نظاف|وسخ/i],
  ['Booking website', /website|booking page|payment|checkout|app\b|الموقع|حجز|دفع/i],
];
export const topicsOf = (message: unknown) => TOPIC_WORDS.filter(([, words]) => words.test(text(message))).map(([topic]) => topic);

/* ── Bookings and attribution ────────────────────────────────────────── */

export const ATTRIBUTION = ['last touch', 'first touch', 'split'] as const;
/** Bookings per channel under the chosen model. A split booking counts half for each channel. */
export function bookingsByChannel(bookings: Rec[], model: string): [string, number][] {
  const totals = new Map<string, number>();
  const add = (channel: string, n: number) => totals.set(channel, (totals.get(channel) || 0) + n);
  bookings.forEach(b => {
    const last = text(b.channel) || 'Walk-in';
    const first = text(b.firstChannel) || last;
    if (model === 'first touch') add(first, num(b.count));
    else if (model === 'split') { add(first, num(b.count) / 2); add(last, num(b.count) / 2); }
    else add(last, num(b.count));
  });
  return [...totals].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
}

const slug = (value: unknown) => text(value).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
export const trackingLink = (campaign: Rec) =>
  `https://www.fujairahadventures.ae/?utm_source=${slug(campaign.channel) || 'direct'}&utm_medium=campaign&utm_campaign=${slug(campaign.ref || campaign.id)}-${slug(campaign.name) || 'fac'}`;

/** Spend against an even plan over the campaign's dates. */
export function pacing(campaign: Rec, spent: number, today: string): string {
  const budget = num(campaign.approvedBudget);
  if (!budget || !day(campaign.startDate) || !day(campaign.endDate)) return '—';
  const length = Math.max(1, daysTo(day(campaign.startDate), day(campaign.endDate)) + 1);
  const gone = Math.max(0, Math.min(length, daysTo(day(campaign.startDate), today) + 1));
  const gap = Math.round((spent / budget - gone / length) * 100);
  return Math.abs(gap) <= 10 ? 'On plan' : `${Math.abs(gap)}% ${gap > 0 ? 'ahead of' : 'behind'} plan`;
}
