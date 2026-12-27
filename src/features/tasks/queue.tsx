'use client';
import { CalendarClock, Check, ChevronRight, Clock, Phone, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Toast } from '@/components/toast';
import { Avatar, Button, buttonClass, cx, EmptyState, PageHeader, panelClass } from '@/components/ui';
import { changeStage } from '@/features/leads/actions';
import { CopyPhone } from '@/features/leads/copy-phone';
import { StageBadge } from '@/features/leads/stage-badge';
import { allowedActions, type Action } from '@/features/leads/stage-rules';
import type { ActionResult } from '@/lib/action';
import { duration, minutesSince, when } from '@/lib/format';
import { OPEN_STAGES, STAGE_HINT, STAGE_LABEL, stageStyle, TASK_LABEL } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';
import { useNow } from '@/lib/use-now';
import { completeTask } from './actions';
import { taskLeadHref } from './links';
import { NewTask } from './new-task';
import { nextInQueue } from './next';
import type { Bucket, TaskCounts, TaskRow } from './queries';
import { RescheduleDialog } from './reschedule-dialog';
import { ResultDialog } from './result-dialog';

export interface TaskCard extends Omit<TaskRow, 'due_at'> {
  due_at: string;
  /** MicroSIP / tel: link for the call button */
  dial: string | null;
}

const GROUPS: { bucket: Bucket; label: string }[] = [
  { bucket: 'overdue', label: 'Kechikkan' },
  { bucket: 'today', label: 'Bugun' },
  { bucket: 'later', label: 'Keyingi kunlar' },
];
const NETWORK = { ok: false as const, code: 'NETWORK', error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.' };
/** The same button now belongs to the next client: a double press must not close that one too. */
const DOUBLE_PRESS_MS = 700;
const clock = () => Date.now();

const nameOf = (t: TaskCard) => t.full_name ?? t.title ?? TASK_LABEL[t.kind];
/** A call of an open lead ends with its result; other tasks end with "Bajarildi". */
const needsResult = (t: TaskCard) => !!t.phone && !!t.stage && t.kind !== 'other' && OPEN_STAGES.includes(t.stage);
/** One line under the name in the queue. */
const about = (t: TaskCard) =>
  !t.lead_id
    ? 'Shaxsiy vazifa'
    : t.kind === 'other'
      ? (t.title ?? TASK_LABEL.other)
      : t.stage
        ? STAGE_LABEL[t.stage]
        : TASK_LABEL[t.kind];
const callsText = (t: TaskCard) =>
  t.calls
    ? `${t.calls} marta, ${!t.answered ? 'ko‘tarmadi' : t.answered === t.calls ? 'ko‘tardi' : `${t.answered} tasini ko‘tardi`}`
    : t.attempts
      ? `${t.attempts} marta ko‘tarmadi`
      : 'Hali yo‘q';

/** "Vazifalar" (U42): the queue on the left, one client on the right; after a result the next one comes by itself. */
export function TaskQueue({
  tasks,
  counts,
  products,
  tabs,
}: {
  /** by due time */
  tasks: TaskCard[];
  counts: TaskCounts;
  products: ProductOption[];
  /** "Hammasi | Qo‘ng‘iroq | Boshqa" */
  tabs: ReactNode;
}) {
  const router = useRouter();
  const now = useNow();
  const [picked, setPicked] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<TaskCard | null>(null);
  const [result, setResult] = useState<{ task: TaskCard; stage: Action } | null>(null);
  const switchedAt = useRef(0);
  const pane = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const current = tasks.find((t) => t.id === picked) ?? tasks[0] ?? null;
  const next = current && nextInQueue(tasks, current.id);
  const currentId = current?.id;

  useEffect(() => {
    // On a phone the queue is under the client and scrolls with the page.
    if (window.matchMedia('(min-width: 1024px)').matches)
      list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [currentId]);

  /** The next client comes by itself after a result. */
  const moveOn = (t: TaskCard | null) => {
    switchedAt.current = clock();
    setPicked(t?.id ?? null);
  };
  /** Picked by hand: the buttons below are meant for this client. */
  const choose = (t: TaskCard) => {
    switchedAt.current = 0;
    setPicked(t.id);
    if (!window.matchMedia('(min-width: 1024px)').matches) pane.current?.scrollIntoView({ block: 'start' });
  };
  const tooSoon = () => clock() - switchedAt.current < DOUBLE_PRESS_MS;

  function done(t: TaskCard) {
    if (tooSoon()) return;
    setError(null);
    setNotice(null);
    start(async () => {
      const r = await completeTask(t.id).catch(() => NETWORK);
      if (r.ok) {
        setNotice(`Bajarildi: ${nameOf(t)}`);
        moveOn(nextInQueue(tasks, t.id));
      } else setError(r.error);
      router.refresh();
    });
  }

  /** Saves the call result: the database closes the call and plans the next one, the queue moves on. */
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
    moveOn(nextInQueue(tasks, t.id, true));
    router.refresh();
    return { ok: true };
  }
  const save = (t: TaskCard, stage: Action, payload?: Record<string, unknown>) =>
    start(async () => {
      await saveResult(t, stage, payload);
    });
  function pick(t: TaskCard, stage: Action) {
    if (tooSoon()) return;
    setError(null);
    // "Ko‘tarmadi" needs nothing else and is saved at once.
    if (stage === 'no_answer') save(t, stage);
    else setResult({ task: t, stage });
  }

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Vazifalar"
        subtitle="Bittasini tugating, keyingisi o‘zi chiqadi"
        actions={
          <>
            <DayProgress done={counts.done} plan={counts.plan} />
            <Button variant="outline" onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden /> Vazifa qo‘shish
            </Button>
          </>
        }
      />
      <div className="grid gap-3 lg:h-[calc(100dvh-176px)] lg:min-h-[500px] lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[372px_minmax(0,1fr)]">
        <div className={cx(panelClass, 'flex min-h-0 min-w-0 flex-col gap-2 p-3 max-lg:order-2')}>
          {tabs}
          <div ref={list} className="flex min-h-0 flex-col gap-1 lg:overflow-y-auto">
            {GROUPS.map(({ bucket, label }) => {
              const rows = tasks.filter((t) => t.bucket === bucket);
              const count = counts.bucket[bucket];
              if (!count) return null;
              return (
                <section key={bucket} aria-label={label}>
                  <h2 className={cx('px-3 pt-2 pb-1 text-[13px] font-semibold', bucket === 'overdue' && 'text-danger')}>
                    {label} · <span className="tabular-nums">{count}</span>
                  </h2>
                  <ul>
                    {rows.map((t) => (
                      <li key={t.id}>
                        <QueueRow task={t} now={now} active={t.id === currentId} onChoose={() => choose(t)} />
                      </li>
                    ))}
                    {count > rows.length && (
                      <li className="px-3 py-2 text-xs text-subtle">yana {count - rows.length} ta</li>
                    )}
                  </ul>
                </section>
              );
            })}
            {tasks.length === 0 && <p className="px-3 py-8 text-center text-sm text-subtle">Navbat bo‘sh</p>}
          </div>
        </div>
        <section
          ref={pane}
          aria-label="Hozirgi vazifa"
          aria-busy={pending}
          className={cx(panelClass, 'flex min-w-0 scroll-mt-20 flex-col p-4 sm:p-6 lg:overflow-y-auto')}
        >
          {current ? (
            <Current
              task={current}
              next={next}
              now={now}
              pending={pending}
              onPick={(stage) => pick(current, stage)}
              onDone={() => done(current)}
              onMove={() => setMoving(current)}
              onNext={() => next && choose(next)}
            />
          ) : (
            <div className="my-auto">
              <EmptyState title="Hamma vazifa bajarilgan">Yangi vazifa kelsa, shu yerda chiqadi</EmptyState>
            </div>
          )}
        </section>
      </div>
      {adding && <NewTask onClose={() => setAdding(false)} />}
      {moving && (
        <RescheduleDialog
          id={moving.id}
          label={[nameOf(moving), about(moving)].join(' · ')}
          onSaved={() => {
            moveOn(nextInQueue(tasks, moving.id));
            setMoving(null);
          }}
          onClose={() => setMoving(null)}
        />
      )}
      {result && (
        <ResultDialog
          lead={{
            id: result.task.lead_id!,
            full_name: result.task.full_name!,
            phone: result.task.phone!,
            stage: result.task.stage!,
          }}
          stage={result.stage}
          products={products}
          pending={pending}
          error={error}
          onSave={(payload) => save(result.task, result.stage, payload)}
          onOrder={(order) => saveResult(result.task, 'confirmed', { order })}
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

/** "Bugun qilindi 14 / 26" */
function DayProgress({ done, plan }: { done: number; plan: number }) {
  return (
    <div className="flex items-center gap-2.5 text-sm text-subtle">
      <span data-day-progress className="whitespace-nowrap">
        Bugun qilindi{' '}
        <b className="font-semibold text-fg tabular-nums">
          {done} / {plan}
        </b>
      </span>
      <span aria-hidden className="block h-2 w-28 overflow-hidden rounded-full bg-line max-sm:hidden">
        <span
          className="block h-full rounded-full bg-action"
          style={{ width: `${plan ? Math.round((100 * done) / plan) : 0}%` }}
        />
      </span>
    </div>
  );
}

function QueueRow({
  task: t,
  now,
  active,
  onChoose,
}: {
  task: TaskCard;
  now: number;
  active: boolean;
  onChoose: () => void;
}) {
  const late = new Date(t.due_at).getTime() < now;
  return (
    <button
      type="button"
      data-queue-row
      aria-current={active ? 'true' : undefined}
      onClick={onChoose}
      className={cx(
        'flex min-h-14 w-full items-center gap-3 rounded-[14px] px-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
        active ? 'bg-primary-soft' : 'hover:bg-muted',
      )}
    >
      <Avatar name={nameOf(t)} size={34} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{nameOf(t)}</span>
        <span className={cx('block truncate text-[13px]', active ? 'text-primary-strong' : 'text-subtle')}>
          {about(t)}
        </span>
      </span>
      <span
        className={cx(
          'shrink-0 text-[13px] font-semibold whitespace-nowrap tabular-nums',
          late ? 'text-danger' : active ? 'text-primary-strong' : 'text-subtle',
        )}
      >
        {when(t.due_at, new Date(now))}
      </span>
    </button>
  );
}

/** The client to call now: who, the number, what is known, how it ended. */
function Current({
  task: t,
  next,
  now,
  pending,
  onPick,
  onDone,
  onMove,
  onNext,
}: {
  task: TaskCard;
  next: TaskCard | null;
  now: number;
  pending: boolean;
  onPick: (stage: Action) => void;
  onDone: () => void;
  onMove: () => void;
  onNext: () => void;
}) {
  const name = nameOf(t);
  const late = minutesSince(t.due_at, new Date(now));
  const actions = needsResult(t) ? allowedActions(t.stage!, false) : null;
  return (
    <div className="flex flex-1 flex-col gap-4 sm:gap-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Avatar name={name} size={56} />
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="text-[22px] leading-tight font-bold break-words">{name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            {t.stage && <StageBadge stage={t.stage} />}
            <span
              className={cx(
                'inline-flex items-center gap-1.5 text-[13px] font-semibold',
                late > 0 ? 'text-danger' : 'text-subtle',
              )}
            >
              <Clock className="size-3.5 shrink-0" aria-hidden />
              {when(t.due_at, new Date(now))}
              {late >= 1 && ` · ${duration(late)} kechikdi`}
            </span>
          </div>
        </div>
        {t.lead_id && (
          <Link href={taskLeadHref(t.lead_id, t.due_at)} className={buttonClass('outline')}>
            Kartani ochish <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>

      {t.phone && t.dial && (
        <div className="flex gap-2.5">
          <a
            href={t.dial}
            aria-label={`${name}ga qo‘ng‘iroq qilish: ${formatPhone(t.phone)}`}
            className={cx(
              buttonClass('action', 'lg'),
              'min-h-15 min-w-0 flex-1 rounded-[18px] text-lg tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-xl',
            )}
          >
            <Phone className="size-5 shrink-0" aria-hidden />
            <span data-phone>{formatPhone(t.phone)}</span>
          </a>
          <CopyPhone
            key={t.id}
            lead={t.lead_id!}
            phone={t.phone}
            name={name}
            className="flex size-15 shrink-0 items-center justify-center rounded-[18px] bg-muted text-fg hover:bg-primary-soft hover:text-primary-strong focus-visible:outline-2 focus-visible:outline-primary"
          />
        </div>
      )}

      {t.lead_id && t.kind === 'other' && (
        <div className="rounded-2xl bg-primary-soft px-4 py-3 text-primary-strong">
          <div className="text-[13px]">Nima qilish kerak</div>
          <div className="font-semibold break-words">{t.title ?? TASK_LABEL.other}</div>
        </div>
      )}

      {t.lead_id && (
        <dl className="grid gap-x-4 gap-y-2 rounded-2xl bg-muted px-4 py-3.5 text-sm sm:grid-cols-3">
          <Fact label="Mahsulot">{t.product_name ?? 'Tanlanmagan'}</Fact>
          <Fact label="Oxirgi izoh">{t.last_note ?? 'Izoh yo‘q'}</Fact>
          <Fact label="Qo‘ng‘iroqlar">{callsText(t)}</Fact>
        </dl>
      )}

      {actions ? (
        <div role="group" aria-labelledby="qongiroq-natijasi">
          <h3 id="qongiroq-natijasi" className="mb-2.5 text-[15px] font-semibold">
            Qo‘ng‘iroq qanday tugadi?
          </h3>
          <div className="grid grid-cols-2 gap-2.5 sm:max-lg:grid-cols-3 xl:grid-cols-3">
            {actions.map((a) => {
              const s = stageStyle(a);
              // Rare and closes the client: whole width and quiet, under the six usual answers.
              const rare = a === 'invalid';
              return (
                <button
                  key={a}
                  type="button"
                  disabled={pending}
                  title={STAGE_HINT[a]}
                  onClick={() => onPick(a)}
                  className={cx(
                    'flex items-center justify-center gap-2 rounded-[14px] px-2 font-semibold hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:opacity-50',
                    rare ? 'col-span-full min-h-10 text-sm text-subtle hover:bg-muted' : 'min-h-[52px] text-[15px]',
                  )}
                  style={rare ? undefined : { background: s.bg, color: s.fg }}
                >
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: s.dot }} />
                  {STAGE_LABEL[a]}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <Button size="lg" className="min-h-[52px] self-start rounded-[14px] px-8" disabled={pending} onClick={onDone}>
          <Check className="size-5" aria-hidden /> Bajarildi
        </Button>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm text-subtle">
        <span className="min-w-0 break-words">
          {next ? (
            <>
              Keyingi: <b className="font-semibold text-fg">{nameOf(next)}</b>, {when(next.due_at, new Date(now))}
            </>
          ) : (
            'Navbatda boshqa vazifa yo‘q'
          )}
        </span>
        <span className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={pending} onClick={onMove}>
            <CalendarClock className="size-4" aria-hidden /> Vaqtini surish
          </Button>
          <Button disabled={pending || !next} onClick={onNext}>
            Keyingisi <ChevronRight className="size-4" aria-hidden />
          </Button>
        </span>
      </div>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 max-sm:flex max-sm:gap-3">
      <dt className="shrink-0 text-[13px] text-subtle max-sm:w-24 max-sm:leading-5">{label}</dt>
      <dd className="min-w-0 sm:mt-0.5 line-clamp-3 font-semibold break-words">{children}</dd>
    </div>
  );
}
