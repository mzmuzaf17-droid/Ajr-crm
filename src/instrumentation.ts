import * as Sentry from '@sentry/nextjs';
import { scrubEvent } from '@/lib/sentry-scrub';

export async function register() {
  // Background jobs (outbox): Telegram alerts and later steps; only in the Node server.
  if (process.env.NEXT_RUNTIME === 'nodejs') (await import('@/features/jobs/worker')).startWorker();

  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return; // Not configured: no-op.
  Sentry.init({
    dsn,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    tracesSampleRate: 0,
    beforeSend: (e) => scrubEvent(e),
    beforeSendTransaction: () => null,
  });
}

export const onRequestError = Sentry.captureRequestError;
