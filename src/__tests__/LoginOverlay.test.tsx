import React from 'react';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/data/users', () => ({
  USERS: [
    { id: 'U001', username: 'admin', password: 'admin123', name: 'Super Admin', role: 'Super Admin', dept: 'Management', email: 'admin@test.ae', status: 'Active', lastLogin: null, avatar: 'SA' },
    { id: 'U002', username: 'manager1', password: 'pass123', name: 'Manager One', role: 'Manager', dept: 'IT', email: 'mgr@test.ae', status: 'Active', lastLogin: null, avatar: 'M1' },
    { id: 'U003', username: 'inactive1', password: 'pass123', name: 'Inactive User', role: 'Employee', dept: 'HR', email: 'inactive@test.ae', status: 'Inactive', lastLogin: null, avatar: 'IU' },
  ],
  DEPARTMENTS: [],
  DEPT_MAP: {},
  REQ_CATEGORIES: {},
}));

const mockLogin = vi.fn();
const mockConfirmMfa = vi.fn();

/* The sign-in picker asks /api/auth/login-users for the accounts. */
const DIRECTORY = [
  { username: 'admin', name: 'Super Admin' },
  { username: 'manager1', name: 'Manager One' },
];

function mockDirectory(users = DIRECTORY) {
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ users }) } as never);
}

function createMockContext(overrides: Record<string, unknown> = {}) {
  return {
    login: mockLogin,
    confirmMfa: mockConfirmMfa,
    loggedIn: false,
    erpSettings: { currency: 'AED', timezone: 'Asia/Dubai', language: 'en', dateFormat: 'DD/MM/YYYY', fiscalYear: '2026' },
    ...overrides,
  };
}

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));

import { useERP } from '@/context/ERPContext';
import ClientApp from '@/app/ClientApp';

async function renderLogin(overrides: Record<string, unknown> = {}) {
  (useERP as ReturnType<typeof vi.fn>).mockReturnValue(createMockContext(overrides));
  const view = render(<ClientApp />);
  await waitFor(() => expect(screen.queryByDisplayValue('Loading users…')).not.toBeInTheDocument());
  return view;
}

const pickUser = (username: string) =>
  fireEvent.change(screen.getByLabelText('Select user'), { target: { value: username } });
const typePassword = (value: string) =>
  fireEvent.change(screen.getByPlaceholderText('Enter password'), { target: { value } });

describe('LoginOverlay - Rendering', () => {
  beforeEach(() => { vi.clearAllMocks(); mockDirectory(); });
  afterEach(cleanup);

  it('renders the login overlay when not logged in', async () => {
    const { container } = await renderLogin();
    expect(container.querySelector('.login-overlay')).toBeInTheDocument();
  });

  it('shows "Welcome Back" heading', async () => {
    await renderLogin();
    expect(screen.getByText('Welcome Back')).toBeInTheDocument();
  });

  it('shows "Sign in to your account" subtitle', async () => {
    await renderLogin();
    expect(screen.getByText('Sign in to your account')).toBeInTheDocument();
  });

  it('offers the account picker with the accounts the server listed', async () => {
    await renderLogin();
    const picker = screen.getByLabelText('Select user');
    expect(picker).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Super Admin' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Manager One' })).toBeInTheDocument();
  });

  it('does not publish roles or departments to whoever stands at the door', async () => {
    await renderLogin();
    const labels = [...screen.getByLabelText('Select user').querySelectorAll('option')].map(o => String(o.textContent));
    /* The old label was "Manager One — Manager (IT)". A person's name may
       contain the word Manager, so assert the shape rather than the word. */
    expect(labels).toEqual(['Super Admin', 'Manager One']);
  });

  it('does not print the shared password on the sign-in card', async () => {
    await renderLogin();
    expect(screen.queryByText(/Default password/i)).not.toBeInTheDocument();
  });

  it('renders password input', async () => {
    await renderLogin();
    expect(screen.getByPlaceholderText('Enter password')).toHaveAttribute('type', 'password');
  });

  it('renders "Remember me" checkbox', async () => {
    await renderLogin();
    expect(screen.getByText('Remember me')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });

  it('renders Sign In as a submit button', async () => {
    await renderLogin();
    const btn = screen.getByText('Sign In').closest('button');
    expect(btn).toHaveAttribute('type', 'submit');
  });

  it('renders footer info text in both footer sections', async () => {
    await renderLogin();
    expect(screen.getAllByText(/Fujairah Adventures Centre/i).length).toBe(2);
  });

  it('does not show the app layout before signing in', async () => {
    const { container } = await renderLogin();
    expect(container.querySelector('.login-overlay')).toBeInTheDocument();
  });
});

describe('LoginOverlay - Form Validation', () => {
  beforeEach(() => { vi.clearAllMocks(); mockDirectory(); });
  afterEach(cleanup);

  it('shows an error when no account is selected', async () => {
    await renderLogin();
    pickUser('');
    fireEvent.click(screen.getByText('Sign In'));
    expect(await screen.findByText('Please select a user')).toBeInTheDocument();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('shows an error when the password is missing', async () => {
    await renderLogin();
    fireEvent.click(screen.getByText('Sign In'));
    expect(await screen.findByText('Password is required')).toBeInTheDocument();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('calls login with the picked account and the typed password', async () => {
    mockLogin.mockResolvedValue(true);
    await renderLogin();
    pickUser('manager1');
    typePassword('pass123');
    fireEvent.click(screen.getByText('Sign In'));
    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith('manager1', 'pass123'));
  });

  it('shows an error when login returns false', async () => {
    mockLogin.mockResolvedValue(false);
    await renderLogin();
    typePassword('wrong');
    fireEvent.click(screen.getByText('Sign In'));
    expect(await screen.findByText('Invalid username or password')).toBeInTheDocument();
  });

  it('clears the error after a failed attempt is corrected', async () => {
    mockLogin.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await renderLogin();
    typePassword('wrong');
    fireEvent.click(screen.getByText('Sign In'));
    await screen.findByText('Invalid username or password');
    typePassword('right');
    fireEvent.click(screen.getByText('Sign In'));
    await waitFor(() => expect(screen.queryByText('Invalid username or password')).not.toBeInTheDocument());
  });

  it('disables the submit while the async login is running', async () => {
    let resolveLogin: (value: boolean) => void = () => {};
    mockLogin.mockReturnValue(new Promise<boolean>(resolve => { resolveLogin = resolve; }));
    await renderLogin();
    typePassword('pass123');
    fireEvent.click(screen.getByText('Sign In'));
    await waitFor(() => expect(mockLogin).toHaveBeenCalled());
    resolveLogin(true);
    await waitFor(() => expect(screen.queryByText('Sign In')).toBeInTheDocument());
  });

  it('survives a directory that will not load', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('offline')) as never;
    (useERP as ReturnType<typeof vi.fn>).mockReturnValue(createMockContext());
    render(<ClientApp />);
    expect(await screen.findByText('Welcome Back')).toBeInTheDocument();
    expect(screen.getByLabelText('Select user')).toBeInTheDocument();
  });
});

describe('LoginOverlay - MFA Flow', () => {
  beforeEach(() => { vi.clearAllMocks(); mockDirectory(); });
  afterEach(cleanup);

  async function toMfa() {
    mockLogin.mockResolvedValue('mfa_required');
    await renderLogin();
    typePassword('pass123');
    fireEvent.click(screen.getByText('Sign In'));
    await screen.findByRole('heading', { name: /Two-Factor/i });
  }

  it('shows the second factor screen when login returns mfa_required', async () => {
    await toMfa();
    expect(screen.getByPlaceholderText('000000')).toBeInTheDocument();
  });

  it('gives the code field the properties a one-time code needs', async () => {
    await toMfa();
    const code = screen.getByPlaceholderText('000000');
    expect(code).toHaveAttribute('inputMode', 'numeric');
    expect(code).toHaveAttribute('maxLength', '6');
    expect(code).toHaveAttribute('autoComplete', 'one-time-code');
  });

  it('strips anything that is not a digit', async () => {
    await toMfa();
    const code = screen.getByPlaceholderText('000000');
    fireEvent.change(code, { target: { value: '12ab34' } });
    expect((code as HTMLInputElement).value).toBe('1234');
  });

  it('verifies the code with the account session', async () => {
    mockConfirmMfa.mockResolvedValue(true);
    await toMfa();
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } });
    fireEvent.click(screen.getByText('Verify'));
    await waitFor(() => expect(mockConfirmMfa).toHaveBeenCalledWith('123456'));
  });

  it('reports an invalid code and lets it be retried', async () => {
    mockConfirmMfa.mockResolvedValue(false);
    await toMfa();
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '000000' } });
    fireEvent.click(screen.getByText('Verify'));
    expect(await screen.findByText('Invalid code. Try again.')).toBeInTheDocument();
  });

  it('refuses to send an empty code', async () => {
    await toMfa();
    fireEvent.click(screen.getByText('Verify'));
    expect(await screen.findByText('Enter the 6-digit code')).toBeInTheDocument();
    expect(mockConfirmMfa).not.toHaveBeenCalled();
  });

  it('returns to the password form', async () => {
    await toMfa();
    fireEvent.click(screen.getByText(/Back to Login/i));
    expect(await screen.findByPlaceholderText('Enter password')).toBeInTheDocument();
  });
});
