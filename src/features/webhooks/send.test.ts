import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { sendWebhook } from './send';

const job = { webhook_id: 'w', event: 'lead.created', data: { lead_id: 'l1' } };
const target = { url: 'https://x.uz/h', secret: 'k'.repeat(20) };

describe('sendWebhook', () => {
  it('posts JSON signed with HMAC-SHA256 of the body', async () => {
    const send = vi.fn(async () => new Response(null, { status: 204 }));
    await sendWebhook(job, target, send);
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(url).toBe('https://x.uz/h');
    expect(JSON.parse(init.body as string)).toMatchObject({ event: 'lead.created', data: { lead_id: 'l1' } });
    expect(headers['x-ajr-signature']).toBe(
      `sha256=${createHmac('sha256', target.secret)
        .update(init.body as string)
        .digest('hex')}`,
    );
  });

  it('throws on a non-2xx answer (retry); skips a missing target', async () => {
    await expect(sendWebhook(job, target, async () => new Response(null, { status: 500 }))).rejects.toThrow(
      'webhook 500',
    );
    const send = vi.fn();
    await sendWebhook(job, undefined, send);
    expect(send).not.toHaveBeenCalled();
  });
});
