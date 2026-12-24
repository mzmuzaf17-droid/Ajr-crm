'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { STAGE_HINT, STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';
import { useNow } from '@/lib/use-now';
import type { Action } from '../stage-rules';
import { askFor, payloadOf, type Answer } from './asks';
import { useCard } from './card-context';
import { useCardShortcut } from './card-keys';
import { BackIcon, CheckIcon, LeftIcon, RightIcon } from './icons';
import { DayTime, GO, INPUT } from './kit';

const FLOW: Stage[] = ['new', 'no_answer', 'consulting', 'callback', 'almost', 'confirmed'];
const ENDS: Stage[] = ['refused', 'invalid'];

const OPTION =
  'min-h-10 rounded-[20px] border bg-card px-[15px] text-[14px] font-semibold text-fg disabled:opacity-60 max-[700px]:min-h-11';

/**
 * The top row of the card (U31): the way back, the stages as arrows, Atkaz and Spam, "Chat", the place in the list.
 * An arrow moves the lead; when that stage needs an answer (when to call, why not), it is asked in one row below.
 * Keys: 1 Ko‘tarmadi, 2 Qayta aloqa, B buyurtma.
 */
export function CardHead({
  back,
  stageFor,
  attempts,
  spent,
  start,
  chat,
  nav,
}: {
  back: { href: string; label: string };
  /** time in the current stage */
  stageFor: string;
  /** calls not answered so far, of 5; named in the hint of "Ko‘tarmadi" */
  attempts: number;
  /** time in the stages already passed */
  spent: Partial<Record<Stage, string>>;
  /** a stage to ask about right away (a link from another page) */
  start: Stage | null;
  chat: ReactNode;
  nav: ReactNode;
}) {
  const { lead, move, moving, openOrder, suggest, setSuggest } = useCard();
  const allowed = lead.allowed as Stage[];
  const [asked, setAsked] = useState<Action | null>(
    start && allowed.includes(start) && askFor(start) ? (start as Action) : null,
  );
  const strip = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);

  // The stages can be wider than the row (always so on a phone): the current one comes into view.
  useEffect(() => {
    const box = strip.current;
    if (!box) return;
    const show = () => {
      const now = box.querySelector('[aria-current="step"]');
      if (now) box.scrollLeft += now.getBoundingClientRect().left - box.getBoundingClientRect().left - 6;
    };
    show();
    const size = new ResizeObserver(show);
    size.observe(box);
    return () => size.disconnect();
  }, [lead.stage]);

  useEffect(() => {
    if (asked) row.current?.focus({ preventScroll: true });
  }, [asked]);

  const close = () => {
    const from = asked;
    setAsked(null);
    setSuggest(false);
    if (from) strip.current?.parentElement?.querySelector<HTMLElement>(`[data-step="${from}"]`)?.focus();
  };

  const pick = (st: Stage) => {
    if (!allowed.includes(st)) return;
    setSuggest(false);
    if (st === 'no_answer') {
      setAsked(null);
      void move('no_answer');
    } else if (st === 'confirmed') {
      setAsked(null);
      openOrder();
    } else setAsked(asked === st ? null : (st as Action));
  };
  useCardShortcut(['no_answer', 'callback', 'order'], (a) =>
    pick(a === 'order' ? 'confirmed' : a === 'callback' ? 'callback' : 'no_answer'),
  );

  const step = (st: Stage) => {
    const now = st === lead.stage;
    const passed = now ? undefined : spent[st];
    const at = now ? stageFor : passed;
    return (
      <button
        key={st}
        type="button"
        data-step={st}
        data-flat={allowed.includes(st) ? undefined : true}
        aria-current={now ? 'step' : undefined}
        aria-expanded={asked === st || undefined}
        aria-keyshortcuts={{ no_answer: '1', callback: '2', confirmed: 'B' }[st as string]}
        title={now && st === 'no_answer' && attempts ? `${attempts}/5 urinish. ${STAGE_HINT[st]}` : STAGE_HINT[st]}
        disabled={!allowed.includes(st) || moving}
        onClick={() => pick(st)}
        className={cx(
          'stage-seg flex h-11 flex-[1_0_auto] items-center justify-center gap-[7px] pr-[clamp(10px,.82vw,20px)] pl-[clamp(18px,1.28vw,24px)] font-semibold whitespace-nowrap',
          now ? 'bg-primary text-primary-fg' : passed ? 'bg-k-passed text-fg' : 'bg-muted text-fg',
        )}
      >
        {passed && <CheckIcon size={15} strokeWidth={3} className="text-k-accent" />}
        {STAGE_LABEL[st]}
        {at && <span className={cx('text-[13px] font-medium', now ? 'text-k-now' : 'text-subtle')}>{at}</span>}
      </button>
    );
  };

  return (
    <header
      aria-label="Etaplar"
      data-workspace-header="card"
      className="flex flex-col gap-2.5 rounded-[22px] bg-k-panel p-3 shadow-k-panel"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <Link
          href={back.href}
          aria-label={`${back.label}ga qaytish`}
          title={back.label}
          className="flex size-11 flex-none items-center justify-center rounded-full bg-muted text-fg"
        >
          <BackIcon size={18} />
        </Link>
        <div
          ref={strip}
          role="group"
          aria-label="Etaplar"
          className="flex min-w-0 flex-[999_1_720px] gap-[3px] overflow-x-auto rounded-[22px] [scrollbar-width:none] max-[700px]:flex-[1_1_calc(100%-60px)]"
        >
          {FLOW.map(step)}
        </div>
        {ENDS.map((st) => {
          const now = st === lead.stage;
          const { dot } = stageStyle(st);
          return (
            <button
              key={st}
              type="button"
              data-step={st}
              data-flat={allowed.includes(st) ? undefined : true}
              aria-current={now ? 'step' : undefined}
              aria-expanded={asked === st || undefined}
              title={STAGE_HINT[st]}
              disabled={!allowed.includes(st) || moving}
              onClick={() => pick(st)}
              style={
                now ? { borderColor: dot, background: `color-mix(in srgb, ${dot} 16%, var(--k-base))` } : undefined
              }
              className="inline-flex h-11 flex-none items-center gap-[7px] rounded-[22px] border border-k-field bg-card px-3.5 font-semibold text-fg max-[700px]:px-2.5"
            >
              <span aria-hidden className="size-[9px] rounded-full" style={{ background: dot }} />
              {STAGE_LABEL[st]}
            </button>
          );
        })}
        {chat}
        {nav}
      </div>
      {asked && (
        <div
          ref={row}
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.defaultPrevented) close();
          }}
          className="outline-none"
        >
          <Question key={asked} stage={asked} onDone={() => setAsked(null)} onCancel={close} />
        </div>
      )}
      {suggest && !asked && (
        <QuestionRow stage="invalid" text="5 marta ko‘tarmadi. Yopamizmi?" onCancel={close} cancel="Yo‘q">
          <button
            type="button"
            disabled={moving}
            onClick={() => void move('invalid', { reason: 'wrong_number', note: 'Ko‘p marta ko‘tarmadi' })}
            className={cx(OPTION, 'border-k-38')}
          >
            Spam deb yopish
          </button>
        </QuestionRow>
      )}
    </header>
  );
}

function QuestionRow({
  stage,
  text,
  cancel = 'Bekor qilish',
  onCancel,
  children,
}: {
  stage: Stage;
  text: string;
  cancel?: string;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      data-stage-form
      aria-label={`${STAGE_LABEL[stage]}. ${text}`}
      className="flex flex-wrap items-center gap-2 rounded-[13px] bg-k-10 px-3 py-[9px]"
    >
      <span aria-hidden className="size-2.5 rounded-full" style={{ background: stageStyle(stage).dot }} />
      <b className="font-semibold">{STAGE_LABEL[stage]}.</b>
      <span className="mr-1.5">{text}</span>
      {children}
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex min-h-8 items-center rounded-2xl px-2 text-[13px] font-semibold whitespace-nowrap text-subtle max-[700px]:min-h-11"
      >
        {cancel}
      </button>
    </div>
  );
}

function Question({ stage, onDone, onCancel }: { stage: Action; onDone: () => void; onCancel: () => void }) {
  const { move, moving, say } = useCard();
  const now = useNow();
  /** the answer that still needs a day or a few words */
  const [more, setMore] = useState<Answer | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [words, setWords] = useState('');
  const ask = askFor(stage, new Date(now));
  if (!ask) return null;

  const save = async (a: Answer, note?: string) => {
    if (await move(stage, payloadOf(a, note))) onDone();
  };
  const finish = () => {
    if (!more) return;
    if (more.more === 'words') return words.trim() ? void save(more, words.trim()) : say('Sababini yozing', 'warn');
    if (!at) return say('Kun va soatni tanlang', 'warn');
    void save({ ...more, due: at });
  };

  return (
    <QuestionRow stage={stage} text={ask.question} onCancel={onCancel}>
      {ask.answers.map((a) => (
        <button
          key={a.key}
          type="button"
          disabled={moving}
          aria-pressed={a.more ? more?.key === a.key : undefined}
          onClick={() => (a.more ? setMore(more?.key === a.key ? null : a) : void save(a))}
          className={cx(OPTION, more?.key === a.key ? 'border-k-accent bg-k-13' : 'border-k-38')}
        >
          {a.label}
        </button>
      ))}
      {more && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            finish();
          }}
        >
          {more.more === 'words' ? (
            <input
              autoFocus
              aria-label="Sababi"
              placeholder="Sababini yozing"
              maxLength={300}
              value={words}
              onChange={(e) => setWords(e.target.value)}
              className={cx(INPUT, 'w-64 max-w-full')}
            />
          ) : (
            <DayTime key={more.key} day={more.more === 'day'} onChange={setAt} />
          )}
          <button type="submit" disabled={moving} className={cx(GO, 'min-h-10 rounded-[20px] px-[15px] text-[14px]')}>
            Saqlash
          </button>
        </form>
      )}
    </QuestionRow>
  );
}

/** "‹ 78 / 144 ›": the place in the list, or in the calls of the day when the card was opened from "Vazifalar". */
export function CardNav({
  label,
  text,
  hint,
  left,
  prev,
  next,
}: {
  label: string;
  text: string;
  hint?: string;
  /** calls still to make today */
  left?: number;
  prev: { href: string | null; label: string };
  next: { href: string | null; label: string };
}) {
  const arrow = (to: { href: string | null; label: string }, icon: ReactNode, key: string) => {
    const box = 'flex h-11 w-[34px] items-center justify-center text-subtle max-[700px]:w-[26px]';
    return to.href ? (
      <Link href={to.href} aria-label={to.label} aria-keyshortcuts={key} title={`${to.label} (${key})`} className={box}>
        {icon}
      </Link>
    ) : (
      <span aria-hidden className={cx(box, 'opacity-40')}>
        {icon}
      </span>
    );
  };
  return (
    <nav
      aria-label={label}
      data-calls-left={left}
      className="flex h-11 flex-none items-center rounded-[22px] bg-muted text-[13px] font-semibold"
    >
      {arrow(prev, <LeftIcon size={16} />, 'K')}
      <span title={hint} className="whitespace-nowrap max-[700px]:sr-only">
        {text}
      </span>
      {arrow(next, <RightIcon size={16} />, 'J')}
    </nav>
  );
}
