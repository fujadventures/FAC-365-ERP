'use client';

/**
 * Shared authenticated fetch for the ERP SPA.
 * Mirrors the token/csrf convention used inside ERPContext:
 *   localStorage.erp_api_token  -> Authorization: Bearer <token>
 *   localStorage.erp_api_csrf   -> X-CSRF-Token on mutations
 */
let _token = '';
let _csrf = '';

export function getApiToken(): string {
  if (_token) return _token;
  try { _token = localStorage.getItem('erp_api_token') || ''; } catch { /* SSR */ }
  return _token;
}

export function getApiCsrf(): string {
  if (_csrf) return _csrf;
  try { _csrf = localStorage.getItem('erp_api_csrf') || ''; } catch { /* SSR */ }
  return _csrf;
}

export function setApiTokens(token: string, csrf: string): void {
  _token = token || '';
  _csrf = csrf || '';
  try {
    if (token) localStorage.setItem('erp_api_token', token);
    if (csrf) localStorage.setItem('erp_api_csrf', csrf);
  } catch { /* SSR */ }
}

/* While the page is closing, a change must finish without it: keepalive lets the browser send it after the page is gone. */
let leaving = false;
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { leaving = true; });
  window.addEventListener('pageshow', () => { leaving = false; });
}

export function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  const token = getApiToken();
  const method = (init?.method || 'GET').toUpperCase();
  const needsCsrf = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  // Never set a JSON content-type for multipart uploads: the browser must add
  // its own boundary, otherwise the server cannot parse the form.
  const isForm = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  return fetch(url, {
    ...init,
    ...(leaving && needsCsrf ? { keepalive: true } : {}),
    headers: {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(needsCsrf && getApiCsrf() ? { 'X-CSRF-Token': getApiCsrf() } : {}),
    },
  } as RequestInit);
}

export async function apiJson<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (data && (data.error || data.message)) || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}