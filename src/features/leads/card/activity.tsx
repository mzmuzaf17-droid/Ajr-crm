'use client';
import { Check, ChevronDown, Clock, Lock, Pin } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { Overlay } from '@/components/overlay';
import { Avatar, Button, cx, Textarea } from '@/components/ui';
import { completeTask, createTask, rescheduleTask } from '@/features/tasks/actions';
import { browserStore, clearDraft, readDraft, writeDraft } from '@/lib/drafts';
import { NOTE_TEMPLATES } from '@/lib/labels';
import { addNote, pinNote } from '../actions';
import { DuePicker, quickDue } from '../due-picker';

export interface FeedItem {
  id: number;
  type: 'event' | 'note';
  tab: 'etap' | 'izoh' | 'buyurtma' | 'qongiroq' | 'boshqa';
  day: string;
  time: string;
  text: string;
  author?: string;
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
  const pinned = items.find((i) => i.pinned);
  const shown = items.filter((i) => tab === 'all' || i.tab === tab || (tab === 'etap' && i.tab === 'buyurtma'));
  const recent = shown.slice(-limit);
  const history = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const prependHeight = useRef<number | null>(null);
  const latest = recent.at(-1);
  const latestKey = latest ? `${latest.type}-${latest.id}` : '';
  const ownNote = latest?.type === 'note' && latest.mine;
  const lastShown = useRef('');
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
        className="flex shrink-0 items-center gap-4 overflow-x-auto border-b border-line px-3 [scrollbar-width:none] sm:gap-5 sm:px-5"
        role="tablist"
        aria-label="Faoliyat filtri"
      >
        {TABS.map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => {
              if (tab === k) return;
              followLatest.current = true;
              prependHeight.current = null;
              setTab(k);
            }}
            className={cx(
              'min-h-11 shrink-0 border-b-2 py-2.5 text-[13px] whitespace-nowrap',
              tab === k ? 'border-fg font-semibold text-fg' : 'border-transparent text-subtle hover:text-fg',
            )}
          >
            {l} {k !== 'all' && <span className="text-subtle">· {items.filter((i) => i.tab === k).length}</span>}
          </button>
        ))}
      </div>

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
        ref={history}
        role="region"
        aria-label="Mijoz tarixi"
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          followLatest.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
        className="crm-pane-scroll crm-history flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-y-contain px-3 py-3 text-sm leading-relaxed [overflow-wrap:anywhere] sm:px-5"
      >
        {shown.length > limit && (
          <Button size="sm" variant="outline" className="shrink-0 self-center" onClick={() => {
            prependHeight.current = history.current?.scrollHeight ?? null;
            setLimit((n) => n + 40);
          }}>
            Oldingi yozuvlarni ko‘rsatish
          </Button>
        )}
        {shown.length === 0 && <p className="py-6 text-center text-sm text-subtle">Hozircha yozuv yo‘q</p>}
        {recent.map((i, n) => {
          const dayHead = n === 0 || recent[n - 1]!.day !== i.day;
          return (
            <div key={`${i.type}-${i.id}`} className="flex flex-col gap-2">
              {dayHead && (
                <div className="mt-1.5 mb-0.5 flex items-center gap-2.5 text-[11px] font-semibold text-subtle">
                  <span className="h-px flex-1 bg-line" />
                  {i.day}
                  <span className="h-px flex-1 bg-line" />
                </div>
              )}
              {i.type === 'event' ? (
                <div className="grid grid-cols-[44px_10px_minmax(0,1fr)] items-start gap-2 text-xs text-subtle/80">
                  <span className="leading-5">{i.time}</span>
                  <span className="mt-2 size-[5px] justify-self-center rounded-full bg-line" aria-hidden />
                  <span className="leading-5 break-words">{i.text}</span>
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
                <div className="mt-1 flex gap-2.5">
                  <Avatar name={i.author} size={32} />
                  <div
                    className={cx(
                      'min-w-0 flex-1 rounded-[4px_14px_14px_14px] border px-3.5 py-2.5',
                      i.mine ? 'border-primary/40 bg-own' : 'border-line bg-muted',
                      i.pinned && 'border-warning/60',
                    )}
                  >
                    <div className="mb-0.5 flex flex-wrap items-baseline gap-x-2">
                      <span className={cx('text-[13px] font-semibold', i.mine && 'text-primary-strong')}>
                        {i.mine ? 'Siz' : i.author}
                      </span>
                      <span className="text-xs text-subtle">
                        {i.role} · {i.time}
                      </span>
                      <span className="flex-1" />
                      <button
                        type="button"
                        disabled={pending}
                        aria-pressed={!!i.pinned}
                        onClick={() => pin(i.id, !i.pinned)}
                        className={cx('text-xs', i.pinned ? 'font-semibold text-warning' : 'text-subtle hover:text-fg')}
                      >
                        {i.pinned ? 'Pinlangan' : 'Pin'}
                      </button>
                    </div>
                    <div className="break-words whitespace-pre-wrap">{i.text}</div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** The open task right above the note box: reschedule or add one. */
export function TaskLine({
  lead,
  task,
}: {
  lead: string;
  /** canComplete: only a hand-made task; a call task closes with the call result (stage). */
  task: { id: string; label: string; when: string; overdue: boolean; canComplete: boolean } | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'move' | 'new' | null>(null);
  const [due, setDue] = useState(() => quickDue('1h'));
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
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
        className={cx(
          'mx-3 mt-2 flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-line bg-muted px-3 py-2 text-[13px]',
        )}
      >
        <Clock className="size-4 shrink-0 text-subtle" aria-hidden />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {task ? (
            <>
              <b>Vazifa:</b> {task.label} — <b className={task.overdue ? 'text-danger' : ''}>{task.when}</b>
            </>
          ) : (
            <span className="text-subtle">Ochiq vazifa yo‘q</span>
          )}
        </span>
        <span className="ml-auto flex flex-wrap gap-2">
          {task?.canComplete && (
            <Button
              size="sm"
              variant="outline"
              className="min-h-8 text-xs"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await completeTask(task.id);
                  if (!r.ok) return setError(r.error);
                  setError(null);
                  router.refresh();
                })
              }
            >
              <Check className="size-3.5" aria-hidden /> Bajarildi
            </Button>
          )}
          {task && (
            <Button
              size="sm"
              variant="outline"
              className="min-h-8 text-xs"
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
            + Vazifa
          </Button>
        </span>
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
  const [pending, start] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);

  const change = (text: string) => {
    setTyped(text);
    setError(null);
    writeDraft(browserStore(), lead, text);
  };

  const addTemplate = (t: string) => {
    change(note.trim() ? `${note.trimEnd()}\n${t}` : t);
    box.current?.focus();
  };

  return (
    <form
      className="m-2 mt-2 flex shrink-0 flex-col gap-2 rounded-xl border border-line bg-muted p-2.5 sm:m-3 sm:p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (!note.trim()) return setError('Izoh bo‘sh');
        start(async () => {
          const r = await addNote(lead, note);
          if (!r.ok) return setError(r.error);
          clearDraft(browserStore(), lead);
          setTyped('');
          router.refresh();
        });
      }}
    >
      <label htmlFor="note-box" className="flex items-center gap-1.5 text-xs font-semibold">
        <Lock className="size-3.5 text-subtle" aria-hidden />
        Ichki izoh
        <span className="font-normal text-subtle">· faqat xodimlar ko‘radi</span>
      </label>
      <Textarea
        ref={box}
        id="note-box"
        rows={4}
        value={note}
        placeholder="Mijoz bilan gaplashuv, kelishuv yoki eslatmani yozing…"
        className="crm-pane-scroll h-[104px] min-h-[104px] resize-none overscroll-y-contain leading-relaxed lg:h-[clamp(3.5rem,calc(17dvh-45px),6.5rem)] lg:min-h-0"
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            if (!e.repeat && !pending) e.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {error ? (
          <span role="alert" className="text-xs font-semibold text-danger">
            {error}
          </span>
        ) : (
          <span className="text-xs text-subtle">
            {restored ? 'Yozilmay qolgan izoh tiklandi · ' : note ? 'Qoralama saqlanmoqda · ' : ''}Ctrl + Enter —
            saqlash
          </span>
        )}
        <span className="flex-1" />
        <Templates onPick={addTemplate} />
        <Button type="submit" size="sm" disabled={pending}>
          Saqlash
        </Button>
      </div>
    </form>
  );
}

/** "Tayyor izoh": a short menu of ready phrases next to Saqlash (one press puts the text in the box). */
function Templates({ onPick }: { onPick: (t: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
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
        size="sm"
        variant="outline"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="text-xs"
      >
        Tayyor izoh <ChevronDown className="size-3.5" aria-hidden />
      </Button>
      {open && (
        <div
          role="menu"
          aria-label="Tayyor izohlar"
          className="absolute right-0 bottom-[calc(100%+6px)] z-20 flex w-56 max-w-[calc(100vw-6rem)] flex-col rounded-xl border border-line bg-card p-1 shadow-xl"
        >
          {NOTE_TEMPLATES.map((t) => (
            <button
              key={t}
              type="button"
              role="menuitem"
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
