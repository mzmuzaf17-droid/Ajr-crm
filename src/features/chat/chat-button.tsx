'use client';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { ChatIcon, CloseIcon } from '@/features/leads/card/icons';
import { GO_SMALL, ICON } from '@/features/leads/card/kit';
import { CHAT_EVENT, MESSAGE_EVENT } from '@/features/leads/card/shortcuts';
import { splitText } from '@/features/leads/card/talk';
import type { ChatThread } from '@/features/leads/queries';
import { markMessagesRead } from '@/features/notifications/actions';
import type { News } from '@/features/notifications/queries';
import { chatWhen } from '@/lib/format';
import { addRecent, RECENT_COOKIE } from '@/lib/ui-prefs';

const EVERY = 30_000;

/** Everything the server sends about what waits for me: messages of colleagues, new leads, numbers of the panel. */
export interface Messages {
  threads: ChatThread[];
  news: News;
}
interface Chat extends Messages {
  me: string;
  open: (t: ChatThread) => void;
  /** "Hammasi o‘qildi" */
  readAll: () => void;
}
const Context = createContext<Chat | null>(null);
export const useMessages = () => use(Context);

/** "Oxirgi ochilganlar": the card that is open now goes first (only its id is kept, see ui-prefs). */
function remember(me: string, pathname: string) {
  const lead = /^\/lid\/([^/]+)$/.exec(pathname)?.[1];
  if (!lead) return;
  const now = document.cookie.split('; ').find((c) => c.startsWith(`${RECENT_COOKIE}=`));
  const next = addRecent(now?.slice(RECENT_COOKIE.length + 1), me, lead);
  document.cookie = `${RECENT_COOKIE}=${next}; path=/; max-age=2592000; samesite=lax`;
}

/**
 * Messages colleagues wrote for me with "@" on client cards, new leads, and the numbers of the side panel. Asked
 * again on every page change and now and then while the page is seen; a new message shows a small card, wherever I am.
 */
export function ChatProvider({ me, initial, children }: { me: string; initial: Messages; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [data, setData] = useState(initial);
  const [given, setGiven] = useState(initial);
  if (given !== initial) {
    // The server drew the page again (a stage was changed, a task closed): its numbers are the newest.
    setGiven(initial);
    setData(initial);
  }
  const [ping, setPing] = useState<ChatThread | null>(null);
  const known = useRef(new Set(initial.threads.map((t) => t.event)));
  const path = useRef<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch('/api/xabarlar', { cache: 'no-store' }).catch(() => null);
    if (!r?.ok) return;
    const now = (await r.json()) as Messages;
    setData(now);
    const fresh = now.threads.filter((t) => t.unread && !known.current.has(t.event));
    for (const t of now.threads) known.current.add(t.event);
    const here = fresh.find((t) => path.current === `/lid/${t.lead}`);
    // Its card is open already: the message comes into the talk there.
    if (here) router.refresh();
    const other = fresh.find((t) => t !== here);
    if (other) setPing(other);
  }, [router]);

  useEffect(() => {
    const first = path.current === null || path.current === pathname;
    path.current = pathname;
    remember(me, pathname);
    if (!first) void load();
  }, [pathname, load, me]);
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
  const readAll = useCallback(() => {
    setData((d) => ({
      threads: d.threads.map((t) => ({ ...t, unread: false })),
      news: {
        ...d.news,
        unseen: 0,
        leads: d.news.leads.map((l) => ({ ...l, unread: false })),
        atkazUnseen: 0,
        atkaz: d.news.atkaz.map((a) => ({ ...a, unread: false })),
      },
    }));
    // Not saved: the marks come back with the true state.
    void markMessagesRead().catch(load);
  }, [load]);
  const value = useMemo(() => ({ me, ...data, open, readAll }), [me, data, open, readAll]);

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

export function Words({ thread, me }: { thread: ChatThread; me: string }) {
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

/** "Chat" on the client card, with the number of unread messages. Other pages have "Xabarlar". */
export function ChatButton() {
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
    <span ref={box} className="kc relative flex-none">
      <button
        ref={button}
        type="button"
        aria-expanded={shown}
        aria-haspopup="dialog"
        aria-label={unread ? `Chat: ${unread} ta yangi` : 'Chat'}
        title="Chat"
        onClick={() => setShown((v) => !v)}
        className="relative flex size-9 items-center justify-center rounded-[9px] text-subtle max-[700px]:size-11"
      >
        <ChatIcon size={17} />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-0 right-0 h-[17px] min-w-[17px] rounded-full bg-k-go px-1 text-center text-[12px] leading-[17px] font-semibold text-action-fg"
          >
            {unread}
          </span>
        )}
      </button>
      {shown && (
        <div
          role="dialog"
          aria-label="Chat"
          className="fixed top-[118px] left-3 z-[60] flex max-h-[min(560px,75vh)] w-[372px] flex-col rounded-[15px] border border-line bg-k-pop pb-2 text-[14px] leading-[1.45] text-fg shadow-k-pop max-[700px]:top-[150px] max-[700px]:right-3 max-[700px]:left-3 max-[700px]:w-auto"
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
