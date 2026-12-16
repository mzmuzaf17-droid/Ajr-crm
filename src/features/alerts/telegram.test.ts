import { describe, expect, it, vi } from 'vitest';
import { alertText, sendAlert, type AlertRow } from './telegram';

const row: AlertRow = {
  kind: 'response',
  lead_id: 'abc',
  chat_id: '111',
  operator_name: null,
  room_name: '1-xona',
  late_since: '2026-12-14T05:00:00Z',
};

describe('Telegram alerts', () => {
  it('says what is late, in Tashkent time, with a link and no customer data', () => {
    expect(alertText(row, 'https://crm.example/')).toBe(
      '⏰ Yangi lidga belgilangan vaqtda qo‘ng‘iroq qilinmadi (keldi: 14.12, 10:00).\nOperator: biriktirilmagan · 1-xona\nhttps://crm.example/lid/abc',
    );
    expect(alertText({ ...row, kind: 'callback', operator_name: 'Dilnoza' }, undefined)).toBe(
      '⚠️ Qayta qo‘ng‘iroq belgilangan muddatda bajarilmadi (vaqti: 14.12, 10:00).\nOperator: Dilnoza · 1-xona',
    );
  });

  it('sends one message and throws when Telegram refuses it (the outbox retries)', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 502 }));
    await sendAlert({ ...row, chat_id: '222' }, 'TOKEN', undefined, send as unknown as typeof fetch);
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe('https://api.telegram.org/botTOKEN/sendMessage');
    expect(JSON.parse(init.body)).toMatchObject({ chat_id: '222' });
    await expect(sendAlert(row, 'TOKEN', undefined, send as unknown as typeof fetch)).rejects.toThrow('Telegram 502');
  });
});
