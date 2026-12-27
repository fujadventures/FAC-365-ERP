import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMINISTRATION_VIEWS } from '@/data/administration-navigation';
import { ASSET_VIEWS, assetViewHref } from '@/data/asset-navigation';
import { NAV_ITEMS } from '@/data/constants';
import { FINANCE_VIEWS, financeViewHref } from '@/data/finance-navigation';
import { HR_VIEWS, hrViewHref } from '@/data/hr-navigation';
import { TEMPLATES } from '@/lib/email-templates';
import { modulePath } from '@/lib/erp-routes';
import type { NavItemChild } from '@/types';

const SERVER = 'https://erp.example.test';

/* The app never shows "not found": an unknown address opens the parent page or
   the dashboard. So a button must match a registered address exactly. */
const navPaths = (items: NavItemChild[]): string[] => items.flatMap(item => [modulePath(item.id), ...navPaths(item.children ?? [])]);
const KNOWN_ROUTES = new Set([
  ...navPaths(NAV_ITEMS),
  ...FINANCE_VIEWS.map(view => financeViewHref(view.id)),
  ...HR_VIEWS.map(view => hrViewHref(view.id)),
  ...ASSET_VIEWS.map(view => assetViewHref(view.id)),
  ...ADMINISTRATION_VIEWS.map(view => '/administration/' + view.id),
]);

type Template = (...args: unknown[]) => string;
/** Templates that need more than plain text. */
const SPECIAL_ARGS: Partial<Record<keyof typeof TEMPLATES, unknown[]>> = {
  employeeDocumentsExpiring: ['Sara', [{ name: 'Passport', expiryDate: '2026-07-20', daysLeft: 5 }]],
  dailyReportDecision: ['Sara', 'Week 1', 'approved', 'Nora', 'Good'],
};
const NO_BUTTON = ['passwordReset']; // It carries a code to type, not a link.
const names = Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[];
const withButton = names.filter(name => !NO_BUTTON.includes(name));

const render = (name: keyof typeof TEMPLATES, id = 'X-1') => {
  const template = TEMPLATES[name] as unknown as Template;
  return template(...(SPECIAL_ARGS[name] ?? Array.from({ length: template.length }, () => id)));
};
const buttons = (html: string) =>
  [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('a.btn')].map(a => a.getAttribute('href') ?? '');

beforeEach(() => { vi.stubEnv('NEXT_PUBLIC_APP_URL', SERVER); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('email buttons', () => {
  it.each(withButton)('%s opens a known ERP route', name => {
    const hrefs = buttons(render(name));
    expect(hrefs).toHaveLength(1);
    const url = new URL(hrefs[0]); // Throws when the address is not a full one.
    expect(url.origin).toBe(SERVER);
    expect(url.hash).toBe('');
    expect([...KNOWN_ROUTES]).toContain(url.pathname);
  });

  it.each(NO_BUTTON)('%s has no button', name => {
    expect(buttons(render(name as keyof typeof TEMPLATES))).toEqual([]);
  });

  it.each(['', '   ', 'erp.example.test', 'javascript:alert(1)'])('leaves every button out when the server address is %j', address => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', address);
    for (const name of names) expect(render(name), name).not.toContain('class="btn');
  });

  it('accepts a server address that ends with a slash', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', SERVER + '/');
    expect(buttons(render('taskDueSoon'))).toEqual([SERVER + '/planner']);
  });

  it.each([
    ['requestSubmitted', '/requests'],
    ['managerApprovalRequired', '/requests'],
    ['itTicketCreated', '/it/tickets'],
    ['expenseClaimSubmitted', '/finance/requests'],
    ['assetRequestSubmitted', '/assets/requests'],
  ] as const)('%s names its record in an escaped ?open=', (name, path) => {
    const id = 'R 1/2"><b>&x=1#y';
    const [href] = buttons(render(name, id));
    expect(href).toBe(`${SERVER}${path}?open=${encodeURIComponent(id)}`);
    expect([...new URL(href).searchParams]).toEqual([['open', id]]);
  });
});
