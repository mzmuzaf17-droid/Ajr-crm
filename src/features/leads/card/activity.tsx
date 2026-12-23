'use client';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  Headphones,
  History,
  MessageSquare,
  Phone,
  Pin,
  Plus,
  ShieldCheck,
  User,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { DateField, TimeField } from '@/components/date-time-fields';
import { Badge, Button, cx, segItem } from '@/components/ui';
import { completeTask, createTask } from '@/features/tasks/actions';
import { RescheduleDialog } from '@/features/tasks/reschedule-dialog';
import { browserStore, clearDraft, readDraft, writeDraft } from '@/lib/drafts';
import { DELIVERY_LABEL, DELIVERY_TONE, NOT_SENT_LABEL } from '@/features/delivery/rules';
import { date, fromLocal, localDateISO, minutesSince, money, time, when } from '@/lib/format';
import { NOTE_TEMPLATES, STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';
import { addNote, addNoteTemplate, deleteNoteTemplate, pinNote } from '../actions';
import type { DueKind } from '../due-chip';
import { quickChoices, quickDue } from '../due-times';
import { useNow } from '@/lib/use-now';
import type { CustomerOrder } from '../queries';
import { useCardShortcut } from './card-keys';
import { noteContinuations } from './note-groups';
import { TASK_TYPES, taskTitle, type TaskType } from './task-types';

export interface FeedItem {
  id: number;
  type: 'event' | 'note';
  tab: 'etap' | 'izoh' | 'buyurtma' | 'qongiroq' | 'boshqa';
  day: string;
  time: string;
  at: string;
  text: string;
  /** a stage change: shown before the text as "Yangi lead → ● Zakaz" */
  move?: { from: Stage | null; to: Stage };
  author?: string;
  authorKey?: string;
  role?: string;
  roleKey?: 'operator' | 'rop' | 'admin';
  mine?: boolean;
  pinned?: boolean;
  /** call recording (telephony) */
  audio?: string;
}

const FILTERS = [
  ['all', 'Hammasi'],
  ['izoh', 'Izohlar'],
  ['etap', 'Etaplar'],
  ['buyurtma', 'Buyurtmalar'],
  ['qongiroq', 'Qo‘ng‘iroqlar'],
] as const;
type Filter = (typeof FILTERS)[number][0];

/** Who wrote it: a small sign on the avatar and the colour of the name. */
const WRITER: Record<'self' | 'operator' | 'rop' | 'admin', { icon: LucideIcon; name: string }> = {
  self: { icon: User, name: 'text-own-name' },
  operator: { icon: Headphones, name: 'text-fg' },
  rop: { icon: BriefcaseBusiness, name: 'text-rop' },
  admin: { icon: ShieldCheck, name: 'text-admin' },
};

function Writer({ item }: { item: FeedItem }) {
  const w = WRITER[item.mine ? 'self' : (item.roleKey ?? 'operator')];
  const Icon = w.icon;
  return (
    <span
      aria-hidden
      className={cx(
        'relative grid size-8 place-items-center rounded-full text-xs font-semibold',
        item.mine ? 'bg-primary text-primary-fg' : 'bg-primary-soft text-primary-strong',
      )}
    >
      {(item.author ?? '?').trim().charAt(0).toUpperCase()}
      <span
        className={cx('absolute -right-1.5 -bottom-1 grid size-[18px] place-items-center rounded-full bg-card', w.name)}
      >
        <Icon className="size-3" />
      </span>
    </span>
  );
}

const EVENT_ICON: Record<FeedItem['tab'], LucideIcon> = {
  qongiroq: Phone,
  buyurtma: ClipboardList,
  etap: ArrowRightLeft,
  izoh: MessageSquare,
  boshqa: History,
};

/**
 * The right side of the card (U31): "Umumiy chat" and "Zakazlar". The chat is one column by days: notes of the
 * team, own ones on their own colour, and the changes of the lead between them as plain grey lines.
 */
export function Activity({ items, orders }: { items: FeedItem[]; orders: CustomerOrder[] }) {
  const router = useRouter();
  const [view, setView] = useState<'chat' | 'zakaz'>('chat');
  const [filter, setFilter] = useState<Filter>('all');
  const [pending, start] = useTransition();
  const [limit, setLimit] = useState(40);
  const [away, setAway] = useState(false);
  const panel = useId();
  const tabList = useRef<HTMLDivElement>(null);
  const pinned = items.find((i) => i.pinned);
  const shown = items.filter(
    (i) => filter === 'all' || i.tab === filter || (filter === 'etap' && i.tab === 'buyurtma'),
  );
  const recent = shown.slice(-limit);
  const continuedNotes = noteContinuations(recent);
  const days: { day: string; rows: { item: FeedItem; continued: boolean }[] }[] = [];
  recent.forEach((item, n) => {
    if (days.at(-1)?.day !== item.day) days.push({ day: item.day, rows: [] });
    days.at(-1)!.rows.push({ item, continued: continuedNotes[n]! });
  });
  const counts: Record<Filter | 'boshqa', number> = {
    all: items.length,
    izoh: 0,
    etap: 0,
    buyurtma: 0,
    qongiroq: 0,
    boshqa: 0,
  };
  for (const item of items) {
    counts[item.tab]++;
    if (item.tab === 'buyurtma') counts.etap++;
  }
  const history = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const prependHeight = useRef<number | null>(null);
  const latest = recent.at(-1);
  const latestKey = latest ? `${latest.type}-${latest.id}` : '';
  const ownNote = latest?.type === 'note' && latest.mine;
  const lastShown = useRef('');
  const show = (value: typeof view) => {
    if (value === view) return;
    followLatest.current = true;
    prependHeight.current = null;
    lastShown.current = '';
    setAway(false);
    setView(value);
  };
  useCardShortcut(['orders'], () => {
    show('zakaz');
    tabList.current?.scrollIntoView({ block: 'nearest' });
    tabList.current?.querySelector<HTMLElement>('[data-view="zakaz"]')?.focus({ preventScroll: true });
  });
  useLayoutEffect(() => {
    const el = history.current;
    if (!el) return;
    const key = `${filter}:${latestKey}`;
    const changed = lastShown.current !== key;
    lastShown.current = key;
    if (prependHeight.current !== null) {
      el.scrollTop += el.scrollHeight - prependHeight.current;
      prependHeight.current = null;
    } else if (followLatest.current || (changed && ownNote)) {
      el.scrollTop = el.scrollHeight;
    }
  }, [latestKey, limit, ownNote, filter, view]);

  const pin = (id: number, on: boolean) =>
    start(async () => {
      await pinNote(id, on);
      router.refresh();
    });

  const tab = (value: typeof view, label: string, n?: number) => (
    <button
      id={`${panel}-${value}`}
      data-view={value}
      type="button"
      role="tab"
      aria-selected={view === value}
      aria-controls={panel}
      tabIndex={view === value ? 0 : -1}
      onClick={() => show(value)}
      className={segItem(view === value, 'gap-1.5 max-sm:px-3 lg:min-h-10')}
    >
      {label}
      {!!n && <span className="tabular-nums">{n}</span>}
    </button>
  );

  return (
    <>
      <div className="ajr-feed-col flex shrink-0 items-center justify-between gap-2 px-3 pt-2.5 pb-2 [--feed-pad:0.875rem]">
        <div
          ref={tabList}
          role="tablist"
          aria-label="Bo‘limlar"
          className="flex min-w-0 items-center gap-0.5"
          onKeyDown={(e) => {
            if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
            e.preventDefault();
            const next = view === 'chat' ? 'zakaz' : 'chat';
            show(next);
            e.currentTarget.querySelector<HTMLElement>(`[data-view="${next}"]`)?.focus();
          }}
        >
          {tab('chat', 'Umumiy chat')}
          {tab('zakaz', 'Zakazlar', orders.length)}
        </div>
        {view === 'chat' && (
          <FilterMenu
            value={filter}
            counts={counts}
            onChange={(f) => {
              followLatest.current = true;
              prependHeight.current = null;
              setAway(false);
              setFilter(f);
            }}
          />
        )}
      </div>

      {view === 'chat' && pinned && (
        <div className="ajr-feed-col shrink-0 px-3 pb-2 [--feed-pad:0.875rem]">
          <div className="flex items-center gap-2.5 rounded-xl bg-warning-soft px-3.5 py-2 text-[13px] text-warning-strong">
            <Pin className="size-3.5 shrink-0" aria-label="Pinlangan" />
            <span className="line-clamp-2 min-w-0 flex-1 break-words whitespace-pre-wrap" title={pinned.text}>
              {pinned.text} <span className="opacity-90">— {pinned.author}</span>
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() => pin(pinned.id, false)}
              className="min-h-7 shrink-0 rounded-full px-2 text-xs font-semibold hover:underline"
            >
              Yechish
            </button>
          </div>
        </div>
      )}

      <div
        className="relative flex min-h-0 flex-1 flex-col"
        id={panel}
        role="tabpanel"
        aria-labelledby={`${panel}-${view}`}
      >
        {view === 'zakaz' ? (
          <Orders orders={orders} />
        ) : (
          <div
            ref={history}
            role="region"
            aria-label="Mijoz tarixi"
            tabIndex={0}
            onScroll={(e) => {
              const el = e.currentTarget;
              followLatest.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
              setAway(!followLatest.current);
            }}
            className="crm-pane-scroll crm-history ajr-feed-col flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-y-contain px-3 pb-2 text-sm leading-relaxed [--feed-pad:0.875rem] [overflow-wrap:anywhere]"
          >
            {shown.length > limit && (
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 self-center"
                onClick={() => {
                  prependHeight.current = history.current?.scrollHeight ?? null;
                  setLimit((n) => n + 40);
                }}
              >
                Oldingi yozuvlarni ko‘rsatish
              </Button>
            )}
            {shown.length === 0 && (
              <Empty
                title="Hozircha yozuv yo‘q"
                hint={
                  filter === 'izoh'
                    ? 'Birinchi ichki izohni pastda yozing.'
                    : 'Bu bo‘limdagi harakatlar shu yerda ko‘rinadi.'
                }
              />
            )}
            {/* Few entries sit at the bottom, next to the note box (like a chat). */}
            {days.length > 0 && (
              <div data-history-items className="mt-auto flex flex-col gap-2">
                {days.map((d) => (
                  <section
                    key={d.day}
                    className="flex flex-col rounded-card border border-panel-line bg-card p-1.5 shadow-card"
                  >
                    <h3 className="px-3 pt-1.5 pb-1 text-sm font-semibold">{d.day}</h3>
                    {d.rows.map(({ item, continued }) =>
                      item.type === 'event' ? (
                        <EventRow key={`e-${item.id}`} item={item} />
                      ) : (
                        <NoteRow
                          key={`n-${item.id}`}
                          item={item}
                          continued={continued}
                          pending={pending}
                          onPin={() => pin(item.id, !item.pinned)}
                        />
                      ),
                    )}
                  </section>
                ))}
              </div>
            )}
          </div>
        )}
        {view === 'chat' && away && (
          <Button
            variant="outline"
            size="sm"
            className="absolute right-5 bottom-3 shadow-md"
            onClick={() => {
              const el = history.current;
              if (!el) return;
              followLatest.current = true;
              el.scrollTop = el.scrollHeight;
              setAway(false);
              el.focus({ preventScroll: true });
            }}
          >
            <ArrowDown className="size-4" aria-hidden /> Oxirgi yozuvga
          </Button>
        )}
      </div>
    </>
  );
}

function Empty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="my-auto flex flex-col items-center gap-1 py-6 text-center">
      <MessageSquare className="mb-1 size-5 text-subtle" aria-hidden />
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-xs text-subtle">{hint}</p>
    </div>
  );
}

/** Every row of a day has the same columns: who / what kind, the text, the time. */
const ROW = 'grid grid-cols-[2.125rem_minmax(0,1fr)_auto] gap-x-3 px-2.5';

/** A change of the lead: only words, no background (calm between the notes). */
function EventRow({ item }: { item: FeedItem }) {
  const Icon = EVENT_ICON[item.tab];
  return (
    <div data-event className={cx(ROW, 'items-start py-1 text-[13px] leading-5 text-subtle')}>
      <span className="grid h-5 place-items-center">
        <Icon className="size-3.5" aria-hidden />
      </span>
      <span className="min-w-0 max-w-[90ch] break-words">
        {item.move && <StageMove {...item.move} />}
        {item.move && item.text ? ` · ${item.text}` : item.text}
      </span>
      <time dateTime={item.at} className="text-xs leading-5 whitespace-nowrap tabular-nums">
        {item.time}
      </time>
      {item.audio && (
        <audio
          controls
          preload="none"
          src={item.audio}
          className="col-start-2 mt-1 h-8 w-full max-w-[360px]"
          aria-label="Qo‘ng‘iroq yozuvi"
        />
      )}
    </div>
  );
}

function NoteRow({
  item,
  continued,
  pending,
  onPin,
}: {
  item: FeedItem;
  /** same writer, a moment later: no avatar and name again */
  continued: boolean;
  pending: boolean;
  onPin: () => void;
}) {
  const w = WRITER[item.mine ? 'self' : (item.roleKey ?? 'operator')];
  return (
    <article
      data-note-bubble={item.mine ? 'self' : 'other'}
      title={continued ? item.time : undefined}
      className={cx(
        ROW,
        'group/note items-start rounded-lg py-1.5',
        item.mine && 'bg-own',
        continued ? '-mt-1.5 pb-2' : 'mt-0.5',
        continued && item.mine && 'rounded-t-none',
      )}
    >
      {continued ? <span aria-hidden /> : <Writer item={item} />}
      <div className="min-w-0">
        {!continued && (
          <div className="flex flex-wrap items-baseline gap-x-2 leading-5">
            <span className={cx('text-[13px] font-semibold', w.name)}>{item.mine ? 'Siz' : item.author}</span>
            {!item.mine && item.role && <span className="text-xs text-subtle">{item.role}</span>}
          </div>
        )}
        <div className="max-w-[90ch] text-sm leading-[1.45] break-words whitespace-pre-wrap">
          <span>{item.text}</span>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={item.pinned ? 'Ajratilgan izohni yechish' : 'Izohni ajratib qo‘yish'}
          title={item.pinned ? 'Izohni ajratib qo‘yishni bekor qilish' : 'Izohni ajratib qo‘yish'}
          disabled={pending}
          aria-pressed={!!item.pinned}
          onClick={onPin}
          className={cx(
            '-my-1 grid size-7 shrink-0 place-items-center rounded-full transition-opacity hover:bg-muted',
            // Unpinned: shown on hover or keyboard focus (always on touch screens).
            item.pinned
              ? 'text-warning'
              : 'text-subtle hover:text-fg focus-visible:opacity-100 group-hover/note:opacity-100 [@media(hover:hover)]:opacity-0',
          )}
        >
          <Pin className="size-3.5" aria-hidden fill={item.pinned ? 'currentColor' : 'none'} />
        </button>
        <time
          dateTime={item.at}
          {...(continued ? {} : { 'data-note-time': '' })}
          className={cx('text-xs leading-5 tabular-nums text-subtle', continued && 'sr-only')}
        >
          {item.time}
        </time>
      </div>
    </article>
  );
}

/** "Hammasi ⌄": what the chat shows. Up / Down move, Enter picks, Esc closes. */
function FilterMenu({
  value,
  counts,
  onChange,
}: {
  value: Filter;
  counts: Record<Filter | 'boshqa', number>;
  onChange: (f: Filter) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const name = FILTERS.find(([k]) => k === value)![1];

  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div
      ref={box}
      className="relative shrink-0"
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          return close();
        }
        const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]'));
        const i = items.indexOf(document.activeElement as HTMLElement);
        const next =
          e.key === 'ArrowDown'
            ? (i + 1) % items.length
            : e.key === 'ArrowUp'
              ? (i + items.length - 1) % items.length
              : e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? items.length - 1
                  : -1;
        if (next < 0) return;
        e.preventDefault();
        items[next]?.focus();
      }}
      onBlur={(e) => {
        if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={`Nimani ko‘rsatish: ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold hover:bg-card',
          value !== 'all' && 'bg-primary-soft text-primary-strong hover:bg-primary-soft',
        )}
      >
        {name}
        <ChevronDown className={cx('size-4 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Nimani ko‘rsatish"
          className="absolute top-[calc(100%+4px)] right-0 z-20 flex w-56 flex-col gap-0.5 rounded-2xl border border-line bg-card p-1.5 shadow-xl"
        >
          {FILTERS.map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="menuitemradio"
              aria-checked={value === k}
              tabIndex={-1}
              onClick={() => {
                onChange(k);
                close();
              }}
              className={cx(
                'flex min-h-10 items-center justify-between gap-3 rounded-xl px-3 text-left text-sm font-semibold hover:bg-muted focus-visible:bg-muted',
                value === k && 'bg-primary-soft hover:bg-primary-soft focus-visible:bg-primary-soft',
              )}
            >
              {l}
              <span className="text-xs font-medium tabular-nums text-subtle">{counts[k]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** "Zakazlar": every order of this customer, newest first. */
function Orders({ orders }: { orders: CustomerOrder[] }) {
  return (
    <div className="crm-pane-scroll ajr-feed-col flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain px-3 pb-2 [--feed-pad:0.875rem]">
      {orders.length === 0 ? (
        <Empty title="Hali zakaz yo‘q" hint="Zakaz tasdiqlansa, shu yerda ko‘rinadi." />
      ) : (
        <ul aria-label="Mijozning zakazlari" className="flex flex-col gap-2">
          {orders.map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-card border border-panel-line bg-card px-4 py-3 shadow-card"
            >
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-sm font-semibold">Zakaz · {date(o.at)}</p>
                <p className="text-sm break-words">{o.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}</p>
                {(o.address || o.delivery_date) && (
                  <p className="text-xs break-words text-subtle">
                    {[o.address, o.delivery_date ? `yetkazish ${date(o.delivery_date)}` : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <Badge className={DELIVERY_TONE[o.delivery_state ?? 'none']}>
                  {o.delivery_state ? DELIVERY_LABEL[o.delivery_state] : NOT_SENT_LABEL}
                </Badge>
                <span className="text-base font-semibold whitespace-nowrap tabular-nums">{money(o.total)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "Yangi lead → ● Zakaz": the stage it moved to stands out, with the same colour dot as on the board. */
function StageMove({ from, to }: { from: Stage | null; to: Stage }) {
  return (
    <>
      {from ? `${STAGE_LABEL[from]} → ` : '→ '}
      <span data-to-stage className="font-semibold whitespace-nowrap text-fg">
        <span
          aria-hidden
          className="mr-1 inline-block size-2 rounded-full align-[0.05em]"
          style={{ background: stageStyle(to).dot }}
        />
        {STAGE_LABEL[to]}
      </span>
    </>
  );
}

export interface CardTask {
  id: string;
  label: string;
  when: string;
  due: DueKind;
  /** false: a call task of an open lead, it closes with the call result (complete_task: NEED_RESULT) */
  canComplete: boolean;
}

/** Open tasks of the lead right above the note box (V7-4, V7-5): a late one is red, the others stay calm (U31). */
export function TaskList({ tasks, more }: { tasks: CardTask[]; more: number }) {
  const router = useRouter();
  const [moving, setMoving] = useState<CardTask | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (tasks.length === 0) return null;

  const done = (t: CardTask) => {
    setError(null);
    if (!t.canComplete) {
      // A call task closes with the call result: open the stage picker right away (U20).
      const trigger = document.querySelector<HTMLButtonElement>('[data-stage-trigger]:not(:disabled)');
      if (!trigger) return setHint('Qo‘ng‘iroq natijasini etapdan tanlang — vazifa o‘zi yopiladi');
      setHint(null);
      trigger.scrollIntoView({ block: 'nearest' });
      if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click();
      trigger.focus();
      return;
    }
    setHint(null);
    setBusy(t.id);
    start(async () => {
      const r = await completeTask(t.id).catch(() => ({ ok: false as const, error: NETWORK }));
      setBusy(null);
      if (!r.ok) return setError(r.error);
      router.refresh();
    });
  };

  return (
    <div
      role="region"
      aria-label="Vazifalar"
      className="ajr-feed-col flex shrink-0 flex-col gap-1.5 px-3 pb-2 [--feed-pad:0.875rem]"
    >
      <ul className={cx('grid gap-2', tasks.length > 1 && 'md:grid-cols-2')}>
        {tasks.map((t) => {
          const late = t.due === 'overdue';
          const name = t.canComplete ? 'Bajarildi' : 'Natijani tanlash';
          return (
            <li
              key={t.id}
              data-task
              data-due={t.due}
              className={cx(
                'flex min-h-10 min-w-0 items-center gap-2 rounded-[20px] py-0.5 pr-1 pl-1 text-[13px]',
                late ? 'bg-danger-soft text-danger-strong' : 'bg-primary-soft text-fg',
              )}
            >
              <button
                type="button"
                disabled={pending}
                onClick={() => done(t)}
                aria-label={name}
                title={
                  t.canComplete
                    ? 'Vazifa bajarildi'
                    : 'Qo‘ng‘iroq natijasini tanlang (Ko‘tarmadi, Qayta aloqa, Zakaz…) — vazifa o‘zi yopiladi'
                }
                className="group/done grid size-9 shrink-0 place-items-center rounded-full disabled:opacity-60 max-lg:size-11"
              >
                <span className="grid size-5 place-items-center rounded-full border-[1.5px] border-current">
                  <Check
                    aria-hidden
                    className={cx(
                      'size-3.5 transition-opacity',
                      busy === t.id
                        ? 'opacity-100'
                        : 'opacity-0 group-hover/done:opacity-70 group-focus-visible/done:opacity-70',
                    )}
                  />
                </span>
              </button>
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5 leading-5">
                <span className="max-w-full min-w-0 truncate font-semibold" title={t.label}>
                  {t.label}
                </span>
                <time className={cx('whitespace-nowrap tabular-nums', late ? 'text-danger-strong' : 'text-subtle')}>
                  {late && <span>Kechikkan: </span>}
                  {t.when}
                </time>
              </span>
              <button
                type="button"
                disabled={pending}
                aria-label="Vaqtini o‘zgartirish"
                title="Vaqtini o‘zgartirish"
                onClick={() => {
                  setError(null);
                  setHint(null);
                  setMoving(t);
                }}
                className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-card/60 disabled:opacity-60 max-lg:size-11"
              >
                <Clock className="size-4" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      {more > 0 && (
        <a href="/vazifalar" className="text-xs font-semibold text-primary-strong hover:underline">
          Yana {more} ta vazifa
        </a>
      )}
      <p role="status" className={cx('text-xs font-semibold text-warning', !hint && 'sr-only')}>
        {hint ?? ''}
      </p>
      {error && !moving && (
        <p role="alert" className="text-xs font-semibold text-danger">
          {error}
        </p>
      )}
      {moving && <RescheduleDialog id={moving.id} label={moving.label} onClose={() => setMoving(null)} />}
    </div>
  );
}

const subscribeStorage = (cb: () => void) => {
  window.addEventListener('storage', cb);
  return () => window.removeEventListener('storage', cb);
};

type Mode = 'izoh' | 'vazifa';
type DueChoice = '1h' | 'evening' | 'tomorrow' | 'custom';
const DUE_CHIPS: [Exclude<DueChoice, 'custom'>, string][] = [
  ['1h', '1 soat'],
  ['evening', 'Bugun 18:00'],
  ['tomorrow', 'Ertaga 10:00'],
];
const NETWORK = 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.';

export interface MyTemplate {
  id: string;
  text: string;
}

/**
 * amoCRM-style composer at the bottom of the card: one box for an internal note or a task (N / T switch), ready
 * notes and the round send button. A task shows its type and time above the text. Ctrl/Cmd + Enter saves in both.
 * Render with key={lead}: the draft belongs to one lead.
 */
export function Composer({ lead, templates = [] }: { lead: string; templates?: MyTemplate[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('izoh');
  // An unsent note left in this browser comes back; the server renders an empty box, the browser fills it in.
  const stored = useSyncExternalStore(
    subscribeStorage,
    () => readDraft(browserStore(), lead),
    () => '',
  );
  const [typed, setTyped] = useState<string | null>(null);
  const note = typed ?? stored;
  const restored = typed === null && stored !== '';
  const [type, setType] = useState<TaskType>('call');
  const [taskText, setTaskText] = useState('');
  const [dueChoice, setDueChoice] = useState<DueChoice>('1h');
  // "Bugun 18:00" only while 18:00 is still ahead (U22).
  const nowMs = useNow();
  const eveningOpen = quickChoices(new Date(nowMs)).some(([k]) => k === 'evening');
  const [day, setDay] = useState('');
  const [hm, setHm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const noteBox = useRef<HTMLTextAreaElement>(null);
  const taskBox = useRef<HTMLTextAreaElement>(null);
  const wantFocus = useRef(false);

  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    (mode === 'izoh' ? noteBox : taskBox).current?.focus();
  });

  const switchTo = (m: Mode, focusText: boolean) => {
    setMode(m);
    setError(null);
    setSaved(null);
    // Already in this mode: nothing is drawn again, so the cursor goes there now.
    if (m === mode && focusText) (m === 'izoh' ? noteBox : taskBox).current?.focus();
    else wantFocus.current = focusText;
  };
  useCardShortcut(['note', 'task'], (a) => switchTo(a === 'note' ? 'izoh' : 'vazifa', true));

  const change = (text: string) => {
    setTyped(text);
    setSaved(null);
    setError(null);
    writeDraft(browserStore(), lead, text);
  };

  const addTemplate = (t: string) => {
    if (pending) return;
    change(note.trim() ? `${note.trimEnd()}\n${t}` : t);
    noteBox.current?.focus();
  };

  const customDue = day && /^\d{2}:\d{2}$/.test(hm) ? fromLocal(day, hm).toISOString() : '';
  const due = dueChoice === 'custom' ? customDue : quickDue(dueChoice);
  const pickDue = (c: DueChoice) => {
    setDueChoice(c);
    setError(null);
    if (c === 'custom' && !day) {
      const t = quickDue('tomorrow');
      setDay(localDateISO(t));
      setHm(time(t));
    }
  };

  const saveNote = () => {
    if (!note.trim()) return setError('Izoh bo‘sh');
    start(async () => {
      const r = await addNote(lead, note).catch(() => ({ ok: false as const, error: NETWORK }));
      if (!r.ok) return setError(r.error);
      clearDraft(browserStore(), lead);
      setTyped('');
      setSaved('Izoh saqlandi');
      router.refresh();
    });
  };

  const saveTask = () => {
    const title = taskTitle(type, taskText);
    if (!title.ok) return setError(title.error);
    // "1 soat" counts from the moment of saving, not from when the chip was pressed.
    const at = dueChoice === 'custom' ? customDue : quickDue(dueChoice);
    if (!at) return setError('Sana va vaqtni tanlang');
    if (minutesSince(at) > 1) return setError('Vaqt o‘tib ketgan. Kelajakdagi vaqtni tanlang');
    start(async () => {
      const r = await createTask({ lead_id: lead, title: title.title, due_at: at }).catch(() => ({
        ok: false as const,
        error: NETWORK,
      }));
      if (!r.ok) return setError(r.error);
      setTaskText('');
      setSaved(`Vazifa qo‘shildi · ${when(at)}`);
      router.refresh();
    });
  };

  const empty = mode === 'izoh' ? !note.trim() : type === 'other' && !taskText.trim();
  const onCtrlEnter = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!e.repeat && !pending) e.currentTarget.form?.requestSubmit();
    }
  };
  const field =
    'crm-pane-scroll order-first max-h-40 min-h-11 min-w-0 basis-full resize-none bg-transparent px-2.5 py-3 text-sm leading-5 text-fg outline-none [field-sizing:content] placeholder:text-subtle overscroll-y-contain @min-[34rem]:order-none @min-[34rem]:flex-1 @min-[34rem]:basis-0';
  const chip = (on: boolean) =>
    cx(
      'min-h-8 rounded-full border px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
      on ? 'border-primary bg-primary-soft text-primary-strong' : 'border-line bg-card text-fg hover:bg-muted',
    );

  const status = pending
    ? 'Saqlanmoqda…'
    : (saved ?? (mode === 'vazifa' ? (due ? `Muddat: ${when(due)}` : 'Vaqtni tanlang') : ''));
  const kind = (m: Mode, text: string, label: string, key: string) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={mode === m}
      aria-keyshortcuts={key}
      title={`${label} (${key})`}
      onClick={() => switchTo(m, true)}
      className={cx(
        'min-h-10 rounded-full px-3.5 text-[13px] font-semibold transition-colors',
        mode === m ? 'bg-card text-fg shadow-sm dark:bg-primary-soft' : 'text-subtle hover:text-fg',
      )}
    >
      {text}
    </button>
  );

  return (
    <form
      aria-label="Izoh va vazifa"
      className="ajr-feed-col @container shrink-0 px-3 pb-3 [--feed-pad:0.875rem]"
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (mode === 'izoh') saveNote();
        else saveTask();
      }}
    >
      <div data-composer className="flex flex-col gap-1 rounded-3xl border border-line bg-card p-1.5">
        {mode === 'vazifa' && (
          <div className="flex flex-wrap items-center gap-1.5 px-1 pt-1">
            <select
              aria-label="Vazifa turi"
              value={type}
              disabled={pending}
              onChange={(e) => {
                setType(e.target.value as TaskType);
                setError(null);
              }}
              className="min-h-8 rounded-lg border border-line bg-card px-2 text-[13px] font-semibold text-fg focus-visible:outline-2 focus-visible:outline-primary"
            >
              {TASK_TYPES.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            <div role="group" aria-label="Vazifa vaqti" className="flex flex-wrap gap-1.5">
              {DUE_CHIPS.filter(([k]) => k !== 'evening' || eveningOpen).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={dueChoice === k}
                  onClick={() => pickDue(k)}
                  className={chip(dueChoice === k)}
                >
                  {l}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={dueChoice === 'custom'}
                onClick={() => pickDue('custom')}
                className={chip(dueChoice === 'custom')}
              >
                Boshqa vaqt
              </button>
            </div>
            {dueChoice === 'custom' && (
              <span className="flex gap-1.5">
                <DateField
                  compact
                  aria-label="Vazifa sanasi"
                  className="w-40"
                  value={day}
                  min={localDateISO()}
                  onChange={(d) => (setDay(d), setError(null))}
                />
                <TimeField
                  compact
                  aria-label="Vazifa vaqti (soat)"
                  className="w-24"
                  value={hm}
                  onChange={(t) => (setHm(t), setError(null))}
                />
              </span>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-end gap-1.5 @min-[34rem]:flex-nowrap">
          <div role="group" aria-label="Nima yozamiz" className="flex shrink-0 rounded-full bg-muted p-0.5">
            {kind('izoh', 'Izoh', 'Izoh yozish', 'N')}
            {kind('vazifa', 'Vazifa', 'Vazifa qo‘yish', 'T')}
          </div>
          {mode === 'izoh' ? (
            <textarea
              ref={noteBox}
              rows={1}
              readOnly={pending}
              value={note}
              aria-label="Ichki izoh"
              placeholder="Izoh yozing, faqat xodimlar ko‘radi"
              aria-keyshortcuts="Control+Enter Meta+Enter"
              title="Faqat xodimlar ko‘radi. Ctrl + Enter bilan saqlash."
              className={field}
              onChange={(e) => change(e.target.value)}
              onKeyDown={onCtrlEnter}
            />
          ) : (
            <textarea
              ref={taskBox}
              rows={1}
              readOnly={pending}
              value={taskText}
              maxLength={180}
              aria-label="Vazifa matni"
              placeholder={type === 'other' ? 'Nima qilish kerak?' : 'Nima qilish kerak? (ixtiyoriy)'}
              aria-keyshortcuts="Control+Enter Meta+Enter"
              title="Ctrl + Enter bilan saqlash."
              className={field}
              onChange={(e) => {
                setTaskText(e.target.value);
                setSaved(null);
                setError(null);
              }}
              onKeyDown={onCtrlEnter}
            />
          )}
          <div className="ml-auto flex min-w-0 shrink-0 items-center justify-end gap-1.5">
            <span
              role="status"
              className={cx(
                'max-w-48 truncate text-xs @max-[24rem]:max-w-24',
                saved && !pending ? 'font-semibold text-success' : 'text-subtle',
              )}
            >
              {status}
            </span>
            {mode === 'izoh' && <Templates onPick={addTemplate} disabled={pending} initial={templates} />}
            <button
              type="submit"
              aria-label="Saqlash"
              disabled={pending || empty}
              title="Saqlash (Ctrl + Enter)"
              className="grid size-11 shrink-0 place-items-center rounded-full bg-call text-call-fg transition-colors hover:bg-call-hover disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ArrowUp className="size-5" aria-hidden />
            </button>
          </div>
        </div>
      </div>
      {error ? (
        <p role="alert" className="px-3 pt-1 text-xs font-semibold text-danger">
          {error}
        </p>
      ) : restored && mode === 'izoh' ? (
        <p role="status" className="px-3 pt-1 text-xs text-subtle">
          Yozilmay qolgan izoh tiklandi
        </p>
      ) : null}
    </form>
  );
}

/**
 * "Tayyor izoh": ready phrases next to the send button (one press puts the text in the box). The button opens and closes
 * the menu (Esc and a click outside close it too). "+ Qo‘shish" keeps the operator's own phrases (V7-7).
 * It lives inside the composer form, so the add box is not a nested <form>: Enter is handled here.
 */
function Templates({
  onPick,
  disabled,
  initial,
}: {
  onPick: (t: string) => void;
  disabled: boolean;
  initial: MyTemplate[];
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const inputId = useId();

  const close = (focusTrigger: boolean) => {
    setOpen(false);
    setAdding(false);
    setError(null);
    if (focusTrigger) trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) {
        setOpen(false);
        setAdding(false);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      const inside = !!box.current?.contains(document.activeElement);
      setOpen(false);
      setAdding(false);
      if (inside) trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const focusItem = (selector: string) =>
    requestAnimationFrame(() => menu.current?.querySelector<HTMLElement>(selector)?.focus());

  const save = () => {
    const t = text.trim();
    if (!t) return setError('Matnni yozing');
    if (t.length > 300) return setError('Ko‘pi bilan 300 belgi');
    start(async () => {
      const r = await addNoteTemplate(t).catch(() => ({ ok: false as const, error: NETWORK }));
      if (!r.ok || !r.data) return setError(r.ok ? NETWORK : r.error);
      const added = r.data;
      setItems((list) => (list.some((x) => x.id === added.id) ? list : [...list, added]));
      setText('');
      setError(null);
      // Keep the focus inside the menu while the add box goes away, then move it to the new phrase.
      menu.current?.querySelector<HTMLElement>('[data-template-add]')?.focus();
      setAdding(false);
      focusItem(`[data-template="${added.id}"]`);
    });
  };

  const remove = (it: MyTemplate) => {
    // Move focus first: the removed button must not take the focus out of the menu (that would close it).
    menu.current?.querySelector<HTMLElement>('[data-template-add]')?.focus();
    setItems((list) => list.filter((x) => x.id !== it.id));
    start(async () => {
      const r = await deleteNoteTemplate(it.id).catch(() => ({ ok: false as const, error: NETWORK }));
      if (!r.ok) {
        setItems((list) => [...list, it]);
        setError(r.error);
      }
    });
  };

  const item =
    'rounded-lg px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none';
  return (
    <div
      ref={box}
      className="relative"
      onBlur={(e) => {
        // Focus moving to the trigger (a second click) is handled by its onClick: no close-then-reopen.
        if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
          setAdding(false);
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-label="Tayyor izoh"
        title="Tayyor izohlar"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close(false) : (setError(null), setOpen(true)))}
        className="grid size-11 place-items-center rounded-full text-subtle hover:bg-muted hover:text-fg disabled:opacity-50"
      >
        <Zap className="size-[18px]" aria-hidden />
      </button>
      {open && (
        <div className="absolute -right-12 bottom-[calc(100%+10px)] z-20 flex w-72 max-w-[calc(100vw-2.5rem)] flex-col rounded-2xl border border-line bg-card p-1 shadow-xl">
          <div
            ref={menu}
            role="menu"
            aria-label="Tayyor izohlar"
            onKeyDown={(e) => {
              const list = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
              const i = list.indexOf(document.activeElement as HTMLButtonElement);
              const next =
                e.key === 'ArrowDown'
                  ? (i + 1) % list.length
                  : e.key === 'ArrowUp'
                    ? (i + list.length - 1) % list.length
                    : e.key === 'Home'
                      ? 0
                      : e.key === 'End'
                        ? list.length - 1
                        : -1;
              if (next < 0) return;
              e.preventDefault();
              list[next]?.focus();
            }}
            className="crm-pane-scroll flex max-h-[min(55dvh,24rem)] flex-col overflow-y-auto overscroll-contain"
          >
            {NOTE_TEMPLATES.map((t) => (
              <button
                key={t}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  onPick(t);
                  setOpen(false);
                }}
                className={item}
              >
                {t}
              </button>
            ))}
            {items.length > 0 && (
              <>
                <span role="separator" className="mx-2 my-1 h-px bg-line" />
                <span role="presentation" className="px-3 pt-0.5 pb-1 text-xs font-semibold text-subtle">
                  Mening izohlarim
                </span>
                {items.map((it) => (
                  <span key={it.id} role="none" className="flex items-start gap-0.5">
                    <button
                      type="button"
                      role="menuitem"
                      tabIndex={-1}
                      data-template={it.id}
                      onClick={() => {
                        onPick(it.text);
                        setOpen(false);
                      }}
                      className={cx(item, 'min-w-0 flex-1 break-words')}
                    >
                      {it.text}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      tabIndex={-1}
                      aria-label={`O‘chirish: ${it.text}`}
                      title="O‘chirish"
                      onClick={() => remove(it)}
                      className="grid size-9 shrink-0 place-items-center rounded-lg text-subtle hover:bg-danger/10 hover:text-danger focus-visible:bg-muted focus-visible:outline-none"
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </span>
                ))}
              </>
            )}
            <span role="separator" className="mx-2 my-1 h-px bg-line" />
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              data-template-add
              aria-expanded={adding}
              onClick={() => {
                setError(null);
                setAdding(true);
              }}
              className={cx(item, 'flex items-center gap-1.5 font-semibold text-primary-strong')}
            >
              <Plus className="size-3.5" aria-hidden /> Qo‘shish
            </button>
          </div>
          {adding && (
            <div className="flex flex-col gap-1.5 border-t border-line p-2">
              <label htmlFor={inputId} className="text-xs font-semibold text-subtle">
                Yangi tayyor izoh
              </label>
              <input
                id={inputId}
                autoFocus
                value={text}
                maxLength={300}
                readOnly={pending}
                onChange={(e) => {
                  setText(e.target.value);
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  // Not the composer's submit: this box only adds a phrase.
                  e.preventDefault();
                  if (!pending) save();
                }}
                className="min-h-9 rounded-lg border border-line bg-card px-2.5 text-sm text-fg focus-visible:outline-2 focus-visible:outline-primary"
              />
              <span className="flex items-center justify-between gap-2">
                <span className="text-xs text-subtle tabular-nums">{text.trim().length} / 300</span>
                <span className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="min-h-8 px-2 text-xs"
                    onClick={() => {
                      setAdding(false);
                      setText('');
                      setError(null);
                      menu.current?.querySelector<HTMLElement>('[data-template-add]')?.focus();
                    }}
                  >
                    Bekor qilish
                  </Button>
                  <Button
                    size="sm"
                    className="min-h-8 px-2.5 text-xs"
                    disabled={!text.trim()}
                    onClick={() => !pending && save()}
                  >
                    Qo‘shish
                  </Button>
                </span>
              </span>
            </div>
          )}
          {error && (
            <p role="alert" className="px-2 pb-1 text-xs font-semibold text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
