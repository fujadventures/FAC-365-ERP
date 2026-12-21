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

/* The sign-in screen asks the server for nothing until the person signs in:
   it no longer fetches a list of accounts. */
function mockDirectory() {
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) } as never);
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
  await screen.findByRole('heading', { name: 'Sign in' });
  return view;
}

const typeUser = (username: string) =>
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: username } });
const typePassword = (value: string) =>
  fireEvent.change(screen.getByPlaceholderText('Enter your password'), { target: { value } });

describe('LoginOverlay - Rendering', () => {
  beforeEach(() => { vi.clearAllMocks(); mockDirectory(); });
  afterEach(cleanup);

  it('renders the login overlay when not logged in', async () => {
    const { container } = await renderLogin();
    expect(container.querySelector('.fac-login')).toBeInTheDocument();
  });

  it('shows the "Sign in" heading', async () => {
    await renderLogin();
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('shows the sign-in subtitle', async () => {
    await renderLogin();
    expect(screen.getByText('Use your Centre account to continue.')).toBeInTheDocument();
  });

  it('asks for a typed username instead of listing accounts', async () => {
    await renderLogin();
    const box = screen.getByLabelText('Username');
    expect(box.tagName).toBe('INPUT');
    expect(box).toHaveAttribute('autoComplete', 'username');
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('does not ask the server for a list of accounts', async () => {
    await renderLogin();
    const calls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.map(c => String(c[0]));
    expect(calls.some(url => url.includes('login-users'))).toBe(false);
    expect(screen.queryByText('Super Admin')).not.toBeInTheDocument();
  });

  it('does not print the shared password on the sign-in card', async () => {
    await renderLogin();
    expect(screen.queryByText(/Default password/i)).not.toBeInTheDocument();
  });

  it('renders password input', async () => {
    await renderLogin();
    expect(screen.getByPlaceholderText('Enter your password')).toHaveAttribute('type', 'password');
  });

  it('renders "Remember me" checkbox', async () => {
    await renderLogin();
    expect(screen.getByText('Remember me')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });

  it('renders Sign in as a submit button', async () => {
    await renderLogin();
    const btn = screen.getByRole('button', { name: 'Sign in' });
    expect(btn).toHaveAttribute('type', 'submit');
  });

  it('renders the authorised-staff notice', async () => {
    await renderLogin();
    expect(screen.getByText('Authorised Centre staff only')).toBeInTheDocument();
  });

  it('does not show the app layout before signing in', async () => {
    const { container } = await renderLogin();
    expect(container.querySelector('.fac-login')).toBeInTheDocument();
  });
});

describe('LoginOverlay - Form Validation', () => {
  beforeEach(() => { vi.clearAllMocks(); mockDirectory(); });
  afterEach(cleanup);

  it('shows an error when no username is typed', async () => {
    await renderLogin();
    typePassword('pass123');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your username.')).toBeInTheDocument();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('shows an error when the password is missing', async () => {
    await renderLogin();
    typeUser('admin');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your password.')).toBeInTheDocument();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('calls login with the typed username, trimmed, and the typed password', async () => {
    mockLogin.mockResolvedValue(true);
    await renderLogin();
    typeUser('  manager1 ');
    typePassword('pass123');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith('manager1', 'pass123'));
  });

  it('shows an error when login returns false', async () => {
    mockLogin.mockResolvedValue(false);
    await renderLogin();
    typeUser('admin');
    typePassword('wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('The user or password is not correct.')).toBeInTheDocument();
  });

  it('clears the error after a failed attempt is corrected', async () => {
    mockLogin.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await renderLogin();
    typeUser('admin');
    typePassword('wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText('The user or password is not correct.');
    typePassword('right');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.queryByText('The user or password is not correct.')).not.toBeInTheDocument());
  });

  it('disables the submit while the async login is running', async () => {
    let resolveLogin: (value: boolean) => void = () => {};
    mockLogin.mockReturnValue(new Promise<boolean>(resolve => { resolveLogin = resolve; }));
    await renderLogin();
    typeUser('admin');
    typePassword('pass123');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(mockLogin).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(mockLogin).toHaveBeenCalledTimes(1);
    resolveLogin(true);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).not.toBeDisabled());
  });

  it('works when the network is offline before sign-in', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('offline')) as never;
    (useERP as ReturnType<typeof vi.fn>).mockReturnValue(createMockContext());
    render(<ClientApp />);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toBeInTheDocument();
  });
});

describe('LoginOverlay - MFA Flow', () => {
  beforeEach(() => { vi.clearAllMocks(); mockDirectory(); });
  afterEach(cleanup);

  async function toMfa() {
    mockLogin.mockResolvedValue('mfa_required');
    await renderLogin();
    typeUser('admin');
    typePassword('pass123');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('heading', { name: /Two-step verification/i });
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
    expect(await screen.findByText('The code is not correct. Try again.')).toBeInTheDocument();
  });

  it('refuses to send an empty code', async () => {
    await toMfa();
    fireEvent.click(screen.getByText('Verify'));
    expect(await screen.findByText('Enter the 6-digit code.')).toBeInTheDocument();
    expect(mockConfirmMfa).not.toHaveBeenCalled();
  });

  it('returns to the password form', async () => {
    await toMfa();
    fireEvent.click(screen.getByText(/Back to sign in/i));
    expect(await screen.findByPlaceholderText('Enter your password')).toBeInTheDocument();
  });
});
