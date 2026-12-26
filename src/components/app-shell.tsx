'use client';
import { Download, Search } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { WorkspaceToolbarTarget } from '@/components/workspace-toolbar';
import { ChatProvider, useMessages, type Messages } from '@/features/chat/chat-button';
import { CommandSearch } from '@/features/leads/command-search';
import { NewLeadButton } from '@/features/leads/new-lead';
import { MessagesButton } from '@/features/notifications/messages';
import { SIDEBAR_COOKIE, SIDEBAR_FOLDED } from '@/lib/ui-prefs';
import { BottomBar } from './bottom-bar';
import { FastNav } from './fast-nav';
import type { Person } from './operator-menu';
import { SidePanel } from './side-panel';
import { cx } from './ui';

export type ProductOption = { id: string; name: string; price: number };
export type SourceOption = { id: string; name: string };

interface ShellProps {
  me: Person;
  demo: boolean;
  products: ProductOption[];
  sources: SourceOption[];
  /** side panel shown as a narrow row of icons */
  folded: boolean;
  children: React.ReactNode;
}

export function AppShell({ messages, ...props }: ShellProps & { messages: Messages }) {
  return (
    <ChatProvider me={props.me.id} initial={messages}>
      <Frame {...props} />
    </ChatProvider>
  );
}

const DESK_PAGES = ['/zakazlar', '/kuryerlar'];

function Frame({ me, demo, products, sources, folded: initialFolded, children }: ShellProps) {
  const [folded, setFolded] = useState(initialFolded);
  // The page slides only while I fold or open the panel. A card that opens or closes stands in its place at once:
  // its text would wrap anew at every step of the slide.
  const [sliding, setSliding] = useState(false);
  useEffect(() => {
    if (!sliding) return;
    const t = setTimeout(() => setSliding(false), 250);
    return () => clearTimeout(t);
  }, [sliding, folded]);
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const pathname = usePathname();
  const { news } = useMessages()!;
  // The lead card is a focused, full-screen workspace: no panel, no top row, only its own (docs/loyiha.md 16, V4; U31).
  const cardPage = pathname.startsWith('/lid/');
  const boardPage = pathname === '/lidlar' || pathname === '/baza';
  const homePage = pathname === '/';
  const fold = () => {
    document.cookie = `${SIDEBAR_COOKIE}=${folded ? '' : SIDEBAR_FOLDED}; path=/; max-age=31536000; samesite=lax`;
    setFolded(!folded);
    setSliding(true);
  };
  return (
    <div
      data-side={cardPage ? 'none' : folded ? 'folded' : 'open'}
      className={cx(
        'ajr-shell min-h-screen',
        sliding && !cardPage && 'transition-[padding] duration-[180ms] ease-[ease]',
      )}
    >
      {!cardPage && (
        <>
          <SidePanel me={me} demo={demo} news={news} folded={folded} onFold={fold} />
          {me.role !== 'logistics' && (
            <TopBar
              me={me}
              products={products}
              sources={sources}
              board={boardPage}
              home={homePage}
              toolbarRef={setToolbar}
            />
          )}
        </>
      )}
      <main
        className={cx(
          'ajr-page flex flex-col',
          cardPage
            ? 'w-full gap-5'
            : boardPage
              ? 'w-full px-2 md:px-3 lg:pb-3'
              : homePage
                ? 'mx-auto max-w-[1660px] px-2 pb-2 md:px-3 lg:pb-3'
                : 'mx-auto max-w-[1660px] gap-5 px-2 pt-1 pb-2 md:px-3 lg:pb-6',
        )}
      >
        <WorkspaceToolbarTarget.Provider value={boardPage || homePage ? toolbar : null}>
          {children}
        </WorkspaceToolbarTarget.Provider>
      </main>
      {!cardPage && <BottomBar me={me} demo={demo} news={news} />}
      {/* B1.4: the logistics has no leads to find. */}
      {me.role !== 'logistics' && <CommandSearch />}
      <Suspense>
        <FastNav daily={me.role === 'logistics' ? DESK_PAGES : undefined} />
      </Suspense>
    </div>
  );
}

const iconBtn =
  'flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-fg hover:bg-primary-soft hover:text-primary-strong';

/** The top row: one white strip. "Lidlar" and "Baza" put their own tools into it, other pages have the search. */
function TopBar({
  me,
  products,
  sources,
  board,
  home,
  toolbarRef,
}: {
  me: Person;
  products: ProductOption[];
  sources: SourceOption[];
  board: boolean;
  /** The home screen puts its greeting and tabs before the search. */
  home: boolean;
  toolbarRef: (node: HTMLDivElement | null) => void;
}) {
  const pathname = usePathname();
  const baza = pathname === '/baza' || pathname.startsWith('/baza/');
  return (
    <header
      data-workspace-header={board ? 'board' : undefined}
      className="ajr-bar nv sticky top-0 z-30 p-2 text-sm leading-[1.35] md:p-3 print:hidden"
    >
      {/* Phones: the pop-ups of the row open across its whole width (they are placed against the strip). */}
      <div
        data-strip
        className={cx(
          '@container relative flex items-center gap-2 rounded-[22px] bg-n-strip p-2 shadow-n-strip md:gap-2.5 md:px-3 md:py-2.5',
          board ? 'max-md:flex-wrap' : 'mx-auto max-w-[1636px]',
        )}
      >
        {(board || home) && <div ref={toolbarRef} className="contents" />}
        {!board && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('ajr:search'))}
            aria-label="Qidirish (Ctrl K)"
            title="Umumiy qidiruv (Ctrl K)"
            className={cx(
              'flex h-11 items-center gap-2.5 rounded-[22px] bg-muted text-left text-subtle hover:text-fg',
              home
                ? 'max-md:ml-auto max-md:w-11 max-md:flex-none max-md:justify-center md:min-w-0 md:flex-1 md:px-4'
                : 'min-w-0 flex-1 px-4',
            )}
          >
            <Search className="size-[17px] shrink-0" aria-hidden />
            <span className={cx('flex-1 truncate', home && 'max-md:hidden')}>Lid, mijoz yoki telefon</span>
            <kbd
              className={cx(
                'hidden rounded-md border border-line px-1.5 font-sans text-xs',
                home ? 'xl:inline' : 'sm:inline',
              )}
            >
              Ctrl K
            </kbd>
          </button>
        )}
        {me.role !== 'operator' && !board && (
          <a
            href="/api/eksport"
            className={cx(iconBtn, 'max-md:hidden')}
            title="Excel eksport"
            aria-label="Excel eksport"
          >
            <Download className="size-[18px]" aria-hidden />
          </a>
        )}
        <span className={cx('flex-none', board && 'max-md:ml-auto')}>
          <MessagesButton className={iconBtn} />
        </span>
        <NewLeadButton key={String(baza)} baza={baza} products={products} sources={sources} />
      </div>
    </header>
  );
}
