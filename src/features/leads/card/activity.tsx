'use client';
import { Clock, Pin } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Overlay } from '@/components/overlay';
import { Avatar, Button, cx, Textarea } from '@/components/ui';
import { createTask, rescheduleTask } from '@/features/tasks/actions';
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
  const pinned = items.find((i) => i.pinned);
  const shown = items.filter((i) => tab === 'all' || i.tab === tab || (tab === 'etap' && i.tab === 'buyurtma'));
  const pin = (id: number, on: boolean) =>
    start(async () => {
      await pinNote(id, on);
      router.refresh();
    });

  return (
    <>
      <div
        className="flex items-center gap-4 overflow-x-auto border-b border-line px-5 [scrollbar-width:none] sm:gap-5"
        role="tablist"
        aria-label="Faoliyat filtri"
      >
        {TABS.map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cx(
              'shrink-0 border-b-2 py-2.5 text-[13px] whitespace-nowrap',
              tab === k ? 'border-fg font-semibold text-fg' : 'border-transparent text-subtle hover:text-fg',
            )}
          >
            {l} {k !== 'all' && <span className="text-subtle">· {items.filter((i) => i.tab === k).length}</span>}
          </button>
        ))}
      </div>

      {pinned && (
        <div className="flex items-center gap-2.5 border-b border-line px-5 py-2.5 text-[13px]">
          <Pin className="size-3.5 shrink-0 text-warning" aria-label="Pinlangan" />
          <span className="min-w-0 flex-1 truncate">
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

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-5 py-3 text-sm leading-relaxed">
        {shown.length === 0 && <p className="py-6 text-center text-sm text-subtle">Hozircha yozuv yo‘q</p>}
        {shown.map((i, n) => {
          const dayHead = n === 0 || shown[n - 1]!.day !== i.day;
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
                <div className="grid grid-cols-[44px_10px_minmax(0,1fr)] items-center gap-2 text-xs text-subtle/80">
                  <span>{i.time}</span>
                  <span className="size-[5px] justify-self-center rounded-full bg-line" aria-hidden />
                  <span className="truncate" title={i.text}>
                    {i.text}
                  </span>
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
                    <div className="mb-0.5 flex items-baseline gap-2">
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
                    <div className="whitespace-pre-wrap">{i.text}</div>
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
  task: { id: string; label: string; when: string; overdue: boolean } | null;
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
          'mx-3 mt-3 flex flex-wrap items-center gap-2.5 rounded-xl border px-3 py-2 text-[13px]',
          task?.overdue ? 'border-danger/50 bg-danger/10' : 'border-line bg-muted',
        )}
      >
        <Clock className={cx('size-4 shrink-0', task?.overdue ? 'text-danger' : 'text-subtle')} aria-hidden />
        <span className="min-w-[12rem] flex-1">
          {task ? (
            <>
              <b>Vazifa:</b> {task.label} — <b className={task.overdue ? 'text-danger' : ''}>{task.when}</b>
            </>
          ) : (
            <span className="text-subtle">Ochiq vazifa yo‘q</span>
          )}
        </span>
        <span className="ml-auto flex gap-2">
          {task && (
            <Button size="sm" variant="outline" className="min-h-8 text-xs" onClick={() => setMode('move')}>
              Vaqtini o‘zgartirish
            </Button>
          )}
          <Button size="sm" variant="outline" className="min-h-8 text-xs" onClick={() => setMode('new')}>
            + Vazifa
          </Button>
        </span>
      </div>
      {mode && (
        <Overlay title={mode === 'move' ? 'Vazifa vaqti' : 'Yangi vazifa'} onClose={() => setMode(null)}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (mode === 'new' && !title.trim()) return setError('Vazifa nomini yozing');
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

export function NoteBox({ lead }: { lead: string }) {
  const router = useRouter();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="m-3 flex flex-col gap-2 rounded-2xl border border-warning/60 px-3 py-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!note.trim()) return setError('Izoh bo‘sh');
        start(async () => {
          const r = await addNote(lead, note);
          if (!r.ok) return setError(r.error);
          setNote('');
          router.refresh();
        });
      }}
    >
      <Textarea
        aria-label="Ichki izoh"
        rows={2}
        value={note}
        placeholder="Ichki izoh… (faqat xodimlar ko‘radi)"
        className="min-h-0 border-0 bg-transparent px-0 focus:border-0"
        onChange={(e) => {
          setNote(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit();
        }}
      />
      <div className="flex items-center gap-2">
        {error ? (
          <span role="alert" className="text-xs font-semibold text-danger">
            {error}
          </span>
        ) : (
          <span className="text-xs text-subtle">Ctrl + Enter — saqlash</span>
        )}
        <span className="flex-1" />
        <Button type="submit" size="sm" disabled={pending}>
          Saqlash
        </Button>
      </div>
    </form>
  );
}
