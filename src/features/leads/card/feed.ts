/** Lead history (v_lead_events) → the days of "Umumiy chat" on the card (U31). */
import {
  DELIVERY_LABEL,
  FIX_REASON_LABEL,
  RETURN_REASON_LABEL,
  type DeliveryState,
  type FixReason,
  type ReturnReason,
} from '@/features/delivery/rules';
import { date, duration, initials, local, money, time, when } from '@/lib/format';
import {
  REASON_LABEL,
  STAGE_LABEL,
  TASK_LABEL,
  type LostReason,
  ROLE_LABEL,
  type Role,
  type TaskKind,
} from '@/lib/labels';
import type { CustomerOrder, EventRow } from '../queries';
import {
  firstName,
  mergeChanges,
  type Author,
  type ChangeRow,
  type Colleague,
  type TalkChange,
  type TalkDay,
  type TalkItem,
  type TalkLine,
} from './talk';

/** data.changes of `update_lead` */
const FIELD: Record<string, string> = {
  full_name: 'Ismi',
  region: 'Viloyat',
  district: 'Shahar, tuman',
  address: 'Ko‘cha, uy',
  product: 'Mahsulot',
};
/** data.fields of the questionnaire: health answers, so only that they changed */
const ANSWER: Record<string, string> = {
  problem: 'Muammosi',
  since: 'Muammosi',
  for_whom: 'Kim uchun',
  age: 'Yoshi, jinsi',
  gender: 'Yoshi, jinsi',
  allergy: 'Allergiya',
  chronic: 'Surunkali kasallik',
  pregnancy: 'Homiladorlik, emizish',
  previous_product: 'Oldin nima ichgan',
  answers: 'Kasallik savollari',
  illnesses: 'Kasalligi, belgilari',
};
const UPDATED = 'yangilandi';
const taskName = (s: unknown) => (typeof s === 'string' && s ? (TASK_LABEL[s as TaskKind] ?? s) : 'Vazifa');

export function dayLabel(d: Date | string, now: Date): string {
  const a = local(d);
  const b = local(now);
  const diff = Math.round((Date.UTC(b.y, b.m, b.d) - Date.UTC(a.y, a.m, a.d)) / 86400_000);
  if (diff === 0) return 'Bugun';
  if (diff === 1) return 'Kecha';
  return a.y === b.y ? date(d) : `${date(d)} ${a.y}`;
}

/** Steps of "Zakaz yo‘li" in the history (B1.4); the rest have the name of the delivery state. */
const ORDER_STEP: Record<string, string> = {
  approved: 'Zakaz tasdiqlandi',
  rejected: 'Zakaz tuzatishga qaytarildi',
  sent: 'Zakaz tuzatildi, ROP tasdig‘iga yuborildi',
  resent: 'Zakaz qayta yuborildi, logistikada',
  canceled: 'Zakaz bekor qilindi',
  undo: 'Uspeshka qaytarildi, zakaz yana kuryerda',
};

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
      return {
        id: me,
        name: 'Siz',
        full: e.actor_name ?? '',
        initial: initials(e.actor_name)[0]!,
        kind: 'me',
        role: ROLE_LABEL[(e.actor_role ?? 'operator') as Role],
        tag: null,
      };
    const s = e.actor_id ? byId.get(e.actor_id) : undefined;
    const role = e.actor_role as Role | null;
    return {
      id: e.actor_id,
      name: s?.name ?? (e.actor_name ? firstName(e.actor_name) : 'Tizim'),
      full: e.actor_name ?? 'Tizim',
      initial: initials(e.actor_name ?? 'Tizim')[0]!,
      kind:
        role === 'rop'
          ? 'rop'
          : role === 'admin'
            ? 'admin'
            : role === 'logistics'
              ? 'logistics'
              : role
                ? 'op'
                : 'system',
      role: s?.sub ?? (role ? ROLE_LABEL[role] : ''),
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
    const base = { id: e.id, time: time(e.created_at), at: new Date(e.created_at).getTime() };
    const due = (v: unknown) => (typeof v === 'string' ? { due: when(v, now) } : {});
    const next = (v: unknown) => (typeof v === 'string' ? { next: when(v, now) } : {});
    const change = (what: TalkChange['what'], rows: ChangeRow[]): TalkChange => ({
      ...base,
      type: 'change',
      by: author(e),
      what,
      rows,
    });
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
      case 'task_done':
        return {
          ...base,
          type: 'task',
          state: 'done',
          by: author(e),
          title: taskName(e.note),
          ...(d.result === 'talked' || d.result === 'no_answer' ? { result: d.result } : {}),
          ...(typeof d.comment === 'string' ? { note: d.comment } : {}),
          ...next(d.next),
        };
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
        const same = !e.from_stage || e.from_stage === e.to_stage;
        const reason = d.reason ? REASON_LABEL[d.reason as LostReason] : null;
        return {
          ...change('stage', [
            {
              label: 'Etap',
              before: e.from_stage ? STAGE_LABEL[e.from_stage] : '',
              after: join(to, same && 'yana', reason),
            },
          ]),
          ...(e.note ? { note: e.note } : {}),
          ...next(d.due_at),
        };
      }
      case 'created':
        return line(join('Lid keldi', source, who(e)) + (e.note ? `: “${e.note}”` : ''));
      case 'repeat':
        return line(`Qayta ariza qoldirdi${e.note ? `: “${e.note}”` : ''}`);
      case 'assigned':
        return {
          ...change('owner', [
            {
              label: 'Mas’ul',
              before: d.from ? (nameOf(d.from, null) ?? null) : '',
              after: nameOf(d.to, e.note) ?? '—',
            },
          ]),
          ...(typeof d.reason === 'string' && d.reason ? { note: d.reason } : {}),
        };
      case 'delivery':
        return line(
          join(
            ORDER_STEP[String(d.delivery)] ?? DELIVERY_LABEL[d.delivery as DeliveryState] ?? String(d.delivery),
            typeof d.courier === 'string' && `kuryer ${d.courier}`,
            typeof d.delivery_date === 'string' && date(d.delivery_date),
            d.reason
              ? d.delivery === 'rejected'
                ? FIX_REASON_LABEL[d.reason as FixReason]?.toLowerCase()
                : RETURN_REASON_LABEL[d.reason as ReturnReason]
              : null,
            typeof d.taken_qty === 'number' && `${d.qty} donadan ${d.taken_qty} tasi`,
            typeof d.taken_total === 'number' && `${money(d.taken_total)} olindi`,
            typeof d.course_end === 'string' && `kurs ${date(d.course_end)} gacha`,
            quote(e.note),
            who(e),
          ),
        );
      case 'task_created': {
        const moved = d.from !== undefined;
        const to = nameOf(d.to, null);
        return {
          ...base,
          type: 'task',
          state: moved ? 'moved' : 'set',
          by: author(e),
          title: taskName(moved ? d.title : e.note),
          ...due(d.due_at),
          ...(typeof d.from === 'string' && !Number.isNaN(Date.parse(d.from)) ? { from: when(d.from, now) } : {}),
          ...(to ? { to } : {}),
        };
      }
      case 'phone_viewed':
        return line(join(d.copy ? 'Raqam nusxalandi' : 'Raqam ochildi', who(e)), 'change', true);
      case 'edited': {
        if (typeof d.contact === 'string') {
          const added = d.action === 'added';
          const removed = d.action === 'removed';
          return change('data', [
            {
              label: 'Kontakt',
              before: added ? '' : removed ? d.contact : null,
              after: removed ? 'o‘chirildi' : added ? d.contact : `${d.contact}, ${UPDATED}`,
            },
          ]);
        }
        if (d.changes && typeof d.changes === 'object')
          return change(
            'data',
            Object.keys(FIELD).flatMap((k): ChangeRow[] => {
              const v = (d.changes as Record<string, [string | null, string | null]>)[k];
              return v ? [{ label: FIELD[k]!, before: v[0] ?? '', after: v[1] ?? '' }] : [];
            }),
          );
        // The questionnaire, and changes made before the history kept both values.
        const fields = Array.isArray(d.fields) ? (d.fields as string[]) : null;
        const labels = fields
          ? fields.map((f) => ANSWER[f] ?? 'Anketa')
          : e.note
            ? ['Anketa']
            : Object.keys(FIELD).flatMap((k) => (k in d || (k === 'product' && 'product_id' in d) ? [FIELD[k]!] : []));
        return change(
          'data',
          [...new Set(labels.length || fields ? labels : ['Ma’lumot'])].map((label) => ({
            label,
            before: null,
            after:
              typeof d[Object.keys(FIELD).find((k) => FIELD[k] === label) ?? ''] === 'string'
                ? String(d[Object.keys(FIELD).find((k) => FIELD[k] === label)!])
                : UPDATED,
          })),
        );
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
  return days.map((d) => ({ ...d, items: mergeChanges(d.items) })).filter((d) => d.items.length > 0);
}

/** The same days with a red line for every open task that is late, at the time it was due. */
export function withLate(days: TalkDay[], tasks: { title: string; due: string }[], now: Date): TalkDay[] {
  const late = tasks
    .map((t, i): TalkItem & { day: string } => {
      const at = new Date(t.due).getTime();
      return {
        type: 'late',
        id: -1 - i,
        at,
        time: time(t.due),
        title: t.title,
        late: duration(Math.max(1, (now.getTime() - at) / 60_000)),
        day: dayLabel(t.due, now),
      };
    })
    .filter((x) => x.at < now.getTime())
    .sort((a, b) => a.at - b.at);
  if (!late.length) return days;
  const out = days.map((d) => ({ ...d, items: [...d.items] }));
  for (const { day, ...x } of late) {
    let to = out.find((d) => d.day === day);
    if (!to) {
      to = { day, items: [] };
      const after = out.findIndex((d) => (d.items[0]?.at ?? 0) > x.at);
      out.splice(after < 0 ? out.length : after, 0, to);
    }
    const next = to.items.findIndex((y) => y.at > x.at);
    to.items.splice(next < 0 ? to.items.length : next, 0, x);
  }
  return out;
}
