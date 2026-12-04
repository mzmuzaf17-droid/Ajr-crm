'use client';
import {
  ArrowDown,
  ArrowRightLeft,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  History,
  MessageSquare,
  ListPlus,
  Send,
  Phone,
  Pin,
  Plus,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { Overlay } from '@/components/overlay';
import { Avatar, Button, cx } from '@/components/ui';
import { completeTask, createTask, rescheduleTask } from '@/features/tasks/actions';
import { browserStore, clearDraft, readDraft, writeDraft } from '@/lib/drafts';
import { NOTE_TEMPLATES } from '@/lib/labels';
import { addNote, pinNote } from '../actions';
import { DuePicker, quickDue } from '../due-picker';
import { noteContinuations } from './note-groups';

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
export function Activity({ items, nextAction }: { items: FeedItem[]; nextAction: React.ReactNode }) {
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
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-line px-2 py-1.5 [scrollbar-width:none] sm:px-3"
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
              <span className="rounded bg-muted px-1 text-[11px] tabular-nums text-subtle">{counts[k]}</span>
            )}
          </button>
        ))}
      </div>
      {nextAction}

      {pinned && (
        <div className="flex shrink-0 items-center gap-2.5 border-b border-line px-5 py-2.5 text-[13px]">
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
          className="crm-pane-scroll crm-history flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-y-contain px-3 py-3 pb-7 text-sm leading-relaxed [overflow-wrap:anywhere] sm:px-5"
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
                  'ml-auto grid size-7 shrink-0 place-items-center rounded-md focus-visible:outline focus-visible:outline-primary hover:bg-muted',
                  i.pinned ? 'text-warning' : 'text-subtle hover:text-fg',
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
                  <div className={cx('my-0.5 flex min-w-0 items-start gap-2', !i.mine && 'flex-row-reverse')}>
                    {continued ? <span aria-hidden className="w-7 shrink-0" /> : <Avatar name={i.author} size={28} />}
                    <article
                      data-note-bubble={i.mine ? 'self' : 'other'}
                      className="w-fit min-w-0 max-w-[min(calc(100%_-_2.5rem),64ch)]"
                      title={continued ? i.time : undefined}
                    >
                      {!continued ? (
                        <div className="flex min-h-6 flex-wrap items-center gap-x-1.5 px-0.5">
                          <span className="text-xs font-semibold">{i.mine ? 'Siz' : i.author}</span>
                          {i.role && <span className="text-xs text-subtle">· {i.role}</span>}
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

/** The next action stays visible above the scrollable history. */
export function TaskLine({
  lead,
  tasks,
}: {
  lead: string;
  /** Open-lead call tasks close by recording a result; other tasks can close directly. */
  tasks: { id: string; label: string; when: string; overdue: boolean; canComplete: boolean }[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'move' | 'new' | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');
  const remaining = tasks.filter((t) => !completedIds.includes(t.id));
  const task = remaining.find((t) => t.id === selectedId) ?? remaining[0];
  const [due, setDue] = useState(() => quickDue('1h'));
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const stageTriggerId = `lead-stage-trigger-${lead}`;
  function openResult() {
    const trigger = document.getElementById(stageTriggerId);
    if (!(trigger instanceof HTMLButtonElement) || trigger.disabled) {
      setError('Qo‘ng‘iroq natijasini belgilash uchun mas’ul bilan bog‘laning.');
      return;
    }
    setError(null);
    trigger.scrollIntoView({ block: 'nearest' });
    trigger.focus({ preventScroll: true });
    if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click();
  }

  const save = () =>
    start(async () => {
      const r =
        mode === 'move' && task
          ? await rescheduleTask(task.id, due)
          : await createTask({ lead_id: lead, title, due_at: due });
      if (!r.ok) return setError(r.error);
      setMode(null);
      setTitle('');
      router.refresh();
    });
  return (
    <>
      <div
        role="region"
        aria-label="Keyingi qadam"
        className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-muted/45 px-3 py-1.5"
      >
        <Clock className={cx('size-4 shrink-0', task?.overdue ? 'text-danger' : 'text-subtle')} aria-hidden />
        <div className="min-w-[9rem] flex-1">
          <p className="text-[11px] font-semibold text-subtle">Keyingi qadam</p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs [overflow-wrap:anywhere]">
            <span className={task ? 'font-semibold' : 'text-subtle'}>{task?.label ?? 'Vazifa belgilanmagan'}</span>
            {task && (
              <time
                className={cx(
                  'rounded-md px-1.5 py-0.5 font-semibold',
                  task.overdue ? 'bg-danger/10 text-danger' : 'bg-primary-soft text-primary-strong',
                )}
              >
                {task.overdue && <span>Kechikkan: </span>}
                {task.when}
              </time>
            )}
          </p>
        </div>
        <span className="ml-auto flex flex-wrap gap-1.5">
          {task?.canComplete && (
            <Button
              size="sm"
              variant="outline"
              className="min-h-8 text-xs"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setFeedback('');
                  setError(null);
                  try {
                    const r = await completeTask(task.id);
                    if (!r.ok) return setError(r.error);
                    setCompletedIds((ids) => [...ids, task.id]);
                    setSelectedId(null);
                    setFeedback('Vazifa bajarildi.');
                    router.refresh();
                  } catch {
                    setError('Vazifa yopilmadi. Qayta urinib ko‘ring.');
                  }
                })
              }
            >
              <Check className="size-3.5" aria-hidden /> Bajarildi
            </Button>
          )}
          {task && !task.canComplete && (
            <Button size="sm" variant="outline" className="min-h-8 text-xs" onClick={openResult}>
              Natijani belgilash
            </Button>
          )}
          {task && (
            <Button
              size="sm"
              variant="outline"
              className="min-h-8 text-xs"
              disabled={pending}
              onClick={() => (setError(null), setMode('move'))}
            >
              Vaqtini o‘zgartirish
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            className="min-h-8 text-xs"
            onClick={() => (setError(null), setMode('new'))}
          >
            <Plus className="size-3.5" aria-hidden /> Vazifa
          </Button>
        </span>
        {task && remaining.length > 1 && (
          <select
            aria-label="Ochiq vazifani tanlash"
            className="min-h-8 w-full rounded-lg border border-line bg-card px-2 text-xs"
            value={task.id}
            disabled={pending}
            onChange={(e) => {
              setSelectedId(e.target.value);
              setFeedback('');
              setError(null);
            }}
          >
            {remaining.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} · {t.when}
              </option>
            ))}
          </select>
        )}
        <p role="status" className={cx('w-full text-xs font-semibold text-success', !feedback && 'sr-only')}>
          {feedback}
        </p>
      </div>
      {error && !mode && (
        <p role="alert" className="mx-3 mt-1.5 text-xs font-semibold text-danger">
          {error}
        </p>
      )}
      {mode && (
        <Overlay title={mode === 'move' ? 'Vazifa vaqti' : 'Yangi vazifa'} onClose={() => setMode(null)}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (mode === 'new' && !title.trim()) return setError('Vazifa nomini yozing');
              if (!due) return setError('Sana va vaqtni tanlang');
              save();
            }}
          >
            {mode === 'new' && (
              <label className="flex flex-col gap-1 text-xs font-semibold text-subtle">
                Nima qilish kerak?
                <input
                  className="min-h-10 rounded-[10px] border border-line bg-card px-3 text-sm text-fg"
                  value={title}
                  autoFocus
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setError(null);
                  }}
                />
              </label>
            )}
            <DuePicker value={due} onChange={setDue} label="Qachon?" />
            {error && (
              <p role="alert" className="text-sm font-semibold text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setMode(null)}>
                Bekor qilish
              </Button>
              <Button type="submit" disabled={pending}>
                Saqlash
              </Button>
            </div>
          </form>
        </Overlay>
      )}
    </>
  );
}

const subscribeStorage = (cb: () => void) => {
  window.addEventListener('storage', cb);
  return () => window.removeEventListener('storage', cb);
};

/** Render with key={lead}: the draft belongs to one lead. */
export function NoteBox({ lead }: { lead: string }) {
  const router = useRouter();
  // An unsent note left in this browser comes back; the server renders an empty box, the browser fills it in.
  const stored = useSyncExternalStore(
    subscribeStorage,
    () => readDraft(browserStore(), lead),
    () => '',
  );
  const [typed, setTyped] = useState<string | null>(null);
  const note = typed ?? stored;
  const restored = typed === null && stored !== '';
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);

  const change = (text: string) => {
    setTyped(text);
    setSaved(false);
    setError(null);
    writeDraft(browserStore(), lead, text);
  };

  const addTemplate = (t: string) => {
    if (pending) return;
    change(note.trim() ? `${note.trimEnd()}\n${t}` : t);
    box.current?.focus();
  };

  return (
    <form
      className="@container flex shrink-0 flex-col gap-1 border-t border-line bg-muted/35 px-2 py-1.5 sm:px-3"
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (!note.trim()) return setError('Izoh bo‘sh');
        start(async () => {
          const r = await addNote(lead, note);
          if (!r.ok) return setError(r.error);
          clearDraft(browserStore(), lead);
          setTyped('');
          setSaved(true);
          router.refresh();
        });
      }}
    >
      <div className="flex min-h-5 items-center justify-between gap-2 px-0.5 text-xs">
        <label htmlFor="note-box" className="font-semibold text-fg">
          Ichki izoh <span className="sr-only">· faqat xodimlar ko‘radi</span>
        </label>
        <span role="status" className={saved ? 'font-semibold text-success' : 'text-subtle'}>
          {pending ? 'Saqlanmoqda…' : saved ? 'Izoh saqlandi' : 'Faqat xodimlar ko‘radi'}
        </span>
      </div>
      <div className="flex flex-col gap-1 rounded-xl border border-line bg-card px-1.5 py-1 @min-[390px]:flex-row @min-[390px]:items-center">
        <textarea
          ref={box}
          id="note-box"
          rows={2}
          readOnly={pending}
          value={note}
          placeholder="Ichki izoh yozing…"
          aria-keyshortcuts="Control+Enter Meta+Enter"
          title="Faqat xodimlar ko‘radi. Ctrl + Enter bilan saqlash."
          className="crm-pane-scroll h-10 min-w-0 flex-1 resize-none rounded-lg bg-transparent px-2 py-1 text-sm leading-5 text-fg outline-none placeholder:text-subtle/90 overscroll-y-contain"
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              if (!e.repeat && !pending) e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="flex shrink-0 items-center justify-end gap-1.5">
          <Templates onPick={addTemplate} disabled={pending} />
          <Button
            type="submit"
            size="sm"
            disabled={pending || !note.trim()}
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
      ) : restored ? (
        <p role="status" className="px-1 text-xs text-subtle">
          Yozilmay qolgan izoh tiklandi
        </p>
      ) : null}
    </form>
  );
}

/** "Tayyor izoh": a short menu of ready phrases next to Saqlash (one press puts the text in the box). */
function Templates({ onPick, disabled }: { onPick: (t: string) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    box.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (box.current?.contains(document.activeElement)) trigger.current?.focus();
      setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <Button
        ref={trigger}
        size="sm"
        variant="ghost"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="min-h-9 px-2 text-xs"
      >
        <ListPlus className="size-3.5" aria-hidden /> Tayyor izoh <ChevronDown className="size-3.5" aria-hidden />
      </Button>
      {open && (
        <div
          role="menu"
          aria-label="Tayyor izohlar"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
          }}
          onKeyDown={(e) => {
            const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
            const i = items.indexOf(document.activeElement as HTMLButtonElement);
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
          className="absolute right-0 bottom-[calc(100%+6px)] z-20 flex w-56 max-w-[calc(100vw-6rem)] flex-col rounded-xl border border-line bg-card p-1 shadow-xl"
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
              className="rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
            >
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
