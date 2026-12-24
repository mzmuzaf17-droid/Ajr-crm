/** Lead history (v_lead_events) → the days of "Umumiy chat" on the card (U31). */
import { DELIVERY_LABEL, RETURN_REASON_LABEL, type DeliveryState, type ReturnReason } from '@/features/delivery/rules';
import { date, initials, local, money, time, when } from '@/lib/format';
import { REASON_LABEL, STAGE_LABEL, TASK_LABEL, type LostReason, type Role, type TaskKind } from '@/lib/labels';
import type { CustomerOrder, EventRow } from '../queries';
import { firstName, type Author, type Colleague, type TalkDay, type TalkItem, type TalkLine } from './talk';

export function dayLabel(d: Date | string, now: Date): string {
  const a = local(d);
  const b = local(now);
  const diff = Math.round((Date.UTC(b.y, b.m, b.d) - Date.UTC(a.y, a.m, a.d)) / 86400_000);
  if (diff === 0) return 'Bugun';
  if (diff === 1) return 'Kecha';
  return a.y === b.y ? date(d) : `${date(d)} ${a.y}`;
}

export interface FeedInput {
  events: EventRow[];
  me: string;
  staff: Colleague[];
  source: string;
  orders: CustomerOrder[];
  /** call id → short summary rows ["Muammosi", "…", second it starts at] */
  summaries: Record<string, { rows: [string, string, number?][] }>;
  now: Date;
}

export function buildFeed({ events, me, staff, source, orders, summaries, now }: FeedInput): TalkDay[] {
  const byId = new Map(staff.map((s) => [s.id, s]));
  const author = (e: EventRow): Author => {
    if (e.actor_id && e.actor_id === me)
      return { id: me, name: 'Siz', initial: initials(e.actor_name)[0]!, kind: 'me', role: '', tag: null };
    const s = e.actor_id ? byId.get(e.actor_id) : undefined;
    const role = e.actor_role as Role | null;
    return {
      id: e.actor_id,
      name: s?.name ?? (e.actor_name ? firstName(e.actor_name) : 'Tizim'),
      initial: initials(e.actor_name ?? 'Tizim')[0]!,
      kind: role === 'rop' ? 'rop' : role === 'admin' ? 'admin' : role ? 'op' : 'system',
      role: s?.sub ?? (role === 'rop' ? 'ROP' : role === 'admin' ? 'Admin' : role ? 'Operator' : ''),
      tag: s?.tag ?? null,
    };
  };
  const who = (e: EventRow) => (e.actor_id === me ? 'Siz' : e.actor_name ? firstName(e.actor_name) : null);
  const join = (...v: (string | null | undefined | false)[]) => v.filter(Boolean).join(', ');
  const quote = (s: string | null) => (s ? `“${s}”` : null);
  const nameOf = (id: unknown, fallback: string | null) =>
    typeof id === 'string' ? (byId.get(id)?.name ?? fallback) : fallback;

  const item = (e: EventRow): TalkItem => {
    const d = e.data ?? {};
    const base = { id: e.id, time: time(e.created_at) };
    const line = (text: string, about: TalkLine['about'] = 'change', quiet = false): TalkLine => ({
      ...base,
      type: 'line',
      text,
      about,
      ...(quiet ? { quiet } : {}),
    });
    switch (e.kind) {
      case 'note':
        return {
          ...base,
          type: 'msg',
          by: author(e),
          text: e.note ?? '',
          tags: Array.isArray(d.mentions) ? (d.mentions as { id: string; tag: string }[]) : [],
          replyTo: e.reply_to,
        };
      case 'task_done': {
        const title = TASK_LABEL[(e.note ?? '') as TaskKind] ?? e.note ?? 'Vazifa';
        if (typeof d.comment === 'string')
          return { ...base, type: 'msg', by: author(e), text: d.comment, tags: [], replyTo: null, done: title };
        return line(join(`Vazifa yopildi: ${title}`, who(e)), 'task');
      }
      case 'call': {
        const secs = Number(d.duration ?? 0);
        const contact = typeof d.contact === 'string' ? d.contact : null;
        if (d.status !== 'answered') {
          const st = { no_answer: 'javob bermadi', busy: 'band', failed: 'ulanmadi' }[String(d.status)] ?? 'ulanmadi';
          return line(
            join(`${d.direction === 'in' ? 'Kiruvchi qo‘ng‘iroq' : 'Qo‘ng‘iroq'}: ${st}`, contact, who(e)),
            'call',
          );
        }
        const rows = (typeof d.call_id === 'string' && summaries[d.call_id]?.rows) || [];
        const spread = [0, 0.4, 0.75];
        return {
          ...base,
          type: 'call',
          by: author(e),
          secs,
          incoming: d.direction === 'in',
          audio: typeof d.recording_url === 'string' ? d.recording_url : null,
          contact,
          summary: rows.map(([title, text, at], i) => ({
            title,
            text,
            at: Math.min(at ?? Math.floor(secs * (spread[i] ?? i / rows.length)), Math.max(0, secs - 1)),
          })),
          replyTo: null,
        };
      }
      case 'order': {
        const o = orders.find((x) => x.id === d.order_id);
        return {
          ...base,
          type: 'order',
          sum: money(Number(d.total ?? o?.total ?? 0)),
          items: (o?.items ?? []).map((i) => `${i.name} × ${i.qty}`).join(', '),
          place: o ? join(o.address, o.delivery_date && date(o.delivery_date)) : '',
        };
      }
      case 'stage': {
        const to = e.to_stage ? STAGE_LABEL[e.to_stage] : '';
        const move =
          e.from_stage && e.from_stage !== e.to_stage ? `${STAGE_LABEL[e.from_stage]} → ${to}` : `${to}, yana`;
        return line(join(move, d.reason ? REASON_LABEL[d.reason as LostReason] : null, quote(e.note), who(e)));
      }
      case 'created':
        return line(join('Lid keldi', source, who(e)) + (e.note ? `: “${e.note}”` : ''));
      case 'repeat':
        return line(`Qayta ariza qoldirdi${e.note ? `: “${e.note}”` : ''}`);
      case 'assigned':
        return line(
          join(
            `Mas’ul: ${d.from ? `${nameOf(d.from, '—')} → ` : ''}${nameOf(d.to, e.note) ?? '—'}`,
            typeof d.reason === 'string' && d.reason,
            who(e),
          ),
        );
      case 'delivery':
        return line(
          join(
            `Yetkazish: ${DELIVERY_LABEL[d.delivery as DeliveryState] ?? String(d.delivery)}`,
            typeof d.courier === 'string' && `kuryer ${d.courier}`,
            typeof d.delivery_date === 'string' && date(d.delivery_date),
            d.reason ? RETURN_REASON_LABEL[d.reason as ReturnReason] : null,
            typeof d.course_end === 'string' && `kurs ${date(d.course_end)} gacha`,
            quote(e.note),
            who(e),
          ),
        );
      case 'task_created':
        return line(
          join(`Vazifa qo‘yildi: ${e.note ?? ''}`, typeof d.due_at === 'string' && when(d.due_at, now), who(e)),
          'task',
          true,
        );
      case 'phone_viewed':
        return line(join(d.copy ? 'Raqam nusxalandi' : 'Raqam ochildi', who(e)), 'change', true);
      case 'edited': {
        const c = typeof d.contact === 'string' ? d.contact : null;
        const act = { added: 'qo‘shildi', removed: 'o‘chirildi' }[String(d.action)] ?? 'o‘zgardi';
        return line(join(c ? `Kontakt ${act}: ${c}` : (e.note ?? 'Ma’lumot o‘zgardi'), who(e)), 'change', true);
      }
      default:
        return line(join(e.kind, who(e)));
    }
  };

  const days: TalkDay[] = [];
  for (const e of events) {
    const day = dayLabel(e.created_at, now);
    if (days.at(-1)?.day !== day) days.push({ day, items: [] });
    days.at(-1)!.items.push(item(e));
  }
  return days;
}
