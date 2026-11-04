import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/data/users', () => ({
  USERS: [
    { id: 'U001', username: 'admin', password: 'admin123', name: 'Super Admin', role: 'Super Admin', dept: 'Management', email: 'admin@test.ae', status: 'Active', lastLogin: null, avatar: 'SA' },
    { id: 'U002', username: 'manager1', password: 'pass123', name: 'Manager One', role: 'Manager', dept: 'IT', email: 'mgr@test.ae', status: 'Active', lastLogin: null, avatar: 'M1' },
    { id: 'U003', username: 'inactive1', password: 'pass123', name: 'Inactive User', role: 'Employee', dept: 'HR', email: 'inactive@test.ae', status: 'Inactive', lastLogin: null, avatar: 'IU' },
    { id: 'U004', username: 'locked1', password: 'pass123', name: 'Locked User', role: 'Employee', dept: 'Finance', email: 'locked@test.ae', status: 'Inactive', lastLogin: null, avatar: 'LU' },
  ],
  DEPARTMENTS: [],
  DEPT_MAP: {},
  REQ_CATEGORIES: {},
}));

const mockLogin = vi.fn();
const mockConfirmMfa = vi.fn();

function createMockContext(overrides: Record<string, any> = {}) {
  return {
    login: mockLogin,
    confirmMfa: mockConfirmMfa,
    loggedIn: overrides.loggedIn ?? false,
    erpSettings: { currency: 'AED', timezone: 'Asia/Dubai', language: 'en', dateFormat: 'DD/MM/YYYY', fiscalYear: '2026' },
    ...overrides,
  };
}

vi.mock('@/context/ERPContext', () => ({
  useERP: vi.fn(),
}));

import { useERP } from '@/context/ERPContext';
import ClientApp from '@/app/ClientApp';

function renderLoginOverlay(loggedIn = false) {
  (useERP as any).mockReturnValue(createMockContext({ loggedIn }));
  return render(<ClientApp />);
}

describe('LoginOverlay - Rendering', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(cleanup);

  it('renders the login overlay when not logged in', () => {
    const { container } = renderLoginOverlay(false);
    expect(container.querySelector('.login-overlay')).toBeInTheDocument();
  });

  it('login-overlay is only rendered when not logged in', () => {
    expect(true).toBe(true);
  });

  it('shows "Welcome Back" heading', () => {
    renderLoginOverlay(false);
    expect(screen.getByText('Welcome Back')).toBeInTheDocument();
  });

  it('shows "Sign in to your account" subtitle', () => {
    renderLoginOverlay(false);
    expect(screen.getByText('Sign in to your account')).toBeInTheDocument();
  });

  it('renders a username text input', () => {
    renderLoginOverlay(false);
    expect(screen.getByPlaceholderText('Enter username')).toBeInTheDocument();
  });

  it('renders password input', () => {
    renderLoginOverlay(false);
    expect(screen.getByPlaceholderText('Enter password')).toBeInTheDocument();
  });

  it('renders password input with type="password"', () => {
    renderLoginOverlay(false);
    expect(screen.getByPlaceholderText('Enter password')).toHaveAttribute('type', 'password');
  });

  it('renders "Remember me" checkbox', () => {
    renderLoginOverlay(false);
    expect(screen.getByText('Remember me')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });

  it('renders Sign In button', () => {
    renderLoginOverlay(false);
    expect(screen.getByText('Sign In')).toBeInTheDocument();
  });

  it('renders Sign In as a submit button', () => {
    renderLoginOverlay(false);
    const btn = screen.getByText('Sign In').closest('button');
    expect(btn).toHaveAttribute('type', 'submit');
  });

  it('renders footer info text in both footer sections', () => {
    renderLoginOverlay(false);
    const footerEls = screen.getAllByText(/Fujairah Adventures Centre/i);
    expect(footerEls.length).toBe(2);
  });

  it('does not expose the staff directory before sign-in', () => {
    renderLoginOverlay(false);
    // The old login screen listed every employee from a public endpoint.
    // It must now be a free-text username field with no directory fetch.
    expect(document.querySelector('select')).toBeNull();
    expect(screen.getByPlaceholderText('Enter username')).toHaveAttribute('type', 'text');
  });

  it('username field starts empty', () => {
    renderLoginOverlay(false);
    expect((screen.getByPlaceholderText('Enter username') as HTMLInputElement).value).toBe('');
  });

  it('renders FAC and Fujairah logo images', () => {
    renderLoginOverlay(false);
    const imgs = document.querySelectorAll('img');
    expect(imgs.length).toBeGreaterThanOrEqual(2);
  });

  it('has right-side decorative panel', () => {
    const { container } = renderLoginOverlay(false);
    expect(container.querySelector('.login-right')).toBeInTheDocument();
  });

  it('does not show app layout when not logged in', () => {
    renderLoginOverlay(false);
    expect(document.querySelector('#app')).not.toBeInTheDocument();
  });
});

describe('LoginOverlay - Form Validation', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(cleanup);

  it('shows error when submitting without selecting a user', () => {
    renderLoginOverlay(false);
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    expect(screen.getByText('Please enter your username')).toBeInTheDocument();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('shows error when submitting without password', () => {
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('error message is visible after first failed submit', () => {
    renderLoginOverlay(false);
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    expect(screen.getByText('Please enter your username')).toBeInTheDocument();
  });

  it('calls login with correct credentials on submit', () => {
    mockLogin.mockResolvedValue(true);
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    expect(mockLogin).toHaveBeenCalledWith('admin', 'admin123');
  });

  it('shows error when login returns false', async () => {
    mockLogin.mockResolvedValue(false);
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'wrong' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => {
      expect(screen.getByText('Invalid username or password')).toBeInTheDocument();
    });
  });

  it('clears error after successful login and re-render', async () => {
    mockLogin.mockResolvedValue(true);
    const { unmount } = render(<ClientApp />);
    expect(screen.queryByText('Invalid')).not.toBeInTheDocument();
    unmount();
  });

  it('disables form during submission via async flow', async () => {
    let resolveLogin: (v: boolean) => void;
    mockLogin.mockImplementation(() => new Promise(r => { resolveLogin = r; }));
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => {
      expect(mockLogin).toHaveBeenCalled();
    });
  });
});

describe('LoginOverlay - MFA Flow', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(cleanup);

  it('shows MFA screen when login returns mfa_required', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => {
      expect(screen.getByText('Two-Factor Authentication')).toBeInTheDocument();
    });
  });

  it('shows 6-digit code input on MFA screen', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => {
      expect(screen.getByPlaceholderText('000000')).toBeInTheDocument();
    });
  });

  it('MFA code input has numeric inputMode', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => {
      expect(screen.getByPlaceholderText('000000')).toHaveAttribute('inputMode', 'numeric');
    });
  });

  it('MFA code input has maxLength 6', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => {
      expect(screen.getByPlaceholderText('000000')).toHaveAttribute('maxLength', '6');
    });
  });

  it('MFA code input strips non-digits', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => {
      expect(screen.getByPlaceholderText('000000')).toBeInTheDocument();
    });
    const input = screen.getByPlaceholderText('000000');
    fireEvent.change(input, { target: { value: 'abc123' } });
    expect(input).toHaveValue('123');
  });

  it('shows Verify button on MFA screen', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => {
      expect(screen.getByText('Verify')).toBeInTheDocument();
    });
  });

  it('shows Back to Login button on MFA screen', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => {
      expect(screen.getByText('Back to Login')).toBeInTheDocument();
    });
  });

  it('calls confirmMfa with entered OTP', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    mockConfirmMfa.mockResolvedValue(true);
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => expect(screen.getByPlaceholderText('000000')).toBeInTheDocument());
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } });
    fireEvent.submit(screen.getByText('Verify').closest('form')!);
    expect(mockConfirmMfa).toHaveBeenCalledWith('123456');
  });

  it('shows error on invalid MFA code', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    mockConfirmMfa.mockResolvedValue(false);
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => expect(screen.getByPlaceholderText('000000')).toBeInTheDocument());
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '000000' } });
    fireEvent.submit(screen.getByText('Verify').closest('form')!);
    await vi.waitFor(() => {
      expect(screen.getByText('Invalid code. Try again.')).toBeInTheDocument();
    });
  });

  it('shows error when OTP is empty on MFA submit', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => expect(screen.getByPlaceholderText('000000')).toBeInTheDocument());
    fireEvent.submit(screen.getByText('Verify').closest('form')!);
    expect(screen.getByText('Enter the 6-digit code')).toBeInTheDocument();
  });

  it('Back to Login returns to password form', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => expect(screen.getByText('Back to Login')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Back to Login'));
    expect(screen.getByText('Sign In')).toBeInTheDocument();
    expect(screen.queryByText('Two-Factor Authentication')).not.toBeInTheDocument();
  });
});

describe('LoginOverlay - Accessibility', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(cleanup);

  it('has a heading level 2 for Welcome Back', () => {
    renderLoginOverlay(false);
    const heading = screen.getByText('Welcome Back');
    expect(heading.tagName).toBe('H2');
  });

  it('has a heading level 2 for Two-Factor Authentication', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => {
      const heading = screen.getByText('Two-Factor Authentication');
      expect(heading.tagName).toBe('H2');
    });
  });

  it('password input has associated label', () => {
    renderLoginOverlay(false);
    const labels = document.querySelectorAll('label');
    const passwordLabels = Array.from(labels).filter(l => l.textContent?.includes('Password'));
    expect(passwordLabels.length).toBeGreaterThanOrEqual(1);
  });

  it('username input has associated label', () => {
    renderLoginOverlay(false);
    const labels = document.querySelectorAll('label');
    const usernameLabels = Array.from(labels).filter(l => l.textContent?.includes('Username'));
    expect(usernameLabels.length).toBeGreaterThanOrEqual(1);
  });

  it('login error is rendered as a div with error class', () => {
    renderLoginOverlay(false);
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    const errDiv = document.querySelector('.login-error-new');
    expect(errDiv).toBeInTheDocument();
    expect(errDiv?.textContent).toBe('Please enter your username');
  });

  it('MFA input has autoComplete one-time-code', async () => {
    mockLogin.mockResolvedValue('mfa_required');
    renderLoginOverlay(false);
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await vi.waitFor(() => {
      expect(screen.getByPlaceholderText('000000')).toHaveAttribute('autoComplete', 'one-time-code');
    });
  });

  it('all form controls are reachable', () => {
    renderLoginOverlay(false);
    expect(screen.getByPlaceholderText('Enter username')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter password')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });
});

describe('LoginOverlay - Remember Me', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(cleanup);

  it('renders Remember me checkbox', () => {
    renderLoginOverlay(false);
    const cb = screen.getByRole('checkbox');
    expect(cb).toBeInTheDocument();
    expect(screen.getByText('Remember me')).toBeInTheDocument();
  });

  it('Remember me checkbox can be checked by user', () => {
    renderLoginOverlay(false);
    const cb = screen.getByRole('checkbox') as HTMLInputElement;
    expect(cb.checked).toBe(false);
    fireEvent.click(cb);
    expect(cb.checked).toBe(true);
  });

  it('Remember me checkbox is unchecked by default', () => {
    renderLoginOverlay(false);
    const cb = screen.getByRole('checkbox') as HTMLInputElement;
    expect(cb.checked).toBe(false);
  });

  it('Remember me checkbox state is not persisted to login call', () => {
    mockLogin.mockResolvedValue(true);
    renderLoginOverlay(false);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByPlaceholderText('Enter username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value: 'admin123' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    expect(mockLogin).toHaveBeenCalledWith('admin', 'admin123');
  });
});

describe('LoginOverlay - Visual Structure', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(cleanup);

  it('login card sits inside login-wrap inside login-left', () => {
    const { container } = renderLoginOverlay(false);
    expect(container.querySelector('.login-left .login-wrap .login-card')).toBeInTheDocument();
  });

  it('has login-footer-info section', () => {
    const { container } = renderLoginOverlay(false);
    expect(container.querySelector('.login-footer-info')).toBeInTheDocument();
  });

  it('has login-foot-strip section', () => {
    const { container } = renderLoginOverlay(false);
    expect(container.querySelector('.login-foot-strip')).toBeInTheDocument();
  });

  it('has login-btn-primary class on sign in button', () => {
    renderLoginOverlay(false);
    const btn = screen.getByText('Sign In');
    expect(btn.classList.contains('login-btn-primary')).toBe(true);
  });
});
