import { sendAlert, sendDigest, type AlertRow, type Digest } from '@/features/alerts/telegram';
import { sendWebhook, type Target, type WebhookJob } from '@/features/webhooks/send';
import { asService } from '@/lib/db';

type Job = { id: string; kind: string; payload: unknown };
export type Handlers = Record<string, (payload: unknown) => Promise<void>>;

/** One pass: take due jobs (leased, so several app instances never run the same job), run each, mark done or failed. */
export async function runJobs(handlers: Handlers): Promise<{ done: number; failed: number }> {
  const jobs = await asService((tx) => tx.q<Job>('select id, kind, payload from app_private.outbox_take(20)'));
  let done = 0;
  for (const j of jobs) {
    try {
      const run = handlers[j.kind];
      if (!run) throw new Error(`no handler for ${j.kind}`);
      await run(j.payload);
      await asService((tx) => tx.q('select app_private.outbox_done($1)', [j.id]));
      done++;
    } catch (e) {
      await asService((tx) => tx.q('select app_private.outbox_fail($1, $2)', [j.id, (e as Error).message]));
    }
  }
  return { done, failed: jobs.length - done };
}

const EVERY_MS = 15_000;

/**
 * The worker loop inside the app server (self-hosted: no outside scheduler or Redis).
 * shortcut: runs in the Next.js process; move it to its own container when jobs get slow or many.
 */
export function startWorker(env: NodeJS.ProcessEnv = process.env) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const handlers: Handlers = {};
  if (token) {
    handlers['telegram.alert'] = (p) => sendAlert(p as AlertRow, token, env.APP_URL);
    handlers['telegram.digest'] = (p) => sendDigest(p as Digest, token, env.APP_URL);
  }
  handlers['webhook.send'] = async (p) => {
    const job = p as WebhookJob;
    const [target] = await asService((tx) =>
      tx.q<Target>('select url, secret from app_private.webhook_target($1)', [job.webhook_id]),
    );
    await sendWebhook(job, target);
  };
  const tick = async () => {
    try {
      // Producers: only what has a handler goes into the outbox.
      if (token) await asService((tx) => tx.q('select app_private.enqueue_alerts(), app_private.enqueue_digests()'));
      const r = await runJobs(handlers);
      if (r.done || r.failed) console.info(`jobs: ${r.done} done, ${r.failed} failed`);
    } catch (e) {
      console.error('jobs: tick failed', (e as Error).message);
    }
  };
  setTimeout(tick, 5_000).unref();
  setInterval(tick, EVERY_MS).unref();
}
