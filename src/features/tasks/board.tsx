'use client';
import { Check, Clock, ListChecks, Pencil, Phone, PhoneMissed, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { Toast } from '@/components/toast';
import { Button, buttonClass, cx, Field, Input, PageHeader } from '@/components/ui';
import { changeStage } from '@/features/leads/actions';
import { CopyPhone } from '@/features/leads/copy-phone';
import { DuePicker, quickDue } from '@/features/leads/due-picker';
import { StageBadge } from '@/features/leads/stage-badge';
import type { Action } from '@/features/leads/stage-rules';
import type { ActionResult } from '@/lib/action';
import { fromLocal, localDateISO, time, when } from '@/lib/format';
import { OPEN_STAGES, STAGE_LABEL, TASK_LABEL } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';
import { useNow } from '@/lib/use-now';
import { completeTask, createTask, rescheduleTask } from './actions';
import { taskLeadHref } from './links';
import type { Bucket, TaskRow } from './queries';
import { RescheduleDialog } from './reschedule-dialog';
import { ResultDialog } from './result-dialog';

export interface TaskCard extends Omit<TaskRow, 'due_at'> {
  due_at: string;
  /** MicroSIP / tel: link for the call button */
  dial: string | null;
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

const NETWORK = { ok: false as const, code: 'NETWORK', error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.' };
const taskLabel = (t: TaskCard) => (t.kind === 'other' ? (t.title ?? TASK_LABEL.other) : TASK_LABEL[t.kind]);
/** A call of an open lead ends with its result; other tasks end with "Bajarildi". */
const needsResult = (t: TaskCard) => !!t.phone && !!t.stage && t.kind !== 'other' && OPEN_STAGES.includes(t.stage);

export function TaskBoard({
  tasks,
  counts,
  products,
  tabs,
}: {
  tasks: TaskCard[];
  /** "Hammasi | Qo‘ng‘iroqlar" */
  tabs: ReactNode;
  counts: Record<Bucket, number>;
  products: ProductOption[];
}) {
  const router = useRouter();
  const now = useNow();
  const [drag, setDrag] = useState<TaskCard | null>(null);
  const [over, setOver] = useState<Bucket | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<TaskCard | null>(null);
  const [result, setResult] = useState<TaskCard | null>(null);

  function drop(bucket: Bucket) {
    const t = drag;
    setDrag(null);
    setOver(null);
    if (!t || t.bucket === bucket) return;
    const due = dueForDrop(bucket, t.due_at);
    if (!due) return setError('Vazifani “Muddati o‘tgan” ustuniga qo‘yib bo‘lmaydi');
    setError(null);
    start(async () => {
      const r = await rescheduleTask(t.id, due).catch(() => NETWORK);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  }

  function done(t: TaskCard) {
    setError(null);
    start(async () => {
      const r = await completeTask(t.id).catch(() => NETWORK);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  }

  /** Saves the call result. The call leaves its column: the database closes it and plans the next one. */
  async function saveResult(t: TaskCard, stage: Action, payload: Record<string, unknown> = {}): Promise<ActionResult> {
    setError(null);
    setNotice(null);
    const r = await changeStage({ ...payload, lead: t.lead_id!, stage, expected_version: t.stage_version! }).catch(
      () => NETWORK,
    );
    if (!r.ok) {
      setError(`${t.full_name}: ${r.error}`);
      if (r.code === 'STALE_STAGE') {
        setResult(null);
        router.refresh();
      }
      return r;
    }
    setResult(null);
    setNotice(
      r.data?.suggest_close
        ? `${t.full_name} — 5 marta ko‘tarmadi. Kartada “Spam” deb yopish mumkin.`
        : `Saqlandi: ${t.full_name} → ${STAGE_LABEL[stage]}`,
    );
    router.refresh();
    return { ok: true };
  }
  const save = (t: TaskCard, stage: Action, payload?: Record<string, unknown>) =>
    start(async () => {
      await saveResult(t, stage, payload);
    });

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Vazifalar"
        subtitle={
          <>
            Muddati o‘tgan: <b className={counts.overdue ? 'text-danger' : ''}>{counts.overdue}</b> · Bugun:{' '}
            <b>{counts.today}</b> · Keyingi: <b>{counts.later}</b>
          </>
        }
        actions={
          <>
            {tabs}
            <Button variant="outline" onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden /> <span className="max-sm:sr-only">Vazifa qo‘shish</span>
            </Button>
          </>
        }
      />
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
                'flex min-w-0 flex-col rounded-2xl border border-panel-line bg-lane',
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
                <span className="text-xs font-semibold text-subtle tabular-nums">{counts[col.bucket]}</span>
              </header>
              <ul className="flex max-h-[calc(100dvh-196px)] max-md:max-h-none min-h-32 flex-col gap-2 overflow-y-auto px-2 pb-2">
                {list.map((t) => (
                  <li
                    id={`vazifa-${t.id}`}
                    key={t.id}
                    className="scroll-mt-4 rounded-xl target:ring-2 target:ring-primary"
                  >
                    <TaskItem
                      task={t}
                      now={now}
                      pending={pending}
                      onDrag={setDrag}
                      onDragEnd={() => {
                        setDrag(null);
                        setOver(null);
                      }}
                      onMove={() => setMoving(t)}
                      onDone={() => done(t)}
                      onNoAnswer={() => save(t, 'no_answer')}
                      onResult={() => {
                        setError(null);
                        setResult(t);
                      }}
                    />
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
      {moving && (
        <RescheduleDialog
          id={moving.id}
          label={[taskLabel(moving), moving.full_name].filter(Boolean).join(' · ')}
          onClose={() => setMoving(null)}
        />
      )}
      {result && (
        <ResultDialog
          lead={{ id: result.lead_id!, full_name: result.full_name!, phone: result.phone!, stage: result.stage! }}
          products={products}
          pending={pending}
          error={error}
          cardHref={taskLeadHref(result.lead_id!, result.due_at)}
          onPick={(stage, payload) => save(result, stage, payload)}
          onOrder={(order) => saveResult(result, 'confirmed', { order })}
          onClose={() => {
            setError(null);
            setResult(null);
          }}
        />
      )}
      {error && !result && (
        <Toast key={error} tone="danger" onClose={() => setError(null)}>
          {error}
        </Toast>
      )}
      {notice && (
        <Toast key={notice} onClose={() => setNotice(null)}>
          {notice}
        </Toast>
      )}
    </div>
  );
}

const ICON =
  'flex size-9 shrink-0 items-center justify-center rounded-full text-subtle hover:bg-primary-soft hover:text-primary-strong focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 [@media(hover:none)]:size-10';

/** One task: who, which number, when — and the whole call from the same card (U27). */
function TaskItem({
  task: t,
  now,
  pending,
  onDrag,
  onDragEnd,
  onMove,
  onDone,
  onNoAnswer,
  onResult,
}: {
  task: TaskCard;
  now: number;
  pending: boolean;
  onDrag: (t: TaskCard) => void;
  onDragEnd: () => void;
  onMove: () => void;
  onDone: () => void;
  onNoAnswer: () => void;
  onResult: () => void;
}) {
  const call = needsResult(t);
  const name = t.full_name ?? t.title ?? '';
  return (
    <article
      draggable
      onDragStart={() => onDrag(t)}
      onDragEnd={onDragEnd}
      className="flex cursor-grab flex-col gap-1 rounded-xl border border-panel-line bg-card p-3 pb-2 active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-xs leading-5 font-semibold break-words text-primary-strong">{taskLabel(t)}</span>
        {t.stage && (
          <span className="shrink-0 whitespace-nowrap">
            <StageBadge stage={t.stage} />
          </span>
        )}
      </div>
      {t.lead_id && t.full_name && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <Link
            href={taskLeadHref(t.lead_id, t.due_at)}
            draggable={false}
            title="Kartani ochish"
            className="min-w-0 font-semibold break-words hover:text-primary"
          >
            {t.full_name}
          </Link>
          {t.phone && (
            <span data-phone className="text-sm whitespace-nowrap tabular-nums select-all">
              {formatPhone(t.phone)}
            </span>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-subtle">
        <button
          type="button"
          disabled={pending}
          aria-label={`Vaqtini o‘zgartirish: ${name}`}
          title="Vaqtini o‘zgartirish: bosing yoki kartochkani boshqa ustunga suring"
          onClick={onMove}
          className={cx(
            '-ml-1.5 inline-flex min-h-7 items-center gap-1 rounded-md px-1.5 font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 [@media(hover:none)]:min-h-10',
            new Date(t.due_at).getTime() < now && 'text-danger',
          )}
        >
          <Clock className="size-3.5" aria-hidden /> {when(t.due_at, new Date(now))}
          <Pencil className="size-3 opacity-60" aria-hidden />
        </button>
        {t.product_name && <span className="min-w-0 break-words">{t.product_name}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {t.phone && t.dial && (
          <>
            <a
              href={t.dial}
              draggable={false}
              aria-label={`${name}ga qo‘ng‘iroq qilish`}
              className={buttonClass('soft', 'sm', '-ml-1 px-2.5')}
            >
              <Phone className="size-4" aria-hidden /> Qo‘ng‘iroq
            </a>
            <CopyPhone lead={t.lead_id!} phone={t.phone} name={name} className={ICON} />
          </>
        )}
        {call && (
          <button
            type="button"
            className={ICON}
            disabled={pending}
            aria-label={`${name}: Ko‘tarmadi`}
            title="Ko‘tarmadi"
            onClick={onNoAnswer}
          >
            <PhoneMissed className="size-4" aria-hidden />
          </button>
        )}
        <Button
          size="sm"
          variant="outline"
          className="ml-auto px-2.5"
          disabled={pending}
          aria-label={`${call ? 'Natija' : 'Bajarildi'}: ${name}`}
          onClick={call ? onResult : onDone}
        >
          {call ? (
            <ListChecks className="size-4 text-primary" aria-hidden />
          ) : (
            <Check className="size-4 text-success" aria-hidden />
          )}
          {call ? 'Natija' : 'Bajarildi'}
        </Button>
      </div>
    </article>
  );
}

function NewTask({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState('');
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
          if (!due) return setError('Sana va vaqtni tanlang');
          start(async () => {
            const r = await createTask({ title, due_at: due });
            if (!r.ok) return setError(r.error);
            onClose();
            router.refresh();
          });
        }}
      >
        <Field label="Nima qilish kerak?" htmlFor="task-title" error={error}>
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
        <DuePicker value={due} onChange={setDue} label="Qachon?" />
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
