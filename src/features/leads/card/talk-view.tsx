'use client';
import {
  ArrowRight,
  ArrowRightLeft,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CircleAlert,
  Dot,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { useNow } from '@/lib/use-now';
import { useCard } from './card-context';
import { BagIcon, CheckIcon, PauseIcon, PlayIcon, ReplyIcon } from './icons';
import { withLate } from './feed';
import { ANSWER_EVENT } from './shortcuts';
import {
  brief,
  clock,
  finds,
  follows,
  saidById,
  shows,
  splitText,
  talked,
  type Author,
  type PersonKind,
  type Said,
  type TalkCall,
  type TalkChange,
  type TalkDay,
  type TalkItem,
  type TalkLate,
  type TalkLine,
  type TalkOrder,
  type TalkTask,
} from './talk';

const NAME_COLOR: Record<PersonKind, string> = {
  me: 'text-own-name',
  op: 'text-k-strong',
  rop: 'text-rop',
  admin: 'text-admin',
  courier: 'text-k-courier',
  logistics: 'text-k-logistics',
  system: 'text-subtle',
};
const SPEEDS = [1, 1.5, 2];

/**
 * "Umumiy chat" (U36): one line of time, newest at the bottom. Notes stand flat under the name of who wrote them, a
 * change is a box with "before → after", a task is one line, a late task is red.
 */
export function TalkView({
  days,
  tasks,
  query,
}: {
  days: TalkDay[];
  tasks: { title: string; due: string }[];
  query: string;
}) {
  const { lead, filter, setFilter, fresh } = useCard();
  const now = useNow();
  /** one recording plays at a time, at one speed */
  const [playing, setPlaying] = useState<number | null>(null);
  const [speed, setSpeed] = useState(1);
  const search = query.trim();
  const shown = withLate(days, tasks, new Date(now))
    .map((d) => ({
      ...d,
      items: d.items.filter((x) => shows(filter, x) && (!search || finds(x, search))),
    }))
    .filter((d) => d.items.length > 0);
  const said = saidById(days);

  // What I have just written comes into sight wherever the talk was scrolled to.
  const feed = useRef<HTMLDivElement>(null);
  const written = fresh !== null && days.some((d) => d.items.some((x) => x.id === fresh));
  useEffect(() => {
    if (!written || !feed.current) return;
    feed.current.scrollTop = 0;
    document.getElementById(`m${fresh}`)?.scrollIntoView({ block: 'nearest' });
  }, [written, fresh]);

  const entry = (x: TalkItem, prev: TalkItem | undefined) => {
    switch (x.type) {
      case 'msg':
      case 'call':
        return (
          <Row key={x.id} item={x} prev={prev} quoted={x.replyTo === null ? undefined : said.get(x.replyTo)}>
            {x.type === 'msg' ? (
              <p className="text-[14.5px] leading-[1.55] [overflow-wrap:anywhere] text-fg">
                <Mentions text={x.text} tags={x.tags} me={lead.me} />
              </p>
            ) : (
              <Call
                item={x}
                on={playing === x.id}
                speed={speed}
                onPlay={(v) => setPlaying(v ? x.id : null)}
                onSpeed={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!)}
              />
            )}
          </Row>
        );
      case 'order':
        return <OrderRow key={x.id} item={x} />;
      case 'change':
        return <ChangeBox key={x.id} item={x} />;
      case 'task':
        return <TaskRow key={x.id} item={x} me={lead.me} />;
      case 'late':
        return <LateRow key={x.id} item={x} />;
      case 'line':
        return <LineRow key={x.id} item={x} />;
    }
  };

  return (
    <div
      ref={feed}
      data-feed
      tabIndex={0}
      role="region"
      aria-label="Mijoz tarixi"
      className="flex min-h-[170px] flex-[1_1_0px] flex-col-reverse overflow-y-auto [scrollbar-color:var(--k-thread)_transparent] [scrollbar-width:thin] max-[700px]:h-[52vh] max-[700px]:min-h-[300px] max-[700px]:flex-none"
    >
      <div className="mb-auto flex flex-col gap-4 px-6 py-3.5 max-[700px]:px-3">
        {shown.map((d) => (
          <section key={d.day} aria-label={d.day} className="flex flex-col">
            <h3 className="flex items-center gap-2 pb-2.5 text-[13.5px] font-semibold text-fg">
              <CalendarDays size={15} aria-hidden className="text-subtle" />
              {d.day}
            </h3>
            {d.items.map((x, i) => entry(x, d.items[i - 1]))}
          </section>
        ))}
        {!shown.length &&
          (search || filter !== 'all' ? (
            <p className="flex flex-wrap items-center gap-x-3 text-[14px] text-subtle">
              {search ? 'Mos yozuv topilmadi' : 'Bu yerda hali yozuv yo‘q'}
              {filter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="min-h-8 font-medium text-k-accent max-[700px]:min-h-11"
                >
                  Hammasini ko‘rish
                </button>
              )}
            </p>
          ) : (
            <p className="text-[14px] text-subtle">Bu yerda hali yozuv yo‘q</p>
          ))}
      </div>
    </div>
  );
}

/** One entry: the time, a sign on the thin line, and the words. On a phone the time goes to the right edge. */
function Entry({
  time,
  sign,
  close = false,
  children,
  ...rest
}: {
  time: string;
  /** nothing: the entry goes on under the one above */
  sign: ReactNode;
  /** stands right under the entry above */
  close?: boolean;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, 'className'>) {
  return (
    <div
      {...rest}
      className={cx(
        'group/row relative grid grid-cols-[38px_33px_minmax(0,1fr)] gap-x-3 pb-4 has-[+[data-close]]:pb-0 max-[700px]:grid-cols-[33px_minmax(0,1fr)] max-[700px]:gap-x-2.5',
        'before:absolute before:top-0 before:bottom-0 before:left-[66px] before:w-px before:bg-line last:pb-1 last:before:hidden max-[700px]:before:left-4',
      )}
      data-close={close || undefined}
    >
      <time
        className={cx(
          'text-[12.5px] leading-[33px] text-subtle tabular-nums max-[700px]:absolute max-[700px]:top-0 max-[700px]:right-0 max-[700px]:z-[1]',
          close && 'leading-[23px]!',
        )}
      >
        {time}
      </time>
      <span className="relative z-[1]">{sign}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const SIGN = {
  soft: 'bg-k-13 text-k-accent',
  go: 'bg-k-go text-action-fg',
  green: 'bg-success-soft text-success-strong',
  red: 'bg-k-late text-k-late-fg',
};
const Sign = ({ tone, children }: { tone: keyof typeof SIGN; children: ReactNode }) => (
  <span aria-hidden className={cx('flex size-[33px] items-center justify-center rounded-full', SIGN[tone])}>
    {children}
  </span>
);
const icon = (Icon: LucideIcon) => <Icon size={16} strokeWidth={1.8} />;
/** Who did it, small, at the end of a line. */
const By = ({ by }: { by: Author }) => (
  <span title={by.full} className="flex-none text-[12.5px] whitespace-nowrap text-subtle max-[700px]:pr-11">
    {by.name}
  </span>
);

/** A note or a call: the name once, the quoted question, the words, "Javob". */
function Row({
  item,
  prev,
  quoted,
  children,
}: {
  item: Said;
  prev: TalkItem | undefined;
  quoted: Said | undefined;
  children: ReactNode;
}) {
  const { lit, fresh, go } = useCard();
  const { by } = item;
  const me = by.kind === 'me';
  const more = follows(item, prev);
  return (
    <Entry
      time={item.time}
      close={more}
      data-author={by.kind}
      sign={
        !more && (
          <span
            aria-hidden
            className={cx(
              'flex size-[33px] items-center justify-center rounded-full text-[13px] font-semibold',
              me
                ? 'bg-primary text-primary-fg'
                : cx('bg-k-avatar', by.kind === 'op' ? 'text-k-strong' : NAME_COLOR[by.kind]),
            )}
          >
            {by.initial}
          </span>
        )
      }
    >
      <div
        id={`m${item.id}`}
        data-note-bubble={me ? 'own' : 'other'}
        className={cx(
          'relative -mx-2 rounded-[10px] px-2 pr-10 max-[700px]:mr-0',
          lit === item.id && 'shadow-[0_0_0_2px_var(--color-k-45)]',
          fresh === item.id && 'kc-lit',
        )}
      >
        {!more && (
          <div className="flex min-h-[25px] flex-wrap items-center gap-x-[7px] text-[12.5px] leading-5 text-subtle max-[700px]:pr-1">
            <b data-note-author className={cx('text-[14px] font-semibold', NAME_COLOR[by.kind])}>
              {by.full || by.name}
            </b>
            {me && <span className="rounded-md bg-k-13 px-[7px] text-k-accent">Siz</span>}
            {by.role && <span>{by.role}</span>}
          </div>
        )}
        {quoted && (
          <button
            type="button"
            data-flat
            title="O‘sha yozuvga o‘tish"
            onClick={() => go(quoted.id)}
            className="my-0.5 block max-w-full truncate border-l-2 border-k-thread pl-2.5 text-left text-[13px] leading-[22px] text-subtle hover:underline hover:underline-offset-[3px] max-[700px]:min-h-9"
          >
            <b className={cx('mr-[7px] font-semibold', NAME_COLOR[quoted.by.kind])}>{quoted.by.name}</b>
            {brief(quoted)}
          </button>
        )}
        {children}
        <button
          type="button"
          aria-label={`Javob berish: ${by.name}`}
          title="Javob berish"
          onClick={() => window.dispatchEvent(new CustomEvent<number>(ANSWER_EVENT, { detail: item.id }))}
          className={cx(
            'absolute right-0 flex size-7 items-center justify-center rounded-lg text-subtle group-hover/row:text-k-accent focus-visible:opacity-100 max-[700px]:right-[-4px] max-[700px]:size-9',
            more
              ? 'top-0 opacity-0 group-hover/row:opacity-100 max-[700px]:top-3 [@media(hover:none)]:opacity-100'
              : 'top-0 max-[700px]:top-6',
          )}
        >
          <ReplyIcon size={16} />
        </button>
      </div>
    </Entry>
  );
}

const shownValue = (v: string) => v || 'Kiritilmagan';

/** Who changed what: a row for each field, the old value, an arrow, the new one. */
function ChangeBox({ item: x }: { item: TalkChange }) {
  const me = x.by.kind === 'me';
  const what =
    x.what === 'stage'
      ? 'etapni'
      : x.what === 'owner'
        ? 'mas’ulni'
        : x.rows.length > 1
          ? `${x.rows.length} ta maydonni`
          : 'ma’lumotni';
  return (
    <Entry time={x.time} data-change={x.what} sign={<Sign tone="soft">{icon(ArrowRightLeft)}</Sign>}>
      <p className="flex min-h-[33px] items-center text-[14px] font-semibold text-fg max-[700px]:pr-11">
        {me ? `Siz ${what} o‘zgartirdingiz` : `${x.by.full} ${what} o‘zgartirdi`}
      </p>
      <div className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-[7px] rounded-xl border border-line bg-card px-3.5 py-2 text-[13.5px] max-[700px]:gap-x-3 max-[700px]:px-3">
        {x.rows.map((r) => (
          <div key={r.label} className="contents">
            <span className="py-px font-medium text-k-strong">{r.label}</span>
            <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
              {r.before !== null && (
                <>
                  <span className="min-w-0 [overflow-wrap:anywhere] text-subtle">{shownValue(r.before)}</span>
                  <span className="sr-only"> → </span>
                  <ArrowRight size={14} aria-hidden className="flex-none text-subtle" />
                </>
              )}
              <span className="min-w-0 rounded-md bg-k-13 px-2 py-px font-medium [overflow-wrap:anywhere] text-k-accent">
                {shownValue(r.after)}
              </span>
            </span>
          </div>
        ))}
      </div>
      <Below note={x.note} next={x.next} />
    </Entry>
  );
}

/** Under a change or a closed task: the words written there and the next call. */
const Below = ({ note, next }: { note?: ReactNode; next?: string }) => (
  <>
    {note && <p className="pt-1 text-[14px] leading-[1.5] [overflow-wrap:anywhere] text-fg">{note}</p>}
    {next && (
      <p className="pt-0.5 text-[14px] leading-[1.5] text-fg">
        <span className="text-subtle">Keyingi qo‘ng‘iroq:</span> {next}
      </p>
    )}
  </>
);

const TASK_LINE = 'flex min-h-[33px] flex-wrap items-center gap-x-2 text-[14px]';

function TaskRow({ item: x, me }: { item: TalkTask; me: string }) {
  if (x.state === 'done')
    return (
      <Entry
        time={x.time}
        data-task-log="done"
        sign={
          <Sign tone="green">
            <CheckIcon size={17} />
          </Sign>
        }
      >
        <p className={TASK_LINE}>
          <span className="sr-only">Vazifa yopildi: </span>
          <s className="min-w-0 [overflow-wrap:anywhere] text-subtle">{x.title}</s>
          <span
            className={cx('font-semibold', x.result === 'no_answer' ? 'text-warning-strong' : 'text-success-strong')}
          >
            {x.result === 'no_answer' ? 'Ko‘tarmadi' : x.result === 'talked' ? 'Gaplashdim' : 'Bajarildi'}
          </span>
          <span aria-hidden className="h-px min-w-4 flex-1 bg-success-line max-[700px]:hidden" />
          <By by={x.by} />
        </p>
        <Below note={x.note && <Mentions text={x.note} tags={[]} me={me} />} next={x.next} />
      </Entry>
    );
  const moved = x.state === 'moved';
  return (
    <Entry
      time={x.time}
      data-task-log={x.state}
      sign={<Sign tone="soft">{icon(moved ? CalendarClock : CalendarPlus)}</Sign>}
    >
      <p className={cx(TASK_LINE, 'max-[700px]:pr-11')}>
        <span>{moved ? 'Ko‘chirildi:' : 'Vazifa:'}</span>
        <b className="min-w-0 font-semibold [overflow-wrap:anywhere]">{x.title}</b>
        {x.from && (
          <>
            <span className="text-subtle">{x.from}</span>
            <span className="sr-only"> → </span>
            <ArrowRight size={14} aria-hidden className="flex-none text-subtle" />
          </>
        )}
        {x.due && <span className="text-subtle">{x.due}</span>}
        {x.to && <span className="text-subtle">{x.to}ga</span>}
        <By by={x.by} />
      </p>
    </Entry>
  );
}

const LateRow = ({ item: x }: { item: TalkLate }) => (
  <Entry time={x.time} data-late sign={<Sign tone="red">{icon(CircleAlert)}</Sign>}>
    <p className={cx(TASK_LINE, '-ml-1.5 rounded-[9px] bg-k-late px-3 text-k-late-fg max-[700px]:mr-11')}>
      <span>Vazifa:</span>
      <b className="min-w-0 font-semibold [overflow-wrap:anywhere]">{x.title}</b>
      <span className="font-semibold">{x.late} kechikdi</span>
    </p>
  </Entry>
);

const LineRow = ({ item: x }: { item: TalkLine }) => (
  <Entry
    time={x.time}
    data-line={x.about}
    sign={
      <span aria-hidden className="flex h-6 w-[33px] items-center justify-center text-subtle">
        <Dot size={26} strokeWidth={3} />
      </span>
    }
    close
  >
    <p className="py-0.5 text-[13.5px] leading-5 [overflow-wrap:anywhere] text-subtle max-[700px]:pr-11">{x.text}</p>
  </Entry>
);

/** Text with "@names" coloured; the reader's own name also has a soft background. */
export function Mentions({ text, tags, me }: { text: string; tags: { id: string; tag: string }[]; me: string }) {
  return splitText(text, tags, me).map((p, i) => (
    <span
      key={i}
      className={cx(
        'whitespace-pre-wrap',
        (p.kind === 'tag' || p.kind === 'me') && 'rounded-[5px] font-semibold text-own-name',
        p.kind === 'me' && 'bg-k-me px-[5px] py-px',
        p.kind === 'soft' && 'text-subtle',
      )}
    >
      {p.text}
    </span>
  ));
}

/** A recorded call: the drawing of the talk, and its short summary; a click on a part plays from there. */
function Call({
  item: x,
  on,
  speed,
  onPlay,
  onSpeed,
}: {
  item: TalkCall;
  on: boolean;
  speed: number;
  onPlay: (play: boolean) => void;
  onSpeed: () => void;
}) {
  const { say } = useCard();
  const audio = useRef<HTMLAudioElement>(null);
  const [at, setAt] = useState(0);
  const length = Math.max(1, x.secs);
  const parts = x.summary.length ? x.summary : [{ title: '', text: '', at: 0 }];
  const cols = parts
    .map((p, i) => `minmax(0, ${Math.max(0.27, ((parts[i + 1]?.at ?? length) - p.at) / length).toFixed(2)}fr)`)
    .join(' ');

  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    el.playbackRate = speed;
    if (!on) el.pause();
    else
      void el.play().catch((e: Error) => {
        if (e.name === 'AbortError') return;
        onPlay(false);
        say('Yozuv ochilmadi. Birozdan keyin qayta urinib ko‘ring.', 'bad');
      });
    // onPlay and say only report; a new function there must not start the sound again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, speed]);

  const seek = (s: number) => {
    setAt(s);
    if (audio.current) audio.current.currentTime = s;
  };

  return (
    <>
      <div className="flex min-h-5 flex-wrap items-center gap-x-[7px] text-[13px] leading-5 text-subtle">
        <span>
          {talked(x.secs)} {x.by.kind === 'me' ? 'gaplashdingiz' : 'gaplashdi'}
          {x.contact ? `, ${x.contact}` : ''}
        </span>
        {x.audio && (
          <>
            <span className="-my-[3px] mr-0.5 ml-[5px] inline-flex">
              <button
                type="button"
                aria-label={on ? 'To‘xtatish' : 'Eshitish'}
                title={on ? 'To‘xtatish' : 'Eshitish'}
                onClick={() => {
                  if (!on && at >= length) seek(0);
                  onPlay(!on);
                }}
                className="flex size-7 flex-none items-center justify-center rounded-full bg-call text-call-fg max-[700px]:size-9"
              >
                {on ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
              </button>
            </span>
            <button
              type="button"
              aria-label={`Tezligi: ${speed}`}
              title="Tezligi"
              onClick={onSpeed}
              className="min-h-8 min-w-[38px] flex-none rounded-2xl px-[7px] text-[13px] font-medium whitespace-nowrap text-subtle max-[700px]:min-h-11"
            >
              {String(speed).replace('.', ',')}×
            </button>
            {(on || at > 0) && (
              <span>
                {clock(at)} / {clock(x.secs)}
              </span>
            )}
          </>
        )}
        {x.summary.length > 0 && <span className={cx(x.audio && 'ml-[7px]')}>AI xulosa</span>}
      </div>
      {x.audio && (
        <div className="relative mt-[5px] mb-0.5 rounded-md focus-within:outline-2 focus-within:outline-offset-[3px] focus-within:outline-k-accent">
          <div className="grid gap-x-4" style={{ gridTemplateColumns: cols }}>
            {parts.map((p, i) => {
              const end = parts[i + 1]?.at ?? length;
              const q = Math.max(0, Math.min(1, (at - p.at) / Math.max(1, end - p.at))) * 100;
              return (
                <span
                  key={p.at}
                  className="kc-wave block h-8"
                  style={{
                    background: `linear-gradient(to right, var(--k-played) ${q}%, var(--k-wave) ${q}%)`,
                    maskPosition: `${-i * 330}px 50%`,
                    WebkitMaskPosition: `${-i * 330}px 50%`,
                  }}
                />
              );
            })}
          </div>
          <input
            type="range"
            aria-label="Yozuv vaqti"
            aria-valuetext={`${clock(at)} / ${clock(x.secs)}`}
            min={0}
            max={x.secs}
            value={Math.min(at, x.secs)}
            onChange={(e) => seek(Number(e.target.value))}
            className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
          />
          <audio
            ref={audio}
            preload="none"
            src={x.audio}
            onTimeUpdate={(e) => setAt(Math.min(x.secs, e.currentTarget.currentTime))}
            // The place is chosen before the file is loaded: go there when it is.
            onLoadedMetadata={(e) => {
              if (Math.abs(e.currentTarget.currentTime - at) > 1) e.currentTarget.currentTime = at;
            }}
            onEnded={() => onPlay(false)}
          />
        </div>
      )}
      {x.summary.length > 0 && (
        <div
          className="grid gap-x-4 max-[700px]:!grid-cols-1 max-[700px]:gap-y-[5px]"
          style={{ gridTemplateColumns: cols }}
        >
          {x.summary.map((p, i) => {
            const last = x.summary.length > 1 && i === x.summary.length - 1;
            const body = (
              <>
                <span className="block text-[12.5px] leading-[1.5] text-subtle">
                  <b className="mr-1.5 font-medium text-fg">{clock(p.at)}</b>
                  {p.title}
                </span>
                <span className={cx('block text-[14px] leading-[1.4]', last && 'font-semibold')}>{p.text}</span>
              </>
            );
            return x.audio ? (
              <button
                key={p.at}
                type="button"
                data-flat
                title={`${clock(p.at)} dan eshitish`}
                onClick={() => {
                  seek(p.at);
                  onPlay(true);
                }}
                className="block min-w-0 rounded-lg text-left text-fg hover:underline hover:underline-offset-[3px] max-[700px]:min-h-10"
              >
                {body}
              </button>
            ) : (
              <span key={p.at} className="block min-w-0 text-fg">
                {body}
              </span>
            );
          })}
        </div>
      )}
    </>
  );
}

function OrderRow({ item: x }: { item: TalkOrder }) {
  return (
    <Entry
      id={`m${x.id}`}
      time={x.time}
      data-order-log
      sign={
        <Sign tone="go">
          <BagIcon size={16} />
        </Sign>
      }
    >
      <div className="text-[14px] leading-[1.45] [overflow-wrap:anywhere] text-fg max-[700px]:pr-11">
        <b className="flex min-h-[33px] items-center font-semibold">Zakaz, {x.sum}</b>
        <div>{x.items}</div>
        <div className="text-[13px] text-subtle">{x.place}</div>
      </div>
    </Entry>
  );
}
