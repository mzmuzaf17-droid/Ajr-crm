'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Live screens (spec 7.5, AC-11 ≤ 10 s): re-render server data while the tab is visible. */
export function AutoRefresh({ seconds = 8 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
