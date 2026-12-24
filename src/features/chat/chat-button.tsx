'use client';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { ChatIcon, CloseIcon } from '@/features/leads/card/icons';
import { GO_SMALL, ICON } from '@/features/leads/card/kit';
import { CHAT_EVENT, MESSAGE_EVENT } from '@/features/leads/card/shortcuts';
import { splitText } from '@/features/leads/card/talk';
import type { ChatThread } from '@/features/leads/queries';
import { chatWhen } from '@/lib/format';

const EVERY = 30_000;

interface Chat {
  me: string;
  threads: ChatThread[];
  open: (t: ChatThread) => void;
}
const Context = createContext<Chat | null>(null);

/**
 * "Chat": messages colleagues wrote for me with "@" on client cards. Asked again now and then while the page is seen;
 * a new one shows a small card, wherever I am.
 */
export function ChatProvider({ me, initial, children }: { me: string; initial: ChatThread[]; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [threads, setThreads] = useState(initial);
  const [ping, setPing] = useState<ChatThread | null>(null);
  const known = useRef(new Set(initial.map((t) => t.event)));
  const path = useRef(pathname);

  const load = useCallback(async () => {
    const r = await fetch('/api/chat', { cache: 'no-store' }).catch(() => null);
    if (!r?.ok) return;
    const list = (await r.json()) as ChatThread[];
    setThreads(list);
    const fresh = list.filter((t) => t.unread && !known.current.has(t.event));
    for (const t of list) known.current.add(t.event);
    const here = fresh.find((t) => path.current === `/lid/${t.lead}`);
    // Its card is open already: the message comes into the talk there.
    if (here) router.refresh();
    const other = fresh.find((t) => t !== here);
    if (other) setPing(other);
  }, [router]);

  useEffect(() => {
    const first = path.current === pathname;
    path.current = pathname;
    if (!first) void load();
  }, [pathname, load]);
  useEffect(() => {
    const seen = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const t = setInterval(seen, EVERY);
    document.addEventListener('visibilitychange', seen);
    window.addEventListener(CHAT_EVENT, seen);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener(CHAT_EVENT, seen);
    };
  }, [load]);

  const open = useCallback(
    (t: ChatThread) => {
      setPing(null);
      if (path.current === `/lid/${t.lead}`)
        window.dispatchEvent(new CustomEvent<number>(MESSAGE_EVENT, { detail: t.event }));
      else router.push(`/lid/${t.lead}#m${t.event}`);
    },
    [router],
  );
  const value = useMemo(() => ({ me, threads, open }), [me, threads, open]);

  return (
    <Context value={value}>
      {children}
      {ping && (
        <div
          role="status"
          className="kc fixed top-[150px] right-6 z-40 w-[344px] rounded-[15px] border border-line bg-k-pop py-3 pr-2 pl-[15px] text-[14px] leading-[1.45] text-fg shadow-k-pop max-[700px]:top-3 max-[700px]:right-3 max-[700px]:left-3 max-[700px]:w-auto print:hidden"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 text-[13px] text-subtle">
              <b className="text-[14px] font-semibold text-fg">{ping.who}</b> sizni belgiladi
              <div>{ping.customer}</div>
            </div>
            <button
              type="button"
              aria-label="Yopish"
              title="Yopish"
              onClick={() => setPing(null)}
              className={cx(ICON, '-mt-[5px]')}
            >
              <CloseIcon size={16} />
            </button>
          </div>
          <div className="pt-[3px] pr-2 pb-2.5 [overflow-wrap:anywhere]">
            <Words thread={ping} me={me} />
          </div>
          <button type="button" onClick={() => open(ping)} className={GO_SMALL}>
            Suhbatni ochish
          </button>
        </div>
      )}
    </Context>
  );
}

function Words({ thread, me }: { thread: ChatThread; me: string }) {
  return splitText(thread.text, thread.tags, me).map((p, i) => (
    <span
      key={i}
      className={cx(
        'whitespace-pre-wrap',
        (p.kind === 'tag' || p.kind === 'me') && 'font-semibold text-own-name',
        p.kind === 'soft' && 'text-subtle',
      )}
    >
      {p.text}
    </span>
  ));
}

/** The button with the number of unread messages; `word`: also says "Chat" (on the client card). */
export function ChatButton({ word = false, className }: { word?: boolean; className?: string }) {
  const chat = use(Context);
  const [shown, setShown] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!shown) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setShown(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setShown(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [shown]);
  if (!chat) return null;
  const unread = chat.threads.filter((t) => t.unread).length;

  return (
    <span ref={box} className={cx('kc relative flex-none', !word && 'print:hidden')}>
      <button
        ref={button}
        type="button"
        aria-expanded={shown}
        aria-haspopup="dialog"
        aria-label={unread ? `Chat: ${unread} ta yangi` : 'Chat'}
        title="Chat"
        onClick={() => setShown((v) => !v)}
        className={
          className ??
          'inline-flex h-11 items-center gap-[7px] rounded-[22px] border border-k-field bg-card px-[13px] font-semibold text-fg max-[700px]:px-[11px]'
        }
      >
        <ChatIcon size={word ? 17 : 18} />
        {word && <span className="max-[700px]:hidden">Chat</span>}
        {unread > 0 && (
          <span
            aria-hidden
            className={cx(
              'h-[19px] min-w-[19px] rounded-full bg-k-go px-[5px] text-center text-[12px] leading-[19px] font-semibold text-action-fg',
              !word && 'absolute -top-1 -right-1',
            )}
          >
            {unread}
          </span>
        )}
      </button>
      {shown && (
        <div
          role="dialog"
          aria-label="Chat"
          className="absolute top-[calc(100%+10px)] right-0 z-[6] flex max-h-[min(560px,75vh)] w-[372px] flex-col rounded-[15px] border border-line bg-k-pop pb-2 text-[14px] leading-[1.45] text-fg shadow-k-pop max-[700px]:fixed max-[700px]:top-[150px] max-[700px]:right-3 max-[700px]:left-3 max-[700px]:w-auto"
        >
          <div className="flex flex-none items-center justify-between pt-3 pr-2.5 pb-1.5 pl-[17px]">
            <div className="flex items-baseline gap-[9px]">
              <h2 className="text-[16px] font-semibold">Chat</h2>
              <span className="text-[13px] text-subtle">{unread ? `${unread} ta yangi` : 'Hammasi o‘qilgan'}</span>
            </div>
            <button
              type="button"
              aria-label="Yopish"
              title="Yopish"
              onClick={() => (setShown(false), button.current?.focus())}
              className={ICON}
            >
              <CloseIcon size={16} />
            </button>
          </div>
          <div className="flex min-h-0 flex-col gap-[3px] overflow-y-auto px-2 [scrollbar-width:thin]">
            {chat.threads.map((t) => (
              <button
                key={t.lead}
                type="button"
                onClick={() => (setShown(false), chat.open(t))}
                className="grid w-full flex-none grid-cols-[8px_minmax(0,1fr)] gap-x-[9px] rounded-[11px] py-2.5 pr-3 pl-[9px] text-left text-fg hover:bg-k-8"
              >
                <span aria-hidden className={cx('mt-1.5 size-2 rounded-full', t.unread && 'bg-k-accent')} />
                <span className="block min-w-0">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cx('text-[14px]', t.unread ? 'font-bold' : 'font-medium')}>
                      {t.customer}
                      {t.unread && <span className="sr-only"> (yangi)</span>}
                    </span>
                    <span className="flex-none text-[13px] text-subtle">{chatWhen(t.at)}</span>
                  </span>
                  <span className="block text-[14px] leading-[1.4] [overflow-wrap:anywhere] text-k-strong">
                    {t.who}: <Words thread={t} me={chat.me} />
                  </span>
                  {t.mine && <span className="block truncate text-[13px] text-subtle">Siz: {t.mine}</span>}
                </span>
              </button>
            ))}
            {!chat.threads.length && (
              <div className="px-3 py-2.5 text-[14px] text-subtle">Hali sizni belgilashmagan</div>
            )}
          </div>
        </div>
      )}
    </span>
  );
}
