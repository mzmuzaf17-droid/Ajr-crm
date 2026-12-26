'use client';
import {
  Check,
  CircleCheckBig,
  ClipboardList,
  MessagesSquare,
  PhoneCall,
  PhoneMissed,
  ShoppingBag,
  UserRoundPlus,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { STAGE_HINT, STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';
import { useNow } from '@/lib/use-now';
import type { Action } from '../stage-rules';
import { askFor, payloadOf, type Answer } from './asks';
import { useCard } from './card-context';
import { useCardShortcut } from './card-keys';
import { BackIcon, LeftIcon, RightIcon } from './icons';
import { DayTime, GO, INPUT } from './kit';

const FLOW: [Stage, LucideIcon][] = [
  ['new', UserRoundPlus],
  ['no_answer', PhoneMissed],
  ['consulting', MessagesSquare],
  ['callback', PhoneCall],
  ['almost', ClipboardList],
  ['confirmed', ShoppingBag],
];
const ENDS: Stage[] = ['refused', 'invalid'];

const OPTION =
  'min-h-10 rounded-[10px] border bg-card px-3.5 text-[14px] font-semibold text-fg disabled:opacity-60 max-[700px]:min-h-11';
/** a stage: a round sign with its name; under 1230 px the name goes under the sign */
const STEP =
  'relative flex h-[46px] flex-none items-center gap-[9px] rounded-xl text-left whitespace-nowrap max-[1230px]:h-[54px] max-[1230px]:flex-col max-[1230px]:justify-center max-[1230px]:gap-[3px]';
const SIGN =
  'flex size-[30px] flex-none items-center justify-center rounded-full max-[1230px]:size-[25px] max-[1230px]:[&>svg]:size-[14px]';
const LINK = 'h-[1.5px] min-w-1 flex-[1_1_8px] max-[1230px]:mb-[18px] max-[780px]:flex-[0_0_14px]';

/**
 * The top row of the card (U36): every stage as a round sign on one line, the present one a filled pill; Atkaz and
 * Spam at the end. A press moves the lead; when that stage needs an answer (when to call, why not), it is asked in one
 * row below. Keys: 1 Ko‘tarmadi, 2 Qayta aloqa, B buyurtma.
 */
export function CardHead({
  stageFor,
  attempts,
  spent,
  won,
  top,
}: {
  /** time in the current stage */
  stageFor: string;
  /** calls not answered so far, of 5; named in the hint of "Ko‘tarmadi" */
  attempts: number;
  /** time in the stages already passed */
  spent: Partial<Record<Stage, string>>;
  /** the logistics marked Uspeshka: how long ago; null while it has not */
  won: string | null;
  /** the way back and the place in the list, on a phone */
  top: ReactNode;
}) {
  const { lead, move, moving, openOrder, suggest, setSuggest, asked, ask, say } = useCard();
  const allowed = lead.allowed as Stage[];
  const lost = ENDS.includes(lead.stage);
  const strip = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);

  // On a phone the stages are wider than the row: the current one comes into view.
  useEffect(() => {
    const box = strip.current;
    if (!box) return;
    const show = () => {
      const now = box.querySelector('[aria-current="step"]')?.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      if (now) box.scrollLeft += now.left - b.left - (b.width - now.width) / 2;
    };
    show();
    const size = new ResizeObserver(show);
    size.observe(box);
    return () => size.disconnect();
  }, [lead.stage, won]);

  useEffect(() => {
    if (asked) row.current?.focus({ preventScroll: true });
  }, [asked]);

  const close = () => {
    const from = asked;
    ask(null);
    setSuggest(false);
    if (from) strip.current?.parentElement?.querySelector<HTMLElement>(`[data-step="${from}"]`)?.focus();
  };

  const pick = (st: Stage) => {
    if (!allowed.includes(st)) return;
    setSuggest(false);
    if (st === 'no_answer') {
      ask(null);
      void move('no_answer');
    } else if (st === 'confirmed') {
      ask(null);
      openOrder();
    } else ask(asked === st ? null : (st as Action));
  };
  useCardShortcut(['no_answer', 'callback', 'order'], (a) =>
    pick(a === 'order' ? 'confirmed' : a === 'callback' ? 'callback' : 'no_answer'),
  );

  const step = ([st, Icon]: [Stage, LucideIcon]) => {
    const here = st === lead.stage;
    // An Uspeshka stands one step further than the stage "Zakaz".
    const now = here && won === null;
    const passed = here ? (now ? undefined : stageFor) : spent[st];
    const at = now ? stageFor : passed;
    return (
      <Fragment key={st}>
        <button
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
            STEP,
            now
              ? 'bg-primary pr-[15px] pl-2 text-primary-fg max-[1230px]:px-3'
              : cx(
                  'px-1.5 max-[1230px]:px-1',
                  passed ? 'text-fg' : 'text-subtle',
                  allowed.includes(st) && 'hover:bg-k-8',
                ),
          )}
        >
          <span
            aria-hidden
            className={cx(
              SIGN,
              now ? 'bg-white/20' : passed ? 'bg-k-13 text-k-accent' : 'bg-card inset-ring-[1.5px] inset-ring-k-field',
            )}
          >
            {passed ? <Check size={16} strokeWidth={2.6} /> : <Icon size={16} strokeWidth={1.8} />}
          </span>
          <span
            className={cx(
              'text-[13.5px] leading-[1.28] max-[1230px]:text-[12.5px]',
              now ? 'font-semibold' : 'font-medium',
            )}
          >
            {STAGE_LABEL[st]}
            {at && (
              <span
                className={cx('block text-[12px] font-normal max-[1230px]:sr-only', now ? 'text-k-now' : 'text-subtle')}
              >
                {at}
              </span>
            )}
          </span>
        </button>
        <span aria-hidden className={cx(LINK, passed ? 'bg-k-38' : 'bg-k-field')} />
      </Fragment>
    );
  };

  return (
    <header
      aria-label="Etaplar"
      data-workspace-header="card"
      className="flex flex-none flex-col border-b border-line bg-k-panel"
    >
      <div className="px-2 pt-1.5 min-[701px]:hidden">{top}</div>
      <div className="flex min-h-16 items-center gap-2 px-3.5 max-[1230px]:min-h-[74px] max-[940px]:gap-1 max-[940px]:px-2 max-[700px]:flex-wrap max-[700px]:gap-y-0 max-[700px]:pb-1.5">
        <div
          ref={strip}
          role="group"
          aria-label="Etaplar"
          className="flex min-w-0 flex-1 items-center overflow-x-auto py-1 [scrollbar-width:none] max-[700px]:order-2 max-[700px]:flex-[1_0_100%]"
        >
          {FLOW.map(step)}
          {/* Not pressed: the logistics marks it in "Zakaz yo‘li". */}
          <button
            type="button"
            data-step="won"
            data-flat
            aria-current={won !== null ? 'step' : undefined}
            title="Uspeshkani logistika belgilaydi"
            onClick={() => won === null && say('Uspeshkani logistika belgilaydi', 'warn')}
            className={cx(
              STEP,
              won !== null
                ? 'bg-success-solid pr-[15px] pl-2 text-success-solid-fg max-[1230px]:px-3'
                : 'px-1.5 text-subtle max-[1230px]:px-1',
            )}
          >
            <span
              aria-hidden
              className={cx(SIGN, won !== null ? 'bg-white/20' : 'bg-card inset-ring-[1.5px] inset-ring-k-field')}
            >
              <CircleCheckBig size={16} strokeWidth={1.8} />
            </span>
            <span
              className={cx(
                'text-[13.5px] leading-[1.28] max-[1230px]:text-[12.5px]',
                won !== null ? 'font-semibold' : 'font-medium',
              )}
            >
              Uspeshka
              {won !== null && <span className="block text-[12px] font-normal max-[1230px]:sr-only">{won}</span>}
            </span>
          </button>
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
              style={now ? { background: `color-mix(in srgb, ${dot} 16%, var(--k-base))` } : undefined}
              className={cx(
                'inline-flex h-9 flex-none items-center gap-[7px] rounded-[9px] px-2.5 text-[13.5px] text-fg max-[940px]:gap-[5px] max-[940px]:px-1.5 max-[940px]:text-[13px] max-[700px]:h-11 max-[700px]:px-2.5',
                now ? 'font-semibold' : 'font-medium',
                !lost && st === 'refused' && 'max-[700px]:ml-auto',
                allowed.includes(st) && 'hover:bg-k-8',
              )}
            >
              <span aria-hidden className="size-2 rounded-full" style={{ background: dot }} />
              {STAGE_LABEL[st]}
            </button>
          );
        })}
      </div>
      {asked && (
        <div
          ref={row}
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.defaultPrevented) close();
          }}
          className="px-3.5 pb-2.5 outline-none max-[700px]:px-2"
        >
          <Question key={asked} stage={asked} onDone={() => ask(null)} onCancel={close} />
        </div>
      )}
      {suggest && !asked && (
        <div className="px-3.5 pb-2.5 max-[700px]:px-2">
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
        </div>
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
          <button type="submit" disabled={moving} className={cx(GO, 'min-h-10 rounded-[10px] px-3.5 text-[14px]')}>
            Saqlash
          </button>
        </form>
      )}
    </QuestionRow>
  );
}

/** "← Lidlar", "Chat" and "‹ 78 / 144 ›": the place in the list, or in the calls of the day when opened from "Vazifalar". */
export function CardTop({
  back,
  chat,
  nav,
}: {
  back: { href: string; label: string };
  chat: ReactNode;
  nav: ReactNode;
}) {
  return (
    <div className="flex h-10 items-center gap-1 max-[700px]:h-11">
      <Link
        href={back.href}
        aria-label={`${back.label}ga qaytish`}
        className="mr-auto inline-flex h-9 items-center gap-1.5 rounded-[9px] px-1.5 text-[13.5px] font-medium text-subtle hover:bg-k-8 max-[700px]:h-11"
      >
        <BackIcon size={17} />
        {back.label}
      </Link>
      {chat}
      {nav}
    </div>
  );
}

/** "‹ 78 / 144 ›" */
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
    const box = 'flex h-9 w-7 items-center justify-center rounded-[9px] text-subtle max-[700px]:h-11 max-[700px]:w-9';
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
    <nav aria-label={label} data-calls-left={left} className="flex flex-none items-center text-[13px] text-subtle">
      {arrow(prev, <LeftIcon size={16} />, 'K')}
      <span title={hint} className="px-0.5 whitespace-nowrap">
        {text}
      </span>
      {arrow(next, <RightIcon size={16} />, 'J')}
    </nav>
  );
}
