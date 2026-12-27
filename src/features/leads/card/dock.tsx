'use client';
import { CalendarClock, ChevronDown, ChevronUp, CircleAlert, Clock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { ClaimWarning } from '@/features/claims/claim-warning';
import { closeTask, createTask, rescheduleTask, saveCourseResult, startResale } from '@/features/tasks/actions';
import { ANSWERS, NOTE_MAX, savedText, type CourseAnswer, type CourseStep } from '@/features/tasks/course';
import type { ActionResult } from '@/lib/action';
import { duration, when } from '@/lib/format';
import { OPEN_STAGES, STAGE_LABEL } from '@/lib/labels';
import { useNow } from '@/lib/use-now';
import { useCard } from './card-context';
import { useCardShortcut } from './card-keys';
import { Composer } from './composer';
import { CheckIcon, CloseIcon } from './icons';
import { Alert, GO, ICON } from './kit';
import type { MyTemplate } from './quick-notes';
import type { Colleague, TalkDay } from './talk';
import { dueOf, inAnHour, tomorrow, type When } from './when';
import { Seg, WhenField } from './when-field';

export interface TaskView {
  id: string;
  title: string;
  /** ISO instant */
  due: string;
  /** "Dilnoza qo‘ygan", or (ROP, admin) who has to do it */
  meta: string;
  /** B2.4, B2.5: a call planned by the delivery of an order */
  course: CourseStep | null;
}
type Form = { kind: 'close' | 'move'; task: TaskView } | { kind: 'new' };

const PLAIN =
  'kc-bare h-9 min-w-0 flex-[1_1_150px] border-b border-k-field bg-transparent px-0.5 text-[14.5px] text-fg outline-none focus:border-k-accent focus:shadow-[0_1px_0_var(--link)] max-[700px]:h-11 max-[700px]:text-[16px]';
const LINE = 'flex min-h-9 flex-wrap items-center gap-2';
const SAVE = cx(
  GO,
  'inline-flex h-9 flex-none items-center justify-center gap-1.5 rounded-[10px] px-4 text-[14px] whitespace-nowrap max-[700px]:h-11',
);
const LIGHT =
  'inline-flex h-[34px] flex-none items-center justify-center gap-1.5 rounded-lg px-[11px] text-[13.5px] font-medium whitespace-nowrap hover:bg-k-10 max-[700px]:h-11 max-[700px]:flex-1';

const lower = (s: string) => s[0]!.toLowerCase() + s.slice(1);

/**
 * Under the talk (U36): the nearest open task, and the note box. Setting, moving and closing a task happen right here,
 * in two short rows that take their place. Esc goes back. Key: T.
 */
export function Dock({
  days,
  tasks,
  staff,
  templates,
  owner,
}: {
  days: TalkDay[];
  tasks: TaskView[];
  staff: Colleague[];
  templates: MyTemplate[];
  /** the operator of the client */
  owner: { id: string | null; name: string | null };
}) {
  const { lead, setTab, ask } = useCard();
  const [form, setForm] = useState<Form | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Done by a colleague meanwhile, or by a new stage: there is nothing to close or move any more.
  const gone = form && form.kind !== 'new' && !tasks.some((t) => t.id === form.task.id);
  const open = gone ? null : form;
  const lost = lead.stage === 'refused' || lead.stage === 'invalid';

  const done = () => {
    setForm(null);
    // The row the form was opened from is new: the note box is the next thing to do.
    setTimeout(() => box.current?.querySelector('textarea')?.focus({ preventScroll: true }));
  };
  useCardShortcut(['task', 'note'], (a) => {
    setTab('chat');
    setForm(a === 'task' && lead.own ? { kind: 'new' } : null);
  });

  return (
    <div
      ref={box}
      data-dock
      className="relative mx-5 mt-1.5 mb-4 flex-none rounded-[14px] border border-k-field bg-card max-[700px]:mx-2 max-[700px]:mb-2.5"
    >
      {open &&
        (open.kind === 'close' && open.task.course === 'result' ? (
          <AnswerForm key={open.task.id} task={open.task} onDone={done} />
        ) : open.kind === 'close' ? (
          <CloseForm key={open.task.id} task={open.task} last={tasks.length === 1} onDone={done} />
        ) : open.kind === 'move' ? (
          <MoveForm key={open.task.id} task={open.task} onDone={done} />
        ) : (
          <NewForm staff={staff} owner={owner} onDone={done} />
        ))}
      <div hidden={!!open}>
        {lead.own && lost && !tasks.length ? (
          <div className="flex min-h-[46px] items-center gap-2.5 border-b border-line pr-1.5 pl-3.5 text-[14px]">
            <CircleAlert size={17} aria-hidden className="flex-none text-subtle" />
            <b className="min-w-0 flex-1 font-semibold">Mijoz {STAGE_LABEL[lead.stage]}da, vazifalari yopildi</b>
            {lead.allowed.includes('callback') && (
              <button type="button" onClick={() => ask('callback')} className={cx(LIGHT, 'border border-k-field')}>
                Ishga qaytarish
              </button>
            )}
          </div>
        ) : (
          lead.own && <TaskRows tasks={tasks} onForm={setForm} />
        )}
        <Composer days={days} staff={staff} templates={templates} onTask={() => setForm({ kind: 'new' })} />
      </div>
    </div>
  );
}

function TaskRows({ tasks, onForm }: { tasks: TaskView[]; onForm: (f: Form) => void }) {
  const now = useNow();
  const [all, setAll] = useState(false);
  if (!tasks.length) return null;
  const rows = [...tasks].sort((a, b) => a.due.localeCompare(b.due));
  return (
    <section
      aria-label="Vazifalar"
      className="max-h-[38vh] overflow-y-auto rounded-t-[13px] [scrollbar-width:thin] max-[700px]:max-h-none"
    >
      {(all ? rows : rows.slice(0, 1)).map((t, i) => {
        const at = new Date(t.due).getTime();
        const late = at < now;
        return (
          <div
            key={t.id}
            data-task={t.id}
            data-due={late ? 'overdue' : 'later'}
            className={cx(
              'flex min-h-[46px] items-center gap-[9px] border-b border-line pr-1.5 pl-3.5 text-[14px] max-[700px]:flex-wrap max-[700px]:gap-y-1 max-[700px]:p-2 max-[700px]:pl-3',
              late && 'bg-k-late text-k-late-fg',
            )}
          >
            {late ? (
              <CircleAlert size={17} aria-hidden className="flex-none" />
            ) : (
              <Clock size={17} aria-hidden className="flex-none text-k-accent" />
            )}
            <b
              title={t.title}
              className="min-w-0 truncate font-semibold max-[700px]:flex-1 max-[700px]:whitespace-normal"
            >
              {t.title}
            </b>
            <span className={cx('flex-none whitespace-nowrap', late ? 'font-medium' : 'text-subtle')}>
              {late ? `${duration(Math.max(1, (now - at) / 60_000))} kechikdi` : when(t.due, new Date(now))}
            </span>
            {t.meta && (
              <span className={cx('min-w-0 truncate text-[13px] max-[1000px]:hidden', !late && 'text-subtle')}>
                {t.meta}
              </span>
            )}
            {i === 0 && rows.length > 1 && (
              <button
                type="button"
                aria-expanded={all}
                onClick={() => setAll((v) => !v)}
                className="inline-flex h-8 flex-none items-center gap-[3px] rounded-[7px] px-1.5 text-[13.5px] font-medium whitespace-nowrap text-k-accent hover:bg-k-10 max-[700px]:h-11"
              >
                {all ? 'yig‘ish' : `yana ${rows.length - 1} ta`}
                {all ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
              </button>
            )}
            <span className="ml-auto flex flex-none items-center gap-1 max-[700px]:w-full">
              <button
                type="button"
                aria-label="Vazifani ko‘chirish"
                title="Ko‘chirish"
                onClick={() => onForm({ kind: 'move', task: t })}
                className={LIGHT}
              >
                <CalendarClock size={17} aria-hidden className="min-[1001px]:hidden max-[700px]:hidden" />
                <span className="max-[1000px]:hidden max-[700px]:inline">Ko‘chirish</span>
              </button>
              <button
                type="button"
                aria-label="Vazifani yopish"
                title="Yopish"
                onClick={() => onForm({ kind: 'close', task: t })}
                className={cx(
                  'inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[9px] px-3 text-[13.5px] font-semibold whitespace-nowrap max-[700px]:h-11 max-[700px]:flex-1',
                  i === 0 ? 'bg-call text-call-fg' : 'border border-k-field bg-card text-fg',
                )}
              >
                <CheckIcon size={15} />
                Yopish
              </button>
            </span>
          </div>
        );
      })}
    </section>
  );
}

function Frame({
  name,
  error,
  onSave,
  onClose,
  children,
}: {
  name: string;
  error: string | null;
  onSave: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <form
      aria-label={name}
      noValidate
      className="grid grid-cols-[minmax(0,1fr)] gap-2.5 py-3 pr-3 pl-4 text-[14px] max-[700px]:px-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) onClose();
      }}
    >
      {children}
      {error && <Alert>{error}</Alert>}
    </form>
  );
}

const Cancel = ({ onClose }: { onClose: () => void }) => (
  <button
    type="button"
    aria-label="Bekor qilish"
    title="Bekor qilish (Esc)"
    onClick={onClose}
    className={cx(ICON, 'ml-auto')}
  >
    <CloseIcon size={17} />
  </button>
);

/** The chosen time, the error under it, and saving: the same for the three forms. */
function useWhen(start: (now: Date) => When, onDone: () => void) {
  const { act, say } = useCard();
  const [at, setAt] = useState(() => start(new Date()));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (w: When) => (setAt(w), setError(null));
  const save = async (run: (due?: string) => Promise<ActionResult<unknown>>, told: (due?: string) => string) => {
    if (saving) return;
    const { due, error: wrong } = dueOf(at, new Date());
    if (wrong) return setError(wrong);
    setSaving(true);
    const r = await act(() => run(due));
    setSaving(false);
    if (!r.ok) return setError(r.error);
    onDone();
    say(told(due));
  };
  return { at, set, error, setError, saving, save };
}

function NewForm({
  staff,
  owner,
  onDone,
}: {
  staff: Colleague[];
  owner: { id: string | null; name: string | null };
  onDone: () => void;
}) {
  const { lead } = useCard();
  const { at, set, error, setError, saving, save } = useWhen(tomorrow, onDone);
  const [title, setTitle] = useState('Qayta qo‘ng‘iroq');
  const [who, setWho] = useState(lead.role !== 'operator' && owner.id ? owner.id : lead.me);
  const people = [
    { id: lead.me, name: 'O‘zim' },
    ...(owner.id && owner.id !== lead.me ? [{ id: owner.id, name: owner.name ?? 'Operator' }] : []),
    // An operator may hand something over to the ROP of the room.
    ...(lead.role === 'operator'
      ? staff.filter((s) => s.sub === 'ROP' && s.mine).map((s) => ({ id: s.id, name: `${s.name}, ROP` }))
      : []),
  ];
  return (
    <Frame
      name="Yangi vazifa"
      error={error}
      onClose={onDone}
      onSave={() =>
        title.trim()
          ? void save(
              (due) => createTask({ title: title.trim(), due_at: due!, lead_id: lead.id, assignee_id: who }),
              () => 'Vazifa qo‘yildi',
            )
          : setError('Nima qilishni yozing')
      }
    >
      <div className="flex min-h-9 items-center gap-2">
        <input
          autoFocus
          aria-label="Vazifa"
          placeholder="Nima qilish kerak?"
          maxLength={200}
          value={title}
          onFocus={(e) => e.target.select()}
          onChange={(e) => (setTitle(e.target.value), setError(null))}
          className={PLAIN}
        />
        {people.length > 1 && (
          <select
            aria-label="Kim bajaradi"
            value={who}
            onChange={(e) => setWho(e.target.value)}
            className="h-9 max-w-[150px] min-w-0 rounded-lg bg-card px-1.5 text-[13.5px] font-medium text-fg max-[700px]:h-11 max-[700px]:max-w-[108px]"
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <Cancel onClose={onDone} />
      </div>
      <ClaimWarning text={title} />
      <div className={LINE}>
        <WhenField value={at} onChange={set} />
        <button type="submit" disabled={saving} className={cx(SAVE, 'ml-auto max-[700px]:w-full')}>
          Qo‘yish
        </button>
      </div>
    </Frame>
  );
}

function MoveForm({ task, onDone }: { task: TaskView; onDone: () => void }) {
  const { at, set, error, saving, save } = useWhen(tomorrow, onDone);
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => first.current?.querySelector('button')?.focus({ preventScroll: true }), []);
  return (
    <Frame
      name={`Vazifani ko‘chirish: ${task.title}`}
      error={error}
      onClose={onDone}
      onSave={() =>
        void save(
          (due) => rescheduleTask(task.id, due!),
          (due) => `Ko‘chirildi: ${when(due)}`,
        )
      }
    >
      <div className="flex min-h-9 items-center gap-2">
        <b className="min-w-0 truncate font-semibold">{task.title}</b>
        <span className="flex-none text-subtle max-[700px]:hidden">qachonga ko‘chiramiz?</span>
        <Cancel onClose={onDone} />
      </div>
      <div ref={first} className={LINE}>
        <WhenField value={at} onChange={set} />
        <button type="submit" disabled={saving} className={cx(SAVE, 'ml-auto max-[700px]:w-full')}>
          Ko‘chirish
        </button>
      </div>
    </Frame>
  );
}

/** B2.4: "Natija qo‘ng‘irog‘i" ends with what the customer said. */
function AnswerForm({ task, onDone }: { task: TaskView; onDone: () => void }) {
  const { act, say } = useCard();
  const [answer, setAnswer] = useState<CourseAnswer | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const silent = answer === 'no_answer';
  const save = async () => {
    if (saving) return;
    if (!answer) return setError('Mijoz nima deganini tanlang');
    if (answer === 'complaint' && !note.trim()) return setError('Shikoyatni qisqa yozing');
    setSaving(true);
    const words = silent ? '' : note.trim();
    const r = await act(() => saveCourseResult(task.id, { result: answer, ...(words ? { note: words } : {}) }));
    setSaving(false);
    if (!r.ok) return setError(r.error);
    onDone();
    say(savedText(answer, r.data));
  };
  return (
    <Frame name={`Vazifani yopish: ${task.title}`} error={error} onClose={onDone} onSave={() => void save()}>
      <div className="flex min-h-9 items-center gap-2">
        <b className="min-w-0 truncate font-semibold">Mijoz nima dedi?</b>
        <Cancel onClose={onDone} />
      </div>
      <Seg
        className="max-w-full flex-wrap justify-self-start"
        list={ANSWERS.map((a) => ({
          key: a.key,
          label: a.label,
          on: answer === a.key,
          go: () => (setAnswer(a.key), setError(null)),
        }))}
      />
      <div className="flex min-h-9 items-center gap-2">
        {!silent && (
          <input
            autoFocus
            aria-label="Mijoz so‘zi"
            placeholder={answer === 'complaint' ? 'Nimadan shikoyat qildi?' : 'Mijoz so‘zi, shart emas'}
            maxLength={NOTE_MAX}
            value={note}
            onChange={(e) => (setNote(e.target.value), setError(null))}
            className={PLAIN}
          />
        )}
        <button type="submit" disabled={saving} className={cx(SAVE, 'ml-auto')}>
          <CheckIcon size={16} />
          Saqlash
        </button>
      </div>
    </Frame>
  );
}

/** B2.5: the new sale opens on its own card of the Baza. */
function ResaleLine({ task, onError }: { task: TaskView; onError: (e: string) => void }) {
  const { act } = useCard();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <div className={LINE}>
      <span className="text-subtle">Mijoz yana olmoqchimi?</span>
      <button
        type="button"
        disabled={busy}
        className={cx(LIGHT, 'border border-k-field')}
        onClick={async () => {
          setBusy(true);
          const r = await act(() => startResale(task.id));
          if (r.ok) return router.push(`/lid/${r.data!.id}`);
          setBusy(false);
          onError(r.error);
        }}
      >
        Qayta sotuvni boshlash
      </button>
    </div>
  );
}

/** Closing: how it went, the next call, a few words. The stage stays: it is changed in the top row. */
function CloseForm({
  task,
  last,
  onDone,
}: {
  task: TaskView;
  /** the only open task: an open lead then needs its next call */
  last: boolean;
  onDone: () => void;
}) {
  const { lead } = useCard();
  const working = OPEN_STAGES.includes(lead.stage);
  const usual = (now: Date): When => ({ ...tomorrow(now), none: !working || !last });
  const { at, set, error, setError, saving, save } = useWhen(usual, onDone);
  const [result, setResult] = useState<'talked' | 'no_answer'>('talked');
  const [note, setNote] = useState('');
  const pick = (r: typeof result) => {
    setResult(r);
    if (working) set(r === 'no_answer' ? inAnHour(new Date()) : usual(new Date()));
  };
  return (
    <Frame
      name={`Vazifani yopish: ${task.title}`}
      error={error}
      onClose={onDone}
      onSave={() =>
        void save(
          (due) =>
            closeTask(task.id, {
              result,
              ...(note.trim() ? { note: note.trim() } : {}),
              ...(due ? { next_due_at: due } : {}),
            }),
          (due) => (due ? `Vazifa yopildi. Keyingisi: ${lower(when(due))}` : 'Vazifa yopildi'),
        )
      }
    >
      <div className="flex min-h-9 items-center gap-2 max-[700px]:flex-wrap">
        <b className="min-w-0 truncate font-semibold max-[700px]:flex-1">{task.title}</b>
        <Seg
          className="flex-none max-[700px]:order-3"
          list={[
            { key: 'talked', label: 'Gaplashdim', on: result === 'talked', go: () => pick('talked') },
            { key: 'no_answer', label: 'Ko‘tarmadi', on: result === 'no_answer', go: () => pick('no_answer') },
          ]}
        />
        <Cancel onClose={onDone} />
      </div>
      {task.course === 'resale' && <ResaleLine task={task} onError={setError} />}
      {working && (
        <div className={LINE}>
          <span className="text-subtle max-[1000px]:w-full">Keyingi qo‘ng‘iroq</span>
          <WhenField value={at} onChange={set} none={!last} />
        </div>
      )}
      <div className="flex min-h-9 items-center gap-2">
        <input
          autoFocus
          aria-label="Vazifa izohi"
          placeholder="Qisqa izoh, shart emas"
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={PLAIN}
        />
        <button type="submit" disabled={saving} className={SAVE}>
          <CheckIcon size={16} />
          Yopish
        </button>
      </div>
      <ClaimWarning text={note} />
    </Frame>
  );
}
