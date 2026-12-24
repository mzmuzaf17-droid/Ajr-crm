'use client';
import { useEffect, useRef, useState } from 'react';
import { cx } from '@/components/ui';
import { ClaimWarning } from '@/features/claims/claim-warning';
import { closeTask, rescheduleTask } from '@/features/tasks/actions';
import { when } from '@/lib/format';
import { OPEN_STAGES, STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';
import { useNow } from '@/lib/use-now';
import type { Action } from '../stage-rules';
import { askFor, NEXT_CALL, payloadOf, times, type Answer } from './asks';
import { useCard } from './card-context';
import { BoltIcon, CheckIcon, ClockIcon, CloseIcon } from './icons';
import { Alert, Chip, DayTime, GO_SMALL } from './kit';
import type { MyTemplate } from './quick-notes';

export interface TaskView {
  id: string;
  title: string;
  /** ISO instant */
  due: string;
  /** a call: closing it can also move the lead */
  call: boolean;
  /** "Dilnoza qo‘ygan", or (ROP, admin) who has to do it */
  meta: string;
}

const RESULTS: Action[] = ['no_answer', 'consulting', 'callback', 'almost', 'confirmed', 'refused'];
const FIELD =
  'h-[34px] min-w-0 flex-[1_1_150px] rounded-[9px] border border-k-field bg-card px-[11px] text-[14px] text-fg max-[700px]:h-11 max-[700px]:text-[16px]';
const ROUND =
  'flex size-8 flex-none items-center justify-center rounded-full text-subtle max-[700px]:min-h-11 max-[700px]:min-w-10';
const LABEL = 'text-[13px] text-subtle';
const LINE = 'flex flex-wrap items-center gap-1.5';

const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/**
 * Open tasks right above the note box: grey, red when late. The circle closes a task with a few words (the stage stays
 * unless it is changed there), the clock moves it.
 */
export function TaskStrip({ tasks, templates }: { tasks: TaskView[]; templates: MyTemplate[] }) {
  const { lead, filter } = useCard();
  const now = useNow();
  const [form, setForm] = useState<{ id: string; kind: 'close' | 'move' } | null>(null);
  if (!tasks.length || !lead.own || !['all', 'tasks'].includes(filter)) return null;
  const late = (t: TaskView) => new Date(t.due).getTime() < now;
  const open = tasks.find((t) => t.id === form?.id);
  const one = tasks.length === 1 || !!open;
  return (
    <section
      aria-label="Vazifalar"
      className={cx(
        'grid max-h-[48%] flex-none gap-2 overflow-y-auto px-3.5 [scrollbar-width:thin] max-[700px]:max-h-none max-[700px]:grid-cols-1 max-[700px]:px-2',
        one ? 'grid-cols-1' : 'grid-cols-2',
      )}
    >
      {[...tasks]
        .sort((a, b) => Number(late(b)) - Number(late(a)))
        .map((t) => {
          const red = late(t);
          const kind = form?.id === t.id ? form.kind : null;
          const sub = red ? 'text-k-late-fg' : 'text-subtle';
          return (
            <div
              key={t.id}
              data-task={t.id}
              data-due={red ? 'overdue' : 'later'}
              className={cx('rounded-[17px] pr-2 pl-[15px]', red ? 'bg-k-late' : 'bg-k-task', kind && 'col-span-full')}
            >
              <div className="flex min-h-[46px] items-center gap-2.5">
                <span className={cx('flex flex-none', red ? 'text-k-late-fg' : 'text-k-strong')}>
                  <button
                    type="button"
                    aria-label="Vazifani yopish"
                    aria-expanded={kind === 'close'}
                    title="Vazifani yopish"
                    onClick={() => setForm(kind ? null : { id: t.id, kind: 'close' })}
                    className="-m-1 flex size-7 flex-none items-center justify-center text-transparent hover:text-k-accent max-[700px]:-mx-2.5 max-[700px]:-my-2 max-[700px]:size-11"
                  >
                    <span
                      className={cx(
                        'flex size-[21px] items-center justify-center rounded-full border-[1.6px] bg-k-tick',
                        red ? 'border-k-late-fg' : 'border-k-strong',
                      )}
                    >
                      <CheckIcon size={12} strokeWidth={3} />
                    </span>
                  </button>
                </span>
                <div
                  className={cx('min-w-0 flex-1 text-[14px] leading-[1.4]', red ? 'text-k-late-fg' : 'text-k-strong')}
                >
                  <b className="mr-2.5 font-semibold [overflow-wrap:anywhere]">{t.title}</b>
                  <span className={cx('inline-block text-[13px] whitespace-nowrap', sub)}>
                    {red ? `Kechikkan: ${when(t.due, new Date(now))}` : capital(when(t.due, new Date(now)))}
                  </span>
                  {t.meta && (
                    <span className={cx('ml-2.5 inline-block text-[13px] whitespace-nowrap', sub)}>{t.meta}</span>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Vaqtini o‘zgartirish"
                  aria-expanded={kind === 'move'}
                  title="Vaqtini o‘zgartirish"
                  onClick={() => setForm({ id: t.id, kind: kind === 'move' ? 'close' : 'move' })}
                  className={ROUND}
                >
                  <ClockIcon size={15} />
                </button>
              </div>
              {kind === 'close' && (
                <CloseForm task={t} last={tasks.length === 1} templates={templates} onDone={() => setForm(null)} />
              )}
              {kind === 'move' && <MoveForm task={t} onDone={() => setForm(null)} />}
            </div>
          );
        })}
    </section>
  );
}

function CloseForm({
  task,
  last,
  templates,
  onDone,
}: {
  task: TaskView;
  /** the only open task: an open lead then needs its next call */
  last: boolean;
  templates: MyTemplate[];
  onDone: () => void;
}) {
  const { lead, act, say, openOrder } = useCard();
  const now = useNow();
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const [quick, setQuick] = useState(false);
  const [stages, setStages] = useState(false);
  const [stage, setStage] = useState<Action | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => input.current?.focus({ preventScroll: true }), []);

  const next = last && !stage && OPEN_STAGES.includes(lead.stage);
  const ask = stage ? askFor(stage, new Date(now)) : null;
  const choices: Answer[] = next ? times(NEXT_CALL, new Date(now)) : (ask?.answers ?? []);
  const chosen = choices.find((c) => c.key === (answer ?? (next ? 'tomorrow' : ''))) ?? null;
  const results = RESULTS.filter((s) => lead.allowed.includes(s) && (s !== lead.stage || s === 'no_answer'));
  const pick = (key: string) => (setAnswer(key), setAt(null), setError(null));
  const reset = () => (setStage(null), setAnswer(null), setAt(null), setError(null));

  const finish = async () => {
    const words = note.trim();
    if (stage === 'confirmed') {
      onDone();
      return openOrder({ id: task.id, note: words });
    }
    if ((next || ask) && !chosen) return setError(ask?.question ?? 'Vaqtni tanlang');
    const day = chosen?.more === 'day' || chosen?.more === 'time';
    if (day && !at) return setError('Kun va soatni tanlang');
    if (chosen?.more === 'words' && !words) return setError('Sababini izohga yozing');
    const due = day ? at! : chosen?.due;
    setSaving(true);
    const r = await act(() =>
      closeTask(task.id, {
        ...(words ? { note: words } : {}),
        ...(stage
          ? { stage, data: { ...payloadOf({ ...chosen, due } as Answer), expected_version: lead.version } }
          : next
            ? { next_due_at: due }
            : {}),
      }),
    );
    setSaving(false);
    if (!r.ok) return setError(r.error);
    onDone();
    say(
      stage
        ? `Vazifa yopildi. Etap: ${STAGE_LABEL[stage]}`
        : next && due
          ? `Vazifa yopildi. Keyingisi: ${when(due)}`
          : 'Vazifa yopildi',
    );
  };

  return (
    <form
      className="max-w-[520px] pl-[30px] max-[700px]:pl-0"
      aria-label={`Vazifani yopish: ${task.title}`}
      onSubmit={(e) => {
        e.preventDefault();
        void finish();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) onDone();
      }}
    >
      <div className="flex flex-col gap-[7px] pt-[3px] pr-[7px] pb-[5px]">
        <div className="flex flex-wrap items-center gap-1">
          <input
            ref={input}
            aria-label="Vazifa izohi"
            placeholder="Izoh, shart emas"
            maxLength={2000}
            value={note}
            onChange={(e) => (setNote(e.target.value), setError(null))}
            className={FIELD}
          />
          <button
            type="button"
            aria-label="Tezkor izoh"
            aria-expanded={quick}
            title="Tezkor izoh"
            onClick={() => setQuick((v) => !v)}
            className={ROUND}
          >
            <BoltIcon size={16} />
          </button>
          <button type="submit" disabled={saving} className={GO_SMALL}>
            {stage === 'confirmed' ? 'Buyurtmaga o‘tish' : 'Yopish'}
          </button>
        </div>
        <ClaimWarning text={note} />
        {quick && (
          <div className={LINE}>
            {templates.slice(0, 3).map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => setNote((n) => `${n.trim() ? `${n.trim()} ` : ''}${q.text}.`)}
                className="min-h-[30px] rounded-[15px] bg-muted px-2.5 text-[13px] text-fg max-[700px]:min-h-11"
              >
                {q.text}
              </button>
            ))}
            {!templates.length && <span className={LABEL}>Tezkor izoh yo‘q</span>}
          </div>
        )}
        {next && (
          <>
            <div className={LABEL}>Keyingi qo‘ng‘iroq</div>
            <Choices list={choices} chosen={chosen} onPick={pick} onTime={setAt} />
          </>
        )}
        {task.call && results.length > 0 && !stages && (
          <div className="flex items-center gap-1 text-[13px] text-subtle">
            <span>
              Etap: <span className="font-medium text-fg">{STAGE_LABEL[lead.stage]}</span>
            </span>
            <button
              type="button"
              onClick={() => (setStages(true), setError(null))}
              className="min-h-8 flex-none rounded-2xl px-[7px] text-[13px] font-medium whitespace-nowrap text-k-accent max-[700px]:min-h-11"
            >
              O‘zgartirish
            </button>
          </div>
        )}
        {task.call && stages && !stage && (
          <>
            <div className="flex items-center justify-between gap-1.5">
              <div className={LABEL}>Yangi etap</div>
              <button
                type="button"
                onClick={() => (setStages(false), reset())}
                className="min-h-8 flex-none rounded-2xl px-[7px] text-[13px] font-medium whitespace-nowrap text-subtle max-[700px]:min-h-11"
              >
                O‘zgarmasin
              </button>
            </div>
            <div className={LINE}>
              {results.map((s) => (
                <Chip key={s} on={false} dot={stageStyle(s).dot} onClick={() => (reset(), setStage(s))}>
                  {STAGE_LABEL[s]}
                </Chip>
              ))}
            </div>
          </>
        )}
        {stage && (
          <>
            <div className={LINE}>
              <button
                type="button"
                title="Boshqasini tanlash"
                onClick={() => (reset(), setStages(true))}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-2xl border border-k-accent bg-k-10 pr-2 pl-2.5 text-[13px] font-semibold text-fg max-[700px]:min-h-11"
              >
                <span
                  aria-hidden
                  className="size-[7px] rounded-full"
                  style={{ background: stageStyle(stage as Stage).dot }}
                />
                {STAGE_LABEL[stage]}
                <CloseIcon size={13} />
              </button>
              {ask && <span className={LABEL}>{ask.question}</span>}
            </div>
            {ask && <Choices list={choices} chosen={chosen} onPick={pick} onTime={setAt} />}
          </>
        )}
        {error && <Alert>{error}</Alert>}
      </div>
    </form>
  );
}

function MoveForm({ task, onDone }: { task: TaskView; onDone: () => void }) {
  const { act, say } = useCard();
  const now = useNow();
  const [other, setOther] = useState<Answer | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async (due: string | null | undefined) => {
    if (!due) return setError('Kun va soatni tanlang');
    setSaving(true);
    const r = await act(() => rescheduleTask(task.id, due));
    setSaving(false);
    if (!r.ok) return setError(r.error);
    onDone();
    say(`Vaqt o‘zgardi: ${when(due)}`);
  };
  const choices = times(NEXT_CALL, new Date(now));
  return (
    <form
      className="pl-[30px] max-[700px]:pl-0"
      aria-label={`Vaqtini o‘zgartirish: ${task.title}`}
      onSubmit={(e) => {
        e.preventDefault();
        void save(at);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) onDone();
      }}
    >
      <div className="flex flex-col gap-[7px] pr-[7px] pb-[5px]">
        <div className="flex items-center justify-between">
          <div className={LABEL}>Qaysi vaqtga?</div>
          <button type="button" aria-label="Bekor qilish" title="Bekor qilish" onClick={onDone} className={ROUND}>
            <CloseIcon size={16} />
          </button>
        </div>
        <Choices
          list={choices}
          chosen={other}
          onTime={setAt}
          onPick={(key) => {
            const c = choices.find((x) => x.key === key)!;
            setError(null);
            if (c.more) setOther(c);
            else if (!saving) void save(c.due);
          }}
        />
        {error && <Alert>{error}</Alert>}
        {other && (
          <div className="flex justify-end">
            <button type="submit" disabled={saving} className={GO_SMALL}>
              Saqlash
            </button>
          </div>
        )}
      </div>
    </form>
  );
}

function Choices({
  list,
  chosen,
  onPick,
  onTime,
}: {
  list: Answer[];
  chosen: Answer | null;
  onPick: (key: string) => void;
  onTime: (iso: string | null) => void;
}) {
  return (
    <>
      <div className={LINE}>
        {list.map((c) => (
          <Chip key={c.key} on={chosen?.key === c.key} onClick={() => onPick(c.key)}>
            {c.label}
          </Chip>
        ))}
      </div>
      {(chosen?.more === 'day' || chosen?.more === 'time') && (
        <DayTime key={chosen.key} day={chosen.more === 'day'} onChange={onTime} />
      )}
    </>
  );
}
