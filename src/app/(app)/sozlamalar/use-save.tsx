'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

type Result = { ok: true; data?: unknown } | { ok: false; error: string };

export function useSave() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = (fn: () => Promise<Result>, after?: (r: Result & { ok: true }) => void) => {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) return setError(r.error);
      after?.(r);
      router.refresh();
    });
  };
  return { pending, error, save, clear: () => setError(null) };
}

export function Err({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm font-semibold text-danger">
      {error}
    </p>
  ) : null;
}
