import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const go = vi.hoisted(() => vi.fn());
const read = vi.hoisted(() => vi.fn());
const erp = vi.hoisted(() => ({ lang: 'en', loggedIn: true, currentUser: { username: 'sam', name: 'Sam Head', role: 'Manager' }, notifications: [
  { id: 'A', user: 'sam', read: false, message: 'Monthly report: ready.', messageAr: 'التقرير جاهز.', link: '/it#saved-reports' },
  { id: 'B', user: 'sam', read: false, message: 'Elsewhere', link: '//evil.example' },
], markNotifRead: read, setActiveModule: () => {}, setFocusRequestId: () => {}, toggleDark: () => {}, toggleLang: () => {}, logout: () => {} }));
vi.mock('@/context/ERPContext', () => ({ useERP: () => erp }));
vi.mock('@/lib/erp-routes', async load => ({ ...await load<object>(), navigateTo: go }));
vi.mock('@/components/ui/GlobalSearch', () => ({ default: () => null }));
import { Header } from '@/components/layout/Header';
afterEach(() => { cleanup(); go.mockClear(); read.mockClear(); erp.lang = 'en'; });
const bell = () => { render(<Header />); fireEvent.click(screen.getByTitle(/^Notifications/)); };

it('opens the page of an alert from the bell, only inside the ERP', () => {
  bell(); fireEvent.click(screen.getByText('Monthly report: ready.'));
  expect(read).toHaveBeenCalledWith('A'); expect(go).toHaveBeenCalledWith('/it#saved-reports');
  cleanup(); go.mockClear(); bell(); fireEvent.click(screen.getByText('Elsewhere'));
  expect(go).not.toHaveBeenCalled();
});
it('shows the Arabic words of an alert that has them', () => { erp.lang = 'ar'; bell(); expect(screen.getByText('التقرير جاهز.')).toBeInTheDocument(); });
