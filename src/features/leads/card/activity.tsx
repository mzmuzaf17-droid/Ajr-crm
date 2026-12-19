'use client';
import {
  ArrowDown,
  ArrowRightLeft,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  History,
  ListChecks,
  ListPlus,
  ListTodo,
  MessageSquare,
  Phone,
  Pin,
  Plus,
  Send,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { DateField, TimeField } from '@/components/date-time-fields';
import { Overlay } from '@/components/overlay';
import { Avatar, Button, cx } from '@/components/ui';
import { completeTask, createTask, rescheduleTask } from '@/features/tasks/actions';
import { browserStore, clearDraft, readDraft, writeDraft } from '@/lib/drafts';
import { fromLocal, localDateISO, minutesSince, time, when } from '@/lib/format';
import { NOTE_TEMPLATES } from '@/lib/labels';
import { addNote, addNoteTemplate, deleteNoteTemplate, pinNote } from '../actions';
import { DuePicker, quickDue } from '../due-picker';
import { quickChoices } from '../due-times';
import { useNow } from '@/lib/use-now';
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
  author?: string;
  authorKey?: string;
  role?: string;
  mine?: boolean;
  pinned?: boolean;
  /** call recording (telephony) */
  audio?: string;
}

const TABS = [
  ['all', 'Hammasi'],
  ['izoh', 'Izohlar'],
  ['etap', 'Etaplar'],
  ['buyurtma', 'Buyurtmalar'],
  ['qongiroq', 'Qo‘ng‘iroqlar'],
] as const;

/** One chronological stream (design B2): lead changes small and grey on the left, conversation as tidy messages. */
export function Activity({ items }: { items: FeedItem[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('all');
  const [pending, start] = useTransition();
  const [limit, setLimit] = useState(40);
  const [away, setAway] = useState(false);
  const panel = useId();
  const tabList = useRef<HTMLDivElement>(null);
  const pinned = items.find((i) => i.pinned);
  const shown = items.filter((i) => tab === 'all' || i.tab === tab || (tab === 'etap' && i.tab === 'buyurtma'));
  const recent = shown.slice(-limit);
  const continuedNotes = noteContinuations(recent);
  const counts = { all: items.length, izoh: 0, etap: 0, buyurtma: 0, qongiroq: 0, boshqa: 0 };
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
  const selectTab = (value: typeof tab) => {
    if (value === tab) return;
    followLatest.current = true;
    prependHeight.current = null;
    setAway(false);
    setTab(value);
  };
  useLayoutEffect(() => {
    const el = history.current;
    if (!el) return;
    const key = `${tab}:${latestKey}`;
    const changed = lastShown.current !== key;
    lastShown.current = key;
    if (prependHeight.current !== null) {
      el.scrollTop += el.scrollHeight - prependHeight.current;
      prependHeight.current = null;
    } else if (followLatest.current || (changed && ownNote)) {
      el.scrollTop = el.scrollHeight;
    }
  }, [latestKey, limit, ownNote, tab]);

  const pin = (id: number, on: boolean) =>
    start(async () => {
      await pinNote(id, on);
      router.refresh();
    });

  return (
    <>
      <div
        ref={tabList}
        className="ajr-feed-col flex shrink-0 items-center gap-1 overflow-x-auto border-b border-line px-2 py-1.5 [scrollbar-width:none] sm:px-3"
        role="tablist"
        aria-label="Faoliyat filtri"
        onKeyDown={(e) => {
          const i = TABS.findIndex(([id]) => id === tab);
          const next =
            e.key === 'ArrowRight'
              ? (i + 1) % TABS.length
              : e.key === 'ArrowLeft'
                ? (i + TABS.length - 1) % TABS.length
                : e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? TABS.length - 1
                    : -1;
          if (next < 0) return;
          e.preventDefault();
          tabList.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
          selectTab(TABS[next]![0]);
        }}
      >
        {TABS.map(([k, l]) => (
          <button
            key={k}
            id={`${panel}-${k}`}
            type="button"
            role="tab"
            aria-selected={tab === k}
            aria-controls={panel}
            tabIndex={tab === k ? 0 : -1}
            onClick={() => selectTab(k)}
            className={cx(
              'flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-semibold whitespace-nowrap focus-visible:outline focus-visible:outline-primary sm:px-2.5',
              tab === k ? 'bg-primary-soft text-primary-strong' : 'text-subtle hover:bg-muted hover:text-fg',
            )}
          >
            {l}
            {k !== 'all' && counts[k] > 0 && (
              <span className="rounded bg-muted px-1 text-xs tabular-nums text-subtle">{counts[k]}</span>
            )}
          </button>
        ))}
      </div>

      {pinned && (
        <div className="ajr-feed-col flex shrink-0 items-center gap-2.5 border-b border-line px-5 py-2.5 text-[13px] [--feed-pad:1.25rem]">
          <Pin className="size-3.5 shrink-0 text-warning" aria-label="Pinlangan" />
          <span className="line-clamp-2 min-w-0 flex-1 break-words whitespace-pre-wrap" title={pinned.text}>
            {pinned.text} <span className="text-subtle">— {pinned.author}</span>
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => pin(pinned.id, false)}
            className="shrink-0 text-xs text-subtle hover:text-fg"
          >
            Yechish
          </button>
        </div>
      )}

      <div
        className="relative flex min-h-0 flex-1 flex-col"
        id={panel}
        role="tabpanel"
        aria-labelledby={`${panel}-${tab}`}
      >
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
          className="crm-pane-scroll crm-history ajr-feed-col flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-y-contain px-3 py-3 pb-7 text-sm leading-relaxed [--feed-pad:1.25rem] [overflow-wrap:anywhere] sm:px-5"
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
            <div className="my-auto flex flex-col items-center gap-1 py-6 text-center">
              <MessageSquare className="mb-1 size-5 text-subtle" aria-hidden />
              <p className="text-sm font-semibold">Hozircha yozuv yo‘q</p>
              <p className="text-xs text-subtle">
                {tab === 'izoh'
                  ? 'Birinchi ichki izohni pastda yozing.'
                  : 'Bu bo‘limdagi harakatlar shu yerda ko‘rinadi.'}
              </p>
            </div>
          )}
          {/* Few entries sit at the bottom, next to the note box (like a chat). */}
          {recent.length > 0 && (
            <div data-history-items className="mt-auto flex flex-col gap-2">
              {recent.map((i, n) => {
                const Icon =
                  i.tab === 'qongiroq'
                    ? Phone
                    : i.tab === 'buyurtma'
                      ? ClipboardList
                      : i.tab === 'etap'
                        ? ArrowRightLeft
                        : History;
                const dayHead = n === 0 || recent[n - 1]!.day !== i.day;
                const continued = continuedNotes[n];
                const pinButton = i.type === 'note' && (
                  <button
                    type="button"
                    aria-label={i.pinned ? 'Ajratilgan izohni yechish' : 'Izohni ajratib qo‘yish'}
                    title={i.pinned ? 'Izohni ajratib qo‘yishni bekor qilish' : 'Izohni ajratib qo‘yish'}
                    disabled={pending}
                    aria-pressed={!!i.pinned}
                    onClick={() => pin(i.id, !i.pinned)}
                    className={cx(
                      'ml-auto grid size-7 shrink-0 place-items-center rounded-md transition-opacity focus-visible:outline focus-visible:outline-primary hover:bg-muted',
                      // Unpinned: shown on hover or keyboard focus (always on touch screens).
                      i.pinned
                        ? 'text-warning'
                        : 'text-subtle hover:text-fg focus-visible:opacity-100 group-hover/note:opacity-100 [@media(hover:hover)]:opacity-0',
                    )}
                  >
                    <Pin className="size-3.5" aria-hidden fill={i.pinned ? 'currentColor' : 'none'} />
                  </button>
                );
                return (
                  <div key={`${i.type}-${i.id}`} className={cx('flex flex-col gap-2', continued && '-mt-1')}>
                    {dayHead && (
                      <div className="my-1 flex items-center gap-2.5 text-xs font-semibold text-subtle">
                        <span className="h-px flex-1 bg-line" />
                        <span className="rounded-full bg-muted px-2.5 py-0.5">{i.day}</span>
                        <span className="h-px flex-1 bg-line" />
                      </div>
                    )}
                    {i.type === 'event' ? (
                      <div className="grid grid-cols-[38px_24px_minmax(0,1fr)] items-start gap-2 rounded-lg px-2 py-1 text-[13px] text-subtle">
                        <time className="text-xs leading-6 whitespace-nowrap tabular-nums">{i.time}</time>
                        <span className="grid size-6 place-items-center rounded-md bg-muted text-primary-strong">
                          <Icon className="size-3.5" aria-hidden />
                        </span>
                        <span className="leading-6 break-words">{i.text}</span>
                        {i.audio && (
                          <audio
                            controls
                            preload="none"
                            src={i.audio}
                            className="col-start-3 h-8 w-full max-w-[360px]"
                            aria-label="Qo‘ng‘iroq yozuvi"
                          />
                        )}
                      </div>
                    ) : (
                      <div
                        className={cx(
                          'group/note my-0.5 flex min-w-0 items-start gap-2',
                          !i.mine && 'flex-row-reverse',
                        )}
                      >
                        {continued ? (
                          <span aria-hidden className="w-7 shrink-0" />
                        ) : (
                          <Avatar name={i.author} size={28} />
                        )}
                        <article
                          data-note-bubble={i.mine ? 'self' : 'other'}
                          className="w-fit min-w-0 max-w-[min(calc(100%_-_2.5rem),64ch)]"
                          title={continued ? i.time : undefined}
                        >
                          {!continued ? (
                            <div className="flex min-h-6 flex-wrap items-center gap-x-1.5 px-0.5">
                              <span className="text-xs font-semibold">{i.mine ? 'Siz' : i.author}</span>
                              {!i.mine && i.role && <span className="text-xs text-subtle">· {i.role}</span>}
                              <time dateTime={i.at} data-note-time className="text-xs tabular-nums text-subtle">
                                {i.time}
                              </time>
                              {pinButton}
                            </div>
                          ) : (
                            <time dateTime={i.at} className="sr-only">
                              {i.time}
                            </time>
                          )}
                          <div
                            className={cx(
                              'rounded-xl border px-3 py-1.5 text-sm leading-relaxed break-words whitespace-pre-wrap',
                              i.mine
                                ? 'rounded-tl-sm border-primary/35 bg-primary-soft/80'
                                : 'rounded-tr-sm border-line bg-muted',
                              i.pinned && 'border-warning/60',
                              continued && 'flex items-start gap-1.5 py-1 pr-1.5',
                            )}
                          >
                            <span>{i.text}</span>
                            {continued && pinButton}
                          </div>
                        </article>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {away && (
          <Button
            variant="outline"
            size="sm"
            className="absolute right-4 bottom-2 shadow-md"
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

export type DueTone = 'overdue' | 'today' | 'later';

export interface CardTask {
  id: string;
  label: string;
  when: string;
  due: DueTone;
  /** false: a call task of an open lead, it closes with the call result (complete_task: NEED_RESULT) */
  canComplete: boolean;
}

/** Due chip colours, same as the Kanban card: overdue red, today orange, later grey. */
const DUE_CHIP: Record<DueTone, string> = {
  overdue: 'bg-danger/15 text-danger',
  today: 'bg-warning/15 text-warning',
  later: 'bg-muted text-subtle',
};
const DUE_ICON: Record<DueTone, string> = {
  overdue: 'text-danger',
  today: 'text-warning',
  later: 'text-subtle',
};

/** Open tasks of the lead: compact lines right above the note box (V7-4, V7-5). */
export function TaskList({ tasks, more }: { tasks: CardTask[]; more: number }) {
  const router = useRouter();
  const [moving, setMoving] = useState<CardTask | null>(null);
  const [due, setDue] = useState('');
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

  const move = () =>
    start(async () => {
      if (!moving) return;
      if (!due) return setError('Sana va vaqtni tanlang');
      const r = await rescheduleTask(moving.id, due).catch(() => ({ ok: false as const, error: NETWORK }));
      if (!r.ok) return setError(r.error);
      setMoving(null);
      setError(null);
      router.refresh();
    });

  const small =
    'inline-flex min-h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50';
  return (
    <div role="region" aria-label="Vazifalar" className="ajr-feed-col shrink-0 border-t border-line px-2 py-1 sm:px-3">
      <ul className="flex flex-col">
        {tasks.map((t) => (
          <li
            key={t.id}
            data-task
            data-due={t.due}
            className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-0.5 py-0.5 text-xs"
          >
            <Clock className={cx('size-3.5 shrink-0', DUE_ICON[t.due])} aria-hidden />
            <span className="min-w-0 truncate font-semibold" title={t.label}>
              {t.label}
            </span>
            <time
              className={cx(
                'shrink-0 rounded-md px-1.5 py-0.5 font-semibold whitespace-nowrap tabular-nums',
                DUE_CHIP[t.due],
              )}
            >
              {t.due === 'overdue' && <span>Kechikkan: </span>}
              {t.when}
            </time>
            <span className="ml-auto flex shrink-0 gap-1">
              <button
                type="button"
                disabled={pending}
                onClick={() => done(t)}
                title={
                  t.canComplete
                    ? 'Vazifa bajarildi'
                    : 'Qo‘ng‘iroq natijasini tanlang (Ko‘tarmadi, Qayta aloqa, Zakaz…) — vazifa o‘zi yopiladi'
                }
                className={cx(small, 'border border-line bg-card text-fg hover:bg-muted')}
              >
                {t.canComplete ? (
                  <Check className="size-3.5 text-success" aria-hidden />
                ) : (
                  <ListChecks className="size-3.5 text-primary" aria-hidden />
                )}
                {busy === t.id ? 'Saqlanmoqda…' : t.canComplete ? 'Bajarildi' : 'Natijani tanlash'}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setError(null);
                  setHint(null);
                  setDue(quickDue('1h'));
                  setMoving(t);
                }}
                className={cx(small, 'text-subtle hover:bg-muted hover:text-fg')}
              >
                Vaqtini o‘zgartirish
              </button>
            </span>
          </li>
        ))}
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
      {moving && (
        <Overlay title="Vazifa vaqti" onClose={() => setMoving(null)}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              move();
            }}
          >
            <p className="text-sm font-semibold">{moving.label}</p>
            <DuePicker value={due} onChange={setDue} label="Qachon?" />
            {error && (
              <p role="alert" className="text-sm font-semibold text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setMoving(null)}>
                Bekor qilish
              </Button>
              <Button type="submit" disabled={pending}>
                Saqlash
              </Button>
            </div>
          </form>
        </Overlay>
      )}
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
 * amoCRM-style composer at the bottom of the card. The box is for an internal note; "Vazifa qo‘yish" (T) above it
 * turns it into a task (type, quick time, text) right there. Ctrl/Cmd + Enter saves in both.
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
    wantFocus.current = focusText;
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
    'crm-pane-scroll max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-lg bg-transparent px-2 py-1 text-sm leading-5 text-fg outline-none [field-sizing:content] placeholder:text-subtle overscroll-y-contain';
  const chip = (on: boolean) =>
    cx(
      'min-h-8 rounded-full border px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
      on ? 'border-primary bg-primary-soft text-primary-strong' : 'border-line bg-card text-fg hover:bg-muted',
    );

  return (
    <form
      aria-label="Izoh va vazifa"
      className="ajr-feed-col @container flex shrink-0 flex-col gap-1 border-t border-line bg-muted/35 px-2 py-1.5 sm:px-3"
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (mode === 'izoh') saveNote();
        else saveTask();
      }}
    >
      <div className="flex min-h-7 items-center justify-between gap-2 text-xs">
        {mode === 'izoh' ? (
          <button
            type="button"
            onClick={() => switchTo('vazifa', true)}
            aria-keyshortcuts="T"
            title="Vazifa qo‘yish (T)"
            className="inline-flex min-h-7 items-center gap-1 rounded-md px-1.5 font-semibold text-primary-strong hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-primary"
          >
            <Plus className="size-3.5" aria-hidden /> Vazifa qo‘yish
          </button>
        ) : (
          <span className="flex items-center gap-1.5 px-0.5">
            <ListTodo className="size-3.5 text-primary-strong" aria-hidden />
            <span className="font-semibold text-fg">Yangi vazifa</span>
            <button
              type="button"
              onClick={() => switchTo('izoh', true)}
              aria-keyshortcuts="N"
              title="Izohga qaytish (N)"
              className="inline-flex min-h-7 items-center rounded-md px-1.5 font-semibold text-subtle hover:bg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-primary"
            >
              Bekor qilish
            </button>
          </span>
        )}
        <span role="status" className={cx('truncate', saved ? 'font-semibold text-success' : 'text-subtle')}>
          {pending
            ? 'Saqlanmoqda…'
            : saved
              ? saved
              : mode === 'izoh'
                ? 'Faqat xodimlar ko‘radi'
                : due
                  ? `Muddat: ${when(due)}`
                  : 'Vaqtni tanlang'}
        </span>
      </div>

      {mode === 'vazifa' && (
        <div className="flex flex-wrap items-center gap-1.5 px-0.5">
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

      <div className="flex flex-col gap-1 rounded-xl border border-line bg-card px-1.5 py-1 @min-[390px]:flex-row @min-[390px]:items-center">
        {mode === 'izoh' ? (
          <textarea
            ref={noteBox}
            rows={2}
            readOnly={pending}
            value={note}
            aria-label="Ichki izoh"
            placeholder="Ichki izoh yozing…"
            aria-keyshortcuts="Control+Enter Meta+Enter"
            title="Faqat xodimlar ko‘radi. Ctrl + Enter bilan saqlash."
            className={field}
            onChange={(e) => change(e.target.value)}
            onKeyDown={onCtrlEnter}
          />
        ) : (
          <textarea
            ref={taskBox}
            rows={2}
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
        <div className="flex shrink-0 items-center justify-end gap-1.5">
          {mode === 'izoh' && <Templates onPick={addTemplate} disabled={pending} initial={templates} />}
          <Button
            type="submit"
            size="sm"
            disabled={pending || empty}
            title="Ctrl + Enter bilan saqlash"
            className="min-h-9 shrink-0 px-2.5 text-xs"
          >
            <Send className="size-3.5" aria-hidden /> Saqlash
          </Button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="px-1 text-xs font-semibold text-danger">
          {error}
        </p>
      ) : restored && mode === 'izoh' ? (
        <p role="status" className="px-1 text-xs text-subtle">
          Yozilmay qolgan izoh tiklandi
        </p>
      ) : null}
    </form>
  );
}

/**
 * "Tayyor izoh": ready phrases next to Saqlash (one press puts the text in the box). The button opens and closes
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
      <Button
        ref={trigger}
        size="sm"
        variant="ghost"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close(false) : (setError(null), setOpen(true)))}
        className="min-h-9 px-2 text-xs"
      >
        <ListPlus className="size-3.5" aria-hidden /> Tayyor izoh{' '}
        <ChevronDown className={cx('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
      </Button>
      {open && (
        <div className="absolute right-0 bottom-[calc(100%+6px)] z-20 flex w-72 max-w-[calc(100vw-2rem)] flex-col rounded-xl border border-line bg-card p-1 shadow-xl">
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
