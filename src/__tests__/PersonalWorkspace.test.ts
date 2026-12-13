import { describe, it, expect } from 'vitest';
import {
  readWorkspace, toggleFavourite, recordViewed, saveLayout, restoreDefaultLayout,
  setActiveLayout, type StorageLike,
} from '@/lib/personal-workspace';

function mem(): StorageLike & { _m: Map<string, string> } {
  const m = new Map<string, string>();
  return {
    _m: m,
    getItem: k => (m.has(k) ? m.get(k)! : null),
    setItem: (k, v) => { m.set(k, v); },
  };
}

describe('personal workspace', () => {
  it('starts empty and persists per user', () => {
    const s = mem();
    expect(readWorkspace('alice', s).favourites).toEqual([]);
    toggleFavourite('alice', 'finance', s);
    expect(readWorkspace('alice', s).favourites).toContain('finance');
    // Other users are unaffected.
    expect(readWorkspace('bob', s).favourites).toEqual([]);
  });

  it('toggles favourites on and off', () => {
    const s = mem();
    toggleFavourite('u', 'hr', s);
    expect(readWorkspace('u', s).favourites).toEqual(['hr']);
    toggleFavourite('u', 'hr', s);
    expect(readWorkspace('u', s).favourites).toEqual([]);
  });

  it('records recently viewed, de-duplicates and caps the history', () => {
    const s = mem();
    for (let i = 0; i < 20; i++) recordViewed('u', { id: 'r' + i, module: 'fin', title: 'R' + i }, s);
    // re-viewing an existing id moves it to front without duplicating
    recordViewed('u', { id: 'r19', module: 'fin', title: 'R19' }, s);
    const recent = readWorkspace('u', s).recentlyViewed;
    expect(recent.length).toBeLessThanOrEqual(12);
    expect(recent[0].id).toBe('r19');
    expect(recent.filter(r => r.id === 'r19')).toHaveLength(1);
  });

  it('saves named layouts and marks them active; restoreDefault clears them', () => {
    const s = mem();
    saveLayout('u', 'focus', ['kpi', 'pending'], s);
    let ws = readWorkspace('u', s);
    expect(ws.layouts.focus).toEqual(['kpi', 'pending']);
    expect(ws.activeLayout).toBe('focus');

    saveLayout('u', 'compact', ['kpi'], s);
    setActiveLayout('u', 'focus', s);
    expect(readWorkspace('u', s).activeLayout).toBe('focus');

    restoreDefaultLayout('u', s);
    ws = readWorkspace('u', s);
    expect(ws.layouts).toEqual({});
    expect(ws.activeLayout).toBe('default');
  });

  it('never throws on malformed stored data', () => {
    const s = mem();
    s.setItem('fac_workspace_u', '{not json');
    expect(() => readWorkspace('u', s)).not.toThrow();
    expect(readWorkspace('u', s).favourites).toEqual([]);
  });
});
