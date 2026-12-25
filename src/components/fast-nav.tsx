'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { pageHref } from '@/lib/page-href';

/** The mouse rests on a link this long before its page is asked for: passing over a list asks for nothing. */
const REST_MS = 60;
/** A page that comes sooner needs no line at the top. */
const LINE_AFTER_MS = 120;
const GIVE_UP_MS = 12_000;
/** The pages of the daily work, made ready once when the CRM is opened. */
const DAILY = ['/', '/lidlar', '/vazifalar'];
const DAILY_AFTER_MS = 1000;

/** `kind` is an enum the router does not export; "full" brings the data of a page, not only its outline. */
export const FULL = { kind: 'full' } as unknown as Parameters<ReturnType<typeof useRouter>['prefetch']>[1];

const linkOf = (e: Event) =>
  e.target instanceof Element ? e.target.closest<HTMLElement>('a[href], [data-page-href]') : null;
const hrefOf = (el: HTMLElement) =>
  el.hasAttribute('download') || (el instanceof HTMLAnchorElement && el.target && el.target !== '_self')
    ? null
    : pageHref(el.dataset.pageHref ?? (el as HTMLAnchorElement).href, window.location.href);

/**
 * U35: pages open at once. The page under the mouse (or finger) is fetched before the click, for every link of the
 * CRM; when it still takes a moment, a thin line at the top says that the click was heard.
 */
export function FastNav({ daily = DAILY }: { daily?: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [from, setFrom] = useState<string | null>(null);
  const here = `${pathname}?${search}`;
  const now = useRef(here);
  useEffect(() => {
    now.current = here;
  }, [here]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      for (const href of daily) if (href !== window.location.pathname) router.prefetch(href, FULL);
    }, DAILY_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [router, daily]);

  useEffect(() => {
    let rest = 0;
    let line = 0;
    let stop = 0;
    let resting: HTMLElement | null = null;
    const fetchPage = (el: HTMLElement) => {
      const href = hrefOf(el);
      if (href) router.prefetch(href, FULL);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const el = linkOf(e);
      if (el === resting) return;
      resting = el;
      window.clearTimeout(rest);
      if (el) rest = window.setTimeout(() => fetchPage(el), REST_MS);
    };
    const down = (e: PointerEvent) => {
      const el = e.button === 0 ? linkOf(e) : null;
      if (!el) return;
      window.clearTimeout(rest);
      fetchPage(el);
    };
    const show = () => {
      window.clearTimeout(line);
      window.clearTimeout(stop);
      const start = now.current;
      line = window.setTimeout(() => {
        if (now.current === start) setFrom(start);
      }, LINE_AFTER_MS);
      stop = window.setTimeout(() => setFrom(null), GIVE_UP_MS);
    };
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const el = linkOf(e);
      if (el instanceof HTMLAnchorElement && hrefOf(el)) show();
    };
    const submit = (e: SubmitEvent) => {
      if (e.target instanceof HTMLFormElement && e.target.method === 'get' && e.target.hasAttribute('action')) show();
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', down);
    document.addEventListener('click', click);
    document.addEventListener('submit', submit);
    return () => {
      window.clearTimeout(rest);
      window.clearTimeout(line);
      window.clearTimeout(stop);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('click', click);
      document.removeEventListener('submit', submit);
    };
  }, [router]);

  return from === here ? <div data-nav-line aria-hidden className="ajr-nav-line print:hidden" /> : null;
}
