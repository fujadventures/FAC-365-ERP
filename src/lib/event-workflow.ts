export const EVENT_MILESTONE_TEMPLATE: { title: string; offset: number }[] = [
  { title: 'Proposal approved', offset: -45 },
  { title: 'Venue confirmed', offset: -35 },
  { title: 'Vendors contracted', offset: -25 },
  { title: 'Permits & insurance approved', offset: -18 },
  { title: 'Registration closed', offset: -7 },
  { title: 'Run sheet finalised', offset: -3 },
  { title: 'Event execution', offset: 0 },
  { title: 'Post-event report', offset: 7 },
];

export const eventMilestoneDate = (base: string, days: number): string => {
  const d = base ? new Date(base) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

