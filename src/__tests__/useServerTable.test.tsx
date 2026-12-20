import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const calls: { url: string; method: string; body?: unknown }[] = [];
let serverRows: Record<string, unknown>[] = [];
let refuse = false;

vi.mock('@/lib/api-client', () => ({
  apiFetch: vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method || 'GET';
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (method === 'GET') return new Response(JSON.stringify(serverRows), { status: 200 });
    if (refuse) return new Response(JSON.stringify({ error: 'Only an administrator may delete.' }), { status: 403 });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }),
}));

import { useServerTable, MAX_RECORD_CHARS } from '@/hooks/useServerTable';

type Row = { id: string; name: string; tags?: string[] };
const SAMPLES: Row[] = [{ id: 'S-1', name: 'Sample one' }, { id: 'S-2', name: 'Sample two' }];

beforeEach(() => {
  calls.length = 0; serverRows = []; refuse = false; localStorage.clear();
});

const posts = () => calls.filter(c => c.method === 'POST').map(c => (c.body as { table: string; data: Row }));

describe('useServerTable', () => {
  it('loads rows from the server and decodes JSON columns', async () => {
    serverRows = [{ id: 'A', name: 'Alpha', tags: '["x","y"]' }];
    const { result } = renderHook(() => useServerTable<Row>('service_guides'));
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    expect(result.current.rows).toEqual([{ id: 'A', name: 'Alpha', tags: ['x', 'y'] }]);
  });

  it('never copies untouched sample rows up, but moves the user\'s own and edited rows once', async () => {
    localStorage.setItem('svc_guides', JSON.stringify([
      { id: 'S-1', name: 'Sample one' },          // untouched sample: skipped
      { id: 'S-2', name: 'Sample two (edited)' }, // edited sample: moved
      { id: 'U-1', name: 'Typed by staff' },      // user's own: moved
    ]));
    const { result } = renderHook(() => useServerTable<Row>('service_guides', { legacyKey: 'svc_guides', samples: SAMPLES }));
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    expect(posts().map(p => p.data.id).sort()).toEqual(['S-2', 'U-1']);
    expect(posts().every(p => p.table === 'service_guides')).toBe(true);
    expect(result.current.rows.map(r => r.id).sort()).toEqual(['S-2', 'U-1']);
    expect(localStorage.getItem('svc_guides__moved_to_db')).toBeTruthy();
    expect(localStorage.getItem('svc_guides')).toBeTruthy(); // old copy kept as a fallback
  });

  it('does not move anything when the server already has rows', async () => {
    serverRows = [{ id: 'A', name: 'Alpha' }];
    localStorage.setItem('svc_guides', JSON.stringify([{ id: 'U-1', name: 'Local' }]));
    const { result } = renderHook(() => useServerTable<Row>('service_guides', { legacyKey: 'svc_guides', samples: SAMPLES }));
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    expect(posts()).toEqual([]);
  });

  it('saves only changed rows and deletes removed ones', async () => {
    serverRows = [{ id: 'A', name: 'Alpha' }, { id: 'B', name: 'Beta' }];
    const { result } = renderHook(() => useServerTable<Row>('exploration_missions'));
    await waitFor(() => expect(result.current.rows.length).toBe(2));
    calls.length = 0;
    act(() => result.current.setRows(prev => [{ id: 'C', name: 'Gamma' }, ...prev.filter(r => r.id !== 'B').map(r => r.id === 'A' ? { ...r, name: 'Alpha 2' } : r)]));
    await waitFor(() => expect(calls.some(c => c.method === 'DELETE')).toBe(true));
    expect(posts().map(p => p.data.id).sort()).toEqual(['A', 'C']);
    expect(calls.find(c => c.method === 'DELETE')?.url).toBe('/api/data?table=exploration_missions&id=B');
  });

  it('shows a refused save and reloads the truth from the server', async () => {
    serverRows = [{ id: 'A', name: 'Alpha' }];
    const { result } = renderHook(() => useServerTable<Row>('service_complaints'));
    await waitFor(() => expect(result.current.rows.length).toBe(1));
    refuse = true;
    act(() => result.current.setRows([]));
    await waitFor(() => expect(result.current.error).toBe('Only an administrator may delete.'));
    await waitFor(() => expect(result.current.rows.map(r => r.id)).toEqual(['A']));
  });

  it('treats a 200 answer that saved nothing as a refusal', async () => {
    const { apiFetch } = await import('@/lib/api-client');
    const { result } = renderHook(() => useServerTable<Row>('service_guides'));
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    vi.mocked(apiFetch).mockImplementationOnce(async () => new Response(JSON.stringify({ success: false, saved: 0 }), { status: 200 }));
    act(() => result.current.setRows([{ id: 'G-1', name: 'New guide' }]));
    await waitFor(() => expect(result.current.error).toBe('The record could not be saved.'));
    await waitFor(() => expect(result.current.rows).toEqual([]));
  });

  it('refuses a record too large for the database', async () => {
    const { result } = renderHook(() => useServerTable<Row>('exploration_media'));
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    act(() => result.current.setRows([{ id: 'M', name: 'x'.repeat(MAX_RECORD_CHARS + 10) }]));
    await waitFor(() => expect(result.current.error).toMatch(/too large/));
    expect(posts()).toEqual([]);
  });
});
