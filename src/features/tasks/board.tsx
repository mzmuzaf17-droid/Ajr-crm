'use client';
import { Check, Clock, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Overlay } from '@/components/overlay';
import { Button, cx, Field, Input } from '@/components/ui';
import { DuePicker, quickDue } from '@/features/leads/due-picker';
import { StageBadge } from '@/features/leads/stage-badge';
import { fromLocal, localDateISO, time, when } from '@/lib/format';
import { OPEN_STAGES, TASK_LABEL, type Stage, type TaskKind } from '@/lib/labels';
import { useNow } from '@/lib/use-now';
import { completeTask, createTask, rescheduleTask } from './actions';
import type { TaskLead } from './lead-options';
import { TaskLeadPicker } from './task-lead-picker';

export type Bucket = 'overdue' | 'today' | 'later';
export interface TaskCard {
  id: string;
  lead_id: string | null;
  kind: TaskKind;
  title: string | null;
  due_at: string;
  bucket: Bucket;
  stage: Stage | null;
  attempts: number | null;
  full_name: string | null;
  product_name: string | null;
}

const COLS: { bucket: Bucket; label: string; hint: string }[] = [
  { bucket: 'overdue', label: 'Muddati o‘tgan', hint: 'Avval shularni bajaring' },
  { bucket: 'today', label: 'Bugun', hint: 'Vaqt bo‘yicha' },
  { bucket: 'later', label: 'Keyingi', hint: 'Ertadan boshlab' },
];

/** New due time when a card is dropped on "Bugun" (same time today if still ahead, else in 15 min) or "Keyingi" (tomorrow, same time). */
export function dueForDrop(bucket: Bucket, current: string, now = new Date()): string | null {
  const hm = time(current);
  if (bucket === 'today') {
    const t = fromLocal(localDateISO(now), hm);
    return (t.getTime() > now.getTime() + 60_000 ? t : new Date(now.getTime() + 15 * 60_000)).toISOString();
  }
  if (bucket === 'later') return fromLocal(localDateISO(new Date(now.getTime() + 86400_000)), hm).toISOString();
  return null;
}

export function TaskBoard({ tasks, counts }: { tasks: TaskCard[]; counts: Record<Bucket, number> }) {
  const router = useRouter();
  const now = useNow();
  const [drag, setDrag] = useState<TaskCard | null>(null);
  const [over, setOver] = useState<Bucket | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const openLead = (id: string) => router.push(`/lid/${id}`);

  function drop(bucket: Bucket) {
    const t = drag;
    setDrag(null);
    setOver(null);
    if (!t || t.bucket === bucket) return;
    const due = dueForDrop(bucket, t.due_at);
    if (!due) return setError('Vazifani “Muddati o‘tgan” ustuniga qo‘yib bo‘lmaydi');
    setError(null);
    start(async () => {
      const r = await rescheduleTask(t.id, due);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  }

  function done(t: TaskCard) {
    // A call of an open lead is finished by recording the result in the lead panel.
    if (t.lead_id && t.kind !== 'other' && t.stage && OPEN_STAGES.includes(t.stage)) return openLead(t.lead_id);
    start(async () => {
      const r = await completeTask(t.id);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        {error ? (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        ) : (
          <p className="text-xs text-subtle">
            Kartochkani “Bugun” yoki “Keyingi” ustuniga sudrab vaqtini o‘zgartiring.
          </p>
        )}
        <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden /> Vazifa qo‘shish
        </Button>
      </div>
      <div className={cx('grid gap-3 md:grid-cols-3', pending && 'opacity-70')}>
        {COLS.map((col) => {
          const list = tasks.filter((t) => t.bucket === col.bucket);
          return (
            <section
              key={col.bucket}
              aria-label={col.label}
              onDragOver={(e) => {
                if (!drag || col.bucket === 'overdue') return;
                e.preventDefault();
                setOver(col.bucket);
              }}
              onDragLeave={() => setOver((o) => (o === col.bucket ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                drop(col.bucket);
              }}
              className={cx(
                'flex flex-col rounded-2xl border',
                col.bucket === 'overdue' ? 'border-line border-t-4 border-t-danger bg-muted' : 'border-line bg-muted',
                over === col.bucket && 'ring-2 ring-primary/40',
              )}
            >
              <header className="flex items-center justify-between px-3 py-2.5">
                <span>
                  <span className={cx('text-sm font-bold', col.bucket === 'overdue' && 'text-danger')}>
                    {col.label}
                  </span>
                  <span className="ml-2 text-xs text-subtle">{col.hint}</span>
                </span>
                <span className="rounded-full bg-card px-2 text-xs font-semibold text-subtle">
                  {counts[col.bucket]}
                </span>
              </header>
              <ul className="flex max-h-[calc(100vh-240px)] min-h-32 flex-col gap-2 overflow-y-auto px-2 pb-2">
                {list.map((t) => (
                  <li key={t.id}>
                    <article
                      draggable
                      onDragStart={() => setDrag(t)}
                      onDragEnd={() => {
                        setDrag(null);
                        setOver(null);
                      }}
                      className="flex cursor-grab flex-col gap-1.5 rounded-xl border border-line bg-card p-3 shadow-sm active:cursor-grabbing"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-primary-strong">
                            {t.kind === 'other' ? (t.title ?? TASK_LABEL.other) : TASK_LABEL[t.kind]}
                          </div>
                          {t.full_name && (
                            <button
                              type="button"
                              onClick={() => t.lead_id && openLead(t.lead_id)}
                              className="text-left font-semibold hover:text-primary"
                            >
                              {t.full_name}
                            </button>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Bajarildi: ${t.full_name ?? t.title ?? ''}`}
                          onClick={() => done(t)}
                          disabled={pending}
                          title="Bajarildi"
                        >
                          <Check className="size-4" aria-hidden />
                        </Button>
                      </div>
                      {t.product_name && <div className="text-xs text-subtle">{t.product_name}</div>}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={cx(
                            'flex items-center gap-1 text-xs font-semibold',
                            new Date(t.due_at).getTime() < now ? 'text-danger' : 'text-subtle',
                          )}
                        >
                          <Clock className="size-3.5" aria-hidden /> {when(t.due_at, new Date(now))}
                        </span>
                        {t.stage && <StageBadge stage={t.stage} />}
                      </div>
                    </article>
                  </li>
                ))}
                {counts[col.bucket] > list.length && (
                  <li className="px-2 text-xs text-subtle">yana {counts[col.bucket] - list.length} ta</li>
                )}
                {list.length === 0 && (
                  <li className="px-2 py-6 text-center text-xs text-subtle">
                    {col.bucket === 'overdue' ? 'Kechikkan vazifa yo‘q' : 'Vazifa yo‘q'}
                  </li>
                )}
              </ul>
            </section>
          );
        })}
      </div>
      {adding && <NewTask onClose={() => setAdding(false)} />}
    </div>
  );
}

function NewTask({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'personal' | 'lead'>('personal');
  const [lead, setLead] = useState<TaskLead | null>(null);
  const [due, setDue] = useState(() => quickDue('1h'));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Overlay title="Yangi vazifa" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return setError('Vazifa nomini yozing');
          if (mode === 'lead' && !lead) return setError('Lid yoki Baza kartasini tanlang');
          if (!due) return setError('Sana va vaqtni tanlang');
          start(async () => {
            const r = await createTask({ title, due_at: due, lead_id: mode === 'lead' ? lead?.id : undefined });
            if (!r.ok) return setError(r.error);
            onClose();
            router.refresh();
          });
        }}
      >
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-1 text-xs font-semibold text-subtle">Vazifa turi</legend>
          {(['personal', 'lead'] as const).map((type) => (
            <label
              key={type}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-soft"
            >
              <input
                type="radio"
                name="task-mode"
                checked={mode === type}
                disabled={pending}
                onChange={() => {
                  setMode(type);
                  if (type === 'personal') setLead(null);
                  setError(null);
                }}
              />
              {type === 'personal' ? 'Shaxsiy' : 'Lidga bog‘langan'}
            </label>
          ))}
        </fieldset>
        {mode === 'lead' && (
          <TaskLeadPicker
            selected={lead}
            disabled={pending}
            onChange={(next) => {
              setLead(next);
              setError(null);
            }}
          />
        )}
        <Field label="Nima qilish kerak?" htmlFor="task-title">
          <Input
            id="task-title"
            value={title}
            autoFocus
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <DuePicker
          value={due}
          onChange={(next) => {
            setDue(next);
            setError(null);
          }}
          label="Qachon?"
        />
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" disabled={pending}>
            Qo‘shish
          </Button>
        </div>
      </form>
    </Overlay>
  );
}
