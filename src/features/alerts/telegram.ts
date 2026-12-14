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
      ? `⏰ Yangi lidga 30 daqiqadan beri qo‘ng‘iroq qilinmadi (keldi: ${time}).`
      : `⚠️ Qayta qo‘ng‘iroq 3 kundan beri bajarilmadi (vaqti: ${time}).`;
  const who = `Operator: ${a.operator_name ?? 'biriktirilmagan'}${a.room_name ? ` · ${a.room_name}` : ''}`;
  const link = appUrl ? `\n${appUrl.replace(/\/+$/, '')}/lid/${a.lead_id}` : '';
  return `${head}\n${who}${link}`;
}

/** Sends each alert; returns how many Telegram accepted. One failure does not stop the rest. */
export async function sendAlerts(
  rows: AlertRow[],
  token: string,
  appUrl: string | undefined,
  send: typeof fetch = fetch,
): Promise<number> {
  let ok = 0;
  for (const a of rows) {
    try {
      const res = await send(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: a.chat_id, text: alertText(a, appUrl), disable_web_page_preview: true }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) ok++;
    } catch {
      // Network error: the alert is still in the CRM bell.
    }
  }
  return ok;
}
