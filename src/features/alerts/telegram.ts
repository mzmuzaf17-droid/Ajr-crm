import { TZ } from '@/lib/format';

export type AlertRow = {
  kind: 'response' | 'callback';
  lead_id: string;
  chat_id: string;
  operator_name: string | null;
  room_name: string | null;
  late_since: Date | string;
};

/** Message text. No customer name or phone: they stay inside the CRM, the link opens the lead. */
export function alertText(a: AlertRow, appUrl: string | undefined): string {
  const time = new Date(a.late_since).toLocaleString('ru-RU', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const head =
    a.kind === 'response'
      ? `⏰ Yangi lidga belgilangan vaqtda qo‘ng‘iroq qilinmadi (keldi: ${time}).`
      : `⚠️ Qayta qo‘ng‘iroq belgilangan muddatda bajarilmadi (vaqti: ${time}).`;
  const who = `Operator: ${a.operator_name ?? 'biriktirilmagan'}${a.room_name ? ` · ${a.room_name}` : ''}`;
  const link = appUrl ? `\n${appUrl.replace(/\/+$/, '')}/lid/${a.lead_id}` : '';
  return `${head}\n${who}${link}`;
}

/** Sends one alert; throws when Telegram does not accept it, so the outbox retries it. */
export async function sendAlert(a: AlertRow, token: string, appUrl: string | undefined, send: typeof fetch = fetch) {
  const res = await send(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: a.chat_id, text: alertText(a, appUrl), disable_web_page_preview: true }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Telegram ${res.status}`);
}
