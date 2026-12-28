import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RequestForm, { stillEmpty } from '@/components/modules/organization/RequestForm';
import { forgetDraft, keepDraft, olderDraft } from '@/components/modules/organization/request-drafts';

vi.mock('@/context/ERPContext', () => ({ useERP: () => ({ lang: 'en', currentUser: { username: 'ali' } }) }));
const go = vi.hoisted(() => vi.fn());
vi.mock('@/lib/erp-routes', async load => ({ ...await load<object>(), navigateTo: go }));

const services = [
  { id: 'S1', name: 'Vehicle Request', dept: 'Administration', seeded: true, fields: 'Details', approval: 'Manager → department head' },
  { id: 'S2', name: 'Design Request', dept: 'Marketing', fields: 'Size*, Details', approval: 'None' },
  { id: 'S3', name: 'LPO Request', dept: 'Finance', link: '/requests?legacy=1', approval: 'None' },
];
const names = { all: services.map(s => s.name), id: (label: unknown) => services.find(s => s.name === label)?.id || '', label: (id: unknown) => services.find(s => s.id === id)?.name || '' };
const mine = [{ id: 'RQ-1', serviceId: 'S1', serviceName: 'Vehicle Request', title: 'Car to the wadi', description: 'Four people', status: 'Submitted', submittedBy: 'ali', sentAt: '2026-12-20', answers: { Destination: 'Wadi' }, watchers: ['noor'] }];
const page = {
  username: 'ali', today: '2026-12-28', isMe: (who: unknown) => who === 'ali', person: (who: unknown) => who === 'noor' ? 'Noor IT' : String(who), people: { all: ['Ali Permit', 'Noor IT'], id: (n: unknown) => n === 'Noor IT' ? 'noor' : 'ali', label: String },
  data: { links: [{ id: 'project:P1', kind: 'Project', label: 'Trail signs' }], approvers: { manager: [{ name: 'Mona Head', standIn: 'Sara Desk', until: '2027-01-05' }], heads: { Administration: [{ name: 'Adam Admin' }] } } },
} as never;
let values: Record<string, string> = {};
const close = vi.fn(); const say = vi.fn();
function Window({ start = {} }: { start?: Record<string, string> }) {
  const [v, setV] = useState<Record<string, string>>(start);
  values = v;
  return <RequestForm page={page} services={services} names={names} mine={mine} kit={{ values: v, fill: patch => setV(old => ({ ...old, ...patch })), errors: {}, saving: false, error: '', editing: false, title: 'New request', submit: 'Send request', close, say, draft: vi.fn() }} />;
}
beforeEach(() => { localStorage.clear(); go.mockClear(); });
afterEach(cleanup);

describe('the New request window', () => {
  it('finds a service by its words and asks its own questions', () => {
    render(<Window />);
    fireEvent.click(screen.getByLabelText(/^Service/));
    expect(screen.getByText('You use these most')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search services'), { target: { value: 'desi' } });
    expect(screen.queryByRole('button', { name: /Vehicle/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Design request' }));
    expect(values.service).toBe('Design Request');
    fireEvent.change(screen.getByLabelText(/^Size/), { target: { value: '2 m' } });
    expect(JSON.parse(values.answers)).toEqual({ Size: '2 m' });
  });
  it('names who approves and who stands in', () => {
    render(<Window start={{ service: 'Vehicle Request' }} />);
    const side = within(screen.getByRole('complementary'));
    for (const name of ['Mona Head', 'Sara Desk', 'Adam Admin']) expect(side.getByText(name)).toBeTruthy();
  });
  it('sends a service with its own form to that form', () => {
    render(<Window start={{ service: 'LPO Request' }} />);
    expect(screen.getByRole('button', { name: 'Send request' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Open its form' }));
    expect(go).toHaveBeenCalledWith('/requests?legacy=1');
  });
  it('warns about the same request until the person says it is another one', () => {
    render(<Window start={{ service: 'Vehicle Request', title: 'car to the wadi' }} />);
    expect(stillEmpty(values, services[0], mine)).toContain('same');
    fireEvent.click(screen.getByLabelText('This is a different request'));
    expect(stillEmpty(values, services[0], mine)).not.toContain('same');
  });
  it('copies an earlier request and keeps what was typed', () => {
    render(<Window start={{ title: 'Something else' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy an earlier request' }));
    fireEvent.click(screen.getByRole('button', { name: /Car to the wadi/ }));
    expect(values).toMatchObject({ service: 'Vehicle Request', title: 'Car to the wadi', details: 'Four people', needed: '', watchers: '["noor"]' });
    fireEvent.click(screen.getByRole('button', { name: 'Continue it' }));
    expect(values).toMatchObject({ title: 'Something else', details: '' });
  });
  it('keeps the text when the window is closed, and gives it back', () => {
    const first = render(<Window />);
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Boards for the site' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(close).toHaveBeenCalled();
    first.unmount();
    render(<Window />);
    expect(screen.getByText('Boards for the site')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue it' }));
    expect(values.title).toBe('Boards for the site');
  });
  it('asks why only when it is urgent, and counts what is ready', () => {
    render(<Window start={{ service: 'Vehicle Request', title: 'x' }} />);
    expect(screen.getByText('2 / 5')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Urgent'));
    expect(screen.getByLabelText(/Why is it urgent/)).toBeTruthy();
    expect(stillEmpty(values, services[0], [])).toEqual(['answers', 'urgentReason']);
  });
});

describe('kept texts', () => {
  it('belong to one person, end after two weeks, and hold no files', () => {
    keepDraft('ali', { draftId: '1', title: 'A', files: '[{"data":"x"}]' });
    expect(olderDraft('ali')).toMatchObject({ files: true, values: { title: 'A' } });
    expect(olderDraft('ali')?.values.files).toBeUndefined();
    expect(olderDraft('noor')).toBeUndefined();
    expect(olderDraft('ali', '1')).toBeUndefined();
    vi.useFakeTimers({ now: Date.now() + 15 * 86400000 });
    expect(olderDraft('ali')).toBeUndefined();
    vi.useRealTimers();
    forgetDraft('ali', '1');
    expect(olderDraft('ali')).toBeUndefined();
  });
});
