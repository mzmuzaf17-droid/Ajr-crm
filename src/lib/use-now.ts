'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';

/** Current time for rendering, refreshed every `ms` (keeps render pure). */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const noop = () => () => {};
/** true after hydration (theme toggles etc.). */
export function useMounted(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
