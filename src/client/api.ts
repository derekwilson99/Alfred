import { useCallback, useEffect, useRef, useState } from 'react';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, ...(body !== undefined && { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
    });
  } catch {
    throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && path !== '/me' && path !== '/login') window.dispatchEvent(new Event('signed-out'));
    throw new ApiError(res.status, data?.error ?? 'Something went wrong. Please try again.');
  }
  return data as T;
}

const REFRESH_MS = 20_000;

/** Loads a path and keeps it fresh, since other people in the household may be editing too. */
export function useApi<T>(path: string) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const request = ++latest.current;
    try {
      const data = await api<T>('GET', path);
      if (request === latest.current) setState({ data });
    } catch (e) {
      // Keep showing what we have; a failed background refresh shouldn't blank the page.
      if (request === latest.current) setState((s) => ({ ...s, error: (e as Error).message }));
    }
  }, [path]);
  useEffect(() => {
    void reload();
    const refresh = () => { if (document.visibilityState === 'visible') void reload(); };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      latest.current++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [reload]);
  const setData = (data: T) => { latest.current++; setState({ data }); };
  return { ...state, reload, setData };
}

/** Runs an action once at a time and holds its error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const run = async (action: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try { await action(); } catch (e) { setError((e as Error).message); } finally { running.current = false; setBusy(false); }
  };
  return { busy, error, run, setError };
}
