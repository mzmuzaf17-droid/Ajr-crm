import { describe, expect, it, vi } from 'vitest';
import { alertText, sendAlerts, type AlertRow } from './telegram';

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
      '⏰ Yangi lidga 30 daqiqadan beri qo‘ng‘iroq qilinmadi (keldi: 14.12, 10:00).\nOperator: biriktirilmagan · 1-xona\nhttps://crm.example/lid/abc',
    );
    expect(alertText({ ...row, kind: 'callback', operator_name: 'Dilnoza' }, undefined)).toBe(
      '⚠️ Qayta qo‘ng‘iroq 3 kundan beri bajarilmadi (vaqti: 14.12, 10:00).\nOperator: Dilnoza · 1-xona',
    );
  });

  it('sends one message per row and keeps going after a failure', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(new Response('{}', { status: 200 }));
    const n = await sendAlerts([row, { ...row, chat_id: '222' }], 'TOKEN', undefined, send as unknown as typeof fetch);
    expect(n).toBe(1);
    expect(send).toHaveBeenCalledTimes(2);
    const [url, init] = send.mock.calls[1]!;
    expect(url).toBe('https://api.telegram.org/botTOKEN/sendMessage');
    expect(JSON.parse(init.body)).toMatchObject({ chat_id: '222' });
  });
});
