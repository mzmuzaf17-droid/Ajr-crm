import * as Sentry from '@sentry/nextjs';
import { scrubEvent } from '@/lib/sentry-scrub';

export async function register() {
  // Telegram alerts (30 minutes, 3 days): only in the Node server and only with a bot token.
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (process.env.NEXT_RUNTIME === 'nodejs' && token) (await import('@/features/alerts/run')).startAlerts(token);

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
