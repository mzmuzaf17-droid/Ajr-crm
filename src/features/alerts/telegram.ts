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

/** One Telegram message; throws when Telegram does not accept it, so the outbox retries it. */
async function post(chat: string, text: string, token: string, send: typeof fetch) {
  const res = await send(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Telegram ${res.status}`);
}

export const sendAlert = (a: AlertRow, token: string, appUrl: string | undefined, send: typeof fetch = fetch) =>
  post(a.chat_id, alertText(a, appUrl), token, send);

/** Morning digest (app_private.enqueue_digests): numbers only. */
export type Digest =
  | { chat_id: string; kind: 'operator'; tasks_today: number; tasks_overdue: number }
  | { chat_id: string; kind: 'rop' | 'admin'; date: string; leads: number; orders: number; orders_sum: number };

export function digestText(d: Digest, appUrl: string | undefined): string {
  const link = appUrl ? `\n${appUrl.replace(/\/+$/, '')}/vazifalar` : '';
  if (d.kind === 'operator')
    return `☀️ Xayrli tong! Bugungi vazifalar: ${d.tasks_today} ta.${d.tasks_overdue ? ` Kechikkan: ${d.tasks_overdue} ta.` : ''}${link}`;
  const sum = new Intl.NumberFormat('ru-RU').format(d.orders_sum).replace(/\u00a0/g, ' ');
  return `📊 Kecha (${d.date}): ${d.leads} ta yangi lid, ${d.orders} ta buyurtma, ${sum} so‘m.`;
}

export const sendDigest = (d: Digest, token: string, appUrl: string | undefined, send: typeof fetch = fetch) =>
  post(d.chat_id, digestText(d, appUrl), token, send);
