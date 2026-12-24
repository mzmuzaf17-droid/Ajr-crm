'use client';
import { useCallback, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const read = (key: string) => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};

/** A small choice remembered in this browser tab (null on the server and when the storage is blocked). */
export function useSessionValue(key: string): [string | null, (value: string) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const set = useCallback(
    (next: string) => {
      try {
        sessionStorage.setItem(key, next);
      } catch {
        return;
      }
      for (const fn of listeners) fn();
    },
    [key],
  );
  return [value, set];
}
