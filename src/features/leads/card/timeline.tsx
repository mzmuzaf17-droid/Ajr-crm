'use client';
import { AtSign, Clock, PhoneCall, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, Button, Card, Input, Select, Textarea, cx } from '@/components/ui';
import { date as fmtDate, fromLocal, localDateISO, money, time, when } from '@/lib/format';
import {
  LOST_LABEL,
  PRICE_LABEL,
  STAGE_LABEL,
  TASK_LABEL,
  type LostKind,
  type PriceKind,
  type Stage,
  type TaskKind,
} from '@/lib/labels';
import { DateField } from '@/components/date-field';
import { addDays, timeSlots } from '@/lib/calendar';
import { completeTask, createTask, moveTask, postMessage } from '../actions';
import { roleName, useCard, type CardData } from './lead-card';

type Item = CardData['timeline'][number];

function eventText(e: Item, names: Map<string, string>): string {
  const d = e.data as Record<string, unknown>;
  const n = (id: unknown) => (typeof id === 'string' ? (names.get(id) ?? 'xodim') : '—');
  switch (e.kind) {
    case 'created':
      return `Lid keldi${d.source ? ` · ${d.source}` : d.kind === 'incoming_call' ? ' · kiruvchi qo‘ng‘iroq' : d.kind === 'manual' ? ' · qo‘lda' : ''}${d.returning ? ' · eski mijoz' : ''}`;
    case 'assigned':
      return d.self ? 'O‘ziga biriktirdi' : `Biriktirildi: ${n(d.to)}`;
    case 'reassigned':
      return `O‘tkazildi: ${n(d.from)} → ${n(d.to)} · ${d.reason ?? ''}`;
    case 'stage_changed': {
      const to = STAGE_LABEL[d.to as Stage] ?? String(d.to);
      if (d.to === 'lost')
        return `Etap: ${to} · ${LOST_LABEL[d.lost_kind as LostKind] ?? ''}${d.reason ? ` · ${d.reason}` : ''}${d.auto ? ' (avtomatik)' : ''}`;
      if (d.to === 'callback') return `Etap: ${to} · ${when(String(d.due_at))}${d.note ? ` · ${d.note}` : ''}`;
      if (d.to === 'no_answer') return `Etap: ${to} · keyingi urinish ${when(String(d.next_at))}`;
      if (d.to === 'ordered') return `Etap: ${to} · ${money(Number(d.total))}`;
      return `Etap: ${to}`;
    }
    case 'call_attempt':
      return `Qo‘ng‘iroq urinishi${d.n ? ` · ${d.n}-urinish` : ''}`;
    case 'task_created':
      return `Vazifa qo‘shildi: ${TASK_LABEL[d.kind as TaskKind] ?? ''} · ${when(String(d.due_at))}`;
    case 'task_done':
      return `Vazifa bajarildi: ${TASK_LABEL[d.kind as TaskKind] ?? ''}`;
    case 'task_canceled':
      return `Vazifa bekor qilindi: ${TASK_LABEL[d.kind as TaskKind] ?? ''}`;
    case 'task_moved':
      return `Vazifa ko‘chirildi: ${when(String(d.to))}`;
    case 'cart_changed':
      return Number(d.qty) === 0
        ? `Savatdan olindi: ${d.product}`
        : `Savat: ${d.product} × ${d.qty}${d.kind ? ` · ${PRICE_LABEL[d.kind as PriceKind]}` : ''}`;
    case 'price_changed':
      return `Narx: ${d.product} · ${money(Number(d.from))} → ${money(Number(d.to))} (${PRICE_LABEL[d.kind as PriceKind] ?? ''})`;
    case 'field_changed':
      return `Ma’lumot o‘zgardi: ${Object.keys(d)
        .map(
          (k) =>
            ({
              full_name: 'ism',
              region_id: 'viloyat',
              district_id: 'tuman',
              street_address: 'ko‘cha/uy',
              landmark: 'mo‘ljal',
              ord_number: 'ORD',
              product_interest: 'mahsulot',
            })[k] ?? k,
        )
        .join(', ')}`;
    case 'ord_set':
      return `ORD: ${d.ord}`;
    case 'order_confirmed':
      return `Buyurtma tasdiqlandi · ${money(Number(d.total))}`;
    case 'order_rejected':
      return `Buyurtma qaytarildi: ${d.reason}`;
    case 'reopened':
      return `Qayta ochildi: ${d.reason ?? ''}`;
    case 'lock_override':
      return 'Kartochka “Baribir ochish” bilan ochildi';
    case 'room_changed':
      return 'Xonaga yuborildi';
    case 'stage_undone':
      return `Qaytarildi: ${STAGE_LABEL[String(d.from) as Stage] ?? d.from} → ${STAGE_LABEL[String(d.to) as Stage] ?? d.to}`;
    case 'pinned_note_changed':
      return d.note ? `Doimiy izoh: ${String(d.note)}` : 'Doimiy izoh olib tashlandi';
    case 'tags_changed': {
      const to = Array.isArray(d.to) ? (d.to as string[]) : [];
      return to.length ? `Teglar: ${to.join(', ')}` : 'Teglar olib tashlandi';
    }
    default:
      return e.kind;
  }
}

const TABS = [
  { id: 'all', label: 'Hammasi' },
  { id: 'chat', label: 'Chat' },
  { id: 'calls', label: 'Qo‘ng‘iroqlar' },
  { id: 'tasks', label: 'Vazifalar' },
  { id: 'system', label: 'Tizim' },
] as const;

export function Timeline() {
  const { data } = useCard();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('all');
  const [query, setQuery] = useState('');
  const names = useMemo(() => new Map(data.staff.map((s) => [s.id, s.full_name])), [data.staff]);
  const calls = data.timeline.filter(
    (t) =>
      t.kind === 'call_attempt' ||
      (t.kind === 'stage_changed' && ['no_answer', 'callback'].includes(String(t.data.to))),
  );
  const taskEvents = data.timeline.filter((t) => t.kind.startsWith('task_'));
  // AC-114: filter by kind and search the visible text.
  const byTab =
    tab === 'all'
      ? data.timeline
      : tab === 'chat'
        ? data.timeline.filter((t) => t.type === 'message')
        : tab === 'calls'
          ? calls
          : tab === 'tasks'
            ? taskEvents
            : data.timeline.filter((t) => t.type === 'event');
  const q = query.trim().toLocaleLowerCase('uz');
  const shown = q
    ? byTab.filter((t) =>
        (t.type === 'message' ? (t.body ?? '') : eventText(t, names))
          .concat(' ', t.actor_name ?? '')
          .toLocaleLowerCase('uz')
          .includes(q),
      )
    : byTab;
  const feed = useRef<HTMLDivElement>(null);
  useEffect(() => {
    feed.current?.scrollTo({ top: feed.current.scrollHeight });
  }, [data.timeline.length, tab]);

  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-4 py-2.5">
        <div role="tablist" aria-label="Bo‘limlar" className="flex flex-wrap gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cx(
                'rounded-[10px] px-3.5 py-2 text-[13px] font-semibold',
                tab === t.id ? 'bg-primary text-white' : 'text-subtle hover:bg-muted',
              )}
            >
              {t.label}
              {t.id === 'calls' ? ` · ${data.lead.attempts_count}` : t.id === 'tasks' ? ` · ${data.tasks.length}` : ''}
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 rounded-[10px] border border-line px-2.5">
          <Search size={15} className="text-subtle" aria-hidden="true" />
          <span className="sr-only">Tarixdan qidirish</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tarixdan qidirish"
            className="h-9 w-40 bg-transparent text-sm outline-none placeholder:text-subtle/70"
          />
        </label>
      </div>
      <div className="mx-4 mt-3 flex items-center gap-3 rounded-2xl bg-muted px-4 py-3 text-sm text-subtle">
        <PhoneCall size={18} aria-hidden="true" />
        Qo‘ng‘iroq yozuvlari va qisqa xulosa telefoniya ulangandan keyin shu yerda ko‘rinadi.
      </div>
      <div ref={feed} className="dots flex max-h-[560px] min-h-[280px] flex-col gap-2.5 overflow-auto px-4 py-4">
        {tab === 'tasks' && data.tasks.length > 0 && (
          <div className="mb-1 flex flex-col gap-1.5">
            {data.tasks.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-sm dark:border-[#78350f] dark:bg-[#2a1f06]"
              >
                <b>{TASK_LABEL[t.kind]}</b> · {when(t.due_at)} · {t.assignee_name}
                {t.note ? ` · ${t.note}` : ''}
              </div>
            ))}
          </div>
        )}
        {shown.map((item, i) => {
          const day = fmtDate(item.created_at);
          const sep = i === 0 || fmtDate(shown[i - 1]!.created_at) !== day;
          return (
            <div key={item.id} className="flex flex-col gap-2.5">
              {sep && (
                <div className="self-center rounded-full bg-card px-3 py-0.5 text-xs font-semibold text-subtle shadow-sm">
                  {localDateISO(item.created_at) === localDateISO() ? 'Bugun' : day}
                </div>
              )}
              {item.type === 'event' ? (
                <div className="max-w-[90%] self-center rounded-full bg-[#F1F0F7] px-3 py-1 text-center text-xs text-[#4A4560] dark:bg-[#2a2147] dark:text-[#cfc6f5]">
                  {time(item.created_at)} · {eventText(item, names)}
                  {item.actor_name ? ` · ${item.actor_name}` : item.actor_id === null ? ' · tizim' : ''}
                </div>
              ) : (
                <Message item={item} names={names} />
              )}
            </div>
          );
        })}
        {shown.length === 0 && (
          <p className="self-center text-sm text-subtle">
            {q ? `“${query.trim()}” bo‘yicha hech narsa topilmadi` : 'Hozircha yozuv yo‘q'}
          </p>
        )}
      </div>
      <TaskBar />
      <Composer />
    </Card>
  );
}

function renderBody(body: string) {
  return body.split(/(@[\p{L}‘'’ʼ-]+)/u).map((part, i) =>
    part.startsWith('@') ? (
      <span key={i} className="rounded bg-primary-soft px-1 font-semibold text-primary-strong">
        {part}
      </span>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

function Message({ item, names }: { item: Item; names: Map<string, string> }) {
  const { data } = useCard();
  const mine = item.actor_id === data.me.id;
  const author = data.staff.find((s) => s.id === item.actor_id);
  return (
    <div className={cx('flex max-w-[85%] gap-2', mine ? 'flex-row-reverse self-end' : 'self-start')}>
      {!mine && <Avatar name={item.actor_name} />}
      <div className="flex flex-col gap-0.5">
        {!mine && (
          <span className="text-xs text-subtle">
            <b className="text-fg">{item.actor_name}</b> · {author ? roleName(author.role) : ''} ·{' '}
            {time(item.created_at)}
          </span>
        )}
        <div
          className={cx(
            'rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap',
            mine ? 'rounded-tr-sm bg-primary text-white' : 'rounded-tl-sm border border-line bg-card',
          )}
        >
          {renderBody(item.body ?? '')}
        </div>
        <span className={cx('text-[11px] text-subtle', mine && 'text-right')}>
          {mine ? time(item.created_at) : ''}
          {item.mentions.length > 0
            ? ` · ${item.mentions.map((m) => names.get(m) ?? 'xodim').join(', ')}ga bildirishnoma ketdi`
            : ''}
        </span>
      </div>
    </div>
  );
}

function TaskBar() {
  const { data, act, readonly } = useCard();
  const l = data.lead;
  const task = data.tasks[0];
  const [moving, setMoving] = useState(false);
  const [moveDay, setMoveDay] = useState(addDays(localDateISO(), 1));
  const [moveTime, setMoveTime] = useState('10:00');
  if (task) {
    return (
      <div className="flex flex-wrap items-center gap-3 border-t border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm dark:border-[#78350f] dark:bg-[#2a1f06]">
        <Clock size={18} className="text-[#B45309]" aria-hidden="true" />
        <span className="flex-1">
          <b>Vazifa:</b> {TASK_LABEL[task.kind]} · {when(task.due_at)} · Mas’ul: {task.assignee_name}
          {task.note ? ` · ${task.note}` : ''}
        </span>
        {!readonly &&
          (moving ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (moveDay)
                  act(
                    () => moveTask(task.id, l.id, fromLocal(moveDay, moveTime).toISOString()),
                    () => setMoving(false),
                  );
              }}
            >
              <DateField value={moveDay} onChange={setMoveDay} min={localDateISO()} clearable={false} aria-label="Yangi kun" className="w-40" />
              <Select aria-label="Yangi soat" value={moveTime} onChange={(e) => setMoveTime(e.target.value)} className="!min-h-9 w-24">
                {timeSlots('08:00', '21:00').map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
              <Button type="submit" size="sm" disabled={!moveDay}>
                Saqlash
              </Button>
            </form>
          ) : (
            <>
              <Button size="sm" variant="outline" onClick={() => setMoving(true)}>
                Ko‘chirish
              </Button>
              <Button size="sm" onClick={() => act(() => completeTask(task.id, l.id))}>
                Bajarildi
              </Button>
            </>
          ))}
      </div>
    );
  }
  if (l.is_red) {
    return (
      <div
        className="border-t border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#7f1d1d] dark:bg-[#3b1111] dark:text-[#fecaca]"
        role="status"
      >
        <b>Keyingi qadam yo‘q.</b> Vazifa qo‘shilmasa, lid kanbanda qizil bo‘ladi.
      </div>
    );
  }
  return null;
}

function Composer() {
  const { data, act, readonly } = useCard();
  const l = data.lead;
  const [mode, setMode] = useState<'chat' | 'task'>(l.is_red ? 'task' : 'chat');
  const [body, setBody] = useState('');
  const [mentions, setMentions] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const [kind, setKind] = useState<TaskKind>('callback');
  const [whenPreset, setWhenPreset] = useState<'30m' | 'today' | 'tomorrow'>('30m');
  const [hour, setHour] = useState('10:00');
  const [assignee, setAssignee] = useState(l.assigned_to ?? data.me.id);
  const [note, setNote] = useState('');
  if (readonly) return null;
  const colleagues = data.staff.filter((s) => s.id !== data.me.id);
  const dueAt = () => {
    if (whenPreset === '30m') return new Date(Date.now() + 30 * 60_000);
    const day = localDateISO(new Date(Date.now() + (whenPreset === 'tomorrow' ? 86400_000 : 0)));
    return fromLocal(day, hour);
  };
  return (
    <div className="flex flex-col gap-2 border-t border-line px-4 py-3">
      <div role="tablist" aria-label="Yozish turi" className="flex gap-1">
        {(['chat', 'task'] as const).map((m) => (
          <button
            key={m}
            role="tab"
            type="button"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cx(
              'rounded-lg px-3 py-1.5 text-[13px] font-semibold',
              mode === m ? 'bg-primary-soft text-primary-strong' : 'text-subtle',
            )}
          >
            {m === 'chat' ? 'Chat' : 'Vazifa'}
          </button>
        ))}
      </div>
      {mode === 'chat' ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!body.trim()) return;
            const used = mentions.filter((id) =>
              body.includes('@' + (data.staff.find((s) => s.id === id)?.full_name.split(' ')[0] ?? '')),
            );
            act(
              () => postMessage({ leadId: l.id, body, mentions: used }),
              () => {
                setBody('');
                setMentions([]);
              },
            );
          }}
        >
          <Textarea
            aria-label="Xabar"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Hamkasblarga yozing… @ bilan belgilang"
            maxLength={2000}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit();
            }}
          />
          <div className="relative flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setPicker((v) => !v)} aria-expanded={picker}>
              <AtSign size={14} aria-hidden="true" /> Belgilash
            </Button>
            {picker && (
              <div className="absolute bottom-11 left-0 z-20 w-64 rounded-xl border border-line bg-card p-1 shadow-xl">
                {colleagues.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted"
                    onClick={() => {
                      setBody((b) => `${b}${b && !b.endsWith(' ') ? ' ' : ''}@${s.full_name.split(' ')[0]} `);
                      setMentions((m) => (m.includes(s.id) ? m : [...m, s.id]));
                      setPicker(false);
                    }}
                  >
                    <Avatar name={s.full_name} size={24} /> {s.full_name}{' '}
                    <span className="text-xs text-subtle">{roleName(s.role)}</span>
                  </button>
                ))}
              </div>
            )}
            <span className="flex-1 text-xs text-subtle">
              Mas’ul operator bu chatdagi har bir yangi xabardan bildirishnoma oladi.
            </span>
            <Button type="submit" size="sm" disabled={!body.trim()}>
              Yuborish
            </Button>
          </div>
        </form>
      ) : (
        <form
          className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_110px_1fr]"
          onSubmit={(e) => {
            e.preventDefault();
            act(
              () => createTask({ leadId: l.id, kind, dueAt: dueAt().toISOString(), assignee, note }),
              () => setNote(''),
            );
          }}
        >
          <Select aria-label="Turi" value={kind} onChange={(e) => setKind(e.target.value as TaskKind)}>
            <option value="callback">Qayta qo‘ng‘iroq</option>
            <option value="reminder">Eslatma</option>
            <option value="check_order">Buyurtmani tekshirish</option>
          </Select>
          <Select
            aria-label="Qachon"
            value={whenPreset}
            onChange={(e) => setWhenPreset(e.target.value as typeof whenPreset)}
          >
            <option value="30m">30 daqiqadan keyin</option>
            <option value="today">Bugun</option>
            <option value="tomorrow">Ertaga</option>
          </Select>
          <Select aria-label="Soat" value={hour} disabled={whenPreset === '30m'} onChange={(e) => setHour(e.target.value)}>
            {timeSlots('08:00', '21:00').map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          <Select aria-label="Mas’ul" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            {data.staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
              </option>
            ))}
          </Select>
          <Input
            aria-label="Izoh"
            className="sm:col-span-2 lg:col-span-3"
            placeholder="Izoh"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button type="submit">Vazifani qo‘shish</Button>
        </form>
      )}
    </div>
  );
}
