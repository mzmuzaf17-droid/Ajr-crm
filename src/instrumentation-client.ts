import { scrubEvent } from '@/lib/sentry-scrub';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
// The Sentry SDK is ~150 KB gzipped: load it only when a DSN is set, and after the page, so it never slows the first load.
if (dsn) {
  void import('@sentry/nextjs').then((Sentry) =>
    Sentry.init({ dsn, dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false }, tracesSampleRate: 0, beforeSend: (e) => scrubEvent(e) }),
  );
}
