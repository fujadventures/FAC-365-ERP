'use client';
import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import { apiJson } from '@/lib/api-client';

/** Keep existing IDs and local recovery copies. Never overwrite a newer server record with a browser snapshot. */
export function useFinanceWorkflow<T extends { id: string }>(kind: 'requests' | 'procurement', key: string) {
  const readLocal = (): T[] => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } };
  const [rows, setRows] = useState<T[]>(readLocal);
  const current = useRef(rows), versions = useRef(new Map<string, number>()), known = useRef(new Map<string, string>());
  const [error, setError] = useState(''), [ready, setReady] = useState(false);
  const queue = useRef(Promise.resolve());
  const endpoint = '/api/finance/workflow?kind=' + kind;
  const refresh = useCallback(async () => {
    try {
      const remote = await apiJson<(T & { _version?: number })[]>(endpoint);
      if (!Array.isArray(remote) || remote.some(r=>!r.id || typeof (r as unknown as {status:unknown}).status !== 'string')) throw new Error('Invalid server response');
      const local = readLocal();
      const byId = new Map(remote.map(r => [r.id, r]));
      const merged = [...remote, ...local.filter(r => !byId.has(r.id))];
      for (const r of remote) { versions.current.set(r.id, r._version || 0); known.current.set(r.id, JSON.stringify(r)); }
      current.current = merged; setRows(merged); setReady(true);
      localStorage.setItem(key, JSON.stringify(merged));
      const legacy = local.filter(r => !byId.has(r.id));
      for (const record of legacy) {
        const saved = await apiJson<T & { _version: number }>(endpoint, { method: 'POST', body: JSON.stringify({ data: record, version: 0, migrate: true }) });
        versions.current.set(saved.id, saved._version); known.current.set(saved.id, JSON.stringify(saved));
      }
      setError('');
    } catch (e) { setError((e as Error).message + ' Local recovery copies are retained; unconfirmed changes are not server approvals.'); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, key]);
  useEffect(() => { void refresh(); const onFocus=()=>void refresh();window.addEventListener('focus',onFocus);window.addEventListener('fac:refresh',onFocus);return()=>{window.removeEventListener('focus',onFocus);window.removeEventListener('fac:refresh',onFocus);}; }, [refresh]);
  const set = useCallback((action: SetStateAction<T[]>) => {
    const proposed = typeof action === 'function' ? action(current.current) : action;
    const next=proposed.map(row=>versions.current.has(row.id)||((row as T&{_clientToken?:string})._clientToken)?row:{...row,_clientToken:crypto.randomUUID()});
    current.current = next; setRows(next); localStorage.setItem(key, JSON.stringify(next));
    queue.current = queue.current.catch(() => {}).then(async () => {
      for (const row of next) {
        if (known.current.get(row.id) === JSON.stringify(row)) continue;
        const saved = await apiJson<T & { _version: number }>(endpoint, { method: 'POST', body: JSON.stringify({ data: row, version: versions.current.get(row.id) || 0 }) });
        versions.current.set(saved.id, saved._version); known.current.set(saved.id, JSON.stringify(saved));
        current.current=current.current.map(r=>r.id===row.id?saved:r);setRows(current.current);localStorage.setItem(key,JSON.stringify(current.current));
      }
      setError('');
      window.dispatchEvent(new Event('finance-records-changed'));
    }).catch(async e => {
      setError((e as Error).message + ' Unsaved changes remain in the browser recovery copy.');
      try{
        const remote=await apiJson<(T&{_version?:number})[]>(endpoint);
        if(Array.isArray(remote)&&remote.every(r=>r.id&&typeof (r as unknown as {status:unknown}).status==='string')){
          current.current=remote;setRows(remote);
          for(const r of remote){versions.current.set(r.id,r._version||0);known.current.set(r.id,JSON.stringify(r));}
        }
      }catch{}
    });
  }, [endpoint, key]);
  return { rows, setRows: set, error, ready, refresh };
}
