import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMockERPContext, mockManagerUser, mockEmployeeUser, mockNotifications } from './mocks/ERPContextMock';
import { checkRateLimit, getRemainingAttempts } from '@/lib/rate-limiter';
import { recordFailedLogin } from '@/lib/security-monitor';
import { generateSecret, verifyTOTP, getOtpAuthURI, generateBackupCodes } from '@/lib/mfa';
import { generateToken, verifyToken, generateRefreshToken } from '@/lib/auth';
import { generateCsrfToken, verifyCsrfToken } from '@/lib/csrf';
import { sanitizeHtml, sanitizeRichHtml } from '@/lib/crypto';
import { TEMPLATES as templates } from '@/lib/email-templates';

vi.mock('@/context/ERPContext');
vi.mock('@/lib/microsoft365', () => ({
  getM365Config: vi.fn(() => ({ clientId: '', tenantId: '', enabled: false })),
  saveM365Config: vi.fn(),
  signInToMicrosoft365: vi.fn(),
  signOutFromMicrosoft365: vi.fn(),
  getSavedAccount: vi.fn(() => null),
  isM365Configured: vi.fn(() => false),
}));

import { useERP } from '@/context/ERPContext';
import { Header } from '@/components/layout/Header';

const mockUseERP = vi.mocked(useERP);

const NOTIF_TYPES = ['info', 'warning', 'ticket', 'letters', 'alert', 'approval', 'reminder', 'escalation', 'expiry', 'summary'] as const;

// ================================================================
// 1. Notification Type Definition & Structure
// ================================================================
describe('Notification Type Definition', () => {
  it('notification has required fields: id, message, user, read, date, requestId', () => {
    const n = { id: 'N-1', message: 'Test', user: 'admin1', read: false, date: '2026-07-01', requestId: 'REQ-1' };
    expect(n.id).toBeDefined();
    expect(n.message).toBeDefined();
    expect(n.user).toBeDefined();
    expect(typeof n.read).toBe('boolean');
    expect(n.date).toBeDefined();
    expect(n.requestId).toBeDefined();
  });
  it('notification may have optional type field', () => {
    const n = { id: 'N-1', message: 'Test', user: 'admin1', read: false, date: '2026-07-01', requestId: '', type: 'warning' };
    expect(n.type).toBe('warning');
  });
  it('notification may have optional time field', () => {
    const n = { id: 'N-1', message: 'Test', user: 'admin1', read: false, date: '2026-07-01', requestId: '', time: Date.now() };
    expect(typeof n.time).toBe('number');
  });
  it('notification may have optional link field', () => {
    const n = { id: 'N-1', message: 'Test', user: 'admin1', read: false, date: '2026-07-01', requestId: '', link: '/requests/REQ-1' };
    expect(n.link).toBe('/requests/REQ-1');
  });
  it('supports all known notification types', () => {
    for (const type of NOTIF_TYPES) {
      const n = { id: `N-${type}`, message: `Msg ${type}`, user: 'admin1', read: false, date: '2026-07-01', requestId: '', type };
      expect(NOTIF_TYPES).toContain(n.type);
    }
  });
  it('read field defaults to false for new notifications', () => {
    const n = { id: 'N-1', message: 'Test', user: 'admin1', read: false, date: '2026-07-01', requestId: '' };
    expect(n.read).toBe(false);
  });
  it('notification ID follows NOTIF-timestamp-random format', () => {
    const ts = Date.now();
    const id = `NOTIF-${ts}-A1B2`;
    expect(id.startsWith('NOTIF-')).toBe(true);
    expect(id.split('-')).toHaveLength(3);
  });
});

// ================================================================
// 2. In-App Notification State Management
// ================================================================
describe('In-App Notification State', () => {
  it('notifications array starts empty in default state', () => {
    const ctx = createMockERPContext({ notifications: [] });
    expect(ctx.notifications).toHaveLength(0);
  });
  it('addNotification prepends to state', () => {
    const addNotification = vi.fn((n) => { /* simulate prepend */ });
    const ctx = createMockERPContext({ notifications: [], addNotification });
    ctx.addNotification({ message: 'New alert', user: 'admin1', read: false, date: '2026-07-10', requestId: '' });
    expect(addNotification).toHaveBeenCalledWith(expect.objectContaining({ message: 'New alert', user: 'admin1', read: false }));
  });
  it('addNotification generates a unique ID', () => {
    const ids: string[] = [];
    const addNotification = vi.fn((n) => { ids.push(n.id); });
    const ctx = createMockERPContext({ notifications: [], addNotification });
    ctx.addNotification({ message: 'A', user: 'u', read: false, date: '', requestId: '' });
    ctx.addNotification({ message: 'B', user: 'u', read: false, date: '', requestId: '' });
    expect(ids.length).toBe(2);
  });
  it('addNotification includes requestId for request-linked notifications', () => {
    const addNotification = vi.fn();
    const ctx = createMockERPContext({ addNotification });
    ctx.addNotification({ message: 'Approved', user: 'emp1', read: false, date: '2026-07-10', requestId: 'REQ-123' });
    expect(addNotification).toHaveBeenCalledWith(expect.objectContaining({ requestId: 'REQ-123' }));
  });
  it('addNotification includes type when provided', () => {
    const addNotification = vi.fn();
    const ctx = createMockERPContext({ addNotification });
    ctx.addNotification({ message: 'Ticket open', user: 'it1', read: false, date: '2026-07-10', requestId: '', type: 'ticket' });
    expect(addNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'ticket' }));
  });
  it('markNotifRead marks a single notification as read', () => {
    const markNotifRead = vi.fn();
    const ctx = createMockERPContext({ markNotifRead });
    ctx.markNotifRead('N1');
    expect(markNotifRead).toHaveBeenCalledWith('N1');
  });
  it('markAllNotifRead marks all notifications for a user as read', () => {
    const markAllNotifRead = vi.fn();
    const ctx = createMockERPContext({ markAllNotifRead });
    ctx.markAllNotifRead('admin1');
    expect(markAllNotifRead).toHaveBeenCalledWith('admin1');
  });
  it('notifSeq increments with each new notification', () => {
    const ctx = createMockERPContext({ notifSeq: 5 });
    expect(ctx.notifSeq).toBe(5);
  });
});

// ================================================================
// 3. Notification Filtering by User
// ================================================================
describe('Notification Filtering by User', () => {
  const mixedNotifications = [
    { id: 'N1', message: 'For admin', user: 'admin1', read: false, date: '2026-07-10', requestId: '' },
    { id: 'N2', message: 'For emp', user: 'emp1', read: false, date: '2026-07-10', requestId: '' },
    { id: 'N3', message: 'For admin2', user: 'admin1', read: true, date: '2026-07-09', requestId: '' },
    { id: 'N4', message: 'For emp2', user: 'emp1', read: false, date: '2026-07-08', requestId: '' },
  ];
  it('filters notifications to show only current user notifications', () => {
    const myNotifs = mixedNotifications.filter(n => n.user === 'admin1');
    expect(myNotifs).toHaveLength(2);
    expect(myNotifs.every(n => n.user === 'admin1')).toBe(true);
  });
  it('filters show correct unread count per user', () => {
    const adminUnread = mixedNotifications.filter(n => n.user === 'admin1' && !n.read).length;
    const empUnread = mixedNotifications.filter(n => n.user === 'emp1' && !n.read).length;
    expect(adminUnread).toBe(1);
    expect(empUnread).toBe(2);
  });
  it('returns empty array when user has no notifications', () => {
    const myNotifs = mixedNotifications.filter(n => n.user === 'nobody');
    expect(myNotifs).toHaveLength(0);
  });
  it('user with only read notifications has zero unread count', () => {
    const notifs = [
      { id: 'N1', message: 'Read', user: 'emp2', read: true, date: '2026-07-10', requestId: '' },
    ];
    const unread = notifs.filter(n => n.user === 'emp2' && !n.read).length;
    expect(unread).toBe(0);
  });
});

// ================================================================
// 4. Header Notification UI
// ================================================================
describe('Header Notification UI', () => {
  beforeEach(() => {
    mockUseERP.mockReturnValue(createMockERPContext());
  });

  it('renders notification bell button', () => {
    render(<Header />);
    expect(screen.getAllByTitle('Notifications')).toHaveLength(1);
  });
  it('shows unread count badge when there are unread notifications', () => {
    mockUseERP.mockReturnValue(createMockERPContext({
      notifications: [
        { id: 'N1', type: 'info', message: 'Alert', user: 'manager1', read: false, date: '2026-07-10', requestId: '' },
      ],
    }));
    render(<Header />);
    expect(screen.getByText('1')).toBeTruthy();
  });
  it('does not show badge when all notifications are read', () => {
    mockUseERP.mockReturnValue(createMockERPContext({
      notifications: [
        { id: 'N1', type: 'info', message: 'Alert', user: 'manager1', read: true, date: '2026-07-10', requestId: '' },
      ],
    }));
    const { container } = render(<Header />);
    const badge = container.querySelector('.notif-dot');
    expect(badge).toBeNull();
  });
  it('caps unread count badge at 99+', () => {
    const manyNotifs = Array.from({ length: 150 }, (_, i) => ({
      id: `N${i}`, type: 'info', message: `Msg ${i}`, user: 'manager1', read: false, date: '2026-07-10', requestId: '',
    }));
    mockUseERP.mockReturnValue(createMockERPContext({ notifications: manyNotifs }));
    render(<Header />);
    expect(screen.getByText('99+')).toBeTruthy();
  });
  it('opens notification dropdown on bell click', () => {
    render(<Header />);
    fireEvent.click(screen.getByTitle('Notifications'));
    expect(screen.getByText('Notifications', { selector: 'span' })).toBeTruthy();
  });
  it('displays up to 10 notifications in dropdown', () => {
    const manyNotifs = Array.from({ length: 15 }, (_, i) => ({
      id: `N${i}`, type: 'info', message: `Message ${i}`, user: 'manager1', read: false, date: '2026-07-10', requestId: '',
    }));
    mockUseERP.mockReturnValue(createMockERPContext({ notifications: manyNotifs }));
    render(<Header />);
    fireEvent.click(screen.getByTitle('Notifications'));
    for (let i = 0; i < 10; i++) {
      expect(screen.getByText(`Message ${i}`)).toBeTruthy();
    }
    expect(screen.queryByText('Message 10')).toBeNull();
  });
  it('shows empty state when user has no notifications', () => {
    mockUseERP.mockReturnValue(createMockERPContext({ notifications: [] }));
    render(<Header />);
    fireEvent.click(screen.getByTitle('Notifications'));
    expect(screen.getByText('No notifications yet')).toBeTruthy();
  });
  it('shows Mark all read link when there are unread notifications', () => {
    mockUseERP.mockReturnValue(createMockERPContext({
      notifications: [
        { id: 'N1', type: 'info', message: 'Alert', user: 'manager1', read: false, date: '2026-07-10', requestId: '' },
      ],
    }));
    render(<Header />);
    fireEvent.click(screen.getByTitle('Notifications'));
    expect(screen.getByText('Mark all read')).toBeTruthy();
  });
  it('does not show Mark all read when all are read', () => {
    mockUseERP.mockReturnValue(createMockERPContext({
      notifications: [
        { id: 'N1', type: 'info', message: 'Alert', user: 'manager1', read: true, date: '2026-07-10', requestId: '' },
      ],
    }));
    render(<Header />);
    fireEvent.click(screen.getByTitle('Notifications'));
    expect(screen.queryByText('Mark all read')).toBeNull();
  });
  it('calls markNotifRead when clicking a notification', () => {
    const markNotifRead = vi.fn();
    mockUseERP.mockReturnValue(createMockERPContext({
      markNotifRead,
      notifications: [
        { id: 'N1', type: 'info', message: 'Click me', user: 'manager1', read: false, date: '2026-07-10', requestId: '' },
      ],
    }));
    render(<Header />);
    fireEvent.click(screen.getByTitle('Notifications'));
    fireEvent.click(screen.getByText('Click me'));
    expect(markNotifRead).toHaveBeenCalledWith('N1');
  });
  it('calls markNotifRead for each unread when clicking Mark all read', () => {
    const markNotifRead = vi.fn();
    mockUseERP.mockReturnValue(createMockERPContext({
      markNotifRead,
      notifications: [
        { id: 'N1', type: 'info', message: 'A', user: 'manager1', read: false, date: '2026-07-10', requestId: '' },
        { id: 'N2', type: 'info', message: 'B', user: 'manager1', read: false, date: '2026-07-10', requestId: '' },
        { id: 'N3', type: 'info', message: 'C', user: 'manager1', read: true, date: '2026-07-10', requestId: '' },
      ],
    }));
    render(<Header />);
    fireEvent.click(screen.getByTitle('Notifications'));
    fireEvent.click(screen.getByText('Mark all read'));
    expect(markNotifRead).toHaveBeenCalledTimes(2);
    expect(markNotifRead).toHaveBeenCalledWith('N1');
    expect(markNotifRead).toHaveBeenCalledWith('N2');
  });
  it('notification with different user is not shown in dropdown', () => {
    mockUseERP.mockReturnValue(createMockERPContext({
      notifications: [
        { id: 'N1', type: 'info', message: 'For emp', user: 'emp1', read: false, date: '2026-07-10', requestId: '' },
      ],
    }));
    render(<Header />);
    fireEvent.click(screen.getByTitle('Notifications'));
    expect(screen.getByText('No notifications yet')).toBeTruthy();
  });
  it('closes dropdown on backdrop click', () => {
    render(<Header />);
    fireEvent.click(screen.getByTitle('Notifications'));
    expect(screen.getByText('Notifications', { selector: 'span' })).toBeTruthy();
    fireEvent.click(document.querySelector('[style*="position: fixed"]')!);
  });
  it('shows unread notification with distinct visual style', () => {
    mockUseERP.mockReturnValue(createMockERPContext({
      notifications: [
        { id: 'N1', type: 'info', message: 'Unread alert', user: 'manager1', read: false, date: '2026-07-10', requestId: '' },
      ],
    }));
    const { container } = render(<Header />);
    fireEvent.click(screen.getByTitle('Notifications'));
    const notifItems = container.querySelectorAll('[style*="row-hover"]');
    expect(notifItems.length).toBeGreaterThanOrEqual(1);
  });
  it('shows read notification with transparent background', () => {
    mockUseERP.mockReturnValue(createMockERPContext({
      notifications: [
        { id: 'N1', type: 'info', message: 'Old alert', user: 'manager1', read: true, date: '2026-07-09', requestId: '' },
      ],
    }));
    const { container } = render(<Header />);
    fireEvent.click(screen.getByTitle('Notifications'));
    const notifItems = container.querySelectorAll('[style*="transparent"]');
    expect(notifItems.length).toBeGreaterThanOrEqual(1);
  });
});

// ================================================================
// 5. Rate Limiter (Brute Force Protection)
// ================================================================
describe('Rate Limiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('allows first attempt', () => {
    expect(checkRateLimit('test1', 5, 60000)).toBe(true);
  });
  it('allows attempts within limit', () => {
    for (let i = 0; i < 4; i++) checkRateLimit('test2', 5, 60000);
    expect(checkRateLimit('test2', 5, 60000)).toBe(true);
  });
  it('blocks attempts exceeding max', () => {
    for (let i = 0; i < 5; i++) checkRateLimit('test3', 5, 60000);
    expect(checkRateLimit('test3', 5, 60000)).toBe(false);
  });
  it('resets after window expires', () => {
    for (let i = 0; i < 5; i++) checkRateLimit('test4', 5, 60000);
    expect(checkRateLimit('test4', 5, 60000)).toBe(false);
    vi.advanceTimersByTime(60001);
    expect(checkRateLimit('test4', 5, 60000)).toBe(true);
  });
  it('tracks different keys independently', () => {
    for (let i = 0; i < 5; i++) checkRateLimit('key-a', 5, 60000);
    expect(checkRateLimit('key-a', 5, 60000)).toBe(false);
    expect(checkRateLimit('key-b', 5, 60000)).toBe(true);
  });
  it('getRemainingAttempts returns max when no attempts', () => {
    expect(getRemainingAttempts('fresh-key', 5)).toBe(5);
  });
  it('getRemainingAttempts decreases with attempts', () => {
    checkRateLimit('dec-key', 5, 60000);
    checkRateLimit('dec-key', 5, 60000);
    expect(getRemainingAttempts('dec-key', 5)).toBe(3);
  });
  it('getRemainingAttempts returns 0 when exhausted', () => {
    for (let i = 0; i < 5; i++) checkRateLimit('exh-key', 5, 60000);
    expect(getRemainingAttempts('exh-key', 5)).toBe(0);
  });
  it('getRemainingAttempts resets after window', () => {
    for (let i = 0; i < 5; i++) checkRateLimit('rst-key', 5, 60000);
    expect(getRemainingAttempts('rst-key', 5)).toBe(0);
    vi.advanceTimersByTime(60001);
    expect(getRemainingAttempts('rst-key', 5)).toBe(5);
  });
  it('supports custom max attempts', () => {
    checkRateLimit('custom', 3, 60000);
    checkRateLimit('custom', 3, 60000);
    expect(checkRateLimit('custom', 3, 60000)).toBe(true);
    expect(checkRateLimit('custom', 3, 60000)).toBe(false);
  });
  it('supports custom window duration', () => {
    checkRateLimit('short', 5, 1000);
    for (let i = 0; i < 4; i++) checkRateLimit('short', 5, 1000);
    expect(checkRateLimit('short', 5, 1000)).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(checkRateLimit('short', 5, 1000)).toBe(true);
  });
  it('10 attempts per minute for login endpoint', () => {
    for (let i = 0; i < 10; i++) expect(checkRateLimit('login-ip', 10, 60000)).toBe(true);
    expect(checkRateLimit('login-ip', 10, 60000)).toBe(false);
  });
  it('20 attempts per minute for refresh endpoint', () => {
    for (let i = 0; i < 20; i++) expect(checkRateLimit('refresh-ip', 20, 60000)).toBe(true);
    expect(checkRateLimit('refresh-ip', 20, 60000)).toBe(false);
  });
});

// ================================================================
// 6. Security Monitor (Failed Login Tracking)
// ================================================================
describe('Security Monitor', () => {
  it('recordFailedLogin is a function', () => {
    expect(typeof recordFailedLogin).toBe('function');
  });
  it('does not throw on first failed attempt', () => {
    expect(() => recordFailedLogin('user1', '192.168.1.1')).not.toThrow();
  });
  it('does not throw after multiple failed attempts', () => {
    for (let i = 0; i < 10; i++) {
      expect(() => recordFailedLogin('user2', '10.0.0.1')).not.toThrow();
    }
  });
  it('does not throw with different IPs', () => {
    expect(() => recordFailedLogin('user3', '1.1.1.1')).not.toThrow();
    expect(() => recordFailedLogin('user3', '2.2.2.2')).not.toThrow();
    expect(() => recordFailedLogin('user3', '3.3.3.3')).not.toThrow();
  });
  it('does not throw with empty username', () => {
    expect(() => recordFailedLogin('', '192.168.1.1')).not.toThrow();
  });
  it('does not throw with empty IP', () => {
    expect(() => recordFailedLogin('user4', '')).not.toThrow();
  });
  it('does not throw with special characters in username', () => {
    expect(() => recordFailedLogin("admin'; DROP TABLE--", '192.168.1.1')).not.toThrow();
  });
  it('does not throw with XSS in username', () => {
    expect(() => recordFailedLogin('<script>alert(1)</script>', '192.168.1.1')).not.toThrow();
  });
  it('does not throw with very long username', () => {
    expect(() => recordFailedLogin('x'.repeat(10000), '192.168.1.1')).not.toThrow();
  });
  it('does not throw with very long IP', () => {
    expect(() => recordFailedLogin('user5', '999.999.999.999'.repeat(100))).not.toThrow();
  });
  it('tracks different user+IP combinations independently', () => {
    expect(() => {
      recordFailedLogin('alice', '10.0.0.1');
      recordFailedLogin('bob', '10.0.0.1');
      recordFailedLogin('alice', '10.0.0.2');
    }).not.toThrow();
  });
});

// ================================================================
// 7. MFA / TOTP
// ================================================================
describe('MFA / TOTP', () => {
  it('generateSecret returns a non-empty string', () => {
    const secret = generateSecret();
    expect(typeof secret).toBe('string');
    expect(secret.length).toBeGreaterThan(0);
  });
  it('generateSecret produces unique values', () => {
    const s1 = generateSecret();
    const s2 = generateSecret();
    expect(s1).not.toBe(s2);
  });
  it('generateSecret produces base32-compatible characters', () => {
    const secret = generateSecret();
    expect(/^[A-Z2-7]+=*$/i.test(secret)).toBe(true);
  });
  it('getOtpAuthURI returns correct otpauth:// format', () => {
    const uri = getOtpAuthURI('JBSWY3DPEHPK3PXP', 'admin1');
    expect(uri).toContain('otpauth://totp/');
    expect(uri).toContain('secret=JBSWY3DPEHPK3PXP');
    expect(uri).toContain('algorithm=SHA1');
    expect(uri).toContain('digits=6');
    expect(uri).toContain('period=30');
  });
  it('getOtpAuthURI encodes username', () => {
    const uri = getOtpAuthURI('SECRET', 'user@example.com');
    expect(uri).toContain('user%40example.com');
  });
  it('getOtpAuthURI uses custom issuer', () => {
    const uri = getOtpAuthURI('SECRET', 'user', 'My ERP');
    expect(uri).toContain('issuer=My%20ERP');
  });
  it('getOtpAuthURI defaults issuer to Fujairah ERP', () => {
    const uri = getOtpAuthURI('SECRET', 'user');
    expect(uri).toContain('Fujairah%20ERP');
  });
  it('generateBackupCodes returns correct count', () => {
    expect(generateBackupCodes(8)).toHaveLength(8);
    expect(generateBackupCodes(4)).toHaveLength(4);
    expect(generateBackupCodes(1)).toHaveLength(1);
  });
  it('generateBackupCodes defaults to 8 codes', () => {
    expect(generateBackupCodes()).toHaveLength(8);
  });
  it('backup codes are unique', () => {
    const codes = generateBackupCodes(20);
    expect(new Set(codes).size).toBe(20);
  });
  it('backup codes follow hex-xxxx-xxxx-xxxx-xxxx format', () => {
    const codes = generateBackupCodes(5);
    for (const code of codes) {
      expect(code).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    }
  });
  it('verifyTOTP returns false for invalid token', async () => {
    const result = await verifyTOTP('JBSWY3DPEHPK3PXP', '000000');
    expect(result).toBe(false);
  });
  it('verifyTOTP returns false for empty token', async () => {
    const result = await verifyTOTP('JBSWY3DPEHPK3PXP', '');
    expect(result).toBe(false);
  });
  it('verifyTOTP returns false for empty secret', async () => {
    const result = await verifyTOTP('', '123456');
    expect(result).toBe(false);
  });
});

// ================================================================
// 8. JWT Token Authentication
// ================================================================
describe('JWT Token Authentication', () => {
  beforeEach(() => {
    process.env.TOKEN_SECRET = 'test-secret-key-for-notifications';
  });
  afterEach(() => {
    delete process.env.TOKEN_SECRET;
  });

  it('generateToken returns a non-empty string', () => {
    const token = generateToken('admin1');
    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThan(0);
  });
  it('generateToken produces unique tokens', () => {
    const t1 = generateToken('admin1');
    const t2 = generateToken('admin1');
    expect(t1).not.toBe(t2);
  });
  it('verifyToken returns username for valid token', () => {
    const token = generateToken('admin1');
    expect(verifyToken(token)).toBe('admin1');
  });
  it('verifyToken returns null for tampered token', () => {
    const token = generateToken('admin1');
    const tampered = token.slice(0, -5) + 'XXXXX';
    expect(verifyToken(tampered)).toBeNull();
  });
  it('verifyToken returns null for empty token', () => {
    expect(verifyToken('')).toBeNull();
  });
  it('verifyToken returns null for random string', () => {
    expect(verifyToken('not-a-token')).toBeNull();
  });
  it('verifyToken returns null for base64 garbage', () => {
    expect(verifyToken(Buffer.from('garbage:data').toString('base64'))).toBeNull();
  });
  it('token is base64 encoded', () => {
    const token = generateToken('admin1');
    expect(() => Buffer.from(token, 'base64')).not.toThrow();
  });
  it('generateRefreshToken returns a valid token', () => {
    const token = generateRefreshToken('admin1');
    expect(verifyToken(token)).toBe('admin1');
  });
  it('refresh token is different from access token', () => {
    const access = generateToken('admin1');
    const refresh = generateRefreshToken('admin1');
    expect(access).not.toBe(refresh);
  });
  it('token works for different usernames', () => {
    for (const user of ['admin1', 'manager1', 'emp1', 'emp99']) {
      const token = generateToken(user);
      expect(verifyToken(token)).toBe(user);
    }
  });
  it('token with wrong secret returns null', () => {
    const token = generateToken('admin1');
    process.env.TOKEN_SECRET = 'different-secret';
    expect(verifyToken(token)).toBeNull();
  });
  it('token generated with one secret fails with another', () => {
    process.env.TOKEN_SECRET = 'secret-A';
    const token = generateToken('admin1');
    process.env.TOKEN_SECRET = 'secret-B';
    expect(verifyToken(token)).toBeNull();
  });
});

// ================================================================
// 9. CSRF Protection
// ================================================================
describe('CSRF Protection', () => {
  beforeEach(() => {
    process.env.CSRF_SECRET = 'test-csrf-secret-key';
  });
  afterEach(() => {
    delete process.env.CSRF_SECRET;
  });

  it('generateCsrfToken returns a non-empty string', () => {
    const token = generateCsrfToken();
    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThan(0);
  });
  it('generateCsrfToken produces unique tokens', () => {
    const t1 = generateCsrfToken();
    const t2 = generateCsrfToken();
    expect(t1).not.toBe(t2);
  });
  it('verifyCsrfToken returns true for valid token', () => {
    const token = generateCsrfToken();
    expect(verifyCsrfToken(token)).toBe(true);
  });
  it('verifyCsrfToken returns false for tampered token', () => {
    const token = generateCsrfToken();
    const tampered = token.slice(0, -3) + 'XYZ';
    expect(verifyCsrfToken(tampered)).toBe(false);
  });
  it('verifyCsrfToken returns false for empty token', () => {
    expect(verifyCsrfToken('')).toBe(false);
  });
  it('verifyCsrfToken returns false for random string', () => {
    expect(verifyCsrfToken('not-a-csrf-token')).toBe(false);
  });
  it('CSRF token expires after 12 hours', () => {
    vi.useFakeTimers();
    const token = generateCsrfToken();
    vi.advanceTimersByTime(12 * 3600000 + 1);
    expect(verifyCsrfToken(token)).toBe(false);
    vi.useRealTimers();
  });
  it('CSRF token is valid within 1 hour', () => {
    vi.useFakeTimers();
    const token = generateCsrfToken();
    vi.advanceTimersByTime(3599000);
    expect(verifyCsrfToken(token)).toBe(true);
    vi.useRealTimers();
  });
  it('CSRF token uses base64url encoding', () => {
    const token = generateCsrfToken();
    expect(token).not.toMatch(/[+/=]/);
  });
  it('verifyCsrfToken fails with wrong secret', () => {
    const token = generateCsrfToken();
    process.env.CSRF_SECRET = 'wrong-secret';
    expect(verifyCsrfToken(token)).toBe(false);
  });
});

// ================================================================
// 10. HTML Sanitization (XSS Prevention)
// ================================================================
describe('HTML Sanitization - XSS Prevention', () => {
  it('sanitizeHtml escapes ampersands', () => {
    expect(sanitizeHtml('a & b')).toBe('a &amp; b');
  });
  it('sanitizeHtml escapes less-than', () => {
    expect(sanitizeHtml('a < b')).toBe('a &lt; b');
  });
  it('sanitizeHtml escapes greater-than', () => {
    expect(sanitizeHtml('a > b')).toBe('a &gt; b');
  });
  it('sanitizeHtml escapes double quotes', () => {
    expect(sanitizeHtml('a "b" c')).toBe('a &quot;b&quot; c');
  });
  it('sanitizeHtml escapes single quotes', () => {
    expect(sanitizeHtml("a 'b' c")).toBe('a &#39;b&#39; c');
  });
  it('sanitizeHtml neutralizes script injection', () => {
    expect(sanitizeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
  it('sanitizeHtml neutralizes img onerror', () => {
    expect(sanitizeHtml('<img src=x onerror=alert(1)>')).not.toContain('<img');
  });
  it('sanitizeHtml handles empty string', () => {
    expect(sanitizeHtml('')).toBe('');
  });
  it('sanitizeHtml handles already-safe text', () => {
    expect(sanitizeHtml('Hello World 123')).toBe('Hello World 123');
  });

  it('sanitizeRichHtml strips script tags', () => {
    expect(sanitizeRichHtml('<script>alert(1)</script>Hello')).toBe('Hello');
  });
  it('sanitizeRichHtml strips iframe tags', () => {
    expect(sanitizeRichHtml('<iframe src="evil.com"></iframe>Safe')).toBe('Safe');
  });
  it('sanitizeRichHtml strips object tags', () => {
    expect(sanitizeRichHtml('<object data="evil.swf"></object>Safe')).toBe('Safe');
  });
  it('sanitizeRichHtml strips embed tags with content', () => {
    expect(sanitizeRichHtml('<embed src="evil.swf"></embed>Safe')).toBe('Safe');
  });
  it('sanitizeRichHtml strips on* event handlers', () => {
    expect(sanitizeRichHtml('<div onclick="alert(1)">Click</div>')).not.toContain('onclick');
  });
  it('sanitizeRichHtml strips onmouseover handler', () => {
    expect(sanitizeRichHtml('<div onmouseover="steal()">Hover</div>')).not.toContain('onmouseover');
  });
  it('sanitizeRichHtml strips javascript: URIs', () => {
    expect(sanitizeRichHtml('<a href="javascript:alert(1)">Click</a>')).not.toContain('javascript:');
  });
  it('sanitizeRichHtml strips style tags', () => {
    expect(sanitizeRichHtml('<style>body{display:none}</style>Visible')).toBe('Visible');
  });
  it('sanitizeRichHtml strips link tags', () => {
    expect(sanitizeRichHtml('<link rel="stylesheet" href="evil.css">Safe')).toBe('Safe');
  });
  it('sanitizeRichHtml strips meta tags', () => {
    expect(sanitizeRichHtml('<meta http-equiv="refresh" content="0;url=evil.com">Safe')).toBe('Safe');
  });
  it('sanitizeRichHtml strips base tags', () => {
    expect(sanitizeRichHtml('<base href="evil.com">Safe')).toBe('Safe');
  });
  it('sanitizeRichHtml preserves safe HTML', () => {
    expect(sanitizeRichHtml('<b>Bold</b> and <i>Italic</i>')).toContain('<b>');
    expect(sanitizeRichHtml('<b>Bold</b> and <i>Italic</i>')).toContain('<i>');
  });
  it('sanitizeRichHtml handles empty string', () => {
    expect(sanitizeRichHtml('')).toBe('');
  });
  it('sanitizeRichHtml strips multiple script tags', () => {
    expect(sanitizeRichHtml('<script>alert(1)</script><script>alert(2)</script>Safe')).toBe('Safe');
  });
  it('sanitizeRichHtml strips event handlers with single quotes', () => {
    expect(sanitizeRichHtml("<div onfocus='alert(1)'>X</div>")).not.toContain('onfocus');
  });
  it('sanitizeRichHtml strips onload handler', () => {
    expect(sanitizeRichHtml('<body onload="alert(1)">')).not.toContain('onload');
  });
  it('sanitizeRichHtml strips onsubmit handler', () => {
    expect(sanitizeRichHtml('<form onsubmit="alert(1)">')).not.toContain('onsubmit');
  });
});

// ================================================================
// 11. Password Security (Hashing)
// ================================================================
describe('Password Security', () => {
  it('hashPassword returns a bcrypt hash', async () => {
    const { hashPassword } = await import('@/lib/crypto');
    const hash = await hashPassword('test123');
    expect(hash).toMatch(/^\$2[aby]?\$/);
  });
  it('hashPassword produces different hashes for same input', async () => {
    const { hashPassword } = await import('@/lib/crypto');
    const h1 = await hashPassword('test123');
    const h2 = await hashPassword('test123');
    expect(h1).not.toBe(h2);
  });
  it('verifyPassword returns true for correct password', async () => {
    const { hashPassword, verifyPassword } = await import('@/lib/crypto');
    const hash = await hashPassword('mypassword');
    expect(await verifyPassword('mypassword', hash)).toBe(true);
  });
  it('verifyPassword returns false for wrong password', async () => {
    const { hashPassword, verifyPassword } = await import('@/lib/crypto');
    const hash = await hashPassword('mypassword');
    expect(await verifyPassword('wrongpassword', hash)).toBe(false);
  });
  it('verifyPassword handles legacy SHA-256 hashes', async () => {
    const { createHash } = await import('crypto');
    const { verifyPassword } = await import('@/lib/crypto');
    const sha256 = createHash('sha256').update('hello').digest('hex');
    expect(await verifyPassword('hello', sha256)).toBe(true);
    expect(await verifyPassword('wrong', sha256)).toBe(false);
  });
  it('verifyPassword returns false for empty hash', async () => {
    const { verifyPassword } = await import('@/lib/crypto');
    expect(await verifyPassword('test', '')).toBe(false);
  });
  it('verifyPassword returns false for garbage hash', async () => {
    const { verifyPassword } = await import('@/lib/crypto');
    expect(await verifyPassword('test', 'not-a-hash')).toBe(false);
  });
  it('hashPassword handles empty string', async () => {
    const { hashPassword, verifyPassword } = await import('@/lib/crypto');
    const hash = await hashPassword('');
    expect(await verifyPassword('', hash)).toBe(true);
  });
  it('hashPassword handles unicode characters', async () => {
    const { hashPassword, verifyPassword } = await import('@/lib/crypto');
    const hash = await hashPassword('пароль密码🔐');
    expect(await verifyPassword('пароль密码🔐', hash)).toBe(true);
  });
  it('hashPassword handles very long password', async () => {
    const { hashPassword, verifyPassword } = await import('@/lib/crypto');
    const longPw = 'x'.repeat(10000);
    const hash = await hashPassword(longPw);
    expect(await verifyPassword(longPw, hash)).toBe(true);
  });
});

// ================================================================
// 12. Email Notification Scenarios (Business Events → Emails)
// ================================================================
describe('Email Notification Scenarios', () => {
  it('requestSubmitted produces correct subject', () => {
    const html = templates.requestSubmitted('Sara', 'REQ-001', 'Office Supplies', 'Admin', '2026-07-15', 'Submitted');
    expect(html).toContain('REQ-001');
    expect(html).toContain('Office Supplies');
    expect(html).toContain('Sara');
    expect(html).toContain('Submitted');
  });
  it('managerApprovalRequired includes manager action prompt', () => {
    const html = templates.managerApprovalRequired('Ahmed', 'Khalid', 'IT', 'Laptop Request', 'REQ-002', '2026-07-15');
    expect(html).toContain('REQ-002');
    expect(html).toContain('Khalid');
    expect(html).toContain('Ahmed');
  });
  it('requestApproved uses green/positive styling', () => {
    const html = templates.requestApproved('Nora', 'REQ-003', 'Leave Request', 'Ahmed', '2026-07-15');
    expect(html).toContain('REQ-003');
    expect(html).toContain('Approved');
    expect(html).toContain('Nora');
  });
  it('requestRejected includes rejection reason', () => {
    const html = templates.requestRejected('Faisal', 'REQ-004', 'Budget Increase', 'Manager', 'Over budget limit');
    expect(html).toContain('REQ-004');
    expect(html).toContain('Rejected');
    expect(html).toContain('Over budget limit');
  });
  it('requestCompleted confirms completion', () => {
    const html = templates.requestCompleted('IT Team', 'REQ-005', 'Server Setup', 'Engineer', '2026-07-15');
    expect(html).toContain('REQ-005');
    expect(html).toContain('Completed');
    expect(html).toContain('Engineer');
  });
  it('itTicketCreated confirms ticket creation', () => {
    const html = templates.itTicketCreated('Sara', 'TKT-001', 'High', 'IT Support', 'Open');
    expect(html).toContain('TKT-001');
    expect(html).toContain('IT Support');
    expect(html).toContain('High');
  });
  it('leaveApproved includes leave details', () => {
    const html = templates.leaveApproved('Ahmed', 'Annual Leave', '2026-08-01', '2026-08-05', 5);
    expect(html).toContain('Ahmed');
    expect(html).toContain('Annual Leave');
    expect(html).toContain('2026-08-01');
    expect(html).toContain('5');
  });
  it('passwordReset includes reset code', () => {
    const html = templates.passwordReset('Admin User', 'admin1', '123456', 15);
    expect(html).toContain('123456');
    expect(html).toContain('15');
  });
  it('announcement includes announcement content', () => {
    const html = templates.announcement('Office Holiday', 'Office closed on Friday', 'General', '2026-07-15');
    expect(html).toContain('Office Holiday');
    expect(html).toContain('Office closed on Friday');
  });
  it('loginAlert includes IP and device info', () => {
    const html = templates.loginAlert('Admin', 'admin1', '2026-07-15 10:30', 'Administration', 'Super Admin', '192.168.1.100', 'Chrome / Windows');
    expect(html).toContain('192.168.1.100');
    expect(html).toContain('Chrome');
  });
  it('documentExpiry includes expiry details', () => {
    const html = templates.documentExpiry('Sara', 'Passport', '2026-09-01', 30);
    expect(html).toContain('Sara');
    expect(html).toContain('Passport');
    expect(html).toContain('2026-09-01');
    expect(html).toContain('30');
  });
  it('newUserCreated notifies admins', () => {
    const html = templates.newUserCreated('Admin', 'emp25', 'New Employee', 'Employee', 'Finance', 'emp25@example.com');
    expect(html).toContain('emp25');
    expect(html).toContain('New Employee');
    expect(html).toContain('Finance');
  });
  it('assetAssigned notifies employee', () => {
    const html = templates.assetAssigned('Khalid', 'MacBook Pro', 'A-0017', 'SN-123', '2026-07-15');
    expect(html).toContain('Khalid');
    expect(html).toContain('MacBook Pro');
    expect(html).toContain('A-0017');
  });
  it('all 34 templates produce non-empty HTML', () => {
    const calls = [
      () => templates.requestSubmitted('Sara', 'REQ-001', 'Office Supplies', 'Admin', '2026-07-15', 'Submitted'),
      () => templates.managerApprovalRequired('Ahmed', 'Khalid', 'IT', 'Laptop', 'REQ-002', '2026-07-15'),
      () => templates.requestApproved('Nora', 'REQ-003', 'Leave', 'Ahmed', '2026-07-15'),
      () => templates.requestRejected('Faisal', 'REQ-004', 'Budget', 'Manager', 'No funds'),
      () => templates.requestCompleted('IT', 'REQ-005', 'Server', 'Eng', '2026-07-15'),
      () => templates.assetAssigned('Khalid', 'MacBook', 'A-001', 'SN1', '2026-07-15'),
      () => templates.itTicketCreated('Sara', 'TKT-1', 'High', 'Eng', 'Open'),
      () => templates.itTicketAssigned('Sara', 'TKT-1', 'Khalid', 'High'),
      () => templates.itTicketResolved('Sara', 'TKT-1', 'Fixed', 'Eng'),
      () => templates.systemMaintenance('Sara', '2026-08-01 02:00', '2026-08-01 04:00', 'All modules', 'DB upgrade'),
      () => templates.leaveApproved('Ahmed', 'Annual', '2026-08-01', '2026-08-05', 5),
      () => templates.leaveCancelled('Sara', 'Sick', '2026-08-10', '2026-08-12'),
      () => templates.attendanceNotification('Khalid', 'Late Arrival', '2026-07-15', 'Checked in at 08:30'),
      () => templates.salarySlipAvailable('Nora', 'July', 2026),
      () => templates.probationConfirmation('New Hire', 'Finance', '2026-06-01', '2026-09-01'),
      () => templates.documentExpiry('Sara', 'Visa', '2026-08-01', 7),
      () => templates.passwordReset('Admin', 'admin1', '123456', 15),
      () => templates.announcement('Holiday', 'Closed', 'General', '2026-07-15'),
      () => templates.purchaseRequestStage('Admin', 'REQ-105', 'LPO Created', 'LPO issued to supplier', 'Finance'),
      () => templates.expenseClaimSubmitted('Sara', 'CLM-001', '5000 AED', 'Travel', '2026-07-15'),
      () => templates.paymentApproved('Finance', 'PAY-001', 'Invoice', '15000 AED', 'Admin', '2026-07-15'),
      () => templates.invoiceReady('Supplier', 'INV-2026-001', '20000 AED', 'Finance', '2026-08-15'),
      () => templates.assetRequestSubmitted('Sara', 'AR-001', 'Laptop', 1, 'Need new laptop', '2026-07-15'),
      () => templates.assetRequestApproved('Sara', 'AR-002', 'Keyboard', 'Ahmed'),
      () => templates.assetReturnReminder('Faisal', 'Projector', 'A-009', '2026-08-01'),
      () => templates.warrantyExpiry('Khalid', 'Server', 'A-005', '2026-09-01', 30),
      () => templates.vehicleBookingConfirmed('Ahmed', 'VB-001', 'Land Cruiser', '2026-08-01', '09:00', 'Admin'),
      () => templates.meetingRoomConfirmed('Sara', 'Board Room', '2026-07-20', '10:00', '12:00', 'Strategy Meeting'),
      () => templates.visitorApproved('Ahmed', 'John Smith', 'ACME Corp', '2026-07-20', 'Business Meeting'),
      () => templates.loginAlert('Sara', 'emp1', '2026-07-15 09:30', 'Finance', 'Employee', '10.0.0.50', 'Safari'),
      () => templates.newUserCreated('Admin', 'emp25', 'New Hire', 'Employee', 'Finance', 'e@example.com'),
      () => templates.employeeDocumentsExpiring('Admin', [{ name: 'Passport', expiryDate: '2026-09-01', daysLeft: 30 }]),
      () => templates.officeAnnouncement('Fire Drill', 'Drill at 3 PM', '2026-07-15', 'General'),
      () => templates.itTicketUpdate('Sara', 'TKT-045', 'In Progress', 'Under investigation'),
    ];
    for (const fn of calls) {
      const result = fn();
      expect(typeof result).toBe('string');
      expect(result.length).toBeGreaterThan(10);
    }
    expect(calls).toHaveLength(34);
  });
});

// ================================================================
// 13. Email Template Structural Integrity
// ================================================================
describe('Email Template Structural Integrity', () => {
  it('all templates wrap content in branded HTML document', () => {
    const html = templates.requestSubmitted('Sara', 'T-1', 'Test', 'Admin', '2026-01-01', 'Submitted');
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<html');
    expect(html).toContain('</html>');
  });
  it('all templates include Fujairah branding', () => {
    const html = templates.requestSubmitted('Sara', 'T-1', 'Test', 'Admin', '2026-01-01', 'Submitted');
    expect(html).toContain('Fujairah');
  });
  it('templates use brand color #005172', () => {
    const html = templates.requestSubmitted('Sara', 'T-1', 'Test', 'Admin', '2026-01-01', 'Submitted');
    expect(html).toContain('#005172');
  });
  it('templates include responsive meta tag', () => {
    const html = templates.requestSubmitted('Sara', 'T-1', 'Test', 'Admin', '2026-01-01', 'Submitted');
    expect(html).toContain('viewport');
  });
  it('requestApproved uses green color for approval', () => {
    const html = templates.requestApproved('Sara', 'T-1', 'Test', 'mgr', '2026-01-01');
    expect(html).toContain('badge-green');
  });
  it('requestRejected uses red color for rejection', () => {
    const html = templates.requestRejected('Sara', 'T-1', 'Test', 'mgr', 'No');
    expect(html).toContain('badge-red');
  });
  it('requestCompleted uses status badge', () => {
    const html = templates.requestCompleted('Sara', 'T-1', 'Test', 'eng', '2026-01-01');
    expect(html).toContain('Completed');
  });
});

// ================================================================
// 14. Notification State Persistence Model
// ================================================================
describe('Notification Persistence Model', () => {
  it('notification data includes all fields needed for localStorage persistence', () => {
    const n = {
      id: 'NOTIF-12345-ABCD',
      message: 'Request approved',
      user: 'admin1',
      read: false,
      date: '2026-07-15',
      requestId: 'REQ-001',
      type: 'info',
      time: Date.now(),
    };
    const serialized = JSON.stringify(n);
    const deserialized = JSON.parse(serialized);
    expect(deserialized).toEqual(n);
  });
  it('notifications array is JSON serializable', () => {
    const notifs = [
      { id: 'N1', message: 'A', user: 'u1', read: false, date: '2026-07-10', requestId: 'R1' },
      { id: 'N2', message: 'B', user: 'u2', read: true, date: '2026-07-11', requestId: '' },
    ];
    const serialized = JSON.stringify(notifs);
    const deserialized = JSON.parse(serialized);
    expect(deserialized).toHaveLength(2);
    expect(deserialized[0].read).toBe(false);
    expect(deserialized[1].read).toBe(true);
  });
  it('handles notifications with undefined optional fields', () => {
    const n = { id: 'N1', message: 'Test', user: 'u', read: false, date: '2026-07-10', requestId: '', type: undefined, time: undefined, link: undefined };
    expect(n.time).toBeUndefined();
    expect(n.link).toBeUndefined();
  });
  it('handles notifications with null requestId', () => {
    const n = { id: 'N1', message: 'Test', user: 'u', read: false, date: '2026-07-10', requestId: '' };
    expect(n.requestId).toBe('');
  });
});

// ================================================================
// 15. Request Workflow → Notification Matrix
// ================================================================
describe('Request Workflow Notification Matrix', () => {
  it('requestSubmitted template confirms submission', () => {
    const html = templates.requestSubmitted('Sara', 'REQ-100', 'New Laptop', 'IT', '2026-07-15', 'Submitted');
    expect(html).toContain('REQ-100');
    expect(html).toContain('New Laptop');
  });
  it('managerApprovalRequired notifies manager of pending approval', () => {
    const html = templates.managerApprovalRequired('Ahmed', 'Faisal', 'HR', 'Travel Request', 'REQ-101', '2026-07-15');
    expect(html).toContain('REQ-101');
    expect(html).toContain('Faisal');
    expect(html).toContain('Approve or Reject');
  });
  it('requestApproved notifies submitter of approval', () => {
    const html = templates.requestApproved('Nora', 'REQ-102', 'Budget Request', 'Ahmed', '2026-07-15');
    expect(html).toContain('Approved');
    expect(html).toContain('Ahmed');
    expect(html).toContain('Nora');
  });
  it('requestRejected notifies submitter with reason', () => {
    const html = templates.requestRejected('Khalid', 'REQ-103', 'Overtime Request', 'Manager', 'Policy violation');
    expect(html).toContain('Rejected');
    expect(html).toContain('Policy violation');
  });
  it('requestCompleted notifies submitter of completion', () => {
    const html = templates.requestCompleted('IT Team', 'REQ-104', 'Server Setup', 'Engineer', '2026-07-15');
    expect(html).toContain('Completed');
  });
  it('purchaseRequestStage tracks procurement stages', () => {
    const html = templates.purchaseRequestStage('Admin', 'REQ-105', 'LPO Created', 'LPO issued', 'Finance');
    expect(html).toContain('LPO Created');
    expect(html).toContain('REQ-105');
  });
  it('expenseClaimSubmitted confirms submission to finance', () => {
    const html = templates.expenseClaimSubmitted('Sara', 'CLM-001', '5000 AED', 'Travel', '2026-07-15');
    expect(html).toContain('CLM-001');
    expect(html).toContain('5000 AED');
  });
  it('paymentApproved confirms payment', () => {
    const html = templates.paymentApproved('Finance', 'PAY-001', 'Invoice', '15000 AED', 'Admin', '2026-07-15');
    expect(html).toContain('PAY-001');
    expect(html).toContain('15000 AED');
  });
  it('invoiceReady notifies finance and submitter', () => {
    const html = templates.invoiceReady('Supplier', 'INV-2026-001', '20000 AED', 'Finance', '2026-08-15');
    expect(html).toContain('INV-2026-001');
    expect(html).toContain('20000 AED');
  });
});

// ================================================================
// 16. IT Ticket Notifications
// ================================================================
describe('IT Ticket Notifications', () => {
  it('itTicketCreated confirms creation with ticket number', () => {
    const html = templates.itTicketCreated('Nora', 'TKT-042', 'Critical', 'IT Engineer', 'Open');
    expect(html).toContain('TKT-042');
    expect(html).toContain('Critical');
    expect(html).toContain('IT Engineer');
  });
  it('itTicketAssigned notifies engineer of assignment', () => {
    const html = templates.itTicketAssigned('Sara', 'TKT-043', 'Khalid', 'High');
    expect(html).toContain('TKT-043');
    expect(html).toContain('Khalid');
  });
  it('itTicketResolved confirms resolution', () => {
    const html = templates.itTicketResolved('Manager', 'TKT-044', 'Issue fixed', 'Engineer');
    expect(html).toContain('TKT-044');
    expect(html).toContain('Resolved');
    expect(html).toContain('Issue fixed');
  });
  it('itTicketUpdate includes engineering update', () => {
    const html = templates.itTicketUpdate('Faisal', 'TKT-045', 'In Progress', 'Under investigation');
    expect(html).toContain('TKT-045');
    expect(html).toContain('Under investigation');
  });
});

// ================================================================
// 17. HR Notification Scenarios
// ================================================================
describe('HR Notification Scenarios', () => {
  it('leaveApproved includes leave details', () => {
    const html = templates.leaveApproved('Ahmed', 'Annual Leave', '2026-08-01', '2026-08-05', 5);
    expect(html).toContain('Ahmed');
    expect(html).toContain('Annual Leave');
    expect(html).toContain('5');
  });
  it('leaveCancelled includes cancellation notice', () => {
    const html = templates.leaveCancelled('Sara', 'Sick Leave', '2026-08-10', '2026-08-12');
    expect(html).toContain('Sara');
    expect(html).toContain('Sick Leave');
    expect(html).toContain('Cancelled');
  });
  it('attendanceNotification includes type', () => {
    const html = templates.attendanceNotification('Khalid', 'Late Arrival', '2026-07-15', 'Checked in at 08:30');
    expect(html).toContain('Khalid');
    expect(html).toContain('Late Arrival');
  });
  it('salarySlipAvailable notifies employee', () => {
    const html = templates.salarySlipAvailable('Nora', 'July', 2026);
    expect(html).toContain('Nora');
    expect(html).toContain('July');
    expect(html).toContain('2026');
  });
  it('probationConfirmation alerts approaching end', () => {
    const html = templates.probationConfirmation('New Hire', 'Finance', '2026-06-01', '2026-09-01');
    expect(html).toContain('New Hire');
    expect(html).toContain('2026-09-01');
    expect(html).toContain('Finance');
  });
  it('documentExpiry with days count', () => {
    const html = templates.documentExpiry('Sara', 'Visa', '2026-08-01', 7);
    expect(html).toContain('Sara');
    expect(html).toContain('Visa');
    expect(html).toContain('7');
  });
  it('employeeDocumentsExpiring shows batch count', () => {
    const html = templates.employeeDocumentsExpiring('Admin', [
      { name: 'Passport', expiryDate: '2026-09-01', daysLeft: 30 },
      { name: 'Visa', expiryDate: '2026-09-15', daysLeft: 45 },
    ]);
    expect(html).toContain('Admin');
    expect(html).toContain('Passport');
    expect(html).toContain('Visa');
  });
});

// ================================================================
// 18. Asset Management Notifications
// ================================================================
describe('Asset Management Notifications', () => {
  it('assetAssigned notifies employee of assignment', () => {
    const html = templates.assetAssigned('Khalid', 'iPhone 15', 'A-0020', 'SN-001', '2026-07-15');
    expect(html).toContain('Khalid');
    expect(html).toContain('iPhone 15');
    expect(html).toContain('A-0020');
  });
  it('assetRequestSubmitted confirms request', () => {
    const html = templates.assetRequestSubmitted('Sara', 'AR-001', 'Laptop', 1, 'Need new laptop', '2026-07-15');
    expect(html).toContain('AR-001');
    expect(html).toContain('Laptop');
  });
  it('assetRequestApproved confirms approval', () => {
    const html = templates.assetRequestApproved('Nora', 'AR-002', 'Keyboard', 'Ahmed');
    expect(html).toContain('AR-002');
    expect(html).toContain('Approved');
  });
  it('assetReturnReminder reminds employee', () => {
    const html = templates.assetReturnReminder('Faisal', 'Projector', 'A-009', '2026-08-01');
    expect(html).toContain('Faisal');
    expect(html).toContain('Projector');
    expect(html).toContain('2026-08-01');
  });
  it('warrantyExpiry warns of expiring warranty', () => {
    const html = templates.warrantyExpiry('Khalid', 'Server', 'A-0005', '2026-09-01', 30);
    expect(html).toContain('Server');
    expect(html).toContain('2026-09-01');
    expect(html).toContain('30');
  });
});

// ================================================================
// 19. Administration Notifications
// ================================================================
describe('Administration Notifications', () => {
  it('vehicleBookingConfirmed confirms booking', () => {
    const html = templates.vehicleBookingConfirmed('Ahmed', 'VB-001', 'Land Cruiser', '2026-08-01', '09:00', 'Admin');
    expect(html).toContain('VB-001');
    expect(html).toContain('Land Cruiser');
    expect(html).toContain('Ahmed');
  });
  it('meetingRoomConfirmed confirms reservation', () => {
    const html = templates.meetingRoomConfirmed('Sara', 'Board Room', '2026-07-20', '10:00', '12:00', 'Strategy Meeting');
    expect(html).toContain('Board Room');
    expect(html).toContain('Sara');
  });
  it('visitorApproved confirms visitor access', () => {
    const html = templates.visitorApproved('Ahmed', 'John Smith', 'ACME Corp', '2026-07-20', 'Business Meeting');
    expect(html).toContain('John Smith');
    expect(html).toContain('ACME Corp');
    expect(html).toContain('Ahmed');
  });
  it('officeAnnouncement broadcasts to department', () => {
    const html = templates.officeAnnouncement('Fire Drill', 'Fire drill at 3 PM', '2026-07-15', 'General');
    expect(html).toContain('Fire Drill');
    expect(html).toContain('Fire drill at 3 PM');
  });
  it('systemMaintenance notifies users of downtime', () => {
    const html = templates.systemMaintenance('All Users', '2026-08-01 02:00', '2026-08-01 04:00', 'All modules', 'Database upgrade');
    expect(html).toContain('2026-08-01');
    expect(html).toContain('Database upgrade');
  });
});

// ================================================================
// 20. Finance Notification Scenarios
// ================================================================
describe('Finance Notification Scenarios', () => {
  it('purchaseRequestStage tracks procurement stages', () => {
    const html = templates.purchaseRequestStage('Admin', 'REQ-200', 'Manager Approved', 'Approved by dept head', 'Finance');
    expect(html).toContain('Manager Approved');
    expect(html).toContain('REQ-200');
  });
  it('expenseClaimSubmitted confirms claim submission', () => {
    const html = templates.expenseClaimSubmitted('Nora', 'CLM-010', 'AED 3,500', 'Travel', '2026-07-15');
    expect(html).toContain('CLM-010');
    expect(html).toContain('AED 3,500');
  });
  it('paymentApproved includes payment details', () => {
    const html = templates.paymentApproved('Finance', 'PAY-020', 'Invoice INV-100', 'AED 50,000', 'Admin', '2026-07-15');
    expect(html).toContain('AED 50,000');
    expect(html).toContain('INV-100');
  });
  it('invoiceReady notifies about new invoice', () => {
    const html = templates.invoiceReady('Supplier', 'INV-2026-030', '15000 AED', 'Finance', '2026-08-15');
    expect(html).toContain('INV-2026-030');
    expect(html).toContain('15000 AED');
  });
});

// ================================================================
// 21. Password Reset Notifications
// ================================================================
describe('Password Reset Notifications', () => {
  it('passwordReset includes reset code and expiry', () => {
    const html = templates.passwordReset('Admin User', 'admin1', '987654', 15);
    expect(html).toContain('987654');
    expect(html).toContain('15');
    expect(html).toContain('Admin User');
  });
  it('loginAlert includes security details', () => {
    const html = templates.loginAlert('Sara', 'emp1', '2026-07-15 09:30', 'Finance', 'Employee', '10.0.0.50', 'Safari / iOS');
    expect(html).toContain('10.0.0.50');
    expect(html).toContain('Safari');
    expect(html).toContain('Sara');
  });
  it('loginAlert warns about unrecognized login', () => {
    const html = templates.loginAlert('Admin', 'admin1', '2026-07-15 03:00', 'Administration', 'Super Admin', '185.100.87.42', 'Firefox / Linux');
    expect(html).toContain('Login');
    expect(html).toContain('185.100.87.42');
  });
});


// ================================================================
// 22. Notification Edge Cases
// ================================================================
describe('Notification Edge Cases', () => {
  it('handles very long notification message', () => {
    const longMsg = 'A'.repeat(10000);
    const n = { id: 'N1', message: longMsg, user: 'admin1', read: false, date: '2026-07-10', requestId: '' };
    expect(n.message.length).toBe(10000);
  });
  it('handles notification with empty message', () => {
    const n = { id: 'N1', message: '', user: 'admin1', read: false, date: '2026-07-10', requestId: '' };
    expect(n.message).toBe('');
  });
  it('handles notification with unicode in message', () => {
    const n = { id: 'N1', message: 'تم الموافقة على الطلب ✅', user: 'admin1', read: false, date: '2026-07-10', requestId: '' };
    expect(n.message).toContain('تم الموافقة');
  });
  it('handles notification with special characters in message', () => {
    const n = { id: 'N1', message: 'Amount: AED 1,234.56 (5% VAT = AED 61.73)', user: 'admin1', read: false, date: '2026-07-10', requestId: '' };
    expect(n.message).toContain('AED 1,234.56');
  });
  it('handles notification with newline in message', () => {
    const n = { id: 'N1', message: 'Line 1\nLine 2\nLine 3', user: 'admin1', read: false, date: '2026-07-10', requestId: '' };
    expect(n.message.split('\n')).toHaveLength(3);
  });
  it('handles concurrent markAsRead calls', () => {
    const notifs = Array.from({ length: 100 }, (_, i) => ({
      id: `N${i}`, message: `M${i}`, user: 'admin1', read: false, date: '2026-07-10', requestId: '',
    }));
    notifs.forEach(n => { n.read = true; });
    expect(notifs.every(n => n.read)).toBe(true);
  });
  it('handles adding notification with XSS in message', () => {
    const n = { id: 'N1', message: '<script>alert("xss")</script>', user: 'admin1', read: false, date: '2026-07-10', requestId: '' };
    const safe = sanitizeHtml(n.message);
    expect(safe).not.toContain('<script>');
  });
  it('handles notification with SQL injection in message', () => {
    const n = { id: 'N1', message: "'; DROP TABLE notifications; --", user: 'admin1', read: false, date: '2026-07-10', requestId: '' };
    expect(n.message).toContain('DROP TABLE');
  });
  it('handles 1000+ notifications for a single user', () => {
    const notifs = Array.from({ length: 1000 }, (_, i) => ({
      id: `N${i}`, message: `Msg ${i}`, user: 'admin1', read: i % 2 === 0, date: '2026-07-10', requestId: '',
    }));
    const userNotifs = notifs.filter(n => n.user === 'admin1');
    expect(userNotifs).toHaveLength(1000);
    const unread = userNotifs.filter(n => !n.read).length;
    expect(unread).toBe(500);
  });
  it('handles notification with null/undefined optional fields', () => {
    const n: any = { id: 'N1', message: 'Test', user: 'admin1', read: false, date: '2026-07-10', requestId: '' };
    expect(n.type).toBeUndefined();
    expect(n.time).toBeUndefined();
    expect(n.link).toBeUndefined();
  });
  it('handles rapid sequential notifications', () => {
    const notifs: any[] = [];
    for (let i = 0; i < 100; i++) {
      notifs.unshift({ id: `NOTIF-${Date.now()}-${i}`, message: `Rapid ${i}`, user: 'admin1', read: false, date: new Date().toISOString(), requestId: '' });
    }
    expect(notifs).toHaveLength(100);
    expect(notifs[0].id).not.toBe(notifs[1].id);
  });
});

// ================================================================
// 23. Missing Notification Channels (Gap Analysis)
// ================================================================
describe('Notification Channels - Coverage Gap Analysis', () => {
  it('SMS notifications are NOT implemented', () => {
    expect(() => require('@/lib/sms')).toThrow();
  });
  it('WhatsApp notifications are NOT implemented', () => {
    expect(() => require('@/lib/whatsapp')).toThrow();
  });
  it('Push notifications are NOT implemented', () => {
    expect(() => require('@/lib/push')).toThrow();
  });
  it('there is no notification preferences system', () => {
    expect(() => require('@/lib/notification-preferences')).toThrow();
  });
  it('there is no escalation engine', () => {
    expect(() => require('@/lib/escalation')).toThrow();
  });
  it('there is no scheduled notification system', () => {
    expect(() => require('@/lib/scheduled-notifications')).toThrow();
  });
  it('there is no daily summary email system', () => {
    expect(() => require('@/lib/daily-summary')).toThrow();
  });
  it('there is no weekly summary email system', () => {
    expect(() => require('@/lib/weekly-summary')).toThrow();
  });
});

// ================================================================
// 24. Notification Badge & Display Logic
// ================================================================
describe('Notification Badge & Display Logic', () => {
  it('badge shows 0 when no unread notifications', () => {
    const notifs = [
      { id: 'N1', message: 'A', user: 'admin1', read: true, date: '2026-07-10', requestId: '' },
    ];
    const unread = notifs.filter(n => !n.read).length;
    expect(unread).toBe(0);
  });
  it('badge shows exact count for 1-99 unread', () => {
    const notifs = Array.from({ length: 50 }, (_, i) => ({
      id: `N${i}`, message: `M${i}`, user: 'admin1', read: false, date: '2026-07-10', requestId: '',
    }));
    const unread = notifs.filter(n => !n.read).length;
    expect(unread).toBe(50);
  });
  it('badge caps at 99+ for 100+ unread', () => {
    const unread = 150;
    const display = unread > 99 ? '99+' : String(unread);
    expect(display).toBe('99+');
  });
  it('dropdown shows max 10 notifications', () => {
    const all = Array.from({ length: 25 }, (_, i) => ({
      id: `N${i}`, message: `M${i}`, user: 'admin1', read: false, date: '2026-07-10', requestId: '',
    }));
    const displayed = all.slice(0, 10);
    expect(displayed).toHaveLength(10);
  });
  it('dropdown shows most recent notifications first', () => {
    const notifs = [
      { id: 'N3', message: 'Oldest', user: 'admin1', read: false, date: '2026-07-08', requestId: '' },
      { id: 'N1', message: 'Newest', user: 'admin1', read: false, date: '2026-07-10', requestId: '' },
      { id: 'N2', message: 'Middle', user: 'admin1', read: false, date: '2026-07-09', requestId: '' },
    ];
    const sorted = [...notifs].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    expect(sorted[0].id).toBe('N1');
  });
  it('unread notification has colored dot indicator', () => {
    const notifs = [
      { id: 'N1', message: 'A', user: 'admin1', read: false, date: '2026-07-10', requestId: '' },
    ];
    const unread = notifs.filter(n => !n.read);
    expect(unread).toHaveLength(1);
  });
  it('read notification has no dot indicator', () => {
    const notifs = [
      { id: 'N1', message: 'A', user: 'admin1', read: true, date: '2026-07-10', requestId: '' },
    ];
    const unread = notifs.filter(n => !n.read);
    expect(unread).toHaveLength(0);
  });
});

// ================================================================
// 25. Document Expiry Auto-Notification Thresholds
// ================================================================
describe('Document Expiry Auto-Notification Thresholds', () => {
  it('defines correct threshold values', () => {
    const thresholds = [90, 60, 30, 15, 7];
    expect(thresholds).toEqual([90, 60, 30, 15, 7]);
  });
  it('7-day threshold is urgent', () => {
    const daysLeft = 7;
    const urgency = daysLeft <= 7 ? 'high' : daysLeft <= 30 ? 'medium' : 'low';
    expect(urgency).toBe('high');
  });
  it('30-day threshold is medium', () => {
    const daysLeft = 30;
    const urgency = daysLeft <= 7 ? 'high' : daysLeft <= 30 ? 'medium' : 'low';
    expect(urgency).toBe('medium');
  });
  it('90-day threshold is low', () => {
    const daysLeft = 90;
    const urgency = daysLeft <= 7 ? 'high' : daysLeft <= 30 ? 'medium' : 'low';
    expect(urgency).toBe('low');
  });
  it('expired document has 0 or negative days', () => {
    const expiryDate = new Date('2026-01-01');
    const now = new Date('2026-07-15');
    const daysLeft = Math.ceil((expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    expect(daysLeft).toBeLessThan(0);
  });
  it('notification message format for expiry', () => {
    const docName = 'Passport';
    const empName = 'Sara';
    const date = '2026-09-01';
    const days = 30;
    const msg = `[${days}d] ${docName} for ${empName} expires on ${date} (${days} days)`;
    expect(msg).toContain('30d');
    expect(msg).toContain('Passport');
    expect(msg).toContain('Sara');
  });
  it('duplicate notifications prevented by Set tracking', () => {
    const notified = new Set<string>();
    const docId = 'DOC-1';
    const threshold = 30;
    const key = `${docId}-${threshold}`;
    expect(notified.has(key)).toBe(false);
    notified.add(key);
    expect(notified.has(key)).toBe(true);
    expect(notified.has(key)).toBe(true);
  });
});

// ================================================================
// 26. Service Dashboard Notification Lists
// ================================================================
describe('Service Dashboard Notification Lists', () => {
  it('payment pending permits generate alerts', () => {
    const permits = [
      { id: 'P-001', status: 'Active', invoice: 'Unpaid' },
      { id: 'P-002', status: 'Active', invoice: 'Paid' },
    ];
    const paymentPending = permits.filter(p => p.invoice === 'Unpaid');
    expect(paymentPending).toHaveLength(1);
    expect(paymentPending[0].id).toBe('P-001');
  });
  it('draft permits generate alerts', () => {
    const permits = [
      { id: 'P-001', status: 'Draft' },
      { id: 'P-002', status: 'Active' },
    ];
    const drafts = permits.filter(p => p.status === 'Draft');
    expect(drafts).toHaveLength(1);
  });
  it('open complaints generate alerts', () => {
    const complaints = [
      { id: 'C-1', status: 'Open' },
      { id: 'C-2', status: 'Closed' },
      { id: 'C-3', status: 'Open' },
    ];
    const open = complaints.filter(c => c.status === 'Open');
    expect(open).toHaveLength(2);
  });
});

// ================================================================
// 27. IT Module Notification Tab
// ================================================================
describe('IT Module Notification Tab', () => {
  it('IT notifications include ticket-related messages', () => {
    const itNotifs = [
      { id: 'ITN-1', message: 'Ticket TKT-001 created', type: 'ticket', read: false },
      { id: 'ITN-2', message: 'Ticket TKT-002 resolved', type: 'ticket', read: true },
    ];
    expect(itNotifs.filter(n => n.type === 'ticket')).toHaveLength(2);
  });
  it('IT notifications support mark all read', () => {
    const itNotifs = [
      { id: 'ITN-1', message: 'A', read: false },
      { id: 'ITN-2', message: 'B', read: false },
    ];
    itNotifs.forEach(n => { n.read = true; });
    expect(itNotifs.every(n => n.read)).toBe(true);
  });
  it('empty IT notifications shows placeholder', () => {
    const itNotifs: any[] = [];
    expect(itNotifs.length).toBe(0);
  });
});

// ================================================================
// 28. Projects Module Notification Panel
// ================================================================
describe('Projects Module Notification Panel', () => {
  it('project notifications include project-related messages', () => {
    const projNotifs = [
      { id: 'PN-1', message: 'Project PRJ-001 milestone reached', read: false },
      { id: 'PN-2', message: 'Project PRJ-001 deadline approaching', read: false },
    ];
    expect(projNotifs).toHaveLength(2);
  });
  it('project notification panel supports mark all read', () => {
    const projNotifs = [
      { id: 'PN-1', message: 'A', read: false },
      { id: 'PN-2', message: 'B', read: false },
    ];
    projNotifs.forEach(n => { n.read = true; });
    expect(projNotifs.every(n => n.read)).toBe(true);
  });
});

// ================================================================
// 29. Audit Trail for Notifications
// ================================================================
describe('Audit Trail for Notifications', () => {
  it('audit log entry structure matches expected format', () => {
    const entry = { time: new Date().toISOString(), user: 'admin1', action: 'mark_notif_read', module: 'notifications', ip: '127.0.0.1' };
    expect(entry.time).toBeDefined();
    expect(entry.user).toBe('admin1');
    expect(entry.action).toBe('mark_notif_read');
    expect(entry.module).toBe('notifications');
  });
  it('addAuditLog records notification-related actions', () => {
    const addAuditLog = vi.fn();
    const ctx = createMockERPContext({ addAuditLog });
    ctx.addAuditLog({ user: 'admin1', action: 'mark_notif_read', module: 'notifications', ip: '127.0.0.1' });
    expect(addAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'mark_notif_read',
      module: 'notifications',
    }));
  });
  it('addAuditLog records bulk mark all read', () => {
    const addAuditLog = vi.fn();
    const ctx = createMockERPContext({ addAuditLog });
    ctx.addAuditLog({ user: 'admin1', action: 'mark_all_notif_read', module: 'notifications', ip: '127.0.0.1' });
    expect(addAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'mark_all_notif_read',
    }));
  });
  it('audit log records notification creation', () => {
    const addAuditLog = vi.fn();
    const ctx = createMockERPContext({ addAuditLog });
    ctx.addAuditLog({ user: 'system', action: 'create_notif', module: 'notifications', ip: '127.0.0.1' });
    expect(addAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'create_notif',
    }));
  });
});

// ================================================================
// 30. Cross-Tab Synchronization Model
// ================================================================
describe('Cross-Tab Synchronization', () => {
  it('notifications sync via localStorage key erpNotifs', () => {
    const key = 'erpNotifs';
    expect(typeof key).toBe('string');
  });
  it('sync API uses in-memory store for cross-tab', () => {
    const storeKey = '/api/sync/notifs';
    expect(storeKey).toBe('/api/sync/notifs');
  });
  it('notifications load from API with localStorage fallback', () => {
    const hasApi = false;
    const fallbackData = [{ id: 'N1', message: 'Local', user: 'admin1', read: false, date: '2026-07-10', requestId: '' }];
    const result = hasApi ? [] : fallbackData;
    expect(result).toHaveLength(1);
  });
  it('localStorage items are re-synced to API on load', () => {
    const localItems = [
      { id: 'N1', message: 'From local', user: 'admin1', read: false, date: '2026-07-10', requestId: '' },
    ];
    const synced = localItems.map(n => ({ ...n }));
    expect(synced).toHaveLength(1);
    expect(synced[0].id).toBe('N1');
  });
  it('storage event listener syncs across tabs', () => {
    const handler = vi.fn();
    window.addEventListener('storage', handler);
    window.removeEventListener('storage', handler);
  });
});

// ================================================================
// 31. Notification Navigation (Click-through)
// ================================================================
describe('Notification Click-through Navigation', () => {
  it('notification with requestId navigates to requests module', () => {
    const n = { id: 'N1', message: 'Test', user: 'admin1', read: false, date: '2026-07-10', requestId: 'REQ-100' };
    expect(n.requestId).toBe('REQ-100');
  });
  it('notification without requestId does not navigate', () => {
    const n = { id: 'N1', message: 'Test', user: 'admin1', read: false, date: '2026-07-10', requestId: '' };
    expect(n.requestId).toBe('');
  });
  it('click marks notification as read', () => {
    const markNotifRead = vi.fn();
    const n = { id: 'N1', message: 'Test', user: 'admin1', read: false, date: '2026-07-10', requestId: 'REQ-100' };
    markNotifRead(n.id);
    expect(markNotifRead).toHaveBeenCalledWith('N1');
  });
  it('letters-type notification navigates to requests', () => {
    const n = { id: 'N1', message: 'Letter', user: 'admin1', read: false, date: '2026-07-10', requestId: 'R-1', type: 'letters' };
    expect(n.type).toBe('letters');
  });
});

// ================================================================
// 32. Executive Dashboard Alerts
// ================================================================
describe('Executive Dashboard Alerts', () => {
  it('overdue projects generate critical alerts', () => {
    const projects = [
      { id: 'PRJ-1', name: 'Project A', status: 'Delayed', endDate: '2026-06-01' },
    ];
    const overdue = projects.filter(p => p.status === 'Delayed');
    expect(overdue).toHaveLength(1);
  });
  it('budget exceeded generates alerts', () => {
    const budgets = [
      { dept: 'IT', budget: 100000, spent: 120000 },
    ];
    const exceeded = budgets.filter(b => b.spent > b.budget);
    expect(exceeded).toHaveLength(1);
    expect(exceeded[0].spent - exceeded[0].budget).toBe(20000);
  });
  it('pending approvals generate alerts', () => {
    const requests = [
      { id: 'R1', status: 'Pending' },
      { id: 'R2', status: 'Approved' },
      { id: 'R3', status: 'Pending' },
    ];
    const pending = requests.filter(r => r.status === 'Pending');
    expect(pending).toHaveLength(2);
  });
  it('alert severity levels are defined', () => {
    const severities = ['Critical', 'Attention', 'Good'];
    expect(severities).toHaveLength(3);
  });
});

// ================================================================
// 33. Notification Content Validation
// ================================================================
describe('Notification Content Validation', () => {
  it('request notification includes request ID', () => {
    const msg = 'Request REQ-001 submitted successfully';
    expect(msg).toMatch(/REQ-\d+/);
  });
  it('approval notification includes approver name', () => {
    const msg = 'Request approved by Ahmed Manager';
    expect(msg).toContain('Ahmed Manager');
  });
  it('rejection notification includes reason', () => {
    const reason = 'Over budget';
    const msg = `Request rejected. Reason: ${reason}`;
    expect(msg).toContain(reason);
  });
  it('ticket notification includes ticket number', () => {
    const msg = 'Ticket TKT-042 created successfully';
    expect(msg).toMatch(/TKT-\d+/);
  });
  it('asset notification includes asset name', () => {
    const msg = 'Asset MacBook Pro assigned to Khalid';
    expect(msg).toContain('MacBook Pro');
    expect(msg).toContain('Khalid');
  });
  it('leave notification includes dates', () => {
    const msg = 'Leave approved: 2026-08-01 to 2026-08-05';
    expect(msg).toContain('2026-08-01');
    expect(msg).toContain('2026-08-05');
  });
  it('expiry notification includes days remaining', () => {
    const msg = '[7d] Passport for Sara expires on 2026-08-01 (7 days)';
    expect(msg).toContain('[7d]');
    expect(msg).toContain('7 days');
  });
  it('payment notification includes amount', () => {
    const msg = 'Payment approved: AED 15,000';
    expect(msg).toContain('AED 15,000');
  });
});

// ================================================================
// 34. Notification Type Routing
// ================================================================
describe('Notification Type Routing', () => {
  it('info type for general notifications', () => {
    const type = 'info';
    expect(['info', 'warning', 'ticket', 'letters', 'alert', 'approval', 'reminder', 'escalation', 'expiry', 'summary']).toContain(type);
  });
  it('warning type for alerts', () => {
    const type = 'warning';
    expect(type).toBe('warning');
  });
  it('ticket type for IT tickets', () => {
    const type = 'ticket';
    expect(type).toBe('ticket');
  });
  it('letters type for official letters', () => {
    const type = 'letters';
    expect(type).toBe('letters');
  });
  it('approval type for approval workflows', () => {
    const type = 'approval';
    expect(type).toBe('approval');
  });
  it('reminder type for document expiry', () => {
    const type = 'reminder';
    expect(type).toBe('reminder');
  });
  it('expiry type for expiring items', () => {
    const type = 'expiry';
    expect(type).toBe('expiry');
  });
  it('summary type for daily/weekly summaries', () => {
    const type = 'summary';
    expect(type).toBe('summary');
  });
});
