import { asService } from '@/lib/db';
import { sendAlerts, type AlertRow } from './telegram';

const EVERY_MS = 60_000;

/** Takes the new alerts (each only once, even with several app instances) and sends them to Telegram. */
export async function runAlerts(token: string) {
  const rows = await asService((tx) => tx.q<AlertRow>('select * from app_private.take_alerts()'));
  return sendAlerts(rows, token, process.env.APP_URL);
}

/**
 * Checks once a minute inside the app server (self-hosted: no outside scheduler needed).
 * shortcut: an alert taken but not delivered (Telegram down) is not retried; the CRM bell still shows it. Add a retry queue if that matters.
 */
export function startAlerts(token: string) {
  const tick = () =>
    runAlerts(token)
      .then((n) => n && console.info(`alerts: ${n} sent`))
      .catch((e) => console.error('alerts: check failed', (e as Error).message));
  setTimeout(tick, 5_000).unref();
  setInterval(tick, EVERY_MS).unref();
}
