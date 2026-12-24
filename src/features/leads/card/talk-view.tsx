'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { useCard } from './card-context';
import {
  BagIcon,
  BoxIcon,
  CaseIcon,
  CheckIcon,
  HeadsetIcon,
  PauseIcon,
  PersonIcon,
  PlayIcon,
  ReplyIcon,
  TruckIcon,
} from './icons';
import { ANSWER_EVENT } from './shortcuts';
import {
  brief,
  clock,
  shows,
  splitText,
  talked,
  threads,
  type Author,
  type PersonKind,
  type TalkCall,
  type TalkDay,
  type TalkLine,
  type TalkMessage,
  type TalkOrder,
  type Thread,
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
const SIGN: Record<PersonKind, typeof PersonIcon> = {
  me: PersonIcon,
  op: HeadsetIcon,
  rop: CaseIcon,
  admin: CaseIcon,
  courier: TruckIcon,
  logistics: BoxIcon,
  system: BoxIcon,
};
const SPEEDS = [1, 1.5, 2];

/** "Umumiy chat": one sheet per day, newest at the bottom; what changed stands next to the date. */
export function TalkView({ days }: { days: TalkDay[] }) {
  const { lead, filter, fresh } = useCard();
  /** one recording plays at a time, at one speed */
  const [playing, setPlaying] = useState<number | null>(null);
  const [speed, setSpeed] = useState(1);
  const shown = days
    .map((d) => ({ ...d, items: d.items.filter((x) => shows(filter, x)) }))
    .filter((d) => d.items.length > 0);
  const chains = threads(shown, days);

  // What I have just written comes into sight wherever the talk was scrolled to: at its end, or under the note it answers.
  const feed = useRef<HTMLDivElement>(null);
  const written = fresh !== null && days.some((d) => d.items.some((x) => x.id === fresh));
  useEffect(() => {
    if (!written || !feed.current) return;
    feed.current.scrollTop = 0;
    document.getElementById(`m${fresh}`)?.scrollIntoView({ block: 'nearest' });
  }, [written, fresh]);

  return (
    <div
      ref={feed}
      data-feed
      tabIndex={0}
      role="region"
      aria-label="Mijoz tarixi"
      className="flex min-h-[170px] flex-[1_1_0px] flex-col-reverse overflow-y-auto [scrollbar-color:var(--k-thread)_transparent] [scrollbar-width:thin] max-[700px]:h-[52vh] max-[700px]:min-h-[300px] max-[700px]:flex-none"
    >
      <div className="flex flex-col gap-2 px-3.5 pb-2 max-[700px]:px-2">
        {shown.map((d) => {
          const lines = d.items.filter((x): x is TalkLine => x.type === 'line');
          return (
            <section key={d.day} aria-label={d.day} className="rounded-[18px] bg-k-sheet px-1.5 pb-1.5 shadow-k-sheet">
              <div className="flex flex-wrap items-baseline gap-x-5 px-3 pt-2 pb-1">
                <h3 className="text-[15px] leading-[1.5] font-semibold text-fg">{d.day}</h3>
                <div className="flex flex-[1_1_0px] flex-wrap justify-end gap-x-5 text-[13px] leading-[1.6] text-subtle max-[700px]:flex-[1_1_100%] max-[700px]:flex-col max-[700px]:justify-start">
                  {lines.map((x) => (
                    <span key={x.id} data-line={x.about}>
                      {x.text}
                      <span className="ml-[7px] text-[12px]">{x.time}</span>
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-0.5">
                {d.items.map((x) => {
                  if (x.type === 'order') return <OrderRow key={x.id} item={x} />;
                  if (x.type === 'line') return null;
                  const chain = chains.get(x.id)!;
                  return x.type === 'msg' ? (
                    <Row key={x.id} item={x} chain={chain}>
                      <NameLine by={x.by}>{x.by.role && <span>{x.by.role}</span>}</NameLine>
                      <MessageText item={x} me={lead.me} />
                    </Row>
                  ) : (
                    <Row key={x.id} item={x} chain={chain}>
                      <Call
                        item={x}
                        on={playing === x.id}
                        speed={speed}
                        onPlay={(v) => setPlaying(v ? x.id : null)}
                        onSpeed={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!)}
                      />
                    </Row>
                  );
                })}
              </div>
            </section>
          );
        })}
        {!shown.length && <p className="px-3 py-2 text-[14px] text-subtle">Bu yerda hali yozuv yo‘q</p>}
      </div>
    </div>
  );
}

const THREAD = 'absolute z-[1] left-[27px] border-k-thread';

/** The frame of a message or a call: lines between answers, the quoted question, the picture, "Javob" and the time. */
function Row({ item, chain, children }: { item: TalkMessage | TalkCall; chain: Thread; children: ReactNode }) {
  const { lit, fresh, go } = useCard();
  const { by } = item;
  const Sign = SIGN[by.kind];
  const me = by.kind === 'me';
  return (
    <div data-author={by.kind} className={cx('group/row relative', chain.nest && 'pl-11 max-[700px]:pl-[26px]')}>
      {chain.nest && (
        <span
          aria-hidden
          className={cx(
            THREAD,
            '-top-[3px] h-[27px] w-[26px] rounded-bl-[11px] border-b-[1.5px] border-l-[1.5px] max-[700px]:w-[11px]',
          )}
        />
      )}
      {chain.more && <span aria-hidden className={cx(THREAD, 'inset-y-0 border-l-[1.5px]')} />}
      {chain.root && (
        <span
          aria-hidden
          className={cx(THREAD, 'bottom-0 border-l-[1.5px]', chain.far ? 'top-[70px]' : 'top-[45px]')}
        />
      )}
      <div
        id={`m${item.id}`}
        data-note-bubble={me ? 'own' : 'other'}
        className={cx(
          'rounded-[13px] pt-1 pr-2.5 pb-1.5 pl-3',
          me ? 'bg-own' : 'bg-transparent',
          lit === item.id && 'shadow-[0_0_0_2px_var(--color-k-45)]',
          fresh === item.id && 'kc-lit',
        )}
      >
        {chain.far && (
          <div className="grid h-[25px] grid-cols-[32px_minmax(0,1fr)] gap-x-3">
            <span
              aria-hidden
              className="mt-[13px] mr-[-8px] mb-[-4px] ml-[15px] rounded-tl-[9px] border-t-[1.5px] border-l-[1.5px] border-k-thread"
            />
            <button
              type="button"
              data-flat
              title="O‘sha yozuvga o‘tish"
              onClick={() => go(chain.far!.id)}
              className="mt-px h-6 max-w-full justify-self-start truncate rounded-lg pr-2 text-left text-[13px] leading-6 text-subtle hover:underline hover:underline-offset-[3px]"
            >
              <b className={cx('mr-[7px] font-semibold', NAME_COLOR[chain.far.by.kind])}>{chain.far.by.name}</b>
              {brief(chain.far)}
            </button>
          </div>
        )}
        <div className="grid grid-cols-[32px_minmax(0,1fr)_auto] gap-x-3">
          <span
            aria-hidden
            className={cx(
              'relative mt-1 flex size-8 items-center justify-center rounded-full text-[12.5px] font-semibold',
              me ? 'bg-primary text-primary-fg' : 'bg-k-avatar text-k-strong',
            )}
          >
            {by.initial}
            <span
              className={cx(
                'absolute -right-1.5 -bottom-[5px] flex size-[19px] items-center justify-center rounded-full bg-card',
                NAME_COLOR[by.kind],
              )}
            >
              <Sign size={12} />
            </span>
          </span>
          <div className="min-w-0">{children}</div>
          <div className="flex items-start gap-1">
            <button
              type="button"
              aria-label={`Javob berish: ${by.name}`}
              title="Javob berish"
              onClick={() => window.dispatchEvent(new CustomEvent<number>(ANSWER_EVENT, { detail: item.id }))}
              className="-my-0.5 inline-flex h-6 items-center justify-end gap-[5px] rounded-lg px-[5px] text-[12.5px] font-semibold text-subtle group-hover/row:text-k-accent focus-visible:text-k-accent max-[700px]:-mt-2.5 max-[700px]:-mr-1.5 max-[700px]:-mb-2.5 max-[700px]:h-9 max-[700px]:w-10 max-[700px]:justify-center"
            >
              <span className="opacity-0 group-hover/row:opacity-100 [button:focus-visible>&]:opacity-100 max-[700px]:hidden">
                Javob
              </span>
              <ReplyIcon size={15} />
            </button>
            <time className="text-[12px] leading-5 text-subtle">{item.time}</time>
          </div>
        </div>
      </div>
    </div>
  );
}

function NameLine({ by, children }: { by: Author; children?: ReactNode }) {
  return (
    <div className="flex min-h-5 flex-wrap items-center gap-x-[7px] text-[13px] leading-5 text-subtle">
      <b data-note-author className={cx('font-semibold', NAME_COLOR[by.kind])}>
        {by.name}
      </b>
      {children}
    </div>
  );
}

function MessageText({ item, me }: { item: TalkMessage; me: string }) {
  return (
    <div className="text-[14px] leading-[1.45] [overflow-wrap:anywhere] text-fg">
      {item.done && (
        <span className="mr-2 inline-flex items-center gap-[5px] text-[13px] text-subtle">
          <CheckIcon size={13} strokeWidth={2.4} />
          Vazifa yopildi: {item.done}
        </span>
      )}
      <Mentions text={item.text} tags={item.tags} me={me} />
    </div>
  );
}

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
      <NameLine by={x.by}>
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
      </NameLine>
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
    <div
      id={`m${x.id}`}
      className="grid grid-cols-[32px_minmax(0,1fr)_auto] gap-x-3 rounded-[13px] pt-1.5 pr-3.5 pb-[7px] pl-3"
    >
      <span
        aria-hidden
        className="mt-[3px] flex size-8 items-center justify-center rounded-full bg-k-go text-action-fg"
      >
        <BagIcon size={16} />
      </span>
      <div className="min-w-0 text-[14px] leading-[1.45] text-fg">
        <b className="font-semibold">Zakaz, {x.sum}</b>
        <div>{x.items}</div>
        <div className="text-[13px] text-subtle">{x.place}</div>
      </div>
      <time className="text-[12px] leading-5 text-subtle">{x.time}</time>
    </div>
  );
}
