import { createHmac } from 'node:crypto';

export type WebhookJob = { webhook_id: string; event: string; data: Record<string, unknown> };
export type Target = { url: string; secret: string };

/** Receiver checks: hex HMAC-SHA256 of the raw body with the secret, in X-Ajr-Signature as "sha256=<hex>". */
export const sign = (body: string, secret: string) =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

/** Sends one webhook job; a missing (deleted / off) target is skipped, a non-2xx answer throws so the outbox retries. */
export async function sendWebhook(job: WebhookJob, target: Target | undefined, send: typeof fetch = fetch) {
  if (!target) return;
  const body = JSON.stringify({ event: job.event, data: job.data, sent_at: new Date().toISOString() });
  const res = await send(target.url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-ajr-event': job.event,
      'x-ajr-signature': sign(body, target.secret),
    },
    body,
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status < 200 || res.status >= 300) throw new Error(`webhook ${res.status}`);
}
